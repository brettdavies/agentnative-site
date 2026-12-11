// When a release's IndexNow send counts. The submit fixtures are submit.py's
// own output (tests/fixtures/search-presence/skill/): a key file that fails N1
// holds every URL while N2 still reads pass, and a rate limit exits 0.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Deps } from '../scripts/search-presence/contract';
import { countSubmitted, judgeSend, parseSubmitReport, unsentPages } from '../scripts/search-presence/indexnow';
import { sendRemoved } from '../scripts/search-presence/removed';
import { REPO_ROOT } from './helpers/workflows';

const fixture = (name: string) =>
  readFileSync(join(REPO_ROOT, 'tests/fixtures/search-presence/skill', `${name}.json`), 'utf8');

const PAGES = ['p1', 'p2', 'about', 'score/gone', 'hidden'].map((path) => `https://anc.dev/${path}`);

const judge = (name: string, exit: number, selected = PAGES) =>
  judgeSend({ exit, stdout: fixture(name), stderr: '' }, selected);

describe('whether a send counts', () => {
  test('counts when N1 and N2 pass and nothing is held', () => {
    expect(judge('submit-sent', 0)).toBeNull();
  });

  test('does not count when the key file fails N1, though N2 reads pass', () => {
    const report = parseSubmitReport(fixture('submit-key-file-failed'));
    expect(report?.rows.find((r) => r.id === 'N2')?.status).toBe('pass');
    expect(judge('submit-key-file-failed', 1)).toStartWith('N1 fail:');
  });

  test('does not count when IndexNow rate-limits, though submit.py exits 0', () => {
    expect(judge('submit-rate-limited', 0)).toStartWith('N2 warn:');
  });

  test('does not count while a selected URL is held', () => {
    expect(judge('submit-held', 0)).toBe('2 URLs held (crawler-hints-held)');
  });

  test('does not count on exit 2, and gives the script’s own message', () => {
    expect(judge('submit-error', 2)).toBe(
      'submit.py exited 2: pass --origin (the site, e.g. https://example.com) or --config',
    );
  });

  test('does not count for a report that leaves a selected URL out', () => {
    expect(judge('submit-sent', 0, [...PAGES, 'https://anc.dev/missing'])).toBe(
      'the report leaves out 1 of the selected URLs',
    );
  });

  test('does not count for a dry run’s report, or for no report at all', () => {
    expect(judge('submit-dry-run', 0)).toBe('submit.py reported a dry run');
    expect(judgeSend({ exit: 1, stdout: 'Traceback', stderr: '' }, PAGES)).toBe(
      'submit.py exited 1 with no complete report',
    );
  });
});

describe('what submit.py did with the selection', () => {
  const report = parseSubmitReport(fixture('submit-sent'))!;

  test('counts the pages sent, unchanged, and skipped for another reason', () => {
    expect(countSubmitted(report)).toEqual({ sent: 2, unchanged: 1, skipped: 2 });
  });

  test('names the pages it skipped for a reason other than unchanged', () => {
    expect(unsentPages(report)).toEqual(['https://anc.dev/score/gone', 'https://anc.dev/hidden']);
  });
});

const KEY = 'f'.repeat(32);

function indexNow(statuses: Record<string, number | 'unreachable'>, post: number | 'unreachable' = 200) {
  const requests: { url: string; init: RequestInit }[] = [];
  const deps: Deps = {
    env: {},
    fetch: async (url, init = {}) => {
      requests.push({ url, init });
      if (init.method === 'POST') {
        if (post === 'unreachable') throw new Error('connection reset');
        return new Response('', { status: post });
      }
      const status = statuses[new URL(url).pathname];
      if (status === undefined || status === 'unreachable') throw new Error('connection reset');
      return new Response(null, { status });
    },
    now: () => new Date('2026-12-10T09:00:00Z'),
    root: '/nowhere',
    out: () => {},
  };
  const run = (apply: boolean) =>
    sendRemoved(
      deps,
      Object.keys(statuses).map((path) => `https://anc.dev${path}`),
      { key: KEY, apply },
    );
  return { requests, run, posts: () => requests.filter((r) => r.init.method === 'POST') };
}

describe('URLs that left the sitemap', () => {
  const mixed = {
    '/gone': 404,
    '/retired': 410,
    '/moved': 301,
    '/served': 200,
    '/flaky': 'unreachable',
    '/broken': 503,
  } as const;

  test('those answering 404, 410 or a redirect go to IndexNow in one POST', async () => {
    const world = indexNow(mixed);
    const result = await world.run(true);
    expect(world.posts()).toHaveLength(1);
    const [post] = world.posts();
    expect(post?.url).toBe('https://api.indexnow.org/indexnow');
    expect(JSON.parse(String(post?.init.body))).toEqual({
      host: 'anc.dev',
      key: KEY,
      urlList: ['https://anc.dev/gone', 'https://anc.dev/retired', 'https://anc.dev/moved'],
    });
    expect(result.failure).toBeNull();
    expect(result.stillServed).toEqual(['https://anc.dev/served']);
    expect(result.unread).toEqual(['https://anc.dev/flaky', 'https://anc.dev/broken']);
  });

  test('each status is read with a HEAD past the edge that follows no redirect', async () => {
    const world = indexNow({ '/gone': 404 });
    await world.run(false);
    expect(world.requests[0]?.url).toBe('https://anc.dev/gone?v=1796893200');
    expect(world.requests[0]?.init).toMatchObject({ method: 'HEAD', redirect: 'manual' });
  });

  test('the key travels in the POST body alone, even for one URL', async () => {
    const world = indexNow({ '/gone': 404 });
    await world.run(true);
    expect(world.requests.map((r) => r.url).join(' ')).not.toContain(KEY);
    expect(String(world.posts()[0]?.init.body)).toContain(KEY);
    expect(world.posts()[0]?.init.redirect).toBe('manual');
  });

  test.each([[200], [202]])('HTTP %d from IndexNow is accepted', async (status) => {
    expect((await indexNow({ '/gone': 404 }, status).run(true)).failure).toBeNull();
  });

  test.each([
    [403, 'IndexNow answered HTTP 403'],
    [429, 'IndexNow answered HTTP 429'],
    [500, 'IndexNow answered HTTP 500'],
  ])('HTTP %d from IndexNow is not', async (status, failure) => {
    expect((await indexNow({ '/gone': 404 }, status).run(true)).failure).toBe(failure);
  });

  test('a network failure is not accepted', async () => {
    expect((await indexNow({ '/gone': 404 }, 'unreachable').run(true)).failure).toBe(
      'IndexNow could not be reached: connection reset',
    );
  });

  test('nothing is posted without --apply', async () => {
    const world = indexNow({ '/gone': 404 });
    const result = await world.run(false);
    expect(world.posts()).toEqual([]);
    expect(result.gone).toEqual([{ url: 'https://anc.dev/gone', status: 404 }]);
  });

  test('nothing is posted when no URL is gone', async () => {
    const world = indexNow({ '/served': 200 });
    await world.run(true);
    expect(world.posts()).toEqual([]);
  });
});
