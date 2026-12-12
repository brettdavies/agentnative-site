---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "Quick search and agent-surface fixes from the 2026-12-12 review - Plan"
type: fix
date: 2026-12-12
topic: quick-search-agent-surface-fixes
---

# Quick search and agent-surface fixes from the 2026-12-12 review - Plan

## Goal Capsule

- **Objective:** anc.dev passes its own web audit's `llms-txt-links` check, and crawlers and agents reading it get no dead or redirecting internal links, cheap revalidation of unchanged pages, an HTTPS-only signal, and answers instead of 404s on the paths they keep guessing. Structured data and the flagged Lighthouse audits stop warning.
- **Authority:** the brief (Brett, 2026-12-12, through agentnative-site-prime) sets scope and limits. R1 to R11 are the product contract; KTDs bind mechanism; units override neither. Answers to § Open Questions override any requirement or KTD they touch.
- **Execution profile:** one PR, `fix/quick-seo-fixes` to `dev`. Site `dev` is frozen until #503 and #504 merge, so the plan and the PR stay on that branch until the prime reports the freeze lifted.
- **Stop conditions:**
  - A fix needs a new route family, a change to the MCP wire contract, or work beyond the brief's eight items: stop and report to the prime.
  - HSTS would carry `includeSubDomains` or `preload`: stop.
  - A step would call DataForSEO, directly or through OpenSEO: stop.
  - A change would rewrite page copy, a title, a meta description, or a `/fix/` page template: stop.
- **Who finishes:** this slot builds, verifies on built and served output, and runs the reviews. The prime merges after the freeze lifts and Brett gives the go.

---

## Product Contract

### Summary

Six small changes to the build and the Worker. `/llms.txt` names the MCP endpoint as text instead of linking it. `/changelog` stops linking a redirect. Every HTML and markdown page the Worker builds gets a body-hash `ETag` and answers a matching conditional request with 304. Every https response gets one year of `Strict-Transport-Security`. Two guessed sitemap paths and the `.md` form of a CLI scorecard URL redirect to the documents they name. The JSON-LD prices the MCP server at zero and dates the pages that have a stable source. The header install switch, the CLI audit tables and the badge preview each pass the Lighthouse audit that flagged them.

### Problem Frame

The 2026-12-12 review (operator files under the prime's `.context/openseo/review-2026-12-12/`) re-measured production after release a2d0354. Re-measured again on 2026-12-12 at about 15:17 UTC:

- `/score/anc.dev` marks `llms-txt-links` broken: `/llms.txt` links `https://anc.dev/mcp`, which answers 405 to the GET an agent sends.
- `/changelog` links `/.well-known/ai-catalog.json`, which 301s to `/.well-known/ard.json` (audit row L2).
- Googlebot made 71 requests in 24 hours. `/p1.md` and `/p1` negotiated to markdown send an `ETag` and answer a matching `If-None-Match` with 304. `/p1` as HTML, `/score/ripgrep` in every representation, and the homepage send no validator (audit row X7).
- No response sends `Strict-Transport-Security` (audit row X5).
- Crawlers got 404 on `/sitemap.xml.gz` and `/sitemaps.xml` (Bingbot), and on `/score/shell-gpt.md`, `/score/trivy.md` and `/score/miller.md` (meta-externalagent), whose twins live at `/score/<name>/md`. `/score/glaforge.dev/md`, which Bingbot also got as a 404, answers 200 now.
- `/score/skills.danicat.dev` is on the public web board, indexable and self-canonical, and is the only board-linked scorecard missing from the sitemap.
- Structured data warns `TechArticle` without `datePublished` on `/`, `/scorecards`, `/skill`, `/score/ripgrep`, `/score/vercel.com` and `/fix/openapi`. It also warns that the "anc.dev MCP server" `SoftwareApplication` has no `offers`.
- Lighthouse flags `label-content-name-mismatch` on the header install switch (visible "brew") on `/audit`, `/install`, `/p1`, `/` and `/score/vercel.com` desktop. It flags `td-has-header` and `unsized-images` on `/score/ripgrep`.

### Requirements

**Agent surfaces**

- R1. `/llms.txt` states the MCP endpoint URL without a markdown link, so every link it carries answers 2xx or 3xx. The endpoint URL, its POST-only use and the 405 note stay in the Programmatic access section.
- R2. `/changelog` links no URL that redirects; the 2026-10-05 entry keeps naming `/.well-known/ai-catalog.json`, as text.

**Revalidation and transport**

- R3. Every 200 HTML or markdown response the Worker serves carries an `ETag`, and a GET or HEAD whose `If-None-Match` matches it gets a 304 with no body (KTD1, KTD2).
- R4. Every https response carries `Strict-Transport-Security: max-age=31536000`, with no `includeSubDomains` and no `preload` (KTD3).

**Crawler paths**

- R5. `/sitemap.xml.gz` and `/sitemaps.xml` answer 301 to `/sitemap.xml` (KTD5).
- R6. `/score/<name>.md`, where `<name>` is a curated CLI with a scorecard and no website `<name>.md` has a stored scorecard, answers 301 to that CLI's `/score/<name>/md` (KTD6).
- R7. The served sitemap lists every website result the public board links whose page is indexable. This reverses a documented design line, so it waits on OQ1 (KTD9).

**Structured data**

- R8. The `anc.dev MCP server` `SoftwareApplication` node carries an `Offer` at price 0 USD on every page.
- R9. The `TechArticle` node carries `datePublished` on every build-emitted page with a stable source file; a page without one states no date (KTD7).

**Accessibility**

- R10. The header install switch's accessible name contains its visible label as a word for every package manager.
- R11. On a CLI scorecard, every audit-table data cell has a column header, and the badge preview image declares its width and height. The rendered page looks the same as before.

### Scope Boundaries

- **Not built, by limit:** HSTS `includeSubDomains` and `preload` (the coordinating session's limit). Any change to copy, titles, descriptions, or `/fix/` templates (Brett's limit; the content rewrite is a separate plan).
- **Not built, judged:** `Last-Modified` (KTD2). Revisit if production HTML still has no validator after OQ2 and Brett wants a date-based one.
- **Not built, judged:** `aggregateRating` on either `SoftwareApplication`. It may only come from genuine ratings, and none exist.
- **Not built, judged:** `datePublished` on `/score/<target>` and `/fix/<check>`. A CLI scorecard's file is renamed on a version change (`scorecards/rg.json` became `scorecards/ripgrep-v14.1.1.json`), and every check shares one YAML file, so git gives no first day per page. Website results render from R2 with no first-seen record. Revisit if a per-page first-published record appears.
- **Outside the brief, reported to the prime:** a `/check` to `/audit` redirect (meta-externalagent got one 404 there, and the target is the same document). The board-row and "Copy prompt" `label-content-name-mismatch` items. The `<link rel="mcp">` head tag that the checker counts under L1.
- **Not a defect:** `/score/glaforge.dev/md` answers 200 now, and `/score/electricwheelchairshop.com` is a never-audited website whose 404 is correct.

### Deferred to Follow-Up Work

- Production HTML validators: load the Web Analytics beacon from the page shell and turn automatic setup off (OQ2, option b).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A body-hash `ETag` at `serveSite`, 304s answered there too.** `serveSite` in `src/worker/index.ts` is the one function every site response passes through, cached and uncached, before the HEAD body strip. A 200 whose `Content-Type` is `text/html` or `text/markdown`, that has no `ETag` and no `no-store`, gets a strong tag: a truncated SHA-256 of the body bytes, quoted. A request whose `If-None-Match` matches under weak comparison (RFC 9110 §13.1.2), or is `*`, gets a 304 carrying the 200's headers minus `Content-Length`. Static assets keep the binding's own tag, and the binding answers their conditional requests itself, because the asset fetch reuses the client's headers. The cached entrypoint stores the tag with the response, so the cache answers conditionals on a HIT. A hash over the bytes cannot claim "not modified" for a changed page, which is what makes it the correct validator for pages built per request.
- KTD2. **No `Last-Modified`.** A date is correct only if it moves with every change to the bytes. Template, nav, stylesheet-hash and board changes alter the HTML without moving any content date, so a 304 against one would hide them. A build timestamp fails after a `wrangler rollback`. Google's crawlers use `ETag` when both are present.
- KTD3. **HSTS at the gateway `fetch`.** The default export's `fetch` sees every response: the canonical-host redirect, the `/mcp` bypass, and every cached HIT. It adds the header when the request URL is https. Browsers ignore it over http anyway, and local dev stays clean. `max-age=31536000` meets the audit's one-year bar.
- KTD4. **The MCP endpoint is an unlinked entry of the same list.** `programmaticAccess` entries gain an optional `linked: false` that renders `- <label>: \`<url>\``, the shape `MACHINE_ENTRY_POINTS` already uses in `src/build/shell.mjs` and `/.well-known/ai.txt` uses for the same endpoint. The audit reads only `](...)` destinations (`markdownHrefs` in `src/worker/audit-web/handlers/shared.ts`), so a code span is never probed.
- KTD5. **Sitemap guesses join the exact-path redirect table.** `RETIRED_REDIRECTS` in `src/shared/audit-routes.ts` already answers before the asset fetch with a 301 and a short cache. `/sitemap.xml.gz` names the same sitemap, gzip-encoded. `/sitemaps.xml` is the name crawlers guess for the same file, and it never named another document. Both map to `/sitemap.xml`.
- KTD6. **The `.md` scorecard form redirects only on a website miss.** `/score/x.md` classifies as the website `x.md` (Moldova's TLD), so the redirect lives in `serveWeb`'s no-record branch in `src/worker/audit/result.ts`, after the cache read. A stored website scorecard at that path keeps its page. The stem must be a curated slug or binary alias with a scorecard (`hasScorecard`, `curatedEntryForBinary`). The target is the curated name's `/md` twin. The branch applies only to the bare path, never to `/score/x.md/md` or `/json`.
- KTD7. **`datePublished` from `fileDate.published` of a stable source.** That is the earliest day the page's source first appeared at its path, the rule principle pages and subpages already follow. `/` uses `content/_intro.md` (2026-04-14). `/scorecards` uses `registry.yaml` (2026-04-17). `/coverage` uses `src/data/coverage-matrix.json` (2026-04-21). `/skill` uses `src/data/skill/skill.json` (2026-06-01). Pages without a stable source state none (Scope Boundaries).
- KTD8. **Accessibility fixes add markup and change no visible styling.** axe 4.14, the version Lighthouse runs, tokenizes the name, drops parenthesized text and needs the visible label as a contiguous token run. "Install via Homebrew" has no "brew" token, so the brew entry's spoken name gains "brew" outside parentheses. The audit tables gain a `<thead class="visually-hidden">` with Status, Check and Evidence column headers. The badge preview `<img>` gains `width` and `height` attributes read from the badge SVG the build already renders. The stylesheet's `height: 20px; width: auto` still sizes it, so the attributes only declare its size.
- KTD9. **Pending OQ1: the served sitemap adds listed, indexable board rows.** `serveSitemap` in `src/worker/sitemap.ts` already reads the board (`resolveBoardEntries(env, 'all')`). For each non-curated row whose page clears the same floor `webPageNoindex` applies, it appends a `<url>` with the row's `scored_at` day as `<lastmod>`.

### Assumptions

- The brief asked for a light plan; it stays Lightweight although it touches public HTTP surfaces, because each unit's verification runs on the built or served output.
- `/plan-devex-review` is not run: the change adds no command, flag, setup step or output contract that someone runs.

### Sources

- Operator evidence: the prime's `.context/openseo/review-2026-12-12/review.md`, `audit-indexability.json`, `structured-data.json`, `crawler-logs-24h.json`, `crawler-logs-168h.json`, and `lighthouse-rerun-2026-12-12/report.md` with `psi-lab.json`.
- Cloudflare ETag behavior: <https://developers.cloudflare.com/cache/reference/etag-headers/>; Web Analytics automatic setup and its injection: <https://developers.cloudflare.com/web-analytics/faq/>; the undocumented ETag removal: <https://github.com/cloudflare/cloudflare-docs/issues/11964>.
- axe 4.14.1 `isLabelContainedInName` and `curateTokens` (token run, parentheticals removed); Lighthouse `unsized-images` `isSizedImage` (both HTML attributes count as sized).

---

## Implementation Units

### U1. llms.txt endpoint line and the changelog link

- **Goal:** the site's own `/llms.txt` and `/changelog` link nothing that fails or redirects.
- **Requirements:** R1, R2.
- **Dependencies:** none.
- **Files:** `src/build/llms.mjs`, `src/build/09-llms-emit.mjs`, `content/changelog.md`, `tests/build-discovery-emit.test.ts`, `tests/agent-readiness-discovery.test.ts`, `tests/build.test.ts`.
- **Approach:**
  1. `buildLlmsIndex` renders a `linked: false` entry as text with the URL in a code span (KTD4).
  2. `emitLlmsSurface` marks the `/mcp` entry `linked: false`.
  3. The changelog's 2026-10-05 entry names the old path in a code span.
- **Patterns to follow:** `MACHINE_ENTRY_POINTS` rendering in `src/build/shell.mjs`; the `## Endpoints` list in `src/build/11a-discovery-emit.mjs`.
- **Test scenarios:**
  - The built `/llms.txt` Programmatic access section has five `- [` link lines and one `- MCP server (streamable HTTP): \`https://anc.dev/mcp\`` line.
  - No markdown link destination in the built `/llms.txt` is `https://anc.dev/mcp`.
  - `buildLlmsIndex` renders an entry without `linked` as a link, unchanged.
  - The built `/changelog` HTML and twin contain no link to `/.well-known/ai-catalog.json`.
- **Verification:** every markdown destination in the served `/llms.txt`, extracted with the audit's own `markdownHrefs`, answers 2xx or 3xx from the local Worker.

### U2. Body-hash validators and 304s

- **Goal:** the homepage, the leaderboard, `/audit`, and every `/score` result representation carry an `ETag` and answer a matching conditional request with 304.
- **Requirements:** R3.
- **Dependencies:** none.
- **Files:** `src/worker/validators.ts` (new), `src/worker/index.ts`, `src/worker/headers.ts` (contract comment), `DESIGN.md` (§3.4 "Response headers (A8)"), `tests/worker-validators.test.ts` (new), `tests/web-audit-homepage-inject.test.ts`, `tests/scorecards-board-inject.test.ts`.
- **Approach:** a validator step in `serveSite` after `handleSiteRequest`, before the HEAD strip (KTD1). The existing `headers.delete('etag')` calls on injected pages stay: they keep the asset's tag off a rewritten body, and the step then tags the body actually sent.
- **Patterns to follow:** `serveSite`'s HEAD handling; the request-scoped helpers in `src/worker/headers.ts`.
- **Test scenarios:**
  - A Worker-built 200 HTML page with no tag gains a quoted strong tag, and the same body gives the same tag on a second request.
  - A different body gives a different tag.
  - `If-None-Match` equal to the tag, to `W/"<tag>"`, to a list containing it, or to `*`, each gets a 304 with no body that keeps the 200's `ETag`, `Cache-Control` and `Vary`.
  - A non-matching `If-None-Match` gets the 200.
  - HEAD gets the same tag as GET, and the 304 for a matching HEAD.
  - A static asset response keeps the binding's tag unchanged.
  - A 404, a `no-store` response such as `/scoring`, and a JSON or SVG response gain no tag.
  - Through the Worker's `fetch`: the homepage and leaderboard injections carry a tag that is not the asset's `"asset-etag"`. The two inject tests change from "no ETag" to "not the asset ETag".
- **Verification:** on the local Worker, `/`, `/scorecards`, `/audit`, `/score/ripgrep` and `/score/ripgrep/md` each answer a second request carrying the first response's `ETag` with 304.

### U3. Strict-Transport-Security

- **Goal:** every https response tells browsers to stay on HTTPS for a year.
- **Requirements:** R4.
- **Dependencies:** none.
- **Files:** `src/worker/index.ts`, `src/worker/headers.ts` (contract comment), `DESIGN.md` (§3.4 "Response headers (A8)"), `tests/worker.test.ts`.
- **Approach:** the default export's `fetch` sets the header on the response it returns when the request URL is https (KTD3), copying headers first because a loopback response's headers can be immutable.
- **Test scenarios:**
  - An https page, a canonical-host redirect, a `GET /mcp` 405 and a static asset each carry `max-age=31536000` and nothing else in the header.
  - An http request URL gets no HSTS header.
- **Verification:** `wrangler dev --local-protocol https` serves the header on `/`, a 404 and `/mcp`.

### U4. Crawler redirects

- **Goal:** the guessed sitemap paths and the `.md` form of a curated CLI scorecard land on the document they name.
- **Requirements:** R5, R6.
- **Dependencies:** none.
- **Files:** `src/shared/audit-routes.ts`, `src/worker/audit/result.ts`, `tests/audit-result-route.test.ts`, and the existing `RETIRED_REDIRECTS` test file.
- **Approach:**
  1. Two `RETIRED_REDIRECTS` entries (KTD5).
  2. In `serveWeb`'s no-record branch, a bare-path request whose host ends in `.md` and whose stem resolves to a curated entry with a scorecard redirects 301 to that entry's `/md` twin (KTD6).
- **Patterns to follow:** `serveCli`'s alias redirect; `redirect()` and `REDIRECT_HEADERS` in `result.ts`.
- **Test scenarios:**
  - `/sitemap.xml.gz` and `/sitemaps.xml` answer 301 to `/sitemap.xml`.
  - `/score/ripgrep.md` answers 301 to `/score/ripgrep/md`.
  - `/score/rg.md`, a binary alias, answers 301 to `/score/ripgrep/md`.
  - `/score/ripgrep.md` answers the website page when a stored website scorecard for `ripgrep.md` exists.
  - `/score/not-curated.md` keeps the not-audited 404.
  - `/score/ripgrep.md/md` and `/score/ripgrep.md/json` keep their website-lane answers.
- **Verification:** the local Worker answers each path above as listed.

### U5. Listed board rows in the sitemap (waits on OQ1)

- **Goal:** a website result the board links and search may index is in the sitemap.
- **Requirements:** R7.
- **Dependencies:** OQ1 answered (a).
- **Files:** `src/worker/sitemap.ts`, `src/shared/sitemap-entry.ts`, `DESIGN.md` (§4.14 sitemap line), `tests/sitemap-served.test.ts` (or the existing served-sitemap test file).
- **Approach:** per KTD9, reusing the floor function `webPageNoindex` uses, exported if it is not already.
- **Test scenarios:**
  - A listed, non-curated row at or above the floor appears once, with its `scored_at` day.
  - A row below the floor does not appear.
  - A curated row is not duplicated.
  - An empty board leaves the build's list unchanged.
- **Verification:** the local served sitemap lists a seeded listed row from a local R2 fixture.

### U6. Structured data

- **Goal:** the MCP server node states its price, and dated pages state when they were first published.
- **Requirements:** R8, R9.
- **Dependencies:** none.
- **Files:** `src/build/shell.mjs`, `src/build/06-homepage.mjs`, `src/build/08-scorecards-emit.mjs`, `tests/build.test.ts`.
- **Approach:**
  1. The MCP `SoftwareApplication` node gets the `offers` shape the `anc` node already uses.
  2. Each emitter in KTD7 passes `datePublished` from `fileDate.published`.
- **Test scenarios:**
  - Every built page's JSON-LD MCP node carries an `Offer` with price 0 and currency USD.
  - `/`, `/scorecards`, `/coverage` and `/skill` carry `datePublished` no later than `dateModified`.
  - A `/score/<name>` and a `/fix/<check>` page carry no `datePublished`.
- **Verification:** the built `index.html` and `scorecards.html` JSON-LD parses and holds both fields.

### U7. Accessibility

- **Goal:** the three flagged Lighthouse audits pass on the pages that flagged them, with no visible change.
- **Requirements:** R10, R11.
- **Dependencies:** none.
- **Files:** `src/client/install-cmd.ts`, `src/shared/scorecard-format.mjs`, `src/build/scorecards-render.mjs`, `src/build/badge.mjs`, `tests/install-cmd.test.ts` (or the existing client test), `tests/build.test.ts`.
- **Approach:**
  1. The brew entry's spoken name carries "brew" as its own word (KTD8).
  2. The audit tables gain the visually hidden header row.
  3. The build reads the badge SVG's root `width` and `height` and passes them to the preview `<img>`. The Worker's live page shows no preview and is unchanged.
- **Test scenarios:**
  - For each package manager, the switch's `aria-label` contains its visible label as a whole word.
  - Every audit table on a built CLI scorecard has a `<thead>` with three `th scope="col"` cells.
  - The built `/score/ripgrep` preview `<img>` carries `width` and `height` equal to `/badge/ripgrep.svg`'s root attributes.
- **Verification:** Lighthouse's accessibility audits run on the local `/score/ripgrep`, `/install` and `/p1` (desktop) and report no `label-content-name-mismatch` on the install switch, and no `td-has-header` or `unsized-images`. A Playwright screenshot of `/score/ripgrep` in light and dark themes matches one taken before the change.

---

## Verification Contract

| Gate | Command or check | Proves |
| --- | --- | --- |
| Build first | `bun run build` | `dist/` matches this branch before the suite reads it |
| Unit and build tests | `bun test` | every scenario above |
| Lint and types | `bun run lint`, `bun run typecheck` | style, dead code, types |
| Served headers | `bun run dev` on 8787 or the next free port; `curl -D -` with explicit `Accept` on each page in U2 | `ETag`, 304 on a repeat with `If-None-Match` |
| HSTS | `wrangler dev --local-protocol https`, `curl -k -D -` | header on https only |
| Self-audit link check | the audit's `markdownHrefs` over the served `/llms.txt`, each link fetched from the local Worker | R1 |
| Accessibility | Lighthouse accessibility category against the local pages in U7 | R10, R11 |
| Visual | Playwright screenshots, light and dark, before and after | R11's "looks the same" |

Production can be measured only after a release. The post-release recheck is the search-presence site audit (rows X5, X7, L2), `/score/anc.dev` after its next rescore, and a markdown and HTML `If-None-Match` probe. It is not part of this PR.

## Definition of Done

- R1 to R6 and R8 to R11 hold on the built and served output; R7 holds if OQ1 is (a) and is recorded as by design if (b).
- Each new test was seen failing against the unfixed source before the fix went in, with the failure quoted in the PR body.
- `bun run build`, `bun test`, `bun run lint` and `bun run typecheck` pass.
- No abandoned-attempt code or scratch file is in the diff.
- `/compound-engineering:ce-code-review` round 1 ran, its verdict is in a PR comment, and its in-brief findings are fixed.

## Open Questions

- OQ1. **Item 6: list on-demand board rows in the sitemap?** `DESIGN.md` §4.14 says "Its `<loc>` list stays the build's; an on-demand result is never listed." (a) List publicly listed rows that clear the indexable floor (KTD9, U5) and update that line. (b) Keep the design; the board link stays their discovery path. Recommendation: (a), because the page is already public, indexable and board-linked. Sent to the prime 2026-12-12; blocks U5 only.
- OQ2. **Production HTML validators.** Cloudflare Web Analytics automatic setup injects the beacon into each HTML response on anc.dev and removes the `ETag` (the markdown twins keep theirs). (a) Ship this PR's validators; production HTML stays untagged until a follow-up. (b) A follow-up PR loads the beacon from the page shell with the same public token, and Brett switches automatic setup off right after its release. (c) A build-time `Last-Modified` (KTD2 rejects it). Recommendation: (a) now, (b) next. Sent to the prime 2026-12-12; blocks nothing in this PR.

## Review log

- 2026-12-12: plan written on `fix/quick-seo-fixes` (site `dev` frozen until #503 and #504 merge); OQ1, OQ2 and a `DESIGN.md` scope grant sent to agentnative-site-prime.
- 2026-12-12: the prime took OQ1 and OQ2 to Brett. `DESIGN.md` §3.4 lands in this PR through an exact-path grant after the first refused push; §4.14 only if OQ1 is (a). The `/check` redirect stays out.
- 2026-12-12: `/plan-eng-review` started (Opus, `claude -p` from a clone of the pushed head). `/plan-devex-review` is not run: the plan adds no command, flag, output mode, or setup step.
