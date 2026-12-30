// Agent-shaped integration tests — exercise the Worker via fetch() rather
// than a rendered browser. Covers the CN decision table from a live-server
// angle (the unit tests cover the logic in isolation; this checks the
// bindings + routing end-to-end) plus the llms.txt / llms-full.txt shape
// and the Link-header advertisement.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { SITE_OG_IMAGE_VERSIONED_PATH } from '../../src/shared/og-card';
import { PRINCIPLE_COUNT, SUB_PAGE_NAMES } from '../helpers/site-facts';

const BASE = 'http://localhost:8787';

// Default curl: Accept */* and a curl/ User-Agent. Playwright's API context
// otherwise sends a Chrome UA, which would miss the markdown-UA rewrite path.
const CURL = { 'user-agent': 'curl/8.7.1', accept: '*/*' } as const;

async function sha256(path: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
}

test.describe('CN decision table — live Worker', () => {
  test('GET /p3 no Accept → text/html, Link + X-Llms-Txt headers', async ({ request }) => {
    const res = await request.get(`${BASE}/p3`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/html');
    expect(res.headers()['link']).toContain('</p3.md>');
    expect(res.headers()['link']).toContain('rel="alternate"');
    expect(res.headers()['x-llms-txt']).toBe('/llms.txt');
  });

  test('GET /p3 with Accept: text/markdown → markdown body + noindex', async ({ request }) => {
    const res = await request.get(`${BASE}/p3`, { headers: { accept: 'text/markdown' } });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
    expect(res.headers()['x-robots-tag']).toBe('noindex');
    // Worker rewrites the asset lookup to /p3.md — body matches the build
    // artifact (which is the source with site-internal links absolutified
    // by absolutifyMarkdownLinks; see src/build/util.mjs:123 and the
    // build-time invariant at src/build/build.mjs:153).
    const expected = await sha256(`${process.cwd()}/dist/p3.md`);
    const actual = createHash('sha256')
      .update(await res.text())
      .digest('hex');
    expect(actual).toBe(expected);
  });

  test('GET /p3.md returns the absolutified markdown twin from dist', async ({ request }) => {
    const res = await request.get(`${BASE}/p3.md`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
    const expected = await sha256(`${process.cwd()}/dist/p3.md`);
    const actual = createHash('sha256')
      .update(await res.text())
      .digest('hex');
    expect(actual).toBe(expected);
  });

  test('GET /p3 with q-value header → html wins', async ({ request }) => {
    const res = await request.get(`${BASE}/p3`, {
      headers: { accept: 'text/html,text/markdown;q=0.9' },
    });
    expect(res.headers()['content-type']).toContain('text/html');
  });

  test('GET / Accept: text/markdown → /index.md', async ({ request }) => {
    const res = await request.get(`${BASE}/`, { headers: { accept: 'text/markdown' } });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
  });

  test('bare curl GET / is markdown with Vary Accept, User-Agent', async ({ request }) => {
    const res = await request.get(`${BASE}/`, { headers: CURL });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
    expect(res.headers()['vary']).toBe('Accept, User-Agent');
    // wrangler dev is not skip-Worker proof; do not assert Cf-Cache-Status.
    const md = await res.text();
    expect(md.toLowerCase()).not.toContain('live-score');
    expect(md.toLowerCase()).not.toContain('turnstile');
    expect(md).not.toContain('/api/score');
    expect(md).toMatch(/## (CLI|Web) /);
  });

  test('Chrome GET /about is HTML with Vary; curl is markdown', async ({ request }) => {
    const html = await request.get(`${BASE}/about`, {
      headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 Chrome/120.0 Safari/537.36' },
    });
    expect(html.status()).toBe(200);
    expect(html.headers()['content-type']).toContain('text/html');
    expect(html.headers()['vary']).toBe('Accept, User-Agent');
    const md = await request.get(`${BASE}/about`, { headers: CURL });
    expect(md.headers()['content-type']).toContain('text/markdown');
    expect(md.headers()['vary']).toBe('Accept, User-Agent');
  });

  test('HTML GET / then curl */* is markdown with boards, not the HTML object', async ({ request }) => {
    const html = await request.get(`${BASE}/`, {
      headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 Chrome/120.0 Safari/537.36' },
    });
    expect(html.headers()['content-type']).toContain('text/html');
    const curl = await request.get(`${BASE}/`, { headers: CURL });
    expect(curl.headers()['content-type']).toContain('text/markdown');
    expect(curl.headers()['vary']).toBe('Accept, User-Agent');
    const md = await curl.text();
    expect(md).toMatch(/## (CLI|Web) /);
  });

  test('HTML GET / then Accept text/markdown is markdown, not the HTML object', async ({ request }) => {
    await request.get(`${BASE}/`, {
      headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 Chrome/120.0 Safari/537.36' },
    });
    const md = await request.get(`${BASE}/`, { headers: { accept: 'text/markdown' } });
    expect(md.headers()['content-type']).toContain('text/markdown');
    expect(md.headers()['vary']).toBe('Accept, User-Agent');
  });

  test('HEAD /p3 includes Link header', async ({ request }) => {
    const res = await request.fetch(`${BASE}/p3`, { method: 'HEAD' });
    expect(res.headers()['link']).toContain('rel="alternate"');
  });
});

test.describe('llms.txt + llms-full.txt — live', () => {
  test('bare curl GET /llms.txt is 200 text/plain, not a rewritten 404', async ({ request }) => {
    const res = await request.get(`${BASE}/llms.txt`, { headers: CURL });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/text\/plain/);
    expect(res.headers()['content-type']).not.toContain('markdown');
    const body = await res.text();
    expect(body).toMatch(/^#\s+/m);
    expect(body).not.toMatch(/^# Not found/m);
  });

  test('/llms.txt is the llmstxt.org shape with guides, the CLI standard and pages', async ({ request }) => {
    const res = await request.get(`${BASE}/llms.txt`);
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toMatch(/^#\s+/m);
    expect(body).toMatch(/^>\s+/m);
    expect(body).toContain('## Guides');
    expect(body).toContain('## CLI standard');
    const bullets = body.match(/^-\s+\[[^\]]+\]\([^)]*\/p\d+\.md\)$/gm) ?? [];
    expect(bullets.length).toBe(PRINCIPLE_COUNT);
    expect(body).toContain('## Pages');
    const expectedPages = SUB_PAGE_NAMES;
    const section = (heading: string) => body.slice(body.indexOf(`## ${heading}`)).split(/\n## /)[0];
    // The pages of measured figures are sub-pages too, listed under "Data".
    const pageLinks =
      `${section('Data')}\n${section('Pages')}`.match(/^-\s+\[[^\]]+\]\([^)]*\/([a-z-]+)\.md\)$/gm) ?? [];
    const linkedPageNames = new Set(pageLinks.map((line) => line.match(/\/([a-z-]+)\.md\)/)?.[1]).filter(Boolean));
    for (const name of expectedPages) {
      expect(linkedPageNames).toContain(name);
    }
    expect(pageLinks.length).toBe(expectedPages.length);

    expect(body).toContain('## Skill');
    expect(body).toMatch(/\[Skill \(HTML\)\]\([^)]*\/skill\.md\)/);
    expect(body).toMatch(/\[Skill \(canonical JSON\)\]\([^)]*\/skill\.json\)/);

    expect(body.indexOf('## Website scorecards')).toBeGreaterThan(-1);
    expect(body.indexOf('## Website scorecards')).toBeLessThan(body.indexOf('## CLI scorecards'));
    expect(body).toMatch(/\[CLI leaderboard\]\([^)]*\/scorecards\.md\)/);
    expect(body).toMatch(/\[Coverage Matrix\]\([^)]*\/coverage\.md\)/);
  });

  test('/llms-full.txt is served in a single fetch with concatenation delimiters', async ({ request }) => {
    const res = await request.get(`${BASE}/llms-full.txt`);
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain('Source: ');
    expect(body).toContain('Canonical-Markdown: ');
    expect(body).toContain('\n---\n');
  });
});

test.describe('assets', () => {
  test('GET /fonts/uncut-sans-variable.woff2 serves as immutable', async ({ request }) => {
    const res = await request.get(`${BASE}/fonts/uncut-sans-variable.woff2`);
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toContain('immutable');
  });

  test('GET the content-hashed social card serves as immutable', async ({ request }) => {
    const res = await request.get(`${BASE}${SITE_OG_IMAGE_VERSIONED_PATH}`);
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('GET /og-image.png serves on the short cache', async ({ request }) => {
    const res = await request.get(`${BASE}/og-image.png`);
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toContain('max-age=300');
    expect(res.headers()['cache-control']).not.toContain('immutable');
  });

  test('GET /robots.txt is served', async ({ request }) => {
    const res = await request.get(`${BASE}/robots.txt`);
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain('User-agent: *');
  });
});
