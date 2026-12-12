// The website board's rows, resolved once for every surface that renders
// them: the merged leaderboard, its markdown twin, and the homepage board
// inject. The opt-in gate sits here, upstream of all renderers, so no two
// surfaces can disagree on which non-curated rows list. Curated rows come
// from the aggregate and never pass through that gate.

import { newestDay } from '../../shared/page-date';
import { shortDate } from '../../shared/result-spine';
import { SPEC_VERSION } from '../spec-version.gen';
import {
  canonicalTargetOf,
  getAggregate,
  isBoardListable,
  keyFor,
  listWebAuditIndex,
  type WebAggregateEntry,
  type WebCacheEnv,
} from './cache';
import type { WebBoardEntry, WebBoardView } from './leaderboard-render';
import { currentRegistryPrefix, rowRegistryOutdated } from './registry-currency';
import { boardExcludeDomains } from './seed';

export interface WebBoardEnv extends WebCacheEnv {
  ASSETS: Fetcher;
}

function withRegistryFlag<T extends object>(
  row: T,
  outdated: boolean | undefined,
): T & { registry_outdated?: boolean } {
  return outdated === undefined ? row : { ...row, registry_outdated: outdated };
}

/**
 * Whether each curated row's stored audit was scored under `current`, by
 * domain. The aggregate records no prefix, so each row's own record is looked
 * up at the key the aggregate rebuild reads it from; a row whose record is not
 * in `fingerprints` is absent.
 */
async function curatedRowsOutdated(
  entries: readonly WebAggregateEntry[],
  fingerprints: ReadonlyMap<string, string | null>,
  current: string | null,
): Promise<Map<string, boolean>> {
  const flags = new Map<string, boolean>();
  if (current === null) return flags;
  await Promise.all(
    entries.map(async (entry) => {
      let key: string;
      try {
        key = await keyFor(canonicalTargetOf(new URL(entry.url)), SPEC_VERSION);
      } catch {
        return;
      }
      const outdated = rowRegistryOutdated(fingerprints.get(key), current);
      if (outdated !== undefined) flags.set(entry.domain, outdated);
    }),
  );
  return flags;
}

export async function resolveBoardEntries(
  env: WebBoardEnv,
  view: WebBoardView,
): Promise<{ entries: WebBoardEntry[]; curatedCount: number; userCount: number }> {
  const [aggregate, current, index] = await Promise.all([
    getAggregate(env, 'leaderboard', SPEC_VERSION),
    currentRegistryPrefix(env),
    listWebAuditIndex(env, { specVersion: SPEC_VERSION }),
  ]);
  const curatedRows = aggregate?.entries ?? [];
  const curatedOutdated = await curatedRowsOutdated(curatedRows, index.fingerprints, current);
  const curatedEntries: WebBoardEntry[] = curatedRows.map((e) =>
    withRegistryFlag({ ...e, curated: true }, curatedOutdated.get(e.domain)),
  );
  if (view !== 'all') {
    return { entries: curatedEntries, curatedCount: curatedEntries.length, userCount: 0 };
  }

  const excludeDomains = await boardExcludeDomains(
    env,
    curatedEntries.map((e) => e.domain),
  );
  const userSubmitted = index.rows.filter((l) => !excludeDomains.has(l.domain) && isBoardListable(l));
  const userEntries: WebBoardEntry[] = userSubmitted.map((l) =>
    withRegistryFlag(
      {
        domain: l.domain,
        url: `https://${l.domain}/`,
        name: l.name,
        description: '',
        score_pct: l.score_pct,
        score: l.score,
        scored_at: l.scored_at,
        curated: false,
      },
      rowRegistryOutdated(l.registry_fingerprint, current),
    ),
  );
  return {
    entries: curatedEntries.concat(userEntries),
    curatedCount: curatedEntries.length,
    userCount: userEntries.length,
  };
}

/**
 * The newest day among the rows a board shows. A board page shows those
 * rows, so it is dated no earlier; a row without a date that parses moves
 * nothing.
 */
export function newestScoredDay(rows: readonly { scored_at?: string }[]): string | null {
  return newestDay(rows.map((row) => shortDate(row.scored_at)));
}
