// Which production deployment a run serves. The fixture is the Deployments
// API's own answer for three releases, where GitHub marks each superseded
// deployment `inactive` and later deletes every status but the newest.

import { describe, expect, test } from 'bun:test';
import { type Deps, MonitorError } from '../scripts/search-presence/contract';
import { deploymentLookup } from '../scripts/search-presence/release';
import { capturedGitHub, type FakeGitHub, githubResponse, REPO, runLog } from './fixtures/search-presence/fake-github';

const NEWEST = { id: 8435576755, run: '48507622599', sha: '506d0df32e43b5c4c4cfe64ee03e4825e0b2feb4' };
const PREVIOUS = { id: 8430097882, run: '48464212410', sha: '0af1c45a49439b79ce9600afe0744e645cd204ad' };
const OLDEST = { id: 8380619660, sha: '2fe37a039bb64e54b4185341597b179268708532' };

function lookup(world: FakeGitHub, requested: string[] = []) {
  const deps: Deps = {
    env: { GITHUB_REPOSITORY: REPO, GH_TOKEN: 'test-token' },
    fetch: async (url) => {
      requested.push(url);
      return githubResponse(world, new URL(url));
    },
    now: () => new Date('2026-12-10T09:00:00Z'),
    root: '/nowhere',
    out: () => {},
  };
  return deploymentLookup(deps);
}

async function fault(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof MonitorError) return error.fault;
    throw error;
  }
  throw new Error('expected a MonitorError');
}

function failTheNewest(world: FakeGitHub) {
  world.statuses[NEWEST.id] = [{ state: 'failure', created_at: '2026-12-10T08:47:00Z', log_url: runLog(48507622599) }];
}

describe('the release behind a deploy run', () => {
  test('is the deployment whose status names the run, though a newer one exists', async () => {
    const requested: string[] = [];
    const release = await lookup(capturedGitHub(), requested).forRun(PREVIOUS.run);
    expect(release).toMatchObject({
      deployment_id: PREVIOUS.id,
      sha: PREVIOUS.sha,
      deployed_at: '2026-12-10T03:26:05Z',
    });
    expect(requested[0]).toBe(`https://api.github.com/repos/${REPO}/deployments?environment=production&per_page=10`);
  });

  test('of two deployments naming one run, is the newer', async () => {
    const world = capturedGitHub();
    world.statuses[PREVIOUS.id] = [
      { state: 'success', created_at: '2026-12-10T03:26:05Z', log_url: runLog(48507622599) },
    ];
    expect((await lookup(world).forRun(NEWEST.run))?.deployment_id).toBe(NEWEST.id);
  });

  test('ignores a deployment of another ref', async () => {
    const world = capturedGitHub();
    world.deployments = world.deployments.map((d) => (d.id === NEWEST.id ? { ...d, ref: 'release/v1' } : d));
    expect(await lookup(world).forRun(NEWEST.run)).toBeNull();
  });

  test('does not match a run id that only prefixes the logged one', async () => {
    expect(await lookup(capturedGitHub()).forRun(NEWEST.run.slice(0, -1))).toBeNull();
  });

  test('is none when the run deployed no production release', async () => {
    expect(await lookup(capturedGitHub()).forRun('1')).toBeNull();
  });
});

describe('the release a dispatch names', () => {
  test('with no sha is the newest successful production deployment', async () => {
    const world = capturedGitHub();
    failTheNewest(world);
    expect((await lookup(world).forDispatch(undefined)).deployment_id).toBe(PREVIOUS.id);
  });

  test('counts a superseded deployment reading inactive, success, in_progress', async () => {
    const release = await lookup(capturedGitHub()).forDispatch(PREVIOUS.sha);
    expect(release).toMatchObject({ deployment_id: PREVIOUS.id, deployed_at: '2026-12-10T03:26:05Z' });
  });

  test('counts a deployment whose only status is inactive, dated by the deployment itself', async () => {
    const world = capturedGitHub();
    world.statuses[OLDEST.id] = [world.statuses[OLDEST.id]![0]!];
    const release = await lookup(world).forDispatch(OLDEST.sha);
    expect(release).toMatchObject({ deployment_id: OLDEST.id, deployed_at: '2026-12-08T14:08:38Z' });
  });

  test('whose newest status is failure is not found, and names the deploy run to rerun', async () => {
    const world = capturedGitHub();
    failTheNewest(world);
    expect(await fault(lookup(world).forDispatch(NEWEST.sha))).toMatchObject({
      reason: 'release-not-found',
      value: NEWEST.sha,
      action: 'rerun',
      command: `gh run rerun 48507622599 --repo ${REPO} --failed`,
    });
  });

  test('with no deployment at all is not found, and names the lookup to run', async () => {
    const sha = 'f'.repeat(40);
    expect(await fault(lookup(capturedGitHub()).forDispatch(sha))).toMatchObject({
      reason: 'release-not-found',
      value: sha,
      action: 'fix-input',
      command: `gh api 'repos/${REPO}/deployments?environment=production&sha=${sha}'`,
    });
  });
});

describe('the previous production deployment', () => {
  test('is the newest one created before the release', async () => {
    const releases = lookup(capturedGitHub());
    const served = await releases.forDispatch(NEWEST.sha);
    expect((await releases.before(served))?.deployment_id).toBe(PREVIOUS.id);
  });

  test('skips one whose newest status is failure', async () => {
    const world = capturedGitHub();
    world.statuses[PREVIOUS.id] = [
      { state: 'failure', created_at: '2026-12-10T03:30:00Z', log_url: runLog(48464212410) },
    ];
    const releases = lookup(world);
    const served = await releases.forDispatch(NEWEST.sha);
    expect((await releases.before(served))?.deployment_id).toBe(OLDEST.id);
  });

  test('is none before the first one', async () => {
    const releases = lookup(capturedGitHub());
    const served = await releases.forDispatch(OLDEST.sha);
    expect(await releases.before(served)).toBeNull();
  });
});

describe('a release further back than one page of deployments', () => {
  test('is still found as the one before the newest', async () => {
    const world = capturedGitHub();
    const [newest, previous, ...older] = world.deployments;
    if (!newest || !previous) throw new Error('the fixture holds fewer than two deployments');
    const failed = Array.from({ length: 10 }, (_, i) => ({ ...previous, id: i + 1 }));
    world.deployments = [newest, ...failed, previous, ...older];
    for (const { id, created_at } of failed) {
      world.statuses[id] = [{ state: 'failure', created_at, log_url: runLog(id) }];
    }
    const found = lookup(world);
    const release = await found.forRun(NEWEST.run);
    if (!release) throw new Error('the newest deployment was not found');
    expect((await found.before(release))?.deployment_id).toBe(PREVIOUS.id);
  });
});
