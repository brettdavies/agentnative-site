// The server instructions, returned in InitializeResult.instructions and
// DiscoverResult.instructions.
//
// They are written lead-first: what the server is for and where the full
// guide lives, then the cache-first sequence with the metered quotas and the
// limit every call shares, then what a website audit sends to third-party
// hosts, then which tool answers which question, then the counts and the
// connection. A client that cuts the string still delivers what comes first.
// tests/mcp-client-limits.test.ts holds the string inside the limits recorded
// in client-limits.ts.
//
// The numeric facts below (13 tools, 5 resources, the rate limits, the spec
// revision, the guide URL) also appear in content/mcp-skill.md. The tests in
// tests/worker-mcp.test.ts assert each literal, so a change in one source
// forces a change in the other.
//
// The URLs are minted per session from the origin the request arrived on, so
// an agent that connects to staging is told to keep talking to staging.

import { auditPath } from '../../shared/audit-routes';
import { FOLLOW_DISCLOSURE_SHORT } from '../audit-web/follow-disclosure';
import { HOURLY_AUDIT_CEILING } from '../audit-web/limiter';
import { CLI_HOURLY_AUDIT_CEILING } from './rate-limit';
import { siteOrigin } from './site-origin';

export const SPEC_REVISION = '2026-07-28';
const TOOL_COUNT = 13;
const RESOURCE_TOTAL = 5;
export const READ_LIMIT_REQUESTS = 60;
export const READ_LIMIT_WINDOW_SECONDS = 60;
export const AUDIT_LIMIT_REQUESTS = CLI_HOURLY_AUDIT_CEILING;
export const AUDIT_LIMIT_WINDOW_MINUTES = 60;
export const WEB_AUDIT_HOURLY_REQUESTS = HOURLY_AUDIT_CEILING;

export interface InstructionsEnv {
  ASSETS: Fetcher;
}

function buildInstructionsText(siteUrl: string): string {
  return [
    'anc.dev scores websites, the MCP servers websites declare, and CLI tools against the agent-native standard: ' +
      'eight principles for software that AI agents operate. Use these tools when asked how well a website or a ' +
      'CLI works for agents, its agent-readiness score or fixes, or what the principles and spec require. ' +
      `Full guide: ${siteUrl}/mcp-skill.md.`,
    'Read the cache first; it costs no audit: get_website_audit (a website) or get_scorecard (a CLI). A miss is ' +
      'not an error, and its next_tool names the metered audit. Only then run one: ' +
      `audit_website (${WEB_AUDIT_HOURLY_REQUESTS} fresh audits per ${AUDIT_LIMIT_WINDOW_MINUTES} minutes per IP) or ` +
      `score_cli (${AUDIT_LIMIT_REQUESTS} fresh audits per ${AUDIT_LIMIT_WINDOW_MINUTES} minutes per IP). ` +
      `Every call shares ${READ_LIMIT_REQUESTS} requests per ${READ_LIMIT_WINDOW_SECONDS} seconds per IP on the ` +
      'legacy lane, and per tool and IP on the modern lane; a breach returns JSON-RPC -32099.',
    FOLLOW_DISCLOSURE_SHORT,
    'Browse the web leaderboard with list_website_audits, and get_web_remediation returns the fix for a failed ' +
      "check; the audit page sets a site's leaderboard listing, so give the person " +
      `${siteUrl}${auditPath({ lane: 'web' })}&target=<domain> to list one; read the standard with ` +
      'list_principles, get_principle, list_spec_sections, and get_spec_section; browse the CLI registry with ' +
      'list_tools, search_tools, and get_tool.',
    `${TOOL_COUNT} tools and ${RESOURCE_TOTAL} resources; full schemas are on tools/list and ` +
      `resources/templates/list. Spec revision ${SPEC_REVISION}. No authentication. Connect now at ${siteUrl}/mcp.`,
  ].join(' ');
}

export function buildInstructions(_env: InstructionsEnv): string {
  return buildInstructionsText(siteOrigin());
}
