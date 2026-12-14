// The page shell every Worker-rendered HTML page fills. The template is
// `dist/_internal/score-live-shell.html`, emitted by the build from the
// same `emitShell()` that builds the static pages, so a Worker page and a
// static page share one layout. It is fetched once per isolate and held.
//
// Placeholders: {{TITLE}}, {{HEAD_TITLE}}, {{DESCRIPTION}}, {{CANONICAL_PATH}}, {{BODY}},
// {{MARKDOWN_TWIN_PATH}} (the footer's twin link), {{ALTERNATES}} (the
// `<link rel="alternate">` lines in the head), the page's day in the
// JSON-LD and the `article:modified_time` tag, and its Review node, removed
// with its comma on a page that carries none. A page that names no twin
// gets `<canonical>.md`; a result page passes its `/md` and `/json`
// representations. The footer's ask-an-AI heading and links come as one block per lane,
// each between `{{ASK_AI_CLI}}` or `{{ASK_AI_WEB}}` and `{{ASK_AI_END}}`.

import type { Lane } from '../shared/audit-routes';
import { BREADCRUMB_JSONLD_TOKEN, breadcrumbJsonLd, breadcrumbTrail, renderBreadcrumbNav } from '../shared/breadcrumb';
import { SITE_OG_IMAGE_ALT, SITE_OG_IMAGE_PATH } from '../shared/og-card';
import { DATE_MODIFIED_TOKEN, isDay, MODIFIED_TIME_META_TOKEN, modifiedTimeMeta } from '../shared/page-date';
import { markdownAlternateLink } from '../shared/result-head';
import { escHtml } from '../shared/scorecard-format.mjs';
import { REVIEW_JSONLD_TOKEN, type ReviewNode } from '../shared/scorecard-review';
import { headTitle } from '../shared/search-head';
import { CANONICAL_SITE_URL } from '../shared/site-url';

const BREADCRUMB_JSONLD_SLOT = `,"${BREADCRUMB_JSONLD_TOKEN}"`;
const REVIEW_JSONLD_SLOT = `,"${REVIEW_JSONLD_TOKEN}"`;
const DATE_MODIFIED_JSONLD_SLOT = `,"dateModified":"${DATE_MODIFIED_TOKEN}"`;
const ASK_AI_BLOCK = /\{\{ASK_AI_(CLI|WEB)\}\}([\s\S]*?)\{\{ASK_AI_END\}\}/g;
const SHELL_TOKEN = new RegExp(
  `${[BREADCRUMB_JSONLD_SLOT, REVIEW_JSONLD_SLOT, DATE_MODIFIED_JSONLD_SLOT].map((slot) => slot.replace(/[{}]/g, '\\$&')).join('|')}|\\{\\{[A-Z_]+\\}\\}`,
  'g',
);

// The HTML tokenizer ends a script element at `</script` whatever the JSON around
// it says, and `\u003c` reads back as `<`.
function jsonForScript(value: object): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

let shellTemplatePromise: Promise<string> | null = null;

export async function loadShellTemplate(env: { ASSETS: Fetcher }): Promise<string> {
  if (!shellTemplatePromise) {
    shellTemplatePromise = (async () => {
      const res = await env.ASSETS.fetch(new Request('https://assets.internal/_internal/score-live-shell.html'));
      if (!res.ok) throw new Error(`shell template missing (status ${res.status})`);
      return await res.text();
    })().catch((err) => {
      shellTemplatePromise = null;
      throw err;
    });
  }
  return shellTemplatePromise;
}

/** Test-only: drop the cached template. */
export function _resetShellTemplateCache(): void {
  shellTemplatePromise = null;
}

export type ShellFields = {
  title: string;
  /** The document `<title>`; defaults to the title and the brand. */
  headTitle?: string;
  description: string;
  canonicalPath: string;
  /** Rendered body HTML; every visitor-controlled value is already escaped. */
  body: string;
  /** The page's markdown twin; defaults to `<canonical>.md`. */
  markdownTwinPath?: string;
  /** The head's alternate links; defaults to the markdown twin alone. */
  alternatesHtml?: string;
  /**
   * This page's label in its breadcrumb trail. Required, because a URL segment
   * carries no casing a rule could recover, and a page that omits one states a
   * slug where its name belongs without ever failing.
   */
  breadcrumb: string;
  /** Absolute card URL. Omitted pages keep the site-wide card. */
  ogImage?: string;
  /** Alt text for that card. */
  ogImageAlt?: string;
  /** The og:video meta tags when the page's clip exists; omitted pages name no video. */
  ogVideoHtml?: string;
  /** The page's `YYYY-MM-DD` content date; a page without one states none. */
  dateModified?: string | null;
  /** The lane the footer's ask-an-AI heading and links ask about; a page that knows none asks about the CLI standard. */
  lane?: Lane | null;
  /** The page's Review node (`scorecardReviewJsonLd`); a page without one states none. */
  review?: ReviewNode | null;
};

export function substituteShell(template: string, fields: ShellFields): string {
  const twin = fields.markdownTwinPath ?? `${fields.canonicalPath}.md`;
  const ogImage = fields.ogImage ?? `${CANONICAL_SITE_URL}${SITE_OG_IMAGE_PATH}`;
  // The template deferred its breadcrumb to request time, because a trail
  // cannot be split out of a path that does not exist at build time. Both
  // renderings come from one trail here, the same way a built page's do.
  const trail = breadcrumbTrail(fields.canonicalPath, fields.breadcrumb);
  const crumbNode = breadcrumbJsonLd(trail, CANONICAL_SITE_URL);
  const day = isDay(fields.dateModified) ? fields.dateModified : null;
  const values: Readonly<Record<string, string>> = {
    '{{BREADCRUMB_NAV}}': renderBreadcrumbNav(trail),
    // Removing the quoted token and its comma together leaves the graph
    // well-formed when a path has no trail to state.
    [BREADCRUMB_JSONLD_SLOT]: crumbNode ? `,${jsonForScript(crumbNode)}` : '',
    [REVIEW_JSONLD_SLOT]: fields.review ? `,${jsonForScript(fields.review)}` : '',
    [DATE_MODIFIED_JSONLD_SLOT]: day ? `,"dateModified":${JSON.stringify(day)}` : '',
    [MODIFIED_TIME_META_TOKEN]: day ? modifiedTimeMeta(day) : '',
    '{{TITLE}}': escHtml(fields.title),
    '{{HEAD_TITLE}}': escHtml(fields.headTitle ?? headTitle(fields.title)),
    '{{DESCRIPTION}}': escHtml(fields.description),
    '{{CANONICAL_PATH}}': escHtml(fields.canonicalPath),
    '{{MARKDOWN_TWIN_PATH}}': escHtml(twin),
    '{{ALTERNATES}}': fields.alternatesHtml ?? markdownAlternateLink(twin),
    '{{OG_IMAGE}}': escHtml(ogImage),
    '{{OG_IMAGE_ALT}}': escHtml(fields.ogImageAlt ?? SITE_OG_IMAGE_ALT),
    '{{OG_VIDEO}}': fields.ogVideoHtml ?? '',
    '{{BODY}}': fields.body,
  };
  // Cut from the bare template, so no request text is ever read as a block token.
  const blockLane = (fields.lane ?? 'cli').toUpperCase();
  const oneLane = template.replace(ASK_AI_BLOCK, (_, name: string, block: string) => (name === blockLane ? block : ''));
  // One pass with a function replacement, because these values carry request
  // text: a string replacement expands `$&` and its siblings, and a later pass
  // would fill any token a value spells out.
  return oneLane.replace(SHELL_TOKEN, (token) => values[token] ?? token);
}
