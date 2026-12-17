// patchWebListing, the listing-only write the browser form's change path calls:
// the order its gates apply in, the bytes a change stores, and what a write that
// does not land leaves behind. In-memory R2 and KV fakes stand in for the
// bindings; the deployed ones are covered by the staging e2e.

import { afterEach, describe, expect, test } from 'bun:test';
import { patchWebListing, type WebCoreEnv } from '../src/worker/audit-web/core';
import { flushHitMinPurge, runWithHitMinPurge } from '../src/worker/audit-web/hit-min-purge';
import { FLIP_CEILING } from '../src/worker/audit-web/limiter';
import { targetOfHost } from '../src/worker/audit-web/web-target';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';
import { withLogCapture } from './helpers/log-capture';
import { type StoredWebRecord, webRecordBucket } from './helpers/web-record-bucket';

const TARGET = 'https://example.com/';
const FLIP_KEY_PREFIX = 'web_audit_flip:';

function hookedKv(onPut?: (key: string) => void | Promise<void>) {
  const store = new Map<string, string>();
  const puts: string[] = [];
  const kv = {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      await onPut?.(key);
      puts.push(key);
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
  return { kv, puts, flipsSpent: () => puts.filter((key) => key.startsWith(FLIP_KEY_PREFIX)).length };
}

function recordOf(listing: boolean, scoredAt: string, extra: Record<string, unknown> = {}): StoredWebRecord {
  return {
    spec_version: SPEC_VERSION,
    target_url: TARGET,
    scored_at: scoredAt,
    scorecard: {
      schema_version: '0.2',
      target_url: TARGET,
      score_pct: 64,
      results: [{ id: 'r1', status: 'pass' }],
      public_listing: listing,
      ...extra,
    },
  };
}

async function setup(onPut?: (key: string) => void | Promise<void>, stored = recordOf(false, minutesAgo(10))) {
  const bucket = webRecordBucket();
  await bucket.set(TARGET, stored);
  const gate = hookedKv(onPut);
  const seed = { fetch: async () => Response.json([]) };
  const env = { ASSETS: seed, SCORE_CACHE: bucket.bucket, SCORE_KV: gate.kv } as unknown as WebCoreEnv;
  return { env, bucket, gate, stored };
}

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

async function patch(env: WebCoreEnv, value: boolean) {
  const purged: string[][] = [];
  const ctx = {
    waitUntil() {},
    passThroughOnException() {},
    props: {},
    exports: {
      Cached: {
        async purgeHitMinTags(tags: string[]) {
          purged.push(tags);
          return { success: true, errors: [] };
        },
      },
    },
  } as unknown as ExecutionContext;
  const outcome = await runWithHitMinPurge(ctx, async () => {
    const result = await patchWebListing(env, targetOfHost('example.com'), value);
    await flushHitMinPurge();
    return result;
  });
  return { outcome, purged };
}

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('patchWebListing: a change', () => {
  test('rewrites only the listing, keeps scored_at, stores the metadata, queues one board purge, and sends no request', async () => {
    const f = await setup();
    let requests = 0;
    globalThis.fetch = (async () => {
      requests += 1;
      return new Response('x');
    }) as unknown as typeof fetch;

    const { outcome, purged } = await patch(f.env, true);

    expect(outcome).toMatchObject({ ok: true, written: true });
    const after = await f.bucket.recordOf(TARGET);
    expect(after).toEqual({ ...f.stored, scorecard: { ...f.stored.scorecard, public_listing: true } });
    expect(after?.scored_at).toBe(f.stored.scored_at);
    expect((await f.bucket.metadataOf(TARGET))?.public_listing).toBe('true');
    expect(f.bucket.puts).toHaveLength(1);
    expect(f.gate.flipsSpent()).toBe(1);
    expect(purged).toEqual([['web']]);
    expect(requests).toBe(0);
  });

  test('an audit saved while the flip budget was metered keeps its scorecard and scored_at', async () => {
    const newer = recordOf(false, new Date().toISOString(), { score_pct: 91, results: [{ id: 'r2', status: 'fail' }] });
    const f = await setup(async (key) => {
      if (key.startsWith(FLIP_KEY_PREFIX)) await f.bucket.set(TARGET, newer);
    });

    const { outcome } = await patch(f.env, true);

    expect(outcome).toMatchObject({ ok: true, written: true });
    const stored = await f.bucket.recordOf(TARGET);
    expect(stored?.scored_at).toBe(newer.scored_at);
    expect(stored?.scorecard).toEqual({ ...newer.scorecard, public_listing: true });
    expect((await f.bucket.metadataOf(TARGET))?.public_listing).toBe('true');
  });
});

describe('patchWebListing: a value already stored', () => {
  test('a record that already stores the value at the re-read is not written again, queues no purge, and spends the flip unit', async () => {
    const f = await setup(async (key) => {
      if (key.startsWith(FLIP_KEY_PREFIX)) await f.bucket.set(TARGET, recordOf(true, minutesAgo(1)));
    });

    const { outcome, purged } = await patch(f.env, true);

    expect(outcome).toMatchObject({ ok: true, written: false });
    expect(f.bucket.puts).toEqual([]);
    expect(f.gate.flipsSpent()).toBe(1);
    expect(purged).toEqual([]);
  });
});

describe('patchWebListing: a write that does not land', () => {
  test('a refused R2 put answers patch_failed, queues no purge, and leaves the stored flag as it was', async () => {
    const f = await setup();
    f.bucket.hooks.failPuts = true;

    const { result, records } = await withLogCapture(() => patch(f.env, true));
    const { outcome, purged } = result;

    expect(outcome).toEqual({ ok: false, reason: 'patch_failed' });
    expect(records.map(({ record }) => record.scope)).toEqual(['web-cache.patchStoredPublicListing']);
    expect(purged).toEqual([]);
    expect((await f.bucket.recordOf(TARGET))?.scorecard.public_listing).toBe(false);
  });

  test('a record deleted while the flip budget was metered answers patch_failed with nothing written', async () => {
    const f = await setup(async (key) => {
      if (key.startsWith(FLIP_KEY_PREFIX)) await f.bucket.drop(TARGET);
    });

    const { outcome, purged } = await patch(f.env, true);

    expect(outcome).toEqual({ ok: false, reason: 'patch_failed' });
    expect(f.bucket.puts).toEqual([]);
    expect(purged).toEqual([]);
    expect(await f.bucket.recordOf(TARGET)).toBeNull();
  });

  test('a flip counter that throws rejects the call before any write, leaving the store unchanged', async () => {
    const f = await setup((key) => {
      if (key.startsWith(FLIP_KEY_PREFIX)) throw new Error('KV PUT failed: 500 Internal Error');
    });

    await expect(patch(f.env, true)).rejects.toThrow('500 Internal Error');

    expect(f.bucket.puts).toEqual([]);
    expect((await f.bucket.recordOf(TARGET))?.scorecard.public_listing).toBe(false);
  });

  test('a call past the per-domain flip budget answers flip_rate_limited and writes nothing', async () => {
    const f = await setup();
    for (let i = 0; i < FLIP_CEILING; i++) {
      const { outcome } = await patch(f.env, i % 2 === 0);
      expect(outcome).toMatchObject({ ok: true, written: true });
    }
    const writes = f.bucket.puts.length;

    const { outcome, purged } = await patch(f.env, FLIP_CEILING % 2 === 0);

    expect(outcome).toEqual({ ok: false, reason: 'flip_rate_limited' });
    expect(f.bucket.puts).toHaveLength(writes);
    expect(purged).toEqual([]);
  });
});

describe('patchWebListing on a curated site', () => {
  test('a request to unlist it stores it listed and spends no flip budget', async () => {
    const { env, bucket, gate } = await setup();
    env.ASSETS = {
      fetch: async () => Response.json([{ domain: 'example.com', url: TARGET, name: 'Example' }]),
    } as unknown as Fetcher;
    const { outcome } = await patch(env, false);
    expect(outcome).toMatchObject({ ok: true, cached: { scorecard: { public_listing: true } } });
    expect((await bucket.recordOf(TARGET))?.scorecard.public_listing).toBe(true);
    expect(gate.flipsSpent()).toBe(0);
  });
});
