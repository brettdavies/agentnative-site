---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "Operator email for visitor-started audits and a daily scorecard-views digest - Plan"
type: feat
status: proposed
date: 2026-12-10
topic: operator-audit-and-views-email
---

# Operator email for visitor-started audits and a daily scorecard-views digest - Plan

## Goal Capsule

- **Objective:** the operator learns by email of each audit a visitor starts on anc.dev, and once a day reads how often each scorecard was viewed and by which kind of client.
- **Means:** one audit notice per started run, sent from the three places a run ends (KTD1), under a daily cap (KTD4); a per-environment Durable Object tallies scorecard page views at the gateway, and the existing daily cron mails the previous day's tally (KTD6, KTD7).
- **Authority:** R1 to R14 are the product contract. Brett's answers to § Open Questions override any Product Contract Key Decision or KTD they touch, together with the requirements and acceptance examples it governs. KTDs bind mechanism; units override neither.
- **Execution profile:** two PRs, stacked (KTD11). PR1 (U1) is cut from `dev`, which carries #630, and targets it; PR2 (U2) is cut from PR1's branch and targets it. The stack lands on `dev` with `gh stack merge`.
- **Stop conditions:**
  - An email, log record, or stored tally would carry a client IP, a raw User-Agent, a session id, a `cf-ray`, a location field, or any value that links one visit to another: stop and remove it (R11).
  - A weekly rescore, a post-deploy rescore, the og curated pass, the release smoke, or any staging run would send an audit email: stop (R3, R6).
  - The digest would need a Cloudflare API token inside the Worker: stop and return to OQ4, because KTD6 rests on needing none.
  - A PR would ship a behavior that `content/privacy.md` does not yet disclose: stop (R12).
- **Who finishes:** slots build each PR and run its reviews. Brett answers § Open Questions, approves each merge, and runs § Operator steps after each release.

---

## Product Contract

### Summary

Every audit a visitor starts on production (website or CLI, through the audit form or the MCP tools) sends the operator one plain-text email naming the target, the score, where the run came from, and whether the result was a fresh audit or a cached scorecard. A daily cap stops a burst from flooding the inbox, and the site's own runs send nothing. Separately, the gateway counts each scorecard page view by client class into a small Durable Object, and the daily 06:00 UTC cron mails the previous day's counts. The privacy page gains the sentences that disclose both emails, the mailbox outside Cloudflare where they are kept, and the tally's two-day retention.

### Problem Frame

The site runs audits for visitors on two surfaces and serves about 1,362 `GET /score/*` responses a day, an upper bound on scorecard views because it also counts the JSON representation, redirects and 404s (zone sampled counts for the 24 hours to 2026-12-10 09:20Z, beside 4 `POST /api/score` and 424 `POST /mcp`). The operator sees none of it unless they query Workers Logs inside its 7-day window: `audit.request` and `mcp.request` records for audits, `page.request` records for views. The email path exists (`src/worker/notify.ts`), and #630, on `dev`, binds `EMAIL` in both environments with the addresses in `src/shared/operator-contact.ts`, but today only an audit-engine throw and the production lake-freshness check send anything.

### Requirements

**Audit emails**

- R1. Each audit a visitor starts on production sends the operator one email, on both audit lanes (web and CLI), from `POST /api/score` and from the MCP tools `audit_website` and `score_cli`.
- R2. The email names the target, the score when the run completed, the surface (the audit form or the MCP tool), the client class and tool name the site derives for every request, the MCP client's declared name when the request carries one, whether the result was a fresh audit or a cached scorecard, and the run's outcome.
- R3. The site's own runs send no audit email: the weekly web rescore, the post-deploy rescore, the og curated pass, the release smokes, and the postflight audits.
- R4. A request that started no run sends no audit email.
- R5. After a daily cap, audit emails stop until the UTC day ends; one email says the cap was reached, and the next digest reports how many audits went unemailed.
- R6. Staging sends no audit email.

**Views digest**

- R7. Once a day the operator receives one email with the previous UTC day's scorecard page views, per scorecard, split by client class.
- R8. The client classes are the closed set `/privacy` names (browser, AI fetcher, AI crawler, search crawler, CLI client) plus `unknown`.
- R9. A day with no views still sends a digest, and a day whose tally cannot be read sends an email saying so.
- R10. The digest runs from the existing daily cron; staging logs it and sends nothing.

**Privacy and telemetry**

- R11. No email, log record, or stored tally carries a client IP, a raw User-Agent, a session id, or any other identifier that links visits.
- R12. `content/privacy.md` states that the operator receives these emails, what they carry and where they are kept, and lists the view tally's retention, in the PR that ships each behavior.
- R13. Every new log record goes through `src/worker/telemetry/log.ts` under a scope added to its closed vocabulary.
- R14. Each behavior is pinned by a test observed failing: a scenario that expects a send or a count fails against the tree without the change, and a scenario that expects none fails against a named mutant that removes its guard (§ Verification Contract). A no-send scenario whose request never reaches a hook site is a regression guard and exempt from the mutant rule.

### Key Decisions

- **Only a run that passed admission emails.** The cache, registry and in-flight tiers answer before Turnstile and the limiters run (`src/worker/audit/api.ts` header comment, `admitTransact`), so emailing them would let a scripted client spend the cap at no cost. Governs R1, R4. Open for Brett as OQ2.
- **Staging never sends audit emails.** Every staging audit is the site's own test, and staging sits behind Cloudflare Access. Governs R6.
- **A view is a `GET` answered `200` with an HTML or markdown scorecard.** These are the representations `page.request` counts and `/privacy` lists. A `HEAD`, a redirect, a 404, and the JSON representation are not views. Governs R7.
- **The site's own page probes count as views, and the release sitemap walk stops being one.** The postflight `pages` gate, the live-surface sweep and Lighthouse runs add a handful of requests a day, and `page.request` already counts them the same way. The postflight `sitemap` gate is different: on every production release it GETs each sitemap entry with `Accept: text/html` (`gate_sitemap` in `scripts/release/postflight.sh`), about 150 of them scorecards, which would add one CLI-client view to every scorecard and flatten the long tail the digest exists to show. U2 switches that walk to `HEAD`: the gate checks only the status code, a `HEAD` is not a view, and `HEAD /score/ripgrep` and `HEAD /` answer 200 on anc.dev today. The search-presence skill's page walk also GETs every sitemap URL as HTML, when run by hand and, under the proposed search-presence monitor, weekly and after each production release; it keeps counting, at most one view per scorecard per run, because it lives outside this repo. Governs R7. Open for Brett as OQ6.
- **"Agent" in the brief maps to the AI fetcher and CLI client classes.** The digest keeps the six classes as named rather than merging them. Governs R8.

### Acceptance Examples

- AE1. Covers R1, R2. **Given** production, **when** a visitor audits a site no one has audited from the form and the run completes at 72%, **then** one email arrives with subject `anc.dev audit: <host> 72% (website, form, fresh)` and the scorecard URL.
- AE2. Covers R4. **Given** that run is still in flight, **when** a second visitor posts the same site and attaches to it, **then** no second email is sent.
- AE3. Covers R4. **Given** `score_cli` for a binary already in the R2 cache, **when** it answers `source: live-cache` before its limiters, **then** no email is sent.
- AE4. Covers R1, R2. **Given** `score_cli` for an install command whose resolved binary is cached, **when** the run passes its limiters and discovery finds the cached scorecard, **then** one email arrives marked `cached`.
- AE5. Covers R5. **Given** the cap is 50 and 50 audit emails went out today, **when** the 51st and 52nd visitor runs end, **then** the 51st sends one cap-reached email, the 52nd sends nothing, and the next digest says 2 audits were not emailed.
- AE6. Covers R3. **Given** the production postflight, **when** `mcp-smoke.sh` runs its live `score_cli` gate as `anc-mcp-smoke`, **then** no email is sent and a `notify.audit-run` record says `skipped_site_run`.
- AE7. Covers R3. **Given** the Sunday rescore audits every seeded site, **then** no audit email is sent.
- AE8. Covers R9. **Given** a day with no scorecard views, **when** the cron runs, **then** a digest arrives saying 0 views.

### Success Criteria

- After the release that carries PR1, one audit from the anc.dev form produces exactly one email, and the matching `notify.audit-run` record reads `sent`.
- After the release that carries PR2, the next 06:00 UTC tick produces one digest whose total equals the count of the previous day's `page.request` records for scorecard paths with method `GET`, status 200 and format html or markdown, within the losses a `views.tally` record reports.

### Scope Boundaries

Considered and not built:

- **A kill switch for audit emails.** The cap bounds volume, and #630's binding gates every send. Evidence that would change this: the cap proving too blunt in practice.
- **Per-target dedupe of audit emails.** R1 asks for one email per audit; the cap bounds repeats.
- **A guard against a doubled cron tick sending two digests.** A duplicate digest is visible and harmless.
- **Excluding the remaining page probes from the view counts.** With the postflight sitemap walk on `HEAD`, they are a few requests a day plus the search-presence walk's one view per scorecard per run, and `page.request` counts them too.
- **Counting JSON scorecard reads, and naming individual agents (GPTBot, ClaudeBot) in the digest.** `/privacy` lists HTML and markdown as the page surfaces, and the brief asks for client classes.
- **Emails for listing changes** (`set_website_public_listing`, a form listing patch). They run no audit.
- **A digest from the telemetry lake.** The lake has not delivered yet: both Logpush jobs, the export audit and the sink layout are unrecorded (`docs/runbooks/sitewide-analytics.md`). Evidence that would change this: a recorded sink layout and a months-horizon question the two-day tally cannot answer.
- **HTML email.** `notify.ts` sends `text` only, and a plain-text body keeps the content auditable against R11.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A started run is detected where it ends, at three sites, and each run sends at most one notice.** The sites are the `/api/score` relay, which covers both audit lanes, `score_cli`'s own-run path, and `audit_website`'s own-run result from `hostWebAudit`. The relay already separates a run this request started (`flags` set) from an attach (`flags: null`, `attach()` in `src/worker/audit/api.ts`). `hostWebAudit` returns `attached`. `score_cli` returns before any run for registry, cache and attach answers. The rescore Workflow calls the engine directly (`runWebAudit` from `auditDomainToCache`, `src/worker/audit-web/rescore-workflow.ts`), and the curated pass only draws cards, so neither reaches these sites. Rejected: one hook inside `runWebAuditStream`. It covers the web lane only, and that core's contract keeps admission and caller identity out of it ("The core never reads a token, a session, or a limiter"). A visitor run whose web engine throws sends two emails: `runWebAuditStream` already calls `notifyFailure` after yielding `error unreachable` (`src/worker/audit-web/core.ts`), and the notice reports the same run's end. Both stay: the failure alert is a different kind of email with its own hourly dedupe per key, and the notice counts against the cap like any other run.
- KTD2. **The release smoke is told apart by the MCP client name `anc-mcp-smoke`.** On production, Turnstile is real, so no script passes `/api/score` admission (`admitTransact` step 3). `deploy.yml` and postflight `pages` reach only the registry tier, and `deploy.yml` and `mcp-sweep.yml` run `mcp-smoke.sh --core-only`, which runs no audit. That leaves one site-own production audit: postflight `mcp` runs `mcp-smoke.sh`'s live gate, whose `score_cli` call (`do_score_cli_call`) is an MCP legacy-lane request with no `clientInfo`. U1 adds `params.clientInfo` with that name to that call; `extractClientNameFromBody` reads `params.clientInfo` on any method, so the call stays on the MCP legacy lane. The name is self-declared, so a client that sends it silences only the email for its own run; admission, limits and logs are unchanged. Rejected: a shared-secret header, which adds a production secret to every release script for a notification-only distinction. Also rejected: treating the presence of `bypass_cache` as the marker, which overloads a cache-testing flag. Open for Brett as OQ3.
- KTD3. **The environment gate is `TELEMETRY_ENVIRONMENT === 'production'`,** the var the lake check already reads. Staging runs the preflight DO smoke, the og-cards smoke (three fresh hosts a run), the live Playwright projects and `mcp-smoke.sh --full-cache-coverage`, and the lake check's own comment gives the reason a routine staging email is harmful: it "would train the operator to ignore the production key".
- KTD4. **The daily cap is a counter in `SCORE_KV` under `audit_notice:<UTC date>`, separate from `notifyFailure`'s per-key hourly dedupe.**
  - The count is read, then written as count plus one with a 48-hour TTL, so the next morning's digest can still read it.
  - Runs 1 to the cap send their notice. The run that finds the count equal to the cap sends one cap-reached email instead. Later runs send nothing and still increment.
  - The count is written after the send attempt whatever its result, so it counts runs that reached a send, not deliveries; each failed send has its own `send_failed` record.
  - A failed counter read sends nothing and records `counter_unavailable`. A refused or failed write after a send is tolerated, not retried: KV refuses a second write to one key inside a second (`KV_SAME_KEY_WRITE_REFUSAL` in `src/worker/audit-web/limiter.ts`), so concurrent runs can push the total a few past the cap.
  - The cap value is 50 (OQ1).
- KTD5. **One send primitive.** `src/worker/notify.ts` gains `sendOperatorEmail`. It owns the binding check, the sender and recipient from `src/shared/operator-contact.ts`, the never-throw contract and the `notify.send_failed` record. `notifyFailure` keeps its dedupe and calls it, and so do the audit notice and the digest.
- KTD6. **Views are tallied at the gateway into a `ViewTally` Durable Object, one instance per environment, with SQLite storage.** The gateway is the one place that runs on every request, cache hits included (`src/worker/telemetry/page-request.ts` header). After `recordPageRequest`, the gateway hands the same fields to `ctx.waitUntil`, which adds one to `(UTC day, target, client_class)`. The target comes from the result route's own path splitter (`splitRepresentation` in `src/shared/audit-routes.ts`). Every add and every read also deletes the rows older than the previous UTC day, one `DELETE ... WHERE day < ?` in the same storage transaction with no in-memory marker to lose on eviction, so a row outlives its two days only until the next view or the next 06:00 UTC cron read. Chosen over the other candidates in § Digest data source because it needs no credential, adds no egress, counts exactly with no lag, and keeps only two days of aggregates. Cost: one Durable Object call per scorecard view after the response is sent, and a one-way migration (§ Risks). Open for Brett as OQ4.
- KTD7. **The digest runs in the existing `0 6 * * *` case.**
  - The digest runs in its own `try` inside the existing `LAKE_FRESHNESS_CRON` case of `src/worker/index.ts`, beside the lake check's, so one failing does not skip the other.
  - The digest reads the previous UTC day from `ViewTally` and writes one line per scorecard, because plain-text email renders in proportional fonts and a column table would misalign.
  - It lists every scorecard viewed that day, one line each, ordered by total, plus the audit-notice line from KTD4's counter.
  - Production sends it. Other environments emit only the `notify.views-digest` record. A failed tally read sends a short failure email on production.
- KTD8. **Email content** (R2, R11):
  - Audit notice subject: `anc.dev audit: <target> <score>% (<website|CLI>, <form|MCP>, <fresh|cached>)`, or `anc.dev audit: <target> ended <outcome> (...)` when the run did not complete, or `anc.dev audit: <target> no score (...)` for a complete run without `score_pct`.
  - Audit notice body, one field per line: target, kind, score (`score_pct` from the terminal envelope, or `no score` when the field is absent), result (fresh or cached, saved or not saved), outcome, surface (`audit form (POST /api/score)` or `MCP <tool>`), client (the `client_class` and `agent_name` that `classifyClient` derives from the request), declared client (`"<name>"` or `not declared`), scorecard URL when saved, finish time in UTC, `<n> of <cap> audit emails today (UTC)`, environment.
  - The derived client is the closed set `page.request` already records and `/privacy` already discloses. The declared name is the capped value `mcp.request` already records (`extractClientNameFromBody`, `truncateClientName`), which `/privacy` covers as "the product name of the tool".
  - An MCP legacy-lane `tools/call` carries no name unless the client adds `params.clientInfo`, which clients send on `initialize` only: that lane is stateless (`src/worker/mcp/server.ts`), and `extractClientNameFromBody` reads only `params.clientInfo` or the 2026-07-28 `_meta` clientInfo. Those emails say `not declared` and rely on the derived client.
  - Control, format and separator characters (`\p{C}`, `\p{Zl}`, `\p{Zp}`) are stripped from the target and both client fields before they reach the subject or body, so a visitor-typed value cannot add lines, reorder text, or add header-shaped text to the message.
  - Never included: the IP, a User-Agent, the session cookie, the `cf-ray`, location fields, request headers.
  - Digest subject: `anc.dev scorecard views <date>: <total> across <n> scorecards`.
- KTD9. **Three new log scopes:** `notify.audit-run` (one record per started run: audit lane (web or CLI), surface, target, result, outcome, day count), `notify.views-digest` (one per daily run: environment, day, scorecards, views, outcome), and `views.tally` (written only when a tally write fails, level `warn`).
- KTD10. **Fresh or cached comes from the terminal envelope.** `tier: 'live'` is fresh and `tier: 'cache'` is cached; after admission that happens only on the CLI lane's post-discovery hit. Saved means `scorecard_url` is not null: a run that does not follow declared hosts, and a CLI run whose scorecard reports errors, are returned unsaved with null URLs.
- KTD11. **PR1 is cut from `dev`, and PR2 stacks on PR1.** Brett asked on 2026-12-10 for the PRs to stack on #630. #630 is on `dev` (`b4b7a6f`), so `dev` already carries what U1 edits: `notify.ts` reading its addresses from `src/shared/operator-contact.ts`, and the `EMAIL` binding in both blocks. The stack lands with `gh stack merge <top-pr> --squash --yes`, never by force-pushing over a restack.

### Digest data source

KTD6 and KTD7 rest on this comparison. Volume is at most about 1,400 scorecard views a day, the zone's `GET /score/*` count being an upper bound.

| Source | Cost on the hot path | Credential the Worker would hold | Lag | Client class as `/privacy` names it |
| --- | --- | --- | --- | --- |
| Live Workers Logs (`telemetry/query`) | none; `page.request` is already emitted | an account-wide Workers Observability Read token, which also reads invocation records that carry the client IP and User-Agent (`sitewide-analytics.md` § Platform keys) | minutes | yes, `client_class` |
| Zone analytics rollups | none | Zone Analytics Read | daily groups lack the path; adaptive groups are sampled | no: Cloudflare's bot fields and raw User-Agents, not the site's taxonomy |
| Telemetry lake through R2 SQL | none | an R2 SQL token | Logpush batches, then the pipeline; nothing delivered yet | yes once delivering, after the export audit |
| Analytics Engine data point | one non-blocking write | Account Analytics Read | about a minute | yes |
| `ViewTally` Durable Object (chosen) | one DO call per view, after the response | none | none | yes, same classifier call |

Analytics Engine also fixes retention at three months, a second Analytics Engine dataset for `/privacy` to list (OQ7 covers the first); the Durable Object keeps two days. The Workers Logs route is the runner-up (OQ4): it adds no store, at the price of the first Cloudflare API token in the Worker.

### High-Level Technical Design

Audit notice, at the end of a run that this request started:

```mermaid
flowchart TB
  A[Run ends at one of three sites] --> B{Started by this request?}
  B -->|attached or never ran| Z[No notice, no record]
  B -->|yes| C{TELEMETRY_ENVIRONMENT is production?}
  C -->|no| R1[record skipped_environment]
  C -->|yes| D{MCP client is anc-mcp-smoke?}
  D -->|yes| R2[record skipped_site_run]
  D -->|no| E{EMAIL bound?}
  E -->|no| R3[record unprovisioned]
  E -->|yes| F{Read audit_notice day count}
  F -->|read failed| R4[record counter_unavailable]
  F -->|count below cap| G[Send notice, write count + 1, record sent or send_failed]
  F -->|count equals cap| H[Send cap-reached email, write count + 1, record cap_notice or send_failed]
  F -->|count above cap| I[Write count + 1, record capped]
```

View tally and digest:

```mermaid
flowchart TB
  V[GET /score/target, any cache state] --> GW[Gateway: recordPageRequest builds fields]
  GW -->|200, html or markdown, scorecard path| T[ctx.waitUntil: ViewTally add day, target, client_class]
  T -->|every add, and the digest's read| P[Delete rows older than the previous day]
  CRON[Daily 06:00 UTC tick] --> L[Lake freshness check]
  CRON --> DG[Digest: read previous day from ViewTally and audit_notice count]
  DG -->|production| M[sendOperatorEmail and notify.views-digest record]
  DG -->|staging| LOG[notify.views-digest record only]
```

### Privacy page text

U1 adds this section to `content/privacy.md`, after § What the operator can and cannot do:

> ## Email to the operator
>
> The site emails the operator through Cloudflare's email service, to a mailbox at the operator's email provider, outside Cloudflare, where messages stay until the operator deletes them. An audit email goes out for each audit a visitor starts, up to a daily limit. It names the audited site or tool, its score, when the audit ran, whether the result was fresh or cached, whether it came from the site's audit form or from the MCP server, the client class and tool name the site derives for every request, and the MCP client's self-reported tool name when the request carries one. The site also emails the operator when an audit fails or a monitoring check finds a problem; those messages name what failed and, for an audit, its target. No email contains an IP address, a User-Agent string, or any identifier that links one visit to another.

U1 also rewrites the first sentence of § How long records are kept, which today places every record on Cloudflare; the tier count it carries is whatever the page holds when U1 is cut (OQ7):

> Every telemetry record the site keeps lives in one of three retention tiers, all on the site's hosting platform (Cloudflare), except the operator emails described under [Email to the operator](#email-to-the-operator), which stay in the operator's mailbox until the operator deletes them.

and adds a sentence to § Who is responsible, after the one naming Cloudflare, which today names Cloudflare as the only processor:

> The operator's email provider receives and stores the operator emails described under [Email to the operator](#email-to-the-operator).

U2 adds one sentence to § Email to the operator:

> A daily summary counts the previous day's scorecard page views per scorecard and client class.

U2 also adds one to the tier count in the sentence U1 rewrote, and adds:

> - **View tally, 2 days.** A count of scorecard page views per scorecard and client class for the current and previous day (UTC), kept only to build the operator's daily summary. Older counts are deleted at the next scorecard view or the next daily summary, whichever comes first.

### Assumptions

- U1 builds on #630 as it is on `dev`: `notify.ts` reads the addresses from `src/shared/operator-contact.ts`, `NotifyEnv` is `{ EMAIL, SCORE_KV }`, and audit-engine alerts send from both environments with the environment in the subject.
- Form audits are a handful a day (4 `POST /api/score` in the sampled day). MCP audits were not measured: the day's 424 `POST /mcp` include every method, and the count of `audit_website` and `score_cli` calls comes from that day's `mcp.request` records with method `tools/call` and one of those two names, an upper bound on fresh runs because cache answers are counted too. A cap of 50 holds if that count is in the tens (OQ1).
- Cloudflare Email Sending delivers to the verified destination without a per-message charge, as `docs/runbooks/web-audit-operations.md` records.

### Risks

- **The `ViewTally` migration is one-way.** A release that applies it cannot roll back past it (`RELEASES-RATIONALE.md` § DO migrations are one-way walls). Staging's migration list must stay a superset of what is applied, or the next `dev` deploy fails with API error 10074 even though the CI dry-run passes. Watch the first `dev` deploy after the stack lands on `dev`.
- **The day counter is approximate.** It is read then written on eventually consistent KV, so the cap can be passed by a few, and a lost increment undercounts the held-back line.
- **The relay reports its own view of the run.** The CLI relay deadline turns a long run into a `timeout` terminal while the Durable Object finishes and saves behind it, so that notice says `ended error: timeout` with no URL for a scorecard that exists.
- **A reader that leaves early can cost the notice.** After the client disconnects, `ctx.waitUntil` work runs for a limited time (about 30 seconds under the Workers limits), so a multi-minute CLI run whose reader left may end with no notice. The relay's header comment in `src/worker/audit/api.ts` records the same limit for the request row. The stream-path test proves the code path, not the platform's timing.
- **A failing tally loses counts.** A `ViewTally` that is unavailable loses those views; each loss writes a `views.tally` record, which the success criterion compares against.
- **The client name is free text.** It is capped at 64 characters and already recorded by `mcp.request`. A client that puts an identifier in its own name puts it in both places.

---

## Implementation Units

### PR1: Audit emails

Waits on: nothing; #630, which creates the `notify.ts` and `operator-contact.ts` U1 edits, is on `dev`, and PR1 is cut from `dev` (KTD11). Production sends need a release carrying #630's top-level `EMAIL` binding, which any release carrying PR1 does.

### U1. One email per visitor-started audit

**Goal:** a visitor-started audit on production sends one capped notice, and nothing else does (R1 to R6, R11 to R14).

**Requirements:** R1, R2, R3, R4, R5, R6, R11, R12, R13, R14.

**Dependencies:** #630, on `dev`.

**Files:**

- `src/worker/notify.ts` (KTD5)
- `src/worker/audit/notice.ts` (new: gates, day counter, message composition, the `anc-mcp-smoke` constant)
- `src/worker/audit/api.ts` (relay hook)
- `src/worker/mcp/tools/scorecard-audit.ts` (the `score_cli` own-run hook)
- `src/worker/mcp/tools/web-audit.ts` (passes the notice input to `hostWebAudit`; no hook of its own)
- `src/worker/mcp/tools/web-audit-host.ts` (the own-run hook in its `finally`)
- `src/worker/mcp/request-context.ts`, `src/worker/index.ts` (the client name, the derived client and `waitUntil` ride the MCP request context)
- `src/worker/telemetry/log.ts` (scope `notify.audit-run`)
- `scripts/release/mcp-smoke.sh` (the `score_cli` call declares `anc-mcp-smoke`)
- `content/privacy.md` (§ Privacy page text, U1 part)
- `docs/runbooks/web-audit-operations.md` (an Audit notices subsection under § Failure notifications: the cap, the counter key, the log scope; the section keeps its name because `docs/runbooks/sitewide-analytics.md` and a `wrangler.jsonc` comment point at it)
- `CONCEPTS.md` (a "Visitor-started audit" entry)
- Tests: `tests/audit-notice.test.ts` (new), `tests/audit-api.test.ts`, `tests/worker-mcp-audit.test.ts`, `tests/web-audit-mcp-tools.test.ts`, `tests/worker-mcp-dispatch.test.ts`, `tests/web-audit-rescore-workflow.test.ts`, `tests/web-audit-observability.test.ts`

**Approach:**

1. Extract `sendOperatorEmail` from `notifyFailure` (KTD5). `notifyFailure`'s existing tests keep passing unchanged.
2. Build the notice in `src/worker/audit/notice.ts` from one input: audit lane (web or CLI), surface, declared client name, derived client, the run's terminal event, and the environment. It applies the gates in the order the first diagram shows, using KTD3, KTD2 and KTD4. It writes the message per KTD8 and KTD10, and emits one `notify.audit-run` record per started run (KTD9). It never throws.
3. In the relay, call the notice once the terminal event is known, only when `flags` is set. The JSON path and the stream path each call it once; the stream path calls it from the task that already emits the request row, so a reader that left (`client_gone`) still gets one notice when the run ends. Use `ctx.waitUntil`.
4. In `score_cli`, call it with the terminal event the handler already appends to the job, once `runFreshOnly` settles or throws, and never on the registry, cache or attach returns. In `audit_website`, call it from `hostWebAudit`'s own `finally`, after a missing terminal is mapped to `incomplete_response_contract`. `audit_website` is that function's only caller, the `finally` is reached only by a run this call started (an attach returns earlier), and it still runs when the run throws, which a hook on the returned value would miss.
5. Carry into the MCP request context the client name the MCP dispatch already extracts for `mcp.request`, the `classifyClient` result, and `ctx.waitUntil` (the dispatch runs inside `serveSite(request, env, ctx)`). Both MCP sites fire the notice through that `waitUntil`, as the relay does, so a slow send never delays a tool's answer.
6. Add `"clientInfo":{"name":"anc-mcp-smoke","version":"0"}` to the `params` of `do_score_cli_call`, which keeps the call on the MCP legacy lane, and confirm the live gate still grades the same sources. Edit the script through Bash: the script is not shfmt-clean, so the shfmt hook's reformat after an Edit would add unrelated lines to the diff.
7. Add the privacy section, the rewritten sentence in § How long records are kept, the added sentence in § Who is responsible, and the runbook and CONCEPTS entries in this PR (R12).

**Patterns to follow:** `runLakeFreshnessCheck` for the environment gate and the single status record. The `notifyFailure` tests in `tests/web-audit-observability.test.ts` for stubbing `EMAIL` and `SCORE_KV`. `consumeHourlyBucketBudget` for the read-then-write shape on KV, without its retry.

**Test scenarios:**

- Notice gates (`tests/audit-notice.test.ts`, which exercises the module directly and misses the call sites):
  - Production, a complete fresh web terminal at 72%: one send; the subject and body carry the target, `72%`, `website`, `form`, `fresh`, the scorecard URL and `1 of 50`; the record reads `sent`.
  - `TELEMETRY_ENVIRONMENT` set to `staging`: no send, record `skipped_environment`.
  - Client name `anc-mcp-smoke`: no send, record `skipped_site_run`. Client name `claude-code`: the body names it. No client name: the body says `not declared` and still names the derived client class.
  - Client name `evil\r\nBcc: x` and a target carrying a line feed: the subject and body contain no CR or LF, and the client line reads as one line.
  - A client name containing U+2028 and U+202E: a one-line client field, with neither code point in the subject or body.
  - A complete terminal with no `score_pct`: the body reads `no score`.
  - No `EMAIL` binding: record `unprovisioned`, no KV write.
  - Counter at 49: send and count 50. At 50: one cap-reached email, count 51, record `cap_notice`. At 51: no send, count 52, record `capped`.
  - Counter read throws: no send, record `counter_unavailable`. Counter write throws after a send: still `sent`, no throw.
  - `EMAIL.send` throws: record `send_failed`, the count still increments, the call resolves.
  - Error terminal `unreachable`: the subject says `ended error: unreachable` and carries no score. A complete web terminal with null URLs: the body says `not saved`.
  - Privacy: a run whose originating request carried `cf-connecting-ip: 203.0.113.9`, a distinctive User-Agent and a session cookie produces a message and a log record that contain none of the three values.
  - The `anc-mcp-smoke` constant equals the client name that `scripts/release/mcp-smoke.sh`'s `score_cli` call sends (the test reads the script).
- `/api/score` (`tests/audit-api.test.ts`, the real handler with stubbed bindings; it misses real KV consistency):
  - Covers AE1. An admitted web run on production, JSON path: one send. The same run on the stream path: one send after the terminal line.
  - Covers AE2. A second request that attaches to the run: no second send.
  - A web cache serve, a tokenless request, a CLI registry hit and a CLI pre-admission cache hit: no send.
  - Covers R2 (the cached label). A CLI run whose discovery hits the cache: one send marked `cached`.
  - A CLI bounce (`github_repo_not_accessible`) after admission: one send naming the error.
  - A stream reader that leaves before the end: one send when the run ends.
  - An admitted web run whose engine throws: the existing failure alert and one notice ending `error: unreachable` (KTD1).
  - The same admitted run with `TELEMETRY_ENVIRONMENT: 'staging'`: no send.
- MCP (`tests/worker-mcp-audit.test.ts`, `tests/web-audit-mcp-tools.test.ts`):
  - Covers AE3. `score_cli` answered from the pre-admission tiers `readCliTier` reads (`source: live-cache` or `registry`): no send. A fresh run: one send naming `MCP score_cli`. An attached call: no send.
  - Covers AE4. `score_cli` whose `runFreshOnly` settles on the post-discovery cache hit: one send marked `cached`, naming `MCP score_cli`.
  - Covers AE6. `score_cli` from client `anc-mcp-smoke`: no send.
  - `audit_website`: a fresh run sends one; a cache hit sends none; an attached call sends none; `follow_declarations: false` sends one marked `not saved`; a run whose stream throws sends one with outcome `incomplete_response_contract`.
  - A tool whose `EMAIL.send` never resolves still answers: the notice runs through the context's `waitUntil`.
- MCP wiring (`tests/worker-mcp-dispatch.test.ts`, through the Worker's default `fetch` for `POST /mcp`, because `tests/helpers/mcp-rpc.ts` calls the handler directly and would pass with the wiring in `src/worker/index.ts` removed):
  - A fresh `score_cli` run with `_meta` clientInfo `anc-mcp-smoke`: no send. The same run as `claude-code`: the body names it.
- Covers AE7. Rescore (`tests/web-audit-rescore-workflow.test.ts`): `auditDomainToCache` on production with an `EMAIL` stub sends nothing.

**Verification:** every scenario above passes. Each positive test was observed failing with the source change stashed, and each negative or guard test against its file's mutant (§ Verification Contract), each failure quoted in the PR body. `/privacy` and `/privacy.md` on `bun run dev` show the new section, the rewritten retention sentence and the added processor sentence.

### PR2: Scorecard views digest

Waits on: PR1, needed before this group can start: U2 calls U1's `sendOperatorEmail` and reads U1's `audit_notice` key. PR2 is cut from PR1's branch (KTD11). It is a separate PR because the brief requires each unit to ship as its own PR.

### U2. Scorecard view tally and daily digest

**Goal:** the gateway tallies scorecard views by client class, and the daily cron mails the previous day's tally (R7 to R14).

**Requirements:** R5 (the held-back line), R7, R8, R9, R10, R11, R12, R13, R14.

**Dependencies:** U1.

**Files:**

- `src/worker/telemetry/view-tally.ts` (new: the `ViewTally` class and the gateway helper)
- `src/worker/telemetry/views-digest.ts` (new: the cron job and the message)
- `src/worker/telemetry/page-request.ts` (`recordPageRequest` returns the fields it emitted)
- `src/worker/index.ts` (the gateway's `ctx.waitUntil`, the `ViewTally` export, the digest's `try` in the daily case, the `Env` binding)
- `scripts/release/postflight.sh` (`gate_sitemap` walks with `HEAD`)
- `src/worker/telemetry/log.ts` (scopes `notify.views-digest`, `views.tally`)
- `wrangler.jsonc` (`VIEW_TALLY` binding and migration tag `v5-view-tally` in both blocks), `src/worker-configuration.d.ts` (the binding line only, as #630 did for `EMAIL`)
- `content/privacy.md` (§ Privacy page text, U2 part)
- `docs/runbooks/sitewide-analytics.md` (a § Views digest section beside § Lake freshness check)
- `CONCEPTS.md` (a "View tally" entry)
- Tests: `tests/view-tally.test.ts` (new), `tests/views-digest.test.ts` (new), `tests/telemetry-page-request.test.ts`, `tests/telemetry-lake-freshness.test.ts`, `tests/wrangler-config.test.ts`, `tests/worker-entry-exports.test.ts`, `tests/postflight-pages.test.ts`

**Approach:**

1. Build `ViewTally` on SQLite storage with two calls, add one view and read a day, each of which prunes rows older than the previous UTC day (KTD6). Mirror `AuditJob`'s table setup.
2. At the gateway, after `recordPageRequest`, call the helper inside `ctx.waitUntil` only for a `GET` that returned 200 in html or markdown for a path `splitRepresentation` accepts. Reuse the `client_class` already computed in the fields. A failure writes `views.tally` and never reaches the response.
3. Run the digest in its own `try` in the `LAKE_FRESHNESS_CRON` case, beside the lake check's (KTD7).
4. Build the digest: read yesterday's rows and yesterday's `audit_notice` count, then write the message per KTD7 and KTD8. Send on production, record on every environment, and send the failure email when the read throws on production.
5. Declare the binding and the migration in both `wrangler.jsonc` blocks; wrangler does not inherit `durable_objects` into `env.staging`.
6. Switch `gate_sitemap`'s per-entry `curl` to `-I` (`HEAD`), keeping its status check. Edit the script through Bash, for the reason U1 step 6 gives.
7. Add the privacy sentence and tier line, the runbook section and the CONCEPTS entry in this PR (R12).

**Patterns to follow:** `AuditJob` (`src/worker/audit/job.ts`) and `tests/helpers/audit-job-state.ts` for a SQLite Durable Object and its bun:sqlite test state. `runLakeFreshnessCheck` for an environment-gated cron job with one status record. `v4-audit-job` for the migration entry.

**Test scenarios:**

- Tally (`tests/view-tally.test.ts`, on bun:sqlite; it misses the real runtime's single-instance placement):
  - Three adds for `ripgrep` as `browser` and one as `ai-crawler` read back as two rows with counts 3 and 1.
  - Rows older than yesterday are gone after any add and after any read; yesterday's rows remain.
  - Reading a day with no rows returns an empty set.
- Gateway (`tests/telemetry-page-request.test.ts`):
  - `GET /score/ripgrep` 200 HTML with a Googlebot User-Agent: one add of `ripgrep`, `search-crawler`. `GET /score/ripgrep/md` 200 with `curl/8.5`: one add as `cli-client`.
  - `HEAD`, a 404, a 301, `/score/ripgrep/json`, and `/scorecards`: no add.
  - A `ViewTally` whose add throws: the response is unchanged and one `views.tally` record is written.
  - The add's arguments contain neither the request's `cf-connecting-ip` nor its User-Agent text.
- Digest (`tests/views-digest.test.ts`):
  - 30 scorecards on production: one send listing all 30 by total, each line naming the six class counts.
  - Covers AE8. Zero rows: one send saying 0 views.
  - Covers AE5. `audit_notice` count 52 for yesterday with cap 50: the line says 50 emails sent and 2 audits not emailed. No counter key: the line says no audit emails.
  - The tally read throws on production: one failure email, record outcome `tally_unavailable`. On staging: no send.
  - Staging with rows: no send, and one `notify.views-digest` record with the totals.
- Cron and config:
  - `tests/telemetry-lake-freshness.test.ts`: the `0 6 * * *` tick runs both jobs, and a throwing lake check still runs the digest.
  - `tests/wrangler-config.test.ts`: `VIEW_TALLY` and `v5-view-tally` in both blocks, the crons unchanged.
  - `tests/worker-entry-exports.test.ts`: `ViewTally` is exported from the Worker entry.
  - `tests/postflight-pages.test.ts`: the sitemap gate sends every entry as `HEAD` (the fake `curl` records `-I`) and still fails an entry that answers other than 200.

**Verification:** every scenario above passes. Each positive test was observed failing with the source change stashed, and each negative or guard test against its file's mutant (§ Verification Contract). On the dev command run with `--test-scheduled`, fetching a scorecard writes no `views.tally` record, and requesting `/__scheduled?cron=0+6+*+*+*` emits one `notify.views-digest` record and sends nothing; row counts are pinned by `tests/view-tally.test.ts` and `tests/views-digest.test.ts`. The first `dev` deploy after the stack lands is green.

---

## Verification Contract

| Gate | Command or check | Applies to |
| --- | --- | --- |
| Build before tests | `bun run build`, then `bun test` (`tests/regression.test.ts` reads `dist/`) | U1, U2 |
| Lint | `bun run lint` (biome, markdownlint, knip) | U1, U2 |
| Config shape | `bun x wrangler deploy --dry-run` for both blocks, as `ci.yml` runs it | U2 |
| Red first, positive | each scenario that expects a send, a count or a `HEAD` run against the tree with the source change stashed; the failure quoted in the PR body | U1, U2 |
| Red first, negative and guard | each scenario that expects nothing run against its mutant, the failure quoted in the PR body: `audit-notice.test.ts` and the `audit-api.test.ts` staging case with the gate checks removed from `notice.ts`; the `audit-api.test.ts` attach case with the relay hook called whatever `flags` holds; `worker-mcp-audit.test.ts` and `web-audit-mcp-tools.test.ts` with the hook called on every return path of `score_cli` and `audit_website`, and their never-resolving-send case with the notice awaited instead of passed to `waitUntil`; `worker-mcp-dispatch.test.ts` with the client name dropped from the MCP request context in `src/worker/index.ts`; `web-audit-rescore-workflow.test.ts` with the notice called from `runWebAudit` in `src/worker/audit-web/engine.ts`, which the rescore and the visitor runs share; `telemetry-page-request.test.ts` with the tally called on every request; `views-digest.test.ts` with the environment gate removed. A no-send scenario whose request never reaches a hook site (a web cache serve, a tokenless request, a registry hit, a pre-admission cache hit) is a regression guard, exempt from the mutant rule | U1, U2 |
| Prose gate | the pre-push prose check on `content/privacy.md` and the runbooks | U1, U2 |
| Rendered page | `/privacy` and `/privacy.md` on `bun run dev` carry the new text | U1, U2 |
| Migration | the first `dev` deploy after the stack lands on `dev` succeeds | U2 |
| Reviews | `ce-code-review` for each PR; `/cso` for U1 and U2, since both handle untrusted request data on its way to an outside mailbox | U1, U2 |

## Definition of Done

- PR1: U1's scenarios pass, observed red first; `/privacy` discloses audit emails; the runbook names the counter key, the cap and the scope; no email or record carries a value R11 bans.
- PR2: U2's scenarios pass, observed red first; `/privacy` lists the view tally's two days.
- Both: no abandoned-attempt code or unused exports (knip clean), reviews recorded in PR comments, and every § Open Questions answer applied before its PR merges.

## Open Questions

Each answer gates its PR's merge, not its build.

- OQ1. **Daily cap on audit emails: 25, 50 or 100?** Recommend 50, provided the MCP count § Assumptions describes is in the tens: about ten times the sampled form volume, and still small enough that a flood is one cap email.
- OQ2. **Should cache answers email too** (a form lookup that hits the registry or cache, a `score_cli` cache hit)? Recommend no: those tiers run before Turnstile and the limiters, so a scripted client could spend the cap for free. If yes, they share the cap and the subject says `cached`.
- OQ3. **Is the self-declared client name `anc-mcp-smoke` acceptable as the release-smoke marker?** Recommend yes: a client that claims it silences only its own run's email. The alternative is a shared-secret header that every release script carries.
- OQ4. **Digest source: the `ViewTally` Durable Object or the live Workers Logs query?** Recommend the Durable Object: no credential, exact, two days of aggregates, at the cost of a one-way migration. The Logs query adds no store but puts an account-wide Workers Observability Read token, which can read client IPs, inside the Worker.
- OQ5. **Approve the § Privacy page text** as public copy, including how it names the mailbox. Recommend naming it by category ("the operator's email provider, outside Cloudflare"): that discloses where the emails are kept without tying public copy to a vendor. The alternative names the provider.
- OQ6. **Should the site's own full-sitemap walks count as scorecard views?** Two walks GET every scorecard as HTML: the postflight `sitemap` gate on every production release, and the search-presence skill's page walk. Recommend: U2 moves the postflight walk to `HEAD`, a one-line change after which the gate still checks for 200, and the search-presence walk keeps counting, as the Key Decision on views states, because it lives outside this repo. Alternatives: exclude both through a self-declared request header the tally skips, as `anc-mcp-smoke` does for the audit notice; or count both, drop the postflight change, and flag release days in the digest.
- OQ7. **`/privacy` does not list the `SCORE_TELEMETRY` Analytics Engine dataset** (`anc_live_score_prod`, written from `src/worker/audit/api.ts` and `src/worker/score/telemetry.ts`, kept three months), so the sentence U1 rewrites already claims a completeness the page lacks. Recommend a small disclosure PR before PR1, so U1's rewrite builds on a true sentence and PR1 keeps to its task. Alternatives: fold the tier into U1; or leave it and drop the tier count from U1's sentence.

## Operator steps

- After the stack lands on `dev`: the first staging deploy, which applies the `v5-view-tally` migration, succeeds.
- After the release that carries PR1: run one audit from the anc.dev form; expect one email and a `notify.audit-run` record reading `sent` in Workers Logs.
- After the release that carries PR2: read the next 06:00 UTC digest, and compare its total with the count § Success Criteria defines.

## Review log

- 2026-12-10: plan written; PR1 stacks on #630 per Brett's instruction of 2026-12-10.
- 2026-12-10: /plan-eng-review round 1 started on f6a5201.
- 2026-12-10: /plan-eng-review round 1 ended (Opus, 413 s): 0 P0, 1 P1, 5 P2, 7 P3, all applied. P1: the privacy text left the "all on Cloudflare" retention sentence and the Cloudflare-only processor line standing; U1 now rewrites the one and adds to the other, naming the mailbox by category (OQ5). P2: the postflight sitemap walk GETs about 150 scorecards per release, so U2 moves it to `HEAD` (OQ6) and the volume figure is labeled an upper bound; legacy-lane MCP calls carry no client name, so every notice adds the derived client class and tool name (KTD8); the red-first gate splits into stashed-change runs for positive scenarios and a named mutant per file for negative ones; a `tests/worker-mcp-dispatch.test.ts` scenario covers the client-name wiring through the Worker's `fetch`; the MCP sites fire the notice through `waitUntil` carried in the MCP request context, replacing the awaited-send risk. P3: the engine-throw double email is stated and accepted (KTD1); `audit_website`'s hook moves into `hostWebAudit`'s `finally`, its only caller, which covers a throw and never an attach; two relay-timing risks added; control characters stripped from visitor text; the counter counts runs that reached a send and the score field is `score_pct`; the tally prunes on every add and read; three citations corrected and #630 described by content. Owner questions: Q1 became OQ6, Q2 folded into OQ5, Q3 answered from the code (the derived client is already disclosed).
- 2026-12-10: #630 landed on `dev` (`b4b7a6f`) during the eng review, so PR1 is cut from `dev` instead of #630's branch; PR2 still stacks on PR1.
- 2026-12-10: /compound-engineering:ce-doc-review round 1 started on add2f66.
- 2026-12-10: /compound-engineering:ce-doc-review round 1 ended (Opus; coherence, feasibility, scope-guardian, adversarial and security lenses): 0 P0, 0 P1, 8 P2, 11 P3, all applied. P2: the digest lists every scorecard viewed, as R7 asks, not the top 25; three more named mutants, and no-send scenarios that never reach a hook site are exempt regression guards; AE3 and AE4 split by `score_cli`'s pre-admission and post-discovery cache answers; the smoke's `score_cli` call adds `params.clientInfo` and stays on the MCP legacy lane; U2's dev check uses `--test-scheduled`; the stripped set widens to `\p{C}`, `\p{Zl}` and `\p{Zp}`; OQ6 covers both full-sitemap walks, the search-presence one included; OQ7 records that `/privacy` does not list the `SCORE_TELEMETRY` dataset. P3: the Files list places each hook once, the runbook section and the cron constant keep their names, the shell-edit reason is corrected, the Authority line covers Product Contract Key Decisions, audit lane and MCP legacy lane are named apart, a no-score subject, the digest diagram's record, the migration check moves after the stack lands, the cap rationale names the unmeasured MCP count, and the view count is defined once. Owner questions: A became OQ6, B became OQ7, C is answered by R7, D by the brief's own ask for how a capped day shows up, so the digest line stays.
