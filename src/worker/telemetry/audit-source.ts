// The link to what an audit was run against, for the daily digest and the
// per-audit email: the site, the repository, or the page the tool's own
// scorecard links. It reads only what is already stored, so a line that cannot
// be resolved prints without a link.

import { hasScorecard } from '../../shared/audit-envelope';
import { classifyTarget, type Lane } from '../../shared/audit-routes';
import { toolLink } from '../../shared/scorecard-format.mjs';
import * as cache from '../score/cache';
import { loadRegistryIndex, resolveCuratedSlug } from '../score/registry-lookup';
import { SPEC_VERSION } from '../spec-version.gen';

export type AuditSourceEnv = cache.CacheEnv & { ASSETS: Fetcher };

export type AuditSourceInput = {
  lane: Lane;
  target: string;
  /** Whether the run saved a scorecard; only a saved run has a stored record to read. */
  saved: boolean;
};

async function cliSource(env: AuditSourceEnv, target: string, saved: boolean): Promise<string | null> {
  const registry = await loadRegistryIndex(env);
  const slug = resolveCuratedSlug(target, registry);
  const entry = slug === null ? undefined : registry.by_slug[slug];
  // A curated page links its registry entry; an entry with no committed
  // scorecard owns no page, so its binary is served from the stored record.
  if (hasScorecard(entry)) return toolLink({ repo: entry.repo, url: entry.url })?.url ?? null;
  if (!saved) return null;
  const record = await cache.get(env, cache.keyFor(target, SPEC_VERSION));
  return toolLink({ packageRef: record?.install })?.url ?? null;
}

/**
 * The link for an audit's target, or null when there is none. The target is
 * classified again, so a free-text target never becomes a link. Never throws.
 */
export async function auditSourceLink(env: AuditSourceEnv, audit: AuditSourceInput): Promise<string | null> {
  try {
    const classified = classifyTarget(audit.target);
    if (!classified.ok || classified.lane !== audit.lane) return null;
    if (classified.kind === 'web') return `https://${classified.target}`;
    if (classified.kind === 'cli-branch') return `https://github.com/${classified.owner}/${classified.repo}`;
    return await cliSource(env, classified.target, audit.saved);
  } catch {
    return null;
  }
}
