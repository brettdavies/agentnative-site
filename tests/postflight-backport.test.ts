// scripts/release/postflight.sh's backport gate recognizes the backport by the
// subject sync-dev-after-release.sh gives it, in dev's first-parent history or a
// merged PR's title. With no --release-slug, the tag comes from the newest
// release/v<version> head merged into main. Each case runs a copy of the script in
// a fixture repository, so origin/dev is the fixture's. A stand-in `gh` on PATH
// answers each query from fixed PR lists, applying the query's own --jq the way gh
// does: gh renders a null result as an empty line, where jq -r prints `null`.
//
// The gate requires jaq, which the CI runner does not install while jq ships
// with it. When jq is on PATH, a `jaq` that runs it stands in, so every
// machine evaluates the gate's programs with the same tool.

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const STAMP = 'v0.0.1762200000-gabc1234';

const MAIN_PRS = [
  {
    title: 'release: answer GET /mcp with 405 (#476)',
    headRefName: 'release/2026-10-30-mcp-get-405',
    mergedAt: '2026-10-30T18:00:00Z',
  },
  {
    title: 'release: the first stamped release (#510)',
    headRefName: `release/${STAMP}`,
    mergedAt: '2026-11-05T18:00:00Z',
  },
];

const DEV_PRS = [
  {
    number: 511,
    title: `chore(release): sync dev after ${STAMP}`,
    headRefName: `chore/sync-dev-after-${STAMP}`,
    mergedAt: '2026-11-05T19:00:00Z',
  },
];

const FAKE_GH = `#!/usr/bin/env bash
jq_expr="" base=""
args=("$@")
for ((i = 0; i < \${#args[@]}; i++)); do
  case "\${args[i]}" in
    --jq) jq_expr="\${args[i + 1]}" ;;
    --base) base="\${args[i + 1]}" ;;
  esac
done
case "$1 $2" in
  "repo view") data='{"nameWithOwner":"brettdavies/agentnative-site"}' ;;
  "pr list") data=$(cat "$FAKE_GH_DIR/prs-$base.json") ;;
  *) exit 1 ;;
esac
if [ -n "$jq_expr" ]; then printf '%s' "$data" | jaq -r "($jq_expr) | if . == null then \\"\\" else . end"; else printf '%s\\n' "$data"; fi
`;

const COPIED = ['postflight.sh', '_lib.sh', 'skill-hash.sh', 'release.env'];

let root = '';
let dir = '';
let missDir = '';
let unsynced = '';

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('GIT_')) env[key] = value;
  }
  return { ...env, NO_COLOR: '1' };
}

/** A stand-in bin directory holding gh, a jq-backed jaq when jq is on PATH, and the PR lists. */
function standIn(prefix: string, mainPrs: object[], devPrs: object[] = DEV_PRS): string {
  const bin = mkdtempSync(join(root, prefix));
  writeFileSync(join(bin, 'gh'), FAKE_GH);
  chmodSync(join(bin, 'gh'), 0o755);
  const jq = Bun.which('jq');
  if (jq) {
    writeFileSync(join(bin, 'jaq'), `#!/usr/bin/env bash\nexec ${jq} "$@"\n`);
    chmodSync(join(bin, 'jaq'), 0o755);
  }
  writeFileSync(join(bin, 'prs-main.json'), JSON.stringify(mainPrs));
  writeFileSync(join(bin, 'prs-dev.json'), JSON.stringify(devPrs));
  return bin;
}

/** A repository holding postflight.sh, whose origin/dev is one commit with `subject`. */
function repoWithDev(subject: string): string {
  const repo = mkdtempSync(join(root, 'repo-'));
  mkdirSync(join(repo, 'scripts/release'), { recursive: true });
  for (const file of COPIED) {
    copyFileSync(join(REPO_ROOT, 'scripts/release', file), join(repo, 'scripts/release', file));
  }
  const identity = [
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    'user.name=fixture',
    '-c',
    'commit.gpgsign=false',
  ];
  for (const args of [
    ['init', '--quiet'],
    [...identity, 'commit', '--quiet', '--allow-empty', '-m', subject],
    ['update-ref', 'refs/remotes/origin/dev', 'HEAD'],
  ]) {
    const proc = Bun.spawnSync(['git', ...args], { cwd: repo, env: cleanEnv() });
    if (proc.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${proc.stderr.toString()}`);
  }
  return repo;
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'postflight-backport-'));
  dir = standIn('gh-', MAIN_PRS);
  missDir = standIn('gh-miss-', [
    { title: 'fix: mend a page on main (#480)', headRefName: 'fix/mend-a-page', mergedAt: '2026-10-31T18:00:00Z' },
  ]);
  unsynced = repoWithDev('feat: add a page (#1)');
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

function backport(...args: string[]): { status: number | null; output: string } {
  return backportWith(dir, unsynced, ...args);
}

function backportWith(dataDir: string, repo: string, ...args: string[]): { status: number | null; output: string } {
  const proc = Bun.spawnSync(
    ['bash', join(repo, 'scripts/release/postflight.sh'), '--env', 'prod', ...args, 'backport'],
    {
      cwd: repo,
      env: { ...cleanEnv(), PATH: `${dataDir}:${process.env.PATH}`, FAKE_GH_DIR: dataDir },
    },
  );
  return { status: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() };
}

describe('postflight backport gate', () => {
  test('reads the release tag from the newest merged release/v<version> head', () => {
    const { status, output } = backport();
    expect(output).toContain(`backport PR #511 merged to dev from chore/sync-dev-after-${STAMP}`);
    expect(status).toBe(0);
  });

  test('skips as undetected when no merged head names a release/v<version> branch', () => {
    const { status, output } = backportWith(missDir, unsynced);
    expect(output).toContain('could not auto-detect release slug');
    expect(output).not.toContain('null');
    expect(status).toBe(0);
  });

  test('--release-slug overrides the detected tag', () => {
    const { output } = backport('--release-slug', 'v0.0.1700000000-g0000000');
    expect(output).toContain('no backport of v0.0.1700000000-g0000000 on dev');
  });

  test.each([
    `chore(release): sync dev after ${STAMP} (#511)`,
    `chore(release): backport ${STAMP} artifacts to dev`,
    `chore(release): backport ${STAMP} artifacts to dev (#512)`,
  ])("passes from dev's history, with no PR to find: %s", (subject) => {
    const { status, output } = backportWith(standIn('gh-none-', MAIN_PRS, []), repoWithDev(subject));
    expect(output).toContain(`✓ backport of ${STAMP} on dev: ${subject}`);
    expect(status).toBe(0);
  });

  test.each([
    ['a title that only contains the version', `docs: record what ${STAMP} shipped`],
    ['the version with a dot replaced', `chore(release): sync dev after ${STAMP.replace('.', 'x')}`],
    [
      'a title that quotes the subject after other words',
      `docs: why chore(release): sync dev after ${STAMP} landed late`,
    ],
    ['a longer version that starts with this one', `chore(release): sync dev after ${STAMP}5`],
    [
      "a subject that runs on from the artifacts form's last word",
      `chore(release): backport ${STAMP} artifacts to devices`,
    ],
  ])('does not pass %s, as a merged PR or as a dev commit', (_name, title) => {
    const pr = { number: 512, title, headRefName: 'docs/notes', mergedAt: '2026-11-05T20:00:00Z' };
    const { output } = backportWith(standIn('gh-stray-', MAIN_PRS, [pr]), repoWithDev(title));
    expect(output).not.toContain('✓');
    expect(output).toContain(`no backport of ${STAMP} on dev`);
  });
});
