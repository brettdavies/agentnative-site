// Worker-safe shared primitives used by BOTH the build (scorecards-render.mjs,
// runs in Node) AND the Worker (the unified result route, runs in the
// Cloudflare runtime).
//
// Single source of truth for:
//   - Principle name + group constants (PRINCIPLE_NAMES, generated from the principle page
//     titles; PRINCIPLE_GROUPS; BONUS_GROUPS)
//   - groupToPrincipleNum derivation
//   - topIssues extractor (FAIL > WARN, capped)
//   - The CLI result body and markdown twin every CLI result page renders,
//     curated or live
//
// The HTML escaper and the meter live in their own modules and are
// re-exported here so every importer keeps one import site.
//
// Pure module — no Node imports, no fs reads, no `process.env`. Lives under
// `src/shared/` so the dependency direction is obvious: build code and worker
// code both depend on `shared/`, never the other way around.

import { escHtml } from './esc-html.ts';
import { PRINCIPLE_NAMES } from './principle-names.gen.mjs';
import { renderBigScore, renderResultSpine, resultFrontMatter, shortDate } from './result-spine.ts';
import { SCORE_FLOOR_PCT } from './score-floor.ts';
import { CANONICAL_SITE_URL } from './site-url';

export { escHtml } from './esc-html.ts';
export { bandOf, renderMeter } from './meter.ts';
export { PRINCIPLE_NAMES };

/**
 * Headline obligation tier for a principle. P1-P7 carry MUST-tier
 * definitions; P8's anchor requirement (p8-should-bundle-exists) is
 * SHOULD-tier. Shared by the homepage spec index, the /p{N} tier tag,
 * and the scorecard principle rows.
 *
 * @param {number} n
 * @returns {'MUST' | 'SHOULD'}
 */
export function principleTier(n) {
  return n === 8 ? 'SHOULD' : 'MUST';
}

export const PRINCIPLE_GROUPS = Object.keys(PRINCIPLE_NAMES);

export const BONUS_GROUPS = ['CodeQuality', 'ProjectStructure'];

// Display labels for the 7-status taxonomy (scorecard schema 0.6). Two values
// carry punctuation a bare `.toUpperCase()` can't produce: `opt_out` → `OPT-OUT`
// and `n_a` → `N/A`. Both the HTML check rows (scorecards-render.mjs) and the
// markdown twin (formatCheckRowMarkdown) read from here so the two surfaces
// stay byte-aligned. Unknown statuses fall back to uppercase, so a future CLI
// status renders legibly before this map learns about it.
const STATUS_LABELS = {
  pass: 'PASS',
  warn: 'WARN',
  fail: 'FAIL',
  opt_out: 'OPT-OUT',
  n_a: 'N/A',
  skip: 'SKIP',
  error: 'ERROR',
};

/**
 * Map a check status to its display label.
 *
 * @param {string} status
 * @returns {string}
 */
export function statusLabel(status) {
  return STATUS_LABELS[status] ?? String(status).toUpperCase();
}

/**
 * Map an audit group string like "P3" to a principle number (3), or null
 * for bonus groups (CodeQuality / ProjectStructure).
 *
 * @param {string} group
 * @returns {number | null}
 */
export function groupToPrincipleNum(group) {
  const m = group.match(/^P(\d+)$/);
  return m ? Number(m[1]) : null;
}

/**
 * Extract the top failing/warning audits from a scorecard, FAIL before WARN.
 * Used by both the build (per-tool page top-issues block) and the Worker
 * (live-score summary top-issues block).
 *
 * @template {{ status: string; label: string; group: string; evidence: string | null }} T
 * @param {{ results?: T[] }} scorecard
 * @param {number} limit
 * @returns {T[]}
 */
export function extractTopIssues(scorecard, limit = 3) {
  if (!scorecard || !Array.isArray(scorecard.results)) return [];
  const issues = scorecard.results.filter((r) => r.status === 'fail' || r.status === 'warn');
  const order = { fail: 0, warn: 1 };
  issues.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  return issues.slice(0, limit);
}

/**
 * Format a single audit as a markdown table row. Both the static
 * `/score/<tool>.md` (full audit table) and the live `/live-score/<binary>.md`
 * (top-3 issues table) emit the same row shape, so this is the single
 * source of truth.
 *
 * Principle group codes (`P1..P7`) link to the principle page; bonus
 * groups (`CodeQuality`, `ProjectStructure`) stay as plain text. Evidence
 * and label strings have `|` escaped so user-controlled evidence with
 * pipes (shell pipelines, table syntax) doesn't fracture the table.
 *
 * Links use a site-relative path by default. Callers serving markdown
 * twins that may be fetched cross-origin can pass an absolute baseUrl
 * (e.g., `https://anc.dev`); absolutifyMarkdownLinks does the same
 * rewrite for site-relative `(/path)` links after the fact, so either
 * call style produces a self-resolving twin.
 *
 * @param {{ status: string; label: string; group: string; evidence: string | null }} check
 * @param {{ baseUrl?: string }} [opts]
 * @returns {string}
 */
export function formatAuditRowMarkdown(check, opts = {}) {
  const baseUrl = (opts.baseUrl ?? '').replace(/\/$/, '');
  const pNum = groupToPrincipleNum(check.group);
  const groupLabel = pNum ? `[${check.group}](${baseUrl}/p${pNum})` : check.group;
  const evidence = (check.evidence ?? '').replaceAll('|', '\\|');
  const label = check.label.replaceAll('|', '\\|');
  return `| ${statusLabel(check.status)} | ${label} | ${groupLabel} | ${evidence} |`;
}

/**
 * Emit a complete markdown audit table (header + rows). When `checks` is
 * empty, returns an empty array so the caller can decide what to put in
 * its place (e.g., a "no issues" message).
 *
 * @param {Array<{status:string,label:string,group:string,evidence:string|null}>} checks
 * @param {{ baseUrl?: string }} [opts]
 * @returns {string[]} markdown lines
 */
export function formatAuditTableMarkdownLines(checks, opts = {}) {
  if (checks.length === 0) return [];
  return [
    '| Status | Audit | Principle | Evidence |',
    '|--------|-------|-----------|----------|',
    ...checks.map((c) => formatAuditRowMarkdown(c, opts)),
  ];
}

// -------------------------------------------------------------------
// Scoring + per-section HTML/markdown renderers shared by the build
// pipeline (src/build/scorecards-render.mjs) and the Worker result route
// (src/worker/audit/result.ts). Single source of truth so a curated page
// and a live page stay structurally aligned.
// -------------------------------------------------------------------

// Badge eligibility floor (percent): the shared score floor, under the name
// the badge copy, the band colors in src/build/badge.mjs, and the leaderboard
// callout import.
export const BADGE_ELIGIBILITY_FLOOR_PCT = SCORE_FLOOR_PCT;

// Evidence prefix the CLI emits for any check suppressed by `--audit-profile`.
// Mirrors `SUPPRESSION_EVIDENCE_PREFIX` in agentnative/src/principles/registry.rs
// — the trailing space is part of the documented contract.
const AUDIT_PROFILE_SUPPRESSION_PREFIX = 'suppressed by audit_profile: ';

/**
 * Map principle groups to pass/partial/fail/skip and return the met-of-total
 * principle count. Bonus groups (CodeQuality, ProjectStructure) are excluded
 * from the count.
 *
 * @param {{ results?: Array<{ group: string, status: string }> } | null} scorecard
 * @returns {{ met: number, total: number, details: Array<{ group: string, status: string }> }}
 */
export function computePrincipleScore(scorecard) {
  if (!scorecard || !Array.isArray(scorecard.results)) {
    return { met: 0, total: PRINCIPLE_GROUPS.length, details: [] };
  }
  const details = [];
  for (const group of PRINCIPLE_GROUPS) {
    const checks = scorecard.results.filter((r) => r.group === group);
    if (checks.length === 0) {
      details.push({ group, status: 'skip' });
      continue;
    }
    const hasFail = checks.some((r) => r.status === 'fail');
    const hasWarn = checks.some((r) => r.status === 'warn');
    if (hasFail) details.push({ group, status: 'fail' });
    else if (hasWarn) details.push({ group, status: 'partial' });
    else details.push({ group, status: 'pass' });
  }
  const met = details.filter((d) => d.status === 'pass').length;
  return { met, total: PRINCIPLE_GROUPS.length, details };
}

// Detect a Skip whose evidence indicates audit_profile suppression and
// extract the category name. Returns null for organic Skips.
function suppressionCategory(check) {
  if (check.status !== 'skip' || !check.evidence) return null;
  if (!check.evidence.startsWith(AUDIT_PROFILE_SUPPRESSION_PREFIX)) return null;
  return check.evidence.slice(AUDIT_PROFILE_SUPPRESSION_PREFIX.length);
}

// Hidden from view, not from the accessibility tree: each cell keeps a
// column header a screen reader can announce.
const AUDIT_TABLE_HEAD = `      <thead class="visually-hidden">
        <tr>
          <th scope="col">Status</th>
          <th scope="col">Check</th>
          <th scope="col">Evidence</th>
        </tr>
      </thead>`;

/**
 * Render an array of checks as `<tr>` rows for an audit table. Same
 * markup the static `/score/<tool>` page emits.
 *
 * @param {Array<{ status: string, label: string, evidence: string | null }>} checks
 * @returns {string}
 */
export function renderAuditRows(checks) {
  return checks
    .map((check) => {
      const category = suppressionCategory(check);
      const rowClass = category ? 'audit audit--skip audit--suppressed' : `audit audit--${escHtml(check.status)}`;
      const label = category ? `N/A by ${escHtml(category)}` : escHtml(statusLabel(check.status));
      const evidence = check.evidence ? escHtml(check.evidence) : '';
      return `        <tr class="${rowClass}">
          <td class="audit__status">${label}</td>
          <td class="audit__label">${escHtml(check.label)}</td>
          <td class="audit__evidence">${evidence}</td>
        </tr>`;
    })
    .join('\n');
}

const AUDIENCE_COPY = {
  mixed:
    'This tool sends mixed signals: some agent-readable affordances are present, others are not. Treat the warnings below as friction points, not defects.',
  'human-primary':
    'This tool appears optimized for human use, not agents. P1/P2/P6/P7 warnings below reflect that audience choice rather than defects.',
};

// Mirrors the SUPPRESSION_TABLE in agentnative/src/principles/registry.rs.
// Keep in sync with the CLI when the table changes upstream.
const AUDIT_PROFILE_COPY = {
  'human-tui':
    'Scored as a TUI: the non-interactive audits (P1) and the SIGPIPE audit (P6) have been suppressed — TUI apps intercept the TTY by design and install their own signal handlers.',
  'file-traversal':
    'Scored as a file-traversal tool: subcommand-shape applicability filters already produce the expected Skip outcomes for fd/find-style tools, so no audits are explicitly suppressed by this profile today.',
  'posix-utility':
    'Scored as a POSIX utility: the non-interactive audits (P1) have been suppressed — POSIX utilities use stdin as their primary input, satisfying the no-prompt requirement vacuously.',
  'diagnostic-only':
    'Scored as a diagnostic-only tool: the dry-run audit (P5) has been suppressed — read-only tools perform no writes, so the write-safety mutation-boundary requirement does not apply.',
};

/**
 * Render the audience/audit-profile informational banner. Empty string
 * when there's nothing to surface (no audience signal AND no profile, or
 * agent-optimized with no profile).
 *
 * @param {string | null | undefined} audience
 * @param {string | null | undefined} auditProfile
 * @returns {string}
 */
export function renderAudienceBanner(audience, auditProfile) {
  const hasAudienceSignal = audience && audience !== 'agent-optimized';
  if (!hasAudienceSignal && !auditProfile) return '';

  const lines = [];
  if (hasAudienceSignal) {
    lines.push(
      `<p class="audience-banner__headline">Audience signal: <strong>${escHtml(audience)}</strong></p>`,
      `<p class="audience-banner__copy">${escHtml(AUDIENCE_COPY[audience] ?? `This tool was classified as ${audience}.`)}</p>`,
    );
  }
  if (auditProfile) {
    const profileCopy =
      AUDIT_PROFILE_COPY[auditProfile] ??
      `Scored under audit profile <code>${escHtml(auditProfile)}</code>: some checks have been suppressed by category.`;
    lines.push(
      `<p class="audience-banner__profile"><span class="audit-profile-pill">${escHtml(auditProfile)}</span> ${profileCopy}</p>`,
    );
  }
  lines.push(
    '<p class="audience-banner__note">This is an informational signal, not an authoritative verdict — see <a href="/methodology#what-the-audience-signal-is-and-is-not">methodology</a>. The per-audit evidence below is the ground truth.</p>',
  );

  return `<section class="scorecard-audience-banner">
  ${lines.join('\n  ')}
</section>
`;
}

/**
 * Format `run.duration_ms` as a human-readable interval, or null on bad input.
 * @param {unknown} ms
 * @returns {string | null}
 */
export function formatDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null;
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

/**
 * Format an RFC 3339 timestamp as `YYYY-MM-DD HH:MM:SS UTC`. Returns null
 * on unparseable input so the caller can drop the row.
 * @param {unknown} rfc3339
 * @returns {string | null}
 */
export function formatStartedAt(rfc3339) {
  if (typeof rfc3339 !== 'string') return null;
  const d = new Date(rfc3339);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

/**
 * Extract a printable anc-build version string from a scorecard's `anc`
 * block, or null when absent. HTML/markdown surfaces share this — the
 * caller decides whether to wrap in `<code>` or backticks.
 * @param {{ version?: unknown } | null | undefined} anc
 * @returns {string | null}
 */
export function getAncBuildVersion(anc) {
  if (!anc || typeof anc.version !== 'string') return null;
  return anc.version;
}

// -------------------------------------------------------------------
// Per-tool scorecard body + markdown twin — single source of truth for
// a curated /score/<slug> (static, registry-joined) and a live
// /score/<binary> (Worker, no registry editorial fields). Editorial fields on `tool`
// (`tier`, `description`, `language`, `repo`/`url`, `install`) are
// optional: present for the curated path, absent for the live path. The
// `opts` parameter supplies breadcrumb override, freshness marker (live
// only), and reproducibility URL for the CTA tail.
// -------------------------------------------------------------------

/**
 * Render the "Eight principles, scored" section: one row per principle
 * with a status pill, a one-line evidence summary, and — on non-pass
 * rows — an inline remediation box carrying a copy-paste prompt (the
 * copy button is wired client-side and hidden without JS).
 *
 * @param {{ name: string }} tool
 * @param {Array<{ group: string, status: string, label: string, evidence: string | null }>} results
 * @param {{ details: Array<{ group: string, status: string }> }} principleScore
 * @returns {string}
 */
function renderPrincipleRows(tool, results, principleScore) {
  const detailByGroup = new Map(principleScore.details.map((d) => [d.group, d]));
  const rows = PRINCIPLE_GROUPS.map((group) => {
    const n = groupToPrincipleNum(group);
    const detail = detailByGroup.get(group) ?? { status: 'skip' };
    const checks = results.filter((r) => r.group === group);
    const nonPass = checks.filter((r) => r.status === 'fail' || r.status === 'warn');
    const tier = principleTier(n);

    const pillClass = { pass: 'pass', partial: 'warn', fail: 'fail', skip: 'na' }[detail.status] ?? 'na';
    const pillText = { pass: 'pass', partial: 'warn', fail: 'fail', skip: 'n/a' }[detail.status] ?? 'n/a';

    let evidence;
    if (checks.length === 0) evidence = 'No checks apply to this tool.';
    else if (nonPass.length === 0) evidence = `All ${checks.length} check${checks.length === 1 ? '' : 's'} pass.`;
    else
      evidence = nonPass
        .slice(0, 2)
        .map((c) => c.evidence || c.label)
        .join(' · ');

    let remediation = '';
    if (nonPass.length > 0) {
      const promptLines = nonPass.map((c) => `- ${c.label}${c.evidence ? ` (${c.evidence})` : ''}`).join('\n');
      // Pinned to the canonical host, not the serving one: this prompt is
      // copied out of the page into some other agent's context, where a
      // staging URL (behind Cloudflare Access) would be unfetchable.
      const prompt = `Make ${tool.name} satisfy ${group} (${PRINCIPLE_NAMES[group]}) from the agent-native CLI standard. Address:\n${promptLines}\nRequirements: ${CANONICAL_SITE_URL}/p${n}`;
      remediation = `
        <div class="remediation">
          <div class="remediation__hd"><span>Remediation · ${group}</span><button type="button" class="copy-prompt" data-copy-prompt aria-label="Copy remediation prompt for ${group}">⧉ copy prompt</button></div>
          <pre class="remediation__body" data-remediation-prompt>${escHtml(prompt)}</pre>
        </div>`;
    }

    return `    <li class="pscore__row tier-${tier.toLowerCase()}">
      <span class="spec__id">${group}</span>
      <div class="pscore__body">
        <a class="spec__title" href="/p${n}">${escHtml(PRINCIPLE_NAMES[group] || group)}</a>
        <p class="pscore__evidence">${escHtml(evidence)}</p>${remediation}
      </div>
      <span class="stpill stpill--${pillClass}">${pillText}</span>
    </li>`;
  });

  return `<section class="pscore" aria-labelledby="pscore-heading">
  <h2 id="pscore-heading">Eight principles, scored</h2>
  <p class="pscore__sub">Behavioral and source checks. Every non-pass row carries a copy-paste remediation prompt.</p>
  <ol class="pscore__list">
${rows.join('\n')}
  </ol>
</section>
`;
}

function renderEligibleEmbed(tool, scorecard, opts) {
  const pct = scorecard.badge.score_pct;
  const embedMd = scorecard.badge.embed_markdown;
  const size = opts.badgePreview;
  const preview = size
    ? `\n  <p class="scorecard-embed__preview">Preview: <img src="/badge/${escHtml(tool.name)}.svg" alt="agent-native badge for ${escHtml(tool.name)}" width="${size.width}" height="${size.height}" /></p>`
    : '';
  return `<section class="scorecard-embed scorecard-embed--eligible">
  <h2>Embed the badge</h2>
  <p>This score (${escHtml(pct)}%) clears the <a href="/badge">badge floor</a> (${BADGE_ELIGIBILITY_FLOOR_PCT}%). Copy this into your README:</p>
  <pre tabindex="0"><code>${escHtml(embedMd)}</code></pre>${preview}
</section>
`;
}

function renderBelowFloorHint(pct, hasIssues) {
  const gap = BADGE_ELIGIBILITY_FLOOR_PCT - pct;
  const issuesPointer = hasIssues
    ? ' The top issues above are the place to start.'
    : ' See the full audit results below for the gaps.';
  return `<section class="scorecard-embed scorecard-embed--below">
  <h2>Embed the badge</h2>
  <p>The <a href="/badge">badge floor</a> is ${BADGE_ELIGIBILITY_FLOOR_PCT}%; this scorecard is at ${escHtml(pct)}% (${gap} point${gap === 1 ? '' : 's'} below). Once the score clears the floor, the embed snippet will appear here.${issuesPointer}</p>
</section>
`;
}

const NPM_NAME = /^(?:@[A-Za-z0-9][A-Za-z0-9._~-]*\/)?[A-Za-z0-9][A-Za-z0-9._~-]*$/;
const PYPI_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
const GO_MODULE = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:\/[A-Za-z0-9][A-Za-z0-9._~+-]*)+$/;

// Per package manager: the shape of a bare package name and its public page.
// A name that carries a version pin, extras, a flag, or a tap prefix fails
// the shape, so the page links nothing rather than a guess.
const PACKAGE_PAGES = {
  'cargo-binstall': { name: /^[A-Za-z][A-Za-z0-9_-]*$/, url: (n) => `https://crates.io/crates/${n}` },
  npm: { name: NPM_NAME, url: (n) => `https://www.npmjs.com/package/${n}` },
  bun: { name: NPM_NAME, url: (n) => `https://www.npmjs.com/package/${n}` },
  pip: { name: PYPI_NAME, url: (n) => `https://pypi.org/project/${n}/` },
  uv: { name: PYPI_NAME, url: (n) => `https://pypi.org/project/${n}/` },
  brew: { name: /^[a-z0-9][a-z0-9._+@-]*$/, url: (n) => `https://formulae.brew.sh/formula/${n}` },
  go: { name: GO_MODULE, url: (n) => `https://pkg.go.dev/${n}` },
};

// `@` stays literal: it is a legal path character and the canonical npm and
// Homebrew URLs carry it.
const pathOf = (name) =>
  name
    .split('/')
    .map((seg) => encodeURIComponent(seg).replaceAll('%40', '@'))
    .join('/');

/**
 * The public registry page of the package a CLI was installed from, or null
 * when the identity is not a bare package name on a supported manager.
 *
 * @param {{ pm?: unknown, package?: unknown } | null | undefined} install
 * @returns {string | null}
 */
export function packagePageUrl(install) {
  if (typeof install?.pm !== 'string' || typeof install.package !== 'string') return null;
  if (!Object.hasOwn(PACKAGE_PAGES, install.pm)) return null;
  const page = PACKAGE_PAGES[install.pm];
  return page.name.test(install.package) ? page.url(pathOf(install.package)) : null;
}

/**
 * The one link a scorecard prints for its tool: the repository, else the
 * homepage, else the package page; null when the tool has none. The page and
 * the reviewed item's `url` both read it, so the two name the same place.
 *
 * @param {{ repo?: string, url?: string, packageRef?: { pm: string, package: string } }} tool
 * @returns {{ kind: 'repo' | 'source' | 'package', url: string, text: string } | null}
 */
export function toolLink(tool) {
  if (tool.repo) return { kind: 'repo', url: `https://github.com/${tool.repo}`, text: tool.repo };
  if (tool.url) return { kind: 'source', url: tool.url, text: tool.url };
  const pageUrl = packagePageUrl(tool.packageRef);
  return pageUrl ? { kind: 'package', url: pageUrl, text: pageUrl } : null;
}

const TOOL_LINK_LABEL = { repo: 'Repo', source: 'Source', package: 'Package' };

/**
 * Build the per-tool scorecard page body HTML. One renderer for both a
 * curated page (build-time, registry-joined `tool`) and a live page
 * (Worker, scorecard-derived `tool` only). Calls
 * are differentiated by which optional fields `tool` carries and a few
 * cosmetic toggles in `opts`.
 *
 * @param {{
 *   name: string,
 *   binary: string,
 *   tier?: string,
 *   language?: string,
 *   description?: string,
 *   install?: string,
 *   repo?: string,
 *   url?: string,
 *   packageRef?: { pm: string, package: string },
 * }} tool
 * @param {object} scorecard — schema 0.5/0.6/0.7 parsed JSON
 * @param {{
 *   topIssues?: Array<{ status: string, label: string, group: string, evidence: string | null }>,
 *   principleScore?: { met: number, total: number },
 *   version?: string | null,
 *   metadata?: { tool?: object, anc?: object, run?: object, target?: object },
 *   spine?: import('./result-spine.ts').SpineInput,
 *   hideBreadcrumb?: boolean,
 *   badgePreview?: { width: number, height: number },
 *   ctaNoteHtml?: string,
 *   hideBadgeEmbed?: boolean,
 *   hideReproduce?: boolean,
 *   hideVersionRow?: boolean,
 * }} [opts]
 * @returns {string} HTML body
 */
export function buildScorecardBody(tool, scorecard, opts = {}) {
  const pct = scorecard.badge.score_pct;
  const version = opts.version ?? scorecard.tool?.version ?? null;
  const meta = opts.metadata ?? {
    tool: scorecard.tool,
    anc: scorecard.anc,
    run: scorecard.run,
    target: scorecard.target,
  };
  const topIssues = opts.topIssues ?? extractTopIssues(scorecard);
  const principleScore = opts.principleScore ?? computePrincipleScore(scorecard);
  const results = Array.isArray(scorecard.results) ? scorecard.results : [];

  // The spine: a curated page with no caller-supplied spine states its
  // audit date; an inline render (no page of its own) carries no crumb.
  const spine = opts.spine ?? curatedSpine(tool, meta, !opts.hideBreadcrumb);
  let html = renderResultSpine(spine);

  // The brief: description, tier badge, language tag, and the repo, homepage,
  // or package-page link (first one present) are emitted only when present on
  // the `tool` object, so the live path (no registry editorial fields) stays
  // clean without branches in the caller.
  const metaParts = [];
  if (tool.tier)
    metaParts.push(`<span class="tier-badge tier-badge--${escHtml(tool.tier)}">${escHtml(tool.tier)}</span>`);
  if (tool.language) metaParts.push(`<span>${escHtml(tool.language)}</span>`);
  const link = toolLink(tool);
  if (link) {
    const referrer = link.kind === 'source' ? ' referrerpolicy="no-referrer-when-downgrade"' : '';
    metaParts.push(`<a href="${escHtml(link.url)}" rel="nofollow"${referrer}>${escHtml(link.text)}</a>`);
  }

  // Summary chips: MUST/SHOULD coverage, non-pass counts, audit stamp.
  const chips = [];
  const cov = scorecard.coverage_summary;
  if (cov?.must)
    chips.push(
      `<span class="chip ${cov.must.verified === cov.must.total ? 'chip--ok' : 'chip--warn'}">MUST ${escHtml(cov.must.verified)} / ${escHtml(cov.must.total)}</span>`,
    );
  if (cov?.should)
    chips.push(
      `<span class="chip ${cov.should.verified === cov.should.total ? 'chip--ok' : 'chip--warn'}">SHOULD ${escHtml(cov.should.verified)} / ${escHtml(cov.should.total)}</span>`,
    );
  const failCount = results.filter((r) => r.status === 'fail').length;
  const warnCount = results.filter((r) => r.status === 'warn').length;
  if (failCount > 0) chips.push(`<span class="chip chip--fail">${failCount} failing</span>`);
  if (warnCount > 0)
    chips.push(`<span class="chip chip--warn">${warnCount} warning${warnCount === 1 ? '' : 's'}</span>`);
  const auditDateShort =
    typeof meta.run?.started_at === 'string' && meta.run.started_at.length >= 10
      ? meta.run.started_at.slice(0, 10)
      : null;
  const ancChipVersion = getAncBuildVersion(meta.anc);
  const stampParts = [
    auditDateShort ? `audited ${auditDateShort}` : null,
    ancChipVersion ? `anc ${ancChipVersion}` : null,
  ].filter(Boolean);
  if (stampParts.length > 0) chips.push(`<span class="chip chip--muted">${escHtml(stampParts.join(' · '))}</span>`);

  html += renderBigScore({
    pct,
    label: 'pass rate',
    secondary: { value: `${principleScore.met}/${principleScore.total}`, label: 'principles met' },
  });
  html += `<section class="result-brief">
${tool.description ? `  <p class="result-brief__desc">${escHtml(tool.description)}</p>\n` : ''}  <p class="result-brief__cmd"><code>$ anc audit ${escHtml(tool.binary)} --json</code></p>
${metaParts.length > 0 ? `  <div class="result-brief__meta">\n    ${metaParts.join('\n    ')}\n  </div>\n` : ''}${chips.length > 0 ? `  <div class="chiprow">${chips.join('')}</div>\n` : ''}</section>
`;

  html += renderAudienceBanner(scorecard.audience, scorecard.audit_profile);
  html += renderPrincipleRows(tool, results, principleScore);
  html += `<section class="scorecard-audits">
  <h2>All Audits</h2>
`;
  for (const group of PRINCIPLE_GROUPS) {
    const checks = results.filter((r) => r.group === group);
    if (checks.length === 0) continue;
    const pNum = groupToPrincipleNum(group);
    const groupName = PRINCIPLE_NAMES[group] || group;
    const groupLink = pNum ? `/p${pNum}` : null;
    html += `  <div class="audit-group">
    <h3 class="audit-group__title">${groupLink ? `<a href="${groupLink}">` : ''}${escHtml(group)}: ${escHtml(groupName)}${groupLink ? '</a>' : ''}</h3>
    <table class="audit-table">
${AUDIT_TABLE_HEAD}
      <tbody>
${renderAuditRows(checks)}
      </tbody>
    </table>
  </div>
`;
  }
  const bonusChecks = results.filter((r) => BONUS_GROUPS.includes(r.group));
  if (bonusChecks.length > 0) {
    html += `  <div class="audit-group audit-group--bonus">
    <h3 class="audit-group__title">Code Quality</h3>
    <table class="audit-table">
${AUDIT_TABLE_HEAD}
      <tbody>
${renderAuditRows(bonusChecks)}
      </tbody>
    </table>
  </div>
`;
  }
  html += `</section>
`;

  // Details — every value escaped. tool.* fields are author-controlled
  // (registry editorial), scorecard.* fields come from CLI output that
  // could carry HTML metacharacters. Web targets pass hideVersionRow (no
  // binary version to report) and carry no run/target/anc blocks, so the
  // section collapses to nothing and is omitted below.
  const detailRows = opts.hideVersionRow ? [] : [`<dt>Version scored</dt><dd>${escHtml(version || '—')}</dd>`];
  const auditDate = formatStartedAt(meta.run?.started_at);
  if (auditDate) detailRows.push(`<dt>Audit date</dt><dd>${escHtml(auditDate)}</dd>`);
  const duration = formatDuration(meta.run?.duration_ms);
  if (duration) detailRows.push(`<dt>Duration</dt><dd>${escHtml(duration)}</dd>`);
  if (meta.run?.platform?.os && meta.run?.platform?.arch) {
    detailRows.push(
      `<dt>Platform</dt><dd><code>${escHtml(meta.run.platform.os)}/${escHtml(meta.run.platform.arch)}</code></dd>`,
    );
  }
  if (meta.target?.kind) detailRows.push(`<dt>Mode</dt><dd>${escHtml(meta.target.kind)}</dd>`);
  const ancBuild = getAncBuildVersion(meta.anc);
  if (ancBuild) detailRows.push(`<dt>Anc build</dt><dd>${escHtml(ancBuild)}</dd>`);
  if (tool.install) {
    detailRows.push(`<dt>Install</dt><dd><code>${escHtml(tool.install)}</code></dd>`);
  }
  if (detailRows.length > 0) {
    html += `<section class="scorecard-meta">
  <h2>Details</h2>
  <dl class="meta-list">
    ${detailRows.join('\n    ')}
  </dl>
</section>
`;
  }

  // Badge-embed block. Suppressed for web targets (no embeddable web
  // badge — KTD-11); CLI callers leave hideBadgeEmbed unset.
  if (!opts.hideBadgeEmbed) {
    html += scorecard.badge.eligible
      ? renderEligibleEmbed(tool, scorecard, opts)
      : renderBelowFloorHint(pct, topIssues.length > 0);
  }

  // Page column wrapper — both exits pass through it so the static build
  // and the Worker live route share the same page chrome.
  const wrapPage = (inner) => `<article class="container scorecard-page">${inner}</article>`;

  // Reproduce CTA. Suppressed for web targets (no `anc audit` reproduce
  // path); CLI callers leave hideReproduce unset.
  if (opts.hideReproduce) return wrapPage(html);

  // Prefer the exact recorded invocation when target.kind is `command`;
  // otherwise synthesize the safe canonical form.
  let reproCommand;
  if (meta.target?.kind === 'command' && typeof meta.run?.invocation === 'string') {
    reproCommand = escHtml(meta.run.invocation);
  } else {
    const profileFlag = scorecard.audit_profile ? ` --audit-profile ${escHtml(scorecard.audit_profile)}` : '';
    reproCommand = `anc audit --command ${escHtml(tool.binary)}${profileFlag}`;
  }
  const ctaText =
    topIssues.length === 0
      ? `Reproduce this scorecard for <code>${escHtml(tool.name)}</code> locally:`
      : `Reproduce this scorecard for <code>${escHtml(tool.name)}</code> locally and inspect the failing audits:`;
  const ctaNote =
    opts.ctaNoteHtml ??
    `<a href="/install">Install <code>anc</code></a> first if you don't have it.
  Add <code>--output json</code> to get the same JSON shape committed under
  <a href="https://github.com/brettdavies/agentnative-site/tree/main/scorecards"><code>scorecards/</code></a>.`;
  html += `<section class="scorecard-cta">
  <p>${ctaText}</p>
  <pre tabindex="0"><code>${reproCommand}</code></pre>
  <p class="scorecard-cta__note">${ctaNote}</p>
</section>`;

  return wrapPage(html);
}

/**
 * Build the per-tool scorecard markdown twin. Editorial fields on `tool`
 * are optional (same shape as buildScorecardBody). `opts.baseUrl` makes
 * the principle links absolute for cross-origin consumers (the Worker's
 * `/score/<binary>/md` twin fetched with `Accept: text/markdown`).
 *
 * @param {object} tool
 * @param {object} scorecard
 * @param {{ version?: string | null, metadata?: object, principleScore?: { met:number,total:number }, baseUrl?: string, header?: string, footer?: string[], hideBadgeEmbed?: boolean, hideReproduce?: boolean, hideVersionRow?: boolean, links?: import('./result-spine.ts').ResultLinks, lane?: 'cli' | 'web', tier?: import('./result-spine.ts').ResultTier, page?: import('./twin-frontmatter.ts').TwinMeta }} [opts]
 * @returns {string} markdown
 */
export function buildScorecardMarkdown(tool, scorecard, opts = {}) {
  const version = opts.version ?? scorecard.tool?.version ?? null;
  const meta = opts.metadata ?? {
    tool: scorecard.tool,
    anc: scorecard.anc,
    run: scorecard.run,
    target: scorecard.target,
  };
  const principleScore = opts.principleScore ?? computePrincipleScore(scorecard);
  const baseUrl = opts.baseUrl ?? '';
  const lines = [];

  // The twin's front matter names every representation of this result.
  if (opts.links) {
    lines.push(
      resultFrontMatter({
        target: tool.name,
        lane: opts.lane ?? 'cli',
        tier: opts.tier ?? 'registry',
        links: opts.links,
        page: opts.page,
      }),
    );
  }
  if (opts.header) lines.push(opts.header);
  else lines.push(`# ${tool.name}`);
  lines.push('');
  if (tool.description) {
    lines.push(tool.description);
    lines.push('');
  }

  const pct = scorecard.badge.score_pct;
  lines.push(`**Score:** ${pct}% pass rate`);
  lines.push(`**Principles:** ${principleScore.met}/${principleScore.total} met`);
  lines.push('');

  // Badge-embed block. Suppressed for web targets (KTD-11).
  if (!opts.hideBadgeEmbed) {
    if (scorecard.badge.eligible) {
      lines.push('## Embed the badge');
      lines.push('');
      lines.push(
        `This score (${pct}%) clears the [badge floor](${baseUrl}/badge) (${BADGE_ELIGIBILITY_FLOOR_PCT}%). Copy this into your README:`,
      );
      lines.push('');
      lines.push('```markdown');
      lines.push(scorecard.badge.embed_markdown);
      lines.push('```');
      lines.push('');
    } else {
      const gap = BADGE_ELIGIBILITY_FLOOR_PCT - pct;
      lines.push('## Embed the badge');
      lines.push('');
      lines.push(
        `The [badge floor](${baseUrl}/badge) is ${BADGE_ELIGIBILITY_FLOOR_PCT}%; this scorecard is at ${pct}% (${gap} point${gap === 1 ? '' : 's'} below). Once the score clears the floor, the embed snippet will appear here.`,
      );
      lines.push('');
    }
  }

  for (const row of formatAuditTableMarkdownLines(scorecard.results ?? [], { baseUrl })) {
    lines.push(row);
  }
  lines.push('');

  const link = toolLink(tool);
  if (link) lines.push(`**${TOOL_LINK_LABEL[link.kind]}:** [${link.text}](${link.url})`);
  if (tool.language) lines.push(`**Language:** ${tool.language}`);
  if (!opts.hideVersionRow) lines.push(`**Version scored:** ${version || '—'}`);
  const auditDateMd = formatStartedAt(meta.run?.started_at);
  if (auditDateMd) lines.push(`**Audit date:** ${auditDateMd}`);
  const durationMd = formatDuration(meta.run?.duration_ms);
  if (durationMd) lines.push(`**Duration:** ${durationMd}`);
  if (meta.run?.platform?.os && meta.run?.platform?.arch) {
    lines.push(`**Platform:** \`${meta.run.platform.os}/${meta.run.platform.arch}\``);
  }
  if (meta.target?.kind) lines.push(`**Mode:** ${meta.target.kind}`);
  const ancBuildMd = getAncBuildVersion(meta.anc);
  if (ancBuildMd) lines.push(`**Anc build:** ${ancBuildMd}`);
  if (tool.install) lines.push(`**Install:** \`${tool.install}\``);

  // Reproduce-locally block. Suppressed for web targets (no `anc audit`
  // reproduce path); CLI callers leave hideReproduce unset.
  if (!opts.hideReproduce) {
    lines.push('');
    let reproMd;
    if (meta.target?.kind === 'command' && typeof meta.run?.invocation === 'string') {
      reproMd = meta.run.invocation;
    } else {
      const profileFlag = scorecard.audit_profile ? ` --audit-profile ${scorecard.audit_profile}` : '';
      reproMd = `anc audit --command ${tool.binary}${profileFlag}`;
    }
    lines.push('## Reproduce locally');
    lines.push('');
    lines.push('```bash');
    lines.push(reproMd);
    lines.push('```');
    lines.push('');
  }

  if (Array.isArray(opts.footer)) {
    for (const line of opts.footer) lines.push(line);
  }

  return lines.join('\n');
}

/**
 * The spine a curated page renders when the caller supplies none: the
 * audit date and the anc build from the scorecard's own metadata.
 *
 * @param {{ name: string }} tool
 * @param {{ run?: { started_at?: string }, anc?: object }} meta
 * @param {boolean} linked
 * @returns {import('./result-spine.ts').SpineInput}
 */
function curatedSpine(tool, meta, linked) {
  const date = shortDate(meta.run?.started_at);
  const anc = getAncBuildVersion(meta.anc);
  const parts = [date ? `Audited ${escHtml(date)}` : 'Audited', anc ? `by anc ${escHtml(anc)}` : null].filter(Boolean);
  return { target: tool.name, lane: 'cli', tier: 'registry', freshnessHtml: parts.join(' '), linked, control: null };
}
