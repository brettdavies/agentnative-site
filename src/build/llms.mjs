// Emit dist/llms.txt and dist/llms-full.txt per llmstxt.org + eng review A5.
//
// llms.txt layout (short index):
//   # <Title>
//   > <one-paragraph summary>
//
//   ## Principles
//   - [P1 — Non-Interactive by Default](/p1.md)
//   ...
//
//   ## Pages
//   - [Audit your CLI](/audit.md)
//   - [About this standard](/about.md)
//
//   ## Website scorecards
//   - [example.com](/score/example.com/md)
//
//   ## CLI scorecards
//   - [CLI leaderboard](/scorecards.md)
//
// llms-full.txt layout (A5 format): each section is
//   # <Title>
//
//   Source: <html-url>
//   Canonical-Markdown: <md-url>
//
//   <body verbatim>
//
//   ---
//
// Sections shipped in llms-full: _intro, p1..p8, audit, about.

import { resolveBaseUrl } from './util.mjs';

/**
 * Build the short llms.txt index.
 *
 * @param {object} args
 * @param {string} args.introTitle Title for the H1 (taken from _intro.md).
 * @param {string} args.summary Short paragraph summary (from _intro.md).
 * @param {Array<{ n: number, slug: string, title: string }>} args.principles
 * @param {Array<{ name: string, title: string }>=} args.subPages
 * @param {Array<{ name: string, path: string }>=} args.scorecardLinks
 * @param {Array<{ name: string, path: string }>=} args.websiteScorecardLinks
 * @param {Array<{ name: string, path: string, note?: string }>=} args.skillLinks
 * @param {Array<{ label: string, path: string, postEndpoint?: string }>=} args.programmaticAccess
 *        Optional Programmatic access section. An entry with `postEndpoint`
 *        links the document at `path` and names that endpoint in its notes.
 *        When provided, renders between the summary and Principles.
 * @param {string=} args.baseUrl
 */
export function buildLlmsIndex({
  introTitle,
  summary,
  principles,
  subPages = [],
  scorecardLinks = [],
  websiteScorecardLinks = [],
  skillLinks = [],
  programmaticAccess = [],
  baseUrl,
}) {
  const base = resolveBaseUrl(baseUrl);

  const lines = [];
  lines.push(`# ${introTitle}`);
  lines.push('');
  lines.push(`> ${summary}`);
  lines.push('');
  if (programmaticAccess.length > 0) {
    lines.push('## Programmatic access');
    lines.push('');
    for (const entry of programmaticAccess) {
      const notes = entry.postEndpoint ? `: \`POST ${base}${entry.postEndpoint}\`` : '';
      lines.push(`- [${entry.label}](${base}${entry.path})${notes}`);
    }
    lines.push('');
    lines.push(
      `No authentication. Connect now: POST JSON-RPC to \`${base}/mcp\` — legacy clients send \`initialize\` with client protocolVersion \`2025-06-18\`; modern clients use \`MCP-Protocol-Version: 2026-07-28\`, SEP-2243 headers, and \`_meta\` in params (no \`initialize\`). Declared server revision: \`2026-07-28\`.`,
    );
    lines.push('');
    lines.push(`Full recipes: [MCP client skill](${base}/mcp-skill.md).`);
    lines.push(
      `GET \`${base}/mcp\` returns 405 Method Not Allowed. Endpoint description: [MCP endpoint docs](${base}/mcp-docs.md).`,
    );
    lines.push('');
  }
  lines.push('## Principles');
  lines.push('');
  for (const p of principles) {
    lines.push(`- [${p.title}](${base}/p${p.n}.md)`);
  }
  if (subPages.length > 0) {
    lines.push('');
    lines.push('## Pages');
    lines.push('');
    for (const s of subPages) {
      lines.push(`- [${s.title}](${base}/${s.name}.md)`);
    }
  }
  if (skillLinks.length > 0) {
    lines.push('');
    lines.push('## Skill');
    lines.push('');
    for (const s of skillLinks) {
      lines.push(`- [${s.name}](${base}${s.path})${s.note ? `: ${s.note}` : ''}`);
    }
  }
  if (websiteScorecardLinks.length > 0) {
    lines.push('');
    lines.push('## Website scorecards');
    lines.push('');
    for (const s of websiteScorecardLinks) {
      lines.push(`- [${s.name}](${base}${s.path})`);
    }
  }
  if (scorecardLinks.length > 0) {
    lines.push('');
    lines.push('## CLI scorecards');
    lines.push('');
    for (const s of scorecardLinks) {
      lines.push(`- [${s.name}](${base}${s.path})`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Build llms-full.txt — per-section delimited per A5.
 *
 * @param {object} args
 * @param {Array<{ path: string, body: string, htmlPath: string, mdPath: string, title: string }>} args.sections
 * @param {string=} args.baseUrl
 */
export function buildLlmsFull({ sections, baseUrl }) {
  const base = resolveBaseUrl(baseUrl);

  const chunks = sections.map((s) => {
    const source = base + s.htmlPath;
    const canonicalMd = base + s.mdPath;
    // A5 format — # <Title>, blank, Source:, Canonical-Markdown:, blank, body, blank, ---.
    return [
      `# ${s.title}`,
      '',
      `Source: ${source}`,
      `Canonical-Markdown: ${canonicalMd}`,
      '',
      s.body.trim(),
      '',
      '---',
      '',
    ].join('\n');
  });

  return chunks.join('\n');
}
