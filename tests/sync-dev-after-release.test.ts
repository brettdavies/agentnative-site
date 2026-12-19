// scripts/sync-dev-after-release.sh carries back every path main and dev disagree
// about, less the set scripts/release/guarded-paths.sh prints. An empty pattern
// matches every path, so a helper that prints nothing would leave every path out
// and the sync would report dev already in sync. Each case runs the repo's own
// script in a fixture clone whose origin holds main, dev and two release tags.

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const COPIED = ['scripts/sync-dev-after-release.sh', 'scripts/release/_lib.sh', 'scripts/release/release.env'];

let root = '';
let bin = '';

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('GIT_')) env[key] = value;
  }
  return { ...env, NO_COLOR: '1', PATH: `${bin}:${process.env.PATH}` };
}

function run(cwd: string, cmd: string[]): { status: number | null; output: string } {
  const proc = Bun.spawnSync(cmd, { cwd, env: cleanEnv() });
  return { status: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() };
}

function git(cwd: string, ...args: string[]): void {
  const { status, output } = run(cwd, ['git', ...args]);
  if (status !== 0) throw new Error(`git ${args.join(' ')}: ${output}`);
}

/**
 * A clone whose guarded-paths.sh prints `pattern`. v0.0.1 is the previous
 * release and dev's base; main then changes a.txt and tags v0.0.2, so a.txt is
 * the one path the sync should carry back.
 */
function fixture(name: string, pattern: string): string {
  const origin = join(root, `${name}.git`);
  const repo = join(root, name);
  mkdirSync(origin);
  git(origin, 'init', '--quiet', '--bare');
  for (const path of COPIED) {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    copyFileSync(join(REPO_ROOT, path), join(repo, path));
  }
  const guarded = join(repo, 'scripts/release/guarded-paths.sh');
  writeFileSync(guarded, `#!/usr/bin/env bash\nprintf '%s' '${pattern}'\n`);
  chmodSync(guarded, 0o755);
  writeFileSync(join(repo, 'a.txt'), 'one\n');
  git(repo, 'init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [
    ['user.email', 'fixture@example.invalid'],
    ['user.name', 'fixture'],
    ['commit.gpgsign', 'false'],
    ['tag.gpgsign', 'false'],
    ['core.hooksPath', '/dev/null'],
  ]) {
    git(repo, 'config', key, value);
  }
  git(repo, 'add', '-A');
  git(repo, 'commit', '--quiet', '-m', 'init');
  git(repo, 'tag', 'v0.0.1');
  git(repo, 'branch', 'dev');
  writeFileSync(join(repo, 'a.txt'), 'two\n');
  git(repo, 'commit', '--quiet', '-am', 'chore(release): v0.0.2');
  git(repo, 'tag', 'v0.0.2');
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '--quiet', 'origin', 'main', 'dev', '--tags');
  git(repo, 'fetch', '--quiet', 'origin');
  return repo;
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'sync-dev-'));
  bin = join(root, 'bin');
  mkdirSync(bin);
  // The GitHub Release check reads only isDraft.
  writeFileSync(join(bin, 'gh'), '#!/usr/bin/env bash\necho false\n');
  chmodSync(join(bin, 'gh'), 0o755);
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe('sync-dev-after-release.sh guarded set', () => {
  test('carries back a path main changed when the guarded pattern names other paths', () => {
    const repo = fixture('guarded', '^docs/plans/');
    const { status, output } = run(repo, ['bash', 'scripts/sync-dev-after-release.sh', 'v0.0.2', '--dry-run']);
    expect(output).toContain('syncing (1 path(s)):\n  a.txt');
    expect(status).toBe(0);
  });

  test('stops with exit 1 when guarded-paths.sh prints no pattern, rather than reporting dev in sync', () => {
    const repo = fixture('empty', '');
    const { status, output } = run(repo, ['bash', 'scripts/sync-dev-after-release.sh', 'v0.0.2', '--dry-run']);
    expect(output).toContain('scripts/release/guarded-paths.sh printed no pattern');
    expect(output).not.toContain('already in sync');
    expect(status).toBe(1);
  });
});
