// A release run and a weekly run end to end, against stand-ins for every
// skill script and outside API: what gets sent, when the baseline moves, and
// which exit code the run ends with.

import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import { join } from 'node:path';
import {
  baselineJson,
  DEPLOY_RUN,
  makeWorld,
  NEWEST_ID,
  NEWEST_SHA,
  SECRETS,
  sitemap,
  submitReply,
} from './fixtures/search-presence/world';

// Each run spawns the stand-in `uv` and `gh` processes. The slowest test took 9.3 s at load average 39 to 52 on 16
// cores, and 14.7 s with the run and six busy loops sharing two cores. 30 s is about twice that, so a hang still fails.
setDefaultTimeout(30_000);

const DEPLOYED = ['release', '--deploy-run', DEPLOY_RUN, '--apply'];
/** Every page was dated before the send that wrote this, except p1, which moved after it. */
const BASELINE = {
  p1: '2026-12-01',
  p2: '2026-12-01',
  about: '2026-12-01',
  'score/gone': '2026-12-01',
  hidden: '2026-12-01',
};
const P1 = 'https://anc.dev/p1';

describe('a deploy-triggered release run', () => {
  test('sends the selection to IndexNow with --apply and reports what the skill did with it', async () => {
    const world = makeWorld();
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(0);
    expect(world.argvOf('submit')).toEqual([
      '--origin',
      'https://anc.dev',
      '--channel',
      'indexnow',
      '--url-file',
      `${world.outDir}/logs/submit-urls.txt`,
      '--crawler-hints',
      'on',
      '--hints-overlap',
      'send',
      '--apply',
      '--json',
    ]);
    expect(run.json).toMatchObject({ indexnow: 'sent', submitted: { sent: 2, unchanged: 1, skipped: 2 } });
    expect(world.report()).toContain('2 sent, 1 unchanged, 2 skipped (submit.json)');
  });

  test('writes the summary with its documented keys', async () => {
    const world = makeWorld();
    const run = await world.run(...DEPLOYED);
    expect(run.json).toEqual({
      mode: 'release',
      release: { deployment_id: NEWEST_ID, sha: NEWEST_SHA, deployed_at: '2026-12-10T08:46:12Z' },
      state: 'cold',
      selection: { added: 0, changed: 0, tied: 5, removed: 0, baseline: 'previous-deployment' },
      submitted: { sent: 2, unchanged: 1, skipped: 2 },
      removed: { sent: 0, still_served: 0, unread: 0 },
      blocking: false,
      indexnow: 'sent',
      worse: 0,
      steps: { submit: 'ran', fleet: 'ran', worse: 'ran', render: 'ran' },
      report: 'report.md',
    });
    expect(JSON.parse(world.file('summary.json'))).toEqual(run.json);
  });

  test('with no baseline, sends the fallback, names it in the report, writes the baseline and exits 0', async () => {
    const world = makeWorld();
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(0);
    expect(world.report()).toContain('every URL dated on or after 2026-12-10, the previous production deployment');
    expect(world.baseline()).toMatchObject({ deployment_id: NEWEST_ID, sha: NEWEST_SHA });
    expect(world.stepOutput()).toBe('state=cold\nscrubbed=true\n');
  });

  test('names the last accepted send and the newest production deployment in the report header', async () => {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson(BASELINE) });
    world.scenario.uv.submit = submitReply('submit-rate-limited');
    await world.run(...DEPLOYED);
    expect(world.report()).toContain(
      `Last accepted send: deployment 8380619660 (2fe37a0), 2026-12-08T14:20:00Z; newest production deployment: ${NEWEST_ID} (506d0df)`,
    );
    expect(world.report()).toContain('State: restored from run 100 (2026-12-08)');
  });

  test('that deployed nothing to production ends green and sends nothing', async () => {
    const world = makeWorld();
    const run = await world.run('release', '--deploy-run', '1', '--apply');
    expect(run.code).toBe(0);
    expect(run.json).toEqual({ mode: 'release', skipped: 'no-production-deployment' });
    expect(world.skillCalls()).toEqual([]);
  });
});

describe('the sitemap read', () => {
  test('carries a ?v= query, so the edge answers from the new release', async () => {
    const world = makeWorld();
    await world.run(...DEPLOYED);
    expect(world.requests.map((r) => r.url)).toContain('https://anc.dev/sitemap.xml?v=1797238800');
  });

  test.each([
    ['a 502', { sitemapStatus: 502 }],
    ['an HTML page', { sitemap: '<html></html>' }],
  ])('that answers %s stops the run before anything is sent', async (_name, broken) => {
    const world = makeWorld();
    Object.assign(world.site, broken);
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({ reason: 'sitemap-unreadable', next_step: { action: 'check-network' } });
    expect(world.skillCalls()).toEqual([]);
    expect(world.baseline()).toBeNull();
  });
});

describe('what is sent', () => {
  test('without --apply, submit.py gets no --apply and nothing is posted', async () => {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson({ ...BASELINE, retired: '2026-12-01' }) });
    world.site.sitemap = sitemap({ ...BASELINE, p1: '2026-12-14' });
    world.site.heads['/retired'] = 404;
    world.scenario.uv.submit = submitReply('submit-dry-run');
    const run = await world.run('release');
    expect(world.argvOf('submit')).not.toContain('--apply');
    expect(world.posts()).toEqual([]);
    expect(run.json).toMatchObject({ indexnow: 'dry-run', removed: { sent: 1 } });
    expect(world.baseline()?.sent_at).toBe('2026-12-08T14:20:00Z');
  });

  test('a dry run with only removed URLs says they would be sent, not that they were', async () => {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson({ ...BASELINE, retired: '2026-12-01' }) });
    world.site.sitemap = sitemap(BASELINE);
    world.site.heads['/retired'] = 404;
    const run = await world.run('release');
    expect(run.json).toMatchObject({ indexnow: 'dry-run', removed: { sent: 1 } });
    expect(world.report()).toContain('IndexNow (dry run, nothing sent)');
    expect(world.report()).toContain('1 removed (1 would be sent: 404)');
    expect(world.report()).not.toContain('submit.json');
    expect(world.posts()).toEqual([]);
  });

  test('a dry run with nothing selected moves no baseline', async () => {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson(BASELINE) });
    world.site.sitemap = sitemap(BASELINE);
    const run = await world.run('release');
    expect(run.json).toMatchObject({ indexnow: 'nothing-to-send' });
    expect(world.baseline()?.sent_at).toBe('2026-12-08T14:20:00Z');
  });

  test('a release with nothing selected skips submit.py and still moves the baseline', async () => {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson(BASELINE) });
    world.site.sitemap = sitemap(BASELINE);
    const run = await world.run(...DEPLOYED);
    expect(run.json).toMatchObject({ indexnow: 'nothing-to-send', steps: { submit: 'skipped' } });
    expect(world.skillCalls().map((c) => c.name)).not.toContain('submit');
    expect(world.argvOf('fleet')).not.toContain('--submit-report');
    expect(world.baseline()?.deployment_id).toBe(NEWEST_ID);
    expect(world.report()).toContain('nothing to send');
  });
});

describe('URLs that left the sitemap', () => {
  function withRemoved() {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson({ ...BASELINE, retired: '2026-12-01', alive: '2026-12-01' }) });
    world.site.sitemap = sitemap({ ...BASELINE, p1: '2026-12-14' });
    world.site.heads = { '/retired': 404, '/alive': 200 };
    return world;
  }

  test('leave the baseline once IndexNow accepts them, and a still-served one stays', async () => {
    const world = withRemoved();
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(0);
    expect(run.json).toMatchObject({ removed: { sent: 1, still_served: 1, unread: 0 } });
    expect(world.baseline()?.urls).not.toHaveProperty(['https://anc.dev/retired']);
    expect(world.baseline()?.urls).toHaveProperty(['https://anc.dev/alive']);
    expect(world.report()).toContain('2 removed (1 sent: 404)');
    expect(world.report()).toContain('https://anc.dev/alive');
  });

  test('stay in the baseline when IndexNow refuses them, and the run exits 1', async () => {
    const world = withRemoved();
    world.site.indexNowStatus = 403;
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(1);
    expect(run.json).toMatchObject({ removed: { sent: 0 } });
    expect(world.baseline()?.urls).toHaveProperty(['https://anc.dev/retired']);
    expect(world.report()).toContain('Removed URLs not sent: IndexNow answered HTTP 403');
  });
});

describe('when the baseline moves', () => {
  async function release(arrange: (world: ReturnType<typeof makeWorld>) => void, argv = DEPLOYED) {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': baselineJson(BASELINE) });
    world.site.sitemap = sitemap({ ...BASELINE, p1: '2026-12-14' });
    arrange(world);
    const run = await world.run(...argv);
    return { run, world, moved: world.baseline()?.deployment_id === NEWEST_ID };
  }

  test('after a send that read sent', async () => {
    const { run, moved, world } = await release(() => {});
    expect(run.code).toBe(0);
    expect(moved).toBe(true);
    expect(world.baseline()?.urls[P1]).toBe('2026-12-14');
  });

  test.each([
    ['the key file fails N1 while N2 reads pass', 'submit-key-file-failed', 1, 'N1 fail'],
    ['IndexNow rate-limits and submit.py exits 0', 'submit-rate-limited', 0, 'N2 warn'],
    ['a selected URL is held', 'submit-held', 0, 'URLs held'],
    ['submit.py exits 2', 'submit-error', 2, 'submit.py exited 2'],
  ])('not when %s, and the run exits 1', async (_name, fixture, exit, why) => {
    const { run, moved, world } = await release((w) => {
      w.scenario.uv.submit = submitReply(fixture, exit);
    });
    expect(run.code).toBe(1);
    expect(moved).toBe(false);
    expect(run.json).toMatchObject({ indexnow: 'not-sent', submitted: { sent: 0 } });
    expect(world.report()).toContain(`IndexNow not sent: ${why === 'URLs held' ? '2 URLs held' : why}`);
  });

  test('not on a dry run', async () => {
    const { moved } = await release(
      (w) => {
        w.scenario.uv.submit = submitReply('submit-dry-run');
      },
      ['release'],
    );
    expect(moved).toBe(false);
  });

  test('not on a weekly run, which previews the same selection', async () => {
    const { run, moved, world } = await release(
      (w) => {
        w.scenario.uv.submit = submitReply('submit-dry-run');
      },
      ['weekly'],
    );
    expect(run.code).toBe(0);
    expect(moved).toBe(false);
    expect(world.argvOf('submit')).not.toContain('--apply');
    expect(world.file('urls.tsv')).toContain(`${P1}\tchanged\t2026-12-14\t2026-12-01`);
    expect(run.json).not.toHaveProperty('release');
  });

  test('keeping the previous day of a page the skill skipped as not-200', async () => {
    const { world } = await release((w) => {
      w.site.sitemap = sitemap({
        ...BASELINE,
        'score/gone': '2026-12-14',
        p1: '2026-12-14',
        p2: '2026-12-14',
        about: '2026-12-14',
        hidden: '2026-12-14',
      });
    });
    expect(world.baseline()?.urls['https://anc.dev/score/gone']).toBe('2026-12-01');
    expect(world.baseline()?.urls[P1]).toBe('2026-12-14');
  });
});

describe('the skill steps', () => {
  test('a release asks the fleet for presence checks and hands it the send’s report', async () => {
    const world = makeWorld();
    await world.run(...DEPLOYED);
    const argv = world.argvOf('fleet');
    expect(argv.join(' ')).toBe(
      `run --config ${world.root}/search-presence.toml --submit-report ${world.outDir}/submit.json --answers presence --max 300 --json`,
    );
    expect(argv).not.toContain('--deployed-at');
  });

  test('a weekly run asks for every check and rereads coverage older than six days', async () => {
    const world = makeWorld();
    world.scenario.uv.submit = submitReply('submit-dry-run');
    await world.run('weekly');
    expect(world.argvOf('fleet').join(' ')).toBe(
      `run --config ${world.root}/search-presence.toml --submit-report ${world.outDir}/submit.json --answers --max 300 --max-age 6 --json`,
    );
  });

  test('worse and render read the snapshot the fleet wrote', async () => {
    const world = makeWorld();
    await world.run(...DEPLOYED);
    const snapshot = `${world.stateDir}/fleet/anc.dev/20261214T090000Z/snapshot.json`;
    expect(world.argvOf('report.worse')).toEqual(['worse', snapshot, '--json']);
    expect(world.argvOf('report.render')).toEqual([
      'render',
      snapshot,
      '--config',
      `${world.root}/search-presence.toml`,
    ]);
    expect(world.report()).toContain('## Search presence: anc.dev');
  });
});

describe('the exit code', () => {
  test('is 1 when something got worse, and the report names each', async () => {
    const world = makeWorld();
    const { readFileSync } = await import('node:fs');
    world.scenario.uv['report.worse'] = {
      exit: 1,
      stdout: readFileSync(`${import.meta.dir}/fixtures/search-presence/skill/worse-found.json`, 'utf8'),
    };
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(1);
    expect(run.json).toMatchObject({ worse: 2 });
    expect(world.report()).toContain('- What anc.dev serves crawlers: U1: pass → fail (since 2026-12-07)');
    expect(world.report()).toContain('- Bing, per URL: B5 https://anc.dev/p1: known → unknown (since 2026-12-07)');
  });

  test('reads submit.py’s exit 1 with a report as a step that ran', async () => {
    const world = makeWorld();
    world.scenario.uv.submit = submitReply('submit-key-file-failed', 1);
    const run = await world.run(...DEPLOYED);
    expect(run.json).toMatchObject({ steps: { submit: 'ran' } });
  });

  test('is 0 with blocking true when render finds a standing row, which is not a worsening', async () => {
    const world = makeWorld();
    world.scenario.uv['report.render'] = { ...world.scenario.uv['report.render'], exit: 1 };
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(0);
    expect(run.json).toMatchObject({ blocking: true, steps: { render: 'ran' } });
  });

  test('is 2 when the fleet exits 2, carrying its error, after writing what report there is', async () => {
    const world = makeWorld();
    const next_step = { action: 'fix-input', command: 'fleet.py validate --config x', docs: '' };
    world.scenario.uv.fleet = {
      exit: 2,
      stdout: JSON.stringify({ error: { reason: 'invalid-config', exit_code: 2, message: 'bad key', next_step } }),
    };
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({
      reason: 'step-failed',
      value: 'fleet',
      cause: { reason: 'invalid-config', message: 'bad key', next_step },
      next_step: { action: 'fix-input', command: 'fleet.py validate --config x' },
    });
    expect(world.report()).toContain('2 sent, 1 unchanged, 2 skipped');
    expect(JSON.parse(world.file('summary.json')).steps).toEqual({
      submit: 'ran',
      fleet: 'failed',
      worse: 'skipped',
      render: 'skipped',
    });
  });

  test('pairs an action it does not know with the rerun, not the script’s command', async () => {
    const world = makeWorld();
    const next_step = { action: 'none', command: 'echo nothing', docs: '' };
    world.scenario.uv.fleet = {
      exit: 2,
      stdout: JSON.stringify({ error: { reason: 'odd', exit_code: 2, message: 'odd', next_step } }),
    };
    const run = await world.run(...DEPLOYED);
    expect(run.json).toMatchObject({
      next_step: { action: 'rerun', command: expect.stringContaining('bun scripts/search-presence/monitor.ts') },
    });
  });

  test.each([
    ['report.worse', 'worse'],
    ['report.render', 'render'],
  ])('is 2 when %s exits 1 with nothing to read, as an uncaught error does', async (script, step) => {
    const world = makeWorld();
    world.scenario.uv[script] = { exit: 1, stderr: 'Traceback (most recent call last):\nKeyError: states' };
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({ reason: 'step-failed', value: step });
  });

  test('is 2 when a weekly preview fails, since nothing else reports it', async () => {
    const world = makeWorld();
    world.scenario.uv.submit = submitReply('submit-error', 2);
    const run = await world.run('weekly');
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({ reason: 'step-failed', value: 'submit' });
  });
});

describe('restored state the run cannot read', () => {
  test('stops the run, names the run that saved it, and saves nothing over the earlier state', async () => {
    const world = makeWorld();
    world.saved({ 'release-baseline.json': '{"version": 2}' });
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(2);
    // A rerun would restore the same file, so the next step names the artifact to remove.
    expect(run.json).toMatchObject({
      reason: 'state-restore-failed',
      value: 100,
      next_step: {
        action: 'fix-input',
        command:
          'gh api repos/brettdavies/agentnative-site/actions/runs/100/artifacts --jq \'.artifacts[] | select(.name == "search-presence-state") | .id\'',
      },
    });
    expect(world.stepOutput()).not.toContain('state=');
    expect(world.skillCalls()).toEqual([]);
  });
});

describe('GitHub reads', () => {
  test('all happen before a script runs, so one that fails never discards a measured report', async () => {
    const world = makeWorld();
    const { fetch } = world.deps;
    const late: string[] = [];
    world.deps.fetch = (url, init) => {
      if (url.startsWith('https://api.github.com/') && world.skillCalls().length > 0) late.push(url);
      return fetch(url, init);
    };
    expect((await world.run(...DEPLOYED)).code).toBe(0);
    expect(late).toEqual([]);
  });

  test('that answer with a body that is not JSON are github-read-failed, naming the path', async () => {
    const world = makeWorld();
    world.github.garbled = /deployments\?/;
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({ reason: 'github-read-failed', value: expect.stringContaining('/deployments?') });
  });
});

describe('a script that never finishes', () => {
  test('is stopped at the run’s time limit, and the run still reports and rewrites what it left', async () => {
    const world = makeWorld();
    const partial = join(world.stateDir, 'fleet', 'partial.json');
    world.scenario.uv.fleet = { hangs: true, files: { [partial]: SECRETS.BRAVE_SEARCH_API_KEY } };
    world.deps.budgetMs = 3000;
    const run = await world.run(...DEPLOYED);
    expect(run.code).toBe(2);
    expect(run.json).toMatchObject({ reason: 'step-failed', value: 'fleet' });
    expect(run.json.message).toContain('time limit');
    expect(world.report()).toContain('# anc.dev search presence');
    expect(world.stepOutput()).toContain('scrubbed=true');
    expect(world.everyFile(world.stateDir)).not.toContain(SECRETS.BRAVE_SEARCH_API_KEY);
  }, 10_000);
});
