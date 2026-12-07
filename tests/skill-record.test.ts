// The skill record is the one document every surface projects from: it keeps
// every schema_version 1 key and JSON type of /skill.json and only adds keys.
// These cases drive buildSkillRecord with a hand-built package, so the record's
// shape is checked apart from the tree it is built from.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSkillRecord, emitSkillJson } from '../src/build/skill.mjs';
import { SKILL_HOSTED_INSTALL_MIN_ANC } from '../src/shared/skill-package-routes';

const ARCHIVE_DIGEST = `sha256:${'a'.repeat(64)}`;

const STABLE = {
  schema_version: 1,
  type: 'agent-skill',
  name: 'agent-native-cli',
  description: 'Build CLI tools that AI agents can operate reliably.',
  principles_url: 'https://anc.dev/p1',
  license: 'MIT OR Apache-2.0',
  destinations: {
    claude_code: '~/.claude/skills/agent-native-cli',
    opencode: '~/.config/opencode/skills/agent-native-cli',
  },
  uninstall: 'rm -rf <install-dir>',
  skill_page_html: 'https://anc.dev/skill',
};

const PACKAGE = {
  version: '0.6.0',
  files: [
    { digest: `sha256:${'b'.repeat(64)}`, path: 'SKILL.md', size: 10 },
    { digest: `sha256:${'c'.repeat(64)}`, path: 'VERSION', size: 6 },
  ],
  digest: ARCHIVE_DIGEST,
  size: 2048,
};

const SCHEMA_V1_TYPES: Record<string, string> = {
  schema_version: 'number',
  type: 'string',
  name: 'string',
  version: 'string',
  description: 'string',
  principles_url: 'string',
  license: 'string',
  source: 'object',
  install: 'object',
  update: 'string',
  uninstall: 'string',
  skill_page_html: 'string',
};

type Record_ = ReturnType<typeof buildSkillRecord>;

function record(baseUrl = 'https://anc.dev'): Record_ {
  return buildSkillRecord(STABLE, PACKAGE, baseUrl);
}

describe('buildSkillRecord', () => {
  test('keeps every schema_version 1 key with its JSON type', () => {
    const built = record() as unknown as Record<string, unknown>;
    for (const [key, type] of Object.entries(SCHEMA_V1_TYPES)) {
      expect([key, typeof built[key]]).toEqual([key, type]);
    }
  });

  test('adds the digest, size, media type, file list, and destinations without renaming a key', () => {
    const built = record();
    expect(Object.keys(built.source).sort()).toEqual(['digest', 'files', 'media_type', 'size', 'type', 'url']);
    expect(built.source.type).toBe('archive');
    expect(built.source.digest).toBe(ARCHIVE_DIGEST);
    expect(built.source.size).toBe(2048);
    expect(built.source.media_type).toBe('application/gzip');
    expect(built.source.files).toEqual(PACKAGE.files);
    expect(built.destinations).toEqual(STABLE.destinations);
  });

  test('version comes from the package and the archive URL names it', () => {
    const built = record();
    expect(built.version).toBe('0.6.0');
    expect(built.source.url).toBe('https://anc.dev/.well-known/agent-skills/agent-native-cli/0.6.0.tar.gz');
  });

  test('install and update name the anc verbs for each destination host', () => {
    const built = record();
    expect(built.install).toEqual({
      claude_code: 'anc skill install claude_code',
      opencode: 'anc skill install opencode',
    });
    expect(built.update).toBe('anc skill update <host>');
  });

  test('names the anc release the install commands need, from the one constant the page reads', () => {
    const built = record() as unknown as Record<string, unknown>;
    expect(built.anc_min_version).toBe(SKILL_HOSTED_INSTALL_MIN_ANC);
    expect(built.anc_min_version).toBe('0.8.0');
  });

  test('the archive URL follows the base URL the build targets', () => {
    expect(new URL(record('http://localhost:8787').source.url).origin).toBe('http://localhost:8787');
    expect(new URL(record().source.url).origin).toBe('https://anc.dev');
  });

  test('does not mutate the stable source or the package', () => {
    const stable = structuredClone(STABLE);
    const pkg = structuredClone(PACKAGE);
    buildSkillRecord(stable, pkg, 'https://anc.dev');
    expect(stable).toEqual(STABLE);
    expect(pkg).toEqual(PACKAGE);
  });
});

describe('emitSkillJson', () => {
  let dist: string;

  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'skill-record-'));
  });

  afterEach(() => {
    rmSync(dist, { recursive: true, force: true });
  });

  function sortedDeep(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sortedDeep);
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, sortedDeep((value as Record<string, unknown>)[key])]),
      );
    }
    return value;
  }

  test('writes sorted keys at every level, two-space indent, and a trailing newline', async () => {
    await emitSkillJson(record(), dist);
    const raw = readFileSync(join(dist, 'skill.json'), 'utf8');
    expect(raw).toBe(`${JSON.stringify(sortedDeep(JSON.parse(raw)), null, 2)}\n`);
    expect(raw).toContain('\n  "schema_version"');
  });

  test('writes only ASCII bytes, and the escaped file parses back to the same record', async () => {
    const wide = { ...record(), description: 'Build CLIs \u2265 70% \u2014 agents \u{1F600}' };
    await emitSkillJson(wide, dist);
    const bytes = readFileSync(join(dist, 'skill.json'));
    expect(bytes.every((byte) => byte < 0x80)).toBe(true);
    expect(JSON.parse(bytes.toString('utf8')).description).toBe(wide.description);
  });

  test('two emits of the same record are byte-identical', async () => {
    await emitSkillJson(record(), dist);
    const first = readFileSync(join(dist, 'skill.json'));
    await emitSkillJson(record(), dist);
    expect(Buffer.compare(first, readFileSync(join(dist, 'skill.json')))).toBe(0);
  });
});
