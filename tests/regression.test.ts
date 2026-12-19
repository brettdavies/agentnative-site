// CRITICAL regression tests (ce-work prompt). These gate every PR —
// if any goes red, the site ships with a broken citation primitive.
//
//   1. Anchor-slug snapshot against docs/DESIGN.md §3.5's eight LOCKED slugs.
//      Renaming ANY of these breaks every inbound link, HN comment, blog
//      quote, or agent citation in perpetuity.
//
//   2. llms.txt shape — H1 + `>` summary + H2 "Principles" + 8 `.md`
//      bullets + H2 "Scorecards". Shape is the llmstxt.org contract for
//      agent discovery.
//
//   3. Markdown twin equivalence: dist/p<n>.md must equal
//      composeTwin(frontmatter, content/principles/p<n>-*.md). The
//      `/p<n>.md` endpoint promises the authored bytes behind a
//      title/description/url/dateModified frontmatter block, not a
//      re-wrapped derivative.
//
//   4. Scorecard pages — leaderboard exists with a <table>, at least one
//      per-tool scorecard page exists, and sitemap includes scorecard paths.
//
//  10. One content date per page: each page's sitemap <lastmod> is the
//      newest day among its inputs and the day its <title> or meta
//      description last changed, and every dated page carries that one date
//      in its sitemap entry, JSON-LD, article:modified_time, and twin.
//
//  11. Web-audit projections: the registry and fix catalog the build ships to
//      the Worker are what the CLI vendors from the contract, compacted by the
//      build's last step. The contract keeps the readable form so a registry
//      change reads as a short diff in both repos.
//
// Run `bun run build` before these tests (bun test does not auto-build).

import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { minifyJson } from '../src/build/12-minify-dist.mjs';
import { CONTRACT_BUILD_DIR, CONTRACT_FINGERPRINT_PATH } from '../src/build/web-audit-contract-paths.mjs';
import { ANC_WEB_DOCS_PATH } from '../src/shared/scoring-copy';
import { headDayOf, sitemapEntries } from './helpers/head-record';

const REPO_ROOT = join(import.meta.dir, '..');
const DIST = join(REPO_ROOT, 'dist');
const CONTENT = join(REPO_ROOT, 'content');

// docs/DESIGN.md §3.5 — locked anchor slugs. DO NOT edit this list casually.
// Renaming here must be simultaneous with a rename in docs/DESIGN.md + a 301
// redirect in the Worker per docs/DESIGN.md §3.5 "propagation protocol".
const LOCKED_SLUGS = [
  'p1-non-interactive-by-default',
  'p2-structured-parseable-output',
  'p3-progressive-help-discovery',
  'p4-fail-fast-actionable-errors',
  'p5-safe-retries-mutation-boundaries',
  'p6-composable-predictable-command-structure',
  'p7-bounded-high-signal-responses',
  'p8-discoverable-skill-bundle',
];

describe('regression #1 — anchor slug snapshot (docs/DESIGN.md §3.5 locked list)', () => {
  test('the homepage carries the marker the release gate and the live sweep read', async () => {
    const html = await readFile(join(DIST, 'index.html'), 'utf8');
    expect(html).toContain('hero__title');
  });

  test('homepage links to every principle page', async () => {
    const html = await readFile(join(DIST, 'index.html'), 'utf8');
    for (let n = 1; n <= 8; n++) {
      expect(html).toContain(`href="/p${n}"`);
    }
  });

  test('every locked slug appears exactly once as an id in its per-principle page', async () => {
    for (const slug of LOCKED_SLUGS) {
      const n = LOCKED_SLUGS.indexOf(slug) + 1;
      const html = await readFile(join(DIST, `p${n}.html`), 'utf8');
      const matches = html.match(new RegExp(`id="${slug}"`, 'g')) ?? [];
      expect({ n, slug, count: matches.length }).toEqual({ n, slug, count: 1 });
    }
  });

  test('no stray draft slugs in principle pages', async () => {
    for (let n = 1; n <= 8; n++) {
      const html = await readFile(join(DIST, `p${n}.html`), 'utf8');
      // Tier keywords in slug would indicate drift (§3.5 forbids this).
      expect(html).not.toMatch(/id="p\d+-(must|should|may)-/i);
      // Uppercase `P<n>-` in ids would fail browser anchor matching.
      expect(html).not.toMatch(/id="P\d+-/);
    }
  });
});

describe('regression #2 — llms.txt shape (llmstxt.org + A5)', () => {
  test('has H1, blockquote summary, ## Guides, ## CLI standard with 8 principle bullets, ## Pages, and both scorecard sections', async () => {
    const llms = await readFile(join(DIST, 'llms.txt'), 'utf8');
    const lines = llms.split('\n');

    // First non-empty line is `# <Title>`.
    const firstContent = lines.find((l) => l.trim() !== '') ?? '';
    expect(firstContent.startsWith('# ')).toBe(true);

    // Contains a `> ` blockquote summary line.
    expect(llms).toMatch(/^> /m);

    // Sections run web-first: guides, data, website scorecards, then the CLI track.
    const headings = [...llms.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(headings).toEqual([
      'Programmatic access',
      'Guides',
      'Data',
      'Website scorecards',
      'CLI standard',
      'Pages',
      'Skill',
      'CLI scorecards',
    ]);

    // Contains exactly eight `- [...](.../p<n>.md)` bullets.
    const principleLinks = llms.match(/^- \[[^\]]+\]\([^)]*\/p\d+\.md\)$/gm) ?? [];
    expect(principleLinks.length).toBe(8);

    // Bullets are in p1..p8 order.
    const orderedNumbers = principleLinks.map((l) => l.match(/\/p(\d+)\.md/)?.[1]).map((s) => (s ? Number(s) : 0));
    expect(orderedNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    // Contains ## Pages with check, install, and about sub-pages.
    expect(llms).toContain('## Pages');
    expect(llms).toMatch(/^- \[[^\]]+\]\([^)]*\/audit\.md\)$/m);
    expect(llms).toMatch(/^- \[[^\]]+\]\([^)]*\/install\.md\)$/m);
    expect(llms).toMatch(/^- \[[^\]]+\]\([^)]*\/about\.md\)$/m);

    // CLI scorecards carry at least the leaderboard link.
    expect(llms).toMatch(/^- \[CLI leaderboard\]\([^)]*\/scorecards\.md\)$/m);
    const scorecardLinks = llms.match(/^- \[[^\]]+\]\([^)]*\/scorecards\.md\)$/gm) ?? [];
    expect(scorecardLinks.length).toBeGreaterThanOrEqual(1);
  });
});

describe('regression #3 — markdown twin is frontmatter + source with site-relative links absolutified', () => {
  test.each(
    Array.from({ length: LOCKED_SLUGS.length }, (_, i) => {
      const n = i + 1;
      return [n, `${LOCKED_SLUGS[i]}.md`] as const;
    }),
  )('dist/p%s.md == composeTwin(frontmatter, content/principles/%s)', async (n, sourceName) => {
    const { composeTwin } = await import('../src/build/util.mjs');
    const { extractDescription, extractTitle } = await import('../src/build/content.mjs');
    const distContent = await readFile(join(DIST, `p${n}.md`), 'utf8');
    const sourceContent = await readFile(join(CONTENT, 'principles', sourceName), 'utf8');
    const expected = composeTwin(
      {
        title: extractTitle(sourceContent),
        description: extractDescription(sourceContent),
        canonicalPath: `/p${n}`,
        dateModified: newest(lastCommitDay(join('content', 'principles', sourceName)), await headDayOf(`/p${n}`)),
      },
      sourceContent,
    );
    expect(distContent).toBe(expected);
  });

  test('absolutification idempotency: re-applying the transform is a no-op', async () => {
    const { absolutifyMarkdownLinks } = await import('../src/build/util.mjs');
    const distContent = await readFile(join(DIST, 'p1.md'), 'utf8');
    expect(absolutifyMarkdownLinks(distContent)).toBe(distContent);
  });

  test.each(Array.from({ length: LOCKED_SLUGS.length }, (_, i) => i + 1))(
    'dist/p%s.html carries no frontmatter fence or url line',
    async (n) => {
      const html = await readFile(join(DIST, `p${n}.html`), 'utf8');
      expect(html).not.toContain('---\ntitle:');
      expect(html).not.toMatch(/^url: /m);
    },
  );

  test('every dist/*.md page emits absolute https://anc.dev/ URLs for site-internal links', async () => {
    const { readdir } = await import('node:fs/promises');
    const files = (await readdir(DIST)).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const content = await readFile(join(DIST, file), 'utf8');
      // Markdown link target starting with `/` (and not `//`) is the bug
      // shape: an unresolved site-relative URL in an emitted twin. Image
      // links match too via the optional `!` prefix.
      const matches = content.match(/!?\]\(\s*\/[^)\s/]/g) ?? [];
      expect({ file, relativeMarkdownLinks: matches }).toEqual({ file, relativeMarkdownLinks: [] });
    }
  });
});

describe('regression #5 — /skill.json (skill-distribution canonical surface)', () => {
  test('dist/skill.json exists and parses', async () => {
    const raw = await readFile(join(DIST, 'skill.json'), 'utf8');
    const parsed = JSON.parse(raw);
    expect(parsed).toBeDefined();
  });

  test('dist/skill.json carries every stable field of src/data/skill/skill.json unchanged', async () => {
    const dist = JSON.parse(await readFile(join(DIST, 'skill.json'), 'utf8'));
    const source = JSON.parse(await readFile(join(REPO_ROOT, 'src', 'data', 'skill', 'skill.json'), 'utf8'));
    expect(dist).toMatchObject(source);
  });

  test('dist/skill.json names the package: its version is VERSION and its install lines are anc verbs', async () => {
    const dist = JSON.parse(await readFile(join(DIST, 'skill.json'), 'utf8'));
    const version = (await readFile(join(REPO_ROOT, 'skill', 'agent-native-cli', 'VERSION'), 'utf8')).trim();
    expect(dist.version).toBe(version);
    expect(dist.source.type).toBe('archive');
    expect(dist.source.url).toBe(`https://anc.dev/.well-known/agent-skills/agent-native-cli/${version}.tar.gz`);
    for (const host of Object.keys(dist.destinations)) {
      expect(dist.install[host]).toBe(`anc skill install ${host}`);
    }
    expect(dist.update).toBe('anc skill update <host>');
  });

  test('dist/skill.json has every required key', async () => {
    const raw = await readFile(join(DIST, 'skill.json'), 'utf8');
    const parsed = JSON.parse(raw);
    for (const key of [
      'schema_version',
      'type',
      'name',
      'version',
      'description',
      'principles_url',
      'license',
      'source',
      'install',
      'update',
      'anc_min_version',
      'uninstall',
      'skill_page_html',
      'destinations',
    ]) {
      expect(parsed).toHaveProperty(key);
    }
    expect(Object.keys(parsed.install).length).toBeGreaterThan(0);
  });

  test('dist/skill.json is byte-stable: keys sorted, two-space indent, trailing newline', async () => {
    const raw = await readFile(join(DIST, 'skill.json'), 'utf8');
    expect(raw.endsWith('\n')).toBe(true);
    expect(raw).toContain('  "schema_version"');
    // Top-level keys come out in alphabetical order.
    const topLevelKeys = (raw.match(/^ {2}"([^"]+)":/gm) ?? []).map((l) => l.replace(/^\s*"([^"]+)":.*$/, '$1'));
    const sorted = [...topLevelKeys].sort();
    expect(topLevelKeys).toEqual(sorted);
  });

  test('dist/skill.html and dist/skill.md exist', async () => {
    const html = await readFile(join(DIST, 'skill.html'), 'utf8');
    const md = await readFile(join(DIST, 'skill.md'), 'utf8');
    expect(html).toContain('<h1');
    expect(md).toMatch(/^---\n[\s\S]*?\n---\n\n#\s+/);
  });

  test('every install.<host> command appears byte-for-byte in skill.md', async () => {
    const raw = await readFile(join(DIST, 'skill.json'), 'utf8');
    const parsed = JSON.parse(raw);
    const md = await readFile(join(DIST, 'skill.md'), 'utf8');
    for (const [host, command] of Object.entries(parsed.install) as [string, string][]) {
      expect({ host, match: md.includes(command) }).toEqual({ host, match: true });
    }
  });

  test('every install.<host> command survives Shiki tokenization in skill.html (text content)', async () => {
    // Shiki wraps each token in its own <span>, so the raw HTML never holds
    // the contiguous command. Strip tags and decode &#x2F; (the only entity
    // the rendered command produces) to recover the agent-readable text.
    const raw = await readFile(join(DIST, 'skill.json'), 'utf8');
    const parsed = JSON.parse(raw);
    const html = await readFile(join(DIST, 'skill.html'), 'utf8');
    const text = html.replace(/<[^>]+>/g, '').replace(/&#x2F;/g, '/');
    for (const [host, command] of Object.entries(parsed.install) as [string, string][]) {
      expect({ host, match: text.includes(command) }).toEqual({ host, match: true });
    }
  });

  test('skill.html highlights the canonical command in a code block', async () => {
    const html = await readFile(join(DIST, 'skill.html'), 'utf8');
    // Shiki wraps code blocks in <pre class="shiki ..."> with a <code> child.
    expect(html).toMatch(/<pre[^>]*class="[^"]*shiki/);
    expect(html.replace(/<[^>]+>/g, '')).toContain('anc skill install claude_code');
  });

  test('llms.txt names the install page, the record, and the archive under ## Skill', async () => {
    const llms = await readFile(join(DIST, 'llms.txt'), 'utf8');
    const record = JSON.parse(await readFile(join(DIST, 'skill.json'), 'utf8'));
    const section = llms.slice(llms.indexOf('## Skill'));
    expect(section).toContain(`(https://anc.dev/skill.md)`);
    expect(section).toContain(`(https://anc.dev/skill.json)`);
    expect(section).toContain(`(${record.source.url})`);
    expect(section).toContain('manual verifying install for agents without anc');
  });

  test('sitemap.xml contains /skill', async () => {
    const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('/skill</loc>');
  });

  test('sitemap.xml does NOT contain /skill.json (noindex)', async () => {
    const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
    expect(sitemap).not.toContain('/skill.json</loc>');
  });

  // 404 contract — `/install.json` was the v1 location. After the
  // 2026-04-28-003 split, the asset must NOT exist; Cloudflare's
  // not_found_handling: "404-page" returns 404 from asset absence.
  test('dist/install.json does NOT exist (404 contract via asset absence)', async () => {
    const path = join(DIST, 'install.json');
    await expect(readFile(path, 'utf8')).rejects.toThrow(/ENOENT/);
  });

  test('the anc web docs link lands on a heading the built install page carries', async () => {
    const [path, fragment] = ANC_WEB_DOCS_PATH.split('#');
    const html = await readFile(join(DIST, `${path.slice(1)}.html`), 'utf8');
    expect(html).toContain(`id="${fragment}"`);
  });

  test('llms.txt contains /skill.md and /skill.json links under ## Skill', async () => {
    const llms = await readFile(join(DIST, 'llms.txt'), 'utf8');
    expect(llms).toContain('## Skill');
    expect(llms).toMatch(/\/skill\.md\)/);
    expect(llms).toMatch(/\/skill\.json\)/);
  });

  test('llms-full.txt contains the skill section', async () => {
    const full = await readFile(join(DIST, 'llms-full.txt'), 'utf8');
    expect(full).toContain('# How do I install the agent-native-cli skill?');
    expect(full).toContain('Source: https://anc.dev/skill');
    expect(full).toContain('Canonical-Markdown: https://anc.dev/skill.md');
  });
});

describe('regression #6 — /install (CLI install page) — HTML+MD only, no JSON', () => {
  test('dist/install.html and dist/install.md exist; dist/install.json does NOT', async () => {
    const html = await readFile(join(DIST, 'install.html'), 'utf8');
    const md = await readFile(join(DIST, 'install.md'), 'utf8');
    expect(html).toContain('<h1');
    // The twin opens with its YAML frontmatter block; the H1 follows it.
    expect(md).toMatch(/^#\s+How do I install anc\?/m);
    await expect(readFile(join(DIST, 'install.json'), 'utf8')).rejects.toThrow(/ENOENT/);
  });

  test('install.html includes the brew + cargo install commands', async () => {
    const html = await readFile(join(DIST, 'install.html'), 'utf8');
    // Strip tags + decode &#x2F; to recover Shiki-tokenized command text.
    const text = html.replace(/<[^>]+>/g, '').replace(/&#x2F;/g, '/');
    expect(text).toContain('brew install brettdavies/tap/agentnative');
    expect(text).toContain('cargo install agentnative');
  });

  test('sitemap.xml contains /install (CLI page is human-indexable)', async () => {
    const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('/install</loc>');
  });

  test('primary nav contains the Install link on every page', async () => {
    // Sample one principle page + the leaderboard page.
    for (const page of ['p3.html', 'scorecards.html', 'install.html']) {
      const html = await readFile(join(DIST, page), 'utf8');
      expect({ page, hasInstallNav: /<a href="\/install"[^>]*>Install<\/a>/.test(html) }).toEqual({
        page,
        hasInstallNav: true,
      });
    }
  });

  test('every built header leads with Audit your site and keeps Install in the nav', async () => {
    for (const page of ['index.html', 'p3.html', 'guides.html', 'guides/cli.html', 'install.html', 'scorecards.html']) {
      const html = await readFile(join(DIST, page), 'utf8');
      expect(html, page).toContain(
        '<a class="btn btn--primary site-header__audit" href="/audit?lane=web">Audit your site&nbsp;▸</a>',
      );
      expect(html, page).not.toContain('data-install-cmd');
    }
  });

  test('the homepage links the guides and the CLI guide outside the lane panes', async () => {
    const html = await readFile(join(DIST, 'index.html'), 'utf8');
    const section = html.slice(
      html.indexOf('id="principles"'),
      html.indexOf('</section>', html.indexOf('id="principles"')),
    );
    const more = section.match(/<p class="spec-section__more">[\s\S]*?<\/p>/)?.[0] ?? '';
    expect(more).toContain('href="/guides"');
    expect(more).toContain('href="/guides/cli"');
    expect(html).toContain('<a class="btn btn--primary" href="/audit?lane=web">Audit your site&nbsp;▸</a>');
  });

  test('the CLI guide link in #principles sits outside every lane pane', async () => {
    const html = await readFile(join(DIST, 'index.html'), 'utf8');
    const counts = { shown: 0, inPane: 0 };
    await new HTMLRewriter()
      .on('#principles .spec-section__more a[href="/guides/cli"]', {
        element() {
          counts.shown += 1;
        },
      })
      .on('[data-s] a[href="/guides/cli"]', {
        element() {
          counts.inPane += 1;
        },
      })
      .transform(new Response(html))
      .text();
    expect(counts).toEqual({ shown: 1, inPane: 0 });
  });

  test('no built page title is cut short with an ellipsis', async () => {
    const pages = (await readdir(DIST, { recursive: true })).filter(
      (file) => file.endsWith('.html') && !file.startsWith('score/'),
    );
    const cut: string[] = [];
    for (const file of pages) {
      const title = (await readFile(join(DIST, file), 'utf8')).match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
      if (title.includes('…')) cut.push(`${file}: ${title}`);
    }
    expect(cut).toEqual([]);
  });

  test('P1 and every principle page trail through the CLI guide', async () => {
    const p1 = await readFile(join(DIST, 'p1.html'), 'utf8');
    expect(p1).toContain('<a class="prev" href="/guides/cli">');
    for (const n of [1, 4, 8]) {
      const html = await readFile(join(DIST, `p${n}.html`), 'utf8');
      const crumbs = html.match(/<nav class="crumb"[\s\S]*?<\/nav>/)?.[0] ?? '';
      expect(crumbs, `p${n}`).toContain('<a href="/guides/cli">CLI tools</a>');
    }
  });

  test('homepage bakes dual hero proof cards (CLI + web snapshot); no WEB_HERO placeholder', async () => {
    const html = await readFile(join(DIST, 'index.html'), 'utf8');
    expect(html).not.toContain('{{WEB_HERO_CARD}}');
    expect(html).toContain('class="hero__proof"');
    expect(html).toMatch(/hero__proof[\s\S]*data-s="cli"/);
    expect(html).toMatch(/hero__proof[\s\S]*data-s="web"[\s\S]*audit_website anc\.dev/);
    expect(html).toContain('aria-label="Web scorecard for anc.dev"');
  });

  test('inline brew/cargo copy lives only in content/install.md (no source-tree duplicates)', async () => {
    // Build-time guard for the dedup goal of Unit 2. Render-stage HTML
    // duplicates would re-grow if a future edit re-inlines the commands.
    // Vendored spec content (src/data/spec/) is excluded — it's a verbatim
    // mirror of agentnative-spec, may legitimately mention install commands
    // in CHANGELOG entries, and is not a duplicate this test is guarding
    // against.
    const repoRoot = join(import.meta.dir, '..');
    const { execFileSync } = await import('node:child_process');
    const matches = execFileSync(
      'grep',
      [
        '-rlE',
        '--exclude-dir=spec',
        'brew install brettdavies/tap/agentnative|cargo install agentnative',
        'src/',
        'content/',
      ],
      { cwd: repoRoot, encoding: 'utf8' },
    )
      .trim()
      .split('\n')
      .filter(Boolean);
    expect(matches).toEqual(['content/install.md']);
  });
});

describe('regression #4 — scorecard pages', () => {
  test('the last principle page sends its "The ANC 100" link to the CLI lane', async () => {
    const html = await readFile(join(DIST, `p${LOCKED_SLUGS.length}.html`), 'utf8');
    expect(html).toContain('<a class="next" href="/scorecards?lane=cli">');
  });

  test.each(['index', 'audit', 'scorecards'])(
    'dist/%s.html lists Website before CLI in its lane toggle',
    async (page) => {
      const html = await readFile(join(DIST, `${page}.html`), 'utf8');
      expect(html.indexOf('id="s-web"')).toBeGreaterThan(-1);
      expect(html.indexOf('id="s-web"')).toBeLessThan(html.indexOf('id="s-cli"'));
    },
  );

  test('dist/scorecards.html renders both boards as compact rows behind one segment', async () => {
    const html = await readFile(join(DIST, 'scorecards.html'), 'utf8');
    expect(html).toContain('data-surface-board-seg');
    expect(html).toContain('<div class="board" data-s="cli"');
    expect(html).toContain('<div class="board" data-s="web"');
    expect(html).toContain('class="lrow');
    // The columns live in the twin now; the page trades them for one row shape.
    expect(html).not.toContain('class="leaderboard-table"');
  });

  test('dist/scorecards.html heads each lane with its own heading and lede, under a title naming both', async () => {
    const html = await readFile(join(DIST, 'scorecards.html'), 'utf8');
    const headings = html.match(/<h1[\s\S]*?<\/h1>/g) ?? [];
    expect(headings).toHaveLength(1);
    expect(headings[0]).toMatch(
      /<span data-s="web">Website Agent-Readiness Leaderboard<\/span>\s*<span data-s="cli">ANC 100 — Agent-Native CLI Leaderboard<\/span>/,
    );
    const ledes = [...html.matchAll(/<p class="leaderboard-hero__lede" data-s="(web|cli)">([\s\S]*?)<\/p>/g)];
    expect(ledes.map(([, lane]) => lane)).toEqual(['web', 'cli']);
    expect(ledes[0]?.[2]).toBe(
      'Automated agent-readiness scores for public websites, scored on the web audit checks that apply to each site. See the <a href="/methodology">methodology</a> for how scores work.',
    );
    expect(ledes[1]?.[2]).toContain('real CLI tools');
    expect(html).toContain('<title>Agent-Readiness Leaderboards: Websites and CLI Tools · agentnative</title>');
    expect(html).toContain(
      '<meta name="description" content="Automated agent-readiness scores for public websites and real CLI tools, scored against the agent-native standard.">',
    );
  });

  test('both boards name themselves and every built row carries an accessible name', async () => {
    // An aria-label on a bare div never reaches the accessibility tree, so the
    // container needs a role for its name to count at all. A row without a name
    // of its own announces as its contents: rank digits, tool, sub-label and a
    // bare number.
    for (const page of ['scorecards.html', 'index.html']) {
      const html = await readFile(join(DIST, page), 'utf8');
      const rows = html.match(/class="lrow[^"]*"[^>]*>/g) ?? [];
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row).toContain('aria-label="');
      expect(html).toContain('<span class="rank" aria-hidden="true">');
      expect(html).toContain('data-s="cli" role="group"');
      expect(html).toContain('data-s="web" role="group"');
    }
  });

  test('both scorecards emits carry the web-board placeholder for the Worker to fill', async () => {
    // A missed inject must be impossible to ship: the placeholder has to be in
    // the built HTML and the twin, and the Worker replaces it in both.
    const html = await readFile(join(DIST, 'scorecards.html'), 'utf8');
    const md = await readFile(join(DIST, 'scorecards.md'), 'utf8');
    expect(html).toContain('{{WEB_BOARD_ROWS}}');
    expect(html).toContain('{{WEB_BOARD_VIEW}}');
    expect(md).toContain('## Web leaderboard');
    expect(md).toContain('{{WEB_BOARD_ROWS}}');
  });

  test('dist/scorecards.md exists and is a readable markdown table', async () => {
    const md = await readFile(join(DIST, 'scorecards.md'), 'utf8');
    expect(md).toContain('# ANC 100');
    expect(md).toContain('| # | Tool |');
  });

  test('at least one dist/score/*.html file exists', async () => {
    const { readdir } = await import('node:fs/promises');
    const files = await readdir(join(DIST, 'score'));
    const htmlFiles = files.filter((f) => f.endsWith('.html'));
    expect(htmlFiles.length).toBeGreaterThanOrEqual(1);
  });

  test('each per-tool HTML has a matching .md twin', async () => {
    const { readdir } = await import('node:fs/promises');
    const files = await readdir(join(DIST, 'score'));
    const htmlFiles = files.filter((f) => f.endsWith('.html'));
    for (const html of htmlFiles) {
      const md = html.replace('.html', '.md');
      expect(files).toContain(md);
    }
  });

  test('sitemap.xml contains /scorecards', async () => {
    const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('/scorecards</loc>');
  });

  test('sitemap.xml contains at least one /score/<tool> path', async () => {
    const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
    expect(sitemap).toMatch(/\/score\/[a-z0-9-]+<\/loc>/);
  });

  // A data cell with no header reads as a bare value to a screen reader
  // (axe td-has-header). The header row is hidden from view, not from the
  // accessibility tree.
  test('every audit table on a tool page names its three columns', async () => {
    const html = await readFile(join(DIST, 'score', 'ripgrep.html'), 'utf8');
    const tables =
      html.match(/<table class="audit-table">\s*<thead[\s\S]*?<\/thead>|<table class="audit-table">/g) ?? [];
    expect(tables.length).toBeGreaterThan(1);
    for (const table of tables) {
      expect(table).toMatch(
        /<thead class="visually-hidden">\s*<tr>\s*<th scope="col">Status<\/th>\s*<th scope="col">Check<\/th>\s*<th scope="col">Evidence<\/th>\s*<\/tr>\s*<\/thead>/,
      );
    }
  });

  // An image with no stated size moves the page when it loads (Lighthouse
  // unsized-images); the badge's own root attributes are its size.
  test("a tool page's badge preview states the width and height of the badge it shows", async () => {
    const html = await readFile(join(DIST, 'score', 'ripgrep.html'), 'utf8');
    const svg = await readFile(join(DIST, 'badge', 'ripgrep.svg'), 'utf8');
    const root = /^<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
    const img = /<img src="\/badge\/ripgrep\.svg"[^>]*>/.exec(html)?.[0] ?? '';
    expect(img).toContain(`width="${/\bwidth="([^"]+)"/.exec(root)?.[1]}"`);
    expect(img).toContain(`height="${/\bheight="([^"]+)"/.exec(root)?.[1]}"`);
  });
});

describe('regression #7 — live-scoring build indexes (plan U1)', () => {
  test('dist/registry-index.json has by_slug + by_owner_repo with the expected scale', async () => {
    const raw = await readFile(join(DIST, 'registry-index.json'), 'utf8');
    const idx = JSON.parse(raw);
    expect(idx).toHaveProperty('by_slug');
    expect(idx).toHaveProperty('by_owner_repo');
    expect(Object.keys(idx.by_slug).length).toBeGreaterThanOrEqual(50);
    expect(Object.keys(idx.by_owner_repo).length).toBeGreaterThanOrEqual(50);
    // Sanity-check projection shape on a known entry.
    const ripgrep = idx.by_slug.ripgrep;
    expect(ripgrep).toBeDefined();
    expect(ripgrep.binary).toBe('rg');
    expect(ripgrep.repo).toBe('BurntSushi/ripgrep');
    expect(idx.by_owner_repo['BurntSushi/ripgrep']).toEqual(ripgrep);
  });

  test('dist/discovery-hints-index.json has by_owner_repo with at least the seed entries', async () => {
    const raw = await readFile(join(DIST, 'discovery-hints-index.json'), 'utf8');
    const idx = JSON.parse(raw);
    expect(idx).toHaveProperty('by_owner_repo');
    expect(Object.keys(idx.by_owner_repo).length).toBeGreaterThanOrEqual(3);
    // Seed hints from gate F1 false-negatives (docs/research/2026-05-04-discovery-chain-hit-rate.md).
    expect(idx.by_owner_repo['Aider-AI/aider']).toBeDefined();
    expect(idx.by_owner_repo['Aider-AI/aider'].pm).toBe('pip');
    expect(idx.by_owner_repo['Aider-AI/aider'].binary).toBe('aider');
  });

  test('hint owner_repo keys never collide with registry by_owner_repo keys (registry-wins drift guard)', async () => {
    const reg = JSON.parse(await readFile(join(DIST, 'registry-index.json'), 'utf8'));
    const hints = JSON.parse(await readFile(join(DIST, 'discovery-hints-index.json'), 'utf8'));
    const overlap = Object.keys(hints.by_owner_repo).filter((k) => k in reg.by_owner_repo);
    expect(overlap).toEqual([]);
  });
});

describe('regression #8 — /api/score response triad + spec-version exports + name coverage', () => {
  test('shapeScoreSuccess emits the four-field response triad', async () => {
    // Cheap smoke for the contract enforced by response-shape.ts. The
    // full handler-dispatch variant lives in tests/score-contract.test.ts;
    // this one fails fast in the regression suite without spinning up the
    // pipeline stubs.
    const { shapeScoreSuccess } = await import('../src/worker/score/response-shape');
    const res = shapeScoreSuccess({ kind: 'registry_hit' }, '0.3.0', 'live');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toHaveProperty('scorecard');
    expect(typeof body.spec_version).toBe('string');
    expect(typeof body.site_spec_version).toBe('string');
    expect(typeof body.anc_version).toBe('string');
    expect(typeof body.auditor_url).toBe('string');
  });

  test('shapeScoreSuccess refuses to emit a partial response when anc_version is missing', async () => {
    // Mirror image of the triad contract: a missing anc_version forces
    // a 500 incomplete_response_contract, not a quiet omission.
    const { shapeScoreSuccess } = await import('../src/worker/score/response-shape');
    const res = shapeScoreSuccess({ kind: 'registry_hit' }, null, 'live');
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('incomplete_response_contract');
  });

  test('every registry.yaml tools[].name appears in by_slug', async () => {
    // Cheap overlap smoke; the full join (anc_version, scorecard_url,
    // version, score_pct) lives in tests/score-contract.test.ts.
    const yaml = await import('js-yaml');
    const raw = await readFile(join(REPO_ROOT, 'registry.yaml'), 'utf8');
    const doc = yaml.load(raw) as { tools: Array<{ name: string }> };
    const idx = JSON.parse(await readFile(join(DIST, 'registry-index.json'), 'utf8'));
    const missing = doc.tools.map((t) => t.name).filter((name) => !(name in idx.by_slug));
    expect(missing).toEqual([]);
  });

  // bird is retired in favor of xr. A registry row with no scorecard passes the
  // build, and the MCP catalog and /api/score list every row.
  test('registry.yaml has no bird entry', async () => {
    const yaml = await import('js-yaml');
    const raw = await readFile(join(REPO_ROOT, 'registry.yaml'), 'utf8');
    const doc = yaml.load(raw) as { tools: Array<{ name: string }> };
    expect(doc.tools.map((t) => t.name)).not.toContain('bird');
  });

  test('src/worker/spec-version.gen.ts exports SPEC_VERSION + SITE_SPEC_VERSION + AUDITOR_URL as non-empty strings', async () => {
    // Existence guard on the build-emitted constants the response-shape
    // depends on. tests/spec-version-gen.test.ts already covers freshness
    // against the source VERSION files; this assertion only catches the
    // export-shape regression (renamed or removed symbol).
    const mod = await import('../src/worker/spec-version.gen');
    expect(typeof mod.SPEC_VERSION).toBe('string');
    expect(mod.SPEC_VERSION.length).toBeGreaterThan(0);
    expect(typeof mod.SITE_SPEC_VERSION).toBe('string');
    expect(mod.SITE_SPEC_VERSION.length).toBeGreaterThan(0);
    expect(typeof mod.AUDITOR_URL).toBe('string');
    expect(mod.AUDITOR_URL.length).toBeGreaterThan(0);
  });
});

describe('regression #9 — Shiki code blocks keep their keyboard tab stop', () => {
  // Fenced code blocks scroll horizontally (pre { overflow-x: auto }), so
  // WCAG 2.1.1 requires a tab stop or keyboard users cannot scroll them.
  // Shiki emits tabindex="0" on every <pre> it renders by default; nothing
  // in this repo writes the attribute for these blocks, so a highlighter
  // upgrade could silently drop the keyboard path. This pins it in built
  // output.
  test('every Shiki <pre> in dist HTML carries tabindex="0"', async () => {
    const { readdir } = await import('node:fs/promises');
    const entries = await readdir(DIST, { recursive: true });
    const htmlFiles = entries.filter((f) => f.endsWith('.html'));
    const offenders: { file: string; tag: string }[] = [];
    let shikiPreCount = 0;
    for (const file of htmlFiles) {
      const html = await readFile(join(DIST, file), 'utf8');
      const tags = html.match(/<pre\b[^>]*\bclass="[^"]*\bshiki\b[^"]*"[^>]*>/g) ?? [];
      for (const tag of tags) {
        shikiPreCount += 1;
        if (!tag.includes('tabindex="0"')) offenders.push({ file, tag });
      }
    }
    // A restructure that drops every highlighted block from dist would
    // otherwise pass vacuously.
    expect(shikiPreCount).toBeGreaterThanOrEqual(10);
    expect(offenders).toEqual([]);
  });
});

// An oracle independent of content-dates.mjs: git's own answer for one path,
// as a UTC day. A path with uncommitted changes dates to today. A merge lists
// no files in the build's walk, and on a PR's merge ref `git log -1` would
// otherwise return the merge itself.
function lastCommitDay(repoPath: string): string {
  const git = (args: string[]) =>
    execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }).trim();
  if (git(['status', '--porcelain', '--', repoPath]) !== '') return new Date().toISOString().slice(0, 10);
  return git(['log', '-1', '--no-merges', '--format=%cd', '--date=format-local:%Y-%m-%d', '--', repoPath]);
}

// The UTC day of the first commit that touched a path, which is the day its
// page first existed at its URL. A path git has no commit for dates to today.
function firstCommitDay(repoPath: string): string {
  const out = execFileSync(
    'git',
    [
      'log',
      '--no-merges',
      '--no-renames',
      '--diff-filter=A',
      '--format=%cd',
      '--date=format-local:%Y-%m-%d',
      '--',
      repoPath,
    ],
    { cwd: REPO_ROOT, encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } },
  ).trim();
  return out === '' ? new Date().toISOString().slice(0, 10) : (out.split('\n').at(-1) as string);
}

const newest = (...days: string[]) => [...days].sort().at(-1) as string;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The UTC day a per-tool envelope's audit run started. */
async function auditDayOf(scorePathname: string): Promise<string> {
  const envelope: unknown = JSON.parse(await readFile(join(DIST, `${scorePathname.slice(1)}.json`), 'utf8'));
  const scorecard = isRecord(envelope) ? envelope.scorecard : undefined;
  const run = isRecord(scorecard) ? scorecard.run : undefined;
  const startedAt = isRecord(run) ? run.started_at : undefined;
  if (typeof startedAt !== 'string') throw new Error(`${scorePathname}.json carries no scorecard.run.started_at`);
  return new Date(startedAt).toISOString().slice(0, 10);
}

function techArticleField(html: string, field: 'dateModified' | 'datePublished'): unknown {
  const script = html.match(/<script type="?application\/ld\+json"?>([\s\S]*?)<\/script>/);
  const jsonLd: unknown = JSON.parse(script?.[1] ?? '{}');
  const graph: unknown[] = isRecord(jsonLd) && Array.isArray(jsonLd['@graph']) ? jsonLd['@graph'] : [];
  const article = graph.find((node) => isRecord(node) && node['@type'] === 'TechArticle');
  return isRecord(article) ? article[field] : undefined;
}

const techArticleDate = (html: string) => techArticleField(html, 'dateModified');

function frontmatterKeys(md: string): string[] {
  return [...md.slice(0, md.indexOf('\n---\n')).matchAll(/^([A-Za-z_]+):/gm)].map(([, key]) => key);
}

function frontmatterDate(md: string): string | null {
  if (!md.startsWith('---\n')) return null;
  return md.slice(0, md.indexOf('\n---\n')).match(/^dateModified: '([^']+)'$/m)?.[1] ?? null;
}

describe('regression #10 — one content date per page', () => {
  test.each(LOCKED_SLUGS.map((slug, i) => [i + 1, slug] as const))(
    "sitemap lastmod for /p%s is the newer of its source file's last commit day and its head's day",
    async (n, slug) => {
      const entry = (await sitemapEntries()).find((e) => e.path === `/p${n}`);
      const source = lastCommitDay(join('content', 'principles', `${slug}.md`));
      expect(entry?.lastmod).toBe(newest(source, await headDayOf(`/p${n}`)));
    },
  );

  test('every dated page states its sitemap lastmod in JSON-LD, article:modified_time, and its twin', async () => {
    const dated = (await sitemapEntries()).flatMap(({ path, lastmod }) =>
      lastmod === null ? [] : [{ path, lastmod }],
    );
    const twinsWithFrontmatter: string[] = [];
    for (const { path, lastmod } of dated) {
      const stem = path === '/' ? 'index' : path.slice(1);
      const html = await readFile(join(DIST, `${stem}.html`), 'utf8');
      const ogDate = html.match(/<meta property="?article:modified_time"? content="?([^"\s>]+)/)?.[1];
      expect({ path, jsonLd: techArticleDate(html), og: ogDate }).toEqual({ path, jsonLd: lastmod, og: lastmod });
      const twin = await readFile(join(DIST, `${stem}.md`), 'utf8');
      const twinDate = frontmatterDate(twin);
      if (twinDate !== null) {
        expect({ path, twin: twinDate, opensWith: frontmatterKeys(twin).slice(0, 4) }).toEqual({
          path,
          twin: lastmod,
          opensWith: ['title', 'description', 'url', 'dateModified'],
        });
        twinsWithFrontmatter.push(path);
      }
    }
    // Every dated page's twin opens with the standard block.
    expect(twinsWithFrontmatter.sort()).toEqual(dated.map((d) => d.path).sort());
  });

  // The build has a publication day only for a page rendered from one authored
  // source: the day that source first appeared at its path. Every other page
  // states none rather than a guess.
  test('a principle or sub-page article states the day its source first appeared, never after its modified day', async () => {
    const pages: Array<[string, string]> = [
      ...LOCKED_SLUGS.map((slug, i): [string, string] => [`p${i + 1}`, join('content', 'principles', `${slug}.md`)]),
      ...['about', 'methodology', 'audit', 'install', 'contribute'].map((name): [string, string] => [
        name,
        join('content', `${name}.md`),
      ]),
    ];
    for (const [stem, source] of pages) {
      const html = await readFile(join(DIST, `${stem}.html`), 'utf8');
      const published = techArticleField(html, 'datePublished');
      expect({ stem, published }).toEqual({ stem, published: firstCommitDay(source) });
      expect((published as string) <= (techArticleField(html, 'dateModified') as string)).toBe(true);
    }
  });

  test('a page rendered from stored records or shared data states no publication day', async () => {
    for (const stem of ['index', 'scorecards', 'coverage', 'fix/ard']) {
      const html = await readFile(join(DIST, `${stem}.html`), 'utf8');
      expect({ stem, published: techArticleField(html, 'datePublished') }).toEqual({ stem, published: undefined });
    }
  });

  test("each tool page takes the newer of its envelope's audit day and its head's day", async () => {
    const rows = (await sitemapEntries()).filter((e) => /^\/score\/[a-z0-9-]+$/.test(e.path) && e.lastmod !== null);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const lastmod = newest(await auditDayOf(row.path), await headDayOf(row.path));
      expect({ path: row.path, lastmod: row.lastmod }).toEqual({ path: row.path, lastmod });
    }
  });

  test('each page takes the newest day among the inputs its input map names', async () => {
    const entries = await sitemapEntries();
    const boardRows = entries.filter((e) => /^\/score\/[a-z0-9-]+$/.test(e.path) && e.lastmod !== null);
    const board = [
      ...(await Promise.all(boardRows.map((row) => auditDayOf(row.path)))),
      lastCommitDay('registry.yaml'),
    ];
    const principleFiles = LOCKED_SLUGS.map((slug) => `content/principles/${slug}.md`);
    const GUIDE_FILES = (await readdir(join(CONTENT, 'guides')))
      .filter((name) => name !== 'index.md')
      .map((name) => `content/guides/${name}`);
    const { SUB_PAGES } = await import('../src/build/07-subpages.mjs');
    const PASS_RATE_FILES = [
      'src/data/web-audit/pass-rates.json',
      'src/build/17-pass-rates.mjs',
      'src/shared/pass-rate.ts',
    ];
    const inputMap: Array<{ path: string; files: string[]; board?: boolean }> = [
      {
        path: '/',
        files: [
          'content/_intro.md',
          'content/_use.md',
          ...principleFiles,
          'src/data/web-audit/hero-anc.dev.json',
          'src/build/06-homepage.mjs',
          'src/build/audit-form.mjs',
        ],
        board: true,
      },
      {
        path: '/audit',
        files: ['content/audit.md', 'content/_audit-web.md', 'src/build/07-subpages.mjs', 'src/build/audit-form.mjs'],
      },
      ...SUB_PAGES.filter((page) => !['audit', 'agent-traffic', 'pass-rates'].includes(page.name)).map((page) => ({
        path: `/${page.name}`,
        files: [`content/${page.name}.md`],
      })),
      { path: '/agent-traffic', files: ['content/agent-traffic.md', 'src/build/07-subpages.mjs'] },
      {
        path: '/pass-rates',
        files: [
          'content/pass-rates.md',
          ...PASS_RATE_FILES,
          'src/data/guides.yaml',
          'src/data/web-audit/remediation.yaml',
        ],
      },
      ...principleFiles.map((file, i) => ({ path: `/p${i + 1}`, files: [file] })),
      {
        path: '/scorecards',
        files: ['src/build/08-scorecards-emit.mjs', 'src/build/scorecards-render.mjs'],
        board: true,
      },
      {
        path: '/coverage',
        files: ['src/data/coverage-matrix.json', 'src/build/coverage.mjs', 'src/build/08-scorecards-emit.mjs'],
      },
      {
        path: '/skill',
        files: [
          'src/data/skill/skill.json',
          'skill/agent-native-cli/VERSION',
          'src/build/skill.mjs',
          'src/build/skill-page.mjs',
        ],
      },
      ...['openapi', 'mcp-server-card'].map((id) => ({
        path: `/fix/${id}`,
        files: [
          'src/data/web-audit/registry.yaml',
          'src/data/web-audit/remediation.yaml',
          'src/data/guides.yaml',
          'src/build/15-web-audit-skills.mjs',
          ...PASS_RATE_FILES,
        ],
      })),
      {
        path: '/guides/llms-txt',
        files: [
          'src/data/guides.yaml',
          'content/guides/llms-txt.md',
          'src/data/web-audit/remediation.yaml',
          'src/build/16-guides.mjs',
          ...PASS_RATE_FILES,
        ],
      },
      { path: '/guides/cli', files: ['src/data/guides.yaml', 'content/guides/cli.md', 'src/build/16-guides.mjs'] },
      {
        path: '/guides',
        files: ['src/data/guides.yaml', 'content/guides/index.md', ...GUIDE_FILES, 'src/build/16-guides.mjs'],
      },
    ];
    for (const { path, files, board: ranksBoard } of inputMap) {
      const days = [...files.map(lastCommitDay), ...(ranksBoard ? board : []), await headDayOf(path)];
      expect({ path, lastmod: entries.find((e) => e.path === path)?.lastmod }).toEqual({
        path,
        lastmod: newest(...days),
      });
    }
  });

  test('only the seeded web results, which render from stored records, are listed without a lastmod', async () => {
    const yaml = await import('js-yaml');
    const seed = yaml.load(await readFile(join(REPO_ROOT, 'src', 'data', 'web-audit', 'seed.yaml'), 'utf8')) as {
      entries: Array<{ domain: string }>;
    };
    const undated = (await sitemapEntries()).filter((e) => e.lastmod === null).map((e) => e.path);
    expect(undated.sort()).toEqual(seed.entries.map((e) => `/score/${e.domain}`).sort());
    for (const path of undated) expect(existsSync(join(DIST, `${path.slice(1)}.html`))).toBe(false);
  });
});

describe('regression #11 — web-audit projections', () => {
  test.each([
    ['web-audit-registry.json', 'registry.json'],
    ['web-remediation.json', 'remediation.json'],
  ])('dist/_internal/%s is the contract build/%s after the JSON minify step', async (distName, contractName) => {
    const shipped = await readFile(join(DIST, '_internal', distName), 'utf8');
    const vendored = await readFile(join(CONTRACT_BUILD_DIR, contractName), 'utf8');
    expect(shipped === minifyJson(vendored)).toBe(true);
  });

  test("the fingerprint the Worker serves is the contract's FINGERPRINT", async () => {
    const shipped = await readFile(join(DIST, '_internal', 'web-audit-contract-fingerprint.txt'), 'utf8');
    expect(shipped).toBe(await readFile(CONTRACT_FINGERPRINT_PATH, 'utf8'));
  });
});
