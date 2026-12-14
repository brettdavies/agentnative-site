// A VIEW_TALLY namespace over bun:sqlite: a real ViewTally behind each of the
// two instance names, so a test reads back exactly the counts the Worker wrote,
// and from the instance it wrote them to.

import { type DayTally, utcDay, ViewTally } from '../../src/worker/telemetry/view-tally';
import { fakeJobState } from './audit-job-state';

export type FakeTallyNamespace = DurableObjectNamespace<ViewTally> & {
  tally: ViewTally;
  /** The instance that holds the agent-resource counts. */
  resources: ViewTally;
  /** The counts under today's date, as the Worker's own clock stamps them. */
  today(): Promise<DayTally>;
};

export function fakeViewTally(): ViewTally {
  return new ViewTally(fakeJobState() as unknown as DurableObjectState, {} as never);
}

export function fakeTallyNamespace(tally: ViewTally = fakeViewTally()): FakeTallyNamespace {
  const resources = fakeViewTally();
  return {
    tally,
    resources,
    today: () => tally.read(utcDay(Date.now()), Date.now()),
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => (id.name === 'agent-resource' ? resources : tally),
  } as unknown as FakeTallyNamespace;
}

/** A binding whose every call fails, the way an unreachable object does. */
export function unreachableTallyNamespace(): DurableObjectNamespace<ViewTally> {
  const refuse = () => Promise.reject(new Error('tally unreachable'));
  return {
    idFromName: (name: string) => ({ name }),
    get: () => ({
      addView: refuse,
      addWalk: refuse,
      addCachedAnswer: refuse,
      claimAuditNotice: refuse,
      read: refuse,
      addResource: refuse,
      readResources: refuse,
    }),
  } as unknown as DurableObjectNamespace<ViewTally>;
}
