// get_web_remediation MCP tool (plan U13, reshaped per plan-003 R14).
// Mirrors get_spec_section: a reader that returns the static remediation
// for any check id with a typed found/not-found envelope (both
// isError:false). The response carries the CF-style remediation object
// (goal / fix / skill_url / resources / prompt). The catalog text is
// site-owned; a caller-supplied evidence string is appended as a
// delimited, length-bounded data block so the reader can tell the run's
// observation from its own instructions. Assembly and the per-isolate
// catalog load live in src/worker/audit-web/remediation.ts.

import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { REDIRECTED_FIX_IDS } from '../../../shared/audit-routes';
import {
  assembleRemediation,
  loadWebRemediationCatalog,
  PROMPT_EVIDENCE_MAX,
  resetWebRemediationCatalogCacheForTests,
  type WebRemediationCatalog,
  type WebRemediationCatalogEnv,
} from '../../audit-web/remediation';
import { siteOrigin } from '../site-origin';

export type WebRemediationEnv = WebRemediationCatalogEnv;

export function resetWebRemediationCacheForTests(): void {
  resetWebRemediationCatalogCacheForTests();
}

function textContent(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

export function registerWebRemediationTool(server: McpServer, env: WebRemediationEnv): void {
  server.registerTool(
    'get_web_remediation',
    {
      title: 'Get web-audit remediation guidance',
      description:
        'Return the canonical fix for one web-audit check, by check_id (e.g. "llms-txt", "mcp-initialize"). Each ' +
        'failing row of a scorecard from get_website_audit or audit_website already carries the same remediation ' +
        'inline; this tool returns it for any check id. Returns isError:false for both outcomes: found returns ' +
        '{ found:true, remediation: { check_id, title, goal, fix, skill_url, resources, host, evidence, prompt } }, ' +
        "not-found returns { found:false, message }. Pass the failing row's evidence and its remediation.host (omit " +
        'host when that is null) to append them to the prompt as a delimited, length-bounded data block; omit both ' +
        'for the catalog text alone.',
      inputSchema: z.strictObject({
        check_id: z.string().describe('The check id from the web scorecard results, e.g. "llms-txt".'),
        evidence: z
          .string()
          .optional()
          .describe(
            "Optional: this run's evidence line for the check. It is embedded as untrusted data in a delimited " +
              `block, flattened to one line and truncated past ${PROMPT_EVIDENCE_MAX} characters.`,
          ),
        host: z
          .string()
          .optional()
          .describe(
            "Optional: the failing row's remediation.host, the one host its evidence came from; omit it when that is " +
              "null. Not the row's own host, which names the audited host for a row that recorded none. It opens " +
              'the delimited block as a Host line.',
          ),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ check_id, evidence, host }) => {
      let catalog: WebRemediationCatalog;
      try {
        catalog = await loadWebRemediationCatalog(env);
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `infrastructure error: ${(err as Error).message}` }],
          isError: true,
        };
      }
      // A retired id whose fix page redirects answers with its successor's
      // remediation, as its /fix/ URL does, and names the successor.
      const id = Object.hasOwn(REDIRECTED_FIX_IDS, check_id) ? REDIRECTED_FIX_IDS[check_id] : check_id;
      const entry = Object.hasOwn(catalog, id) ? catalog[id] : undefined;
      if (!entry) {
        return textContent({ found: false, message: `no remediation for check id: ${check_id}` });
      }
      const assembled = assembleRemediation(entry, { checkId: id, origin: siteOrigin(), evidence, host });
      return textContent({
        found: true,
        remediation: { check_id: id, title: entry.title, ...assembled },
      });
    },
  );
}
