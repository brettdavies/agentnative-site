// The operator email for one audit a visitor started. The three places a run
// ends send it: the POST /api/score relay, score_cli's own run, and
// audit_website's. Only production sends, the release smoke's run sends
// nothing, and a per-UTC-day count in the view tally caps the volume. The
// claim that counts a run also records it for the daily digest. The message
// names the target, the result, why a run did not complete, and the client the
// site derives for every request; it carries no visitor address, User-Agent,
// session, or request header.

import type { TerminalEvent } from '../../shared/audit-events';
import { API_SCORE_PATH, type Lane, TARGET_MAX_LENGTH } from '../../shared/audit-routes';
import { type NotifyEnv, sendOperatorEmail } from '../notify';
import { type AuditSourceEnv, auditSourceLink } from '../telemetry/audit-source';
import type { ClientClassification } from '../telemetry/client-class';
import { emitLog } from '../telemetry/log';
import {
  type AnswerSurface,
  type AuditResult,
  isSavedResult,
  reportLostCount,
  type TallyEnv,
  viewTally,
} from '../telemetry/view-tally';

/** The MCP client name the release smoke declares on its live audit, so that run sends no email. */
export const SMOKE_CLIENT_NAME = 'anc-mcp-smoke';

export const DAILY_CAP = 100;

// An install's output reaches the reason line, and the sandbox keeps up to 500
// characters of it. This cap keeps one run's output from burying the fields
// below it in the email.
export const REASON_MAX_LENGTH = 200;

// Control, format, line separator, and paragraph separator characters. Without
// them a request's free text stays on its own line of the message.
const UNPRINTABLE = /[\p{C}\p{Zl}\p{Zp}]/gu;

export type AuditNoticeEnv = NotifyEnv & TallyEnv & AuditSourceEnv & { TELEMETRY_ENVIRONMENT?: string };

/** How each surface reads in the operator's emails. */
export const SURFACE_LABELS: Readonly<Record<AnswerSurface, string>> = { webapp: 'webapp', api: 'API', mcp: 'MCP' };

export type AuditNotice = {
  lane: Lane;
  surface: 'webapp' | 'api' | 'score_cli' | 'audit_website';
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

export const oneLine = (text: string): string => text.replace(UNPRINTABLE, '');

// A run that lands on a curated tool's page comes back at the registry tier,
// so only the cache tier reads as cached.
function freshness(terminal: Extract<TerminalEvent, { type: 'complete' }>): 'fresh' | 'cached' {
  return terminal.tier === 'cache' ? 'cached' : 'fresh';
}

function auditResult(terminal: TerminalEvent): AuditResult {
  if (terminal.type === 'complete') return terminal.scorecard_url ? freshness(terminal) : 'unsaved';
  if (terminal.type === 'incomplete') return 'incomplete';
  return `${terminal.type}:${terminal.error.code}`;
}

/** A result label as the operator reads it: `error:unreachable` is `error: unreachable`. */
export const resultText = (result: AuditResult): string => result.replace(':', ': ');

const rowSurface = (surface: AuditNotice['surface']): AnswerSurface =>
  surface === 'webapp' || surface === 'api' ? surface : 'mcp';

// A saved run is listed under the target its scorecard is stored at, so
// `cargo install grex` reads `grex`. The cut is what bounds a stored row: a
// run that saved nothing keeps whatever the request named.
function auditTarget({ terminal, target }: AuditNotice): string {
  const named = terminal.type === 'complete' && terminal.scorecard_url ? terminal.target : target;
  return Array.from(oneLine(named)).slice(0, TARGET_MAX_LENGTH).join('');
}

function surfaceLine(surface: AuditNotice['surface']): string {
  return surface === 'webapp' || surface === 'api'
    ? `${SURFACE_LABELS[surface]} (POST ${API_SCORE_PATH})`
    : `MCP ${surface}`;
}

// What the run returned to its caller, as one line: a bounce or error's
// details, else its pm, else its message; an incomplete run's own reason.
// Details can be a third party's install output, so line breaks become spaces
// before `oneLine` drops the rest, and the line is cut to REASON_MAX_LENGTH.
function failureReason(terminal: TerminalEvent): string | null {
  if (terminal.type === 'complete') return null;
  const candidates =
    terminal.type === 'incomplete'
      ? [terminal.reason]
      : [terminal.error.details, terminal.error.pm ? `pm=${terminal.error.pm}` : undefined, terminal.error.message];
  const text = candidates.map((c) => oneLine((c ?? '').replace(/\s+/g, ' ')).trim()).find((c) => c !== '');
  if (!text) return null;
  const chars = Array.from(text);
  return chars.length > REASON_MAX_LENGTH ? `${chars.slice(0, REASON_MAX_LENGTH).join('')}\u2026` : text;
}

function auditEmail(notice: AuditNotice, finishedAt: Date, dayCount: number, source: string | null) {
  const { terminal, surface } = notice;
  const complete = terminal.type === 'complete' ? terminal : null;
  const result = auditResult(terminal);
  const target = oneLine(notice.target);
  const kind = notice.lane === 'web' ? 'website' : 'CLI';
  const score = complete?.score_pct === undefined ? null : `${complete.score_pct}%`;
  const headline = complete ? (score ?? 'no score') : `ended ${resultText(result)}`;
  const tags = [kind, SURFACE_LABELS[rowSurface(surface)], ...(complete ? [freshness(complete)] : [])];
  const { derived, declared } = notice.client;
  const agent = derived.agentName ? ` (${oneLine(derived.agentName)})` : '';
  const url = complete?.scorecard_url;
  const reason = failureReason(terminal);
  return {
    subject: `anc.dev audit: ${target} ${headline} (${tags.join(', ')})`,
    text: [
      `target: ${target} (${kind})`,
      `result: ${resultText(result)}`,
      ...(reason ? [`reason: ${reason}`] : []),
      ...(score ? [`score: ${score}`] : []),
      `surface: ${surfaceLine(surface)}`,
      `client: ${derived.clientClass}${agent}`,
      ...(declared === null ? [] : [`declared client: "${oneLine(declared)}"`]),
      ...(url ? [`scorecard: ${url}`] : []),
      ...(source ? [`${notice.lane === 'web' ? 'site' : 'source'}: ${source}`] : []),
      `finished: ${finishedAt.toISOString().replace(/\.\d{3}Z$/, 'Z')}`,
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
  const tally = viewTally(env);
  if (!tally) return uncounted('counter_unavailable');
  const result = auditResult(notice.terminal);
  const target = auditTarget(notice);
  let dayCount: number;
  try {
    dayCount = await tally.claimAuditNotice(finishedAt.getTime(), {
      lane: notice.lane,
      surface: rowSurface(notice.surface),
      target,
      result,
    });
  } catch (err) {
    reportLostCount('notice', err);
    return uncounted('counter_unavailable');
  }
  let outcome: NoticeOutcome = 'capped';
  if (dayCount <= DAILY_CAP) {
    const source = await auditSourceLink(env, { lane: notice.lane, target, saved: isSavedResult(result) });
    outcome = await sendOperatorEmail(env, {
      key: 'audit-notice',
      ...auditEmail(notice, finishedAt, dayCount, source),
    });
  } else if (dayCount === DAILY_CAP + 1) {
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
      result: terminal.type === 'complete' ? freshness(terminal) : resultText(auditResult(terminal)),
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
