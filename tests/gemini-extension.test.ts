// gemini-extension.json at the repository root is what the Gemini CLI
// extension gallery indexes and what `gemini extensions install` reads. It
// repeats the MCP server's identity, so it is held to the identity module:
// a version bump or a description change that skips the manifest fails here.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MCP_SERVER_DESCRIPTION, MCP_SERVER_NAME, MCP_SERVER_VERSION } from '../src/shared/mcp-discovery';
import { CANONICAL_SITE_URL } from '../src/shared/site-url';
import { REPO_ROOT } from './helpers/workflows';

const manifest = JSON.parse(readFileSync(join(REPO_ROOT, 'gemini-extension.json'), 'utf8')) as Record<string, unknown>;

describe('gemini-extension.json', () => {
  test('names, versions and describes the extension as the MCP server identifies itself', () => {
    expect(manifest.name).toBe(MCP_SERVER_NAME);
    expect(manifest.version).toBe(MCP_SERVER_VERSION);
    expect(manifest.description).toBe(MCP_SERVER_DESCRIPTION);
  });

  test('loads one streamable-HTTP server at the production endpoint and adds nothing else', () => {
    expect(manifest.mcpServers).toEqual({ [MCP_SERVER_NAME]: { httpUrl: `${CANONICAL_SITE_URL}/mcp` } });
    expect(Object.keys(manifest).sort()).toEqual(['description', 'mcpServers', 'name', 'version']);
  });
});
