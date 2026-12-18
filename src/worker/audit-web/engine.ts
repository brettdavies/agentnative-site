// Web-audit orchestrator. Runs the single canonical root fetch and MCP
// endpoint discovery, follows the hosts discovery's documents declare
// while discovery's POSTs are in flight, settles the endpoint of record,
// then evaluates in two waves: wave 1 probes the antecedent-source checks
// (the WAVE1_CHECK_IDS set); wave 2 runs the dependent checks with
// antecedents resolved from wave-1 results and the root fetch reused —
// no duplicate `/` fetch. Between the waves it settles whether the MCP
// endpoint requires sign-in (mcp-auth.ts), once wave 1's wire probes have
// answered. Each check finalizes to
// pass / noncompliant / broken / absent / n_a / skip / error; an
// applicable MAY that comes back absent is re-tagged n_a with na_reason
// 'optional-absent', an unmet antecedent yields the na_reason its
// resolver named or else 'antecedent-unmet', and a handler-stated
// na_reason (the CORS pair's 'posture-consistent', an endpoint's
// 'auth-required') passes through to the result row alongside the
// handler's `unprobed` marker and `advisory` note.
//
// The engine yields each result as it finalizes (KTD-6: streaming
// transport is the route's concern) and a terminal `complete` event
// carrying the scorecard built from the collected results.

import { NO_PLAINTEXT_REQUEST } from '../../shared/web-audit-result-line';
import {
  type AntecedentContext,
  type AntecedentResolution,
  antecedentUnmetEvidence,
  resolveAntecedent,
  siteTypeApplies,
  WAVE1_CHECK_IDS,
} from './antecedents';
import { isApiAnchor } from './api-catalog';
import { apiTargets } from './api-targets';
import type { ProbeResponse } from './assert';
import { readDiscoveryDocuments } from './discovery';
import { settleEndpointOfRecord } from './endpoint-of-record';
import type { FollowStats } from './follow';
import type { DomainBudget } from './follow-requests';
import { apiDescriptionBodies, runApiDescription } from './handlers/api-description';
import { runApiHygiene } from './handlers/api-hygiene';
import { ardManifestEvidence, runArdManifest } from './handlers/ard-manifest';
import { runAuthMd } from './handlers/auth-md';
import { runContentWithoutJs } from './handlers/content-without-js';
import { runCorsPreflight } from './handlers/cors-preflight';
import { runDnsDoh } from './handlers/dns-doh';
import { cutValue, firstFew } from './handlers/evidence-cap';
import { runHttp, runLegacyAliasRedirects, runRetainedDocument } from './handlers/http';
import { runLlmsTxtQuality } from './handlers/llms-txt-quality';
import { runMarkdownFrontmatter } from './handlers/markdown-frontmatter';
import {
  advertisedCapabilities,
  ENFORCEMENT_OPS,
  mcpModernLaneFrom,
  mcpRequestEra,
  mcpSessionIdFrom,
  notifyMcpInitialized,
  runMcp,
  signInRequiredOutcome,
} from './handlers/mcp';
import { runProtectedResource } from './handlers/protected-resource';
import { enumerateScopedDirs, runScopedLlms } from './handlers/scoped-llms';
import { runServerCard, serverCardEvidence } from './handlers/server-card';
import type { EvidenceItem, HandlerContext, McpAuthRequired, McpLaneEvidence, ProbeOutcome } from './handlers/types';
import { runWebMcp } from './handlers/webmcp';
import { directArtifactSource, settleMcpAuth, signInResolver } from './mcp-auth';
import type { WebAuditRegistry, WebCheck, WebSiteType } from './registry';
import { closeRequestMemo, createRequestMemo, type MemoStats, type RequestMemo } from './request-hop';
import { buildWebScorecard, type EngineResult, type ScorecardStatus, type WebScorecard } from './scorecard';
import { type PairReport, resolveSite } from './site-pair';
import { type AuditFetchOptions, type GuardedFetchOptions, isEdgeErrorStatus } from './ssrf';

export const DEFAULT_CONCURRENCY = 6;
export const DEFAULT_PER_CHECK_TIMEOUT_MS = 8_000;
export const DEFAULT_PER_AUDIT_DEADLINE_MS = 25_000;
// Per-probe timeout once the root fetch has already failed at the network
// level. A target that tarpits automated clients (accepts the connection,
// never answers) makes every probe wait out its full timeout; shrinking the
// slice keeps the whole audit inside the deadline with a genuine attempt
// per check instead of a half-run of skips.
export const DEGRADED_PER_CHECK_TIMEOUT_MS = 2_000;

export interface RunWebAuditInput {
  url: string;
  registry: WebAuditRegistry;
  siteType?: WebSiteType | null;
  publicListing?: boolean;
  specVersion?: string;
  concurrency?: number;
  perCheckTimeoutMs?: number;
  perAuditDeadlineMs?: number;
  fetchOptions?: Pick<GuardedFetchOptions, 'fetchImpl' | 'maxRedirects'>;
  /** Follow the hosts the site declares; absent means follow. */
  followDeclarations?: boolean;
  /**
   * The per-domain hourly budget the follow slice draws on. Required: an
   * audit that skipped the budget other audits share would reach their
   * declared domains uncapped. A runner that shares none with other audits
   * passes ALWAYS_ADMIT_BUDGET.
   */
  domainBudget: DomainBudget;
  /** Injectable clock for deterministic deadline tests. */
  now?: () => number;
}

export type AuditEvent =
  | { type: 'discovery'; endpoint: string | null; evidence: EvidenceItem[]; siteHosts?: readonly string[] | null }
  | { type: 'result'; result: EngineResult }
  // `follow` is what the follow slice spent, `memo` what the request memo
  // held, and `pair` how the www and bare roots compared: for the run
  // record, never stored. `pair` is absent for a host with no pair.
  | {
      type: 'complete';
      scorecard: WebScorecard;
      complete: boolean;
      follow: FollowStats;
      memo: MemoStats;
      pair?: PairReport;
    }
  // Terminal for a target the auditor cannot reach: nothing answered at
  // the network level (no HTTP status from the root fetch or any discovery
  // probe), or the root is http or redirects to http, which anc never
  // requests. Scoring such a run would publish a misleading 0% for a site
  // the audit measured nothing of (a block of datacenter egress, a dead
  // host, a tarpit, a plaintext root), so the run ends here and nothing is
  // cached. `sibling` is the origin of a www or bare sibling that answered.
  | { type: 'unreachable'; reason: string; sibling?: string; pair?: PairReport };

type Handler = (check: WebCheck, ctx: HandlerContext) => Promise<ProbeOutcome>;

const HANDLERS: Partial<Record<WebCheck['handler'], Handler>> = {
  http: runHttp,
  'cors-preflight': runCorsPreflight,
  mcp: runMcp,
  'dns-doh': runDnsDoh,
  'auth-md': runAuthMd,
  webmcp: runWebMcp,
  'scoped-llms': runScopedLlms,
  'markdown-frontmatter': runMarkdownFrontmatter,
  'content-without-js': runContentWithoutJs,
  'llms-txt-quality': runLlmsTxtQuality,
  'api-hygiene': runApiHygiene,
  'protected-resource': runProtectedResource,
  'server-card': runServerCard,
  'ard-manifest': runArdManifest,
};

const EVAL_RULE_HANDLERS: Partial<Record<NonNullable<WebCheck['eval']>, Handler>> = {
  'legacy-alias-redirects': runLegacyAliasRedirects,
  'retained-document': runRetainedDocument,
  'api-description': runApiDescription,
};

/**
 * A check's handler. An eval rule replaces the handler's own probing, except
 * that a retained-document check with a handler other than `http` scores the
 * document with that handler; `http` asserts `expect` against it.
 */
function handlerFor(check: WebCheck): Handler | undefined {
  if (check.eval === 'retained-document' && check.handler !== 'http') return HANDLERS[check.handler];
  return (check.eval !== undefined ? EVAL_RULE_HANDLERS[check.eval] : undefined) ?? HANDLERS[check.handler];
}

function retainedBody(sources: ReadonlyMap<string, ProbeOutcome>, checkId: string): string {
  for (const item of sources.get(checkId)?.evidence ?? []) {
    if (typeof item.body === 'string') return item.body;
  }
  return '';
}

function probeStatusToScorecard(status: ProbeOutcome['status']): ScorecardStatus {
  return status === 'na' ? 'n_a' : status;
}

/**
 * The links row names the link whose own verdict decided it: the first link
 * probed may have resolved while a later one missed.
 */
function linkEvidence(outcome: ProbeOutcome): string | null {
  const link = outcome.evidence.find((e) => e.link_verdict === outcome.status);
  if (link === undefined) return null;
  if (link.error) return `${link.url}: ${link.error}`;
  const why = (link.why as string[] | undefined)?.join('; ');
  if (typeof link.status !== 'number') return `${link.url}: ${why ?? link.blocked}`;
  return why === undefined ? `${link.url} -> ${link.status}` : `${link.url} -> ${link.status} (${why})`;
}

/** Compact human-readable evidence line derived from a handler's evidence. */
function summarizeEvidence(check: WebCheck, outcome: ProbeOutcome): string {
  const first = outcome.evidence[0] ?? {};
  if (outcome.status === 'na') return String((first.why as string[] | undefined)?.join('; ') ?? 'not applicable');

  if (check.handler === 'protected-resource') return ((first.why as string[] | undefined) ?? []).join('; ');

  if (check.handler === 'server-card') return serverCardEvidence(outcome);

  if (check.handler === 'ard-manifest') return ardManifestEvidence(outcome);

  if (check.handler === 'mcp') {
    if (first.error) return `${first.url}: ${first.error}`;
    const op = check.with ? (check.with as { op?: string }).op : undefined;
    // An era verdict and a conformance defect each state their reason in
    // `why`; the response fields describe the refusal, not the surface
    // the row is scoring. A bare `error code -32022` would read as the
    // wrong code on a row whose code was right and whose payload was not.
    // An enforcement row's reason is its whole finding, whatever its status.
    if (
      (outcome.status === 'absent' ||
        outcome.status === 'noncompliant' ||
        ENFORCEMENT_OPS.some((enforcementOp) => enforcementOp === op)) &&
      Array.isArray(first.why)
    ) {
      return (first.why as string[]).join('; ');
    }
    // An errored handshake never answered, so it has no serverInfo to name.
    if (op === 'initialize' && outcome.status !== 'error') {
      const si = first.serverInfo as { name?: string } | null;
      return si?.name
        ? `serverInfo ${cutValue(si.name)}, protocol ${cutValue(first.protocolVersion)}`
        : 'no serverInfo in initialize result';
    }
    if (op === 'server-discover' && 'supported_versions' in first) {
      const versions = first.supported_versions as unknown[] | null;
      const si = first.serverInfo as { name?: string } | null;
      if (!Array.isArray(versions)) return 'no supportedVersions in the server/discover result';
      const supported = firstFew(versions.map(cutValue)).join(', ');
      return `supports ${supported}, serverInfo ${cutValue(si?.name ?? 'missing')}`;
    }
    if ('tools' in first) {
      const tools = first.tools as unknown[] | null;
      return Array.isArray(tools)
        ? `${tools.length} tools, ${first.with_input_schema} with input schema`
        : 'no tools array';
    }
    if ('error_code' in first) return `error code ${first.error_code}`;
  }

  if (check.handler === 'cors-preflight') {
    const side = (label: string, row: EvidenceItem | undefined): string =>
      row ? `${label} ${row.error ?? row.status ?? 'error'} allow-origin ${row.allow_origin ?? 'absent'}` : label;
    return `${side(
      'preflight',
      outcome.evidence.find((e) => e.probe === 'preflight'),
    )}; ${side(
      'post',
      outcome.evidence.find((e) => e.probe === 'post'),
    )}`;
  }

  if (check.handler === 'dns-doh') {
    const hit = outcome.evidence.find((e) => typeof e.answers === 'number' && (e.answers as number) > 0);
    if (hit) return `${hit.name}: ${hit.answers} record(s) via ${hit.resolver}`;
    return 'no DNS-AID records';
  }

  if (check.handler === 'webmcp') {
    // Which marker matched is the whole finding: without it a pass reads as
    // a bare 200 and a bad match cannot be told from a real one.
    const hit = outcome.evidence.find((e) => typeof e.marker === 'string');
    if (hit) return `${hit.url} -> ${hit.status} (${hit.marker})`;
  }

  if (check.handler === 'llms-txt-quality') {
    const line = linkEvidence(outcome);
    if (line !== null) return line;
    // An item with no response status reports on the retained llms.txt body,
    // not on a fetch. Every reason prints: a format miss reports three
    // findings and the row turns on any of them.
    const why = (first.why as string[] | undefined)?.join('; ');
    if (outcome.status !== 'error' && first.status === undefined && why) {
      return first.url === undefined ? why : `${first.url}: ${why}`;
    }
  }

  // Every alias is probed, so most evidence items are unpublished paths the
  // row does not turn on. Name the one that decided the verdict, or the
  // generic line would report a 404 on a path the site never served.
  if (check.eval === 'legacy-alias-redirects') {
    const wanted = outcome.status === 'pass' ? 'pass' : 'broken';
    const decisive = outcome.evidence.find((e) => e.alias_verdict === wanted) ?? first;
    const note = (decisive.why as string[] | undefined)?.[0];
    return `${decisive.url ?? check.id} -> ${decisive.status ?? 'error'}${note ? ` (${note})` : ''}`;
  }

  // http. A row over several targets names the target that decided it.
  const decisive = outcome.evidence.find((e) => e.target_status === outcome.status);
  const evidenceItem = decisive ?? (outcome.status === 'pass' ? (outcome.evidence.find((e) => e.ok) ?? first) : first);
  if (evidenceItem.error) return `${evidenceItem.url}: ${evidenceItem.error}`;
  const why = (evidenceItem.why as string[] | undefined)?.[
    ((evidenceItem.why as string[] | undefined)?.length ?? 1) - 1
  ];
  if (typeof evidenceItem.blocked === 'string')
    return `${evidenceItem.url ?? check.id}: ${why ?? evidenceItem.blocked}`;
  const isMiss = outcome.status === 'broken' || outcome.status === 'absent' || outcome.status === 'error';
  return `${evidenceItem.url ?? check.id} -> ${evidenceItem.status ?? 'error'}${isMiss && why ? ` (${why})` : ''}`;
}

function baseFields(check: WebCheck): Omit<EngineResult, 'status' | 'evidence' | 'raw_evidence'> {
  return {
    id: check.id,
    title: check.title,
    principle: check.principle,
    keyword: check.keyword,
    tier: check.tier,
    category: check.category,
    weight: check.weight,
  };
}

function toResult(check: WebCheck, outcome: ProbeOutcome): EngineResult {
  return {
    ...baseFields(check),
    status: probeStatusToScorecard(outcome.status),
    ...(outcome.na_reason !== undefined ? { na_reason: outcome.na_reason } : {}),
    ...(outcome.unprobed === true ? { unprobed: true as const } : {}),
    ...(outcome.advisory !== undefined ? { advisory: outcome.advisory } : {}),
    evidence: summarizeEvidence(check, outcome),
    raw_evidence: outcome.evidence,
  };
}

function naResult(
  check: WebCheck,
  na: { reason: NonNullable<EngineResult['na_reason']>; evidence: string; host?: string },
): EngineResult {
  return {
    ...baseFields(check),
    status: 'n_a',
    na_reason: na.reason,
    evidence: na.evidence,
    raw_evidence: [{ why: [na.evidence], ...(na.host !== undefined ? { host: na.host } : {}) }],
  };
}

function errorResult(check: WebCheck, message: string): EngineResult {
  return { ...baseFields(check), status: 'error', evidence: message, raw_evidence: [{ error: message }] };
}

function skipResult(check: WebCheck): EngineResult {
  return {
    ...baseFields(check),
    status: 'skip',
    evidence: 'skipped: per-audit deadline exceeded',
    raw_evidence: [{ why: ['per-audit deadline exceeded'] }],
  };
}

function answeredByTarget(status: unknown): boolean {
  return typeof status === 'number' && !isEdgeErrorStatus(status);
}

/** The row a check settles to from its antecedent, or null when the check must be probed. */
export function antecedentGate(check: WebCheck, resolution: AntecedentResolution): EngineResult | null {
  if (resolution === 'apply') return null;
  if (resolution === 'error') return errorResult(check, 'antecedent unresolvable: root fetch failed');
  if (resolution === 'n_a') {
    return naResult(check, { reason: 'antecedent-unmet', evidence: antecedentUnmetEvidence(check.antecedent) });
  }
  const evidence = resolution.evidence ?? antecedentUnmetEvidence(check.antecedent);
  return naResult(check, { reason: resolution.reason, evidence, host: resolution.host });
}

/** An applicable MAY that is simply absent is optional, not a miss (R3). */
function finalizeOptional(check: WebCheck, result: EngineResult): EngineResult {
  if (check.keyword === 'may' && result.status === 'absent') {
    return { ...result, status: 'n_a', na_reason: 'optional-absent' };
  }
  return result;
}

/** Run tasks with a concurrency cap, yielding each result as it resolves. */
async function* mapConcurrentUnordered<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): AsyncGenerator<R> {
  let index = 0;
  const pending = new Map<number, Promise<{ key: number; value: R }>>();
  const schedule = (): boolean => {
    if (index >= items.length) return false;
    const key = index;
    const item = items[index];
    index += 1;
    pending.set(
      key,
      fn(item).then((value) => ({ key, value })),
    );
    return true;
  };
  for (let i = 0; i < concurrency; i++) if (!schedule()) break;
  while (pending.size > 0) {
    const { key, value } = await Promise.race(pending.values());
    pending.delete(key);
    yield value;
    schedule();
  }
}

/**
 * Audit one site. The audit's request memo closes as `complete` is yielded,
 * so the consumer's work on the scorecard runs without it, and whenever the
 * generator ends otherwise: at an early return, on a thrown error, or when
 * the consumer stops iterating. No request or body read the audit started
 * outlives it.
 */
export async function* runWebAudit(input: RunWebAuditInput): AsyncGenerator<AuditEvent> {
  const memo = createRequestMemo();
  try {
    yield* auditWith(input, memo);
  } finally {
    closeRequestMemo(memo);
  }
}

async function* auditWith(input: RunWebAuditInput, memo: RequestMemo): AsyncGenerator<AuditEvent> {
  const now = input.now ?? Date.now;
  const concurrency = input.concurrency ?? DEFAULT_CONCURRENCY;
  const configuredTimeoutMs = input.perCheckTimeoutMs ?? DEFAULT_PER_CHECK_TIMEOUT_MS;
  const perAuditDeadlineMs = input.perAuditDeadlineMs ?? DEFAULT_PER_AUDIT_DEADLINE_MS;
  const deadline = now() + perAuditDeadlineMs;
  // A row that needs an answer another row already received reads it from
  // the memo instead of asking the target again.
  const memoOptions: AuditFetchOptions = { ...input.fetchOptions, memo };

  // The single canonical root fetch every root-HTML check and several
  // antecedents read. null = failed at the network level. It runs before
  // discovery because it doubles as the reachability probe: a network-dead
  // root drops every later probe to the degraded timeout so a tarpitting
  // target cannot spend the whole deadline on a handful of fetches. The
  // pair resolution rides on it: the audited host's first hop and its
  // sibling's root decide which origin the checks probe.
  const site = await resolveSite({
    url: input.url,
    fetchOptions: memoOptions,
    timeoutMs: configuredTimeoutMs,
    siblingWaitMs: DEGRADED_PER_CHECK_TIMEOUT_MS,
  });
  const { base, pair } = site;
  const siteOrigins = site.siteHosts?.map((siteHost) => `https://${siteHost}`);
  const fetchOptions: AuditFetchOptions = siteOrigins === undefined ? memoOptions : { ...memoOptions, siteOrigins };
  const rootResp = site.root;
  if (rootResp.refused === 'insecure-scheme') {
    const how = rootResp.status === null ? 'is not https' : 'redirects to http';
    yield { type: 'unreachable', reason: `${site.requestedBase} ${how}, and ${NO_PLAINTEXT_REQUEST}.` };
    return;
  }
  const siteUrl = new URL(`https://${site.name}/`);
  const host = siteUrl.hostname;
  const domain = siteUrl.host;
  const root: ProbeResponse | null = rootResp.status === null ? null : rootResp;
  const perCheckTimeoutMs =
    root === null ? Math.min(configuredTimeoutMs, DEGRADED_PER_CHECK_TIMEOUT_MS) : configuredTimeoutMs;

  const discoveryConfig = input.registry.mcp_discovery;
  const phaseOptions = { timeoutMs: perCheckTimeoutMs, deadlineAt: deadline, now, fetchOptions };
  const documents = await readDiscoveryDocuments(base, discoveryConfig, phaseOptions);
  const rootFromTarget = root !== null && !isEdgeErrorStatus(root.status);
  const following = input.followDeclarations !== false;
  const {
    discovery,
    declared,
    follow: followStats,
  } = await settleEndpointOfRecord(documents, {
    base,
    siteOrigins,
    siteAnswered: rootFromTarget || documents.statuses.some(answeredByTarget),
    // Every API row applies only to an `api` site type or an unset one.
    apiRowsApply: input.siteType === null || input.siteType === undefined || input.siteType === 'api',
    enabled: following,
    discovery: discoveryConfig,
    budget: input.domainBudget,
    ...phaseOptions,
  });
  yield { type: 'discovery', endpoint: declared.endpoint, evidence: discovery.evidence, siteHosts: site.siteHosts };
  const api = apiTargets(base, discovery.apiAnchors, declared.api, siteOrigins);

  // Nothing from the target itself answered: it is unreachable from the
  // auditor's vantage point. Any real response, even a 401 or 404, is
  // auditable evidence and keeps the run going. Silence is not, and neither
  // is a status the edge synthesised in the target's place: a host that
  // does not resolve or never answers comes back from the Worker's fetch as
  // a 530 or 52x page, which says nothing about the site. A declared host's
  // answer is not the site's, so only discovery's evidence counts.
  const anyTargetResponse = discovery.evidence.some((e) => answeredByTarget(e.status));
  if (!rootFromTarget && discovery.endpoint === null && !anyTargetResponse) {
    const onlyEdgeErrors =
      root !== null || discovery.evidence.some((e) => typeof e.status === 'number' && isEdgeErrorStatus(e.status));
    const siblingHint = site.sibling === null ? '' : ` ${new URL(site.sibling).host} answered.`;
    yield {
      type: 'unreachable',
      reason:
        (onlyEdgeErrors
          ? `${base} did not answer any probe (every response was a Cloudflare edge error, ` +
            `which means the host did not resolve or never replied). ` +
            'The site may be down, its DNS may be misconfigured, or it may block requests from datacenter IP ranges ' +
            'such as the auditor’s.'
          : `${base} did not answer any probe (no HTTP response from the root fetch or MCP discovery). ` +
            'The site may be down, or it may block requests from datacenter IP ranges such as the auditor’s.') +
        siblingHint,
      ...(site.sibling !== null ? { sibling: site.sibling } : {}),
      ...(pair !== null ? { pair } : {}),
    };
    return;
  }

  let incomplete = false;
  const results: EngineResult[] = [];
  const scopedDirs: string[] = [];
  const retainedBodies = new Map<string, string>();
  let mcpSessionId: string | null = null;
  let mcpLanes: McpLaneEvidence = { modern: 'unknown', legacyAdvertised: [], modernAdvertised: [] };
  let mcpAuth: McpAuthRequired | null = null;
  let mcpSignIn: HandlerContext['mcpSignIn'];
  const requestTimeoutMs = (): number => Math.min(perCheckTimeoutMs, Math.max(1, deadline - now()));
  let descriptionBodies: ReadonlyMap<string, string> = new Map();
  const apiHostProbes = new Map<string, Promise<ProbeResponse>>();

  const handlerCtx = (): HandlerContext => ({
    base,
    host,
    mcpEndpoint: declared.endpoint,
    mcpEndpointFollowed: declared.followed,
    protocolVersion: input.registry.mcp_discovery.protocol_version,
    defaultTimeoutMs: requestTimeoutMs(),
    root: root ?? undefined,
    scopedDirs,
    retainedBodies,
    retainedDocuments: discovery.documents,
    apiTargets: api,
    apiDescriptionBodies: descriptionBodies,
    apiHostProbes,
    fetchOptions,
    mcpSessionId,
    mcpLanes,
    mcpAuth,
    mcpSignIn,
  });

  const probeOne = async (
    check: WebCheck,
  ): Promise<{ check: WebCheck; outcome: ProbeOutcome | null; result: EngineResult }> => {
    if (deadline - now() <= 0) {
      incomplete = true;
      return { check, outcome: null, result: skipResult(check) };
    }
    try {
      const handler = handlerFor(check);
      if (!handler) throw new Error(`no handler registered for "${check.handler}"`);
      const outcome = await handler(check, handlerCtx());
      if (outcome.incomplete || deadline - now() <= 0) incomplete = true;
      return { check, outcome, result: toResult(check, outcome) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { check, outcome: null, result: errorResult(check, `handler error: ${message}`) };
    }
  };

  // Wave 1: probe the antecedent-source checks unconditionally.
  const wave1Checks = input.registry.checks.filter((c) => WAVE1_CHECK_IDS.has(c.id));
  const wave2Checks = input.registry.checks.filter((c) => !WAVE1_CHECK_IDS.has(c.id));
  const sources = new Map<string, ProbeOutcome>();
  const wave1Results = new Map<string, EngineResult>();
  for await (const { check, outcome, result } of mapConcurrentUnordered(wave1Checks, concurrency, probeOne)) {
    if (outcome) sources.set(check.id, outcome);
    wave1Results.set(check.id, result);
  }

  // Whether the endpoint requires sign-in is settled once wave 1's wire
  // probes have answered, from their 401 or, when they drew none and were
  // served nothing, from the 401 that found the endpoint; their own rows are
  // then read again the way every later MCP row is. When that settles
  // nothing, a later row's 401 is read against the same metadata.
  const signIn = signInResolver({
    endpoint: declared.endpoint,
    known: declared.metadata,
    source: directArtifactSource(() => (deadline - now() > 0 ? requestTimeoutMs() : null), fetchOptions),
  });
  mcpAuth = await settleMcpAuth({ observed: declared.challenge, sources, signIn });
  if (mcpAuth === null) mcpSignIn = async (answer) => (await signIn(answer)) !== null;
  for (const check of mcpAuth === null ? [] : wave1Checks) {
    const outcome = sources.get(check.id);
    const reread = check.handler === 'mcp' && outcome !== undefined ? signInRequiredOutcome(outcome) : null;
    if (reread !== null) {
      sources.set(check.id, reread);
      wave1Results.set(check.id, toResult(check, reread));
    }
  }

  const actx: AntecedentContext = {
    siteType: input.siteType,
    mcpEndpoint: declared.endpoint,
    discoveryEvidence: discovery.evidence,
    root,
    sources,
    follow: { unmet: declared.unmet },
    mcpAuth,
    apiAnchors: discovery.apiAnchors.filter(isApiAnchor),
  };

  // Section directories for the scoped-llms probes: the root llms.txt
  // link index unioned with sitemap paths, both retained in wave 1.
  scopedDirs.push(
    ...enumerateScopedDirs(retainedBody(sources, 'llms-txt'), retainedBody(sources, 'sitemap'), base, siteOrigins),
  );
  const llmsTxtBody = retainedBody(sources, 'llms-txt');
  if (llmsTxtBody.length > 0) retainedBodies.set('llms-txt', llmsTxtBody);
  const openapiBody = retainedBody(sources, 'openapi');
  if (openapiBody.length > 0) retainedBodies.set('openapi', openapiBody);
  descriptionBodies = apiDescriptionBodies(sources.get('openapi')?.evidence ?? []);
  mcpSessionId = mcpSessionIdFrom(sources.get('mcp-initialize'));
  mcpLanes = {
    modern: mcpModernLaneFrom(sources.get('mcp-server-discover')),
    legacyAdvertised: advertisedCapabilities(sources.get('mcp-initialize')?.evidence ?? []),
    modernAdvertised: advertisedCapabilities(sources.get('mcp-server-discover')?.evidence ?? []),
  };
  if (mcpSessionId && declared.endpoint) {
    await notifyMcpInitialized(declared.endpoint, mcpSessionId, {
      timeoutMs: requestTimeoutMs(),
      fetchOptions,
      followed: declared.followed,
    });
    if (deadline - now() <= 0) incomplete = true;
  }

  // Gate: declared-type filter first, then the antecedent token. Returns
  // the n_a/error result when the check must not be scored.
  const gate = (check: WebCheck): EngineResult | null => {
    if (!siteTypeApplies(check.site_types, actx)) {
      return naResult(check, { reason: 'antecedent-unmet', evidence: 'not applicable to the declared site type' });
    }
    return antecedentGate(check, resolveAntecedent(check.antecedent, { ...actx, mcpLane: mcpRequestEra(check) }));
  };

  // Finalize + yield wave-1 results through the same gate.
  for (const check of wave1Checks) {
    const gated = gate(check);
    const result = finalizeOptional(
      check,
      gated ?? wave1Results.get(check.id) ?? errorResult(check, 'missing wave-1 result'),
    );
    results.push(result);
    yield { type: 'result', result };
  }

  // Wave 2: gated checks resolve immediately; applicable ones probe with
  // the root fetch and wave-1 signals reused.
  const applicable: WebCheck[] = [];
  for (const check of wave2Checks) {
    const gated = gate(check);
    if (gated) {
      const result = finalizeOptional(check, gated);
      results.push(result);
      yield { type: 'result', result };
    } else {
      applicable.push(check);
    }
  }

  for await (const { check, result } of mapConcurrentUnordered(applicable, concurrency, probeOne)) {
    const finalized = finalizeOptional(check, result);
    results.push(finalized);
    yield { type: 'result', result: finalized };
  }

  const scorecard = buildWebScorecard(results, {
    targetUrl: base,
    domain,
    mcpEndpoint: declared.endpoint,
    discoveryEvidence: discovery.evidence,
    specVersion: input.specVersion ?? '',
    siteType: input.siteType ?? null,
    publicListing: input.publicListing,
    followDeclarations: following,
    declaredHosts: declared.trail,
    declaredHostsOmitted: declared.omitted,
    siteHosts: site.siteHosts ?? undefined,
    registry: input.registry,
  });
  // The stats describe the audit as it finished, including the body reads
  // close is about to stop.
  const memoStats = { ...memo.stats };
  closeRequestMemo(memo);
  yield {
    type: 'complete',
    scorecard,
    complete: !incomplete,
    follow: followStats,
    memo: memoStats,
    ...(pair !== null ? { pair } : {}),
  };
}
