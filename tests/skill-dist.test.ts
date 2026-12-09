// The built dist/ holds one skill package and every surface that names it must
// name the same one: the record's digest is the SHA-256 of the emitted archive,
// its version is the tree's VERSION, and the private file copy hashes to the
// record's per-file list.

import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WEBMCP_SCRIPT } from '../src/shared/webmcp-script';
import { REPO_ROOT } from './helpers/workflows';

const DIST = join(REPO_ROOT, 'dist');
const WELL_KNOWN = join(DIST, '.well-known/agent-skills/agent-native-cli');

interface Record_ {
  version: string;
  source: {
    type: string;
    url: string;
    digest: string;
    size: number;
    media_type: string;
    files: Array<{ digest: string; path: string; size: number }>;
  };
}

function record(): Record_ {
  return JSON.parse(readFileSync(join(DIST, 'skill.json'), 'utf8')) as Record_;
}

function sha256(bytes: Uint8Array): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

describe('the built /skill page', () => {
  test('loads the WebMCP bundle that registers get_skill_package', () => {
    const html = readFileSync(join(DIST, 'skill.html'), 'utf8');
    expect(html).toContain(`<script src="${WEBMCP_SCRIPT}" defer="defer">`);
    expect(readFileSync(join(DIST, 'js/webmcp.js'), 'utf8')).toContain('get_skill_package');
  });
});

describe('the built skill package', () => {
  test('the record version is the tree VERSION', () => {
    const version = readFileSync(join(REPO_ROOT, 'skill/agent-native-cli/VERSION'), 'utf8').trim();
    expect(record().version).toBe(version);
  });

  test("the record digest and size are the emitted archive's", () => {
    const { version, source } = record();
    const archive = readFileSync(join(WELL_KNOWN, `${version}.tar.gz`));
    expect(source.digest).toBe(sha256(archive));
    expect(source.size).toBe(archive.length);
    expect(source.media_type).toBe('application/gzip');
  });

  test('the archive URL ends at the emitted file name', () => {
    const { version, source } = record();
    expect(new URL(source.url).pathname).toBe(`/.well-known/agent-skills/agent-native-cli/${version}.tar.gz`);
  });

  test('the version pointer is the version and a newline', () => {
    expect(readFileSync(join(WELL_KNOWN, 'VERSION'), 'utf8')).toBe(`${record().version}\n`);
  });

  test("only the current version's archive is emitted", () => {
    const names = new Bun.Glob('*.tar.gz').scanSync(WELL_KNOWN);
    expect([...names]).toEqual([`${record().version}.tar.gz`]);
  });

  test("the private file copy hashes to the record's per-file list", () => {
    for (const file of record().source.files) {
      const bytes = readFileSync(join(DIST, '_internal/skill/agent-native-cli', file.path));
      expect({ path: file.path, digest: sha256(bytes), size: bytes.length }).toEqual({
        path: file.path,
        digest: file.digest,
        size: file.size,
      });
    }
  });

  test('the system tar extracts the files the record lists', () => {
    const { version, source } = record();
    const out = mkdtempSync(join(tmpdir(), 'skill-dist-'));
    try {
      const archive = join(out, 'a.tar.gz');
      const dest = join(out, 'dest');
      mkdirSync(dest);
      writeFileSync(archive, readFileSync(join(WELL_KNOWN, `${version}.tar.gz`)));
      expect(Bun.spawnSync(['tar', '-xzf', archive, '-C', dest]).exitCode).toBe(0);
      for (const file of source.files) {
        expect(sha256(readFileSync(join(dest, file.path)))).toBe(file.digest);
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
