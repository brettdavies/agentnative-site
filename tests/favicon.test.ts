import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { LOGO_SIZES, renderLogoPng } from '../scripts/favicon/generate';
import { requireDistBuild } from './helpers/dist';
import { REPO_ROOT } from './helpers/workflows';

const DIST_DIR = join(REPO_ROOT, 'dist');
const HEADER_BYTES = 6;
const ENTRY_BYTES = 16;

describe('favicon.ico (built dist/)', () => {
  test('is an ICO holding 16, 32 and 48 px RGBA PNG images', async () => {
    requireDistBuild(DIST_DIR);
    const ico = await readFile(join(DIST_DIR, 'favicon.ico'));

    // ICONDIR: reserved, type (1 = icon), image count.
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 3]);

    const sizes: number[] = [];
    let end = HEADER_BYTES + 3 * ENTRY_BYTES;
    for (let i = 0; i < 3; i++) {
      const entry = HEADER_BYTES + i * ENTRY_BYTES;
      const width = ico.readUInt8(entry);
      const height = ico.readUInt8(entry + 1);
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      expect(offset).toBe(end);
      end = offset + length;
      const image = await sharp(ico.subarray(offset, end)).metadata();
      expect(image).toMatchObject({ format: 'png', width, height, channels: 4 });
      sizes.push(width);
    }
    expect(sizes).toEqual([16, 32, 48]);
    expect(ico.length).toBe(end);
  });
});

describe('square logos', () => {
  const PUBLIC_DIR = join(REPO_ROOT, 'public');

  test.each([...LOGO_SIZES])('logo-%i.png has its exact dimensions and no transparent pixel', async (size) => {
    const { data, info } = await sharp(await readFile(join(PUBLIC_DIR, `logo-${size}.png`)))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([size, size]);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 255) throw new Error(`logo-${size}.png has a non-opaque pixel at byte ${i}`);
    }
  });

  test('logo.svg declares width, height and viewBox and carries no <style> element', async () => {
    const svg = (await readFile(join(PUBLIC_DIR, 'logo.svg'))).toString('utf8');
    expect(svg).toMatch(/<svg[^>]*\swidth="512"/);
    expect(svg).toMatch(/<svg[^>]*\sheight="512"/);
    expect(svg).toMatch(/<svg[^>]*\sviewBox="0 0 32 32"/);
    expect(svg).not.toMatch(/<style[\s>]/i);
    expect(svg).not.toContain('prefers-color-scheme');
  });

  test.each([...LOGO_SIZES])(
    'two renders of logo-%i.png are byte-identical and equal the committed file',
    async (size) => {
      const svg = await readFile(join(PUBLIC_DIR, 'logo.svg'));
      const first = await renderLogoPng(svg, size);
      const second = await renderLogoPng(svg, size);
      expect(first.equals(second)).toBe(true);
      expect(first.equals(await readFile(join(PUBLIC_DIR, `logo-${size}.png`)))).toBe(true);
    },
  );

  test('the build copies all three into dist/', async () => {
    requireDistBuild(DIST_DIR);
    for (const name of ['logo.svg', ...LOGO_SIZES.map((size) => `logo-${size}.png`)]) {
      const built = await readFile(join(DIST_DIR, name));
      expect(built.equals(await readFile(join(PUBLIC_DIR, name)))).toBe(true);
    }
  });
});
