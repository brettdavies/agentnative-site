// Shared access to the tracked GitHub workflow files for tests that
// assert directly on their contents.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as yaml from 'js-yaml';

export const REPO_ROOT = new URL('../..', import.meta.url).pathname;
export const WORKFLOWS_DIR = join(REPO_ROOT, '.github/workflows');

/** Every path git tracks. A file removed from the tree stays listed until the removal is staged. */
export function trackedPaths(): string[] {
  const listing = Bun.spawnSync(['git', 'ls-files'], { cwd: REPO_ROOT });
  if (listing.exitCode !== 0) throw new Error(`git ls-files failed: ${listing.stderr.toString()}`);
  return listing.stdout.toString().split('\n').filter(Boolean);
}

export function listWorkflows(): string[] {
  return readdirSync(WORKFLOWS_DIR)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .sort();
}

export function workflowText(file: string): string {
  return readFileSync(join(WORKFLOWS_DIR, file), 'utf8');
}

interface Defaults {
  run?: { shell?: string };
}
interface Workflow {
  defaults?: Defaults;
  jobs?: Record<string, { defaults?: Defaults; steps?: { name?: string; run?: string; shell?: string }[] }>;
}

export interface RunStep {
  label: string;
  run: string;
  /** The shell the step, its job or its workflow names; absent means the runner's `bash -e {0}`. */
  shell?: string;
}

/** The `run:` steps of one workflow document, each labeled by where it lives. */
export function runSteps(file: string, text: string): RunStep[] {
  const workflow = yaml.load(text) as Workflow;
  return Object.entries(workflow.jobs ?? {}).flatMap(([jobId, job]) =>
    (job.steps ?? []).flatMap((step, index) => {
      if (!step.run) return [];
      const shell = step.shell ?? job.defaults?.run?.shell ?? workflow.defaults?.run?.shell;
      return [{ label: `${file} ${jobId}[${index} ${step.name ?? ''}]`, run: step.run, shell }];
    }),
  );
}
