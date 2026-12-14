// The conformance scenarios: each names the exchanges a stub fetch answers
// and the checks it is the subject of. The generator turns each into a
// scenario.json, scorecard.json and requests.json under the contract's
// test/conformance.
// Bodies and headers here are contract bytes: a change regenerates goldens
// on both sides of the CLI port.

import { OPENAPI_MAX_BODY_BYTES } from '../../src/worker/audit-web/ssrf';
import type { Exchange, ExchangeResponse, Scenario } from './conformance-corpus';

const BASE = 'https://example.com/';
const SPEC_VERSION = '0.0.0-corpus';
const MCP_PATH = '/mcp';
const LEGACY_PROTOCOL = '2025-06-18';
const MODERN_PROTOCOL = '2026-07-28';
const UNSUPPORTED_PROTOCOL = '2025-03-26';
const CLI_UA = 'curl/8.7.1';
const AI_UA = 'ChatGPT-User/1.0 (+https://openai.com/bot)';
const CORS_ORIGIN = 'https://example.com';

const u = (path: string): string => new URL(path, BASE).toString();

const res = (status: number, headers: Record<string, string>, body: string): ExchangeResponse => ({
  status,
  headers,
  body,
});
const html = (body: string, extra: Record<string, string> = {}, status = 200): ExchangeResponse =>
  res(status, { 'content-type': 'text/html; charset=utf-8', ...extra }, body);
const text = (body: string, extra: Record<string, string> = {}, status = 200): ExchangeResponse =>
  res(status, { 'content-type': 'text/plain; charset=utf-8', ...extra }, body);
const md = (body: string, extra: Record<string, string> = {}, status = 200): ExchangeResponse =>
  res(status, { 'content-type': 'text/markdown; charset=utf-8', ...extra }, body);
const json = (value: unknown, status = 200, extra: Record<string, string> = {}): ExchangeResponse =>
  res(status, { 'content-type': 'application/json', ...extra }, JSON.stringify(value));
const redirect = (location: string, status = 301): ExchangeResponse => res(status, { location }, '');
const failure = (error: string): ExchangeResponse => ({ error });
const TIMEOUT = failure('TimeoutError: deadline exceeded');
const REFUSED = failure('TypeError: connection refused');

const NOT_FOUND = html('<html><body><h1>Not found</h1><p>No such page.</p></body></html>', {}, 404);
const SERVER_ERROR = html('<html><body><h1>Internal error</h1></body></html>', {}, 500);

// The sibling root every run requests once, answering without a redirect; a scenario that names every request lists it.
const SIBLING_ROOT = 'https://www.example.com/';
const sibling404 = (): Exchange => ({ request: { method: 'GET', url: SIBLING_ROOT }, response: NOT_FOUND });

const WWW_ORIGIN = 'https://www.example.com';
// Public literals: the SSRF guard refuses the documentation ranges, so a target there would never reach the stub.
const IPV4_ORIGIN = 'https://1.2.3.4';
const IPV6_ORIGIN = 'https://[2600::1]';
const PORT_ORIGIN = 'https://example.com:8443';
const PORT_WWW_ORIGIN = 'https://www.example.com:8443';
const OVERLONG_LABEL_ORIGIN = `https://${'a'.repeat(64)}.example.com`;
const OVERLONG_NAME_ORIGIN = `https://${['a', 'b', 'c', 'd'].map((c) => c.repeat(63)).join('.')}.example.com`;
const UNDERSCORE_LABEL_ORIGIN = 'https://a_b.example.com';
const WWW_SINGLE_LABEL_ORIGIN = 'https://www.example';
const WWW_SINGLE_LABEL_SIBLING = 'https://www.www.example';
const getAt = (url: string, response: ExchangeResponse): Exchange => ({ request: { method: 'GET', url }, response });
const postAt = (url: string, response: ExchangeResponse, match: PostMatch = {}): Exchange => ({
  request: { method: 'POST', url, ...match },
  response,
});

// Request headers stay as written: the CORS probe sends a fixed Origin that is not the audited origin.
const movedTo = (origin: string, exchanges: Exchange[]): Exchange[] => {
  const move = (value: string): string => value.split('https://example.com').join(origin);
  return exchanges.map(({ request, response }) => ({
    request: { ...request, url: move(request.url) },
    response:
      'error' in response
        ? response
        : {
            ...response,
            headers: Object.fromEntries(Object.entries(response.headers).map(([k, v]) => [k, move(v)])),
            body: move(response.body),
          },
  }));
};

const mcpSiteOn = (origin: string): Exchange[] =>
  movedTo(origin, [...baseline(), ...cardSurface(), ...dualStackMcp({ cors: 'full' })]);

const rpcResult = (result: unknown, extra: Record<string, string> = {}): ExchangeResponse =>
  json({ jsonrpc: '2.0', id: 1, result }, 200, extra);
const rpcError = (code: number, status = 200, data?: Record<string, unknown>): ExchangeResponse =>
  json({ jsonrpc: '2.0', id: 1, error: { code, message: 'nope', ...(data === undefined ? {} : { data }) } }, status);

const get = (path: string, response: ExchangeResponse, headers?: Record<string, string>): Exchange => ({
  request: { method: 'GET', url: u(path), ...(headers === undefined ? {} : { headers }) },
  response,
});
type PostMatch = { headers?: Record<string, string>; body_json_method?: string; body_contains?: string };
const post = (path: string, response: ExchangeResponse, match: PostMatch = {}): Exchange => ({
  request: { method: 'POST', url: u(path), ...match },
  response,
});
const options = (path: string, response: ExchangeResponse): Exchange => ({
  request: { method: 'OPTIONS', url: u(path) },
  response,
});

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------

type RootOptions = {
  description?: boolean;
  jsonld?: boolean;
  semantic?: boolean;
  noscript?: boolean;
  linkRel?: boolean;
  webmcp?: boolean;
  rich?: boolean;
};

function rootHtml(opts: RootOptions = {}): string {
  const o = { description: true, jsonld: true, semantic: true, noscript: true, linkRel: true, webmcp: true, rich: true, ...opts };
  const head = [
    '<meta charset="utf-8">',
    o.description ? '<meta name="description" content="Example: a site with agent entry points.">' : '',
    o.linkRel ? '<link rel="service-desc" href="/openapi.json">' : '',
    o.linkRel ? '<link rel="alternate" type="text/markdown" href="/index.md">' : '',
    o.jsonld ? '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>' : '',
    o.webmcp ? '<script src="/js/webmcp.js"></script>' : '',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
  const prose = o.rich
    ? `<h1>Example</h1>\n<p>${'Readable prose about the example service and its agent surfaces. '.repeat(4)}</p>`
    : '<div id="app"></div>';
  const body = o.semantic ? `<main>\n${prose}\n</main>` : prose;
  const noscript = o.noscript ? '<noscript><a href="/llms.txt">llms.txt</a> <a href="/openapi.json">OpenAPI</a></noscript>' : '';
  return `<!doctype html>\n<html lang="en">\n<head>\n${head}\n</head>\n<body>\n${body}\n${noscript}\n</body>\n</html>\n`;
}

const ROOT_HEADERS = {
  link: '<https://example.com/openapi.json>; rel="service-desc", <https://example.com/llms.txt>; rel="describedby"',
  vary: 'Accept, User-Agent',
};

const TWIN_WITH_FRONTMATTER = [
  '---',
  'title: Example',
  'description: An example site',
  'url: https://example.com/',
  '---',
  '',
  '# Example',
  '',
  'Welcome. [Docs](https://example.com/docs/guide.md)',
  '',
].join('\n');

const TWIN_PLAIN = '# Example\n\nWelcome. [Docs](https://example.com/docs/guide.md)\n';

/** The negotiated root: markdown for markdown-shaped requests, HTML otherwise. */
function negotiatedRoot(opts: { twin?: string; twinHeaders?: Record<string, string>; root?: RootOptions; rootHeaders?: Record<string, string> } = {}): Exchange[] {
  const twin = md(opts.twin ?? TWIN_WITH_FRONTMATTER, { vary: 'Accept, User-Agent', ...(opts.twinHeaders ?? {}) });
  return [
    get('/', twin, { accept: 'text/markdown' }),
    get('/', twin, { accept: 'text/plain' }),
    get('/', twin, { 'user-agent': CLI_UA }),
    get('/', twin, { 'user-agent': AI_UA }),
    get('/', html(rootHtml(opts.root), opts.rootHeaders ?? ROOT_HEADERS)),
  ];
}

const ROBOTS_FULL = 'User-agent: *\nDisallow: /private\n\nUser-agent: GPTBot\nAllow: /\n\nContent-Signal: ai-train=yes, search=yes\n';
const ROBOTS_NO_SIGNAL = 'User-agent: *\nDisallow: /private\n';
const ROBOTS_NO_AI = 'Sitemap: https://example.com/sitemap.xml\n';
const ROBOTS_PATH_SIGNAL = 'User-agent: *\nContent-Signal: /blog/ ai-train=no, search=yes\nAllow: /\n';

const SITEMAP = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  '  <url><loc>https://example.com/</loc></url>',
  '  <url><loc>https://example.com/docs/guide</loc></url>',
  '  <url><loc>https://example.com/blog/hello</loc></url>',
  '</urlset>',
  '',
].join('\n');

const LLMS_TXT_FULL = [
  '# Example',
  '',
  '> An example service with docs, an API and an MCP server.',
  '',
  '## Docs',
  '',
  '- [Guide](https://example.com/docs/guide.md): how the service works',
  '- [API reference](https://example.com/docs/api.md): every endpoint',
  '',
  '## When to use',
  '',
  'Call the MCP server for live data; read the docs for concepts.',
  '',
].join('\n');

const LLMS_TXT_H1_ONLY = '# Example\n';
const HTTP_LINK = 'http://example.com/docs/plain.md';
const LLMS_TXT_HTTP_LINK = LLMS_TXT_FULL.replace(
  '\n\n## When to use',
  `\n- [Plain](${HTTP_LINK}): the same docs over plaintext\n\n## When to use`,
);

const LLMS_TXT_ANGLE_LINK = LLMS_TXT_FULL.replace(
  '[Guide](https://example.com/docs/guide.md)',
  '[Guide](<https://example.com/docs/getting started (v2).md>)',
);

const LLMS_FULL_TXT = '# Example\n\n## Guide\n\nEverything in one fetch.\n';
const SCOPED_LLMS = '# Docs\n\n- [Guide](/docs/guide.md)\n';
const GUIDE_MD = '# Guide\n\nA substantial guide body that runs well past the forty-character floor.\n';

const OPENAPI = {
  openapi: '3.1.0',
  info: { title: 'Example API', version: '1.0.0' },
  paths: {
    '/v1/items/{id}': { get: { responses: { '200': { description: 'ok' }, '404': { description: 'missing' } } } },
  },
};
const API_PROBE_PATH = '/v1/items/anc-web-audit-no-such';
const API_FALLBACK_PATH = '/anc-web-audit-no-such-api';
const OPENAPI_YAML = 'openapi: 3.1.0\ninfo:\n  title: Example files API\n  version: 1.0.0\npaths: {}\n';
const API_ERROR = { error: { type: 'invalid_request_error', message: 'Unrecognized request URL' } };
// Stripe-shaped: the `openapi` key follows a components object that alone
// runs past the bytes the description read takes.
const OPENAPI_PAST_THE_CAP = JSON.stringify({ components: { schemas: { padding: 'x'.repeat(OPENAPI_MAX_BODY_BYTES) } }, ...OPENAPI });
const linkset = (...contexts: unknown[]): ExchangeResponse =>
  res(200, { 'content-type': 'application/linkset+json' }, JSON.stringify({ linkset: contexts }));

const SERVER_CARD = {
  name: 'example',
  version: '1.0.0',
  mcp_endpoint: 'https://example.com/mcp',
  documentation: 'https://example.com/mcp-skill.md',
};
const SERVER_CARD_WITH_AUTH = { ...SERVER_CARD, authentication: { required: true, schemes: ['oauth2'] } };
const CARD_PATH = '/.well-known/mcp/server-card.json';
const CARD_ALIASES = ['/.well-known/mcp', '/.well-known/mcp.json', '/mcp.json'];
const CARD_SUFFIX_PATH = `${MCP_PATH}/server-card`;

const MCP_CARD_TYPE = 'application/mcp-server-card+json';
const SEP_2127_CARD = {
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: 'com.example/example',
  version: '1.0.0',
  description: 'Example MCP server',
  remotes: [{ type: 'streamable-http', url: 'https://example.com/mcp' }],
};
const SEP_2127_CARD_WITHOUT_NAME = {
  $schema: SEP_2127_CARD.$schema,
  version: SEP_2127_CARD.version,
  description: SEP_2127_CARD.description,
  remotes: SEP_2127_CARD.remotes,
};
const SEP_2127_CARD_WITHOUT_REMOTES = {
  $schema: SEP_2127_CARD.$schema,
  name: SEP_2127_CARD.name,
  version: SEP_2127_CARD.version,
  description: SEP_2127_CARD.description,
};
const cardDocument = (card: unknown): ExchangeResponse => res(200, { 'content-type': MCP_CARD_TYPE }, JSON.stringify(card));
const ARD_PATH = '/.well-known/ard.json';
const ARD_LEGACY_PATH = '/.well-known/ai-catalog.json';
const ardManifest = (...entries: unknown[]): ExchangeResponse => json({ entries });
const REPRESENTATIVE_QUERIES = ['search the example catalog', 'look up an example item by name'];
const cardEntry = (fields: Record<string, unknown>) => ({
  identifier: 'urn:air:example.com:mcp:example',
  displayName: 'Example MCP server',
  type: MCP_CARD_TYPE,
  representativeQueries: REPRESENTATIVE_QUERIES,
  ...fields,
});
const AGENT_CARD_ENTRY = {
  identifier: 'urn:air:example.com:agent:example',
  displayName: 'Example agent',
  type: 'application/a2a-agent-card+json',
  url: 'https://example.com/.well-known/agent-card.json',
  representativeQueries: REPRESENTATIVE_QUERIES,
};

const TOOLS_RESULT = { tools: [{ name: 'search', description: 'Search', inputSchema: { type: 'object' } }, { name: 'ping' }] };
const RESOURCES_RESULT = { resources: [{ uri: 'anc://registry', name: 'registry' }] };
const INITIALIZE_RESULT = {
  serverInfo: { name: 'example', version: '1.0.0' },
  protocolVersion: LEGACY_PROTOCOL,
  capabilities: { tools: {}, resources: {} },
};
const DISCOVER_RESULT = {
  supportedVersions: [MODERN_PROTOCOL],
  capabilities: { tools: {}, resources: {} },
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'example', version: '1.0.0' } },
};

const ACAO = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

type McpOptions = {
  /** Where the server answers; the audited site's /mcp unless a declared host serves it. */
  endpoint?: string;
  session?: string;
  cors?: 'full' | 'none' | 'preflight-only' | 'post-only';
  toolsFraming?: 'json' | 'sse';
  initializeResult?: unknown;
};

/** Modern-lane (SEP-2243) rules; every probe carries the protocol header. */
function modernMcp(): Exchange[] {
  const modern = { 'mcp-protocol-version': MODERN_PROTOCOL };
  return [
    post(MCP_PATH, rpcError(-32022, 400, { supported: [MODERN_PROTOCOL] }), {
      headers: { 'mcp-protocol-version': UNSUPPORTED_PROTOCOL },
    }),
    post(MCP_PATH, rpcError(-32020, 400), {
      headers: { ...modern, 'mcp-method': 'resources/list' },
      body_json_method: 'tools/list',
    }),
    post(MCP_PATH, rpcResult(DISCOVER_RESULT), { headers: { ...modern, 'mcp-method': 'server/discover' } }),
    post(MCP_PATH, rpcResult(TOOLS_RESULT), {
      headers: { ...modern, 'mcp-method': 'tools/list' },
      body_contains: 'clientCapabilities',
    }),
    post(MCP_PATH, rpcError(-32602, 400), { headers: { ...modern, 'mcp-method': 'tools/list' } }),
    post(MCP_PATH, rpcError(-32601, 404), { headers: { ...modern, 'mcp-method': 'nonexistent/method' } }),
    post(MCP_PATH, rpcError(-32602), { headers: { ...modern, 'mcp-method': 'resources/read' } }),
  ];
}

/** A server that does not serve the modern lane refuses every header-routed probe. */
function noModernLane(opts: McpOptions = {}): Exchange[] {
  const at = opts.endpoint ?? MCP_PATH;
  return [
    post(at, rpcError(-32601), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL } }),
    post(at, rpcError(-32601), { headers: { 'mcp-protocol-version': UNSUPPORTED_PROTOCOL } }),
  ];
}

/** Legacy-lane (initialize + JSON-RPC) rules. */
function legacyMcp(opts: McpOptions = {}): Exchange[] {
  const at = opts.endpoint ?? MCP_PATH;
  const sessionHeaders: Record<string, string> =
    opts.session === undefined ? {} : { 'mcp-session-id': opts.session };
  const postAcao = opts.cors === 'full' || opts.cors === 'post-only' ? ACAO : {};
  const toolsResponse =
    opts.toolsFraming === 'sse'
      ? res(
          200,
          { 'content-type': 'text/event-stream' },
          `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: TOOLS_RESULT })}\n\n`,
        )
      : rpcResult(TOOLS_RESULT);
  return [
    post(at, rpcError(-32700, 400), { body_contains: 'not-json{{' }),
    post(at, rpcError(-32600, 400), { body_contains: '[{' }),
    post(at, rpcResult(TOOLS_RESULT), { headers: { accept: 'application/json' }, body_json_method: 'tools/list' }),
    post(at, text('Not Acceptable', {}, 406), { headers: { accept: 'application/xml' } }),
    post(at, rpcResult(opts.initializeResult ?? INITIALIZE_RESULT, sessionHeaders), {
      body_json_method: 'initialize',
    }),
    post(at, res(202, {}, ''), { body_json_method: 'notifications/initialized' }),
    post(at, rpcResult(TOOLS_RESULT, postAcao), { headers: { origin: CORS_ORIGIN }, body_json_method: 'tools/list' }),
    post(at, toolsResponse, { body_json_method: 'tools/list' }),
    post(at, rpcResult(RESOURCES_RESULT), { body_json_method: 'resources/list' }),
    post(at, rpcError(-32602), { body_json_method: 'tools/call' }),
    post(at, rpcError(-32601), { body_json_method: 'nonexistent/method' }),
  ];
}

/** The non-POST surfaces of an MCP endpoint: the preflight and the GET. */
function mcpEdges(opts: McpOptions = {}): Exchange[] {
  const at = opts.endpoint ?? MCP_PATH;
  const preflight =
    opts.cors === 'full' || opts.cors === 'preflight-only' ? res(204, ACAO, '') : res(204, {}, '');
  return [options(at, preflight), get(at, text('Method Not Allowed', { allow: 'POST' }, 405))];
}

function dualStackMcp(opts: McpOptions = {}): Exchange[] {
  return [...mcpEdges(opts), ...modernMcp(), ...legacyMcp(opts)];
}

function legacyOnlyMcp(opts: McpOptions = {}): Exchange[] {
  return [...mcpEdges(opts), ...noModernLane(opts), ...legacyMcp(opts)];
}

function modernOnlyMcp(opts: McpOptions = {}): Exchange[] {
  return [...mcpEdges(opts), ...modernMcp(), post(MCP_PATH, rpcError(-32601))];
}

function cardSurface(card: unknown = SERVER_CARD): Exchange[] {
  return [
    get(CARD_PATH, json(card)),
    ...CARD_ALIASES.map((alias) => get(alias, redirect(u(CARD_PATH)))),
    get('/mcp-skill.md', md('# MCP usage\n\ncurl -X POST https://example.com/mcp\n')),
  ];
}

const DOH_RESOLVERS = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'];
const DOH_NAMES = ['_index._agents.example.com', '_a2a._agents.example.com', '_mcp._agents.example.com'];
const dohUrl = (resolver: string, name: string): string => `${resolver}?name=${encodeURIComponent(name)}&type=SVCB`;
const dohGet = (resolver: string, name: string, response: ExchangeResponse): Exchange => ({
  request: { method: 'GET', url: dohUrl(resolver, name) },
  response,
});
const dohAnswer = (name: string): ExchangeResponse =>
  json({ Status: 0, Answer: [{ name, type: 64, TTL: 300, data: '1 .' }] }, 200, { 'content-type': 'application/dns-json' });
const DOH_NXDOMAIN = json({ Status: 3, Answer: [] }, 200, { 'content-type': 'application/dns-json' });

function dnsAll(response: (name: string) => ExchangeResponse): Exchange[] {
  return DOH_RESOLVERS.flatMap((resolver) => DOH_NAMES.map((name) => dohGet(resolver, name, response(name))));
}

function apiSurface(opts: { errorBody?: ExchangeResponse } = {}): Exchange[] {
  return [
    get('/openapi.json', json(OPENAPI)),
    get(API_PROBE_PATH, opts.errorBody ?? json({ error: 'not_found', message: 'no such item' }, 404, { 'ratelimit-limit': '60' })),
    get('/api/schema/input.json', json({ $schema: 'https://json-schema.org/draft/2020-12/schema' }, 200, {
      'content-type': 'application/schema+json',
    })),
    get('/.well-known/api-catalog', res(200, { 'content-type': 'application/linkset+json' }, JSON.stringify({ linkset: [] }))),
  ];
}

function discoveryAndAuthSurface(): Exchange[] {
  return [
    get('/.well-known/security.txt', text('Contact: mailto:security@example.com\nExpires: 2030-01-01T00:00:00Z\n')),
    get('/.well-known/http-message-signatures-directory', json({ keys: [] })),
    get('/.well-known/agent-card.json', json({ name: 'example', version: '1.0.0', supportedInterfaces: [] })),
    get(ARD_PATH, ardManifest(AGENT_CARD_ENTRY)),
    get(ARD_LEGACY_PATH, NOT_FOUND),
    get('/.well-known/agent-skills/index.json', json({ skills: [] })),
    get('/.well-known/openid-configuration', json({ issuer: 'https://example.com', token_endpoint: 'https://example.com/token' })),
    get('/.well-known/oauth-protected-resource', json({ resource: 'https://example.com/mcp', authorization_servers: [] })),
    get('/.well-known/auth.md', md('# Auth\n\nRegister at /signup, then send a bearer token.\n')),
  ];
}

function contentSurface(opts: { llms?: string; robots?: string } = {}): Exchange[] {
  return [
    get('/robots.txt', text(opts.robots ?? ROBOTS_FULL)),
    get('/sitemap.xml', res(200, { 'content-type': 'application/xml' }, SITEMAP)),
    get('/llms.txt', text(opts.llms ?? LLMS_TXT_FULL)),
    get('/llms-full.txt', text(LLMS_FULL_TXT)),
    get('/docs/llms.txt', text(SCOPED_LLMS)),
    get('/docs/llms-full.txt', text(LLMS_FULL_TXT)),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', md('# API\n\nEvery endpoint, documented at length so the twin counts as content.\n')),
    get('/anc-web-audit-no-such-page', md('# Not found\n\nTry the [sitemap](/sitemap.xml) or [llms.txt](/llms.txt).\n', {}, 404), {
      accept: 'text/markdown',
    }),
    get('/anc-web-audit-no-such-page', NOT_FOUND),
  ];
}

/** Every surface answering as the registry wants it to. */
function fullSite(): Exchange[] {
  return [
    ...negotiatedRoot(),
    ...contentSurface(),
    ...apiSurface(),
    ...cardSurface(SERVER_CARD_WITH_AUTH),
    get(CARD_SUFFIX_PATH, NOT_FOUND),
    ...dualStackMcp({ cors: 'full' }),
    ...discoveryAndAuthSurface(),
    ...dnsAll((name) => (name.startsWith('_index') ? dohAnswer(name) : DOH_NXDOMAIN)),
  ];
}

function scenario(
  description: string,
  covers: string[],
  exchanges: Exchange[],
  opts: {
    site_type?: 'content' | 'api' | null;
    unmatched?: ExchangeResponse;
    allow_unmatched?: boolean;
    follow_declarations?: boolean;
  } = {},
): Scenario {
  return {
    description,
    covers,
    target: BASE,
    site_type: opts.site_type ?? null,
    spec_version: SPEC_VERSION,
    ...(opts.follow_declarations !== undefined ? { follow_declarations: opts.follow_declarations } : {}),
    unmatched: opts.unmatched ?? NOT_FOUND,
    allow_unmatched: opts.allow_unmatched ?? true,
    exchanges,
  };
}

const baseline = (): Exchange[] => [get('/', html(rootHtml()))];

// A declared host serving a legacy-lane MCP server at /mcp.
const DECLARED_ENDPOINT = 'https://mcp.example.net/mcp';

const REDIRECTED_ENDPOINT = 'https://mcp.example.org/mcp';
const HTTP_DECLARED_ENDPOINT = 'http://mcp.example.net/mcp';
const HTTP_REDIRECT_HOP = 'http://mcp.example.org/mcp';
const declaringCard = (endpoint: string): Exchange => get(CARD_PATH, json({ ...SERVER_CARD, mcp_endpoint: endpoint }));
const selfNamingCard = (endpoint: string): Exchange => get(`${endpoint}/server-card`, cardDocument({ ...SEP_2127_CARD, remotes: [{ type: 'streamable-http', url: endpoint }] }));
const FOLLOWED_IDS = ['mcp-initialize', 'mcp-tools-list', 'mcp-cors-preflight', 'mcp-cors-actual', 'mcp-get-fast-fail'];

const PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
const AUTH_SERVER = 'https://auth.example.com';
const challenge401 = (metadataUrl: string | null, extra: Record<string, string> = {}): ExchangeResponse =>
  res(
    401,
    {
      'content-type': 'application/json',
      ...(metadataUrl === null ? {} : { 'www-authenticate': `Bearer resource_metadata="${metadataUrl}"` }),
      ...extra,
    },
    '{"error":"unauthorized"}',
  );

/**
 * An MCP server behind OAuth at `endpoint`: every POST draws a 401 whose
 * challenge names `metadataUrl`, apart from an unparseable body and an
 * unsupported version claim, which it refuses before reading a token.
 */
function protectedMcp(endpoint: string, metadataUrl: string): Exchange[] {
  return [
    post(endpoint, rpcError(-32700, 400), { body_contains: 'not-json{{' }),
    post(endpoint, rpcError(-32022, 400, { supported: [MODERN_PROTOCOL] }), {
      headers: { 'mcp-protocol-version': UNSUPPORTED_PROTOCOL },
    }),
    post(endpoint, challenge401(metadataUrl, ACAO), { headers: { origin: CORS_ORIGIN } }),
    post(endpoint, challenge401(metadataUrl)),
    options(endpoint, res(204, ACAO, '')),
    get(endpoint, challenge401(metadataUrl)),
  ];
}

const ENFORCEMENT_IDS = ['mcp-auth-challenge', 'mcp-auth-servers', 'mcp-auth-enforced'];

const SIGN_IN_IDS = [
  'mcp-initialize',
  'mcp-capabilities',
  'mcp-tools-list',
  'mcp-resources-list',
  'mcp-server-discover',
  'mcp-malformed-body',
  'mcp-modern-version-reject',
  'mcp-get-fast-fail',
  'mcp-cors-preflight',
  'mcp-cors-actual',
];

const MCP_IDS = [
  'mcp-initialize',
  'mcp-capabilities',
  'mcp-tools-list',
  'mcp-resources-list',
  'mcp-modern-tools-list',
  'mcp-server-discover',
  'mcp-unknown-method',
  'mcp-malformed-body',
  'mcp-batch-reject',
  'mcp-unknown-tool',
  'mcp-modern-unknown-method',
  'mcp-modern-clientcaps',
  'mcp-modern-header-mismatch',
  'mcp-modern-version-reject',
  'mcp-modern-resources-miss',
  'mcp-accept-json',
  'mcp-accept-unsatisfiable',
  'mcp-get-fast-fail',
];

const ALL_IDS = [
  'openapi',
  'json-schemas',
  'api-catalog',
  'json-errors',
  'rate-limit-headers',
  ...MCP_IDS,
  'mcp-cors-preflight',
  'mcp-cors-actual',
  'mcp-server-card',
  'mcp-card-legacy-aliases',
  'mcp-usage-doc',
  'webmcp',
  'llms-txt',
  'llms-txt-format',
  'llms-txt-links',
  'llms-txt-when-to-use',
  'llms-full-txt',
  'llms-txt-scoped',
  'llms-full-txt-scoped',
  'accept-markdown',
  'markdown-cli-ua',
  'markdown-agent-ua',
  'agent-ua-reachable',
  'markdown-accept-plain',
  'markdown-vary',
  'markdown-frontmatter',
  'root-meta-description',
  'schema-org-jsonld',
  'content-without-js',
  'semantic-html',
  'noscript-fallback',
  'robots',
  'sitemap',
  'agent-friendly-404',
  'agent-friendly-404-md',
  'link-headers',
  'root-link-rel',
  'dns-aid',
  'robots-ai-rules',
  'content-signals',
  'web-bot-auth',
  'security-txt',
  'a2a-agent-card',
  'ard',
  'agent-skills',
  'oauth-discovery',
  'oauth-protected-resource',
  'auth-md',
];

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

const HUGE_TOOLS = { tools: Array.from({ length: 1200 }, (_, i) => ({ name: `tool-${i}`, description: 'x'.repeat(48), inputSchema: {} })) };

// Lists longer than a row names and values longer than it prints. The cut keeps at most 200 UTF-16 code units and
// never half a surrogate pair. In the server name the early character outside the Basic Multilingual Plane makes a
// count of bytes or code points end somewhere else, and the second takes the 200th and 201st units, so a cut that
// keeps the first half prints a different value.
const LONG_SERVER_NAME = `example \u{1D538} ${'n'.repeat(188)}\u{1D538}${'n'.repeat(20)}`;
const MANY_VERSIONS_DISCOVER_RESULT = {
  ...DISCOVER_RESULT,
  supportedVersions: [MODERN_PROTOCOL, `2025-11-25-${'v'.repeat(220)}`, LEGACY_PROTOCOL, UNSUPPORTED_PROTOCOL, '2025-11-25', '2024-11-05', '2024-10-07'],
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: LONG_SERVER_NAME, version: '1.0.0' } },
};
const MANY_AUTH_SERVERS = [AUTH_SERVER, `${AUTH_SERVER}/${'p'.repeat(220)}`, ...[1, 2, 3, 4, 5].map((n) => `${AUTH_SERVER}/tenant-${n}`)];
// The remotes after the first name no `type`, so the card falls short once for each of them.
const MANY_REMOTES_CARD = {
  ...SEP_2127_CARD,
  remotes: [...SEP_2127_CARD.remotes, ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ url: `https://h${n}.example.net/mcp` }))],
};

export const SCENARIOS: Record<string, Scenario> = {
  // ---- whole runs -----------------------------------------------------------
  'run-all-pass': scenario('every surface answers as the registry wants it to', ALL_IDS, [...fullSite(), sibling404()], {
    allow_unmatched: false,
  }),
  'run-healthy': scenario(
    'a healthy site with a handful of misses across tiers',
    ['content-signals', 'security-txt', 'web-bot-auth', 'noscript-fallback', 'mcp-cors-preflight', 'mcp-cors-actual', 'rate-limit-headers'],
    [
      ...negotiatedRoot({ root: { noscript: false } }),
      ...contentSurface({ robots: ROBOTS_NO_SIGNAL }),
      ...apiSurface({ errorBody: json({ error: 'not_found' }, 404) }),
      ...cardSurface(SERVER_CARD_WITH_AUTH),
      ...dualStackMcp({ cors: 'none' }),
      get('/.well-known/security.txt', SERVER_ERROR),
      get('/.well-known/agent-card.json', json({ name: 'example', version: '1.0.0', supportedInterfaces: [] })),
      get(ARD_PATH, ardManifest(AGENT_CARD_ENTRY)),
      get('/.well-known/agent-skills/index.json', json({ skills: [] })),
      get('/.well-known/openid-configuration', json({ issuer: 'https://example.com' })),
      get('/.well-known/oauth-protected-resource', json({ resource: 'https://example.com/mcp' })),
      get('/.well-known/auth.md', md('# Auth\n\nSend a bearer token.\n')),
      ...dnsAll(() => DOH_NXDOMAIN),
    ],
  ),
  'run-unreachable': scenario('nothing answers at the network level', ['robots', 'llms-txt'], [], { unmatched: REFUSED }),
  'run-edge-530': scenario(
    'every probe comes back as a Cloudflare edge error, which is not the target answering',
    ['robots', 'llms-txt'],
    [],
    { unmatched: html('<html><body>Origin DNS error</body></html>', {}, 530) },
  ),
  'run-antecedent-unmet': scenario(
    'a bare HTML site: no llms.txt, no API surface, no MCP endpoint, so every gated check is `n_a`',
    ['llms-txt-format', 'llms-txt-links', 'llms-txt-when-to-use', 'llms-txt-scoped', 'llms-full-txt-scoped', 'json-schemas', 'api-catalog', 'json-errors', 'rate-limit-headers', 'mcp-cors-preflight', 'mcp-cors-actual', 'mcp-server-card', 'mcp-card-legacy-aliases', 'mcp-usage-doc', 'oauth-protected-resource', 'robots-ai-rules', 'content-signals', 'auth-md', ...MCP_IDS],
    [get('/', html(rootHtml({ linkRel: false, webmcp: false })))],
  ),
  'run-root-not-html': scenario(
    'the root is JSON, so every HTML-root check and the markdown twin family are `n_a`',
    ['webmcp', 'accept-markdown', 'markdown-vary', 'markdown-frontmatter', 'root-meta-description', 'schema-org-jsonld', 'content-without-js', 'semantic-html', 'noscript-fallback', 'root-link-rel'],
    [get('/', json({ service: 'example' }))],
  ),
  'run-root-401': scenario(
    'a root that challenges for auth still audits, and the challenge satisfies the auth antecedent',
    ['auth-md', 'oauth-discovery', 'agent-ua-reachable'],
    [
      get('/', html('<html><body>Sign in</body></html>', { 'www-authenticate': 'Bearer realm="example"' }, 401)),
      get('/.well-known/auth.md', md('# Auth\n\nRegister first.\n')),
    ],
  ),
  'run-site-type-api': scenario(
    'the full site declared as an API: content-only checks are `n_a` at the type filter',
    ['llms-full-txt', 'llms-txt-scoped', 'llms-full-txt-scoped', 'openapi', 'json-errors'],
    [...fullSite(), sibling404()],
    { site_type: 'api', allow_unmatched: false },
  ),
  'run-site-type-content': scenario(
    'the full site declared as content: API-only checks are `n_a` at the type filter, MCP still applies on discovery',
    ['openapi', 'json-schemas', 'api-catalog', 'json-errors', 'rate-limit-headers', 'llms-full-txt', 'mcp-initialize'],
    [...fullSite(), sibling404()],
    { site_type: 'content', allow_unmatched: false },
  ),
  'run-redirects': scenario(
    'redirect chains: a two-hop public chain is followed, a hop into the metadata range is refused, a cross-origin hop lands on a 404, and a five-hop chain exceeds the cap',
    ['llms-txt', 'robots', 'sitemap', 'security-txt'],
    [
      ...baseline(),
      get('/llms.txt', redirect(u('/docs/llms.txt'))),
      get('/docs/llms.txt', redirect(u('/docs/llms-v2.txt'), 302)),
      get('/docs/llms-v2.txt', text(LLMS_TXT_FULL)),
      get('/docs/guide.md', md(GUIDE_MD)),
      get('/docs/api.md', md(GUIDE_MD)),
      get('/robots.txt', redirect('http://169.254.169.254/robots.txt', 302)),
      get('/sitemap.xml', redirect('https://cdn.example.net/sitemap.xml')),
      get('/.well-known/security.txt', redirect(u('/s1'))),
      get('/s1', redirect(u('/s2'))),
      get('/s2', redirect(u('/s3'))),
      get('/s3', redirect(u('/s4'))),
      get('/s4', redirect(u('/s5'))),
      get('/s5', text('Contact: mailto:security@example.com\n')),
    ],
  ),
  'run-redirects-to-internal-hosts': scenario(
    'a public target redirects /robots.txt to an internal host and /sitemap.xml to the cloud metadata name: each hop is refused, and the row names the reason the gate gives for that name',
    ['robots', 'sitemap'],
    [
      ...baseline(),
      get('/robots.txt', redirect('https://build.internal/robots.txt', 302)),
      get('/sitemap.xml', redirect('https://metadata.google.internal/sitemap.xml', 302)),
    ],
  ),
  'run-document-redirects-to-http': scenario(
    'the audited site answers /llms.txt and its API catalog with a redirect to the same path over http, where each would answer: neither hop is taken, and each document reads as missing (llms.txt absent, the optional API catalog `n_a`), its evidence naming the redirect to http',
    ['llms-txt', 'api-catalog'],
    [
      ...baseline(),
      get('/llms.txt', redirect('http://example.com/llms.txt')),
      get('http://example.com/llms.txt', text(LLMS_TXT_FULL)),
      get('/.well-known/api-catalog', redirect('http://example.com/.well-known/api-catalog')),
      get('http://example.com/.well-known/api-catalog', linkset()),
    ],
  ),
  'run-root-redirects-to-http': scenario(
    'every https request, the root included, redirects to the http root, which would answer: the run ends unreachable after the root request alone, and nothing is requested over http',
    ['agent-ua-reachable', 'content-without-js'],
    [get('/', redirect('http://example.com/')), get('http://example.com/', html(rootHtml())), sibling404()],
    { allow_unmatched: false },
  ),
  'run-body-over-cap': scenario(
    'bodies past the 64 KiB probe cap are truncated: a huge tools/list no longer parses and a huge JSON error body reads as non-JSON',
    ['mcp-tools-list', 'json-errors'],
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      ...noModernLane(),
      post(MCP_PATH, rpcResult(INITIALIZE_RESULT), { body_json_method: 'initialize' }),
      post(MCP_PATH, rpcResult(HUGE_TOOLS), { body_json_method: 'tools/list' }),
      post(MCP_PATH, rpcError(-32601)),
      get('/openapi.json', json(OPENAPI)),
      get(API_PROBE_PATH, json({ error: 'not_found', padding: 'x'.repeat(70_000) }, 404)),
    ],
  ),

  // ---- pair resolution --------------------------------------------------------
  'pair-apex-folds-to-www': {
    ...scenario(
      'the bare host redirects its root to the `www.` host, which serves the site and its MCP endpoint: the pair is one site named by the bare host, audited at the `www.` host, and no declared host names the `www.` host',
      ['mcp-initialize', 'mcp-tools-list', 'mcp-server-card'],
      [getAt(BASE, redirect(`${WWW_ORIGIN}/`)), ...mcpSiteOn(WWW_ORIGIN)],
    ),
  },
  'pair-www-folds-to-apex': {
    ...scenario(
      'the `www.` host redirects its root to the bare host, and the audit starts there: the pair is one site named by the bare host, audited at the bare host',
      ['mcp-initialize', 'mcp-tools-list', 'mcp-server-card'],
      [getAt(SIBLING_ROOT, redirect(BASE)), ...mcpSiteOn('https://example.com')],
    ),
    target: SIBLING_ROOT,
  },
  'pair-sibling-redirects-to-audited-host': scenario(
    'the audited bare host serves its root and the `www.` host redirects to it: the pair is one site, and the sibling observation alone folds it',
    ['mcp-initialize', 'mcp-server-card'],
    [getAt(SIBLING_ROOT, redirect(BASE)), ...mcpSiteOn('https://example.com')],
  ),
  'pair-apex-unreachable-www-answers': scenario(
    'the bare host gives no answer and the `www.` host answers its root without a redirect: the audit ends unreachable and names the `www.` host as the one that answered',
    ['agent-ua-reachable'],
    [get('/', REFUSED), getAt(SIBLING_ROOT, html(rootHtml()))],
    { unmatched: REFUSED },
  ),
  'pair-www-audited-while-apex-unreachable': {
    ...scenario(
      'the audit starts at the `www.` host while the bare host gives no answer: the `www.` host is its own site, stored under its own name, with no fold recorded',
      ['agent-ua-reachable', 'root-meta-description'],
      [get('/', REFUSED), getAt(SIBLING_ROOT, html(rootHtml()))],
    ),
    target: SIBLING_ROOT,
  },
  'pair-third-host-redirect': scenario(
    'the bare host redirects its root to an unrelated host while the `www.` host does not redirect: no redirect lands on the other host of the pair, so the audit covers the bare host alone',
    ['agent-ua-reachable', 'root-meta-description'],
    [get('/', redirect('https://example.net/')), getAt('https://example.net/', html(rootHtml())), sibling404()],
  ),
  'pair-both-roots-answer': scenario(
    'both roots answer with a page and neither redirects: the two hosts are two sites, and the `www.` host is requested as any other host would be',
    ['agent-ua-reachable', 'root-meta-description'],
    [...baseline(), getAt(SIBLING_ROOT, html(rootHtml()))],
  ),
  'pair-fold-post-redirect-across-pair': {
    ...scenario(
      'the bare host folds into the `www.` host, and the `www.` MCP endpoint answers the discovery POST with a redirect to the same path on the bare host: the hop stays on the site, so discovery records the `www.` endpoint it requested, the lane probes read the bare-host answers, and no declared host is recorded',
      ['mcp-initialize', 'mcp-tools-list'],
      [
        getAt(BASE, redirect(`${WWW_ORIGIN}/`)),
        getAt(`${WWW_ORIGIN}/`, html(rootHtml())),
        postAt(`${WWW_ORIGIN}${MCP_PATH}`, res(307, { location: u(MCP_PATH) }, '')),
        ...cardSurface(),
        ...dualStackMcp({ cors: 'full' }),
      ],
    ),
  },
  'pair-ipv4-literal-no-pair': {
    ...scenario(
      'the target is an IPv4 literal, which is not a dotted domain name, so it has no www/bare pair: the run requests no sibling root, and the audit covers the literal alone',
      ['agent-ua-reachable', 'root-meta-description'],
      movedTo(IPV4_ORIGIN, baseline()),
    ),
    target: `${IPV4_ORIGIN}/`,
  },
  'pair-ipv6-literal-no-pair': {
    ...scenario(
      'the target is a bracketed IPv6 literal, which has no www/bare pair: the run requests no sibling root, and the audit covers the literal alone',
      ['agent-ua-reachable', 'root-meta-description'],
      movedTo(IPV6_ORIGIN, baseline()),
    ),
    target: `${IPV6_ORIGIN}/`,
  },
  'pair-port-kept-on-both-hosts': {
    ...scenario(
      'the target carries a port, which the pair keeps on both hosts: the sibling root is requested at `www.example.com:8443`, and its redirect to the audited host folds the pair, so `site_hosts` lists both hosts with the port',
      ['agent-ua-reachable', 'root-meta-description'],
      [getAt(`${PORT_WWW_ORIGIN}/`, redirect(`${PORT_ORIGIN}/`)), ...movedTo(PORT_ORIGIN, baseline())],
    ),
    target: `${PORT_ORIGIN}/`,
  },
  'pair-overlong-label-no-pair': {
    ...scenario(
      'the target\'s first label is 64 characters, one past the most a domain name label allows, so the host is not a dotted domain name and has no www/bare pair: the run requests no sibling root',
      ['agent-ua-reachable', 'root-meta-description'],
      movedTo(OVERLONG_LABEL_ORIGIN, baseline()),
    ),
    target: `${OVERLONG_LABEL_ORIGIN}/`,
  },
  'pair-overlong-name-no-pair': {
    ...scenario(
      'the target is 267 characters, four 63-character labels under `example.com`, past the 253 a domain name allows, so the host is not a dotted domain name and has no www/bare pair: the run requests no sibling root',
      ['agent-ua-reachable', 'root-meta-description'],
      movedTo(OVERLONG_NAME_ORIGIN, baseline()),
    ),
    target: `${OVERLONG_NAME_ORIGIN}/`,
  },
  'pair-underscore-label-no-pair': {
    ...scenario(
      'the target\'s first label holds an underscore, which a domain name label does not allow, so the host is not a dotted domain name and has no www/bare pair: the run requests no sibling root',
      ['agent-ua-reachable', 'root-meta-description'],
      movedTo(UNDERSCORE_LABEL_ORIGIN, baseline()),
    ),
    target: `${UNDERSCORE_LABEL_ORIGIN}/`,
  },
  'pair-www-single-label-pairs-as-is': {
    ...scenario(
      'the target is `www.` before one label: what follows `www.` is not a dotted domain name, so the host is the bare host of its own pair and the run requests the sibling root at `www.www.example`',
      ['agent-ua-reachable', 'root-meta-description'],
      [getAt(`${WWW_SINGLE_LABEL_SIBLING}/`, NOT_FOUND), ...movedTo(WWW_SINGLE_LABEL_ORIGIN, baseline())],
    ),
    target: `${WWW_SINGLE_LABEL_ORIGIN}/`,
  },

  // ---- http handler ----------------------------------------------------------
  'http-llms-txt-pass': scenario('a 200 llms.txt with a link index passes and retains its body', ['llms-txt'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', md(GUIDE_MD)),
  ]),
  'http-llms-txt-absent': scenario('a 404 on the only candidate is absent', ['llms-txt'], baseline()),
  'http-robots-broken': scenario('a 5xx where a document is expected is broken', ['robots'], [
    ...baseline(),
    get('/robots.txt', SERVER_ERROR),
  ]),
  'http-path-any-second-candidate': scenario('`openapi` passes on its second `path_any` candidate', ['openapi'], [
    ...baseline(),
    get('/openapi.yaml', res(200, { 'content-type': 'application/yaml' }, 'openapi: 3.1.0\ninfo:\n  title: Example\n')),
  ]),
  'http-content-type-mismatch': scenario('a 200 with the wrong content type is broken (present but invalid)', ['json-schemas'], [
    ...baseline(),
    get('/openapi.json', json(OPENAPI)),
    get('/api/schema/input.json', html('<html>not a schema</html>')),
  ]),
  'http-affordance-absent': scenario(
    'a failed body assertion without a status expectation is absent, not broken',
    ['root-meta-description', 'noscript-fallback', 'semantic-html', 'schema-org-jsonld', 'root-link-rel'],
    [get('/', html(rootHtml({ description: false, noscript: false, semantic: false, jsonld: false, linkRel: false })))],
  ),
  'http-mixed-candidates-broken': scenario('across `path_any` candidates a broken candidate outranks absent ones', ['agent-skills'], [
    ...baseline(),
    get('/.well-known/agent-skills/index.json', SERVER_ERROR),
  ]),
  'http-transport-timeout-error': scenario('a timeout on a check without an explicit hang budget is an operational error', ['llms-txt'], [
    ...baseline(),
    get('/llms.txt', TIMEOUT),
  ]),
  'http-get-fast-fail-timeout-broken': scenario(
    'a held-open GET on the MCP endpoint times out against its explicit budget and is broken',
    ['mcp-get-fast-fail'],
    [...baseline(), ...cardSurface(), get(MCP_PATH, TIMEOUT), ...noModernLane(), ...legacyMcp()],
  ),
  'http-get-fast-fail-html-broken': scenario(
    'a GET with Accept text/event-stream that returns 200 HTML is broken',
    ['mcp-get-fast-fail'],
    [
      ...baseline(),
      ...cardSurface(),
      get(MCP_PATH, html('<html>MCP docs</html>'), { accept: 'text/event-stream' }),
      ...noModernLane(),
      ...legacyMcp(),
    ],
  ),
  'http-get-fast-fail-markdown-broken': scenario(
    'a GET with Accept text/event-stream that returns 200 with a markdown body is broken',
    ['mcp-get-fast-fail'],
    [
      ...baseline(),
      ...cardSurface(),
      get(MCP_PATH, md('# MCP\n'), { accept: 'text/event-stream' }),
      ...noModernLane(),
      ...legacyMcp(),
    ],
  ),
  'http-get-fast-fail-sse-pass': scenario(
    'a GET that returns 200 text/event-stream passes',
    ['mcp-get-fast-fail'],
    [
      ...baseline(),
      ...cardSurface(),
      get(
        MCP_PATH,
        res(200, { 'content-type': 'text/event-stream' }, 'event: message\ndata: {}\n\n'),
        { accept: 'text/event-stream' },
      ),
      ...noModernLane(),
      ...legacyMcp(),
    ],
  ),
  'http-header-regex-pass': scenario('Link and Vary header assertions pass on the root headers', ['link-headers', 'markdown-vary'], [
    ...negotiatedRoot(),
  ]),
  'http-header-regex-absent': scenario('Link and Vary header assertions miss when the headers are absent', ['link-headers', 'markdown-vary'], [
    ...negotiatedRoot({ rootHeaders: {}, twinHeaders: {} }),
  ]),
  'http-challenge-interstitial': scenario(
    'an AI user-fetcher that receives a bot challenge page fails the reachability check',
    ['agent-ua-reachable', 'markdown-agent-ua'],
    [
      get('/', html('<html><body>Just a moment...</body></html>', {}, 503), { 'user-agent': AI_UA }),
      get('/', html(rootHtml())),
    ],
  ),
  'http-ua-negotiation': scenario(
    'the CLI and AI user-agent probes receive the markdown twin while the default probe receives HTML',
    ['markdown-cli-ua', 'markdown-agent-ua', 'accept-markdown', 'markdown-accept-plain', 'agent-ua-reachable'],
    negotiatedRoot(),
  ),
  'http-ua-negotiation-absent': scenario(
    'every markdown-shaped request receives HTML, so the twin family is absent',
    ['markdown-cli-ua', 'markdown-agent-ua', 'accept-markdown', 'markdown-accept-plain'],
    [get('/', html(rootHtml(), ROOT_HEADERS))],
  ),
  'http-404-markdown-recovery': scenario(
    'a markdown 404 body with a same-origin recovery link passes, and a real 404 status passes the plain check',
    ['agent-friendly-404', 'agent-friendly-404-md'],
    [
      ...baseline(),
      get('/anc-web-audit-no-such-page', md('# Not found\n\nSee the [sitemap](/sitemap.xml).\n', {}, 404), { accept: 'text/markdown' }),
      get('/anc-web-audit-no-such-page', NOT_FOUND),
    ],
  ),
  'http-404-markdown-no-recovery': scenario(
    'a markdown 404 body without a recovery link misses the same-origin-recovery assertion',
    ['agent-friendly-404-md'],
    [
      ...baseline(),
      get('/anc-web-audit-no-such-page', md('# Not found\n\nGo [home](/).\n', {}, 404), { accept: 'text/markdown' }),
      get('/anc-web-audit-no-such-page', NOT_FOUND),
    ],
  ),
  'http-soft-404': scenario('a 200 shell on an unknown path is a soft 404 and broken', ['agent-friendly-404', 'agent-friendly-404-md'], [
    ...baseline(),
    get('/anc-web-audit-no-such-page', html(rootHtml())),
  ]),
  'http-robots-ai-rules': scenario(
    'robots.txt with AI-crawler rules and content signals passes both gated checks',
    ['robots', 'robots-ai-rules', 'content-signals'],
    [...baseline(), get('/robots.txt', text(ROBOTS_FULL))],
  ),
  'http-robots-no-ai-rules': scenario(
    'robots.txt without a User-agent line or Content-Signal misses both gated checks',
    ['robots-ai-rules', 'content-signals'],
    [...baseline(), get('/robots.txt', text(ROBOTS_NO_AI))],
  ),
  'http-robots-sitemap-html-shell': scenario(
    'a 200 HTML app shell on /robots.txt and /sitemap.xml: both are broken, the sitemap one despite a line that is a URL, and the checks gated on robots.txt read not applicable',
    ['robots', 'sitemap', 'robots-ai-rules', 'content-signals'],
    [
      ...baseline(),
      get('/robots.txt', html(rootHtml())),
      get('/sitemap.xml', html(rootHtml().replace('<body>\n', '<body>\n<pre>\nhttps://example.com/docs\n</pre>\n'))),
    ],
  ),
  'http-path-signal-text-sitemap': scenario(
    'a Content-Signal line limited to a path passes content signals, and a text file with one URL per line passes as a sitemap',
    ['robots', 'content-signals', 'sitemap'],
    [
      ...baseline(),
      get('/robots.txt', text(ROBOTS_PATH_SIGNAL)),
      get('/sitemap.xml', text('https://example.com/\nhttps://example.com/docs/guide\n')),
    ],
  ),
  'http-discovery-cards': scenario(
    'the well-known discovery and auth documents answer with the expected JSON shapes',
    ['a2a-agent-card', 'ard', 'agent-skills', 'security-txt', 'web-bot-auth', 'oauth-discovery', 'api-catalog', 'sitemap', 'llms-full-txt'],
    [...baseline(), ...discoveryAndAuthSurface(), ...apiSurface(), get('/sitemap.xml', res(200, { 'content-type': 'application/xml' }, SITEMAP)), get('/llms-full.txt', text(LLMS_FULL_TXT))],
    { site_type: 'content' },
  ),
  'http-discovery-cards-broken': scenario(
    'discovery documents that answer 200 with the wrong shape are broken',
    ['a2a-agent-card', 'ard', 'agent-skills', 'security-txt', 'web-bot-auth'],
    [
      ...baseline(),
      get('/.well-known/security.txt', text('nothing here')),
      get('/.well-known/http-message-signatures-directory', json({ nope: true })),
      get('/.well-known/agent-card.json', html('<html>card</html>')),
      get(ARD_PATH, json({ version: '1' })),
      get('/.well-known/agent-skills/index.json', json({ tools: [] })),
    ],
  ),
  'ard-legacy-location': scenario(
    'the ARD manifest is published only at the legacy location, /.well-known/ai-catalog.json, and /.well-known/ard.json answers 404: the manifest passes with the superseded advisory',
    ['ard'],
    [...baseline(), get(ARD_LEGACY_PATH, ardManifest(AGENT_CARD_ENTRY))],
  ),
  'ard-representative-queries': scenario(
    'an ARD manifest entry carries one `representativeQueries` string, short of the 2 to 5 ARD v0.91 recommends: the manifest passes with the representative-queries advisory',
    ['ard'],
    [...baseline(), get(ARD_PATH, ardManifest({ ...AGENT_CARD_ENTRY, representativeQueries: ['search the example catalog'] }))],
  ),
  'ard-entry-invalid': scenario(
    'an ARD manifest entry with no `displayName`, an `identifier` that is not an ARD URN, and both `url` and `data` reads broken, naming each problem',
    ['ard'],
    [
      ...baseline(),
      get(
        ARD_PATH,
        ardManifest({
          identifier: 'example-agent',
          type: 'application/a2a-agent-card+json',
          url: 'https://example.com/.well-known/agent-card.json',
          data: { name: 'example' },
        }),
      ),
    ],
  ),

  // ---- legacy-alias-redirects eval -------------------------------------------
  'alias-redirect-pass': scenario('one legacy card path 301s to the canonical card, which is enough to pass', ['mcp-card-legacy-aliases', 'mcp-server-card', 'mcp-usage-doc'], [
    ...baseline(),
    get(CARD_PATH, json(SERVER_CARD)),
    get('/.well-known/mcp.json', redirect(u(CARD_PATH))),
    get('/mcp-skill.md', md('# MCP usage\n')),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp(),
  ]),
  'alias-inline-copy-noncompliant': scenario('a legacy path serving its own copy of the card is noncompliant', ['mcp-card-legacy-aliases'], [
    ...baseline(),
    get(CARD_PATH, json(SERVER_CARD)),
    get('/mcp.json', json(SERVER_CARD)),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp(),
  ]),
  'alias-redirect-away-broken': scenario('a legacy path that 301s away from the canonical card is broken', ['mcp-card-legacy-aliases'], [
    ...baseline(),
    get(CARD_PATH, json(SERVER_CARD)),
    get('/.well-known/mcp', redirect(u('/somewhere-else.json'))),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp(),
  ]),
  'alias-non-permanent-broken': scenario('a 302 to the canonical card signals no canonical intent and is broken', ['mcp-card-legacy-aliases'], [
    ...baseline(),
    get(CARD_PATH, json(SERVER_CARD)),
    get('/.well-known/mcp', redirect(u(CARD_PATH), 302)),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp(),
  ]),
  'alias-unpublished-optional-absent': scenario('no legacy path published at all is optional-absent, never a penalty', ['mcp-card-legacy-aliases'], [
    ...baseline(),
    get(CARD_PATH, json(SERVER_CARD)),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp(),
  ]),

  // ---- cors-preflight ---------------------------------------------------------
  'cors-posture-consistent': scenario('no Allow-Origin on the preflight or the POST is a consistent no-CORS posture: both rows `n_a`', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    ...dualStackMcp({ cors: 'none' }),
  ]),
  'cors-full-pass': scenario('Allow-Origin on both surfaces passes both rows', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    ...dualStackMcp({ cors: 'full' }),
  ]),
  'cors-preflight-only': scenario('the preflight declares CORS but the POST omits Allow-Origin: preflight pass, actual broken', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    ...dualStackMcp({ cors: 'preflight-only' }),
  ]),
  'cors-post-only': scenario('the POST carries Allow-Origin but the preflight does not: preflight broken, actual pass', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    ...dualStackMcp({ cors: 'post-only' }),
  ]),
  'cors-preflight-500-with-acao': scenario('Allow-Origin on a failing preflight is misconfigured: preflight broken, actual classifies from its own POST', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    options(MCP_PATH, res(500, ACAO, 'oops')),
    get(MCP_PATH, text('Method Not Allowed', {}, 405)),
    ...modernMcp(),
    ...legacyMcp({ cors: 'post-only' }),
  ]),
  'cors-preflight-transport-failure': scenario('a transport failure on the preflight suppresses only the preflight row; the actual row classifies from its POST', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    options(MCP_PATH, REFUSED),
    get(MCP_PATH, text('Method Not Allowed', {}, 405)),
    ...modernMcp(),
    ...legacyMcp({ cors: 'post-only' }),
  ]),
  'cors-post-transport-failure-no-cors': scenario('a bare preflight beside a failed POST is an operational unknown, not a declared posture', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    options(MCP_PATH, res(204, {}, '')),
    get(MCP_PATH, text('Method Not Allowed', {}, 405)),
    post(MCP_PATH, REFUSED, { headers: { origin: CORS_ORIGIN } }),
    ...modernMcp(),
    ...legacyMcp(),
  ]),
  'cors-post-rate-limited-no-cors': scenario('a bare preflight beside a POST answered HTTP 408 is an operational unknown on both rows, not a declared posture', ['mcp-cors-preflight', 'mcp-cors-actual'], [
    ...baseline(),
    ...cardSurface(),
    options(MCP_PATH, res(204, {}, '')),
    get(MCP_PATH, text('Method Not Allowed', {}, 405)),
    post(MCP_PATH, text('Request Timeout', {}, 408), { headers: { origin: CORS_ORIGIN } }),
    ...modernMcp(),
    ...legacyMcp(),
  ]),

  // ---- mcp handler -----------------------------------------------------------
  'mcp-dual-stack': scenario('a dual-stack server passes every legacy, modern, conformance and negotiation row', MCP_IDS, [
    ...baseline(),
    ...cardSurface(),
    ...dualStackMcp({ cors: 'full' }),
  ]),
  'mcp-legacy-lane': scenario('a legacy-only server discovered by initialize: legacy rows pass, modern rows read the lane as absent', MCP_IDS, [
    ...baseline(),
    ...legacyOnlyMcp(),
  ]),
  'mcp-modern-lane': scenario('a modern-only server discovered by the header-routed fallback: modern rows pass, legacy rows read the lane as absent', MCP_IDS, [
    ...baseline(),
    ...modernOnlyMcp(),
  ]),
  'mcp-sse-framing': scenario('a legacy tools/list answered as text/event-stream parses the first data line', ['mcp-tools-list'], [
    ...baseline(),
    ...cardSurface(),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp({ toolsFraming: 'sse' }),
  ]),
  'mcp-unpaired-surrogate': scenario(
    "the card names the endpoint, and its `initialize` answer escapes an unpaired surrogate in `serverInfo.name`: the body reads as invalid JSON (RFC 7493 §2.1), so the rows that read the handshake are broken and the name never reaches the scorecard",
    ['mcp-initialize', 'mcp-capabilities'],
    [
      ...baseline(),
      ...cardSurface(),
      ...legacyOnlyMcp({
        initializeResult: { ...INITIALIZE_RESULT, serverInfo: { name: 'example \ud800', version: '1.0.0' } },
      }),
    ],
  ),
  'mcp-open-stream': scenario(
    'a server that answers initialize on a stream it never closes: the seam records the per-check timeout, exactly as a live run does',
    ['mcp-initialize', 'mcp-capabilities'],
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      ...noModernLane(),
      post(MCP_PATH, TIMEOUT, { body_json_method: 'initialize' }),
      ...legacyMcp(),
    ],
  ),
  'mcp-stateful-session': scenario(
    'a stateful server issues a session on initialize, refuses sessionless conformance probes with -32000, and is scored on the re-ask',
    ['mcp-malformed-body', 'mcp-batch-reject', 'mcp-unknown-tool', 'mcp-tools-list', 'mcp-resources-list'],
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      ...noModernLane(),
      post(MCP_PATH, rpcError(-32700, 400), { headers: { 'mcp-session-id': 'sess-1' }, body_contains: 'not-json{{' }),
      post(MCP_PATH, rpcError(-32600, 400), { headers: { 'mcp-session-id': 'sess-1' }, body_contains: '[{' }),
      post(MCP_PATH, rpcError(-32602), { headers: { 'mcp-session-id': 'sess-1' }, body_json_method: 'tools/call' }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT, ACAO), { headers: { 'mcp-session-id': 'sess-1', origin: CORS_ORIGIN } }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { headers: { 'mcp-session-id': 'sess-1' }, body_json_method: 'tools/list' }),
      post(MCP_PATH, rpcResult(RESOURCES_RESULT), { headers: { 'mcp-session-id': 'sess-1' }, body_json_method: 'resources/list' }),
      post(MCP_PATH, rpcError(-32601), { headers: { 'mcp-session-id': 'sess-1' }, body_json_method: 'nonexistent/method' }),
      post(MCP_PATH, res(202, {}, ''), { headers: { 'mcp-session-id': 'sess-1' }, body_json_method: 'notifications/initialized' }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { headers: { accept: 'application/json' }, body_json_method: 'tools/list' }),
      post(MCP_PATH, text('Not Acceptable', {}, 406), { headers: { accept: 'application/xml' } }),
      post(MCP_PATH, rpcResult(INITIALIZE_RESULT, { 'mcp-session-id': 'sess-1' }), { body_json_method: 'initialize' }),
      post(MCP_PATH, rpcError(-32000)),
    ],
  ),
  'mcp-wrong-error-codes': scenario(
    'conformance probes refused under the wrong code are noncompliant; a result where a refusal was required is broken',
    ['mcp-malformed-body', 'mcp-batch-reject', 'mcp-unknown-tool', 'mcp-unknown-method', 'mcp-modern-unknown-method', 'mcp-modern-clientcaps', 'mcp-modern-header-mismatch', 'mcp-modern-version-reject', 'mcp-modern-resources-miss'],
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      post(MCP_PATH, rpcError(-32600), { headers: { 'mcp-protocol-version': UNSUPPORTED_PROTOCOL } }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL, 'mcp-method': 'resources/list' }, body_json_method: 'tools/list' }),
      post(MCP_PATH, rpcResult(DISCOVER_RESULT), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL, 'mcp-method': 'server/discover' } }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL, 'mcp-method': 'tools/list' } }),
      post(MCP_PATH, rpcError(-32000), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL, 'mcp-method': 'nonexistent/method' } }),
      post(MCP_PATH, rpcResult({ contents: [] }), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL, 'mcp-method': 'resources/read' } }),
      post(MCP_PATH, rpcError(-32600, 400), { body_contains: 'not-json{{' }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { body_contains: '[{' }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { headers: { accept: 'application/json' }, body_json_method: 'tools/list' }),
      post(MCP_PATH, text('Not Acceptable', {}, 406), { headers: { accept: 'application/xml' } }),
      post(MCP_PATH, rpcResult(INITIALIZE_RESULT), { body_json_method: 'initialize' }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { body_json_method: 'tools/list' }),
      post(MCP_PATH, rpcResult(RESOURCES_RESULT), { body_json_method: 'resources/list' }),
      post(MCP_PATH, rpcError(-32601), { body_json_method: 'tools/call' }),
      post(MCP_PATH, rpcError(-32602), { body_json_method: 'nonexistent/method' }),
    ],
  ),
  'mcp-garbage-responses': scenario('a discovered endpoint that answers every POST with an HTML 500 is broken on every probed row', MCP_IDS, [
    ...baseline(),
    ...cardSurface(),
    ...mcpEdges(),
    post(MCP_PATH, SERVER_ERROR),
  ]),
  'mcp-typed-http-refusals': scenario(
    'bare HTTP 400/415 refusals with no envelope conform where the row allows them; a bare 404 never does',
    ['mcp-malformed-body', 'mcp-accept-unsatisfiable', 'mcp-batch-reject', 'mcp-unknown-tool'],
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      ...noModernLane(),
      post(MCP_PATH, html('<html>Bad request</html>', {}, 415), { body_contains: 'not-json{{' }),
      post(MCP_PATH, json({ error: 'batch' }, 400), { body_contains: '[{' }),
      post(MCP_PATH, NOT_FOUND, { body_json_method: 'tools/call' }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { headers: { accept: 'application/json' }, body_json_method: 'tools/list' }),
      post(MCP_PATH, html('<html>Bad request</html>', {}, 400), { headers: { accept: 'application/xml' } }),
      post(MCP_PATH, rpcResult(INITIALIZE_RESULT), { body_json_method: 'initialize' }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { body_json_method: 'tools/list' }),
      post(MCP_PATH, rpcResult(RESOURCES_RESULT), { body_json_method: 'resources/list' }),
      post(MCP_PATH, rpcError(-32601), { body_json_method: 'nonexistent/method' }),
    ],
  ),
  'mcp-rate-limited': scenario('a -32099 rate-limit refusal is an operational error on every row, never a penalty', MCP_IDS, [
    ...baseline(),
    ...cardSurface(),
    ...mcpEdges(),
    post(MCP_PATH, rpcError(-32099)),
  ]),
  'mcp-http-rate-limited': scenario(
    'an HTTP 429 or 408 answer is an operational error on every row whatever body rides it, like a -32099 refusal',
    MCP_IDS,
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      post(MCP_PATH, rpcError(-32000, 429), { body_json_method: 'initialize' }),
      post(MCP_PATH, rpcError(-32000, 429), { headers: { 'mcp-method': 'server/discover' } }),
      post(MCP_PATH, text('Request Timeout', {}, 408), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL } }),
      post(MCP_PATH, text('Too Many Requests', { 'retry-after': '60' }, 429)),
    ],
  ),
  'mcp-discover-rate-limited': scenario(
    'a 429 on server/discover alone leaves the modern lane unknown, so the modern rows probe on their own answers instead of reading absent',
    [
      'mcp-server-discover',
      'mcp-modern-tools-list',
      'mcp-modern-unknown-method',
      'mcp-modern-clientcaps',
      'mcp-modern-header-mismatch',
      'mcp-modern-version-reject',
      'mcp-modern-resources-miss',
    ],
    [
      ...baseline(),
      ...cardSurface(),
      post(MCP_PATH, text('Too Many Requests', { 'retry-after': '60' }, 429), { headers: { 'mcp-method': 'server/discover' } }),
      ...dualStackMcp(),
    ],
  ),
  'mcp-edges-rate-limited': scenario(
    'the GET and the preflight answer HTTP 429, the preflight with Allow-Origin, while the Origin-bearing POST carries Allow-Origin: the GET fast-fail and preflight rows are operational errors, and the actual row, which its own Allow-Origin settles, passes',
    ['mcp-get-fast-fail', 'mcp-cors-preflight', 'mcp-cors-actual'],
    [
      ...baseline(),
      ...cardSurface(),
      options(MCP_PATH, text('Too Many Requests', { ...ACAO, 'retry-after': '60' }, 429)),
      get(MCP_PATH, text('Too Many Requests', { 'retry-after': '60' }, 429)),
      ...modernMcp(),
      ...legacyMcp({ cors: 'post-only' }),
    ],
  ),
  'mcp-www-authenticate': scenario(
    'an endpoint that answers legacy POSTs with a 401 whose challenge names no metadata, while root RFC 9728 metadata names it: it requires signing in, so the legacy session rows, the resources rows, and every row a 401 answers read auth-required, and the challenge satisfies the mcp-auth antecedent; its modern lane refuses server/discover with a method-not-found and no 401, an answer a token would not change, so the modern session rows read absent as they do on an open server',
    ['mcp-initialize', 'mcp-server-discover', 'mcp-auth-challenge', 'oauth-protected-resource', 'auth-md'],
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      ...noModernLane(),
      post(MCP_PATH, res(401, { 'content-type': 'application/json', 'www-authenticate': 'Bearer realm="mcp"' }, '{"error":"unauthorized"}')),
      get('/.well-known/oauth-protected-resource', json({ resource: 'https://example.com/mcp', authorization_servers: ['https://example.com'] })),
    ],
  ),
  'mcp-negotiation-defects': scenario(
    'a stream answered to a JSON-only client is broken and a 200 with an unasked-for type is noncompliant',
    ['mcp-accept-json', 'mcp-accept-unsatisfiable'],
    [
      ...baseline(),
      ...cardSurface(),
      ...mcpEdges(),
      ...noModernLane(),
      post(MCP_PATH, res(200, { 'content-type': 'text/event-stream' }, `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: TOOLS_RESULT })}\n\n`), { headers: { accept: 'application/json' } }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { headers: { accept: 'application/xml' } }),
      ...legacyMcp(),
    ],
  ),
  'mcp-resources-unadvertised': scenario('capabilities that omit resources gate both resources rows to `n_a`', ['mcp-resources-list', 'mcp-modern-resources-miss'], [
    ...baseline(),
    ...cardSurface(),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp({ initializeResult: { ...INITIALIZE_RESULT, capabilities: { tools: {} } } }),
  ]),
  'mcp-resources-empty-broken': scenario('resources advertised but resources/list returns an empty array is broken', ['mcp-resources-list'], [
    ...baseline(),
    ...cardSurface(),
    ...mcpEdges(),
    ...noModernLane(),
    post(MCP_PATH, rpcResult({ resources: [] }), { body_json_method: 'resources/list' }),
    ...legacyMcp(),
  ]),
  'mcp-capabilities-empty': scenario('an initialize result with empty capabilities passes initialize but is broken on the capabilities row', ['mcp-initialize', 'mcp-capabilities'], [
    ...baseline(),
    ...cardSurface(),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp({ initializeResult: { serverInfo: { name: 'example' }, protocolVersion: LEGACY_PROTOCOL, capabilities: {} } }),
  ]),
  'mcp-card-off-origin': scenario('a card declaring an off-origin endpoint is recorded and never probed; discovery falls through to initialize', ['mcp-server-card', 'mcp-initialize'], [
    ...baseline(),
    get(CARD_PATH, json({ ...SERVER_CARD, mcp_endpoint: 'https://mcp.example.net/mcp' })),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp(),
  ]),
  'mcp-card-no-endpoint-field': scenario('a card without an endpoint field that names its server in `serverInfo` is SEP-1649-shaped and passes the card check with the superseded advisory, while discovery falls through to initialize', ['mcp-server-card', 'mcp-initialize'], [
    ...baseline(),
    get(CARD_PATH, json({ name: 'example', serverInfo: { name: 'example' } })),
    ...mcpEdges(),
    ...noModernLane(),
    ...legacyMcp(),
  ]),

  // ---- discovery order: SEP-2127 catalog, card suffix, SEP-1649 --------------
  'discovery-catalog-card': scenario(
    'an ARD manifest entry names a SEP-2127 card on the audited origin; its streamable-http remote is the endpoint, so no common path receives a POST, and the card passes the card check',
    ['ard', 'mcp-initialize', 'mcp-server-card'],
    [
      ...baseline(),
      get(ARD_PATH, ardManifest(cardEntry({ url: u(CARD_SUFFIX_PATH) }))),
      get(CARD_SUFFIX_PATH, cardDocument(SEP_2127_CARD)),
      ...legacyOnlyMcp(),
    ],
  ),
  'discovery-catalog-inline-card': scenario(
    'an ARD manifest entry carries its SEP-2127 card inline; the card is read in place and its remote is the endpoint',
    ['ard', 'mcp-initialize'],
    [...baseline(), get(ARD_PATH, ardManifest(cardEntry({ data: SEP_2127_CARD }))), ...legacyOnlyMcp()],
  ),
  'discovery-catalog-declarations': scenario(
    'catalog cards off the audited origin or behind a URL template are declared, never requested; discovery falls through to initialize',
    ['mcp-initialize'],
    [
      ...baseline(),
      get(
        ARD_PATH,
        ardManifest(
          cardEntry({ url: 'https://cards.example.net/example/server-card' }),
          cardEntry({ data: { ...SEP_2127_CARD, remotes: [{ type: 'streamable-http', url: 'https://{tenant}.example.com/mcp' }] } }),
        ),
      ),
      ...legacyOnlyMcp(),
    ],
  ),
  'discovery-suffix-card': scenario(
    'no catalog and no well-known card: initialize finds the endpoint, and the SEP-2127 card under the endpoint at /mcp/server-card is the card of record',
    ['mcp-initialize'],
    [...baseline(), get(CARD_SUFFIX_PATH, cardDocument(SEP_2127_CARD)), ...legacyOnlyMcp()],
  ),
  'discovery-suffix-card-no-remotes': scenario(
    'no catalog and no well-known card: initialize finds the endpoint, and the card at /mcp/server-card carries the SEP-2127 $schema and every required field but no remotes, which the extension schema allows: it is the card of record and passes the card check',
    ['mcp-server-card'],
    [...baseline(), get(CARD_SUFFIX_PATH, cardDocument(SEP_2127_CARD_WITHOUT_REMOTES)), ...legacyOnlyMcp()],
  ),
  'mcp-server-card-unparseable': scenario(
    'the well-known card answers 200 as application/json with a body that does not parse: the card is published, so the card check reads broken rather than absent',
    ['mcp-server-card'],
    [...baseline(), get(CARD_PATH, res(200, { 'content-type': 'application/json' }, '{"name": "example",')), ...legacyOnlyMcp()],
  ),
  'mcp-server-card-html-200': scenario(
    'the well-known card path answers 200 with the HTML app shell, a soft 404: no card is published, so the card check reads absent',
    ['mcp-server-card'],
    [...baseline(), get(CARD_PATH, html(rootHtml())), ...legacyOnlyMcp()],
  ),
  'mcp-server-card-missing-field': scenario(
    'an ARD manifest names a SEP-2127 card that omits the required name: its remote is still the endpoint, and the card check reads broken naming the missing field',
    ['mcp-server-card'],
    [
      ...baseline(),
      get(ARD_PATH, ardManifest(cardEntry({ url: u(CARD_SUFFIX_PATH) }))),
      get(CARD_SUFFIX_PATH, cardDocument(SEP_2127_CARD_WITHOUT_NAME)),
      ...legacyOnlyMcp(),
    ],
  ),
  'discovery-legacy-card': scenario(
    'a SEP-1649 card at the well-known path names the endpoint in transport.url; no common path receives a POST and the card suffix answers 404',
    ['mcp-server-card', 'mcp-initialize'],
    [
      ...baseline(),
      get(CARD_PATH, json({ name: 'example', transport: { type: 'streamable-http', url: 'https://example.com/mcp' } })),
      ...legacyOnlyMcp(),
    ],
  ),
  'discovery-card-generations-auth': scenario(
    'an inline SEP-2127 catalog card and a SEP-1649 card declaring authentication name one endpoint that never answers 401; the catalog card wins the endpoint and the SEP-1649 declaration still satisfies the auth antecedents, so the OAuth rows are scored',
    ['oauth-protected-resource', 'auth-md'],
    [
      ...baseline(),
      get(ARD_PATH, ardManifest(cardEntry({ data: SEP_2127_CARD }))),
      get(CARD_PATH, json(SERVER_CARD_WITH_AUTH)),
      ...legacyOnlyMcp(),
      get('/.well-known/oauth-protected-resource', json({ resource: 'https://example.com/mcp', authorization_servers: ['https://example.com'] })),
      get('/.well-known/auth.md', md('# Auth\n\nRegister at /signup, then send a bearer token.\n')),
    ],
  ),

  // ---- declared-host follow ---------------------------------------------------
  'follow-card-admit': scenario(
    'the card names an endpoint on another host, whose own card at `<endpoint>/server-card` names it: the MCP rows are scored there',
    FOLLOWED_IDS,
    [
      ...baseline(),
      declaringCard(DECLARED_ENDPOINT),
      selfNamingCard(DECLARED_ENDPOINT),
      ...legacyOnlyMcp({ endpoint: DECLARED_ENDPOINT, cors: 'full' }),
    ],
  ),
  'follow-catalog-card-document': scenario(
    'the ARD manifest names, by URL, the SEP-2127 card at `<endpoint>/server-card` on another host, and no well-known card exists: the follow slice reads that card, its remote is the endpoint of record, and the card passes the card check there',
    ['mcp-server-card', 'mcp-initialize'],
    [
      ...baseline(),
      get(ARD_PATH, ardManifest(cardEntry({ url: `${DECLARED_ENDPOINT}/server-card` }))),
      selfNamingCard(DECLARED_ENDPOINT),
      ...legacyOnlyMcp({ endpoint: DECLARED_ENDPOINT, cors: 'full' }),
    ],
  ),
  'follow-host-catalog-card': scenario(
    "the well-known SEP-1649 card names an endpoint on another host that serves no card at `<endpoint>/server-card`, but its host's own ARD manifest lists, by URL, a SEP-2127 card naming it: that card admits the endpoint and, outranking the SEP-1649 card, passes the card check with no advisory",
    ['mcp-server-card'],
    [
      ...baseline(),
      declaringCard(DECLARED_ENDPOINT),
      get(`https://mcp.example.net${ARD_PATH}`, ardManifest(cardEntry({ url: 'https://mcp.example.net/cards/mcp.json' }))),
      get('https://mcp.example.net/cards/mcp.json', cardDocument({ ...SEP_2127_CARD, remotes: [{ type: 'streamable-http', url: DECLARED_ENDPOINT }] })),
      ...legacyOnlyMcp({ endpoint: DECLARED_ENDPOINT, cors: 'full' }),
    ],
  ),
  'follow-reciprocity-refused': scenario(
    'the declared endpoint answers GET with 405 and Allow: POST but publishes no card, catalog entry, or metadata naming it: no wire probe, and the MCP rows name the host that did not confirm it',
    FOLLOWED_IDS,
    [
      ...baseline(),
      declaringCard(DECLARED_ENDPOINT),
      get(DECLARED_ENDPOINT, text('Method Not Allowed', { allow: 'POST' }, 405)),
    ],
  ),
  'follow-redirect-hop': scenario(
    'the declared endpoint redirects once to another public host whose card names the final URL: the final URL is the endpoint and the trail records both',
    FOLLOWED_IDS,
    [
      ...baseline(),
      declaringCard(DECLARED_ENDPOINT),
      get(DECLARED_ENDPOINT, redirect(REDIRECTED_ENDPOINT, 302)),
      selfNamingCard(REDIRECTED_ENDPOINT),
      ...legacyOnlyMcp({ endpoint: REDIRECTED_ENDPOINT, cors: 'full' }),
    ],
  ),
  'follow-own-redirect-admit': scenario(
    "the audited site's /mcp answers the discovery POSTs with a 307 to another host whose card at `<endpoint>/server-card` names it: no POST follows the redirect, the target is confirmed like a declared endpoint, and the MCP rows are scored there",
    FOLLOWED_IDS,
    [
      ...baseline(),
      post(MCP_PATH, redirect(REDIRECTED_ENDPOINT, 307)),
      selfNamingCard(REDIRECTED_ENDPOINT),
      ...legacyOnlyMcp({ endpoint: REDIRECTED_ENDPOINT, cors: 'full' }),
    ],
  ),
  'follow-own-redirect-refused': scenario(
    "the audited site's /mcp answers the discovery POSTs with a 307 to another host that publishes nothing naming that URL: no POST or OPTIONS reaches the host, and the MCP rows name the host that did not confirm it",
    FOLLOWED_IDS,
    [...baseline(), post(MCP_PATH, redirect(DECLARED_ENDPOINT, 307))],
  ),
  'follow-host-cap': scenario(
    'four declared hosts each redirect into a private range and are blocked; the fifth exceeds the per-audit host cap and is never requested',
    ['mcp-initialize'],
    [
      ...baseline(),
      get(
        ARD_PATH,
        ardManifest(
          ...[1, 2, 3, 4].map((n) =>
            cardEntry({ data: { ...SEP_2127_CARD, remotes: [{ type: 'streamable-http', url: `https://h${n}.example.net/mcp` }] } }),
          ),
        ),
      ),
      declaringCard('https://h5.example.net/mcp'),
      ...[1, 2, 3, 4].map((n) => get(`https://h${n}.example.net/mcp`, redirect('http://10.0.0.1/mcp', 302))),
    ],
  ),
  'follow-disabled': scenario(
    'the same declared endpoint as follow-card-admit with following off: nothing off the audited origin is requested and the MCP rows read follow-disabled',
    FOLLOWED_IDS,
    [
      ...baseline(),
      declaringCard(DECLARED_ENDPOINT),
      selfNamingCard(DECLARED_ENDPOINT),
      ...legacyOnlyMcp({ endpoint: DECLARED_ENDPOINT, cors: 'full' }),
    ],
    { follow_declarations: false },
  ),
  'follow-http-declarations': scenario(
    'the ARD manifest names an https endpoint that redirects to http, the card names an http endpoint, and the api-catalog anchors an http API host whose description is http, each host answering as one the audit would follow: nothing is requested over http, every entry reads not-followed with reason insecure-scheme (the redirected one with its hop as the final URL), and no MCP or API row is evaluated at any of them: the API rows read absent, as nothing declared over http earns more than a missing API',
    ['mcp-initialize', 'openapi', 'json-errors'],
    [
      ...baseline(),
      get(
        ARD_PATH,
        ardManifest(cardEntry({ data: { ...SEP_2127_CARD, remotes: [{ type: 'streamable-http', url: REDIRECTED_ENDPOINT }] } })),
      ),
      get(REDIRECTED_ENDPOINT, redirect(HTTP_REDIRECT_HOP, 302)),
      selfNamingCard(HTTP_REDIRECT_HOP),
      declaringCard(HTTP_DECLARED_ENDPOINT),
      selfNamingCard(HTTP_DECLARED_ENDPOINT),
      ...legacyOnlyMcp({ endpoint: HTTP_DECLARED_ENDPOINT, cors: 'full' }),
      get(
        '/.well-known/api-catalog',
        linkset({
          anchor: 'http://api.example.net/',
          'service-desc': [{ href: 'http://api.example.net/openapi.json', type: 'application/openapi+json' }],
        }),
      ),
      get('http://api.example.net/openapi.json', json(OPENAPI)),
      get(`http://api.example.net${API_PROBE_PATH}`, json(API_ERROR, 404)),
    ],
  ),

  // ---- endpoints that require sign-in ----------------------------------------
  'auth-own-endpoint': scenario(
    "the audited site's /mcp answers every POST with a 401 whose challenge names same-host RFC 9728 metadata naming it: the endpoint is found with sign-in required, rows that need no session are scored, and the rest read auth-required",
    [...SIGN_IN_IDS, ...ENFORCEMENT_IDS, 'oauth-protected-resource'],
    [
      ...baseline(),
      ...protectedMcp(MCP_PATH, u(PROTECTED_RESOURCE_PATH)),
      get(PROTECTED_RESOURCE_PATH, json({ resource: u(MCP_PATH), authorization_servers: [AUTH_SERVER] })),
    ],
  ),
  'auth-declared-endpoint': scenario(
    "the card names a root endpoint on another host that answers 401 and publishes metadata naming it without the trailing slash: the metadata admits it, and the MCP rows are scored there with sign-in required",
    [...SIGN_IN_IDS, ...ENFORCEMENT_IDS, 'oauth-protected-resource'],
    [
      ...baseline(),
      declaringCard('https://mcp.example.net/'),
      ...protectedMcp('https://mcp.example.net/', `https://mcp.example.net${PROTECTED_RESOURCE_PATH}`),
      get(
        `https://mcp.example.net${PROTECTED_RESOURCE_PATH}`,
        json({ resource: 'https://mcp.example.net', authorization_servers: [AUTH_SERVER] }),
      ),
    ],
  ),
  'auth-enforcement-defects': scenario(
    "an endpoint that requires sign-in lists an http authorization server and serves a legacy tools/list without a token: the challenge row passes, the metadata row is broken, and the refusal row is noncompliant",
    ENFORCEMENT_IDS,
    [
      ...baseline(),
      post(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH)), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL } }),
      post(MCP_PATH, rpcResult(TOOLS_RESULT), { body_json_method: 'tools/list' }),
      post(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH))),
      get(PROTECTED_RESOURCE_PATH, json({ resource: u(MCP_PATH), authorization_servers: ['http://auth.example.com'] })),
    ],
  ),
  'auth-servers-mixed': scenario(
    "an endpoint that requires sign-in lists a public https authorization server between an http one and one on a private address: an agent can still sign in through the usable server, so the metadata row is noncompliant and names both unusable entries, and none of the three is requested",
    ['mcp-auth-servers'],
    [
      ...baseline(),
      ...protectedMcp(MCP_PATH, u(PROTECTED_RESOURCE_PATH)),
      get(
        PROTECTED_RESOURCE_PATH,
        json({
          resource: u(MCP_PATH),
          authorization_servers: ['http://auth.example.com', AUTH_SERVER, 'https://10.0.0.1/oauth'],
        }),
      ),
    ],
  ),
  'auth-modern-only': scenario(
    "a modern-only server behind OAuth at the audited site's /mcp refuses every legacy POST at HTTP 200 with a JSON-RPC error before reading a token, while every modern POST draws a 401 naming same-host RFC 9728 metadata that names it: the endpoint is found with sign-in required, the modern session rows and the resources rows read auth-required, the legacy session rows read the legacy refusal as they do on an open modern-only server, and the refusal row is asked on the modern lane, where it passes",
    ['mcp-server-discover', 'mcp-modern-tools-list', 'mcp-tools-list', 'mcp-auth-enforced'],
    [
      ...baseline(),
      post(MCP_PATH, rpcError(-32700, 400), { body_contains: 'not-json{{' }),
      post(MCP_PATH, rpcError(-32022, 400, { supported: [MODERN_PROTOCOL] }), {
        headers: { 'mcp-protocol-version': UNSUPPORTED_PROTOCOL },
      }),
      post(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH)), { headers: { 'mcp-protocol-version': MODERN_PROTOCOL } }),
      post(MCP_PATH, { ...rpcError(-32022, 200, { supported: [MODERN_PROTOCOL] }), headers: { 'content-type': 'application/json', ...ACAO } }, {
        headers: { origin: CORS_ORIGIN },
      }),
      post(MCP_PATH, rpcError(-32022, 200, { supported: [MODERN_PROTOCOL] })),
      options(MCP_PATH, res(204, ACAO, '')),
      get(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH))),
      get(PROTECTED_RESOURCE_PATH, json({ resource: u(MCP_PATH), authorization_servers: [AUTH_SERVER] })),
    ],
  ),
  'auth-open-endpoint': scenario(
    'an open server whose card documents that no sign-in is required: no wire probe draws a 401, so the sign-in rows are `n_a`',
    ENFORCEMENT_IDS,
    [...baseline(), get(CARD_PATH, json({ ...SERVER_CARD, authentication: { required: false } })), ...legacyOnlyMcp()],
  ),
  'auth-bare-401': scenario(
    "the audited site's /mcp answers 401 with no challenge and no metadata names it: a bare 401 is refusal evidence, so no endpoint is found",
    ['mcp-initialize'],
    [...baseline(), post(MCP_PATH, challenge401(null))],
  ),
  'auth-echoing-gateway': scenario(
    "the audited site's /mcp answers 401 naming path-suffixed metadata, but the host answers a nonsense path's metadata with that path as its resource too: the metadata confirms nothing, so no endpoint is found",
    ['mcp-initialize'],
    [
      ...baseline(),
      post(MCP_PATH, challenge401(u(`${PROTECTED_RESOURCE_PATH}${MCP_PATH}`))),
      get(`${PROTECTED_RESOURCE_PATH}${MCP_PATH}`, json({ resource: u(MCP_PATH), authorization_servers: [AUTH_SERVER] })),
      get(
        `${PROTECTED_RESOURCE_PATH}/anc-web-audit-no-such-resource`,
        json({ resource: u('/anc-web-audit-no-such-resource'), authorization_servers: [AUTH_SERVER] }),
      ),
    ],
  ),
  'auth-echo-unanswered': scenario(
    "the audited site's card declares its /mcp, which answers every POST with a 401 naming same-host root RFC 9728 metadata that names it, and the metadata read at a nonsense path draws a 503: the card already made the endpoint of record, so an echo read that got no answer leaves sign-in settled, the rows the 401s answer read auth-required, and none reads broken",
    ['mcp-initialize', 'mcp-tools-list', ...ENFORCEMENT_IDS],
    [
      ...baseline(),
      get(CARD_PATH, json(SERVER_CARD)),
      ...protectedMcp(MCP_PATH, u(PROTECTED_RESOURCE_PATH)),
      get(PROTECTED_RESOURCE_PATH, json({ resource: u(MCP_PATH), authorization_servers: [AUTH_SERVER] })),
      get(`${PROTECTED_RESOURCE_PATH}/anc-web-audit-no-such-resource`, text('upstream error', {}, 503)),
    ],
  ),
  'auth-later-401': scenario(
    "the audited site's /mcp serves initialize without a token and refuses server/discover with a method-not-found, while every other request it reads a token for draws a 401 naming same-host RFC 9728 metadata that names it: no handshake asked for sign-in, so the endpoint presents the open design and the sign-in rows are `n_a`, and each later row whose 401 that metadata backs reads auth-required rather than broken",
    ['mcp-capabilities', 'mcp-tools-list', 'mcp-resources-list', 'mcp-unknown-tool', 'mcp-accept-json', 'mcp-auth-enforced'],
    [
      ...baseline(),
      post(MCP_PATH, rpcError(-32700, 400), { body_contains: 'not-json{{' }),
      post(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH), ACAO), { headers: { origin: CORS_ORIGIN } }),
      post(MCP_PATH, rpcResult(INITIALIZE_RESULT), { body_json_method: 'initialize' }),
      post(MCP_PATH, rpcError(-32601), { headers: { 'mcp-method': 'server/discover' } }),
      post(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH))),
      options(MCP_PATH, res(204, ACAO, '')),
      get(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH))),
      get(PROTECTED_RESOURCE_PATH, json({ resource: u(MCP_PATH), authorization_servers: [AUTH_SERVER] })),
    ],
  ),

  // ---- dns-doh ---------------------------------------------------------------
  'dns-aid-pass': scenario('the first resolver answers Status 0 with a record for the index name', ['dns-aid'], [
    ...baseline(),
    ...dnsAll((name) => (name.startsWith('_index') ? dohAnswer(name) : DOH_NXDOMAIN)),
  ]),
  'dns-aid-nxdomain': scenario('every name resolves NXDOMAIN: absent, which a MAY finalizes as optional-absent', ['dns-aid'], [
    ...baseline(),
    ...dnsAll(() => DOH_NXDOMAIN),
  ]),
  'dns-aid-resolver-fallback': scenario('the first resolver fails at the resolver level and the second answers', ['dns-aid'], [
    ...baseline(),
    ...DOH_NAMES.map((name) => dohGet(DOH_RESOLVERS[0], name, text('gateway error', {}, 502))),
    ...DOH_NAMES.map((name) => dohGet(DOH_RESOLVERS[1], name, name.startsWith('_mcp') ? dohAnswer(name) : DOH_NXDOMAIN)),
  ]),
  'dns-aid-resolvers-unreachable': scenario('every resolver fails at the transport level: an operational error, not an absence', ['dns-aid'], [
    ...baseline(),
    ...dnsAll(() => REFUSED),
  ]),

  // ---- auth-md ----------------------------------------------------------------
  'auth-md-pass': scenario('a markdown auth document passes once the auth antecedent holds', ['auth-md', 'oauth-discovery'], [
    ...baseline(),
    get('/.well-known/openid-configuration', json({ issuer: 'https://example.com', authorization_endpoint: 'https://example.com/authorize' })),
    get('/.well-known/auth.md', md('# Auth\n\nRegister at /signup.\n')),
  ]),
  'auth-md-html-broken': scenario('an HTML page at the auth.md path is present but malformed', ['auth-md'], [
    ...baseline(),
    get('/.well-known/openid-configuration', json({ issuer: 'https://example.com' })),
    get('/.well-known/auth.md', html('<html><body>Auth</body></html>')),
  ]),
  'auth-md-absent': scenario('no auth document at either path is absent, which a MAY finalizes as optional-absent', ['auth-md'], [
    ...baseline(),
    get('/.well-known/openid-configuration', json({ issuer: 'https://example.com' })),
  ]),
  'auth-md-bare-heading': scenario('a document without a content type but opening with a markdown heading still passes', ['auth-md'], [
    ...baseline(),
    get('/.well-known/openid-configuration', json({ issuer: 'https://example.com' })),
    get('/auth.md', res(200, {}, '# Auth\n\nSend a token.\n')),
  ]),

  // ---- webmcp ------------------------------------------------------------------
  'webmcp-script-asset': scenario('a `webmcp` script asset in the root HTML passes and names the marker', ['webmcp'], [
    get('/', html(rootHtml())),
  ]),
  'webmcp-model-context': scenario('an inline navigator.modelContext registration passes', ['webmcp'], [
    get('/', html(`${rootHtml({ webmcp: false }).replace('</body>', '<script>navigator.modelContext.registerTool({name:"x"})</script>\n</body>')}`)),
  ]),
  'webmcp-mention-only': scenario('prose naming the Model Context Protocol is not WebMCP exposure', ['webmcp'], [
    get('/', html(rootHtml({ webmcp: false }).replace('<h1>Example</h1>', '<h1>Example</h1><p>We publish a Model Context Protocol server and a WebMCP guide.</p>'))),
  ]),

  // ---- scoped-llms -------------------------------------------------------------
  'scoped-llms-pass': scenario('a valid scoped llms.txt under a section linked from the root index passes', ['llms-txt-scoped', 'llms-full-txt-scoped'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/llms-full.txt', text(LLMS_FULL_TXT)),
    get('/docs/llms.txt', text(SCOPED_LLMS)),
    get('/docs/llms-full.txt', text(LLMS_FULL_TXT)),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', md(GUIDE_MD)),
  ], { site_type: 'content' }),
  'scoped-llms-broken': scenario('a present but malformed scoped file is broken', ['llms-txt-scoped'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/docs/llms.txt', text('just some words with no heading or links')),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', md(GUIDE_MD)),
  ], { site_type: 'content' }),
  'scoped-llms-absent': scenario('every scoped candidate 404s: absent, which a MAY finalizes as optional-absent', ['llms-txt-scoped', 'llms-full-txt-scoped'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/llms-full.txt', text(LLMS_FULL_TXT)),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', md(GUIDE_MD)),
  ], { site_type: 'content' }),
  'scoped-llms-sitemap-dirs': scenario('section directories come from the sitemap too, and a private-IP href is never enumerated', ['llms-txt-scoped'], [
    ...baseline(),
    get('/llms.txt', text('# Example\n\n> Summary\n\n- [Private](http://10.0.0.5/docs/x.md)\n- [Off-site](https://other.example.net/docs/y.md)\n\n## When to use\n\nAlways.\n')),
    get('/sitemap.xml', res(200, { 'content-type': 'application/xml' }, SITEMAP)),
    get('/blog/llms.txt', text('# Blog\n\n- [Hello](/blog/hello.md)\n')),
  ], { site_type: 'content' }),

  // ---- markdown-frontmatter ----------------------------------------------------
  'frontmatter-pass': scenario('a markdown twin opening with a terminated frontmatter block passes', ['markdown-frontmatter'], negotiatedRoot()),
  'frontmatter-unterminated-broken': scenario('a leading fence with a key line but no terminator is broken', ['markdown-frontmatter'], negotiatedRoot({
    twin: '---\ntitle: Example\n\n# Example\n',
  })),
  'frontmatter-no-key-line-broken': scenario('a fence pair enclosing no key line is broken', ['markdown-frontmatter'], negotiatedRoot({
    twin: '---\n# not a key\n---\n\n# Example\n',
  })),
  'frontmatter-absent': scenario('a twin opening with prose is absent, which a MAY finalizes as optional-absent', ['markdown-frontmatter'], negotiatedRoot({
    twin: TWIN_PLAIN,
  })),
  'frontmatter-crlf-pass': scenario('CRLF line endings and a leading BOM are tolerated', ['markdown-frontmatter'], negotiatedRoot({
    twin: `﻿${TWIN_WITH_FRONTMATTER.replaceAll('\n', '\r\n')}`,
  })),

  // ---- content-without-js ------------------------------------------------------
  'content-rich-pass': scenario('rich HTML with an H1 and visible text passes without probing the twin', ['content-without-js'], [
    get('/', html(rootHtml())),
  ]),
  'content-thin-twin-na': scenario('thin HTML softened by a live llms.txt content link is `n_a`', ['content-without-js'], [
    get('/', html(rootHtml({ rich: false }))),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', md(GUIDE_MD)),
  ]),
  'content-thin-absent': scenario('thin HTML with no llms.txt is absent', ['content-without-js'], [get('/', html(rootHtml({ rich: false })))]),
  'content-thin-dead-links-absent': scenario('thin HTML whose llms.txt links do not resolve is absent', ['content-without-js', 'llms-txt-links'], [
    get('/', html(rootHtml({ rich: false }))),
    get('/llms.txt', text(LLMS_TXT_FULL)),
  ]),
  'content-non-2xx-broken': scenario('a rich root served with a 5xx is broken, not a pass', ['content-without-js'], [
    get('/', html(rootHtml(), {}, 500)),
  ]),

  // ---- llms-txt-quality --------------------------------------------------------
  'llms-quality-pass': scenario('an llms.txt with an H1, a summary, resolving links and a when-to-use heading passes the trio', ['llms-txt-format', 'llms-txt-links', 'llms-txt-when-to-use'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', md(GUIDE_MD)),
  ]),
  'llms-quality-angle-bracket-pass': scenario(
    'an llms.txt link whose destination sits in angle brackets and holds a space and parentheses is fetched without the brackets, and the links row passes',
    ['llms-txt-links'],
    [
      ...baseline(),
      get('/llms.txt', text(LLMS_TXT_ANGLE_LINK)),
      get('/docs/getting%20started%20(v2).md', md(GUIDE_MD)),
      get('/docs/api.md', md(GUIDE_MD)),
    ],
  ),
  'llms-quality-h1-only': scenario('an llms.txt with only an H1 misses format, has no links to follow, and has no when-to-use heading', ['llms-txt-format', 'llms-txt-links', 'llms-txt-when-to-use'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_H1_ONLY)),
  ]),
  'llms-quality-broken-link': scenario('a link that answers 5xx makes the links row broken', ['llms-txt-links'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/docs/guide.md', md(GUIDE_MD)),
    get('/docs/api.md', SERVER_ERROR),
  ]),
  'llms-quality-dead-link': scenario('a link that answers 404 makes the links row absent', ['llms-txt-links'], [
    ...baseline(),
    get('/llms.txt', text(LLMS_TXT_FULL)),
    get('/docs/guide.md', md(GUIDE_MD)),
  ]),
  'llms-quality-dead-and-http-link': scenario(
    'an llms.txt that lists a dead link and an http link: the http link is never requested, though it would answer with a server error that would read broken, and the dead link decides the links row, which reads absent',
    ['llms-txt-links'],
    [
      ...baseline(),
      get('/llms.txt', text(LLMS_TXT_HTTP_LINK)),
      get('/docs/guide.md', md(GUIDE_MD)),
      get(HTTP_LINK, SERVER_ERROR),
    ],
  ),
  'llms-quality-http-link': scenario(
    'an llms.txt that lists an http link beside resolving https links: the http link is never requested, though it would answer, and the links row reads noncompliant naming it',
    ['llms-txt-links'],
    [
      ...baseline(),
      get('/llms.txt', text(LLMS_TXT_HTTP_LINK)),
      get('/docs/guide.md', md(GUIDE_MD)),
      get('/docs/api.md', md(GUIDE_MD)),
      get(HTTP_LINK, md(GUIDE_MD)),
    ],
  ),

  // ---- api-hygiene -------------------------------------------------------------
  'api-hygiene-pass': scenario('a documented 4xx GET answered with a JSON error body and rate-limit headers passes both rows', ['json-errors', 'rate-limit-headers'], [
    ...baseline(),
    ...apiSurface(),
  ]),
  'api-hygiene-html-error': scenario('an HTML error body on the API probe is broken and carries no rate-limit header', ['json-errors', 'rate-limit-headers'], [
    ...baseline(),
    ...apiSurface({ errorBody: html('<html><body>Not found</body></html>', {}, 404) }),
  ]),
  'api-hygiene-fallback-path': scenario('with no usable OpenAPI body the probe falls back to the well-known nonsense path', ['json-errors', 'rate-limit-headers'], [
    ...baseline(),
    get(API_FALLBACK_PATH, json({ error: 'not_found' }, 404, { 'x-ratelimit-remaining': '59' })),
  ], { site_type: 'api' }),
  'api-hygiene-json-200': scenario('a 200 JSON body where a client error was expected is absent for json-errors', ['json-errors'], [
    ...baseline(),
    get('/openapi.json', json(OPENAPI)),
    get(API_PROBE_PATH, json({ items: [] })),
  ]),
  'api-anchor-hosts': scenario(
    'a Stripe-shaped api-catalog anchors two API hosts and an MCP endpoint with no service-desc: the OpenAPI row scores each declared description where it is hosted (JSON on one host, YAML on the other), the hygiene rows probe each anchor host once (the documented 4xx path, then the nonsense path) and list both hosts in anchor order, JSON errors pass and rate-limit headers are missing at both, the third anchor is recorded not followed and never requested, and no hygiene probe reaches the audited site',
    ['openapi', 'api-catalog', 'json-errors', 'rate-limit-headers'],
    [
      ...baseline(),
      get(
        '/.well-known/api-catalog',
        linkset(
          {
            anchor: 'https://api.example.net/',
            'service-desc': [{ href: 'https://api.example.net/openapi.json', type: 'application/openapi+json' }],
            'service-doc': [{ href: 'https://example.com/docs/api', type: 'text/html' }],
          },
          {
            anchor: 'https://files.example.net/',
            'service-desc': [{ href: 'https://files.example.net/openapi.yaml', type: 'application/openapi+yaml' }],
          },
          { anchor: 'https://mcp.example.net/mcp', 'service-doc': [{ href: 'https://example.com/docs/mcp', type: 'text/html' }] },
        ),
      ),
      get('https://api.example.net/openapi.json', json(OPENAPI)),
      get(`https://api.example.net${API_PROBE_PATH}`, json(API_ERROR, 404)),
      get('https://files.example.net/openapi.yaml', res(200, { 'content-type': 'application/yaml' }, OPENAPI_YAML)),
      get(`https://files.example.net${API_FALLBACK_PATH}`, json(API_ERROR, 404)),
    ],
  ),
  'api-description-over-cap': scenario(
    'an API anchor declares a JSON description larger than the 512 KiB read cap whose `openapi` key sits after its components, past the bytes read: the OpenAPI row counts it present from the truncated read, and the hygiene probes, with no parsed description to take a path from, fall back to the nonsense path on the anchor host',
    ['openapi'],
    [
      ...baseline(),
      get(
        '/.well-known/api-catalog',
        linkset({
          anchor: 'https://api.example.net/',
          'service-desc': [{ href: 'https://api.example.net/openapi.json', type: 'application/openapi+json' }],
        }),
      ),
      get('https://api.example.net/openapi.json', res(200, { 'content-type': 'application/json' }, OPENAPI_PAST_THE_CAP)),
      get(`https://api.example.net${API_FALLBACK_PATH}`, json(API_ERROR, 404)),
    ],
  ),

  // ---- what a row and the trail keep of a long list --------------------------
  'evidence-caps': scenario(
    'the server card, `server/discover` and authorization server rows each read a list longer than a row names and end with `and <n> more`; the `serverInfo` name and one version that `server/discover` reports, and one authorization server, run past the length a row prints and are cut; and the card lists more remotes that are never requested than the declared-hosts trail keeps, so `declared_hosts_omitted` counts the rest',
    ['mcp-server-card', 'mcp-server-discover', 'mcp-auth-servers'],
    [
      get(ARD_PATH, ardManifest(AGENT_CARD_ENTRY, cardEntry({ data: MANY_REMOTES_CARD }))),
      post(MCP_PATH, rpcResult(MANY_VERSIONS_DISCOVER_RESULT), {
        headers: { 'mcp-protocol-version': MODERN_PROTOCOL, 'mcp-method': 'server/discover' },
      }),
      post(MCP_PATH, challenge401(u(PROTECTED_RESOURCE_PATH)), { body_json_method: 'initialize' }),
      get(PROTECTED_RESOURCE_PATH, json({ resource: u(MCP_PATH), authorization_servers: MANY_AUTH_SERVERS })),
      get(`${PROTECTED_RESOURCE_PATH}/anc-web-audit-no-such-resource`, NOT_FOUND),
      ...fullSite(),
      sibling404(),
    ],
    { allow_unmatched: false },
  ),
};
