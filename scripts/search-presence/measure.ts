// The measuring half of a run: the fleet takes a snapshot, then report.py reads
// it twice. `worse` and `render` exit 1 for a finding, and so does a Python
// traceback, so each counts as run only when it printed what it was asked for.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Ran, SkillRunner } from './steps';

export type StepState = 'ran' | 'failed' | 'skipped';

interface Observation {
  status?: string;
  value?: string;
}

export interface Worsening {
  rule: string;
  id: string;
  subject: string | null;
  before: Observation & { at: string };
  after: Observation;
}

export interface WorseReport {
  schema: 'search-presence-worse';
  worse: Worsening[];
  counts?: { brave?: { found: number; total: number } | null };
}

export interface Measured {
  steps: { fleet: StepState; worse: StepState; render: StepState };
  worse: WorseReport | null;
  rendered: string;
  blocking: boolean;
  /** The first script that failed outright. */
  failed: { step: 'fleet' | 'worse' | 'render'; ran: Ran } | null;
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function snapshotOf(fleet: Ran): string | null {
  if (fleet.exit !== 0) return null;
  const data = json(fleet.stdout) as { sites?: { snapshot?: string }[] } | null;
  return data?.sites?.[0]?.snapshot ?? null;
}

function worseOf(ran: Ran): WorseReport | null {
  if (ran.exit !== 0 && ran.exit !== 1) return null;
  const data = json(ran.stdout) as Partial<WorseReport> | null;
  return data?.schema === 'search-presence-worse' && Array.isArray(data.worse) ? (data as WorseReport) : null;
}

export async function measure(
  run: SkillRunner,
  input: { weekly: boolean; config: string; out: string; submitReport: string | null },
): Promise<Measured> {
  const result: Measured = {
    steps: { fleet: 'skipped', worse: 'skipped', render: 'skipped' },
    worse: null,
    rendered: '',
    blocking: false,
    failed: null,
  };
  // A release checks that each page is findable; the weekly run also asks the questions and rereads old coverage.
  const depth = input.weekly ? ['--answers', '--max', '300', '--max-age', '6'] : ['--answers', 'presence', '--max', '300'];
  const submitted = input.submitReport ? ['--submit-report', input.submitReport] : [];
  const fleet = await run({
    step: 'fleet',
    script: 'fleet.py',
    args: ['run', '--config', input.config, ...submitted, ...depth, '--json'],
  });
  const snapshot = snapshotOf(fleet);
  if (!snapshot) {
    result.steps.fleet = 'failed';
    result.failed = { step: 'fleet', ran: fleet };
    return result;
  }
  result.steps.fleet = 'ran';

  const worse = await run({ step: 'worse', script: 'report.py', args: ['worse', snapshot, '--json'] });
  result.worse = worseOf(worse);
  result.steps.worse = result.worse ? 'ran' : 'failed';
  if (result.worse) writeFileSync(join(input.out, 'worse.json'), worse.stdout);
  else result.failed = { step: 'worse', ran: worse };

  const render = await run({ step: 'render', script: 'report.py', args: ['render', snapshot, '--config', input.config] });
  const rendered = (render.exit === 0 || render.exit === 1) && render.stdout.trim() !== '';
  result.steps.render = rendered ? 'ran' : 'failed';
  if (rendered) {
    result.rendered = render.stdout;
    result.blocking = render.exit === 1;
  } else {
    result.failed ??= { step: 'render', ran: render };
  }
  return result;
}
