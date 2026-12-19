// scripts/hooks/pre-push runs nothing for a push that brings no commit: one
// that only deletes, one with no ref to update, and a tag or new branch at a
// commit a remote-tracking branch already reaches. Each case runs the hook in a
// fixture repository holding the hook and its library, with a `bun` on PATH
// that fails at once, so a push that does bring a commit stops at the first
// stage instead of running the suite. The last stage, which lints the built fix
// and guide twins, has its own fixture with a `bun` that succeeds and a stub
// `vale`.

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const ZERO = '0'.repeat(40);

let root = '';
let repo = '';
let bin = '';
let known = '';
let fresh = '';

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('GIT_')) env[key] = value;
  }
  return env;
}

function gitIn(cwd: string, ...args: string[]): string {
  const proc = Bun.spawnSync(['git', ...args], { cwd, env: cleanEnv() });
  if (proc.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${proc.stderr.toString()}`);
  return proc.stdout.toString().trim();
}

const git = (...args: string[]) => gitIn(repo, ...args);

/** A repository holding the hook and its library, ready for its first commit. */
function initHookRepo(dir: string): void {
  mkdirSync(join(dir, 'scripts/hooks'), { recursive: true });
  copyFileSync(join(REPO_ROOT, 'scripts/hooks/pre-push'), join(dir, 'scripts/hooks/pre-push'));
  copyFileSync(join(REPO_ROOT, 'scripts/hooks/_lib.sh'), join(dir, 'scripts/hooks/_lib.sh'));
  gitIn(dir, 'init', '--quiet', '--initial-branch=main');
  gitIn(dir, 'config', 'user.email', 'fixture@example.invalid');
  gitIn(dir, 'config', 'user.name', 'fixture');
  gitIn(dir, 'config', 'commit.gpgsign', 'false');
}

function writeStub(path: string, body: string): void {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'pre-push-scope-'));
  repo = join(root, 'repo');
  bin = join(root, 'bin');
  mkdirSync(bin);
  writeStub(join(bin, 'bun'), 'echo "stub bun: $*"\nexit 3');
  initHookRepo(repo);
  git('add', '-A');
  git('commit', '--quiet', '-m', 'known');
  known = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', known);
  writeFileSync(join(repo, 'new.txt'), 'new\n');
  git('add', 'new.txt');
  git('commit', '--quiet', '-m', 'fresh');
  fresh = git('rev-parse', 'HEAD');
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

function prePush(stdin: string, args: string[] = ['origin', 'https://example.invalid/repo.git']) {
  const proc = Bun.spawnSync(['bash', 'scripts/hooks/pre-push', ...args], {
    cwd: repo,
    stdin: new TextEncoder().encode(stdin),
    env: { ...cleanEnv(), PATH: `${bin}:${process.env.PATH}`, HOOK_STDIN_WAIT_SECONDS: '1' },
  });
  return { status: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() };
}

describe('pre-push push scope', () => {
  test('a tag at a commit the remote already has runs nothing', () => {
    const { status, output } = prePush(`refs/tags/v0.0.1-gabc1234 ${known} refs/tags/v0.0.1-gabc1234 ${ZERO}\n`);
    expect(output).toContain('Nothing to check: every pushed commit is already on origin.');
    expect(status).toBe(0);
  });

  test('a push that only deletes runs nothing', () => {
    const { status, output } = prePush(`(delete) ${ZERO} refs/heads/old ${known}\n`);
    expect(output).toContain('Nothing to check: the push only deletes.');
    expect(status).toBe(0);
  });

  test('a push with no ref to update runs nothing', () => {
    const { status, output } = prePush('');
    expect(output).toContain('pre-push: nothing to push');
    expect(status).toBe(0);
  });

  test('a branch with a new commit runs the stages', () => {
    const { status, output } = prePush(`refs/heads/feat ${fresh} refs/heads/feat ${ZERO}\n`);
    expect(output).toContain('stub bun: run lint');
    expect(output).not.toContain('Nothing to check');
    expect(status).not.toBe(0);
  });

  test('a known tag beside a branch with a new commit runs the stages', () => {
    const { status, output } = prePush(
      `refs/tags/v0.0.1-gabc1234 ${known} refs/tags/v0.0.1-gabc1234 ${ZERO}\nrefs/heads/feat ${fresh} refs/heads/feat ${ZERO}\n`,
    );
    expect(output).toContain('stub bun: run lint');
    expect(status).not.toBe(0);
  });
});

describe('pre-push lint of the built fix and guide twins', () => {
  let dir = '';
  let stubs = '';

  const run = (...args: string[]) => gitIn(dir, ...args);

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'pre-push-twins-'));
    stubs = mkdtempSync(join(tmpdir(), 'pre-push-twins-bin-'));
    writeStub(join(stubs, 'bun'), 'exit 0');
    writeStub(join(stubs, 'vale'), 'echo "stub vale: $*"\nexit "${VALE_STUB_EXIT:-0}"');
    initHookRepo(dir);
    mkdirSync(join(dir, 'styles/site'), { recursive: true });
    mkdirSync(join(dir, 'src/data/web-audit'), { recursive: true });
    writeFileSync(join(dir, 'styles/site/Rule.yml'), 'extends: existence\n');
    writeFileSync(join(dir, '.vale.ini'), 'StylesPath = styles\n');
    writeFileSync(join(dir, 'src/data/web-audit/remediation.yaml'), 'remediation: {}\n');
    run('add', '-A');
    run('commit', '--quiet', '-m', 'base');
    run('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    mkdirSync(join(dir, 'dist/fix'), { recursive: true });
    writeFileSync(join(dir, 'dist/fix/llms-txt.md'), '# Twin\n');

    run('checkout', '--quiet', '-b', 'catalog');
    writeFileSync(join(dir, 'src/data/web-audit/remediation.yaml'), 'remediation: { changed: true }\n');
    run('commit', '--quiet', '-am', 'change the catalog');
    run('checkout', '--quiet', '-b', 'other', 'refs/remotes/origin/dev');
    writeFileSync(join(dir, 'new.txt'), 'new\n');
    run('add', 'new.txt');
    run('commit', '--quiet', '-m', 'change something else');
  });

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    if (stubs) rmSync(stubs, { recursive: true, force: true });
  });

  function pushFrom(branch: string, extra: Record<string, string> = {}) {
    run('checkout', '--quiet', branch);
    const head = run('rev-parse', 'HEAD');
    const proc = Bun.spawnSync(['bash', 'scripts/hooks/pre-push', 'origin', 'https://example.invalid/repo.git'], {
      cwd: dir,
      stdin: new TextEncoder().encode(`refs/heads/${branch} ${head} refs/heads/${branch} ${ZERO}\n`),
      env: { ...cleanEnv(), PATH: `${stubs}:${process.env.PATH}`, HOOK_STDIN_WAIT_SECONDS: '1', ...extra },
    });
    return { status: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() };
  }

  test('a changed catalog lints the built twins', () => {
    const { status, output } = pushFrom('catalog');
    expect(output).toContain('stub vale: --no-global --output=line --minAlertLevel=error dist/fix/llms-txt.md');
    expect(status).toBe(0);
  });

  test('a push that changes no fix or guide source skips the lint', () => {
    const { status, output } = pushFrom('other');
    expect(output).toContain('no fix or guide source changed; skipping.');
    expect(output).not.toContain('stub vale');
    expect(status).toBe(0);
  });

  test('a base that is not a commit fails the push instead of skipping', () => {
    const { status, output } = pushFrom('catalog', { PROSE_CHECK_BASE: 'origin/nope' });
    expect(output).toContain('origin/nope is not a commit here');
    expect(output).not.toContain('skipping.');
    expect(status).not.toBe(0);
  });

  test('a Vale that cannot run is reported as that, not as a catalog entry', () => {
    const { status, output } = pushFrom('catalog', { VALE_STUB_EXIT: '2' });
    expect(output).toContain('vale exited 2 without checking any twin');
    expect(output).not.toContain('comes from remediation.yaml entry');
    expect(status).not.toBe(0);
  });
});
