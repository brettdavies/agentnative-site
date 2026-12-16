// POST /mcp from a listed directory's browser page: which Origin values the Worker admits, what a
// listed origin may call, what it cannot spend, and the CORS headers every answer to it carries.
// Each request goes through the full Worker entry, on the legacy lane and on the modern one.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import worker, { type Env } from '../src/worker/index';
import { _resetKillSwitchCache } from '../src/worker/score/kill-switch';
import { _resetHintsIndexCache } from '../src/worker/score/orchestrate';
import { _resetRegistryIndexCache } from '../src/worker/score/registry-lookup';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import { TEST_CLIENT_IP_HMAC_SECRET } from './helpers/client-key';
import { withLogCapture } from './helpers/log-capture';
import {
  modernToolCallBody,
  modernToolCallHeaders,
  modernToolsListBody,
  modernToolsListHeaders,
} from './helpers/mcp-modern';
import { type JsonRpcBody, parseMcpHttpBody, resetMcpTestState } from './helpers/mcp-rpc';
import { stubFetch } from './helpers/stub-fetch';

const LISTED = 'https://glama.ai';
const CLIENT_IP = '198.51.100.7';

const REGISTRY_ENTRY = {
  name: 'curl',
  binary: 'curl',
  install: 'brew install curl',
  version: '8.20.0',
  anc_version: ANC_VERSION,
  scorecard_url: '/score/curl',
  score_pct: 73,
  repo: 'curl/curl',
};

const FIXTURE_CATALOG = {
  generated_at: '2026-12-15T00:00:00.000Z',
  spec_version: SPEC_VERSION,
  registry: [{ slug: 'curl', ...REGISTRY_ENTRY }],
  principles: [],
  spec_sections: [],
};

type Limiter = { calls: number; succeeds: boolean };

function limiter(succeeds = true): Limiter {
  return { calls: 0, succeeds };
}

function binding(stub: Limiter) {
  return {
    async limit() {
      stub.calls += 1;
      return { success: stub.succeeds };
    },
  };
}

interface Harness {
  env: Env;
  mcp: Limiter;
  audit: Limiter;
  webIp: Limiter;
  webDomain: Limiter;
  webSession: Limiter;
  kvReads: string[];
  kvWrites: string[];
  r2Reads: string[];
}

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
}

function harness(
  opts: { enabled?: boolean; mcp?: Limiter; audit?: Limiter; webIp?: Limiter; webDomain?: Limiter } = {},
): Harness {
  const mcp = opts.mcp ?? limiter();
  const audit = opts.audit ?? limiter();
  const webIp = opts.webIp ?? limiter();
  const webDomain = opts.webDomain ?? limiter();
  const webSession = limiter();
  const kvReads: string[] = [];
  const kvWrites: string[] = [];
  const r2Reads: string[] = [];
  const env = {
    ASSETS: {
      async fetch(req: Request): Promise<Response> {
        const path = new URL(req.url).pathname;
        if (path === '/_internal/mcp-catalog.json') return json(FIXTURE_CATALOG);
        if (path === '/registry-index.json') {
          return json({ by_slug: { curl: REGISTRY_ENTRY }, by_owner_repo: { 'curl/curl': REGISTRY_ENTRY } });
        }
        if (path === '/discovery-hints-index.json') return json({ by_owner_repo: {} });
        return new Response('not found', { status: 404 });
      },
    } as unknown as Fetcher,
    SCORE_CACHE: {
      async get(key: string) {
        r2Reads.push(key);
        return null;
      },
      async put() {},
      async delete() {},
    } as unknown as R2Bucket,
    SCORE_KV: {
      async get(key: string) {
        kvReads.push(key);
        return null;
      },
      async put(key: string) {
        kvWrites.push(key);
      },
      async delete() {},
    } as unknown as KVNamespace,
    MCP_ENABLED: opts.enabled === false ? 'false' : 'true',
    MCP_LIVE_SCORING_ENABLED: 'true',
    WEB_AUDIT_ENABLED: 'true',
    WEB_AUDIT_FOLLOW_ENABLED: 'true',
    CLIENT_IP_HMAC_SECRET: TEST_CLIENT_IP_HMAC_SECRET,
    MCP_LIMITER: binding(mcp),
    MCP_AUDIT_LIMITER: binding(audit),
    WEB_AUDIT_LIMITER_IP: binding(webIp),
    WEB_AUDIT_DOMAIN_LIMITER: binding(webDomain),
    WEB_AUDIT_LIMITER: binding(webSession),
  } as unknown as Env;
  return { env, mcp, audit, webIp, webDomain, webSession, kvReads, kvWrites, r2Reads };
}

type Lane = 'legacy' | 'modern';
const LANES: Lane[] = ['legacy', 'modern'];

interface Call {
  body: unknown;
  headers: Record<string, string>;
}

function listCall(lane: Lane): Call {
  if (lane === 'modern') return { body: modernToolsListBody(), headers: modernToolsListHeaders() };
  return { body: { jsonrpc: '2.0', id: 2, method: 'tools/list' }, headers: {} };
}

function toolCall(lane: Lane, name: string, args: Record<string, unknown>): Call {
  if (lane === 'modern') return { body: modernToolCallBody(name, args), headers: modernToolCallHeaders(name) };
  return { body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } }, headers: {} };
}

const CTX = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

async function post(
  env: Env,
  call: Call,
  opts: { origin?: string; ip?: string; rawBody?: string } = {},
): Promise<Response> {
  return worker.fetch(
    new Request('https://anc.dev/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        host: 'anc.dev',
        ...(opts.origin === undefined ? {} : { origin: opts.origin }),
        ...(opts.ip === undefined ? {} : { 'cf-connecting-ip': opts.ip }),
        ...call.headers,
      },
      body: opts.rawBody ?? JSON.stringify(call.body),
    }),
    env,
    CTX,
  );
}

function options(env: Env, headers: Record<string, string>): Promise<Response> {
  return worker.fetch(new Request('https://anc.dev/mcp', { method: 'OPTIONS', headers }), env, CTX);
}

async function readJson(res: Response): Promise<JsonRpcBody> {
  return parseMcpHttpBody(await res.text(), res.headers.get('content-type'));
}

function corsHeaders(res: Response): string[] {
  return [...res.headers.keys()].filter((name) => name.toLowerCase().startsWith('access-control-'));
}

function toolText(body: JsonRpcBody): Record<string, unknown> {
  const text = body.result?.content?.[0]?.text ?? '{}';
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { text };
  }
}

const originalFetch = globalThis.fetch;
let outboundFetches: string[] = [];

beforeEach(() => {
  outboundFetches = [];
  globalThis.fetch = stubFetch((url) => {
    outboundFetches.push(url);
    throw new Error(`outbound fetch refused: ${url}`);
  });
  resetMcpTestState();
  _resetRegistryIndexCache();
  _resetHintsIndexCache();
  _resetKillSwitchCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetMcpTestState();
  _resetRegistryIndexCache();
  _resetHintsIndexCache();
  _resetKillSwitchCache();
});

describe('the allow-list', () => {
  test('holds https://glama.ai alone, each entry with its evidence', async () => {
    const { MCP_BROWSER_ORIGINS } = await import('../src/worker/mcp/browser-origins');
    expect(MCP_BROWSER_ORIGINS.map((entry) => entry.origin)).toEqual([LISTED]);
    for (const entry of MCP_BROWSER_ORIGINS) {
      expect(entry.evidence).toContain('https://');
      expect(entry.origin).toBe(new URL(entry.origin).origin);
    }
  });
});

describe('every other answer to a listed origin carries the CORS headers', () => {
  const carries = (res: Response) => {
    expect(res.headers.get('access-control-allow-origin')).toBe(LISTED);
    expect(res.headers.get('vary')).toContain('Origin');
    expect(res.headers.has('access-control-allow-credentials')).toBe(false);
  };

  test('a 406 for an Accept header the endpoint cannot serve', async () => {
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/plain', host: 'anc.dev', origin: LISTED },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
      harness().env,
      CTX,
    );
    expect(res.status).toBe(406);
    carries(res);
  });

  test('the -32022 answer of a disabled legacy lane', async () => {
    const env = { ...harness().env, MCP_LEGACY_ENABLED: 'false' } as Env;
    const res = await post(env, listCall('legacy'), { origin: LISTED });
    expect((await readJson(res)).error?.code).toBe(-32022);
    carries(res);
  });

  test('a 405 for a method other than POST', async () => {
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', { method: 'PUT', headers: { host: 'anc.dev', origin: LISTED } }),
      harness().env,
      CTX,
    );
    expect(res.status).toBe(405);
    carries(res);
  });
});

describe.each(LANES)('POST /mcp on the %s lane', (lane) => {
  test('with no Origin, tools/list answers 200 and carries no Access-Control-* header', async () => {
    const res = await post(harness().env, listCall(lane));
    expect(res.status).toBe(200);
    expect(corsHeaders(res)).toEqual([]);
  });

  test('a localhost Origin is admitted as before and carries no Access-Control-* header', async () => {
    const res = await post(harness().env, listCall(lane), { origin: 'http://localhost:6274' });
    expect(res.status).toBe(200);
    expect(corsHeaders(res)).toEqual([]);
  });

  test('the listed origin gets tools/list with the CORS headers and the same tools array', async () => {
    const env = harness().env;
    const plain = await readJson(await post(env, listCall(lane)));
    const res = await post(env, listCall(lane), { origin: LISTED });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(LISTED);
    expect(res.headers.get('vary')).toContain('Origin');
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    const listed = await readJson(res);
    expect(listed.result?.tools?.length).toBeGreaterThan(0);
    expect(listed.result?.tools).toEqual(plain.result?.tools);
  });

  test('the listed origin gets the same get_scorecard answer as no Origin', async () => {
    const env = harness().env;
    const call = toolCall(lane, 'get_scorecard', { slug: 'curl' });
    const plain = await readJson(await post(env, call));
    const listed = await readJson(await post(env, call, { origin: LISTED }));
    expect(listed.result).toEqual(plain.result);
  });

  test('a listed-origin request still draws one unit from the per-IP request bucket', async () => {
    const h = harness();
    await post(h.env, listCall(lane), { origin: LISTED, ip: CLIENT_IP });
    expect(h.mcp.calls).toBe(1);
  });

  test('score_cli on an uncached binary answers audited:false naming the origin and draws no audit unit', async () => {
    const h = harness();
    const res = await post(h.env, toolCall(lane, 'score_cli', { install: 'npm install -g newcli' }), {
      origin: LISTED,
      ip: CLIENT_IP,
    });
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.result?.isError ?? false).toBe(false);
    const answer = toolText(body);
    expect(answer.audited).toBe(false);
    expect(answer.next_tool).toBeUndefined();
    expect(String(answer.message)).toContain(LISTED);
    expect(String(answer.message)).toContain('no stored scorecard');
    expect(h.audit.calls).toBe(0);
    expect(h.kvWrites).toEqual([]);
    expect(h.kvReads.filter((key) => key.startsWith('mcp_audit:'))).toEqual([]);
    expect(outboundFetches).toEqual([]);
  });

  test('score_cli with live scoring off tells a listed origin that no audit can run anywhere', async () => {
    const h = harness();
    const res = await post(
      { ...h.env, MCP_LIVE_SCORING_ENABLED: 'false' },
      toolCall(lane, 'score_cli', { install: 'npm install -g newcli' }),
      { origin: LISTED, ip: CLIENT_IP },
    );
    const answer = toolText(await readJson(res));
    expect(String(answer.message)).toContain('no audit can run now');
    expect(String(answer.message)).not.toContain('outside a browser');
  });

  test('score_cli on a registered binary answers from the registry, as it does with no Origin, and draws no audit unit', async () => {
    const h = harness();
    const call = toolCall(lane, 'score_cli', { binary: 'curl' });
    const plain = await readJson(await post(h.env, call, { ip: CLIENT_IP }));
    const listed = await readJson(await post(h.env, call, { origin: LISTED, ip: CLIENT_IP }));
    expect(listed.result).toEqual(plain.result);
    expect(toolText(listed).audited).toBe(false);
    expect(h.audit.calls).toBe(0);
  });

  test('score_cli from no Origin reaches the audit limiter, so the stub is wired', async () => {
    const h = harness({ audit: limiter(false) });
    const res = await post(h.env, toolCall(lane, 'score_cli', { install: 'npm install -g newcli' }), { ip: CLIENT_IP });
    expect(res.status).toBe(200);
    expect(h.audit.calls).toBe(1);
    expect((await readJson(res)).result?.isError).toBe(true);
  });

  test('audit_website on an unaudited host answers audited:false naming the origin and draws no audit unit', async () => {
    const h = harness();
    const res = await post(h.env, toolCall(lane, 'audit_website', { url: 'unaudited.example' }), {
      origin: LISTED,
      ip: CLIENT_IP,
    });
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.result?.isError ?? false).toBe(false);
    const answer = toolText(body);
    expect(answer.audited).toBe(false);
    expect(String(answer.message)).toContain(LISTED);
    expect(h.webIp.calls).toBe(0);
    expect(h.webDomain.calls).toBe(0);
    expect(h.webSession.calls).toBe(0);
    expect(h.kvWrites).toEqual([]);
    expect(h.kvReads.filter((key) => /^(web_audit|web_audit_follow|mcp_audit):/.test(key))).toEqual([]);
    expect(outboundFetches).toEqual([]);
  });

  test('audit_website from no Origin reaches the per-IP limiter, so the stub is wired', async () => {
    const h = harness({ webIp: limiter(false) });
    const res = await post(h.env, toolCall(lane, 'audit_website', { url: 'unaudited.example' }), { ip: CLIENT_IP });
    expect(res.status).toBe(200);
    expect(h.webIp.calls).toBe(1);
    expect((await readJson(res)).result?.isError).toBe(true);
  });

  test('every Origin outside the list is refused 403 -32000 with no Access-Control-* header', async () => {
    const refused = [
      'http://glama.ai',
      'https://glama.ai:8443',
      'https://www.glama.ai',
      'https://glama.ai.example.com',
      'https://glama.ai/',
      'https://GLAMA.AI',
      'null',
      'https://anc.dev',
      'https://example.com',
    ];
    for (const origin of refused) {
      const res = await post(harness().env, listCall(lane), { origin });
      expect(res.status, `${origin} status`).toBe(403);
      expect((await readJson(res)).error?.code, `${origin} code`).toBe(-32000);
      expect(corsHeaders(res), `${origin} headers`).toEqual([]);
    }
  });

  test('a rate-limited listed-origin request answers -32099 with the CORS headers', async () => {
    const h = harness({ mcp: limiter(false) });
    const res = await post(h.env, listCall(lane), { origin: LISTED, ip: CLIENT_IP });
    expect(res.status).toBe(200);
    expect((await readJson(res)).error?.code).toBe(-32099);
    expect(res.headers.get('access-control-allow-origin')).toBe(LISTED);
    expect(res.headers.get('vary')).toContain('Origin');
  });

  test('a listed-origin request with malformed JSON answers -32700 with the CORS headers', async () => {
    const res = await post(harness().env, listCall(lane), { origin: LISTED, rawBody: '{"jsonrpc":' });
    expect(res.status).toBe(400);
    expect((await readJson(res)).error?.code).toBe(-32700);
    expect(res.headers.get('access-control-allow-origin')).toBe(LISTED);
  });

  test('a listed-origin request with MCP_ENABLED off answers 503 with the CORS headers', async () => {
    const res = await post(harness({ enabled: false }).env, listCall(lane), { origin: LISTED });
    expect(res.status).toBe(503);
    expect(res.headers.get('access-control-allow-origin')).toBe(LISTED);
    expect(res.headers.get('vary')).toContain('Origin');
  });

  test('the request log carries browser_origin: true for the listed origin and omits it otherwise', async () => {
    const env = harness().env;
    const lines = async (origin?: string) => {
      const { records } = await withLogCapture(() => post(env, listCall(lane), origin === undefined ? {} : { origin }));
      return records.map((r) => r.record).filter((r) => r.event === 'mcp.request');
    };
    const listed = await lines(LISTED);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.browser_origin).toBe(true);
    for (const origin of [undefined, 'http://localhost:6274', 'https://example.com']) {
      const other = await lines(origin);
      expect(other).toHaveLength(1);
      expect(other[0]).not.toHaveProperty('browser_origin');
    }
  });
});

describe('OPTIONS and GET /mcp', () => {
  test.each(['POST', 'GET'])(
    'a preflight from the listed origin asking for %s answers 204 with the allow headers',
    async (method) => {
      const res = await options(harness().env, { origin: LISTED, 'access-control-request-method': method });
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe(LISTED);
      expect(res.headers.get('access-control-allow-methods')).toBe('POST, GET');
      expect(res.headers.get('access-control-allow-headers')).toBe(
        'content-type, accept, mcp-protocol-version, mcp-method, mcp-name',
      );
      expect(res.headers.get('access-control-max-age')).toBe('600');
      expect(res.headers.get('vary')).toContain('Origin');
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    },
  );

  test.each([
    ['no Origin', { 'access-control-request-method': 'POST' }],
    ['another origin', { origin: 'https://example.com', 'access-control-request-method': 'POST' }],
    ['the listed origin asking for DELETE', { origin: LISTED, 'access-control-request-method': 'DELETE' }],
    ['the listed origin with no requested method', { origin: LISTED }],
  ])('a preflight with %s keeps the 404 and carries no Access-Control-* header', async (_label, headers) => {
    const res = await options(harness().env, headers);
    expect(res.status).toBe(404);
    expect(corsHeaders(res)).toEqual([]);
  });

  test('GET /mcp from the listed origin answers 405 with the CORS headers', async () => {
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', { method: 'GET', headers: { origin: LISTED, host: 'anc.dev' } }),
      harness().env,
      CTX,
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('access-control-allow-origin')).toBe(LISTED);
    expect(res.headers.get('vary')).toContain('Origin');
  });

  test('GET /mcp with no Origin answers 405 with no Access-Control-* header', async () => {
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', { method: 'GET', headers: { host: 'anc.dev' } }),
      harness().env,
      CTX,
    );
    expect(res.status).toBe(405);
    expect(corsHeaders(res)).toEqual([]);
  });
});
