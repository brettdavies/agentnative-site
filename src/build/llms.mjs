// Emit dist/llms.txt and dist/llms-full.txt per llmstxt.org + eng review A5.
//
// llms.txt layout (short index):
//   # <Title>
//   > <one-paragraph summary>
//
//   ## Programmatic access
//   - [MCP server (streamable HTTP)](/mcp-docs.md): `POST /mcp`
//
//   ## Guides
//   - [What should be in an llms.txt file?](/guides/llms-txt.md)
//   ...
//
//   ## Data
//   - [<figure page>](/<page>.md)
//
//   ## Website scorecards
//   - [example.com](/score/example.com/md)
//
//   ## CLI standard
//   - [How do I build agent-friendly CLI tools?](/guides/cli.md)
//   - [P1 — Non-Interactive by Default](/p1.md)
//   ...
//
//   ## Pages
//   - [Audit your CLI](/audit.md)
//   - [About this standard](/about.md)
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
// Sections shipped in llms-full, in order: _intro, the web guides, the CLI
// guide, p1..p8, the sub-pages, the CLI leaderboard, coverage, the skill.

import { resolveBaseUrl } from './util.mjs';

/**
 * Build the short llms.txt index.
 *
 * @param {object} args
 * @param {string} args.introTitle Title for the H1 (taken from _intro.md).
 * @param {string} args.summary Short paragraph summary (from _intro.md).
 * @param {Array<{ n: number, slug: string, title: string }>} args.principles
 * @param {Array<{ title: string, path: string }>=} args.guideLinks Website guides; each link text is the page's question.
 * @param {Array<{ title: string, path: string }>=} args.dataLinks Pages of measured figures.
 * @param {Array<{ title: string, path: string }>=} args.cliGuideLinks Listed ahead of the principles.
 * @param {Array<{ name: string, title: string }>=} args.subPages
 * @param {Array<{ name: string, path: string }>=} args.scorecardLinks
 * @param {Array<{ name: string, path: string }>=} args.websiteScorecardLinks
 * @param {Array<{ name: string, path: string, note?: string }>=} args.skillLinks
 * @param {Array<{ label: string, path: string, postEndpoint?: string }>=} args.programmaticAccess
 *        Optional Programmatic access section. An entry with `postEndpoint`
 *        links the document at `path` and names that endpoint in its notes.
 *        When provided, renders between the summary and the guides.
 * @param {string=} args.baseUrl
 */
export function buildLlmsIndex({
  introTitle,
  summary,
  principles,
  guideLinks = [],
  dataLinks = [],
  cliGuideLinks = [],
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
  const section = (heading, items) => {
    if (items.length === 0) return;
    lines.push(`## ${heading}`, '', ...items, '');
  };
  const link = (text, path, note) => `- [${text}](${base}${path})${note ? `: ${note}` : ''}`;
  section(
    'Guides',
    guideLinks.map((g) => link(g.title, g.path)),
  );
  section(
    'Data',
    dataLinks.map((d) => link(d.title, d.path)),
  );
  section(
    'Website scorecards',
    websiteScorecardLinks.map((s) => link(s.name, s.path)),
  );
  section('CLI standard', [
    ...cliGuideLinks.map((g) => link(g.title, g.path)),
    ...principles.map((p) => link(p.title, `/p${p.n}.md`)),
  ]);
  section(
    'Pages',
    subPages.map((s) => link(s.title, `/${s.name}.md`)),
  );
  section(
    'Skill',
    skillLinks.map((s) => link(s.name, s.path, s.note)),
  );
  section(
    'CLI scorecards',
    scorecardLinks.map((s) => link(s.name, s.path)),
  );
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
