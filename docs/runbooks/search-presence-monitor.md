# Search-presence monitor runbook

`.github/workflows/search-presence-monitor.yml` measures how search engines and answer engines see anc.dev, sends each
release's new and changed pages to IndexNow, and fails when something got worse. It runs
`scripts/search-presence/monitor.ts`, which drives the `search-presence` skill from `brettdavies/agent-skills` at
`main`.

## What runs when

| Run     | Starts                                                         | Sends to IndexNow                     | Measures                                |
| ------- | -------------------------------------------------------------- | ------------------------------------- | --------------------------------------- |
| release | When a `deploy` run on `main` succeeds and deployed production | Added, changed, tied and removed URLs | Key pages in the answer engines         |
| weekly  | Mondays at 09:37 UTC                                           | Nothing; it previews what would go    | Full depth, rereading old Bing coverage |
| by hand | `gh workflow run`, either mode                                 | Only with `dry_run=false`             | As the mode                             |

The workflow acts from the copy on `main`. One run goes at a time and one waits; a newer waiting run cancels the older
one. A cancelled release run sends nothing and moves no baseline, so the next release picks its pages up. GitHub sends
no notice for a cancellation: each report's `Last accepted send` line shows the gap.

A release run selects URLs by comparing the live sitemap's dates with what the last accepted send recorded
(`scripts/search-presence/select.ts#classify`):

- **added:** in the sitemap, not in the baseline.
- **changed:** its date is later than the baseline's.
- **tied:** its date equals the baseline's and the day of that send, which a day-only date cannot order.
- **removed:** in the baseline, not in the sitemap. It is sent only when it answers 404, 410 or a redirect.

With no baseline (the first run, or after 90 days without one), the selection is every URL dated on or after the
previous production deployment's day.

The baseline moves only when IndexNow accepted the URLs (`scripts/search-presence/indexnow.ts#judgeSend`), so whatever
did not go out is selected again at the next release.

## Dispatch

Inputs: `mode` (`release` or `weekly`, default `weekly`), `sha` (release only: the full 40-hex commit of the
production deployment the run records; empty means the newest) and `dry_run` (release only, default `true`). A weekly
run given a `sha` or `dry_run=false` fails with `usage`.

Run the weekly measurements now:

```bash
gh workflow run search-presence-monitor.yml --repo brettdavies/agentnative-site --ref main -f mode=weekly
```

Preview what the newest release would send:

```bash
gh workflow run search-presence-monitor.yml --repo brettdavies/agentnative-site --ref main -f mode=release
```

Send for the newest release, when its own run never ran or was cancelled:

```bash
gh workflow run search-presence-monitor.yml --repo brettdavies/agentnative-site --ref main -f mode=release -f dry_run=false
```

Send and record the run under an earlier release's commit. A `sha` does not narrow what goes out: every run reads the
live sitemap and sends what changed since the last accepted send.

```bash
gh workflow run search-presence-monitor.yml --repo brettdavies/agentnative-site --ref main -f mode=release -f sha=<40-hex sha> -f dry_run=false
```

## Outputs

- **Job summary:** what got worse, then the report.
- **`search-presence-report` artifact:** `report.md`, `summary.json`, `urls.tsv` (every selected URL and why),
  `submit.json` (what the skill did with each), `worse.json`, and `logs/<step>.log` with each script's full output.
- **`search-presence-state` artifact:** what the next run starts from: the release baseline, the submission ledger, the
  newest snapshots, the Bing coverage cache and the month's spend. A run restores it only from this workflow's own runs
  on `main` (`scripts/search-presence/state.ts#restoreState`).

Both artifacts are kept 90 days. The repository is public, so anyone can read the job summary and any signed-in GitHub
user can download the artifacts. No secret's value is in either: each is uploaded only after the run rewrote every
secret out of it. A run that GitHub cancels, or stops at the step's time limit, uploads neither, and the next run
restores the earlier state.

In `summary.json`, `indexnow` is `sent`, `dry-run`, `nothing-to-send` or `not-sent`. On a dry run, `submitted.sent` and
`removed.sent` count what would go out. `blocking` means the report holds a finding at or above the config's `fail_on`:
a standing condition, which does not fail the run. A step reads `ran`, `failed` or `skipped`.

A run started by a deploy run that made no production deployment exits 0, and its `summary.json` holds only
`{"mode": "release", "skipped": "no-production-deployment"}`.

### Pull the reports

List the runs:

```bash
gh run list --repo brettdavies/agentnative-site --workflow search-presence-monitor.yml --branch main --limit 100 \
  --json databaseId,event,conclusion,createdAt,displayTitle
```

Download every report not yet in `$REPORTS_DIR`, one directory per run:

```bash
: "${REPORTS_DIR:?set it to the folder that keeps the reports}"
gh run list --repo brettdavies/agentnative-site --workflow search-presence-monitor.yml --branch main --limit 100 \
  --json databaseId,event,status,createdAt,displayTitle \
  --jq '.[] | select(.status == "completed" and (.event | IN("workflow_run", "schedule", "workflow_dispatch")))
        | "\(.databaseId) \(.createdAt[0:10]) \(.displayTitle | split(" ")[1])"' |
  while read -r id day mode; do
    [ -n "$(find "$REPORTS_DIR" -maxdepth 1 -name "*-$id")" ] && continue
    gh run download "$id" --repo brettdavies/agentnative-site --name search-presence-report \
      --dir "$REPORTS_DIR/$day-$mode-$id" </dev/null
  done
```

Keep the event filter: a pull request from a fork whose branch is named `main` can run an edited copy of the workflow,
and its report is not this site's. A run the guard skipped has no report, and `gh run download` says so.

## When a run fails

The failed run is the alert: GitHub emails it. Exit 1 means something got worse or URLs did not reach IndexNow; exit 2
means the run could not do its job. Each cause is an annotation on the run page:

```bash
gh run view <run-id> --repo brettdavies/agentnative-site
gh run download <run-id> --repo brettdavies/agentnative-site --name search-presence-report --dir /tmp/search-presence-<run-id>
```

For exit 1, `report.md`'s "Worse since the last observation" section names each thing as
`<rule>: <id> <subject>: <before> → <after> (since <date>)`. Each worsening fails one run; the next run compares with
the newer observation, so nothing needs acknowledging. For `IndexNow not sent`, read `logs/submit.log`, fix the cause,
and rerun the failed run:

```bash
gh run rerun <run-id> --repo brettdavies/agentnative-site --failed
```

For exit 2, the annotation's title is one of the reasons below, and with `--json` the monitor prints
`{reason, exit_code, message, value, next_step: {action, command, docs}}` as its last line.

### usage

An argument or a required variable is wrong; `value` names it. From a dispatch, the usual cause is a `sha` or
`dry_run=false` with `mode=weekly`, or a short sha. `git rev-parse <sha>` gives the full one.
`bun scripts/search-presence/monitor.ts --help` lists the arguments.

### config-missing

`search-presence.toml` is not in the checkout of `main`. Check it with the command in `next_step.command`.

### skill-missing

`SKILL_DIR` does not point at the skill (`value` is what it held). On a runner this means the skill moved inside
`brettdavies/agent-skills`; update `SKILL_DIR` and `sparse-checkout` in the workflow.

### key-file-missing

`public/` must hold exactly one IndexNow key file: `<key>.txt` whose content is `<key>`. `value` is how many it holds.

### release-not-found

No successful production deployment matches. When `next_step.action` is `rerun`, production is live but its deploy run
failed afterwards: see [production live, deploy run red](#production-live-deploy-run-red). Otherwise the sha was never
deployed to production; `next_step.command` lists what was.

### state-restore-failed

The earlier run's state could not be listed, downloaded or read, so the run stopped before measuring and saved nothing.
`value` is the API path that failed, or the run whose saved state could not be used. Rerun.

When the message says that run's `release-baseline.json` is unreadable, a rerun restores the same file. Delete that
run's state artifact, and the next run restores the one before it, or starts cold:

```bash
gh api repos/brettdavies/agentnative-site/actions/runs/<run-id>/artifacts \
  --jq '.artifacts[] | select(.name == "search-presence-state") | .id'
gh api -X DELETE repos/brettdavies/agentnative-site/actions/artifacts/<artifact-id>
```

### github-read-failed

A GitHub API read failed; `value` is the path. Rerun.

### sitemap-unreadable

`https://anc.dev/sitemap.xml` did not answer 200 with a complete list of anc.dev URLs; `value` is the status or what
was wrong with it.
Nothing was sent and the baseline did not move. Check the site, then rerun.

### step-failed

A skill script could not run; `value` is the step (`submit`, `fleet`, `worse` or `render`), `cause` is the script's own
error, and `logs/<step>.log` holds its output. Follow `next_step.command`. The report holds whatever the other steps
produced. A message ending `still running at the time limit` means the run used up its 95 minutes; each later step is
then stopped at once.

### skill-checkout-failed

The workflow could not check out `brettdavies/agent-skills`, most often because `SEARCH_PRESENCE_SKILL_TOKEN` is
empty, expired, or lost its read access; the checkout step's log has the error. For the token, set it again with the
command under [Secrets](#secrets), then rerun.

### production live, deploy run red

`wrangler deploy` put the release live, then a later step of the deploy run failed (its web rescore or its social-card pass).
No monitor run starts. Rerun the deploy run's failed jobs; their success records the deployment and starts the monitor:

```bash
gh run rerun <deploy-run-id> --repo brettdavies/agentnative-site --failed
```

Without a rerun, the next release's selection covers the pages.

## Secrets

All five live in the `search-presence` environment, whose deployment branch policy allows `main` only. Create the
environment with that policy before the workflow first runs: a run that names a missing environment creates it with no
policy, and the policy is what keeps a run of another branch from reading the secrets. Read it back:

```bash
gh api repos/brettdavies/agentnative-site/environments/search-presence --jq .deployment_branch_policy
```

Each secret comes from a 1Password item and is set without the value appearing on a command line:

```bash
~/.claude/skills/1password/scripts/read_field.sh "Bing Webmaster API Key - Personal Account" credential | gh secret set BING_WEBMASTER_API_KEY --env search-presence --repo brettdavies/agentnative-site
~/.claude/skills/1password/scripts/read_field.sh "Brave Search API Key (Free)" credential | gh secret set BRAVE_SEARCH_API_KEY --env search-presence --repo brettdavies/agentnative-site
~/.claude/skills/1password/scripts/read_field.sh "Anthropic API Key - Personal" credential | gh secret set ANTHROPIC_API_KEY --env search-presence --repo brettdavies/agentnative-site
~/.claude/skills/1password/scripts/read_field.sh "Anthropic API Key - Personal" workspace_id | gh secret set ANTHROPIC_WORKSPACE_ID --env search-presence --repo brettdavies/agentnative-site
~/.claude/skills/1password/scripts/read_field.sh "GitHub Token - search-presence skill read (agent-skills)" credential | gh secret set SEARCH_PRESENCE_SKILL_TOKEN --env search-presence --repo brettdavies/agentnative-site
```

The skill token reads the contents of `brettdavies/agent-skills` and nothing else, and expires on 2027-10-06. An empty
lane secret does not fail the run: what it measures reads `unknown`, and the report prints the command that sets it. The
IndexNow key is not a secret; anc.dev serves it, and the run reads it from `public/`.

## Settings

`CRAWLER_HINTS` in the workflow's `Monitor` step says whether Cloudflare's Crawler Hints is on for the zone. It is
`"on"`. Change it in the same week the zone setting changes (Cloudflare dashboard, Caching, Configuration).

`UV_EXCLUDE_NEWER`, in the same step, is the newest date a Python dependency of the skill may have been published. Move
it forward in a pull request when the skill needs a newer one.

## Budgets

| Resource               | Limit                                         | Use                                                               |
| ---------------------- | --------------------------------------------- | ----------------------------------------------------------------- |
| Actions minutes        | Free for a public repository                  | About 10 a release run, 45 a weekly run                           |
| Bing URL info          | Throttles bursts                              | One URL every 8 s; a full weekly pass is about 33 minutes         |
| Brave Search, free key | 1 request a second, 2,000 a month, shared     | About 25 calls a weekly run and 5 a release run                   |
| Answer engines         | 10 USD a calendar month, metered in state     | Anthropic: about 0.66 USD weekly and 0.09 USD per release         |
| Anthropic workspace    | The workspace's spend limit in its console    | The limit that holds if the metered figure is lost with the state |
| GitHub API             | 1,000 requests an hour for the workflow token | About 35 a run                                                    |

## Pause and resume

```bash
gh workflow disable search-presence-monitor.yml --repo brettdavies/agentnative-site
gh workflow enable search-presence-monitor.yml --repo brettdavies/agentnative-site
```

A pause over 90 days lets the state expire; the next run then starts cold.

## Google

Google is not part of this workflow, and the report says so. A session reads Google's index state through OpenSEO after
each production release, and weekly while a backlog remains, keeps the list of pages to request indexing for, and pulls
the reports above. No step here spends OpenSEO credits. Never pass `--answers` to `fleet.py`: the config's lanes include
the paid Anthropic one.

Set these, then run the steps from the root of a checkout of this repository:

```bash
SKILL_DIR=<agent-skills checkout>/search-presence   # brettdavies/agent-skills at main
REPORTS_DIR=<the folder that keeps the reports>
RUN="$REPORTS_DIR/<day>-release-<run id>"           # this release's report
OUT=<an absolute path the coordinating session can read>
```

1. [Pull the reports](#pull-the-reports). A release report holds `summary.json` (when the release was deployed),
   `submit.json` (what went to IndexNow) and `urls.tsv` (every selected URL and its `class`: `added`, `changed`, `tied`
   or `removed`).

2. Copy the config with OpenSEO as its Google reader. The committed config names no reader, and `fleet.py` reads Google
   through OpenSEO only when its config says so:

   ```bash
   awk '{ print } /^\[google\]$/ { print "via = \"openseo\"" }' search-presence.toml > "$OUT/search-presence.toml"
   ```

3. Read Google. The run takes a few minutes: it audits the site, inspects the pages the release changed and every due
   sitemap URL, and writes a snapshot.

   ```bash
   READ=~/.claude/skills/1password/scripts/read_field.sh
   ITEM="OpenSEO API Key - Claude Code (openseo)"
   BING_WEBMASTER_API_KEY='' \
     OPENSEO_URL="https://$("$READ" "$ITEM" hostname)/mcp" OPENSEO_API_KEY="$("$READ" "$ITEM" credential)" \
     uv run --script "$SKILL_DIR/scripts/fleet.py" run --config "$OUT/search-presence.toml" --max 300 --json \
     --deployed-at "$(jq -r .release.deployed_at "$RUN/summary.json")" --submit-report "$RUN/submit.json" \
     > "$OUT/fleet.json"
   jq -r '.sites[0].steps | to_entries[] | "\(.key)\t\(.value.status)"' "$OUT/fleet.json"
   ```

   `coverage` must read `ran`, and after a release so must `queue`. The command exits 0 when they read `failed`, and the
   list in the next step is then empty because Google was not read. For a weekly pass, or when no release report holds a
   `submit.json`, replace `--deployed-at` and `--submit-report` with `--max-age 6`. The empty `BING_WEBMASTER_API_KEY`
   keeps a key your shell exports out of the run, so it spends none of the workflow's Bing quota.

4. Write the list and the findings:

   ```bash
   SNAPSHOT="$(jq -r '.sites[0].snapshot' "$OUT/fleet.json")"
   uv run --script "$SKILL_DIR/scripts/report.py" queue "$SNAPSHOT" --config search-presence.toml > "$OUT/queue.tsv"
   uv run --script "$SKILL_DIR/scripts/report.py" render "$SNAPSHOT" > "$OUT/report.md"
   ```

   `queue.tsv` is in the order of the config's tiers, each row with its Search Console inspection link. `report.md` also
   lists the URLs to fix first. `render` exits 1 when a finding blocks.

5. To read a few pages with no key in the shell, call the OpenSEO MCP tool `inspect_urls`, up to 10 URLs a call. Its
   `projectId` comes from `list_projects` with `domain: "anc.dev"`.

6. Requesting indexing is a person's click in Search Console, never a session's. The operator's indexing-queue page
   keeps the record of the requests made, and `queue.tsv` lists those pages too. Give the coordinating session the path
   of `queue.tsv`; it updates the page. When Google accepts a request while this session is working, log it then:

   ```bash
   uv run --script "$SKILL_DIR/scripts/request_log.py" add --config search-presence.toml --log <request log> <url>
   ```

   `add` records the time it runs, so never use it for a request made earlier. The request log is a TSV kept outside the
   repository. Once it exists, add `--requested <request log>` in step 3 to keep logged pages out of the list, and after
   step 3 run `request_log.py update` with the same `--config` and `--log` to record what Google did with them.

## Brave

Brave takes URLs only through its form at <https://search.brave.com/submit-url>, so a session sends them, after the
Google pass. Brave Search is the index Anthropic names for Claude's web search. Send up to 200 a day, each 25 s or more
after the last; the form takes at least that many at that spacing.

1. Read what Brave lists. This takes 2 or 3 calls on the free key, which the workflow shares:

   ```bash
   KEY="$(~/.claude/skills/1password/scripts/read_field.sh "Brave Search API Key (Free)" credential)"
   declare -A seen=()
   for offset in {0..9}; do
     page="$(printf 'X-Subscription-Token: %s\n' "$KEY" | curl -sS --fail -H @- \
       -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
       "https://api.search.brave.com/res/v1/web/search?q=site%3Aanc.dev&count=20&result_filter=web&offset=$offset")" ||
       { echo "listing stopped at offset $offset" >&2; break; }
     new=0
     while IFS=$'\t' read -r url age; do
       [ -n "${seen[$url]-}" ] && continue
       seen[$url]=1
       new=1
       printf '%s\t%s\n' "$url" "$age"
     done < <(jq -r '.web.results[]? | [.url, .page_age // ""] | @tsv' <<<"$page")
     [ "$new" = 1 ] || break
     [ "$(jq -r .query.more_results_available <<<"$page")" = true ] || break
     sleep 1
   done > "$OUT/brave-listing.tsv"
   ```

   The loop writes each URL once and stops at the first page that adds none: Brave can keep reporting
   `more_results_available` while it returns results it has already sent. The listing is a capped sample: a URL it names
   is held, and one it lacks may be held too. Read index state only this way, never with one search per URL. A
   `page_age` older than the URL's sitemap `<lastmod>` means Brave's copy predates the page's last change. Record any
   listed URL the operator's Brave index record lacks, with the day's date.

2. Write `$OUT/brave-batch.tsv`, one URL per line, then a tab and a note. In order:
   - pages the release added (`class` `added` in `urls.tsv`)
   - core pages whose content the release changed in substance, beyond a new date
   - listed pages whose `page_age` is older than their `<lastmod>`

   A URL the operator's submission log already holds as `submitted` goes in only for one of the last two, and its note
   says which. Get that log's path from the coordinating session, and never start a new one: an empty log hides what has
   been sent. Send HTML page URLs exactly as the sitemap spells them, never a Markdown twin or a JSON document.

3. Check that each page can be indexed: it answers 200, carries no `noindex`, is its own canonical, and robots.txt
   allows it. The last command prints nothing when every page passes; take a failing page out of the batch.

   ```bash
   mapfile -t urls < <(cut -f1 "$OUT/brave-batch.tsv")
   uv run --script "$SKILL_DIR/scripts/audit_indexability.py" --config search-presence.toml --max-urls 1 --json \
     "${urls[@]/#/--url=}" > "$OUT/eligibility.json"
   jq -r '.rows[] | select((.id | test("^U[1-4]$")) and (.subject // "") != "" and .status != "pass")
     | [.subject, .id, .status] | @tsv' "$OUT/eligibility.json"
   ```

4. Submit the batch with the `gstack` headless browser. Save the block below as `$OUT/brave-submit.sh` and start it as
   one background command, `OUT="$OUT" bash "$OUT/brave-submit.sh"`. It runs from a file because a session's sleep guard
   refuses a loop with a 25 s wait typed as a command. Each submission is logged as `url`, UTC date, `submitted` or
   `error`, and the note:

   ```bash
   B="$HOME/.claude/skills/gstack/browse/dist/browse"
   LOG=<the operator's Brave submission log>
   cd "$(mktemp -d)" || exit   # outside any git repository: the browser writes .gstack/ at the cwd's git root
   send() {            # one URL; succeeds only when the page confirms it
     "$B" goto https://search.brave.com/submit-url >/dev/null &&
       "$B" fill '#url' "$1" >/dev/null &&
       [ "$("$B" js "document.getElementById('url').value")" = "$1" ] &&
       [ "$("$B" js "document.querySelector('button[name=captcha-button]').disabled")" = false ] &&
       "$B" click 'button[name=captcha-button]' >/dev/null || return 1
     for _ in {1..30}; do
       "$B" text | grep -q 'Thank you for your submission' && return 0
       sleep 2
     done
     return 1
   }
   while IFS=$'\t' read -r -u 3 url note; do
     if send "$url"; then
       result=submitted
     else
       result=error
       note="$note; page: $("$B" text | grep -v '^--- ' | jq -Rsr 'gsub("\\s+"; " ")[:200]')"
       "$B" screenshot "brave-$(date +%s).png"
     fi
     printf '%s\t%s\t%s\t%s\n' "$url" "$(date -u +%F)" "$result" "$note" >> "$LOG"
     [ "$result" = submitted ] || break
     sleep 25
   done 3< "$OUT/brave-batch.tsv"
   "$B" stop
   ```

   The first `error` ends the batch: report it, and send again only on the operator's go. When the row's note or the
   screenshot shows a challenge, change its `error` to `challenge`. Never solve, bypass or retry a
   challenge, change the browser or user agent, or vary the timing to get past one, and never call the form's
   `api/fetcher` endpoint directly or with an API key.

5. Brave takes about a day or more to show a submitted page, so confirm on a later day. Report the pass to the
   coordinating session: each step's result, what moved in Google and in Brave's listing since the last pass, the URLs
   sent, and anything that failed.

## Run it locally

Without `--apply` nothing is sent. The four empty assignments keep any lane key your shell exports away from the run,
so nothing is spent:

```bash
BING_WEBMASTER_API_KEY= BRAVE_SEARCH_API_KEY= ANTHROPIC_API_KEY= ANTHROPIC_WORKSPACE_ID= \
  SKILL_DIR=<agent-skills checkout>/search-presence SEARCH_PRESENCE_STATE_DIR="$(mktemp -d)" \
  GH_TOKEN="$(gh auth token)" GITHUB_REPOSITORY=brettdavies/agentnative-site \
  bun scripts/search-presence/monitor.ts weekly --out "$(mktemp -d)" --json
```
