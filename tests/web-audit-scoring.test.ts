// Web-audit registry shape + scoring tests (plan U1 + U5).
//
// The registry half validates the vendored YAML through the same
// normalize function the build uses, so a bad edit to
// src/data/web-audit/registry.yaml fails here AND at build time.

import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { KEYWORD_BY_TIER, normalizeWebAuditRegistry } from '../src/build/13-web-audit-registry.mjs';
import { AI_USER_FETCHER_PROBE_UA, CLI_PROBE_UA } from '../src/shared/user-agents';
import { type McpOp, mcpOpLane } from '../src/worker/audit-web/handlers/mcp';
import type { WebAuditRegistry } from '../src/worker/audit-web/registry';
import { universeMaxOf } from '../src/worker/audit-web/score';
import { buildWebScorecard, type EngineResult } from '../src/worker/audit-web/scorecard';

const REPO_ROOT = new URL('..', import.meta.url).pathname;
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml');

interface NormalizedWebAuditCheck {
  id: string;
  category: string;
  tier: string;
  keyword: string;
  principle: string;
  site_types: string[];
  antecedent: string;
  eval?: string;
  weight: number;
  title: string;
  hint: string;
  handler: string;
  lane?: string;
  with: object;
}

interface NormalizedWebAuditRegistry {
  version: number;
  mcp_discovery: {
    ard: string;
    ard_legacy: string;
    card_suffix: string;
    well_known: string[];
    common_paths: string[];
    protocol_version: string;
  };
  category_order: string[];
  categories: Record<string, string>;
  mcp_lanes: Record<string, { label: string; note: string }>;
  alternatives: Array<{ group: string; variants: Record<string, { antecedents: string[]; presented_by: string[] }> }>;
  checks: NormalizedWebAuditCheck[];
}

async function loadNormalized(): Promise<NormalizedWebAuditRegistry> {
  const raw = await readFile(REGISTRY_PATH, 'utf8');
  return normalizeWebAuditRegistry(yaml.load(raw) as object) as NormalizedWebAuditRegistry;
}

describe('web-audit registry shape', () => {
  test('normalizes to exactly 68 checks', async () => {
    const registry = await loadNormalized();
    expect(registry.checks.length).toBe(68);
  });

  test('every check carries id/category/tier/principle/keyword/site_types/antecedent/handler/weight/title/hint', async () => {
    const registry = await loadNormalized();
    for (const check of registry.checks) {
      expect(check.id).toMatch(/^[a-z0-9][a-z0-9-]*$/);
      expect(Object.keys(registry.categories)).toContain(check.category);
      expect(['required', 'recommended', 'optional']).toContain(check.tier);
      expect(check.principle).toMatch(/^P[1-8]$/);
      expect(['must', 'should', 'may']).toContain(check.keyword);
      expect([
        'http',
        'cors-preflight',
        'mcp',
        'dns-doh',
        'auth-md',
        'webmcp',
        'scoped-llms',
        'markdown-frontmatter',
        'content-without-js',
        'llms-txt-quality',
        'api-hygiene',
        'protected-resource',
        'server-card',
        'ard-manifest',
      ]).toContain(check.handler);
      expect(Array.isArray(check.site_types) && check.site_types.length > 0).toBe(true);
      for (const st of check.site_types) expect(['content', 'api', 'mcp', 'all']).toContain(st);
      expect(typeof check.antecedent).toBe('string');
      expect(Number.isInteger(check.weight) && check.weight > 0).toBe(true);
      expect(check.title.length).toBeGreaterThan(0);
      expect(check.hint.length).toBeGreaterThan(0);
      expect(typeof check.with).toBe('object');
    }
  });

  test('the six visible categories are ordered by category_order and each check names one', async () => {
    const registry = await loadNormalized();
    expect(registry.category_order).toEqual([
      'discoverability',
      'content-for-agents',
      'bot-crawl-policy',
      'api',
      'mcp',
      'agent-discovery-auth',
    ]);
    expect(Object.keys(registry.categories).sort()).toEqual([...registry.category_order].sort());
    for (const check of registry.checks) {
      expect(registry.category_order).toContain(check.category);
    }
  });

  test('auth-md and webmcp are registered with the settled applicability', async () => {
    const registry = await loadNormalized();
    const authMd = registry.checks.find((c) => c.id === 'auth-md');
    expect(authMd).toMatchObject({
      category: 'agent-discovery-auth',
      keyword: 'may',
      antecedent: 'auth-present',
      site_types: ['api', 'mcp'],
      handler: 'auth-md',
    });
    const webmcp = registry.checks.find((c) => c.id === 'webmcp');
    expect(webmcp).toMatchObject({
      category: 'mcp',
      keyword: 'may',
      antecedent: 'html-root',
      site_types: ['all'],
      handler: 'webmcp',
    });
  });

  // Publishing the card and retiring its legacy aliases are separate rows:
  // the card requirement scores the card discovery kept, and alias hygiene
  // is its own MAY row, so a correct card is never downgraded by a legacy path.
  test('the card requirement and its legacy-alias row are separate checks', async () => {
    const registry = await loadNormalized();
    const card = registry.checks.find((c) => c.id === 'mcp-server-card');
    expect(card?.eval).toBe('retained-document');
    expect(card?.handler).toBe('server-card');
    expect(card?.antecedent).toBe('mcp-present');
    expect(card?.keyword).toBe('should');
    expect(card?.weight).toBe(3);

    const aliases = registry.checks.find((c) => c.id === 'mcp-card-legacy-aliases');
    expect(aliases?.eval).toBe('legacy-alias-redirects');
    expect(aliases?.antecedent).toBe('mcp-present');
    expect(aliases?.keyword).toBe('may');
    expect(aliases?.weight).toBe(1);
  });

  test('the api-catalog check scores the API catalog discovery keeps', async () => {
    const registry = await loadNormalized();
    const apiCatalog = registry.checks.find((c) => c.id === 'api-catalog');
    expect(apiCatalog?.eval).toBe('retained-document');
    expect(apiCatalog?.with).toEqual({ retained: 'api-catalog', expect: { status: [200], body_regex: 'linkset' } });
  });

  test('keyword is derived mechanically from tier for every check', async () => {
    const registry = await loadNormalized();
    for (const check of registry.checks) {
      expect(check.keyword).toBe(KEYWORD_BY_TIER[check.tier as keyof typeof KEYWORD_BY_TIER]);
    }
  });

  test('tier counts are exactly required 4 / recommended 37 / optional 27', async () => {
    const registry = await loadNormalized();
    const counts: Record<string, number> = {};
    for (const check of registry.checks) counts[check.tier] = (counts[check.tier] ?? 0) + 1;
    expect(counts).toEqual({ required: 4, recommended: 37, optional: 27 });
  });

  test('derived keyword counts match must 4 / should 37 / may 27', async () => {
    const registry = await loadNormalized();
    const counts: Record<string, number> = {};
    for (const check of registry.checks) counts[check.keyword] = (counts[check.keyword] ?? 0) + 1;
    expect(counts).toEqual({ must: 4, should: 37, may: 27 });
  });

  test('principle distribution matches the plan mapping (P5 has zero web checks)', async () => {
    const registry = await loadNormalized();
    const counts: Record<string, number> = {};
    for (const check of registry.checks) counts[check.principle] = (counts[check.principle] ?? 0) + 1;
    expect(counts).toEqual({ P1: 7, P2: 24, P3: 4, P4: 14, P6: 4, P7: 5, P8: 10 });
    expect(counts.P5).toBeUndefined();
  });

  test('the recovery checks, llms.txt quality trio, API hygiene, MCP resources, and ARD ids are registered', async () => {
    const registry = await loadNormalized();
    const ids = new Set(registry.checks.map((c) => c.id));
    for (const id of [
      'json-errors',
      'rate-limit-headers',
      'mcp-resources-list',
      'ard',
      'llms-txt-format',
      'llms-txt-links',
      'llms-txt-when-to-use',
      'agent-friendly-404',
      'content-without-js',
      'agent-ua-reachable',
    ]) {
      expect(ids.has(id)).toBe(true);
    }
  });

  test('the modern-era pair is registered with the settled applicability', async () => {
    const registry = await loadNormalized();
    const modernTools = registry.checks.find((c) => c.id === 'mcp-modern-tools-list');
    expect(modernTools).toMatchObject({
      category: 'mcp',
      tier: 'required',
      keyword: 'must',
      antecedent: 'mcp-session',
      site_types: ['mcp'],
      handler: 'mcp',
      with: { op: 'modern-tools-list' },
    });
    const discover = registry.checks.find((c) => c.id === 'mcp-server-discover');
    expect(discover).toMatchObject({
      category: 'mcp',
      tier: 'recommended',
      keyword: 'should',
      antecedent: 'mcp-session',
      site_types: ['mcp'],
      handler: 'mcp',
      with: { op: 'server-discover' },
    });
  });

  test('the error-code conformance family is registered with the settled applicability', async () => {
    const registry = await loadNormalized();
    const family = [
      'mcp-malformed-body',
      'mcp-batch-reject',
      'mcp-unknown-tool',
      'mcp-modern-unknown-method',
      'mcp-modern-clientcaps',
      'mcp-modern-header-mismatch',
      'mcp-modern-version-reject',
      'mcp-modern-resources-miss',
    ];
    for (const id of family) {
      const entry = registry.checks.find((c) => c.id === id);
      expect(entry).toMatchObject({
        category: 'mcp',
        tier: 'recommended',
        keyword: 'should',
        principle: 'P4',
        site_types: ['mcp'],
        antecedent:
          id === 'mcp-modern-resources-miss'
            ? 'mcp-resources'
            : id === 'mcp-unknown-tool'
              ? 'mcp-session'
              : 'mcp-present',
        handler: 'mcp',
        with: { op: id.replace(/^mcp-/, '') },
      });
    }
    const legacyErrorOp = registry.checks.find((c) => c.id === 'mcp-unknown-method');
    expect(legacyErrorOp?.with).toEqual({ op: 'error', method: 'nonexistent/method', expect_code: -32601 });
  });

  test('mcp_discovery carries the ARD and SEP-2127 locations, well_known, common_paths, and the pinned protocol version', async () => {
    const registry = await loadNormalized();
    expect(registry.mcp_discovery.ard).toBe('/.well-known/ard.json');
    expect(registry.mcp_discovery.ard_legacy).toBe('/.well-known/ai-catalog.json');
    expect(registry.mcp_discovery.card_suffix).toBe('/server-card');
    expect(registry.mcp_discovery.well_known.length).toBeGreaterThan(0);
    expect(registry.mcp_discovery.common_paths.length).toBeGreaterThan(0);
    expect(registry.mcp_discovery.protocol_version).toBe('2025-06-18');
  });

  const abortBase = {
    version: 1,
    mcp_discovery: {
      ard: '/.well-known/ard.json',
      ard_legacy: '/.well-known/ai-catalog.json',
      card_suffix: '/server-card',
      well_known: ['/x'],
      common_paths: ['/mcp'],
      protocol_version: '2025-06-18',
    },
    category_order: ['c'],
    categories: { c: 'c' },
  };
  const abortCheck = {
    id: 'x',
    category: 'c',
    tier: 'optional',
    principle: 'P2',
    site_types: ['all'],
    antecedent: 'none',
    weight: 1,
    title: 't',
    breadcrumb: 'X',
    hint: 'h',
    handler: 'http',
    with: {},
  };

  test('an mcp_discovery block without ard, ard_legacy, or card_suffix aborts normalization', () => {
    const { ard: _ard, ...noArd } = abortBase.mcp_discovery;
    expect(() => normalizeWebAuditRegistry({ ...abortBase, mcp_discovery: noArd, checks: [abortCheck] })).toThrow(
      /mcp_discovery\.ard /,
    );
    const { ard_legacy: _ardLegacy, ...noLegacy } = abortBase.mcp_discovery;
    expect(() => normalizeWebAuditRegistry({ ...abortBase, mcp_discovery: noLegacy, checks: [abortCheck] })).toThrow(
      /ard_legacy/,
    );
    const { card_suffix: _cardSuffix, ...noSuffix } = abortBase.mcp_discovery;
    expect(() => normalizeWebAuditRegistry({ ...abortBase, mcp_discovery: noSuffix, checks: [abortCheck] })).toThrow(
      /card_suffix/,
    );
    const relativeSuffix = { ...abortBase.mcp_discovery, card_suffix: 'server-card' };
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, mcp_discovery: relativeSuffix, checks: [abortCheck] }),
    ).toThrow(/card_suffix/);
  });

  test('a check missing principle aborts normalization with a named error', () => {
    const { principle: _principle, ...check } = abortCheck;
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...check, tier: 'required' }] })).toThrow(
      /needs a principle/,
    );
  });

  test('a hand-authored keyword aborts normalization (no keyword drift)', () => {
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...abortCheck, keyword: 'must' }] })).toThrow(
      /keyword/,
    );
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...abortCheck, keyword: 'may' }] })).toThrow(
      /hand-authors a keyword/,
    );
  });

  test('an unknown antecedent token aborts normalization', () => {
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...abortCheck, antecedent: 'not-a-token' }] }),
    ).toThrow(/unknown antecedent/);
  });

  test('an unknown eval rule aborts normalization', () => {
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...abortCheck, eval: 'not-a-rule' }] })).toThrow(
      /unknown eval rule/,
    );
  });

  test('a retained-document check must name a document discovery keeps', () => {
    const retained = { ...abortCheck, eval: 'retained-document', with: { expect: { status: [200] } } };
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [retained] })).toThrow(/with\.retained/);
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...retained, with: { retained: 'openapi' } }] }),
    ).toThrow(/with\.retained/);
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...retained, with: { retained: 'api-catalog' } }] }),
    ).not.toThrow();
  });

  test('a missing or invalid site_types aborts normalization', () => {
    const { site_types: _siteTypes, ...noSiteTypes } = abortCheck;
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [noSiteTypes] })).toThrow(/site_types/);
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...abortCheck, site_types: ['commerce'] }] }),
    ).toThrow(/site_types entry/);
  });

  test('a cors-preflight check without a valid with.surface aborts normalization', () => {
    const corsCheck = { ...abortCheck, handler: 'cors-preflight', with: { path: '{mcp_endpoint}' } };
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [corsCheck] })).toThrow(/with\.surface/);
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...corsCheck, with: { surface: 'preflght' } }] }),
    ).toThrow(/with\.surface/);
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...corsCheck, with: { surface: 'actual' } }] }),
    ).not.toThrow();
  });

  test('the retired applies_to field aborts normalization', () => {
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [{ ...abortCheck, applies_to: 'any' }] })).toThrow(
      /retired applies_to/,
    );
  });

  test('a category_order that does not match the categories keys aborts normalization', () => {
    expect(() =>
      normalizeWebAuditRegistry({ ...abortBase, category_order: ['c', 'extra'], checks: [abortCheck] }),
    ).toThrow(/category_order/);
  });

  // Authored, not derived: a slug carries no casing a rule could recover, so a
  // check that omits its crumb stops the build rather than shipping the slug.
  test('a check without a breadcrumb aborts normalization', () => {
    const { breadcrumb: _omitted, ...noCrumb } = abortCheck;
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [noCrumb] })).toThrow(/missing breadcrumb/);
  });

  test('a breadcrumb too long for a trail aborts normalization', () => {
    const longCrumb = { ...abortCheck, breadcrumb: 'x'.repeat(41) };
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [longCrumb] })).toThrow(/over the 40/);
  });

  const laneBase = {
    ...abortBase,
    category_order: ['mcp'],
    categories: { mcp: 'MCP' },
    mcp_lanes: { shared: { label: 'Every MCP server', note: 'n' } },
  };
  const mcpCheck = { ...abortCheck, category: 'mcp', lane: 'shared' };

  test('an MCP check without a lane aborts normalization', () => {
    const { lane: _omitted, ...noLane } = mcpCheck;
    expect(() => normalizeWebAuditRegistry({ ...laneBase, checks: [noLane] })).toThrow(/needs a lane/);
  });

  test('an MCP check naming a lane the lane map lacks aborts normalization', () => {
    expect(() => normalizeWebAuditRegistry({ ...laneBase, checks: [{ ...mcpCheck, lane: 'sideways' }] })).toThrow(
      /needs a lane/,
    );
  });

  test('a lane map entry without a label or note aborts normalization', () => {
    expect(() =>
      normalizeWebAuditRegistry({ ...laneBase, mcp_lanes: { shared: { label: 'x' } }, checks: [mcpCheck] }),
    ).toThrow(/mcp_lanes/);
  });

  test('a retired id names a live successor and is not itself live', () => {
    const retiring = (retired: unknown) => normalizeWebAuditRegistry({ ...abortBase, retired, checks: [abortCheck] });
    expect(retiring({ 'old-x': { successor: 'x', reason: 'renamed' } }).retired).toEqual({
      'old-x': { successor: 'x', reason: 'renamed' },
    });
    expect(() => retiring({ x: { successor: 'x', reason: 'r' } })).toThrow(/retired id "x" is still a registry check/);
    expect(() => retiring({ 'old-x': { successor: 'gone', reason: 'r' } })).toThrow(/successor "gone"/);
    expect(() => retiring({ 'old-x': { successor: 'x' } })).toThrow(/needs a reason/);
    expect(() => retiring({ 'old-x': { successor: 'x', reason: 'r', lane: 'shared' } })).toThrow(/unknown field/);
  });

  test('duplicate check ids abort normalization', () => {
    expect(() => normalizeWebAuditRegistry({ ...abortBase, checks: [abortCheck, { ...abortCheck }] })).toThrow(
      /duplicate check id/,
    );
  });

  // The global universe counts a group by the checks its variants'
  // antecedents gate and presents each variant from the rows its presence
  // tokens gate: a token claimed twice would count its checks twice or
  // present two designs from one row, and a variant whose presence tokens
  // gate no check could never be presented.
  describe('alternatives', () => {
    const gated = (id: string, antecedent: string) => ({ ...abortCheck, id, antecedent });
    const groupedChecks = [
      gated('session-a', 'mcp-session'),
      gated('resources-a', 'mcp-resources'),
      gated('protected-a', 'mcp-auth-required'),
    ];
    const access = {
      group: 'mcp-access',
      variants: { open: { presented_by: ['mcp-session'] }, protected: { antecedents: ['mcp-auth-required'] } },
    };
    const withAlternatives = (alternatives: unknown) =>
      normalizeWebAuditRegistry({ ...abortBase, alternatives, checks: groupedChecks });
    const accessWith = (variants: Record<string, unknown>) => [{ group: 'mcp-access', variants }];

    test('a variant with no checks of its own is presented by its tokens, and one with checks by its antecedents unless it names others', () => {
      expect(withAlternatives([access]).alternatives).toEqual([
        {
          group: 'mcp-access',
          variants: {
            open: { antecedents: [], presented_by: ['mcp-session'] },
            protected: { antecedents: ['mcp-auth-required'], presented_by: ['mcp-auth-required'] },
          },
        },
      ]);
      expect(
        withAlternatives(
          accessWith({
            open: { antecedents: ['mcp-session'], presented_by: ['mcp-resources'] },
            protected: { antecedents: ['mcp-auth-required'] },
          }),
        ).alternatives[0].variants.open,
      ).toEqual({ antecedents: ['mcp-session'], presented_by: ['mcp-resources'] });
      expect(normalizeWebAuditRegistry({ ...abortBase, checks: groupedChecks }).alternatives).toEqual([]);
    });

    const malformed: Array<[string, unknown, RegExp]> = [
      ['a block that is not an array', access, /alternatives must be an array/],
      ['a group id that is not a slug', [{ ...access, group: 'MCP access' }], /group "MCP access" must match/],
      ['a duplicate group', [access, access], /duplicate alternatives group "mcp-access"/],
      ['a group without variants', [{ group: 'mcp-access' }], /"mcp-access" needs at least two variants/],
      [
        'a group with one variant',
        accessWith({ protected: { antecedents: ['mcp-auth-required'] } }),
        /"mcp-access" needs at least two variants/,
      ],
      [
        'a variant written as a bare token list',
        accessWith({ open: ['mcp-session'], protected: { antecedents: ['mcp-auth-required'] } }),
        /"mcp-access\.open" must be a mapping/,
      ],
      [
        'a variant field outside antecedents and presented_by',
        accessWith({ open: { presented_by: ['mcp-session'], checks: [] }, protected: access.variants.protected }),
        /"mcp-access\.open" carries unknown field "checks"/,
      ],
      [
        'an empty token list',
        accessWith({ open: { antecedents: [] }, protected: access.variants.protected }),
        /"mcp-access\.open" antecedents needs a non-empty array of tokens/,
      ],
      [
        'a variant with neither antecedents nor presence tokens',
        accessWith({ open: {}, protected: access.variants.protected }),
        /"mcp-access\.open" is presented by no check/,
      ],
      [
        'an unknown antecedent token',
        accessWith({ open: access.variants.open, protected: { antecedents: ['mcp-signed-in'] } }),
        /"mcp-access\.protected" names unknown antecedent "mcp-signed-in"/,
      ],
      [
        'an unknown presence token',
        accessWith({ open: { presented_by: ['mcp-handshake'] }, protected: access.variants.protected }),
        /"mcp-access\.open" names unknown antecedent "mcp-handshake"/,
      ],
      [
        'a token in two variants of one group',
        accessWith({ open: { antecedents: ['mcp-session'] }, protected: { antecedents: ['mcp-session'] } }),
        /"mcp-session" belongs to both "mcp-access\.open" and "mcp-access\.protected"/,
      ],
      [
        "a presence token that is another variant's antecedent",
        accessWith({ open: { presented_by: ['mcp-auth-required'] }, protected: access.variants.protected }),
        /"mcp-auth-required" belongs to both "mcp-access\.open" and "mcp-access\.protected"/,
      ],
      [
        'a token in two groups',
        [
          access,
          {
            group: 'session',
            variants: { held: { antecedents: ['mcp-session'] }, refused: { antecedents: ['mcp-resources'] } },
          },
        ],
        /"mcp-session" belongs to both "mcp-access\.open" and "session\.held"/,
      ],
      [
        'a variant whose antecedents gate no check',
        accessWith({ open: access.variants.open, protected: { antecedents: ['mcp-auth'] } }),
        /"mcp-access\.protected" gates no check/,
      ],
      [
        'a variant whose presence tokens gate no check',
        accessWith({ open: { presented_by: ['mcp-auth'] }, protected: access.variants.protected }),
        /"mcp-access\.open" is presented by no check/,
      ],
      [
        'a group whose every variant has no checks of its own',
        accessWith({ open: { presented_by: ['mcp-session'] }, protected: { presented_by: ['mcp-auth-required'] } }),
        /"mcp-access" has no variant with checks of its own/,
      ],
    ];
    for (const [label, alternatives, message] of malformed) {
      test(`${label} aborts normalization`, () => {
        expect(() => withAlternatives(alternatives)).toThrow(message);
      });
    }
  });

  // A lane names the protocol era a row exercises, and the handler's op table
  // is where that era is decided. An op row filed under the other lane would
  // tell a reader the wrong era failed. A row every lane answers alike sits
  // with the shared rows, which the op table also decides.
  test("every MCP op row sits in its op's lane", async () => {
    const registry = await loadNormalized();
    const opRows = registry.checks.filter((check) => check.handler === 'mcp' && 'op' in check.with);
    expect(opRows.length).toBeGreaterThan(0);
    for (const check of opRows) {
      const op = (check.with as { op: McpOp }).op;
      expect({ id: check.id, lane: check.lane }).toEqual({ id: check.id, lane: mcpOpLane(op) });
    }
  });

  // Only the sign-in checks are a design alternative: the session checks
  // score on any endpoint an agent can reach, and a protected endpoint's
  // session rows are access-limited, not a different design.
  test('the registry declares MCP access as its one alternative group, with the sign-in checks as its only checks', async () => {
    const registry = await loadNormalized();
    expect(registry.alternatives).toEqual([
      {
        group: 'mcp-access',
        variants: {
          open: { antecedents: [], presented_by: ['mcp-session'] },
          protected: { antecedents: ['mcp-auth-required'], presented_by: ['mcp-auth-required'] },
        },
      },
    ]);
  });

  test('the lane map lists its lanes in display order', async () => {
    const registry = await loadNormalized();
    expect(Object.keys(registry.mcp_lanes)).toEqual(['shared', 'legacy', 'modern', 'browser']);
  });

  test('normalized JSON round-trips to 68 entries', async () => {
    const registry = await loadNormalized();
    const roundTripped = JSON.parse(JSON.stringify(registry));
    expect(roundTripped.checks.length).toBe(68);
  });
});

function row(partial: Partial<EngineResult>): EngineResult {
  return {
    id: 'x',
    title: 'x',
    principle: 'P2',
    keyword: 'should',
    tier: 'recommended',
    category: 'content-surface',
    weight: 1,
    status: 'pass',
    evidence: '',
    raw_evidence: [],
    ...partial,
  };
}

describe('buildWebScorecard', () => {
  const registry = {
    category_order: ['content-for-agents'],
    categories: { 'content-for-agents': 'Content for agents' },
    checks: [{ keyword: 'must' }, { keyword: 'should' }, { keyword: 'should' }, { keyword: 'may' }] as never,
  };

  const rows: EngineResult[] = [
    row({ id: 'mcp-initialize', principle: 'P2', keyword: 'must', weight: 5, status: 'pass', title: 'init' }),
    row({ id: 'llms-txt', principle: 'P2', keyword: 'should', weight: 4, status: 'pass', title: 'llms' }),
    row({ id: 'robots', principle: 'P7', keyword: 'should', weight: 2, status: 'absent', title: 'robots' }),
    row({ id: 'dns-aid', principle: 'P8', keyword: 'may', weight: 1, status: 'broken', title: 'dns' }),
  ];

  test('produces the 0.5 shape: score_pct + score pair, results[], coverage_summary, tool', () => {
    const sc = buildWebScorecard(rows, {
      targetUrl: 'https://example.com/',
      domain: 'example.com',
      mcpEndpoint: 'https://example.com/mcp',
      discoveryEvidence: [],
      specVersion: '0.3.0',
      registry,
    });
    expect(sc.schema_version).toBe('0.5');
    expect(sc.spec_version).toBe('0.3.0');
    expect(sc.tool).toEqual({ name: 'example.com', url: 'https://example.com/' });
    expect(sc.target_url).toBe('https://example.com/');
    expect(sc.mcp_endpoint).toBe('https://example.com/mcp');
    // earned = 5 + 3 + 0 - 0.75; relative denominator = 5 + 3 + 1.5 + 1.
    expect(sc.score_pct).toBe(69);
    expect(sc.score).toEqual({ relative: 69, global: 60 });
    expect(sc.results.length).toBe(4);
    expect(sc.results.every((r) => /^P[1-8]$/.test(r.group))).toBe(true);
    expect(sc.coverage_summary.must.total).toBe(1);
    expect(sc.coverage_summary.must.verified).toBe(1);
    expect(sc.coverage_summary.should.total).toBe(2);
    expect(sc.coverage_summary.should.verified).toBe(1);
  });

  test('n_a rows are excluded from coverage totals', () => {
    const sc = buildWebScorecard(
      [row({ keyword: 'must', status: 'n_a' }), row({ keyword: 'should', status: 'pass' })],
      {
        targetUrl: 'https://x.dev/',
        domain: 'x.dev',
        mcpEndpoint: null,
        discoveryEvidence: [],
        specVersion: '0.3.0',
        registry,
      },
    );
    expect(sc.coverage_summary.must.total).toBe(0);
    expect(sc.coverage_summary.should.total).toBe(1);
  });

  test('the summary tally counts every status', () => {
    const sc = buildWebScorecard(rows, {
      targetUrl: 'https://example.com/',
      domain: 'example.com',
      mcpEndpoint: null,
      discoveryEvidence: [],
      specVersion: '0.3.0',
      registry,
    });
    expect(sc.summary.pass).toBe(2);
    expect(sc.summary.absent).toBe(1);
    expect(sc.summary.broken).toBe(1);
  });
});

// The load-bearing proof that display categories are score-neutral:
// reassigning a check's display category
// (mcp-api -> api/mcp) must not move any score. score.ts reads keyword +
// status only, so a future edit that entangles a tier/weight change with a
// re-categorization is caught here.
describe('scoring invariance under the API/MCP category split', () => {
  test('the real registry keeps its 4/37/27 tier distribution and universeMax under the split', async () => {
    const registry = (await loadNormalized()) as unknown as WebAuditRegistry;
    // 4 MUST x5 + 37 SHOULD x3 + 27 MAY x1 = 158 across every check.
    expect(universeMaxOf({ checks: registry.checks }, [])).toBe(158);
    // A site presenting neither MCP access variant counts the larger one:
    // protected (3) over open, which has no checks of its own.
    expect(universeMaxOf(registry, [])).toBe(158);
  });

  test('the same outcomes score identically whether labeled mcp-api or split into api/mcp', () => {
    // One representative result set. The ONLY difference between the two
    // scorecards is each row's display category (and the registry's
    // category map/order); the universe, keywords, and statuses are shared.
    const outcomes = [
      { id: 'openapi', keyword: 'must', status: 'pass', legacyCat: 'mcp-api', splitCat: 'api' },
      { id: 'api-catalog', keyword: 'may', status: 'broken', legacyCat: 'mcp-api', splitCat: 'api' },
      { id: 'mcp-initialize', keyword: 'must', status: 'pass', legacyCat: 'mcp-api', splitCat: 'mcp' },
      { id: 'mcp-cors-preflight', keyword: 'should', status: 'absent', legacyCat: 'mcp-api', splitCat: 'mcp' },
      { id: 'webmcp', keyword: 'may', status: 'n_a', legacyCat: 'mcp-api', splitCat: 'mcp' },
      { id: 'robots', keyword: 'should', status: 'pass', legacyCat: 'discoverability', splitCat: 'discoverability' },
    ] as const;

    // A registry-shaped universe (3 MUST / 15 SHOULD / 18 MAY), shared by both.
    const universeChecks = [
      ...Array.from({ length: 3 }, () => ({ keyword: 'must' })),
      ...Array.from({ length: 15 }, () => ({ keyword: 'should' })),
      ...Array.from({ length: 18 }, () => ({ keyword: 'may' })),
    ] as never;

    const context = {
      targetUrl: 'https://example.com/',
      domain: 'example.com',
      mcpEndpoint: 'https://example.com/mcp',
      discoveryEvidence: [],
      specVersion: '0.5.0',
    };

    const legacy = buildWebScorecard(
      outcomes.map((o) => row({ id: o.id, keyword: o.keyword, status: o.status, category: o.legacyCat })),
      {
        ...context,
        registry: {
          category_order: ['discoverability', 'mcp-api'],
          categories: { discoverability: 'Discoverability', 'mcp-api': 'MCP & API' },
          checks: universeChecks,
        },
      },
    );

    const split = buildWebScorecard(
      outcomes.map((o) => row({ id: o.id, keyword: o.keyword, status: o.status, category: o.splitCat })),
      {
        ...context,
        registry: {
          category_order: ['discoverability', 'api', 'mcp'],
          categories: { discoverability: 'Discoverability', api: 'API', mcp: 'MCP' },
          checks: universeChecks,
        },
      },
    );

    // Scores are byte-for-byte identical across the two labelings.
    expect(split.score_pct).toBe(legacy.score_pct);
    expect(split.score.relative).toBe(legacy.score.relative);
    expect(split.score.global).toBe(legacy.score.global);

    // ...while the grouping is precisely what moved: mcp-api became api + mcp.
    expect(legacy.categories.map((c) => c.id)).toContain('mcp-api');
    expect(split.categories.map((c) => c.id)).toEqual(['discoverability', 'api', 'mcp']);
    expect(split.categories.map((c) => c.id)).not.toContain('mcp-api');
  });
});

describe('probe user-agent single source of truth', () => {
  function uaOf(check: NormalizedWebAuditCheck): string | undefined {
    const headers = (check.with as { headers?: Record<string, string> }).headers ?? {};
    const key = Object.keys(headers).find((k) => k.toLowerCase() === 'user-agent');
    return key === undefined ? undefined : headers[key];
  }

  test('the build expands the registry UA tokens to the shared constants', async () => {
    const registry = await loadNormalized();
    const byId = new Map(registry.checks.map((c) => [c.id, c]));
    expect(uaOf(byId.get('markdown-agent-ua') as NormalizedWebAuditCheck)).toBe(AI_USER_FETCHER_PROBE_UA);
    expect(uaOf(byId.get('agent-ua-reachable') as NormalizedWebAuditCheck)).toBe(AI_USER_FETCHER_PROBE_UA);
    expect(uaOf(byId.get('markdown-cli-ua') as NormalizedWebAuditCheck)).toBe(CLI_PROBE_UA);
  });

  test('no unexpanded {ua:...} token survives normalization', async () => {
    const registry = await loadNormalized();
    expect(JSON.stringify(registry)).not.toContain('{ua:');
  });

  test('a literal User-Agent in the YAML is a build error', async () => {
    const raw = await readFile(REGISTRY_PATH, 'utf8');
    const doc = yaml.load(raw) as { checks: Array<{ id: string; with: { headers?: Record<string, string> } }> };
    const target = doc.checks.find((c) => c.id === 'markdown-agent-ua');
    (target as { with: { headers: Record<string, string> } }).with.headers['User-Agent'] =
      'ChatGPT-User/1.0 (+https://openai.com/bot)';
    expect(() => normalizeWebAuditRegistry(doc)).toThrow(/must be a \{ua:\.\.\.\} token/);
  });

  test('an unknown {ua:...} token is a build error naming the known tokens', async () => {
    const raw = await readFile(REGISTRY_PATH, 'utf8');
    const doc = yaml.load(raw) as { checks: Array<{ id: string; with: { headers?: Record<string, string> } }> };
    const target = doc.checks.find((c) => c.id === 'markdown-cli-ua');
    (target as { with: { headers: Record<string, string> } }).with.headers['User-Agent'] = '{ua:nonexistent}';
    expect(() => normalizeWebAuditRegistry(doc)).toThrow(/\{ua:ai-user-fetcher\}/);
  });
});
