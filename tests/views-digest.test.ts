// The daily views digest: what the email says about the previous UTC day,
// which environment sends it, and what happens when a count cannot be read.

import { describe, expect, spyOn, test } from 'bun:test';
import { ALERT_SENDER_EMAIL, OPERATOR_CONTACT_EMAIL } from '../src/shared/operator-contact';
import { _resetRegistryIndexCache } from '../src/worker/score/registry-lookup';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';
import { runViewsDigest, type ViewsDigestEnv } from '../src/worker/telemetry/views-digest';
import { withLogCapture } from './helpers/log-capture';
import type { SentMessage } from './helpers/notify-fakes';
import {
  fakeSourceBindings,
  fakeTallyNamespace,
  resourcesUnreachableNamespace,
  startedAudit,
  unreachableTallyNamespace,
} from './helpers/view-tally-state';

const NOW = Date.parse('2026-12-10T06:00:00Z');
const YESTERDAY_NOON = Date.parse('2026-12-09T12:00:00Z');
const DAY = '2026-12-09';
const GREX_KEY = `scores/grex/${SPEC_VERSION}.json`;
const record = (install?: { pm: string; package: string }) => ({
  spec_version: SPEC_VERSION,
  anc_version: '0.5.0',
  tool_version: '1.0.0',
  ...(install ? { install } : {}),
  scorecard: {},
});
const GREX_RECORD = record({ pm: 'cargo-binstall', package: 'grex' });

function setup(environment = 'production', source: Parameters<typeof fakeSourceBindings>[0] = {}) {
  _resetRegistryIndexCache();
  const sent: SentMessage[] = [];
  const namespace = fakeTallyNamespace();
  const { reads, ...bindings } = fakeSourceBindings({ records: { [GREX_KEY]: GREX_RECORD }, ...source });
  const env: ViewsDigestEnv = {
    ...bindings,
    TELEMETRY_ENVIRONMENT: environment,
    VIEW_TALLY: namespace,
    EMAIL: {
      async send(message: SentMessage) {
        sent.push(message);
      },
    },
  };
  return { env, sent, reads, tally: namespace.tally, resources: namespace.resources };
}

async function digest(env: ViewsDigestEnv) {
  const { records } = await withLogCapture(() => runViewsDigest(env, NOW));
  return records.map((r) => r.record).filter((r) => r.scope === 'notify.views-digest');
}

const lines = (message: SentMessage | undefined) => message?.text.split('\n') ?? [];

const claim = (tally: ReturnType<typeof setup>['tally'], overrides: Parameters<typeof startedAudit>[0] = {}) =>
  tally.claimAuditNotice(YESTERDAY_NOON, startedAudit(overrides));

async function aDayOfEverything(setupResult: ReturnType<typeof setup>) {
  const { tally, resources } = setupResult;
  await claim(tally);
  await claim(tally);
  await claim(tally, { target: 'docs.example.org', surface: 'mcp', result: 'error:unreachable' });
  await claim(tally, { lane: 'cli', target: 'grex' });
  await claim(tally, { lane: 'cli', target: 'owner/tool@main', surface: 'mcp' });
  await tally.addCachedAnswer('web', 'webapp', YESTERDAY_NOON);
  await tally.addCachedAnswer('web', 'webapp', YESTERDAY_NOON);
  await tally.addCachedAnswer('web', 'api', YESTERDAY_NOON);
  await tally.addCachedAnswer('cli', 'mcp', YESTERDAY_NOON);
  for (let i = 0; i < 3; i++) await tally.addView('ripgrep', 'browser', YESTERDAY_NOON);
  await tally.addView('ripgrep', 'ai-crawler', YESTERDAY_NOON);
  await tally.addView('anc.dev', 'cli-client', YESTERDAY_NOON);
  await tally.addWalk('search-presence', YESTERDAY_NOON);
  // The current day belongs to tomorrow's digest.
  await tally.addView('bat', 'browser', NOW);
  await tally.claimAuditNotice(NOW, startedAudit({ target: 'today.example' }));
  await resources.addResource('twin', 'ai-fetcher', 'ChatGPT-User', YESTERDAY_NOON);
  await resources.addResource('twin', 'ai-fetcher', 'ChatGPT-User', YESTERDAY_NOON);
  await resources.addResource('twin', 'ai-fetcher', 'Claude-User', YESTERDAY_NOON);
  await resources.addResource('llms-txt', 'ai-crawler', null, YESTERDAY_NOON);
}

describe('views digest: what the email says', () => {
  test('one day of audits, answers, views, agent resources and walks, summary first', async () => {
    const harness = setup();
    await aDayOfEverything(harness);
    const { env, sent, reads } = harness;

    const records = await digest(env);

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ from: ALERT_SENDER_EMAIL, to: OPERATOR_CONTACT_EMAIL });
    expect(sent[0]?.subject).toBe('anc.dev daily 2026-12-09: 5 audits, 4 answers, 5 views, 4 agent requests');
    expect(sent[0]?.text).toBe(
      [
        'anc.dev on 2026-12-09 (UTC)',
        'Audits: 5 (website 3: webapp 2, API 0, MCP 1; CLI 2: webapp 1, API 0, MCP 1); 4 saved, 1 failed',
        'Answered from an existing scorecard: 4 (website: webapp 2, API 1, MCP 0; CLI: webapp 0, API 0, MCP 1)',
        'Scorecard views: 5 across 2 scorecards (browser 3, ai-fetcher 0, ai-crawler 1, search-crawler 0, cli-client 1, unknown 0)',
        'Agent-resource requests: 4 (twin 3, llms-txt 1)',
        'Audit emails: 5 sent, 0 audits not emailed',
        '',
        'Website audits',
        'example.com: 2 (webapp, fresh) https://anc.dev/score/example.com site https://example.com',
        '"docs.example.org": 1 (MCP, error: unreachable) site https://docs.example.org',
        '',
        'CLI audits',
        'grex: 1 (webapp, fresh) https://anc.dev/score/grex source https://crates.io/crates/grex',
        'owner/tool@main: 1 (MCP, fresh) https://anc.dev/score/owner/tool@main source https://github.com/owner/tool',
        '',
        'Answered from an existing scorecard',
        'website: webapp 2, API 1, MCP 0',
        'CLI: webapp 0, API 0, MCP 1',
        '',
        'Website scorecard views',
        'anc.dev: 1 (browser 0, ai-fetcher 0, ai-crawler 0, search-crawler 0, cli-client 1, unknown 0) https://anc.dev/score/anc.dev',
        '',
        'CLI scorecard views',
        'ripgrep: 4 (browser 3, ai-fetcher 0, ai-crawler 1, search-crawler 0, cli-client 0, unknown 0) https://anc.dev/score/ripgrep',
        '',
        'Agent-resource requests',
        'twin: 3 (browser 0, ai-fetcher 3, ai-crawler 0, search-crawler 0, cli-client 0, unknown 0)',
        'llms-txt: 1 (browser 0, ai-fetcher 0, ai-crawler 1, search-crawler 0, cli-client 0, unknown 0)',
        '',
        'Site walks, not counted as views:',
        'anc-sitemap-walk: 0',
        'search-presence: 1',
        '',
        'environment: production',
      ].join('\n'),
    );
    expect(reads).toEqual([GREX_KEY]);
    expect(records).toEqual([
      {
        scope: 'notify.views-digest',
        environment: 'production',
        day: DAY,
        scorecards: 2,
        views: 5,
        cached_answers: 4,
        audits: 5,
        agent_requests: 4,
        resources: 'ok',
        walk_requests: { 'anc-sitemap-walk': 0, 'search-presence': 1 },
        outcome: 'sent',
      },
    ]);
  });

  test('every scorecard viewed is listed, ordered by its total', async () => {
    const { env, sent, tally } = setup();
    for (let i = 1; i <= 30; i++) {
      for (let n = 0; n < i; n++) await tally.addView(`tool-${i}`, 'browser', YESTERDAY_NOON);
    }
    await digest(env);
    expect(sent[0]?.subject).toBe('anc.dev daily 2026-12-09: 0 audits, 0 answers, 465 views, 0 agent requests');
    const listed = lines(sent[0]).filter((line) => line.startsWith('tool-'));
    expect(listed.map((line) => line.split(':')[0])).toEqual(Array.from({ length: 30 }, (_, i) => `tool-${30 - i}`));
    for (const line of listed) {
      expect(line).toMatch(
        /^tool-\d+: \d+ \(browser \d+, ai-fetcher 0, ai-crawler 0, search-crawler 0, cli-client 0, unknown 0\) https:\/\/anc\.dev\/score\/tool-\d+$/,
      );
    }
  });

  test('a view target the classifier rejects is still listed, under CLI views', async () => {
    const { env, sent, tally } = setup();
    const long = 'x'.repeat(200);
    await tally.addView(long, 'browser', YESTERDAY_NOON);
    await digest(env);
    const text = sent[0]?.text ?? '';
    expect(text).toContain(
      `\nCLI scorecard views\n${long}: 1 (browser 1, ai-fetcher 0, ai-crawler 0, search-crawler 0, cli-client 0, unknown 0) https://anc.dev/score/${long}\n`,
    );
    expect(text).toContain('\nWebsite scorecard views\nnone\n');
  });

  test('walk requests are listed apart and reach neither the view total nor the scorecard lines', async () => {
    const { env, sent, tally } = setup();
    for (let i = 0; i < 3; i++) await tally.addWalk('anc-sitemap-walk', YESTERDAY_NOON);
    await digest(env);
    expect(sent[0]?.subject).toBe('anc.dev daily 2026-12-09: 0 audits, 0 answers, 0 views, 0 agent requests');
    expect(sent[0]?.text).toContain('\nSite walks, not counted as views:\nanc-sitemap-walk: 3\nsearch-presence: 0\n');
  });

  test('a day with nothing still sends a digest whose summary says 0 for each line', async () => {
    const { env, sent } = setup();
    await digest(env);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toBe(
      [
        'anc.dev on 2026-12-09 (UTC)',
        'Audits: 0',
        'Answered from an existing scorecard: 0',
        'Scorecard views: 0 across 0 scorecards (browser 0, ai-fetcher 0, ai-crawler 0, search-crawler 0, cli-client 0, unknown 0)',
        'Agent-resource requests: 0',
        'Audit emails: 0 sent, 0 audits not emailed',
        '',
        'Website audits',
        'none',
        '',
        'CLI audits',
        'none',
        '',
        'Answered from an existing scorecard',
        'website: webapp 0, API 0, MCP 0',
        'CLI: webapp 0, API 0, MCP 0',
        '',
        'Website scorecard views',
        'none',
        '',
        'CLI scorecard views',
        'none',
        '',
        'Agent-resource requests',
        'none',
        '',
        'Site walks, not counted as views:',
        'anc-sitemap-walk: 0',
        'search-presence: 0',
        '',
        'environment: production',
      ].join('\n'),
    );
  });

  test('150 claimed audits are all listed and the summary says 100 sent and 50 not emailed', async () => {
    const { env, sent, tally } = setup();
    for (let i = 0; i < 150; i++) await claim(tally, { target: `site-${i}.example` });
    await digest(env);
    expect(lines(sent[0]).filter((line) => line.startsWith('site-'))).toHaveLength(150);
    expect(sent[0]?.text).toContain('\nAudit emails: 100 sent, 50 audits not emailed\n');
    expect(sent[0]?.subject).toBe('anc.dev daily 2026-12-09: 150 audits, 0 answers, 0 views, 0 agent requests');
  });

  test('a target stays on its own line', async () => {
    const { env, sent, tally } = setup();
    await tally.addView('one\u2028two\nthree', 'browser', YESTERDAY_NOON);
    await digest(env);
    expect(lines(sent[0]).filter((line) => line.startsWith('onetwothree: 1 ('))).toHaveLength(1);
  });

  test('an answer row under the retired form label is left out of the count', async () => {
    const { env, sent, tally } = setup();
    await tally.addCachedAnswer('web', 'form' as never, YESTERDAY_NOON);
    await digest(env);
    expect(sent[0]?.subject).toContain(': 0 audits, 0 answers,');
  });

  test('cached, unsaved and incomplete audits are counted by result, and only a saved one is linked', async () => {
    const { env, sent, tally, reads } = setup();
    await claim(tally, { lane: 'cli', target: 'grex', result: 'cached' });
    await claim(tally, { target: 'unsaved.example', result: 'unsaved' });
    await claim(tally, { target: 'incomplete.example', result: 'incomplete' });
    await claim(tally, { target: 'bounced.example', result: 'bounce:chain_no_resolve' });
    await digest(env);
    expect(lines(sent[0])).toContain(
      'Audits: 4 (website 3: webapp 3, API 0, MCP 0; CLI 1: webapp 1, API 0, MCP 0); 1 saved, 1 unsaved, 1 incomplete, 1 failed',
    );
    expect(lines(sent[0])).toEqual(
      expect.arrayContaining([
        'grex: 1 (webapp, cached) https://anc.dev/score/grex source https://crates.io/crates/grex',
        '"unsaved.example": 1 (webapp, unsaved) site https://unsaved.example',
        '"incomplete.example": 1 (webapp, incomplete) site https://incomplete.example',
        '"bounced.example": 1 (webapp, bounce: chain_no_resolve) site https://bounced.example',
      ]),
    );
    expect(reads).toEqual([GREX_KEY]);
  });

  test('one saved CLI target audited on two surfaces reads its record once', async () => {
    const { env, sent, tally, reads } = setup();
    await claim(tally, { lane: 'cli', target: 'grex' });
    await claim(tally, { lane: 'cli', target: 'grex', surface: 'mcp' });
    await digest(env);
    const listed = lines(sent[0]).filter((line) => line.startsWith('grex: 1'));
    expect(listed).toEqual([
      'grex: 1 (webapp, fresh) https://anc.dev/score/grex source https://crates.io/crates/grex',
      'grex: 1 (MCP, fresh) https://anc.dev/score/grex source https://crates.io/crates/grex',
    ]);
    expect(reads).toEqual([GREX_KEY]);
  });
});

describe('views digest: the links', () => {
  test('a curated tool links its registry repository, ahead of a stored record', async () => {
    const registry = {
      by_slug: {
        ripgrep: {
          name: 'ripgrep',
          binary: 'rg',
          install: 'brew install ripgrep',
          repo: 'BurntSushi/ripgrep',
          anc_version: '0.3.0',
          scorecard_url: '/score/ripgrep',
        },
      },
      by_owner_repo: {},
    };
    const records = { [`scores/ripgrep/${SPEC_VERSION}.json`]: record({ pm: 'cargo-binstall', package: 'ripgrep' }) };
    const { env, sent, tally, reads } = setup('production', { registry, records });
    await claim(tally, { lane: 'cli', target: 'ripgrep' });
    await digest(env);
    expect(sent[0]?.text).toContain(
      '\nripgrep: 1 (webapp, fresh) https://anc.dev/score/ripgrep source https://github.com/BurntSushi/ripgrep\n',
    );
    expect(reads).toEqual([]);
  });

  test('a CLI audit whose record is missing, unreadable or has no install prints the rest of its line', async () => {
    for (const source of [
      { records: {} },
      { failReads: true },
      { records: { [GREX_KEY]: record() } },
      { registryFails: true },
    ]) {
      const { env, sent, tally } = setup('production', source);
      await claim(tally, { lane: 'cli', target: 'grex' });
      await digest(env);
      expect(lines(sent[0])).toContain('grex: 1 (webapp, fresh) https://anc.dev/score/grex');
    }
  });

  test('a failed CLI audit has no scorecard link and reads no record', async () => {
    const { env, sent, tally, reads } = setup();
    await claim(tally, { lane: 'cli', target: 'grex', result: 'bounce:chain_no_resolve' });
    await digest(env);
    expect(lines(sent[0])).toContain('"grex": 1 (webapp, bounce: chain_no_resolve)');
    expect(reads).toEqual([]);
  });

  test('an audit target that is not a target on its lane gets no link', async () => {
    const { env, sent, tally } = setup();
    await claim(tally, { target: 'not a site at all', result: 'error:invalid_target' });
    await claim(tally, { lane: 'cli', target: 'owner/repo@', result: 'error:invalid_target' });
    await digest(env);
    expect(lines(sent[0])).toContain('"not a site at all": 1 (webapp, error: invalid_target)');
    expect(lines(sent[0])).toContain('"owner/repo@": 1 (webapp, error: invalid_target)');
  });

  test('an unsaved audit target prints as one quoted string, whatever it holds', async () => {
    const { env, sent, tally } = setup();
    const countLike = 'tool-a https://example.org/x: 999 (MCP, fresh)';
    const quoting = 'say "hi": 5 (API, fresh)';
    await claim(tally, { lane: 'cli', target: countLike, result: 'bounce:chain_no_resolve' });
    await claim(tally, { lane: 'cli', target: quoting, result: 'error:unreachable', surface: 'api' });
    await digest(env);
    expect(lines(sent[0])).toContain(`${JSON.stringify(countLike)}: 1 (webapp, bounce: chain_no_resolve)`);
    expect(lines(sent[0])).toContain('"say \\"hi\\": 5 (API, fresh)": 1 (API, error: unreachable)');
    expect(lines(sent[0]).filter((line) => line.startsWith('tool-a') || line.startsWith('say '))).toEqual([]);
  });

  test('a saved audit target the result route would not read back gets no scorecard link', async () => {
    const { env, sent, tally } = setup();
    await claim(tally, { lane: 'cli', target: 'scoring' });
    await digest(env);
    expect(lines(sent[0])).toContain('scoring: 1 (webapp, fresh)');
  });
});

describe('views digest: the agent-resource counts', () => {
  test('an agent-resource instance that cannot be read still sends, and the record says so', async () => {
    const { env, sent, tally } = setup();
    const namespace = resourcesUnreachableNamespace(tally);
    env.VIEW_TALLY = namespace;
    await tally.addView('ripgrep', 'browser', YESTERDAY_NOON);
    const records = await digest(env);
    expect(sent[0]?.subject).toBe('anc.dev daily 2026-12-09: 0 audits, 0 answers, 1 views, agent requests unavailable');
    expect(lines(sent[0])).toContain('Agent-resource requests: unavailable');
    expect(sent[0]?.text).toContain('\nAgent-resource requests\nThe agent-resource counts could not be read.\n');
    expect(records).toEqual([expect.objectContaining({ resources: 'unavailable', outcome: 'sent' })]);
    expect(records[0]).not.toHaveProperty('agent_requests');
  });

  test('the agent-resource read keeps its signature: the day, the day and the clock', async () => {
    const { env, resources } = setup();
    const read = spyOn(resources, 'readResources');
    await digest(env);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(DAY, DAY, NOW);
  });
});

describe('views digest: which runs send', () => {
  test('staging records the totals and sends nothing', async () => {
    const { env, sent, tally } = setup('staging');
    await tally.addView('ripgrep', 'browser', YESTERDAY_NOON);
    await claim(tally);
    const records = await digest(env);
    expect(sent).toEqual([]);
    expect(records).toEqual([
      expect.objectContaining({
        environment: 'staging',
        scorecards: 1,
        views: 1,
        audits: 1,
        resources: 'ok',
        outcome: 'skipped_environment',
      }),
    ]);
  });

  test('a tally that cannot be read sends a short failure email on production', async () => {
    const { env, sent } = setup();
    env.VIEW_TALLY = unreachableTallyNamespace();
    const records = await digest(env);
    expect(sent.map((m) => m.subject)).toEqual(['anc.dev scorecard views 2026-12-09: the tally could not be read']);
    expect(records).toEqual([
      {
        scope: 'notify.views-digest',
        environment: 'production',
        day: DAY,
        outcome: 'tally_unavailable',
        error: 'tally unreachable',
      },
    ]);
  });

  test('a tally that cannot be read sends nothing off production', async () => {
    const { env, sent } = setup('staging');
    env.VIEW_TALLY = unreachableTallyNamespace();
    const records = await digest(env);
    expect(sent).toEqual([]);
    expect(records[0]).toMatchObject({ outcome: 'tally_unavailable' });
  });
});
