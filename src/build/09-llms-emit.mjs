// llms.txt + llms-full.txt emit. Section 9 of the build pipeline.
//
// llms.txt is the structured index per https://llmstxt.org/ — H1 title, a
// `>` summary line, then sections listing every page as a markdown link.
// llms-full.txt embeds each page's markdown body verbatim with the .md-twin
// absolutification policy so site-relative links resolve when an agent
// fetches /llms-full.txt directly.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SCORECARDS_PATH, scoreMarkdownPath } from '../shared/audit-routes';
import { MCP_DISCOVERY_DOCUMENTS } from '../shared/mcp-discovery';
import { CANONICAL_SITE_URL } from '../shared/site-url';
import { skillArchivePath } from '../shared/skill-package-routes';
import { COVERAGE_TITLE } from './coverage.mjs';
import { buildLlmsFull, buildLlmsIndex } from './llms.mjs';
import { buildLeaderboardMarkdown } from './scorecards-render.mjs';
import { skillPageTitle } from './skill-page.mjs';
import { absolutifyMarkdownLinks } from './util.mjs';

/**
 * Emit dist/llms.txt and dist/llms-full.txt.
 *
 * The intro section of llms-full.txt concatenates three sidecar files
 * sourced by 06-homepage.mjs (introSource + specContextSource +
 * useSource) so the agent-facing surface keeps the full reading order
 * while the rendered homepage hero stays scoped to lede + use-it.
 *
 * @param {object} args
 * @param {string} args.distDir
 * @param {string} args.introTitle
 * @param {string} args.introSummary
 * @param {string} args.introSource          — content/_intro.md body (H1 + lede)
 * @param {string} args.specContextSource    — content/_spec-context.md body
 * @param {string} args.useSource            — content/_use.md body
 * @param {Array<{n: number, slug: string, title: string, source: string}>} args.principles
 * @param {Array<{name: string, source: string, title: string}>} args.subPageData
 * @param {Awaited<ReturnType<typeof import('./16-guides.mjs').emitGuides>>} args.guides
 * @param {Array<object>} args.leaderboard         — per-tool entries; .tool.name is the canonical slug
 * @param {Array<{domain: string, name: string}>} args.webSeedEntries — the curated website seed
 * @param {string} args.coverageMarkdown            — pre-built coverage page body
 * @param {object} args.skillRecord                 — the skill record; .name embedded in the section heading
 * @param {string} args.skillMarkdown               — pre-built skill page body
 */
/**
 * Each curated tool's markdown twin, alphabetical so the llms.txt index reads
 * as a browseable directory; the leaderboard owns rank order.
 * @param {Array<{tool: {name: string}}>} leaderboard
 * @returns {Array<{name: string, path: string}>}
 */
export function scorecardTwinLinks(leaderboard) {
  return leaderboard
    .map((e) => ({ name: e.tool.name, path: scoreMarkdownPath(e.tool.name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Each curated website's markdown twin, in seed order and named by its domain,
 * so no link text repeats one in the CLI list (a display label can: "anc").
 * @param {Array<{domain: string}>} entries
 * @returns {Array<{name: string, path: string}>}
 */
export function websiteScorecardLinks(entries) {
  return entries.map((e) => ({ name: e.domain, path: scoreMarkdownPath(e.domain) }));
}

// llmstxt.org's H1 names the site; the homepage headline is not a name.
const LLMS_TITLE = new URL(CANONICAL_SITE_URL).hostname;

// Pages of measured figures: llms.txt lists them under `## Data`, not under `## Pages`.
const DATA_PAGES = ['pass-rates', 'agent-traffic'];

function dataPageLinks(subPageData) {
  return DATA_PAGES.map((name) => {
    const page = subPageData.find((s) => s.name === name);
    if (!page) throw new Error(`llms.txt: the data page "${name}" is not a built sub-page`);
    return { title: page.title, path: `/${name}.md` };
  });
}

export async function emitLlmsSurface({
  distDir,
  introTitle,
  introSummary,
  introSource,
  specContextSource,
  useSource,
  principles,
  subPageData,
  guides,
  leaderboard,
  webSeedEntries,
  coverageMarkdown,
  skillRecord,
  skillMarkdown,
}) {
  const webGuides = guides.pages.filter((page) => page.lane === 'web');
  const cliGuides = guides.pages.filter((page) => page.lane === 'cli');
  const guideLink = (page) => ({ title: page.question, path: `${page.path}.md` });

  const llmsIndex = buildLlmsIndex({
    introTitle: LLMS_TITLE,
    summary: introSummary,
    principles: principles.map((p) => ({ n: p.n, slug: p.slug, title: p.title })),
    guideLinks: [{ title: guides.index.title, path: `${guides.index.path}.md` }, ...webGuides.map(guideLink)],
    dataLinks: dataPageLinks(subPageData),
    cliGuideLinks: cliGuides.map(guideLink),
    subPages: subPageData.filter((s) => !DATA_PAGES.includes(s.name)).map((s) => ({ name: s.name, title: s.title })),
    // Surface the MCP wire entry points ahead of the human index so agents
    // reading llms.txt find the programmatic catalog before the prose pages.
    // Section title matches the convention streamsgrp uses.
    programmaticAccess: [
      // llmstxt.org makes each item a link, and GET /mcp answers 405, so the
      // item links the endpoint's description and names the endpoint itself.
      { label: 'MCP server (streamable HTTP)', path: '/mcp-docs.md', postEndpoint: '/mcp' },
      ...MCP_DISCOVERY_DOCUMENTS.map(({ label, path }) => ({ label, path })),
      { label: 'MCP client skill', path: '/mcp-skill.md' },
    ],
    scorecardLinks: [
      { name: 'CLI leaderboard', path: `${SCORECARDS_PATH}.md` },
      { name: 'Coverage Matrix', path: '/coverage.md' },
      ...scorecardTwinLinks(leaderboard),
    ],
    websiteScorecardLinks: websiteScorecardLinks(webSeedEntries),
    skillLinks: [
      {
        name: 'Skill (HTML)',
        path: '/skill.md',
        note: 'install steps, including the manual verifying install for agents without anc',
      },
      { name: 'Skill (canonical JSON)', path: '/skill.json', note: 'the record: version, archive URL, digest' },
      {
        name: 'Skill package (archive)',
        path: skillArchivePath(skillRecord.version),
        note: 'the package; check it against the record digest',
      },
    ],
  });
  await writeFile(join(distDir, 'llms.txt'), llmsIndex);

  // llms-full.txt embeds each page's markdown body verbatim. Apply the same
  // .md-twin absolutification policy so site-relative links resolve when an
  // agent fetches /llms-full.txt directly.
  const introFullSource = [introSource.trimEnd(), specContextSource.trim(), useSource.trim()].join('\n\n');
  const llmsFull = buildLlmsFull({
    sections: [
      { title: introTitle, body: absolutifyMarkdownLinks(introFullSource), htmlPath: '/', mdPath: '/index.md' },
      ...[...webGuides, ...cliGuides].map((page) => ({
        title: page.question,
        body: absolutifyMarkdownLinks(page.markdown),
        htmlPath: page.path,
        mdPath: `${page.path}.md`,
      })),
      ...principles.map((p) => ({
        title: p.title,
        body: absolutifyMarkdownLinks(p.source),
        htmlPath: `/p${p.n}`,
        mdPath: `/p${p.n}.md`,
      })),
      ...subPageData.map((s) => ({
        title: s.title,
        body: absolutifyMarkdownLinks(s.source),
        htmlPath: `/${s.name}`,
        mdPath: `/${s.name}.md`,
      })),
      {
        title: 'ANC 100 — Agent-Native CLI Leaderboard',
        body: absolutifyMarkdownLinks(buildLeaderboardMarkdown(leaderboard)),
        htmlPath: SCORECARDS_PATH,
        mdPath: `${SCORECARDS_PATH}.md`,
      },
      {
        title: COVERAGE_TITLE,
        body: absolutifyMarkdownLinks(coverageMarkdown),
        htmlPath: '/coverage',
        mdPath: '/coverage.md',
      },
      {
        title: skillPageTitle(skillRecord),
        body: absolutifyMarkdownLinks(skillMarkdown),
        htmlPath: '/skill',
        mdPath: '/skill.md',
      },
    ],
  });
  await writeFile(join(distDir, 'llms-full.txt'), llmsFull);
}
