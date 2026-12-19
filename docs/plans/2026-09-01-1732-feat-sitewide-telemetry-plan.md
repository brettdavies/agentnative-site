---
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
execution: code
product_contract_source: ce-brainstorm
title: "Sitewide telemetry - Plan"
type: feat
status: active
prs: ["#322"]
date: 2026-09-01
deepened: 2026-12-14
topic: sitewide-telemetry
---

# Sitewide telemetry - Plan

## Goal Capsule

- **Objective:** The operator can answer "is the agent-native bet working" — agent vs human share of consumption, by
  delivery surface, trending over months — from Cloudflare-hosted surfaces, alongside the full operational picture a
  site administrator expects (health, content, audience, real-user performance). A visitor can read exactly what is and
  is not collected. Adding a new measurement is one emit call that flows through every layer.
- **Means:** a managed export chain to an open-format lake (Key Decisions 2; KTD1–KTD3, KTD8), edge-injected Web
  Analytics (KTD5), and dashboard-side configuration recorded in the runbook wherever `wrangler.jsonc` cannot express it
  (KTD7).
- **Authority:** R-IDs win on required behavior. KTDs win on mechanism. This artifact is the parent view; the two child
  plans implement within it and are reconciled to it (see Alignment With Child Plans).
- **Execution order:** filename timestamps do not encode execution order. The config-wins milestone (U4 → U5) leads the
  telemetry family. The emitter plan is released, with page records in production since 2026-09-15, so the lake track
  runs U1 → U2 → U3 without waiting on another plan. The session identity plan runs last.
- **Execution profile:** the lake stands up staging-first, and its two audits gate production. Each operator-only step
  (OP1–OP7) comes before the agent step that needs it. The lake work ships as two PRs: PR A rewrites `/privacy`'s
  archive line once, true before and after the lake is enabled, and PR B carries U1–U3. Live-surface proofs close U1–U3,
  not a green suite.
- **Stop conditions:** stop and ask if
  - any record or export would carry a client IP or raw User-Agent (R5);
  - either environment's export audit finds identifying data in `Logs[]` or `Exceptions[]`;
  - a script other than the two site scripts has `logpush` on when a wizard runs (KTD2);
  - the lake sink runs only on an account-wide credential (R7, KTD8);
  - the stream the Logpush wizard creates requires a field outside the KTD2 allowlist;
  - lake usage leaves the included billing tiers.
- **Open blockers:** none in the repo. The lake waits on the operator-only steps OP1–OP4 (tokens and the Logpush
  wizard). The session plan's open questions block its work, not this contract.
- **Tail ownership:** ends when the Definition of Done table is green, the runbook reproduces every dashboard-side
  artifact, and the thesis query returns production rows.

---

## Product Contract

### Summary

Telemetry reads from three Cloudflare-hosted layers: a live 7-day window (Workers Logs with Query Builder charts) fed by
one central emitter, a platform-computed coarse zone layer (90 days via the `httpRequests1dGroups` daily rollups), and a
permanent open-format raw-event lake fed by the same emitter through managed export (Workers Logpush → Pipelines →
Iceberg on R2, read via the in-dash R2 SQL editor). Cloudflare Web Analytics ships as its own day-one milestone for Core
Web Vitals. This artifact also owns the visitor taxonomy with its shared-vs-unique datapoint contract, the launch
tracker set, the privacy posture page, the analytics runbook, and the alignment contract for the two child plans.

### Problem Frame

The telemetry work accreted through pivots — visitor analytics, a CF-only reporting constraint, an emitter refactor, a
session-identity split, a WebMCP fold-in — and the view that justified each piece lived only in conversation. Worse, the
accreted constraints made the primary metric structurally unanswerable: agent share is a custom dimension our own
records carry, Workers Logs retains those records for 7 days, and no Cloudflare chart surface could hold a months-long
custom-dimension trend. This contract re-derives the architecture from the primary job and records what the derivation
confirmed, what it overturned, and what it obligates the child plans to change.

### Key Decisions

- **Thesis validation is the primary job** (session-settled: user-directed — chosen over reader behavior, audience
  intelligence, or operational health as primary: the product's identity docs stake the site on agent consumption).
  Everything else is captured but allowed to compromise. Governs R1–R3.
- **The trend layer is a managed streaming lake** — Logpush → Pipelines → Iceberg on R2, read via the in-dash R2 SQL
  editor (session-settled: user-approved — chosen over daily aggregate snapshots and Analytics Engine dual-write: raw
  grain lets new metrics be computed retroactively from fields already captured; snapshots freeze dimensions at write
  time and AE has no CF-hosted viewer). Supersedes the earlier decision to save off `httpRequestsAdaptiveGroups` daily.
  Governs R7–R11.
- **Reporting is Cloudflare-hosted only; Grafana is rejected** (session-settled: user-directed — chosen over external
  observability stacks: no third-party infra). The lake's open format — Iceberg REST catalog, S3-compatible API, no
  egress fees — is the recorded exit path if that ever changes. Governs R7.
- **Web Analytics ships day one as its own milestone** (session-settled: user-directed — chosen over deferring browser
  RUM: Core Web Vitals wanted from launch). Governs R4, R13.
- **Journeys are within-window only** (session-settled: user-directed — chosen over persistent identifiers: cross-window
  linkage is deliberately given up, not deferred). Governs R5.
- **The zone stays on the free plan** (session-settled: user-directed — chosen over paid zone plans: coarse zone data is
  acceptable because the lake carries the rich trend). Governs R10.
- **The public surface exposes shares only, never actuals** (session-settled: user-directed — chosen over raw counts or
  full public dashboards). Constrains the deferred public stats surface; no active R.
- **WebMCP observability is established by spike before any co-browsing backend is designed** (session-settled:
  user-directed — chosen over designing the backend first: WebMCP tools generate zero origin traffic, so what is
  observable must be measured, not assumed). Governs R14.
- **Config-only milestones ship first** (session-settled: user-directed — chosen over emitter-first or lake-first
  sequencing: Web Analytics and Email Sending onboarding are dashboard tasks with no code dependency, so CWV and
  alerting accrue while the emitter work proceeds; the lake waits for its field-shape verification). Governs R4, R13,
  R16.
- **The disclosure ships with the beacon flip** (session-settled: user-approved — chosen over a disclosure gap or a stub
  page: the posture page is content-only and small, so R6 stays true from the first day the beacon runs). Governs R6,
  R13.
- **Field vocabulary stays Cloudflare-native, not OpenTelemetry** (session-settled: user-approved — chosen over adopting
  OTel semantic conventions: portability already comes from the open-format lake and the platform's OTel export switch;
  renaming would churn the documented `mcp.request` contract).

### Actors and the datapoint contract

- A1. **Operator** — reads every layer; the only audience for actuals.
- A2. **Browser human** — a person in a browser; the only actor the Web Analytics beacon can measure.
- A3. **Agent client** — non-browser consumers in the emitter plan's client taxonomy (ai-fetcher, ai-crawler,
  search-crawler, cli-client); identity comes from that taxonomy's own table, never a stored User-Agent.
- A4. **Co-browsing pair** — a human and an agent sharing one session (WebMCP and successors); server-side invisible
  today, measured per the spike (R14).

Which datapoints are shared across visitor classes and which are unique:

| Datapoint                                                                                        | A2 human | A3 agent                       | A4 co-browsing         |
| ------------------------------------------------------------------------------------------------ | -------- | ------------------------------ | ---------------------- |
| Path, delivery surface, status, latency, cache state                                             | yes      | yes                            | yes                    |
| Client class (closed taxonomy)                                                                   | yes      | yes                            | yes                    |
| Browser family, `major.minor`, engine, OS                                                        | yes      | no                             | yes                    |
| Agent product name                                                                               | no       | yes                            | pending spike          |
| Session journey key (within-window; page-serving records only, never `mcp.request`/`score.tier`) | yes      | pending shared-egress analysis | yes                    |
| Core Web Vitals / RUM                                                                            | yes      | no                             | partial (browser side) |
| MCP method, outcome, `ms_bucket`                                                                 | no       | yes (MCP surface)              | pending spike          |
| Co-presence signal                                                                               | no       | no                             | pending spike          |

### Requirements

**Measurement jobs**

- R1. Agent-vs-human share of consumption, by delivery surface (HTML, markdown, MCP), is queryable over a months-long
  horizon from a Cloudflare-hosted surface. The headline agent numerator is ai-fetcher, cli-client, and MCP-surface
  traffic. Crawler traffic (ai-crawler and search-crawler together) reports as one separate top-level series, broken out
  by ai vs search — and by named crawler where the taxonomy knows it — at the granular tier; it is never folded into the
  headline share. Unknown-class traffic joins no numerator and reports as its own line.
- R2. Every page-serving record carries a client class from the emitter plan's closed taxonomy; agent identity derives
  from that module's table, never from stored User-Agent text.
- R3. Operational health (errors, latency, cache behavior, status codes) and content effectiveness (top paths, entries)
  are readable without custom queries in the live layer and the built-in zone dashboards; the zone's 90-day coarse
  horizon is reached through Custom Dashboards over the daily-rollup dataset.
- R4. Core Web Vitals and browser RUM are captured for A2 visitors from day one.
- R17. Within-window journeys are derivable from page-serving records via a non-persistent session key; the derivation
  mechanics live in the session identity plan under R5's constraints.

**Privacy posture**

- R5. No client IP and no raw User-Agent is stored in any record the site writes **or exports** — the Logpush job's
  field selection is audited the same way as the platform-key audit, so the export envelope cannot reintroduce what the
  records exclude. The audit completes and is recorded before the first Logpush job is enabled: a violation in the live
  layer expires in seven days; one in the lake is permanent.
- R6. The posture — what is derived, what is discarded, how long each layer retains records (including the lake's
  operator-controlled indefinite tier), what an operator can and cannot do, and the RUM beacon — is published where a
  visitor can read it.

**Pipeline shape**

- R7. Every reporting surface is Cloudflare-hosted, and the trend store stays open-format (Iceberg/Parquet in the site's
  own R2 bucket) so external engines can read it without migration. The bucket, its catalog, and every credential minted
  for the pipeline are operator-only and least-privilege — no public read path — with each credential's scope recorded
  per R15.
- R8. Raw events flow to the lake continuously through managed configuration (Logpush → Pipelines → Iceberg), not
  scheduled first-party code.
- R9. Every field the emitter writes is indexed in the live layer and lands queryable in the lake.
- R10. Retention tiers: live 7 days (platform cap); zone 90 days via the `httpRequests1dGroups` daily rollups (the
  built-in zone dashboards and the adaptive datasets window far shorter on the free plan); lake indefinite
  (operator-controlled R2 storage).

**Extensibility**

- R11. Adding a tracker is one emit call through the central emitter; its fields become queryable in the live layer and
  the lake without pipeline re-plumbing. Backfill is possible for metrics derivable from fields already present in the
  lake's history; fields a new tracker introduces accrue only from its first emit.
- R12. Launch ships the comprehensive tracker set — `page.request`, `mcp.request`, `score.tier`, web-audit run/error
  events, alert outcomes — with the scope vocabulary registered in one place.

**Operator intelligence**

- R13. Web Analytics is enabled as its own milestone: beacon on HTML pages, CWV read in its own Cloudflare dashboard,
  disclosed under R6, and the R6 posture page ships in the same milestone, with the beacon flip.
- R14. What the WebMCP layer can observe is established by the emitter plan's spike before any co-browsing telemetry
  backend is designed.
- R15. Every dashboard-side configuration that `wrangler.jsonc` cannot express — Logpush jobs, Pipelines streams and
  sinks, the data catalog, Web Analytics, any zone rules — is recorded in the analytics runbook with where and how it
  was configured.
- R16. Operator alerting standardizes on the repo's dormant KV-deduped email path over Cloudflare Email Sending once
  provisioned; no third-party alerting is introduced.
- R18. A stalled or failing lake export (the Logpush job or the Pipelines sink) is detected and alerted through the R16
  path well inside the live layer's 7-day window; the staleness check is recorded in the analytics runbook per R15.

### Key Flows

```mermaid
flowchart TB
  E[Central emitter - one structured object per event] --> WL[Workers Logs - 7d live, Query Builder charts]
  WL --> LP[Workers Logpush - trace events]
  LP --> PL[Pipelines - managed transform]
  PL --> IC[Iceberg tables on R2 - permanent]
  IC --> SQL[R2 SQL editor in CF dash]
  Z[Zone analytics - platform] --> ZD[90d coarse charts in CF dash]
  B[Web Analytics beacon - HTML only] --> WA[CWV charts in CF dash]
```

- F1. **Event lifecycle.**
  - **Trigger:** any request or Worker event, including cache-HIT pages served by the gateway alone.
  - **Steps:** the emitter writes one structured object; Workers Logs indexes every field for the live window; Logpush
    ships the trace event; Pipelines transforms and sinks it into the Iceberg table; the operator queries history in the
    R2 SQL editor.
  - **Covers:** R8, R9, R10.
- F2. **Adding a tracker.**
  - **Trigger:** a new measurement need is identified.
  - **Steps:** register the scope in the emitter vocabulary; add one emit call; fields are live in Query Builder the
    same day and in the lake at the next sink flush; optionally save a query for it.
  - **Covers:** R11, R12.

### Acceptance Examples

- AE1. **Covers R11.** Given the launch pipeline, when a developer adds a new tracker with two new fields via one
  emitter call, then those fields filter and group in Query Builder that day and appear as queryable lake columns with
  no Logpush or Pipelines edit.
- AE2. **Covers R1, R9.** Given a page served from the edge cache without the inner Worker running, when the gateway
  handles it, then a `page.request` record with its client class reaches both the live layer and the lake.
- AE3. **Covers R5.** Given any record in the live layer or the lake, when inspected across emitted fields and the
  platform/export envelope, then no client IP and no raw User-Agent appears.

### Success Criteria

- The thesis query — agent share by delivery surface, weekly — runs in the in-dash R2 SQL editor with history bounded
  only by the lake's accrual since launch.
- A new tracker reaches live queryability and the lake in under an hour of work end to end.
- `ce-doc-review` of both child plans against this artifact surfaces no contradiction.
- Monthly telemetry cost stays at ~$0 at current traffic: all usage inside the Workers Paid included tiers.

<!-- ce-section: work-relationships -->

### How This Work Fits Together

This artifact owns the parent view and the sitewide layer: lake configuration, Web Analytics enablement, the privacy
posture page, the analytics runbook, and the taxonomy contract. The breakdown below is the current understanding, not a
committed roadmap.

- **Thesis-accrual start** — the critical-path milestone: classified `page.request` records flowing to the lake. Page
  records have been in production since 2026-09-15 (release #369) and the lake has received none, so lake history starts
  at U2's enable date and earlier page history is unrecoverable. Each day before U2 is a day of thesis history lost, so
  U2 runs as soon as U1's gates are green.
- **Emitter plan** (`docs/plans/2026-09-01-0042-refactor-structured-log-emitter-plan.md`) — Enables R2, R9, R11, R12.
  Keeps its 13-unit shape; this artifact absorbs the "why" so that plan stays mechanism-only. Released (#330, #331).
- **Session identity plan** (`docs/plans/2026-09-01-1152-feat-telemetry-session-identity-plan.md`) — Carries R17's
  journey mechanics under R5's privacy constraints. Depends on the emitter plan's `page.request` record and platform-key
  audit; blocked on its own three open questions.
- **CWV milestone** (R13) — Can proceed independently of everything above; it carries the R6 posture page with it.
- **Operator chart surface** — later area: a small operator-only page rendering thesis charts from scheduled R2 SQL
  results. Depends on the lake being proven. Still to decide: operator auth model.
- **Public shares-only surface** — later area on the same pipeline as the operator surface, with the shares-only
  redaction rule already settled. Enables the marketing/proof job.
- **Live-scoring Analytics Engine datasets** — existing and unchanged; not extended by this architecture
  (`docs/runbooks/live-scoring-analytics.md`).

### Alignment With Child Plans

What each child plan carries so every artifact reflects this contract:

1. Emitter plan: its emit-site inventory covers `src/worker/audit-web/audit-log.ts` and `src/worker/notify.ts`, whose
   `JSON.stringify` wrappers migrate to object emission, including the `audit-log.ts` header-comment correction —
   stringified fields index as `message` only. `tests/web-audit-observability.test.ts` sits on its string-assertion test
   list.
2. Emitter plan: the `WEB_AUDIT_DEBUG` verbosity convention (staging always-verbose, production transient `--var`) is an
   emitter-level debug tier (its KTD16), not a per-subsystem flag.
3. Emitter plan: its UA-classification units state the boundary against `src/shared/user-agents.ts` (outbound probe
   UAs), so the repo's two user-agent modules have a stated owner each.
4. Session identity plan: derivation reads only `CF-Connecting-IP`, and IPv6 addresses reduce to a routing prefix before
   keying — otherwise one /64 holder mints unlimited fresh identities.
5. Session identity plan: its platform-key question (OQ4) covers the Logpush export envelope, per R5.
6. Both plans cite this artifact by repo-relative path as the parent view instead of restating rationale.
7. Session identity plan: the within-window guarantee holds over the lake's indefinite retention — window salts are
   random and destroyed at rotation, and rotation cadence is weighed against permanent storage rather than the 7-day
   live window, so no retained secret can relink historical lake records.
8. Session identity plan: before journey keys extend beyond browser-class records, shared-egress analysis establishes
   whether an address-derived key groups anything meaningful for agent traffic leaving datacenter IP pools.
9. Emitter plan: UA derivation, client classification, and the page record (its U11, U12, U10) land ahead of the bulk
   console migration, so thesis-accrual start does not wait on the 40-site sweep.
10. Emitter plan: released. Its page record reached production on 2026-09-15, ahead of U1's gates, so lake history
    starts at U2's enable date (How This Work Fits Together).

### Scope Boundaries

**Deferred for later**

- Operator chart surface and public shares-only surface — same pipeline, later areas (see How This Work Fits Together).
- Pulling CWV/RUM data into the lake — planning-time docs check; not needed for launch.
- Sequence and funnel precompute — needs cross-request state; revisit only with a concrete question that filter/group
  cannot answer.

**Outside this work's identity**

- Grafana or any external observability stack at launch; OTel semantic-convention renaming; cross-window visitor
  linkage; raw counts on any public surface; a paid zone plan.

### Dependencies / Assumptions

- Usage-billed tiers verified against the Cloudflare docs on 2026-12-14: Workers Logpush includes 10M requests/month,
  then $0.05/million; Basin Pipelines includes 50 GB/month of SQL transforms and 50 GB/month of sink delivery, then
  $0.04/GB and $0.06/GB for Iceberg; Basin SQL includes 10 GB scanned/month, then $0.0025/GB; Basin Catalog includes 1M
  operations and 10 GB plus 1M objects compacted per month; snapshot expiration is free; Workers Logs caps at 7 days.
  Production ran about 250,000 invocations in the 30 days to 2026-12-14.
- Assumption: the gateway invocation produces a trace event on cache HITs (the gateway runs on every request), so the
  export covers HIT-served pages.
- Assumption, spike-gated: queries can reach structured fields inside the trace event's `Logs[]` array with no transform
  edit per new field. Basin SQL supports no `UNNEST`, so U1 proves this with KTD3's bounded index join; if the gate
  fails, R11's no-re-plumbing property needs a different sink shape before production config exists.
- Email Sending is onboarded and both environments bind `EMAIL` (`docs/runbooks/sitewide-analytics.md` § Email Sending
  onboarding).
- No Cloudflare-managed alert product for Worker error rates was found (docs search 2026-09-01) — hence R16 builds on
  the repo's own path.

### Outstanding Questions

**Blocking:** none. The export field audit is KTD2 and U1; the field-shape verification is KTD3 and U1; launch tracker
field lists are the emitter plan's.

**Deferred to implementation**

- Whether CWV/RUM data can later be pulled into the lake, and Web Analytics' observed retention — recorded in the
  runbook after enablement (U6).
- Operator auth model for the future chart surface — owned by that later area, not this plan.
- The largest `Logs[]` length per invocation, which sizes KTD3's index: U1 records it.
- The Logpush wizard's exact screens and labels: U1 records them in the runbook as run.

**Gate on merging:** PR B merges once OP1–OP4 are done and U2's production export audit is recorded clean
(Implementation Units).

### Sources

- Cloudflare docs MCP, 2026-09-01: R2 SQL in-dash editor (changelog 2026-07-08); Pipelines as native Logpush destination
  for `workers_trace_events` (zone datasets are Enterprise-gated; account-scoped trace events are not); Pipelines and R2
  SQL billing enabled 2026-08-03 with the included tiers named above; Workers Observability visualizations (changelog
  2026-02).
- Repo: `wrangler.jsonc:33-47` (cache-enabled `Cached` export; observability at 100% sampling); 40 `console.*` sites
  under `src/worker/`; `src/worker/audit-web/audit-log.ts` and `src/worker/notify.ts` (PR #319, stringified emissions
  and the dormant email path); `src/shared/user-agents.ts` (PR #320);
  `docs/plans/2026-08-26-001-feat-mcp-baseline-adoption-plan.md:1080-1092` (the `mcp.request` contract and its exclusion
  line); `AGENTS.md:163`; `docs/runbooks/live-scoring-analytics.md`.
- Cloudflare docs, fetched 2026-12-14: Basin Pipelines (Logpush as a source, sinks, the Basin Catalog sink, pricing,
  limits); Basin Catalog (manage catalogs, table maintenance, role-based access control, pricing); Basin SQL
  (limitations, pricing); Logpush (enable Basin Pipelines, API configuration, permissions); Workers pricing; the public
  API schema (`cloudflare/api-schemas`) for permission groups.
- Read-only account checks, 2026-12-14: no streams, sinks, or pipelines exist; both lake buckets hold 0 objects; the
  local `CLOUDFLARE_API_TOKEN` (a User API token) gets authentication error 10000 from the catalog and Logpush APIs;
  both site scripts have `logpush: true` and both render Workers `false`.
- Solutions corpus: cookieless allowlisted-event beacon for AE; fail-closed rate limiting on the platform-trusted IP
  header with IPv6 prefix reduction; Workers Logs object auto-extraction (do not pre-stringify); CI audit counting raw
  emit calls outside the log module; zone rules are dashboard/Rulesets-API only — record them in a runbook; kill
  switches are secrets, not vars; a new content page requires three coordinated registrations in `src/build/`; per-env
  wrangler override blocks replace whole sibling objects (inheritance trap); R2 freshness must be verified through the
  Worker read path, never `wrangler r2 object get`; CSP and beacon changes are verified on the served edge response;
  a freshness monitor scopes past compaction and fails closed on its own list failure.

---

## Planning Contract

**Product Contract preservation:** R-IDs unchanged. Dependencies, Sources, the thesis-accrual line, and Alignment item
10 are restated against the platform and repo on 2026-12-14.

**Product names.** Cloudflare's current names for Pipelines, R2 Data Catalog, and R2 SQL are Basin Pipelines, Basin
Catalog, and Basin SQL; the Product Contract's names refer to the same products. The repo's Wrangler (4.169.1) serves
both command families (`wrangler pipelines`, `wrangler r2 bucket catalog`, and `wrangler basin …`). `RELEASES.md` and
`tests/wrangler-config.test.ts` keep `wrangler r2 bucket catalog`, and the REST API keeps `/r2-catalog` and
`/pipelines/v1`.

### Key Technical Decisions

- KTD1. **The lake is one Logpush → Basin Pipelines → Iceberg chain per environment, into a dedicated bucket pair.**
  Buckets `anc-telemetry-lake` / `anc-telemetry-lake-staging` each run Basin Catalog with compaction (128 MB target) and
  snapshot expiration (older than 7 days, keep the last 10). Each environment has one Logpush job on
  `workers_trace_events` whose Basin Pipelines destination owns one stream, one Iceberg sink (namespace `telemetry`,
  table `trace_events`, roll interval 300 s), and one pipeline named `anc_telemetry_<environment>`; the stream is
  `anc_telemetry_<environment>_stream` and the sink `anc_telemetry_<environment>_sink`, the names the pipeline SQL's
  `INSERT INTO` and `FROM` clauses carry. The Logpush
  dashboard wizard creates the job with its stream, sink, and pipeline; it is the only documented way to create that
  destination, since the Logpush API lists no Basin Pipelines scheme (docs and API schema, 2026-12-14). Every later read
  and change goes through the CLI or API. Instantiates the streaming-lake Key Decision (session-settled: user-approved —
  chosen over aggregate snapshots and AE dual-write) and Governs R7, R8. Dedicated buckets keep the permanent store's
  lifecycle and credentials isolated from `anc-score-cache`, whose prefix-scoped lifecycle rules must never touch lake
  data.
- KTD2. **The export is a field allowlist, enforced at the job and again in the pipeline; `Event` stays out until an
  export audit clears it.** The allowlist names exactly `EventTimestampMs`, `EventType`, `Outcome`, `ScriptName`,
  `ScriptVersion`, `Exceptions`, `Logs`; the dataset defines no top-level client-IP or User-Agent field (runbook §
  Field-selection audit). Two layers carry it:
  - the Logpush job's `output_options.field_names`, with the job's top-level `filter` (an escaped JSON string with a
    `where` key, not part of `output_options`) of `ScriptName` `eq` the environment's script name, so nothing else
    leaves the edge. The match is exact: `agentnative-site` is a prefix of `agentnative-site-staging`;
  - the pipeline SQL, entered in the wizard's Custom SQL step or created through the API, which selects only those
    columns where `ScriptName` equals that name, with every column double-quoted because Pipelines SQL folds an unquoted
    identifier to lower case, so the lake holds no other field even if the job's options are wrong.

  The wizard has no field or filter step (Dataset, Destination, Transform, Review), and `workers_trace_events` is
  account-scoped, so until the PUT lands the new job carries every field, `Event` included, from every script with
  `logpush` on, the other environment's script among them. Both site scripts therefore stop exporting (`logpush` set to
  false through the Workers script-settings API) from before the wizard runs until the job carries the allowlist and
  filter. Any other script on the account with `logpush` on is a stop. A delivered batch cannot show `Event`, because
  inspecting it would mean exporting it; the live layer's invocation envelope carries the client address and User-Agent
  (runbook § Platform keys that carry the client address), so U1's audit does not clear it. Adding `Event` after a later
  audit clears it needs a new sink and table, because only a sink's credentials and rolling policy, and nothing in the
  pipeline SQL, can change after creation. Job updates replace the options object wholesale, so the committed config
  export (`.cloudflare/telemetry-lake/<environment>/logpush-job.json`) holds the full object, with the
  credential-bearing destination value replaced by a placeholder. Governs R5.

- KTD3. **Pipeline SQL lifts no field; queries reach console records through a bounded index join.** The pipeline
  projects and filters (KTD2) but never unnests or lifts fields out of `Logs[]`: a lifted schema needs a pipeline edit
  per new field, which R11 forbids, and pipeline SQL cannot change after creation. Basin SQL supports no `UNNEST` or
  `LATERAL` (limitations page, 2026-12-14), so a query cross-joins `trace_events` to an index, reads `Logs[i]` for each
  index up to the row's array length, and extracts emitter fields from that record's message. Basin SQL is read-only,
  needs a real table in every `FROM`, and offers no `VALUES` row source or table function, so the index is a derived
  table built inside the query: `row_number()` over a bounded, time-filtered scan of `trace_events` itself, with no
  persistent index table. Arrays are 1-based. The index must reach past the longest `Logs[]` seen, and each canonical
  query also returns that maximum so an undercount shows. The extraction form (struct field access or JSON functions)
  follows from the column types of `Logs` and `Exceptions`, which U1 step 4 records from the stream schema.
  U1 proves the thesis query this way before production config exists. Considered and not chosen: a second pipeline per
  environment that unnests `Logs[]` into a per-record table, which doubles the sinks to keep healthy for a query shape
  the index join serves at this volume. Governs R9, R11.
- KTD4. **Stall detection reads the newest data file the sink wrote, through a Worker binding on a daily cron.** The
  daily `0 6 * * *` expression runs beside the weekly one, declared per environment; the scheduled handler dispatches on
  the cron string. Freshness is the upload age of the newest sink-written data file: a key under the catalog root,
  inside a table's `data/` directory, whose file name does not start with `compacted-`. Compaction writes its output
  into the same `data/` directory under that file-name prefix (Basin Catalog table maintenance, 2026-12-14), so a prefix
  alone cannot exclude it, and metadata files change on every commit and every snapshot expiration. The rule names no
  per-table identifier, so one value serves both environments; if the two recorded roots differ (a per-catalog
  identifier in the path), the prefix is the longest prefix they share, since each bucket holds only catalog data and
  the `data/` and file-name rule does the scoping. A shared prefix that comes out empty stops U3 for a re-plan, because
  `''` is the module's unrecorded sentinel. U1 records the layout that confirms it; a layout that contradicts the
  `data/` and `compacted-` rule stops U3 for a re-plan. A breach alerts via the KV-deduped email path. No stored
  credential, and Worker-path reads only — the CLI read path can serve stale copies. Governs R18.
- KTD5. **Web Analytics arrives by zone-level edge auto-injection.** The CSP already allowlists the beacon origins and
  an e2e test pins the header; enablement is a dashboard action. The free plan allows zero injection rules, so the
  beacon covers all zone HTML — acceptable because the zone serves only this site and staging lives outside the zone.
  Governs R4, R13.
- KTD6. **The posture page is an ordinary content page.** Prose only — the markdown twin serves content verbatim, so no
  widgets — registered in the three required build locations, linked from the footer meta row, and folded into the llms
  surfaces automatically. Governs R6, R13.
- KTD7. **The runbook owns only what wrangler cannot express.** Logpush jobs (full options objects), pipeline, stream,
  sink, and catalog names, every credential minted for the pipeline (name, permission groups, scope, expiry, consumer,
  and the 1Password item that holds it), Web Analytics enablement and observed retention, the R3 Custom Dashboard, Email
  Sending onboarding state, and the canonical saved queries. Bindings, crons, and vars stay in `wrangler.jsonc` under
  the existing test guards. Governs R15.
- KTD8. **Lake credentials are per-environment, bucket-scoped, and separate from the deploy token.** Three kinds, the
  first two minted by the operator (OP1, OP2):
  - a **setup token**, expiring after 30 days, for the catalog, maintenance, Logpush, pipeline, script-settings, and
    verification-query calls U1 and U2 make. Widening `CLOUDFLARE_API_TOKEN` or the `CF_API_TOKEN` deploy secret instead
    would give every CI deploy Logpush and catalog write;
  - one **lake writer** per environment: an Account API token scoped to that environment's catalog and bucket, used as
    the sink's catalog token and as the catalog's maintenance credential;
  - one read-only **lake reader**, expiring after one year, with Workers R2 SQL Read, Workers R2 Data Catalog Read,
    and Workers R2 Storage Bucket Item Read, which runs the canonical queries and the export audit from the command
    line once the setup token lapses. The runbook's Credentials section marks it pending until the item exists and
    has run a count query on each lake.

  A writer is minted through the API with one policy that pairs Workers R2 Data Catalog Write with Workers R2 Storage
  Bucket Item Write on the environment's bucket resource (`com.cloudflare.edge.r2.bucket.<account>_default_<bucket>`),
  the form the Basin Catalog docs give for API-minted tokens. The API names no resource string for a Basin Catalog
  Object, so the dashboard's object-level grant is not used. Each writer's isolation is proved live: it lists its own
  catalog's namespaces and is refused the other's. The sink docs ask for R2
  Admin Read & Write, which spans every bucket, so U1 checks that the sink runs on the scoped writer, and a sink that
  needs an account-wide token is a stop (R7). The operator also reads the canonical queries in the dashboard's Basin
  SQL editor. Governs R7, R15.

### Operator-only steps

Each step needs the account's Super Administrator. Permission groups use the API names from the public API schema; the
dashboard may label them with Basin names and Read/Edit levels. Each token goes into 1Password vault `secrets-dev` under
a name the operator picks, and the runbook's Credentials section records it per KTD7.

| Step | What the operator does | Where in the dashboard | Permission groups and scope | Cost |
| ---- | ---------------------- | ---------------------- | --------------------------- | ---- |
| OP1 | Mint the setup token (KTD8), expiring in 30 days | Manage Account → Account API Tokens → Create Token → Custom token | Account: Workers R2 Data Catalog Write, Pipelines Write, Logs Write, Workers Scripts Write, Workers R2 SQL Read; Workers R2 Storage Bucket Item Read on both lake buckets | None |
| OP2 | Mint the two lake writers (staging, production), which become the catalogs' maintenance credentials, and the two sink tokens, no expiry, after U1 step 1 enables the catalogs | Same page, or the token API with the same policy | Workers R2 Data Catalog Write and Workers R2 Storage Bucket Item Write in one policy on the environment's bucket resource (`com.cloudflare.edge.r2.bucket.<account>_default_<bucket>`) for a writer; Workers R2 Data Catalog Write at account scope and Workers R2 Storage Bucket Item Write on the environment's bucket resource for a sink token, because the sink refuses a catalog group scoped to a bucket resource | None |
| OP3 | Run the Logpush wizard for staging, once the agent has paused export on both site scripts (U1 step 2) | Account → Logpush → Create a Logpush job → **Basin Pipelines** | Dashboard session | Logpush: 10M requests/month included, then $0.05/million. Transforms and Iceberg sink: 50 GB/month each included, then $0.04/GB and $0.06/GB |
| OP4 | Build production through the API instead of the wizard, with the Logpush job created `enabled: false`, so no wizard runs and no script pauses (U2; Brett, 2026-12-15) | Account API Tokens for the production sink token and the Pipelines Send token | Pipelines Send at account scope, and the sink token of OP2 | Same tiers; production's ~250,000 invocations/month use about 2.5% of the Logpush tier |
| OP5 | Revoke any token the wizard minted, after the agent moves the sink to its sink token and the job's destination carries the environment's Pipelines Send token, or on any stop once the job reads back `enabled: false` and any purge is recorded | Account API Tokens, or R2 → Manage API tokens, wherever the wizard created it | None | None |
| OP6 | Revoke the setup token once U2's production export audit is recorded (clean, or its purge recorded) and every canonical query has run against production: the audit, the queries, and a purge's job disable and pipeline and sink deletion all run on it | Account API Tokens | None | None |
| OP7 | Optional: save the canonical queries in the Basin SQL editor | Basin Catalog → the production catalog → SQL editor | Dashboard session | 10 GB scanned/month included, then $0.0025/GB; 10 MB minimum per query |

Wizard inputs for OP3 and OP4:

- dataset **Workers trace events**; pipeline name `anc_telemetry_staging` or `anc_telemetry_production`; stream and
  sink names per KTD1 wherever the wizard asks for them;
- destination: the environment's lake bucket, format **Basin Catalog (Apache Iceberg)**, namespace `telemetry`, table
  `trace_events`, roll interval 300 s;
- transform: **Custom SQL**, the environment's KTD2 statement as the config export holds it (`pipeline.sql`). If the
  wizard assigns its own stream or sink names, put the names it shows into the statement's `INSERT INTO` and `FROM`
  clauses and change nothing else. If the wizard rejects the statement, cancel before Review, so no job is created, and
  hand the error to the agent;
- credentials: accept the token the wizard mints; U1 step 4 moves the sink to the environment's sink token.

Paid toggles the agent turns on with the setup token, all usage-billed on the account's existing R2 and Workers Paid
subscriptions; minting OP1 is the operator's go for them:

- Basin Catalog: 1M catalog operations/month included, then $9.00/million.
- Compaction: 10 GB and 1M objects processed/month included, then $0.005/GB and $2.00/million objects.
- Snapshot expiration: free.
- R2 storage: 10 GB-month included; Standard storage is $0.0185/GB-month from 2027-01-01.

At current traffic every dimension stays inside its included tier, which keeps the ~$0 success criterion; leaving a tier
is a stop condition.

### High-Level Technical Design

Directional, not prescriptive: the setup protocol for one environment, staging first (U1) and production second (U2).

```mermaid
sequenceDiagram
  participant Op as Operator (dashboard)
  participant Ag as Agent (setup token)
  participant CF as Cloudflare account
  Op->>CF: OP1 setup token
  Ag->>CF: enable Basin Catalog on the bucket
  Op->>CF: OP2 lake writer
  Ag->>CF: compaction and snapshot expiration, writer as service credential
  Ag->>CF: script-settings logpush=false on both site scripts (export paused; deploy workflow disabled)
  Op->>CF: OP3 or OP4 wizard: stream, Iceberg sink, KTD2 pipeline SQL, Logpush job
  Ag->>CF: read job, stream schema, sink, pipeline
  alt stream requires a non-allowlist field, the PUT is refused, or sink fails on the scoped writer
    Ag->>CF: job enabled=false; deploy workflow re-enabled once the job reads back disabled
    Ag-->>Op: stop and ask (R5 or R7); wizard-minted token handed to OP5
  else
    Ag->>CF: PUT job (field_names allowlist, top-level ScriptName eq filter); move the sink to the writer if needed
    Ag->>Ag: wait out the job change's propagation (about 10-15 minutes)
    Ag->>CF: script-settings logpush=true on both scripts (export resumes; deploy workflow re-enabled)
    Ag->>CF: pipeline running, data files land, Basin SQL rows
  end
```

U1's gates:

| Gate | Evidence | On failure |
| ---- | -------- | ---------- |
| Allowlist before export | the job's options read back with exactly KTD2's fields and the staging filter while export is paused | fix the options before resuming; if the API refuses the PUT, set the job's `enabled` to false, keep export paused, stop |
| Script isolation | Basin SQL finds only `agentnative-site-staging` in the table's `ScriptName` column | disable the job, purge as the export audit does, stop |
| Scoped credential | the pipeline is `running` on the staging sink token, and the wizard-minted tokens are handed to OP5 | stop and ask (R7) |
| Field shape | the thesis-shaped query returns rows through KTD3's index join, and a throwaway field is queryable with no pipeline change | stop; re-plan the sink shape (KTD3's considered alternative) |
| Export audit | a day of staging rows shows no client IP or User-Agent in `Logs` or `Exceptions` | disable the job, delete the pipeline and its sink, drop the table with purge through the catalog using the writer (U1 step 8, never by deleting objects), record the purge, stop |
| Layout | data files, `compacted-` files, and metadata sit where KTD4 says | stop U3 for a re-plan |

### Assumptions

- The sink writes data files in a table `data/` directory under the catalog root, and compaction writes `compacted-`
  files into the same directory (KTD4); U1 records the actual layout and U3 consumes it.
- The wizard's Custom SQL step accepts the KTD2 projection, and the stream it creates requires no field outside the
  allowlist; U1 checks both before export resumes.
- Email Sending is onboarded, so a production breach emails the operator; staging stays log-only (runbook § Lake
  freshness check).
- Web Analytics retention is undocumented; the runbook records what the dashboard shows after enablement.

### Sequencing

Config-wins milestone: U4 (posture page) is in production; U5 (beacon flip) is independent of the lake track. Lake
track: OP1 → U1 (staging lake, both audits, the recorded layout) → U2 (production lake, as soon as U1's gates are green)
→ U3 (arm the stall check from U1's layout; production arms when the release carrying PR B deploys). U4's archive line
ships first as PR A and stays true across U2's enable date, so no release races that date. The release carrying PR B
is cut as soon as PR B merges, so production's stall check arms promptly. U6 accretes from U1 onward and closes last.

---

## Implementation Units

The lake work ships as two PRs, grouped below; the repo's branch and stack rules apply (`RELEASES.md`). U5 and U6 are a
separate track outside this grouping.

### PR A: state the archive tier's collection rule (U4)

Waits on: nothing.

#### U4. Publish the privacy posture page

- [x] Built in #322 and in production.
- [x] Archive line (PR A): the live line implies the archive tier holds raw events, and it holds none. Rewrite it once,
  in a form true before and after U2 enables production export: what the tier holds (KTD2's allowlisted trace-event
  fields), that it collects only from the date its export is enabled, and its retention. It names no date, claims
  neither that records exist nor that none do, keeps its place among the six tiers, and no later unit edits it. Files:
  `content/privacy.md`. Verified by `bun test tests/build.test.ts` and, after release, the served page and
  its markdown twin.
- **Goal:** A visitor can read the full posture (R6) before the beacon runs.
- **Requirements:** R6, R13 (KTD6)
- **Dependencies:** none — first unit to ship.
- **Files:** `content/privacy.md` (new), `src/build/07-subpages.mjs`, `src/build/10-sitemap.mjs`, `src/build/shell.mjs`
  (footer meta row link), `tests/build.test.ts`, `tests/e2e/flows.e2e.ts` (visit the page).
- **Approach:** a prose-only page covering R6's enumeration — what is derived (client class, browser family,
  `major.minor`, engine, OS, the within-window journey key), what is never stored or exported (client IP, raw
  User-Agent, per R5), per-layer retention including the lake's operator-controlled indefinite tier (per R10), what an
  operator can and cannot do (no cross-window linkage, per the settled journeys decision), the RUM beacon and what
  Cloudflare collects through it, and the shares-only public posture. Cite the governing R-IDs; do not restate
  mechanics.
- **Test scenarios:**
  - Build: the page and its markdown twin emit with title and description frontmatter, and the llms surfaces include
    them.
  - Guard: the content file carries no interactive widgets (the existing no-form-widgets guard covers it).
  - e2e: the HTML page returns 200 and the twin returns the markdown — asserted against the served output.
- **Verification:** `bun test tests/build.test.ts` and the e2e flow green; the served staging page verified over HTTP.

### PR B: stand the lake up and arm its alert (U1, U2, U3)

Waits on: PR A in production before OP4. PR A ships apart because the live `/privacy` line implies records the tier does
not hold and names none of the fields it will hold, so it must be corrected before production export starts. PR B merges
once OP1–OP4 are done and U2's production export audit is recorded clean; U3's staging and production proofs run after
merge and release. If the Layout gate stops U3, PR B merges without the `lake-freshness.ts` change once U2's gates pass
(the prefix stays `''`, so the check keeps failing closed), and U3 lands in a follow-up PR after its re-plan.

#### U1. Stand up the staging lake and run both audits

- [ ] Partly built in #322: the `TELEMETRY_LAKE` binding pair, `logpush: true` in both envs, both buckets (created
  2026-09-02), and the runbook with its field-selection audit. Not done: the catalogs, credentials, Logpush job, export
  audit, and sink layout. Both buckets hold 0 objects (2026-12-14).
- **Goal:** The full export chain works against staging traffic, and the field-shape and export-privacy gates are
  answered with recorded evidence.
- **Requirements:** R5, R7, R8, R9, R11 (KTD1, KTD2, KTD3, KTD8)
- **Dependencies:** OP1; OP2 (both writers) after step 1; OP3 at step 3.
- **Files:** `RELEASES.md` (§ R2 telemetry-lake catalog: catalog-level compaction (`--target-size 128`) and snapshot
  expiration (`--older-than-days 7 --retain-last 10`, since Wrangler defaults to 30 days and 5 snapshots) take the
  writer as `--token`, read through the 1Password script; the pinned `catalog enable` lines stay),
  `docs/runbooks/sitewide-analytics.md` (lake state, the staging Custom SQL and job options, Credentials, Export audit,
  Sink layout), `scripts/ops/export-telemetry-lake.sh` with its test `tests/export-telemetry-lake-script.test.ts`, and
  the config export `.cloudflare/` (`README.md` and `telemetry-lake/<environment>/`). `wrangler.jsonc` and its guards
  are done.
- **Approach:**
  1. Enable Basin Catalog on both buckets with the setup token and confirm with `catalog get`. After OP2, enable
     catalog-level compaction (128 MB) and snapshot expiration (7 days, keep 10) on each bucket with its writer as
     `--token`. Both environments' KTD2 statements, committed in the config export, read:
     `INSERT INTO anc_telemetry_<environment>_sink SELECT "EventTimestampMs", "EventType", "Outcome", "ScriptName",
     "ScriptVersion", "Exceptions", "Logs" FROM anc_telemetry_<environment>_stream WHERE "ScriptName" = '<script>'`.
  2. The field-selection audit recorded on 2026-09-02 satisfies R5's before-enable gate; step 8 is its live
     confirmation. Read every script's `logpush` setting on the account; one outside the two site scripts is a stop
     (KTD2). Pause export on both site scripts: set `logpush: false` on `agentnative-site-staging` and
     `agentnative-site` through the script-settings API, because the wizard's unfiltered job would otherwise carry
     production's `Event` envelope into the staging stream. Hold deploys until step 5 with `gh workflow disable
     deploy.yml`, because any code push to `dev` deploys staging and restores `logpush: true` from `wrangler.jsonc`.
  3. OP3: the operator runs the wizard for staging.
  4. Read back the job, stream, sink, and pipeline through the API and `wrangler pipelines … get`, and record the column
     types of `Logs` and `Exceptions` (KTD3). Stop (R5) if the stream schema marks a field outside the allowlist as
     required. Set `output_options.field_names` and the top-level `filter` per KTD2 with one `PUT
     /accounts/{account_id}/logpush/jobs/{job_id}` carrying the full options object, and record it. If the sink carries
     a wizard-minted token, move the sink to the environment's sink token through the API, since a sink's credentials
     and rolling policy can change after creation and Wrangler has no sink update: `PATCH
     /accounts/{account_id}/pipelines/v1/sinks/{sink_id}` with the sink token as `config.token`, then `POST
     /accounts/{account_id}/pipelines/v1/pipelines/{pipeline_id}/update_tables`. The stream and the Logpush job stay.
     Confirm the pipeline is `running` and hand the old token to OP5; a sink that refuses its sink token is a stop (R7).
     On any stop from here through step 8, set the job's `enabled` to false, and once it reads back disabled, run `gh
     workflow enable deploy.yml`, hand any wizard-minted token to OP5, and name the hold's state in the stop report.
     Keep the hold only while the job cannot be disabled.
  5. Resume once the job change has reached the edge: Cloudflare documents that a Logpush job change takes effect in
     about 10–15 minutes, and a read-back shows the stored job, not what the edge runs, so wait that long after the
     PUT. Then set `logpush: true` on both site scripts, run `gh workflow enable deploy.yml`, and if a code push reached
     `dev` during the hold, deploy it with `gh workflow run deploy.yml -f ref=dev -f environment=staging`; if `main`
     moved during the hold, deploy it with `gh workflow run deploy.yml -f ref=main -f environment=production`. Generate
     staging traffic, and confirm through Basin SQL that the table's only `ScriptName` is `agentnative-site-staging`.
  6. Confirm rows: the pipeline is `running`, data files land under the catalog root, and Basin SQL counts rows in
     `telemetry.trace_events` (the first flush takes 3–7 minutes). Record the sink layout after the first compaction
     run: the catalog root, the table's `data/` and `metadata/` paths, data-file naming, and where `compacted-` files
     land (KTD4). Record whether any row carries the `<<<Logpush: … truncated>>>` marker, since `Logs` and `Exceptions`
     share a 16,384-character cap per invocation.
  7. Field-shape gate (KTD3): run the thesis-shaped query through `wrangler basin sql query` with the setup token in
     `WRANGLER_BASIN_SQL_AUTH_TOKEN` and record the longest `Logs[]`; add a throwaway field to one staging emit on a
     scratch branch, carrying a documentation-range address (RFC 5737, such as `192.0.2.1`) and a string starting
     `Mozilla/5.0` as the export audit's positive control, deploy that branch with
     `gh workflow run deploy.yml -f ref=<branch> -f environment=staging`, confirm the field is queryable with no
     pipeline change, then restore staging with the same command at `ref=dev`. No commit reaches `dev`. On failure, stop
     for a sink-shape re-plan.
  8. Export audit: scan one day of staging rows for client IPs and User-Agent text in `Logs` and `Exceptions`, read a
     sample, and record the result, the scan text, and `Event`'s status (KTD2). The scan counts only once it flags
     exactly step 7's control rows, which are excluded from the finding; zero hits means the scan is broken. On finding
     identifying data, purge through the catalog, never by deleting objects directly, which can corrupt it (Basin
     Catalog, deleting data): disable the staging job, delete the pipeline and its sink, drop the table with purge
     through the catalog's Iceberg REST endpoint using the staging writer (the setup token carries no storage write),
     record the purge and what remains in the bucket, and stop.
- **Execution note:** configuration plus live-surface proof; prefer runtime verification over unit coverage. Steps 2–5
  run in one sitting so the export pause stays short. The audit record is as much the deliverable as the config.
- **Test scenarios:**
  - Test expectation: `tests/wrangler-config.test.ts` stays green against the edited `RELEASES.md`; its pinned `catalog
    enable` lines do not change.
  - Live check: while export is paused, the job's options read back with exactly the allowlist and the staging filter.
  - Live check: the staging table's `ScriptName` column holds only `agentnative-site-staging`.
  - Live check — Covers AE1: a field emitted once is queryable through KTD3's index join with no Logpush or Pipelines
    edit; no new table column is expected.
  - Live check — Covers AE3: a delivered batch carries no client IP and no raw User-Agent in any field or envelope.
  - Live check: a staging request's log line is returned by Basin SQL.
- **Verification:** Basin SQL returns staged rows; the runbook records both audit findings, the sink layout, the staging
  job's options, and the staging writer; `bun test tests/wrangler-config.test.ts` is green.

#### U2. Cut the production lake over

- **Goal:** Production events accrue permanently from U2's enable date, as `/privacy`'s archive line (PR A) describes.
- **Requirements:** R1, R6, R7, R8, R10 (KTD1, KTD2, KTD3, KTD8)
- **Dependencies:** U1's allowlist-before-export, script-isolation, scoped-credential, field-shape, and export-audit
  gates passed (the Layout gate gates U3 only); the production writer from OP2, minted during U1; OP4. No coupling
  window applies (How This Work Fits Together).
- **Files:** `docs/runbooks/sitewide-analytics.md` (Production job, Credentials, Canonical queries) and
  `.cloudflare/telemetry-lake/production/`. The production binding exists.
- **Approach:** build the production chain through the API (OP4): stream, sink, pipeline, and a Logpush job created with
  `enabled: false` that carries KTD2's options from its first write, so no wizard runs, neither site script pauses, and
  no unfiltered job exists. Read the job, stream, sink, and pipeline back through the API, and turn the job on with one
  `enabled: true` update once U1's gates pass and PR A is live in production. Record production's catalog root and
  confirm its layout follows KTD4's `data/` and `compacted-` rule, and confirm that the production table's only
  `ScriptName` is `agentnative-site`. Repeat U1 step 8's export audit over production's first day with the scan text the
  runbook records: staging's traffic is synthetic and its configuration differs, so real visitor traffic and
  production-only paths reach the lake unaudited until this scan. The same purge-and-stop applies on a finding. Write
  the canonical queries into the runbook and run each once against production: the R1 headline (agent numerator), the
  crawler top-level series with its ai/search and named-crawler breakouts, and the unknown line, each also returning the
  longest `Logs[]` (KTD3). Record the job's options, enable date, sink, pipeline, and the production writer. Confirm
  that the served `/privacy` archive line (PR A) names the fields the job exports, per R5 and R6. No wizard-minted token
  exists for production; OP6 follows.
- **Test scenarios:**
  - Test expectation: none; U2 changes no code, and its proofs are live checks.
  - Live check — Covers AE2: a cache-HIT page's record appears as a lake row with its client class populated.
  - Live check: the headline query returns production rows with crawlers and unknown as separate series.
  - Live check — Covers AE3: a day of production rows carries no client IP and no raw User-Agent in `Logs` or
    `Exceptions`, and the table's only `ScriptName` is `agentnative-site`.
  - Live check: the served `/privacy` page and its markdown twin carry PR A's archive line, and its fields match the
    job's `field_names`.
- **Verification:** the headline query returns production rows; the runbook records the production job's options and
  enable date.

#### U3. Alert when the lake goes stale

- [ ] Partly built in #322: `lake-freshness.ts`, its tests, the daily cron, and the production alert path (both
  environments bind `EMAIL`). Unarmed: `LAKE_INGEST_PREFIX` is `''`, so every run logs `ingest_prefix_unrecorded`.
- **Goal:** A stalled export is detected and emailed well inside the live layer's window (R18).
- **Requirements:** R16, R18 (KTD4)
- **Dependencies:** U1's recorded sink layout; U2 confirms production's layout matches.
- **Files:** `src/worker/telemetry/lake-freshness.ts`, `tests/telemetry-lake-freshness.test.ts`,
  `docs/runbooks/sitewide-analytics.md` (§ Sink layout, § Lake freshness check). The cron, the dispatch, and the
  wrangler guards exist.
- **Approach:** set `LAKE_INGEST_PREFIX` per KTD4 to the longest prefix the staging and production catalog roots share
  (U1 and U2 record them; an empty shared prefix stops U3 for a re-plan) and count only the keys KTD4 names as
  sink-written data files. Everything else in the module stays: the 24-hour threshold, the `telemetry-lake-stale` and
  `telemetry-lake-check-failed` keys, and staging's log-only posture. The runbook's Lake freshness check section cites
  KTD4's rule rather than restating it.
- **Patterns to follow:** the module's own fail-closed guard and paginated `list`; the existing alert-caller shape
  (kebab-case key, one-sentence text).
- **Test scenarios:**
  - Happy path: the newest sink data file is inside the threshold — `stale: false`, no email.
  - Edge case: a `compacted-` file is newer than every sink data file, and the sink files are past the threshold —
    stale, so compaction cannot mask a stall.
  - Edge case: metadata files are newer than every data file — ignored; stale when the data files are past the
    threshold.
  - Edge case: no data files under the root — stale; production emails, staging logs.
  - Pin: the module's prefix equals KTD4's shared prefix of the two recorded roots, replacing the `''` pin. The
    listing-failure, unprovisioned-email, and cron-dispatch scenarios stay green once their fixture keys (`ingest/a`
    today) take the recorded layout's shape, since a key with no `data/` segment no longer counts as a data file.
- **Verification:** `bun test tests/telemetry-lake-freshness.test.ts` is green. After PR B deploys to staging, a staging
  run logs `stale: false`, which shows the rule finds sink files in the real layout; staging traffic is generated in the
  24 hours before that 06:00 UTC run, since a quiet staging day reads stale; the unit tests own the stale
  branch. After the release, the first production run logs `stale: false`. The production email shares `notifyFailure`
  with the audit and digest emails already delivering in production; no production stall is forced, because one would
  cost a day of thesis history.

### Separate track: Web Analytics and the runbook close-out (U5, U6)

Waits on: U6 closes after PR B merges; U5 waits on nothing here.

#### U5. Flip Web Analytics on

- **Goal:** Core Web Vitals and RUM accrue for browser humans (R4), and the zone's 90-day coarse view exists (R3) — both
  dashboard-only enablements, disclosed and recorded.
- **Requirements:** R3, R4, R13 (KTD5)
- **Dependencies:** U4 deployed to production — the page ships with the flip (settled).
- **Files:** `docs/runbooks/sitewide-analytics.md` (Web Analytics and zone-dashboard sections); no code — the CSP
  allowance is already merged.
- **Approach:** enable Web Analytics for the zone (automatic setup) in the dashboard; verify on the served production
  response that the beacon script loads and reports — never from built output; record the site entry and the observed
  retention in the runbook. Then create the Custom Dashboard over the daily-rollup dataset (`httpRequests1dGroups`,
  verified available on the free zone plan against the live account) for R3's 90-day coarse view, and record its name
  and panels in the runbook per R15.
- **Test scenarios:**
  - Test expectation: none in the suite — dashboard configuration; the live checks below are the proof.
  - Live check: the served production HTML carries the injected beacon on both a cache-HIT and a cache-MISS response,
    without CSP violations.
  - Live check: the Web Analytics dashboard shows page views and Core Web Vitals within a day.
  - Live check: the Custom Dashboard renders the 90-day coarse charts from the daily-rollup dataset.
- **Verification:** beacon observed on the served response (both cache states); both dashboards populated; runbook
  updated.

#### U6. Write the analytics runbook

- [ ] Partly built in #322 and #331: the runbook's lake, field-selection audit, freshness-check, and live-layer field
  index sections; the Logpush job options, credentials, saved queries, Web Analytics, and zone-dashboard sections are
  not done.
- **Goal:** Every dashboard-side artifact is reproducible from the runbook alone (R15).
- **Requirements:** R15 (KTD7)
- **Dependencies:** U1–U5 — accretes throughout and closes last.
- **Files:** `docs/runbooks/sitewide-analytics.md`.
- **Approach:** follow the house runbook style (environment table, config records, canonical queries, cross-references).
  Record: both Logpush jobs with their full options objects verbatim (updates replace the object wholesale, per KTD2);
  pipeline, stream, sink, and catalog names; every credential minted for the pipeline with its name, permission set, and
  scope (per R7/R15); the saved R2 SQL queries; the Web Analytics entry and observed retention; the R3 Custom
  Dashboard's name and panels; Email Sending onboarding state with a pointer to the owning runbook's steps; both U1
  audit records and the recorded sink layout; and the standing note that freshness and CSP verification use the Worker
  read path and the served edge response, never CLI reads or built output.
- **Test scenarios:**
  - Test expectation: none — documentation; `bun run lint` green.
- **Verification:** an operator can re-create every dashboard-side artifact from the runbook alone; markdownlint green.

---

## Verification Contract

| Gate | Command / check | Applies to |
| ---- | --------------- | ---------- |
| Unit tests | `bun test` | U2, U3, U4 |
| Typecheck + lint | `bun run typecheck && bun run lint` | U3, U4, U6 |
| Wrangler config guards | `bun test tests/wrangler-config.test.ts` | U1 |
| Build + twin | `bun test tests/build.test.ts` | U2, U4 |
| e2e | existing suite plus the posture-page visit | U4 |
| **Allowlist before export** | job options read back with KTD2's fields and filter while export is paused | U1, U2 |
| **Script isolation** | each table's `ScriptName` column holds only its environment's script | U1, U2 |
| **Scoped credential** | the pipeline is `running` on the environment's sink token; the wizard-minted tokens are revoked (OP5) | U1, U2 |
| **Export audit** | a day of rows shows no client IP or User-Agent in `Logs` or `Exceptions` | U1 (staging), U2 (production) |
| **Lake rows (staging)** | Basin SQL returns staged rows; new-field check passes with no re-plumb | U1 |
| **Lake rows (prod)** | the headline query returns production rows | U2 |
| **Served beacon** | beacon loads on the served production response | U5 |
| **Armed check** | the first armed run logs `stale: false` on staging (after PR B merges) and on production (after its release) | U3 |

**Proof discipline.** These observations are required, not asserted: the allowlist read-back before export resumes,
the script-isolation and scoped-credential checks, U1's new-field-no-replumb check, both environments' export-audit
inspections, and U3's armed-check lines. Live-surface checks run against
served responses and Worker-path reads — built output and CLI object reads are not evidence.

---

## Definition of Done

**Global**

- Every requirement R1–R18 is satisfied by a unit here or explicitly owned by a child plan (the emitter plan carries R2,
  R9's emission half, R11's emit path, R12, and R14's spike; the session plan carries R17).
- The posture page is live before or with the beacon flip, and no record or export carries a client IP or raw User-Agent
  — audited, not assumed.
- The production lake accrues from U2's enable date, and the thesis query returns rows.
- `/privacy`'s archive line matches the lake's state in every release; the setup token and every token the wizard
  minted are revoked, and every lake credential is recorded in the runbook.
- The runbook reproduces every dashboard-side artifact; `RELEASES.md` § R2 telemetry-lake catalog carries both
  buckets' compaction and snapshot-expiration lines with KTD1's settings and the writer as `--token`, and still sets
  no lifecycle rule on either lake bucket; monthly usage stays inside the included tiers.
- No experimental leftovers: U1's throwaway field is removed, and no unused binding or cron survives.

**Per unit**

| Unit | Done when |
| ---- | --------- |
| U1 | Staged rows queryable, from the staging script only; the runbook records the new-field and export audits, the sink layout, the staging job's options, and the staging writer; staging's wizard-minted token revoked; binding guards green. |
| U2 | Production job live, from the production script only; production's export audit recorded; canonical queries in the runbook return rows; `/privacy`'s archive line (PR A) matches the job's fields; production's wizard-minted token and the setup token revoked. |
| U3 | Freshness tests green with the armed rule; the staging and production armed-check lines observed. |
| U4 | Page and twin emitted, registered in all three build locations, reachable from the footer, verified over HTTP; the archive line states the tier's actual state. |
| U5 | Beacon observed on both cache states of the served response; Web Analytics and the R3 Custom Dashboard populated; retention recorded. |
| U6 | Runbook alone suffices to re-create every dashboard-side artifact; lint green. |

---

## Review log

- 2026-12-14: deepened with `/compound-engineering:ce-plan` against the platform and repo state of that day (KTD1–KTD4,
  KTD7, KTD8, operator-only steps, U1–U4, verification, done criteria); committed to `dev`.
- 2026-12-14: `/plan-devex-review` skipped: the plan adds no command or script an operator or agent runs; its steps call
  existing Wrangler and Cloudflare API commands.
- 2026-12-14: `/plan-eng-review` round 1 started on `9440437` (headless `claude -p`, Opus, throwaway clone).
- 2026-12-14: `/plan-eng-review` round 1 ended: 2 P1, 6 P2, 8 P3. Applied: both site scripts pause for each wizard
  window, the ScriptName filter is exact, KTD3's index is a derived table, the deploy hold is the workflow switch, the
  throwaway field deploys by dispatch, the purge goes through the catalog, production gets its own export audit,
  script-isolation and scoped-credential rows join the Verification Contract, and wizard-minted tokens join the
  Definition of Done. Not applied: P3-15 (the daily listing's growth, measured after a month of production data) and
  P3-16 (a stale entry in a file outside this plan).
- 2026-12-14: `/compound-engineering:ce-doc-review` round 1 started on `b65c8a5` (headless `claude -p`, Opus, throwaway
  clone).
- 2026-12-14: `/compound-engineering:ce-doc-review` round 1 ended: 1 P1, 13 P2, 4 P3 notes. Applied: OP6 and PR B's
  merge gate wait for production's export audit; KTD1 names the stream and sink, and U1 writes the full pipeline
  statement; OP5 and the deploy hold also close on every stop path; U2's gate list, U1's writer dependency, U3's
  shared prefix, the new-field check, the export-audit purge row, and the `RELEASES.md` done line; PR B can merge
  without U3; the export audit gets a positive control; `basin sql` takes its token from the environment. Decided from
  the brief's "true once data flows and honest until then": PR A writes the archive line once, true before and after
  enablement, and U2 no longer edits `/privacy`. Not applied: the sink rebuild, because the Pipelines API changes a
  sink's token in place (PATCH plus `update_tables`); the plan keeps that path. Also corrected from a docs check: the
  job's `filter` is a top-level field, not part of `output_options`, and export resumes only after the job change's
  10–15 minute propagation.
- 2026-12-15: `/compound-engineering:ce-code-review` round 1 on PR A (#689) started on `388d886` (headless `claude -p`,
  Opus, throwaway clone).
- 2026-12-15: `/compound-engineering:ce-code-review` round 1 on PR A (#689) ended: 0 P0, 0 P1, 1 P2. Applied: the
  archive line's `Exceptions` and `Logs` clause now bounds those records by what the export audit scans for (no client
  IP address or raw User-Agent string). Not applied: a test pinning the line's field list to KTD2's allowlist, since
  U2's live check against the job's `field_names` is the gate.
- 2026-12-15: OP2's writer policy changed by the coordinating session: the API has no resource string for a Basin
  Catalog Object, so each writer pairs Workers R2 Data Catalog Write with Workers R2 Storage Bucket Item Write on its
  environment's bucket (KTD8 and the OP2 row). The isolation check (each writer lists its own catalog and is refused
  the other's) is the proof, and the runbook's Credentials section records it.
- 2026-12-15: the coordinating session relayed two changes from Brett. OP4 builds production through the API with its
  job disabled (no wizard, no pause). The sink credential: the sink refuses a writer scoped to a bucket resource (code
  1012), so each sink runs on a sink token with Workers R2 Data Catalog Write at account scope and Workers R2
  Storage Bucket Item Write on the environment's bucket, and the writers stay as the catalogs' maintenance
  credentials. The coordinating session also ruled that staging's job could be enabled with both site scripts
  exporting, because it already read back with the allowlist and filter. A config export of both chains is committed
  under `.cloudflare/`.
- 2026-12-17: the coordinating session relayed that Brett chose to enable the production export and to close PR B
  (#690) as superseded: #694's squash carried the lake files to `dev` on 2026-12-15, and the job was enabled at 06:13
  UTC. PR B's three reviews had not run, so they run now against the lake files as they sit on `dev`, one round each.
- 2026-12-17: `/compound-engineering:ce-code-review`, `/devex-review`, and a plain-text security audit started on
  `dfcc2ad` (headless `claude -p`, Opus, throwaway clones); each verdict posts as a comment on #690.
- 2026-12-17: the three reviews ended on `dfcc2ad`. `/compound-engineering:ce-code-review`: 0 P0, 3 P1, 6 P2, 2 P3,
  not ready. `/devex-review`: 6/10, 12 findings. Security audit: 0 P0, 1 P1, 3 P2, 7 P3, not clean. The verdicts are
  comments on #690. Applied in the record PR: the export audit's index bound and longest-array check, the rule that
  a production scan is witnessed by a staging run of the same statement, and the staging audit record. Held: the P1
  that text a visitor types as an audit target reaches the lake (the production job stays enabled, the existing lines
  stay, and the fix waits for the operator's choice), the purge-path and token-scope findings, and the findings
  queued for a stacked fix PR.
- 2026-12-17: `/compound-engineering:ce-code-review` started on the fix PR (#728, stacked on #721) at `68c0e27`
  (headless `claude -p`, Opus, throwaway clone), one round; its verdict posts as a comment on #728.
- 2026-12-17: the code review of #728 ended on `68c0e27`: 0 P0, 0 P1, 5 P2, 4 P3, ready with fixes. The verdict
  is a comment on #728, and its findings are applied in that PR.
