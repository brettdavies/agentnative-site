// Hosted skill package install verification against the local Worker. It
// fetches /skill.json, downloads the archive the record names, checks the
// digest, and runs the manual install block from /skill.md into a sandbox
// HOME for every advertised destination.
//
// The record names the origin the build targeted (https://anc.dev unless
// PUBLIC_BASE_URL was set), so the spec keeps only the archive path from
// `source.url` and fetches it from the local Worker.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const BASE = 'http://localhost:8787';
const HTML_ACCEPT = 'text/html,application/xhtml+xml';

interface Record_ {
  version: string;
  destinations: Record<string, string>;
  install: Record<string, string>;
  source: {
    url: string;
    digest: string;
    size: number;
    media_type: string;
    files: Array<{ digest: string; path: string; size: number }>;
  };
}

async function fetchRecord(request: import('@playwright/test').APIRequestContext): Promise<Record_> {
  const res = await request.get(`${BASE}/skill.json`);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('application/json');
  return (await res.json()) as Record_;
}

function localArchiveUrl(record: Record_): string {
  return `${BASE}${new URL(record.source.url).pathname}`;
}

function sha256(bytes: Uint8Array): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** The three-line manual install block on /skill.md, aimed at the local Worker. */
function manualInstall(markdown: string, record: Record_, dest: string): string {
  const block = [...markdown.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).find((b) => b.includes('tar -xzf'));
  if (!block) throw new Error('/skill.md has no manual install block');
  const origin = new URL(record.source.url).origin;
  return block.replaceAll(origin, BASE).replaceAll('<dest>', `'${dest}'`).replace('shasum -a 256', 'sha256sum');
}

test.describe('hosted skill package', () => {
  test('the record names an archive that hashes to its digest, with no Content-Encoding', async ({ request }) => {
    const record = await fetchRecord(request);
    expect(record.source.media_type).toBe('application/gzip');
    const res = await request.get(localArchiveUrl(record));
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('application/gzip');
    expect(res.headers()['content-encoding']).toBeUndefined();
    const bytes = await res.body();
    expect(sha256(bytes)).toBe(record.source.digest);
    expect(bytes.length).toBe(record.source.size);
  });

  test('the version pointer is the record version under every Accept', async ({ request }) => {
    const record = await fetchRecord(request);
    for (const accept of ['*/*', 'text/markdown', HTML_ACCEPT]) {
      const res = await request.get(`${BASE}/.well-known/agent-skills/agent-native-cli/VERSION`, {
        headers: { accept },
      });
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain('text/plain');
      expect(`${accept}: ${(await res.text()).trim()}`).toBe(`${accept}: ${record.version}`);
    }
  });

  test('the manual install block lands the record files at every advertised destination', async ({ request }) => {
    const record = await fetchRecord(request);
    const page = await request.get(`${BASE}/skill.md`, { headers: { accept: 'text/markdown' } });
    expect(page.status()).toBe(200);
    const markdown = await page.text();
    expect(Object.keys(record.destinations).length).toBeGreaterThanOrEqual(1);

    for (const [host, destination] of Object.entries(record.destinations)) {
      const home = mkdtempSync(join(tmpdir(), `anc-install-${host}-`));
      try {
        const dest = join(home, destination.slice(2));
        execFileSync('bash', ['-c', manualInstall(markdown, record, dest)], {
          cwd: home,
          env: { ...process.env, HOME: home },
          stdio: 'pipe',
        });
        expect({ host, skill: statSync(join(dest, 'SKILL.md')).isFile() }).toEqual({ host, skill: true });
        accessSync(join(dest, 'bin/check-update'), constants.X_OK);
        for (const file of record.source.files) {
          expect({ host, path: file.path, digest: sha256(readFileSync(join(dest, file.path))) }).toEqual({
            host,
            path: file.path,
            digest: file.digest,
          });
        }
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    }
  });

  test('every install line is an anc verb for a destination host', async ({ request }) => {
    const record = await fetchRecord(request);
    expect(Object.keys(record.install)).toEqual(Object.keys(record.destinations));
    for (const [host, command] of Object.entries(record.install)) {
      expect({ host, command }).toEqual({ host, command: `anc skill install ${host}` });
    }
  });

  test('/skill serves HTML to a browser and the markdown twin to Accept: text/markdown', async ({ request }) => {
    const record = await fetchRecord(request);
    const html = await request.get(`${BASE}/skill`, { headers: { accept: HTML_ACCEPT } });
    expect(html.headers()['content-type']).toContain('text/html');
    expect(await html.text()).toContain('<h1');
    const md = await request.get(`${BASE}/skill`, { headers: { accept: 'text/markdown' } });
    expect(md.headers()['content-type']).toContain('text/markdown');
    const body = await md.text();
    expect(body).toContain(record.source.digest);
    expect(body).toContain(record.version);
  });

  test('/skill registers get_skill_package and the tool answers with the record version and digest', async ({
    page,
    request,
  }) => {
    const record = await fetchRecord(request);
    await page.addInitScript(() => {
      const captured: unknown[] = [];
      (window as Window & { __ancTools?: unknown[] }).__ancTools = captured;
      Object.defineProperty(document, 'modelContext', {
        configurable: true,
        value: {
          registerTool(tool: unknown) {
            captured.push(tool);
            return Promise.resolve();
          },
        },
      });
    });
    await page.goto(`${BASE}/skill`);
    await page.waitForFunction(() => ((window as Window & { __ancTools?: unknown[] }).__ancTools ?? []).length > 0);
    const names = await page.evaluate(() =>
      ((window as Window & { __ancTools?: Array<{ name: string }> }).__ancTools ?? []).map((tool) => tool.name),
    );
    expect(names).toContain('get_skill_package');
    const answer = await page.evaluate(async () => {
      type Executable = { name: string; execute: (input: Record<string, unknown>) => Promise<string> };
      const tools = (window as Window & { __ancTools?: Executable[] }).__ancTools ?? [];
      return (await tools.find((tool) => tool.name === 'get_skill_package')?.execute({})) ?? '';
    });
    expect(answer).toContain(`agent-native-cli ${record.version}`);
    expect(answer).toContain(record.source.digest);
  });
});
