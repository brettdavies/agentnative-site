#!/usr/bin/env bun
/**
 * Deterministic favicon generator for anc.dev.
 *
 * Reads public/favicon.svg (the brand-authored source) and rasterizes
 * three files via Sharp:
 *
 *   - public/favicon-32.png       (32×32, rounded corners preserved)
 *       Fallback for browsers without SVG-favicon support (older Safari).
 *       Modern Chromium / Firefox / Safari 15+ use the SVG directly via
 *       `<link rel="icon" type="image/svg+xml">` in shell.mjs.
 *
 *   - public/apple-touch-icon-180.png  (180×180, solid square — no transparency)
 *       iOS Home Screen icon. Apple HIG requires opaque, full-bleed PNGs;
 *       iOS does not mask the icon, so we flatten the rounded-corner SVG
 *       onto the brand `--accent` fill to produce a square. iOS supplies
 *       its own corner rounding when the user pins the site.
 *
 *   - public/favicon.ico  (16, 32 and 48 px, rounded corners preserved)
 *       Browsers and crawlers request /favicon.ico by convention, without
 *       a `<link>` naming it.
 *
 *   - public/logo-512.png, public/logo-400.png  (square, opaque)
 *       Store listings and MCP clients render these on light and dark
 *       surfaces, so each draws its own background. They rasterize
 *       public/logo.svg, whose fills are attributes with no <style> block,
 *       because a sanitizer that strips <style> would render a blank mark.
 *
 * Determinism: same input SVG always produces byte-identical files. Verify
 * by running `bun run favicon` twice and comparing each output's sha256.
 *
 * The SVG embeds a `prefers-color-scheme: dark` style override; that
 * branch is dropped during rasterization (Sharp renders the default
 * light-mode `--accent` fill). PNG fallbacks therefore track the
 * light-mode brand color, which is fine: dark-mode users on browsers
 * that support SVG favicons get the SVG anyway, and iOS Home Screen
 * is a single-light surface.
 *
 * Run: bun run favicon
 */

import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SVG_IN = `${REPO_ROOT}/public/favicon.svg`;
const PNG_FAVICON = `${REPO_ROOT}/public/favicon-32.png`;
const PNG_APPLE = `${REPO_ROOT}/public/apple-touch-icon-180.png`;
const ICO_FAVICON = `${REPO_ROOT}/public/favicon.ico`;
const LOGO_SVG_IN = `${REPO_ROOT}/public/logo.svg`;
export const LOGO_SIZES = [512, 400] as const;
const ICO_SIZES = [16, 32, 48];
const FAVICON_SIZE = 32;
const APPLE_SIZE = 180;
// Light-mode `--accent` from src/styles/foundation.css, hex-equivalent of
// `oklch(46% 0.155 250)`. Kept in sync with public/favicon.svg's `.bg` fill.
const ACCENT_HEX = '#0058aa';

export async function renderLogoPng(svg: Buffer, size: number): Promise<Buffer> {
  return sharp(svg, { density: 288 })
    .resize(size, size, { kernel: 'lanczos3' })
    .flatten({ background: ACCENT_HEX })
    .png({ palette: true, quality: 100, effort: 10, colors: 64 })
    .toBuffer();
}

// A 6-byte ICONDIR, one 16-byte ICONDIRENTRY per image, then the PNG files.
function encodeIco(images: { size: number; png: Buffer }[]): Buffer {
  const directory = Buffer.alloc(6 + 16 * images.length);
  directory.writeUInt16LE(1, 2); // type: icon
  directory.writeUInt16LE(images.length, 4);
  let offset = directory.length;
  images.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i;
    directory.writeUInt8(size, entry); // width
    directory.writeUInt8(size, entry + 1); // height
    directory.writeUInt16LE(1, entry + 4); // color planes
    directory.writeUInt16LE(32, entry + 6); // bits per pixel
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([directory, ...images.map((image) => image.png)]);
}

async function main(): Promise<number> {
  const svg = await readFile(SVG_IN);

  const favicon = await sharp(svg, { density: 384 })
    .resize(FAVICON_SIZE, FAVICON_SIZE, { kernel: 'lanczos3' })
    .png({ palette: true, quality: 100, effort: 10, colors: 64 })
    .toBuffer();
  await writeFile(PNG_FAVICON, favicon);
  process.stderr.write(
    `wrote public/favicon-32.png  (${FAVICON_SIZE}x${FAVICON_SIZE}, ${favicon.length} bytes)\n`,
  );

  const apple = await sharp(svg, { density: 1536 })
    .resize(APPLE_SIZE, APPLE_SIZE, { kernel: 'lanczos3' })
    .flatten({ background: ACCENT_HEX })
    .png({ palette: true, quality: 100, effort: 10, colors: 64 })
    .toBuffer();
  await writeFile(PNG_APPLE, apple);
  process.stderr.write(
    `wrote public/apple-touch-icon-180.png  (${APPLE_SIZE}x${APPLE_SIZE}, ${apple.length} bytes)\n`,
  );

  // Windows decodes a PNG inside an ICO only as 32-bit RGBA, so no palette.
  const images = await Promise.all(
    ICO_SIZES.map(async (size) => ({
      size,
      png: await sharp(svg, { density: 384 })
        .resize(size, size, { kernel: 'lanczos3' })
        .ensureAlpha()
        .png({ compressionLevel: 9 })
        .toBuffer(),
    })),
  );
  const ico = encodeIco(images);
  await writeFile(ICO_FAVICON, ico);
  process.stderr.write(`wrote public/favicon.ico  (${ICO_SIZES.join('/')} px, ${ico.length} bytes)\n`);

  const logoSvg = await readFile(LOGO_SVG_IN);
  for (const size of LOGO_SIZES) {
    const logo = await renderLogoPng(logoSvg, size);
    await writeFile(`${REPO_ROOT}/public/logo-${size}.png`, logo);
    process.stderr.write(`wrote public/logo-${size}.png  (${size}x${size}, ${logo.length} bytes)\n`);
  }

  return 0;
}

if (import.meta.main) process.exit(await main());
