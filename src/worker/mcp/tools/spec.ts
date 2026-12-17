// Spec-surface MCP tools.
//
// list_spec_sections, get_spec_section — pure functions over the
// catalog's `spec_sections` projection. The catalog carries the
// vendored agentnative spec at src/data/spec/ (README, CHANGELOG, each
// principle file, plus scoring.md). Spec_version is included on every
// section response so the agent can cross-check the version it's
// reading.

import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Catalog, CatalogSpecSection } from '../catalog';

function textContent(value: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
  };
}

function tocEntry(s: CatalogSpecSection) {
  return {
    slug: s.slug,
    title: s.title,
    level: s.level,
    parent_slug: s.parent_slug,
  };
}

export function registerSpecTools(server: McpServer, catalog: Catalog): void {
  server.registerTool(
    'list_spec_sections',
    {
      title: 'List spec sections',
      description:
        'List the table of contents of the agent-native spec anc.dev vendors, at the current spec_version. ' +
        'get_spec_section returns one section by slug; get_principle returns a principle with its requirements. ' +
        'Returns { spec_version, sections }, all sections in one response. Each entry carries slug, title, level (1 for top-level files, 2 for sub-folder files such as ' +
        'principles/p*.md), and parent_slug (null for top-level sections).',
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => textContent({ spec_version: catalog.spec_version, sections: catalog.spec_sections.map(tocEntry) }),
  );

  server.registerTool(
    'get_spec_section',
    {
      title: 'Get a spec section',
      description:
        'Return the full body of one section of the vendored agent-native spec, by slug. list_spec_sections lists ' +
        'the slugs; get_principle returns a principle with its requirements. Fields: slug, title, body_markdown, ' +
        'spec_version. An unknown slug returns isError: false with { found: false, message }.',
      inputSchema: z.strictObject({
        slug: z
          .string()
          .describe(
            'The section slug: readme, changelog, scoring, flag-names, or a principle slug such as "p1-non-interactive-by-default".',
          ),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug }) => {
      const section = catalog.spec_sections.find((s) => s.slug === slug);
      if (!section) {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({ found: false, message: `no spec section with slug: ${slug}` }, null, 2),
            },
          ],
        };
      }
      return textContent({
        found: true,
        section: {
          slug: section.slug,
          title: section.title,
          body_markdown: section.body_markdown,
          spec_version: catalog.spec_version,
        },
      });
    },
  );
}
