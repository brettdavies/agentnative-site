# Web-audit operations runbook

How to run the website agent-readiness audit against a real target, in each environment, and how to operate the
web-board rescore (weekly cron, post-deploy hook, on-demand triggers). Pairs with the
[MCP operator runbook](./mcp-operator.md) (kill switches, `wrangler tail`) and the
[live-scoring monitoring runbook](./live-scoring-monitoring.md).

## Environments

| Branch | Deploys to                                        | Host                                               | Notes                                                                |
| ------ | ------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| `dev`  | `agentnative-site-staging` Worker (`env.staging`) | `agentnative-site-staging.<subdomain>.workers.dev` | `X-Robots-Tag: noindex` on every response; behind Cloudflare Access. |
| `main` | `agentnative-site` Worker (top-level, production) | `anc.dev` (custom domain)                          | Full indexing, public.                                               |

Source of truth: `.github/workflows/deploy.yml` and the `env.staging` / top-level blocks of `wrangler.jsonc`.

**A `dev` merge reaches staging only, never production.** Production `anc.dev` lags `dev` until a release lands on
`main` (see `RELEASES.md`). Immediately after a `dev` merge, `anc.dev` still serves the previous code and content. This
matters for any audit that reads the target's own content: an audit of `anc.dev` before the production release scores
the old content, and the deploy hook re-scores it once the release lands (see
[Operating the board rescore](#operating-the-board-rescore)).

## The audit endpoint

`POST /api/score` with a JSON body `{ target, site_type?, public_listing?, follow_declarations?, turnstile_token }`
streams NDJSON for either lane; a website target is any host or URL. The terminal `complete` event is the shared result
envelope: `{ kind, tier, target, scorecard_url, markdown_url, json_url, freshness, spec_version, scorecard }`, carrying
the full web scorecard (schema `0.5`). `site_type` is optional (`content` | `api`); omit it to let the audit
auto-detect.

`follow_declarations` defaults to `true`. `false` audits only the site itself and is transient: it skips the cache tier
and the in-flight flags, claims no audit job, writes nothing to R2, rebuilds no board, and its `complete` event carries
null result URLs with `summary_html` in their place. A `public_listing` that differs from the stored choice answers
`400 listing_requires_follow`; a non-boolean value answers `400 invalid_follow_declarations`.

A cache hit answers with a single `application/json` body instead of a stream: the same envelope with no `type`.
Content-type is the discriminator: `application/json` means served from cache, NDJSON means the engine ran. Both shapes
are documented at [/web-scorecard-schema](../../content/web-scorecard-schema.md); the operator-relevant part is that
`freshness` sits outside the scorecard, so its fields never move the schema version.

Two gates sit in front of the audit and shape how you reach it per environment:

- **Turnstile.** Production verifies a real Turnstile token, which you cannot mint from a script. Staging uses the
  Cloudflare always-passes test secret, so any string works (`"turnstile_token": "x"`).
- **SSRF.** `src/worker/audit-web/ssrf.ts` blocks loopback, RFC1918, link-local, `localhost`/`*.internal`, and
  single-label hostnames (no dot). You **cannot** audit a local `bun run dev` server (`http://localhost:8787`) through
  the endpoint; the root fetch is rejected, and the refusal names `anc web <host>`, which audits a local host that
  serves HTTPS from your own network. `bun run dev` serves plain HTTP, so `anc web` reads it as unreachable until TLS
  sits in front of it. The target must be a public host.

### Quick check: the working-tree engine (`scripts/web-audit/run.sh`)

`scripts/web-audit/run.sh` runs the current working tree's audit logic (`scripts/web-audit/audit.ts`, under Bun) against
real remote content and reports every check. It defaults to the staging host, resolves the Cloudflare Access service
token from 1Password, and rebuilds `dist/_internal/web-audit-registry.json` first.

```bash
scripts/web-audit/run.sh                              # full report + score for staging
scripts/web-audit/run.sh --check mcp-get-fast-fail    # one check; exit 0 = pass, 1 = failing, 3 = not evaluable
scripts/web-audit/run.sh --target https://anc.dev/    # a public target (e.g. production after a release)
scripts/web-audit/run.sh --json                       # the full scorecard as JSON
scripts/web-audit/run.sh --no-follow-declarations     # audit only the site, not the hosts it declares
scripts/web-audit/run.sh --no-build                   # reuse the existing dist/ (skip the rebuild)
```

This runs the audit **logic** you are about to ship against **live** content, so a change to an antecedent or a check
assertion shows its effect immediately. A check whose pass depends on the target's own **content** (`noscript-fallback`,
`link-headers`, ...) reads whatever the target currently serves, so verify content-dependent checks against a host that
already serves the new content: staging after a `dev` merge, production after a release.

Under the hood the helper calls `runWebAudit` with a `fetchImpl` that injects the Access service token on the staging
host only. `guardedFetch` uses standard `fetch` plus hostname validation (no Workers-only APIs), so the engine runs
under Bun.

**Why not a deployed self-audit.** The staging Worker cannot audit itself. Cloudflare Access bounces unauthenticated
requests to its login wall, and the engine's internal `guardedFetch` calls do not carry the service token, so every
probe reads the Access page and every check lands `n_a` (score near 0). Running the engine locally and injecting the
token on the staging host sidesteps this; that is what `run.sh` does.

### Against production (`anc.dev`)

For a real user-facing audit, use the site's audit UI (`https://anc.dev/audit`) or the `audit_website` MCP tool. A
scripted `POST /api/score` needs a real Turnstile token, which you cannot mint from a script. To preview the
working-tree engine against live production content, point the helper at it:
`scripts/web-audit/run.sh --target https://anc.dev/` (a public host, so no Access token is fetched).

## Operating the board rescore

The web leaderboard is curated, not crawled: `src/data/web-audit/seed.yaml` holds the domain list (projected at build
time to `dist/_internal/web-seed.json`), and every score lives in R2. The rescore Workflow audits each seeded domain
(one Workflow step per domain) and then rebuilds the two board aggregates (`leaderboard`, `leaderboard-frontpage`) in a
final step. All board surfaces (`/web`, the homepage web pane, `list_website_audits`) read the aggregate;
`/score/<domain>` and `get_website_audit` read per-domain R2. Nothing is committed.

Three triggers start a rescore, all coalescing through a single-flight helper (a start while a batch is in flight no-ops
onto the running instance):

- **Weekly cron.** `triggers.crons` in `wrangler.jsonc` (both envs) fires `scheduled()` every Sunday at 09:00 UTC.
- **Post-deploy hook.** `deploy.yml` POSTs `/api/web-rescore` after each `wrangler deploy`, so a deploy (or a
  `SPEC_VERSION` bump, which rotates every R2 key) repopulates R2 under the current version. The step fails loudly on
  any non-2xx.
- **Manual.** The same endpoint, authed by the `x-web-rescore-secret` header:

  ```bash
  curl -sSf -X POST -H "x-web-rescore-secret: $WEB_RESCORE_SECRET" https://anc.dev/api/web-rescore
  # staging additionally needs the CF Access service-token headers
  ```

  The 202 response carries `{ started, coalesced, instance_id }`. 401 means a wrong or missing header; 500 means the
  Worker-side secret is unset.

**Staleness batching and registry-change reflow.** Each rescore selects the seeded domains whose cached audit is older
than a 2-hour eligibility window (or never audited), oldest-first, in bounded batches, and cycles until none remain, so
one run drains the whole list regardless of size. Recently-audited domains are skipped, so a rescore right after a fresh
board is a cheap aggregate rebuild rather than a full re-audit. The exception is a **registry-shape change**: when the
normalized registry's fingerprint differs from the one recorded in KV (`web_rescore:registry_fp`), the next rescore
forces a full reflow (every domain re-audited regardless of freshness) so cached scorecards re-render under the new
checks and categories, then records the new fingerprint and returns to incremental batching. This covers a display-only
change (for example splitting a category) that does not rotate the `SPEC_VERSION` cache key, and it runs through the
Workflow's own audit path, so it is not subject to the on-demand endpoint's per-source rate limit. Adding or retiering
checks in `registry.yaml` is a registry-shape change; the post-deploy rescore after this kind of PR reflows every
curated seed. Stale `/score/<domain>` pages keep serving the previous row set until that reflow: missing check ids are
omitted, not shown as ghost rows.

**The follow switch and the rescore.** The rescore follows the hosts each site declares only while
`WEB_AUDIT_FOLLOW_ENABLED` is on. While it is off, a re-audit saves each seeded scorecard as not followed:
`follow_declarations: false`, with every row that needs a declared host `n_a` for reason `follow-disabled`. Beside the
fingerprint, KV records the follow state the last rescore ran with (`web_rescore:follow_enabled`, `true` or `false`; any
value but `true` reads as `false`), and a flip in either direction forces the same full reflow a registry change does. A
flip reflows nothing until the next rescore trigger, so after flipping the switch, fire the manual trigger above to
re-score the board under the new state at once.

**Which registry a score ran under.** The fingerprint hashes the registry without its site-only fields together with
`FOLLOW_POLICY_VERSION` (`src/worker/audit-web/registry.ts`), so a release that changes the follow policy reflows the
seeds even when `registry.yaml` is untouched. Every complete audit anc.dev returns or saves records the fingerprint's
first 12 characters as `registry_fingerprint`; the board metadata in R2 carries it (or `unknown`), the result page
closes its checks with "Scored against registry `<prefix>`.", and the markdown twin ends its freshness line with the
same sentence. A scorecard saved before the field existed reads "Registry version not recorded." until it is re-audited.
After a reflow, the recorded fingerprint starts with the prefix the seeded pages show:

```bash
wrangler kv key get --binding SCORE_KV --remote web_rescore:registry_fp   # add --env staging for staging
```

**When to fire the manual trigger.** Three events need the manual trigger above, because no hook fires the rescore for
them:

- **A flip of `WEB_AUDIT_FOLLOW_ENABLED`.** The flip changes the recorded follow state, and the manual run reflows every
  seed under it.
- **A rollback.** `wrangler rollback` fires no deploy hook. When the restored build's registry or follow policy differs
  from the release it replaces, its fingerprint differs from the one KV recorded, and the manual run reflows every seed
  under the restored registry.
- **Domain-budget deferrals in a reflow.** A seed whose rows a declared domain's spent hourly budget left unevaluated is
  not saved when it has a saved scorecard from the last 24 hours, or one R2 could not read: the rescore logs
  `scope: web-rescore` with `cause: domain-budget`, skips that seed, and its saved scorecard stays on the board. A seed
  with no saved scorecard (a new seed, or every seed after a vendored-spec bump, which changes the cache key) is saved
  as any audit, so it is never left off the board. A saved scorecard older than 24 hours is replaced too, so a third
  party that keeps a declared domain's hour spent cannot freeze a seed's score. Seeds that declare one domain drain its
  hour together, so a release reflow can defer several. Fire the manual trigger after the hour turns (the next full UTC
  hour, when every hourly budget opens a new bucket). A deferred seed keeps the scorecard it had, which records the
  registry it was scored under before the reflow, so the next trigger re-audits it whatever its age.

**Secrets.** `WEB_RESCORE_SECRET` is a `wrangler secret put` value on both Workers (`--env staging` and production) and
lives in the GitHub environment secret `ANC_WEB_RESCORE_SECRET` for the deploy hook. Rotate by setting a new value in
both places; there is no fallback window.

**On-demand freshness.** An on-demand audit (`audit_website` or `POST /api/score`) of a seeded domain rebuilds the
aggregates immediately, so a board entry refreshes without waiting for the batch. A cached entry younger than 1 minute
serves as-is; older entries re-run on demand. Every per-target result surface reports that boundary as `refresh_after`,
the earliest instant a re-audit leaves the cache-reuse window; the kill switch, rate limits, and service failures can
still block a fresh audit after it passes. The window is `WEB_AUDIT_STALE_AFTER_MS` in `src/worker/audit-web/cache.ts`;
`refresh_after` is derived from the stored `scored_at` on every read rather than stored, so retuning that constant moves
every advertised boundary with it and no stored value goes stale.

**Verifying the freshness contract after a deploy.** A fresh run and the cache read that immediately follows it must
report the same `scored_at` and `refresh_after` and differ only on `cached`. Against staging (add the CF Access
service-token headers; staging binds the always-passes Turnstile secret, so any token string verifies):

```bash
HOST=https://agentnative-site-staging.<subdomain>.workers.dev
BODY='{"target":"<target>","turnstile_token":"x"}'
# 1. fresh run: streams NDJSON; the terminal line carries freshness.cached=false
curl -sSf -X POST "$HOST/api/score" -H 'content-type: application/json' -d "$BODY" \
  | tail -1 | jq '.freshness'
# 2. immediately re-read: a single JSON body, same instants, cached=true
curl -sSf -X POST "$HOST/api/score" -H 'content-type: application/json' -d "$BODY" \
  | jq '.freshness'
```

`GET /score/<domain>` and its `.md` twin state the same two instants in prose, `/score/<domain>/json` carries the same
`freshness` object, and `get_website_audit` returns that same envelope, so a disagreement between any two of those
surfaces means storage and a response have drifted.

**In-page tools never transact.** The entry form's three WebMCP tools (`set_surface`, `fill_target`, `open_audit`) fill
the form and hop to the audit page; none of them submits. The progress page loads no WebMCP script at all. A source
guard (`tests/webmcp-source-guard.test.ts`) fails the build on any construct that would let a tool transact for a
visitor. Fresh audits arrive only through `POST /api/score` (Turnstile-gated) and the `audit_website` MCP tool
(IP-gated), which is where the kill switches and the limiters sit.

### Kill-switch polarity, per lane

The two lanes disagree on what an absent switch means, and the disagreement is deliberate: the CLI lane's switch lives
in KV where an absent key is the normal steady state, while the website lane's lives in `wrangler.jsonc` vars where an
absent value means the deploy forgot it.

| Switch                     | Lane | Absent means | Set to `"true"` means | Reaches                                                                    |
| -------------------------- | ---- | ------------ | --------------------- | -------------------------------------------------------------------------- |
| `MCP_LIVE_SCORING_ENABLED` | CLI  | disabled     | enabled               | `score_cli`; the read tier stays alive                                     |
| `WEB_AUDIT_ENABLED`        | web  | disabled     | enabled               | `audit_website`, `set_website_public_listing`, and the endpoint's web lane |
| `MCP_ENABLED`              | both | disabled     | enabled               | the whole MCP surface                                                      |

A missing binding, as opposed to a missing value, fails closed on both lanes. Flipping any of them off leaves every
cached result readable: the read tiers and the result route never consult a switch, so a disabled lane serves what it
has and refuses only the fresh run.

### Deploy, rescore, sitemap: the order that matters

Run these in order after a deploy that changes which pages exist. Each step's output is the next step's input, so
reversing two of them reads as a failure that is really a race:

1. **Deploy**, then wait for the rollout to reach `ready`.
2. **Purge** the zone when the release retired or renamed a public path (see `RELEASES.md`). A tag purge cannot reach a
   path whose route is gone. A retired path that still redirects is cached too, so it needs the purge as much as one
   that started answering 404.
3. **Rescore**, and let the instance finish. The post-deploy hook starts it; a manual run uses the endpoint below.
4. **Walk the sitemap** (`postflight.sh --env <env> sitemap`). The sitemap lists a result page per seeded domain, and a
   domain the rescore has not written yet answers 404. Walking before the rescore drains reports those 404s as
   retirement failures, which is the one reading that is certainly wrong.

**Cold start / empty board.** After a fresh deploy or a `SPEC_VERSION` bump, the board and homepage pane render a
"scoring in progress" empty state until the deploy hook's batch lands. If the empty state persists, check the Workflow:

```bash
wrangler workflows instances list web-rescore            # production (web-rescore-staging on staging)
wrangler workflows instances describe web-rescore <id>
```

A per-domain step failure is logged (`scope: web-rescore`) and skipped; that domain drops off the board until the next
successful rescore of it.

**Adding a board entry.** Add the row to `seed.yaml`, merge, and either wait for the deploy hook (fires on that same
merge) or trigger the endpoint manually.

## Logging

Every audit, on every surface (the streaming route, the `audit_website` MCP tool, the rescore Workflow), emits one
summary line to Workers Logs (`observability.enabled` with 100% head sampling in `wrangler.jsonc`):

- `scope: web-audit.run`: target, surface (`stream` | `mcp` | `rescore`), terminal state (`complete` | `incomplete` |
  `unreachable` | `none` when the engine threw), discovered MCP endpoint, elapsed ms, and a per-status check count. A
  run that reaches a terminal scorecard also carries what its follow phase spent: `follow_outcomes` (declared-hosts
  trail entries per outcome), `follow_budget_causes` (`budget-exceeded` entries per cause), `follow_requests`,
  `follow_elapsed_ms`, `follow_domain_requests` (requests per declared registrable domain, keyed by the domain's
  SHA-256, the same hash its budget key carries), and `follow_budget_errors` (reservations a budget layer error decided,
  per error: `burst-refused` and `read-refused` when the burst floor or the hourly read threw and the domain was
  refused, `put-admitted` when the hourly write threw after a read that showed room and the audit was admitted). A
  `domain-budget` cause that no `burst-refused` or `read-refused` error accounts for is a spent budget. The same run
  also carries what its request memo held, read when the audit completes: `memo_requests_sent` (every request the audit
  sent, redirect hops included), `memo_requests_reused` (requests answered from an answer already received),
  `memo_retained_bytes` (body bytes kept against the 8 MiB per-audit cap, counting an answer a better one replaced),
  `memo_bodies_retained`, `memo_largest_body_bytes`, `memo_bodies_over_body_cap` and `memo_bodies_over_total_cap`
  (bodies not kept for being over 1 MiB, or for arriving after the audit spent its total), and `memo_reads_open` (body
  reads still running whose bytes are not counted yet). A nonzero `memo_bodies_over_total_cap` means the audit spent its
  cap: a later caller that needs one of those bodies sends its request again.
- `scope: web-audit.error`: the engine or stream task threw; carries the target, surface, and message.

Query them in the dashboard under Workers & Pages -> agentnative-site -> Logs, filtering on the `scope` field.

A listing change is not an audit and writes no `web-audit.run` line. `set_website_public_listing` writes one
`scope: web-listing.change` record for each change it applies, once the new value is stored: `target` (the resolved host
whose stored listing changed, so `www.<domain>` folded onto `<domain>` logs `<domain>`), `public_listing` (the value now
stored), and `surface` (`mcp`). A call that finds the value already stored, a curated site, a refusal, and a change that
fails to save write no such record; the request's `mcp.request` line (`name: set_website_public_listing`) records the
call and its transport outcome, not the tool's answer. The browser form's listing-only change logs an `audit.request`
row with `outcome: patched`, keyed on the requested host and also written when the re-read finds the value already
stored, so a count of every listing-only change reads both and its browser side can run slightly high.

### The declared-domain budget

Every audit that follows a site's declarations draws one unit per declared registrable domain before its first request
there, whichever site declared it and whichever surface ran the audit. The registrable domain comes from the public
suffix list with its private section, so `api.stripe.com` and `mcp.stripe.com` share `stripe.com`'s budget while
`a.github.io` and `b.github.io` hold their own. Two layers, both keyed by the domain's SHA-256, and both approximate:

- **Hourly ceiling:** about 30 audits per domain per clock hour (UTC), a KV counter in `SCORE_KV` at
  `web_audit_follow:<sha256(domain)>:<hour bucket>`, where the bucket is the epoch milliseconds divided by 3,600,000,
  with a 2-hour TTL. The counter is read, then written, on an eventually consistent store, so audits that read it at
  once can each be admitted, and an admitted audit whose write KV refuses goes uncounted.
- **Burst floor:** about 10 audits per domain per 60 seconds in each Cloudflare location, the `WEB_AUDIT_DOMAIN_LIMITER`
  rate-limit binding. Cloudflare keeps the binding's counters local to the location the Worker runs in and eventually
  consistent, so audits served from different locations do not share one floor.

A refused domain's hosts receive nothing for that audit: the trail records `budget-exceeded` with cause `domain-budget`,
and the rows that needed those hosts read `declared-host-budget-exceeded`. A missing binding skips its layer. A burst
floor or hourly read that errors refuses the domain for that audit. An hourly write that errors after the read showed
room admits it: the burst floor already admitted the audit, and Workers KV refuses a second write to one key within a
second, which audits of one domain running at once reach routinely. The hour under-counts such a burst, and the burst
floor still bounds it. The run record's `follow_budget_errors` counts each reservation a layer error decided.

To list the domains drawing on their budget, and to find one domain's counter:

```bash
wrangler kv key list --binding SCORE_KV --remote --prefix "web_audit_follow:"   # add --env staging for staging
printf '%s' stripe.com | sha256sum                                              # the hash in that domain's key
```

### Debug logging

`WEB_AUDIT_DEBUG: "true"` adds one `web-audit.check` line per check result (id, status, evidence) and a
`web-audit.discovery` line carrying the full probe evidence. Staging binds it in `env.staging.vars`, so every staging
audit is verbose. Production stays at summary-only; for an incident, flip it transiently without a commit:

```bash
wrangler deploy --var WEB_AUDIT_DEBUG:true    # production is the top-level env: no --env flag
# ... reproduce, read logs ...
wrangler deploy                               # redeploy the committed config to turn it back off
```

### Diagnosing a blocked or unreachable target

A target behind a bot-blocking CDN produces one of two log signatures:

- `terminal: "complete"` with a check count dominated by `broken` and evidence full of one repeated status (401/403
  everywhere): the CDN answers, but refuses the auditor. The score is genuine (the site is agent-hostile), and the
  evidence names the status.
- `terminal: "unreachable"`: nothing (root fetch or discovery probe) returned an HTTP status. The engine ends the run
  without caching, the page and tool report the target as unreachable. The CDN tarpits datacenter clients.

A root served over plain HTTP, or one that redirects to HTTP, also ends `unreachable`, right after the root fetch, with
the reason `<target> redirects to http, and anc sends no plaintext request.` (or `is not https`). anc never takes that
hop, so the site has to serve its root over HTTPS before it can be scored; a stored or board score stays as it was.

Probes identify themselves with the `anc-web-audit/1.0` User-Agent (`AUDIT_USER_AGENT` in
`src/worker/audit-web/ssrf.ts`), which several CDNs treat more leniently than UA-less requests. Do not change it to
impersonate a browser: the audit measures how a site treats agents, and evading the block would score a site the auditor
cannot honestly reach.

## Failure notifications

`src/worker/notify.ts` emails the operator when the audit engine throws (stream task or MCP tool) on staging or
production, deduplicated to one email per alert key per hour through `SCORE_KV`. The lake-freshness stall alert uses the
same path and sends only from production ([sitewide analytics runbook](./sitewide-analytics.md#lake-freshness-check)).
Alerts go from `ALERT_SENDER_EMAIL` to `OPERATOR_CONTACT_EMAIL` in `src/shared/operator-contact.ts`, the contact
`/.well-known/security.txt` publishes. An environment without the binding gets `unprovisioned` from `notifyFailure`, and
its failures show only in Workers Logs: `web-audit.error` for the audit engine, `telemetry.lake-freshness` for the lake
check.

Provisioning (Cloudflare Email Service, Email Sending beta, Workers Paid):

1. Dashboard -> Compute -> Email Service -> Email Sending -> Onboard Domain -> pick the site zone. Cloudflare adds the
   bounce/SPF/DKIM/DMARC records on a `cf-bounce` subdomain.
2. Verify the destination address (Email Routing -> Destination addresses) if it is off-zone; sending to verified
   destination addresses is free on all plans.
3. Both `wrangler.jsonc` blocks declare the binding, which wrangler does not inherit, pinned by
   `tests/wrangler-config.test.ts`; the addresses come only from `src/shared/operator-contact.ts`. A `dev` merge deploys
   the staging block; the top-level block reaches production with the next release.

   ```jsonc
   "send_email": [{ "name": "EMAIL" }]
   ```

4. Confirm each environment after its first deploy with the binding, without forcing an audit failure:
   - Read-only binding check: the deployed version lists the `EMAIL` `send_email` binding
     (`bun x wrangler versions view <version-id> --env staging`; production takes no `--env`).
   - One test send from the module's sender to its contact address through the Email Sending REST API. It exercises the
     domain, the sender, and the recipient without running the Worker.
   - On the first real alert: an `alert:<key>` entry in that environment's `SCORE_KV`
     (`bun x wrangler kv key list --binding SCORE_KV --prefix alert: --remote`, plus `--env staging` there), expiring an
     hour after the email went out, and the message in the Email Sending activity log. A repeat failure within that hour
     logs another `web-audit.error` and sends no second email.

   The `notifyFailure` tests in `tests/web-audit-observability.test.ts` cover the Worker's send and dedupe logic.

### Audit notices

On production the site also emails the operator once for each audit a visitor starts, through the audit form
(`POST /api/score`), `score_cli`, or `audit_website`. An answer served from an existing scorecard before a run starts, a
request that attaches to a run already in progress, and a rescore send nothing. Staging and local runs send nothing,
and so does a run whose MCP client names itself `anc-mcp-smoke`, the name the live audit in
`scripts/release/mcp-smoke.sh` declares. `src/worker/audit/notice.ts` holds these gates and writes the message.

The [view tally](./sitewide-analytics.md#views-digest) counts the day's runs, keeping the current and previous UTC day.
The cap is 100 emails a day: the first run over it sends one cap-reached email, and later runs that day are counted and
send nothing. A run claims its number before it sends: one call adds it to the day's count and returns the new total, so
runs that end together each get their own number and the cap holds. The next views digest reports how many audits sent
no email.

Each started run writes one `notify.audit-run` record to Workers Logs with `lane`, `surface`, `target`, `result`
(`fresh`, `cached`, or how the run ended), `day_count` (null when the run was not counted), and `outcome`:

| `outcome`             | What happened                                                       |
| --------------------- | ------------------------------------------------------------------- |
| `sent`                | the email went out                                                  |
| `send_failed`         | the binding refused the message; `notify.send_failed` has the error |
| `cap_notice`          | the run was the first over the cap and sent the cap-reached email   |
| `capped`              | over the cap: counted, nothing sent                                 |
| `counter_unavailable` | no `VIEW_TALLY`, or the claim failed, so nothing was sent           |
| `unprovisioned`       | no `EMAIL` binding                                                  |
| `skipped_environment` | not production                                                      |
| `skipped_site_run`    | the release smoke's run                                             |
