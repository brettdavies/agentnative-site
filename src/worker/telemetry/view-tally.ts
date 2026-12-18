// ViewTally: the daily counts, in two tables, each written to its own instance
// of this class. The instances keep heavy reading of the agent-facing resources
// away from the object that holds the digest's counts and the audit-email cap.
//
// `tally` holds what the daily digest mails. A row is a UTC day, a kind, and
// that kind's labels:
//
//   view ...... a scorecard target and the client class that read it
//   walk ...... one of the site's own sitemap walks
//   answer .... an audit request answered without a new run, by lane and surface
//   notice .... the audit emails claimed that day, which the daily cap counts
//   audit ..... an audit a visitor started: its target, lane, surface and
//               result, written with the notice claim
//
// `agent_resource` holds how often the agent-facing resources were requested.
// A row is a UTC day, a resource kind, a client class, and an agent name from
// the classifier's tables, and holds no path.
//
// No row holds an address, a User-Agent, or anything else that links one
// visit to another. Every call also deletes the instance's rows past their
// retention: two UTC days for `tally`, 90 for `agent_resource`.
//
// A count runs behind the response it counts. A failed one writes a
// `views.tally` record and changes nothing else.

import { DurableObject } from 'cloudflare:workers';
import { AUDIT_ERROR_MESSAGES, type AuditErrorCode } from '../../shared/audit-events';
import { type Lane, splitRepresentation } from '../../shared/audit-routes';
import type { ResourceKind } from './agent-resource';
import type { AgentName, ClientClass } from './client-class';
import { emitLog } from './log';
import type { PageRequestFields } from './page-request';

/** The site's own full-sitemap walks, by the name the classifier gives their User-Agent. */
export const SITE_WALKS = ['anc-sitemap-walk', 'search-presence'] as const satisfies readonly AgentName[];

export type SiteWalk = (typeof SITE_WALKS)[number];

export const SURFACES = ['webapp', 'api', 'mcp'] as const;

export type AnswerSurface = (typeof SURFACES)[number];

const LANES = ['cli', 'web'] as const satisfies readonly Lane[];

const SETTLED_RESULTS = ['fresh', 'cached', 'unsaved', 'incomplete'] as const;

/** How a started audit ended: a settled label, or the code of the bounce or error that ended it. */
export type AuditResult = (typeof SETTLED_RESULTS)[number] | `${'bounce' | 'error'}:${AuditErrorCode}`;

/** Whether a run with this result saved a scorecard that its page serves. */
export const isSavedResult = (result: AuditResult): boolean => result === 'fresh' || result === 'cached';

/** A started audit as a row keeps it. */
export type ClaimedAudit = { lane: Lane; surface: AnswerSurface; target: string; result: AuditResult };

export type DayTally = {
  views: Array<{ target: string; clientClass: ClientClass; count: number }>;
  walks: Array<{ walk: SiteWalk; count: number }>;
  answers: Array<{ lane: Lane; surface: AnswerSurface; count: number }>;
  audits: Array<ClaimedAudit & { count: number }>;
  auditNotices: number;
};

export type TallyEnv = { VIEW_TALLY?: DurableObjectNamespace<ViewTally> };

export type ResourceCount = {
  day: string;
  kind: ResourceKind;
  clientClass: ClientClass;
  agent: AgentName | null;
  count: number;
};

type Kind = 'view' | 'walk' | 'answer' | 'notice' | 'audit';

/** What a failed count's record says was lost. */
type LostCount = Kind | 'resource';

type Row = { kind: Kind; subject: string; detail: string; n: number };

type ResourceRow = { day: string; kind: ResourceKind; client_class: ClientClass; agent: AgentName | ''; n: number };

const DAY_MS = 86_400_000;

/** How many UTC days of agent-resource rows are kept, today included. */
const RESOURCE_RETENTION_DAYS = 90;

// A row's `detail` holds the audit's lane, surface and result. No label
// contains the separator; a result holds a `:`.
const AUDIT_SEPARATOR = '|';

const isOneOf = <T extends string>(set: readonly T[], value: string | undefined): value is T =>
  value !== undefined && (set as readonly string[]).includes(value);

function parseResult(label: string): AuditResult | null {
  if (isOneOf(SETTLED_RESULTS, label)) return label;
  const [kind, code, ...rest] = label.split(':');
  if (kind !== 'bounce' && kind !== 'error') return null;
  return rest.length === 0 && code !== undefined && Object.hasOwn(AUDIT_ERROR_MESSAGES, code)
    ? (label as AuditResult)
    : null;
}

function parseAudit(row: Row): (ClaimedAudit & { count: number }) | null {
  const [lane, surface, result, ...rest] = row.detail.split(AUDIT_SEPARATOR);
  const parsed = result === undefined ? null : parseResult(result);
  if (rest.length > 0 || !isOneOf(LANES, lane) || !isOneOf(SURFACES, surface) || parsed === null) return null;
  return { lane, surface, target: row.subject, result: parsed, count: row.n };
}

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

  /**
   * Count one audit notice and return the day's count including it. The audit
   * is recorded with it, in the same transaction, so the listed audits are
   * exactly the runs the count holds.
   */
  async claimAuditNotice(now: number, audit: ClaimedAudit): Promise<number> {
    this.add(now, 'audit', audit.target, [audit.lane, audit.surface, audit.result].join(AUDIT_SEPARATOR));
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
      answers: of('answer').flatMap((r) =>
        isOneOf(LANES, r.subject) && isOneOf(SURFACES, r.detail)
          ? [{ lane: r.subject, surface: r.detail, count: r.n }]
          : [],
      ),
      audits: of('audit').flatMap((r) => parseAudit(r) ?? []),
      auditNotices: of('notice')[0]?.n ?? 0,
    };
  }

  async addResource(kind: ResourceKind, clientClass: ClientClass, agent: AgentName | null, now: number): Promise<void> {
    this.pruned(now).exec(
      'INSERT INTO agent_resource (day, kind, client_class, agent, n) VALUES (?, ?, ?, ?, 1) ' +
        'ON CONFLICT (day, kind, client_class, agent) DO UPDATE SET n = n + 1',
      utcDay(now),
      kind,
      clientClass,
      agent ?? '',
    );
  }

  /** The agent-resource counts for the UTC days `from` through `to`, both included. */
  async readResources(from: string, to: string, now: number): Promise<ResourceCount[]> {
    return this.pruned(now)
      .exec<ResourceRow>(
        'SELECT day, kind, client_class, agent, n FROM agent_resource WHERE day BETWEEN ? AND ? ' +
          'ORDER BY day, kind, client_class, agent',
        from,
        to,
      )
      .toArray()
      .map((r) => ({ day: r.day, kind: r.kind, clientClass: r.client_class, agent: r.agent || null, count: r.n }));
  }

  /** The earliest UTC day that holds an agent-resource row, or null when none does. */
  async firstResourceDay(now: number): Promise<string | null> {
    const [row] = this.pruned(now).exec<{ day: string | null }>('SELECT MIN(day) AS day FROM agent_resource').toArray();
    return row?.day ?? null;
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

  /** The database with its tables in place and no row past its retention. */
  private pruned(now: number): SqlStorage {
    const sql = this.ctx.storage.sql;
    if (!this.schemaReady) {
      sql.exec(
        'CREATE TABLE IF NOT EXISTS tally (day TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, ' +
          'detail TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, kind, subject, detail))',
      );
      sql.exec(
        'CREATE TABLE IF NOT EXISTS agent_resource (day TEXT NOT NULL, kind TEXT NOT NULL, ' +
          'client_class TEXT NOT NULL, agent TEXT NOT NULL, n INTEGER NOT NULL, ' +
          'PRIMARY KEY (day, kind, client_class, agent))',
      );
      this.schemaReady = true;
    }
    sql.exec('DELETE FROM tally WHERE day < ?', utcDay(now - DAY_MS));
    sql.exec('DELETE FROM agent_resource WHERE day <= ?', utcDay(now - RESOURCE_RETENTION_DAYS * DAY_MS));
    return sql;
  }
}

function instance(env: TallyEnv, name: string): DurableObjectStub<ViewTally> | null {
  const namespace = env.VIEW_TALLY;
  return namespace ? namespace.get(namespace.idFromName(name)) : null;
}

/** This deployment's tally, or null where the binding is absent. */
export function viewTally(env: TallyEnv): DurableObjectStub<ViewTally> | null {
  return instance(env, 'tally');
}

/** This deployment's agent-resource counts, or null where the binding is absent. */
export function resourceTally(env: TallyEnv): DurableObjectStub<ViewTally> | null {
  return instance(env, 'agent-resource');
}

export function reportLostCount(count: LostCount, err: unknown): void {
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
  kind: LostCount,
  count: (tally: DurableObjectStub<ViewTally>) => Promise<unknown>,
  countsIn: (env: TallyEnv) => DurableObjectStub<ViewTally> | null = viewTally,
): void {
  try {
    const tally = countsIn(env);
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

/** Count one request for an agent-facing resource. */
export function countResource(
  env: TallyEnv,
  caller: Background,
  kind: ResourceKind,
  clientClass: ClientClass,
  agent: AgentName | null,
): void {
  countBehind(
    env,
    caller,
    'resource',
    (counts) => counts.addResource(kind, clientClass, agent, Date.now()),
    resourceTally,
  );
}
