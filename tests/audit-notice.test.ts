// The operator email for a visitor-started audit: which runs send one, what
// it says, and what the daily cap does. These call the notice module
// directly; the call sites are covered beside each surface's own suite.

import { beforeEach, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TerminalEvent } from '../src/shared/audit-events';
import { ALERT_SENDER_EMAIL, OPERATOR_CONTACT_EMAIL } from '../src/shared/operator-contact';
import { type AuditNotice, type AuditNoticeEnv, SMOKE_CLIENT_NAME, sendAuditNotice } from '../src/worker/audit/notice';
import { _resetIndexCache } from '../src/worker/score/core';
import { _resetKillSwitchCache } from '../src/worker/score/kill-switch';
import { call, makeEnv, post, REPO_ROOT } from './helpers/audit-api-env';
import { withLogCapture } from './helpers/log-capture';
import type { SentMessage } from './helpers/notify-fakes';

const NOW = new Date('2026-12-10T19:00:00.000Z');
const DAY_KEY = 'audit_notice:2026-12-10';

type CompleteTerminal = Extract<TerminalEvent, { type: 'complete' }>;

function complete(overrides: Partial<CompleteTerminal> = {}): CompleteTerminal {
  return {
    type: 'complete',
    kind: 'web',
    tier: 'live',
    target: 'example.com',
    scorecard_url: 'https://anc.dev/score/example.com',
    markdown_url: 'https://anc.dev/score/example.com/md',
    json_url: 'https://anc.dev/score/example.com/json',
    freshness: { cached: false, scored_at: NOW.toISOString(), refresh_after: null },
    spec_version: '0.5.0',
    scorecard: {},
    score_pct: 72,
    ...overrides,
  };
}

function setup(
  opts: {
    count?: string;
    environment?: string;
    email?: boolean;
    sendThrows?: boolean;
    readThrows?: boolean;
    writeThrows?: boolean;
    /** KV refuses a second write to one key inside a second. */
    oneWrite?: boolean;
  } = {},
) {
  const sent: SentMessage[] = [];
  const store = new Map<string, string>(opts.count === undefined ? [] : [[DAY_KEY, opts.count]]);
  const puts: Array<{ key: string; value: string; ttl: number | undefined }> = [];
  const env: AuditNoticeEnv = {
    TELEMETRY_ENVIRONMENT: opts.environment ?? 'production',
    SCORE_KV: {
      async get(key: string) {
        if (opts.readThrows) throw new Error('kv read refused');
        return store.get(key) ?? null;
      },
      async put(key: string, value: string, options?: { expirationTtl?: number }) {
        if (opts.writeThrows) throw new Error('kv write refused');
        if (opts.oneWrite && puts.length > 0) throw new Error('KV PUT failed: 429 Too Many Requests');
        puts.push({ key, value, ttl: options?.expirationTtl });
        store.set(key, value);
      },
    } as unknown as KVNamespace,
    ...(opts.email === false
      ? {}
      : {
          EMAIL: {
            async send(message: SentMessage) {
              if (opts.sendThrows) throw new Error('email refused');
              sent.push(message);
            },
          },
        }),
  };
  return { env, sent, store, puts };
}

function notice(overrides: Partial<AuditNotice> = {}): AuditNotice {
  return {
    lane: 'web',
    surface: 'form',
    target: 'example.com',
    client: { derived: { clientClass: 'browser', agentName: null }, declared: null },
    terminal: complete(),
    ...overrides,
  };
}

function declaredAs(declared: string | null): AuditNotice['client'] {
  return { derived: { clientClass: 'cli-client', agentName: 'curl' }, declared };
}

async function run(env: AuditNoticeEnv, overrides: Partial<AuditNotice> = {}) {
  const { records } = await withLogCapture(() => sendAuditNotice(env, notice(overrides), NOW));
  return records.map((r) => r.record).filter((r) => r.scope === 'notify.audit-run');
}

describe('audit notice: what one email says', () => {
  test('a complete fresh website run on production sends one email naming it', async () => {
    const { env, sent, puts } = setup();
    const records = await run(env);
    expect(sent).toEqual([
      {
        from: ALERT_SENDER_EMAIL,
        to: OPERATOR_CONTACT_EMAIL,
        subject: 'anc.dev audit: example.com 72% (website, form, fresh)',
        text: [
          'target: example.com',
          'kind: website',
          'score: 72%',
          'result: fresh, saved',
          'outcome: complete',
          'surface: audit form (POST /api/score)',
          'client: browser',
          'declared client: not declared',
          'scorecard: https://anc.dev/score/example.com',
          'finished: 2026-12-10T19:00:00.000Z',
          '1 of 100 audit emails today (UTC)',
          'environment: production',
        ].join('\n'),
      },
    ]);
    expect(records).toEqual([
      {
        scope: 'notify.audit-run',
        lane: 'web',
        surface: 'form',
        target: 'example.com',
        result: 'fresh',
        outcome: 'sent',
        day_count: 1,
      },
    ]);
    expect(puts).toEqual([{ key: DAY_KEY, value: '1', ttl: 172800 }]);
  });

  test('a declared client name is quoted beside the derived client', async () => {
    const { env, sent } = setup();
    await run(env, { client: declaredAs('claude-code') });
    expect(sent[0]?.text).toContain('\nclient: cli-client (curl)\ndeclared client: "claude-code"\n');
  });

  test('a request with no declared name says so and still names the derived client', async () => {
    const { env, sent } = setup();
    await run(env, { client: declaredAs(null) });
    expect(sent[0]?.text).toContain('\nclient: cli-client (curl)\ndeclared client: not declared\n');
  });

  test('a CLI result from the MCP tool that came from the cache is labeled cached', async () => {
    const { env, sent } = setup();
    await run(env, { lane: 'cli', surface: 'score_cli', terminal: complete({ kind: 'cli', tier: 'cache' }) });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com 72% (CLI, MCP, cached)');
    expect(sent[0]?.text).toContain('\nresult: cached, saved\n');
    expect(sent[0]?.text).toContain('\nsurface: MCP score_cli\n');
  });

  test('a run that returns a curated page is labeled fresh', async () => {
    const { env, sent } = setup();
    await run(env, { lane: 'cli', terminal: complete({ kind: 'cli', tier: 'registry' }) });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com 72% (CLI, form, fresh)');
  });

  test('a complete run without score_pct reads no score', async () => {
    const { env, sent } = setup();
    await run(env, { terminal: complete({ score_pct: undefined }) });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com no score (website, form, fresh)');
    expect(sent[0]?.text).toContain('\nscore: no score\n');
  });

  test('a complete run with null URLs reads not saved and names no scorecard', async () => {
    const { env, sent } = setup();
    await run(env, { terminal: complete({ scorecard_url: null, markdown_url: null, json_url: null }) });
    expect(sent[0]?.text).toContain('\nresult: fresh, not saved\n');
    expect(sent[0]?.text).not.toContain('\nscorecard:');
  });

  test('a run that ended in an error names the error code and carries no score', async () => {
    const { env, sent } = setup();
    const records = await run(env, {
      terminal: { type: 'error', error: { code: 'unreachable', message: 'engine text', cta: 'retry' } },
    });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com ended error: unreachable (website, form)');
    expect(sent[0]?.text).toContain('\nscore: no score\nresult: none\noutcome: error: unreachable\n');
    expect(sent[0]?.text).not.toContain('engine text');
    expect(records[0]).toMatchObject({ result: 'error: unreachable', outcome: 'sent' });
  });
});

describe('audit notice: free text stays on one line', () => {
  const lineCount = (text: string | undefined) => text?.split('\n').length;

  test('a client name with CR or LF and a target with a line feed are each written as one line', async () => {
    const plain = setup();
    await run(plain.env, { client: declaredAs('plain') });
    const { env, sent } = setup();
    await run(env, { target: 'exa\nmple.com', client: declaredAs('evil\r\nBcc: x') });
    expect(sent[0]?.subject).not.toMatch(/[\r\n]/);
    expect(sent[0]?.text).not.toContain('\r');
    expect(lineCount(sent[0]?.text)).toBe(lineCount(plain.sent[0]?.text));
    expect(sent[0]?.text).toContain('target: example.com\n');
    expect(sent[0]?.text).toContain('\ndeclared client: "evilBcc: x"\n');
  });

  test('a line separator and a direction override are dropped from the client name', async () => {
    const { env, sent } = setup();
    await run(env, { client: declaredAs('one\u2028two\u202Ethree') });
    expect(sent[0]?.text).toContain('\ndeclared client: "onetwothree"\n');
    expect(`${sent[0]?.subject}${sent[0]?.text}`).not.toMatch(/[\u2028\u202E]/);
  });
});

describe('audit notice: which runs send', () => {
  test('staging sends nothing and counts nothing', async () => {
    const { env, sent, puts } = setup({ environment: 'staging' });
    const records = await run(env);
    expect(sent).toEqual([]);
    expect(puts).toEqual([]);
    expect(records[0]).toMatchObject({ outcome: 'skipped_environment', day_count: null });
  });

  test('the release smoke client sends nothing', async () => {
    const { env, sent, puts } = setup();
    const records = await run(env, { surface: 'score_cli', client: declaredAs(SMOKE_CLIENT_NAME) });
    expect(sent).toEqual([]);
    expect(puts).toEqual([]);
    expect(records[0]).toMatchObject({ outcome: 'skipped_site_run' });
  });

  test('without the EMAIL binding it records unprovisioned and writes no count', async () => {
    const { env, puts } = setup({ email: false });
    const records = await run(env);
    expect(puts).toEqual([]);
    expect(records[0]).toMatchObject({ outcome: 'unprovisioned', day_count: null });
  });
});

describe('audit notice: the daily cap', () => {
  test('the hundredth run of the day still sends its own email', async () => {
    const { env, sent, store } = setup({ count: '99' });
    const records = await run(env);
    expect(sent[0]?.text).toContain('\n100 of 100 audit emails today (UTC)\n');
    expect(store.get(DAY_KEY)).toBe('100');
    expect(records[0]).toMatchObject({ outcome: 'sent', day_count: 100 });
  });

  test('the run after the cap sends one cap-reached email instead', async () => {
    const { env, sent, store } = setup({ count: '100' });
    const records = await run(env);
    expect(sent.map((m) => m.subject)).toEqual(['anc.dev audit emails: daily cap of 100 reached']);
    expect(sent[0]?.text).not.toContain('example.com');
    expect(store.get(DAY_KEY)).toBe('101');
    expect(records[0]).toMatchObject({ outcome: 'cap_notice', day_count: 101 });
  });

  test('later runs send nothing and are still counted', async () => {
    const { env, sent, store } = setup({ count: '101' });
    const records = await run(env);
    expect(sent).toEqual([]);
    expect(store.get(DAY_KEY)).toBe('102');
    expect(records[0]).toMatchObject({ outcome: 'capped', day_count: 102 });
  });

  test('a counter that cannot be read sends nothing', async () => {
    const { env, sent } = setup({ readThrows: true });
    const records = await run(env);
    expect(sent).toEqual([]);
    expect(records[0]).toMatchObject({ outcome: 'counter_unavailable', day_count: null });
  });

  test('a counter write that fails sends nothing', async () => {
    const { env, sent } = setup({ writeThrows: true });
    const records = await run(env);
    expect(sent).toEqual([]);
    expect(records[0]).toMatchObject({ outcome: 'counter_unavailable', day_count: null });
  });

  test('runs that end together send only the email whose count was written', async () => {
    const { env, sent, store } = setup({ oneWrite: true });
    const { records } = await withLogCapture(() =>
      Promise.all(Array.from({ length: 30 }, () => sendAuditNotice(env, notice(), NOW))),
    );
    expect(sent).toHaveLength(1);
    expect(store.get(DAY_KEY)).toBe('1');
    const outcomes = records.map((r) => r.record).filter((r) => r.scope === 'notify.audit-run');
    expect(outcomes.filter((r) => r.outcome === 'sent')).toHaveLength(1);
    expect(outcomes.filter((r) => r.outcome === 'counter_unavailable')).toHaveLength(29);
  });

  test('a send that throws is recorded, counted, and does not reject', async () => {
    const { env, store } = setup({ sendThrows: true });
    const records = await run(env);
    expect(records[0]).toMatchObject({ outcome: 'send_failed', day_count: 1 });
    expect(store.get(DAY_KEY)).toBe('1');
  });
});

// The notice takes a derived client rather than a request, so this goes
// through the endpoint with the values a real request would carry.
describe('audit notice: nothing that identifies the visitor', () => {
  beforeEach(() => {
    _resetIndexCache();
    _resetKillSwitchCache();
  });

  test('the email and the record carry no address, User-Agent, or session cookie', async () => {
    const address = '203.0.113.9';
    const userAgent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 DistinctiveAgent/9.9 Chrome/130.0';
    const session = 'distinctive-session-value';
    const sent: SentMessage[] = [];
    const env = Object.assign(makeEnv(), {
      TELEMETRY_ENVIRONMENT: 'production',
      EMAIL: {
        async send(message: SentMessage) {
          sent.push(message);
        },
      },
    });
    const request = post(
      { target: 'cargo binstall ouch', turnstile_token: 'x' },
      { ip: address, cookie: `__Host-anc-session=${session}` },
    );
    request.headers.set('user-agent', userAgent);
    const { records } = await withLogCapture(async () => {
      const { ctx } = await call(request, env);
      for (let i = 0; i < ctx._promises.length; i++) await ctx._promises[i];
    });
    const record = records.map((r) => r.record).find((r) => r.scope === 'notify.audit-run');
    expect(sent).toHaveLength(1);
    expect(record).toMatchObject({ outcome: 'sent' });
    const written = `${sent[0]?.subject}\n${sent[0]?.text}\n${JSON.stringify(record)}`;
    for (const value of [address, 'DistinctiveAgent', session]) expect(written).not.toContain(value);
  });
});

describe('audit notice: the release smoke', () => {
  test('its live score_cli call declares the client name the notice skips', async () => {
    const script = await readFile(join(REPO_ROOT, 'scripts', 'release', 'mcp-smoke.sh'), 'utf8');
    const body = script.slice(script.indexOf('do_score_cli_call() {'));
    const payload = body.slice(0, body.indexOf('\n}')).match(/-d "(\{.*\})" \\\n/)?.[1];
    // The shell fills each variable at run time; a 0 in each place still parses.
    const json = (payload ?? 'null').replaceAll('\\"', '"').replace(/\$\{\w+\}/g, '0');
    const request = JSON.parse(json) as { params: { clientInfo?: { name?: string } } };
    expect(request.params.clientInfo?.name).toBe(SMOKE_CLIENT_NAME);
  });
});
