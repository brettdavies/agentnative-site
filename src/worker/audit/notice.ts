// The operator email for one audit a visitor started. The three places a run
// ends send it: the POST /api/score relay, score_cli's own run, and
// audit_website's. Only production sends, the release smoke's run sends
// nothing, and a per-UTC-day count in SCORE_KV caps the volume. The message
// names the target, the result, and the client the site derives for every
// request; it carries no address, User-Agent, session, or request header.

import type { TerminalEvent } from '../../shared/audit-events';
import { API_SCORE_PATH, type Lane } from '../../shared/audit-routes';
import { type NotifyEnv, sendOperatorEmail } from '../notify';
import type { ClientClassification } from '../telemetry/client-class';
import { emitLog } from '../telemetry/log';

/** The MCP client name the release smoke declares on its live audit, so that run sends no email. */
export const SMOKE_CLIENT_NAME = 'anc-mcp-smoke';

const DAILY_CAP = 100;

// Two days, so a day's count is still readable the morning after.
const COUNT_TTL_SECONDS = 48 * 60 * 60;

// Control, format, line separator, and paragraph separator characters. Without
// them a request's free text stays on its own line of the message.
const UNPRINTABLE = /[\p{C}\p{Zl}\p{Zp}]/gu;

export type AuditNoticeEnv = NotifyEnv & { TELEMETRY_ENVIRONMENT?: string };

export type AuditNotice = {
  lane: Lane;
  surface: 'form' | 'score_cli' | 'audit_website';
  /** The target as the request named it. */
  target: string;
  /** `declared` is the name an MCP client gave itself, or null when the request carried none. */
  client: { derived: ClientClassification; declared: string | null };
  terminal: TerminalEvent;
};

/** What a surface knows about its caller, and how it runs work behind its response. */
export type AuditNoticeCaller = {
  client: AuditNotice['client'];
  waitUntil(task: Promise<unknown>): void;
};

type NoticeOutcome =
  | 'sent'
  | 'send_failed'
  | 'cap_notice'
  | 'capped'
  | 'counter_unavailable'
  | 'unprovisioned'
  | 'skipped_environment'
  | 'skipped_site_run';

type Delivery = { outcome: NoticeOutcome; dayCount: number | null };

const oneLine = (text: string): string => text.replace(UNPRINTABLE, '');

function runOutcome(terminal: TerminalEvent): string {
  if (terminal.type === 'complete' || terminal.type === 'incomplete') return terminal.type;
  return `${terminal.type}: ${terminal.error.code}`;
}

// A run that lands on a curated tool's page comes back at the registry tier,
// so only the cache tier reads as cached.
function freshness(terminal: Extract<TerminalEvent, { type: 'complete' }>): 'fresh' | 'cached' {
  return terminal.tier === 'cache' ? 'cached' : 'fresh';
}

function auditEmail(notice: AuditNotice, finishedAt: Date, dayCount: number) {
  const { terminal, surface } = notice;
  const complete = terminal.type === 'complete' ? terminal : null;
  const result = complete ? freshness(complete) : null;
  const score = complete?.score_pct === undefined ? 'no score' : `${complete.score_pct}%`;
  const target = oneLine(notice.target);
  const kind = notice.lane === 'web' ? 'website' : 'CLI';
  const headline = complete ? score : `ended ${runOutcome(terminal)}`;
  const tags = [kind, surface === 'form' ? 'form' : 'MCP', ...(result ? [result] : [])];
  const { derived, declared } = notice.client;
  const agent = derived.agentName ? ` (${oneLine(derived.agentName)})` : '';
  const url = complete?.scorecard_url;
  return {
    subject: `anc.dev audit: ${target} ${headline} (${tags.join(', ')})`,
    text: [
      `target: ${target}`,
      `kind: ${kind}`,
      `score: ${score}`,
      `result: ${result ? `${result}, ${url ? 'saved' : 'not saved'}` : 'none'}`,
      `outcome: ${runOutcome(terminal)}`,
      `surface: ${surface === 'form' ? `audit form (POST ${API_SCORE_PATH})` : `MCP ${surface}`}`,
      `client: ${derived.clientClass}${agent}`,
      `declared client: ${declared === null ? 'not declared' : `"${oneLine(declared)}"`}`,
      ...(url ? [`scorecard: ${url}`] : []),
      `finished: ${finishedAt.toISOString()}`,
      `${dayCount} of ${DAILY_CAP} audit emails today (UTC)`,
      'environment: production',
    ].join('\n'),
  };
}

const CAP_EMAIL = {
  subject: `anc.dev audit emails: daily cap of ${DAILY_CAP} reached`,
  text: [
    `The daily cap of ${DAILY_CAP} audit emails is reached.`,
    'No more audit emails are sent until the next UTC day.',
    'environment: production',
  ].join('\n'),
};

async function deliver(env: AuditNoticeEnv, notice: AuditNotice, finishedAt: Date): Promise<Delivery> {
  const uncounted = (outcome: NoticeOutcome): Delivery => ({ outcome, dayCount: null });
  if (env.TELEMETRY_ENVIRONMENT !== 'production') return uncounted('skipped_environment');
  if (notice.client.declared === SMOKE_CLIENT_NAME) return uncounted('skipped_site_run');
  if (!env.EMAIL) return uncounted('unprovisioned');
  const kv = env.SCORE_KV;
  if (!kv) return uncounted('counter_unavailable');
  const key = `audit_notice:${finishedAt.toISOString().slice(0, 10)}`;
  let before: number;
  try {
    before = Number(await kv.get(key)) || 0;
  } catch {
    return uncounted('counter_unavailable');
  }
  const dayCount = before + 1;
  try {
    await kv.put(key, String(dayCount), { expirationTtl: COUNT_TTL_SECONDS });
  } catch {
    // KV refuses a second write to one key inside a second. Sending only after
    // the write lands keeps runs that end together from all sending on one
    // reading of the count.
    return uncounted('counter_unavailable');
  }
  let outcome: NoticeOutcome = 'capped';
  if (before < DAILY_CAP) {
    outcome = await sendOperatorEmail(env, { key: 'audit-notice', ...auditEmail(notice, finishedAt, dayCount) });
  } else if (before === DAILY_CAP) {
    const sent = await sendOperatorEmail(env, { key: 'audit-notice-cap', ...CAP_EMAIL });
    outcome = sent === 'sent' ? 'cap_notice' : sent;
  }
  return { outcome, dayCount };
}

/** Email the operator about one finished run and record what happened. Never rejects. */
export async function sendAuditNotice(env: AuditNoticeEnv, notice: AuditNotice, now = new Date()): Promise<void> {
  const { terminal } = notice;
  const { outcome, dayCount } = await deliver(env, notice, now);
  emitLog(
    { scope: 'notify.audit-run' },
    {
      lane: notice.lane,
      surface: notice.surface,
      target: oneLine(notice.target),
      result: terminal.type === 'complete' ? freshness(terminal) : runOutcome(terminal),
      outcome,
      day_count: dayCount,
    },
  );
}

/** Send a run's notice behind the caller's response; without a caller there is none. */
export function queueAuditNotice(
  env: AuditNoticeEnv,
  caller: AuditNoticeCaller | undefined,
  run: Omit<AuditNotice, 'client'>,
): void {
  try {
    caller?.waitUntil(sendAuditNotice(env, { ...run, client: caller.client }));
  } catch {
    // Callers run this inside a `finally`, where a throw would replace the run's result.
  }
}
