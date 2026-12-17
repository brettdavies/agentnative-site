import { beforeEach, describe, expect, setSystemTime, test } from 'bun:test';
import type { AuditEvent } from '../src/shared/audit-events';
import { streamedResultLine, streamedRowHost } from '../src/shared/scoring-copy';
import { isAuditApiPath } from '../src/worker/audit/api';
import { sha256Hex, WEB_AUDIT_STALE_AFTER_MS, keyFor as webKeyFor } from '../src/worker/audit-web/cache';
import { rowHostsOf } from '../src/worker/audit-web/provenance';
import {
  registryFingerprintPrefix,
  resetWebAuditRegistryCacheForTests,
  type WebAuditRegistry,
} from '../src/worker/audit-web/registry';
import { keyFor as cliKeyFor } from '../src/worker/score/cache';
import { _resetIndexCache } from '../src/worker/score/core';
import { _resetKillSwitchCache } from '../src/worker/score/kill-switch';
import { CTA } from '../src/worker/score/response-shape';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import {
  CLI_RECORD,
  call,
  errorOf,
  makeCtx,
  makeEnv,
  ndjson,
  newTracker,
  post,
  purgeCtx,
  WEB_RECORD,
  webRegistryJson,
} from './helpers/audit-api-env';
import { clientIpHmac } from './helpers/client-key';
import { budgetKeyPrefix, memoryRateLimit } from './helpers/domain-budget-fakes';
import {
  ardManifest,
  cardDocument,
  cardEntry,
  html,
  type Route,
  redirect,
  requestsTo,
  router,
  type Seen,
  sep2127Card,
  siteDeclaring,
} from './helpers/follow-fixtures';
import { captureLogs } from './helpers/log-capture';
import type { SentMessage } from './helpers/notify-fakes';
import { fakeRender } from './helpers/og-site-fakes';
import { stubFetch } from './helpers/stub-fetch';
import { fakeTallyNamespace } from './helpers/view-tally-state';

beforeEach(() => {
  _resetIndexCache();
  _resetKillSwitchCache();
});

describe('POST /api/score: request contract', () => {
  test('the route predicate matches the endpoint only', () => {
    expect(isAuditApiPath('/api/score')).toBe(true);
    expect(isAuditApiPath('/api/score.md')).toBe(false);
    expect(isAuditApiPath('/api/audit-web')).toBe(false);
  });

  test('a text/plain body is rejected before any gate', async () => {
    const tracker = newTracker();
    const { res } = await call(post('target=anc.dev', { contentType: 'text/plain' }), makeEnv({ tracker }));
    expect(res.status).toBe(415);
    expect((await errorOf(res)).code).toBe('invalid_body');
    expect(tracker.limiterCalls).toEqual([]);
  });

  test('a 129-character target is rejected with the shared error object before classification', async () => {
    const { res } = await call(post({ target: 'a'.repeat(129), turnstile_token: 'x' }), makeEnv());
    expect(res.status).toBe(400);
    const error = await errorOf(res);
    expect(error.code).toBe('target_too_long');
    expect(error.message.length).toBeGreaterThan(0);
    expect(error.cta.length).toBeGreaterThan(0);
  });

  test('a target named like an inherited object property is refused as unrecognized input', async () => {
    const { res } = await call(post({ target: 'constructor', turnstile_token: 'x' }), makeEnv());
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('unrecognized_input');
  });

  test.each([
    ['my site.com', 'unrecognized_input'],
    ['example .com', 'unrecognized_input'],
    ['exa mple.com', 'unrecognized_input'],
    ['flibbertigibbet', 'unrecognized_input'],
    ['btop', 'unrecognized_input'],
    ['visit https://example.com', 'invalid_url'],
  ])('the unrecognized target %p answers %s naming a website and a tool', async (target, code) => {
    const { res } = await call(post({ target, turnstile_token: 'x' }), makeEnv());
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toMatchObject({
      code,
      message: 'That input is not a recognized website, tool, install command, or GitHub URL.',
      cta: "Enter a website, or paste a CLI tool's install command or GitHub repository.",
    });
  });

  test('an unsupported package manager keeps the CLI call to action', async () => {
    const { res } = await call(post({ target: 'apt-get install foo', turnstile_token: 'x' }), makeEnv());
    expect(await errorOf(res)).toMatchObject({ code: 'unparseable_install_command', cta: CTA.installAnc });
  });

  test('the body names its subject with target; the retired input key is not a target', async () => {
    const viaTarget = await call(post({ target: 'ripgrep', turnstile_token: 'x' }), makeEnv());
    expect(viaTarget.res.status).toBe(200);
    const viaInput = await call(post({ input: 'ripgrep', turnstile_token: 'x' }), makeEnv());
    expect(viaInput.res.status).toBe(400);
    expect((await errorOf(viaInput.res)).code).toBe('target_empty');
    const blank = await call(post({ target: ' ', turnstile_token: 'x' }), makeEnv());
    expect(await errorOf(blank.res)).toMatchObject({
      message: 'Enter a website or a CLI tool.',
      cta: 'Enter a website, a CLI tool, or a GitHub repository.',
    });
  });
});

describe('POST /api/score: unmetered tiers', () => {
  test('a registry hit is one JSON body carrying the envelope and nothing beside it', async () => {
    const tracker = newTracker();
    const { res } = await call(
      post({ target: 'ripgrep', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      makeEnv({ tracker }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = (await res.json()) as Record<string, unknown> & { scorecard: Record<string, unknown> };
    expect(body).toMatchObject({
      kind: 'cli',
      tier: 'registry',
      target: 'ripgrep',
      scorecard_url: 'https://anc.dev/score/ripgrep',
      json_url: 'https://anc.dev/score/ripgrep/json',
      score_pct: 92,
      spec_version: SPEC_VERSION,
      auditor_url: expect.any(String),
    });
    expect(body).not.toHaveProperty('share_url');
    // The endpoint's registry tier names the curated page; the scorecard body
    // itself comes from that page's json_url, so the envelope carries none.
    expect(body.scorecard).toBeNull();
    expect(tracker.limiterCalls).toEqual([]);
  });

  test('a cache-hit target with no client identity and a limiter that throws returns 200 and spends no budget (both lanes)', async () => {
    const tracker = newTracker();
    const env = makeEnv({
      tracker,
      limiterThrows: true,
      cacheContent: {
        [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: WEB_RECORD('anc.dev'),
        [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD,
      },
    });
    const web = await call(post({ target: 'anc.dev' }, { ip: null }), env);
    expect(web.res.status).toBe(200);
    const webBody = (await web.res.json()) as Record<string, unknown>;
    expect(webBody).toMatchObject({
      kind: 'web',
      tier: 'cache',
      target: 'anc.dev',
      scorecard_url: 'https://anc.dev/score/anc.dev',
    });
    expect((webBody.freshness as { cached: boolean }).cached).toBe(true);
    const cli = await call(post({ target: 'cargo binstall ouch' }, { ip: null }), env);
    expect(cli.res.status).toBe(200);
    const cliBody = (await cli.res.json()) as Record<string, unknown>;
    expect(cliBody).toMatchObject({
      kind: 'cli',
      tier: 'cache',
      target: 'ouch',
      scorecard_url: 'https://anc.dev/score/ouch',
    });
    expect(cliBody).not.toHaveProperty('share_url');
    expect(tracker.limiterCalls).toEqual([]);
    expect(tracker.doCalls).toBe(0);
  });

  test('a stored CLI record that cannot be read is a 503 cache_unavailable with retry-after, runs nothing, and stays stored', async () => {
    const tracker = newTracker();
    const key = cliKeyFor('ouch', SPEC_VERSION);
    const env = makeEnv({ tracker, cacheContent: { [key]: CLI_RECORD } });
    const read = env.SCORE_CACHE.get.bind(env.SCORE_CACHE);
    env.SCORE_CACHE.get = (async (k: string) => {
      const object = await read(k);
      return (
        object && {
          json: async () => {
            throw new TypeError('Network connection lost.');
          },
        }
      );
    }) as unknown as R2Bucket['get'];
    const { res } = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), env);
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('30');
    expect(await errorOf(res)).toMatchObject({ code: 'cache_unavailable', retry_after: 30 });
    expect(tracker.siteverifyCalls).toBe(0);
    expect(tracker.limiterCalls).toEqual([]);
    expect(tracker.doCalls).toBe(0);
    expect(await (await read(key))?.json<unknown>()).toEqual(CLI_RECORD);
  });

  test('a website target the SSRF gate refuses returns 400 with no R2 read and no probe', async () => {
    for (const target of ['10.0.0.1', 'localhost', '[::1]', '0x7f000001']) {
      const tracker = newTracker();
      const { res } = await call(post({ target, turnstile_token: 'x' }), makeEnv({ tracker }));
      expect(res.status).toBe(400);
      expect((await errorOf(res)).code).toBe('invalid_target');
      expect(tracker.r2Gets).toEqual([]);
      expect(tracker.probeCalls).toEqual([]);
    }
  });

  test('a local, private, or internal target is refused by naming the command that audits it', async () => {
    for (const [target, value, command, details] of [
      ['localhost:3000', 'localhost:3000', 'anc web localhost:3000', 'blocked: localhost is not a public host'],
      ['http://10.0.0.1', '10.0.0.1', 'anc web 10.0.0.1', 'blocked: ipv4 10.0.0.1 is in blocked range 10.0.0.0/8'],
      ['[::1]:3000', '[::1]:3000', "anc web '[::1]:3000'", 'blocked: ipv6 loopback (::1)'],
      [
        'build.internal',
        'build.internal',
        'anc web build.internal',
        'blocked: internal hostnames are not public hosts',
      ],
      ['https://intranet/', 'intranet', 'anc web intranet', 'blocked: single-label hostname is not a public host'],
      [
        'http://intranet:8080/',
        'intranet:8080',
        'anc web intranet:8080',
        'blocked: single-label hostname is not a public host',
      ],
    ]) {
      const tracker = newTracker();
      const { res } = await call(post({ target }), makeEnv({ tracker }));
      expect(res.status).toBe(400);
      expect(await errorOf(res)).toEqual({
        code: 'invalid_target',
        message: `anc's public audit never contacts ${value}, a local, private, or internal host.`,
        cta: `Run ${command} to audit it from your own network; it sends HTTPS only, so the site must serve TLS.`,
        details,
        reason: 'local_target',
        value,
        next_step: { action: 'run', command, docs: 'https://anc.dev/install#audit-a-local-site' },
      } as Awaited<ReturnType<typeof errorOf>>);
      expect(tracker.r2Gets).toEqual([]);
      expect(tracker.probeCalls).toEqual([]);
    }
  });

  test('a metadata endpoint keeps the generic refusal, since anc web refuses it too', async () => {
    for (const target of [
      '169.254.169.254',
      'metadata.google.internal',
      '[fd00:ec2::23]',
      '[fd00:c1::a9fe:a9fe]',
      '[64:ff9b::a9fe:a9fe]',
      '[2002:a9fe:a9fe::]',
    ]) {
      const { res } = await call(post({ target }), makeEnv());
      const body = (await res.json()) as { error: Record<string, unknown> };
      expect(res.status).toBe(400);
      expect(body.error.code).toBe('invalid_target');
      expect(body.error.message).toBe('That does not look like a website, a CLI tool, or a GitHub repository.');
      expect(body.error).not.toHaveProperty('next_step');
      expect(body.error).not.toHaveProperty('reason');
    }
  });

  test('a URL the classifier refuses names the command only when the gate refuses its host as a host', async () => {
    for (const target of [
      'ftp://intranet/',
      'https://user:pw@intranet/',
      'https://a$(id)/',
      'https://exa_mple.com/',
      'https://intranet:99999/',
    ]) {
      const { res } = await call(post({ target }), makeEnv());
      const body = (await res.json()) as { error: Record<string, unknown> };
      expect({ target, status: res.status }).toEqual({ target, status: 400 });
      expect({ target, message: body.error.message }).toEqual({
        target,
        message: 'That does not look like a website, a CLI tool, or a GitHub repository.',
      });
      expect(body.error).not.toHaveProperty('next_step');
    }
  });

  test('?fromCache=false skips both cache tiers and still consults the registry', async () => {
    const tracker = newTracker();
    const env = makeEnv({ tracker, cacheContent: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD } });
    const hit = await call(post({ target: 'ripgrep', turnstile_token: 'x' }, { query: '?fromCache=false' }), env);
    expect(((await hit.res.json()) as { tier: string }).tier).toBe('registry');
    const { res } = await call(
      post({ target: 'cargo binstall ouch', turnstile_token: 'x' }, { query: '?fromCache=false' }),
      env,
    );
    expect(res.status).toBe(200);
    expect(tracker.r2Gets).toEqual([]);
    expect(tracker.doCalls).toBe(1);
  });
});

describe('POST /api/score: admission', () => {
  test('a missing token is 403 turnstile_failed and spends no limiter budget', async () => {
    const tracker = newTracker();
    const { res } = await call(post({ target: 'cargo binstall ouch' }), makeEnv({ tracker }));
    expect(res.status).toBe(403);
    expect((await errorOf(res)).code).toBe('turnstile_failed');
    expect(tracker.limiterCalls).toEqual([]);
  });

  test('a rejected token is 403 turnstile_failed', async () => {
    const { res } = await call(
      post({ target: 'cargo binstall ouch', turnstile_token: 'bad' }),
      makeEnv({ turnstile: 'reject' }),
    );
    expect(res.status).toBe(403);
    expect((await errorOf(res)).code).toBe('turnstile_failed');
  });

  test('a siteverify transport failure, timeout, non-2xx, or malformed response is 503 turnstile_unavailable with retry_after', async () => {
    for (const mode of ['transport', 'timeout', 'non2xx', 'malformed'] as const) {
      const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv({ turnstile: mode }));
      expect(res.status).toBe(503);
      const error = await errorOf(res);
      expect(error.code).toBe('turnstile_unavailable');
      expect(typeof error.retry_after).toBe('number');
      expect(res.headers.get('retry-after')).toBe(String(error.retry_after));
    }
  });

  test('a missing Turnstile secret is 503 turnstile_unavailable with retry_after (KTD3)', async () => {
    const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv({ turnstile: 'no-secret' }));
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('30');
    expect((await errorOf(res)).code).toBe('turnstile_unavailable');
  });

  test('a request with no cf-connecting-ip is denied before siteverify; an IPv6 client is keyed by its /48', async () => {
    const noIp = newTracker();
    const denied = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { ip: null }),
      makeEnv({ tracker: noIp }),
    );
    expect(denied.res.status).toBe(403);
    expect((await errorOf(denied.res)).code).toBe('turnstile_failed');
    expect(noIp.siteverifyCalls).toBe(0);
    const tracker = newTracker();
    const env = makeEnv({ tracker });
    await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { ip: '2001:db8:abcd:0012:0000:0000:0000:0001' }),
      env,
    );
    const hourly = tracker.kvPuts.find((k) => k.startsWith('audit:web:'));
    expect(hourly).toBeDefined();
    expect(hourly).toStartWith(`audit:web:${clientIpHmac('2001:db8:abcd::/48')}:`);
  });

  test('a missing limiter or KV binding is service_misconfigured', async () => {
    const noLimiter = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv({ noLimiter: true }));
    expect(noLimiter.res.status).toBe(500);
    expect((await errorOf(noLimiter.res)).code).toBe('service_misconfigured');
    const noKv = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), makeEnv({ noKv: true }));
    expect(noKv.res.status).toBe(500);
    expect((await errorOf(noKv.res)).code).toBe('service_misconfigured');
  });

  test('a rate-limited request returns JSON with retry_after and never opens a stream', async () => {
    const { res } = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      makeEnv({ limiter: false }),
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('content-type')).toContain('application/json');
    const error = await errorOf(res);
    expect(error).toMatchObject({ code: 'rate_limited', retry_after: 60 });
    expect(res.headers.get('retry-after')).toBe('60');
  });

  test('the two lanes share the shared error object on a limiter denial', async () => {
    const env = makeEnv({ limiter: false });
    const web = await errorOf((await call(post({ target: 'anc.dev', turnstile_token: 'x' }), env)).res);
    const cli = await errorOf((await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), env)).res);
    expect(Object.keys(web).sort()).toEqual(Object.keys(cli).sort());
    expect(web.code).toBe('rate_limited');
    expect(cli.code).toBe('rate_limited');
  });

  test('exhausting the CLI hourly window leaves the website window untouched for the same IP', async () => {
    const bucket = Math.floor(Date.now() / 3_600_000);
    const env = makeEnv({ kvSeed: { [`audit:cli:${clientIpHmac('203.0.113.9')}:${bucket}`]: '30' } });
    const cli = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), env);
    expect(cli.res.status).toBe(429);
    const web = await call(post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }), env);
    expect(web.res.status).toBe(200);
  });

  test('the website kill switch denies the website lane while the CLI lane proceeds', async () => {
    const env = makeEnv({ webKill: true });
    const web = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), env);
    expect(web.res.status).toBe(503);
    expect((await errorOf(web.res)).code).toBe('web_audit_disabled');
    const cli = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), env);
    expect(cli.res.status).toBe(200);
  });

  test('the website kill switch still serves a stale hit as data', async () => {
    const stale = { ...WEB_RECORD('anc.dev'), scored_at: new Date(Date.now() - 600_000).toISOString() };
    const env = makeEnv({
      webKill: true,
      cacheContent: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: stale },
    });
    const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { tier: string }).tier).toBe('cache');
  });

  test('the CLI kill switch denies the CLI lane with a Retry-After', async () => {
    const { res } = await call(
      post({ target: 'cargo binstall ouch', turnstile_token: 'x' }),
      makeEnv({ cliKill: true }),
    );
    expect(res.status).toBe(503);
    expect((await errorOf(res)).code).toBe('scoring_disabled');
    expect(res.headers.get('retry-after')).toBe('3600');
  });

  test('a passing admission mints the shared session cookie once', async () => {
    const env = makeEnv();
    const first = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      env,
    );
    const cookie = first.res.headers.get('set-cookie');
    expect(cookie).toContain('__Host-anc-session=');
    const value = cookie?.split(';')[0] ?? '';
    const second = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }, { cookie: value }), env);
    expect(second.res.headers.get('set-cookie')).toBeNull();
  });
});

describe('POST /api/score: response mode', () => {
  test('Accept x-ndjson on a website cache miss streams accepted first, then discovery and checks, then complete', async () => {
    const { res, ctx } = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      makeEnv(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    const lines = await ndjson(res);
    await Promise.all(ctx._promises);
    expect(lines[0]).toMatchObject({ type: 'accepted', lane: 'web', target: 'anc.dev' });
    expect(lines.some((l) => l.type === 'discovery')).toBe(true);
    expect(lines.some((l) => l.type === 'check')).toBe(true);
    const last = lines[lines.length - 1];
    expect(last).toMatchObject({
      type: 'complete',
      kind: 'web',
      tier: 'live',
      target: 'anc.dev',
      scorecard_url: 'https://anc.dev/score/anc.dev',
    });
    expect((last.freshness as { cached: boolean }).cached).toBe(false);
  });

  test('a plain Accept on a website cache miss yields one JSON envelope', async () => {
    const { res, ctx } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv());
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    await Promise.all(ctx._promises);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ kind: 'web', tier: 'live', target: 'anc.dev', target_url: 'https://anc.dev/' });
  });

  test('a CLI cache miss with a plain Accept yields the envelope', async () => {
    const tracker = newTracker();
    const { res } = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), makeEnv({ tracker }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      kind: 'cli',
      tier: 'live',
      target: 'ouch',
      scorecard_url: 'https://anc.dev/score/ouch',
      anc_version: ANC_VERSION,
    });
    expect(body).not.toHaveProperty('share_url');
    expect(tracker.doCalls).toBe(1);
  });

  test('a CLI cache miss with Accept x-ndjson streams accepted then the resolving phase then complete', async () => {
    const { res } = await call(
      post({ target: 'cargo binstall ouch', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const lines = await ndjson(res);
    expect(lines[0]).toMatchObject({ type: 'accepted', lane: 'cli', target: 'cargo binstall ouch' });
    expect(lines[1]).toMatchObject({ type: 'phase', phase: 'resolving' });
    expect(lines[lines.length - 1]).toMatchObject({ type: 'complete', tier: 'live', target: 'ouch' });
  });

  test('a CLI bounce after accepted arrives as a bounce event with the shared error object', async () => {
    const { res } = await call(
      post({ target: 'cargo binstall ouch', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      makeEnv({ doResponse: { error: 'chain_resolved_install_failed', details: 'cargo exploded' } }),
    );
    const lines = await ndjson(res);
    const last = lines[lines.length - 1] as { type: string; error: { code: string; details: string } };
    expect(last.type).toBe('bounce');
    expect(last.error).toMatchObject({ code: 'chain_resolved_install_failed', details: 'cargo exploded' });
  });
});

describe('POST /api/score: refresh and branch snapshots', () => {
  test('refresh: true with a cached binary record skips the cache and dispatches one run', async () => {
    const tracker = newTracker();
    const env = makeEnv({ tracker, cacheContent: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD } });
    const { res } = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x', refresh: true }), env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { tier: string }).tier).toBe('live');
    expect(tracker.doCalls).toBe(1);
  });

  test('refresh: true without a valid token is 403 like any transact', async () => {
    const tracker = newTracker();
    const env = makeEnv({ tracker, cacheContent: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD } });
    const { res } = await call(post({ target: 'cargo binstall ouch', refresh: true }), env);
    expect(res.status).toBe(403);
    expect(tracker.doCalls).toBe(0);
  });

  test('refresh: true is a no-op on a registry hit and on the website lane', async () => {
    const tracker = newTracker();
    const env = makeEnv({
      tracker,
      cacheContent: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: WEB_RECORD('anc.dev') },
    });
    const hit = await call(post({ target: 'ripgrep', turnstile_token: 'x', refresh: true }), env);
    expect(((await hit.res.json()) as { tier: string }).tier).toBe('registry');
    const web = await call(post({ target: 'anc.dev', turnstile_token: 'x', refresh: true }), env);
    expect(((await web.res.json()) as { tier: string }).tier).toBe('cache');
    expect(tracker.probeCalls).toEqual([]);
  });

  test('a tokened branch-target POST dispatches even with a snapshot; a tokenless one is 403 and reads no R2', async () => {
    const tracker = newTracker();
    const env = makeEnv({
      tracker,
      cacheContent: { [cliKeyFor('o/r@main', SPEC_VERSION)]: CLI_RECORD },
      doResponse: {
        scorecard: { tool: { name: 'r', binary: 'r', version: null }, badge: { score_pct: 50, eligible: false } },
        anc_version: ANC_VERSION,
        source_sha: 'abc1234',
      },
    });
    const tokenless = await call(post({ target: 'o/r@main' }), env);
    expect(tokenless.res.status).toBe(403);
    expect(tracker.r2Gets).toEqual([]);
    const tokened = await call(post({ target: 'o/r@main', turnstile_token: 'x' }), env);
    expect(tokened.res.status).toBe(200);
    const body = (await tokened.res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      tier: 'live',
      target: 'o/r@main',
      scorecard_url: 'https://anc.dev/score/o/r@main',
    });
    expect(tracker.doCalls).toBe(1);
  });
});

describe('POST /api/score: in-flight flags', () => {
  test('the input-keyed flag is written at accepted and deleted at the terminal line', async () => {
    const env = makeEnv();
    const { res, ctx } = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      env,
    );
    const reader = res.body?.getReader();
    const first = await reader?.read();
    expect(new TextDecoder().decode(first?.value)).toContain('"accepted"');
    expect(env._kv.get('inflight:web:anc.dev')).toBeDefined();
    expect(JSON.parse(env._kv.get('inflight:web:anc.dev') ?? '{}')).toMatchObject({ started_at: expect.any(String) });
    while (!(await reader?.read())?.done) {}
    await Promise.all(ctx._promises);
    expect(env._kv.get('inflight:web:anc.dev')).toBeUndefined();
  });

  test('a tokenless POST returns 202 in_progress while the input is in flight and spends no budget', async () => {
    const tracker = newTracker();
    const env = makeEnv({
      tracker,
      kvSeed: { 'inflight:cli:cargo binstall ouch': JSON.stringify({ started_at: new Date().toISOString() }) },
    });
    const { res } = await call(post({ target: 'cargo binstall ouch' }), env);
    expect(res.status).toBe(202);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await res.json()) as Record<string, unknown>).toMatchObject({
      in_progress: true,
      started_at: expect.any(String),
    });
    expect(tracker.limiterCalls).toEqual([]);
  });
});

describe('POST /api/score: telemetry', () => {
  test('the CLI lane emits one score.tier line per request on every branch that answers before a run', async () => {
    const seen = captureLogs();
    try {
      const tiers = async (req: Request, env: ReturnType<typeof makeEnv>) => {
        const before = seen.records.length;
        await call(req, env);
        return seen.records
          .slice(before)
          .filter((r) => r.record.scope === 'score.tier')
          .map((r) => r.record);
      };
      expect(await tiers(post({ target: 'cargo binstall ouch' }), makeEnv())).toEqual([
        expect.objectContaining({ tier: 'error_turnstile_failed', input_kind: 'install-command' }),
      ]);
      expect(
        await tiers(
          post({ target: 'cargo binstall ouch' }),
          makeEnv({ kvSeed: { 'inflight:cli:cargo binstall ouch': JSON.stringify({ started_at: 'x' }) } }),
        ),
      ).toEqual([expect.objectContaining({ tier: 'inflight' })]);
      expect(
        await tiers(
          post({ target: 'cargo binstall ouch', turnstile_token: 'x' }),
          makeEnv({ cacheContent: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD } }),
        ),
      ).toEqual([expect.objectContaining({ tier: 'cache_pre', cache_pre_hit: true, binary: 'ouch' })]);
      expect(
        await tiers(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), makeEnv({ limiter: false })),
      ).toEqual([expect.objectContaining({ tier: 'error_rate_limited' })]);
      expect(await tiers(post({ target: 'apt install foo', turnstile_token: 'x' }), makeEnv())).toEqual([
        expect.objectContaining({ tier: expect.stringMatching(/^error_/), input_kind: 'unknown' }),
      ]);
    } finally {
      seen.restore();
    }
  });

  test('one audit.request line per call with lane, tier, and outcome', async () => {
    const seen = captureLogs();
    try {
      await call(post({ target: 'ripgrep', turnstile_token: 'x' }), makeEnv());
    } finally {
      seen.restore();
    }
    const rows = seen.records.filter((r) => r.record.scope === 'audit.request').map((r) => r.record);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lane: 'cli', tier: 'registry', outcome: 'hit' });
  });
});

describe('POST /api/score: review pins', () => {
  test('the website lane ignores ?fromCache=false: a fresh listed record is served with its listing kept and no flip budget spent', async () => {
    const tracker = newTracker();
    const listed = {
      ...WEB_RECORD('anc.dev'),
      scorecard: { ...WEB_RECORD('anc.dev').scorecard, public_listing: true },
    };
    const env = makeEnv({ tracker, cacheContent: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: listed } });
    const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }, { query: '?fromCache=false' }), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tier: string; scorecard: { public_listing?: boolean } };
    expect(body.tier).toBe('cache');
    expect(body.scorecard.public_listing).toBe(true);
    expect(tracker.probeCalls).toEqual([]);
    expect(tracker.limiterCalls).toEqual([]);
    expect(tracker.kvPuts.some((k) => k.startsWith('web_audit_flip:'))).toBe(false);
  });

  test('?fromCache=false bypasses the in-flight flag on the CLI lane (KTD14) while refresh: true attaches', async () => {
    const flag = JSON.stringify({ started_at: new Date().toISOString() });
    const env = makeEnv({ kvSeed: { 'inflight:cli:cargo binstall ouch': flag } });
    const attached = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x', refresh: true }), env);
    expect(attached.res.status).toBe(202);
    const hatch = await call(
      post({ target: 'cargo binstall ouch', turnstile_token: 'x' }, { query: '?fromCache=false' }),
      makeEnv({ kvSeed: { 'inflight:cli:cargo binstall ouch': flag } }),
    );
    expect(hatch.res.status).toBe(200);
    expect(((await hatch.res.json()) as { tier: string }).tier).toBe('live');
  });

  test('a body carrying only the retired input key is refused before any probe, R2 read, or budget', async () => {
    const tracker = newTracker();
    const { res } = await call(post({ input: 'anc.dev', turnstile_token: 'x' }), makeEnv({ tracker }));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('target_empty');
    expect(tracker.probeCalls).toEqual([]);
    expect(tracker.r2Gets).toEqual([]);
    expect(tracker.limiterCalls).toEqual([]);
    const viaTarget = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv());
    expect(viaTarget.res.status).toBe(200);
  });

  test('body validation: invalid JSON, a non-object body, no target, a bad site_type, and a non-boolean public_listing are each 400 with their code and no top-level status', async () => {
    const cases: Array<[Record<string, unknown> | string, string]> = [
      ['not json', 'invalid_body'],
      ['null', 'invalid_body'],
      ['[]', 'invalid_body'],
      [{}, 'target_empty'],
      [{ target: 'anc.dev', site_type: 'bogus' }, 'invalid_site_type'],
      [{ target: 'anc.dev', public_listing: 'yes' }, 'invalid_public_listing'],
    ];
    for (const [body, code] of cases) {
      const { res } = await call(post(body), makeEnv());
      expect(res.status).toBe(400);
      const json = (await res.json()) as { status?: unknown; error: { code: string } };
      expect(json.error.code).toBe(code);
      expect(json.status).toBeUndefined();
    }
  });

  test('a streamed run emits its audit.request row from the relay with the terminal outcome', async () => {
    const seen = captureLogs();
    try {
      const { res, ctx } = await call(
        post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
        makeEnv(),
      );
      await res.text();
      await Promise.all(ctx._promises);
    } finally {
      seen.restore();
    }
    const rows = seen.records.filter((r) => r.record.scope === 'audit.request').map((r) => r.record);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lane: 'web', tier: 'live', outcome: 'complete', status: 200, stream: true });
  });

  test('a throw from the CLI core yields a terminal error line on the stream, a 500 error object on the JSON path, and clears the flag', async () => {
    const env = makeEnv({ doThrows: true });
    const stream = await call(
      post({ target: 'cargo binstall ouch', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      env,
    );
    const lines = await ndjson(stream.res);
    await Promise.all(stream.ctx._promises);
    expect(lines[lines.length - 1]).toMatchObject({ type: 'error', error: { code: 'incomplete_response_contract' } });
    expect([...env._kv.keys()].some((k) => k.startsWith('inflight:'))).toBe(false);
    const json = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), makeEnv({ doThrows: true }));
    expect(json.res.status).toBe(500);
    expect((await errorOf(json.res)).code).toBe('incomplete_response_contract');
  });

  test('a heartbeat never follows the terminal line', async () => {
    const { res, ctx } = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      makeEnv(),
    );
    const lines = await ndjson(res);
    await Promise.all(ctx._promises);
    expect(lines[lines.length - 1].type).toBe('complete');
  });

  test('an unreachable website target ends the stream with an error event and answers 502 on the JSON path', async () => {
    const stream = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      makeEnv({ probe: 'unreachable' }),
    );
    const lines = await ndjson(stream.res);
    await Promise.all(stream.ctx._promises);
    expect(lines[lines.length - 1]).toMatchObject({ type: 'error', error: { code: 'unreachable' } });
    const json = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv({ probe: 'unreachable' }));
    expect(json.res.status).toBe(502);
    expect((await errorOf(json.res)).code).toBe('unreachable');
  });

  test('a differing explicit public_listing on a fresh website record is patched in place; the flip ceiling answers 429; a failed write answers 500', async () => {
    const key = await webKeyFor('https://anc.dev/', SPEC_VERSION);
    const listed = {
      ...WEB_RECORD('anc.dev'),
      scorecard: { ...WEB_RECORD('anc.dev').scorecard, public_listing: true },
    };
    const tracker = newTracker();
    const patched = await call(
      post({ target: 'anc.dev', turnstile_token: 'x', public_listing: false }),
      makeEnv({ tracker, cacheContent: { [key]: listed } }),
    );
    expect(patched.res.status).toBe(200);
    const body = (await patched.res.json()) as { tier: string; scorecard: { public_listing?: boolean } };
    expect(body.tier).toBe('cache');
    expect(body.scorecard.public_listing).toBe(false);
    expect(tracker.probeCalls).toEqual([]);
    expect(tracker.kvPuts.some((k) => k.startsWith('web_audit_flip:'))).toBe(true);

    const bucket = Math.floor(Date.now() / 3_600_000);
    const flipKey = tracker.kvPuts.find((k) => k.startsWith('web_audit_flip:')) ?? '';
    expect(flipKey.endsWith(`:${bucket}`)).toBe(true);
    const capped = await call(
      post({ target: 'anc.dev', turnstile_token: 'x', public_listing: false }),
      makeEnv({ cacheContent: { [key]: listed }, kvSeed: { [flipKey]: '5' } }),
    );
    expect(capped.res.status).toBe(429);
    expect((await errorOf(capped.res)).code).toBe('flip_rate_limited');

    const failed = await call(
      post({ target: 'anc.dev', turnstile_token: 'x', public_listing: false }),
      makeEnv({ cacheContent: { [key]: listed }, cachePutThrows: true }),
    );
    expect(failed.res.status).toBe(500);
    expect((await errorOf(failed.res)).code).toBe('patch_failed');
  });

  test('the website lane draws from the hourly bucket the legacy route and the MCP tool share', async () => {
    const bucket = Math.floor(Date.now() / 3_600_000);
    const env = makeEnv({ kvSeed: { [`audit:web:${clientIpHmac('203.0.113.9')}:${bucket}`]: '30' } });
    const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), env);
    expect(res.status).toBe(429);
    expect((await errorOf(res)).code).toBe('rate_limited');
  });

  test('the result-keyed in-flight twin exists before the sandbox dispatch', async () => {
    let twinAtDispatch = false;
    const env = makeEnv({
      onDoFetch: () => {
        twinAtDispatch = env._kv.has('inflight:cli:ouch');
      },
    });
    const { res, ctx } = await call(post({ target: 'cargo binstall ouch', turnstile_token: 'x' }), env);
    expect(res.status).toBe(200);
    await Promise.all(ctx._promises);
    expect(twinAtDispatch).toBe(true);
    expect(env._kv.has('inflight:cli:ouch')).toBe(false);
  });

  test('a post-mint denial still sets the session cookie and its body carries no server detail', async () => {
    const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv({ limiter: false }));
    expect(res.status).toBe(429);
    expect(res.headers.get('set-cookie')).toContain('__Host-anc-session=');
    const noSecret = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), makeEnv({ turnstile: 'no-secret' }));
    expect(await noSecret.res.text()).not.toMatch(/TURNSTILE_SECRET|binding missing|limiter failed|no client address/);
    const unavailable = await call(
      post({ target: 'anc.dev', turnstile_token: 'x' }),
      makeEnv({ turnstile: 'transport' }),
    );
    const unavailableBody = (await unavailable.res.json()) as { error: { details?: string } };
    expect(unavailableBody.error.details).toBeUndefined();
  });
});

describe('POST /api/score: the follow kill switch', () => {
  type Stored = {
    scorecard: { follow_declarations?: boolean; declared_hosts?: Array<{ outcome: string; reason?: string }> };
  };

  async function storedRecord(env: ReturnType<typeof makeEnv>, url: string): Promise<Stored> {
    const object = await env.SCORE_CACHE.get(await webKeyFor(url, SPEC_VERSION));
    if (!object) throw new Error(`nothing stored for ${url}`);
    return (await object.json()) as Stored;
  }

  test('with the switch off or absent, a followed request stores follow_declarations false and an empty trail', async () => {
    for (const followSwitch of [undefined, 'false', 'TRUE']) {
      const env = makeEnv(followSwitch === undefined ? {} : { followSwitch });
      const { res, ctx } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), env);
      expect(res.status).toBe(200);
      await Promise.all(ctx._promises);
      const stored = await storedRecord(env, 'https://anc.dev/');
      expect({ followSwitch, follow: stored.scorecard.follow_declarations }).toEqual({ followSwitch, follow: false });
      expect(stored.scorecard.declared_hosts).toEqual([]);
    }
    const on = makeEnv({ followSwitch: 'true' });
    const { ctx } = await call(post({ target: 'anc.dev', turnstile_token: 'x' }), on);
    await Promise.all(ctx._promises);
    expect((await storedRecord(on, 'https://anc.dev/')).scorecard.follow_declarations).toBe(true);
  });

  test('with the switch off, a host the site declares receives no request', async () => {
    const endpoint = 'https://mcp.example.net/mcp';
    const run = async (followSwitch: string) => {
      const seen: Seen[] = [];
      const env = makeEnv({ followSwitch, deps: { probeFetch: router(siteDeclaring(endpoint), seen) } });
      const { res, ctx } = await call(post({ target: 'example.com', turnstile_token: 'x' }), env);
      expect(res.status).toBe(200);
      await Promise.all(ctx._promises);
      const stored = await storedRecord(env, 'https://example.com/');
      return { requests: requestsTo(seen, 'mcp.example.net').length, trail: stored.scorecard.declared_hosts ?? [] };
    };
    const off = await run('false');
    expect(off.requests).toBe(0);
    expect(off.trail.length).toBeGreaterThan(0);
    expect(off.trail.every((entry) => entry.reason === 'follow-disabled')).toBe(true);
    // Control: with the switch on, the same site's declared host is reached.
    expect((await run('true')).requests).toBeGreaterThan(0);
  });
});

describe('POST /api/score: streamed checks name their host and reason', () => {
  test('a check on a host that did not confirm its endpoint streams both, and the line the saved result shows', async () => {
    const env = makeEnv({
      followSwitch: 'true',
      deps: { probeFetch: router(siteDeclaring('https://mcp.example.net/mcp'), []) },
    });
    const { res, ctx } = await call(
      post({ target: 'example.com', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      env,
    );
    const lines = (await ndjson(res)) as AuditEvent[];
    await Promise.all(ctx._promises);
    const refused = lines.filter(
      (l): l is Extract<AuditEvent, { type: 'check' }> => l.type === 'check' && l.na_reason === 'reciprocity-refused',
    );
    expect(refused.length).toBeGreaterThan(0);
    expect([...new Set(refused.map((c) => c.host))]).toEqual(['mcp.example.net']);
    const complete = lines.at(-1) as Extract<AuditEvent, { type: 'complete' }>;
    const saved = (complete.scorecard as { results: Array<{ id: string; result: string }> }).results;
    for (const check of refused) {
      expect({ id: check.id, line: streamedResultLine(check, 'example.com') }).toEqual({
        id: check.id,
        line: saved.find((r) => r.id === check.id)?.result ?? null,
      });
    }
    expect(streamedResultLine(refused[0], 'example.com')).toStartWith(
      'Not evaluated: mcp.example.net did not confirm this endpoint',
    );
  });

  test('a check over two API hosts that did not answer streams both, the line the saved result shows, and its hosts', async () => {
    const description = (host: string) => `https://${host}/openapi.json`;
    const anchors = ['api.example.net', 'files.example.net'].map((host) => ({
      anchor: `https://${host}/`,
      'service-desc': [{ href: description(host), type: 'application/openapi+json' }],
    }));
    const down = () => {
      throw new Error('connection refused');
    };
    const routes = {
      'GET https://example.com/': () => html(),
      'GET https://example.com/.well-known/api-catalog': () =>
        new Response(JSON.stringify({ linkset: anchors }), { headers: { 'content-type': 'application/linkset+json' } }),
      [`GET ${description('api.example.net')}`]: down,
      [`GET ${description('files.example.net')}`]: down,
    };
    const env = makeEnv({ followSwitch: 'true', deps: { probeFetch: router(routes, []) } });
    const { res, ctx } = await call(
      post({ target: 'example.com', turnstile_token: 'x' }, { accept: 'application/x-ndjson' }),
      env,
    );
    const lines = (await ndjson(res)) as AuditEvent[];
    await Promise.all(ctx._promises);
    const complete = lines.at(-1) as Extract<AuditEvent, { type: 'complete' }>;
    type SavedRow = { id: string; result: string; hosts?: Array<{ host: string }> };
    const saved = (complete.scorecard as { results: SavedRow[] }).results;
    const overTwo = saved.filter((r) => (r.hosts?.length ?? 0) > 1);
    const checks = lines.filter(
      (l): l is Extract<AuditEvent, { type: 'check' }> => l.type === 'check' && overTwo.some((r) => r.id === l.id),
    );
    expect(checks.map((c) => c.id)).toContain('openapi');
    for (const check of checks) {
      const row = overTwo.find((r) => r.id === check.id);
      expect({ id: check.id, line: streamedResultLine(check, 'example.com') }).toEqual({
        id: check.id,
        line: row?.result ?? null,
      });
      expect({ id: check.id, host: streamedRowHost(check, 'example.com') }).toEqual({
        id: check.id,
        host: rowHostsOf(row ?? {}, 'example.com').join(' '),
      });
    }
    const openapi = checks.find((c) => c.id === 'openapi');
    expect(openapi === undefined ? null : streamedResultLine(openapi, 'example.com')).toBe(
      'Not evaluated: api.example.net did not answer (https://api.example.net/openapi.json); api.example.net: n/a, files.example.net: n/a',
    );
  });
});

describe('POST /api/score: the declared-domain budget', () => {
  const endpoint = 'https://mcp.example.net/mcp';

  async function followed(overrides: Parameters<typeof makeEnv>[0] = {}) {
    const seen: Seen[] = [];
    const env = makeEnv({
      followSwitch: 'true',
      deps: { probeFetch: router(siteDeclaring(endpoint), seen) },
      ...overrides,
    });
    const { res, ctx } = await call(post({ target: 'example.com', turnstile_token: 'x' }), env);
    expect(res.status).toBe(200);
    await Promise.all(ctx._promises);
    const object = await env.SCORE_CACHE.get(await webKeyFor('https://example.com/', SPEC_VERSION));
    const stored = (await object?.json()) as { scorecard: { declared_hosts?: Array<Record<string, unknown>> } };
    const prefix = await budgetKeyPrefix('example.net');
    const units = [...env._kv.entries()].filter(([key]) => key.startsWith(prefix)).map(([, value]) => value);
    return { trail: stored.scorecard.declared_hosts ?? [], sent: requestsTo(seen, 'mcp.example.net').length, units };
  }

  test("a followed audit reserves one unit of the declared domain's hour before reaching it", async () => {
    const { units, sent } = await followed();
    expect(units).toEqual(['1']);
    expect(sent).toBeGreaterThan(0);
  });

  test('a declared domain whose hour is spent is budget-exceeded and receives nothing', async () => {
    const prefix = await budgetKeyPrefix('example.net');
    const hour = Math.floor(Date.now() / 3_600_000);
    // The next hour too, so a run that crosses the hour boundary still finds it spent.
    const kvSeed = { [`${prefix}${hour}`]: '9999', [`${prefix}${hour + 1}`]: '9999' };
    const { trail, sent } = await followed({ kvSeed });
    expect(trail[0]).toMatchObject({ outcome: 'budget-exceeded', cause: 'domain-budget' });
    expect(sent).toBe(0);
  });
});

describe("POST /api/score: a run a declared domain's spent hourly budget limited", () => {
  const ENDPOINT = 'https://mcp.example.net/mcp';
  const KEY = () => webKeyFor('https://example.com/', SPEC_VERSION);

  // A declared domain's hour and the next one spent, so a run that crosses the hour still finds it spent.
  async function spentBudget(domain = 'example.net'): Promise<Record<string, string>> {
    const prefix = await budgetKeyPrefix(domain);
    const hour = Math.floor(Date.now() / 3_600_000);
    return { [`${prefix}${hour}`]: '9999', [`${prefix}${hour + 1}`]: '9999' };
  }

  // The endpoint env over a site declaring ENDPOINT, every R2 write recorded.
  async function declaringEnv(
    opts: { prior?: unknown; kvSeed?: Record<string, string>; probe?: typeof fetch; curated?: string[] } = {},
  ) {
    const env = makeEnv({
      followSwitch: 'true',
      kvSeed: opts.kvSeed,
      curated: opts.curated,
      cacheContent: opts.prior === undefined ? {} : { [await KEY()]: opts.prior },
      deps: { probeFetch: opts.probe ?? router(siteDeclaring(ENDPOINT), []) },
    });
    const puts: string[] = [];
    const bucket = env.SCORE_CACHE;
    const put = bucket.put.bind(bucket);
    bucket.put = ((key: string, ...rest: Parameters<R2Bucket['put']> extends [string, ...infer R] ? R : never) => {
      puts.push(key);
      return put(key, ...rest);
    }) as R2Bucket['put'];
    return Object.assign(env, { puts });
  }

  async function audit(env: ReturnType<typeof makeEnv>, body: Record<string, unknown> = {}, ctx = makeCtx()) {
    const { res } = await call(post({ target: 'example.com', turnstile_token: 'x', ...body }), env, ctx);
    expect(res.status).toBe(200);
    await Promise.all(ctx._promises);
    return (await res.json()) as Record<string, unknown> & {
      scorecard: {
        follow_declarations?: boolean;
        public_listing?: boolean;
        declared_hosts?: Array<Record<string, unknown>>;
      };
    };
  }

  async function stored(env: ReturnType<typeof makeEnv>) {
    const object = await env.SCORE_CACHE.get(await KEY());
    return (await object?.json()) as
      | { scored_at: string; scorecard: { public_listing?: boolean; declared_hosts?: unknown[] } }
      | undefined;
  }

  // The stored object's bytes, to show a run left it untouched.
  async function storedText(env: ReturnType<typeof makeEnv>): Promise<string | undefined> {
    return (await env.SCORE_CACHE.get(await KEY()))?.text();
  }

  const prior = () => ({ ...WEB_RECORD('example.com'), scored_at: new Date(Date.now() - 600_000).toISOString() });

  test('returns the fresh result in place, keeps the saved scorecard, and writes nothing', async () => {
    const saved = prior();
    const env = await declaringEnv({ prior: saved, kvSeed: await spentBudget() });
    const body = await audit(env);
    expect(body).toMatchObject({ kind: 'web', tier: 'live', scorecard_url: null, markdown_url: null, json_url: null });
    expect(body.scorecard.follow_declarations).toBe(true);
    expect(body.scorecard.declared_hosts?.[0]).toMatchObject({ outcome: 'budget-exceeded', cause: 'domain-budget' });
    const summary = String(body.summary_html);
    expect(summary).toContain("Not saved: example.net reached anc's hourly probe limit;");
    expect(summary).toContain('<a href="/score/example.com">the saved scorecard from');
    expect(summary).toMatch(/Try again after <time datetime="[^"]+">\d{2}:00 UTC<\/time>\./);
    expect(env.puts).toEqual([]);
    expect(await storedText(env)).toBe(JSON.stringify(saved));
  });

  test('a held run of a curated site leaves it listed when the request asks to unlist it', async () => {
    const listed = { ...prior(), scorecard: { ...prior().scorecard, public_listing: true } };
    const env = await declaringEnv({ prior: listed, kvSeed: await spentBudget(), curated: ['example.com'] });
    const body = await audit(env, { public_listing: false });
    expect(body.scorecard.public_listing).toBe(true);
    expect((await stored(env))?.scorecard.public_listing).toBe(true);
    expect(env.puts).toEqual([]);
  });

  test('a redirect hop whose domain spent its hour is the domain the trail and the reason line name', async () => {
    const hop = 'https://mcp.capped.example/mcp';
    const probe = router({ ...siteDeclaring(ENDPOINT), [`GET ${ENDPOINT}`]: () => redirect(hop) }, []);
    const env = await declaringEnv({ prior: prior(), kvSeed: await spentBudget('capped.example'), probe });
    const body = await audit(env);
    expect(body.scorecard.declared_hosts?.[0]).toMatchObject({ final_url: hop, cause: 'domain-budget' });
    expect(String(body.summary_html)).toContain("Not saved: capped.example reached anc's hourly probe limit;");
    expect(env.puts).toEqual([]);
  });

  test('a saved scorecard the store cannot read is kept: the run returns in place and writes nothing', async () => {
    const env = await declaringEnv({ prior: prior(), kvSeed: await spentBudget() });
    const key = await KEY();
    const bucket = env.SCORE_CACHE;
    const get = bucket.get.bind(bucket);
    bucket.get = ((k: string, ...rest: Parameters<R2Bucket['get']> extends [string, ...infer R] ? R : never) =>
      k === key
        ? Promise.reject(new Error('We encountered an internal error. Please try again.'))
        : get(k, ...rest)) as R2Bucket['get'];
    const body = await audit(env);
    expect(body.scorecard_url).toBeNull();
    expect(String(body.summary_html)).toContain('<a href="/score/example.com">the saved scorecard</a> is unchanged.');
    expect(env.puts).toEqual([]);
  });

  describe('a refused endpoint that decided which endpoint the rows describe', () => {
    const SPENT = 'https://mcp.spent.example/mcp';
    const ROOM = 'https://mcp.room.example/mcp';

    // A site whose ARD manifest declares `endpoints` in that order, run with spent.example's hour spent.
    async function held(endpoints: string[], routes: Record<string, Route> = {}) {
      const saved = prior();
      const probe = router(
        {
          'GET https://example.com/': () => html(),
          'GET https://example.com/.well-known/ard.json': () =>
            ardManifest(...endpoints.map((url) => cardEntry({ data: sep2127Card(url) }))),
          ...routes,
        },
        [],
      );
      const env = await declaringEnv({ prior: saved, kvSeed: await spentBudget('spent.example'), probe });
      const body = await audit(env);
      return {
        scorecard_url: body.scorecard_url,
        endpoint: (body.scorecard as { mcp_endpoint?: unknown }).mcp_endpoint,
        puts: env.puts,
        kept: (await storedText(env)) === JSON.stringify(saved),
      };
    }

    test('behind an endpoint that did not confirm, the run keeps the saved scorecard', async () => {
      expect(await held([ROOM, SPENT])).toEqual({ scorecard_url: null, endpoint: null, puts: [], kept: true });
    });

    test('in front of an endpoint admitted in its place, the run keeps the saved scorecard', async () => {
      expect(await held([SPENT, ROOM], { [`GET ${ROOM}/server-card`]: () => cardDocument(sep2127Card(ROOM)) })).toEqual(
        { scorecard_url: null, endpoint: ROOM, puts: [], kept: true },
      );
    });
  });

  test('a completed run asks the render Worker for one clip; a held run asks for none', async () => {
    const render = fakeRender();
    const saved = Object.assign(await declaringEnv(), { RENDER: render, OG_VIDEO_ENABLED: 'true' });
    expect((await audit(saved)).scorecard_url).toBe('https://anc.dev/score/example.com');
    expect(render.calls).toEqual([
      {
        method: 'request',
        inputs: expect.objectContaining({ target: 'example.com', pages: ['https://example.com/'] }),
      },
    ]);

    const heldRender = fakeRender();
    const held = Object.assign(await declaringEnv({ prior: prior(), kvSeed: await spentBudget() }), {
      RENDER: heldRender,
      OG_VIDEO_ENABLED: 'true',
    });
    expect((await audit(held)).scorecard_url).toBeNull();
    expect(heldRender.calls).toEqual([]);
  });

  test('a saved scorecard stands for a day: one 23 hours old is kept, one 25 hours old is replaced', async () => {
    const run = async (hoursAgo: number) => {
      const saved = { ...prior(), scored_at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString() };
      const env = await declaringEnv({ prior: saved, kvSeed: await spentBudget() });
      const body = await audit(env);
      return {
        scorecard_url: body.scorecard_url,
        puts: env.puts,
        kept: (await storedText(env)) === JSON.stringify(saved),
      };
    };
    expect({ 23: await run(23), 25: await run(25) }).toEqual({
      23: { scorecard_url: null, puts: [], kept: true },
      25: { scorecard_url: 'https://anc.dev/score/example.com', puts: [await KEY()], kept: false },
    });
  });

  describe('a listing change the held run resolved', () => {
    const listed = () => ({ ...prior(), scorecard: { ...prior().scorecard, public_listing: true } });

    test('is written onto the saved scorecard, which keeps its rows and scored_at, and purges the board', async () => {
      const saved = listed();
      const env = await declaringEnv({ prior: saved, kvSeed: await spentBudget() });
      const ctx = purgeCtx();
      const body = await audit(env, { public_listing: false }, ctx);
      expect(body).toMatchObject({ scorecard_url: null, scorecard: { public_listing: false } });
      expect(JSON.parse((await storedText(env)) ?? 'null')).toEqual({
        ...saved,
        scorecard: { ...saved.scorecard, public_listing: false },
      });
      expect(ctx.purged).toEqual([['web']]);
    });

    test('on a blank request is the listing stored when the run writes, not the one it resolved before', async () => {
      const saved = listed();
      const changed = { ...saved, scorecard: { ...saved.scorecard, public_listing: false } };
      const env = await declaringEnv({ prior: saved, kvSeed: await spentBudget() });
      const bucket = env.SCORE_CACHE;
      const key = await KEY();
      const get = bucket.get.bind(bucket);
      const put = bucket.put.bind(bucket);
      let reads = 0;
      // The run reads the saved record to start, to plan its write, and to keep it;
      // the listing changes before the third read.
      bucket.get = (async (
        k: string,
        ...rest: Parameters<R2Bucket['get']> extends [string, ...infer R] ? R : never
      ) => {
        if (k === key && ++reads === 3) await put(key, JSON.stringify(changed));
        return get(k, ...rest);
      }) as R2Bucket['get'];
      const body = await audit(env);
      expect(reads).toBe(3);
      expect({
        envelope: body.scorecard.public_listing,
        stored: (await stored(env))?.scorecard.public_listing,
        scored_at: (await stored(env))?.scored_at,
      }).toEqual({ envelope: false, stored: false, scored_at: changed.scored_at });
    });

    test('that the store refuses to write leaves the envelope reporting the listing still stored', async () => {
      const saved = listed();
      const env = await declaringEnv({ prior: saved, kvSeed: await spentBudget() });
      env.SCORE_CACHE.put = (async () => {
        throw new Error('r2 unavailable');
      }) as R2Bucket['put'];
      const body = await audit(env, { public_listing: false });
      expect(body).toMatchObject({ scorecard_url: null, scorecard: { public_listing: true } });
      expect(await storedText(env)).toBe(JSON.stringify(saved));
    });
  });

  test('a refusal the burst floor or a budget layer error decided says to try again in a minute', async () => {
    const prefix = await budgetKeyPrefix('example.net');
    const reasonLine = async (refuse: (env: ReturnType<typeof makeEnv>) => void) => {
      const env = await declaringEnv({ prior: prior() });
      refuse(env);
      const body = await audit(env);
      expect(env.puts).toEqual([]);
      return String(body.summary_html);
    };
    const burstFloor = await reasonLine((env) => {
      Object.assign(env, { WEB_AUDIT_DOMAIN_LIMITER: memoryRateLimit(0) });
    });
    const layerError = await reasonLine((env) => {
      const kv = env.SCORE_KV as KVNamespace;
      const get = kv.get.bind(kv);
      kv.get = ((key: string) =>
        key.startsWith(prefix) ? Promise.reject(new Error('KV GET failed')) : get(key)) as KVNamespace['get'];
    });
    for (const line of [burstFloor, layerError]) {
      expect(line).toContain("Not saved: example.net reached anc's probe limit;");
      expect(line).toContain('is unchanged. Try again in a minute.');
      expect(line).not.toContain('Try again after');
    }
  });

  test('a run whose declared host the follow slice ran out of time for saves as any audit', async () => {
    const saved = prior();
    const probe = router(
      {
        ...siteDeclaring(ENDPOINT),
        [`GET ${ENDPOINT}`]: () => {
          setSystemTime(new Date(Date.now() + 7_000));
          return new Response('not found', { status: 404 });
        },
      },
      [],
    );
    const env = await declaringEnv({ prior: saved, probe });
    try {
      const body = await audit(env);
      expect(body.scorecard_url).toBe('https://anc.dev/score/example.com');
      expect(body.scorecard.declared_hosts?.[0]).toMatchObject({ outcome: 'budget-exceeded', cause: 'slice' });
    } finally {
      setSystemTime();
    }
    expect(env.puts).toEqual([await KEY()]);
    expect((await stored(env))?.scorecard.declared_hosts?.[0]).toMatchObject({ cause: 'slice' });
  });

  test('a first audit saves as any audit: served inside the reuse window, audited again after it', async () => {
    const env = await declaringEnv({ kvSeed: await spentBudget() });
    try {
      const first = await audit(env);
      expect(first).toMatchObject({ tier: 'live', scorecard_url: 'https://anc.dev/score/example.com' });
      const saved = await stored(env);
      expect(saved?.scorecard.declared_hosts?.[0]).toMatchObject({
        outcome: 'budget-exceeded',
        cause: 'domain-budget',
      });

      setSystemTime(new Date(Date.now() + 30_000));
      expect(await audit(env)).toMatchObject({ tier: 'cache', scorecard_url: 'https://anc.dev/score/example.com' });

      const savedText = await storedText(env);
      setSystemTime(new Date(Date.parse(saved?.scored_at ?? '') + WEB_AUDIT_STALE_AFTER_MS + 1_000));
      const again = await audit(env);
      expect(again).toMatchObject({ tier: 'live', scorecard_url: null });
      expect(await storedText(env)).toBe(savedText);
    } finally {
      setSystemTime();
    }
  });
});

describe('POST /api/score: the registry a saved website audit ran under', () => {
  test('the saved scorecard carries the prefix of the registry the audit loaded', async () => {
    const env = makeEnv();
    const { res, ctx } = await call(post({ target: 'example.com', turnstile_token: 'x' }), env);
    expect(res.status).toBe(200);
    await Promise.all(ctx._promises);
    const object = await env.SCORE_CACHE.get(await webKeyFor('https://example.com/', SPEC_VERSION));
    const stored = (await object?.json()) as { scorecard: { registry_fingerprint?: string } };
    const registry = JSON.parse(await webRegistryJson()) as WebAuditRegistry;
    expect(stored.scorecard.registry_fingerprint).toBe(await registryFingerprintPrefix(registry));
  });

  // The stored scorecard predates the current registry. The re-run step names
  // audit_website, so it rides only while that call can audit; with the lane
  // off the same answer comes back on every call.
  test('a hit under another registry carries the flag and the re-run step, and the disabled lane carries no step', async () => {
    const outdated = (scoredAt: string) => ({
      ...WEB_RECORD('anc.dev'),
      scored_at: scoredAt,
      scorecard: { ...WEB_RECORD('anc.dev').scorecard, registry_fingerprint: '3f2a9c1b7e40' },
    });
    const key = await webKeyFor('https://anc.dev/', SPEC_VERSION);
    const answer = async (env: ReturnType<typeof makeEnv>) =>
      (await (
        await call(post({ target: 'anc.dev', turnstile_token: 'x' }), Object.assign(env, { MCP_ENABLED: 'true' }))
      ).res.json()) as Record<string, unknown>;

    const hit = await answer(makeEnv({ cacheContent: { [key]: outdated(new Date().toISOString()) } }));
    expect(hit).toMatchObject({
      tier: 'cache',
      registry_outdated: true,
      next_step: {
        action: 'call_tool',
        command: 'audit_website {"url":"anc.dev"}',
        docs: 'https://anc.dev/mcp-skill#audit-a-website',
      },
    });

    const stale = outdated(new Date(Date.now() - 600_000).toISOString());
    const disabled = await answer(makeEnv({ webKill: true, cacheContent: { [key]: stale } }));
    expect(disabled).toMatchObject({ tier: 'cache', registry_outdated: true });
    expect(disabled).not.toHaveProperty('next_step');
  });
});

describe('POST /api/score: a run that does not follow declared hosts', () => {
  const NOT_SAVED = 'Not saved: declared hosts were not followed for this run.';

  type Watched = ReturnType<typeof makeEnv> & { puts: string[] };

  // The endpoint env with every R2 write recorded.
  function watchedEnv(overrides: Parameters<typeof makeEnv>[0] = {}): Watched {
    const env = makeEnv(overrides);
    const puts: string[] = [];
    const bucket = env.SCORE_CACHE;
    const put = bucket.put.bind(bucket);
    bucket.put = ((key: string, ...rest: Parameters<R2Bucket['put']> extends [string, ...infer R] ? R : never) => {
      puts.push(key);
      return put(key, ...rest);
    }) as R2Bucket['put'];
    return Object.assign(env, { puts });
  }

  const fresh = () => ({
    ...WEB_RECORD('anc.dev'),
    scorecard: { ...WEB_RECORD('anc.dev').scorecard, public_listing: true },
  });

  test('the parser rejects a non-boolean follow_declarations with a 400 naming the field', async () => {
    for (const value of ['false', 0, null]) {
      const { res } = await call(
        post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: value }),
        makeEnv(),
      );
      expect(res.status).toBe(400);
      const error = await errorOf(res);
      expect(error.code).toBe('invalid_follow_declarations');
      expect(error.message).toContain('follow_declarations');
    }
  });

  test('a fresh stored scorecard does not answer it: the run audits, returns no URLs, and writes nothing', async () => {
    const env = watchedEnv({ cacheContent: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: fresh() } });
    const ctx = purgeCtx();
    const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: false }), env, ctx);
    expect(res.status).toBe(200);
    await Promise.all(ctx._promises);
    const body = (await res.json()) as Record<string, unknown> & { scorecard: Record<string, unknown> };
    expect(body).toMatchObject({ kind: 'web', tier: 'live', scorecard_url: null, markdown_url: null, json_url: null });
    expect(body.scorecard.follow_declarations).toBe(false);
    expect(body.scorecard.public_listing).toBe(true);
    expect(String(body.summary_html)).toContain(NOT_SAVED);
    expect(env.puts).toEqual([]);
    expect(ctx.purged).toEqual([]);
  });

  test('with audits disabled it gets the disabled error, never the stored followed scorecard', async () => {
    const stale = { ...fresh(), scored_at: new Date(Date.now() - 600_000).toISOString() };
    for (const record of [fresh(), stale]) {
      const env = makeEnv({
        webKill: true,
        cacheContent: { [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: record },
      });
      const { res } = await call(post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: false }), env);
      expect(res.status).toBe(503);
      expect((await errorOf(res)).code).toBe('web_audit_disabled');
    }
  });

  test('with no turnstile_token it gets the tokenless answer and spends nothing: no siteverify, no limiter, no engine', async () => {
    const tracker = newTracker();
    const { res } = await call(post({ target: 'anc.dev', follow_declarations: false }), makeEnv({ tracker }));
    expect(res.status).toBe(403);
    expect(await errorOf(res)).toMatchObject({ code: 'turnstile_failed', cta: 'Start the audit from the page.' });
    expect(tracker).toMatchObject({ siteverifyCalls: 0, limiterCalls: [], probeCalls: [] });
  });

  test('a request admission refuses gets that refusal and runs no engine', async () => {
    const bucket = Math.floor(Date.now() / 3_600_000);
    const refusals: Array<{ overrides: Parameters<typeof makeEnv>[0]; status: number; code: string }> = [
      { overrides: { limiter: false }, status: 429, code: 'rate_limited' },
      { overrides: { ipLimiter: false }, status: 429, code: 'rate_limited' },
      {
        overrides: { kvSeed: { [`audit:web:${clientIpHmac('203.0.113.9')}:${bucket}`]: '30' } },
        status: 429,
        code: 'rate_limited',
      },
      { overrides: { turnstile: 'reject' }, status: 403, code: 'turnstile_failed' },
      { overrides: { turnstile: 'transport' }, status: 503, code: 'turnstile_unavailable' },
    ];
    for (const refusal of refusals) {
      const tracker = newTracker();
      const { res } = await call(
        post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: false }),
        makeEnv({ tracker, ...refusal.overrides }),
      );
      const body = (await res.json()) as { error?: { code: string } };
      expect({ status: res.status, code: body.error?.code, probes: tracker.probeCalls }).toEqual({
        status: refusal.status,
        code: refusal.code,
        probes: [],
      });
    }
  });

  test('it streams its rows and ends on a complete line with no URLs, marking no in-flight flag', async () => {
    const env = watchedEnv();
    const ctx = purgeCtx();
    const { res } = await call(
      post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: false }, { accept: 'application/x-ndjson' }),
      env,
      ctx,
    );
    const lines = await ndjson(res);
    await Promise.all(ctx._promises);
    expect(lines[0]).toMatchObject({ type: 'accepted', lane: 'web', target: 'anc.dev' });
    expect(lines.some((l) => l.type === 'check')).toBe(true);
    expect(lines.at(-1)).toMatchObject({ type: 'complete', scorecard_url: null, markdown_url: null, json_url: null });
    expect(String(lines.at(-1)?.summary_html)).toContain(NOT_SAVED);
    expect([...env._kv.keys()].filter((key) => key.startsWith('inflight:'))).toEqual([]);
    expect(env.puts).toEqual([]);
    expect(ctx.purged).toEqual([]);
  });

  test('a public_listing that differs from the stored choice is rejected; the stored choice runs', async () => {
    const key = await webKeyFor('https://anc.dev/', SPEC_VERSION);
    const listed = makeEnv({ cacheContent: { [key]: fresh() } });
    const refused = await call(
      post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: false, public_listing: false }),
      listed,
    );
    expect(refused.res.status).toBe(400);
    expect((await errorOf(refused.res)).code).toBe('listing_requires_follow');
    const same = await call(
      post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: false, public_listing: true }),
      listed,
    );
    expect(same.res.status).toBe(200);
    await Promise.all(same.ctx._promises);
    // No stored record: the standing choice is unlisted, so asking to list is a change.
    const first = await call(
      post({ target: 'anc.dev', turnstile_token: 'x', follow_declarations: false, public_listing: true }),
      makeEnv(),
    );
    expect(first.res.status).toBe(400);
    expect((await errorOf(first.res)).code).toBe('listing_requires_follow');
  });
});

describe('POST /api/score: the operator audit email', () => {
  function notifying(overrides: Parameters<typeof makeEnv>[0] = {}, environment = 'production') {
    const sent: SentMessage[] = [];
    const tally = fakeTallyNamespace();
    const env = Object.assign(makeEnv(overrides), {
      TELEMETRY_ENVIRONMENT: environment,
      VIEW_TALLY: tally,
      EMAIL: {
        async send(message: SentMessage) {
          sent.push(message);
        },
      },
    });
    const answers = async () => (await tally.today()).answers;
    return { env, sent, subjects: () => sent.map((m) => m.subject), answers };
  }

  // The relay's task queues the notice while it runs, so the list grows as it drains.
  async function settle(ctx: ReturnType<typeof makeCtx>) {
    for (let i = 0; i < ctx._promises.length; i++) await ctx._promises[i];
  }

  // A sandbox run that answers only once `release` is called.
  function heldSandbox() {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const doFetch = async () => {
      await gate;
      return new Response(
        JSON.stringify({
          scorecard: { tool: { name: 'ouch', binary: 'ouch', version: '0.5.0' }, badge: { score_pct: 71 } },
          anc_version: ANC_VERSION,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    return { doFetch, release: () => release() };
  }

  const WEB_POST = { target: 'anc.dev', turnstile_token: 'x' };
  const CLI_POST = { target: 'cargo binstall ouch', turnstile_token: 'x' };

  // The headers the audit page's own fetch carries, which the surface rule reads.
  function fromAuditPage(request: Request): Request {
    request.headers.set('origin', 'https://anc.dev');
    request.headers.set('sec-fetch-site', 'same-origin');
    return request;
  }
  const STREAM = { accept: 'application/x-ndjson' };
  const FRESH_WEB = /^anc\.dev audit: anc\.dev \d+% \(website, API, fresh\)$/;

  test('an admitted website run answered as one JSON body sends one email', async () => {
    const { env, sent, subjects } = notifying();
    const { res, ctx } = await call(post(WEB_POST), env);
    expect(res.status).toBe(200);
    await settle(ctx);
    expect(subjects()).toEqual([expect.stringMatching(FRESH_WEB)]);
    expect(sent[0]?.text).toContain('\nscorecard: https://anc.dev/score/anc.dev\n');
    expect(sent[0]?.text).toContain('\nsurface: API (POST /api/score)\n');
  });

  test('a run started from the audit page is tagged webapp and says so on the surface line', async () => {
    const { env, sent, subjects } = notifying();
    const { ctx } = await call(fromAuditPage(post(WEB_POST)), env);
    await settle(ctx);
    expect(subjects()).toEqual([expect.stringMatching(/\(website, webapp, fresh\)$/)]);
    expect(sent[0]?.text).toContain('\nsurface: webapp (POST /api/score)\n');
  });

  test('an admitted website run read as a stream sends one email once the run ends', async () => {
    const { env, subjects } = notifying();
    const { res, ctx } = await call(post(WEB_POST, STREAM), env);
    const lines = await ndjson(res);
    await settle(ctx);
    expect(lines.at(-1)?.type).toBe('complete');
    expect(subjects()).toEqual([expect.stringMatching(FRESH_WEB)]);
  });

  test('a second request that attaches to the run sends no second email', async () => {
    const sandbox = heldSandbox();
    const tracker = newTracker();
    const { env, subjects } = notifying({ tracker, doFetch: sandbox.doFetch });
    const first = await call(post(CLI_POST, STREAM), env);
    const second = await call(post(CLI_POST, STREAM), env);
    sandbox.release();
    const [a, b] = await Promise.all([ndjson(first.res), ndjson(second.res)]);
    await settle(first.ctx);
    await settle(second.ctx);
    expect(tracker.doCalls).toBe(1);
    expect(a.at(-1)?.type).toBe('complete');
    expect(b.at(-1)?.type).toBe('complete');
    expect(subjects()).toEqual(['anc.dev audit: cargo binstall ouch 71% (CLI, API, fresh)']);
  });

  test('a request that starts no run sends nothing', async () => {
    const { env, sent } = notifying({
      cacheContent: {
        [await webKeyFor('https://anc.dev/', SPEC_VERSION)]: WEB_RECORD('anc.dev'),
        [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD,
      },
    });
    const requests = [
      post(WEB_POST),
      post({ target: 'cargo binstall uncached' }),
      post({ target: 'ripgrep', turnstile_token: 'x' }),
      post(CLI_POST),
    ];
    const statuses: number[] = [];
    for (const request of requests) {
      const { res, ctx } = await call(request, env);
      statuses.push(res.status);
      await settle(ctx);
    }
    expect(statuses).toEqual([200, 403, 200, 200]);
    expect(sent).toEqual([]);
  });

  test('a CLI run whose discovery finds a cached scorecard sends one email marked cached', async () => {
    const tracker = newTracker();
    const { env, subjects } = notifying({
      tracker,
      cacheContent: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD },
    });
    // The read ahead of admission misses and the read after discovery hits.
    const bucket = env.SCORE_CACHE;
    const get = bucket.get.bind(bucket);
    let reads = 0;
    bucket.get = ((key: string) => (reads++ === 0 ? Promise.resolve(null) : get(key))) as R2Bucket['get'];
    const { res, ctx } = await call(post(CLI_POST), env);
    expect(res.status).toBe(200);
    await settle(ctx);
    expect(tracker.doCalls).toBe(0);
    expect(subjects()).toEqual(['anc.dev audit: cargo binstall ouch 71% (CLI, API, cached)']);
  });

  test('a run that bounces after admission sends one email naming the error', async () => {
    const { env, subjects } = notifying();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = stubFetch(() => new Response('', { status: 404 }));
    try {
      const { res, ctx } = await call(
        post({ target: 'https://github.com/brettdavies/no-such-repo', turnstile_token: 'x' }),
        env,
      );
      expect(res.status).toBe(404);
      await settle(ctx);
    } finally {
      globalThis.fetch = originalFetch;
    }
    expect(subjects()).toEqual([expect.stringContaining('ended bounce: github_repo_not_accessible (CLI, API)')]);
  });

  test('a stream reader that leaves early still gets one email sent when the run ends', async () => {
    const sandbox = heldSandbox();
    const { env, subjects } = notifying({ doFetch: sandbox.doFetch });
    const leaving = new AbortController();
    const { res, ctx } = await call(new Request(post(CLI_POST, STREAM), { signal: leaving.signal }), env);
    const reader = res.body?.getReader();
    await reader?.read();
    leaving.abort();
    await reader?.cancel().catch(() => {});
    expect(subjects()).toEqual([]);
    sandbox.release();
    await settle(ctx);
    expect(subjects()).toEqual(['anc.dev audit: cargo binstall ouch 71% (CLI, API, fresh)']);
  });

  test('a run whose engine throws sends the failure alert and one audit email', async () => {
    resetWebAuditRegistryCacheForTests();
    const { env, subjects } = notifying();
    const assets = env.ASSETS;
    env.ASSETS = {
      fetch: async (request: Request) =>
        new URL(request.url).pathname === '/_internal/web-audit-registry.json'
          ? new Response('boom', { status: 500 })
          : assets.fetch(request),
    } as unknown as Fetcher;
    try {
      const { res, ctx } = await call(post(WEB_POST), env);
      expect(res.status).toBe(502);
      await settle(ctx);
    } finally {
      resetWebAuditRegistryCacheForTests();
    }
    expect(subjects().sort()).toEqual([
      'anc.dev audit: anc.dev ended error: unreachable (website, API)',
      'web-audit stream task failed (production)',
    ]);
  });

  test('the same admitted run on staging sends nothing', async () => {
    const { env, sent } = notifying({}, 'staging');
    const { res, ctx } = await call(post(WEB_POST), env);
    expect(res.status).toBe(200);
    await settle(ctx);
    expect(sent).toEqual([]);
  });

  describe('answers counted for the digest', () => {
    async function status(env: ReturnType<typeof notifying>['env'], request: Request) {
      const { res, ctx } = await call(request, env);
      await settle(ctx);
      return res.status;
    }

    const webKey = () => webKeyFor('https://anc.dev/', SPEC_VERSION);

    test('a website scorecard served from the cache counts one website API answer and sends no email', async () => {
      const { env, sent, answers } = notifying({ cacheContent: { [await webKey()]: WEB_RECORD('anc.dev') } });
      expect(await status(env, post(WEB_POST))).toBe(200);
      expect(await answers()).toEqual([{ lane: 'web', surface: 'api', count: 1 }]);
      expect(sent).toEqual([]);
    });

    test('the same cached answer counts under webapp with the audit page headers and under api without them', async () => {
      const { env, answers } = notifying({ cacheContent: { [await webKey()]: WEB_RECORD('anc.dev') } });
      expect(await status(env, fromAuditPage(post(WEB_POST)))).toBe(200);
      expect(await answers()).toEqual([{ lane: 'web', surface: 'webapp', count: 1 }]);
      expect(await status(env, post(WEB_POST))).toBe(200);
      expect(await answers()).toEqual([
        { lane: 'web', surface: 'api', count: 1 },
        { lane: 'web', surface: 'webapp', count: 1 },
      ]);
    });

    test('a registry hit and a CLI cache hit each count one CLI API answer', async () => {
      const { env, answers } = notifying({ cacheContent: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD } });
      expect(await status(env, post({ target: 'ripgrep', turnstile_token: 'x' }))).toBe(200);
      expect(await status(env, post(CLI_POST))).toBe(200);
      expect(await answers()).toEqual([{ lane: 'cli', surface: 'api', count: 2 }]);
    });

    test('a stale scorecard served while website audits are off counts one answer', async () => {
      const scored_at = new Date(Date.now() - WEB_AUDIT_STALE_AFTER_MS - 60_000).toISOString();
      const { env, answers } = notifying({
        webKill: true,
        cacheContent: { [await webKey()]: { ...WEB_RECORD('anc.dev'), scored_at } },
      });
      expect(await status(env, post(WEB_POST))).toBe(200);
      expect(await answers()).toEqual([{ lane: 'web', surface: 'api', count: 1 }]);
    });

    test('a request that attaches to a run in flight counts one answer', async () => {
      const sandbox = heldSandbox();
      const { env, answers } = notifying({ doFetch: sandbox.doFetch });
      const first = await call(post(CLI_POST, STREAM), env);
      const second = await call(fromAuditPage(post(CLI_POST, STREAM)), env);
      sandbox.release();
      await Promise.all([ndjson(first.res), ndjson(second.res)]);
      await settle(first.ctx);
      await settle(second.ctx);
      expect(await answers()).toEqual([{ lane: 'cli', surface: 'webapp', count: 1 }]);
    });

    test('a fresh run, a tokenless request and a listing change count nothing', async () => {
      const listed = {
        ...WEB_RECORD('anc.dev'),
        scorecard: { ...WEB_RECORD('anc.dev').scorecard, public_listing: true },
      };
      const { env, answers } = notifying({ cacheContent: { [await webKey()]: listed } });
      expect(await status(env, post(CLI_POST))).toBe(200);
      expect(await status(env, post({ target: 'cargo binstall uncached' }))).toBe(403);
      expect(await status(env, post({ ...WEB_POST, public_listing: false }))).toBe(200);
      expect(await answers()).toEqual([]);
    });

    test('a run whose discovery finds a cached scorecard counts nothing', async () => {
      const { env, answers } = notifying({ cacheContent: { [cliKeyFor('ouch', SPEC_VERSION)]: CLI_RECORD } });
      // The read ahead of admission misses and the read after discovery hits.
      const bucket = env.SCORE_CACHE;
      const get = bucket.get.bind(bucket);
      let reads = 0;
      bucket.get = ((key: string) => (reads++ === 0 ? Promise.resolve(null) : get(key))) as R2Bucket['get'];
      expect(await status(env, post(CLI_POST))).toBe(200);
      expect(await answers()).toEqual([]);
    });
  });
});

describe('POST /api/score: a curated website is always listed', () => {
  const KEY = () => webKeyFor('https://anc.dev/', SPEC_VERSION);

  const STALE = WEB_AUDIT_STALE_AFTER_MS * 2;

  // A record scored `ageMs` ago; the default is inside the freshness window.
  function saved(listing: boolean, ageMs = 1_000) {
    const record = WEB_RECORD('anc.dev');
    return {
      ...record,
      scored_at: new Date(Date.now() - ageMs).toISOString(),
      scorecard: { ...record.scorecard, public_listing: listing },
    };
  }

  // One POST for anc.dev over `record`, with the domain's flip budget already spent.
  async function auditCurated(record: unknown, body: Record<string, unknown>) {
    const hour = Math.floor(Date.now() / 3_600_000);
    const flips = `web_audit_flip:${await sha256Hex('anc.dev')}:`;
    const tracker = newTracker();
    const env = makeEnv({
      tracker,
      curated: ['anc.dev'],
      cacheContent: record === null ? {} : { [await KEY()]: record },
      kvSeed: { [`${flips}${hour}`]: '5', [`${flips}${hour + 1}`]: '5' },
    });
    const { res, ctx } = await call(post({ target: 'anc.dev', turnstile_token: 'x', ...body }), env);
    await Promise.all(ctx._promises);
    const object = await env.SCORE_CACHE.get(await KEY());
    const stored = (await object?.json()) as { scorecard: { public_listing?: boolean } } | undefined;
    return {
      status: res.status,
      answered: ((await res.json()) as { scorecard?: { public_listing?: boolean } }).scorecard?.public_listing,
      stored: stored?.scorecard.public_listing,
      flipPuts: tracker.kvPuts.filter((key) => key.startsWith(flips)),
    };
  }

  const listed = { status: 200, answered: true, stored: true, flipPuts: [] };

  test('an unlist request on a fresh listed record changes nothing and spends no flip budget', async () => {
    expect(await auditCurated(saved(true), { public_listing: false })).toEqual(listed);
  });

  test('an unlist request on a fresh unlisted record lists it', async () => {
    expect(await auditCurated(saved(false), { public_listing: false })).toEqual(listed);
  });

  test('a first audit that asks to stay unlisted saves the site listed', async () => {
    expect(await auditCurated(null, { public_listing: false })).toEqual(listed);
  });

  test('a re-audit that asks to unlist saves the site listed', async () => {
    expect(await auditCurated(saved(true, STALE), { public_listing: false })).toEqual(listed);
  });

  test('a re-audit with no choice saves a record that said unlisted as listed', async () => {
    expect(await auditCurated(saved(false, STALE), {})).toEqual(listed);
  });

  test('a saved record that says unlisted is answered as listed', async () => {
    expect(await auditCurated(saved(false), {})).toEqual({ ...listed, stored: false });
  });

  test('a run that follows nothing takes an unlist request instead of refusing it', async () => {
    expect(await auditCurated(saved(true), { public_listing: false, follow_declarations: false })).toEqual(listed);
  });
});
