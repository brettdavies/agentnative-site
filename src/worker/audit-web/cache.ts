// R2 read/write wrapper for web-audit scorecards (plan U6, KTD-2/KTD-13).
//
// Mirrors src/worker/score/cache.ts: single source of truth for the key
// shape, refusal-to-cache-half-state, best-effort writes, malformed-entry
// delete. Two divergences from the CLI cache:
//
//   - Key is `audits/web/<url-hash>/<SPEC_VERSION>.json`, where <url-hash>
//     is a hex SHA-256 of the normalized URL (lowercased host, canonical
//     scheme, no fragment, normalized trailing slash). The stored payload
//     also carries `target_url` so the /web/<domain> route can display and
//     cross-check the exact audited URL.
//   - Complete-only (KTD-13): only a complete scorecard is ever written.
//     A run that hits the per-audit deadline is never persisted here.
//
// Reuses the existing SCORE_CACHE R2 bucket (no new binding). The CLI's
// 7-day lifecycle is prefix-scoped to `scores/` and does not apply to the
// new `audits/web/` prefix, which defaults to no expiry.

import { type AuditFreshness, freshnessFor, WEB_AUDIT_STALE_AFTER_MS } from '../../shared/audit-envelope';
import { readStoredBody, type StoredBody } from '../score/cache';
import { emitLog, type LogScope } from '../telemetry/log';
import { readSiteHosts } from './provenance';
import { isRegistryFingerprintPrefix } from './registry';
import type { WebVantage } from './scorecard';

export { WEB_AUDIT_STALE_AFTER_MS };

export type WebCacheEnv = { SCORE_CACHE: R2Bucket };

export type CachedWebAudit = {
  spec_version: string;
  target_url: string;
  scorecard: unknown;
  // Absent on entries written before scored_at existed; readers treat a
  // missing stamp as maximally stale so those entries re-score on demand.
  scored_at?: string;
};

// The two board aggregates, rebuilt after a rescore batch and on any
// on-demand rescore of a seeded domain. `leaderboard` is the full board;
// `leaderboard-frontpage` is the top-N slice the homepage injects.
export type WebAggregateKind = 'leaderboard' | 'leaderboard-frontpage';

export type WebAggregateEntry = {
  domain: string;
  url: string;
  name: string;
  description: string;
  score_pct: number;
  score: { relative: number; global: number };
  /**
   * When the row's audit ran, copied from its per-domain record. Absent on
   * a stored row the rescore has not rebuilt and on a record without one; a
   * row without it dates nothing.
   */
  scored_at?: string;
};

export type CachedWebAggregate = {
  spec_version: string;
  generated_at: string;
  entries: WebAggregateEntry[];
};

const CACHE_CONTROL = 'public, max-age=300, s-maxage=300';

// Logical display expiry for user-submitted rows on the /web all view:
// an unseeded entry older than this drops off the board even though the
// R2 object persists (no lifecycle rule covers audits/web/). Tunable;
// any future physical R2 lifecycle TTL must be >= this window so a row
// never vanishes from storage before it ages off the board.
export const WEB_ALL_BOARD_DISPLAY_MAX_AGE_MS = 30 * 24 * 60 * 60_000;

/** Board-relevant subset of a listed per-domain entry, parsed from R2 custom metadata. */
export type WebListedAudit = {
  domain: string;
  name: string;
  score_pct: number;
  score: { relative: number; global: number };
  scored_at: string;
  public_listing: boolean;
  vantage: WebVantage['network'];
  /** The registry fingerprint prefix the score was computed under; null when it is unknown. */
  registry_fingerprint: string | null;
};

// The board metadata value for a scorecard that recorded no registry fingerprint.
const UNKNOWN_REGISTRY = 'unknown';

/**
 * Where a stored scorecard's audit ran. A scorecard stored without a
 * vantage was written by the public engine, the only one that predates the
 * field.
 */
export function vantageNetworkOf(scorecard: unknown): WebVantage['network'] {
  return (scorecard as { vantage?: { network?: unknown } } | null)?.vantage?.network === 'local' ? 'local' : 'public';
}

/**
 * Normalize a URL for keying and display: lowercase host, canonical
 * scheme, no fragment, and a normalized trailing slash on a bare-host URL.
 */
export function normalizeTargetUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  if (u.pathname === '' || u.pathname === '/') {
    u.pathname = '/';
    // URL already lowercases the scheme; toString drops a redundant trailing slash issue.
    return `${u.protocol}//${u.host}/`;
  }
  // Strip a single trailing slash from non-root paths so /docs and /docs/ collide.
  u.pathname = u.pathname.replace(/\/$/, '');
  return u.toString();
}

/** Canonical audited target: scheme + host + `/` (drops path/query/fragment beyond the origin). */
/** Prepend https:// when the input carries no scheme; null on unparseable input. */
export function coerceUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  try {
    return new URL(candidate);
  } catch {
    return null;
  }
}

export function canonicalTargetOf(url: URL): string {
  return `${url.protocol}//${url.host}/`;
}

/**
 * Hex SHA-256 of a string: the keying convention shared by the per-domain
 * cache key and the per-domain flip budget, so both hash an identifier the
 * same way rather than storing it in the clear.
 */
export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Deterministic collision-safe key for a target URL at a spec version. */
export async function keyFor(url: string, specVersion: string): Promise<string> {
  const hash = await sha256Hex(normalizeTargetUrl(url));
  return `audits/web/${hash}/${specVersion}.json`;
}

/**
 * Key for a board aggregate at a spec version. The kind segment can never
 * collide with a per-domain entry: those use a 64-char hex hash segment.
 */
export function aggregateKeyFor(kind: WebAggregateKind, specVersion: string): string {
  return `audits/web/${kind}/${specVersion}.json`;
}

/**
 * `true` when a `scored_at` stamp is missing, unparseable, or older than
 * `thresholdMs`. Staleness is logical only (KTD3): it gates whether an
 * on-demand request re-scores, never whether an entry is served.
 */
export function isStale(scoredAt: string | undefined, thresholdMs: number, now: number = Date.now()): boolean {
  if (!scoredAt) return true;
  const t = Date.parse(scoredAt);
  if (Number.isNaN(t)) return true;
  return now - t > thresholdMs;
}

/**
 * Response-envelope freshness for one per-target audit result. Lives
 * outside the scorecard so it never moves the schema version: `cached` is
 * response provenance (an existing-cache read or a listing-only patch,
 * versus a result the current run produced), and the two instants are the
 * authoritative scoring time and the earliest moment the entry leaves the
 * cache-reuse window.
 */
export type WebAuditFreshness = AuditFreshness;

/**
 * The web lane's freshness from one scoring instant: the shared table
 * derives `refresh_after` so a stored stamp and a served refresh time
 * cannot drift. It means cache-expiry eligibility only, not that a fresh
 * audit will be available (the kill switch, limiters, and Turnstile still
 * apply).
 */
export function webAuditFreshness(cached: boolean, scoredAt: string | null | undefined): WebAuditFreshness {
  return freshnessFor('web', cached, scoredAt);
}

/**
 * A read R2 could not answer, which is not the same thing as a key holding
 * nothing. Reporting the two alike tells a reader that a site has never been
 * audited because storage blinked, on a URL the sitemap and the board both
 * promise exists.
 */
export class WebCacheUnavailableError extends Error {
  constructor(
    readonly key: string,
    cause: unknown,
  ) {
    super(`web cache unreadable for ${key}: ${errMsg(cause)}`);
    this.name = 'WebCacheUnavailableError';
  }
}

// R2 answers an internal error with "please try again", and it means it: the
// four that produced a 404 on a live scorecard were spread over 38 seconds on
// one key. The fetch and the body read retry; only a body read in full that
// fails to parse or fails the shape check is conclusive.
const GET_BACKOFF_MS = [50, 200] as const;

async function getBody(env: WebCacheEnv, key: string): Promise<StoredBody> {
  let last: unknown;
  for (let attempt = 0; attempt <= GET_BACKOFF_MS.length; attempt++) {
    try {
      return await readStoredBody(env, key);
    } catch (err) {
      last = err;
      const backoff = GET_BACKOFF_MS[attempt];
      if (backoff !== undefined) await new Promise((r) => setTimeout(r, backoff));
    }
  }
  emitLog({ scope: 'web-cache.get' }, { key, error: errMsg(last), attempts: GET_BACKOFF_MS.length + 1 });
  throw new WebCacheUnavailableError(key, last);
}

/**
 * The tolerant read, for a path that re-derives a record it cannot read, such
 * as a rescore cycle: an unreadable key degrades to a miss rather than failing
 * the cycle. A path that answers a reader, or writes a snapshot built from its
 * reads, wants `getForRequest` instead.
 */
export async function get(env: WebCacheEnv, key: string): Promise<CachedWebAudit | null> {
  try {
    return await getForRequest(env, key);
  } catch (err) {
    if (err instanceof WebCacheUnavailableError) return null;
    throw err;
  }
}

/**
 * The strict read, for a path that answers a reader or an agent. Throws
 * `WebCacheUnavailableError` when R2 cannot be read, so the caller can say so
 * instead of claiming the audit does not exist.
 */
export async function getForRequest(env: WebCacheEnv, key: string): Promise<CachedWebAudit | null> {
  const body = await getBody(env, key);
  if (body === null) return null;

  if ('malformed' in body) {
    emitLog({ scope: 'web-cache.get' }, { key, error: `json_parse: ${errMsg(body.malformed)}` });
    env.SCORE_CACHE.delete(key).catch(() => {});
    return null;
  }

  const raw = body.parsed;
  if (!isCachedWebAudit(raw)) {
    emitLog({ scope: 'web-cache.get' }, { key, error: 'corrupted_payload' });
    env.SCORE_CACHE.delete(key).catch(() => {});
    return null;
  }
  return raw;
}

/**
 * Write a complete web scorecard. Refuses a half-state (empty
 * spec_version or a scorecard without a target_url). Best-effort: a write
 * failure logs but never throws to the caller.
 *
 * `scoredAt` lets the fresh-audit path capture one scoring instant and
 * spend it on both persistence and its own response envelope, so a
 * terminal result and the cache read that follows it can never report
 * two different clocks for the same audit.
 */
export async function put(
  env: WebCacheEnv,
  url: string,
  scorecard: unknown,
  specVersion: string,
  scoredAt: string = new Date().toISOString(),
): Promise<boolean> {
  if (!specVersion) throw new Error('web-cache.put: specVersion required (refusal-to-cache-half-state)');
  const targetUrl = (scorecard as { target_url?: unknown } | null)?.target_url;
  if (typeof targetUrl !== 'string' || targetUrl.length === 0) {
    throw new Error('web-cache.put: scorecard.target_url required (refusal-to-cache-half-state)');
  }

  const payload = {
    spec_version: specVersion,
    target_url: normalizeTargetUrl(url),
    scorecard,
    scored_at: scoredAt,
  };
  return writeAuditObject(env, await keyFor(url, specVersion), payload, 'web-cache.put');
}

/**
 * Delete the stored audit for a target at a spec version. A missing object is
 * a success. Never throws: a failure logs under `web-cache.delete` and
 * resolves false, so a caller whose write already landed can leave the record
 * for the next audit to remove.
 */
export async function remove(env: WebCacheEnv, url: string, specVersion: string): Promise<boolean> {
  const key = await keyFor(url, specVersion);
  try {
    await env.SCORE_CACHE.delete(key);
    return true;
  } catch (err) {
    emitLog({ scope: 'web-cache.delete' }, { key, error: errMsg(err) });
    return false;
  }
}

/**
 * A shallow copy of a stored scorecard with `public_listing` set to `value`.
 * Shared by the preserving writer and both inbound surfaces so the object
 * persisted to R2 and the one echoed back in a patch response can never take
 * a different shape.
 */
export function scorecardWithPublicListing(scorecard: unknown, value: boolean): Record<string, unknown> {
  return { ...(scorecard as Record<string, unknown>), public_listing: value };
}

/**
 * Re-put a stored audit with `public_listing` flipped, writing the flag into
 * both the envelope body and the board custom metadata in a single object
 * write (R2 has no partial-metadata update, so it is a full rewrite). Unlike
 * `put`, `scored_at` is sourced from the stored entry and carried forward so a
 * flag flip never resets the freshness or display-age windows; only an entry
 * that never carried a stamp gets one now. Never throws: a write failure logs
 * and resolves false so callers can refuse to report a patch that did not
 * land.
 */
export async function patchStoredPublicListing(
  env: WebCacheEnv,
  cached: CachedWebAudit,
  value: boolean,
): Promise<boolean> {
  return patchStoredScorecard(
    env,
    cached,
    scorecardWithPublicListing(cached.scorecard, value),
    'web-cache.patchStoredPublicListing',
  );
}

/**
 * Rewrite a stored audit around a changed scorecard, with `scored_at` carried
 * forward from the stored entry (only an entry that never carried a stamp
 * gets one now) and the board metadata derived from the new scorecard. Never
 * throws: a write failure logs under `scope` and resolves false.
 */
export async function patchStoredScorecard(
  env: WebCacheEnv,
  cached: CachedWebAudit,
  scorecard: unknown,
  scope: LogScope,
): Promise<boolean> {
  const payload = {
    spec_version: cached.spec_version,
    target_url: cached.target_url,
    scorecard,
    scored_at: cached.scored_at ?? new Date().toISOString(),
  };
  const key = await keyFor(cached.target_url, cached.spec_version);
  return writeAuditObject(env, key, payload, scope);
}

/**
 * Write a fully-stamped audit envelope to R2, deriving board custom metadata
 * from the same payload so body and metadata can never disagree. Never
 * throws: a write failure logs under `scope` and resolves false.
 */
async function writeAuditObject(
  env: WebCacheEnv,
  key: string,
  payload: CachedWebAudit & { scored_at: string },
  scope: LogScope,
): Promise<boolean> {
  try {
    await env.SCORE_CACHE.put(key, JSON.stringify(payload), {
      httpMetadata: { contentType: 'application/json', cacheControl: CACHE_CONTROL },
      customMetadata: boardMetadataOf(payload.target_url, payload.scorecard, payload.scored_at),
    });
    return true;
  } catch (err) {
    emitLog({ scope }, { key, error: errMsg(err) });
    return false;
  }
}

// Board fields duplicated into R2 custom metadata so the /web all view
// can enumerate cached sites with a bare list() — no per-object body
// fetch on the render path. R2 metadata is string-valued; readers parse.
function boardMetadataOf(targetUrl: string, scorecard: unknown, scoredAt: string): Record<string, string> {
  const sc = scorecard as {
    tool?: { name?: unknown };
    score_pct?: unknown;
    score?: { relative?: unknown; global?: unknown };
    public_listing?: unknown;
    registry_fingerprint?: unknown;
    site_hosts?: unknown;
  } | null;
  const domain = new URL(targetUrl).host;
  const toolName = sc?.tool?.name;
  const meta: Record<string, string> = {
    domain,
    name: typeof toolName === 'string' && toolName.length > 0 ? toolName : domain,
    scored_at: scoredAt,
    // Board gating reads custom metadata only (never the body), so the opt-in
    // flag must be dual-stored here; string-valued because R2 metadata is
    // string-only, and always emitted so a missing key can't read as opted-in.
    public_listing: String(sc?.public_listing ?? false),
    vantage: vantageNetworkOf(scorecard),
    // Read from the scorecard on every write, so a listing patch and the
    // backfill carry it forward.
    registry_fingerprint: isRegistryFingerprintPrefix(sc?.registry_fingerprint)
      ? sc.registry_fingerprint
      : UNKNOWN_REGISTRY,
  };
  const siteHosts = readSiteHosts(sc?.site_hosts);
  if (siteHosts.length > 0) meta.site_hosts = siteHosts.join(' ');
  if (typeof sc?.score_pct === 'number') meta.score_pct = String(sc.score_pct);
  if (typeof sc?.score?.relative === 'number') meta.relative = String(sc.score.relative);
  if (typeof sc?.score?.global === 'number') meta.global = String(sc.score.global);
  return meta;
}

const PER_DOMAIN_HASH_RE = /^[0-9a-f]{64}$/;

/**
 * `true` when `key` is a per-domain audit object at `specVersion` — the
 * `audits/web/<64-hex-hash>/<version>.json` shape. Aggregate keys (their
 * third segment is a `WebAggregateKind`, not a 64-char hex hash) and
 * off-version objects return false. The version segment is compared as a
 * literal string so version dots can never act as regex wildcards (0.5.0
 * must not match 0x5x0). Shared by the board enumeration and the one-time
 * `public_listing` backfill so the two can never disagree on which objects
 * are per-domain audits.
 */
export function isPerDomainAuditKey(key: string, specVersion: string): boolean {
  const parts = key.split('/');
  return parts.length === 4 && PER_DOMAIN_HASH_RE.test(parts[2]) && parts[3] === `${specVersion}.json`;
}

export type ListAllWebAuditsOpts = {
  specVersion: string;
  excludeDomains: ReadonlySet<string>;
  now?: number;
  maxAgeMs?: number;
};

export type WebAuditIndex = {
  /** Listed rows, with folded-in hosts and rows past the display window removed. */
  rows: WebListedAudit[];
  /** The registry fingerprint prefix each per-domain record at the spec version records, by key; null when it records none. */
  fingerprints: Map<string, string | null>;
};

/**
 * Enumerate every cached per-domain audit at `specVersion` from R2 custom
 * metadata alone. Skips aggregate keys, other spec versions, entries past the
 * display window, and entries whose metadata is missing or unparseable
 * (pre-metadata writes self-heal on their next audit). A host that a folded
 * site's `site_hosts` names is dropped, collected from every object before the
 * display-age filter runs, so a leftover record of the folded-in host stays off
 * the listing whatever happens to the site's own row. `fingerprints` covers
 * every per-domain record, filtered or not. Best-effort like the rest of this
 * module: a list failure logs and returns what was collected, never throws.
 */
export async function listWebAuditIndex(
  env: WebCacheEnv,
  opts: Omit<ListAllWebAuditsOpts, 'excludeDomains'>,
): Promise<WebAuditIndex> {
  const entries: WebListedAudit[] = [];
  const fingerprints = new Map<string, string | null>();
  const foldedAway = new Set<string>();
  const maxAgeMs = opts.maxAgeMs ?? WEB_ALL_BOARD_DISPLAY_MAX_AGE_MS;
  const now = opts.now ?? Date.now();
  let cursor: string | undefined;
  try {
    do {
      const page = await env.SCORE_CACHE.list({ prefix: 'audits/web/', include: ['customMetadata'], cursor });
      for (const obj of page.objects) {
        if (!isPerDomainAuditKey(obj.key, opts.specVersion)) continue;
        fingerprints.set(obj.key, recordedFingerprint(obj.customMetadata));
        for (const host of foldedHostsOf(obj.customMetadata)) foldedAway.add(host);
        const entry = parseListedMetadata(obj.customMetadata);
        if (entry) entries.push(entry);
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  } catch (err) {
    emitLog({ scope: 'web-cache.listAllWebAudits' }, { error: errMsg(err) });
  }
  const rows = entries.filter((entry) => !foldedAway.has(entry.domain) && !isStale(entry.scored_at, maxAgeMs, now));
  return { rows, fingerprints };
}

/**
 * The rows of `listWebAuditIndex` less the excluded (seeded/curated) domains.
 */
export async function listAllWebAudits(env: WebCacheEnv, opts: ListAllWebAuditsOpts): Promise<WebListedAudit[]> {
  const { rows } = await listWebAuditIndex(env, opts);
  return rows.filter((entry) => !opts.excludeDomains.has(entry.domain));
}

/**
 * The hosts a folded site's record folds into the site: every host its
 * `site_hosts` metadata names but its own domain. A host here has no record of
 * its own to list, whether or not its leftover record was deleted.
 */
function foldedHostsOf(meta: Record<string, string> | undefined): string[] {
  if (!meta?.site_hosts) return [];
  return meta.site_hosts.split(' ').filter((host) => host.length > 0 && host !== meta.domain);
}

/**
 * Board-listing gate for a non-curated row: a user-submitted audit lists only
 * on an explicit opt-in, and only when it ran from the public vantage, so a
 * local or credentialed run is never ranked as a public score. The single
 * exported predicate both board surfaces (the /web all view and the MCP list
 * tool) share, so they can never drift on what counts as listable. Curated
 * rows bypass this gate; the aggregate rebuild applies the vantage rule to them.
 */
export function isBoardListable(row: WebListedAudit): boolean {
  return row.public_listing === true && row.vantage === 'public';
}

function parseListedMetadata(meta: Record<string, string> | undefined): WebListedAudit | null {
  if (!meta) return null;
  const { domain, name, scored_at } = meta;
  if (!domain || !scored_at) return null;
  const scorePct = numberField(meta.score_pct);
  const relative = numberField(meta.relative);
  const globalScore = numberField(meta.global);
  if (scorePct === null || relative === null || globalScore === null) return null;
  return {
    domain,
    name: name && name.length > 0 ? name : domain,
    score_pct: scorePct,
    score: { relative, global: globalScore },
    scored_at,
    // A missing key coerces to false: an unmigrated object reads as not-listed.
    public_listing: meta.public_listing === 'true',
    vantage: meta.vantage === 'local' ? 'local' : 'public',
    registry_fingerprint: recordedFingerprint(meta),
  };
}

function recordedFingerprint(meta: Record<string, string> | undefined): string | null {
  const value = meta?.registry_fingerprint;
  return isRegistryFingerprintPrefix(value) ? value : null;
}

function numberField(raw: string | undefined): number | null {
  if (raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function getAggregate(
  env: WebCacheEnv,
  kind: WebAggregateKind,
  specVersion: string,
): Promise<CachedWebAggregate | null> {
  const key = aggregateKeyFor(kind, specVersion);
  let body: StoredBody;
  try {
    body = await readStoredBody(env, key);
  } catch (err) {
    emitLog({ scope: 'web-cache.getAggregate' }, { key, error: errMsg(err) });
    return null;
  }
  if (body === null) return null;

  if ('malformed' in body) {
    emitLog({ scope: 'web-cache.getAggregate' }, { key, error: `json_parse: ${errMsg(body.malformed)}` });
    env.SCORE_CACHE.delete(key).catch(() => {});
    return null;
  }

  const raw = body.parsed;
  if (!isCachedWebAggregate(raw)) {
    emitLog({ scope: 'web-cache.getAggregate' }, { key, error: 'corrupted_payload' });
    env.SCORE_CACHE.delete(key).catch(() => {});
    return null;
  }
  return raw;
}

/**
 * Write a board aggregate. Refuses a half-state (empty spec_version).
 * Best-effort like `put`: a write failure logs but never throws.
 */
export async function putAggregate(
  env: WebCacheEnv,
  kind: WebAggregateKind,
  entries: WebAggregateEntry[],
  specVersion: string,
): Promise<boolean> {
  if (!specVersion) throw new Error('web-cache.putAggregate: specVersion required (refusal-to-cache-half-state)');
  const payload: CachedWebAggregate = {
    spec_version: specVersion,
    generated_at: new Date().toISOString(),
    entries,
  };
  const key = aggregateKeyFor(kind, specVersion);
  try {
    await env.SCORE_CACHE.put(key, JSON.stringify(payload), {
      httpMetadata: { contentType: 'application/json', cacheControl: CACHE_CONTROL },
    });
    return true;
  } catch (err) {
    emitLog({ scope: 'web-cache.putAggregate' }, { key, error: errMsg(err) });
    return false;
  }
}

function isCachedWebAudit(value: unknown): value is CachedWebAudit {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.spec_version === 'string' &&
    obj.spec_version.length > 0 &&
    typeof obj.target_url === 'string' &&
    obj.target_url.length > 0 &&
    'scorecard' in obj &&
    obj.scorecard !== null &&
    obj.scorecard !== undefined &&
    (obj.scored_at === undefined || typeof obj.scored_at === 'string')
  );
}

function isWebAggregateEntry(value: unknown): value is WebAggregateEntry {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  const score = obj.score as Record<string, unknown> | null | undefined;
  return (
    typeof obj.domain === 'string' &&
    obj.domain.length > 0 &&
    typeof obj.url === 'string' &&
    typeof obj.name === 'string' &&
    typeof obj.description === 'string' &&
    typeof obj.score_pct === 'number' &&
    typeof score === 'object' &&
    score !== null &&
    typeof score.relative === 'number' &&
    typeof score.global === 'number'
  );
}

function isCachedWebAggregate(value: unknown): value is CachedWebAggregate {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.spec_version === 'string' &&
    obj.spec_version.length > 0 &&
    typeof obj.generated_at === 'string' &&
    Array.isArray(obj.entries) &&
    obj.entries.every(isWebAggregateEntry)
  );
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
