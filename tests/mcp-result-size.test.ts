// A scorecard answer past its client's result limit goes to a file, which a
// client with no file tool never reads. The audited sites are anc.dev, answered
// in process by the Worker over dist/, a site that serves one bare page, and a
// site that also serves the agent-facing files it fails more rows on, so each
// result carries every row a real one does. Reads dist/ and scorecards/, so
// `bun run build` runs first.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCliEnvelope } from '../src/shared/audit-envelope';
import { type WebCoreEnv, webEnvelope } from '../src/worker/audit-web/core';
import { resetWebAuditRegistryCacheForTests } from '../src/worker/audit-web/registry';
import worker from '../src/worker/index';
import { resetCatalogCacheForTests } from '../src/worker/mcp/catalog';
import { budgetLimits, DECLARED_RESULT_CHARS, measure, RESULT_SIZE_META_KEY } from '../src/worker/mcp/client-limits';
import type { McpEnv } from '../src/worker/mcp/server';
import { resetWebRemediationCacheForTests } from '../src/worker/mcp/tools/web-remediation';
import { cliResult, compactTextContent } from '../src/worker/mcp/tools/web-tool-results';
import { fakeJobNamespace } from './helpers/audit-job-state';
import { TEST_CLIENT_IP_HMAC_SECRET } from './helpers/client-key';
import { distAssetsEnv, requireDistBuild } from './helpers/dist';
import { withLogCapture } from './helpers/log-capture';
import { modernToolsListBody, modernToolsListHeaders } from './helpers/mcp-modern';
import {
  CANONICAL_TEST_ORIGIN,
  getJsonToolContent,
  mcpRpc,
  mcpRpcExpect200,
  resetMcpTestState,
} from './helpers/mcp-rpc';
import { stubFetch } from './helpers/stub-fetch';

const DIST_DIR = join(new URL('..', import.meta.url).pathname, 'dist');
const SITE = 'anc.dev';
// Serves one page and nothing else, so it fails most checks and every failing row carries its remediation.
const BARE_SITE = 'bare.test';
// Serves the same page, the files an agent-facing site publishes, and a server card pointing at an /mcp that
// answers every request with an empty object, so the checks of each of those fail with their remediations.
const FILED_SITE = 'filed.test';
const SCORECARDS_DIR = join(new URL('..', import.meta.url).pathname, 'scorecards');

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

// A client that ignores the declared threshold, or predates it, still shows an answer under this limit.
function expectFitsItsClients(text: string): void {
  const limits = budgetLimits('tool-result');
  expect(limits.length).toBeGreaterThan(0);
  for (const limit of limits) expect(measure(text, limit.unit)).toBeLessThanOrEqual(limit.value);
}

function expectFitsDeclared(text: string, lane: keyof typeof DECLARED_RESULT_CHARS): void {
  const ceilings = budgetLimits('tool-result-declared');
  expect(ceilings.length).toBeGreaterThan(0);
  for (const ceiling of ceilings) expect(DECLARED_RESULT_CHARS[lane]).toBeLessThanOrEqual(ceiling.value);
  expect(text.length).toBeLessThanOrEqual(DECLARED_RESULT_CHARS[lane]);
}

/** The text is the answer's JSON with no indentation, which is what the tool serves. */
function expectCompact(answer: Answer): void {
  expect(answer.text).toBe(JSON.stringify(answer.body));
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

const page = () =>
  new Response('<!doctype html><html><head><title>Bare</title></head><body><h1>Bare</h1></body></html>', {
    headers: { 'content-type': 'text/html' },
  });

const FILED_SITE_FILES: Record<string, { body: string; type: string }> = {
  '/robots.txt': { body: 'User-agent: *\nAllow: /\n', type: 'text/plain' },
  '/llms.txt': { body: '# Filed\n\n> A site.\n\n- [Home](https://filed.test/)\n', type: 'text/plain' },
  '/.well-known/mcp/server-card.json': {
    body: JSON.stringify({ name: 'filed', protocolVersion: '2025-06-18', mcp_endpoint: 'https://filed.test/mcp' }),
    type: 'application/json',
  },
  '/openapi.json': {
    body: JSON.stringify({ openapi: '3.0.0', info: { title: 'Filed', version: '1' }, paths: {} }),
    type: 'application/json',
  },
};

/**
 * Answers the audit's requests to anc.dev from the Worker itself, to the two
 * stub sites, and every other host with a 404.
 */
function serveSite(env: McpEnv): void {
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  globalThis.fetch = stubFetch((url, init) => {
    const { host, pathname } = new URL(url);
    if ((host === BARE_SITE || host === FILED_SITE) && pathname === '/') return page();
    if (host === FILED_SITE && pathname in FILED_SITE_FILES) {
      const { body, type } = FILED_SITE_FILES[pathname];
      return new Response(body, { headers: { 'content-type': type } });
    }
    if (host === FILED_SITE && pathname === '/mcp') {
      return Response.json({});
    }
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
    expect((fresh.body.freshness as { refresh_after: unknown }).refresh_after).toEqual(expect.any(String));
    expectCompact(fresh);
    expectCompact(stored);
    expectFitsItsClients(fresh.text);
    expectFitsItsClients(stored.text);
  });

  test('a second call inside the reuse window is answered from the cache, compact and under the client limit', async () => {
    const env = siteEnv();
    serveSite(env);
    await call(env, 'audit_website', { url: SITE });
    const again = await call(env, 'audit_website', { url: SITE });

    expect(again.body).toMatchObject({ audited: false, source: 'cache' });
    expectEveryRow(again.body);
    expectCompact(again);
    expectFitsItsClients(again.text);
  });

  test('a run that saves nothing, which carries no more than the stored read and says why', async () => {
    const env = siteEnv();
    serveSite(env);
    await call(env, 'audit_website', { url: SITE });
    const stored = await call(env, 'get_website_audit', { url: SITE });
    const fresh = await call(env, 'audit_website', { url: SITE, follow_declarations: false });

    expectCompact(fresh);
    expectFitsItsClients(fresh.text);
    expect(fresh.body).toMatchObject({ audited: true, scorecard_url: null, markdown_url: null, json_url: null });
    expect(fresh.body.message).toBe('Not saved: declared hosts were not followed for this run.');
    expectEveryRow(fresh.body);
    const added = Object.keys(fresh.body).filter((key) => !(key in stored.body));
    expect(added.sort()).toEqual(['audited', 'message', 'source']);
    const missing = Object.keys(stored.body).filter((key) => !(key in fresh.body));
    expect(missing).toEqual(['found']);
  });

  test('a run that saves nothing has no refresh time, since no stored record backs one', async () => {
    const env = siteEnv();
    serveSite(env);
    const saved = await call(env, 'audit_website', { url: SITE });
    const fresh = await call(env, 'audit_website', { url: SITE, follow_declarations: false });

    const freshness = fresh.body.freshness as { cached: boolean; scored_at: string | null; refresh_after: unknown };
    expect(freshness).toMatchObject({ cached: false, refresh_after: null });
    expect(freshness.scored_at).toEqual(expect.any(String));
    expect((saved.body.freshness as { refresh_after: unknown }).refresh_after).toEqual(expect.any(String));
  });

  test('a run that saves nothing carries its rendered page only when asked, and then fits the declared threshold', async () => {
    const env = siteEnv();
    serveSite(env);
    const plain = await call(env, 'audit_website', { url: SITE, follow_declarations: false });
    const asked = await call(env, 'audit_website', {
      url: SITE,
      follow_declarations: false,
      include_summary_html: true,
    });
    const refused = await call(env, 'audit_website', {
      url: SITE,
      follow_declarations: false,
      include_summary_html: false,
    });

    expect(plain.body).not.toHaveProperty('summary_html');
    expect(refused.body).not.toHaveProperty('summary_html');
    expect(String(asked.body.summary_html)).toContain('data-web-audit-transient');
    expect(asked.body.message).toBe(plain.body.message);
    expect(Object.keys(asked.body).filter((key) => !(key in plain.body))).toEqual(['summary_html']);
    expectCompact(asked);
    expectFitsDeclared(asked.text, 'website');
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
    const attachedWithPage = await call(attaching, 'audit_website', { url: SITE, include_summary_html: true });

    expectCompact(attached);
    expectFitsItsClients(attached.text);
    expectEveryRow(attached.body);
    expect(attached.body).toMatchObject({ audited: true, attached: true, scorecard_url: null, json_url: null });
    expect(attached.body).not.toHaveProperty('summary_html');
    expect((attached.body.freshness as { refresh_after: unknown }).refresh_after).toBeNull();
    expect(String(attachedWithPage.body.summary_html)).toContain('data-web-audit-transient');
    expectFitsDeclared(attachedWithPage.text, 'website');
    expect(attached.body.message).toBe(
      "Not saved: example.net reached anc's hourly probe limit; the saved scorecard from 2026-12-16T05:00:00.000Z " +
        '(https://anc.dev/score/anc.dev) is unchanged. Try again after 2026-12-17T09:00:00.000Z.',
    );
  });
});

describe.each([
  [BARE_SITE, true],
  [FILED_SITE, false],
])('%s, whose failing scorecard rows each carry a remediation', (site, fitsWithoutDeclaration) => {
  test('every answer is compact, the one carrying the page fits the declared threshold, and a small scorecard fits a client that ignores it', async () => {
    const env = siteEnv();
    serveSite(env);
    const saved = await call(env, 'audit_website', { url: site });
    const stored = await call(env, 'get_website_audit', { url: site });
    const unsaved = await call(env, 'audit_website', { url: site, follow_declarations: false });
    const withPage = await call(env, 'audit_website', {
      url: site,
      follow_declarations: false,
      include_summary_html: true,
    });
    const rows = (saved.body.scorecard as { results: Array<{ remediation?: unknown }> }).results;

    expect(rows.filter((row) => row.remediation !== undefined).length).toBeGreaterThan(5);
    for (const answer of [saved, stored, unsaved, withPage]) {
      expectEveryRow(answer.body);
      expectCompact(answer);
    }
    if (fitsWithoutDeclaration) for (const answer of [saved, stored, unsaved]) expectFitsItsClients(answer.text);
    expect(withPage.text.length).toBeGreaterThan(budgetLimits('tool-result')[0].value);
    expectFitsDeclared(withPage.text, 'website');
  });
});

describe('the CLI lane', () => {
  const unsavedAnswer = (name: string, includePage: boolean) => {
    const scorecard = JSON.parse(readFileSync(join(SCORECARDS_DIR, name), 'utf8')) as {
      spec_version: string;
      anc?: { version?: string };
      tool?: { version?: string };
    };
    const envelope = buildCliEnvelope({
      tier: 'live',
      target: 'zz.test',
      record: {
        spec_version: scorecard.spec_version,
        anc_version: scorecard.anc?.version ?? '0',
        tool_version: scorecard.tool?.version ?? '0',
        scorecard,
      },
      registry: { by_slug: {} },
      origin: CANONICAL_TEST_ORIGIN,
    });
    expect(envelope.summary_html).toEqual(expect.any(String));
    return compactTextContent({ audited: true, source: 'fresh-audit', ...cliResult(envelope, includePage) }).content[0]
      .text;
  };

  test('every committed scorecard fits the client limit as an answer with no page of its own, and the declared threshold with it', () => {
    const names = readdirSync(SCORECARDS_DIR).filter((name) => name.endsWith('.json'));
    expect(names.length).toBeGreaterThan(0);
    let largestWithPage = 0;
    for (const name of names) {
      expectFitsItsClients(unsavedAnswer(name, false));
      const withPage = unsavedAnswer(name, true);
      expectFitsDeclared(withPage, 'cli');
      largestWithPage = Math.max(largestWithPage, withPage.length);
    }
    expect(largestWithPage).toBeGreaterThan(budgetLimits('tool-result')[0].value);
  });

  test('get_scorecard reads the largest committed scorecard in compact form under the client limit', async () => {
    const env = siteEnv();
    const answer = await call(env, 'get_scorecard', { slug: 'cf' });

    expect(answer.body).toMatchObject({ found: true, tier: 'registry', target: 'cf' });
    expectCompact(answer);
    expectFitsItsClients(answer.text);
  });
});

describe.each(['legacy', 'modern'] as const)('tools/list on the %s lane', (lane) => {
  const declaring = {
    audit_website: 'website',
    get_website_audit: 'website',
    score_cli: 'cli',
    get_scorecard: 'cli',
  } as const;

  test('the four tools that answer with a scorecard declare their threshold and no other tool does', async () => {
    resetMcpTestState();
    const env = siteEnv();
    const body =
      lane === 'modern'
        ? await mcpRpcExpect200(env, modernToolsListBody(), modernToolsListHeaders())
        : (await mcpRpc(env, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })).body;
    const tools = (body.result?.tools ?? []) as Array<{ name: string; _meta?: Record<string, unknown> }>;

    expect(tools.length).toBeGreaterThan(Object.keys(declaring).length);
    for (const tool of tools) {
      const declared = declaring[tool.name as keyof typeof declaring];
      expect({ name: tool.name, _meta: tool._meta }).toEqual({
        name: tool.name,
        _meta: declared === undefined ? undefined : { [RESULT_SIZE_META_KEY]: DECLARED_RESULT_CHARS[declared] },
      });
    }
  });
});
