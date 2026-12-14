// Read-time display enrichment: category normalization + inline
// remediation are derived from the current registry/catalog on read, so a
// cached scorecard renders the current shape without a re-audit.

import { describe, expect, test } from 'bun:test';
import { findingRowsFromElements, selectAssemblePrompts } from '../src/client/assemble-prompt';
import { getFixPrompt, getWorksheet } from '../src/client/webmcp-result';
import {
  attachInlineRemediation,
  type DisplayRegistry,
  enrichWebScorecardForDisplay,
  normalizeScorecardCategories,
} from '../src/worker/audit-web/display';
import { notRunRemedy, notRunScoreNote } from '../src/worker/audit-web/provenance-copy';
import type { WebRemediationCatalog } from '../src/worker/audit-web/remediation';
import { richMarkdown } from '../src/worker/audit-web/rich-text';
import { categoryRollups } from '../src/worker/audit-web/score';
import { buildWebScorecard } from '../src/worker/audit-web/scorecard';
import { buildWebSummaryMarkdown } from '../src/worker/audit-web/summary-markdown';
import { buildWebSummaryBody } from '../src/worker/audit-web/summary-render';
import { at, REGISTRY, REMEDIATION, row, scorecardOf } from './helpers/declared-host-scorecards';
import { parseHtml } from './helpers/html-elements';

// A registry that splits the combined API/MCP surface into two categories,
// the exact display-only change that leaves old-shape cached scorecards
// grouped under a single bucket.
const SPLIT_REGISTRY: DisplayRegistry = {
  category_order: ['api', 'mcp'],
  categories: { api: 'API', mcp: 'MCP' },
  checks: [
    { id: 'openapi', category: 'api' },
    { id: 'json-schemas', category: 'api' },
    { id: 'mcp-initialize', category: 'mcp' },
    { id: 'mcp-tools-list', category: 'mcp' },
    { id: 'dns-aid', category: 'mcp' },
  ],
};

// The live registry is the read-time authority for a row's normative
// keyword and tier as well as its category, so a cached row that predates
// either field still renders the current obligation.
const HYDRATING_REGISTRY: DisplayRegistry = {
  category_order: ['mcp'],
  categories: { mcp: 'MCP' },
  checks: [
    { id: 'mcp-modern-tools-list', category: 'mcp', keyword: 'must', tier: 'required' },
    { id: 'mcp-tools-list', category: 'mcp', keyword: 'should', tier: 'recommended' },
  ],
};

const CATALOG: WebRemediationCatalog = {
  openapi: { title: 'OpenAPI', goal: 'Publish an OpenAPI description', fix: 'Add /openapi.json', resources: [] },
  'json-schemas': { title: 'Schemas', goal: 'Publish JSON Schemas', fix: 'Reference schemas', resources: [] },
  'mcp-tools-list': {
    title: 'tools/list',
    goal: 'Serve a valid tools/list',
    fix: 'Return a tools array',
    resources: [],
  },
  'dns-aid': {
    title: 'DNS-AID',
    goal: 'Publish DNS-AID records',
    fix: 'Add SVCB records for agent discovery',
    resources: [{ label: 'DNS-AID', url: 'https://anc.dev/dns-aid' }],
  },
};

/** An old-shape stored scorecard: one combined `mcp-api` category, rows tagged `mcp-api`. */
function oldShapeStored() {
  return {
    schema_version: '0.2',
    target_url: 'https://example.com/',
    score_pct: 70,
    score: { relative: 70, global: 55 },
    summary: { pass: 2, broken: 0, absent: 2, n_a: 0, skip: 0, error: 0 },
    coverage_summary: {
      must: { total: 1, verified: 1 },
      should: { total: 2, verified: 1 },
      may: { total: 0, verified: 0 },
    },
    categories: [{ id: 'mcp-api', name: 'MCP & API', passed: 2, counted: 4 }],
    results: [
      { id: 'openapi', category: 'mcp-api', keyword: 'must', status: 'pass', evidence: 'openapi -> 200' },
      { id: 'json-schemas', category: 'mcp-api', keyword: 'should', status: 'absent', evidence: null },
      { id: 'mcp-initialize', category: 'mcp-api', keyword: 'must', status: 'pass', evidence: 'ok' },
      { id: 'mcp-tools-list', category: 'mcp-api', keyword: 'should', status: 'broken', evidence: 'no tools array' },
    ],
  };
}

type NormalizedShape = {
  categories: Array<{ id: string; name: string; passed: number; counted: number }>;
  results: Array<{ id: string; category: string; status: string }>;
  score_pct: number;
  score: { relative: number; global: number };
  summary: Record<string, number>;
  coverage_summary: unknown;
};

describe('normalizeScorecardCategories', () => {
  test('an old-shape combined category splits into the current registry categories', () => {
    const out = normalizeScorecardCategories(oldShapeStored(), SPLIT_REGISTRY) as NormalizedShape;
    expect(out.categories.map((c) => c.id)).toEqual(['api', 'mcp']);
    const byId = new Map(out.results.map((r) => [r.id, r.category]));
    expect(byId.get('openapi')).toBe('api');
    expect(byId.get('json-schemas')).toBe('api');
    expect(byId.get('mcp-initialize')).toBe('mcp');
    expect(byId.get('mcp-tools-list')).toBe('mcp');
    // The stale combined bucket is gone.
    expect(out.categories.some((c) => c.id === 'mcp-api')).toBe(false);
  });

  test('rebuilt rollups equal categoryRollups over the re-derived rows', () => {
    const out = normalizeScorecardCategories(oldShapeStored(), SPLIT_REGISTRY) as NormalizedShape;
    const expected = categoryRollups(
      out.results.map((r) => ({ category: r.category, status: r.status as never })),
      SPLIT_REGISTRY.category_order,
      SPLIT_REGISTRY.categories,
    );
    expect(out.categories).toEqual(expected);
    // Spot-check: api has openapi(pass) + json-schemas(absent) -> 1/2.
    const api = out.categories.find((c) => c.id === 'api');
    expect(api).toEqual({ id: 'api', name: 'API', passed: 1, counted: 2 });
  });

  test('a row whose id is absent from the registry keeps its stored category, appended after registry order', () => {
    const stored = oldShapeStored();
    stored.results.push({
      id: 'legacy-check',
      category: 'legacy',
      keyword: 'may',
      status: 'pass',
      evidence: 'legacy',
    });
    const out = normalizeScorecardCategories(stored, SPLIT_REGISTRY) as NormalizedShape;
    expect(out.results.find((r) => r.id === 'legacy-check')?.category).toBe('legacy');
    expect(out.categories.map((c) => c.id)).toEqual(['api', 'mcp', 'legacy']);
    const legacy = out.categories.find((c) => c.id === 'legacy');
    // Name falls back to the id (no registry entry), rolled up from its rows.
    expect(legacy).toEqual({ id: 'legacy', name: 'legacy', passed: 1, counted: 1 });
  });

  test('a check new to the stored set is grouped by the current registry and remediated (registry/catalog-driven)', () => {
    const stored = oldShapeStored();
    stored.results.push({
      id: 'dns-aid',
      category: 'mcp-api',
      keyword: 'may',
      status: 'absent',
      evidence: 'no DNS-AID records',
    });
    const enriched = enrichWebScorecardForDisplay(stored, {
      registry: SPLIT_REGISTRY,
      catalog: CATALOG,
      origin: 'https://anc.dev',
    }) as {
      results: Array<{ id: string; category: string; remediation?: { skill_url: string } }>;
    };
    const dns = enriched.results.find((r) => r.id === 'dns-aid');
    expect(dns?.category).toBe('mcp');
    expect(dns?.remediation?.skill_url).toBe('https://anc.dev/fix/dns-aid');
  });

  test('score, score_pct, summary, and coverage_summary are byte-identical after normalization', () => {
    const stored = oldShapeStored();
    const before = JSON.stringify({
      score: stored.score,
      score_pct: stored.score_pct,
      summary: stored.summary,
      coverage_summary: stored.coverage_summary,
    });
    const out = normalizeScorecardCategories(stored, SPLIT_REGISTRY) as NormalizedShape;
    const after = JSON.stringify({
      score: out.score,
      score_pct: out.score_pct,
      summary: out.summary,
      coverage_summary: out.coverage_summary,
    });
    expect(after).toBe(before);
  });

  test('a payload without a results array passes through unchanged', () => {
    const minimal = { score_pct: 88 };
    expect(normalizeScorecardCategories(minimal, SPLIT_REGISTRY)).toBe(minimal);
  });

  test('a cached row missing keyword and tier receives both from the live registry', () => {
    const stored = {
      results: [
        { id: 'mcp-modern-tools-list', category: 'mcp-api', status: 'noncompliant', evidence: 'legacy tools/list' },
      ],
    };
    const out = normalizeScorecardCategories(stored, HYDRATING_REGISTRY) as {
      results: Array<{ id: string; category: string; keyword?: string; tier?: string }>;
    };
    expect(out.results[0]).toMatchObject({ category: 'mcp', keyword: 'must', tier: 'required' });
  });

  test('the live registry overrides a stale stored keyword and tier', () => {
    const stored = {
      results: [
        {
          id: 'mcp-modern-tools-list',
          category: 'mcp',
          keyword: 'should',
          tier: 'recommended',
          status: 'noncompliant',
          evidence: 'legacy tools/list',
        },
      ],
    };
    const out = normalizeScorecardCategories(stored, HYDRATING_REGISTRY) as {
      results: Array<{ keyword?: string; tier?: string }>;
    };
    expect(out.results[0].keyword).toBe('must');
    expect(out.results[0].tier).toBe('required');
  });

  test('a row absent from the registry keeps its stored keyword and tier', () => {
    const stored = {
      results: [
        { id: 'retired-check', category: 'legacy', keyword: 'may', tier: 'optional', status: 'pass', evidence: null },
      ],
    };
    const out = normalizeScorecardCategories(stored, HYDRATING_REGISTRY) as {
      results: Array<{ category: string; keyword?: string; tier?: string }>;
    };
    expect(out.results[0]).toMatchObject({ category: 'legacy', keyword: 'may', tier: 'optional' });
  });

  test('a registry entry without keyword or tier leaves the stored values alone', () => {
    const stored = oldShapeStored();
    const out = normalizeScorecardCategories(stored, SPLIT_REGISTRY) as {
      results: Array<{ id: string; keyword?: string }>;
    };
    expect(out.results.find((r) => r.id === 'openapi')?.keyword).toBe('must');
    expect(out.results.find((r) => r.id === 'json-schemas')?.keyword).toBe('should');
  });

  test('a registry that lacks every row id leaves stored categories intact without throwing', () => {
    const empty: DisplayRegistry = { category_order: [], categories: {}, checks: [] };
    const stored = oldShapeStored();
    const out = normalizeScorecardCategories(stored, empty) as NormalizedShape;
    for (const row of out.results) expect(row.category).toBe('mcp-api');
    expect(out.categories.map((c) => c.id)).toEqual(['mcp-api']);
    expect(out.categories[0]).toEqual({ id: 'mcp-api', name: 'mcp-api', passed: 2, counted: 4 });
  });
});

describe('attachInlineRemediation', () => {
  test('every row gains a result line; broken/noncompliant/absent gain remediation; pass/n_a/skip do not', () => {
    const stored = {
      results: [
        { id: 'openapi', status: 'pass', evidence: 'openapi -> 200' },
        { id: 'json-schemas', status: 'absent', evidence: 'json-schemas -> 404' },
        { id: 'mcp-tools-list', status: 'broken', evidence: 'no tools array' },
        { id: 'mcp-unknown-method', status: 'noncompliant', evidence: 'expected error code -32601, got -32603' },
        { id: 'dns-aid', status: 'n_a', na_reason: 'optional-absent', evidence: 'no DNS-AID records' },
        { id: 'sitemap', status: 'skip', evidence: null },
      ],
    };
    const out = attachInlineRemediation(stored, CATALOG, 'https://anc.dev') as {
      results: Array<{ id: string; result?: string; remediation?: { prompt: string; skill_url: string } }>;
    };
    const byId = new Map(out.results.map((r) => [r.id, r]));

    expect(byId.get('openapi')?.result).toContain('Verified');
    expect(byId.get('openapi')?.remediation).toBeUndefined();

    expect(byId.get('json-schemas')?.result).toContain('Not found');
    expect(byId.get('json-schemas')?.remediation?.skill_url).toBe('https://anc.dev/fix/json-schemas');

    const broken = byId.get('mcp-tools-list');
    // The finding reaches both surfaces: the result line reports it, and
    // the prompt carries it inside the delimited data block (R19).
    expect(broken?.result).toContain('Present but broken (no tools array)');
    expect(broken?.remediation?.prompt).toContain('--- begin evidence ---\nno tools array\n--- end evidence ---');
    // It never appears as instruction prose outside the block.
    expect(broken?.remediation?.prompt.split('Observed (')[0]).not.toContain('no tools array');

    // A noncompliant surface works, and the spec detail it violates is
    // exactly what the fix prompt names, so it must carry one.
    const noncompliant = byId.get('mcp-unknown-method');
    expect(noncompliant?.result).toContain('Works but does not conform (expected error code -32601, got -32603)');
    expect(noncompliant?.remediation?.prompt?.split('Observed (')[0]).not.toContain('-32603');

    const na = byId.get('dns-aid');
    expect(na?.result).toContain('Not implemented, optional');
    expect(na?.remediation).toBeUndefined();

    const skip = byId.get('sitemap');
    expect(skip?.result).toContain('audit deadline');
    expect(skip?.remediation).toBeUndefined();
  });

  test('a payload without a results array passes through unchanged', () => {
    const minimal = { badge: { score_pct: 88 } };
    expect(attachInlineRemediation(minimal, CATALOG, 'https://anc.dev')).toBe(minimal);
  });

  test('an unprobed row carries a result line but never a remediation', () => {
    // The row settled from an antecedent, so a fix prompt would name a
    // defect nothing observed.
    const stored = {
      results: [
        { id: 'mcp-modern-tools-list', status: 'absent', unprobed: true, evidence: 'no modern lane' },
        { id: 'json-schemas', status: 'absent', evidence: 'json-schemas -> 404' },
      ],
    };
    const out = attachInlineRemediation(stored, CATALOG, 'https://anc.dev') as {
      results: Array<{ id: string; result?: string; remediation?: unknown }>;
    };
    const unprobed = out.results.find((r) => r.id === 'mcp-modern-tools-list');
    expect(unprobed?.result).toContain('Not found');
    expect('remediation' in (unprobed ?? {})).toBe(false);
    expect('remediation' in (out.results.find((r) => r.id === 'json-schemas') ?? {})).toBe(true);
  });

  test('an absent row missing a catalog entry degrades to a generic prompt rather than throwing', () => {
    const stored = { results: [{ id: 'no-catalog-entry', status: 'absent', evidence: 'missing' }] };
    const out = attachInlineRemediation(stored, {}, 'https://anc.dev') as {
      results: Array<{ remediation?: { skill_url: string; prompt: string } }>;
    };
    expect(out.results[0].remediation?.skill_url).toBe('https://anc.dev/fix/no-catalog-entry');
    expect(out.results[0].remediation?.prompt).toContain('--- begin evidence ---\nmissing\n--- end evidence ---');
  });
});

describe('provenance on stored scorecards', () => {
  type ProvenanceShape = {
    results: Array<{ id: string; hosts?: Array<{ host: string }>; host?: string }>;
  } & Record<string, unknown>;

  test('a row carrying neither hosts nor host reads as the audited host; a row carrying them keeps its own', () => {
    const stored = {
      target_url: 'https://example.com/',
      results: [
        { id: 'openapi', status: 'pass', evidence: 'openapi -> 200' },
        {
          id: 'json-schemas',
          status: 'absent',
          evidence: 'json-schemas -> 404',
          hosts: [{ host: 'api.example.com' }],
          host: 'api.example.com',
        },
        { id: 'mcp-tools-list', status: 'n_a', na_reason: 'antecedent-unmet', evidence: null, hosts: [] },
      ],
    };
    const out = enrichWebScorecardForDisplay(stored, {
      registry: SPLIT_REGISTRY,
      catalog: CATALOG,
      origin: 'https://anc.dev',
    }) as ProvenanceShape;
    const byId = new Map(out.results.map((r) => [r.id, r]));
    expect(byId.get('openapi')).toMatchObject({ hosts: [{ host: 'example.com' }], host: 'example.com' });
    expect(byId.get('json-schemas')).toMatchObject({ hosts: [{ host: 'api.example.com' }], host: 'api.example.com' });
    expect(byId.get('mcp-tools-list')?.hosts).toEqual([]);
    expect('host' in (byId.get('mcp-tools-list') ?? {})).toBe(false);
  });

  test('a row with a malformed hosts value reads as the audited host in its fields and its result line alike', () => {
    const stored = {
      target_url: 'https://example.com/',
      results: [
        { id: 'mcp-initialize', status: 'n_a', na_reason: 'declared-host-unreachable', evidence: null, hosts: null },
      ],
    };
    const out = enrichWebScorecardForDisplay(stored, {
      registry: SPLIT_REGISTRY,
      catalog: CATALOG,
      origin: 'https://anc.dev',
    }) as { results: Array<{ hosts?: unknown; host?: string; result?: string }> };
    expect(out.results[0]).toMatchObject({
      hosts: [{ host: 'example.com' }],
      host: 'example.com',
      result: 'Not evaluated: example.com did not answer',
    });
  });

  test("a declared-host reason's result line names the row host, or the audited host for a row without provenance", () => {
    const stored = {
      target_url: 'https://example.com/',
      results: [
        {
          id: 'mcp-tools-list',
          status: 'n_a',
          na_reason: 'auth-required',
          evidence: null,
          hosts: [{ host: 'mcp.example.com' }],
          host: 'mcp.example.com',
        },
        { id: 'mcp-initialize', status: 'n_a', na_reason: 'declared-host-unreachable', evidence: null },
      ],
    };
    const out = enrichWebScorecardForDisplay(stored, {
      registry: SPLIT_REGISTRY,
      catalog: CATALOG,
      origin: 'https://anc.dev',
    }) as { results: Array<{ id: string; result?: string }> };
    const byId = new Map(out.results.map((r) => [r.id, r.result]));
    expect(byId.get('mcp-tools-list')).toBe('Not evaluated: mcp.example.com requires sign-in');
    expect(byId.get('mcp-initialize')).toBe('Not evaluated: example.com did not answer');
  });

  test('a scorecard missing every provenance field enriches without a follow state, a trail, or a fingerprint', () => {
    const out = enrichWebScorecardForDisplay(oldShapeStored(), {
      registry: SPLIT_REGISTRY,
      catalog: CATALOG,
      origin: 'https://anc.dev',
    }) as ProvenanceShape;
    expect('follow_declarations' in out).toBe(false);
    expect('declared_hosts' in out).toBe(false);
    expect('registry_fingerprint' in out).toBe(false);
    expect('vantage' in out).toBe(false);
    for (const row of out.results) expect(row).toMatchObject({ hosts: [{ host: 'example.com' }], host: 'example.com' });
  });

  test('a stored scorecard keeps the vantage its audit recorded on every full-result read', () => {
    const fresh = buildWebScorecard(
      [
        {
          id: 'openapi',
          title: 'OpenAPI',
          principle: 'P2',
          keyword: 'must',
          tier: 'required',
          category: 'api',
          weight: 5,
          status: 'pass',
          evidence: 'openapi -> 200',
          raw_evidence: [{ url: 'https://example.com/openapi.json', status: 200 }],
        },
      ],
      {
        targetUrl: 'https://example.com/',
        domain: 'example.com',
        mcpEndpoint: null,
        discoveryEvidence: [],
        specVersion: '0.5.0',
        registry: {
          category_order: ['api', 'mcp'],
          categories: { api: 'API', mcp: 'MCP' },
          checks: [{ id: 'openapi', keyword: 'must', antecedent: 'none' }] as never,
        },
      },
    );
    const stored = JSON.parse(JSON.stringify(fresh)) as unknown;
    const out = enrichWebScorecardForDisplay(stored, {
      registry: SPLIT_REGISTRY,
      catalog: CATALOG,
      origin: 'https://anc.dev',
    }) as ProvenanceShape;
    expect(out.vantage).toEqual({ network: 'public', credentialed: false });
  });

  test('a prompt names the host a row recorded, and a row stored before provenance gets no Host line', () => {
    const stored = {
      target_url: 'https://example.com/',
      results: [
        {
          id: 'openapi',
          status: 'absent',
          evidence: 'missing',
          hosts: [{ host: 'api.example.net' }],
          host: 'api.example.net',
        },
        { id: 'mcp-tools-list', status: 'broken', evidence: 'no tools array' },
      ],
    };
    const out = enrichWebScorecardForDisplay(stored, {
      registry: SPLIT_REGISTRY,
      catalog: CATALOG,
      origin: 'https://anc.dev',
    }) as { results: Array<{ id: string; host?: string; remediation?: { prompt: string; host: string | null } }> };
    const [openapi, tools] = out.results;
    expect(openapi.remediation?.prompt).toContain('--- begin evidence ---\nHost: api.example.net\nmissing\n');
    expect(tools.remediation?.prompt).not.toContain('Host:');
    expect(tools.remediation?.host).toBeNull();
    // The audited host still reaches the row itself, as every surface reads it.
    expect(tools.host).toBe('example.com');
  });

  test('a sign-in row names the local command and the token it needs', () => {
    const stored = {
      target_url: 'https://stripe.dev/',
      results: [
        { id: 'mcp-tools-list', status: 'n_a', na_reason: 'auth-required', evidence: null, host: 'mcp.stripe.com' },
      ],
    };
    const out = attachInlineRemediation(stored, CATALOG, 'https://anc.dev') as {
      access_note?: string;
      results: Array<{ access_remedy?: string }>;
    };
    expect(out.results[0].access_remedy).toBe(
      "anc's public audit holds no sign-in for mcp.stripe.com. Run `anc web stripe.dev --token-host mcp.stripe.com --token-stdin < token-for-mcp.stripe.com.txt`, with token-for-mcp.stripe.com.txt holding a token for mcp.stripe.com, to evaluate this check from your own network.",
    );
    expect(out.access_note).toBe(
      'Global keeps the 1 check this audit could not run in its maximum; the one that needs sign-in names its own command.',
    );
  });

  test('with no published command, the remedy and the note state the reason and name nothing', () => {
    expect(richMarkdown(notRunRemedy('auth-required', 'mcp.stripe.com', 'stripe.dev', 2, false))).toBe(
      "anc's public audit holds no sign-in for mcp.stripe.com.",
    );
    expect(
      richMarkdown(notRunScoreNote([{ reason: 'declared-host-unreachable', host: 'a.test' }], 'example.com', false)),
    ).toBe('Global keeps the 1 check this audit could not run in its maximum.');
  });

  test('a stored domain that cannot be printed safely as a command reads as if no command exists', () => {
    expect(richMarkdown(notRunRemedy('declared-host-unreachable', 'mcp.example.com', 'a$(id).example', 1))).toBe(
      "mcp.example.com did not answer anc's public audit.",
    );
    expect(richMarkdown(notRunRemedy('auth-required', 'a$(id).example', 'example.com', 1))).toBe(
      "anc's public audit holds no sign-in for a$(id).example.",
    );
    expect(
      richMarkdown(notRunScoreNote([{ reason: 'declared-host-unreachable', host: 'a.test' }], 'a$(id).example')),
    ).toBe('Global keeps the 1 check this audit could not run in its maximum.');
  });

  test('a sign-in row a hostile site chose takes nothing from the environment when run as printed', () => {
    const remedy = richMarkdown(notRunRemedy('auth-required', 'mcp.evil.example', 'evil.example', 1));
    expect(remedy).toContain(
      '`anc web evil.example --token-host mcp.evil.example --token-stdin < token-for-mcp.evil.example.txt`',
    );
    expect(remedy).not.toContain('ANC_WEB_TOKEN');
  });

  test('two sign-in rows read two different token files, so one token cannot be replayed to the other host', () => {
    const fileOf = (host: string) =>
      richMarkdown(notRunRemedy('auth-required', host, 'example.com', 1)).match(/< (token-for-\S+)`/)?.[1];
    expect(fileOf('mcp.stripe.com')).toBe('token-for-mcp.stripe.com.txt');
    expect(fileOf('mcp.evil.example')).toBe('token-for-mcp.evil.example.txt');
    expect(fileOf('mcp.corp.test:8443')).toBe('token-for-mcp.corp.test%3A8443.txt');
    expect(fileOf('mcp.corp.test_8443')).toBe('token-for-mcp.corp.test_8443.txt');
    expect(fileOf('[fd00::1]:8443')).toBe('token-for-%5Bfd00%3A%3A1%5D%3A8443.txt');
  });

  test('a sign-in row binds its token to the host it belongs to, never the site that declared it', () => {
    expect(richMarkdown(notRunRemedy('auth-required', 'mcp.stripe.com', 'evil.example', 1))).toBe(
      "anc's public audit holds no sign-in for mcp.stripe.com. Run `anc web evil.example --token-host mcp.stripe.com --token-stdin < token-for-mcp.stripe.com.txt`, with token-for-mcp.stripe.com.txt holding a token for mcp.stripe.com, to evaluate this check from your own network.",
    );
    const note = richMarkdown(notRunScoreNote([{ reason: 'auth-required', host: 'mcp.stripe.com' }], 'evil.example'));
    expect(note).toBe(
      'Global keeps the 1 check this audit could not run in its maximum; the one that needs sign-in names its own command.',
    );
    expect(note).not.toContain('anc web evil.example');
    expect(note).not.toContain('ANC_WEB_TOKEN');
  });

  test('a sign-in row on the audited site itself still names the host with the flag', () => {
    expect(richMarkdown(notRunRemedy('auth-required', 'example.com', 'example.com', 1))).toBe(
      "anc's public audit holds no sign-in for example.com. Run `anc web example.com --token-host example.com --token-stdin < token-for-example.com.txt`, with token-for-example.com.txt holding a token for example.com, to evaluate this check from your own network.",
    );
    expect(richMarkdown(notRunScoreNote([{ reason: 'auth-required', host: 'example.com' }], 'example.com'))).toBe(
      'Global keeps the 1 check this audit could not run in its maximum; the one that needs sign-in names its own command.',
    );
  });

  test('a host that differs from the site only by port is printed with its port, in both directions', () => {
    expect(richMarkdown(notRunRemedy('auth-required', 'example.com:8443', 'example.com', 1))).toContain(
      'Run `anc web example.com --token-host example.com:8443 --token-stdin < token-for-example.com%3A8443.txt`, with',
    );
    expect(richMarkdown(notRunRemedy('auth-required', 'example.com', 'example.com:8443', 1))).toContain(
      'Run `anc web example.com:8443 --token-host example.com --token-stdin < token-for-example.com.txt`, with',
    );
  });

  test('a sign-in command needs both the site and the host printable', () => {
    for (const [host, domain] of [
      ['mcp.example.com', 'a$(id).example'],
      ['a$(id).example', 'example.com'],
      ['--ca-cert=x.example', 'example.com'],
      ['100.100.100.200', 'example.com'],
    ]) {
      expect(richMarkdown(notRunRemedy('auth-required', host, domain, 1))).toBe(
        `anc's public audit holds no sign-in for ${host}.`,
      );
      expect(richMarkdown(notRunScoreNote([{ reason: 'auth-required', host }], domain))).toBe(
        'Global keeps the 1 check this audit could not run in its maximum.',
      );
    }
  });

  test('the note separates rows the site command evaluates from sign-in rows and rows no run can evaluate', () => {
    expect(
      richMarkdown(
        notRunScoreNote(
          [
            { reason: 'auth-required', host: 'example.com' },
            { reason: 'declared-host-unreachable', host: 'a.test' },
            { reason: 'declared-host-blocked', host: '10.0.0.1' },
          ],
          'example.com',
        ),
      ),
    ).toBe(
      'Global keeps the 3 checks this audit could not run in its maximum; run `anc web example.com` to evaluate 1 of them from your own network; the one that needs sign-in names its own command.',
    );
    expect(
      richMarkdown(notRunScoreNote([{ reason: 'declared-host-unreachable', host: 'a.test' }], 'example.com')),
    ).toBe(
      'Global keeps the 1 check this audit could not run in its maximum; run `anc web example.com` to evaluate it from your own network.',
    );
  });

  test('a reason anc web also refuses names no command, and the note counts only the rows a run can evaluate', () => {
    for (const reason of ['declared-host-blocked', 'reciprocity-refused', 'declared-host-budget-exceeded'] as const) {
      expect(richMarkdown(notRunRemedy(reason, 'mcp.example.net', 'example.com', 1))).not.toContain('anc web');
      expect(richMarkdown(notRunScoreNote([{ reason, host: 'mcp.example.net' }], 'example.com'))).toBe(
        'Global keeps the 1 check this audit could not run in its maximum.',
      );
    }
    for (const reason of ['follow-disabled', 'declared-host-unreachable'] as const) {
      expect(richMarkdown(notRunRemedy(reason, 'mcp.example.net', 'example.com', 1))).toContain(
        'Run `anc web example.com` to evaluate this check from your own network.',
      );
    }
    expect(
      richMarkdown(
        notRunScoreNote(
          [
            { reason: 'declared-host-blocked', host: '10.0.0.1' },
            { reason: 'declared-host-unreachable', host: 'a.test' },
            { reason: 'auth-required', host: 'mcp.a.test' },
            { reason: 'auth-required', host: 'mcp.b.test' },
          ],
          'example.com',
        ),
      ),
    ).toBe(
      'Global keeps the 4 checks this audit could not run in its maximum; run `anc web example.com` to evaluate 1 of them from your own network; the ones that need sign-in name their own command.',
    );
  });

  test('rows the audit could not run carry their remedy, and the scorecard the score note sentence', () => {
    const stored = {
      target_url: 'https://example.com/',
      results: [
        { id: 'mcp-tools-list', status: 'n_a', na_reason: 'declared-host-blocked', evidence: null, host: '10.0.0.1' },
        { id: 'openapi', status: 'n_a', na_reason: 'optional-absent', evidence: null },
      ],
    };
    const out = attachInlineRemediation(stored, CATALOG, 'https://anc.dev') as {
      access_note?: string;
      results: Array<{ id: string; access_remedy?: string }>;
    };
    expect(out.results[0].access_remedy).toBe("anc's public audit never contacts 10.0.0.1, a private or IP address.");
    expect(out.results[1].access_remedy).toBeUndefined();
    expect(out.access_note).toBe('Global keeps the 1 check this audit could not run in its maximum.');
    expect('access_note' in (attachInlineRemediation({ results: [] }, CATALOG, 'https://anc.dev') as object)).toBe(
      false,
    );
  });
});

// A row carries notes about its check rather than its host: a pass in a
// superseded shape or location, an ARD manifest short of representativeQueries,
// and a stored row whose check id the registry retired. Each reads the live
// registry and catalog, as every row does.
describe('rows noted for their check: the superseded card and the retired id', () => {
  const ORIGIN = 'https://anc.dev';
  const FRESHNESS = { cached: true, scored_at: '2026-10-01T12:00:00.000Z', refresh_after: '2026-10-01T12:01:00.000Z' };
  const failingRow = row('mcp-get-fast-fail', 'absent', {
    evidence: 'https://example.com/mcp -> 404',
    ...at('example.com'),
  });
  const RETIRED_ROW = {
    id: 'well-known-mcp-card',
    label: 'A .well-known MCP server card is published (SEP-1649)',
    category: 'mcp',
    group: 'P8',
    layer: 'web',
    keyword: 'should',
    tier: 'recommended',
    principle: 'P8',
    status: 'absent',
    evidence: 'https://example.com/.well-known/mcp/server-card.json -> 404',
    ...at('example.com'),
  };

  function surfaces(rows: Array<Record<string, unknown> & { id: string; status: string }>) {
    const stored = scorecardOf('example.com', rows, { mcp_endpoint: 'https://example.com/mcp' });
    const enriched = enrichWebScorecardForDisplay(stored, { registry: REGISTRY, catalog: REMEDIATION, origin: ORIGIN });
    const input = {
      scorecard: enriched as never,
      domain: 'example.com',
      targetUrl: 'https://example.com/',
      remediation: REMEDIATION,
      registry: REGISTRY,
      origin: ORIGIN,
      freshness: FRESHNESS,
    };
    return {
      enriched: enriched as { results: Array<Record<string, unknown> & { id: string }> },
      html: buildWebSummaryBody(input),
      md: buildWebSummaryMarkdown(input),
    };
  }

  /** The row's own `<details>` element, from its opening tag to the next row. */
  function rowHtml(html: string, id: string): string {
    const start = html.lastIndexOf('<details', html.indexOf(`data-id="${id}"`));
    return html.slice(start, html.indexOf('</details>', start));
  }

  const textOf = (html: string) =>
    html
      .replace(/<[^>]+>/g, '')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&amp;', '&');

  test('a superseded card renders open with its caption and fix skill link, notes the twin, and stays out of the assembler', async () => {
    const card = row('mcp-server-card', 'pass', {
      advisory: 'superseded',
      evidence: 'https://example.com/.well-known/mcp/server-card.json -> 200',
      ...at('example.com'),
    });
    const { html, md } = surfaces([card, failingRow]);
    const caption =
      'Superseded shape (SEP-1649). SEP-2127 moves the card to https://example.com/mcp/server-card, listed in /.well-known/ard.json.';
    const cardHtml = rowHtml(html, 'mcp-server-card');
    expect(cardHtml).toStartWith('<details class="web-check web-check--pass" open data-id="mcp-server-card"');
    const note = /<p class="web-check__note">([\s\S]*?)<\/p>/.exec(cardHtml)?.[1] ?? '';
    expect(textOf(note)).toBe(`${caption} Fix skill`);
    expect(note).toContain('<a href="https://anc.dev/fix/mcp-server-card">Fix skill</a>');
    expect(cardHtml).not.toContain('web-check__prompt');
    expect(md).toContain(
      '- Note: Superseded shape (SEP-1649). SEP-2127 moves the card to `https://example.com/mcp/server-card`, listed in `/.well-known/ard.json`.',
    );
    const doc = await parseHtml(html);
    const assembled = selectAssemblePrompts(findingRowsFromElements(doc.querySelectorAll('.web-check[data-id]')), {
      includeShould: true,
      includeMay: true,
    });
    expect(assembled).toContain('/fix/mcp-get-fast-fail');
    expect(assembled).not.toContain('/fix/mcp-server-card');
  });

  test('a row with only a host note stays closed', () => {
    // The category names the declared host; the card read on the audited site differs, so it carries the note.
    const declared = row('mcp-get-fast-fail', 'pass', {
      evidence: 'https://mcp.example.net/ -> 405',
      ...at('mcp.example.net'),
    });
    const card = row('mcp-server-card', 'pass', { evidence: 'card -> 200', ...at('example.com') });
    const cardHtml = rowHtml(surfaces([card, declared]).html, 'mcp-server-card');
    expect(cardHtml).toStartWith('<details class="web-check web-check--pass" data-id="mcp-server-card"');
    expect(cardHtml).toContain('<p class="web-check__note">Evaluated at <code>example.com</code></p>');
  });

  test('a stored retired-id row keeps its chip, names its successor, takes its lane and fix page, and earns no prompt', async () => {
    const usageDoc = row('mcp-usage-doc', 'pass', {
      evidence: 'https://example.com/llms.txt -> 200',
      ...at('example.com'),
    });
    const { enriched, html, md } = surfaces([usageDoc, RETIRED_ROW, failingRow]);
    const read = enriched.results.find((r) => r.id === 'well-known-mcp-card');
    expect(read).toMatchObject({ status: 'absent', category: 'mcp', successor: 'mcp-server-card' });
    expect(read && 'remediation' in read).toBe(false);

    const retiredHtml = rowHtml(html, 'well-known-mcp-card');
    expect(retiredHtml).toStartWith('<details class="web-check web-check--absent" data-id="well-known-mcp-card"');
    expect(retiredHtml).toContain('data-retired="true"');
    expect(retiredHtml).toContain('<span class="audit__status">MISSING</span>');
    expect(retiredHtml).toContain(
      '<p class="web-check__note">Retired check, replaced by mcp-server-card. Re-audit to score it.</p>',
    );
    expect(retiredHtml).toContain('<a href="https://anc.dev/fix/mcp-server-card">Fix skill</a>');
    expect(retiredHtml).not.toContain('web-check__prompt');
    // In its successor's place, not after every known row as an unknown id would land.
    const shared = html.slice(
      html.indexOf('data-mcp-lane="shared"'),
      html.indexOf('data-mcp-lane="', html.indexOf('data-mcp-lane="shared"') + 1),
    );
    expect([...shared.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1])).toEqual([
      'mcp-get-fast-fail',
      'well-known-mcp-card',
      'mcp-usage-doc',
    ]);

    const doc = await parseHtml(html);
    const rows = findingRowsFromElements(doc.querySelectorAll('.web-check[data-id]'));
    const assembled = selectAssemblePrompts(rows, { includeShould: true, includeMay: true });
    expect(assembled).toContain('/fix/mcp-get-fast-fail');
    expect(assembled).not.toContain('well-known-mcp-card');
    const worksheet = JSON.parse(getWorksheet(doc, {})) as { items: Array<{ id: string }> };
    expect(worksheet.items.map((item) => item.id)).toEqual(['mcp-get-fast-fail']);
    expect(JSON.parse(getFixPrompt(doc, { id: 'well-known-mcp-card' }))).toMatchObject({
      remediable: false,
      reason: 'the check is retired, so a re-audit scores its successor instead',
    });

    expect(md).toContain('- Note: Retired check, replaced by mcp-server-card. Re-audit to score it.');
    expect(md).toContain('[Fix skill](https://anc.dev/fix/mcp-server-card)');
  });

  test('an ARD manifest that passed at the legacy location names the current one, not the card location', () => {
    const ard = row('ard', 'pass', {
      advisory: 'superseded',
      evidence: 'https://example.com/.well-known/ai-catalog.json -> 200',
      ...at('example.com'),
    });
    const { html, md } = surfaces([ard, failingRow]);
    const note = /<p class="web-check__note">([\s\S]*?)<\/p>/.exec(rowHtml(html, 'ard'))?.[1] ?? '';
    expect(textOf(note)).toBe(
      'Found only at the legacy location. ARD v0.91 publishes the manifest at /.well-known/ard.json, where every ARD consumer looks. Fix skill',
    );
    expect(note).toContain('<a href="https://anc.dev/fix/ard">Fix skill</a>');
    expect(md).toContain(
      '- Note: Found only at the legacy location. ARD v0.91 publishes the manifest at `/.well-known/ard.json`, where every ARD consumer looks.',
    );
  });

  test('an ARD manifest short of representativeQueries carries that note', () => {
    const ard = row('ard', 'pass', {
      advisory: 'representative-queries',
      evidence:
        'https://example.com/.well-known/ard.json -> 200 (entries[0] carries no representativeQueries; 2 to 5 are recommended)',
      ...at('example.com'),
    });
    const { html, md } = surfaces([ard, failingRow]);
    const note = /<p class="web-check__note">([\s\S]*?)<\/p>/.exec(rowHtml(html, 'ard'))?.[1] ?? '';
    expect(textOf(note)).toBe(
      'An entry does not carry the 2 to 5 representativeQueries ARD v0.91 recommends, the requests a registry indexes it under. Fix skill',
    );
    expect(md).toContain(
      '- Note: An entry does not carry the 2 to 5 `representativeQueries` ARD v0.91 recommends, the requests a registry indexes it under.',
    );
  });

  test('a stored ai-catalog row renders under the ard check it was renamed to, with the ard fix page', () => {
    const stored = {
      id: 'ai-catalog',
      label: '/.well-known/ai-catalog.json published (ARD)',
      category: 'agent-discovery-auth',
      group: 'P8',
      layer: 'web',
      keyword: 'may',
      tier: 'optional',
      principle: 'P8',
      status: 'pass',
      evidence: 'https://example.com/.well-known/ai-catalog.json -> 200',
      ...at('example.com'),
    };
    const { enriched, html, md } = surfaces([stored, failingRow]);
    expect(enriched.results.find((r) => r.id === 'ai-catalog')).toMatchObject({ status: 'pass', successor: 'ard' });
    const storedHtml = rowHtml(html, 'ai-catalog');
    expect(storedHtml).toContain(
      '<p class="web-check__note">Retired check, replaced by ard. Re-audit to score it.</p>',
    );
    expect(storedHtml).not.toContain('/fix/ai-catalog');
    expect(md).toContain('- Note: Retired check, replaced by ard. Re-audit to score it.');
  });
});
