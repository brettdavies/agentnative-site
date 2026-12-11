// The three things a run says about itself: summary.json, report.md, and the
// job summary.

import type { Mode } from './args';
import type { Env } from './contract';
import type { Measured } from './measure';
import type { Release } from './release';
import type { Baseline, Selection, UrlClass } from './select';
import type { Sent } from './send';
import type { Saved } from './state';
import { LANE_KEYS } from './steps';
import type { WorseLine } from './worse';

export interface Facts {
  mode: Mode;
  deployRun: string | undefined;
  today: string;
  saved: Saved | null;
  release: Release;
  newest: Release;
  /** The last accepted send, after any advance this run made. */
  baseline: Baseline | null;
  selection: Selection;
  /** The day the selection starts from when there is no baseline. */
  previousDay: string | null;
  sent: Sent;
  measured: Measured;
  skillCommit: string;
}

/** Each lane secret's 1Password item and field, for the command that sets it. */
const SECRET_SOURCES: Record<(typeof LANE_KEYS)[number], [item: string, field: string]> = {
  BING_WEBMASTER_API_KEY: ['Bing Webmaster API Key - Personal Account', 'credential'],
  BRAVE_SEARCH_API_KEY: ['Brave Search API Key (Free)', 'credential'],
  ANTHROPIC_API_KEY: ['Anthropic API Key - Personal', 'credential'],
  ANTHROPIC_WORKSPACE_ID: ['Anthropic API Key - Personal', 'workspace_id'],
};

function emptySecrets(env: Env): string[] {
  return LANE_KEYS.filter((name) => !env[name]).map((name) => {
    const [item, field] = SECRET_SOURCES[name];
    const command =
      `~/.claude/skills/1password/scripts/read_field.sh "${item}" ${field} | ` +
      `gh secret set ${name} --env search-presence --repo ${env.GITHUB_REPOSITORY}`;
    return `${name} is empty, so what it reads is unknown. Set it: \`${command}\``;
  });
}

const countClass = (selection: Selection, wanted: UrlClass) =>
  selection.urls.filter((url) => url.class === wanted).length;

const removedSent = (sent: Sent) => (sent.removed.failure ? 0 : sent.removed.gone.length);

export function summaryOf(facts: Facts, worse: number) {
  const { release, selection, sent, measured } = facts;
  return {
    mode: facts.mode,
    ...(facts.mode === 'release'
      ? { release: { deployment_id: release.deployment_id, sha: release.sha, deployed_at: release.deployed_at } }
      : {}),
    state: facts.saved ? 'restored' : 'cold',
    selection: {
      added: countClass(selection, 'added'),
      changed: countClass(selection, 'changed'),
      tied: countClass(selection, 'tied'),
      removed: countClass(selection, 'removed'),
      baseline: selection.baseline,
    },
    submitted: sent.submitted,
    removed: {
      sent: removedSent(sent),
      still_served: sent.removed.stillServed.length,
      unread: sent.removed.unread.length,
    },
    blocking: measured.blocking,
    indexnow: sent.indexnow,
    worse,
    steps: { submit: sent.step, ...measured.steps },
    report: 'report.md',
  };
}

function indexNowLine({ selection, sent }: Facts): string {
  const dryRun = sent.indexnow === 'dry-run';
  const verb = dryRun ? 'would be sent' : 'sent';
  const removed = countClass(selection, 'removed');
  const statuses = [...new Set(sent.removed.gone.map((gone) => gone.status))].join(', ');
  const gone = removedSent(sent) ? `${removedSent(sent)} ${verb}: ${statuses}` : `0 ${verb}`;
  const selected =
    `${countClass(selection, 'added')} added, ${countClass(selection, 'changed')} changed, ` +
    `${countClass(selection, 'tied')} tied, ${removed} removed${removed ? ` (${gone})` : ''}`;
  const counts = `${sent.submitted.sent} ${verb}, ${sent.submitted.unchanged} unchanged, ${sent.submitted.skipped} skipped (submit.json)`;
  const nothing = removed ? 'no added or changed page' : 'nothing to send';
  const preview = sent.failed ? 'the preview failed (logs/submit.log)' : counts;
  const outcome = {
    sent: counts,
    'dry-run': sent.step === 'skipped' ? nothing : preview,
    'nothing-to-send': nothing,
    'not-sent': `not sent: ${sent.why} (logs/submit.log)`,
  }[sent.indexnow];
  return `IndexNow${dryRun ? ' (dry run, nothing sent)' : ''}: ${selected}; ${outcome}`;
}

function header(facts: Facts, env: Env): string[] {
  const { release, newest, baseline, saved, previousDay, sent, measured } = facts;
  const short = (sha: string) => sha.slice(0, 7);
  const started = facts.deployRun ? `deploy run ${facts.deployRun}` : `by hand for ${short(release.sha)}`;
  const trigger = facts.mode === 'weekly' ? 'weekly; the newest' : `${started};`;
  const brave = measured.worse?.counts?.brave;
  const notSent = [
    ...(sent.removed.stillServed.length
      ? [`Out of the sitemap and still served, so not sent: ${sent.removed.stillServed.join(', ')}`]
      : []),
    ...(sent.removed.unread.length
      ? [`Out of the sitemap with no readable status, so not sent: ${sent.removed.unread.join(', ')}`]
      : []),
  ];
  return [
    `Trigger: ${trigger} production job finished ${release.deployed_at}`,
    saved
      ? `State: restored from run ${saved.run_id} (${saved.created_at.slice(0, 10)})`
      : 'State: cold. No earlier run saved one, so every comparison starts from this run',
    ...(previousDay
      ? [`No release baseline: the selection is every URL dated on or after ${previousDay}, the previous production deployment`]
      : []),
    `Last accepted send: ${baseline ? `deployment ${baseline.deployment_id} (${short(baseline.sha)}), ${baseline.sent_at}` : 'none yet'}; ` +
      `newest production deployment: ${newest.deployment_id} (${short(newest.sha)})`,
    indexNowLine(facts),
    ...notSent,
    `Brave: ${brave ? `found ${brave.found} of ${brave.total} sitemap URLs` : 'not counted in this run'} (E10)`,
    'Google: read by a session through OpenSEO, outside this workflow',
    `Skill: agent-skills main ${facts.skillCommit}`,
    ...emptySecrets(env),
  ].map((line) => `- ${line}`);
}

export function reportMarkdown(facts: Facts, worse: WorseLine[], env: Env): string {
  const { mode, release, today, measured } = facts;
  const title = mode === 'release' ? `release ${release.sha.slice(0, 7)}` : 'weekly';
  const lines = worse.map((line) => `- ${line.text}`);
  if (measured.steps.worse !== 'ran') {
    lines.push("The skill's comparison did not run, so nothing it measures is checked for this run.");
  }
  return [
    `# anc.dev search presence: ${title}, ${today}`,
    '',
    ...header(facts, env),
    '',
    '## Worse since the last observation',
    '',
    ...(lines.length ? lines : ['Nothing got worse.']),
    '',
    measured.rendered || 'No findings report: see the failed step under logs/ in the search-presence-report artifact.\n',
  ].join('\n');
}

/** GitHub rejects a step summary over 1 MiB. */
const SUMMARY_LIMIT = 1_000_000;
const EVIDENCE = '<details><summary>Evidence</summary>';

/** What got worse first, then the report, without its evidence section when the two do not fit. */
export function jobSummary(worse: WorseLine[], report: string): string {
  const lead = worse.length ? `${worse.map((line) => `- ${line.text}`).join('\n')}\n\n` : '';
  let text = lead + report;
  const evidence = text.indexOf(EVIDENCE);
  if (Buffer.byteLength(text) > SUMMARY_LIMIT && evidence >= 0) {
    text = `${text.slice(0, evidence)}The evidence section is in report.md, in the search-presence-report artifact.\n`;
  }
  return Buffer.byteLength(text) > SUMMARY_LIMIT ? Buffer.from(text).subarray(0, SUMMARY_LIMIT).toString() : text;
}
