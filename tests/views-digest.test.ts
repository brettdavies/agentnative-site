// The daily views digest: what the email says about the previous UTC day,
// which environment sends it, and what happens when the tally cannot be read.

import { describe, expect, test } from 'bun:test';
import { ALERT_SENDER_EMAIL, OPERATOR_CONTACT_EMAIL } from '../src/shared/operator-contact';
import { runViewsDigest, type ViewsDigestEnv } from '../src/worker/telemetry/views-digest';
import { withLogCapture } from './helpers/log-capture';
import type { SentMessage } from './helpers/notify-fakes';
import { fakeTallyNamespace, unreachableTallyNamespace } from './helpers/view-tally-state';

const NOW = Date.parse('2026-12-10T06:00:00Z');
const YESTERDAY_NOON = Date.parse('2026-12-09T12:00:00Z');
const DAY = '2026-12-09';

function setup(environment = 'production') {
  const sent: SentMessage[] = [];
  const namespace = fakeTallyNamespace();
  const env: ViewsDigestEnv = {
    TELEMETRY_ENVIRONMENT: environment,
    VIEW_TALLY: namespace,
    EMAIL: {
      async send(message: SentMessage) {
        sent.push(message);
      },
    },
  };
  return { env, sent, tally: namespace.tally };
}

async function digest(env: ViewsDigestEnv) {
  const { records } = await withLogCapture(() => runViewsDigest(env, NOW));
  return records.map((r) => r.record).filter((r) => r.scope === 'notify.views-digest');
}

const lines = (message: SentMessage | undefined) => message?.text.split('\n') ?? [];

describe('views digest: what the email says', () => {
  test('one day of views, cached answers, audit emails and walks', async () => {
    const { env, sent, tally } = setup();
    for (let i = 0; i < 3; i++) await tally.addView('ripgrep', 'browser', YESTERDAY_NOON);
    await tally.addView('ripgrep', 'ai-crawler', YESTERDAY_NOON);
    await tally.addView('anc.dev', 'cli-client', YESTERDAY_NOON);
    await tally.addCachedAnswer('web', 'form', YESTERDAY_NOON);
    await tally.addCachedAnswer('web', 'form', YESTERDAY_NOON);
    await tally.addCachedAnswer('cli', 'mcp', YESTERDAY_NOON);
    await tally.claimAuditNotice(YESTERDAY_NOON);
    await tally.addWalk('search-presence', YESTERDAY_NOON);
    // The current day belongs to tomorrow's digest.
    await tally.addView('bat', 'browser', NOW);

    const records = await digest(env);

    expect(sent).toEqual([
      {
        from: ALERT_SENDER_EMAIL,
        to: OPERATOR_CONTACT_EMAIL,
        subject: 'anc.dev scorecard views 2026-12-09: 5 across 2 scorecards',
        text: [
          'Scorecard views on 2026-12-09 (UTC): 5 across 2 scorecards',
          '',
          'ripgrep: 4 (browser 3, ai-fetcher 0, ai-crawler 1, search-crawler 0, cli-client 0, unknown 0)',
          'anc.dev: 1 (browser 0, ai-fetcher 0, ai-crawler 0, search-crawler 0, cli-client 1, unknown 0)',
          '',
          'Audit emails: 1 sent, 0 audits not emailed',
          'Answered without a new audit: 3 (website form 2, website MCP 0, CLI form 0, CLI MCP 1)',
          '',
          'Site walks, not counted as views:',
          'anc-sitemap-walk: 0',
          'search-presence: 1',
          '',
          'environment: production',
        ].join('\n'),
      },
    ]);
    expect(records).toEqual([
      {
        scope: 'notify.views-digest',
        environment: 'production',
        day: DAY,
        scorecards: 2,
        views: 5,
        cached_answers: 3,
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
    expect(sent[0]?.subject).toBe('anc.dev scorecard views 2026-12-09: 465 across 30 scorecards');
    const listed = lines(sent[0]).filter((line) => line.startsWith('tool-'));
    expect(listed.map((line) => line.split(':')[0])).toEqual(Array.from({ length: 30 }, (_, i) => `tool-${30 - i}`));
    for (const line of listed) {
      expect(line).toMatch(
        /^tool-\d+: \d+ \(browser \d+, ai-fetcher 0, ai-crawler 0, search-crawler 0, cli-client 0, unknown 0\)$/,
      );
    }
  });

  test('walk requests are listed apart and reach neither the total nor the scorecard lines', async () => {
    const { env, sent, tally } = setup();
    for (let i = 0; i < 3; i++) await tally.addWalk('anc-sitemap-walk', YESTERDAY_NOON);
    await digest(env);
    expect(sent[0]?.subject).toBe('anc.dev scorecard views 2026-12-09: 0 across 0 scorecards');
    expect(sent[0]?.text).toContain('\nSite walks, not counted as views:\nanc-sitemap-walk: 3\nsearch-presence: 0\n');
  });

  test('a day with no views still sends a digest saying 0', async () => {
    const { env, sent } = setup();
    await digest(env);
    expect(sent.map((m) => m.subject)).toEqual(['anc.dev scorecard views 2026-12-09: 0 across 0 scorecards']);
    expect(sent[0]?.text).toContain(
      '\nAnswered without a new audit: 0 (website form 0, website MCP 0, CLI form 0, CLI MCP 0)\n',
    );
    expect(sent[0]?.text).toContain('\nNo audit emails\n');
  });

  test('a day past the cap says how many audits went unemailed', async () => {
    const { env, sent, tally } = setup();
    for (let i = 0; i < 102; i++) await tally.claimAuditNotice(YESTERDAY_NOON);
    await digest(env);
    expect(sent[0]?.text).toContain('\nAudit emails: 100 sent, 2 audits not emailed\n');
  });

  test('a target stays on its own line', async () => {
    const { env, sent, tally } = setup();
    await tally.addView('one two\nthree', 'browser', YESTERDAY_NOON);
    await digest(env);
    expect(lines(sent[0]).filter((line) => line.startsWith('onetwothree: 1 ('))).toHaveLength(1);
  });
});

describe('views digest: which runs send', () => {
  test('staging records the totals and sends nothing', async () => {
    const { env, sent, tally } = setup('staging');
    await tally.addView('ripgrep', 'browser', YESTERDAY_NOON);
    const records = await digest(env);
    expect(sent).toEqual([]);
    expect(records).toEqual([
      expect.objectContaining({ environment: 'staging', scorecards: 1, views: 1, outcome: 'skipped_environment' }),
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
