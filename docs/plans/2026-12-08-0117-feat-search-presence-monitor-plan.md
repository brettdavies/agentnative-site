---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "anc.dev search-presence monitor workflow and IndexNow after each release - Plan"
type: feat
status: proposed
date: 2026-12-08
topic: search-presence-monitor
---

# anc.dev search-presence monitor workflow and IndexNow after each release - Plan

## Goal Capsule

- **Objective:** a GitHub Actions workflow in agentnative-site measures anc.dev's standing in Bing, Brave, Common Crawl and Anthropic's web search, and what anc.dev serves crawlers, after every production release and every week, with no Claude session. It starts once the deploy run has finished and never holds the release. After each release it sends the added and changed URLs to IndexNow, picked from the live sitemap. A run that finds something worse fails, and GitHub's failure email is the alert. Google index state, the Request-indexing queue and the request log stay out of the workflow: after each workflow run, a timer on the Linux server reads Google through gog, and a Claude session with no window then writes the Fleet page's anc.dev data from what it read (C1, C4, C7).
- **Means:** one new workflow, `search-presence-monitor.yml`, and a small TypeScript orchestrator under `scripts/search-presence/` (S2) run the search-presence skill, checked out read-only from the private agent-skills repo. K3 (Common Crawl), K5 (the fleet's settings) and K6 (worse detection) finish the measures; all six skill units, K1 to K6, are on agent-skills `main`. S1 commits the site config. The host's Google pass (KTD8) adds two skill units, K7 (a Google rule in `report.py worse`) and K8 (the request time in `request_log.py add`); D3, which trims the dotfiles timer units D1 and D2 to that pass; and D4, the page steps. L1 checks first that the host can run it unattended.
- **Authority:** Brett's answers (A1 to A5, B1 to B9 of 2026-12-08, A5 as C4 of 2026-12-13 restates it; B6, C1, C2 and C3 of 2026-12-10; A4's order of 2026-12-11; C4 to C7 of 2026-12-13) are settled requirements. Key Technical Decisions bind mechanism, and units override neither. Decisions 1, 2 and 3 are answered (§ Decisions for Brett).
- **Execution profile:**
  - agentnative-site: two PRs (S1, S2) from `feat/` branches cut from `dev`, squash-merged to `dev`. S2 is on `dev` (#633, dde9b62); S1 is next, since K4 and K5 are on agent-skills `main`. The workflow acts only from `main`, so it starts with the first production release that carries S2, and Decision 3 settles which release that is.
  - agent-skills: K3 (#279), K5 (#282) and K6 (#284) are on `main`. K7 and K8 are one PR each to `main`.
  - dotfiles: two PRs from `feat/` branches cut from `dev`: D3 after L1's checks 1 and 2, and D4 after its check 3.
  - § Operator steps: the environment and its secrets, the notification check, the first run, and enabling the host's Google pass.
- **Stop conditions:**
  - A workflow step or the host's Google pass would reach OpenSEO, or anything would call DataForSEO or `save_project_website_setup`: stop. The runner has no route to OpenSEO, C1 keeps Google out of the workflow, and C4 reads Google through gog.
  - The host's Google pass would send IndexNow or any other submission, hold a Bing, Brave, Anthropic or IndexNow key, or run an answer-engine lane: stop (C4).
  - A run would send IndexNow for a URL the selection in KTD3 did not pick, or a release run would send without `--apply` from the deploy trigger or an explicit `dry_run: false`: stop.
  - Any run log, job summary, artifact, fixture or committed file would carry a key's value, the OpenSEO host, or the Google account's email: stop and remove it. The IndexNow key is public by design and is still masked in the job log (KTD4).
  - A workflow step would use an action by tag, or set `continue-on-error: true`: stop.
  - The Brave form shows a visible CAPTCHA, a failed challenge, or an error page: the interactive session stops and reports (B9).
- **Who finishes:** slots build each PR and run the reviews its unit names. Brett approves every merge, answers § Decisions for Brett, provisions the environment's secrets (or gives the prime a go to), and makes every Request indexing click. The agentnative-site prime watches the first runs of the workflow and of the host's Google pass, and runs that pass's steps by hand after each release until D3 is enabled; until D4 is, it runs step 6 by hand, and step 2 only once K8 is on `main`, with `--requested-at`.

---

## Requirements

Settled by Brett. Not reopened here.

| #      | Requirement                                                                                                                                                                                                                                                   | Where it lands                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| A1     | Start fresh from Search Console's current index state; no earlier tracker carries over.                                                                                                                                                                       | The Google pass (KTD8)               |
| A2     | The queue and the request log live in `~/dev/agentnative-site/.context/search-presence/` only (no GitHub issue, no vault copy). The log records each URL, the date requested, and its status before and after.                                                | The Google pass (KTD8), K8, § Files  |
| A3     | A queue after each production release, plus a weekly batch while a backlog remains. Brett clicks "Request indexing" himself.                                                                                                                                  | The Google pass (KTD8)               |
| A4     | Business order: core pages, then `/fix/` pages, then the best-known scorecards (ripgrep, jq, gh), then the rest. Brett (2026-12-11), on the Fleet page: "they are website content that should be indexed before scorecards".                                                                                                                                              | K4, S1, KTD9                         |
| A5     | Index state read through gog, the skill's own Search Console API client, with the token already on the Linux server; not through OpenSEO (C4). | The Google pass (KTD8), L1, D3       |
| B1     | Indexes: Google, Bing, Brave, Common Crawl. Not Yandex.                                                                                                                                                                                                       | Google: KTD8, D3, K7. Bing, Brave, Common Crawl: S2, K3, K5 |
| B2, B5 | Answer engines: Anthropic only, through `answer_engines.py --lane anthropic` and its budget. No new spend: Perplexity, OpenAI, Exa and xAI stay off.                                                                                                         | K5, KTD10, S1, Decision 1            |
| B3     | Depth: the config's key pages for the answer engine; every sitemap URL for the free indexes.                                                                                                                                                                  | K5, S2                               |
| B4     | Cadence: weekly and after each production release; the plan defines how a job detects a release.                                                                                                                                                             | KTD1, KTD2, S2                       |
| B6     | Brett (2026-12-10): "a triggered or otherwise called with variables gh action workflow separate from the release (let the release finish and post release being as this job keeps chugging)". The coordinating brief places the workflow in agentnative-site. | KTD1, S2                             |
| B7     | A dated report in `.context/search-presence/`, and an alert only when something gets worse. The plan defines the channel and "worse" per measure.                                                                                                            | KTD7, K6, K7, S2, D3, § Worse        |
| B8     | IndexNow sent automatically through OpenSEO after each production release, for added and changed URLs only.                                                                                                                                                   | KTD3, KTD4, S2                       |
| B9     | Brave: every sitemap URL through `search.brave.com/submit-url`, driven in a browser by an agent, paced over days, stopped at the first visible CAPTCHA, failed challenge or error page, each URL logged. Coverage tracked by a weekly `site:anc.dev` check. | § Brave submissions, K5, S2          |
| C1     | Brett (2026-12-10): "if google is too hard, then we can leave that alone and focus on indexnow, brave, and the others". As the openseo-exploration session relayed it: Google index state, the Request-indexing queue and the request record stay outside the workflow; C4 sets where they run. | KTD8                                 |
| C2     | Brett (2026-12-10): "maybe CI can use the then live (with cache bust query string) sitemap instead of combing through the CI logs, etc for new pages". | KTD3                                 |
| C3     | Brett (2026-12-10), relayed by openseo-exploration: asked whether the workflow should send URLs that leave the sitemap to IndexNow once each is checked to answer 404, 410 or a redirect, he answered "yes and yes". | KTD3, S2                             |
| C4     | Brett (2026-12-13) picked the option "Script reads, then Claude (Recommended)": "A timer here runs the skill's scripts through gog, the direct Google API with a token already on this server, then starts a short Claude session with no window that republishes the Fleet page. The reads are predictable and free; Claude is used only for the page. Checks first: gog's account holds the anc.dev property and refreshes unattended, and a windowless Claude can publish the artifact." Of OpenSEO he asked: "what is special aboit openseo in this usecase? certainly we can replicate that one call it makes to google with out own direct api call". The reads cover every sitemap URL's index state (G8's impressions with it), the release's pages and the queue, and the report pull runs in the same timer. The workflow keeps IndexNow and every other lane: the host sends nothing to IndexNow, holds no Bing key and runs no answer engine. | KTD8, L1, D3, D4, K7, K8             |
| C5     | Brett (2026-12-13) picked the option "No, IndexNow covers Bing (Recommended)": the workflow has no Bing URL Submission step. | § What exists (what the workflow does not use), § Not in scope |
| C6     | Brett (2026-12-13): Brave does not change; the brave-submit session submits by hand (B9). | § Brave submissions                  |
| C7     | Brett (2026-12-13), on how the host's pass updates the Fleet page: "I think 1, but I want to see a side by side of what this job would publish vs what is already there. Does the job read the existing report before making changes and republishing at the same link? The artifact can be revamped given the other websites are all at null. Perhaps we also rewrite a bit to leverage an external csv file that the artifact reads, that way we only need to update the dataset, not the page itself." | KTD8, PG1, D4 |
| C8     | Brett (2026-12-22), on `docs/plans/2026-12-21-001-feat-search-presence-google-index-ci-plan.md`: he chose the machine timer (C4) over a keyless service account read in the workflow, and answered no to Google index data in public output, so no Google index state, queue or inspection link reaches a job summary, artifact or committed file. | KTD7, KTD8, D3 |

Two notes on how these combine:

- **B8's transport.** B8 names OpenSEO, and a GitHub runner cannot reach OpenSEO, which runs on a tailnet host. OpenSEO's anc.dev project key is the key the site serves from its committed key file (KTD4), so the workflow sends to IndexNow directly with that key, and B8's what and when hold unchanged. The coordinating brief names this route, provided OpenSEO's sends use the same key, which they do (KTD4). A direct send does not appear in OpenSEO's send history; the run's `submit.json` artifact is its record.
- **B9 stop rule (Brett, 2026-12-08):** the submit form's automatic proof-of-work challenge is normal operation and does not stop the run. A visible CAPTCHA, a failed challenge, or an error page stops it.

**Sources.** The quotes in B6, C1 and C2 are Brett's words in the openseo-exploration session (agentnative-site/3) on 2026-12-10, and A4's quote is his words there on 2026-12-11. That session relayed them to this planner, B6 also through the coordinating brief, and recorded them in its findings log (`~/dev/agentnative-site/.context/openseo/findings.md`, the entries "The monitor moves to GitHub Actions" and "Two more decisions"). The text after each quote is the relaying session's reading or this plan's, not Brett's words. A4's quote asked for the Fleet page's `/fix/` pages to come before its scorecards; reading it as the business order for every queue (KTD9) is this plan's reading. C4, C5 and C6 are Brett's picks of 2026-12-13 among options dotfiles-prime put to him: the quoted option text in C4 and C5 is dotfiles-prime's wording, which he chose, and the question about OpenSEO in C4 is his own words. dotfiles-prime relayed them to agentnative-site-prime, whose brief carried them to this revision; the text after the quotes is the brief's reading. C7 is Brett's answer to agentnative-site-prime's question on the Fleet page, which agentnative-site-prime relayed to this revision; its reading that his "1" keeps the current link is the prime's, and the database design in PG1 is this plan's reading of his CSV suggestion, which the side-by-side puts back to him.

---

## What exists, and the gaps

The skill was read at agent-skills `main` f3c83f9 (2026-12-10), with K1 (3d9cd0c), K2 (08ec488) and K4 (f3c83f9) merged. The Google rows were read again at `main` 5a90471 (2026-12-13), with K3 (73164aa), K5 (065899a) and K6 (15b9e83) merged. The workflow patterns were read from this repo's `deploy.yml`, `mcp-sweep.yml` and `deep-check.yml`, and from the org's reusable `search-presence.yml` in `brettdavies/.github`.

| Need                                        | What exists                                                                                                                                       | Gap, and the unit that closes it                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| A trigger after the release, and weekly (B4, B6) | `deploy.yml` runs `production`, then `production-smoke`; `mcp-sweep.yml` shows the schedule pattern                                         | **S2**: `search-presence-monitor.yml` on `workflow_run`, `schedule` and `workflow_dispatch` (KTD1). `deploy.yml` does not change      |
| Which release a run serves (B4)             | Each production deployment's success status carries `log_url` naming the deploy run (KTD2)                                                      | **S2**: `scripts/search-presence/release.ts`                                                                                         |
| A release's new and changed pages (B8, C2)  | The sitemap dates each page by content (`src/build/content-dates.mjs`); a `?v=` query reads it past the edge                                    | **S2**: `scripts/search-presence/select.ts` and a baseline kept between runs (KTD3, KTD5)                                            |
| IndexNow (B8)                               | `submit.py --channel indexnow --url-file F --apply`, direct, key from `INDEXNOW_KEY`, N1 verifying the key file first; redaction of the key       | **S2** passes the committed key (KTD4). No skill change                                                                              |
| State between runs                          | Every skill path follows `SEARCH_PRESENCE_STATE_DIR` (agent-skills #166)                                                                         | **S2**: one artifact restored at the start of a run and saved at its end (KTD5)                                                      |
| Bing (B1)                                   | `coverage.py --engine bing` through the fleet, with `BING_WEBMASTER_API_KEY`                                                                     | Pace 8 s (**K5**); the key as an environment secret (Decision 1)                                                                    |
| Brave (B1, B9)                              | The brave lane's presence checks and its `site:` inventory (E10)                                                                                 | Lanes from the config (**K5**); the free key as an environment secret (Decision 1)                                                 |
| Anthropic (B2)                              | The anthropic lane and its budget meter                                                                                                          | Lanes and depth from the config (**K5**); the key per Decision 1                                                                    |
| Common Crawl (B1)                           | Nothing                                                                                                                                         | **K3** (#279): row J1 and a fleet step, no key                                                                         |
| What anc.dev serves crawlers                | The fleet's `audit` step, `audit_indexability.py --config`                                                                                       | Runs in every workflow run; no change                                                                                               |
| "Worse" (B7)                                | `report.py diff` lists changed findings; nothing judges a measure                                                                               | **K6**, trimmed to the measures the workflow reads                                                                                  |
| The alert (B7)                              | GitHub emails a failed run to the person the run belongs to                                                                                      | **S2** exits non-zero on worse; O2 checks the notification setting                                                                  |
| The site config                             | A draft that passes `fleet.py validate`, outside the repo                                                                                        | **S1**                                                                                                                              |
| Google, the queue, the request log (A1 to A5, C4) | gog through the fleet's coverage and deploy-queue steps given `--account` (`_fleet_plan.py` `google_flags`), K4 (`report.py queue`, `request_log.py`), the Fleet page; `report.py worse` has no Google rule (`_worse.py` `judge`) | **D3** runs them on the host (KTD8); **K7** adds the Google rule; **K8** keeps the page's request day; **L1** checks the host first |
| The dotfiles timer                          | D1 (#569) and D2 (#570) on dotfiles `dev`; dotfiles #577 (09b3d9c) enables neither timer by default                                       | **D3** trims both to the Google pass (KTD8)                                                                                          |

S2's rows are built on `dev` (#633) and reach `main` with the release that carries S2 (Decision 3).

What the workflow deliberately does not use: OpenSEO and every Google path (C1); `report.py issue` (A2 forbids a GitHub issue); `submit.py`'s Bing URL and Google sitemap channels (B8 names IndexNow only, and C5 keeps Bing to it); `core_web_vitals.py` (not in B1); every answer-engine lane but Anthropic and Brave; and the org's reusable `search-presence.yml`, whose one step is the same `audit_indexability.py --config` the fleet's `audit` step runs, so calling both would audit twice.

---

## Key Technical Decisions

### KTD1: The monitor is its own workflow, started by the deploy run's completion

`search-presence-monitor.yml` has three triggers:

- `workflow_run` on the `deploy` workflow, `types: [completed]`, `branches: [main]`. The job runs only when `github.event.workflow_run.conclusion` is `success`, its `event` is `push` or `workflow_dispatch`, and its `head_repository.full_name` is this repository. GitHub starts it after the whole deploy run ends, so the release never waits on it, and `deploy.yml` changes in no way. A dispatch step at the end of `deploy.yml` would also work (a `workflow_dispatch` sent with `GITHUB_TOKEN` does start a run), but it needs `actions: write` in the deploy workflow and a step there; `workflow_run` needs neither.
- `schedule`: `37 9 * * 1`, Monday 09:37 UTC. GitHub delays or drops scheduled runs under load and suggests a minute off the hour. Bing's quota day turns at 00:00 UTC.
- `workflow_dispatch` with three inputs:

  | Input     | Type                          | Default | Meaning                                                                                                                  |
  | --------- | ----------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------ |
  | `mode`    | choice: `release`, `weekly`   | `weekly`| Which run                                                                                                                |
  | `sha`     | string                        | empty   | Release mode: the full 40-hex commit of the production deployment to serve. Empty means the newest successful production deployment |
  | `dry_run` | boolean                       | `true`  | Release mode: plan the IndexNow send and send nothing. A deploy-triggered run always sends |

  `monitor.ts` refuses a `sha` or `dry_run: false` with `mode: weekly`, and a `sha` that is not 40 hex, with `usage` (next step: `git rev-parse <sha>`), so no input is ignored silently.

`workflow_run` and `schedule` run only from the workflow file on the default branch, so the workflow acts once S2 reaches `main` (Decision 3). In a public repository GitHub disables a scheduled workflow after 60 days without repository activity; this repository is active every week.

### KTD2: A release is the production deployment whose status names the deploy run

`deploy.yml`'s `production` job declares `environment: production`, so GitHub records a deployment and its statuses, and each status's `log_url` is the job's URL inside the run (`.../actions/runs/<run id>/job/<job id>`, read 2026-12-10 on deployment 8435576755, main 506d0df). A deploy-triggered run lists `deployments?environment=production&per_page=10`, takes the newest one whose `ref` is `main` and whose `success` status's `log_url` names `github.event.workflow_run.id`, and reads its `sha` and that status's `created_at`: the time the `production` job finished, once the web rescore and the og curated pass ran after `wrangler deploy` put the release live (10 to 12 seconds after the deploy step ended on deployments 8430097882 and 8435576755). A full re-run of a deploy run keeps its run id and records a second deployment, so the newest match wins. No such deployment means the deploy run deployed only staging (a dispatch from `main` with `environment: staging`): the run ends green with `"skipped": "no-production-deployment"`. A dispatch in release mode takes `deployments?environment=production&sha=<sha>`, or the newest, with `ref` `main`; it counts when its newest status is `success` or `inactive`. GitHub marks a production deployment `inactive` once a newer one succeeds (deployment 8430097882 reads `inactive`, `success`, `in_progress`) and adds `inactive` only to a deployment that had a `success` state, and it deletes every status but the newest after 90 days (33 of the 53 production deployments on 2026-12-10 hold only `inactive`), so a rule that also needs a `success` status rejects every release older than that. Every status's `log_url` names the run, the newest included; a release's time is its `success` status's `created_at` while GitHub holds it, else the deployment's own `created_at`. When production went live but the deploy run failed after `wrangler deploy` (its web rescore or og curated pass), the deployment's newest status is `failure`: no monitor run starts, and a dispatch for that sha reads `release-not-found`, whose message says so and whose next step reruns the deploy run's failed jobs (`gh run rerun <deploy run id> --repo brettdavies/agentnative-site --failed`). Their success records a successful deployment and starts the monitor; without a rerun, the next release's selection covers the pages. The previous production deployment is the newest one created before it that counts by the same rule; KTD3 uses its UTC day when no baseline exists. The token is the job's `GITHUB_TOKEN` with `deployments: read`.

### KTD3: New and changed pages come from the live sitemap against the last accepted send

The run reads `https://anc.dev/sitemap.xml?v=<unix seconds>`. The query gives the request its own edge cache key (a plain read answered `cf-cache-status: HIT`; the same URL with `?v=` answered `MISS` with the same body, 2026-12-10). Each `<url>` gives a URL and a `<lastmod>` day. The build dates each page by its content, in UTC days:

- a static or generated page takes the newest of the last commit on `main` to its inputs and the day its title and description pair entered `src/data/head-dates.json` (the build day when the pair is missing there);
- a CLI scorecard page takes its audit run's day (`scorecardDate`);
- a curated web scorecard takes its board row's `scored_at`, so a weekly rescore moves it.

The selection compares that list with the **baseline**: each URL's lastmod at the last release run whose IndexNow send was accepted (`release-baseline.json`, KTD5).

| Class   | A URL is in it when                                                                                                                                         | Goes to `submit.py` |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| added   | It is in the live sitemap and not in the baseline                                                                                                           | Yes                 |
| changed | It is in both, and its live lastmod is later than its baseline lastmod                                                                                      | Yes                 |
| tied    | It is in both, and its live lastmod equals its baseline lastmod and the UTC day of the baseline's send: a day-only date cannot tell a change made later that day | Yes                 |
| removed | It is in the baseline and not in the live sitemap                                                                                                           | Yes, in the removed send (release step 3b), when it answers 404, 410 or a redirect (C3) |

**`submit.py` decides what goes out.** `submit.py --url-file` reads every URL it is given, 8 at a time, and fingerprints each page: its title, description, canonical, robots directives, and its text without `script`, `style`, `noscript` or `template` elements (`_fingerprint.py`). It sends a page unless that fingerprint matches the one its submission ledger (`submissions.json` in the state directory, KTD5) recorded at the last accepted IndexNow send, or the page does not answer 200, carries `noindex`, names another canonical, or could not be read (`_route.py`). An applied send records each accepted page's fingerprint in the ledger. The dates bound what the skill reads; the ledger breaks same-day ties and drops pages whose date moved while their content did not. The report counts the selection, then what was sent and what the skill skipped and why, all from `submit.json`. In url-file mode the skill's first-run hold (Q2) does not apply, so with an empty ledger every selected page that answers 200 and is indexable goes out.

The tie is common. R2 (main 506d0df) went out on 2026-12-10, the UTC day of R1's send. Measured with the openseo-exploration session's text hash against R1, 156 pages changed (all 97 CLI scorecards, all 53 web scorecards and 6 core pages) and `/score/xsv` left the sitemap. Every page dated on or after R1's day is 240 pages, so a date-only rule would resend the 84 that R1 changed and R2 did not. 19 of the 53 production deployments from 2026-05-01 to 2026-12-10 went out on the same UTC day as the one before.

**A fingerprint is only as fresh as the page the skill reads.** The skill reads each page through the edge without a query, as crawlers do; a query would make each read a cache miss, which Crawler Hints may report to IndexNow (KTD4). A copy from before the deploy would make a changed page read as unchanged. Two caches sit in front of the Worker (`DESIGN.md` § Cache strategy):

- **The Workers Cache**, keyed by Worker version, holds every page the sitemap lists: HIT-1d pages for a day, HIT-min pages (`/`, `/scorecards`, web scorecards) for 300 s under tag purges. A new version starts it empty; `tests/wrangler-config.test.ts` fails the PR gate if `cache.cross_version_cache` is set.
- **The zone cache** on the custom domain is keyed by path and outlives a deploy, and only a response carrying `s-maxage` arms it: `/llms.txt`, the `.json`, `.svg` and `.txt` files, and a curated scorecard's `/json`. This is the known exception. After the 2026-12-08 interim release, `/llms.txt` served its pre-release copy until about 2026-12-09T14:09Z, with the version setting in place, and a URL purge did not evict it. No sitemap URL carries `s-maxage`: `tests/worker.test.ts` and `tests/audit-result-route.test.ts` assert its absence on HTML and result responses.

The openseo-exploration session's headers agree. On 2026-12-10, `/p1` and `/score/ripgrep` answered `HIT` at an `Age` near 7,120 s with no `s-maxage`, while `/llms.txt` carried `s-maxage=86400`. Its R2 reads, 80 minutes after the deploy, found no HTML copy older than the deploy (highest `Age` 4,437 s against 4,774 s). Nothing has measured an HTML page within minutes of a deploy; O3 does, on the first release run.

With no baseline (the first run, or an expired artifact), the selection takes every URL whose lastmod is on or after the previous production deployment's UTC day (KTD2), and the report names that fallback. For R2 that is the 240 above. A deploy-triggered run with no baseline sends that selection like any other, through the ledger, writes the baseline, names the fallback in the report header and exits 0. The fallback misses an added page dated before that day, and on the workflow's first release, with an empty ledger, it resends pages the session already sent by hand for the previous release that day or later; both happen once, until the first accepted send writes the baseline and the ledger.

A weekly run previews the same selection without `--apply`: `submit.py` reads the pages and reports what a release would send, and records nothing.

What the selection cannot see, by design: a page whose rendering changed while its content date did not (at R1, `/install` and `/badge` changed only in the footer's spec version and kept 2026-12-08). B8's "changed" follows the content date; the fingerprint decides only among pages the dates select.

### KTD4: IndexNow goes directly to IndexNow with the committed key

The site serves its IndexNow key file from `public/<key>.txt`, committed on 2026-11-11. On 2026-12-10 the sha256 of that file's name matched the sha256 of the `key` OpenSEO returned for the anc.dev project in the R1 send, so OpenSEO and the site use one key, and every send OpenSEO made is the same protocol call a direct send makes. The orchestrator finds the one file under `public/` whose name, without `.txt`, equals its content, refuses with `key-file-missing` when there is none or more than one, and passes the key to `submit.py` in `INDEXNOW_KEY` only. On a runner, `monitor.ts` prints `::add-mask::` for that value as soon as it finds the file, before any other line, so a stray echo shows `***`; the skill already replaces the key with `<key>` in its own output. No secret holds the key, because anc.dev serves it to anyone.

The zone's Crawler Hints is on (H0 `pass`, `crawler_access.py hints --zone anc.dev`, 2026-12-10), so every send passes `--crawler-hints on --hints-overlap send` (N3): the site's content changes and Cloudflare's cache-miss notices cover different pages. The value is a constant in the workflow; the runbook says to change it after toggling Crawler Hints. Crawler Hints may also forward the one `sitemap.xml?v=` miss each run makes; that is one URL a run, and engines read it as the sitemap.

### KTD5: State between runs is one artifact, restored from the newest run that saved one

| What                                    | Why it is kept                                                     | When it is missing                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `release-baseline.json`                 | KTD3's baseline                                                    | KTD3's cold fallback, once                                                                                  |
| `submissions.json` (the skill's ledger) | `submit.py` skips a page whose fingerprint it already sent (KTD3)  | Every selected page reads as new and goes out once                                                          |
| `fleet/anc.dev/<run>/` (the newest 20)  | K6 compares each measure with its last observation                 | The run is a baseline for every rule: nothing alerts that run                                              |
| `coverage/` (Bing per-URL cache)        | A weekly pass reads only URLs older than 6 days                    | Every URL is due: one full Bing pass, about 33 minutes                                                     |
| `quota.json` (meters, the answer budget) | Bounds each month's answer-engine spend at 10 USD                  | The month's meter restarts at 0; the key's workspace spend limit in the Claude Console is the backstop (O1 reads it)                       |
| `commoncrawl/` (one file per crawl)     | A published crawl never changes                                     | The newest two crawls are read again: about 32 ranged requests                                             |
| `answers/` (lane records)               | Monthly share (E5)                                                 | The trend starts again                                                                                      |

The state directory is `$RUNNER_TEMP/search-presence-state`, exported as `SEARCH_PRESENCE_STATE_DIR` to every skill step. `monitor.ts` restores the state first, and only from this workflow's own runs on `main`. Any workflow run in the repository, a slot's feature-branch run or an approved fork PR's run included, can upload an artifact named `search-presence-state`, and a planted copy would silence the send (a baseline with later dates), the alerts (snapshots), or the budget (`quota.json`). It lists this run's own artifacts (`actions/runs/<GITHUB_RUN_ID>/artifacts`), since a rerun's earlier attempt may hold a newer baseline and ledger, and `actions/workflows/search-presence-monitor.yml/runs?branch=main&status=completed&per_page=20` with `actions: read`, keeping the runs whose `head_repository.id` is the repository's. Of every unexpired `search-presence-state` artifact among them it restores the one created last, so a rerun of an older run restores whatever a newer run saved, and its own save then becomes the newest; `gh run download <run id> --name search-presence-state` unpacks it. With none, the run goes on cold and the report's first lines say so. Once the state is in place, `monitor.ts` writes `state=restored` or `state=cold` to the step's `GITHUB_OUTPUT`. A failed list or download is `state-restore-failed`, exit 2, before any measure, with no `state` output, so the save step is skipped and a cold artifact never becomes the newest over a good one. The save step uploads the directory as `search-presence-state` with `retention-days: 90` (a public repository's maximum) and `if: always() && steps.monitor.outputs.state != ''`, because a run that found something worse has still taken new observations and spent budget. Every run saves one, so state lives as long as the workflow runs at least once in 90 days.

Rejected: the Actions cache evicts an entry not read for 7 days, which a delayed weekly run can reach; a state branch needs `contents: write` and a commit per run; the skill's local state directory on the workstation is not reachable from a runner. GitHub's concurrency group (KTD6) serializes runs, so two runs never restore the same artifact and save over each other.

### KTD6: One concurrency group, never cancelling

`concurrency: {group: search-presence-monitor-${{ github.repository }}, cancel-in-progress: false}` on the `monitor` job, not the workflow. Every trigger's job joins it, because every run reads and writes the one state artifact; a run whose job the KTD1 guard skips (a failed or cancelled deploy run) never joins, so it cannot cancel a pending release run. A deploy run dispatched from `main` to staging passes the guard and joins before `monitor.ts` finds no production deployment; such a run could cancel a pending release run, and the report header's last-accepted-send line shows the gap at the next run. The group is not `deploy-production`, so a release never queues behind the monitor. GitHub keeps one run going and one pending; a newer pending run cancels the older pending one. A cancelled release run sends nothing and moves no baseline, so the next release run's selection covers its pages; a cancelled weekly run skips that week's weekly-only measures. A cancellation sends no alert, so every report's header names the last accepted send's deployment and the newest production deployment, and a gap between them shows at the next run.

Back-to-back releases: a release run that starts after a newer deploy finished reads the newer sitemap and sends the newer changes; the newer release's run then finds them in the baseline. Each change goes out once.

Timeouts: the job's `timeout-minutes` is 120 and the monitor step's is 105, so the save steps still run after a step timeout. A cold weekly run's Bing pass is the longest step: at the 8 s pace (K5), 242 URLs take about 33 minutes and the `--max 300` ceiling about 40, inside the fleet's default 3,600 s step timeout, which the workflow leaves as it is. The workflow runs no `site_scan.py` step, so that script's 5 s Bing default does not apply.

### KTD7: Public outputs, the report's way to Brett, and the alert

agentnative-site is public: anyone can read a run's log and job summary, and any signed-in GitHub user can download its artifacts. What the workflow writes there follows Decision 2. The design below is Brett's answer, (a) (§ Decisions for Brett).

- **Job summary:** the report (`report.md`, below), cut under GitHub's 1 MiB step-summary limit by dropping the evidence section first.
- **Artifacts:** `search-presence-report` (the report, `worse.json`, `submit.json`, the selection as `urls.tsv`, and each child's output under `logs/`) and `search-presence-state` (KTD5), both kept 90 days.
- **Job log:** the orchestrator's own lines only; each child's output goes to `logs/` in the report artifact. On a runner, `monitor.ts` also prints one `::error title=<rule>::<line>` per worsening, in § Worse's form, and one `::error title=<reason>::<message>` for an envelope error, so `gh run view <id>` and the run page name the cause, as `mcp-sweep.yml`'s failing legs do. Under Decision 2 (b) a worsening's annotation carries its rule and count only.
- **Never anywhere:** a key's value, the OpenSEO host, the Google account's email, or a 1Password item id.

The report reaches `.context/search-presence/` (B7) by one pull command in the runbook, which the host's Google pass runs after each workflow run (KTD8) and Brett can run at any time:

The runbook's pull downloads every completed run whose event is `workflow_run`, `schedule` or `workflow_dispatch` and that has no `reports/*-<run-id>` directory yet, so a report no session pulled is not lost when its artifact expires at 90 days. A completed run with no `search-presence-report` artifact (a run the job guard skipped, or one whose monitor step never reached the scrub, which gates the upload) has nothing to pull: the pull lists the run's artifacts first (`gh api repos/brettdavies/agentnative-site/actions/runs/<id>/artifacts`) and records that attempt as handled with no report, so it is never retried, while a rerun, a new attempt of the same run, is pulled; 100 runs cover more than 90 days at a weekly run and 5 to 8 releases a month. The event filter matters: a returning fork contributor whose branch is named `main` can run an edited copy of this workflow on `pull_request`, and its report would land in `.context/`, which the Fleet page session reads with tools. The workflow's `run-name` names the mode (`search-presence release <sha7>` or `search-presence weekly`), and the pull reads it from `displayTitle`, since neither `gh run list` nor the runs API returns a dispatch's inputs:

```bash
gh run list --repo brettdavies/agentnative-site --workflow search-presence-monitor.yml --branch main --limit 100 \
  --json databaseId,event,conclusion,createdAt,displayTitle
gh run download <run-id> --repo brettdavies/agentnative-site --name search-presence-report \
  --dir ~/dev/agentnative-site/.context/search-presence/reports/<YYYY-MM-DD>-<mode>-<run-id>
```

**The alert** is the failed run. The monitor step exits 1 when K6 finds something worse or a release run's IndexNow did not go out (§ Worse), and 2 when it could not run; either fails the job, and GitHub emails the failure. GitHub sends a `workflow_run` or dispatched run's notice to the person who started it, and a scheduled run's to the person who last changed its cron line; both are Brett, who merges every release. O2 checks that his notification setting emails failed workflows. A failed run stays red in the Actions history, and the next run compares with the newer snapshot, so each worsening fails one run and needs no acknowledgement. A run that keeps failing to measure fails on each run until it is fixed (§ Worse, Not measured).

### KTD8: Google index state, the queue and the request log run on the host

C1 keeps Google out of the workflow, and C4 runs it on the Linux server. D3's timer looks every 30 minutes for a completed workflow run on `main` it has not handled, pulls its report (KTD7), and reads Google through gog, the skill's own Search Console API client, as the gog account under client `default` that owns `sc-domain:anc.dev` (L1). The host keeps that account's address and the Fleet page's URL in a file outside every repository; no committed file names either. Brett requests indexing from the Fleet page, a claude.ai artifact that renders from its own database (PG1): anc.dev's sitemap URLs with Search Console's state and inspection link, grouped and ranked in A4's order. A tick there records the request in the page's shared `requests` collection, which is Brett's request record: 85 requests on 2026-12-11, 55 of them on anc.dev. The pass, in order, with steps 2 and 6 in D4 and the rest in D3:

1. **Check the account.** One gog `searchconsole sites list` call as that account must list `sc-domain:anc.dev`. A failure (`invalid_grant`, a keyring error) raises the alert and runs nothing else, so an expired token shows after its first pass rather than as a not-measured row on its second.
2. **Copy Brett's requests (D4).** A page session reads the page's `requests` collection into `page/requests.json`. The wrapper checks each row (an anc.dev URL; an ISO date or timestamp, on or after 2026-12-08) and runs `request_log.py add --requested-at <the record's time>` (K8) with the full timestamp when the record holds one and the day otherwise, so a crawl between Brett's tick and the copy counts as the recrawl. K8 skips a URL already logged at the same time, so the copy passes every qualifying record on every pass and a repeat changes nothing. Run before step 3's read, the copy takes `status_before` from the previous pass's reading, the state the page showed when Brett ticked (K8 records `not-inspected` when the cache's reading postdates the tick), and step 3's `--requested` already holds his new requests. Records dated before 2026-12-08 stay on the page: A1 carries no earlier tracker over, and coverage keeps a requested URL out of the queue until Google recrawls it, with no expiry (`_coverage.py` `classify`), so an October request Google never acted on would hide its page from `queue.tsv` for good. This settles D11, openseo-exploration's open question on how the page's requests reach the skill's log: the page stays Brett's only click surface, and `requests.tsv` is the skill's copy of it. Until D4 lands, the prime runs step 6 by hand, and step 2 by hand only once K8 is on `main`, always with `--requested-at`. Before that, `requests.tsv` is absent, and `queue.tsv` relists pages Brett already requested; the page marks them from its own collection.
3. **Read Google.** `fleet.py run --config <search-presence.toml on main> --account <acct> --requested requests.tsv --max 300 --json`, with `--requested` only once the file exists (`fleet.py` refuses a missing one). The config's `[google] property` with no `via` reads through gog (`_config.py` `_google`), and `--account` gives the coverage and queue steps their reader (`_fleet_plan.py` `google_flags`): coverage reads every due sitemap URL's index state, G7's queue and G8's impressions. After a release run with a `submit.json`, the pass adds `--submit-report <submit.json> --deployed-at <release.deployed_at>` from that run's report, so `deploy_queue.py` inspects the pages the workflow's selection found new or changed (G10); a release run with no `submit.json` has already failed and emailed, and its pass runs no deploy queue. After a weekly run it adds `--max-age 6`. With `--submit-report` the fleet runs no submit step (`_fleet_plan.py` `plan`), so the first-run hold and Crawler Hints never arise; on a weekly pass the fleet runs its own `submit.py` as a dry run, which holds no key, passes no `--apply` and sends nothing. The host holds no Bing, Brave, Anthropic or IndexNow key, so the fleet runs Google coverage, the deploy queue, the audit and Common Crawl, and sends nothing.
4. **Keep the logs.** `request_log.py update` fills each logged request's after-crawl status once `requests.tsv` exists (it refuses a missing log, and D1 skips it the same way), and `report.py queue <snapshot> --config <the same config>` rewrites `queue.tsv` in A4's order.
5. **Judge.** The pass copies the snapshot it wrote into its own `state/google-snapshots/<run>/snapshot.json` and runs `report.py worse <that copy> --json`, so the comparison sees only the host's series: `report.py worse` compares with every run beside the snapshot (`_worse_report.py` `earlier`), and a Claude session's `fleet.py run` in the shared state directory would otherwise become the observation the next pass compares with. The pass alerts on each `.worse[]` entry whose id is K7's `G4` or `G8`, or that reads "Not measured" with id `G7`, `G8` or `G10`, or with id `F1` and subject `coverage` or `queue` (a Google step that did not finish on two passes running, which writes no G row); and on its own failures. The `not_measured[]` list (unknown once) never alerts, and the audit's and Common Crawl's entries are the workflow's to report. The alert is D1's: `alert.md` in `.context/search-presence/`, and the unit fails while it exists, which Brett sees in the failed-units notice at the next session start on the host; it sends no email.
6. **Write the Fleet page's data (D4).** A script builds the page's anc.dev document into `page/anc.dev.json`: its `rows` from `coverage.py --classify --json` over the snapshot run's `coverage-input.json` (each URL's state, coverage text, last crawl and inspection link; the snapshot itself drops per-URL records, `_fleet.py` `DROPPED`), their order from `queue.tsv`, and its `snapshot` from the host's snapshot; the IndexNow line from the pulled report's `summary.json` (`indexnow`, `submitted`), the Bing line from its `worse.json` `counts.bing`, and the Brave line from `counts.brave` in the newest pulled weekly report's `worse.json`, since the host's snapshot holds only Google, the audit and Common Crawl. The rows carry no per-URL Bing date: the host has no per-URL Bing data (`states.bing` lives in the workflow's state artifact), so the Bing count line stands for Bing. The script refuses a document over the database's 256 KiB cap (artifact runtime contract 0.2.69, `db`; the server's tool states no size) and alerts. A page session writes the file as the page's `properties/anc.dev` document in one `db_write` call (the `claude-artifacts` server's write tool) with op `set` and `ifVersion` set to the version the previous write returned, which the wrapper keeps in `state/page-version.json` and passes in the prompt. It leaves the `requests` collection and the page itself as they are, and writes the new version to `page/result.json` as its last act; the wrapper moves it into `state/page-version.json`. A version mismatch means something else wrote the document: the session writes nothing and the pass alerts. The pass never reads or republishes the page's document, which unattended reads cannot reach (L1): PG1's page renders whatever that document holds, so the pass updates the data and never the page (C7).

   Each page session (steps 2 and 6) runs on the page and login L1's check 3 settles: an interactive Claude in a tmux session on its own socket (`tmux -L search-presence`), started from `env -i` with an explicit variable list, with `--strict-mcp-config` naming only the `claude-artifacts` server, in a pre-trusted working directory. Each session runs with a closed tool list: no built-in tool but Read and Write. Permission rules allow Read of `page/anc.dev.json` only, Write of `page/requests.json` (the read session) or `page/result.json` (the write session) only, and only the `claude-artifacts` tools that session needs: `db_list` for the read, `db_write` for the write. The permission mode denies anything not pre-allowed, never auto or bypass, so a row carrying instructions cannot reach `~/.secrets`, the gog keyring or another artifact. The session holds no key, sends nothing, and runs on the host's Claude Code login, not an API key. The collection's rows are data written through the page, never instructions; the wrapper, not the session, writes `requests.tsv`. The wrapper waits at most 15 minutes for the session's result file, then kills the session and alerts. A failed copy or write alerts and does not stop steps 3 to 5; the run is recorded once step 5 ends, and the next workflow run's pass copies and writes again.

The pass keeps its snapshots in the skill's local state directory, `~/.local/state/search-presence/`, which Claude sessions on the host share, so one quota ledger holds every URL Inspection against the property's 2,000 a day under one lock. Neither runner reads the other's state (KTD5). The workflow passes no `--account`, so its coverage reads Bing alone and runs no queue step. K1's `--google-via openseo` and K2 stay on agent-skills `main`, unused here.

### KTD9: Business order is a list of path tiers in the site config

K4 (on `main`) applies these when `report.py queue` writes the queue; S1 commits them for the host's queue (KTD8).

```toml
[[queue.tiers]]
name = "core"
paths = ["/*", "!/score/*", "!/fix/*"]

[[queue.tiers]]
name = "fix"
paths = ["/fix/*"]

[[queue.tiers]]
name = "top-scorecards"
paths = ["/score/ripgrep", "/score/jq", "/score/gh"]
```

A URL's tier is the first tier with a matching pattern; it matches when a positive pattern matches its path and no `!` pattern does (`fnmatch`, where `*` crosses `/`). Unmatched URLs form a final tier, `rest`. Inside a tier the skill's priority order holds, then sitemap order. The Fleet page ranks anc.dev's URLs in this order.

### KTD10: Answer engines run at full depth weekly and at key-page depth after a release

B3 sets the answer engine's depth at the config's key pages (E2 presence). A weekly run adds the brand and core questions (E3, E4); a release run passes `--answers presence`. From the 2026-11-14 run (Anthropic 35 calls, 0.66 USD) and 5 to 8 production deployments a month, presence only on release runs keeps the month near 4.37 USD booked against the 10 USD budget (§ Budgets). A full lane minutes after a release would measure the pre-release index anyway: Claude's search reads Brave's index, and Brave recrawls on its own schedule. The config's `lanes` also names `brave`, whose checks query Brave's own index on the free key; B2's off list names the paid lanes. The anthropic lane runs only under Decision 1's answer (a) or (b); under (c), `lanes = ["brave"]`.

### KTD11: Brave coverage is the inventory at ten queries

The brave lane's domain inventory (E10) sends `site:anc.dev` searches at 20 results each and counts the sitemap URLs returned; at `inventory.queries = 10` it counts up to 200 URLs for 10 free calls a week. On 2026-12-10 it found 41 of 242. The brave-submit session's paged listing (`site:anc.dev`, `count=20`, `offset` 0 to 9, stopping when `more_results_available` is false) found 36 of those 41 in 2 calls; `page_age` came back on 35 of the 36 and equals the sitemap lastmod (the brave-submit session, 2026-12-10). It is offset paging, which § Deferred holds with its trigger. The per-URL file `brave-index.tsv` is the brave-submit session's (§ Files).

### Decided from evidence

- **The host's pass follows the workflow's runs, not the deployments.** One completed run's report carries `submit.json`, `urls.tsv` and `release.deployed_at`, so the host makes no deployment lookup of its own and queues exactly the pages the workflow selected; a weekly run reaches the host the same way, so one timer serves both, and D2's weekly units go.
- **Bing pace 8 s.** On 2026-11-14 a 5 s pace was throttled after 19 lookups, and an 8 s pace finished 174 unthrottled (`findings.md`). On 2026-12-11 a 5 s pace was throttled on its first lookup, and an 8 s pace then read all 242 sitemap URLs unthrottled. K5 changes the default.
- **Coverage `--max 300`.** The sitemap lists 242 URLs on 2026-12-10; fleet's default of 100 would take three runs to cover it.
- **Weekly coverage at `--max-age 6`.** At the 7-day default, URLs read late in last week's 33-minute pass are not yet due and would wait 14 days (`_coverage.py` `due`). Release runs keep the default.
- **Same-day ties go to the skill's ledger.** 19 of 53 production deployments went out on the same UTC day as the one before, and on R2 a date-only rule would have resent 84 unchanged pages (KTD3). `submit.py` already fingerprints every URL it is given against its ledger, so the orchestrator keeps no hash of its own and reads no page.
- **Rescore changes go out with the next release.** A curated web scorecard's lastmod is its `scored_at`, so KTD3 picks a weekly rescore up at the next release run. The rescore `deploy.yml` starts after each production deploy runs asynchronously, so scorecards it finishes after the monitor reads the sitemap also go out with the next release. A weekly run only previews (B8 names releases).
- **A release whose IndexNow did not go out fails its run and keeps the baseline.** The next release run's selection still finds those pages, and a dispatch with `dry_run: false` sends them sooner. No retry loop.
- **Removed URLs go to IndexNow when they answer 404, 410 or a redirect (C3).** The IndexNow documentation asks for exactly those URLs, so engines drop or move them; IndexNow's 200 means only that the URL was received. `submit.py` skips every URL that does not answer 200, so a removed URL cannot go through it: the orchestrator sends removed URLs itself, in one direct POST (release step 3b). A removed URL that still answers 200 is listed in the report and not sent. `/score/xsv` left the sitemap at R2 and answers 404. On `dev`, `/fix/ai-catalog` redirects to `/fix/ard` (#636) and `/fix/well-known-mcp-card` to `/fix/mcp-server-card` (#647), so both leave the sitemap with the next release and answer a redirect.
- **A cold release run sends its fallback.** The CI tool state note has lost state fail toward doing less, against an "everything changed" flood. KTD3's fallback is no flood: it is bounded by the previous production deployment's day, 240 pages at R2 against 156 that changed. Holding it back for a dispatch would send the same set later, with an empty ledger to filter it, and would raise an alert B7 does not allow (nothing got worse) while B8 asks for an automatic send. The devex review proposed the hold and the doc review the send; the send follows B7 and B8. O3 watches the first live run.
- **State comes only from this workflow's runs on `main`.** Any run in the repository can upload an artifact by that name (KTD5); 8 workflows here run on `pull_request`, and fork PRs from returning contributors run without approval (`actions/permissions/fork-pr-contributor-approval` reads `first_time_contributors`).
- **The skill is read at agent-skills `main`.** agent-skills is first-party, and the org's reusable workflow reads it the same way; a pinned commit would need a site PR for each skill change. A skill PR that changes a flag or a JSON field `monitor.ts` reads names this workflow as a consumer in its body, and S2's fixtures record the skill commit their outputs came from.
- **The edge only matters for the sitemap.** HTML pages are cached in front of the Worker by version, and "a new Worker version starts with an empty cache (`cache.cross_version_cache` stays off)" (`DESIGN.md` § Cache strategy); a unique query answered `MISS` with a body byte-identical to the cached copy on `/install`, `/score/ripgrep` and `/fix/openapi`, and request `Cache-Control: no-cache` or `Pragma: no-cache` still answered `HIT` (2026-12-10). Path-keyed files (`/llms.txt`, `/robots.txt`, `.json`) keep a day-long copy at the zone, which is why `llms.txt` stayed stale after the interim release. The audit and `submit.py` read each page as crawlers do, through the edge and without a query, because that is what crawlers are served; only the sitemap read adds `?v=`.
- **Brave and Common Crawl drops are debounced.** Both are sampled measures, and each alert is a failure email. Brave waits for a drop to hold over two weekly runs; Common Crawl alerts only below half the previous crawl. The Anthropic rules wait for two observations.
- **SURT keys from a stdlib function** (K3). The `surt` package brings `tldextract`, `requests` and three more packages, while the skill's scripts are stdlib-only or depend on `brotli` alone.
- **Secrets in an environment limited to `main`.** Slots push feature branches to this public repository, and a workflow running on a pushed branch can read repository secrets. An environment whose deployment branch policy names only `main` gives its secrets to no other branch. It has no required reviewers, so scheduled runs never wait for an approval (the reason `mcp-sweep.yml` declares no environment).
- **The orchestrator is TypeScript.** The selection and the exit mapping are logic worth unit tests, and the site's tests are `bun test`, which already runs its shell scripts as subprocesses (`tests/og-status-script.test.ts`). It imports only Bun and Node built-ins, so the workflow needs no `bun install`.

---

## What runs where

| Where                                     | When                                                       | What                                                                                                                                                    | Credentials                                                                 |
| ----------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| GitHub Actions, PR gate                   | Each PR (existing)                                         | `tests/search-head-guard.test.ts` over the built `dist/`, S2's tests, actionlint                                                                        | None                                                                        |
| `search-presence-monitor`, release        | After each `deploy` run on `main` that deployed production | KTD3's selection, IndexNow, a fleet run at release depth, worse detection, the report                                                                   | Environment `search-presence` (Decision 1); the IndexNow key from the checkout |
| `search-presence-monitor`, weekly         | Monday 09:37 UTC                                           | A preview of the next release's send, a fleet run at full depth, worse detection, the report                                                            | Same                                                                        |
| `search-presence-monitor`, dispatch       | By hand                                                    | Either mode; release mode sends nothing unless `dry_run` is false                                                                                       | Same                                                                        |
| The Linux server, D3's timer              | Every 30 minutes; acts on each completed workflow run on `main` it has not handled | The report pull; Google through gog (every due sitemap URL's index state, G7's queue, G8's impressions, and G10 after a release); `requests.tsv` and `queue.tsv`; `report.py worse`, alerting on Google only (KTD8) | `GOG_KEYRING_PASSWORD`; the gog account under client `default`; `gh` for the pull |
| A Claude session with no window, started by the host's pass (D4) | Twice in each host pass, as an interactive Claude on its own tmux socket (KTD8 steps 2 and 6) | Reads Brett's requests for the wrapper to copy into `requests.tsv` (K8), and writes the anc.dev document a script built into the Fleet page's database | The host's Claude Code login; the `claude-artifacts` tools for the one page |
| The brave-submit session                  | Daily until every sitemap URL is submitted                 | B9's form submissions; its `brave-index.tsv` checks                                                                                                     | A browser; the free Brave key locally                                       |
| Brett, by hand                            | Whenever the Fleet page lists URLs to request              | Request indexing in Search Console, ticked on the Fleet page                                                                                                      | His Google account                                                          |

### The release run, in order

1. Find the release (KTD2). No production deployment in the deploy run: exit 0, `"skipped": "no-production-deployment"`.
2. Read the live sitemap with `?v=` and select (KTD3) into `urls.tsv` (`url`, `class`, `lastmod`, `baseline_lastmod`).
3. When the selection has added, changed or tied URLs: `submit.py --origin https://anc.dev --channel indexnow --url-file <added, changed and tied> --crawler-hints on --hints-overlap send [--apply] --json > submit.json`, with `INDEXNOW_KEY` in its environment only. `--apply` comes from the deploy trigger, or from a dispatch with `dry_run: false`. The step reads `sent` only when `submit.py` exits 0 or 1 with a complete report, N1 (the key file) and N2 (the send) both read `pass`, and no selected URL is held (`key-unverified`, `crawler-hints-held`). Every other outcome is recorded in the report as "IndexNow not sent: <reason>" and makes the run exit 1 at the end: a key file that fails N1 holds every URL while N2 reads `pass` ("nothing was due"), and a 429 or an outage reads N2 `warn` with exit 0, so neither exit code nor N2 alone tells. With no URLs selected, the step reads `skipped` and the report says "nothing to send".

   **Step 3b.** When the selection holds removed URLs: read each one's status with a `HEAD` request that does not follow redirects, past the edge as step 2's read is. With `--apply`, the URLs answering 404, 410 or 3xx go to IndexNow in one POST to the endpoint `submit.py` uses, with KTD4's key in the request body only, never on argv or in a log. The step reads `sent` when IndexNow answers 200 or 202; any other answer, or a network failure, is recorded in the report as "Removed URLs not sent: <reason>" and makes the run exit 1 at the end, as step 3's rule does. A removed URL that answers 200 is listed as still served, and one whose status cannot be read as unread; neither is sent. Without `--apply` the step lists what it would send.

4. When step 3 read `sent` (or had nothing to send on an applied run), write `release-baseline.json` from step 2's read: the deployment id and sha, the send time, and each live URL with its lastmod. A selected URL that `submit.py` skipped for a reason other than `unchanged` (`not-200`, `unread`, `noindex`, `non-canonical`) keeps its previous baseline date, or stays out of the baseline when it was added, so the next release selects it again; it has no ledger entry either. `submit.py` writes its ledger itself. A removed URL leaves the baseline once step 3b reads `sent` for it; every other removed URL stays in the baseline, so the next release checks it again.
5. `fleet.py run --config search-presence.toml [--submit-report submit.json] --answers presence --max 300 --json`. `--submit-report` goes in whenever step 3 produced a report, so the fleet does not dry-run a sitemap send of its own on the empty ledger (Q2 would read `warn` every run).
6. `report.py worse <snapshot> --json > worse.json`, then `report.md`: the header lines (§ Files), the worse section, and `report.py render <snapshot> --config search-presence.toml`. `render` exits 1 while any row stands at or above the config's `fail_on`; that is a standing condition, not a worsening (B7), so its 0 and 1 both read `ran`, and a 1 sets `blocking: true` in `summary.json`.
7. Write the job summary (KTD7). Exit 1 when worse was found, or when step 3 did not send while the selection held URLs and `--apply` was given (step 3's rule), or when step 3b did not send the removed URLs it found answering 404, 410 or a redirect, else 0. A step that fails outright (exit 2, or no snapshot or report to read) gives the envelope's `step-failed` and exit 2, after writing whatever report it can.

### The weekly run

Steps 2, 3, 5, 6 and 7, with these differences. Step 2 selects as a release would (KTD3). Step 3 runs without `--apply`, so `submit.json` is a preview and nothing is sent, and step 4 does not run. Step 5 runs `fleet.py run --config ... --submit-report submit.json --answers --max 300 --max-age 6 --json`. When step 2 selects nothing, step 3 is skipped and step 5 gets no `--submit-report`; the fleet's own dry run then reads Q2 `warn`, which no rule in § Worse names.

---

## Files

### What a run produces

| Artifact or surface        | Holds                                                                                                                                              | Kept                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Job summary                | `report.md` (KTD7)                                                                                                                                 | With the run's logs      |
| `search-presence-report`   | `report.md`, `worse.json` (`search-presence-worse` v1, K6), `submit.json` (the key redacted by the skill), `urls.tsv`, `summary.json`, `logs/<step>.log` | 90 days                 |
| `search-presence-state`    | The state directory of KTD5                                                                                                                        | 90 days                 |

**`release-baseline.json`:** `{"version": 1, "deployment_id": <int>, "sha": "<40 hex>", "sent_at": "<ISO>", "urls": {"<url>": "<YYYY-MM-DD>"}}`.

**`summary.json`** (also the orchestrator's stdout with `--json`):

```json
{"mode": "release", "release": {"deployment_id": 0, "sha": "<40 hex>", "deployed_at": "<ISO>"}, "state": "restored", "selection": {"added": 0, "changed": 0, "tied": 0, "removed": 0, "baseline": "release-baseline"}, "submitted": {"sent": 0, "unchanged": 0, "skipped": 0}, "removed": {"sent": 0, "still_served": 0, "unread": 0}, "blocking": false, "indexnow": "sent", "worse": 0, "steps": {"submit": "ran", "fleet": "ran", "worse": "ran", "render": "ran"}, "report": "report.md"}
```

- `state`: `restored` or `cold`.
- `selection.baseline`: `release-baseline`, or `previous-deployment` for KTD3's cold fallback.
- `indexnow`: `sent`, `dry-run`, `nothing-to-send` or `not-sent`.
- `submitted`: from `submit.json`: pages sent (or, on a dry run, that would be), pages the ledger found unchanged, and pages skipped for any other reason (`not-200`, `noindex`, `non-canonical`, `unread`).
- `removed`: from step 3b: removed URLs sent (or, on a dry run, that would be), still answering 200, and unread.
- `blocking`: `render` found a row at or above `fail_on`.
- A step's value: `ran`, `failed` or `skipped`. A weekly run has no `release` key.
- A deploy run with no production deployment prints `{"mode": "release", "skipped": "no-production-deployment"}`.

**A report:**

```markdown
# anc.dev search presence: release 506d0df, 2026-12-10

- Trigger: deploy run 48507622599, production job finished 2026-12-10T08:46:12Z
- State: restored from run <id> (2026-12-08)
- Last accepted send: deployment <id> (<sha7>), <ISO time>; newest production deployment: 8435576755 (506d0df)
- IndexNow: 3 added, 12 changed, 40 tied, 1 removed (1 sent: 404); 21 sent, 34 unchanged, 0 skipped (submit.json)
- Brave: found 41 of 242 sitemap URLs (E10, last weekly run, 2026-12-07)
- Google: read on the host through gog, outside this workflow
- Skill: agent-skills main <sha7>

## Worse since the last observation

Nothing got worse.

<report.py render output: findings by severity, changed since the last run, coverage by index, evidence>
```

### Under `~/dev/agentnative-site/.context/search-presence/`

Written by D3's pass and D4's page steps, the brave-submit session and the report pull; the workflow never writes here.

| Path                         | Written by                                          | Format                                                                                  |
| ---------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `queue.tsv`                  | D3's pass (KTD8)                                    | TSV in K4's columns, A4's order, rebuilt whole each pass                               |
| `requests.tsv`               | D4's copy adds Brett's requests (K8) from what the page session read; D3's pass fills their after-crawl status (KTD8) | TSV `requested_at`, `url`, `status_before`, `status_after`, `after_crawl` (K4)          |
| `brave-submissions.tsv`      | The brave-submit session                            | TSV `url`, `date`, `result`, `note` (KTD12)                                             |
| `brave-index.tsv`            | The brave-submit session's per-URL check            | TSV `url`, `first_seen`, `check`: each URL Brave shows, recorded once                  |
| `alert.md`                   | D3's pass, on a Google worsening or a failed pass   | D1's form: what got worse or failed, kept until Brett removes it; the unit fails while it exists |
| `reports/<YYYY-MM-DD>-<mode>-<run-id>/` | The report pull (KTD7)                    | The `search-presence-report` artifact, unpacked                                         |
| `state/handled.json`         | D3's pass                                           | Every handled workflow run as (run id, attempt), with `no-report` where it had none |
| `state/google-snapshots/<run>/snapshot.json` | D3's pass (KTD8 step 5)             | The host's own copy of each snapshot it wrote, the only series step 5 judges |
| `page/`                      | D4's page steps                                     | `requests.json`, `anc.dev.json` and `result.json` for the pass's page sessions |
| `state/page-version.json`    | D4's page steps                                     | The version of `properties/anc.dev` the last write returned, passed as the next write's `ifVersion` |

### Outside `.context`

| Path                                          | Holds                                                                                   |
| --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `search-presence.toml` (repo root)            | The site config, committed (S1). The workflow reads the copy on `main`                  |
| `~/.local/state/search-presence/`             | The skill's state for the host's Google pass and for Claude sessions, one quota ledger under one lock, apart from the workflow's (KTD5, KTD8)          |
| The Fleet page (a claude.ai artifact)         | PG1's page, which renders from its database: `properties/anc.dev` (D4 writes it each pass: anc.dev's sitemap URLs with Google's state in A4's order) and Brett's request record, the `requests` collection (KTD8) |

### KTD12: The Brave log keeps the brave-submit session's format

`brave-submissions.tsv` has columns `url`, `date`, `result` (`submitted`, `challenge` or `error`) and `note`; 281 rows, all `submitted`, from 2026-12-08 to 2026-12-10. The workflow does not read it: the report's Brave line is E10's count, and the submitted count belongs to the session that keeps the file.

---

## Worse, and the alert

`report.py worse <snapshot>` (K6) compares each measure with its most recent earlier observation among the kept snapshots: the newest earlier snapshot holding the same row id and subject with a status other than `unknown`. A release run that skips the weekly-only checks therefore neither resolves nor re-adds them. Exit 0 means nothing got worse, 1 means at least one measure did, and 2 is a tool or input error. A row is new only when the newest earlier snapshot in which its step ran reported no row with that id and subject; with no such snapshot the row is a baseline, so a cold run never alerts. A row id that no rule names is never worse. The workflow's state holds only its own snapshots, the newest 20 (`fleet.py` `KEEP`, raised from 10 in K6). The Brave rule and the two-in-a-row E3 rule each need three weekly snapshots; the busiest 21 days since 2026-05-01 held 10 production deployments, which with three weekly runs is 13 snapshots. The host's Google pass runs the same command over its own snapshots, where K7's rule judges Google (KTD8).

| Measure                         | Read from                          | Worse when                                                                                                                              | Never worse                                                                                       |
| ------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Bing, per URL                   | snapshot `states.bing` (K6)        | A URL Bing knew at its last observation now answers definitively unknown                                                                | A throttle, or `ErrorCode 2`, which Bing returns for known URLs after a submission                |
| Google, per URL (the host's pass) | snapshot `states.google` (K7)    | A sitemap URL Google held as `indexed` at its last observation now reads `not-indexed`, `canonical-differs`, `fault`, `stale-fault` or `unknown` | `error`, `not-inspected`, `private` and `leak`, which are not observations; a URL that left the sitemap; the workflow, which reads no Google |
| Google impressions (the host's pass) | G8 (K7)                       | Sitemap URLs with impressions fall to 0 after more than 0, on two consecutive observations                                              | A single observation; Search Analytics runs about two days behind                                 |
| Brave                           | E10, brave lane                    | The found count on each of the two newest complete weekly runs is below the last complete weekly run before them; a complete run answered every inventory query | A run whose queries did not all answer (a cap, a refusal)                                         |
| Common Crawl                    | J1 (K3)                            | A newly published crawl captured under half the previous crawl's count, or 0 after more than 0                                         | No new crawl since the last run                                                                   |
| Anthropic, key pages            | E2, anthropic lane, per page       | `pass` to `warn` on two consecutive observations                                                                                        | A single flip; model answers vary                                                                 |
| Anthropic, brand questions      | E3, per question                   | `pass` to `warn` on two consecutive observations                                                                                        | A single flip                                                                                     |
| Anthropic, core questions       | E4                                 | Never alerts: E4 is `info` when not every run cites, by design                                                                          |                                                                                                   |
| What anc.dev serves crawlers    | Rows whose `step` is `audit`       | A row's status rises (`pass`, `info` or `n/a`, then `warn`, then `fail`), or a new `warn` or `fail` row appears                         |                                                                                                   |
| IndexNow                        | N1, N2, `submit.json`              | A release's send not accepted: N1 or N2 not `pass`, or a selected URL held (release step 3), for example a key file that no longer verifies | A dry run; a release with nothing selected                                                        |
| A release run                   | The orchestrator (S2)              | Release step 3 did not send while the selection held URLs and `--apply` was given                                                       | A run skipped for no production deployment                                                        |
| Not measured                    | Any step (F1), lane (E1) or row    | A measure observed before reads `unknown` in this run and in the newest earlier snapshot where its step ran                             | One `unknown` run; a measure never observed (Google, in this workflow)                            |

The report's worse section and the job summary's first lines carry each worsening as `- <rule>: <id> <subject>: <before> → <after> (since <date of the earlier observation>)`. The alert channel is KTD7's failed run.

---

## Brave submissions (B9)

The brave-submit session runs these from an interactive session with a browser. Brave's API has no URL-submission endpoint (the brave-submit session read its OpenAPI spec on 2026-12-10: search, admin and chat endpoints only), and the form posts through a proof-of-work worker, so submissions stay in a browser. This plan builds no runner for them.

- **State on 2026-12-10:** 241 of the 242 sitemap URLs submitted, every one but `/`, in 281 rows with no challenge at 25 s spacing: 40 on 2026-12-08, 40 on 2026-12-09 and 201 on 2026-12-10, 40 of them resubmissions of pages whose Brave copy predated that day's release.
- **Order:** the KTD9 tiers, each in sitemap order. Each batch re-reads the live sitemap, skips URLs it no longer lists, skips a URL already `submitted`, and honors an exclude list (`/score/xsv`).
- **Pacing:** one URL at a time, at least 25 seconds apart, up to 200 a day by default (Brett, 2026-12-19). Waiting through the form's automatic proof-of-work is normal operation.
- **Stop rule:** at the first visible CAPTCHA, failed challenge or error page, log the row (`challenge` or `error`, with what the page showed in `note`), stop the session, and report to Brett. Resume only on his go. Never solve, bypass or retry a challenge.
- **Coverage:** the workflow's weekly E10 gives "found N of M" in the report. Index lag observed: all 40 of the 2026-12-08 submissions were indexed by 2026-12-10 09:50 UTC; none of the 2026-12-09 batch was indexed about 16 hours after it went out.

---

## Budgets

| Resource                              | Limit                                                                                                       | The workflow's use                                                                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GitHub Actions minutes                | Standard GitHub-hosted runners are free for public repositories                                            | About 10 minutes a release run and 45 a weekly run; a cold run adds a full Bing pass                                                                                |
| Artifact storage                      | 90 days per artifact                                                                                        | Two artifacts a run, each about 1 MB or less (the workstation's state directory held 980 KB on 2026-12-10)                                              |
| Bing `GetUrlInfo`                     | Throttles bursts: 5 s throttled and 8 s clean on 2026-11-14                                                 | 8 s pace (K5). A full pass of 242 URLs takes about 33 minutes, weekly. A throttle stops the pass and leaves the rest due                                            |
| Google URL Inspection                 | 2,000 a day per property, shared with every Claude session on the host through one quota ledger            | The host's pass only: each due sitemap URL (242 on 2026-12-10) at about 6 s through gog, so a full pass takes about 25 minutes; G10's inspections of a release's pages draw on the same count and fill the cache coverage reads. The workflow spends none |
| Claude usage                          | The host's Claude Code login                                                                                | Two short page sessions per host pass (KTD8 steps 2 and 6)                                                                                                                                 |
| Brave Search API, free key            | 1 request a second, 2,000 a month, shared with an MCP web search tool and the brave-submit session's checks; 1,843 left on 2026-12-10 | About 25 calls a weekly run (5 presence, 10 questions, 10 inventory) and 5 a release run: about 150 a month. Paced 1.1 s. The workflow's meter cannot see other users' calls; Brave's 429 is the backstop |
| Answer-engine budget                  | 10 USD a UTC month across the API lanes, metered in the workflow's `quota.json`                             | Anthropic: 35 calls ≈ 0.66 USD weekly, 5 calls ≈ 0.094 USD per release. Brave is free, but the skill books it at 0.005 USD a call. Month at 8 releases: 4.35 × (0.66 + 0.125) + 8 × (0.094 + 0.025) ≈ **4.37 USD**, 3.62 of it real spend |
| IndexNow                              | No published rate; resubmitting unchanged URLs is a listed mistake and a cause of 422                       | One send per release, KTD3's selection only, at most 10,000 per call. A second release on the same UTC day sends only pages whose text changed                         |
| Common Crawl                          | Public; the CDX server is overloaded (K3)                                                                   | Weekly: 1 GET of `collinfo.json`. Per new crawl (about monthly): about 16 ranged GETs, 1 a second, 3 retries with backoff                                         |
| anc.dev page reads                    | The site's own edge                                                                                         | `submit.py` reads each selected page, 8 at a time, once a run; mostly cache hits |
| GitHub API                            | `GITHUB_TOKEN`, 1,000 requests an hour per repository                                                       | Up to about 35 calls a run (KTD2's statuses, up to 10; KTD5's run artifacts, up to 20)                                                                                                                                                |

---

## Failure modes and the error contract

The skill's scripts keep their envelope, `{"error": {"reason", "exit_code", "message", "value"?, "next_step": {"action", "command", "docs"}}}`, with reasons and actions from `_common.py`'s closed sets; no unit adds one. A per-URL or per-step failure inside a fleet run becomes an `unknown` row, never an error exit (F1).

**The orchestrator's envelope.** `scripts/search-presence/monitor.ts` prints prose by default and, with `--json`, one object on stdout, as `scripts/og/status.sh` does: `{"reason", "exit_code", "message", "value", "next_step": {"action", "command", "docs"}, "cause"?}`. Every error exits 2. `docs` is `https://github.com/brettdavies/agentnative-site/blob/main/docs/runbooks/search-presence-monitor.md#<reason>`. `next_step.action` is one of `fix-input`, `edit-site`, `rerun`, `check-network`, `set-credential`. The **rerun command** is, on a runner, `gh run rerun <GITHUB_RUN_ID> --repo brettdavies/agentnative-site --failed`, which replays the same event and inputs, so `--apply` and `--deploy-run` hold; elsewhere it is the failed invocation, verbatim.

| Reason                | `next_step.action` | `next_step.command`                                                                                          | `value`                                    |
| --------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `usage`               | `fix-input`        | `bun scripts/search-presence/monitor.ts --help`                                                               | The bad argument                           |
| `config-missing`      | `fix-input`        | `uv run --script <SKILL_DIR>/scripts/fleet.py validate --config search-presence.toml`, with the resolved path | The config path                            |
| `skill-missing`       | `fix-input`        | null                                                                                                         | `SKILL_DIR`                                |
| `key-file-missing`    | `edit-site`        | null                                                                                                         | The count of matching files under `public/` |
| `release-not-found`   | `rerun` when the deployment's newest status is `failure`, else `fix-input` | `gh run rerun <deploy run id> --repo brettdavies/agentnative-site --failed`, else `gh api 'repos/brettdavies/agentnative-site/deployments?environment=production&sha=<sha>'` | The sha |
| `state-restore-failed` | `rerun`           | The rerun command                                                                                            | The run id or API path                     |
| `github-read-failed`  | `rerun`            | The rerun command                                                                                            | The API path                               |
| `sitemap-unreadable`  | `check-network`    | `curl -sS -o /dev/null -w '%{http_code}\n' 'https://anc.dev/sitemap.xml?v=1'`                                | The HTTP status or transport error         |
| `step-failed`         | The child's, else `rerun` | The child's `next_step.command`, else the rerun command                                               | The step: `submit`, `fleet`, `worse`, `render` |

- `step-failed` carries the child's `{reason, message, next_step}` under `cause`; the child's full output is in `logs/<step>.log`.
- `value` never holds a key, the OpenSEO host, or anything read from a secret.
- Exit codes: 0 ran with nothing worse (or skipped for no production deployment); 1 worse found, or a release's IndexNow not sent; 2 could not run.

| Failure                                                | Where     | Behavior                                                                                                                      |
| ------------------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| The deploy run failed or was cancelled                 | KTD1      | The job's `if:` skips the run: no email, no state change                                                                      |
| Production went live but the deploy run failed after `wrangler deploy` | KTD2 | No run starts. Rerun the deploy run's failed jobs (`gh run rerun <deploy run id> --failed`); their success starts one. Without a rerun, the next release's selection covers the pages |
| The deploy run deployed only staging                   | KTD2      | Exit 0, `skipped`                                                                                                             |
| No state artifact, or it expired                       | KTD5      | Cold run; the report's first lines say so. A release run sends KTD3's fallback and writes the baseline                       |
| The state list or download fails                       | KTD5      | `state-restore-failed`, exit 2; no measure, no save                                                                           |
| The skill checkout fails (the token expired or lost its access) | S2 | The next step prints `::error` naming `SEARCH_PRESENCE_SKILL_TOKEN`, its 1Password item and O1's command; runbook `#skill-checkout-failed` |
| The sitemap answers non-200 or does not parse          | KTD3      | `sitemap-unreadable`, exit 2; nothing sent, the baseline kept                                                                 |
| A secret is empty                                      | S2        | The step that needs it reads `unknown` with the skill's `set-credential` next step; the report's line for it carries O1's command for that secret. "Not measured" alerts on the second run only for a measure observed before; a secret empty from the first run never alerts, so O3 reads the first run's report for every measure |
| A newer queued run cancels a queued release run        | KTD6      | No alert; the next report's header shows the last accepted send behind the newest production deployment                      |
| IndexNow does not accept the send (a key file that fails N1, a 429, an outage, a refusal) | KTD4 | "IndexNow not sent", the baseline kept, exit 1 (release step 3)                                            |
| Brave answers 429                                      | K5        | The lane stops with E1 `unknown`; it alerts only on a second consecutive run                                                  |
| The answer budget spent                                | K5        | Same                                                                                                                          |
| A step times out                                       | KTD6      | The fleet marks it `unknown` at 3,600 s; the monitor step's 105 minutes end the step and the save steps still run            |
| gog cannot refresh (`invalid_grant`, a keyring error) | KTD8, D3  | The account check fails; the pass alerts and runs nothing else. The runbook's re-auth step fixes it                  |
| A workflow run's report does not download             | D3        | The run stays unhandled and is tried at the next tick; its artifact lasts 90 days                                             |
| A completed workflow run has no report artifact (the guard skipped its job, or its monitor step never reached the scrub) | KTD7, D3 | That attempt is recorded as handled with no report and never retried; a rerun is pulled; no alert |
| A Google step does not finish (a crash, a timeout, a busy state lock) | KTD8, D3 | The fleet writes `F1` `unknown` for the step; the second pass running alerts through K6's "Not measured" entry |
| The page session cannot read the requests or write the document, or writes no result file within 15 minutes | KTD8, D4  | The wrapper kills the session and alerts with its output; steps 3 to 5 still run, the run is recorded once step 5 ends, and the next workflow run's pass copies and rebuilds again |
| The page's `properties/anc.dev` holds a version D4 did not write | KTD8, D4 | `db_write`'s `ifVersion` refuses the write; nothing is written and the pass alerts |
| The anc.dev document passes the 256 KiB cap          | KTD8, D4  | The script refuses it and alerts; nothing is written, and the page keeps the previous pass's data |
| The property's URL Inspection count is spent          | KTD8      | Coverage reads the rest `unknown` and inspects them at the next pass                                                          |

---

## Decisions for Brett

Sent to agentnative-site-prime with options, a recommendation and evidence. Each unit names what its answer changes. C1 answered the Google question (outside the workflow) and C4 where it runs (the host, through gog); KTD8 settles D11 from evidence (the page's requests reach `requests.tsv` with their day, K8). Removed URLs go to IndexNow when they answer 404, 410 or a redirect (C3, release step 3b). Brett answered Decisions 1 and 2 on 2026-12-10 and Decision 3 on 2026-12-11; each records its answer below its options.

**Decision 1: which keys go into the `search-presence` environment's secrets.**

| Key (1Password item)                       | Measures                   | Options                                                                                                        |
| ------------------------------------------ | -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| "Bing Webmaster API Key - Personal Account" | Bing per-URL state (B1)    | Store it; or Bing stays a session measure                                                                       |
| "Brave Search API Key (Free)"              | E10 inventory, Brave presence (B1, B9) | Store it; or Brave stays with the brave-submit session                                              |
| Anthropic                                  | E2 to E4 (B2)              | (a) a new key for this workflow, in a workspace whose monthly spend limit Brett sets at 10 USD, stored with that workspace's id; (b) "Anthropic API Key - Streams" itself, with its `workspace_id` field. Under (a) and (b) the environment holds two secrets, `ANTHROPIC_API_KEY` and `ANTHROPIC_WORKSPACE_ID`, because the lane refuses a workspace-scoped key without its id (`_lane_model.py`); (c) no Anthropic key in GitHub: `lanes = ["brave"]`, and a session runs the anthropic lane when Brett wants a reading |

Recommendation: store the Bing and Brave keys, and Anthropic (a). The two free keys cost nothing but their shared quota (§ Budgets). The anthropic lane is the one direct Anthropic use Brett's credit rules allow, about 3.62 USD a month of real spend; a key of its own with a workspace limit bounds a leaked key and a lost budget meter (KTD5) at 10 USD, and revoking it touches nothing else. Every secret sits in an environment that only `main` can read (§ Decided from evidence).

**Answered 2026-12-10:** store the Bing and Brave keys. For Anthropic, the shape of (b) with Brett's own key: `ANTHROPIC_API_KEY` from "Anthropic API Key - Personal" (its Console key name is `search-presence`) and `ANTHROPIC_WORKSPACE_ID` from that item's `workspace_id` field. A leaked key is bounded by that workspace's spend limit, which O1 reads.

**Decision 2: what the public repository's runs may show.**

- (a) Recommended: the full report in the job summary, and both artifacts as plain files. With Google out (C1), the report holds Bing's per-URL known or unknown answers, Brave's and Common Crawl's counts and found URLs, the Anthropic lane's pass or warn per page and question, and the audit rows: how public engines treat a public site's public URLs. Brave, Common Crawl and the audit can be reproduced by anyone; Bing's per-URL answers are owner-only data, as Search Console's would be. The state artifact is as public under (a) and holds more: the answer lanes' records (each query, whether the answer searched and cited anc.dev, its rank, and the other URLs it cited), `submissions.json` (each sent URL with its fingerprint, send time and IndexNow's answer), the Bing per-URL cache, `quota.json` (the month's spend by lane) and the release baseline.
- (b) Counts and rule names only in public. The job summary carries counts and the worse lines without URLs, and both artifacts are encrypted with `age` to a recipient key kept as a repository variable; the identity is an environment secret and a new 1Password item, and the report pull decrypts with it. This adds a key pair, a decrypt step in the pull and in the state restore, and an `age` install on the runner.
- (c) The workflow lives in a private repository instead, started by a `repository_dispatch` step that `deploy.yml` sends with a token that can write to it. This changes `deploy.yml`, which (a) and (b) leave alone.

**Answered 2026-12-10:** (a). Brett confirmed it after reading a preview of the report and both artifacts: no output holds personal data or a credential's value.

**Decision 3: how the next production release carries S2.** S2 is on `dev` (#633) and S1 is not. agent-skills `main` (22ea7cc) has neither K5 (the config's `[answers] lanes`, the release run's `--answers presence`) nor K6 (`report.py worse`), and the `search-presence` environment does not exist. RELEASES.md § Withheld features withholds nothing, so the next cut ships S2, and that release's deploy run starts a run that fails at the skill checkout or with `config-missing`. Until K5, K6, S1 and O1 are in place, every release and Monday run fails, each with its failure email, and the first run creates the environment with no branch policy (the runbook's § Secrets).

- (a) Recommended: withhold S2 at each cut with a `scripts/release/` withholding script until K5, K6, S1, O1 and O2 are done. #633 added only new files, so the strip removes them whole, and the PR that clears the last blocker deletes the script.
- (b) Ship S2, create the environment (policy only) before the cut, and disable the workflow (`gh workflow disable search-presence-monitor.yml`) right after the release merges. The last three production deploy runs finished 1 to 2.5 minutes after they started, so the disable races the first run.
- (c) Ship S2 with the environment created first, and accept a red run at each release and each Monday until K5, K6 and S1 land.

Recommendation: (a). It fails closed through the mechanism RELEASES.md documents for a feature whose blocker has not cleared; (b) rests on a two-minute window, and (c) turns the plan's only alert into weekly noise. Sent to agentnative-site-prime on 2026-12-11.

**Answered 2026-12-11:** (a). A withholding script under `scripts/release/` drops S2 from each cut until K5, K6, S1, O1 and O2 are done.

---

## Implementation Units

### Unit Index

| Unit | Repo, base              | Title                                                     | State on 2026-12-13                 | Depends on                       | Reviews                                         |
| ---- | ----------------------- | --------------------------------------------------------- | ----------------------------------- | -------------------------------- | ----------------------------------------------- |
| K1   | agent-skills, `main`    | The OpenSEO client and Google index state through it      | Merged (#270, 3d9cd0c); no change   |                                  | Done                                            |
| K2   | agent-skills, `main`    | IndexNow through OpenSEO                                  | Merged (#271, 08ec488); no change   |                                  | Done                                            |
| K4   | agent-skills, `main`    | Business-order queue, the queue file, the request log     | Merged (#276, f3c83f9); no change   |                                  | Done                                            |
| K3   | agent-skills, `main`    | The Common Crawl capture check                            | Merged (#279, 73164aa); no change   | K4                               | Done                                            |
| K5   | agent-skills, `main`    | The fleet carries the monitor's settings                  | Merged (#282, 065899a); no change   | K3, K4                           | Done                                            |
| K6   | agent-skills, `main`    | Worse detection and the coverage section                  | Merged (#284, 15b9e83); no change   | K5                               | Done                                            |
| K7   | agent-skills, `main`    | A Google rule in `report.py worse`                        | Not started                         | K6                               | ce-code-review, /devex-review                   |
| K8   | agent-skills, `main`    | The request time in `request_log.py add`                  | Not started                         | K4                               | ce-code-review, /devex-review                   |
| S1   | agentnative-site, `dev` | The committed site config, and S2's two Google lines      | Not started; K4 and K5 are on `main` | K4, K5 on agent-skills `main`    | ce-code-review                                  |
| S2   | agentnative-site, `dev` | The monitor workflow, its orchestrator, the runbook       | Merged to `dev` (#633, dde9b62)     | none to build; S1, K3, K5, K6 for the first live run | ce-code-review, /devex-review, /cso |
| L1   | the Linux server        | The host checks                                           | Checks 1 and 2 passed 2026-12-13; check 3 settled by C7 to a database write, which PG1's gate tests once by hand | none                  | None: read-only checks, each result quoted in U-L1 |
| D3   | dotfiles, `dev`         | Trim D1 and D2 to the Google pass                         | Not started                         | L1's checks 1 and 2; K7 on agent-skills `main` | ce-code-review, /devex-review, /cso |
| PG1  | the Fleet page          | The page renders from its database                        | Not started                         | L1's check 3 (C7)                | None: an artifact, gated on Brett's look at the side-by-side |
| D4   | dotfiles, `dev`         | The page steps: the request copy and the data write       | Not started                         | D3; PG1; K8 on agent-skills `main` | ce-code-review, /cso              |

K4, K7 and K8 serve the host's Google pass (KTD8), whose rules never fire in the workflow, which reads no Google. K1 and K2 serve a session that reads Google or sends IndexNow through OpenSEO; neither runner uses them. Each review runs one round on Opus in its own process from a clone of the pushed head, with its verdict in a PR comment and its start and end in this plan's Review log (agent-slot `references/slot-rules.md` § Reviews). Every code-touching brief carries "never `any`"; for the Python unit it reads as "no untyped catch-alls".

### PR sequence

1. **K3, K5 and K6** are on agent-skills `main`; **K7** and **K8** follow, one PR each.
2. **S1**, now that K4 and K5 are on agent-skills `main`: `_config.py` refuses unknown keys (`invalid-config`), and the workflow validates the config with the skill on `main`. S1 deletes the withholding script, so it merges once O1 and O2 are done (Decision 3 (a)).
3. **S2** is on `dev` (#633, dde9b62), merged before S1. It ships to `main` in the first production release that does not withhold it (Decision 3), whose deploy run is the workflow's first trigger; a green first run needs S1, K5 and K6 merged and O1 and O2 done before that release.
4. **D3** once K7 is on agent-skills `main`, before dotfiles `dev` next ships to `main`: D1 and D2 there still send IndexNow and load the Bing and answer keys. D3's live check waits for S2's first workflow run on `main`. **PG1** next, by an active session, once Brett has looked at its side-by-side; then **D4**, once K8 is on `main`. Splitting the page steps out keeps the trim from waiting on the page.
5. **§ Operator steps.**

---

### S1: The committed site config

#### U-S1. `search-presence.toml`

- **Goal:** the site config lives in the repo, carrying what the workflow and the host's Google pass need: the pages and questions, the business-order tiers, the answer lanes, and the Brave inventory depth (A4, B2, B3, KTD9, KTD10, KTD11).
- **Requirements:** A4, B2, B3, B5, B9, C4.
- **Files:** `search-presence.toml` (new, repo root):
  - The validated draft's keys: `version`, `origin`, `sitemaps`, `since = 2026-04-30`, `fail_on`, `pages` (the five key pages), `[questions] brand` and `core`, `[inventory] seeds`, `[google] property`, `[bing] site`.
  - The monitor's keys: the three `[[queue.tiers]]` from KTD9, `[answers] lanes = ["anthropic", "brave"]` (Decision 1), and `[inventory] queries = 10`.
  - No `[google] via`, no `[google] account` and no `[indexnow] via`: the host's pass reads Google through gog, the default, as the account it passes with `--account`, an address that stays out of the repository (KTD8); the workflow passes no account and so reads no Google; IndexNow goes direct (KTD4).
  - Two lines S2 shipped name the OpenSEO session: `scripts/search-presence/report.ts`'s Google header line becomes "Google: read on the host through gog, outside this workflow", and `docs/runbooks/search-presence-monitor.md` § Google describes the host's pass and links KTD8's anchor.
  - `scripts/release/withhold-search-presence.py` and its RELEASES.md § Withheld features entry go: S1 clears Decision 3 (a)'s last blocker, so it merges once O1 and O2 are done.
  - A header comment naming the schema's home (`references/monitoring.md` § The site config, in the search-presence skill) and the runbook (`docs/runbooks/search-presence-monitor.md`).
- **Approach:** the config, those two lines and the withholding script's removal. Nothing private goes in.
- **Test scenarios:** none beyond validation; the skill's tests own the keys. S2's tests read this file only through fixtures.
- **Verification:** `uv run --script ~/dev/agent-skills/search-presence/scripts/fleet.py validate --config search-presence.toml` prints the normalized config (quoted), with that checkout (the skill prime, which the installed skill resolves to) fast-forwarded to `origin/main`.
- **Reviews:** ce-code-review.

---

### S2: The monitor workflow, its orchestrator, the runbook

#### U-S2. `search-presence-monitor.yml` and `scripts/search-presence/`

- **Goal:** the workflow of KTD1 to KTD7 runs the release and weekly runs end to end, sends IndexNow for KTD3's selection, keeps its state, writes the report, and fails on worse (B4, B6, B7, B8).
- **Requirements:** B1, B3, B4, B6, B7, B8, C2.
- **Files:**
  - `.github/workflows/search-presence-monitor.yml`:
    - Triggers and job guard as KTD1; a `run-name` naming the mode (KTD7). `permissions: {contents: read, actions: read, deployments: read}`. One job, `monitor`, `runs-on: ubuntu-24.04`, `timeout-minutes: 120`, `environment: search-presence`, and KTD6's concurrency group.
    - Steps: check out the site (`main`, `persist-credentials: false`); check out `brettdavies/agent-skills` at `main` with `sparse-checkout: search-presence`, `token: ${{ secrets.SEARCH_PRESENCE_SKILL_TOKEN }}` and `persist-credentials: false`, as the org's reusable workflow does; when that checkout fails, a step (`if: failure() && steps.skill.outcome == 'failure'`) prints `::error` naming `SEARCH_PRESENCE_SKILL_TOKEN`, the 1Password item "GitHub Token - search-presence skill read (agent-skills)" and O1's command; set up uv (`astral-sh/setup-uv`, pinned, uv 0.12.17) and Bun (`oven-sh/setup-bun`, the pin `deploy.yml` uses, `bun-version-file: .bun-version`); run `bun scripts/search-presence/monitor.ts <mode> ... --out "$RUNNER_TEMP/search-presence-out" --json` (step id `monitor`, `timeout-minutes: 105`), which restores the state first (KTD5); upload `search-presence-state` (`if: always() && steps.monitor.outputs.state != ''`) and `search-presence-report` (`if: always() && steps.monitor.outputs.scrubbed == 'true'`; the state upload carries the same scrub condition), each `retention-days: 90` and `overwrite: true` (a rerun's attempt replaces its earlier attempt's artifact of the same name), with the `actions/upload-artifact` pin the repo already uses.
    - The mode: `release` for `workflow_run` (with `--deploy-run ${{ github.event.workflow_run.id }} --apply`), `weekly` for `schedule`, and the inputs for a dispatch (`--sha` when given, `--apply` when `dry_run` is false), passed to the script through `env:`, never written into it as `${{ inputs.* }}`, so `monitor.ts` refuses a combination that does not apply.
    - Every action pinned to a 40-hex SHA with its version in a comment; no `continue-on-error`. Each install cache (uv's, Bun's) is kept only if it measures faster warm than cold.
    - Secrets reach only the monitor step, as environment variables: `BING_WEBMASTER_API_KEY`, `BRAVE_SEARCH_API_KEY`, `ANTHROPIC_API_KEY` and `ANTHROPIC_WORKSPACE_ID`, per Decision 1. `GH_TOKEN` is `${{ github.token }}`.
  - `scripts/search-presence/monitor.ts`: the CLI, argument parsing, the envelope of § Failure modes, exit codes, and the order of § The release run and § The weekly run.

    ```text
    bun scripts/search-presence/monitor.ts release [--deploy-run <id> | --sha <sha>] [--apply] --out <dir> [--json]
    bun scripts/search-presence/monitor.ts weekly --out <dir> [--json]
    bun scripts/search-presence/monitor.ts [<mode>] --help
    ```

    It reads `SKILL_DIR`, `SEARCH_PRESENCE_STATE_DIR`, `GITHUB_REPOSITORY`, `GH_TOKEN` and, when set, `GITHUB_ACTIONS`, `GITHUB_RUN_ID`, `GITHUB_OUTPUT` and `GITHUB_STEP_SUMMARY`. Without `--apply` it sends nothing. `--help` prints the synopsis, the modes, the exit codes, the files written and the runbook URL.
  - `scripts/search-presence/release.ts`: KTD2's lookups, with `fetch` injected.
  - `scripts/search-presence/state.ts`: KTD5's choice of the run to restore from, with `fetch` injected, and the download through `gh run download`.
  - `scripts/search-presence/select.ts`: sitemap parsing and KTD3's four classes, pure; the baseline's read and write.
  - `scripts/search-presence/removed.ts`: release step 3b, the removed URLs' status reads and the one IndexNow POST.
  - `scripts/search-presence/steps.ts`: runs each skill script through `uv run --script "$SKILL_DIR/scripts/<name>.py"`, with an environment built from an explicit list (`PATH`, `HOME`, `LANG`, `SEARCH_PRESENCE_STATE_DIR`, `SEARCH_PRESENCE_CACHE_DIR`, `UV_CACHE_DIR`, and only the keys that step needs: `INDEXNOW_KEY` for `submit.py`, the lane and Bing keys for `fleet.py`). `GH_TOKEN` and the other lanes' variables (`PERPLEXITY_API_KEY`, `EXA_API_KEY`, `XAI_API_KEY`, `OPENAI_API_KEY`) never reach a child. Each child also gets `UV_EXCLUDE_NEWER`, a date committed in the workflow, because `uv run --script` resolves the skill's one dependency (`brotli`) from PyPI with no lockfile while keys are in the child's environment; the date moves only by a reviewed edit. Keys never go on argv. Each child's stdout and stderr go to `<out>/logs/<step>.log`, with the value of every secret passed to any child replaced by `<redacted>` there and in every file copied into the report artifact: GitHub masks secrets in job logs, not in artifacts, and the Bing key travels in a query string (`bing_webmaster.py`).
  - `scripts/search-presence/report.ts`: `report.md`, `summary.json`, the job summary and the `::error` annotations.
  - `tests/search-presence-select.test.ts`, `tests/search-presence-release.test.ts`, `tests/search-presence-monitor.test.ts`, `tests/search-presence-workflow.test.ts`, and fixtures under `tests/fixtures/search-presence/` (a sitemap shaped as the live one, deployment and status lists, skill outputs).
  - `docs/runbooks/search-presence-monitor.md`: what runs when; the triggers and dispatch inputs with one `gh workflow run` line per use; the secrets by 1Password item title; the outputs, the run lookup and the report pull (KTD7); the alert and how to read a failed run; every reason in the envelope with its fix, each under a heading whose anchor is the reason, plus `skill-checkout-failed` and "production live, deploy run red"; each secret's set command (O1's, by item title, since item ids stay out of a public repository); the Crawler Hints constant and when to change it; the budgets; pausing (`gh workflow disable search-presence-monitor.yml`); the Google pass in one paragraph pointing at KTD8. Citations use `path#anchor` (`tests/runbook-citations.test.ts`).
- **Test scenarios:**
  - Selection: a URL absent from the baseline is `added`; a later lastmod is `changed`; an equal lastmod before the send's day is neither; an equal lastmod on the send's day is `tied`, on a release that day or a later one, and goes to `submit.py` with the added and changed URLs; a baseline URL absent from the sitemap is `removed` and goes to step 3b, not to `submit.py`; with no baseline, every URL on or after the previous deployment's day is selected and `selection.baseline` reads `previous-deployment`; a weekly run selects as a release does.
  - Submitted counts: a `submit.json` fixture with sent, `unchanged`, `not-200` and `noindex` rows gives `submitted` `{sent, unchanged, skipped}` and the report's IndexNow line; the fixture is `submit.py` output captured at a recorded skill commit, not a hand-written shape.
  - The sitemap request carries a `?v=` query; a non-200 or an unparsable sitemap gives `sitemap-unreadable`, exit 2, and no `submit.py` call.
  - State: of a newer `search-presence-state` artifact from another workflow's run, a feature branch's run, or a fork's run, and an older one from this workflow's run on `main`, the older is restored; a rerun restores its own earlier attempt's artifact when that is the newest, and a newer run's artifact when that is; with no own run on `main`, the run is cold; a failed list or download gives `state-restore-failed`, exit 2, and no `state` output.
  - Cold: a deploy-triggered run with no baseline sends the fallback, writes the baseline, names the fallback in the report header and exits 0.
  - Usage: `weekly` with `--sha` or `--apply`, and a `--sha` that is not 40 hex, refuse with `usage`.
  - Release lookup: the deployment whose status `log_url` names the run id is chosen over a newer one that names another run; of two deployments naming the same run, the newer; a deployment whose `ref` is not `main` is ignored; a dispatch for a sha whose newest status is `failure` gives `release-not-found` with the deploy-rerun command; a run with no production deployment exits 0 with `skipped`; `--sha` with no successful deployment gives `release-not-found`; a deployment whose statuses read `inactive`, `success`, `in_progress` counts, and so does one whose only status is `inactive`; the previous deployment skips one whose newest status is `failure`.
  - Send: `--apply` reaches `submit.py` only with `--apply` given; the key reaches `submit.py` in `INDEXNOW_KEY` and is on no child's argv, in no log, and in no output file; the key file search refuses zero and two matches.
  - Removed send: a removed URL answering 404, 410 or 301 is in the POST and leaves the baseline after a 200 or 202; one answering 200 is not sent and stays; one whose read fails is not sent and stays; a 4xx or 5xx from IndexNow, or a network failure, keeps every removed URL in the baseline and makes the run exit 1; nothing is posted without `--apply`; the key is in the request body only, on no argv and in no log or output file.
  - Baseline: written after a send that read `sent`, and after an applied run with nothing selected; not written on a dry run, a weekly run, or a `submit.py` exit 2; not written for the fixtures N1 `fail` with N2 `pass` ("nothing was due"), N2 `warn` with exit 0, and a selected URL held. A selected URL skipped as `not-200` or `unread` keeps its previous date in the new baseline.
  - Exit mapping: `submit.py` exit 1 with a report reads `ran`; exit 2 on an applied release with URLs selected makes the run exit 1 and the report say "IndexNow not sent"; `report.py worse` exit 1 makes the run exit 1; a fleet exit 2 with no snapshot gives `step-failed` with the child's envelope under `cause`.
  - Fleet argv: release carries `--submit-report` (when a report exists), `--answers presence` and `--max 300`, and no `--deployed-at`; weekly carries bare `--answers` and `--max-age 6`.
  - Environment: `PERPLEXITY_API_KEY` and `GH_TOKEN` set in the caller reach no skill child.
  - Redaction: a stub child that prints each of the Bing, Brave, Anthropic and workspace values, on stdout, on stderr and into a file it writes, leaves none of them in `logs/` or anywhere in the report artifact.
  - Workflow file: the three triggers; `branches: [main]` on `workflow_run`; the job guard on conclusion, event and repository; permissions exactly the three reads; the concurrency group on the `monitor` job, not the workflow, with `cancel-in-progress: false`; `environment: search-presence`; `--apply` from `workflow_run` always, from a dispatch only with `dry_run: false`, from `schedule` never; the dispatch inputs reach `run:` only through `env:`, never as `${{ inputs.* }}` in a script; no `continue-on-error`; the state upload's `if:` names the monitor step's `state` output; the skill-checkout diagnosis step's `if:` names the checkout step; `retention-days: 90` on both uploads.
  - Next steps: on a runner, the rerun command names `GITHUB_RUN_ID` with `--failed`; `sitemap-unreadable`'s action is `check-network`; every reason in `monitor.ts`'s closed set, and `skill-checkout-failed`, has a runbook heading with that anchor.
  - Annotations: with `GITHUB_ACTIONS` set, one `::error` per worsening and one per envelope error; without it, none.
  - The report header names the last accepted send's deployment and the newest production deployment.
  - `--help` exits 0 and names the exit codes; the JSON summary has the documented keys.
  - The workflow assertions parse the file with `js-yaml`, as `tests/workflow-gates.test.ts` does; action pins are left to `tests/workflow-pins.test.ts`, which already scans every workflow.
  - Each guard above is observed failing with its check removed, the output quoted in the PR.
- **Verification:**
  - `bun run build` then `bun test` (quoted), and the PR gate's actionlint.
  - A local run against production that sends nothing and spends nothing, in the background: `SKILL_DIR=~/dev/agent-skills/search-presence SEARCH_PRESENCE_STATE_DIR=<scratch> GH_TOKEN=$(gh auth token) GITHUB_REPOSITORY=brettdavies/agentnative-site bun scripts/search-presence/monitor.ts release --out <scratch>/out --json`, with the free Brave key loaded through `read_field.sh` into that one command's environment and no Bing or Anthropic key. The summary, `urls.tsv`'s class counts and the report's first 20 lines are quoted; Bing and Anthropic read `unknown` with `set-credential`.
  - The live checks of the first runs are O3.
- **Reviews:** ce-code-review; /devex-review (a new workflow with dispatch inputs, a command, an output contract); /cso (secrets in a public repository's workflow, `workflow_run`, a private checkout, egress).

---

### L1: The host checks

#### U-L1. Three read-only checks before D3 and D4

- **Goal:** show that the host can run KTD8's pass unattended before it is built: checks 1 and 2 before D3, check 3 before D4 (C4's "Checks first").
- **Checks:**
  1. **gog's account holds the property.** Passed 2026-12-13 (dotfiles-prime, gog v0.49.0, `searchconsole sites list` only, no inspection spent): two of gog's five accounts list `sc-domain:anc.dev` with permission `siteOwner`. The pass uses the one under client `default`, added 2026-07-10. The other three cannot (exit 6; `invalid_grant`; `insufficientPermissions`).
  2. **Its token refreshes with no TTY.** Passed 2026-12-13: with no TTY and no `GOG_KEYRING_PASSWORD`, every account fails with "keyring item: no TTY available for keyring file"; with the variable set, under `setsid` with stdin from `/dev/null`, the refresh works. Interactive shells set it from 1Password item "Google Workspace CLI OAuth (Streams)", field `client_secret` (dotfiles `config/shell/gogcli.sh`); a systemd unit inherits no shell function, so D3 loads it itself. The `default` client's token, granted 2026-07-10, still refreshes, so its OAuth app is not in Testing mode, whose refresh tokens expire after 7 days; a `personal`-client token from 2026-08-12 reads `invalid_grant`, which fits that expiry.
  3. **A Claude session with no window can read the page's `requests` collection and update what the page shows.** Settled by C7 to a database write. One route has the tools, an interactive Claude in a detached tmux session through the `claude-artifacts` MCP server, and it reads the page's version and Brett's ticks unattended, but not the page's current document, which PG1's design no longer needs; the server's database write is tested once by hand at PG1's gate. Read-only probes on 2026-12-13, Claude Code 2.1.346, nothing published:
     - `claude -p` on Sonnet and on Opus, `--allowedTools Artifact`: no Artifact tool ("No tool named Artifact is in my tool list"), and ToolSearch finds no `claude-artifacts` tools. `-p` is not a route.
     - An interactive Claude in a detached tmux session, on Haiku and on Opus (agentnative-site-prime's probes): no built-in Artifact tool, but the `claude-artifacts` MCP server loads, about 45 tools. Its `guide` names `publish_version` (a new version of an existing artifact, by slug and `base_version`), `edit_version` and `publish_files` for publishing, and `db_get`, `db_list` and `db_query` for reading an artifact's stored data, which the request copy needs.
     - On the Fleet page's own slug, in the interactive Opus session: `get_artifact` and a `db_list` of `requests` answer "not found" (`list_artifacts` found no "Fleet" title either), and `read_shared_artifact`, whose description says "The user is asked before each read", stopped at a permission prompt even in auto mode, which was declined. The page belongs to another organization and is shared into this login's, so each read waits for a person's click. `publish_version` was not tried, being a write, and is expected to be refused the same way.
     - After Brett shared the page with this login, the same probe (agentnative-site-prime, interactive Opus): `get_artifact` answers with the page's version and contract and says the page has a database; the login holds writer access as an editor, from outside the page's organization. A `db_list` of `requests` with limit 1 returns one document and a next-page cursor, so step 2's copy runs unattended. `read_artifact` still refuses, because the page holds writing from outside this organization, and points to `read_shared_artifact`, which asks before each read; it was not called. `publish_version` was not tried.

     The ways out, which agentnative-site-prime put to Brett on 2026-12-13: (1) move the page to a new link owned by the host's own Claude login, after one more check that a private test page can be published, updated, read back and deleted unattended; (2) keep the page and have an active session publish it later; (3) run the page step under the login that owns the page; (4) keep the link, with D4 publishing from its own saved copy of the page and `base_version` from `get_artifact`, and stopping with an alert when the page holds a version D4 did not publish. Brett answered on 2026-12-13 (C7): keep the link, revamp the page, and update a dataset rather than the page, after a side-by-side of what the job would write against what the page shows. The other properties on the page are all empty, so nothing else updates it. PG1 makes the page render from its own database, so the pass needs no read of the page's document and no publish: step 2's `db_list` already passes unattended, and step 6's one database write is the last thing to show, at PG1's side-by-side gate. D4 follows that, and its first live pass's publish confirms the write (O4); D3 does not wait on it.
- **Who:** checks 1 and 2 ran in dotfiles-prime; check 3's probes ran in agentnative-site-prime, a session allowed to drive tmux.
- **Reviews:** none: read-only checks, each result quoted here.

---

### D3: Trim D1 and D2 to the Google pass

#### U-D3. The host's Google pass

- **Goal:** D1's wrapper and D2's units run KTD8's steps 1 and 3 to 5 after each completed workflow run on `main`, and nothing else: no IndexNow by any route, no Bing, Brave, Anthropic or IndexNow key, no answer engine (C4, B7).
- **Requirements:** A1, A2, A3, A5, B7, C1, C4.
- **Files:** the paths D1 (#569, 6160151) and D2 (#570, d421512) added, trimmed:
  - `stow/local/dot-local/bin/search-presence-monitor` and `stow/local/dot-local/lib/search-presence-monitor/`:
    - `keys.sh` loads only `GOG_KEYRING_PASSWORD`, from 1Password item "Google Workspace CLI OAuth (Streams)", field `client_secret`, through the 1password skill's `read_field.sh`, into the wrapper's environment and onto no argv. The gog account's address and the Fleet page's URL come from a host-local file outside every repository, readable by its owner only.
    - `release.sh` runs KTD7's pull into `.context/search-presence/reports/`. `state/handled.json` holds every handled run as (run id, attempt), and each tick handles every completed run on `main` whose (id, attempt) is not in it, oldest `createdAt` first, recording each when its pass's step 5 ends. So back-to-back runs, a release beside the weekly run, a host that was down, a run that finishes after a newer guard-skipped one (KTD6's group never joins), and a rerun (`gh run rerun` keeps the id and adds an attempt) drop no run and no release's G10 inspections. With no record yet, every listed run is recorded and nothing runs, so a lost file never replays an old run. A completed run with no report artifact is recorded as handled with no report (KTD7); only a failed download of an artifact that exists stays unhandled and is tried at the next tick.
    - `steps.sh` runs KTD8's steps 1 and 3 to 5, with the config read from `main` (`gh api 'repos/brettdavies/agentnative-site/contents/search-presence.toml?ref=main'` with the raw media type, into the run's scratch directory), so the pass reads what the workflow reads. It keeps step 5's snapshot copies under `state/google-snapshots/`. The submit step, the IndexNow first-run baseline and the Crawler Hints setting go.
    - `alert.sh` keeps `alert.md` and the failed unit, for step 5's entries and a failed account check.
  - `stow/local/dot-config/systemd/user/search-presence-release.{service,timer}`: every 30 minutes, as D2 has it. `search-presence-weekly.{service,timer}` go: a weekly workflow run reaches the host through the same poll (§ Decided from evidence).
  - `scripts/core-env-allowlist.tsv`, `scripts/host-jobs-enable.sh` (which since #577 enables neither timer by default; the release timer is enabled by name), `tests/search-presence-monitor.bats`, `tests/host-scheduled-jobs.bats`, `docs/runbooks/search-presence-monitor.md` (the pass, the account check and its re-auth step, the alert).
- **Approach:** a trim, not a revert: D1's envelope, alert file, run record and child runner stay; what sent IndexNow, loaded the Bing, Brave and Anthropic keys and ran the answer engines goes.
- **Test scenarios:**
  - With every key variable set in the caller, no child gets one but `GOG_KEYRING_PASSWORD`, and that value is on no argv.
  - No child's argv carries `submit.py`, `--apply`, `--indexnow-via`, `--google-via` or `--answers`.
  - A release run with a `submit.json` passes `--submit-report` and `--deployed-at` from the pulled report; one without passes neither. A weekly run passes `--max-age 6`.
  - A failed account check alerts and runs no fleet step.
  - A `worse.json` holding only audit and Common Crawl entries raises no alert; one with a `G4` entry, or a "Not measured" entry for G7, does. A "Not measured" entry for `F1 coverage` alerts; one for `F1 submit` or `F1 audit` does not; a `not_measured[]` item never does.
  - A snapshot a session wrote under the shared state directory after the pass's previous run leaves the pass's comparison unchanged.
  - A run whose report did not download stays unhandled; a completed run with no report artifact is recorded with no report and not tried again; two unhandled runs are handled oldest first and each recorded; a run completing after a newer guard-skipped run is handled; a rerun of a no-report run is pulled; with no record, every listed run is recorded and nothing else runs.
  - With no `requests.tsv`, the fleet gets no `--requested` and `update` does not run.
- **Verification:** the dotfiles suite (quoted). Once S2's first workflow run on `main` exists, one pass by hand against it: the account check, the snapshot's G7 counts and `queue.tsv`'s row count (quoted).
- **Reviews:** ce-code-review; /devex-review (a changed command, timer and runbook); /cso (a keyring password in a user unit's environment).

### PG1: The Fleet page renders from its database

#### U-PG1. The revamped page and its side-by-side

- **Goal:** the Fleet page keeps its link and renders anc.dev from its own database, so the host's pass updates a dataset and never the page (C7).
- **Requirements:** A3, A4, C4, C7.
- **Why the database:** the page can fetch no outside host, so "an external csv file that the artifact reads" has to live where the page reads at runtime. The page's database fits: a page declaring `db` reads it through `claude.use("db")` at view time and can subscribe to a document, and a document holds up to 256 KiB. The asset store does not: an editor invited from outside the page's organization, which the host's login is (L1), can upload only fonts, images, CSS, JavaScript and video, and each upload gets a new URL the page would have to be republished to name (artifact runtime contract 0.2.69, `db` and `assets`).
- **The page:** declares `db` and `user`; renders `properties/anc.dev` (the run, its as-of time, the Google, IndexNow, Bing and Brave lines, and the rows in A4's order with each URL's state, last crawl and inspection link) and an empty state when the document is missing; keeps the `requests` collection and its tick control as they are; drops the empty properties. Values from the database are set as text, never markup, and a link is followed only when it starts with `https://`.
- **The side-by-side, before the first write:** an active session builds the document the job would write from the newest host snapshot (the prime's hand pass), renders the revamped page with it locally, and sets it beside the live page's anc.dev rows, read once in that session with Brett clicking its read prompt, with a per-URL list of every state that differs. The file goes in `~/dev/agentnative-site/.context/search-presence/page-preview/`. Brett looks at it before the revamped page is published and before the first write.
- **Who:** an active session with the Artifact tool, writer on the page; it publishes the revamped page at the same link, then makes the first write of `properties/anc.dev` by hand through `claude-artifacts` `db_write` (op `set`) and records the version it returns in `state/page-version.json`. That write is check 3's last probe: the server's guide states a prompt only for `read_shared_artifact`, and says nothing about a write to a page of another organization that invited this login as an Editor.
- **Verification:** the side-by-side file; the published page showing the hand-written document (both quoted, with no identifier).
- **Reviews:** none in a repository; Brett's look at the side-by-side is the gate.

### D4: The page steps

#### U-D4. The request copy and the data write

- **Goal:** the host's pass copies Brett's requests from the Fleet page into `requests.tsv` before it reads Google, and writes the page's anc.dev document after it judges (KTD8 steps 2 and 6; A2, C4, C7, D11).
- **Requirements:** A1, A2, C4, C7.
- **Starts when:** PG1 is published and its first hand write has shown on the page.
- **Files:** in D3's wrapper:
  - A page script that builds `page/anc.dev.json` from the inputs KTD8 step 6 lists, in the shape PG1's page renders, and refuses one over 256 KiB.
  - The page step: two prompt files kept beside the wrapper (read, write), the session start on `tmux -L search-presence` from `env -i` with `--strict-mcp-config`, a pre-trusted working directory and the sessions' settings (KTD8's closed tool list and permission rules), the 15-minute wait for `page/requests.json` or `page/result.json`, and the kill and alert on a timeout or a missing file. The page's slug comes from the host-local file.
  - The copy: the wrapper checks each record of `page/requests.json` (an anc.dev URL, an ISO date or timestamp on or after 2026-12-08) and runs `request_log.py add --requested-at` (K8).
  - `tests/search-presence-monitor.bats`, `docs/runbooks/search-presence-monitor.md` (the page step).
- **Test scenarios:**
  - The session's environment holds no key variable and its MCP config names only `claude-artifacts`; its settings deny a Read of `~/.secrets` and of the gog keyring, every built-in tool but Read and Write, and every `claude-artifacts` tool it does not need.
  - The page script's rows carry each URL's state, coverage text, last crawl and inspection link from `coverage-input.json`, and no Bing date.
  - A failed copy or write alerts, steps 3 to 5 still run, and the run is recorded.
  - A document over 256 KiB is refused with an alert and nothing is written.
  - The write passes `ifVersion` from `state/page-version.json`; a mismatch writes nothing and alerts; a successful write moves the new version into the file.
  - A record for another host, a malformed date, or a date before 2026-12-08 is not copied.
  - The same records copied twice leave one row each.
  - A session that writes no result file within 15 minutes is killed and alerts; so is one that ends without its file.
- **Verification:** the dotfiles suite (quoted); one pass by hand: the copied row count and the page showing the pass's run (quoted).
- **Reviews:** ce-code-review; /cso (an unattended Claude session that writes a shared page's database, page rows read as data).

---

### K3: The Common Crawl capture check

#### U-K3. `common_crawl.py`

- **Goal:** one row reports how many sitemap URLs the newest Common Crawl crawl captured, read from the ZipNum index (B1, KTD13).
- **Requirements:** B1, B3.
- **Files:**
  - `scripts/common_crawl.py` (new CLI): `--config <file>` or `--origin` with `--sitemap`; `--json`, `--snapshot F`, `--classify F` as every gathering script has.
  - `scripts/_commoncrawl.py` (new):
    - The newest two crawls from `collinfo.json`.
    - `cluster.idx` length by HEAD, then a binary search with 8 KiB `Range` requests comparing each first full line's SURT key with the prefix, then a 64 KiB window.
    - Block selection: the last block whose key sorts before the prefix, plus every block whose key starts with it.
    - Each block's byte range fetched from its `cdx-NNNNN.gz` and decompressed with a 64 MiB bound; lines starting with the prefix kept.
    - Sitemap URLs matched by a SURT key that a small stdlib function builds for the one configured host, as the `surt` package's default canonicalizer does: drop the scheme and the fragment, lowercase the host, strip a leading `www` plus any digits and its dot, reverse the labels joined by commas, add `)`, then the lowercased path without a trailing `/` (unless it is `/`), then the lowercased query with its parameters sorted.
    - Pacing of 1 request a second, with 3 retries at 2, 4 and 8 s on a 5xx or 429.
    - Each crawl's result cached in `<state>/commoncrawl/<host>/<crawl>.json`.
  - `scripts/fleet.py`, `scripts/_fleet.py`, `scripts/_fleet_plan.py`: a `commoncrawl` step, which always runs and needs no credential.
  - `references/common-crawl.md` (new), `references/checklist-catalog.md` (row J1), `SKILL.md` (a short § Common Crawl), `references/monitoring.md` (the step table).
  - `fixtures/commoncrawl/`, `tests/test_commoncrawl.py`.
- **Row J1, "Captured by Common Crawl":** `info` with "CC-MAIN-2026-47 captured 141 of 174 sitemap URLs (CC-MAIN-2026-43: 0)" and the first 20 missing URLs. `unknown` when the newest crawl could not be read, `next_step` `rerun`. Only K6 judges a drop.
- **Test scenarios:** captures spanning two blocks; an absent prefix gives 0; a 504 on `collinfo.json` gives `unknown` after three retries (four requests); the oversized block refuses; ten SURT pairs over synthetic `example.com` URLs pinned to the `surt` package's default output; a cached crawl is never refetched; `--classify` replays a snapshot with no network.
- **Verification:** `common_crawl.py --origin https://anc.dev --sitemap https://anc.dev/sitemap.xml --json` against the live index prints J1 (quoted), at most 20 requests per crawl; a second run makes exactly 1 request.
- **Reviews:** ce-code-review; /devex-review; /cso (egress, and gzip parsed from the network).

#### KTD13: Common Crawl is read from its ZipNum index over HTTP ranges, not from the CDX server

On 2026-12-08, `index.commoncrawl.org/<crawl>-index?url=...` answered 504 after about 10 s to every query, while `collinfo.json` answered 200 with 130 crawls. Each crawl's secondary index `cc-index/collections/<crawl>/indexes/cluster.idx` on `data.commoncrawl.org` is a sorted text file (104,520,381 bytes for CC-MAIN-2026-43) served with `accept-ranges: bytes`. A binary search by `Range` request finds the block holding `dev,anc)/`, and one ranged GET of that block from its `cdx-NNNNN.gz` shard yields every capture: a HEAD and 16 ranged requests per crawl in the planning probe. CC-MAIN-2026-47 holds 369 anc.dev captures covering 141 of the 174 sitemap URLs of 2026-12-08; CC-MAIN-2026-43 holds none. A published crawl's index never changes, so each crawl is read once and cached.

### K5: The fleet carries the monitor's settings

#### U-K5. Lanes, depth, the request log, Bing pace

- **Goal:** a fleet run asks only the lanes the config names, at release or weekly depth, and paces Bing at 8 s (B2, B3, B5, KTD10). Built as #282; the workflow uses it as built.
- **Requirements:** B2, B3, B5.
- **Files:**
  - `scripts/_config.py`: `[answers] lanes`, validated against `_lanes`. Absent means every lane with a key.
  - `scripts/answer_engines.py`: `run` takes its lanes from the config when no `--lane` is given.
  - `scripts/fleet.py`, `scripts/_fleet_plan.py`: `--answers` takes an optional value, `all` (bare) or `presence`, which becomes `--check presence`; `--requested <file>` reaches the `queue` and `coverage` steps (for the host's fleet run; the workflow passes none); `--max-age <days>` reaches the coverage step.
  - `scripts/coverage.py`: the `--bing-pace` default becomes 8.0 s.
  - `references/monitoring.md` (with the run-time arithmetic for `--max 300` and `--step-timeout`), `references/answer-engines.md`, `references/bing-webmaster.md`.
  - Tests in `tests/test_fleet.py`, `tests/test_answers.py`, `tests/test_coverage.py`.
- **Test scenarios:** `lanes = ["anthropic", "brave"]` with every key set runs those two only; `--lane exa` overrides the config; an unknown lane refuses with `invalid-config`; `--answers presence` puts `--check presence` in the step's argv and bare `--answers` adds none; `--requested` and `--max-age 6` reach their steps; the default Bing pace is 8.0.
- **Verification:** as #282's PR body records it.
- **Reviews:** ce-code-review; /devex-review.

### K6: Worse detection and the coverage section

#### U-K6. `report.py worse`, Bing states, coverage by index

- **Goal:** one command says whether anything the workflow measures got worse since its last observation, by the rules in § Worse, and the rendered report opens its evidence with a per-index coverage table (B7).
- **Requirements:** B7, B1.
- **Files:**
  - `scripts/_fleet.py`: the snapshot gains `states`: `{bing: {url: "known" | "unknown" | "error"}}`, built from coverage's `--json` table, or `null` when the step produced none. It is an additive field under schema version 1; `_snapshot.check` validates required fields only.
  - `scripts/_worse.py` (new): the rules of § Worse that read the skill's rows (every row of the table but "A release run", which is S2's, and the two Google rows, which are K7's), one function per measure, over the current snapshot and up to the 19 earlier kept snapshots.
  - `scripts/fleet.py`: `KEEP` from 10 to 20 (§ Worse).
  - `scripts/report.py`: a `worse <snapshot> [--json]` verb, exit 0, 1 or 2. Text output: one line per worsening, in § Worse's form. JSON: `{schema: "search-presence-worse", version: 1, snapshot, worse: [{rule, id, subject, before: {status | value, at, snapshot}, after: {status | value, at}}], not_measured: [...], counts: {bing: {known, total}, brave: {found, total}, commoncrawl: {crawl, captured, total}}}`. `render` gains § Coverage by index from the same counts, with Google named as read outside the fleet when the snapshot has no Google rows.
  - `references/monitoring.md` (§ Worse: the rules table, the exit codes, the schema).
  - `fixtures/worse/`: a series of snapshots per rule, positive and negative. `tests/test_worse.py`, `tests/test_report.py`.
- **Test scenarios:**
  - One positive and one negative case per rule, including: Bing `ErrorCode 2` is not worse; a Brave run with a refused query is not compared; the same Common Crawl crawl twice is not compared; one E3 flip is not worse and two in a row are; E4 never is; an audit row going `pass` to `warn` is; a step `unknown` once is not and twice is; a measure never observed is not.
  - A release snapshot without E3 rows between two weekly snapshots neither resolves nor re-adds them.
  - The first snapshot exits 0, and a row from a step absent in every earlier snapshot is a baseline.
  - A burst of 13 release snapshots between three weekly ones still lets the Brave and E3 rules see all three weekly observations.
  - A Brave drop that recovers the next week is not worse; a drop that holds for two weekly runs is, including one step down then a flat count (40, 3, 3). A crawl at 60% of the previous one is not worse; at 40%, or at 0 after 141, it is.
  - An earlier snapshot without `states` is skipped by the Bing rule: never an error, never a mass worse.
  - Exit 2 on an unreadable snapshot. `render`'s coverage table reads its counts from the same evidence as `worse`.
- **Verification:** `report.py worse` over the two newest snapshots of a scratch state directory from two K-unit runs (text and JSON quoted); a copy of the newest with one known Bing URL set to unknown exits 1 and names that URL (quoted).
- **Reviews:** ce-code-review; /devex-review (a new verb and output contract).

### K7: A Google rule in `report.py worse`

#### U-K7. Google states and the Google rule

- **Goal:** `report.py worse` says when Google loses a sitemap page or the site's impressions, so the host's pass alerts on it (B7, C4).
- **Requirements:** B1, B7, C4.
- **Files:**
  - `scripts/_fleet.py`: the snapshot's `states` gains `google`, `{url: <coverage's Google state as it is>}` (`indexed`, `not-indexed`, `canonical-differs`, `fault`, `stale-fault`, `unknown`, `private`, `leak`, `not-inspected` or `error`; `_engines.py` `gsc_index_state`), built from coverage's `--json` table as `states.bing` is built; an additive field under schema version 1.
  - `scripts/_worse.py`: a Google rule in `judge`. G8's count is the snapshot's coverage summary, `performance.with_impressions` (`_coverage.py`), since snapshots drop per-URL records.
  - `references/monitoring.md` (§ Worse), `fixtures/worse/`, `tests/test_worse.py`, `tests/test_report.py`.
- **The rule:**
  - Per URL: a sitemap URL Google held as `indexed` at its last observation now reads `not-indexed`, `canonical-differs`, `fault`, `stale-fault` or `unknown`, and `after.value` names which. `error`, `not-inspected` (the quota spent, not yet due), `private` and `leak` are not observations, and a URL that left the sitemap is not compared.
  - Impressions (G8): the count of sitemap URLs with impressions over coverage's window falls to 0 after more than 0, on two consecutive observations. Search Analytics runs about two days behind, and anc.dev's counts are small.
  - Each entry in § Worse's form: rule `Google, per URL` with id `G4` and the URL as subject, as Bing's carries `B4`; rule `Google impressions` with id `G8`. D3 filters on the ids.
- **Test scenarios:** indexed to "Crawled - currently not indexed" is worse, and so are indexed to `canonical-differs` and indexed to `fault` (noindex); indexed to `error`, or uninspected, is not; a URL out of the sitemap is not; an earlier snapshot without `states.google` is skipped, never a mass worse; G8 at 0 once is not worse, and twice after more than 0 is; a snapshot with no Google rows (the workflow's) gives no Google entry and no Google `not_measured`.
- **Verification:** `report.py worse` over two host snapshots (text and JSON quoted); a copy of the newest with one indexed URL set to not indexed exits 1 and names it (quoted).
- **Reviews:** ce-code-review; /devex-review (a new rule in an output contract).

### K8: The request time in `request_log.py add`

#### U-K8. `--requested-at`

- **Goal:** a request copied from the Fleet page keeps the time Brett ticked it, and a repeated copy adds nothing (A2, KTD8 step 2).
- **Requirements:** A2.
- **Files:** `scripts/request_log.py`: `add --requested-at <YYYY-MM-DD | ISO 8601>` sets the rows' `requested_at`, a bare day reading as its start in UTC; without the flag `add` stamps the time it runs, as it does now. With the flag, `add` skips a URL whose log already holds a row with the same `url` and `requested_at`, and lists it under `skipped`. Without the flag, `status_before` stays the inspection cache's text at the copy; with it, `status_before` is the cache's state only when that URL's `inspected_at` is earlier than the given time, and `not-inspected` otherwise, so a backfilled request never records a state read after it. `references/request-indexing.md`, `tests/test_request_log.py`.
- **Test scenarios:** a given day lands in `requested_at`, and so does a full timestamp; the same URL and time added twice leaves one row and lists the second under `skipped`; a cache entry inspected after `--requested-at` gives `not-inspected`; a time after now refuses with `usage-error`; a crawl after the given day and before the copy counts as the recrawl at the next `update`; no flag keeps today's stamp.
- **Verification:** `request_log.py add --requested-at 2026-12-10 <url> --log <scratch> --json` then `update` against a cache whose crawl falls on 2026-12-11 (both quoted).
- **Reviews:** ce-code-review; /devex-review (a new flag).

---

## Operator steps

| #  | Who                                           | When                                                    | What                                                                                                                                                                                                                                                                                     |
| -- | --------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1 | Brett, or the prime on his go                 | Before the release that carries S2 (Decision 3)               | Create the `search-presence` environment (deployment branch policy: `main` only; no reviewers), and set its secrets from 1Password per Decision 1, each piped with no value on argv: `~/.claude/skills/1password/scripts/read_field.sh <item-uuid> credential \| gh secret set <NAME> --env search-presence --repo brettdavies/agentnative-site`. `SEARCH_PRESENCE_SKILL_TOKEN` comes from "GitHub Token - search-presence skill read (agent-skills)" (Contents read on agent-skills only, expiring 2027-10-06). `ANTHROPIC_API_KEY` and `ANTHROPIC_WORKSPACE_ID` come from "Anthropic API Key - Personal" (`credential` and `workspace_id`) the same way, and the workspace's monthly spend limit is read in the Claude Console and quoted. `gh secret list --env search-presence` lists the names, and `gh api repos/brettdavies/agentnative-site/environments/search-presence --jq .deployment_branch_policy` reads the branch policy back (both quoted) |
| O2 | Brett                                         | Before the same release                                 | In GitHub's notification settings, Actions: email on failed workflows. The first red run's email confirms it                                                                                                                                                                             |
| O3 | The prime                                     | The release that carries S2                      | Watch the run its deploy starts (`gh run watch <id> --exit-status --interval 30`, in the background), then quote the summary's first lines and the artifact list. Within the run's first minutes, read `cf-cache-status` and `Age` on `/`, `/p1` and `/score/ripgrep` with plain `curl -sI` and compare each `Age` with the seconds since the production job finished (KTD3; quoted). Then dispatch one weekly run (`gh workflow run search-presence-monitor.yml --ref main -f mode=weekly`) and do the same. Confirm no key reached a log or artifact: with each key read into a shell variable and never printed, `gh run view <id> --log \| rg -F -c -f <(printf '%s\n' ...)` and the same over the unpacked artifacts print counts only, all 0 |
| O4 | Brett, or the prime on his go                 | Once D3 is merged, and again once D4 is                 | Restow dotfiles and enable `search-presence-release.timer` by name (#577 enables neither timer by default), then quote the first pass's account check and its G7 counts; after D4, the first copied rows and the page showing the pass's run. Until then the prime runs KTD8's steps by hand after each release, through gog, with step 2 only once K8 is on `main` (KTD8) |
| O5 | The brave-submit session                      | Daily until every sitemap URL is submitted              | § Brave submissions                                                                                                                                                                                                                                                                      |

## Cross-repo grants

Listed for the coordinating session, which requests them. This plan requests none.

| Repo                                        | Prime                     | Units  | Paths                                                                                                                                                                                                                                       |
| ------------------------------------------- | ------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brettdavies/agent-skills` (base `main`)    | `~/dev/agent-skills`      | K7, K8 | `search-presence/scripts/**`, `search-presence/references/**`, `search-presence/fixtures/**`, `search-presence/tests/**`                                                                                                                    |
| `brettdavies/dotfiles` (base `dev`)         | `~/dotfiles`              | D3, D4 | The paths in U-D3 and U-D4                                                                                                                                                                                                                           |
| `brettdavies/agentnative-site` (base `dev`) | `~/dev/agentnative-site`  | S1     | `search-presence.toml`; under Decision 3 (a), a withholding script under `scripts/release/` and RELEASES.md § Withheld features |

---

## Scope boundaries

### Not in scope

- Any Google read, queue or request log in the workflow (C1); OpenSEO from a runner or from the host's Google pass (C4).
- Any change to `deploy.yml`.
- Yandex as a monitored index (B1); the Perplexity, OpenAI, Exa, xAI and Cursor lanes (B5).
- Any GitHub issue or vault copy (A2), and `report.py issue`.
- Automating Request indexing, or any Search Console UI step (A3, and the skill's red line).
- An unattended Brave browser runner (B9), and resubmitting changed pages through Brave's form (raised by the brave-submit session; Brett's call).
- `submit.py`'s Bing URL submission and Google sitemap resubmission channels (C5).
- Core Web Vitals.
- Other properties on the Fleet page: they are empty, and PG1 drops them.
- A CSV in the page's asset store as the dataset (PG1, Why the database).
- A deploy queue for a release run with no `submit.json` (it has already failed and emailed), Google counts in `render` or a `counts.google`, and a weekly preview passed as `--submit-report`: nothing in this plan reads them.
- A push channel for the host's alert; it shows in the failed-units notice at session start.
- HSTS and ETag (X5, X7), a `/fix` hub page, and authority work (links, registries, launch posts).

### Deferred to follow-up work

- **Brave inventory offset paging** (Brave's `offset`, up to 200 results a query; the brave-submit session's paged listing). Trigger: E10 finds 120 or more URLs, or Brett schedules the listing.
- **A per-URL join of `brave-index.tsv` against the submissions log in the report.** It needs the file in the workflow's state, which only the session writes today.

---

## Evidence log

Read-only probes run while planning. None sent a submission, ran an answer-engine lane, or called a DataForSEO tool.

2026-12-08 (CST):

- `qmd query` on the solutions collection: search submission and the content fingerprint, IndexNow after deploy, sitemap lastmod and the rescore date, Brave and answer engines, the Request-indexing queue, systemd timers with 1Password, and failed-unit alerts.
- OpenSEO, over plain `curl` with the API key from 1Password, never printed: `initialize`, `tools/call whoami`, `tools/call list_projects`, `tools/list` (84 tools).
- OpenSEO source at v0.1.34: the API-key auth, the Search Console and IndexNow tools, `IndexNowService`, `GscService`.
- GitHub: `brettdavies/agent-skills` and `brettdavies/dotfiles` visibility; production deployments and statuses; deployments per month.
- Common Crawl: `collinfo.json` (200); the CDX server (504 after about 10 s, three queries); the ranged ZipNum probe for CC-MAIN-2026-47 and CC-MAIN-2026-43; anc.dev's public `sitemap.xml` (174 URLs).
- 1Password, through the 1password skill's scripts: item titles and redacted field labels; two `read_field.sh` reads into shell variables for the OpenSEO probes.

2026-12-10 (CST):

- `qmd query` on the solutions collection: GitHub Actions monitor state, `workflow_run` after a release. Notes used: the CI tool state note (`design-patterns/ci-tool-state-in-a-per-site-cache-behind-a-first-run-gate-and-an-issue-rebuilt-each-run.md`) for the Actions cache's 7-day eviction and the store trade-offs, and the change-driven submission note.
- GitHub: production deployment 8435576755 (main 506d0df) and its statuses, whose `log_url` names run 48507622599; the repository's secret names (`ANC_STAGING_ACCESS_CLIENT_ID`, `ANC_STAGING_ACCESS_CLIENT_SECRET`, `ANC_WEB_RESCORE_SECRET`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`); environments `production` and `staging`, neither with protection rules; the open PRs on agent-skills.
- GitHub docs, "Events that trigger workflows": `workflow_run` only from the default branch's file, with secrets; `schedule` delays and the 60-day disable in public repositories; `workflow_dispatch` and `repository_dispatch` as the events a `GITHUB_TOKEN` can still start.
- anc.dev edge, plain `curl` GETs: `cf-cache-status` and `age` on `/install`, `/score/ripgrep`, `/fix/openapi` with and without a unique query (bodies byte-identical, same canonical); request `Cache-Control: no-cache` and `Pragma: no-cache` (still `HIT`); `/score/ripgrep?v=` (`BYPASS`, `no-store`, same body); the live sitemap with `?v=` (242 URLs; 240 dated 2026-12-10, 2 dated 2026-12-08).
- Crawler Hints: `crawler_access.py hints --zone anc.dev --json` gave H0 `pass` ("on"), the token from the Cloudflare Wrangler token item read through `read_field.sh` into that command's environment.
- IndexNow key: the sha256 of the committed `public/<key>.txt` name matched the sha256 of `structuredContent.key` in `.context/openseo/r1-release/indexnow-response.json`; only the match was printed.
- 1Password, through `list_items.sh` and `get_item.sh` (redacted): the titles of the Bing, Brave (free), Anthropic and skill-read token items; the skill-read token's repository scope and expiry.
- This repo: `deploy.yml`, `mcp-sweep.yml`, `lint.yml`; `src/worker/headers.ts` and `DESIGN.md` § Cache strategy; `src/build/content-dates.mjs`; the org's reusable `search-presence.yml` in `brettdavies/.github`.
- The skill at agent-skills `main` f3c83f9: `fleet.py` options, `_fleet_plan.py` (`google_flags`, the step plan), `submit.py` (`--url-file`, `--key-env`), `references/submissions.md`, the checklist catalog's Q2 and N3.
- GitHub: `actions/permissions/fork-pr-contributor-approval` (`first_time_contributors`) and the 8 workflows here that run on `pull_request`; the 53 production deployments from 2026-05-01 to 2026-12-10 and their UTC days (19 on the same day as the one before); agent-skills #282 at head 4329bad (`answers.lanes`, `--answers presence`, `--requested`, `--max-age`, the 8 s Bing pace).
- Peer sessions: openseo-exploration (Brett's B6, C1 and C2 with the findings-log entries that record them, the sitemap's dating rules and where lastmod misses pages, and R2's text diff against R1 in its `r2-release/diff-summary.json`), brave-submit (the Brave answers in § Brave submissions and KTD11), agent-skills-prime through the prime (unit states, the weekly run's timing at the 8 s pace).

2026-12-11 (CST), for the update to that day's state:

- GitHub: #633 merged 2026-12-11 04:08 UTC as dde9b62; agent-skills #279 (head 3f0e26c) and #282 (head 4329bad) open, neither a draft; dotfiles 6160151 and d421512 on `dev`, not on `main`; this repository's environments `production` and `staging` only; `search-presence-monitor.yml` not on `main`; RELEASES.md § Withheld features withholding nothing; deploy runs 48507622599, 48464212410 and 48077939749 on `main`, each finished 1 to 2.5 minutes after it started.
- agent-skills `main` 22ea7cc: `report.py` takes `render`, `diff`, `issue` and `queue`; `fleet.py --answers` takes no value; `_config.py` reads `[[queue.tiers]]` and no `[answers]` table.
- `scripts/release/postflight.sh` on `dev`: the redirects `/fix/ai-catalog` to `/fix/ard` and `/fix/well-known-mcp-card` to `/fix/mcp-server-card`.
- The Fleet page's `requests` collection, through the Artifact tool's `read_db`: 85 records, 55 on anc.dev, 11 dated 2026-12-10 and the rest 2026-10-04 to 2026-10-07.
- `brave-submissions.tsv` against the live sitemap (`?v=`, 242 URLs): 281 rows, 241 distinct URLs, every sitemap URL but `/`.
- openseo-exploration's Bing read (GetUrlInfo for every sitemap URL, 01:13 UTC): a 5 s pace throttled on its first lookup; at 8 s, 238 of 242 URLs carry a Bing record.

2026-12-13 (CST), for the revision to Brett's C4, C5 and C6:

- agentnative-site-prime's brief, carrying Brett's three picks as dotfiles-prime relayed them.
- agent-skills `main` 5a90471: K3 (#279, 73164aa), K5 (#282, 065899a) and K6 (#284, 15b9e83) merged; `_worse.py` `judge` runs bing, brave, commoncrawl, anthropic, crawlers and indexnow, with no Google rule; `_coverage.py` reads G8 through gog and reports it `n/a` through OpenSEO; `_config.py` `_google` defaults `via` to gog; `_fleet_plan.py` `google_flags` takes the account from `--account`; `fleet.py run` takes `--submit-report`, `--deployed-at`, `--changed` (repeatable), `--requested`, `--max` and `--max-age`; `request_log.py add` stamps the time it runs and takes no date.
- agent-skills-prime's gog-path table (`~/dev/agent-skills/.context/coordinator/search-presence-local-runner.md`, § The gog path), read at agent-skills 5a90471 and this repo's `dev` 31d803d6.
- dotfiles-prime's read-only gog check (U-L1, checks 1 and 2).
- dotfiles `dev` 09b3d9c: #577 leaves both search-presence timers to be enabled by name; D1's and D2's files are still on `dev`, with D1's release record, `alert.md` and request-log and queue steps.
- Headless and interactive Claude probes, read-only, this plan's session and agentnative-site-prime's (U-L1, check 3).
- This repo's `dev`: `scripts/search-presence/report.ts` and the runbook's § Google name the OpenSEO session (S1 changes both); `scripts/release/withhold-search-presence.py` withholds S2.


## Review log

- 2026-12-08: plan written, with Brett's B6 answer (2026-12-08: local timer only, no CI gate) applied.
- 2026-12-08: /plan-devex-review round 1 started on 1caa1b9.
- 2026-12-08: /plan-devex-review round 1 ended on be99ff1: no P0, 5 P1, 6 P2, 7 P3 (Opus, 455 s). All five P1 and six P2 applied, and the P3s, except the `.context/` path in S1's header comment, which the code-comment rule bans in committed comments. Its one owner question (should a release run's failure stay visible) is answered from evidence: yes, through `alert.md` (§ Decided from evidence).
- 2026-12-08: /plan-eng-review round 1 started on f548b24.
- 2026-12-08: /plan-eng-review round 1 ended on f179247: no P0, 2 P1, 7 P2, 9 P3 (Opus, 623 s). P1 1 (the fleet's dry-run submit step got `--google-via`) applied. P1 2 (an unchecked OpenSEO IndexNow key) refuted from evidence and recorded in KTD10; its owner question is moot. All P2 and P3 applied, including the stdlib SURT key after `uv pip compile` confirmed the `surt` package pulls in `tldextract`.
- 2026-12-08: /compound-engineering:ce-doc-review round 1 started on 77f0fd2.
- 2026-12-08: correction from the grounding check on this session's Common Crawl learning: the `surt` package's default call makes no network request, so the stdlib SURT key rests on the dependency footprint; K3's recipe now matches the package's default canonicalizer; the probe count is a HEAD and 16 ranged requests.
- 2026-12-08: /compound-engineering:ce-doc-review round 1 ended on 251c91d: no P0, 1 P1, 7 P2, 10 P3 (Opus, five reviewers, 1,370 s of API time). The P1 (`submit.py` exits 1 with a full report when a send is refused, so the fleet run now gets `--submit-report` and the refusal alerts) and every P2 and P3 applied, its six observations included. Its three owner questions are answered from evidence: worse keeps reading every kept snapshot (§ Decided from evidence), the Brave lane falls under B1 and B9 (KTD7), and `KEEP` stays 10 (§ Worse).
- 2026-12-10: revised for Brett's 2026-12-10 decisions (B6: the monitor is a GitHub Actions workflow in agentnative-site, separate from the release; C1: Google stays out of the workflow; C2: change detection from the live sitemap). D1 and D2 are reverted (D3); K6 is trimmed to the measures the workflow reads; K1 to K5 keep. Decisions 1 and 2 sent to the prime for Brett.
- 2026-12-10: /plan-devex-review round 1 started on da6d480.
- 2026-12-10: /plan-devex-review round 1 ended on 8cd010f: no P0, 2 P1, 7 P2, 5 P3 (Opus, 366 s). Both P1 applied: state restores only from this workflow's own runs on `main` (KTD5), and the rerun next step replays the failed run with `gh run rerun --failed` (§ Failure modes). Every P2 and P3 applied: the deploy-red-after-going-live recovery (KTD2), a cold deploy-triggered run previews instead of sending (KTD3), `::error` annotations (KTD7), the skill-checkout diagnosis, per-secret set commands, the runbook-anchor test, dispatch-input refusals, the run lookup, the last-accepted-send header line, the newest of two matching deployments, one `SKILL_DIR` path, and the skill-at-`main` choice. Its one owner question (direct IndexNow or through OpenSEO) is answered by the coordinating brief, which names the direct route once OpenSEO's key is confirmed as the site's; it is (§ Requirements, B8's transport).
- 2026-12-10: /plan-eng-review round 1 started on b4648c1.
- 2026-12-10: /plan-eng-review round 1 ended on 0b0d872: no P0, 1 P1, 5 P2, 7 P3 (Opus, 516 s). The P1 applied: `submit.py --url-file` already fingerprints every URL against its ledger and skips unchanged and non-200 pages, so the orchestrator's own text hash, page reads and `Age` check are gone, a tied page goes to `submit.py` with the added and changed ones, and the report counts what the skill sent and skipped (KTD3); the pre-deploy-copy risk rests on `tests/wrangler-config.test.ts`'s `cross_version_cache` guard. Every P2 and P3 applied: a rerun restores its own earlier attempt with `overwrite: true` uploads (KTD5), job-level concurrency (KTD6), `KEEP` 20 in K6 (§ Worse), `render`'s exit 1 read as `blocking` (release step 6), secret values redacted from captured output and artifacts (S2), the key mask moved into `monitor.ts`, the workflow tests' `--apply` and `env:` cases with pins left to `workflow-pins.test.ts`, the counts (242 URLs, about 35 GitHub calls, K3 ready), the status time's meaning (KTD2), the pull of every unpulled run (KTD7), and the state artifact's contents in Decision 2. No owner questions; the K6 change went to the prime when accepted.
- 2026-12-10: /compound-engineering:ce-doc-review round 1 started on 88378e5.
- 2026-12-10: /compound-engineering:ce-doc-review round 1 ended on 5c5c989: no P0, 2 P1, 5 P2, 4 P3, 3 observations (Opus, five reviewers, 547 s, 1,670 s of API time). Both P1 applied: a release's IndexNow counts as sent only when N1 and N2 both pass and no selected URL is held, since a failed key file holds every URL while N2 reads `pass` (release step 3); and a deployment counts when its newest status is `success` or `inactive`, since GitHub marks the previous production deployment `inactive` (KTD2). Every P2 and P3 applied: a selected page the skill skips as `not-200` or `unread` keeps its baseline date (release step 4); a cold deploy-triggered run sends its bounded fallback and exits 0, reversing the devex review's hold on B7 and B8 (§ Decided from evidence); the restore takes the newest artifact across its own attempts and other runs (KTD5); the report pull filters by event and reads the mode from `run-name` (KTD7); `ANTHROPIC_WORKSPACE_ID` is a secret under Decision 1 (a) and (b) and in O1; step 7's wording; the empty-secret row; the report example. Of the observations, O1 reads the branch policy back and children get `UV_EXCLUDE_NEWER`; the residual post-deploy rescore lag is recorded. No owner questions.
- 2026-12-10: amended by agentnative-site-prime with Brett's answers: Decision 1 (Bing, Brave, and "Anthropic API Key - Personal" with its workspace id), Decision 2 (a), and C3 (removed URLs answering 404, 410 or a redirect go to IndexNow in release step 3b, because `submit.py` skips non-200 URLs; found by openseo-exploration). No plan review round: S2's code review covers step 3b.
- 2026-12-10: /compound-engineering:ce-code-review round 1 (S2, #633) started on 8e48904.
- 2026-12-10: /devex-review round 1 (S2, #633) started on 8e48904.
- 2026-12-10: /cso round 1 (S2, #633) started on 8e48904.
- 2026-12-10: /cso round 1 (S2, #633) ended on 8e48904: no P0, no P1, 1 P2, 3 P3 (Opus, 176 s).
- 2026-12-10: /devex-review round 1 (S2, #633) ended on 8e48904: no P0, no P1, 3 P2, 11 P3 (Opus, 267 s).
- 2026-12-10: /compound-engineering:ce-code-review round 1 (S2, #633) ended on 8e48904: no P0, no P1, 4 P2, 3 P3 (Opus, eight reviewers, 828 s). Fixes in 9b79035 and ccabba3; no second round, since no review found a P0 or P1.
- 2026-12-11: updated to that day's state by openseo-exploration at Brett's request: S2 merged to `dev` (#633); K3 and K5 open; the source of A4's order (2546724), Brett's answer of 2026-12-11; the Fleet page as Brett's request record (KTD8); the Brave submission count; the 2026-12-11 Bing pace reading; the two `/fix/` redirects the next release sends in step 3b; Decision 3 (how the next release carries S2), sent to agentnative-site-prime. No review round: no mechanism changed.
- 2026-12-13: revised by openseo-exploration from agentnative-site-prime's brief for Brett's 2026-12-13 picks: C4 (a timer on the Linux server reads Google through gog after each workflow run, then a Claude session with no window rebuilds the Fleet page; not through OpenSEO), C5 (Bing stays IndexNow only) and C6 (Brave unchanged). KTD8, A5, C1, KTD7, What runs where, § Files, § Worse, Budgets and the failure table follow it; L1 (the host checks: checks 1 and 2 passed, and check 3 open: the route's tools exist, but the page's owner blocks unattended reads), K7 (a Google rule in `report.py worse`) and K8 (`request_log.py add --requested-at`) are new; D3 trims D1 and D2 to the Google pass; KTD8 settles D11. K3, K5 and K6 are merged.
- 2026-12-13: /plan-eng-review round 1 started on d575848f, scoped to the 2026-12-13 revision (5ce98f02 to d575848f).
- 2026-12-13: /plan-eng-review round 1 ended on 3c7f1043: issues open, no P0, 1 P1, 8 P2, 5 P3, 4 owner questions (Opus, `claude -p` from a clone, 598 s; outside voice a Plan subagent). All 14 applied: Google alerts cover `F1` for coverage and the queue (P1); K8 skips a repeated copy; the copy runs before the Google read and takes only records from 2026-12-08 on (A1 settles owner question 2); `release.sh` handles every newer run, oldest first; a run with no report artifact is handled, not retried; K7 keeps coverage's states and names its rules `G4` and `G8`; the pass judges its own snapshot copies; the page step gets its own socket, environment, MCP config, result file and 15-minute limit, with no Bash; D3 splits into D3 and D4 (owner question 3); missing-log guards; a weekly preview passed as `--submit-report`; the alert's reach stated; full timestamps in the copy; U-S2's upload condition corrected. Owner question 1 is check 3, with Brett; question 4 (the page's other properties) goes under Not in scope.
- 2026-12-13: /compound-engineering:ce-doc-review round 1 started on 633fb475, scoped to the 2026-12-13 revision (5ce98f02 to 633fb475).
- 2026-12-13: /compound-engineering:ce-doc-review round 1 ended on 698ccbd1: no P0, 1 P1, 5 P2, 8 P3, 4 owner questions (Opus, five reviewers, `claude -p` from a clone, 664 s). All applied: the page sessions get a closed tool list, path-scoped permission rules and a deny-by-default mode (P1); step 6 builds rows from `coverage-input.json` and the Bing and Brave lines from `worse.json`; `state/handled.json` keys runs by (id, attempt); a failed page step leaves steps 3 to 5 running and the run recorded; K8's `status_before` never postdates the request; the prime's hand copy waits for K8; the withholding script's removal moves into S1; the Budgets count, D11's definition, C4's and C5's landing columns, U-K6's scope, K7's G8 source, A5's attribution, and three new Files rows. Owner questions settled from evidence: the rows drop their per-URL Bing date (the host has no per-URL Bing data); the `--changed` fallback, K7's `render` counts and the weekly preview are cut under the smallest-change rule. Questions 1 and 2 (who may view and write a new page, and how its records move) are part of check 3, with Brett. Not applied: the FYI notes on a publish-content check, on a red-workflow streak leaving Google unwatched, and the two residual risks (pass-count debounce, the token's scopes).
- 2026-12-13: Brett's answer on the Fleet page (C7), relayed by agentnative-site-prime, folded in by openseo-exploration: the page keeps its link and renders from its database (new unit PG1, with a side-by-side Brett looks at before the first write); D4 writes one `properties/anc.dev` document instead of publishing the page; L1's check 3 settles to that write. No review round: a design follow-up inside the page steps, which both rounds already covered.
- 2026-12-13: agentnative-site-prime's read-only probe of the `claude-artifacts` guide named the write tool, `db_write` (op `set`, 1 to 50 ops, `ifVersion`); D4's write now passes the previous write's version, and PG1's hand write tests whether a write prompts. No review round.
- 2026-12-19: /compound-engineering:ce-code-review round 1 (S1, #746) started on 2da0671.
- 2026-12-19: /compound-engineering:ce-code-review round 1 (S1, #746) ended on 7e8c8a1: ready with fixes, no P0 or P1,
  one P2 and two P3, all applied in 97988cb. No second round.
- 2026-12-22: agentnative-site-prime added C8, Brett's choice of the machine timer over the Google index plan of 2026-12-21, which is declined.
