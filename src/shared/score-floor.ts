// The one score floor. A scorecard at or above it may be indexed, may follow
// its link to the audited site, may embed a badge, and may carry a rating;
// each of those decisions adds its own conditions on top of this number.
//
// Imported by the build, the Worker, and (through scorecard-format.mjs) the
// browser client typecheck, so it stays a pure module with no runtime globals.
//
// The CLI writes `badge.eligible` against its own copy of this number, and the
// vendored scoring spec states it; tests/score-floor.test.ts holds all three to
// one value.

/** Lowest headline score, in percent, that clears the floor. */
export const SCORE_FLOOR_PCT = 70;

/**
 * True only for a number at or above the floor. A stored numeric string or
 * `NaN` fails closed, so a malformed record never clears it.
 */
export function clearsScoreFloor(value: unknown): boolean {
  return typeof value === 'number' && value >= SCORE_FLOOR_PCT;
}
