// Regression guards on wrangler.jsonc shape.
//
// Driven by docs/solutions/integration-issues/wrangler-routes-inheritance-
// staging-custom-domain-drift-2026-05-15.md:
//
//   Wrangler's `routes`, `triggers`, `route`, and `assets` are INHERITABLE
//   keys. If env.<env-name> doesn't override them explicitly, the env block
//   silently inherits whatever is at top level. For an account-scoped
//   resource like a Custom Domain (which only one Worker can own), that
//   silent inheritance moves ownership on every deploy. For two weeks
//   `wrangler deploy --env staging` was silently re-binding `anc.dev` to
//   the staging Worker on every dev merge.
//
// The fix is `env.staging.routes: []` and `env.staging.triggers:
// { crons: [] }`. Removing either silently brings the bug back, so this
// test asserts they are present + correctly shaped, and gates against
// adding `route` (singular) or `assets` at the top level without a matching
// staging override.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALERT_SENDER_EMAIL, OPERATOR_CONTACT_EMAIL, SUPPORT_CONTACT_EMAIL } from '../src/shared/operator-contact';
import {
  AUDIT_LIMIT_REQUESTS,
  READ_LIMIT_REQUESTS,
  READ_LIMIT_WINDOW_SECONDS,
  WEB_AUDIT_HOURLY_REQUESTS,
} from '../src/worker/mcp/instructions';
import { OG_RENDERED_MAX_ATTEMPTS, OG_RENDERED_PURGE_TAG_LIMIT } from '../src/worker/og/rendered-consumer';

const WRANGLER_PATH = join(import.meta.dir, '..', 'wrangler.jsonc');

function loadWranglerConfig(): Record<string, unknown> {
  const raw = readFileSync(WRANGLER_PATH, 'utf8');
  // Strip JSONC comments + trailing commas before parsing.
  const stripped = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped) as Record<string, unknown>;
}

function getStagingEnv(config: Record<string, unknown>): Record<string, unknown> {
  const env = config.env as Record<string, unknown> | undefined;
  expect(env).toBeDefined();
  const staging = env?.staging as Record<string, unknown> | undefined;
  if (!staging) throw new Error('env.staging missing from wrangler.jsonc');
  return staging;
}

describe('wrangler.jsonc — inherited-property overrides (anc.dev routing-drift regression)', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('compatibility_flags carries enable_request_signal (the request abort signal a streaming relay observes)', () => {
    const flags = config.compatibility_flags as string[];
    expect(flags).toContain('enable_request_signal');
    // compatibility_flags is inheritable; a staging override must not drop it.
    const stagingFlags = staging.compatibility_flags as string[] | undefined;
    if (stagingFlags) expect(stagingFlags).toContain('enable_request_signal');
  });

  test('env.staging.routes is explicitly set to an empty array (prevents anc.dev inheritance)', () => {
    expect(staging.routes).toBeDefined();
    expect(Array.isArray(staging.routes)).toBe(true);
    expect((staging.routes as unknown[]).length).toBe(0);
  });

  test('env.staging.triggers.crons is an explicit override that matches the top-level schedules', () => {
    // `triggers` is inheritable, so staging must state its crons
    // deliberately. Both envs run the same weekly web-rescore + daily
    // lake-freshness schedules; a staging block that silently drops the
    // override would re-inherit whatever top level says, and a divergent
    // schedule would mean soak no longer exercises the production path.
    expect(staging.triggers).toBeDefined();
    const stagingCrons = (staging.triggers as Record<string, unknown>).crons;
    const topCrons = (config.triggers as Record<string, unknown>).crons;
    expect(Array.isArray(stagingCrons)).toBe(true);
    expect(stagingCrons).toEqual(['0 9 * * SUN', '0 6 * * *']);
    expect(topCrons).toEqual(['0 9 * * SUN', '0 6 * * *']);
  });

  test('both envs declare the WEB_RESCORE_WORKFLOW binding with distinct account-scoped names', () => {
    // `workflows` is non-inheritable per env; a missing staging block
    // makes the staging scheduled() handler throw on its first tick.
    // Workflow names are account-scoped, so the two Workers cannot share
    // one name.
    const topWorkflows = config.workflows as Array<Record<string, unknown>>;
    const stagingWorkflows = staging.workflows as Array<Record<string, unknown>>;
    expect(topWorkflows).toBeDefined();
    expect(stagingWorkflows).toBeDefined();
    const top = topWorkflows.find((w) => w.binding === 'WEB_RESCORE_WORKFLOW');
    const stg = stagingWorkflows.find((w) => w.binding === 'WEB_RESCORE_WORKFLOW');
    expect(top?.class_name).toBe('WebRescoreWorkflow');
    expect(stg?.class_name).toBe('WebRescoreWorkflow');
    expect(top?.name).toBeDefined();
    expect(stg?.name).toBeDefined();
    expect(top?.name).not.toBe(stg?.name);
  });

  test('top-level routes binds anc.dev + www.anc.dev as custom domains (the canary value)', () => {
    // Both apex and www are required so a regression that drops either
    // surface (or a future edit that loses the custom_domain flag,
    // re-enabling the .workers.dev URL leak) is loud. Per-entry asserts
    // pin shape; set-equality on patterns means order doesn't matter.
    expect(Array.isArray(config.routes)).toBe(true);
    const routes = config.routes as Array<Record<string, unknown>>;
    expect(routes.length).toBe(2);
    for (const route of routes) {
      expect(route.custom_domain).toBe(true);
    }
    const patterns = routes.map((r) => r.pattern).sort();
    expect(patterns).toEqual(['anc.dev', 'www.anc.dev']);
  });

  test('every request reaches the Worker before the asset layer, so www.anc.dev redirects static paths too', () => {
    const assets = config.assets as Record<string, unknown> | undefined;
    expect(assets?.run_worker_first).toBe(true);
  });

  test('top-level `route` singular is NOT used (same hazard shape as `routes`; staging would inherit silently)', () => {
    // The Wrangler config supports both `route` (single) and `routes`
    // (array). Both are inheritable. If a future PR ever switches to the
    // singular form without also overriding it under env.staging, the
    // routing-drift class re-emerges. We commit to the plural form
    // (already overridden under env.staging) and reject the singular.
    expect(config.route).toBeUndefined();
  });

  test('top-level `assets` is set; env.staging must inherit OR override but never disagree silently', () => {
    // `assets` is inheritable. If env.staging adds its own `assets` block
    // that points at a DIFFERENT directory or DIFFERENT binding, that's
    // probably a bug — assets are runtime resources that should match
    // across envs. If it's identical, we tolerate the redundancy.
    expect(config.assets).toBeDefined();
    if (staging.assets) {
      expect(staging.assets).toEqual(config.assets as Record<string, unknown>);
    }
  });
});

describe('wrangler.jsonc — env.staging mirrors required non-inheritable bindings', () => {
  // These bindings are NOT inheritable (per spike 01: containers,
  // durable_objects, migrations, ratelimits, r2_buckets, kv_namespaces).
  // Every binding the live-scoring handler reads MUST appear under
  // env.staging or the staging Worker fails at first /api/score request.

  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('env.staging.kv_namespaces declares the SCORE_KV binding', () => {
    expect(staging.kv_namespaces).toBeDefined();
    const bindings = (staging.kv_namespaces as Array<Record<string, unknown>>).map((b) => b.binding);
    expect(bindings).toContain('SCORE_KV');
  });

  test('every limiter and KV binding the admission helper reads exists in both environments', () => {
    const limiterNames = (list: unknown) => (list as Array<Record<string, unknown>>).map((r) => r.name);
    const kvNames = (list: unknown) => (list as Array<Record<string, unknown>>).map((b) => b.binding);
    for (const env of [config, staging]) {
      const limiters = limiterNames(env.ratelimits);
      for (const name of ['SCORE_LIMITER', 'SCORE_LIMITER_IP', 'WEB_AUDIT_LIMITER', 'WEB_AUDIT_LIMITER_IP']) {
        expect(limiters).toContain(name);
      }
      expect(kvNames(env.kv_namespaces)).toContain('SCORE_KV');
    }
  });

  test('env.staging.ratelimits declares both SCORE_LIMITER and SCORE_LIMITER_IP', () => {
    expect(staging.ratelimits).toBeDefined();
    const names = (staging.ratelimits as Array<Record<string, unknown>>).map((r) => r.name);
    expect(names).toContain('SCORE_LIMITER');
    expect(names).toContain('SCORE_LIMITER_IP');
  });

  // env.<env> ratelimits is replace-not-merge, so the web-audit pair must be
  // mirrored into staging or it inherits nothing and the fresh path throws.
  test('web-audit limiter pair is present with matching shapes in both prod and staging', () => {
    const shapeOf = (list: unknown, name: string) =>
      (list as Array<Record<string, unknown>>).find((r) => r.name === name)?.simple as
        | { limit: number; period: number }
        | undefined;
    for (const list of [config.ratelimits, staging.ratelimits]) {
      const names = (list as Array<Record<string, unknown>>).map((r) => r.name);
      expect(names).toContain('WEB_AUDIT_LIMITER');
      expect(names).toContain('WEB_AUDIT_LIMITER_IP');
      expect(shapeOf(list, 'WEB_AUDIT_LIMITER')).toEqual({ limit: 10, period: 60 });
      expect(shapeOf(list, 'WEB_AUDIT_LIMITER_IP')).toEqual({ limit: 30, period: 60 });
    }
  });

  // The guide and the handshake instructions state these figures, and each audit tool's burst equals its hourly ceiling.
  test('the burst limits the MCP guide quotes are the ones both environments bind', () => {
    const shapeOf = (list: unknown, name: string) =>
      (list as Array<Record<string, unknown>>).find((r) => r.name === name)?.simple as
        | { limit: number; period: number }
        | undefined;
    for (const list of [config.ratelimits, staging.ratelimits]) {
      expect(shapeOf(list, 'MCP_LIMITER')).toEqual({ limit: READ_LIMIT_REQUESTS, period: READ_LIMIT_WINDOW_SECONDS });
      expect(shapeOf(list, 'MCP_AUDIT_LIMITER')).toEqual({
        limit: AUDIT_LIMIT_REQUESTS,
        period: READ_LIMIT_WINDOW_SECONDS,
      });
      expect(shapeOf(list, 'WEB_AUDIT_LIMITER_IP')).toEqual({
        limit: WEB_AUDIT_HOURLY_REQUESTS,
        period: READ_LIMIT_WINDOW_SECONDS,
      });
    }
  });

  test('the declared-domain burst floor is bound in both environments, each on its own namespace', () => {
    const entryOf = (list: unknown) =>
      (list as Array<Record<string, unknown>>).find((r) => r.name === 'WEB_AUDIT_DOMAIN_LIMITER');
    const production = entryOf(config.ratelimits);
    const stagingEntry = entryOf(staging.ratelimits);
    for (const entry of [production, stagingEntry]) {
      expect(entry?.simple).toEqual({ limit: 10, period: 60 });
    }
    expect(production?.namespace_id).not.toBe(stagingEntry?.namespace_id);
  });

  test('env.staging.durable_objects declares the SCORE binding', () => {
    expect(staging.durable_objects).toBeDefined();
    const bindings = (
      (staging.durable_objects as Record<string, unknown>).bindings as Array<Record<string, unknown>>
    ).map((b) => b.name);
    expect(bindings).toContain('SCORE');
  });

  test('env.staging.r2_buckets declares the SCORE_CACHE binding', () => {
    expect(staging.r2_buckets).toBeDefined();
    const bindings = (staging.r2_buckets as Array<Record<string, unknown>>).map((r) => r.binding);
    expect(bindings).toContain('SCORE_CACHE');
  });
});

// Cloudflare records each environment's applied migration tags, and a deploy
// whose list is not a superset of them fails with API error 10074 on the
// real deploy; a dry run does not consult applied state. The applied
// histories are pinned here so dropping or reordering a tag fails this test
// first. Staging alone carries the two tags of its cross-migration rollback
// rehearsal (RELEASES.md); apart from those, both environments carry one list.

// An entry lists only tags a successful deploy has applied to that
// environment, never a tag added to make a config change pass.
const APPLIED_MIGRATIONS = {
  production: ['v1'],
  staging: ['v1', 'v2-drop-sandbox', 'v3-restore-sandbox', 'v4-audit-job'],
};
const STAGING_REHEARSAL_TAGS = ['v2-drop-sandbox', 'v3-restore-sandbox'];

describe('wrangler.jsonc — container scheduling', () => {
  // `unshare --net` needs CAP_SYS_ADMIN, which the durable_object scheduling
  // policy does not grant, so a run under it would fail closed.
  test('no container selects the durable_object scheduling policy', () => {
    const config = loadWranglerConfig();
    const blocks = [config, getStagingEnv(config)];
    for (const block of blocks) {
      for (const container of block.containers as Array<Record<string, unknown>>) {
        expect(container.scheduling_policy).not.toBe('durable_object');
      }
    }
  });
});

describe('wrangler.jsonc — Durable Object migrations', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);
  const tagsOf = (block: Record<string, unknown>) => (block.migrations as Array<{ tag: string }>).map((m) => m.tag);

  test('each environment extends the tags already applied to it', () => {
    expect(tagsOf(config).slice(0, APPLIED_MIGRATIONS.production.length)).toEqual(APPLIED_MIGRATIONS.production);
    expect(tagsOf(staging).slice(0, APPLIED_MIGRATIONS.staging.length)).toEqual(APPLIED_MIGRATIONS.staging);
  });

  test('apart from the staging rehearsal tags, both environments carry the same tag list', () => {
    expect(tagsOf(staging).filter((tag) => !STAGING_REHEARSAL_TAGS.includes(tag))).toEqual(tagsOf(config));
  });

  test('both environments create AuditJob as a SQLite class and bind it as AUDIT_JOB', () => {
    for (const block of [config, staging]) {
      const migration = (block.migrations as Array<Record<string, unknown>>).find((m) => m.tag === 'v4-audit-job');
      expect(migration?.new_sqlite_classes).toEqual(['AuditJob']);
      const bindings = (block.durable_objects as { bindings: Array<Record<string, unknown>> }).bindings;
      expect(bindings).toContainEqual({ name: 'AUDIT_JOB', class_name: 'AuditJob' });
    }
  });

  test('both environments create ViewTally as a SQLite class and bind it as VIEW_TALLY', () => {
    for (const block of [config, staging]) {
      const migrations = block.migrations as Array<Record<string, unknown>>;
      expect(migrations.at(-1)).toEqual({ tag: 'v5-view-tally', new_sqlite_classes: ['ViewTally'] });
      const bindings = (block.durable_objects as { bindings: Array<Record<string, unknown>> }).bindings;
      expect(bindings).toContainEqual({ name: 'VIEW_TALLY', class_name: 'ViewTally' });
    }
  });
});

// ---------------------------------------------------------------------------
// Analytics Engine bindings (plan U10)
// ---------------------------------------------------------------------------

// The SCORE_TELEMETRY binding is non-inheritable per env, so both top-level
// (prod) and env.staging must declare it. Each env writes to a DISTINCT
// dataset so staging traffic doesn't pollute prod aggregates — a future
// refactor that merges both onto one dataset would silently corrupt every
// canonical query in docs/runbooks/live-scoring-analytics.md. This guard
// fires loudly if either pin moves.

describe('wrangler.jsonc — analytics_engine_datasets bindings (plan U10)', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('top-level declares the SCORE_TELEMETRY binding against anc_live_score_prod', () => {
    expect(config.analytics_engine_datasets).toBeDefined();
    const ae = config.analytics_engine_datasets as Array<Record<string, unknown>>;
    const score = ae.find((b) => b.binding === 'SCORE_TELEMETRY');
    expect(score).toBeDefined();
    expect(score?.dataset).toBe('anc_live_score_prod');
  });

  test('env.staging declares the SCORE_TELEMETRY binding against anc_live_score_staging', () => {
    expect(staging.analytics_engine_datasets).toBeDefined();
    const ae = staging.analytics_engine_datasets as Array<Record<string, unknown>>;
    const score = ae.find((b) => b.binding === 'SCORE_TELEMETRY');
    expect(score).toBeDefined();
    expect(score?.dataset).toBe('anc_live_score_staging');
  });

  test('prod and staging point at DISTINCT datasets (no accidental merge)', () => {
    const prodAe = config.analytics_engine_datasets as Array<Record<string, unknown>>;
    const stagingAe = staging.analytics_engine_datasets as Array<Record<string, unknown>>;
    const prodDataset = prodAe.find((b) => b.binding === 'SCORE_TELEMETRY')?.dataset;
    const stagingDataset = stagingAe.find((b) => b.binding === 'SCORE_TELEMETRY')?.dataset;
    expect(prodDataset).toBeDefined();
    expect(stagingDataset).toBeDefined();
    expect(prodDataset).not.toBe(stagingDataset);
  });
});

// ---------------------------------------------------------------------------
// Telemetry-lake R2 bindings + Logpush opt-in (telemetry plan U1)
// ---------------------------------------------------------------------------

// The TELEMETRY_LAKE binding is non-inheritable per env, so both top-level
// (prod) and env.staging must declare it. Each env points at a DISTINCT
// bucket so staging traffic never lands in the permanent production lake —
// and the dedicated bucket pair keeps the lake's lifecycle and credentials
// isolated from anc-score-cache's prefix-scoped expiry rules. This guard
// fires loudly if either pin moves.

describe('wrangler.jsonc — TELEMETRY_LAKE R2 bindings (telemetry plan U1)', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('top-level r2_buckets declares the TELEMETRY_LAKE binding against anc-telemetry-lake', () => {
    expect(config.r2_buckets).toBeDefined();
    const buckets = config.r2_buckets as Array<Record<string, unknown>>;
    const lake = buckets.find((b) => b.binding === 'TELEMETRY_LAKE');
    expect(lake).toBeDefined();
    expect(lake?.bucket_name).toBe('anc-telemetry-lake');
  });

  test('env.staging.r2_buckets declares the TELEMETRY_LAKE binding against anc-telemetry-lake-staging', () => {
    expect(staging.r2_buckets).toBeDefined();
    const buckets = staging.r2_buckets as Array<Record<string, unknown>>;
    const lake = buckets.find((b) => b.binding === 'TELEMETRY_LAKE');
    expect(lake).toBeDefined();
    expect(lake?.bucket_name).toBe('anc-telemetry-lake-staging');
  });

  test('prod and staging point at DISTINCT lake buckets (no accidental merge)', () => {
    const prodBuckets = config.r2_buckets as Array<Record<string, unknown>>;
    const stagingBuckets = staging.r2_buckets as Array<Record<string, unknown>>;
    const prodBucket = prodBuckets.find((b) => b.binding === 'TELEMETRY_LAKE')?.bucket_name;
    const stagingBucket = stagingBuckets.find((b) => b.binding === 'TELEMETRY_LAKE')?.bucket_name;
    expect(prodBucket).toBeDefined();
    expect(stagingBucket).toBeDefined();
    expect(prodBucket).not.toBe(stagingBucket);
  });
});

// Script-level Logpush opt-in: without `logpush: true` the
// workers-trace-events dataset receives nothing from the script, and the
// whole lake export chain (Logpush → Pipelines → Iceberg) goes dark with
// no error anywhere. `logpush` is an inheritable key; this repo states
// inheritable keys explicitly under env.staging, so both blocks are pinned.

describe('wrangler.jsonc — script-level logpush opt-in (telemetry plan U1)', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('top-level declares logpush: true', () => {
    expect(config.logpush, 'top-level logpush').toBe(true);
  });

  test('env.staging restates logpush: true explicitly', () => {
    expect(staging.logpush, 'env.staging logpush').toBe(true);
  });
});

// ---------------------------------------------------------------------------
// R2 score-cache lifecycle documentation drift (plan U7)
// ---------------------------------------------------------------------------

// The 7-day TTL on the SCORE_CACHE bucket lives as an R2 bucket lifecycle
// rule, NOT in wrangler.jsonc — R2 lifecycle isn't a wrangler-config
// surface yet. The setup commands live in RELEASES.md so a fresh bucket
// recreate doesn't lose the TTL. Drift on that documentation is silent:
// a future R2 bucket recreate could ship without the lifecycle rule, and
// the cache would grow forever. This test asserts the literal commands
// are present so removal forces a deliberate update.

describe('RELEASES.md — R2 score-cache lifecycle setup commands (plan U7)', () => {
  const releasesPath = join(import.meta.dir, '..', 'RELEASES.md');
  const releases = readFileSync(releasesPath, 'utf8');

  test('documents the 7-day lifecycle command for the prod bucket', () => {
    // Positional args: bucket, rule-name, prefix. Flag: --expire-days.
    // Earlier docs shipped `--prefix scores/ --expiration-days 7`, which
    // wrangler 4.x rejects (Unknown arguments). The drift-guard pins the
    // correct shape so the regression class can't re-emerge silently.
    expect(releases).toMatch(
      /wrangler r2 bucket lifecycle add anc-score-cache scores-7day-ttl scores\/ --expire-days 7/,
    );
  });

  test('documents the 7-day lifecycle command for the staging bucket', () => {
    expect(releases).toMatch(
      /wrangler r2 bucket lifecycle add anc-score-cache-staging scores-7day-ttl scores\/ --expire-days 7/,
    );
  });

  test('documents the 30-day og/ lifecycle command for both buckets', () => {
    expect(releases).toMatch(/wrangler r2 bucket lifecycle add anc-score-cache og-30day-ttl og\/ --expire-days 30/);
    expect(releases).toMatch(
      /wrangler r2 bucket lifecycle add anc-score-cache-staging og-30day-ttl og\/ --expire-days 30/,
    );
  });
});

// R2 Data Catalog enablement on the lake buckets lives in the Cloudflare
// account, NOT in wrangler.jsonc — catalog state isn't a wrangler-config
// surface. The setup commands live in RELEASES.md so a fresh bucket
// recreate doesn't lose the catalog (and with it every Iceberg table the
// pipeline sinks into). Drift on that documentation is silent, so this
// test pins the literal commands; removal forces a deliberate update.

describe('RELEASES.md — R2 telemetry-lake catalog setup commands (telemetry plan U1)', () => {
  const releasesPath = join(import.meta.dir, '..', 'RELEASES.md');
  const releases = readFileSync(releasesPath, 'utf8');

  test('documents the catalog-enable command for the prod lake bucket', () => {
    // End-of-line anchored: the prod bucket name is a prefix of the staging
    // one, so an unanchored match would pass on the staging line alone.
    expect(releases).toMatch(/^bun x wrangler r2 bucket catalog enable anc-telemetry-lake$/m);
  });

  test('documents the catalog-enable command for the staging lake bucket', () => {
    expect(releases).toMatch(/^bun x wrangler r2 bucket catalog enable anc-telemetry-lake-staging$/m);
  });
});

describe('RELEASES-RATIONALE.md — R2 score-cache key shape (plan U7)', () => {
  // The cache key prefix `scores/{binary}/{anc-version}.json` is the
  // load-bearing fact behind the lifecycle rule's `scores/` filter. The
  // rationale + key shape live in RELEASES-RATIONALE.md (RELEASES.md is the
  // runbook). If the prefix moves, the architecture doc must move with
  // it — this drift-guard makes the prefix change visible in CI.

  const architecturePath = join(import.meta.dir, '..', 'RELEASES-RATIONALE.md');
  const architecture = readFileSync(architecturePath, 'utf8');

  test('mentions the canonical cache key prefix so a future audit can grep for it', () => {
    expect(architecture).toMatch(/scores\/\{binary\}\/\{anc-version\}\.json/);
  });
});

// ---------------------------------------------------------------------------
// Workers Caching per-entrypoint map (edge HIT restore U1)
// ---------------------------------------------------------------------------

// Top-level `cache.enabled` plus an `exports` map is the skip-Worker HIT
// lever (R10 / KTD1 / KTD5). Unlisted WorkerEntrypoints inherit cache-on,
// so ContainerProxy must be opted out; Sandbox and WebRescoreWorkflow stay
// out of `type: worker` unless dry-run proves the map is exclusive.
// `cross_version_cache` stays unset so a new Worker version starts cold.
// env.staging mirrors the same map because staging is the skip-Worker proof
// surface (KTD6) and inheritable keys must be explicit in this repo.

const SITE_CACHE_EXPORT = 'Cached';

function workerExportCache(
  exportsMap: Record<string, unknown> | undefined,
  name: string,
): { type: unknown; cache: { enabled?: unknown } | undefined } {
  const entry = exportsMap?.[name] as Record<string, unknown> | undefined;
  if (!entry) throw new Error(`exports.${name} missing`);
  return {
    type: entry.type,
    cache: entry.cache as { enabled?: unknown } | undefined,
  };
}

function assertEntrypointCacheMap(block: Record<string, unknown>, label: string): void {
  const cache = block.cache as Record<string, unknown> | undefined;
  expect(cache, `${label} cache block`).toBeDefined();
  expect(cache?.enabled, `${label} cache.enabled`).toBe(true);
  expect(Object.hasOwn(cache ?? {}, 'cross_version_cache'), `${label} cache.cross_version_cache must be unset`).toBe(
    false,
  );

  const exportsMap = block.exports as Record<string, unknown> | undefined;
  expect(exportsMap, `${label} exports`).toBeDefined();

  const def = workerExportCache(exportsMap, 'default');
  expect(def.type).toBe('worker');
  expect(def.cache?.enabled, `${label} default cache`).toBe(false);

  const inner = workerExportCache(exportsMap, SITE_CACHE_EXPORT);
  expect(inner.type).toBe('worker');
  expect(inner.cache?.enabled, `${label} ${SITE_CACHE_EXPORT} cache`).toBe(true);

  const proxy = workerExportCache(exportsMap, 'ContainerProxy');
  expect(proxy.type).toBe('worker');
  expect(proxy.cache?.enabled, `${label} ContainerProxy cache`).toBe(false);

  expect(exportsMap?.Sandbox, `${label} must not list Sandbox as type: worker`).toBeUndefined();
  expect(exportsMap?.WebRescoreWorkflow, `${label} must not list WebRescoreWorkflow as type: worker`).toBeUndefined();
}

describe('wrangler.jsonc — Workers Caching per-entrypoint map (edge HIT restore U1)', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('package.json floors wrangler at 4.124.0 or later so cache.enabled is a real schema key', () => {
    const pkg = JSON.parse(readFileSync(join(import.meta.dir, '..', 'package.json'), 'utf8')) as {
      devDependencies: { wrangler: string };
    };
    const range = pkg.devDependencies.wrangler;
    const floor = range.match(/^\^(\d+\.\d+\.\d+)$/)?.[1];
    expect(floor, `wrangler range ${range} must be a caret range`).toBeDefined();
    expect(
      Bun.semver.satisfies(floor ?? '', '>=4.124.0'),
      `wrangler range ${range} must floor at 4.124.0 or later`,
    ).toBe(true);
  });

  test('top-level pins inner cache on, default and ContainerProxy cache off, cross_version_cache unset', () => {
    assertEntrypointCacheMap(config, 'top-level');
  });

  test('env.staging mirrors the same cache/exports map', () => {
    assertEntrypointCacheMap(staging, 'env.staging');
  });

  test('generated types include cache.purge on the cached entrypoint context', () => {
    const dts = readFileSync(join(import.meta.dir, '..', 'src/worker-configuration.d.ts'), 'utf8');
    const ctx = dts.match(/interface ExecutionContext(?:<[^>]*>)?\s*\{[\s\S]*?\n\}/);
    expect(ctx, 'ExecutionContext interface').toBeTruthy();
    expect(ctx?.[0]).toMatch(/cache\?: CacheContext/);
    expect(dts).toMatch(/interface CacheContext \{\s*purge\(options: CachePurgeOptions\): Promise<CachePurgeResult>;/);
  });
});

// ---------------------------------------------------------------------------
// MCP kill-switch binding shapes (plan U6)
// ---------------------------------------------------------------------------

// A Worker binding name is either a var or a secret, never both: `wrangler
// secret put` against a deployed var name fails with Cloudflare API 10053, so a
// name that drifts to a second shape breaks the operator's flip at the moment
// the runbook is being followed under pressure. `MCP_LEGACY_ENABLED` is the
// committed-var carve-out and is declared `"true"` in both blocks so the
// production sunset flip has a declared home; `MCP_ENABLED` and
// `MCP_LIVE_SCORING_ENABLED` are secret-bound, which is what buys the
// zero-deploy flip that no redeploy can clobber. These guards pin the shape in
// config so the drift is caught here rather than mid-incident.

// ---------------------------------------------------------------------------
// TELEMETRY_ENVIRONMENT var (telemetry plan U3)
// ---------------------------------------------------------------------------

// The daily lake-freshness check names its environment from this var and
// emails the operator only when it reads "production"; every other value is
// log-only, because the staging lake is legitimately quiet most days and
// routine staging alerts would train the operator to ignore the production
// key. env vars are REPLACE-not-merge, so both blocks must pin their value —
// a dropped staging entry would inherit nothing and silence the environment
// name in the status line, and a swapped value either mutes the production
// alert or floods from staging.

describe('wrangler.jsonc — TELEMETRY_ENVIRONMENT var (telemetry plan U3)', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('top-level vars declares TELEMETRY_ENVIRONMENT as the string "production"', () => {
    const vars = config.vars as Record<string, unknown> | undefined;
    expect(vars, 'top-level vars block').toBeDefined();
    expect(vars?.TELEMETRY_ENVIRONMENT).toBe('production');
  });

  test('env.staging.vars declares TELEMETRY_ENVIRONMENT as the string "staging"', () => {
    const vars = staging.vars as Record<string, unknown> | undefined;
    expect(vars, 'env.staging vars block').toBeDefined();
    expect(vars?.TELEMETRY_ENVIRONMENT).toBe('staging');
  });
});

// notifyFailure returns 'unprovisioned' when the EMAIL binding is missing,
// and logs nothing for it, so a dropped entry silences every operator alert
// without an error anywhere. send_email is non-inheritable, so each block
// declares it. The addresses come from src/shared/operator-contact.ts alone.
describe('wrangler.jsonc — operator alert email binding', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  for (const [label, block] of [
    ['top-level', config],
    ['env.staging', staging],
  ] as const) {
    test(`${label} binds send_email as EMAIL`, () => {
      const bindings = ((block.send_email ?? []) as Array<Record<string, unknown>>).map((b) => b.name);
      expect(bindings, `${label} send_email`).toEqual(['EMAIL']);
    });
  }

  // Every other test compares against these constants, so this is the one
  // place a changed address fails: the contact is published in security.txt
  // and ai.txt, and the recipient must stay a verified destination address.
  test('the shared module holds the published contact and the onboarded sender', () => {
    expect(OPERATOR_CONTACT_EMAIL).toBe('97-boss-beetle@icloud.com');
    expect(ALERT_SENDER_EMAIL).toBe('alerts@anc.dev');
    expect(SUPPORT_CONTACT_EMAIL).toBe('support@anc.dev');
  });

  test('names none of the addresses the shared module holds', () => {
    const raw = readFileSync(WRANGLER_PATH, 'utf8');
    expect(raw.includes(OPERATOR_CONTACT_EMAIL), 'wrangler.jsonc names the contact address').toBe(false);
    expect(raw.includes(ALERT_SENDER_EMAIL), 'wrangler.jsonc names the alert sender').toBe(false);
    expect(raw.includes(SUPPORT_CONTACT_EMAIL), 'wrangler.jsonc names the support address').toBe(false);
  });
});

const SECRET_BOUND_MCP_FLAGS = ['MCP_ENABLED', 'MCP_LIVE_SCORING_ENABLED'] as const;

describe('wrangler.jsonc — MCP kill-switch binding shapes (plan U6)', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('top-level vars declares MCP_LEGACY_ENABLED as the string "true"', () => {
    const vars = config.vars as Record<string, unknown> | undefined;
    expect(vars, 'top-level vars block').toBeDefined();
    expect(vars?.MCP_LEGACY_ENABLED).toBe('true');
  });

  test('env.staging.vars declares MCP_LEGACY_ENABLED as the string "true"', () => {
    const vars = staging.vars as Record<string, unknown> | undefined;
    expect(vars, 'env.staging vars block').toBeDefined();
    expect(vars?.MCP_LEGACY_ENABLED).toBe('true');
  });

  test('the secret-bound MCP flags are declared in no vars block (CF 10053 guard)', () => {
    const blocks: Array<[string, Record<string, unknown>]> = [
      ['top-level', config],
      ['env.staging', staging],
    ];
    for (const [label, block] of blocks) {
      const vars = (block.vars ?? {}) as Record<string, unknown>;
      for (const name of SECRET_BOUND_MCP_FLAGS) {
        expect(Object.hasOwn(vars, name), `${label} vars must not declare ${name}`).toBe(false);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Follow kill switch binding shape
// ---------------------------------------------------------------------------

// The follow switch is a var on staging and a secret in production, created
// before the release that reads it. A top-level var of the same name would
// make that `wrangler secret put` fail with Cloudflare API 10053, and every
// deploy would reset whatever the operator flipped.

describe('wrangler.jsonc — WEB_AUDIT_FOLLOW_ENABLED binding shape', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);

  test('env.staging.vars declares WEB_AUDIT_FOLLOW_ENABLED as the string "true"', () => {
    const vars = staging.vars as Record<string, unknown> | undefined;
    expect(vars?.WEB_AUDIT_FOLLOW_ENABLED).toBe('true');
  });

  test('the top-level vars block does not declare WEB_AUDIT_FOLLOW_ENABLED', () => {
    const vars = (config.vars ?? {}) as Record<string, unknown>;
    expect(Object.hasOwn(vars, 'WEB_AUDIT_FOLLOW_ENABLED')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// og:video wiring
// ---------------------------------------------------------------------------

// The site asks the render Worker for renders over RENDER and consumes
// og-rendered to purge the page that names a new clip. Queues are
// account-wide, so each environment names its own; one consumer per queue.
// OG_VIDEO_ENABLED is a secret in both environments, read as `=== 'true'`, so
// the feature ships dark and a var of the same name would break the flip (CF
// API 10053).

describe('wrangler.jsonc — og:video wiring', () => {
  const config = loadWranglerConfig();
  const staging = getStagingEnv(config);
  const blocks: Array<[string, Record<string, unknown>, string, string]> = [
    ['top-level', config, 'anc-og-render', 'og-rendered'],
    ['env.staging', staging, 'anc-og-render-staging', 'og-rendered-staging'],
  ];

  test.each(blocks)('%s binds RENDER to its own render Worker', (_label, block, service) => {
    expect(block.services).toEqual([{ binding: 'RENDER', service }]);
  });

  test.each(blocks)(
    '%s consumes its own og-rendered queue in batches of one purge call',
    (_label, block, _s, queue) => {
      const queues = block.queues as { consumers?: Array<Record<string, unknown>>; producers?: unknown[] };
      expect(queues.consumers).toEqual([
        {
          queue,
          max_batch_size: OG_RENDERED_PURGE_TAG_LIMIT,
          max_batch_timeout: 5,
          max_retries: OG_RENDERED_MAX_ATTEMPTS - 1,
        },
      ]);
      expect(queues.producers).toBeUndefined();
    },
  );

  test('OG_VIDEO_ENABLED is declared in no vars block', () => {
    for (const [label, block] of blocks) {
      const vars = (block.vars ?? {}) as Record<string, unknown>;
      expect(Object.hasOwn(vars, 'OG_VIDEO_ENABLED'), `${label} vars must not declare OG_VIDEO_ENABLED`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// og:video render Worker config (src/og-render/wrangler.jsonc)
// ---------------------------------------------------------------------------

// The render Worker's routes and triggers inherit like the site's, so its
// staging block states them empty: an inherited custom domain or cron would
// move silently. Each block declares every binding itself, and the local
// stand-in switch never ships in any deployed vars block.

const RENDER_PATH = join(import.meta.dir, '..', 'src', 'og-render', 'wrangler.jsonc');

function loadJsonc(path: string): Record<string, unknown> {
  const stripped = readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped) as Record<string, unknown>;
}

describe('src/og-render/wrangler.jsonc — render Worker', () => {
  const render = loadJsonc(RENDER_PATH);
  const renderStaging = getStagingEnv(render);
  const site = loadWranglerConfig();
  const siteStaging = getStagingEnv(site);
  const blocks: Array<[string, Record<string, unknown>, string, string]> = [
    ['top-level', render, 'anc-score-cache', 'og-rendered'],
    ['env.staging', renderStaging, 'anc-score-cache-staging', 'og-rendered-staging'],
  ];

  test('the staging block names its own Worker with no routes, no crons and no workers.dev URL', () => {
    expect(renderStaging.name).toBe('anc-og-render-staging');
    expect(renderStaging.routes).toEqual([]);
    expect(renderStaging.triggers).toEqual({ crons: [] });
    expect(renderStaging.workers_dev).toBe(false);
    expect(render.name).toBe('anc-og-render');
    expect(render.workers_dev).toBe(false);
  });

  test.each(blocks)(
    '%s declares the Media binding, the card bucket, RenderJob and its producer',
    (_l, block, bucket, queue) => {
      expect(block.media).toEqual({ binding: 'MEDIA' });
      expect(block.r2_buckets).toEqual([{ binding: 'SCORE_CACHE', bucket_name: bucket }]);
      expect(block.durable_objects).toEqual({ bindings: [{ class_name: 'RenderJob', name: 'RENDER_JOB' }] });
      expect(block.migrations).toEqual([{ tag: 'v1-render-job', new_sqlite_classes: ['RenderJob'] }]);
      expect(block.queues).toEqual({ producers: [{ binding: 'OG_RENDERED', queue }] });
    },
  );

  test('each environment names its own og-rendered queue, which the site consumes once and the og scripts name', () => {
    const names = readFileSync(join(import.meta.dir, '..', 'scripts', 'og', 'contract.sh'), 'utf8');
    for (const [label, renderBlock, siteBlock] of [
      ['production', render, site],
      ['staging', renderStaging, siteStaging],
    ] as const) {
      const produced = (renderBlock.queues as { producers: Array<{ queue: string }> }).producers[0].queue;
      const consumers = (siteBlock.queues as { consumers: Array<{ queue: string }> }).consumers;
      expect(
        consumers.map((consumer) => consumer.queue),
        label,
      ).toEqual([produced]);
      expect(names, label).toContain(`QUEUE=${produced} `);
    }
    expect(render.queues).not.toEqual(renderStaging.queues);
  });

  test('compatibility flags carry nodejs_compat and global_fetch_strictly_public', () => {
    expect(render.compatibility_flags).toEqual(['nodejs_compat', 'global_fetch_strictly_public']);
  });

  test('LOCAL_MEDIA_STANDIN is declared in no vars block of either Worker', () => {
    for (const block of [render, renderStaging, site, siteStaging]) {
      expect(Object.hasOwn((block.vars ?? {}) as Record<string, unknown>, 'LOCAL_MEDIA_STANDIN')).toBe(false);
    }
  });

  test('the render Worker local secret files under src/ stay untracked', () => {
    for (const file of ['src/og-render/.dev.vars', 'src/og-render/.dev.vars.staging']) {
      const proc = Bun.spawnSync(['git', 'check-ignore', '-q', file], { cwd: join(import.meta.dir, '..') });
      expect([file, proc.exitCode]).toEqual([file, 0]);
    }
  });

  test("the render Worker's local wrangler state under src/ stays untracked", () => {
    const file = 'src/og-render/.wrangler/state/v3/cache.sqlite';
    const proc = Bun.spawnSync(['git', 'check-ignore', '-q', file], { cwd: join(import.meta.dir, '..') });
    expect([file, proc.exitCode]).toEqual([file, 0]);
  });
});
