// public/og-image-cli.png: the CLI social card `bun run og` draws. The number on
// its meter is the anc CLI's own score. This file checks the ANC_CLI_SCORE
// constant against the newest scorecard, so a rescore fails it until the constant
// moves; redrawing the PNG is the manual `bun run og` step, and no test reads the
// number back out of the image.

import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { ANC_CLI_SCORE, CARDS, readAncCliScore } from '../scripts/og/cards';

const ROOT = join(import.meta.dir, '..');
const SIZE_BUDGET_BYTES = 150 * 1024;

describe('the CLI social card', () => {
  test('draws the anc CLI score the newest scorecard states (run bun run og after a rescore)', async () => {
    expect(ANC_CLI_SCORE).toBe(await readAncCliScore());
  });

  test('is a 1200x630 PNG inside the size budget, and not the site-wide card', async () => {
    const card = await readFile(join(ROOT, 'public', 'og-image-cli.png'));
    const meta = await sharp(card).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', 1200, 630]);
    expect(card.length).toBeLessThanOrEqual(SIZE_BUDGET_BYTES);
    expect(card.equals(await readFile(join(ROOT, 'public', 'og-image.png')))).toBe(false);
  });

  test('is one of the cards bun run og draws, beside the site-wide one', () => {
    expect(CARDS.map((card) => card.out)).toEqual(['public/og-image.png', 'public/og-image-cli.png']);
    const cli = CARDS.find((card) => card.out === 'public/og-image-cli.png')?.content;
    expect(cli?.lines.map((line) => `${line.keyword} ${line.text}`)).toEqual([
      'MUST run without prompting.',
      'SHOULD speak machine-first.',
      'MAY decorate when a TTY is open.',
    ]);
    expect(cli?.meter.score).toBe(ANC_CLI_SCORE);
  });
});
