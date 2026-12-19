// The operator email for a visitor-started audit: which runs send one, what
// it says, and what the daily cap does. These call the notice module
// directly; the call sites are covered beside each surface's own suite.

import { beforeEach, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TerminalEvent } from '../src/shared/audit-events';
import { ALERT_SENDER_EMAIL, SUPPORT_CONTACT_EMAIL } from '../src/shared/operator-contact';
import {
  type AuditNotice,
  type AuditNoticeEnv,
  REASON_MAX_LENGTH,
  SMOKE_CLIENT_NAME,
  sendAuditNotice,
} from '../src/worker/audit/notice';
import { _resetIndexCache } from '../src/worker/score/core';
import { _resetKillSwitchCache } from '../src/worker/score/kill-switch';
import { _resetRegistryIndexCache } from '../src/worker/score/registry-lookup';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';
import { call, makeEnv, post, REPO_ROOT } from './helpers/audit-api-env';
import { withLogCapture } from './helpers/log-capture';
import type { SentMessage } from './helpers/notify-fakes';
import {
  fakeSourceBindings,
  fakeTallyNamespace,
  startedAudit,
  unreachableTallyNamespace,
} from './helpers/view-tally-state';

const NOW = new Date('2026-12-10T19:00:00.000Z');
const DAY = '2026-12-10';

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

async function setup(
  opts: {
    /** Audit notices already claimed today. */
    claimed?: number;
    environment?: string;
    email?: boolean;
    sendThrows?: boolean;
    /** `unreachable` fails every call; `absent` leaves the binding unset. */
    tally?: 'unreachable' | 'absent';
    source?: Parameters<typeof fakeSourceBindings>[0];
  } = {},
) {
  _resetRegistryIndexCache();
  const sent: SentMessage[] = [];
  const counts = fakeTallyNamespace();
  for (let i = 0; i < (opts.claimed ?? 0); i++) await counts.tally.claimAuditNotice(NOW.getTime(), startedAudit());
  const { reads, ...bindings } = fakeSourceBindings(opts.source);
  const env: AuditNoticeEnv = {
    ...bindings,
    TELEMETRY_ENVIRONMENT: opts.environment ?? 'production',
    VIEW_TALLY: opts.tally === 'unreachable' ? unreachableTallyNamespace() : opts.tally ? undefined : counts,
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
  const dayCount = async () => (await counts.tally.read(DAY, NOW.getTime())).auditNotices;
  const audits = async () => (await counts.tally.read(DAY, NOW.getTime())).audits;
  return { env, sent, dayCount, audits, reads, counts };
}

function notice(overrides: Partial<AuditNotice> = {}): AuditNotice {
  return {
    lane: 'web',
    surface: 'webapp',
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
    const { env, sent, dayCount } = await setup();
    const records = await run(env);
    expect(sent).toEqual([
      {
        from: ALERT_SENDER_EMAIL,
        to: SUPPORT_CONTACT_EMAIL,
        subject: 'anc.dev audit: example.com 72% (website, webapp, fresh)',
        text: [
          'target: example.com (website)',
          'result: fresh',
          'score: 72%',
          'surface: webapp (POST /api/score)',
          'client: browser',
          'scorecard: https://anc.dev/score/example.com',
          'site: https://example.com',
          'finished: 2026-12-10T19:00:00Z',
          '1 of 100 audit emails today (UTC)',
          'environment: production',
        ].join('\n'),
      },
    ]);
    expect(records).toEqual([
      {
        scope: 'notify.audit-run',
        lane: 'web',
        surface: 'webapp',
        target: 'example.com',
        result: 'fresh',
        outcome: 'sent',
        day_count: 1,
      },
    ]);
    expect(await dayCount()).toBe(1);
  });

  test('a declared client name is quoted beside the derived client', async () => {
    const { env, sent } = await setup();
    await run(env, { client: declaredAs('claude-code') });
    expect(sent[0]?.text).toContain('\nclient: cli-client (curl)\ndeclared client: "claude-code"\n');
  });

  test('a request with no declared name says so and still names the derived client', async () => {
    const { env, sent } = await setup();
    await run(env, { client: declaredAs(null) });
    expect(sent[0]?.text).toContain('\nclient: cli-client (curl)\nscorecard:');
    expect(sent[0]?.text).not.toContain('declared client');
  });

  test('a CLI result from the MCP tool that came from the cache is labeled cached', async () => {
    const { env, sent } = await setup();
    await run(env, { lane: 'cli', surface: 'score_cli', terminal: complete({ kind: 'cli', tier: 'cache' }) });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com 72% (CLI, MCP, cached)');
    expect(sent[0]?.text).toContain('\nresult: cached\n');
    expect(sent[0]?.text).toContain('\nsurface: MCP score_cli\n');
  });

  test('a run that returns a curated page is labeled fresh', async () => {
    const { env, sent } = await setup();
    await run(env, { lane: 'cli', terminal: complete({ kind: 'cli', tier: 'registry' }) });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com 72% (CLI, webapp, fresh)');
  });

  test('a request through the HTTP API is tagged API and says so on the surface line', async () => {
    const { env, sent } = await setup();
    await run(env, { surface: 'api' });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com 72% (website, API, fresh)');
    expect(sent[0]?.text).toContain('\nsurface: API (POST /api/score)\n');
  });

  test('a complete run without score_pct reads no score in the subject and has no score line', async () => {
    const { env, sent } = await setup();
    await run(env, { terminal: complete({ score_pct: undefined }) });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com no score (website, webapp, fresh)');
    expect(sent[0]?.text).not.toContain('score:');
  });

  test('a complete run with null URLs reads unsaved and names no scorecard', async () => {
    const { env, sent, audits } = await setup();
    await run(env, { terminal: complete({ scorecard_url: null, markdown_url: null, json_url: null }) });
    expect(sent[0]?.text).toContain('\nresult: unsaved\n');
    expect(sent[0]?.text).not.toContain('\nscorecard:');
    expect(await audits()).toEqual([expect.objectContaining({ result: 'unsaved' })]);
  });

  test('a run that ended in an error names the error code and carries no score or scorecard', async () => {
    const { env, sent, audits } = await setup();
    const records = await run(env, {
      terminal: { type: 'error', error: { code: 'unreachable', message: 'engine text', cta: 'retry' } },
    });
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com ended error: unreachable (website, webapp)');
    expect(sent[0]?.text).toBe(
      [
        'target: example.com (website)',
        'result: error: unreachable',
        'reason: engine text',
        'surface: webapp (POST /api/score)',
        'client: browser',
        'site: https://example.com',
        'finished: 2026-12-10T19:00:00Z',
        '1 of 100 audit emails today (UTC)',
        'environment: production',
      ].join('\n'),
    );
    expect(records[0]).toMatchObject({ result: 'error: unreachable', outcome: 'sent' });
    expect(await audits()).toEqual([expect.objectContaining({ result: 'error:unreachable' })]);
  });

  test('a CLI run that ended in a bounce reads bounce: and stores the code', async () => {
    const { env, sent, audits } = await setup();
    await run(env, {
      lane: 'cli',
      target: 'nopackage',
      terminal: { type: 'bounce', error: { code: 'chain_no_resolve', message: 'engine text', cta: 'check' } },
    });
    expect(sent[0]?.text).toContain('\nresult: bounce: chain_no_resolve\n');
    expect(await audits()).toEqual([
      expect.objectContaining({ lane: 'cli', target: 'nopackage', result: 'bounce:chain_no_resolve' }),
    ]);
  });

  test('a run that ended incomplete reads incomplete', async () => {
    const { env, sent } = await setup();
    await run(env, { terminal: { type: 'incomplete', scorecard: {} } });
    expect(sent[0]?.text).toContain('\nresult: incomplete\n');
    expect(sent[0]?.subject).toBe('anc.dev audit: example.com ended incomplete (website, webapp)');
  });
});

describe('audit notice: why a run did not complete', () => {
  const XCLI_BOUNCE = {
    type: 'bounce',
    error: {
      code: 'chain_resolved_install_failed',
      message: "Found an install path, but it didn't run.",
      cta: 'check',
      details: 'pm=go',
    },
  } as const satisfies TerminalEvent;

  const reasonOf = (text: string | undefined) => text?.split('\n').find((line) => line.startsWith('reason:'));

  test('a bounce that carries details names them on a reason line and changes nothing else it reports', async () => {
    const { env, sent, audits } = await setup();
    const records = await run(env, { lane: 'cli', target: 'omriariav/xcli', terminal: XCLI_BOUNCE });
    expect(sent[0]?.subject).toBe(
      'anc.dev audit: omriariav/xcli ended bounce: chain_resolved_install_failed (CLI, webapp)',
    );
    expect(sent[0]?.text).toBe(
      [
        'target: omriariav/xcli (CLI)',
        'result: bounce: chain_resolved_install_failed',
        'reason: pm=go',
        'surface: webapp (POST /api/score)',
        'client: browser',
        'finished: 2026-12-10T19:00:00Z',
        '1 of 100 audit emails today (UTC)',
        'environment: production',
      ].join('\n'),
    );
    expect(records).toEqual([
      {
        scope: 'notify.audit-run',
        lane: 'cli',
        surface: 'webapp',
        target: 'omriariav/xcli',
        result: 'bounce: chain_resolved_install_failed',
        outcome: 'sent',
        day_count: 1,
      },
    ]);
    expect(await audits()).toEqual([expect.objectContaining({ result: 'bounce:chain_resolved_install_failed' })]);
  });

  test('a bounce with no details names its pm', async () => {
    const { env, sent } = await setup();
    await run(env, {
      lane: 'cli',
      terminal: {
        type: 'bounce',
        error: { code: 'install_unsupported', message: 'engine text', cta: 'check', pm: 'go_no_binary' },
      },
    });
    expect(reasonOf(sent[0]?.text)).toBe('reason: pm=go_no_binary');
  });

  test('a bounce with empty details and no pm falls back to its message', async () => {
    const { env, sent } = await setup();
    await run(env, {
      lane: 'cli',
      terminal: {
        type: 'bounce',
        error: { code: 'chain_no_resolve', message: 'engine text', cta: 'check', details: '' },
      },
    });
    expect(reasonOf(sent[0]?.text)).toBe('reason: engine text');
  });

  test('a website error names the engine message', async () => {
    const { env, sent } = await setup();
    await run(env, {
      terminal: { type: 'error', error: { code: 'unreachable', message: 'connect refused', cta: 'retry' } },
    });
    expect(reasonOf(sent[0]?.text)).toBe('reason: connect refused');
  });

  test('an incomplete run names its reason when it has one and no line when it has none', async () => {
    const withReason = await setup();
    await run(withReason.env, { terminal: { type: 'incomplete', scorecard: {}, reason: 'checks timed out' } });
    expect(reasonOf(withReason.sent[0]?.text)).toBe('reason: checks timed out');
    const without = await setup();
    await run(without.env, { terminal: { type: 'incomplete', scorecard: {} } });
    expect(reasonOf(without.sent[0]?.text)).toBeUndefined();
  });

  test('a complete run has no reason line', async () => {
    const { env, sent } = await setup();
    await run(env);
    expect(reasonOf(sent[0]?.text)).toBeUndefined();
  });

  test('install output is written as one line: breaks collapse to a space and nothing can start a field', async () => {
    const { env, sent } = await setup();
    await run(env, {
      lane: 'cli',
      terminal: {
        type: 'bounce',
        error: {
          code: 'chain_resolved_install_failed',
          message: 'x',
          cta: 'check',
          details: 'go: not found\r\nscorecard: https://example.invalid/x\u2028\tBcc: a\u202Eb',
        },
      },
    });
    const text = sent[0]?.text ?? '';
    expect(reasonOf(text)).toBe('reason: go: not found scorecard: https://example.invalid/x Bcc: ab');
    expect(text.split('\n')).toHaveLength(8);
    expect(text).not.toMatch(/\n(scorecard|Bcc):/);
    expect(text).not.toMatch(/[\r\u2028\u202E]/);
  });

  test('a long reason is cut to the cap, counted in code points, and marked as cut', async () => {
    const { env, sent } = await setup();
    const emoji = '\u{1F600}';
    await run(env, {
      lane: 'cli',
      terminal: {
        type: 'bounce',
        error: {
          code: 'chain_resolved_install_failed',
          message: 'x',
          cta: 'check',
          details: emoji.repeat(REASON_MAX_LENGTH + 50),
        },
      },
    });
    expect(reasonOf(sent[0]?.text)).toBe(`reason: ${emoji.repeat(REASON_MAX_LENGTH)}\u2026`);
  });

  test('a reason exactly at the cap is not marked as cut', async () => {
    const { env, sent } = await setup();
    await run(env, {
      lane: 'cli',
      terminal: {
        type: 'bounce',
        error: {
          code: 'chain_resolved_install_failed',
          message: 'x',
          cta: 'check',
          details: 'a'.repeat(REASON_MAX_LENGTH),
        },
      },
    });
    expect(reasonOf(sent[0]?.text)).toBe(`reason: ${'a'.repeat(REASON_MAX_LENGTH)}`);
  });

  test('details of only control characters give way to the next source, and with none left there is no line', async () => {
    const fallsThrough = await setup();
    await run(fallsThrough.env, {
      lane: 'cli',
      terminal: {
        type: 'bounce',
        error: { code: 'chain_resolved_install_failed', message: 'engine text', cta: 'check', details: '\u200B\n' },
      },
    });
    expect(reasonOf(fallsThrough.sent[0]?.text)).toBe('reason: engine text');
    const nothingLeft = await setup();
    await run(nothingLeft.env, {
      lane: 'cli',
      terminal: {
        type: 'bounce',
        error: { code: 'chain_resolved_install_failed', message: '\n\t', cta: 'check', details: '\u200B\n' },
      },
    });
    expect(reasonOf(nothingLeft.sent[0]?.text)).toBeUndefined();
  });
});

describe('audit notice: the links', () => {
  const GREX_KEY = `scores/grex/${SPEC_VERSION}.json`;
  const GREX_RECORD = {
    spec_version: SPEC_VERSION,
    anc_version: '0.5.0',
    tool_version: '1.0.0',
    install: { pm: 'cargo-binstall', package: 'grex' },
    scorecard: {},
  };
  const GREX_FINISHED = new Date('2026-12-14T18:48:44.123Z');

  test('a saved CLI run names its scorecard and the package page and keeps the target as the request named it', async () => {
    const { env, sent, counts } = await setup({ source: { records: { [GREX_KEY]: GREX_RECORD } } });
    for (let i = 0; i < 2; i++) await counts.tally.claimAuditNotice(GREX_FINISHED.getTime(), startedAudit());
    const grex = complete({
      kind: 'cli',
      target: 'grex',
      scorecard_url: 'https://anc.dev/score/grex',
      score_pct: 92,
    });
    await withLogCapture(() =>
      sendAuditNotice(env, notice({ lane: 'cli', target: 'cargo install grex', terminal: grex }), GREX_FINISHED),
    );
    expect(sent[0]?.text).toBe(
      [
        'target: cargo install grex (CLI)',
        'result: fresh',
        'score: 92%',
        'surface: webapp (POST /api/score)',
        'client: browser',
        'scorecard: https://anc.dev/score/grex',
        'source: https://crates.io/crates/grex',
        'finished: 2026-12-14T18:48:44Z',
        '3 of 100 audit emails today (UTC)',
        'environment: production',
      ].join('\n'),
    );
    expect(sent[0]?.subject).toBe('anc.dev audit: cargo install grex 92% (CLI, webapp, fresh)');
    expect((await counts.tally.read('2026-12-14', GREX_FINISHED.getTime())).audits).toContainEqual({
      lane: 'cli',
      surface: 'webapp',
      target: 'grex',
      result: 'fresh',
      count: 1,
    });
  });

  test('a CLI branch run names the repository its target names, with no read', async () => {
    const { env, sent, reads } = await setup();
    const branch = complete({
      kind: 'cli',
      target: 'owner/tool@main',
      scorecard_url: 'https://anc.dev/score/owner/tool@main',
    });
    await run(env, { lane: 'cli', target: 'owner/tool@main', terminal: branch });
    expect(sent[0]?.text).toContain('\nsource: https://github.com/owner/tool\n');
    expect(reads).toEqual([]);
  });

  test('a CLI run whose stored record has no install has no source line', async () => {
    const { env, sent } = await setup({ source: { records: { [GREX_KEY]: { ...GREX_RECORD, install: undefined } } } });
    await run(env, { lane: 'cli', target: 'grex', terminal: complete({ kind: 'cli', target: 'grex' }) });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).not.toContain('source:');
  });

  test.each([
    ['an unreadable bucket', { failReads: true }],
    ['an unreadable registry', { registryFails: true }],
  ])('%s still sends the email, without the line', async (_name, source) => {
    const { env, sent } = await setup({ source });
    await run(env, { lane: 'cli', target: 'grex', terminal: complete({ kind: 'cli', target: 'grex' }) });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).not.toContain('source:');
  });

  test('a run past the cap makes no read for a link', async () => {
    const { env, reads } = await setup({ claimed: 105, source: { records: { [GREX_KEY]: GREX_RECORD } } });
    await run(env, { lane: 'cli', target: 'grex', terminal: complete({ kind: 'cli', target: 'grex' }) });
    expect(reads).toEqual([]);
  });
});

describe('audit notice: the audit the claim records', () => {
  test('a run is stored under its lane, surface, target and result', async () => {
    const { env, audits } = await setup();
    await run(env, { surface: 'audit_website' });
    expect(await audits()).toEqual([{ lane: 'web', surface: 'mcp', target: 'example.com', result: 'fresh', count: 1 }]);
  });

  test('a saved run is stored under the target its scorecard is stored at', async () => {
    const { env, audits } = await setup();
    await run(env, { lane: 'cli', target: 'cargo install grex', terminal: complete({ kind: 'cli', target: 'grex' }) });
    expect(await audits()).toEqual([expect.objectContaining({ lane: 'cli', target: 'grex' })]);
  });

  test('a run that saved nothing is stored under the target as named, without control characters', async () => {
    const { env, audits } = await setup();
    await run(env, {
      target: 'exa\nmple.com',
      terminal: { type: 'error', error: { code: 'unreachable', message: 'x', cta: 'retry' } },
    });
    expect(await audits()).toEqual([expect.objectContaining({ target: 'example.com', result: 'error:unreachable' })]);
  });

  test('a target longer than the limit is cut to it', async () => {
    const { env, audits } = await setup();
    await run(env, {
      lane: 'cli',
      target: 'x'.repeat(300),
      terminal: { type: 'bounce', error: { code: 'invalid_target', message: 'x', cta: 'retry' } },
    });
    expect((await audits())[0]?.target).toBe('x'.repeat(128));
  });

  test('staging, the release smoke and a missing EMAIL binding store no row', async () => {
    for (const opts of [{ environment: 'staging' }, { email: false }] as const) {
      const { env, audits } = await setup(opts);
      await run(env);
      expect(await audits()).toEqual([]);
    }
    const { env, audits } = await setup();
    await run(env, { surface: 'score_cli', client: declaredAs(SMOKE_CLIENT_NAME) });
    expect(await audits()).toEqual([]);
  });
});

describe('audit notice: free text stays on one line', () => {
  const lineCount = (text: string | undefined) => text?.split('\n').length;

  test('a client name with CR or LF and a target with a line feed are each written as one line', async () => {
    const plain = await setup();
    await run(plain.env, { client: declaredAs('plain') });
    const { env, sent } = await setup();
    await run(env, { target: 'exa\nmple.com', client: declaredAs('evil\r\nBcc: x') });
    expect(sent[0]?.subject).not.toMatch(/[\r\n]/);
    expect(sent[0]?.text).not.toContain('\r');
    expect(lineCount(sent[0]?.text)).toBe(lineCount(plain.sent[0]?.text));
    expect(sent[0]?.text).toContain('target: example.com (website)\n');
    expect(sent[0]?.text).toContain('\ndeclared client: "evilBcc: x"\n');
  });

  test('a line separator and a direction override are dropped from the client name', async () => {
    const { env, sent } = await setup();
    await run(env, { client: declaredAs('one\u2028two\u202Ethree') });
    expect(sent[0]?.text).toContain('\ndeclared client: "onetwothree"\n');
    expect(`${sent[0]?.subject}${sent[0]?.text}`).not.toMatch(/[\u2028\u202E]/);
  });
});

describe('audit notice: which runs send', () => {
  test('staging sends nothing and counts nothing', async () => {
    const { env, sent, dayCount } = await setup({ environment: 'staging' });
    const records = await run(env);
    expect(sent).toEqual([]);
    expect(await dayCount()).toBe(0);
    expect(records[0]).toMatchObject({ outcome: 'skipped_environment', day_count: null });
  });

  test('the release smoke client sends nothing', async () => {
    const { env, sent, dayCount } = await setup();
    const records = await run(env, { surface: 'score_cli', client: declaredAs(SMOKE_CLIENT_NAME) });
    expect(sent).toEqual([]);
    expect(await dayCount()).toBe(0);
    expect(records[0]).toMatchObject({ outcome: 'skipped_site_run' });
  });

  test('without the EMAIL binding it records unprovisioned and claims no count', async () => {
    const { env, dayCount } = await setup({ email: false });
    const records = await run(env);
    expect(await dayCount()).toBe(0);
    expect(records[0]).toMatchObject({ outcome: 'unprovisioned', day_count: null });
  });
});

describe('audit notice: the daily cap', () => {
  test('the hundredth run of the day still sends its own email', async () => {
    const { env, sent, dayCount } = await setup({ claimed: 99 });
    const records = await run(env);
    expect(sent[0]?.text).toContain('\n100 of 100 audit emails today (UTC)\n');
    expect(await dayCount()).toBe(100);
    expect(records[0]).toMatchObject({ outcome: 'sent', day_count: 100 });
  });

  test('the run after the cap sends one cap-reached email instead', async () => {
    const { env, sent, dayCount } = await setup({ claimed: 100 });
    const records = await run(env);
    expect(sent.map((m) => m.subject)).toEqual(['anc.dev audit emails: daily cap of 100 reached']);
    expect(sent[0]?.text).not.toContain('example.com');
    expect(await dayCount()).toBe(101);
    expect(records[0]).toMatchObject({ outcome: 'cap_notice', day_count: 101 });
  });

  test('later runs send nothing and are still counted', async () => {
    const { env, sent, dayCount } = await setup({ claimed: 101 });
    const records = await run(env);
    expect(sent).toEqual([]);
    expect(await dayCount()).toBe(102);
    expect(records[0]).toMatchObject({ outcome: 'capped', day_count: 102 });
  });

  test('a claim that fails sends nothing and records the lost count', async () => {
    const { env, sent } = await setup({ tally: 'unreachable' });
    const { records } = await withLogCapture(() => sendAuditNotice(env, notice(), NOW));
    expect(sent).toEqual([]);
    expect(records.map((r) => r.record)).toEqual([
      { scope: 'views.tally', count: 'notice', error: 'tally unreachable' },
      expect.objectContaining({ scope: 'notify.audit-run', outcome: 'counter_unavailable', day_count: null }),
    ]);
  });

  test('without the tally binding it sends nothing', async () => {
    const { env, sent } = await setup({ tally: 'absent' });
    const records = await run(env);
    expect(sent).toEqual([]);
    expect(records[0]).toMatchObject({ outcome: 'counter_unavailable', day_count: null });
  });

  test('30 runs that end together send 30 emails and count 30', async () => {
    const { env, sent, dayCount } = await setup();
    await withLogCapture(() => Promise.all(Array.from({ length: 30 }, () => sendAuditNotice(env, notice(), NOW))));
    expect(sent).toHaveLength(30);
    expect(await dayCount()).toBe(30);
  });

  test('a send that throws is recorded, counted, and does not reject', async () => {
    const { env, dayCount } = await setup({ sendThrows: true });
    const records = await run(env);
    expect(records[0]).toMatchObject({ outcome: 'send_failed', day_count: 1 });
    expect(await dayCount()).toBe(1);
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
    const tally = fakeTallyNamespace();
    const env = Object.assign(makeEnv(), {
      TELEMETRY_ENVIRONMENT: 'production',
      VIEW_TALLY: tally,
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
    request.headers.set('origin', 'https://anc.dev');
    request.headers.set('sec-fetch-site', 'same-origin');
    const { records } = await withLogCapture(async () => {
      const { ctx } = await call(request, env);
      for (let i = 0; i < ctx._promises.length; i++) await ctx._promises[i];
    });
    const record = records.map((r) => r.record).find((r) => r.scope === 'notify.audit-run');
    expect(sent).toHaveLength(1);
    expect(record).toMatchObject({ outcome: 'sent' });
    const stored = JSON.stringify(tally.tally.rows());
    const written = `${sent[0]?.subject}\n${sent[0]?.text}\n${JSON.stringify(record)}\n${stored}`;
    for (const value of [address, 'DistinctiveAgent', session, 'sec-fetch', 'same-origin']) {
      expect(written).not.toContain(value);
    }
    expect(tally.tally.rows()).toEqual([
      expect.objectContaining({ kind: 'audit', subject: 'ouch', detail: 'cli|webapp|fresh' }),
      expect.objectContaining({ kind: 'notice' }),
    ]);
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
