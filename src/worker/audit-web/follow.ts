// The follow slice: one hop from the audited site to the off-origin hosts
// it declares, under its own share of the deadline.
//
// A card-document declaration is fetched to learn the endpoint it names.
// An endpoint declaration gets one GET of its own URL, which may take one
// redirect hop the slice validates and charges itself, then reciprocity on
// the final host (reciprocity.ts). Endpoints are tried in declaration order
// and the first one admitted is the slice's endpoint, so the requests a
// declaration list can cause stop at the endpoint the audit will use.
//
// The card documents declared ahead of every endpoint the slice could admit
// are read side by side, each GET capped so a host that hangs leaves the
// slice to the endpoints after it. Host slots, domain reservations, and the
// request cap admit those GETs and their redirect hops in declaration order,
// never in the order hosts answer (follow-requests.ts). A card document
// declared after such an endpoint is read at its place, and only while no
// endpoint is admitted.
//
// Declarations arrive in batches: what discovery's documents declare, then
// where its POSTs were redirected off the audited origin, which is known
// only once they finish, then the API catalog's anchors and descriptions
// (follow-api.ts), so no API host takes the host slot an MCP endpoint
// needs. A later batch settles after the earlier ones, on the same slice
// clock, caps, and budgets, as if declared after them.
//
// Every failure of an endpoint's reciprocity, from a dead host to a card
// naming another URL, records one outcome, so the trail cannot be read as
// an oracle for what a third-party host serves. A card document is the
// site's own declaration, read rather than confirmed, so a card host that
// gives no response at all, or one the edge answers for, records
// unreachable; any answer that yields no endpoint records
// reciprocity-refused. Caps, budgets, and guard refusals are decided
// before any request and record their own outcomes.
// The trail follows declaration order, never completion order.
//
// The slice keeps the card it read for the endpoint it admitted (the card
// document that named it, or the card that admitted it, at <endpoint> +
// card suffix or listed in the host's ARD manifest, whichever stands
// higher), so the card check can score a card published on the endpoint's
// host rather than the audited origin.

import type { ApiDeclaration } from './api-catalog';
import {
  cardEndpoint,
  isTemplatedUrl,
  MCP_SERVER_CARD_TYPE,
  type McpDeclaration,
  otherRemotes,
  parseJsonObject,
  type RetainedDocument,
  retainedCard,
  strongestCard,
} from './discovery-documents';
import { type ApiFollowResult, NO_API_FOLLOW, settleApiDeclarations } from './follow-api';
import {
  type BudgetLayerError,
  budgetExceeded,
  type DomainBudget,
  type DomainRefusal,
  type Fetched,
  type ReadOptions,
  readDeclaredDocuments,
  sliceRequests,
  stopped,
} from './follow-requests';
import {
  declarationKey,
  declaresHost,
  type Settled,
  settledUpfront,
  type TrailEntry,
  trailEntry,
  unique,
} from './follow-trail';
import { phaseBudget, resolveUrl } from './handlers/shared';
import type { EvidenceItem } from './handlers/types';
import { admittingArtifact, type MetadataMatch, normalizeEndpointUrl } from './reciprocity';
import type { WebAuditDiscoveryConfig } from './registry';
import { DOCUMENT_MAX_BODY_BYTES, type GuardedFetchOptions, isEdgeErrorStatus, STATUS_ONLY_BODY_BYTES } from './ssrf';

export const FOLLOW_SLICE_MS = 6_000;
// A streamable-HTTP endpoint may hold a GET open as an event stream; the
// GET only looks for a redirect and a challenge, so a hang must not spend
// the slice reciprocity needs.
export const ENDPOINT_GET_TIMEOUT_MS = 3_000;
export const CARD_DOCUMENT_TIMEOUT_MS = 3_000;

export interface FollowInput {
  /** The audited origin, scheme + host + trailing slash. */
  base: string;
  /** The origins that make up the audited site, when the site is more than `base`. */
  siteOrigins?: readonly string[];
  enabled: boolean;
  /** A card already named an endpoint on the audited origin, which no declared host can displace. */
  entryEndpointDeclared: boolean;
  discovery: Pick<WebAuditDiscoveryConfig, 'ard' | 'ard_legacy' | 'card_suffix'>;
  budget: DomainBudget;
  timeoutMs: number;
  deadlineAt: number;
  now: () => number;
  fetchOptions?: Pick<GuardedFetchOptions, 'fetchImpl' | 'memo'>;
}

/** What the slice spent, for the audit's run record. */
export interface FollowStats {
  requests: number;
  /** Requests per domain budget key, which is the registrable domain in production. */
  domainRequests: Readonly<Record<string, number>>;
  /** Time the slice spent settling its batches of declarations. */
  elapsedMs: number;
  /** Reservations a budget layer error decided rather than the budget, per error. */
  budgetErrors: Readonly<Partial<Record<BudgetLayerError, number>>>;
  /**
   * Per domain budget key the budget refused, what refused it. Keyed by the
   * domain in the clear, so it stays off the run record.
   */
  budgetRefusals: Readonly<Record<string, DomainRefusal>>;
}

export interface FollowResult {
  /** The first declared endpoint reciprocity admitted, pinned to its final URL. */
  endpoint: string | null;
  /** The RFC 9728 metadata that admitted that endpoint, when metadata is what did. */
  endpointMetadata: MetadataMatch | null;
  /** The card the slice read for that endpoint: the card document that named it or the card that admitted it, whichever stands higher. */
  endpointCard: RetainedDocument | null;
  /** Per declaration key: its entry, then the entries of what a followed card document declared. */
  entries: ReadonlyMap<string, TrailEntry[]>;
  /** The API catalog's trail entries and the descriptions the slice read. */
  api: ApiFollowResult;
  evidence: EvidenceItem[];
  stats: FollowStats;
}

/** The follow slice, opened once per audit; its clock starts when it opens. */
export interface FollowSession {
  /**
   * Settles a batch of declarations in order, after every earlier batch. A
   * URL an earlier batch settled keeps its first entry.
   */
  settle(declarations: readonly McpDeclaration[]): Promise<void>;
  /** Settles the API catalog's declarations as one batch, after every earlier batch. */
  settleApi(declarations: readonly ApiDeclaration[]): Promise<void>;
  result(): FollowResult;
}

const CARD_DOCUMENT_READ: ReadOptions = {
  maxBodyBytes: DOCUMENT_MAX_BODY_BYTES,
  accept: MCP_SERVER_CARD_TYPE,
  timeoutCapMs: CARD_DOCUMENT_TIMEOUT_MS,
};

const BEYOND_ENDPOINT: Settled = { outcome: 'not-followed', reason: 'beyond-endpoint-of-record' };

type CardDocumentRead = { entry: TrailEntry; named: McpDeclaration[]; card?: RetainedDocument };

export function openFollow(input: FollowInput): FollowSession {
  const requests = sliceRequests({
    budget: input.budget,
    phase: phaseBudget(FOLLOW_SLICE_MS, input.timeoutMs, input),
    fetchOptions: input.fetchOptions,
  });
  const entries = new Map<string, TrailEntry[]>();
  const walked = new Set<string>();
  let endpoint: string | null = null;
  let endpointMetadata: MetadataMatch | null = null;
  let namingCard: RetainedDocument | null = null;
  let admittingCard: RetainedDocument | null = null;
  let api = NO_API_FOLLOW;
  let elapsedMs = 0;
  const timed = async (run: () => Promise<void>): Promise<void> => {
    const started = input.now();
    await run();
    elapsedMs += input.now() - started;
  };

  /** A card document's trail entry, and the endpoints it names, which settle later in declaration order. */
  const cardDocumentRead = (declaration: McpDeclaration, fetched: Fetched | Settled): CardDocumentRead => {
    if (!('response' in fetched)) return { entry: trailEntry(declaration, fetched), named: [] };
    const finalUrl = fetched.url === declaration.url ? undefined : fetched.url;
    if (fetched.response.status === null || isEdgeErrorStatus(fetched.response.status)) {
      return { entry: trailEntry(declaration, { final_url: finalUrl, outcome: 'unreachable' }), named: [] };
    }
    const card = fetched.response.status === 200 ? parseJsonObject(fetched.response) : null;
    const named = card === null ? null : cardEndpoint(card);
    if (card === null || named === null) {
      return { entry: trailEntry(declaration, { final_url: finalUrl, outcome: 'reciprocity-refused' }), named: [] };
    }
    const primary: McpDeclaration = isTemplatedUrl(named)
      ? { kind: 'mcp-endpoint', url: named, source: declaration.url, not_followed: 'templated-url' }
      : { kind: 'mcp-endpoint', url: resolveUrl(fetched.url, named), source: declaration.url };
    return {
      entry: trailEntry(declaration, { final_url: finalUrl, outcome: 'followed' }),
      named: [primary, ...otherRemotes(card, declaration.url, fetched.url)].filter((d) =>
        declaresHost(d, input.base, input.siteOrigins),
      ),
      card: retainedCard(fetched.url, fetched.response),
    };
  };

  const readCardDocuments = async (declarations: readonly McpDeclaration[]): Promise<CardDocumentRead[]> => {
    const upfront = (declaration: McpDeclaration) => settledUpfront(declaration, input);
    const fetched = await readDeclaredDocuments(requests, declarations, upfront, CARD_DOCUMENT_READ);
    return declarations.map((declaration, i) => cardDocumentRead(declaration, fetched[i]));
  };

  const settleEndpoint = async (declaration: McpDeclaration): Promise<Settled> => {
    await requests.enter(declaration.url);
    const fetched = await requests.fetchDeclared(declaration, {
      maxBodyBytes: STATUS_ONLY_BODY_BYTES,
      timeoutCapMs: ENDPOINT_GET_TIMEOUT_MS,
    });
    if (!('response' in fetched)) return fetched;
    const pinned = normalizeEndpointUrl(fetched.url);
    if (pinned === null) return { outcome: 'blocked' };
    const finalUrl = pinned === normalizeEndpointUrl(declaration.url) ? undefined : pinned;
    const admitted = await admittingArtifact(
      pinned,
      input.discovery,
      requests.source,
      fetched.response.headers['www-authenticate'],
    );
    if (admitted === null) return { final_url: finalUrl, outcome: 'reciprocity-refused' };
    endpoint = pinned;
    endpointMetadata = admitted.metadata;
    admittingCard = admitted.card === undefined ? null : retainedCard(admitted.card.url, admitted.card.response);
    return { final_url: finalUrl, outcome: 'followed', admitted_by: admitted.by };
  };

  /** How a declaration settles with no request: before the slice, or once an endpoint is admitted. */
  const settledWithoutRequest = (declaration: McpDeclaration): Settled | null =>
    settledUpfront(declaration, input) ?? (endpoint !== null ? BEYOND_ENDPOINT : null);

  /** Endpoints in declaration order, stopping at the first one admitted. */
  const settleEndpoints = async (declarations: readonly McpDeclaration[]): Promise<TrailEntry[]> => {
    const out: TrailEntry[] = [];
    for (const declaration of declarations) {
      const settled = settledWithoutRequest(declaration);
      out.push(trailEntry(declaration, settled ?? (await stopped(() => settleEndpoint(declaration), budgetExceeded))));
    }
    return out;
  };

  /** A card document declared after an endpoint the slice could admit, read at its place. */
  const readInPlace = async (declaration: McpDeclaration): Promise<CardDocumentRead> => {
    const settled = settledWithoutRequest(declaration);
    return settled !== null ? cardDocumentRead(declaration, settled) : (await readCardDocuments([declaration]))[0];
  };

  /** A URL declared twice settles once, at its first place. */
  const firstSeen = (declaration: McpDeclaration): boolean => {
    const key = declarationKey(declaration);
    if (walked.has(key)) return false;
    walked.add(key);
    return true;
  };

  const settleBatch = async (batch: readonly McpDeclaration[]): Promise<void> => {
    const declared = unique(
      batch.filter((declaration) => declaresHost(declaration, input.base, input.siteOrigins)),
    ).filter((declaration) => !walked.has(declarationKey(declaration)));
    const firstEndpoint = declared.findIndex(
      (declaration) => declaration.kind === 'mcp-endpoint' && settledUpfront(declaration, input) === null,
    );
    const ahead = declared
      .slice(0, firstEndpoint === -1 ? declared.length : firstEndpoint)
      .filter((declaration) => declaration.kind === 'card-document');
    const aheadReads = await readCardDocuments(ahead);
    const cardReads = new Map(ahead.map((declaration, i) => [declarationKey(declaration), aheadReads[i]]));
    for (const declaration of declared) {
      if (!firstSeen(declaration)) continue;
      const key = declarationKey(declaration);
      if (declaration.kind === 'mcp-endpoint') {
        entries.set(key, await settleEndpoints([declaration]));
        continue;
      }
      const read = cardReads.get(key) ?? (await readInPlace(declaration));
      const admittedBefore = endpoint !== null;
      entries.set(key, [read.entry, ...(await settleEndpoints(read.named.filter(firstSeen)))]);
      if (!admittedBefore && endpoint !== null && read.card !== undefined) namingCard = read.card;
    }
  };

  let settled = Promise.resolve();
  return {
    settle: (declarations) => {
      settled = settled.then(() => timed(() => settleBatch(declarations)));
      return settled;
    },
    settleApi: (declarations) => {
      // The audited site's own MCP endpoint displaces only other MCP endpoints, never an API host.
      const upfront = (declaration: ApiDeclaration) =>
        settledUpfront(declaration, { enabled: input.enabled, entryEndpointDeclared: false });
      const declared = unique(
        declarations.filter((declaration) => declaresHost(declaration, input.base, input.siteOrigins)),
      );
      settled = settled.then(() =>
        timed(async () => {
          api = await settleApiDeclarations(requests, declared, upfront);
        }),
      );
      return settled;
    },
    result: () => ({
      endpoint,
      endpointMetadata,
      endpointCard: strongestCard(
        [namingCard, admittingCard].filter((card): card is RetainedDocument => card !== null),
        (card) => parseJsonObject(card.response),
      ),
      entries,
      api,
      evidence: requests.evidence,
      stats: {
        requests: requests.count(),
        domainRequests: requests.countByDomain(),
        elapsedMs,
        budgetErrors: requests.budgetErrors(),
        budgetRefusals: requests.budgetRefusals(),
      },
    }),
  };
}
