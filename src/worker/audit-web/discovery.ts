// MCP endpoint discovery on the audited origin, SEP-2127 first.
//
// Two phases. The document reads come first: one concurrent round of the
// SEP-1649 well-known cards, the ARD manifest at its current and legacy
// locations, and the API catalog, then the first MCP server-card entries of
// the manifest of record: an inline card is read in place, a card URL on the
// audited origin is fetched, and a card URL anywhere else is returned as a
// declaration and never requested here. A card's endpoint on the audited
// origin, manifest cards first, is the endpoint. Without one,
// the endpoint probing that follows sends legacy `initialize` and modern
// `tools/list` POSTs to the common paths together under one timeout, and a
// legacy answer wins (discovery-posts.ts). With no answer, a common path
// that drew a 401 is the endpoint when RFC 9728 metadata on the audited
// host names it, which is how an endpoint that requires sign-in is found
// (mcp-auth.ts). The split lets the engine follow the declarations the
// documents name while the POSTs are in flight.
//
// A card's endpoint is attacker-controlled, so one off the audited origin,
// or one written as a URL template, is recorded as a declaration and never
// probed from discovery, the same way scoped-llms restricts llms.txt hrefs.
//
// The card of record is the first card in SEP-2127 order: a manifest card,
// then the card at <endpoint> + card_suffix when it is a card of either
// generation, then a SEP-1649 well-known card. Within one source a card
// naming an endpoint on the audited origin comes first, else the strongest
// that parses (discovery-documents.ts). With no card that parses, a card
// the site published at a manifest URL or a well-known path that answered
// with a JSON content type and does not parse is kept, so the card check
// reads it broken; the guessed suffix URL never counts as published. For a
// followed endpoint, the card the follow slice read for it can take the
// place of this one (endpoint-of-record.ts). The card of record, the ARD
// manifest the ard check scores (discovery-documents.ts), and the API
// catalog are kept for later checks, each read under
// DOCUMENT_MAX_BODY_BYTES. Every pass is bounded by both the per-audit
// deadline and the discovery budget, so the passes together cannot outrun
// the audit budget even against a target that never answers.

import type { RetainedDocumentKey } from '../../shared/web-audit-documents';
import { API_CATALOG_PATH, type CatalogAnchor, catalogAnchors } from './api-catalog';
import type { ProbeResponse } from './assert';
import {
  type ArdRead,
  apiCatalogShape,
  ardManifestOfRecord,
  ardManifestOfRow,
  ardShape,
  type CardRead,
  cardDeclaresAuthentication,
  cardItem,
  cardSuffixUrl,
  catalogCardEntries,
  documentItem,
  isCardOfEitherGeneration,
  MCP_SERVER_CARD_TYPE,
  type McpDeclaration,
  parseJsonObject,
  preferredCard,
  type RetainedDocument,
  readCard,
  retainedArd,
  retainedCard,
  unparseablePublishedCard,
} from './discovery-documents';
import { probeCommonPaths } from './discovery-posts';
import { phaseBudget, resolveUrl } from './handlers/shared';
import type { EvidenceItem } from './handlers/types';
import { directArtifactSource, type SignInChallenge, signInEndpoint } from './mcp-auth';
import type { MetadataMatch } from './reciprocity';
import type { WebAuditDiscoveryConfig } from './registry';
import { onSite } from './site-origins';
import { type AuditFetchOptions, DOCUMENT_MAX_BODY_BYTES, guardedFetch } from './ssrf';

export interface DiscoveryOptions {
  timeoutMs: number;
  fetchOptions?: AuditFetchOptions;
  /** Absolute per-audit deadline in ms; hops stop once it is spent. */
  deadlineAt?: number;
  /** Injectable clock, matching the engine's deterministic deadline tests. */
  now?: () => number;
}

export interface DiscoveryResult {
  endpoint: string | null;
  /** The RFC 9728 metadata that made a common path answering 401 the endpoint; null otherwise. */
  endpointMetadata: MetadataMatch | null;
  /** The 401 that common path answered; null when the endpoint was found another way. */
  endpointChallenge: SignInChallenge | null;
  evidence: EvidenceItem[];
  /** In SEP-2127 order: the manifest's entries, the suffix card, then the well-known cards. */
  declarations: McpDeclaration[];
  /** Where common paths redirected their POSTs off the audited origin, in probe order. */
  redirected: McpDeclaration[];
  documents: ReadonlyMap<RetainedDocumentKey, RetainedDocument>;
  /** The API catalog's anchors, in linkset order. */
  apiAnchors: CatalogAnchor[];
}

/** Discovery after its document reads, before any POST. */
export interface DiscoveryDocuments {
  /** What the documents declare so far, in SEP-2127 order; a suffix card read later can add more. */
  declarations: McpDeclaration[];
  /** An endpoint a card names on the audited origin, which no POST can displace. */
  cardEndpoint: string | null;
  /** The API catalog's anchors, in linkset order. */
  apiAnchors: CatalogAnchor[];
  /** The HTTP status of every document read; null where the request got no answer. */
  statuses: Array<number | null>;
  /** The common-path POSTs and the suffix-card read that finish discovery. */
  probeEndpoint(): Promise<DiscoveryResult>;
}

// Hard wall-clock cap on the whole discovery phase. Discovery is a
// prerequisite for the MCP checks, not the audit itself, so it must never
// starve the check waves: a target that tarpits unsolicited POSTs (drops
// them without responding until the socket times out) would otherwise eat
// one full per-check timeout per candidate path and spend the entire
// per-audit deadline before the first real check runs.
export const DISCOVERY_BUDGET_MS = 12_000;

// The extension's discovery flow asks for a card by its media type.
const CARD_REQUEST_HEADERS = { accept: MCP_SERVER_CARD_TYPE };

type CatalogSlot =
  | { index: number; read: CardRead }
  | { index: number; declaration: McpDeclaration }
  | { index: number };

function pathOf(url: string): string {
  const u = new URL(url);
  return `${u.pathname}${u.search}`;
}

export async function discoverMcpEndpoint(
  base: string,
  cfg: WebAuditDiscoveryConfig,
  opts: DiscoveryOptions,
): Promise<DiscoveryResult> {
  return (await readDiscoveryDocuments(base, cfg, opts)).probeEndpoint();
}

export async function readDiscoveryDocuments(
  base: string,
  cfg: WebAuditDiscoveryConfig,
  opts: DiscoveryOptions,
): Promise<DiscoveryDocuments> {
  const budget = phaseBudget(DISCOVERY_BUDGET_MS, opts.timeoutMs, {
    deadlineAt: opts.deadlineAt,
    now: opts.now ?? Date.now,
  });
  const passBudget = budget.slice;
  const siteOrigins = opts.fetchOptions?.siteOrigins;
  const readDocument = (url: string, timeoutMs: number, headers?: Record<string, string>) =>
    guardedFetch(url, headers === undefined ? {} : { headers }, {
      ...opts.fetchOptions,
      timeoutMs,
      maxBodyBytes: DOCUMENT_MAX_BODY_BYTES,
    });

  let wellKnown: CardRead[] = [];
  const documentItems: EvidenceItem[] = [];
  const documentResponses: ProbeResponse[] = [];
  const catalogSlots: CatalogSlot[] = [];
  let postItems: EvidenceItem[] = [];
  let postEndpoint: string | null = null;
  let postRedirected: McpDeclaration[] = [];
  let postMetadata: MetadataMatch | null = null;
  let postChallenge: SignInChallenge | null = null;
  let suffix: CardRead | null = null;
  let deadlineHit = false;
  let apiAnchors: CatalogAnchor[] = [];
  const documents = new Map<RetainedDocumentKey, RetainedDocument>();
  // The location the manifest of record was read at, which its entries' pointers name.
  let manifestPath = cfg.ard;

  const catalogReads = (): CardRead[] => catalogSlots.flatMap((slot) => ('read' in slot ? [slot.read] : []));
  const cardWinner = (): CardRead | null =>
    catalogReads().find((r) => r.endpoint !== null) ?? wellKnown.find((r) => r.endpoint !== null) ?? null;

  const finish = (): DiscoveryResult => {
    const endpoint = cardWinner()?.endpoint ?? postEndpoint;
    // The suffix URL is a guess the site never published, and an MCP
    // handler can answer it with any JSON object, a JSON-RPC error included.
    const suffixCard = suffix !== null && isCardOfEitherGeneration(suffix.card) ? suffix : null;
    const record =
      preferredCard(catalogReads()) ??
      suffixCard ??
      preferredCard(wellKnown) ??
      unparseablePublishedCard([...catalogReads(), ...wellKnown]);
    if (record !== null) documents.set('server-card', retainedCard(record.url, record.response));
    // SEP-2127 cards carry no auth field, so the declaration comes from
    // whichever card of either generation names the discovered endpoint.
    const authCard =
      endpoint === null
        ? null
        : ([...catalogReads(), ...(suffix !== null ? [suffix] : []), ...wellKnown].find(
            (r) => r.endpoint === endpoint && r.card !== null && cardDeclaresAuthentication(r.card),
          ) ?? null);
    const item = (read: CardRead) => cardItem(read, read === record, read === authCard);
    const catalogItem = (slot: CatalogSlot): EvidenceItem => {
      if ('read' in slot) return item(slot.read);
      if ('declaration' in slot) {
        return {
          source: slot.declaration.source,
          card_url: slot.declaration.url,
          blocked: 'off-origin card declaration',
        };
      }
      return { source: `${manifestPath}#/entries/${slot.index}`, note: 'manifest entry names no card url or data' };
    };
    const evidence: EvidenceItem[] = [
      ...wellKnown.map(item),
      ...documentItems,
      ...catalogSlots.map(catalogItem),
      ...postItems,
      ...(suffix !== null ? [item(suffix)] : []),
      ...(deadlineHit ? [{ note: 'per-audit deadline exceeded during discovery' }] : []),
    ];
    // The audited site serves its own endpoint, so where its other paths
    // redirect can never become the endpoint of record.
    const redirected =
      endpoint === null
        ? postRedirected
        : postRedirected.map((d): McpDeclaration => ({ ...d, not_followed: 'beyond-endpoint-of-record' }));
    const foundByPost = endpoint !== null && endpoint === postEndpoint;
    return {
      endpoint,
      endpointMetadata: foundByPost ? postMetadata : null,
      endpointChallenge: foundByPost ? postChallenge : null,
      evidence,
      declarations: declared(),
      redirected,
      documents,
      apiAnchors,
    };
  };
  const declared = (): McpDeclaration[] => {
    const ofRead = (read: CardRead) => [read.declaration, ...read.others];
    return [
      ...catalogSlots.flatMap((slot) =>
        'read' in slot ? ofRead(slot.read) : 'declaration' in slot ? [slot.declaration] : [],
      ),
      ...(suffix !== null ? ofRead(suffix) : []),
      ...wellKnown.flatMap(ofRead),
    ].filter((d): d is McpDeclaration => d !== null);
  };
  const exhausted = (): DiscoveryResult => {
    deadlineHit = true;
    return finish();
  };
  const documentsRead = (probeEndpoint: () => Promise<DiscoveryResult>): DiscoveryDocuments => ({
    declarations: declared(),
    cardEndpoint: cardWinner()?.endpoint ?? null,
    apiAnchors,
    statuses: [
      ...wellKnown.map((read) => read.response.status),
      ...documentResponses.map((response) => response.status),
      ...catalogReads()
        .filter((read) => !read.inline)
        .map((read) => read.response.status),
    ],
    probeEndpoint,
  });
  const spent = () => documentsRead(async () => exhausted());

  // Document reads: the SEP-1649 cards, the ARD manifest's two locations, the API catalog.
  const wellKnownTargets = cfg.well_known
    .map((path) => ({ path, url: resolveUrl(base, path) }))
    .filter((t) => t.url.length > 0);
  const ardUrl = resolveUrl(base, cfg.ard);
  const ardLegacyUrl = resolveUrl(base, cfg.ard_legacy);
  const apiCatalogUrl = resolveUrl(base, API_CATALOG_PATH);
  const documentPass = passBudget();
  if (documentPass === null) return spent();
  const [cardResponses, ardResp, ardLegacyResp, apiCatalogResp] = await Promise.all([
    Promise.all(wellKnownTargets.map((t) => readDocument(t.url, documentPass))),
    readDocument(ardUrl, documentPass),
    readDocument(ardLegacyUrl, documentPass),
    readDocument(apiCatalogUrl, documentPass),
  ]);
  wellKnown = wellKnownTargets.map((t, i) => readCard(t.path, t.url, cardResponses[i], false, base, siteOrigins));
  const ardReads: ArdRead[] = [
    { path: cfg.ard, url: ardUrl, response: ardResp, legacy: false },
    { path: cfg.ard_legacy, url: ardLegacyUrl, response: ardLegacyResp, legacy: true },
  ];
  const ard = ardManifestOfRecord(ardReads[0], ardReads[1]);
  const scoredArd = ardManifestOfRow(ardReads[0], ardReads[1]);
  const manifest = ard.response.status === 200 ? parseJsonObject(ard.response) : null;
  const manifestUrl = ard.url;
  manifestPath = ard.path;
  documentResponses.push(ardResp, ardLegacyResp, apiCatalogResp);
  const apiCatalog = { url: apiCatalogUrl, response: apiCatalogResp };
  documents.set('ard', retainedArd(scoredArd, ardReads[1]));
  documents.set('api-catalog', apiCatalog);
  apiAnchors = catalogAnchors(apiCatalog);
  documentItems.push(
    ...ardReads.map((read) =>
      documentItem(
        read.path,
        read === scoredArd ? 'ard' : null,
        read.response,
        read.response.status === 200 ? ardShape(parseJsonObject(read.response)) : null,
      ),
    ),
    documentItem(
      API_CATALOG_PATH,
      'api-catalog',
      apiCatalogResp,
      apiCatalogResp.status === 200 ? apiCatalogShape(parseJsonObject(apiCatalogResp)) : null,
    ),
  );

  // The manifest's card entries: inline in place, same-origin URLs fetched.
  const entries = (manifest === null ? [] : catalogCardEntries(manifest)).map((entry) => {
    const url = 'url' in entry ? resolveUrl(manifestUrl, entry.url) : '';
    return { entry, url: url === '' ? null : url };
  });
  const fetchesCard = entries.some(({ url }) => url !== null && onSite(url, base, siteOrigins));
  const cardPass = fetchesCard ? passBudget() : 0;
  if (cardPass === null) return spent();
  const catalogSlot = async ({ entry, url }: (typeof entries)[number]): Promise<CatalogSlot> => {
    const pointer = `#/entries/${entry.index}`;
    if ('data' in entry) {
      const response = { ...ard.response, body: JSON.stringify(entry.data) };
      const read = readCard(
        `${manifestPath}${pointer}/data`,
        `${manifestUrl}${pointer}/data`,
        response,
        true,
        base,
        siteOrigins,
      );
      return { index: entry.index, read };
    }
    if (url === null) return { index: entry.index };
    if (!onSite(url, base, siteOrigins)) {
      return { index: entry.index, declaration: { kind: 'card-document', url, source: `${manifestPath}${pointer}` } };
    }
    const response = await readDocument(url, cardPass, CARD_REQUEST_HEADERS);
    return { index: entry.index, read: readCard(pathOf(url), url, response, false, base, siteOrigins) };
  };
  catalogSlots.push(...(await Promise.all(entries.map(catalogSlot))));

  return documentsRead(async () => {
    // POST probing, only when no card named an endpoint on the audited origin.
    const candidates = cfg.common_paths
      .map((path) => ({ path, url: resolveUrl(base, path) }))
      .filter((c) => c.url.length > 0);
    if (cardWinner() === null && candidates.length > 0) {
      const postPass = passBudget();
      if (postPass === null) return exhausted();
      const probed = await probeCommonPaths(candidates, cfg.protocol_version, postPass, opts.fetchOptions);
      postItems = probed.items;
      postEndpoint = probed.endpoint;
      postRedirected = probed.redirected;
      const signIn = await signInEndpoint(probed.challenged, directArtifactSource(passBudget, opts.fetchOptions));
      if (signIn !== null) {
        postEndpoint = signIn.path.url;
        postMetadata = signIn.metadata;
        postChallenge = signIn.challenge;
        postItems.push({
          source: signIn.path.path,
          endpoint: signIn.path.url,
          probed: `${signIn.path.probed} (auth required)`,
          resource_metadata: signIn.metadata.url,
        });
      }
    }

    // With no manifest card, the endpoint's own card outranks a SEP-1649 card.
    const endpoint = cardWinner()?.endpoint ?? postEndpoint;
    if (endpoint !== null && preferredCard(catalogReads()) === null) {
      const suffixPass = passBudget();
      if (suffixPass === null) return exhausted();
      const url = cardSuffixUrl(endpoint, cfg.card_suffix);
      suffix = readCard(
        pathOf(url),
        url,
        await readDocument(url, suffixPass, CARD_REQUEST_HEADERS),
        false,
        base,
        siteOrigins,
      );
    }
    return finish();
  });
}
