// HTML shell emitter. Wraps a rendered body fragment in the production
// document — head with JSON-LD + OG + theme-init + preloads + stylesheet
// links, body with skip-link + header + footer + deferred client JS.
//
// Inputs are plain data (no filesystem). assets.mjs reads the inline
// theme-init script from disk and passes it in.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIT_PATH, FIX_PREFIX, SCORE_PREFIX, SCORECARDS_PATH } from '../shared/audit-routes.ts';
import {
  BREADCRUMB_JSONLD_TOKEN,
  breadcrumbJsonLd,
  breadcrumbLabelRequired,
  breadcrumbTrail,
  renderBreadcrumbNav,
} from '../shared/breadcrumb.ts';
import {
  MCP_DISCOVERY_DOCUMENTS,
  MCP_SERVER_DESCRIPTION,
  MCP_SERVER_TITLE,
  MCP_SERVER_VERSION,
  SEP_1649_CARD_PATH,
} from '../shared/mcp-discovery';
import { SITE_OG_IMAGE_ALT, SITE_OG_IMAGE_PATH } from '../shared/og-card.ts';
import { SUPPORT_CONTACT_EMAIL } from '../shared/operator-contact';
import { DATE_MODIFIED_TOKEN, isDay, MODIFIED_TIME_META_TOKEN, modifiedTimeMeta } from '../shared/page-date';
import { markdownAlternateLink } from '../shared/result-head';
import { REVIEW_JSONLD_TOKEN } from '../shared/scorecard-review';
import { BRAND, headTitle as brandedTitle } from '../shared/search-head';
import { CANONICAL_SITE_URL } from '../shared/site-url';
import { loadInstallCommands } from './install-commands.mjs';
import { ANC_VERSION, canonicalBaseUrl, escHtml, SITE_SPEC_VERSION } from './util.mjs';

// navCurrent appends the separator itself, so a namespace pattern is the
// prefix without its trailing slash.
const SCORE_ROOT = SCORE_PREFIX.replace(/\/$/, '');
const FIX_ROOT = FIX_PREFIX.replace(/\/$/, '');

const CONTENT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../content');
const INSTALL_COMMANDS = loadInstallCommands(CONTENT_DIR);

const SITE_HOST = new URL(CANONICAL_SITE_URL).hostname;
const SITE_TAGLINE = 'the agent-native standard';

// Grouped primary nav. Each entry covers a route group; `match` lists the
// path prefixes (or regexes) that mark the entry current. Routes without a
// nav entry (methodology, coverage, contribute, the web board) stay
// reachable from the footer meta row and in-page cross-links.
export const NAV_LINKS = [
  {
    label: 'Leaderboards',
    href: SCORECARDS_PATH,
    match: [SCORECARDS_PATH, SCORE_ROOT],
    navAttr: 'data-leaderboards-nav',
  },
  // A fix skill is reached from an audit result, so Audit is the entry the
  // reader arrived through and the one that should read as current.
  { label: 'Audit', href: AUDIT_PATH, match: [AUDIT_PATH, FIX_ROOT], navAttr: 'data-audit-nav' },
  { label: 'The standard', href: '/#principles', match: [/^\/p\d+$/] },
  { label: 'Install', href: '/install', match: ['/install'] },
  { label: 'Skill', href: '/skill', match: ['/skill'] },
  { label: 'About', href: '/about', match: ['/about'] },
];

const navCurrent = (path, patterns) =>
  patterns.some((p) => (p instanceof RegExp ? p.test(path) : path === p || path.startsWith(`${p}/`)));

// One anchor per entry: the boards and the entry forms each live behind a
// single destination now, and the surface segment on the page itself picks
// the lane. `navAttr` marks the two the specs address by name.
const renderNavLink = (entry, path) => {
  const current = navCurrent(path, entry.match) ? ' aria-current="page"' : '';
  const attr = entry.navAttr ? ` ${entry.navAttr}` : '';
  return `          <a href="${entry.href}"${attr}${current}>${entry.label}</a>`;
};

// Handed to a third-party LLM (ChatGPT/Claude/Perplexity), which can only
// fetch a publicly reachable URL. Staging sits behind Cloudflare Access,
// so these stay pinned to the canonical host on every build.
const AI_SUMMARY_PROMPTS = {
  cli: `Summarize the agent-native CLI standard from ${CANONICAL_SITE_URL}/llms-full.txt — what are the eight principles and why do they matter for AI agents using CLI tools?`,
  web: `Summarize the agent-readiness website audit from ${CANONICAL_SITE_URL}/llms-full.txt: what does it check and why does it matter for AI agents using websites?`,
};

const AI_SUMMARY_HEADINGS = {
  cli: 'Ask an AI about this standard',
  web: 'Ask an AI about this audit',
};

export const AI_PROVIDERS = [
  {
    name: 'ChatGPT',
    url: (q) => `https://chat.openai.com/?q=${q}`,
    // Official OpenAI mark (Simple Icons)
    svg: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997z"/></svg>',
  },
  {
    name: 'Claude',
    url: (q) => `https://claude.ai/new?q=${q}`,
    // Official Anthropic mark (Simple Icons)
    svg: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.3041 3.541h-3.6718l6.696 16.918H24zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456z"/></svg>',
  },
  {
    name: 'Gemini',
    url: (q) => `https://gemini.google.com/app?q=${q}`,
    // Official Google Gemini mark (Simple Icons)
    svg: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"/></svg>',
  },
  {
    name: 'Grok',
    url: (q) => `https://x.com/i/grok?text=${q}`,
    // Official X mark (Simple Icons) — Grok lives at x.com/i/grok
    svg: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"/></svg>',
  },
  {
    name: 'Perplexity',
    url: (q) => `https://www.perplexity.ai/?q=${q}`,
    // Official Perplexity mark (Simple Icons)
    svg: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.3977 7.0896h-2.3106V.0676l-7.5094 6.3542V.1577h-1.1554v6.1966L4.4904 0v7.0896H1.6023v10.3976h2.8882V24l6.932-6.3591v6.2005h1.1554v-6.0469l6.9318 6.1807v-6.4879h2.8882V7.0896zm-3.4657-4.531v4.531h-5.355l5.355-4.531zm-13.2862.0676 4.8691 4.4634H5.6458V2.6262zM2.7576 16.332V8.245h7.8476l-6.1149 6.1147v1.9723H2.7576zm2.8882 5.0404v-3.8852h.0001v-2.6488l5.7763-5.7764v7.0111l-5.7764 5.2993zm12.7086.0248-5.7766-5.1509V9.0618l5.7766 5.7766v6.5588zm2.8882-5.0652h-1.733v-1.9723L13.3948 8.245h7.8478v8.087z"/></svg>',
  },
];

function aiSummaryBlock(lane, attr = '') {
  const prompt = encodeURIComponent(AI_SUMMARY_PROMPTS[lane]);
  const links = AI_PROVIDERS.map(
    (p) =>
      `              <a href="${p.url(prompt)}" target="_blank" rel="noopener nofollow" class="ai-summary__link" aria-label="Ask ${p.name}">${p.svg}</a>`,
  );
  return `          <div class="ai-summary__lane"${attr}>
            <p class="ai-summary__heading">${AI_SUMMARY_HEADINGS[lane]}</p>
            <div class="ai-summary__icons">
${links.join('\n')}
            </div>
          </div>`;
}

// `both` ships a block per lane, and the `data-ask-lane` marker is what the
// CSS swaps on, so a one-lane block carries none. `deferred` is the Worker's
// template: it ships a block per lane between tokens, and `substituteShell`
// keeps the request's.
function aiSummaryBlocks(lane) {
  if (lane === 'both') return ['cli', 'web'].map((l) => aiSummaryBlock(l, ` data-ask-lane="${l}"`)).join('\n');
  if (lane === 'deferred') {
    return ['cli', 'web'].map((l) => `{{ASK_AI_${l.toUpperCase()}}}\n${aiSummaryBlock(l)}\n{{ASK_AI_END}}`).join('\n');
  }
  return aiSummaryBlock(lane);
}

// Official GitHub mark (Simple Icons). currentColor + aria-hidden so the
// SVG inherits link color and screen readers fall through to the link
// text ("spec", "cli", etc.).
const GITHUB_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>';

// The URL names the tree, not a version, so a skill release leaves every
// page's bytes unchanged.
const SKILL_SOURCE_URL = 'https://github.com/brettdavies/agentnative-site/tree/main/skill/agent-native-cli';

const SPEC_SOURCE_URL = 'https://github.com/brettdavies/agentnative-site/tree/main/src/data/spec';

// Source-of-truth repos linked from the footer. Order: spec first (the
// canonical SoT), then the three channel implementations in increasing
// audience reach (cli for tool authors, site for visitors, skill for
// agents). The spec and skill entries name folders of this repo.
const SOURCE_REPOS = [
  { name: 'spec', url: SPEC_SOURCE_URL },
  { name: 'cli', url: 'https://github.com/brettdavies/agentnative-cli' },
  { name: 'site', url: 'https://github.com/brettdavies/agentnative-site' },
  { name: 'skill', url: SKILL_SOURCE_URL },
];

// Machine entry points listed in the <noscript> fallback. An agent or
// fetch-only crawler that never runs the client bundle still reads an
// explicit, in-body list of the structured surfaces instead of inferring
// them. Mirrors the head links below. An entry with `linked: false` is named
// as code: GET /mcp answers 405, so an anchor to it sends every crawler that
// follows it to an error, and the next entry links the endpoint's description.
const MACHINE_ENTRY_POINTS = [
  { href: '/llms.txt', note: 'LLM-friendly index' },
  { href: '/llms-full.txt', note: 'full spec corpus' },
  { href: '/mcp', note: 'Streamable-HTTP MCP endpoint (POST)', linked: false },
  { href: '/mcp-docs', note: 'MCP endpoint docs' },
  ...MCP_DISCOVERY_DOCUMENTS.map((d) => ({ href: d.path, note: d.label })),
  { href: '/skill.json', note: 'agent-native skill bundle' },
  { href: '/.well-known/api-catalog', note: 'RFC 9727 API catalog' },
];

const DISCOVERY_HEAD_LINKS = MCP_DISCOVERY_DOCUMENTS.map(
  (d) => `<link rel="${d.rel}" type="${d.type}" href="${d.path}" title="${escHtml(d.label)}" />`,
).join('\n    ');

const esc = escHtml;

// A template-rendered page's footer twin follows the result-path rule:
// the canonical path plus the segment the route builder appends. The
// segment is read off the builders so the footer and the substituted
// head cannot disagree about it.

/**
 * The `<title>` a page renders: its own wording when it passes one, else its
 * title and the brand.
 *
 * @param {{ title: string, headTitle?: string }} page
 * @returns {string}
 */
export function documentTitle({ title, headTitle }) {
  return headTitle ?? brandedTitle(title);
}

/**
 * Emit a placeholder-only version of the shell. The Worker renders its
 * dynamic pages from it without duplicating the shell layout. Its main
 * placeholders:
 *
 *   {{TITLE}}            — og:title, twitter:title, and the JSON-LD headline (escaped at substitution)
 *   {{HEAD_TITLE}}       — the document <title>: the title and the brand
 *   {{DESCRIPTION}}      — meta description + og:description
 *   {{CANONICAL_PATH}}   — site-relative canonical path (no trailing extension)
 *   {{ALTERNATES}}       — the head's page-specific `rel="alternate"` links,
 *                          built by src/shared/result-head.ts from the route
 *                          module's representation builders
 *   {{BODY}}             — already-rendered body HTML (pre-escaped by caller)
 *   {{DATE_MODIFIED}}    — the TechArticle `dateModified` value, and
 *   {{MODIFIED_TIME_META}} — the `article:modified_time` tag: the page's
 *                          day, both removed on a page with none
 *                          (src/shared/page-date.ts)
 *
 * Same shell layout as the static pages; the only difference is the
 * placeholders for the dynamic fields. The footer's markdown-twin anchor
 * is `{{CANONICAL_PATH}}` plus the route builder's twin segment.
 *
 * The template loads no WebMCP script: the progress page renders from it,
 * and a tool that could reach that page could make it transact. A website
 * result carries the script in its own body.
 */
export function emitShellTemplate({ themeInitJs, baseUrl } = {}) {
  return emitShell({
    title: '{{TITLE}}',
    headTitle: '{{HEAD_TITLE}}',
    description: '{{DESCRIPTION}}',
    canonicalPath: '{{CANONICAL_PATH}}',
    markdownTwinPath: '{{MARKDOWN_TWIN_PATH}}',
    alternatesHtml: '{{ALTERNATES}}',
    bodyHtml: '{{BODY}}',
    themeInitJs: themeInitJs ?? '',
    isIndex: false,
    baseUrl,
    ogImage: '{{OG_IMAGE}}',
    ogImageAlt: '{{OG_IMAGE_ALT}}',
    ogVideo: '{{OG_VIDEO}}',
  });
}

const FREE_OFFER = { '@type': 'Offer', price: 0, priceCurrency: 'USD' };

/**
 * @param {object} args
 * @param {string} args.title                — og:title, twitter:title, and the JSON-LD headline.
 * @param {string=} args.headTitle           — the document <title>; default is the title and the
 *     brand (`documentTitle`), and a page whose own part runs long passes its own shorter wording.
 * @param {string} args.description          — meta description + og:description.
 * @param {string} args.canonicalPath        — site-relative path, e.g. '/p3'.
 * @param {string=} args.markdownTwinPath    — href of the page's markdown twin
 *     (default `<canonicalPath>.md`, `/index.md` on '/'); the footer anchor and
 *     the default head alternate both use it.
 * @param {string=} args.alternatesHtml      — the head's page-specific
 *     `rel="alternate"` link markup (default: the markdown-twin link alone).
 * @param {string} args.bodyHtml             — rendered principle / page HTML.
 * @param {string} args.themeInitJs          — inline head script source.
 * @param {'cli'|'web'|'both'=} args.lane    — which lane the footer's ask-an-AI heading
 *     and links ask about (default `cli`). `both` is for a page with the CLI | Website segment.
 * @param {string=} args.breadcrumb         — this page's label in its breadcrumb
 *     trail; required of every page that has one.
 * @param {boolean=} args.isIndex            — true on '/', adds the Turnstile sitekey meta.
 * @param {boolean=} args.turnstileSitekey   — true on form pages that acquire
 *     a token (`/` via isIndex, `/web-audit`). Emits the same placeholder meta.
 * @param {string=} args.baseUrl             — absolute base (default prod).
 * @param {string=} args.ogImage             — absolute, site-relative, or a `{{OG_IMAGE}}`
 *     placeholder. Omitted pages use the site-wide card.
 * @param {string=} args.ogImageAlt          — alt for that card. Omitted pages use the site-wide alt.
 * @param {string=} args.ogVideo             — og:video meta markup, or the `{{OG_VIDEO}}` placeholder the
 *     Worker fills when the page's clip exists. Omitted pages name no video.
 * @param {string=} args.dateModified        — the page's `YYYY-MM-DD` content date
 *     (content-dates.mjs), emitted as the TechArticle `dateModified` and as
 *     `article:modified_time`. Omitted on pages the build cannot date.
 * @param {string=} args.datePublished       — the `YYYY-MM-DD` day the page's
 *     source first appeared at its path (content-dates.mjs `published`), emitted
 *     as the TechArticle `datePublished`. Omitted on pages with no single
 *     authored source; never later than `dateModified`.
 * @param {Record<string, unknown> | null=} args.review — the page's Review node
 *     (`scorecardReviewJsonLd`), placed after the breadcrumb; omitted pages carry none.
 * @returns {string} full HTML document.
 */
export function emitShell({
  title,
  headTitle = documentTitle({ title }),
  description,
  canonicalPath,
  markdownTwinPath = canonicalPath === '/' ? '/index.md' : `${canonicalPath}.md`,
  alternatesHtml = markdownAlternateLink(markdownTwinPath),
  bodyHtml,
  themeInitJs,
  // A second inline head script, for a page that needs state applied before
  // its body paints. Empty on every page that does not.
  extraHeadJs = '',
  isIndex = false,
  // The label this page takes in its breadcrumb trail.
  breadcrumb = null,
  turnstileSitekey = false,
  baseUrl,
  extraScripts = [],
  ogImage = null,
  ogImageAlt = null,
  ogVideo = '',
  dateModified = null,
  datePublished = null,
  lane = 'cli',
  review = null,
}) {
  if (lane !== 'both' && !Object.hasOwn(AI_SUMMARY_PROMPTS, lane)) {
    throw new Error(`emitShell: ${canonicalPath} lane "${lane}" is not cli, web, or both`);
  }
  if (dateModified !== null && !isDay(dateModified)) {
    throw new Error(`emitShell: ${canonicalPath} dateModified "${dateModified}" is not a YYYY-MM-DD day`);
  }
  if (datePublished !== null) {
    if (!isDay(datePublished)) {
      throw new Error(`emitShell: ${canonicalPath} datePublished "${datePublished}" is not a YYYY-MM-DD day`);
    }
    if (dateModified === null) {
      throw new Error(
        `emitShell: ${canonicalPath} states a datePublished and needs a dateModified to order it against`,
      );
    }
    if (datePublished > dateModified) {
      throw new Error(
        `emitShell: ${canonicalPath} datePublished ${datePublished} is after dateModified ${dateModified}`,
      );
    }
  }
  // Everything `base` feeds below is crawler-facing identity: the
  // canonical link, the OpenGraph/Twitter block, and the JSON-LD @id
  // graph. All of it names where the real site lives, so it ignores
  // PUBLIC_BASE_URL. The shell's actual navigation — nav, footer, the
  // markdown-twin `alternate` link — is already site-relative and needs
  // no base at all.
  const base = canonicalBaseUrl(baseUrl);
  const canonical = base + canonicalPath;
  const resolvedOgImage = resolveOgImage(base, ogImage);
  const resolvedOgAlt = ogImageAlt ?? SITE_OG_IMAGE_ALT;

  // One trail feeds both renderings, so the nav a reader sees and the
  // BreadcrumbList a crawler reads can never name different parents.
  //
  // The Worker's shell template has no path yet, so it emits a placeholder in
  // each position and `substituteShell` fills both from the request's path
  // through this same module. The JSON-LD placeholder is a bare string in the
  // graph, which serializes to a quoted token the substituter swaps whole.
  const deferred = canonicalPath.includes('{{');
  if (!deferred && breadcrumb === null && breadcrumbLabelRequired(canonicalPath)) {
    throw new Error(
      `emitShell: ${canonicalPath} has a breadcrumb trail and no breadcrumb, so it would state its own URL segment where its name belongs`,
    );
  }
  const trail = deferred ? [] : breadcrumbTrail(canonicalPath, breadcrumb);
  const crumbNav = deferred ? '{{BREADCRUMB_NAV}}' : renderBreadcrumbNav(trail);
  const crumbNode = deferred ? BREADCRUMB_JSONLD_TOKEN : breadcrumbJsonLd(trail, base);
  // A result page's rating depends on its record, so the template defers it too.
  const reviewNode = deferred ? REVIEW_JSONLD_TOKEN : review;
  // The template's page is dated from the record the Worker serves, so the
  // day is deferred the same way.
  const jsonLdDate = deferred ? DATE_MODIFIED_TOKEN : dateModified;
  const dateMeta = deferred ? MODIFIED_TIME_META_TOKEN : dateModified ? modifiedTimeMeta(dateModified) : '';

  const orgId = `${base}/#organization`;
  const siteId = `${base}/#website`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': orgId,
        name: BRAND,
        description:
          'Audits websites and the MCP servers they declare for agent readiness, and publishes the agent-native standard: eight principles for software that AI agents operate, with a linter that audits a CLI against it.',
        url: base,
        logo: `${base}/apple-touch-icon-180.png`,
        sameAs: SOURCE_REPOS.map((r) => r.url),
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'technical support',
          email: SUPPORT_CONTACT_EMAIL,
          url: `${base}/support`,
        },
      },
      {
        // The site itself, so each page is part of a named corpus rather than
        // a standalone article. No SearchAction: there is no search endpoint,
        // and advertising one sends a crawler somewhere that does not exist.
        '@type': 'WebSite',
        '@id': siteId,
        name: BRAND,
        alternateName: [SITE_HOST, SITE_TAGLINE],
        url: base,
        inLanguage: 'en',
        publisher: { '@id': orgId },
      },
      {
        '@type': 'TechArticle',
        headline: title,
        description,
        url: canonical,
        image: resolvedOgImage,
        ...(datePublished ? { datePublished } : {}),
        ...(jsonLdDate ? { dateModified: jsonLdDate } : {}),
        isPartOf: { '@id': siteId },
        author: {
          '@type': 'Person',
          name: 'Brett Davies',
          url: 'https://github.com/brettdavies',
          sameAs: ['https://x.com/brettdavies'],
        },
        publisher: { '@id': orgId },
      },
      ...(crumbNode ? [crumbNode] : []),
      ...(reviewNode ? [reviewNode] : []),
      {
        '@type': 'SoftwareApplication',
        '@id': `${base}/#mcp-server`,
        name: MCP_SERVER_TITLE,
        applicationCategory: 'WebApplication',
        operatingSystem: 'Any',
        description: MCP_SERVER_DESCRIPTION,
        url: `${base}/mcp`,
        documentation: `${base}/mcp-skill`,
        softwareVersion: MCP_SERVER_VERSION,
        offers: FREE_OFFER,
        potentialAction: {
          '@type': 'ConsumeAction',
          name: 'Invoke MCP',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${base}/mcp`,
            httpMethod: 'POST',
            contentType: 'application/json, text/event-stream',
            encodingType: 'application/json',
          },
        },
        publisher: { '@id': orgId },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${base}/#anc-cli`,
        name: 'anc',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'macOS, Linux, Windows',
        description: 'Agent-native CLI auditor: scores any CLI against the eight principles.',
        codeRepository: 'https://github.com/brettdavies/agentnative-cli',
        downloadUrl: [
          'https://github.com/brettdavies/agentnative-cli/releases',
          'https://crates.io/crates/agentnative',
          'https://github.com/brettdavies/homebrew-tap',
        ],
        installUrl: `${base}/install`,
        documentation: 'https://docs.rs/agentnative',
        softwareVersion: ANC_VERSION,
        url: `${base}${AUDIT_PATH}`,
        offers: FREE_OFFER,
        publisher: { '@id': orgId },
      },
      {
        '@type': 'SoftwareSourceCode',
        '@id': `${base}/#skill-bundle`,
        name: 'agent-native-cli skill bundle',
        description: 'Skill bundle for Claude Code, Codex, Cursor, OpenCode.',
        codeRepository: SKILL_SOURCE_URL,
        programmingLanguage: 'Markdown',
        url: `${base}/skill`,
        downloadUrl: `${base}/skill.json`,
        publisher: { '@id': orgId },
      },
    ],
  };

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <title>${esc(headTitle)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${canonical}" />
    ${alternatesHtml}
    <link rel="alternate" type="text/markdown" href="/llms.txt" title="LLM-friendly index" />
    <link rel="alternate" type="text/markdown" href="/llms-full.txt" title="LLM-friendly full spec" />
    <link rel="alternate" type="application/json" href="${SEP_1649_CARD_PATH}" title="MCP server card" />
    <link rel="alternate" type="application/json" href="/skill.json" title="Agent-native skill bundle (canonical JSON)" />
    <link rel="describedby" href="${SEP_1649_CARD_PATH}" />
    ${DISCOVERY_HEAD_LINKS}
    <link rel="mcp" href="/mcp" />
    <link rel="help" href="/mcp-docs" title="MCP endpoint docs" />
${isIndex || turnstileSitekey ? `    <meta name="turnstile-sitekey" content="{{TURNSTILE_SITEKEY}}" />\n` : ''}

    <meta property="og:type" content="article" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${canonical}" />
${dateMeta ? `    ${dateMeta}\n` : ''}    <meta property="og:image" content="${esc(resolvedOgImage)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(resolvedOgAlt)}" />
${ogVideo ? `    ${ogVideo}\n` : ''}    <meta property="og:site_name" content="${BRAND}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(resolvedOgImage)}" />
    <meta name="twitter:image:alt" content="${esc(resolvedOgAlt)}" />

    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32" />
    <link rel="apple-touch-icon" href="/apple-touch-icon-180.png" sizes="180x180" />

    <link rel="preload" href="/fonts/uncut-sans-variable.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/fonts/monaspace-xenon-variable.woff2" as="font" type="font/woff2" crossorigin />

    <link rel="stylesheet" href="/css/foundation.css" />
    <link rel="stylesheet" href="/css/site.css" />

    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
    <script>${themeInitJs}</script>${extraHeadJs ? `\n    <script>${extraHeadJs}</script>` : ''}
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <noscript>
      <nav class="machine-entry-points" aria-label="Machine entry points">
        <p>Machine entry points for agents and non-JS clients:</p>
        <ul>
${MACHINE_ENTRY_POINTS.map((e) => `          <li>${e.linked === false ? `<code>${e.href}</code>` : `<a href="${e.href}">${e.href}</a>`} (${e.note})</li>`).join('\n')}
        </ul>
      </nav>
    </noscript>
    <header class="site-header">
      <div class="container site-header__row">
        <a class="site-brand" href="/">
          <span class="site-brand__name">${SITE_HOST}</span>
          <span class="site-brand__tag">${SITE_TAGLINE}</span>
        </a>
        <nav class="site-nav" aria-label="Primary">
${NAV_LINKS.map((l) => renderNavLink(l, canonicalPath)).join('\n')}
        </nav>
        <div class="site-header__cta">
          <div
            class="site-header__install-cmd"
            data-install-cmd
            data-brew="${escHtml(INSTALL_COMMANDS.brew)}"
            data-cargo="${escHtml(INSTALL_COMMANDS.cargo)}"
            data-binstall="${escHtml(INSTALL_COMMANDS.binstall)}"
            hidden
          >
            <div class="install-cmd" role="group" aria-label="Install anc">
              <button type="button" class="install-cmd__pm" data-install-pm>
                <span data-install-pm-label>brew</span>
                <span class="install-cmd__cycle" aria-hidden="true">↻</span>
              </button>
              <button type="button" class="install-cmd__copy" data-install-copy>
                <span class="install-cmd__prompt" aria-hidden="true">$</span>
                <code class="install-cmd__text" data-install-text></code>
                <span class="install-cmd__icon" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </span>
                <span class="visually-hidden" data-copy-label>Copy</span>
              </button>
            </div>
          </div>
          <a class="btn btn--primary site-header__install" href="/install" data-install-fallback>Install&nbsp;▸</a>
          <button type="button" class="theme-cycle" data-theme-cycle aria-label="Toggle theme">◐</button>
          <label class="nav-burger">
            <input type="checkbox" id="nav-open" class="nav-burger__cb" aria-label="Menu" />
            <span aria-hidden="true">☰</span>
          </label>
        </div>
      </div>
    </header>
    <main id="main">
${crumbNav}
${bodyHtml}
    </main>
    <footer class="site-footer">
      <div class="container">
        <div class="ai-summary">
${aiSummaryBlocks(deferred ? 'deferred' : lane)}
        </div>
        <p class="site-footer__source">
          <span class="site-footer__source-icon" aria-hidden="true">${GITHUB_SVG}</span>
          <span class="site-footer__source-label">Source</span>
${SOURCE_REPOS.map(
  (r, i) =>
    `          ${i > 0 ? '<span class="site-footer__sep" aria-hidden="true">·</span>\n          ' : ''}<a href="${r.url}" rel="noopener">${r.name}</a>`,
).join('\n')}
        </p>
        <p class="site-footer__meta">
          <span>${SITE_HOST} · v${SITE_SPEC_VERSION}</span>
          <a href="/changelog">Changelog</a>
          <a href="/methodology">Methodology</a>
          <a href="/coverage">Coverage</a>
          <a href="/contribute">Contribute</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/support">Support</a>
          <a href="/scorecard-schema">Scorecard schema</a>
          <a href="/web-scorecard-schema">Web scorecard schema</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="/llms-full.txt">llms-full.txt</a>
          <a href="/mcp-skill">MCP</a>
          <a href="/mcp-docs">MCP docs</a>
          <a href="${markdownTwinPath}">This page as markdown</a>
        </p>
      </div>
    </footer>
    <script src="/js/theme.js" defer></script>
    <script src="/js/surface.js" defer></script>
    <script src="/js/nav.js" defer></script>
    <script src="/js/clipboard.js" defer></script>
${extraScripts.map((s) => `    <script src="${s}" defer></script>`).join('\n')}
  </body>
</html>
`;
}

/** Absolute card URL. A placeholder or an absolute URL passes through; a site path gets the canonical base. */
function resolveOgImage(base, ogImage) {
  if (!ogImage) return `${base}${SITE_OG_IMAGE_PATH}`;
  if (ogImage.startsWith('{{') || ogImage.startsWith('https://') || ogImage.startsWith('http://')) return ogImage;
  if (ogImage.startsWith('/')) return `${base}${ogImage}`;
  return ogImage;
}
