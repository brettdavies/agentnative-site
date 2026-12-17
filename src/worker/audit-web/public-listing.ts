// Shared decision for the opt-in `public_listing` flag on the web-audit
// inbound surfaces. The `POST /api/audit-web` route and the `POST /api/score`
// endpoint parse and gate the request their own way; this module owns only the
// tri-state resolution and the serve-cached / patch / re-audit choice so they
// route identically. The browser form's listing-only change shares the
// per-domain flip meter, and `audit_website` shares the standing-listing
// reading.
//
// The flag is `boolean | undefined` end to end: an omitted request value
// stays distinct from an explicit `false` so a blank never erases a stored
// choice, collapsing to `false` only on a first-ever audit.

import { type CachedWebAudit, isStale, sha256Hex, WEB_AUDIT_STALE_AFTER_MS } from './cache';
import { consumeWebAuditFlipBudget } from './limiter';

/**
 * The stored flag read from a cached envelope, or `undefined` when the
 * object carries no flag key (a pre-opt-in write). A missing key is left
 * undefined rather than coerced so callers can tell "no stored choice" from
 * an explicit stored `false`.
 */
export function storedPublicListing(cached: CachedWebAudit | null): boolean | undefined {
  const value = (cached?.scorecard as { public_listing?: unknown } | null | undefined)?.public_listing;
  return typeof value === 'boolean' ? value : undefined;
}

/**
 * The listing a run that writes nothing carries: the stored choice, or
 * unlisted when no choice was ever stored, the value a first audit defaults
 * to.
 */
export function standingPublicListing(cached: CachedWebAudit | null): boolean {
  return storedPublicListing(cached) ?? false;
}

/**
 * A request's listing choice as it applies to a site. A curated site is always
 * listed, so any choice made about one lists it; a blank stays blank.
 */
export function listingChoiceFor(curated: boolean, explicit: boolean | undefined): boolean | undefined {
  return curated && explicit !== undefined ? true : explicit;
}

/**
 * The write path a resolved request takes.
 *
 * `flagChanges` reports whether the write alters the stored listing value
 * (as opposed to a no-op serve or a same-value re-audit), letting a caller
 * meter flag flips separately from audit volume. It is false for a curated
 * site, whose flag is nobody's choice to flip.
 */
export type PublicListingWrite =
  | { path: 'serve-cached'; flagChanges: false }
  | { path: 'patch'; value: boolean; cached: CachedWebAudit; flagChanges: boolean }
  | { path: 'audit'; value: boolean; flagChanges: boolean };

/**
 * Resolve the tri-state request value against the stored entry and choose a
 * write path.
 *
 * A fresh cached hit serves cached for an omitted or value-matching request
 * and patches (flag-only, `scored_at`-preserving) for an explicit value the
 * stored envelope does not already carry. An object with no stored flag key
 * never matches an explicit value, so an explicit request always patches it
 * to make the stored schema exact. A stale hit or a first-ever miss
 * re-audits, resolving the flag as `explicit ?? prior ?? false` so a blank
 * preserves a prior stored choice and only a first-ever audit defaults off.
 * A curated site resolves to listed on every path.
 */
export function decidePublicListingWrite(input: {
  explicit: boolean | undefined;
  cached: CachedWebAudit | null;
  curated?: boolean;
  now?: number;
}): PublicListingWrite {
  const { cached, curated = false } = input;
  const explicit = listingChoiceFor(curated, input.explicit);
  const prior = storedPublicListing(cached);

  if (cached && !isStale(cached.scored_at, WEB_AUDIT_STALE_AFTER_MS, input.now)) {
    if (explicit === undefined || explicit === prior) {
      return { path: 'serve-cached', flagChanges: false };
    }
    return { path: 'patch', value: explicit, cached, flagChanges: !curated };
  }

  const value = curated || (explicit ?? prior ?? false);
  return { path: 'audit', value, flagChanges: !curated && value !== (prior ?? false) };
}

/**
 * The `public_listing` value a (re-)audit should carry, shared by both
 * inbound surfaces so they resolve it identically.
 *
 * When the decision already chose the audit path its resolved value is
 * authoritative. A surface reaches its own audit branch with any other
 * decision only when its staleness snapshot lagged the decision's across
 * the request boundary; there an omitted flag must still carry the prior
 * stored choice rather than reset it, so the value is re-resolved as
 * `explicit ?? prior ?? false`.
 */
export function resolveAuditListing(
  write: PublicListingWrite,
  explicit: boolean | undefined,
  cached: CachedWebAudit | null,
): boolean {
  return write.path === 'audit' ? write.value : (explicit ?? storedPublicListing(cached) ?? false);
}

/**
 * Outcome of metering a resolved write against the per-domain flip budget.
 * `allowed` covers a write that spent a token, a no-op that spent nothing, and
 * (fail-open) a request when no KV binding is configured; `rate-limited` means
 * the domain's flip budget is exhausted and the caller must reject the flip
 * before writing.
 */
export type FlipLimitOutcome = 'allowed' | 'rate-limited';

/**
 * Meter a re-audit whose resolved listing differs from the stored one against
 * the per-domain flip budget. The listing patch (`patchWebListing`, which the
 * browser form calls) draws on the same budget
 * through `meterListingFlip`, so every flag change spends one token per domain.
 * Only a write that actually changes the stored flag (`flagChanges`) spends a
 * token; a serve-cached no-op or a same-value re-audit is free. Keyed by a hash
 * of the domain, following the cache-key hashing convention. Fails open when no KV binding is present, mirroring the hourly
 * limiter (both surfaces skip that gate when `SCORE_KV` is unset), so a dev or
 * unprovisioned env still serves flips while the primary bot defenses
 * (Turnstile, burst + hourly limiters, the staleness gate) stand.
 */
export async function enforcePublicListingFlipLimit(input: {
  write: PublicListingWrite;
  kv: KVNamespace | undefined;
  domain: string;
}): Promise<FlipLimitOutcome> {
  if (!input.write.flagChanges) return 'allowed';
  return meterListingFlip(input.kv, input.domain);
}

/** Spend one unit of `domain`'s flip budget; allowed without a KV binding, as the other windows are. */
export async function meterListingFlip(kv: KVNamespace | undefined, domain: string): Promise<FlipLimitOutcome> {
  if (!kv) return 'allowed';
  const ok = await consumeWebAuditFlipBudget(kv, await sha256Hex(domain));
  return ok ? 'allowed' : 'rate-limited';
}
