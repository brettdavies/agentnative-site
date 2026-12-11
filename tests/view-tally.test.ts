// The view tally on bun:sqlite: what each call records, what a day reads
// back, and which rows a call deletes. The platform's single-instance
// placement is not modeled.

import { describe, expect, test } from 'bun:test';
import { utcDay, type ViewTally } from '../src/worker/telemetry/view-tally';
import { fakeViewTally } from './helpers/view-tally-state';

const DAY_MS = 86_400_000;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const TODAY = '2026-12-10';
const YESTERDAY = '2026-12-09';
const EMPTY = { views: [], walks: [], answers: [], auditNotices: 0 };

describe('ViewTally: counting', () => {
  test('three browser views and one AI crawler view of a scorecard read back as two rows', async () => {
    const tally = fakeViewTally();
    for (let i = 0; i < 3; i++) await tally.addView('ripgrep', 'browser', NOW);
    await tally.addView('ripgrep', 'ai-crawler', NOW);
    expect((await tally.read(TODAY, NOW)).views).toEqual([
      { target: 'ripgrep', clientClass: 'ai-crawler', count: 1 },
      { target: 'ripgrep', clientClass: 'browser', count: 3 },
    ]);
  });

  test('walk requests and cached answers are kept apart from views', async () => {
    const tally = fakeViewTally();
    await tally.addWalk('anc-sitemap-walk', NOW);
    await tally.addWalk('anc-sitemap-walk', NOW);
    await tally.addCachedAnswer('web', 'form', NOW);
    await tally.addCachedAnswer('cli', 'mcp', NOW);
    await tally.addCachedAnswer('cli', 'mcp', NOW);
    expect(await tally.read(TODAY, NOW)).toEqual({
      views: [],
      walks: [{ walk: 'anc-sitemap-walk', count: 2 }],
      answers: [
        { lane: 'cli', surface: 'mcp', count: 2 },
        { lane: 'web', surface: 'form', count: 1 },
      ],
      auditNotices: 0,
    });
  });

  test('a day with no rows reads as empty', async () => {
    expect(await fakeViewTally().read(TODAY, NOW)).toEqual(EMPTY);
  });

  test('30 audit-notice claims on one day return 1 to 30, each once', async () => {
    const tally = fakeViewTally();
    const counts = await Promise.all(Array.from({ length: 30 }, () => tally.claimAuditNotice(NOW)));
    expect(counts.sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect((await tally.read(TODAY, NOW)).auditNotices).toBe(30);
  });
});

describe('ViewTally: two days of rows', () => {
  const CALLS: ReadonlyArray<readonly [string, (tally: ViewTally) => Promise<unknown>]> = [
    ['a view', (t) => t.addView('fd', 'browser', NOW)],
    ['a walk request', (t) => t.addWalk('search-presence', NOW)],
    ['a cached answer', (t) => t.addCachedAnswer('cli', 'form', NOW)],
    ['an audit-notice claim', (t) => t.claimAuditNotice(NOW)],
    ['a read', (t) => t.read(YESTERDAY, NOW)],
  ];

  test.each(CALLS)('%s deletes rows older than yesterday and keeps yesterday', async (_name, call) => {
    const tally = fakeViewTally();
    const twoDaysAgo = NOW - 2 * DAY_MS;
    await tally.addView('ripgrep', 'browser', twoDaysAgo);
    await tally.addView('bat', 'browser', NOW - DAY_MS);
    await call(tally);
    // Reading at each row's own time deletes nothing older than that row, so
    // an empty answer means the call above removed it.
    expect(await tally.read(utcDay(twoDaysAgo), twoDaysAgo)).toEqual(EMPTY);
    expect((await tally.read(YESTERDAY, NOW - DAY_MS)).views).toEqual([
      { target: 'bat', clientClass: 'browser', count: 1 },
    ]);
  });
});
