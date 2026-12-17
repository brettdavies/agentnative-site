// The social cards `bun run og` draws. Both are scripts/og/og.html: the
// site-wide card draws it as written, and a card with `content` swaps in its own
// three lines and meter reading before the capture, so one template and one
// layout serve every card.

import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { indexScorecardsByName } from '../../src/build/scorecards.mjs';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export type CardLine = { keyword: 'MUST' | 'SHOULD' | 'MAY'; text: string };

export type CardContent = {
  lines: readonly [CardLine, CardLine, CardLine];
  meter: { score: number; caption: string };
};

export type OgCard = {
  /** Output path, relative to the repo root. */
  out: string;
  /** Absent for the site-wide card, which draws og.html as written. */
  content?: CardContent;
};

/**
 * The anc CLI's own score: `badge.score_pct` of the highest-versioned
 * `scorecards/anc-v*.json`, the number `/score/anc` shows. The generator refuses
 * to draw it when the scorecard says otherwise, and tests/og-cli-card.test.ts
 * fails when this constant and the scorecard disagree. Nothing reads the number
 * back out of the PNG, so after a rescore the card is redrawn by hand with
 * `bun run og`.
 */
export const ANC_CLI_SCORE = 99;

/** The newest anc scorecard's score, as the leaderboard discovers it. */
export async function readAncCliScore(): Promise<number> {
  const dir = join(REPO_ROOT, 'scorecards');
  const newest = (indexScorecardsByName(await readdir(dir)).get('anc') as { filename: string }[] | undefined)?.[0];
  if (!newest) throw new Error(`no scorecards/anc-v*.json under ${dir}`);
  const card = JSON.parse(await readFile(join(dir, newest.filename), 'utf8')) as { badge?: { score_pct?: unknown } };
  const score = card.badge?.score_pct;
  if (typeof score !== 'number') throw new Error(`${newest.filename} has no numeric badge.score_pct`);
  return score;
}

export const CARDS: readonly OgCard[] = [
  { out: 'public/og-image.png' },
  {
    out: 'public/og-image-cli.png',
    content: {
      lines: [
        { keyword: 'MUST', text: 'run without prompting.' },
        { keyword: 'SHOULD', text: 'speak machine-first.' },
        { keyword: 'MAY', text: 'decorate when a TTY is open.' },
      ],
      meter: { score: ANC_CLI_SCORE, caption: 'anc CLI audit, credit-weighted score' },
    },
  },
];
