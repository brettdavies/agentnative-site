// A row's evidence is stored in the scorecard and served on every surface,
// and some rows build it from a list the audited site writes. Each case that
// runs a row hands it a list as long as its read cap allows and holds the
// evidence under a fixed size, without moving the row's status.

import { describe, expect, test } from 'bun:test';
import { loadRegistry } from '../scripts/web-audit/conformance-corpus';
import { runWebAudit } from '../src/worker/audit-web/engine';
import { ALWAYS_ADMIT_BUDGET } from '../src/worker/audit-web/follow-requests';
import { cutValue } from '../src/worker/audit-web/handlers/evidence-cap';
import { runProtectedResource } from '../src/worker/audit-web/handlers/protected-resource';
import type { HandlerContext } from '../src/worker/audit-web/handlers/types';
import type { WebCheck } from '../src/worker/audit-web/registry';
import type { EngineResult } from '../src/worker/audit-web/scorecard';
import { AUDIT_PROBE_MAX_BODY_BYTES, DOCUMENT_MAX_BODY_BYTES } from '../src/worker/audit-web/ssrf';
import { stubFetch } from './helpers/stub-fetch';

const BASE = 'https://example.com/';
const EVIDENCE_MAX_BYTES = 4 * 1024;

/** As many copies of `item` as a response read up to `cap` bytes holds whole, leaving room for its envelope. */
function filled(item: unknown, cap: number): unknown[] {
  const count = Math.floor((cap - 1024) / (JSON.stringify(item).length + 1));
  return Array.from({ length: count }, () => item);
}

const SERVER_INFO_META_KEY = 'io.modelcontextprotocol/serverInfo';

interface Site {
  card?: object;
  ard?: object;
  initialize?: object;
  discover?: object;
}

const json = (body: object) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

function siteFetch(site: Site): typeof fetch {
  const results: Record<string, object> = {
    initialize: { serverInfo: { name: 'example' }, protocolVersion: '2025-06-18', capabilities: { tools: {} } },
    'server/discover': {
      supportedVersions: ['2026-07-28'],
      capabilities: { tools: {} },
      _meta: { [SERVER_INFO_META_KEY]: { name: 'example' } },
    },
    ...(site.initialize ? { initialize: site.initialize } : {}),
    ...(site.discover ? { 'server/discover': site.discover } : {}),
  };
  const documents: Record<string, object | undefined> = {
    '/mcp/server-card': site.card,
    '/.well-known/ard.json': site.ard,
  };
  return stubFetch((url, init) => {
    const { pathname } = new URL(url);
    if (init?.method === 'POST' && pathname === '/mcp') {
      const result = results[(JSON.parse(String(init.body)) as { method: string }).method];
      return json(
        result ? { jsonrpc: '2.0', id: 1, result } : { jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'no' } },
      );
    }
    if (pathname === '/') {
      return new Response('<html><body><h1>x</h1></body></html>', { headers: { 'content-type': 'text/html' } });
    }
    const document = documents[pathname];
    return document ? json(document) : new Response('not found', { status: 404 });
  });
}

/** The row `id` as an audit of `site` reports it. */
async function auditedRow(id: string, site: Site): Promise<EngineResult> {
  const registry = loadRegistry();
  const checks = registry.checks.filter((c) => c.id === id || c.id === 'mcp-initialize');
  for await (const event of runWebAudit({
    url: BASE,
    registry: { ...registry, checks },
    fetchOptions: { fetchImpl: siteFetch(site) },
    domainBudget: ALWAYS_ADMIT_BUDGET,
  })) {
    if (event.type === 'result' && event.result.id === id) return event.result;
  }
  throw new Error(`the audit reported no ${id} row`);
}

const ARD_ENTRY = {
  identifier: 'urn:air:example.com:mcp:svc',
  displayName: 'Example',
  type: 'application/mcp-server-card+json',
  url: 'https://example.com/mcp/server-card',
};
const DISCOVER_META = { [SERVER_INFO_META_KEY]: { name: 'example' } };

const FIVE_VERSIONS = /^supports (\[object Object\], ){5}and \d+ more, serverInfo example$/;

const CASES: Array<{ list: string; id: string; site: Site; status: EngineResult['status']; reads: RegExp }> = [
  {
    list: 'server card remotes[]',
    id: 'mcp-server-card',
    site: { card: { remotes: filled({}, DOCUMENT_MAX_BODY_BYTES) } },
    status: 'broken',
    reads: /\(([^;]+; ){5}and \d+ more\)$/,
  },
  {
    list: 'ARD entries[] short of the schema',
    id: 'ard',
    site: { ard: { entries: filled({}, DOCUMENT_MAX_BODY_BYTES) } },
    status: 'broken',
    reads: /; and \d+ more\)$/,
  },
  {
    list: 'ARD entries[] without representativeQueries',
    id: 'ard',
    site: { ard: { entries: filled(ARD_ENTRY, DOCUMENT_MAX_BODY_BYTES) } },
    status: 'pass',
    reads: /; and \d+ more\)$/,
  },
  {
    list: 'server/discover supportedVersions[]',
    id: 'mcp-server-discover',
    site: { discover: { supportedVersions: filled({}, AUDIT_PROBE_MAX_BODY_BYTES), _meta: DISCOVER_META } },
    status: 'pass',
    reads: FIVE_VERSIONS,
  },
  {
    list: 'server/discover supportedVersions[] holding one long string',
    id: 'mcp-server-discover',
    site: { discover: { supportedVersions: ['v'.repeat(AUDIT_PROBE_MAX_BODY_BYTES - 1024)], _meta: DISCOVER_META } },
    status: 'pass',
    reads: /^supports v{200}\.\.\., serverInfo example$/,
  },
  {
    list: 'a list sent as the server/discover serverInfo name',
    id: 'mcp-server-discover',
    site: {
      discover: {
        supportedVersions: ['2026-07-28'],
        _meta: { [SERVER_INFO_META_KEY]: { name: filled({}, AUDIT_PROBE_MAX_BODY_BYTES) } },
      },
    },
    status: 'pass',
    reads: /^supports 2026-07-28, serverInfo .{200}\.\.\.$/,
  },
  {
    list: 'a list sent as the initialize serverInfo name',
    id: 'mcp-initialize',
    site: { initialize: { serverInfo: { name: filled({}, AUDIT_PROBE_MAX_BODY_BYTES) } } },
    status: 'pass',
    reads: /^serverInfo .{200}\.\.\., protocol null$/,
  },
  {
    list: 'a list sent as the initialize protocolVersion',
    id: 'mcp-initialize',
    site: {
      initialize: { serverInfo: { name: 'example' }, protocolVersion: filled({}, AUDIT_PROBE_MAX_BODY_BYTES) },
    },
    status: 'pass',
    reads: /^serverInfo example, protocol .{200}\.\.\.$/,
  },
];

/** The metadata row on an endpoint whose sign-in lists `servers`. */
function authServersRow(servers: unknown[]) {
  const check = loadRegistry().checks.find((c) => c.id === 'mcp-auth-servers') as WebCheck;
  return runProtectedResource(check, {
    mcpAuth: {
      endpoint: `${BASE}mcp`,
      challenge: null,
      lane: 'legacy',
      metadataUrl: `${BASE}.well-known/oauth-protected-resource`,
      metadata: { authorization_servers: servers },
    },
  } as unknown as HandlerContext);
}

describe('row evidence built from a list the audited site writes stays bounded', () => {
  test.each(CASES)('$list', async ({ id, site, status, reads }) => {
    const row = await auditedRow(id, site);
    expect(row.status).toBe(status);
    expect(Buffer.byteLength(row.evidence)).toBeLessThan(EVIDENCE_MAX_BYTES);
    expect(row.evidence).toMatch(reads);
  });

  // These rows need an endpoint that requires sign-in, so the handler is run
  // on those facts directly; the row's evidence is its `why` joined.
  test('protected resource authorization_servers[], none usable', async () => {
    const servers = filled('http://example.com/'.padEnd(500, 'a'), DOCUMENT_MAX_BODY_BYTES);
    const outcome = await authServersRow(servers);
    const why = outcome.evidence[0].why as string[];
    expect(outcome.status).toBe('broken');
    expect(Buffer.byteLength(why.join('; '))).toBeLessThan(EVIDENCE_MAX_BYTES);
    expect(why).toHaveLength(6);
    expect(why[0]).toMatch(/^authorization server .{200}\.\.\. is not https$/);
    expect(why[5]).toBe('and 3 more');
  });

  test('protected resource authorization_servers[], all usable', async () => {
    const outcome = await authServersRow(filled('https://auth.example.net', DOCUMENT_MAX_BODY_BYTES));
    const why = outcome.evidence[0].why as string[];
    expect(outcome.status).toBe('pass');
    expect(why.join('; ')).toMatch(/^authorization_servers: (https:\/\/auth\.example\.net, ){5}and \d+ more$/);
  });
});

// Strict JSON parsers refuse a string holding half of a character pair, and
// the scorecard is stored as JSON.
describe('a cut value holds only whole characters', () => {
  test('a pair straddling the limit is left out whole', () => {
    const cut = cutValue(`${'a'.repeat(199)}\u{1F600}tail`);
    expect(cut).toBe(`${'a'.repeat(199)}...`);
    const encoded = JSON.stringify(cut);
    expect(encoded).not.toContain('\\ud');
    expect(JSON.parse(encoded)).toBe(cut);
  });

  test('a pair ending at the limit is kept whole', () => {
    expect(cutValue(`${'a'.repeat(198)}\u{1F600}tail`)).toBe(`${'a'.repeat(198)}\u{1F600}...`);
  });
});
