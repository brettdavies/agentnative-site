// Guard: content/changelog.md links the site's own pages by relative path.
//
// Each release adds a hand-written entry to this page. A relative link resolves
// against whichever origin serves the HTML page (production, staging, a local
// preview), and the build absolutifies the markdown twin's links on its own, so
// an entry that hard-codes the site's host sends staging and local readers to
// production.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { retiredRedirectFor } from '../src/shared/audit-routes';
import { ARD_LEGACY_PATH } from '../src/shared/mcp-discovery';
import { MCP_DESCRIPTOR_ALIAS_PATHS } from '../src/worker/mcp/descriptor-paths';
import { SITEMAP_GUESS_PATHS } from '../src/worker/sitemap';

const SOURCE = readFileSync(new URL('../content/changelog.md', import.meta.url), 'utf8');
const OWN_HOST_URL =
  /(?:https?:)?\/\/(?:(?:www\.)?anc\.dev|(?:[a-z0-9-]+\.)+workers\.dev|localhost|127\.0\.0\.1)\b[^\s)>\]"']*/gi;

describe('content/changelog.md', () => {
  test('links to the site carry no absolute anc.dev, workers.dev, or localhost URL', () => {
    const absolute = [...SOURCE.matchAll(OWN_HOST_URL)].map((m) => m[0]);
    expect(absolute).toEqual([]);
  });

  // A crawler that follows a link to a redirect spends a second request on it.
  test('links to the site name final URLs, not paths the Worker redirects', () => {
    const redirected = (path: string) =>
      path === ARD_LEGACY_PATH ||
      MCP_DESCRIPTOR_ALIAS_PATHS.has(path) ||
      SITEMAP_GUESS_PATHS.has(path) ||
      retiredRedirectFor(path) !== null;
    const destinations = [...SOURCE.matchAll(/\]\((\/[^)\s#]*)/g)].map((m) => m[1]);
    expect(destinations.filter(redirected)).toEqual([]);
  });
});
