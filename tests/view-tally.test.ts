// The view tally on bun:sqlite: what each call records, what a day reads
// back, and which rows a call deletes. The platform's single-instance
// placement is not modeled.

import { describe, expect, test } from 'bun:test';
import { type ClaimedAudit, utcDay, type ViewTally } from '../src/worker/telemetry/view-tally';
import { fakeViewTally, startedAudit } from './helpers/view-tally-state';

const DAY_MS = 86_400_000;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const TODAY = '2026-12-10';
const YESTERDAY = '2026-12-09';
const EMPTY = { views: [], walks: [], answers: [], audits: [], auditNotices: 0 };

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
    await tally.addCachedAnswer('web', 'webapp', NOW);
    await tally.addCachedAnswer('web', 'api', NOW);
    await tally.addCachedAnswer('cli', 'mcp', NOW);
    await tally.addCachedAnswer('cli', 'mcp', NOW);
    expect(await tally.read(TODAY, NOW)).toEqual({
      views: [],
      walks: [{ walk: 'anc-sitemap-walk', count: 2 }],
      answers: [
        { lane: 'cli', surface: 'mcp', count: 2 },
        { lane: 'web', surface: 'api', count: 1 },
        { lane: 'web', surface: 'webapp', count: 1 },
      ],
      audits: [],
      auditNotices: 0,
    });
  });

  test('a day with no rows reads as empty', async () => {
    expect(await fakeViewTally().read(TODAY, NOW)).toEqual(EMPTY);
  });

  test('30 audit-notice claims on one day return 1 to 30, each once', async () => {
    const tally = fakeViewTally();
    const counts = await Promise.all(Array.from({ length: 30 }, () => tally.claimAuditNotice(NOW, startedAudit())));
    expect(counts.sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect((await tally.read(TODAY, NOW)).auditNotices).toBe(30);
  });
});

describe('ViewTally: started audits', () => {
  const GREX = startedAudit({ lane: 'cli', target: 'grex' });

  test('a claim stores one audit row beside the notice row', async () => {
    const tally = fakeViewTally();
    expect(await tally.claimAuditNotice(NOW, GREX)).toBe(1);
    expect(await tally.read(TODAY, NOW)).toEqual({
      ...EMPTY,
      audits: [{ lane: 'cli', surface: 'webapp', target: 'grex', result: 'fresh', count: 1 }],
      auditNotices: 1,
    });
  });

  test('two runs of one target, surface and result add to one row', async () => {
    const tally = fakeViewTally();
    await tally.claimAuditNotice(NOW, GREX);
    await tally.claimAuditNotice(NOW, GREX);
    await tally.claimAuditNotice(NOW, { ...GREX, surface: 'mcp' });
    expect((await tally.read(TODAY, NOW)).audits).toEqual([
      { lane: 'cli', surface: 'mcp', target: 'grex', result: 'fresh', count: 1 },
      { lane: 'cli', surface: 'webapp', target: 'grex', result: 'fresh', count: 2 },
    ]);
  });

  test('runs past the cap still store their audit, and the claim returns the day count', async () => {
    const tally = fakeViewTally();
    let last = 0;
    for (let i = 0; i < 150; i++) last = await tally.claimAuditNotice(NOW, GREX);
    expect(last).toBe(150);
    expect((await tally.read(TODAY, NOW)).audits).toEqual([expect.objectContaining({ target: 'grex', count: 150 })]);
  });

  test.each([['error:unreachable'], ['bounce:chain_no_resolve'], ['unsaved'], ['incomplete'], ['cached']] as const)(
    'the result %s is read back as claimed',
    async (result) => {
      const tally = fakeViewTally();
      await tally.claimAuditNotice(NOW, { ...GREX, result });
      expect((await tally.read(TODAY, NOW)).audits).toEqual([expect.objectContaining({ result })]);
    },
  );

  test('a row whose labels are not in the closed sets is not read back', async () => {
    const tally = fakeViewTally();
    const claim = (audit: Record<string, string>) => tally.claimAuditNotice(NOW, audit as unknown as ClaimedAudit);
    await claim({ ...GREX, surface: 'form' });
    await claim({ ...GREX, lane: 'both' });
    await claim({ ...GREX, result: 'error:made_up_code' });
    await claim({ ...GREX, result: 'error:unreachable:extra' });
    await claim({ ...GREX, result: 'exploded' });
    await tally.addCachedAnswer('web', 'form' as never, NOW);
    expect(await tally.read(TODAY, NOW)).toEqual({ ...EMPTY, auditNotices: 5 });
  });

  test('a stored row holds the day, the kind, the target and the closed labels, and nothing else', async () => {
    const tally = fakeViewTally();
    await tally.claimAuditNotice(NOW, GREX);
    expect(tally.rows()).toEqual([
      { day: TODAY, kind: 'audit', subject: 'grex', detail: 'cli|webapp|fresh', n: 1 },
      { day: TODAY, kind: 'notice', subject: '', detail: '', n: 1 },
    ]);
  });

  test('an audit row from two days back is deleted by the next claim and read', async () => {
    const tally = fakeViewTally();
    const twoDaysAgo = NOW - 2 * DAY_MS;
    await tally.claimAuditNotice(twoDaysAgo, GREX);
    await tally.claimAuditNotice(NOW - DAY_MS, { ...GREX, target: 'bat' });
    await tally.claimAuditNotice(NOW, GREX);
    expect(tally.rows().map((row) => `${row.day} ${row.kind} ${row.subject}`)).toEqual([
      `${YESTERDAY} audit bat`,
      `${YESTERDAY} notice `,
      `${TODAY} audit grex`,
      `${TODAY} notice `,
    ]);
  });
});

describe('ViewTally: two days of rows', () => {
  const CALLS: ReadonlyArray<readonly [string, (tally: ViewTally) => Promise<unknown>]> = [
    ['a view', (t) => t.addView('fd', 'browser', NOW)],
    ['a walk request', (t) => t.addWalk('search-presence', NOW)],
    ['a cached answer', (t) => t.addCachedAnswer('cli', 'api', NOW)],
    ['an audit-notice claim', (t) => t.claimAuditNotice(NOW, startedAudit())],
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
