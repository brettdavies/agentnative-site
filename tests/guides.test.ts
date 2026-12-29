// The guides (src/build/16-guides.mjs): the registry's rules, the prose each
// guide carries, and what the build emits from both. Reads dist/, so
// `bun run build` comes first.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { normalizeWebAuditRegistry, normalizeWebFixPages } from '../src/build/13-web-audit-registry.mjs';
import {
  checkGuideSource,
  checkQuestionsDistinct,
  GUIDE_CHECKS_PLACEHOLDER,
  GuideRegistryError,
  guidePath,
  loadGuides,
  normalizeGuides,
} from '../src/build/16-guides.mjs';
import { breadcrumbTrail, CLI_GUIDE_CRUMB } from '../src/shared/breadcrumb';
import { QUESTION_MAX } from '../src/shared/search-head';
import { sitemapEntries } from './helpers/head-record';

const REPO_ROOT = join(import.meta.dir, '..');
const DIST = join(REPO_ROOT, 'dist');
const CONTENT_DIR = join(REPO_ROOT, 'content');
const GUIDES_PATH = join(REPO_ROOT, 'src', 'data', 'guides.yaml');
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml');
const SITE = 'https://anc.dev';

const registry = normalizeWebAuditRegistry(yaml.load(await readFile(REGISTRY_PATH, 'utf8')) as object);
const REMEDIATION_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'remediation.yaml');
const CHECK_IDS = (registry.checks as Array<{ id: string }>).map((check) => check.id);
const remediation = normalizeWebFixPages(
  yaml.load(await readFile(REMEDIATION_PATH, 'utf8')) as object,
  CHECK_IDS,
  Object.keys(registry.retired ?? {}),
) as Record<string, { question: string }>;
const { guides: GUIDES, guideByCheck } = await loadGuides({
  guidesPath: GUIDES_PATH,
  registryPath: REGISTRY_PATH,
  contentDir: CONTENT_DIR,
});

const dist = (path: string) => readFile(join(DIST, path), 'utf8');
const ENTITIES: Record<string, string> = { '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const description = (html: string) =>
  html
    .match(/<meta name="description" content="([^"]*)"/)?.[1]
    ?.replace(/&(quot|#39|lt|gt|amp);/g, (entity) => ENTITIES[entity] ?? entity);
const jsonLdTypes = (html: string): string[] => {
  const raw = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? '{}';
  return (JSON.parse(raw)['@graph'] as Array<{ '@type': string }>).map((node) => node['@type']);
};

const tmpDirs: string[] = [];
afterAll(async () => {
  for (const dir of tmpDirs) await rm(dir, { recursive: true, force: true });
});

const web = (slug: string, checks: string[]) => ({
  slug,
  label: slug,
  lane: 'web',
  question: `What is ${slug}?`,
  checks,
});
const REGISTRY = { checkIds: ['a', 'b'], retired: { old: { successor: 'a' } } };
const normalize = (...guides: unknown[]) => normalizeGuides({ guides }, REGISTRY);

describe('the guide registry', () => {
  test('accepts every check in one guide, and a CLI guide with none', () => {
    const cli = { slug: 'cli', label: 'CLI', lane: 'cli', question: 'What is a CLI?' };
    expect(normalize(web('one', ['a']), web('two', ['b']), cli).map((g) => [g.slug, g.checks])).toEqual([
      ['one', ['a']],
      ['two', ['b']],
      ['cli', []],
    ]);
  });

  test('accepts a web guide that omits checks, and leaves every check in the guides that list it', () => {
    const start = { slug: 'start', label: 'Start', lane: 'web', question: 'Where do I start?' };
    expect(normalize(start, web('one', ['a', 'b'])).map((g) => [g.slug, g.checks])).toEqual([
      ['start', []],
      ['one', ['a', 'b']],
    ]);
  });

  test.each([
    ['a live check in no guide', [web('one', ['a'])], 'live check "b" in no guide'],
    [
      'an id the registry lacks',
      [web('one', ['a', 'b', 'c'])],
      '"c" in guide "one" is not a check in src/data/web-audit/registry.yaml',
    ],
    [
      'a retired id whose successor is unlisted',
      [web('one', ['b', 'old'])],
      '"old" in guide "one" is a retired check; use its successor "a"',
    ],
    [
      'a retired id beside its listed successor',
      [web('one', ['a', 'b', 'old'])],
      'is a retired check and its successor "a" is listed too; remove "old"',
    ],
    [
      'two guides on one question',
      [web('one', ['a']), { ...web('two', ['b']), question: 'WHAT IS ONE?' }],
      'guides "one" and "two" share one question',
    ],
    ['no lane', [{ ...web('one', ['a', 'b']), lane: undefined }], 'guide "one" needs a lane; use web or cli'],
    ['a label that is no text', [{ ...web('one', ['a', 'b']), label: 404 }], 'needs a label, not 404'],
    [
      'a question with trailing space',
      [{ ...web('one', ['a', 'b']), question: 'What is one? ' }],
      'is "What is one? ", which must end in "?"',
    ],
    [
      'a check in two guides',
      [web('one', ['a', 'b']), web('two', ['b'])],
      'check "b" is listed in guides "one" and "two"',
    ],
    ['a check listed twice', [web('one', ['a', 'b', 'b'])], 'check "b" is listed twice in guide "one"'],
    ['two guides on one slug', [web('one', ['a']), web('one', ['b'])], 'two guides share the slug "one"'],
    ['the index file name', [web('index', ['a', 'b'])], "takes the guides index's file name"],
    ['a slug that is not a path segment', [web('One Guide', ['a', 'b'])], 'use lowercase words joined by hyphens'],
    ['a misspelled key', [{ ...web('one', ['a', 'b']), questoin: 'x' }], 'unknown key "questoin"'],
    ['no label', [{ ...web('one', ['a', 'b']), label: '' }], 'needs a label'],
    ['an unknown lane', [{ ...web('one', ['a', 'b']), lane: 'api' }], '.lane is "api"; use web or cli'],
    ['a statement for a question', [{ ...web('one', ['a', 'b']), question: 'Use llms.txt.' }], 'must end in "?"'],
    [
      'a long question',
      [{ ...web('one', ['a', 'b']), question: `${'w'.repeat(QUESTION_MAX)}?` }],
      `over ${QUESTION_MAX}`,
    ],
    ['a web guide with an empty checks list', [web('one', [])], 'lists no checks'],
    [
      'a CLI guide with checks',
      [{ ...web('cli', ['a', 'b']), lane: 'cli' }],
      'has lane cli and lists checks; remove them, since it walks the principles, or set the lane to web',
    ],
  ])('refuses %s, naming the file', (_name, guides, message) => {
    expect(() => normalizeGuides({ guides }, REGISTRY)).toThrow(`src/data/guides.yaml: `);
    expect(() => normalizeGuides({ guides }, REGISTRY)).toThrow(message);
  });

  test('raises an error the build prints as one line', () => {
    expect(() => normalize(web('one', ['a']))).toThrow(GuideRegistryError);
  });

  test('refuses a guide whose question is a fix page question, because the two pages would share a title', () => {
    const remediation = { a: { question: 'How do I do a?' }, b: { question: 'How do I do b?' } };
    const guides = [{ slug: 'one', question: 'how do i do A?' }];
    expect(() => checkQuestionsDistinct(guides, remediation)).toThrow(
      'guide "one".question matches the question of the fix page for "a"',
    );
    expect(() => checkQuestionsDistinct([{ slug: 'one', question: 'What is one?' }], remediation)).not.toThrow();
  });

  test('refuses a file with no guides list', () => {
    expect(() => normalizeGuides({}, REGISTRY)).toThrow('non-empty `guides` list');
  });
});

const ANSWER = 'An llms.txt file holds a title, a short summary, and links to the pages an agent needs first.';
const webGuide = { slug: 'one', lane: 'web', question: 'What is one?', checks: ['a'] };
const uncheckedGuide = { slug: 'start', lane: 'web', question: 'Where do I start?', checks: [] };
const cliGuide = { slug: 'cli', lane: 'cli', question: 'What is a CLI?' };

describe("a guide's prose", () => {
  test('gives the description from the first paragraph', () => {
    expect(checkGuideSource(webGuide, `${ANSWER}\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`)).toBe(ANSWER);
  });

  test('a web guide with no checks holds no check list', () => {
    expect(checkGuideSource(uncheckedGuide, `${ANSWER}\n`)).toBe(ANSWER);
  });

  test('keeps a # line inside fenced code, which is not a heading', () => {
    const source = `${ANSWER}\n\n\`\`\`bash\n# a comment\n\`\`\`\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`;
    expect(() => checkGuideSource(webGuide, source)).not.toThrow();
  });

  test.each([
    ['its own H1', webGuide, `# Own\n\n${ANSWER}\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`, 'carries its own H1'],
    ['no check list', webGuide, `${ANSWER}\n`, 'holds {{GUIDE_CHECKS}} 0 times'],
    [
      'a check list inside a sentence',
      webGuide,
      `${ANSWER}\n\nRun these: ${GUIDE_CHECKS_PLACEHOLDER} and then stop.\n`,
      'inside a sentence, an indent or a code fence',
    ],
    [
      'an indented check list',
      webGuide,
      `${ANSWER}\n\n  ${GUIDE_CHECKS_PLACEHOLDER}\n`,
      'inside a sentence, an indent or a code fence',
    ],
    [
      'a check list in a code fence',
      webGuide,
      `${ANSWER}\n\n\`\`\`\n${GUIDE_CHECKS_PLACEHOLDER}\n\`\`\`\n`,
      'holds {{GUIDE_CHECKS}} inside a sentence, an indent or a code fence',
    ],
    [
      'two check lists',
      webGuide,
      `${ANSWER}\n\n${GUIDE_CHECKS_PLACEHOLDER}\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`,
      'holds {{GUIDE_CHECKS}} 2 times',
    ],
    [
      'a check list on a web guide with no checks',
      uncheckedGuide,
      `${ANSWER}\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`,
      'but guide "start" lists no checks in src/data/guides.yaml; remove the placeholder or add its checks',
    ],
    [
      'a check list on the CLI guide',
      cliGuide,
      `${ANSWER}\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`,
      'the CLI guide lists no checks',
    ],
    ['a short answer', webGuide, `Too short.\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`, 'the description is 10 characters'],
    ['no sentence end', webGuide, `${ANSWER.slice(0, -1)}\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`, 'ending a sentence'],
    [
      'a long opening sentence',
      webGuide,
      `${'word '.repeat(40)}end.\n\n${GUIDE_CHECKS_PLACEHOLDER}\n`,
      'opening sentence',
    ],
  ])('refuses %s, naming the file', (_name, guide, source, message) => {
    expect(() => checkGuideSource(guide, source)).toThrow(`content/guides/${guide.slug}.md: `);
    expect(() => checkGuideSource(guide, source)).toThrow(message);
  });
});

describe('the guide files', () => {
  async function fixture(files: Record<string, string>) {
    const dir = await mkdtemp(join(tmpdir(), 'guides-'));
    tmpDirs.push(dir);
    await mkdir(join(dir, 'guides'));
    for (const [name, body] of Object.entries(files)) await writeFile(join(dir, 'guides', name), body);
    return loadGuides({ guidesPath: GUIDES_PATH, registryPath: REGISTRY_PATH, contentDir: dir });
  }

  const everyGuide = async () =>
    Object.fromEntries(
      await Promise.all(
        [...GUIDES.map((guide) => `${guide.slug}.md`), 'index.md'].map(async (name) => [
          name,
          await readFile(join(CONTENT_DIR, 'guides', name), 'utf8'),
        ]),
      ),
    ) as Record<string, string>;

  test('a registry slug with no file is refused', async () => {
    const files = await everyGuide();
    delete files['api.md'];
    expect(fixture(files)).rejects.toThrow('content/guides/api.md: missing');
  });

  test('a file with no registry slug is refused, so no page is silently left out', async () => {
    const files = { ...(await everyGuide()), 'orphan.md': ANSWER };
    expect(fixture(files)).rejects.toThrow('no guide in src/data/guides.yaml has the slug "orphan"');
  });

  test('a YAML syntax error names the registry and the line, and prints no registry dump', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'guides-'));
    tmpDirs.push(dir);
    const guidesPath = join(dir, 'guides.yaml');
    await writeFile(guidesPath, 'guides:\n  - slug: one\n    question: WebMCP: what is it?\n');
    const err = await loadGuides({ guidesPath, registryPath: REGISTRY_PATH, contentDir: dir }).catch((e) => e);
    expect(err).toBeInstanceOf(GuideRegistryError);
    expect(err.message.startsWith('src/data/guides.yaml: ')).toBe(true);
    expect(err.message).toContain('(3:');
    expect(err.message.length).toBeLessThan(600);
  });
});

describe('the emitted guides', () => {
  const checkLinks = (text: string) => [...text.matchAll(/https:\/\/anc\.dev\/fix\/([a-z0-9-]+)/g)].map(([, id]) => id);
  const htmlCheckLinks = (html: string) => [...html.matchAll(/href="\/fix\/([a-z0-9-]+)"/g)].map(([, id]) => id);

  test('every live check is in exactly one guide', () => {
    expect([...guideByCheck.keys()].sort()).toEqual([...CHECK_IDS].sort());
  });

  test.each(GUIDES.filter((guide) => guide.lane === 'web').map((guide) => [guide.slug, guide]))(
    '/guides/%s lists its checks in registry order, the same in its twin and its page',
    async (slug, guide) => {
      const twin = await dist(`guides/${slug}.md`);
      const html = await dist(`guides/${slug}.html`);
      expect(checkLinks(twin)).toEqual(guide.checks);
      expect(htmlCheckLinks(html)).toEqual(guide.checks);
      for (const id of guide.checks) expect(twin).toContain(`(\`${id}\`)`);
      const decoded = html.replace(/&(quot|#39|lt|gt|amp);/g, (entity) => ENTITIES[entity] ?? entity);
      for (const id of guide.checks) {
        const { question } = remediation[id];
        expect(twin, `${slug} twin: ${id}`).toContain(question);
        expect(decoded, `${slug} page: ${id}`).toContain(question);
      }
    },
  );

  test('every fix page and twin link exactly one guide, the one the registry names', async () => {
    const links = (text: string) =>
      [...text.matchAll(/(?:https:\/\/anc\.dev)?\/guides\/([a-z0-9-]+)/g)].map(([, s]) => s);
    for (const id of CHECK_IDS) {
      const slug = guideByCheck.get(id)?.slug ?? '';
      const twin = await dist(`fix/${id}.md`);
      const html = await dist(`fix/${id}.html`);
      const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
      expect({ id, twin: links(twin), html: links(main) }).toEqual({ id, twin: [slug], html: [slug] });
    }
  });

  test('/guides lists every guide', async () => {
    const index = await dist('guides.md');
    for (const guide of GUIDES) expect(index).toContain(`[${guide.question}](${SITE}${guidePath(guide.slug)})`);
  });

  test('/guides/llms-txt has the trail Guides then the guide, and one TechArticle with a BreadcrumbList', async () => {
    const html = await dist('guides/llms-txt.html');
    expect(breadcrumbTrail('/guides/llms-txt', 'llms.txt')).toEqual([
      { name: 'Home', path: '/' },
      { name: 'Guides', path: '/guides' },
      { name: 'llms.txt', path: '/guides/llms-txt' },
    ]);
    expect(html).toContain('<a href="/guides">Guides</a>');
    const types = jsonLdTypes(html);
    expect(types.filter((type) => type === 'TechArticle')).toHaveLength(1);
    expect(types.filter((type) => type === 'BreadcrumbList')).toHaveLength(1);
  });

  test('a principle page trails through the CLI guide under the name the guide gives itself', () => {
    const cli = GUIDES.find((guide) => guide.slug === 'cli');
    expect(CLI_GUIDE_CRUMB).toEqual({ name: String(cli?.label), path: '/guides/cli' });
    expect(breadcrumbTrail('/p4', 'Principle 4')).toEqual([
      { name: 'Home', path: '/' },
      { name: 'Guides', path: '/guides' },
      CLI_GUIDE_CRUMB,
      { name: 'Principle 4', path: '/p4' },
    ]);
  });

  test('/guides names itself once in its own trail', () => {
    expect(breadcrumbTrail('/guides', 'Guides')).toEqual([
      { name: 'Home', path: '/' },
      { name: 'Guides', path: '/guides' },
    ]);
  });

  test('the sitemap lists /guides and every guide with a lastmod', async () => {
    const byPath = new Map((await sitemapEntries()).map((entry) => [entry.path, entry.lastmod]));
    for (const path of ['/guides', ...GUIDES.map((guide) => guidePath(guide.slug))]) {
      expect({ path, dated: /^\d{4}-\d{2}-\d{2}$/.test(byPath.get(path) ?? '') }).toEqual({ path, dated: true });
    }
  });

  test('no built guide or twin holds a placeholder or a site-relative link', async () => {
    for (const stem of ['guides', ...GUIDES.map((guide) => `guides/${guide.slug}`)]) {
      const twin = await dist(`${stem}.md`);
      expect({ stem, placeholders: twin.includes('{{') }).toEqual({ stem, placeholders: false });
      expect({ stem, relative: twin.match(/\]\(\/[^)]*\)/g) ?? [] }).toEqual({ stem, relative: [] });
      expect({ stem, placeholders: (await dist(`${stem}.html`)).includes('{{') }).toEqual({
        stem,
        placeholders: false,
      });
    }
  });

  test("a guide page's description is the answer its first paragraph gives", async () => {
    for (const guide of GUIDES) {
      expect(description(await dist(`guides/${guide.slug}.html`))).toBe(String(guide.description));
    }
  });
});

describe('the guides in the llms surfaces', () => {
  test('llms.txt names the site in its H1', async () => {
    expect((await dist('llms.txt')).split('\n')[0]).toBe('# anc.dev');
  });

  test('llms.txt links every guide twin with its question, and no fix page', async () => {
    const llms = await dist('llms.txt');
    for (const guide of GUIDES) {
      expect(llms).toContain(`- [${guide.question}](https://anc.dev/guides/${guide.slug}.md)`);
    }
    expect(llms).toContain('](https://anc.dev/guides.md)');
    expect(llms).not.toContain('/fix/');
  });

  test('llms-full.txt carries every guide body with its check list', async () => {
    const full = await dist('llms-full.txt');
    for (const guide of GUIDES) {
      expect(full).toContain(`Canonical-Markdown: https://anc.dev/guides/${guide.slug}.md`);
      expect(full).toContain(`\n# ${guide.question}\n`);
      for (const check of guide.checks) expect(full).toContain(`](https://anc.dev/fix/${check})`);
      const relative = full.replaceAll('](https://anc.dev/', '](/');
      const paragraphs = guide.source
        .split(/\n{2,}/)
        .map((block: string) => block.trim())
        .filter((block: string) => block !== '' && block !== GUIDE_CHECKS_PLACEHOLDER);
      for (const paragraph of paragraphs)
        expect(relative, `${guide.slug}: ${paragraph.slice(0, 40)}`).toContain(paragraph);
    }
  });
});
