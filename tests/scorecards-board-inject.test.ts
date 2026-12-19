// Merged-leaderboard inject: the Worker fills the built page's
// {{WEB_BOARD_ROWS}} region from the R2 `leaderboard` aggregate at request
// time, in the HTML pane and in the markdown twin. The CLI board ships baked
// into the asset and must never be touched by the inject.

import { describe, expect, test } from 'bun:test';
import { aggregateKeyFor, keyFor, type WebAggregateEntry } from '../src/worker/audit-web/cache';
import { registryFingerprintPrefix, type WebAuditRegistry } from '../src/worker/audit-web/registry';
import worker, { type Env } from '../src/worker/index';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';

// The build dates the page; the day here is that build date.
const BUILD_DAY = '2026-10-01';

const SCORECARDS_SHELL = `<!doctype html>
<html><head><title>ANC 100</title><meta property="article:modified_time" content="${BUILD_DAY}"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"TechArticle","headline":"ANC 100","dateModified":"${BUILD_DAY}"}]}</script></head>
<body>
  <div class="scope">
    <div class="seg" role="radiogroup" aria-label="Leaderboard surface" data-surface-board-seg>
      <input type="radio" name="board-surface" id="s-web" checked="checked"><label for="s-web">Website</label>
      <input type="radio" name="board-surface" id="s-cli"><label for="s-cli">CLI</label>
    </div>
    <div class="board" data-s="cli" aria-label="CLI tool agent-readiness scores">
      <a class="lrow good" href="/score/ripgrep"><span class="rank">01</span>ripgrep</a>
    </div>
    <div class="board" data-s="web" aria-label="Website agent-readiness scores">
{{WEB_BOARD_ROWS}}
    </div>
    <div class="board-view" data-s="web">
      <p class="board-rubric">Scored against the emerging agent-web standards.</p>
{{WEB_BOARD_VIEW}}
    </div>
  </div>
</body></html>`;

const SCORECARDS_MD = `---
title: ANC 100
description: Leaderboard.
url: https://anc.dev/scorecards
dateModified: '${BUILD_DAY}'
---

# ANC 100

| # | Tool | Tier | Lang | Score | Principles |
|---|------|------|------|-------|------------|
| 1 | [ripgrep](/score/ripgrep) | workhorse | Rust | 92% | 7/7 |

## Web leaderboard

{{WEB_BOARD_ROWS}}
`;

function boardEntry(domain: string, globalScore: number, scoredAt?: string): WebAggregateEntry {
  return {
    domain,
    url: `https://${domain}/`,
    name: domain,
    description: `about ${domain}`,
    score_pct: globalScore + 5,
    score: { relative: globalScore + 5, global: globalScore },
    ...(scoredAt === undefined ? {} : { scored_at: scoredAt }),
  };
}

type BoardEnvOpts = {
  /** The registry the assets binding serves; absent, the registry cannot be read. */
  registry?: object;
  /** The per-domain audits list() enumerates, curated rows' records included. */
  listed?: Array<{ key: string; customMetadata: Record<string, string> }>;
};

// A fresh env per test: loadWebSeed caches by env identity, so a shared one
// would carry seed state between cases.
function makeEnv(aggregate: WebAggregateEntry[] | null, opts: BoardEnvOpts = {}): Env {
  const store = new Map<string, string>();
  if (aggregate) {
    store.set(
      aggregateKeyFor('leaderboard', SPEC_VERSION),
      JSON.stringify({ spec_version: SPEC_VERSION, generated_at: new Date().toISOString(), entries: aggregate }),
    );
  }
  return {
    ASSETS: {
      async fetch(request: Request | string): Promise<Response> {
        const path = new URL(typeof request === 'string' ? request : request.url).pathname;
        if (path === '/scorecards.md') {
          return new Response(SCORECARDS_MD, {
            status: 200,
            headers: { 'content-type': 'text/markdown; charset=utf-8' },
          });
        }
        if (path === '/_internal/web-seed.json') return new Response('[]', { status: 200 });
        if (path === '/_internal/web-audit-registry.json' && opts.registry) {
          return new Response(JSON.stringify(opts.registry), { status: 200 });
        }
        return new Response(SCORECARDS_SHELL, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      },
    } as unknown as Fetcher,
    SCORE_CACHE: {
      async get(key: string) {
        const raw = store.get(key);
        if (raw === undefined) return null;
        return {
          async json() {
            return JSON.parse(raw);
          },
        };
      },
      async put() {},
      async delete() {},
      // Every view enumerates the stored audits. An empty page keeps that path
      // exercised, where a missing list() is swallowed by its own catch and
      // logs on every request instead.
      async list() {
        return { objects: opts.listed ?? [], truncated: false };
      },
    } as unknown as R2Bucket,
  } as unknown as Env;
}

function ctx(): ExecutionContext {
  return { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
}

async function fetchBoard(env: Env, url = 'https://anc.dev/scorecards', headers?: HeadersInit): Promise<string> {
  const resp = await worker.fetch(new Request(url, { headers }), env, ctx());
  expect(resp.status).toBe(200);
  return resp.text();
}

describe('merged leaderboard: the website pane', () => {
  test('injects board rows into the marked region, ranked by relative score', async () => {
    const html = await fetchBoard(makeEnv([boardEntry('next.dev', 60), boardEntry('top.dev', 80)]));
    expect(html).not.toContain('{{WEB_BOARD_ROWS}}');
    expect(html).toContain('href="/score/top.dev"');
    expect(html).toContain('href="/score/next.dev"');
    expect(html.indexOf('top.dev')).toBeLessThan(html.indexOf('next.dev'));
  });

  test('a row states both scores: the meter is relative, the sub-label is global', async () => {
    // boardEntry('top.dev', 80) is global 80, relative 85. The headline is the
    // relative score, so it takes the meter; global rides the sub-label, which
    // is how one row carries both without a second column.
    const html = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]));
    const webPane = html.slice(html.indexOf('data-s="web"'));
    expect(webPane).toContain('class="lrow');
    expect(webPane).toContain('<span class="name-sub">80% global</span>');
    expect(webPane).toContain('<span class="meter__num">85</span>');
  });

  test('an absent aggregate renders the scoring-in-progress state, still HTTP 200', async () => {
    const html = await fetchBoard(makeEnv(null));
    expect(html).not.toContain('{{WEB_BOARD_ROWS}}');
    expect(html).toContain('Scoring in progress');
  });

  test('the CLI board is untouched by the inject', async () => {
    const html = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]));
    const cliPane = html.slice(html.indexOf('data-s="cli"'), html.indexOf('data-s="web"'));
    expect(cliPane).toContain('href="/score/ripgrep"');
    expect(cliPane).not.toContain('top.dev');
  });

  test('the view switch renders against the leaderboard base, not the website board', async () => {
    const html = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]));
    expect(html).not.toContain('{{WEB_BOARD_VIEW}}');
    expect(html).toContain('aria-label="Board view"');
    // The switch renders only inside the website pane, so it has to keep the
    // reader there: without the lane the Worker serves the CLI pane and the
    // curated website list they asked for is the one thing hidden.
    expect(html).toContain('href="/scorecards?lane=web&amp;view=curated"');
    // A forked copy of the control would quietly send this board's readers to
    // the other board.
    expect(html).not.toContain('href="/web?view=curated"');
  });

  test('?lane=cli opens on the CLI pane, which is how the CLI board links back', async () => {
    const html = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]), 'https://anc.dev/scorecards?lane=cli');
    expect(html).toContain('id="s-cli" checked');
    expect(html).not.toContain('id="s-web" checked');
    // The whole tag, not just the absence of the old attribute: dropping the
    // bare word out of `checked="checked"` leaves `id="s-web"="checked"`,
    // which satisfies the negative assertion above while shipping broken
    // markup.
    expect(html).toContain('<input type="radio" name="board-surface" id="s-web">');
    expect(html).not.toContain('="checked"');
  });

  test('no lane, or the website lane, leaves the website pane checked once', async () => {
    for (const url of ['https://anc.dev/scorecards', 'https://anc.dev/scorecards?lane=web']) {
      const html = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]), url);
      expect(html).toContain('<input type="radio" name="board-surface" id="s-web" checked="checked">');
      expect(html).toContain('<input type="radio" name="board-surface" id="s-cli">');
    }
  });

  test('an injected row names itself for assistive tech', async () => {
    const html = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]));
    const webPane = html.slice(html.indexOf('data-s="web"'));
    expect(webPane).toContain('aria-label="top.dev, relative score 85 percent, global score 80 percent, rank 1"');
    expect(webPane).toContain('<span class="rank" aria-hidden="true">01</span>');
  });

  test('a site title holding a replacement pattern is injected literally', async () => {
    // `$&` and its siblings are honored on the right-hand side of a string
    // replacement, and a name here is an audited site's own title, so a string
    // replacement would splice the placeholder back into the row.
    const entry = boardEntry('top.dev', 80);
    entry.name = 'Acme $& Co';
    const html = await fetchBoard(makeEnv([entry]));
    expect(html).toContain('(Acme $&amp; Co)');
    expect(html).not.toContain('{{WEB_BOARD_ROWS}}');
  });

  test('a site title holding the other placeholder cannot splice the view nav', async () => {
    // Substituting the rows first leaves a name that spells the second
    // placeholder for the pass behind it to fill, so the nav lands inside a row.
    const entry = boardEntry('top.dev', 80);
    entry.name = '{{WEB_BOARD_VIEW}}';
    const html = await fetchBoard(makeEnv([entry]));
    expect((html.match(/aria-label="Board view"/g) ?? []).length).toBe(1);
    expect(html).toContain('({{WEB_BOARD_VIEW}})');
  });

  test('the injected rows need no client JS', async () => {
    const html = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]));
    const webPane = html.slice(html.indexOf('data-s="web"'), html.indexOf('</body>'));
    expect(webPane).not.toContain('<script');
  });
});

describe('merged leaderboard: the markdown twin', () => {
  test('fills the web section with the full table and keeps the CLI table', async () => {
    const md = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]), 'https://anc.dev/scorecards.md');
    expect(md).not.toContain('{{WEB_BOARD_ROWS}}');
    // The twin keeps every column the compact HTML row trades away.
    expect(md).toContain('| # | Tool | Tier | Lang | Score | Principles |');
    expect(md).toContain('| # | Site | Global | Relative | Source |');
    expect(md).toContain('| 1 | [top.dev](https://anc.dev/score/top.dev) | 80% | 85% | curated |');
  });

  test('Accept: text/markdown reaches the same filled twin', async () => {
    const md = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]), 'https://anc.dev/scorecards', {
      accept: 'text/markdown',
    });
    expect(md).not.toContain('{{WEB_BOARD_ROWS}}');
    expect(md).toContain('| # | Site | Global | Relative | Source |');
  });

  test('the twin carries no view-switch markup', async () => {
    const md = await fetchBoard(makeEnv([boardEntry('top.dev', 80)]), 'https://anc.dev/scorecards.md');
    expect(md).not.toContain('{{WEB_BOARD_VIEW}}');
    expect(md).not.toContain('tier-filters');
  });

  test('a forged link in a site title cannot escape its markdown cell', async () => {
    // The title comes from the audited site, and the twin is the representation
    // an agent reads: an unescaped `]` closes the link text and the rest of the
    // title becomes a link target of the site's own choosing.
    const entry = boardEntry('top.dev', 80);
    entry.name = 'Acme](https://evil.test) [x';
    const md = await fetchBoard(makeEnv([entry]), 'https://anc.dev/scorecards.md');
    // An escaped cell still holds those characters in sequence, so the bare
    // substring proves nothing. What matters is that the `]` carries a
    // backslash and so no longer closes the link text.
    expect(md).not.toMatch(/[^\\]\]\(https:\/\/evil\.test\)/);
    expect(md).toContain('Acme\\](https://evil.test) \\[x');
  });

  test('an absent aggregate leaves the twin a sentence, not a bare heading', async () => {
    const md = await fetchBoard(makeEnv(null), 'https://anc.dev/scorecards.md');
    expect(md).not.toContain('{{WEB_BOARD_ROWS}}');
    expect(md).toContain('Scoring in progress');
  });
});

// The asset binding answers `/scorecards/` for a markdown client with the twin,
// so the placeholder lives in an asset the request path does not name.
describe('merged leaderboard: the slash form', () => {
  const markdownClients: Array<[string, HeadersInit]> = [
    ['Accept: text/markdown', { accept: 'text/markdown' }],
    ["curl's User-Agent", { 'user-agent': 'curl/8.7.1' }],
  ];

  async function twinAt(path: string, headers: HeadersInit): Promise<Response> {
    return worker.fetch(
      new Request(`https://anc.dev${path}`, { headers }),
      makeEnv([boardEntry('top.dev', 80)]),
      ctx(),
    );
  }

  test.each(markdownClients)('%s is served the filled twin', async (_client, headers) => {
    const resp = await twinAt('/scorecards/', headers);
    const md = await resp.text();
    expect({
      status: resp.status,
      type: resp.headers.get('content-type'),
      placeholder: md.includes('{{WEB_BOARD_ROWS}}'),
      row: md.includes('| 1 | [top.dev](https://anc.dev/score/top.dev) | 80% | 85% | curated |'),
    }).toEqual({ status: 200, type: 'text/markdown; charset=utf-8', placeholder: false, row: true });
  });

  test.each(markdownClients)('%s gets the cache class and tag the bare path gets', async (_client, headers) => {
    const cachingOf = async (path: string) => {
      const resp = await twinAt(path, headers);
      return {
        cacheControl: resp.headers.get('cache-control'),
        cdn: resp.headers.get('cloudflare-cdn-cache-control'),
        tag: resp.headers.get('cache-tag'),
        vary: resp.headers.get('vary'),
      };
    };
    const bare = await cachingOf('/scorecards');
    expect(bare.tag).toBe('home');
    expect(await cachingOf('/scorecards/')).toEqual(bare);
  });

  test('an HTML client is redirected to the bare path, which is the one the board fills', async () => {
    const env = makeEnv([boardEntry('top.dev', 80)]);
    env.ASSETS = {
      async fetch(request: Request): Promise<Response> {
        const path = new URL(request.url).pathname;
        if (path === '/scorecards/') return new Response(null, { status: 307, headers: { location: '/scorecards' } });
        return new Response(SCORECARDS_SHELL, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
      },
    } as unknown as Fetcher;
    const slash = await worker.fetch(
      new Request('https://anc.dev/scorecards/', { headers: { accept: 'text/html,application/xhtml+xml' } }),
      env,
      ctx(),
    );
    expect({ status: slash.status, location: slash.headers.get('location') }).toEqual({
      status: 301,
      location: '/scorecards',
    });
    const bare = await worker.fetch(
      new Request('https://anc.dev/scorecards', { headers: { accept: 'text/html,application/xhtml+xml' } }),
      env,
      ctx(),
    );
    expect(await bare.text()).not.toContain('{{WEB_BOARD_ROWS}}');
  });
});

describe('merged leaderboard: rows scored under another registry', () => {
  const REGISTRY = { version: 1, category_order: [], categories: {}, checks: [] };
  const OTHER_PREFIX = '3f2a9c1b7e40';

  async function flaggedEnv(registryReadable = true): Promise<Env> {
    const current = await registryFingerprintPrefix(REGISTRY as unknown as WebAuditRegistry);
    const keyOf = (domain: string) => keyFor(`https://${domain}/`, SPEC_VERSION);
    return makeEnv([boardEntry('older.dev', 80), boardEntry('current.dev', 70), boardEntry('unread.dev', 60)], {
      registry: registryReadable ? REGISTRY : undefined,
      listed: [
        { key: await keyOf('older.dev'), customMetadata: { registry_fingerprint: OTHER_PREFIX } },
        { key: await keyOf('current.dev'), customMetadata: { registry_fingerprint: current } },
        {
          key: `audits/web/${'a'.repeat(64)}/${SPEC_VERSION}.json`,
          customMetadata: {
            domain: 'user.dev',
            name: 'user.dev',
            scored_at: new Date().toISOString(),
            score_pct: '50',
            relative: '50',
            global: '40',
            public_listing: 'true',
            registry_fingerprint: 'unknown',
          },
        },
      ],
    });
  }

  test('the HTML row of an outdated audit carries the mark and says so to assistive tech; a current or unread row does not', async () => {
    const html = await fetchBoard(await flaggedEnv());
    const webPane = html.slice(html.indexOf('data-s="web"'));
    expect(webPane).toContain('<span class="name-sub">80% global · older rules</span>');
    expect(webPane).toContain(
      'aria-label="older.dev, relative score 85 percent, global score 80 percent, rank 1, scored under older check rules"',
    );
    expect(webPane).toContain('<span class="name-sub">70% global</span>');
    expect(webPane).toContain('<span class="name-sub">60% global</span>');
    expect(webPane).toContain('<span class="name-sub">40% global · older rules</span>');
    expect((webPane.match(/older rules/g) ?? []).length).toBe(2);
  });

  test('an unreadable current registry flags no row, stamped or not', async () => {
    expect(await fetchBoard(await flaggedEnv(false))).not.toContain('older rules');
  });

  test('the twin marks the same rows', async () => {
    const md = await fetchBoard(await flaggedEnv(), 'https://anc.dev/scorecards.md');
    expect(md).toContain('| 1 | [older.dev](https://anc.dev/score/older.dev) · older rules | 80% | 85% | curated |');
    expect(md).toContain('| 2 | [current.dev](https://anc.dev/score/current.dev) | 70% | 75% | curated |');
    expect(md).toContain('| 3 | [unread.dev](https://anc.dev/score/unread.dev) | 60% | 65% | curated |');
    expect(md).toContain('| 4 | [user.dev](https://anc.dev/score/user.dev) · older rules | 40% | 50% | on-demand |');
  });
});

describe('merged leaderboard: the rewritten response', () => {
  test('drops the asset validators, which no longer describe the body', async () => {
    const env = makeEnv(null);
    env.ASSETS = {
      async fetch(): Promise<Response> {
        return new Response(SCORECARDS_SHELL, {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            etag: '"asset-etag"',
            'last-modified': 'Wed, 01 Jan 2020 00:00:00 GMT',
          },
        });
      },
    } as unknown as Fetcher;
    const resp = await worker.fetch(new Request('https://anc.dev/scorecards'), env, ctx());
    expect(resp.status).toBe(200);
    expect(resp.headers.get('etag')).toBeNull();
    expect(resp.headers.get('last-modified')).toBeNull();
  });

  test('a missing cache bucket degrades to the empty state rather than erroring', async () => {
    const env = makeEnv(null);
    (env as { SCORE_CACHE?: unknown }).SCORE_CACHE = undefined;
    expect(await fetchBoard(env)).toContain('Scoring in progress');
  });
});

describe('merged leaderboard: the page date', () => {
  /** The day the page states in its JSON-LD, its article:modified_time, and its twin. */
  async function statedDates(env: Env) {
    const html = await fetchBoard(env);
    const md = await fetchBoard(env, 'https://anc.dev/scorecards.md');
    return {
      jsonLd: html.match(/"dateModified":"([^"]+)"/)?.[1],
      meta: html.match(/article:modified_time" content="([^"]+)"/)?.[1],
      twin: md.match(/^dateModified: '([^']+)'$/m)?.[1],
    };
  }

  test('takes the newest board row when it is newer than the build date', async () => {
    const env = makeEnv([
      boardEntry('old.dev', 60, '2026-09-01T00:00:00.000Z'),
      boardEntry('new.dev', 70, '2026-11-05T23:30:00.000Z'),
      boardEntry('legacy.dev', 80),
    ]);
    expect(await statedDates(env)).toEqual({ jsonLd: '2026-11-05', meta: '2026-11-05', twin: '2026-11-05' });
  });

  test('keeps the build date when every row is older or undated', async () => {
    const env = makeEnv([boardEntry('old.dev', 60, '2026-09-01T00:00:00.000Z'), boardEntry('legacy.dev', 80)]);
    expect(await statedDates(env)).toEqual({ jsonLd: BUILD_DAY, meta: BUILD_DAY, twin: BUILD_DAY });
  });
});
