import {
  isAuditPath,
  isHitMinPath,
  isAlwaysMissPath as isProgressPath,
  isScorePath,
  type Lane,
  type Representation,
  scoreJsonPath,
  scoreMarkdownPath,
  splitRepresentation,
} from '../shared/audit-routes';
import { MCP_DISCOVERY_DOCUMENTS } from '../shared/mcp-discovery';
import { SITE_OG_IMAGE_VERSIONED_RE } from '../shared/og-card';
import {
  isSkillArchivePath,
  isSkillVersionPointerPath,
  SKILL_ARCHIVE_MEDIA_TYPE,
} from '../shared/skill-package-routes';
import { homeTag, resultTag } from './audit-web/hit-min-tags';

// Response-header policy for the agentnative-site Worker.
//
// Contract (docs/DESIGN.md §3.4):
//
//   HTML responses         Link: </p<n>.md>; rel="alternate"; type="text/markdown"
//                          X-Llms-Txt: /llms.txt
//                          Vary: Accept, User-Agent  (extensionless URLs only)
//
//   Markdown responses     Content-Type: text/markdown; charset=utf-8
//                          X-Robots-Tag: noindex
//                          Vary: Accept, User-Agent  (extensionless URLs only)
//                          Explicit `.md` is one representation: no Vary.
//
//   Result pages          Link: </score/<t>/md>; rel="alternate"; type="text/markdown",
//   (/score/<t>, its        </score/<t>/json>; rel="alternate"; type="application/json"
//   twin, negotiated md)  on the HTML page and both markdown forms, byte-equal
//                          to the page's <head> alternates. JSON carries none.
//
//   Validators            A Worker-built 200 markdown response or result
//   (validators.ts)       JSON without no-store: ETag "<32 hex of
//                          SHA-256(body)>", set in serveSite. HTML: none.
//                          Static assets keep the binding's tag. The
//                          gateway strips If-None-Match before the cache
//                          and answers a match with 304. No Last-Modified.
//
//   Every https response  Strict-Transport-Security: max-age=31536000
//   but loopback          (no includeSubDomains, no preload)
//   (gateway fetch)
//
//   Cache classes (P4). applyHeaders is the only writer of Cache-Tag and
//   class TTL. Upstream Cache-Tag is discarded. A route that knows more
//   than the path does (the result route: a curated slug vs a live binary)
//   passes the class it served in `cache`; a 4xx/5xx or an always-MISS
//   path is MISS regardless.
//
//   HIT-1d (bake-at-build HTML/markdown,  Cache-Control: public, max-age=300,
//   curated /score/<slug> pages, bare     stale-while-revalidate=60
//   /audit, the web-audit version signal) (no s-maxage — that re-arms the
//                                         custom-domain zone HIT that stripped
//                                         Vary)
//                                         Cloudflare-CDN-Cache-Control:
//                                         public, max-age=86400
//                                         Cache-Tag: cli:{slug} on a curated
//                                         result page and its twin;
//                                         agent-traffic on the traffic
//                                         page, whose figures the 06:00 cron
//                                         purges once a new day is complete
//
//   HIT-min (live boards and results)     Cache-Control: public, max-age=0,
//                                         must-revalidate
//                                         Cloudflare-CDN-Cache-Control:
//                                         public, max-age=300
//                                         Cache-Tag: home | web | web:{host}
//                                         | cli:{target}
//                                         /, /index.md, /cli, /cli.md,
//                                         /scorecards* carry `home` from
//                                         the path; /web* is
//                                         tagged by its route; a live or
//                                         website /score/<target> is tagged
//                                         by the result route in all three
//                                         representations. /audit with a
//                                         query is HIT-min with no tag so a
//                                         prefill hop never mints a day-long
//                                         edge key.
//
//   MISS                                  Cache-Control: no-store
//                                         Cloudflare-CDN-Cache-Control: no-store
//                                         (status >= 400; the progress page;
//                                         a served MISS class such as a
//                                         `?v=` result fetch)
//
//   Path-keyed files (.json, .svg, .txt,  Cache-Control: public, max-age=300,
//   .xml, …; curated /score/<slug>/json)  s-maxage=86400, stale-while-revalidate=60
//                                         No Vary. No Cloudflare-CDN-Cache-Control.
//
//   Hashed assets                         Cache-Control: public, max-age=31536000,
//   (/fonts/*, /og-image-<hash>.png)      immutable
//
//   JSON responses         Content-Type: application/json; charset=utf-8
//   (.json, /score/<t>/json, Access-Control-Allow-Origin: *
//   negotiated JSON)       X-Robots-Tag: noindex
//                          (No Link rel=alternate, no X-Llms-Txt — JSON is
//                          the machine form. Detected by URL extension or
//                          the caller's `servedJson`.)
//
//   SVG responses (.svg)   Content-Type: image/svg+xml; charset=utf-8
//                          Access-Control-Allow-Origin: *
//                          CORS is the functional requirement: the badge
//                          surface (/badge/<tool>.svg) is meant to be
//                          embedded in third-party READMEs cross-origin.
//
//   Skill archive          Content-Type: application/gzip, no Content-Encoding
//   (/.well-known/agent-   Access-Control-Allow-Origin: *
//   skills/agent-native-   X-Robots-Tag: noindex
//   cli/<version>.tar.gz)  Cache-Control: public, max-age=31536000, immutable
//                          (One representation: no Link rel=alternate, no
//                          X-Llms-Txt, no Vary.)
//
//   Skill version pointer  Content-Type: text/plain; charset=utf-8
//   (…/agent-native-cli/   Access-Control-Allow-Origin: *, X-Robots-Tag: noindex
//   VERSION)               Path-keyed short cache, never rewritten to a twin.
//
//   Staging guard          X-Robots-Tag: noindex on every response whose
//                          Host ends with `.workers.dev`. Added LAST so it
//                          composes with the markdown branch (both set
//                          noindex; last write wins, same value either way).

// HIT-1d negotiated: browser TTL without s-maxage. s-maxage on Cache-Control
// re-arms the custom-domain zone HIT that stored the Worker response and
// dropped Vary. Edge freshness is Cloudflare-CDN-Cache-Control only.
const HIT_1D_BROWSER = 'public, max-age=300, stale-while-revalidate=60';
const HIT_1D_CDN = 'public, max-age=86400';
// HIT-min: browsers revalidate so a tag purge is visible on the next
// navigation. Edge stores for 300s. Do not use Cache-Control: no-store
// here — Workers Caching fills from a cacheable Cache-Control.
const HIT_MIN_BROWSER = 'public, max-age=0, must-revalidate';
const HIT_MIN_CDN = 'public, max-age=300';
const MISS_CACHE = 'no-store';
const SHORT_CACHE = 'public, max-age=300, s-maxage=86400, stale-while-revalidate=60';
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

// Machine-surface discovery advertised on the site root via the Link header
// (RFC 8288), so an agent reading only response headers finds these without
// parsing HTML or probing /.well-known: service-desc/doc/meta are the RFC 8631
// trio (machine description, human doc, service context), api-catalog is the
// RFC 9727 index. Targets mirror the served /.well-known/api-catalog linkset.
const ROOT_DISCOVERY_LINKS = [
  '</.well-known/api-catalog>; rel="api-catalog"',
  ...MCP_DISCOVERY_DOCUMENTS.map((d) => `<${d.path}>; rel="${d.rel}"; type="${d.type}"`),
  '</mcp-skill>; rel="service-doc"',
  '</.well-known/ai.txt>; rel="service-meta"',
].join(', ');

// Content-Security-Policy for HTML responses. CSP is required to allow
// Cloudflare Turnstile's invisible widget script + iframe + siteverify
// XHR on the homepage form, while keeping the rest of the site locked
// down. Three directives MUST include `challenges.cloudflare.com` or
// Turnstile breaks silently:
//   - script-src  (lazy-loaded api.js)
//   - frame-src   (invisible widget iframe)
//   - connect-src (token exchange XHR)
//
// CF Web Analytics adds `static.cloudflareinsights.com` to script-src
// (the beacon script is auto-injected by the CF edge into HTML responses
// when Web Analytics is enabled at the zone level) and
// `cloudflareinsights.com` to connect-src (the beacon POSTs real-user
// metrics back to a CF endpoint). Both must be present or the beacon
// silently drops field Core Web Vitals.
//
// `'unsafe-inline'` is required for:
//   - script-src: shell.mjs inlines the theme-init bootstrap (`<script>${themeInit}</script>`)
//                 so dark/light mode is set BEFORE first paint, no FOUC.
//   - style-src:  Shiki emits inline `style="color: #..."` on every code-block
//                 token (the dual-theme bridge in DESIGN.md §4.6 depends on it).
//
// img-src includes `data:` for inline SVG icons; font-src `'self'` because
// the woff2 files self-host from /fonts/. base-uri + form-action + object-src
// lock down classic exfil/click-jack vectors that no part of this site needs.
//
// Applied to every HTML response (not just /), so a CSP regression test
// hitting any page surfaces drift on every directive.
// style-src + font-src include the Google Fonts origins because the
// Turnstile widget bootstrap injects `<link rel=stylesheet
// href="https://fonts.googleapis.com/css?family=Lato...">` into the
// host document even when the sitekey is configured as Invisible mode
// in the CF dashboard (defensive UI prep in case the challenge elevates).
// The CSS file in turn loads font files from fonts.gstatic.com.
const CSP_HTML =
  "default-src 'self'; " +
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com; " +
  'frame-src https://challenges.cloudflare.com; ' +
  "connect-src 'self' https://challenges.cloudflare.com https://cloudflareinsights.com; " +
  "img-src 'self' data:; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com; " +
  "base-uri 'self'; " +
  "form-action 'self'; " +
  "object-src 'none'; " +
  "frame-ancestors 'self'";

export type CacheClass = 'hit-1d' | 'hit-min' | 'miss' | 'short' | 'immutable';

/** A cache class with the HIT-min purge tag it carries, when it carries one. */
export type CacheClassSpec = { klass: CacheClass; tag?: string };

export interface ApplyHeadersOptions {
  request: Request;
  servedMarkdown: boolean;
  /** True when the body is the JSON result envelope, whatever the path says. */
  servedJson?: boolean;
  pathname: string;
  /**
   * The class the route served, for routes where the path alone cannot
   * tell (a curated slug from a live binary). Honored after the MISS
   * predicates: a 4xx/5xx or an always-MISS path stays MISS.
   */
  cache?: CacheClassSpec;
}

export type ServedResult = {
  /** True when the body is the build-emitted page of a registry slug. */
  curated: boolean;
  lane: Lane;
  target: string;
  representation: Representation;
};

/**
 * The cache class a result carries. Curated pages are bake-at-build
 * (HIT-1d; their JSON is path-keyed like every `.json`), refreshed by a new
 * Worker version or, for the HTML and markdown, by a purge of `cli:<slug>`
 * when the page's clip lands. Live CLI, branch, and website results are
 * HIT-min under the tag their writer purges, all three representations
 * alike, so `/json` never sits in a day-long class.
 */
export function resultCacheClass(result: ServedResult): CacheClassSpec {
  if (result.curated && result.representation === 'json') return { klass: 'short' };
  return { klass: result.curated ? 'hit-1d' : 'hit-min', tag: resultTag(result.lane, result.target) };
}

/** `true` when the Host header ends with `.workers.dev` — the staging origin. */
export function isStagingHost(host: string): boolean {
  return host.endsWith('.workers.dev');
}

function markdownTwinFor(pathname: string): string {
  if (pathname === '/') return '/index.md';
  // Strip trailing slash and optional `.html` before appending `.md`.
  const normalized = pathname.replace(/\/$/, '').replace(/\.html$/, '');
  return `${normalized}.md`;
}

function alternateLink(href: string, type: string): string {
  return `<${href}>; rel="alternate"; type="${type}"`;
}

/**
 * The `Link` header value of a result page: the `/md` twin and the `/json`
 * envelope, from the same builders as the page's `<head>` links. Null off
 * the result namespace.
 */
function resultLinkHeader(pathname: string): string | null {
  const split = splitRepresentation(pathname);
  if (!split) return null;
  return [
    alternateLink(scoreMarkdownPath(split.target), 'text/markdown'),
    alternateLink(scoreJsonPath(split.target), 'application/json'),
  ].join(', ');
}

/** True for `/score/<target>/md` and `/score/<target>/json`: one representation, never negotiated. */
function isPinnedResultRepresentation(pathname: string): boolean {
  if (!isScorePath(pathname)) return false;
  const split = splitRepresentation(pathname);
  return split !== null && split.representation !== 'html';
}

function isHashedAsset(pathname: string): boolean {
  return pathname.startsWith('/fonts/') || SITE_OG_IMAGE_VERSIONED_RE.test(pathname);
}

function isJson(pathname: string): boolean {
  return pathname.endsWith('.json');
}

function isSvg(pathname: string): boolean {
  return pathname.endsWith('.svg');
}

// Source files with no HTML twin. A curl/agent UA would otherwise rewrite
// `/llms.txt` to `/llms.txt.md` (same `.json` pitfall DESIGN.md §3.4 called
// out for `/skill.json`). Keep this list extension-only: a result page such
// as `/score/anc.dev` is a page, not a file, and is dispatched before asset CN.
function isUntwinnedSource(pathname: string): boolean {
  return /\.(txt|xml|css|js|mjs|map|png|ico|woff2|webmanifest|mp4)$/i.test(pathname);
}

/** True when the path is one representation: never rewritten to a `.md` twin. */
function isSingleRepresentation(pathname: string): boolean {
  return (
    isJson(pathname) ||
    isSvg(pathname) ||
    isHashedAsset(pathname) ||
    isUntwinnedSource(pathname) ||
    isSkillArchivePath(pathname) ||
    isSkillVersionPointerPath(pathname)
  );
}

/**
 * True when the path is pinned to one representation and never negotiates:
 * explicit `.md` twins plus every single-representation file class. Every
 * layer that selects a representation or stamps Vary (the CN rewrite, this
 * module's Vary branches, the live-score headers, the /api/score suffix
 * dispatch) consumes this predicate so the negotiable path set cannot
 * drift between layers.
 */
export function isRepresentationPinned(pathname: string): boolean {
  return pathname.endsWith('.md') || isSingleRepresentation(pathname) || isPinnedResultRepresentation(pathname);
}

// The progress page is never stored at the edge, whatever its status.
function isAlwaysMissPath(pathname: string): boolean {
  return isProgressPath(pathname);
}

/**
 * HIT-min Cache-Tag a request pathname carries on its own, or null. The
 * homepage and the leaderboard are the only pages the path alone can
 * tag; every other HIT-min page is tagged by the route that serves it.
 * Classify from the request URL, not from `opts.pathname` (that stays
 * HTML-canonical for Link/twin generation).
 */
export function hitMinCacheTag(pathname: string): string | null {
  return isHitMinPath(pathname) ? homeTag() : null;
}

function applyCacheClass(headers: Headers, klass: CacheClass, tag?: string): void {
  headers.delete('Cache-Tag');
  switch (klass) {
    case 'miss':
      headers.set('Cache-Control', MISS_CACHE);
      headers.set('Cloudflare-CDN-Cache-Control', MISS_CACHE);
      break;
    case 'hit-min':
      headers.set('Cache-Control', HIT_MIN_BROWSER);
      headers.set('Cloudflare-CDN-Cache-Control', HIT_MIN_CDN);
      if (tag) headers.set('Cache-Tag', tag);
      break;
    case 'hit-1d':
      headers.set('Cache-Control', HIT_1D_BROWSER);
      headers.set('Cloudflare-CDN-Cache-Control', HIT_1D_CDN);
      if (tag) headers.set('Cache-Tag', tag);
      break;
    case 'short':
      headers.delete('Cloudflare-CDN-Cache-Control');
      headers.set('Cache-Control', SHORT_CACHE);
      break;
    case 'immutable':
      headers.delete('Cloudflare-CDN-Cache-Control');
      headers.set('Cache-Control', IMMUTABLE_CACHE);
      break;
  }
}

function classifyCacheClass(url: URL, linkPathname: string, status: number, served?: CacheClassSpec): CacheClassSpec {
  const requestPathname = url.pathname;
  if (status >= 400 || isAlwaysMissPath(requestPathname)) {
    return { klass: 'miss' };
  }
  // The path-keyed class is the only one carrying s-maxage, and a zone HIT
  // stores a negotiated response without its Vary, so a route may serve
  // that class only where the URL is one representation.
  if (served) {
    if (served.klass === 'short' && !isRepresentationPinned(requestPathname)) return { klass: 'hit-1d' };
    return served;
  }
  if (
    isHashedAsset(linkPathname) ||
    isHashedAsset(requestPathname) ||
    isSkillArchivePath(linkPathname) ||
    isSkillArchivePath(requestPathname)
  ) {
    return { klass: 'immutable' };
  }
  if (
    isSkillVersionPointerPath(linkPathname) ||
    isSkillVersionPointerPath(requestPathname) ||
    isJson(linkPathname) ||
    isSvg(linkPathname) ||
    isUntwinnedSource(linkPathname) ||
    isJson(requestPathname) ||
    isSvg(requestPathname) ||
    isUntwinnedSource(requestPathname)
  ) {
    return { klass: 'short' };
  }
  // A prefilled audit page is one edge object per target string.
  if (isAuditPath(requestPathname) && url.search !== '') return { klass: 'hit-min' };
  const tag = hitMinCacheTag(requestPathname);
  if (tag) return { klass: 'hit-min', tag };
  return { klass: 'hit-1d' };
}

const STRICT_TRANSPORT_SECURITY = 'max-age=31536000';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Add `Strict-Transport-Security` to a response served over https. A browser
 * ignores the header on an http response (RFC 6797 §8.1). A loopback host goes
 * without it too: the policy covers every port of a host, so an https local
 * check would otherwise pin every localhost dev server to https for a year.
 */
export function withTransportSecurity(request: Request, response: Response): Response {
  const url = new URL(request.url);
  if (url.protocol !== 'https:' || LOOPBACK_HOSTS.has(url.hostname)) return response;
  const secured = new Response(response.body, response);
  secured.headers.set('strict-transport-security', STRICT_TRANSPORT_SECURITY);
  return secured;
}

/**
 * Clone the response and replace its header set with the project's policy.
 * We clone so upstream 304 / redirect status codes flow through unchanged.
 *
 * `opts.pathname` is the HTML-canonical path for Link/twin generation.
 * Cache class, Cache-Tag, and Vary vs path-keyed markdown are classified
 * from the request URL so `/web.md` stays HIT-min with no Vary even when
 * the caller passes `pathname: '/web'`.
 */
export function applyHeaders(response: Response, opts: ApplyHeadersOptions): Response {
  const headers = new Headers(response.headers);
  const url = new URL(opts.request.url);
  const requestPathname = url.pathname;

  headers.delete('Cache-Tag');

  if (opts.servedMarkdown) {
    headers.set('Content-Type', 'text/markdown; charset=utf-8');
    headers.set('X-Robots-Tag', 'noindex');
    const resultLinks = resultLinkHeader(opts.pathname);
    if (resultLinks) headers.set('Link', resultLinks);
    if (isRepresentationPinned(requestPathname)) {
      headers.delete('Vary');
    } else {
      headers.set('Vary', 'Accept, User-Agent');
    }
  } else if (opts.servedJson || isJson(opts.pathname)) {
    headers.set('Content-Type', 'application/json; charset=utf-8');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('X-Robots-Tag', 'noindex');
    headers.delete('Link');
    headers.delete('Vary');
  } else if (isSvg(opts.pathname)) {
    headers.set('Content-Type', 'image/svg+xml; charset=utf-8');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.delete('Vary');
  } else if (isSkillArchivePath(opts.pathname)) {
    // A Content-Encoding here would let a client or the edge inflate the
    // archive in transit, and the digest check then reads different bytes.
    // The media type names the archive bytes, so an error body keeps its own.
    if (response.status < 400) headers.set('Content-Type', SKILL_ARCHIVE_MEDIA_TYPE);
    headers.delete('Content-Encoding');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('X-Robots-Tag', 'noindex');
    headers.delete('Link');
    headers.delete('Vary');
  } else if (isSkillVersionPointerPath(opts.pathname)) {
    headers.set('Content-Type', 'text/plain; charset=utf-8');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('X-Robots-Tag', 'noindex');
    headers.delete('Link');
    headers.delete('Vary');
  } else if (isHashedAsset(opts.pathname)) {
    headers.delete('Vary');
  } else if (isUntwinnedSource(opts.pathname)) {
    headers.delete('Vary');
  } else {
    const twinLink = resultLinkHeader(opts.pathname) ?? alternateLink(markdownTwinFor(opts.pathname), 'text/markdown');
    headers.set('Link', opts.pathname === '/' ? `${twinLink}, ${ROOT_DISCOVERY_LINKS}` : twinLink);
    headers.set('X-Llms-Txt', '/llms.txt');
    headers.set('Vary', 'Accept, User-Agent');
    // CSP applies to HTML responses only — the markdown / JSON / SVG
    // branches above MUST stay free of HTML-only directives like
    // frame-ancestors (Cloudflare WAF flags inconsistent enforcement).
    headers.set('Content-Security-Policy', CSP_HTML);
  }

  const { klass, tag } = classifyCacheClass(url, opts.pathname, response.status, opts.cache);
  applyCacheClass(headers, klass, tag);

  // Staging guard — three-line check per locked decision #4. Applied LAST so
  // a dev who overrides upstream headers still gets noindex on *.workers.dev.
  if (isStagingHost(url.host)) {
    headers.set('X-Robots-Tag', 'noindex');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
