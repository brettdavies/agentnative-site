import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMcpCatalog as _buildMcpCatalog } from '../src/build/11-mcp-catalog.mjs';
import type { Catalog } from '../src/worker/mcp/catalog';
import type { McpEnv } from '../src/worker/mcp/server';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import { mcpRpcExpect200, resetMcpTestState } from './helpers/mcp-rpc';
import { EXPECTED_TOOL_COUNT } from './helpers/mcp-tools';

const buildMcpCatalog = _buildMcpCatalog as (args: unknown) => Catalog;

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const DIST_DIR = join(REPO_ROOT, 'dist');

const FIXED_TIME = '2026-06-05T18:00:00.000Z';

const FIXTURE_REGISTRY_INDEX = {
  by_slug: {
    curl: {
      name: 'curl',
      binary: 'curl',
      install: 'brew install curl',
      repo: 'curl/curl',
      version: '8.20.0',
      anc_version: ANC_VERSION,
      scorecard_url: '/score/curl',
      score_pct: 73,
    },
    git: {
      name: 'git',
      binary: 'git',
      install: 'brew install git',
      audit_profile: 'workhorse',
      repo: 'git/git',
      version: '2.54.0',
      anc_version: ANC_VERSION,
      scorecard_url: '/score/git',
      score_pct: 69,
    },
  },
  by_owner_repo: {},
};

const FIXTURE_PRINCIPLES = [
  {
    n: 1,
    slug: 'non-interactive-by-default',
    body: '# P1: Non-Interactive by Default\n\n## Definition\n\nEvery automation path MUST run without human input.\n',
  },
  {
    n: 2,
    slug: 'structured-parseable-output',
    body: '# P2: Structured, Parseable Output\n\n## Definition\n\nMachine output MUST be parseable.\n',
  },
];

const FIXTURE_COVERAGE_ROWS = [
  {
    id: 'p1-must-no-interactive',
    principle: 1,
    level: 'must',
    summary: 'No interactive prompts when stdin is not a TTY.',
    applicability: { kind: 'universal' },
    verifiers: [{ audit_id: 'p1-non-interactive', layer: 'behavioral' }],
  },
  {
    id: 'p2-must-schema-print',
    principle: 2,
    level: 'must',
    summary: 'Schema printable on --schema.',
    applicability: { kind: 'conditional', antecedent: { audit_id: 'p2-json-output' } },
    verifiers: [{ audit_id: 'p2-schema-flag', layer: 'behavioral' }],
  },
];

const FIXTURE_SPEC_SECTIONS = [
  {
    slug: 'p1-non-interactive-by-default',
    title: 'P1: Non-Interactive by Default',
    body: '# P1: Non-Interactive by Default\n\nSpec-side prose for P1.\n',
    level: 1,
  },
  {
    slug: 'scoring',
    title: 'Scoring',
    body: '# Scoring\n\nLeaderboard scoring formula.\n',
    level: 1,
  },
];

describe('buildMcpCatalog: shape invariants', () => {
  const catalog = buildMcpCatalog({
    registryIndex: FIXTURE_REGISTRY_INDEX,
    principles: FIXTURE_PRINCIPLES,
    coverageRows: FIXTURE_COVERAGE_ROWS,
    specSections: FIXTURE_SPEC_SECTIONS,
    specVersion: SPEC_VERSION,
    generatedAt: FIXED_TIME,
  });

  test('top-level fields present', () => {
    expect(catalog.generated_at).toBe(FIXED_TIME);
    expect(catalog.spec_version).toBe(SPEC_VERSION);
    expect(Array.isArray(catalog.registry)).toBe(true);
    expect(Array.isArray(catalog.principles)).toBe(true);
    expect(Array.isArray(catalog.spec_sections)).toBe(true);
  });

  test('generated_at is ISO-8601 Z-suffixed', () => {
    expect(catalog.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);
  });

  test('registry length matches by_slug entry count (no rows dropped)', () => {
    expect(catalog.registry.length).toBe(Object.keys(FIXTURE_REGISTRY_INDEX.by_slug).length);
  });

  test('every registry row carries non-empty slug, binary, name, install', () => {
    for (const row of catalog.registry) {
      expect(row.slug).toBeTruthy();
      expect(row.binary).toBeTruthy();
      expect(row.name).toBeTruthy();
      expect(row.install).toBeTruthy();
    }
  });

  test('registry row carries audit_profile when source had it', () => {
    const git = catalog.registry.find((r) => r.slug === 'git');
    expect(git?.audit_profile).toBe('workhorse');
    const curl = catalog.registry.find((r) => r.slug === 'curl');
    expect(curl?.audit_profile).toBeUndefined();
  });

  test('registry row carries score_pct + scorecard_url + version + anc_version when source had them', () => {
    const curl = catalog.registry.find((r) => r.slug === 'curl');
    expect(curl?.score_pct).toBe(73);
    expect(curl?.scorecard_url).toBe('/score/curl');
    expect(curl?.version).toBe('8.20.0');
    expect(curl?.anc_version).toBe(ANC_VERSION);
  });

  test('principles array has one entry per source principle', () => {
    expect(catalog.principles.length).toBe(FIXTURE_PRINCIPLES.length);
  });

  test('every principle carries non-empty slug, title, body_markdown, n', () => {
    for (const p of catalog.principles) {
      expect(typeof p.n).toBe('number');
      expect(p.slug).toBeTruthy();
      expect(p.title).toBeTruthy();
      expect(p.body_markdown).toBeTruthy();
      expect(Array.isArray(p.requirements)).toBe(true);
    }
  });

  test('principle requirements carry id, level, summary, audit_ids', () => {
    const p1 = catalog.principles.find((p) => p.n === 1);
    expect(p1?.requirements.length).toBe(1);
    const req = p1?.requirements[0];
    expect(req?.id).toBe('p1-must-no-interactive');
    expect(req?.level).toBe('must');
    expect(req?.summary).toBeTruthy();
    expect(req?.audit_ids).toEqual(['p1-non-interactive']);
  });

  test('principle title extracted from H1 of body markdown', () => {
    const p1 = catalog.principles.find((p) => p.n === 1);
    expect(p1?.title).toBe('P1: Non-Interactive by Default');
  });

  test('spec_sections non-empty; every section carries non-empty slug + title + body_markdown', () => {
    expect(catalog.spec_sections.length).toBe(FIXTURE_SPEC_SECTIONS.length);
    for (const s of catalog.spec_sections) {
      expect(s.slug).toBeTruthy();
      expect(s.title).toBeTruthy();
      expect(s.body_markdown).toBeTruthy();
      expect(typeof s.level).toBe('number');
    }
  });

  test('spec_version equals input (no transformation)', () => {
    expect(catalog.spec_version).toBe(SPEC_VERSION);
  });
});

describe('built dist artifacts', () => {
  beforeEach(() => {
    resetMcpTestState();
  });

  afterEach(() => {
    resetMcpTestState();
  });

  test('dist/_internal/mcp-catalog.json exists after build', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    expect(parsed.spec_version).toBeTruthy();
    expect(Array.isArray(parsed.registry)).toBe(true);
    expect(Array.isArray(parsed.principles)).toBe(true);
    expect(Array.isArray(parsed.spec_sections)).toBe(true);
  });

  test('catalog generated_at is a valid ISO-8601 Z-suffixed timestamp', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    expect(parsed.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);
  });

  test('catalog registry length matches dist/registry-index.json by_slug entry count', async () => {
    const catalogRaw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const indexRaw = await readFile(join(DIST_DIR, 'registry-index.json'), 'utf8');
    const catalog = JSON.parse(catalogRaw);
    const index = JSON.parse(indexRaw);
    expect(catalog.registry.length).toBe(Object.keys(index.by_slug).length);
  });

  test('every catalog registry row carries non-empty slug, binary, name, install', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    for (const row of parsed.registry) {
      expect(row.slug).toBeTruthy();
      expect(row.binary).toBeTruthy();
      expect(row.name).toBeTruthy();
      expect(row.install).toBeTruthy();
    }
  });

  test('catalog principles length matches content/principles/p*.md count; numbers are 1..N contiguous', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    const ns = parsed.principles.map((p: { n: number }) => p.n).sort((a: number, b: number) => a - b);
    expect(ns.length).toBeGreaterThan(0);
    for (let i = 0; i < ns.length; i++) {
      expect(ns[i]).toBe(i + 1);
    }
  });

  test('every catalog principle row carries non-empty slug, title, body_markdown', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    for (const p of parsed.principles) {
      expect(p.slug).toBeTruthy();
      expect(p.title).toBeTruthy();
      expect(p.body_markdown).toBeTruthy();
    }
  });

  test('catalog spec_sections is non-empty; every section carries non-empty slug, title, body_markdown', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    expect(parsed.spec_sections.length).toBeGreaterThan(0);
    for (const s of parsed.spec_sections) {
      expect(s.slug).toBeTruthy();
      expect(s.title).toBeTruthy();
      expect(s.body_markdown).toBeTruthy();
    }
  });

  test('catalog spec_version equals src/data/spec/VERSION trimmed', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    const versionRaw = await readFile(join(REPO_ROOT, 'src', 'data', 'spec', 'VERSION'), 'utf8');
    expect(parsed.spec_version).toBe(versionRaw.trim());
  });

  test('catalog spec_sections lists the folder sections the MCP spec tools serve', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw) as { spec_sections: { slug: string }[] };
    expect(parsed.spec_sections.map((s) => s.slug).sort()).toEqual([
      'changelog',
      'flag-names',
      'p1-non-interactive-by-default',
      'p2-structured-parseable-output',
      'p3-progressive-help-discovery',
      'p4-fail-fast-actionable-errors',
      'p5-safe-retries-mutation-boundaries',
      'p6-composable-predictable-command-structure',
      'p7-bounded-high-signal-responses',
      'p8-discoverable-skill-bundle',
      'readme',
      'scoring',
    ]);
  });

  test('the readme spec section is the src/data/spec/README.md note', async () => {
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const parsed = JSON.parse(raw) as { spec_sections: { slug: string; body_markdown: string }[] };
    const readme = parsed.spec_sections.find((s) => s.slug === 'readme');
    const note = await readFile(join(REPO_ROOT, 'src', 'data', 'spec', 'README.md'), 'utf8');
    expect(readme?.body_markdown).toBe(note);
  });

  test('build-emitted registered_tool_names equals the names served by tools/list', async () => {
    // Drift gate over the real built catalog: the shell trusts
    // registered_tool_names for rate-limit key construction, so the emitted
    // list must track what the server actually registers.
    const raw = await readFile(join(DIST_DIR, '_internal', 'mcp-catalog.json'), 'utf8');
    const emitted = (JSON.parse(raw) as { registered_tool_names?: string[] }).registered_tool_names ?? [];
    const env = {
      ASSETS: {
        fetch: () =>
          Promise.resolve(new Response(raw, { status: 200, headers: { 'content-type': 'application/json' } })),
      } as unknown as Fetcher,
    } as McpEnv;
    const result = await mcpRpcExpect200(env, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const served = (result.result?.tools ?? []).map((t) => t.name);
    expect(emitted.length).toBe(EXPECTED_TOOL_COUNT);
    expect([...emitted].sort()).toEqual([...served].sort());
  });

  test('content/mcp-skill.md renders to dist/mcp-skill.html and dist/mcp-skill.md', async () => {
    const html = await readFile(join(DIST_DIR, 'mcp-skill.html'), 'utf8');
    const md = await readFile(join(DIST_DIR, 'mcp-skill.md'), 'utf8');
    expect(html).toContain('<html');
    expect(md).toContain('# ');
  });

  test('the guide opens with "Connect a client" in the page and the twin, with the Claude Code line and auth: none', async () => {
    const html = await readFile(join(DIST_DIR, 'mcp-skill.html'), 'utf8');
    const md = await readFile(join(DIST_DIR, 'mcp-skill.md'), 'utf8');
    const firstHeading = /<h2[^>]*>(?:<a[^>]*>)?([^<]*)/.exec(html)?.[1]?.trim();
    expect(firstHeading).toBe('Connect a client');
    expect(md.split('\n').find((line) => line.startsWith('## '))).toBe('## Connect a client');
    for (const page of [html, md]) {
      expect(page).toContain('claude mcp add --transport http anc https://anc.dev/mcp');
      expect(page).toContain('auth: none');
    }
  });

  test('dist/sitemap.xml includes /mcp-skill', async () => {
    const sitemap = await readFile(join(DIST_DIR, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('/mcp-skill');
    expect(sitemap).toContain('https://anc.dev/mcp-docs');
    expect(sitemap).not.toContain('<loc>https://anc.dev/mcp</loc>');
  });
});
