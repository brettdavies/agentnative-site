// The social cards `bun run og` draws. Both are scripts/og/og.html: the
// site-wide card draws it as written, and a card with `content` swaps in its own
// three lines and meter reading before the capture, so one template and one
// layout serve every card.

import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareVersions } from '../../src/build/scorecards.mjs';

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
 * fails after a rescore moves it, so a stale card cannot ship unnoticed.
 */
export const ANC_CLI_SCORE = 99;

/** The newest anc scorecard's score, as the leaderboard discovers it. */
export async function readAncCliScore(root: string = REPO_ROOT): Promise<number> {
  const dir = join(root, 'scorecards');
  const newest = (await readdir(dir))
    .map((file) => ({ file, version: /^anc-v(.+)\.json$/.exec(file)?.[1] }))
    .filter((entry): entry is { file: string; version: string } => entry.version !== undefined)
    .sort((a, b) => compareVersions(b.version, a.version))[0];
  if (!newest) throw new Error(`no scorecards/anc-v*.json under ${dir}`);
  const card = JSON.parse(await readFile(join(dir, newest.file), 'utf8')) as { badge?: { score_pct?: unknown } };
  const score = card.badge?.score_pct;
  if (typeof score !== 'number') throw new Error(`${newest.file} has no numeric badge.score_pct`);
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
