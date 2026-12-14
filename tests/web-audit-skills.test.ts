// Web-audit fix-skill pages + agent-skills directory tests (plan-003
// U10/U11, R11): one generated content page per check at
// /fix/<id> (+ .md twin), and the .well-known index as a
// directory of pointers whose urls resolve to emitted artifacts.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import {
  buildAgentSkillsIndex,
  buildAgentSkillsIndexMd,
  skillPackageIndexEntry,
} from '../src/build/11a-discovery-emit.mjs';
import { normalizeWebAuditRegistry } from '../src/build/13-web-audit-registry.mjs';
import { buildSkillMarkdown, emitWebAuditSkillPages } from '../src/build/15-web-audit-skills.mjs';
import { REDIRECTED_FIX_IDS } from '../src/shared/audit-routes';
import { assembleRemediation } from '../src/worker/audit-web/remediation';
import { inputDayOnly } from './helpers/head-record';
import { FIXTURE_SKILL_DESCRIPTION, FIXTURE_SKILL_RECORD } from './helpers/skill-record';

const REPO_ROOT = new URL('..', import.meta.url).pathname;
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml');
const REMEDIATION_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'remediation.yaml');
const FILE_DATE = () => '2026-01-02';

const tmpDirs: string[] = [];
afterAll(async () => {
  for (const dir of tmpDirs) await rm(dir, { recursive: true, force: true });
});

const REAL_SOURCES = { registryPath: REGISTRY_PATH, remediationPath: REMEDIATION_PATH };
const PAGED_RETIRED_ID = 'old-mcp-card';

/** The real registry and catalog plus one retired id that keeps a page of its own, which a redirected id does not. */
async function pagedRetiredSources(): Promise<typeof REAL_SOURCES> {
  const dir = await mkdtemp(join(tmpdir(), 'web-audit-sources-'));
  tmpDirs.push(dir);
  const registry = yaml.load(await readFile(REGISTRY_PATH, 'utf8')) as { retired: Record<string, unknown> };
  const catalog = yaml.load(await readFile(REMEDIATION_PATH, 'utf8')) as { remediation: Record<string, unknown> };
  registry.retired[PAGED_RETIRED_ID] = { successor: 'mcp-server-card', reason: 'renamed' };
  catalog.remediation[PAGED_RETIRED_ID] = { title: 'An old card is published', goal: 'g', fix: 'f' };
  const sources = { registryPath: join(dir, 'registry.yaml'), remediationPath: join(dir, 'remediation.yaml') };
  await writeFile(sources.registryPath, yaml.dump(registry));
  await writeFile(sources.remediationPath, yaml.dump(catalog));
  return sources;
}

async function emitToTmp(pageDate = inputDayOnly, sources = REAL_SOURCES) {
  const distDir = await mkdtemp(join(tmpdir(), 'web-audit-skills-'));
  tmpDirs.push(distDir);
  const emitted = await emitWebAuditSkillPages({
    distDir,
    ...sources,
    themeInit: '',
    fileDate: FILE_DATE,
    pageDate,
    baseUrl: 'https://anc.dev',
  });
  return { distDir, ...emitted };
}

describe('buildSkillMarkdown', () => {
  const check = {
    id: 'openapi',
    title: 'An OpenAPI description is published',
    category: 'api',
    keyword: 'must',
    hint: 'Publish an OpenAPI 3.1 description.',
  };
  const md = buildSkillMarkdown(
    check,
    {
      title: 'An OpenAPI description is published',
      goal: 'Publish an OpenAPI description so non-MCP agents can call your API',
      fix: 'Publish an OpenAPI 3.1 description\nat /openapi.json.',
      resources: [{ label: 'OpenAPI 3.1', url: 'https://spec.openapis.org/oas/latest.html' }],
    },
    { api: 'API' },
    'https://anc.dev',
  );

  test('carries Goal, Fix, Resources, the copy-paste prompt, and the Verify tail', () => {
    expect(md).toContain('## Goal');
    expect(md).toContain('## Fix');
    expect(md).toContain('## Resources');
    expect(md).toContain('- [OpenAPI 3.1](https://spec.openapis.org/oas/latest.html)');
    expect(md).toContain('## Copy-paste prompt');
    expect(md).toContain('Skill: https://anc.dev/fix/openapi');
    expect(md).toContain('Docs: https://spec.openapis.org/oas/latest.html');
    expect(md).toContain('## Verify');
    expect(md).toContain('API, MUST');
  });

  test('the prompt Fix line is the fix collapsed to one line', () => {
    expect(md).toContain('Fix: Publish an OpenAPI 3.1 description at /openapi.json.');
  });
});

describe('emitWebAuditSkillPages', () => {
  test('emits an HTML page and a markdown twin for every registry check and every retired id whose page is not a redirect', async () => {
    const sources = await pagedRetiredSources();
    const { distDir, pages } = await emitToTmp(inputDayOnly, sources);
    const raw = await readFile(sources.registryPath, 'utf8');
    const registry = normalizeWebAuditRegistry(yaml.load(raw) as object);
    const checks = registry.checks as Array<{ id: string }>;
    const retired = Object.keys(registry.retired ?? {}).filter((id) => !Object.hasOwn(REDIRECTED_FIX_IDS, id));
    expect(retired).toEqual([PAGED_RETIRED_ID]);
    expect(pages.length).toBe(checks.length);
    const emitted = await readdir(join(distDir, 'fix'));
    expect(emitted.length).toBe((checks.length + retired.length) * 2);
    for (const id of [...checks.map((check) => check.id), ...retired]) {
      expect(emitted).toContain(`${id}.html`);
      expect(emitted).toContain(`${id}.md`);
    }
    // The first emit in this file pays module cold-start plus a full-registry
    // disk write, which exceeds bun's default 5s per-test budget on slower CI
    // runners under parallel load; warm sibling emits finish well under 1s.
  }, 30_000);

  // Stored rows and prompts copied from them still link a retired id's page,
  // so it stays live and sends the reader to the check that replaced it.
  test('a retired id gets a page naming its successor, outside the agent-skills index', async () => {
    const { distDir, pages } = await emitToTmp(inputDayOnly, await pagedRetiredSources());
    const md = await readFile(join(distDir, 'fix', `${PAGED_RETIRED_ID}.md`), 'utf8');
    expect(md).toContain(
      '> Retired web-audit check `old-mcp-card`, replaced by [`mcp-server-card`](https://anc.dev/fix/mcp-server-card)',
    );
    expect(md).toContain('the `mcp-server-card` check should report `pass`');
    expect(md).not.toContain('## Copy-paste prompt');
    const html = await readFile(join(distDir, 'fix', `${PAGED_RETIRED_ID}.html`), 'utf8');
    expect(html).toContain('<link rel="canonical" href="https://anc.dev/fix/old-mcp-card"');
    expect(html).toContain('href="https://anc.dev/fix/mcp-server-card"');
    expect(html).not.toContain('data-copy-text=');
    expect(pages.map((page) => page.id)).not.toContain(PAGED_RETIRED_ID);
  });

  // The Worker answers a redirected id's path with a 301 to its successor's
  // page, so the build emits no page there, removes one an earlier build left
  // in dist/, and lists neither in the sitemap nor the agent-skills index.
  test('a retired id whose fix page redirects gets no page, and one left in dist/ is removed', async () => {
    const distDir = await mkdtemp(join(tmpdir(), 'web-audit-skills-'));
    tmpDirs.push(distDir);
    await mkdir(join(distDir, 'fix'), { recursive: true });
    for (const id of Object.keys(REDIRECTED_FIX_IDS)) {
      await writeFile(join(distDir, 'fix', `${id}.md`), 'left over');
      await writeFile(join(distDir, 'fix', `${id}.html`), 'left over');
    }
    const { pages, fixPaths } = await emitWebAuditSkillPages({
      distDir,
      registryPath: REGISTRY_PATH,
      remediationPath: REMEDIATION_PATH,
      themeInit: '',
      fileDate: FILE_DATE,
      pageDate: inputDayOnly,
      baseUrl: 'https://anc.dev',
    });
    const emitted = await readdir(join(distDir, 'fix'));
    expect(Object.keys(REDIRECTED_FIX_IDS)).toEqual(['ai-catalog', 'well-known-mcp-card']);
    for (const [id, successor] of Object.entries(REDIRECTED_FIX_IDS)) {
      expect(emitted.filter((name) => name.startsWith(`${id}.`))).toEqual([]);
      expect(emitted).toContain(`${successor}.md`);
      expect(fixPaths).not.toContain(`/fix/${id}`);
      expect(pages.map((page) => page.id)).not.toContain(id);
    }
  });

  test('a representative page serves HTML with the skill body and the twin serves markdown', async () => {
    const { distDir } = await emitToTmp();
    const html = await readFile(join(distDir, 'fix', 'openapi.html'), 'utf8');
    expect(html).toContain('<h1');
    expect(html).toContain('Copy-paste prompt');
    const md = await readFile(join(distDir, 'fix', 'openapi.md'), 'utf8');
    expect(md).toContain('\n---\n\n# Fix: ');
  });

  test('skill HTML carries the prompt in a hidden data attribute and renders no fenced prompt', async () => {
    const { distDir } = await emitToTmp();
    const html = await readFile(join(distDir, 'fix', 'openapi.html'), 'utf8');
    // Goal/Fix prose still render as headings.
    expect(html).toContain('Goal');
    expect(html).toContain('Fix');
    // The prompt rides in the carrier, never as a fenced/pre block.
    expect(html).toContain('data-copy-text=');
    expect(html).not.toContain('<pre>');
    // The raw (unescaped) prompt Issue line is not present as visible text.
    expect(html).not.toContain("Issue: <the audit's finding for this check>");
  });

  test('skill .md keeps the Copy-paste prompt heading and fenced prompt', async () => {
    const { distDir } = await emitToTmp();
    const md = await readFile(join(distDir, 'fix', 'openapi.md'), 'utf8');
    expect(md).toContain('## Copy-paste prompt');
    expect(md).toContain('```text');
    // The Issue line is retired; the audit's own finding rides the delimited
    // evidence block the result page appends to this same prompt.
    expect(md).not.toContain('Issue:');
  });

  test('every page, a retired id included, carries its own content day in its twin and its JSON-LD', async () => {
    const headMoved = Object.assign(
      (page: { canonicalPath: string }, inputDay: string) =>
        page.canonicalPath === '/fix/openapi' ? '2026-03-04' : inputDay,
      { save: inputDayOnly.save },
    );
    const { distDir, fixPaths, pageDates } = await emitToTmp(headMoved, await pagedRetiredSources());
    expect(fixPaths).toContain('/fix/openapi');
    expect(fixPaths).toContain(`/fix/${PAGED_RETIRED_ID}`);
    for (const path of fixPaths) {
      const id = path.slice('/fix/'.length);
      const md = await readFile(join(distDir, 'fix', `${id}.md`), 'utf8');
      expect(md.startsWith('---\n')).toBe(true);
      const frontmatter = md.slice(0, md.indexOf('\n---\n'));
      expect(frontmatter).toContain(`url: https://anc.dev/fix/${id}`);
      const day = path === '/fix/openapi' ? '2026-03-04' : '2026-01-02';
      expect(pageDates.get(path)).toBe(day);
      expect(frontmatter).toContain(`dateModified: '${day}'`);
      const html = await readFile(join(distDir, 'fix', `${id}.html`), 'utf8');
      expect(html).toContain(`"dateModified":"${day}"`);
    }
  }, 30_000);

  test('every returned entry url maps to an emitted markdown artifact whose digest matches', async () => {
    const { distDir, pages } = await emitToTmp();
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      expect(page.url).toBe(`https://anc.dev/fix/${page.id}.md`);
      const artifact = await readFile(join(distDir, 'fix', `${page.id}.md`));
      const digest = new Bun.CryptoHasher('sha256').update(artifact).digest('hex');
      expect(digest).toBe(page.digest);
    }
  });

  test('a copy left under the retired path does not survive the emit', async () => {
    // dist/ is not wiped between builds, so a page emitted before the move
    // would go on answering its old URL beside the new one, and nothing else
    // in the suite would notice: every other case reads a fresh temp dir.
    const distDir = await mkdtemp(join(tmpdir(), 'web-audit-skills-stale-'));
    tmpDirs.push(distDir);
    const stale = join(distDir, 'web-audit', 'skill');
    await mkdir(stale, { recursive: true });
    await writeFile(join(stale, 'openapi.md'), 'stale');
    await emitWebAuditSkillPages({
      distDir,
      registryPath: REGISTRY_PATH,
      remediationPath: REMEDIATION_PATH,
      themeInit: '',
      fileDate: FILE_DATE,
      pageDate: inputDayOnly,
      baseUrl: 'https://anc.dev',
    });
    expect(await readdir(stale).catch(() => null)).toBeNull();
  }, 30_000);
});

describe('agent-skills directory of pointers (U11)', () => {
  const webSkills = [
    {
      id: 'openapi',
      title: 't',
      description: 'Fix the "openapi" web-audit check.',
      url: 'https://anc.dev/fix/openapi.md',
      digest: 'abc',
    },
  ];

  const packageEntry = skillPackageIndexEntry(FIXTURE_SKILL_RECORD, FIXTURE_SKILL_DESCRIPTION);

  test('index.json lists the MCP skill, the skill package, and one pointer per fix skill', () => {
    const parsed = JSON.parse(buildAgentSkillsIndex('https://anc.dev', 'deadbeef', packageEntry, webSkills));
    expect(parsed.skills.length).toBe(3);
    const entry = parsed.skills[2];
    expect(entry).toEqual({
      name: 'web-audit-fix-openapi',
      type: 'skill-md',
      description: 'Fix the "openapi" web-audit check.',
      url: 'https://anc.dev/fix/openapi.md',
      digest: 'sha256:abc',
    });
  });

  test('index.md is a human-readable twin listing the same skills', () => {
    const md = buildAgentSkillsIndexMd('https://anc.dev', FIXTURE_SKILL_RECORD, webSkills);
    expect(md).toContain('# Agent skills on anc.dev');
    expect(md).toContain('[web-audit-fix-openapi](https://anc.dev/fix/openapi.md)');
    expect(md).toContain('[MCP endpoint docs](https://anc.dev/mcp-docs.md)');
    expect(md).toContain('returns 405');
  });

  test('the built dist index lists every check with a resolvable target', async () => {
    const distIndexPath = join(REPO_ROOT, 'dist', '.well-known', 'agent-skills', 'index.json');
    const raw = await readFile(distIndexPath, 'utf8').catch(() => null);
    if (raw === null) return; // dist not built in this environment
    const parsed = JSON.parse(raw) as { skills: Array<{ name: string; url: string }> };
    const registry = normalizeWebAuditRegistry(yaml.load(await readFile(REGISTRY_PATH, 'utf8')) as object);
    const checks = registry.checks as Array<{ id: string }>;
    expect(parsed.skills.length).toBe(checks.length + 2);
    for (const skill of parsed.skills) {
      if (!skill.name.startsWith('web-audit-fix-')) continue;
      const id = skill.name.slice('web-audit-fix-'.length);
      const artifact = await readFile(join(REPO_ROOT, 'dist', 'fix', `${id}.md`), 'utf8');
      expect(artifact.length).toBeGreaterThan(0);
    }
  });
});

// The fix-skill page and the audit result page are the same prompt reached two
// ways, but they are assembled by different code in different runtimes: this
// page at build time in 15-web-audit-skills.mjs, the result page at request
// time by assembleRemediation(). They drifted once already, when the delimited
// evidence block replaced the prompt's `Issue:` line and only one side moved.
describe('the skill-page prompt equals the assembled remediation prompt', () => {
  const ENTRY = {
    title: 'An OpenAPI description is published',
    goal: 'Publish an OpenAPI description so non-MCP agents can call your API',
    fix: 'Publish an OpenAPI 3.1 description at /openapi.json covering your REST\nsurface.',
    resources: [{ label: 'OpenAPI 3.1', url: 'https://spec.openapis.org/oas/latest.html' }],
  };
  const CHECK = {
    id: 'openapi',
    category: 'api',
    tier: 'required',
    keyword: 'must',
    principle: 'P2',
    site_types: ['all'],
    antecedent: 'none',
    weight: 5,
    title: 'An OpenAPI description is published',
    hint: 'h',
    handler: 'http',
    with: {},
  };

  test('the built prompt is what assembleRemediation produces without evidence', () => {
    const md = buildSkillMarkdown(CHECK, ENTRY, { api: 'API' }, 'https://anc.dev');
    const expected = assembleRemediation(ENTRY, { checkId: 'openapi', origin: 'https://anc.dev' }).prompt;
    expect(md).toContain(expected);
  });

  test('neither side reintroduces the retired Issue line', () => {
    const md = buildSkillMarkdown(CHECK, ENTRY, { api: 'API' }, 'https://anc.dev');
    expect(md).not.toContain('Issue:');
    expect(assembleRemediation(ENTRY, { checkId: 'openapi', origin: 'https://anc.dev' }).prompt).not.toContain(
      'Issue:',
    );
  });

  // A skill page has no run behind it, so it must not invent evidence.
  test('the skill page carries no evidence block', () => {
    const md = buildSkillMarkdown(CHECK, ENTRY, { api: 'API' }, 'https://anc.dev');
    expect(md).not.toContain('begin evidence');
  });
});
