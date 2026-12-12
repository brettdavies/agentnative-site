// A Worker-built markdown twin or result-page JSON carries a body-hash ETag,
// and a conditional request that matches a response's tag gets 304 (RFC 9110
// §13.1.2, §15.4.5). The gateway answers: the cache and the asset binding
// never see the client's If-None-Match.

import { beforeEach, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import worker from '../src/worker/index';
import { _resetIndexCache } from '../src/worker/score/core';
import type { ViewTally } from '../src/worker/telemetry/view-tally';
import { answerConditional, withBodyTag, withoutConditional } from '../src/worker/validators';
import { requireDistBuild } from './helpers/dist';
import { REPO_ROOT } from './helpers/workflows';

const DIST_DIR = join(REPO_ROOT, 'dist');
const TAG = /^"[0-9a-f]{32}"$/;

function page(body: string, headers: Record<string, string> = {}, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=300', ...headers },
  });
}

function get(ifNoneMatch?: string, method = 'GET', path = '/x'): Request {
  return new Request(`https://anc.dev${path}`, {
    method,
    headers: ifNoneMatch === undefined ? {} : { 'if-none-match': ifNoneMatch },
  });
}

async function tagOf(body: string): Promise<string> {
  const etag = (await withBodyTag(get(), page(body))).headers.get('etag');
  if (etag === null) throw new Error('no etag');
  return etag;
}

describe('withBodyTag', () => {
  test('tags a 200 markdown page with a strong tag that follows the body, and keeps the body', async () => {
    const first = await tagOf('# a');
    expect(first).toMatch(TAG);
    expect(await tagOf('# a')).toBe(first);
    expect(await tagOf('# b')).not.toBe(first);
    expect(await (await withBodyTag(get(), page('# a'))).text()).toBe('# a');
  });

  test("tags a result page's JSON", async () => {
    const res = await withBodyTag(
      get(undefined, 'GET', '/score/ripgrep/json'),
      page('{}', { 'content-type': 'application/json' }),
    );
    expect(res.headers.get('etag')).toMatch(TAG);
  });

  // Production's edge analytics injection removes any tag an HTML page carries.
  test.each([
    ['an HTML page', get(), page('<p>a</p>', { 'content-type': 'text/html; charset=utf-8' })],
    [
      'an HTML result page',
      get(undefined, 'GET', '/score/ripgrep'),
      page('<p>a</p>', { 'content-type': 'text/html; charset=utf-8' }),
    ],
    [
      'JSON off the result paths',
      get(undefined, 'GET', '/mcp/server-card'),
      page('{}', { 'content-type': 'application/json' }),
    ],
  ])('gives %s no tag', async (_name, request, res) => {
    expect((await withBodyTag(request, res)).headers.get('etag')).toBeNull();
  });

  test('leaves a response that already has a tag alone', async () => {
    const asset = page('# a', { etag: '"asset-etag"' });
    expect(await withBodyTag(get(), asset)).toBe(asset);
  });

  test.each([
    ['a 404', page('<p>gone</p>', {}, 404)],
    ['a no-store page', page('<p>progress</p>', { 'cache-control': 'no-store' })],
    ['SVG', page('<svg/>', { 'content-type': 'image/svg+xml' })],
  ])('gives %s no tag', async (_name, res) => {
    expect((await withBodyTag(get(), res)).headers.get('etag')).toBeNull();
  });

  test('leaves a POST alone', async () => {
    const res = page('<p>a</p>');
    expect(await withBodyTag(new Request('https://anc.dev/x', { method: 'POST' }), res)).toBe(res);
  });
});

describe('answerConditional', () => {
  const ETAG = '"0123456789abcdef0123456789abcdef"';
  const ctx = { waitUntil: () => {} };

  test.each([
    ['the tag itself', ETAG],
    ['the weak form', `W/${ETAG}`],
    ['a list holding it', `"other", ${ETAG}`],
    ['*', '*'],
  ])('answers If-None-Match with %s with a 304 that keeps the 200 headers', async (_name, header) => {
    const res = answerConditional(
      get(header),
      page('<p>a</p>', { etag: ETAG, vary: 'Accept, User-Agent', 'content-length': '8' }),
      ctx,
    );
    expect(res.status).toBe(304);
    expect(await res.text()).toBe('');
    expect(res.headers.get('etag')).toBe(ETAG);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(res.headers.get('vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('content-length')).toBeNull();
  });

  test('answers a matching HEAD with 304 too', () => {
    expect(answerConditional(get(ETAG, 'HEAD'), page('', { etag: ETAG }), ctx).status).toBe(304);
  });

  test('reads the unsent body to its end after the 304, so a cache fill behind it completes', async () => {
    const chunks = ['a', 'b', 'c'];
    let read = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[read++];
        if (chunk === undefined) controller.close();
        else controller.enqueue(new TextEncoder().encode(chunk));
      },
      cancel() {
        cancelled = true;
      },
    });
    const queued: Promise<unknown>[] = [];
    const res = answerConditional(get(ETAG), new Response(body, { status: 200, headers: { etag: ETAG } }), {
      waitUntil: (task: Promise<unknown>) => void queued.push(task),
    });
    expect(res.status).toBe(304);
    await Promise.all(queued);
    expect(cancelled).toBe(false);
    expect(read).toBe(chunks.length + 1);
  });

  test.each([
    ['a tag that does not match', get('"0000"'), page('<p>a</p>', { etag: ETAG })],
    ['a response with no tag', get('*'), page('<p>a</p>')],
    ['a 404', get('*'), page('<p>gone</p>', { etag: ETAG }, 404)],
    [
      'a POST',
      new Request('https://anc.dev/x', { method: 'POST', headers: { 'if-none-match': '*' } }),
      page('ok', { etag: ETAG }),
    ],
  ])('passes through %s unchanged', (_name, request, res) => {
    expect(answerConditional(request, res, ctx)).toBe(res);
  });
});

describe('withoutConditional', () => {
  test("drops a GET's If-None-Match and keeps its other headers", () => {
    const request = new Request('https://anc.dev/x', { headers: { 'if-none-match': '"a"', accept: 'text/html' } });
    const stripped = withoutConditional(request);
    expect(stripped.headers.get('if-none-match')).toBeNull();
    expect(stripped.headers.get('accept')).toBe('text/html');
    expect(stripped.url).toBe(request.url);
  });
});

const seen: Array<string | null> = [];

/**
 * `dist/` served the way the asset binding serves it: `/x` answers with
 * `x.html`, and a HEAD answers with no body.
 */
const DIST_ASSETS = {
  async fetch(input: Request | string): Promise<Response> {
    if (typeof input !== 'string') seen.push(input.headers.get('if-none-match'));
    const path = new URL(typeof input === 'string' ? input : input.url).pathname;
    const head = typeof input !== 'string' && input.method === 'HEAD';
    for (const candidate of [path, `${path}.html`]) {
      try {
        const body = await readFile(join(DIST_DIR, candidate));
        return new Response(head ? null : body, { status: 200 });
      } catch {}
    }
    return new Response('not found', { status: 404 });
  },
} as unknown as Fetcher;

/** One request through the gateway, with the work it queued behind the response settled. */
async function send(method: string, path: string, headers: Record<string, string>, bindings: object = {}) {
  const queued: Promise<unknown>[] = [];
  const ctx = { waitUntil: (task: Promise<unknown>) => void queued.push(task) } as unknown as ExecutionContext;
  const response = await worker.fetch(
    new Request(`https://anc.dev${path}`, { method, headers }),
    { ASSETS: DIST_ASSETS, ...bindings },
    ctx,
  );
  await Promise.all(queued);
  return response;
}

describe('the gateway answers conditional requests', () => {
  beforeEach(() => {
    requireDistBuild(DIST_DIR);
    _resetIndexCache();
    seen.length = 0;
  });

  test.each([
    ['/score/ripgrep/md', '*/*'],
    ['/score/ripgrep/json', 'application/json'],
  ])('%s carries a tag and answers it with 304', async (path, accept) => {
    const first = await send('GET', path, { accept });
    const etag = first.headers.get('etag');
    expect(etag).toMatch(TAG);
    expect((await send('HEAD', path, { accept })).headers.get('etag')).toBe(etag);
    const again = await send('GET', path, { accept, 'if-none-match': etag ?? '' });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
  });

  test.each([
    ['/index.md', '*/*'],
    ['/scorecards.md', '*/*'],
    ['/', 'text/markdown'],
    ['/scorecards', 'text/markdown'],
  ])('a HEAD for %s (Accept: %s) carries the GET tag and is answered 304', async (path, accept) => {
    const etag = (await send('GET', path, { accept })).headers.get('etag');
    expect(etag).toMatch(TAG);
    expect((await send('HEAD', path, { accept })).headers.get('etag')).toBe(etag);
    expect((await send('HEAD', path, { accept, 'if-none-match': etag ?? '' })).status).toBe(304);
  });

  test('the HTML result page carries no tag', async () => {
    expect((await send('GET', '/score/ripgrep', { accept: 'text/html' })).headers.get('etag')).toBeNull();
  });

  test("the asset binding never sees the client's If-None-Match", async () => {
    await send('GET', '/p1.md', { accept: '*/*', 'if-none-match': '*' });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((header) => header !== null)).toEqual([]);
  });

  test("a static asset's own tag, matched by the client, gets a 304", async () => {
    const tagged = {
      async fetch(): Promise<Response> {
        return new Response('font', { status: 200, headers: { etag: '"asset-etag"', 'content-type': 'font/woff2' } });
      },
    } as unknown as Fetcher;
    const res = await send('GET', '/fonts/inter.woff2', { 'if-none-match': '"asset-etag"' }, { ASSETS: tagged });
    expect(res.status).toBe(304);
  });

  test('a scorecard page answered 304 still counts as a view', async () => {
    const views: string[] = [];
    const bindings = {
      VIEW_TALLY: {
        idFromName: (name: string) => ({ name }),
        get: () => ({ addView: async (target: string) => void views.push(target) }),
      } as unknown as DurableObjectNamespace<ViewTally>,
    };
    const etag = (await send('GET', '/score/ripgrep/md', { accept: '*/*' }, bindings)).headers.get('etag') ?? '';
    const again = await send('GET', '/score/ripgrep/md', { accept: '*/*', 'if-none-match': etag }, bindings);
    expect(again.status).toBe(304);
    expect(views).toEqual(['ripgrep', 'ripgrep']);
  });
});
