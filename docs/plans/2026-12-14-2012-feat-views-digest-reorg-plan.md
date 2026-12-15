---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "Daily operator email reorganized by type, with each audit's surface and links, a summary, and agent-resource totals - Plan"
type: feat
status: active
date: 2026-12-14
topic: views-digest-reorg
---

# Daily operator email reorganized by type, with each audit's surface and links, a summary, and agent-resource totals - Plan

## Goal Capsule

- **Objective:** each morning the operator reads the previous UTC day on anc.dev from one email. It opens with the day's key numbers. Then come the audits visitors started, grouped by kind, each saying whether it came through the web app, the API or MCP, with links to its scorecard and to the site or source it audited. Then the answered requests, the scorecard views and the agent-resource requests.
- **Means:** the notice claim also records each started audit as a two-day tally row (KTD2). A request's fetch metadata tells the web app from the API (KTD1). The digest reads both `ViewTally` instances and the stored scorecard records, then renders summary-first sections (KTD3 to KTD6). The per-audit email keeps its place and cap and gets a small cleanup (R16 to R20).
- **Authority:** Brett's request of 2026-12-14, quoted in § Problem Frame, and his answers of the same day, recorded on § Key Decisions and KTD1, are the product contract. R1 to R20 carry it. Decisions Brett made on 2026-12-10 in `docs/plans/2026-12-10-0337-feat-operator-audit-and-views-email-plan.md` stand unless an answer here names them. KTDs bind mechanism; units override neither.
- **Execution profile:** one PR, cut from `dev` and targeting it, shipped to `main` through a `release/*` branch per `RELEASES.md`.
- **Stop conditions:**
  - A stored row, email, or log record would carry a client IP, a User-Agent, a session id, a `cf-ray`, a location field, or the text of any request header (R13): stop and remove it.
  - The digest would need a Cloudflare API token inside the Worker: stop and take it to Brett (his 2026-12-10 answer, OQ4 of the predecessor plan).
  - The PR would store a count or send email content that `content/privacy.md` does not describe once the PR lands (R12): stop.
  - The work would change what `resourceTally(env)` or `readResources(from, to, now)` take or return (R15): stop and report to agentnative-site-prime, because the content overhaul's agent-traffic page reads both.
  - A rescore, the og curated pass, the release smoke, or a staging run would add an audit row: stop.
- **Who finishes:** a site slot builds the PR with `ce-work`, runs its reviews, and reports to agentnative-site-prime. Brett approves the merge and the release.

---

## Product Contract

### Summary

The daily operator email gets a summary block at the top and sections grouped by type. Each audit a visitor started gets its own line saying how it was submitted (web app, API or MCP), with links to its scorecard and to the site, repository or package page it audited. The email also carries the day's agent-resource request totals by resource kind and client class. The per-audit emails stay, with five small cleanups.

### Problem Frame

Brett asked on 2026-12-14: "daily email also needs re-org. please cohort by type. indicate if submitted via webapp, api, mcp. link to the scorecard. link to the website, gh, pm etc we installed a cli from. exec summary at the top of the daily with relevant metrics". He also asked for each day's agent-resource totals, the per-day counts #677 added.

Today's digest (`src/worker/telemetry/views-digest.ts`) opens with a list of every viewed scorecard, one line each, before any audit information. It reports audits only as two totals: how many audit emails went out, and how many requests were answered from an existing scorecard, split by lane and by `form` or `mcp`. It names no audit, links nothing, and leaves out the agent-resource counts. The per-audit emails name each audit, but only up to the daily cap of 100, and they cannot say whether a `POST /api/score` came from the site's own page or from another client, because the site records both as `form`.

### Requirements

**Summary and layout**

- R1. The email opens with a summary of the previous UTC day, one line each for: audits started, answers from an existing scorecard, scorecard views, agent-resource requests, and audit emails.
- R2. The subject reads `anc.dev daily <day>: <n> audits, <n> answers, <n> views, <n> agent requests`.
- R3. After the summary, sections follow by type: website audits, CLI audits, answers from an existing scorecard, website scorecard views, CLI scorecard views, agent-resource requests, then the site walks.

**Audits**

- R4. Every audit a visitor started that day appears in its type's section, once per target, surface and result with its count. That includes the audits the daily audit-email cap left unemailed.
- R5. Each audit line says how the audit was submitted: webapp, API or MCP.
- R6. Each audit line links its scorecard when the run saved one.
- R7. Each audit line links what was audited. A website audit links the site. A CLI branch audit (`owner/repo@branch`) links the GitHub repository its target names. Any other CLI audit links the repository, homepage or package page the tool's scorecard page links, and nothing when that page links nothing.
- R8. Answers from an existing scorecard are counted per type and surface (webapp, API, MCP) and never name a target.

**Views and agent resources**

- R9. Each viewed scorecard keeps its line with its count per client class and gains its scorecard link.
- R10. The agent-resource section gives the day's requests per resource kind, each with its count per client class.

**What stays**

- R11. Each audit a visitor starts still sends its own email up to the daily cap of 100. Its subject tag and surface line say webapp, API or MCP, where they said form or MCP.
- R12. `content/privacy.md` describes every stored count and the digest's contents in the same PR that ships them.
- R13. No stored row, email, or log record carries a client IP, a User-Agent, a session id, a `cf-ray`, a location field, or the text of a request header.
- R14. Only production sends. Other environments write only the `notify.views-digest` record. A tally that cannot be read still sends the short failure email on production.
- R15. `resourceTally(env)` and `readResources(from, to, now)` keep what they take and return.

**Per-audit email cleanup** (each item stands alone; Brett confirmed all five on 2026-12-15)

- R16. One `result:` line carries the run's result label (KTD2) in place of the separate `result:` and `outcome:` lines.
- R17. The `kind:` line folds into the target line: `target: example.com (website)`.
- R18. The `score:` line appears only when the run has a score, and the `declared client:` line only when the client declared a name.
- R19. A `site:` or `source:` line links what was audited: the link the digest prints for that audit (R7).
- R20. The `finished:` time drops its milliseconds.

### Key Decisions

- **Each started audit is kept as a two-day tally row, written with the notice claim, and `/privacy` says so in the same PR.** No store the digest can read holds an audit's target and surface (§ Digest data source). (session-settled: user-approved, chosen over cutting the per-audit list and over an API token that reads Workers Logs: the row follows the existing tally pattern, needs no credential, and keeps two days.) Governs R4 to R7, R12.
- **No Cloudflare API token in the Worker.** Brett chose the `ViewTally` Durable Object over reading Workers Logs on 2026-12-10 (predecessor plan, OQ4), so the digest does not query logs or Analytics Engine. Governs R4.
- **Answer counts keep their closed key.** Brett chose lane and surface labels over a count per target on 2026-12-10 (predecessor plan, OQ8). The surface label set grows from two to three; the key still holds no target. Governs R8.
- **The three surfaces are webapp, API and MCP**, Brett's words. The web app covers the audit form, the progress page and WebMCP, which drives the same form (`src/client/webmcp-lib.ts`); Brett confirmed on 2026-12-14 that WebMCP counts as webapp. Governs R5, R8, R11.
- **A viewed scorecard's line links the scorecard and nothing else.** A source link on every CLI view line would cost a stored-record read per viewed scorecard (up to about 1,400 views a day across a few hundred targets), and the request ties the source link to the CLIs "we installed". Governs R9.
- **The per-audit emails stay as they are, cap included, with a small cleanup.** In Brett's words: "keep them as tgey are but clean them up a bit". He named no change, so R16 to R20 are the planner's proposals, each small and separable, and Brett confirmed all five on 2026-12-15. (session-settled: user-directed, chosen over dropping them for the digest and over keeping them only for failed runs.) Governs R11, R16 to R20.
- **The summary's five lines, no day-over-day change, and the new subject.** (session-settled: user-approved, chosen over adding or dropping lines and over keeping the old subject.) Governs R1, R2.

### Acceptance Examples

- AE1. **Covers R4, R5, R6, R7.** Given a visitor on the audit page who audits `cargo install grex` (a tool not in `registry.yaml`) and gets a saved fresh scorecard, the next digest lists, under CLI audits, `grex` with webapp, its result, `https://anc.dev/score/grex`, and the crates.io page the stored record's install names. A curated tool's install command, such as `cargo install ripgrep`, is answered from the registry without starting an audit (`lookupRegistry`'s install-command branch in `src/worker/score/registry-lookup.ts`), so it counts as an answer (R8) and lists no audit line.
- AE2. **Covers R5, R7.** Given an MCP client whose `score_cli` call audits a branch target `owner/tool@main`, the line says MCP and links `https://github.com/owner/tool`.
- AE3. **Covers R4, R1.** Given 150 visitor audits in one UTC day, the digest lists all 150 across the two audit sections, and the summary says 100 audit emails sent and 50 audits not emailed.
- AE4. **Covers R6.** Given a website audit that ended `error: unreachable`, its line shows the outcome and the site link and no scorecard link.
- AE5. **Covers R8, R5.** Given `curl -X POST https://anc.dev/api/score` with a cached target and no browser headers, the answer counts under API. Given the progress page's tokenless probe for the same target, it counts under webapp.
- AE6. **Covers R10, R14.** Given an agent-resource instance that cannot be read, the digest still sends, with one line saying the agent-resource counts could not be read, and its record says `resources: unavailable`.
- AE7. **Covers R16 to R20.** The per-audit email for AE1, before and after:

  ```text
  target: cargo install grex                 target: cargo install grex (CLI)
  kind: CLI                                  result: fresh
  score: 92%                                 score: 92%
  result: fresh, saved                       surface: webapp (POST /api/score)
  outcome: complete                          client: browser
  surface: audit form (POST /api/score)      scorecard: https://anc.dev/score/grex
  client: browser                            source: https://crates.io/crates/grex
  declared client: not declared              finished: 2026-12-14T18:48:44Z
  scorecard: https://anc.dev/score/grex      3 of 100 audit emails today (UTC)
  finished: 2026-12-14T18:48:44.123Z         environment: production
  3 of 100 audit emails today (UTC)
  environment: production
  ```

### Scope Boundaries

- The per-audit email changes only as R11 and R16 to R20 say. Its subject shape, its target text, its client line, the day-count line, the cap, and the cap-reached email stay.
- The email stays plain text (KTD7).
- No day-over-day change: the tally keeps two days, so the 06:00 read has no earlier day to compare.
- Agent names are not listed; the agent-resource section stops at kind and client class (R10).

#### Considered and not built

- **A cap on the number of audit lines.** Volume is a handful of form audits a day, and the current digest already lists every viewed scorecard uncapped. A failed source lookup degrades only its own line (KTD3). Evidence that would change this: a day with more audit lines than an email can carry.
- **Showing the release day's `form` answers.** Answers counted before the release are stored under `form`, which the new closed set does not read, so the first digest after the release under-counts that day's answers. The tally keeps two days, so the gap ends on its own the next morning. The same morning's audit count runs short of its audit-email count, because runs claimed before the release wrote a `notice` row and no `audit` row.
- **Resisting a forged `Sec-Fetch-Site` or `Origin`.** A client that sends them relabels only its own request in an operator count; nothing is gated on the label.

---

## Planning Contract

### Digest data source

R4 to R7 need each audit's target, surface and result kept from the run's end until the 06:00 UTC read. Where that exists today:

| Source | Holds target | Holds surface | Readable by the cron without a credential | Why not alone |
| --- | --- | --- | --- | --- |
| `ViewTally` `tally` table | views only | answers only, as `form` or `mcp` | yes | the `notice` row has no labels; answers never carry a target (OQ8) |
| `SCORE_TELEMETRY` (`anc_live_score_prod`) | CLI tool name | no | no: Account Analytics Read token | CLI lane only |
| `notify.audit-run`, `web-audit.run` in Workers Logs | yes | `form`, `score_cli`, `audit_website` | no: account-wide Observability token | Brett ruled the token out (OQ4) |
| Stored scorecards in `SCORE_CACHE` | yes | no | yes | the rescore and listing patches rewrite web records, so "written yesterday" is not "audited by a visitor yesterday" |
| Per-audit emails | yes | `form` or MCP | no | in the operator's mailbox, capped at 100 a day |

So the digest takes the audit list from a new `tally` row (KTD2) and the source links from the stored scorecards (KTD3).

### Key Technical Decisions

- KTD1. **Webapp or API comes from the request's fetch metadata.**
  - A `POST /api/score` is `webapp` when it carries `Sec-Fetch-Site: same-origin`, or an `Origin` equal to the request URL's origin; otherwise it is `api`.
  - The audit page and the progress page post with `fetch` from the site's own origin (`src/client/scoring.ts`), and browsers send `Origin` on every `fetch` POST and `Sec-Fetch-Site` from Chrome 76, Firefox 90 and Safari 16.4. A script sends neither unless it writes them itself.
  - `classifyGatewayRequest` returns a non-GET request untouched (`src/worker/accept.ts`), so both headers reach the handler.
  - One function owns the rule, and the three `/api/score` sites call it: `countStoredAnswer`, `attach` and `noticeRun` in `src/worker/audit/api.ts`.
  - Only the label is kept. `AnswerSurface` becomes `'webapp' | 'api' | 'mcp'`; `AuditNotice.surface` replaces `'form'` with `'webapp'` and `'api'`.
  - Rejected: the Turnstile token, because the progress page's probe is tokenless (`buildProbeBody` in `src/client/audit-stash.ts`). The session cookie, because admission mints it only after siteverify, so a first cached answer has none, and a script can replay it. The client class `browser`, which rests on the User-Agent alone.
  - (session-settled: user-approved, chosen over the client class `browser`: fetch metadata says which page sent the request, where the User-Agent names only the software.)
- KTD2. **The notice claim also records the audit.**
  - `claimAuditNotice` takes the audit's lane, surface, target and result and writes an `audit` row beside the `notice` row in the same storage transaction, so the listed audits are exactly the runs the notice counts: production, not the release smoke, `EMAIL` bound, the tally reachable.
  - A row is a UTC day, `audit`, the target, and the closed lane, surface and result labels, with a count; the two-day retention and pruning are the table's own.
  - The surface label maps `webapp` and `api` through, and `score_cli` and `audit_website` to `mcp`.
  - The target is the scorecard's target when the run saved one: the complete envelope's own `target` field, the value its `scorecard_url` is built from (`urlsFor` in `src/shared/audit-envelope.ts`), so `cargo install grex` lists as `grex`. Otherwise it is the target the notice names, passed through `oneLine` and cut to `TARGET_MAX_LENGTH` (128). `score_cli` falls back to the raw argument when `normalizeTarget` refuses it (`inFlightKey` in `src/worker/mcp/tools/scorecard-audit.ts`), so the cut is what bounds a stored row.
  - The result is one closed label from the terminal event the notice already reads: `fresh` or `cached` for a complete run with a scorecard URL, `unsaved` for a complete run without one, `incomplete`, or `bounce:<code>` or `error:<code>`, each with a code from the closed audit error code set. A `bounce` terminal is how the CLI lane ends a run it could not resolve, install or gate (`src/worker/score/core.ts`), so it is the common CLI failure and has its own label. Lane, surface and result share the row's `detail` column, joined by a separator no label contains (the result itself holds a `:`), and `read` drops a row whose parts do not parse into the closed sets. One function renders a result label for both emails, so the stored `error:unreachable` reads `error: unreachable` and `bounce:chain_no_resolve` reads `bounce: chain_no_resolve` in the digest line and the per-audit `result:` line alike.
  - Rejected: a second Durable Object call, which could disagree with the notice count; recording at run start, which would list runs that never finish.
- KTD3. **Source links are worked out at digest time from what is already stored, through the scorecard page's own `toolLink`** (`src/shared/scorecard-format.mjs`).
  - Website: `https://<host>` from the target; no read.
  - CLI branch target `owner/repo@branch`: the repository, from the target; no read.
  - CLI target that resolves to a curated tool (`resolveCuratedSlug` over `loadRegistryIndex` in `src/worker/score/registry-lookup.ts`): the entry's `repo` or `url`, as the curated page links it. This is checked before the stored record, so a run that lands on a curated page such as `/score/ripgrep` links `https://github.com/BurntSushi/ripgrep`, not a package page.
  - Any other CLI target with a `fresh` or `cached` result: the `install` of the `SCORE_CACHE` record at `keyFor(target, SPEC_VERSION)` (`src/worker/score/cache.ts`), read through `cache.get`.
  - A missing record, a failed read, or a record without `install` prints the line without a source link.
  - The per-audit email's `site:` or `source:` line (R19) calls the same lookup at notice time.
  - Rejected: storing the source in the tally row, which adds a stored field and copies the scorecard record.
- KTD4. **Scorecard links are `CANONICAL_SITE_URL` plus `scorePath(target)`,** built for an audit only when its result is `fresh` or `cached`, and for every viewed scorecard. `scorePath` throws on a target the result route would not read back, so such a line prints no scorecard link rather than failing the digest.
- KTD5. **A view's type comes from `laneOf(target)`** (`src/shared/audit-routes.ts`), the classifier that routes `/score/<target>`. A view target `laneOf` rejects (`splitRepresentation` does not apply `TARGET_MAX_LENGTH`) lists under CLI views, so no counted view drops out of the email.
- KTD6. **The agent-resource section reads `resourceTally(env)` with `readResources(day, day, now)` and sums `count` over `agent` per kind and client class.** That read is separate from the tally read: when it fails, the email carries one line saying so and the record says `resources: unavailable`. The tally read's failure path stays as it is (R14).
- KTD7. **The email stays plain text, with links as bare URLs on the item's line.** `sendOperatorEmail` sends `text` only, and mail clients link bare URLs. Rejected: an HTML part, a second rendering to build and test for no requested gain. A target whose run saved no scorecard is the text the visitor typed, so a digest line prints it as a JSON string, where no part of it can read as a count, label or link of the line.
- KTD8. **The `notify.views-digest` record adds `audits`, `agent_requests` and `resources` (`ok` or `unavailable`)** and keeps every field it has, so existing queries keep working.
- KTD9. **The digest module splits by job.** The run (reads, record, send), the email rendering (pure, from a summary), and the source lookup each get their own module, because the reorganized digest would put all three past the 200-line trigger in one file.

### High-Level Technical Design

```mermaid
flowchart TB
  RUN[Run ends at a run-end site] --> N[sendAuditNotice]
  N -->|production, not the smoke, EMAIL bound| C[ViewTally tally: claim writes notice row and audit row]
  A[Answer from registry, cache or attach] --> S{Surface}
  S -->|POST /api/score| K[KTD1: webapp or api]
  S -->|MCP tool| M[mcp]
  K & M --> AC[ViewTally tally: answer row]
  V[Scorecard view] --> VR[ViewTally tally: view row]
  R[Agent-resource request] --> RR[ViewTally agent-resource: resource row]
  CRON[06:00 UTC tick] --> D[Digest]
  D --> T1[read tally for the day]
  D --> T2[readResources day..day]
  D --> L[source links: target, registry index, SCORE_CACHE record]
  T1 & T2 & L --> E[render summary, then sections by type]
  E -->|production| SEND[sendOperatorEmail]
  E --> REC[notify.views-digest record]
```

The email's shape, illustrative:

```text
Subject: anc.dev daily 2026-12-13: 9 audits, 31 answers, 412 views, 2318 agent requests

anc.dev on 2026-12-13 (UTC)
Audits: 9 (website 6: webapp 4, API 0, MCP 2; CLI 3: webapp 2, API 0, MCP 1); 7 saved, 1 incomplete, 1 failed
Answered from an existing scorecard: 31 (website: webapp 12, API 3, MCP 5; CLI: webapp 6, API 2, MCP 3)
Scorecard views: 412 across 96 scorecards (browser 120, ai-fetcher 41, ai-crawler 150, search-crawler 80, cli-client 15, unknown 6)
Agent-resource requests: 2318 (llms-txt 210, llms-full 35, twin 1890, server-card 48, mcp 135)
Audit emails: 9 sent, 0 audits not emailed

Website audits
example.com: 2 (webapp, fresh) https://anc.dev/score/example.com site https://example.com
docs.example.org: 1 (MCP, error: unreachable) site https://docs.example.org

CLI audits
grex: 1 (webapp, fresh) https://anc.dev/score/grex source https://crates.io/crates/grex
owner/tool@main: 1 (MCP, fresh) https://anc.dev/score/owner/tool@main source https://github.com/owner/tool

Answered from an existing scorecard
website: webapp 12, API 3, MCP 5
CLI: webapp 6, API 2, MCP 3

Website scorecard views
anc.dev: 40 (browser 10, ai-fetcher 5, ai-crawler 20, search-crawler 4, cli-client 1, unknown 0) https://anc.dev/score/anc.dev

CLI scorecard views
ripgrep: 33 (browser 12, ai-fetcher 3, ai-crawler 15, search-crawler 3, cli-client 0, unknown 0) https://anc.dev/score/ripgrep

Agent-resource requests
twin: 1890 (browser 0, ai-fetcher 300, ai-crawler 1200, search-crawler 350, cli-client 30, unknown 10)

Site walks, not counted as views:
anc-sitemap-walk: 1
search-presence: 0

environment: production
```

### Privacy page text

U5 makes these edits to `content/privacy.md`.

§ What the site derives from a visit, the first bullet:

> - the path requested and the surface that served it (HTML page, markdown twin, or [MCP](/mcp-docs)), and for an audit request, whether it came from the site's own audit page or from another client

§ How long records are kept, the View tally bullet:

> - **View tally, 2 days.** Counts for the current and previous day (UTC), kept only to build the operator's daily summary and to hold the audit emails to their daily limit: each audit a visitor started, per target (the audited site or tool, or the text typed when no scorecard was saved, cut to 128 characters), kind of audit, surface (the site's audit page, its HTTP API, or MCP) and result; how many audits the day has counted against the audit-email limit; scorecard page views per scorecard and client class; audit requests answered from an existing scorecard, per kind of audit and surface; and scorecard requests per site sitemap check. Older counts are deleted at the next count or the next daily summary, whichever comes first.

§ Email to the operator, the audit-email sentence: "It names the audited site or tool, its score," becomes "It names the audited site or tool, with links to its scorecard and to the site or the tool's source, its score,", and "whether it came from the site's audit form or from the MCP server" becomes "whether it came from the site's audit page, its HTTP API, or the MCP server". The daily-summary sentence becomes:

> A daily summary opens with the previous day's totals. It then lists each audit a visitor started, with the audited site or tool, its kind, the surface it came through, its result, and links to its scorecard and to the site or the tool's source; the audit requests answered from an existing scorecard without a new audit, which send no email, per kind of audit and surface; the scorecard page views per scorecard and client class, each with a link to the scorecard; the requests for the agent-facing resources per resource and client class; and the scorecard requests made by the site's own sitemap checks, which name themselves in their User-Agent and are counted apart from views.

### Assumptions

- Audit volume stays near today's: a handful of form audits a day and an unmeasured MCP share, against the 100-email cap the predecessor plan sized at about 25 times the sampled form volume.
- No request for the agent-facing resources or the digest reads exceeds the cron invocation's subrequest budget: the source lookup makes at most one R2 read per listed CLI audit, plus one registry asset fetch.

### Risks

| Risk | Mitigation |
| --- | --- |
| A burst of visitor audits makes the source lookup run past the subrequest budget | Each lookup fails on its own line (KTD3); the email still sends |
| The `ViewTally` row shape changes under a live object | The `tally` table's columns stay; `audit` is a new value of `kind`, and old rows age out within two days |
| A browser that sends neither `Sec-Fetch-Site` nor `Origin` reads as API | Every browser that runs the site's module scripts sends `Origin` on a `fetch` POST |

---

## Implementation Units

### U1. Tell the web app from the API on `POST /api/score`

**Goal:** answers and audit notices from `POST /api/score` carry `webapp` or `api` in place of `form`.

**Requirements:** R5, R8, R11, R13.

**Dependencies:** none.

**Files:**

- `src/worker/audit/form-surface.ts` (new): the KTD1 rule.
- `src/worker/audit/api.ts`: `countStoredAnswer`, `attach` and `noticeRun` pass the derived surface.
- `src/worker/telemetry/view-tally.ts`: `AnswerSurface`.
- `src/worker/audit/notice.ts`: `AuditNotice.surface`, the surface line and the subject tag.
- `tests/audit-form-surface.test.ts` (new): the rule over header combinations; it cannot see whether a real browser sends them.
- `tests/audit-api.test.ts` § answers counted for the digest and the relay notice assertion (`surface: audit form (POST /api/score)`), `tests/audit-notice.test.ts`: the labels reaching the tally and the notice.
- `tests/e2e/web-audit.e2e.ts`: the real browser's `POST /api/score` from the audit page, which the suite already waits for, carries the headers the rule reads. Its `web-audit` and `web-audit-webkit` projects run it in Chromium and WebKit, against staging on the deep check and against a local `bun run dev` in § Verification Contract's browser gate, so this is the check that a browser sends them.

**Approach:**

1. Add the rule as one exported function over the request's headers and URL (KTD1).
2. Thread its result through the three `/api/score` sites; the MCP tools keep passing `mcp`.
3. In the notice, the surface line reads `webapp (POST /api/score)` or `API (POST /api/score)` where it read `audit form (POST /api/score)`, and `MCP score_cli` or `MCP audit_website` as now; the subject tag reads `webapp` or `API` where it read `form` (R11).

**Patterns to follow:** `isGetOrHead` in `src/worker/accept.ts` for a small exported request predicate; the existing `ANSWER_LABELS` table for closed label sets.

**Test scenarios:**

- `Sec-Fetch-Site: same-origin` with no `Origin` gives `webapp`.
- `Origin: https://anc.dev` on a request to `https://anc.dev/api/score` with no `Sec-Fetch-Site` gives `webapp`.
- `Sec-Fetch-Site: cross-site` with `Origin: https://evil.example` gives `api`.
- No fetch metadata and no `Origin`, as `curl` sends, gives `api`.
- `Origin: https://anc.dev` on a request to the staging host gives `api`, since only the request's own origin counts.
- A cached answer through the relay with browser headers adds one answer under `webapp`; the same without them adds one under `api`. Covers AE5.
- An attach through the relay counts under the surface its own request carries.
- A notice for a webapp run says `surface: webapp (POST /api/score)` and tags the subject `webapp`; an API run says `surface: API (POST /api/score)` and tags `API`.
- In the e2e suite, in a test whose title contains `fetch metadata`, the audit page's `POST /api/score` request, read with `request.allHeaders()`, carries an `origin` equal to the page's origin, and the rule applied to those headers gives `webapp`, in both browser projects.

**Verification:** no `'form'` surface value remains in Worker code, and the answer and notice tests pass with the three labels.

### U2. Record each started audit in the tally

**Goal:** the `tally` instance holds, for the current and previous UTC day, a count per started audit's target, lane, surface and result.

**Requirements:** R4, R13.

**Dependencies:** U1, for the surface labels.

**Files:**

- `src/worker/telemetry/view-tally.ts`: `claimAuditNotice` takes the audit; `read` returns `audits`; the header's row list gains `audit`.
- `src/worker/audit/notice.ts`: derives the row's target and result label and passes them to the claim.
- `tests/view-tally.test.ts`, `tests/audit-notice.test.ts`, `tests/helpers/view-tally-state.ts`.

**Approach:**

1. Extend the claim to write the `audit` row and the `notice` row with no await between them, so both land in one storage transaction and the returned count is unchanged (KTD2).
2. Add the result-label function beside `freshness` and `runOutcome` in `notice.ts`, and take the target from the envelope's `target` when `scorecard_url` is set (KTD2).
3. Return `audits` from `read` with the labels parsed back into their closed types.

**Patterns to follow:** `addCachedAnswer` and its `answer` row for a labeled count; the existing `add` helper's single-transaction note.

**Test scenarios:**

- A saved fresh CLI run from `cargo install grex` claims and stores one `audit` row under `grex`, `cli`, `webapp`, `fresh`.
- Two runs of the same target, surface and result add to one row with count 2.
- A run past the cap still stores its row, and the claim still returns the day count including it. Covers AE3.
- A run that ended `error: unreachable` stores `error:unreachable` under the target as the request named it.
- A CLI run that ends in a `chain_no_resolve` bounce stores `bounce:chain_no_resolve`, and `read` returns it.
- A complete run with a null `scorecard_url` stores `unsaved`.
- A target carrying a control character is stored without it.
- A run whose request carried a User-Agent, an `Origin` and a `cf-connecting-ip` stores a row whose columns hold only the day, `audit`, the target and the closed labels; none of those header values appears in it (R13).
- Staging, the release smoke's client name and a missing `EMAIL` binding store no row, as they claim nothing.
- A row from two days back is gone after the next claim or read.

**Verification:** `read` for a day returns every claimed audit with its labels, and the notice tests show no change in which runs send.

### U3. Reorganize the digest

**Goal:** the digest sends the summary-first, type-grouped email of R1 to R10.

**Requirements:** R1 to R10, R14, R15.

**Dependencies:** U1, U2.

**Files:**

- `src/worker/telemetry/views-digest.ts`: the run, both reads, the record and the send.
- `src/worker/telemetry/digest-email.ts` (new): the subject and body from a summary.
- `src/worker/telemetry/audit-source.ts` (new): the KTD3 lookup.
- `tests/views-digest.test.ts`, `tests/telemetry-audit-source.test.ts` (new).
- `tests/helpers/view-tally-state.ts`: a namespace whose `agent-resource` instance fails while `tally` reads, for AE6; `unreachableTallyNamespace` fails both.

**Approach:**

1. Read the tally for the day as now, then the agent-resource rows through `readResources(day, day, now)` in their own `try` (KTD6).
2. Build one summary: audits by lane, surface and result, where the summary line's groups count `fresh` and `cached` as saved, `unsaved` as unsaved, `incomplete` as incomplete, and every `bounce` or `error` label as failed, a group with no runs left out; answers by lane and surface; views by type with their per-class counts; resource counts by kind and class; the audit-email numbers.
3. Resolve each audit's scorecard link (KTD4) and source link (KTD3) before rendering, so the renderer stays pure.
4. Render the summary block, then the R3 sections, with the KTD7 line shapes; order audits and views by count, then target.
5. Write the record with the KTD8 fields; keep the failure email and the environment gate (R14).
6. `ViewsDigestEnv` gains the `SCORE_CACHE` and `ASSETS` bindings the source lookup reads; `src/worker/index.ts` already passes the whole env.

**Patterns to follow:** the current `summarize` and `digestEmail` split; `scorecardLine`'s one-line-per-item shape; `toolLink` and `packagePageUrl` in `src/shared/scorecard-format.mjs` for source links.

**Test scenarios:**

- A day with audits, answers, views, walks and resource rows renders the summary block first, then the sections in R3 order, with exact expected text.
- The subject carries the day and the four totals.
- A CLI audit whose stored record names `cargo-binstall` and `grex` links `https://crates.io/crates/grex`. Covers AE1.
- A branch target links its GitHub repository with no read. Covers AE2.
- A curated tool links its registry `repo`, ahead of a stored record that names an `install`: an audit row under `ripgrep` links `https://github.com/BurntSushi/ripgrep`.
- A CLI audit whose record is missing, unreadable or without `install` prints no source link and the rest of the line.
- A website audit links `https://<host>`; an errored one has no scorecard link. Covers AE4.
- 150 claimed audits in a day are all listed, and the summary says 100 sent and 50 not emailed. Covers AE3.
- A view target `anc.dev` lands under website views and `ripgrep` under CLI views, each with its scorecard link.
- Resource rows for two agents under one kind and class are summed into one count.
- An agent-resource instance that throws still sends the email with the unavailable line and records `resources: unavailable`. Covers AE6.
- A day with nothing still sends a digest whose summary says 0 for each line.
- Staging records the totals and sends nothing; a tally that cannot be read sends the short failure email on production.

**Verification:** the digest tests pass with the new expected text, and `readResources` is called with the unchanged signature.

### U4. Clean up the per-audit email

**Goal:** the per-audit email carries R16 to R20, and nothing else about it changes.

**Requirements:** R11, R16 to R20.

**Dependencies:** U1 for the surface labels, U2 for the result label, U3 for the source lookup.

**Files:**

- `src/worker/audit/notice.ts`: `auditEmail`'s lines; `AuditNoticeEnv` gains the bindings the source lookup reads.
- `tests/audit-notice.test.ts`.

**Approach:**

1. Build the result line from the KTD2 label, the target line with the kind folded in, and the optional score and declared-client lines.
2. Resolve the site or source link through `src/worker/telemetry/audit-source.ts` before building the email, on the send branch only (day count within the cap), so a capped run makes no read; a failed lookup leaves the line out.
3. Format `finished` to whole seconds.

Each of R16 to R20 is its own small change inside `auditEmail`, so a cut at review removes one change and its test.

**Patterns to follow:** the existing `auditEmail` field-per-line shape and its `oneLine` scrubbing.

**Test scenarios:**

- The AE7 run produces the AE7 "after" body exactly. Covers AE7.
- A run that ended `error: unreachable` has `result: error: unreachable`, no `score:` line, and no scorecard line.
- An MCP run whose client declared `claude-code` keeps `declared client: "claude-code"`; one that declared nothing has no such line.
- A website run has `site: https://<host>`; a CLI run whose record has no `install` has no `source:` line.
- A source lookup that throws still sends the email without the line.
- `finished:` carries no fractional seconds.

**Verification:** the notice tests pass with the new body, and the subject, cap and cap-reached tests are unchanged.

### U5. Disclose and document

**Goal:** `/privacy` and the runbook describe what U1 to U4 store and send.

**Requirements:** R12.

**Dependencies:** U1 to U4, landing in the same PR.

**Files:**

- `content/privacy.md`: the three edits in § Privacy page text.
- `docs/runbooks/sitewide-analytics.md`: § Views digest describes the new layout, the `audit` row, the record's new fields and the `resources` outcome; § Agent-resource counts names the digest as a reader.
- `src/data/head-dates.json`, only if `bun test` reports the privacy page's title or description changed.

**Approach:** apply the § Privacy page text edits verbatim, then rewrite the runbook section to the present behavior.

**Test expectation:** none for prose; the build and the existing page tests cover rendering.

**Verification:** the built `/privacy` page and its markdown twin carry the new text.

---

## Verification Contract

| Gate | Command | Proves |
| --- | --- | --- |
| Build first | `bun run build` | `dist/` matches the branch before tests read it |
| Unit and integration tests | `bun test` | U1 to U4's scenarios, and that nothing else moved |
| Types | `bun run typecheck` | the surface and claim signature changes reach every caller |
| Lint | `bun run lint` | biome, markdownlint and knip, including the new modules' exports |
| Worker config | `bun run deploy:dryrun` | the Worker still bundles with the new modules |
| Browser fetch metadata | `ANC_STAGING_BASE_URL=http://localhost:8787 bun x playwright test --project=web-audit --project=web-audit-webkit -g 'fetch metadata'` under `bun run dev` | the audit page's real `POST /api/score` carries the headers KTD1 reads, in Chromium and WebKit; `bun test` does not run `*.e2e.ts`, and the deep check runs only after merge |
| Privacy page | `curl -H 'Accept: text/html' http://localhost:8787/privacy` and the `.md` twin under `bun run dev` | both representations carry the § Privacy page text |

No email is sent from a slot or from staging. The first production digest after the release is the end-to-end check (§ Operator steps).

## Definition of Done

- R1 to R20 hold, each covered by a U1 to U4 test scenario or by the U5 page check.
- Every gate in § Verification Contract passes on the PR head.
- No `'form'` surface value remains, and no code reads the old two-label answer set.
- No abandoned approach is left in the diff.
- The PR's reviews are done and their verdicts posted; Brett approves the merge.

## Open Questions

Brett answered the four questions sent through agentnative-site-prime on 2026-12-14; each answer sits on the Key Decision or KTD it settled. None is open:

- Q5 (settled). R16 to R20 are the planner's reading of "clean them up a bit". Brett confirmed all five on 2026-12-15, so nothing is cut.

## Operator steps

- After the release reaches `main`, read the next 06:00 UTC digest and check that it has the summary first, an audit section per type, links that open, and the agent-resource section.

## Review log

- 2026-12-14: plan written, with Brett's 2026-12-14 answers applied. `/plan-devex-review` is not run: the plan adds no command, flag, setup step or output that a developer or agent runs; the digest is an email the operator reads, and the `notify.views-digest` record only gains fields.
- 2026-12-14: `/plan-eng-review` round 1 started on `e81bcec`, run as its own `claude -p` process (Opus, effort high) from a throwaway clone.
- 2026-12-14: `/plan-eng-review` round 1 ended: no P0 or P1 findings; 3 P2 and 5 P3. Fixes applied to the plan: the AE1, AE7 and U2/U3 fixture moved from the curated `ripgrep` to `grex`; R7 names the branch repository link; KTD3 states the curated-entry precedence; KTD2 names the `detail` encoding and one result-label renderer; KTD5 places a view `laneOf` rejects; U1 adds a Playwright check of the browser's headers; U3 adds the half-failing namespace helper; U4 reads the source only on the send branch; the release-day audit gap is noted.
- 2026-12-14: `/compound-engineering:ce-doc-review` round 1 started on `74f23c7`, `mode:non-interactive`, run as its own `claude -p` process (Opus, effort high) from a throwaway clone.
- 2026-12-14: `/compound-engineering:ce-doc-review` round 1 ended: no P0 or P1 findings. The review applied 2 P2 fixes: a `bounce:<code>` result label, since a bounce is how most CLI runs fail, and a local Playwright gate that checks the browser fetch metadata. It left 4 P3 findings open, all applied by the author: Scope Boundaries now points at KTD7, KTD2 takes the stored target from the envelope's `target`, U3 says which result labels each summary group counts, and U2 tests that the audit row holds nothing beyond its columns (R13). Its cross-model pass did not run, because the reviewer would not send the plan to another provider without approval.
- 2026-12-15: `/compound-engineering:ce-code-review` round 1 started on `fd6d171` (PR 692), run as its own `claude -p` process (Opus, effort high) from a throwaway clone.
- 2026-12-15: `/compound-engineering:ce-code-review` round 1 ended on `27747a2`: no P0 or P1 findings; 1 P2, 1 P3 (advisory) and 2 testing gaps. R1 to R20 and U1 to U5 are met. Fixes: a digest test for cached, unsaved and incomplete audits (`da89c30`), a test that one CLI target on two surfaces reads its record once, the retired-label test renamed, and the runbook names the subject and summary when the agent-resource read fails (`dbd089f`). No second round, since one runs only for P0 or P1 fixes.
- 2026-12-15: security audit round 1 started on `fa0126d` (PR 692), a plain-prompt Opus session (effort high) run as its own `claude -p` process from a throwaway clone, under a 1200 s bound.
- 2026-12-15: security audit round 1 ended on `fa0126d`: no P0 or P1; 1 P2 and 2 P3 (both accepted by design). R13 holds. Fix: the digest prints the target of an audit that saved no scorecard as a quoted string, and the privacy page, the runbook and this plan say the typed text is kept (`5884a46`, `a95e352`). The per-audit email and a stored CLI target carrying only the install command's own tokens are follow-ups, listed under Not in scope. No second round, since one runs only for P0 or P1 fixes.
