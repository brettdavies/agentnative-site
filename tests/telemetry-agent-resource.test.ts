// Which requests add to the daily agent-resource counts, through the Worker's own
// entry, and what a stored row holds.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { MCP_SERVER_CARD_PATH, MCP_SERVER_CARD_SEED_PATH, SEP_1649_CARD_PATH } from '../src/shared/mcp-discovery';
import { AI_USER_FETCHER_PROBE_UA, AUDIT_USER_AGENT } from '../src/shared/user-agents';
import worker, { type Env } from '../src/worker/index';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';
import { resourceTally, utcDay, type ViewTally } from '../src/worker/telemetry/view-tally';
import { TEST_CLIENT_IP_HMAC_SECRET } from './helpers/client-key';
import { captureLogs, type LogCapture } from './helpers/log-capture';
import { MODERN_PROTOCOL, modernToolsListBody, modernToolsListHeaders } from './helpers/mcp-modern';
import { resetMcpTestState } from './helpers/mcp-rpc';
import {
  type FakeTallyNamespace,
  fakeTallyNamespace,
  fakeViewTally,
  unreachableTallyNamespace,
} from './helpers/view-tally-state';

const DAY_MS = 86_400_000;

const CLAUDEBOT_UA = 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)';
const CHATGPT_USER_UA =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
const CURL_UA = 'curl/8.7.1';
const SMOKE_UA = 'curl/8.7.1 anc-release-smoke/1.0';

const EMPTY_CATALOG = {
  generated_at: '2026-12-01T00:00:00.000Z',
  spec_version: SPEC_VERSION,
  registry: [],
  principles: [],
  spec_sections: [],
  registered_tool_names: [],
  registered_resource_templates: [],
};

// Path to the content type and body the asset binding answers with. A path
// absent here is a 404.
const ASSETS: Record<string, [contentType: string, body: string]> = {
  '/llms.txt': ['text/plain; charset=utf-8', '# anc.dev\n'],
  '/llms-full.txt': ['text/plain; charset=utf-8', '# anc.dev, in full\n'],
  '/robots.txt': ['text/plain; charset=utf-8', 'User-agent: *\n'],
  '/.well-known/security.txt': ['text/plain; charset=utf-8', 'Contact: mailto:a@example.com\n'],
  '/p1': ['text/html; charset=utf-8', '<!doctype html><p>p1</p>'],
  '/p1.md': ['text/markdown; charset=utf-8', '# p1\n'],
  '/_internal/mcp-catalog.json': ['application/json', JSON.stringify(EMPTY_CATALOG)],
  '/_internal/mcp-server-card.json': ['application/json', '{}'],
  [MCP_SERVER_CARD_SEED_PATH]: ['application/json', '{"remotes":[]}'],
};

const assets = {
  async fetch(input: Request | string): Promise<Response> {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const found = ASSETS[url.pathname];
    if (!found) return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
    const [contentType, body] = found;
    return new Response(body, { headers: { 'content-type': contentType, etag: `"${url.pathname}"` } });
  },
} as unknown as Fetcher;

function makeEnv(
  tally: FakeTallyNamespace | ReturnType<typeof unreachableTallyNamespace>,
  extra: Partial<Env> = {},
): Env {
  return { ASSETS: assets, VIEW_TALLY: tally, MCP_ENABLED: 'true', ...extra };
}

type Canned = { status?: number; contentType: string };

/** A context whose background work a test can wait for, optionally with a canned inner fetch. */
function makeCtx(canned?: Canned) {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (task: Promise<unknown>) => pending.push(task),
    ...(canned && {
      exports: {
        Cached: {
          fetch: () =>
            new Response('inner', { status: canned.status ?? 200, headers: { 'content-type': canned.contentType } }),
        },
      },
    }),
  } as unknown as ExecutionContext;
  return { ctx, settled: () => Promise.all(pending) };
}

type Ask = { ua?: string; method?: string; headers?: Record<string, string>; body?: string };

async function ask(env: Env, path: string, { ua, method, headers, body }: Ask = {}, canned?: Canned) {
  const url = new URL(path, 'https://anc.dev');
  const all = new Headers({ host: url.host, ...headers });
  if (ua !== undefined) all.set('user-agent', ua);
  const { ctx, settled } = makeCtx(canned);
  const response = await worker.fetch(new Request(url, { method: method ?? 'GET', headers: all, body }), env, ctx);
  await settled();
  return response;
}

async function rows(tally: ViewTally) {
  const now = Date.now();
  const counted = await tally.readResources(utcDay(now - DAY_MS), utcDay(now), now);
  return counted.map(({ day: _day, ...row }) => row);
}

let logs: LogCapture;
let tally: FakeTallyNamespace;
let env: Env;

beforeEach(() => {
  resetMcpTestState();
  logs = captureLogs();
  tally = fakeTallyNamespace();
  env = makeEnv(tally);
});

afterEach(() => {
  logs.restore();
  resetMcpTestState();
});

describe('agent-resource counts: their own instance', () => {
  test("a count lands in the resource instance, where its reader looks, and not in the digest's", async () => {
    await ask(env, '/llms.txt', { ua: CLAUDEBOT_UA });
    const now = Date.now();
    const read = await resourceTally(env)?.readResources(utcDay(now), utcDay(now), now);
    expect(read?.map((row) => row.kind)).toEqual(['llms-txt']);
    expect(await rows(tally.tally)).toEqual([]);
  });
});

describe('agent-resource counts: served resources', () => {
  test('llms.txt read by ClaudeBot adds one row for today', async () => {
    const response = await ask(env, '/llms.txt', { ua: CLAUDEBOT_UA });
    expect(response.status).toBe(200);
    const now = Date.now();
    expect(await tally.resources.readResources(utcDay(now), utcDay(now), now)).toEqual([
      { day: utcDay(now), kind: 'llms-txt', clientClass: 'ai-crawler', agent: 'ClaudeBot', count: 1 },
    ]);
  });

  test('llms-full.txt counts under its own kind', async () => {
    await ask(env, '/llms-full.txt', { ua: CLAUDEBOT_UA });
    expect(await rows(tally.resources)).toEqual([
      { kind: 'llms-full', clientClass: 'ai-crawler', agent: 'ClaudeBot', count: 1 },
    ]);
  });

  test("a markdown twin read by ChatGPT's own User-Agent counts under twin", async () => {
    await ask(env, '/p1.md', { ua: CHATGPT_USER_UA });
    expect(await rows(tally.resources)).toEqual([
      { kind: 'twin', clientClass: 'ai-fetcher', agent: 'ChatGPT-User', count: 1 },
    ]);
  });

  test('curl with no other token counts as a CLI client', async () => {
    await ask(env, '/llms.txt', { ua: CURL_UA });
    expect(await rows(tally.resources)).toEqual([
      { kind: 'llms-txt', clientClass: 'cli-client', agent: 'curl', count: 1 },
    ]);
  });

  test('a HEAD and a 304 each count once', async () => {
    await ask(env, '/llms.txt', { ua: CURL_UA, method: 'HEAD' });
    const notModified = await ask(env, '/llms.txt', {
      ua: CURL_UA,
      headers: { 'if-none-match': '"/llms.txt"' },
    });
    expect(notModified.status).toBe(304);
    expect(await rows(tally.resources)).toEqual([
      { kind: 'llms-txt', clientClass: 'cli-client', agent: 'curl', count: 2 },
    ]);
  });

  test.each([MCP_SERVER_CARD_PATH, SEP_1649_CARD_PATH])(
    'the server card at %s counts under server-card',
    async (path) => {
      const response = await ask(env, path, { ua: CLAUDEBOT_UA });
      expect(response.status).toBe(200);
      expect(await rows(tally.resources)).toEqual([
        { kind: 'server-card', clientClass: 'ai-crawler', agent: 'ClaudeBot', count: 1 },
      ]);
    },
  );

  test('a card alias answers 301 and adds nothing', async () => {
    const response = await ask(env, '/mcp.json', { ua: CLAUDEBOT_UA });
    expect(response.status).toBe(301);
    expect(await rows(tally.resources)).toEqual([]);
  });

  test.each(['/robots.txt', '/.well-known/security.txt', '/p1'])('%s is not an agent resource', async (path) => {
    const response = await ask(env, path, { ua: CLAUDEBOT_UA });
    expect(response.status).toBe(200);
    expect(await rows(tally.resources)).toEqual([]);
  });

  test('twins of 1,000 different hosts add to one row, and no row holds a path', async () => {
    const canned = { contentType: 'text/markdown; charset=utf-8' };
    for (let i = 0; i < 1000; i++) await ask(env, `/score/host-${i}.example/md`, { ua: CLAUDEBOT_UA }, canned);
    const stored = await rows(tally.resources);
    expect(stored).toEqual([{ kind: 'twin', clientClass: 'ai-crawler', agent: 'ClaudeBot', count: 1000 }]);
    expect(JSON.stringify(stored)).not.toContain('host-');
  });

  test.each([404, 301])('a twin answered %i adds nothing', async (status) => {
    await ask(env, '/gone.md', { ua: CLAUDEBOT_UA }, { status, contentType: 'text/markdown; charset=utf-8' });
    expect(await rows(tally.resources)).toEqual([]);
  });

  test('a client the tables do not know is stored with no name and none of its User-Agent', async () => {
    await ask(env, '/llms.txt', { ua: 'SomeBot/9.9 (+https://somebot.example/who; ref=abc123)' });
    const stored = await rows(tally.resources);
    expect(stored).toEqual([{ kind: 'llms-txt', clientClass: 'unknown', agent: null, count: 1 }]);
    expect(JSON.stringify(stored).toLowerCase()).not.toContain('somebot');
  });
});

describe("agent-resource counts: anc.dev's own traffic", () => {
  test.each([
    ['the web audit', AUDIT_USER_AGENT],
    ["the audit's AI-fetcher probe", AI_USER_FETCHER_PROBE_UA],
    ['the postflight sitemap walk', 'anc-sitemap-walk/1.0 (+https://github.com/brettdavies/agentnative-site)'],
    ['the search-presence skill', 'search-presence/1.0 (+https://github.com/brettdavies/agent-skills)'],
    ['the release smoke', SMOKE_UA],
    ['the URL inventory script', 'anc-url-inventory/1.0'],
    ['the pass-rate script', 'anc-pass-rates/1.0'],
    ['the web-audit skill', 'agent-web-audit/1.0 (+https://github.com/brettdavies/agent-skills)'],
  ])('%s adds nothing', async (_name, ua) => {
    const response = await ask(env, '/llms.txt', { ua });
    expect(response.status).toBe(200);
    expect(await rows(tally.resources)).toEqual([]);
  });

  test('the release smoke still gets markdown from a page URL, and classifies under its own name', async () => {
    const response = await ask(env, '/p1', { ua: SMOKE_UA });
    expect(response.headers.get('content-type')).toStartWith('text/markdown');
    const page = logs.records.map((r) => r.record).find((r) => r.scope === 'page.request');
    expect(page?.agent_name).toBe('anc-release-smoke');
    expect(await rows(tally.resources)).toEqual([]);
  });
});

describe('agent-resource counts: POST /mcp', () => {
  async function postMcp(
    mcpEnv: Env,
    mcpHeaders: Record<string, string> = modernToolsListHeaders(),
    body: unknown = modernToolsListBody(),
    ua = CLAUDEBOT_UA,
  ) {
    return ask(mcpEnv, '/mcp', {
      ua,
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...mcpHeaders },
      body: JSON.stringify(body),
    });
  }

  function outcomes(): unknown[] {
    return logs.records.map((r) => r.record).flatMap((r) => (r.event === 'mcp.request' ? [r.outcome] : []));
  }

  test('a served call from a known client counts once under mcp', async () => {
    const response = await postMcp(env);
    expect(response.status).toBe(200);
    expect(outcomes()).toEqual(['ok']);
    expect(await rows(tally.resources)).toEqual([
      { kind: 'mcp', clientClass: 'ai-crawler', agent: 'ClaudeBot', count: 1 },
    ]);
  });

  const legacyInitialize = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
  };

  const modern = modernToolsListHeaders();
  test.each([
    ['a foreign Origin, refused 403', 'error', 403, {}, { ...modern, origin: 'https://evil.example' }],
    [
      'a rate-limited call, answered 200',
      'rate_limited',
      200,
      { CLIENT_IP_HMAC_SECRET: TEST_CLIENT_IP_HMAC_SECRET, MCP_LIMITER: { limit: async () => ({ success: false }) } },
      modern,
    ],
    [
      'a legacy call while the legacy lane is off, answered 200',
      'legacy_rejected',
      200,
      { MCP_LEGACY_ENABLED: 'false' },
      {},
    ],
    ['the kill switch', 'disabled', 503, { MCP_ENABLED: 'false' }, modern],
    ['an Accept header nothing satisfies', 'accept_rejected', 406, {}, { ...modern, accept: 'image/png' }],
  ])('%s adds nothing', async (_name, outcome, status, envExtra, mcpHeaders) => {
    const body = outcome === 'legacy_rejected' ? legacyInitialize : modernToolsListBody();
    const response = await postMcp(makeEnv(tally, envExtra), mcpHeaders, body);
    expect(response.status).toBe(status);
    expect(outcomes()).toEqual([outcome]);
    expect(await rows(tally.resources)).toEqual([]);
  });

  test('a GET of the protocol path adds nothing', async () => {
    const response = await ask(env, '/mcp', { ua: CLAUDEBOT_UA, headers: { 'mcp-protocol-version': MODERN_PROTOCOL } });
    expect(response.status).toBe(405);
    expect(await rows(tally.resources)).toEqual([]);
  });

  test("anc.dev's own MCP calls add nothing", async () => {
    await postMcp(env, modernToolsListHeaders(), modernToolsListBody(), SMOKE_UA);
    expect(outcomes()).toEqual(['ok']);
    expect(await rows(tally.resources)).toEqual([]);
  });
});

describe('agent-resource counts: a failed count', () => {
  test('the request still answers 200 and one warn record names the lost count', async () => {
    const response = await ask(makeEnv(unreachableTallyNamespace()), '/llms.txt', { ua: CLAUDEBOT_UA });
    expect(response.status).toBe(200);
    const warnings = logs.records.filter((r) => r.level === 'warn');
    expect(warnings.map((w) => w.record)).toEqual([
      expect.objectContaining({ scope: 'views.tally', count: 'resource', error: 'tally unreachable' }),
    ]);
  });
});

describe('ViewTally: agent-resource rows', () => {
  const NOW = Date.parse('2026-12-10T12:00:00Z');
  const count = (tally: ViewTally, at: number) => tally.addResource('twin', 'unknown', null, at);
  const daysRead = async (tally: ViewTally) =>
    (await tally.readResources('2000-01-01', '2100-01-01', NOW)).map((row) => row.day);

  test('the next count prunes to 90 UTC days, today included', async () => {
    const store = fakeViewTally();
    for (const back of [91, 90, 89]) await count(store, NOW - back * DAY_MS);
    await count(store, NOW);
    expect(await daysRead(store)).toEqual([utcDay(NOW - 89 * DAY_MS), utcDay(NOW)]);
  });

  test('a read returns only the days inside its window', async () => {
    const store = fakeViewTally();
    for (const back of [3, 2, 1, 0]) await count(store, NOW - back * DAY_MS);
    const window = await store.readResources(utcDay(NOW - 2 * DAY_MS), utcDay(NOW - DAY_MS), NOW);
    expect(window.map((row) => row.day)).toEqual([utcDay(NOW - 2 * DAY_MS), utcDay(NOW - DAY_MS)]);
  });

  test('the first recorded day is the earliest row, and null before any count', async () => {
    const store = fakeViewTally();
    expect(await store.firstResourceDay(NOW)).toBeNull();
    for (const back of [2, 5, 3]) await count(store, NOW - back * DAY_MS);
    expect(await store.firstResourceDay(NOW)).toBe(utcDay(NOW - 5 * DAY_MS));
  });

  test('the first recorded day ignores the rows a read prunes', async () => {
    const store = fakeViewTally();
    await count(store, NOW - 95 * DAY_MS);
    await count(store, NOW - 40 * DAY_MS);
    expect(await store.firstResourceDay(NOW)).toBe(utcDay(NOW - 40 * DAY_MS));
  });

  test('a view count does not shorten how long resource rows are kept', async () => {
    const store = fakeViewTally();
    await count(store, NOW - 30 * DAY_MS);
    await store.addView('ripgrep', 'browser', NOW);
    expect(await daysRead(store)).toEqual([utcDay(NOW - 30 * DAY_MS)]);
  });
});
