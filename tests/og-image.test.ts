// The site-wide social card: the name pages give it, and how each name is served.

import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emitShell, emitShellTemplate } from '../src/build/shell.mjs';
import { applyHeaders } from '../src/worker/headers';
import worker from '../src/worker/index';
import { substituteShell } from '../src/worker/shell-template';
import { requireDistBuild } from './helpers/dist';

const ROOT = join(import.meta.dir, '..');
const CARD = await readFile(join(ROOT, 'public', 'og-image.png'));
const VERSIONED = `/og-image-${createHash('sha256').update(CARD).digest('hex').slice(0, 12)}.png`;

const cardMeta = (url: string) => [
  `<meta property="og:image" content="${url}" />`,
  `<meta name="twitter:image" content="${url}" />`,
];

function headersFor(path: string, status = 200): Headers {
  return applyHeaders(new Response('png', { status }), {
    request: new Request(`https://anc.dev${path}`),
    servedMarkdown: false,
    pathname: path,
  }).headers;
}

describe('the site-wide social card', () => {
  test('a built page names the card by its content hash', () => {
    const html = emitShell({
      title: 'About',
      description: 'About anc.dev',
      canonicalPath: '/about',
      breadcrumb: 'About',
      bodyHtml: '<article>body</article>',
      themeInitJs: '',
    });
    for (const tag of cardMeta(`https://anc.dev${VERSIONED}`)) expect(html).toContain(tag);
  });

  test('a Worker-rendered page names the same file', () => {
    const html = substituteShell(emitShellTemplate({ themeInitJs: '' }), {
      title: 'Result',
      description: 'Result',
      canonicalPath: '/score/example.com',
      breadcrumb: 'example.com',
      body: '',
    });
    for (const tag of cardMeta(`https://anc.dev${VERSIONED}`)) expect(html).toContain(tag);
  });

  test('the content-hashed name is cached for a year', () => {
    expect(headersFor(VERSIONED).get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });

  test('/og-image.png takes the short cache', () => {
    expect(headersFor('/og-image.png').get('Cache-Control')).toBe(
      'public, max-age=300, s-maxage=86400, stale-while-revalidate=60',
    );
  });

  test('a retired hash is a plain 404 that is never stored, not the HTML page', async () => {
    const env = {
      ASSETS: { fetch: async () => new Response('', { status: 404 }) } as unknown as Fetcher,
    };
    const res = await worker.fetch(
      new Request('https://anc.dev/og-image-000000000000.png'),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  test('the build ships the card under both names', async () => {
    requireDistBuild(join(ROOT, 'dist'));
    for (const name of ['/og-image.png', VERSIONED]) {
      expect((await readFile(join(ROOT, 'dist', name))).equals(CARD)).toBe(true);
    }
  });
});
