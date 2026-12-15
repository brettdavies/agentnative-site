// Principles-surface MCP tools.
//
// list_principles, get_principle — pure functions over the catalog's
// `principles` projection. Each principle carries n (1-based), slug,
// title, body_markdown, and the MUST/SHOULD/MAY requirements drawn
// from the coverage-matrix at build time.

import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Catalog, CatalogPrinciple } from '../catalog';

function textContent(value: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
  };
}

function summary(p: CatalogPrinciple) {
  return {
    n: p.n,
    slug: p.slug,
    title: p.title,
    level_summary: {
      must: p.requirements.filter((r) => r.level === 'must').length,
      should: p.requirements.filter((r) => r.level === 'should').length,
      may: p.requirements.filter((r) => r.level === 'may').length,
    },
  };
}

export function registerPrincipleTools(server: McpServer, catalog: Catalog): void {
  server.registerTool(
    'list_principles',
    {
      title: 'List agent-native principles',
      description:
        "List the agent-native principles that anc.dev's standard sets for CLI tools. get_principle returns one " +
        'principle in full; get_spec_section reads the spec documents by slug. Returns all principles in one response. Each entry carries n ' +
        '(1-based), slug, title, and a level_summary object with counts of MUST / SHOULD / MAY requirements at the ' +
        'principle level.',
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => textContent(catalog.principles.map(summary)),
  );

  server.registerTool(
    'get_principle',
    {
      title: 'Get an agent-native principle',
      description:
        'Return one agent-native principle in full, by ordinal number n. list_principles summarizes every principle; ' +
        "get_spec_section reads the spec's own text for a principle, the scoring rules, or the changelog by slug. " +
        'Fields: n, slug, title, body_markdown, and requirements (each carrying id, level: must/should/may, summary, ' +
        'and audit_ids, the verifier identifiers the anc CLI emits when it audits a binary). An n above 8 ' +
        'returns isError: false with { found: false, message }; an n below 1 is refused as an input error.',
      inputSchema: z.strictObject({ n: z.number().int().min(1).describe('Principle ordinal, 1-based.') }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ n }) => {
      const principle = catalog.principles.find((p) => p.n === n);
      if (!principle) {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                { found: false, message: `no principle for n=${n}; valid range is 1..${catalog.principles.length}` },
                null,
                2,
              ),
            },
          ],
        };
      }
      return textContent({ found: true, principle });
    },
  );
}
