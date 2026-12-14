// GET /score/<target>, /score/<target>/md, and /score/<target>/json: one
// route serves curated CLI slugs, live CLI binaries, branch-scoped runs,
// and website hosts in three representations from one envelope.
//
//   canonicalize ....... a trailing `.html` or slash is a 301 to the bare
//                        form; a percent-encoded target is a 301 to its
//                        encoded canonical form
//   split .............. the trailing `md` or `json` segment picks the
//                        representation; no extension is parsed, so a host
//                        under a TLD such as `.md` is an ordinary target
//   classify ........... the shared classifier picks the lane; a reserved
//                        name or a rejected target is a 404
//   branch ............. R2 under the `owner/repo@branch` key, else 404
//   website ............ R2 under the https key, else 404
//   cli ................ the isolate-cached registry index first (a load
//                        failure is a 503 with Retry-After): a curated slug
//                        with a scorecard serves the build-emitted asset
//                        (only status 200 counts), a curated binary alias
//                        is a 301 to its slug, anything else is an R2 live
//                        lookup, else 404
//   /json .............. checks the in-flight flag before any R2 read and
//                        answers 202 while it exists; never reads or sets
//                        the session cookie
//   bare path .......... negotiates `Accept: application/json` and
//                        `Accept: text/markdown`; `?v=` is ignored for
//                        rendering and makes the response uncacheable
//   cache class ........ named by this route for the tier it served: a
//                        curated page is HIT-1d (its JSON path-keyed), a
//                        live, branch, or website result is HIT-min under
//                        the tag its writer purges, in every representation
//
// The 404 body is one sentence, one prefilled audit link, and a
// "Did you mean?" list from the registry (CLI shapes) or the seed list
// plus the leaderboard aggregate's hosts (host shapes), never a form or a
// sitekey.

import {
  type AuditEnvelope,
  buildCliEnvelope,
  cliScoredAt,
  curatedEntryForBinary,
  hasScorecard,
  type RegistryEntryLike,
  scorePctOf,
} from '../../shared/audit-envelope';
import {
  auditPath,
  badgePath,
  badgeSlugOf,
  classifyTarget,
  type Lane,
  type Representation,
  SCORE_PREFIX,
  scoreJsonPath,
  scoreMarkdownPath,
  scorePath,
  sitePairOf,
  splitRepresentation,
  suggestTargets,
} from '../../shared/audit-routes';
import { escHtml } from '../../shared/esc-html';
import { resultAlternateLinks } from '../../shared/result-head';
import { type ReauditControl, type ResultTier, type SpineInput, shortDate } from '../../shared/result-spine';
import { clearsScoreFloor } from '../../shared/score-floor';
import { brandName, cliOgIdentity, scoreOgAlt, scoreOgEdition, scoreOgKey, scoreOgUrl } from '../../shared/score-og';
import { buildScorecardBody, buildScorecardMarkdown, toolLink } from '../../shared/scorecard-format.mjs';
import { isOwnCliTarget, type ReviewInput, scorecardReviewJsonLd } from '../../shared/scorecard-review';
import { fitDescription, headTitle } from '../../shared/search-head';
import { CANONICAL_SITE_URL } from '../../shared/site-url';
import type { TwinMeta } from '../../shared/twin-frontmatter';
import { detectResultPreference } from '../accept';
import { presentsAppSurface } from '../audit-web/app-surface';
import {
  getAggregate,
  WebCacheUnavailableError,
  getForRequest as webCacheGet,
  keyFor as webKeyFor,
} from '../audit-web/cache';
import { webEnvelope } from '../audit-web/core';
import { normalizeScorecardCategories } from '../audit-web/display';
import { inSelfZone } from '../audit-web/follow-trail';
import { loadWebAuditRegistry } from '../audit-web/registry';
import { registryCurrency } from '../audit-web/registry-currency';
import { loadWebRemediationCatalog, type WebRemediationCatalog } from '../audit-web/remediation';
import { richMarkdown } from '../audit-web/rich-text';
import { loadWebSeed, type WebSeedEntry } from '../audit-web/seed';
import { freshnessHtml, freshnessState } from '../audit-web/summary-freshness';
import type { WebSummaryInput } from '../audit-web/summary-input';
import { buildWebSummaryMarkdown } from '../audit-web/summary-markdown';
import { scoresOf, type WebScorecardShape } from '../audit-web/summary-model';
import { buildWebSummaryBody } from '../audit-web/summary-render';
import { resolveWebTarget, targetOfHost, type WebResolution } from '../audit-web/web-target';
import { applyHeaders, type CacheClassSpec, resultCacheClass } from '../headers';
import { curatedCardOf, pageClip, withOgVideo } from '../og/page-clip';
import type { OgVideoEnv } from '../og/render-request';
import {
  type CachedInstall,
  type CachedScorecard,
  CliCacheUnavailableError,
  getForRequest as cliCacheGet,
  keyFor as cliKeyFor,
} from '../score/cache';
import { readCuratedEnvelope } from '../score/core';
import { loadRegistryIndex, type RegistryIndex } from '../score/registry-lookup';
import { loadShellTemplate, substituteShell } from '../shell-template';
import { SPEC_VERSION } from '../spec-version.gen';
import { emitLog } from '../telemetry/log';
import { envelopeJsonBody } from './api';
import { readInFlight } from './inflight';

export type ResultEnv = OgVideoEnv & {
  TURNSTILE_SITEKEY?: string;
};

export type ResultDeps = {
  /** Clock for the Re-audit countdown and the host-candidate memo. */
  now?: () => number;
};

const RETRY_AFTER_SECONDS = 30;
const HOST_CANDIDATES_TTL_MS = 60_000;
const SUGGESTION_LIMIT = 5;
const REDIRECT_HEADERS = { 'Cache-Control': 'public, max-age=300' } as const;

const REAUDIT_SCRIPT = '/js/reaudit.js';

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

export async function handleResultRoute(request: Request, env: ResultEnv, deps: ResultDeps = {}): Promise<Response> {
  const denied = methodDenied(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const canonical = canonicalizeResultPathname(url.pathname);
  if (canonical !== url.pathname) {
    // A `.html` or trailing-slash form redirects only to a target the
    // route can serve; anything else is the 404 for the raw path.
    const target = splitRepresentation(canonical);
    if (target && classifyTarget(target.target).ok) return redirect(canonical);
  }

  const split = splitRepresentation(url.pathname);
  if (!split) {
    const rep = negotiate(request, trailingRepresentation(url.pathname));
    const raw = url.pathname.slice(SCORE_PREFIX.length).replace(/\/(md|json)$/, '');
    return notFound(request, env, deps, { target: decodeURIComponentSafe(raw), lane: null, rep });
  }
  const expected = pathFor(split.target, split.representation);
  if (expected !== url.pathname) return redirect(expected);
  return serveResult(request, env, deps, { target: split.target, representation: split.representation });
}

/** The representation a bare path serves: what the client asked for, or the pinned segment. */
function negotiate(request: Request, representation: Representation): Representation {
  return representation === 'html' ? detectResultPreference(request) : representation;
}

function methodDenied(request: Request): Response | null {
  if (request.method === 'GET' || request.method === 'HEAD') return null;
  return new Response('method not allowed\n', {
    status: 405,
    headers: { Allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function redirect(location: string): Response {
  return new Response(null, { status: 301, headers: { Location: location, ...REDIRECT_HEADERS } });
}

/**
 * A `www.<a>` request for a folded site: the same representation of the
 * site's own page. The answer carries the `www.<a>` page tag in the HIT-min
 * class, so a dropped fold purges it and a browser revalidates it every time;
 * the JSON representation carries the CORS header every JSON answer does.
 */
function foldRedirect(ctx: RenderContext, name: string): Response {
  const location = pathFor(name, ctx.served.representation);
  const headed = finish(ctx, new Response(null, { status: 301, headers: { Location: location } }), ctx.representation);
  // The answer has no body, and its alternates would point at pages that redirect again.
  headed.headers.delete('Link');
  headed.headers.delete('Content-Type');
  return headed;
}

/** Strip a trailing `.html` and trailing slashes so host-shaped paths never reach the assets binding's rewriting. */
function canonicalizeResultPathname(pathname: string): string {
  let out = pathname;
  while (out.length > SCORE_PREFIX.length && out.endsWith('/')) out = out.slice(0, -1);
  if (out.endsWith('.html')) out = out.slice(0, -'.html'.length);
  return out;
}

function trailingRepresentation(pathname: string): Representation {
  if (pathname.endsWith('/json')) return 'json';
  if (pathname.endsWith('/md')) return 'md';
  return 'html';
}

function pathFor(target: string, representation: Representation): string {
  if (representation === 'json') return scoreJsonPath(target);
  if (representation === 'md') return scoreMarkdownPath(target);
  return scorePath(target);
}

function decodeURIComponentSafe(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

// ---------------------------------------------------------------------------
// Lane dispatch
// ---------------------------------------------------------------------------

type Served = { target: string; representation: Representation; legacy?: boolean };

type Rendered = {
  envelope: AuditEnvelope;
  tier: ResultTier;
  spine: SpineInput;
  /** Server-rendered HTML body and markdown twin for the envelope; the twin's front matter names the page. */
  html: () => Promise<string>;
  markdown: (page: TwinMeta) => Promise<string>;
  /** The page's `<meta name="robots">` equivalent. */
  noindex: boolean;
  /** What the page's Review would rate; read only for the HTML page, and absent on a lane that rates nothing. */
  reviewSubject?: () => Promise<ReviewSubject | null>;
};

type ReviewSubject = Pick<ReviewInput, 'headline' | 'own' | 'item'>;

async function serveResult(request: Request, env: ResultEnv, deps: ResultDeps, served: Served): Promise<Response> {
  const url = new URL(request.url);
  const negotiated = served.representation === 'html';
  const representation = negotiate(request, served.representation);
  const classified = classifyTarget(served.target);
  if (!classified.ok) {
    return notFound(request, env, deps, {
      target: served.target,
      lane: null,
      rep: representation,
      legacy: served.legacy,
    });
  }
  // A form the classifier normalizes (case, whitespace) has one canonical page.
  if (!served.legacy && classified.target !== served.target) {
    return redirect(pathFor(classified.target, served.representation));
  }
  const ctx: RenderContext = {
    request,
    env,
    deps,
    url,
    served,
    lane: classified.lane,
    representation,
    negotiated,
    origin: url.origin,
  };

  if (classified.lane === 'web') return serveWeb(ctx, classified.target);
  if (classified.kind === 'cli-branch') return serveBranch(ctx, classified.target, classified.branch);
  return serveCli(ctx, classified.target);
}

type RenderContext = {
  request: Request;
  env: ResultEnv;
  deps: ResultDeps;
  url: URL;
  served: Served;
  lane: Lane;
  representation: Representation;
  /** True when the bare path chose the representation from `Accept`. */
  negotiated: boolean;
  origin: string;
};

async function serveWeb(ctx: RenderContext, host: string): Promise<Response> {
  const requested = targetOfHost(host);
  let resolution: WebResolution;
  try {
    resolution = await resolveWebTarget(ctx.env, requested, 'strict');
  } catch (err) {
    // A read that failed is not an audit that never ran. Saying "no audit
    // exists" here retires a URL the sitemap and the board both advertise.
    // The resolver reads the bare host's record, so that is the one that failed.
    if (err instanceof WebCacheUnavailableError) return cacheUnavailable(ctx, sitePairOf(host)?.apex ?? host);
    throw err;
  }
  if (resolution.target.host !== host) return foldRedirect(ctx, resolution.target.host);
  let record: Awaited<ReturnType<typeof webCacheGet>>;
  try {
    const inFlight = await inFlightResponse(ctx, 'web', host);
    if (inFlight) return inFlight;
    record = await webCacheGet(ctx.env, await webKeyFor(requested.canonical, SPEC_VERSION));
  } catch (err) {
    if (err instanceof WebCacheUnavailableError) return cacheUnavailable(ctx, host);
    throw err;
  }
  if (!record) return (await curatedTwinRedirect(ctx, host)) ?? missing(ctx, host, 'web');

  const envelope = await webEnvelope(ctx.env, { tier: 'cache', host, record, origin: ctx.origin });
  const now = ctx.deps.now?.() ?? Date.now();
  const state = freshnessState(envelope.freshness, now);
  const refreshAfter = envelope.freshness.refresh_after;
  const control: ReauditControl = refreshAfter
    ? { kind: 'countdown', target: host, refreshAfter, secondsLeft: Math.ceil((Date.parse(refreshAfter) - now) / 1000) }
    : { kind: 'refresh', target: host, lane: 'web' };
  const spine: SpineInput = {
    target: host,
    lane: 'web',
    tier: 'cache',
    freshnessHtml: `<span data-web-audit-freshness>${freshnessHtml(state)}</span>`,
    linked: true,
    control,
  };
  const currentRegistry = envelope.current_registry_fingerprint;
  const recordedRegistry = (record.scorecard as { registry_fingerprint?: unknown } | null)?.registry_fingerprint;
  const currency = currentRegistry === undefined ? undefined : registryCurrency(recordedRegistry, currentRegistry);
  // A seeded host's page is indexable; an on-demand host's page is once its
  // headline score reaches the floor. The same seed entry names the page.
  const seedEntry = await seedEntryFor(ctx.env, host);
  const targetUrl = (record.scorecard as { tool?: { url?: string } } | null)?.tool?.url ?? record.target_url;
  const summaryInput = async (): Promise<WebSummaryInput> => {
    const [remediationLoad, registryLoad] = await Promise.allSettled([
      loadWebRemediationCatalog(ctx.env),
      loadWebAuditRegistry(ctx.env),
    ]);
    const remediation: WebRemediationCatalog = remediationLoad.status === 'fulfilled' ? remediationLoad.value : {};
    let normalized: unknown = record.scorecard;
    if (registryLoad.status === 'fulfilled') {
      try {
        normalized = normalizeScorecardCategories(record.scorecard, registryLoad.value);
      } catch {
        normalized = record.scorecard;
      }
    }
    return {
      scorecard: normalized as WebSummaryInput['scorecard'],
      domain: host,
      name: seedEntry?.name,
      seeded: seedEntry !== undefined,
      targetUrl,
      remediation,
      registry: registryLoad.status === 'fulfilled' ? registryLoad.value : undefined,
      origin: ctx.origin,
      freshness: envelope.freshness,
      now,
      spine,
      links: { scorecard: envelope.scorecard_url, markdown: envelope.markdown_url, json: envelope.json_url },
      registryCurrency: currency,
    };
  };
  return respond(ctx, {
    envelope,
    tier: 'cache',
    spine,
    noindex: webPageNoindex(seedEntry !== undefined, record.scorecard),
    // Rated as a WebApplication only where the audit found an API, an MCP server, or a sign-in surface.
    reviewSubject: async () => {
      const registry = await loadWebAuditRegistry(ctx.env).catch(() => null);
      if (!presentsAppSurface(record.scorecard, registry)) return null;
      return {
        headline: webHeadline(record.scorecard),
        own: inSelfZone(new URL(`https://${host}/`).hostname),
        item: { lane: 'web', name: seedEntry?.name ?? host, url: targetUrl },
      };
    },
    html: async () => buildWebSummaryBody(await summaryInput()),
    markdown: async (page) => buildWebSummaryMarkdown({ ...(await summaryInput()), page }),
  });
}

/** A website page's headline, read through the function the page prints it with. */
function webHeadline(scorecard: unknown): unknown {
  return typeof scorecard === 'object' && scorecard !== null ? scoresOf(scorecard as WebScorecardShape).relative : 0;
}

/**
 * A page showing 70 is indexable and one showing 69 is not. A score that is
 * not a number fails closed.
 */
function webPageNoindex(seeded: boolean, scorecard: unknown): boolean {
  if (seeded) return false;
  return !clearsScoreFloor(webHeadline(scorecard));
}

async function serveBranch(ctx: RenderContext, target: string, branch: string): Promise<Response> {
  const inFlight = await inFlightResponse(ctx, 'cli', target);
  if (inFlight) return inFlight;
  const registry = await registryOrNull(ctx.env);
  const record = await readCliRecord(ctx, target);
  if (record instanceof Response) return record;
  const sourceSha = (record as { source_sha?: unknown }).source_sha;
  const envelope = buildCliEnvelope({
    tier: 'cache',
    target,
    record,
    registry: registry ?? { by_slug: {} },
    origin: ctx.origin,
    sourceSha: typeof sourceSha === 'string' ? sourceSha : undefined,
  });
  const date = shortDate(cliScoredAt(record));
  const sha = envelope.source_sha ? envelope.source_sha.slice(0, 7) : null;
  const scored = sha ? `Scored at <code>${escHtml(sha)}</code>` : 'Scored';
  const freshness = `${scored}${date ? ` on ${escHtml(date)}` : ''}. Re-audit runs a fresh audit.`;
  // Only a repo's default branch is indexable, and a record that does not
  // name it stays out of the index.
  const noindex = !earnedBadge(record) || record.default_branch !== branch;
  return respondCli(ctx, envelope, record, noindex, {
    target,
    lane: 'cli',
    tier: 'cache',
    freshnessHtml: freshness,
    linked: true,
    control: { kind: 'refresh', target, lane: 'cli' },
  });
}

async function serveCli(ctx: RenderContext, target: string): Promise<Response> {
  let registry: RegistryIndex;
  try {
    registry = await loadRegistryIndex(ctx.env);
  } catch {
    return unavailable(ctx);
  }
  const slugEntry = Object.hasOwn(registry.by_slug, target) ? registry.by_slug[target] : undefined;
  if (hasScorecard(slugEntry)) {
    const curated = await serveCurated(ctx, slugEntry);
    if (curated) return curated;
  }
  const alias = curatedEntryForBinary(target, registry);
  if (hasScorecard(alias) && alias.name !== target) return redirect(pathFor(alias.name, ctx.served.representation));

  const inFlight = await inFlightResponse(ctx, 'cli', target);
  if (inFlight) return inFlight;
  const record = await readCliRecord(ctx, target);
  if (record instanceof Response) return record;
  const envelope = buildCliEnvelope({ tier: 'cache', target, record, registry, origin: ctx.origin });
  const date = shortDate(cliScoredAt(record));
  const version = record.tool_version ? `v${escHtml(record.tool_version)}` : '';
  const freshness = `Scored${version ? ` ${version}` : ''}${date ? ` on ${escHtml(date)}` : ''}. Re-audit runs a fresh audit.`;
  const noindex = !earnedBadge(record);
  return respondCli(ctx, envelope, record, noindex, {
    target,
    lane: 'cli',
    tier: 'cache',
    freshnessHtml: freshness,
    linked: true,
    control: { kind: 'refresh', target, lane: 'cli' },
  });
}

/** The stored CLI record, or the response for one that is missing or could not be read. */
async function readCliRecord(ctx: RenderContext, target: string): Promise<CachedScorecard | Response> {
  let record: CachedScorecard | null;
  try {
    record = await cliCacheGet(ctx.env, cliKeyFor(target, SPEC_VERSION));
  } catch (err) {
    if (err instanceof CliCacheUnavailableError) return cacheUnavailable(ctx, target);
    throw err;
  }
  return record ?? missing(ctx, target, 'cli');
}

/** The same field that decides whether the page offers the badge embed. */
function earnedBadge(record: { scorecard: unknown }): boolean {
  return (record.scorecard as { badge?: { eligible?: boolean } }).badge?.eligible === true;
}

async function seedEntryFor(env: ResultEnv, host: string): Promise<WebSeedEntry | undefined> {
  try {
    return (await loadWebSeed(env)).find((entry) => entry.domain === host);
  } catch {
    return undefined;
  }
}

/**
 * `/badge/<binary>.svg` 301s to the canonical `/badge/<name>.svg`, the same
 * curated-slug aliasing `/score/<binary>` already performs.
 *
 * The build emits a badge per registry `name` and reaps anything else, while
 * `anc` builds its embed snippet from the name it was invoked with: `anc audit
 * --command rg` prints `/badge/rg.svg`, so a reader who copies the snippet the
 * tool printed got a 404 image beside a working link. Redirecting keeps one
 * canonical SVG rather than emitting the bytes twice, and image clients
 * (GitHub's camo proxy included) follow a 301.
 *
 * Returns null for everything this route does not own, so a canonical slug is
 * served by the asset binding and an unknown one still 404s there rather than
 * resolving to some other tool's badge.
 */
export async function badgeAliasRedirect(pathname: string, env: ResultEnv): Promise<Response | null> {
  const slug = badgeSlugOf(pathname);
  if (!slug) return null;
  const registry = await registryOrNull(env);
  if (!registry) return null;
  if (Object.hasOwn(registry.by_slug, slug)) return null;
  const alias = curatedEntryForBinary(slug, registry);
  if (!hasScorecard(alias) || alias.name === slug) return null;
  return redirect(badgePath(alias.name));
}

/**
 * `/score/<cli>.md` parses as the website `<cli>.md`, and crawlers request it
 * for a curated CLI's markdown twin. With no website audit stored for that
 * host, a curated CLI by that name or binary alias is the document the path
 * names. The bare path only: its `/md` and `/json` forms name a website.
 */
async function curatedTwinRedirect(ctx: RenderContext, host: string): Promise<Response | null> {
  if (!ctx.negotiated || ctx.served.legacy || !host.endsWith('.md')) return null;
  const registry = await registryOrNull(ctx.env);
  if (!registry) return null;
  const stem = host.slice(0, -'.md'.length);
  const slugEntry = Object.hasOwn(registry.by_slug, stem) ? registry.by_slug[stem] : undefined;
  const entry = hasScorecard(slugEntry) ? slugEntry : curatedEntryForBinary(stem, registry);
  return hasScorecard(entry) ? redirect(scoreMarkdownPath(entry.name)) : null;
}

async function registryOrNull(env: ResultEnv): Promise<RegistryIndex | null> {
  try {
    return await loadRegistryIndex(env);
  } catch {
    return null;
  }
}

/** A curated slug serves the build-emitted asset; anything but a 200 is not a hit. */
async function serveCurated(ctx: RenderContext, entry: RegistryEntryLike): Promise<Response | null> {
  // The binding's html_handling serves `<slug>.html` at the extensionless
  // path and answers the `.html` form with a redirect; ask the way a browser does.
  if (ctx.representation === 'json') {
    const envelope = await readCuratedEnvelope(ctx.env, entry, ctx.origin);
    if (!envelope) return null;
    return finish(ctx, jsonResponse(envelopeJsonBody(envelope)), 'json', { curated: true });
  }
  const suffix = ctx.representation === 'md' ? '.md' : '';
  const asset = await ctx.env.ASSETS.fetch(new Request(`https://assets.internal${scorePath(entry.name)}${suffix}`));
  if (asset.status !== 200) return null;
  const built = await asset.text();
  if (ctx.representation === 'md') {
    return finish(ctx, new Response(built, { status: 200 }), 'md', { curated: true });
  }
  const card = curatedCardOf(built);
  const clip = card ? await pageClip(ctx.env, card.target, card.key) : { metaHtml: '', headers: {} };
  const headers = { 'content-type': 'text/html; charset=utf-8', ...clip.headers };
  return finish(ctx, new Response(withOgVideo(built, clip.metaHtml), { status: 200, headers }), 'html', {
    curated: true,
  });
}

async function inFlightResponse(ctx: RenderContext, lane: Lane, target: string): Promise<Response | null> {
  if (ctx.representation !== 'json') return null;
  const flag = await readInFlight(ctx.env, lane, target);
  if (!flag) return null;
  return new Response(JSON.stringify({ in_progress: true, started_at: flag.started_at }), {
    status: 202,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'cloudflare-cdn-cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'x-robots-tag': 'noindex',
    },
  });
}

function unavailable(ctx: RenderContext): Response {
  const body =
    ctx.representation === 'json'
      ? JSON.stringify({ error: { code: 'service_misconfigured', message: 'The registry index is unavailable.' } })
      : 'The registry index is unavailable; try again shortly.\n';
  const headers: Record<string, string> = { 'retry-after': String(RETRY_AFTER_SECONDS) };
  if (ctx.representation === 'html') headers['content-type'] = 'text/plain; charset=utf-8';
  return finish(ctx, new Response(body, { status: 503, headers }), ctx.representation);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

async function respondCli(
  ctx: RenderContext,
  envelope: AuditEnvelope,
  record: {
    tool_version: string;
    anc_version: string;
    spec_version: string;
    install?: CachedInstall;
    scorecard: unknown;
  },
  noindex: boolean,
  spine: SpineInput,
): Promise<Response> {
  const scorecard = record.scorecard as Parameters<typeof buildScorecardBody>[1];
  const tool = {
    name: (scorecard as { tool?: { name?: string } }).tool?.name ?? spine.target,
    binary: (scorecard as { tool?: { binary?: string } }).tool?.binary ?? spine.target,
    ...(record.install ? { packageRef: record.install } : {}),
  };
  const links = { scorecard: envelope.scorecard_url, markdown: envelope.markdown_url, json: envelope.json_url };
  return respond(ctx, {
    envelope,
    tier: 'cache',
    spine,
    noindex,
    reviewSubject: async () => ({
      headline: scorePctOf(record.scorecard),
      own: isOwnCliTarget(spine.target, record.install?.package),
      item: { lane: 'cli', name: tool.name, url: toolLink(tool)?.url ?? null },
    }),
    html: async () => buildScorecardBody(tool, scorecard, { version: record.tool_version, spine }),
    markdown: async (page) =>
      buildScorecardMarkdown(tool, scorecard, {
        page,
        version: record.tool_version,
        baseUrl: ctx.origin,
        links,
        lane: 'cli',
        tier: 'cache',
      }),
  });
}

async function respond(ctx: RenderContext, rendered: Rendered): Promise<Response> {
  const { representation } = ctx;
  const noindex = rendered.noindex;
  if (representation === 'json') {
    return finish(ctx, jsonResponse(envelopeJsonBody(rendered.envelope), noindex), 'json', { noindex });
  }
  const { target, lane } = rendered.spine;
  const pct = rendered.envelope.score_pct;
  const title = `${target} — ${lane === 'web' ? 'Agent-Readiness Audit' : 'Agent-Native Scorecard'}`;
  const verdict =
    lane === 'web'
      ? `${pct ?? 0}% for agent-readiness against the agentnative web audit (spec ${rendered.envelope.spec_version}).`
      : `${pct ?? 0}% against the agent-native CLI standard (spec ${rendered.envelope.spec_version}).`;
  const description = fitDescription(`${target} scored ${verdict}`, `Scored ${verdict}`);
  // Everything the page shows comes from this one scoring, so its day dates the page.
  const dateModified = shortDate(rendered.envelope.freshness.scored_at);
  if (representation === 'md') {
    const page = { title, description, url: `${CANONICAL_SITE_URL}${scorePath(target)}`, dateModified };
    return finish(ctx, new Response(await rendered.markdown(page), { status: 200 }), 'md', { noindex });
  }
  let template: string;
  try {
    template = await loadShellTemplate(ctx.env);
  } catch (err) {
    return new Response(`shell template unavailable: ${err instanceof Error ? err.message : String(err)}`, {
      status: 500,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const body = `${await rendered.html()}${controlAssets(ctx, rendered.spine)}`;
  const scorePct = typeof pct === 'number' ? pct : null;
  const friendly = lane === 'web' ? ((await seedEntryFor(ctx.env, target))?.name ?? null) : null;
  const tool = (rendered.envelope.scorecard as { tool?: { name?: string; binary?: string } } | null)?.tool;
  const identity = lane === 'web' ? brandName(target, friendly) : cliOgIdentity(target, tool);
  const edition = scoreOgEdition({
    lane,
    scoredAt: rendered.envelope.freshness.scored_at,
    toolVersion: rendered.envelope.tool_version,
    sourceSha: rendered.envelope.source_sha,
  });
  const ogKey = scoreOgKey({ scorePct, specVersion: rendered.envelope.spec_version, edition });
  const clip = await pageClip(ctx.env, target, ogKey);
  const subject = (await rendered.reviewSubject?.()) ?? null;
  const review = subject && scorecardReviewJsonLd({ ...subject, indexable: !noindex, auditDay: dateModified });
  const html = substituteShell(template, {
    title,
    headTitle: headTitle(title, target),
    description,
    canonicalPath: scorePath(target),
    breadcrumb: target,
    markdownTwinPath: scoreMarkdownPath(target),
    body,
    alternatesHtml: resultAlternateLinks(target),
    ogImage: scoreOgUrl(CANONICAL_SITE_URL, target, ogKey),
    ogImageAlt: scoreOgAlt({ name: identity.name, lane, scorePct, specVersion: rendered.envelope.spec_version }),
    ogVideoHtml: clip.metaHtml,
    dateModified,
    lane,
    review,
  });
  return finish(
    ctx,
    new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...clip.headers } }),
    'html',
    {
      noindex,
    },
  );
}

/** The sitekey meta and the control's script ship only on pages that carry the control. */
function controlAssets(ctx: RenderContext, spine: SpineInput): string {
  if (!spine.control) return '';
  const sitekey = escHtml(ctx.env.TURNSTILE_SITEKEY ?? '');
  return `\n<meta name="turnstile-sitekey" content="${sitekey}" />\n<script defer src="${REAUDIT_SCRIPT}"></script>`;
}

function jsonResponse(body: Record<string, unknown>, noindex = false): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: noindex ? { 'x-robots-tag': 'noindex' } : {} });
}

/**
 * Apply the site header policy for the representation actually served,
 * keyed by the request path so pinned twins carry no Vary and the bare
 * path does, with the cache class this route knows and the path cannot:
 * a curated page is bake-at-build, a live result is HIT-min under its
 * purge tag. A `?v=` query makes the response uncacheable. A JSON
 * response never carries a cookie.
 */
function finish(
  ctx: RenderContext,
  response: Response,
  representation: Representation,
  opts: { noindex?: boolean; curated?: boolean } = {},
): Response {
  const servedMarkdown = representation === 'md';
  const servedJson = representation === 'json';
  const cache: CacheClassSpec = ctx.url.searchParams.has('v')
    ? { klass: 'miss' }
    : resultCacheClass({ curated: opts.curated === true, lane: ctx.lane, target: ctx.served.target, representation });
  const headed = applyHeaders(response, {
    request: ctx.request,
    servedMarkdown,
    servedJson,
    pathname: scorePath(ctx.served.target),
    cache,
  });
  if (opts.noindex) headed.headers.set('X-Robots-Tag', 'noindex');
  if (ctx.negotiated) headed.headers.set('Vary', 'Accept, User-Agent');
  headed.headers.delete('Set-Cookie');
  return headed;
}

// ---------------------------------------------------------------------------
// 404: one sentence, one prefilled audit link, a "Did you mean?" list.
// ---------------------------------------------------------------------------

type NotFoundInput = { target: string; lane: Lane | null; rep: Representation; legacy?: boolean };

// A healthy candidate list holds for the minute; a degraded one (no
// aggregate) is retried sooner so an R2 blip does not pin seed-only lists.
const HOST_CANDIDATES_DEGRADED_TTL_MS = 10_000;
let hostCandidatesMemo: { at: number; ttl: number; hosts: string[]; env: ResultEnv } | null = null;
let aggregateWarned = false;

/** Test-only: drop the host-candidate memo. */
export function _resetResultCaches(): void {
  hostCandidatesMemo = null;
  aggregateWarned = false;
}

async function cliCandidates(env: ResultEnv): Promise<string[]> {
  const registry = await registryOrNull(env);
  if (!registry) return [];
  const names = new Set<string>();
  for (const entry of Object.values(registry.by_slug)) {
    if (!hasScorecard(entry)) continue;
    names.add(entry.name);
    if (entry.binary) names.add(entry.binary);
  }
  return [...names];
}

/** Seeded hosts plus the leaderboard aggregate's hosts, memoized for a minute; a null aggregate degrades to seed-only. */
async function hostCandidates(env: ResultEnv, now: number): Promise<string[]> {
  if (hostCandidatesMemo && hostCandidatesMemo.env === env && now - hostCandidatesMemo.at < hostCandidatesMemo.ttl) {
    return hostCandidatesMemo.hosts;
  }
  const hosts = new Set<string>();
  try {
    for (const entry of await loadWebSeed(env)) hosts.add(entry.domain);
  } catch {
    // A missing seed leaves the aggregate as the only source.
  }
  const aggregate = await getAggregate(env, 'leaderboard', SPEC_VERSION);
  if (aggregate) {
    for (const entry of aggregate.entries) hosts.add(entry.domain);
  } else if (!aggregateWarned) {
    aggregateWarned = true;
    emitLog({ scope: 'audit.result' }, { outcome: 'aggregate_unavailable', fallback: 'seed_only' }, { level: 'warn' });
  }
  const ttl = aggregate ? HOST_CANDIDATES_TTL_MS : HOST_CANDIDATES_DEGRADED_TTL_MS;
  hostCandidatesMemo = { at: now, ttl, hosts: [...hosts], env };
  return hostCandidatesMemo.hosts;
}

async function suggestionsFor(env: ResultEnv, deps: ResultDeps, target: string, lane: Lane | null): Promise<string[]> {
  if (!target || !lane) return [];
  const candidates = lane === 'web' ? await hostCandidates(env, deps.now?.() ?? Date.now()) : await cliCandidates(env);
  return suggestTargets(target, candidates, { limit: SUGGESTION_LIMIT });
}

/**
 * The scorecard exists as far as anyone can tell; storage just could not be
 * read. A 503 with `Retry-After` keeps the URL alive: a crawler holds the page
 * it already has rather than dropping one the sitemap advertises, and a reader
 * is told to come back rather than invited to re-run an audit already there.
 */
function cacheUnavailable(ctx: RenderContext, target: string): Response {
  const message = `The scorecard for ${target} could not be read right now. It has not been removed; try again shortly.`;
  const body =
    ctx.representation === 'json' ? JSON.stringify({ error: { code: 'cache_unavailable', message } }) : `${message}\n`;
  const headers: Record<string, string> = { 'retry-after': String(RETRY_AFTER_SECONDS) };
  if (ctx.representation === 'html') headers['content-type'] = 'text/plain; charset=utf-8';
  return finish(ctx, new Response(body, { status: 503, headers }), ctx.representation);
}

function missing(ctx: RenderContext, target: string, lane: Lane): Promise<Response> {
  return notFound(ctx.request, ctx.env, ctx.deps, { target, lane, rep: ctx.representation, legacy: ctx.served.legacy });
}

async function notFound(request: Request, env: ResultEnv, deps: ResultDeps, input: NotFoundInput): Promise<Response> {
  const { origin, pathname } = new URL(request.url);
  const audit = auditPath(input.lane ? { lane: input.lane, target: input.target } : { target: input.target });
  const suggestions = await suggestionsFor(env, deps, input.target, input.lane);
  const message = `No audit exists for ${input.target} yet.`;
  const opts = { request, pathname, servedMarkdown: input.rep === 'md', servedJson: input.rep === 'json' };

  if (input.rep === 'json') {
    const body = {
      error: { code: 'not_found', message },
      audit_url: `${origin}${audit}`,
      suggestions: suggestions.map((s) => ({ target: s, scorecard_url: `${origin}${scorePath(s)}` })),
    };
    return applyHeaders(new Response(JSON.stringify(body), { status: 404 }), opts);
  }
  if (input.rep === 'md') {
    const code = richMarkdown([{ code: input.target }]);
    const lines = [`# No audit exists for ${code} yet.`, '', `Start one: [Audit ${code}](${origin}${audit})`, ''];
    if (suggestions.length > 0) {
      lines.push('## Did you mean?', '', ...suggestions.map((s) => `- [${s}](${origin}${scorePath(s)})`), '');
    }
    return applyHeaders(new Response(lines.join('\n'), { status: 404 }), opts);
  }
  const did =
    suggestions.length > 0
      ? `\n<section class="result-suggest"><h2>Did you mean?</h2><ul>${suggestions
          .map((s) => `<li><a href="${escHtml(scorePath(s))}">${escHtml(s)}</a></li>`)
          .join('')}</ul></section>`
      : '';
  const body = `<article class="container scorecard-page result-missing">
<header class="result-spine"><h1 class="result-spine__title">No audit exists for <code>${escHtml(input.target)}</code> yet.</h1>
<p class="live-score-summary__meta"><a class="btn btn--primary" href="${escHtml(audit)}">Audit <code>${escHtml(input.target)}</code></a></p></header>${did}
</article>`;
  let template: string;
  try {
    template = await loadShellTemplate(env);
  } catch (err) {
    return new Response(`shell template unavailable: ${err instanceof Error ? err.message : String(err)}`, {
      status: 500,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const html = substituteShell(template, {
    title: 'Not audited yet',
    description: message,
    canonicalPath: pathname,
    breadcrumb: input.target,
    markdownTwinPath: input.legacy ? undefined : `${pathname}/md`,
    body,
    alternatesHtml: '',
    lane: input.lane,
  });
  return applyHeaders(
    new Response(html, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } }),
    opts,
  );
}
