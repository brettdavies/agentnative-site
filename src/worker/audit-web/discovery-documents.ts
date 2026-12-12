// Pure logic for the documents MCP discovery reads: parsing and shape
// classification for server cards of both generations, the ARD manifest of
// record and its entries that name cards, and the API catalog; what a card
// declares; and the evidence row each read leaves. No I/O in this module.

import { MCP_SERVER_CARD_TYPE } from '../../shared/mcp-discovery';
import type { RetainedDocumentKey } from '../../shared/web-audit-documents';
import type { ProbeResponse } from './assert';
import { resolveUrl } from './handlers/shared';
import type { EvidenceItem } from './handlers/types';
import { onSite } from './site-origins';
import { parseStrictJson } from './strict-json';

export { MCP_SERVER_CARD_TYPE };

// Bounds the card reads one manifest can cause, whatever it lists.
export const MAX_CATALOG_CARDS = 4;

// The extension schema's remote URL template variable: `{name}`.
const URL_TEMPLATE_VARIABLE = /\{[A-Za-z_][A-Za-z0-9_]*\}/;

export type JsonObject = Record<string, unknown>;

/** A card with `remotes[]` is SEP-2127; one with `transport`, `mcp_endpoint`, or `url` is SEP-1649. */
export type CardShape = 'sep-2127' | 'sep-1649' | 'unrecognized' | 'unparseable';

export type DocumentShape = CardShape | 'ard' | 'linkset';

export function isJsonObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** The body as a JSON object; a body cut at its byte cap never parses. */
export function parseJsonObject(resp: ProbeResponse): JsonObject | null {
  if (resp.truncated) return null;
  try {
    const parsed: unknown = parseStrictJson(resp.body);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function cardShape(card: JsonObject | null): CardShape {
  if (card === null) return 'unparseable';
  if (Array.isArray(card.remotes)) return 'sep-2127';
  if ('transport' in card || 'mcp_endpoint' in card || 'url' in card) return 'sep-1649';
  return 'unrecognized';
}

const STANDING = { unparseable: 0, jsonObject: 1, sep1649: 2, sep2127: 3 } as const;

/**
 * Where a card stands as the card of record, highest first: a SEP-2127
 * card, a SEP-1649 card, any other JSON object, a body that does not parse.
 * A card without `remotes` that carries the `$schema` marker every SEP-2127
 * card has stands as SEP-2127, since the extension schema does not require
 * `remotes`.
 */
function cardStanding(card: JsonObject | null): number {
  switch (cardShape(card)) {
    case 'sep-2127':
      return STANDING.sep2127;
    case 'sep-1649':
      return STANDING.sep1649;
    case 'unrecognized':
      return typeof card?.$schema === 'string' ? STANDING.sep2127 : STANDING.jsonObject;
    case 'unparseable':
      return STANDING.unparseable;
  }
}

/** A card of either generation, which an arbitrary JSON object, a JSON-RPC error included, is not. */
export function isCardOfEitherGeneration(card: JsonObject | null): boolean {
  return cardStanding(card) >= STANDING.sep1649;
}

/** The first of `items` whose card stands highest; null when there are none. */
export function strongestCard<T>(items: readonly T[], cardOf: (item: T) => JsonObject | null): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (best === null || cardStanding(cardOf(item)) > cardStanding(cardOf(best))) best = item;
  }
  return best;
}

/** Whether `candidate` stands higher as the card of record than `record`; any card outranks none. */
export function outranks(candidate: RetainedDocument, record: RetainedDocument | undefined): boolean {
  if (record === undefined) return true;
  return cardStanding(parseJsonObject(candidate.response)) > cardStanding(parseJsonObject(record.response));
}

/** A card read as the document a later check scores. */
export function retainedCard(url: string, response: ProbeResponse): RetainedDocument {
  return { url, response, shape: cardShape(parseJsonObject(response)) };
}

export function ardShape(manifest: JsonObject | null): DocumentShape {
  if (manifest === null) return 'unparseable';
  return Array.isArray(manifest.entries) ? 'ard' : 'unrecognized';
}

export function apiCatalogShape(catalog: JsonObject | null): DocumentShape {
  if (catalog === null) return 'unparseable';
  return Array.isArray(catalog.linkset) ? 'linkset' : 'unrecognized';
}

/** A SEP-2127 remote `cardEndpoint` can take: streamable HTTP with a URL. */
function isStreamableRemote(remote: unknown): remote is JsonObject & { url: string } {
  return isJsonObject(remote) && remote.type === 'streamable-http' && typeof remote.url === 'string';
}

/**
 * The endpoint a card declares, as written: a SEP-2127 card's first
 * `streamable-http` remote, else the first SEP-1649 endpoint field present.
 */
export function cardEndpoint(card: JsonObject): string | null {
  if (Array.isArray(card.remotes)) {
    for (const remote of card.remotes) {
      if (isStreamableRemote(remote)) return remote.url;
    }
    return null;
  }
  const transport = isJsonObject(card.transport) ? card.transport : {};
  for (const value of [card.mcp_endpoint, card.url, transport.url, transport.endpoint]) {
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

/** A SEP-1649 `authentication` object that says sign-in is required or lists at least one scheme. */
function declaresAuthentication(value: unknown): boolean {
  if (!isJsonObject(value)) return false;
  if (value.required === true) return true;
  return Array.isArray(value.schemes) && value.schemes.some((scheme) => typeof scheme === 'string' && scheme !== '');
}

/**
 * A card declares authentication the way SEP-1649 cards spell it. A card
 * saying `required: false` with no scheme documents an open server.
 */
export function cardDeclaresAuthentication(card: JsonObject): boolean {
  return declaresAuthentication(card.authentication) || declaresAuthentication(card.auth);
}

/** A URL carrying a `{variable}` needs values the auditor does not have, so it is never requested. */
export function isTemplatedUrl(url: string): boolean {
  return URL_TEMPLATE_VARIABLE.test(url);
}

/** The card location the extension defines for an endpoint: its URL plus the suffix, query dropped. */
export function cardSuffixUrl(endpoint: string, suffix: string): string {
  const u = new URL(endpoint);
  u.pathname = `${u.pathname.replace(/\/+$/, '')}${suffix}`;
  u.search = '';
  u.hash = '';
  return u.toString();
}

export type CatalogCardEntry = { index: number; data: JsonObject } | { index: number; url: string } | { index: number };

/** The first MCP server-card entries of an ARD manifest, inline `data` preferred over `url`. */
export function catalogCardEntries(catalog: JsonObject): CatalogCardEntry[] {
  const entries = Array.isArray(catalog.entries) ? catalog.entries : [];
  const out: CatalogCardEntry[] = [];
  for (const [index, entry] of entries.entries()) {
    if (out.length === MAX_CATALOG_CARDS) break;
    if (!isJsonObject(entry) || entry.type !== MCP_SERVER_CARD_TYPE) continue;
    if (isJsonObject(entry.data)) out.push({ index, data: entry.data });
    else if (typeof entry.url === 'string') out.push({ index, url: entry.url });
    else out.push({ index });
  }
  return out;
}

/** A URL a discovery document names, which the follow slice settles when it is off the audited origin. */
export interface Declaration {
  kind: 'mcp-endpoint' | 'card-document' | 'api-anchor' | 'api-description';
  url: string;
  /** Where it was declared: a path on the audited origin, or a manifest entry as a JSON Pointer. */
  source: string;
  not_followed?: 'templated-url' | 'beyond-endpoint-of-record' | 'no-service-desc';
}

/** An MCP endpoint or a card document that a discovery document names. */
export interface McpDeclaration extends Declaration {
  kind: 'mcp-endpoint' | 'card-document';
  not_followed?: 'templated-url' | 'beyond-endpoint-of-record';
}

/** A document discovery read and keeps for later checks. */
export interface RetainedDocument {
  /** Where it was read; an inline catalog card is the manifest URL with a JSON Pointer fragment. */
  url: string;
  response: ProbeResponse;
  /** Server cards only. */
  shape?: CardShape;
  /** ARD manifests only: read at the legacy location because the current one holds none. */
  legacy?: true;
  /** ARD manifests only: the legacy location's read, beside a manifest read at the current location. */
  alternate?: { url: string; response: ProbeResponse };
}

/** One read of a location an ARD manifest can sit at. */
export interface ArdRead {
  /** The registry path read, which evidence and entry pointers name. */
  path: string;
  url: string;
  response: ProbeResponse;
  legacy: boolean;
}

function answersManifest(read: ArdRead): boolean {
  return read.response.status === 200 && parseJsonObject(read.response) !== null;
}

/**
 * The manifest endpoint discovery reads entries from. ARD v0.91 §5.1 lets a
 * consumer read the legacy location as an equivalent source, so the first
 * that answers 200 with a JSON object wins, the current location first.
 * Without one, a 200 at the current location is a manifest that does not
 * parse, a 200 at the legacy location is one only when it claims a JSON
 * content type, since an HTML page there is a soft 404, and otherwise the
 * current location's answer stands.
 */
export function ardManifestOfRecord(current: ArdRead, legacy: ArdRead): ArdRead {
  if (answersManifest(current)) return current;
  if (answersManifest(legacy)) return legacy;
  if (current.response.status === 200) return current;
  if (legacy.response.status === 200 && claimsJson(legacy.response)) return legacy;
  return current;
}

/**
 * The manifest the ard check scores. ARD v0.91 §5.1 has a consumer fetch the
 * current location and only lets it read the legacy one, so a 200 at the
 * current location that claims JSON is scored even when it does not parse,
 * and a valid legacy manifest does not stand in for it. The legacy location
 * is scored only where the current one answers no JSON at all, as for
 * endpoint discovery.
 */
export function ardManifestOfRow(current: ArdRead, legacy: ArdRead): ArdRead {
  if (current.response.status === 200 && claimsJson(current.response)) return current;
  return ardManifestOfRecord(current, legacy);
}

/** The scored manifest as a retained document, with the legacy read beside one scored at the current location. */
export function retainedArd(scored: ArdRead, legacy: ArdRead): RetainedDocument {
  if (scored.legacy) return { url: scored.url, response: scored.response, legacy: true };
  return { url: scored.url, response: scored.response, alternate: { url: legacy.url, response: legacy.response } };
}

/** A card discovery read, with the endpoint it declares. */
export interface CardRead {
  source: string;
  url: string;
  response: ProbeResponse;
  /** An ARD manifest's inline card: read in place, with no request of its own. */
  inline: boolean;
  card: JsonObject | null;
  shape: CardShape | null;
  declaration: McpDeclaration | null;
  /** The card's other remotes: one card names one endpoint of record, so these are never followed. */
  others: McpDeclaration[];
  /** The declared endpoint when it is on the audited site and not a template. */
  endpoint: string | null;
}

/** A SEP-2127 card's remotes other than the one `cardEndpoint` takes. */
export function otherRemotes(card: JsonObject, source: string, base: string): McpDeclaration[] {
  if (!Array.isArray(card.remotes)) return [];
  const primary = card.remotes.findIndex(isStreamableRemote);
  return card.remotes.flatMap((remote, index): McpDeclaration[] => {
    if (index === primary || !isJsonObject(remote) || typeof remote.url !== 'string') return [];
    const url = isTemplatedUrl(remote.url) ? remote.url : resolveUrl(base, remote.url);
    return url === '' ? [] : [{ kind: 'mcp-endpoint', url, source, not_followed: 'beyond-endpoint-of-record' }];
  });
}

export function readCard(
  source: string,
  url: string,
  response: ProbeResponse,
  inline: boolean,
  base: string,
  siteOrigins?: readonly string[],
): CardRead {
  const answered = inline || response.status === 200;
  const card = answered ? parseJsonObject(response) : null;
  const read: CardRead = {
    source,
    url,
    response,
    inline,
    card,
    shape: answered ? cardShape(card) : null,
    declaration: null,
    others: card === null ? [] : otherRemotes(card, source, base),
    endpoint: null,
  };
  const declared = card === null ? null : cardEndpoint(card);
  if (declared === null) return read;
  if (isTemplatedUrl(declared)) {
    return { ...read, declaration: { kind: 'mcp-endpoint', url: declared, source, not_followed: 'templated-url' } };
  }
  const resolved = resolveUrl(base, declared);
  return {
    ...read,
    declaration: { kind: 'mcp-endpoint', url: resolved, source },
    endpoint: onSite(resolved, base, siteOrigins) ? resolved : null,
  };
}

/** The card that names an audited-origin endpoint, else the strongest that parses, the first of equal standing. */
export function preferredCard(reads: readonly CardRead[]): CardRead | null {
  return (
    reads.find((r) => r.endpoint !== null) ??
    strongestCard(
      reads.filter((r) => r.card !== null),
      (r) => r.card,
    )
  );
}

function claimsJson(response: ProbeResponse): boolean {
  const type = (response.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  return type === 'application/json' || type.endsWith('+json');
}

/**
 * The first card a site published that answered 200 with a JSON content
 * type and does not parse, which the card check reads as broken. An HTML
 * page answering 200 at a well-known path is a soft 404, not a card.
 */
export function unparseablePublishedCard(reads: readonly CardRead[]): CardRead | null {
  return reads.find((r) => r.shape === 'unparseable' && claimsJson(r.response)) ?? null;
}

function responseFields(resp: ProbeResponse): EvidenceItem {
  return {
    status: resp.status,
    ...(resp.error !== null ? { error: resp.error } : {}),
    ...(resp.truncated ? { truncated: true } : {}),
  };
}

/** A document read's evidence row; `key` names the retained document it is, null for a read not kept. */
export function documentItem(
  source: string,
  key: RetainedDocumentKey | null,
  resp: ProbeResponse,
  shape: DocumentShape | null,
): EvidenceItem {
  return {
    source,
    ...(key !== null ? { document: key } : {}),
    ...responseFields(resp),
    ...(shape !== null ? { shape } : {}),
  };
}

export function cardItem(read: CardRead, isRecord: boolean, authentication: boolean): EvidenceItem {
  const item: EvidenceItem = { source: read.source };
  if (isRecord) item.document = 'server-card';
  if (!read.inline) Object.assign(item, responseFields(read.response));
  if (read.shape !== null) item.shape = read.shape;
  if (read.declaration !== null) {
    item.endpoint = read.declaration.url;
    if (authentication) item.authentication = true;
    if (read.declaration.not_followed !== undefined) item.not_followed = 'templated url';
    else if (read.endpoint === null) item.blocked = 'off-origin endpoint declaration';
  } else if (read.card !== null) {
    item.note = 'card present, no endpoint field';
  }
  return item;
}
