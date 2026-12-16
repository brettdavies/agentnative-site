import { MCP_DISCOVERY_DOCUMENTS } from '../shared/mcp-discovery';
import { SKILL_HOSTED_INSTALL_MIN_ANC } from '../shared/skill-package-routes';
import { capExecute, emptyObjectSchema, type WebMcpTool } from './webmcp-lib';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function summarizeSkillRecord(skill: unknown, origin: string): string | null {
  if (!isRecord(skill)) return null;
  const source = isRecord(skill.source) ? skill.source : {};
  const name = nonEmpty(skill.name);
  const version = nonEmpty(skill.version);
  const digest = nonEmpty(source.digest);
  const archive = nonEmpty(source.url);
  if (!name || !version || !digest || !archive) return null;
  const install = isRecord(skill.install) ? Object.values(skill.install).map(nonEmpty) : [];
  return [
    `Skill: ${name} ${version}`,
    `Digest: ${digest}`,
    `Archive: ${archive}`,
    `Page: ${origin}/skill`,
    `Requires: anc ${SKILL_HOSTED_INSTALL_MIN_ANC} or later for the install commands (anc --version); on an older anc, use the manual install on Page`,
    ...install.flatMap((command) => (command ? [`Install: ${command}`] : [])),
  ].join('\n');
}

// The bundle's one network read: a GET of the page's own origin, so the tool
// stays read-only and no request leaves the site.
async function readSkillPackage(origin: string): Promise<string> {
  const unavailable = `Could not read ${origin}/skill.json. Retry, or read the install commands on ${origin}/skill.`;
  try {
    const res = await fetch(`${origin}/skill.json`);
    if (!res.ok) return unavailable;
    return capExecute(summarizeSkillRecord(await res.json(), origin) ?? unavailable);
  } catch {
    return unavailable;
  }
}

export function orientationTools(origin: string): WebMcpTool[] {
  return [
    {
      name: 'get_principle_url',
      description: 'Return the canonical URL for an agent-native CLI principle (1-8).',
      inputSchema: {
        type: 'object',
        properties: {
          n: { type: 'integer', minimum: 1, maximum: 8, description: 'Principle number (1-8).' },
        },
        required: ['n'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute(input) {
        const n = Number(input.n);
        if (!Number.isInteger(n) || n < 1 || n > 8) {
          return 'Invalid principle number. Use an integer from 1 to 8.';
        }
        return capExecute(`${origin}/p${n}`);
      },
    },
    {
      name: 'get_llms_index',
      description:
        'Return the llms.txt summary index URL for anc.dev: website and CLI scorecards and the agent-native standard.',
      inputSchema: emptyObjectSchema(),
      annotations: { readOnlyHint: true },
      execute() {
        return capExecute(`${origin}/llms.txt`);
      },
    },
    {
      name: 'get_mcp_endpoint',
      description:
        'Return the streamable-HTTP MCP endpoint, its client integration guide, its server cards, and the ARD manifest that lists them.',
      inputSchema: emptyObjectSchema(),
      annotations: { readOnlyHint: true },
      execute() {
        return capExecute(
          [
            `MCP endpoint: ${origin}/mcp`,
            `Endpoint docs: ${origin}/mcp-docs`,
            `Client guide: ${origin}/mcp-skill.md`,
            ...MCP_DISCOVERY_DOCUMENTS.map((d) => `${d.label}: ${origin}${d.path}`),
          ].join('\n'),
        );
      },
    },
    {
      name: 'get_skill_package',
      description: `Return the agent-native-cli skill package: its version, archive URL and SHA-256 digest, the install command for each host (the anc CLI, ${SKILL_HOSTED_INSTALL_MIN_ANC} or later), and the install page.`,
      inputSchema: emptyObjectSchema(),
      annotations: { readOnlyHint: true },
      execute() {
        return readSkillPackage(origin);
      },
    },
  ];
}
