// The share of the curated web leaderboard's sites that pass each check, kept as
// a committed snapshot, and the one text every surface prints for a rate. The
// snapshot holds whole percentages only: a count, or a ratio fine enough to
// recover one, would publish the size of the set.

import { isDay } from './page-date';

/** A check scored on fewer sites than this reports no rate. */
export const PASS_RATE_FLOOR = 10;

export const TOO_FEW_TEXT = 'too few sites to report';
export const NOT_MEASURED_TEXT = 'not measured yet';

export type CheckRate = { rate: number } | { too_few: true };

export type SkippedHost = { host: string; reason: 'never-scored' | 'registry-outdated' };

export type PassRateSnapshot = {
  /** The UTC day the script read the scorecards. */
  read_on: string;
  /** The oldest and newest audit time among the scorecards the rates use. */
  audited_from: string;
  audited_to: string;
  skipped: SkippedHost[];
  /** Keyed by check id. A check no used scorecard scored has no entry. */
  checks: Record<string, CheckRate>;
};

/** A check's rate from the sites that passed it and the sites where it was scored. */
export function rateOf(passes: number, scored: number): CheckRate {
  return scored < PASS_RATE_FLOOR ? { too_few: true } : { rate: Math.round((100 * passes) / scored) };
}

/** The text for one check's rate; `undefined` is a check the snapshot does not hold. */
export function formatPassRate(entry: CheckRate | undefined): string {
  if (entry === undefined) return NOT_MEASURED_TEXT;
  return 'too_few' in entry ? TOO_FEW_TEXT : `${entry.rate}%`;
}

const dayOf = (timestamp: string): string => timestamp.slice(0, 10);

/** The set a rate was measured over and the days it was audited, as one sentence. */
export function measuredLine(snapshot: PassRateSnapshot): string {
  const from = dayOf(snapshot.audited_from);
  const to = dayOf(snapshot.audited_to);
  const audited = from === to ? `on ${to}` : `from ${from} to ${to}`;
  return `Measured over the curated web leaderboard, audited ${audited}.`;
}

/** The day the pass-rate pages' figures were last measured. */
export const snapshotDay = (snapshot: PassRateSnapshot): string => dayOf(snapshot.audited_to);

const SNAPSHOT_KEYS = ['read_on', 'audited_from', 'audited_to', 'skipped', 'checks'];
const SKIP_REASONS: ReadonlySet<string> = new Set<SkippedHost['reason']>(['never-scored', 'registry-outdated']);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isTimestamp = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

function parseCheckRate(file: string, id: string, value: unknown): CheckRate {
  if (isRecord(value) && Object.keys(value).length === 1) {
    if (value.too_few === true) return { too_few: true };
    const { rate } = value;
    if (typeof rate === 'number' && Number.isInteger(rate) && rate >= 0 && rate <= 100) return { rate };
  }
  throw new Error(
    `${file}: check "${id}" is ${JSON.stringify(value)}; use {"rate": <whole percent>} or {"too_few": true}, or rerun the script`,
  );
}

/** Validate a parsed snapshot file, so a hand edit that breaks its shape stops the build. */
export function parsePassRateSnapshot(raw: unknown, file: string): PassRateSnapshot {
  if (!isRecord(raw)) throw new Error(`${file}: expected an object; rerun bun scripts/web-audit/pass-rates.ts`);
  for (const key of Object.keys(raw)) {
    if (!SNAPSHOT_KEYS.includes(key)) throw new Error(`${file}: unknown key "${key}"; remove it or rerun the script`);
  }
  const { read_on, audited_from, audited_to, skipped, checks } = raw;
  if (!isDay(read_on)) throw new Error(`${file}: read_on is ${JSON.stringify(read_on)}; use a YYYY-MM-DD day`);
  if (!isTimestamp(audited_from) || !isTimestamp(audited_to) || audited_from > audited_to) {
    throw new Error(`${file}: audited_from and audited_to must be timestamps with audited_from not after audited_to`);
  }
  if (!Array.isArray(skipped)) throw new Error(`${file}: skipped is not a list; rerun the script`);
  const skippedHosts = skipped.map((entry): SkippedHost => {
    if (isRecord(entry) && typeof entry.host === 'string' && SKIP_REASONS.has(String(entry.reason))) {
      return { host: entry.host, reason: entry.reason as SkippedHost['reason'] };
    }
    throw new Error(`${file}: skipped entry ${JSON.stringify(entry)} needs a host and a reason; rerun the script`);
  });
  if (!isRecord(checks)) throw new Error(`${file}: checks is not an object keyed by check id; rerun the script`);
  return {
    read_on,
    audited_from,
    audited_to,
    skipped: skippedHosts,
    checks: Object.fromEntries(Object.entries(checks).map(([id, value]) => [id, parseCheckRate(file, id, value)])),
  };
}
