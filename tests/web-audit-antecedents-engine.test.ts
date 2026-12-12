// Dependency-ordered engine tests: runWebAudit's two-wave evaluation reuses
// wave-1 probes and the single canonical root fetch to resolve antecedents,
// instead of re-fetching. The per-token resolver logic is unit-tested in the
// web-audit-antecedents-<group> files; this asserts the gating end to end.

import { describe, expect, test } from 'bun:test';
import { WAVE1_CHECK_IDS } from '../src/worker/audit-web/antecedents';
import { type AuditEvent, antecedentGate, runWebAudit } from '../src/worker/audit-web/engine';
import { ALWAYS_ADMIT_BUDGET } from '../src/worker/audit-web/follow-requests';
import type { WebAuditRegistry, WebCheck } from '../src/worker/audit-web/registry';
import { stubFetch } from './helpers/stub-fetch';

function makeCheck(partial: Partial<WebCheck> & { id: string }): WebCheck {
  return {
    category: 'content-for-agents',
    tier: 'recommended',
    keyword: 'should',
    principle: 'P2',
    site_types: ['all'],
    antecedent: 'none',
    weight: 1,
    title: partial.id,
    hint: 'h',
    handler: 'http',
    with: {},
    ...partial,
  };
}

function registryOf(checks: WebCheck[]): WebAuditRegistry {
  return {
    version: 1,
    mcp_discovery: {
      ard: '/.well-known/ard.json',
      ard_legacy: '/.well-known/ai-catalog.json',
      card_suffix: '/server-card',
      well_known: ['/.well-known/mcp.json'],
      common_paths: ['/mcp'],
      protocol_version: '2025-06-18',
    },
    category_order: ['discoverability', 'content-for-agents', 'bot-crawl-policy', 'api', 'mcp', 'agent-discovery-auth'],
    categories: {
      discoverability: 'Discoverability',
      'content-for-agents': 'Content for agents',
      'bot-crawl-policy': 'Bot & crawl policy',
      api: 'API',
      mcp: 'MCP',
      'agent-discovery-auth': 'Agent discovery & auth',
    },
    checks,
  };
}

async function collect(gen: AsyncGenerator<AuditEvent>): Promise<AuditEvent[]> {
  const events: AuditEvent[] = [];
  for await (const e of gen) events.push(e);
  return events;
}

function resultsOf(events: AuditEvent[]) {
  return events.flatMap((e) => (e.type === 'result' ? [e.result] : []));
}

describe('runWebAudit two-wave evaluation', () => {
  const CHECKS: WebCheck[] = [
    makeCheck({
      id: 'robots',
      category: 'discoverability',
      principle: 'P7',
      with: { path: '/robots.txt', expect: { status: [200] } },
    }),
    makeCheck({
      id: 'robots-ai-rules',
      category: 'bot-crawl-policy',
      principle: 'P7',
      antecedent: 'robots-present',
      with: { path: '/robots.txt', expect: { status: [200], body_regex: 'User-agent' } },
    }),
    makeCheck({ id: 'llms-txt', with: { path: '/llms.txt', retain_body: true, expect: { status: [200] } } }),
    makeCheck({
      id: 'llms-full-txt',
      tier: 'optional',
      keyword: 'may',
      site_types: ['content'],
      antecedent: 'docs-site',
      with: { path: '/llms-full.txt', expect: { status: [200] } },
    }),
    makeCheck({
      id: 'root-meta-description',
      antecedent: 'html-root',
      principle: 'P3',
      with: { path: '/', expect: { body_regex: '<meta[^>]+name=["\']description["\']' } },
    }),
    makeCheck({
      id: 'noscript-fallback',
      antecedent: 'html-root',
      principle: 'P1',
      with: { path: '/', expect: { body_regex: '<noscript' } },
    }),
    makeCheck({
      id: 'link-headers',
      category: 'discoverability',
      antecedent: 'http-root',
      principle: 'P3',
      with: { path: '/', expect: { header_regex: { name: 'link', pattern: 'rel="?service-desc"?' } } },
    }),
    makeCheck({
      id: 'oauth-protected-resource',
      category: 'agent-discovery-auth',
      tier: 'optional',
      keyword: 'may',
      site_types: ['mcp'],
      antecedent: 'mcp-auth',
      principle: 'P1',
      with: { path: '/.well-known/oauth-protected-resource', expect: { status: [200] } },
    }),
    makeCheck({
      id: 'sitemap',
      category: 'discoverability',
      tier: 'optional',
      keyword: 'may',
      principle: 'P7',
      with: { path: '/sitemap.xml', retain_body: true, expect: { status: [200] } },
    }),
  ];

  function siteFetch(overrides: Record<string, Response | (() => Response)> = {}) {
    const seen: string[] = [];
    const fetchImpl = stubFetch((url, init) => {
      seen.push(`${init?.method ?? 'GET'} ${url}`);
      const override = overrides[new URL(url).pathname];
      if (override) return typeof override === 'function' ? override() : override.clone();
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /', { status: 200 });
      if (new URL(url).pathname === '/') {
        return new Response(
          '<html><head><meta name="description" content="x"></head><body><noscript>x</noscript></body></html>',
          {
            status: 200,
            headers: { 'content-type': 'text/html' },
          },
        );
      }
      return new Response('not found', { status: 404 });
    });
    return { fetchImpl, seen };
  }

  test('a dependent check sees its antecedent resolved from the wave-1 result, not a second fetch', async () => {
    const { fetchImpl, seen } = siteFetch();
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: registryOf(CHECKS),
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    const rows = resultsOf(events);
    expect(rows.find((r) => r.id === 'robots')?.status).toBe('pass');
    expect(rows.find((r) => r.id === 'robots-ai-rules')?.status).toBe('pass');
    // robots-ai-rules reads the answer the robots probe already received,
    // and the gate itself adds no request.
    expect(seen.filter((s) => s.endsWith('/robots.txt')).length).toBe(1);
  });

  test('robots-ai-rules is n_a (antecedent-unmet) without a robots.txt and probes nothing', async () => {
    const { fetchImpl, seen } = siteFetch({ '/robots.txt': new Response('nope', { status: 404 }) });
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: registryOf(CHECKS),
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    const rows = resultsOf(events);
    const gated = rows.find((r) => r.id === 'robots-ai-rules');
    expect(gated?.status).toBe('n_a');
    expect(gated?.na_reason).toBe('antecedent-unmet');
    expect(seen.filter((s) => s.endsWith('/robots.txt')).length).toBe(1);
  });

  test('the root-HTML checks and link-headers reuse the single canonical root fetch', async () => {
    const { fetchImpl, seen } = siteFetch();
    await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: registryOf(CHECKS),
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    // Exactly one plain GET / : the canonical root fetch. (Discovery
    // never fetches /; content-negotiating checks carry their own headers.)
    expect(seen.filter((s) => s === 'GET https://example.com/').length).toBe(1);
  });

  test('an applicable MAY that is absent is n_a with na_reason optional-absent', async () => {
    const { fetchImpl } = siteFetch({
      '/llms.txt': new Response('# Site', { status: 200 }),
      '/llms-full.txt': new Response('no', { status: 404 }),
    });
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: registryOf(CHECKS),
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    const row = resultsOf(events).find((r) => r.id === 'llms-full-txt');
    expect(row?.status).toBe('n_a');
    expect(row?.na_reason).toBe('optional-absent');
  });

  test('llms-full-txt is n_a (antecedent-unmet) on a non-docs site', async () => {
    const { fetchImpl } = siteFetch();
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: registryOf(CHECKS),
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    const row = resultsOf(events).find((r) => r.id === 'llms-full-txt');
    expect(row?.status).toBe('n_a');
    expect(row?.na_reason).toBe('antecedent-unmet');
  });

  test('oauth-protected-resource is n_a with no MCP endpoint', async () => {
    const { fetchImpl } = siteFetch();
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: registryOf(CHECKS),
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    const row = resultsOf(events).find((r) => r.id === 'oauth-protected-resource');
    expect(row?.status).toBe('n_a');
    expect(row?.na_reason).toBe('antecedent-unmet');
  });

  test('a declared content site gates api-only checks to n_a at the type filter', async () => {
    const registry = registryOf([
      ...CHECKS,
      makeCheck({
        id: 'openapi',
        category: 'api',
        tier: 'required',
        keyword: 'must',
        site_types: ['api'],
        antecedent: 'api-surface',
        with: { path_any: ['/openapi.json'], expect: { status: [200] } },
      }),
    ]);
    const { fetchImpl } = siteFetch({
      '/openapi.json': new Response('{"openapi":"3.1.0"}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    });
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry,
        siteType: 'content',
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    const row = resultsOf(events).find((r) => r.id === 'openapi');
    expect(row?.status).toBe('n_a');
    expect(row?.na_reason).toBe('antecedent-unmet');
  });
});

describe('runWebAudit markdown-frontmatter gating', () => {
  const REGISTRY = registryOf([
    makeCheck({
      id: 'accept-markdown',
      antecedent: 'html-root',
      with: { path: '/', headers: { Accept: 'text/markdown' }, expect: { content_type: 'markdown|text/plain' } },
    }),
    makeCheck({
      id: 'markdown-frontmatter',
      tier: 'optional',
      keyword: 'may',
      antecedent: 'markdown-twin',
      handler: 'markdown-frontmatter',
      with: { path: '/', headers: { Accept: 'text/markdown' } },
    }),
  ]);

  // twin === null models a site that never serves markdown: the root
  // markdown request falls through to HTML, so no markdown-twin signal.
  function twinSite(twin: string | null) {
    return stubFetch((url, init) => {
      const path = new URL(url).pathname;
      const accept = (init?.headers as Record<string, string> | undefined)?.Accept ?? '';
      if (path === '/') {
        if (twin !== null && accept.includes('text/markdown')) {
          return new Response(twin, { status: 200, headers: { 'content-type': 'text/markdown' } });
        }
        return new Response('<html><head></head><body>hi</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response('not found', { status: 404 });
    });
  }

  async function frontmatterRow(twin: string | null) {
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: REGISTRY,
        fetchOptions: { fetchImpl: twinSite(twin) },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    return resultsOf(events).find((r) => r.id === 'markdown-frontmatter');
  }

  test('a twin with frontmatter passes and contributes its MAY weight', async () => {
    const row = await frontmatterRow('---\ntitle: X\ndescription: Y\nurl: https://z/\n---\n\n# H\n');
    expect(row?.status).toBe('pass');
    expect(row?.weight).toBe(1);
  });

  test('a twin without frontmatter is n_a optional-absent, not a miss', async () => {
    const row = await frontmatterRow('# Heading\n\nJust prose, no frontmatter.\n');
    expect(row?.status).toBe('n_a');
    expect(row?.na_reason).toBe('optional-absent');
  });

  test('no markdown twin at all gates the check to n_a antecedent-unmet', async () => {
    const row = await frontmatterRow(null);
    expect(row?.status).toBe('n_a');
    expect(row?.na_reason).toBe('antecedent-unmet');
  });

  test('a malformed (unterminated) frontmatter twin is broken', async () => {
    const row = await frontmatterRow('---\ntitle: X\ndescription: Y\n\n# H\n');
    expect(row?.status).toBe('broken');
  });
});

describe('runWebAudit handler na_reason pass-through', () => {
  const CORS_REGISTRY = registryOf([
    makeCheck({
      id: 'mcp-cors-preflight',
      category: 'mcp',
      principle: 'P6',
      site_types: ['mcp'],
      antecedent: 'mcp-present',
      handler: 'cors-preflight',
      with: { path: '{mcp_endpoint}', surface: 'preflight' },
    }),
    makeCheck({
      id: 'mcp-cors-actual',
      category: 'mcp',
      principle: 'P6',
      site_types: ['mcp'],
      antecedent: 'mcp-present',
      handler: 'cors-preflight',
      with: { path: '{mcp_endpoint}', surface: 'actual' },
    }),
  ]);

  // A no-CORS MCP server: discovery finds /mcp via initialize, the
  // OPTIONS preflight and the Origin-bearing POST both answer bare.
  const noCorsSite = stubFetch((url, init) => {
    const path = new URL(url).pathname;
    if (path === '/mcp' && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: { serverInfo: { name: 'anc' }, protocolVersion: '2025-06-18', capabilities: { tools: {} } },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (path === '/mcp' && init?.method === 'OPTIONS') return new Response(null, { status: 204 });
    return new Response('not found', { status: 404 });
  });

  test("the CORS pair's posture n_a carries na_reason posture-consistent on the result rows", async () => {
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: CORS_REGISTRY,
        fetchOptions: { fetchImpl: noCorsSite },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    const rows = resultsOf(events);
    for (const id of ['mcp-cors-preflight', 'mcp-cors-actual']) {
      const row = rows.find((r) => r.id === id);
      expect(row?.status).toBe('n_a');
      expect(row?.na_reason).toBe('posture-consistent');
    }
  });
});

describe('the antecedent gate stamps the reason a resolution carries', () => {
  const check = makeCheck({ id: 'mcp-tools-list', category: 'mcp', antecedent: 'mcp-present' });

  test('a resolution carrying a reason settles the row n_a with that reason', () => {
    expect(antecedentGate(check, { outcome: 'n_a', reason: 'auth-required' })).toMatchObject({
      id: 'mcp-tools-list',
      status: 'n_a',
      na_reason: 'auth-required',
    });
  });

  test('a resolution carrying no reason still stamps antecedent-unmet', () => {
    expect(antecedentGate(check, 'n_a')).toMatchObject({ status: 'n_a', na_reason: 'antecedent-unmet' });
    expect(antecedentGate(check, 'apply')).toBeNull();
  });
});

describe('runWebAudit retained documents', () => {
  test('the api-catalog row scores the catalog discovery read, its only request, outside wave 1', async () => {
    let catalogReads = 0;
    const fetchImpl = stubFetch((url) => {
      if (url === 'https://example.com/.well-known/api-catalog') {
        catalogReads += 1;
        return new Response('{"linkset":[]}', { headers: { 'content-type': 'application/linkset+json' } });
      }
      if (url === 'https://example.com/')
        return new Response('<html></html>', { headers: { 'content-type': 'text/html' } });
      return new Response('not found', { status: 404 });
    });
    const apiCatalog = makeCheck({
      id: 'api-catalog',
      category: 'api',
      tier: 'optional',
      keyword: 'may',
      site_types: ['api'],
      antecedent: 'api-surface',
      eval: 'retained-document',
      with: { retained: 'api-catalog', expect: { status: [200], body_regex: 'linkset' } },
    });
    const events = await collect(
      runWebAudit({
        url: 'https://example.com/',
        registry: registryOf([apiCatalog]),
        siteType: 'api',
        fetchOptions: { fetchImpl },
        domainBudget: ALWAYS_ADMIT_BUDGET,
      }),
    );
    expect(WAVE1_CHECK_IDS.has('api-catalog')).toBe(false);
    expect(catalogReads).toBe(1);
    expect(resultsOf(events).find((r) => r.id === 'api-catalog')).toMatchObject({
      status: 'pass',
      evidence: 'https://example.com/.well-known/api-catalog -> 200',
    });
  });
});
