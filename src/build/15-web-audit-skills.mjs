// Per-check web-audit fix skills. Emits one content page per registry check
// at dist/fix/<id>.html plus its markdown twin, generated from the registry +
// remediation catalog (STAR: remediation.yaml is the single prose source, so
// the skill pages and the get_web_remediation tool can never drift apart).
// A retired check id keeps a page, which names its successor, because its
// URL is still reachable: from outside the site (bookmarks, search results,
// prompts copied while the check was live) and from a result page rendered
// while the registry fails to load, which links each row's own id. One
// REDIRECTED_FIX_IDS lists has none, because the Worker answers its path
// with a 301 to the successor's page.
//
// Served through the standard asset-first dispatch: /fix/<id> resolves the
// HTML, the `.md` suffix or `Accept: text/markdown` resolves the twin, and an
// unknown check id 404s like any missing asset.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yaml from 'js-yaml';
import { WEB_AUDIT_STALE_AFTER_MS } from '../shared/audit-envelope';
import { AUDIT_PATH, fixPath, REDIRECTED_FIX_IDS } from '../shared/audit-routes';
import { escHtml } from '../shared/scorecard-format.mjs';
import { endSentence, headTitle } from '../shared/search-head';
import { ANC_WEB_RELEASED } from '../worker/audit-web/provenance-copy';
import { normalizeWebAuditRegistry, normalizeWebFixPages } from './13-web-audit-registry.mjs';
import { guidePath } from './16-guides.mjs';
import { renderMarkdown } from './render.mjs';
import { emitShell } from './shell.mjs';
import { composeTwin, resolveBaseUrl } from './util.mjs';

const THIS_MODULE = fileURLToPath(import.meta.url);
const moduleSource = (name) => fileURLToPath(new URL(name, import.meta.url));

const KEYWORD_LABELS = { must: 'MUST', should: 'SHOULD', may: 'MAY' };

/** Collapse multi-line markdown to the single-line prompt form (mirrors
 * src/worker/audit-web/remediation.ts). */
function oneLine(text) {
  return text.replace(/\s*\n\s*/g, ' ').trim();
}

function resourcesSection(entry) {
  return entry.resources.length > 0
    ? ['## Resources', '', ...entry.resources.map((r) => `- [${r.label}](${r.url})`), '']
    : [];
}

/** "(Category, KEYWORD)" for a check. */
function checkLabel(check, categories) {
  return `${categories[check.category] ?? check.category}, ${KEYWORD_LABELS[check.keyword] ?? check.keyword}`;
}

/** The Verify section, the same on every fix page: audit again and read `checkId`'s row. */
function verifySection(checkId, baseUrl, ancWebReleased) {
  const audit = `${baseUrl}${AUDIT_PATH}`;
  const local = ancWebReleased
    ? [
        `\`anc web <host> --check ${checkId}\` re-checks from your own machine with no rate limit and exits with that row's code.`,
        '',
      ]
    : [];
  return [
    '## Verify',
    '',
    `Audit the site again at [${audit}](${audit}) or call the \`audit_website\` MCP tool: the \`${checkId}\` check should report \`pass\`. A result younger than ${WEB_AUDIT_STALE_AFTER_MS / 1000} seconds is reused, so wait until its \`freshness.refresh_after\` before you audit again. Fresh audits are rate limited.`,
    '',
    ...local,
  ];
}

/**
 * Assemble one live check's page parts once, so the markdown twin (with the
 * fenced prompt) and the HTML page (with a hidden copy carrier) share a
 * single prose + prompt source.
 *
 * @param {object} check — normalized registry check
 * @param {{ goal: string, fix: string, resources: Array<{label: string, url: string}>,
 *   question: string, description: string, what: string, why: string, example: string }} entry
 * @param {Record<string, string>} categories — slug → display label
 * @param {string} baseUrl
 * @param {boolean} ancWebReleased
 * @param {{ slug: string, question: string }} [guide] — the guide that lists the check
 * @param {string} [rateLine] — the check's pass-rate sentence
 */
function assembleSkill(check, entry, categories, baseUrl, ancWebReleased, guide, rateLine) {
  const docsLine = entry.resources.length > 0 ? [`Docs: ${entry.resources.map((r) => r.url).join(', ')}`] : [];
  const prose = [
    `# ${entry.question}`,
    '',
    entry.description,
    '',
    `> Web-audit fix skill for the \`${check.id}\` check (${checkLabel(check, categories)}).${guide ? ` Guide: [${guide.question}](${guidePath(guide.slug)})` : ''}`,
    ...(rateLine ? ['>', `> ${rateLine}`] : []),
    '',
    '## What it is',
    '',
    entry.what.trim(),
    '',
    '## Why it matters',
    '',
    entry.why.trim(),
    '',
    '## The fix',
    '',
    endSentence(entry.goal),
    '',
    entry.fix.trim(),
    '',
    '## Example',
    '',
    entry.example.trim(),
    '',
    ...verifySection(check.id, baseUrl, ancWebReleased),
    ...resourcesSection(entry),
  ];
  // These lines must stay byte-identical to assembleRemediation() in
  // src/worker/audit-web/remediation.ts assembled without evidence, because
  // this page and the audit result page are the same prompt reached two ways.
  // A skill page describes a check in general, so it has no run to quote: the
  // audit's own finding rides the delimited evidence block that the result
  // page appends. tests/web-audit-skills.test.ts pins the two together.
  const promptIntro = `Paste this into your coding agent. [Your audit](${baseUrl}${AUDIT_PATH}) adds what it observed for this check:`;
  const promptLines = [
    `Goal: ${oneLine(entry.goal)}`,
    `Fix: ${oneLine(entry.fix)}`,
    `Skill: ${baseUrl}${fixPath(check.id)}`,
    ...docsLine,
  ];
  return { prose, promptIntro, promptLines };
}

/**
 * Markdown twin for one check: prose + the fenced copy-paste prompt. This is
 * the served `.md` (and the digest source), so fetch-only agents keep the
 * full prompt.
 */
export function buildSkillMarkdown(
  check,
  entry,
  categories,
  baseUrl,
  ancWebReleased = ANC_WEB_RELEASED,
  guide,
  rateLine,
) {
  const a = assembleSkill(check, entry, categories, baseUrl, ancWebReleased, guide, rateLine);
  return [...a.prose, '## Copy-paste prompt', '', a.promptIntro, '', '```text', ...a.promptLines, '```', ''].join('\n');
}

/**
 * Markdown for a retired check id's page: what replaced it and why, then its
 * catalog text. It carries no copy-paste prompt, because no audit reports a
 * retired id, so none adds what it observed; Verify names the successor.
 *
 * @param {string} id — the retired check id
 * @param {{ successor: string, reason: string }} retired — its registry entry
 * @param {object} successor — the normalized successor check
 * @param {{ title: string, goal: string, fix: string, resources: Array<{label: string, url: string}> }} remediation
 * @param {Record<string, string>} categories
 * @param {string} baseUrl
 * @param {boolean} [ancWebReleased]
 */
export function buildRetiredSkillMarkdown(
  id,
  retired,
  successor,
  remediation,
  categories,
  baseUrl,
  ancWebReleased = ANC_WEB_RELEASED,
) {
  return [
    `# Fix: ${remediation.title}`,
    '',
    `> Retired web-audit check \`${id}\`, replaced by [\`${successor.id}\`](${baseUrl}${fixPath(successor.id)}) (${checkLabel(successor, categories)}): ${retired.reason}.`,
    '',
    '## Goal',
    '',
    endSentence(remediation.goal),
    '',
    '## Fix',
    '',
    remediation.fix.trim(),
    '',
    ...resourcesSection(remediation),
    ...verifySection(successor.id, baseUrl, ancWebReleased),
  ].join('\n');
}

/**
 * HTML body for one check: the prose and the prompt heading render normally;
 * the prompt itself never renders — it rides in a hidden `data-copy-text`
 * carrier that clipboard.js turns into a Copy-prompt button. Returned as
 * pre-rendered HTML segments so the carrier's multi-line attribute bypasses
 * the markdown renderer.
 *
 * @returns {Promise<string>} the assembled body HTML
 */
async function buildSkillHtmlBody(check, entry, categories, baseUrl, ancWebReleased, guide, rateLine) {
  const a = assembleSkill(check, entry, categories, baseUrl, ancWebReleased, guide, rateLine);
  const body = [...a.prose, '## Copy-paste prompt', '', a.promptIntro, ''].join('\n');
  const carrier = `<span class="skill-prompt" data-copy-text="${escHtml(a.promptLines.join('\n'))}" hidden></span>`;
  return `${await renderMarkdown(body)}\n${carrier}`;
}

/**
 * Emit every fix-skill page (HTML + markdown twin) and return the entries
 * the agent-skills discovery index lists, plus the canonical path of every
 * page emitted, a retired check's included, and each page's content day. A
 * live page's inputs are the registry, the remediation catalog, the guide
 * registry, the pass-rate snapshot and its text sources, this module, and the
 * two modules its Verify text takes values from. A retired page shows no rate.
 *
 * @param {{ distDir: string, registryPath: string, remediationPath: string, guidesPath: string, guideByCheck: Map<string, { slug: string, question: string }>, passRates: Awaited<ReturnType<typeof import('./17-pass-rates.mjs').loadPassRates>>, themeInit: string, fileDate: (...paths: string[]) => string, pageDate: ReturnType<typeof import('./head-dates.mjs').loadHeadDates>, baseUrl?: string, ancWebReleased?: boolean }} opts
 * @returns {Promise<{ pages: Array<{ id: string, title: string, description: string, url: string, digest: string }>, fixPaths: string[], pageDates: Map<string, string> }>}
 */
export async function emitWebAuditSkillPages({
  distDir,
  registryPath,
  remediationPath,
  guidesPath,
  guideByCheck,
  passRates,
  themeInit,
  fileDate,
  pageDate,
  baseUrl,
  ancWebReleased = ANC_WEB_RELEASED,
}) {
  const base = resolveBaseUrl(baseUrl);
  const registry = normalizeWebAuditRegistry(yaml.load(await readFile(registryPath, 'utf8')));
  const retired = registry.retired ?? {};
  const remediation = normalizeWebFixPages(
    yaml.load(await readFile(remediationPath, 'utf8')),
    registry.checks.map((c) => c.id),
    Object.keys(retired),
  );

  const pageInputs = [
    registryPath,
    remediationPath,
    guidesPath,
    THIS_MODULE,
    moduleSource('../shared/audit-envelope.ts'),
    moduleSource('../worker/audit-web/provenance-copy.ts'),
  ];
  const inputDay = fileDate(...pageInputs, ...passRates.inputs);
  const retiredDay = fileDate(...pageInputs);
  const pageDates = new Map();
  const skillDir = join(distDir, 'fix');
  // dist/ survives between builds, and the Worker no longer claims the retired
  // path: a page left there would be served straight off the assets binding
  // beside the new one.
  await rm(join(distDir, 'web-audit', 'skill'), { recursive: true, force: true });
  await mkdir(skillDir, { recursive: true });

  const pages = [];
  const fixPaths = [];
  for (const check of registry.checks) {
    const entry = remediation[check.id];
    const guide = guideByCheck.get(check.id);
    if (!guide) throw new Error(`web-audit fix pages: check "${check.id}" is in no guide of guides.yaml`);
    const rateLine = passRates.line(check.id);
    const markdown = buildSkillMarkdown(check, entry, registry.categories, base, ancWebReleased, guide, rateLine);
    const head = {
      title: entry.question,
      headTitle: headTitle(entry.question, check.title),
      description: entry.description,
      canonicalPath: fixPath(check.id),
    };
    const dateModified = pageDate(head, inputDay);
    pageDates.set(head.canonicalPath, dateModified);
    const served = composeTwin({ ...head, dateModified }, markdown, baseUrl);
    await writeFile(join(skillDir, `${check.id}.md`), served);
    await writeFile(
      join(skillDir, `${check.id}.html`),
      emitShell({
        ...head,
        breadcrumb: check.breadcrumb,
        bodyHtml: await buildSkillHtmlBody(check, entry, registry.categories, base, ancWebReleased, guide, rateLine),
        themeInitJs: themeInit,
        lane: 'web',
        dateModified,
      }),
    );
    pages.push({
      id: check.id,
      title: check.title,
      description: `Fix the "${check.title}" web-audit check.`,
      url: `${base}${fixPath(check.id)}.md`,
      digest: createHash('sha256').update(served).digest('hex'),
    });
    fixPaths.push(fixPath(check.id));
  }
  // Retired pages answer old links only, so the agent-skills index, which
  // lists the checks an audit reports, does not carry them.
  const checkById = new Map(registry.checks.map((check) => [check.id, check]));
  for (const [id, successor] of Object.entries(REDIRECTED_FIX_IDS)) {
    if (retired[id]?.successor !== successor) {
      throw new Error(
        `web-audit fix pages: REDIRECTED_FIX_IDS sends "${id}" to "${successor}", but the registry retires it to ${JSON.stringify(retired[id]?.successor ?? null)}`,
      );
    }
    // dist/ survives between builds, and the asset would otherwise outlive the redirect that replaces it.
    await rm(join(skillDir, `${id}.md`), { force: true });
    await rm(join(skillDir, `${id}.html`), { force: true });
  }
  for (const [id, entry] of Object.entries(retired)) {
    if (Object.hasOwn(REDIRECTED_FIX_IDS, id)) continue;
    const successor = checkById.get(entry.successor);
    const markdown = buildRetiredSkillMarkdown(
      id,
      entry,
      successor,
      remediation[id],
      registry.categories,
      base,
      ancWebReleased,
    );
    const title = `Fix: ${remediation[id].title}`;
    const description = `The retired "${id}" web-audit check, replaced by ${entry.successor}.`;
    const head = { title, description, canonicalPath: fixPath(id) };
    const dateModified = pageDate(head, retiredDay);
    pageDates.set(head.canonicalPath, dateModified);
    await writeFile(join(skillDir, `${id}.md`), composeTwin({ ...head, dateModified }, markdown, baseUrl));
    await writeFile(
      join(skillDir, `${id}.html`),
      emitShell({
        ...head,
        breadcrumb: `${successor.breadcrumb} (retired)`,
        bodyHtml: await renderMarkdown(markdown),
        themeInitJs: themeInit,
        lane: 'web',
        dateModified,
      }),
    );
    fixPaths.push(fixPath(id));
  }
  return { pages, fixPaths, pageDates };
}
