// R2 read/write wrapper for live-scoring scorecards. Single source of
// truth for the cache key shape so reads and writes can't drift.
//
// Cache key: `scores/{target}/{spec-version}.json`, where the target is
// the binary or `owner/repo@branch` for a source clone. The version slot
// is the build-time `SPEC_VERSION`: computing the running anc binary's
// version requires installing it first, which defeats the cache. Spec
// bumps already mean an anc bump in practice, so SPEC_VERSION-as-proxy
// carries the "anc bump invalidates" property at the cost of caching
// across anc-only bumps that don't bump the spec. The 7-day R2 lifecycle
// reaps the entry on the long tail.
//
// Refusal-to-cache-half-state, per family: a binary record needs a tool
// version and a branch record needs the source SHA it scored; put()
// throws when a record carries neither. The cached payload IS the
// contract; a partial entry would silently degrade future cache reads.
//
// Write failures are best-effort: logged and reported as a false
// return, never thrown to the caller. One missed cache write costs at
// most one extra sandbox spawn the next time; throwing would cost the
// user the response they came for.

import { emitLog } from '../telemetry/log';

export type CacheEnv = { SCORE_CACHE: R2Bucket };

/** The package-manager identity a binary record was installed from. */
export type CachedInstall = { pm: string; package: string };

export type CachedScorecard = {
  spec_version: string;
  anc_version: string;
  /** Empty only on a branch record, which carries `source_sha` instead. */
  tool_version: string;
  source_sha?: string;
  /** On a branch record, the repo's default branch when GitHub reported it at write time. */
  default_branch?: string;
  /** Absent on a record written without one and on a source clone; the page links to nothing then. */
  install?: CachedInstall;
  scorecard: unknown;
};

// Per-write Cache-Control header. Keeps CDN edges from over-caching the
// R2 object outside the Worker's view. R2 bucket lifecycle handles the
// 7-day origin TTL — configured once via:
//
//   wrangler r2 bucket lifecycle add anc-score-cache --prefix scores/ --expiration 7d
//
// Documented under RELEASES.md "Sandbox image releases" so a future
// bucket recreate doesn't lose the TTL.
const CACHE_CONTROL = 'public, max-age=300, s-maxage=300';

export function keyFor(target: string, specVersion: string): string {
  return `scores/${target}/${specVersion}.json`;
}

export async function get(env: CacheEnv, key: string): Promise<CachedScorecard | null> {
  let body: StoredBody;
  try {
    body = await readStoredBody(env, key);
  } catch (err) {
    // R2 read failure: treat as miss + log. Never throw — the live path
    // can still produce a result for the user.
    emitLog({ scope: 'cache.get' }, { key, error: errMsg(err) });
    return null;
  }
  return recordOf(env, key, body);
}

/**
 * A read R2 could not answer, which is not a key holding nothing. A page that
 * reports the two alike tells a reader that a tool has never been audited and
 * invites a fresh audit of one already stored.
 */
export class CliCacheUnavailableError extends Error {
  constructor(
    readonly key: string,
    cause: unknown,
  ) {
    super(`cli cache unreadable for ${key}: ${errMsg(cause)}`);
    this.name = 'CliCacheUnavailableError';
  }
}

// R2 answers an internal error with "please try again". The fetch and the
// body read retry; only a body read in full that fails to parse or fails the
// shape check is conclusive.
const GET_BACKOFF_MS = [50, 200] as const;

/**
 * The strict read, for a path that answers a reader. Throws
 * `CliCacheUnavailableError` once R2 has failed every attempt, so the caller
 * can say the record could not be read instead of claiming it does not exist.
 */
export async function getForRequest(env: CacheEnv, key: string): Promise<CachedScorecard | null> {
  let last: unknown;
  for (let attempt = 0; attempt <= GET_BACKOFF_MS.length; attempt++) {
    let body: StoredBody;
    try {
      body = await readStoredBody(env, key);
    } catch (err) {
      last = err;
      const backoff = GET_BACKOFF_MS[attempt];
      if (backoff !== undefined) await new Promise((r) => setTimeout(r, backoff));
      continue;
    }
    return recordOf(env, key, body);
  }
  emitLog({ scope: 'cache.get' }, { key, error: errMsg(last), attempts: GET_BACKOFF_MS.length + 1 });
  throw new CliCacheUnavailableError(key, last);
}

/** One stored object: its parsed body, a body read in full that is not JSON, or null for an absent key. */
export type StoredBody = { parsed: unknown } | { malformed: SyntaxError } | null;

/**
 * Read and parse one object. Throws when R2 cannot be read, a body stream
 * that fails partway through included: that record is unread, not corrupt.
 */
export async function readStoredBody(env: { SCORE_CACHE: R2Bucket }, key: string): Promise<StoredBody> {
  const obj = await env.SCORE_CACHE.get(key);
  if (obj === null) return null;
  try {
    return { parsed: await obj.json() };
  } catch (err) {
    // workerd rejects a body read in full that is not JSON with a SyntaxError
    // and a failed body read with a TypeError.
    if (err instanceof SyntaxError) return { malformed: err };
    throw err;
  }
}

function recordOf(env: CacheEnv, key: string, body: StoredBody): CachedScorecard | null {
  if (body === null) return null;

  if ('malformed' in body) {
    // Malformed JSON body: treat as corrupted + best-effort delete.
    emitLog({ scope: 'cache.get' }, { key, error: `json_parse: ${errMsg(body.malformed)}` });
    env.SCORE_CACHE.delete(key).catch(() => {
      // delete failed — entry will age out via the 7-day R2 lifecycle.
    });
    return null;
  }

  const raw = body.parsed;
  if (!isCachedScorecard(raw)) {
    // Schema-corrupted entry: log, best-effort delete, treat as miss. A
    // future request will recompute and overwrite.
    emitLog({ scope: 'cache.get' }, { key, error: 'corrupted_payload' });
    env.SCORE_CACHE.delete(key).catch(() => {
      // delete failed — entry will age out via the 7-day R2 lifecycle.
    });
    return null;
  }
  return raw;
}

/** Write one record; true once R2 accepted it, false on a swallowed R2 failure. */
export async function put(
  env: CacheEnv,
  key: string,
  scorecard: unknown,
  ancVersion: string,
  toolVersion: string,
  specVersion: string,
  sourceSha?: string,
  defaultBranch?: string | null,
  install?: CachedInstall,
): Promise<boolean> {
  if (!ancVersion) throw new Error('cache.put: ancVersion required (refusal-to-cache-half-state)');
  if (!toolVersion && !sourceSha) {
    throw new Error('cache.put: toolVersion or sourceSha required (refusal-to-cache-half-state)');
  }
  if (!specVersion) throw new Error('cache.put: specVersion required (refusal-to-cache-half-state)');

  const payload: CachedScorecard = {
    spec_version: specVersion,
    anc_version: ancVersion,
    tool_version: toolVersion,
    ...(sourceSha ? { source_sha: sourceSha } : {}),
    ...(defaultBranch ? { default_branch: defaultBranch } : {}),
    ...(install ? { install } : {}),
    scorecard,
  };

  try {
    await env.SCORE_CACHE.put(key, JSON.stringify(payload), {
      httpMetadata: {
        contentType: 'application/json',
        cacheControl: CACHE_CONTROL,
      },
    });
    return true;
  } catch (err) {
    // Best-effort: a write failure does not block the user's response.
    emitLog({ scope: 'cache.put' }, { key, error: errMsg(err) });
    return false;
  }
}

function isCachedScorecard(value: unknown): value is CachedScorecard {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  const sourceSha = typeof obj.source_sha === 'string' && obj.source_sha.length > 0;
  return (
    typeof obj.spec_version === 'string' &&
    obj.spec_version.length > 0 &&
    typeof obj.anc_version === 'string' &&
    obj.anc_version.length > 0 &&
    typeof obj.tool_version === 'string' &&
    (obj.tool_version.length > 0 || sourceSha) &&
    'scorecard' in obj
  );
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
