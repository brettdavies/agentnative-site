// R2 cache wrapper unit tests.
//
// Plan U7 (docs/plans/2026-04-28-002-feat-live-scoring-cf-sandbox-plan.md
// "Test scenarios" under U7). Exercises cache.get / cache.put / cache.keyFor
// against an in-memory R2 stub. Real R2 round-trips are covered by staging
// verification, not bun-test (workerd-only behavior).
//
// SPEC_VERSION coupling: any test whose mocked cache key has to match the
// runtime's key construction reads SPEC_VERSION from spec-version.gen. The
// pure keyFor() shape tests use a literal sentinel ('9.9.9') so they stay
// stable across SPEC_VERSION bumps and exercise the function itself rather
// than its coupling.

import { describe, expect, test } from 'bun:test';
import {
  type CachedScorecard,
  type CacheEnv,
  CliCacheUnavailableError,
  get,
  getForRequest,
  keyFor,
  put,
} from '../src/worker/score/cache';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';

// ---------------------------------------------------------------------------
// In-memory R2 stub
// ---------------------------------------------------------------------------

type StubOpts = {
  throwOnGet?: boolean;
  throwOnPut?: boolean;
  throwOnDelete?: boolean;
  /** The first N reads throw, then reads succeed. */
  failGetTimes?: number;
  /** The first N body reads fail partway through, as a broken stream does, then bodies read in full. */
  failBodyTimes?: number;
  // Override get() to return a raw value (used to inject corrupted
  // payloads that wouldn't go through put()'s validation).
  prefill?: Record<string, unknown>;
};

function makeR2Stub(opts: StubOpts = {}): {
  env: CacheEnv;
  store: Map<string, string>;
  deletedKeys: string[];
  getCalls: string[];
} {
  const store = new Map<string, string>();
  const deletedKeys: string[] = [];
  const getCalls: string[] = [];
  let bodyReads = 0;
  if (opts.prefill) {
    for (const [k, v] of Object.entries(opts.prefill)) {
      store.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  }
  const env: CacheEnv = {
    SCORE_CACHE: {
      async get(key: string) {
        getCalls.push(key);
        if (opts.throwOnGet || getCalls.length <= (opts.failGetTimes ?? 0)) throw new Error('r2_get_failed');
        const raw = store.get(key);
        if (raw === undefined) return null;
        // R2's `get(key)` returns an R2ObjectBody. The minimum surface
        // our cache helper uses is `.json()` — that's what we mock.
        return {
          async json() {
            bodyReads++;
            if (bodyReads <= (opts.failBodyTimes ?? 0)) throw new TypeError('Network connection lost.');
            return JSON.parse(raw);
          },
          async text() {
            return raw;
          },
        };
      },
      async put(key: string, value: unknown) {
        if (opts.throwOnPut) throw new Error('r2_put_failed');
        store.set(key, typeof value === 'string' ? value : String(value));
      },
      async delete(key: string) {
        if (opts.throwOnDelete) throw new Error('r2_delete_failed');
        deletedKeys.push(key);
        store.delete(key);
      },
    } as unknown as R2Bucket,
  };
  return { env, store, deletedKeys, getCalls };
}

// ---------------------------------------------------------------------------
// keyFor — pure shape tests; intentionally use a literal sentinel version
// so they exercise the function itself rather than coupling to SPEC_VERSION.
// ---------------------------------------------------------------------------

describe('cache.keyFor', () => {
  test('returns the canonical scores/{binary}/{ancVersion}.json shape', () => {
    expect(keyFor('rg', '9.9.9')).toBe('scores/rg/9.9.9.json');
    expect(keyFor('cowsay', '9.9.9')).toBe('scores/cowsay/9.9.9.json');
  });

  test('passes through hyphens and dots in binary names', () => {
    expect(keyFor('chrome-launcher', '9.9.9')).toBe('scores/chrome-launcher/9.9.9.json');
  });
});

// ---------------------------------------------------------------------------
// get
// ---------------------------------------------------------------------------

describe('cache.get', () => {
  test('miss returns null', async () => {
    const { env } = makeR2Stub();
    expect(await get(env, keyFor('rg', SPEC_VERSION))).toBeNull();
  });

  test('hit returns the cached payload (shape validated)', async () => {
    const payload: CachedScorecard = {
      spec_version: SPEC_VERSION,
      anc_version: ANC_VERSION,
      tool_version: '15.1.0',
      scorecard: { tool: { name: 'ripgrep' }, score: { value: 88 } },
    };
    const key = keyFor('rg', SPEC_VERSION);
    const { env } = makeR2Stub({ prefill: { [key]: payload } });
    const result = await get(env, key);
    expect(result).toEqual(payload);
  });

  test('corrupted payload (missing anc_version) → miss + best-effort delete', async () => {
    const corrupted = { spec_version: SPEC_VERSION, tool_version: '15.1.0', scorecard: {} };
    const key = keyFor('rg', SPEC_VERSION);
    const { env, deletedKeys } = makeR2Stub({ prefill: { [key]: corrupted } });
    expect(await get(env, key)).toBeNull();
    // Drain microtasks so the .catch() chain on delete settles.
    await new Promise((r) => setTimeout(r, 0));
    expect(deletedKeys).toContain(key);
  });

  test('corrupted payload (missing tool_version) → miss', async () => {
    const corrupted = { spec_version: SPEC_VERSION, anc_version: ANC_VERSION, scorecard: {} };
    const key = keyFor('rg', SPEC_VERSION);
    const { env } = makeR2Stub({ prefill: { [key]: corrupted } });
    expect(await get(env, key)).toBeNull();
  });

  test('corrupted payload (missing scorecard field) → miss', async () => {
    const corrupted = { spec_version: SPEC_VERSION, anc_version: ANC_VERSION, tool_version: '15.1.0' };
    const key = keyFor('rg', SPEC_VERSION);
    const { env } = makeR2Stub({ prefill: { [key]: corrupted } });
    expect(await get(env, key)).toBeNull();
  });

  test('empty-string fields treated as corrupted', async () => {
    const corrupted = { spec_version: SPEC_VERSION, anc_version: '', tool_version: '15.1.0', scorecard: {} };
    const key = keyFor('rg', SPEC_VERSION);
    const { env } = makeR2Stub({ prefill: { [key]: corrupted } });
    expect(await get(env, key)).toBeNull();
  });

  test('malformed JSON → miss + best-effort delete', async () => {
    const key = keyFor('rg', SPEC_VERSION);
    const { env, deletedKeys } = makeR2Stub({ prefill: { [key]: '{"spec_version": "0.8' } });
    expect(await get(env, key)).toBeNull();
    expect(deletedKeys).toEqual([key]);
  });

  test('a body that fails partway through is a miss, and the record is left in place', async () => {
    const record = { spec_version: SPEC_VERSION, anc_version: ANC_VERSION, tool_version: '1.0.0', scorecard: {} };
    const key = keyFor('rg', SPEC_VERSION);
    const { env, deletedKeys, store } = makeR2Stub({ prefill: { [key]: record }, failBodyTimes: 1 });
    expect(await get(env, key)).toBeNull();
    expect(deletedKeys).toEqual([]);
    expect(store.has(key)).toBe(true);
  });

  test('R2 throws on read → treated as miss (best-effort)', async () => {
    const { env } = makeR2Stub({ throwOnGet: true });
    expect(await get(env, keyFor('rg', SPEC_VERSION))).toBeNull();
  });

  test('delete failure on corrupted payload does not throw', async () => {
    const corrupted = { spec_version: SPEC_VERSION, anc_version: ANC_VERSION, tool_version: '', scorecard: {} };
    const key = keyFor('rg', SPEC_VERSION);
    const { env } = makeR2Stub({ prefill: { [key]: corrupted }, throwOnDelete: true });
    // Still returns null without surfacing the delete error.
    expect(await get(env, key)).toBeNull();
  });
});

// A page that answers a reader must not call a record it could not read a
// record that does not exist: the reader is told to audit a tool already audited.
describe('cache.getForRequest', () => {
  const record = { spec_version: SPEC_VERSION, anc_version: ANC_VERSION, tool_version: '1.0.0', scorecard: {} };

  test('a transient read is retried and the record comes back', async () => {
    const key = keyFor('rg', SPEC_VERSION);
    const { env, getCalls } = makeR2Stub({ prefill: { [key]: record }, failGetTimes: 2 });
    expect(await getForRequest(env, key)).toMatchObject({ tool_version: '1.0.0' });
    expect(getCalls.length).toBe(3);
  });

  test('a read that never succeeds is reported as unavailable, and the record is left in place', async () => {
    const key = keyFor('rg', SPEC_VERSION);
    const { env, deletedKeys } = makeR2Stub({ prefill: { [key]: record }, throwOnGet: true });
    await expect(getForRequest(env, key)).rejects.toBeInstanceOf(CliCacheUnavailableError);
    expect(deletedKeys).toEqual([]);
  });

  test('a key that holds nothing is a miss, read once', async () => {
    const { env, getCalls } = makeR2Stub();
    expect(await getForRequest(env, keyFor('rg', SPEC_VERSION))).toBeNull();
    expect(getCalls.length).toBe(1);
  });

  test('a body that fails partway through is retried and the record comes back', async () => {
    const key = keyFor('rg', SPEC_VERSION);
    const { env, getCalls, deletedKeys } = makeR2Stub({ prefill: { [key]: record }, failBodyTimes: 2 });
    expect(await getForRequest(env, key)).toMatchObject({ tool_version: '1.0.0' });
    expect(getCalls.length).toBe(3);
    expect(deletedKeys).toEqual([]);
  });

  test('a body that never reads in full is reported as unavailable, and the record is left in place', async () => {
    const key = keyFor('rg', SPEC_VERSION);
    const { env, deletedKeys, store } = makeR2Stub({ prefill: { [key]: record }, failBodyTimes: 99 });
    await expect(getForRequest(env, key)).rejects.toBeInstanceOf(CliCacheUnavailableError);
    expect(deletedKeys).toEqual([]);
    expect(store.has(key)).toBe(true);
  });

  test('malformed JSON and a shape failure are corrupt: a miss, deleted, read once', async () => {
    const bad = keyFor('bad', SPEC_VERSION);
    const shapeless = keyFor('shapeless', SPEC_VERSION);
    const { env, deletedKeys, getCalls } = makeR2Stub({
      prefill: { [bad]: '{"spec_version": "0.8', [shapeless]: { spec_version: SPEC_VERSION, scorecard: {} } },
    });
    expect(await getForRequest(env, bad)).toBeNull();
    expect(await getForRequest(env, shapeless)).toBeNull();
    expect(deletedKeys).toEqual([bad, shapeless]);
    expect(getCalls).toEqual([bad, shapeless]);
  });
});

// ---------------------------------------------------------------------------
// put
// ---------------------------------------------------------------------------

describe('cache.put', () => {
  test('happy path writes a well-formed payload', async () => {
    const { env, store } = makeR2Stub();
    const key = keyFor('rg', SPEC_VERSION);
    await put(env, key, { tool: { name: 'ripgrep' } }, ANC_VERSION, '15.1.0', SPEC_VERSION);
    const raw = store.get(key);
    expect(raw).toBeTruthy();
    if (!raw) return;
    const parsed = JSON.parse(raw) as CachedScorecard;
    expect(parsed.spec_version).toBe(SPEC_VERSION);
    expect(parsed.anc_version).toBe(ANC_VERSION);
    expect(parsed.tool_version).toBe('15.1.0');
    expect(parsed.scorecard).toEqual({ tool: { name: 'ripgrep' } });
  });

  test('refusal-to-cache-half-state: missing ancVersion throws', async () => {
    const { env } = makeR2Stub();
    await expect(put(env, keyFor('rg', SPEC_VERSION), {}, '', '15.1.0', SPEC_VERSION)).rejects.toThrow(/ancVersion/);
  });

  test('refusal-to-cache-half-state: missing toolVersion throws', async () => {
    const { env } = makeR2Stub();
    await expect(put(env, keyFor('rg', SPEC_VERSION), {}, ANC_VERSION, '', SPEC_VERSION)).rejects.toThrow(
      /toolVersion/,
    );
  });

  test('refusal-to-cache-half-state: missing specVersion throws', async () => {
    const { env } = makeR2Stub();
    await expect(put(env, keyFor('rg', SPEC_VERSION), {}, ANC_VERSION, '15.1.0', '')).rejects.toThrow(/specVersion/);
  });

  test('R2 write failure is best-effort: logs but does not throw', async () => {
    const { env } = makeR2Stub({ throwOnPut: true });
    // Should not throw — the user's response must not depend on the cache.
    await put(env, keyFor('rg', SPEC_VERSION), {}, ANC_VERSION, '15.1.0', SPEC_VERSION);
  });

  test('round-trip: put then get returns the same payload', async () => {
    const { env } = makeR2Stub();
    const scorecard = { tool: { name: 'ripgrep', version: '15.1.0' }, score: { value: 88 } };
    const key = keyFor('rg', SPEC_VERSION);
    await put(env, key, scorecard, ANC_VERSION, '15.1.0', SPEC_VERSION);
    const result = await get(env, key);
    expect(result).toEqual({
      spec_version: SPEC_VERSION,
      anc_version: ANC_VERSION,
      tool_version: '15.1.0',
      scorecard,
    });
  });
});

// ---------------------------------------------------------------------------
// Per-family records: a binary record carries tool_version, a branch record
// carries source_sha; each is valid without the other.
// ---------------------------------------------------------------------------

function memoryEnv(opts: { throwOnPut?: boolean } = {}) {
  const store = new Map<string, string>();
  const deleted: string[] = [];
  const env: CacheEnv = {
    SCORE_CACHE: {
      async get(key: string) {
        const raw = store.get(key);
        return raw === undefined ? null : { json: async () => JSON.parse(raw) };
      },
      async put(key: string, value: string) {
        if (opts.throwOnPut) throw new Error('r2 down');
        store.set(key, value);
      },
      async delete(key: string) {
        deleted.push(key);
        store.delete(key);
      },
    } as unknown as R2Bucket,
  };
  return { env, store, deleted };
}

describe('cache records per family', () => {
  const BRANCH_KEY = keyFor('o/r@feature', SPEC_VERSION);
  const SHA = 'b'.repeat(40);

  test('keyFor takes any result target: a branch target keys under scores/<owner>/<repo>@<branch>/', () => {
    expect(BRANCH_KEY).toBe(`scores/o/r@feature/${SPEC_VERSION}.json`);
  });

  test('put writes a branch record with source_sha and no tool version, and reports the write', async () => {
    const { env, store } = memoryEnv();
    const wrote = await put(env, BRANCH_KEY, { tool: { name: 'r' } }, ANC_VERSION, '', SPEC_VERSION, SHA);
    expect(wrote).toBe(true);
    expect(JSON.parse(store.get(BRANCH_KEY) ?? '{}')).toEqual({
      spec_version: SPEC_VERSION,
      anc_version: ANC_VERSION,
      tool_version: '',
      source_sha: SHA,
      scorecard: { tool: { name: 'r' } },
    });
  });

  test('put keeps the install identity it is given, and get returns it', async () => {
    const { env, store } = memoryEnv();
    const key = keyFor('ouch', SPEC_VERSION);
    const install = { pm: 'cargo-binstall', package: 'ouch' };
    await put(env, key, { tool: { name: 'ouch' } }, ANC_VERSION, '0.5.0', SPEC_VERSION, undefined, undefined, install);
    expect(JSON.parse(store.get(key) ?? '{}').install).toEqual(install);
    expect((await get(env, key))?.install).toEqual(install);
  });

  test('put without an install identity writes no install key', async () => {
    const { env, store } = memoryEnv();
    const key = keyFor('ouch', SPEC_VERSION);
    await put(env, key, {}, ANC_VERSION, '0.5.0', SPEC_VERSION);
    expect(Object.keys(JSON.parse(store.get(key) ?? '{}'))).not.toContain('install');
  });

  test('put refuses a record with neither a tool version nor a source sha', async () => {
    const { env } = memoryEnv();
    await expect(put(env, BRANCH_KEY, {}, ANC_VERSION, '', SPEC_VERSION)).rejects.toThrow(/toolVersion or sourceSha/);
  });

  test('put reports false when R2 refuses the write', async () => {
    const { env } = memoryEnv({ throwOnPut: true });
    expect(await put(env, keyFor('rg', SPEC_VERSION), {}, ANC_VERSION, '1.0.0', SPEC_VERSION)).toBe(false);
  });

  test('get returns a branch record whose tool version is empty when it carries a source sha', async () => {
    const { env, store, deleted } = memoryEnv();
    store.set(
      BRANCH_KEY,
      JSON.stringify({
        spec_version: SPEC_VERSION,
        anc_version: ANC_VERSION,
        tool_version: '',
        source_sha: SHA,
        scorecard: {},
      }),
    );
    const record = await get(env, BRANCH_KEY);
    expect(record?.source_sha).toBe(SHA);
    expect(deleted).toEqual([]);
  });

  test('get still treats a record with an empty tool version and no source sha as corrupted', async () => {
    const { env, store, deleted } = memoryEnv();
    const key = keyFor('rg', SPEC_VERSION);
    store.set(
      key,
      JSON.stringify({ spec_version: SPEC_VERSION, anc_version: ANC_VERSION, tool_version: '', scorecard: {} }),
    );
    expect(await get(env, key)).toBeNull();
    expect(deleted).toEqual([key]);
  });
});
