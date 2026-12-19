#!/usr/bin/env bun
/**
 * Deterministic OG image generator for anc.dev.
 *
 * Reads scripts/og/og.html (the production source-of-truth for the
 * social cards), launches Chromium headless via Playwright at 1200×630
 * deviceScaleFactor 2, screenshots each card in scripts/og/cards.ts to a
 * 2400×1260 buffer, then resizes + palette-quantizes via Sharp to a ≤150 KB
 * PNG at the card's path under public/.
 *
 * Determinism: same inputs (og.html, og.css, foundation.css, the woff2
 * fonts on disk, the cards) always produce byte-identical output. Verify by
 * running `bun run og` twice and comparing `sha256sum public/og-image*.png`.
 *
 * Replaces scripts/og/generate.py (Gemini 3 Pro image generation, deleted
 * in the same PR). See docs/plans/2026-04-29-001-feat-brand-og-and-block-
 * normative-plan.md Unit 4.
 *
 * Run: bun run og
 */

import { chromium, type Browser } from 'playwright';
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { bandOf } from '../../src/shared/meter';
import { ANC_CLI_SCORE, CARDS, readAncCliScore, REPO_ROOT, type OgCard } from './cards';

const OG_HTML = `${REPO_ROOT}/scripts/og/og.html`;
const SITE_SPEC_VERSION_PATH = `${REPO_ROOT}/content/principles/VERSION`;

const OG_W = 1200;
const OG_H = 630;
const SCALE = 2;
const SIZE_BUDGET_KB = 150;

/**
 * Read the spec version the site's principle prose has been reconciled to
 * (content/principles/VERSION, the same source build/util.mjs exports as
 * SITE_SPEC_VERSION and the footer renders). The OG card is a public-facing
 * social-share surface; tying its version label to the site's reconciled
 * content keeps the social signal honest about what visitors will actually
 * see when they click through.
 *
 * Previously read from the anc self-scorecard's spec_version, but that
 * coupled OG releases to anc binary releases and made the social card
 * lag spec releases until anc shipped a matching binary. Per-tool badges
 * (build.mjs:377) still use each scorecard's own spec_version — the OG is
 * the only surface that needed decoupling.
 */
async function readSiteSpecVersion(): Promise<string> {
  const raw = await readFile(SITE_SPEC_VERSION_PATH, 'utf8');
  const v = raw.trim();
  if (!v) {
    throw new Error(`${SITE_SPEC_VERSION_PATH} is empty`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(v)) {
    throw new Error(`${SITE_SPEC_VERSION_PATH} contains non-semver value: ${v}`);
  }
  process.stderr.write(`OG version source: content/principles/VERSION → ${v}\n`);
  return v;
}

/**
 * Draw one card at 2x. A card with `content` has og.html's three lines and
 * meter swapped for its own before the capture; the site-wide card is drawn
 * as the file stands.
 */
async function drawCard(browser: Browser, card: OgCard, version: string): Promise<Buffer> {
  const ctx = await browser.newContext({
    viewport: { width: OG_W, height: OG_H },
    deviceScaleFactor: SCALE,
  });
  try {
    const page = await ctx.newPage();
    await page.goto('file://' + OG_HTML);
    // Inject the version into the footer's data-version slot. The HTML
    // ships with a default literal so opening the file in a browser
    // standalone still shows something sensible; the renderer overwrites
    // at generation time with the real source-of-truth value.
    await page.evaluate((v: string) => {
      const slot = document.querySelector('[data-version]');
      if (slot) slot.textContent = v;
    }, version);
    if (card.content) {
      const { lines, meter } = card.content;
      const drawn = JSON.stringify([...lines.map((l) => l.text), meter.caption]);
      if (/[‐-―]/.test(drawn)) {
        throw new Error(`${card.out}: card text contains a non-ASCII hyphen variant: ${drawn}`);
      }
      // The meter's colours are the high band's, as og.css defines them.
      if (bandOf(meter.score) !== 'band-high') {
        throw new Error(`${card.out}: score ${meter.score} is outside the high band og.css draws`);
      }
      await page.evaluate(
        ({ rows, score, caption }) => {
          const paragraphs = document.querySelectorAll('.manifesto p');
          rows.forEach((row, i) => {
            const kw = paragraphs[i].querySelector('.kw');
            if (!kw || kw.textContent !== row.keyword) throw new Error(`manifesto row ${i} is not ${row.keyword}`);
            const text = paragraphs[i].lastChild;
            if (!text || text.nodeType !== Node.TEXT_NODE) throw new Error(`manifesto row ${i} has no text node`);
            text.textContent = row.text;
          });
          const fill = document.querySelector<HTMLElement>('.brand__meter-fill');
          const num = document.querySelector('.brand__meter-num');
          const label = document.querySelector('.brand__meter-label');
          if (!fill || !num || !label) throw new Error('og.html has no meter');
          fill.style.width = `${score}%`;
          num.textContent = String(score);
          label.textContent = caption;
        },
        { rows: [...lines], score: meter.score, caption: meter.caption },
      );
    }
    // Block on the actual woff2 fonts loading. font-display: block in
    // og.css ensures we don't ship a fallback render; this assert
    // catches the failure mode where the woff2 paths are wrong.
    await page.evaluate(() => document.fonts.ready);
    const fontCount = await page.evaluate(() => document.fonts.size);
    if (fontCount < 2) {
      throw new Error(`expected >=2 fonts loaded (Uncut Sans + Monaspace Xenon), got ${fontCount}`);
    }
    // Defensive check: the brand line must use U+002D hyphens, not
    // en-dashes or em-dashes. The string "agent-native" appears on
    // the card; Chromium font shaping should not auto-convert.
    const brandText = await page.textContent('.brand__tag');
    if (brandText && /[‐-―]/.test(brandText)) {
      throw new Error(`brand tag contains a non-ASCII hyphen variant: ${JSON.stringify(brandText)}`);
    }
    // Each manifesto line owns one row of the card: a wrapped line would push
    // the manifesto into the meter's caption above it.
    const wrapped = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.manifesto p')]
        .filter((p) => p.getBoundingClientRect().height > parseFloat(getComputedStyle(p).lineHeight) * 1.5)
        .map((p) => p.textContent),
    );
    if (wrapped.length > 0) {
      throw new Error(`${card.out}: manifesto lines wrap: ${JSON.stringify(wrapped)}`);
    }
    return await page.screenshot({
      clip: { x: 0, y: 0, width: OG_W, height: OG_H },
      omitBackground: false,
      type: 'png',
    });
  } finally {
    await ctx.close();
  }
}

/**
 * Resize from 2x back to 1x and palette-quantize. Sharp's PNG palette
 * mode picks an adaptive palette; for our small color count (dark bg,
 * body text, three keyword colors, one accent, plus antialias), 256
 * colors is plenty and gets us well under the 150 KB budget.
 * If it overshoots, retry with a stricter palette ceiling.
 */
async function encodeCard(pngBuffer: Buffer, out: string): Promise<{ png: Buffer; overBudget: boolean }> {
  let png = await sharp(pngBuffer, { density: 144 })
    .resize(OG_W, OG_H, { kernel: 'lanczos3' })
    .png({ palette: true, quality: 100, effort: 10, colors: 256 })
    .toBuffer();

  let sizeKb = png.length / 1024;
  if (sizeKb > SIZE_BUDGET_KB) {
    process.stderr.write(`${out}: size ${sizeKb.toFixed(1)} KB > ${SIZE_BUDGET_KB} KB budget — retrying with colors=128\n`);
    png = await sharp(pngBuffer, { density: 144 })
      .resize(OG_W, OG_H, { kernel: 'lanczos3' })
      .png({ palette: true, quality: 100, effort: 10, colors: 128 })
      .toBuffer();
    sizeKb = png.length / 1024;
  }
  return { png, overBudget: sizeKb > SIZE_BUDGET_KB };
}

async function main(): Promise<number> {
  const specVersion = await readSiteSpecVersion();
  const version = `v${specVersion}`;
  process.stderr.write(`reading og.html, injecting version=${version}\n`);

  const scorecardScore = await readAncCliScore();
  if (scorecardScore !== ANC_CLI_SCORE) {
    throw new Error(
      `ANC_CLI_SCORE in scripts/og/cards.ts is ${ANC_CLI_SCORE}; the newest anc scorecard says ${scorecardScore}. Set it to ${scorecardScore} and run \`bun run og\` again.`,
    );
  }

  // PW_CHANNEL=chrome renders with the installed Google Chrome on dev
  // machines where Playwright-managed browser downloads stall; CI leaves
  // it unset and uses the managed Chromium.
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const drawn: { card: OgCard; capture: Buffer }[] = [];
  try {
    for (const card of CARDS) {
      const capture = await drawCard(browser, card, version);
      process.stderr.write(`${card.out}: captured ${capture.length} bytes from Chromium (2x)\n`);
      drawn.push({ card, capture });
    }
  } finally {
    await browser.close();
  }

  let code = 0;
  for (const { card, capture } of drawn) {
    const { png, overBudget } = await encodeCard(capture, card.out);
    await writeFile(`${REPO_ROOT}/${card.out}`, png);
    process.stderr.write(`wrote ${card.out}  (${OG_W}x${OG_H}, ${(png.length / 1024).toFixed(0)} KB)\n`);
    if (overBudget) {
      process.stderr.write(
        `WARNING: ${card.out} is still over budget (${(png.length / 1024).toFixed(0)} KB). Consider pngquant or further palette tuning.\n`,
      );
      code = 2;
    }
  }
  return code;
}

const code = await main();
process.exit(code);
