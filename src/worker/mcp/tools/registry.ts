// Registry-surface MCP tools.
//
// list_tools, get_tool, search_tools — pure functions over the catalog's
// `registry` projection. Backed by build-time data, so no DO / R2 /
// network calls. The catalog ships with the same fields the registry
// surface advertises; nothing else is fetched at tool-call time.

import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Catalog, CatalogRegistryEntry } from '../catalog';

function textContent(value: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
  };
}

function summary(entry: CatalogRegistryEntry) {
  return {
    slug: entry.slug,
    name: entry.name,
    binary: entry.binary,
    install: entry.install,
    version: entry.version ?? null,
    score_pct: entry.score_pct ?? null,
    scorecard_url: entry.scorecard_url ?? null,
    audit_profile: entry.audit_profile ?? null,
  };
}

export function registerRegistryTools(server: McpServer, catalog: Catalog): void {
  server.registerTool(
    'list_tools',
    {
      title: 'List scored CLI registry entries',
      description:
        "List every CLI in anc.dev's curated registry of scored CLIs. get_tool returns one entry by slug; " +
        'search_tools filters by score_pct or audit_profile and has no name search. One unpaged response, sorted by slug. Each entry ' +
        'carries slug, name, binary, install command, version (when a scorecard has been committed), score_pct ' +
        '(percentage pass rate of the latest audit), scorecard_url (path under anc.dev), and audit_profile (when the ' +
        'tool opts out of the default profile).',
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => textContent(catalog.registry.map(summary)),
  );

  server.registerTool(
    'get_tool',
    {
      title: 'Get a registry entry',
      description:
        "Return the full record of one CLI in anc.dev's curated registry, by slug. list_tools lists every slug; " +
        'search_tools filters by score_pct or audit_profile and has no name search. Fields: slug, name, binary, ' +
        'install, audit_profile (when set), repo (when a GitHub owner/repo is parseable), version, anc_version, ' +
        'scorecard_url, score_pct. An unknown slug returns isError: false with { found: false, message }.',
      inputSchema: z.strictObject({
        slug: z
          .string()
          .describe(
            'The CLI slug, e.g. "ripgrep" or "curl". A slug names the project and can differ from the binary (ast-grep runs as sg).',
          ),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug }) => {
      const entry = catalog.registry.find((e) => e.slug === slug);
      if (!entry) {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({ found: false, message: `no registry entry for slug: ${slug}` }, null, 2),
            },
          ],
        };
      }
      return textContent({ found: true, entry });
    },
  );

  server.registerTool(
    'search_tools',
    {
      title: 'Search the CLI registry',
      description:
        "Filter anc.dev's curated CLI registry by score or audit profile; it has no search by name or keyword " +
        '(list_tools lists every entry, get_tool reads one by slug). All filters AND together. score_min and ' +
        'score_max are inclusive bounds on score_pct, and rows without a committed scorecard are excluded when ' +
        'either bound is set; audit_profile is an exact match. Returns the same summaries as list_tools.',
      inputSchema: z.strictObject({
        score_min: z.number().min(0).max(100).optional().describe('Inclusive lower bound on score_pct.'),
        score_max: z.number().min(0).max(100).optional().describe('Inclusive upper bound on score_pct.'),
        audit_profile: z.string().optional().describe('Exact audit_profile match.'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ score_min, score_max, audit_profile }) => {
      const matches = catalog.registry.filter((entry) => {
        if (audit_profile !== undefined && entry.audit_profile !== audit_profile) return false;
        if (score_min !== undefined) {
          if (entry.score_pct === undefined || entry.score_pct < score_min) return false;
        }
        if (score_max !== undefined) {
          if (entry.score_pct === undefined || entry.score_pct > score_max) return false;
        }
        return true;
      });
      return textContent(matches.map(summary));
    },
  );
}
