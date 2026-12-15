// The registry's server.json as scripts/mcp-registry/server-json.ts builds it: the
// identity it shares with the handshake and the card, the one remote it lists, the
// repository and size limits the registry's schema holds, and the refusal to write
// inside the work tree.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildServerJson,
  isInsideWorkTree,
  registryName,
  SERVER_JSON_SCHEMA_URL,
} from '../scripts/mcp-registry/server-json';
import { MCP_SERVER_REPOSITORY, MCP_SERVER_VERSION, mcpServerMetadata } from '../src/shared/mcp-discovery';
import { CANONICAL_SITE_URL } from '../src/shared/site-url';
import { REPO_ROOT } from './helpers/workflows';

const SCRIPT = join(REPO_ROOT, 'scripts/mcp-registry/server-json.ts');
const REPOSITORY_URL = /^https?:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+\/?$/;
const NAME = /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/;

describe('server.json content', () => {
  const file = buildServerJson();

  test('names the server dev.anc/anc under the registry schema', () => {
    expect(file.name).toBe('dev.anc/anc');
    expect(file.name).toMatch(NAME);
    expect(registryName()).toBe('dev.anc/anc');
    expect(file.$schema).toBe(SERVER_JSON_SCHEMA_URL);
    expect(SERVER_JSON_SCHEMA_URL).toContain('/schemas/2025-12-11/');
  });

  test('its title, description, version, website and icons equal the identity module at https://anc.dev', () => {
    const { title, description, websiteUrl, icons } = mcpServerMetadata('https://anc.dev');
    expect(file).toMatchObject({ title, description, websiteUrl, icons, version: MCP_SERVER_VERSION });
    expect(CANONICAL_SITE_URL).toBe('https://anc.dev');
  });

  test('lists exactly one streamable-http remote at /mcp and no packages', () => {
    expect(file.remotes).toEqual([{ type: 'streamable-http', url: 'https://anc.dev/mcp' }]);
    expect(file).not.toHaveProperty('packages');
  });

  test('the repository matches the registry pattern and points at the Worker source folder', () => {
    expect(file.repository).toEqual(MCP_SERVER_REPOSITORY);
    expect(file.repository.url).toMatch(REPOSITORY_URL);
    expect(file.repository.source).toBe('github');
    expect(file.repository.subfolder).toBe('src/worker/mcp');
  });

  test('stays inside the registry limits: description and title at most 100, version at most 255, icon sources at most 255', () => {
    expect(file.description.length).toBeLessThanOrEqual(100);
    expect(file.title.length).toBeLessThanOrEqual(100);
    expect(file.version.length).toBeLessThanOrEqual(255);
    for (const icon of file.icons) {
      expect(icon.src.length).toBeLessThanOrEqual(255);
      expect(icon.src.startsWith('https://')).toBe(true);
    }
  });
});

describe('the registry name pattern', () => {
  test('rejects a name outside the reverse-DNS namespace shape', () => {
    expect('anc.dev').not.toMatch(NAME);
    expect('dev.anc/').not.toMatch(NAME);
  });

  test('the repository pattern rejects a non-GitHub URL and a deeper path', () => {
    expect('https://gitlab.com/o/r').not.toMatch(REPOSITORY_URL);
    expect('https://github.com/o/r/tree/main').not.toMatch(REPOSITORY_URL);
  });
});

describe('the output path', () => {
  let out: string;

  beforeEach(() => {
    out = mkdtempSync(join(tmpdir(), 'server-json-'));
  });

  afterEach(() => rmSync(out, { recursive: true, force: true }));

  function run(...args: string[]) {
    const proc = Bun.spawnSync(['bun', SCRIPT, ...args], { cwd: REPO_ROOT });
    return { status: proc.exitCode, out: proc.stdout.toString() + proc.stderr.toString() };
  }

  test('writes the file at a path outside the work tree', () => {
    const target = join(out, 'server.json');
    const result = run(target);
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual(JSON.parse(JSON.stringify(buildServerJson())));
  });

  test('refuses a path inside the work tree and writes nothing', () => {
    const target = join(REPO_ROOT, 'docs', 'zz-server.json');
    const result = run(target);
    expect(result.status).not.toBe(0);
    expect(result.out).toContain('inside the work tree');
    expect(existsSync(target)).toBe(false);
  });

  test('refuses a path that reaches the work tree through a symlink', () => {
    const link = join(out, 'link');
    symlinkSync(join(REPO_ROOT, 'docs'), link);
    const target = join(link, 'zz-server.json');
    const result = run(target);
    expect(result.status).not.toBe(0);
    expect(existsSync(join(REPO_ROOT, 'docs', 'zz-server.json'))).toBe(false);
  });

  test('refuses a relative path that resolves inside the work tree', () => {
    const result = run('docs/zz-server.json');
    expect(result.status).not.toBe(0);
    expect(existsSync(join(REPO_ROOT, 'docs', 'zz-server.json'))).toBe(false);
  });

  test('a missing argument or a missing directory exits non-zero with a usage or a directory line', () => {
    expect(run().status).not.toBe(0);
    const missing = run(join(out, 'absent', 'server.json'));
    expect(missing.status).not.toBe(0);
    expect(missing.out).toContain('does not exist');
  });

  test('isInsideWorkTree compares real paths', () => {
    expect(isInsideWorkTree(join(REPO_ROOT, 'package.json'))).toBe(true);
    expect(isInsideWorkTree(join(out, 'server.json'))).toBe(false);
  });
});
