// anc.dev's search-presence monitor, run by
// .github/workflows/search-presence-monitor.yml. This file holds the order of a
// run; docs/runbooks/search-presence-monitor.md holds its contract.

import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HELP, type Options, parseArguments } from './args';
import { type Deps, envelope, errorText, type Fault, MonitorError, rerunCommand } from './contract';
import { GitHubError } from './github';
import { measure } from './measure';
import { deploymentLookup } from './release';
import { jobSummary, reportMarkdown, summaryOf } from './report';
import { readBaseline, select, toTsv, utcDay } from './select';
import { advanceBaseline, send } from './send';
import { findIndexNowKey, readSettings, readSitemap, type Settings, skillCommit } from './site';
import { restoreState, SavedStateError } from './state';
import { LANE_KEYS, type Redact, redactor, redactTree, runClock, skillRunner, stepFailed, type TimeLeft } from './steps';
import { errorAnnotation, worseLines } from './worse';

interface Context {
  deps: Deps;
  options: Options;
  settings: Settings;
  key: string;
  redact: Redact;
  out: string;
  timeLeft: TimeLeft;
  /** What a person runs to try this again. */
  rerun: string;
}

async function restore(context: Context) {
  try {
    return await restoreState(context.deps, context.settings.stateDir, context.timeLeft);
  } catch (error) {
    const value = error instanceof SavedStateError ? error.runId : error instanceof GitHubError ? error.path : null;
    const fix = error instanceof SavedStateError ? error.fix : undefined;
    throw new MonitorError({
      reason: 'state-restore-failed',
      message: errorText(error),
      value,
      ...(fix ?? { action: 'rerun' as const, command: context.rerun }),
    });
  }
}

function print({ deps, options }: Context, summary: object, prose: string): void {
  deps.out(options.json ? JSON.stringify(summary) : prose);
}

async function runOnce(context: Context): Promise<number> {
  const { deps, options, settings, out } = context;
  const { mode, deployRun, apply } = options;
  const saved = await restore(context);
  const lookup = deploymentLookup(deps);
  const release = deployRun ? await lookup.forRun(deployRun) : await lookup.forDispatch(options.sha);
  if (!release) {
    const skipped = { mode, skipped: 'no-production-deployment' };
    writeFileSync(join(out, 'summary.json'), `${JSON.stringify(skipped)}\n`);
    print(context, skipped, `deploy run ${deployRun} made no production deployment: nothing to do`);
    return 0;
  }

  // Read ahead of anything sent or spent, so a failed read never discards a measured report.
  const newest = (await lookup.newest()) ?? release;
  const previous = readBaseline(settings.stateDir);
  const live = await readSitemap(deps);
  const previousDay = previous ? null : utcDay(((await lookup.before(release)) ?? release).deployed_at);
  const selection = select(live, previous, previousDay ?? '');
  writeFileSync(join(out, 'urls.tsv'), toTsv(selection));

  const run = skillRunner(deps, out, context.redact, context.timeLeft);
  const { key } = context;
  const sent = await send(deps, run, { selection, key, apply, crawlerHints: settings.crawlerHints, out });
  const sentAt = deps.now().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const baseline = apply
    ? advanceBaseline({ stateDir: settings.stateDir, release, sentAt, live, previous, sent })
    : previous;
  const measured = await measure(run, {
    weekly: mode === 'weekly',
    config: settings.config,
    out,
    submitReport: sent.reportFile,
  });

  const worse = worseLines(sent, measured);
  const facts = {
    ...{ mode, deployRun, saved, release, newest, baseline, selection, previousDay, sent, measured },
    today: utcDay(deps.now().toISOString()),
    skillCommit: await skillCommit(deps, settings.skillDir),
  };
  const summary = summaryOf(facts, worse.length);
  const report = context.redact(reportMarkdown(facts, worse, deps.env));
  writeFileSync(join(out, 'report.md'), report);
  writeFileSync(join(out, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
  if (deps.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(deps.env.GITHUB_STEP_SUMMARY, context.redact(jobSummary(worse, report)));
  }
  if (deps.env.GITHUB_ACTIONS) for (const line of worse) deps.out(errorAnnotation(line.rule, line.text));

  if (sent.failed) throw stepFailed('submit', sent.failed, context.rerun);
  if (measured.failed) throw stepFailed(measured.failed.step, measured.failed.ran, context.rerun);
  const verdict = worse.length ? `${worse.length} got worse` : 'nothing got worse';
  print(context, summary, `${mode}: IndexNow ${sent.indexnow}, ${verdict}. Report: ${join(out, 'report.md')}`);
  return worse.length ? 1 : 0;
}

async function monitor(options: Options, argv: string[], deps: Deps): Promise<number> {
  const timeLeft = runClock(deps.budgetMs);
  const key = findIndexNowKey(deps.root);
  // Ahead of every other line, so the runner masks the key in all of them.
  if (deps.env.GITHUB_ACTIONS) deps.out(`::add-mask::${key}`);
  const settings = readSettings(deps, options.out);
  const redact = redactor([key, deps.env.GH_TOKEN, ...LANE_KEYS.map((name) => deps.env[name])]);
  const out = resolve(deps.root, options.out);
  mkdirSync(out, { recursive: true });
  try {
    const rerun = rerunCommand(deps.env, argv);
    return await runOnce({ deps, options, settings, key, redact, out, timeLeft, rerun });
  } finally {
    // Both directories are uploaded, and the runner masks secrets in its log only.
    redactTree(out, redact);
    redactTree(settings.stateDir, redact);
    // A run killed part way never gets here, and without this line the workflow uploads neither.
    if (deps.env.GITHUB_OUTPUT) appendFileSync(deps.env.GITHUB_OUTPUT, 'scrubbed=true\n');
  }
}

function faultOf(error: unknown, rerun: string): Fault {
  if (error instanceof MonitorError) return error.fault;
  if (error instanceof GitHubError) {
    return {
      reason: 'github-read-failed',
      message: error.message,
      value: error.path,
      action: 'rerun',
      command: rerun,
    };
  }
  return { reason: 'step-failed', message: errorText(error), value: null, action: 'rerun', command: rerun };
}

export async function main(argv: string[], deps: Deps): Promise<number> {
  try {
    const options = parseArguments(argv);
    if (options) return await monitor(options, argv, deps);
    deps.out(HELP);
    return 0;
  } catch (error) {
    const body = envelope(faultOf(error, rerunCommand(deps.env, argv)));
    if (deps.env.GITHUB_ACTIONS) deps.out(errorAnnotation(body.reason, body.message));
    const { command, docs } = body.next_step;
    deps.out(
      argv.includes('--json')
        ? JSON.stringify(body)
        : [`${body.reason}: ${body.message}`, ...(command ? [`next: ${command}`] : []), `docs: ${docs}`].join('\n'),
    );
    return body.exit_code;
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2), {
    env: process.env,
    fetch: (url, init) => fetch(url, init),
    now: () => new Date(),
    root: resolve(import.meta.dir, '../..'),
    out: (line) => console.log(line),
  });
}
