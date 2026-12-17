#!/usr/bin/env bun
// Refreshes src/data/web-audit/pass-rates.json: per check, the share of the
// curated web leaderboard's sites that pass it. A maintainer runs it on a
// fix/pass-rates-<date> branch before each release (RELEASES.md).
//
//   bun scripts/web-audit/pass-rates.ts
//
// Reads production's public scorecard of every domain in the web seed with GET
// only, an R2 read that starts no audit. Nothing is written until every host
// has answered, so a failed run leaves the previous snapshot in place.

import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadWebSeed } from '../../src/build/14-web-scorecards-emit.mjs';
import { scoreJsonPath } from '../../src/shared/audit-routes';
import { type PassRateSnapshot, rateOf, type SkippedHost } from '../../src/shared/pass-rate';
import { SCORED_STATUSES } from '../../src/worker/audit-web/score';

const ORIGIN = 'https://anc.dev';
const USER_AGENT = 'anc-pass-rates/1.0';
const REPO_ROOT = join(import.meta.dir, '..', '..');
const SEED_PATH = join(REPO_ROOT, 'src/data/web-audit/seed.yaml');
const SNAPSHOT_PATH = join(REPO_ROOT, 'src/data/web-audit/pass-rates.json');

const POLL_MS = 10_000;
export const REQUEST_TIMEOUT_MS = 30_000;
// The in-flight flag expires after the relay deadline (120 s), so a host still
// answering 202 past this is not running an audit any more.
export const POLL_LIMIT_MS = 130_000;

export type FailureReason =
  | 'host-redirected'
  | 'host-still-running'
  | 'host-server-error'
  | 'host-unreachable'
  | 'host-unexpected-status'
  | 'host-malformed'
  | 'no-scorecards'
  | 'seed-unreadable'
  | 'snapshot-unwritable'
  | 'arguments-not-accepted';

const COMMAND = 'bun scripts/web-audit/pass-rates.ts';

/** What to do after each stop; a rerun fits only the stops a wait or a recovery clears. */
export const NEXT_STEP: Record<FailureReason, string> = {
  'host-redirected': `fix that domain's row in src/data/web-audit/seed.yaml, then run ${COMMAND}`,
  'host-still-running': `wait two minutes for the audit to finish, then run ${COMMAND}`,
  'host-server-error': `run ${COMMAND} once production recovers`,
  'host-unreachable': `check the network and that ${ORIGIN} answers, then run ${COMMAND}`,
  'host-unexpected-status': `read that host's scorecard with curl -sI ${ORIGIN}/score/<host>/json, then run ${COMMAND}`,
  'host-malformed': 'report the scorecard as a web-audit bug on agentnative-site; leave the snapshot as it is',
  'no-scorecards': `wait for the web rescore to score the seed (docs/runbooks/web-audit-operations.md), then run ${COMMAND}`,
  'seed-unreadable': `restore src/data/web-audit/seed.yaml with git checkout, then run ${COMMAND}`,
  'snapshot-unwritable': `make src/data/web-audit/ writable, then run ${COMMAND}`,
  'arguments-not-accepted': `run ${COMMAND} with no arguments`,
};

export class PassRatesError extends Error {
  constructor(
    readonly reason: FailureReason,
    message: string,
  ) {
    super(message);
  }
}

export type Deps = {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  notice?: (line: string) => void;
};

type Row = { id: string; status: string; unprobed: boolean };

type ReadCard = { host: string; scoredAt: string; rows: Row[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function unreachable(host: string, error: unknown): PassRatesError {
  const cause = error instanceof Error ? error.message : String(error);
  return new PassRatesError('host-unreachable', `${host} could not be read from ${ORIGIN}${scoreJsonPath(host)}: ${cause}`);
}

function malformed(host: string, problem: string): PassRatesError {
  return new PassRatesError('host-malformed', `${host} answered a scorecard that ${problem}`);
}

/** The scorecard a 200 answer carries, or the reason the script cannot read it. */
function readCard(host: string, body: unknown): { card: ReadCard; outdated: boolean } {
  if (!isRecord(body)) throw malformed(host, 'is not an object');
  const freshness = isRecord(body.freshness) ? body.freshness : null;
  const scoredAt = freshness?.scored_at;
  if (typeof scoredAt !== 'string' || Number.isNaN(Date.parse(scoredAt))) {
    throw malformed(host, 'has no freshness.scored_at timestamp');
  }
  const results = isRecord(body.scorecard) ? body.scorecard.results : undefined;
  if (!Array.isArray(results)) throw malformed(host, 'has no scorecard.results list');
  const rows = results.map((row): Row => {
    if (!isRecord(row) || typeof row.id !== 'string' || typeof row.status !== 'string') {
      throw malformed(host, 'holds a result without an id and a status');
    }
    return { id: row.id, status: row.status, unprobed: row.unprobed === true };
  });
  const outdated = body.registry_outdated;
  if (typeof outdated !== 'boolean') {
    throw malformed(host, 'has no registry_outdated flag, so whether it was scored under the current registry is unknown');
  }
  return { card: { host, scoredAt, rows }, outdated };
}

async function fetchScorecard(host: string, deps: Deps): Promise<Response> {
  const url = `${ORIGIN}${scoreJsonPath(host)}`;
  for (let waited = 0; ; waited += POLL_MS) {
    let response: Response;
    try {
      response = await deps.fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw unreachable(host, error);
    }
    if (response.status !== 202) return response;
    if (waited >= POLL_LIMIT_MS) {
      throw new PassRatesError(
        'host-still-running',
        `${host} still answered 202 after ${POLL_LIMIT_MS / 1000} seconds`,
      );
    }
    if (waited === 0) deps.notice?.(`${host} is being audited; waiting up to ${POLL_LIMIT_MS / 1000} seconds for it`);
    await deps.sleep(POLL_MS);
  }
}

type Outcome = { card: ReadCard } | { skipped: SkippedHost };

async function readHost(host: string, deps: Deps): Promise<Outcome> {
  const response = await fetchScorecard(host, deps);
  const { status } = response;
  if (status >= 300 && status < 400) {
    const to = response.headers.get('location') ?? 'an unnamed location';
    throw new PassRatesError(
      'host-redirected',
      `${host} answered ${status} to ${to}; a redirect could count two seed rows as one site, so fix its seed row`,
    );
  }
  if (status === 404) return { skipped: { host, reason: 'never-scored' } };
  if (status >= 500) {
    throw new PassRatesError('host-server-error', `${host} answered ${status}`);
  }
  if (status !== 200) {
    throw new PassRatesError('host-unexpected-status', `${host} answered ${status}, not 200`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw malformed(host, 'is not JSON');
    throw unreachable(host, error);
  }
  const { card, outdated } = readCard(host, body);
  return outdated ? { skipped: { host, reason: 'registry-outdated' } } : { card };
}

/** Each check's passes and scored sites over the cards, counting only rows the audit observed and scored. */
function tally(cards: ReadCard[]): Map<string, { passes: number; scored: number }> {
  const counts = new Map<string, { passes: number; scored: number }>();
  for (const card of cards) {
    for (const row of card.rows) {
      if (row.unprobed || !SCORED_STATUSES.has(row.status)) continue;
      const count = counts.get(row.id) ?? { passes: 0, scored: 0 };
      count.scored += 1;
      if (row.status === 'pass') count.passes += 1;
      counts.set(row.id, count);
    }
  }
  return counts;
}

/** Read every host's scorecard and build the snapshot, or throw before anything is written. */
export async function collectPassRates(hosts: string[], deps: Deps): Promise<PassRateSnapshot> {
  const cards: ReadCard[] = [];
  const skipped: SkippedHost[] = [];
  for (const host of hosts) {
    const outcome = await readHost(host, deps);
    if ('card' in outcome) cards.push(outcome.card);
    else skipped.push(outcome.skipped);
  }
  if (cards.length === 0) {
    throw new PassRatesError('no-scorecards', 'no seed host has a current scorecard, so there is nothing to measure');
  }
  const times = cards.map((card) => card.scoredAt).sort();
  const checks = Object.fromEntries(
    [...tally(cards)]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, { passes, scored }]) => [id, rateOf(passes, scored)]),
  );
  return {
    read_on: deps.now().toISOString().slice(0, 10),
    audited_from: times[0],
    audited_to: times[times.length - 1],
    skipped,
    checks,
  };
}

export type RunPaths = { seedPath: string; snapshotPath: string };

export type Io = { out: (line: string) => void; err: (line: string) => void };

async function seedHosts(seedPath: string): Promise<string[]> {
  try {
    const seed = await loadWebSeed(seedPath);
    return seed.entries.map((entry: { domain: string }) => entry.domain);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new PassRatesError('seed-unreadable', `${seedPath} cannot be read: ${reason}`);
  }
}

function writeSnapshot(path: string, snapshot: PassRateSnapshot): void {
  const staged = `${path}.tmp`;
  try {
    writeFileSync(staged, `${JSON.stringify(snapshot, null, 2)}\n`);
    renameSync(staged, path);
  } catch (error) {
    rmSync(staged, { force: true });
    const cause = error instanceof Error ? error.message : String(error);
    throw new PassRatesError('snapshot-unwritable', `${path} cannot be written: ${cause}`);
  }
}

function report(error: PassRatesError, io: Io, kept = ''): void {
  io.err(`error: ${error.reason}: ${error.message}${kept}`);
  io.err(`next: ${NEXT_STEP[error.reason]}`);
}

/** The run behind the command: exit code 0 after a write, 1 after a stop, with nothing written. */
export async function run(
  paths: RunPaths,
  deps: Deps,
  io: Io = { out: console.log, err: console.error },
): Promise<number> {
  try {
    const hosts = await seedHosts(paths.seedPath);
    io.out(`reading ${hosts.length} seed scorecards from ${ORIGIN}`);
    const snapshot = await collectPassRates(hosts, { notice: io.out, ...deps });
    writeSnapshot(paths.snapshotPath, snapshot);
    const used = hosts.length - snapshot.skipped.length;
    io.out(`wrote ${paths.snapshotPath}: ${Object.keys(snapshot.checks).length} checks from ${used} scorecards`);
    io.out(`audited ${snapshot.audited_from} to ${snapshot.audited_to}`);
    for (const { host, reason } of snapshot.skipped) io.out(`skipped ${host}: ${reason}`);
    return 0;
  } catch (error) {
    if (!(error instanceof PassRatesError)) throw error;
    const kept = existsSync(paths.snapshotPath) ? `; ${paths.snapshotPath} is unchanged` : '';
    report(error, io, kept);
    return 1;
  }
}

/** The command takes no arguments: any one, `--help` included, stops it before a request is made. */
export function refuseArguments(args: string[], io: Io = { out: console.log, err: console.error }): number {
  const named = args.map((arg) => `"${arg}"`).join(', ');
  report(
    new PassRatesError(
      'arguments-not-accepted',
      `pass-rates.ts takes no arguments (got ${named}): it reads production's scorecards and rewrites the snapshot`,
    ),
    io,
  );
  return 2;
}

if (import.meta.main) {
  if (process.argv.length > 2) process.exit(refuseArguments(process.argv.slice(2)));
  process.exit(
    await run(
      { seedPath: SEED_PATH, snapshotPath: SNAPSHOT_PATH },
      { fetch, sleep: (ms) => Bun.sleep(ms), now: () => new Date() },
    ),
  );
}
