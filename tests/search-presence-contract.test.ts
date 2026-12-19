// The monitor's command contract: its arguments and error envelope, what its
// children may see, and what reaches a log, an artifact or an annotation.

import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REASONS, RUNBOOK_URL } from '../scripts/search-presence/contract';
import {
  baselineJson,
  DEPLOY_RUN,
  KEY,
  makeWorld,
  SECRETS,
  sitemap,
  submitReply,
} from './fixtures/search-presence/world';
import { REPO_ROOT } from './helpers/workflows';

const DEPLOYED = ['release', '--deploy-run', DEPLOY_RUN, '--apply'];
const USAGE_COMMAND = 'bun scripts/search-presence/monitor.ts --help';

// A full run spawns the stand-in `uv` and `gh` processes. The slowest test took 5.9 s at load average 51 to 53 on 16
// cores, and 9.5 s with the run and six busy loops sharing two cores. Those runs are the ones the monitor tests make,
// whose slowest took 14.7 s, so this file takes the same 30 s.
setDefaultTimeout(30_000);

describe('arguments', () => {
  test.each([
    ['weekly with --sha', ['weekly', '--sha', 'a'.repeat(40)]],
    ['weekly with --apply', ['weekly', '--apply']],
    ['weekly with --deploy-run', ['weekly', '--deploy-run', '1']],
    ['release with both ways to name it', ['release', '--deploy-run', '1', '--sha', 'a'.repeat(40)]],
    ['a deploy run that is not a number', ['release', '--deploy-run', 'latest']],
    ['no mode', []],
    ['an unknown mode', ['nightly']],
    ['an unknown flag', ['release', '--force']],
  ])('%s is refused with usage before anything is read', async (_name, argv) => {
    const world = makeWorld();
    const run = await world.run(...argv);
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({
      reason: 'usage',
      exit_code: 2,
      next_step: { action: 'fix-input', command: USAGE_COMMAND, docs: `${RUNBOOK_URL}#usage` },
    });
    expect(world.requests).toEqual([]);
  });

  test('a --sha that is not 40 hex is refused, naming how to resolve it', async () => {
    const world = makeWorld();
    const run = await world.run('release', '--sha', '506d0df');
    expect(run.json).toMatchObject({
      reason: 'usage',
      value: '506d0df',
      next_step: { command: 'git rev-parse 506d0df' },
    });
  });

  test.each([
    [['weekly', '--apply'], '--apply'],
    [['weekly', '--sha', 'a'.repeat(40), '--apply'], '--sha --apply'],
    [['release', '--deploy-run', '1', '--sha', 'a'.repeat(40)], '--deploy-run --sha'],
    [['release', '--force'], '--force'],
  ])('%j is refused naming %s, not the whole command line', async (argv, value) => {
    expect((await makeWorld().run(...argv)).json).toMatchObject({ reason: 'usage', value });
  });

  test('--out is required', async () => {
    const world = makeWorld();
    expect(await world.main(['weekly', '--json'])).toBe(2);
    expect(JSON.parse(world.lines.at(-1) ?? '{}')).toMatchObject({ reason: 'usage', value: '--out' });
  });

  test('--help exits 0 and names the modes, the exit codes, the files and the runbook', async () => {
    const child = Bun.spawnSync(['bun', 'scripts/search-presence/monitor.ts', '--help'], { cwd: REPO_ROOT });
    const help = child.stdout.toString();
    expect(child.exitCode).toBe(0);
    for (const part of ['release', 'weekly', 'Exit codes:', '0 ', '1 ', '2 ', 'summary.json', RUNBOOK_URL]) {
      expect(help).toContain(part);
    }
  });
});

describe('what a run needs before it starts', () => {
  test.each([
    ['search-presence.toml', 'config-missing'],
    ['skill/search-presence/scripts/fleet.py', 'skill-missing'],
  ])('without %s the run stops with %s', async (missing, reason) => {
    const world = makeWorld();
    rmSync(join(missing.startsWith('skill/') ? world.dir : world.root, missing));
    const run = await world.run('weekly');
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({ reason });
    expect(world.requests).toEqual([]);
  });

  test('config-missing names the validate command with the resolved path', async () => {
    const world = makeWorld();
    rmSync(join(world.root, 'search-presence.toml'));
    const run = await world.run('weekly');
    expect(run.json).toMatchObject({
      next_step: {
        command: `uv run --script ${world.skillDir}/scripts/fleet.py validate --config ${world.root}/search-presence.toml`,
      },
    });
  });

  test('an --out holding public/ is refused: secrets are rewritten out of every file in it', async () => {
    const world = makeWorld();
    expect(await world.main(['weekly', '--out', world.root, '--json'])).toBe(2);
    expect(JSON.parse(world.lines.at(-1) ?? '{}')).toMatchObject({ reason: 'usage', value: world.root });
    expect(readFileSync(join(world.root, 'public', `${KEY}.txt`), 'utf8')).toBe(KEY);
  });

  test.each(['GH_TOKEN', 'GITHUB_REPOSITORY', 'SEARCH_PRESENCE_STATE_DIR'])(
    'without %s it is a usage error',
    async (name) => {
      const world = makeWorld();
      delete world.env[name];
      expect((await world.run('weekly')).json).toMatchObject({ reason: 'usage', value: name });
    },
  );

  test('names every missing variable at once', async () => {
    const world = makeWorld();
    delete world.env.GH_TOKEN;
    delete world.env.SEARCH_PRESENCE_STATE_DIR;
    expect((await world.run('weekly')).json).toMatchObject({
      reason: 'usage',
      value: 'GH_TOKEN, SEARCH_PRESENCE_STATE_DIR',
    });
  });

  test.each([
    ['no key file', (root: string) => rmSync(join(root, 'public', `${KEY}.txt`)), 0],
    [
      'two key files',
      (root: string) => writeFileSync(join(root, 'public', 'abcdefgh12345678.txt'), 'abcdefgh12345678'),
      2,
    ],
  ])('with %s under public/ it stops with key-file-missing', async (_name, arrange, count) => {
    const world = makeWorld();
    arrange(world.root);
    const run = await world.run('weekly');
    expect(run.json).toMatchObject({
      reason: 'key-file-missing',
      value: count,
      next_step: { action: 'edit-site', command: null },
    });
    expect(world.requests).toEqual([]);
  });
});

describe('what the skill scripts see', () => {
  test('each gets only its own variables: never GH_TOKEN or another lane’s key', async () => {
    const world = makeWorld();
    Object.assign(world.env, {
      PERPLEXITY_API_KEY: 'p',
      EXA_API_KEY: 'e',
      XAI_API_KEY: 'x',
      OPENAI_API_KEY: 'o',
      INDEXNOW_KEY: 'from-the-caller',
      UV_EXCLUDE_NEWER: '2026-12-10T00:00:00Z',
    });
    await world.run(...DEPLOYED);
    const seen = Object.fromEntries(world.skillCalls().map((call) => [call.name, Object.keys(call.env).sort()]));
    const shared = ['HOME', 'PATH', 'SEARCH_PRESENCE_STATE_DIR', 'UV_EXCLUDE_NEWER'];
    expect(seen).toEqual({
      submit: [...shared, 'INDEXNOW_KEY'].sort(),
      fleet: [...shared, ...Object.keys(SECRETS)].sort(),
      'report.worse': shared,
      'report.render': shared,
    });
    expect(world.skillCalls()[0]?.env.INDEXNOW_KEY).toBe(KEY);
  });

  test('the IndexNow key is on no argv, in no log, and in no output file', async () => {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson({ retired: '2026-12-01' }) });
    world.site.heads['/retired'] = 404;
    await world.run(...DEPLOYED);
    expect(world.posts()).toHaveLength(1);
    expect(
      world
        .skillCalls()
        .flatMap((call) => call.argv)
        .join(' '),
    ).not.toContain(KEY);
    expect(world.everyFile(world.outDir)).not.toContain(KEY);
    expect(world.everyFile(world.stateDir)).not.toContain(KEY);
    expect(world.lines.join('\n')).not.toContain(KEY);
    expect(world.stepSummary()).not.toContain(KEY);
  });

  test('a secret a script prints or writes is replaced everywhere an artifact can carry it', async () => {
    const world = makeWorld();
    const leak = [...Object.values(SECRETS), KEY, 'gh-token-secret-value'].join(' ');
    world.scenario.uv.fleet = {
      ...world.scenario.uv.fleet,
      stderr: `stderr ${leak}`,
      files: {
        [join(world.outDir, 'logs', 'child-wrote.txt')]: leak,
        [join(world.stateDir, 'coverage', 'cache.json')]: JSON.stringify({ url: `https://x/?apikey=${leak}` }),
      },
    };
    world.scenario.uv['report.render'] = { stdout: `## Report\n${leak}\n` };
    await world.run(...DEPLOYED);
    const artifacts = [world.everyFile(world.outDir), world.everyFile(world.stateDir), world.stepSummary()].join('\n');
    expect(artifacts).toContain('<redacted>');
    for (const secret of [...Object.values(SECRETS), KEY, 'gh-token-secret-value']) {
      expect(artifacts).not.toContain(secret);
    }
  });
});

describe('what may be uploaded', () => {
  test('a run says both directories are clean only after rewriting them, failed or not', async () => {
    const world = makeWorld();
    world.site.sitemapStatus = 502;
    await world.run(...DEPLOYED);
    expect(world.stepOutput()).toBe('state=cold\nscrubbed=true\n');
  });

  test('a run that cannot finish rewriting them says nothing, so neither is uploaded', async () => {
    const world = makeWorld();
    mkdirSync(world.stateDir, { recursive: true });
    writeFileSync(join(world.stateDir, 'unreadable'), 'x', { mode: 0o000 });
    expect((await world.run(...DEPLOYED)).code).toBe(2);
    expect(world.stepOutput()).not.toContain('scrubbed');
  });
});

describe('next steps', () => {
  test('on a runner, a rerun replays the failed run', async () => {
    const world = makeWorld();
    Object.assign(world.env, { GITHUB_ACTIONS: 'true', GITHUB_RUN_ID: '999' });
    world.github.failing = /actions\/workflows/;
    const run = await world.run(...DEPLOYED);
    expect(run.json).toMatchObject({
      reason: 'state-restore-failed',
      next_step: { action: 'rerun', command: 'gh run rerun 999 --repo brettdavies/agentnative-site --failed' },
    });
    expect(world.stepOutput()).not.toContain('state=');
    expect(world.skillCalls()).toEqual([]);
  });

  test('elsewhere, it is the failed invocation', async () => {
    const world = makeWorld();
    world.github.failing = /deployments/;
    const run = await world.run('weekly');
    expect(run.json).toMatchObject({
      reason: 'github-read-failed',
      value: 'repos/brettdavies/agentnative-site/deployments?environment=production&per_page=10',
      next_step: { command: `bun scripts/search-presence/monitor.ts weekly --out ${world.outDir} --json` },
    });
  });

  test('every reason, and a failed skill checkout, has a runbook heading with that anchor', () => {
    const runbook = readFileSync(join(REPO_ROOT, 'docs/runbooks/search-presence-monitor.md'), 'utf8');
    const headings = runbook
      .split('\n')
      .filter((line) => /^#{2,4} /.test(line))
      .map((line) => line.replace(/^#+ /, ''));
    for (const reason of [...REASONS, 'skill-checkout-failed']) expect(headings).toContain(reason);
  });
});

describe('on a runner', () => {
  test('the key is masked before any other line', async () => {
    const world = makeWorld();
    world.env.GITHUB_ACTIONS = 'true';
    await world.run(...DEPLOYED);
    expect(world.lines[0]).toBe(`::add-mask::${KEY}`);
  });

  test('one error annotation names each worsening', async () => {
    const world = makeWorld();
    world.env.GITHUB_ACTIONS = 'true';
    world.scenario.uv.submit = submitReply('submit-rate-limited');
    world.scenario.uv['report.worse'] = {
      exit: 1,
      stdout: readFileSync(join(import.meta.dir, 'fixtures/search-presence/skill/worse-found.json'), 'utf8'),
    };
    await world.run(...DEPLOYED);
    const annotations = world.lines.filter((line) => line.startsWith('::error '));
    expect(annotations).toHaveLength(3);
    expect(annotations[0]).toStartWith('::error title=A release run::A release run: IndexNow not sent: N2 warn');
    expect(annotations[1]).toStartWith('::error title=What anc.dev serves crawlers::');
    expect(annotations[2]).toStartWith('::error title=Bing%2C per URL::');
  });

  test('one error annotation names an envelope error', async () => {
    const world = makeWorld();
    world.env.GITHUB_ACTIONS = 'true';
    world.site.sitemapStatus = 502;
    await world.run(...DEPLOYED);
    expect(world.lines.filter((line) => line.startsWith('::error '))).toEqual([
      expect.stringContaining('::error title=sitemap-unreadable::'),
    ]);
  });

  test('away from a runner there are no workflow commands, for a worsening or an error', async () => {
    const world = makeWorld();
    world.scenario.uv.submit = submitReply('submit-rate-limited');
    expect((await world.run(...DEPLOYED)).code).toBe(1);
    world.site.sitemap = sitemap({});
    expect((await world.run(...DEPLOYED)).code).toBe(2);
    expect(world.lines.filter((line) => line.startsWith('::'))).toEqual([]);
  });
});

describe('an empty secret', () => {
  test('is named in the report with the command that sets it', async () => {
    const world = makeWorld();
    world.env.BING_WEBMASTER_API_KEY = '';
    await world.run(...DEPLOYED);
    expect(world.report()).toContain(
      'BING_WEBMASTER_API_KEY is empty, so what it reads is unknown. Set it: `~/.claude/skills/1password/scripts/read_field.sh "Bing Webmaster API Key - Personal Account" credential | gh secret set BING_WEBMASTER_API_KEY --env search-presence --repo brettdavies/agentnative-site`',
    );
    expect(world.report()).not.toContain('BRAVE_SEARCH_API_KEY is empty');
  });
});

describe('the job summary', () => {
  test('leads with each worsening and carries the report', async () => {
    const world = makeWorld();
    world.scenario.uv.submit = submitReply('submit-rate-limited');
    await world.run(...DEPLOYED);
    expect(world.stepSummary()).toStartWith('- A release run: IndexNow not sent:');
    expect(world.stepSummary()).toContain('# anc.dev search presence: release 506d0df');
  });

  test('over the size limit, drops the evidence section first', async () => {
    const world = makeWorld();
    const evidence = `<details><summary>Evidence</summary>\n\n${'x'.repeat(1_100_000)}\n\n</details>\n`;
    world.scenario.uv['report.render'] = { files: {}, stdout: `## Search presence: anc.dev\n\nkept\n\n${evidence}` };
    await world.run(...DEPLOYED);
    const summary = world.stepSummary();
    expect(Buffer.byteLength(summary)).toBeLessThan(1024 * 1024);
    expect(summary).toContain('kept');
    expect(summary).not.toContain('<summary>Evidence</summary>');
    expect(world.report()).toContain('<summary>Evidence</summary>');
  });
});
