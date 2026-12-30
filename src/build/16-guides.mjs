// Topic guides: /guides and one /guides/<slug> page per entry of
// src/data/guides.yaml, each with its markdown twin. A guide's prose is
// content/guides/<slug>.md, and its check list is generated from the
// remediation catalog, so a guide never restates fix text and cannot disagree
// with get_web_remediation. The list is static markdown: the HTML page, the
// twin and /llms-full.txt carry the same text.

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yaml from 'js-yaml';
import { fixPath } from '../shared/audit-routes';
import { GUIDES_PATH } from '../shared/breadcrumb';
import {
  BRAND,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  descriptionFits,
  QUESTION_MAX,
  SENTENCE_END,
  TITLE_MAX,
} from '../shared/search-head';
import { normalizeWebAuditRegistry, normalizeWebFixPages } from './13-web-audit-registry.mjs';
import { extractDescription, extractTitle } from './content.mjs';
import { renderMarkdown } from './render.mjs';
import { emitShell } from './shell.mjs';
import { composeTwin } from './util.mjs';

const THIS_MODULE = fileURLToPath(import.meta.url);

export const GUIDE_CHECKS_PLACEHOLDER = '{{GUIDE_CHECKS}}';

const REGISTRY_FILE = 'src/data/guides.yaml';
const WEB_REGISTRY_FILE = 'src/data/web-audit/registry.yaml';
const GUIDE_KEYS = ['slug', 'label', 'lane', 'question', 'checks'];
const LANES = ['web', 'cli'];
const INDEX_SLUG = 'index';
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// The index lists websites first, wherever it names both.
const LANE_HEADINGS = [
  ['web', 'Websites, APIs and MCP servers'],
  ['cli', 'Command-line tools'],
];

export const guidePath = (slug) => `${GUIDES_PATH}/${slug}`;

/** A mistake in the registry or a guide's prose, which the build reports as one `error:` line. */
export class GuideRegistryError extends Error {}

const fail = (file, problem) => {
  throw new GuideRegistryError(`${file}: ${problem}`);
};

function parseYaml(text, file) {
  try {
    return yaml.load(text);
  } catch (err) {
    if (err instanceof yaml.YAMLException) return fail(file, err.message);
    throw err;
  }
}

/** A question works as a page's H1 and `<title>` with the brand appended. */
function checkQuestion(file, subject, question) {
  if (typeof question !== 'string' || question.trim() === '') {
    fail(file, `${subject} needs a question; write one line ending in "?"`);
  }
  if (question.includes('\n')) fail(file, `${subject}.question holds a line break; write it on one line`);
  if (!question.endsWith('?')) {
    fail(file, `${subject}.question is ${JSON.stringify(question)}, which must end in "?"; write it as a question`);
  }
  if (question.length > QUESTION_MAX) {
    fail(
      file,
      `${subject}.question is ${question.length} characters, over ${QUESTION_MAX} (${TITLE_MAX} minus ' · ${BRAND}'); shorten it`,
    );
  }
}

function checkShape(guide, position) {
  if (guide === null || typeof guide !== 'object' || Array.isArray(guide)) {
    fail(REGISTRY_FILE, `guide ${position} is not a mapping; give it ${GUIDE_KEYS.join(', ')}`);
  }
  const { slug } = guide;
  if (typeof slug !== 'string' || !SLUG_RE.test(slug)) {
    fail(REGISTRY_FILE, `guide ${position}.slug is ${JSON.stringify(slug)}; use lowercase words joined by hyphens`);
  }
  if (slug === INDEX_SLUG) {
    fail(REGISTRY_FILE, `guide "${slug}" takes the guides index's file name; rename it`);
  }
  for (const key of Object.keys(guide)) {
    if (!GUIDE_KEYS.includes(key)) {
      fail(
        REGISTRY_FILE,
        `guide "${slug}" has the unknown key "${key}"; remove it or fix the spelling (keys: ${GUIDE_KEYS.join(', ')})`,
      );
    }
  }
  if (typeof guide.label !== 'string' || guide.label.trim() === '') {
    fail(
      REGISTRY_FILE,
      `guide "${slug}" needs a label, not ${JSON.stringify(guide.label)}; it names the page in its breadcrumb`,
    );
  }
  if (guide.lane === undefined) fail(REGISTRY_FILE, `guide "${slug}" needs a lane; use ${LANES.join(' or ')}`);
  if (!LANES.includes(guide.lane)) {
    fail(REGISTRY_FILE, `guide "${slug}".lane is ${JSON.stringify(guide.lane)}; use ${LANES.join(' or ')}`);
  }
  checkQuestion(REGISTRY_FILE, `guide "${slug}"`, guide.question);
  const checks = guide.checks ?? [];
  if (!Array.isArray(checks)) fail(REGISTRY_FILE, `guide "${slug}".checks is not a list; give it check ids`);
  if (guide.lane === 'cli' && checks.length > 0) {
    fail(
      REGISTRY_FILE,
      `guide "${slug}" has lane cli and lists checks; remove them, since it walks the principles, or set the lane to web`,
    );
  }
  if (guide.lane === 'web' && Object.hasOwn(guide, 'checks') && checks.length === 0) {
    fail(REGISTRY_FILE, `web guide "${slug}" lists no checks; add its check ids or remove the guide`);
  }
  return { slug, label: guide.label, lane: guide.lane, question: guide.question, checks };
}

/**
 * The registry's guides, each live check in exactly one of them.
 *
 * @param {unknown} doc — the parsed guides.yaml
 * @param {{ checkIds: string[], retired?: Record<string, { successor: string }> }} registry
 * @returns {Array<{ slug: string, label: string, lane: 'web' | 'cli', question: string, checks: string[] }>}
 */
export function normalizeGuides(doc, { checkIds, retired = {} }) {
  if (!doc || !Array.isArray(doc.guides) || doc.guides.length === 0) {
    fail(REGISTRY_FILE, 'expected a non-empty `guides` list');
  }
  const guides = doc.guides.map((guide, i) => checkShape(guide, i + 1));

  const slugs = new Set();
  const questionOf = new Map();
  const guideOf = new Map();
  const live = new Set(checkIds);
  const listed = new Set(guides.flatMap((guide) => guide.checks));
  for (const guide of guides) {
    if (slugs.has(guide.slug)) fail(REGISTRY_FILE, `two guides share the slug "${guide.slug}"; rename one`);
    slugs.add(guide.slug);
    const key = guide.question.toLowerCase();
    if (questionOf.has(key)) {
      fail(REGISTRY_FILE, `guides "${questionOf.get(key)}" and "${guide.slug}" share one question; reword one`);
    }
    questionOf.set(key, guide.slug);
    for (const id of guide.checks) {
      if (Object.hasOwn(retired, id)) {
        const { successor } = retired[id];
        fail(
          REGISTRY_FILE,
          listed.has(successor)
            ? `"${id}" in guide "${guide.slug}" is a retired check and its successor "${successor}" is listed too; remove "${id}"`
            : `"${id}" in guide "${guide.slug}" is a retired check; use its successor "${successor}"`,
        );
      }
      if (!live.has(id)) {
        fail(
          REGISTRY_FILE,
          `"${id}" in guide "${guide.slug}" is not a check in ${WEB_REGISTRY_FILE}; fix the id or remove it`,
        );
      }
      if (guideOf.has(id)) {
        const first = guideOf.get(id);
        const where = first === guide.slug ? `twice in guide "${first}"` : `in guides "${first}" and "${guide.slug}"`;
        fail(REGISTRY_FILE, `check "${id}" is listed ${where}; keep it once`);
      }
      guideOf.set(id, guide.slug);
    }
  }
  const unmapped = checkIds.filter((id) => !guideOf.has(id));
  if (unmapped.length > 0) {
    const named = unmapped.map((id) => `"${id}"`).join(', ');
    fail(REGISTRY_FILE, `live check${unmapped.length > 1 ? 's' : ''} ${named} in no guide; add to one guide's checks`);
  }
  return guides;
}

/** The `# ` lines outside fenced code, where a `#` is a shell or config comment. */
function topHeadings(markdown) {
  const found = [];
  let fence = null;
  for (const line of markdown.split('\n')) {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/)?.[1][0];
    if (marker) {
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
    } else if (fence === null && /^#\s/.test(line)) {
      found.push(line);
    }
  }
  return found;
}

/** The page's meta description: the answer its first paragraph gives. */
function answerDescription(file, markdown) {
  let description;
  try {
    description = extractDescription(markdown);
  } catch (err) {
    fail(file, `${err.message}; shorten the first paragraph's opening sentence`);
  }
  if (!descriptionFits(description) || !SENTENCE_END.test(description)) {
    fail(
      file,
      `the description is ${description.length} characters (${JSON.stringify(description)}); the first paragraph must answer the question in ${DESCRIPTION_MIN} to ${DESCRIPTION_MAX} characters, ending a sentence`,
    );
  }
  return description;
}

/**
 * How often the placeholder appears, and how many of those are a line of its
 * own outside a code fence. A web guide's check list takes one whole line, so a
 * placeholder inside a sentence, an indent or a code fence would render a
 * broken list.
 */
function placeholderUse(source) {
  let fenced = false;
  let total = 0;
  let alone = 0;
  for (const line of source.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    const found = line.split(GUIDE_CHECKS_PLACEHOLDER).length - 1;
    total += found;
    if (found === 1 && !fenced && line === GUIDE_CHECKS_PLACEHOLDER) alone += 1;
  }
  return { total, alone };
}

/** A guide's question is its page's title, so no fix page may carry the same one. */
export function checkQuestionsDistinct(guides, remediation) {
  const fixOf = new Map(Object.entries(remediation).map(([id, entry]) => [entry.question?.toLowerCase(), id]));
  for (const guide of guides) {
    const id = fixOf.get(guide.question.toLowerCase());
    if (id !== undefined) {
      fail(REGISTRY_FILE, `guide "${guide.slug}".question matches the question of the fix page for "${id}"; reword it`);
    }
  }
}

/** One guide's prose against its registry entry. Returns its meta description. */
export function checkGuideSource(guide, source) {
  const file = `content/guides/${guide.slug}.md`;
  if (topHeadings(source).length > 0) {
    fail(file, `carries its own H1; delete it, since the build writes the H1 from the question in ${REGISTRY_FILE}`);
  }
  const { total, alone } = placeholderUse(source);
  const listsChecks = (guide.checks ?? []).length > 0;
  if (listsChecks && total !== 1) {
    fail(
      file,
      `holds ${GUIDE_CHECKS_PLACEHOLDER} ${total} times; a web guide holds it once, where its check list goes`,
    );
  }
  if (listsChecks && alone !== 1) {
    fail(
      file,
      `holds ${GUIDE_CHECKS_PLACEHOLDER} inside a sentence, an indent or a code fence; put it alone on its own line, where its check list goes`,
    );
  }
  if (!listsChecks && total !== 0) {
    fail(
      file,
      guide.lane === 'cli'
        ? `holds ${GUIDE_CHECKS_PLACEHOLDER}; the CLI guide lists no checks, so remove it`
        : `holds ${GUIDE_CHECKS_PLACEHOLDER}, but guide "${guide.slug}" lists no checks in ${REGISTRY_FILE}; remove the placeholder or add its checks`,
    );
  }
  return answerDescription(file, `# ${guide.question}\n\n${source}`);
}

async function readSource(path, file, hint) {
  try {
    return await readFile(path, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return fail(file, `missing; ${hint}`);
  }
}

/**
 * Read and validate the registry and every guide's prose, so a mistake stops
 * the build before any page is written.
 *
 * @param {{ guidesPath: string, registryPath: string, contentDir: string }} opts
 *   `contentDir` is the site's content directory, which holds `guides/`
 */
export async function loadGuides({ guidesPath, registryPath, contentDir }) {
  const registry = normalizeWebAuditRegistry(yaml.load(await readFile(registryPath, 'utf8')));
  const checkIds = registry.checks.map((check) => check.id);
  const retired = registry.retired ?? {};
  const guides = normalizeGuides(parseYaml(await readFile(guidesPath, 'utf8'), REGISTRY_FILE), { checkIds, retired });

  const sourceDir = join(contentDir, 'guides');
  const withSources = [];
  for (const guide of guides) {
    const contentPath = join(sourceDir, `${guide.slug}.md`);
    const source = await readSource(
      contentPath,
      `content/guides/${guide.slug}.md`,
      `write the guide's prose or remove "${guide.slug}" from ${REGISTRY_FILE}`,
    );
    withSources.push({ ...guide, contentPath, source, description: checkGuideSource(guide, source) });
  }

  const slugs = new Set(guides.map((guide) => guide.slug));
  for (const name of await readdir(sourceDir)) {
    const slug = name.replace(/\.md$/, '');
    if (name.endsWith('.md') && slug !== INDEX_SLUG && !slugs.has(slug)) {
      fail(`content/guides/${name}`, `no guide in ${REGISTRY_FILE} has the slug "${slug}"; add one or delete the file`);
    }
  }

  const indexPath = join(sourceDir, `${INDEX_SLUG}.md`);
  const indexSource = await readSource(indexPath, 'content/guides/index.md', 'write the guides index prose');
  checkQuestion('content/guides/index.md', 'the H1', extractTitle(indexSource));
  answerDescription('content/guides/index.md', indexSource);

  return {
    guidesPath,
    guides: withSources,
    guideByCheck: new Map(withSources.flatMap((guide) => guide.checks.map((id) => [id, guide]))),
    index: { contentPath: indexPath, source: indexSource },
    checkIds,
    retiredIds: Object.keys(retired),
  };
}

/**
 * A web guide's checks in walk order, each with its question, goal, fix page and
 * pass rate, then the sentence naming the set and the audit days the rates cover.
 */
export function guideCheckList(guide, remediation, passRates) {
  const items = guide.checks.map((id, i) => {
    const { question, goal } = remediation[id];
    return `${i + 1}. [${question}](${fixPath(id)}) (\`${id}\`): ${goal}. Pass rate: ${passRates.rate(id)}.`;
  });
  return `${items.join('\n')}\n\n${passRates.measured}`;
}

function indexList(guides) {
  return LANE_HEADINGS.map(([lane, heading]) => {
    const rows = guides.filter((guide) => guide.lane === lane);
    if (rows.length === 0) return null;
    const items = rows.map((guide) => `- [${guide.question}](${guidePath(guide.slug)}): ${guide.description}`);
    return `## ${heading}\n\n${items.join('\n')}`;
  })
    .filter((section) => section !== null)
    .join('\n\n');
}

/** The remediation catalog's entries, one per live check and per retired id. */
export async function readRemediation(remediationPath, { checkIds, retiredIds }) {
  return normalizeWebFixPages(yaml.load(await readFile(remediationPath, 'utf8')), checkIds, retiredIds);
}

/**
 * Emit `/guides` and every guide page with its twin.
 *
 * @param {{ distDir: string, loaded: Awaited<ReturnType<typeof loadGuides>>, remediationPath: string, passRates: Awaited<ReturnType<typeof import('./17-pass-rates.mjs').loadPassRates>>, themeInit: string, fileDate: ((...paths: string[]) => string) & { published: (...paths: string[]) => string }, pageDate: ReturnType<typeof import('./head-dates.mjs').loadHeadDates>, baseUrl?: string }} opts
 * @returns {Promise<{ pages: Array<{ slug: string, question: string, lane: 'web' | 'cli', path: string, markdown: string, dateModified: string }>, paths: string[], pageDates: Map<string, string> }>}
 *   `pages` lists the guides without the index, in registry order; `markdown`
 *   is the source the twin and /llms-full.txt carry.
 */
export async function emitGuides({
  distDir,
  loaded,
  remediationPath,
  passRates,
  themeInit,
  fileDate,
  pageDate,
  baseUrl,
}) {
  const { guidesPath, guides, index } = loaded;
  const remediation = await readRemediation(remediationPath, loaded);
  checkQuestionsDistinct(guides, remediation);
  const outDir = join(distDir, 'guides');
  // dist/ survives between builds, and a renamed guide's page would keep answering its old URL.
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const pageDates = new Map();
  const emit = async ({ canonicalPath, title, description, markdown, breadcrumb, lane, stem, contentPath, inputs }) => {
    const head = { title, description, canonicalPath };
    const dateModified = pageDate(head, fileDate(...inputs, THIS_MODULE));
    pageDates.set(canonicalPath, dateModified);
    await writeFile(join(distDir, `${stem}.md`), composeTwin({ ...head, dateModified }, markdown, baseUrl));
    await writeFile(
      join(distDir, `${stem}.html`),
      emitShell({
        ...head,
        breadcrumb,
        lane,
        bodyHtml: `<article class="container doc">${await renderMarkdown(markdown)}</article>`,
        themeInitJs: themeInit,
        dateModified,
        datePublished: fileDate.published(contentPath),
      }),
    );
    return dateModified;
  };

  const pages = [];
  for (const guide of guides) {
    const body = guide.source.replace(GUIDE_CHECKS_PLACEHOLDER, () => guideCheckList(guide, remediation, passRates));
    const markdown = `# ${guide.question}\n\n${body.trim()}\n`;
    const path = guidePath(guide.slug);
    const dateModified = await emit({
      canonicalPath: path,
      title: guide.question,
      description: guide.description,
      markdown,
      breadcrumb: guide.label,
      lane: guide.lane,
      stem: path.slice(1),
      contentPath: guide.contentPath,
      inputs: [
        guidesPath,
        guide.contentPath,
        ...(guide.checks.length > 0 ? [remediationPath, ...passRates.inputs] : []),
      ],
    });
    pages.push({ slug: guide.slug, question: guide.question, lane: guide.lane, path, markdown, dateModified });
  }

  const indexMarkdown = `${index.source.trim()}\n\n${indexList(guides)}\n`;
  await emit({
    canonicalPath: GUIDES_PATH,
    title: extractTitle(indexMarkdown),
    description: extractDescription(indexMarkdown),
    markdown: indexMarkdown,
    breadcrumb: 'Guides',
    lane: 'web',
    stem: GUIDES_PATH.slice(1),
    contentPath: index.contentPath,
    inputs: [guidesPath, index.contentPath, ...guides.map((guide) => guide.contentPath)],
  });

  return {
    pages,
    index: { title: extractTitle(indexMarkdown), path: GUIDES_PATH },
    paths: [GUIDES_PATH, ...pages.map((page) => page.path)],
    pageDates,
  };
}
