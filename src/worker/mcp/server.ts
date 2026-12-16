// MCP server factory — SDK v2 dual-stack via agents/mcp/server.
//
// Module-scoped handler singleton (KTD3): createMcpHandler instances are cached
// by { responseMode, legacy, browser }. The SDK factory creates a fresh McpServer per
// request; catalog is warmed synchronously via getWarmCatalog() after
// loadCatalog(env) in the dispatch shell.

import { localhostAllowedOrigins, McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import {
  MCP_SERVER_CAPABILITIES,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  mcpServerMetadata,
} from '../../shared/mcp-discovery';
import type { AuditJob } from '../audit/job';
import { browserOriginHostnames } from './browser-origins';
import { type Catalog, getWarmCatalog } from './catalog';
import { getMcpEnv } from './env-context';
import { buildInstructions, SPEC_REVISION } from './instructions';
import { registerResources } from './resources';
import { siteOrigin } from './site-origin';
import { type RegisterToolsEnv, registerTools } from './tools';

// DNS-rebinding defense. The SDK only derives a default Host allowlist for
// localhost and `workers.dev` endpoints, so a custom domain is unchecked until
// this list is passed and any hostname resolving to the Worker is accepted.
// `validateHostHeader` compares with the port stripped, so bare `localhost`
// admits the dev server and the Playwright `webServer` on whatever port they
// bind.
export const MCP_ALLOWED_HOSTNAMES = [
  'anc.dev',
  'agentnative-site-staging.brettdavies.workers.dev',
  'localhost',
  '127.0.0.1',
];

// Nothing publishes a list change, so a list is as fresh as its hint. The
// three list methods carry 5 minutes so a client sees a deploy's new list
// within that window; the resources are build-time data and keep one hour.
const CACHE_HINTS = {
  'tools/list': { ttlMs: 300_000, cacheScope: 'public' as const },
  'resources/list': { ttlMs: 300_000, cacheScope: 'public' as const },
  'resources/templates/list': { ttlMs: 300_000, cacheScope: 'public' as const },
  'resources/read': { ttlMs: 3_600_000, cacheScope: 'public' as const },
};

export type McpLegacyMode = 'stateless' | 'reject';

export interface GetMcpHandlerOptions {
  jsonResponse: boolean;
  legacy: McpLegacyMode;
  /** Serves a request from a listed browser origin: the hostnames its Origin check admits grow, and the audit tools run no audit. */
  browser?: boolean;
}

export interface McpEnv {
  ASSETS: Fetcher;
  SCORE?: DurableObjectNamespace;
  AUDIT_JOB?: DurableObjectNamespace<AuditJob>;
  SCORE_KV?: KVNamespace;
  SCORE_CACHE?: R2Bucket;
  SCORE_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  SCORE_LIMITER_IP?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  MCP_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  MCP_AUDIT_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  MCP_ENABLED?: string;
  MCP_LIVE_SCORING_ENABLED?: string;
  MCP_LEGACY_ENABLED?: string;
  MCP_CACHE_BYPASS_ALLOWED?: string;
  CLIENT_IP_HMAC_SECRET?: string;
  WEB_AUDIT_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  WEB_AUDIT_LIMITER_IP?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  WEB_AUDIT_DOMAIN_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  WEB_AUDIT_ENABLED?: string;
  WEB_AUDIT_FOLLOW_ENABLED?: string;
}

type McpHandler = {
  (request: Request, env: McpEnv, ctx: ExecutionContext): Promise<Response>;
  fetch: (request: Request, requestOptions?: { parsedBody?: unknown; authInfo?: unknown }) => Promise<Response>;
};

const handlerCache = new Map<string, McpHandler>();

function handlerCacheKey(opts: GetMcpHandlerOptions): string {
  return `${opts.jsonResponse ? 'json' : 'auto'}:${opts.legacy}${opts.browser ? ':browser' : ''}`;
}

function createAncServer(catalog: Catalog, browser: boolean): McpServer {
  const env = getMcpEnv();
  const server = new McpServer(
    {
      name: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
      ...mcpServerMetadata(siteOrigin()),
    },
    {
      capabilities: MCP_SERVER_CAPABILITIES,
      instructions: buildInstructions(env),
      cacheHints: CACHE_HINTS,
    },
  );

  registerTools(server, catalog, env as RegisterToolsEnv, { browser });
  registerResources(server, catalog);
  return server;
}

export function getMcpHandler(opts: GetMcpHandlerOptions): McpHandler {
  const key = handlerCacheKey(opts);
  let handler = handlerCache.get(key);
  if (!handler) {
    const sdkHandler = createMcpHandler(() => createAncServer(getWarmCatalog(), opts.browser === true), {
      legacy: opts.legacy,
      responseMode: opts.jsonResponse ? 'json' : 'auto',
      allowedHostnames: MCP_ALLOWED_HOSTNAMES,
      // POST /mcp is server-to-agent, so a browser POST carrying any
      // non-localhost Origin, the site's own included, is rejected 403 before
      // the handler runs. That also stops a CORS-simple cross-site POST, which
      // skips preflight. The list is passed rather than left to the wrapper's
      // default, which adds the request's own hostname on `*.workers.dev`
      // only, so staging would admit an Origin that production rejects. The
      // browser handler adds the listed directories' hostnames; the shell
      // sends it only a request whose whole Origin equals a listed one, since
      // this check compares hostnames and would pass `http://` and a port.
      allowedOriginHostnames: opts.browser
        ? [...localhostAllowedOrigins(), ...browserOriginHostnames()]
        : localhostAllowedOrigins(),
      // The wrapper's default `corsOptions={}` emits CORS headers, so it is
      // disabled at the source; dispatch strips `Access-Control-*` as defense
      // in depth.
      corsOptions: false,
    });
    handler = sdkHandler as unknown as McpHandler;
    handlerCache.set(key, handler);
  }
  return handler;
}

/** Test hook — handler graph is keyed only by { responseMode, legacy, browser }. */
export function resetMcpHandlerCacheForTests(): void {
  handlerCache.clear();
}

export function resolveLegacyMode(env: Pick<McpEnv, 'MCP_LEGACY_ENABLED'>): McpLegacyMode {
  return env.MCP_LEGACY_ENABLED === 'false' ? 'reject' : 'stateless';
}

export { SPEC_REVISION };

/** @deprecated Use getMcpHandler after loadCatalog. Kept for incremental test migration. */
export async function buildMcpHandler(
  env: McpEnv,
  opts: { jsonResponse: boolean } = { jsonResponse: true },
): Promise<McpHandler> {
  const { loadCatalog } = await import('./catalog');
  await loadCatalog(env);
  return getMcpHandler({ jsonResponse: opts.jsonResponse, legacy: resolveLegacyMode(env) });
}
