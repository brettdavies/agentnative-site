// The agent-traffic page: the Worker fills the built page's one placeholder,
// in the HTML and in the markdown twin, from the agent-resource counts over
// complete UTC days. Rows are seeded into a real ViewTally on bun:sqlite, and
// the clock is set so "today" and "complete" mean something fixed.

import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AGENT_TRAFFIC_PLACEHOLDER } from '../src/worker/agent-traffic-route';
import worker, { type Env } from '../src/worker/index';
import type { ResourceKind } from '../src/worker/telemetry/agent-resource';
import type { AgentName, ClientClass } from '../src/worker/telemetry/client-class';
import { LAKE_FRESHNESS_CRON } from '../src/worker/telemetry/lake-freshness';
import { captureLogs } from './helpers/log-capture';
import { type FakeTallyNamespace, fakeTallyNamespace, unreachableTallyNamespace } from './helpers/view-tally-state';

const NOW = Date.parse('2026-12-17T10:00:00Z');
const DAY_MS = 86_400_000;
const BUILT_DAY = '2026-12-10';

const PAGE_HTML = `<!doctype html>
<html><head><title>Agent traffic</title><meta property="article:modified_time" content="${BUILT_DAY}"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"TechArticle","headline":"Agent traffic","dateModified":"${BUILT_DAY}"}]}</script></head>
<body><article class="container doc"><h1>Which agents read anc.dev?</h1><h2>Figures</h2><div class="agent-traffic">${AGENT_TRAFFIC_PLACEHOLDER}</div></article></body></html>`;

const PAGE_TWIN = `---
title: Which agents read anc.dev?
description: Shares of requests by client class.
url: https://anc.dev/agent-traffic
dateModified: '${BUILT_DAY}'
---

# Which agents read anc.dev?

## Figures

${AGENT_TRAFFIC_PLACEHOLDER}
`;

function makeEnv(tally: FakeTallyNamespace | DurableObjectNamespace | undefined): Env {
  return {
    VIEW_TALLY: tally,
    ASSETS: {
      async fetch(request: Request | string): Promise<Response> {
        const path = new URL(typeof request === 'string' ? request : request.url).pathname;
        if (path === '/agent-traffic.md') {
          return new Response(PAGE_TWIN, {
            status: 200,
            headers: {
              'content-type': 'text/markdown; charset=utf-8',
              'content-length': String(PAGE_TWIN.length),
              etag: '"built-twin"',
              'last-modified': 'Wed, 10 Dec 2026 00:00:00 GMT',
            },
          });
        }
        return new Response(PAGE_HTML, {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'content-length': String(PAGE_HTML.length),
            etag: '"built-html"',
            'last-modified': 'Wed, 10 Dec 2026 00:00:00 GMT',
          },
        });
      },
    } as unknown as Fetcher,
  } as unknown as Env;
}

function ctx(): ExecutionContext {
  return { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
}

const atNoon = (day: string): number => Date.parse(`${day}T12:00:00Z`);

type Seed = { kind?: ResourceKind; clientClass: ClientClass; agent?: AgentName | null; n: number; day?: string };

/** Count `n` requests on a UTC day. */
async function seed(tally: FakeTallyNamespace, rows: Seed[]): Promise<void> {
  for (const { kind = 'llms-txt', clientClass, agent = null, n, day = '2026-12-01' } of rows) {
    for (let i = 0; i < n; i++) await tally.resources.addResource(kind, clientClass, agent, atNoon(day));
  }
}

/** The days before today, each holding one request: yesterday back through `days` days. */
async function completeDays(tally: FakeTallyNamespace, days: number): Promise<void> {
  for (let i = 1; i <= days; i++) {
    await seed(tally, [{ clientClass: 'browser', n: 1, day: new Date(NOW - i * DAY_MS).toISOString().slice(0, 10) }]);
  }
}

type Rep = 'html' | 'markdown';

async function page(env: Env, rep: Rep = 'html', init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('accept', rep === 'markdown' ? 'text/markdown' : 'text/html');
  return worker.fetch(new Request('https://anc.dev/agent-traffic', { ...init, headers }), env, ctx());
}

beforeEach(() => setSystemTime(new Date(NOW)));
afterEach(() => setSystemTime());

describe('the window', () => {
  test('30 complete days read "the 30 days to <yesterday>", with no count anywhere', async () => {
    const tally = fakeTallyNamespace();
    // The first recorded day is partial, so the window starts the day after it.
    await seed(tally, [{ clientClass: 'browser', n: 1, day: '2026-11-16' }]);
    await completeDays(tally, 30);
    await seed(tally, [
      { clientClass: 'ai-crawler', agent: 'GPTBot', n: 40 },
      { clientClass: 'browser', n: 30 },
      { clientClass: 'ai-fetcher', agent: 'ChatGPT-User', n: 20 },
      { clientClass: 'cli-client', agent: 'curl', n: 10 },
    ]);
    const env = makeEnv(tally);
    const html = await (await page(env)).text();
    const twin = await (await page(env, 'markdown')).text();
    // 40 crawler requests of 130 llms.txt requests (the 30 seeded browser days add 30 more browser ones).
    expect(html).toContain('requests in the 30 days to 2026-12-16 came from');
    expect(html).toContain('<code>/llms.txt</code>');
    expect(twin).toContain('requests in the 30 days to 2026-12-16 came from');
    expect(twin).toContain('`/llms.txt`');
    for (const body of [html, twin]) {
      expect(body).toContain('anc.dev');
      expect(body).not.toContain('{{');
      expect(body).not.toMatch(/\b\d+ requests\b/);
      expect(body).not.toMatch(/\b\d+ (total|calls|hits)\b/);
    }
  });

  test('the shares are whole percents of the kind total and name the client class', async () => {
    const tally = fakeTallyNamespace();
    await seed(tally, [
      { clientClass: 'browser', n: 1, day: '2026-12-14' },
      { clientClass: 'ai-crawler', agent: 'GPTBot', n: 40, day: '2026-12-15' },
      { clientClass: 'browser', n: 30, day: '2026-12-15' },
      { clientClass: 'ai-fetcher', agent: 'ChatGPT-User', n: 20, day: '2026-12-15' },
      { clientClass: 'cli-client', agent: 'curl', n: 10, day: '2026-12-16' },
    ]);
    const twin = await (await page(makeEnv(tally), 'markdown')).text();
    // 101 requests in the window from the first day on: the day-14 row is the first, partial day.
    expect(twin).toContain('40% of `/llms.txt` requests in the 2 days to 2026-12-16 came from AI crawlers.');
    expect(twin).toContain('30% of `/llms.txt` requests in the 2 days to 2026-12-16 came from browsers.');
    expect(twin).toContain('20% of `/llms.txt` requests in the 2 days to 2026-12-16 came from AI fetchers.');
    expect(twin).toContain('10% of `/llms.txt` requests in the 2 days to 2026-12-16 came from command-line clients.');
    expect(twin).toContain('40% of `/llms.txt` requests in the 2 days to 2026-12-16 came from GPTBot.');
  });

  test('12 complete days read "the 12 days to <date>"', async () => {
    const tally = fakeTallyNamespace();
    await seed(tally, [{ clientClass: 'browser', n: 1, day: '2026-12-04' }]);
    await completeDays(tally, 12);
    await seed(tally, [{ clientClass: 'browser', n: 20, day: '2026-12-10' }]);
    const twin = await (await page(makeEnv(tally), 'markdown')).text();
    expect(twin).toContain('in the 12 days to 2026-12-16 came from browsers');
  });

  test('a window longer than 30 days is the last 30', async () => {
    const tally = fakeTallyNamespace();
    await seed(tally, [{ clientClass: 'browser', n: 1, day: '2026-10-01' }]);
    await seed(tally, [{ clientClass: 'browser', n: 20, day: '2026-12-10' }]);
    const twin = await (await page(makeEnv(tally), 'markdown')).text();
    expect(twin).toContain('in the 30 days to 2026-12-16 came from browsers');
  });

  test('only the partial first day recorded: nothing yet, no figures', async () => {
    const tally = fakeTallyNamespace();
    await seed(tally, [{ clientClass: 'browser', n: 50, day: '2026-12-16' }]);
    const twin = await (await page(makeEnv(tally), 'markdown')).text();
    expect(twin).toContain('Counting has recorded nothing yet');
    expect(twin).not.toContain('% of');
    expect(twin).not.toContain('{{');
  });

  test('no rows at all: nothing yet', async () => {
    const html = await (await page(makeEnv(fakeTallyNamespace()))).text();
    expect(html).toContain('Counting has recorded nothing yet');
    expect(html).not.toContain('{{');
  });

  test("today's partial day is never in the window", async () => {
    const tally = fakeTallyNamespace();
    await seed(tally, [
      { clientClass: 'browser', n: 1, day: '2026-12-14' },
      { clientClass: 'browser', n: 20, day: '2026-12-15' },
      { clientClass: 'ai-crawler', agent: 'GPTBot', n: 500, day: '2026-12-17' },
    ]);
    const twin = await (await page(makeEnv(tally), 'markdown')).text();
    expect(twin).toContain('100% of `/llms.txt` requests in the 2 days to 2026-12-16 came from browsers.');
    expect(twin).not.toContain('GPTBot');
  });
});

describe('the floor', () => {
  async function twinWith(total: number): Promise<string> {
    const tally = fakeTallyNamespace();
    await seed(tally, [{ clientClass: 'browser', n: 1, day: '2026-12-14' }]);
    await seed(tally, [
      { clientClass: 'browser', n: total - 5, day: '2026-12-15' },
      { clientClass: 'ai-crawler', agent: 'GPTBot', n: 5, day: '2026-12-15' },
    ]);
    return (await page(makeEnv(tally), 'markdown')).text();
  }

  test('a kind with 14 requests in the window reads "too few requests to report"', async () => {
    const twin = await twinWith(14);
    expect(twin).toContain('too few requests to report');
    expect(twin).not.toContain('came from');
  });

  test('a kind with 15 requests shows its shares', async () => {
    const twin = await twinWith(15);
    expect(twin).toContain('came from');
    expect(twin).toContain('came from GPTBot');
  });

  test('each kind is judged on its own total', async () => {
    const tally = fakeTallyNamespace();
    await seed(tally, [
      { clientClass: 'browser', n: 1, day: '2026-12-14' },
      { kind: 'llms-txt', clientClass: 'browser', n: 20, day: '2026-12-15' },
      { kind: 'mcp', clientClass: 'cli-client', agent: 'curl', n: 3, day: '2026-12-15' },
    ]);
    const twin = await (await page(makeEnv(tally), 'markdown')).text();
    expect(twin).toContain('100% of `/llms.txt` requests');
    expect(twin).toContain('too few requests to report');
    expect(twin).not.toContain('of `/mcp` requests');
  });
});

describe('the served representations', () => {
  async function seeded(): Promise<Env> {
    const tally = fakeTallyNamespace();
    await seed(tally, [
      { clientClass: 'browser', n: 1, day: '2026-12-14' },
      { clientClass: 'browser', n: 20, day: '2026-12-15' },
    ]);
    return makeEnv(tally);
  }

  test('the page is dated by the last day of its window, in the HTML and the twin', async () => {
    const env = await seeded();
    const html = await (await page(env)).text();
    expect(html).toContain('<meta property="article:modified_time" content="2026-12-16"');
    expect(html).toContain('"dateModified":"2026-12-16"');
    const twin = await (await page(env, 'markdown')).text();
    expect(twin).toMatch(/dateModified: '?2026-12-16'?/);
    expect(twin).not.toContain(BUILT_DAY);
  });

  test('a page with no complete day keeps the build date', async () => {
    const html = await (await page(makeEnv(fakeTallyNamespace()))).text();
    expect(html).toContain(`content="${BUILT_DAY}"`);
  });

  test('filled figures are stored under the page tag and the HTML and twin carry the same shares', async () => {
    const env = await seeded();
    const response = await page(env);
    expect(response.headers.get('cache-tag')).toBe('agent-traffic');
    expect(response.headers.get('cache-control')).not.toContain('no-store');
    expect(response.headers.get('etag')).toBeNull();
    expect(response.headers.get('last-modified')).toBeNull();
    const html = await response.text();
    const twin = await (await page(env, 'markdown')).text();
    const shares = (text: string) => text.match(/\d+% of/g);
    expect(shares(html)).toEqual(shares(twin));
  });

  test('Accept: text/markdown and the .md path answer with the filled twin', async () => {
    const env = await seeded();
    const negotiated = await page(env, 'markdown');
    expect(negotiated.headers.get('content-type')).toContain('text/markdown');
    expect(negotiated.headers.get('cache-tag')).toBe('agent-traffic');
    const suffixed = await worker.fetch(new Request('https://anc.dev/agent-traffic.md'), env, ctx());
    expect(await suffixed.text()).toBe(await negotiated.text());
  });

  test("the twin carries no validator of the unfilled build; its tag is the filled body's", async () => {
    const twin = await page(await seeded(), 'markdown');
    expect(twin.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/);
    expect(twin.headers.get('last-modified')).toBeNull();
  });

  test('a markdown client at the slash form is served the filled twin under the page tag', async () => {
    const env = await seeded();
    const clients: RequestInit[] = [
      { headers: { accept: 'text/markdown' } },
      { headers: { 'user-agent': 'curl/8.7.1' } },
    ];
    for (const init of clients) {
      const response = await worker.fetch(new Request('https://anc.dev/agent-traffic/', init), env, ctx());
      const body = await response.text();
      expect({
        status: response.status,
        placeholder: body.includes(AGENT_TRAFFIC_PLACEHOLDER),
        shares: /\d+% of/.test(body),
        tag: response.headers.get('cache-tag'),
      }).toEqual({ status: 200, placeholder: false, shares: true, tag: 'agent-traffic' });
    }
  });

  test('a HEAD answers with the headers a GET gets, and no body', async () => {
    const env = await seeded();
    for (const rep of ['html', 'markdown'] as const) {
      const get = await page(env, rep);
      const head = await page(env, rep, { method: 'HEAD' });
      expect(head.status).toBe(200);
      expect(await head.text()).toBe('');
      for (const name of ['content-type', 'cache-control', 'cache-tag', 'vary']) {
        expect(head.headers.get(name)).toBe(get.headers.get(name));
      }
      expect(head.headers.get('content-length')).toBe(get.headers.get('content-length'));
      // The built page's length describes the unfilled body, so a length that survives is a wrong one.
      const length = get.headers.get('content-length');
      if (length !== null) expect(Number(length)).toBe(Buffer.byteLength(await get.text()));
      else await get.text();
    }
  });
});

describe('a counter that cannot be read', () => {
  const cases: Array<[string, () => Env]> = [
    ['an unreachable counter', () => makeEnv(unreachableTallyNamespace())],
    ['a missing binding', () => makeEnv(undefined)],
  ];

  test.each(cases)('%s serves the unavailable line, uncached, with no placeholder', async (_name, env) => {
    const logs = captureLogs();
    try {
      for (const rep of ['html', 'markdown'] as const) {
        const response = await page(env(), rep);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(response.headers.get('cache-tag')).toBeNull();
        const body = await response.text();
        expect(body).toContain('Figures are unavailable right now');
        expect(body).not.toContain('{{');
        expect(body).toContain(rep === 'html' ? `content="${BUILT_DAY}"` : `dateModified: '${BUILT_DAY}'`);
      }
      const lines = logs.records.map((r) => r.record).filter((r) => r.scope === 'agent-traffic');
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatchObject({ scope: 'agent-traffic', outcome: 'read_failed' });
    } finally {
      logs.restore();
    }
  });
});

describe('the 06:00 purge', () => {
  type PurgeCall = string[];

  function cronCtx(calls: PurgeCall[]): ExecutionContext {
    return {
      waitUntil() {},
      exports: {
        Cached: {
          async purgeHitMinTags(tags: string[]) {
            calls.push(tags);
            return { success: true, errors: [] };
          },
        },
      },
    } as unknown as ExecutionContext;
  }

  const tick = (env: Env, calls: PurgeCall[]) =>
    worker.scheduled?.(
      { scheduledTime: Date.now(), cron: LAKE_FRESHNESS_CRON, noRetry: () => {} } as ScheduledController,
      env,
      cronCtx(calls),
    );

  test('the daily run purges the page tag once', async () => {
    const calls: PurgeCall[] = [];
    await tick({ TELEMETRY_ENVIRONMENT: 'staging', VIEW_TALLY: fakeTallyNamespace() } as unknown as Env, calls);
    expect(calls).toEqual([['agent-traffic']]);
  });

  test('a freshness check that throws still purges', async () => {
    const calls: PurgeCall[] = [];
    const env = {
      VIEW_TALLY: fakeTallyNamespace(),
      get TELEMETRY_ENVIRONMENT(): never {
        throw new Error('environment exploded');
      },
    } as unknown as Env;
    await expect(tick(env, calls)).rejects.toThrow('environment exploded');
    expect(calls).toEqual([['agent-traffic']]);
  });

  test('a digest that throws still purges', async () => {
    const calls: PurgeCall[] = [];
    let reads = 0;
    const env = {
      VIEW_TALLY: fakeTallyNamespace(),
      // The freshness check reads the environment first and the digest second.
      get TELEMETRY_ENVIRONMENT(): string {
        reads += 1;
        if (reads > 1) throw new Error('digest exploded');
        return 'staging';
      },
    } as unknown as Env;
    await expect(tick(env, calls)).rejects.toThrow('digest exploded');
    expect(calls).toEqual([['agent-traffic']]);
  });

  test('a purge the cache refuses is logged and does not fail the run', async () => {
    const logs = captureLogs();
    try {
      const ctxRefusing = {
        waitUntil() {},
        exports: {
          Cached: { purgeHitMinTags: async () => ({ success: false, errors: [{ message: 'rate limited' }] }) },
        },
      } as unknown as ExecutionContext;
      await worker.scheduled?.(
        { scheduledTime: Date.now(), cron: LAKE_FRESHNESS_CRON, noRetry: () => {} } as ScheduledController,
        { TELEMETRY_ENVIRONMENT: 'staging', VIEW_TALLY: fakeTallyNamespace() } as unknown as Env,
        ctxRefusing,
      );
      const purge = logs.records.map((r) => r.record).filter((r) => r.scope === 'hit-min-purge');
      expect(purge).toHaveLength(1);
    } finally {
      logs.restore();
    }
  });
});

describe('the page the build emits', () => {
  const DIST = join(import.meta.dir, '..', 'dist');

  async function builtEnv(tally: FakeTallyNamespace): Promise<Env> {
    const files = new Map<string, { body: string; type: string }>([
      ['/agent-traffic.md', { body: await readFile(join(DIST, 'agent-traffic.md'), 'utf8'), type: 'text/markdown' }],
      ['/agent-traffic', { body: await readFile(join(DIST, 'agent-traffic.html'), 'utf8'), type: 'text/html' }],
    ]);
    return {
      VIEW_TALLY: tally,
      ASSETS: {
        async fetch(request: Request | string): Promise<Response> {
          const path = new URL(typeof request === 'string' ? request : request.url).pathname;
          const file = files.get(path) ?? files.get('/agent-traffic');
          return new Response(file?.body, { status: 200, headers: { 'content-type': `${file?.type}; charset=utf-8` } });
        },
      } as unknown as Fetcher,
    } as unknown as Env;
  }

  async function seededTally(): Promise<FakeTallyNamespace> {
    const tally = fakeTallyNamespace();
    await seed(tally, [{ clientClass: 'browser', n: 1, day: '2026-12-14' }]);
    await seed(tally, [
      { clientClass: 'ai-crawler', agent: 'GPTBot', n: 20, day: '2026-12-15' },
      { clientClass: 'browser', n: 20, day: '2026-12-16' },
    ]);
    return tally;
  }

  test('carries one placeholder, alone in its own block, in the page and in the twin', async () => {
    const html = await readFile(join(DIST, 'agent-traffic.html'), 'utf8');
    const twin = await readFile(join(DIST, 'agent-traffic.md'), 'utf8');
    expect(html.split(AGENT_TRAFFIC_PLACEHOLDER)).toHaveLength(2);
    expect(html).toContain(`<div class="agent-traffic" data-agent-traffic>${AGENT_TRAFFIC_PLACEHOLDER}</div>`);
    expect(twin.split(AGENT_TRAFFIC_PLACEHOLDER)).toHaveLength(2);
    expect(twin).toContain(`\n\n${AGENT_TRAFFIC_PLACEHOLDER}\n\n`);
  });

  test('is filled in both representations, with the figures inside the block and no placeholder left', async () => {
    const env = await builtEnv(await seededTally());
    const html = await (await page(env)).text();
    const twin = await (await page(env, 'markdown')).text();
    expect(html).toMatch(/<div class="agent-traffic" data-agent-traffic><p>These shares cover requests to anc\.dev/);
    expect(html).toContain('50% of <code>/llms.txt</code> requests in the 2 days to 2026-12-16 came from browsers.');
    expect(twin).toContain('50% of `/llms.txt` requests in the 2 days to 2026-12-16 came from browsers.');
    const built =
      (await readFile(join(DIST, 'agent-traffic.md'), 'utf8')).match(/^dateModified: '([^']+)'/m)?.[1] ?? '';
    expect(twin).toContain(`dateModified: '${built > '2026-12-16' ? built : '2026-12-16'}'`);
    for (const body of [html, twin]) expect(body).not.toContain('{{');
  });

  test('a counter that cannot be read leaves the unavailable line in the built page, with no placeholder', async () => {
    const env = await builtEnv(unreachableTallyNamespace() as unknown as FakeTallyNamespace);
    const html = await (await page(env)).text();
    expect(html).toContain(
      '<div class="agent-traffic" data-agent-traffic><p>Figures are unavailable right now.</p></div>',
    );
    expect(html).not.toContain('{{');
  });
});
