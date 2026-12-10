// State between runs is one artifact, restored only from this workflow's own
// runs on main in this repository: an artifact's name says nothing about
// which run saved it.

import { appendFileSync, mkdirSync } from 'node:fs';
import { type Deps, errorText, type Fault } from './contract';
import { github } from './github';
import { readBaseline } from './select';
import { exec, pick } from './steps';

const STATE_ARTIFACT = 'search-presence-state';
const WORKFLOW = 'search-presence-monitor.yml';

interface Run {
  id: number;
  head_repository: { id: number } | null;
}

interface Artifact {
  name: string;
  expired: boolean;
  created_at: string;
}

export interface Saved {
  run_id: number;
  created_at: string;
}

export class SavedStateError extends Error {
  constructor(
    /** The run whose saved state could not be used; null when the directory held a file no run saved. */
    readonly runId: number | null,
    message: string,
    /** What fixes it, when running again would restore the same thing. */
    readonly fix?: Pick<Fault, 'action' | 'command'>,
  ) {
    super(message);
  }
}

/** The newest unexpired state artifact among this run's own and this workflow's completed runs on main. */
async function newestState(deps: Deps): Promise<Saved | null> {
  const repo = deps.env.GITHUB_REPOSITORY;
  const { id: repoId } = await github<{ id: number }>(deps, `repos/${repo}`);
  const { workflow_runs: runs } = await github<{ workflow_runs: Run[] }>(
    deps,
    `repos/${repo}/actions/workflows/${WORKFLOW}/runs?branch=main&status=completed&per_page=20`,
  );
  // The branch filter matches a name, which a branch in another repository can share.
  const ours = runs.filter((run) => run.head_repository?.id === repoId).map((run) => run.id);
  // A rerun's earlier attempt may have saved the newest state, and its run is not `completed` yet.
  const current = deps.env.GITHUB_RUN_ID ? [Number(deps.env.GITHUB_RUN_ID)] : [];
  let newest: Saved | null = null;
  for (const run of new Set([...current, ...ours])) {
    const { artifacts } = await github<{ artifacts: Artifact[] }>(
      deps,
      `repos/${repo}/actions/runs/${run}/artifacts?per_page=100`,
    );
    for (const artifact of artifacts) {
      if (artifact.name !== STATE_ARTIFACT || artifact.expired) continue;
      if (!newest || artifact.created_at > newest.created_at) {
        newest = { run_id: run, created_at: artifact.created_at };
      }
    }
  }
  return newest;
}

/**
 * Fills `stateDir` and tells the workflow it may save it again. A failed list or download writes no step output, so
 * an empty state never replaces a good one.
 */
export async function restoreState(deps: Deps, stateDir: string): Promise<Saved | null> {
  mkdirSync(stateDir, { recursive: true });
  const saved = await newestState(deps);
  if (saved) {
    const args = ['--repo', `${deps.env.GITHUB_REPOSITORY}`, '--name', STATE_ARTIFACT, '--dir', stateDir];
    const ran = await exec(
      ['gh', 'run', 'download', String(saved.run_id), ...args],
      pick(deps.env, ['PATH', 'HOME', 'GH_TOKEN']),
      deps.root,
    );
    if (ran.exit !== 0) {
      const detail = ran.stderr.trim() || `exit ${ran.exit}`;
      throw new SavedStateError(saved.run_id, `gh run download ${saved.run_id}: ${detail}`);
    }
  }
  try {
    // Ahead of the step output: reporting this state as restored would save the same file again as the newest.
    readBaseline(stateDir);
  } catch (error) {
    const from = saved ? `run ${saved.run_id}` : stateDir;
    const message = `release-baseline.json from ${from} is unreadable: ${errorText(error)}`;
    if (!saved) throw new SavedStateError(null, message);
    const artifacts = `repos/${deps.env.GITHUB_REPOSITORY}/actions/runs/${saved.run_id}/artifacts`;
    throw new SavedStateError(saved.run_id, message, {
      action: 'fix-input',
      command: `gh api ${artifacts} --jq '.artifacts[] | select(.name == "${STATE_ARTIFACT}") | .id'`,
    });
  }
  if (deps.env.GITHUB_OUTPUT) appendFileSync(deps.env.GITHUB_OUTPUT, `state=${saved ? 'restored' : 'cold'}\n`);
  return saved;
}
