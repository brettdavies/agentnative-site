// scripts/release/preflight.sh's surface and mechanics gates read a release
// out of git: the newest `v*` tag, the dev commit that synced it back, and the
// deploy stamp CHANGELOG.md's top section names. Each case runs the repo's own
// preflight.sh, with the scripts it calls, in a fixture repository whose
// origin/main and origin/dev are plain remote-tracking refs: dev grows from
// main's first commit, as a release's squash leaves main beside dev rather
// than under it.

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const COPIED = [
  'scripts/release/preflight.sh',
  'scripts/release/_lib.sh',
  'scripts/release/skill-hash.sh',
  'scripts/release/release.env',
  'scripts/release/guarded-paths.sh',
  'scripts/release/site-version.sh',
  '.github/workflows/guard-main-docs.yml',
];

let root = '';

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('GIT_')) env[key] = value;
  }
  return { ...env, NO_COLOR: '1' };
}

function run(cwd: string, cmd: string[]): { status: number | null; output: string } {
  const proc = Bun.spawnSync(cmd, { cwd, env: cleanEnv() });
  return { status: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() };
}

function git(cwd: string, ...args: string[]): string {
  const { status, output } = run(cwd, ['git', ...args]);
  if (status !== 0) throw new Error(`git ${args.join(' ')}: ${output}`);
  return output.trim();
}

function commit(cwd: string, subject: string, files: Record<string, string> = {}): string {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(cwd, path, '..'), { recursive: true });
    writeFileSync(join(cwd, path), body);
  }
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '--quiet', '--allow-empty', '-m', subject);
  return git(cwd, 'rev-parse', 'HEAD');
}

function changelog(version: string): Record<string, string> {
  return { 'CHANGELOG.md': `# Changelog\n\n## [${version}] - 2026-11-03\n\n### Fixed\n\n- Fix a page.\n` };
}

/**
 * A repository with main's first commit, one dev commit after it, and
 * origin/main and origin/dev pointing at them. Returns the dev commit.
 */
function fixture(name: string): { repo: string; main: string; dev: string } {
  const repo = join(root, name);
  mkdirSync(repo, { recursive: true });
  for (const path of COPIED) {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    copyFileSync(join(REPO_ROOT, path), join(repo, path));
  }
  git(repo, 'init', '--quiet', '--initial-branch=main');
  git(repo, 'config', 'user.email', 'fixture@example.invalid');
  git(repo, 'config', 'user.name', 'fixture');
  git(repo, 'config', 'commit.gpgsign', 'false');
  git(repo, 'config', 'tag.gpgsign', 'false');
  const main = commit(repo, 'init');
  git(repo, 'update-ref', 'refs/remotes/origin/main', main);
  git(repo, 'checkout', '--quiet', '-b', 'dev');
  const dev = commit(repo, 'feat: add a page (#1)', { 'a.txt': 'a\n' });
  git(repo, 'update-ref', 'refs/remotes/origin/dev', dev);
  return { repo, main, dev };
}

function stampOf(repo: string, sha: string): string {
  const { status, output } = run(repo, ['bash', 'scripts/release/site-version.sh', '--commit', sha]);
  if (status !== 0) throw new Error(`site-version.sh --commit ${sha}: ${output}`);
  return output.trim();
}

/** Cuts release/v<stamp of dev> from origin/main with dev's tree and a changelog section. */
function cutRelease(repo: string, dev: string, heading?: string): string {
  const version = stampOf(repo, dev);
  git(repo, 'checkout', '--quiet', '-B', `release/v${version}`, 'origin/main');
  git(repo, 'checkout', dev, '--', '.');
  commit(repo, `release: v${version}`, changelog(heading ?? version));
  return version;
}

/** The preflight gate's output; `path` comes ahead of a `wrangler` that is logged out. */
function preflight(repo: string, gate: string, path?: string): string {
  const cmd = ['bash', 'scripts/release/preflight.sh', gate];
  const stubs = [path, join(root, 'logged-out')].filter(Boolean).join(':');
  const proc = Bun.spawnSync(cmd, { cwd: repo, env: { ...cleanEnv(), PATH: `${stubs}:${process.env.PATH}` } });
  return proc.stdout.toString() + proc.stderr.toString();
}

/** Writes an executable script at PATH under DIR. */
function script(dir: string, path: string, body: string): void {
  mkdirSync(join(dir, path, '..'), { recursive: true });
  writeFileSync(join(dir, path), `#!/usr/bin/env bash\n${body}`);
  chmodSync(join(dir, path), 0o755);
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'preflight-release-gates-'));
  script(join(root, 'logged-out'), 'wrangler', "echo 'You are not authenticated.'\n");
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe('preflight surface', () => {
  test('skips while the repo has no v* tag', () => {
    const { repo } = fixture('surface-untagged');
    git(repo, 'tag', 'competition-baseline');
    expect(preflight(repo, 'surface')).toContain('no tags in repo yet (first release)');
  });

  test("counts dev's commits from the commit that synced the last tag back", () => {
    const { repo } = fixture('surface-synced');
    git(repo, 'checkout', '--quiet', 'main');
    commit(repo, 'release: ship the page (#2)', changelog('0.0.1700000000-gabcdef0'));
    git(repo, 'tag', 'v0.0.1700000000-gabcdef0');
    git(repo, 'checkout', '--quiet', 'dev');
    commit(repo, 'chore(release): sync dev after v0.0.1700000000-gabcdef0 (#3)');
    const next = commit(repo, 'fix: mend the page (#4)', { 'b.txt': 'b\n' });
    git(repo, 'update-ref', 'refs/remotes/origin/dev', next);
    const output = preflight(repo, 'surface');
    expect(output).toContain('LAST_TAG = v0.0.1700000000-gabcdef0  (1 commits');
    expect(output).toContain('counted from its backport');
  });

  test('reads an older backport subject as the sync commit', () => {
    const { repo } = fixture('surface-backport');
    git(repo, 'checkout', '--quiet', 'main');
    commit(repo, 'release: ship the page (#2)');
    git(repo, 'tag', 'v0.0.1700000000-gabcdef0');
    git(repo, 'checkout', '--quiet', 'dev');
    const synced = commit(repo, 'chore(release): backport v0.0.1700000000-gabcdef0 artifacts to dev (#3)');
    git(repo, 'update-ref', 'refs/remotes/origin/dev', synced);
    expect(preflight(repo, 'surface')).toContain('counted from its backport');
  });

  test('skips when the last tag never synced back to dev', () => {
    const { repo } = fixture('surface-unsynced');
    git(repo, 'checkout', '--quiet', 'main');
    commit(repo, 'release: ship the page (#2)');
    git(repo, 'tag', 'v0.0.1700000000-gabcdef0');
    expect(preflight(repo, 'surface')).toContain('no commit there syncs it back');
  });

  test('does not take a sync of a longer tag for the last tag', () => {
    const { repo } = fixture('surface-longer');
    git(repo, 'checkout', '--quiet', 'main');
    commit(repo, 'release: ship the page (#2)');
    git(repo, 'tag', 'v0.0.170000000-gabcdef0');
    git(repo, 'checkout', '--quiet', 'dev');
    const synced = commit(repo, 'chore(release): sync dev after v0.0.170000000-gabcdef01 (#3)');
    git(repo, 'update-ref', 'refs/remotes/origin/dev', synced);
    expect(preflight(repo, 'surface')).toContain('no commit there syncs it back');
  });
});

describe('preflight mechanics: CHANGELOG.md top section', () => {
  test('passes the stamp of the dev commit the release ships', () => {
    const { repo, dev } = fixture('mechanics-pass');
    const version = cutRelease(repo, dev);
    expect(preflight(repo, 'mechanics')).toContain(
      `CHANGELOG.md top section = [${version}] (site-version.sh: is the stamp of ${dev}`,
    );
  });

  test('fails a section that is already tagged', () => {
    const { repo, dev } = fixture('mechanics-tagged');
    const version = cutRelease(repo, dev);
    git(repo, 'tag', `v${version}`);
    expect(preflight(repo, 'mechanics')).toContain(`v${version} is already tagged, so this is a released section`);
  });

  test('fails a stamp that names no commit on origin/dev', () => {
    const { repo, dev } = fixture('mechanics-unknown');
    cutRelease(repo, dev, '0.0.1700000000-g0000000');
    const output = preflight(repo, 'mechanics');
    expect(output).toContain('✗ CHANGELOG.md top section = [0.0.1700000000-g0000000]');
    expect(output).toContain('no commit on origin/dev starts with it');
  });

  test('fails a release branch with no CHANGELOG.md', () => {
    const { repo, dev } = fixture('mechanics-missing');
    const version = stampOf(repo, dev);
    git(repo, 'checkout', '--quiet', '-B', `release/v${version}`, 'origin/main');
    git(repo, 'checkout', dev, '--', '.');
    commit(repo, `release: v${version}`);
    const output = preflight(repo, 'mechanics');
    expect(output).toContain('✗ CHANGELOG.md\n');
    expect(output).toContain('missing on a release branch');
  });

  test('skips off a release branch, where the top section is the last release', () => {
    const { repo } = fixture('mechanics-dev');
    commit(repo, 'chore(release): sync dev after v0.0.1700000000-gabcdef0 (#3)', changelog('0.0.1700000000-gabcdef0'));
    git(repo, 'tag', 'v0.0.1700000000-gabcdef0');
    const output = preflight(repo, 'mechanics');
    expect(output).toContain('⊝ CHANGELOG.md top section');
    expect(output).not.toContain('already tagged');
  });

  test("compares the release tree with the stamp's commit, not dev's tip", () => {
    const { repo, dev } = fixture('mechanics-dev-moved');
    cutRelease(repo, dev);
    git(repo, 'checkout', '--quiet', '-b', 'dev-later', dev);
    const later = commit(repo, 'feat: add another page (#5)', { 'c.txt': 'c\n' });
    git(repo, 'update-ref', 'refs/remotes/origin/dev', later);
    git(repo, 'checkout', '--quiet', '-');
    const output = preflight(repo, 'mechanics');
    expect(output).toContain(`diff-B: no missed picks vs ${dev.slice(0, 12)}, the commit the stamp names`);
    expect(output).not.toContain('c.txt');
  });
});

describe('preflight mechanics: CLIENT_IP_HMAC_SECRET on both site Workers', () => {
  const HELD = [{ name: 'CLIENT_IP_HMAC_SECRET', type: 'secret_text' }];

  /** A logged-in `wrangler` whose `secret list` prints each Worker's file, and fails for a Worker with none. */
  function wrangler(name: string, workers: Record<string, unknown[]>): string {
    const dir = join(root, name);
    script(
      dir,
      'wrangler',
      `case "$1 $2" in
  "whoami ") echo 'You are logged in with an OAuth Token.' ;;
  "secret list") cat "$(dirname "$0")/$4.json" ;;
  *) exit 1 ;;
esac
`,
    );
    for (const [worker, secrets] of Object.entries(workers)) {
      writeFileSync(join(dir, `${worker}.json`), JSON.stringify(secrets));
    }
    return dir;
  }

  function mechanics(name: string, path?: string): string {
    const { repo } = fixture(name);
    return preflight(repo, 'mechanics', path);
  }

  test('passes when both Workers hold the secret', () => {
    const stub = wrangler('wrangler-held', { 'agentnative-site': HELD, 'agentnative-site-staging': HELD });
    const output = mechanics('secret-held', stub);
    expect(output).toContain('✓ agentnative-site holds CLIENT_IP_HMAC_SECRET');
    expect(output).toContain('✓ agentnative-site-staging holds CLIENT_IP_HMAC_SECRET');
  });

  test('fails the Worker that lacks it, with the command that sets it', () => {
    const stub = wrangler('wrangler-lacking', { 'agentnative-site': [], 'agentnative-site-staging': HELD });
    const output = mechanics('secret-lacking', stub);
    expect(output).toContain('✗ agentnative-site lacks CLIENT_IP_HMAC_SECRET');
    expect(output).toContain(
      'fix: openssl rand -hex 32 | bunx wrangler secret put CLIENT_IP_HMAC_SECRET --name agentnative-site --env=',
    );
    expect(output).toContain('✓ agentnative-site-staging holds CLIENT_IP_HMAC_SECRET');
  });

  test('fails when a Worker cannot be listed', () => {
    const stub = wrangler('wrangler-unlisted', { 'agentnative-site': HELD });
    const output = mechanics('secret-unlisted', stub);
    expect(output).toContain('wrangler could not list the secrets of agentnative-site-staging');
    expect(output).toContain('fix: bunx wrangler secret list --name agentnative-site-staging --env=');
  });

  test('skips when wrangler is not logged in', () => {
    expect(mechanics('secret-logged-out')).toContain(
      '⊝ CLIENT_IP_HMAC_SECRET on both site Workers: wrangler is not logged in; run bunx wrangler login or set CLOUDFLARE_API_TOKEN',
    );
  });
});

describe('preflight changelog-sections', () => {
  // The gate wraps generate-changelog.py --audit-sections, which reads PR
  // bodies from GitHub; a stand-in generator answers for it here.
  function sections(name: string, exit: number, lines: string): string {
    const { repo } = fixture(name);
    script(repo, 'scripts/generate-changelog.py', `printf '%s\\n' ${lines}\nexit ${exit}\n`);
    const bin = join(root, `${name}-bin`);
    script(bin, 'gh', 'exit 0\n');
    script(bin, 'uv', 'exit 0\n');
    return preflight(repo, 'changelog-sections', bin);
  }

  test('passes with the audit summary when every PR answers its section', () => {
    expect(sections('sections-pass', 0, "'3 PR(s) merged into dev: 3 with entries'")).toContain(
      '✓ PR changelog sections: 3 PR(s) merged into dev: 3 with entries',
    );
  });

  test('fails with the audit listing when a PR has no section', () => {
    const output = sections('sections-fail', 1, "'2 PR(s): 1 without the section' '#7 feat: x: no section'");
    expect(output).toContain('✗ PR changelog sections');
    expect(output).toContain('#7 feat: x: no section');
    expect(output).toContain('fix: give each PR listed above a ## Changelog section');
  });

  test('fails with the install fix when uv is missing', () => {
    const { repo } = fixture('sections-no-uv');
    // A PATH of one-line wrappers for the tools the gate reaches, and no uv.
    const bin = join(root, 'sections-no-uv-bin');
    script(bin, 'gh', 'exit 0\n');
    for (const tool of [
      'bash',
      'dirname',
      'basename',
      'cat',
      'sed',
      'awk',
      'grep',
      'tr',
      'head',
      'git',
      'env',
      'uname',
    ]) {
      const real = Bun.which(tool);
      if (real) {
        writeFileSync(join(bin, tool), `#!/bin/sh\nexec ${real} "$@"\n`);
        chmodSync(join(bin, tool), 0o755);
      }
    }
    const proc = Bun.spawnSync([join(bin, 'bash'), 'scripts/release/preflight.sh', 'changelog-sections'], {
      cwd: repo,
      env: { ...cleanEnv(), PATH: bin },
    });
    const output = proc.stdout.toString() + proc.stderr.toString();
    expect(output).toContain('uv is not installed');
    expect(output).toContain('fix: install uv');
    expect(proc.exitCode).toBe(1);
  });
});

describe('preflight build: skill package identity', () => {
  // The gate runs after `bun run build`, on the record that build wrote. A
  // stand-in `bun` writes the record from FIXTURE_RECORD, and a local server
  // answers for production through PRODUCTION_URL, so each case names the two
  // records it compares.
  const FIX = 'bump skill/agent-native-cli/VERSION';
  let server: ReturnType<typeof Bun.serve> | null = null;
  let productionBody = '{}';
  let productionStatus = 200;

  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      fetch: () => new Response(productionBody, { status: productionStatus }),
    });
  });

  afterAll(() => {
    server?.stop(true);
  });

  function recordOf(version: string, digest?: string): string {
    return JSON.stringify({ version, ...(digest ? { source: { digest } } : {}) });
  }

  /** A fixture repo whose HEAD carries the skill tree at `version`, with origin/main at `mainVersion` (none when null). */
  function skillRepo(name: string, version: string, mainVersion: string | null): string {
    const { repo } = fixture(name);
    if (mainVersion !== null) {
      git(repo, 'checkout', '--quiet', '-b', `${name}-main`, 'origin/main');
      const main = commit(repo, 'feat(skill): publish the skill', {
        'skill/agent-native-cli/VERSION': `${mainVersion}\n`,
        'skill/agent-native-cli/SKILL.md': 'skill\n',
      });
      git(repo, 'update-ref', 'refs/remotes/origin/main', main);
      git(repo, 'checkout', '--quiet', 'dev');
      git(repo, 'checkout', main, '--', 'skill');
    }
    commit(repo, 'feat(skill): release the skill', {
      'skill/agent-native-cli/VERSION': `${version}\n`,
      ...(mainVersion === null ? { 'skill/agent-native-cli/SKILL.md': 'skill\n' } : {}),
    });
    return repo;
  }

  async function buildGate(
    repo: string,
    built: string,
    production: { body: string; status?: number } | 'unreachable',
  ): Promise<string> {
    const bin = join(root, `${repo.split('/').at(-1)}-bin`);
    script(bin, 'bun', 'mkdir -p dist && printf "%s" "$FIXTURE_RECORD" > dist/skill.json\n');
    productionBody = production === 'unreachable' ? '{}' : production.body;
    productionStatus = production === 'unreachable' ? 200 : (production.status ?? 200);
    const url = production === 'unreachable' ? 'http://127.0.0.1:1' : `http://127.0.0.1:${server?.port}`;
    const proc = Bun.spawn(['bash', 'scripts/release/preflight.sh', 'build'], {
      cwd: repo,
      env: { ...cleanEnv(), PATH: `${bin}:${process.env.PATH}`, FIXTURE_RECORD: built, PRODUCTION_URL: url },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    await proc.exited;
    return out + err;
  }

  test('passes when the version and the digest equal production', async () => {
    const repo = skillRepo('skill-same', '0.6.0', null);
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:aa'), { body: recordOf('0.6.0', 'sha256:aa') });
    expect(output).toContain('✓ skill package unchanged from production at version 0.6.0');
  });

  test('fails a changed package at the same version, and names the VERSION bump', async () => {
    const repo = skillRepo('skill-changed', '0.6.0', null);
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:bb'), { body: recordOf('0.6.0', 'sha256:aa') });
    expect(output).toContain('✗ skill-package-changed-without-version-bump');
    expect(output).toContain(FIX);
    expect(output).toContain('0.6.1 for a fix(skill) PR or 0.7.0 for a feat(skill) PR');
  });

  test('passes a higher version', async () => {
    const repo = skillRepo('skill-higher', '0.6.1', null);
    const output = await buildGate(repo, recordOf('0.6.1', 'sha256:bb'), { body: recordOf('0.6.0', 'sha256:aa') });
    expect(output).toContain('✓ skill package version 0.6.1 is higher than production (0.6.0)');
  });

  test('compares versions as SemVer, not as text', async () => {
    const repo = skillRepo('skill-semver', '0.10.0', null);
    const output = await buildGate(repo, recordOf('0.10.0', 'sha256:bb'), { body: recordOf('0.9.0', 'sha256:aa') });
    expect(output).toContain('✓ skill package version 0.10.0 is higher than production (0.9.0)');
  });

  test('ranks a prerelease below its release', async () => {
    const repo = skillRepo('skill-prerelease', '0.7.0-rc.1', null);
    const output = await buildGate(repo, recordOf('0.7.0-rc.1', 'sha256:bb'), { body: recordOf('0.7.0', 'sha256:aa') });
    expect(output).toContain('✗ skill-version-decreased');
  });

  test('fails a lower version, and names the VERSION bump', async () => {
    const repo = skillRepo('skill-lower', '0.5.0', null);
    const output = await buildGate(repo, recordOf('0.5.0', 'sha256:bb'), { body: recordOf('0.6.0', 'sha256:aa') });
    expect(output).toContain('✗ skill-version-decreased');
    expect(output).toContain(FIX);
    expect(output).toContain('0.6.1 for a fix(skill) PR or 0.7.0 for a feat(skill) PR');
  });

  test('passes when production serves no digest at a lower version', async () => {
    const repo = skillRepo('skill-no-digest', '0.6.0', null);
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:bb'), { body: recordOf('0.5.0') });
    expect(output).toContain('✓ skill package version 0.6.0 is higher than production (0.5.0)');
  });

  test('reads the fresh build, not a stale dist/skill.json', async () => {
    const repo = skillRepo('skill-stale', '0.6.0', null);
    mkdirSync(join(repo, 'dist'), { recursive: true });
    writeFileSync(join(repo, 'dist/skill.json'), recordOf('0.6.0', 'sha256:stale'));
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:aa'), { body: recordOf('0.6.0', 'sha256:aa') });
    expect(output).toContain('✓ skill package unchanged from production at version 0.6.0');
  });

  test('fails an uncommitted edit under the package, naming the path', async () => {
    const repo = skillRepo('skill-dirty', '0.6.0', null);
    writeFileSync(join(repo, 'skill/agent-native-cli/SKILL.md'), 'edited\n');
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:aa'), { body: recordOf('0.6.0', 'sha256:aa') });
    expect(output).toContain('✗ skill-tree-dirty');
    expect(output).toContain('skill/agent-native-cli/SKILL.md');
    expect(output).toContain('commit them with the VERSION bump');
    expect(output).toContain('git restore skill/agent-native-cli');
  });

  test('compares with origin/main when production is unreachable: equal tree passes', async () => {
    const repo = skillRepo('skill-offline-equal', '0.6.0', '0.6.0');
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:aa'), 'unreachable');
    expect(output).toContain('✓ skill package unchanged from origin/main (production unreachable) at version 0.6.0');
  });

  test('compares with origin/main when production is unreachable: a higher VERSION passes', async () => {
    const repo = skillRepo('skill-offline-higher', '0.6.1', '0.6.0');
    const output = await buildGate(repo, recordOf('0.6.1', 'sha256:aa'), 'unreachable');
    expect(output).toContain(
      '✓ skill package version 0.6.1 is higher than origin/main (production unreachable) (0.6.0)',
    );
  });

  test('compares with origin/main when production is unreachable: a changed tree at the same VERSION fails', async () => {
    const repo = skillRepo('skill-offline-changed', '0.6.0', '0.6.0');
    commit(repo, 'fix(skill): edit the skill', { 'skill/agent-native-cli/SKILL.md': 'changed\n' });
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:aa'), 'unreachable');
    expect(output).toContain('✗ skill-package-changed-without-version-bump');
    expect(output).toContain(FIX);
  });

  test('an origin/main with no skill tree reads as a lower version', async () => {
    const repo = skillRepo('skill-offline-new', '0.6.0', null);
    const output = await buildGate(repo, recordOf('0.6.0', 'sha256:aa'), 'unreachable');
    expect(output).toContain(
      '✓ skill package version 0.6.0 is higher than origin/main (production unreachable) (none)',
    );
  });
});

describe('preflight dist: the served skill record', () => {
  // The dist gate reads the record a running Worker serves. A Worker it cannot
  // read the record from has not been checked, so the gate fails instead of
  // skipping.
  const HEAD_VERSION = Bun.spawnSync(['git', 'show', 'HEAD:skill/agent-native-cli/VERSION'], { cwd: REPO_ROOT })
    .stdout.toString()
    .trim();
  const ARCHIVE_BYTES = new TextEncoder().encode('archive bytes');
  const ARCHIVE_DIGEST = `sha256:${createHash('sha256').update(ARCHIVE_BYTES).digest('hex')}`;
  let server: ReturnType<typeof Bun.serve> | null = null;
  let record: object | null = null;

  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      fetch(request) {
        const { pathname } = new URL(request.url);
        if (pathname === '/') return new Response('ok');
        if (pathname === '/skill.json' && record) return Response.json(record);
        if (pathname === '/archive.tar.gz') return new Response(ARCHIVE_BYTES);
        return new Response('not found', { status: 404 });
      },
    });
  });

  afterAll(() => {
    server?.stop(true);
  });

  async function distGate(served: object | null): Promise<{ status: number; output: string }> {
    record = served;
    const proc = Bun.spawn(
      [
        'bash',
        'scripts/release/preflight.sh',
        '--env',
        'local',
        '--local-url',
        `http://127.0.0.1:${server?.port}`,
        'dist',
      ],
      { cwd: REPO_ROOT, env: cleanEnv(), stdout: 'pipe', stderr: 'pipe' },
    );
    const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    return { status: await proc.exited, output: out + err };
  }

  test('passes a record at the version at HEAD whose archive hashes to its digest', async () => {
    const { status, output } = await distGate({
      version: HEAD_VERSION,
      source: { url: 'https://anc.dev/archive.tar.gz', digest: ARCHIVE_DIGEST },
    });
    expect(output).toContain('✓ served skill archive hashes to the record digest');
    expect(output).toContain(`✓ skill.json served version (${HEAD_VERSION})`);
    expect(status).toBe(0);
  });

  test('fails when the Worker serves no record', async () => {
    const { status, output } = await distGate(null);
    expect(output).toContain('✗ skill.json served vs source');
    expect(status).toBe(1);
  });

  test('fails a record that names no archive', async () => {
    const { status, output } = await distGate({ version: HEAD_VERSION });
    expect(output).toContain('✗ served skill archive');
    expect(status).toBe(1);
  });
});
