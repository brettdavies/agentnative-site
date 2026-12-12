---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "Quick search and agent-surface fixes from the 2026-12-12 review - Plan"
type: fix
date: 2026-12-12
topic: quick-search-agent-surface-fixes
status: active
prs: ["#662"]
---

# Quick search and agent-surface fixes from the 2026-12-12 review - Plan

## Goal Capsule

- **Objective:** anc.dev passes its own web audit's `llms-txt-links` check, and crawlers and agents reading it get no dead or redirecting internal links, cheap revalidation of unchanged markdown twins and result-page JSON (production HTML has no validator, OQ2), an HTTPS-only signal, and answers instead of 404s on the paths they keep guessing. The MCP server's structured data states its price, and the flagged Lighthouse audits pass; the `datePublished` warning on composite pages stays by design (KTD7).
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

Small changes to the build and the Worker. `/llms.txt` links the MCP endpoint's description and names the endpoint in its notes. `/changelog` stops linking a redirect. Every markdown twin the Worker builds, and every result page's JSON, gets a body-hash `ETag`, and the gateway answers a matching conditional request with 304. Every https response gets one year of `Strict-Transport-Security`. Two guessed sitemap paths and the `.md` form of a CLI scorecard URL redirect to the documents they name. The served sitemap lists the board's indexable website results. The JSON-LD prices the MCP server at zero. The header install switch, the CLI audit tables and the badge preview each pass the Lighthouse audit that flagged them.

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

- R1. Every markdown link in `/llms.txt` answers 2xx or 3xx to a GET, and every Programmatic access item stays a link, as llmstxt.org's file-list grammar requires. The MCP item links the endpoint's description and names `POST <origin>/mcp` in its notes (KTD4).
- R2. `/changelog` links no URL that redirects; the 2026-10-05 entry keeps naming `/.well-known/ai-catalog.json`, as text.

**Revalidation and transport**

- R3. Every 200 markdown response the Worker builds, and every 200 JSON representation of a result page, carries an `ETag`, and a GET or HEAD whose `If-None-Match` matches a response's tag gets a 304 with no body (KTD1, KTD2). HTML pages keep the headers they have (OQ2).
- R4. Every https response carries `Strict-Transport-Security: max-age=31536000`, with no `includeSubDomains` and no `preload` (KTD3).

**Crawler paths**

- R5. `/sitemap.xml.gz` and `/sitemaps.xml` answer 301 to `/sitemap.xml` (KTD5).
- R6. `/score/<name>.md`, where `<name>` is a curated CLI with a scorecard and no website `<name>.md` has a stored scorecard, answers 301 to the curated name's `/md` twin, so the alias `rg` lands on `/score/ripgrep/md` (KTD6).
- R7. The served sitemap lists every publicly listed board row whose website result clears the indexable floor, with its `scored_at` day as `<lastmod>`, in the one sitemap (KTD9, OQ1).

**Structured data**

- R8. The `anc.dev MCP server` `SoftwareApplication` node carries an `Offer` at price 0 USD on every page.
- R9. Composite pages state no `datePublished`, by design (KTD7); the validator's recommended-field warning on them stays.

**Accessibility**

- R10. The header install switch's accessible name contains its visible label as a word for every package manager.
- R11. On a CLI scorecard, every audit-table data cell has a column header, and the badge preview image declares its width and height. The rendered page looks the same as before.

### Scope Boundaries

- **Not built, by limit:** HSTS `includeSubDomains` and `preload` (the coordinating session's limit). Any change to copy, titles, descriptions, or `/fix/` templates (Brett's limit; the content rewrite is a separate plan).
- **Not built, judged:** `Last-Modified` (KTD2).
- **Not built, judged:** a postflight row for each sitemap guess. `scripts/release/postflight.sh` is outside this PR's paths, so the release postflight does not probe them; a follow-up can mirror the set the way `RETIRED_REDIRECTS` is mirrored.
- **Not built, by decision:** a validator on HTML. Cloudflare Web Analytics automatic setup, which stays on, injects its beacon into every HTML response at the edge and removes the `ETag`, so production HTML has no validator. Brett accepts that limit at anc.dev's crawl volume (OQ2). The other zone features that weaken or remove a tag (Email Obfuscation, Automatic HTTPS Rewrites, Rocket Loader) rewrite HTML only, so the markdown and JSON tags are unaffected; the edge's compression can turn a strong tag weak, which the weak comparison in KTD1 accepts. Worker-built JSON outside the result pages is not tagged either.
- **Not built, judged:** zone-level HSTS for Cloudflare-generated responses (a challenge page). It is a dashboard setting.
- **Not built, judged:** `aggregateRating` on either `SoftwareApplication`. It may only come from genuine ratings, and none exist.
- **Not built, judged:** `datePublished` on `/score/<target>` and `/fix/<check>`. A CLI scorecard's file is renamed on a version change (`scorecards/rg.json` became `scorecards/ripgrep-v14.1.1.json`), and every check shares one YAML file, so git gives no first day per page. Website results render from R2 with no first-seen record. Revisit if a per-page first-published record appears.
- **Outside the brief, reported to the prime:** a `/check` to `/audit` redirect (meta-externalagent got one 404 there, and the target is the same document). The board-row and "Copy prompt" `label-content-name-mismatch` items. The `<link rel="mcp">` head tag that the checker counts under L1.
- **Not a defect:** `/score/glaforge.dev/md` answers 200 now, and `/score/electricwheelchairshop.com` is a never-audited website whose 404 is correct.

### Deferred to Follow-Up Work

- None.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A body-hash `ETag` set at `serveSite`, 304s answered at the gateway.** `serveSite` in `src/worker/index.ts` is the one function every site response passes through inside the cached entrypoint, before the HEAD body strip. A 200 that has no `ETag` and no `no-store`, and is `text/markdown` or a result page's `application/json`, gets a strong tag there: a truncated SHA-256 of the body bytes, quoted. The stored object then carries the tag, so a HIT costs no hashing. The gateway `fetch` removes `If-None-Match` from the loopback request, so the cache and the asset binding only ever see unconditional requests, and no 304 can be stored or replayed by Workers Caching, whose conditional behavior on a fill is not documented. After the loopback returns, the gateway compares the client's `If-None-Match` (weak comparison, RFC 9110 §13.1.2; a list; or `*`) with the `ETag` the 200 carries, the body hash or the asset binding's own tag, and answers a match with a 304 carrying the 200's headers minus `Content-Length`. It does so before the page log and the view tally, so both record the status the client got. A hash over the bytes cannot claim "not modified" for a changed page, which is what makes it the correct validator for pages built per request. A HEAD fetches its asset with GET, because the asset binding answers HEAD with no body and the injected twins would otherwise hash an empty page; `serveSite` still drops the body. The 304 reads the unsent 200 body to its end under `waitUntil` rather than cancelling it: on a cache miss that body is the stream filling the cache, and Workers Caching documents no fill behavior for an abandoned stream. A website result in its re-audit countdown renders the seconds left, so two MISS renders a second apart carry different tags; that is correct, and a probe should not read the 200 as a defect. The scorecard view tally counts a `GET` answered 304 as a view, because a reader holding the page is shown it; counting only 200s would drop every returning browser once pages carry a tag.
- KTD2. **No `Last-Modified`.** A date is correct only if it moves with every change to the bytes. Template, nav, stylesheet-hash and board changes alter the HTML without moving any content date, so a 304 against one would hide them. A build timestamp fails after a `wrangler rollback`. Google's crawlers use `ETag` when both are present.
- KTD3. **HSTS at the gateway `fetch`.** The default export's `fetch` sees every response: the canonical-host redirect, the `/mcp` bypass, and every cached HIT. It adds the header when the request URL is https and its host is not a loopback name (`localhost`, `127.0.0.1`, `[::1]`). Browsers ignore it over http anyway, and HSTS covers every port of a host, so an https local check never pins every `localhost` dev server for a year. `max-age=31536000` meets the audit's one-year bar.
- KTD4. **The MCP item links the endpoint's description and names the endpoint in its notes.** llmstxt.org defines each file-list item as "a required markdown hyperlink `[name](url)`, then optionally a `:` and notes", and PR #591 kept the `/mcp` link for that reason. So `programmaticAccess` entries gain an optional `postEndpoint`, rendered `- [<label>](<origin><path>): \`POST <origin><postEndpoint>\``. The MCP item's `path` is `/mcp-docs.md`, the document `GET /mcp`'s 405 names as `rel="service-doc"`. The audit reads only `](...)` destinations (`markdownHrefs` in `src/worker/audit-web/handlers/shared.ts`), so the code span is never probed. The separate `MCP endpoint docs` item, which linked the same document, is dropped so no two items share a destination; the prose under the list still links it by that name.
- KTD5. **Sitemap guesses redirect from a set the sitemap module owns.** `SITEMAP_GUESS_PATHS` in `src/worker/sitemap.ts` joins the retired-path 301 branch in `src/worker/index.ts`, which answers before the asset fetch with a short cache. `RETIRED_REDIRECTS` is not used: its rows are retired paths, and `tests/postflight-retired.test.ts` requires each one mirrored in `scripts/release/postflight.sh`, outside this PR's paths. `/sitemap.xml.gz` names the same sitemap, gzip-encoded. `/sitemaps.xml` is the name crawlers guess for the same file, and it never named another document. Both map to `/sitemap.xml`.
- KTD6. **The `.md` scorecard form redirects only on a website miss.** `/score/x.md` classifies as the website `x.md` (Moldova's TLD), so the redirect lives in `serveWeb`'s no-record branch in `src/worker/audit/result.ts`, after the cache read. A stored website scorecard at that path keeps its page. The stem must be a curated slug or binary alias with a scorecard (`hasScorecard`, `curatedEntryForBinary`). The target is the curated name's `/md` twin. The branch applies only to the bare path, never to `/score/x.md/md` or `/json`.
- KTD7. **Composite pages state no `datePublished`.** PR #591 set `datePublished` only on pages rendered from one authored source, and states none on the homepage, leaderboard, coverage, scorecard and fix pages because no one source dates them; `tests/regression.test.ts` pins that for `index`, `scorecards`, `coverage` and `fix/ard`. A proxy source per page would be a guess (`registry.yaml` predates the `/scorecards` page), so the rule stands and the validator's warning on those pages is by design (OQ3).
- KTD8. **Accessibility fixes add markup and change no visible styling.** axe 4.14, the version Lighthouse runs, tokenizes the name, drops parenthesized text and needs the visible label as a contiguous token run. "Install via Homebrew" has no "brew" token, so the brew entry's spoken name becomes "brew (Homebrew)", built by an exported `pmSwitchLabel` the test reads. The audit tables gain a `<thead class="visually-hidden">` with Status, Check and Evidence column headers. The badge preview `<img>` gains `width` and `height` attributes read from the badge SVG the build already renders: `buildScorecardBody` takes `badgePreview: { width, height }` in place of the `showBadgePreview` flag, so a preview cannot be asked for without its size. The stylesheet's `height: 20px; width: auto` still sizes it, so the attributes only declare its size.
- KTD9. **The served sitemap adds listed, indexable board rows (OQ1).** `serveSitemap` in `src/worker/sitemap.ts` already reads the board (`resolveBoardEntries(env, 'all')`). For each row not already in the build's list with `clearsWebIndexableFloor(row.score.relative ?? row.score_pct)`, the order DESIGN §3.4 gives, it appends a `<url>` with the row's `scored_at` day as `<lastmod>`. One sitemap, no index or split. The module header's "The `<loc>` list stays the build's" and the `DESIGN.md` §4.14 line change with it, and the boundary is tested at 69 and 70 in `tests/sitemap-served-dates.test.ts`.

### Assumptions

- The brief asked for a light plan; it stays Lightweight although it touches public HTTP surfaces, because each unit's verification runs on the built or served output.
- `/plan-devex-review` is not run: the change adds no command, flag, setup step or output contract that someone runs.

### Sources

- Operator evidence: the prime's `.context/openseo/review-2026-12-12/review.md`, `audit-indexability.json`, `structured-data.json`, `crawler-logs-24h.json`, `crawler-logs-168h.json`, and `lighthouse-rerun-2026-12-12/report.md` with `psi-lab.json`.
- Cloudflare ETag behavior: <https://developers.cloudflare.com/cache/reference/etag-headers/>; Web Analytics automatic setup and its injection: <https://developers.cloudflare.com/web-analytics/faq/>; the undocumented ETag removal: <https://github.com/cloudflare/cloudflare-docs/issues/11964>.
- axe 4.14.1 `isLabelContainedInName` and `curateTokens` (token run, parentheticals removed); Lighthouse `unsized-images` `isSizedImage` (both HTML attributes count as sized).

---

## Implementation Units

### U1. llms.txt endpoint line and the changelog link (done: `affe0d0` for the changelog, `75ab2cb` for KTD4's link shape)

- **Goal:** the site's own `/llms.txt` and `/changelog` link nothing that fails or redirects.
- **Requirements:** R1, R2.
- **Dependencies:** none.
- **Files:** `src/build/llms.mjs`, `src/build/09-llms-emit.mjs`, `content/changelog.md`, `tests/build-discovery-emit.test.ts`, `tests/agent-readiness-discovery.test.ts`, `tests/build.test.ts`, `tests/content-changelog.test.ts`.
- **Approach:**
  1. `buildLlmsIndex` renders an entry with `postEndpoint` as a link to its `path` with the endpoint in a code span in its notes (KTD4).
  2. `emitLlmsSurface` points the MCP entry at `/mcp-docs.md` with `postEndpoint: '/mcp'` and drops the `MCP endpoint docs` entry (KTD4).
  3. The changelog's 2026-10-05 entry names the old path in a code span.
- **Patterns to follow:** `MACHINE_ENTRY_POINTS` rendering in `src/build/shell.mjs`; the `## Endpoints` list in `src/build/11a-discovery-emit.mjs`.
- **Test scenarios:**
  - The built `/llms.txt` Programmatic access section has five `- [` link lines, exactly one of them to `/mcp-docs.md`: `- [MCP server (streamable HTTP)](https://anc.dev/mcp-docs.md): \`POST https://anc.dev/mcp\``.
  - No markdown link destination in the built `/llms.txt` is `https://anc.dev/mcp`.
  - `buildLlmsIndex` renders an entry without `postEndpoint` as a plain link, unchanged.
  - The built `/changelog` HTML and twin contain no link to `/.well-known/ai-catalog.json`.
- **Verification:** every markdown destination in the served `/llms.txt`, extracted with the audit's own `markdownHrefs`, answers 2xx or 3xx from the local Worker.

### U2. Body-hash validators and 304s

- **Goal:** every Worker-built markdown twin (`/index.md`, `/scorecards.md`, every `/score/<target>/md`) and every result page's JSON carry an `ETag` and answer a matching conditional request with 304; HTML pages keep the headers they have.
- **Requirements:** R3.
- **Dependencies:** none.
- **Files:** `src/worker/validators.ts` (new), `src/worker/index.ts`, `src/worker/telemetry/view-tally.ts`, `src/worker/headers.ts` (contract comment), `DESIGN.md` (§3.4 "Response headers (A8)"), `tests/worker-validators.test.ts` (new), `tests/web-audit-homepage-inject.test.ts`, `tests/scorecards-board-inject.test.ts`.
- **Approach:** a tagging step in `serveSite` after `handleSiteRequest`, before the HEAD strip, and an answering step in the gateway `fetch` that strips `If-None-Match` from the loopback request, builds the 304, and drains the unsent body under `waitUntil` (KTD1). `handleSiteRequest` fetches a HEAD's asset with GET. The existing `headers.delete('etag')` calls on injected pages stay: they keep the asset's tag off a rewritten body, and the step then tags the body actually sent.
- **Patterns to follow:** `serveSite`'s HEAD handling; the request-scoped helpers in `src/worker/headers.ts`.
- **Test scenarios:**
  - A Worker-built 200 markdown page with no tag gains a quoted strong tag, and the same body gives the same tag on a second request.
  - A result page's 200 JSON gains a tag; an HTML page and JSON off the result paths gain none.
  - A different body gives a different tag.
  - `If-None-Match` equal to the tag, to `W/"<tag>"`, to a list containing it, or to `*`, each gets a 304 with no body that keeps the 200's `ETag`, `Cache-Control` and `Vary`.
  - A non-matching `If-None-Match` gets the 200.
  - HEAD gets the same tag as GET, and the 304 for a matching HEAD, on `/index.md` and `/scorecards.md` through an asset mock that answers HEAD with no body.
  - A 304 reads the unsent body to its end and never cancels it.
  - A static asset response keeps the binding's tag unchanged.
  - A 404, a `no-store` response such as `/scoring`, and an SVG response gain no tag.
  - Through the Worker's `fetch`: the homepage and leaderboard HTML injections still carry no `ETag`, as their inject tests already assert.
  - A scorecard page answered 304 still counts one view.
  - The asset binding never sees the client's `If-None-Match`.
  - A static asset's own tag, matched by the client, gets a 304 from the gateway.
- **Verification:** on the local Worker, `/index.md`, `/scorecards.md`, `/score/ripgrep/md` and `/score/ripgrep/json` each answer a second request carrying the first response's `ETag` with 304, a HEAD carrying it gets 304 too, and `/`, `/scorecards`, `/audit` and `/score/ripgrep` carry no `ETag`.

### U3. Strict-Transport-Security

- **Goal:** every https response tells browsers to stay on HTTPS for a year.
- **Requirements:** R4.
- **Dependencies:** none.
- **Files:** `src/worker/index.ts`, `src/worker/headers.ts` (contract comment), `DESIGN.md` (§3.4 "Response headers (A8)"), `tests/worker.test.ts`.
- **Approach:** the default export's `fetch` sets the header on the response it returns when the request URL is https (KTD3), copying headers first because a loopback response's headers can be immutable.
- **Test scenarios:**
  - An https page, a canonical-host redirect, a `GET /mcp` 405 and a static asset each carry `max-age=31536000` and nothing else in the header.
  - An http request URL, and an https request to `localhost`, `127.0.0.1` or `[::1]`, get no HSTS header.
- **Verification:** `wrangler dev --local-protocol https` serves the header on `/`, a 404 and `/mcp` when requested with `Host: anc.dev`, and none without the override (KTD3).

### U4. Crawler redirects

- **Goal:** the guessed sitemap paths and the `.md` form of a curated CLI scorecard land on the document they name.
- **Requirements:** R5, R6.
- **Dependencies:** none.
- **Files:** `src/worker/sitemap.ts`, `src/worker/index.ts`, `src/worker/audit/result.ts`, `tests/worker.test.ts`, `tests/audit-result-route.test.ts`.
- **Approach:**
  1. `SITEMAP_GUESS_PATHS` in the retired-path 301 branch (KTD5).
  2. In `serveWeb`'s no-record branch, a bare-path request whose host ends in `.md` and whose stem resolves to a curated entry with a scorecard redirects 301 to that entry's `/md` twin (KTD6).
- **Patterns to follow:** `serveCli`'s alias redirect; `redirect()` and `REDIRECT_HEADERS` in `result.ts`.
- **Test scenarios:**
  - `/sitemap.xml.gz` and `/sitemaps.xml` answer 301 to `/sitemap.xml`.
  - The guess set and `RETIRED_REDIRECTS` share no path, so two exact-path tables never answer one path.
  - `/score/ripgrep.md` answers 301 to `/score/ripgrep/md`.
  - `/score/rg.md`, a binary alias, answers 301 to `/score/ripgrep/md`.
  - `/score/ripgrep.md` answers the website page when a stored website scorecard for `ripgrep.md` exists.
  - `/score/not-curated.md` keeps the not-audited 404.
  - `/score/ripgrep.md/md` and `/score/ripgrep.md/json` keep their website-lane answers.
- **Verification:** the local Worker answers each path above as listed.

### U5. Listed board rows in the sitemap

- **Goal:** a website result the board links and search may index is in the sitemap.
- **Requirements:** R7.
- **Dependencies:** none (OQ1 answered (a)).
- **Files:** `src/worker/sitemap.ts`, `src/shared/sitemap-entry.ts`, `DESIGN.md` (§4.14 sitemap line), `tests/sitemap-served-dates.test.ts`.
- **Approach:** per KTD9, reusing the floor function `webPageNoindex` uses, exported if it is not already.
- **Test scenarios:**
  - A listed, non-curated row at or above the floor appears once, with its `scored_at` day.
  - A row below the floor does not appear.
  - A curated row is not duplicated.
  - An empty board leaves the build's list unchanged.
- **Verification:** the local served sitemap lists a seeded listed row from a local R2 fixture.

### U6. Structured data

- **Goal:** the MCP server node states its price; composite pages keep stating no `datePublished` (KTD7).
- **Requirements:** R8, R9.
- **Dependencies:** none.
- **Files:** `src/build/shell.mjs`, `tests/structured-data.test.ts`.
- **Approach:**
  1. The MCP `SoftwareApplication` node gets the `offers` shape the `anc` node already uses, from one shared `FREE_OFFER`.
  2. `datePublished` is unchanged (KTD7).
- **Test scenarios:**
  - Every built page's JSON-LD MCP node carries an `Offer` with price 0 and currency USD.
  - The existing regression test that composite pages state no `datePublished` stays as it is.
- **Verification:** the built `index.html` and `scorecards.html` JSON-LD parses, its MCP node holds an `Offer` at price 0 USD, and neither page states `datePublished`.

### U7. Accessibility

- **Goal:** the three flagged Lighthouse audits pass on the pages that flagged them, with no visible change.
- **Requirements:** R10, R11.
- **Dependencies:** none.
- **Files:** `src/client/install-cmd.ts`, `src/shared/scorecard-format.mjs`, `src/build/scorecards-render.mjs`, `src/build/badge.mjs`, `src/shared/audit-envelope.ts` and `src/worker/audit/result.ts` (each drops its `showBadgePreview: false` argument), `tests/install-cmd.test.ts`, `tests/regression.test.ts`.
- **Approach:**
  1. The brew entry's spoken name carries "brew" as its own word (KTD8).
  2. The audit tables gain the visually hidden header row.
  3. The build reads the badge SVG's root `width` and `height` and passes them to the preview `<img>`. The Worker's live page shows no preview and is unchanged.
- **Test scenarios:**
  - For each package manager, the switch's `aria-label` contains its visible label as a whole word.
  - Every audit table on a built CLI scorecard has a `<thead>` with three `th scope="col"` cells.
  - The built `/score/ripgrep` preview `<img>` carries `width` and `height` equal to `/badge/ripgrep.svg`'s root attributes.
- **Verification:** axe 4.14 runs on the local `/score/ripgrep`, `/install`, `/audit` and `/p1` and reports no `label-content-name-mismatch` on the install switch and no `td-has-header`; the preview `<img>` carries both size attributes (`unsized-images`). Chromium's accessibility tree exposes Status, Check and Evidence as `columnheader`s of each audit table; if it does not, the `<thead>` stays in layout with header cells that have no padding or border, and each `th`'s text goes in a visually hidden span. A full-page Playwright screenshot of `/score/ripgrep` in light and dark themes, with the two markup edits stripped by route interception for the before shot, matches pixel for pixel. Every context seeds `localStorage` (`theme` to the theme under test, `anc-install-pm` to `brew`) before navigation, because the header install switch picks its package manager at random on a first visit.

---

## Verification Contract

| Gate | Command or check | Proves |
| --- | --- | --- |
| Build first | `bun run build` | `dist/` matches this branch before the suite reads it |
| Unit and build tests | `bun test` | every scenario above |
| Lint and types | `bun run lint`, `bun run typecheck` | style, dead code, types |
| Served headers | `bun run build && wrangler dev -c wrangler.jsonc -c src/og-render/wrangler.jsonc --env staging --local --port <port>`; `curl -D -` with explicit `Accept` on each page in U2 | `ETag`, 304 on a repeat with `If-None-Match` |
| HSTS | the same command with `--local-protocol https`; `curl -k -D -` with `Host: anc.dev` and with no override | header on https for a public host, none on loopback |
| Self-audit link check | the audit's `markdownHrefs` over the served `/llms.txt`, each link fetched from the local Worker | R1 |
| Accessibility | axe 4.14 (Lighthouse's version) injected by Playwright into the local pages in U7, and Chromium's accessibility tree read for the audit table's column headers | R10, R11, and that the hidden header row still exposes `columnheader` roles |
| Visual | full-page Playwright screenshots, light and dark, before and after, with the theme and install manager seeded | R11's "looks the same" |

Stop the local server before the full `bun test`: `tests/no-funnel-path-literals.test.ts` scans the dev bundle. Once a `dev` merge deploys staging, a read-only probe checks the cache path: a `cf-cache-status: HIT` response on `/score/ripgrep/md` repeated with its `ETag` gets a 304, and an unconditional request right after it gets a 200 with a body. A cold object (a `/score/<target>/md` not fetched since the deploy) asked first with a conditional request and then without one shows `HIT` on the second, so a 304 on a fill still stores the object. Production can be measured only after a release. The post-release recheck is the search-presence site audit (rows X5, X7, L2), `/score/anc.dev` after its next rescore, and a markdown and HTML `If-None-Match` probe. It is not part of this PR.

## Definition of Done

- R1 to R11 hold on the built and served output.
- Each new test was seen failing against the unfixed source before the fix went in, with the failure quoted in the PR body.
- `bun run build`, `bun test`, `bun run lint` and `bun run typecheck` pass.
- No abandoned-attempt code or scratch file is in the diff.
- `/compound-engineering:ce-code-review` round 1 ran, its verdict is in a PR comment, and its in-brief findings are fixed.

## Open Questions

- OQ1. **Item 6: list on-demand board rows in the sitemap.** Resolved 2026-12-12 through the prime: (a), every publicly listed row that clears the indexable floor, in the one sitemap (KTD9, U5).
- OQ3. **Item 7: `datePublished` on composite pages.** Resolved 2026-12-12 through the prime: (a), keep PR #591's rule (KTD7).
- OQ2. **Production HTML validators.** Resolved 2026-12-12 through the prime: automatic Web Analytics setup stays on, HTML is left as it is, and validators go only on markdown twins and result-page JSON (R3, Scope Boundaries). No beacon follow-up is planned.

## Review log

- 2026-12-12: plan written on `fix/quick-seo-fixes` (site `dev` frozen until #503 and #504 merge); OQ1, OQ2 and a `DESIGN.md` scope grant sent to agentnative-site-prime.
- 2026-12-12: the prime took OQ1 and OQ2 to Brett. `DESIGN.md` §3.4 lands in this PR through an exact-path grant after the first refused push; §4.14 only if OQ1 is (a). The `/check` redirect stays out.
- 2026-12-12: `/plan-eng-review` started (Opus, `claude -p` from a clone of the pushed head). `/plan-devex-review` is not run: the plan adds no command, flag, output mode, or setup step.
- 2026-12-12: `/plan-eng-review` ended: approve with changes (P0 0, P1 1). The P1 (a 304 must count as a scorecard view) was already built. Accepted: 304s answered at the gateway with `If-None-Match` stripped from the loopback request (F2, F10); the sitemap-guess set with a disjointness test (F3); a Chromium `columnheader` check (F4); no HSTS on loopback hosts (F7); wording fixes (F5, F6, F8, F9, F11). OQ3 (`datePublished` against PR #591's rule) sent to the prime; U1 reworked to keep every llms.txt item a link.
- 2026-12-12: `/compound-engineering:ce-doc-review` started (Opus, `claude -p`, non-interactive, from a clone of the pushed head).
- 2026-12-12: the prime relayed OQ3 as (a): composite pages keep no `datePublished`, the Offer and the `/mcp-docs.md` link ship. OQ1 and OQ2 stay with Brett; no beacon follow-up is planned.
- 2026-12-12: the prime relayed OQ1 as (a), one sitemap, and OQ2 as validators on markdown twins and result-page JSON only, HTML unchanged. U5 unblocked; `DESIGN.md` §3.4 and §4.14 edits go in, followed by the push the prime grants.
- 2026-12-12: `/compound-engineering:ce-doc-review` ended: ready with changes (P0 0, P1 0; P2 5, P3 6, FYI 3). Applied: a HEAD fetches its asset with GET, since the injected twins tagged an empty body (red against the unfixed source); the 304 drains the unsent body (red against `cancel()`) and the staging probe gains a cold-object check; KTD4's duplicate `/mcp-docs.md` item dropped (remedy 1, which keeps R1); the Objective, U6 and the R6 wording follow the OQ answers; full-page screenshots with seeded storage; the HSTS check's `Host` override; U5, U6 and U7 file lists match the code. The residual concern on other HTML-rewriting zone features is recorded under Scope Boundaries; it does not touch the markdown and JSON tags.
- 2026-12-12: draft PR #662 opened at `7adc592`; `/compound-engineering:ce-code-review` round 1 started (Opus, `claude -p`, effort high, from a clone of the pushed head).
- 2026-12-12: `/compound-engineering:ce-code-review` round 1 ended: ready with fixes (P0 0, P1 0; P2 2, P3 2), all in tests and one comment placement. Fixing all four: the nightly e2e's llms.txt MCP regex, negotiated-markdown HEAD cases, the changelog guard built from the Worker's redirect predicates, and the `renderAuditRows` doc block. No second round: it is only for P0 and P1 fixes.
