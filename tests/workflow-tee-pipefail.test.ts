// Guard: no workflow step loses a failing command's exit status behind `| tee`.
//
// GitHub runs a step that names no shell as `bash -e {0}`, without pipefail, so
// `producer | tee log` exits with tee's status and a failed producer reads as a
// passing step. `shell: bash` runs `bash --noprofile --norc -eo pipefail {0}`.

import { describe, expect, test } from 'bun:test';
import { listWorkflows, type RunStep, runSteps, workflowText } from './helpers/workflows';

// A real pipe, never the `||` operator, into tee, whether named bare, by path or behind sudo.
const PIPE_INTO_TEE = /(?<!\|)\|(?!\|)&?[ \t]*(?:sudo(?:[ \t]+-\S+)*[ \t]+)?(?:\S*\/)?tee(?![\w-])/;
const SETS_PIPEFAIL = /^[ \t]*set[ \t]+(?:[^\n;&|]*[ \t])?-[a-zA-Z]*o[ \t]+pipefail\b/m;
const READS_PIPESTATUS = /\$\{?PIPESTATUS\b/;

/** True when a failure on the left of a `| tee` in this step cannot fail the step. */
function losesStatus({ run, shell }: Pick<RunStep, 'run' | 'shell'>): boolean {
  if (shell === 'bash' || shell?.includes('pipefail')) return false;
  const script = run
    .replace(/^[ \t]*#.*(?:\n|$)/gm, '')
    .replace(/\\\n\s*/g, ' ')
    .replace(/\|[ \t]*\n\s*/g, '| ');
  const pipe = PIPE_INTO_TEE.exec(script);
  if (!pipe) return false;
  return !SETS_PIPEFAIL.test(script.slice(0, pipe.index)) && !READS_PIPESTATUS.test(script);
}

const offenders = (file: string, text: string) =>
  runSteps(file, text)
    .filter(losesStatus)
    .map((step) => step.label);

describe('losesStatus', () => {
  test.each([
    ['bun run build | tee /tmp/build.log', undefined],
    ['scripts/smoke.sh 2>&1 \\\n  | tee log', undefined],
    ['producer |\n  tee log', undefined],
    ['producer |& tee -a log', undefined],
    ['producer | sudo tee log', undefined],
    ['producer | sudo -E tee log', undefined],
    ['producer | /usr/bin/tee log', undefined],
    ['producer | tee log', 'sh'],
    ['producer | tee log\nset -o pipefail', undefined],
    ['# set -o pipefail\nproducer | tee log', undefined],
  ])('reports %j under shell %j', (run, shell) => {
    expect(losesStatus({ run, shell })).toBe(true);
  });

  test.each([
    ['producer | tee log', 'bash'],
    ['producer | tee log', 'bash -eo pipefail {0}'],
    ['set -o pipefail\nproducer | tee log', undefined],
    ['set -euo pipefail\nproducer | tee log', undefined],
    [`producer | tee log\ncode=\${PIPESTATUS[0]}`, undefined],
    ['producer | tee log\nexit $PIPESTATUS', undefined],
    ['producer || tee log', undefined],
    ['# producer | tee log', undefined],
    ['producer | tee-report', undefined],
  ])('allows %j under shell %j', (run, shell) => {
    expect(losesStatus({ run, shell })).toBe(false);
  });

  test("a step takes its own shell, then its job's default, then the workflow's", () => {
    const fixture = `
defaults:
  run:
    shell: bash
jobs:
  workflow-default:
    steps:
      - run: producer | tee log
  job-default:
    defaults:
      run:
        shell: sh
    steps:
      - name: inherits it
        run: producer | tee log
      - name: names its own
        shell: bash
        run: producer | tee log
`;
    expect(offenders('fixture.yml', fixture)).toEqual(['fixture.yml job-default[0 inherits it]']);
  });
});

describe('no workflow step pipes into tee without pipefail', () => {
  const steps = listWorkflows().flatMap((file) => runSteps(file, workflowText(file)));

  test('the scan reaches the workflows that pipe into tee', () => {
    const piped = steps.filter((step) => PIPE_INTO_TEE.test(step.run.replace(/\\\n\s*/g, ' ')));
    const files = new Set(piped.map((step) => step.label.split(' ')[0]));
    expect([...files]).toEqual(expect.arrayContaining(['ci.yml', 'deploy.yml', 'web-audit-cli-parity.yml']));
  });

  test('every step that pipes into tee reports the status of what feeds it', () => {
    expect(
      steps.filter(losesStatus).map((step) => step.label),
      'name `shell: bash` on the step, or `set -o pipefail` before the pipe',
    ).toEqual([]);
  });
});
