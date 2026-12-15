// Small build helpers: sorted principle glob, filename parsing, HTML escaping.
// Kept separate from build.mjs so tests/build.test.ts can import directly.

import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDay } from '../shared/page-date';
import { CANONICAL_SITE_URL } from '../shared/site-url';
import { renderFrontmatter } from '../shared/twin-frontmatter';

const PRINCIPLE_FILENAME_RE = /^p(\d+)-([a-z0-9-]+)\.md$/;

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];

/**
 * Spell a small count as an English word for display prose ("eight
 * principles"), falling back to the numeral past twelve.
 *
 * @param {number} n
 * @returns {string}
 */
export function countWord(n) {
  return NUMBER_WORDS[n] ?? String(n);
}

/**
 * Return principle markdown files, sorted by their leading `p<n>-` numeric
 * prefix (not lexicographic — `p10` should follow `p9`, not `p1`).
 *
 * @param {string} dir Directory containing `p<n>-<slug>.md` files.
 * @returns {Promise<string[]>} Absolute file paths in numeric order.
 */
export async function sortedGlob(dir) {
  const entries = await readdir(dir);
  const matched = entries
    .map((name) => ({ name, match: name.match(PRINCIPLE_FILENAME_RE) }))
    .filter((e) => e.match !== null)
    .map((e) => ({ name: e.name, n: Number(e.match[1]) }))
    .sort((a, b) => a.n - b.n);

  return matched.map((e) => join(dir, e.name));
}

/**
 * Extract `{n, slug}` from a principle filename (or full path).
 * Throws if the name does not match `p<n>-<slug>.md`.
 *
 * @param {string} filename Either `p3-progressive-help-discovery.md` or an
 *                          absolute path ending in such a filename.
 * @returns {{ n: number, slug: string }}
 */
export function parseFilename(filename) {
  const base = filename.includes('/') ? filename.slice(filename.lastIndexOf('/') + 1) : filename;
  const match = base.match(PRINCIPLE_FILENAME_RE);
  if (!match) {
    throw new Error(`parseFilename: "${base}" does not match p<n>-<slug>.md`);
  }
  return { n: Number(match[1]), slug: match[2] };
}

// Worker-safe primitives + constants live in `src/shared/scorecard-format.mjs`
// so both the build (Node) and the Worker (Cloudflare runtime) can import
// them without dragging in this file's fs.readFileSync calls. Re-exported
// here for backward compat with existing build-side callers.
export {
  BONUS_GROUPS,
  escHtml,
  PRINCIPLE_GROUPS,
  PRINCIPLE_NAMES,
} from '../shared/scorecard-format.mjs';

// =====================================================================
// Version constants — four distinct concepts, three files plus per-scorecard.
// =====================================================================
//
// 1. SPEC_VERSION  — the version of the spec this repo holds, frozen at 0.8.0
//    (src/data/spec/VERSION). It keys stored scorecards and board aggregates,
//    so a changed value would orphan them. NOT used for any user-visible
//    surface — the spec's version and the site prose's reconciliation are
//    different events.
//
// 2. SITE_SPEC_VERSION — the spec version this site's principle prose has
//    been *reconciled to* (content/principles/VERSION). Bumped MANUALLY by
//    the contributor who reconciles content/principles/p*-*.md against
//    src/data/spec/. Never above SPEC_VERSION; a lag is honest (footer
//    correctly says the site hasn't caught up yet). USED BY: site footer and
//    the OG card (scripts/og/generate.ts reads the same file).
//
// 3. ANC_VERSION — the currently-published `anc` binary release
//    (src/data/anc/VERSION). Updated by `./scripts/sync-cli-version.sh`,
//    which fetches Cargo.toml [package].version from agentnative-cli's
//    latest v* tag. Read by test fixtures so they auto-track when anc
//    releases instead of hardcoding a stale literal. NOT used directly
//    by runtime response shape — production anc_version comes from
//    `anc --version` exec output in the sandbox at score time.
//
// 4. (Per-scorecard `spec_version` field) — what `anc` was compiled against
//    when it produced that scorecard. NOT a global constant; lives in each
//    scorecards/<name>-v<ver>.json. USED BY: per-tool badge SVGs (passed
//    explicitly into renderBadgeSvg).
//
// All three files are read at module load, fail-fast on missing.
// =====================================================================

const SPEC_VERSION_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'spec', 'VERSION');
const SITE_SPEC_VERSION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'content',
  'principles',
  'VERSION',
);
const ANC_VERSION_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'anc', 'VERSION');

function readVersionFile(path, remediation) {
  try {
    return readFileSync(path, 'utf8').trim();
  } catch (err) {
    throw new Error(`Could not read ${path}: ${err.message}\n${remediation}`);
  }
}

export const SPEC_VERSION = readVersionFile(
  SPEC_VERSION_PATH,
  'Restore src/data/spec/VERSION (the frozen spec version, a one-line semver), then retry.',
);

export const SITE_SPEC_VERSION = readVersionFile(
  SITE_SPEC_VERSION_PATH,
  'Create content/principles/VERSION with the spec version this site is reconciled to (one-line semver).',
);

export const ANC_VERSION = readVersionFile(
  ANC_VERSION_PATH,
  'Run ./scripts/sync-cli-version.sh to vendor the latest agentnative-cli release version, then retry.',
);

/**
 * Resolve the base URL for links a reader or agent NAVIGATES — llms.txt
 * entries, markdown cross-links, endpoint directories, skill pointers.
 * These follow the host the build targets, so a staging visitor who
 * follows one stays on staging.
 *
 * `PUBLIC_BASE_URL` is what the staging deploy job sets; production
 * leaves it unset and lands on the canonical host.
 *
 * @param {string=} baseUrl — explicit override (optional)
 * @returns {string}
 */
export function resolveBaseUrl(baseUrl) {
  return (baseUrl ?? process.env.PUBLIC_BASE_URL ?? CANONICAL_SITE_URL).replace(/\/$/, '');
}

/**
 * Resolve the base URL for CANONICAL/SEO metadata — `<link
 * rel="canonical">`, `og:url`, sitemap `<loc>`, markdown-twin frontmatter
 * `url`. Deliberately ignores `PUBLIC_BASE_URL`: "canonical" names where
 * the real thing lives, and a staging build that declares itself
 * canonical tells crawlers staging is the authority.
 *
 * @param {string=} baseUrl — explicit override, for tests
 * @returns {string}
 */
export function canonicalBaseUrl(baseUrl) {
  return (baseUrl ?? CANONICAL_SITE_URL).replace(/\/$/, '');
}

/**
 * Rewrite every non-ASCII character of a JSON text as a `\\uXXXX` escape. The
 * result parses to the same value and carries only ASCII bytes, which the
 * operational discovery documents must (a client that decodes them as Latin-1
 * would otherwise show mojibake).
 *
 * @param {string} json
 * @returns {string}
 */
export function escapeNonAscii(json) {
  return json.replace(/[\u0080-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/**
 * Produce an ISO-8601 Z-suffixed timestamp one year from now. Used by
 * the security.txt emitter (RFC 9116 `Expires:` field requires a future
 * timestamp; per the RFC the field SHOULD be at most one year from
 * publication). Caller passes the result verbatim.
 *
 * @returns {string}
 */
export function expiresInOneYearIso() {
  const now = new Date();
  const expires = new Date(now);
  expires.setUTCFullYear(now.getUTCFullYear() + 1);
  return expires.toISOString();
}

/**
 * Rewrite site-root-relative markdown links to absolute URLs.
 *
 * Source markdown authors site-internal links as `[text](/p3)` so HTML pages
 * stay portable across hosts (anc.dev, staging, local dev). The `.md` twin —
 * fetched directly by agents — must self-resolve, so we absolutify those
 * targets at emit time. Idempotent: links that are already absolute pass
 * through unchanged.
 *
 * Targets: standard links `[text](/path)`, optional reference titles
 * `[text](/path "title")`, and image links `![alt](/path)`. Skips
 * protocol-relative `//host/path` and intra-document fragments `(#anchor)`.
 *
 * @param {string} markdown
 * @param {string=} baseUrl — explicit override; defaults via resolveBaseUrl
 * @returns {string}
 */
export function absolutifyMarkdownLinks(markdown, baseUrl) {
  const base = resolveBaseUrl(baseUrl);
  return markdown.replace(/(!?\])\(\s*(\/[^)\s]*)(\s+"[^"]*")?\s*\)/g, (match, bracket, path, title) => {
    if (path.startsWith('//')) return match;
    return `${bracket}(${base}${path}${title ?? ''})`;
  });
}

/**
 * Compose a complete markdown-twin string: frontmatter block followed by
 * the link-absolutified body. Emitters and the principle byte-equivalence
 * invariant both call this, so there is exactly one definition of a
 * twin's bytes.
 *
 * The two halves resolve against different bases on purpose. Frontmatter
 * `url` is the twin's canonical declaration, so it pins to the canonical
 * host; the body's cross-links are navigation within this deployment, so
 * they follow the build's target host. On a production build the two
 * coincide; on a staging build they must not.
 *
 * @param {{ title: string, description: string, canonicalPath: string, dateModified: string }} meta
 *   `dateModified` is the page's `YYYY-MM-DD` content date (content-dates.mjs).
 * @param {string} bodyMarkdown
 * @param {string=} baseUrl — explicit override for the navigational half
 * @returns {string}
 */
export function composeTwin(meta, bodyMarkdown, baseUrl) {
  return renderFrontmatter(twinMeta(meta, baseUrl)) + absolutifyMarkdownLinks(bodyMarkdown, baseUrl);
}

/**
 * A built page's twin metadata: the canonical `url`, and a description
 * whose links resolve, for a twin whose front matter its body builder
 * writes (a result twin's block also names the page's representations).
 *
 * @param {{ title: string, description: string, canonicalPath: string, dateModified: string }} meta
 * @param {string=} baseUrl — explicit override for the description's links
 * @returns {import('../shared/twin-frontmatter.ts').TwinMeta}
 */
export function twinMeta({ title, description, canonicalPath, dateModified }, baseUrl) {
  if (!isDay(dateModified)) {
    throw new Error(`twinMeta: ${canonicalPath} needs a YYYY-MM-DD dateModified; got "${dateModified}"`);
  }
  // A description is plain text, so this changes nothing today; it keeps the
  // twin surface's promise that every link self-resolves for a description
  // that does carry a site-relative one.
  return {
    title,
    description: absolutifyMarkdownLinks(description, baseUrl),
    url: `${canonicalBaseUrl()}${canonicalPath}`,
    dateModified,
  };
}
