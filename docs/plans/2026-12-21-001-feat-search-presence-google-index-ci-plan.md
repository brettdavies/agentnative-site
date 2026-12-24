---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "Google index state read inside the search-presence monitor, with a keyless Google service account - Plan"
type: feat
status: dropped
dropped_reason: "Brett chose the 2026-12-08 monitor plan's machine timer (its C4 and C8) and kept Google index data out of public output (2026-12-22)"
date: 2026-12-21
topic: search-presence-google-index-ci
---

# Google index state read inside the search-presence monitor, with a keyless Google service account - Plan

## Goal Capsule

- **Objective:** every production release and every Monday, `search-presence-monitor` asks Google what it holds of anc.dev, and its report carries the two lists a person acts on: the pages this release changed that Google still holds an old copy of (the deploy queue, finding G10), and the sitemap pages worth a Request indexing click (finding G7's list). Nobody runs an OpenSEO session to get them.
- **Recommendation:** option (b), a Google service account the workflow signs in to through GitHub's OIDC token and Workload Identity Federation, with no stored key. It depends on one thing no document settles: whether Search Console accepts a newly created service account as a user of the property. Brett tests that first (§ Operator steps, part 1), and no slot builds anything until it passes. Option (c), the by-hand pass, stays in force until then and stays documented as the fallback afterwards.
- **Means:** the workflow mints a read-only access token that lasts one hour and hands it to the search-presence skill, which gains a third way to read Google, `via = "access-token"` (KTD3). An environment variable turns the whole thing on and off without a commit (KTD5).
- **Authority:** Brett's 2026-12-20 rule on what belongs in CI, quoted in § Does this belong in CI, and the brief this plan answers. R1 to R14 carry them. KTDs bind mechanism; units override neither.
- **Execution profile:** one change to the skill in `brettdavies/agent-skills`, handed to agent-skills-prime, then one PR here, cut from `dev` and shipped to `main` through a `release/*` branch per `RELEASES.md`. Both ship switched off.
- **Stop conditions:**
  - Part 1 of § Operator steps does not end in an HTTP 200 from `index:inspect`: build nothing and stay on (c).
  - The only way to make it pass is a verified-owner service account, a stored key, or a person's own OAuth token: stop and take it to Brett.
  - An access token, the provider name, the service-account address, or a click, impression or query figure would reach a public log, summary or artifact: stop and remove it.
  - The workflow would need `continue-on-error` on a step that enforces something: stop. A failed Google sign-in shows as a red run (KTD4).
- **Who finishes:** Brett does § Operator steps. agent-skills-prime owns U1. A site slot builds U2, runs its reviews and reports to agentnative-site-prime. Brett approves the merge, the release and the switch.

---

## Product Contract

### Summary

The monitor reads Bing, Brave and the answer engines on its own, and leaves Google to a session that follows a runbook. This plan moves the Google reading into the monitor, for releases and for the weekly run, through the Search Console URL Inspection API. The report gains the deploy queue, Google's index coverage, and `queue.tsv`, the ordered request-indexing list. The clicks in Search Console stay with a person, because Google offers no API for them.

### Problem Frame

The by-hand pass (`docs/runbooks/search-presence-monitor.md` § Google) needs a session with an OpenSEO key after each production release. Releases come faster than sessions do it: GitHub shows 8 production deployments on 2026-12-20 and 2 on 2026-12-21 (UTC). The last scripted pass was on 2026-12-19, and the monitor ran for 10 releases after it, so none of those 10 has a deploy queue. The CI snapshots of the same runs hold `request_indexing: {deploy: null, backlog: null}`.

The 2026-12-19 pass shows what is missed. After release run 50514852707, Google held an old copy, or none, of all 159 pages the release had changed. Of the 258 sitemap pages, 116 were indexed, 3 were crawled and left out, and 139 had not been crawled (96 "Discovered - currently not indexed", 43 unknown to Google).

### Does this belong in CI

Brett, 2026-12-20: "Ensure we only add things to CI that benefit from being in CI. Some things are better for us to run locally as part of SEO, AEO, etc audits." A check belongs in CI when it must run at every deploy, catches a condition that appears without a deploy, or samples data that expires before a person would look. Any one is enough. Google's index state meets all three:

| Test | Evidence |
| --- | --- |
| Runs at every deploy | The deploy queue compares Google's last crawl with one deployment's time. It exists only per release, and 10 releases have none |
| Changes without a deploy | Between the 2026-12-10 and 2026-12-19 reads, 9 CLI scorecards became indexed. Google crawls and indexes on its own schedule, so that needs no deployment, though the site was also deployed in those days. Moves between "Discovered" and "unknown to Google" are not counted: Google swaps those two labels within hours for a page it has never crawled |
| Expires before a person looks | URL Inspection answers for the version in Google's index now and has no history parameter, so a state nobody read is gone |

One limit to state plainly: the skill's `report.py worse` has no rule for Google coverage, so a page that drops out of the index appears in the report and does not fail the run (§ Scope Boundaries).

### Options weighed

| | (b) service account, no key | (a) service account, JSON key as a secret | (c) by-hand pass |
| --- | --- | --- | --- |
| Credential at rest | None. A one-hour token is minted per run | A key with no expiry in the environment of a public repository | The OpenSEO key, on the operator's machine |
| Who can use it | One workflow file, on `main`, in one environment, checked by Google on every sign-in | Anyone who obtains the key, from anywhere | A session on that machine |
| Google Cloud setup | Project, service account, identity pool, provider, one role | Project, service account, key | None |
| Can be blocked by | Search Console refusing the new account | The same, plus the default policy that blocks key creation in organizations created on or after 2024-05-03 | Nothing |
| Runs unattended | Yes | Yes | No |
| Verdict | **Recommended** | No advantage over (b) | In force until (b) passes its test, then the fallback |

(a) and (b) share the uncertain step, adding the account to the Search Console property, so (a) is no way round it. What (a) saves is one identity pool and one provider, and what it costs is a long-lived key to rotate.

One public repository is shown running (b) against Search Console, and a second is built the same way. `sebastienrousseau/pain001.github.io` pull request 63 signs in with a federated, impersonated service account, and its weekly scheduled runs were green from 2026-10-26 to 2026-12-14. `Tradeappo/Livdar-eSim` pull request 25 (merged 2026-09-25) uses the same shape with a condition limited to its repository, `main` and one workflow.

Other routes, rejected:

- **A person's OAuth token as a secret.** It acts as that person on every property they own and lasts until revoked.
- **The gog CLI on the runner with an injected token.** It adds a third-party binary to a job that holds secrets, inspects one URL at a time (6.4 s each, about 28 minutes for the sitemap), and its errors can only be told apart by their text.
- **A timer on the operator's machine, through gog.** This is what `docs/plans/2026-12-08-0117-feat-search-presence-monitor-plan.md` chose (C4, KTD8, unit D3, not started). It needs that machine awake and its login valid, and its report lands apart from the release's. It is the next thing to try if Search Console never accepts a service account.

### Requirements

The skill's report gives each check a row id: G7 is Google's index coverage of the sitemap, G8 is Search Analytics, G10 is the pages a release changed as Google holds them, B5 is Bing's coverage of the sitemap, and F1 is a step that did not run, with its reason.

**What a run reports**

- R1. A release run lists each page the release changed that Google holds only as a copy crawled before the deployment, or not at all (G10).
- R2. Every run reports Google's index coverage for the sitemap (G7): a release run inspects the changed pages and whatever is due, a weekly run rereads the whole sitemap.
- R3. The report artifact holds `queue.tsv`, the same request-indexing list the runbook's step 4 makes, in the config's tier order with each page's inspection link.
- R4. The report says whether Google was read, and if not, whether the switch is off, the sign-in failed, Search Console refused the account, or Google gave no answer, with the reason. A list Google did not answer for never reads as an empty one.

**What it may touch**

- R5. No Google key or refresh token is stored anywhere. The run holds one access token, scoped to `webmasters.readonly`, that lapses within an hour.
- R6. Only `search-presence-monitor.yml`, on `main`, in the `search-presence` environment, can obtain that token.
- R7. The token, the provider name and the service-account address appear in no public log, summary, artifact or committed file.
- R8. The run reads index state and nothing else from Search Console: no clicks, impressions or queries, because its artifacts are public.

**Quota**

- R9. Each inspection is charged to the skill's quota ledger before it is sent, and a run stops asking when the ledger or Google says the day is spent.

**Failure and control**

- R10. A Google failure of any kind leaves IndexNow, Bing, Brave and the answer engines running and reported.
- R11. A failed sign-in turns the run red and names its fix.
- R12. One command turns Google reading off, with no commit, release or deploy, and leaves the workflow as it behaves with no Google reader.
- R13. The by-hand pass stays documented and working.

**Order**

- R14. Nothing is built before Brett's test passes, and the reader is on the skill's `main` before the site's config names it.

### Key Decisions

- **Keyless sign-in over a stored key.** Reasons in § Options weighed.
- **Google is read inside the workflow.** The 2026-12-08 monitor plan keeps it outside (C1), because its only routes are a person's OAuth login and a third-party server. A service account needs neither. Approving the move is Brett's (OQ1).
- **The by-hand pass stays as the fallback, not as a second routine.** It is what someone runs when the switch is off, when a sign-in failed on a release, or when Search Console refuses the account.

### Acceptance Examples

- AE1 (R1, R3). A release changes 56 pages. The run inspects those 56 after sending them to IndexNow, `report.md` shows G10 with the ones Google has not recrawled, and `queue.tsv` lists those with `source` `deploy`, in the config's tier order among the backlog rows.
- AE2 (R2). On Monday the run inspects all 258 sitemap pages, except any inspected in the last 6 days, and G7 gives the counts.
- AE3 (R4, R12). `SEARCH_PRESENCE_GOOGLE` is `off`. The sign-in step is skipped, the run is as green as it is today, the report reads `Google: not read, SEARCH_PRESENCE_GOOGLE is not on`, and there is no `queue.tsv`.
- AE4 (R10, R11). Google's token service refuses the sign-in on a release. The `google-auth-failed` annotation names the fix, IndexNow still receives the release's pages, Bing and Brave are still read, the report reads `Google: not read, the sign-in failed`, and the job is red.
- AE5 (R9). A by-hand pass has spent the day's 2,000 inspections. The run's first inspection answers 429, the reader marks the day spent in the run's ledger and stops, the report says when the quota resets, and Bing is still read.
- AE6 (R6). Someone pushes a branch that edits the workflow and dispatches it. GitHub refuses the environment. If they remove the `environment` line, the OIDC subject no longer matches and Google refuses the sign-in.
- AE7 (R10). The service account is removed from the property. The sign-in still works, the reader's access check answers 403 or 404, G7 and G10 read `unknown` with the reason, and Bing is still read. The report reads `Google: not read, Search Console refused the account`, `steps.queue` is `skipped`, and there is no `queue.tsv`, even when the cache holds earlier answers.

### Scope Boundaries

In scope: the skill's token reader, the workflow's sign-in, the monitor's pass-through, the config line, the tests, and the runbook and release text that describe the Google pass.

Not in scope:

- **A rule that fails the run when a page leaves Google's index.** `report.py worse` has none. It is a separate change to the skill, worth doing once two or three weekly runs show how much the state moves by itself, and it would have to read "Discovered" and "unknown to Google" as one state, not crawled.
- **Requesting indexing.** Google offers no API for it.
- **Leaving out pages already requested.** The request log lives outside the repository, so `queue.tsv` lists them too, as the by-hand list does.
- **Search Analytics (G8).** Clicks, impressions and queries are private, and the artifacts are public (R8).
- **Submitting sitemaps to Google.** The token is read-only.
- **A ledger shared between CI and the operator's machine** (KTD7).
- **Editing the 2026-12-08 monitor plan.** Its C1, as far as it keeps Google's index state out of the workflow, and its C4, KTD8 and unit D3 are superseded if Brett approves this plan; agentnative-site-prime marks them.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **The workflow impersonates a service account rather than using its federated identity directly.** Search Console grants access to an email address, and a federated identity has none. `google-github-actions/auth` returns an access token only when it is given a service account and `token_format: access_token`.

- KTD2. **Google checks four facts about each sign-in: three in the provider's condition, and the subject in one binding.** The provider's condition requires the numeric repository id, `refs/heads/main`, and this workflow file; the binding on the service account names one subject, `repo:brettdavies/agentnative-site:environment:search-presence`. The numeric id is what Google's guidance asks for, because a deleted repository name can be registered by someone else. The environment's own branch policy (`main` only) stands behind both. The service account has no role on the project, so the token can do nothing in Google Cloud, and in Search Console it reaches one property, at the permission level part 1 found.
  `workflow_run`, `schedule`, a dispatch on `main` and a rerun of any of them present `refs/heads/main`, this file at `refs/heads/main`, and the environment's subject. A dispatch on another branch presents that branch, and the environment refuses it first. A fork's pull request presents `refs/pull/<n>/merge`, is refused by the environment, and gets no `id-token: write`.

- KTD3. **An access token in one variable is the whole contract between the workflow and the skill.** `[google] via = "access-token"` tells the skill to read `SEARCH_CONSOLE_ACCESS_TOKEN` and call the API itself. The skill never signs a JWT, reads a key file or learns that GitHub is involved, so it gains no dependency, and the same reader would serve a key-based setup. With the variable unset, the skill reports no Google identity and skips Google only, which is how it already treats a config whose `gog` account is missing.

- KTD4. **A failed sign-in fails the job and does not stop the measuring.** The sign-in is its own step before `Monitor`. `Monitor` runs when `steps.bun.outcome == 'success'` and the run is not cancelled, instead of on the default "everything before me passed". So a Google outage costs the Google rows and a red run, never a release's IndexNow send. No `continue-on-error` is involved. A step right after the sign-in prints `google-auth-failed`, in the form `skill-checkout-failed` already uses. Its message: "Google was not read: the sign-in failed. Everything else in this run still ran. The 'Sign in to Google' step's log has the error. If this release's pages reached IndexNow, do not rerun: read its queue by hand (<runbook>#google). A server error or a timeout usually clears by the next run. Any other error needs the checks in <runbook>#google-auth-failed. To stop the red runs until then: `gh variable set SEARCH_PRESENCE_GOOGLE --env search-presence --repo brettdavies/agentnative-site --body off`".

- KTD5. **The switch is an environment variable, `SEARCH_PRESENCE_GOOGLE`.** The workflow runs from `main`, so a switch in a file would need a release to flip. The sign-in step runs only when the variable is `on`; unset or anything else is off. Off means the workflow asks for no token, so the monitor passes no Google argument (KTD6) and measures what it does with no Google reader. It does not withdraw the identity: to end the access, remove the account from the property or disable it.

- KTD6. **The monitor passes `--deployed-at`, with `--queue-max 300`, only on a release run that has both a token and a submit report.** `--deployed-at` is what makes the skill build the deploy queue. Without a token it would add an `unknown` row to every run, and without a submit report the skill would build the queue from its own dry run over the whole sitemap, not from what this release sent. Its value is the newest production deployment's time, not the recorded release's, because every run sends what is live now: with an earlier time, a page Google crawled between two deployments would count as current. The cap matches `--max`: the skill's default of 200 is under the sitemap's 258 pages, and a page past the cap leaves the queue for good, because G7 judges age against the config's `since` date and not the deployment. The weekly run keeps its `--max 300 --max-age 6`; the release run keeps `--max 300` with the skill's default age of 7 days.

- KTD7. **The existing ledger is enough for the quota.** Google allows 2,000 inspections a day and 600 a minute per property. One run asks for at most 600 (300 changed pages plus the 300 of `--max`). Repeat runs in a day buy little, because an answer is kept 7 days and a page is asked again only when a later deployment changed it: replaying 2026-12-20's eight releases gives about 292 changed pages plus at most 258 due ones, some 550 of 2,000. The ledger travels in the `search-presence-state` artifact and runs never overlap (one concurrency group), so all CI runs share one count.
  The CI ledger and the operator's machine cannot see each other. A day with a by-hand pass on top of CI spends about 260 more, still under half the limit. If the two ever do meet the limit, Google's 429 is the backstop: the reader records the day as spent and stops (AE5). A cancelled run uploads no state, so its charges are lost and the next run undercounts, with the same backstop. Syncing the two ledgers would add a shared store to protect a limit that is not close.

- KTD8. **The reader inspects five pages at a time.** One inspection takes about 6.5 s. One at a time, the sitemap takes about 28 minutes, and Bing's part of the same `coverage` step takes about 34, which together meet the step's 3,600 s limit. Five at a time read 258 pages in 5 min 43 s on 2026-12-19 through OpenSEO, about 45 a minute, far below the 600 a minute Google allows. Google is read before Bing, so an hour's token covers it.

- KTD9. **The report states Google's status from what Google answered, not from the token.** The `Google:` line is one of five:
  - `read (G7: <fresh> of <total> sitemap pages; G10: <inspected> of <total> changed pages)`, without the G10 part when the run built no deploy queue. `<fresh>` is the snapshot's `evidence.coverage.summary.google.fresh`, the pages whose answer is within the run's age limit;
  - `not read, Search Console refused the account: <reason>`, only when G7's or G10's detail opens with `not checked:`, with the runbook's `google-access-refused` link;
  - `not read: <reason>`, for a spent quota, an outage, or a `queue` or `coverage` step of `fleet.py` that did not finish, whose F1 row has the reason;
  - `not read, the sign-in failed`, with the `google-auth-failed` link;
  - `not read, SEARCH_PRESENCE_GOOGLE is not on`, with a link to the by-hand pass.

  The refusal form is checked first. On a run given `--deployed-at`, the line is `read` only when G10 counts; otherwise it is `not read: <reason>`, even when G7 still counts from answers an earlier run bought. `queue.tsv` is then still written from G7, and the line adds `queue.tsv holds earlier answers only`. On any other run the line is `read` when G7 counts, and it ends with the stop reason when G7's detail holds one.

  The snapshot carries request-indexing lists even when Google answered nothing, filled from earlier cached answers, so the lists alone prove nothing. G10's list counts when G10 is present and not `unknown`. G7's counts when G7 is present, is not `unknown`, and `fresh` is above zero. The monitor writes `queue.tsv` when at least one list counts, and a `read` line names the other if it does not. `summary.json` gains `steps.queue`, for the monitor's own export of `queue.tsv` and not `fleet.py`'s `queue` step, with the usual `ran`, `failed` or `skipped`, so a script can tell an empty list from one that was never made.

- KTD10. **The provider name and the service-account address are environment secrets.** Neither opens anything by itself. Actions masks a secret's value in the public log and prints a variable's, and both names carry the project's identifiers. One 1Password item, `Google Service Account - Search Presence Index Read (agentnative-site)`, holds the project id, the service-account address, and the pool and provider names, because GitHub does not show a secret again and a later repair needs all four.

- KTD11. **The job keeps one runner.** `id-token: write` lets any process in the job ask GitHub for an identity token, and the skill resolves a Python dependency from PyPI at run time (bounded by `UV_EXCLUDE_NEWER`). A bad release of that dependency could therefore use the sign-in. It could mint a token of its own, with any Search Console scope, good for up to an hour, including after the run ends. The scope in the workflow limits the token this run uses and not the identity: at Restricted that should still mean reading one property, and at Full it also means submitting sitemaps (OQ5). The same code could already read the Bing and Anthropic keys. Signing in from a separate job does not help: Actions drops a job output that holds a masked value, so the token cannot cross. The monitor already gives each script only the variables it names, and the GitHub token-request variables stay off that list.

### High-Level Technical Design

```text
search-presence-monitor (main, environment search-presence)
  checkout site, checkout skill, uv, Bun
  Sign in to Google        if vars.SEARCH_PRESENCE_GOOGLE == 'on'
    GitHub OIDC token ──> Google STS (provider condition, KTD2)
                     ──> generateAccessToken for the service account
                     ──> access token, webmasters.readonly, 1 h
  Say what to fix          if the sign-in failed
  Monitor                  if not cancelled and Bun was set up
    submit   IndexNow                                 no Google
    fleet    audit, queue (G10), coverage (G7, B5)    SEARCH_CONSOLE_ACCESS_TOKEN
    worse, render, queue ──> report.md, worse.json, queue.tsv
  Save the state, Upload the report
```

The sign-in step and the condition on `Monitor`:

```yaml
permissions:
  contents: read
  actions: read
  deployments: read
  id-token: write

      - name: Sign in to Google
        id: google
        if: vars.SEARCH_PRESENCE_GOOGLE == 'on'
        uses: google-github-actions/auth@<sha> # v3.x.y
        with:
          workload_identity_provider: ${{ secrets.GOOGLE_WORKLOAD_IDENTITY_PROVIDER }}
          service_account: ${{ secrets.GOOGLE_SERVICE_ACCOUNT }}
          token_format: access_token
          access_token_scopes: https://www.googleapis.com/auth/webmasters.readonly
          create_credentials_file: false
          export_environment_variables: false

      - name: Monitor
        id: monitor
        if: ${{ !cancelled() && steps.bun.outcome == 'success' }}
        env:
          GOOGLE_SIGN_IN: ${{ steps.google.outcome }}
          SEARCH_CONSOLE_ACCESS_TOKEN: ${{ steps.google.outputs.access_token }}
```

What each kind of run reads:

| Run | Deploy queue (G10) | Coverage (G7) | Inspections |
| --- | --- | --- | --- |
| Release | The pages it changed, at most 300 | Whatever is due at 7 days, at most 300 | Usually 60 to 160 |
| Weekly | None | Every sitemap page not read in the last 6 days | About 258 |
| By hand (`workflow_dispatch`) | As a release, dry run included | As the mode | As the mode |

How each failure looks:

| What fails | What the run shows | What still runs |
| --- | --- | --- |
| The switch is off | Nothing red; the report's Google line | Everything but Google |
| GitHub's or Google's token service, a wrong condition, a deleted provider | Red job, `google-auth-failed` | Everything but Google |
| The account is not on the property, or its permission is too low | G7 and G10 `unknown` with the reason, and `google-access-refused` on the `Google:` line | Everything but Google |
| The day's quota is spent | G10, or G7 when pages are due, says when it resets; pages read so far count | Everything but the unread pages |
| The token lapses or is revoked mid-run | The unread pages stay due, and the row says why | Bing and the rest |
| One page's inspection errors | That page stays due | The other pages |
| Google is slow or hangs | Each request ends at 60 s and each step stops asking at 15 minutes; the unread pages stay due | Bing and the rest |

Whatever the cause, a G7 or G10 that reads `unknown` in two runs in a row fails the second as `Not measured`, if one of the last 20 runs read it. If none did, only the `Google:` line says so.

When a sign-in fails on a release, `indexnow` in `summary.json` decides what to do:

- `sent`: do not rerun. The baseline has moved, so a rerun finds nothing changed, and its report replaces this one. Pull the report and read that release's queue by hand (runbook § Google).
- `not-sent`: fix the cause and rerun. The rerun sends the pages and reads Google.
- `nothing-to-send`: there is no deploy queue to recover.

### Assumptions

- The 2,000 a day and 600 a minute limits stand as Google's usage-limits page gives them (page dated 2025-08-28).
- `google-github-actions/auth` v3 keeps its `token_format` input. v3.0.0 is `7c6bc770dae815cd3e89ee6cdf493a5fab2cc093`; v3.1.0, released 2026-12-18, is `9f7340860df7cdfaba9f643d21e26ff0024a5e77`. The build pins whichever is newest and at least two weeks old.
- The Search Console API costs nothing (Google's pricing page). Google's federation guide lists billing among its prerequisites; whether an unbilled project is enough is untested, and part 1 shows it before anyone depends on it.
- The repository keeps GitHub's name-based OIDC subject. `gh api repos/brettdavies/agentnative-site/actions/oidc/customization/sub` reports `use_default: true, use_immutable_subject: false`.

### Risks

| Risk | Chance | Answer |
| --- | --- | --- |
| Search Console refuses the new service account ("Failed to add user: email not found"). Product experts confirmed the fault in May 2026 for newly created accounts, `QueryStreams` still described it in October, and `portfonia/portfonia` issue 905 was blocked by it on 2026-12-08. No fix announcement was found | Real | It is the first operator step, before any build. The fallbacks are in the step |
| Restricted permission is not enough. Google's help table gives a restricted user "Fetch only" on URL Inspection, two tools' documentation says the API answers 403 for it, and one write-up says it works | Even | Part 1 tries Restricted, then Full |
| A rename or transfer of the repository changes the OIDC subject and every sign-in fails | Low | `google-auth-failed`; the runbook entry says to put the new name in the provider's condition and rebind the subject |
| The first run after U2 is released rereads all of Bing, about 34 minutes, because its cache moves to the Google property's name | Certain, once | Fits the 95-minute budget. U1 keeps the name the same with and without a token, so it does not recur |
| The site's config names `access-token` before the skill knows it. The skill then refuses the config and measures nothing | Low | R14, and U2 starts by checking the skill's `main` |
| The token appears in a public artifact | Low | It joins the values the monitor rewrites out of both directories before either upload; it is read-only and lapses in an hour |

### Sources

- Google, URL Inspection API: <https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect>; usage limits: <https://developers.google.com/webmaster-tools/limits>; pricing: <https://developers.google.com/webmaster-tools/pricing>
- Google, Search Console users and permissions: <https://support.google.com/webmasters/answer/7687615>
- Google, federation with deployment pipelines: <https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines>; default organization policies: <https://cloud.google.com/resource-manager/docs/secure-by-default-organizations>
- GitHub, OIDC claims: <https://docs.github.com/en/actions/reference/security/oidc>; where `vars` and `steps` can be read: <https://docs.github.com/en/actions/reference/workflows-and-actions/contexts>
- `google-github-actions/auth`: <https://github.com/google-github-actions/auth>
- Working precedents: <https://github.com/sebastienrousseau/pain001.github.io/pull/63>, <https://github.com/Tradeappo/Livdar-eSim/pull/25>
- In this repository: `.github/workflows/search-presence-monitor.yml`, `scripts/search-presence/{measure,steps,monitor,report}.ts`, `docs/runbooks/search-presence-monitor.md`, monitor run 50514852707
- `docs/solutions/best-practices/url-inspection-reports-discovered-and-unknown-to-google-interchangeably-for-never-crawled-urls.md` (§ Does this belong in CI)
- `docs/solutions/security-issues/a-tool-installed-at-run-time-shares-the-runner-with-every-later-step-so-keep-it-out-of-the-job-that-holds-the-token.md` (KTD11), `docs/solutions/security-issues/a-cleanup-in-finally-does-not-run-when-actions-stops-a-step-so-gate-always-uploads-on-an-output-written-after-it.md`

---

## Implementation Units

### U1. A Search Console reader that takes an access token

**Repository:** `brettdavies/agent-skills`, `search-presence/`. This plan describes it; agent-skills-prime owns its design, build and reviews.

**Depends on:** part 1 of § Operator steps, and Brett's yes to OQ1 and OQ2.

**What it needs to do:**

- `[google] via` accepts `access-token` beside `gog` and `openseo` (`scripts/_config.py`), and so does `--google-via` in `coverage.py` and `deploy_queue.py`. The value reads no `account`.
- The token comes from `SEARCH_CONSOLE_ACCESS_TOKEN` and no flag, so it is never in a process list.
- The access check is `sites.get` for the property, which costs no inspection. A 403, a 404 or `siteUnverifiedUser` becomes the row's reason, as `not checked: <reason>`. A 401, a 5xx, a timeout or a connection error stops Google for that step with its own reason, recorded as a stopped batch's is, so the row's detail never opens with `not checked:`, which the monitor reads as a refusal (KTD9). None of them exits the script. Both existing readers exit on some of these, and an exit loses Bing's half too.
- Each inspection is one POST to `https://searchconsole.googleapis.com/v1/urlInspection/index:inspect` with `inspectionUrl` and `siteUrl`, five at a time (KTD8), each charged to `google-url-inspection` before it is sent.
- A 429, or a 403 whose reason is a quota one, marks the day spent and stops. A 401 stops the batch. When every inspection in the first batch (up to five) answers a 403 that is not a quota one, the reader stops and gives the refusal as `not checked: <reason>`, as the access check does: `sites.get` succeeds for a user whose permission is too low. Any other error belongs to its page, which stays due.
- A request times out after 60 s, and a step stops asking Google 15 minutes after its first request; the unread pages stay due. A normal read of the sitemap takes about 6 minutes. At the limit a weekly run spends 15 minutes on Google and 34 on Bing, inside the step's 3,600 s, and a release run spends 15 in `queue`, 15 in `coverage` and 34 on Bing, inside the monitor's 95 minutes.
- When a batch stops, the answers already received are cached before it does: with five requests out, a 429 can arrive beside four good answers.
- None of those ends the step: Bing's half of `coverage` runs whatever Google answers.
- A row's reason is the reader's own text, chosen from the HTTP status and the error's `status` and `reason` codes. Google's `message` is never printed, logged or cached, because it can name the project, and Actions masks only whole secret values.
- `coverage` files its cache under the config's Google property whether or not the token is set, so Bing's answers survive a failed sign-in and a change of the switch.
- It calls `sites.get` and `index:inspect` and nothing else. Search Analytics is `n/a` for this reader, as it is for OpenSEO.
- It follows no redirect and uses no proxy, and the token appears in no output, error or cache file. `_openseo.py` is the model for all three.
- `fleet.py` gives `submit.py` no Google flags under this reader, as under OpenSEO. With the variable unset it treats Google as having no identity.
- `references/google-search-console.md` and `references/monitoring.md` describe the reader, its permission level as part 1 found it, and its failures.

**Tests:** a stub server in the style of `tests/openseo_stub.py`. Cases: a verified property with mixed verdicts; the property missing; the access check answering 401, 500 and nothing at all, with no row opening `not checked:`; a 403 on every inspect, with one batch sent and `not checked:` in the row; a 403 whose message holds a project number and an address, with neither in stdout, stderr, the cache or the snapshot; a 429 midway, with the ledger marked, the answers beside it cached and Bing still read; every inspection hanging, with the batch stopped at its limit and Bing still read; a 401 midway; one page's 500; a redirect refused; the token absent from stdout, stderr and the cache; the variable unset, with Bing's cache still found; no more than five requests at once. Each negative case is seen failing against the code without its handling.

**Verification:** Brett checks the reader against the real property, over five pages, and compares the verdicts with Search Console's:

1. In Cloud Shell, set the three names as step 4 does, run step 5's `RESPONSE=` command with `"lifetime": "3600s"`, and show the token once with `jq -r '.accessToken // .error' <<<"$RESPONSE"`.
2. On their own machine, from the pull request's checkout, read the token in and run the reader. The token goes in no message and no file:

   ```bash
   cd search-presence
   read -rs SEARCH_CONSOLE_ACCESS_TOKEN && export SEARCH_CONSOLE_ACCESS_TOKEN
   uv run --script scripts/coverage.py --site sc-domain:anc.dev --google-via access-token --engine google --max 5 \
     --state-dir "$(mktemp -d)"
   ```

3. Remove the test grant (step 6).

### U2. The monitor signs in and passes the token on

**Repository:** this one. One PR, shipped with the switch unset.

**Depends on:** U1 on `brettdavies/agent-skills` `main`. Check it first, from the skill checkout: `rg -n 'access-token' search-presence/scripts/_config.py`.

**Files:**

- `.github/workflows/search-presence-monitor.yml`: `id-token: write`; `id: bun`; the sign-in step; the `google-auth-failed` step; `Monitor`'s condition and its two new variables; the header comment names Google.
- `scripts/search-presence/steps.ts`: `SEARCH_CONSOLE_ACCESS_TOKEN` goes to the `fleet` step and to the redactor. It is not one of `LANE_KEYS`, whose members each have a 1Password source and a "set it" line in the report; a token from the sign-in has neither. A `queue` step with no keys.
- `scripts/search-presence/measure.ts`: `--deployed-at` and `--queue-max 300` under KTD6's conditions; after `render`, `report.py queue <snapshot> --config <config>` into `queue.tsv` when a list counts under KTD9.
- `scripts/search-presence/monitor.ts`: passes `newest.deployed_at` and the token's presence to `measure`, and adds the token to the redactor's values.
- `scripts/search-presence/report.ts`: the Google line (KTD9) and `steps.queue`.
- `scripts/search-presence/args.ts`: `queue.tsv` in the help's list of files.
- `search-presence.toml`: `via = "access-token"` under `[google]`.
- `docs/runbooks/search-presence-monitor.md`: § What runs when, § Outputs (`queue.tsv`; the state artifact holds Google's per-page answers), § When a run fails (the entries below), § Secrets (the two new ones, their fields `workload_identity_provider` and `service_account` in the 1Password item `Google Service Account - Search Presence Index Read (agentnative-site)`, and why they are secrets), § Settings (the switch, with its on and off commands, and how to end the access), § Budgets (the inspection row and the new run times), § Google (the workflow reads it, and the reading steps are the fallback; pulling the report, handing `queue.tsv` on and logging accepted requests stay a session's work after each release and each Monday run; the config command replaces the `via` line instead of adding one), § Run it locally.
- The runbook's § When a run fails gains:
  - `google-auth-failed`: step 10's read-back commands and what each must show, `gcloud iam workload-identity-pools providers update-oidc` for a wrong condition, step 9's command for a wrong subject, both of them for a renamed or transferred repository (its name is in the condition's `workflow_ref` and in the subject), step 11's commands for an empty or wrong secret, and the rerun rule from § High-Level Technical Design.
  - `google-access-refused`: the sign-in worked and Search Console refused the account. In Search Console, Settings, Users and permissions, check that the account is listed at the level part 1 found, and add it again if it is not. Until then, turn the switch off and use the by-hand pass. The first such run is green. A second in a row fails as `Not measured` if one of the last 20 runs read Google.
  - `step-failed` names `queue` among its values, and the section's opening says a workflow step can fail the job while the monitor exits 0.
- `RELEASES.md`: after a release, a session pulls the report, hands `queue.tsv` on and does the Brave submissions; it runs the Google pass only when the report's `Google:` line says `not read`, or when its G10 count is short of the total once the day's quota has reset. The "When the run failed" sentence adds that a failed Google sign-in takes the by-hand pass, not a rerun, unless `indexnow` is `not-sent`.
- `tests/search-presence-workflow.test.ts`, `tests/search-presence-monitor.test.ts`: below.

No `REASONS` or `ACTIONS` value is added: a failed queue export is a `step-failed`.

**Tests:**

- The workflow test pins the four permissions, the sign-in step's condition, scope, `create_credentials_file: false` and `export_environment_variables: false`, that no step has `continue-on-error`, the two secrets on that step alone, and `Monitor`'s condition.
- `google-auth-failed` prints KTD4's message: the step whose log has the error, both runbook links, and the command that turns the switch off.
- A release run with a token and a submit report passes `--deployed-at` with the deployment's time. A dispatch for an older `sha` passes the newest deployment's. A release run without a token passes nothing new, which keeps the existing `not.toContain('--deployed-at')` case; so do a weekly run and a release with nothing to send.
- `submit`, `worse`, `render` and `queue` never see the token, and no child sees `ACTIONS_ID_TOKEN_REQUEST_TOKEN`.
- A token printed by a script is `<redacted>` in both directories.
- `queue.tsv` exists when a list counts, an empty one included. It is absent when the snapshot holds no list, and when G7 and G10 are `unknown` beside lists that are not null. `steps.queue` says which.
- The Google line in each of its five forms, with a partial count, with one list missing, with every call failing over an old cache and over one younger than 7 days, and with no G7 at all.

Four exact assertions that exist now change: the workflow's permissions and its secret list (`tests/search-presence-workflow.test.ts`), and `steps` in the summary and fleet-failure cases (`tests/search-presence-monitor.test.ts`). The stand-in fleet writes the snapshot file it names, and the stand-in `uv` answers `report.py queue`.

Each new negative case is run once against the unfixed code and its failure quoted in the PR.

**Reviews:** `ce-code-review`; `/devex-review`, for the runbook commands and the report; and a security audit, because the change adds a credential and a new outbound call. The audit's questions: who can satisfy the provider's condition; what reads the token on the runner; what reaches the public artifacts.

**Verification:** `bun run build`, `bun test`, `actionlint`, and one local dry run of the monitor with no token, whose report must match today's but for the Google line. Neither the sign-in nor the read can be exercised before the release, because the environment admits `main` only. U3 is their test, which is why the change ships switched off.

### U3. Switch it on

**Depends on:** U2 released to `main`, step 6 done, and steps 8 to 11 of § Operator steps.

1. Brett sets the switch: `gh variable set SEARCH_PRESENCE_GOOGLE --env search-presence --repo brettdavies/agentnative-site --body on`.
2. A session dispatches a weekly run, watches it, and reads its report: `gh workflow run search-presence-monitor.yml --repo brettdavies/agentnative-site --ref main -f mode=weekly`. Expect about 45 minutes, most of it the weekly Bing pass.
3. The check that it works: the run is green, G7 counts every sitemap page, `queue.tsv` is in the report, and the job's public log shows `***` where the provider and the account are named. No Google access token, which opens with `ya29.`, is in the log or either artifact, and no account, pool or project name is in an artifact; both searches print nothing:

   ```bash
   gh run view <run-id> --repo brettdavies/agentnative-site --log | rg 'ya29\.'
   gh run download <run-id> --repo brettdavies/agentnative-site --dir /tmp/search-presence-<run-id>
   rg -l 'ya29\.|gserviceaccount|workloadIdentityPools|projects/[0-9]+|google\.com/.*project=' /tmp/search-presence-<run-id>
   ```

4. The check that the switch works: set it to `off`, dispatch a release dry run, read `Google: not read` and a green run, and set it back to `on`.
5. The next release's report holds G10. From then on nobody runs the Google pass after a release.

If step 2 shows `google-auth-failed`, or G7 reads `unknown`, set the switch to `off` first and diagnose second; the by-hand pass covers the gap. Any other red is not Google's and follows the runbook.

---

## Verification Contract

| Requirement | Proof |
| --- | --- |
| R1, R3 | U3 step 5: a release report with G10 and `queue.tsv` |
| R2 | U3 step 3: G7 over the whole sitemap |
| R4 | U2 tests of the five Google lines and of `steps.queue`; U3 step 4 |
| R5 | `gcloud iam service-accounts keys list --managed-by=user` for the account is empty; the sign-in step's scope is pinned by test |
| R6 | The provider's condition and the binding read back with `gcloud` (part 2), and the audit's reading of them |
| R7 | U3 step 3's scan of the log and both artifacts; U2's redaction test |
| R8 | U1's reader calls two methods; the stub fails on any other path |
| R9 | U1's ledger tests |
| R10, R11 | U1's Bing-still-runs tests; U2's workflow test of `Monitor`'s condition |
| R12 | U3 step 4 |
| R13 | The runbook's by-hand commands run once from the PR's branch |
| R14 | Part 1's result in the message that starts U1; U2's first check |

## Definition of Done

- Part 1 passed, and its permission level is written into the skill's reference and the runbook.
- U1 is on the skill's `main`; U2 is released; the switch is on.
- One weekly run and one release run read Google with nobody's help, and their reports match § Acceptance Examples.
- The switch has been turned off and on once.
- `RELEASES.md` and the runbook describe the by-hand pass as the fallback.
- No service-account key exists, and the test grant from step 4 is gone.

## Open Questions

Brett answered on 2026-12-22, through agentnative-site-prime. OQ2 is no, so no Google index data appears in public output, and on OQ1 he chose the machine timer of `docs/plans/2026-12-08-0117-feat-search-presence-monitor-plan.md` (its C4 and KTD8) over this plan's route. Nothing in this plan is built, and the 2026-12-08 plan's C1, C4, KTD8 and unit D3 stand. His answers to OQ3 and OQ5 apply only if a service account is tried again.

- **OQ1. Read Google in the workflow with a keyless service account, in place of the machine timer the 2026-12-08 plan chose (C4)?** Recommended: yes. It needs no machine awake and puts Google's answer in the release's own report. **Answer (Brett, 2026-12-22): the machine timer.** He asked first where each route's results land; with OQ2's answer, the timer keeps them in the local `.context/search-presence/` folder and the private Fleet page.
- **OQ2. May Google's per-page index state be public?** The job summary, `queue.tsv` and the state artifact would show each page's verdict, last crawl time and an inspection link that opens only for someone with access to the property. The monitor's report is public by an earlier decision made while Google was outside it. Recommended: yes. Anyone can approximate it with a `site:` search, and clicks, impressions and queries stay out (R8). **Answer (Brett, 2026-12-22): no.** No Google index data in public output.
- **OQ3. If Search Console refuses the new account, or part 1 fails at Full, what then?** Recommended: stay on the by-hand pass and try part 1 again monthly for three months, then take up the machine timer. Not recommended: making the account a verified owner through the Site Verification API, which works around the fault by giving a CI identity owner rights over the property. **Answer (Brett, 2026-12-22): stay by hand for good.** No monthly retry and no fallback build.
- **OQ5. If part 1 passes only at Full, is that permission acceptable?** At Full, a compromised dependency in this job could submit sitemaps for the property as well as read it (KTD11). Recommended: yes. The account has no other access, a submitted sitemap can be removed, and taking the account off the property ends it in one step. **Answer (Brett, 2026-12-22): Full is acceptable.**
- **OQ4, resolved by the coordinator (agentnative-site-prime): the 1Password item.** KTD10 names it.

---

## Operator steps

All are Brett's, in a browser and in Cloud Shell (<https://shell.cloud.google.com>), signed in as an owner of the Search Console property. Run each part in one Cloud Shell session: a session ends after 40 minutes without use and forgets its variables. Part 1 settles whether anything is built; parts 2 and 3 wait for OQ1 and OQ2.

### Part 1: can Search Console take the account (before anything is built)

1. Create a project for this and nothing else, and turn on the four APIs it needs:

   ```bash
   PROJECT_ID=<project-id>
   SA_NAME=<service-account-name>
   gcloud projects create "$PROJECT_ID" &&
     gcloud services enable searchconsole.googleapis.com iam.googleapis.com iamcredentials.googleapis.com \
       sts.googleapis.com --project "$PROJECT_ID"
   ```

   A project id is 6 to 30 characters: lowercase letters, digits and hyphens, starting with a letter. If the id is taken, choose another and start again. If a command asks for billing, stop and tell agentnative-site-prime.

2. Create the service account. Give it no role on the project and create no key:

   ```bash
   gcloud iam service-accounts create "$SA_NAME" --project "$PROJECT_ID"
   SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
   echo "$SA_EMAIL"
   ```

   Save them as `project_id` and `service_account` in a new 1Password item titled `Google Service Account - Search Presence Index Read (agentnative-site)`.

3. In Search Console, open the `anc.dev` domain property, then Settings, Users and permissions, Add user. Enter the address and choose **Restricted**.
   - If it says the address was not found, that is the known fault with new accounts. Wait a day and try again once. If it is refused again, stop here and answer OQ3.
   - A service account you already had before April 2026 would also do, if one exists with no other use. Take its project and name for the steps below, and first run step 1's `gcloud services enable` for that project. It must have no role on its project and no key, so set step 4's three names and run these. If either prints a line, do not use the account:

     ```bash
     gcloud projects get-iam-policy "$PROJECT_ID" --flatten='bindings[].members' \
       --filter="bindings.members:serviceAccount:$SA_EMAIL" --format='value(bindings.role)'
     gcloud iam service-accounts keys list --iam-account "$SA_EMAIL" --project "$PROJECT_ID" --managed-by=user \
       --format='value(name)'
     ```

4. Let yourself sign in as the account, for this test only. The block sets the names again, because step 3 may have taken a day:

   ```bash
   PROJECT_ID=<project-id>
   SA_NAME=<service-account-name>
   SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
   gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" --project "$PROJECT_ID" \
     --member "user:$(gcloud config get-value account)" --role roles/iam.serviceAccountTokenCreator
   ```

5. Ask for the same token the workflow will ask for, and inspect one page:

   ```bash
   RESPONSE="$(curl -sS -X POST -H "Authorization: Bearer $(gcloud auth print-access-token)" \
     -H 'Content-Type: application/json' \
     -d '{"scope": ["https://www.googleapis.com/auth/webmasters.readonly"], "lifetime": "600s"}' \
     "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/$SA_EMAIL:generateAccessToken")"
   TOKEN="$(jq -r '.accessToken // empty' <<<"$RESPONSE")"
   if [ -z "$TOKEN" ]; then
     echo 'no token:'; jq .error <<<"$RESPONSE"
   else
     curl -sS -w '\n%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
       -d '{"inspectionUrl": "https://anc.dev/", "siteUrl": "sc-domain:anc.dev"}' \
       https://searchconsole.googleapis.com/v1/urlInspection/index:inspect
   fi
   ```

   | It prints | What to do |
   | --- | --- |
   | `200` and an `inspectionResult` | It passes, at the level the user has now |
   | `no token:` with a 403 | Step 4's grant is not active yet. Wait 10 minutes and run the block again; after 30 minutes, treat it as "anything else" |
   | `403` saying the API has not been used or is disabled | Step 1 is not active yet. Wait 10 minutes and run the block again. Do not change the permission |
   | Any other `403`, at Restricted | Change the user to **Full** in Search Console, wait a few minutes and run the block again. `200` means Full is the level. A Full user can also submit sitemaps, which this workflow never asks to do (KTD11, OQ5) |
   | Any other `403`, at Full | Part 1 has failed. Do step 6 and answer OQ3 |
   | Anything else | Do step 6, then send agentnative-site-prime the status and the error's reason, without any project number or address |

6. Remove the test grant. If part 1 failed, do it now. If it passed, keep the grant for U1's check and do it after that:

   ```bash
   PROJECT_ID=<project-id>
   SA_NAME=<service-account-name>
   SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
   gcloud iam service-accounts remove-iam-policy-binding "$SA_EMAIL" --project "$PROJECT_ID" \
     --member "user:$(gcloud config get-value account)" --role roles/iam.serviceAccountTokenCreator
   ```

7. Tell agentnative-site-prime: pass or fail, and the permission level. Send no address or project id.

### Part 2: let the workflow sign in (after part 1 passes and the plan is approved)

8. Set the names again, from the 1Password item, and read the repository's numeric id:

   ```bash
   PROJECT_ID=<project-id>
   SA_NAME=<service-account-name>
   SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
   REPO_ID="$(curl -sS https://api.github.com/repos/brettdavies/agentnative-site | jq -r .id)"; echo "$REPO_ID"
   ```

   It must print a number. If it prints `null` or nothing, wait and run the last line again before going on.

   Then create the identity pool and its provider. Neither id may start with `gcp-`:

   ```bash
   POOL_ID=<pool-id>
   PROVIDER_ID=<provider-id>
   gcloud iam workload-identity-pools create "$POOL_ID" --project "$PROJECT_ID" --location global
   gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" --project "$PROJECT_ID" --location global \
     --workload-identity-pool "$POOL_ID" --issuer-uri https://token.actions.githubusercontent.com \
     --attribute-mapping 'google.subject=assertion.sub' \
     --attribute-condition "assertion.repository_id == '$REPO_ID' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == 'brettdavies/agentnative-site/.github/workflows/search-presence-monitor.yml@refs/heads/main'"
   ```

9. Let that one subject, and nothing else in the pool, act as the service account:

   ```bash
   PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format 'value(projectNumber)')"
   gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" --project "$PROJECT_ID" \
     --role roles/iam.workloadIdentityUser \
     --member "principal://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL_ID/subject/repo:brettdavies/agentnative-site:environment:search-presence"
   ```

10. Read them back:

    ```bash
    gcloud iam workload-identity-pools providers describe "$PROVIDER_ID" --project "$PROJECT_ID" --location global \
      --workload-identity-pool "$POOL_ID" --format 'yaml(attributeCondition,attributeMapping,name)'
    gcloud iam service-accounts get-iam-policy "$SA_EMAIL" --project "$PROJECT_ID"
    gcloud iam service-accounts keys list --iam-account "$SA_EMAIL" --project "$PROJECT_ID" --managed-by=user
    echo "$SA_EMAIL"
    ```

    `attributeCondition` must hold the number from step 8, `refs/heads/main` and the workflow file; correct it with `gcloud iam workload-identity-pools providers update-oidc`. The policy must hold step 9's one member, and no `roles/iam.serviceAccountTokenCreator` once step 6 is done. The key list must be empty. Then save the provider's `name:` value as `workload_identity_provider`, and the ids as `pool_id` and `provider_id`, in the 1Password item.

### Part 3: hand the two names to GitHub, then switch on

11. On your own machine, set the two secrets. Each command waits for its value, so nothing lands in the shell history. Run one, paste the value, then run the other. The provider's value is the `name:` line from step 10, `projects/<number>/locations/global/workloadIdentityPools/<pool-id>/providers/<provider-id>`:

    ```bash
    gh secret set GOOGLE_WORKLOAD_IDENTITY_PROVIDER --env search-presence --repo brettdavies/agentnative-site
    ```

    The account's value is its address:

    ```bash
    gh secret set GOOGLE_SERVICE_ACCOUNT --env search-presence --repo brettdavies/agentnative-site
    ```

12. After U2 is released, set the switch (U3, step 1).

To turn it off at any time:

```bash
gh variable set SEARCH_PRESENCE_GOOGLE --env search-presence --repo brettdavies/agentnative-site --body off
```

To end the access for good, remove the account from the Search Console property, or disable it with `gcloud iam service-accounts disable`.

## Review log

- 2026-12-21: plan written from `dev` at `2cf85f60`. The open questions go to Brett through agentnative-site-prime once the three reviews are done.
- 2026-12-21: `/plan-devex-review` round 1 started on `4e9de6f7`, run as its own `claude -p` process (Opus, effort high) from a throwaway clone, under a 2400 s bound.
- 2026-12-21: `/plan-devex-review` round 1 ended: no P0, 4 P1, 5 P2 and 4 P3, all applied. The P1s: the report could say Google was read, and write an out-of-date `queue.tsv`, when Search Console had refused the account (KTD9); step 3's day of waiting lost the shell's variables; step 5 hid the token error and answered a not-yet-active API by raising the permission; and U1 and U2 needed a token that step 6 had already made impossible to mint. One change differs from the finding: U2 is proven by its tests and by U3, so Brett mints one token, for U1's check. The review adds OQ4.
- 2026-12-21: `/plan-eng-review` round 1 started on `99f18f7f`, run as its own `claude -p` process (Opus, effort high) from a throwaway clone, under a 2400 s bound.
- 2026-12-21: `/plan-eng-review` round 1 ended: no P0, 2 P1, 4 P2 and 5 P3, all applied. The sign-in design holds, and only this workflow on `main` can obtain the token. The P1s: U1 set no limit on a slow Google, which could cost Bing's rows or the whole report, and the `Google:` line read a spent quota as a refusal and an outage as a success. The P2s: the read-only scope limits the token and not the identity (KTD11, OQ5), Google's error text can name the project, `--deployed-at` takes the newest deployment's time, and the cache keeps one name with and without a token.
- 2026-12-21: `/compound-engineering:ce-doc-review` round 1 started on `cc84e506`, `mode:non-interactive`, run as its own `claude -p` process (Opus, effort high) from a throwaway clone, under a 2400 s bound.
- 2026-12-21: `/compound-engineering:ce-doc-review` round 1 ended: no P0, 1 P1, 9 P2 and 11 P3, all applied; the reviewer made eight of the edits. The P1: a release whose deploy queue Google never answered could still report `read`, on answers an earlier run had cached (KTD9). Two P2s change U1: a too-low permission reads as a refusal after one batch, and an outage never does. One P3 raises the deploy queue's cap to 300. One part of a P3 is not taken: OQ4 stays listed as resolved, as the coordinator asked.
- 2026-12-21: evidence corrected by the author after the reviews: the CI-worthiness table no longer counts moves between "Discovered" and "unknown to Google". The verdict stands on the other evidence.
- 2026-12-21: the plan's three reviews are done, one round each, with no P0 and no finding left open. OQ1, OQ2, OQ3 and OQ5 are open for Brett.
- 2026-12-22: Brett answered OQ1, OQ2, OQ3 and OQ5 (§ Open Questions). He chose the 2026-12-08 plan's machine timer, so this plan is declined and nothing in it is built.
