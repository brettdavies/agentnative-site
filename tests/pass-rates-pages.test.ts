// The pages that show pass rates (src/build/17-pass-rates.mjs): /pass-rates,
// each web guide's check list and each fix page. The fixture tests emit into a
// temp dist from a snapshot the test writes, so they hold however the committed
// snapshot is refreshed; the built-site tests read dist/, so `bun run build`
// comes first.

import { afterAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { normalizeWebAuditRegistry } from '../src/build/13-web-audit-registry.mjs';
import { emitWebAuditSkillPages } from '../src/build/15-web-audit-skills.mjs';
import { emitGuides, loadGuides } from '../src/build/16-guides.mjs';
import { loadPassRates, passRatesWidget } from '../src/build/17-pass-rates.mjs';
import { NOT_MEASURED_TEXT, type PassRateSnapshot, parsePassRateSnapshot, TOO_FEW_TEXT } from '../src/shared/pass-rate';
import { inputDayOnly, sitemapEntries } from './helpers/head-record';
import { PAGED_RETIRED_ID, writePagedRetiredSources } from './helpers/paged-retired-sources';

const REPO_ROOT = join(import.meta.dir, '..');
const DIST = join(REPO_ROOT, 'dist');
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml');
const REMEDIATION_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'remediation.yaml');
const GUIDES_PATH = join(REPO_ROOT, 'src', 'data', 'guides.yaml');
const SNAPSHOT_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'pass-rates.json');

const registry = normalizeWebAuditRegistry(yaml.load(await readFile(REGISTRY_PATH, 'utf8')) as object);
const CHECK_IDS = (registry.checks as Array<{ id: string }>).map((check) => check.id);
const loaded = await loadGuides({
  guidesPath: GUIDES_PATH,
  registryPath: REGISTRY_PATH,
  contentDir: join(REPO_ROOT, 'content'),
});
const snapshot = parsePassRateSnapshot(JSON.parse(await readFile(SNAPSHOT_PATH, 'utf8')), SNAPSHOT_PATH);
const RATED_GUIDES = loaded.guides.filter((guide: { checks: string[] }) => guide.checks.length > 0);
const GUIDE_ID = 'llms-txt';
const GUIDE_CHECKS: string[] = loaded.guides.find((guide: { slug: string }) => guide.slug === GUIDE_ID)?.checks ?? [];

const tmpDirs: string[] = [];
afterAll(async () => {
  for (const dir of tmpDirs) await rm(dir, { recursive: true, force: true });
});

const tmp = async (prefix: string): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
};

const [RATED, TOO_FEW, UNMEASURED] = GUIDE_CHECKS;
const GHOST = 'ghost-check';
const FIXTURE: PassRateSnapshot = {
  read_on: '2026-03-02',
  audited_from: '2026-03-01T08:00:00.000Z',
  audited_to: '2026-03-02T09:00:00.000Z',
  skipped: [],
  checks: { [RATED]: { rate: 79 }, [TOO_FEW]: { too_few: true }, [GHOST]: { rate: 50 } },
};
const MEASURED = 'Measured over the curated web leaderboard, audited from 2026-03-01 to 2026-03-02.';

async function fixtureRates(snapshot: PassRateSnapshot = FIXTURE) {
  const path = join(await tmp('pass-rates-'), 'pass-rates.json');
  await writeFile(path, JSON.stringify(snapshot));
  return loadPassRates({ path, checkIds: CHECK_IDS });
}

const fileDate = Object.assign(() => '2026-01-02', { published: () => '2026-01-01' });
const read = (dir: string, file: string) => readFile(join(dir, file), 'utf8');

async function emitFixtureGuides(passRates: Awaited<ReturnType<typeof fixtureRates>>) {
  const distDir = await tmp('pass-rates-guides-');
  await emitGuides({
    distDir,
    loaded,
    remediationPath: REMEDIATION_PATH,
    passRates,
    themeInit: '',
    fileDate,
    pageDate: inputDayOnly,
    baseUrl: 'https://anc.dev',
  });
  return distDir;
}

async function emitFixtureFixPages(
  passRates: Awaited<ReturnType<typeof fixtureRates>>,
  days?: (path: string) => string,
  sources: { registryPath: string; remediationPath: string } = {
    registryPath: REGISTRY_PATH,
    remediationPath: REMEDIATION_PATH,
  },
) {
  const distDir = await tmp('pass-rates-fix-');
  const emitted = await emitWebAuditSkillPages({
    distDir,
    ...sources,
    guidesPath: GUIDES_PATH,
    guideByCheck: loaded.guideByCheck,
    passRates,
    themeInit: '',
    fileDate: days ? (...paths: string[]) => paths.map(days).sort().at(-1) ?? '2026-01-02' : () => '2026-01-02',
    pageDate: inputDayOnly,
    baseUrl: 'https://anc.dev',
  });
  return { distDir, ...emitted };
}

const rateLines = (text: string): string[] => text.match(/Pass rate: [^.<]*\./g) ?? [];

describe('loadPassRates', () => {
  test('a rate, a too-few flag and a missing check each take their own text', async () => {
    const rates = await fixtureRates();
    expect([rates.rate(RATED), rates.rate(TOO_FEW), rates.rate(UNMEASURED)]).toEqual([
      '79%',
      TOO_FEW_TEXT,
      NOT_MEASURED_TEXT,
    ]);
  });

  test('a snapshot id the registry lacks is named in a warning and shown nowhere', async () => {
    const rates = await fixtureRates();
    expect(rates.warnings).toHaveLength(1);
    expect(rates.warnings[0]).toContain(`"${GHOST}"`);
    const dist = await emitFixtureGuides(rates);
    for (const guide of RATED_GUIDES) expect(await read(dist, `guides/${guide.slug}.md`)).not.toContain(GHOST);
  });

  test('a measured check names the set and the audit days, and an unmeasured one names neither', async () => {
    const rates = await fixtureRates();
    expect(rates.line(RATED)).toBe(`Pass rate: 79%. ${MEASURED}`);
    expect(rates.line(TOO_FEW)).toBe(`Pass rate: ${TOO_FEW_TEXT}. ${MEASURED}`);
    expect(rates.line(UNMEASURED)).toBe(`Pass rate: ${NOT_MEASURED_TEXT}.`);
  });

  test('a snapshot that breaks its shape stops the build with the file named', async () => {
    const path = join(await tmp('pass-rates-bad-'), 'pass-rates.json');
    await writeFile(path, JSON.stringify({ ...FIXTURE, checks: { [RATED]: { rate: 120 } } }));
    expect(loadPassRates({ path, checkIds: CHECK_IDS })).rejects.toThrow('src/data/web-audit/pass-rates.json');
  });
});

describe('a guide', () => {
  test('lists each check with its rate and names the set and the days once, in the twin and the page', async () => {
    const dist = await emitFixtureGuides(await fixtureRates());
    const twin = await read(dist, `guides/${GUIDE_ID}.md`);
    const html = await read(dist, `guides/${GUIDE_ID}.html`);
    const wanted = [
      'Pass rate: 79%.',
      `Pass rate: ${TOO_FEW_TEXT}.`,
      ...GUIDE_CHECKS.slice(2).map(() => `Pass rate: ${NOT_MEASURED_TEXT}.`),
    ];
    expect(rateLines(twin)).toEqual(wanted);
    expect(rateLines(html)).toEqual(wanted);
    expect(twin.split(MEASURED)).toHaveLength(2);
    expect(html.split(MEASURED)).toHaveLength(2);
  });

  test('the CLI guide and the index show no rate', async () => {
    const dist = await emitFixtureGuides(await fixtureRates());
    for (const stem of ['guides', 'guides/cli']) expect(await read(dist, `${stem}.md`)).not.toContain('Pass rate');
  });

  test('a web guide is dated by the snapshot', async () => {
    const dist = await tmp('pass-rates-dated-');
    const passRates = await fixtureRates();
    const inputs: string[][] = [];
    await emitGuides({
      distDir: dist,
      loaded,
      remediationPath: REMEDIATION_PATH,
      passRates,
      themeInit: '',
      fileDate: Object.assign(
        (...paths: string[]) => {
          inputs.push(paths);
          return '2026-01-02';
        },
        { published: () => '2026-01-01' },
      ),
      pageDate: inputDayOnly,
      baseUrl: 'https://anc.dev',
    });
    const forGuide = inputs.filter((paths) => paths.includes(passRates.path));
    expect(forGuide).toHaveLength(RATED_GUIDES.length);
    for (const paths of forGuide) for (const input of passRates.inputs) expect(paths).toContain(input);
  });
});

describe('a fix page', () => {
  test('carries its rate as a second quote paragraph, the same in the twin and the page', async () => {
    const { distDir } = await emitFixtureFixPages(await fixtureRates());
    const cases: Array<[string, string]> = [
      [RATED, `> Pass rate: 79%. ${MEASURED}`],
      [TOO_FEW, `> Pass rate: ${TOO_FEW_TEXT}. ${MEASURED}`],
      [UNMEASURED, `> Pass rate: ${NOT_MEASURED_TEXT}.`],
    ];
    for (const [id, quoted] of cases) {
      const twin = await read(distDir, `fix/${id}.md`);
      const html = await read(distDir, `fix/${id}.html`);
      expect({ id, twin: twin.includes(`>\n${quoted}\n`) }).toEqual({ id, twin: true });
      expect({ id, html: html.includes(quoted.slice(2)) }).toEqual({ id, html: true });
    }
  });

  test('the rate never reaches the copy-paste prompt', async () => {
    const { distDir } = await emitFixtureFixPages(await fixtureRates());
    const twin = await read(distDir, `fix/${RATED}.md`);
    const prompt = twin.slice(twin.indexOf('## Copy-paste prompt'));
    expect(prompt).not.toContain('Pass rate');
    expect(await read(distDir, `fix/${RATED}.html`)).not.toMatch(/data-copy-text="[^"]*Pass rate/);
  });

  test('every agent-skills digest matches the twin the site serves', async () => {
    const { distDir, pages } = await emitFixtureFixPages(await fixtureRates());
    for (const page of pages) {
      const served = await read(distDir, `fix/${page.id}.md`);
      expect({ id: page.id, digest: createHash('sha256').update(served).digest('hex') }).toEqual({
        id: page.id,
        digest: page.digest,
      });
    }
  });

  test('a new snapshot day moves every live page and no retired one', async () => {
    const passRates = await fixtureRates();
    const days = (path: string) => (path === passRates.path ? '2026-03-02' : '2026-01-02');
    const sources = await writePagedRetiredSources(await tmp('pass-rates-retired-'));
    const { pageDates } = await emitFixtureFixPages(passRates, days, sources);
    const live = new Set(CHECK_IDS.map((id) => `/fix/${id}`));
    expect(pageDates.get(`/fix/${PAGED_RETIRED_ID}`)).toBe('2026-01-02');
    for (const [path, day] of pageDates) {
      expect({ path, day }).toEqual({ path, day: live.has(path) ? '2026-03-02' : '2026-01-02' });
    }
  });

  test('a retired check that keeps a page shows no rate', async () => {
    const sources = await writePagedRetiredSources(await tmp('pass-rates-retired-'));
    const { distDir } = await emitFixtureFixPages(await fixtureRates(), undefined, sources);
    const twin = await read(distDir, `fix/${PAGED_RETIRED_ID}.md`);
    expect(twin).toContain('Retired web-audit check');
    expect(twin).not.toContain('Pass rate');
    expect(await read(distDir, `fix/${PAGED_RETIRED_ID}.html`)).not.toContain('Pass rate');
  });
});

describe('the /pass-rates slot', () => {
  test('lists every live check once under its guide, each linked to its fix page', async () => {
    const widget = await passRatesWidget({
      loaded,
      remediationPath: REMEDIATION_PATH,
      passRates: await fixtureRates(),
    });
    for (const id of CHECK_IDS) {
      expect({ id, links: widget.md.split(`](/fix/${id})`).length - 1 }).toEqual({ id, links: 1 });
    }
    expect(widget.md.startsWith(MEASURED)).toBe(true);
    expect(widget.html).toBe(`<div class="pass-rates">\n\n${widget.md}\n\n</div>`);
  });

  test('holds no table for a guide with no checks', async () => {
    const unchecked = {
      slug: 'start',
      label: 'Start',
      lane: 'web' as const,
      question: 'Where do I start?',
      checks: [],
      contentPath: '',
      source: '',
      description: '',
    };
    const { md } = await passRatesWidget({
      loaded: { ...loaded, guides: [unchecked, ...loaded.guides] },
      remediationPath: REMEDIATION_PATH,
      passRates: await fixtureRates(),
    });
    expect(md).not.toContain(unchecked.question);
    const headings = [...md.matchAll(/^### \[([^\]]+)\]/gm)].map((match) => match[1]);
    expect(headings).toEqual(RATED_GUIDES.map((guide: { question: string }) => guide.question));
  });

  test('prints each check the way its guide does', async () => {
    const passRates = await fixtureRates();
    const { md } = await passRatesWidget({ loaded, remediationPath: REMEDIATION_PATH, passRates });
    expect(md).toContain(`(/fix/${RATED}) (\`${RATED}\`) | 79% |`);
    expect(md).toContain(`(/fix/${TOO_FEW}) (\`${TOO_FEW}\`) | ${TOO_FEW_TEXT} |`);
    expect(md).toContain(`(/fix/${UNMEASURED}) (\`${UNMEASURED}\`) | ${NOT_MEASURED_TEXT} |`);
  });

  test('is dated by the snapshot, the guides registry and the catalog', async () => {
    const passRates = await fixtureRates();
    const { sources } = await passRatesWidget({ loaded, remediationPath: REMEDIATION_PATH, passRates });
    expect(sources).toEqual(expect.arrayContaining([passRates.path, GUIDES_PATH, REMEDIATION_PATH]));
  });
});

describe('the built site', () => {
  const dist = (file: string) => readFile(join(DIST, file), 'utf8');
  const CELL = /^(\d{1,3}%|too few sites to report|not measured yet)$/;

  test('/pass-rates lists all 68 checks, names the set and the days, and shows no count', async () => {
    const twin = await dist('pass-rates.md');
    const rows = [...twin.matchAll(/^\| \[[^\]]+\]\(https:\/\/anc\.dev\/fix\/([^)]+)\) \(`\1`\) \| ([^|]+) \|$/gm)];
    expect(rows.map((row) => row[1]).sort()).toEqual([...CHECK_IDS].sort());
    expect(CHECK_IDS).toHaveLength(68);
    for (const [, id, cell] of rows) expect({ id, ok: CELL.test(cell) }).toEqual({ id, ok: true });
    expect(twin).toContain('Measured over the curated web leaderboard, audited');
    expect(twin).not.toMatch(/\b\d+ (sites|hosts|domains|scorecards)\b/);
    expect(twin).not.toContain('{{');
    expect((await dist('pass-rates.html')).includes('{{')).toBe(false);
  });

  test('/pass-rates groups the checks by web guide in registry order', async () => {
    const twin = await dist('pass-rates.md');
    const headings = [...twin.matchAll(/^### \[([^\]]+)\]/gm)].map((match) => match[1]);
    expect(headings).toEqual(RATED_GUIDES.map((guide: { question: string }) => guide.question));
  });

  test('the same check reads the same on /pass-rates, its guide and its fix page', async () => {
    const table = new Map(
      [...(await dist('pass-rates.md')).matchAll(/\]\(https:\/\/anc\.dev\/fix\/([^)]+)\) \(`\1`\) \| ([^|]+) \|/g)].map(
        (m) => [m[1], m[2]],
      ),
    );
    for (const guide of RATED_GUIDES as Array<{ slug: string; checks: string[] }>) {
      const guideTwin = await dist(`guides/${guide.slug}.md`);
      for (const id of guide.checks) {
        const rate = table.get(id);
        expect({ id, guide: guideTwin.includes(`(\`${id}\`): `) && guideTwin.includes(`Pass rate: ${rate}.`) }).toEqual(
          {
            id,
            guide: true,
          },
        );
        expect({ id, fix: (await dist(`fix/${id}.md`)).includes(`> Pass rate: ${rate}.`) }).toEqual({ id, fix: true });
      }
    }
  });

  test('the llms-txt guide shows each of its checks a percentage or a stated reason, the same in the page and the twin', async () => {
    const twin = rateLines(await dist(`guides/${GUIDE_ID}.md`));
    const html = rateLines(await dist(`guides/${GUIDE_ID}.html`));
    expect(twin).toHaveLength(GUIDE_CHECKS.length);
    expect(html).toEqual(twin);
    for (const line of twin) expect(CELL.test(line.slice('Pass rate: '.length, -1))).toBe(true);
    for (const [i, id] of GUIDE_CHECKS.entries()) {
      const entry = snapshot.checks[id];
      const want = entry === undefined ? NOT_MEASURED_TEXT : 'too_few' in entry ? TOO_FEW_TEXT : `${entry.rate}%`;
      expect({ id, line: twin[i] }).toEqual({ id, line: `Pass rate: ${want}.` });
    }
  });

  test('the sitemap lists both data pages with a lastmod', async () => {
    const byPath = new Map((await sitemapEntries()).map((entry) => [entry.path, entry.lastmod]));
    for (const path of ['/pass-rates', '/agent-traffic']) {
      expect({ path, dated: /^\d{4}-\d{2}-\d{2}$/.test(byPath.get(path) ?? '') }).toEqual({ path, dated: true });
    }
  });

  test('llms.txt lists both under Data and not under Pages, and llms-full.txt carries both', async () => {
    const index = await dist('llms.txt');
    const section = (heading: string) => index.split(`## ${heading}\n`)[1]?.split('\n## ')[0] ?? '';
    for (const name of ['pass-rates', 'agent-traffic']) {
      expect({ name, data: section('Data').includes(`https://anc.dev/${name}.md)`) }).toEqual({ name, data: true });
      expect({ name, pages: section('Pages').includes(`/${name}.md`) }).toEqual({ name, pages: false });
    }
    const full = await dist('llms-full.txt');
    expect(full).toContain('Source: https://anc.dev/pass-rates\n');
    expect(full).toContain('Source: https://anc.dev/agent-traffic\n');
    expect(full).toContain('Measured over the curated web leaderboard, audited');
    expect(full).toContain('## What is counted');
    expect(full).toContain('read them at /agent-traffic or /agent-traffic.md');
    expect(full).not.toContain('{{AGENT_TRAFFIC}}');
    expect(full).not.toContain('{{PASS_RATES}}');
  });
});
