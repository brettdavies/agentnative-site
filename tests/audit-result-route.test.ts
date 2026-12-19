// GET /score/<target>, /md, and /json: one route serves curated, live CLI,
// branch-scoped, and website results in three representations from one
// envelope. These tests drive the route against stubbed bindings and pin
// the dispatch order, the canonicalization, the lane-aware 404, the
// representation headers, and the spine every page shares.

import { beforeEach, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { normalizeWebAuditRegistry } from '../src/build/13-web-audit-registry.mjs';
import { AI_PROVIDERS, emitShellTemplate } from '../src/build/shell.mjs';
import { scoreJsonPath, scoreMarkdownPath, scorePath, TARGET_MAX_LENGTH } from '../src/shared/audit-routes';
import type { RenderService } from '../src/shared/og-render';
import { SCORE_OG_TEMPLATE, scoreOgClipPath, scoreOgPath } from '../src/shared/score-og';
import { DESCRIPTION_MAX, DESCRIPTION_MIN } from '../src/shared/search-head';
import { WEBMCP_SCRIPT } from '../src/shared/webmcp-script';
import { _resetResultCaches, badgeAliasRedirect, handleResultRoute, type ResultEnv } from '../src/worker/audit/result';
import { sha256Hex, keyFor as webKeyFor } from '../src/worker/audit-web/cache';
import { webEnvelope } from '../src/worker/audit-web/core';
import { registryFingerprintPrefix, type WebAuditRegistry } from '../src/worker/audit-web/registry';
import { handleScoreOg } from '../src/worker/og/route';
import { keyFor as cliKeyFor } from '../src/worker/score/cache';
import { _resetRegistryIndexCache } from '../src/worker/score/registry-lookup';
import { _resetShellTemplateCache } from '../src/worker/shell-template';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import { askAiFooter, laneFooter, scorecardFooter } from './helpers/ask-ai';
import { parseHtml, scriptSources } from './helpers/html-elements';
import { captureLogs } from './helpers/log-capture';
import { fakeRender } from './helpers/og-site-fakes';

const REPO_ROOT = new URL('..', import.meta.url).pathname;
const ORIGIN = 'https://anc.dev';

let registryJsonPromise: Promise<string> | null = null;
async function webRegistryJson(): Promise<string> {
  if (!registryJsonPromise) {
    registryJsonPromise = (async () => {
      const raw = await readFile(join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml'), 'utf8');
      return JSON.stringify(normalizeWebAuditRegistry(yaml.load(raw) as object));
    })();
  }
  return registryJsonPromise;
}

const SHELL_TEMPLATE = `<!doctype html><html><head><title>{{TITLE}}</title><meta name="description" content="{{DESCRIPTION}}" /><link rel="canonical" href="https://anc.dev{{CANONICAL_PATH}}" />
    {{ALTERNATES}}
    <meta property="og:image" content="{{OG_IMAGE}}" />
    <meta property="og:image:alt" content="{{OG_IMAGE_ALT}}" />
    {{OG_VIDEO}}
    <meta name="twitter:image" content="{{OG_IMAGE}}" />
    <meta name="twitter:card" content="summary_large_image" />
</head><body><main>{{BODY}}</main><footer><a href="{{MARKDOWN_TWIN_PATH}}">This page as markdown</a></footer></body></html>`;

const REGISTRY_INDEX = {
  by_slug: {
    ripgrep: {
      name: 'ripgrep',
      binary: 'rg',
      install: 'brew install ripgrep',
      repo: 'BurntSushi/ripgrep',
      version: '15.1.0',
      anc_version: ANC_VERSION,
      scorecard_url: '/score/ripgrep',
      score_pct: 92,
    },
    bare: { name: 'bare', binary: 'bare', install: 'brew install bare' },
  },
  by_owner_repo: {},
};

const CURATED_SCORECARD = {
  spec_version: SPEC_VERSION,
  tool: { name: 'ripgrep', binary: 'rg', version: '15.1.0' },
  badge: { score_pct: 92, eligible: true, embed_markdown: '![badge](/badge/ripgrep.svg)' },
  run: { started_at: '2026-10-28T15:52:55.243773537Z' },
  results: [],
};
const CURATED_HTML = `<!doctype html><html><head><title>ripgrep</title>
    <meta property="og:type" content="article" />
    <meta property="og:image" content="https://anc.dev/og/score/ripgrep/s92-v${SPEC_VERSION}-t15.1.0-r${SCORE_OG_TEMPLATE}.png" />
    <link rel="alternate" type="text/markdown" href="/score/ripgrep/md" title="This page as markdown" />
    <link rel="alternate" type="application/json" href="/score/ripgrep/json" title="This result as JSON" />
</head><body><article class="scorecard-page">curated ripgrep page</article></body></html>`;
const CURATED_MD = '# ripgrep\n\ncurated twin\n';
const CURATED_JSON = JSON.stringify({
  kind: 'cli',
  tier: 'registry',
  target: 'ripgrep',
  scorecard_url: 'https://anc.dev/score/ripgrep',
  markdown_url: 'https://anc.dev/score/ripgrep/md',
  json_url: 'https://anc.dev/score/ripgrep/json',
  freshness: { cached: true, scored_at: null, refresh_after: null },
  spec_version: SPEC_VERSION,
  scorecard: CURATED_SCORECARD,
  score_pct: 92,
  anc_version: ANC_VERSION,
  tool_version: '15.1.0',
});

const CLI_RECORD = {
  spec_version: SPEC_VERSION,
  anc_version: ANC_VERSION,
  tool_version: '0.5.0',
  scored_at: '2026-09-10T20:00:00.000Z',
  scorecard: {
    spec_version: SPEC_VERSION,
    tool: { name: 'ouch', binary: 'ouch', version: '0.5.0' },
    badge: { score_pct: 71, eligible: true, embed_markdown: '![badge](/badge/ouch.svg)' },
    results: [
      { id: 'P1.1', group: 'P1', status: 'pass', label: 'Has --help', evidence: 'ok' },
      { id: 'P2.1', group: 'P2', status: 'fail', label: 'JSON output', evidence: 'no --json flag' },
    ],
  },
};
const BRANCH_RECORD = {
  ...CLI_RECORD,
  source_sha: 'abcdef1234567890abcdef1234567890abcdef12',
  scorecard: { ...CLI_RECORD.scorecard, tool: { name: 'r', binary: 'r', version: '0.0.0' } },
};
const WEB_RECORD = {
  spec_version: SPEC_VERSION,
  target_url: 'https://anc.dev/',
  scored_at: '2026-09-10T20:00:00.000Z',
  scorecard: {
    target_url: 'https://anc.dev/',
    score_pct: 64,
    score: { relative: 82, global: 64 },
    results: [
      { id: 'llms-txt', status: 'pass', label: 'llms.txt', result: 'served', evidence: '200' },
      { id: 'openapi', status: 'absent', label: 'OpenAPI', result: 'missing', evidence: '404' },
    ],
  },
};

type Overrides = Partial<{
  cache: Record<string, unknown>;
  kvSeed: Record<string, string>;
  assets: Record<string, string>;
  failRegistry: boolean;
  failCacheGet: boolean;
  /** Cache keys whose read throws; every other key reads normally. */
  failCacheKeys: string[];
  aggregate: unknown;
  sitekey: string;
  seed: unknown[];
  now: number;
  /** Stored clips, by result target and card key. */
  clips: Array<[string, string]>;
  failHead: boolean;
  render: RenderService;
  ogVideo: string;
}>;

type TestEnv = ResultEnv & { _r2Gets: string[]; _assetGets: string[]; _aggregateReads: number };

async function makeEnv(overrides: Overrides = {}): Promise<TestEnv> {
  const cacheStore = new Map<string, string>();
  for (const [k, v] of Object.entries(overrides.cache ?? {})) cacheStore.set(k, JSON.stringify(v));
  const kvStore = new Map(Object.entries(overrides.kvSeed ?? {}));
  const r2Gets: string[] = [];
  const assetGets: string[] = [];
  const clipObjects = new Set(
    await Promise.all(
      (overrides.clips ?? []).map(async ([target, key]) => `og/clip/${await sha256Hex(target)}/${key}.mp4`),
    ),
  );
  const registryJson = await webRegistryJson();
  const aggregateKey = `audits/web/leaderboard/${SPEC_VERSION}.json`;
  const env = {
    _r2Gets: r2Gets,
    _assetGets: assetGets,
    _aggregateReads: 0,
    ASSETS: {
      async fetch(req: Request | string): Promise<Response> {
        const path = new URL(typeof req === 'string' ? req : req.url).pathname;
        const manual = typeof req !== 'string' && req.redirect === 'manual';
        assetGets.push(path);
        const assets: Record<string, string> = {
          '/_internal/score-live-shell.html': SHELL_TEMPLATE,
          '/_internal/web-audit-registry.json': registryJson,
          '/_internal/web-seed.json': JSON.stringify(
            overrides.seed ?? [
              { domain: 'seeded.dev', url: 'https://seeded.dev/', name: 'Seeded', description: 'seeded' },
            ],
          ),
          '/_internal/web-remediation.json': '{}',
          '/discovery-hints-index.json': JSON.stringify({ by_owner_repo: {} }),
          '/score/ripgrep.html': CURATED_HTML,
          '/score/ripgrep.md': CURATED_MD,
          '/score/ripgrep.json': CURATED_JSON,
          ...(overrides.assets ?? {}),
        };
        if (path === '/registry-index.json') {
          if (overrides.failRegistry) return new Response('down', { status: 500 });
          return new Response(JSON.stringify(REGISTRY_INDEX), { status: 200 });
        }
        // Mirrors `html_handling: auto-trailing-slash`: `/x` serves `x.html`
        // and `/x.html` answers a 307 to `/x`, which fetch follows.
        if (path.endsWith('.html') && assets[path] !== undefined) {
          const location = path.slice(0, -'.html'.length);
          if (manual) return new Response(null, { status: 307, headers: { location } });
          return env.ASSETS.fetch(`https://assets.internal${location}`);
        }
        const body = assets[path] ?? assets[`${path}.html`];
        if (body === undefined) return new Response('<html>not found page</html>', { status: 404 });
        return new Response(body, { status: 200 });
      },
    } as Fetcher,
    SCORE_CACHE: {
      async get(key: string) {
        r2Gets.push(key);
        if (overrides.failCacheKeys?.includes(key)) {
          throw new Error('get: We encountered an internal error. Please try again. (10001)');
        }
        if (overrides.failCacheGet && key !== aggregateKey) {
          throw new Error('get: We encountered an internal error. Please try again. (10001)');
        }
        if (key === aggregateKey) {
          env._aggregateReads += 1;
          if (overrides.aggregate === undefined) return null;
          const raw = JSON.stringify(overrides.aggregate);
          return { json: async () => JSON.parse(raw), text: async () => raw };
        }
        const raw = cacheStore.get(key);
        if (raw === undefined) return null;
        return { json: async () => JSON.parse(raw), text: async () => raw };
      },
      async head(key: string) {
        if (overrides.failHead) throw new Error('head: We encountered an internal error. (10001)');
        return clipObjects.has(key) ? { key, size: 12, uploaded: new Date() } : null;
      },
      async put() {},
      async delete() {},
      async list() {
        return { objects: [], truncated: false };
      },
    } as unknown as R2Bucket,
    RENDER: overrides.render,
    OG_VIDEO_ENABLED: overrides.ogVideo,
    SCORE_KV: {
      async get(key: string) {
        return kvStore.get(key) ?? null;
      },
      async put(key: string, value: string) {
        kvStore.set(key, value);
      },
      async delete(key: string) {
        kvStore.delete(key);
      },
    } as unknown as KVNamespace,
    TURNSTILE_SITEKEY: overrides.sitekey ?? '1x00000000000000000000AA',
  } as TestEnv;
  return env;
}

async function seededEnv(overrides: Overrides = {}): Promise<TestEnv> {
  return makeEnv({
    cache: {
      [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD,
      [cliKeyFor('o/r@feature', SPEC_VERSION)]: BRANCH_RECORD,
      [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: WEB_RECORD,
    },
    ...overrides,
  });
}

function get(path: string, headers: Record<string, string> = {}, method = 'GET'): Request {
  return new Request(`${ORIGIN}${path}`, { method, headers });
}

async function route(path: string, env: TestEnv, headers: Record<string, string> = {}, method = 'GET') {
  return handleResultRoute(get(path, headers, method), env, { now: () => Date.parse('2026-09-10T20:00:30.000Z') });
}

async function routeAt(path: string, env: TestEnv, nowIso: string) {
  return handleResultRoute(get(path), env, { now: () => Date.parse(nowIso) });
}

function headLinks(html: string): string[] {
  return [...html.matchAll(/<link rel="alternate" type="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
}

beforeEach(() => {
  _resetRegistryIndexCache();
  _resetShellTemplateCache();
  _resetResultCaches();
});

describe('curated slugs (registry first)', () => {
  test('/score/ripgrep, /md, and /json serve from the asset; /score/rg/json 301s to /score/ripgrep/json', async () => {
    const env = await seededEnv();
    const html = await route('/score/ripgrep', env);
    expect(html.status).toBe(200);
    expect(html.headers.get('content-type')).toContain('text/html');
    expect(await html.text()).toContain('curated ripgrep page');
    const md = await route('/score/ripgrep/md', env);
    expect(md.status).toBe(200);
    expect(md.headers.get('content-type')).toContain('text/markdown');
    expect(md.headers.get('vary')).toBeNull();
    expect(await md.text()).toContain('curated twin');
    const json = await route('/score/ripgrep/json', env);
    expect(json.status).toBe(200);
    expect(json.headers.get('content-type')).toContain('application/json');
    const body = (await json.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ kind: 'cli', tier: 'registry', target: 'ripgrep', score_pct: 92 });
    expect(body.scorecard_url).toBe(`${ORIGIN}${scorePath('ripgrep')}`);
    expect(body.json_url).toBe(`${ORIGIN}${scoreJsonPath('ripgrep')}`);
    expect(body.freshness).toEqual({ cached: true, scored_at: '2026-10-28T15:52:55.243773537Z', refresh_after: null });
    expect(env._r2Gets).toEqual([]);
    for (const [path, target] of [
      ['/score/rg/json', '/score/ripgrep/json'],
      ['/score/rg/md', '/score/ripgrep/md'],
      ['/score/rg', '/score/ripgrep'],
    ]) {
      const res = await route(path, env);
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(target);
    }
  });

  test('/badge/rg.svg 301s to the canonical badge; canonical, unknown and non-badge paths fall through', async () => {
    const env = await seededEnv();
    // The slug `anc audit --command rg` prints. The build emits the badge
    // under the registry name only, so without this the copied embed snippet
    // is a 404 image beside a working link.
    const aliased = await badgeAliasRedirect('/badge/rg.svg', env);
    expect(aliased?.status).toBe(301);
    expect(aliased?.headers.get('location')).toBe('/badge/ripgrep.svg');
    // A canonical slug is the asset binding's to serve.
    expect(await badgeAliasRedirect('/badge/ripgrep.svg', env)).toBeNull();
    // An unknown slug keeps 404ing rather than resolving to another tool's
    // badge, which would render a confidently wrong score in a README.
    expect(await badgeAliasRedirect('/badge/not-a-tool.svg', env)).toBeNull();
    // Paths this route does not own.
    expect(await badgeAliasRedirect('/score/rg', env)).toBeNull();
    expect(await badgeAliasRedirect('/badge/rg/nested.svg', env)).toBeNull();
    expect(await badgeAliasRedirect('/badge/rg.png', env)).toBeNull();
  });

  test('the curated HTML fetch asks the binding for the extensionless page, so no html_handling redirect hop is taken', async () => {
    const env = await seededEnv();
    const res = await route('/score/ripgrep', env);
    expect(res.status).toBe(200);
    expect(env._assetGets.filter((p) => p.startsWith('/score/'))).toEqual(['/score/ripgrep']);
  });

  test('a curated slug whose asset fetch returns the 404 page is not treated as a hit', async () => {
    const env = await seededEnv({ assets: { '/score/ripgrep.html': undefined as unknown as string } });
    const res = await route('/score/ripgrep', env);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('not found page');
  });

  test('a name that is an inherited object property and not a registry key answers 404 not_found', async () => {
    const env = await seededEnv();
    for (const target of ['constructor', 'toString']) {
      const res = await route(`/score/${target}/json`, env);
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('not_found');
    }
  });

  test('a registry entry without a committed scorecard is not a curated hit and a metadata-only slug resolves like a live target', async () => {
    const env = await seededEnv();
    const res = await route('/score/bare', env);
    expect(res.status).toBe(404);
    expect(env._assetGets.some((p) => p.startsWith('/score/bare'))).toBe(false);
  });

  // A failed read is not an audit that never ran. Answering 404 here retires a
  // URL that the sitemap and the board both advertise, and invites a visitor to
  // re-run an audit that is sitting in the bucket.
  test('an unreadable cache answers 503 with Retry-After, not 404, in all three representations', async () => {
    const env = await seededEnv({ failCacheGet: true });
    for (const path of ['/score/anc.dev', '/score/anc.dev/md', '/score/anc.dev/json']) {
      const res = await route(path, env);
      expect({ path, status: res.status, retry: res.headers.get('retry-after') }).toEqual({
        path,
        status: 503,
        retry: '30',
      });
      expect(await res.text()).not.toContain('No audit exists');
    }
  });

  test('when the registry index cannot be loaded a CLI-shaped target answers 503 with Retry-After in all three representations', async () => {
    const env = await seededEnv({ failRegistry: true });
    for (const path of ['/score/ouch', '/score/ouch/md', '/score/ouch/json']) {
      const res = await route(path, env);
      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('30');
    }
    const web = await route('/score/anc.dev', env);
    expect(web.status).toBe(200);
  });

  test('an unreadable live or branch CLI record answers 503 with Retry-After, not 404, in all three representations', async () => {
    const env = await seededEnv({
      failCacheKeys: [cliKeyFor('ouch', SPEC_VERSION), cliKeyFor('o/r@feature', SPEC_VERSION)],
    });
    for (const target of ['ouch', 'o/r@feature']) {
      for (const path of [`/score/${target}`, `/score/${target}/md`, `/score/${target}/json`]) {
        const res = await route(path, env);
        const text = await res.text();
        expect({ path, status: res.status, retry: res.headers.get('retry-after') }).toEqual({
          path,
          status: 503,
          retry: '30',
        });
        expect(text).not.toContain('No audit exists');
        expect(text).toContain(target);
      }
    }
  });
});

// Crawlers request `/score/<cli>.md` for a curated CLI's markdown twin. The
// path parses as the website `<cli>.md`, so only a website miss redirects.
describe('the .md form of a curated CLI scorecard', () => {
  test.each([
    ['/score/ripgrep.md', '/score/ripgrep/md'],
    ['/score/rg.md', '/score/ripgrep/md'],
  ])('%s answers 301 to %s', async (path, target) => {
    const res = await route(path, await seededEnv());
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(target);
  });

  test('a stored website scorecard for the .md host keeps its page', async () => {
    const env = await seededEnv({
      cache: {
        [await webKeyFor('https://ripgrep.md/', SPEC_VERSION)]: { ...WEB_RECORD, target_url: 'https://ripgrep.md/' },
      },
    });
    const res = await route('/score/ripgrep.md', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
  });

  test.each(['/score/not-curated.md', '/score/ripgrep.md/md', '/score/ripgrep.md/json'])(
    '%s keeps the not-audited 404',
    async (path) => {
      expect((await route(path, await seededEnv())).status).toBe(404);
    },
  );
});

describe('live and branch records', () => {
  test('/score/ouch with an R2 record renders HTML, the twin, and JSON whose scorecard equals the record', async () => {
    const env = await seededEnv();
    const html = await route('/score/ouch', env);
    expect(html.status).toBe(200);
    const page = await html.text();
    expect(page).toContain('ouch');
    // The trail comes from the shell, not the spine, so it is absent from this
    // stubbed template; tests/breadcrumb-agreement.test.ts asserts the real one.
    expect(page).not.toContain('class="crumb"');
    expect(page).toContain('data-reaudit');
    const md = await route('/score/ouch/md', env);
    expect(md.status).toBe(200);
    expect(await md.text()).toContain('# ouch');
    const description = page.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
    expect(description.length).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
    expect(description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(description).toMatch(/[.!?]$/);
    expect(description).toContain('against the eight principles of the agent-native CLI standard');
    const json = await route('/score/ouch/json', env);
    expect(json.status).toBe(200);
    const body = (await json.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ kind: 'cli', tier: 'cache', target: 'ouch' });
    expect(body.scorecard).toEqual(CLI_RECORD.scorecard);
    expect(body.markdown_url).toBe(`${ORIGIN}${scoreMarkdownPath('ouch')}`);
    expect(Object.keys(body).sort()).toEqual(
      [
        'anc_version',
        'auditor_url',
        'freshness',
        'json_url',
        'kind',
        'markdown_url',
        'score_pct',
        'scorecard',
        'scorecard_url',
        'site_spec_version',
        'spec_version',
        'target',
        'tier',
        'tool_version',
      ].sort(),
    );
  });

  test('an on-demand CLI scorecard that earned the badge is indexable as HTML; its twin and JSON stay noindex', async () => {
    const env = await seededEnv({
      cache: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD, [cliKeyFor('o/r', SPEC_VERSION)]: CLI_RECORD },
    });
    for (const target of ['ouch', 'o/r']) {
      const html = await route(`/score/${target}`, env);
      expect(html.status).toBe(200);
      expect(html.headers.get('x-robots-tag')).toBeNull();
      const negotiated = await route(`/score/${target}`, env, { accept: 'text/markdown' });
      expect(negotiated.headers.get('x-robots-tag')).toBe('noindex');
      for (const pinned of ['md', 'json']) {
        expect((await route(`/score/${target}/${pinned}`, env)).headers.get('x-robots-tag')).toBe('noindex');
      }
    }
  });

  test('an on-demand CLI scorecard below the badge floor stays noindex in every representation', async () => {
    const badge = { score_pct: 69, eligible: false };
    const env = await seededEnv({
      cache: { [cliKeyFor('ouch', SPEC_VERSION)]: { ...CLI_RECORD, scorecard: { ...CLI_RECORD.scorecard, badge } } },
    });
    for (const path of ['/score/ouch', '/score/ouch/md', '/score/ouch/json']) {
      const res = await route(path, env);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
    }
  });

  test('an on-demand CLI record with no badge serves its JSON noindex', async () => {
    const { badge: _badge, ...scorecard } = CLI_RECORD.scorecard;
    const env = await seededEnv({ cache: { [cliKeyFor('ouch', SPEC_VERSION)]: { ...CLI_RECORD, scorecard } } });
    const res = await route('/score/ouch/json', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  test("a repo's default-branch page that earned the badge is indexable as HTML; its twin and JSON stay noindex", async () => {
    const env = await seededEnv({
      cache: { [cliKeyFor('o/r@main', SPEC_VERSION)]: { ...BRANCH_RECORD, default_branch: 'main' } },
    });
    const html = await route('/score/o/r@main', env);
    expect(html.status).toBe(200);
    expect(html.headers.get('x-robots-tag')).toBeNull();
    for (const pinned of ['md', 'json']) {
      expect((await route(`/score/o/r@main/${pinned}`, env)).headers.get('x-robots-tag')).toBe('noindex');
    }
  });

  test('a branch page stays noindex when the branch is not the default, or the default-branch page is below the floor', async () => {
    const badge = { score_pct: 69, eligible: false };
    const env = await seededEnv({
      cache: {
        [cliKeyFor('o/r@feature', SPEC_VERSION)]: { ...BRANCH_RECORD, default_branch: 'main' },
        [cliKeyFor('o/r@main', SPEC_VERSION)]: {
          ...BRANCH_RECORD,
          default_branch: 'main',
          scorecard: { ...BRANCH_RECORD.scorecard, badge },
        },
      },
    });
    for (const path of ['/score/o/r@feature', '/score/o/r@main']) {
      const res = await route(path, env);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
    }
  });

  test('/score/o/r@feature renders HTML, the twin, and JSON, all noindex; /score/o/r with no record is the 404 pointer', async () => {
    const env = await seededEnv();
    for (const path of ['/score/o/r@feature', '/score/o/r@feature/md', '/score/o/r@feature/json']) {
      const res = await route(path, env);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
    }
    const json = (await (await route('/score/o/r@feature/json', env)).json()) as Record<string, unknown>;
    expect(json).toMatchObject({
      kind: 'cli',
      tier: 'cache',
      target: 'o/r@feature',
      source_sha: BRANCH_RECORD.source_sha,
    });
    const missing = await route('/score/o/r', env);
    expect(missing.status).toBe(404);
    const body = await missing.text();
    expect(body).toContain('/audit?lane=cli&amp;target=o/r');
  });

  test("a branch page's meta line names the short source_sha and carries the enabled Re-audit control", async () => {
    const env = await seededEnv();
    const page = await (await route('/score/o/r@feature', env)).text();
    expect(page).toContain('abcdef1');
    expect(page).toMatch(
      /<button[^>]*data-reaudit[^>]*data-target="o\/r@feature"[^>]*data-lane="cli"[^>]*data-refresh="1"/,
    );
    expect(page).not.toMatch(/data-reaudit[^>]*aria-disabled/);
    expect(page).toContain('Re-audit runs a fresh audit.');
  });
});

describe('on-demand CLI package page link', () => {
  const NPM_PAGE = 'https://www.npmjs.com/package/ouch';
  const withInstall = (install: unknown) => ({ ...CLI_RECORD, install });
  const seed = (record: unknown) => seededEnv({ cache: { [cliKeyFor('ouch', SPEC_VERSION)]: record } });
  const HTML = { accept: 'text/html,application/xhtml+xml' };

  test('a record with an install identity links the package page in the page and the twin', async () => {
    const env = await seed(withInstall({ pm: 'npm', package: 'ouch' }));
    const page = await (await route('/score/ouch', env, HTML)).text();
    const meta = (await parseHtml(page)).querySelector('.result-brief__meta');
    const link = meta?.querySelector(`a[href="${NPM_PAGE}"]`);
    expect(link?.textContent).toBe(NPM_PAGE);
    expect(link?.getAttribute('referrerpolicy')).toBeNull();
    expect(link?.getAttribute('rel')).toBe('nofollow');
    expect(page).not.toContain('[object Object]');
    expect(page).not.toContain('<dt>Install</dt>');
    for (const twin of [
      await route('/score/ouch/md', env),
      await route('/score/ouch', env, { accept: 'text/markdown' }),
    ]) {
      const md = await twin.text();
      expect(md).toContain(`**Package:** [${NPM_PAGE}](${NPM_PAGE})`);
      expect(md).not.toContain('**Install:**');
    }
  });

  test('each supported manager links its own registry', async () => {
    const cases: Array<[unknown, string]> = [
      [{ pm: 'cargo-binstall', package: 'ouch' }, 'https://crates.io/crates/ouch'],
      [{ pm: 'pip', package: 'ouch' }, 'https://pypi.org/project/ouch/'],
      [{ pm: 'brew', package: 'ouch' }, 'https://formulae.brew.sh/formula/ouch'],
      [{ pm: 'go', package: 'github.com/o/ouch' }, 'https://pkg.go.dev/github.com/o/ouch'],
    ];
    for (const [install, url] of cases) {
      const page = await (await route('/score/ouch', await seed(withInstall(install)), HTML)).text();
      expect(page).toContain(`<a href="${url}" rel="nofollow">${url}</a>`);
    }
  });

  test('a record without an install identity renders no meta line', async () => {
    const env = await seed(CLI_RECORD);
    const page = await (await route('/score/ouch', env, HTML)).text();
    expect(page).toContain('class="result-brief"');
    expect(page).not.toContain('result-brief__meta');
    expect(page).not.toContain('npmjs.com');
    expect(await (await route('/score/ouch/md', env)).text()).not.toContain('**Package:**');
  });

  test('an identity that names no linkable package renders no link and still serves the page', async () => {
    const identities: unknown[] = [
      { pm: 'npm', package: 'ouch@1.0.0' },
      { pm: 'direct', package: 'ouch' },
      { pm: 'npm' },
      'npm i ouch',
      null,
    ];
    for (const install of identities) {
      const res = await route('/score/ouch', await seed(withInstall(install)), HTML);
      expect(res.status).toBe(200);
      const page = await res.text();
      expect(page).not.toContain('result-brief__meta');
      expect(page).not.toContain('<dt>Install</dt>');
    }
  });

  test('the JSON twin does not carry the install identity', async () => {
    const env = await seed(withInstall({ pm: 'npm', package: 'ouch' }));
    const body = (await (await route('/score/ouch/json', env)).json()) as Record<string, unknown>;
    expect(Object.keys(body)).not.toContain('install');
    expect(JSON.stringify(body)).not.toContain('npmjs.com');
  });
});

describe('on-demand website indexing', () => {
  const HOST = 'ondemand.dev';

  async function onDemandEnv(scorecard: Record<string, unknown>, host = HOST, overrides: Overrides = {}) {
    return makeEnv({
      cache: {
        [await webKeyFor(`https://${host}/`, SPEC_VERSION)]: {
          ...WEB_RECORD,
          target_url: `https://${host}/`,
          scorecard: { target_url: `https://${host}/`, results: WEB_RECORD.scorecard.results, ...scorecard },
        },
      },
      ...overrides,
    });
  }

  const HEADLINES = [
    {
      name: 'score.relative 70 over a lower score_pct',
      scorecard: { score: { relative: 70, global: 30 }, score_pct: 40 },
      headline: 70,
      indexable: true,
    },
    {
      name: 'score.relative 69 under a higher score_pct',
      scorecard: { score: { relative: 69, global: 30 }, score_pct: 95 },
      headline: 69,
      indexable: false,
    },
    { name: 'score_pct 70 with no score object', scorecard: { score_pct: 70 }, headline: 70, indexable: true },
    { name: 'score_pct 69 with no score object', scorecard: { score_pct: 69 }, headline: 69, indexable: false },
    { name: 'neither score field', scorecard: {}, headline: 0, indexable: false },
  ];

  for (const { name, scorecard, headline, indexable } of HEADLINES) {
    test(`${name}: the page headline reads ${headline} and the HTML is ${indexable ? 'indexable' : 'noindex'}`, async () => {
      const res = await route(`/score/${HOST}`, await onDemandEnv(scorecard));
      expect(res.status).toBe(200);
      expect(await res.text()).toContain(`data-site-score="${headline}"`);
      expect(res.headers.get('x-robots-tag')).toBe(indexable ? null : 'noindex');
    });
  }

  test('a score.relative stored as a numeric string is not a number, so the HTML stays noindex', async () => {
    const res = await route(`/score/${HOST}`, await onDemandEnv({ score: { relative: '95', global: 30 } }));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  test('at 95 the .md twin and the JSON stay noindex on the pinned and the negotiated paths', async () => {
    const env = await onDemandEnv({ score: { relative: 95, global: 90 }, score_pct: 90 });
    expect((await route(`/score/${HOST}`, env)).headers.get('x-robots-tag')).toBeNull();
    const twins: Array<[string, Record<string, string>]> = [
      [`/score/${HOST}/md`, {}],
      [`/score/${HOST}/json`, {}],
      [`/score/${HOST}`, { accept: 'text/markdown' }],
      [`/score/${HOST}`, { accept: 'application/json' }],
    ];
    for (const [path, headers] of twins) {
      const res = await route(path, env, headers);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).not.toContain('text/html');
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
    }
  });

  test('the in-flight 202 stays noindex for a host whose stored score clears the floor', async () => {
    const env = await onDemandEnv({ score: { relative: 95, global: 90 } }, HOST, {
      kvSeed: { [`inflight:web:${HOST}`]: JSON.stringify({ started_at: '2026-09-10T20:00:00.000Z' }) },
    });
    const res = await route(`/score/${HOST}/json`, env);
    expect(res.status).toBe(202);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  test('the link to the audited site is followed only for a curated site with a headline of 70 or more', async () => {
    const siteLinkRel = async (host: string, relative: number | string) => {
      const res = await route(`/score/${host}`, await onDemandEnv({ score: { relative, global: 30 } }, host));
      const note = (await parseHtml(await res.text())).querySelector('.result-score__note');
      const link = note?.querySelector(`a[href="https://${host}/"]`);
      expect(link?.getAttribute('referrerpolicy')).toBe('no-referrer-when-downgrade');
      return link?.getAttribute('rel');
    };
    expect(await siteLinkRel('seeded.dev', 70)).toBeNull();
    expect(await siteLinkRel('seeded.dev', 69)).toBe('nofollow');
    expect(await siteLinkRel('seeded.dev', '95')).toBe('nofollow');
    expect(await siteLinkRel(HOST, 100)).toBe('nofollow');
    expect(await siteLinkRel(HOST, 70)).toBe('nofollow');
    expect(await siteLinkRel(HOST, 69)).toBe('nofollow');
  });

  test('a seeded host stays indexable below the floor', async () => {
    const env = await onDemandEnv({ score: { relative: 10, global: 5 } }, 'seeded.dev');
    const res = await route('/score/seeded.dev', env);
    expect(await res.text()).toContain('data-site-score="10"');
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });
});

describe('website records', () => {
  test('/score/anc.dev/json equals the website envelope for the same record; an unseeded host is noindex and a seeded one is not', async () => {
    const env = await seededEnv();
    const res = await route('/score/anc.dev/json', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    const seededRecord = await seededEnv({
      cache: {
        [await webKeyFor('https://seeded.dev/', SPEC_VERSION)]: { ...WEB_RECORD, target_url: 'https://seeded.dev/' },
      },
    });
    expect((await route('/score/seeded.dev', seededRecord)).headers.get('x-robots-tag')).toBeNull();
    const body = (await res.json()) as Record<string, unknown>;
    const expected = await webEnvelope(env, { tier: 'cache', host: 'anc.dev', record: WEB_RECORD, origin: ORIGIN });
    expect(body.scorecard).toEqual(expected.scorecard);
    expect(body.freshness).toEqual(expected.freshness);
    expect(body).toMatchObject({ kind: 'web', tier: 'cache', target: 'anc.dev', score_pct: 64 });
    // The envelope carries the read-time enrichment, so the JSON twin and the
    // rendered page describe the same rows rather than two category splits.
    const rows = (expected.scorecard as { results: Array<{ id: string; category: string; result?: string }> }).results;
    expect(rows.map((r) => r.id)).toEqual(['llms-txt', 'openapi']);
    expect(rows.every((r) => typeof r.result === 'string')).toBe(true);
  });

  // The page's freshness sentence is a fixed phrase, so the registry closes
  // the checks instead; the twin keeps it on its freshness line.
  test('a page closes its checks with the registry it was scored under; the twin names it on its freshness line', async () => {
    const stamped = { ...WEB_RECORD, scorecard: { ...WEB_RECORD.scorecard, registry_fingerprint: '3f2a9c1b7e40' } };
    const env = await seededEnv({ cache: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: stamped } });
    const page = await (await route('/score/anc.dev', env)).text();
    expect(page).toMatch(
      /<\/ol>\s*<p class="pscore__registry">Scored against registry 3f2a9c1b7e40\.<\/p>\s*<\/section>/,
    );
    const freshness = (await parseHtml(page)).querySelector('[data-web-audit-freshness]')?.textContent ?? '';
    expect(freshness).toStartWith('Scored 2026-09-10 20:00 UTC.');
    expect(freshness).not.toContain('3f2a9c1b7e40');
    const twin = await (await route('/score/anc.dev/md', env)).text();
    const line = twin.split('\n').find((l) => l.startsWith('Scored 2026-09-10T20:00:00.000Z.'));
    expect(line).toEndWith('Scored against registry 3f2a9c1b7e40.');
  });

  test('a scorecard that recorded no registry reads it as unknown on the page and the twin', async () => {
    const env = await seededEnv();
    const page = await (await route('/score/anc.dev', env)).text();
    expect(page).toMatch(/<\/ol>\s*<p class="pscore__registry">Registry version not recorded\.<\/p>\s*<\/section>/);
    expect(page).not.toContain('Scored against registry');
    const twin = await (await route('/score/anc.dev/md', env)).text();
    const line = twin.split('\n').find((l) => l.startsWith('Scored 2026-09-10T20:00:00.000Z.'));
    expect(line).toEndWith('Registry version not recorded.');
  });

  describe('a scorecard scored under another registry', () => {
    const OTHER_PREFIX = '3f2a9c1b7e40';
    const currentPrefix = async () =>
      registryFingerprintPrefix(JSON.parse(await webRegistryJson()) as WebAuditRegistry);
    // Fresh audits on unless a case turns them off: the re-run step is offered only when audit_website can audit.
    const envRecording = async (prefix: string | undefined, overrides: Overrides = {}, auditsOn = true) => {
      const scorecard = { ...WEB_RECORD.scorecard, ...(prefix === undefined ? {} : { registry_fingerprint: prefix }) };
      const env = await seededEnv({
        ...overrides,
        cache: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: { ...WEB_RECORD, scorecard } },
      });
      return auditsOn ? Object.assign(env, { MCP_ENABLED: 'true', WEB_AUDIT_ENABLED: 'true' }) : env;
    };
    const reads = async (env: TestEnv) => ({
      json: (await (await route('/score/anc.dev/json', env)).json()) as Record<string, unknown>,
      page: await (await route('/score/anc.dev', env)).text(),
      twin: await (await route('/score/anc.dev/md', env)).text(),
    });
    const RERUN_STEP = {
      action: 'call_tool',
      command: 'audit_website {"url":"anc.dev"}',
      docs: 'https://anc.dev/mcp-skill#audit-a-website',
    };

    test('another prefix: the JSON flags it with the re-run step, the page opens with the notice, the twin carries the line', async () => {
      const current = await currentPrefix();
      const { json, page, twin } = await reads(await envRecording(OTHER_PREFIX));
      expect(json).toMatchObject({
        registry_outdated: true,
        current_registry_fingerprint: current,
        next_step: RERUN_STEP,
      });
      expect((json.scorecard as { registry_fingerprint?: string }).registry_fingerprint).toBe(OTHER_PREFIX);
      const notice = (await parseHtml(page)).querySelector('[data-web-audit-registry-outdated]');
      expect(notice?.getAttribute('class')).toBe('scorecard-audience-banner');
      expect(notice?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        `Scored under older check rules This audit ran under check registry ${OTHER_PREFIX}; the current registry is ${current}. A fresh audit scores the site under the current checks. Re-audit from the control above or the audit form, or call the audit_website MCP tool.`,
      );
      expect(notice?.querySelector('a')?.getAttribute('href')).toBe('/audit?lane=web&target=anc.dev');
      // The notice sits between the spine, which holds the Re-audit control it points at, and the score.
      expect(page).toMatch(/<\/header>\s*<section class="scorecard-audience-banner" data-web-audit-registry-outdated>/);
      expect(page.indexOf('data-web-audit-registry-outdated')).toBeLessThan(page.indexOf('class="result-score'));
      expect(twin.split('\n')).toContain(
        `**Scored under older check rules.** This audit ran under check registry \`${OTHER_PREFIX}\`; the current registry is \`${current}\`. Re-audit at [https://anc.dev/audit?lane=web&target=anc.dev](https://anc.dev/audit?lane=web&target=anc.dev), or call the \`audit_website\` MCP tool with \`{"url":"anc.dev"}\`.`,
      );
      expect(twin).not.toContain('<section');
    });

    test('no recorded prefix reads as another registry on every representation', async () => {
      const current = await currentPrefix();
      const { json, page, twin } = await reads(await envRecording(undefined));
      expect(json).toMatchObject({
        registry_outdated: true,
        current_registry_fingerprint: current,
        next_step: RERUN_STEP,
      });
      const notice = (await parseHtml(page)).querySelector('[data-web-audit-registry-outdated]');
      expect(notice?.textContent).toContain(
        `This audit recorded no check registry version; the current registry is ${current}.`,
      );
      expect(twin).toContain(
        `**Scored under older check rules.** This audit recorded no check registry version; the current registry is \`${current}\`.`,
      );
    });

    test('with fresh audits switched off, the JSON still flags it but offers no re-run step', async () => {
      const { json, page } = await reads(await envRecording(OTHER_PREFIX, {}, false));
      expect(json.registry_outdated).toBe(true);
      expect(json).not.toHaveProperty('next_step');
      expect(page).toContain('data-web-audit-registry-outdated');
    });

    test('the current prefix: the JSON reads false with no step, and neither the page nor the twin carries a notice', async () => {
      const current = await currentPrefix();
      const { json, page, twin } = await reads(await envRecording(current));
      expect(json.registry_outdated).toBe(false);
      expect(json.current_registry_fingerprint).toBe(current);
      expect(json).not.toHaveProperty('next_step');
      expect(page).not.toContain('data-web-audit-registry-outdated');
      expect(twin).not.toContain('older check rules');
    });

    test('an unreadable registry leaves the fields and the notice out rather than guessing', async () => {
      const { json, page, twin } = await reads(
        await envRecording(OTHER_PREFIX, { assets: { '/_internal/web-audit-registry.json': 'not json' } }),
      );
      for (const field of ['registry_outdated', 'current_registry_fingerprint', 'next_step']) {
        expect(json).not.toHaveProperty(field);
      }
      expect(page).not.toContain('data-web-audit-registry-outdated');
      expect(twin).not.toContain('older check rules');
    });
  });

  test('/score/anc.dev.html and /score/anc.dev/ canonicalize to /score/anc.dev without reaching the assets binding', async () => {
    const env = await seededEnv();
    for (const path of ['/score/anc.dev.html', '/score/anc.dev/', '/score/anc.dev/md/']) {
      const res = await route(path, env);
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(path.includes('/md') ? '/score/anc.dev/md' : '/score/anc.dev');
    }
    expect(env._assetGets).toEqual([]);
  });

  test('a website result page carries the Re-audit control with refresh_after and the sitekey meta; a curated page carries none', async () => {
    const env = await seededEnv();
    const page = await (await route('/score/anc.dev', env)).text();
    expect(page).toMatch(
      /<button[^>]*class="btn btn--ghost reaudit"[^>]*data-reaudit[^>]*data-target="anc.dev"[^>]*data-lane="web"[^>]*data-refresh-after="2026-09-10T20:01:00.000Z"[^>]*aria-disabled="true"/,
    );
    expect(page).toMatch(/data-reaudit-countdown aria-hidden="true">\s*in 30 s</);
    expect(page).not.toMatch(/data-reaudit[^>]*\sdisabled/);
    expect(page).toContain('<meta name="turnstile-sitekey" content="1x00000000000000000000AA"');
    expect(page).toContain('/js/reaudit.js');
    expect(page).toContain('site score');
    expect(page).toContain('data-web-audit-context');
    expect(page).toMatch(/class="pscore__row[^"]*"[^>]*>\s*<span class="spec__id">C1<\/span>/);
    const curated = await (await route('/score/ripgrep', env)).text();
    expect(curated).not.toContain('data-reaudit');
    expect(curated).not.toContain('turnstile-sitekey');
  });

  test('a stored scorecard gains MCP lane blocks from the live registry on the page and the twin', async () => {
    // Stored before lanes existed: rows carry no lane and sit in completion order.
    const record = {
      ...WEB_RECORD,
      scorecard: {
        ...WEB_RECORD.scorecard,
        results: [
          { id: 'webmcp', status: 'pass', label: 'WebMCP', category: 'mcp', evidence: null },
          { id: 'mcp-server-discover', status: 'pass', label: 'discover', category: 'mcp', evidence: null },
          { id: 'mcp-initialize', status: 'pass', label: 'initialize', category: 'mcp', evidence: null },
          { id: 'mcp-get-fast-fail', status: 'pass', label: 'GET', category: 'mcp', evidence: null },
        ],
      },
    };
    const env = await seededEnv({ cache: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: record } });
    const page = await (await route('/score/anc.dev', env)).text();
    const lanes = [...page.matchAll(/<div class="web-lane" data-mcp-lane="([a-z]+)">/g)].map((m) => m[1]);
    expect(lanes).toEqual(['shared', 'legacy', 'modern', 'browser']);
    const twin = await (await route('/score/anc.dev/md', env)).text();
    expect(twin).toContain('### Legacy lane · 2025-06-18 (1/1)');
  });

  test('a live CLI page carries the enabled control with data-refresh and states the scored version', async () => {
    const env = await seededEnv();
    const page = await (await route('/score/ouch', env)).text();
    expect(page).toMatch(/<button[^>]*data-reaudit[^>]*data-target="ouch"[^>]*data-lane="cli"[^>]*data-refresh="1"/);
    expect(page).not.toMatch(/data-reaudit[^>]*aria-disabled/);
    expect(page).toContain('Scored v0.5.0 on 2026-09-10');
    expect(page).toContain('Re-audit runs a fresh audit.');
  });

  test('/score/anc.dev?v=123 renders the same body as the bare URL with no-store and no Cache-Tag', async () => {
    const env = await seededEnv();
    const bare = await (await route('/score/anc.dev', env)).text();
    const versioned = await route('/score/anc.dev?v=123', env);
    expect(versioned.status).toBe(200);
    expect(await versioned.text()).toBe(bare);
    expect(versioned.headers.get('cache-control')).toBe('no-store');
    expect(versioned.headers.get('cache-tag')).toBeNull();
  });
});

describe('a target the public audit refuses for good', () => {
  const COMMAND = 'anc web localhost:3000';

  test('its /score page says so in every representation and names the command, with no way to retry', async () => {
    const env = await seededEnv();
    const html = await route('/score/localhost:3000', env);
    expect(html.status).toBe(400);
    expect(html.headers.get('cache-control')).toBe('no-store');
    const page = await html.text();
    expect(page).toContain(`<code>${COMMAND}</code>`);
    expect(page).toContain('href="/install#audit-a-local-site"');
    expect(page).not.toContain('No audit exists');
    expect(page).not.toContain('href="/audit?');

    const md = await route('/score/localhost:3000/md', env);
    expect(md.status).toBe(400);
    expect(md.headers.get('cache-control')).toBe('no-store');
    const twin = await md.text();
    expect(twin).toContain(`\`\`\`bash\n${COMMAND}\n\`\`\``);
    expect(twin).toContain(`${ORIGIN}/install#audit-a-local-site`);
    expect(twin).toContain('Auditing it again returns the same answer.');
    expect(twin).not.toContain('No audit exists');
    expect(twin).not.toContain('/audit?');

    const json = await route('/score/localhost:3000/json', env);
    expect(json.status).toBe(400);
    expect(json.headers.get('cache-control')).toBe('no-store');
    expect((await json.json()) as Record<string, unknown>).toEqual({
      error: {
        code: 'invalid_target',
        message: "anc's public audit never contacts localhost:3000, a local, private, or internal host.",
        cta: 'Run anc web localhost:3000 to audit it from your own network; it sends HTTPS only, so the site must serve TLS.',
        details: 'blocked: localhost is not a public host',
        reason: 'local_target',
        value: 'localhost:3000',
        next_step: { action: 'run', command: COMMAND, docs: `${ORIGIN}/install#audit-a-local-site` },
      },
    });
  });

  test('a bracketed IPv6 target reaches the refusal with its command quoted', async () => {
    const env = await seededEnv();
    const json = await route('/score/%5B::1%5D:3000/json', env);
    expect(json.status).toBe(400);
    const body = (await json.json()) as { error: { next_step: { command: string } } };
    expect(body.error.next_step.command).toBe("anc web '[::1]:3000'");
  });

  test('a metadata endpoint, which anc web also refuses, keeps the ordinary 404', async () => {
    const env = await seededEnv();
    const json = await route('/score/169.254.169.254/json', env);
    expect(json.status).toBe(404);
    expect(((await json.json()) as { error: { code: string } }).error.code).toBe('not_found');
    const twin = await (await route('/score/169.254.169.254/md', env)).text();
    expect(twin).not.toContain('anc web');
  });
});

describe('404 bodies', () => {
  test('never-audited targets answer the lane-appropriate 404 in all three representations; /json carries only code, message, audit_url, suggestions', async () => {
    const env = await seededEnv();
    const cliHtml = await route('/score/nosuchtool', env);
    expect(cliHtml.status).toBe(404);
    const cliBody = await cliHtml.text();
    expect(cliBody).toContain('No audit exists for <code>nosuchtool</code> yet.');
    expect(cliBody).toContain('href="/audit?lane=cli&amp;target=nosuchtool"');
    expect(cliBody).not.toContain('<form');
    expect(cliBody).not.toContain('turnstile-sitekey');
    expect(cliBody).not.toContain('/js/reaudit.js');
    const cliMd = await route('/score/nosuchtool/md', env);
    expect(cliMd.status).toBe(404);
    expect(await cliMd.text()).toContain('No audit exists for `nosuchtool` yet.');
    const webJson = await route('/score/nosuch.example/json', env);
    expect(webJson.status).toBe(404);
    const body = (await webJson.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['audit_url', 'error', 'suggestions']);
    expect(body.error).toEqual({ code: 'not_found', message: expect.any(String) });
    expect(body.audit_url).toBe(`${ORIGIN}/audit?lane=web&target=nosuch.example`);
    expect(webJson.headers.get('cache-control')).toBe('no-store');
  });

  test('/score/ripgrpe lists ripgrep under Did you mean in HTML, the twin, and suggestions', async () => {
    const env = await seededEnv();
    const html = await (await route('/score/ripgrpe', env)).text();
    expect(html).toContain('Did you mean?');
    expect(html).toContain(`href="${scorePath('ripgrep')}"`);
    const md = await (await route('/score/ripgrpe/md', env)).text();
    expect(md).toContain('Did you mean?');
    expect(md).toContain(`(${ORIGIN}${scorePath('ripgrep')})`);
    const json = (await (await route('/score/ripgrpe/json', env)).json()) as {
      suggestions: Array<{ target: string; scorecard_url: string }>;
    };
    expect(json.suggestions).toEqual([{ target: 'ripgrep', scorecard_url: `${ORIGIN}${scorePath('ripgrep')}` }]);
  });

  test('a host-shaped 404 suggests seeded and listed hosts, reads the aggregate once per minute, and degrades to seed-only with one log line when the aggregate is null', async () => {
    const listed = await seededEnv({
      aggregate: {
        spec_version: SPEC_VERSION,
        generated_at: '2026-09-10T00:00:00.000Z',
        entries: [
          {
            domain: 'listed.dev',
            url: 'https://listed.dev/',
            name: 'Listed',
            description: '',
            score_pct: 50,
            score: { relative: 50, global: 50 },
          },
        ],
      },
    });
    const first = (await (await route('/score/listed.dv/json', listed)).json()) as {
      suggestions: Array<{ target: string }>;
    };
    expect(first.suggestions.map((s) => s.target)).toEqual(['listed.dev']);
    await route('/score/seeded.de/json', listed);
    expect(listed._aggregateReads).toBe(1);

    _resetResultCaches();
    const seen = captureLogs();
    let bare: TestEnv;
    try {
      bare = await seededEnv();
      const res = await route('/score/seeded.de/json', bare);
      expect(res.status).toBe(404);
      const body = (await res.json()) as { suggestions: Array<{ target: string }> };
      expect(body.suggestions.map((s) => s.target)).toEqual(['seeded.dev']);
      await route('/score/seeded.de/json', bare);
    } finally {
      seen.restore();
    }
    expect(seen.records.filter((r) => r.record.scope === 'audit.result')).toHaveLength(1);
  });

  test('a target containing a reserved name or a reserved representation is not treated as a result', async () => {
    const env = await seededEnv();
    for (const path of ['/score/api', '/score/scoring/json', '/score/anc.dev/html', '/score/o/r@md/json']) {
      const res = await route(path, env);
      expect(res.status).toBe(404);
    }
    expect(env._r2Gets).toEqual([]);
  });

  test('/score/defuddle.md is looked up as the host defuddle.md, never as a twin of /score/defuddle', async () => {
    const env = await seededEnv({ cache: { [await webKeyFor('https://defuddle.md/', SPEC_VERSION)]: WEB_RECORD } });
    const res = await route('/score/defuddle.md', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(env._r2Gets).toContain(await webKeyFor('https://defuddle.md/', SPEC_VERSION));
  });
});

describe('representations and headers', () => {
  test('Accept: application/json on the bare path returns the envelope with Vary; text/markdown the twin; /json is pinned with no Vary', async () => {
    const env = await seededEnv();
    const json = await route('/score/ripgrep', env, { accept: 'application/json' });
    expect(json.headers.get('content-type')).toContain('application/json');
    expect(json.headers.get('vary')).toBe('Accept, User-Agent');
    expect(((await json.json()) as { tier: string }).tier).toBe('registry');
    const md = await route('/score/ripgrep', env, { accept: 'text/markdown' });
    expect(md.headers.get('content-type')).toContain('text/markdown');
    expect(md.headers.get('vary')).toBe('Accept, User-Agent');
    const pinned = await route('/score/ripgrep/json', env, { accept: 'text/html' });
    expect(pinned.headers.get('content-type')).toContain('application/json');
    expect(pinned.headers.get('vary')).toBeNull();
    expect(pinned.headers.get('access-control-allow-origin')).toBe('*');
    const live = await route('/score/ouch', env, { accept: 'application/json' });
    expect(live.headers.get('content-type')).toContain('application/json');
    expect(((await live.json()) as { target: string }).target).toBe('ouch');
  });

  test('a curated slug negotiated to JSON on the bare path is HIT-1d, never the path-keyed s-maxage class', async () => {
    const env = await seededEnv();
    const negotiated = await route(scorePath('ripgrep'), env, { accept: 'application/json' });
    expect(negotiated.headers.get('content-type')).toContain('application/json');
    expect(negotiated.headers.get('vary')).toBe('Accept, User-Agent');
    expect(negotiated.headers.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=60');
    expect(negotiated.headers.get('cloudflare-cdn-cache-control')).toBe('public, max-age=86400');
    const pinned = await route(scoreJsonPath('ripgrep'), env);
    expect(pinned.headers.get('vary')).toBeNull();
    expect(pinned.headers.get('cache-control')).toBe('public, max-age=300, s-maxage=86400, stale-while-revalidate=60');
  });

  // The zone HIT stores a negotiated response and drops Vary, so the two
  // can never appear together on one response.
  test('no result response carries Vary and s-maxage together, in any representation of any kind', async () => {
    const env = await seededEnv();
    for (const target of ['ripgrep', 'ouch', 'anc.dev', 'o/r@feature']) {
      for (const path of [scorePath(target), scoreMarkdownPath(target), scoreJsonPath(target)]) {
        for (const accept of ['text/html', 'application/json', 'text/markdown']) {
          const res = await route(path, env, { accept });
          if (!res.headers.get('vary')) continue;
          const cacheControl = res.headers.get('cache-control') ?? '';
          expect(`${path} with Accept ${accept}: ${cacheControl}`).not.toContain('s-maxage');
        }
      }
    }
  });

  test('a /json request carrying a session cookie receives no Set-Cookie and no Vary', async () => {
    const env = await seededEnv();
    const res = await route('/score/anc.dev/json', env, { cookie: '__Host-anc-session=abc' });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('vary')).toBeNull();
  });

  test('while the in-flight flag exists, /json answers 202 no-store with in_progress and started_at and performs no R2 read', async () => {
    const started = '2026-09-10T20:00:00.000Z';
    const env = await seededEnv({
      kvSeed: {
        'inflight:web:anc.dev': JSON.stringify({ started_at: started }),
        'inflight:cli:ouch': JSON.stringify({ started_at: started }),
      },
    });
    for (const path of ['/score/anc.dev/json', '/score/ouch/json']) {
      const res = await route(path, env);
      expect(res.status).toBe(202);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('cloudflare-cdn-cache-control')).toBe('no-store');
      expect((await res.json()) as Record<string, unknown>).toEqual({ in_progress: true, started_at: started });
    }
    expect(env._r2Gets).toEqual([]);
  });

  test('the head of every result page carries both alternates equal to the route builders and the twin names both URLs and the Accept values', async () => {
    const env = await seededEnv();
    for (const target of ['ripgrep', 'ouch', 'anc.dev', 'o/r@feature']) {
      const html = await (await route(scorePath(target), env)).text();
      expect(headLinks(html)).toEqual([
        `text/markdown ${scoreMarkdownPath(target)}`,
        `application/json ${scoreJsonPath(target)}`,
      ]);
      expect(html).not.toContain('{{ALTERNATES}}');
      if (target === 'ripgrep') continue;
      const md = await (await route(scoreMarkdownPath(target), env)).text();
      expect(md).toContain(`${ORIGIN}${scoreMarkdownPath(target)}`);
      expect(md).toContain(`${ORIGIN}${scoreJsonPath(target)}`);
      expect(md).toContain('Accept: application/json');
      expect(md).toContain('Accept: text/markdown');
    }
  });

  test('live, branch, and website results are HIT-min under their purge tag in all three representations', async () => {
    const env = await seededEnv();
    const expected: Record<string, string> = {
      ouch: 'cli:ouch',
      'o/r@feature': 'cli:o/r@feature',
      'anc.dev': 'web:anc.dev',
    };
    for (const [target, tag] of Object.entries(expected)) {
      for (const path of [scorePath(target), scoreMarkdownPath(target), scoreJsonPath(target)]) {
        const res = await route(path, env);
        expect(res.status).toBe(200);
        expect(res.headers.get('cache-tag')).toBe(tag);
        expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
        expect(res.headers.get('cloudflare-cdn-cache-control')).toBe('public, max-age=300');
        expect(res.headers.get('vary')).toBe(path === scorePath(target) ? 'Accept, User-Agent' : null);
      }
    }
  });

  test('a curated slug is HIT-1d under cli:<slug> and its build-emitted /json is the path-keyed short class with no tag', async () => {
    const env = await seededEnv();
    for (const path of [scorePath('ripgrep'), scoreMarkdownPath('ripgrep')]) {
      const res = await route(path, env);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-tag')).toBe('cli:ripgrep');
      expect(res.headers.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=60');
      expect(res.headers.get('cloudflare-cdn-cache-control')).toBe('public, max-age=86400');
    }
    const json = await route(scoreJsonPath('ripgrep'), env);
    expect(json.headers.get('cache-tag')).toBeNull();
    expect(json.headers.get('cache-control')).toBe('public, max-age=300, s-maxage=86400, stale-while-revalidate=60');
    expect(json.headers.get('cloudflare-cdn-cache-control')).toBeNull();
  });

  test('a 404 and the registry-outage 503 carry no tag and are no-store', async () => {
    const env = await seededEnv();
    const missing = await route('/score/never-audited.dev/json', env);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-tag')).toBeNull();
    expect(missing.headers.get('cache-control')).toBe('no-store');
    const outage = await route('/score/ouch', await seededEnv({ failRegistry: true }));
    expect(outage.status).toBe(503);
    expect(outage.headers.get('cache-tag')).toBeNull();
    expect(outage.headers.get('cache-control')).toBe('no-store');
  });

  test('the Link alternates on the HTML page and its twin name the head alternates; /json carries none', async () => {
    const env = await seededEnv();
    const linkTargets = (link: string | null): string[] =>
      (link ?? '')
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.includes('rel="alternate"'))
        .map((entry) => {
          const [, href, type] = entry.match(/^<([^>]+)>;.*type="([^"]+)"/) ?? [];
          return `${type} ${href}`;
        });
    for (const target of ['ripgrep', 'ouch', 'anc.dev', 'o/r@feature']) {
      const html = await route(scorePath(target), env);
      const alternates = headLinks(await html.text());
      expect(alternates).toHaveLength(2);
      expect(linkTargets(html.headers.get('link'))).toEqual(alternates);
      const twin = await route(scoreMarkdownPath(target), env);
      expect(linkTargets(twin.headers.get('link'))).toEqual(alternates);
      const negotiated = await route(scorePath(target), env, { accept: 'text/markdown' });
      expect(negotiated.headers.get('content-type')).toContain('text/markdown');
      expect(linkTargets(negotiated.headers.get('link'))).toEqual(alternates);
      const json = await route(scoreJsonPath(target), env);
      expect(json.headers.get('link')).toBeNull();
      expect(json.headers.get('vary')).toBeNull();
    }
  });

  test('a non-GET method is 405 with Allow', async () => {
    const env = await seededEnv();
    const res = await route('/score/ouch', env, {}, 'POST');
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET, HEAD');
  });
});

describe('result-route edge cases', () => {});

describe('review pins', () => {
  test('the registry-outage 503 goes through the header policy: JSON carries CORS and no-store', async () => {
    const env = await seededEnv({ failRegistry: true });
    const res = await route('/score/ouch/json', env);
    expect(res.status).toBe(503);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('retry-after')).toBe('30');
  });

  test('an .html form for a reserved or unroutable target is a 404, never a throw', async () => {
    const env = await seededEnv();
    for (const path of ['/score/api.html', '/score/foo%2Fjson.html', '/score/scoring.html']) {
      const res = await route(path, env);
      expect({ path, status: res.status }).toEqual({ path, status: 404 });
    }
  });

  test('a 404 for a rejected target honors Accept on the bare path', async () => {
    const env = await seededEnv();
    for (const path of ['/score/api', '/score/anc.dev/html']) {
      const res = await route(path, env, { accept: 'application/json' });
      expect(res.status).toBe(404);
      expect(res.headers.get('content-type')).toContain('application/json');
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('not_found');
    }
    const md = await route('/score/api', env, { accept: 'text/markdown' });
    expect(md.headers.get('content-type')).toContain('text/markdown');
  });

  test('the footer twin on a result page and on its 404 is the /md segment', async () => {
    const env = await seededEnv();
    const page = await (await route('/score/ouch', env)).text();
    expect(page).toContain(`<a href="${scoreMarkdownPath('ouch')}">This page as markdown</a>`);
    const missing = await (await route('/score/nosuchtool', env)).text();
    expect(missing).toContain('<a href="/score/nosuchtool/md">This page as markdown</a>');
  });

  test('a non-canonical target form redirects to its canonical page', async () => {
    const env = await seededEnv();
    const res = await route('/score/ANC.dev', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/score/anc.dev');
    expect(env._r2Gets).toEqual([]);
  });

  test('a website control past refresh_after renders enabled with no countdown', async () => {
    const env = await seededEnv();
    const page = await (await routeAt('/score/anc.dev', env, '2026-09-10T20:05:00.000Z')).text();
    expect(page).toMatch(
      /<button[^>]*data-reaudit[^>]*data-refresh-after="2026-09-10T20:01:00.000Z"[^>]*>Re-audit<\/button>/,
    );
    expect(page).not.toMatch(/data-reaudit[^>]*aria-disabled/);
    expect(page).not.toContain('data-reaudit-countdown');
    expect(page).toContain('data-reaudit-status');
  });

  test('a shell outage on the 404 path is a plain 500', async () => {
    const env = await seededEnv({ assets: { '/_internal/score-live-shell.html': undefined as unknown as string } });
    const res = await route('/score/nosuchtool', env);
    expect(res.status).toBe(500);
    expect(res.headers.get('content-type')).toContain('text/plain');
  });

  test('a degraded host-candidate list is memoized only briefly; a healthy one for the full minute', async () => {
    const bare = await seededEnv();
    await routeAt('/score/seeded.de/json', bare, '2026-09-10T20:00:00.000Z');
    await routeAt('/score/seeded.de/json', bare, '2026-09-10T20:00:05.000Z');
    expect(bare._aggregateReads).toBe(1);
    await routeAt('/score/seeded.de/json', bare, '2026-09-10T20:00:20.000Z');
    expect(bare._aggregateReads).toBe(2);
    _resetResultCaches();
    const listed = await seededEnv({
      aggregate: {
        spec_version: SPEC_VERSION,
        generated_at: '2026-09-10T00:00:00.000Z',
        entries: [
          {
            domain: 'listed.dev',
            url: 'https://listed.dev/',
            name: 'Listed',
            description: '',
            score_pct: 50,
            score: { relative: 50, global: 50 },
          },
        ],
      },
    });
    await routeAt('/score/listed.dv/json', listed, '2026-09-10T20:00:00.000Z');
    await routeAt('/score/listed.dv/json', listed, '2026-09-10T20:00:40.000Z');
    expect(listed._aggregateReads).toBe(1);
  });

  test('a hostile target is escaped everywhere the 404 page repeats it', async () => {
    const env = await seededEnv();
    let res = await route('/score/x%22%3E%3Cimg%20src=x%20onerror=1%3E', env);
    if (res.status === 301) {
      const location = res.headers.get('location') ?? '';
      expect(location).not.toContain('<');
      res = await route(location, env);
    }
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).not.toContain('<img');
    expect(html).not.toContain('onerror=1>');
    expect(html).toContain('&lt;img');
  });
});

describe('WebMCP script through the real shell template', () => {
  async function scriptsOf(path: string): Promise<{ status: number; scripts: string[] }> {
    const env = await seededEnv({ assets: { '/_internal/score-live-shell.html': emitShellTemplate() } });
    const res = await route(path, env, { accept: 'text/html' });
    return { status: res.status, scripts: await scriptSources(await res.text()) };
  }

  test('a website result loads it once, so its read-only tools register once', async () => {
    const { status, scripts } = await scriptsOf('/score/anc.dev');
    expect(status).toBe(200);
    expect(scripts).toContain('/js/theme.js');
    expect(scripts.filter((src) => src.includes('webmcp'))).toEqual([WEBMCP_SCRIPT]);
  });

  // The status and the shell's own script tell a real page from the plain-text
  // 500 a missing shell answers with, which also loads no WebMCP script.
  test.each([
    ['a live CLI result', '/score/ouch', 200],
    ['a branch-scoped result', '/score/o/r@feature', 200],
    ['the no-audit page for a CLI target', '/score/no-such-target', 404],
    ['the no-audit page for a website target', '/score/never-audited.dev', 404],
  ])('%s publishes no tools', async (_name, path, expected) => {
    const { status, scripts } = await scriptsOf(path);
    expect(status).toBe(expected);
    expect(scripts).toContain('/js/theme.js');
    expect(scripts.filter((src) => src.includes('webmcp'))).toEqual([]);
  });
});

describe('scorecard social card', () => {
  const R = `-r${SCORE_OG_TEMPLATE}`;

  test('a website page and a live CLI page point og:image at the score the page shows', async () => {
    const env = await seededEnv();
    const web = await route('/score/anc.dev', env, { accept: 'text/html' });
    expect(web.status).toBe(200);
    const webHtml = await web.text();
    const webImage = `https://anc.dev/og/score/anc.dev/s64-v${SPEC_VERSION}-d20260910${R}.png`;
    expect(webHtml).toContain(`property="og:image" content="${webImage}"`);
    expect(webHtml).toContain(`name="twitter:image" content="${webImage}"`);
    expect(webHtml).toContain('summary_large_image');
    expect(webHtml).toContain(`Anc scored 64% against spec v${SPEC_VERSION}.`);
    const cli = await route('/score/ouch', env, { accept: 'text/html' });
    const cliHtml = await cli.text();
    expect(cliHtml).toContain(`https://anc.dev/og/score/ouch/s71-v${SPEC_VERSION}-t0.5.0${R}.png`);
    expect(cliHtml).toContain('ouch scored 71%');
  });

  test('each page names the card the card route serves without a redirect', async () => {
    const env = await makeEnv({
      cache: {
        [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD,
        [cliKeyFor('o/r@feature', SPEC_VERSION)]: BRANCH_RECORD,
        [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: WEB_RECORD,
        [await webKeyFor('https://seeded.dev/', SPEC_VERSION)]: {
          ...WEB_RECORD,
          target_url: 'https://seeded.dev/',
          scored_at: '2026-10-01T23:59:59.000Z',
        },
      },
    });
    // A card stored under every key, so the card route answers from R2 instead of drawing.
    const cards = {
      ...env,
      SCORE_CACHE: {
        async get(key: string) {
          if (!key.startsWith('og/score/')) return env.SCORE_CACHE.get(key);
          return { customMetadata: {}, arrayBuffer: async () => new Uint8Array([0x89]).buffer };
        },
      },
    };
    const lanes: [string, string][] = [
      ['anc.dev', `s64-v${SPEC_VERSION}-d20260910${R}`],
      ['seeded.dev', `s64-v${SPEC_VERSION}-d20261001${R}`],
      ['ouch', `s71-v${SPEC_VERSION}-t0.5.0${R}`],
      ['o/r@feature', `s71-v${SPEC_VERSION}-gabcdef1${R}`],
    ];
    for (const [target, key] of lanes) {
      const html = await (await route(scorePath(target), env, { accept: 'text/html' })).text();
      const image = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
      expect(image).toBe(`https://anc.dev${scoreOgPath(target, key)}`);
      const card = await handleScoreOg(new Request(image as string), cards as never);
      expect([target, card.status]).toEqual([target, 200]);
    }
  });
});

describe('scorecard clip', () => {
  const R = `-r${SCORE_OG_TEMPLATE}`;
  const WEB_KEY = `s64-v${SPEC_VERSION}-d20260910${R}`;
  const CURATED_KEY = `s92-v${SPEC_VERSION}-t15.1.0${R}`;
  const html = { accept: 'text/html' };

  function videoTags(page: string): Record<string, string> {
    return Object.fromEntries(
      [...page.matchAll(/<meta property="(og:video[^"]*)" content="([^"]+)"/g)].map((m) => [m[1], m[2]]),
    );
  }

  test('a website page with a stored clip names it in all five og:video tags on the canonical base', async () => {
    const env = await seededEnv({ clips: [['anc.dev', WEB_KEY]] });
    const res = await route('/score/anc.dev', env, html);
    const page = await res.text();
    const clip = `https://anc.dev${scoreOgClipPath('anc.dev', WEB_KEY)}`;
    expect(videoTags(page)).toEqual({
      'og:video': clip,
      'og:video:secure_url': clip,
      'og:video:type': 'video/mp4',
      'og:video:width': '1200',
      'og:video:height': '630',
    });
    expect(page).toContain(`property="og:image" content="https://anc.dev${scoreOgPath('anc.dev', WEB_KEY)}"`);
    expect(res.headers.get('x-anc-clip')).toBe('present');
    expect(res.headers.get('x-anc-clip-run')).toBeNull();
  });

  test('without the clip the page names no video and keeps its card', async () => {
    const res = await route('/score/anc.dev', await seededEnv(), html);
    const page = await res.text();
    expect(videoTags(page)).toEqual({});
    expect(page).toContain('property="og:image"');
    expect(page).not.toContain('{{OG_VIDEO}}');
  });

  test('a curated page gains the block when its clip exists, under its cli:<slug> tag', async () => {
    const env = await seededEnv({ clips: [['ripgrep', CURATED_KEY]] });
    const res = await route('/score/ripgrep', env, html);
    const page = await res.text();
    expect(videoTags(page)['og:video']).toBe(`https://anc.dev${scoreOgClipPath('ripgrep', CURATED_KEY)}`);
    expect(page).toContain('property="og:type" content="article"');
    expect(page).toContain('curated ripgrep page');
    expect(res.headers.get('cache-tag')).toBe('cli:ripgrep');
    expect(res.headers.get('x-anc-clip')).toBe('present');
    const twin = await route(scoreMarkdownPath('ripgrep'), env);
    expect(await twin.text()).not.toContain('og:video');
  });

  test('an unscored page never names a clip or asks for the job', async () => {
    const render = fakeRender();
    const unscored = { ...WEB_RECORD, scorecard: { ...WEB_RECORD.scorecard, score_pct: null, score: null } };
    const env = await makeEnv({
      cache: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: unscored },
      render,
      ogVideo: 'true',
    });
    const res = await route('/score/anc.dev', env, html);
    expect(videoTags(await res.text())).toEqual({});
    expect(res.headers.get('x-anc-clip')).toBe('none');
    expect(render.calls).toEqual([]);
  });

  test('R2 trouble during the clip head leaves a 200 page with no block', async () => {
    const res = await route('/score/anc.dev', await seededEnv({ failHead: true }), html);
    expect(res.status).toBe(200);
    expect(videoTags(await res.text())).toEqual({});
  });

  test.each([
    ['queued', 'queued'],
    ['rendering', 'rendering'],
    ['png', 'rendering'],
    ['failed', 'failed'],
  ] as const)('a %s job reads %s, with its run id', async (state, header) => {
    const render = fakeRender({ status: async () => ({ state, run: 'run-9', attempt: 1 }) });
    const res = await route('/score/anc.dev', await seededEnv({ render, ogVideo: 'true' }), html);
    expect(res.headers.get('x-anc-clip')).toBe(header);
    expect(res.headers.get('x-anc-clip-run')).toBe('run-9');
    expect(render.calls).toEqual([{ method: 'status', target: 'anc.dev', key: WEB_KEY }]);
  });

  test('the switch off reads off, no job reads none, and a stored clip reads present without asking the job', async () => {
    const off = await route('/score/anc.dev', await seededEnv({ render: fakeRender() }), html);
    expect(off.headers.get('x-anc-clip')).toBe('off');
    const none = await route('/score/anc.dev', await seededEnv({ render: fakeRender(), ogVideo: 'true' }), html);
    expect(none.headers.get('x-anc-clip')).toBe('none');
    expect(none.headers.get('x-anc-clip-run')).toBeNull();
    const render = fakeRender();
    const present = await route(
      '/score/anc.dev',
      await seededEnv({ render, ogVideo: 'true', clips: [['anc.dev', WEB_KEY]] }),
      html,
    );
    expect(present.headers.get('x-anc-clip')).toBe('present');
    expect(render.calls).toEqual([]);
  });

  test('a status call that fails or takes longer than 250 ms reads unknown and never fails the page', async () => {
    const failing = fakeRender({
      status: async () => {
        throw new Error('render Worker down');
      },
    });
    const slow = fakeRender({ status: () => new Promise(() => {}) });
    for (const render of [failing, slow]) {
      const started = Date.now();
      const res = await route('/score/anc.dev', await seededEnv({ render, ogVideo: 'true' }), html);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-anc-clip')).toBe('unknown');
      expect(res.headers.get('x-anc-clip-run')).toBeNull();
      expect(Date.now() - started).toBeLessThan(2_000);
    }
  });

  test("a ?v= fetch is served uncached and reads the job's state at that moment", async () => {
    let state: 'queued' | 'rendering' = 'queued';
    const render = fakeRender({ status: async () => ({ state, run: 'run-3', attempt: 1 }) });
    const env = await seededEnv({ render, ogVideo: 'true' });
    const first = await route('/score/anc.dev?v=1', env, html);
    expect(first.headers.get('cache-control')).toBe('no-store');
    expect(first.headers.get('x-anc-clip')).toBe('queued');
    state = 'rendering';
    expect((await route('/score/anc.dev?v=2', env, html)).headers.get('x-anc-clip')).toBe('rendering');
  });
});

describe('a www host that a recorded fold names', () => {
  const FOLDED = {
    ...WEB_RECORD,
    target_url: 'https://cnn.com/',
    scorecard: {
      ...WEB_RECORD.scorecard,
      target_url: 'https://www.cnn.com/',
      tool: { name: 'cnn.com', url: 'https://cnn.com/' },
      site_hosts: ['cnn.com', 'www.cnn.com'],
    },
  };
  const OWN = { ...WEB_RECORD, target_url: 'https://www.cnn.com/' };

  async function foldedEnv(overrides: Overrides = {}): Promise<TestEnv> {
    return makeEnv({ cache: { [await webKeyFor('https://cnn.com/', SPEC_VERSION)]: FOLDED }, ...overrides });
  }

  test('every representation of /score/www.cnn.com answers 301 to the same representation of the site', async () => {
    const env = await foldedEnv();
    const answers: Record<string, string | null> = {};
    for (const path of ['/score/www.cnn.com', '/score/www.cnn.com/md', '/score/www.cnn.com/json']) {
      const res = await route(path, env);
      expect(res.status).toBe(301);
      answers[path] = res.headers.get('location');
    }
    expect(answers).toEqual({
      '/score/www.cnn.com': '/score/cnn.com',
      '/score/www.cnn.com/md': '/score/cnn.com/md',
      '/score/www.cnn.com/json': '/score/cnn.com/json',
    });
  });

  test('the JSON redirect carries the CORS header, and each redirect carries the www page tag', async () => {
    const env = await foldedEnv();
    const json = await route('/score/www.cnn.com/json', env);
    expect(json.headers.get('access-control-allow-origin')).toBe('*');
    for (const path of ['/score/www.cnn.com', '/score/www.cnn.com/md', '/score/www.cnn.com/json']) {
      expect((await route(path, env)).headers.get('cache-tag')).toBe('web:www.cnn.com');
    }
  });

  test('each redirect has no body, so it carries no alternate-representation Link and no Content-Type', async () => {
    const env = await foldedEnv();
    for (const path of ['/score/www.cnn.com', '/score/www.cnn.com/md', '/score/www.cnn.com/json']) {
      const res = await route(path, env);
      expect({
        path,
        status: res.status,
        link: res.headers.get('link'),
        type: res.headers.get('content-type'),
      }).toEqual({
        path,
        status: 301,
        link: null,
        type: null,
      });
    }
  });

  test('the site itself is served from its record, and the record names where the checks ran', async () => {
    const env = await foldedEnv();
    const res = await route('/score/cnn.com/json', env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { target: string; target_url: string };
    expect(body).toMatchObject({ target: 'cnn.com', target_url: 'https://www.cnn.com/' });
  });

  test('a record of cnn.com that records no fold leaves /score/www.cnn.com serving the www record', async () => {
    const env = await makeEnv({
      cache: {
        [await webKeyFor('https://cnn.com/', SPEC_VERSION)]: { ...FOLDED, scorecard: WEB_RECORD.scorecard },
        [await webKeyFor('https://www.cnn.com/', SPEC_VERSION)]: OWN,
      },
    });
    const res = await route('/score/www.cnn.com/json', env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { target: string }).target).toBe('www.cnn.com');
  });

  test('with no record of either host /score/www.cnn.com is the missing page', async () => {
    const env = await makeEnv();
    expect((await route('/score/www.cnn.com', env)).status).toBe(404);
  });

  test('an unreadable record of cnn.com answers 503 in all three representations without reading the www record', async () => {
    const env = await foldedEnv({ failCacheGet: true });
    for (const path of ['/score/www.cnn.com', '/score/www.cnn.com/md', '/score/www.cnn.com/json']) {
      const res = await route(path, env);
      expect({ path, status: res.status, retry: res.headers.get('retry-after') }).toEqual({
        path,
        status: 503,
        retry: '30',
      });
      expect(await res.text()).toContain('The scorecard for cnn.com could not be read');
    }
    const wwwKey = await webKeyFor('https://www.cnn.com/', SPEC_VERSION);
    expect(env._r2Gets).not.toContain(wwwKey);
  });

  test('an unreadable record of www.cnn.com, when the record of cnn.com records no fold, names www.cnn.com in the 503', async () => {
    const env = await makeEnv({
      cache: { [await webKeyFor('https://cnn.com/', SPEC_VERSION)]: { ...FOLDED, scorecard: WEB_RECORD.scorecard } },
      failCacheKeys: [await webKeyFor('https://www.cnn.com/', SPEC_VERSION)],
    });
    for (const path of ['/score/www.cnn.com', '/score/www.cnn.com/md', '/score/www.cnn.com/json']) {
      const res = await route(path, env);
      expect({ path, status: res.status }).toEqual({ path, status: 503 });
      expect(await res.text()).toContain('The scorecard for www.cnn.com could not be read');
    }
  });

  test('a run in flight for cnn.com answers the redirected JSON request with 202', async () => {
    const env = await foldedEnv({
      kvSeed: { 'inflight:web:cnn.com': JSON.stringify({ started_at: '2026-09-10T20:00:00.000Z' }) },
    });
    const redirected = await route('/score/www.cnn.com/json', env);
    expect(redirected.status).toBe(301);
    expect((await route('/score/cnn.com/json', env)).status).toBe(202);
  });
});

describe('a Worker-rendered result page carries the day its scoring ran', () => {
  const realShell = { '/_internal/score-live-shell.html': emitShellTemplate() };

  /** The day the page states in each of its three places, and the keys its twin's front matter opens with. */
  async function statedDates(path: string, env: TestEnv) {
    const html = await (await route(path, env, { accept: 'text/html' })).text();
    const twin = await (await route(`${path}/md`, env)).text();
    const script = html.match(/<script type="?application\/ld\+json"?>([\s\S]*?)<\/script>/)?.[1] ?? '{}';
    const graph = (JSON.parse(script) as { '@graph'?: Array<Record<string, unknown>> })['@graph'] ?? [];
    const block = twin.startsWith('---\n') ? twin.slice(4, twin.indexOf('\n---\n') + 1) : '';
    const front = (yaml.load(block) ?? {}) as Record<string, unknown>;
    expect(html).not.toContain('{{');
    return {
      jsonLd: graph.find((node) => node['@type'] === 'TechArticle')?.dateModified,
      meta: html.match(/<meta property="?article:modified_time"? content="?([^"\s>]+)/)?.[1],
      twin: front.dateModified,
      twinOpensWith: Object.keys(front).slice(0, 4),
    };
  }

  test.each([
    ['a website scorecard', '/score/anc.dev'],
    ['a live CLI scorecard', '/score/ouch'],
  ])("%s states its record's scoring day in JSON-LD, article:modified_time, and its twin", async (_label, path) => {
    const env = await seededEnv({ assets: realShell });
    expect(await statedDates(path, env)).toEqual({
      jsonLd: '2026-09-10',
      meta: '2026-09-10',
      twin: '2026-09-10',
      twinOpensWith: ['title', 'description', 'url', 'dateModified'],
    });
  });

  test('a record with no scoring date states none, and its JSON-LD still parses', async () => {
    const { scored_at: _dropped, ...undated } = WEB_RECORD;
    const env = await makeEnv({
      cache: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: undated },
      assets: realShell,
    });
    expect(await statedDates('/score/anc.dev', env)).toEqual({
      jsonLd: undefined,
      meta: undefined,
      twin: undefined,
      twinOpensWith: ['title', 'description', 'url', 'target'],
    });
  });
});

describe('a Worker-rendered result page states a description search engines can show whole', () => {
  const realShell = { '/_internal/score-live-shell.html': emitShellTemplate() };
  const longHost = `${'a'.repeat(63)}.${'b'.repeat(30)}.example.com`;

  const descriptionOf = (html: string) => html.match(/<meta name="?description"? content="([^"]*)"/)?.[1] ?? '';

  test('a scorecard names its target when the sentence fits', async () => {
    const env = await seededEnv({ assets: realShell });
    const html = await (await route('/score/anc.dev', env, { accept: 'text/html' })).text();
    expect(descriptionOf(html)).toMatch(/^anc\.dev scored \d+% for agent-readiness/);
  });

  test('a scorecard for a 100-character host drops the host and stays in range', async () => {
    expect(longHost.length).toBeGreaterThan(100);
    const env = await makeEnv({
      cache: { [await webKeyFor(`https://${longHost}/`, SPEC_VERSION)]: WEB_RECORD },
      assets: realShell,
    });
    const res = await route(`/score/${longHost}`, env, { accept: 'text/html' });
    expect(res.status).toBe(200);
    const description = descriptionOf(await res.text());
    expect(description).toMatch(/^Scored \d+% for agent-readiness against the agentnative web audit/);
    expect(description.length).toBeGreaterThanOrEqual(25);
    expect(description.length).toBeLessThanOrEqual(160);
  });

  test('the not-audited page for a target at the length cap states a description in range', async () => {
    const env = await makeEnv({ assets: realShell });
    const target = `${'a'.repeat(63)}.${'b'.repeat(TARGET_MAX_LENGTH - 66)}.c`;
    expect(target).toHaveLength(TARGET_MAX_LENGTH);
    const res = await route(`/score/${target}`, env, { accept: 'text/html' });
    expect(res.status).toBe(404);
    expect(descriptionOf(await res.text())).toBe(`No audit exists for ${target} yet.`);
    expect(`No audit exists for ${target} yet.`.length).toBeLessThanOrEqual(160);
  });

  test('the not-audited page for a one-character target states a description in range', async () => {
    const env = await makeEnv({ assets: realShell });
    const description = descriptionOf(await (await route('/score/x', env, { accept: 'text/html' })).text());
    expect(description).toBe('No audit exists for x yet.');
    expect(description.length).toBeGreaterThanOrEqual(25);
  });
});

describe('a Worker-rendered result page states a title that names the brand', () => {
  const realShell = { '/_internal/score-live-shell.html': emitShellTemplate() };
  const longHost = `${'a'.repeat(63)}.${'b'.repeat(30)}.example.com`;

  const headOf = (html: string) => ({
    title: html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '',
    ogTitle: html.match(/<meta property="?og:title"? content="([^"]*)"/)?.[1] ?? '',
  });

  test('a website scorecard adds the brand to <title> and leaves og:title bare', async () => {
    const env = await seededEnv({ assets: realShell });
    const head = headOf(await (await route('/score/anc.dev', env, { accept: 'text/html' })).text());
    expect(head).toEqual({
      title: 'anc.dev — Agent-Readiness Audit · agentnative',
      ogTitle: 'anc.dev — Agent-Readiness Audit',
    });
  });

  test('a CLI scorecard adds the brand to <title>', async () => {
    const env = await seededEnv({ assets: realShell });
    const head = headOf(await (await route('/score/ouch', env, { accept: 'text/html' })).text());
    expect(head.title).toBe('ouch — Agent-Native Scorecard · agentnative');
  });

  test('a 100-character host leaves the lane label out of <title> to stay within 70 characters', async () => {
    const env = await makeEnv({
      cache: { [await webKeyFor(`https://${longHost}/`, SPEC_VERSION)]: WEB_RECORD },
      assets: realShell,
    });
    const head = headOf(await (await route(`/score/${longHost}`, env, { accept: 'text/html' })).text());
    expect(head.title.length).toBeLessThanOrEqual(70);
    expect(head.title).toContain('agentnative');
    expect(head.title.startsWith(longHost.slice(0, 20))).toBe(true);
    expect(head.ogTitle).toBe(`${longHost} — Agent-Readiness Audit`);
  });

  test('the not-audited page states its own title and the brand', async () => {
    const env = await makeEnv({ assets: realShell });
    const head = headOf(await (await route('/score/nosuchtool', env, { accept: 'text/html' })).text());
    expect(head).toEqual({ title: 'Not audited yet · agentnative', ogTitle: 'Not audited yet' });
  });
});

describe('a Worker-rendered page takes its ask-an-AI heading and prompt from what it renders', () => {
  const realShell = { '/_internal/score-live-shell.html': emitShellTemplate() };
  const askAiHrefs = (html: string) =>
    [...html.matchAll(/<a href="([^"]*)"[^>]*class="ai-summary__link"/g)].map((match) => match[1]);

  test.each<[string, string, number, ReturnType<typeof laneFooter>]>([
    ['a website scorecard', '/score/anc.dev', 200, scorecardFooter('anc.dev')],
    ['a live CLI scorecard', '/score/ouch', 200, scorecardFooter('ouch')],
    ['a branch scorecard', '/score/o/r@feature', 200, scorecardFooter('o/r@feature')],
    ['the not-audited page for a website', '/score/nosuchsite.example.com', 404, laneFooter('web')],
    ['the not-audited page for a CLI tool', '/score/nosuchtool', 404, laneFooter('web')],
    ['the not-audited page for a reserved name', '/score/scoring', 404, laneFooter('web')],
    ['the refused page for a local target', '/score/localhost', 400, laneFooter('web')],
  ])('%s', async (_label, path, status, footer) => {
    const env = await seededEnv({ assets: realShell });
    const res = await route(path, env, { accept: 'text/html' });
    expect(res.status).toBe(status);
    expect(await askAiFooter(await res.text())).toEqual(footer);
  });

  test('the prompt names the canonical host on a page served from another one', async () => {
    const env = await seededEnv({ assets: realShell });
    const request = new Request('https://staging.example.workers.dev/score/ouch', {
      headers: { accept: 'text/html' },
    });
    const res = await handleResultRoute(request, env, {});
    expect(await askAiFooter(await res.text())).toEqual(scorecardFooter('ouch'));
  });

  test('a stored target holding markup and replacement characters reaches the prompt as its own text', async () => {
    const target = `it's "new" & <odd> $& {{BODY}}`;
    const env = await seededEnv({ assets: realShell, cache: { [cliKeyFor(target, SPEC_VERSION)]: CLI_RECORD } });
    const res = await route(scorePath(target), env, { accept: 'text/html' });
    expect(res.status).toBe(200);
    const html = await res.text();
    const segment = scorePath(target).slice('/score/'.length);
    expect(await askAiFooter(html)).toEqual(scorecardFooter(target, segment));
    const hrefs = askAiHrefs(html);
    expect(hrefs).toHaveLength(AI_PROVIDERS.length);
    for (const href of hrefs) expect(href).not.toMatch(/['"<>\s{}]/);
  });
});

const REVIEW_SHELL = { '/_internal/score-live-shell.html': emitShellTemplate() };
type GraphNode = Record<string, unknown>;

/** A result page's JSON-LD block as served for an HTML request, and its parsed graph. */
async function servedGraph(path: string, env: TestEnv) {
  const res = await route(path, env, { accept: 'text/html,application/xhtml+xml' });
  const html = await res.text();
  const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  const graph = (JSON.parse(block) as { '@graph': GraphNode[] })['@graph'];
  return { res, html, block, graph, reviews: graph.filter((node) => node['@type'] === 'Review') };
}

describe('star-rating markup on a Worker-rendered CLI result page', () => {
  const realShell = REVIEW_SHELL;
  const HTML = { accept: 'text/html,application/xhtml+xml' };

  const cliRecord = (badge: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    ...CLI_RECORD,
    ...extra,
    scorecard: { ...CLI_RECORD.scorecard, badge, ...((extra.scorecard as object | undefined) ?? {}) },
  });
  const envWith = (target: string, record: unknown) =>
    makeEnv({ cache: { [cliKeyFor(target, SPEC_VERSION)]: record }, assets: realShell });

  test('an on-demand page that earned the badge at 71 rates the tool 71, dated its scoring day', async () => {
    const { res, graph, reviews } = await servedGraph('/score/ouch', await envWith('ouch', CLI_RECORD));
    expect(res.headers.get('x-robots-tag')).toBeNull();
    expect(reviews).toHaveLength(1);
    const article = graph.find((node) => node['@type'] === 'TechArticle');
    expect(reviews[0]).toEqual({
      '@type': 'Review',
      itemReviewed: { '@type': 'SoftwareApplication', name: 'ouch', applicationCategory: 'DeveloperApplication' },
      reviewRating: { '@type': 'Rating', ratingValue: 71, bestRating: 100, worstRating: 0 },
      author: { '@id': 'https://anc.dev/#organization' },
      publisher: { '@id': 'https://anc.dev/#organization' },
      datePublished: article?.dateModified,
    });
    expect(article?.dateModified).toBe('2026-09-10');
  });

  test("the reviewed tool's url is the package page the page prints", async () => {
    const record = { ...CLI_RECORD, install: { pm: 'npm', package: 'ouch' } };
    const { html, reviews } = await servedGraph('/score/ouch', await envWith('ouch', record));
    expect(html).toContain('<a href="https://www.npmjs.com/package/ouch" rel="nofollow">');
    expect(((reviews[0]?.itemReviewed ?? {}) as GraphNode).url).toBe('https://www.npmjs.com/package/ouch');
  });

  test.each<[string, Record<string, unknown>]>([
    ['a record that did not earn the badge, at 60', { score_pct: 60, eligible: false }],
    ['a record marked eligible with a score below the floor', { score_pct: 60, eligible: true }],
    ['a record marked eligible with its score stored as a string', { score_pct: '85', eligible: true }],
  ])('%s carries no Review', async (_label, badge) => {
    const { reviews } = await servedGraph('/score/ouch', await envWith('ouch', cliRecord(badge)));
    expect(reviews).toEqual([]);
  });

  test("a repo's default-branch page at 90 carries one Review; the same score on another branch carries none", async () => {
    const badge = { score_pct: 90, eligible: true };
    const branchRecord = { ...BRANCH_RECORD, default_branch: 'main', scorecard: { ...BRANCH_RECORD.scorecard, badge } };
    const env = await makeEnv({
      cache: {
        [cliKeyFor('o/r@main', SPEC_VERSION)]: branchRecord,
        [cliKeyFor('o/r@feature', SPEC_VERSION)]: branchRecord,
      },
      assets: realShell,
    });
    const main = await servedGraph('/score/o/r@main', env);
    expect(main.reviews).toHaveLength(1);
    expect((main.reviews[0].reviewRating as GraphNode).ratingValue).toBe(90);
    const feature = await servedGraph('/score/o/r@feature', env);
    expect(feature.res.headers.get('x-robots-tag')).toBe('noindex');
    expect(feature.reviews).toEqual([]);
  });

  test("anc's own tools carry no Review on indexable pages: an owner/repo branch target and a tap-installed binary", async () => {
    const badge = { score_pct: 96, eligible: true };
    const xurl = await servedGraph(
      '/score/brettdavies/xurl-rs@main',
      await envWith('brettdavies/xurl-rs@main', {
        ...BRANCH_RECORD,
        default_branch: 'main',
        scorecard: { ...BRANCH_RECORD.scorecard, badge },
      }),
    );
    expect(xurl.res.headers.get('x-robots-tag')).toBeNull();
    expect(xurl.reviews).toEqual([]);
    const bird = await servedGraph(
      '/score/bird',
      await envWith('bird', {
        ...cliRecord({ score_pct: 90, eligible: true }),
        install: { pm: 'brew', package: 'brettdavies/tap/bird' },
      }),
    );
    expect(bird.res.headers.get('x-robots-tag')).toBeNull();
    expect(bird.reviews).toEqual([]);
  });

  test('a tool name that spells a closing script tag cannot end the JSON-LD block, and reads back unchanged', async () => {
    const name = 'ouch</script><script>alert(1)</script>';
    const record = {
      ...CLI_RECORD,
      scorecard: { ...CLI_RECORD.scorecard, tool: { ...CLI_RECORD.scorecard.tool, name } },
    };
    const { block, reviews } = await servedGraph('/score/ouch', await envWith('ouch', record));
    expect(block.toLowerCase()).not.toContain('</script');
    expect(((reviews[0]?.itemReviewed ?? {}) as GraphNode).name).toBe(name);
  });

  test('a tool name holding a dollar sequence is written literally', async () => {
    const name = 'ouch$&tool';
    const record = {
      ...CLI_RECORD,
      scorecard: { ...CLI_RECORD.scorecard, tool: { ...CLI_RECORD.scorecard.tool, name } },
    };
    const { reviews } = await servedGraph('/score/ouch', await envWith('ouch', record));
    expect(((reviews[0]?.itemReviewed ?? {}) as GraphNode).name).toBe(name);
  });

  test('the not-audited page carries no Review and no placeholder; the twin and JSON carry no Review', async () => {
    const env = await envWith('ouch', CLI_RECORD);
    const missing = await route('/score/nosuchtool', env, HTML);
    expect(missing.status).toBe(404);
    const missingHtml = await missing.text();
    expect(missingHtml).not.toContain('"Review"');
    expect(missingHtml).not.toContain('{{');
    for (const pinned of ['md', 'json']) {
      expect(await (await route(`/score/ouch/${pinned}`, env)).text()).not.toContain('"Review"');
    }
    expect((await servedGraph('/score/ouch', env)).html).not.toContain('{{');
  });
});

describe('star-rating markup on a Worker-rendered website result page', () => {
  const row = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
    id,
    status,
    label: id,
    result: status,
    evidence: status,
    ...extra,
  });
  const OPENAPI_PASSED = [row('llms-txt', 'pass'), row('openapi', 'pass')];
  const MCP_PASSED = [row('llms-txt', 'pass'), row('mcp-initialize', 'pass')];

  async function webEnv(entries: Array<[string, Record<string, unknown>]>, overrides: Overrides = {}) {
    const cache: Record<string, unknown> = {};
    for (const [host, scorecard] of entries) {
      cache[await webKeyFor(`https://${host}/`, SPEC_VERSION)] = {
        ...WEB_RECORD,
        target_url: `https://${host}/`,
        scorecard: { target_url: `https://${host}/`, ...scorecard },
      };
    }
    return makeEnv({ ...overrides, cache, assets: { ...REVIEW_SHELL, ...(overrides.assets ?? {}) } });
  }
  const scored = (relative: unknown, results: unknown[]) => ({ score: { relative, global: 30 }, results });

  test('an on-demand site at 70 whose OpenAPI row passed is rated 70 as a WebApplication; at 69 it is noindex and unrated', async () => {
    const env = await webEnv([
      ['app.example', scored(70, OPENAPI_PASSED)],
      ['low.example', scored(69, OPENAPI_PASSED)],
    ]);
    const at70 = await servedGraph('/score/app.example', env);
    expect(at70.res.headers.get('x-robots-tag')).toBeNull();
    const article = at70.graph.find((node) => node['@type'] === 'TechArticle');
    expect(at70.reviews).toEqual([
      {
        '@type': 'Review',
        itemReviewed: { '@type': 'WebApplication', name: 'app.example', url: 'https://app.example/' },
        reviewRating: { '@type': 'Rating', ratingValue: 70, bestRating: 100, worstRating: 0 },
        author: { '@id': 'https://anc.dev/#organization' },
        publisher: { '@id': 'https://anc.dev/#organization' },
        datePublished: article?.dateModified,
      },
    ]);
    const at69 = await servedGraph('/score/low.example', env);
    expect(at69.res.headers.get('x-robots-tag')).toBe('noindex');
    expect(at69.reviews).toEqual([]);
  });

  test('a seeded site at 70 whose MCP handshake passed is rated under its seed name; at 69 it stays indexable and unrated', async () => {
    const at70 = await servedGraph('/score/seeded.dev', await webEnv([['seeded.dev', scored(70, MCP_PASSED)]]));
    expect(at70.reviews).toHaveLength(1);
    expect(at70.reviews[0].itemReviewed).toEqual({
      '@type': 'WebApplication',
      name: 'Seeded',
      url: 'https://seeded.dev/',
    });
    const at69 = await servedGraph('/score/seeded.dev', await webEnv([['seeded.dev', scored(69, MCP_PASSED)]]));
    expect(at69.res.headers.get('x-robots-tag')).toBeNull();
    expect(at69.reviews).toEqual([]);
  });

  test('a seeded site at 85 with no API, MCP server, or sign-in found carries no Review', async () => {
    const unmet = { na_reason: 'antecedent-unmet' };
    const results = [
      row('llms-txt', 'pass'),
      row('openapi', 'n_a', unmet),
      row('mcp-initialize', 'n_a', unmet),
      row('oauth-discovery', 'n_a', unmet),
    ];
    const page = await servedGraph('/score/seeded.dev', await webEnv([['seeded.dev', scored(85, results)]]));
    expect(page.res.headers.get('x-robots-tag')).toBeNull();
    expect(page.reviews).toEqual([]);
  });

  test('a site at 90 whose only applied MCP-category row is webmcp carries no Review', async () => {
    const results = [row('webmcp', 'pass'), row('mcp-initialize', 'n_a', { na_reason: 'antecedent-unmet' })];
    const page = await servedGraph('/score/content.example', await webEnv([['content.example', scored(90, results)]]));
    expect(page.res.headers.get('x-robots-tag')).toBeNull();
    expect(page.reviews).toEqual([]);
  });

  test('when the registry fails to load, an app-surface site at 90 still renders and carries no Review', async () => {
    const env = await webEnv([['app.example', scored(90, OPENAPI_PASSED)]], {
      assets: { '/_internal/web-audit-registry.json': undefined as unknown as string },
    });
    const page = await servedGraph('/score/app.example', env);
    expect(page.res.status).toBe(200);
    expect(page.reviews).toEqual([]);
  });

  test('a site at 80 whose MCP endpoint requires sign-in is rated through its auth rows', async () => {
    const results = [row('mcp-initialize', 'n_a', { na_reason: 'auth-required' }), row('oauth-discovery', 'pass')];
    const page = await servedGraph('/score/signin.example', await webEnv([['signin.example', scored(80, results)]]));
    expect(page.reviews).toHaveLength(1);
  });

  test('a site at 80 whose only app-surface row has an id the live registry no longer carries carries no Review', async () => {
    const results = [row('llms-txt', 'pass'), row('openapi-retired', 'pass')];
    const page = await servedGraph('/score/old.example', await webEnv([['old.example', scored(80, results)]]));
    expect(page.res.headers.get('x-robots-tag')).toBeNull();
    expect(page.reviews).toEqual([]);
  });

  test("anc's own zone carries no Review: anc.dev at 100, and www.anc.dev rendered as its own page at 96", async () => {
    const env = await webEnv([
      ['anc.dev', scored(100, OPENAPI_PASSED)],
      ['www.anc.dev', scored(96, OPENAPI_PASSED)],
    ]);
    for (const host of ['anc.dev', 'www.anc.dev']) {
      const page = await servedGraph(`/score/${host}`, env);
      expect({ host, status: page.res.status, robots: page.res.headers.get('x-robots-tag') }).toEqual({
        host,
        status: 200,
        robots: null,
      });
      expect(page.reviews).toEqual([]);
    }
  });

  test("anc's own zone on a non-default port carries no Review on its indexable page", async () => {
    const env = await webEnv([['anc.dev:8443', scored(100, OPENAPI_PASSED)]]);
    const page = await servedGraph('/score/anc.dev:8443', env);
    expect({ status: page.res.status, robots: page.res.headers.get('x-robots-tag') }).toEqual({
      status: 200,
      robots: null,
    });
    expect(page.reviews).toEqual([]);
  });

  test('the rating is the relative score the page prints, never score_pct; a relative stored as a string rates nothing', async () => {
    const env = await webEnv([
      ['rel.example', { score: { relative: 82, global: 64 }, score_pct: 64, results: OPENAPI_PASSED }],
      ['str.example', { score: { relative: '95', global: 64 }, score_pct: 95, results: OPENAPI_PASSED }],
    ]);
    const rel = await servedGraph('/score/rel.example', env);
    expect(rel.html).toContain('data-site-score="82"');
    expect((rel.reviews[0]?.reviewRating as GraphNode | undefined)?.ratingValue).toBe(82);
    expect((await servedGraph('/score/str.example', env)).reviews).toEqual([]);
  });

  test('the twin and the JSON of a rated site carry no Review', async () => {
    const env = await webEnv([['app.example', scored(90, OPENAPI_PASSED)]]);
    expect((await servedGraph('/score/app.example', env)).reviews).toHaveLength(1);
    for (const pinned of ['md', 'json']) {
      expect(await (await route(`/score/app.example/${pinned}`, env)).text()).not.toContain('"Review"');
    }
  });
});
