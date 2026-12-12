// Web-rescore Workflow tests: seed fan-out (one step per domain), the
// final rebuild-aggregate step as the completion barrier, per-domain
// failure isolation, the runtime seed loader, and the curated
// public-listing flag on re-audit writes. The Workflow body is exercised
// through runWebRescore with a fake step and an injected audit so no live
// network is touched; the flag tests run the real audit against an empty
// check registry with global fetch stubbed.

import { beforeEach, describe, expect, test } from 'bun:test';
import { rebuildWebAggregates } from '../src/worker/audit-web/aggregate';
import {
  type CachedWebAudit,
  get as cacheGet,
  put as cachePut,
  getAggregate,
  keyFor,
  putAggregate,
} from '../src/worker/audit-web/cache';
import {
  FOLLOW_POLICY_VERSION,
  registryFingerprint,
  registryFingerprintPrefix,
  type WebAuditRegistry,
} from '../src/worker/audit-web/registry';
import {
  auditDomainToCache,
  type RescoreAuditOutcome,
  type RescoreStep,
  runWebRescore,
  type WebRescoreEnv,
  WebRescoreWorkflow,
} from '../src/worker/audit-web/rescore-workflow';
import type { WebScorecard } from '../src/worker/audit-web/scorecard';
import { isSeededDomain, loadWebSeed, resetWebSeedCacheForTests } from '../src/worker/audit-web/seed';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';
import { budgetKeyPrefix, memoryRateLimit } from './helpers/domain-budget-fakes';
import {
  ardManifest,
  cardDocument,
  cardEntry,
  followRegistry,
  html,
  type Route,
  redirect,
  requestsTo,
  router,
  type Seen,
  sep2127Card,
  wireProbesTo,
} from './helpers/follow-fixtures';
import { captureLogs } from './helpers/log-capture';
import { fakeRender } from './helpers/og-site-fakes';
import { fakeTallyNamespace } from './helpers/view-tally-state';

function seedEntry(domain: string) {
  return { domain, url: `https://${domain}/`, name: domain, description: `about ${domain}` };
}

type PutOptions = { customMetadata?: Record<string, string> };

function makeEnv(
  seed: unknown,
  opts: { registry?: unknown } = {},
): { env: WebRescoreEnv; store: Map<string, string>; putOptions: Map<string, PutOptions | undefined> } {
  const store = new Map<string, string>();
  const putOptions = new Map<string, PutOptions | undefined>();
  const env = {
    ASSETS: {
      async fetch(req: Request): Promise<Response> {
        const path = new URL(req.url).pathname;
        if (path === '/_internal/web-seed.json') {
          return new Response(JSON.stringify(seed), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        // Served only on request: the entrypoint test relies on the
        // registry 404 to fail the real audit before it reaches the network.
        if (path === '/_internal/web-audit-registry.json' && opts.registry !== undefined) {
          return new Response(JSON.stringify(opts.registry), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('not found', { status: 404 });
      },
    } as unknown as Fetcher,
    SCORE_CACHE: {
      async get(key: string) {
        const raw = store.get(key);
        if (raw === undefined) return null;
        return {
          async json() {
            return JSON.parse(raw);
          },
        };
      },
      async put(key: string, value: unknown, options?: PutOptions) {
        store.set(key, typeof value === 'string' ? value : String(value));
        putOptions.set(key, options);
      },
      async delete(key: string) {
        store.delete(key);
      },
    } as unknown as R2Bucket,
  } as WebRescoreEnv;
  return { env, store, putOptions };
}

/** Map-backed KV double for the registry-change gate. */
function makeKv(initial: Record<string, string> = {}): { kv: KVNamespace; map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  const kv = {
    async get(key: string) {
      return map.get(key) ?? null;
    },
    async put(key: string, value: string) {
      map.set(key, value);
    },
  } as unknown as KVNamespace;
  return { kv, map };
}

/**
 * Fake WorkflowStep that retries a throwing closure as many times as the
 * step's config allows, as the Workflows runtime does, so a test can count
 * the audits a refusal costs.
 */
function makeRetryingStep(): RescoreStep {
  return {
    async do<T>(_name: string, configOrFn: unknown, maybeFn?: () => Promise<T>): Promise<T> {
      const fn = (typeof configOrFn === 'function' ? configOrFn : maybeFn) as () => Promise<T>;
      const limit =
        typeof configOrFn === 'function' ? 0 : ((configOrFn as { retries?: { limit?: number } }).retries?.limit ?? 0);
      for (let attempt = 0; ; attempt++) {
        try {
          return await fn();
        } catch (err) {
          if (attempt >= limit) throw err;
        }
      }
    },
  } as RescoreStep;
}

/** Fake WorkflowStep: records step names in execution order, runs closures inline. */
function makeStep(): { step: RescoreStep; names: string[] } {
  const names: string[] = [];
  const step = {
    async do<T>(name: string, configOrFn: unknown, maybeFn?: () => Promise<T>): Promise<T> {
      const fn = (typeof configOrFn === 'function' ? configOrFn : maybeFn) as () => Promise<T>;
      names.push(name);
      return fn();
    },
  } as RescoreStep;
  return { step, names };
}

function scorecardFor(domain: string, globalScore: number, relative = globalScore + 5) {
  return {
    schema_version: '0.2',
    spec_version: SPEC_VERSION,
    target_url: `https://${domain}/`,
    score_pct: relative,
    score: { relative, global: globalScore },
    results: [],
  };
}

/** Injected audit: caches a deterministic scorecard, throwing for listed domains. */
function stubAudit(scores: Record<string, number>, failFor: Set<string> = new Set()) {
  return async (env: WebRescoreEnv, targetUrl: string): Promise<RescoreAuditOutcome> => {
    const domain = new URL(targetUrl).host;
    if (failFor.has(domain)) throw new Error(`boom: ${domain}`);
    await cachePut(env, targetUrl, scorecardFor(domain, scores[domain] ?? 0), SPEC_VERSION);
    return { kind: 'saved' };
  };
}

const HOUR_MS = 60 * 60_000;

// A registry fingerprint the change gate reads as unchanged, and the prefix a scorecard scored under it records.
const SAME_FP = `0123456789ab${'0'.repeat(52)}`;
const SAME_PREFIX = SAME_FP.slice(0, 12);

/**
 * Pre-populate a domain's cache entry with a chosen audit age, bypassing
 * put's now-stamp, and the registry prefix it records when one is given.
 */
async function primeCache(
  store: Map<string, string>,
  domain: string,
  agoMs: number,
  globalScore = 50,
  registryPrefix?: string,
): Promise<void> {
  const url = `https://${domain}/`;
  const payload = {
    spec_version: SPEC_VERSION,
    target_url: url,
    scorecard: {
      ...scorecardFor(domain, globalScore),
      ...(registryPrefix !== undefined ? { registry_fingerprint: registryPrefix } : {}),
    },
    scored_at: new Date(Date.now() - agoMs).toISOString(),
  };
  store.set(await keyFor(url, SPEC_VERSION), JSON.stringify(payload));
}

// Zero checks and no discovery paths: the real engine completes after the
// single (stubbed) root fetch, so the audit-to-cache path runs offline.
const MINIMAL_REGISTRY = {
  version: 1,
  mcp_discovery: {
    ard: '/.well-known/ard.json',
    ard_legacy: '/.well-known/ai-catalog.json',
    card_suffix: '/server-card',
    well_known: [],
    common_paths: [],
    protocol_version: '2025-06-18',
  },
  category_order: [],
  categories: {},
  checks: [],
};

/** Run `fn` with global fetch answering 404 so no probe leaves the process. */
async function withStubbedFetch<T>(fn: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response('not found', { status: 404 })) as unknown as typeof fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

beforeEach(() => {
  resetWebSeedCacheForTests();
});

describe('loadWebSeed', () => {
  test('loads valid entries and defaults a missing description', async () => {
    const { env } = makeEnv([{ domain: 'a.dev', url: 'https://a.dev/', name: 'a.dev' }]);
    const entries = await loadWebSeed(env);
    expect(entries).toEqual([{ domain: 'a.dev', url: 'https://a.dev/', name: 'a.dev', description: '' }]);
  });

  test('skips malformed entries instead of failing the load', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), { domain: 'no-url.dev' }, 'nonsense']);
    const entries = await loadWebSeed(env);
    expect(entries.map((e) => e.domain)).toEqual(['a.dev']);
  });

  test('throws when the seed asset is missing (fail-fast, not an empty board)', async () => {
    const env = {
      ASSETS: {
        async fetch() {
          return new Response('not found', { status: 404 });
        },
      },
    } as unknown as WebRescoreEnv;
    await expect(loadWebSeed(env)).rejects.toThrow(/web seed fetch failed/);
  });

  test('isSeededDomain matches by host', async () => {
    const { env } = makeEnv([seedEntry('a.dev')]);
    expect(await isSeededDomain(env, 'a.dev')).toBe(true);
    expect(await isSeededDomain(env, 'b.dev')).toBe(false);
  });
});

describe('runWebRescore', () => {
  test('audits every seeded domain and writes per-domain entries with scored_at', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev'), seedEntry('c.dev')]);
    const { step } = makeStep();
    const result = await runWebRescore(env, step, { audit: stubAudit({ 'a.dev': 70, 'b.dev': 80, 'c.dev': 60 }) });
    expect(result.audited).toEqual(['a.dev', 'b.dev', 'c.dev']);
    expect(result.skipped).toEqual([]);
    for (const domain of ['a.dev', 'b.dev', 'c.dev']) {
      const cached = (await cacheGet(env, await keyFor(`https://${domain}/`, SPEC_VERSION))) as CachedWebAudit;
      expect(cached).not.toBeNull();
      expect(typeof cached.scored_at).toBe('string');
    }
  });

  test('the final step rebuilds both aggregates from the per-domain entries', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev')]);
    const { step } = makeStep();
    await runWebRescore(env, step, { audit: stubAudit({ 'a.dev': 70, 'b.dev': 80 }) });
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    expect(board?.entries.map((e) => e.domain)).toEqual(['b.dev', 'a.dev']);
    expect(board?.entries[0]).toMatchObject({
      domain: 'b.dev',
      url: 'https://b.dev/',
      name: 'b.dev',
      description: 'about b.dev',
      score_pct: 85,
      score: { relative: 85, global: 80 },
    });
    const frontpage = await getAggregate(env, 'leaderboard-frontpage', SPEC_VERSION);
    expect(frontpage?.entries.map((e) => e.domain)).toEqual(['b.dev', 'a.dev']);
  });

  test('leaderboard-frontpage is the top-N slice by site score (relative)', async () => {
    const domains = ['a.dev', 'b.dev', 'c.dev', 'd.dev', 'e.dev', 'f.dev'];
    const scores = Object.fromEntries(domains.map((d, i) => [d, 10 * (i + 1)]));
    const { env } = makeEnv(domains.map(seedEntry));
    const { step } = makeStep();
    await runWebRescore(env, step, { audit: stubAudit(scores) });
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    const frontpage = await getAggregate(env, 'leaderboard-frontpage', SPEC_VERSION);
    expect(board?.entries).toHaveLength(6);
    expect(frontpage?.entries).toHaveLength(5);
    expect(frontpage?.entries.map((e) => e.domain)).toEqual(['f.dev', 'e.dev', 'd.dev', 'c.dev', 'b.dev']);
  });

  test('a domain whose audit throws is skipped; the run completes and the board omits it', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('bad.dev'), seedEntry('c.dev')]);
    const { step } = makeStep();
    const result = await runWebRescore(env, step, {
      audit: stubAudit({ 'a.dev': 70, 'c.dev': 60 }, new Set(['bad.dev'])),
    });
    expect(result.audited).toEqual(['a.dev', 'c.dev']);
    expect(result.skipped).toEqual(['bad.dev']);
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    expect(board?.entries.map((e) => e.domain)).toEqual(['a.dev', 'c.dev']);
  });

  test('a cycle selects, audits its batch, rebuilds, then a final empty select ends the run', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev')]);
    const { step, names } = makeStep();
    await runWebRescore(env, step, { audit: stubAudit({ 'a.dev': 70, 'b.dev': 80 }) });
    expect(names).toEqual(['load-seed', 'select:0', 'audit:a.dev', 'audit:b.dev', 'rebuild:0', 'select:1']);
  });

  test('a rescore cycle issues one purge with batched tags, not one call per domain', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev')]);
    const { step } = makeStep();
    const purges: string[][] = [];
    await runWebRescore(env, step, {
      audit: stubAudit({ 'a.dev': 70, 'b.dev': 80 }),
      purgeTags: async (tags) => {
        purges.push(tags);
      },
    });
    expect(purges).toHaveLength(1);
    expect(purges[0]).toEqual(['home', 'web', 'web:a.dev', 'web:b.dev']);
    expect(purges[0]?.some((t) => t === '/web' || t.startsWith('/'))).toBe(false);
  });

  test('skips a domain audited within the eligibility window; audits the stale one', async () => {
    const { env, store } = makeEnv([seedEntry('fresh.dev'), seedEntry('stale.dev')]);
    await primeCache(store, 'fresh.dev', 60_000, 40); // audited 1 minute ago
    const { step } = makeStep();
    const result = await runWebRescore(env, step, { audit: stubAudit({ 'stale.dev': 80 }) });
    expect(result.audited).toEqual(['stale.dev']);
    expect(result.skipped).toEqual([]);
    const cached = (await cacheGet(env, await keyFor('https://fresh.dev/', SPEC_VERSION))) as CachedWebAudit;
    expect((cached.scorecard as { score: { global: number } }).score.global).toBe(40); // untouched
  });

  test('drains a queue larger than the batch, oldest-first, in bounded cycles', async () => {
    const domains = ['d1.dev', 'd2.dev', 'd3.dev', 'd4.dev', 'd5.dev'];
    const { env } = makeEnv(domains.map(seedEntry));
    const { step } = makeStep();
    const result = await runWebRescore(env, step, {
      audit: stubAudit(Object.fromEntries(domains.map((d) => [d, 50]))),
      batchSize: 2,
    });
    expect(result.audited).toEqual(domains);
    expect(result.cycles).toBe(3); // 2 + 2 + 1
  });

  test('audits the stalest domains first', async () => {
    const { env, store } = makeEnv([seedEntry('new.dev'), seedEntry('old.dev'), seedEntry('mid.dev')]);
    await primeCache(store, 'new.dev', 3 * HOUR_MS);
    await primeCache(store, 'old.dev', 5 * HOUR_MS);
    await primeCache(store, 'mid.dev', 4 * HOUR_MS);
    const { step } = makeStep();
    const result = await runWebRescore(env, step, {
      audit: stubAudit({ 'new.dev': 10, 'old.dev': 20, 'mid.dev': 30 }),
      batchSize: 1,
    });
    expect(result.audited).toEqual(['old.dev', 'mid.dev', 'new.dev']);
  });

  test('a permanently failing domain is attempted once and cannot spin the loop', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('bad.dev'), seedEntry('c.dev')]);
    const { step } = makeStep();
    const result = await runWebRescore(env, step, {
      audit: stubAudit({ 'a.dev': 70, 'c.dev': 60 }, new Set(['bad.dev'])),
      batchSize: 1,
    });
    expect(result.audited).toEqual(['a.dev', 'c.dev']);
    expect(result.skipped).toEqual(['bad.dev']);
    expect(result.cycles).toBe(3); // a, bad, c — then empty; bad never re-fills
  });

  test('a saved audit asks the render Worker for its clip in a step of its own; a deferred one asks for none', async () => {
    const { env } = makeEnv([seedEntry('saved.example'), seedEntry('held.example')]);
    const render = fakeRender();
    Object.assign(env, { RENDER: render, OG_VIDEO_ENABLED: 'true' });
    const { step, names } = makeStep();
    const saving = stubAudit({ 'saved.example': 70 });
    await runWebRescore(env, step, {
      audit: async (auditEnv, targetUrl): Promise<RescoreAuditOutcome> =>
        new URL(targetUrl).host === 'held.example'
          ? { kind: 'deferred', cause: 'domain-budget' }
          : saving(auditEnv, targetUrl),
      rebuild: async () => {},
      eligibleAfterMs: 0,
    });
    expect(render.calls).toEqual([{ method: 'request', inputs: expect.objectContaining({ target: 'saved.example' }) }]);
    expect(names).toContain('render:saved.example');
    expect(names).not.toContain('render:held.example');
  });

  test('an injected rebuild receives the env and spec version', async () => {
    const { env } = makeEnv([seedEntry('a.dev')]);
    const { step } = makeStep();
    const calls: string[] = [];
    await runWebRescore(env, step, {
      audit: stubAudit({ 'a.dev': 70 }),
      rebuild: async (_env, specVersion) => {
        calls.push(specVersion);
      },
    });
    expect(calls).toEqual([SPEC_VERSION]);
  });

  // The fingerprint gates a full reflow: every seeded domain re-audited,
  // which is the whole audit budget. It has to fire for anything that could
  // change a scorecard and stay quiet for anything that could not, or a
  // one-word edit re-audits the corpus.
  describe('the fingerprint tracks scoring shape, not the whole registry', () => {
    const registryWith = (check: Record<string, unknown>) => ({
      version: 1,
      category_order: ['discoverability'],
      categories: { discoverability: 'Discoverability' },
      checks: [
        {
          id: 'llms-txt',
          category: 'discoverability',
          tier: 'required',
          keyword: 'must',
          principle: 'P2',
          weight: 2,
          title: 'An llms.txt is published',
          breadcrumb: 'llms.txt',
          hint: 'Publish /llms.txt.',
          handler: 'http',
          with: { path_any: ['/llms.txt'] },
          ...check,
        },
      ],
    });
    const fpOf = async (registry: object) => registryFingerprint(registry as WebAuditRegistry);

    test('a site-only field does not reflow the corpus', async () => {
      // `breadcrumb` names the check's own page in the site's URL trail. No
      // audit reads it, so no cached scorecard can differ because of it.
      const base = await fpOf(registryWith({}));
      expect(await fpOf(registryWith({ breadcrumb: 'A different label' }))).toBe(base);
    });

    test('a lane or the lane map changing does not reflow the corpus', async () => {
      // Lanes group MCP rows on the result page, read from the live registry
      // at render time. No stored scorecard carries one, so a relabelled or
      // reassigned lane cannot make a cached scorecard stale.
      const laned = (lane: string, label: string) => ({
        ...registryWith({ category: 'mcp', lane }),
        mcp_lanes: { shared: { label, note: 'n' }, legacy: { label: 'L', note: 'n' } },
      });
      const base = await fpOf(laned('shared', 'Every MCP server'));
      expect(await fpOf(laned('legacy', 'Every MCP server'))).toBe(base);
      expect(await fpOf(laned('shared', 'Any MCP server'))).toBe(base);
    });

    test('the retired map changing does not reflow the corpus', async () => {
      // A retired id names the successor a stored row renders under, read
      // from the live registry at render time; no audit consults it.
      const retiring = (retired: Record<string, unknown>) => ({ ...registryWith({}), retired });
      const base = await fpOf(retiring({}));
      expect(await fpOf(retiring({ 'old-llms': { successor: 'llms-txt', reason: 'renamed' } }))).toBe(base);
      expect(await fpOf(registryWith({}))).toBe(base);
    });

    test('anything the audit or a stored row carries still reflows', async () => {
      const base = await fpOf(registryWith({}));
      for (const [field, value] of [
        ['tier', 'recommended'],
        ['weight', 5],
        ['handler', 'dns'],
        ['category', 'agents'],
        ['id', 'renamed'],
        ['keyword', 'should'],
        ['with', { path_any: ['/other.txt'] }],
        ['title', 'A reworded title'],
        ['hint', 'A reworded hint'],
      ] as const) {
        expect({ field, same: (await fpOf(registryWith({ [field]: value }))) === base }).toEqual({
          field,
          same: false,
        });
      }
    });

    test('an added check reflows', async () => {
      const base = await fpOf(registryWith({}));
      const two = registryWith({});
      two.checks = [...two.checks, { ...two.checks[0], id: 'second' }];
      expect(await fpOf(two)).not.toBe(base);
    });

    // An alternative group decides which checks a site's global universe
    // counts, so every stored global depends on it.
    test('declaring an alternative group, or changing which checks a design owns or what presents it, reflows', async () => {
      type Variant = { antecedents: string[]; presented_by: string[] };
      const grouped = (open: Variant) => ({
        ...registryWith({}),
        alternatives: [
          {
            group: 'mcp-access',
            variants: { open, protected: { antecedents: ['mcp-auth-required'], presented_by: ['mcp-auth-required'] } },
          },
        ],
      });
      const base = await fpOf(registryWith({}));
      const declared = await fpOf(grouped({ antecedents: [], presented_by: ['mcp-session'] }));
      const owning = await fpOf(grouped({ antecedents: ['mcp-session'], presented_by: ['mcp-session'] }));
      const presented = await fpOf(grouped({ antecedents: [], presented_by: ['mcp-resources'] }));
      expect({
        declared: declared === base,
        owning: owning === declared,
        presented: presented === declared,
      }).toEqual({ declared: false, owning: false, presented: false });
    });
  });

  test('a new follow policy version reflows, whatever the registry', async () => {
    const registry = MINIMAL_REGISTRY as WebAuditRegistry;
    expect(await registryFingerprint(registry, FOLLOW_POLICY_VERSION + 1)).not.toBe(
      await registryFingerprint(registry),
    );
  });

  test('a changed registry fingerprint reflows every domain even when all are fresh', async () => {
    const { env, store } = makeEnv([seedEntry('fresh1.dev'), seedEntry('fresh2.dev')]);
    const { kv } = makeKv({ 'web_rescore:registry_fp': 'OLD' });
    env.SCORE_KV = kv;
    await primeCache(store, 'fresh1.dev', 60_000, 40); // 1 minute ago — well inside the window
    await primeCache(store, 'fresh2.dev', 60_000, 40);
    const { step } = makeStep();
    const result = await runWebRescore(env, step, {
      audit: stubAudit({ 'fresh1.dev': 70, 'fresh2.dev': 80 }),
      fingerprint: async () => 'NEW',
    });
    expect(result.audited.sort()).toEqual(['fresh1.dev', 'fresh2.dev']);
    expect(await kv.get('web_rescore:registry_fp')).toBe('NEW'); // recorded after the reflow
  });

  test('an unchanged fingerprint and follow state keep incremental batching: fresh skipped, stale audited', async () => {
    const { env, store } = makeEnv([seedEntry('fresh.dev'), seedEntry('stale.dev')]);
    const { kv } = makeKv({ 'web_rescore:registry_fp': SAME_FP, 'web_rescore:follow_enabled': 'false' });
    env.SCORE_KV = kv;
    await primeCache(store, 'fresh.dev', 60_000, 40, SAME_PREFIX); // fresh — skipped incrementally
    await primeCache(store, 'stale.dev', 3 * HOUR_MS, 40, SAME_PREFIX); // > 2h — audited
    const { step } = makeStep();
    const result = await runWebRescore(env, step, {
      audit: stubAudit({ 'stale.dev': 80 }),
      fingerprint: async () => SAME_FP,
    });
    expect(result.audited).toEqual(['stale.dev']);
    expect(result.skipped).toEqual([]);
    expect(await kv.get('web_rescore:registry_fp')).toBe(SAME_FP); // unchanged, not rewritten
  });

  test('a fresh seed scored under another registry, or under none recorded, is audited whatever its age', async () => {
    const seeds = ['current.dev', 'other.dev', 'unrecorded.dev'];
    const { env, store } = makeEnv(seeds.map(seedEntry));
    const { kv } = makeKv({ 'web_rescore:registry_fp': SAME_FP, 'web_rescore:follow_enabled': 'false' });
    env.SCORE_KV = kv;
    await primeCache(store, 'current.dev', 60_000, 40, SAME_PREFIX);
    await primeCache(store, 'other.dev', 60_000, 40, 'ffffffffffff');
    await primeCache(store, 'unrecorded.dev', 60_000, 40);
    const { step } = makeStep();
    const result = await runWebRescore(env, step, { audit: stubAudit({}), fingerprint: async () => SAME_FP });
    expect(result.audited.sort()).toEqual(['other.dev', 'unrecorded.dev']);
  });

  test('a first run with no recorded fingerprint reflows all and records it', async () => {
    const { env, store } = makeEnv([seedEntry('fresh.dev')]);
    const { kv } = makeKv(); // no prior fingerprint
    env.SCORE_KV = kv;
    await primeCache(store, 'fresh.dev', 60_000, 40); // fresh — would be skipped incrementally
    const { step } = makeStep();
    const result = await runWebRescore(env, step, {
      audit: stubAudit({ 'fresh.dev': 70 }),
      fingerprint: async () => 'FP1',
    });
    expect(result.audited).toEqual(['fresh.dev']);
    expect(await kv.get('web_rescore:registry_fp')).toBe('FP1');
  });
});

describe('the follow switch in the registry-change gate', () => {
  const FP_KEY = 'web_rescore:registry_fp';
  const FOLLOW_KEY = 'web_rescore:follow_enabled';

  test('every value but "true" records one follow state, and the fingerprint is the same with the switch on and off', async () => {
    const recorded = async (followSwitch: string | undefined) => {
      const { env } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
      const { kv, map } = makeKv();
      env.SCORE_KV = kv;
      if (followSwitch !== undefined) env.WEB_AUDIT_FOLLOW_ENABLED = followSwitch;
      const { step } = makeStep();
      await withStubbedFetch(() => runWebRescore(env, step));
      return { fingerprint: map.get(FP_KEY), follow: map.get(FOLLOW_KEY) };
    };
    const off = [await recorded(undefined), await recorded('false'), await recorded('TRUE')];
    const on = await recorded('true');
    expect(off.map((r) => r.follow)).toEqual(['false', 'false', 'false']);
    expect(on.follow).toBe('true');
    const fingerprint = await registryFingerprint(MINIMAL_REGISTRY as WebAuditRegistry);
    expect([...off, on].map((r) => r.fingerprint)).toEqual([fingerprint, fingerprint, fingerprint, fingerprint]);
  });

  test('a flipped switch reflows every domain under an unchanged fingerprint; a value that reads the same does not', async () => {
    const run = async (recordedFollow: string, followSwitch: string | undefined) => {
      const { env, store } = makeEnv([seedEntry('fresh.dev')]);
      const { kv } = makeKv({ [FP_KEY]: SAME_FP, [FOLLOW_KEY]: recordedFollow });
      env.SCORE_KV = kv;
      if (followSwitch !== undefined) env.WEB_AUDIT_FOLLOW_ENABLED = followSwitch;
      await primeCache(store, 'fresh.dev', 60_000, 40, SAME_PREFIX);
      const { step } = makeStep();
      const result = await runWebRescore(env, step, {
        audit: stubAudit({ 'fresh.dev': 70 }),
        fingerprint: async () => SAME_FP,
      });
      return { audited: result.audited, follow: await kv.get(FOLLOW_KEY) };
    };
    expect(await run('false', 'true')).toEqual({ audited: ['fresh.dev'], follow: 'true' });
    expect(await run('true', undefined)).toEqual({ audited: ['fresh.dev'], follow: 'false' });
    expect(await run('false', 'TRUE')).toEqual({ audited: [], follow: 'false' });
  });
});

describe('public listing on re-audit writes', () => {
  test('a seeded-domain rescore writes public_listing true in envelope and metadata', async () => {
    const { env, putOptions } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
    const { step } = makeStep();
    const result = await withStubbedFetch(() => runWebRescore(env, step));
    expect(result.audited).toEqual(['a.dev']);
    const key = await keyFor('https://a.dev/', SPEC_VERSION);
    const cached = (await cacheGet(env, key)) as CachedWebAudit;
    expect((cached.scorecard as { public_listing?: boolean }).public_listing).toBe(true);
    expect(putOptions.get(key)?.customMetadata?.public_listing).toBe('true');
  });

  test('a registry reflow re-audits every seeded domain and leaves each listed', async () => {
    const { env, store, putOptions } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev')], {
      registry: MINIMAL_REGISTRY,
    });
    const { kv } = makeKv({ 'web_rescore:registry_fp': 'OLD' });
    env.SCORE_KV = kv;
    // Fresh entries: only the fingerprint-change reflow makes them eligible.
    await primeCache(store, 'a.dev', 60_000, 40);
    await primeCache(store, 'b.dev', 60_000, 40);
    const { step } = makeStep();
    const result = await withStubbedFetch(() => runWebRescore(env, step, { fingerprint: async () => 'NEW' }));
    expect([...result.audited].sort()).toEqual(['a.dev', 'b.dev']);
    for (const domain of ['a.dev', 'b.dev']) {
      const key = await keyFor(`https://${domain}/`, SPEC_VERSION);
      const cached = (await cacheGet(env, key)) as CachedWebAudit;
      expect((cached.scorecard as { public_listing?: boolean }).public_listing).toBe(true);
      expect(putOptions.get(key)?.customMetadata?.public_listing).toBe('true');
    }
  });

  test("a curated seed's rescore records its registry prefix in the scorecard and the board metadata, still listed", async () => {
    const { env, putOptions } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
    const { step } = makeStep();
    const result = await withStubbedFetch(() => runWebRescore(env, step));
    expect(result.audited).toEqual(['a.dev']);
    const key = await keyFor('https://a.dev/', SPEC_VERSION);
    const cached = (await cacheGet(env, key)) as CachedWebAudit;
    const prefix = await registryFingerprintPrefix(MINIMAL_REGISTRY as WebAuditRegistry);
    expect(prefix).toMatch(/^[0-9a-f]{12}$/);
    expect(cached.scorecard).toMatchObject({ registry_fingerprint: prefix, public_listing: true });
    expect(putOptions.get(key)?.customMetadata).toMatchObject({ registry_fingerprint: prefix, public_listing: 'true' });
  });

  test('auditDomainToCache derives the flag from the seed: a non-seeded target stays unlisted', async () => {
    const { env, putOptions } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
    await withStubbedFetch(() => auditDomainToCache(env, 'https://other.dev/'));
    const key = await keyFor('https://other.dev/', SPEC_VERSION);
    const cached = (await cacheGet(env, key)) as CachedWebAudit;
    expect((cached.scorecard as { public_listing?: boolean }).public_listing).toBe(false);
    expect(putOptions.get(key)?.customMetadata?.public_listing).toBe('false');
  });
});

describe('a rescore and the operator audit email', () => {
  test('a rescore on production with an email binding sends nothing', async () => {
    const sent: unknown[] = [];
    const { env } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
    Object.assign(env, {
      TELEMETRY_ENVIRONMENT: 'production',
      SCORE_KV: makeKv().kv,
      VIEW_TALLY: fakeTallyNamespace(),
      EMAIL: {
        async send(message: unknown) {
          sent.push(message);
        },
      },
    });
    const outcome = await withStubbedFetch(() => auditDomainToCache(env, 'https://a.dev/'));
    expect(outcome.kind).toBe('saved');
    expect(sent).toEqual([]);
  });
});

describe('a rescore of a seed and its www sibling', () => {
  const FOLD = ['a.dev', 'www.a.dev'];

  async function storedScorecard(store: Map<string, string>, host: string) {
    const raw = store.get(await keyFor(`https://${host}/`, SPEC_VERSION));
    return raw === undefined
      ? null
      : (JSON.parse(raw) as { scorecard: { site_hosts?: string[]; public_listing?: boolean } });
  }

  const foldsToWww = {
    'GET https://a.dev/': () => redirect('https://www.a.dev/', 301),
    'GET https://www.a.dev/': () => html(),
  };
  const bothAnswer = { 'GET https://a.dev/': () => html(), 'GET https://www.a.dev/': () => html() };

  async function rescoreWith(routes: Record<string, Route>, prime: (store: Map<string, string>) => Promise<void>) {
    const { env, store } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
    await prime(store);
    const original = globalThis.fetch;
    globalThis.fetch = router(routes, []);
    try {
      return { env, store, outcome: await auditDomainToCache(env, 'https://a.dev/') };
    } finally {
      globalThis.fetch = original;
    }
  }

  test('a seed whose root redirects to www stores site_hosts, stays listed, and deletes the www record', async () => {
    const { store, outcome } = await rescoreWith(foldsToWww, (s) => primeCache(s, 'www.a.dev', 3 * HOUR_MS));
    expect(outcome).toEqual({ kind: 'saved', alsoPurge: ['www.a.dev'] });
    expect((await storedScorecard(store, 'a.dev'))?.scorecard).toMatchObject({
      site_hosts: FOLD,
      public_listing: true,
    });
    expect(store.has(await keyFor('https://www.a.dev/', SPEC_VERSION))).toBe(false);
  });

  test('a seed whose pair is unfolded drops a stored fold, deletes nothing, and still names the www page to purge', async () => {
    const { store, outcome } = await rescoreWith(bothAnswer, async (s) => {
      await primeCache(s, 'www.a.dev', 3 * HOUR_MS);
      await primeCache(s, 'a.dev', 3 * HOUR_MS);
      const key = await keyFor('https://a.dev/', SPEC_VERSION);
      const record = JSON.parse(s.get(key) as string);
      record.scorecard.site_hosts = FOLD;
      s.set(key, JSON.stringify(record));
    });
    expect(outcome).toEqual({ kind: 'saved', alsoPurge: ['www.a.dev'] });
    expect((await storedScorecard(store, 'a.dev'))?.scorecard.site_hosts).toBeUndefined();
    expect(store.has(await keyFor('https://www.a.dev/', SPEC_VERSION))).toBe(true);
  });

  test('a seed with no fold, stored or found, names nothing extra to purge', async () => {
    const { outcome } = await rescoreWith(bothAnswer, async () => {});
    expect(outcome).toEqual({ kind: 'saved' });
  });

  test('the cycle purge includes the www page of a folded seed', async () => {
    const { env } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
    const { step } = makeStep();
    const purged: string[][] = [];
    const original = globalThis.fetch;
    globalThis.fetch = router(foldsToWww, []);
    try {
      await runWebRescore(env, step, { purgeTags: async (tags) => void purged.push(tags) });
    } finally {
      globalThis.fetch = original;
    }
    expect(purged.flat()).toEqual(expect.arrayContaining(['web:a.dev', 'web:www.a.dev']));
  });
});

describe('a rescore of a root that redirects to http', () => {
  test('stores nothing and keeps the previous board entry', async () => {
    const { env, store } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
    await primeCache(store, 'a.dev', 3 * HOUR_MS, 50);
    const { step } = makeStep();
    const sent: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : String(input);
      sent.push(url);
      return new Response(null, { status: 301, headers: { location: url.replace('https:', 'http:') } });
    }) as unknown as typeof fetch;
    let result: Awaited<ReturnType<typeof runWebRescore>>;
    try {
      result = await runWebRescore(env, step);
    } finally {
      globalThis.fetch = original;
    }
    expect(sent.filter((url) => url.startsWith('http:'))).toEqual([]);
    expect(result.skipped).toEqual(['a.dev']);
    const cached = (await cacheGet(env, await keyFor('https://a.dev/', SPEC_VERSION))) as CachedWebAudit;
    expect((cached.scorecard as { score: { global: number } }).score.global).toBe(50);
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    expect(board?.entries.map((e) => ({ domain: e.domain, score: e.score }))).toEqual([
      { domain: 'a.dev', score: { relative: 55, global: 50 } },
    ]);
  });
});

describe('the follow kill switch on rescore writes', () => {
  test('an absent or off switch stores follow_declarations false with an empty trail; "true" stores true', async () => {
    const stored = async (followSwitch: string | undefined) => {
      const { env } = makeEnv([seedEntry('a.dev')], { registry: MINIMAL_REGISTRY });
      if (followSwitch !== undefined) env.WEB_AUDIT_FOLLOW_ENABLED = followSwitch;
      await withStubbedFetch(() => auditDomainToCache(env, 'https://a.dev/'));
      const cached = (await cacheGet(env, await keyFor('https://a.dev/', SPEC_VERSION))) as CachedWebAudit;
      return cached.scorecard as { follow_declarations?: boolean; declared_hosts?: unknown[] };
    };
    for (const followSwitch of [undefined, 'false']) {
      const scorecard = await stored(followSwitch);
      expect({ followSwitch, follow: scorecard.follow_declarations }).toEqual({ followSwitch, follow: false });
      expect(scorecard.declared_hosts).toEqual([]);
    }
    expect((await stored('true')).follow_declarations).toBe(true);
  });
});

describe('the declared-domain budget on rescore audits', () => {
  const ENDPOINT = 'https://mcp.example.net/mcp';

  async function rescoreDeclaring(env: WebRescoreEnv): Promise<{ trail: unknown[]; sent: number }> {
    env.WEB_AUDIT_FOLLOW_ENABLED = 'true';
    const seen: Seen[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = router(
      {
        'GET https://example.com/': () => html(),
        'GET https://example.com/.well-known/ard.json': () => ardManifest(cardEntry({ data: sep2127Card(ENDPOINT) })),
      },
      seen,
    );
    try {
      await auditDomainToCache(env, 'https://example.com/');
    } finally {
      globalThis.fetch = original;
    }
    const cached = (await cacheGet(env, await keyFor('https://example.com/', SPEC_VERSION))) as CachedWebAudit;
    const trail = (cached.scorecard as { declared_hosts?: unknown[] }).declared_hosts ?? [];
    return { trail, sent: requestsTo(seen, 'mcp.example.net').length };
  }

  test("a rescore audit reserves one unit of each declared domain's hour", async () => {
    const { env } = makeEnv([seedEntry('example.com')], { registry: MINIMAL_REGISTRY });
    const { kv, map } = makeKv();
    env.SCORE_KV = kv;
    const { sent } = await rescoreDeclaring(env);
    const prefix = await budgetKeyPrefix('example.net');
    expect([...map.entries()].filter(([key]) => key.startsWith(prefix)).map(([, units]) => units)).toEqual(['1']);
    expect(sent).toBeGreaterThan(0);
  });

  test('a rescore audit sends nothing to a declared domain over its burst floor', async () => {
    const { env } = makeEnv([seedEntry('example.com')], { registry: MINIMAL_REGISTRY });
    env.WEB_AUDIT_DOMAIN_LIMITER = memoryRateLimit(0);
    const { trail, sent } = await rescoreDeclaring(env);
    expect(trail[0]).toMatchObject({ outcome: 'budget-exceeded', cause: 'domain-budget' });
    expect(sent).toBe(0);
  });
});

describe("a declared domain's spent hourly budget on the reflow", () => {
  const SPENT = 'https://mcp.spent.example/mcp';
  const ROOM = 'https://mcp.room.example/mcp';

  type Reflow = {
    /** The MCP endpoints the seed's ARD manifest declares, in order. */
    endpoints?: string[];
    routes?: Record<string, Route>;
    /** The age of the seed's saved scorecard; none is saved when absent. */
    savedAgoMs?: number;
    /** Every read of the seed's saved scorecard fails. */
    unreadable?: boolean;
  };

  // One forced reflow of the seed with spent.example's hour spent.
  async function reflowSpent(opts: Reflow = {}) {
    const { env, store } = makeEnv([seedEntry('example.com')], { registry: followRegistry() });
    env.WEB_AUDIT_FOLLOW_ENABLED = 'true';
    const hour = Math.floor(Date.now() / HOUR_MS);
    const spent = await budgetKeyPrefix('spent.example');
    const { kv } = makeKv({
      'web_rescore:registry_fp': 'OLD',
      [`${spent}${hour}`]: '9999',
      [`${spent}${hour + 1}`]: '9999',
    });
    env.SCORE_KV = kv;
    if (opts.savedAgoMs !== undefined) await primeCache(store, 'example.com', opts.savedAgoMs, 40);
    const key = await keyFor('https://example.com/', SPEC_VERSION);
    const saved = store.get(key);
    if (opts.unreadable) {
      const bucket = env.SCORE_CACHE;
      const get = bucket.get.bind(bucket);
      bucket.get = ((k: string, ...rest: Parameters<R2Bucket['get']> extends [string, ...infer R] ? R : never) =>
        k === key
          ? Promise.reject(new Error('We encountered an internal error.'))
          : get(k, ...rest)) as R2Bucket['get'];
    }
    const seen: Seen[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = router(
      {
        'GET https://example.com/': () => html(),
        'GET https://example.com/.well-known/ard.json': () =>
          ardManifest(...(opts.endpoints ?? [SPENT, ROOM]).map((url) => cardEntry({ data: sep2127Card(url) }))),
        ...opts.routes,
      },
      seen,
    );
    const logs = captureLogs();
    try {
      const result = await runWebRescore(env, makeRetryingStep(), { fingerprint: async () => 'NEW' });
      const stored = store.get(key);
      const scorecard =
        stored === undefined ? null : ((JSON.parse(stored) as CachedWebAudit).scorecard as WebScorecard);
      return {
        audited: result.audited,
        skipped: result.skipped,
        kept: stored === saved,
        trail: scorecard?.declared_hosts?.map((e) => [e.url, e.outcome, e.cause]) ?? null,
        roomProbed: wireProbesTo(seen, 'mcp.room.example').length > 0,
      };
    } finally {
      logs.restore();
      globalThis.fetch = original;
    }
  }

  test('a seed with no saved scorecard is saved as any audit, so it is not left off the board', async () => {
    const { audited, skipped, trail } = await reflowSpent();
    expect({ audited, skipped }).toEqual({ audited: ['example.com'], skipped: [] });
    expect(trail).toEqual([
      [SPENT, 'budget-exceeded', 'domain-budget'],
      [ROOM, 'reciprocity-refused', undefined],
    ]);
  });

  test('a refused endpoint behind one that did not confirm decided the rows, so the seed is skipped', async () => {
    const { audited, skipped, kept, roomProbed } = await reflowSpent({ endpoints: [ROOM, SPENT], savedAgoMs: 60_000 });
    expect({ audited, skipped, kept, roomProbed }).toEqual({
      audited: [],
      skipped: ['example.com'],
      kept: true,
      roomProbed: false,
    });
  });

  test('a refused endpoint in front of one admitted in its place decided the rows, so the seed is skipped', async () => {
    const { audited, skipped, kept, roomProbed } = await reflowSpent({
      endpoints: [SPENT, ROOM],
      routes: { [`GET ${ROOM}/server-card`]: () => cardDocument(sep2127Card(ROOM)) },
      savedAgoMs: 60_000,
    });
    expect({ audited, skipped, kept, roomProbed }).toEqual({
      audited: [],
      skipped: ['example.com'],
      kept: true,
      roomProbed: true,
    });
  });

  test('a saved scorecard stands for a day: one 23 hours old is kept, one 25 hours old is replaced', async () => {
    const run = async (hoursAgo: number) => {
      const { audited, skipped, kept } = await reflowSpent({ savedAgoMs: hoursAgo * HOUR_MS });
      return { audited, skipped, kept };
    };
    expect({ 23: await run(23), 25: await run(25) }).toEqual({
      23: { audited: [], skipped: ['example.com'], kept: true },
      25: { audited: ['example.com'], skipped: [], kept: false },
    });
  });

  test('a young seed a reflow deferred is audited by the next trigger once its declared domain has room', async () => {
    const { env, store } = makeEnv([seedEntry('example.com')], { registry: followRegistry() });
    env.WEB_AUDIT_FOLLOW_ENABLED = 'true';
    const hour = Math.floor(Date.now() / HOUR_MS);
    const spent = await budgetKeyPrefix('spent.example');
    const spentKeys = [`${spent}${hour}`, `${spent}${hour + 1}`];
    const { kv, map } = makeKv({
      'web_rescore:registry_fp': 'OLD',
      ...Object.fromEntries(spentKeys.map((key) => [key, '9999'])),
    });
    env.SCORE_KV = kv;
    await primeCache(store, 'example.com', 60_000, 40);
    const original = globalThis.fetch;
    globalThis.fetch = router(
      {
        'GET https://example.com/': () => html(),
        'GET https://example.com/.well-known/ard.json': () =>
          ardManifest(cardEntry({ data: sep2127Card(SPENT) }), cardEntry({ data: sep2127Card(ROOM) })),
      },
      [],
    );
    const logs = captureLogs();
    const runs: Array<{ audited: string[]; skipped: string[] }> = [];
    try {
      const { audited, skipped } = await runWebRescore(env, makeRetryingStep());
      runs.push({ audited, skipped });
      for (const key of spentKeys) map.delete(key);
      const next = await runWebRescore(env, makeRetryingStep());
      runs.push({ audited: next.audited, skipped: next.skipped });
    } finally {
      logs.restore();
      globalThis.fetch = original;
    }
    expect(runs).toEqual([
      { audited: [], skipped: ['example.com'] },
      { audited: ['example.com'], skipped: [] },
    ]);
    const cached = (await cacheGet(env, await keyFor('https://example.com/', SPEC_VERSION))) as CachedWebAudit;
    expect((cached.scorecard as { registry_fingerprint?: string }).registry_fingerprint).toBe(
      await registryFingerprintPrefix(followRegistry()),
    );
  });

  test('a seed whose saved scorecard the store cannot read is skipped, and nothing is written', async () => {
    const { audited, skipped, kept } = await reflowSpent({ savedAgoMs: 60_000, unreadable: true });
    expect({ audited, skipped, kept }).toEqual({ audited: [], skipped: ['example.com'], kept: true });
  });

  test('the seed is skipped on its one audit, keeps its saved scorecard, and charges its other domain once', async () => {
    const { env, store } = makeEnv([seedEntry('example.com')], { registry: followRegistry() });
    env.WEB_AUDIT_FOLLOW_ENABLED = 'true';
    const hour = Math.floor(Date.now() / HOUR_MS);
    const spent = await budgetKeyPrefix('spent.example');
    const { kv, map } = makeKv({
      'web_rescore:registry_fp': 'OLD',
      [`${spent}${hour}`]: '9999',
      [`${spent}${hour + 1}`]: '9999',
    });
    env.SCORE_KV = kv;
    await primeCache(store, 'example.com', 60_000, 40);
    const key = await keyFor('https://example.com/', SPEC_VERSION);
    const saved = store.get(key);

    const original = globalThis.fetch;
    globalThis.fetch = router(
      {
        'GET https://example.com/': () => html(),
        'GET https://example.com/.well-known/ard.json': () =>
          ardManifest(cardEntry({ data: sep2127Card(SPENT) }), cardEntry({ data: sep2127Card(ROOM) })),
      },
      [],
    );
    const logs = captureLogs();
    let result: Awaited<ReturnType<typeof runWebRescore>>;
    try {
      result = await runWebRescore(env, makeRetryingStep(), { fingerprint: async () => 'NEW' });
    } finally {
      logs.restore();
      globalThis.fetch = original;
    }

    expect({ audited: result.audited, skipped: result.skipped }).toEqual({ audited: [], skipped: ['example.com'] });
    expect(store.get(key)).toBe(saved);
    const records = logs.records.map((r) => r.record);
    expect(records.filter((r) => r.scope === 'web-audit.run')).toHaveLength(1);
    expect(records.filter((r) => r.scope === 'web-rescore')).toEqual([
      { scope: 'web-rescore', domain: 'example.com', cause: 'domain-budget' },
    ]);
    const room = await budgetKeyPrefix('room.example');
    expect([...map.entries()].filter(([k]) => k.startsWith(room)).map(([, units]) => units)).toEqual(['1']);
  });
});

describe('rebuildWebAggregates', () => {
  test('a seeded domain with no cached entry is omitted, not fatal', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('never-scored.dev')]);
    await cachePut(env, 'https://a.dev/', scorecardFor('a.dev', 70), SPEC_VERSION);
    const result = await rebuildWebAggregates(env, SPEC_VERSION);
    expect(result).toEqual({ seeded: 2, scored: 1, wrote: true });
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    expect(board?.entries.map((e) => e.domain)).toEqual(['a.dev']);
  });

  test('a seeded domain whose cached scorecard ran from a local vantage is left off the board', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('local.dev'), seedEntry('unstamped.dev')]);
    await cachePut(
      env,
      'https://a.dev/',
      { ...scorecardFor('a.dev', 70), vantage: { network: 'public', credentialed: false } },
      SPEC_VERSION,
    );
    await cachePut(
      env,
      'https://local.dev/',
      { ...scorecardFor('local.dev', 90), vantage: { network: 'local', credentialed: true } },
      SPEC_VERSION,
    );
    await cachePut(env, 'https://unstamped.dev/', scorecardFor('unstamped.dev', 60), SPEC_VERSION);
    await rebuildWebAggregates(env, SPEC_VERSION);
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    expect(board?.entries.map((e) => e.domain)).toEqual(['a.dev', 'unstamped.dev']);
  });

  test('a seeded domain whose entry R2 cannot read keeps the row the stored board gives it, with the seed fields', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev')]);
    await cachePut(env, 'https://a.dev/', scorecardFor('a.dev', 70), SPEC_VERSION);
    await cachePut(env, 'https://b.dev/', scorecardFor('b.dev', 60), SPEC_VERSION);
    await rebuildWebAggregates(env, SPEC_VERSION);
    const built = (await getAggregate(env, 'leaderboard', SPEC_VERSION))?.entries ?? [];
    const storedScore = { score_pct: 40, score: { relative: 40, global: 35 } };
    const stored = built.map((e) =>
      e.domain === 'b.dev'
        ? { ...e, ...storedScore, url: 'https://old.b.dev/', name: 'old name', description: 'old description' }
        : e,
    );
    await putAggregate(env, 'leaderboard', stored, SPEC_VERSION);

    const unreadable = await keyFor('https://b.dev/', SPEC_VERSION);
    const realGet = env.SCORE_CACHE.get.bind(env.SCORE_CACHE);
    env.SCORE_CACHE.get = (async (key: string) => {
      if (key === unreadable) throw new Error('get: We encountered an internal error. Please try again. (10001)');
      return realGet(key);
    }) as R2Bucket['get'];
    const logs = captureLogs();
    try {
      await rebuildWebAggregates(env, SPEC_VERSION);
    } finally {
      logs.restore();
      env.SCORE_CACHE.get = realGet as R2Bucket['get'];
    }

    const after = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    expect(after?.entries).toEqual(built.map((e) => (e.domain === 'b.dev' ? { ...e, ...storedScore } : e)));
  });

  test("each row carries its record's scored_at, and an unreadable record's row keeps the stored one", async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev')]);
    await cachePut(env, 'https://a.dev/', scorecardFor('a.dev', 70), SPEC_VERSION, '2026-11-01T10:00:00.000Z');
    await cachePut(env, 'https://b.dev/', scorecardFor('b.dev', 60), SPEC_VERSION, '2026-11-02T10:00:00.000Z');
    await rebuildWebAggregates(env, SPEC_VERSION);
    const built = (await getAggregate(env, 'leaderboard', SPEC_VERSION))?.entries ?? [];
    const scoredAt = (entries: typeof built) => Object.fromEntries(entries.map((e) => [e.domain, e.scored_at]));
    expect(scoredAt(built)).toEqual({ 'a.dev': '2026-11-01T10:00:00.000Z', 'b.dev': '2026-11-02T10:00:00.000Z' });

    const stored = built.map((e) => (e.domain === 'b.dev' ? { ...e, scored_at: '2026-10-15T08:00:00.000Z' } : e));
    await putAggregate(env, 'leaderboard', stored, SPEC_VERSION);
    const unreadable = await keyFor('https://b.dev/', SPEC_VERSION);
    const realGet = env.SCORE_CACHE.get.bind(env.SCORE_CACHE);
    env.SCORE_CACHE.get = (async (key: string) => {
      if (key === unreadable) throw new Error('get: We encountered an internal error. Please try again. (10001)');
      return realGet(key);
    }) as R2Bucket['get'];
    const logs = captureLogs();
    try {
      await rebuildWebAggregates(env, SPEC_VERSION);
    } finally {
      logs.restore();
      env.SCORE_CACHE.get = realGet as R2Bucket['get'];
    }
    const after = (await getAggregate(env, 'leaderboard', SPEC_VERSION))?.entries ?? [];
    expect(scoredAt(after)).toEqual({ 'a.dev': '2026-11-01T10:00:00.000Z', 'b.dev': '2026-10-15T08:00:00.000Z' });
  });

  test('a record stored without a scored_at gives its row none', async () => {
    const { env, store } = makeEnv([seedEntry('a.dev'), seedEntry('legacy.dev')]);
    await cachePut(env, 'https://a.dev/', scorecardFor('a.dev', 70), SPEC_VERSION, '2026-11-01T10:00:00.000Z');
    const legacy: CachedWebAudit = {
      spec_version: SPEC_VERSION,
      target_url: 'https://legacy.dev/',
      scorecard: scorecardFor('legacy.dev', 60),
    };
    store.set(await keyFor('https://legacy.dev/', SPEC_VERSION), JSON.stringify(legacy));
    await rebuildWebAggregates(env, SPEC_VERSION);
    const rows = (await getAggregate(env, 'leaderboard-frontpage', SPEC_VERSION))?.entries ?? [];
    expect(rows.map((e) => [e.domain, Object.hasOwn(e, 'scored_at'), e.scored_at])).toEqual([
      ['a.dev', true, '2026-11-01T10:00:00.000Z'],
      ['legacy.dev', false, undefined],
    ]);
  });

  test('an empty seed writes empty aggregates (cold-start shape, not an error)', async () => {
    const { env } = makeEnv([]);
    await rebuildWebAggregates(env, SPEC_VERSION);
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    expect(board?.entries).toEqual([]);
  });

  test('/web ranks by global; the homepage pane ranks by site score (relative)', async () => {
    const { env } = makeEnv([seedEntry('a.dev'), seedEntry('b.dev')]);
    // b leads on global, a leads on relative — the two boards disagree on order.
    await cachePut(env, 'https://a.dev/', scorecardFor('a.dev', 60, 90), SPEC_VERSION);
    await cachePut(env, 'https://b.dev/', scorecardFor('b.dev', 80, 70), SPEC_VERSION);
    await rebuildWebAggregates(env, SPEC_VERSION);
    const board = await getAggregate(env, 'leaderboard', SPEC_VERSION);
    const frontpage = await getAggregate(env, 'leaderboard-frontpage', SPEC_VERSION);
    expect(board?.entries.map((e) => e.domain)).toEqual(['b.dev', 'a.dev']);
    expect(frontpage?.entries.map((e) => e.domain)).toEqual(['a.dev', 'b.dev']);
  });

  test('anc.dev always appears in the homepage pane, in score order, even when low-scoring', async () => {
    const highs = ['x1.dev', 'x2.dev', 'x3.dev', 'x4.dev', 'x5.dev'];
    const { env } = makeEnv([...highs.map(seedEntry), seedEntry('anc.dev')]);
    for (const [i, d] of highs.entries()) {
      await cachePut(env, `https://${d}/`, scorecardFor(d, 90 - i, 90 - i), SPEC_VERSION);
    }
    await cachePut(env, 'https://anc.dev/', scorecardFor('anc.dev', 10, 10), SPEC_VERSION);
    await rebuildWebAggregates(env, SPEC_VERSION);
    const frontpage = await getAggregate(env, 'leaderboard-frontpage', SPEC_VERSION);
    const domains = frontpage?.entries.map((e) => e.domain) ?? [];
    expect(domains).toHaveLength(5);
    expect(domains).toContain('anc.dev');
    expect(domains[domains.length - 1]).toBe('anc.dev'); // lowest score sorts last
  });
});

describe('WebRescoreWorkflow entrypoint', () => {
  test('run drives the same body: seed steps then the rebuild barrier', async () => {
    const { env } = makeEnv([seedEntry('a.dev')]);
    // The bun-test cloudflare:workers shim constructs with (ctx, env).
    const wf = new WebRescoreWorkflow({} as ExecutionContext, env);
    const { step, names } = makeStep();
    // Real audit would hit the network; the entrypoint path is exercised
    // with the seed load + rebuild only by letting the audit step fail.
    const result = (await wf.run(
      { payload: {}, timestamp: new Date(), instanceId: 'test' } as never,
      step as never,
    )) as {
      audited: string[];
      skipped: string[];
    };
    expect(result.skipped).toEqual(['a.dev']);
    expect(names).toEqual(['load-seed', 'select:0', 'audit:a.dev', 'rebuild:0', 'select:1']);
  });
});
