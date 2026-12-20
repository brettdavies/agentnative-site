// The one test-side expectation for the MCP tool surface, shared by the
// bun unit layer (tests/worker-mcp.test.ts, tests/mcp-tool-contract.test.ts)
// and the live staging spec (tests/e2e/mcp.e2e.ts). Deliberately
// NOT derived from src/worker/mcp — the registrations are the system
// under test, and an expectation computed from them would pass no matter
// what they register. Changing the tool surface means updating this list,
// which drags the prose surfaces (instructions.ts, content/mcp-skill.md,
// AGENTS.md) through their literal-digit drift gates per KTD-8.

// Names in registration order — tools/list order is the registration
// order in src/worker/mcp/tools/index.ts.
export const EXPECTED_TOOL_NAMES = [
  'get_website_audit',
  'audit_website',
  'list_website_audits',
  'get_web_remediation',
  'get_scorecard',
  'score_cli',
  'list_tools',
  'get_tool',
  'search_tools',
  'list_principles',
  'get_principle',
  'list_spec_sections',
  'get_spec_section',
] as const;

export const EXPECTED_TOOL_COUNT = EXPECTED_TOOL_NAMES.length;

export const EXPECTED_TOOL_TITLES: Record<string, string> = {
  list_tools: 'List scored CLI registry entries',
  get_tool: 'Get a registry entry',
  search_tools: 'Search the CLI registry',
  list_principles: 'List agent-native principles',
  get_principle: 'Get an agent-native principle',
  list_spec_sections: 'List spec sections',
  get_spec_section: 'Get a spec section',
  get_scorecard: 'Get a cached CLI scorecard',
  score_cli: 'Run a live CLI audit',
  get_website_audit: 'Get a cached website audit',
  audit_website: 'Run a live website audit',
  list_website_audits: 'List cached website audits',
  get_web_remediation: 'Get web-audit remediation guidance',
};

// The read tools write nothing a client can read. Their one effect is evicting
// a cache entry that no reader could parse, so a repeat call changes nothing more.
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

// score_cli reaches external systems and stores a scorecard only when none is
// stored, so its write is additive: readOnlyHint and destructiveHint false.
const AUDIT = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } as const;

// audit_website replaces a site's stored scorecard and deletes the www. sibling's
// record when the pair folds, and OpenAI's plugin guidelines (6.3) count
// overwriting and deletion as destructive even when a rerun restores the record.
const WEB_AUDIT = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } as const;

// The exact hints each tool declares on tools/list.
export const EXPECTED_TOOL_ANNOTATIONS: Record<(typeof EXPECTED_TOOL_NAMES)[number], Record<string, boolean>> = {
  list_tools: READ_ONLY,
  get_tool: READ_ONLY,
  search_tools: READ_ONLY,
  list_principles: READ_ONLY,
  get_principle: READ_ONLY,
  list_spec_sections: READ_ONLY,
  get_spec_section: READ_ONLY,
  get_scorecard: READ_ONLY,
  score_cli: AUDIT,
  get_website_audit: READ_ONLY,
  audit_website: WEB_AUDIT,
  list_website_audits: READ_ONLY,
  get_web_remediation: READ_ONLY,
};

// Tool names the server does not register. No served description, instruction,
// or tool-result message names one, since a client acting on it would call a
// tool `tools/list` does not offer.
export const RETIRED_TOOL_NAMES: readonly string[] = ['set_website_public_listing'];

// The tools each description names, by exact tool name. A tool an agent could
// pick instead of this one, or the tool a result tells it to call next, is
// named so the description routes the choice. Written out by hand, like the
// hints, so a registration cannot change its own expectation.
export const EXPECTED_TOOL_SIBLINGS: Record<(typeof EXPECTED_TOOL_NAMES)[number], readonly string[]> = {
  list_tools: ['get_tool', 'search_tools'],
  get_tool: ['list_tools', 'search_tools'],
  search_tools: ['list_tools', 'get_tool'],
  list_principles: ['get_principle', 'get_spec_section'],
  get_principle: ['list_principles', 'get_spec_section'],
  list_spec_sections: ['get_spec_section', 'get_principle'],
  get_spec_section: ['list_spec_sections', 'get_principle'],
  get_scorecard: ['score_cli', 'get_tool', 'get_website_audit'],
  score_cli: ['get_scorecard'],
  get_website_audit: ['audit_website', 'list_website_audits', 'get_scorecard'],
  audit_website: ['get_website_audit'],
  list_website_audits: ['get_website_audit'],
  get_web_remediation: ['get_website_audit', 'audit_website'],
};
