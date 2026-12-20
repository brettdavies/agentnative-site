// Agent-readiness discovery: cross-surface drift gates, build smoke tests,
// and Worker red-team coverage for every endpoint touched by the
// isitagentready remediation (MCP descriptor aliases, api-catalog,
// agent-skills index, auth.md, webmcp.js).
//
// Complements tests/build-discovery-emit.test.ts (emit shape) and
// tests/worker-mcp-dispatch.test.ts (GET /mcp returns 405).

import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emitShell } from '../src/build/shell.mjs';
import { AUDIT_PATH } from '../src/shared/audit-routes';
import { MCP_DISCOVERY_DOCUMENTS } from '../src/shared/mcp-discovery';
import { MUSE_CHALLENGE_PATH } from '../src/shared/muse-challenge';
import { OPENAI_APPS_CHALLENGE_PATH } from '../src/shared/openai-apps-challenge';
import { WEBMCP_SCRIPT } from '../src/shared/webmcp-script';
import worker from '../src/worker/index';
import { MCP_DESCRIPTOR_ALIAS_PATHS, MCP_DESCRIPTOR_CANONICAL_PATH } from '../src/worker/mcp/descriptor-paths';
import { distAssetsEnv, requireDistBuild } from './helpers/dist';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const DIST_DIR = join(REPO_ROOT, 'dist');

const MCP_DESCRIPTOR_ALIASES = [...MCP_DESCRIPTOR_ALIAS_PATHS];

const FIXTURE_MCP_SEED = JSON.stringify({
  mcp_endpoint: 'https://anc.dev/mcp',
  version: '1.0',
  protocolVersion: '2025-06-18',
  documentation: 'https://anc.dev/mcp-skill.md',
  url: 'https://anc.dev/mcp',
  transport: { type: 'streamable-http', endpoint: 'https://anc.dev/mcp' },
  authentication: { required: false, schemes: [], documentation: 'https://anc.dev/auth.md' },
});

const FIXTURE_SERVER_CARD_SEED = JSON.stringify({
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: 'dev.anc/anc',
  version: '0.1.0',
  description: 'fixture',
  remotes: [{ type: 'streamable-http', url: 'https://anc.dev/mcp' }],
});

const FIXTURE_ARD_MANIFEST = JSON.stringify({
  specVersion: '1.0',
  entries: [
    {
      identifier: 'urn:air:anc.dev:mcp:anc',
      displayName: 'fixture',
      type: 'application/mcp-server-card+json',
      url: 'https://anc.dev/mcp/server-card',
    },
  ],
});

const FIXTURE_API_CATALOG = JSON.stringify({
  linkset: [
    {
      anchor: 'https://anc.dev/mcp',
      'service-desc': [
        { href: 'https://anc.dev/.well-known/mcp/server-card.json', type: 'application/json' },
        { href: 'https://anc.dev/mcp/server-card', type: 'application/mcp-server-card+json' },
      ],
      ard: [{ href: 'https://anc.dev/.well-known/ard.json', type: 'application/ai-catalog+json' }],
      'service-doc': [{ href: 'https://anc.dev/mcp-skill' }],
    },
  ],
});

const FIXTURE_AUTH_MD = `# auth.md - anc.dev agent authentication

No authentication required.
`;

const FIXTURE_AGENT_SKILLS = JSON.stringify({
  $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
  skills: [{ name: 'anc-mcp', type: 'skill-md', url: 'https://anc.dev/mcp-skill.md', digest: 'sha256:abc' }],
});

function req(url: string, init: RequestInit = {}): Request {
  return new Request(url, init);
}

function makeEnv(bodyByPath: Record<string, string> = {}) {
  const defaults: Record<string, string> = {
    '/_internal/mcp-server-card.json': FIXTURE_MCP_SEED,
    '/_internal/mcp-server-card-sep2127.json': FIXTURE_SERVER_CARD_SEED,
    '/.well-known/ard.json': FIXTURE_ARD_MANIFEST,
    '/.well-known/api-catalog': FIXTURE_API_CATALOG,
    '/.well-known/agent-skills/index.json': FIXTURE_AGENT_SKILLS,
    '/auth.md': FIXTURE_AUTH_MD,
  };
  const merged = { ...defaults, ...bodyByPath };

  return {
    ASSETS: {
      async fetch(request: Request | string): Promise<Response> {
        const url = typeof request === 'string' ? request : request.url;
        const path = new URL(url).pathname;
        const body = merged[path];
        if (body === undefined) {
          return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
        }
        return new Response(body, {
          status: 200,
          headers: { 'X-Echo-Path': path },
        });
      },
    } as unknown as Fetcher,
  };
}

// ---------------------------------------------------------------------------
// Built dist/ — cross-surface drift + webmcp smoke
// ---------------------------------------------------------------------------

describe('agent-readiness cross-surface drift (built dist/)', () => {
  test('api-catalog service-desc href matches the SEP-1649 canonical MCP path', async () => {
    const catalog = JSON.parse(await readFile(join(DIST_DIR, '.well-known', 'api-catalog'), 'utf8')) as {
      linkset: Array<{ 'service-desc': Array<{ href: string }> }>;
    };
    expect(catalog.linkset[0]['service-desc'][0].href).toBe(`https://anc.dev${MCP_DESCRIPTOR_CANONICAL_PATH}`);
  });

  test('auth.md names the canonical server-card path and pointer aliases', async () => {
    const raw = await readFile(join(DIST_DIR, 'auth.md'), 'utf8');
    expect(raw).toContain(MCP_DESCRIPTOR_CANONICAL_PATH);
    expect(raw).toContain('/.well-known/mcp');
    expect(raw).toContain('/mcp.json');
    expect(raw).toContain('/.well-known/api-catalog');
  });

  test('llms.txt Programmatic access section points at the canonical server-card path', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    expect(llms).toContain(`https://anc.dev${MCP_DESCRIPTOR_CANONICAL_PATH}`);
  });

  test('api-catalog links every discovery document under its relation, in list order', async () => {
    const catalog = JSON.parse(await readFile(join(DIST_DIR, '.well-known', 'api-catalog'), 'utf8')) as {
      linkset: Array<Record<string, Array<{ href: string; type?: string }>>>;
    };
    const context = catalog.linkset[0];
    for (const rel of new Set(MCP_DISCOVERY_DOCUMENTS.map((d) => d.rel))) {
      expect(context[rel]).toEqual(
        MCP_DISCOVERY_DOCUMENTS.filter((d) => d.rel === rel).map((d) => ({
          href: `https://anc.dev${d.path}`,
          type: d.type,
        })),
      );
    }
    expect(context.ard).toEqual([
      { href: 'https://anc.dev/.well-known/ard.json', type: 'application/ai-catalog+json' },
    ]);
    expect(context).not.toHaveProperty('ai-catalog');
  });

  test('llms.txt Programmatic access lists every discovery document, in list order', async () => {
    const llms = await readFile(join(DIST_DIR, 'llms.txt'), 'utf8');
    const section = llms.slice(llms.indexOf('## Programmatic access'), llms.indexOf('## Guides'));
    const lines = MCP_DISCOVERY_DOCUMENTS.map((d) => `- [${d.label}](https://anc.dev${d.path})`);
    const positions = lines.map((line) => section.indexOf(line));
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(section).toContain('- [MCP server card (SEP-2127)](https://anc.dev/mcp/server-card)');
    expect(section).toContain('- [ARD manifest](https://anc.dev/.well-known/ard.json)');
    expect(section).toContain(
      '- [MCP server (streamable HTTP)](https://anc.dev/mcp-docs.md): `POST https://anc.dev/mcp`',
    );
    expect(section).not.toContain('](https://anc.dev/mcp)');
    expect(section).toContain('Endpoint description: [MCP endpoint docs](https://anc.dev/mcp-docs.md)');
  });

  test('auth.md lists every discovery document, in list order', async () => {
    const raw = await readFile(join(DIST_DIR, 'auth.md'), 'utf8');
    const lines = MCP_DISCOVERY_DOCUMENTS.map((d) => `- ${d.label}: \`https://anc.dev${d.path}\`.`);
    const positions = lines.map((line) => raw.indexOf(line));
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test('the built homepage head links every discovery document', async () => {
    const html = await readFile(join(DIST_DIR, 'index.html'), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    // The minifier drops the void element's closing slash.
    for (const d of MCP_DISCOVERY_DOCUMENTS) {
      expect(head).toContain(`<link rel="${d.rel}" type="${d.type}" href="${d.path}" title="${d.label}">`);
    }
  });

  test('the MCP content pages and their markdown twins name every discovery document', async () => {
    // A path ends where no path character follows, so /mcp/server-card is
    // not found inside /.well-known/mcp/server-card.json.
    const names = (text: string, path: string): boolean =>
      new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w/-]|\\.\\w)`).test(text);
    for (const page of ['mcp-docs', 'mcp-skill']) {
      const source = await readFile(join(REPO_ROOT, 'content', `${page}.md`), 'utf8');
      const twin = await readFile(join(DIST_DIR, `${page}.md`), 'utf8');
      for (const d of MCP_DISCOVERY_DOCUMENTS) {
        expect({ page, path: d.path, source: names(source, d.path), twin: names(twin, d.path) }).toEqual({
          page,
          path: d.path,
          source: true,
          twin: true,
        });
      }
    }
  });

  test('/mcp-docs lists the discovery documents in list order, SEP-1649 card first', async () => {
    const source = await readFile(join(REPO_ROOT, 'content', 'mcp-docs.md'), 'utf8');
    const positions = MCP_DISCOVERY_DOCUMENTS.map((d) => source.indexOf(`](${d.path})`));
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test('shell HTML pages load /js/webmcp.js on the entry and spec surfaces', async () => {
    for (const page of ['index.html', 'audit.html', 'mcp-docs.html', 'p1.html']) {
      const html = await readFile(join(DIST_DIR, page), 'utf8');
      expect(html).toContain(WEBMCP_SCRIPT);
    }
    const workerShell = await readFile(join(DIST_DIR, '_internal', 'score-live-shell.html'), 'utf8');
    expect(workerShell).not.toContain(WEBMCP_SCRIPT);
    const about = await readFile(join(DIST_DIR, 'about.html'), 'utf8');
    expect(about).not.toContain(WEBMCP_SCRIPT);
    const scorecard = await readFile(join(DIST_DIR, 'score', 'curl.html'), 'utf8');
    expect(scorecard).not.toContain(WEBMCP_SCRIPT);
  });
});

describe('webmcp.js (built dist/)', () => {
  test('bundle exists and registers site navigation tools', async () => {
    const js = await readFile(join(DIST_DIR, 'js', 'webmcp.js'), 'utf8');
    expect(js.length).toBeGreaterThan(100);
    expect(js).toContain('get_principle_url');
    expect(js).toContain('navigator.modelContext');
    expect(js).toContain('document.modelContext');
    expect(js.indexOf('registerTool')).toBeLessThan(js.indexOf('provideContext'));
  });
});

// ---------------------------------------------------------------------------
// Worker — MCP descriptor alias equivalence + red-team
// ---------------------------------------------------------------------------

describe('MCP descriptor aliases — 301 to the canonical (R9)', () => {
  test('every alias path 301s to the canonical server-card path on its own origin', async () => {
    const env = makeEnv();
    const origin = 'https://staging.example';
    for (const path of MCP_DESCRIPTOR_ALIASES) {
      const res = await worker.fetch(req(`${origin}${path}`), env, {} as ExecutionContext);
      expect(res.status).toBe(301);
      expect(res.headers.get('Location')).toBe(`${origin}${MCP_DESCRIPTOR_CANONICAL_PATH}`);
    }
  });

  test('the canonical path is not an alias: it serves the card body directly', async () => {
    const env = makeEnv();
    expect(MCP_DESCRIPTOR_ALIAS_PATHS.has(MCP_DESCRIPTOR_CANONICAL_PATH)).toBe(false);
    const res = await worker.fetch(req(`https://anc.dev${MCP_DESCRIPTOR_CANONICAL_PATH}`), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
  });

  test('canonical path stamps application/json, CORS, and cacheable Cache-Control', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req(`https://anc.dev${MCP_DESCRIPTOR_CANONICAL_PATH}`), env, {} as ExecutionContext);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const cc = res.headers.get('Cache-Control') ?? '';
    expect(cc).toContain('max-age=300');
    expect(cc).not.toContain('no-store');
  });

  for (const path of MCP_DESCRIPTOR_ALIASES) {
    test(`${path} — non-GET returns 405 Allow: GET, HEAD`, async () => {
      const env = makeEnv();
      const res = await worker.fetch(req(`https://anc.dev${path}`, { method: 'POST' }), env, {} as ExecutionContext);
      expect(res.status).toBe(405);
      expect(res.headers.get('Allow')).toBe('GET, HEAD');
    });
  }

  for (const path of MCP_DESCRIPTOR_ALIASES) {
    test(`${path} — Accept: text/markdown still 301s (intercept bypasses CN rewrite)`, async () => {
      const env = makeEnv();
      const res = await worker.fetch(
        req(`https://anc.dev${path}`, { headers: { accept: 'text/markdown' } }),
        env,
        {} as ExecutionContext,
      );
      expect(res.status).toBe(301);
      expect(res.headers.get('Location')).toBe(`https://anc.dev${MCP_DESCRIPTOR_CANONICAL_PATH}`);
    });
  }

  test('Accept typo (application/jso) on canonical path still returns JSON body', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req(`https://anc.dev${MCP_DESCRIPTOR_CANONICAL_PATH}`, { headers: { accept: 'application/jso' } }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
  });

  test('path typo /.well-known/mcp/server-card.JSON is not an alias (404)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/mcp/server-card.JSON'),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(404);
  });

  test('seed asset /_internal/mcp-server-card.json is not publicly reachable', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/_internal/mcp-server-card.json'), env, {} as ExecutionContext);
    expect(res.status).toBe(404);
  });

  test('missing seed returns 503 instead of an unhandled exception', async () => {
    const noSeedEnv = {
      ASSETS: {
        async fetch(): Promise<Response> {
          return new Response('not found', { status: 404 });
        },
      } as unknown as Fetcher,
    };
    const res = await worker.fetch(
      req(`https://anc.dev${MCP_DESCRIPTOR_CANONICAL_PATH}`),
      noSeedEnv,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('unavailable');
  });

  test('authentication.documentation rewrites to the inbound origin', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req('https://staging.example/.well-known/mcp/server-card.json'),
      env,
      {} as ExecutionContext,
    );
    const body = JSON.parse(await res.text()) as {
      authentication: { documentation: string };
    };
    expect(body.authentication.documentation).toBe('https://staging.example/auth.md');
  });
});

// ---------------------------------------------------------------------------
// Worker: SEP-2127 server card and ARD manifest
// ---------------------------------------------------------------------------

describe('SEP-2127 server card and ARD manifest: worker red-team', () => {
  test('GET /mcp/server-card serves the card media type, CORS-open and cacheable', async () => {
    const res = await worker.fetch(req('https://anc.dev/mcp/server-card'), makeEnv(), {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/mcp-server-card+json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Cache-Control') ?? '').toContain('max-age=300');
  });

  test('the served card names the website and icons on the origin it was requested from', async () => {
    const res = await worker.fetch(req('https://staging.example/mcp/server-card'), makeEnv(), {} as ExecutionContext);
    const card = JSON.parse(await res.text()) as { websiteUrl: string; icons: unknown };
    expect(card.websiteUrl).toBe('https://staging.example/mcp-skill');
    expect(card.icons).toEqual([
      { src: 'https://staging.example/logo-512.png', mimeType: 'image/png', sizes: ['512x512'] },
      { src: 'https://staging.example/apple-touch-icon-180.png', mimeType: 'image/png', sizes: ['180x180'] },
      { src: 'https://staging.example/logo.svg', mimeType: 'image/svg+xml', sizes: ['any'] },
    ]);
  });

  test('a markdown Accept on /mcp/server-card still gets the card', async () => {
    const res = await worker.fetch(
      req('https://anc.dev/mcp/server-card', { headers: { accept: 'text/markdown' } }),
      makeEnv(),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/mcp-server-card+json; charset=utf-8');
  });

  test('a non-GET on /mcp/server-card returns 405 Allow: GET, HEAD', async () => {
    const res = await worker.fetch(
      req('https://anc.dev/mcp/server-card', { method: 'POST' }),
      makeEnv(),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('GET, HEAD');
  });

  test('a malformed card seed returns 503 instead of an unhandled exception', async () => {
    const res = await worker.fetch(
      req('https://anc.dev/mcp/server-card'),
      makeEnv({ '/_internal/mcp-server-card-sep2127.json': 'not json' }),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('unavailable');
  });

  test('GET /.well-known/ard.json serves the manifest media type ARD names, CORS-open and noindex', async () => {
    const res = await worker.fetch(req('https://anc.dev/.well-known/ard.json'), makeEnv(), {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/ai-catalog+json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    const manifest = JSON.parse(await res.text()) as { entries: Array<{ url: string }> };
    expect(manifest.entries[0].url).toBe('https://anc.dev/mcp/server-card');
  });

  test('a non-GET on the ARD manifest returns 405 Allow: GET, HEAD', async () => {
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/ard.json', { method: 'POST' }),
      makeEnv(),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('GET, HEAD');
  });

  test("ARD's predecessor path 301s to the manifest on the request's origin and serves no body", async () => {
    const res = await worker.fetch(
      req('https://staging.example/.well-known/ai-catalog.json'),
      makeEnv(),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('https://staging.example/.well-known/ard.json');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await res.text()).toBe('');
  });

  test("a non-GET on ARD's predecessor path returns 405 Allow: GET, HEAD", async () => {
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/ai-catalog.json', { method: 'POST' }),
      makeEnv(),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('GET, HEAD');
  });

  test('a missing ARD manifest seed returns 503 instead of an unhandled exception', async () => {
    const noSeedEnv = {
      ASSETS: {
        async fetch(): Promise<Response> {
          return new Response('not found', { status: 404 });
        },
      } as unknown as Fetcher,
    };
    const res = await worker.fetch(req('https://anc.dev/.well-known/ard.json'), noSeedEnv, {} as ExecutionContext);
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('unavailable');
  });

  test('a malformed ARD manifest seed returns 503 instead of an unhandled exception', async () => {
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/ard.json'),
      makeEnv({ '/.well-known/ard.json': 'not json' }),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('unavailable');
  });
});

// ---------------------------------------------------------------------------
// Worker — api-catalog
// ---------------------------------------------------------------------------

describe('/.well-known/api-catalog — worker red-team', () => {
  test('GET stamps application/linkset+json and rewrites linkset URLs to the inbound origin', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://staging.example/.well-known/api-catalog'), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/linkset+json; charset=utf-8');
    const body = JSON.parse(await res.text()) as {
      linkset: Array<{ anchor: string; 'service-desc': Array<{ href: string }> }>;
    };
    expect(body.linkset[0].anchor).toBe('https://staging.example/mcp');
    expect(body.linkset[0]['service-desc'][0].href).toBe('https://staging.example/.well-known/mcp/server-card.json');
  });

  test('each linked document keeps its own path when the hrefs move to the inbound origin', async () => {
    const res = await worker.fetch(
      req('https://staging.example/.well-known/api-catalog'),
      makeEnv(),
      {} as ExecutionContext,
    );
    const body = JSON.parse(await res.text()) as {
      linkset: Array<Record<string, Array<{ href: string; type?: string }>>>;
    };
    expect(body.linkset[0]['service-desc']).toEqual([
      { href: 'https://staging.example/.well-known/mcp/server-card.json', type: 'application/json' },
      { href: 'https://staging.example/mcp/server-card', type: 'application/mcp-server-card+json' },
    ]);
    expect(body.linkset[0].ard).toEqual([
      { href: 'https://staging.example/.well-known/ard.json', type: 'application/ai-catalog+json' },
    ]);
    expect(body.linkset[0]['service-doc']).toEqual([{ href: 'https://staging.example/mcp-skill' }]);
  });

  test('POST does not receive the linkset+json content-type stamp (GET-only intercept)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/api-catalog', { method: 'POST' }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('GET, HEAD');
  });

  test('Accept: text/markdown still returns linkset+json (GET intercept precedes CN rewrite)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/api-catalog', { headers: { accept: 'text/markdown' } }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/linkset+json; charset=utf-8');
    const body = JSON.parse(await res.text()) as { linkset: Array<{ anchor: string }> };
    expect(body.linkset[0].anchor).toBe('https://anc.dev/mcp');
  });
});

// ---------------------------------------------------------------------------
// Worker — OpenAI domain-verification challenge
// ---------------------------------------------------------------------------

describe('/.well-known/openai-apps-challenge (built dist/)', () => {
  test('a python-requests GET with no Accept answers 200 text/plain with the bare token', async () => {
    requireDistBuild(DIST_DIR);
    const token = (await readFile(join(REPO_ROOT, 'public', OPENAI_APPS_CHALLENGE_PATH), 'utf8')).trim();
    expect(token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    const res = await worker.fetch(
      req(`https://anc.dev${OPENAI_APPS_CHALLENGE_PATH}`, { headers: { 'user-agent': 'python-requests/2.32.3' } }),
      distAssetsEnv(DIST_DIR),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await res.text()).toBe(token);
  });
});

describe('/.well-known/manufact-verification.txt (built dist/)', () => {
  test('a GET with no Accept answers 200 with the verification line as its whole body', async () => {
    requireDistBuild(DIST_DIR);
    const path = '/.well-known/manufact-verification.txt';
    const line = await readFile(join(REPO_ROOT, 'public', path), 'utf8');
    expect(line).toMatch(/^manufact-verification=[0-9a-f]{40}$/);
    const res = await worker.fetch(req(`https://anc.dev${path}`), distAssetsEnv(DIST_DIR), {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(line);
  });
});

describe('/.well-known/muse-challenge/<token> (built dist/)', () => {
  test('a GET answers 200 text/plain with the challenge line as its whole body, whatever the Accept', async () => {
    requireDistBuild(DIST_DIR);
    const line = await readFile(join(REPO_ROOT, 'public', MUSE_CHALLENGE_PATH), 'utf8');
    expect(line).toMatch(/^muse-challenge=[0-9a-f]{64}$/);
    for (const accept of [undefined, 'text/markdown', 'text/html']) {
      const res = await worker.fetch(
        req(`https://anc.dev${MUSE_CHALLENGE_PATH}`, { headers: accept ? { accept } : {} }),
        distAssetsEnv(DIST_DIR),
        {} as ExecutionContext,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
      expect(await res.text()).toBe(line);
    }
  });
});

// ---------------------------------------------------------------------------
// Worker — OAuth metadata paths
// ---------------------------------------------------------------------------

describe('OAuth metadata paths (built dist/)', () => {
  const PAIRS = [
    { method: 'GET', path: '/.well-known/oauth-protected-resource', unknown: '/.well-known/no-such-document' },
    { method: 'GET', path: '/.well-known/oauth-authorization-server', unknown: '/.well-known/no-such-document' },
    { method: 'GET', path: '/.well-known/jwks.json', unknown: '/.well-known/no-such-document.json' },
    { method: 'POST', path: '/oauth2/token', unknown: '/no-such-path' },
  ] as const;

  test("anc.dev's MCP server needs no sign-in, so each OAuth metadata path answers as an unknown path", async () => {
    requireDistBuild(DIST_DIR);
    const env = distAssetsEnv(DIST_DIR);
    const answer = async (method: string, path: string, accept: string) => {
      const res = await worker.fetch(
        req(`https://anc.dev${path}`, { method, headers: { accept } }),
        env,
        {} as ExecutionContext,
      );
      return { status: res.status, contentType: res.headers.get('content-type'), body: await res.text() };
    };
    for (const { method, path, unknown } of PAIRS) {
      for (const accept of ['text/html', 'text/markdown']) {
        const expected = await answer(method, unknown, accept);
        expect(expected.status).toBe(404);
        expect({ request: `${method} ${path} (${accept})`, ...(await answer(method, path, accept)) }).toEqual({
          request: `${method} ${path} (${accept})`,
          ...expected,
        });
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Worker — static JSON + auth.md content negotiation
// ---------------------------------------------------------------------------

describe('static discovery JSON — worker red-team', () => {
  test('GET /.well-known/agent-skills/index.json returns JSON with CORS', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/agent-skills/index.json'),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('auth.md — worker content negotiation', () => {
  test('GET /auth.md serves markdown with noindex', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/auth.md'), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(await res.text()).toContain('auth.md');
  });

  test('GET /auth with Accept: text/markdown rewrites to /auth.md', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req('https://anc.dev/auth', { headers: { accept: 'text/markdown' } }),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('X-Echo-Path')).toBe('/auth.md');
  });
});

// ---------------------------------------------------------------------------
// Site shell + homepage — MCP prose and link drift gates
// ---------------------------------------------------------------------------

function sampleShellHtml(): string {
  return emitShell({
    title: 'The agent-native CLI standard',
    description: 'Fixture page for shell MCP link drift gates.',
    canonicalPath: '/',
    bodyHtml: '<article>body</article>',
    themeInitJs: '/* theme init */',
    isIndex: true,
    baseUrl: undefined,
  });
}

describe('site shell MCP discoverability (emitShell)', () => {
  test('head alternate + describedby point at the SEP-1649 canonical server card', () => {
    const html = sampleShellHtml();
    expect(html).toContain(
      '<link rel="alternate" type="application/json" href="/.well-known/mcp/server-card.json" title="MCP server card" />',
    );
    expect(html).toContain('<link rel="describedby" href="/.well-known/mcp/server-card.json" />');
    // Retired U6-only pointer must not return as the sole JSON alternate.
    expect(html).not.toContain('href="/.well-known/mcp" title="MCP server descriptor"');
    expect(html).not.toMatch(/rel="describedby" href="\/\.well-known\/mcp" \/>/);
  });

  test('head links every discovery document with its relation and media type, SEP-1649 card first', () => {
    const html = sampleShellHtml();
    const tags = [
      '<link rel="service-desc" type="application/json" href="/.well-known/mcp/server-card.json" title="MCP server card (SEP-1649)" />',
      '<link rel="service-desc" type="application/mcp-server-card+json" href="/mcp/server-card" title="MCP server card (SEP-2127)" />',
      '<link rel="ard" type="application/ai-catalog+json" href="/.well-known/ard.json" title="ARD manifest" />',
    ];
    const positions = tags.map((tag) => html.indexOf(tag));
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(html.indexOf('</head>')).toBeGreaterThan(positions[2] ?? Number.POSITIVE_INFINITY);
  });

  test('rel=mcp advertises the streamable-HTTP endpoint', () => {
    const html = sampleShellHtml();
    expect(html).toContain('<link rel="mcp" href="/mcp" />');
  });

  // GET /mcp answers 405, so a crawler that follows an anchor to it records an
  // error. The entry list names the endpoint as code and links its description.
  test('the entry list names /mcp as code and links the endpoint docs instead', () => {
    const html = sampleShellHtml();
    expect(html).toContain('<li><code>/mcp</code> (Streamable-HTTP MCP endpoint (POST))</li>');
    expect(html).toContain('<li><a href="/mcp-docs">/mcp-docs</a> (MCP endpoint docs)</li>');
    expect(html).not.toMatch(/<a href="\/mcp">/);
  });

  test('JSON-LD SoftwareApplication entry names the MCP server at /mcp', () => {
    const html = sampleShellHtml();
    expect(html).toContain('"@id":"https://anc.dev/#mcp-server"');
    expect(html).toContain('"url":"https://anc.dev/mcp"');
    expect(html).toContain('"documentation":"https://anc.dev/mcp-skill"');
  });

  test('footer MCP link targets the client integration guide', () => {
    const html = sampleShellHtml();
    expect(html).toContain('<a href="/mcp-skill">MCP</a>');
  });
});

describe('homepage MCP prose (built dist/)', () => {
  test('use-note names the /mcp endpoint as code and links the docs and the /mcp-skill guide', async () => {
    const html = await readFile(join(DIST_DIR, 'index.html'), 'utf8');
    const useIt = html.match(/<p class="use-note">[\s\S]*?<\/p>/)?.[0] ?? '';
    expect(useIt.length).toBeGreaterThan(0);
    expect(useIt).toContain('MCP');
    expect(useIt).toContain('<code>https://anc.dev/mcp</code>');
    expect(useIt).not.toContain('href="/mcp"');
    expect(useIt).toContain('href="/mcp-docs"');
    expect(useIt).toContain('href="/mcp-skill"');
    expect(useIt).toContain('streamable-HTTP');
    expect(useIt).toContain('wire contract');
  });

  test('index.md twin mirrors the MCP endpoint + guide links', async () => {
    const md = await readFile(join(DIST_DIR, 'index.md'), 'utf8');
    expect(md).toContain('https://anc.dev/mcp');
    expect(md).toContain('/mcp-docs');
    expect(md).toContain('/mcp-skill');
    expect(md).toContain('streamable-HTTP');
  });

  test('index.md twin links the audit page by its path, with no unexpanded placeholder', async () => {
    const md = await readFile(join(DIST_DIR, 'index.md'), 'utf8');
    expect(md).toMatch(new RegExp(`\\[audit page\\]\\([^)]*${AUDIT_PATH}\\)`));
    expect(md).not.toContain('${');
  });

  test('content/_use.md source still names the same two surfaces', async () => {
    const raw = await readFile(join(REPO_ROOT, 'content', '_use.md'), 'utf8');
    expect(raw).toContain('`https://anc.dev/mcp`');
    expect(raw).not.toContain('(/mcp)');
    expect(raw).toContain('(/mcp-docs)');
    expect(raw).toContain('(/mcp-skill)');
    expect(raw).not.toContain('/.well-known/mcp"');
  });
});

describe('homepage MCP links resolve (worker)', () => {
  const PAGE_ENV = makeEnv({
    '/mcp': '<!doctype html><html><body><h1>anc.dev MCP server</h1></body></html>',
    '/mcp-docs': '<!doctype html><html><body><h1>anc.dev MCP server</h1></body></html>',
    '/mcp-skill': '<!doctype html><html><body><h1>MCP skill</h1></body></html>',
    '/mcp-skill/': '<!doctype html><html><body><h1>MCP skill</h1></body></html>',
  });

  test('GET /mcp returns 405 and does not serve the asset at that path', async () => {
    const res = await worker.fetch(req('https://anc.dev/mcp'), PAGE_ENV, {} as ExecutionContext);
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST');
    const body = await res.text();
    expect(body).toContain('https://anc.dev/mcp-docs');
    expect(body).not.toContain('anc.dev MCP server');
  });

  test('GET /mcp-docs serves the endpoint description as HTML', async () => {
    const res = await worker.fetch(req('https://anc.dev/mcp-docs'), PAGE_ENV, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('anc.dev MCP server');
  });

  test('GET /mcp-skill/ serves the client integration guide (footer link)', async () => {
    const res = await worker.fetch(req('https://anc.dev/mcp-skill/'), PAGE_ENV, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('MCP skill');
  });

  test('GET /mcp-skill serves the same integration guide without trailing slash', async () => {
    const res = await worker.fetch(req('https://anc.dev/mcp-skill'), PAGE_ENV, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('MCP skill');
  });
});
