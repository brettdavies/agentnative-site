---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "anc.dev search-presence monitor and Google request-indexing queue - Plan"
type: feat
status: proposed
date: 2026-12-08
topic: search-presence-monitor
---

# anc.dev search-presence monitor and Google request-indexing queue - Plan

## Goal Capsule

- **Objective:** anc.dev's standing in Google, Bing, Brave, Common Crawl and Anthropic's web search is measured every week and after every production release, without a Claude session. A dated report lands in the prime checkout's `.context/search-presence/`, and an alert fires only when a measure gets worse. After each release, the URLs whose content changed go to IndexNow through OpenSEO. A Google Request-indexing queue in business order waits for Brett's clicks, with a log that records each request's status before and after.
- **Means:** the search-presence skill (`~/dev/agent-skills/search-presence/`) already holds most of the machinery: coverage with a quota ledger, the submission ledger keyed on content fingerprints, the deploy queue, `fleet.py` snapshots, `report.py`, and the Anthropic and Brave lanes with their budget. Six skill units (K1 to K6) close the gaps the requirements open. Two dotfiles units (D1, D2) add the wrapper, its key loading, the timers and the alert. One site unit (S1) commits the site config. CI's part is the PR gate's existing build-time guards (B6).
- **Authority:** Brett's 2026-12-08 answers (A1 to A5, B1 to B9 below) are settled requirements. Key Technical Decisions bind mechanism, and units override neither.
- **Execution profile:**
  - agentnative-site: one PR (S1) from a `feat/` branch cut from `dev`, squash-merged to `dev`.
  - agent-skills: six PRs (K1 to K6) to `main`, that repo's only long-lived branch, as one stack in the order § PR sequence gives. `~/.claude/skills` is a symlink to that repo's prime working tree, so each unit reaches the timer once it is on `main` and that prime has fast-forwarded to it (nightly, or by hand; § Operator steps, Syncing the primes).
  - dotfiles: two PRs (D1, D2) from `feat/` branches cut from `dev`.
  - § Operator steps: the IndexNow baseline, enabling the timers, the first run, the requests, the Brave submissions.
- **Stop conditions:**
  - Any code path would call an OpenSEO tool outside the allowlist in KTD2 (`list_projects`, `inspect_urls`, `submit_indexnow_urls`): stop. DataForSEO spend and `save_project_website_setup`'s paid tracking hide behind other tool names.
  - A run would send IndexNow for a URL whose fingerprint the ledger already accepted, or before the first-run choice is recorded: stop. The skill refuses this today; nothing here may weaken it.
  - Any output, log, report, snapshot, fixture or committed file would carry a key's value, the IndexNow key, the OpenSEO host name or its project id: stop and remove it.
  - The Brave form shows a visible CAPTCHA, a failed challenge, or an error page: the interactive session stops and reports (B9).
- **Who finishes:** slots build each PR and run the reviews its unit names. Brett approves every merge and makes every Request indexing click. The agentnative-site prime runs the Brave submissions and the first monitor run.

---

## Requirements

Settled by Brett on 2026-12-08. Not reopened here.

| #      | Requirement                                                                                                                                                                                                                                                   | Where it lands               |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| A1     | Start fresh from Search Console's current index state; no earlier tracker carries over.                                                                                                                                                                       | O3, K1                       |
| A2     | The queue and the request log live in `~/dev/agentnative-site/.context/search-presence/` only (no GitHub issue, no vault copy). The log records each URL, the date requested, and its status before and after.                                                | K4, D1, § Files              |
| A3     | A queue after each production release, plus a weekly batch while a backlog remains. Brett clicks "Request indexing" himself.                                                                                                                                  | K4, D1                       |
| A4     | Business order: core pages, then the best-known scorecards (ripgrep, jq, gh), then `/fix/` pages, then the rest.                                                                                                                                              | K4, S1                       |
| A5     | Index state read through OpenSEO `inspect_urls` over the existing Search Console connection.                                                                                                                                                                  | K1, KTD1                     |
| B1     | Indexes: Google, Bing, Brave, Common Crawl. Not Yandex.                                                                                                                                                                                                       | K1, K3, K5, D1               |
| B2, B5 | Answer engines: Anthropic only, through `answer_engines.py --lane anthropic` and its budget. No new spend: Perplexity, OpenAI, Exa and xAI stay off.                                                                                                         | K5, KTD7, § Budgets          |
| B3     | Depth: the config's key pages for the answer engine; every sitemap URL for the free indexes.                                                                                                                                                                  | K5, D1                       |
| B4     | Cadence: weekly and after each production release; the plan defines how a job detects a release.                                                                                                                                                             | KTD4, D1, D2                 |
| B6     | The monitor runs only from a local systemd user timer in `~/dotfiles`, reading its keys from 1Password through the 1password skill's scripts. The CI side is the PR gate's existing build-time guards (`tests/search-head-guard.test.ts`); no post-deploy CI gate. | D1, D2, KTD11               |
| B7     | A dated report in `.context/search-presence/`, and an alert only when something gets worse. The plan defines the channel and "worse" per measure.                                                                                                            | K6, D1, KTD5, § Worse        |
| B8     | IndexNow sent automatically through OpenSEO after each production release, for added and changed URLs only (the fingerprint decides).                                                                                                                         | K2, D1                       |
| B9     | Brave: every sitemap URL through `search.brave.com/submit-url`, driven in a browser by an agent, paced over days, stopped at the first visible CAPTCHA, failed challenge or error page, each URL logged. Coverage tracked by a weekly `site:anc.dev` check. | § Brave submissions, K5, D1  |

Two of these were settled after the first brief, both relayed by openseo-exploration:

- **B6 (Brett, 2026-12-08):** local timer only, with the existing build-time guards as the CI side. There is no `deploy.yml` job and no `SEARCH_PRESENCE_SKILL_TOKEN` repository secret.
- **B9 stop rule (Brett, 2026-12-08):** the submit form's automatic proof-of-work challenge is normal operation and does not stop the run. A visible CAPTCHA, a failed challenge, or an error page stops it.

---

## What exists, and the gaps

The skill's scripts and references were read at agent-skills 19d5f8d. `main` is at 6bbbca0 on 2026-12-08, with no change under `search-presence/` since 2026-10-08. OpenSEO's MCP tools were read from source at v0.1.34 and confirmed against the deployed instance's `tools/list` (§ Evidence log).

| Need                                   | What the skill has                                                                                                    | Gap, and the unit that closes it                                                                                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Google index state (A5)                | `coverage.py` and `deploy_queue.py` inspect through `gog` (`search_console.inspect`), cached per property, charged to the quota ledger | No OpenSEO path. **K1** adds an OpenSEO client and routes inspection through `inspect_urls` when the config says so                                                                             |
| IndexNow after a release (B8)          | `submit.py`: fingerprints, the submission ledger, the first-run gate (Q2), the Crawler Hints hold (N3), direct POST with `INDEXNOW_KEY` | No OpenSEO transport. **K2** sends the IndexNow channel through `submit_indexnow_urls` and records `via: "openseo"`                                                                             |
| Common Crawl (B1)                      | Nothing (only CCBot in the robots and crawler tables)                                                                 | **K3**: a Common Crawl capture check (row J1) and a fleet step                                                                                                                                  |
| Business-order queue (A4)              | G7 and G10 order by Google priority (old fault, not indexed, stale copy)                                              | **K4**: configurable tiers applied when the queue is written; a TSV queue file                                                                                                                 |
| Request log with before and after (A2) | `--requested` reads `<date> <url> [<account>]`; "the skill reads it and never writes it"                              | **K4**: a TSV log with `status_before` and `status_after`, written by `request_log.py add` (operator) and `update` (monitor)                                                                    |
| Anthropic only, key-page depth (B2, B3) | `fleet.py run --answers` runs every lane whose key is set, all checks (the Cursor lane too, when its login exists)   | **K5**: lanes from the config's `[answers]` table, and `--answers presence` for release runs                                                                                                   |
| Bing pace                              | `coverage.py --bing-pace` defaults to 5 s                                                                             | **K5**: default 8 s (5 s was throttled and 8 s finished 174 URLs on 2026-11-14, `findings.md`)                                                                                                 |
| Request log into the fleet             | `coverage.py` and `deploy_queue.py` take `--requested`; `fleet.py` does not pass it                                   | **K5**: `fleet.py run --requested <file>`                                                                                                                                                       |
| "Worse" (B7)                           | `report.py diff` lists new, resolved and changed findings between two snapshots; E10 warns on a lower inventory share | **K6**: `report.py worse` with per-measure rules over the kept snapshots, per-URL index states in the snapshot, and a coverage-by-index section in `render`                                     |
| Timer, keys, release detection (B4, B6) | The skill reads keys from the environment and never runs on its own                                                  | **D1**: `search-presence-monitor` wrapper; **D2**: the systemd units                                                                                                                            |
| The site config                        | A draft that passes `fleet.py validate`, outside the repo                                                             | **S1**: `search-presence.toml` at the repo root, with the keys K1, K2, K4 and K5 add                                                                                                            |
| Brave depth                            | Inventory: `inventory.queries` searches, 20 results each, no paging                                                   | Config only: `inventory.queries = 10` (S1). Paging is deferred with a trigger (§ Deferred)                                                                                                     |

What the monitor deliberately does not use: `report.py issue` (A2 forbids a GitHub issue), the `gog` Google path (A5), `submit.py`'s Bing URL and Google sitemap channels (B8 names IndexNow only), `core_web_vitals.py` (not in B1), every answer-engine lane but Anthropic and Brave, and the org's reusable `search-presence.yml` workflow (B6).

---

## Key Technical Decisions

### KTD1: OpenSEO from a non-interactive job is plain HTTP to its MCP endpoint

OpenSEO's MCP server is streamable HTTP. A job sends JSON-RPC `tools/call` as an HTTP POST to `<OpenSEO>/mcp` with `Authorization: Bearer <API key>` and gets JSON back. No Claude session is involved. This was checked on 2026-12-08 with `curl` against the deployed instance: `initialize`, `tools/call whoami`, `tools/call list_projects` and `tools/list` all answered HTTP 200 with `application/json`, with no `Mcp-Session-Id` header (stateless), on protocol `2025-06-18`. The server accepts the key as `x-api-key` or as a Bearer token with the `oseo_` prefix (`src/server/mcp/api-key-auth.ts`). It answers a revoked key with 401 `invalid_api_key`, a revoked organization with 403, and a rate limit with 429 and `Retry-After`.

- **Where it runs:** only on the workstation. The OpenSEO host is a tailnet name and a private identifier, so it appears in no committed file (dotfiles and agentnative-site are both public).
- **Credentials:** the 1Password item "OpenSEO API Key - Claude Code (openseo)", field `credential` (the key) and field `hostname` (the host). The skill reads `OPENSEO_API_KEY` and `OPENSEO_URL` from the environment; D1 exports them from the item for the one command.
- **The project:** resolved at run time by `list_projects`, as the one project whose `domain` equals the config origin's host. Today that is the project named "Default" with domain `anc.dev`. No project id is written anywhere.
- **The fallback, if OpenSEO were unusable:** the skill's existing `gog` path (`google.via = "gog"`). It needs a Google login for an account that owns `sc-domain:anc.dev` on the machine running the job, and costs about 6 s per inspection against OpenSEO's 5-way concurrency. It stays the default for other sites and is not used here.

### KTD2: An allowlist of three OpenSEO tools, enforced in code

`_openseo.py` refuses any tool name outside `{"list_projects", "inspect_urls", "submit_indexnow_urls"}` before it opens a socket. The other 81 tools include DataForSEO research, AI-visibility checks, and `save_project_website_setup`, which starts weekly paid tracking. A guard test calls a forbidden name and asserts that no request was made, and is observed failing with the check removed.

### KTD3: Machine state stays in the skill's state directory; human files go in `.context/search-presence/`

The quota ledger, the submission ledger (`~/.local/state/search-presence/submissions.json`, the fingerprint ledger B8 relies on), the coverage cache, the fleet snapshots, the answer-engine records and the new Common Crawl cache stay under the skill's default state directory (`$SEARCH_PRESENCE_STATE_DIR` when set, else `$XDG_STATE_HOME/search-presence`, else `~/.local/state/search-presence`; neither variable is set in the interactive shell on 2026-12-08, and D1 passes both through unchanged, so a timer run resolves the directory an interactive run does). Interactive skill runs in Claude sessions use the same directory and the same skill tree (`~/.claude/skills/search-presence`, the agent-skills prime on `main`), so a manual run and a timer run share one quota count, one set of fingerprints and one lock. Separate directories would double-spend the property's 2,000 daily inspections and resend IndexNow for changes the other copy already sent. The files Brett reads or edits (the queue, the request log, the Brave log, the reports, the alert) live in the prime checkout's `.context/search-presence/` (A2).

### KTD4: A production release is a new successful deployment in GitHub's `production` environment

`deploy.yml`'s `production` job declares `environment: production`, so GitHub records a deployment with statuses. Read 2026-12-08: the latest deployment (sha 89ceab5, ref `main`) has a `success` status at 2026-11-13T23:18:12Z with `environment_url` `https://anc.dev`. D1's release mode reads `GET repos/brettdavies/agentnative-site/deployments?environment=production&per_page=1`, then that deployment's newest status. A deployment id not yet in `state/last-release.json`, with state `success`, is a release. Its status's `created_at` becomes `--deployed-at`, the time production went live. This covers merges to `main` and `workflow_dispatch` redeploys alike; a redeploy of an unchanged tree changes no fingerprint and sends nothing. A release timer polls every 30 minutes, about 96 GitHub calls a day on the `gh` login. GitHub Releases are not the signal, because they are created by hand after the merge (`RELEASES.md` § After merge).

### KTD5: The alert is a failed systemd user unit, kept failed by an alert file until acknowledged

This follows `docs/solutions/design-patterns/headless-scheduled-check-alerts-by-failing-its-unit-and-agent-sessions-list-failed-units.md`. The dotfiles SessionStart hook `failed-user-units.sh` names every failed user unit under the banner of every Claude session on the host, and in the agent's context. When `report.py worse` exits 1, D1 appends the worse list to `.context/search-presence/alert.md` and exits 1. Every later run of either unit also exits 1 while `alert.md` exists, so the 30-minute release tick keeps the alert up instead of clearing it on its next quiet run. Acknowledging first reads both units' state with `systemctl --user show -p Result -p StatusText search-presence-weekly.service search-presence-release.service`, because a weekly run's own failure is not copied into `alert.md` and the reset clears it; then it is one command, `trash ~/dev/agentnative-site/.context/search-presence/alert.md && systemctl --user reset-failed search-presence-weekly.service search-presence-release.service`; without `reset-failed` the weekly unit would stay failed until its next Monday run. From an agent session these `systemctl --user` commands need the `XDG_RUNTIME_DIR` fallback (§ Operator steps). On exit 1 or 2, D1 sets the unit's status text with `systemd-notify --status="<n> worse | <reason>; read <alert.md path>; ack: trash it and reset-failed both units"`, which `failed-user-units.sh` prints beside the unit's name, so the session banner carries the next step (the `nvidia-gpu-verify` unit's pattern, with `NotifyAccess=all`). Three release-run failures also go into `alert.md`, because each would otherwise clear at the next 30-minute tick: the IndexNow first-run gate refusing the send (step 4), the IndexNow send failing for another reason (step 4), and a step that fails outright (step 9). No mail, chat or push channel is added.

### KTD6: Common Crawl is read from its ZipNum index over HTTP ranges, not from the CDX server

On 2026-12-08, `index.commoncrawl.org/<crawl>-index?url=...` answered 504 after about 10 s to every query, wildcard and exact URL alike, while `index.commoncrawl.org/collinfo.json` answered 200 with 130 crawls. Each crawl's secondary index `cc-index/collections/<crawl>/indexes/cluster.idx` on `data.commoncrawl.org` is a sorted text file (104,520,381 bytes for CC-MAIN-2026-43) served with `accept-ranges: bytes`. A binary search by `Range` request over it finds the block holding `dev,anc)/`, and one ranged GET of that block from its `cdx-NNNNN.gz` shard yields every capture. The planning probe did this in a HEAD and 16 ranged requests per crawl (14 probes, the 64 KiB window, one shard block). CC-MAIN-2026-47 (November 2026) holds 369 anc.dev captures covering 141 of the 174 sitemap URLs; the 33 it misses are all `/score/` pages. CC-MAIN-2026-43 holds none. A published crawl's index never changes, so each crawl is read once and cached.

### KTD7: Answer engines run at full depth weekly and at key-page depth after a release

B3 sets the answer engine's depth at the config's key pages (E2 presence). A weekly run adds the brand and core questions (E3, E4), which is how the 2026-11-14 run measured. A release run passes `--answers presence`. Arithmetic, from the 2026-11-14 run (Anthropic 35 calls, 0.66 USD) and production deployments of 8, 7, 8, 5, 7 and 8 a month from June to November 2026: all checks on every run would cost up to (4.35 + 8) × 0.66 = 8.15 USD a month in Anthropic spend, plus about 1.54 USD of Brave bookkeeping (below), 9.69 USD against the 10 USD budget. With presence only on release runs, the month comes to about 4.37 USD (§ Budgets). A full lane minutes after a release would measure the pre-release index anyway: Claude's search reads Brave's index (`findings.md`), and Brave recrawls on its own schedule. The config's `lanes` also names `brave`. Its checks query Brave's own search index, which B1 names as an index and whose inventory (E10) is B9's weekly `site:anc.dev` check, on the free key with no real spend; B2's off list names the paid lanes, so it does not cover Brave.

### KTD8: Business order is a list of path tiers in the site config, applied when the queue is written

```toml
[[queue.tiers]]
name = "core"
paths = ["/*", "!/score/*", "!/fix/*"]

[[queue.tiers]]
name = "top-scorecards"
paths = ["/score/ripgrep", "/score/jq", "/score/gh"]

[[queue.tiers]]
name = "fix"
paths = ["/fix/*"]
```

A URL's tier is the first tier with a matching pattern; it matches when a positive pattern matches its path and no `!` pattern does (`fnmatch`, where `*` crosses `/`). Unmatched URLs form a final tier, `rest`. Inside a tier the skill's own priority order holds (old-site fault, not indexed, stale copy), then sitemap order. The tiers are applied in `report.py` when it writes the queue (K4), not inside coverage, so coverage, the snapshot, and the existing G7 and G10 rows are unchanged for every site. The three scorecards are the ones Brett named (A4); listing more is a config edit.

### KTD9: The request log is a TSV that the skill writes through two verbs

A2 asks for a status after the request, which only a later inspection can supply, so something other than Brett must write it. The skill's rule "the skill reads it and never writes it" (`references/request-indexing.md`) becomes:

- `request_log.py add` appends one row per URL Brett has just requested, taking `status_before` from the coverage cache.
- `request_log.py update` fills `status_after` and `after_crawl` once Google's record comes from a crawl at or after the request, using the existing `recrawled()` test in `_coverage.py`.

Neither verb rewrites or removes any other cell. The whitespace `<date> <url> [<account>]` format still parses. No account column: one Google account owns the property and requests from it.

### KTD10: IndexNow through OpenSEO records each host's answer in the existing ledger

When the config says `[indexnow] via = "openseo"`, `submit.py --apply` sends the IndexNow channel's due URLs with `submit_indexnow_urls`, at most 10,000 per call (the tool's schema limit). Each host result with status `submitted` counts as accepted for that host's URLs; `failed` and `skipped` URLs are recorded as refused and stay due. Every record carries `via: "openseo"`. The tool returns the IndexNow key in both `key` and the text; the client drops `key` and replaces the key string with `<key>` everywhere before anything is printed or stored, following the redaction rule in `docs/solutions/` `change-driven-search-submission-keys-on-a-content-fingerprint-and-a-cdn-indexnow-follows-its-cache.md`. OpenSEO checks the host's key file before each POST (`IndexNowService.findKeyFileProblem`), so N1 reads `info`, verified by OpenSEO at send time, and `INDEXNOW_KEY` is not needed. The anc.dev project's key already matches the site's key file: OpenSEO's settings for the project report the key file found at `anc.dev/<key>.txt`, and openseo-exploration's 19-URL send through `submit_indexnow_urls` was accepted, which `submitHost` allows only after it fetches `https://<host>/<projectKey>.txt`. OpenSEO tries Bing, then Yandex, then Yep, moving on after a rate limit or a server error. IndexNow engines share submissions, so this is the protocol working, not a Yandex index measure (B1 excludes Yandex from monitoring only).

### KTD11: The post-deploy check of what anc.dev serves crawlers runs in the release unit

Under B6, CI keeps only the PR gate's build-time guards: `tests/search-head-guard.test.ts` asserts titles and descriptions over the built `dist/`. The live check after a deploy is the release run's fleet `audit` step, which runs `audit_indexability.py` against anc.dev within about 30 minutes of the deployment's success status. A new `warn` or `fail` row, or a row whose status rises, alerts through § Worse. Nothing is added to `deploy.yml`, and the repository gains no secret.

### KTD12: The dotfiles units follow the `stow/local` pattern

User units live in `stow/local/dot-config/systemd/user/` with `ConditionHost=` set to the Linux server's hostname, and `scripts/host-jobs-enable.sh` enables them through its `TIMERS` array (`github-stars`, `brew-upgrade` and others follow this pattern). The wrapper reads `OP_SERVICE_ACCOUNT_TOKEN` from `~/.secrets` by key and never sources the file, as `os_env_get` in `scripts/openseo/lib/env.sh` does, because the user manager's environment does not carry the token (`systemctl --user show-environment` has no `OP_SERVICE_ACCOUNT_TOKEN`). It then reads each key with the 1password skill's `read_field.sh`, never raw `op`, naming each item by id with its title in a comment, as `host-jobs-enable.sh` names its token item.

### KTD13: The Brave log keeps the prime's existing format

`brave-submissions.tsv` has columns `url`, `date`, `result` (`submitted`, `challenge` or `error`) and `note`, as openseo-exploration set it for the prime. The plan keeps that format. No file exists yet: the first Brave session creates it with the header `url date result note`, and D1 counts 0 submitted while it is absent.

### KTD14: Brave coverage is the inventory at ten queries

The Brave lane's domain inventory (E10) sends `site:anc.dev` searches at 20 results each and counts the sitemap URLs returned. Brave holds 1 of 174 today (`findings.md`). At `inventory.queries = 10` it can count up to 200 URLs for 10 free calls a week. Offset paging, which lifts a query to 200 results, waits until the count nears that ceiling (§ Deferred).

### Decided from evidence

- **Bing pace 8 s.** On 2026-11-14 a 5 s pace was throttled after 19 lookups, and an 8 s pace finished 174 unthrottled (`findings.md`). K5 changes the default rather than adding a fleet flag.
- **Coverage `--max 300` in the wrapper.** The sitemap grows to 243 URLs once the `/fix/` pages ship (174 now, plus 69). Fleet's default of 100 would take three runs to cover it.
- **G8 (impressions) under OpenSEO reads `n/a`.** A5 asks for index state. Search Analytics through OpenSEO's `get_search_console_performance` would widen the allowlist, so it is deferred.
- **Weekly at Monday 09:30 UTC.** That is after Google's quota day turns at 08:00 UTC and Bing's at 00:00 UTC (`SKILL.md` § 4).
- **No auto-baseline.** A release run never chooses `--first-run` on its own (the skill's explicit-choice rule). O1 records the baseline once.
- **Rescore changes wait for a release.** Web scorecards change between releases when the weekly rescore runs. A weekly run only dry-runs `submit.py`, so those URLs go to IndexNow with the next release run (B8 names releases).
- **A release whose IndexNow step failed is still marked seen.** Retrying every 30 minutes would rerun the fleet each time, spending about 0.09 USD of Anthropic budget and a batch of inspections per tick. The ledger records nothing for an unsent URL, so the next release run's fingerprint diff still finds it and sends it.
- **A release run's failure stays visible until acknowledged.** The devex review asked whether a release run that fails, or that the IndexNow first-run gate refuses, should alert. It does, through `alert.md`: the failed-unit pattern relies on a failure staying visible, a failed release unit would clear at the next 30-minute tick, and retrying the release on each tick is ruled out above on cost. B7 leaves what counts as worse to this plan, and a release whose IndexNow never went out, or whose run never finished, is worse for B8 and B4.
- **No manual IndexNow key check before O1.** The eng review asked for one. KTD10's evidence already shows the OpenSEO project's key and the site's key file match, and a later mismatch shows as N2 `fail`, which alerts.
- **Weekly coverage at `--max-age 6`.** A weekly run starts within minutes of the last one, and the Bing pass takes about 33 minutes, so at the 7-day default the URLs read late in last week's pass are not yet due and would wait 14 days (`_coverage.py` `due`, `MAX_AGE_DAYS = 7`). Release runs keep the default.
- **Brave and Common Crawl drops are debounced.** Both are sampled measures (Brave holds 1 of 174; Common Crawl went from 0 to 141 between two crawls), and each alert costs a manual acknowledgement. Brave waits for a drop to hold over two weekly runs. Common Crawl alerts only below half the previous crawl, because waiting for a second crawl would put the alert a month later. The Anthropic rules wait for two observations for the same reason.
- **SURT keys from a stdlib function.** The Internet Archive's `surt` package depends on `six` and `tldextract`, and `tldextract` brings `requests`, `requests-file`, `filelock` and `idna` (`uv pip compile`, 2026-12-08), while the skill's scripts are stdlib-only or depend on `brotli` alone. A default `surt()` call makes no network request (`tldextract` fetches the Public Suffix List only under `public_suffix=True`), so the reason is the dependency footprint. The function reproduces the package's default canonicalizer for one known host, and K3's test pairs pin it to keys the package itself produces for synthetic `example.com` URLs.
- **Worse reads every kept snapshot.** The doc review asked whether worse should compare only against snapshots the monitor wrote. KTD3 shares one state directory on purpose, and a monitor-only view needs a new D1 state file and a new `report.py worse` argument, which the smallest-change rule rules out. § Worse states the effect.
- **`--requested` only when the log exists.** `coverage.py` stops with `invalid-input` when the `--requested` file is missing (`read_requested`), and the log does not exist until Brett's first `request_log.py add`. D1 passes `--requested`, and runs `request_log.py update`, only when `requests.tsv` exists. Writing the header itself would put the log's format in two repositories.

---

## What runs where

| Where                     | When                                     | What                                                                                                                        | Credentials                                           |
| ------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| GitHub Actions, PR gate   | Each PR (existing, unchanged)            | `tests/search-head-guard.test.ts` over the built `dist/`                                                                    | None                                                  |
| The Linux server, release unit | Every 30 min; acts on a new deployment   | IndexNow through OpenSEO, then a fleet run at release depth (its `audit` step is the post-deploy check, KTD11), the queue, the request-log update, the report, worse detection | 1Password through `read_field.sh` (D1)                |
| The Linux server, weekly unit | Monday 09:30 UTC                         | A fleet run at full depth (no sends), the queue, the request-log update, the report, worse detection                        | Same                                                  |
| Brett, by hand            | Whenever the queue has rows              | Request indexing in Search Console, then `request_log.py add`                                                               | His Google account                                    |
| The prime, interactive    | From the next production release, over days | Brave submit-url form, logged to `brave-submissions.tsv`                                                                | None                                                  |

### The release run, in order

1. Take the monitor lock (`flock -n` on `$XDG_RUNTIME_DIR/search-presence-monitor.lock`, D1 first exporting `XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/run/user/$UID}` as dotfiles' `failed-user-units.sh` does, because a Claude session has no `XDG_RUNTIME_DIR`). If it is busy, exit 75, or 1 while `alert.md` exists so the unit stays failed, and let the next tick retry; with `--json` the summary carries `"skipped": "monitor-lock"`.
2. Read the newest production deployment and its newest status (KTD4). No new id, or a status that is not `success`: exit 0, or exit 1 while `alert.md` exists. With no `state/last-release.json` (O1 writes it, so this case is a lost file), record the current deployment as seen and exit 0, so a tick never acts on an old release.
3. Load the keys (KTD12). An unreadable item ends the run with `item-unreadable` before any step. D1 creates `reports/`, `submit/`, `state/` and `logs/` under `.context/search-presence/` when they are absent.
4. `submit.py --config <site>/search-presence.toml --channel indexnow --crawler-hints <on|off> [--hints-overlap send] --apply --json > submit/<stem>.json`. Exit 1 is a complete JSON report holding at least one `fail` row, such as N2 when a host refuses or OpenSEO creates a new key: the step reads `ran`, and the refusal alerts through § Worse's IndexNow rule. A busy submission lock (exit 2 with `unsafe-change`) leaves the release unseen and exits 75, or 1 while `alert.md` exists (`"skipped": "submission-lock"`). The first-run gate's refusal (`usage-error` with `value` `first-run`, K2) sends nothing, appends `- indexnow-first-run: Q2 holds every URL; record the baseline with O1` to `alert.md`, and the run goes on. Any other failure is recorded in the report as "IndexNow not sent: <reason>", appended to `alert.md` as `- step-failed: submit: <reason>`, and the run goes on (§ Decided from evidence).
5. `fleet.py run --config ... --deployed-at <status created_at> [--submit-report submit/<stem>.json] --answers presence [--requested requests.tsv] --max 300 --queue-max 300 --json`. `--submit-report` is passed only when `submit.py` exited 0 or 1, the two codes that print a report (the redirect creates the file either way), and `--requested` only when `requests.tsv` exists. `--queue-max 300` lifts the fleet's G10 cap of 200 (`fleet.py` `QUEUE_MAX`) above the 243-URL sitemap.
6. `request_log.py update --config ... --log requests.tsv`, skipped when `requests.tsv` does not exist. When it refuses because Brett's `add` holds the log's lock (`unsafe-change`), the step reads `skipped`, with no alert; the next run fills the cells.
7. `report.py queue <snapshot> --config ...` into `queue.tsv` (temp file, then rename).
8. `report.py worse <snapshot> --json > reports/<stem>.worse.json`, then `reports/<stem>.md`: D1's header lines (§ Files), the worse section, and the output of `report.py render <snapshot> --config ...`.
9. Record the deployment in `state/last-release.json`, even when step 4 failed or step 5 left some steps `unknown`: those gaps are in the report, and the release is not processed twice. When step 5, 6, 7 or 8 fails outright (exit 2, or no snapshot or report to read), D1 still records the deployment, appends `- step-failed: <step>: <reason>` to `alert.md`, and exits 2 with `step-failed`.
10. On worse, append to `alert.md`. Exit 1 when worse was found or `alert.md` exists, else 0.

### The weekly run

Steps 1, 3, 5 to 8 and 10 of the release run, except that step 5 runs `fleet.py run --config ... --answers [--requested requests.tsv] --max 300 --max-age 6 --json`, with no `--deployed-at` and no `--submit-report`. Fleet's own submit step dry-runs, so nothing is sent. The lock waits up to 2 hours (`flock -w 7200`) instead of exiting 75; a wait that times out is `step-failed` with `value` `monitor-lock`, exit 2. When step 5, 6, 7 or 8 fails outright, the run exits 2 with `step-failed`. It records no deployment and writes no `step-failed` line to `alert.md`, because a weekly run's failure leaves its unit failed until the next weekly run. Worse lines it found before the failure still go to `alert.md`, because the next run compares against the newer snapshot and would not report them again. The stem is `<YYYY-MM-DD>-weekly`. The queue file is rebuilt each week, which is A3's weekly batch while a backlog remains; an empty backlog leaves only the header, and the report says so.

In both runs, each child's stdout and stderr go to `logs/<stem>.log`. Only D1's own error and alert lines reach stderr, and so the journal.

---

## Files

### Under `~/dev/agentnative-site/.context/search-presence/` (A2)

| Path                                         | Written by                                    | Format                                                                                                                                         |
| -------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `queue.tsv`                                  | D1 (from `report.py queue`), each run         | TSV, header row, rebuilt whole each run                                                                                                        |
| `requests.tsv`                               | `request_log.py add` (Brett), `update` (D1)   | TSV, header row, append-only except blank `status_after` and `after_crawl` cells. Created by the first `add`                                   |
| `brave-submissions.tsv`                      | The prime, interactively                      | TSV `url`, `date`, `result`, `note` (KTD13)                                                                                                    |
| `reports/<YYYY-MM-DD>-weekly.md`             | D1                                            | Markdown, below. A second run on the same UTC date adds `-2`                                                                                   |
| `reports/<YYYY-MM-DD>-release-<sha7>.md`     | D1                                            | Same                                                                                                                                           |
| `reports/<stem>.worse.json`                  | D1 (from `report.py worse --json`)            | `search-presence-worse` v1 (K6)                                                                                                                |
| `submit/<stem>.json`                         | D1 (from `submit.py --json`), release runs    | `submit.py`'s JSON report, the key already redacted by K2                                                                                      |
| `alert.md`                                   | D1, on worse or a release-run failure         | One section per run: date, trigger, the lines, the report path, and KTD5's acknowledge command as its header. Present only while unacknowledged |
| `logs/<stem>.log`                            | D1, each run that acts                        | Every child's stdout and stderr, in order. The report and a `step-failed` envelope name it                                                     |
| `state/last-release.json`                    | D1                                            | `{"deployment_id": <int>, "sha": "<40 hex>", "deployed_at": "<ISO>", "seen_at": "<ISO>"}`                                                      |

**`queue.tsv` columns:** `rank`, `tier`, `priority`, `url`, `state`, `coverage`, `last_crawl`, `source`, `inspection_link`, `why`.

- `rank`: 1 to n.
- `tier`: the KTD8 tier name, or `rest`.
- `priority`: the skill's `p1` (old-site fault), `p2` (not indexed), `p3` (stale copy).
- `state` and `coverage`: the skill's state and Google's coverage text (`Discovered - currently not indexed`).
- `last_crawl`: ISO date or empty.
- `source`: `deploy` (G10, this release's changed pages) or `backlog` (G7). A URL in both is `deploy`.
- `inspection_link`: the Search Console link from the API, which carries an opaque id and is never built by hand.
- `why`: the skill's reason text.

Tabs and newlines inside a value become spaces. Fix-first URLs and URLs awaiting recrawl are not rows: the report lists them.

**`requests.tsv` columns:** `requested_at`, `url`, `status_before`, `status_after`, `after_crawl`.

- `requested_at`: ISO 8601 UTC, written by `add`.
- `status_before`: Google's coverage text from the cache when `add` ran, or `not-inspected`.
- `status_after` and `after_crawl`: blank until `update` finds a record from a crawl at or after `requested_at`, then that record's coverage text and crawl time.
- Every row has five fields. A blank cell is an empty field, so a row `add` writes ends in two tabs. The example row is one `update` has filled.

```text
requested_at	url	status_before	status_after	after_crawl
2026-12-15T15:04:11Z	https://anc.dev/score/ripgrep	Discovered - currently not indexed	Submitted and indexed	2026-12-17T03:12:40Z
```

The first `request_log.py add` creates the file with its header (A1). No row from any earlier tracker is imported.

**A report:**

```markdown
# anc.dev search presence: release 1a2b3c4, 2026-12-10

- Trigger: release 1a2b3c4, deployed 2026-12-10T18:02:11Z
- Snapshot: ~/.local/state/search-presence/fleet/anc.dev/20261210T183015Z/snapshot.json
- IndexNow through OpenSEO: 212 sent, 0 refused, 31 unchanged (submit/2026-12-10-release-1a2b3c4.json)
- Brave: found 3 of 243 sitemap URLs (E10, last weekly run, 2026-12-07); 140 submitted through the form (brave-submissions.tsv)
- Request indexing: 37 in queue.tsv, 6 requested and awaiting recrawl, 0 fix first
- Log requests (one command takes a whole session's URLs): uv run --script ~/.claude/skills/search-presence/scripts/request_log.py add --config ~/dev/agentnative-site/search-presence.toml --log ~/dev/agentnative-site/.context/search-presence/requests.tsv <url>...
- Log: logs/2026-12-10-release-1a2b3c4.log

## Worse since the last observation

Nothing got worse.

<report.py render output: findings by severity, the Request indexing queue, changed since the last run, coverage by index, evidence>
```

The Brave count of submitted URLs is the number of distinct `url` values with `result` `submitted` in `brave-submissions.tsv`, which D1 counts.

### Outside `.context`

| Path                                                  | Holds                                                                                          |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `~/.local/state/search-presence/submissions.json`     | The fingerprint ledger (KTD3)                                                                  |
| `~/.local/state/search-presence/quota.json`           | The quota ledger and the `answer-engines` monthly budget meter                                 |
| `~/.local/state/search-presence/coverage/sc-domain_anc.dev/inspections.json` | The inspection cache (Google from OpenSEO, Bing)                        |
| `~/.local/state/search-presence/fleet/anc.dev/<run>/` | Snapshots, the newest 10 kept                                                                  |
| `~/.local/state/search-presence/commoncrawl/anc.dev/<crawl>.json` | One crawl's captured SURTs (K3), kept indefinitely                                 |
| `~/dev/agentnative-site/search-presence.toml`         | The site config, committed (S1). The monitor reads the prime's working-tree copy               |

---

## Worse, and the alert

`report.py worse <snapshot>` (K6) compares each measure with its most recent earlier observation among the kept snapshots: the newest earlier snapshot holding the same row id and subject with a status other than `unknown`. A release run that skips the weekly-only checks therefore neither resolves nor re-adds them. Exit 0 means nothing got worse, 1 means at least one measure did, and 2 is a tool or input error. A row is new only when the newest earlier snapshot in which its step ran reported no row with that id and subject; with no such snapshot the row is a baseline, so the first run never alerts. A row id that no rule below names is never worse. The fleet keeps 10 snapshots across every kind of run (`fleet.py` `KEEP`), so a week with many release and interactive runs can drop the last weekly snapshot, and the weekly-only rules (E3, E10, J1) then read as a baseline that week. At 5 to 8 releases a month, three weekly snapshots and the release snapshots between them come to about 7, inside the 10 kept, so `KEEP` stays as it is for every site the skill serves. Every kept snapshot counts as an observation, the snapshots of interactive and verification fleet runs included (KTD3's one state directory), so a worsening that an interactive run's report showed first does not alert again.

| Measure                         | Read from                                               | Worse when                                                                                                                              | Never worse                                                                                       |
| ------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Google index, per URL           | snapshot `states.google` (K6)                           | A URL indexed at its last observation is not indexed now, or a URL enters fix first (noindex, robots block, failed fetch, redirect, another canonical) | A URL never inspected; an inspection error or a quota stop                                       |
| Google, this release's pages    | G10                                                     | G10 fails: a fault recorded after the deploy                                                                                            | G10 `unknown` (the first-run gate), which counts under "not measured"                            |
| Bing, per URL                   | snapshot `states.bing`                                  | A URL Bing knew at its last observation now answers definitively unknown                                                                | A throttle, or `ErrorCode 2`, which Bing returns for known URLs after a submission                |
| Brave                           | E10, brave lane                                         | The found count on each of the two newest complete weekly runs is below the last complete weekly run before them; a complete run answered every inventory query               | A run whose queries did not all answer (a cap, a refusal)                                         |
| Common Crawl                    | J1 (K3)                                                 | A newly published crawl captured under half the previous crawl's count, or 0 after more than 0                                         | No new crawl since the last run                                                                   |
| Anthropic, key pages            | E2, anthropic lane, per page                            | `pass` to `warn` on two consecutive observations                                                                                        | A single flip; model answers vary                                                                 |
| Anthropic, brand questions      | E3, per question                                        | `pass` to `warn` on two consecutive observations                                                                                        | A single flip                                                                                     |
| Anthropic, core questions       | E4                                                      | Never alerts: E4 is `info` when not every run cites, by design                                                                          |                                                                                                   |
| What anc.dev serves crawlers    | Rows whose `step` is `audit`                            | A row's status rises (`pass`, `info` or `n/a`, then `warn`, then `fail`), or a new `warn` or `fail` row appears                         |                                                                                                   |
| IndexNow                        | N2                                                      | A send refused (N2 `fail`), for example a key file that no longer verifies                                                              | URLs held by Q2 or N3, which count under "not measured"                                           |
| IndexNow, first-run gate        | The release run's submit step                           | `submit.py` refused for Q2: no baseline is recorded, so nothing is sent                                                                 | A weekly run, which only dry-runs                                                                 |
| A release run                   | D1                                                      | The IndexNow send failed (§ The release run, step 4), or a step failed outright (step 9)                                                                                      | A busy lock (exit 75)                                                                             |
| Not measured                    | Any step (F1), lane (E1) or row                         | A measure observed before reads `unknown` in this run and in the newest earlier snapshot where its step ran                                                                       | One `unknown` run                                                                                 |

The alert channel is in KTD5. D1 writes each worsening into `alert.md` as `- <rule>: <id> <subject>: <before> → <after> (since <date of the earlier observation>)`. To acknowledge, run KTD5's command, which trashes the file and runs `reset-failed` on both units. The runbook (D2) says so, and the session banner shows the unit's status text, which names `alert.md` and that command.

---

## Brave submissions (B9)

The prime runs these from an interactive session with a browser, starting after the next production release, when the 69 `/fix/` pages are in the sitemap. This plan defines the log, the pacing, the stop rule and how the monitor reads coverage. It builds no unattended runner.

- **Order:** the KTD8 tiers (core, top scorecards, `/fix/`, the rest), each in sitemap order. Skip a URL that already has a `submitted` row, and skip a URL the last weekly E10 found in Brave's index.
- **Pacing:** one URL at a time, at least 30 seconds between submissions, at most 30 URLs per day. About 243 URLs take nine days. Waiting through the form's automatic proof-of-work is normal operation.
- **Stop rule:** at the first visible CAPTCHA, failed challenge or error page, log the row (`challenge` or `error`, with what the page showed in `note`), stop the session, and report to Brett through openseo-exploration. Resume only on his go. Never solve, bypass or retry a challenge.
- **Log:** one row per attempt in `brave-submissions.tsv`: `url`, `date` (`YYYY-MM-DD`, the session's local date), `result` (`submitted`, `challenge`, `error`), `note` (free text, no tabs). The first session creates the file with its header (KTD13).
- **Coverage:** the weekly run's Brave inventory (E10) gives "found N of M", and the report sets it beside the count of distinct submitted URLs. `answer_engines.py trend` gives the monthly share (E5). E10 lists at most the first 20 found and missing URLs, so a per-URL join of the log against Brave's index is not part of this plan.

---

## Budgets

| Resource                              | Limit                                                                                                       | The monitor's use                                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Search Console URL Inspection         | 2,000 a day and 600 a minute per property, shared by every client (OpenSEO, `gog`, sessions' `inspect_urls`); the day turns at 08:00 UTC | Weekly: only URLs due at the 6-day cache age (`--max-age 6`), at most 243. Release: G10's changed pages, at most 243, plus any due. Worst day under 500. Charged to the ledger per URL (K1) |
| Request indexing                      | A small daily allowance per Google account, unpublished                                                    | Worked by hand down `queue.tsv`. When Search Console reports the quota spent, stop for the day (`references/request-indexing.md`)                                   |
| Bing `GetUrlInfo`                     | Throttles bursts: 5 s throttled and 8 s clean on 2026-11-14                                                 | 8 s pace (K5). A full pass of 243 URLs takes about 33 minutes, weekly. A throttle stops the pass and leaves the rest due                                            |
| Brave Search API, free key            | 1 request a second, 2,000 a month (`X-RateLimit-Limit: 1, 2000`, 2026-10-07); shared with an MCP web search tool | About 25 calls a weekly run (5 presence, 10 questions, 10 inventory) and 5 a release run: about 150 a month, 7.5% of the cap. Paced 1.1 s                         |
| Answer-engine budget                  | 10 USD a UTC month across the API lanes. November spent 0.763 USD (meter 763,093 µUSD); December starts at 0 | Anthropic: 35 calls ≈ 0.66 USD weekly, 5 calls ≈ 0.094 USD per release. Brave is free, but the skill books it at 0.005 USD a call. Month at 8 releases: 4.35 × (0.66 + 0.125) + 8 × (0.094 + 0.025) ≈ **4.37 USD**, 3.62 of it real spend |
| IndexNow                              | No published rate; resubmitting unchanged URLs is a listed mistake and a cause of 422                       | One send per release, added and changed URLs only, at most 10,000 per call. The first-run baseline is explicit (O1). The key is never printed                         |
| Common Crawl                          | Public; the CDX server is overloaded (KTD6)                                                                 | Weekly: 1 GET of `collinfo.json`. Per new crawl (about monthly): about 16 ranged GETs, 1 a second, 3 retries with backoff. The User-Agent names the tool and its repository, never a person |
| OpenSEO                               | Self-hosted, no credits; the API key is rate-limited (429 with `Retry-After`)                               | Weekly: 1 `list_projects` and up to 25 `inspect_urls` calls of 10. Release: the same for G10, plus 1 `submit_indexnow_urls`                                         |
| GitHub API                            | 5,000 an hour on the `gh` login                                                                             | 2 calls every 30 minutes                                                                                                                                           |

---

## Failure modes and the error contract

Every new script output follows the global error contract. The skill's scripts use their existing envelope, `{"error": {"reason", "exit_code", "message", "value"?, "next_step": {"action", "command", "docs"}}}`, with reasons from the closed set in `_common.py` (`usage-error`, `invalid-input`, `invalid-config`, `fetch-failed`, `dependency-failed`, `api-error`, `unsafe-change`) and actions from its closed set (`rerun`, `fix-input`, `check-network`, `set-credential`, `edit-site`, `webmaster-console`, `wait`, `review`, `install`, `none`). No unit adds a reason or an action. A per-URL or per-step failure inside a run becomes an `unknown` row, never an error exit (`fleet.py` F1).

| Failure                                             | Where           | Behavior                                                                                                                                                       |
| --------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENSEO_URL` or `OPENSEO_API_KEY` unset            | K1, K2          | `invalid-config`, exit 2, `value` the variable name, `next_step` `set-credential` naming the 1Password item                                                   |
| OpenSEO unreachable or times out                    | K1, K2          | `fetch-failed`, `check-network`. In a fleet run, coverage reads F1 `unknown`. The host appears as `<openseo>`, never the real name                            |
| OpenSEO 401 or 403                                  | K1, K2          | `api-error`, `value` `invalid_api_key` or `account_access_revoked`, `set-credential`                                                                          |
| OpenSEO 429                                         | K1, K2          | One retry after `Retry-After` when it is 30 s or less; otherwise the rest of the batch reads `NotChecked`, `wait`                                              |
| A tool name outside the allowlist                   | K1              | `usage-error` raised before any request; a programming error, covered by a guard test                                                                         |
| No project, or several, with the origin's domain    | K1              | `invalid-config`, `value` the host and the matching project names (never ids), `fix-input`                                                                    |
| The project reads another property                  | K1              | `invalid-config`: `inspect_urls`'s `siteUrl` differs from `google.property`                                                                                   |
| Search Console disconnected in OpenSEO              | K1              | The tool's `ok: false` with `reason`: `api-error`, `webmaster-console`, docs the runbook's reconnect step                                                      |
| Google refuses for quota ("Search Console rate limit reached") | K1   | The ledger marks the property's day spent, and the rest read `NotChecked`, as the `gog` path does: the provider's refusal is believed                           |
| OpenSEO created a new IndexNow key (`keyCreated`)   | K2              | N2 `fail`: the site's key file must match the project's key before sends count; nothing recorded as accepted                                                  |
| A host result `failed` or a URL `skipped`           | K2              | Recorded as refused, stays due, N2 `fail` with OpenSEO's message, the key redacted                                                                            |
| `collinfo.json` or a range GET answers 5xx or 429   | K3              | 3 retries at 2, 4 and 8 s, then J1 `unknown` with `rerun`                                                                                                      |
| A CDX block decompresses past 64 MiB                | K3              | `invalid-input`, nothing kept from that block, J1 `unknown`                                                                                                   |
| A malformed `requests.tsv` line                     | K4, K5          | `invalid-input`, `value` the line number, `fix-input`. In a fleet run the coverage step reads F1 `unknown`                                                    |
| Two `request_log.py` runs at once                   | K4              | The second refuses: `unsafe-change`, `wait`                                                                                                                   |
| A snapshot that cannot be read                      | K6              | `invalid-input`, exit 2                                                                                                                                       |
| The fingerprint ledger lost                         | K2, D1          | Q2 holds every URL and nothing is sent. The next release run's submit step refuses at the first-run gate and appends `- indexnow-first-run` to `alert.md`. Recovery is O1's baseline command                          |
| The answer budget spent                             | K5              | The lane stops with E1 `unknown`; it alerts only on a second consecutive run                                                                                  |

**D1's envelope.** D1 is self-contained and does not source dotfiles' `scripts/openseo/lib/errors.sh`, whose `os_fail` exits 1 (D1's "worse" code) and whose actions differ. It keeps that file's flat shape: with `--json`, stdout carries `{"reason", "exit_code", "message", "value", "next_step": {"action", "command", "docs"}, "cause"?}`; without it, stderr carries `ERROR: <reason>: <message>` and then `fix: <command>`. Every error exits 2.

| Reason                 | `next_step.action`                | `next_step.command`                                                                                                     | `value`                                                                 |
| ---------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `usage`                | `fix-input`                       | `search-presence-monitor --help`                                                                                        | The bad argument                                                        |
| `item-unreadable`      | `set-credential`                  | null                                                                                                                    | The 1Password item title                                                |
| `config-missing`       | `fix-input`                       | `uv run --script ~/.claude/skills/search-presence/scripts/fleet.py validate --config <site-repo>/search-presence.toml` | The config path                                                         |
| `release-check-failed` | `rerun`                           | `gh api 'repos/<repo>/deployments?environment=production&per_page=1'` for a GitHub read failure; null for a failed write of `state/last-release.json`, which a `gh api` read cannot fix | The repository for a GitHub read failure; the path of `state/last-release.json` for a failed write |
| `step-failed`          | The child's action, else `rerun`  | The child's `next_step.command`, else the unit's `systemctl --user start --no-block` command; on a release run, `systemctl --user start --no-block search-presence-weekly.service`, because the failed run already recorded the deployment | The step: `submit`, `fleet`, `request_log`, `queue`, `worse`, `render`, `monitor-lock` |

- `docs` is `https://github.com/brettdavies/dotfiles/blob/dev/docs/runbooks/search-presence-monitor.md#<reason>`, as `errors.sh` builds its links.
- `step-failed` carries the child's `{reason, message, next_step}` under `cause`; the child's full output is in `logs/<stem>.log`.
- `value` never holds a value read from 1Password or the OpenSEO host.
- D1's own actions are `rerun`, `set-credential` and `fix-input`; under `step-failed` the action is the child's, from the skill's closed set.
- Exit codes: 0 ran with nothing worse and no pending alert; 1 worse found, or `alert.md` present; 2 could not run (any reason above); 75 the monitor lock was busy or the submission lock refused while no `alert.md` exists (release mode only; the unit sets `SuccessExitStatus=75`; with `alert.md` present these exit 1, so the unit stays failed), and with `--json` the summary carries `"skipped": "monitor-lock"` or `"submission-lock"`.

D1's success summary with `--json`:

```json
{"trigger": "release", "release": {"sha": "<40 hex>", "deployed_at": "<ISO>"}, "report": "<path>", "queue": "<path>", "worse": 0, "alert": null, "steps": {"submit": "ran", "fleet": "ran", "request_log": "ran"}}
```

A step's value is `ran`, `failed`, or `skipped`; the weekly trigger has no `release` key and its `submit` is `skipped`.

---

## Implementation Units

### Unit Index

| Unit | Repo, base              | Title                                                     | Depends on            | Reviews                                         |
| ---- | ----------------------- | --------------------------------------------------------- | --------------------- | ----------------------------------------------- |
| K1   | agent-skills, `main`    | The OpenSEO client and Google index state through it      | none                  | ce-code-review, /devex-review, /cso             |
| K2   | agent-skills, `main`    | IndexNow through OpenSEO                                  | K1                    | ce-code-review, /devex-review, /cso             |
| K4   | agent-skills, `main`    | Business-order queue, the queue file, the request log     | K2 (stack order only) | ce-code-review, /devex-review                   |
| K3   | agent-skills, `main`    | The Common Crawl capture check                            | K4 (stack order only) | ce-code-review, /devex-review, /cso             |
| K5   | agent-skills, `main`    | The fleet carries the monitor's settings                  | K3, K4                | ce-code-review, /devex-review                   |
| K6   | agent-skills, `main`    | Worse detection and the coverage section                  | K5                    | ce-code-review, /devex-review                   |
| S1   | agentnative-site, `dev` | The committed site config                                 | K1, K2, K4, K5 on agent-skills `main` | ce-code-review                  |
| D1   | dotfiles, `dev`         | `search-presence-monitor`                                 | none to build; K1 to K6 and S1 for the live run | ce-code-review, /devex-review, /cso |
| D2   | dotfiles, `dev`         | The systemd units, enabling them, the runbook             | D1                    | ce-code-review, /devex-review                   |

Each review runs one round on Opus in its own process from a clone of the pushed head, with its verdict in a PR comment and its start and end in this plan's Review log (agent-slot `references/slot-rules.md` § Reviews). Every code-touching brief carries "never `any`"; for the Python and bash units it reads as "no untyped catch-alls".

### PR sequence

1. **The agent-skills stack, K1, K2, K4, K3, K5, K6**, one `gh stack` on `main`. The units share `scripts/_config.py`, `scripts/_fleet_plan.py`, `scripts/report.py` and `references/monitoring.md`, so parallel branches would conflict on each. K4 goes before K3 because K5 needs both, and K4 changes the config schema S1 depends on.
2. **S1** once K1, K2, K4 and K5 are on agent-skills `main` and in its prime checkout. `_config.py` refuses unknown keys (`invalid-config`), and every interactive and timer run validates the config with the skill tree on `main`, so a key committed before the skill knows it breaks both.
3. **D1 and D2** can be built at any time against the interfaces this plan fixes, since bats stubs every skill script. D1's live verification waits for K6 and S1.
4. **§ Operator steps** O1 to O5.

---

### S1: The committed site config

#### U-S1. `search-presence.toml`

- **Goal:** the site config lives in the repo, carrying what the monitor needs: the pages and questions, OpenSEO for Google and for IndexNow, the business-order tiers, the answer lanes, and the Brave inventory depth (A4, A5, B2, B8, KTD8, KTD14).
- **Requirements:** A4, A5, B2, B3, B5, B8, B9.
- **Files:** `search-presence.toml` (new, repo root):
  - The validated draft's keys: `version`, `origin`, `sitemaps`, `since = 2026-04-30`, `fail_on`, `pages` (the five key pages), `[questions] brand` and `core`, `[inventory] seeds`, `[google] property`, `[bing] site`.
  - The monitor's keys: `[google] via = "openseo"`, `[indexnow] via = "openseo"`, the three `[[queue.tiers]]` from KTD8, `[answers] lanes = ["anthropic", "brave"]`, and `[inventory] queries = 10`.
  - A header comment naming the schema's home (`references/monitoring.md` § The site config, in the search-presence skill) and the monitor's runbook (`https://github.com/brettdavies/dotfiles/blob/dev/docs/runbooks/search-presence-monitor.md`). No local path: the code-comment rule bans `.context/` paths in committed comments.
- **Approach:** config only. Nothing private goes in: OpenSEO's host and project are resolved at run time (KTD1).
- **Test scenarios:** none beyond validation; the skill's tests own the keys. No repo test or lint reads a root `.toml` (the builder confirms with `rg -n 'search-presence' tests scripts`).
- **Verification:**
  - `uv run --script ~/.claude/skills/search-presence/scripts/fleet.py validate --config search-presence.toml` prints the normalized config (quoted).
  - `submit.py --config search-presence.toml --channel indexnow --crawler-hints <on|off> --json` with the OpenSEO variables loaded (§ Operator steps, Loading the OpenSEO variables), a dry run that sends nothing, shows the IndexNow plan with `via: openseo` (summary quoted).
- **Reviews:** ce-code-review.

---

### K1: The OpenSEO client and Google index state through it

#### U-K1. `_openseo.py` and `google.via = "openseo"`

- **Goal:** coverage and the deploy queue read Google index state through OpenSEO's `inspect_urls` when the config says so, charged to the same quota ledger and cache as the `gog` path (A5, KTD1, KTD2).
- **Requirements:** A1, A5, B1, B3.
- **Files (in `search-presence/`):**
  - `scripts/_openseo.py` (new): the client.
    - `from_env()` reads `OPENSEO_URL` and `OPENSEO_API_KEY` and fails fast when either is unset.
    - `call(tool, arguments)` sends one JSON-RPC `tools/call` POST with `Authorization: Bearer`, `Content-Type: application/json`, `Accept: application/json, text/event-stream` and the skill's User-Agent, and parses a JSON body or a single SSE `data:` event. The `ALLOWED` set from KTD2 is checked before any socket opens.
    - `project_for(host)` returns the one project whose `domain` equals the host.
    - `inspect(site, urls, ledger)` yields `(url, outcome)` exactly as `search_console.inspect` does: batches of 10; the ledger charged per URL before each batch; `result` wrapped as `{"inspectionResult": result}`; a per-URL `error` that begins "Search Console rate limit reached" marks the day spent and turns the rest into `NotChecked`; any other per-URL error becomes `{"error": message}`.
    - It reads only `structuredContent` fields (`ok`, `reason`, `siteUrl`, `results`; from `list_projects` each project's `id`, `name` and `domain`; for K2 `keyCreated`, `hosts`, `skipped`), never `text`, `meta`, `connectUrl` or a project's `url` (a dashboard link), which carry the host and the project id. Every transport exception (refused, DNS, TLS, timeout) becomes `fetch-failed` naming `<openseo>`. The key, the host and the project id never reach any output.
  - `scripts/_config.py`: `[google] via` (`"gog"` default, or `"openseo"`). `account` is already optional in `TABLES`; under OpenSEO it is not read.
  - `scripts/_inspections.py`: `inspect_due` and `verified` dispatch on the source. Under OpenSEO, verification is the first batch's `siteUrl` matching the property.
  - `scripts/coverage.py`, `scripts/deploy_queue.py`: `--google-via {gog,openseo}` (default `gog`, the config's value winning when the flag is absent). Under OpenSEO, G8 reads `n/a`: "Search Analytics is not read through OpenSEO".
  - `scripts/_fleet_plan.py`: `google_flags` treats `via = "openseo"` as a Google identity and passes `--google-via openseo` with no `--account`, to the coverage and queue steps only. Under OpenSEO the submit step gets `--config <source>` and no Google flags, because `submit.py` takes no `--google-via`. The gog path is unchanged.
  - `SKILL.md` (§ Ask for what the scripts cannot know: where the OpenSEO URL and key are stored), `references/google-search-console.md` (§ Reading index state through OpenSEO: the allowlist, the batch size, the shared quota, the 429 mapping, the reconnect step), `references/monitoring.md` (the config table row), `references/checklist-catalog.md` (G7 and G8 under OpenSEO).
  - `fixtures/openseo/`: answers built by hand from OpenSEO v0.1.34's output schemas, never recorded from the live instance, with `example.com` projects, a `<project-id>` placeholder and the stub host, as agent-skills' `AGENTS.md` requires synthetic fixtures: `list_projects`; an `inspect_urls` batch of 10 holding one per-URL error and one rate-limit error; `ok: false` "not connected", whose `text` and `connectUrl` carry a stub host and project id; a success answer with `meta`; a 401 body; an SSE-framed answer.
  - `tests/test_openseo.py`, plus cases in `tests/test_coverage.py` and `tests/test_deploy_queue.py`. The tests serve the fixtures from a loopback HTTP stub, since `tests/conftest.py` lets a socket reach only loopback.
- **Test scenarios:**
  - A tool outside the allowlist raises before the stub receives a request. Observed failing with the check removed.
  - 23 URLs make three calls of 10, 10 and 3, and the ledger rises by 23. With 15 left in the ledger, 15 are sent and 8 read `NotChecked`.
  - The rate-limit error marks the day spent, and every later URL reads `NotChecked`.
  - The cache keeps `inspectionResultLink` and the reduced `indexStatusResult`.
  - Project resolution: one match passes; none, and two, refuse with `invalid-config` naming the host and project names.
  - A `siteUrl` other than the property refuses with `invalid-config`.
  - 401 gives `api-error` and `set-credential`. Across stdout, stderr, the JSON report, the cache and the snapshot, neither the test key nor the stub's host string appears. The same holds, for the stub project id too, with a successful 10-URL inspect run, the not-connected fixture, the success fixture's `meta`, and refused, DNS and TLS failures.
  - An SSE-framed answer parses.
  - `coverage.py --google-via openseo` builds G7 over the stub end to end.
  - `fleet.py run` with `[google] via = "openseo"` and no account runs the coverage and queue steps (no skip), and its submit step reads `ran`. A release-mode run without `--submit-report` builds the queue step.
- **Verification:** from a clone, with `OPENSEO_URL` and `OPENSEO_API_KEY` loaded from the 1Password item (§ Operator steps, Loading the OpenSEO variables):
  - `coverage.py --site sc-domain:anc.dev --google-via openseo --origin https://anc.dev --engine google --max 10 --json` inspects 10 URLs (G7 counts quoted), and `quota.py` shows `google-url-inspection` for `sc-domain:anc.dev` up by 10 (before and after quoted).
  - One of those URLs, inspected once more through the MCP `inspect_urls` tool, gives the same `verdict` and `coverageState`.
  - The key and the host, held in shell variables, go to `rg` as a pattern file from the shell's `printf` builtin, never argv: `rg -F -l -f <(printf '%s\n' "$OPENSEO_API_KEY" "$host")` over the run's outputs and the state directory lists no file. `-l` prints only file names, so a hit never prints a value (the command quoted).
- **Reviews:** ce-code-review; /devex-review (a new config key, a flag, environment variables); /cso (an API key, egress to a tailnet service).

### K2: IndexNow through OpenSEO

#### U-K2. `[indexnow] via = "openseo"`

- **Goal:** `submit.py --apply` sends the IndexNow channel's added and changed URLs through `submit_indexnow_urls` and records each host's answer in the submission ledger (B8, KTD10).
- **Requirements:** B8.
- **Files:**
  - `scripts/submit.py`: `--indexnow-via {direct,openseo}` (default `direct`, the config's value winning when the flag is absent). Under OpenSEO, `INDEXNOW_KEY` is not read. The first-run refusal (`usage-error`, Q2) gains `value: "first-run"`, so a caller can tell it from other usage errors without matching the message (D1).
  - `scripts/_openseo.py`: `submit_indexnow(project, urls)`, at most 10,000 URLs per call. It drops `key` from the answer and replaces the key string with `<key>` in every message.
  - `scripts/_submit.py`: N1 under OpenSEO reads `info`, "OpenSEO checks the key file when it sends". N2 rows come from host results.
  - `scripts/_submissions.py`: records carry `via: "openseo"`. Accepted means host status `submitted`; `failed` and `skipped` are refused.
  - `scripts/_config.py`: `[indexnow] via`.
  - `references/submissions.md` (§ Sending through OpenSEO), `references/monitoring.md`.
  - `fixtures/submit/openseo-*.json`: `submitted`, a `failed` host with a key-file message, `skipped` URLs, `keyCreated: true`, each with a placeholder key.
  - `tests/test_submit.py`.
- **Test scenarios:**
  - An unchanged URL is never sent under OpenSEO.
  - A first-run site holds everything (Q2), and `--apply` refuses until `--first-run` is chosen, with `value` `first-run` in the envelope.
  - With `--crawler-hints on`, the plan holds until `--hints-overlap` is chosen (N3).
  - A `failed` host's URLs stay due on the next plan.
  - `skipped` URLs are recorded as refused.
  - `keyCreated: true` gives N2 `fail` and records nothing as accepted.
  - The placeholder key appears nowhere in stdout, stderr, the JSON report or the ledger.
  - A dry run sends no `tools/call` for `submit_indexnow_urls` (the stub counts zero).
  - `--apply` holds the ledger's lock, and a second `--apply` refuses.
- **Verification:**
  - A dry run against production, `submit.py --origin https://anc.dev --sitemap https://anc.dev/sitemap.xml --channel indexnow --indexnow-via openseo --crawler-hints <on|off> --json` (the builder uses the input flags `submit.py --help` lists), shows Q2 holding every sitemap URL on the empty ledger, with `via: openseo` in the plan (summary quoted).
  - The first live send is the first release run after O1 (§ Operator steps). The session that reads that release's report quotes its `submit/<stem>.json` summary in this plan's Review log, because every live send must be a real change.
- **Reviews:** ce-code-review; /devex-review; /cso (key handling, an outward send).

### K4: Business-order queue, the queue file, and the request log

#### U-K4. Tiers, `report.py queue`, `request_log.py`

- **Goal:** the Request-indexing queue comes out in Brett's business order as a TSV, and requests are logged with their status before and after (A2, A3, A4, KTD8, KTD9).
- **Requirements:** A1, A2, A3, A4.
- **Files:**
  - `scripts/_config.py`: `[[queue.tiers]]` with `name` (unique, kebab-case) and `paths`, a list of `fnmatch` path patterns where a leading `!` excludes. `rest` is reserved.
  - `scripts/_queue.py` (new): `tier_of(path, tiers)` and `ordered(entries, tiers)`, sorting by tier, then the skill's priority, then sitemap order. It merges the deploy and backlog lists, keeping `deploy` for a URL in both.
  - `scripts/report.py`: a `queue <snapshot> --config <file>` verb printing the TSV of § Files, with the tiers from the config. `render`'s Request-indexing section uses the same order when given `--config`.
  - `scripts/request_log.py` (new):
    - `add --config <file> --log <file> <url>...` appends rows, creating the file with its header when absent. `requested_at` is now in UTC; `status_before` is the cached coverage text, or `not-inspected`.
    - `update --config <file> --log <file>` fills blank `status_after` and `after_crawl` cells where `recrawled()` holds.
    - Both take a non-blocking lock on `<log>.lock` and rewrite atomically (temp file, then rename). `--json` reports `{log, added: [...]}` or `{log, updated: [...]}`.
  - `scripts/_coverage.py`: `parse_requested` also reads the TSV, recognized by its header row. Rows give `{at: requested_at, account: None}`.
  - `references/request-indexing.md`: the log as a TSV the skill writes through these two verbs; § Each day uses `add`; the tiers. `references/monitoring.md`: the config row and the `queue` verb. `templates/search-presence.toml`: an example tier list.
  - `fixtures/queue/`, `fixtures/request-log/`. Tests in `tests/test_queue.py` and `tests/test_request_log.py`.
- **Test scenarios:**
  - With KTD8's tiers, `/` and `/install` are `core`; `/score/jq` is `top-scorecards`; `/score/stripe.com` is `rest`; `/fix/openapi` is `fix`. Order is core, top-scorecards, fix, rest.
  - Within a tier, `p1` comes before `p2` before `p3`.
  - A URL in both lists appears once, with `source` `deploy`.
  - A tab inside a coverage text becomes a space.
  - `add` on a cached URL writes its coverage text; on an uncached one, `not-inspected`.
  - `update` fills a row only when the cached crawl is at or after `requested_at` and leaves a row whose crawl is earlier blank. Every other line is byte-identical after `update`.
  - A logged URL leaves the queue and is counted as awaiting recrawl.
  - The whitespace log format still parses.
  - A TSV row with four fields refuses with `invalid-input` naming its line.
  - A second concurrent `add` refuses with `unsafe-change`.
  - `add` with a URL whose origin differs from the config's (a pasted Search Console link) refuses with `invalid-input`, `value` the URL.
  - A config with a duplicate tier name, or a tier named `rest`, refuses with `invalid-config`.
- **Verification:** once K1 has run coverage on production:
  - `report.py queue <that snapshot> --config <a scratch copy of the anc.dev config with KTD8's tiers>` prints the first 15 rows (quoted), showing the tier order.
  - On a scratch copy of a log, `request_log.py add` for one queued URL and then `update` produce the rows shown (quoted).
  - Nothing is written to the real `requests.tsv` during the build.
- **Reviews:** ce-code-review; /devex-review (two new verbs, a config table, a file format).

### K3: The Common Crawl capture check

#### U-K3. `common_crawl.py`

- **Goal:** one row reports how many sitemap URLs the newest Common Crawl crawl captured, read from the ZipNum index (B1, KTD6).
- **Requirements:** B1, B3.
- **Files:**
  - `scripts/common_crawl.py` (new CLI): `--config <file>` or `--origin` with `--sitemap`; `--json`, `--snapshot F`, `--classify F` as every gathering script has.
  - `scripts/_commoncrawl.py` (new):
    - The newest two crawls from `collinfo.json`.
    - `cluster.idx` length by HEAD, then a binary search with 8 KiB `Range` requests comparing each first full line's SURT key with the prefix, then a 64 KiB window.
    - Block selection: the last block whose key sorts before the prefix, plus every block whose key starts with it.
    - Each block's byte range fetched from its `cdx-NNNNN.gz` and decompressed with a 64 MiB bound; lines starting with the prefix kept.
    - Sitemap URLs matched by a SURT key that a small stdlib function builds for the one configured host, as the `surt` package's default canonicalizer does: drop the scheme and the fragment, lowercase the host, strip a leading `www` plus any digits and its dot, reverse the labels joined by commas, add `)`, then the lowercased path without a trailing `/` (unless it is `/`), then the lowercased query with its parameters sorted. No third-party package (§ Decided from evidence).
    - Pacing of 1 request a second, with 3 retries at 2, 4 and 8 s on a 5xx or 429.
    - Each crawl's result cached in `<state>/commoncrawl/<host>/<crawl>.json`.
  - `scripts/fleet.py`, `scripts/_fleet.py`, `scripts/_fleet_plan.py`: a `commoncrawl` step, which always runs and needs no credential.
  - `references/common-crawl.md` (new: the method, why not the CDX server, sources, limits), `references/checklist-catalog.md` (row J1; the catalog uses the letters A B C E F G H L M N P Q R S U V X on 2026-12-08), `SKILL.md` (a short § Common Crawl), `references/monitoring.md` (the step table).
  - `fixtures/commoncrawl/`: a synthetic `cluster.idx` window for `example.com` whose captures span a block boundary; two gzip blocks; `collinfo.json`; a 504 page; a block that inflates past the bound.
  - `tests/test_commoncrawl.py`.
- **Row J1, "Captured by Common Crawl":** `info` with "CC-MAIN-2026-47 captured 141 of 174 sitemap URLs (CC-MAIN-2026-43: 0)" and the first 20 missing URLs. `unknown` when the newest crawl could not be read, `next_step` `rerun`. Only K6 judges a drop.
- **Test scenarios:**
  - The binary search finds captures that span two blocks.
  - An absent prefix gives 0 captured.
  - A 504 on `collinfo.json` gives `unknown` after three retries (the stub counts four requests).
  - The oversized block refuses.
  - Ten SURT pairs over synthetic `example.com` URLs, covering the host's case, `www` and `www2`, a trailing slash, an uppercase path, a query in two orders and a fragment, with expected keys produced once, while the test is written, by the `surt` package's default `surt()`, its version noted in the fixture.
  - A cached crawl is never refetched (zero requests to the stub for it).
  - `--classify` replays a snapshot with no network.
- **Verification:**
  - `common_crawl.py --origin https://anc.dev --sitemap https://anc.dev/sitemap.xml --json` against the live index prints J1 (quoted). Expect CC-MAIN-2026-47 at 141 captured while the sitemap holds 174 URLs (more listed URLs once the `/fix/` pages ship), and at most 20 requests per crawl, counted through the debug log.
  - A second run makes exactly 1 request.
- **Reviews:** ce-code-review; /devex-review (a new script and row); /cso (egress, and gzip parsed from the network).

### K5: The fleet carries the monitor's settings

#### U-K5. Lanes, depth, the request log, Bing pace

- **Goal:** a fleet run asks only the lanes the config names, at release or weekly depth, passes the request log to the Google steps, and paces Bing at 8 s (B2, B3, B5, KTD7).
- **Requirements:** B2, B3, B5, A2.
- **Files:**
  - `scripts/_config.py`: `[answers] lanes`, a list of lane names validated against `_lanes`. Absent means every lane with a key, as today.
  - `scripts/answer_engines.py`: `run` takes its lanes from the config when no `--lane` is given.
  - `scripts/fleet.py`, `scripts/_fleet_plan.py`: `--answers` takes an optional value, `all` (bare) or `presence`, which becomes `--check presence`. `--requested <file>` is passed to the `queue` and `coverage` steps, and `--max-age <days>` to the coverage step.
  - `scripts/coverage.py`: the `--bing-pace` default becomes 8.0 s.
  - `references/monitoring.md`, `references/answer-engines.md` (§ What a run measures: lanes from the config), `references/bing-webmaster.md` (the pace, with the 2026-11-14 evidence).
  - Tests in `tests/test_fleet.py`, `tests/test_answers.py`, `tests/test_coverage.py`.
- **Test scenarios:**
  - `lanes = ["anthropic", "brave"]` with every key set runs those two only; the Cursor lane does not run.
  - `--lane exa` overrides the config.
  - An unknown lane name refuses with `invalid-config`.
  - `--answers presence` puts `--check presence` in the step's argv; bare `--answers` adds no `--check`.
  - `--requested` reaches both steps' argv, and `--max-age 6` the coverage step's.
  - The default Bing pace is 8.0.
- **Verification:** with a scratch copy of the anc.dev config holding `[answers] lanes`, `BRAVE_SEARCH_API_KEY` exported (the free key) and `ANTHROPIC_API_KEY` unset (so nothing is spent), `fleet.py run --config <copy> --answers presence --requested <scratch log> --max 0 --json`:
  - The snapshot's answers evidence shows the brave lane's five E2 rows and the anthropic lane's E1 "key not set". No other lane appears.
  - The coverage step's argv in the run directory carries `--requested`.
  - Both are quoted.
- **Reviews:** ce-code-review; /devex-review (a config table, a flag value).

### K6: Worse detection and the coverage section

#### U-K6. `report.py worse`, snapshot states, coverage by index

- **Goal:** one command says whether anything got worse since its last observation, by the rules in § Worse, and the rendered report opens its evidence with a per-index coverage table (B7).
- **Requirements:** B7, B1.
- **Files:**
  - `scripts/_fleet.py`: the snapshot gains `states`: `{google: {url: {state, coverage, last_crawl}}, bing: {url: "known" | "unknown" | "error"}}`, built from coverage's `--json` table, or `null` when the step produced none. It is an additive field under schema version 1; `_snapshot.check` validates required fields only, so it passes through.
  - `scripts/_worse.py` (new): the rules, one function per measure, over the current snapshot and up to the 9 earlier kept snapshots.
  - `scripts/report.py`: a `worse <snapshot> [--json]` verb, exit 0, 1 or 2. Text output: one line per worsening, in `alert.md`'s form. JSON: `{schema: "search-presence-worse", version: 1, snapshot, worse: [{rule, id, subject, before: {status | value, at, snapshot}, after: {status | value, at}}], not_measured: [...], counts: {google: {indexed, total}, bing: {known, total}, brave: {found, total}, commoncrawl: {crawl, captured, total}}}`. `render` gains § Coverage by index from the same counts.
  - `references/monitoring.md` (§ Worse: the rules table, the exit codes, the schema).
  - `fixtures/worse/`: a series of snapshots per rule, positive and negative. `tests/test_worse.py`, `tests/test_report.py`.
- **Test scenarios:**
  - One positive and one negative case per row of § Worse's table, including:
    - A URL indexed, then `Crawled - currently not indexed`, is worse.
    - A URL never inspected is not.
    - Bing `ErrorCode 2` is not.
    - A Brave run with a refused query is not compared.
    - The same Common Crawl crawl twice is not compared.
    - One E3 flip is not worse; two in a row are.
    - E4 never is.
    - An audit row going `pass` to `warn` is worse.
    - A step `unknown` once is not; twice is.
  - A release snapshot without E3 rows between two weekly snapshots neither resolves nor re-adds them.
  - The first snapshot exits 0, and a row from a step absent in every earlier snapshot is a baseline.
  - A Brave drop that recovers the next week is not worse; a drop that holds for two weekly runs is, including one step down then a flat count (40, 3, 3). A crawl at 60% of the previous one is not worse; at 40%, or at 0 after 141, it is.
  - An earlier snapshot without `states` (written before K6) is skipped for the per-URL Google and Bing rules: never an error, never a mass worse.
  - Exit 2 on an unreadable snapshot.
  - `render`'s coverage table reads its counts from the same evidence as `worse`.
- **Verification:**
  - `report.py worse` over the two newest real snapshots from the K-unit runs (text and JSON quoted).
  - A copy of the newest snapshot with one indexed Google URL set to not indexed exits 1 and names that URL (quoted).
- **Reviews:** ce-code-review; /devex-review (a new verb and output contract).

---

### D1: `search-presence-monitor`

#### U-D1. The wrapper

- **Goal:** one command per trigger runs the monitor end to end with keys from 1Password, writes the files of § Files, and turns "worse" into an exit code (B4, B6, B7, B8, KTD4, KTD5, KTD12).
- **Requirements:** A2, A3, B4, B6, B7, B8.
- **Files (dotfiles):** `stow/local/dot-local/bin/search-presence-monitor` (bash), `tests/search-presence-monitor.bats`. The wrapper will pass 200 lines, so it is split by responsibility (key loading, release detection, the envelope and alert, the run steps) into files it sources from `stow/local/dot-local/lib/search-presence-monitor/`, the way `scripts/openseo/lib/` splits its shared parts.
- **Interface:**

  ```text
  search-presence-monitor weekly  --site-repo <path> [--json]
  search-presence-monitor release --site-repo <path> --repo <owner/name> --crawler-hints <on|off> [--json]
  search-presence-monitor [<mode>] --help
  ```

  `--help` prints the synopsis, the modes, the exit codes, the files written and the runbook URL.

  `--site-repo` holds `search-presence.toml`, and the outputs go to `<site-repo>/.context/search-presence/`. With `--crawler-hints on`, the release run passes `--hints-overlap send`: the site's changes and Cloudflare's cache-miss notices cover different pages, per the solutions note on change-driven submission.
- **Approach:**
  - § The release run and § The weekly run, in that order, with exit codes and envelope from § Failure modes.
  - `OP_SERVICE_ACCOUNT_TOKEN` is read from `~/.secrets` by key, stripping `export` and quotes. The file is never sourced.
  - Keys come through `~/.claude/skills/1password/scripts/read_field.sh <item> <field>`, each item named by id with its title in a comment (KTD12):
    - "OpenSEO API Key - Claude Code (openseo)": `credential` as `OPENSEO_API_KEY`; `hostname` as `OPENSEO_URL=https://<hostname>/mcp`.
    - "Bing Webmaster API Key - Personal Account": `credential` as `BING_WEBMASTER_API_KEY`.
    - "Brave Search API Key (Free)": `credential` as `BRAVE_SEARCH_API_KEY`.
    - "Anthropic API Key - Streams": `credential` as `ANTHROPIC_API_KEY`; `workspace_id` as `ANTHROPIC_WORKSPACE_ID`.
  - Keys reach a child only through its environment (`VAR=... uv run ...`), never argv. The child environment is built from an explicit list, so the other lanes' variables (`PERPLEXITY_API_KEY`, `EXA_API_KEY`, `XAI_API_KEY`, `OPENAI_API_KEY`) never reach it even when set in the caller. The list: `PATH`, `HOME`, `LANG`, `XDG_RUNTIME_DIR`, `XDG_STATE_HOME`, `XDG_CACHE_HOME`, `SEARCH_PRESENCE_STATE_DIR` and `SEARCH_PRESENCE_CACHE_DIR` (each when set), and the keys above.
  - The skill path is `~/.claude/skills/search-presence`, run with `uv run --script`.
  - Release detection through `gh api` (KTD4).
  - Output directories and `--requested` as § The release run steps 3 and 5 set out.
  - Each child's stdout and stderr go to `logs/<stem>.log`. A failing child's `--json` envelope is read from that output and carried under `cause`.
  - On exit 1 or 2, `systemd-notify --status=...` as KTD5 sets out.
- **Test scenarios** (stubs for `read_field.sh`, `gh`, `uv`, the skill scripts and `flock`, each logging its argv and environment to files):
  - An unreadable item gives `item-unreadable`, exit 2, and no skill stub runs.
  - No stub's argv holds any stub key value, and neither does stdout, stderr or any output file.
  - `PERPLEXITY_API_KEY` set in the caller's environment never reaches a skill stub.
  - `OP_SERVICE_ACCOUNT_TOKEN` reaches the `read_field.sh` stub and no other stub (`uv`, `gh`, the skill scripts, `flock`, `systemd-notify`).
  - Release: no new deployment exits 0 with no steps. A new `success` deployment runs submit (`--apply`, `--channel indexnow`), then fleet with `--deployed-at` equal to the status's `created_at`, and records the deployment. `in_progress` exits 0 and records nothing. With no state file, it records and runs nothing. A busy lock exits 75, and 1 when `alert.md` exists. The submission lock refused exits 75 and leaves the deployment unrecorded. With `XDG_RUNTIME_DIR` unset, the `flock` stub receives `/run/user/<uid>/search-presence-monitor.lock`. Submit failing with `fetch-failed` still runs fleet (without `--submit-report`), records the deployment, names the failure in the report, appends `- step-failed: submit: fetch-failed` to `alert.md`, and exits 1.
  - Weekly: fleet gets bare `--answers` and no `--deployed-at`, and submit is never called.
  - `worse` exit 1 writes `alert.md` and exits 1. The next clean run with `alert.md` present exits 1; with `alert.md` removed, it exits 0.
  - Fleet exit 2 with no snapshot gives `step-failed`, exit 2, with the child's envelope under `cause`. On a release run it also records the deployment and appends `- step-failed: fleet: <reason>` to `alert.md`.
  - Submit exiting 2 with `usage-error` and `value` `first-run` appends the `indexnow-first-run` line to `alert.md`, still runs fleet, and exits 1.
  - No `requests.tsv`: fleet's argv has no `--requested`, and `request_log.py update` is not called.
  - `request_log.py update` exiting 2 with `unsafe-change` reads `skipped`, with no alert.
  - Release fleet argv carries `--queue-max 300`; weekly carries `--max-age 6`.
  - Submit exiting 2 for another reason: fleet runs without `--submit-report`.
  - Submit exiting 1 with an N2 `fail` row: fleet's argv carries `--submit-report`, the submit step reads `ran`, and no `step-failed: submit` line is written.
  - A `SEARCH_PRESENCE_STATE_DIR` set in the caller reaches the skill stubs unchanged.
  - No `brave-submissions.tsv`: the report reads 0 submitted.
  - A weekly lock wait that times out gives `step-failed`, `value` `monitor-lock`, exit 2. Exit 75 with `--json` prints the summary with `skipped`.
  - A child's stdout lands in `logs/<stem>.log`, not in D1's stdout or stderr.
  - The `systemd-notify` stub receives a status naming `alert.md` on exit 1 and the reason on exit 2.
  - A stub OpenSEO host string never appears in stdout, stderr or any output file.
  - `--help` and `release --help` exit 0 and name the exit codes.
  - `queue.tsv` is replaced atomically (a reader stub never sees a partial file).
  - Report names follow § Files, including the `-2` suffix.
  - The JSON summary has the documented keys.
  - A `brave-submissions.tsv` with two `submitted` rows for one URL counts 1.
- **Verification:**
  - `bats tests/search-presence-monitor.bats` (quoted).
  - Live, once K1 to K6 are on agent-skills `main` and S1 is merged, run in the background (`run_in_background`, under `timeout 7200`), never in an agent's foreground, because the Bing pass alone takes about 33 minutes: `search-presence-monitor weekly --site-repo <scratch dir holding a copy of S1's search-presence.toml> --json` writes the report and `queue.tsv` under the scratch dir's `.context/search-presence/` (the JSON summary and the report's first 20 lines quoted). It spends about 0.66 USD of the month's budget, which § Budgets includes.
  - `search-presence-monitor release ... --json` with no new deployment exits 0 (quoted).
  - Each key value and the OpenSEO host name, read into shell variables at test time and never printed, go to `rg` as a pattern file from the shell's `printf` builtin: `rg -F -l -f <(printf '%s\n' ...)` over the scratch outputs and `logs/` lists no file, and `journalctl --user --since <run start> | rg -F -c -f <(printf '%s\n' ...)` finds no match. Only file names and counts print, so a hit never shows a value.
- **Reviews:** ce-code-review; /devex-review (a new command); /cso (1Password reads, the service-account token).

### D2: The systemd units, enabling them, the runbook

#### U-D2. Units and runbook

- **Goal:** the wrapper runs weekly and on each release with no session open, its failures surface at session start, and the operator has one runbook (B4, B6, B7, KTD5, KTD12).
- **Requirements:** B4, B6, B7.
- **Files (dotfiles):**
  - `stow/local/dot-config/systemd/user/search-presence-weekly.service`: `Type=oneshot`, `ConditionHost=` the Linux server's hostname as the other units set it, `Environment=PATH=` as `github-stars.service` sets it, `ExecStart=%h/.local/bin/search-presence-monitor weekly --site-repo %h/dev/agentnative-site`, `TimeoutStartSec=3h`, `NoNewPrivileges=true`, `StandardOutput=null` (D1's stdout carries only its routine summary, which `SyslogLevel=err` would log as an error), `StandardError=journal`, `SyslogLevel=err` (the failed-unit alert pattern; D1 keeps its children's output out of the journal, and its error and alert lines go to stderr), `NotifyAccess=all` (D1 sets the status text through `systemd-notify`, which is not the main process).
  - `search-presence-weekly.timer`: `OnCalendar=Mon *-*-* 09:30:00 UTC`, `RandomizedDelaySec=600`, `Persistent=true`.
  - `search-presence-release.service`: as the weekly service, with `ExecStart=... release --site-repo %h/dev/agentnative-site --repo brettdavies/agentnative-site --crawler-hints <the zone's state>`, `TimeoutStartSec=2h`, `SuccessExitStatus=75`.
  - `search-presence-release.timer`: `OnCalendar=*:0/30`, `RandomizedDelaySec=120`, `Persistent=true`.
  - `scripts/host-jobs-enable.sh`: both timers join `TIMERS`, and the header comment names them.
  - `tests/host-scheduled-jobs.bats`, `tests/user-unit-sandboxing.bats`: rows for the four units, where those tests enumerate units, and a `NotifyAccess=all` assertion for both services, as `host-scheduled-jobs.bats` holds for `nvidia-gpu-verify`.
  - `docs/runbooks/search-presence-monitor.md`: what runs when; the keys by 1Password item title; the outputs; the alert, and acknowledging it as KTD5 sets out (read both units' state, then the command, with the `XDG_RUNTIME_DIR` fallback from an agent session); every reason in D1's envelope with its fix, each under a heading whose anchor is the reason; loading the OpenSEO variables (the block in § Operator steps); after toggling the zone's Crawler Hints, editing the release unit's `--crawler-hints` and running `systemctl --user daemon-reload`; the budgets; pausing (`systemctl --user disable --now search-presence-weekly.timer search-presence-release.timer`); reconnecting Search Console in OpenSEO.
- **Approach:** the builder reads the zone's Crawler Hints state once with `crawler_access.py hints --zone anc.dev --token-env <var>`, the variable holding the zone-reading token from the Linux server's Cloudflare Wrangler token item in 1Password (title `CF Token - Wrangler (<server>)`), read through `read_field.sh` (read-only), and writes `on` or `off` into the release unit. The value is quoted in the PR body.
- **Test scenarios:** the dotfiles unit tests' existing assertions (ConditionHost, no namespace settings) cover the new units.
- **Verification:**
  - `systemd-analyze --user verify` on the four units is clean (quoted).
  - `systemd-analyze calendar 'Mon *-*-* 09:30:00 UTC'` and `'*:0/30'` give their next elapse (quoted).
  - `bats tests/host-scheduled-jobs.bats tests/user-unit-sandboxing.bats` (quoted).
  - Enabling stays an operator step (O2).
- **Reviews:** ce-code-review; /devex-review (a setup step).

---

## Operator steps

**Syncing the primes.** The timer runs the skill from `~/dev/agent-skills` and reads the config from `~/dev/agentnative-site`, and neither follows a merge on its own (agent-skills fast-forwards nightly; the site prime does not). Before O1 and O3, and after any later K or S1 merge: fast-forward `~/dev/agent-skills` to `origin/main` and `~/dev/agentnative-site` to `origin/dev`, then `uv run --script ~/.claude/skills/search-presence/scripts/fleet.py validate --config ~/dev/agentnative-site/search-presence.toml` passes (quoted).

**Loading the OpenSEO variables.** O1 and the S1 and K1 verifications run a skill script with the OpenSEO key and URL in its environment only:

```bash
rf=~/.claude/skills/1password/scripts/read_field.sh
item="OpenSEO API Key - Claude Code (openseo)"
OPENSEO_API_KEY=$("$rf" "$item" credential) OPENSEO_URL="https://$("$rf" "$item" hostname)/mcp" \
  uv run --script ~/.claude/skills/search-presence/scripts/<script>.py <arguments>
```

**Recording the current release (O1).** After the baseline, O1 writes `state/last-release.json` for the newest production deployment, so the release unit's first tick acts on any release that lands between O1 and O2. When the newest status is not `success`, it writes nothing; rerun it once the deploy finishes.

```bash
api=repos/brettdavies/agentnative-site/deployments
read -r id sha < <(gh api "$api?environment=production&per_page=1" --jq '.[0] | "\(.id) \(.sha)"')
read -r state at < <(gh api "$api/$id/statuses?per_page=1" --jq '.[0] | "\(.state) \(.created_at)"')
dir=~/dev/agentnative-site/.context/search-presence/state
[ "$state" = success ] && mkdir -p "$dir" && jq -n --argjson id "$id" --arg sha "$sha" --arg at "$at" \
  '{deployment_id: $id, sha: $sha, deployed_at: $at, seen_at: (now | todate)}' > "$dir/last-release.json"
```

**`systemctl --user` from an agent session.** A Claude session has no `XDG_RUNTIME_DIR`, so `systemctl --user` there cannot find the user bus. Every `systemctl --user` command in this plan and the runbook, run from an agent session, starts with `XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/run/user/$UID}`, as `failed-user-units.sh` does.

| #  | Who                                   | When                                                     | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -- | ------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1 | openseo-exploration or the prime      | After K2 and S1 merge and the primes are synced; before the next production release when it can | Record the fingerprint baseline, sending nothing: the block above with `submit.py` and the arguments `--config ~/dev/agentnative-site/search-presence.toml --channel indexnow --crawler-hints <on\|off> --first-run baseline --apply --json`, then the release-recording block above. **Ordering:** when O1 comes before the release, the first release run sends that release's changed and added pages, and no manual IndexNow batch for them goes out. When the release comes first, the planned manual batch covers it, and O1 then baselines the post-release state. Either way, the retired `/web-audit/skill/<id>` URLs are not in the sitemap and stay a one-time manual send |
| O2 | Brett on the Linux server             | After D2 merges                                          | Pull dotfiles, restow `local`, `bash scripts/host-jobs-enable.sh`. `systemctl --user list-timers 'search-presence-*'` shows both                                                                                                                                                                                                                                                                                                                                                                       |
| O3 | The agentnative-site prime            | After O2                                                 | The first run, A1's fresh start, with the `XDG_RUNTIME_DIR` fallback above: `systemctl --user start --no-block search-presence-weekly.service`, then a background wait bounded at 2 hours, `until [ "$(systemctl --user show -p ActiveState --value search-presence-weekly.service)" != activating ]; do sleep 10; done` (`is-active` fails at once on a running oneshot, so the wait reads `ActiveState`), then `systemctl --user show -p Result -p ExecMainStatus search-presence-weekly.service` and the report. URLs that K1's and D1's verification runs inspected in the last 6 days come from the cache; the rest are inspected fresh through OpenSEO. The first report and `queue.tsv` appear; `requests.tsv` appears with O4's first request. The release unit's first tick compares with O1's `state/last-release.json`                                                                                                                                                                                             |
| O4 | Brett                                 | Whenever `queue.tsv` has rows                            | Request indexing by hand, top down, from each row's inspection link; after each accepted request, the `request_log.py add` command the report prints. Stop when Search Console reports the quota spent                                                                                                                                                                                                                                                                                                 |
| O5 | The agentnative-site prime            | From the next production release                         | Brave submissions as § Brave submissions sets out                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Cross-repo grants

Listed for the coordinating session, which requests them. This plan requests none.

| Repo                                        | Prime                     | Units  | Paths                                                                                                                                                                                                                                                    |
| ------------------------------------------- | ------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brettdavies/agent-skills` (base `main`)    | `~/dev/agent-skills`      | K1 to K6 | `search-presence/scripts/**`, `search-presence/references/**`, `search-presence/SKILL.md`, `search-presence/templates/search-presence.toml`, `search-presence/fixtures/**`, `search-presence/tests/**`                                                      |
| `brettdavies/dotfiles` (base `dev`)         | `~/dotfiles`              | D1, D2 | `stow/local/dot-local/bin/search-presence-monitor`, `stow/local/dot-local/lib/search-presence-monitor/**`, `stow/local/dot-config/systemd/user/search-presence-*.{service,timer}`, `scripts/host-jobs-enable.sh`, `tests/search-presence-monitor.bats`, `tests/host-scheduled-jobs.bats`, `tests/user-unit-sandboxing.bats`, `docs/runbooks/search-presence-monitor.md` |
| `brettdavies/agentnative-site` (base `dev`) | `~/dev/agentnative-site`  | S1     | `search-presence.toml`                                                                                                                                                                                                                                   |

---

## Scope boundaries

### Not in scope

- A post-deploy CI gate (B6): no `deploy.yml` job, no `SEARCH_PRESENCE_SKILL_TOKEN`, no call to the org's reusable `search-presence.yml`.
- Yandex as a monitored index (B1); the Perplexity, OpenAI, Exa, xAI and Cursor lanes (B5).
- Any GitHub issue or vault copy (A2), and `report.py issue`.
- Automating Request indexing, or any Search Console UI step (A3, and the skill's red line).
- An unattended Brave browser runner (B9).
- `submit.py`'s Bing URL submission and Google sitemap resubmission channels.
- Core Web Vitals.
- The one-time IndexNow for retired `/web-audit/skill/<id>` redirects (openseo-exploration's planned manual send).
- HSTS and ETag (X5, X7), a `/fix` hub page, and authority work (links, registries, launch posts).

### Deferred to follow-up work

- **Brave inventory offset paging** (Brave's `offset`, up to 200 results a query). Trigger: E10 finds 120 or more URLs, 60% of the 200 that ten queries can return.
- **G8 impressions through OpenSEO** (`get_search_console_performance`, free). It needs the allowlist widened by one tool.
- **A per-URL join of `brave-submissions.tsv` against Brave's index.** It needs E10 to keep its full found list.

---

## Evidence log

Read-only probes run while planning, 2026-12-08 (CST). None sent a submission, ran an answer-engine lane, or called a DataForSEO tool.

- `qmd query` on the solutions collection: search submission and the content fingerprint, IndexNow after deploy, sitemap lastmod and the rescore date, Brave and answer engines, the Request-indexing queue, systemd timers with 1Password, and failed-unit alerts. Notes used: the change-driven submission note, the CI tool state note, the quota ledger note, and the headless-alert note.
- OpenSEO, over plain `curl` with the API key from 1Password, never printed: `initialize`; `tools/call whoami` (keys only); `tools/call list_projects` (two projects; the anc.dev one is "Default", domain `anc.dev`); `tools/list` (84 tools; `inspect_urls` takes `urls` 1 to 10, `submit_indexnow_urls` takes `urls` 1 to 10,000, output keys as KTD10 says). All stateless JSON on protocol `2025-06-18`.
- OpenSEO source at v0.1.34 (`~/github-stars/every-app/open-seo`): `src/server/mcp/api-key-auth.ts`, `src/server/mcp/tools/search-console-tools.ts`, `src/server/mcp/tools/submit-indexnow-urls.ts`, `src/server/features/indexnow/services/IndexNowService.ts`, `src/server/features/gsc/services/GscService.ts` (`INSPECT_CONCURRENCY = 5`), `src/server/lib/gscClient.ts` (the 429 message).
- GitHub: `brettdavies/agent-skills` and `brettdavies/dotfiles` visibility; production deployments and statuses; deployments per month.
- Common Crawl: `collinfo.json` (200); the CDX server (504 after about 10 s, three queries); `cluster.idx` HEAD for CC-MAIN-2026-43; the ranged ZipNum probe for CC-MAIN-2026-47 and CC-MAIN-2026-43 (16 ranged requests each, after the HEAD); anc.dev's public `sitemap.xml` (174 URLs).
- 1Password, through the 1password skill's scripts: item titles and redacted field labels; two `read_field.sh` reads into shell variables for the OpenSEO probes.
- The skill: `~/.claude/skills` resolves to the agent-skills prime (`RELEASES.md` there: consumed live from `main`); `submit.py --crawler-hints` takes `on` or `off`; `crawler_access.py hints --zone`; the lane variables in `_lanes.py`; the state directory's `quota.json` meters and the coverage cache's counts (Google 0, Bing 174).

## Review log

- 2026-12-08: plan written, with Brett's B6 answer (2026-12-08: local timer only, no CI gate) applied.
- 2026-12-08: /plan-devex-review round 1 started on 1caa1b9.
- 2026-12-08: /plan-devex-review round 1 ended on be99ff1: no P0, 5 P1, 6 P2, 7 P3 (Opus, 455 s). All five P1 and six P2 applied, and the P3s, except the `.context/` path in S1's header comment, which the code-comment rule bans in committed comments. Its one owner question (should a release run's failure stay visible) is answered from evidence: yes, through `alert.md` (§ Decided from evidence).
- 2026-12-08: /plan-eng-review round 1 started on f548b24.
- 2026-12-08: /plan-eng-review round 1 ended on f179247: no P0, 2 P1, 7 P2, 9 P3 (Opus, 623 s). P1 1 (the fleet's dry-run submit step got `--google-via`) applied. P1 2 (an unchecked OpenSEO IndexNow key) refuted from evidence and recorded in KTD10; its owner question is moot. All P2 and P3 applied, including the stdlib SURT key after `uv pip compile` confirmed the `surt` package pulls in `tldextract`.
- 2026-12-08: /compound-engineering:ce-doc-review round 1 started on 77f0fd2.
- 2026-12-08: correction from the grounding check on this session's Common Crawl learning: the `surt` package's default call makes no network request, so the stdlib SURT key rests on the dependency footprint; K3's recipe now matches the package's default canonicalizer; the probe count is a HEAD and 16 ranged requests.
- 2026-12-08: /compound-engineering:ce-doc-review round 1 ended on 251c91d: no P0, 1 P1, 7 P2, 10 P3 (Opus, five reviewers, 1,370 s of API time). The P1 (`submit.py` exits 1 with a full report when a send is refused, so the fleet run now gets `--submit-report` and the refusal alerts) and every P2 and P3 applied, its six observations included. Its three owner questions are answered from evidence: worse keeps reading every kept snapshot (§ Decided from evidence), the Brave lane falls under B1 and B9 (KTD7), and `KEEP` stays 10 (§ Worse).
