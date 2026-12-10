// The monitor workflow's own rules: when it runs, what it may touch, and what
// reaches the script. Action pins are held by workflow-pins.test.ts.
// biome-ignore-all lint/suspicious/noTemplateCurlyInString: GitHub expressions are the literals under test.

import { describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { workflowText } from './helpers/workflows';

interface Step {
  id?: string;
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
  'timeout-minutes'?: number;
}

interface Job {
  if: string;
  env?: unknown;
  permissions?: unknown;
  environment: string;
  concurrency: unknown;
  'timeout-minutes': number;
  steps: Step[];
}

interface Workflow {
  'run-name': string;
  on: Record<string, unknown>;
  env?: unknown;
  permissions: unknown;
  concurrency?: unknown;
  jobs: Record<string, Job>;
}

const text = () => workflowText('search-presence-monitor.yml');
const workflow = () => yaml.load(text()) as Workflow;
const job = (): Job => {
  const monitor = workflow().jobs.monitor;
  if (!monitor) throw new Error('no monitor job');
  return monitor;
};

function step(find: (s: Step) => boolean): Step {
  const found = job().steps.find(find);
  if (!found) throw new Error('no such step');
  return found;
}

const monitorStep = () => step((s) => s.id === 'monitor');
const upload = (name: string) => step((s) => s.with?.name === name);

/** The arguments the monitor step's shell hands the script, with `bun` replaced by a printer. */
function scriptArgs(env: Record<string, string>) {
  const bin = mkdtempSync(join(tmpdir(), 'sp-workflow-'));
  writeFileSync(join(bin, 'bun'), '#!/bin/sh\nfor arg in "$@"; do printf "%s\\n" "$arg"; done\n');
  chmodSync(join(bin, 'bun'), 0o755);
  const child = Bun.spawnSync(['bash', '--noprofile', '--norc', '-eo', 'pipefail', '-c', monitorStep().run ?? ''], {
    env: { PATH: `${bin}:/usr/bin:/bin`, RUNNER_TEMP: '/rt', INPUT_SHA: '', ...env },
  });
  return { code: child.exitCode, args: child.stdout.toString().trimEnd().split('\n') };
}

const SCRIPT = 'scripts/search-presence/monitor.ts';
const TAIL = ['--out', '/rt/search-presence-out', '--json'];

describe('when it runs', () => {
  test('after a deploy run on main completes, every Monday, and by hand', () => {
    const { on } = workflow();
    expect(on.workflow_run).toEqual({ workflows: ['deploy'], types: ['completed'], branches: ['main'] });
    expect(on.schedule).toEqual([{ cron: '37 9 * * 1' }]);
    expect(on.workflow_dispatch).toMatchObject({
      inputs: {
        mode: { type: 'choice', options: ['release', 'weekly'], default: 'weekly' },
        sha: { type: 'string', default: '' },
        dry_run: { type: 'boolean', default: true },
      },
    });
  });

  test('names the workflow the deploy file declares', () => {
    expect((yaml.load(workflowText('deploy.yml')) as { name: string }).name).toBe('deploy');
  });

  test('for a deploy run, only one that succeeded on a push or dispatch of this repository', () => {
    expect(job().if.replace(/\s+/g, ' ').trim()).toBe(
      "github.event_name != 'workflow_run' || (github.event.workflow_run.conclusion == 'success' && " +
        "(github.event.workflow_run.event == 'push' || github.event.workflow_run.event == 'workflow_dispatch') && " +
        'github.event.workflow_run.head_repository.full_name == github.repository)',
    );
  });

  test('one at a time, grouped on the job so a skipped run never cancels a queued one', () => {
    expect(workflow().concurrency).toBeUndefined();
    expect(job().concurrency).toEqual({
      group: 'search-presence-monitor-${{ github.repository }}',
      'cancel-in-progress': false,
    });
  });

  test('with a name the report pull can read the mode from', () => {
    expect(workflow()['run-name']).toStartWith('search-presence ${{');
    expect(workflow()['run-name']).toContain("'weekly'");
    expect(workflow()['run-name']).toContain("format('release {0}'");
  });
});

describe('what it may touch', () => {
  test('reads contents, runs and deployments, and nothing else', () => {
    expect(workflow().permissions).toEqual({ contents: 'read', actions: 'read', deployments: 'read' });
    expect(job().permissions).toBeUndefined();
  });

  test('runs in the search-presence environment', () => {
    expect(job().environment).toBe('search-presence');
  });

  test('gives each secret to one step and no other', () => {
    expect(workflow().env).toBeUndefined();
    expect(job().env).toBeUndefined();
    const uses = job().steps.flatMap((s) =>
      [...JSON.stringify([s.env, s.with, s.run, s.if]).matchAll(/secrets\.(\w+)/g)].map(
        (match) => `${s.id}:${match[1]}`,
      ),
    );
    expect(uses.sort()).toEqual([
      'monitor:ANTHROPIC_API_KEY',
      'monitor:ANTHROPIC_WORKSPACE_ID',
      'monitor:BING_WEBMASTER_API_KEY',
      'monitor:BRAVE_SEARCH_API_KEY',
      'skill:SEARCH_PRESENCE_SKILL_TOKEN',
    ]);
  });

  test('checks out main and the skill alone, keeping neither token on disk', () => {
    const checkouts = job().steps.filter((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkouts.map((s) => s.with)).toEqual([
      { ref: 'main', 'persist-credentials': false },
      {
        repository: 'brettdavies/agent-skills',
        ref: 'main',
        path: 'agent-skills',
        'sparse-checkout': 'search-presence',
        token: '${{ secrets.SEARCH_PRESENCE_SKILL_TOKEN }}',
        'persist-credentials': false,
      },
    ]);
  });

  test('fixes the date Python dependencies may be as new as', () => {
    expect(monitorStep().env?.UV_EXCLUDE_NEWER).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00Z$/);
  });
});

describe('what reaches the script', () => {
  test('inputs and event fields arrive as variables, never written into a script', () => {
    for (const s of job().steps) expect(s.run ?? '').not.toContain('${{');
    expect(monitorStep().env).toMatchObject({
      EVENT_NAME: '${{ github.event_name }}',
      DEPLOY_RUN_ID: '${{ github.event.workflow_run.id }}',
      INPUT_MODE: '${{ inputs.mode }}',
      INPUT_SHA: '${{ inputs.sha }}',
      INPUT_DRY_RUN: '${{ inputs.dry_run }}',
      GH_TOKEN: '${{ github.token }}',
    });
  });

  test.each([
    [
      'a deploy run applies',
      { EVENT_NAME: 'workflow_run', DEPLOY_RUN_ID: '42' },
      ['release', '--deploy-run', '42', '--apply'],
    ],
    ['the schedule never does', { EVENT_NAME: 'schedule' }, ['weekly']],
    [
      'a dispatch with the defaults does not',
      { EVENT_NAME: 'workflow_dispatch', INPUT_MODE: 'weekly', INPUT_DRY_RUN: 'true' },
      ['weekly'],
    ],
    [
      'a release dispatch with dry_run left on does not',
      { EVENT_NAME: 'workflow_dispatch', INPUT_MODE: 'release', INPUT_DRY_RUN: 'true' },
      ['release'],
    ],
    [
      'a release dispatch with dry_run false does',
      { EVENT_NAME: 'workflow_dispatch', INPUT_MODE: 'release', INPUT_SHA: 'abc123', INPUT_DRY_RUN: 'false' },
      ['release', '--sha', 'abc123', '--apply'],
    ],
    [
      'a weekly dispatch passes what it was given, for the script to refuse',
      { EVENT_NAME: 'workflow_dispatch', INPUT_MODE: 'weekly', INPUT_SHA: 'abc123', INPUT_DRY_RUN: 'false' },
      ['weekly', '--sha', 'abc123', '--apply'],
    ],
    [
      'a sha with spaces and shell characters stays one argument',
      { EVENT_NAME: 'workflow_dispatch', INPUT_MODE: 'release', INPUT_SHA: 'a b; echo $(id)', INPUT_DRY_RUN: 'true' },
      ['release', '--sha', 'a b; echo $(id)'],
    ],
  ])('%s', (_name, env, args) => {
    expect(scriptArgs(env)).toEqual({ code: 0, args: [SCRIPT, ...args, ...TAIL] });
  });

  test('an event with no run defined fails', () => {
    expect(scriptArgs({ EVENT_NAME: 'push' }).code).not.toBe(0);
  });
});

describe('what a run leaves behind', () => {
  test('no step may fail quietly', () => {
    expect(text()).not.toContain('continue-on-error');
  });

  test('the state, only once the monitor has restored it and rewritten the secrets out', () => {
    expect(upload('search-presence-state').if).toBe(
      "always() && steps.monitor.outputs.state != '' && steps.monitor.outputs.scrubbed == 'true'",
    );
    expect(upload('search-presence-state').with?.path).toBe(monitorStep().env?.SEARCH_PRESENCE_STATE_DIR);
  });

  test('the report after a failure too, once the secrets are rewritten out', () => {
    expect(upload('search-presence-report').if).toBe("always() && steps.monitor.outputs.scrubbed == 'true'");
    expect(upload('search-presence-report').with?.path).toBe('${{ runner.temp }}/search-presence-out');
  });

  test.each(['search-presence-state', 'search-presence-report'])(
    '%s is kept 90 days, and a rerun replaces its own',
    (name) => {
      expect(upload(name).with).toMatchObject({ 'retention-days': 90, overwrite: true });
    },
  );

  test('the monitor step stops with time left to upload', () => {
    expect(monitorStep()['timeout-minutes']).toBe(105);
    expect(job()['timeout-minutes']).toBe(120);
  });

  test('a failed skill checkout says which secret to set', () => {
    const diagnosis = step((s) => s.if === "failure() && steps.skill.outcome == 'failure'");
    const printed = Bun.spawnSync(['bash', '-c', diagnosis.run ?? '']).stdout.toString();
    expect(printed).toStartWith('::error title=skill-checkout-failed::');
    expect(printed).toContain(
      '~/.claude/skills/1password/scripts/read_field.sh "GitHub Token - search-presence skill read (agent-skills)" credential |',
    );
    expect(printed).toContain(
      'gh secret set SEARCH_PRESENCE_SKILL_TOKEN --env search-presence --repo brettdavies/agentnative-site',
    );
  });
});
