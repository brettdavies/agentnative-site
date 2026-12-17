// An `audit_website` answer past its client's result limit goes to a file,
// which a client with no file tool never reads. The audited site is anc.dev,
// answered in process by the Worker over dist/, so each result carries every
// row a real one does. Reads dist/, so `bun run build` runs first.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type WebCoreEnv, webEnvelope } from '../src/worker/audit-web/core';
import { resetWebAuditRegistryCacheForTests } from '../src/worker/audit-web/registry';
import worker from '../src/worker/index';
import { resetCatalogCacheForTests } from '../src/worker/mcp/catalog';
import { budgetLimits, measure } from '../src/worker/mcp/client-limits';
import type { McpEnv } from '../src/worker/mcp/server';
import { resetWebRemediationCacheForTests } from '../src/worker/mcp/tools/web-remediation';
import { fakeJobNamespace } from './helpers/audit-job-state';
import { TEST_CLIENT_IP_HMAC_SECRET } from './helpers/client-key';
import { distAssetsEnv, requireDistBuild } from './helpers/dist';
import { withLogCapture } from './helpers/log-capture';
import { CANONICAL_TEST_ORIGIN, getJsonToolContent, mcpRpc, resetMcpTestState } from './helpers/mcp-rpc';
import { stubFetch } from './helpers/stub-fetch';

const DIST_DIR = join(new URL('..', import.meta.url).pathname, 'dist');
const SITE = 'anc.dev';

type Answer = { text: string; body: Record<string, unknown> };

function siteEnv(extra: Record<string, unknown> = {}): McpEnv & WebCoreEnv {
  const assets = distAssetsEnv(DIST_DIR).ASSETS;
  const store = new Map<string, string>();
  return {
    ASSETS: {
      fetch(input: Request | string) {
        const url = new URL(typeof input === 'string' ? input : input.url);
        if (url.pathname.endsWith('/')) url.pathname += 'index.html';
        return assets.fetch(new Request(url));
      },
    },
    SCORE_CACHE: {
      async get(key: string) {
        const value = store.get(key);
        return value ? { json: async () => JSON.parse(value) } : null;
      },
      async put(key: string, value: string) {
        store.set(key, value);
      },
      async delete() {},
      async list() {
        return { objects: [], truncated: false };
      },
    },
    WEB_AUDIT_ENABLED: 'true',
    WEB_AUDIT_FOLLOW_ENABLED: 'true',
    MCP_ENABLED: 'true',
    CLIENT_IP_HMAC_SECRET: TEST_CLIENT_IP_HMAC_SECRET,
    ...extra,
  } as unknown as McpEnv & WebCoreEnv;
}

async function call(env: McpEnv, name: string, args: Record<string, unknown>): Promise<Answer> {
  const { result } = await withLogCapture(() =>
    mcpRpc(
      env,
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } },
      { 'cf-connecting-ip': '203.0.113.9' },
    ),
  );
  return {
    text: result.body.result?.content?.[0]?.text ?? '',
    body: getJsonToolContent(result.body) as Record<string, unknown>,
  };
}

/** The rows a full audit carries: one per check of the registry the build ships. */
function registryCheckCount(): number {
  const registry = JSON.parse(readFileSync(join(DIST_DIR, '_internal', 'web-audit-registry.json'), 'utf8')) as {
    checks: unknown[];
  };
  return registry.checks.length;
}

function expectEveryRow(body: Record<string, unknown>): void {
  expect((body.scorecard as { results: unknown[] }).results).toHaveLength(registryCheckCount());
}

// anc.dev's answer has about 9,000 characters of room under the limit. A site that fails more checks carries an
// inline `remediation` object on each failing row and exceeds it on both web tools.
function expectFitsItsClients(text: string): void {
  const limits = budgetLimits('tool-result');
  expect(limits.length).toBeGreaterThan(0);
  for (const limit of limits) expect(measure(text, limit.unit)).toBeLessThanOrEqual(limit.value);
}

const originalFetch = globalThis.fetch;

function resetCaches(): void {
  resetMcpTestState();
  resetCatalogCacheForTests();
  resetWebAuditRegistryCacheForTests();
  resetWebRemediationCacheForTests();
}

beforeEach(() => {
  requireDistBuild(DIST_DIR);
  resetCaches();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetCaches();
});

/** Answers the audit's requests to anc.dev from the Worker itself, and every other host with a 404. */
function serveSite(env: McpEnv): void {
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  globalThis.fetch = stubFetch((url, init) => {
    const { host } = new URL(url);
    if (host !== SITE && host !== `www.${SITE}`) return new Response('not found', { status: 404 });
    const request = new Request(url, init);
    request.headers.set('host', host);
    return worker.fetch(request, env as never, ctx);
  });
}

describe('an audit_website answer on anc.dev fits its client', () => {
  test('a saved run, and the stored read of it', async () => {
    const env = siteEnv();
    serveSite(env);
    const fresh = await call(env, 'audit_website', { url: SITE });
    const stored = await call(env, 'get_website_audit', { url: SITE });

    expect(fresh.body).toMatchObject({ audited: true, source: 'fresh-audit' });
    expectEveryRow(fresh.body);
    expect(fresh.body).not.toHaveProperty('message');
    expectFitsItsClients(fresh.text);
    expectFitsItsClients(stored.text);
  });

  test('a run that saves nothing, which carries no more than the stored read and says why', async () => {
    const env = siteEnv();
    serveSite(env);
    await call(env, 'audit_website', { url: SITE });
    const stored = await call(env, 'get_website_audit', { url: SITE });
    const fresh = await call(env, 'audit_website', { url: SITE, follow_declarations: false });

    expectFitsItsClients(fresh.text);
    expect(fresh.body).toMatchObject({ audited: true, scorecard_url: null, markdown_url: null, json_url: null });
    expect(fresh.body.message).toBe('Not saved: declared hosts were not followed for this run.');
    expectEveryRow(fresh.body);
    const added = Object.keys(fresh.body).filter((key) => !(key in stored.body));
    expect(added.sort()).toEqual(['audited', 'message', 'source']);
    const missing = Object.keys(stored.body).filter((key) => !(key in fresh.body));
    expect(missing).toEqual(['found']);
  });

  test('a call attached to a run a domain budget held back, which says when to try again', async () => {
    const env = siteEnv();
    serveSite(env);
    const saved = await call(env, 'audit_website', { url: SITE });
    const held = await webEnvelope(env, {
      tier: 'live',
      host: SITE,
      origin: CANONICAL_TEST_ORIGIN,
      record: {
        spec_version: saved.body.spec_version as string,
        target_url: saved.body.target_url as string,
        scorecard: saved.body.scorecard,
        scored_at: new Date().toISOString(),
      },
      transient: {
        kind: 'domain-budget',
        domain: 'example.net',
        host: SITE,
        savedScoredAt: '2026-12-16T05:00:00.000Z',
        retry: { after: 'hour', at: '2026-12-17T09:00:00.000Z' },
      },
    });

    const startedAt = new Date().toISOString();
    const jobs = fakeJobNamespace();
    const job = jobs.get(jobs.idFromName(`web:${SITE}`));
    const claim = await job.claim(startedAt, 90_000);
    if (!claim.claimed) throw new Error('expected a fresh claim');
    await job.append(claim.run, { type: 'accepted', lane: 'web', target: SITE, started_at: startedAt });
    await job.append(claim.run, { type: 'complete', ...held });
    const attaching = siteEnv({
      AUDIT_JOB: jobs,
      SCORE_KV: {
        async get(key: string) {
          return key === `inflight:web:${SITE}` ? JSON.stringify({ started_at: startedAt, job: `web:${SITE}` }) : null;
        },
        async put() {},
        async delete() {},
      },
    });

    const attached = await call(attaching, 'audit_website', { url: SITE });

    expectFitsItsClients(attached.text);
    expectEveryRow(attached.body);
    expect(attached.body).toMatchObject({ audited: true, attached: true, scorecard_url: null, json_url: null });
    expect(attached.body.message).toBe(
      "Not saved: example.net reached anc's hourly probe limit; the saved scorecard from 2026-12-16T05:00:00.000Z " +
        '(https://anc.dev/score/anc.dev) is unchanged. Try again after 2026-12-17T09:00:00.000Z.',
    );
  });
});
