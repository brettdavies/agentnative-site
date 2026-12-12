// The daily views digest: one email with the previous UTC day's scorecard
// views per scorecard and client class, the audit emails, the audit requests
// answered without a new run, and the site's own sitemap walks. It runs on the
// daily cron. Only production sends; every environment writes one
// `notify.views-digest` record. Best-effort like the other scheduled paths:
// nothing here throws into the cron.

import type { Lane } from '../../shared/audit-routes';
import { DAILY_CAP, oneLine } from '../audit/notice';
import { type NotifyEnv, sendOperatorEmail } from '../notify';
import { CLIENT_CLASSES, type ClientClass } from './client-class';
import { emitLog } from './log';
import { type AnswerSurface, type DayTally, SITE_WALKS, type TallyEnv, utcDay, viewTally } from './view-tally';

export type ViewsDigestEnv = NotifyEnv & TallyEnv & { TELEMETRY_ENVIRONMENT?: string };

const DAY_MS = 86_400_000;

const ANSWER_LABELS: ReadonlyArray<readonly [Lane, AnswerSurface, string]> = [
  ['web', 'form', 'website form'],
  ['web', 'mcp', 'website MCP'],
  ['cli', 'form', 'CLI form'],
  ['cli', 'mcp', 'CLI MCP'],
];

type Scorecard = { target: string; total: number; byClass: Map<ClientClass, number> };

const sum = (counts: number[]): number => counts.reduce((total, count) => total + count, 0);

function scorecardsOf(views: DayTally['views']): Scorecard[] {
  const found = new Map<string, Scorecard>();
  for (const { target, clientClass, count } of views) {
    const card = found.get(target) ?? { target, total: 0, byClass: new Map<ClientClass, number>() };
    card.total += count;
    card.byClass.set(clientClass, count);
    found.set(target, card);
  }
  return [...found.values()].sort((a, b) => b.total - a.total || a.target.localeCompare(b.target));
}

function summarize(tally: DayTally) {
  const scorecards = scorecardsOf(tally.views);
  const answers = ANSWER_LABELS.map(([lane, surface, label]) => ({
    label,
    count: tally.answers.find((a) => a.lane === lane && a.surface === surface)?.count ?? 0,
  }));
  return {
    scorecards,
    views: sum(scorecards.map((card) => card.total)),
    auditNotices: tally.auditNotices,
    answers,
    cachedAnswers: sum(answers.map((a) => a.count)),
    walks: Object.fromEntries(SITE_WALKS.map((walk) => [walk, tally.walks.find((w) => w.walk === walk)?.count ?? 0])),
  };
}

// One line per scorecard: plain-text mail renders in proportional fonts, where
// a column table would not line up.
function scorecardLine({ target, total, byClass }: Scorecard): string {
  const classes = CLIENT_CLASSES.map((name) => `${name} ${byClass.get(name) ?? 0}`);
  return `${oneLine(target)}: ${total} (${classes.join(', ')})`;
}

// Claims past the cap are the audits that went unemailed.
function auditEmailLine(claimed: number): string {
  if (claimed === 0) return 'No audit emails';
  const sent = Math.min(claimed, DAILY_CAP);
  return `Audit emails: ${sent} sent, ${claimed - sent} audits not emailed`;
}

function digestEmail(day: string, summary: ReturnType<typeof summarize>) {
  const headline = `${summary.views} across ${summary.scorecards.length} scorecards`;
  const answers = summary.answers.map((a) => `${a.label} ${a.count}`).join(', ');
  return {
    subject: `anc.dev scorecard views ${day}: ${headline}`,
    text: [
      `Scorecard views on ${day} (UTC): ${headline}`,
      '',
      ...summary.scorecards.map(scorecardLine),
      ...(summary.scorecards.length > 0 ? [''] : []),
      auditEmailLine(summary.auditNotices),
      `Answered without a new audit: ${summary.cachedAnswers} (${answers})`,
      '',
      'Site walks, not counted as views:',
      ...Object.entries(summary.walks).map(([walk, count]) => `${walk}: ${count}`),
      '',
      'environment: production',
    ].join('\n'),
  };
}

function failureEmail(day: string) {
  return {
    subject: `anc.dev scorecard views ${day}: the tally could not be read`,
    text: [
      `The view tally for ${day} (UTC) could not be read, so there is no digest for that day.`,
      'environment: production',
    ].join('\n'),
  };
}

/** Mail and record the digest for the UTC day before `now`. Never rejects. */
export async function runViewsDigest(env: ViewsDigestEnv, now = Date.now()): Promise<void> {
  const environment = env.TELEMETRY_ENVIRONMENT ?? 'unset';
  const day = utcDay(now - DAY_MS);
  const production = environment === 'production';
  let summary: ReturnType<typeof summarize>;
  try {
    const tally = viewTally(env);
    if (!tally) throw new Error('VIEW_TALLY binding missing');
    summary = summarize(await tally.read(day, now));
  } catch (err) {
    if (production) await sendOperatorEmail(env, { key: 'views-digest-failed', ...failureEmail(day) });
    emitLog(
      { scope: 'notify.views-digest' },
      { environment, day, outcome: 'tally_unavailable', error: err instanceof Error ? err.message : String(err) },
    );
    return;
  }
  const outcome = production
    ? await sendOperatorEmail(env, { key: 'views-digest', ...digestEmail(day, summary) })
    : 'skipped_environment';
  emitLog(
    { scope: 'notify.views-digest' },
    {
      environment,
      day,
      scorecards: summary.scorecards.length,
      views: summary.views,
      cached_answers: summary.cachedAnswers,
      walk_requests: summary.walks,
      outcome,
    },
  );
}
