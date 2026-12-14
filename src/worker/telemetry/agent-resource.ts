// Which requests count as reads of an agent-facing resource, and under which
// kind: the two llms.txt files, a page's markdown twin, an MCP server card, and
// a served MCP call. The count runs at the uncached gateway, so a cache hit
// counts too.

import { MCP_SERVER_CARD_PATH } from '../../shared/mcp-discovery';
import { isGetOrHead } from '../accept';
import { MCP_DESCRIPTOR_ALIAS_PATHS, MCP_DESCRIPTOR_CANONICAL_PATH } from '../mcp/descriptor-paths';
import { classifyClient, isSelfTraffic } from './client-class';
import type { PageRequestFields } from './page-request';
import { countResource, type TallyEnv } from './view-tally';

export type ResourceKind = 'llms-txt' | 'llms-full' | 'twin' | 'server-card' | 'mcp';

// Each path names one kind whatever its content type, so these are looked up
// before the markdown-twin rule.
const KIND_BY_PATH: ReadonlyMap<string, ResourceKind> = new Map<string, ResourceKind>([
  ['/llms.txt', 'llms-txt'],
  ['/llms-full.txt', 'llms-full'],
  [MCP_SERVER_CARD_PATH, 'server-card'],
  [MCP_DESCRIPTOR_CANONICAL_PATH, 'server-card'],
  ...[...MCP_DESCRIPTOR_ALIAS_PATHS].map((path): [string, ResourceKind] => [path, 'server-card']),
]);

type Background = { waitUntil(task: Promise<unknown>): void };

/** Count one request of `kind`, unless it is anc.dev's own. Never throws. */
export function countAgentRequest(env: TallyEnv, caller: Background, headers: Headers, kind: ResourceKind): void {
  const client = classifyClient(headers);
  if (isSelfTraffic(client, headers.get('user-agent'))) return;
  countResource(env, caller, kind, client.clientClass, client.agentName);
}

/**
 * Count a gateway response that is an agent-facing resource: a `GET` or `HEAD`
 * answered 2xx, or 304 to a reader that already holds it. `page` is the
 * request's `page.request` fields, which say whether a page answered markdown.
 */
export function countServedResource(
  env: TallyEnv,
  caller: Background,
  request: Request,
  response: Response,
  page: PageRequestFields | null,
): void {
  if (!isGetOrHead(request.method) || !(response.ok || response.status === 304)) return;
  const kind = KIND_BY_PATH.get(new URL(request.url).pathname) ?? (page?.format === 'markdown' ? 'twin' : undefined);
  if (kind) countAgentRequest(env, caller, request.headers, kind);
}
