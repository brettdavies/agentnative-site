// Gateway page-record tests. The record is emitted in default.fetch after
// the Cached dispatch resolves, from the original request (the gateway
// deletes or rewrites the User-Agent before the inner Worker runs) and the
// returned response, so a cache HIT that never runs Cached still leaves a
// record. Static assets and /api/ paths leave none.

import { afterEach, describe, expect, test } from 'bun:test';
import worker, { type Env } from '../src/worker/index';
import type { LogRecord } from '../src/worker/telemetry/log';
import { recordPageRequest } from '../src/worker/telemetry/page-request';
import type { ViewTally } from '../src/worker/telemetry/view-tally';
import { captureLogs, type LogCapture } from './helpers/log-capture';
import { unreachableTallyNamespace } from './helpers/view-tally-state';

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.60 Safari/537.36';
const SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const REQUESTS_UA = 'python-requests/2.31.0';
const GPTBOT_UA =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)';
const OBSCURE_BROWSER_UA = 'Mozilla/5.0 (compatible; ObscureBrowser/1.0) AppleWebKit/605.1';

const BROWSER_FIELDS = ['browser_family', 'browser_version', 'engine', 'engine_version', 'os_family'] as const;

// The bucket depends on wall-clock time between two Date.now() calls, so a
// record is checked for membership rather than pinned to one bucket.
const MS_BUCKETS: readonly string[] = ['<50', '50-200', '200-1000', '>1000'];

type Canned = { status?: number; contentType?: string; cacheStatus?: string; age?: string };

function cachedCtx(canned: Canned = {}, seen: Request[] = []): ExecutionContext {
  return {
    exports: {
      Cached: {
        fetch(request: Request) {
          seen.push(request);
          const headers = new Headers({ 'content-type': canned.contentType ?? 'text/html; charset=utf-8' });
          if (canned.cacheStatus) headers.set('cf-cache-status', canned.cacheStatus);
          if (canned.age) headers.set('age', canned.age);
          return new Response('inner', { status: canned.status ?? 200, headers });
        },
      },
    },
  } as unknown as ExecutionContext;
}

function assetsEnv(contentType: string): Env {
  return {
    ASSETS: {
      async fetch(): Promise<Response> {
        return new Response('asset', { headers: { 'content-type': contentType } });
      },
    } as unknown as Fetcher,
  };
}

function request(
  url: string,
  opts: { ua?: string; accept?: string; method?: string; extra?: Record<string, string> } = {},
) {
  const headers = new Headers({ host: new URL(url).host, ...(opts.extra ?? {}) });
  if (opts.ua !== undefined) headers.set('user-agent', opts.ua);
  if (opts.accept !== undefined) headers.set('accept', opts.accept);
  return new Request(url, { method: opts.method ?? 'GET', headers });
}

function pageRecords(logs: LogCapture): LogRecord[] {
  return logs.records.map((r) => r.record).filter((r) => r.scope === 'page.request');
}

let logs: LogCapture;

afterEach(() => {
  logs.restore();
});

describe('page.request at the gateway', () => {
  test('a browser request records family, major.minor, engine, and OS with a null agent name', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/about', { ua: CHROME_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx(),
    );
    const [{ ms_bucket, ...record }] = pageRecords(logs);
    expect(MS_BUCKETS).toContain(String(ms_bucket));
    expect(record).toEqual({
      scope: 'page.request',
      path: '/about',
      method: 'GET',
      status: 200,
      format: 'html',
      cache_status: null,
      cache_age_present: false,
      client_class: 'browser',
      agent_name: null,
      browser_family: 'Chrome',
      browser_version: '124.0',
      engine: 'Blink',
      engine_version: '124.0',
      os_family: 'Windows',
    });
  });

  test('an agent request records the canonical agent name and no browser fields', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/about', { ua: GPTBOT_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx(),
    );
    const [record] = pageRecords(logs);
    expect(record.client_class).toBe('ai-crawler');
    expect(record.agent_name).toBe('GPTBot');
    for (const key of BROWSER_FIELDS) {
      expect(key in record).toBe(false);
    }
  });

  test('a browser outside the brand tables records every browser field present as null', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/about', { ua: OBSCURE_BROWSER_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx(),
    );
    const [record] = pageRecords(logs);
    expect(record.client_class).toBe('browser');
    for (const key of BROWSER_FIELDS) {
      expect(key in record).toBe(true);
      expect(record[key]).toBeNull();
    }
  });

  test('the class comes from the original request, not the rewritten one the inner Worker sees', async () => {
    logs = captureLogs();
    const seen: Request[] = [];
    await worker.fetch(request('https://anc.dev/about', { ua: REQUESTS_UA }), assetsEnv('x'), cachedCtx({}, seen));
    expect(seen[0].headers.get('user-agent')).toBe('curl/');
    const [record] = pageRecords(logs);
    expect(record.client_class).toBe('cli-client');
    expect(record.agent_name).toBe('python-requests');
  });

  test('a markdown twin records the served format', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/about.md', { ua: SAFARI_UA }),
      assetsEnv('x'),
      cachedCtx({ contentType: 'text/markdown; charset=utf-8' }),
    );
    const [record] = pageRecords(logs);
    expect(record.format).toBe('markdown');
    expect(record.path).toBe('/about.md');
    expect(record.browser_family).toBe('Safari');
    expect(record.browser_version).toBe('17.4');
    expect(record.engine).toBe('WebKit');
    expect(record.os_family).toBe('macOS');
  });

  test('a cache HIT still records, asserted at the gateway where Cached does not run', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/', { ua: CHROME_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx({ cacheStatus: 'HIT', age: '12' }),
    );
    const records = pageRecords(logs);
    expect(records).toHaveLength(1);
    expect(records[0].cache_status).toBe('HIT');
    expect(records[0].cache_age_present).toBe(true);
    expect(records[0].path).toBe('/');
  });

  test('the path never carries the query string', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/web-audit?url=https://secret.example', { ua: CHROME_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx(),
    );
    const [record] = pageRecords(logs);
    expect(record.path).toBe('/web-audit');
    expect(JSON.stringify(record)).not.toContain('secret.example');
  });

  test('a path past the cap is cut and flagged; an ordinary path carries no flag', async () => {
    logs = captureLogs();
    await worker.fetch(
      request(`https://anc.dev/${'a'.repeat(5000)}`, { ua: CHROME_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx({ status: 404 }),
    );
    await worker.fetch(
      request('https://anc.dev/about', { ua: CHROME_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx(),
    );
    const [flooded, ordinary] = pageRecords(logs);
    expect(flooded.path).toHaveLength(256);
    expect(flooded.path_truncated).toBe(true);
    expect('path_truncated' in ordinary).toBe(false);
  });

  test('/api/score and a static asset emit no page.request', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/api/score', { ua: CHROME_UA, accept: 'application/json' }),
      assetsEnv('x'),
      cachedCtx({ contentType: 'application/json' }),
    );
    await worker.fetch(
      request('https://anc.dev/js/nav.js', { ua: CHROME_UA }),
      assetsEnv('x'),
      cachedCtx({ contentType: 'text/javascript' }),
    );
    await worker.fetch(
      request('https://anc.dev/og-image.png', { ua: CHROME_UA }),
      assetsEnv('x'),
      cachedCtx({ contentType: 'image/png' }),
    );
    expect(pageRecords(logs)).toHaveLength(0);
  });

  test('a POST to /mcp emits no page.request', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/mcp', { ua: REQUESTS_UA, method: 'POST', accept: 'application/json' }),
      assetsEnv('x'),
      cachedCtx({ contentType: 'application/json' }),
    );
    expect(pageRecords(logs)).toHaveLength(0);
  });

  test('a 404 page is recorded with its status', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/nope', { ua: CHROME_UA, accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx({ status: 404 }),
    );
    const [record] = pageRecords(logs);
    expect(record.status).toBe(404);
  });

  test('exactly one record per request through the real inner Worker as well', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/about', { ua: CHROME_UA, accept: 'text/html' }),
      assetsEnv('text/html; charset=utf-8'),
      {} as ExecutionContext,
    );
    const records = pageRecords(logs);
    expect(records).toHaveLength(1);
    expect(records[0].path).toBe('/about');
    expect(records[0].client_class).toBe('browser');
  });

  test('a failure while building the record never reaches the caller', () => {
    logs = captureLogs();
    const broken = { url: 'not a url', method: 'GET', headers: new Headers() } as unknown as Request;
    expect(() => recordPageRequest(broken, new Response('x'), 1)).not.toThrow();
    expect(pageRecords(logs)).toHaveLength(0);
  });

  test('an unknown client records only the unknown class and a null agent name', async () => {
    logs = captureLogs();
    await worker.fetch(
      request('https://anc.dev/about', { ua: 'SuperSecretAgent/9.9 (token-that-must-not-leak)', accept: 'text/html' }),
      assetsEnv('x'),
      cachedCtx(),
    );
    const [record] = pageRecords(logs);
    expect(record.client_class).toBe('unknown');
    expect(record.agent_name).toBeNull();
    expect(JSON.stringify(record)).not.toContain('SuperSecret');
  });
});

const GOOGLEBOT_UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const SEARCH_PRESENCE_UA =
  'search-presence/1.0 (+https://github.com/brettdavies/agent-skills/tree/main/search-presence)';
const SITEMAP_WALK_UA = 'anc-sitemap-walk/1.0 (+https://github.com/brettdavies/agentnative-site)';
const MARKDOWN = 'text/markdown; charset=utf-8';

/** A tally that records each call it receives, arguments included. */
function recordingTally() {
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    async (...args: unknown[]) =>
      void calls.push([name, ...args]);
  const namespace = {
    idFromName: (name: string) => ({ name }),
    get: () => ({ addView: record('addView'), addWalk: record('addWalk') }),
  } as unknown as DurableObjectNamespace<ViewTally>;
  return { namespace, calls };
}

/** One request through the gateway, with the work it queued behind the response settled. */
async function serve(
  req: Request,
  canned: Canned = {},
  tally: DurableObjectNamespace<ViewTally> = recordingTally().namespace,
): Promise<Response> {
  const queued: Promise<unknown>[] = [];
  const ctx = { ...cachedCtx(canned), waitUntil: (task: Promise<unknown>) => void queued.push(task) };
  const env: Env = { ...assetsEnv('text/html'), VIEW_TALLY: tally };
  const response = await worker.fetch(req, env, ctx as unknown as ExecutionContext);
  await Promise.all(queued);
  return response;
}

describe('the view tally at the gateway', () => {
  test('a served scorecard page counts one view under its target and client class', async () => {
    logs = captureLogs();
    const { namespace, calls } = recordingTally();
    await serve(request('https://anc.dev/score/ripgrep', { ua: GOOGLEBOT_UA, accept: 'text/html' }), {}, namespace);
    expect(calls).toEqual([['addView', 'ripgrep', 'search-crawler', expect.any(Number)]]);
  });

  test('the markdown twin counts as a view of the same scorecard', async () => {
    logs = captureLogs();
    const { namespace, calls } = recordingTally();
    await serve(
      request('https://anc.dev/score/ripgrep/md', { ua: 'curl/8.5.0' }),
      { contentType: MARKDOWN },
      namespace,
    );
    expect(calls).toEqual([['addView', 'ripgrep', 'cli-client', expect.any(Number)]]);
  });

  test.each<[string, string, string, Canned]>([
    ['a HEAD', 'HEAD', '/score/ripgrep', {}],
    ['a 404', 'GET', '/score/ripgrep', { status: 404 }],
    ['a redirect', 'GET', '/score/ripgrep', { status: 301 }],
    ['the JSON representation', 'GET', '/score/ripgrep/json', { contentType: 'application/json' }],
    ['the leaderboard', 'GET', '/scorecards', {}],
  ])('%s is not a view', async (_name, method, path, canned) => {
    logs = captureLogs();
    const { namespace, calls } = recordingTally();
    await serve(request(`https://anc.dev${path}`, { ua: GOOGLEBOT_UA, method }), canned, namespace);
    expect(calls).toEqual([]);
  });

  test.each([
    ['search-presence', SEARCH_PRESENCE_UA],
    ['anc-sitemap-walk', SITEMAP_WALK_UA],
  ])('a request from the %s walk counts under the walk and not as a view', async (walk, ua) => {
    logs = captureLogs();
    const { namespace, calls } = recordingTally();
    await serve(request('https://anc.dev/score/ripgrep', { ua, accept: 'text/html' }), {}, namespace);
    expect(calls).toEqual([['addWalk', walk, expect.any(Number)]]);
  });

  test('the count carries neither the client address nor any User-Agent text', async () => {
    logs = captureLogs();
    const { namespace, calls } = recordingTally();
    await serve(
      request('https://anc.dev/score/ripgrep', {
        ua: 'DistinctiveAgent/9.9 (+https://example.invalid)',
        accept: 'text/html',
        extra: { 'cf-connecting-ip': '203.0.113.9' },
      }),
      {},
      namespace,
    );
    expect(calls).toEqual([['addView', 'ripgrep', 'unknown', expect.any(Number)]]);
    expect(JSON.stringify(calls)).not.toMatch(/203\.0\.113\.9|DistinctiveAgent/);
  });

  test('a tally that cannot be reached leaves the response unchanged and records one lost count', async () => {
    logs = captureLogs();
    const response = await serve(
      request('https://anc.dev/score/ripgrep', { ua: CHROME_UA, accept: 'text/html' }),
      {},
      unreachableTallyNamespace(),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('inner');
    const lost = logs.records.filter((r) => r.record.scope === 'views.tally');
    expect(lost).toEqual([
      { level: 'warn', record: { scope: 'views.tally', count: 'view', error: 'tally unreachable' } },
    ]);
  });
});
