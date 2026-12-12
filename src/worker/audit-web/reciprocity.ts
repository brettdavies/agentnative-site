// Control-bound reciprocity: whether the host serving a declared MCP
// endpoint publishes an artifact naming it, which is the only thing that
// lets the auditor send that endpoint a wire probe. A site can declare any
// URL, so a declaration alone admits nothing.
//
// Three artifacts count, each read from a fixed location on the
// endpoint's own host: a SEP-2127 card at <endpoint> + card suffix, an
// entry in that host's ARD manifest (never the audited site's), read at
// the current location or, when that holds no manifest, the legacy one,
// and RFC 9728 protected-resource metadata. Each must name the endpoint exactly after
// RFC 3986 syntax normalization, so an artifact naming one path admits no
// other path, scheme, or port. A 405, an Allow header, or a JSON-RPC
// envelope is what any POST-only route answers, so none of them admits.
// Every artifact is read over https: one read over plaintext could be
// forged by anyone on the network path, and it would admit wire probes of
// a host that never published it.

import { hostOf } from '../../shared/url-host';
import type { ProbeResponse } from './assert';
import {
  cardShape,
  cardSuffixUrl,
  catalogCardEntries,
  isJsonObject,
  type JsonObject,
  MCP_SERVER_CARD_TYPE,
  parseJsonObject,
} from './discovery-documents';
import { RETRY_SHAPED_STATUSES, resolveUrl } from './handlers/shared';
import type { WebAuditDiscoveryConfig } from './registry';
import { DOCUMENT_MAX_BODY_BYTES, isHttpsUrl, METADATA_MAX_BODY_BYTES, notHttps, validatePublicUrl } from './ssrf';

export type AdmittedBy = 'card' | 'ard' | 'metadata';

export interface ArtifactReadOptions {
  maxBodyBytes: number;
  accept?: string;
}

/** Where reciprocity reads its artifacts; the caller owns timeouts, caps, budgets, and redirects. */
export interface ArtifactSource {
  get(url: string, opts: ArtifactReadOptions): Promise<ProbeResponse>;
  /** Records a location the resolver will not request, with the reason. */
  decline(url: string, why: string): void;
}

const PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
// A path no real resource lives at: metadata naming it as its resource
// was generated from the request, not published for an endpoint.
const ECHO_PROBE_PATH = '/anc-web-audit-no-such-resource';

/**
 * RFC 3986 syntax normalization: lowercase scheme, punycoded host, default
 * port dropped, an empty path read as `/`, fragment dropped. Null when the
 * value is not an absolute URL.
 */
export function normalizeEndpointUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function sameHost(a: string, b: string): boolean {
  const host = hostOf(a);
  return host !== null && host === hostOf(b);
}

function cardNamesEndpoint(card: JsonObject | null, cardUrl: string, endpoint: string): boolean {
  if (card === null || cardShape(card) !== 'sep-2127' || !Array.isArray(card.remotes)) return false;
  return card.remotes.some(
    (remote) =>
      isJsonObject(remote) &&
      typeof remote.url === 'string' &&
      normalizeEndpointUrl(resolveUrl(cardUrl, remote.url)) === endpoint,
  );
}

const cardRead = { maxBodyBytes: DOCUMENT_MAX_BODY_BYTES, accept: MCP_SERVER_CARD_TYPE };

/** The card read at `url` when it names `endpoint`, else null. */
async function cardNaming(source: ArtifactSource, url: string, endpoint: string): Promise<ProbeResponse | null> {
  const response = await source.get(url, cardRead);
  return response.status === 200 && cardNamesEndpoint(parseJsonObject(response), url, endpoint) ? response : null;
}

/** A card read where it was found; an inline manifest card is the manifest URL with a JSON Pointer fragment. */
type AdmittingCard = { url: string; response: ProbeResponse };

/** The endpoint host's ARD manifest: the current location's, else the legacy location's; null when neither holds one. */
async function hostManifest(
  source: ArtifactSource,
  endpoint: string,
  cfg: Pick<WebAuditDiscoveryConfig, 'ard' | 'ard_legacy'>,
): Promise<{ url: string; response: ProbeResponse; manifest: JsonObject } | null> {
  const origin = new URL(endpoint).origin;
  for (const path of [cfg.ard, cfg.ard_legacy]) {
    const url = resolveUrl(origin, path);
    const response = await source.get(url, { maxBodyBytes: DOCUMENT_MAX_BODY_BYTES });
    const manifest = response.status === 200 ? parseJsonObject(response) : null;
    if (manifest !== null) return { url, response, manifest };
  }
  return null;
}

/** The first card the endpoint host's own ARD manifest lists, inline or by a same-host URL, that names the endpoint. */
async function hostManifestCard(
  source: ArtifactSource,
  endpoint: string,
  cfg: Pick<WebAuditDiscoveryConfig, 'ard' | 'ard_legacy'>,
): Promise<AdmittingCard | null> {
  const read = await hostManifest(source, endpoint, cfg);
  if (read === null) return null;
  const { url: catalogUrl, response } = read;
  for (const entry of catalogCardEntries(read.manifest)) {
    if ('data' in entry) {
      if (cardNamesEndpoint(entry.data, catalogUrl, endpoint)) {
        return {
          url: `${catalogUrl}#/entries/${entry.index}/data`,
          response: { ...response, body: JSON.stringify(entry.data) },
        };
      }
    } else if ('url' in entry) {
      const cardUrl = resolveUrl(catalogUrl, entry.url);
      if (!sameHost(cardUrl, endpoint)) {
        source.decline(cardUrl, 'manifest card on another host');
        continue;
      }
      const card = await cardNaming(source, cardUrl, endpoint);
      if (card !== null) return { url: cardUrl, response: card };
    }
  }
  return null;
}

/** RFC 9728 §3.1: the path-suffixed well-known location, then the root one. */
export function protectedResourceMetadataUrls(endpoint: string): string[] {
  const u = new URL(endpoint);
  const path = u.pathname === '/' ? '' : u.pathname;
  const suffixed = `${u.origin}${PROTECTED_RESOURCE_PATH}${path}${u.search}`;
  const root = `${u.origin}${PROTECTED_RESOURCE_PATH}`;
  return suffixed === root ? [root] : [suffixed, root];
}

/** The `resource_metadata` URL a `WWW-Authenticate` challenge names, as written. */
export function resourceMetadataFromChallenge(challenge: string | undefined): string | null {
  const match = challenge?.match(/(?:^|[\s,])resource_metadata\s*=\s*(?:"([^"]*)"|([^\s,]+))/i);
  return match ? (match[1] ?? match[2] ?? null) : null;
}

/** RFC 9728 metadata naming an endpoint, and where it was read. */
export type MetadataMatch = { url: string; metadata: JsonObject };

async function readMetadata(source: ArtifactSource, url: string): Promise<JsonObject | null> {
  const response = await source.get(url, { maxBodyBytes: METADATA_MAX_BODY_BYTES });
  return response.status === 200 ? parseJsonObject(response) : null;
}

function resourceOf(metadata: JsonObject | null): string | null {
  return typeof metadata?.resource === 'string' ? normalizeEndpointUrl(metadata.resource) : null;
}

/**
 * The metadata URL a challenge names: undefined when it names none, null
 * when it names one the auditor will not read. It must be https, public,
 * and on the endpoint's own host; anywhere else is a host nothing vouched for.
 */
function challengeMetadataUrl(source: ArtifactSource, endpoint: string, challenge: string): string | null | undefined {
  const raw = resourceMetadataFromChallenge(challenge);
  if (raw === null) return undefined;
  const validated = validatePublicUrl(raw);
  if (!validated.ok) {
    source.decline(raw, validated.reason);
    return null;
  }
  if (validated.url.protocol !== 'https:' || !sameHost(raw, endpoint)) {
    source.decline(raw, 'metadata URL is not https on the endpoint host');
    return null;
  }
  return raw;
}

/**
 * What the nonsense-path metadata read says about a gateway that echoes any
 * requested path. `ruled-out`: it answered below 500 without naming that
 * path. `echoed`: it named it. `unanswered`: the read failed, timed out, ran
 * out of budget, hit a server error, or was asked to retry (408, 429), which
 * says nothing about the path.
 */
type EchoControl = 'ruled-out' | 'echoed' | 'unanswered';

async function echoControl(source: ArtifactSource, origin: string): Promise<EchoControl> {
  const response = await source.get(`${origin}${PROTECTED_RESOURCE_PATH}${ECHO_PROBE_PATH}`, {
    maxBodyBytes: METADATA_MAX_BODY_BYTES,
  });
  if (response.status === null || response.status >= 500 || RETRY_SHAPED_STATUSES.has(response.status)) {
    return 'unanswered';
  }
  const echoed = response.status === 200 ? resourceOf(parseJsonObject(response)) : null;
  return echoed === normalizeEndpointUrl(`${origin}${ECHO_PROBE_PATH}`) ? 'echoed' : 'ruled-out';
}

export interface MetadataResolveOptions {
  /** The `WWW-Authenticate` value of a 401 the endpoint answered. */
  challenge?: string;
  /**
   * The endpoint is already of record, so the metadata decides only whether
   * it requires sign-in, never whether it exists or may be probed. An
   * unanswered echo read then leaves the match standing, and only a read
   * that echoed the nonsense path refuses it. Where the metadata is what
   * finds or admits an endpoint, an unanswered read confirms nothing.
   */
  ofRecord?: boolean;
}

/**
 * Resolves RFC 9728 metadata for `endpoint` in order: the challenge's
 * `resource_metadata` URL when the endpoint sent one, else the
 * path-suffixed well-known location, then the root one. It matches only
 * when its `resource` normalizes to the endpoint. For an endpoint below the
 * root, metadata at a nonsense path must not echo that path back: a gateway
 * that generates metadata for any requested path confirms nothing.
 */
export async function resolveProtectedResourceMetadata(
  endpoint: string,
  source: ArtifactSource,
  options: MetadataResolveOptions = {},
): Promise<MetadataMatch | null> {
  const { challenge } = options;
  const fromChallenge = challenge === undefined ? undefined : challengeMetadataUrl(source, endpoint, challenge);
  if (fromChallenge === null) return null;
  let found: MetadataMatch | null = null;
  for (const url of fromChallenge !== undefined ? [fromChallenge] : protectedResourceMetadataUrls(endpoint)) {
    const metadata = await readMetadata(source, url);
    if (metadata !== null) {
      found = { url, metadata };
      break;
    }
  }
  if (found === null || resourceOf(found.metadata) !== endpoint) return null;
  const { origin, pathname } = new URL(endpoint);
  if (pathname === '/') return found;
  const echo = await echoControl(source, origin);
  return echo === 'ruled-out' || (echo === 'unanswered' && options.ofRecord === true) ? found : null;
}

/** A source that declines every URL other than https, answering it as a read that got no response. */
export function httpsOnly(source: ArtifactSource): ArtifactSource {
  return {
    get: (url, opts) => {
      if (isHttpsUrl(url)) return source.get(url, opts);
      source.decline(url, 'not https');
      return Promise.resolve(notHttps());
    },
    decline: (url, why) => source.decline(url, why),
  };
}

/** The artifact that admitted an endpoint, and the metadata or card when one of those is what did. */
export interface Admission {
  by: AdmittedBy;
  metadata: MetadataMatch | null;
  /** The card at <endpoint> + card suffix, or the one the host's ARD manifest lists, when a card admitted the endpoint. */
  card?: AdmittingCard;
}

/**
 * The artifact that admits `endpoint` (already normalized), checked in a
 * fixed order and stopping at the first that names it; null when none does.
 */
export async function admittingArtifact(
  endpoint: string,
  cfg: Pick<WebAuditDiscoveryConfig, 'ard' | 'ard_legacy' | 'card_suffix'>,
  source: ArtifactSource,
  challenge?: string,
): Promise<Admission | null> {
  const reading = httpsOnly(source);
  const cardUrl = cardSuffixUrl(endpoint, cfg.card_suffix);
  const card = await cardNaming(reading, cardUrl, endpoint);
  if (card !== null) return { by: 'card', metadata: null, card: { url: cardUrl, response: card } };
  const manifestCard = await hostManifestCard(reading, endpoint, cfg);
  if (manifestCard !== null) return { by: 'ard', metadata: null, card: manifestCard };
  const metadata = await resolveProtectedResourceMetadata(endpoint, reading, { challenge });
  return metadata === null ? null : { by: 'metadata', metadata };
}
