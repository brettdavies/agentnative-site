// Homepage emit. Section 6 of the build pipeline.
//
// Produces dist/index.html (instrument hero + CLI ⇆ Web board section +
// principles/checks spec index) and the trimmed-to-match dist/index.md twin,
// then dist/cli.html and dist/cli.md: the same page and twin with the CLI lane
// selected, under their own social card and og:url.
//
// The CLI ⇆ Web toggle is CSS-first: hidden radios + `:has()` swap the
// board, the spec index, the try-form, and the hero proof card together
// with zero JS (website is the no-JS default). CLI board rows and both hero
// cards are baked at build time (CLI from the leaderboard; web from
// src/data/web-audit/hero-anc.dev.json). The web board pane still emits
// {{WEB_BOARD_ROWS}} for the Worker to fill from R2.
//
// The audit entry form (src/build/audit-form.mjs, shared with /audit) is
// server-rendered as a GET form that only prefills /audit; /js/audit-entry.js
// takes the submit click, acquires the Turnstile token, and navigates to the
// progress page. The Turnstile sitekey is injected by the Worker via
// meta[name=turnstile-sitekey] (DESIGN.md §3.4).

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIT_PATH, auditPath, CLI_LANE_PATH, leaderboardPath, scorePath } from '../shared/audit-routes.ts';
import { CLI_GUIDE_PATH, GUIDES_PATH } from '../shared/breadcrumb.ts';
import { CLI_OG_IMAGE_VERSIONED_PATH } from '../shared/og-image.gen.ts';
import { bandOf, principleTier, renderMeter } from '../shared/scorecard-format.mjs';
import { HOME_HEAD_TITLE } from '../shared/search-head.ts';
import { buildWebHeroCardEmptyState, buildWebHeroCardFromSnapshot } from '../shared/web-hero-card.mjs';
import { WEBMCP_SCRIPT } from '../shared/webmcp-script.ts';
import { renderAuditForm } from './audit-form.mjs';
import { extractDescription, extractFirstParagraph, extractIntroSummary, extractTitle } from './content.mjs';
import { newestDate } from './content-dates.mjs';
import { renderMarkdown } from './render.mjs';
import { emitShell } from './shell.mjs';
import { composeTwin, countWord, escHtml } from './util.mjs';

const BOARD_ROWS = 5;
const READINESS_GUIDE_PATH = `${GUIDES_PATH}/website-readiness`;

// Good AI Tools follows its listing's link to anc.dev only once its check finds
// this badge on the homepage. `hidden` keeps it out of the page and the
// accessibility tree, and `loading="lazy"` keeps a hidden image from loading.
const GOODAITOOLS_BADGE_HTML =
  '<div hidden><a href="https://goodaitools.com/ai/agent-native-anc-dev"><img src="/goodaitools-badge.png" alt="Listed on Good AI Tools" width="207" height="54" loading="lazy"></a></div>';

// The alt of the CLI social card: its three lines and the site's closing line.
const CLI_OG_IMAGE_ALT =
  'anc.dev, the agent-native standard: MUST run without prompting, SHOULD speak machine-first, MAY decorate when a TTY is open. One bar for agent-readiness, on two surfaces.';

// The six web-audit display categories (ids + names mirror
// src/data/web-audit/registry.yaml `categories`; description is homepage
// display copy). No tier: MUST/SHOULD/MAY is a per-check obligation, and a
// category groups a mix of tiers, so a group-level tier would misuse the
// keyword. The web surface is an audit against external specs — anc does
// not own these standards (R10).
export const WEB_CHECKS = [
  {
    id: 'C1',
    title: 'Discoverability',
    desc: '<code>robots.txt</code>, <code>sitemap.xml</code>, Link headers, DNS-AID under <code>_agents</code>.',
  },
  {
    id: 'C2',
    title: 'Content for agents',
    desc: '<code>llms.txt</code>, <code>Accept: text/markdown</code>, JSON-LD, semantic landmarks.',
  },
  {
    id: 'C3',
    title: 'Bot &amp; crawl policy',
    desc: 'AI-crawler rules, Content-Signal, <code>security.txt</code>, Web Bot Auth.',
  },
  {
    id: 'C4',
    title: 'API',
    desc: 'OpenAPI description, JSON Schemas, <code>.well-known/api-catalog</code>.',
  },
  {
    id: 'C5',
    title: 'MCP',
    desc: 'Initialize handshake, <code>tools/list</code>, error codes, CORS, SEP-2127 server card.',
  },
  {
    id: 'C6',
    title: 'Agent discovery &amp; auth',
    desc: 'A2A agent card, agent-skills index, OAuth discovery, <code>auth.md</code>.',
  },
];

/** Decorate the hero H1: keep "agent-native" unbreakable, accent the last word. */
function decorateTitle(title) {
  const escaped = escHtml(title);
  return escaped
    .replace(/(\S+)\s*$/, '<span class="accent">$1</span>')
    .replace(/agent-native/, '<span class="nowrap">agent-native</span>');
}

/** Hero proof panel — real scorecard data for the top leaderboard tool. */
function buildHeroCard(top, principles) {
  const name = escHtml(top.tool.name);
  const pct = top.scorecard.badge.score_pct;
  const band = bandOf(pct);
  const { met, total, details } = top.principleScore;
  const principleBand = bandOf((met / total) * 100);

  const crowStatus = { pass: 'pass', partial: 'warn', fail: 'fail', skip: 'warn' };
  // Three proof rows: the first two principles plus the first non-passing
  // one (falls back to the third) so the card shows honest texture, not a
  // wall of "pass".
  const firstNonPass = details.findIndex((d) => d.status !== 'pass');
  const rowIdx = [...new Set([0, 1, firstNonPass === -1 ? 2 : firstNonPass])].slice(0, 3);
  const crows = rowIdx
    .map((i) => {
      const d = details[i];
      const st = crowStatus[d.status] ?? 'warn';
      const title = principles[i] ? escHtml(principles[i].title.replace(/^P\d+:\s*/, '')) : escHtml(d.group);
      return `      <div class="crow"><span class="id">P${i + 1}</span> ${title} <span class="st ${st}">${st}</span></div>`;
    })
    .join('\n');

  return `    <aside class="card ${band}" data-s="cli" aria-label="Scorecard for ${name}">
      <div class="card__bar"><span aria-hidden="true">●●●</span><span class="card__bar-right">anc · scorecard</span></div>
      <div class="card__cmd"><span class="p">$</span> anc audit ${name} --json</div>
      <div class="card__scores">
        <div class="bigscore ${band}"><span class="bigscore__n">${pct}</span><span class="bigscore__l">score</span>${renderMeter(pct, { num: null })}</div>
        <div class="bigscore ${principleBand}"><span class="bigscore__n">${met}/${total}</span><span class="bigscore__l">principles met</span>${renderMeter((met / total) * 100, { num: null })}</div>
      </div>
      <div class="card__rows">
${crows}
      </div>
    </aside>`;
}

/** Compact board rows — top N entries, each row a link to its result page. */
function buildCliBoardRows(leaderboard) {
  return leaderboard
    .slice(0, BOARD_ROWS)
    .map((entry) => {
      const pct = entry.scorecard.badge.score_pct;
      const name = escHtml(entry.tool.name);
      const desc = escHtml(entry.tool.description ?? '');
      // Without a name of its own the row announces as its own contents, which
      // read as a number salad: rank digits, tool, description, bare score.
      const label = escHtml(`${entry.tool.name}, score ${pct} percent, rank ${entry.rank}`);
      return `        <a class="lrow ${bandOf(pct)}" aria-label="${label}" href="${scorePath(name)}"><span class="rank" aria-hidden="true">${String(entry.rank).padStart(2, '0')}</span><span class="name">${name} <span class="name-sub">${desc}</span></span>${renderMeter(pct)}</a>`;
    })
    .join('\n');
}

/** Markdown CLI board slice for index.md — baked at build, no form widgets. */
function buildCliBoardMarkdown(leaderboard) {
  const rows = leaderboard.slice(0, BOARD_ROWS).map((entry) => {
    const pct = entry.scorecard.badge.score_pct;
    const name = entry.tool.name;
    return `| ${entry.rank} | [${name}](${scorePath(name)}) | ${pct}% |`;
  });
  return ['| # | Tool | Score |', '|---|------|-------|', ...rows, ''].join('\n');
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function buildSpecRows(principles) {
  return principles
    .map((p) => {
      const tier = principleTier(p.n);
      const title = escHtml(p.title.replace(/^P\d+:\s*/, ''));
      const desc = escHtml(p.shortDesc);
      return `      <li class="spec__row tier-${tier.toLowerCase()}"><span class="spec__id">P${p.n}</span><div class="spec__body"><div class="spec__head"><a class="spec__title" href="/p${p.n}">${title}</a><span class="tier">${tier}</span></div><p class="spec__desc">${desc}</p></div></li>`;
    })
    .join('\n');
}

export function buildWebCheckRows() {
  // No tier chip: MUST/SHOULD/MAY is a per-check obligation, and these rows
  // are categories (each a mix of tiers). The tiers live on the individual
  // check rows of the /web-audit scorecard, not on the category summary.
  return WEB_CHECKS.map(
    (c) =>
      `      <li class="spec__row spec__row--untiered"><span class="spec__id">${c.id}</span><div class="spec__body"><div class="spec__head"><a class="spec__title" href="${auditPath({ lane: 'web' })}">${c.title}</a></div><p class="spec__desc">${c.desc}</p></div></li>`,
  ).join('\n');
}

/**
 * Build the homepage body HTML — hero with scorecard proof, the toggle-driven
 * board + try-form section, and the principles/checks spec index.
 *
 * @param {string} introTitle
 * @param {string} introLede
 * @param {string} useItHtml — pre-rendered <p class="use-note">…</p>
 * @param {Array<{n: number, title: string, shortDesc: string}>} principles
 * @param {Array} leaderboard — from computeLeaderboard()
 * @param {string} webHeroHtml — baked web proof card (from hero-anc.dev.json)
 * @param {'web'|'cli'} lane — the lane whose radio ships checked
 * @returns {string}
 */
function buildHomepageBody(introTitle, introLede, useItHtml, principles, leaderboard, webHeroHtml, lane) {
  return `<section class="hero">
  <div class="container hero__grid">
    <div>
      <h1 class="hero__title">${decorateTitle(introTitle)}</h1>
      <p class="hero__lede">${escHtml(introLede)}</p>
      <div class="hero__cta">
        <a class="btn btn--primary" href="${auditPath({ lane: 'web' })}">Audit your site&nbsp;▸</a>
        <a class="btn btn--ghost" href="${GUIDES_PATH}">Read the guides</a>
      </div>
    </div>
    <div class="hero__proof">
${buildHeroCard(leaderboard[0], principles)}
${webHeroHtml}
    </div>
  </div>
</section>
<div class="scope">
  <section class="board-section band-surface" id="board" aria-labelledby="board-heading">
    <div class="container">
      <div class="board-head">
        <div>
          <h2 id="board-heading">See where things stand</h2>
          <p data-s="cli">Curated CLIs, ranked by credit-weighted agent-readiness.</p>
          <p data-s="web">Public sites, ranked by agent-readiness on the checks that apply to each.</p>
        </div>
        <div class="board-controls">
${renderAuditForm({ idPrefix: 'home', lane })}
        </div>
      </div>
      <div class="board" data-s="cli" role="group" aria-label="Top CLI tools">
${buildCliBoardRows(leaderboard)}
      </div>
      <div class="board" data-s="web" role="group" aria-label="Top websites">
{{WEB_BOARD_ROWS}}
      </div>
      <p class="board-rubric" data-s="cli">Scored against the <strong>${principles.length} principles</strong>. Run <code>anc audit &lt;tool&gt;</code> locally for source + project depth. <a href="${leaderboardPath({ lane: 'cli' })}">Full board&nbsp;▸</a></p>
      <p class="board-rubric" data-s="web">Scored against the emerging agent-web standards: <code>MCP</code>, <code>llms.txt</code>, <code>OpenAPI</code>, JSON Schema, discovery. anc audits; it doesn't own them. <a href="${leaderboardPath({ lane: 'web' })}">Full board&nbsp;▸</a></p>
    </div>
  </section>
  <section class="spec-section" id="principles">
    <div class="container">
      <div data-s="cli">
        <h2>${capitalize(countWord(principles.length))} principles for a CLI</h2>
        <p class="sub">The standard anc.dev authors. Each is a testable contract with a MUST / SHOULD / MAY obligation and a named failure mode.</p>
      </div>
      <div data-s="web">
        <h2>${capitalize(countWord(WEB_CHECKS.length))} areas the audit checks on a website</h2>
        <p class="sub">Not a standard anc owns; an audit of your agent-facing surface against what the ecosystem is converging on.</p>
      </div>
      <ol class="spec" data-s="cli" aria-label="The ${countWord(principles.length)} principles">
${buildSpecRows(principles)}
      </ol>
      <ol class="spec" data-s="web" aria-label="The ${countWord(WEB_CHECKS.length)} areas of web checks">
${buildWebCheckRows()}
      </ol>
      <p class="spec-section__more">Read <a href="${READINESS_GUIDE_PATH}">how to check if your website is ready for AI agents</a>, and the <a href="${GUIDES_PATH}">guides</a> for the fix behind each check. For CLI tools, read <a href="${CLI_GUIDE_PATH}">how to build agent-friendly CLI tools</a>.</p>
    </div>
  </section>
</div>
<section class="use-note-section" aria-label="How to use anc.dev">
  <div class="container">
    ${useItHtml}
  </div>
</section>
${GOODAITOOLS_BADGE_HTML}`;
}

/**
 * Emit dist/index.html and dist/index.md, then dist/cli.html and dist/cli.md
 * from the same body with the CLI lane selected. The intro is sourced from three
 * single-responsibility sidecars in content/:
 *
 *   _intro.md         — H1 + hero subhead + philosophy paragraph. Sources
 *                       title / description / summary extractors.
 *   _spec-context.md  — RFC tiers + deep-linking + leaderboard pointers.
 *                       Not rendered on /; concatenated into llms-full.txt
 *                       for agent-facing context.
 *   _use.md           — install/skill/MCP paragraph. Mirrored in index.md;
 *                       concatenated into llms-full.txt.
 *
 * The three sidecar sources are returned so 09-llms-emit.mjs can
 * concatenate them in reading order without re-reading the filesystem.
 *
 * @param {object} args
 * @param {string} args.distDir
 * @param {string} args.contentDir
 * @param {string} args.themeInit
 * @param {Array<{n: number, title: string, shortDesc: string, sourceDate: string}>} args.principles
 * @param {Array} args.leaderboard — ranked entries from computeLeaderboard()
 * @param {string} args.boardDate — the CLI board's content date (08-scorecards-emit.mjs)
 * @param {(...paths: string[]) => string} args.fileDate newest last-commit day
 *   among files (content-dates.mjs loadFileDates)
 * @param {ReturnType<typeof import('./head-dates.mjs').loadHeadDates>} args.pageDate
 * @returns {Promise<{introTitle: string, introSummary: string, introSource: string, specContextSource: string, useSource: string, introLede: string, dateModified: string}>}
 */
export async function emitHomepage({
  distDir,
  contentDir,
  themeInit,
  principles,
  leaderboard,
  boardDate,
  fileDate,
  pageDate,
}) {
  if (!Array.isArray(leaderboard) || leaderboard.length === 0) {
    throw new Error('emitHomepage: leaderboard is empty — board data must be computed before the homepage emits');
  }
  const [introSource, specContextSource, useSource] = await Promise.all([
    readFile(join(contentDir, '_intro.md'), 'utf8'),
    readFile(join(contentDir, '_spec-context.md'), 'utf8'),
    readFile(join(contentDir, '_use.md'), 'utf8'),
  ]);
  const introTitle = extractTitle(introSource);
  const introSummary = extractIntroSummary(introSource);
  const introDescription = extractDescription(introSource);
  const introLede = extractFirstParagraph(introSource);

  const useRendered = (await renderMarkdown(useSource)).trim();
  // Single-paragraph sidecar: renderMarkdown emits exactly one top-level
  // <p>. Inject the BEM class onto it; any other shape is a content bug.
  if (!useRendered.startsWith('<p>')) {
    throw new Error(`_use.md must render as a single <p>; got: ${useRendered.slice(0, 80)}`);
  }
  const useItHtml = useRendered.replace(/^<p>/, '<p class="use-note">');

  // Web hero is a deliberate build-time snapshot (not live R2). Lag is honest;
  // refresh src/data/web-audit/hero-anc.dev.json when the live score drifts.
  const heroSnapshotPath = join(contentDir, '..', 'src', 'data', 'web-audit', 'hero-anc.dev.json');
  let webHeroHtml = buildWebHeroCardEmptyState();
  try {
    const raw = JSON.parse(await readFile(heroSnapshotPath, 'utf8'));
    webHeroHtml = buildWebHeroCardFromSnapshot(raw);
  } catch {
    webHeroHtml = buildWebHeroCardEmptyState();
  }

  // This module and the shared form author the hero, web-check, and twin copy.
  const inputDay = newestDate([
    boardDate,
    ...principles.map((p) => p.sourceDate),
    fileDate(
      join(contentDir, '_intro.md'),
      join(contentDir, '_use.md'),
      heroSnapshotPath,
      fileURLToPath(import.meta.url),
      fileURLToPath(new URL('./audit-form.mjs', import.meta.url)),
    ),
  ]);
  const head = { title: introTitle, headTitle: HOME_HEAD_TITLE, description: introDescription, canonicalPath: '/' };
  const dateModified = pageDate(head, inputDay);

  const homepageShell = {
    ...head,
    themeInitJs: themeInit,
    isIndex: true,
    lane: 'both',
    // Homepage carries the audit entry form; /js/audit-entry.js loads
    // Turnstile on the first interaction and takes the submit click.
    extraScripts: ['/js/audit-entry.js', WEBMCP_SCRIPT],
    dateModified,
  };
  const pageBody = (lane) =>
    buildHomepageBody(introTitle, introLede, useItHtml, principles, leaderboard, webHeroHtml, lane);
  await writeFile(join(distDir, 'index.html'), emitShell({ ...homepageShell, bodyHtml: pageBody('web') }));

  // The CLI lane's own URL serves the homepage with the CLI radio checked in
  // the markup, so the lane shows from the first byte. It is a page, not a
  // redirect, so a link preview reads its card. The canonical stays the
  // homepage, whose content this is, and the sitemap lists no second URL.
  await writeFile(
    join(distDir, 'cli.html'),
    emitShell({
      ...homepageShell,
      bodyHtml: pageBody('cli'),
      markdownTwinPath: `${CLI_LANE_PATH}.md`,
      ogUrlPath: CLI_LANE_PATH,
      ogImage: CLI_OG_IMAGE_VERSIONED_PATH,
      ogImageAlt: CLI_OG_IMAGE_ALT,
    }),
  );

  // index.md — content-only markdown twin, prefixed with title/description/
  // url/dateModified frontmatter so agents fetching it get the same metadata
  // the HTML carries in <head>. The entry form is interactive (button-based
  // chip examples); content extractors and agents fetching the twin need
  // the same examples surfaced as inline code so the homepage contract
  // holds without JavaScript.
  const indexMdLines = [
    `# ${introTitle}`,
    '',
    introLede,
    '',
    useSource.trim(),
    '',
    '## Web leaderboard',
    '',
    '{{WEB_BOARD_ROWS}}',
    '',
    '## CLI leaderboard',
    '',
    buildCliBoardMarkdown(leaderboard),
    '## Audit a website or a CLI tool, live.',
    '',
    'Pick Website or CLI on the homepage form or the [audit page](' +
      AUDIT_PATH +
      ') and enter a target. A website target is a domain or a URL: `anc.dev`, `modelcontextprotocol.io`. A CLI target is a tool name, an install command, or a GitHub URL: `ripgrep`, `cargo binstall ouch`, `npm install -g cowsay`, `pip install black`, `uv tool install rclone`, `github.com/cli/cli`. [Install `anc` locally](/install) for source and project depth.',
    '',
    '## Guides',
    '',
    `- [How do I check if my website is ready for AI agents?](${READINESS_GUIDE_PATH}): run the audit, read the scorecard, and choose what to fix first.`,
    `- [All guides](${GUIDES_PATH}): one answer per topic, each linking its checks and fixes.`,
    '',
    '## CLI standard',
    '',
    `- [How do I build agent-friendly CLI tools?](${CLI_GUIDE_PATH}): the eight principles as the steps a maintainer takes.`,
    ...principles.map((p) => `- [${p.title}](/p${p.n}) — ${p.shortDesc}`),
    '',
  ];
  const indexMd = indexMdLines.join('\n');
  await writeFile(join(distDir, 'index.md'), composeTwin({ ...head, dateModified }, indexMd));
  await writeFile(
    join(distDir, 'cli.md'),
    composeTwin({ ...head, canonicalPath: CLI_LANE_PATH, dateModified }, indexMd),
  );

  return { introTitle, introSummary, introSource, specContextSource, useSource, introLede, dateModified };
}
