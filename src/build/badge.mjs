// Badge SVG generation — emit `dist/badge/<tool>.svg` per scored tool.
//
// The badge surface is defined by the convention at /badge (content/badge.md).
// This module renders the SVG; eligibility-gating of the embed snippet on
// per-tool scorecard pages lives in scorecards-render.mjs.
//
// The renderer is `badge-maker` — the same library shields.io uses
// internally. Self-hosting via badge-maker means anc.dev owns the
// availability story end-to-end; no third-party endpoint, no shields.io
// account, no runtime upstream dependency.

import { makeBadge } from 'badge-maker';
import { BADGE_ELIGIBILITY_FLOOR_PCT as SHARED_BADGE_FLOOR } from '../shared/scorecard-format.mjs';
import { SPEC_VERSION } from './util.mjs';

// Cohort-band fills, ascending. Bands and thresholds are the spec-side
// contract (principles/scoring.md, docs/badge.md); this maps each to a hex
// fill. Green/ochre/red sit on the generated score-band ramp's resolved
// sRGB (foundation.css --band-high/--band-mid/--band-low); teal and navy
// are the standard's own accent hues (--may/--accent); orange is the
// below-floor warm alarm. Warm→cool reads as upward progress, and the navy
// --accent crowns Exemplary. The SVG can't read OKLCH CSS variables, so
// these stay hand-maintained hex (KTD5) — re-resolve them when the ramp
// changes. Every fill clears WCAG AA against white badge text (≥ 4.75:1).
const BAND_EXEMPLARY = '#005da1'; // navy   — oklch(47% 0.16 250), --accent
const BAND_STRONG = '#007b80'; //    teal   — oklch(53% 0.11 200), --may
const BAND_SOLID = '#00792f'; //     green  — oklch(50% 0.15 150), --band-high
const BAND_QUALIFIED = '#a46400'; // ochre  — oklch(56% 0.13 70),  --band-mid
const BAND_BELOW = '#bf5200'; //     orange — oklch(57% 0.16 47)
const BAND_CRITICAL = '#b63230'; //  red    — oklch(52% 0.17 26),  --band-low

// Badge eligibility floor (percent). Authoritative definition lives in
// `src/shared/scorecard-format.mjs` so the Worker live-score renderer
// reads the same value without pulling in badge-maker (Node-only). Re-
// exported here for back-compat with existing build-side imports.
export const BADGE_ELIGIBILITY_FLOOR_PCT = SHARED_BADGE_FLOOR;

/**
 * Map a 0–100 percent score to its cohort-band hex fill.
 *
 * @param {number} pct — integer percent (0–100)
 * @returns {string} hex color
 */
export function badgeColor(pct) {
  if (pct >= 85) return BAND_EXEMPLARY;
  if (pct >= 80) return BAND_STRONG;
  if (pct >= 75) return BAND_SOLID;
  if (pct >= BADGE_ELIGIBILITY_FLOOR_PCT) return BAND_QUALIFIED;
  if (pct >= 50) return BAND_BELOW;
  return BAND_CRITICAL;
}

/**
 * Build the badge format object for a tool's score.
 *
 * The label cites the spec version the score is rooted in
 * (e.g., `agent-native v0.3`), so a reader sees both the standard and the
 * version baseline at a glance. The message is the rounded percent score.
 *
 * Pulled out of {@link renderBadgeSvg} as a pure function so tests can
 * assert the format without parsing SVG.
 *
 * @param {number} score — 0–1 from computeScore()
 * @param {string=} specVersion — e.g., '0.3.0'; defaults to SPEC_VERSION
 * @returns {{ label: string, message: string, color: string, labelColor: string, style: string }}
 */
export function badgeFormat(score, specVersion = SPEC_VERSION) {
  const pct = Math.round(score * 100);
  // Drop the patch component for the label so the badge stays terse:
  // `v0.3` is enough to identify the spec series; the patch is rarely
  // load-bearing for a reader scanning a README.
  const labelVersion = specVersion.split('.').slice(0, 2).join('.');
  return {
    label: `agent-native v${labelVersion}`,
    message: `${pct}%`,
    color: badgeColor(pct),
    labelColor: '#555',
    style: 'flat',
  };
}

// badge-maker's flat style renders the text shadow as a gaussian halo
// (stdDeviation 16 at 0.8 opacity) that muddies the small badge glyphs. The
// library exposes no shadow control, so dial the blur radius and halo opacity
// down on the returned SVG for a subtle drop shadow. The literals track
// badge-maker's markup; re-check them on a badge-maker bump.
function softenBadgeShadow(svg) {
  return svg.replaceAll('stdDeviation="16"', 'stdDeviation="4"').replaceAll('fill-opacity=".8"', 'fill-opacity=".4"');
}

/**
 * Render an SVG badge for a tool's score.
 *
 * Pure function — no I/O. The build orchestrator handles writing to
 * `dist/badge/<tool>.svg`.
 *
 * @param {number} score — 0–1 from computeScore()
 * @param {string=} specVersion
 * @returns {string} SVG source
 */
export function renderBadgeSvg(score, specVersion) {
  return softenBadgeShadow(makeBadge(badgeFormat(score, specVersion)));
}

/**
 * The root `width` and `height` of a badge SVG, for an `<img>` that shows it
 * to state its size before it loads.
 *
 * @param {string} svg
 * @returns {{ width: number, height: number }}
 */
export function badgeSize(svg) {
  const root = /^<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
  const width = Number(/\bwidth="([\d.]+)"/.exec(root)?.[1]);
  const height = Number(/\bheight="([\d.]+)"/.exec(root)?.[1]);
  if (!(width > 0 && height > 0)) throw new Error('badgeSize: the SVG root states no width and height');
  return { width, height };
}
