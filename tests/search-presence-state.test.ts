// Where a run's state comes from: only this workflow's own runs on main, in
// this repository, and the current run's earlier attempts.

import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Deps } from '../scripts/search-presence/contract';
import { restoreState } from '../scripts/search-presence/state';
import { fakeBin } from './fixtures/search-presence/fake-bin';
import { type FakeGitHub, githubResponse, REPO, REPO_ID } from './fixtures/search-presence/fake-github';

const OTHER_REPO_ID = 7;

const artifact = (created_at: string, name = 'search-presence-state', expired = false) => ({
  id: 1,
  name,
  expired,
  created_at,
});

function world(overrides: Partial<FakeGitHub>): FakeGitHub {
  return { deployments: [], statuses: {}, runs: [], artifacts: {}, ...overrides };
}

const ownRun = (id: number) => ({ id, head_repository: { id: REPO_ID } });

function setup(github: FakeGitHub, options: { runId?: string; ghExit?: number } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sp-state-'));
  const bin = fakeBin(join(dir, 'bin'));
  const ids = Object.keys(github.artifacts);
  bin.set({ gh: { exit: options.ghExit, artifacts: Object.fromEntries(ids.map((id) => [id, { 'from.txt': id }])) } });
  const output = join(dir, 'github-output');
  const stateDir = join(dir, 'state');
  const deps: Deps = {
    env: {
      PATH: `${bin.dir}:/usr/bin:/bin`,
      HOME: dir,
      GITHUB_REPOSITORY: REPO,
      GH_TOKEN: 'test-token',
      GITHUB_OUTPUT: output,
      GITHUB_RUN_ID: options.runId,
    },
    fetch: async (url) => githubResponse(github, new URL(url)),
    now: () => new Date('2026-12-10T09:00:00Z'),
    root: dir,
    out: () => {},
  };
  return {
    bin,
    restore: () => restoreState(deps, stateDir),
    restoredFrom: () =>
      existsSync(join(stateDir, 'from.txt')) ? readFileSync(join(stateDir, 'from.txt'), 'utf8') : null,
    output: () => (existsSync(output) ? readFileSync(output, 'utf8') : ''),
  };
}

describe('the state a run restores', () => {
  test('is found past a first page of runs that saved none', async () => {
    const elsewhere = Array.from({ length: 20 }, (_, i) => ({ id: 500 + i, head_repository: { id: OTHER_REPO_ID } }));
    const run = setup(
      world({ runs: [...elsewhere, ownRun(100)], artifacts: { '100': [artifact('2026-12-01T00:00:00Z')] } }),
    );
    expect(await run.restore()).toMatchObject({ run_id: 100 });
  });

  test('comes from this workflow on main, though newer artifacts of the same name exist elsewhere', async () => {
    const run = setup(
      world({
        // 100 is this workflow on main; 300 is a branch named main in another repository. Runs 200 (another
        // workflow) and 250 (a feature branch) are not in this workflow's list of runs on main.
        runs: [{ id: 300, head_repository: { id: OTHER_REPO_ID } }, ownRun(100)],
        artifacts: {
          '100': [artifact('2026-12-01T00:00:00Z')],
          '200': [artifact('2026-12-09T00:00:00Z')],
          '250': [artifact('2026-12-08T00:00:00Z')],
          '300': [artifact('2026-12-07T00:00:00Z')],
        },
      }),
    );
    expect((await run.restore())?.run_id).toBe(100);
    expect(run.restoredFrom()).toBe('100');
    expect(run.output()).toBe('state=restored\n');
  });

  test('on a rerun, is its own earlier attempt when that is the newest', async () => {
    const run = setup(
      world({
        runs: [ownRun(100)],
        artifacts: { '100': [artifact('2026-12-01T00:00:00Z')], '400': [artifact('2026-12-05T00:00:00Z')] },
      }),
      { runId: '400' },
    );
    expect((await run.restore())?.run_id).toBe(400);
  });

  test('on a rerun of an older run, is a newer run’s when that is the newest', async () => {
    const run = setup(
      world({
        runs: [ownRun(500)],
        artifacts: { '500': [artifact('2026-12-09T00:00:00Z')], '400': [artifact('2026-12-05T00:00:00Z')] },
      }),
      { runId: '400' },
    );
    expect((await run.restore())?.run_id).toBe(500);
  });

  test('skips expired artifacts and other names', async () => {
    const run = setup(
      world({
        runs: [ownRun(100), ownRun(101)],
        artifacts: {
          '100': [artifact('2026-12-01T00:00:00Z')],
          '101': [
            artifact('2026-12-09T00:00:00Z', 'search-presence-state', true),
            artifact('2026-12-09T00:00:00Z', 'search-presence-report'),
          ],
        },
      }),
    );
    expect((await run.restore())?.run_id).toBe(100);
  });

  test('is none with no run of its own on main, and the run goes on cold', async () => {
    const run = setup(
      world({
        runs: [{ id: 300, head_repository: { id: OTHER_REPO_ID } }],
        artifacts: { '300': [artifact('2026-12-07T00:00:00Z')] },
      }),
    );
    expect(await run.restore()).toBeNull();
    expect(run.bin.calls()).toEqual([]);
    expect(run.output()).toBe('state=cold\n');
  });
});

describe('a restore that fails', () => {
  test('on the run list, writes no state output, so the save step is skipped', async () => {
    const run = setup(world({ failing: /actions\/workflows/ }));
    await expect(run.restore()).rejects.toThrow('HTTP 500');
    expect(run.output()).toBe('');
  });

  test('on the download, writes no state output', async () => {
    const run = setup(world({ runs: [ownRun(100)], artifacts: { '100': [artifact('2026-12-01T00:00:00Z')] } }), {
      ghExit: 1,
    });
    await expect(run.restore()).rejects.toThrow('gh run download 100');
    expect(run.output()).toBe('');
  });
});
