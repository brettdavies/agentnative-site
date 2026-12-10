// .well-known/* emit tests for U6 of the MCP endpoint plan.
//
// Exercises src/build/11a-discovery-emit.mjs against the built dist/
// directory plus a separate temp-directory pass for the time-sensitive
// security.txt Expires field. The dist/ pass pins shape invariants;
// the temp-dir pass lets the test pin a known-good moment in time
// without taking on a clock dependency in the production code path.
//
// The llms.txt Programmatic access section is asserted here too,
// alongside the .well-known files, because the three surfaces are
// coupled by R11 of the plan (every entry points at the same MCP
// endpoint; drift in any one breaks the discoverability story).

import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { load } from 'js-yaml';
import {
  buildAgentSkillsIndex,
  emitAgentReadiness,
  emitDiscovery,
  skillPackageIndexEntry,
} from '../src/build/11a-discovery-emit.mjs';
import { minifyDist } from '../src/build/12-minify-dist.mjs';
import { loadWebSeed } from '../src/build/14-web-scorecards-emit.mjs';
import { readCardSchema } from '../src/build/web-audit-card-schema.mjs';
import { OPERATOR_CONTACT_EMAIL } from '../src/shared/operator-contact';
import { distAssetsEnv } from './helpers/dist';
import { mcpInitialize, resetMcpTestState } from './helpers/mcp-rpc';
import { FIXTURE_SKILL_DESCRIPTION, FIXTURE_SKILL_RECORD } from './helpers/skill-record';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const DIST_DIR = join(REPO_ROOT, 'dist');

// The wire contract is written out rather than imported: a test that reads
// the constant it checks cannot notice the constant changing.
const SEP_2127_SCHEMA_URL = 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json';
const SERVER_CARD_TYPE = 'application/mcp-server-card+json';
const SERVER_CARD_SEED = join(DIST_DIR, '_internal', 'mcp-server-card-sep2127.json');
const AI_CATALOG = join(DIST_DIR, '.well-known', 'ai-catalog.json');

type ServerCard = {
  $schema: string;
  name: string;
  title: string;
  version: string;
  description: string;
  websiteUrl: string;
  icons: Array<{ src: string; mimeType: string; sizes: string[] }>;
  remotes: Array<{ type: string; url: string }>;
};

type AiCatalog = { specVersion: string; entries: Array<{ identifier: string; type: string; url: string }> };

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

/** Every way `card` falls short of the vendored SEP-2127 schema, as a full validator reports it. */
function schemaErrors(card: unknown): string[] {
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  ajv.addSchema(readCardSchema() as { $defs: Record<string, unknown> }, 'card');
  const validate = ajv.getSchema('card#/$defs/ServerCard');
  if (validate === undefined) throw new Error('the vendored schema defines no ServerCard');
  return validate(card) ? [] : (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`);
}

describe('sitemap names the result surface, not the retired boards', () => {
  test('every seeded domain has a result entry and no retired board path is listed', async () => {
    const sitemap = await readFile(join(DIST_DIR, 'sitemap.xml'), 'utf8');
    const seed = JSON.parse(await readFile(join(DIST_DIR, '_internal', 'web-seed.json'), 'utf8')) as Array<{
      domain: string;
    }>;
    expect(seed.length).toBeGreaterThan(0);
    // A seeded host's result page is indexable (it loses noindex), so leaving
    // it out of the sitemap is the difference between a crawlable corpus and
    // a set of pages nothing points at.
    for (const entry of seed) {
      expect(sitemap).toContain(`/score/${entry.domain}</loc>`);
    }
    expect(sitemap).not.toContain('/web</loc>');
    expect(sitemap).not.toContain('/web-audit</loc>');
  });
});

describe('MCP server card seed (built dist/)', () => {
  test('file exists at _internal/mcp-server-card.json and parses as JSON', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-server-card.json'), 'utf8');
    expect(() => JSON.parse(raw)).not.toThrow();
  });

  test('keeps the SEP-1649 shape and pointer fields, with no $schema', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-server-card.json'), 'utf8');
    const parsed = JSON.parse(raw) as {
      mcp_endpoint: string;
      version: string;
      description: string;
      documentation: string;
      serverInfo: { name: string; version: string };
      protocolVersion: string;
      url: string;
      transport: { type: string; endpoint: string };
      capabilities: Record<string, unknown>;
      authentication: { required: boolean; schemes: string[]; documentation: string };
    };
    expect(parsed).not.toHaveProperty('$schema');
    expect(parsed.mcp_endpoint).toBe('https://anc.dev/mcp');
    expect(parsed.version).toBe('1.0');
    expect(parsed.protocolVersion).toBe('2026-07-28');
    expect(parsed.transport.type).toBe('streamable-http');
    expect(parsed.transport.endpoint).toBe('https://anc.dev/mcp');
    expect(parsed.url).toBe('https://anc.dev/mcp');
    expect(parsed.capabilities).toEqual({
      tools: { listChanged: false },
      resources: { subscribe: false, listChanged: false },
    });
    expect(parsed.authentication.required).toBe(false);
    expect(parsed.authentication.schemes).toEqual([]);
    expect(parsed.authentication.documentation).toBe('https://anc.dev/auth.md');
    // The client guide's server-cards section names the SEP-2127 card that supersedes this one.
    expect(parsed.documentation).toBe('https://anc.dev/mcp-skill.md#server-cards');
  });

  test('names and versions the server the way the endpoint reports itself', async () => {
    resetMcpTestState();
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-server-card.json'), 'utf8');
    const card = JSON.parse(raw) as { serverInfo: { name: string; version: string } };
    const serverInfo = (await mcpInitialize(distAssetsEnv(DIST_DIR))).result?.serverInfo;
    expect(card.serverInfo).toEqual({ name: serverInfo?.name ?? '', version: serverInfo?.version ?? '' });
  });

  test('retired static pointer file is not emitted', async () => {
    await expect(readFile(join(DIST_DIR, '.well-known', 'mcp'), 'utf8')).rejects.toThrow();
  });
});

describe('SEP-2127 server card seed (built dist/)', () => {
  test('validates against the vendored extension schema', async () => {
    const card = await readJson<ServerCard>(SERVER_CARD_SEED);
    expect(schemaErrors(card)).toEqual([]);
    expect(card.$schema).toBe(SEP_2127_SCHEMA_URL);
  });

  test('declares one streamable-http remote at the MCP endpoint', async () => {
    const card = await readJson<ServerCard>(SERVER_CARD_SEED);
    expect(card.remotes).toEqual([{ type: 'streamable-http', url: 'https://anc.dev/mcp' }]);
  });

  test('names and versions the server the way the endpoint reports itself', async () => {
    resetMcpTestState();
    const card = await readJson<ServerCard>(SERVER_CARD_SEED);
    const serverInfo = (await mcpInitialize(distAssetsEnv(DIST_DIR))).result?.serverInfo;
    expect(card.version).toBe(serverInfo?.version ?? '');
    expect(card.name.split('/')[1]).toBe(serverInfo?.name ?? '');
  });

  test('carries the title, description, website, and icons the endpoint reports', async () => {
    resetMcpTestState();
    const card = await readJson<ServerCard>(SERVER_CARD_SEED);
    const serverInfo = (await mcpInitialize(distAssetsEnv(DIST_DIR))).result?.serverInfo;
    const { title, description, websiteUrl, icons } = card;
    expect({
      title: serverInfo?.title,
      description: serverInfo?.description,
      websiteUrl: serverInfo?.websiteUrl,
      icons: serverInfo?.icons,
    }).toEqual({ title, description, websiteUrl, icons });
  });
});

describe('.well-known/ai-catalog.json (built dist/)', () => {
  test('lists the server card under the card media type at the card location', async () => {
    const catalog = await readJson<AiCatalog>(AI_CATALOG);
    const card = await readJson<ServerCard>(SERVER_CARD_SEED);
    expect(catalog.specVersion).toBe('1.0');
    expect(catalog.entries).toHaveLength(1);
    const [entry] = catalog.entries;
    expect(entry.type).toBe(SERVER_CARD_TYPE);
    // SEP-2127 reserves <streamable-http-url>/server-card as an endpoint's card location.
    expect(entry.url).toBe(`${card.remotes[0].url}/server-card`);
    expect(entry.url).toBe('https://anc.dev/mcp/server-card');
    expect(entry.identifier).toMatch(/^urn:air:anc\.dev:mcp:[a-z0-9-]+$/);
  });
});

describe('.well-known/security.txt (built dist/)', () => {
  test('file exists and has the RFC 9116 fields in order', async () => {
    const raw = await readFile(join(DIST_DIR, '.well-known', 'security.txt'), 'utf8');
    const lines = raw.trim().split('\n');
    expect(lines[0]).toBe(`Contact: mailto:${OPERATOR_CONTACT_EMAIL}`);
    expect(lines[1]).toMatch(/^Expires:\s+\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(lines[2]).toBe('Preferred-Languages: en');
    expect(lines[3]).toBe('Canonical: https://anc.dev/.well-known/security.txt');
  });

  test('Expires is at least 300 days in the future', async () => {
    const raw = await readFile(join(DIST_DIR, '.well-known', 'security.txt'), 'utf8');
    const match = raw.match(/^Expires:\s+(\S+)/m);
    expect(match).not.toBeNull();
    const expires = new Date(match?.[1] ?? '');
    const days = (expires.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    expect(days).toBeGreaterThanOrEqual(300);
  });
});

describe('.well-known/ai.txt (built dist/)', () => {
  test('file exists with the documented declarations', async () => {
    const raw = await readFile(join(DIST_DIR, '.well-known', 'ai.txt'), 'utf8');
    expect(raw).toContain('User-Agent: *');
    expect(raw).toContain('Allow: /');
    expect(raw).toContain('Allow-AI-Training: yes');
    expect(raw).toContain('Allow-Inference: yes');
    expect(raw).toContain('Programmatic-API: https://anc.dev/mcp');
    expect(raw).toContain(`Contact: mailto:${OPERATOR_CONTACT_EMAIL}`);
  });
});

describe('emitDiscovery() in isolation', () => {
  test('round-trips into an arbitrary distDir without touching the real dist/', async () => {
    const tmp = join(tmpdir(), `anc-discovery-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(tmp, { recursive: true });
    try {
      const stats = await emitDiscovery({ distDir: tmp, baseUrl: 'https://example.test' });
      expect(stats.mcpDescriptorSeedPath).toBe(join(tmp, '_internal', 'mcp-server-card.json'));
      expect(stats.securityPath).toBe(join(tmp, '.well-known', 'security.txt'));
      expect(stats.aiPath).toBe(join(tmp, '.well-known', 'ai.txt'));
      expect(stats.mcpServerCardSeedPath).toBe(join(tmp, '_internal', 'mcp-server-card-sep2127.json'));
      expect(stats.aiCatalogPath).toBe(join(tmp, '.well-known', 'ai-catalog.json'));

      const mcp = JSON.parse(await readFile(stats.mcpDescriptorSeedPath, 'utf8')) as {
        mcp_endpoint: string;
        documentation: string;
      };
      expect(mcp.mcp_endpoint).toBe('https://example.test/mcp');
      expect(mcp.documentation).toBe('https://example.test/mcp-skill.md#server-cards');

      const card = await readJson<ServerCard>(stats.mcpServerCardSeedPath);
      expect(card.remotes[0].url).toBe('https://example.test/mcp');
      const catalog = await readJson<AiCatalog>(stats.aiCatalogPath);
      expect(catalog.entries[0].url).toBe('https://example.test/mcp/server-card');

      const security = await readFile(stats.securityPath, 'utf8');
      expect(security).toContain('Canonical: https://example.test/.well-known/security.txt');

      const ai = await readFile(stats.aiPath, 'utf8');
      expect(ai).toContain('Programmatic-API: https://example.test/mcp');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  test('names the server on the canonical host while its URLs follow the build origin', async () => {
    const tmp = join(tmpdir(), `anc-discovery-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(tmp, { recursive: true });
    try {
      const stats = await emitDiscovery({ distDir: tmp, baseUrl: 'https://example.test' });
      const card = await readJson<ServerCard>(stats.mcpServerCardSeedPath);
      expect(card.name).toBe('dev.anc/anc');
      expect(card.websiteUrl).toBe('https://example.test/mcp-skill');
      expect(card.icons.map((icon) => icon.src)).toEqual([
        'https://example.test/apple-touch-icon-180.png',
        'https://example.test/favicon.svg',
      ]);
      expect(card.remotes[0].url).toBe('https://example.test/mcp');

      const catalog = await readJson<AiCatalog>(stats.aiCatalogPath);
      expect(catalog.entries[0].identifier).toBe('urn:air:anc.dev:mcp:anc');
      expect(catalog.entries[0].url).toBe('https://example.test/mcp/server-card');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('llms.txt Website scorecards section (built dist/)', () => {
  test('lists every curated website once, as a markdown twin link, in seed order', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    const seed = await loadWebSeed(join(REPO_ROOT, 'src', 'data', 'web-audit', 'seed.yaml'));
    const start = llms.indexOf('\n## Website scorecards\n');
    expect(start).toBeGreaterThan(llms.indexOf('\n## Scorecards\n'));
    const links = llms
      .slice(start)
      .split('\n')
      .filter((line) => line.startsWith('- ['));
    expect(links).toEqual(seed.entries.map((e) => `- [${e.domain}](https://anc.dev/score/${e.domain}/md)`));
  });

  test('no two scorecard links share their text across the CLI and website sections', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    const section = llms.slice(llms.indexOf('\n## Scorecards\n'));
    const texts = [...section.matchAll(/^- \[([^\]]+)\]\(/gm)].map((match) => match[1]);
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.filter((text, i) => texts.indexOf(text) !== i)).toEqual([]);
  });

  test('keeps the CLI list free of website hosts', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    const seed = await loadWebSeed(join(REPO_ROOT, 'src', 'data', 'web-audit', 'seed.yaml'));
    const cli = llms.slice(llms.indexOf('\n## Scorecards\n'), llms.indexOf('\n## Website scorecards\n'));
    expect(cli).toContain('https://anc.dev/score/ripgrep/md');
    for (const entry of seed.entries) expect(cli).not.toContain(`/score/${entry.domain}/`);
  });
});

describe('llms.txt Programmatic access section', () => {
  test('renders between the summary line and the Principles section', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    const progIdx = llms.indexOf('## Programmatic access');
    const princIdx = llms.indexOf('## Principles');
    expect(progIdx).toBeGreaterThan(0);
    expect(princIdx).toBeGreaterThan(progIdx);
  });

  test('links the MCP endpoint, both server cards, the AI catalog, and the client skill', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    const section = llms.slice(llms.indexOf('## Programmatic access'), llms.indexOf('## Principles'));
    expect(section.match(/^- \[/gm)).toHaveLength(6);
    expect(section).toContain('https://anc.dev/mcp');
    expect(section).toContain('https://anc.dev/mcp-docs.md');
    expect(section).toContain('returns 405');
    expect(section).toContain('https://anc.dev/.well-known/mcp/server-card.json');
    expect(section).toContain('(https://anc.dev/mcp/server-card)');
    expect(section).toContain('(https://anc.dev/.well-known/ai-catalog.json)');
    expect(section).toContain('https://anc.dev/mcp-skill.md');
    expect(section).toContain('No authentication');
    expect(section).toContain('initialize');
    expect(section).toContain('Full recipes');
  });

  test('only one Programmatic access section exists in llms.txt', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    const matches = llms.match(/## Programmatic access/g) ?? [];
    expect(matches.length).toBe(1);
  });
});

describe('robots.txt Content Signals (built dist/)', () => {
  test('declares Content-Signal preferences under the wildcard agent group', async () => {
    const raw = await readFile(join(DIST_DIR, 'robots.txt'), 'utf8');
    expect(raw).toContain('User-agent: *');
    expect(raw).toMatch(/^Content-Signal:.*ai-train=/m);
    expect(raw).toMatch(/^Content-Signal:.*search=/m);
    expect(raw).toMatch(/^Content-Signal:.*ai-input=/m);
  });

  test('keeps the Sitemap directive intact', async () => {
    const raw = await readFile(join(DIST_DIR, 'robots.txt'), 'utf8');
    expect(raw).toContain('Sitemap: https://anc.dev/sitemap.xml');
  });
});

// IndexNow verifies a host by fetching <key>.txt from its root and comparing the
// body to the key, so a trailing newline or any extra byte fails verification.
// The key is written out rather than imported: a test that reads the constant
// it checks cannot notice it changing.
describe('IndexNow key file (built dist/)', () => {
  const INDEXNOW_KEY = 'db83285bafcf4c99982c98f1041db7be';

  test('sits at the dist root as exactly the 32 key bytes', async () => {
    const path = join(DIST_DIR, `${INDEXNOW_KEY}.txt`);
    expect(existsSync(path)).toBe(true);
    const bytes = await readFile(path);
    expect(bytes.length).toBe(32);
    expect(bytes.equals(Buffer.from(INDEXNOW_KEY, 'utf8'))).toBe(true);
  });
});

describe('.well-known/api-catalog (built dist/)', () => {
  test('is a valid RFC 9727 link set with the MCP endpoint as anchor', async () => {
    const raw = await readFile(join(DIST_DIR, '.well-known', 'api-catalog'), 'utf8');
    const parsed = JSON.parse(raw) as {
      linkset: Array<{
        anchor: string;
        'service-desc': Array<{ href: string }>;
        'service-doc': Array<{ href: string }>;
        status: Array<{ href: string }>;
      }>;
    };
    expect(Array.isArray(parsed.linkset)).toBe(true);
    expect(parsed.linkset.length).toBeGreaterThanOrEqual(1);
    const entry = parsed.linkset[0];
    expect(entry.anchor).toBe('https://anc.dev/mcp');
    expect(entry['service-desc'][0].href).toBe('https://anc.dev/.well-known/mcp/server-card.json');
    expect(entry['service-doc'][0].href).toBe('https://anc.dev/mcp-skill');
    expect(entry.status[0].href).toBe('https://anc.dev/.well-known/mcp/server-card.json');
  });
});

describe('.well-known/agent-skills/index.json (built dist/)', () => {
  test('is a v0.2.0 discovery index with a digest matching the served artifact', async () => {
    const raw = await readFile(join(DIST_DIR, '.well-known', 'agent-skills', 'index.json'), 'utf8');
    const parsed = JSON.parse(raw) as {
      $schema: string;
      skills: Array<{ name: string; type: string; description: string; url: string; digest: string }>;
    };
    expect(parsed.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    expect(parsed.skills.length).toBeGreaterThanOrEqual(1);
    const skill = parsed.skills[0];
    expect(skill.name).toMatch(/^[a-z0-9-]+$/);
    expect(skill.type).toBe('skill-md');
    expect(skill.url).toBe('https://anc.dev/mcp-skill.md');
    // The digest must be the SHA-256 of the served (non-minified) markdown twin.
    const expected = createHash('sha256')
      .update(await readFile(join(DIST_DIR, 'mcp-skill.md')))
      .digest('hex');
    expect(skill.digest).toBe(`sha256:${expected}`);
  });

  async function distIndex() {
    const raw = await readFile(join(DIST_DIR, '.well-known', 'agent-skills', 'index.json'), 'utf8');
    return JSON.parse(raw) as {
      $schema: string;
      skills: Array<{ name: string; type: string; description: string; url: string; digest: string }>;
    };
  }

  test("the agent-native-cli entry is an archive whose url and digest are the record's", async () => {
    const record = JSON.parse(await readFile(join(DIST_DIR, 'skill.json'), 'utf8')) as {
      source: { url: string; digest: string };
    };
    const entries = (await distIndex()).skills.filter((skill) => skill.name === 'agent-native-cli');
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe('archive');
    expect(entries[0].url).toBe(record.source.url);
    expect(entries[0].digest).toBe(record.source.digest);
  });

  test("the agent-native-cli description is SKILL.md's frontmatter description", async () => {
    const skillMd = await readFile(join(REPO_ROOT, 'skill', 'agent-native-cli', 'SKILL.md'), 'utf8');
    const block = /^---\n([\s\S]*?)\n---\n/.exec(skillMd);
    const { description } = load(block?.[1] ?? '') as { description: string };
    const entry = (await distIndex()).skills.find((skill) => skill.name === 'agent-native-cli');
    expect(entry?.description).toBe(description);
  });

  test('the $schema and the MCP entry stay as they were', async () => {
    const index = await distIndex();
    expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    expect(index.skills[0].name).toBe('anc-mcp');
  });

  test('the index twin lists agent-native-cli with the archive url', async () => {
    const record = JSON.parse(await readFile(join(DIST_DIR, 'skill.json'), 'utf8')) as { source: { url: string } };
    const md = await readFile(join(DIST_DIR, '.well-known', 'agent-skills', 'index.md'), 'utf8');
    expect(md).toContain(`[agent-native-cli](${record.source.url})`);
  });

  test('a non-ASCII description travels as a JSON escape and parses back to the same text', () => {
    const entry = skillPackageIndexEntry(FIXTURE_SKILL_RECORD, 'Score of 70% or more (\u2265 70).');
    const raw = buildAgentSkillsIndex('https://anc.dev', 'deadbeef', entry);
    expect(raw).not.toMatch(/[\u0080-\uffff]/);
    expect(JSON.parse(raw).skills[1].description).toBe('Score of 70% or more (\u2265 70).');
  });
});

describe('minifyDist keeps a pure-ASCII JSON file pure ASCII', () => {
  test('a \\uXXXX escape survives, and a raw non-ASCII file keeps its bytes', async () => {
    const tmp = await mkdtemp(join(tmpdir(), 'anc-minify-ascii-'));
    try {
      await writeFile(join(tmp, 'escaped.json'), '{\n  "a": "\\u2265 70"\n}\n');
      await writeFile(join(tmp, 'raw.json'), '{\n  "a": "\u2265 70"\n}\n');
      await minifyDist(tmp);
      expect(await readFile(join(tmp, 'escaped.json'), 'utf8')).toBe('{"a":"\\u2265 70"}');
      expect(await readFile(join(tmp, 'raw.json'), 'utf8')).toBe('{"a":"\u2265 70"}');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('auth.md (built dist/)', () => {
  test('has an H1 containing "auth.md" and declares the no-auth posture', async () => {
    const raw = await readFile(join(DIST_DIR, 'auth.md'), 'utf8');
    const h1 = raw.split('\n').find((l) => l.startsWith('# '));
    expect(h1).toBeDefined();
    expect((h1 ?? '').toLowerCase()).toContain('auth.md');
    expect(raw).toContain('no authentication');
    expect(raw).toContain('## CORS posture');
    expect(raw).toContain('authentication.required: false');
    expect(raw).toContain('https://anc.dev/mcp');
    expect(raw).toContain('https://anc.dev/mcp-docs.md');
    expect(raw.toLowerCase()).not.toContain('oauth');
    expect(raw).toContain('/.well-known/mcp/server-card.json');
    expect(raw).toContain('https://anc.dev/mcp/server-card');
    expect(raw).toContain('https://anc.dev/.well-known/ai-catalog.json');
  });
});

describe('emitAgentReadiness() emits pure ASCII (isolation pass)', () => {
  test('round-tripped agent-readiness output through a temp dir is byte-for-byte ASCII', async () => {
    const tmp = join(tmpdir(), `anc-readiness-ascii-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(tmp, { recursive: true });
    try {
      await writeFile(join(tmp, 'mcp-skill.md'), '# Using the MCP server\n\nhello\n');
      const stats = await emitAgentReadiness({
        distDir: tmp,
        baseUrl: 'https://example.test',
        skillRecord: FIXTURE_SKILL_RECORD,
        skillDescription: FIXTURE_SKILL_DESCRIPTION,
      });
      for (const path of [stats.apiCatalogPath, stats.agentSkillsPath, stats.authMdPath]) {
        const hit = await findNonAsciiByte(path);
        expect(hit).toBeNull();
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('emitAgentReadiness() in isolation', () => {
  test('round-trips into an arbitrary distDir, digesting the local mcp-skill.md', async () => {
    const tmp = join(tmpdir(), `anc-readiness-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(tmp, { recursive: true });
    try {
      await writeFile(join(tmp, 'mcp-skill.md'), '# Using the MCP server\n\nhello\n');
      const oauthFiles = ['oauth-protected-resource', 'oauth-authorization-server', 'jwks.json'].map((name) =>
        join(tmp, '.well-known', name),
      );
      await mkdir(join(tmp, '.well-known'), { recursive: true });
      for (const path of oauthFiles) await writeFile(path, '{}\n');
      const stats = await emitAgentReadiness({
        distDir: tmp,
        baseUrl: 'https://example.test',
        skillRecord: FIXTURE_SKILL_RECORD,
        skillDescription: FIXTURE_SKILL_DESCRIPTION,
      });
      expect(oauthFiles.filter((path) => existsSync(path))).toEqual([]);
      expect(stats.apiCatalogPath).toBe(join(tmp, '.well-known', 'api-catalog'));
      expect(stats.agentSkillsPath).toBe(join(tmp, '.well-known', 'agent-skills', 'index.json'));
      expect(stats.authMdPath).toBe(join(tmp, 'auth.md'));

      const catalog = JSON.parse(await readFile(stats.apiCatalogPath, 'utf8')) as {
        linkset: Array<{
          anchor: string;
          'service-desc': Array<{ href: string }>;
          'ai-catalog': Array<{ href: string }>;
        }>;
      };
      expect(catalog.linkset[0].anchor).toBe('https://example.test/mcp');
      expect(catalog.linkset[0]['service-desc'][0].href).toBe('https://example.test/.well-known/mcp/server-card.json');
      expect(catalog.linkset[0]['service-desc'][1].href).toBe('https://example.test/mcp/server-card');
      expect(catalog.linkset[0]['ai-catalog'][0].href).toBe('https://example.test/.well-known/ai-catalog.json');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

// Operational discovery surfaces (.well-known/*, robots.txt, sitemap.xml)
// are consumed by tooling that may not advertise UTF-8 charset on
// download. A non-ASCII byte (em-dash, en-dash, curly quote, NBSP) in
// these files renders as mojibake (e.g. `# ai.txt â€" anc.dev`) under
// any client that falls back to Latin-1 / Windows-1252. The fix is to
// keep the source files pure ASCII; this gate is the regression test.
//
// HTML pages and markdown twins are exempt — both carry an explicit
// `charset=utf-8` in their Content-Type, so high-bit bytes render
// correctly. The exempt set lives in the test below as a hard list, not
// a glob, so adding a new operational surface forces an explicit
// decision about whether it joins the ASCII-only gate.
async function findNonAsciiByte(path: string): Promise<{ offset: number; byte: number } | null> {
  const buf = await readFile(path);
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] > 0x7f) return { offset: i, byte: buf[i] };
  }
  return null;
}

function lineColumnForOffset(buf: Buffer, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset; i++) {
    if (buf[i] === 0x0a) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}

describe('operational discovery surfaces are pure ASCII (mojibake gate)', () => {
  const PATHS = [
    join(DIST_DIR, '_internal', 'mcp-server-card.json'),
    SERVER_CARD_SEED,
    AI_CATALOG,
    join(DIST_DIR, '.well-known', 'security.txt'),
    join(DIST_DIR, '.well-known', 'ai.txt'),
    join(DIST_DIR, '.well-known', 'api-catalog'),
    join(DIST_DIR, '.well-known', 'agent-skills', 'index.json'),
    join(DIST_DIR, 'auth.md'),
    join(DIST_DIR, 'robots.txt'),
    join(DIST_DIR, 'sitemap.xml'),
  ] as const;

  for (const path of PATHS) {
    const rel = path.slice(DIST_DIR.length + 1);
    test(`${rel} contains no high-bit bytes`, async () => {
      const hit = await findNonAsciiByte(path);
      if (hit) {
        const buf = await readFile(path);
        const { line, column } = lineColumnForOffset(buf, hit.offset);
        throw new Error(
          `${rel}:${line}:${column} carries byte 0x${hit.byte.toString(16).padStart(2, '0')} (non-ASCII). ` +
            'Operational discovery surfaces must be pure ASCII to survive clients that fall back to Latin-1 / ' +
            'Windows-1252 decoding (e.g. `—` becomes `â€"`). Replace the glyph in the source emitter.',
        );
      }
      expect(hit).toBeNull();
    });
  }
});

describe('emitDiscovery() emits pure ASCII (isolation pass)', () => {
  test('round-tripped output through a temp dir is byte-for-byte ASCII', async () => {
    const tmp = join(tmpdir(), `anc-discovery-ascii-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(tmp, { recursive: true });
    try {
      const stats = await emitDiscovery({ distDir: tmp, baseUrl: 'https://example.test' });
      for (const path of [
        stats.mcpDescriptorSeedPath,
        stats.mcpServerCardSeedPath,
        stats.aiCatalogPath,
        stats.securityPath,
        stats.aiPath,
      ]) {
        const hit = await findNonAsciiByte(path);
        expect(hit).toBeNull();
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
