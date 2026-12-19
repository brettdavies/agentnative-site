// Drift guard for src/shared/og-image.gen.ts, the social card's content-hashed name.

import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computeExpectedOgImageModule, generateOgImageModule } from '../src/build/00b-og-image-gen.mjs';

const scratch: string[] = [];

afterEach(async () => {
  while (scratch.length) await rm(scratch.pop() as string, { recursive: true, force: true });
});

describe('og-image-gen drift guard', () => {
  test('src/shared/og-image.gen.ts matches public/og-image.png (run bun run build to regenerate)', async () => {
    const expected = await computeExpectedOgImageModule();
    expect(await readFile(expected.path, 'utf8')).toBe(expected.content);
  });

  test('a stale module is rewritten and the run stops, then the next run passes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'anc-og-image-'));
    scratch.push(dir);
    const cardPath = join(dir, 'card.png');
    const cliCardPath = join(dir, 'cli-card.png');
    const genPath = join(dir, 'og-image.gen.ts');
    await writeFile(cardPath, 'redrawn card');
    await writeFile(cliCardPath, 'redrawn cli card');
    await writeFile(genPath, "export const SITE_OG_IMAGE_VERSIONED_PATH = '/og-image-000000000000.png';\n");

    await expect(generateOgImageModule({ cardPath, cliCardPath, genPath })).rejects.toThrow('out of date');
    const written = await readFile(genPath, 'utf8');
    expect(written).toContain("SITE_OG_IMAGE_VERSIONED_PATH = '/og-image-772959edb18c.png'");
    expect(written).toMatch(/CLI_OG_IMAGE_VERSIONED_PATH = '\/og-image-[0-9a-f]{12}\.png'/);
    expect(written).not.toContain("CLI_OG_IMAGE_VERSIONED_PATH = '/og-image-772959edb18c.png'");

    expect((await generateOgImageModule({ cardPath, cliCardPath, genPath })).path).toBe(genPath);
  });
});
