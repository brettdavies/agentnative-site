#!/usr/bin/env bun
// Renders the informational CLI-parity report from what web-audit-cli-parity.yml
// collected: the exit codes and logs of the CLI's sync and tests, and its divergence
// dump, ledger and list of unported bindings. Writes a job summary and the body of
// the PR comment.
//
// Exit 0 for any report or a stated "report unavailable", because a divergence is
// expected whenever the engine changes and a contract can stop the CLI building.
// Exit 1 only for a run the contract cannot explain, so a broken workflow stays red.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CONTRACT_FINGERPRINT_PATH, REPO_ROOT } from '../../src/build/web-audit-contract-paths.mjs';
import {
  CLI_NOT_CHECKED_OUT,
  CONTRACT_UNREADABLE,
  classify,
  DETAIL_CHAR_CAP,
  type Outcome,
  type ParityInput,
  type Row,
} from './cli-parity-outcome';

// A PR comment holds 65,536 characters and a step summary 1 MiB; a contract change
// can diverge every row of every scenario, which overruns both.
const COMMENT_ROW_CAP = 200;
const SUMMARY_ROW_CAP = 2000;
const FAILED_TEST_CAP = 100;

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

export interface ParityReport {
  summary: string;
  comment: string;
  exitCode: 0 | 1;
}

function verdict(outcome: Outcome & { kind: 'report' }, unportedCount: number): string {
  const count = (status: Row['status']): number => outcome.rows.filter((row) => row.status === status).length;
  const fresh = outcome.rows.filter((row) => row.status === 'new');
  const parts: string[] = [];
  if (fresh.length > 0) {
    const scenarios = new Set(fresh.map((row) => row.scenario)).size;
    parts.push(
      `The next CLI bump carries ${plural(fresh.length, 'new divergence', 'new divergences')} across ${plural(scenarios, 'scenario', 'scenarios')}.`,
    );
  } else if (outcome.rows.length > 0) {
    parts.push('No new divergence.');
  }
  if (count('ledgered') > 0)
    parts.push(`${plural(count('ledgered'), 'divergence', 'divergences')} already in the CLI ledger.`);
  if (count('closed') > 0)
    parts.push(`${plural(count('closed'), 'ledger entry', 'ledger entries')} no longer diverging.`);
  const problems: string[] = [];
  if (outcome.failedTests.length > 0) {
    problems.push(`${plural(outcome.failedTests.length, 'CLI test fails', 'CLI tests fail')} at this contract.`);
  }
  if (outcome.buildFailure !== null) problems.push("The CLI's bump suites did not build, so they did not run.");
  if (unportedCount > 0) {
    problems.push(`${plural(unportedCount, 'handler kind or eval rule', 'handler kinds or eval rules')} not yet ported.`);
  }
  if (parts.length === 0) {
    parts.push(
      problems.length > 0 ? 'No scorecard divergence.' : 'The CLI reproduces every conformance scenario at this contract.',
    );
  }
  return [...parts, ...problems].join(' ');
}

const code = (value: string): string => `\`${value.replace(/[`|\r\n]/g, ' ')}\``;
const fence = (text: string): string =>
  `\`\`\`text\n${text.slice(0, DETAIL_CHAR_CAP).replace(/`{3,}/g, "'''")}\n\`\`\``;

const STATUS_LABEL: Record<Row['status'], string> = {
  new: 'new',
  ledgered: 'in the CLI ledger',
  closed: 'no longer diverges, in the CLI ledger',
};

function table(rows: Row[], cap: number, overflow: string): string {
  const shown = rows.slice(0, cap).map((row) => {
    const owner = row.owner === undefined ? '' : ` (${code(row.owner)})`;
    return `| ${code(row.scenario)} | ${code(row.element)} | ${STATUS_LABEL[row.status]}${owner} |`;
  });
  const more = rows.length > cap ? `\n\n${plural(rows.length - cap, 'more row', 'more rows')} ${overflow}` : '';
  return ['| Scenario | Element | Status |', '| --- | --- | --- |', ...shown].join('\n') + more;
}

type Bindings = Record<string, string[]>;

function parseUnported(text: string | null): { handlers: Bindings; evals: Bindings } | null {
  if (text === null) return null;
  const isBindings = (value: unknown): value is Bindings =>
    typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(Array.isArray);
  try {
    const doc = JSON.parse(text) as { handlers?: unknown; evals?: unknown };
    return isBindings(doc.handlers) && isBindings(doc.evals) ? { handlers: doc.handlers, evals: doc.evals } : null;
  } catch {
    return null;
  }
}

function unportedLine(list: ReturnType<typeof parseUnported>): string {
  if (list === null) return 'Unported handler kinds and eval rules: not checked, the CLI wrote no readable list.';
  const named = (label: string, bindings: Bindings): string[] =>
    Object.entries(bindings).map(
      ([name, checks]) => `${label} ${code(name)} (${plural(checks.length, 'check', 'checks')})`,
    );
  const parts = [...named('handler kind', list.handlers), ...named('eval rule', list.evals)];
  return parts.length === 0
    ? 'Every handler kind and eval rule in this contract is ported.'
    : `Not yet ported by the CLI: ${parts.join(', ')}.`;
}

/** The repository and run id a run URL names, for commands that act on that run. */
function runOf(runUrl: string): { repo: string; id: string } | null {
  const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/actions\/runs\/(\d+)/.exec(runUrl);
  return match?.[1] && match[2] ? { repo: match[1], id: match[2] } : null;
}

function rerunLine(runUrl: string): string {
  const run = runOf(runUrl);
  const how = run === null ? `from the [run](${runUrl})` : `with ${code(`gh run rerun ${run.id} --failed --repo ${run.repo}`)}`;
  return `Re-run the failed jobs ${how}. If it fails again, the workflow needs a fix.`;
}

function dispatchCommand(runUrl: string): string {
  const repo = runOf(runUrl)?.repo ?? 'brettdavies/agentnative-site';
  return code(`gh workflow run web-audit-cli-parity.yml --repo ${repo} --ref <site branch> -f cli_ref=<branch or tag>`);
}

function render(input: ParityInput, outcome: Outcome, cap: number, overflow: string): string {
  const suites = outcome.kind === 'report' ? ` Ran ${plural(outcome.suiteCount, 'CLI test suite', 'CLI test suites')}.` : '';
  const pin = input.cliPin === null ? '' : ` (pinned to site ${code(input.cliPin.trim().slice(0, 12))})`;
  const context = `Contract at ${code(input.siteSha.slice(0, 12))}, CLI ${code(input.cliRef)} at ${code(input.cliSha.slice(0, 12))}${pin}.${suites} [Run](${input.runUrl})`;
  const unported = parseUnported(input.unported);
  const sections = ['## CLI parity'];
  if (outcome.kind === 'report') {
    const unportedCount = unported === null ? 0 : Object.keys({ ...unported.handlers, ...unported.evals }).length;
    sections.push(`**${verdict(outcome, unportedCount)}**`, context);
    if (outcome.rows.length > 0) sections.push(table(outcome.rows, cap, overflow));
    if (outcome.buildFailure !== null) sections.push(fence(outcome.buildFailure));
    if (outcome.failedTests.length > 0) {
      const shown = outcome.failedTests.slice(0, FAILED_TEST_CAP).map((name) => `- ${code(name)}`);
      const hidden = outcome.failedTests.length - shown.length;
      const more = hidden > 0 ? `\n\n${plural(hidden, 'more failing test', 'more failing tests')} in the [run log](${input.runUrl}).` : '';
      sections.push(`Failing CLI tests:\n\n${shown.join('\n')}${more}`);
    }
    sections.push(unportedLine(unported));
    sections.push(
      "Informational: this check is not required and asks nothing of this PR. It compares this contract with the CLI's ledger at its pin, so it includes site changes merged since that pin as well as this PR's. A divergence reaches the CLI through its next bump PR, where a port closes it.",
    );
    return sections.join('\n\n');
  }
  if (outcome.kind === 'unavailable') {
    sections.push(`**Report unavailable: ${outcome.reason}.**`, context);
    if (outcome.detail !== '') sections.push(fence(outcome.detail));
    if (outcome.reason === CONTRACT_UNREADABLE) {
      sections.push(
        `CLI ${code(input.cliRef)} reads a path this contract does not hold. Either this PR moved or removed a file that CLI ref still reads, or that ref does not read this layout yet.`,
      );
    }
    if (input.unported !== null) sections.push(unportedLine(unported));
    sections.push(
      `Informational: this check is not required, and the result says nothing about parity at this contract. This check asks no change of this PR. To report against a CLI branch or tag that reads this contract: ${dispatchCommand(input.runUrl)}.`,
    );
    return sections.join('\n\n');
  }
  sections.push(`**Run failed, not caused by this contract: ${outcome.reason}.**`, context);
  if (outcome.detail !== '') sections.push(fence(outcome.detail));
  if (outcome.reason === CLI_NOT_CHECKED_OUT) {
    sections.push(
      `\`cli_ref\` must name a branch or tag of brettdavies/agentnative-cli. Dispatch again with one: ${dispatchCommand(input.runUrl)}. If ${code(input.cliRef)} is one, ${rerunLine(input.runUrl).replace(/^Re-run/, 're-run')}`,
    );
  } else {
    sections.push(
      `This run failed for a reason the contract does not explain. The cause is in the run log. ${rerunLine(input.runUrl)}`,
    );
  }
  return sections.join('\n\n');
}

export function renderParityReport(input: ParityInput): ParityReport {
  const outcome = classify(input);
  return {
    summary: render(input, outcome, SUMMARY_ROW_CAP, 'not shown; this run keeps no other copy of them.'),
    comment: `${input.marker}\n${render(input, outcome, COMMENT_ROW_CAP, `not shown here; the [job summary](${input.runUrl}) shows the first ${SUMMARY_ROW_CAP}.`)}`,
    exitCode: outcome.kind === 'broken' ? 1 : 0,
  };
}

function main(argv: string[]): number {
  const { values } = parseArgs({
    args: argv,
    options: Object.fromEntries(
      [
        'marker',
        'site-sha',
        'cli-ref',
        'cli-sha',
        'cli-pin',
        'run-url',
        'sync-exit',
        'sync-log',
        'test-exit',
        'test-log',
        'dump',
        'ledger',
        'unported',
        'vendored-fingerprint',
        'summary-out',
        'comment-out',
      ].map((name) => [name, { type: 'string' as const }]),
    ),
  });
  const required = (name: string): string => {
    const value = values[name];
    if (typeof value !== 'string') throw new Error(`--${name} is required`);
    return value;
  };
  const optionalFile = (path: string): string | null => (existsSync(path) ? readFileSync(path, 'utf8') : null);
  const exitCode = (name: string): number | null => {
    const value = required(name);
    return /^\d+$/.test(value) ? Number(value) : null;
  };
  const report = renderParityReport({
    marker: required('marker'),
    siteSha: required('site-sha'),
    cliRef: required('cli-ref'),
    cliSha: required('cli-sha'),
    cliPin: optionalFile(required('cli-pin')),
    runUrl: required('run-url'),
    syncExit: exitCode('sync-exit'),
    syncLog: optionalFile(required('sync-log')) ?? '',
    testExit: exitCode('test-exit'),
    testLog: optionalFile(required('test-log')) ?? '',
    dump: optionalFile(required('dump')),
    ledger: optionalFile(required('ledger')),
    unported: optionalFile(required('unported')),
    siteFingerprint: optionalFile(CONTRACT_FINGERPRINT_PATH),
    vendoredFingerprint: optionalFile(required('vendored-fingerprint')),
    siteHasPath: (path) => existsSync(join(REPO_ROOT, path)),
  });
  appendFileSync(required('summary-out'), `${report.summary}\n`);
  writeFileSync(required('comment-out'), `${report.comment}\n`);
  return report.exitCode;
}

if (import.meta.main) process.exit(main(Bun.argv.slice(2)));
