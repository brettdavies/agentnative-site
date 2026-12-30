// Content-driven sub-pages emit. Section 7 of the build pipeline.
//
// For each entry in `SUB_PAGES`, reads content/<name>.md, renders the HTML
// via the shared markdown pipeline, wraps in emitShell, and emits both the
// HTML and markdown twin. The twin is the authored source with site-
// relative links absolutified, prefixed with title/description/url/
// dateModified frontmatter: the first three from the same extractors the
// HTML <head> uses, the date from the page's content inputs.
//
// Interactive widgets (forms/inputs/buttons) do NOT belong in content/*.md:
// the markdown twin and llms-full.txt are served verbatim from the source,
// so raw widget markup leaks dead controls into the agent-facing surface. A
// page that needs a browser widget declares a `widget` slot here: the
// placeholder in the content renders as HTML in the page and as a plain
// prose pointer in the twin. Mirrors the homepage form living in
// src/build/06-homepage.mjs rather than in a content file.
//
// Adding a new content/*.md page requires three coordinated registrations:
// this list, src/build/10-sitemap.mjs's hardcoded paths, and src/build/shell.mjs's
// nav. See docs/solutions/conventions/new-content-page-requires-three-registrations-2026-05-21.md.

import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBMCP_SCRIPT } from '../shared/webmcp-script.ts';
import { AGENT_TRAFFIC_PLACEHOLDER } from '../worker/agent-traffic-route.ts';
import { renderAuditForm } from './audit-form.mjs';
import { extractDescription, extractTitle } from './content.mjs';
import { renderMarkdown } from './render.mjs';
import { emitShell } from './shell.mjs';
import { composeTwin } from './util.mjs';

// The audit page's hero: the shared entry form under the page's heading and
// lede. The content after the slot is the CLI pane and `lanes.web` the
// website pane; the form's segment shows one at a time, the twin carries both.
const AUDIT_WIDGET = {
  placeholder: '{{AUDIT_FORM}}',
  html: `<section class="audit-hero" aria-labelledby="audit-hero-heading">
  <h2 id="audit-hero-heading" class="audit-hero__title">Audit it live.</h2>
  <p class="audit-hero__lede">Pick Website or CLI and enter a target. A website audit takes a few seconds; a CLI tool installs in a sandbox and scores in under a minute. Either way you land on a shareable scorecard.</p>
  ${renderAuditForm({ idPrefix: 'audit' })}
</section>`,
  md: 'The audit runs live from this page in a browser. From an agent, use the MCP tools named below.',
  lanes: { web: '_audit-web.md' },
  // The build modules that author the widget's copy, which dates the page
  // along with its content files.
  sources: [fileURLToPath(import.meta.url), fileURLToPath(new URL('./audit-form.mjs', import.meta.url))],
};

// The agent-traffic page's figures fill in at request time, from counts the
// build cannot read. The page and its twin both ship the placeholder for the
// Worker to fill; the HTML wraps it so the filled block is not inside a
// paragraph, and /llms-full.txt, which no request fills, carries a pointer.
const AGENT_TRAFFIC_WIDGET = {
  placeholder: AGENT_TRAFFIC_PLACEHOLDER,
  html: `<div class="agent-traffic" data-agent-traffic>${AGENT_TRAFFIC_PLACEHOLDER}</div>`,
  md: AGENT_TRAFFIC_PLACEHOLDER,
  llms: 'The shares are computed when the page is requested, over the last complete UTC days: read them at /agent-traffic or /agent-traffic.md.',
  sources: [fileURLToPath(import.meta.url)],
};

// Launch MCP gives a free listing a followed link while the listing's website
// shows this badge, and the anc.dev listing's website is /mcp-skill. It goes
// after the page's content in the HTML only: the twin is the anc-mcp agent
// skill, which carries no badge. Launch MCP's snippet sets 200x52, which
// stretches the 1024x167 artwork, so the height follows the artwork's ratio.
const LAUNCHMCP_BADGE_HTML =
  '<p><a href="https://launchmcp.co?utm_source=badge&amp;utm_medium=referral" target="_blank" rel="nofollow noopener noreferrer"><img src="/launchmcp-featured-badge.png" alt="Featured on Launch MCP" width="200" height="33"></a></p>';

// AllMCPs turns its link to anc.dev into a followed one once its checker finds
// this badge, which links to the listing with the verify token it issued.
const ALLMCPS_BADGE_HTML =
  '<p><a href="https://allmcps.com/mcp/agent-native-anc-dev?verify=c7973b93-2700-4120-946c-e8920a2d9047"><img src="/allmcps-badge.svg" alt="Agent Native Anc Dev on AllMCPs" width="130" height="20"></a></p>';

// Launch Llama keeps a free listing's link to anc.dev followed only while its
// checker finds this badge on the listed URL, /mcp-skill. The link back is
// followed too, which is the exchange, so it carries no nofollow.
const LAUNCHLLAMA_BADGE_HTML =
  '<p><a href="https://tools.launchllama.co?utm_source=badge&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer"><img src="/launchllama-featured-badge.png" alt="As seen on Launch Llama Newsletter" width="200" height="53"></a></p>';

// TheAIToolsDir keeps a free listing live, with a followed link to anc.dev,
// only while this badge sits on the homepage or a page it links to. Its
// snippet asks for rel="dofollow", which browsers ignore and its checker reads.
const THEAITOOLSDIR_BADGE_HTML =
  '<p><a href="https://theaitoolsdir.com/product/agent-native-ancdev?ref=badge" rel="dofollow"><img src="/theaitoolsdir-badge.svg" alt="Featured on TheAIToolsDir" width="182" height="46"></a></p>';

// Toolpilot takes a free listing only with a badge linking back to it, which a
// person checks at the URL the request names.
const TOOLPILOT_BADGE_HTML =
  '<p><a href="https://www.toolpilot.ai/"><img src="/toolpilot-featured-badge.png" alt="Featured on ToolPilot" width="200" height="44"></a></p>';

// Neeed turns a free listing's link to anc.dev into a followed one once its
// automatic check finds this badge.
const NEEED_BADGE_HTML =
  '<p><a href="https://neeed.directory" target="_blank" rel="noopener"><img src="/neeed-badge.svg" alt="Featured on neeed.directory" width="139" height="44"></a></p>';

// tools.cafe keeps a free listing's launch slot only while this badge is on the
// site, and its link to anc.dev turns followed once the badge is verified.
const TOOLSCAFE_BADGE_HTML =
  '<p><a href="https://tools.cafe/p/agent-native-anc-dev" target="_blank" rel="noopener"><img src="/toolscafe-badge.svg" alt="Listed on tools.cafe" width="180" height="54"></a></p>';

// LaunchStag publishes a free listing, and follows its link to anc.dev, only
// once its check finds this badge on a public page of the site.
const LAUNCHSTAG_BADGE_HTML =
  '<p><a href="https://launchstag.com/p/agent-native-anc-dev" target="_blank" rel="noopener"><img src="/launchstag-badge.svg" alt="Featured on Launchstag" width="198" height="62"></a></p>';

// Nick Launches keeps a free launch live, and follows its link to anc.dev, only
// while its check finds this badge on the site. The file is twice the display
// width.
const NICKLAUNCHES_BADGE_HTML =
  '<p><a href="https://nicklaunches.com/products/agent-native-anc-dev/" target="_blank" rel="noopener"><img src="/nicklaunches-badge.png" alt="Agent Native (anc.dev) on Nick Launches" width="244" height="56"></a></p>';

// Altern's free plan asks for this badge; its paid plans read "No badge required".
// The file is 430x151, and the display size keeps that ratio.
const ALTERN_BADGE_HTML =
  '<p><a href="https://altern.ai/ai/agent-native-anc-dev" target="_blank" rel="noopener"><img src="/altern-badge.png" alt="Featured on Altern" width="150" height="53"></a></p>';

// LaunchScaler launches a free listing, and follows its link to anc.dev, only
// while its crawl finds this badge on the site. The artwork prints the launch
// day, so the file has to be fetched again when the listing's state changes.
const LAUNCHSCALER_BADGE_HTML =
  '<p><a href="https://www.launchscaler.com/v/anc.dev?t=6dSXiJqaNgpBfzE7l0OFmF-zSbIqeFi6NKs5ilPSa3s&amp;utm_source=badge&amp;utm_medium=referral" target="_blank" rel="noopener"><img src="/launchscaler-badge.svg" alt="anc.dev on LaunchScaler" width="272" height="58"></a></p>';

export const SUB_PAGES = [
  {
    name: 'audit',
    breadcrumb: 'Audit',
    extraScripts: ['/js/audit-entry.js', WEBMCP_SCRIPT],
    widget: AUDIT_WIDGET,
    lane: 'both',
  },
  { name: 'install', breadcrumb: 'Install' },
  { name: 'about', breadcrumb: 'About' },
  { name: 'badge', breadcrumb: 'Badge' },
  { name: 'changelog', breadcrumb: 'Changelog' },
  { name: 'contribute', breadcrumb: 'Contribute' },
  { name: 'methodology', breadcrumb: 'Methodology' },
  { name: 'privacy', breadcrumb: 'Privacy' },
  { name: 'terms', breadcrumb: 'Terms' },
  { name: 'support', breadcrumb: 'Support' },
  { name: 'scorecard-schema', breadcrumb: 'Scorecard schema' },
  { name: 'web-scorecard-schema', breadcrumb: 'Web scorecard schema', lane: 'web' },
  // /mcp-skill/ is the client-facing skill page advertised by the
  // /.well-known/mcp pointer's `documentation` field and by the MCP
  // server's handshake `instructions` string. The source filename
  // matches the URL stem; outputs are `dist/mcp-skill.html` +
  // `dist/mcp-skill.md`. The canonical URL is `/mcp-skill`, not
  // `/mcp` (which is the Worker-served JSON-RPC endpoint). Operator-
  // facing material lives in the in-repo runbook at
  // `docs/runbooks/mcp-operator.md` and is not published.
  {
    name: 'mcp-skill',
    breadcrumb: 'MCP skill',
    footerHtml:
      LAUNCHMCP_BADGE_HTML +
      ALLMCPS_BADGE_HTML +
      LAUNCHLLAMA_BADGE_HTML +
      THEAITOOLSDIR_BADGE_HTML +
      TOOLPILOT_BADGE_HTML +
      NEEED_BADGE_HTML +
      TOOLSCAFE_BADGE_HTML +
      LAUNCHSTAG_BADGE_HTML +
      NICKLAUNCHES_BADGE_HTML +
      ALTERN_BADGE_HTML +
      LAUNCHSCALER_BADGE_HTML,
  },
  // /mcp is the protocol endpoint (POST JSON-RPC, GET 405). This page
  // is the human and agent description of that endpoint, with the same
  // HTML and markdown negotiation as every other content page.
  { name: 'mcp-docs', breadcrumb: 'MCP' },
  { name: 'agent-traffic', breadcrumb: 'Agent traffic', widget: AGENT_TRAFFIC_WIDGET },
  // /pass-rates' table comes from the pass-rate snapshot, which `emitSubPages` takes as `widgets['pass-rates']`.
  { name: 'pass-rates', breadcrumb: 'Pass rates', widgetFromBuild: true },
];

// The HTML page gets the widget's HTML and the twin its markdown, so no dead
// form controls reach the agent surface; llms-full.txt takes the widget's
// `llms` pointer when it has one.
async function renderPage(source, widget) {
  const htmlSource = widget ? source.replaceAll(widget.placeholder, widget.html) : source;
  const twinSource = widget ? source.replaceAll(widget.placeholder, widget.md) : source;
  return { html: await renderMarkdown(htmlSource), twinSource };
}

// A page with lane panes: the content after the widget is the CLI pane and
// the `lanes.web` partial the website pane, inside one `.scope` so the
// form's segment swaps them. The twin carries both panes in order.
async function renderLanes(source, widget, contentDir) {
  const chunks = source.split(widget.placeholder);
  if (chunks.length !== 2) {
    throw new Error(`${widget.placeholder} must appear exactly once; found ${chunks.length - 1}`);
  }
  const [lead, cli] = chunks;
  const web = await readFile(join(contentDir, widget.lanes.web), 'utf8');
  const html = `<div class="scope">${await renderMarkdown(lead)}${widget.html}<div data-s="cli">${await renderMarkdown(cli)}</div><div data-s="web">${await renderMarkdown(web)}</div></div>`;
  return { html, twinSource: `${lead}${widget.md}\n\n${web.trim()}\n\n${cli.trimStart()}` };
}

/**
 * Emit content-driven sub-pages (HTML + MD twin via shared pipeline).
 *
 * @param {object} args
 * @param {string} args.distDir
 * @param {string} args.contentDir
 * @param {string} args.themeInit
 * @param {((...paths: string[]) => string) & { published: (...paths: string[]) => string }} args.fileDate
 *          newest last-commit day among files, and on `.published` the day the
 *          page's source first appeared (content-dates.mjs loadFileDates).
 * @param {ReturnType<typeof import('./head-dates.mjs').loadHeadDates>} args.pageDate
 * @param {Record<string, { placeholder: string, html: string, md: string, sources?: string[] }>} [args.widgets]
 *          Slots a page takes from data the build loads, keyed by page name; a page's own
 *          `widget` wins. `sources` are the files the slot's text comes from.
 * @returns {Promise<Array<{name: string, source: string, title: string, dateModified: string}>>}
 *          Per-page metadata (twin markdown) consumed by llms-full.txt assembly
 *          and the sitemap.
 */
export async function emitSubPages({ distDir, contentDir, themeInit, fileDate, pageDate, widgets = {} }) {
  const subPageData = [];
  for (const { name, breadcrumb, extraScripts, widget: ownWidget, widgetFromBuild, lane, footerHtml } of SUB_PAGES) {
    const widget = ownWidget ?? widgets[name];
    if (widgetFromBuild && !widget) throw new Error(`emitSubPages: ${name} needs its slot in args.widgets`);
    const sourcePath = join(contentDir, `${name}.md`);
    const source = await readFile(sourcePath, 'utf8');
    const inputDay = fileDate(
      sourcePath,
      ...(widget?.lanes ? [join(contentDir, widget.lanes.web)] : []),
      ...(widget?.sources ?? []),
    );
    const datePublished = fileDate.published(sourcePath);
    const title = extractTitle(source);
    const description = extractDescription(source);
    const dateModified = pageDate({ title, description, canonicalPath: `/${name}` }, inputDay);
    const { html, twinSource } = widget?.lanes
      ? await renderLanes(source, widget, contentDir)
      : await renderPage(source, widget);
    await writeFile(
      join(distDir, `${name}.html`),
      emitShell({
        title,
        description,
        canonicalPath: `/${name}`,
        breadcrumb,
        lane,
        // Every subpage renders inside the shared reading treatment.
        bodyHtml: `<article class="container doc">${html}${footerHtml ?? ''}</article>`,
        themeInitJs: themeInit,
        extraScripts: extraScripts ?? (name === 'mcp-docs' ? [WEBMCP_SCRIPT] : []),
        turnstileSitekey: name === 'web-audit' || name === 'audit',
        dateModified,
        datePublished,
      }),
    );
    await writeFile(
      join(distDir, `${name}.md`),
      composeTwin({ title, description, canonicalPath: `/${name}`, dateModified }, twinSource),
    );
    // llms-full.txt consumes `source` and must stay frontmatter-free (the
    // A5 section header already carries the metadata), so push the raw
    // twin source, not the composed twin.
    const llmsSource = widget?.llms ? source.replaceAll(widget.placeholder, widget.llms) : twinSource;
    subPageData.push({ name, source: llmsSource, title, dateModified });
  }
  // dist/ is not cleared between builds, and /mcp is the protocol endpoint:
  // no asset may answer it, whatever order the Worker dispatches in.
  await unlink(join(distDir, 'mcp.html')).catch(() => {});
  await unlink(join(distDir, 'mcp.md')).catch(() => {});
  return subPageData;
}
