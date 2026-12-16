// POST /mcp dispatch tests for U4 — covers detectMcpFormat, the
// MCP_ENABLED kill switch, the method gate (405 Allow: POST), the
// Accept-header gate (406 text/plain), the MCP_LIMITER -32099
// envelope, the `mcp.request` rate_limited emission, and the response-
// shaping invariants (no Access-Control-Allow-Origin, Cache-Control:
// no-store, bypass applyHeaders).
//
// U4 lands the dispatch in src/worker/index.ts above the asset-first
// branch. Tests go through the full Worker entry so the gate ordering
// (1: MCP_ENABLED, 2: method, 3: format, 4: legacy gate, 5: limiter+log)
// is exercised end-to-end. The catalog read is stubbed via env.ASSETS in the same
// shape as tests/worker-mcp.test.ts so this file does not need a real
// dist/_internal/mcp-catalog.json on disk.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { MCP_SERVER_CAPABILITIES } from '../src/shared/mcp-discovery';
import { detectMcpFormat } from '../src/worker/accept';
import worker, { type Env } from '../src/worker/index';
import { extractTransportErrorCode } from '../src/worker/mcp/telemetry';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import { clientIpHmac, TEST_CLIENT_IP_HMAC_SECRET } from './helpers/client-key';
import { withLogCapture } from './helpers/log-capture';
import {
  legacyToolsListBatchBody,
  MODERN_META,
  MODERN_PROTOCOL,
  modernElementBatchBody,
  modernResourcesReadBody,
  modernResourcesReadHeaders,
  modernToolCallBody,
  modernToolCallBodyWithClientName,
  modernToolCallHeaders,
  modernToolsListBody,
  modernToolsListHeaders,
  toolsListBodyClaimingVersion,
  toolsListHeadersClaimingVersion,
} from './helpers/mcp-modern';
import { parseMcpHttpBody, resetMcpTestState } from './helpers/mcp-rpc';
import type { SentMessage } from './helpers/notify-fakes';
import { fakeTallyNamespace } from './helpers/view-tally-state';

const FIXTURE_CATALOG = {
  generated_at: '2026-06-05T18:00:00.000Z',
  spec_version: SPEC_VERSION,
  registry: [
    {
      slug: 'curl',
      name: 'curl',
      binary: 'curl',
      install: 'brew install curl',
      version: '8.20.0',
      anc_version: ANC_VERSION,
      scorecard_url: '/score/curl',
      score_pct: 73,
      repo: 'curl/curl',
    },
  ],
  principles: [
    {
      n: 1,
      slug: 'non-interactive-by-default',
      title: 'P1: Non-Interactive by Default',
      body_markdown: '# P1\n\nFixture.\n',
      requirements: [],
    },
  ],
  spec_sections: [
    {
      slug: 'scoring',
      title: 'Scoring',
      level: 2,
      parent_slug: null,
      body_markdown: '# Scoring\n\nFixture.\n',
    },
  ],
  registered_tool_names: ['get_scorecard', 'list_principles', 'score_cli'],
  registered_resource_templates: ['registry', 'tool', 'principle', 'spec', 'scorecard'],
};

interface RateStub {
  calls: number;
  shouldSucceed: boolean;
  lastKey?: string;
}

const FIXTURE_WELL_KNOWN_MCP = JSON.stringify({
  mcp_endpoint: 'https://anc.dev/mcp',
  version: '1.0',
  description: 'agent-native CLI standard registry: scorecards, principles, vendored spec',
  documentation: 'https://anc.dev/mcp-skill.md#server-cards',
  serverInfo: { name: 'anc', version: '0.1.0' },
  protocolVersion: '2026-07-28',
  url: 'https://anc.dev/mcp',
  transport: { type: 'streamable-http', endpoint: 'https://anc.dev/mcp' },
  capabilities: MCP_SERVER_CAPABILITIES,
  authentication: { required: false, schemes: [], documentation: 'https://anc.dev/auth.md' },
});

const FIXTURE_MCP_HTML = '<!doctype html><html><body><h1>anc.dev MCP server</h1></body></html>';
const FIXTURE_MCP_MD = '# anc.dev MCP server\n\nFixture body.\n';

function makeEnv(opts: { enabled?: boolean; limiter?: RateStub; legacyEnabled?: boolean } = {}): Env {
  const enabled = opts.enabled ?? true;
  return {
    ...(opts.legacyEnabled !== undefined && { MCP_LEGACY_ENABLED: opts.legacyEnabled ? 'true' : 'false' }),
    ASSETS: {
      fetch(req: Request) {
        const path = new URL(req.url).pathname;
        if (path === '/_internal/mcp-catalog.json') {
          return Promise.resolve(
            new Response(JSON.stringify(FIXTURE_CATALOG), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        if (path === '/about') {
          return Promise.resolve(
            new Response('<html><body>about</body></html>', {
              status: 200,
              headers: { 'content-type': 'text/html; charset=utf-8' },
            }),
          );
        }
        if (path === '/_internal/mcp-server-card.json') {
          return Promise.resolve(
            new Response(FIXTURE_WELL_KNOWN_MCP, {
              status: 200,
              headers: { 'content-type': 'application/json; charset=utf-8' },
            }),
          );
        }
        if (path === '/mcp' || path === '/mcp.md' || path === '/mcp.html') {
          // The protocol path and the retired twins must not be served from
          // assets. A hit here means the worker fell through.
          return Promise.resolve(
            new Response(FIXTURE_MCP_HTML, {
              status: 200,
              headers: { 'content-type': 'text/html; charset=utf-8' },
            }),
          );
        }
        if (path === '/mcp-docs') {
          return Promise.resolve(
            new Response(FIXTURE_MCP_HTML, {
              status: 200,
              headers: { 'content-type': 'text/html; charset=utf-8' },
            }),
          );
        }
        if (path === '/mcp-docs.md') {
          return Promise.resolve(
            new Response(FIXTURE_MCP_MD, {
              status: 200,
              headers: { 'content-type': 'text/markdown; charset=utf-8' },
            }),
          );
        }
        return Promise.resolve(new Response('not found', { status: 404 }));
      },
    } as unknown as Fetcher,
    MCP_ENABLED: enabled ? 'true' : 'false',
    MCP_LIVE_SCORING_ENABLED: enabled ? 'true' : 'false',
    CLIENT_IP_HMAC_SECRET: TEST_CLIENT_IP_HMAC_SECRET,
    MCP_LIMITER: opts.limiter
      ? {
          async limit({ key }) {
            const stub = opts.limiter as RateStub;
            stub.calls += 1;
            stub.lastKey = key;
            return { success: stub.shouldSucceed };
          },
        }
      : undefined,
  };
}

async function readMcpJson(res: Response) {
  const raw = await res.text();
  return parseMcpHttpBody(raw, res.headers.get('content-type'));
}

async function captureMcpRequestLogs<T>(run: () => Promise<T>) {
  const { result, records } = await withLogCapture(run);
  return { result, lines: records.map((r) => r.record).filter((r) => r.event === 'mcp.request') };
}

async function postMcp(env: Env, accept: string, body: object): Promise<Response> {
  return postMcpHeaders(env, body, { accept });
}

// `host` is defaulted rather than inherited from the URL: the Fetch API treats
// Host as a forbidden header, so a synthesized Request carries none and the
// SDK's allowlist would answer every case below with its missing-Host 403. A
// real request always carries one, so supplying it here is what makes the
// harness resemble the wire.
async function postMcpHeaders(env: Env, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return worker.fetch(
    new Request('https://anc.dev/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', host: 'anc.dev', ...headers },
      body: JSON.stringify(body),
    }),
    env,
    {} as ExecutionContext,
  );
}

function initBody() {
  return {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '0.0.0' },
    },
  };
}

beforeEach(() => {
  resetMcpTestState();
});

afterEach(() => {
  resetMcpTestState();
});

describe('detectMcpFormat', () => {
  function req(accept?: string): Request {
    const headers = new Headers({ 'content-type': 'application/json' });
    if (accept !== undefined) headers.set('accept', accept);
    return new Request('https://anc.dev/mcp', { method: 'POST', headers });
  }

  test('absent Accept defaults to json', () => {
    expect(detectMcpFormat(req(undefined))).toBe('json');
  });

  test('empty Accept defaults to json', () => {
    expect(detectMcpFormat(req(''))).toBe('json');
  });

  test('*/* defaults to json', () => {
    expect(detectMcpFormat(req('*/*'))).toBe('json');
  });

  test('application/json alone returns json', () => {
    expect(detectMcpFormat(req('application/json'))).toBe('json');
  });

  test('text/event-stream alone returns sse', () => {
    expect(detectMcpFormat(req('text/event-stream'))).toBe('sse');
  });

  test('both with no q-values returns json (json wins ties)', () => {
    expect(detectMcpFormat(req('application/json, text/event-stream'))).toBe('json');
  });

  test('higher q on sse wins', () => {
    expect(detectMcpFormat(req('application/json;q=0.5, text/event-stream;q=0.9'))).toBe('sse');
  });

  test('higher q on json wins', () => {
    expect(detectMcpFormat(req('application/json;q=0.9, text/event-stream;q=0.5'))).toBe('json');
  });

  test('neither acceptable returns false', () => {
    expect(detectMcpFormat(req('text/csv'))).toBe(false);
  });

  test('text/plain alone returns false (neither MIME)', () => {
    expect(detectMcpFormat(req('text/plain'))).toBe(false);
  });
});

describe('POST /mcp — MCP_ENABLED kill switch', () => {
  test('returns 503 with Retry-After when disabled', async () => {
    const env = makeEnv({ enabled: false });
    const res = await postMcp(env, 'application/json', initBody());
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('3600');
    expect((res.headers.get('content-type') ?? '').includes('text/plain')).toBe(true);
  });

  test('503 body is plain text, NOT a JSON-RPC envelope', async () => {
    const env = makeEnv({ enabled: false });
    const res = await postMcp(env, 'application/json', initBody());
    const text = await res.text();
    expect(text).not.toContain('jsonrpc');
    expect(text.toLowerCase()).toContain('disabled');
  });
});

describe('POST /mcp — method gate', () => {
  for (const method of ['PUT', 'DELETE', 'PATCH']) {
    test(`${method} returns 405 with Allow: POST`, async () => {
      const env = makeEnv();
      const res = await worker.fetch(
        new Request('https://anc.dev/mcp', { method, headers: { accept: 'application/json' } }),
        env,
        {} as ExecutionContext,
      );
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('POST');
    });
  }
});

describe('GET /mcp — protocol only', () => {
  async function getMcp(env: Env, accept?: string, method = 'GET'): Promise<Response> {
    const headers: Record<string, string> = {};
    if (accept !== undefined) headers.accept = accept;
    return worker.fetch(new Request('https://anc.dev/mcp', { method, headers }), env, {} as ExecutionContext);
  }

  async function expectMethodNotAllowed(res: Response, origin = 'https://anc.dev'): Promise<void> {
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST');
    expect(res.headers.get('link')).toBe(`<${origin}/mcp-docs>; rel="service-doc"`);
    expect((res.headers.get('cache-control') ?? '').toLowerCase()).toContain('no-store');
    expect((res.headers.get('cdn-cache-control') ?? '').toLowerCase()).toBe('no-store');
    expect((res.headers.get('cloudflare-cdn-cache-control') ?? '').toLowerCase()).toBe('no-store');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('text/plain');
    const body = await res.text();
    expect(body.toLowerCase()).toContain('method not allowed');
    expect(body).toContain(`${origin}/mcp-docs`);
    expect(body).not.toContain('<html');
    expect(body).not.toContain('anc.dev MCP server');
  }

  for (const accept of [undefined, '', '*/*', 'text/html', 'text/markdown', 'text/event-stream', 'application/json']) {
    test(`GET Accept ${accept === undefined ? '(absent)' : JSON.stringify(accept)} returns 405`, async () => {
      const env = makeEnv();
      await expectMethodNotAllowed(await getMcp(env, accept));
    });
  }

  test('HEAD returns 405 with an empty body and the same headers', async () => {
    const env = makeEnv();
    const res = await getMcp(env, 'text/event-stream', 'HEAD');
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST');
    expect((res.headers.get('cache-control') ?? '').toLowerCase()).toContain('no-store');
    expect(await res.text()).toBe('');
  });

  for (const method of ['GET', 'HEAD', 'POST']) {
    test(`${method} /mcp/ is a 308 to /mcp, not a trailing-slash asset`, async () => {
      const env = makeEnv();
      const res = await worker.fetch(
        new Request('https://anc.dev/mcp/?x=1', { method, ...(method === 'POST' ? { body: '{}' } : {}) }),
        env,
        {} as ExecutionContext,
      );
      expect(res.status).toBe(308);
      expect(res.headers.get('location')).toBe('https://anc.dev/mcp?x=1');
    });
  }

  test('GET returns 405 even when MCP_ENABLED is off', async () => {
    const env = makeEnv({ enabled: false });
    await expectMethodNotAllowed(await getMcp(env, 'text/html'));
  });

  test('the docs URL uses the request origin', async () => {
    const env = makeEnv();
    const res = await worker.fetch(new Request('http://localhost:8788/mcp'), env, {} as ExecutionContext);
    await expectMethodNotAllowed(res, 'http://localhost:8788');
  });

  test('GET does not enter the cached entrypoint', async () => {
    const seen: string[] = [];
    const ctx = {
      exports: {
        Cached: {
          fetch(request: Request) {
            seen.push(new URL(request.url).pathname);
            return new Response('cached-page', { status: 200, headers: { 'content-type': 'text/html' } });
          },
        },
      },
    } as unknown as ExecutionContext;
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', { headers: { accept: 'text/html' } }),
      makeEnv(),
      ctx,
    );
    expect(seen).toEqual([]);
    expect(res.status).toBe(405);
    expect(await res.text()).not.toContain('cached-page');
  });
});

describe('GET /mcp-docs — endpoint description', () => {
  test('Accept: text/html serves the docs page', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp-docs', { headers: { accept: 'text/html' } }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('text/html');
    expect(await res.text()).toContain('anc.dev MCP server');
  });

  test('Accept: text/markdown serves the twin', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp-docs', { headers: { accept: 'text/markdown' } }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('text/markdown');
    expect(await res.text()).toContain('# anc.dev MCP server');
  });
});

describe('GET /mcp.md — retired twin', () => {
  test('301s to /mcp-docs.md', async () => {
    const env = makeEnv();
    const res = await worker.fetch(new Request('https://anc.dev/mcp.md'), env, {} as ExecutionContext);
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/mcp-docs.md');
  });
});

describe('GET /mcp.json — pointer alias', () => {
  test('301s to the canonical card on the inbound origin', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('http://localhost:8788/mcp.json', { method: 'GET' }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('http://localhost:8788/.well-known/mcp/server-card.json');
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  test('non-GET returns 405 Allow: GET, HEAD', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp.json', { method: 'PUT' }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET, HEAD');
  });

  test('redirects even when MCP_ENABLED is off (descriptor bypasses kill switch)', async () => {
    const env = makeEnv({ enabled: false });
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp.json', { method: 'GET' }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(301);
  });
});

describe('GET /.well-known/mcp — pointer alias', () => {
  test('301s to the canonical card on the inbound origin', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc-staging.dev/.well-known/mcp', { method: 'GET' }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://anc-staging.dev/.well-known/mcp/server-card.json');
  });

  test('non-GET returns 405 Allow: GET, HEAD', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/.well-known/mcp', { method: 'PUT' }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET, HEAD');
  });
});

describe('POST /mcp — Accept gate', () => {
  test('text/csv returns 406 text/plain with no JSON-RPC envelope', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'text/csv', initBody());
    expect(res.status).toBe(406);
    expect((res.headers.get('content-type') ?? '').includes('text/plain')).toBe(true);
    const text = await res.text();
    expect(text).not.toContain('jsonrpc');
  });

  test('absent Accept defaults to JSON and reaches the handler', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'anc.dev' },
        body: JSON.stringify(initBody()),
      }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
  });
});

describe('POST /mcp — MCP_LIMITER gate', () => {
  test('rate-limit breach returns -32099 JSON-RPC envelope at HTTP 200', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: false };
    const env = makeEnv({ limiter });
    const res = await postMcp(env, 'application/json', initBody());
    expect(res.status).toBe(200);
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('application/json');
    const body = (await readMcpJson(res)) as { jsonrpc: string; error?: { code: number; message: string } };
    expect(body.jsonrpc).toBe('2.0');
    expect(body.error?.code).toBe(-32099);
    expect(body.error?.message.toLowerCase()).toContain('rate limit');
    expect(limiter.calls).toBe(1);
  });

  test('keyed on cf-connecting-ip when header is present', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: true };
    const env = makeEnv({ limiter });
    await worker.fetch(
      new Request('https://anc.dev/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'cf-connecting-ip': '198.51.100.42',
        },
        body: JSON.stringify(initBody()),
      }),
      env,
      {} as ExecutionContext,
    );
    expect(limiter.lastKey).toBe(`legacy:${clientIpHmac('198.51.100.42')}`);
  });

  test('falls back to shared anon bucket when cf-connecting-ip is absent', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: true };
    const env = makeEnv({ limiter });
    await postMcp(env, 'application/json', initBody());
    expect(limiter.lastKey).toBe('legacy:anon');
  });

  test.each([['198.51.100.42'], [null]])(
    'with CLIENT_IP_HMAC_SECRET unset a bound limiter answers 500, keys nothing and logs the cause (address %s)',
    async (address) => {
      const limiter: RateStub = { calls: 0, shouldSucceed: true };
      const env = { ...makeEnv({ limiter }), CLIENT_IP_HMAC_SECRET: undefined };
      const { result: res, records } = await withLogCapture(() =>
        postMcpHeaders(env, initBody(), address ? { 'cf-connecting-ip': address } : {}),
      );
      expect(res.status).toBe(500);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.text()).not.toContain('CLIENT_IP_HMAC_SECRET');
      expect(limiter.calls).toBe(0);
      const lines = records.map((r) => r.record);
      expect(lines).toContainEqual(
        expect.objectContaining({ scope: 'client-key', error: 'CLIENT_IP_HMAC_SECRET missing' }),
      );
      expect(lines.filter((r) => r.event === 'mcp.request').map((r) => r.outcome)).toEqual(['error']);
    },
  );

  test('absent MCP_LIMITER binding passes through to the handler', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'application/json', initBody());
    expect(res.status).toBe(200);
    const body = (await readMcpJson(res)) as { result?: { serverInfo?: { name?: string } } };
    expect(body.result?.serverInfo?.name).toBe('anc');
  });
});

describe('POST /mcp — Accept negotiation content-type', () => {
  test('Accept: application/json returns application/json (not SSE) for legacy initialize', async () => {
    // Regression: agents legacy transport requires dual Accept and defaults
    // to SSE; dispatch must coerce so smoke/clients that request JSON get JSON.
    const env = makeEnv();
    const res = await postMcp(env, 'application/json', initBody());
    expect(res.status).toBe(200);
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('application/json');
    expect((res.headers.get('content-type') ?? '').toLowerCase()).not.toContain('event-stream');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('access-control-allow-methods')).toBeNull();
    const body = (await readMcpJson(res)) as {
      result?: { serverInfo?: { name?: string }; instructions?: string };
    };
    expect(body.result?.serverInfo?.name).toBe('anc');
    expect(body.result?.instructions ?? '').toContain('2026-07-28');
  });

  test('Accept dual MIME (json wins) still returns application/json for legacy initialize', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'application/json, text/event-stream', initBody());
    expect(res.status).toBe(200);
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('application/json');
    expect((res.headers.get('content-type') ?? '').toLowerCase()).not.toContain('event-stream');
  });
});

describe('POST /mcp — mcp.request telemetry fires after the gate decision', () => {
  test('emits exactly one mcp.request line per request with era and outcome', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: true };
    const env = makeEnv({ limiter });
    const { lines: mcpLines } = await captureMcpRequestLogs(() => postMcp(env, 'application/json', initBody()));
    expect(mcpLines.length).toBe(1);
    const payload = mcpLines[0] as { era?: string; outcome?: string; response_format?: string; ip?: string };
    expect(payload.era).toBe('legacy');
    expect(payload.outcome).toBe('ok');
    expect(payload.response_format).toBe('json');
    expect(payload.ip).toBeUndefined();
  });

  test('log emits outcome rate_limited when the limiter denies', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: false };
    const env = makeEnv({ limiter });
    const { lines: mcpLines } = await captureMcpRequestLogs(() => postMcp(env, 'application/json', initBody()));
    expect(mcpLines.length).toBe(1);
    const payload = mcpLines[0] as { outcome?: string; error_code?: number };
    expect(payload.outcome).toBe('rate_limited');
    expect(payload.error_code).toBe(-32099);
  });

  test('the rate_limited line names the method and tool the request carries', async () => {
    const cases: Array<{ body: object; method: string; name: string | null }> = [
      { body: initBody(), method: 'initialize', name: null },
      { body: { jsonrpc: '2.0', id: 2, method: 'tools/list' }, method: 'tools/list', name: null },
      {
        body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_scorecard', arguments: {} } },
        method: 'tools/call',
        name: 'get_scorecard',
      },
    ];
    for (const { body, method, name } of cases) {
      const limiter: RateStub = { calls: 0, shouldSucceed: false };
      const env = makeEnv({ limiter });
      const { lines } = await captureMcpRequestLogs(() => postMcp(env, 'application/json', body));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ era: 'legacy', outcome: 'rate_limited', method, name });
    }
  });
});

describe('POST /mcp — response_format records the served format', () => {
  // An Accept that ranks text/event-stream above application/json, so
  // detectMcpFormat resolves 'sse' and an intent-derived field would log 'sse'
  // on every lane below regardless of what went on the wire.
  const SSE_PREFERRING = 'application/json;q=0.5, text/event-stream;q=0.9';

  function formatOf(lines: unknown[]): string | undefined {
    return (lines[0] as { response_format?: string }).response_format;
  }

  test('the line keeps its frozen key set and order', async () => {
    // The sibling meum-sites mcp.request line is queried by the same operator
    // filter; key count, key order, and the json|sse domain are shared shape.
    const env = makeEnv();
    const { lines } = await captureMcpRequestLogs(() => postMcp(env, 'application/json', initBody()));
    expect(Object.keys(lines[0] as object)).toEqual([
      'event',
      'era',
      'method',
      'name',
      'client_name',
      'protocol_version',
      'host',
      'response_format',
      'outcome',
      'error_code',
      'ms_bucket',
    ]);
  });

  test('a modern request answering JSON logs json even when Accept prefers SSE', async () => {
    // responseMode 'auto' answers a single JSON body because no anc tool emits
    // a related message before its result; the field must follow the wire.
    const env = makeEnv();
    const { result: res, lines } = await captureMcpRequestLogs(() =>
      postMcpHeaders(env, modernToolsListBody(), { ...modernToolsListHeaders(), accept: SSE_PREFERRING }),
    );
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('application/json');
    expect((res.headers.get('content-type') ?? '').toLowerCase()).not.toContain('event-stream');
    expect(lines.length).toBe(1);
    expect(formatOf(lines)).toBe('json');
  });

  test('a genuinely streaming response logs sse', async () => {
    const env = makeEnv();
    const { result: res, lines } = await captureMcpRequestLogs(() => postMcp(env, 'text/event-stream', initBody()));
    expect(res.status).toBe(200);
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('text/event-stream');
    expect(await res.text()).toContain('data: ');
    expect(lines.length).toBe(1);
    expect(formatOf(lines)).toBe('sse');
  });

  test('a legacy SSE body coerced to JSON logs json, matching what the client receives', async () => {
    const env = makeEnv();
    const { result: res, lines } = await captureMcpRequestLogs(() => postMcp(env, 'application/json', initBody()));
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('application/json');
    expect(lines.length).toBe(1);
    expect(formatOf(lines)).toBe('json');
  });

  test('the MCP_ENABLED kill switch logs json even when Accept prefers SSE', async () => {
    const env = makeEnv({ enabled: false });
    const { result: res, lines } = await captureMcpRequestLogs(() => postMcp(env, SSE_PREFERRING, initBody()));
    expect(res.status).toBe(503);
    expect(lines.length).toBe(1);
    expect(formatOf(lines)).toBe('json');
  });

  test('the Accept rejection logs json', async () => {
    const env = makeEnv();
    const { result: res, lines } = await captureMcpRequestLogs(() => postMcp(env, 'text/csv', initBody()));
    expect(res.status).toBe(406);
    expect(lines.length).toBe(1);
    expect(formatOf(lines)).toBe('json');
  });

  test('the legacy reject logs json even when Accept prefers SSE', async () => {
    const env = makeEnv({ legacyEnabled: false });
    const { result: res, lines } = await captureMcpRequestLogs(() => postMcp(env, SSE_PREFERRING, initBody()));
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('application/json');
    expect(lines.length).toBe(1);
    expect((lines[0] as { outcome?: string }).outcome).toBe('legacy_rejected');
    expect(formatOf(lines)).toBe('json');
  });

  test('the rate-limit reject logs json even when Accept prefers SSE', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: false };
    const env = makeEnv({ limiter });
    const { result: res, lines } = await captureMcpRequestLogs(() => postMcp(env, SSE_PREFERRING, initBody()));
    expect((res.headers.get('content-type') ?? '').toLowerCase()).toContain('application/json');
    expect(lines.length).toBe(1);
    expect((lines[0] as { outcome?: string }).outcome).toBe('rate_limited');
    expect(formatOf(lines)).toBe('json');
  });
});

describe('POST /mcp — subscriptions/listen', () => {
  const LISTEN_HEADERS = { 'MCP-Protocol-Version': MODERN_PROTOCOL, 'Mcp-Method': 'subscriptions/listen' };

  function listenBody(params: object) {
    return { jsonrpc: '2.0', id: 'listen:1', method: 'subscriptions/listen', params: { ...params, ...MODERN_META } };
  }

  // A dispatch or a read that waits on a stream the server holds open never
  // settles. The race turns that hang into a failure with a readable message.
  function settlesPromptly<T>(pending: Promise<T>): Promise<T> {
    return Promise.race([
      pending,
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('POST /mcp did not answer within 2 s')), 2_000);
      }),
    ]);
  }

  for (const accept of ['application/json, text/event-stream', 'text/event-stream']) {
    test(`Accept: ${accept} gets an empty acknowledgement and a stream that ends`, async () => {
      const env = makeEnv();
      const { result: res, lines } = await captureMcpRequestLogs(() =>
        settlesPromptly(
          postMcpHeaders(env, listenBody({ notifications: { toolsListChanged: true } }), {
            ...LISTEN_HEADERS,
            accept,
          }),
        ),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type') ?? '').toContain('text/event-stream');
      expect(res.headers.get('cache-control') ?? '').toContain('no-store');
      expect(res.headers.get('access-control-allow-origin')).toBeNull();

      const reader = (res.body as ReadableStream<Uint8Array>).getReader();
      const decoder = new TextDecoder();
      let streamed = '';
      try {
        for (;;) {
          const { value, done } = await settlesPromptly(reader.read());
          if (done) break;
          streamed += decoder.decode(value, { stream: true });
        }
      } finally {
        await reader.cancel();
      }
      expect(streamed).toContain('notifications/subscriptions/acknowledged');
      expect(streamed).toContain('"notifications":{}');

      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({
        method: 'subscriptions/listen',
        response_format: 'sse',
        outcome: 'ok',
        error_code: null,
      });
    });
  }

  test('a legacy call that streams is logged with the duration of the whole call', async () => {
    const env = makeEnv();
    const assets = env.ASSETS;
    env.ASSETS = {
      async fetch(req: Request) {
        if (new URL(req.url).pathname !== '/_internal/mcp-catalog.json') {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        return assets.fetch(req);
      },
    } as unknown as Fetcher;
    const { result: res, lines } = await captureMcpRequestLogs(() =>
      postMcp(env, 'text/event-stream', {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'get_scorecard', arguments: { slug: 'curl' } },
      }),
    );
    expect(res.headers.get('content-type') ?? '').toContain('text/event-stream');
    expect(lines[0]).toMatchObject({ era: 'legacy', response_format: 'sse', outcome: 'ok', ms_bucket: '200-1000' });
  });

  test('a refused listen answers JSON and logs its error code', async () => {
    const env = makeEnv();
    const { result: res, lines } = await captureMcpRequestLogs(() =>
      postMcpHeaders(env, listenBody({}), { ...LISTEN_HEADERS, accept: 'application/json, text/event-stream' }),
    );
    expect(res.headers.get('content-type') ?? '').toContain('application/json');
    expect(lines[0]).toMatchObject({ outcome: 'error', error_code: -32602, response_format: 'json' });
  });
});

describe('POST /mcp — response posture', () => {
  test('response carries Cache-Control: no-store and bypasses applyHeaders', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'application/json', initBody());
    expect(res.status).toBe(200);
    expect((res.headers.get('cache-control') ?? '').toLowerCase()).toContain('no-store');
    // applyHeaders adds Link: rel=alternate on asset responses; the /mcp
    // branch bypasses applyHeaders, so the header should be absent.
    expect(res.headers.get('link')).toBeNull();
  });

  test('response carries no Access-Control-Allow-Origin header (KTD-10 server-to-agent posture)', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'application/json', initBody());
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  test('OPTIONS /mcp falls through to asset-first dispatch with NO Access-Control-Allow-Origin', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', { method: 'OPTIONS' }),
      env,
      {} as ExecutionContext,
    );
    // OPTIONS doesn't match the /mcp dispatch (which carves out methods
    // !== 'OPTIONS'); control flows past the branch into the asset-first
    // dispatch. There is no asset at /mcp, so the answer is a 404, and
    // it intentionally lacks Access-Control-Allow-Origin. A browser CORS
    // preflight sees no ACAO and rejects the cross-origin POST — the
    // deliberate browser-blocked posture (KTD-10 / R15).
    expect(res.status).not.toBe(405);
    expect(res.headers.get('allow')).toBeNull();
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('POST /mcp — Host allowlist', () => {
  async function postFrom(env: Env, url: string, host: string, origin?: string): Promise<Response> {
    return worker.fetch(
      new Request(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          host,
          ...(origin === undefined ? {} : { origin }),
        },
        body: JSON.stringify(initBody()),
      }),
      env,
      {} as ExecutionContext,
    );
  }

  test('a rebinding Host is rejected 403 with -32000 and no access-control headers', async () => {
    const env = makeEnv();
    const { result: res, lines } = await captureMcpRequestLogs(() =>
      postFrom(env, 'https://anc.dev/mcp', 'evil.example'),
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { jsonrpc?: string; error?: { code?: number } };
    expect(body.jsonrpc).toBe('2.0');
    expect(body.error?.code).toBe(-32000);
    for (const [name] of res.headers) expect(name.toLowerCase().startsWith('access-control-')).toBe(false);
    expect(lines.length).toBe(1);
    const line = lines[0] as { outcome?: string; error_code?: number };
    expect(line.outcome).toBe('error');
    expect(line.error_code).toBe(-32000);
  });

  test('a Host carrying a port matches the bare allowlist entry', async () => {
    // The SDK compares hostnames with the port stripped. Local dev, the
    // Playwright webServer, and the local preflight script all bind a port,
    // so a port-sensitive list would lock every one of them out.
    const env = makeEnv();
    const res = await postFrom(env, 'http://localhost:8787/mcp', 'localhost:8787');
    expect(res.status).toBe(200);
  });

  test('the production and staging hosts are served', async () => {
    const env = makeEnv();
    for (const [url, host] of [
      ['https://anc.dev/mcp', 'anc.dev'],
      [
        'https://agentnative-site-staging.brettdavies.workers.dev/mcp',
        'agentnative-site-staging.brettdavies.workers.dev',
      ],
    ] as const) {
      const res = await postFrom(env, url, host);
      expect(`${host}:${res.status}`).toBe(`${host}:200`);
    }
  });

  test('a browser Origin is rejected with the same -32000 the Host gate uses', async () => {
    // The Origin gate shares the transport code with the Host rejection, so
    // telemetry alone cannot tell the two apart.
    const env = makeEnv();
    const res = await postFrom(env, 'https://anc.dev/mcp', 'anc.dev', 'https://evil.example');
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error?: { code?: number } };
    expect(body.error?.code).toBe(-32000);
  });

  test('production and staging each reject their own origin', async () => {
    // The wrapper's default Origin list admits the request's own hostname on
    // `*.workers.dev` and not on a custom domain, so staging would serve a
    // same-origin browser POST that production refuses.
    const env = makeEnv();
    for (const host of ['anc.dev', 'agentnative-site-staging.brettdavies.workers.dev']) {
      const res = await postFrom(env, `https://${host}/mcp`, host, `https://${host}`);
      expect(`${host}:${res.status}`).toBe(`${host}:403`);
    }
  });

  test('a localhost Origin is served', async () => {
    const env = makeEnv();
    const res = await postFrom(env, 'http://localhost:8787/mcp', 'localhost:8787', 'http://localhost:8787');
    expect(res.status).toBe(200);
  });
});

describe('extractTransportErrorCode', () => {
  test('reads a JSON-RPC code out of a non-200 body', async () => {
    const res = Response.json(
      { jsonrpc: '2.0', error: { code: -32000, message: 'Invalid Host' }, id: null },
      {
        status: 403,
      },
    );
    expect(await extractTransportErrorCode(res)).toBe(-32000);
  });

  test('a non-JSON 500 has no code', async () => {
    const res = new Response('upstream exploded', { status: 500 });
    expect(await extractTransportErrorCode(res)).toBeNull();
  });

  test('a body over the 4 KB cap is not parsed', async () => {
    const res = Response.json(
      { jsonrpc: '2.0', error: { code: -32000, message: 'x'.repeat(4096) }, id: null },
      { status: 403 },
    );
    expect(await extractTransportErrorCode(res)).toBeNull();
  });

  test('the body survives extraction for the response the client receives', async () => {
    const res = Response.json({ jsonrpc: '2.0', error: { code: -32000 }, id: null }, { status: 403 });
    expect(await extractTransportErrorCode(res)).toBe(-32000);
    expect(await res.text()).toContain('-32000');
  });
});

describe('POST /mcp — malformed JSON-RPC body', () => {
  test('non-JSON body answers a -32700 JSON-RPC envelope at HTTP 400 with id null', async () => {
    // The agents SDK owns the JSON-RPC parse step and wraps parse
    // failures in a -32700 envelope delivered at HTTP 400; the id is
    // null because the request never parsed. Pinning the body shape,
    // not just the status range, keeps the documented contract honest.
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', host: 'anc.dev' },
        body: 'not-json{{',
      }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      jsonrpc?: string;
      id?: unknown;
      error?: { code?: number };
    };
    expect(body.jsonrpc).toBe('2.0');
    expect(body.error?.code).toBe(-32700);
    expect(body.id).toBeNull();
  });

  test('malformed JSON under MCP_LEGACY_ENABLED=false still answers -32700 at 400, never the era reject', async () => {
    // Unparseable bodies classify as legacy-era by default; the sunset
    // gate requires a parsed body precisely so a corrupted request from
    // any client keeps its parse-error diagnosis instead of being told
    // to switch eras.
    const env = makeEnv({ legacyEnabled: false });
    const res = await worker.fetch(
      new Request('https://anc.dev/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', host: 'anc.dev' },
        body: 'not-json{{',
      }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: { code?: number } };
    expect(body.error?.code).toBe(-32700);
  });
});

describe('POST /mcp — era-aware rate keys, sunset switch, and telemetry PII posture', () => {
  test('modern tools/call with a registered Mcp-Name keys modern:{name}:anon', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: true };
    const env = makeEnv({ limiter });
    await postMcpHeaders(
      env,
      modernToolCallBody('get_scorecard', { slug: 'curl' }),
      modernToolCallHeaders('get_scorecard'),
    );
    expect(limiter.lastKey).toBe('modern:get_scorecard:anon');
  });

  test('modern tools/call keys modern:{name}:{ip} when cf-connecting-ip is present', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: true };
    const env = makeEnv({ limiter });
    await postMcpHeaders(env, modernToolCallBody('get_scorecard', { slug: 'curl' }), {
      ...modernToolCallHeaders('get_scorecard'),
      'cf-connecting-ip': '198.51.100.42',
    });
    expect(limiter.lastKey).toBe(`modern:get_scorecard:${clientIpHmac('198.51.100.42')}`);
  });

  test('a spoofed Mcp-Name outside the registered names falls back to modern:{ip}', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: true };
    const env = makeEnv({ limiter });
    await postMcpHeaders(env, modernToolCallBody('not_a_real_tool', {}), modernToolCallHeaders('not_a_real_tool'));
    expect(limiter.lastKey).toBe('modern:anon');
  });

  test('modern tools/list without Mcp-Name keys modern:{ip}', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: true };
    const env = makeEnv({ limiter });
    await postMcpHeaders(env, modernToolsListBody(), modernToolsListHeaders());
    expect(limiter.lastKey).toBe('modern:anon');
  });

  test('MCP_LEGACY_ENABLED=false rejects legacy initialize with -32022 + data.supported at HTTP 200', async () => {
    const env = makeEnv({ legacyEnabled: false });
    const { result: res, lines } = await captureMcpRequestLogs(() => postMcp(env, 'application/json', initBody()));
    expect(res.status).toBe(200);
    const body = (await readMcpJson(res)) as {
      id?: unknown;
      error?: { code: number; message: string; data?: { supported?: string[] } };
    };
    expect(body.error?.code).toBe(-32022);
    expect(body.error?.data?.supported).toEqual(['2026-07-28']);
    expect(body.error?.message ?? '').toContain('2026-07-28');
    expect(body.id).toBe(1);
    expect(lines.length).toBe(1);
    const line = lines[0] as { outcome?: string; era?: string; error_code?: number };
    expect(line.outcome).toBe('legacy_rejected');
    expect(line.era).toBe('legacy');
    expect(line.error_code).toBe(-32022);
  });

  test('the reject log carries the classified method for a legacy tools/call', async () => {
    const env = makeEnv({ legacyEnabled: false });
    const { lines } = await captureMcpRequestLogs(() =>
      postMcp(env, 'application/json', {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'get_scorecard', arguments: { slug: 'curl' } },
      }),
    );
    expect(lines.length).toBe(1);
    const line = lines[0] as { method?: string; outcome?: string };
    expect(line.method).toBe('tools/call');
    expect(line.outcome).toBe('legacy_rejected');
  });

  test('MCP_LEGACY_ENABLED=false still serves modern tools/list', async () => {
    const env = makeEnv({ legacyEnabled: false });
    const { result: res, lines } = await captureMcpRequestLogs(() =>
      postMcpHeaders(env, modernToolsListBody(), modernToolsListHeaders()),
    );
    expect(res.status).toBe(200);
    expect(lines.length).toBe(1);
    const line = lines[0] as { era?: string; outcome?: string };
    expect(line.era).toBe('modern');
    expect(line.outcome).toBe('ok');
  });

  test('MCP_LEGACY_ENABLED=false rejects an all-legacy batch at the shell with a null id', async () => {
    const env = makeEnv({ legacyEnabled: false });
    const res = await postMcp(env, 'application/json', legacyToolsListBatchBody());
    expect(res.status).toBe(200);
    const body = (await readMcpJson(res)) as { id?: unknown; error?: { code: number } };
    expect(body.error?.code).toBe(-32022);
    expect(body.id).toBeNull();
  });

  test('legacy tools/call emits one mcp.request line with no IP, no arguments, null client_name', async () => {
    const env = makeEnv();
    const { lines } = await captureMcpRequestLogs(() =>
      postMcpHeaders(
        env,
        {
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: { name: 'get_scorecard', arguments: { slug: 'ripgrep' } },
        },
        { 'cf-connecting-ip': '198.51.100.42' },
      ),
    );
    expect(lines.length).toBe(1);
    const serialized = JSON.stringify(lines[0]);
    expect(serialized).not.toContain('cf-connecting-ip');
    expect(serialized).not.toContain('198.51.100.42');
    expect(serialized).not.toContain('ripgrep');
    expect((lines[0] as { client_name?: unknown }).client_name).toBeNull();
  });

  test('client_name populates from modern _meta clientInfo, truncated to 64 chars', async () => {
    const env = makeEnv();
    const { lines } = await captureMcpRequestLogs(() =>
      postMcpHeaders(
        env,
        modernToolCallBodyWithClientName('get_scorecard', { slug: 'curl' }, 'x'.repeat(80)),
        modernToolCallHeaders('get_scorecard'),
      ),
    );
    expect(lines.length).toBe(1);
    const clientName = (lines[0] as { client_name?: string }).client_name ?? '';
    expect(clientName.length).toBe(64);
    expect(clientName).toBe(`${'x'.repeat(63)}…`);
  });

  test('the rate-limit envelope keeps -32099 with the request id echoed', async () => {
    const limiter: RateStub = { calls: 0, shouldSucceed: false };
    const env = makeEnv({ limiter });
    const res = await postMcp(env, 'application/json', initBody());
    expect(res.status).toBe(200);
    const body = (await readMcpJson(res)) as { id?: unknown; error?: { code: number } };
    expect(body.error?.code).toBe(-32099);
    expect(body.id).toBe(1);
  });

  test('modern resources/read with a mirroring Mcp-Name answers an unknown resource with -32602', async () => {
    // The resource handler throws a -32002-tagged error, but the wire code is
    // -32602: the SDK's era encode seam rewrites -32002 on both lanes.
    const env = makeEnv();
    const res = await postMcpHeaders(
      env,
      modernResourcesReadBody('anc://tool/does-not-exist'),
      modernResourcesReadHeaders('anc://tool/does-not-exist'),
    );
    expect(res.status).toBe(200);
    const body = (await readMcpJson(res)) as { id?: unknown; error?: { code: number } };
    expect(body.error?.code).toBe(-32602);
    expect(body.id).toBe(13);
  });

  test('modern resources/read with a non-mirroring Mcp-Name is rejected -32020 at HTTP 400', async () => {
    const env = makeEnv();
    const res = await postMcpHeaders(
      env,
      modernResourcesReadBody('anc://tool/does-not-exist', 62),
      modernResourcesReadHeaders('anc://registry'),
    );
    expect(res.status).toBe(400);
    const body = (await readMcpJson(res)) as { id?: unknown; error?: { code: number } };
    expect(body.error?.code).toBe(-32020);
    expect(body.id).toBe(62);
  });

  test('an all-legacy batch array is served by the legacy lane, not rejected', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'text/event-stream', legacyToolsListBatchBody([72, 73]));
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).toContain('"id":72');
    expect(raw).toContain('"id":73');
    expect(raw).not.toContain('-32600');
  });

  test('a JSON-negotiated batch is served at HTTP 200, coerced to the first SSE event', async () => {
    // The legacy transport streams one SSE event per batched response;
    // coerceMcpJsonResponse keeps only the first data line, so a JSON client
    // sees a single envelope rather than a JSON array.
    const env = makeEnv();
    const res = await postMcp(env, 'application/json', legacyToolsListBatchBody([72, 73]));
    expect(res.status).toBe(200);
    const body = (await readMcpJson(res)) as { id?: unknown; error?: unknown; result?: { tools?: unknown[] } };
    expect(body.error).toBeUndefined();
    expect(body.id).toBe(72);
    expect((body.result?.tools ?? []).length).toBeGreaterThan(0);
  });

  test('a batch carrying a modern-envelope element is rejected -32600', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'application/json', modernElementBatchBody());
    expect(res.status).toBe(400);
    const body = (await readMcpJson(res)) as { id?: unknown; error?: { code: number } };
    expect(body.error?.code).toBe(-32600);
    expect(body.id).toBeNull();
  });

  test('an empty batch array is rejected -32600', async () => {
    const env = makeEnv();
    const res = await postMcp(env, 'application/json', []);
    expect(res.status).toBe(400);
    const body = (await readMcpJson(res)) as { error?: { code: number } };
    expect(body.error?.code).toBe(-32600);
  });

  test('a modern claim of an unsupported protocol version draws the SDK -32022 at HTTP 400', async () => {
    // Status split: the SDK's version reject is HTTP 400, distinct from the
    // shell's legacy reject, which stays in-band at HTTP 200.
    const env = makeEnv();
    const res = await postMcpHeaders(
      env,
      toolsListBodyClaimingVersion('2025-03-26'),
      toolsListHeadersClaimingVersion('2025-03-26'),
    );
    expect(res.status).toBe(400);
    const body = (await readMcpJson(res)) as {
      id?: unknown;
      error?: { code: number; data?: { supported?: string[]; requested?: string } };
    };
    expect(body.error?.code).toBe(-32022);
    expect(body.error?.data?.supported).toEqual(['2026-07-28']);
    expect(body.error?.data?.requested).toBe('2025-03-26');
    expect(body.id).toBe(14);
  });
});

describe('asset-first invariant preserved', () => {
  test('GET /about still serves the asset (non-/mcp paths unchanged)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/about', { headers: { accept: 'text/html' } }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('about');
  });

  test('GET /_internal/mcp-catalog.json is 404 from the public path (interceptor)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      new Request('https://anc.dev/_internal/mcp-catalog.json', { headers: { accept: 'application/json' } }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(404);
  });
});

// The tool suites enter the caller context themselves, so only a request
// through the Worker's own fetch shows that the dispatch supplies it.
describe('POST /mcp: the audit email names the caller the dispatch saw', () => {
  function auditEnv() {
    const sent: SentMessage[] = [];
    const base = makeEnv();
    const kv = new Map<string, string>();
    const env = {
      ...base,
      ASSETS: {
        fetch(request: Request) {
          const path = new URL(request.url).pathname;
          if (path === '/registry-index.json') {
            return Promise.resolve(Response.json({ by_slug: {}, by_owner_repo: {} }));
          }
          if (path === '/discovery-hints-index.json') return Promise.resolve(Response.json({ by_owner_repo: {} }));
          return base.ASSETS.fetch(request);
        },
      },
      SCORE: {
        idFromName: () => ({ name: 'stub' }),
        get: () => ({
          fetch: async () => Response.json({ scorecard: { tool: { binary: 'newcli' } }, anc_version: ANC_VERSION }),
        }),
      },
      SCORE_CACHE: { get: async () => null },
      SCORE_KV: {
        get: async (key: string) => kv.get(key) ?? null,
        put: async (key: string, value: string) => void kv.set(key, value),
        delete: async (key: string) => void kv.delete(key),
      },
      TELEMETRY_ENVIRONMENT: 'production',
      VIEW_TALLY: fakeTallyNamespace(),
      EMAIL: {
        async send(message: SentMessage) {
          sent.push(message);
        },
      },
    } as unknown as Env;
    return { env, sent };
  }

  async function scoreCli(env: Env, body: unknown, headers: Record<string, string>) {
    const queued: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (task: Promise<unknown>) => void queued.push(task),
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    const { result } = await withLogCapture(async () => {
      const res = await worker.fetch(
        new Request('https://anc.dev/mcp', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            host: 'anc.dev',
            'cf-connecting-ip': '198.51.100.7',
            'user-agent': 'curl/8.5.0',
            ...headers,
          },
          body: JSON.stringify(body),
        }),
        env,
        ctx,
      );
      const parsed = await readMcpJson(res);
      for (let i = 0; i < queued.length; i++) await queued[i];
      return parsed;
    });
    return JSON.parse(result.result?.content?.[0]?.text ?? 'null') as { source?: string } | null;
  }

  const ARGS = { install: 'npm install -g newcli' };
  const modernAs = (client: string) => modernToolCallBodyWithClientName('score_cli', ARGS, client);

  test('a run declared as claude-code sends one email naming it and the derived client', async () => {
    const { env, sent } = auditEnv();
    const answer = await scoreCli(env, modernAs('claude-code'), modernToolCallHeaders('score_cli'));
    expect(answer?.source).toBe('fresh-audit');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain('\nclient: cli-client (curl)\ndeclared client: "claude-code"\n');
  });

  test('a run declared as the release smoke sends nothing', async () => {
    const { env, sent } = auditEnv();
    const answer = await scoreCli(env, modernAs('anc-mcp-smoke'), modernToolCallHeaders('score_cli'));
    expect(answer?.source).toBe('fresh-audit');
    expect(sent).toEqual([]);
  });

  // The release smoke's live call: a legacy tools/call with clientInfo in params.
  test('a legacy tools/call carrying params.clientInfo runs as usual and sends nothing', async () => {
    const { env, sent } = auditEnv();
    const answer = await scoreCli(
      env,
      {
        jsonrpc: '2.0',
        id: 30,
        method: 'tools/call',
        params: {
          name: 'score_cli',
          clientInfo: { name: 'anc-mcp-smoke', version: '0' },
          arguments: { ...ARGS, bypass_cache: false },
        },
      },
      {},
    );
    expect(answer?.source).toBe('fresh-audit');
    expect(sent).toEqual([]);
  });
});
