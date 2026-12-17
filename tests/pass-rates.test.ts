// The pass-rate snapshot: the rate rule, the one text every surface prints, and
// the script that refreshes the committed file from production's scorecards.
// The script's tests run over fixture scorecards through an injected fetch;
// nothing here reaches the network.

import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  collectPassRates,
  type Deps,
  type FailureReason,
  NEXT_STEP,
  PassRatesError,
  POLL_LIMIT_MS,
  REQUEST_TIMEOUT_MS,
  refuseArguments,
  run,
} from '../scripts/web-audit/pass-rates';
import {
  formatPassRate,
  measuredLine,
  NOT_MEASURED_TEXT,
  PASS_RATE_FLOOR,
  type PassRateSnapshot,
  parsePassRateSnapshot,
  rateOf,
  TOO_FEW_TEXT,
} from '../src/shared/pass-rate';
import { RELAY_DEADLINE_SECONDS } from '../src/worker/audit/inflight';
import { SCORED_STATUSES } from '../src/worker/audit-web/score';
import { REPO_ROOT } from './helpers/workflows';

type Row = { id: string; status: string; unprobed?: true };

function scorecard(rows: Row[], options: { scoredAt?: string; outdated?: boolean } = {}): Response {
  return Response.json({
    kind: 'web',
    freshness: { cached: true, scored_at: options.scoredAt ?? '2026-12-14T10:00:00.000Z', refresh_after: null },
    registry_outdated: options.outdated ?? false,
    scorecard: { results: rows },
  });
}

type Script = Array<Response | (() => Response)>;

/** A fetch that answers each host from its own script, one entry per request, and records every request. */
function site(scripts: Record<string, Script>) {
  const requests: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init });
    const host = decodeURIComponent(url.split('/score/')[1].replace(/\/json$/, ''));
    const next = scripts[host]?.shift();
    if (next === undefined) return new Response('no script', { status: 599 });
    return typeof next === 'function' ? next() : next;
  }) as typeof fetch;
  return { fetcher, requests };
}

function deps(fetcher: typeof fetch): Deps & { waited: number[] } {
  const waited: number[] = [];
  return {
    fetch: fetcher,
    sleep: async (ms) => {
      waited.push(ms);
    },
    now: () => new Date('2026-12-17T08:00:00.000Z'),
    waited,
  };
}

const status = (code: number, headers: Record<string, string> = {}) => new Response(null, { status: code, headers });

describe('the rate rule', () => {
  test('a rate is the whole percent of the sites where the check was scored', () => {
    expect(rateOf(9, 11)).toEqual({ rate: 82 });
    expect(rateOf(10, 10)).toEqual({ rate: 100 });
    expect(rateOf(0, 12)).toEqual({ rate: 0 });
  });

  test('a check scored on fewer sites than the floor reports no rate', () => {
    expect(PASS_RATE_FLOOR).toBe(10);
    expect(rateOf(9, 9)).toEqual({ too_few: true });
    expect(rateOf(0, 0)).toEqual({ too_few: true });
    expect(rateOf(5, 10)).toEqual({ rate: 50 });
  });

  test('one formatter names a rate, a too-few check and a check the snapshot lacks', () => {
    expect(formatPassRate({ rate: 82 })).toBe('82%');
    expect(formatPassRate({ too_few: true })).toBe(TOO_FEW_TEXT);
    expect(formatPassRate(undefined)).toBe(NOT_MEASURED_TEXT);
    expect(TOO_FEW_TEXT).toBe('too few sites to report');
    expect(NOT_MEASURED_TEXT).toBe('not measured yet');
  });

  test('the measured line names the set and the audit days, and holds no count', () => {
    const snapshot: PassRateSnapshot = {
      read_on: '2026-12-17',
      audited_from: '2026-12-14T09:00:00.000Z',
      audited_to: '2026-12-16T22:00:00.000Z',
      skipped: [{ host: 'example.com', reason: 'never-scored' }],
      checks: {},
    };
    expect(measuredLine(snapshot)).toBe(
      'Measured over the curated web leaderboard, audited from 2026-12-14 to 2026-12-16.',
    );
    expect(measuredLine({ ...snapshot, audited_to: '2026-12-14T23:00:00.000Z' })).toBe(
      'Measured over the curated web leaderboard, audited on 2026-12-14.',
    );
    expect(measuredLine(snapshot)).not.toMatch(/\d+ (sites|hosts|scorecards)/);
  });
});

describe('the snapshot file', () => {
  const valid: PassRateSnapshot = {
    read_on: '2026-12-17',
    audited_from: '2026-12-14T09:00:00.000Z',
    audited_to: '2026-12-16T22:00:00.000Z',
    skipped: [],
    checks: { robots: { rate: 91 }, dns: { too_few: true } },
  };

  test('a valid snapshot parses unchanged', () => {
    expect(parsePassRateSnapshot(valid, 'pass-rates.json')).toEqual(valid);
  });

  test.each([
    ['an unknown top-level key', { ...valid, count: 4 }, 'unknown key "count"'],
    ['a rate over 100', { ...valid, checks: { robots: { rate: 101 } } }, 'check "robots"'],
    ['a fractional rate', { ...valid, checks: { robots: { rate: 81.8 } } }, 'check "robots"'],
    ['a rate beside the too-few flag', { ...valid, checks: { robots: { rate: 91, too_few: true } } }, 'check "robots"'],
    ['a bad read day', { ...valid, read_on: 'yesterday' }, 'read_on'],
    [
      'an audit range that runs backward',
      { ...valid, audited_from: valid.audited_to, audited_to: valid.audited_from },
      'audited_from',
    ],
    ['a skipped host with no reason', { ...valid, skipped: [{ host: 'a.example' }] }, 'skipped entry'],
  ])('%s is refused with a message naming the file', (_name, snapshot, fragment) => {
    expect(() => parsePassRateSnapshot(snapshot, 'pass-rates.json')).toThrow(fragment);
    expect(() => parsePassRateSnapshot(snapshot, 'pass-rates.json')).toThrow('pass-rates.json');
  });

  test('the committed snapshot parses and holds whole percentages and the too-few flag only', () => {
    const file = join(REPO_ROOT, 'src/data/web-audit/pass-rates.json');
    const snapshot = parsePassRateSnapshot(JSON.parse(readFileSync(file, 'utf8')), file);
    expect(Object.keys(snapshot.checks).length).toBeGreaterThan(0);
    expect(readFileSync(file, 'utf8')).not.toMatch(/"(count|passes|scored|sites|total)"/);
  });
});

describe('collecting the rates', () => {
  // Twelve sites. `lead` is 9 pass, 2 noncompliant and 1 n_a: scored on 11 sites, passed on 9.
  const LEAD_STATUSES = [...Array(9).fill('pass'), 'noncompliant', 'noncompliant', 'n_a'] as string[];
  const hosts = LEAD_STATUSES.map((_s, i) => `site${i}.example`);

  function twelve(extra: (i: number) => Row[] = () => []): Record<string, Script> {
    return Object.fromEntries(
      hosts.map((host, i) => [host, [scorecard([{ id: 'lead', status: LEAD_STATUSES[i] }, ...extra(i)])]]),
    );
  }

  test('a check with 9 pass, 2 noncompliant and 1 n_a is 9 of 11', async () => {
    const { fetcher } = site(twelve());
    const snapshot = await collectPassRates(hosts, deps(fetcher));
    const scored = LEAD_STATUSES.filter((s) => SCORED_STATUSES.has(s)).length;
    const passed = LEAD_STATUSES.filter((s) => s === 'pass').length;
    expect([passed, scored]).toEqual([9, 11]);
    expect(snapshot.checks.lead).toEqual({ rate: Math.round((100 * passed) / scored) });
    expect(snapshot.checks.lead).toEqual({ rate: 82 });
  });

  test('a check scored on 9 sites reads too few', async () => {
    const { fetcher } = site(
      twelve((i) => (i < 9 ? [{ id: 'rare', status: 'pass' }] : [{ id: 'rare', status: 'n_a' }])),
    );
    const snapshot = await collectPassRates(hosts, deps(fetcher));
    expect(snapshot.checks.rare).toEqual({ too_few: true });
  });

  test('unprobed, skip and error rows sit outside every denominator', async () => {
    const { fetcher } = site(
      twelve((i) => [
        { id: 'mixed', status: i < 10 ? 'pass' : i === 10 ? 'skip' : 'error' },
        { id: 'unseen', status: 'absent', unprobed: true },
      ]),
    );
    const snapshot = await collectPassRates(hosts, deps(fetcher));
    expect(snapshot.checks.mixed).toEqual({ rate: 100 });
    expect(snapshot.checks.unseen).toBeUndefined();
  });

  test('a scorecard whose registry is outdated is in no rate and is listed as skipped', async () => {
    const scripts = twelve();
    scripts['old.example'] = [scorecard([{ id: 'lead', status: 'absent' }], { outdated: true })];
    const { fetcher } = site(scripts);
    const snapshot = await collectPassRates([...hosts, 'old.example'], deps(fetcher));
    expect(snapshot.checks.lead).toEqual({ rate: 82 });
    expect(snapshot.skipped).toEqual([{ host: 'old.example', reason: 'registry-outdated' }]);
  });

  test('a host that answers 404 is skipped, listed and in no denominator', async () => {
    const scripts = twelve();
    scripts['new.example'] = [status(404)];
    const { fetcher } = site(scripts);
    const snapshot = await collectPassRates([...hosts, 'new.example'], deps(fetcher));
    expect(snapshot.checks.lead).toEqual({ rate: 82 });
    expect(snapshot.skipped).toEqual([{ host: 'new.example', reason: 'never-scored' }]);
  });

  test('the snapshot holds the read day and the oldest and newest audit time it used', async () => {
    const scripts: Record<string, Script> = {};
    hosts.forEach((host, i) => {
      scripts[host] = [scorecard([{ id: 'lead', status: 'pass' }], { scoredAt: `2026-12-${10 + i}T06:00:00.000Z` })];
    });
    scripts['old.example'] = [scorecard([], { scoredAt: '2026-01-01T00:00:00.000Z', outdated: true })];
    const { fetcher } = site(scripts);
    const snapshot = await collectPassRates([...hosts, 'old.example'], deps(fetcher));
    expect(snapshot.read_on).toBe('2026-12-17');
    expect(snapshot.audited_from).toBe('2026-12-10T06:00:00.000Z');
    expect(snapshot.audited_to).toBe('2026-12-21T06:00:00.000Z');
  });

  test('each request is a GET of the host json with the script User-Agent and no redirect followed', async () => {
    const { fetcher, requests } = site(twelve());
    await collectPassRates(hosts, deps(fetcher));
    expect(requests).toHaveLength(12);
    for (const { url, init } of requests) {
      expect(url).toMatch(/^https:\/\/anc\.dev\/score\/site\d+\.example\/json$/);
      expect(init?.redirect).toBe('manual');
      expect(new Headers(init?.headers).get('user-agent')).toBe('anc-pass-rates/1.0');
      expect(init?.method ?? 'GET').toBe('GET');
    }
  });

  test('each request carries a 30 second timeout signal', async () => {
    expect(REQUEST_TIMEOUT_MS).toBe(30_000);
    const { fetcher, requests } = site(twelve());
    await collectPassRates(hosts, deps(fetcher));
    for (const { init } of requests) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect(init?.signal?.aborted).toBe(false);
    }
  });

  test('a request that throws stops the script as host-unreachable, naming the host and the cause', async () => {
    const scripts = twelve();
    scripts['down.example'] = [
      () => {
        throw new TypeError('fetch failed: connection refused');
      },
    ];
    const error = await collectPassRates(['down.example', ...hosts], deps(site(scripts).fetcher)).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PassRatesError);
    expect((error as PassRatesError).reason).toBe('host-unreachable');
    expect((error as PassRatesError).message).toContain('down.example');
    expect((error as PassRatesError).message).toContain('connection refused');
  });

  test('a 202 that clears is read again after a 10 second wait', async () => {
    const scripts = twelve();
    scripts['site0.example'] = [status(202), status(202), scorecard([{ id: 'lead', status: 'pass' }])];
    const d = deps(site(scripts).fetcher);
    const snapshot = await collectPassRates(hosts, d);
    expect(d.waited).toEqual([10_000, 10_000]);
    expect(snapshot.checks.lead).toEqual({ rate: 82 });
  });

  test('a host that answers 202 for 130 seconds stops the script, naming the host', async () => {
    expect(POLL_LIMIT_MS).toBe(130_000);
    expect(POLL_LIMIT_MS).toBeGreaterThan(RELAY_DEADLINE_SECONDS * 1000);
    const scripts = twelve();
    scripts['busy.example'] = Array.from({ length: 30 }, () => status(202));
    const d = deps(site(scripts).fetcher);
    const error = await collectPassRates(['busy.example', ...hosts], d).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PassRatesError);
    expect((error as PassRatesError).reason).toBe('host-still-running');
    expect((error as PassRatesError).message).toContain('busy.example');
    expect(d.waited.reduce((a, b) => a + b, 0)).toBe(130_000);
  });

  test('a host that answers 301 stops the script, naming the host and where it went', async () => {
    const scripts = twelve();
    scripts['moved.example'] = [status(301, { location: 'https://anc.dev/score/other.example/json' })];
    const error = await collectPassRates(['moved.example', ...hosts], deps(site(scripts).fetcher)).catch(
      (e: unknown) => e,
    );
    expect((error as PassRatesError).reason).toBe('host-redirected');
    expect((error as PassRatesError).message).toContain('moved.example');
    expect((error as PassRatesError).message).toContain('other.example');
  });

  const stops: Array<[string, () => Response, FailureReason]> = [
    ['a 5xx', () => status(503), 'host-server-error'],
    ['a 403', () => status(403), 'host-unexpected-status'],
    ['a body that is not JSON', () => new Response('<html>', { status: 200 }), 'host-malformed'],
    [
      'a scorecard with no results',
      () => Response.json({ freshness: { scored_at: '2026-12-14T00:00:00Z' } }),
      'host-malformed',
    ],
    ['a result with no status', () => scorecard([{ id: 'lead' } as Row]), 'host-malformed'],
    ['a scorecard with no audit time', () => Response.json({ scorecard: { results: [] } }), 'host-malformed'],
    [
      'a scorecard with no registry_outdated flag',
      () => Response.json({ freshness: { scored_at: '2026-12-14T00:00:00Z' }, scorecard: { results: [] } }),
      'host-malformed',
    ],
  ];

  test.each(stops)('%s stops the script, naming the host', async (_name, answer, reason) => {
    const error = await collectPassRates(['bad.example'], deps(site({ 'bad.example': [answer()] }).fetcher)).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PassRatesError);
    expect((error as PassRatesError).reason).toBe(reason);
    expect((error as PassRatesError).message).toContain('bad.example');
  });

  test('a scorecard with no registry_outdated flag names the flag, since its currency was never evaluated', async () => {
    const answer = Response.json({ freshness: { scored_at: '2026-12-14T00:00:00Z' }, scorecard: { results: [] } });
    const error = await collectPassRates(['bad.example'], deps(site({ 'bad.example': [answer] }).fetcher)).catch(
      (e: unknown) => e,
    );
    expect((error as PassRatesError).message).toContain('registry_outdated');
  });

  test('a body that stops mid-read is host-unreachable, not a malformed scorecard', async () => {
    const dropped = () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError('connection reset'));
          },
        }),
        { status: 200 },
      );
    const error = await collectPassRates(['bad.example'], deps(site({ 'bad.example': [dropped] }).fetcher)).catch(
      (e: unknown) => e,
    );
    expect((error as PassRatesError).reason).toBe('host-unreachable');
    expect((error as PassRatesError).message).toContain('connection reset');
  });

  test('no scorecard to measure stops the script', async () => {
    const error = await collectPassRates(['new.example'], deps(site({ 'new.example': [status(404)] }).fetcher)).catch(
      (e: unknown) => e,
    );
    expect((error as PassRatesError).reason).toBe('no-scorecards');
  });
});

describe('the run', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function workspace(): { seedPath: string; snapshotPath: string } {
    const dir = mkdtempSync(join(tmpdir(), 'pass-rates-'));
    dirs.push(dir);
    const seedPath = join(dir, 'seed.yaml');
    writeFileSync(
      seedPath,
      ['entries:', ...['a.example', 'b.example'].map((d) => `  - domain: ${d}\n    url: https://${d}/`)].join('\n'),
    );
    return { seedPath, snapshotPath: join(dir, 'pass-rates.json') };
  }

  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) } };
  };

  test('a clean run writes the snapshot once every host has answered', async () => {
    const paths = workspace();
    const lines = io();
    const scripts = {
      'a.example': [scorecard([{ id: 'lead', status: 'pass' }])],
      'b.example': [status(404)],
    };
    const code = await run(paths, deps(site(scripts).fetcher), lines.io);
    expect(code).toBe(0);
    const written = JSON.parse(readFileSync(paths.snapshotPath, 'utf8')) as PassRateSnapshot;
    expect(written.skipped).toEqual([{ host: 'b.example', reason: 'never-scored' }]);
    expect(lines.out.join('\n')).toContain('skipped b.example: never-scored');
    expect(existsSync(`${paths.snapshotPath}.tmp`)).toBe(false);
  });

  test('a host that answers 500 stops the run, names the host and leaves the previous snapshot in place', async () => {
    const paths = workspace();
    writeFileSync(paths.snapshotPath, '{"previous":true}\n');
    const lines = io();
    const scripts = { 'a.example': [scorecard([{ id: 'lead', status: 'pass' }])], 'b.example': [status(500)] };
    const code = await run(paths, deps(site(scripts).fetcher), lines.io);
    expect(code).toBe(1);
    expect(readFileSync(paths.snapshotPath, 'utf8')).toBe('{"previous":true}\n');
    expect(lines.err.join('\n')).toContain('host-server-error');
    expect(lines.err.join('\n')).toContain('b.example');
    expect(lines.err.join('\n')).toContain('is unchanged');
    expect(lines.err.at(-1)).toBe(`next: ${NEXT_STEP['host-server-error']}`);
    expect(lines.err.at(-1)).toContain('bun scripts/web-audit/pass-rates.ts');
  });

  test('a wait on a 202 prints one line naming the host, however long it lasts', async () => {
    const paths = workspace();
    const lines = io();
    const scripts = {
      'a.example': [status(202), status(202), status(202), scorecard([{ id: 'lead', status: 'pass' }])],
      'b.example': [scorecard([{ id: 'lead', status: 'pass' }])],
    };
    const code = await run(paths, deps(site(scripts).fetcher), lines.io);
    expect(code).toBe(0);
    const waiting = lines.out.filter((line) => line.includes('is being audited'));
    expect(waiting).toEqual(['a.example is being audited; waiting up to 130 seconds for it']);
  });

  test('a request that throws stops the run with the unreachable reason and a network next step', async () => {
    const paths = workspace();
    const lines = io();
    const scripts = {
      'a.example': [
        () => {
          throw new TypeError('fetch failed');
        },
      ],
    };
    const code = await run(paths, deps(site(scripts).fetcher), lines.io);
    expect(code).toBe(1);
    expect(lines.err[0]).toStartWith('error: host-unreachable: a.example could not be read');
    expect(lines.err[1]).toBe(`next: ${NEXT_STEP['host-unreachable']}`);
    expect(existsSync(paths.snapshotPath)).toBe(false);
  });

  test('a snapshot that cannot be written stops the run, names the path and leaves no staged file', async () => {
    const paths = workspace();
    mkdirSync(paths.snapshotPath);
    const lines = io();
    const scripts = {
      'a.example': [scorecard([{ id: 'lead', status: 'pass' }])],
      'b.example': [scorecard([{ id: 'lead', status: 'pass' }])],
    };
    const code = await run(paths, deps(site(scripts).fetcher), lines.io);
    expect(code).toBe(1);
    expect(lines.err[0]).toStartWith(`error: snapshot-unwritable: ${paths.snapshotPath} cannot be written`);
    expect(lines.err[1]).toBe(`next: ${NEXT_STEP['snapshot-unwritable']}`);
    expect(existsSync(`${paths.snapshotPath}.tmp`)).toBe(false);
  });

  test('a redirect points at the seed row, and a rerun waits on that fix', async () => {
    const paths = workspace();
    const lines = io();
    const scripts = { 'a.example': [status(301, { location: 'https://anc.dev/score/b.example/json' })] };
    await run(paths, deps(site(scripts).fetcher), lines.io);
    expect(lines.err[1]).toStartWith("next: fix that domain's row in src/data/web-audit/seed.yaml, then run");
  });

  test('a stop a rerun cannot clear does not tell the maintainer to rerun', () => {
    expect(NEXT_STEP['host-malformed']).not.toContain('bun scripts/web-audit/pass-rates.ts');
    const nexts = Object.values(NEXT_STEP);
    expect(new Set(nexts).size).toBe(nexts.length);
  });

  test('an argument, --help included, is refused in the error form before any request', () => {
    const lines = io();
    const code = refuseArguments(['--help'], lines.io);
    expect(code).toBe(2);
    expect(lines.err[0]).toStartWith('error: arguments-not-accepted: pass-rates.ts takes no arguments (got "--help")');
    expect(lines.err[1]).toBe('next: run bun scripts/web-audit/pass-rates.ts with no arguments');
    expect(lines.out).toEqual([]);
  });

  test('a seed that cannot be read stops the run with its own reason', async () => {
    const paths = { seedPath: '/nonexistent/seed.yaml', snapshotPath: '/nonexistent/pass-rates.json' };
    const lines = io();
    const code = await run(paths, deps(site({}).fetcher), lines.io);
    expect(code).toBe(1);
    expect(lines.err[0]).toContain('seed-unreadable');
  });
});
