// The daily views digest: one email with the previous UTC day's totals, then a
// section per type: the audits visitors started, the requests answered from an
// existing scorecard, the scorecard views, the requests for the agent-facing
// resources, and the site's own sitemap walks. It runs on the daily cron. Only
// production sends; every environment writes one `notify.views-digest` record.
// Best-effort like the other scheduled paths: nothing here throws into the cron.

import { type Lane, laneOf, scorePath } from '../../shared/audit-routes';
import { CANONICAL_SITE_URL } from '../../shared/site-url';
import { type NotifyEnv, sendOperatorEmail } from '../notify';
import { type AuditSourceEnv, auditSourceLink } from './audit-source';
import type { ClientClass } from './client-class';
import {
  type AuditLine,
  type DigestSummary,
  digestEmail,
  digestTotals,
  type ResourceLine,
  type ViewLine,
} from './digest-email';
import { emitLog } from './log';
import {
  type AnswerSurface,
  type DayTally,
  isSavedResult,
  type ResourceCount,
  resourceTally,
  SITE_WALKS,
  SURFACES,
  type TallyEnv,
  utcDay,
  viewTally,
} from './view-tally';

export type ViewsDigestEnv = NotifyEnv & TallyEnv & AuditSourceEnv & { TELEMETRY_ENVIRONMENT?: string };

const DAY_MS = 86_400_000;

const SURFACE_ORDER = new Map<AnswerSurface, number>(SURFACES.map((surface, at) => [surface, at]));

const sorted = <T extends { target: string }>(lines: T[], count: (line: T) => number): T[] =>
  lines.sort((a, b) => count(b) - count(a) || a.target.localeCompare(b.target));

function byLane<T>(make: (lane: Lane) => T): Record<Lane, T> {
  return { web: make('web'), cli: make('cli') };
}

function scorecardLink(target: string): string | null {
  try {
    return `${CANONICAL_SITE_URL}${scorePath(target)}`;
  } catch {
    return null;
  }
}

function viewLines(views: DayTally['views']): Record<Lane, ViewLine[]> {
  const found = new Map<string, ViewLine & { byClass: Map<ClientClass, number> }>();
  for (const { target, clientClass, count } of views) {
    const line = found.get(target) ?? { target, total: 0, byClass: new Map(), scorecard: scorecardLink(target) };
    line.total += count;
    line.byClass.set(clientClass, count);
    found.set(target, line);
  }
  // A target the classifier rejects still lists, under CLI, so no counted view drops out.
  const lines = [...found.values()];
  return byLane((lane) =>
    sorted(
      lines.filter((line) => (laneOf(line.target) ?? 'cli') === lane),
      (line) => line.total,
    ),
  );
}

async function auditLines(env: AuditSourceEnv, audits: DayTally['audits']): Promise<Record<Lane, AuditLine[]>> {
  // One audit target can appear under several surfaces and results; it is read once.
  const sources = new Map<string, Promise<string | null>>();
  const sourceOf = (lane: Lane, target: string, saved: boolean) => {
    const key = `${lane}|${saved}|${target}`;
    const known = sources.get(key);
    if (known) return known;
    const read = auditSourceLink(env, { lane, target, saved });
    sources.set(key, read);
    return read;
  };
  const lines = await Promise.all(
    audits.map(async ({ lane, target, surface, result, count }) => ({
      lane,
      line: {
        target,
        surface,
        result,
        count,
        scorecard: isSavedResult(result) ? scorecardLink(target) : null,
        source: await sourceOf(lane, target, isSavedResult(result)),
      },
    })),
  );
  return byLane((lane) =>
    lines
      .filter((entry) => entry.lane === lane)
      .map((entry) => entry.line)
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.target.localeCompare(b.target) ||
          (SURFACE_ORDER.get(a.surface) ?? 0) - (SURFACE_ORDER.get(b.surface) ?? 0) ||
          a.result.localeCompare(b.result),
      ),
  );
}

function resourceLines(counts: ResourceCount[]): ResourceLine[] {
  const found = new Map<string, ResourceLine & { byClass: Map<ClientClass, number> }>();
  for (const { kind, clientClass, count } of counts) {
    const line = found.get(kind) ?? { kind, total: 0, byClass: new Map() };
    line.total += count;
    line.byClass.set(clientClass, (line.byClass.get(clientClass) ?? 0) + count);
    found.set(kind, line);
  }
  return [...found.values()].sort((a, b) => b.total - a.total || a.kind.localeCompare(b.kind));
}

async function readResources(env: TallyEnv, day: string, now: number): Promise<ResourceLine[] | null> {
  try {
    const counts = resourceTally(env);
    return counts ? resourceLines(await counts.readResources(day, day, now)) : null;
  } catch {
    return null;
  }
}

async function summarize(
  env: ViewsDigestEnv,
  tally: DayTally,
  resources: ResourceLine[] | null,
): Promise<DigestSummary> {
  const answered = (lane: Lane, surface: AnswerSurface) =>
    tally.answers.find((a) => a.lane === lane && a.surface === surface)?.count ?? 0;
  return {
    audits: await auditLines(env, tally.audits),
    answers: byLane((lane) => ({
      webapp: answered(lane, 'webapp'),
      api: answered(lane, 'api'),
      mcp: answered(lane, 'mcp'),
    })),
    views: viewLines(tally.views),
    resources,
    walks: Object.fromEntries(SITE_WALKS.map((walk) => [walk, tally.walks.find((w) => w.walk === walk)?.count ?? 0])),
    auditNotices: tally.auditNotices,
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
  let summary: DigestSummary;
  try {
    const tally = viewTally(env);
    if (!tally) throw new Error('VIEW_TALLY binding missing');
    const [read, resources] = await Promise.all([tally.read(day, now), readResources(env, day, now)]);
    summary = await summarize(env, read, resources);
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
  const totals = digestTotals(summary);
  emitLog(
    { scope: 'notify.views-digest' },
    {
      environment,
      day,
      scorecards: totals.scorecards,
      views: totals.views,
      cached_answers: totals.answers,
      audits: totals.audits,
      agent_requests: totals.agentRequests ?? undefined,
      resources: summary.resources ? 'ok' : 'unavailable',
      walk_requests: summary.walks,
      outcome,
    },
  );
}
