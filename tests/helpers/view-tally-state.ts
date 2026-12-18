// A VIEW_TALLY namespace over bun:sqlite: a real ViewTally behind each of the
// two instance names, so a test reads back exactly the counts the Worker wrote,
// and from the instance it wrote them to.

import { type ClaimedAudit, type DayTally, utcDay, ViewTally } from '../../src/worker/telemetry/view-tally';
import { fakeJobState } from './audit-job-state';

type TallyRow = { day: string; kind: string; subject: string; detail: string; n: number };

/** A ViewTally that also hands back every stored row of its `tally` table as written. */
export type FakeViewTally = ViewTally & { rows(): TallyRow[] };

export type FakeTallyNamespace = DurableObjectNamespace<ViewTally> & {
  tally: FakeViewTally;
  /** The instance that holds the agent-resource counts. */
  resources: ViewTally;
  /** The counts under today's date, as the Worker's own clock stamps them. */
  today(): Promise<DayTally>;
};

export function fakeViewTally(): FakeViewTally {
  const state = fakeJobState();
  const tally = new ViewTally(state as unknown as DurableObjectState, {} as never);
  const rows = () =>
    state.tables().includes('tally')
      ? (
          state.storage.sql.exec(
            'SELECT day, kind, subject, detail, n FROM tally ORDER BY day, kind, subject, detail',
          ) as {
            toArray(): TallyRow[];
          }
        ).toArray()
      : [];
  return Object.assign(tally, { rows });
}

/** A started audit as the notice records it; each field can be overridden. */
export function startedAudit(overrides: Partial<ClaimedAudit> = {}): ClaimedAudit {
  return { lane: 'web', surface: 'webapp', target: 'example.com', result: 'fresh', ...overrides };
}

export function fakeTallyNamespace(tally: FakeViewTally = fakeViewTally()): FakeTallyNamespace {
  const resources = fakeViewTally();
  return {
    tally,
    resources,
    today: () => tally.read(utcDay(Date.now()), Date.now()),
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => (id.name === 'agent-resource' ? resources : tally),
  } as unknown as FakeTallyNamespace;
}

const refusing = () => {
  const refuse = () => Promise.reject(new Error('tally unreachable'));
  return {
    addView: refuse,
    addWalk: refuse,
    addCachedAnswer: refuse,
    claimAuditNotice: refuse,
    read: refuse,
    addResource: refuse,
    readResources: refuse,
    firstResourceDay: refuse,
  };
};

/** A binding whose every call fails, the way an unreachable object does. */
export function unreachableTallyNamespace(): DurableObjectNamespace<ViewTally> {
  return {
    idFromName: (name: string) => ({ name }),
    get: () => refusing(),
  } as unknown as DurableObjectNamespace<ViewTally>;
}

/** A binding whose `tally` instance reads while its `agent-resource` instance fails every call. */
export function resourcesUnreachableNamespace(tally: FakeViewTally = fakeViewTally()): FakeTallyNamespace {
  return {
    tally,
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => (id.name === 'agent-resource' ? refusing() : tally),
  } as unknown as FakeTallyNamespace;
}

/**
 * The bindings the source lookup reads: a stored-record bucket and the
 * registry index asset. `reads` lists the keys read from the bucket.
 */
export function fakeSourceBindings(
  options: { registry?: unknown; records?: Record<string, unknown>; failReads?: boolean; registryFails?: boolean } = {},
) {
  const reads: string[] = [];
  const registry = options.registry ?? { by_slug: {}, by_owner_repo: {} };
  return {
    reads,
    SCORE_CACHE: {
      async get(key: string) {
        reads.push(key);
        if (options.failReads) throw new Error('r2 unavailable');
        const record = options.records?.[key];
        return record === undefined ? null : { json: async () => record };
      },
      async delete() {},
    } as unknown as R2Bucket,
    ASSETS: {
      async fetch() {
        return new Response(JSON.stringify(registry), { status: options.registryFails ? 500 : 200 });
      },
    } as unknown as Fetcher,
  };
}
