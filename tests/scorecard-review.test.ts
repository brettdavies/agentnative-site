// The star rating a search result may show for a scorecard comes from one
// Review node. It may appear only where the page is indexable, its printed
// headline clears the score floor, and the target is not anc's own; every
// field states only what the page itself shows.

import { describe, expect, test } from 'bun:test';
import { buildScorecardBody, toolLink } from '../src/shared/scorecard-format.mjs';
import { isOwnCliTarget, type ReviewInput, scorecardReviewJsonLd } from '../src/shared/scorecard-review';
import { CANONICAL_SITE_URL } from '../src/shared/site-url';

const ORG = { '@id': `${CANONICAL_SITE_URL}/#organization` };

const cli = (overrides: Partial<ReviewInput> = {}): ReviewInput => ({
  indexable: true,
  headline: 70,
  own: false,
  item: { lane: 'cli', name: 'ripgrep', url: 'https://github.com/BurntSushi/ripgrep' },
  auditDay: '2026-12-01',
  ...overrides,
});

describe('scorecardReviewJsonLd', () => {
  test('an indexable page at the floor rates its tool out of 100, by the Organization', () => {
    expect(scorecardReviewJsonLd(cli())).toEqual({
      '@type': 'Review',
      itemReviewed: {
        '@type': 'SoftwareApplication',
        name: 'ripgrep',
        applicationCategory: 'DeveloperApplication',
        url: 'https://github.com/BurntSushi/ripgrep',
      },
      reviewRating: { '@type': 'Rating', ratingValue: 70, bestRating: 100, worstRating: 0 },
      author: ORG,
      publisher: ORG,
      datePublished: '2026-12-01',
    });
  });

  test('a website item is a WebApplication with its name and audited URL', () => {
    const node = scorecardReviewJsonLd(
      cli({ headline: 82, item: { lane: 'web', name: 'Example', url: 'https://app.example.com/' } }),
    );
    expect(node?.itemReviewed).toEqual({ '@type': 'WebApplication', name: 'Example', url: 'https://app.example.com/' });
    expect(node?.reviewRating).toEqual({ '@type': 'Rating', ratingValue: 82, bestRating: 100, worstRating: 0 });
  });

  test('a headline one point below the floor gets no node', () => {
    expect(scorecardReviewJsonLd(cli({ headline: 69 }))).toBeNull();
  });

  test('a headline that is not a number gets no node', () => {
    expect(scorecardReviewJsonLd(cli({ headline: '85' }))).toBeNull();
    expect(scorecardReviewJsonLd(cli({ headline: Number.NaN }))).toBeNull();
    expect(scorecardReviewJsonLd(cli({ headline: undefined }))).toBeNull();
  });

  test('a page that is not indexable gets no node at any score', () => {
    expect(scorecardReviewJsonLd(cli({ indexable: false, headline: 90 }))).toBeNull();
  });

  test("anc's own entry gets no node at any score", () => {
    expect(scorecardReviewJsonLd(cli({ own: true, headline: 100 }))).toBeNull();
  });

  test('an unknown audit day states no datePublished rather than another date', () => {
    const node = scorecardReviewJsonLd(cli({ auditDay: null }));
    expect(node).not.toBeNull();
    expect(Object.hasOwn(node ?? {}, 'datePublished')).toBe(false);
  });

  test('a tool with no link states no url', () => {
    const node = scorecardReviewJsonLd(cli({ item: { lane: 'cli', name: 'ouch', url: null } }));
    expect(node?.itemReviewed).toEqual({
      '@type': 'SoftwareApplication',
      name: 'ouch',
      applicationCategory: 'DeveloperApplication',
    });
  });
});

describe('toolLink', () => {
  const minimalScorecard = {
    badge: { score_pct: 80, eligible: true },
    results: [],
    tool: { name: 't', binary: 't', version: '1' },
  };
  const printedHref = (tool: Parameters<typeof toolLink>[0]): string | null => {
    const html = buildScorecardBody({ name: 't', binary: 't', ...tool }, minimalScorecard, { hideBreadcrumb: true });
    return /<a href="([^"]+)" rel="nofollow"(?: referrerpolicy="[^"]+")?>/.exec(html)?.[1] ?? null;
  };

  const cases: Array<[string, Parameters<typeof toolLink>[0], string | null]> = [
    [
      'the repository first',
      {
        repo: 'BurntSushi/ripgrep',
        url: 'https://example.com',
        packageRef: { pm: 'cargo-binstall', package: 'ripgrep' },
      },
      'https://github.com/BurntSushi/ripgrep',
    ],
    [
      'else the homepage',
      { url: 'https://example.com/tool', packageRef: { pm: 'cargo-binstall', package: 'ripgrep' } },
      'https://example.com/tool',
    ],
    [
      'else the package page',
      { packageRef: { pm: 'cargo-binstall', package: 'ripgrep' } },
      'https://crates.io/crates/ripgrep',
    ],
    ['nothing for a tool with none', {}, null],
  ];

  for (const [name, tool, expected] of cases) {
    test(`${name}, matching the link the page prints`, () => {
      expect(toolLink(tool)?.url ?? null).toBe(expected);
      expect(printedHref(tool)).toBe(expected);
    });
  }
});

describe('isOwnCliTarget', () => {
  test('a target, branch target, or registry repo under the operator account is own, whatever its case', () => {
    expect(isOwnCliTarget('brettdavies/agentnative-cli')).toBe(true);
    expect(isOwnCliTarget('BrettDavies/xurl-rs@main')).toBe(true);
    expect(isOwnCliTarget('brettdavies/xurl-rs')).toBe(true);
  });

  test('a bare binary is own when its install package is a path under the operator account', () => {
    expect(isOwnCliTarget('bird', 'brettdavies/tap/bird')).toBe(true);
  });

  test('anything else is not own', () => {
    expect(isOwnCliTarget('o/r@main')).toBe(false);
    expect(isOwnCliTarget('ripgrep')).toBe(false);
    expect(isOwnCliTarget('bird', 'bird')).toBe(false);
    expect(isOwnCliTarget('BurntSushi/ripgrep')).toBe(false);
    expect(isOwnCliTarget('o/r', 'brettdavies/tap/bird')).toBe(false);
  });
});
