// The Review node that lets a search result show a scorecard's rating. One
// builder serves the build's curated pages and the Worker's result pages, so
// the two render paths cannot disagree about which pages are marked or what
// the node states.
//
// A page is marked only when it is indexable, its printed headline clears the
// score floor, and its target is not anc's own: the marked set stays inside the
// indexed set, and anc never rates itself. The reviewed item states only what
// the page shows, so it carries no operating system, price, or aggregate.
//
// Imported by the build and the Worker, so it stays a pure module.

import { clearsScoreFloor } from './score-floor';
import { CANONICAL_SITE_URL } from './site-url';

/**
 * The stand-in the Worker's shell template carries after its breadcrumb slot.
 * It serializes to a quoted token inside the graph that `substituteShell`
 * swaps for the node, or removes along with its separating comma.
 */
export const REVIEW_JSONLD_TOKEN = '{{REVIEW_JSONLD}}';

// The GitHub account anc's own tools live under. A new operator-owned account
// would need adding here, or its tools would be rated.
const OWN_GITHUB_OWNER = 'brettdavies';

// The emitter names the same node `${base}/#organization`, and every caller
// leaves base at the canonical site.
const ORGANIZATION_REF = { '@id': `${CANONICAL_SITE_URL}/#organization` } as const;

export type ReviewedItem =
  | { lane: 'cli'; name: string; url: string | null }
  | { lane: 'web'; name: string; url: string };

export type ReviewInput = {
  indexable: boolean;
  /** The headline the page prints, read through the function it prints it with. */
  headline: unknown;
  own: boolean;
  item: ReviewedItem;
  /** The `YYYY-MM-DD` day of the audit, or null when the page cannot state it. */
  auditDay: string | null;
};

export type ReviewNode = Record<string, unknown>;

function itemNode(item: ReviewedItem): ReviewNode {
  if (item.lane === 'web') return { '@type': 'WebApplication', name: item.name, url: item.url };
  return {
    '@type': 'SoftwareApplication',
    name: item.name,
    applicationCategory: 'DeveloperApplication',
    ...(item.url ? { url: item.url } : {}),
  };
}

/** The page's Review node, or null when the page carries none. */
export function scorecardReviewJsonLd(input: ReviewInput): ReviewNode | null {
  if (!input.indexable || input.own || !clearsScoreFloor(input.headline)) return null;
  return {
    '@type': 'Review',
    itemReviewed: itemNode(input.item),
    reviewRating: { '@type': 'Rating', ratingValue: input.headline, bestRating: 100, worstRating: 0 },
    author: ORGANIZATION_REF,
    publisher: ORGANIZATION_REF,
    ...(input.auditDay ? { datePublished: input.auditDay } : {}),
  };
}

/**
 * Whether a CLI target is anc's own. The owner is the first segment of an
 * `owner/repo` target, a branch target, or a registry repo; for a bare binary
 * it is the first segment of the stored install package when that package is
 * a path, as a Homebrew tap formula's is. Compared without regard to case,
 * as GitHub compares account names.
 */
export function isOwnCliTarget(target: string, installPackage?: unknown): boolean {
  const path = target.includes('/') ? target : typeof installPackage === 'string' ? installPackage : '';
  const slash = path.indexOf('/');
  return slash > 0 && path.slice(0, slash).toLowerCase() === OWN_GITHUB_OWNER;
}
