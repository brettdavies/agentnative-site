---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "Star-rating markup on scorecards that score 70 or more, from one shared 70-point floor - Plan"
type: feat
date: 2026-12-13
topic: scorecard-rating-markup
status: active
---

# Star-rating markup on scorecards that score 70 or more, from one shared 70-point floor - Plan

## Goal Capsule

- **Objective:** a search result for an anc.dev CLI scorecard that scores 70 or more, or for a website scorecard at 70 or more whose audit found an API, an MCP server, or a sign-in surface, can show a star rating taken from the score the page prints. No scorecard below 70, no documentation or content site, no leaderboard, and no anc-owned entry ever carries one. Which pages are indexed and which links are followed stays exactly as it is today.
- **Means:** a Schema.org `Review` node in the page's JSON-LD graph, built by one shared function (KTD4) behind one shared floor (KTD1). The build emits it on curated CLI pages; Worker-rendered pages get it through a deferred template slot (KTD5).
- **Authority:** Brett's decisions of 2026-12-13 (§ Key Decisions) outrank his answers to § Decisions for Brett, which outrank the KTDs, which outrank the units. Standing rules for every unit:
  - the floor stays 70, and the sets of indexed pages, followed links, and badge-eligible tools do not change;
  - CLI tool links stay `rel="nofollow"`;
  - no field in the markup states something the page or its data does not.
- **Stop conditions:**
  - an existing floor consumer changes behavior: U1's `dist/` comparison shows a difference beyond the two clock-stamped lines U1 names, or an existing boundary test needs its expectation edited;
  - the Rich Results Test probe before U2, U3's gate, or U5's gate reports a lane's Review snippet invalid and only an invented field would clear it (OQ2); that lane's remaining units wait for the answer;
- **Execution profile:** one PR from a `feat/` branch cut from `dev`, squash-merged to `dev`, released to `main` through the `release/*` overlay in `RELEASES.md`. Reviews on that PR: `ce-code-review`, plus `/cso`, because CLI tool names written by the audited tool's author reach a `<script>` element.
- **Who finishes:** an implementing slot builds U1 to U6 and reports to agentnative-site-prime. The prime merges and releases, then runs the post-release checks in § Verification Contract.

---

## Product Contract

### Summary

Scorecard pages whose headline score is 70 or more gain a `Review` node that rates the audited CLI, or the audited site when its audit found an API, an MCP server, or a sign-in surface, out of 100. The node names the anc Organization as author and publisher and is dated with the audit day. The 70-point floor moves into one shared constant and predicate that every floor decision in this repository reads, and every existing decision keeps its current outcome.

### Problem Frame

Google can show a rating line under a result when the page carries `Review` markup; saastr.ai/apireport/zapier shows "77% ★★★★☆ · Review by SaaStr.ai". anc.dev scorecard pages print a score as their headline, yet their graph (`src/build/shell.mjs`, `emitShell`) has Organization, WebSite, TechArticle, BreadcrumbList, two SoftwareApplication nodes for anc itself, and no `Review`, so their results show no rating.

The floor that decides who is indexed, followed, and badge-eligible is written three times: `BADGE_ELIGIBILITY_FLOOR_PCT` in `src/shared/scorecard-format.mjs`, `WEB_INDEXABLE_MIN_SCORE_PCT` in `src/worker/audit-web/summary-render.ts`, and the CLI's own `BADGE_ELIGIBILITY_FLOOR_PCT` in agentnative-cli `src/scorecard/mod.rs`, which writes the stored `badge.eligible` that CLI on-demand indexing reads. No test in this repository ties them together. A fourth reader for the rating would widen that gap, so Brett asked for the rating to read the same single source.

### Requirements

**One floor**

- R1. One exported constant holds the 70-point floor, beside one predicate that accepts only a number at or above it. Every floor decision this repository computes reads them: badge copy and band color, the leaderboard callout, on-demand website `noindex`, a curated site's followed link, website sitemap entries, and the rating markup.
- R2. Every existing floor consumer keeps its outcome: the same indexed pages, followed links, sitemap entries, badge copy, badge colors, and embed gating.
- R3. CLI on-demand indexing keeps reading the stored `badge.eligible`, and a test in this repository holds that field, the vendored spec's floor, and the shared constant to one value.

**The markup**

- R4. A scorecard page carries exactly one `Review` node when it is indexable, its printed headline is a number at or above the floor, and its target is not anc's own (KTD6); a website page also needs an app surface (R9). Every other page carries none.
- R5. `reviewRating.ratingValue` is the headline the page prints, read through the function the page prints it with. `bestRating` is 100 and `worstRating` is 0.
- R6. `author` and `publisher` are the existing anc Organization node, referenced by `@id`.
- R7. `datePublished` is the audit day: the UTC day of the scorecard's `run.started_at` on a curated page (`scorecardDate`), and the day of the record's `scored_at` on a Worker page, which that page also states as its TechArticle `dateModified`. A page whose audit day is unknown gets no `datePublished`, never the render date.
- R8. On a CLI scorecard, `itemReviewed` is the audited tool as a nested `SoftwareApplication` (KTD7).
- R9. On a website scorecard, the node appears only when the stored audit found an API, an MCP server, or a sign-in surface (KTD10), and `itemReviewed` is the audited site as a nested `WebApplication` (KTD7). A documentation or content site with none of the three gets no node at any score.

**Where it appears**

- R10. Both render paths carry it: the build-time curated CLI pages (`dist/score/<name>.html`) and the Worker-rendered result pages (seeded and on-demand websites, on-demand CLI pages, CLI branch pages).
- R11. Never marked: the leaderboards (`/scorecards`, `/`), the 404 pointer page, `/scoring`, every markdown twin and JSON representation, and anc's own entries on every route that reaches them (KTD6).

### Key Decisions

- **Rating markup only at 70 or more, on website and CLI scorecards, from the floor that drives indexing and followed links.** (session-settled: user-directed; chosen over marking every scorecard: Brett, 2026-12-13, "websites and cli's 70+, no low scores. Link this to the same central SoT on 70+ for indexing, dofollow, etc".) Governs R1, R4, R9, R10.
- **A website page carries the rating only when the type truly describes what it rates.** (session-settled: user-directed; chosen over "CLI scorecards only" and "all websites at 70 or more": Brett, 2026-12-13, answering the website item-type question.) A website scorecard at 70 or more is marked, with `itemReviewed` of type `WebApplication`, only where its audit found an API, an MCP server, or a sign-in surface. Documentation and content sites get no rating markup at any score. Governs R4, R9.
- **On-demand scorecards are marked on the same terms as curated ones.** Brett's rule is score-based, and an on-demand page at 70 or more is already indexable. Governs R4.

### Acceptance Examples

| ID   | Page                                                          | Indexable | Headline | Own | Review                  |
| ---- | ------------------------------------------------------------- | --------- | -------- | --- | ----------------------- |
| AE1  | curated CLI page                                              | yes       | 70       | no  | one, `ratingValue` 70   |
| AE2  | curated CLI page                                              | yes       | 69       | no  | none                    |
| AE3  | `/score/anc`, `/score/xr`                                     | yes       | 100, 96  | yes | none                    |
| AE4  | on-demand CLI, `badge.eligible` true                          | yes       | 71       | no  | one, `ratingValue` 71   |
| AE5  | on-demand CLI, `badge.eligible` true, score below the floor   | yes       | 60       | no  | none                    |
| AE6  | on-demand CLI, score stored as the string `"85"`              | yes       | `"85"`   | no  | none                    |
| AE7  | `o/r@feature`, not the default branch                         | no        | 90       | no  | none                    |
| AE8  | `brettdavies/xurl-rs@main`, default branch                    | yes       | 96       | yes | none                    |
| AE9  | seeded website, audit found an MCP server                     | yes       | 70       | no  | one (U5)                |
| AE10 | seeded website, audit found an MCP server                     | yes       | 69       | no  | none                    |
| AE11 | on-demand website, audit found an API                         | yes       | 70       | no  | one (U5)                |
| AE12 | `anc.dev`, and `www.anc.dev` rendered as its own page         | yes       | 100      | yes | none                    |
| AE13 | `/scorecards`, `/`, 404 page, `/scoring`, twins, JSON         | n/a       | n/a      | n/a | none                    |
| AE14 | seeded website, no API, MCP server, or sign-in found          | yes       | 85       | no  | none                    |
| AE15 | website whose only applied MCP-category row is `webmcp`       | yes       | 90       | no  | none                    |
| AE16 | app-surface website, registry fails to load                   | yes       | 90       | no  | none                    |

### Success Criteria

- On production, the Rich Results Test in URL mode detects a valid Review snippet on a curated CLI scorecard at 70 or more and on a website scorecard at 70 or more whose audit found an app surface, and none on a curated CLI scorecard below 70, a documentation or content site at 70 or more, `/score/anc`, or `/scorecards`.
- After Google recrawls a marked page, Search Console URL Inspection lists a Review snippet item for it with no error-severity issue. Warnings for the optional fields the item leaves out on purpose (KTD7) are expected.
- `dist/` built at U1's commit matches `dist/` built at its parent, except the two clock-stamped lines U1 names.

### Scope Boundaries

**Not in scope, for Brett** (each changes who is indexed or followed, or the badge floor):

- Switching CLI on-demand `noindex` from `badge.eligible` to the shared predicate. It would index a record the CLI marked ineligible because no tool slug was derivable.
- Applying the floor to curated CLI pages and seeded website pages. Both are indexed and listed in the sitemap at every score today (`src/build/build.mjs` sitemap step; `webPageNoindex` returns false for a seeded host).
- Removing the CLI's own constant. The CLI is another repository and cannot import this one; R3's test holds the two together.

**Considered and not built:**

- An `operatingSystem`, `offers`, or `aggregateRating` field on the reviewed item. No source states a tool's supported systems or price (`run.platform` is the audit sandbox), and Google's policies bar markup the page does not show. OQ2 reopens this if the Rich Results Test rejects the item.
- An "ours" flag on rows of `registry.yaml` and `seed.yaml`. A row flag misses `owner/repo@branch` records and an unfolded `www.anc.dev`; the owner and zone rule (KTD6) covers every route. A new operator-owned GitHub account or domain would change this.
- Escaping `<` in the build-time JSON-LD serializer in `src/build/shell.mjs`. Build-time names come from `registry.yaml`, which this repository controls; a build page that carried visitor text would change this.
- A hand list of app-like hosts. It goes stale as sites change, and the stored findings already answer the question (KTD10).
- Reading the API and MCP totals in the scorecard's `categories`. The MCP category holds `webmcp`, which applies to any site with an HTML root, so a content site would pass.
- An `AggregateRating`. A scorecard is one audit, so there is nothing to aggregate.
- Resubmitting URLs after the release. The search-presence change detector ignores structured data by design, and Google reads the markup on its next crawl.

**Deferred to Follow-Up Work:**

- The site's own `#mcp-server` node in `src/build/shell.mjs` declares `applicationCategory: 'WebApplication'`, which is not one of Google's supported values.

### Decisions for Brett

- OQ2. **What if the Rich Results Test rejects the reviewed item?** Asked only if a gate fails: the probe before U2 (either lane), U3's gate (CLI), or U5's gate (website). The test applies a two-of-four rule to SoftwareApplication and its subtypes (`offers`, `aggregateRating`, `applicationCategory`, `operatingSystem`); the CLI item can truthfully state only `applicationCategory`, and the website item none of them. The options would be to ship without stars on the rejected pages, or to source a supported-system or price field per tool (a `registry.yaml` field, outside this plan), which reaches curated pages only, since an on-demand CLI record has no registry row.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **The floor lives in a new pure module, `src/shared/score-floor.ts`.** It exports `SCORE_FLOOR_PCT` (70) and `clearsScoreFloor(value)`, true only for a `number` at or above the floor, so a stored `"95"` or `NaN` fails closed. `src/shared/` is imported by both the build and the Worker. The module uses no Bun or Workers globals, because `tsconfig.client.json` reaches `scorecard-format.mjs` through `src/shared/audit-envelope.ts`. `scorecard-format.mjs` keeps exporting `BADGE_ELIGIBILITY_FLOOR_PCT`, bound to the shared constant, so `src/build/badge.mjs` and `src/build/scorecards-render.mjs` keep their imports. `WEB_INDEXABLE_MIN_SCORE_PCT` and `clearsWebIndexableFloor` are deleted, and their three callers (`scoreNoteHtml` in `summary-render.ts`, `webPageNoindex` in `src/worker/audit/result.ts`, `src/worker/sitemap.ts`) call `clearsScoreFloor`. Leaving a second definition beside the shared one is how a test ends up pinning the wrong copy (`docs/solutions/best-practices/a-dist-guard-reaches-only-build-time-search-head-limits-worker-and-client-titles-need-their-own-tests.md`).
- KTD2. **Consumers share the number, not one predicate.** Indexing is "seeded, or clears the floor"; a followed link is "seeded, and clears the floor"; the rating is R4's rule. Collapsing any two into one function gets one of them wrong (`docs/solutions/design-patterns/a-followed-link-on-a-page-anyone-can-create-needs-a-condition-the-owner-controls.md`).
- KTD3. **CLI indexing stays on `badge.eligible`, held to the shared constant by a pairing test** (R3). The test asserts that the constant is 70, that the vendored `src/data/spec/principles/scoring.md` states badge eligibility at that value, and that every committed `scorecards/*.json` has `badge.eligible` equal to "clears the floor and has a `scorecard_url`" (the CLI's slug condition). A record scored live comes from the CLI pinned in the sandbox image, which this repository cannot test (§ Risks). Pattern: `docs/solutions/design-patterns/single-capability-predicate-gates-every-advertising-and-serving-layer.md`.
- KTD4. **One builder makes the node for both paths.** `src/shared/scorecard-review.ts` exports a pure function that takes the page's indexability, its printed headline, whether the target is own, the reviewed item, and the audit day, and returns the node or nothing. It also exports the CLI owner rule (KTD6) and the deferred slot's token. The Organization `@id` comes from `CANONICAL_SITE_URL`, which is the base `emitShell` uses for `orgId` because no caller passes `baseUrl` (`canonicalBaseUrl` in `src/build/util.mjs` falls back to it); the dist sweep's dangling-`@id` check proves the two agree.
- KTD5. **Worker pages fill a deferred slot copied from the breadcrumb slot.** `emitShellTemplate` puts a quoted token after the breadcrumb slot in `@graph`. `substituteShell` takes an optional typed `review` field and, in its existing one-pass replacement, writes the comma plus `jsonForScript(node)` or removes comma and token together. Removal is the default, so the 404 page and `/scoring` keep a clean graph. `jsonForScript` escapes `<`, which matters because an on-demand CLI page's tool name comes from the audited tool.
- KTD6. **Own entries are decided by a rule.** A CLI target is own when its GitHub owner is `brettdavies`, compared case-insensitively: the registry `repo` on a curated page, the owner segment of an `owner/repo` or `owner/repo@branch` target on a Worker page, and on a Worker page whose target is a bare binary, the first segment of the stored `install.package` when that package is a path, such as the tap owner in `brettdavies/tap/bird`. A website host is own when `inSelfZone` in `src/worker/audit-web/follow-trail.ts` holds, which covers `anc.dev` and every subdomain. The owner constant sits beside the rule with a one-line reason. Evidence: `registry.yaml` lists `anc` (`brettdavies/agentnative-cli`) and `xr` (`brettdavies/xurl-rs`) under "Brett Davies (brettdavies)"; `/score/brettdavies/xurl-rs@main` can be an indexable on-demand page; the operator's third CLI, `bird` (`brettdavies/bird`, shipped from the operator's Homebrew tap), is not in `registry.yaml`, and an on-demand audit of it is keyed by its bare binary (`targetOfSpec` in `src/shared/audit-routes.ts`) with the install package `brettdavies/tap/bird`; `www.anc.dev` renders its own page when the stored `anc.dev` record does not fold it.
- KTD7. **The reviewed item states only what the page shows.**
  - CLI: `SoftwareApplication` with `name`, `applicationCategory` `DeveloperApplication`, and `url`, omitted when there is none. The `url` is the one link `buildScorecardBody` prints for the same `tool` object: `repo`, else `url`, else `packagePageUrl(packageRef)`. That precedence is inline in `buildScorecardBody` today; it moves into one exported function in `src/shared/scorecard-format.mjs` that the page and the builder both call.
  - Website: `WebApplication` with `name` (the seed name, else the host) and `url` (the audited URL), only when KTD10 holds.
  - The item is nested inside the Review, so each page keeps exactly two top-level SoftwareApplication nodes (`tests/structured-data.test.ts`) and nothing competes with the site's own `#anc-cli` node.
- KTD8. **Each lane reads the headline the way its page prints it.** CLI reads `scorePctOf` (`src/shared/audit-envelope.ts`), the badge score the hero prints. Website reads `scoresOf(scorecard).relative` (`src/worker/audit-web/summary-model.ts`), the reader `webPageNoindex` and the hero use, never `envelope.score_pct`, which test fixtures hold apart from `relative` (82 against 64 in `WEB_RECORD`). Engine scores are integers (`roundHalfUp` in `src/worker/audit-web/score.ts`), so the hero's `Math.round` prints the same number the node states. CLI scores are integers too: the vendored spec rounds `score_pct` (`src/data/spec/principles/scoring.md`), the hero prints `badge.score_pct` through `renderBigScore` (`src/shared/result-spine.ts`), and `scorePctOf` returns that same value whenever it is a number; no committed scorecard carries the flat `score_pct` it falls back to.
- KTD9. **Indexability comes from the decision each path already makes.** Curated CLI build pages are indexable. A Worker page passes the negation of the `noindex` value `respond()` already holds. A page at 70 or more that is `noindex`, such as a non-default branch or a CLI record the CLI marked ineligible, carries no Review: the marked set stays inside the indexed set, and drift between a live record's `badge.eligible` and its score can only remove a star, never add one below the floor.
- KTD10. **A website page is marked only when its stored audit found an app surface, read the way the score reads what a site presents.** `universeMaxOf` in `src/worker/audit-web/score.ts` already decides which surfaces a site presents from its stored rows alone: a row counts when it applied (`rowApplied`: any status but `n_a`, or `n_a` with a reason only an applicable check carries, per `NA_REASON_ONLY_WHEN_APPLICABLE` in `src/shared/web-audit-findings.ts`) and the live registry gates its check on the surface's antecedent token. The rating reads the same way: a site presents an app surface when at least one stored row applied whose check the live registry gates on `api-surface`, `mcp-present`, or `auth-present`, the audit's own gates for an API surface, a discovered MCP endpoint, and an auth surface (`src/worker/audit-web/antecedents/`). The reader lives in `src/worker/audit-web/app-surface.ts`, with the three tokens in one typed constant beside it and a one-line reason; `rowApplied` is exported from `score.ts` and reused, not copied. It reads the registry `serveWeb` already loads for the page body (`loadWebAuditRegistry`). A failed registry load, a row whose id the live registry no longer carries, and a row the page prints as "Not applicable" (`n_a` with `antecedent-unmet`) count as no app surface, so the gate fails closed. An MCP endpoint that requires sign-in counts through `auth-present`, whose gate holds on the endpoint's 401 challenge (`authSignalObserved` in `antecedents/auth.ts`), whatever its `mcp-present` rows read. The reader holds only while the three tokens' resolvers return `apply` or a not-applicable form and never `error`: `antecedentGate` in `src/worker/audit-web/engine.ts` writes an `error` resolution as an `error` row, which `rowApplied` reads as applied, so a token that could resolve to `error` would read a failed root fetch as an app surface. Today `antecedents/api.ts`, `antecedents/mcp.ts`, and `antecedents/auth.ts` never return `error` for these tokens, an `error` or `skip` row on their checks comes only from a check whose gate held (a handler error or the audit deadline), and a U5 test holds the first fact.

### Assumptions

- The author name Google shows is the Organization's `name`, `agentnative` (`BRAND` in `src/shared/search-head.ts`), well under Google's 100-character limit.
- Google resolves `author` and `publisher` given as `{"@id": ...}` references inside the same graph. U3's gate checks it; if the test reports a missing author name, the reference also carries `@type` and `name`.
- A single editorial `Review` of a SoftwareApplication qualifies for the review snippet without an `AggregateRating`, as the guide's "simple review" example shows.

### High-Level Technical Design

```mermaid
flowchart TB
  floor["score-floor.ts: SCORE_FLOOR_PCT, clearsScoreFloor"]
  badge["scorecard-format.mjs: BADGE_ELIGIBILITY_FLOOR_PCT, then badge copy, band, callout"]
  webgates["webPageNoindex, scoreNoteHtml, sitemap"]
  builder["scorecard-review.ts: Review node or nothing"]
  emit["08-scorecards-emit.mjs: curated CLI pages"]
  shell["shell.mjs emitShell"]
  dist["dist/score/name.html"]
  tmpl["emitShellTemplate: deferred review slot"]
  respond["result.ts respond: website, on-demand CLI, branch pages"]
  sub["shell-template.ts substituteShell"]
  eligible["stored badge.eligible, from the CLI's own 70"]
  appsurface["app-surface.ts: rowApplied over registry antecedent tokens"]
  floor --> badge
  floor --> webgates
  floor --> builder
  emit --> builder
  emit --> shell --> dist
  tmpl --> sub
  respond --> builder
  respond --> sub
  eligible --> respond
  appsurface --> respond
```

The Acceptance Examples table is the gate's decision matrix: three inputs (indexable, headline at or above the floor, own), plus the app-surface test on website pages (KTD10), and one output.

### System-Wide Impact

- **Crawlers:** marked pages gain one node. No header, canonical, or link changes, and no sitemap entry is added or removed; the `lastmod` of `/scorecards` and `/coverage` moves with the content date below.
- **Caching:** the node rides in the same cached HTML as the `noindex` header, so the purge that follows a rescore across the floor updates both together.
- **Content dates:** editing `src/build/08-scorecards-emit.mjs` moves the content date of `/scorecards` and `/coverage`, whose dated inputs include it. Scorecard pages keep their audit-day dates.
- **Other surfaces:** markdown twins, JSON, `llms-full.txt`, and MCP carry no JSON-LD and are unchanged; `src/build/shell.mjs` is the only emitter.

### Risks and Dependencies

| Risk | Mitigation |
| ---- | ---------- |
| Google treats an automated audit score as not a genuine review; its policies note that "reviews or ratings not by actual users may result in manual action". | The author is the publishing Organization, as for an editorial review. The audit runs the tool or fetches the site, so it rests on direct use of the item, and the page shows the rating. A structured-data action costs rich results, not ranking. Brett's decision accepts this. |
| Google could still judge a `WebApplication` item misleading where a site's app surface is small. The `api-surface` gate also holds on an API documentation link or path in `llms.txt` or the sitemap (`src/worker/audit-web/antecedents/api.ts`), so some documentation sites for an API product are marked. | The item is marked only where the audit's own gates found the surface (KTD10), never from a hand list. A structured-data manual action costs rich results, not ranking; one covering the whole site would also remove the CLI stars. Brett accepted this risk (Key Decisions). |
| The Rich Results Test rejects a SoftwareApplication item without a second two-of-four field. The CLI item states one of the four and the website item none, so a rejection is likely. | A hand-written probe of both lanes runs before U2, and U3's gate runs before the Worker units; OQ2. |
| Anyone whose site or repository scores 70 or more can get a starred anc.dev result by requesting an audit. | Follows from Brett's score-based rule; those pages are already indexable. |
| A live CLI record's `badge.eligible` drifts from its score if the sandbox CLI changes its floor. | KTD9: a star needs both, so drift removes stars and never adds one below 70. KTD3 guards the committed set. |
| An on-demand audit of an operator-owned tool by bare binary name names no owner in its target, so the target alone cannot exclude it. | `anc` and `xr` are in the registry, where the binary alias redirects to the excluded curated page. `bird` is not; KTD6 reads its owner from the stored install package `brettdavies/tap/bird`, and a U4 test holds it. A record installed from a package name that carries no owner is not caught. |

### Sources

- Google, review snippet guide: https://developers.google.com/search/docs/appearance/structured-data/review-snippet (valid `itemReviewed` types, organization rules, required and recommended properties, "specific item, not a category or a list of items").
- Google, general structured data guidelines: https://developers.google.com/search/docs/appearance/structured-data/sd-policies (visible content, misleading markup, manual actions).
- Google, software app guide: https://developers.google.com/search/docs/appearance/structured-data/software-app (`offers.price`, rating or review, `WebApplication` subtype).
- `docs/solutions/best-practices/rich-result-and-page-speed-checks-read-the-items-not-the-verdict.md`: read each detected item's `issues`, fetch with `Accept: text/html`, the two-of-four rule the test applies.
- `docs/solutions/best-practices/verify-a-per-route-robots-header-on-the-production-mode-preview-not-staging.md`: fail closed on a stored numeric string; seed local R2 to check Worker pages.
- `docs/solutions/best-practices/prove-a-freshly-authored-guards-tests-are-non-vacuous-by-temporarily-degrading-the-guard.md`: the degrade check in U1.
- `docs/solutions/design-patterns/change-driven-search-submission-keys-on-a-content-fingerprint-and-a-cdn-indexnow-follows-its-cache.md`: structured data alone triggers no resubmission.

---

## Implementation Units

### U1. One shared floor

- **Goal:** one constant and predicate decide the floor for every decision this repository computes, with no outcome changed.
- **Requirements:** R1, R2, R3.
- **Dependencies:** none.
- **Files:**
  - create `src/shared/score-floor.ts`;
  - modify `src/shared/scorecard-format.mjs`, `src/worker/audit-web/summary-render.ts`, `src/worker/audit/result.ts`, `src/worker/sitemap.ts`;
  - test `tests/score-floor.test.ts`, which catches a changed value, a predicate that admits a string, and drift between the constant, the vendored spec, and committed scorecards; it misses records scored live.
- **Approach:** KTD1 and KTD3. U1 lands as its own commit, before any markup.
- **Execution note:** build `dist/` at the parent commit and at U1's commit, each from a clean checkout on the same UTC day, and compare the trees with `diff -r`. Two lines differ on every build and are expected: the `Expires:` line of `.well-known/security.txt` (`expiresInOneYearIso` in `src/build/util.mjs` reads the clock) and the `generated_at` field of `_internal/mcp-catalog.json` (`emitMcpCatalog` in `src/build/11-mcp-catalog.mjs`). Any other difference stops the work. No page dates from a file U1 changes, and the head record's "today" is the same for two builds on one UTC day. `dist/` holds the build-side consumers (badge copy, band color, leaderboard callout, curated pages); the Worker-side consumers (`webPageNoindex`, `scoreNoteHtml`, the sitemap) are proven by their boundary tests passing unedited. Then set the constant to 71, write down beforehand which tests should stay green (the CLI on-demand `noindex` tests in `tests/audit-result-route.test.ts`, which read the stored `badge.eligible`), run the suite, record which went red and which stayed green against that prediction, and revert.
- **Patterns to follow:** `src/shared/breadcrumb.ts` (a pure module three module graphs import); `src/build/badge.mjs` re-exporting the shared constant.
- **Test scenarios:**
  - the constant is 70;
  - the predicate is true for 70 and 100 and false for 69;
  - the predicate is false for `"95"`, `NaN`, `null`, and `undefined`;
  - `BADGE_ELIGIBILITY_FLOOR_PCT` equals the shared constant;
  - the vendored scoring spec's eligibility sentence names the constant's value;
  - every committed `scorecards/*.json` has `badge.eligible` equal to "clears the floor and has a `scorecard_url`";
  - the existing boundary tests pass with their expectations unedited: badge floor at 0.70 in `tests/build.test.ts`, the web headline table and numeric-string case in `tests/audit-result-route.test.ts`, the seeded 69/70 followed-link cases there and in `tests/web-audit-provenance-render.test.ts`, and the 70/69 sitemap case in `tests/sitemap-served-dates.test.ts`.
- **Verification:** the two `dist/` trees differ only in the two clock-stamped lines, and the degrade run matches its prediction.

### U2. Review builder and own-entry rule

- **Goal:** one pure function returns the node or nothing, and one rule says whether a CLI target is anc's own.
- **Requirements:** R4, R5, R6, R7, R8, R11.
- **Dependencies:** U1, and the Rich Results Test probe in § Verification Contract.
- **Files:** create `src/shared/scorecard-review.ts`; modify `src/shared/scorecard-format.mjs` (export the link function, KTD7); test `tests/scorecard-review.test.ts`, which catches gate and field mistakes on plain inputs and misses how each page computes those inputs (U3 to U5).
- **Approach:** KTD4, KTD6, KTD7, KTD9. The function reads the floor only through `clearsScoreFloor`.
- **Patterns to follow:** `breadcrumbJsonLd` in `src/shared/breadcrumb.ts` (a node builder shared by the build and the Worker).
- **Test scenarios:**
  - Covers AE1. Indexable, headline 70, not own: a node whose `reviewRating` is 70 out of 100 with `worstRating` 0, and whose `author` and `publisher` are the Organization `@id`;
  - Covers AE2. Headline 69: nothing;
  - Covers AE6. Headline `"85"`, and headline `NaN`: nothing;
  - Covers AE7. Not indexable at 90: nothing;
  - Covers AE3. Own at 100: nothing;
  - an audit day yields `datePublished` equal to it; no audit day yields no `datePublished` key;
  - an item with no link yields no `url` key;
  - the link function returns the repository, else the homepage, else the package page, and nothing for a tool with none, matching the link `buildScorecardBody` prints for the same object;
  - the owner rule: `brettdavies/agentnative-cli`, `BrettDavies/xurl-rs@main`, and registry repo `brettdavies/xurl-rs` are own, and so is a bare `bird` whose install package is `brettdavies/tap/bird`; `o/r@main`, a bare `ripgrep`, a bare `bird` whose install package is `bird`, and registry repo `BurntSushi/ripgrep` are not.
- **Verification:** the tests pass, having failed before the module existed.

### U3. Curated CLI pages at build time

- **Goal:** each curated CLI page at 70 or more carries its node in `dist/`.
- **Requirements:** R4, R5, R7, R8, R10, R11.
- **Dependencies:** U2.
- **Files:**
  - modify `src/build/shell.mjs` (`emitShell` takes an optional review node and appends it after the breadcrumb node), `src/build/08-scorecards-emit.mjs`;
  - test `tests/structured-data.test.ts`: its unit cases catch the shell's handling of the node; its sweep of every built page catches a wrong gate or value on curated pages and misses every Worker-rendered page.
- **Approach:**
  1. `08-scorecards-emit.mjs` calls the builder with indexable true, the headline from `scorePctOf(scorecard)`, own from the registry `repo`, the item per KTD7, and the audit day from `scorecardDate(scorecard)`. The page's TechArticle `dateModified` is never earlier than that day and can be later: `dated()` returns the newer of the audit day and the day the page's title or description last changed (`loadHeadDates` in `src/build/head-dates.mjs`).
  2. `emitShell` places the node only when given one; the deferred token is U4's.
- **Test scenarios:**
  - `emitShell` given a node emits exactly one `Review` naming the Organization as publisher; without one it emits none;
  - Covers AE1, AE2. In the sweep, a `/score/<name>` page carries one `Review` when its committed `badge.score_pct` is 70 or more and it is not own, and none otherwise;
  - in the sweep, `ratingValue` equals the number in the page's `bigscore__n` element, and `datePublished` equals the UTC day of the committed scorecard's `run.started_at` and is no later than the page's TechArticle `dateModified`;
  - Covers AE3. `/score/anc` and `/score/xr` carry none;
  - Covers AE13. Every built page outside `/score/` carries none, including `/scorecards` and `/`;
  - the sweep reuses the existing `_internal` filter in `tests/structured-data.test.ts`, which leaves out `dist/_internal/score-live-shell.html`, and requires a minimum number of `/score/` pages, so an empty `dist/score/` cannot pass;
  - the existing per-page counts still hold, including two top-level SoftwareApplication nodes.
- **Verification:** the Rich Results Test gate in § Verification Contract passes on a built page at 70 or more and finds no Review snippet on one below 70. A failure that only an invented field would clear stops the work for OQ2.

### U4. Worker slot and CLI result pages

- **Goal:** on-demand CLI and branch pages at 70 or more carry the node, and no other Worker page carries the slot.
- **Requirements:** R4, R5, R7, R8, R10, R11.
- **Dependencies:** U3.
- **Files:**
  - modify `src/build/shell.mjs` (the template's deferred token), `src/worker/shell-template.ts` (slot, typed `review` field), `src/worker/audit/result.ts` (the `Rendered` type gains a lazy `reviewSubject` field, `respondCli` supplies it, and `respond` builds and passes the node);
  - tests:
    - `tests/audit-result-route.test.ts`, serving the real `emitShellTemplate()` as the `realShell` cases do; catches the gate on served Worker HTML and misses the curated build path;
    - `tests/shell-template-literal.test.ts`, `tests/breadcrumb-agreement.test.ts`, `tests/structured-data.test.ts` (template graph), and the `emitShellTemplate` placeholder list in `tests/build.test.ts`.
- **Approach:**
  1. The slot follows KTD5.
  2. `serveCli` and `serveBranch` supply the headline from `scorePctOf(record.scorecard)` and own from the target's owner segment. The item name and link come from the `tool` object `respondCli` already builds, through KTD7's link function. That object has no `repo` or `url`, so the link is the package page from `record.install`, or none.
  3. `respond` is shared by every lane and receives a `Rendered` whose `html` and `markdown` are lazy, so the lane's inputs reach it the same way: `Rendered` gains one optional lazy field, `reviewSubject`, that returns the headline, the own flag, and the reviewed item, or nothing. `respondCli` supplies it from steps 1 and 2. `respond` calls it only on the HTML branch, after the JSON and markdown branches have returned, and calls the builder with indexable as the negation of its `noindex` and the audit day as the `dateModified` it already computes.
- **Test scenarios:**
  - Covers AE4. `ouch` with `badge.eligible` true at 71: one `Review`, `ratingValue` 71, `datePublished` equal to the TechArticle `dateModified`;
  - an `eligible` false record at 60: none;
  - Covers AE5. `eligible` true with `score_pct` 60: none;
  - Covers AE6. `eligible` true with `score_pct` stored as `"85"`: none;
  - `o/r@main` as the default branch at 90: one; Covers AE7. `o/r@feature` at 90: none;
  - Covers AE8. `brettdavies/xurl-rs@main` at 96: none;
  - a bare-binary `bird` record, `badge.eligible` true, installed from `brettdavies/tap/bird`, at 90: none;
  - a tool name containing `</script>`: the served HTML has no raw `</script` inside the JSON-LD block, the block parses, and the name reads back unchanged;
  - a tool name containing `$&` is written literally;
  - a `/score/` target spelled as the review slot's token renders as itself, added to the token table in `tests/shell-template-literal.test.ts` beside `{{BREADCRUMB_NAV}}`;
  - Covers AE13. The 404 page and `/scoring` have no `Review` and no `{{` left; the `/md` twin and `/json` contain no `"Review"`.
- **Verification:** tests pass. A locally served on-demand CLI page, from a record seeded into local R2 and fetched with `Accept: text/html`, carries the node, and its HTML passes the Rich Results Test gate.

### U5. Website result pages

- **Goal:** seeded and on-demand website pages at 70 or more whose stored audit found an app surface carry the node; no other website page does.
- **Requirements:** R4, R5, R7, R9, R10, R11.
- **Dependencies:** U4.
- **Files:**
  - create `src/worker/audit-web/app-surface.ts` (KTD10's reader and its token constant);
  - modify `src/worker/audit-web/score.ts` (export `rowApplied`), `src/worker/audit/result.ts` (`serveWeb`), `src/worker/audit-web/follow-trail.ts` (export `inSelfZone`);
  - tests: `tests/app-surface.test.ts`, which catches a wrong token set, a "Not applicable" row read as applied, and a retired id counted, and misses how `serveWeb` wires the reader; `tests/audit-result-route.test.ts`, using `onDemandEnv` with hosts other than `anc.dev`, because the shared `WEB_RECORD` is keyed to `anc.dev`, and serving the real normalized registry as its existing cases do.
- **Approach:** `serveWeb` supplies the headline from `scoresOf(record.scorecard).relative` (KTD8), own from `inSelfZone(host)` (KTD6), and the item per KTD7, and builds the node only when KTD10's reader holds for the stored rows against the registry the page body already loads. It does so through the `reviewSubject` field U4 adds to `Rendered`: serveWeb's subject loads the registry through `loadWebAuditRegistry`, which keeps one copy per isolate (`src/worker/audit-web/registry.ts`), so it shares the page body's load, and returns nothing when the reader does not hold. `respond` calls the subject only on the HTML branch, so the markdown and JSON paths never load the registry for it.
- **Test scenarios:**
  - Covers AE11. An on-demand host at 70 whose `openapi` row passed: one `Review`, `ratingValue` 70; at 69 the page is `noindex` and carries none;
  - Covers AE9. A seeded host at 70 whose `mcp-initialize` row passed: one;
  - Covers AE10. The same seeded host at 69, indexable: none;
  - Covers AE14. A seeded host at 85 whose rows gated on `api-surface`, `mcp-present`, and `auth-present` are all `n_a` with `antecedent-unmet`: none;
  - Covers AE15. A host at 90 whose only applied MCP-category row is `webmcp`: none;
  - Covers AE16. The registry asset answers 404: the page renders and carries none;
  - a host at 80 whose MCP endpoint requires sign-in and whose `oauth-discovery` row applied: one;
  - a host at 80 whose only app-surface row carries an id the live registry does not hold: none;
  - in `tests/app-surface.test.ts`, with no root response (the root fetch failed), `resolveAntecedent` returns no `error` for `api-surface`, `mcp-present`, or `auth-present`, so a failed fetch cannot read as an app surface (KTD10);
  - Covers AE12. `anc.dev` at 100: none; `www.anc.dev` rendered as its own page at 96: none;
  - a record whose `score.relative` is 82 and `score_pct` 64: `ratingValue` 82, the number the page prints;
  - `score.relative` stored as `"95"`: none.
- **Verification:** tests pass, and a locally served website page at 70 or more with an app surface passes the Rich Results Test gate.

### U6. Design record and glossary

- **Goal:** the repository's design record states the rating rule and the shared floor.
- **Requirements:** R1, R4.
- **Dependencies:** U4, U5.
- **Files:** modify `DESIGN.md` (§4.14 Schema.org / SEO surface: the Review rule, with the website app-surface test; the website result-page indexing bullet: name the shared floor), `CONCEPTS.md` (a "score floor" entry naming the constant and its readers).
- **Approach:** present-state prose; cite R4 and KTD6's rule, not the code.
- **Test expectation:** none, documentation only.
- **Verification:** `bun run lint` passes on the changed markdown.

---

## Verification Contract

| Gate | How | When |
| ---- | --- | ---- |
| Local suite | `bun run lint`, `bun run typecheck`, `bun run build`, then `bun test`, in that order (`tests/regression.test.ts` reads `dist/`) | every unit |
| New tests prove something | each new test run against the code before its change and its failure output quoted in the PR | every unit with tests |
| Rich Results Test, probe | before U2, paste one hand-written HTML page into https://search.google.com/test/rich-results (code tab) carrying two Review nodes of KTD7's shapes, a CLI item (`SoftwareApplication` with `name`, `applicationCategory` `DeveloperApplication`, `url`) and a website item (`WebApplication` with `name`, `url`), each with KTD4's rating, author, publisher, and `datePublished`. Read every detected item's issues. An error-severity issue that only an invented field would clear raises OQ2 for that lane before its units are built (CLI: U2 to U4; website: U5); U1 proceeds either way. The real-output gates below still run | before U2 |
| Floor unchanged | `dist/` at U1 matches `dist/` at its parent, built from clean checkouts on the same UTC day, except the `security.txt` `Expires:` line and the MCP catalog's `generated_at` (U1 execution note); the degrade-to-71 run matches its written prediction | U1 |
| Rich Results Test, code mode | paste the HTML into https://search.google.com/test/rich-results (code tab), then read every detected item and each item's issues, not the verdict. Pages: a built `dist/score/<name>.html` at 70 or more and one below; a page served by `bun run dev` from a record seeded into local R2 (`wrangler r2 object put --local`, keyed by `keyFor` in `src/worker/score/cache.ts` for a CLI record or in `src/worker/audit-web/cache.ts` for a website record), fetched with `Accept: text/html,application/xhtml+xml`. Screenshots stay out of the repository | U3, U4, U5 |
| Staging served HTML | after the `dev` merge deploys, fetch one marked and one unmarked staging scorecard through Cloudflare Access with `Accept: text/html,application/xhtml+xml` and read the graph. The Rich Results Test cannot reach staging | after merge, prime |
| Production | Rich Results Test in URL mode on a curated CLI page at 70 or more, one below, a website page at 70 or more with an app surface, a documentation or content site at 70 or more, `/score/anc`, and `/scorecards`; after recrawl, URL Inspection through the search-presence skill, reading `richResultsResult.detectedItems[].items[].issues[]` | after release, prime |

---

## Definition of Done

- U1 to U6 are merged to `dev`.
- Every new test was observed failing before its change, and the output is quoted in the PR.
- U1's `dist/` comparison and degrade run are recorded in the PR.
- The Rich Results Test gate passed on a built CLI page, a Worker-rendered CLI page, and a website page with an app surface, or OQ2 went to Brett and was answered.
- The `ce-code-review` and `/cso` verdicts are posted as PR comments, with every in-scope finding applied.
- No `any` in any form, no leftover experimental code, and no floor literal outside `src/shared/score-floor.ts` in this repository's source.

---

## Review log

- 2026-12-13: plan written.
- 2026-12-13: ce-plan document review (ce-doc-review, non-interactive, Opus, from a clone of 4f2ba1b's content). Applied: U1's `dist/` comparison allows the two clock-stamped build lines; U3's date test checks `datePublished` against the audit day, since a curated page's `dateModified` can be later; the Success Criteria, stop condition and R7 follow both; the sitemap `lastmod` move and the expected Search Console warnings are stated; OQ2 notes a registry field reaches curated pages only. Dismissed: asking OQ2 before U3's gate, and asking whether to exclude anc's own entries, both settled by Brett through the coordinating session (OQ2 stays conditional; the exclusion stands).
- 2026-12-13: Brett answered the website item-type question (OQ1) through the coordinating session: website scorecards at 70 or more are marked as `WebApplication` only where the audit found an API, an MCP server, or a sign-in surface. Recorded as a Key Decision with KTD10; OQ1 left Decisions for Brett, and U5 no longer waits on it.
- 2026-12-13: /plan-eng-review round 1 started (headless, Opus, effort high, from a clone of 183044f).
- 2026-12-13: /plan-eng-review round 1 ended on 31d803d. Verdict: changes applied; P0 0, P1 0, P2 3, P3 4; no new decision for Brett. Applied: a hand-written Rich Results Test probe of both lanes before U2, which raises OQ2 early for a rejected lane; the Worker seam, a lazy `reviewSubject` on `Rendered` that `respond` calls only for HTML, sharing the per-isolate registry load on the website lane; KTD10's reliance on the three antecedent tokens never resolving to `error`, with a U5 test that holds it; KTD4's `@id` source and KTD8's CLI integer evidence; U3's sweep reusing the existing `_internal` filter; a U4 token-literal test.
- 2026-12-13: /compound-engineering:ce-doc-review round 1 started (headless, Opus, effort high, from a clone of 64029c3).
- 2026-12-13: /compound-engineering:ce-doc-review round 1 ended on 53fdaec. Verdict: 1 fix applied, no open items, nothing for Brett. Applied: KTD6 also reads the owner from a bare-binary record's stored install package (`brettdavies/tap/bird`), since `bird` is operator-owned and absent from `registry.yaml`; U2 and U4 gained cases for it, and the Risks row names the case still missed (an install package with no owner). Dropped: a CLI-only Rich Results rejection path, since the website item states fewer of the checked fields and would fail first.
- 2026-12-13: /plan-devex-review not run: the plan adds no command, flag, output, or setup step a developer or agent runs, and the brief names the two reviews above.
- 2026-12-13: build PR #672: /compound-engineering:ce-code-review round 1 started (headless, Opus, effort high, 2400 s bound, from a clone of 425c2b5).
- 2026-12-13: build PR #672: security review round 1 started with /security-review, standing in for /cso, which gstack removed on 2026-11-25 (headless, Opus, effort high, 2400 s bound, from a clone of 425c2b5).
- 2026-12-13: build PR #672: security review round 1 ended on 425c2b5. Verdict: no findings; P0 0, P1 0, P2 0, P3 0. It held that stored text reaches the JSON-LD script element only through `jsonForScript`, that the single-pass substitution writes dollar sequences literally, and that only indexability, the numeric headline, the own rule, and the app surface decide the rating. Verdict posted on the PR.
- 2026-12-13: build PR #672: /compound-engineering:ce-code-review round 1 ended on 425c2b5. Verdict: ready with fixes; P0 0, P1 0, P2 1. Applied in 45d3d61: the website lane's own-zone check reads the hostname without its port, so `anc.dev:8443` stays unrated, held by a route case at 100. Not applied (reported residual risks and testing gaps, none a finding): a bare-binary anc tool installed by a non-path package reads as not own; the build's CLI own check reads only the registry repo; the build's plain `JSON.stringify` of committed registry data; Google's acceptance of the item shapes.
- 2026-12-13: Brett decided, through the coordinating session, to check rich results after release through the URL Inspection API: the probe before U2 and the code-mode Rich Results Test gates in U3 and U5 are dropped, and their stop condition no longer applies. Once Google recrawls, the coordinating session reads each scorecard's rich-result verdict; a rejected lane loses its stars in a follow-up.
