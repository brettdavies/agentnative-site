// Builds the MCP registry's server.json for the anc.dev server and writes it to a path outside the work tree.
//
//   bun scripts/mcp-registry/server-json.ts <out-path>
//
// The file is generated at publish time and never committed: a committed copy would duplicate the server card.
// Every display field comes from the module the handshake and the card read, so the three never disagree.

import { existsSync, lstatSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { CANONICAL_SITE_URL } from '../../src/shared/site-url';
import {
  MCP_SERVER_NAME,
  MCP_SERVER_REPOSITORY,
  MCP_SERVER_VERSION,
  type McpServerMetadata,
  type McpServerRepository,
  mcpServerMetadata,
} from '../../src/shared/mcp-discovery';

export const SERVER_JSON_SCHEMA_URL = 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json';

const REPO_ROOT = resolve(import.meta.dir, '..', '..');

export interface ServerJson extends McpServerMetadata {
  $schema: string;
  name: string;
  version: string;
  repository: McpServerRepository;
  remotes: Array<{ type: 'streamable-http'; url: string }>;
}

/** The registry's reverse-DNS namespace for the canonical host, then the server's name. */
export function registryName(): string {
  const host = new URL(CANONICAL_SITE_URL).hostname;
  return `${host.split('.').reverse().join('.')}/${MCP_SERVER_NAME}`;
}

export function buildServerJson(origin: string = CANONICAL_SITE_URL): ServerJson {
  return {
    $schema: SERVER_JSON_SCHEMA_URL,
    name: registryName(),
    ...mcpServerMetadata(origin),
    version: MCP_SERVER_VERSION,
    repository: MCP_SERVER_REPOSITORY,
    remotes: [{ type: 'streamable-http', url: `${origin}/mcp` }],
  };
}

/** The path's real location: its directory with symlinks resolved, then its own name. A symlink at the path itself is refused, because the write would follow it. */
function realTarget(path: string): string {
  const absolute = resolve(path);
  const parent = dirname(absolute);
  if (!existsSync(parent)) throw new Error(`the directory ${parent} does not exist`);
  if (lstatSync(absolute, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${path} is a symbolic link`);
  return join(realpathSync(parent), basename(absolute));
}

export function isInsideWorkTree(path: string, root: string = REPO_ROOT): boolean {
  const rel = relative(realpathSync(root), realTarget(path));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

const USAGE = 'usage: bun scripts/mcp-registry/server-json.ts <out-path>';

function main(argv: string[]): number {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) {
    console.log(USAGE);
    return 0;
  }
  const out = argv[0];
  if (out === undefined || argv.length !== 1 || out.startsWith('-')) {
    console.error(USAGE);
    return 2;
  }
  let inside: boolean;
  try {
    inside = isInsideWorkTree(out);
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  if (inside) {
    console.error(`error: ${out} is inside the work tree; server.json is generated at publish time and never committed`);
    console.error('next: pass a path outside the repository, such as one in a mktemp -d directory');
    return 2;
  }
  writeFileSync(out, `${JSON.stringify(buildServerJson(), null, 2)}\n`);
  console.log(`wrote ${out}`);
  return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
