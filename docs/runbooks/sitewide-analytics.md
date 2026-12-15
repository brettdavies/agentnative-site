# Sitewide analytics runbook

Covers the sitewide telemetry lake (Workers Logpush → Pipelines → Apache Iceberg on R2), Web Analytics, and the zone
dashboards. The [live-scoring analytics runbook](./live-scoring-analytics.md) covers the Workers Analytics Engine score
datasets; the [web-audit operations runbook](./web-audit-operations.md) covers audit operations. This runbook owns what
`wrangler.jsonc` cannot express: the Logpush jobs (full options objects), pipeline/stream/sink/catalog names, every
credential minted for the pipeline, Web Analytics enablement and observed retention, the zone Custom Dashboard, Email
Sending onboarding state, and the canonical saved queries. Bindings, crons, and vars stay in `wrangler.jsonc` under the
existing test guards.

Two lake buckets, one per environment:

| Environment | Binding          | Bucket                       |
| ----------- | ---------------- | ---------------------------- |
| Production  | `TELEMETRY_LAKE` | `anc-telemetry-lake`         |
| Staging     | `TELEMETRY_LAKE` | `anc-telemetry-lake-staging` |

The binding pair is pinned by `tests/wrangler-config.test.ts`.

## Lake pipeline

Raw Worker events flow through managed export: Workers Logpush → Pipelines → Iceberg tables on R2, read via the R2 SQL
editor in the Cloudflare dashboard. Both lake buckets run with the R2 Data Catalog enabled, with compaction and snapshot
expiration. The setup commands live in
[`RELEASES.md` § R2 telemetry-lake catalog](../../RELEASES.md#r2-telemetry-lake-catalog).

Both buckets were created on 2026-09-02. Catalog, compaction, and snapshot expiration are not yet enabled: the
`wrangler r2 bucket catalog` commands require the R2 Data Catalog permission on the API token, which the current
`CLOUDFLARE_API_TOKEN` does not carry. Grant the permission in the dashboard token editor, then run the setup and verify
commands from `RELEASES.md`.

## Logpush job

One job per environment: dataset `workers_trace_events`, destination Pipelines with an Iceberg sink into the
environment's lake bucket, filtered to the environment's script name, no sampling.

- Production: script `agentnative-site` → `anc-telemetry-lake`.
- Staging: script `agentnative-site-staging` → `anc-telemetry-lake-staging`.

The job's output field list is an allowlist naming exactly `EventTimestampMs`, `EventType`, `Outcome`, `ScriptName`,
`ScriptVersion`, `Exceptions`, `Logs`. The `Event` envelope is excluded until the [export audit](#export-audit) clears
it. Logpush job updates replace the options object wholesale, so this section records each job's full options object
verbatim once created.

### Staging job

Not yet created; this subsection records the job's full options object verbatim once it exists.

### Production job

Not yet created; this subsection records the job's full options object verbatim once it exists.

## Field-selection audit

The allowlist-vs-dataset-schema audit that must complete before the first job is enabled. Audited 2026-09-02 against the
`workers_trace_events` dataset reference (Cloudflare docs, page dated 2026-07-08).

The complete field list of the dataset: `CPUTimeMs` (int), `DispatchNamespace` (string), `Entrypoint` (string), `Event`
(object), `EventTimestampMs` (int), `EventType` (string), `Exceptions` (array[object]), `Logs` (array[object]),
`Outcome` (string), `ScriptName` (string), `ScriptTags` (array[string]), `ScriptVersion` (object), `WallTimeMs` (int).

Findings:

- The dataset defines no top-level client-IP field and no User-Agent field, so no allowlist choice can export either.
- All seven allowlist fields exist in the dataset with the expected shapes.
- `Event` is the only opaque object (source-event details, which for fetch events include request metadata). It stays
  off the allowlist until the [export audit](#export-audit) inspects a live staging delivery.
- `Logs[]` and `Exceptions[]` carry only what the Worker itself emits; keeping them inside the R5 posture is the
  emitting code's obligation, confirmed per delivery by the export audit.

## Export audit

Records the inspection of one delivered staging batch for identifying data and the resulting decision on whether `Event`
joins the allowlist. Not yet recorded.

## Sink layout

Records the object layout the Pipelines sink writes (prefix, file naming) and whether catalog compaction writes into the
same listed prefix — the lake-freshness check depends on this answer. Not yet recorded.

## Lake freshness check

`src/worker/telemetry/lake-freshness.ts`, dispatched from the Worker's `scheduled()` handler on the daily `0 6 * * *`
cron (both env blocks declare it beside the weekly rescore cron; `tests/wrangler-config.test.ts` pins the pair). The
check lists the lake bucket through the `TELEMETRY_LAKE` binding under `LAKE_INGEST_PREFIX` and compares the newest
object's upload age to a 24-hour threshold; an empty listing counts as stale (a sink that never delivered is a stall).
On breach it calls the KV-deduped email path with key `telemetry-lake-stale`, naming the environment in the subject and
the stale age in the text. `TELEMETRY_ENVIRONMENT` gates sending: only `production` emails; staging logs the breach and
stops, because its lake is legitimately quiet most days and routine staging alerts would train the operator to ignore
the production key. Every run emits one `telemetry.lake-freshness` status line.

`LAKE_INGEST_PREFIX` must scope to ingest-written objects: catalog compaction rewrites old data into new objects with
fresh timestamps, so a whole-bucket signal reads young during a real stall. The [Sink layout](#sink-layout) record
governs the constant's value; update it there first, then in the module. While the constant is empty (layout
unrecorded), the check fails closed: it emits `ingest_prefix_unrecorded` and renders no verdict — arming it is the
one-line prefix change after the layout is recorded. A listing failure in production alerts through the same email path
with key `telemetry-lake-check-failed`; off production it is log-only.

## Views digest

`src/worker/telemetry/views-digest.ts`, run from the same daily `0 6 * * *` tick as the lake freshness check; a
freshness check that fails does not skip it. It reads the previous UTC day from the view tally and the agent-resource
counts and mails one plain-text email, `anc.dev daily <day>: <n> audits, <n> answers, <n> views, <n> agent requests`. It
opens with a summary: the audits started (by kind and surface, with how many saved, ended unsaved, ended incomplete, or
failed), the audit requests answered from an existing scorecard, the scorecard views per client class, the
agent-resource requests per resource kind, and the audit emails sent against the audits past their daily cap. Sections
follow in this order: website audits, CLI audits, answers from an existing scorecard, website scorecard views, CLI
scorecard views, agent-resource requests, and the requests of the site's two sitemap walks, which are not counted as
views. An audit line names the target, its count, its surface (webapp, API, or MCP) and its result; a target prints as a
quoted string when its run saved no scorecard, because it is then the text the visitor typed, kept as typed and cut to
128 characters. The line goes on with a link to its scorecard when the run saved one and a link to the site or the
tool's source. A view line carries its count per client class and a link to its scorecard. `TELEMETRY_ENVIRONMENT` gates
sending: only `production` emails. Every run writes one `notify.views-digest` record with `environment`, `day`,
`scorecards`, `views`, `cached_answers`, `audits`, `agent_requests`, `resources`, `walk_requests`, and `outcome`:

| `outcome`             | What happened                                                                       |
| --------------------- | ----------------------------------------------------------------------------------- |
| `sent`                | the email went out                                                                  |
| `send_failed`         | the binding refused the message; `notify.send_failed` has the error                 |
| `unprovisioned`       | no `EMAIL` binding                                                                  |
| `skipped_environment` | not production                                                                      |
| `tally_unavailable`   | the tally could not be read (`error` says why); production emails that it could not |

`resources` is `ok` when the day's agent-resource counts were read and `unavailable` when they were not. An unavailable
read still sends the email: the subject ends `agent requests unavailable` in place of the count, the summary line and
the agent-resource section each say so, and `agent_requests` is left out of the record. The tally's own read failing is
`tally_unavailable`, as above.

An audit's source link comes from what is already stored, in this order: the site for a website audit; the repository
for a branch target (`owner/repo@branch`); the curated entry's repository or homepage for a curated tool; and otherwise
the package page named by the stored scorecard record's `install`, read only for a run that saved a scorecard. A record
that is missing, unreadable, or without `install` leaves the link out, and the line prints without it.

The view tally is the `ViewTally` Durable Object (`src/worker/telemetry/view-tally.ts`), one per environment, bound as
`VIEW_TALLY`. The digest's counts cover the current and previous UTC day, and every count and read deletes any older. A
visitor-started audit is recorded as an `audit` row, a target with its kind, surface, and result, in the same storage
transaction as the `notice` row that counts its email against the daily cap. The audits listed are therefore the runs
that count: production only, not the release smoke, with the `EMAIL` binding present and the tally reachable. The
gateway counts a view for each `GET` of a scorecard page answered 200 in HTML or markdown, cache hits included. Two
walks fetch every scorecard and are counted apart, told by their User-Agent: the release postflight's `sitemap` gate
(`anc-sitemap-walk/`) and the search-presence skill's page walk (`search-presence/`). A search-presence run under a
crawler preset sends that crawler's User-Agent, so it counts as the crawler's views.

A count that fails changes nothing about the response and writes one `views.tally` record at `warn`, whose `count` names
what was lost: `view`, `walk`, `answer`, `notice`, or `resource`. The digest's views plus its walk requests therefore
equal the day's `page.request` records for scorecard paths with method `GET`, status 200 and format `html` or
`markdown`, less the lost `view` and `walk` counts.

## Agent-resource counts

A second instance of the `ViewTally` class, named `agent-resource`, counts requests for the agent-facing resources in an
`agent_resource` table, which keeps 90 UTC days, today included. It is apart from the `tally` instance so that heavy
reading of these resources cannot crowd out the digest's counts or the audit-email cap. A row is a UTC day, a resource
kind, a client class, the classifier's name for the client (empty for a browser or an unknown client), and a count. It
holds no path, address, or User-Agent text. Older rows are deleted at the next count or read.

| Kind          | What it counts                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `llms-txt`    | `/llms.txt`                                                                                     |
| `llms-full`   | `/llms-full.txt`                                                                                |
| `twin`        | any other response served as markdown, by `.md` URL or content negotiation                      |
| `server-card` | `/mcp/server-card` and `/.well-known/mcp/server-card.json` (their redirecting aliases add none) |
| `mcp`         | a `POST /mcp` whose `mcp.request` outcome is `ok`, or `error` answered 2xx                      |

A `GET` or `HEAD` counts when it is answered 2xx or 304, cache hits included. `src/worker/telemetry/agent-resource.ts`
holds the rule.

anc.dev's own traffic is left out by `isSelfTraffic` in `src/worker/telemetry/client-class.ts`: a User-Agent carrying
one of the site's tool tokens (`anc-web-audit/`, `anc-sitemap-walk/`, `search-presence/`, `agent-web-audit/`,
`anc-release-smoke/`, `anc-url-inventory/`, `anc-pass-rates/`), or equal to the web audit's AI-fetcher probe. A script
that reads these resources on production sends one of those tokens after its client's own, as the release smoke does
(`curl/<version> anc-release-smoke/1.0`). Still counted: `scripts/release/ua-ban-probe.sh`, whose stdlib User-Agents are
what it tests; the audit's `curl/8.7.1` probe; and any request that sends a crawler's User-Agent, which the count does
not verify.

`resourceTally(env)` is the instance to read; `readResources(from, to, now)` returns its rows for a span of UTC days.
The daily digest reads the previous UTC day this way and sums the counts per resource kind and client class.

## Live-layer field index

The live layer indexes every key of an object the Worker logs. Every emit site goes through
`src/worker/telemetry/log.ts`, so each record's fields are queryable dimensions in Query Builder; the emitter also
absorbs the string-shaped lines Workers Logs auto-parsed before. The keys endpoint is the instrument for confirming
this, and it samples recent records: a window with no traffic from the service lists only the platform's `$metadata`
keys, so query a window that holds traffic (the request recipe is in the
[live-scoring monitoring runbook](./live-scoring-monitoring.md#querying-the-telemetry)).

Recorded against the staging Worker on 2026-09-03 over a fifteen-minute window holding page, MCP, score, and web-audit
traffic:

| Measure                                 | Before (production, 7-day window, pre-emitter) | After (staging, window with traffic) |
| --------------------------------------- | ---------------------------------------------- | ------------------------------------ |
| Keys listed                             | 121                                            | 177                                  |
| Platform keys (`$metadata`, `$workers`) | 119                                            | 114                                  |
| Keys from this Worker's records         | 2 (`level`, `message`)                         | 63                                   |

The 63 include `scope`, `event`, `tier`, `client_name`, and every `page.request` field (`path`, `format`, `status`,
`cache_status`, `cache_age_present`, `client_class`, `agent_name`, `browser_family`, `browser_version`, `engine`,
`engine_version`, `os_family`, `ms_bucket`), plus nested fields as dotted keys (`checks.pass`) and arrays as positional
keys (`evidence.0.status`). The `level` and `message` keys in the before column belong to the invocation records and to
plain-string console lines, not to the Worker's structured records.

Query Builder filters the console records by these keys directly; group `scope:"page.request"` by `client_class` for the
audience split and `scope:"score.tier"` by `tier` for the live-scoring tier mix.

### Platform keys that carry the client address

Two record types share the index. The Worker's console records (`$metadata.type: cf-worker`) carry only the fields the
emitter wrote: no request headers, no `cf` object. The platform's invocation records (`$metadata.type: cf-worker-event`,
one per request) carry the request envelope, and on both Workers the index lists
`$workers.event.request.headers.cf-connecting-ip`, `$workers.event.request.headers.x-real-ip`,
`$workers.event.request.headers.x-forwarded-for`, `$workers.event.request.headers.user-agent`, and (on production)
`$workers.event.request.headers.sec-ch-ua*`, together with `$workers.event.request.cf.latitude`, `.longitude`, `.city`,
and `.postalCode`, all populated. The live layer therefore holds the client IP and raw User-Agent for seven days on
every invocation record, outside anything this repo emits. The Logpush allowlist excludes the `Event` envelope that
carries them, which is what keeps them out of the lake; a session key derived from the address must not be joined to an
invocation record by request id, because that record already holds the address it was derived to avoid.

## Credentials

Records every credential minted for the pipeline: name, permission set, scope. All credentials are least-privilege,
scoped to the two lake buckets only, with no public read path. None minted yet.

## Canonical queries

Reserved for the saved R2 SQL queries: the headline agent-share query, the crawler series with ai/search and
named-crawler breakouts, and the unknown line. None saved yet.

## Web Analytics

Records the site entry, enablement date, and observed retention. Not yet enabled.

## Zone dashboard (90-day coarse view)

Records the Custom Dashboard over `httpRequests1dGroups`: its name and panels. Not yet created.

## Email Sending onboarding

`anc.dev` is onboarded to Email Sending, with its bounce, SPF, DKIM and DMARC records on `cf-bounce.anc.dev`, and the
published contact in `src/shared/operator-contact.ts` is a verified destination address. Both `wrangler.jsonc` blocks
bind `EMAIL`; the module names the sender and the recipient. Steps and checks:
[`docs/runbooks/web-audit-operations.md` § Failure notifications](./web-audit-operations.md#failure-notifications).

## Verification discipline

Freshness checks and CSP/beacon verification read the Worker path and the served edge response. CLI object reads
(`wrangler r2 object get`) can serve stale copies, and built output is not evidence.
