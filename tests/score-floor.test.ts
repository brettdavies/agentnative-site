// The score floor decides who is indexed, whose link is followed, which tool
// may embed a badge, and which scorecard carries a rating. Every one of those
// decisions reads this constant, and the CLI writes `badge.eligible` against
// its own copy of the same number, so a change here that the CLI and the
// vendored spec do not share would split the decisions silently.

import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clearsScoreFloor, SCORE_FLOOR_PCT } from '../src/shared/score-floor';
import { BADGE_ELIGIBILITY_FLOOR_PCT } from '../src/shared/scorecard-format.mjs';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const SCORECARDS = join(REPO_ROOT, 'scorecards');
const SCORING_SPEC = join(REPO_ROOT, 'src/data/spec/principles/scoring.md');

type CommittedBadge = { eligible?: unknown; score_pct?: unknown; scorecard_url?: unknown };

describe('score floor', () => {
  test('is 70', () => {
    expect(SCORE_FLOOR_PCT).toBe(70);
  });

  test('admits a number at or above the floor and nothing else', () => {
    expect(clearsScoreFloor(70)).toBe(true);
    expect(clearsScoreFloor(100)).toBe(true);
    expect(clearsScoreFloor(69)).toBe(false);
    expect(clearsScoreFloor(69.9)).toBe(false);
  });

  test('fails closed on a value that is not a number', () => {
    for (const value of ['95', '70', Number.NaN, null, undefined, true, {}]) {
      expect(clearsScoreFloor(value)).toBe(false);
    }
  });

  test('is the badge floor the badge copy and band colors read', () => {
    expect(BADGE_ELIGIBILITY_FLOOR_PCT).toBe(SCORE_FLOOR_PCT);
  });

  test('matches the eligibility floor the vendored spec states', () => {
    const spec = readFileSync(SCORING_SPEC, 'utf8');
    const stated = /\*\*A tool is badge-eligible at `score_pct ≥ (\d+)`\.\*\*/.exec(spec);
    expect(stated?.[1]).toBe(String(SCORE_FLOOR_PCT));
  });

  test("matches the floor the CLI wrote into every committed scorecard's badge.eligible", () => {
    const files = readdirSync(SCORECARDS).filter((name) => name.endsWith('.json'));
    expect(files.length).toBeGreaterThan(50);
    const disagreeing: string[] = [];
    for (const name of files) {
      const scorecard = JSON.parse(readFileSync(join(SCORECARDS, name), 'utf8')) as { badge?: CommittedBadge };
      const badge = scorecard.badge ?? {};
      const expected = clearsScoreFloor(badge.score_pct) && typeof badge.scorecard_url === 'string';
      if (badge.eligible !== expected) disagreeing.push(`${name}: eligible=${String(badge.eligible)}`);
    }
    expect(disagreeing).toEqual([]);
  });
});
