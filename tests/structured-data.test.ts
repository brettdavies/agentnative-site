// The JSON-LD graph every page carries in <head>. It is the site's only
// machine-readable statement of what it is to a crawler, and nothing else in
// the suite reads it, so a node that silently stops being emitted would reach
// production unnoticed.
//
// Two properties the graph must keep beyond its field list: every node hangs
// off one Organization by `@id` rather than repeating it, and the whole graph
// names the canonical host even on a staging build, because a search engine
// cannot reach an Access-gated preview.

import { describe, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emitShell } from '../src/build/shell.mjs';
import { ANC_VERSION } from '../src/build/util.mjs';
import { CLI_LANE_PATH } from '../src/shared/audit-routes';
import { MCP_SERVER_VERSION, mcpServerMetadata } from '../src/shared/mcp-discovery';
import { scorecardReviewJsonLd } from '../src/shared/scorecard-review';
import { BRAND } from '../src/shared/search-head';
import { CANONICAL_SITE_URL } from '../src/shared/site-url';

type Node = Record<string, unknown> & { '@type': string; '@id'?: string };

function graphOf(html: string): Node[] {
  const match = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html);
  if (!match) throw new Error('no JSON-LD block in the emitted shell');
  const parsed = JSON.parse(match[1]) as { '@context': string; '@graph': Node[] };
  expect(parsed['@context']).toBe('https://schema.org');
  return parsed['@graph'];
}

function shell(overrides: Partial<Parameters<typeof emitShell>[0]> = {}): string {
  return emitShell({
    title: 'About',
    description: 'About anc.dev',
    canonicalPath: '/about',
    breadcrumb: 'About',
    bodyHtml: '<article>body</article>',
    themeInitJs: '',
    baseUrl: undefined,
    ...overrides,
  });
}

const nodeOf = (graph: Node[], type: string): Node | undefined => graph.find((n) => n['@type'] === type);

describe('JSON-LD graph', () => {
  test('carries a WebSite node the articles belong to', () => {
    const graph = graphOf(shell());
    const site = nodeOf(graph, 'WebSite');
    expect(site).toBeDefined();
    expect(site).toMatchObject({
      '@id': `${CANONICAL_SITE_URL}/#website`,
      url: CANONICAL_SITE_URL,
      inLanguage: 'en',
      publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
    });
    // No SearchAction: the site publishes no search endpoint, and claiming one
    // advertises a capability a crawler would follow to nothing.
    expect(JSON.stringify(site)).not.toContain('SearchAction');
  });

  test('the article is part of the site and the organization publishes both', () => {
    const graph = graphOf(shell());
    const article = nodeOf(graph, 'TechArticle');
    expect(article?.isPartOf).toEqual({ '@id': `${CANONICAL_SITE_URL}/#website` });
    expect(article?.publisher).toEqual({ '@id': `${CANONICAL_SITE_URL}/#organization` });
  });

  test('the organization states what it is', () => {
    const org = nodeOf(graphOf(shell()), 'Organization');
    expect(String(org?.description ?? '').length).toBeGreaterThan(40);
  });

  test('the organization and the site carry the brand as their name, with the host as an alternate', () => {
    const graph = graphOf(shell());
    expect(nodeOf(graph, 'Organization')?.name).toBe(BRAND);
    const site = nodeOf(graph, 'WebSite');
    expect(site?.name).toBe(BRAND);
    expect(site?.alternateName).toEqual([new URL(CANONICAL_SITE_URL).hostname, 'agent-readiness for sites and CLIs']);
  });

  test('og:site_name is the brand while the header and footer keep naming the host', () => {
    const html = shell();
    expect(html).toContain(`<meta property="og:site_name" content="${BRAND}" />`);
    expect(html).toContain('<span class="site-brand__name">anc.dev</span>');
    expect(html).toContain('<span>anc.dev · v');
  });

  test('the organization states a contact point', () => {
    const org = nodeOf(graphOf(shell()), 'Organization');
    expect(org?.contactPoint).toMatchObject({ '@type': 'ContactPoint', contactType: 'technical support' });
  });

  test('the contact point names the support address and the support page', () => {
    const org = nodeOf(graphOf(shell()), 'Organization');
    expect(org?.contactPoint).toMatchObject({ email: 'support@anc.dev', url: `${CANONICAL_SITE_URL}/support` });
  });

  test('a subpage carries a breadcrumb trail from the home page to itself', () => {
    const crumbs = nodeOf(graphOf(shell({ canonicalPath: '/about', breadcrumb: 'About' })), 'BreadcrumbList');
    expect(crumbs?.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: CANONICAL_SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'About', item: `${CANONICAL_SITE_URL}/about` },
    ]);
  });

  // `/fix` and `/score` are namespaces, not pages: `/score/` bare is a 404. A
  // crumb linking to one would send a reader, and a crawler, to a miss.
  test('a namespace segment is dropped rather than linked', () => {
    const crumbs = nodeOf(
      graphOf(shell({ canonicalPath: '/fix/openapi', breadcrumb: 'OpenAPI description' })),
      'BreadcrumbList',
    );
    expect(crumbs?.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: CANONICAL_SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'OpenAPI description', item: `${CANONICAL_SITE_URL}/fix/openapi` },
    ]);
  });

  // A slug has no casing a rule could recover, so the page names itself and
  // the emitter passes that through rather than guessing from the URL.
  test('the emitter-supplied breadcrumb names the page instead of its slug', () => {
    const label = (path: string, breadcrumb: string) => {
      const crumbs = nodeOf(graphOf(shell({ canonicalPath: path, breadcrumb })), 'BreadcrumbList');
      return (crumbs?.itemListElement as { name: string }[] | undefined)?.at(-1)?.name;
    };
    expect(label('/fix/llms-txt-scoped', 'llms.txt scoped')).toBe('llms.txt scoped');
    expect(label('/fix/oauth-discovery', 'OAuth discovery')).toBe('OAuth discovery');
  });

  // A tool name or a host is an identifier, not prose: `ripgrep` is the binary,
  // and title-casing it would name a tool that does not exist.
  test('a result target keeps its exact text', () => {
    for (const [path, name] of [
      ['/score/ripgrep', 'ripgrep'],
      ['/score/anc.dev', 'anc.dev'],
      ['/score/o/r@feature', 'o/r@feature'],
    ] as const) {
      const crumbs = nodeOf(graphOf(shell({ canonicalPath: path, breadcrumb: name })), 'BreadcrumbList');
      // `/score/` has a real parent page, so the target hangs off the board
      // rather than off the home page.
      expect({ path, trail: (crumbs?.itemListElement as { name: string }[] | undefined)?.map((i) => i.name) }).toEqual({
        path,
        trail: ['Home', 'Leaderboard', name],
      });
    }
  });

  // No label map survives anywhere: a page that wants a readable crumb says so,
  // and one that says nothing gets its segment verbatim rather than a guess.
  // Falling back to the URL segment is the silent failure this whole surface is
  // built to prevent: the slug renders, both renderings still agree, and every
  // test that compares them passes. So a page that has a trail and no label is
  // refused at build rather than shipped stating `p3` where its name belongs.
  test('a page with a trail and no breadcrumb is refused', () => {
    for (const path of ['/p3', '/mcp-skill', '/about', '/score/ripgrep']) {
      expect(() => shell({ canonicalPath: path, breadcrumb: undefined })).toThrow(/has a breadcrumb trail/);
    }
    // The home page draws no trail, so it needs no label and is emitted.
    expect(() => shell({ canonicalPath: '/', breadcrumb: undefined })).not.toThrow();
  });

  test('the home page carries no breadcrumb, because a trail of one names nothing', () => {
    expect(nodeOf(graphOf(shell({ canonicalPath: '/', isIndex: true })), 'BreadcrumbList')).toBeUndefined();
  });

  // The Worker renders result and progress pages from a shell template whose
  // canonical path is a placeholder it substitutes per request. `TechArticle.url`
  // carries that placeholder on purpose and comes back substituted. A trail
  // cannot: its intermediate segments would have to be split at build time from
  // a path that does not exist yet, so the template emits no trail at all.
  // The template has no path at build time, so it carries a placeholder in
  // each position and the Worker fills both from the request.
  test('the Worker shell template defers its breadcrumb to request time', () => {
    const html = shell({ canonicalPath: '{{CANONICAL_PATH}}' });
    expect(html).toContain('{{BREADCRUMB_NAV}}');
    const graph = graphOf(html);
    expect(nodeOf(graph, 'BreadcrumbList')).toBeUndefined();
    // The node's stand-in rides in the graph as a bare string, so the Worker
    // can swap the quoted token for the real node at request time.
    expect(graph as unknown as string[]).toContain('{{BREADCRUMB_JSONLD}}');
    const article = nodeOf(graph, 'TechArticle');
    expect(article?.url).toBe('https://anc.dev{{CANONICAL_PATH}}');
  });

  // A result page's rating depends on its record, so the template carries a
  // stand-in for it right after the breadcrumb's, and no Review of its own.
  test('the Worker shell template defers its review to request time, after the breadcrumb', () => {
    const graph = graphOf(shell({ canonicalPath: '{{CANONICAL_PATH}}' })) as unknown as Array<Node | string>;
    expect(graph.filter((n) => typeof n !== 'string' && n['@type'] === 'Review')).toEqual([]);
    expect(graph.indexOf('{{REVIEW_JSONLD}}')).toBe(graph.indexOf('{{BREADCRUMB_JSONLD}}') + 1);
  });

  test('a page given a review node carries exactly that Review, published by the organization; a page given none carries none', () => {
    const review = scorecardReviewJsonLd({
      indexable: true,
      headline: 82,
      own: false,
      item: { lane: 'cli', name: 'ripgrep', url: 'https://github.com/BurntSushi/ripgrep' },
      auditDay: '2026-12-01',
    });
    const graph = graphOf(shell({ canonicalPath: '/score/ripgrep', breadcrumb: 'ripgrep', review }));
    const reviews = graph.filter((n) => n['@type'] === 'Review');
    expect(reviews).toEqual([review as Node]);
    expect(reviews[0].publisher).toEqual({ '@id': `${CANONICAL_SITE_URL}/#organization` });
    expect(graphOf(shell()).filter((n) => n['@type'] === 'Review')).toEqual([]);
  });

  test('the MCP server node comes before the CLI node', () => {
    const ids = graphOf(shell()).map((n) => n['@id']);
    expect(ids.indexOf(`${CANONICAL_SITE_URL}/#mcp-server`)).toBeGreaterThan(-1);
    expect(ids.indexOf(`${CANONICAL_SITE_URL}/#mcp-server`)).toBeLessThan(
      ids.indexOf(`${CANONICAL_SITE_URL}/#anc-cli`),
    );
  });

  test('both applications state the version a reader would install', () => {
    const graph = graphOf(shell());
    const cli = graph.find((n) => n['@id'] === `${CANONICAL_SITE_URL}/#anc-cli`);
    const mcp = graph.find((n) => n['@id'] === `${CANONICAL_SITE_URL}/#mcp-server`);
    expect(cli?.softwareVersion).toBe(ANC_VERSION);
    expect(mcp?.softwareVersion).toBe(MCP_SERVER_VERSION);
  });

  test('the MCP server node names itself the way the handshake does', () => {
    const mcp = graphOf(shell()).find((n) => n['@id'] === `${CANONICAL_SITE_URL}/#mcp-server`);
    const { title, description } = mcpServerMetadata(CANONICAL_SITE_URL);
    expect({ name: mcp?.name, description: mcp?.description }).toEqual({ name: title, description });
  });

  // Google wants two of offers, aggregateRating, applicationCategory and
  // operatingSystem on a SoftwareApplication. A rating counts only from real
  // user ratings, and nobody has rated this server, so none is stated.
  test('the MCP server application states a category and an operating system, and no rating', () => {
    const graph = graphOf(shell());
    const mcp = graph.find((n) => n['@id'] === `${CANONICAL_SITE_URL}/#mcp-server`);
    expect(typeof mcp?.applicationCategory).toBe('string');
    expect(typeof mcp?.operatingSystem).toBe('string');
    expect(JSON.stringify(graph)).not.toMatch(/"(aggregateRating|review|reviewRating)"/);
  });

  // The endpoint is open to any client at no charge, which is the only price
  // an Offer may state for it.
  test('both applications state a free offer', () => {
    const graph = graphOf(shell());
    for (const id of ['anc-cli', 'mcp-server']) {
      const app = graph.find((n) => n['@id'] === `${CANONICAL_SITE_URL}/#${id}`);
      expect({ id, offers: app?.offers }).toEqual({ id, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' } });
    }
  });

  test('the article states datePublished only when the page has one', () => {
    expect(nodeOf(graphOf(shell()), 'TechArticle')).not.toHaveProperty('datePublished');
    const article = nodeOf(graphOf(shell({ datePublished: '2026-01-05', dateModified: '2026-02-06' })), 'TechArticle');
    expect(article).toMatchObject({ datePublished: '2026-01-05', dateModified: '2026-02-06' });
  });

  test('a datePublished that is not a day, or falls after dateModified, is refused', () => {
    expect(() => shell({ datePublished: '2026-1-5', dateModified: '2026-02-06' })).toThrow(/datePublished/);
    expect(() => shell({ datePublished: '2026-03-01', dateModified: '2026-02-06' })).toThrow(/after dateModified/);
    expect(() => shell({ datePublished: '2026-03-01' })).toThrow(/needs a dateModified/);
  });

  test('every node hangs off one organization rather than repeating it', () => {
    const graph = graphOf(shell());
    const orgs = graph.filter((n) => n['@type'] === 'Organization');
    expect(orgs).toHaveLength(1);
    for (const node of graph) {
      if (node['@type'] === 'Organization' || node['@type'] === 'BreadcrumbList') continue;
      expect({ type: node['@type'], publisher: node.publisher }).toEqual({
        type: node['@type'],
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
      });
    }
  });

  // Crawler-facing identity ignores PUBLIC_BASE_URL on purpose: a search engine
  // cannot reach the Access-gated staging host, so the staging build still
  // names production throughout. `canonicalBaseUrl` is the half of the pair
  // that ignores the env var; `resolveBaseUrl` is the half that reads it, and
  // no shell caller passes a base at all.
  test('a staging build still names the canonical host across the whole graph', () => {
    const prior = process.env.PUBLIC_BASE_URL;
    process.env.PUBLIC_BASE_URL = 'https://agentnative-site-staging.brettdavies.workers.dev';
    try {
      const graph = graphOf(shell());
      expect(JSON.stringify(graph)).not.toContain('workers.dev');
      expect(JSON.stringify(graph)).toContain(CANONICAL_SITE_URL);
    } finally {
      if (prior === undefined) delete process.env.PUBLIC_BASE_URL;
      else process.env.PUBLIC_BASE_URL = prior;
    }
  });
});

// The suite above drives the emitter directly. This drives the build's own
// output, because the emitter being right does not prove every page reached it:
// a caller can pass a wrong path, and one did.
describe('the emitted graph on every page', () => {
  const DIST = join(fileURLToPath(import.meta.url), '..', '..', 'dist');

  async function htmlFiles(dir: string): Promise<string[]> {
    const out: string[] = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) out.push(...(await htmlFiles(path)));
      else if (entry.name.endsWith('.html')) out.push(path);
    }
    return out.sort();
  }

  const pathOf = (file: string) => {
    const rel = `/${relative(DIST, file).replace(/\\/g, '/')}`;
    return rel === '/index.html' ? '/' : rel.replace(/\.html$/, '');
  };

  test('every page states a well-formed graph naming itself', async () => {
    const files = (await htmlFiles(DIST)).filter((f) => !f.includes('_internal'));
    // A glob that matched nothing would pass every assertion below.
    expect(files.length).toBeGreaterThan(100);

    const problems: string[] = [];
    for (const file of files) {
      const page = pathOf(file);
      const graph = graphOf(await readFile(file, 'utf8'));
      const count = (type: string) => graph.filter((n) => n['@type'] === type).length;
      for (const [type, want] of [
        ['Organization', 1],
        ['WebSite', 1],
        ['TechArticle', 1],
        ['SoftwareApplication', 2],
        ['SoftwareSourceCode', 1],
      ] as const) {
        if (count(type) !== want) problems.push(`${page}: ${type} x${count(type)}, want ${want}`);
      }

      // Every @id a node references resolves inside the same graph.
      const ids = new Set(graph.map((n) => n['@id']).filter(Boolean));
      for (const match of JSON.stringify(graph).matchAll(/\{"@id":"([^"]+)"\}/g)) {
        if (!ids.has(match[1])) problems.push(`${page}: dangling @id ${match[1]}`);
      }

      for (const node of graph) {
        if (node['@type'] === 'Organization' || node['@type'] === 'BreadcrumbList') continue;
        if ((node.publisher as { '@id'?: string })?.['@id'] !== `${CANONICAL_SITE_URL}/#organization`) {
          problems.push(`${page}: ${node['@type']} does not name the organization as publisher`);
        }
      }

      const article = graph.find((n) => n['@type'] === 'TechArticle');
      // The CLI lane's path serves the homepage's content, so its article names the homepage.
      const wantUrl = CANONICAL_SITE_URL + (page === CLI_LANE_PATH ? '/' : page);
      if (article?.url !== wantUrl) problems.push(`${page}: article url ${String(article?.url)}, want ${wantUrl}`);
      if ((article?.isPartOf as { '@id'?: string })?.['@id'] !== `${CANONICAL_SITE_URL}/#website`) {
        problems.push(`${page}: article is not part of the website`);
      }

      const serialized = JSON.stringify(graph);
      // Crawler-facing identity names production even on a staging build, and
      // a built page has no placeholder left to substitute.
      if (serialized.includes('workers.dev')) problems.push(`${page}: names a workers.dev host`);
      if (/\{\{[A-Z_]+\}\}/.test(serialized)) problems.push(`${page}: carries an unsubstituted placeholder`);
    }
    expect(problems).toEqual([]);
  });

  // anc's own tools, which the site never rates.
  const OWN_PAGES = ['/score/anc', '/score/xr'];
  const utcDay = (iso: string) => new Date(iso).toISOString().slice(0, 10);

  test('a curated scorecard at 70 or more carries one Review of the score it prints; anc entries and every other page carry none', async () => {
    const files = (await htmlFiles(DIST)).filter((f) => !f.includes('_internal'));
    const scorePages = files.filter((f) => pathOf(f).startsWith('/score/'));
    // An empty dist/score/ would pass every assertion below.
    expect(scorePages.length).toBeGreaterThan(50);
    for (const own of OWN_PAGES) expect(scorePages.map(pathOf)).toContain(own);

    const problems: string[] = [];
    let marked = 0;
    for (const file of files) {
      const page = pathOf(file);
      const html = await readFile(file, 'utf8');
      const graph = graphOf(html);
      const reviews = graph.filter((n) => n['@type'] === 'Review');
      if (!page.startsWith('/score/')) {
        if (reviews.length > 0) problems.push(`${page}: carries a Review outside /score/`);
        continue;
      }
      const { scorecard } = JSON.parse(await readFile(file.replace(/\.html$/, '.json'), 'utf8')) as {
        scorecard: { badge: { score_pct: number }; run: { started_at: string } };
      };
      const own = OWN_PAGES.includes(page);
      if (own && scorecard.badge.score_pct < 70) problems.push(`${page}: own page below 70 proves nothing`);
      const want = scorecard.badge.score_pct >= 70 && !own ? 1 : 0;
      if (reviews.length !== want) {
        problems.push(`${page}: ${reviews.length} Review at ${scorecard.badge.score_pct}, want ${want}`);
        continue;
      }
      if (want === 0) continue;
      marked += 1;
      const review = reviews[0];
      const printed = Number(/class="bigscore__n">(\d+)</.exec(html)?.[1]);
      const rating = review.reviewRating as { ratingValue?: unknown; bestRating?: unknown; worstRating?: unknown };
      if (rating.ratingValue !== printed)
        problems.push(`${page}: rates ${String(rating.ratingValue)}, prints ${printed}`);
      if (rating.bestRating !== 100 || rating.worstRating !== 0) problems.push(`${page}: rating is not out of 100`);
      const item = review.itemReviewed as { '@type'?: string; name?: string };
      if (item['@type'] !== 'SoftwareApplication') problems.push(`${page}: reviews a ${String(item['@type'])}`);
      if (item.name !== page.slice('/score/'.length)) problems.push(`${page}: reviews ${String(item.name)}`);
      const auditDay = utcDay(scorecard.run.started_at);
      if (review.datePublished !== auditDay) {
        problems.push(`${page}: datePublished ${String(review.datePublished)}, audit day ${auditDay}`);
      }
      const article = graph.find((n) => n['@type'] === 'TechArticle');
      if (String(review.datePublished) > String(article?.dateModified)) {
        problems.push(`${page}: datePublished is after the article's dateModified`);
      }
    }
    expect(problems).toEqual([]);
    expect(marked).toBeGreaterThan(20);
  });
});
