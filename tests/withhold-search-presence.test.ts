// scripts/release/withhold-search-presence.py deletes the monitor's files from a release tree and fails the cut when
// a marker survives anywhere outside the guarded paths. Each case builds a throwaway tree holding the script,
// guarded-paths.sh and the guard workflow, plus whatever it plants.
//
// The ubuntu runner image ships no ripgrep, so the scan's `rg -l -e <pattern> <path>...` resolves to a stand-in that
// lists the matching files under each path, hidden ones below it skipped as rg does. Like rg, it searches a piped or
// redirected stdin instead of the tree when it is given no path. `trash` resolves to a stand-in too.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const SCRIPT = 'scripts/release/withhold-search-presence.py';
const SELF_TEST = 'tests/withhold-search-presence.test.ts';
const COPIED = [SCRIPT, 'scripts/release/guarded-paths.sh', '.github/workflows/guard-main-docs.yml'];

const MONITOR_GLOBS = [
  '.github/workflows/search-presence-monitor.yml',
  'docs/runbooks/search-presence-monitor.md',
  'scripts/search-presence/**/*',
  'tests/fixtures/search-presence/**/*',
  'tests/search-presence-*.test.ts',
];
const MONITOR_FILES = MONITOR_GLOBS.flatMap((glob) => [
  ...new Bun.Glob(glob).scanSync({ cwd: REPO_ROOT, dot: true }),
]).sort();

// Shipping files that name the search-presence skill's page walk.
const WALK_NAME_FILES = [
  'docs/runbooks/sitewide-analytics.md',
  'src/worker/telemetry/client-class.ts',
  'src/worker/telemetry/view-tally.ts',
  'tests/telemetry-client-class.test.ts',
  'tests/telemetry-page-request.test.ts',
];

const RG_STAND_IN = `pattern=
paths=()
while (($#)); do
  case "$1" in
    -e) pattern="$2"; shift 2 ;;
    --glob) shift 2 ;;
    -l) shift ;;
    *) paths+=("$1"); shift ;;
  esac
done
if ((\${#paths[@]} == 0)); then
  if [ -p /dev/stdin ] || [ -f /dev/stdin ]; then
    grep -qE -e "$pattern" && echo '<stdin>'
    exit 0
  fi
  paths=(.)
fi
for root in "\${paths[@]}"; do
  (cd "$root" && grep -rlE --exclude-dir='.?*' --exclude='.?*' -e "$pattern" .) | sed "s|^\\.|$root|"
done
exit 0
`;

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('GIT_')) env[key] = value;
  }
  return env;
}

let tree = '';
let bin = '';

function plant(path: string, body: string): void {
  mkdirSync(dirname(join(tree, path)), { recursive: true });
  writeFileSync(join(tree, path), body);
}

function copy(path: string): void {
  mkdirSync(dirname(join(tree, path)), { recursive: true });
  copyFileSync(join(REPO_ROOT, path), join(tree, path));
}

function standIn(name: string, body: string): void {
  writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}`);
  chmodSync(join(bin, name), 0o755);
}

const PYTHON = Bun.which('python3') ?? 'python3';

function withhold(
  args: string[] = [],
  stdin?: string,
  path = `${bin}:${process.env.PATH}`,
): { status: number; stdout: string; stderr: string } {
  const proc = Bun.spawnSync([PYTHON, '-B', join(tree, SCRIPT), ...args], {
    cwd: tree,
    env: { ...cleanEnv(), PATH: path },
    stdin: stdin === undefined ? undefined : Buffer.from(stdin),
  });
  return { status: proc.exitCode, stdout: proc.stdout.toString(), stderr: proc.stderr.toString() };
}

const present = (paths: string[]) => paths.filter((path) => existsSync(join(tree, path)));

beforeEach(() => {
  tree = mkdtempSync(join(tmpdir(), 'withhold-presence-'));
  bin = mkdtempSync(join(tmpdir(), 'withhold-presence-bin-'));
  for (const path of COPIED) copy(path);
  standIn('rg', RG_STAND_IN);
  standIn('trash', 'rm -- "$@"\n');
});

afterEach(() => {
  rmSync(tree, { recursive: true, force: true });
  rmSync(bin, { recursive: true, force: true });
});

describe('withhold-search-presence.py deletions', () => {
  test('the cut deletes every file of the monitor and keeps the code that names its page walk', () => {
    expect(MONITOR_FILES).toContain('scripts/search-presence/monitor.ts');
    for (const path of [...MONITOR_FILES, ...WALK_NAME_FILES]) copy(path);
    const { status, stdout, stderr } = withhold();
    expect(stderr).toBe('');
    expect(stdout).toContain(`withheld the search-presence monitor (${MONITOR_FILES.length} change(s))`);
    expect(status).toBe(0);
    for (const path of MONITOR_FILES) expect(stdout).toContain(`  deleted ${path}\n`);
    expect(present(MONITOR_FILES)).toEqual([]);
    expect(present(WALK_NAME_FILES)).toEqual(WALK_NAME_FILES);
  });

  test('--check lists each file as pending and deletes none', () => {
    for (const path of MONITOR_FILES) copy(path);
    const { status, stdout, stderr } = withhold(['--check']);
    expect(stderr).toBe('');
    for (const path of MONITOR_FILES) expect(stdout).toContain(`  delete ${path}\n`);
    expect(status).toBe(2);
    expect(present(MONITOR_FILES)).toEqual(MONITOR_FILES);
  });

  test.each([[[]], [['--check']]])('passes on a tree without the monitor (%j)', (args) => {
    for (const path of WALK_NAME_FILES) copy(path);
    const { status, stdout, stderr } = withhold(args);
    expect(stderr).toBe('');
    expect(stdout).toContain('already withheld');
    expect(status).toBe(0);
  });
});

describe('withhold-search-presence.py ownership', () => {
  test.each([[[]], [['--check']]])(
    'refuses a test of shipping code under a deletion glob and deletes nothing (%j)',
    (args) => {
      const foreign = 'tests/search-presence-walk-name.test.ts';
      for (const path of MONITOR_FILES) copy(path);
      plant(
        foreign,
        "import { classify } from '../src/worker/telemetry/client-class';\ntest('names the walk', classify);\n",
      );
      const { status, stderr } = withhold(args);
      expect(stderr).toContain(`DRIFT: ${foreign}: matches a deletion glob but names no monitor path`);
      expect(stderr).toContain('Nothing was deleted. Rename the test or narrow DELETE on dev by PR');
      expect(status).toBe(1);
      expect(present([foreign, ...MONITOR_FILES])).toEqual([foreign, ...MONITOR_FILES]);
    },
  );
});

const SURVIVORS: [string, string, string][] = [
  ['a workflow under another name', '.github/workflows/presence.yml', 'run: bun scripts/search-presence/monitor.ts'],
  ['a dispatch of the workflow', 'docs/runbooks/other.md', 'gh workflow run search-presence-monitor.yml'],
  ['a package script', 'package.json', '{"scripts":{"presence":"bun scripts/search-presence/monitor.ts"}}'],
  ['a relative import', 'scripts/other.ts', "import { render } from './search-presence/report';"],
  ['a fixture import', 'tests/other.test.ts', "import { world } from './fixtures/search-presence/world';"],
  ['a test named in a comment', 'src/worker/index.ts', '// Pinned by search-presence-select.test.ts.'],
];

describe('withhold-search-presence.py residue check', () => {
  test.each(
    SURVIVORS.flatMap(([name, path, body]) => [
      [name, [], path, body] as const,
      [name, ['--check'], path, body] as const,
    ]),
  )('fails on %s (%j)', (_name, args, path, body) => {
    plant(path, `${body}\n`);
    const { status, stderr } = withhold([...args]);
    expect(stderr).toContain('search-presence monitor references survive in:');
    expect(stderr).toContain(`  ${path}\n`);
    expect(stderr).toContain('Do it on dev by PR, because step 3b strips this script');
    expect(status).toBe(1);
  });

  test('tells the cut that its tree already lost the files, and --check that nothing was deleted', () => {
    for (const path of MONITOR_FILES) copy(path);
    plant('.github/workflows/presence.yml', 'run: bun scripts/search-presence/monitor.ts\n');
    expect(withhold(['--check']).stderr).toContain(
      'Nothing was deleted. After the fix lands, restart the cut from step 1',
    );
    expect(withhold().stderr).toContain('discard this release branch, then restart the cut from step 1');
  });

  test('has a marker for every file it deletes', () => {
    const references = MONITOR_FILES.map((path, i) => {
      const planted = `src/reference-${i}.ts`;
      plant(planted, `// ${path.endsWith('.test.ts') ? basename(path) : path}\n`);
      return planted;
    });
    const { stderr } = withhold();
    expect(references.filter((planted) => !stderr.includes(`  ${planted}\n`))).toEqual([]);
  });

  test('--check and the cut report the same leftover reference', () => {
    for (const path of MONITOR_FILES) copy(path);
    plant('.github/workflows/presence.yml', 'run: bun scripts/search-presence/monitor.ts\n');
    const check = withhold(['--check']);
    const cut = withhold();
    expect(check.status).toBe(1);
    expect(cut.status).toBe(1);
    const listing = (stderr: string) => stderr.split('\n\n')[0];
    expect(listing(cut.stderr)).toContain('  .github/workflows/presence.yml');
    expect(listing(cut.stderr)).toBe(listing(check.stderr));
  });

  test('passes when top-level scorecard JSON names a marker', () => {
    plant('scorecards/cf-v1.0.0.json', JSON.stringify({ evidence: 'scripts/search-presence' }));
    const { status, stderr } = withhold();
    expect(stderr).toBe('');
    expect(status).toBe(0);
  });
});

describe('withhold-search-presence.py residue scan trust', () => {
  test.each([[[]], [['--check']]])('scans the tree when stdin is a pipe (%j)', (args) => {
    plant('src/planted.ts', 'scripts/search-presence\n');
    const { status, stderr } = withhold(args, 'x');
    expect(stderr).toContain('  src/planted.ts\n');
    expect(status).toBe(1);
  });

  const RG_FAILURES: [string, string, string][] = [
    ['exits 2', 'echo "rg: simulated scan failure" >&2\nexit 2\n', 'rg exited 2: rg: simulated scan failure'],
    ['is killed by a signal', 'kill -9 $$\n', 'rg exited -9'],
  ];

  test.each(
    RG_FAILURES.flatMap(([failure, body, message]) => [
      [failure, [], body, message] as const,
      [failure, ['--check'], body, message] as const,
    ]),
  )('fails, not clean, when rg %s (%j)', (_failure, args, body, message) => {
    standIn('rg', body);
    const { status, stdout, stderr } = withhold([...args]);
    expect(stderr).toContain(`the residue scan could not run: ${message}`);
    expect(stdout).not.toContain('already withheld');
    expect(status).toBe(1);
  });
});

describe('withhold-search-presence.py tools', () => {
  test.each([[[]], [['--check']]])('stops before deleting anything when rg is missing (%j)', (args) => {
    for (const path of MONITOR_FILES) copy(path);
    standIn('trash', 'rm -- "$@"\n');
    rmSync(join(bin, 'rg'));
    const { status, stderr } = withhold(args, undefined, bin);
    expect(stderr).toContain(
      'ERROR: rg is not on PATH; install it (brew install ripgrep) and rerun. Nothing was deleted.',
    );
    expect(stderr).not.toContain('Traceback');
    expect(status).toBe(1);
    expect(present(MONITOR_FILES)).toEqual(MONITOR_FILES);
  });

  test('stops before deleting anything when trash is missing', () => {
    for (const path of MONITOR_FILES) copy(path);
    rmSync(join(bin, 'trash'));
    const { status, stderr } = withhold([], undefined, bin);
    expect(stderr).toContain('ERROR: trash is not on PATH; install it (brew install trash-cli) and rerun.');
    expect(stderr).not.toContain('Traceback');
    expect(status).toBe(1);
    expect(present(MONITOR_FILES)).toEqual(MONITOR_FILES);
  });

  test.each([[[]], [['--check']]])('fails, not as drift, when guarded-paths.sh fails (%j)', (args) => {
    plant(
      'scripts/release/guarded-paths.sh',
      '#!/usr/bin/env bash\necho "guarded-paths: simulated failure" >&2\nexit 1\n',
    );
    chmodSync(join(tree, 'scripts/release/guarded-paths.sh'), 0o755);
    plant('src/planted.ts', 'scripts/search-presence\n');
    const { status, stdout, stderr } = withhold(args);
    expect(stderr).toContain(
      'the residue scan could not run: guarded-paths.sh exited 1: guarded-paths: simulated failure',
    );
    expect(stderr).not.toContain('references survive');
    expect(stdout).not.toContain('already withheld');
    expect(status).toBe(1);
  });
});

describe('withhold-search-presence.py deletion globs', () => {
  test('are the globs this test lists', () => {
    const source = readFileSync(join(REPO_ROOT, SCRIPT), 'utf8');
    const block = /^DELETE = \(\n([\s\S]*?)^\)/m.exec(source)?.[1] ?? '';
    expect([...block.matchAll(/"([^"]+)"/g)].map((match) => match[1])).toEqual(MONITOR_GLOBS);
  });
});

describe('withhold-search-presence.py shipped docs', () => {
  test('RELEASES.md, which ships to main, names no marker', () => {
    const source = readFileSync(join(REPO_ROOT, SCRIPT), 'utf8');
    const block = /^RESIDUE = \(\n([\s\S]*?)^\)/m.exec(source)?.[1] ?? '';
    const markers = [...block.matchAll(/"([^"]+)"/g)].map((match) => match[1] as string);
    expect(markers.length).toBeGreaterThan(0);
    const found = readFileSync(join(REPO_ROOT, 'RELEASES.md'), 'utf8')
      .split('\n')
      .filter((line) => new RegExp(markers.join('|')).test(line));
    expect(found).toEqual([]);
  });
});

describe('withhold-search-presence.py registration', () => {
  test('keeps the script and this test off main', () => {
    const proc = Bun.spawnSync([join(REPO_ROOT, 'scripts/release/guarded-paths.sh')], { env: cleanEnv() });
    const guarded = new RegExp(proc.stdout.toString().trim());
    expect(proc.exitCode).toBe(0);
    expect([SCRIPT, SELF_TEST].filter((path) => !guarded.test(path))).toEqual([]);
  });
});
