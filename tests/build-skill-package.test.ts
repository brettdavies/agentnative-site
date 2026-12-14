// The skill package builder turns the git-tracked tree under
// skill/agent-native-cli/ into one archive whose bytes depend on the tree and
// the index modes alone. These cases pin that: the same tree gives the same
// bytes, a fixed tree gives a fixed digest, the system tar reads the archive,
// and a tree the archive rules cannot carry fails the build by path.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildSkillPackage, emitSkillPackage } from '../src/build/skill-package.mjs';
import { REPO_ROOT } from './helpers/workflows';

const FIXTURE = join(REPO_ROOT, 'tests/fixtures/skill-package');
const PACKAGE_DIR = 'skill/agent-native-cli';
const FIXTURE_DIGEST = 'sha256:b9a24ecf30711fc214befb7ef53b31aa105d491dc69685b600d359b5f864e440';

const REPO_PINNING_ENV = new Set([
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_PREFIX',
  'GIT_NAMESPACE',
]);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !REPO_PINNING_ENV.has(key)));

let repo: string;

function git(...args: string[]): void {
  const proc = Bun.spawnSync(['git', ...args], { cwd: repo, env });
  if (proc.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${proc.stderr.toString()}`);
}

function put(path: string, body: string | Buffer): void {
  const target = join(repo, PACKAGE_DIR, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, body);
}

function sha256(bytes: Uint8Array): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

function fixtureRepo(): void {
  git('init', '-q');
  cpSync(FIXTURE, join(repo, PACKAGE_DIR), { recursive: true });
  git('add', PACKAGE_DIR);
  git('update-index', '--chmod=+x', `${PACKAGE_DIR}/bin/check-update`);
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'skill-package-'));
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe('buildSkillPackage', () => {
  test('two builds of the same tree give identical bytes', async () => {
    fixtureRepo();
    const first = await buildSkillPackage(repo);
    const second = await buildSkillPackage(repo);
    expect(Buffer.compare(first.archiveBytes, second.archiveBytes)).toBe(0);
    expect(first.digest).toBe(second.digest);
  });

  test('a fixed fixture tree hashes to the golden digest', async () => {
    fixtureRepo();
    const pkg = await buildSkillPackage(repo);
    expect(pkg.digest).toBe(FIXTURE_DIGEST);
    expect(pkg.version).toBe('9.9.9');
    expect(pkg.size).toBe(pkg.archiveBytes.length);
  });

  test('the per-file list is sorted by path and digests each file', async () => {
    fixtureRepo();
    const pkg = await buildSkillPackage(repo);
    expect(pkg.files.map((file) => file.path)).toEqual(['VERSION', 'bin/check-update', 'references/notes.txt']);
    for (const file of pkg.files) {
      const bytes = readFileSync(join(repo, PACKAGE_DIR, file.path));
      expect(file).toEqual({ digest: sha256(bytes), path: file.path, size: bytes.length });
    }
  });

  test('the gzip header carries mtime 0, XFL 0, and OS byte 255', async () => {
    fixtureRepo();
    const { archiveBytes } = await buildSkillPackage(repo);
    expect([...archiveBytes.subarray(0, 10)]).toEqual([0x1f, 0x8b, 0x08, 0x00, 0, 0, 0, 0, 0x00, 0xff]);
  });

  test('the system tar lists the paths with no wrapper directory and the index modes', async () => {
    fixtureRepo();
    const { archiveBytes } = await buildSkillPackage(repo);
    const archive = join(repo, 'out.tar.gz');
    writeFileSync(archive, archiveBytes);
    const list = Bun.spawnSync(['tar', '-tzvf', archive], { env });
    expect(list.exitCode).toBe(0);
    const rows = list.stdout
      .toString()
      .trim()
      .split('\n')
      .map((line) => line.trim().split(/\s+/));
    expect(rows.map((row) => row.at(-1))).toEqual(['VERSION', 'bin/check-update', 'references/notes.txt']);
    expect(rows.map((row) => row[0])).toEqual(['-rw-r--r--', '-rwxr-xr-x', '-rw-r--r--']);
    expect(rows.every((row) => row[1] === '0/0')).toBe(true);
  });

  test('the system tar extracts bytes equal to the tree', async () => {
    fixtureRepo();
    const { archiveBytes, files } = await buildSkillPackage(repo);
    const archive = join(repo, 'out.tar.gz');
    const out = join(repo, 'extracted');
    mkdirSync(out);
    writeFileSync(archive, archiveBytes);
    expect(Bun.spawnSync(['tar', '-xzf', archive, '-C', out], { env }).exitCode).toBe(0);
    for (const file of files) {
      expect(sha256(readFileSync(join(out, file.path)))).toBe(file.digest);
    }
  });

  test('an archive larger than one stored deflate block still round-trips through gzip', async () => {
    fixtureRepo();
    put('references/large.bin', Buffer.alloc(200_000, 7));
    git('add', PACKAGE_DIR);
    const { archiveBytes } = await buildSkillPackage(repo);
    const archive = join(repo, 'large.tar.gz');
    writeFileSync(archive, archiveBytes);
    expect(Bun.spawnSync(['gzip', '-t', archive], { env }).exitCode).toBe(0);
    expect(Bun.spawnSync(['tar', '-tzf', archive], { env }).exitCode).toBe(0);
  });

  test('a tracked symlink fails the build and names the path', async () => {
    fixtureRepo();
    symlinkSync('VERSION', join(repo, PACKAGE_DIR, 'link'));
    git('add', PACKAGE_DIR);
    await expect(buildSkillPackage(repo)).rejects.toThrow(/link.*mode 120000/);
  });

  test('a tracked dotfile fails the build and names the path', async () => {
    fixtureRepo();
    put('.hidden', 'x');
    git('add', PACKAGE_DIR);
    await expect(buildSkillPackage(repo)).rejects.toThrow(/\.hidden is a dotfile/);
  });

  test('a path over 100 bytes fails the build and names the path', async () => {
    fixtureRepo();
    const long = `${'a'.repeat(101)}.txt`;
    put(long, 'x');
    git('add', PACKAGE_DIR);
    await expect(buildSkillPackage(repo)).rejects.toThrow(/longer than 100 bytes/);
  });

  test('a path segment outside the archive pattern fails the build and names the path', async () => {
    fixtureRepo();
    put('with space.txt', 'x');
    git('add', PACKAGE_DIR);
    await expect(buildSkillPackage(repo)).rejects.toThrow(/with space\.txt/);
  });

  test('an untracked file is left out of the archive', async () => {
    fixtureRepo();
    put('references/untracked.txt', 'not added');
    const pkg = await buildSkillPackage(repo);
    expect(pkg.files.map((file) => file.path)).not.toContain('references/untracked.txt');
    expect([...pkg.contents.keys()]).not.toContain('references/untracked.txt');
  });

  test('a VERSION that is not one SemVer line fails the build', async () => {
    fixtureRepo();
    put('VERSION', 'latest\n');
    git('add', PACKAGE_DIR);
    await expect(buildSkillPackage(repo)).rejects.toThrow(/SemVer/);
  });
});

describe('emitSkillPackage', () => {
  test('writes the archive, the version pointer, and the private file copy', async () => {
    fixtureRepo();
    const pkg = await buildSkillPackage(repo);
    const dist = join(repo, 'dist');
    await emitSkillPackage(pkg, dist);
    const archive = readFileSync(join(dist, '.well-known/agent-skills/agent-native-cli/9.9.9.tar.gz'));
    expect(sha256(archive)).toBe(pkg.digest);
    expect(readFileSync(join(dist, '.well-known/agent-skills/agent-native-cli/VERSION'), 'utf8')).toBe('9.9.9\n');
    for (const file of pkg.files) {
      expect(sha256(readFileSync(join(dist, '_internal/skill/agent-native-cli', file.path)))).toBe(file.digest);
    }
  });

  test('a rebuild at another version leaves no earlier version behind', async () => {
    fixtureRepo();
    const dist = join(repo, 'dist');
    await emitSkillPackage(await buildSkillPackage(repo), dist);
    put('VERSION', '9.9.10\n');
    put('references/dropped-next.txt', 'x');
    git('add', PACKAGE_DIR);
    await emitSkillPackage(await buildSkillPackage(repo), dist);
    git('rm', '-q', '-f', `${PACKAGE_DIR}/references/dropped-next.txt`);
    put('VERSION', '9.9.11\n');
    git('add', PACKAGE_DIR);
    await emitSkillPackage(await buildSkillPackage(repo), dist);
    const wellKnown = join(dist, '.well-known/agent-skills/agent-native-cli');
    expect(existsSync(join(wellKnown, '9.9.9.tar.gz'))).toBe(false);
    expect(existsSync(join(wellKnown, '9.9.10.tar.gz'))).toBe(false);
    expect(existsSync(join(wellKnown, '9.9.11.tar.gz'))).toBe(true);
    expect(existsSync(join(dist, '_internal/skill/agent-native-cli/references/dropped-next.txt'))).toBe(false);
  });
});
