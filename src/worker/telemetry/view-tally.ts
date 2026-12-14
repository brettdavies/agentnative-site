// ViewTally: the counts the daily digest mails, one object per deployment.
// A row is a UTC day, a kind, and that kind's labels:
//
//   view ...... a scorecard target and the client class that read it
//   walk ...... one of the site's own sitemap walks
//   answer .... an audit request answered without a new run, by lane and surface
//   notice .... the audit emails claimed that day, which the daily cap counts
//
// No row holds an address, a User-Agent, or anything else that links one
// visit to another. Every call also deletes the rows older than the previous
// UTC day, so the object never holds more than two days.
//
// A count runs behind the response it counts. A failed one writes a
// `views.tally` record and changes nothing else.

import { DurableObject } from 'cloudflare:workers';
import { type Lane, splitRepresentation } from '../../shared/audit-routes';
import type { AgentName, ClientClass } from './client-class';
import { emitLog } from './log';
import type { PageRequestFields } from './page-request';

/** The site's own full-sitemap walks, by the name the classifier gives their User-Agent. */
export const SITE_WALKS = ['anc-sitemap-walk', 'search-presence'] as const satisfies readonly AgentName[];

export type SiteWalk = (typeof SITE_WALKS)[number];

export type AnswerSurface = 'form' | 'mcp';

export type DayTally = {
  views: Array<{ target: string; clientClass: ClientClass; count: number }>;
  walks: Array<{ walk: SiteWalk; count: number }>;
  answers: Array<{ lane: Lane; surface: AnswerSurface; count: number }>;
  auditNotices: number;
};

export type TallyEnv = { VIEW_TALLY?: DurableObjectNamespace<ViewTally> };

type Kind = 'view' | 'walk' | 'answer' | 'notice';

type Row = { kind: Kind; subject: string; detail: string; n: number };

const DAY_MS = 86_400_000;

/** The `YYYY-MM-DD` UTC date of a moment in epoch milliseconds. */
export function utcDay(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

export class ViewTally extends DurableObject {
  private schemaReady = false;

  async addView(target: string, clientClass: ClientClass, now: number): Promise<void> {
    this.add(now, 'view', target, clientClass);
  }

  async addWalk(walk: SiteWalk, now: number): Promise<void> {
    this.add(now, 'walk', walk, '');
  }

  async addCachedAnswer(lane: Lane, surface: AnswerSurface, now: number): Promise<void> {
    this.add(now, 'answer', lane, surface);
  }

  /** Count one audit notice and return the day's count including it. */
  async claimAuditNotice(now: number): Promise<number> {
    return this.add(now, 'notice', '', '');
  }

  async read(day: string, now: number): Promise<DayTally> {
    const rows = this.pruned(now)
      .exec<Row>('SELECT kind, subject, detail, n FROM tally WHERE day = ? ORDER BY kind, subject, detail', day)
      .toArray();
    const of = (kind: Kind) => rows.filter((row) => row.kind === kind);
    return {
      views: of('view').map((r) => ({ target: r.subject, clientClass: r.detail as ClientClass, count: r.n })),
      walks: of('walk').map((r) => ({ walk: r.subject as SiteWalk, count: r.n })),
      answers: of('answer').map((r) => ({ lane: r.subject as Lane, surface: r.detail as AnswerSurface, count: r.n })),
      auditNotices: of('notice')[0]?.n ?? 0,
    };
  }

  // Nothing is awaited between the delete and the write, so the two land in
  // one storage transaction and no two calls can read the same count.
  private add(now: number, kind: Kind, subject: string, detail: string): number {
    return this.pruned(now)
      .exec<{ n: number }>(
        'INSERT INTO tally (day, kind, subject, detail, n) VALUES (?, ?, ?, ?, 1) ' +
          'ON CONFLICT (day, kind, subject, detail) DO UPDATE SET n = n + 1 RETURNING n',
        utcDay(now),
        kind,
        subject,
        detail,
      )
      .one().n;
  }

  /** The database with its table in place and nothing older than yesterday in it. */
  private pruned(now: number): SqlStorage {
    const sql = this.ctx.storage.sql;
    if (!this.schemaReady) {
      sql.exec(
        'CREATE TABLE IF NOT EXISTS tally (day TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, ' +
          'detail TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, kind, subject, detail))',
      );
      this.schemaReady = true;
    }
    sql.exec('DELETE FROM tally WHERE day < ?', utcDay(now - DAY_MS));
    return sql;
  }
}

/** This deployment's tally, or null where the binding is absent. */
export function viewTally(env: TallyEnv): DurableObjectStub<ViewTally> | null {
  const namespace = env.VIEW_TALLY;
  return namespace ? namespace.get(namespace.idFromName('tally')) : null;
}

export function reportLostCount(count: Kind, err: unknown): void {
  emitLog(
    { scope: 'views.tally' },
    { count, error: err instanceof Error ? err.message : String(err) },
    { level: 'warn' },
  );
}

type Background = { waitUntil(task: Promise<unknown>): void };

function countBehind(
  env: TallyEnv,
  caller: Background | undefined,
  kind: Kind,
  count: (tally: DurableObjectStub<ViewTally>) => Promise<unknown>,
): void {
  try {
    const tally = viewTally(env);
    if (!tally || !caller) return;
    caller.waitUntil(
      (async () => {
        try {
          await count(tally);
        } catch (err) {
          reportLostCount(kind, err);
        }
      })(),
    );
  } catch (err) {
    reportLostCount(kind, err);
  }
}

/**
 * Count a served scorecard page: a `GET` answered 200 in HTML or markdown, or
 * 304 to a reader that already holds it. A request from one of the site's own
 * walks counts under the walk instead. Never throws.
 */
export function countScorecardView(env: TallyEnv, ctx: Background, request: Request, page: PageRequestFields): void {
  if (page.method !== 'GET' || (page.status !== 200 && page.status !== 304)) return;
  const split = splitRepresentation(new URL(request.url).pathname);
  if (!split) return;
  const walk = SITE_WALKS.find((name) => name === page.agent_name);
  const now = Date.now();
  countBehind(env, ctx, walk ? 'walk' : 'view', (tally) =>
    walk ? tally.addWalk(walk, now) : tally.addView(split.target, page.client_class, now),
  );
}

/** Count an audit request answered without a new run. Without a caller there is nowhere to run it. */
export function countCachedAnswer(
  env: TallyEnv,
  caller: Background | undefined,
  lane: Lane,
  surface: AnswerSurface,
): void {
  countBehind(env, caller, 'answer', (tally) => tally.addCachedAnswer(lane, surface, Date.now()));
}
