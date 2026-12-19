// The release orchestrators share the template's usage contract: `--help`
// prints the header comment and exits 0, and an unknown flag prints the same
// header and exits 2. The header ends past its `Exit codes:` block, so a
// truncated header loses that line. A release script beside a `_lib.sh` older than
// itself stops before it reads an argument: one without take_access_token would
// leave an exported Access token in the environment every child reads.

import { describe, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const SCRIPTS = [
  { name: 'preflight.sh', unknown: 'unknown arg: --bogus' },
  { name: 'postflight.sh', unknown: 'unknown arg: --bogus' },
  { name: 'mcp-smoke.sh', unknown: 'unknown flag: --bogus' },
];

function run(script: string, arg: string): { status: number | null; output: string } {
  const proc = Bun.spawnSync(['bash', join(REPO_ROOT, 'scripts/release', script), arg], { cwd: REPO_ROOT });
  return { status: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() };
}

describe.each(SCRIPTS)('$name usage', ({ name, unknown }) => {
  test('--help prints the header and exits 0', () => {
    const { status, output } = run(name, '--help');
    expect(output).toContain('Exit codes:');
    expect(status).toBe(0);
  });

  test('an unknown flag prints the header and exits 2', () => {
    const { status, output } = run(name, '--bogus');
    expect(output).toContain(unknown);
    expect(output).toContain('Exit codes:');
    expect(status).toBe(2);
  });
});

// An older library has neither the function nor the call that runs it at load.
const OLDER_LIB: Record<string, (lib: string) => string> = {
  surface_reachable: (lib) => lib.replace(/^surface_reachable\(\)/m, 'not_in_an_older_lib()'),
  take_access_token: (lib) =>
    lib.replace(/^take_access_token\(\)/m, 'not_in_an_older_lib()').replace(/^ {2}take_access_token "\$@"$/m, '  :'),
};

describe.each([
  ['preflight.sh', 'surface_reachable'],
  ['postflight.sh', 'surface_reachable'],
  ['preflight.sh', 'take_access_token'],
  ['postflight.sh', 'take_access_token'],
  ['mcp-smoke.sh', 'take_access_token'],
])('%s beside an _lib.sh with no %s', (name, missing) => {
  test('exits 2 and names the refresh', () => {
    const repo = mkdtempSync(join(tmpdir(), 'release-old-lib-'));
    try {
      const scripts = join(repo, 'scripts/release');
      mkdirSync(scripts, { recursive: true });
      for (const file of [name, 'skill-hash.sh']) {
        copyFileSync(join(REPO_ROOT, 'scripts/release', file), join(scripts, file));
      }
      const lib = readFileSync(join(REPO_ROOT, 'scripts/release/_lib.sh'), 'utf8');
      const older = OLDER_LIB[missing](lib);
      expect(older).not.toBe(lib);
      writeFileSync(join(scripts, '_lib.sh'), older);
      const proc = Bun.spawnSync(['bash', join(scripts, name), '--help']);
      expect(proc.stderr.toString()).toContain('scripts/release/_lib.sh is older than this script');
      expect(proc.stderr.toString()).toContain('fix: refresh it from');
      expect(proc.exitCode).toBe(2);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
