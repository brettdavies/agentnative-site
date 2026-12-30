// agentnative-site Worker — routes every request to Cloudflare's Static
// Assets fetcher, with one branch: if the request wants markdown (by URL
// suffix or Accept header) and we're serving an HTML path, rewrite the
// asset lookup to the `.md` twin before fetching.
//
// Contract (docs/DESIGN.md §3.4):
//   - Assets served via env.ASSETS (Workers Static Assets product). Not KV,
//     not R2, not kv-asset-handler.
//   - CN branch: path ends with `.md` OR `Accepts(req).type(['text/html',
//     'text/markdown']) === 'text/markdown'` → serve the markdown twin.
//   - Response headers applied in src/worker/headers.ts (Link rel=alternate,
//     X-Llms-Txt, Cache-Control, staging X-Robots-Tag guard).

import { WorkerEntrypoint } from 'cloudflare:workers';
import { isLegacyRequest } from '@modelcontextprotocol/server';
import {
  API_WEB_AUDIT_VERSION_PATH,
  isAuditPath,
  isCliLaneRoute,
  isLeaderboardPath,
  isScorePath as isResultPath,
  isScoringPath,
  retiredRedirectFor,
  SCORECARDS_PATH,
} from '../shared/audit-routes';
import {
  ARD_LEGACY_PATH,
  ARD_MANIFEST_PATH,
  ARD_MANIFEST_TYPE,
  MCP_SERVER_CARD_PATH,
  MCP_SERVER_CARD_SEED_PATH,
  MCP_SERVER_CARD_TYPE,
  mcpServerMetadata,
  SEP_1649_CARD_SEED_PATH,
} from '../shared/mcp-discovery';
import { MUSE_CHALLENGE_PATH } from '../shared/muse-challenge';
import { SITE_OG_IMAGE_PATH, SITE_OG_IMAGE_VERSIONED_RE } from '../shared/og-card';
import type { OgRenderedMessage } from '../shared/og-render';
import { OPENAI_APPS_CHALLENGE_PATH } from '../shared/openai-apps-challenge';
import { raiseHtmlDate } from '../shared/page-date';
import { isScoreOgClipPath, isScoreOgPath } from '../shared/score-og';
import { raiseFrontmatterDate } from '../shared/twin-frontmatter';
import { classifyGatewayRequest, detectMcpFormat, detectPreference, isGetOrHead } from './accept';
import { serveAgentTraffic } from './agent-traffic';
import { isAgentTrafficPath } from './agent-traffic-route';
import { type AuditApiEnv, handleAuditApi, isAuditApiPath } from './audit/api';
import type { AuditJob } from './audit/job';
import { badgeAliasRedirect, handleResultRoute, type ResultEnv } from './audit/result';
import { handleScoringPage, type ScoringPageEnv } from './audit/scoring-page';
import { newestScoredDay, resolveBoardEntries, type WebBoardEnv } from './audit-web/board';
import { getAggregate, type WebAggregateEntry, type WebCacheEnv } from './audit-web/cache';
import { flushHitMinPurge, invokeCachedPurge, runWithHitMinPurge } from './audit-web/hit-min-purge';
import { agentTrafficTag, homeTag } from './audit-web/hit-min-tags';
import {
  buildBoardMarkdownRows,
  buildBoardRows,
  buildBoardViewNav,
  buildFrontpageBoardEmptyState,
  buildFrontpageBoardMarkdown,
  buildFrontpageBoardMarkdownEmptyState,
  buildFrontpageBoardRows,
  type WebBoardView,
} from './audit-web/leaderboard-render';
import {
  handleWebBackfill,
  handleWebRescore,
  startWebRescore,
  type WebBackfillTriggerEnv,
  type WebRescoreTriggerEnv,
} from './audit-web/rescore-trigger';
import type { WebRescoreWorkflowBinding } from './audit-web/rescore-workflow';
import { handleWebAuditVersion } from './audit-web/version-signal';
import { canonicalHostRedirect } from './canonical-host';
import { ClientKeyConfigError, hmacClientIp } from './client-key';
import { DISCOVERY_CORS_HEADERS } from './discovery-cors';
import { applyHeaders, isRepresentationPinned, withTransportSecurity } from './headers';
import { browserPreflightResponse, listedBrowserOrigin, withBrowserCors } from './mcp/browser-origins';
import { getWarmCatalog, loadCatalog } from './mcp/catalog';
import { coerceMcpJsonResponse, stripCorsHeaders } from './mcp/coerce-json-response';
import { MCP_DESCRIPTOR_ALIAS_PATHS, MCP_DESCRIPTOR_CANONICAL_PATH } from './mcp/descriptor-paths';
import { runWithMcpEnv } from './mcp/env-context';
import { buildMcpRateLimitKey, headerMcpMethod, headerMcpName } from './mcp/rate-limit';
import { runWithMcpCaller, runWithMcpRequest } from './mcp/request-context';
import { getMcpHandler, type McpEnv, resolveLegacyMode, SPEC_REVISION } from './mcp/server';
import {
  extractClientNameFromBody,
  extractProtocolVersion,
  extractTransportErrorCode,
  logMcpRequest,
  type McpEra,
  type McpRequestLogInput,
  type McpRequestOutcome,
  servedResponseFormat,
} from './mcp/telemetry';
import { withByteRange } from './media-range';
import { notFoundHtml, notFoundMarkdown } from './not-found';
import { handleScoreOgClip } from './og/clip-route';
import { handleCuratedPass, runCuratedPass } from './og/curated-pass';
import type { OgVideoEnv } from './og/render-request';
import { handleOgRendered } from './og/rendered-consumer';
import { handleScoreOg } from './og/route';
import { retiredFixRedirect } from './retired-fix-redirect';
import { SITEMAP_GUESS_PATHS, SITEMAP_PATH, serveSitemap } from './sitemap';
import { SPEC_VERSION } from './spec-version.gen';
import { countAgentRequest, countServedResource } from './telemetry/agent-resource';
import { classifyClient } from './telemetry/client-class';
import { LAKE_FRESHNESS_CRON, type LakeFreshnessEnv, runLakeFreshnessCheck } from './telemetry/lake-freshness';
import { emitLog } from './telemetry/log';
import { recordPageRequest } from './telemetry/page-request';
import { runWithRequestContext } from './telemetry/request-context';
import { countScorecardView, type ViewTally } from './telemetry/view-tally';
import { runViewsDigest, type ViewsDigestEnv } from './telemetry/views-digest';
import { permanentSlashRedirect } from './trailing-slash-redirect';
import { answerConditional, withBodyTag, withoutConditional } from './validators';

// The CF Sandbox/Containers SDK looks up `ctx.exports.ContainerProxy` at
// outbound-handler dispatch time and throws "ctx.exports.ContainerProxy
// is undefined, export ContainerProxy from the containers package in
// your worker entrypoint" if it's missing. Surfaces only at runtime on
// the first DO fetch; wrangler dry-run, deploy, and the bun-test
// `cloudflare:workers` shim all pass. Same class of failure as PR #94
// (Sandbox `fetch()` missing) — documented in
// docs/solutions/integration-issues/cloudflare-workers-do-mock-must-mirror-binding-shape-2026-05-15.md.
export { ContainerProxy } from '@cloudflare/sandbox';
// Audit job DO class, exported for `class_name: "AuditJob"`.
export { AuditJob } from './audit/job';

// Web-rescore Workflow class. Re-exported so wrangler's binding resolver
// can find `class_name: "WebRescoreWorkflow"` from wrangler.jsonc's
// workflows section.
export { WebRescoreWorkflow } from './audit-web/rescore-workflow';
// Live-scoring DO class. Re-exported so wrangler's binding resolver can
// find `class_name: "Sandbox"` from wrangler.jsonc's containers +
// durable_objects sections.
export { Sandbox } from './score/do';
// View-tally DO class, exported for `class_name: "ViewTally"`.
export { ViewTally } from './telemetry/view-tally';

/**
 * Serve one request with the request-scoped log context entered here.
 * `Cached.fetch` is an RPC hop that resets async context, so the store
 * has to be entered on this side of that hop. The uncached `/mcp` bypass
 * calls the same function so a protocol response is logged the same way
 * without entering the cached entrypoint.
 */
function serveSite(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  return runWithRequestContext({}, () =>
    runWithHitMinPurge(ctx, async () => {
      const response = await withBodyTag(request, await handleSiteRequest(request, env, ctx));
      await flushHitMinPurge();
      // HEAD is GET without the content (RFC 9110 §9.3.2), whichever route answered.
      return request.method === 'HEAD' ? new Response(null, response) : response;
    }),
  );
}

/** The streamable-HTTP endpoint and its trailing-slash alias. `/mcp/server-card` and `/mcp-docs` are other paths. */
function isMcpProtocolPath(pathname: string): boolean {
  return pathname === '/mcp' || pathname === MCP_SLASH_ALIAS;
}

const MCP_SLASH_ALIAS = '/mcp/';

// Cached inner fetch entrypoint (KTD1). wrangler.jsonc `exports.Cached` is
// the skip-Worker HIT target; default `fetch` is the uncached gateway.
export class Cached extends WorkerEntrypoint<Env> {
  async fetch(request: Request): Promise<Response> {
    return serveSite(request, this.env, this.ctx);
  }

  /** Purge HIT-min objects by Cache-Tag. Scoped to this cached entrypoint. */
  async purgeHitMinTags(tags: string[]): Promise<{ success: boolean; errors: { message: string }[] }> {
    const cache = this.ctx.cache;
    if (!cache || typeof cache.purge !== 'function') {
      emitLog({ scope: 'hit-min-purge' }, { error: 'cache_purge_unavailable', tags });
      return { success: false, errors: [{ message: 'cache_purge_unavailable' }] };
    }
    const unique = [...new Set(tags.filter((t) => t.length > 0))];
    const result = await cache.purge({ tags: unique });
    if (!result.success) {
      emitLog({ scope: 'hit-min-purge' }, { tags: unique, errors: result.errors });
    }
    return result;
  }
}

// At runtime wrangler injects every binding declared in wrangler.jsonc
// (ASSETS plus the SCORE_* set used by /api/score). The Env interface is
// kept narrow so tests that exercise only the asset-first path can stub
// a minimal env. The /api/score branch casts to ScoreEnv at dispatch
// time, which is sound because wrangler always populates the full set.
export interface Env {
  ASSETS: Fetcher;
  SCORE?: DurableObjectNamespace;
  // The audit job for each running audit; the transact endpoint and the MCP
  // transact tools attach late readers to it.
  AUDIT_JOB?: DurableObjectNamespace<AuditJob>;
  SCORE_KV?: KVNamespace;
  SCORE_CACHE?: R2Bucket;
  SCORE_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  SCORE_LIMITER_IP?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  // TURNSTILE_SECRET is a secret (wrangler secret put). TURNSTILE_SITEKEY
  // is a public var the Worker substitutes into <meta name="turnstile-sitekey">
  // on the two entry pages. Absent on production means those forms refuse to
  // render Turnstile (fail-loud pre-promotion). The progress page and a
  // result page's Re-audit control bake the same var into their own markup.
  TURNSTILE_SECRET?: string;
  TURNSTILE_SITEKEY?: string;
  SESSION_HMAC_SECRET?: string;
  // Secret under which a client address is HMACed before it keys a rate limit
  // or an hourly window (client-key.ts). Unset, those paths refuse.
  CLIENT_IP_HMAC_SECRET?: string;
  // MCP endpoint bindings (added in U4 of docs/plans/2026-06-05-001-
  // feat-mcp-endpoint-plan.md). MCP_LIMITER gates every POST /mcp;
  // MCP_AUDIT_LIMITER gates only score_cli cache-miss audits (used
  // inside src/worker/mcp/tools/scorecard-audit.ts in U5). Both are
  // optional on the Env interface so tests that don't exercise the
  // /mcp branch can stub a minimal env. MCP_ENABLED and
  // MCP_LIVE_SCORING_ENABLED are env-var kill switches read as strings;
  // a literal `"true"` comparison gates the surface (per KTD-11 the
  // truthy-check on the bare string would treat `"false"` as truthy).
  MCP_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  MCP_AUDIT_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  MCP_ENABLED?: string;
  MCP_LIVE_SCORING_ENABLED?: string;
  MCP_LEGACY_ENABLED?: string;
  // Web-audit bindings. WEB_AUDIT_LIMITER is the session-keyed burst
  // limiter (`<sid>:<sha256(target)>`, 10/60s) on the fresh /api/audit-web
  // path; WEB_AUDIT_LIMITER_IP is the coarse per-IP fallback (30/60s) and
  // also the per-IP burst limiter the audit_website MCP
  // tool keys directly.
  // WEB_AUDIT_ENABLED is the secret-backed kill switch covering the webapp
  // route, the MCP fresh path, and listing changes. WEB_AUDIT_FOLLOW_ENABLED switches
  // off only the following of declared hosts; audits keep running.
  // WEB_AUDIT_DOMAIN_LIMITER is the per-declared-domain burst floor under
  // the hourly KV window every audit's follow slice draws on. Optional so
  // tests that don't exercise the web audit can stub a minimal env.
  WEB_AUDIT_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  WEB_AUDIT_LIMITER_IP?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  WEB_AUDIT_DOMAIN_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  WEB_AUDIT_ENABLED?: string;
  WEB_AUDIT_FOLLOW_ENABLED?: string;
  // Web-rescore bindings. WEB_RESCORE_WORKFLOW is the Workflow that fans
  // out the weekly board rescore; WEB_RESCORE_SECRET (wrangler secret)
  // auths the POST /api/web-rescore deploy hook. Optional so tests that
  // don't exercise the rescore path can stub a minimal env.
  WEB_RESCORE_WORKFLOW?: WebRescoreWorkflowBinding;
  WEB_RESCORE_SECRET?: string;
  // og:video. RENDER is the render Worker's RPC entrypoint, which draws every
  // card and clip; OG_VIDEO_ENABLED (wrangler secret, read as `=== 'true'`)
  // stops new renders without a deploy. Optional so tests that don't exercise
  // the card or clip routes can stub a minimal env.
  RENDER?: OgVideoEnv['RENDER'];
  OG_VIDEO_ENABLED?: OgVideoEnv['OG_VIDEO_ENABLED'];
  // Telemetry-lake freshness bindings. TELEMETRY_LAKE is the lake bucket
  // the daily cron lists for stall detection; TELEMETRY_ENVIRONMENT names
  // the deploy environment so the stall alert emails only from production
  // (everything else is log-only). Optional so tests that don't exercise
  // the cron can stub a minimal env.
  TELEMETRY_LAKE?: R2Bucket;
  TELEMETRY_ENVIRONMENT?: string;
  // The two-day counts the daily views digest mails and the audit emails' daily
  // cap reads. Optional so tests that count nothing can stub a minimal env.
  VIEW_TALLY?: DurableObjectNamespace<ViewTally>;
}

/**
 * Build a JSON-RPC error envelope at HTTP 200 — the MCP transport
 * surface for shell-layer denials (legacy-lane reject, rate-limit
 * breach). The MCP client parses JSON-RPC, not HTTP status codes;
 * returning a 4xx would mis-route the error past the client's JSON-RPC
 * dispatcher.
 */
function jsonRpcError(
  code: number,
  message: string,
  id: string | number | null,
  data?: Record<string, unknown>,
): Response {
  const error = data === undefined ? { code, message } : { code, message, data };
  return new Response(JSON.stringify({ jsonrpc: '2.0', id, error }), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function jsonRpcId(parsedBody: unknown): string | number | null {
  if (typeof parsedBody !== 'object' || parsedBody === null) return null;
  const id = (parsedBody as { id?: unknown }).id;
  return typeof id === 'string' || typeof id === 'number' ? id : null;
}

function classifyRpcMethod(parsedBody: unknown): string | null {
  if (typeof parsedBody !== 'object' || parsedBody === null) return null;
  const method = (parsedBody as { method?: unknown }).method;
  return typeof method === 'string' ? method : null;
}

function classifyToolName(parsedBody: unknown): string | null {
  if (typeof parsedBody !== 'object' || parsedBody === null) return null;
  const params = (parsedBody as { params?: unknown }).params;
  if (typeof params !== 'object' || params === null) return null;
  const name = (params as { name?: unknown }).name;
  return typeof name === 'string' ? name : null;
}

function rewriteToMarkdown(url: URL): URL {
  const rewritten = new URL(url.toString());
  if (rewritten.pathname === '/') {
    rewritten.pathname = '/index.md';
  } else {
    rewritten.pathname = `${rewritten.pathname.replace(/\/$/, '')}.md`;
  }
  return rewritten;
}

const MCP_DESCRIPTOR_CACHE = 'public, max-age=300, s-maxage=86400, stale-while-revalidate=60';

function rewriteMcpDescriptorUrls(data: Record<string, unknown>, origin: string): void {
  const mcp = `${origin}/mcp`;
  const docs = `${origin}/mcp-skill.md#server-cards`;
  data.mcp_endpoint = mcp;
  data.url = mcp;
  data.documentation = docs;
  const transport = data.transport;
  if (transport && typeof transport === 'object' && transport !== null) {
    (transport as Record<string, unknown>).endpoint = mcp;
  }
  const authentication = data.authentication;
  if (authentication && typeof authentication === 'object' && authentication !== null) {
    (authentication as Record<string, unknown>).documentation = `${origin}/auth.md`;
  }
}

/**
 * Build the SEP-1649 server-card JSON body, rewriting URL fields to the
 * inbound request's origin. Seed: dist/_internal/mcp-server-card.json.
 *
 * Served at GET /.well-known/mcp/server-card.json. The pointer aliases
 * (/.well-known/mcp, /mcp.json, /.well-known/mcp.json) 301 to it.
 * GET /mcp does not: that path is the protocol endpoint and answers 405.
 */
async function buildMcpDescriptorJsonBody(request: Request, env: Env): Promise<string | null> {
  const seedUrl = new URL(request.url);
  seedUrl.pathname = SEP_1649_CARD_SEED_PATH;
  const asset = await env.ASSETS.fetch(new Request(seedUrl.toString(), { method: 'GET' }));
  if (!asset.ok) return null;
  const body = await asset.text();
  try {
    const data = JSON.parse(body) as Record<string, unknown>;
    rewriteMcpDescriptorUrls(data, new URL(request.url).origin);
    return `${JSON.stringify(data, null, 2)}\n`;
  } catch {
    return null;
  }
}

/**
 * Rewrite absolute URLs in agent-readiness JSON metadata so staging and
 * local previews see their own origin instead of the build-time default.
 */
async function buildOriginAwareJsonBody(
  request: Request,
  env: Env,
  assetPath: string,
  rewrite: (data: Record<string, unknown>, origin: string) => void,
): Promise<string | null> {
  const assetUrl = new URL(request.url);
  assetUrl.pathname = assetPath;
  const asset = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
  if (!asset.ok) return null;
  const body = await asset.text();
  try {
    const data = JSON.parse(body) as Record<string, unknown>;
    rewrite(data, new URL(request.url).origin);
    return `${JSON.stringify(data, null, 2)}\n`;
  } catch {
    return null;
  }
}

function rewriteServerCard(data: Record<string, unknown>, origin: string): void {
  const { websiteUrl, icons } = mcpServerMetadata(origin);
  data.websiteUrl = websiteUrl;
  data.icons = icons;
  if (!Array.isArray(data.remotes)) return;
  for (const remote of data.remotes) {
    if (remote && typeof remote === 'object') {
      (remote as Record<string, unknown>).url = `${origin}/mcp`;
    }
  }
}

function rewriteArdManifest(data: Record<string, unknown>, origin: string): void {
  if (!Array.isArray(data.entries)) return;
  for (const entry of data.entries) {
    if (entry && typeof entry === 'object' && (entry as Record<string, unknown>).type === MCP_SERVER_CARD_TYPE) {
      (entry as Record<string, unknown>).url = `${origin}${MCP_SERVER_CARD_PATH}`;
    }
  }
}

function rewriteApiCatalogHrefs(value: unknown, origin: string): void {
  if (!Array.isArray(value)) return;
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const link = entry as Record<string, unknown>;
    if (typeof link.href !== 'string' || !URL.canParse(link.href)) continue;
    const { pathname, search, hash } = new URL(link.href);
    link.href = `${origin}${pathname}${search}${hash}`;
  }
}

function rewriteApiCatalog(data: Record<string, unknown>, origin: string): void {
  const linkset = data.linkset;
  if (!Array.isArray(linkset)) return;
  for (const entry of linkset) {
    if (!entry || typeof entry !== 'object') continue;
    const link = entry as Record<string, unknown>;
    if (typeof link.anchor === 'string') link.anchor = `${origin}/mcp`;
    for (const [relation, targets] of Object.entries(link)) {
      if (relation !== 'anchor') rewriteApiCatalogHrefs(targets, origin);
    }
  }
}

/**
 * 301 a pointer path to the discovery document it names: a legacy
 * descriptor alias to the canonical SEP-1649 card path, or ARD's
 * predecessor path to the manifest. Permanent + cacheable: the aliases are
 * pointers, and the canonical-plus-redirect-aliases audit rule credits only
 * 301/308.
 */
function discoveryRedirect(request: Request, path: string): Response {
  const origin = new URL(request.url).origin;
  return new Response(null, {
    status: 301,
    headers: {
      location: `${origin}${path}`,
      'cache-control': MCP_DESCRIPTOR_CACHE,
      vary: 'Accept, User-Agent',
      ...DISCOVERY_CORS_HEADERS,
    },
  });
}

function mcpDescriptorJsonResponse(body: string, contentType = 'application/json; charset=utf-8'): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': contentType,
      'cache-control': MCP_DESCRIPTOR_CACHE,
      ...DISCOVERY_CORS_HEADERS,
    },
  });
}

function discoveryCatalogResponse(body: string, contentType: string): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': contentType,
      'cache-control': MCP_DESCRIPTOR_CACHE,
      'x-robots-tag': 'noindex',
      ...DISCOVERY_CORS_HEADERS,
    },
  });
}

function discoveryMetadataUnavailable(): Response {
  return new Response('discovery metadata unavailable\n', {
    status: 503,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function discoveryGetOnly405(): Response {
  return new Response('method not allowed\n', {
    status: 405,
    headers: {
      Allow: 'GET, HEAD',
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/** Human-readable description of the protocol endpoint. Not served at /mcp. */
const MCP_DOCS_PATH = '/mcp-docs';

/**
 * Streamable HTTP on a stateless server: GET is 405, not an SSE stream
 * and not a document. OPTIONS is not handled (it falls through and 404s
 * with no CORS headers), so Allow names POST only. no-store on every
 * cache header so a previously cached HTML or markdown page cannot stay
 * fresh at this URL.
 */
function mcpProtocolMethodNotAllowed(request: Request): Response {
  const origin = new URL(request.url).origin;
  const body =
    request.method === 'HEAD'
      ? null
      : `Method not allowed. ${origin}/mcp accepts POST.\nDocs: ${origin}${MCP_DOCS_PATH}\n`;
  return new Response(body, {
    status: 405,
    headers: {
      Allow: 'POST',
      Link: `<${origin}${MCP_DOCS_PATH}>; rel="service-doc"`,
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'cdn-cache-control': 'no-store',
      'cloudflare-cdn-cache-control': 'no-store',
    },
  });
}

const DISCOVERY_GET_ONLY_PATHS = new Set(['/.well-known/api-catalog', ARD_MANIFEST_PATH]);

async function handleSiteRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  // The transact endpoint for both audit lanes. A POST to the bare path
  // is the unified endpoint; the GET read path and the suffixed
  // representations are the deployed homepage's handler.
  if (isAuditApiPath(pathname) && request.method === 'POST') {
    return handleAuditApi(request, env as AuditApiEnv, ctx);
  }

  // Post-deploy rescore hook (secret-authed). Shares the single-flight
  // helper with the weekly cron in scheduled() below.
  if (pathname === '/api/web-rescore') {
    return handleWebRescore(request, env as WebRescoreTriggerEnv);
  }

  // Post-deploy og curated pass (same secret gate as the rescore hook); the
  // weekly cron runs the same pass.
  if (pathname === '/api/og-curated-pass') {
    return handleCuratedPass(request, env as OgVideoEnv & { WEB_RESCORE_SECRET?: string });
  }

  // One-time public_listing backfill (same secret gate as the rescore
  // hook). Bounded per call; the operator re-runs until it writes zero.
  if (pathname === '/api/web-audit-backfill') {
    return handleWebBackfill(request, env as WebBackfillTriggerEnv, ctx);
  }

  if (pathname === API_WEB_AUDIT_VERSION_PATH) {
    return handleWebAuditVersion(request, env);
  }

  const isRead = isGetOrHead(request.method);

  // SEP-1649 server card, superseded by the SEP-2127 card below: the
  // well-known path serves the JSON document from
  // dist/_internal/mcp-server-card.json, origin-rewritten at serve time;
  // the pointer aliases 301 to it so one body exists with no ambiguous
  // duplicates.
  if (pathname === MCP_DESCRIPTOR_CANONICAL_PATH && request.method !== 'OPTIONS') {
    if (!isRead) return discoveryGetOnly405();
    const body = await buildMcpDescriptorJsonBody(request, env);
    if (body === null) return discoveryMetadataUnavailable();
    return mcpDescriptorJsonResponse(body);
  }
  if (MCP_DESCRIPTOR_ALIAS_PATHS.has(pathname) && request.method !== 'OPTIONS') {
    if (!isRead) return discoveryGetOnly405();
    return discoveryRedirect(request, MCP_DESCRIPTOR_CANONICAL_PATH);
  }
  if (pathname === ARD_LEGACY_PATH && request.method !== 'OPTIONS') {
    if (!isRead) return discoveryGetOnly405();
    return discoveryRedirect(request, ARD_MANIFEST_PATH);
  }

  // SEP-2127 server card at <endpoint>/server-card, the location the ARD
  // manifest lists. The /mcp branch below matches its path exactly, so the
  // card needs a branch of its own ahead of the asset dispatch.
  if (pathname === MCP_SERVER_CARD_PATH && request.method !== 'OPTIONS') {
    if (!isRead) return discoveryGetOnly405();
    const body = await buildOriginAwareJsonBody(request, env, MCP_SERVER_CARD_SEED_PATH, rewriteServerCard);
    if (body === null) return discoveryMetadataUnavailable();
    return mcpDescriptorJsonResponse(body, `${MCP_SERVER_CARD_TYPE}; charset=utf-8`);
  }

  if (DISCOVERY_GET_ONLY_PATHS.has(pathname) && !isRead && request.method !== 'OPTIONS') {
    return discoveryGetOnly405();
  }

  // /.well-known/api-catalog — RFC 9727 link set. The static asset is
  // emitted extensionless (11b-agent-readiness), so CF Static Assets can't
  // infer the content-type. Origin-rewrite the linkset URLs so staging and
  // local previews stay self-consistent with the other discovery surfaces,
  // stamp `application/linkset+json`, open CORS (public discovery surface),
  // and mark the response noindex.
  if (pathname === '/.well-known/api-catalog' && isRead) {
    const body = await buildOriginAwareJsonBody(request, env, '/.well-known/api-catalog', rewriteApiCatalog);
    if (body === null) return discoveryMetadataUnavailable();
    return discoveryCatalogResponse(body, 'application/linkset+json; charset=utf-8');
  }

  // /.well-known/ard.json: the ARD manifest, whose one entry lists the
  // SEP-2127 card, origin-rewritten like every other discovery surface.
  if (pathname === ARD_MANIFEST_PATH && isRead) {
    const body = await buildOriginAwareJsonBody(request, env, ARD_MANIFEST_PATH, rewriteArdManifest);
    if (body === null) return discoveryMetadataUnavailable();
    return discoveryCatalogResponse(body, `${ARD_MANIFEST_TYPE}; charset=utf-8`);
  }

  // OpenAI's plugin portal and Muse's connector platform verify the domain by
  // comparing these paths' bodies to the challenge each issued, byte for byte.
  // The files have no extension, so Static Assets cannot type them, and without
  // this branch a verifier read as a markdown agent negotiates to a twin that
  // does not exist.
  if ((pathname === OPENAI_APPS_CHALLENGE_PATH || pathname === MUSE_CHALLENGE_PATH) && isRead) {
    const asset = await env.ASSETS.fetch(new Request(new URL(pathname, url).toString()));
    if (!asset.ok) return new Response('not found\n', { status: 404, headers: { 'content-type': 'text/plain' } });
    return new Response((await asset.text()).trim(), {
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
    });
  }

  // /mcp — streamable HTTP MCP server. Protocol only: POST is JSON-RPC,
  // GET and HEAD are 405 for every Accept. The human page is /mcp-docs.
  // Sits above /_internal/ interception and the asset fetch so no static
  // file at this path can answer (KTD-10 of the MCP endpoint plan). The
  // gateway also skips the cached entrypoint for this path, so a HIT
  // from the previous document cannot be replayed.
  //
  // OPTIONS answers a preflight from a listed browser origin (the
  // allow-list in mcp/browser-origins.ts) and otherwise falls through
  // to the asset-first dispatch below. There is no asset here, so the
  // answer is 404 with no Access-Control-Allow-Origin. That is the
  // browser-blocked posture for every other cross-origin preflight
  // (KTD-10 / R15). MCP clients are agent runtimes that never issue
  // OPTIONS.
  //
  // POST dispatch enforces, in order:
  //
  //   1. MCP_ENABLED kill switch — 503 Retry-After when disabled.
  //   2. Method check — non-POST returns 405 Allow: POST.
  //   3. Accept-header check — neither MIME acceptable returns 406
  //      text/plain (no JSON-RPC envelope at the pre-JSON-RPC layer).
  //   4. MCP_LEGACY_ENABLED legacy gate — when the legacy lane is
  //      disabled, a legacy-era request returns the -32022 JSON-RPC
  //      error envelope (data.supported names the served protocol
  //      revision) at HTTP 200 with the request id echoed.
  //   5. MCP_LIMITER gate — breach returns the -32099 JSON-RPC error
  //      envelope at HTTP 200. The `mcp.request` line fires AFTER this
  //      gate, recording the denial as `outcome: rate_limited`, so
  //      Workers Logs volume stays bounded under attack.
  //   6. SDK Accept-rewrite shim — the agents SDK's WorkerTransport
  //      strictly requires `Accept: application/json, text/event-
  //      stream`; we rewrite the outgoing Accept to that exact value
  //      and build the handler in the matching jsonResponse mode
  //      derived from the client's actual preference.
  //   7. Handler response returned directly — NOT through applyHeaders
  //      (which would strip the no-store directive and risk mis-
  //      applying static-asset Cache-Control). All Access-Control-*
  //      headers are stripped (corsOptions:false at createMcpHandler
  //      plus stripCorsHeaders): the endpoint is server-to-agent
  //      JSON-RPC, not browser-to-server (KTD-10 / R15). A request from
  //      a listed browser origin is the one exception: every answer the
  //      branch returns to it, from any step, gets that origin's CORS
  //      headers last (`answer`), and it runs on the browser handler,
  //      whose audit tools start no audit. When the client negotiated
  //      JSON, SSE bodies from the legacy transport are coerced to
  //      application/json (coerceMcpJsonResponse).
  // The trailing-slash form names the same endpoint. 308 keeps a POST and its
  // body, so a client configured with `/mcp/` still reaches the server.
  if (pathname === MCP_SLASH_ALIAS && request.method !== 'OPTIONS') {
    const target = new URL(request.url);
    target.pathname = '/mcp';
    return new Response(null, { status: 308, headers: { Location: target.toString(), 'cache-control': 'no-store' } });
  }

  if (pathname === '/mcp' && request.method === 'OPTIONS') {
    const preflight = browserPreflightResponse(request);
    if (preflight) return preflight;
  }

  if (pathname === '/mcp' && request.method !== 'OPTIONS') {
    // The whole Origin must equal a listed one: the SDK's own check compares
    // hostnames only, so it would pass `http://` and a port the list never named.
    const browserOrigin = listedBrowserOrigin(request.headers.get('origin'));
    const answer = (response: Response): Response =>
      browserOrigin === null ? response : withBrowserCors(response, browserOrigin);
    const logCall = (input: McpRequestLogInput): void =>
      logMcpRequest(browserOrigin === null ? input : { ...input, browser_origin: true });

    // GET/HEAD are 405 even when the kill switch is off, so a disabled
    // surface cannot fall through to a cached document.
    if (request.method === 'GET' || request.method === 'HEAD') {
      return answer(mcpProtocolMethodNotAllowed(request));
    }

    if (env.MCP_ENABLED !== 'true') {
      const host = new URL(request.url).host;
      const disabled = new Response('mcp is currently disabled by the operator\n', {
        status: 503,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'retry-after': '3600',
          'cache-control': 'no-store',
        },
      });
      logCall({
        era: 'legacy',
        method: null,
        name: null,
        client_name: null,
        protocol_version: null,
        host,
        response_format: servedResponseFormat(disabled),
        outcome: 'disabled',
        error_code: null,
        duration_ms: 0,
      });
      return answer(disabled);
    }

    // Step 2: method check. GET and HEAD returned above. POST falls
    // through to the JSON-RPC pipeline. PUT/DELETE/PATCH land here.
    if (request.method !== 'POST') {
      return answer(mcpProtocolMethodNotAllowed(request));
    }

    // Step 3: Accept-header check.
    const format = detectMcpFormat(request);
    const host = new URL(request.url).host;
    if (format === false) {
      // The 406 rejection happens before any JSON-RPC parsing so the
      // body is plain text without a `jsonrpc`/`id`/`error` envelope.
      const rejected = new Response(
        'POST /mcp serves application/json or text/event-stream; the request Accept header allowed neither.\n',
        {
          status: 406,
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'no-store',
          },
        },
      );
      logCall({
        era: 'legacy',
        method: null,
        name: null,
        client_name: null,
        protocol_version: null,
        host,
        response_format: servedResponseFormat(rejected),
        outcome: 'accept_rejected',
        error_code: null,
        duration_ms: 0,
      });
      return answer(rejected);
    }

    const started = Date.now();
    let parsedBody: unknown;
    try {
      parsedBody = await request.clone().json();
    } catch {
      parsedBody = undefined;
    }

    const legacyEra = await isLegacyRequest(request, parsedBody);
    const era: McpEra = legacyEra ? 'legacy' : 'modern';
    const legacyMode = resolveLegacyMode(env as McpEnv);

    // Step 4: MCP_LEGACY_ENABLED legacy gate. Unparseable bodies
    // classify as legacy-era by default, so the gate additionally
    // requires a parsed body: malformed JSON falls through to the
    // SDK's -32700 parse error instead of a misleading era reject.
    if (legacyMode === 'reject' && legacyEra && parsedBody !== undefined) {
      const rejected = jsonRpcError(
        -32022,
        `legacy MCP requests are disabled; use MCP ${SPEC_REVISION}`,
        jsonRpcId(parsedBody),
        {
          supported: [SPEC_REVISION],
        },
      );
      logCall({
        era,
        method: headerMcpMethod(request) ?? classifyRpcMethod(parsedBody),
        name: headerMcpName(request) ?? classifyToolName(parsedBody),
        client_name: extractClientNameFromBody(parsedBody),
        protocol_version: extractProtocolVersion(parsedBody, request),
        host,
        response_format: servedResponseFormat(rejected),
        outcome: 'legacy_rejected',
        error_code: -32022,
        duration_ms: Date.now() - started,
      });
      return answer(rejected);
    }

    // Step 5: MCP_LIMITER gate (era-aware read tier).
    let gateResult: 'passed' | 'rate_limited' = 'passed';
    if (env.MCP_LIMITER) {
      let ip: string;
      try {
        ip = (await hmacClientIp(env, request.headers.get('cf-connecting-ip'))) ?? 'anon';
      } catch (err) {
        if (!(err instanceof ClientKeyConfigError)) throw err;
        const misconfigured = new Response('mcp is misconfigured on the server\n', {
          status: 500,
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
        logCall({
          era,
          method: headerMcpMethod(request) ?? classifyRpcMethod(parsedBody),
          name: headerMcpName(request) ?? classifyToolName(parsedBody),
          client_name: extractClientNameFromBody(parsedBody),
          protocol_version: extractProtocolVersion(parsedBody, request),
          host,
          response_format: servedResponseFormat(misconfigured),
          outcome: 'error',
          error_code: null,
          duration_ms: Date.now() - started,
        });
        return answer(misconfigured);
      }
      const catalog = await loadCatalog(env as McpEnv);
      const key = buildMcpRateLimitKey({
        era,
        ip,
        mcpName: headerMcpName(request),
        catalog,
      });
      const { success } = await env.MCP_LIMITER.limit({ key });
      if (!success) gateResult = 'rate_limited';
    }
    if (gateResult === 'rate_limited') {
      const limited = jsonRpcError(-32099, 'rate limit exceeded', jsonRpcId(parsedBody));
      logCall({
        era,
        method: headerMcpMethod(request) ?? classifyRpcMethod(parsedBody),
        name: headerMcpName(request) ?? classifyToolName(parsedBody),
        client_name: extractClientNameFromBody(parsedBody),
        protocol_version: extractProtocolVersion(parsedBody, request),
        host,
        response_format: servedResponseFormat(limited),
        outcome: 'rate_limited',
        error_code: -32099,
        duration_ms: Date.now() - started,
      });
      return answer(limited);
    }

    // Step 6: SDK Accept-rewrite shim.
    const sdkHeaders = new Headers(request.headers);
    sdkHeaders.set('accept', 'application/json, text/event-stream');
    const sdkRequest = new Request(request, { headers: sdkHeaders });

    // Step 7: warmed catalog + module-scoped handler.
    await loadCatalog(env as McpEnv);
    getWarmCatalog(); // assert warmed before sync factory read
    const handler = getMcpHandler({
      jsonResponse: format === 'json',
      legacy: legacyMode,
      browser: browserOrigin !== null,
    });
    const caller = {
      client: { derived: classifyClient(request.headers), declared: extractClientNameFromBody(parsedBody) },
      waitUntil: (task: Promise<unknown>) => ctx.waitUntil(task),
    };
    const rawResponse = await runWithMcpCaller(caller, () =>
      runWithMcpRequest(sdkRequest, () =>
        runWithMcpEnv(env as McpEnv, () => handler.fetch(sdkRequest, { parsedBody })),
      ),
    );
    // Legacy transport SSE→JSON when the client negotiated JSON (see
    // coerce-json-response.ts). The modern lane answers JSON under
    // responseMode:'json' except for subscriptions/listen, which always
    // answers an event stream and is passed through uncoerced.
    const response = legacyEra ? await coerceMcpJsonResponse(rawResponse, format) : rawResponse;
    const headers = new Headers(response.headers);
    stripCorsHeaders(headers);
    headers.set('cache-control', 'no-store');

    // Read the error code before the body is handed to the outgoing
    // Response: extractTransportErrorCode clones, and a cloned body cannot
    // be taken after another Response has adopted it. The read waits for the
    // body to end, and a subscriptions/listen stream that honored a
    // notification kind would hold it open until the client left; this
    // server honors none, so its stream ends after the acknowledgement, and
    // the read stays skipped for any modern event stream. A legacy stream
    // ends with its result, so its line times the call.
    const openStream = !legacyEra && servedResponseFormat(response) === 'sse';
    const errorCode = openStream ? null : await extractTransportErrorCode(response);
    let outcome: McpRequestOutcome = errorCode != null ? 'error' : 'ok';
    if (outcome === 'ok' && !response.ok) outcome = 'error';

    const outgoing = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });

    logCall({
      era,
      method: headerMcpMethod(request) ?? classifyRpcMethod(parsedBody),
      name: headerMcpName(request) ?? classifyToolName(parsedBody),
      client_name: extractClientNameFromBody(parsedBody),
      protocol_version: extractProtocolVersion(parsedBody, request),
      host,
      // Derived from the coerced response so the value matches what the
      // client receives, not what its Accept header asked for.
      response_format: servedResponseFormat(outgoing),
      outcome,
      error_code: errorCode,
      duration_ms: Date.now() - started,
    });
    // `ok`, or `error` answered 2xx. The refusals above, two of them answered
    // 200, return before this line.
    if (outgoing.ok) countAgentRequest(env, ctx, request.headers, 'mcp');

    return answer(outgoing);
  }

  if (isScoreOgPath(pathname)) {
    return handleScoreOg(request, env as OgVideoEnv);
  }

  if (isScoreOgClipPath(pathname)) {
    return handleScoreOgClip(request, env as OgVideoEnv);
  }

  if (isResultPath(pathname)) {
    return handleResultRoute(request, env as ResultEnv);
  }
  // A retired path with an exact destination redirects rather than 404s, so
  // an inbound link minted before the funnel merged still lands somewhere
  // useful. The route module decides which paths qualify: a table, the shape
  // of a website result path, and the shape of a fix page plus the catalog.
  // A sitemap name crawlers guess lands on the one sitemap the same way.
  const retiredTo =
    retiredRedirectFor(pathname) ??
    (SITEMAP_GUESS_PATHS.has(pathname) ? SITEMAP_PATH : null) ??
    (await retiredFixRedirect(pathname, env));
  if (retiredTo) {
    return new Response(null, {
      status: 301,
      headers: { Location: retiredTo, 'Cache-Control': 'public, max-age=300' },
    });
  }

  // The progress page and its twin render per request, ahead of the asset
  // fetch: the page carries a request-time sitekey and exists for one run.
  if (isScoringPath(pathname)) {
    return handleScoringPage(request, env as ScoringPageEnv);
  }

  // /_internal/* paths are build-only assets (shell templates the
  // Worker fetches via env.ASSETS internally). Return 404 here so
  // direct user navigation never sees the raw template with `{{...}}`
  // placeholders. The Worker's internal fetch goes straight to
  // env.ASSETS.fetch and bypasses this interceptor.
  if (pathname.startsWith('/_internal/')) {
    return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
  }

  // A curated binary slug (/badge/rg.svg) 301s to the canonical badge, the
  // same aliasing /score/<binary> performs. Canonical and unknown slugs fall
  // through to the asset binding, which serves or 404s them as before.
  const badgeAlias = await badgeAliasRedirect(pathname, env as ResultEnv);
  if (badgeAlias) return badgeAlias;

  const pathIsMarkdown = pathname.endsWith('.md');
  const pathIsJson = pathname.endsWith('.json');
  // CN rewrite is for HTML pages that have a markdown twin. The shared
  // pinned-representation predicate skips `.md` twins and
  // single-representation files so `curl /llms.txt` (UA heuristic) and
  // `Accept: text/markdown` against `/skill.json` do not look up a
  // non-existent `*.md` twin. Same skip as DESIGN.md §3.4 for JSON.
  const preferMarkdown = !isRepresentationPinned(pathname) && detectPreference(request) === 'markdown';
  const servedMarkdown = pathIsMarkdown || preferMarkdown;

  // The asset binding answers HEAD with no body, and the board injects below
  // read it; serveSite drops the body after the page is built and tagged.
  let assetRequest = request.method === 'HEAD' ? new Request(request, { method: 'GET' }) : request;
  if (preferMarkdown) {
    // Rewrite the asset lookup to the .md twin; the client-visible URL is
    // unchanged (no redirect) — content negotiation MUST stay invisible
    // to crawlers + link shorteners.
    assetRequest = new Request(rewriteToMarkdown(url), assetRequest);
  }

  const upstream = permanentSlashRedirect(
    await env.ASSETS.fetch(assetRequest),
    new URL(assetRequest.url),
    request.method,
  );

  if (pathname === SITEMAP_PATH && upstream.ok) {
    return serveSitemap(upstream, env as unknown as WebBoardEnv, request);
  }

  // Homepage, and the CLI lane's path that serves the same shell: substitute
  // {{TURNSTILE_SITEKEY}} on HTML and {{WEB_BOARD_ROWS}} on HTML and markdown.
  // Runs AFTER the markdown-CN rewrite so negotiated `/` and `/index.md` (and
  // `/cli` and `/cli.md`) share the same inject. Production with no
  // TURNSTILE_SITEKEY set substitutes the empty string (form JS disables).
  // The web-board region is filled from the R2 leaderboard-frontpage
  // aggregate so a cache HIT cannot contain the placeholder. Markdown
  // never receives Turnstile / live-score tokens (R6 form-silence).
  // Matched on the path the asset binding answered: a markdown client at /index,
  // /index/ or /cli/ is served the twin from /index.md or /cli.md, which holds
  // the placeholder.
  const assetPathname = new URL(assetRequest.url).pathname;
  const isHomepage =
    assetPathname === '/' ||
    assetPathname === '/index.html' ||
    assetPathname === '/index.md' ||
    isCliLaneRoute(assetPathname);
  if (isHomepage && upstream.ok) {
    const contentType = (upstream.headers.get('content-type') ?? '').toLowerCase();
    const wantsMarkdown = servedMarkdown || assetPathname === '/index.md' || contentType.includes('text/markdown');
    if (wantsMarkdown || contentType.includes('text/html')) {
      return injectHomepageBoards(upstream, env, { request, servedMarkdown, pathname, markdown: wantsMarkdown });
    }
  }

  // The merged leaderboard: the CLI board ships baked into the asset, the
  // website pane is filled here from the same aggregate and the same opt-in
  // gate the website board uses, so the two can never disagree on what lists.
  // Matched on the path the asset binding answered: a markdown client at
  // /scorecards/ is served the twin from /scorecards.md, which holds the placeholder.
  const isLeaderboard = isLeaderboardPath(assetPathname) || assetPathname === `${SCORECARDS_PATH}.html`;
  if (isLeaderboard && upstream.ok) {
    const contentType = (upstream.headers.get('content-type') ?? '').toLowerCase();
    const wantsMarkdown =
      servedMarkdown || pathname === `${SCORECARDS_PATH}.md` || contentType.includes('text/markdown');
    if (wantsMarkdown || contentType.includes('text/html')) {
      return injectLeaderboardBoard(upstream, env, {
        request,
        servedMarkdown,
        pathname,
        markdown: wantsMarkdown,
        url,
      });
    }
  }

  // The agent-traffic page's figures are filled from the agent-resource counts
  // in the page and in its twin, so a cache HIT cannot contain the placeholder.
  // Matched on the path the asset binding answered, so a markdown client at /agent-traffic/ is filled too.
  if (isAgentTrafficPath(new URL(assetRequest.url).pathname) && upstream.ok) {
    const contentType = (upstream.headers.get('content-type') ?? '').toLowerCase();
    const wantsMarkdown = servedMarkdown || contentType.includes('text/markdown');
    if (wantsMarkdown || contentType.includes('text/html')) {
      return serveAgentTraffic(upstream, env, { request, servedMarkdown, pathname, markdown: wantsMarkdown });
    }
  }

  // Entry-form pages: same sitekey placeholder as the homepage, no board
  // inject. Markdown twins and Accept: text/markdown skip this so the
  // token never reaches the agent surface.
  if (isAuditPath(pathname) && upstream.ok) {
    const contentType = (upstream.headers.get('content-type') ?? '').toLowerCase();
    const wantsMarkdown = servedMarkdown || contentType.includes('text/markdown');
    if (!wantsMarkdown && contentType.includes('text/html')) {
      return injectTurnstileSitekey(upstream, env, { request, servedMarkdown, pathname });
    }
  }

  if (
    upstream.status === 404 &&
    !pathIsJson &&
    !pathname.endsWith('.svg') &&
    !pathname.startsWith('/fonts/') &&
    pathname !== SITE_OG_IMAGE_PATH &&
    !SITE_OG_IMAGE_VERSIONED_RE.test(pathname)
  ) {
    const origin = url.origin;
    const body = servedMarkdown ? notFoundMarkdown(origin) : notFoundHtml(origin);
    const headers = new Headers(upstream.headers);
    headers.set('Content-Type', servedMarkdown ? 'text/markdown; charset=utf-8' : 'text/html; charset=utf-8');
    return applyHeaders(new Response(body, { status: 404, statusText: upstream.statusText, headers }), {
      request,
      servedMarkdown,
      pathname,
    });
  }

  return applyHeaders(await withByteRange(request, pathname, upstream), { request, servedMarkdown, pathname });
}

function frontpageBoardSlice(markdown: boolean, entries: WebAggregateEntry[]): string {
  if (markdown) {
    return entries.length > 0 ? buildFrontpageBoardMarkdown(entries) : buildFrontpageBoardMarkdownEmptyState();
  }
  return entries.length > 0 ? buildFrontpageBoardRows(entries) : buildFrontpageBoardEmptyState();
}

/**
 * A board page dated by the later of the day the build gave it and the
 * newest row its board shows.
 */
function datedBoardPage(body: string, markdown: boolean, rows: readonly { scored_at?: string }[]): string {
  const day = newestScoredDay(rows);
  return markdown ? raiseFrontmatterDate(body, day) : raiseHtmlDate(body, day);
}

function substituteTurnstileSitekey(html: string, env: Env): string {
  return html.replaceAll('{{TURNSTILE_SITEKEY}}', env.TURNSTILE_SITEKEY ?? '');
}

async function injectTurnstileSitekey(
  upstream: Response,
  env: Env,
  opts: { request: Request; servedMarkdown: boolean; pathname: string },
): Promise<Response> {
  const body = await upstream.text();
  const headers = new Headers(upstream.headers);
  headers.delete('etag');
  headers.delete('last-modified');
  return applyHeaders(
    new Response(substituteTurnstileSitekey(body, env), {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    }),
    { request: opts.request, servedMarkdown: opts.servedMarkdown, pathname: opts.pathname },
  );
}

async function injectLeaderboardBoard(
  upstream: Response,
  env: Env,
  opts: { request: Request; servedMarkdown: boolean; pathname: string; markdown: boolean; url: URL },
): Promise<Response> {
  // An unrecognized view falls back to the all board, as the website board
  // does, so a mistyped parameter never empties a shareable URL.
  const view: WebBoardView = opts.url.searchParams.get('view') === 'curated' ? 'curated' : 'all';
  const [body, resolved] = await Promise.all([
    upstream.text(),
    resolveBoardEntries(env as unknown as WebBoardEnv, view),
  ]);
  const slice = opts.markdown
    ? buildBoardMarkdownRows(resolved.entries, opts.url.origin)
    : resolved.entries.length > 0
      ? buildBoardRows(resolved.entries)
      : buildFrontpageBoardEmptyState();
  // The view switch is HTML-only: the twin's own view line belongs to the
  // document that hosts it, and a second one here would contradict it.
  // It carries the lane because it renders inside the website pane: dropped, a
  // visitor whose stored preference is the CLI lane gets that pane back and
  // loses the list it just filtered.
  const viewNav = opts.markdown
    ? ''
    : buildBoardViewNav({ view, curatedCount: resolved.curatedCount, userCount: resolved.userCount }, SCORECARDS_PATH, [
        'lane=web',
      ]);
  // `?lane=cli` opens on the CLI pane. The page ships with the website radio
  // checked and the CLI board links here that way, so without this a visitor
  // following one lands on the website board and has to switch by hand.
  // The minifier writes the boolean out as `checked="checked"`, so the match
  // has to take the value with it: dropping only the bare word leaves an
  // orphaned `="checked"` behind and the tag stops parsing as intended.
  const dated = datedBoardPage(body, opts.markdown, resolved.entries);
  const withLane =
    !opts.markdown && opts.url.searchParams.get('lane') === 'cli'
      ? dated.replace(/id="s-web"\s+checked(?:="checked")?/, 'id="s-web"').replace('id="s-cli"', 'id="s-cli" checked')
      : dated;
  const headers = new Headers(upstream.headers);
  headers.delete('etag');
  headers.delete('last-modified');
  // One pass with a function replacement. A string replacement expands `$&`
  // and its siblings, and a row's name is an audited site's own title; two
  // sequential passes would also let a name holding the second placeholder
  // splice the view nav inside a row.
  const filled = withLane.replace(/\{\{WEB_BOARD_(ROWS|VIEW)\}\}/g, (_match: string, which: string) =>
    which === 'ROWS' ? slice : viewNav,
  );
  return applyHeaders(
    new Response(filled, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    }),
    {
      request: opts.request,
      servedMarkdown: opts.servedMarkdown,
      pathname: opts.pathname,
      // The class is read from the request URL otherwise, which leaves the slash
      // form's filled board in HIT-1d with no tag for the board purge to clear.
      cache: { klass: 'hit-min', tag: homeTag() },
    },
  );
}

async function injectHomepageBoards(
  upstream: Response,
  env: Env,
  opts: { request: Request; servedMarkdown: boolean; pathname: string; markdown: boolean },
): Promise<Response> {
  const [body, aggregate] = await Promise.all([
    upstream.text(),
    getAggregate(env as WebCacheEnv, 'leaderboard-frontpage', SPEC_VERSION),
  ]);
  const entries = aggregate?.entries ?? [];
  // The page is dated before the rows go in, so no row text can move the day.
  let substituted = datedBoardPage(
    opts.markdown ? body : substituteTurnstileSitekey(body, env),
    opts.markdown,
    entries,
  );
  // A function replacement, because a row's name is an audited site's own title
  // and a string replacement expands `$&` and its siblings.
  substituted = substituted.replaceAll('{{WEB_BOARD_ROWS}}', () => frontpageBoardSlice(opts.markdown, entries));
  const headers = new Headers(upstream.headers);
  headers.delete('etag');
  headers.delete('last-modified');
  return applyHeaders(
    new Response(substituted, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    }),
    {
      request: opts.request,
      servedMarkdown: opts.servedMarkdown,
      pathname: opts.pathname,
      // The class is read from the request URL otherwise, which leaves a negotiated
      // /index or /index/ board in HIT-1d with no tag for the board purge to clear.
      cache: { klass: 'hit-min', tag: homeTag() },
    },
  );
}

function loopbackCachedFetch(ctx: ExecutionContext, env: Env, request: Request): Promise<Response> {
  const loopback = (ctx as { exports?: { Cached?: { fetch: (req: Request) => Response | Promise<Response> } } }).exports
    ?.Cached;
  if (loopback && typeof loopback.fetch === 'function') {
    return Promise.resolve(loopback.fetch(request));
  }
  return new Cached(ctx, env).fetch(request);
}

// Weekly web-rescore schedule; must match the string wrangler.jsonc
// deploys or the tick falls through to the unrecognized-cron branch.
const WEB_RESCORE_CRON = '0 9 * * SUN';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const started = Date.now();
    const redirected = canonicalHostRedirect(request);
    // The protocol endpoint never enters the cached entrypoint: a skip-Worker
    // HIT replays a stored GET response, and /mcp answers GET with 405.
    const response =
      redirected ??
      (isMcpProtocolPath(new URL(request.url).pathname)
        ? await serveSite(request, env, ctx)
        : answerConditional(
            request,
            await loopbackCachedFetch(ctx, env, withoutConditional(classifyGatewayRequest(request))),
            ctx,
          ));
    const page = recordPageRequest(request, response, Date.now() - started);
    if (page) countScorecardView(env, ctx, request, page);
    countServedResource(env, ctx, request, response, page);
    return withTransportSecurity(request, response);
  },

  // Cron dispatch on the controller's cron string; each schedule is
  // declared per-env in wrangler.jsonc.
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    switch (controller.cron) {
      // Weekly board rescore. The cron and the deploy hook coalesce
      // through the same single-flight helper, so a cron tick during an
      // in-flight batch no-ops instead of double-spending the audit
      // budget.
      case WEB_RESCORE_CRON:
        try {
          await startWebRescore(env as WebRescoreTriggerEnv);
        } finally {
          await runCuratedPass(env as OgVideoEnv);
        }
        return;
      case LAKE_FRESHNESS_CRON:
        // A new complete UTC day has begun, so the agent-traffic page's cached
        // figures are a day behind. The purge has its own block: a failing
        // freshness check or digest must not leave the page stale.
        try {
          try {
            await runLakeFreshnessCheck(env as LakeFreshnessEnv);
          } finally {
            await runViewsDigest(env as ViewsDigestEnv);
          }
        } finally {
          await invokeCachedPurge(ctx, [agentTrafficTag()]);
        }
        return;
      default:
        emitLog({ scope: 'scheduled' }, { error: 'unrecognized_cron', cron: controller.cron });
    }
  },

  // og-rendered: the render Worker stored a clip, so purge the page that names it.
  async queue(batch: MessageBatch<OgRenderedMessage>, _env: Env, ctx: ExecutionContext): Promise<void> {
    await handleOgRendered(batch, ctx);
  },
} satisfies ExportedHandler<Env, OgRenderedMessage>;
