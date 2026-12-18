// Orchestrator — turn content/ into dist/.
//
// Pipeline:
//   0. Regenerate src/worker/spec-version.gen.ts from VERSION files,
//      src/shared/principle-names.gen.mjs from the principle page titles, and
//      src/shared/og-image.gen.ts from the social card's bytes.
//   1. Copy static assets + bundle client JS (→ css/, fonts/, js/,
//      og-image.png, robots.txt).
//   2. sortedGlob principle files in numeric order.
//   3. Render each principle; pin H1 id to the locked filename slug.
//   4. Emit per-principle HTML pages wrapped in the production shell.
//   5. Emit each principle's markdown twin: title/description/url/
//      dateModified frontmatter plus the authored source with links
//      absolutified.
//   6. Build homepage — hero (title + lede) + principle listing (links to
//      /p{N} pages). No inline principle content on the index page.
//   7. Render audit.md + about.md + the rest of content/*.md into sub-pages
//      (HTML + markdown twins).
//   8. Scorecard pages — leaderboard + per-tool pages from registry.yaml
//      + scorecards/*.json. Emits dist/registry-index.json consumed by
//      stage 11.
//   9. Emit llms.txt + llms-full.txt.
//  10. Emit sitemap.xml, each <lastmod> the page's content date.
//  11. Emit dist/_internal/mcp-catalog.json — denormalized projection of
//      registry-index + principles + vendored spec for the Worker's MCP
//      module. Public path 404s; Worker reads via env.ASSETS.fetch.
//  12. Invariant check — no MUST/SHOULD/MAY leaked into <code> / <pre> /
//      <a>, locked anchors present on principle pages, principle twins
//      byte-match composeTwin(frontmatter, source).
//  13. Minify dist/ HTML, JSON, and CSS as a unified post step.
//
// Fail-fast: the invariant check throws on violation so CI/`bun run build`
// exits non-zero. Regression tests are the verification net. A shallow clone
// is refused before any stage runs, because every page's date comes from git
// history (content-dates.mjs). No page's date is earlier than the day its
// <title> or meta description last changed (head-dates.mjs).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { principleAskAi } from '../shared/ask-ai.ts';
import { API_SCORE_PATH, leaderboardPath, SCORECARDS_PATH, scorePath } from '../shared/audit-routes';
import { CLI_GUIDE_PATH } from '../shared/breadcrumb';
import { principleTier } from '../shared/scorecard-format.mjs';
import { WEBMCP_SCRIPT } from '../shared/webmcp-script.ts';
// Pipeline-stage modules sort in execution order via numeric filename
// prefixes (00-… → 06-…). Numbering is decorative; build() below is the
// actual order-enforcer. Shared helpers (content.mjs, render.mjs,
// shell.mjs, util.mjs, etc.) stay unnumbered because they don't represent
// a single pipeline stage.
import { generateSpecVersionModule } from './00-spec-version-gen.mjs';
import { generatePrincipleNamesModule } from './00a-principle-names-gen.mjs';
import { generateOgImageModule } from './00b-og-image-gen.mjs';
import { copyAssets } from './01-assets.mjs';
import { emitHomepage } from './06-homepage.mjs';
import { emitSubPages } from './07-subpages.mjs';
import { emitScorecardSurface } from './08-scorecards-emit.mjs';
import { emitLlmsSurface } from './09-llms-emit.mjs';
import { buildSitemap } from './10-sitemap.mjs';
import { emitMcpCatalog } from './11-mcp-catalog.mjs';
import { emitAgentReadiness, emitDiscovery } from './11a-discovery-emit.mjs';
import { minifyDist } from './12-minify-dist.mjs';
import { emitWebAuditContractFingerprint, emitWebAuditRegistry, emitWebRemediation } from './13-web-audit-registry.mjs';
import { emitWebSeedProjection, loadWebSeed } from './14-web-scorecards-emit.mjs';
import { emitWebAuditSkillPages } from './15-web-audit-skills.mjs';
import { emitGuides, GuideRegistryError, loadGuides } from './16-guides.mjs';
import { loadPassRates, passRatesWidget } from './17-pass-rates.mjs';
import { extractDefinitionParagraph, extractDescription, extractTitle } from './content.mjs';
import { ContentDateError, loadFileDates } from './content-dates.mjs';
import { loadHeadDates } from './head-dates.mjs';
import { renderMarkdown } from './render.mjs';
import { emitShell, emitShellTemplate } from './shell.mjs';
import { skillMdDescription } from './skill.mjs';
import { buildSkillPackage, emitSkillPackage, SKILL_PACKAGE_DIR } from './skill-package.mjs';
import { composeTwin, escHtml, parseFilename, sortedGlob } from './util.mjs';
import { WEB_AUDIT_REGISTRY_PATH, WEB_AUDIT_REMEDIATION_PATH } from './web-audit-contract-paths.mjs';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const CONTENT_DIR = join(REPO_ROOT, 'content');
const PRINCIPLES_DIR = join(CONTENT_DIR, 'principles');
const DIST_DIR = join(REPO_ROOT, 'dist');
const REGISTRY_PATH = join(REPO_ROOT, 'registry.yaml');
const HINTS_PATH = join(REPO_ROOT, 'discovery-hints.yaml');
const SCORECARDS_DIR = join(REPO_ROOT, 'scorecards');
const COVERAGE_MATRIX_PATH = join(REPO_ROOT, 'src', 'data', 'coverage-matrix.json');
const SKILL_DATA_PATH = join(REPO_ROOT, 'src', 'data', 'skill', 'skill.json');
const GUIDES_REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'guides.yaml');
const PASS_RATES_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'pass-rates.json');

const LOCKED_SLUGS = [
  'p1-non-interactive-by-default',
  'p2-structured-parseable-output',
  'p3-progressive-help-discovery',
  'p4-fail-fast-actionable-errors',
  'p5-safe-retries-mutation-boundaries',
  'p6-composable-predictable-command-structure',
  'p7-bounded-high-signal-responses',
  'p8-discoverable-skill-bundle',
];

async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
}

export async function runInvariantChecks(distDir, principleSlugs, principleSources) {
  // 1. No MUST / SHOULD / MAY bare words inside <code> / <pre> / <a>.
  //    Check every principle page (the index page no longer has inline
  //    principle content). The `\b` after the tag name keeps the regex
  //    from matching tags whose name merely starts with one of these
  //    letters (e.g. `<aside>` — added by the normative-block plugin).
  const codePreATextRe = /<(code|pre|a)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  for (const { n } of principleSources) {
    const html = await readFile(join(distDir, `p${n}.html`), 'utf8');
    for (const match of html.matchAll(codePreATextRe)) {
      const [, tag, block] = match;
      if (/<strong class="rfc-(must|should|may)"/.test(block)) {
        throw new Error(`invariant: RFC-keyword annotation leaked into <${tag}> in p${n}.html`);
      }
    }
  }

  // 2. Every §3.5 locked slug appears exactly once in its principle page.
  for (let i = 0; i < principleSlugs.length; i++) {
    const slug = principleSlugs[i];
    const n = i + 1;
    const html = await readFile(join(distDir, `p${n}.html`), 'utf8');
    const re = new RegExp(`id="${slug}"`, 'g');
    const count = (html.match(re) ?? []).length;
    if (count !== 1) {
      throw new Error(`invariant: locked slug ${slug} appears ${count}× in p${n}.html (want 1)`);
    }
  }

  // 3. Homepage links to every principle page.
  const indexHtml = await readFile(join(distDir, 'index.html'), 'utf8');
  for (let n = 1; n <= principleSlugs.length; n++) {
    if (!indexHtml.includes(`href="/p${n}"`)) {
      throw new Error(`invariant: index.html missing link to /p${n}`);
    }
  }

  // 4. dist/p<n>.md == composeTwin(frontmatter, content/principles/p<n>-*.md).
  // Twin-source equivalence: the twin is exactly the title/description/url/
  // dateModified frontmatter block plus the source with site-relative links
  // absolutified.
  // Re-deriving through the same composeTwin the emitter uses means emit and
  // check cannot drift, and any copy-edit that drifts the body still fails.
  for (const { n, sourcePath, dateModified } of principleSources) {
    const distContent = await readFile(join(distDir, `p${n}.md`), 'utf8');
    const sourceContent = await readFile(sourcePath, 'utf8');
    const expected = composeTwin(
      {
        title: extractTitle(sourceContent),
        description: extractDescription(sourceContent),
        canonicalPath: `/p${n}`,
        dateModified,
      },
      sourceContent,
    );
    if (distContent !== expected) {
      throw new Error(`invariant: dist/p${n}.md does not match frontmatter + absolutified ${sourcePath}`);
    }
  }

  // 5. Markdown-twin silence for the entry pages. The homepage and /audit
  // HTML carry the audit entry form; their markdown twins MUST NOT carry any
  // of that surface (no form markup, no JS reference, no Turnstile mention,
  // no /api/score documentation). An agent fetching either twin is pointed
  // at the MCP tools and `anc audit`; the form is HTML-only by design. A copy
  // edit that leaks any of these tokens into either twin fails the build.
  const FORBIDDEN_IN_ENTRY_MD = ['live-score', 'turnstile', 'challenges.cloudflare.com', API_SCORE_PATH];
  for (const twin of ['index.md', 'audit.md']) {
    const text = (await readFile(join(distDir, twin), 'utf8')).toLowerCase();
    for (const needle of FORBIDDEN_IN_ENTRY_MD) {
      if (text.includes(needle.toLowerCase())) {
        throw new Error(
          `invariant: dist/${twin} leaked the entry form's surface "${needle}". An entry page's markdown twin stays silent on the form by design.`,
        );
      }
    }
  }
}

export async function build({ pageDate = loadHeadDates() } = {}) {
  const fileDate = loadFileDates(REPO_ROOT);
  await ensureDir(DIST_DIR);

  // 0. Regenerate src/worker/spec-version.gen.ts from VERSION files BEFORE
  // copyAssets bundles the client/worker JS. The Worker imports the file via
  // a relative module path, so an out-of-date constant would otherwise ship
  // verbatim into the bundle even when the VERSION files have advanced. The
  // drift test (tests/spec-version-gen.test.ts) is the second guardrail.
  await generateSpecVersionModule();
  // The renderers imported principle-names.gen.mjs before this line, so a stale
  // copy stops the build here instead of rendering the old names.
  await generatePrincipleNamesModule();
  // The page shell imported og-image.gen.ts before this line, so a redrawn card
  // stops the build here for the same reason.
  await generateOgImageModule();
  // Read before any page is written, so a bad guide stops the build early.
  const guideSources = await loadGuides({
    guidesPath: GUIDES_REGISTRY_PATH,
    registryPath: WEB_AUDIT_REGISTRY_PATH,
    contentDir: CONTENT_DIR,
  });

  const passRates = await loadPassRates({ path: PASS_RATES_PATH, checkIds: guideSources.checkIds });
  for (const warning of passRates.warnings) console.warn(`warning: ${warning}`);

  // 1. Copy static assets + bundle client JS. themeInit inlined into every shell.
  // bundleClient also emits /js/live-score.js used by the homepage form.
  const { themeInit, laneInit } = await copyAssets({ repoRoot: REPO_ROOT, distDir: DIST_DIR });

  // 2. Sorted principle files.
  const principleFiles = await sortedGlob(PRINCIPLES_DIR);

  // 3. Render each principle. Two passes: parse + render everything first
  // so the page pass can build prev/next pagers from neighbor titles.
  const principles = [];
  for (const file of principleFiles) {
    const { n, slug } = parseFilename(file);
    const source = await readFile(file, 'utf8');
    let html = await renderMarkdown(source);
    // Pin H1 id + permalink href to the filename-derived locked slug so
    // authored H1 prose can't drift the §3.5 anchors. The "P{n}:" prefix is
    // stripped from the DISPLAYED H1 only — the doc__head numeral carries it
    // and the markdown twin keeps the authored bytes.
    html = html
      .replace(/<h1 id="[^"]*"/, `<h1 id="p${n}-${slug}"`)
      .replace(/(<h1 id="p\d+-[^"]*">[^<]*<a\s[^>]*href=")#[^"]*"/, `$1#p${n}-${slug}"`)
      .replace(new RegExp(`(<h1 id="p${n}-[^"]*">)P${n}:\\s*`), '$1');
    const title = extractTitle(source);
    const description = extractDescription(source);
    const shortDesc = extractDefinitionParagraph(source);
    const sourceDate = fileDate(file);
    const dateModified = pageDate({ canonicalPath: `/p${n}`, title, description }, sourceDate);
    const datePublished = fileDate.published(file);
    principles.push({
      n,
      slug,
      title,
      description,
      source,
      html,
      filename: file,
      shortDesc,
      sourceDate,
      dateModified,
      datePublished,
    });
  }

  // 4. Per-principle pages — the rendered markdown wrapped in the reading
  // treatment: breadcrumb, tier-colored P# head, audit-note callout, and a
  // prev/next pager. The markdown twin keeps the authored source bytes
  // behind its frontmatter block.
  for (const [i, p] of principles.entries()) {
    const { n, title, description, source, dateModified, datePublished } = p;
    const tier = principleTier(n);
    const shortTitle = (t) => escHtml(t.replace(/^P\d+:\s*/, ''));

    const head = `<div class="doc__head tier-${tier.toLowerCase()}"><span class="doc__num">P${n}</span><span class="tier">${tier}</span></div>`;
    const auditNote = `<div class="audit-note">Audited live by <code>anc audit &lt;tool&gt; --principle ${n}</code>: behavioral and source checks.</div>`;

    const prev =
      i > 0
        ? `<a class="prev" href="/p${principles[i - 1].n}"><span class="dir">◂ prev</span><span class="t">P${principles[i - 1].n} · ${shortTitle(principles[i - 1].title)}</span></a>`
        : `<a class="prev" href="${CLI_GUIDE_PATH}"><span class="dir">◂ prev</span><span class="t">CLI standard</span></a>`;
    const next =
      i < principles.length - 1
        ? `<a class="next" href="/p${principles[i + 1].n}"><span class="dir">next ▸</span><span class="t">P${principles[i + 1].n} · ${shortTitle(principles[i + 1].title)}</span></a>`
        : `<a class="next" href="${leaderboardPath({ lane: 'cli' })}"><span class="dir">next ▸</span><span class="t">The ANC 100</span></a>`;
    const pager = `<nav class="pager" aria-label="Principle pages">${prev}${next}</nav>`;

    // The audit-note sits ahead of the Requirements section when present,
    // else after the content.
    let body = p.html;
    if (body.includes('<h2 id="requirements">')) {
      body = body.replace('<h2 id="requirements">', `${auditNote}<h2 id="requirements">`);
    } else {
      body += auditNote;
    }

    const page = emitShell({
      title,
      description,
      canonicalPath: `/p${n}`,
      breadcrumb: `Principle ${n}`,
      askAi: principleAskAi(n),
      bodyHtml: `<article class="container doc">${head}${body}${pager}</article>`,
      themeInitJs: themeInit,
      extraScripts: [WEBMCP_SCRIPT],
      dateModified,
      datePublished,
    });
    await writeFile(join(DIST_DIR, `p${n}.html`), page);

    // 5. Markdown twin — title/description/url/dateModified frontmatter plus
    // the authored bytes with site-relative links absolutified, so `Accept: text/markdown`
    // agents fetching /p<n>.md get a self-describing, self-contained document.
    // Source authors `[text](/p3)`; the twin emits `[text](https://anc.dev/p3)`.
    await writeFile(
      join(DIST_DIR, `p${n}.md`),
      composeTwin({ title, description, canonicalPath: `/p${n}`, dateModified }, source),
    );
  }

  // 5b. Skill package — the archive, the version pointer, and the private
  // file copy, built once from the tracked skill tree. The record, the
  // discovery index, and the MCP skills extension all read this one result.
  const skillPackage = await buildSkillPackage(REPO_ROOT);
  await emitSkillPackage(skillPackage, DIST_DIR);

  // 6. Scorecard surface — leaderboard, per-tool pages, badges, coverage,
  // skill. Runs BEFORE the homepage because the homepage board panes render
  // the computed leaderboard rows.
  const {
    leaderboard,
    boardDate,
    pageDates,
    scorecardPaths,
    badgePaths,
    coverageMarkdown,
    skillRecord,
    skillMarkdown,
  } = await emitScorecardSurface({
    distDir: DIST_DIR,
    registryPath: REGISTRY_PATH,
    hintsPath: HINTS_PATH,
    coverageMatrixPath: COVERAGE_MATRIX_PATH,
    skillDataPath: SKILL_DATA_PATH,
    skillVersionPath: join(REPO_ROOT, SKILL_PACKAGE_DIR, 'VERSION'),
    skillPackage,
    scorecardsDir: SCORECARDS_DIR,
    themeInit,
    laneInit,
    fileDate,
    pageDate,
  });

  // 6a. Web seed — the domain list feeding the 11d runtime projection.
  // Every web board surface renders from R2 at request time; the build
  // only projects the seed for the Worker to read.
  const webSeed = await loadWebSeed(join(REPO_ROOT, 'src', 'data', 'web-audit', 'seed.yaml'));
  for (const w of webSeed.warnings) console.warn(`warning: ${w}`);

  // 6b. Homepage — instrument hero + toggle-driven boards + spec index.
  const {
    introTitle,
    introSummary,
    introSource,
    specContextSource,
    useSource,
    dateModified: homepageDate,
  } = await emitHomepage({
    distDir: DIST_DIR,
    contentDir: CONTENT_DIR,
    themeInit,
    principles,
    leaderboard,
    boardDate,
    fileDate,
    pageDate,
  });

  // 7. content-driven sub-pages (HTML + MD twin via shared pipeline).
  const subPageData = await emitSubPages({
    distDir: DIST_DIR,
    contentDir: CONTENT_DIR,
    themeInit,
    fileDate,
    pageDate,
    widgets: {
      'pass-rates': await passRatesWidget({
        loaded: guideSources,
        remediationPath: WEB_AUDIT_REMEDIATION_PATH,
        passRates,
      }),
    },
  });

  // 8. Guides and the /guides index, before the llms stage that carries their
  // bodies and before the sitemap that lists them.
  const guideStats = await emitGuides({
    distDir: DIST_DIR,
    loaded: guideSources,
    remediationPath: WEB_AUDIT_REMEDIATION_PATH,
    passRates,
    themeInit,
    fileDate,
    pageDate,
  });

  // 9. llms.txt + llms-full.txt (includes scorecard + skill sections).
  await emitLlmsSurface({
    distDir: DIST_DIR,
    introTitle,
    introSummary,
    introSource,
    specContextSource,
    useSource,
    principles,
    subPageData,
    guides: guideStats,
    leaderboard,
    webSeedEntries: webSeed.entries,
    coverageMarkdown,
    skillRecord,
    skillMarkdown,
  });

  // 9b. Worker page shell template. The Worker's shell-template module
  // fetches this asset to wrap its rendered pages (result pages, the
  // scoring page) in the same shell as static pages. The `/_internal/*` namespace is
  // intercepted by the Worker entry so direct user access returns 404 —
  // the file exists for internal env.ASSETS fetches only. Filename
  // mirrors the URL path so a future reader greps `score-live` and
  // finds both ends.
  await ensureDir(join(DIST_DIR, '_internal'));
  await writeFile(join(DIST_DIR, '_internal', 'score-live-shell.html'), emitShellTemplate({ themeInitJs: themeInit }));

  // 9c. Web-audit fix skills — one content page per check at /fix/<id>
  // (+ .md twin), generated from the registry + remediation catalog. Runs
  // BEFORE the sitemap, which lists every page it emits, and before the
  // agent-readiness stage, whose agent-skills discovery index lists the
  // pages with digests.
  const webAuditSkillStats = await emitWebAuditSkillPages({
    distDir: DIST_DIR,
    registryPath: WEB_AUDIT_REGISTRY_PATH,
    remediationPath: WEB_AUDIT_REMEDIATION_PATH,
    guidesPath: guideSources.guidesPath,
    guideByCheck: guideSources.guideByCheck,
    passRates,
    themeInit,
    fileDate,
    pageDate,
  });

  // 10. Sitemap (includes scorecard paths). /install (CLI) and /skill (skill
  // bundle) are indexed for humans; /skill.json carries X-Robots-Tag: noindex
  // so it stays out of the sitemap.
  // Both lanes list their result pages: a seeded host's page is indexable
  // (the result route drops noindex for a seed member), so leaving it out is
  // the difference between a crawlable corpus and pages nothing points at. An
  // on-demand host keeps noindex and stays unlisted. A seeded host's page
  // renders from R2 at request time, so the build has no date for it and
  // lists it without <lastmod>.
  const lastmods = new Map([
    ['/', homepageDate],
    ...principles.map((p) => [`/p${p.n}`, p.dateModified]),
    ...subPageData.map((page) => [`/${page.name}`, page.dateModified]),
    ...pageDates,
    ...webSeed.entries.map((entry) => [scorePath(entry.domain), null]),
    ...guideStats.pageDates,
    ...webAuditSkillStats.pageDates,
  ]);
  const sitemap = buildSitemap({
    principleNumbers: principles.map((p) => p.n),
    extraPaths: [
      SCORECARDS_PATH,
      '/coverage',
      '/install',
      '/skill',
      '/badge',
      '/web-scorecard-schema',
      '/pass-rates',
      '/agent-traffic',
      ...guideStats.paths,
      ...scorecardPaths,
      ...webSeed.entries.map((entry) => scorePath(entry.domain)),
      ...webAuditSkillStats.fixPaths,
    ],
    lastmodOf: (path) => lastmods.get(path),
  });
  await writeFile(join(DIST_DIR, 'sitemap.xml'), sitemap);

  // 11. MCP catalog — denormalized projection consumed by the Worker's
  // MCP module via env.ASSETS.fetch. Runs AFTER registry-index.json is
  // emitted (08) and AFTER sitemap so its emission cannot race with
  // upstream artifacts. Lives at /_internal/mcp-catalog.json which the
  // Worker's dispatch interceptor hard-404s from public access (the
  // Worker's own ASSETS fetch bypasses by not re-entering dispatch).
  const mcpCatalogStats = await emitMcpCatalog({ distDir: DIST_DIR, repoRoot: REPO_ROOT });

  // 11a. Discoverability — .well-known/{mcp, ai.txt, security.txt}.
  // The MCP JSON pointer's `documentation` field references
  // /mcp-skill.md (rendered at stage 7), so this stage MUST run after
  // the sub-pages stage. The contact address pinned in security.txt
  // and ai.txt is the operator's canonical inbox; the constant lives
  // in 11a-discovery-emit.mjs.
  const discoveryStats = await emitDiscovery({ distDir: DIST_DIR });

  // 11b. Agent-readiness discovery surfaces — .well-known/{api-catalog,
  // agent-skills/index.json} + auth.md. MCP descriptor aliases are
  // Worker-served from dist/_internal/mcp-server-card.json (SEP-1649 canonical path).
  const agentReadinessStats = await emitAgentReadiness({
    distDir: DIST_DIR,
    webAuditSkills: webAuditSkillStats.pages,
    skillRecord,
    skillDescription: skillMdDescription(skillPackage),
  });

  // 11c. Web-audit registry — normalized JSON projection of the vendored
  // registry, consumed by the Worker's web-audit engine via
  // env.ASSETS.fetch. Same /_internal/ privacy posture as the MCP catalog.
  // The server card check's required fields come from the vendored schema.
  const webAuditRegistryStats = await emitWebAuditRegistry({
    registryPath: WEB_AUDIT_REGISTRY_PATH,
    distDir: DIST_DIR,
  });

  // 11c-bis. Web-audit remediation catalog — projected from remediation.yaml,
  // validated 1:1 against the registry check ids, read per-isolate by the
  // get_web_remediation MCP tool.
  const webRemediationStats = await emitWebRemediation({
    remediationPath: WEB_AUDIT_REMEDIATION_PATH,
    registryPath: WEB_AUDIT_REGISTRY_PATH,
    distDir: DIST_DIR,
  });

  // 11c-ter. The vendoring contract's fingerprint, which the version signal serves.
  await emitWebAuditContractFingerprint({ distDir: DIST_DIR });

  // 11d. Web-seed projection. Consumes the seed loaded at stage 6a and
  // emits the runtime domain list the Worker's rescore Workflow and
  // seed-membership check read.
  const webSeedStats = await emitWebSeedProjection({
    distDir: DIST_DIR,
    seed: webSeed,
  });

  // 12. Invariant check — fails fast if any critical contract slips.
  await runInvariantChecks(
    DIST_DIR,
    LOCKED_SLUGS,
    principles.map((p) => ({ n: p.n, sourcePath: p.filename, dateModified: p.dateModified })),
  );

  // 13. Minify dist/ HTML, JSON, and CSS. Runs after invariants so the
  // validators see pristine output and the minifier is the last hand on
  // the wire format.
  const minifyStats = await minifyDist(DIST_DIR);

  const scorecardPageCount = scorecardPaths.length;
  const leaderboardPageCount = 1; // the leaderboard index, counted in htmlPages but not scorecardPages
  // 7: check, install, about, badge, changelog, methodology, coverage
  // (scorecard-schema is in subPages but counts under the sub-pages tally
  // emitted alongside; skill.html is also emitted separately. The
  // build-summary shape predates badge/skill/scorecard-schema and is
  // approximate — it exists to confirm "build produced ~the expected
  // number of files," not as a precise contract.)
  const extraPages = 7;
  return {
    principles: principles.length,
    htmlPages: principles.length + extraPages + scorecardPageCount + leaderboardPageCount,
    mdPages: principles.length + extraPages + scorecardPageCount + leaderboardPageCount,
    extras: extraPages,
    scorecardPages: scorecardPageCount,
    badgeSvgs: badgePaths.length,
    mcpCatalog: mcpCatalogStats,
    discovery: discoveryStats,
    agentReadiness: agentReadinessStats,
    webAuditRegistry: webAuditRegistryStats,
    webRemediation: webRemediationStats,
    webSeed: webSeedStats,
    minified: minifyStats,
  };
}

if (import.meta.main) {
  try {
    const summary = await build();
    console.log('build complete:', summary);
  } catch (err) {
    if (!(err instanceof ContentDateError || err instanceof GuideRegistryError)) throw err;
    console.error(`error: ${err.message}`);
    process.exit(1);
  }
}
