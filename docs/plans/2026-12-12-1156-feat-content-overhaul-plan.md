---
title: anc.dev Content Overhaul - Plan
type: feat
status: proposed
date: 2026-12-12
topic: content-overhaul
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# anc.dev Content Overhaul - Plan

## Goal Capsule

- **Objective:** A web or API developer who asks a search or answer engine how to make a site work for agents finds anc.dev cited, leaves with the fix for their own site, and sees a re-audit confirm it worked. A CLI maintainer still finds the CLI standard on a track of its own.
- **Means:** an answer-first rewrite of every page at its current URL, topic guides over the web-audit checks, and two data pages built from what only anc.dev measures (Key Decisions: the shape, the data add-on).
- **Product authority:** Brett. The principle requirements (MUST/SHOULD/MAY) belong to the spec `AGENTS.md` names and are not changed here.
- **Execution profile:** two releases. PR1 (agent-traffic counting, #677) ships first in a release of its own. PR2 to PR4 under Implementation Units are built as a stack that lands on `dev` together, then ships to `main` through a `release/*` branch per `RELEASES.md`. Site agent slots execute the units with `ce-work` and report to agentnative-site-prime, which coordinates the stack and links it with `gh stack link --base dev`, since `ci.yml` runs only on PRs based on `dev` or `main` and an unlinked upper PR shows no checks; Brett approves each merge and the release.
- **Stop conditions:** stop and report when a rewrite would need a `registry.yaml` edit (it reflows the whole board), would change a principle's requirement line, or cannot fit the copy-paste prompt budget without dropping fix content.
- **Open blockers:** none for the stack: the spec fold's U3 (`docs/plans/2026-12-12-1020-refactor-spec-fold-plan.md`) landed on `dev` in #693, and PR1 shipped in #677. The re-audit success measure needs the scorecard-retention plan, which is not written yet.

---

## Product Contract

### Summary

anc.dev is rewritten web-first and ships as one release. `VOICE.md` is rewritten first, and every page is rewritten to answer a question at its current URL. Nine topic guides cover the 68 web-audit checks, and a CLI guide walks the eight principles. Two data pages publish, as percentages and shares, which agents fetch anc.dev's agent-facing files and how often audited sites pass each check.

### Problem Frame

In Brett's words, the content is "mostly a web friendly version of the spec", and no page was ever written with its reader in mind. The homepage lede names both surfaces, but the page still leads with "The agent-native standard" and a call to install the CLI linter. `/about` describes only the CLI standard and never mentions the website audit.

Developers ask engines about the web side, and anc.dev is missing from those answers. The 2026-12-12 search review measured this:

- **Answer engines:** Claude cited anc.dev on 2 of OpenSEO's 25 drafted questions and 1 of 6 core questions; Brave listed it for 4 of the 25. Both cite it on every brand question.
- **Google demand (US):** `llms.txt` draws 3,600 searches a month and `mcp registry` 1,300. CLI terms such as `agent friendly cli` have too little volume to report.
- **Bing demand (last 4 weeks):** `mcp server` 2,982, `model context protocol` 568, `webmcp` 189, `llms.txt` 62. Many related MCP queries ask what MCP is: "what is mcp" 4,143 and "what is an mcp server" 3,842 over three months.

The pages that could answer these questions already exist but read as notes on audit checks. A `/fix/` page is titled "Fix: <check title> · agentnative", its description reads `Fix the "<check title>" web-audit check.`, and it runs 210 to 280 words. One topic is often split across several pages: `llms.txt` alone spans 7 checks. ChatGPT's answers to "What should be in an llms.txt file?" cited single full-answer pages instead (Chrome's Lighthouse doc, llmtxt.info). "How do I make my CLI work well with AI coding agents?" goes to how-to articles, because anc.dev answers it only as requirements.

Google indexes about 10 requested pages a day and little else. 165 of 241 sitemap pages have never been crawled, and 41 indexed pages still show titles from before the 2026-12-08 release.

### Key Decisions

- **Web and API developers are the primary reader.** (session-settled: user-directed, chosen over CLI maintainers, both tracks equally, and agents first: search demand and the citation gap are on the web side.) Governs R5, R6.
- **The CLI standard becomes a second track with its own entry point.** (session-settled: user-approved, chosen over keeping the CLI-first homepage: CLI terms barely register as searches, and CLI readers arrive through agents and directories.) Governs R5, R13.
- **The shape is A and B together: every page rewritten answer-first in place, plus topic guides over the checks.** (session-settled: user-directed, chosen over A alone, B alone, and C: per-check pages alone leave each topic split across checks, and guides alone leave the fix pages reading as check notes.) Governs R8–R12.
- **The full rewrite ships as the first release.** (session-settled: user-directed, chosen over a narrower first pass: the copy was never designed, so a partial pass leaves two voices on one site.)
- **`VOICE.md` is rewritten as a whole for a web-first site.** (session-settled: user-directed, chosen over a new answer register beside the RFC voice, and the RFC voice everywhere: the registers were written for a spec site.) Governs R1–R3.
- **The data add-on is in this release, published as percentages and shares, not raw counts.** (session-settled: user-directed, chosen over deferring it with C: these are figures no other source has.) Governs R18–R21.
- **Success is answer-engine citations on problem questions, and re-audits that show improvement through any channel.** (session-settled: user-directed, chosen over traffic or ranking targets: citations and fixed sites are what the site exists for.)
- **Positioning is detail, context and the fix, in human and machine prose, on every channel.** (session-settled: user-directed, chosen over a human-only site with an agent appendix.) Governs R15–R17.
- **Topic choice and measurement use the full review set: Bing Webmaster, Context.dev, Search Console, search-presence, and DataForSEO only with a go.** (session-settled: user-approved, chosen over DataForSEO alone: Bing's volumes reordered the topics, and Bing and Context cost little or nothing.) Governs R12, R26.
- **Existing URLs that make sense stay; anything else gets a 301; nothing returns 404.** Every 404 spends crawl requests that Google rations, and the 74 indexed pages would lose their standing. Governs R23.
- **Principle pages change voice and framing, not requirements.** `AGENTS.md` names the source of principle meaning: `src/data/spec/principles/`, the spec frozen at 0.8.0 (the spec fold's U3, #693). Governs R14.
- **Fix text keeps one source.** The `/fix/` pages, the MCP tools, the result page and WebMCP already read one remediation catalog, and the rewrite keeps it that way. Governs R15.
- **The pass-rate page measures the curated web leaderboard only, as percentages with no per-figure site count.** (session-settled: user-directed, Brett picked option 2 on 2026-12-12, chosen over all audited sites and a per-figure count; he added: "I want to expand to the top 1000+ sites, could be 5k, who knows. top sites.") The under-10 rule on R21 is the planner's default, open to his override. The tally must not depend on the set's size. Governs R21.
- **The agent-traffic page launches with whatever complete days exist, the date range on the page, and becomes a rolling 30 days once 30 exist.** (session-settled: user-directed, Brett picked option 1 on 2026-12-12, chosen over leaving the page out until 30 days exist and a "collecting since" note with no figures.) The floor per resource kind is 15 requests (session-settled: user-directed, Brett's answer on 2026-12-13, relayed by agentnative-site-prime, chosen over the planner's default of 30). In his words: "start with 15". Governs R18–R20.
- **The CLI guide is the principles' home.** (session-settled: user-directed, Brett picked option 1 on 2026-12-13, chosen over keeping the full list on the homepage.) In his words: "1; my inclination is more prose on the guide page with links to the spec if we're going to do that at all. I don't want humans reading the spec more than they should. it's boring. it is probably good to have as backing for agents." The nav link becomes "CLI standard" and points at the guide, P1's "prev" link points there, and the homepage keeps a short CLI section at `#principles` that links to the guide. Reading (the planner's, not his words): the guide is prose for people, and the principle pages and spec are linked as the backing agents read, so the guide does not restate MUST/SHOULD text. Governs R5, R13.
- **Every page's header leads with auditing a site: its primary action is "Audit your site", linking `/audit?lane=web`, in place of "Install".** (session-settled: user-directed, Brett's answer on 2026-12-13, relayed by agentnative-site-prime: "Yes, Audit your site (Recommended)".) Where the install pill sits is settled in the `/impeccable` pass; install stays reachable from the Install nav entry and the CLI guide. Governs R5.
- **PR1 ships first in a release of its own; the rest of the overhaul ships as one release, built as a stack of PRs.** (session-settled: user-directed, Brett picked option 2 on 2026-12-13 among agentnative-site-prime's three: three releases, one release, or the brainstorm shown first. On 2026-12-14 he chose to ship #677 ahead of the stack, over landing it with the stack, so counting runs before the traffic page launches.) In his words: "2; always stacked prs." Reading (agentnative-site-prime's, not his words): the stack is built with `gh stack`, each PR is one reviewable slice, and PR2 to PR4 land together. The order is the planner's, which the prime endorsed: traffic counting with `/privacy`; the voice, the 68 `/fix/` pages and the one fix-text source; the guides, the CLI guide and the web-first site; the two data pages. The indexing queue and the baseline re-run follow the release. Governs R19, R25, R26 and the unit order.

### Actors

- A1. Web or API developer: arrives from a search or answer engine, reads, audits their site, applies the fix.
- A2. Coding agent working for a developer: reads markdown twins and `llms.txt`, calls `audit_website` and `get_web_remediation` over MCP, or the WebMCP tools on a result page.
- A3. Search engines, answer engines and their crawlers: index the pages and cite them in answers.
- A4. CLI maintainer: the second track's reader.
- A5. Maintainer (Brett): writes and approves copy, and runs the review set before and after launch.

### Requirements

**Voice and guards**

- R1. `VOICE.md` is rewritten for a web-first site. Every register is reconsidered, and answer pages (guides and `/fix/` pages) get a register of their own.
- R2. The documents that agents and design skills read for positioning and voice (`AGENTS.md` § Voice, `BRAND.md`, `PRODUCT.md`) state the same web-first positioning as the rewritten `VOICE.md`.
- R3. Each voice rule a machine can check is encoded as an unslop or Vale rule that runs on site content in the existing prose gate.
- R4. Every rewritten page passes the new rules and the existing title (15–70 characters) and description (25–160 characters) length guards.

**Positioning and structure**

- R5. The homepage and main navigation lead with making a website or API agent-ready, and the CLI standard has its own entry point linked from both.
- R6. `/about` and `/methodology` cover both surfaces: what the standard measures on a website and on a CLI, and how each is scored.
- R7. Pages that answer "is there a standard for this" use the wording that won or lost in the 2026-12-12 answer-engine runs. Claude cited anc.dev 3 of 3 times on "agent-friendly CLI tools" and 0 of 3 on "designing CLIs that AI agents operate".

**Answer pages**

- R8. Every page is rewritten answer-first at its current URL. Its title, description, H1 and first paragraph state the question the page answers, and the answer.
- R9. Each `/fix/<check-id>` page answers its check's question in order: what the thing is, why it matters, the fix, an example, and how to verify. The check id stays visible.
- R10. Each topic guide fully answers one question developers ask about one thing they build. It walks its checks in order and links each check's `/fix/` page, the audit, and relevant scorecards.
- R11. Every web-audit check is linked from at least one guide, and each `/fix/` page links back to its guide.
- R12. Guide topics and their headline questions are chosen from demand evidence, and the plan records that evidence. The evidence is Bing keyword volumes, Search Console queries, the DataForSEO figures already bought, and the answer-engine question sets.
- R13. A CLI guide walks P1–P8 as the steps a maintainer takes, and links each principle page and the CLI audit.
- R14. Principle pages take the new voice and framing, and their MUST/SHOULD/MAY requirements stay as written by hand from the spec `AGENTS.md` names.

**Channels**

- R15. One source supplies the rewritten fix text to:
  - the `/fix/` page and its markdown twin;
  - `get_web_remediation`;
  - the remediation on each `audit_website` row;
  - the result page;
  - WebMCP's fix-prompt tools.
- R16. Each guide and data page has a markdown twin and is listed in `/llms.txt` and `/llms-full.txt`, and `/llms.txt` is reorganized web-first.
- R17. The result page keeps showing the audited site's own evidence beside each check's fix.

```mermaid
flowchart TB
  S["Remediation catalog: one source of fix text"] --> F["/fix/ page and its markdown twin"]
  S --> M["get_web_remediation over MCP"]
  S --> A["audit_website row remediation"]
  S --> R["Result page Fix block"]
  R --> W["WebMCP get_fix_prompt and get_fix_prompts"]
  G["Topic guides"] --> F
```

**Data pages**

- R18. An agent-traffic page publishes the share of requests by agent and client class for anc.dev's agent-facing resources over a stated window. The resources are `/llms.txt`, `/llms-full.txt`, the markdown twins, the MCP server cards and `/mcp`.
- R19. Request logging covers every resource R18 reports on, including plain-text responses such as `/llms.txt`. A daily rollup keeps the shares after the logs expire, and holds no IP address or per-request identifier.
- R20. A pass-rate page publishes the share of audited sites that pass each check, and each guide and `/fix/` page shows its checks' rates.
- R21. Every published figure is a percentage or share, stated with the set it was measured over and its date. The measured set for pass rates is the curated web leaderboard, and a rate measured over fewer than 10 sites reads "too few sites to report".

**URLs and launch**

- R22. Pages whose structure changes go through `/impeccable`: the homepage, the navigation, the guides and the data pages. Every CSS or layout change is browser-checked in both themes before it counts as done.
- R23. Every URL that answered 200 before launch answers 200 or a 301 to its successor after launch, and none answers 404.
- R24. The new guide and data-page URLs are in the sitemap and `/llms.txt` at launch.
- R25. Launch ends with an indexing queue:
  - Google's "Request indexing" in priority order: the guides, then the rewritten `/fix/` pages, then the 41 pages with stale titles;
  - every new or changed URL sent to Bing and IndexNow.
- R26. After launch, the full review set re-runs the 2026-12-12 measurements with the same question sets and records them as the new baseline.

### Key Flows

- F1. A developer arrives from an answer engine
  - **Trigger:** A1 asks an engine "What should be in an llms.txt file?" and the engine cites the `llms.txt` guide.
  - **Steps:** A1 reads the answer in the guide's first paragraph, then audits their site, opens the failing check's `/fix/` page, applies the fix and re-audits.
  - **Outcome:** the re-audit shows the check passing.
  - **Covered by:** R8, R10, R11, R17
- F2. A coding agent fixes a site
  - **Trigger:** A2 calls `audit_website` for a developer's site.
  - **Steps:** A2 reads each failing row's remediation, applies the fix, and calls `audit_website` again.
  - **Outcome:** the same fix text reached A2 as a human sees on `/fix/`.
  - **Covered by:** R15
- F3. Launch
  - **Trigger:** the rewrite merges and ships to production.
  - **Steps:** redirects go live, the sitemap and `/llms.txt` list the new URLs, the indexing queue runs, and the review set re-runs.
  - **Covered by:** R23, R24, R25, R26

### Acceptance Examples

- AE1. **Covers R23.** **Given** `/fix/llms-txt` answered 200 before launch, **then** it answers 200 after launch with the rewritten page. **Given** a page whose content merges into a guide, **then** its URL answers 301 to that guide, never 404.
- AE2. **Covers R8, R9, R4.** The `/fix/llms-txt` title states the question and fits 15–70 characters with the brand. Its description answers in 25–160 characters. The page still shows the id `llms-txt`.
- AE3. **Covers R15.** `get_web_remediation` for `llms-txt` returns the same rewritten fix text as `/fix/llms-txt`.
- AE4. **Covers R18, R21.** The agent-traffic page reads like "N% of `/llms.txt` requests in the 30 days to <date> came from <client class>". It names anc.dev as the site measured and shows no raw request counts.
- AE5. **Covers R20, R21.** The `llms.txt` guide shows each of its 7 checks' pass rates as percentages of the curated web leaderboard, with the date measured.

### Success Criteria

- On the 2026-12-12 question sets (4 brand, 6 core, OpenSEO's 25), anc.dev is cited on more problem-framed questions than the baseline once Google has indexed the guides. The baseline is Claude on 2 of 25 and 1 of 6 core, and Brave on 4 of 25.
- Re-audits show improvement: among sites audited more than once, the share whose score rose, through any channel. This needs the kept, timestamped scorecards.
- Google indexes every guide and rewritten `/fix/` page, and the 41 stale titles are replaced in its results.
- The site reads as one voice in an `/impeccable` critique, and the new Vale rules pass on every page, except principle requirement lines kept verbatim under R14.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers the content overhaul. The surrounding areas below are the current understanding, not a committed roadmap.

- **Search fixes from the 2026-12-12 review:** on `dev` through #662, including the `/llms.txt` link to `/mcp`'s description doc.
- **Spec fold (`docs/plans/2026-12-12-1020-refactor-spec-fold-plan.md`):** its U3 (#693, on `dev`) made `BRAND.md` and `styles/brand/` site-owned and removed `scripts/sync-prose-tooling.sh`, so PR2 edits them in this repo.
- **Web-first surfaces (#711, #712, #714, #715, #716, on `dev`):** websites lead the surfaces that are not pages (the MCP identity and instructions, `llms.txt`, JSON-LD, WebMCP, `package.json`, the README); the website lane is the default on the homepage, `/scorecards` and `/audit`, with and without JavaScript; the social card is redrawn for the website audit; `/scorecards` gives each lane its own heading and lede; and the footer's Ask an AI links fit the page they sit on. U8, U10, U11 and U12 build on them (KTD15).
- **Search-presence monitor (`docs/plans/2026-12-08-0117-feat-search-presence-monitor-plan.md`):** its Request-indexing queue and its release-time IndexNow step are where R25's order goes once they are live.
  - **Scorecard retention** (keep every audit's scorecard, with an epoch timestamp in the filename): this plan's re-audit success measure depends on it. It enables C. Still to plan.
    - **C, the audit result as the tailored answer with re-audit history:** depends on scorecard retention. Deferred, not dropped.
- **Leaderboard expansion to the top 1,000 or more sites:** separate work. The pass-rate snapshot reads whatever the curated set holds.
- **`anc web` re-pin:** the CLI vendors the fix catalog through the web-audit contract and shows the old fix text until it moves its pin; the request goes to agentnative-cli-prime after the release.
- **MCP directory listings (the Official MCP Registry first):** can proceed independently, and shares the `mcp registry` search demand.
- **New audit checks, such as one for `AGENTS.md`:** still to decide, as a spec question rather than a content one.

### Scope Boundaries

**Deferred for later**

- C: the audit result page as the visitor's tailored answer, with re-audit history and "fixed since your last audit".
- The scorecard-retention storage change, as a plan of its own.
- Directory listings for the MCP server, which run under their own plan.
- New audit checks.

**Outside this plan**

- Any change to the principles' MUST/SHOULD/MAY requirements.
- The recorded content of `CHANGELOG.md` entries.
- The eight search fixes in `docs/plans/2026-12-12-0930-fix-quick-search-agent-surface-fixes-plan.md` (on `dev` through #662).

**Considered and not built**

- An `anc://guide/{slug}` MCP resource and a `guide` pointer on the remediation object: every MCP client this site serves can fetch the guide's `.md` twin, which `skill_url` already reaches. A measured client with no HTTP fetch would change this.
- A `pass_rate` field on `get_web_remediation`: a rate changes weekly, and the remediation contract is text that stays the same for a check id until the catalog changes. An agent that needs the figure programmatically would change this.
- The answer sections (what, why, example) in `get_web_remediation`'s output: the `.md` twin carries them, and adding them grows the tool's output schema and the `tools/list` budget for no client that asked.
- WebMCP orientation tools on guides, `/fix/` pages and data pages: a browser agent reads those pages from the DOM.
- The 68 fix pages inside `/llms-full.txt`: each guide's section lists its checks with links, which keeps the file a readable size.
- A cron-computed traffic rollup or the Logpush lake: counting into a daily table at request time leaves no day to miss, and the lake is not fed.

**Deferred to Follow-Up Work**

- The `anc web` re-pin, in agentnative-cli, after the release.
- `brettdavies/agent-skills`' copy of `BRAND.md`, which follows this repo's on its next sync.

### Dependencies / Assumptions

- The spec fold's U3 (#693) made `BRAND.md` and `styles/brand/` site-owned, so the `BRAND.md` part of R2 and any brand-rule change are edits in this repo.
- `page.request` records each HTML and markdown request, labelled by agent name and client class and unsampled. It skips plain-text and JSON responses, so R19 counts those separately (KTD8).
- The leaderboard aggregate stores only each site's total score, not per-check results, so R20 computes rates from each site's stored scorecard (KTD11).
- The retired-path redirect table already serves 301s, so any redirect R23 needs is a row in it.
- Copy is pinned in tests (the homepage lede, the `Fix: … · agentnative` title shape, the `/llms.txt` fixtures), and those change with the rewrite.
- Cloudflare's Browser Integrity Check refuses some stdlib agent clients before the Worker runs, so the traffic page counts only requests that reached the Worker and says so.

### Sources / Research

- **Machine-local evidence** in the prime checkout's `.context/openseo/`:
  - `review-2026-12-12/review.md`: index state, answer engines, crawler logs.
  - `review-2026-12-12/dataforseo-reads.md`: Google volumes, backlinks, ChatGPT's cited sources.
  - `bing-reads-2026-12-12/README.md`: Bing volumes and related queries.
  - `lighthouse-rerun-2026-12-12/report.md`.
- **Solutions:**
  - `best-practices/a-full-seo-review-runs-openseo-with-bing-webmaster-context-dev-search-presence-and-the-sites-own-logs.md` gives the review set R12 and R26 use.
  - `integration-issues/web-audit-display-only-registry-change-skips-board-reflow.md`: which registry edits reflow the board (KTD4).
  - `conventions/new-content-page-requires-three-registrations-2026-05-21.md`: page registration (U8, U15, U16).
  - `workflow-issues/postflight-gate-rows-need-a-test-that-sends-each-one-to-the-real-worker.md`: redirect rows (KTD12).
  - `best-practices/a-dist-guard-reaches-only-build-time-search-head-limits-worker-and-client-titles-need-their-own-tests.md`: why the data pages are built pages (KTD10).
  - `design-patterns/an-unreadable-record-is-not-a-missing-record-in-a-snapshot-rebuild.md` and `best-practices/closed-form-validation-for-accumulation-loops.md`: the snapshot script and its tests (U14).
  - `workflow-issues/whole-file-prose-gate-scores-staged-file-not-just-diff.md` and `best-practices/calibrate-thresholds-against-real-corpus-2026-05-06.md`: the prose gate (U5, U12).
  - `design-patterns/recast-deixis-for-reusable-content-fragments.md`: fix text that reaches five channels (U7).
  - `integration-issues/cloudflare-browser-integrity-check-refuses-stdlib-agent-clients-1010.md`: the traffic page's caveat.
- **Voice and positioning:** `docs/research/VOICE.md` (registers 1a, 1b, 2, 3), `BRAND.md`, `PRODUCT.md`, `AGENTS.md` § Voice.
- **The fix-page source:**
  - `src/data/web-audit/registry.yaml` (68 checks, 6 categories) and `src/data/web-audit/remediation.yaml`;
  - `src/build/13-web-audit-registry.mjs` (catalog normalizer and projection) and `src/build/15-web-audit-skills.mjs`;
  - `src/shared/search-head.ts` (title suffix and length limits);
  - `tests/search-head-guard.test.ts`;
  - `src/data/web-audit/contract/README.md` (the CLI vendoring contract that commits the catalog projection).
- **The channels:** `src/worker/mcp/tools/web-remediation.ts`, `src/worker/audit-web/remediation.ts` (`assembleRemediation`), `src/worker/audit-web/display.ts`, `src/worker/audit/result.ts`, `src/client/webmcp-result.ts`, `src/client/webmcp-lib.ts` (`WEBMCP_EXECUTE_MAX`).
- **Data:**
  - `src/worker/telemetry/page-request.ts`, `src/worker/telemetry/client-class.ts`, `src/worker/telemetry/view-tally.ts`;
  - `src/shared/user-agents.ts` (the audit's outbound identities);
  - `src/worker/audit-web/cache.ts` (scorecard keys; a re-audit overwrites, so no history is kept) and `src/worker/audit-web/score.ts` (`SCORED_STATUSES`);
  - `docs/runbooks/sitewide-analytics.md`.
- **Redirects:** `src/shared/audit-routes.ts` (`RETIRED_REDIRECTS`), served as 301s by `src/worker/index.ts`, mirrored in `scripts/release/postflight.sh`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Guides live at `/guides/<slug>` under a real `/guides` index; the CLI guide is `/guides/cli`; the data pages are `/agent-traffic` and `/pass-rates`.** A real index page is a valid breadcrumb parent (`NAMESPACE_PARENT` in `src/shared/breadcrumb.ts`), and the namespace adds three top-level names rather than eleven. `RESERVED_NAMES` lists only names the audit route claims, so none of these joins it. Governs R5, R10, R13, R18, R20.
- KTD2. **One guide registry, `src/data/guides.yaml`, owns each guide's slug, question, lane and ordered check ids, and every live check has exactly one guide.** The build fails on an unmapped check, an unknown id, or a check listed in two guides, and each error names the file, the id, the rule and the edit that fixes it. The guide emitter, the `/guides` index, the sitemap, `/llms.txt`, `/llms-full.txt` and each `/fix/` page's back-link read it. Governs R10, R11, R16, R24.
- KTD3. **A guide is hand-written prose with a generated check list.** The prose lives in `content/guides/<slug>.md`. The build replaces one `{{GUIDE_CHECKS}}` placeholder with each check's question, goal and `/fix/` link, plus its pass rate once U15 lands, the same text in the HTML, the twin and `/llms-full.txt`. A guide never restates fix text, so it cannot disagree with `get_web_remediation`. The list is static text, not an interactive widget, so the content-widget rule does not apply. Governs R10, R15.
- KTD4. **The fix pages' answer sections are new keys in `remediation.yaml`, read only by the fix-page build.** The keys are `question`, `description`, `what`, `why` and `example`. The projection the Worker and the CLI contract read keeps exactly `{title, goal, fix, resources}`, so `get_web_remediation`, `audit_website` rows, the result page and WebMCP change in text and not in shape. The normalizer requires the five keys on every live check and rejects any unknown key, where today it drops unknown keys silently. `registry.yaml` is not edited, so `registryFingerprint` holds and no board reflow runs. Governs R9, R15.
- KTD5. **Each `/fix/` page owns its check's question, and the guide owns the topic question.** The `llms-txt` guide answers "What should be in an llms.txt file?" and `/fix/llms-txt` answers a narrower question such as "How do I publish an llms.txt file?". Two anc.dev pages answering one query would split the citations the success measure counts. The agent-skills index keeps its present description, `Fix the "<title>" web-audit check.`, because agents read it to decide when to load a skill. Governs R8, R9.
- KTD6. **`goal` and `fix` stay inside the copy-paste prompt's budget.** `tests/webmcp.test.ts` builds every catalog prompt with worst-case evidence and holds it to WebMCP's 1,500-character cap, and it stays green over the rewritten catalog. The longer explanation goes in `what`, `why` and `example`, which never reach the prompt. Governs R15.
- KTD7. **The Verify section is generated, one text for every fix page.** It names when a re-audit is real (`freshness.refresh_after`; a result younger than `WEB_AUDIT_STALE_AFTER_MS` in `src/shared/audit-envelope.ts` is reused, its seconds generated from that constant), that fresh audits are rate limited, and, only while `ANC_WEB_RELEASED` (`src/worker/audit-web/provenance-copy.ts`) is true, that `anc web <host> --check <id>` re-checks locally with no limit and exits with that row's code. The constant is false today because no published `anc` release has `web`, so the fix-page build reads it and leaves the command out until it flips. Governs R9.
- KTD8. **Agent-resource requests are counted at request time into a daily table in `agent-resource`, a second named instance of the `ViewTally` Durable Object class (#677).** Workers Logs keep 7 days and no Worker code reads them back, so a rollup cannot be computed afterwards. The table is keyed on UTC day, resource kind, `client_class` and the agent label, never on path. Resource kind is a closed set: `llms-txt`, `llms-full`, `twin`, `server-card`, `mcp`. Its own instance keeps the counts apart from the audit-email cap and digest counts the `tally` instance holds, with no binding or migration. Rows older than 90 days are pruned, and `/privacy` states that retention. `readResources(from, to, now)` in `src/worker/telemetry/view-tally.ts` reads a window of rows. Governs R18, R19.
- KTD9. **The counter leaves out anc.dev's own traffic by User-Agent.** A self-token table in `src/worker/telemetry/client-class.ts`, checked before the crawler and client tables, holds `anc-web-audit/`, `anc-sitemap-walk/`, `search-presence/` and `agent-web-audit/` (the maintainer's audit skill, which fetches exactly the counted resources), plus the `anc-release-smoke/`, `anc-url-inventory/` and `anc-pass-rates/` tokens this plan adds. Each keeps its own name and the `cli-client` class, so `curl/8.7.1 anc-release-smoke/1.0` classifies as `anc-release-smoke` rather than `curl`. `isSelfTraffic(classification, userAgent)` there is the only exclusion check: a self-table name, or a User-Agent equal to `AI_USER_FETCHER_PROBE_UA` (`src/shared/user-agents.ts`), which no real ChatGPT request sends. `SITE_WALKS` keeps its own purpose, the walks the view tally counts apart from views, and both its names sit in the self table. The release and deploy smokes send curl's default User-Agent today (`scripts/release/mcp-smoke.sh`, postflight's `ecurl`), and `deploy.yml` runs the MCP smoke against production on every deploy, launch day included; U1 makes both send `curl/<version> anc-release-smoke/1.0`, which keeps the `curl/` token the Worker's markdown routing matches (`MARKDOWN_UA_TOKENS` in `src/worker/accept.ts`). What stays counted, and the page says so: the daily stdlib-signature probe (`scripts/release/ua-ban-probe.sh`, about two `/llms.txt` and two `/mcp` requests a day), whose stdlib User-Agents are its test input; the audit's `curl/8.7.1` probe, because macOS ships that curl, and any request that declares a crawler's User-Agent, such as search-presence's Googlebot and Bingbot presets, because the counter does not verify crawlers. Governs R18.
- KTD10. **The traffic page is a built page whose figures the Worker fills at serve time.** `dist/agent-traffic.html` and its twin carry one placeholder that the Worker fills from the daily table over complete UTC days, as `{{WEB_BOARD_ROWS}}` is filled today (`src/worker/index.ts`), so the build's head guard still covers its title and description. `/llms-full.txt` carries the page's prose with a one-line pointer in place of the figures. The window starts on the UTC day after the first recorded day, since deploy day is partial, and with no complete UTC day in the window, including when only the partial deploy day has rows, the page says counting has recorded nothing yet. The page's `dateModified` is the window's end day, as `datedBoardPage` raises a board page's. The response is cached under one tag that the 06:00 cron purges in a try block of its own, so a lake-freshness or digest failure cannot skip it; `scheduled()` passes its `ctx` for the purge. A counter read that throws, or a missing binding, serves the page uncached with "Figures are unavailable right now", never a stale empty state and never a `{{` placeholder. A resource kind with fewer than 15 requests in the window reads "too few requests to report", so small totals cannot reveal the counts R21 withholds; 15 is Brett's floor (Key Decisions). Governs R18, R19, R21.
- KTD11. **Pass rates come from a committed snapshot of production's public scorecards.** A script reads `/score/<host>/json` for each domain in `src/data/web-audit/seed.yaml` and writes `src/data/web-audit/pass-rates.json` with the day it read them, the oldest and newest audit time among the scorecards it used (the range the pages state as the date), the hosts it skipped and, per check, the share of sites that pass among those where it was scored. Scored means a status in `SCORED_STATUSES` (`src/worker/audit-web/score.ts`), so `n_a`, `unprobed`, `skip` and `error` stay outside the denominator, and a scorecard whose envelope reads `registry_outdated: true` is left out. The snapshot holds rates and the too-few flag, not counts. A live check the snapshot lacks, as after a release that adds a check production has not scored, reads "not measured yet" on every surface; a snapshot id the registry lacks is ignored with a build log line naming it. The build reads it for `/pass-rates`, the guides, the fix pages and their twins, which keeps every surface on one string and every agent-skills digest true. It is refreshed before each release as a feature-branch PR to `dev`, since a release branch overlays `dev`'s tree and `src/data/` is not under the dev-direct exception (`RELEASES.md`). Governs R20, R21.
- KTD12. **No existing page merges into a guide in this release, and a frozen inventory proves no URL breaks.** Every current URL keeps answering 200 at its present path. The inventory is taken from production before PR2 starts: every sitemap `<loc>`, every `.md` twin, every `/llms.txt` link and every URL in `/.well-known/agent-skills/index.json`. The capture records each URL's source: `build` when the base commit's `dist/` holds its asset, resolved the way the production asset binding's `auto-trailing-slash` handling does (`/` to `index.html`, `/x` to `x.html` or `x/index.html`, exact files as they are), and `worker-record` otherwise. The `worker-record` URLs are each website board row's `/score/<host>` page and its twin, which the sitemap lists from R2 (`src/worker/sitemap.ts`); CLI scorecards at `/score/<slug>` are build-emitted and stay in the fixture. The fixture holds the `build` URLs, and a test sends each to the built Worker and requires a 200 or one 301 that lands on a 200; `worker-record` URLs stay with postflight's `gate_sitemap`, which walks every production `<loc>` (`scripts/release/postflight.sh`), because the test's Worker has assets and no R2. AE1's merge case has no instance in this release; the test holds any later merge to it. Governs R23.
- KTD13. **The machine-checkable voice rules are Vale rules in `styles/site/`, and the rules Vale cannot express are build validators.** Vale runs in the pre-push prose gate on every machine with the prose stack; unslop is a global skill outside this repo, so no rule lives there. A question H1 and a description length are build validators (U6, U8). The built fix and guide twins are linted too, because their text comes from YAML and generated lists that Vale never sees as source. That runs as its own Vale step in `scripts/hooks/pre-push`, not inside `scripts/prose-check.sh`, which leaves `dist/` out by design. A hit in `dist/fix/<id>.md` names its entry by the file and its key by the section it falls in. The gate stays pre-push only, since the prose stack never ships to `main`; the build's head limits guard production. Governs R3, R4.
- KTD14. **`/llms.txt` puts the guides right after `Programmatic access`, then the data pages, the website scorecards and the CLI track (U10 gives the full order), and keeps what the site's own audit checks.** It keeps an H1, a `>` summary, a `Programmatic access` heading, and a first eight links that all resolve, which the `llms-txt-*` checks score anc.dev on. Fix pages stay out of `/llms.txt` and `/llms-full.txt`; each guide's twin links its fix pages, so a fetch-only agent reaches any fix page in two hops. Governs R16.
- KTD15. **The positioning strings outside `content/` lead web-first.** #712 and #715 moved `package.json`'s description, the JSON-LD descriptions, the MCP card and handshake text (`src/shared/mcp-discovery.ts`, `src/worker/mcp/instructions.ts`), WebMCP's orientation, anc.dev's seed row, and the OG card and its alt text. U11 moves the two that still lead with the CLI standard, the homepage title (`HOME_HEAD_TITLE`, "anc.dev: the agent-native CLI standard") and `SITE_TAGLINE`, each within its existing limit. This is the planner's reading of R5: engines and agents read these strings as the site's identity. Governs R5.
- KTD16. **The indexing queue and the baseline re-run are operations after the release, not PRs.** R25's Google order goes into the search-presence monitor's Request-indexing queue, and its release-time IndexNow step reaches Bing, wherever those are live; the maintainer runs either by hand where they are not. R26 runs when URL Inspection shows every guide crawled after launch, or four weeks after launch, whichever comes first; that trigger is this plan's default. Governs R25, R26.

### Guide set

The first nine rows are the web guides; the topics, groupings and questions are drafts that U9 settles against R7's wording and R12's evidence, and U9 records the evidence for each in `docs/research/guide-demand.md`. Each check appears in exactly one guide (KTD2).

| Slug | Draft question | Checks | Demand evidence |
| --- | --- | --- | --- |
| `llms-txt` | What should be in an llms.txt file? | `llms-txt`, `llms-txt-format`, `llms-txt-links`, `llms-txt-when-to-use`, `llms-full-txt`, `llms-txt-scoped`, `llms-full-txt-scoped` (7) | Google `llms.txt` 3,600 a month, `llms txt generator` 320; Bing `llms.txt` 62; ChatGPT cites single full-answer pages for the question |
| `content-for-agents` | How do I make my pages readable to AI agents? | `accept-markdown`, `markdown-cli-ua`, `markdown-agent-ua`, `markdown-accept-plain`, `markdown-vary`, `markdown-frontmatter`, `root-meta-description`, `schema-org-jsonld`, `content-without-js`, `semantic-html`, `noscript-fallback` (11) | answer-engine question sets; volume measured in U9 |
| `mcp-server` | How do I build an MCP server that agents can use? | the 20 protocol and transport checks, `mcp-initialize` through `mcp-cors-actual` (20) | Bing `mcp server` 2,982, `model context protocol` 568, "what is an mcp server" 3,842 over three months |
| `agent-cards` | Where do I publish an MCP server card? | `mcp-server-card`, `mcp-card-legacy-aliases`, `mcp-usage-doc`, `ard`, `a2a-agent-card`, `agent-skills` (6) | Google `mcp registry` 1,300 |
| `webmcp` | What is WebMCP, and how do I add it to a site? | `webmcp` (1) | Bing `webmcp` 189 |
| `agent-auth` | How do agents authenticate to my MCP server? | `mcp-auth-challenge`, `mcp-auth-servers`, `mcp-auth-enforced`, `oauth-discovery`, `oauth-protected-resource`, `auth-md` (6) | measured in U9 |
| `crawl-policy` | How do I control which AI crawlers reach my site? | `agent-ua-reachable`, `robots-ai-rules`, `content-signals`, `web-bot-auth` (4) | measured in U9 |
| `site-discovery` | How do agents find what my site offers? | `robots`, `sitemap`, `agent-friendly-404`, `agent-friendly-404-md`, `link-headers`, `root-link-rel`, `dns-aid`, `security-txt` (8) | measured in U9 |
| `api` | How do I make my API usable by AI agents? | `openapi`, `json-schemas`, `api-catalog`, `json-errors`, `rate-limit-headers` (5) | measured in U9 |
| `cli` | How do I build a CLI that AI agents can operate? | none: walks P1–P8 | Claude cited anc.dev 3 of 3 on "agent-friendly CLI tools" and 0 of 3 on "designing CLIs that AI agents operate" (R7) |

### High-Level Technical Design

Where each page's text comes from:

```mermaid
flowchart TB
  RC["remediation.yaml"] --> PJ["Projection: title, goal, fix, resources"]
  PJ --> W["Worker: get_web_remediation, audit_website rows, result page, WebMCP"]
  PJ --> CT["CLI contract: build/remediation.json"]
  RC --> FE["Fix-page build: question, description, what, why, fix, example, verify"]
  GR["src/data/guides.yaml"] --> GE["Guide build"]
  GR --> FE
  GR --> IX["/guides index, sitemap, /llms.txt, /llms-full.txt"]
  GC["content/guides/slug.md"] --> GE
  RC --> GE
  PR["pass-rates.json"] --> GE
  PR --> FE
  PR --> PP["/pass-rates"]
  GE --> G["/guides/slug and its twin"]
  FE --> F["/fix/id and its twin"]
```

How an agent-resource request becomes a share on the traffic page:

```mermaid
flowchart TB
  REQ["GET /llms.txt, /llms-full.txt, a twin, a server card, or POST /mcp"] --> GW["Uncached gateway"]
  GW --> EX{"Self-token table, or AI_USER_FETCHER_PROBE_UA? (isSelfTraffic, KTD9)"}
  EX -->|yes| DROP["Not counted"]
  EX -->|no| KEY["Day x resource kind x client class x agent label"]
  KEY --> DO["ViewTally daily table, 90-day retention"]
  DO --> FILL["Serve-time fill over complete UTC days"]
  FILL --> PAGE["/agent-traffic and its twin"]
  CRON["06:00 cron"] -->|"purge one tag"| PAGE
```

How a pass rate reaches the pages:

```mermaid
flowchart TB
  RS["Weekly rescore stores each curated scorecard"] --> JS["/score/host/json on production"]
  JS --> SC["Snapshot script, run before each release"]
  SC --> SN["src/data/web-audit/pass-rates.json, committed"]
  SN --> B["Build"]
  B --> P1["/pass-rates and its twin"]
  B --> P2["Each guide and its twin"]
  B --> P3["Each /fix/ page and its twin"]
```

### System-Wide Impact

- **The web-audit contract moves once.** The rewritten fix text changes `src/data/web-audit/contract/build/remediation.json`, so U7 regenerates the contract with `bun scripts/web-audit/gen-fixtures.ts`, `FINGERPRINT` changes, and `/api/web-audit/version` reports the new `contract_fingerprint`. `anc web` shows its staleness note until the CLI re-pins, and `web-audit-cli-parity.yml` posts its informational report on PR2.
- **The board does not reflow.** No `registry.yaml` field changes, so `registryFingerprint` is the same before and after the stack.
- **Every MCP remediation changes text.** `get_web_remediation` and row remediation return the rewritten `goal` and `fix` for every check: a public-surface change, so PR2's title is a `feat` or `fix`. `content/web-scorecard-schema.md`'s claim that remediation is "identical for every audit of a given check id" becomes a cache rule an agent can act on: cache remediation by check id and the `contract_fingerprint` from `GET /api/web-audit/version`, and a new fingerprint invalidates it. `src/worker/audit-web/remediation.ts`'s doc comment says the same. The change is additive to the published contract.
- **Fix pages redate together.** All 68 share one date input, so PR2 and each pass-rate refresh move every fix page's `lastmod` and its agent-skills digest.
- **The head-date record conflicts across the stack.** Every PR rewrites `src/data/head-dates.json`; regenerate it with `bun run head-dates` after each restack rather than merging it by hand.
- **Privacy holds.** PR1 (#677) stated the daily table and its retention on `/privacy` and in `docs/runbooks/sitewide-analytics.md`; U16 reads the table and changes no collection.
- **anc.dev's own score.** anc.dev is a curated row, so the `/llms.txt` reorder is re-checked against the `llms-txt-*` checks before it merges.

### Risks

| Risk | Mitigation |
| --- | --- |
| A rewritten `fix` pushes a prompt over 1,500 characters | the prompt-fit test fails the PR; move the excess into `what` or `why` (KTD6) |
| The whole-file prose gate blocks a push on words that were already there | run `vale sync` and `scripts/prose-check.sh --changed-only` before each push; add terms to `styles/config/vocabularies/site/accept.txt` |
| The brand rules (`brand.HedgeWords`, `brand.MarketingRegister`) reject the second-person answer voice | U5 runs them over the answer register and changes `styles/brand/`, site-owned since #693, where a rule rejects it |
| The MCP guide's checks apply to few curated sites | R21's under-10 rule shows "too few sites to report" |
| A question H1 runs over 56 characters | the build validators fail it with the length and the limit, before `headTitle` runs |
| The traffic page opens with no complete days | counting has run on production since PR1's release on 2026-12-14, ahead of the stack; with no complete day the page says counting has recorded nothing yet |

---

## Implementation Units

| U-ID | Title | Main files (each unit's Files list is complete) | Depends on |
| --- | --- | --- | --- |
| U1 | Count agent-resource requests per day | `src/worker/telemetry/view-tally.ts`, `src/worker/telemetry/agent-resource.ts`, `src/worker/index.ts`, `scripts/release/mcp-smoke.sh` | none |
| U2 | State the new counting on `/privacy` | `content/privacy.md` | U1 |
| U3 | Freeze the URL inventory in a test | `scripts/url-inventory.ts`, `tests/fixtures/url-inventory.json`, `tests/url-inventory.test.ts` | none |
| U4 | Rewrite `VOICE.md` and align the positioning docs | `docs/research/VOICE.md`, `AGENTS.md`, `PRODUCT.md`, `BRAND.md` | none |
| U5 | Encode the voice rules as site Vale rules | `styles/site/*.yml`, `.vale.ini`, `scripts/hooks/pre-push` | U4 |
| U6 | Give fix pages their answer structure | `src/build/13-web-audit-registry.mjs`, `src/build/15-web-audit-skills.mjs`, `src/shared/search-head.ts` | U4, U7 |
| U7 | Rewrite the 68 fix entries answer-first | `src/data/web-audit/remediation.yaml`, `src/data/web-audit/contract/**` | U4, U5 |
| U8 | Build the guide registry, guide pages and `/guides` | `src/data/guides.yaml`, `src/build/16-guides.mjs`, `src/shared/breadcrumb.ts` | U6 |
| U9 | Write the guides and the CLI guide | `content/guides/*.md`, `docs/research/guide-demand.md` | U4, U5, U8 |
| U10 | Reorganize `/llms.txt` and `/llms-full.txt` web-first | `src/build/llms.mjs`, `src/build/09-llms-emit.mjs` | U8 |
| U11 | Lead the homepage, navigation and identity strings web-first | `src/build/06-homepage.mjs`, `src/build/shell.mjs`, `content/_intro.md` | U4, U8 |
| U12 | Rewrite the remaining pages answer-first | `content/*.md`, `src/build/08-scorecards-emit.mjs`, `src/worker/audit/result.ts` | U4, U5 |
| U13 | Recast the principle pages' voice and framing | `content/principles/p*.md` | U4, U9 |
| U14 | Build the pass-rate snapshot | `scripts/web-audit/pass-rates.ts`, `src/data/web-audit/pass-rates.json` | none |
| U15 | Publish pass rates on `/pass-rates`, the guides and the fix pages | `content/pass-rates.md`, `src/build/16-guides.mjs`, `src/build/15-web-audit-skills.mjs` | U6, U8, U10, U14 |
| U16 | Publish the agent-traffic page | `content/agent-traffic.md`, `src/worker/index.ts` | U1, U10 |

### PR1: Agent-traffic counting

Waits on: nothing; cut from `dev` and shipped in a release of its own (#677). PR2 is the stack's base.

### U1. Count agent-resource requests per day

**Goal:** every request for an R18 resource adds one to a daily count by resource kind, client class and agent label, with anc.dev's own traffic left out.

**Requirements:** R19; KTD8, KTD9.

**Dependencies:** none.

**Files:**
- `src/worker/telemetry/view-tally.ts` (the daily table, its count and window-read functions, the 90-day prune)
- `src/worker/telemetry/agent-resource.ts` (new: path to resource kind, and the exclusion predicate)
- `src/worker/index.ts` (the gateway hook beside `recordPageRequest`, and the `/mcp` branch)
- `src/worker/telemetry/log.ts` (a scope for a failed count, if none fits)
- `src/worker/telemetry/client-class.ts` (the self-token table, checked first, and `isSelfTraffic`)
- `scripts/release/mcp-smoke.sh`, `scripts/release/postflight.sh` (`ecurl`): send `curl/<version> anc-release-smoke/1.0`
- `docs/runbooks/sitewide-analytics.md`
- `tests/telemetry-agent-resource.test.ts` (new)

**Approach:**
1. Resource kind: `llms-txt` and `llms-full` by path; `twin` for any response `recordPageRequest` labels markdown; `server-card` for `/mcp/server-card` and `/.well-known/mcp/server-card.json` with its aliases; `mcp` for a `POST /mcp` at the point the `mcp.request` record is emitted, with `classifyClient` applied to its User-Agent.
2. Count only GET or HEAD answered 2xx or 304. A `POST /mcp` counts when its `mcp.request` outcome is `ok`, or `error` answered 2xx; `rate_limited`, `disabled`, `accept_rejected`, `legacy_rejected` and any 4xx or 5xx do not count.
3. `isSelfTraffic` in `client-class.ts` is the only exclusion check (KTD9).
4. Grep `scripts/release/`, `scripts/og/` and `.github/workflows/` for production requests that reach an R18 resource; each sends `anc-release-smoke/1.0` after its client's own token, except `scripts/release/ua-ban-probe.sh`, whose stdlib User-Agents are the probe's input and stay counted (KTD9).
5. Count through `countBehind`, so a failed count logs through the emitter and never fails the request.

**Patterns to follow:** `countScorecardView` and the `ON CONFLICT ... n = n + 1` upsert in `view-tally.ts`; `recordPageRequest`'s placement at the uncached gateway, which also sees cache hits.

**Test scenarios:**
- A GET of `/llms.txt` with a ClaudeBot User-Agent adds one row for today, `llms-txt`, `ai-crawler`, ClaudeBot's label.
- A GET of `/p1.md` with ChatGPT's full User-Agent counts under `twin`, `ai-fetcher`.
- A GET of `/llms.txt` with `AUDIT_USER_AGENT`, the exact `AI_USER_FETCHER_PROBE_UA`, `anc-sitemap-walk/1.0 (...)`, a `search-presence/` User-Agent, or `curl/8.7.1 anc-release-smoke/1.0` adds nothing.
- A GET of `/p1` with `curl/8.7.1 anc-release-smoke/1.0` and no Accept header still answers markdown, and the request classifies as `anc-release-smoke`.
- A GET of `/llms.txt` with `agent-web-audit/1.0 (+...)` adds nothing.
- A HEAD of `/llms.txt` and a GET answered 304 each count once.
- A GET of `/llms.txt` with `curl/8.7.1` counts under `cli-client`.
- A GET of `/robots.txt` or `/.well-known/security.txt` adds nothing.
- GETs of `/score/<host>/md` for 1,000 different hosts add to one `twin` row for that day and class; no row stores a path.
- A twin request answered 404 or 301 adds nothing.
- A `POST /mcp` from a known client counts once under `mcp`; a POST refused at the origin gate (logged as `error`, answered 403) or rate limited adds nothing.
- When the Durable Object call throws, the request still answers 200 and one warn record is captured through the emitter's sink.
- A row 91 days old is pruned on the next count; a row 89 days old stays.

**Verification:** on `bun run dev`, requesting each resource kind adds the expected rows, and no stored row carries an IP address, a path or User-Agent text.

### U2. State the new counting on `/privacy`

**Goal:** `/privacy` names the newly counted responses, the daily table, its 90-day retention, and that it keeps no address, path or User-Agent text.

**Requirements:** R19; KTD8.

**Dependencies:** U1.

**Files:** `content/privacy.md`, `src/data/head-dates.json` when its description changes.

**Approach:** the page promises it changes with collection, which holds because it ships in the same PR as the counter.

**Test expectation:** none -- a content change; the head guard and `tests/content-dates.test.ts` cover its head.

**Verification:** each claim on the page matches U1's table and retention.

### PR2: Voice and the 68 fix pages

Waits on: nothing; cut from `dev` as the stack's base. Unit order: U3, U4, U5, U7, U6.

A separate PR because Brett's standing instruction is that multi-PR work ships as stacked PRs (Key Decisions), and he reads and approves each PR before it merges, which a whole-site rewrite in one PR would make too large for one careful reading.

### U3. Freeze the URL inventory in a test

**Goal:** every URL production serves before the stack starts is held, through launch, to a 200 or one 301 that lands on a 200.

**Requirements:** R23; KTD12; AE1.

**Dependencies:** none.

**Files:** `tests/fixtures/url-inventory.json` (new), `tests/url-inventory.test.ts` (new), `scripts/url-inventory.ts` (new, the one-time capture), `tests/helpers/dist.ts` (the resolving variant).

**Approach:** the capture (`bun scripts/url-inventory.ts`, User-Agent `anc-url-inventory/1.0`) reads production's sitemap, each page's `.md` twin, `/llms.txt` and `/.well-known/agent-skills/index.json`, normalizes `/x/` and `/x.html` forms to the path the table matches, and tags each URL `build` or `worker-record` (KTD12). The fixture records `captured_at`, a count per source, and the `build` URLs. The test sends each to the built Worker through a variant of `distAssetsEnv` (`tests/helpers/dist.ts`) that resolves paths as KTD12 states, since today's helper reads the literal path and `/about` would answer 404.

**Execution note:** capture the inventory from production before any PR2 content lands, so the fixture records the site as it was.

**Test scenarios:**
- Covers AE1. Every inventory URL answers 200, or a 301 whose `Location` answers 200.
- `/about` and `/fix/llms-txt` answer 200 through the resolving env.
- A URL whose `dist` asset is removed with no `RETIRED_REDIRECTS` row fails the test, naming the URL.
- A 301 that lands on another 301 or a 404 fails.
- `/score/rg` and its twin are in the fixture and answer 200; a website `/score/<host>` URL is not in the fixture.

**Verification:** the test passes on PR2's base and stays green at every later PR in the stack.

### U4. Rewrite `VOICE.md` and align the positioning docs

**Goal:** `VOICE.md` is rewritten web-first with a register for answer pages, and the positioning docs say the same thing.

**Requirements:** R1, R2.

**Dependencies:** none.

**Files:** `docs/research/VOICE.md`, `AGENTS.md` (§ Voice, and § Structure for the guides and data pages), `PRODUCT.md`, `BRAND.md`, `CONTRIBUTING.md` (its voice-gate line).

**Approach:**
1. Reconsider every register (R1); the answer-page register carries KTD5's question-ownership rule and a claims guard: no page implies more than the audit measures.
2. Rewrite the rules the site already contradicts: "does not claim adoption numbers" becomes a rule for measured shares stated with their set and date, and the rule against publishing `anc` matches the site, which names the binary everywhere.
3. Mark each rule a machine can check, which U5 encodes.
4. Make `CONTRIBUTING.md` state the gate as it is: Vale and LanguageTool before each push.

**Test expectation:** none -- documentation outside the lint and the prose gate.

**Verification:** any page on the site falls under exactly one register, and the machine-checkable rules are listed.

### U5. Encode the voice rules as site Vale rules

**Goal:** each machine-checkable rule from U4 is a Vale rule in the pre-push gate, run over the content sources and the built fix and guide twins.

**Requirements:** R3, R4; KTD13.

**Dependencies:** U4.

**Files:**
- `styles/site/<Rule>.yml` per rule
- `scripts/__fixtures__/prose-check/<rule>/case.md` and the `CASES` table in `scripts/test-prose-check.mjs`
- `styles/site/README.md` (regenerated with `bun scripts/generate-pack-readme.mjs site`)
- `.vale.ini`, `styles/config/vocabularies/site/accept.txt`
- `styles/brand/*.yml` and `styles/brand/README.md` (regenerated), only where a brand rule rejects the answer register (Risks)
- `scripts/hooks/pre-push` (a Vale step over `dist/fix/*.md` and `dist/guides/*.md` when `remediation.yaml`, `guides.yaml` or `content/guides/` change; pre-push builds before its prose stage)

**Approach:** run each rule over today's `content/` before setting its severity, and record the expected hits in PR2's body, so the gate starts from a measured baseline; `styles/site/README.md` is generated and regenerate-only. `content/principles/` stays outside `scripts/prose-check.sh`: the requirement lines there are written by hand from the spec (R14) and are not reworded to satisfy a lint, so U13 runs Vale on those pages itself.

**Patterns to follow:** `styles/site/BannedFonts.yml` and its fixture.

**Test scenarios:**
- Each new rule fires on its fixture under `node scripts/test-prose-check.mjs`.
- A fixture written to the new voice passes every rule.
- The pack README drift check passes.
- A changed `remediation.yaml` makes the pre-push step lint the built fix twins.

**Verification:** `bash scripts/prose-check.sh` over today's content reports the baseline recorded in PR2's body.

### U6. Give fix pages their answer structure

**Goal:** each live `/fix/<id>` page renders its question as H1 and title, its own description, then what it is, why it matters, the fix, an example, how to verify, the resources and the copy-paste prompt, with the check id visible.

**Requirements:** R4, R8, R9, R15; KTD4, KTD5, KTD6, KTD7; AE2, AE3.

**Dependencies:** U4, U7.

**Files:**
- `src/build/13-web-audit-registry.mjs` (the five required keys, unknown-key rejection, a page projection beside the unchanged Worker projection)
- `src/build/15-web-audit-skills.mjs` (H1, title, description, section order, the Verify text)
- `src/data/web-audit/remediation.yaml` (its schema header)
- `content/web-scorecard-schema.md` and `src/worker/audit-web/remediation.ts`'s doc comment (the cache rule, System-Wide Impact)
- `src/shared/search-head.ts` (exports `QUESTION_MAX`, `TITLE_MAX` minus the suffix length, which U6's and U8's checks import)
- `tests/web-audit-skills.test.ts`, `tests/search-head.test.ts`, `tests/e2e/web-audit.e2e.ts`

**Approach:**
1. The normalizer checks `question` (ends in "?", at most `QUESTION_MAX` characters), `description` (25–160 characters, ends a sentence), `what`, `why` and `example` on live checks; a retired entry needs none of them.
2. `<title>` is `headTitle(question, title)`; the agent-skills index description stays as it is (KTD5).
3. The copy-paste prompt section stays byte-equal to `assembleRemediation`.
4. Section order: What it is, Why it matters, The fix (`goal` as its lead sentence, then `fix`), Example, Verify, Resources, Copy-paste prompt. The page drops its separate Goal heading.
5. Each validator error names the file, the id, the key, the value or its length, the rule, and the edit, such as `remediation.yaml: llms-txt.question is 61 characters, over 56 (70 minus ' · agentnative'); shorten it`.
6. The schema header gives each key's type and limit, whether `example` holds a fenced block, the deixis rule, one complete worked entry (`llms-txt`), and the three registrations a new check needs: `registry.yaml`, the remediation keys, and one `guides.yaml` slot.

**Execution note:** U6 lands after U7, whose new keys have no effect under today's normalizer, which drops unknown keys. U6 then turns on the rendering, the required keys and the unknown-key rejection in one commit, so every commit in PR2 builds with no fallback code.

**Test scenarios:**
- Covers AE2. The built `/fix/llms-txt` title fits 15–70 characters with the brand, its description 25–160, and the page shows `llms-txt`.
- An inline entry with all five keys renders the H1 as its question and the sections in R9's order.
- A live entry missing `why` fails the build with an error naming the file, the id, the key and the edit.
- An entry with a misspelled key such as `qestion` fails the build.
- A 57-character question fails; a 161-character description fails.
- A retired entry with no page keys still renders its retired page.
- `dist/_internal/web-remediation.json` holds exactly `title`, `goal`, `fix` and `resources` per entry.
- The agent-skills index entry for `llms-txt` keeps `Fix the "<title>" web-audit check.`.
- Covers AE3. `get_web_remediation` for `llms-txt` returns the same `goal` and `fix` as the lead sentence and body of The fix section of `/fix/llms-txt.md`.
- With `ANC_WEB_RELEASED` false, no built fix page or twin contains `anc web`; with it true, each live page's Verify names its own id.

**Verification:** the head guard passes over every built fix page, and the prose gate passes over the built fix twins.

### U7. Rewrite the 68 fix entries answer-first

**Goal:** every live entry in `remediation.yaml` answers its check's question in the new voice, and the CLI contract regenerates to match.

**Requirements:** R4, R8, R9, R15; KTD6; F2.

**Dependencies:** U4, U5.

**Files:** `src/data/web-audit/remediation.yaml`, `src/data/web-audit/contract/**` (regenerated), `src/data/head-dates.json`, `styles/config/vocabularies/site/accept.txt`, `tests/webmcp.test.ts` (the prompt-fit failure report).

**Approach:** write from the current fix text, the registry hints and the standards each entry's resources link. Recast "this page" and "above" because the text reaches five channels. Keep every entry in one PR so the fix pages' shared date moves once.

**Patterns to follow:** `docs/solutions/design-patterns/recast-deixis-for-reusable-content-fragments.md`.

**Test scenarios:**
- The build passes with the new keys present and not yet rendered.
- The prompt-fit test in `tests/webmcp.test.ts` passes over the rewritten catalog, and on a failure lists every entry whose worst-case prompt exceeds 1,500 characters with its length and overage.
- `bun scripts/web-audit/gen-fixtures.ts --check` reports no stale file.
- `tests/regression.test.ts` holds the contract's `build/` equal to the shipped `dist` files.

**Verification:** `registryFingerprint` is unchanged.

### PR3: Guides and the web-first site

Waits on: PR2, merge order only; its branch builds on PR2's `VOICE.md` and fix-page structure.

A separate PR for the same reason as PR2: Brett's stacked-PR instruction and his review of each PR before it merges.

### U8. Build the guide registry, guide pages and `/guides`

**Goal:** the build emits each guide and the `/guides` index from one registry, with sitemap entries, dates and breadcrumbs, and each fix page links back to its guide.

**Requirements:** R10, R11, R16, R24; KTD1, KTD2, KTD3.

**Dependencies:** U6.

**Files:**
- `src/data/guides.yaml` (new)
- `src/build/16-guides.mjs` (new: guide pages, the `/guides` index, `{{GUIDE_CHECKS}}`, validators, `pageDates`)
- `src/build/build.mjs` (the call, `lastmods`, `extraPaths`)
- `src/build/15-web-audit-skills.mjs` (the back-link, and `guides.yaml` in the fix pages' shared date input)
- `src/shared/breadcrumb.ts` (`NAMESPACE_PARENT` gains `guides`)
- `content/guides/index.md` (the index prose), and `content/guides/<slug>.md` stubs for the ten guides
- `tests/helpers/site-facts.ts`, `tests/regression.test.ts` (sitemap input map), `tests/guides.test.ts` (new)

**Approach:** mirror `emitWebAuditSkillPages`, which returns its own `pageDates` and paths. Web guides take `lane: 'web'`, the CLI guide `cli`. U8 commits each guide `.md` as a stub (no H1, the web guides' one placeholder, one answer sentence), which U9 replaces, so every commit in PR3 builds. The build writes each guide's H1 from its `guides.yaml` question (at most `QUESTION_MAX` characters), and a guide `.md` that carries its own H1 fails the build. Each web guide holds exactly one `{{GUIDE_CHECKS}}` and the CLI guide none. The first sentence stays within 160 characters, which `extractDescription` already enforces. Each guide page passes its `guides.yaml` lane to the shell, so the footer's Ask an AI block asks about the website audit on the web guides and about the CLI standard on `/guides/cli`; #711's per-page prompts (`src/shared/ask-ai.ts`) cover scorecards, principles and leaderboards, and guides need none of their own. Each error names the file, the slug or id, the rule and the edit, such as `guides.yaml: live check "dns-aid" is in no guide; add it to one guide's checks`.

**Patterns to follow:** `src/build/15-web-audit-skills.mjs`; `docs/solutions/conventions/new-content-page-requires-three-registrations-2026-05-21.md`.

**Test scenarios:**
- A registry with an unmapped live check fails the build with an error naming the check and the edit; an unknown id fails; a check in two guides fails.
- A guide `.md` with its own H1, a web guide with no or two `{{GUIDE_CHECKS}}`, and a CLI guide with one each fail, naming the file.
- Each guide's twin lists its checks' questions and `/fix/<id>` links in registry order, the same list as its HTML.
- Each `/fix/<id>` page and twin link exactly one guide, the one the registry names.
- `/guides` lists every guide; `/guides/llms-txt` has the trail Guides then the guide, and one TechArticle plus a BreadcrumbList in its JSON-LD.
- The sitemap lists every guide and `/guides` with a `lastmod`.
- No built guide or twin contains `{{`.
- `/guides/cli`'s Ask an AI block carries the CLI prompt, and `/guides/llms-txt`'s the website prompt.

**Verification:** the guide pages render correctly in both themes (R22).

### U9. Write the guides and the CLI guide

**Goal:** the web guides (nine in the Guide set) and the CLI guide, each answering its question in its first paragraph in the answer register.

**Requirements:** R7, R10, R12, R13; KTD3, KTD5; F1; Key Decision: the CLI guide is the principles' home.

**Dependencies:** U4, U5, U8.

**Files:** `content/guides/<slug>.md` (ten), `src/data/guides.yaml` (final topics, groupings and questions), `docs/research/guide-demand.md` (new: each guide's evidence, R12).

**Approach:**
1. Settle each web guide's topic, check grouping and question from the Guide set table, measuring the missing volumes with Bing Webmaster and Search Console. U9 may merge, split or rename guides in `src/data/guides.yaml` while KTD2's one-guide-per-check rule holds, and records each final topic's evidence (R12).
2. Start each guide from the pages engines cite for its question today, read through OpenSEO's Context tools.
3. Each guide links the audit at `/audit?lane=web` and the scorecards that show its checks passing (R10).
4. The CLI guide is prose for people that links each principle page and the spec as backing, and does not restate MUST/SHOULD lines; it uses R7's winning wording.

**Test expectation:** none -- content; U8's validators, the head guard and the prose gate hold it.

**Verification:** each guide's first sentence answers its question, and an `/impeccable` critique of one web guide and the CLI guide reads as one voice (R22).

### U10. Reorganize `/llms.txt` and `/llms-full.txt` web-first

**Goal:** `/llms.txt` leads with the guides, then the data pages and the CLI track, and still passes anc.dev's own `llms-txt-*` checks.

**Requirements:** R16, R24; KTD14.

**Dependencies:** U8.

**Files:** `src/build/llms.mjs`, `src/build/09-llms-emit.mjs`, `tests/agent-readiness-discovery.test.ts`, `tests/build-discovery-emit.test.ts`, `tests/build.test.ts`, `tests/e2e/agents.e2e.ts`, `tests/e2e/discoverability.e2e.ts`, `tests/regression.test.ts` (these slice on or pin `## Principles` with eight bullets, and the e2e files fail only in live e2e).

**Approach:** sections in order: `Programmatic access`, Guides, Data, Website scorecards, CLI standard, Pages, Skill, CLI scorecards. #712 already lists `## Website scorecards` before `## CLI scorecards` and names the CLI board "CLI leaderboard" under Pages; U10 adds Guides and Data, moves Website scorecards up, and turns `## Principles` into `## CLI standard`. The Data section reads a list U15 and U16 each add one entry to. Each guide's link text is its question. `## CLI standard` holds the CLI guide, then the P1 to P8 twins, in the place `## Principles` holds them today.

**Patterns to follow:** `docs/solutions/design-patterns/llms-txt-lists-a-post-only-endpoint-by-linking-its-description-doc.md`.

**Test scenarios:**
- The built file has an H1, a `>` summary and `## Programmatic access`, followed by the Guides section with each guide's question as link text.
- Its first eight links are https and answer 200 from the built Worker.
- Every guide twin is linked from `/llms.txt`, and every guide body is in `/llms-full.txt`.
- No `/fix/` URL appears in `/llms.txt`.
- The local web-audit engine run over the built `/llms.txt` scores `llms-txt`, `llms-txt-format`, `llms-txt-links` and `llms-txt-when-to-use` as passing.

**Verification:** the four checks pass and the agent e2e suite's twin checks pass.

### U11. Lead the homepage, navigation and identity strings web-first

**Goal:** the homepage and nav lead with making a website or API agent-ready, "CLI standard" is its own nav entry at `/guides/cli`, and the identity strings say the same.

**Requirements:** R5, R8, R22; KTD1, KTD15; Key Decisions: the CLI guide is the principles' home, and every header leads with auditing a site.

**Dependencies:** U4, U8.

**Files:**
- `content/_intro.md`, `content/_use.md`, `content/_spec-context.md`
- `src/build/06-homepage.mjs` (CTAs, the board heading, the "checks for a website" heading that counts categories, the `#principles` band linking `/guides/cli`, the twin body)
- `src/build/shell.mjs` (`NAV_LINKS` with Guides and "CLI standard"; the header's primary action; `SITE_TAGLINE`)
- `src/build/build.mjs` (each principle page's breadcrumb parent and P1's prev link)
- `src/shared/search-head.ts` (`HOME_HEAD_TITLE`)
- `tests/search-head.test.ts`, `tests/build.test.ts`, `tests/structured-data.test.ts`, `tests/e2e/flows.e2e.ts`

**Approach:**
1. The website lane is the default (#714): with nothing stored and without JavaScript, the homepage, `/scorecards` and `/audit` open on the website half, so U11's copy leads in that half and the CLI half follows the toggle.
2. The `#principles` link to `/guides/cli` renders outside the `data-s` panes, so it shows whichever half is selected.
3. The header's primary action is "Audit your site", linking `/audit?lane=web`, on every page (Key Decisions: Brett's decision). Where the install pill sits is settled in the `/impeccable` pass; install stays reachable from the Install nav entry and the CLI guide.
4. The Guides entry in `NAV_LINKS` matches `/guides` and `/guides/<slug>` except `/guides/cli` with a regex, because `navCurrent` treats a string as a path prefix.
5. Structure and styling go through `/impeccable` (R22).

**Test scenarios:**
- The nav renders Guides and "CLI standard"; "CLI standard" is current on `/guides/cli` and on `/p1` through `/p8`; the e2e nav count derives from `NAV_LINKS`.
- The homepage keeps an element with `id="principles"` that links `/guides/cli`.
- With no stored preference and no JavaScript, the homepage's `/guides/cli` link is visible.
- On `/guides/cli` exactly one nav link, "CLI standard", carries `aria-current`; on `/guides/llms-txt` only Guides does.
- P1's prev link and every principle page's breadcrumb parent point at `/guides/cli`.
- The homepage title and description fit their limits, and the structured-data test's `alternateName` matches the new tagline.

**Verification:** the homepage and nav are browser-checked in both themes, the header at 1025px and 1100px, and the menu panel lists every entry below 1025px; an `/impeccable` critique reads one voice.

### U12. Rewrite the remaining pages answer-first

**Goal:** every other page states its question and answer in its title, description, H1 and first paragraph, at its current URL.

**Requirements:** R4, R6, R8.

**Dependencies:** U4, U5.

**Files:**
- `content/about.md`, `content/methodology.md` (both surfaces, R6), `content/audit.md`, `content/_audit-web.md`, `content/install.md`, `content/badge.md`, `content/contribute.md`, `content/scorecard-schema.md`, `content/web-scorecard-schema.md`, `content/mcp-docs.md`, `content/mcp-skill.md`, `content/privacy.md` (voice beyond U2), `content/support.md`, `content/changelog.md` (its intro only)
- `src/build/skill-page.mjs` (the page's own prose, not the skill package), `src/build/08-scorecards-emit.mjs` (leaderboard, scorecard and coverage titles and intros), `src/worker/audit/result.ts` (the CLI result description)
- `src/data/head-dates.json`

**Approach:** the gate lints each touched file whole, so score each file before editing and clear its words that were already there. `/contribute` keeps #698's issue routing and AI-disclosure policy, and `/scorecards` keeps #716's per-lane heading and lede; both are reworded for voice only. `content/terms.md` stays out: it is the operator's terms of use (#700, #708), not an answer page.

**Test scenarios:**
- The CLI result page's description fits 25–160 characters and ends a sentence (the Worker-rendered head has its own test).
- `tests/content-mcp-skill.test.ts` still finds every tool and the spec-revision block in `content/mcp-skill.md`.
- `tests/content-changelog.test.ts` still finds no link to a redirected path.

**Verification:** `bun run head-dates` output is committed, and each page's first sentence answers its question.

### U13. Recast the principle pages' voice and framing

**Goal:** P1 to P8 read in the new voice and point readers to the CLI guide, with every requirement line as it was.

**Requirements:** R8, R14.

**Dependencies:** U4, U9.

**Files:** `content/principles/p1-non-interactive-by-default.md` through `content/principles/p8-discoverable-skill-bundle.md`, `src/data/head-dates.json`.

**Approach:** read each principle's file in `src/data/spec/principles/` (the spec's home, as `AGENTS.md` states) before editing its page. `content/principles/` sits outside the prose gate, so run `vale content/principles/p*.md` before each push.

**Test expectation:** none -- framing prose; the head guard holds the heads.

**Verification:** the stack's diff changes no line that carries MUST, SHOULD or MAY in any principle page, and Vale reports no hit on a line the stack changed.

### PR4: The two data pages

Waits on: PR3, merge order only; U15 reads PR3's guide registry, and U16 reads PR1's daily table.

A separate PR for the same reason as PR2: Brett's stacked-PR instruction and his review of each PR before it merges.

### U14. Build the pass-rate snapshot

**Goal:** a script writes the committed snapshot of per-check pass rates over the curated web leaderboard.

**Requirements:** R20, R21; KTD11.

**Dependencies:** none in code; it reads production.

**Files:** `scripts/web-audit/pass-rates.ts` (new), `src/shared/pass-rate.ts` (new: the rate rule and the one formatter, rounding and the too-few and not-measured text, that the script, every emitter and the tests call), `src/data/web-audit/pass-rates.json` (new), `RELEASES.md` (the refresh step), `tests/pass-rates.test.ts` (new).

**Approach:**
1. Run as `bun scripts/web-audit/pass-rates.ts`. Read the seed's domains and GET each `/score/<host>/json` with `redirect: 'manual'`, an R2 read that starts no audit (`src/worker/audit/result.ts`). Any 3xx stops the script naming the host, since a fold redirect could count two seed rows as one site.
2. A 202 (an audit in flight, as during the weekly rescore) polls every 10 seconds for up to 130 seconds, past the in-flight flag's `RELAY_DEADLINE_SECONDS` of 120 (`src/worker/audit/inflight.ts`), then stops naming the host. A 404 (a seed row never scored) skips the host, lists it in the output and the snapshot, and leaves it out of every denominator. A 5xx or a malformed body stops the script naming the host and writes nothing, since a dropped record would skew every rate.
3. Send `anc-pass-rates/1.0`, which KTD9 leaves out of traffic counts.
4. `RELEASES.md` gains a step before the release branch is cut: on `fix/pass-rates-<date>` from `dev`, run the script, open a PR, merge it, so the release's `dev` commit carries the snapshot.

**Test scenarios:**
- Over 12 fixture scorecards where a check has 9 `pass`, 2 `noncompliant` and 1 `n_a`, its rate is 9 of 11, checked against a total derived independently of the loop.
- A check scored on 9 sites reads "too few sites to report".
- A scorecard with `registry_outdated: true` is in no rate.
- `unprobed`, `skip` and `error` rows sit outside every denominator.
- A host that answers 500 stops the script, names the host, and leaves the previous snapshot in place.
- A host that answers 404 is skipped, listed, and in no denominator; a host that answers 202 for 130 seconds stops the script; a host that answers 301 stops it, naming the host.

**Verification:** the script runs against production, and the committed snapshot carries its read date and the audit-time range.

### U15. Publish pass rates on `/pass-rates`, the guides and the fix pages

**Goal:** the pass-rate page lists every check's rate, and each guide and fix page shows its checks' rates from the same snapshot, with the set and date.

**Requirements:** R16, R20, R21, R24; KTD3, KTD11, KTD14; AE5.

**Dependencies:** U6, U8, U10, U14.

**Files:** `content/pass-rates.md` (new), `src/build/07-subpages.mjs` or its own emitter for the table, `src/build/16-guides.mjs`, `src/build/15-web-audit-skills.mjs` (the rate line, and the snapshot path in the shared date input), `src/build/llms.mjs` (the Data entry), `src/data/head-dates.json`, `tests/pass-rates-pages.test.ts` (new).

**Test scenarios:**
- Covers AE5. The `llms-txt` guide shows each of its 7 checks' rates as percentages of the curated web leaderboard with the measured date, the same string in its HTML and twin.
- A too-few check reads "too few sites to report" on its guide, its fix page and `/pass-rates`.
- `/pass-rates` lists all 68 checks grouped by guide, names the set and date, and shows no count.
- Changing the snapshot moves every fix page's `lastmod` to the snapshot's commit day, and each agent-skills digest matches its served twin.
- `/pass-rates` is in the sitemap, the Data section of `/llms.txt` and `/llms-full.txt`.
- A live check missing from the snapshot reads "not measured yet" on its guide, its fix page and `/pass-rates`; a snapshot id the registry lacks is left out and logged by the build.

**Verification:** the page is browser-checked in both themes and passes an `/impeccable` critique (R22).

### U16. Publish the agent-traffic page

**Goal:** the agent-traffic page shows each client class's and agent's share of requests per resource kind over complete days, with the window, the site and the exclusions stated.

**Requirements:** R16, R18, R21, R24; KTD9, KTD10; AE4.

**Dependencies:** U1, U10.

**Files:** `content/agent-traffic.md` (new), `src/build/07-subpages.mjs` (the entry, the placeholder, the `/llms-full.txt` pointer), `src/worker/index.ts` (the fill, its cache tag and failure line, the 06:00 purge in its own try block with `scheduled()`'s `ctx`), `src/worker/telemetry/view-tally.ts` (a read of the first recorded day, beside #677's `readResources`, which reads the window), `src/build/llms.mjs` (the Data entry), `tests/worker-agent-traffic.test.ts` (new).

**Approach:** the window is the complete UTC days from the day after the first recorded day, up to a rolling 30 (Key Decisions, KTD10). Production has counted since PR1's release on 2026-12-14, so the page launches with figures. The page states that it counts requests that reached the Worker, which ones it leaves out and which of anc.dev's own it still counts (KTD9), that audits sending `curl/8.7.1` cannot be told apart, and that a request declaring a crawler's User-Agent is counted under that crawler unverified.

**Test scenarios:**
- Covers AE4. Over 30 complete days of fixture rows the page reads "N% of `/llms.txt` requests in the 30 days to <date> came from <class>", names anc.dev, and shows no request count, in both HTML and twin.
- With 12 complete days the window reads "the 12 days to <date>"; with no complete UTC day in the window, including when only the partial deploy day has rows, the page says counting has recorded nothing yet and shows no figures.
- A resource kind with 14 requests in the window reads "too few requests to report"; one with 15 shows its shares.
- Today's partial day is never in the window.
- `/llms-full.txt` carries the page's prose and the pointer line and no placeholder.
- The 06:00 run purges the page's one tag, and still purges when the digest throws.
- A counter read that throws renders "Figures are unavailable right now" with `Cache-Control: no-store` and no `{{`.
- `Accept: text/markdown` and a HEAD on `/agent-traffic` each answer with the filled twin's headers.
- The page's `dateModified` is the window's end day.

**Verification:** `bun run dev` with seeded rows renders the page in both themes; after the release, production shows shares over the complete UTC days from 2026-12-15, up to the last 30.

---

## Verification Contract

| Gate | Command or step | When |
| --- | --- | --- |
| Build, then tests | `bun run build`, then `bun test` | every unit, and after every restack |
| Lint and types | `bun run lint`; `bun run typecheck` | every PR |
| Worker config | `bun run deploy:dryrun` | PR1 and PR4 |
| Head-date record | `bun run head-dates`, committed | any change to a title or description |
| Web-audit contract | `bun scripts/web-audit/gen-fixtures.ts --check` | U6, U7 |
| Prose gate | `vale sync`, then `scripts/prose-check.sh --changed-only` (pre-push stage 10) | every push that touches content |
| Prose gate, full scope | `bash scripts/prose-check.sh`, output in PR4's body; passes when the new rules report no hit outside the baseline recorded in PR2's body (U13's Vale run covers the principle pages) | the stack's top commit |
| Vale rule fixtures | `node scripts/test-prose-check.mjs` | U5 |
| Local preview | `bun run dev` on 8787; a slot that finds 8787 held by another slot runs `bun run build`, then `wrangler dev -c wrangler.jsonc -c src/og-render/wrangler.jsonc --env staging --local --port <free port>`, and never stops another slot's server | U1, U8, U11, U15, U16 |
| Browser, both themes | the in-page theme toggle on each changed surface | any CSS, layout or markup change (R22) |
| Design critique | `/impeccable` | the homepage, the nav, the guides, the data pages (R22) |
| Live e2e | `bun run test:e2e` with `ANC_STAGING_BASE_URL` | after the stack lands on `dev`, before the release |
| Release gates | preflight and postflight per `RELEASES.md` | the release |

## Definition of Done

**Global**

- PR1 has shipped to `main` in its own release, and PR2 to PR4 have landed on `dev` as one stack and shipped to `main` in one release.
- R1 to R24 hold in the built and served output; R25 and R26 have run or have an owner and a date (KTD16).
- The URL inventory test, the prompt-fit test, the contract check and the head guard are green.
- `registryFingerprint` is unchanged by the stack.
- `/privacy`, `docs/runbooks/sitewide-analytics.md`, `AGENTS.md` (§ Voice, § Structure), `CONTRIBUTING.md` and `RELEASES.md` describe the shipped site.
- The re-pin request has gone to agentnative-cli-prime.
- No code from an abandoned approach is left in the diff, and no built page or twin contains a `{{` placeholder.

**Per unit**

| Unit | Done when |
| --- | --- |
| U1 | each resource kind counts, anc.dev's own traffic does not, and a failed count never fails a request |
| U2 | `/privacy` matches U1's table and retention |
| U3 | the inventory fixture is committed from production and its test is green |
| U4 | `VOICE.md` holds an answer register and the machine-checkable rule list; the positioning docs agree with it |
| U5 | each rule fires on its fixture and the gate lints the built twins |
| U6 | fix pages render the R9 order with the question as title, and the Worker projection is unchanged |
| U7 | all 68 entries are rewritten, the prompt-fit test passes, and the contract is regenerated |
| U8 | every check maps to one guide, and every guide, the index and the back-links build |
| U9 | the web guides and the CLI guide are written, and each topic's evidence is recorded |
| U10 | `/llms.txt` leads with guides and anc.dev's four `llms-txt` checks pass |
| U11 | the homepage, nav and identity strings lead web-first and pass both-theme and `/impeccable` checks |
| U12 | every remaining page is answer-first with its head record updated |
| U13 | P1 to P8 read in the new voice with no requirement line changed |
| U14 | the snapshot is committed with its date and its tests pass |
| U15 | every surface shows one rate string from the snapshot |
| U16 | the page fills over complete days, states its window and exclusions, fails closed to an uncached line, and launches with the days counted since PR1's release |

## Documentation / Operational Notes

- **Before PR2:** capture the URL inventory from production (U3).
- **Before the release:** refresh the pass-rate snapshot with the U14 script through its feature-branch PR to `dev` (`RELEASES.md`).
- **At the release:** the traffic page fills from the complete UTC days counted since PR1's release on 2026-12-14.
- **After the release:** run R25's queue (KTD16), send the `anc web` re-pin request to agentnative-cli-prime on release day with the new `FINGERPRINT` value, and run R26 on its trigger.

## Review log

- 2026-12-13: plan written from the requirements-only plan; Phase 5.1.5 synthesis confirmed by Brett.
- 2026-12-13: /plan-devex-review round 1 started on bc6c3d98.
- 2026-12-13: /plan-devex-review round 1 ended on 6393858d: no P0, 2 P1, 9 P2, 9 P3, 8 owner questions (Opus, `claude -p` from a clone, 578 s). Both P1 applied: the self-traffic exclusion covers `search-presence/` and the release and deploy smokes, which now send `curl/<version> anc-release-smoke/1.0` so markdown routing for `curl/` holds (KTD9, U1); the URL inventory holds only build-emitted URLs and leaves Worker-rendered board rows to postflight's `gate_sitemap` (KTD12, U3). Every P2 applied: the fix-page section order with `goal` as The fix's lead sentence (U6, AE3); build errors that name the file, value and edit (KTD2, U6, U8); a prompt-fit failure that lists every overrun (U7); the pass-rate script's 202 and 404 handling and its feature-branch PR before each release (KTD11, U14); the remediation cache rule keyed on `contract_fingerprint` (System-Wide Impact); the built twins linted by their own pre-push step, outside `prose-check.sh`'s patched exclusion block, plus a full-scope gate run (KTD13, U5); the authoring spec in `remediation.yaml`'s header (U6); the guide H1 generated from `guides.yaml` (U8); the slot preview command (Verification Contract). Every P3 applied except the `--check` exit-code list, which cites the CLI's own table instead of the site script's codes. Owner questions answered from evidence: OQ2, OQ3, OQ6, OQ7 and OQ8 as applied above; OQ4 keeps `content/principles/` outside the gate, because R14 forbids rewording requirement lines to satisfy a lint, and U13 runs Vale on those pages; OQ5 by the slot rule that a slot never stops another slot's server; OQ1 (persona) changes nothing.
- 2026-12-13: /plan-eng-review round 1 started on 7fae1ec8.
- 2026-12-13: /plan-eng-review round 1 ended on a7614853: approve with changes, no P0, 1 P1, 7 P2, 7 P3, 6 owner questions (Opus, `claude -p` from a clone, 654 s; no outside voice, which would send the plan to an external service). The P1 applied: the Verify section names `anc web <host> --check <id>` only while `ANC_WEB_RELEASED` is true, false today because no published `anc` has `web` (KTD7, U6). Every P2 applied: the self tokens become one table in `client-class.ts`, checked first, with `agent-web-audit/` added and the crawler-preset caveat on the page (KTD9, U1, U16); PR2 lands U7's keys before U6's rendering and PR3 commits guide stubs, so every commit builds (U6, U7, U8); the traffic page fails closed to an uncached line and its purge runs in its own try block (KTD10, U16); the pass-rate script polls 130 s on a 202, stops on any 3xx and reads `registry_outdated` (KTD11, U14); a check missing from the snapshot reads "not measured yet" (KTD11, U15); `build` versus `worker-record` is decided by the base commit's `dist/` (KTD12, U3). Every P3 applied: the window starts the day after the first recorded day, the `/mcp` outcome rule, HEAD, 304 and markdown test cases, `tests/regression.test.ts` in U10, `QUESTION_MAX` exported from `search-head.ts`, one rate formatter, and PR2 cut after the spec fold's U3. Owner questions 2 to 6 are answered by the fixes above. Question 1 (whether the global Googlebot User-Agent rule should carve out anc.dev's own resources) needs no answer for the plan: the repo's own scripts carry `anc-` tokens, and the page states that a declared crawler User-Agent is counted unverified; sent to agentnative-site-prime as information.
- 2026-12-13: /compound-engineering:ce-doc-review round 1 started on b80d8a85.
- 2026-12-13: /compound-engineering:ce-doc-review round 1 ended on 5b7f1f47: approve with changes, no P0, 1 P1, 8 P2, 9 P3, 5 owner questions (Opus, four reviewers: coherence, feasibility, scope-guardian, design-lens; `claude -p` from a clone, 564 s, 1,123 s of API time). The P1 applied: the homepage's CLI/Website toggle defaults to Website in `getSurface`, the audit form and the no-JS CSS, and the `#principles` link renders outside the panes, since copy alone would leave the CLI half showing (U11). Every P2 applied: the URL inventory resolves extensionless paths as the asset binding's `auto-trailing-slash` does (KTD12, U3); `ua-ban-probe.sh` keeps its stdlib User-Agents and stays counted (KTD9, U1); principle pages are read from `src/data/spec/principles/` after the spec fold (U5, U13); the empty-window message covers the partial deploy day (KTD10, U16); the Vale baseline goes in PR2's body, since `styles/site/README.md` is generated (U5); the full-scope gate's pass rule (Verification Contract); the header's primary action leads with auditing a site (U11); one current nav link on `/guides/cli` (U11). Every P3 applied: the exclusion node in the traffic diagram, U4's and U6's dependencies, the search-fix plan named, the open blocker, KTD14's order, the unit table's column name, the narrow-desktop header check, U9 settling topics, and the 30-request floor labelled as a default. While verifying, found that the spec fold's U3 retires `sync-prose-tooling.sh`, so KTD13 now keeps the twin lint out of `prose-check.sh` because that script leaves `dist/` out by design. Owner questions answered from evidence: the 30-request floor stays as the planner's default, open to Brett's override (Key Decisions); requirement lines kept verbatim under R14 are exempt from the Success Criterion; R14's spec is the one `AGENTS.md` names, `src/data/spec/principles/` after the spec fold (Brett, 2026-12-12: the spec stays frozen at 0.8.0 there); U9 may merge, split or rename topics under KTD2 (R12 covers topics); the header leads web-first under R5, with the install pill's place settled in the `/impeccable` pass.
- 2026-12-13: Brett's answers, relayed by agentnative-site-prime, folded in by openseo-exploration: the header's "Audit your site" is his decision (Key Decisions, U11), and the traffic page's floor is 15 requests per resource kind, "start with 15" (Key Decisions, KTD10, U16). Next step: wait for the site release before any slot builds PR1. No review round: two settled values.
- 2026-12-14: PR1 (#677): /compound-engineering:ce-code-review round 1 started on ed2d2d2a.
- 2026-12-14: PR1 (#677): security audit round 1 (Opus, plain prompt) started on ed2d2d2a.
- 2026-12-14: PR1 (#677): security audit round 1 ended on ed2d2d2a: no P0 or P1, 1 P2 (the agent-resource write shares the object that holds the audit-email cap and the digest counts), 3 P3 (90-day cut keeps one day more than stated; a requester can raise or hide its own counts; self tokens match anywhere in the string) (Opus, `claude -p` from a clone, 134 s).
- 2026-12-14: PR1 (#677): /compound-engineering:ce-code-review round 1 ended on 2a3313e4: ready to merge, no P0 or P1, 1 P3 applied (`postflight.sh` ended a run when curl reported no version) (Opus, light single-pass, `claude -p` from a clone, 253 s). Departure from KTD8's wording, from the security audit's P2: the agent-resource counts live in a second named instance, `agent-resource`, of the `ViewTally` class rather than in the `tally` instance, with no binding or migration. The audit's 90-day P3 is applied too, and its other two P3 are accepted.
- 2026-12-16: reconciled with what landed on `dev` since 2026-12-13, by openseo-exploration at Brett's request. The spec fold's U3 landed in #693, so its wait, stop condition and dependency lines go and U5 may change `styles/brand/`. The web-first PRs did part of U11: #714 made the website lane the default, #712 moved the identity strings and `/llms.txt`'s scorecard order, and #715 redrew the social card, so U11 keeps the homepage copy, the header's "Audit your site", the Guides and "CLI standard" nav, the `#principles` link, the principle breadcrumbs and `HOME_HEAD_TITLE` and `SITE_TAGLINE` (KTD15). U10's last section is `CLI scorecards`, after #712. U8 passes each guide's lane to #711's Ask an AI block. U12 adds `/support` and keeps `/terms` out, and keeps #698's and #716's copy. KTD8 names #677's `agent-resource` instance and `readResources`, and U16 launches with the days counted since PR1's release on 2026-12-14. No review round: the changes record merged work and narrow units; the one addition is U8's lane line, which keeps #711's block right on guide pages, as the fix pages pass `lane: 'web'` today.
- 2026-12-17: PR2 (#727): /compound-engineering:ce-code-review round 1 started on 75430cad.
- 2026-12-17: PR2 (#727): /devex-review round 1 started on 75430cad.
- 2026-12-17: PR2 (#727): /devex-review round 1 ended on 75430cad: ship with fixes, no P0 or P1, 4 P2 and 9 P3; fixed in 5e2e8deb, except one P3 kept (the new error form is the plan's) and one that predates the branch (Opus, `claude -p` from a clone).
- 2026-12-17: PR2 (#727): /compound-engineering:ce-code-review round 1 ended on 75430cad: ready with fixes, no P0 or P1, 3 P2 and 5 P3, all fixed in 8d08528d; no second round (Opus, `claude -p` from a clone).
- 2026-12-17: PR3 (#730): /compound-engineering:ce-code-review round 1 started on c0d0ea1b.
- 2026-12-17: PR3 (#730): /devex-review round 1 started on c0d0ea1b.
- 2026-12-17: PR3 (#730): /devex-review round 1 ended on c0d0ea1b: approve, no P0 or P1, 5 P2 and 6 P3; fixed in 491e5218, except one P3 kept (the registry validator reports the first defect it finds) and one dead-link check across the guides that needs a site-wide check and is out of scope (Opus, `claude -p` from a clone).
- 2026-12-17: PR3 (#730): /compound-engineering:ce-code-review round 1 ended on c0d0ea1b: ready with fixes, no P0 or P1, 11 P2 and 10 P3; fixed in 904178de and 836f3f8b, except the `DESIGN.md` items (outside this PR's scope, a scope grant is requested), a `/methodology#audit-profiles` link and three `AGENTS.md` lines that predate the branch; no second round (Opus, `claude -p` from a clone).
- 2026-12-17: PR4 (#734): /compound-engineering:ce-code-review round 1 started on 2454c800.
- 2026-12-17: PR4 (#734): /devex-review round 1 started on 2454c800.
- 2026-12-17: PR4 (#734): /devex-review round 1 ended on 7dbd2fce: ship with fixes, no P0 or P1, 6 P2 and 5 P3; fixed in 814bc4a7 and e62e4366, except a pass-rate box in `RELEASES-PREFLIGHT.md` (outside this PR's scope, a scope grant is requested) (Opus, `claude -p` from a clone, 336 s).
- 2026-12-17: PR4 (#734): /compound-engineering:ce-code-review round 1 ended on 7dbd2fce: ready with fixes, 1 P1, 5 P2 and 2 P3; fixed in 31bfb228, 1937a738 and 6d968a42, except the P1 (the traffic shares let a reader narrow a request total; whole percents and the 15-request floor are kept and the code comment corrected, held for Brett) and the `/agent-traffic` sitemap date (held for Brett); no second round (Opus, `claude -p` from a clone, 935 s).
- 2026-12-17: #735 (stacked on PR4): /compound-engineering:ce-code-review round 1 started on c599bb41.
- 2026-12-17: #735 (stacked on PR4): /compound-engineering:ce-code-review round 1 ended on c599bb41: ready with fixes, no P0 or P1, 3 P2 and 6 P3; fixed in 7d010065, 2fb41e6a and 17922048, except the same-day rule for the pass-rate box (kept; a read taken before UTC midnight is refreshed again, a GET-only rerun) and two P3 outside the diff, the `/pass-rates` and `/agent-traffic` date rows and a missing `changelog-sections` row in the preflight table; no second round (Opus, `claude -p` from a clone).
