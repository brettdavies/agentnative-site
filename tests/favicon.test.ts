import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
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
