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

Both buckets were created on 2026-09-02 and have Basin Catalog enabled (2026-12-15). Each catalog runs compaction at a
128 MB target and snapshot expiration for snapshots older than 7 days, keeping the last 10, with its environment's lake
writer as the catalog's service credential. The `wrangler r2 bucket catalog` commands need an API token with Workers R2
Data Catalog Write, which `CLOUDFLARE_API_TOKEN` does not carry, so they run with a setup token minted for the run
(see [Credentials](#credentials)).

Basin Catalog turns compaction on at 128 MB when a catalog is enabled, with no credential
(`credential_status: absent`), so a fresh catalog reads compaction `enabled` while nothing can run. The maintenance
settings are applied and read back through the catalog API; the Wrangler form is in
[`RELEASES.md`](../../RELEASES.md#r2-telemetry-lake-catalog).

| Call (setup token, `/accounts/<account_id>/r2-catalog/<bucket>`) | Body                                                                                                        |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `POST /credential`                                               | `{"token": "<the environment's lake writer>"}`                                                              |
| `POST /maintenance-configs`                                      | `{"compaction": {"state": "enabled", "target_size_mb": "128"}}`                                             |
| `POST /maintenance-configs`                                      | `{"snapshot_expiration": {"state": "enabled", "max_snapshot_age": "7d", "min_snapshots_to_keep": 10}}`      |
| `GET /maintenance-configs` (read back)                           | `credential_status: present`, compaction `enabled` at `128`, snapshot expiration `enabled` at `7d` and `10` |

Both buckets read back that state on 2026-12-15.

## Logpush job

One job per environment: dataset `workers_trace_events`, destination Pipelines with an Iceberg sink into the
environment's lake bucket, filtered to the environment's script name, no sampling.

- Production: script `agentnative-site` → `anc-telemetry-lake`.
- Staging: script `agentnative-site-staging` → `anc-telemetry-lake-staging`.

The job's output field list is an allowlist naming exactly `EventTimestampMs`, `EventType`, `Outcome`, `ScriptName`,
`ScriptVersion`, `Exceptions`, `Logs`. The `Event` envelope is excluded until the [export audit](#export-audit) clears
it. Logpush job updates replace the options object wholesale, so each job's full options object is committed in the
[config export](#config-export), and an update states the whole object again.

### Pipeline SQL

The wizard's Custom SQL step takes one statement per environment, committed in the [config export](#config-export) as
`.cloudflare/telemetry-lake/<environment>/pipeline.sql`. Each statement selects only the allowlisted columns and only
the environment's script, so the lake holds no other field even if the job's options are wrong. The wizard assigns the
stream and sink names, and the names it shows go into the `INSERT INTO` and `FROM` clauses.

Pipelines SQL folds an unquoted identifier to lower case, so every column is double-quoted: an unquoted `ScriptName`
fails the pipeline step with `column 'scriptname' not found`. The script name in the `WHERE` clause is a string literal.

### Staging job

The job `anc_telemetry_staging` feeds pipeline `anc_telemetry_staging`, whose stream is `anc_telemetry_staging_stream`
and whose sink `anc_telemetry_staging_sink` writes Iceberg table `telemetry.trace_events` in `anc-telemetry-lake-staging`
(Parquet, zstd, rolling every 300 s or 100 MiB). The wizard created the chain on 2026-12-15 at 13:55 UTC, and the job
started with all 13 dataset fields and no filter. One update at 13:57 UTC set the seven-field allowlist,
`timestamp_format: "unixnano"`, and the exact-match script filter, and a read-back confirmed them while both site
scripts had `logpush` off. The job was enabled at 2026-12-15 14:08 UTC, with the site scripts left running: it already
carried the allowlist and filter, so no unfiltered export was possible. Its destination carries the staging Pipelines
Send token, and its full options object is in the [config export](#config-export).

### Production job

Built through the API on 2026-12-15 with no wizard and no script pause, so no unfiltered job ever existed. Stream
`anc_telemetry_production_stream`, sink `anc_telemetry_production_sink` (into `anc-telemetry-lake`, table
`telemetry.trace_events`, Parquet, zstd, rolling every 300 s or 100 MiB), pipeline `anc_telemetry_production`, and job
`anc_telemetry_production` with the same seven-field allowlist and `timestamp_format`, the exact-match filter on
`agentnative-site`, and frequency `high`. The job was created `enabled: false` and enabled at 2026-12-17 06:13 UTC,
after the `/privacy` archive-tier line went live in production; a read-back before the change confirmed the
allowlist and the filter. Its destination carries the production Pipelines Send token, and
its full options object is in the [config export](#config-export).

### Config export

`.cloudflare/` is an export of live Cloudflare state in two areas. `telemetry-lake/<environment>/` holds each
environment's lake resources: `stream.json`, `sink.json`, `pipeline.sql`, `logpush-job.json`, and `catalog.json`.
`anc-dev/` holds the anc.dev zone and its Turnstile widget: `dns.json` (every DNS record, the DNSSEC status, and what
manages each record), `zone-settings.json` (a named list of twelve zone settings), `bot-management.json` (its four
switches), and `turnstile.json` (the widget `anc.dev - prod`: name, mode, domains). Nothing applies either area to
Cloudflare, so a change to a live resource is not complete until its export is refreshed and committed. The export
holds no token, account or zone identifier, stream ingest host, Turnstile site key, or widget secret; each script builds
its files from named fields and writes nothing when a 32-character hex string reaches its output. A DNS record whose
content holds one, or whose content is the origin behind the proxy (a proxied record that is not a Worker custom
domain), is written with `content: null` and `content_withheld: true`. A record's `comment` is exported as written, so
a comment on a record in the dashboard is public once the export is committed. Token permission sets stay
in [Credentials](#credentials).

```bash
RF=~/.claude/skills/1password/scripts/read_field.sh
export CLOUDFLARE_ACCOUNT_ID=<account id>
CLOUDFLARE_API_TOKEN="$("$RF" 'CF Token - Cloudflare Config Export (agentnative-site)' credential)" \
  scripts/ops/export-telemetry-lake.sh <staging|production>
CLOUDFLARE_API_TOKEN="$("$RF" 'CF Token - Cloudflare Config Export (agentnative-site)' credential)" \
  scripts/ops/export-anc-dev-config.sh
```

Both scripts need `CLOUDFLARE_ACCOUNT_ID` in the environment, which the example exports first; the dashboard's account
overview shows it, and `bun x wrangler whoami` lists it. The config export token refreshes every file and stays after
the setup token is revoked. Each script exits 0 when the files are written, 3 for a usage or prerequisite error, and 4
when the export refuses to write or Cloudflare returns an error; the stderr reason names which. An error prints
`<script>: <reason>: <message> (nothing was written)` and a `next:` line on stderr. A refused read names its file,
Cloudflare's code, and the HTTP status; a response that is not JSON, such as a gateway page, names the status alone.
A field the response lacks is written as `null`, so read the git diff of the export before committing it. Only a
missing pipeline SQL, stream schema field list, Logpush job dataset, output options, or destination, Turnstile widget
domains, or named zone setting stops the run, with `unexpected-shape`, `unexpected-dataset`, or
`resource-not-found`.

A `dns.json` record's `owner` names what manages it: `Cloudflare Email Sending (read-only)` and
`Worker custom domain (read-only)` for records Cloudflare maintains, `scripts/dns-aid/publish-anc-dev.sh` for the
`_agents` SVCB records that script publishes, and `added by hand` for the rest. `zone-settings.json` records the zone's
own HSTS switch under `security_header`; the Worker sets `Strict-Transport-Security` on its https responses
(`src/worker/headers.ts`) regardless of that switch.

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

Records the inspection of delivered rows for identifying data and the decision on whether `Event` joins the allowlist.
`Event` stays off the allowlist: nothing the lake serves needs it, and its content (request metadata for fetch events)
is the one part of the dataset no scan covers.

The scan reads every `Logs` element and flags four patterns: an IPv4 address, an IPv6 address, browser User-Agent text,
and a product/version token such as `name/1.2`. It groups by day and flag set, so a flagged line shows with its count.
The `control` column marks the lines that carry the positive control (below); every flagged group without `control` is a
finding. To scan `Exceptions`, change each `"Logs"` in the statement to `"Exceptions"`, delete the `control` line,
and change the `GROUP BY` and `ORDER BY` lists to `1, 2, 3, 4, 5`; the bound check reads
`max(array_length("Exceptions"))`.

The index list holds the first `LIMIT` row numbers, so the scan reads at most that many elements of a row's `Logs`.
Before reading a result, run `SELECT max(array_length("Logs")) AS longest_logs FROM telemetry.trace_events` and
raise the bound above that value; the statement uses 1000 because staging's longest array is 973 and production's is
6. The table also needs at least `longest_logs` rows to supply that many row numbers.

```sql
SELECT
  CAST(t."EventTimestampMs" / 86400000 AS BIGINT) AS day,
  CASE WHEN regexp_like(t."Logs"[idx.i], '(^|[^0-9.])[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}([^0-9]|$)') THEN 'ipv4' ELSE '-' END AS ipv4,
  CASE WHEN regexp_like(t."Logs"[idx.i], '([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|[0-9a-fA-F]*::[0-9a-fA-F:]*') THEN 'ipv6' ELSE '-' END AS ipv6,
  CASE WHEN regexp_like(t."Logs"[idx.i], 'Mozilla/|AppleWebKit|Gecko/|Chrome/|Safari/|Firefox/|Edg/|MSIE|Trident/|\(compatible;') THEN 'browser-ua' ELSE '-' END AS browser_ua,
  CASE WHEN regexp_like(t."Logs"[idx.i], '[A-Za-z][A-Za-z0-9._-]*/[0-9]+\.[0-9]+') THEN 'product-token' ELSE '-' END AS product_token,
  CASE WHEN t."Logs"[idx.i] LIKE '%throwaway_probe%' THEN 'control' ELSE '-' END AS control,
  count(*) AS lines
FROM telemetry.trace_events t
CROSS JOIN (
  SELECT CAST(row_number() OVER (ORDER BY "EventTimestampMs") AS BIGINT) AS i
  FROM telemetry.trace_events
  LIMIT 1000
) idx
WHERE idx.i <= array_length(t."Logs")
GROUP BY 1, 2, 3, 4, 5, 6
ORDER BY 1, 2, 3, 4, 5, 6
```

A scan that returns no flagged line proves nothing until it has flagged a known one. The control is a staging-only
build whose `page.request` records carry three added fields: `throwaway_probe`, `probe_addr` (`192.0.2.1`, an RFC 5737
documentation address), and `probe_ua` (a `Mozilla/5.0` string). The build was deployed to staging by dispatch from a
scratch branch on 2026-12-15 from 14:32 to 14:46 UTC, then staging went back to `dev`. Fifteen control lines reached
the lake and appear in `Logs` with no change to the pipeline or the Logpush job, so a field added to an emitted
record passes the allowlist unfiltered. The scan flags exactly those fifteen (IPv4, browser text, and product token)
and none of the other lines in the table. The control build never ships, and the control lines stay in the table, so a
flagged group without `control` is a finding and a staging run with no `control` group means the scan is broken.
Production holds no control lines, so its result counts only when a staging run of the same statement, in the same
sitting, flags the control group.

`Exceptions` held no element in any staging row (longest array 0) when the control ran, so its half of the scan has no
positive control: the control field is a log line, and an exception cannot be forced without a code change.

On a finding, in this order:

1. Set the environment's job `enabled` to false and read it back disabled, so no further line lands. This needs Logs
   Write, which the config export token holds.
2. Delete the environment's pipeline and sink, so nothing writes the table while it is purged. This needs Pipelines
   Write, which no standing token holds, so a purge starts with a new token that holds it.
3. Purge the affected rows through the catalog's Iceberg REST endpoint with that environment's writer
   ([Credentials](#credentials)), never by deleting objects and never with the other environment's writer.
4. Record the purge and what remains in this section.

Iceberg REST commits table metadata only, and no row-delete engine is recorded for these catalogs, so a purge removes
whole data files from the table in a new snapshot, not single rows. Older snapshots keep the purged rows readable.
Snapshot expiration keeps the last 10 snapshots and the deleted sink commits no more, so those snapshots stay until
the catalog's retention is lowered with that environment's writer (the snapshot-expiration command in RELEASES.md);
record the date they are expired.

Staging result, scanned on 2026-12-17 at about 07:37 UTC with the bound at 1000 over the rows from 2026-12-15
through 2026-12-17: the only flagged group in `Logs` is the 15 control lines of 2026-12-15. The other 2,231 lines of
that day, the 2,496 lines of 2026-12-16, and the 1,659 lines of 2026-12-17 carry no IPv4, IPv6, browser-text, or
product-token match. `Exceptions` holds no element.

Staging table checks, on 2026-12-17: the only `ScriptName` is `agentnative-site-staging`, the longest `Logs` array is
973 and the longest `Exceptions` array is 0, and no `Logs` element carries the Logpush truncation marker.

Production result, scanned on 2026-12-17 at about 07:20 UTC over the rows from 06:13 UTC, when the job was enabled:
1,144 `Logs` lines (longest array 6) and no flagged group. `Exceptions` holds no element.

Production's first-full-day result, scanned on 2026-12-18 at about 06:23 UTC with the bound at 1000 over every row
from 06:13 UTC on 2026-12-17 (the longest `Logs` array is 6, in 16,667 rows): 7,081 `Logs` lines, of which 7,079
carry no IPv4, IPv6, browser-text, or product-token match, and none carries a `control` mark. The same statement over
`Exceptions` returned 3 elements, all on 2026-12-17 (three `fetch` rows with outcome `ok`, one element each), and none
matches any of the four patterns. A staging run of the same statement, in the same sitting at 06:23 UTC, flagged
exactly the 15 `control` lines of 2026-12-15 and no other line, and returned no `Exceptions` element, so the scan
that found the production lines clean was working.

The other 2 production lines match the product-token pattern. Both are `mcp.request` records, and the match sits
only in `client_name`: with each line's `client_name` value removed, the pattern matches no line. `client_name` is
the capped, self-declared MCP client name, a documented field, not raw header text, an address, or browser text, so
the match is not an R5 breach. No flagged value was read; the lines were classified by scope and by field in counts.

Production table checks, on 2026-12-17: the only `ScriptName` is `agentnative-site`, the longest `Logs` array is 6 and
the longest `Exceptions` array is 0, and no `Logs` element carries the Logpush truncation marker. On 2026-12-18 at
about 06:23 UTC the only `ScriptName` is still `agentnative-site` (16,701 rows), the longest `Logs` array is 6, the
longest `Exceptions` array is 1, and no `Logs` element carries the truncation marker.

## Sink layout

Records the object layout the Pipelines sink writes and whether catalog compaction writes into the same directory, which
the [lake freshness check](#lake-freshness-check) depends on. Listed 2026-12-15 over the S3 API with the environment's
writer token, read-only.

Every object sits under one catalog root and one table root:

| Path                                                  | Holds                                                          |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| `__r2_data_catalog/<catalog id>/<table id>/`          | the table root; both identifiers are UUIDs the catalog assigns |
| `<table root>/data/<uuid>.parquet`                    | one data file per sink roll, written by the sink               |
| `<table root>/metadata/NNNNN-<uuid>.gz.metadata.json` | one table-metadata file per commit, numbered from `00000`      |
| `<table root>/metadata/snap-<id>-0-<uuid>.avro`       | one manifest list per snapshot                                 |
| `<table root>/metadata/<uuid>-m0.avro`                | one manifest per commit                                        |

Staging and production both hold data files and all three metadata kinds under their roots; production's first sink
roll landed on 2026-12-17 at 06:21 UTC. Both buckets hold nothing outside `__r2_data_catalog/`, and each root has the
same shape under its own catalog identifier, so `__r2_data_catalog/` is the longest prefix they share.

Basin Catalog table maintenance writes compaction output under `data/<__ingest_ts_day=day>/` with a `compacted-`
file-name prefix; staging holds two such files for each of 2026-12-15 and 2026-12-16. Sink-written files stay directly
under `data/`. Metadata files change on every commit and every snapshot expiration. The freshness rule counts a key
only when its parent directory is `data/` and its file name does not start with `compacted-`, so a compacted file is
excluded by its directory and again by its name.

## Lake freshness check

`src/worker/telemetry/lake-freshness.ts`, dispatched from the Worker's `scheduled()` handler on the daily `0 6 * * *`
cron (both env blocks declare it beside the weekly rescore cron; `tests/wrangler-config.test.ts` pins the pair). The
check lists the lake bucket through the `TELEMETRY_LAKE` binding under `LAKE_INGEST_PREFIX` and compares the newest
sink-written data file's upload age to a 24-hour threshold; a listing with no data file counts as stale (a sink that
never delivered is a stall). On breach it calls the KV-deduped email path with key `telemetry-lake-stale`, naming the
environment in the subject and the stale age in the text. `TELEMETRY_ENVIRONMENT` gates sending: only `production`
emails; staging logs the breach and stops, because its lake is legitimately quiet most days and routine staging alerts
would train the operator to ignore the production key. Every run emits one `telemetry.lake-freshness` status line.

A data file is a key whose parent directory is `data/` and whose file name does not start with `compacted-`.
Compaction rewrites old data into new files with fresh timestamps, and metadata files change on every commit, so a
whole-bucket signal reads young during a real stall. `LAKE_INGEST_PREFIX` is `__r2_data_catalog/`, the prefix both
buckets share ([Sink layout](#sink-layout)); change the layout record first, then the module. An empty prefix is the
unrecorded sentinel: the check emits `ingest_prefix_unrecorded` and renders no verdict. A listing failure in production
alerts through the same email path with key `telemetry-lake-check-failed`; off production it is log-only.

A staging run reads `stale: false` only when the sink delivered inside the previous 24 hours, so the proof that the rule
finds files in the real layout needs staging traffic on the day before the 06:00 UTC run.

A new production lake reads stale until its sink delivers, so a run that comes before the job's first sink roll emails
once. Production's first run on this code, on 2026-12-17 at 06:01 UTC, read an empty lake: the release had deployed at
05:57 UTC and the job was enabled at 06:13 UTC, so it logged `stale: true` with `notify: sent` and the operator
received one `telemetry lake stale (production)` email. At 07:23 UTC the production lake held 12 sink data files, the
first from 06:21 UTC.

The status line carries `environment`, `newest_age_ms` (the newest data file's age in milliseconds, or null), `stale`
(true, false, or null when no verdict was rendered), `notify`, and `error` when the run could not render a verdict.
`notify` is `skipped` (no breach, or no verdict), `log-only` (a breach, or a failed listing, off production), `sent`,
`deduped`, `unprovisioned` (no email binding), or `send_failed`. `error` is `lake_binding_missing`,
`ingest_prefix_unrecorded`, or the listing's own error message. The line is in the site Worker's Workers Logs and, once
the lake holds the day's rows, in the lake's own `Logs`, where the canonical queries' flattening finds it with
`LIKE '%lake-freshness%'`.

The status lines of the daily runs, read from each lake's own `Logs`. Staging, 2026-12-16 at 06:00:51 UTC:
`stale: false`, `newest_age_ms` 13,439,603, `notify: skipped`. Staging, 2026-12-17 at 06:00:51 UTC: `stale: false`,
`newest_age_ms` 392,083, `notify: skipped`. Staging, 2026-12-18 at 06:00:51 UTC: `stale: false`, `newest_age_ms`
40,689,777 (the newest sink data file from 2026-12-17 at 18:42 UTC), `notify: skipped`. Production, 2026-12-18 at
06:00:59 UTC: `stale: false`, `newest_age_ms` 38,343 (the newest sink data file from 06:00:21 UTC), `notify:
skipped`. The three staging lines show the rule finding sink files in the real layout, each inside the previous 24
hours of staging traffic; production's line is its first run after the job delivered.

When the stale email arrives, check in this order:

1. Read the day's status line. `newest_age_ms` null means the listing held no data file; a number past 86,400,000 is
   the age of the newest one.
2. Read the live job, `GET /accounts/<account_id>/logpush/jobs/<job_id>`, for `enabled`, `last_complete`, `last_error`,
   and `error_message`. The [config export](#config-export) leaves those fields out, so only the live read shows them.
3. Read `logpush` on the site Worker's script (`GET /accounts/<account_id>/workers/scripts`): with it off the job
   exports nothing.
4. Run `scripts/ops/export-telemetry-lake.sh <environment>` and read the `git diff` of `.cloudflare/telemetry-lake/`:
   a difference from the committed stream, sink, pipeline SQL, or job is the change to undo.

No route runs the check on demand. The next 06:00 UTC run reports, and a stall emails at every run until a sink data
file is younger than 24 hours; the sink rolls a file every 300 s or 100 MiB, so a repaired chain delivers within
minutes of the next request.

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

`resourceTally(env)` is the instance to read; `readResources(from, to, now)` returns its rows for a span of UTC days,
and `firstResourceDay(now)` the earliest day still held. The daily digest reads the previous UTC day this way and sums
the counts per resource kind and client class.

### The `/agent-traffic` page

`/agent-traffic` publishes these counts as shares (`src/worker/agent-traffic.ts`). The built page and its twin carry one
`{{AGENT_TRAFFIC}}` placeholder, and `serveAgentTraffic` fills it on each request that is not served from cache. The
window is the complete UTC days from the day after `firstResourceDay`, since that day is partial, through yesterday, at
most 30. The page's `dateModified` is the window's last day, or the built date when that is later. A resource kind with
fewer than 15 requests in the window publishes no shares, and no figure on the page is a count.

A filled page is stored for a day under the cache tag `agent-traffic`. The 06:00 UTC cron purges that one tag in its own
`try` block, after the freshness check and the digest, so a throw in either still purges it. A counter that cannot be
read serves the page with "Figures are unavailable right now.", `Cache-Control: no-store` and no tag, and writes one
`agent-traffic` record at `warn` with `outcome: read_failed`. The unfilled placeholder is never served. `/llms-full.txt`
carries the page's prose and a pointer to the live figures, since no request fills it. Seeding rows for a local preview
needs days before today: today's rows are never in the window. To preview figures, run `bun run dev`, request
`/agent-traffic` once so the `ViewTally` object exists, stop the server, then insert rows into its
`agent_resource (day, kind, client_class, agent, n)` table in the SQLite file under
`.wrangler/state/v3/do/agentnative-site-staging-ViewTally/`, with the first day's rows one day before the others and the
last day yesterday. Start `bun run dev` again to read them.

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

Records every credential minted for the pipeline: name, permission set, scope. Each holds only the permission groups
its calls need, scoped to a lake bucket wherever the API accepts a bucket resource, with no public read path. Each lives
in 1Password vault `secrets-dev`; the item's `credential` field holds the token and `token_id` its ID. Read a value by
item name through the 1Password skill's scripts, never on a command line or in a log.

| Credential         | 1Password item                                                   | Permission set                                                                                                                              | Scope                                                                     | Expiry     | Consumer                                                                                              |
| ------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| Setup token (revoked) | `CF Token - Telemetry Lake Setup (agentnative-site)`             | Workers R2 Data Catalog Write, Pipelines Write, Logs Write, Workers Scripts Write, Workers R2 SQL Read; Workers R2 Storage Bucket Item Read | account (first five); both lake buckets (storage read)                    | revoked | catalog, maintenance, Logpush, pipeline, script-settings, and Basin SQL calls during setup and audits |
| Writer, staging    | `CF Token - Telemetry Lake Writer Staging (agentnative-site)`    | one policy: Workers R2 Data Catalog Write, Workers R2 Storage Bucket Item Write                                                             | bucket `anc-telemetry-lake-staging`                                       | none       | the staging catalog's maintenance credential                                                          |
| Writer, production | `CF Token - Telemetry Lake Writer Production (agentnative-site)` | one policy: Workers R2 Data Catalog Write, Workers R2 Storage Bucket Item Write                                                             | bucket `anc-telemetry-lake`                                               | none       | the production catalog's maintenance credential                                                       |
| Sink, staging      | `CF Token - Telemetry Lake Sink Staging (agentnative-site)`      | Workers R2 Data Catalog Write; Workers R2 Storage Bucket Item Write                                                                         | account (catalog write); bucket `anc-telemetry-lake-staging` (item write) | none       | the staging sink's catalog token                                                                      |
| Sink, production | `CF Token - Telemetry Lake Sink Production (agentnative-site)` | Workers R2 Data Catalog Write; Workers R2 Storage Bucket Item Write | account (catalog write); bucket `anc-telemetry-lake` (item write) | none | the production sink's catalog token |
| Send, staging | `CF Token - Telemetry Pipelines Send Staging (agentnative-site)` | Pipelines Send | account | none | the header token in the staging Logpush job's destination |
| Send, production | `CF Token - Telemetry Pipelines Send Production (agentnative-site)` | Pipelines Send | account | none | the header token in the production Logpush job's destination |
| Config export | `CF Token - Cloudflare Config Export (agentnative-site)` | account: Pipelines Read, Workers Scripts Read, Workers R2 Data Catalog Read, Turnstile Sites Read, Logs Write; zone `anc.dev`: Zone Read, DNS Read, Zone Settings Read, Bot Management Read | account; zone `anc.dev` (zone permissions) | none | every config export refresh; it outlives the setup token |
| Lake reader | `CF Token - Telemetry Lake Reader (agentnative-site)` | Workers R2 SQL Read, Workers R2 Data Catalog Read, Workers R2 Storage Bucket Item Read | account (SQL Read, Data Catalog Read); both lake buckets (Storage Bucket Item Read) | 2027-12-17 | the canonical queries and the export audit |

The lake reader holds read permissions only, and it answered one count query on each lake on 2026-12-21. The setup
token is revoked: on 2026-12-21 `GET /user/tokens/verify` and `GET /accounts/<account_id>/tokens/verify` each
answered HTTP 401 with error 1000 for it, and its item still holds the dead value. No setup token is standing; a
run that needs one mints a token with the setup permission set and stores it in that item.

The API names no resource string for a Basin Catalog Object, so a writer is bound to its bucket resource
(`com.cloudflare.edge.r2.bucket.<account_id>_default_<bucket>`) instead of to its catalog object. The writers are the
catalogs' maintenance credentials only; each sink runs on its own sink token. A Logpush job's destination carries the
Send token of its own environment, so the setup token never reaches a job.

The config export token is read-only apart from Logs Write. Cloudflare's API accepts only Logs Write to list or read a
Logpush job (`GET /accounts/<account_id>/logpush/jobs` and `.../jobs/<job_id>`), and Logs Read cannot see the job, so
dropping Logs Write would end the export of `logpush-job.json`. The same permission lets the token change a job. The
[Logpush permissions page](https://developers.cloudflare.com/logs/logpush/permissions/) gives the reason: only roles
with Log Share edit permissions can read and configure Logpush jobs, because job configurations may contain sensitive
information. Without Workers Scripts Read, the Pipelines lists answer code 100 (`Forbidden`) although the OpenAPI spec
names only Pipelines Read for them. Attempts to write to Pipelines or to DNS are refused.

### Sink token scope

The sink validates its catalog token when the token is set (`PATCH /pipelines/v1/sinks/<sink_id>`, then
`POST /pipelines/v1/pipelines/<pipeline_id>/update_tables`) and refuses one it cannot match to the bucket with code 1012,
`the provided token is not authorized the provided bucket or account_id`. Tried on the staging sink 2026-12-15:

| Token                      | Workers R2 Data Catalog Write | Workers R2 Storage Bucket Item Write | Other                            | Result                   |
| -------------------------- | ----------------------------- | ------------------------------------ | -------------------------------- | ------------------------ |
| Writer, staging            | bucket resource               | bucket resource                      | none                             | refused, code 1012       |
| Experiment token (revoked) | bucket resource               | bucket resource                      | Workers R2 Storage Read, account | refused, code 1012       |
| Sink, staging              | account                       | bucket resource                      | none                             | accepted, sink version 2 |

The sink accepts the catalog group only at account scope. The wizard's own sink token holds both groups at account
scope; the narrower token in the last row keeps file writes to the one lake bucket, so the sink's data access matches
the writers'. Catalog metadata access spans the account's catalogs, which is why the writers, not this token, are the
catalogs' maintenance credentials.

### Writer isolation check

Each writer lists its own catalog's namespaces and is refused the other's. The probe is
`GET https://catalog.cloudflarestorage.com/<account_id>/<bucket>/v1/<prefix>/namespaces`, where `<prefix>` is
`overrides.prefix` from `GET .../<bucket>/v1/config?warehouse=<account_id>_<bucket>`. The config call answers 200 for any
valid token, so it proves nothing about scope. Run 2026-12-15:

| Token              | Catalog                      | Result                                                       |
| ------------------ | ---------------------------- | ------------------------------------------------------------ |
| Writer, staging    | `anc-telemetry-lake-staging` | 200, no namespaces                                           |
| Writer, staging    | `anc-telemetry-lake`         | 403, `Insufficient permission for R2 Data Catalog Warehouse` |
| Writer, production | `anc-telemetry-lake`         | 200, no namespaces                                           |
| Writer, production | `anc-telemetry-lake-staging` | 403, `Insufficient permission for R2 Data Catalog Warehouse` |

### Script export state before the first wizard

Read 2026-12-15 with the setup token through `GET /accounts/<account_id>/workers/scripts`: 26 Worker scripts, and
only `agentnative-site` and `agentnative-site-staging` have `logpush` on. The account held no Logpush job, pipeline,
stream, or sink.

### Wizard attempts

| Attempt | Window (UTC)              | Pause and hold                                                                                  | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------- | ------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1       | 2026-12-15 12:50 to 13:31 | `logpush` false on both site scripts; `deploy.yml` disabled; read back before the wizard opened | The wizard's Dataset step listed no datasets, so no job was created. The account held 0 jobs, pipelines, streams, and sinks afterwards. Both scripts read `logpush: true` again and `deploy.yml` read active.                                                                                                                                                                                                                             |
| 2       | 2026-12-15 13:36 to 13:59 | `logpush` false on both site scripts; `deploy.yml` disabled; read back before the wizard opened | A first run failed at the pipeline step on unquoted SQL columns, and its orphan stream and sink were deleted. The second run created the staging chain at 13:55. The allowlist and filter were set at 13:57 and read back while export was paused. The sink then refused the writer as its catalog token, so the job was disabled at 13:58, both scripts resumed `logpush`, and `deploy.yml` read active at 13:59. No event was exported. |

With the setup token, `GET /accounts/<account_id>/logpush/datasets/workers_trace_events/fields` returns 13 fields, so the
dataset exists at the account scope the wizard uses.

The wizard mints two tokens per chain, named `[Logpush] Pipelines Send: <pipeline>` (the job's destination header) and
`[Pipelines] Basin Catalog: telemetry:trace_events` (the sink's catalog token). The staging chain's pair was revoked
on 2026-12-15 after the job's destination moved to the staging Send token and the sink to the staging sink token. No
wizard-minted token remains, and the production chain never had one.

## Canonical queries

Run in the dashboard's Basin SQL editor against the production catalog, or with
`wrangler basin sql query <account_id>_<bucket> "<sql>"` and a token holding Workers R2 SQL Read in
`WRANGLER_BASIN_SQL_AUTH_TOKEN`. Every column is double-quoted: Basin SQL folds an unquoted identifier to lower case,
and the table's columns are mixed case.

Each statement mixes single and double quotes, so save it to a file and pass its text:

```bash
RF=~/.claude/skills/1password/scripts/read_field.sh
WRANGLER_BASIN_SQL_AUTH_TOKEN="$("$RF" '<token item>' credential)" \
  wrangler basin sql query "${CLOUDFLARE_ACCOUNT_ID}_anc-telemetry-lake" "$(cat query.sql)"
```

`<token item>` is `CF Token - Telemetry Lake Reader (agentnative-site)` ([Credentials](#credentials)). The staging
lake's bucket is `anc-telemetry-lake-staging`.

Each `Logs` element is a JSON string, `{"Level", "Message": [<record>], "TimestampMs"}`, and the emitter's record
sits inside `Message` as a second JSON string, so a quote inside the record reads `\"` in the column. The queries
flatten `Logs` by joining each row to a list of the first 50 row numbers and keeping the element at that index, then
match fields with `LIKE`, where `_` stands for the backslash. They return `longest_logs`, the longest `Logs` array in
the table: a value above 50 means the index list clips lines and the `LIMIT 50` must rise. The index list also needs
the table to hold at least `longest_logs` rows, up to 50. `day` is days since the Unix epoch.

R1 headline: the agent numerator by day, series, and format. `mcp` counts `mcp.request` records, which carry no format.

```sql
SELECT
  CAST(t."EventTimestampMs" / 86400000 AS BIGINT) AS day,
  CASE
    WHEN t."Logs"[idx.i] LIKE '%event_":_"mcp.request_"%' THEN 'mcp'
    WHEN t."Logs"[idx.i] LIKE '%client_class_":_"ai-fetcher_"%' THEN 'ai-fetcher'
    ELSE 'cli-client'
  END AS series,
  CASE
    WHEN t."Logs"[idx.i] LIKE '%event_":_"mcp.request_"%' THEN 'n/a'
    WHEN t."Logs"[idx.i] LIKE '%format_":_"markdown_"%' THEN 'markdown'
    ELSE 'html'
  END AS format,
  count(*) AS requests,
  m.longest_logs
FROM telemetry.trace_events t
CROSS JOIN (
  SELECT CAST(row_number() OVER (ORDER BY "EventTimestampMs") AS BIGINT) AS i
  FROM telemetry.trace_events
  LIMIT 50
) idx
CROSS JOIN (SELECT max(array_length("Logs")) AS longest_logs FROM telemetry.trace_events) m
WHERE idx.i <= array_length(t."Logs")
  AND (
    t."Logs"[idx.i] LIKE '%event_":_"mcp.request_"%'
    OR (
      t."Logs"[idx.i] LIKE '%scope_":_"page.request_"%'
      AND (
        t."Logs"[idx.i] LIKE '%client_class_":_"ai-fetcher_"%'
        OR t."Logs"[idx.i] LIKE '%client_class_":_"cli-client_"%'
      )
    )
  )
GROUP BY 1, 2, 3, 5
ORDER BY 1, 2, 3
```

Crawler series: ai-crawler and search-crawler together as one top-level series, split by kind and named crawler.

```sql
SELECT
  CAST(t."EventTimestampMs" / 86400000 AS BIGINT) AS day,
  CASE WHEN t."Logs"[idx.i] LIKE '%client_class_":_"ai-crawler_"%' THEN 'ai-crawler' ELSE 'search-crawler' END AS crawler_kind,
  regexp_replace(t."Logs"[idx.i], '.*agent_name\W+([A-Za-z0-9_.-]+).*', '\1') AS agent_name,
  count(*) AS requests,
  m.longest_logs
FROM telemetry.trace_events t
CROSS JOIN (
  SELECT CAST(row_number() OVER (ORDER BY "EventTimestampMs") AS BIGINT) AS i
  FROM telemetry.trace_events
  LIMIT 50
) idx
CROSS JOIN (SELECT max(array_length("Logs")) AS longest_logs FROM telemetry.trace_events) m
WHERE idx.i <= array_length(t."Logs")
  AND t."Logs"[idx.i] LIKE '%scope_":_"page.request_"%'
  AND (
    t."Logs"[idx.i] LIKE '%client_class_":_"ai-crawler_"%'
    OR t."Logs"[idx.i] LIKE '%client_class_":_"search-crawler_"%'
  )
GROUP BY 1, 2, 3, 5
ORDER BY 1, 2, 3
```

Unknown line: unknown-class page requests per day, which join no numerator.

```sql
SELECT
  CAST(t."EventTimestampMs" / 86400000 AS BIGINT) AS day,
  count(*) AS requests,
  m.longest_logs
FROM telemetry.trace_events t
CROSS JOIN (
  SELECT CAST(row_number() OVER (ORDER BY "EventTimestampMs") AS BIGINT) AS i
  FROM telemetry.trace_events
  LIMIT 50
) idx
CROSS JOIN (SELECT max(array_length("Logs")) AS longest_logs FROM telemetry.trace_events) m
WHERE idx.i <= array_length(t."Logs")
  AND t."Logs"[idx.i] LIKE '%scope_":_"page.request_"%'
  AND t."Logs"[idx.i] LIKE '%client_class_":_"unknown_"%'
GROUP BY 1, 3
ORDER BY 1
```

Production run, on 2026-12-17 at about 07:57 UTC over the rows from 06:13 UTC, each with `longest_logs` 6. The
headline returned, for day 20804, 1 `ai-fetcher` markdown request, 18 `cli-client` HTML, 199 `cli-client` markdown,
and 150 `mcp`. The crawler series returned 47 `PerplexityBot`, 37 `Googlebot`, and 5 `bingbot`. The unknown line
returned 29.

## Web Analytics

Records the site entry, enablement date, and observed retention. Not yet enabled.

## Zone dashboard (90-day coarse view)

Records the Custom Dashboard over `httpRequests1dGroups`: its name and panels. Not yet created.

## Email Sending onboarding

`anc.dev` is onboarded to Email Sending, with its bounce, SPF, DKIM and DMARC records on `cf-bounce.anc.dev`. Alerts go
to `SUPPORT_CONTACT_EMAIL` in `src/shared/operator-contact.ts`, which Email Routing forwards to the operator's inbox.
Both `wrangler.jsonc` blocks bind `EMAIL`; the module names the sender and the recipient. Steps and checks:
[`docs/runbooks/web-audit-operations.md` § Failure notifications](./web-audit-operations.md#failure-notifications).

## Verification discipline

Freshness checks and CSP/beacon verification read the Worker path and the served edge response. CLI object reads
(`wrangler r2 object get`) can serve stale copies, and built output is not evidence.
