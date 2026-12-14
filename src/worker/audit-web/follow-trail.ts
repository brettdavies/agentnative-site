// The declared-hosts trail: one entry per URL the audited site declares
// off its origin, the closed vocabulary of how the audit treated it, and
// the refusals settled before any request, which no response can change.

import { CANONICAL_SITE_URL } from '../../shared/site-url';
import { hostOf } from '../../shared/url-host';
import { type Declaration, isTemplatedUrl } from './discovery-documents';
import { type AdmittedBy, normalizeEndpointUrl } from './reciprocity';
import { onSite } from './site-origins';
import { parseIpv4Literal, validatePublicUrl } from './ssrf';

const SELF_ZONE = new URL(CANONICAL_SITE_URL).hostname;
const CANONICAL_SELF_ENDPOINT = normalizeEndpointUrl(`${CANONICAL_SITE_URL}/mcp`);

export type TrailOutcome =
  | 'followed'
  | 'reciprocity-refused'
  | 'not-followed'
  | 'blocked'
  | 'unreachable'
  | 'budget-exceeded';
export type BudgetCause = 'per-audit-cap' | 'slice' | 'domain-budget';
export const NOT_FOLLOWED_REASONS = [
  'templated-url',
  'self-path',
  'beyond-endpoint-of-record',
  'follow-disabled',
  'no-service-desc',
  'insecure-scheme',
] as const;
export type NotFollowedReason = (typeof NOT_FOLLOWED_REASONS)[number];

/** One declared URL and how the audit treated it. */
export type TrailEntry = {
  surface: string;
  kind: Declaration['kind'];
  url: string;
  host?: string;
  final_url?: string;
  outcome: TrailOutcome;
  admitted_by?: AdmittedBy;
  cause?: BudgetCause;
  reason?: NotFollowedReason;
};

export type Settled = Pick<TrailEntry, 'final_url' | 'outcome' | 'admitted_by' | 'cause' | 'reason'>;

/** One trail entry per declared URL: the key a declaration and its entry share. */
export function declarationKey(declaration: Pick<Declaration, 'kind' | 'url'>): string {
  return `${declaration.kind} ${normalizeEndpointUrl(declaration.url) ?? declaration.url}`;
}

/** A declaration names a host outside the audited site: off its origins, or a template it cannot be placed on. */
export function declaresHost(declaration: Declaration, base: string, siteOrigins?: readonly string[]): boolean {
  return !onSite(declaration.url, base, siteOrigins);
}

export function trailEntry(declaration: Declaration, settled: Settled): TrailEntry {
  const host = hostOf(declaration.url);
  return {
    surface: declaration.source,
    kind: declaration.kind,
    url: declaration.url,
    ...(host !== null ? { host } : {}),
    ...(settled.final_url !== undefined ? { final_url: settled.final_url } : {}),
    outcome: settled.outcome,
    ...(settled.admitted_by !== undefined ? { admitted_by: settled.admitted_by } : {}),
    ...(settled.cause !== undefined ? { cause: settled.cause } : {}),
    ...(settled.reason !== undefined ? { reason: settled.reason } : {}),
  };
}

function isIpLiteral(hostname: string): boolean {
  return hostname.startsWith('[') || parseIpv4Literal(hostname) !== null;
}

/** True for anc's own zone, `anc.dev`, and every host under it. */
export function inSelfZone(rawHostname: string): boolean {
  // WHATWG URL keeps trailing dots as written, and `anc.dev.` and
  // `anc.dev..` name the same zone.
  const hostname = rawHostname.toLowerCase().replace(/\.+$/, '');
  return hostname === SELF_ZONE || hostname.endsWith(`.${SELF_ZONE}`);
}

// A URL anc cannot request (one that does not parse, or a scheme other
// than http(s)) names an endpoint no host can confirm to anc. `blocked`
// is kept for a host the guard refuses and an IP literal, which is what
// the rows say of it.
const UNREQUESTABLE: Settled = { outcome: 'reciprocity-refused' };
// What a declared host publishes naming its endpoint is its consent to be
// probed, and consent read over plaintext can be forged by anyone on the
// network path, so nothing a site declares over http is requested.
const INSECURE: Settled = { outcome: 'not-followed', reason: 'insecure-scheme' };

/**
 * Where the URL may not be requested at all, or null when it may. Only
 * https is requested, and the auditor's own zone admits only its canonical
 * MCP endpoint.
 */
export function refusal(url: string, kind: Declaration['kind']): Settled | null {
  const validated = validatePublicUrl(url);
  if (!validated.ok) return validated.refused === 'host' ? { outcome: 'blocked' } : UNREQUESTABLE;
  if (isIpLiteral(validated.url.hostname)) return { outcome: 'blocked' };
  if (validated.url.protocol !== 'https:') return INSECURE;
  if (
    inSelfZone(validated.url.hostname) &&
    (kind !== 'mcp-endpoint' || normalizeEndpointUrl(url) !== CANONICAL_SELF_ENDPOINT)
  ) {
    return { outcome: 'not-followed', reason: 'self-path' };
  }
  return null;
}

/**
 * Where a redirect hop may not be requested, or null when it may. A refused
 * hop that names a host records it as the final URL, so the rows read as the
 * host the redirect led to rather than the one that sent it there.
 */
export function hopRefusal(hop: string, kind: Declaration['kind']): Settled | null {
  const refused = hop === '' ? UNREQUESTABLE : refusal(hop, kind);
  if (refused === null) return null;
  return hostOf(hop) ? { final_url: hop, ...refused } : refused;
}

/** What a declaration settles to before the slice runs, or null when the slice must request it. */
export function settledUpfront(
  declaration: Declaration,
  input: { enabled: boolean; entryEndpointDeclared: boolean },
): Settled | null {
  if (declaration.not_followed !== undefined) return { outcome: 'not-followed', reason: declaration.not_followed };
  if (isTemplatedUrl(declaration.url)) return { outcome: 'not-followed', reason: 'templated-url' };
  if (!input.enabled) return { outcome: 'not-followed', reason: 'follow-disabled' };
  if (input.entryEndpointDeclared) return { outcome: 'not-followed', reason: 'beyond-endpoint-of-record' };
  return refusal(declaration.url, declaration.kind);
}

/** The declarations in order, each URL kept at its first place. */
export function unique<T extends Declaration>(declarations: readonly T[]): T[] {
  const keys = new Set<string>();
  return declarations.filter((declaration) => {
    const key = declarationKey(declaration);
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  });
}
