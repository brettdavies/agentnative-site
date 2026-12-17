// Both boards are one document at /scorecards, so a score page's parent crumb
// picks the pane with its link and names the bare path in its JSON-LD, which is
// the canonical that document declares.

import { describe, expect, test } from 'bun:test';
import { breadcrumbJsonLd, breadcrumbTrail, renderBreadcrumbNav } from '../src/shared/breadcrumb';

const BASE = 'https://anc.dev';

function leaderboardCrumb(path: string) {
  const trail = breadcrumbTrail(path);
  const href = /<a href="([^"]*)">Leaderboard<\/a>/.exec(renderBreadcrumbNav(trail))?.[1];
  const ld = breadcrumbJsonLd(trail, BASE) as { itemListElement: Array<{ name: string; item: string }> };
  return { href, item: ld.itemListElement.find((i) => i.name === 'Leaderboard')?.item };
}

describe("the leaderboard crumb on a score page follows the target's lane", () => {
  test.each([
    ['a CLI tool', '/score/ripgrep', '/scorecards?lane=cli'],
    ['a branch-scoped repo', '/score/o/r@feature', '/scorecards?lane=cli'],
    ['a website', '/score/anc.dev', '/scorecards?lane=web'],
    ['a target the classifier refuses', '/score/api', '/scorecards'],
  ])('%s', (_label, path, href) => {
    expect(leaderboardCrumb(path)).toEqual({ href, item: `${BASE}/scorecards` });
  });
});
