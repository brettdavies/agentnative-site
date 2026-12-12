// GET /sitemap.xml: the build's sitemap, dated where only stored scorecards
// know the day. A curated website result takes the day its board row's
// audit ran. `/` and `/scorecards` take the later of their build date and
// the newest row their board shows, the day each page states. The `<loc>`
// list is the build's plus each listed board row whose page search may index,
// dated by the day its audit ran.
//
// The file reads the same board data as the pages it dates, so it is cached
// the same way: HIT-min under the tag the board rebuild already purges.

import { SCORECARDS_PATH, scorePath } from '../shared/audit-routes';
import { shortDate } from '../shared/result-spine';
import { CANONICAL_SITE_URL } from '../shared/site-url';
import { appendSitemapEntries, raiseSitemapDates } from '../shared/sitemap-entry';
import { newestScoredDay, resolveBoardEntries, type WebBoardEnv } from './audit-web/board';
import { getAggregate } from './audit-web/cache';
import { homeTag } from './audit-web/hit-min-tags';
import { scoresOf } from './audit-web/summary-model';
import { clearsWebIndexableFloor } from './audit-web/summary-render';
import { applyHeaders } from './headers';
import { SPEC_VERSION } from './spec-version.gen';

export const SITEMAP_PATH = '/sitemap.xml';

/**
 * Names crawlers request for a sitemap the site never published; each
 * redirects to `SITEMAP_PATH`. Kept apart from `RETIRED_REDIRECTS`, whose rows
 * are retired paths the release postflight mirrors one for one.
 */
export const SITEMAP_GUESS_PATHS: ReadonlySet<string> = new Set(['/sitemap.xml.gz', '/sitemaps.xml']);

export async function serveSitemap(upstream: Response, env: WebBoardEnv, request: Request): Promise<Response> {
  const [xml, board, frontpage] = await Promise.all([
    upstream.text(),
    resolveBoardEntries(env, 'all'),
    getAggregate(env, 'leaderboard-frontpage', SPEC_VERSION),
  ]);
  const days = new Map<string, string | null>([
    ['/', newestScoredDay(frontpage?.entries ?? [])],
    [SCORECARDS_PATH, newestScoredDay(board.entries)],
  ]);
  for (const row of board.entries) {
    if (row.curated) days.set(scorePath(row.domain), shortDate(row.scored_at));
  }
  // The floor the page itself applies, so the list never names a noindex page.
  const indexable = board.entries
    .filter((row) => !row.curated && clearsWebIndexableFloor(scoresOf(row).relative))
    .map((row) => ({ loc: `${CANONICAL_SITE_URL}${scorePath(row.domain)}`, lastmod: shortDate(row.scored_at) }));
  const headers = new Headers(upstream.headers);
  headers.delete('etag');
  headers.delete('last-modified');
  return applyHeaders(
    new Response(
      appendSitemapEntries(
        raiseSitemapDates(xml, (pathname) => days.get(pathname) ?? null),
        indexable,
      ),
      {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      },
    ),
    { request, servedMarkdown: false, pathname: SITEMAP_PATH, cache: { klass: 'hit-min', tag: homeTag() } },
  );
}
