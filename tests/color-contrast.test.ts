// WCAG AA (4.5:1) on the surfaces each text colour is painted on, not only the
// page background.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderMarkdown } from '../src/build/render.mjs';

const AA_SMALL_TEXT = 4.5;
const STYLES = join(import.meta.dir, '..', 'src', 'styles');
const foundationCss = readFileSync(join(STYLES, 'foundation.css'), 'utf8');
const siteCss = readFileSync(join(STYLES, 'site.css'), 'utf8');

type Rgb = [number, number, number];

// Channels are clipped to sRGB, which is how the browser paints these tokens.
function oklchToRgb(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (v: number) => {
    const s = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255);
  };
  return [
    encode(4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short),
    encode(-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short),
    encode(-0.0041960863 * long - 0.7034186147 * medium + 1.707614694 * short),
  ];
}

function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function over(top: Rgb, bottom: Rgb, alpha: number): Rgb {
  const mix = (i: 0 | 1 | 2) => Math.round(alpha * top[i] + (1 - alpha) * bottom[i]);
  return [mix(0), mix(1), mix(2)];
}

const themeBlocks = [...foundationCss.matchAll(/([^{}\n]+)\{([^{}]*--bg:[^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  token(name: string): Rgb {
    const m = body.match(new RegExp(`--${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\)`));
    if (!m) throw new Error(`--${name} is not an oklch() value under ${selector.trim()}`);
    return oklchToRgb(Number(m[1]) / 100, Number(m[2]), Number(m[3]));
  },
}));

const warnTint = siteCss.match(/\.stpill--warn \{[^}]*color-mix\(in oklab, var\(--band-mid\) (\d+)%, transparent\)/);

describe('amber text tokens clear AA in every theme block', () => {
  test('the stylesheet carries all four theme blocks and the warn pill tint', () => {
    expect(themeBlocks).toHaveLength(4);
    expect(warnTint).not.toBeNull();
  });

  for (const { selector, token } of themeBlocks) {
    for (const text of ['should', 'band-mid']) {
      for (const surface of ['bg', 'bg-raised']) {
        test(`--${text} on --${surface} under ${selector}`, () => {
          expect(contrast(token(text), token(surface))).toBeGreaterThanOrEqual(AA_SMALL_TEXT);
        });
      }
    }

    test(`warn pill: --band-mid on its own tint under ${selector}`, () => {
      const fg = token('band-mid');
      const pill = over(fg, token('bg'), Number(warnTint?.[1]) / 100);
      expect(contrast(fg, pill)).toBeGreaterThanOrEqual(AA_SMALL_TEXT);
    });
  }
});

describe('code comments clear AA on the code block background', () => {
  test('a shell comment in a rendered block', async () => {
    const html = await renderMarkdown('```bash\n# a comment\nanc audit .\n```\n');
    const background = html.match(/--shiki-dark-bg:(#[0-9a-fA-F]{6})/)?.[1];
    const comment = html.match(/--shiki-dark:(#[0-9a-fA-F]{6})[^>]*># a comment</)?.[1];
    if (!background || !comment) throw new Error(`no highlighted comment in: ${html}`);
    expect(contrast(hexToRgb(comment), hexToRgb(background))).toBeGreaterThanOrEqual(AA_SMALL_TEXT);
  });
});
