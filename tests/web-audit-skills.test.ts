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
import { normalizeWebAuditRegistry, projectWebRemediation } from '../src/build/13-web-audit-registry.mjs';
import { buildSkillMarkdown, emitWebAuditSkillPages } from '../src/build/15-web-audit-skills.mjs';
import { loadGuides } from '../src/build/16-guides.mjs';
import { WEB_AUDIT_STALE_AFTER_MS } from '../src/shared/audit-envelope';
import { REDIRECTED_FIX_IDS } from '../src/shared/audit-routes';
import { DESCRIPTION_MAX, DESCRIPTION_MIN, TITLE_MAX, TITLE_MIN } from '../src/shared/search-head';
import { assembleRemediation } from '../src/worker/audit-web/remediation';
import { inputDayOnly } from './helpers/head-record';
import { FIXTURE_SKILL_DESCRIPTION, FIXTURE_SKILL_RECORD } from './helpers/skill-record';

const REPO_ROOT = new URL('..', import.meta.url).pathname;
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml');
const REMEDIATION_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'remediation.yaml');
const GUIDES_PATH = join(REPO_ROOT, 'src', 'data', 'guides.yaml');
const { guideByCheck } = await loadGuides({
  guidesPath: GUIDES_PATH,
  registryPath: REGISTRY_PATH,
  contentDir: join(REPO_ROOT, 'content'),
});
const GUIDE_ARGS = { guidesPath: GUIDES_PATH, guideByCheck };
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

/** A live check's catalog entry, with every key its fix page renders. */
const ENTRY = {
  title: 'An OpenAPI description is published',
  question: 'How do I publish an OpenAPI description?',
  description: 'Publish an OpenAPI description of your HTTP API so an agent can find its endpoints.',
  what: 'An OpenAPI description lists the endpoints of an HTTP API.',
  why: 'An agent builds a client from it.',
  goal: 'Publish an OpenAPI description so non-MCP agents can call your API',
  fix: 'Publish an OpenAPI 3.1 description\nat /openapi.json.',
  example: '```json\n{ "openapi": "3.1.0" }\n```',
  resources: [{ label: 'OpenAPI 3.1', url: 'https://spec.openapis.org/oas/latest.html' }],
};

/** The body of one `##` section of a twin, up to the next heading. */
function section(md: string, heading: string): string {
  const start = md.indexOf(`## ${heading}\n\n`);
  expect(start).toBeGreaterThan(-1);
  const body = md.slice(start + heading.length + 5);
  const end = body.indexOf('\n## ');
  return (end === -1 ? body : body.slice(0, end)).trimEnd();
}

async function emitToTmp(pageDate = inputDayOnly, sources = REAL_SOURCES, ancWebReleased = true) {
  const distDir = await mkdtemp(join(tmpdir(), 'web-audit-skills-'));
  tmpDirs.push(distDir);
  const emitted = await emitWebAuditSkillPages({
    distDir,
    ...sources,
    ...GUIDE_ARGS,
    themeInit: '',
    fileDate: FILE_DATE,
    pageDate,
    baseUrl: 'https://anc.dev',
    ancWebReleased,
  });
  return { distDir, ...emitted };
}

async function liveCheckIds(): Promise<string[]> {
  const registry = normalizeWebAuditRegistry(yaml.load(await readFile(REGISTRY_PATH, 'utf8')) as object);
  return (registry.checks as Array<{ id: string }>).map((check) => check.id);
}

describe('buildSkillMarkdown', () => {
  const check = {
    id: 'openapi',
    title: 'An OpenAPI description is published',
    category: 'api',
    keyword: 'must',
    hint: 'Publish an OpenAPI 3.1 description.',
  };
  const md = buildSkillMarkdown(check, ENTRY, { api: 'API' }, 'https://anc.dev', true);

  test('answers its question in order: what, why, fix, example, verify, resources, prompt', () => {
    expect(md.match(/^#{1,2} .+$/gm)).toEqual([
      '# How do I publish an OpenAPI description?',
      '## What it is',
      '## Why it matters',
      '## The fix',
      '## Example',
      '## Verify',
      '## Resources',
      '## Copy-paste prompt',
    ]);
    expect(md).toStartWith(`# ${ENTRY.question}\n\n${ENTRY.description}\n`);
    expect(md).toContain('the `openapi` check (API, MUST)');
    expect(section(md, 'What it is')).toBe(ENTRY.what);
    expect(section(md, 'The fix')).toBe(`${ENTRY.goal}.\n\n${ENTRY.fix}`);
    expect(section(md, 'Example')).toBe(ENTRY.example);
    expect(md).toContain('- [OpenAPI 3.1](https://spec.openapis.org/oas/latest.html)');
    expect(md).toContain('Skill: https://anc.dev/fix/openapi');
    expect(md).toContain('Docs: https://spec.openapis.org/oas/latest.html');
  });

  test('Verify states when a re-audit is real and that fresh audits are limited', () => {
    const verify = section(md, 'Verify');
    expect(verify).toContain('`openapi` check should report `pass`');
    expect(verify).toContain(`younger than ${WEB_AUDIT_STALE_AFTER_MS / 1000} seconds is reused`);
    expect(verify).toContain('`freshness.refresh_after`');
    expect(verify).toContain('Fresh audits are rate limited.');
    expect(verify).toContain('`anc web <host> --check openapi`');
  });

  test('Verify leaves out the local command until a released anc has it', () => {
    expect(buildSkillMarkdown(check, ENTRY, { api: 'API' }, 'https://anc.dev', false)).not.toContain('anc web');
  });

  test('a goal that ends its own sentence gets no second period', () => {
    const ended = buildSkillMarkdown(check, { ...ENTRY, goal: 'Publish it.' }, { api: 'API' }, 'https://anc.dev', true);
    expect(section(ended, 'The fix')).toStartWith('Publish it.\n\n');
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
      ...GUIDE_ARGS,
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
    expect(md).toContain('\n---\n\n# How do I publish an OpenAPI description?\n');
  });

  test('a page takes its title and description from its question, and still names its check', async () => {
    const { distDir } = await emitToTmp();
    const html = await readFile(join(distDir, 'fix', 'llms-txt.html'), 'utf8');
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
    expect(title).toEndWith('? · agentnative');
    expect(title.length).toBeGreaterThanOrEqual(TITLE_MIN);
    expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(description.length).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
    expect(description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(html).toContain('<code>llms-txt</code>');
  });

  test("the agent-skills index keeps describing each page by its check's title", async () => {
    const { pages } = await emitToTmp();
    const llms = pages.find((page) => page.id === 'llms-txt');
    expect(llms?.description).toBe('Fix the "/llms.txt present with a summary and link index" web-audit check.');
    for (const page of pages) expect(page.description).toBe(`Fix the "${page.title}" web-audit check.`);
  });

  // get_web_remediation answers from the Worker's projection of the catalog,
  // so the page's fix section has to be that goal and fix, not a second copy.
  test('the fix section is the goal and fix get_web_remediation returns', async () => {
    const { distDir } = await emitToTmp();
    const registry = normalizeWebAuditRegistry(yaml.load(await readFile(REGISTRY_PATH, 'utf8')) as object);
    const catalog = projectWebRemediation(
      await readFile(REMEDIATION_PATH, 'utf8'),
      registry as Parameters<typeof projectWebRemediation>[1],
    );
    const served = assembleRemediation(catalog['llms-txt'], { checkId: 'llms-txt', origin: 'https://anc.dev' });
    const md = await readFile(join(distDir, 'fix', 'llms-txt.md'), 'utf8');
    expect(section(md, 'The fix')).toBe(`${served.goal}.\n\n${served.fix}`);
  });

  test("every live page's Verify names the local command for its own check", async () => {
    const { distDir } = await emitToTmp();
    for (const id of await liveCheckIds()) {
      const md = await readFile(join(distDir, 'fix', `${id}.md`), 'utf8');
      expect(section(md, 'Verify')).toContain(`\`anc web <host> --check ${id}\``);
    }
  }, 30_000);

  test('no page or twin names anc web while no released anc has it', async () => {
    const { distDir } = await emitToTmp(inputDayOnly, await pagedRetiredSources(), false);
    for (const name of await readdir(join(distDir, 'fix'))) {
      const page = await readFile(join(distDir, 'fix', name), 'utf8');
      expect({ name, namesAncWeb: page.includes('anc web') }).toEqual({ name, namesAncWeb: false });
    }
  }, 30_000);

  test('skill HTML carries the prompt in a hidden data attribute and renders no fenced prompt', async () => {
    const { distDir } = await emitToTmp();
    const html = await readFile(join(distDir, 'fix', 'openapi.html'), 'utf8');
    // The prompt rides in the carrier, never as a fenced/pre block; the
    // example is the page's one code block.
    expect(html).toContain('data-copy-text=');
    const blocks = html.match(/<pre[\s\S]*?<\/pre>/g) ?? [];
    expect(blocks.length).toBe(1);
    expect(blocks[0]).not.toContain('Skill:');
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
      ...GUIDE_ARGS,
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
