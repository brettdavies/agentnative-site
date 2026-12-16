// MCP module tests for U3 — server factory, tool registration, resource
// registration, instructions string.
//
// U3 ships the MCP module under src/worker/mcp/ but does NOT wire it
// into src/worker/index.ts (that's U4). So these tests build the
// handler directly via buildMcpHandler() and dispatch synthetic
// JSON-RPC envelopes through it, with a stubbed env.ASSETS serving a
// compact synthetic catalog. This isolates the MCP surface from the
// asset-first dispatch + rate-limit gate work that lands in U4.
//
// The fixture catalog is intentionally compact (three CLIs, two
// principles, two spec sections) so assertions can name slugs
// explicitly without coupling to live registry-index churn. Scorecard
// hit/miss + the orchestrator composition are exercised separately;
// this file pins handshake + tool/resource shape + instructions drift.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MCP_SERVER_REPOSITORY } from '../src/shared/mcp-discovery';
import { FOLLOW_SLICE_MS } from '../src/worker/audit-web/follow';
import { FOLLOW_DISCLOSURE, FOLLOW_DISCLOSURE_SHORT } from '../src/worker/audit-web/follow-disclosure';
import { MAX_FOLLOW_REQUESTS, MAX_FOLLOWED_HOSTS } from '../src/worker/audit-web/follow-requests';
import { DECLARED_DOMAIN_HOURLY_CEILING } from '../src/worker/audit-web/limiter';
import {
  AUDIT_LIMIT_REQUESTS,
  AUDIT_LIMIT_WINDOW_MINUTES,
  READ_LIMIT_REQUESTS,
  READ_LIMIT_WINDOW_SECONDS,
  WEB_AUDIT_HOURLY_REQUESTS,
} from '../src/worker/mcp/instructions';
import type { McpEnv } from '../src/worker/mcp/server';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import {
  deepFindFirst,
  modernResourcesReadBody,
  modernResourcesReadHeaders,
  modernServerDiscoverBody,
  modernServerDiscoverHeaders,
  modernToolCallBody,
  modernToolCallBodyMissingCapabilities,
  modernToolCallHeaders,
  modernToolsListBody,
  modernToolsListHeaders,
} from './helpers/mcp-modern';
import {
  CANONICAL_TEST_ORIGIN,
  getJsonToolContent,
  type JsonRpcBody,
  mcpInitialize,
  mcpRpc,
  mcpRpcExpect200,
  resetMcpTestState,
  STAGING_TEST_ORIGIN,
} from './helpers/mcp-rpc';
import {
  EXPECTED_TOOL_COUNT,
  EXPECTED_TOOL_NAMES,
  EXPECTED_TOOL_TITLES,
  RETIRED_TOOL_NAMES,
} from './helpers/mcp-tools';

const FIXTURE_CATALOG = {
  generated_at: '2026-06-05T18:00:00.000Z',
  spec_version: SPEC_VERSION,
  registry: [
    {
      slug: 'curl',
      name: 'curl',
      binary: 'curl',
      install: 'brew install curl',
      version: '8.20.0',
      anc_version: ANC_VERSION,
      scorecard_url: '/score/curl',
      score_pct: 73,
      repo: 'curl/curl',
    },
    {
      slug: 'ripgrep',
      name: 'ripgrep',
      binary: 'rg',
      install: 'brew install ripgrep',
      version: '14.1.1',
      anc_version: ANC_VERSION,
      scorecard_url: '/score/ripgrep',
      score_pct: 85,
      audit_profile: 'workhorse',
      repo: 'BurntSushi/ripgrep',
    },
    {
      slug: 'fakecli',
      name: 'fakecli',
      binary: 'fakecli',
      install: 'brew install fakecli',
    },
  ],
  principles: [
    {
      n: 1,
      slug: 'non-interactive-by-default',
      title: 'P1: Non-Interactive by Default',
      body_markdown: '# P1: Non-Interactive by Default\n\nFixture body.\n',
      requirements: [
        {
          id: 'p1-must-no-interactive',
          level: 'must',
          summary: 'No prompts when stdin is not a TTY.',
          audit_ids: ['p1-non-interactive'],
        },
        {
          id: 'p1-should-env-hint',
          level: 'should',
          summary: 'Env hint for the flag.',
          audit_ids: ['p1-env-hints'],
        },
      ],
    },
    {
      n: 2,
      slug: 'structured-parseable-output',
      title: 'P2: Structured, Parseable Output',
      body_markdown: '# P2: Structured, Parseable Output\n\nFixture body.\n',
      requirements: [],
    },
  ],
  spec_sections: [
    {
      slug: 'p1-non-interactive-by-default',
      title: 'P1: Non-Interactive by Default',
      level: 2,
      parent_slug: null,
      body_markdown: '# P1\n\nSpec-side fixture.\n',
    },
    {
      slug: 'scoring',
      title: 'Scoring',
      level: 2,
      parent_slug: null,
      body_markdown: '# Scoring\n\nFixture.\n',
    },
  ],
};

function makeEnv(): McpEnv {
  const registryIndex = {
    by_slug: Object.fromEntries(FIXTURE_CATALOG.registry.map((e) => [e.slug, { ...e, name: e.name }])),
    by_owner_repo: Object.fromEntries(
      FIXTURE_CATALOG.registry.filter((e) => e.repo).map((e) => [e.repo as string, { ...e }]),
    ),
  };
  return {
    ASSETS: {
      fetch(req: Request) {
        const path = new URL(req.url).pathname;
        if (path === '/_internal/mcp-catalog.json') {
          return Promise.resolve(
            new Response(JSON.stringify(FIXTURE_CATALOG), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        if (path === '/registry-index.json') {
          return Promise.resolve(
            new Response(JSON.stringify(registryIndex), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        if (path === '/discovery-hints-index.json') {
          return Promise.resolve(
            new Response(JSON.stringify({ by_owner_repo: {} }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        return Promise.resolve(new Response('not found', { status: 404 }));
      },
    } as unknown as Fetcher,
  } as McpEnv;
}

async function rpc(env: McpEnv, body: JsonRpcBody): Promise<JsonRpcBody> {
  return mcpRpcExpect200(env, body);
}

async function initialize(env: McpEnv): Promise<JsonRpcBody> {
  return mcpInitialize(env);
}

function getJsonContent(body: JsonRpcBody): unknown {
  return getJsonToolContent(body);
}

// Written out rather than imported: a test that reads the constant it checks
// cannot notice the constant changing.
function expectedServerInfo(origin: string) {
  return {
    name: 'anc',
    version: '0.2.0',
    title: 'Agent Native (anc.dev)',
    description: 'Score websites and CLIs against the agent-native standard, read its principles, search leaderboards',
    websiteUrl: `${origin}/mcp-skill`,
    icons: [
      { src: `${origin}/logo-512.png`, mimeType: 'image/png', sizes: ['512x512'] },
      { src: `${origin}/apple-touch-icon-180.png`, mimeType: 'image/png', sizes: ['180x180'] },
      { src: `${origin}/logo.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
    ],
  };
}

async function discoverServerInfo(env: McpEnv, origin?: string): Promise<unknown> {
  const body = await mcpRpcExpect200(env, modernServerDiscoverBody(), modernServerDiscoverHeaders(), { origin });
  expect(body.error).toBeUndefined();
  return (body.result?._meta as Record<string, unknown> | undefined)?.['io.modelcontextprotocol/serverInfo'];
}

beforeEach(() => {
  resetMcpTestState();
});

afterEach(() => {
  resetMcpTestState();
});

describe('MCP handshake', () => {
  test('initialize returns serverInfo name anc and version 0.2.0', async () => {
    const env = makeEnv();
    const result = await initialize(env);
    expect(result.error).toBeUndefined();
    expect(result.result?.serverInfo?.name).toBe('anc');
    expect(result.result?.serverInfo?.version).toBe('0.2.0');
  });

  test('initialize returns the server title, description, website, and icons in serverInfo', async () => {
    const result = await initialize(makeEnv());
    expect(result.error).toBeUndefined();
    expect(result.result?.serverInfo).toEqual(expectedServerInfo(CANONICAL_TEST_ORIGIN));
  });

  test('server/discover and tools/list carry the same serverInfo under the result _meta key', async () => {
    const env = makeEnv();
    expect(await discoverServerInfo(env)).toEqual(expectedServerInfo(CANONICAL_TEST_ORIGIN));
    const list = await mcpRpcExpect200(env, modernToolsListBody(), modernToolsListHeaders());
    expect((list.result?._meta as Record<string, unknown> | undefined)?.['io.modelcontextprotocol/serverInfo']).toEqual(
      expectedServerInfo(CANONICAL_TEST_ORIGIN),
    );
  });

  test('serverInfo website and icon URLs follow the origin the request arrived on, on both lanes', async () => {
    const env = makeEnv();
    const canonical = await mcpInitialize(env, { origin: CANONICAL_TEST_ORIGIN });
    expect(canonical.result?.serverInfo).toEqual(expectedServerInfo(CANONICAL_TEST_ORIGIN));
    const legacy = await mcpInitialize(env, { origin: STAGING_TEST_ORIGIN });
    expect(legacy.result?.serverInfo).toEqual(expectedServerInfo(STAGING_TEST_ORIGIN));
    expect(await discoverServerInfo(env, STAGING_TEST_ORIGIN)).toEqual(expectedServerInfo(STAGING_TEST_ORIGIN));
  });

  test('the first icon is the 512x512 PNG, on the origin the request arrived on', async () => {
    const env = makeEnv();
    for (const origin of [CANONICAL_TEST_ORIGIN, STAGING_TEST_ORIGIN]) {
      const icons = (await mcpInitialize(env, { origin })).result?.serverInfo?.icons;
      expect(icons?.[0]).toEqual({ src: `${origin}/logo-512.png`, mimeType: 'image/png', sizes: ['512x512'] });
      expect(icons?.some((icon) => 'theme' in icon)).toBe(false);
    }
  });

  test('the repository names the GitHub project and the server subfolder in the form the registry accepts', () => {
    expect(MCP_SERVER_REPOSITORY).toEqual({
      url: 'https://github.com/brettdavies/agentnative-site',
      source: 'github',
      subfolder: 'src/worker/mcp',
    });
    expect(MCP_SERVER_REPOSITORY.url).toMatch(/^https?:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+\/?$/);
  });

  test('initialize advertises declared spec revision in instructions', async () => {
    const env = makeEnv();
    const result = await initialize(env);
    const instructions = (result.result as { instructions?: string })?.instructions ?? '';
    expect(instructions).toContain('2026-07-28');
  });

  test('initialize advertises stateless capabilities (tools + resources, no subscribe)', async () => {
    const env = makeEnv();
    const result = await initialize(env);
    const caps = result.result?.capabilities;
    expect(caps?.tools).toBeDefined();
    expect(caps?.resources).toBeDefined();
    expect(caps?.resources?.subscribe).toBeFalsy();
  });
});

describe('MCP instructions string (drift gate per KTD-8)', () => {
  test('instructions carries the literal numeric facts', async () => {
    const env = makeEnv();
    const result = await initialize(env);
    const instructions = result.result?.instructions ?? '';
    expect(instructions.length).toBeGreaterThan(0);
    expect(instructions).toContain(`${EXPECTED_TOOL_COUNT} tools`);
    expect(instructions).toContain('5 resources');
    expect(instructions).toContain(
      "the audit page sets a site's leaderboard listing, so give the person https://anc.dev/audit?lane=web&target=<domain> to list one; read the standard with",
    );
    expect(instructions).toContain('60 requests per 60 seconds');
    expect(instructions).toContain('5 fresh audits per 60 minutes');
    expect(instructions).toContain('2026-07-28');
    expect(instructions).toContain('https://anc.dev/mcp-skill.md');
    expect(instructions).toContain('Connect now at https://anc.dev/mcp');
  });

  test('instructions point at the schema listings, and the guide carries the Accept negotiation MIME types', async () => {
    const env = makeEnv();
    const result = await initialize(env);
    const instructions = result.result?.instructions ?? '';
    expect(instructions).toContain('tools/list');
    expect(instructions).toContain('resources/templates/list');
    const skill = await readFile(join(import.meta.dir, '..', 'content/mcp-skill.md'), 'utf8');
    expect(skill.replace(/\s+/g, ' ')).toContain(
      '**Accept-header negotiation.** Server picks between `application/json` and `text/event-stream`. JSON wins ties',
    );
  });

  test('instructions say which tool lists the web leaderboard, then which tools browse the CLI registry', async () => {
    const result = await initialize(makeEnv());
    const instructions = result.result?.instructions ?? '';
    expect(instructions).toContain('Browse the web leaderboard with list_website_audits');
    expect(instructions).toContain('browse the CLI registry with list_tools, search_tools, and get_tool.');
  });

  test('instructions disclose third-party probing in the short form, and only the parameter carries the full one', async () => {
    const env = makeEnv();
    const result = await initialize(env);
    const instructions = result.result?.instructions ?? '';
    expect(instructions).toContain(FOLLOW_DISCLOSURE_SHORT);
    expect(instructions).not.toContain(FOLLOW_DISCLOSURE);
  });

  test('the published docs state the follow caps the engine and the declared-domain budget enforce', async () => {
    const flat = async (path: string) =>
      (await readFile(join(import.meta.dir, '..', path), 'utf8')).replace(/\s+/g, ' ');
    expect(await flat('content/mcp-skill.md')).toContain(
      `at most ${MAX_FOLLOWED_HOSTS} off-origin hosts with at most ${MAX_FOLLOW_REQUESTS} follow-phase document ` +
        `requests inside a ${FOLLOW_SLICE_MS / 1000}-second follow window`,
    );
    expect(await flat('content/_audit-web.md')).toContain(`at most ${MAX_FOLLOWED_HOSTS} per audit`);
    const perDomain = `about ${DECLARED_DOMAIN_HOURLY_CEILING} audits per hour per declared registrable domain`;
    expect(await flat('content/mcp-skill.md')).toContain(perDomain);
    expect(await flat('content/mcp-skill.md')).toContain(
      'when the site has a saved scorecard from the last 24 hours that audit is returned without replacing it, with no `scorecard_url`, `markdown_url`, or `json_url`',
    );
    expect(await flat('content/_audit-web.md')).toContain(perDomain);
  });

  test('the follow_declarations parameter and the client skill say anc sends no plaintext request', async () => {
    const sentence =
      'anc sends no plaintext request: an http URL, declared or linked, and any redirect to http, is never requested.';
    const listed = await rpc(makeEnv(), { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const followDeclarations = (
      listed.result?.tools?.find((t) => t.name === 'audit_website')?.inputSchema as
        | { properties?: Record<string, { description?: string }> }
        | undefined
    )?.properties?.follow_declarations;
    expect(followDeclarations?.description ?? '').toContain(sentence);
    const skill = await readFile(join(import.meta.dir, '..', 'content/mcp-skill.md'), 'utf8');
    expect(skill.replace(/\s+/g, ' ')).toContain(sentence);
  });

  test('the methodology, the web scorecard schema, and the website audit page state the same rule', async () => {
    const sentence =
      'anc sends no plaintext request: an http URL, declared or linked, and any redirect to http, is never requested.';
    for (const path of ['content/methodology.md', 'content/web-scorecard-schema.md', 'content/_audit-web.md']) {
      const doc = await readFile(join(import.meta.dir, '..', path), 'utf8');
      expect({ path, states: doc.replace(/\s+/g, ' ').includes(sentence) }).toEqual({ path, states: true });
    }
  });

  test('the guide names every rate-limit binding and kill switch, and no tool description carries one', async () => {
    const skill = await readFile(join(import.meta.dir, '..', 'content/mcp-skill.md'), 'utf8');
    const operatorNames = [
      'MCP_LIMITER',
      'MCP_AUDIT_LIMITER',
      'WEB_AUDIT_LIMITER_IP',
      'WEB_AUDIT_DOMAIN_LIMITER',
      'MCP_ENABLED',
      'MCP_LIVE_SCORING_ENABLED',
      'WEB_AUDIT_ENABLED',
      'WEB_AUDIT_FOLLOW_ENABLED',
    ];
    for (const name of operatorNames) expect({ name, named: skill.includes(name) }).toEqual({ name, named: true });
    const listed = await rpc(makeEnv(), { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    for (const tool of listed.result?.tools ?? []) {
      const text = `${tool.description ?? ''} ${JSON.stringify(tool.inputSchema ?? {})}`;
      const leaked = operatorNames.filter((name) => text.includes(name));
      // The follow disclosure is one verbatim string the website audit owns; it names its own switch.
      expect({ tool: tool.name, leaked: leaked.filter((name) => name !== 'WEB_AUDIT_FOLLOW_ENABLED') }).toEqual({
        tool: tool.name,
        leaked: [],
      });
      expect(text).not.toContain('cf-connecting-ip');
    }
  });

  test('the guide opens with the connect section, and its rate-limit counters equal the constants the server enforces', async () => {
    const skill = (await readFile(join(import.meta.dir, '..', 'content/mcp-skill.md'), 'utf8')).replace(/\s+/g, ' ');
    expect(skill).toContain(`${NUMBER_WORDS[EXPECTED_TOOL_COUNT]} tools cover five surfaces`);
    const section = skill.slice(
      skill.indexOf("## Rate limits you'll actually hit"),
      skill.indexOf('## Wire-level reference'),
    );
    const hour = `${AUDIT_LIMIT_WINDOW_MINUTES} minutes`;
    expect(section).toContain(`${READ_LIMIT_REQUESTS} per ${READ_LIMIT_WINDOW_SECONDS} seconds per IP`);
    expect(section).toContain(
      `${AUDIT_LIMIT_REQUESTS} per ${READ_LIMIT_WINDOW_SECONDS} seconds, and ${AUDIT_LIMIT_REQUESTS} per ${hour}, per IP`,
    );
    expect(section).toContain(
      `${WEB_AUDIT_HOURLY_REQUESTS} per ${READ_LIMIT_WINDOW_SECONDS} seconds, and ${WEB_AUDIT_HOURLY_REQUESTS} per ${hour}, per IP`,
    );
    expect(section).toContain(
      `about ${DECLARED_DOMAIN_HOURLY_CEILING} audits per hour per declared registrable domain`,
    );
  });

  test('AGENTS.md counts the tools the server serves', async () => {
    const agents = await readFile(join(import.meta.dir, '..', 'AGENTS.md'), 'utf8');
    expect(agents).toContain(`**${NUMBER_WORDS[EXPECTED_TOOL_COUNT]} tools, five resources.**`);
  });
});

const NUMBER_WORDS: Record<number, string> = { 13: 'Thirteen' };

describe('MCP tools/list', () => {
  test('both lanes serve the same tools, and none is a retired name', async () => {
    const env = makeEnv();
    const modern = await mcpRpcExpect200(env, modernToolsListBody(), modernToolsListHeaders());
    const legacy = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    for (const body of [modern, legacy]) {
      const names = (body.result?.tools ?? []).map((t) => t.name);
      expect(names).toHaveLength(EXPECTED_TOOL_COUNT);
      for (const retired of RETIRED_TOOL_NAMES) expect(names).not.toContain(retired);
    }
  });

  test('a tools/call naming a retired tool answers the SDK unknown-tool error -32602 on both lanes', async () => {
    const env = makeEnv();
    for (const name of RETIRED_TOOL_NAMES) {
      const args = { url: 'example.com', public_listing: true };
      const modern = await mcpRpcExpect200(env, modernToolCallBody(name, args), modernToolCallHeaders(name));
      const legacy = await rpc(env, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } });
      for (const body of [modern, legacy]) {
        expect(body.error?.code).toBe(-32602);
        expect(body.error?.message).toContain(name);
        expect(body.result).toBeUndefined();
      }
    }
  });

  // Mirrors the sibling meum-web MCP server's tool-metadata shape: the
  // SDK config carries title/description/inputSchema/annotations in that
  // declaration order, and annotations are pinned exactly so a stray
  // hint fails the gate rather than passing on a subset match.
  interface ListedTool {
    name: string;
    title?: string;
    description?: string;
    annotations?: Record<string, unknown>;
    inputSchema?: unknown;
  }

  test('returns the full tool surface in registration order', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = result.result?.tools ?? [];
    const names = tools.map((t) => t.name);
    expect(names).toEqual([...EXPECTED_TOOL_NAMES]);
  });

  test('every tool carries a non-empty description and a JSON-schema-shaped inputSchema', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    for (const tool of result.result?.tools ?? []) {
      expect(typeof tool.description).toBe('string');
      expect((tool.description ?? '').length).toBeGreaterThan(0);
      expect(tool.inputSchema).toBeDefined();
    }
  });

  test('every tool carries a non-empty title and an annotations object', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (result.result?.tools ?? []) as ListedTool[];
    expect(tools.length).toBe(EXPECTED_TOOL_COUNT);
    for (const tool of tools) {
      expect(typeof tool.title).toBe('string');
      expect((tool.title ?? '').length).toBeGreaterThan(0);
      expect(tool.annotations).toBeDefined();
      expect(typeof tool.annotations).toBe('object');
    }
  });

  test('titles match the catalog', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (result.result?.tools ?? []) as ListedTool[];
    for (const tool of tools) {
      expect(tool.title).toBe(EXPECTED_TOOL_TITLES[tool.name]);
    }
  });
});

describe('MCP registry tools', () => {
  test('list_tools returns the full registry projection (slug + summary fields)', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'list_tools', arguments: {} },
    });
    const rows = getJsonContent(result) as Array<{
      slug: string;
      binary: string;
      score_pct: number | null;
      audit_profile: string | null;
    }>;
    expect(rows.length).toBe(3);
    const ripgrep = rows.find((r) => r.slug === 'ripgrep');
    expect(ripgrep?.binary).toBe('rg');
    expect(ripgrep?.score_pct).toBe(85);
    expect(ripgrep?.audit_profile).toBe('workhorse');
    const curl = rows.find((r) => r.slug === 'curl');
    expect(curl?.audit_profile).toBeNull();
  });

  test('get_tool returns the full registry record for a known slug', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'get_tool', arguments: { slug: 'ripgrep' } },
    });
    expect(result.result?.isError).toBeFalsy();
    const body = getJsonContent(result) as { found: boolean; entry?: { slug: string; binary: string } };
    expect(body.found).toBe(true);
    expect(body.entry?.slug).toBe('ripgrep');
    expect(body.entry?.binary).toBe('rg');
  });

  test('get_tool returns isError false with found false on unknown slug (look-not-found is data)', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'get_tool', arguments: { slug: 'does-not-exist' } },
    });
    expect(result.result?.isError).toBeFalsy();
    const body = getJsonContent(result) as { found: boolean; message: string };
    expect(body.found).toBe(false);
    expect(body.message).toContain('does-not-exist');
  });

  test('search_tools filters by score_min inclusively', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'search_tools', arguments: { score_min: 80 } },
    });
    const rows = getJsonContent(result) as Array<{ slug: string; score_pct: number }>;
    expect(rows.length).toBe(1);
    expect(rows[0].slug).toBe('ripgrep');
  });

  test('search_tools filters by audit_profile exact match', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'search_tools', arguments: { audit_profile: 'workhorse' } },
    });
    const rows = getJsonContent(result) as Array<{ slug: string }>;
    expect(rows.length).toBe(1);
    expect(rows[0].slug).toBe('ripgrep');
  });
});

describe('MCP principles tools', () => {
  test('list_principles returns one entry per fixture principle with a level_summary', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'list_principles', arguments: {} },
    });
    const rows = getJsonContent(result) as Array<{
      n: number;
      slug: string;
      level_summary: { must: number; should: number; may: number };
    }>;
    expect(rows.length).toBe(2);
    const p1 = rows.find((r) => r.n === 1);
    expect(p1?.level_summary.must).toBe(1);
    expect(p1?.level_summary.should).toBe(1);
    expect(p1?.level_summary.may).toBe(0);
  });

  test('get_principle returns the full body and requirements for a known n', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'get_principle', arguments: { n: 1 } },
    });
    const body = getJsonContent(result) as {
      found: boolean;
      principle?: { n: number; body_markdown: string; requirements: Array<{ id: string; audit_ids: string[] }> };
    };
    expect(body.found).toBe(true);
    expect(body.principle?.n).toBe(1);
    expect(body.principle?.body_markdown).toContain('# P1');
    expect(body.principle?.requirements[0].audit_ids).toEqual(['p1-non-interactive']);
  });

  test('get_principle returns found false with message when n is out of range', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'get_principle', arguments: { n: 99 } },
    });
    expect(result.result?.isError).toBeFalsy();
    const body = getJsonContent(result) as { found: boolean; message: string };
    expect(body.found).toBe(false);
    expect(body.message).toContain('99');
  });
});

describe('MCP spec tools', () => {
  test('list_spec_sections returns the TOC with spec_version carried', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: { name: 'list_spec_sections', arguments: {} },
    });
    const body = getJsonContent(result) as {
      spec_version: string;
      sections: Array<{ slug: string; level: number }>;
    };
    expect(body.spec_version).toBe(SPEC_VERSION);
    expect(body.sections.length).toBe(2);
  });

  test('get_spec_section returns the body and spec_version for a known slug', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: { name: 'get_spec_section', arguments: { slug: 'scoring' } },
    });
    const body = getJsonContent(result) as {
      found: boolean;
      section?: { slug: string; body_markdown: string; spec_version: string };
    };
    expect(body.found).toBe(true);
    expect(body.section?.slug).toBe('scoring');
    expect(body.section?.spec_version).toBe(SPEC_VERSION);
  });
});

describe('MCP score_cli kill switch (real implementation lands in U5a)', () => {
  test('with MCP_LIVE_SCORING_ENABLED not set, an unscored input is answered as disabled, naming no tool', async () => {
    // makeEnv() sets no MCP_LIVE_SCORING_ENABLED, and an unset secret reads as
    // off, so this is the fail-closed posture of a Worker that was never given it.
    const emptyCache = {
      async get() {
        return null;
      },
    } as unknown as R2Bucket;
    const env: McpEnv = { ...makeEnv(), SCORE_CACHE: emptyCache };
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: { name: 'score_cli', arguments: { install: 'npm install -g newcli' } },
    });
    expect(result.result?.isError).toBeFalsy();
    const body = getJsonContent(result) as { audited: boolean; message: string; next_tool?: string };
    expect(body.audited).toBe(false);
    expect(body.message.toLowerCase()).toContain('disabled');
    expect(body.next_tool).toBeUndefined();
  });
});

describe('MCP get_scorecard on a curated slug', () => {
  test('freshness.scored_at is the attached scorecard run start and refresh_after is null', async () => {
    const env = makeEnv();
    const assets = env.ASSETS;
    const startedAt = '2026-10-28T15:52:55.243773537Z';
    env.ASSETS = {
      async fetch(req: Request) {
        if (new URL(req.url).pathname === '/score/ripgrep.json') {
          const baked = {
            spec_version: SPEC_VERSION,
            scorecard: { badge: { score_pct: 85 }, run: { started_at: startedAt } },
          };
          return new Response(JSON.stringify(baked), { status: 200 });
        }
        return assets.fetch(req);
      },
    } as unknown as Fetcher;
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 32,
      method: 'tools/call',
      params: { name: 'get_scorecard', arguments: { slug: 'ripgrep' } },
    });
    const body = getJsonContent(result) as { tier: string; freshness: unknown };
    expect(body.tier).toBe('registry');
    expect(body.freshness).toEqual({ cached: true, scored_at: startedAt, refresh_after: null });
  });

  test('a registry entry with no scorecard asset keeps scored_at null', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 33,
      method: 'tools/call',
      params: { name: 'get_scorecard', arguments: { slug: 'ripgrep' } },
    });
    const body = getJsonContent(result) as { freshness: unknown };
    expect(body.freshness).toEqual({ cached: true, scored_at: null, refresh_after: null });
  });
});

describe('MCP get_website_audit on a curated website', () => {
  test('a stored record that says unlisted reads as listed', async () => {
    const env = makeEnv();
    const assets = env.ASSETS;
    const record = { spec_version: SPEC_VERSION, target_url: 'https://anc.dev/', scorecard: { public_listing: false } };
    env.ASSETS = {
      fetch: (req: Request) =>
        new URL(req.url).pathname === '/_internal/web-seed.json'
          ? Promise.resolve(Response.json([{ domain: 'anc.dev', url: 'https://anc.dev/', name: 'anc.dev' }]))
          : assets.fetch(req),
    } as unknown as Fetcher;
    env.SCORE_CACHE = { get: async () => ({ json: async () => record }) } as unknown as R2Bucket;
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 31,
      method: 'tools/call',
      params: { name: 'get_website_audit', arguments: { url: 'anc.dev' } },
    });
    const body = getJsonContent(result) as { found: boolean; scorecard: { public_listing?: boolean } };
    expect(body.found).toBe(true);
    expect(body.scorecard.public_listing).toBe(true);
  });
});

describe("MCP lookups by key read only the table's own keys", () => {
  test('get_scorecard with a slug that names an inherited object property is refused as unrecognized input', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 31,
      method: 'tools/call',
      params: { name: 'get_scorecard', arguments: { slug: 'constructor' } },
    });
    expect(result.result?.isError).toBe(true);
    expect(getJsonContent(result)).toEqual({ error: 'invalid_input', code: 'unrecognized_input' });
  });
});

describe('MCP resources/list + templates/list', () => {
  test('resources/list returns exactly one concrete resource anc://registry', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, { jsonrpc: '2.0', id: 40, method: 'resources/list' });
    const resources = result.result?.resources ?? [];
    expect(resources.length).toBe(1);
    expect(resources[0].uri).toBe('anc://registry');
  });

  test('resources/templates/list returns exactly four templates', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, { jsonrpc: '2.0', id: 41, method: 'resources/templates/list' });
    const templates = result.result?.resourceTemplates ?? [];
    const patterns = templates.map((t) => t.uriTemplate).sort();
    expect(patterns).toEqual([
      'anc://principle/{n}',
      'anc://scorecard/{binary}',
      'anc://spec/{section}',
      'anc://tool/{slug}',
    ]);
  });
});

describe('MCP resources/read', () => {
  test('reading anc://registry returns the full catalog registry array', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 50,
      method: 'resources/read',
      params: { uri: 'anc://registry' },
    });
    const text = result.result?.contents?.[0]?.text ?? '';
    const parsed = JSON.parse(text) as Array<{ slug: string }>;
    expect(parsed.length).toBe(3);
    expect(parsed.map((p) => p.slug).sort()).toEqual(['curl', 'fakecli', 'ripgrep']);
  });

  test('reading anc://tool/<slug> returns the registry entry for that slug', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 51,
      method: 'resources/read',
      params: { uri: 'anc://tool/ripgrep' },
    });
    const text = result.result?.contents?.[0]?.text ?? '';
    const parsed = JSON.parse(text) as { slug: string; binary: string };
    expect(parsed.slug).toBe('ripgrep');
    expect(parsed.binary).toBe('rg');
  });

  test('reading anc://principle/<n> returns the principle record', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 52,
      method: 'resources/read',
      params: { uri: 'anc://principle/2' },
    });
    const text = result.result?.contents?.[0]?.text ?? '';
    const parsed = JSON.parse(text) as { n: number; slug: string };
    expect(parsed.n).toBe(2);
    expect(parsed.slug).toBe('structured-parseable-output');
  });

  test('reading anc://spec/<slug> returns the section plus spec_version', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 53,
      method: 'resources/read',
      params: { uri: 'anc://spec/scoring' },
    });
    const text = result.result?.contents?.[0]?.text ?? '';
    const parsed = JSON.parse(text) as { slug: string; spec_version: string };
    expect(parsed.slug).toBe('scoring');
    expect(parsed.spec_version).toBe(SPEC_VERSION);
  });

  test('reading anc://scorecard/<binary> resolves by binary or slug', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 54,
      method: 'resources/read',
      params: { uri: 'anc://scorecard/rg' },
    });
    const text = result.result?.contents?.[0]?.text ?? '';
    const parsed = JSON.parse(text) as { slug: string };
    expect(parsed.slug).toBe('ripgrep');
  });

  test('reading an unknown template URI surfaces a JSON-RPC -32602 error envelope', async () => {
    const env = makeEnv();
    await initialize(env);
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 55,
      method: 'resources/read',
      params: { uri: 'anc://tool/does-not-exist' },
    });
    expect(result.error).toBeDefined();
    // The resource handler throws a -32002-tagged error, but the legacy lane
    // shares the SDK encode seam that rewrites -32002 to -32602 on the wire.
    expect(result.error?.code).toBe(-32602);
  });
});

describe('MCP JSON-RPC error-code pins', () => {
  test('unknown method answers -32601', async () => {
    const env = makeEnv();
    const result = await rpc(env, { jsonrpc: '2.0', id: 90, method: 'nonexistent/method' });
    expect(result.error?.code).toBe(-32601);
  });

  test('tools/call with an unknown tool name answers -32602', async () => {
    const env = makeEnv();
    const result = await rpc(env, {
      jsonrpc: '2.0',
      id: 91,
      method: 'tools/call',
      params: { name: 'not_a_real_tool', arguments: {} },
    });
    expect(result.error?.code).toBe(-32602);
  });
});

describe('MCP modern-era wire (no initialize)', () => {
  test('tools/list carries cache hints and the full tool surface', async () => {
    const env = makeEnv();
    const { status, body } = await mcpRpc(env, modernToolsListBody(), modernToolsListHeaders());
    expect(status).toBe(200);
    expect(body.error).toBeUndefined();
    const tools = body.result?.tools ?? [];
    expect(tools.length).toBe(EXPECTED_TOOL_COUNT);
    expect(deepFindFirst(body, 'ttlMs')).toBe(300_000);
    expect(deepFindFirst(body, 'cacheScope')).toBe('public');
  });

  test('tools/call get_scorecard hit without initialize', async () => {
    const env = makeEnv();
    const { status, body } = await mcpRpc(
      env,
      modernToolCallBody('get_scorecard', { slug: 'ripgrep' }),
      modernToolCallHeaders('get_scorecard'),
    );
    expect(status).toBe(200);
    const parsed = getJsonContent(body) as { found: boolean; tier?: string };
    expect(parsed.found).toBe(true);
    expect(parsed.tier).toBe('registry');
  });

  test('tools/call missing clientCapabilities returns -32602 (AE7)', async () => {
    const env = makeEnv();
    const { body } = await mcpRpc(
      env,
      modernToolCallBodyMissingCapabilities('get_scorecard', { slug: 'ripgrep' }),
      modernToolCallHeaders('get_scorecard'),
    );
    expect(body.error?.code).toBe(-32602);
    expect(body.error?.message ?? '').toContain('clientCapabilities');
  });

  test('modern resources/read with a non-mirroring Mcp-Name is rejected -32020 (header mismatch)', async () => {
    const env = makeEnv();
    const { body } = await mcpRpc(
      env,
      modernResourcesReadBody('anc://tool/does-not-exist', 60),
      modernResourcesReadHeaders('tool'),
    );
    // Header validation, not a resource miss: Mcp-Name on modern
    // resources/read must mirror params.uri. A mirroring header reaches the
    // resource handler and an unknown URI then answers -32602.
    expect(body.error?.code).toBe(-32020);
  });
});
