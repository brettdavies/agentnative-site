# Architecture decisions

Companion to [`RELEASES.md`](./RELEASES.md). RELEASES.md is the runbook (commands, paths, decision tables). This file
holds the WHY behind those rules: branching model, PR conventions, CHANGELOG generation, rollback, CI design, deploy
filter logic, sandbox-image lifecycle, status-check pitfalls.

Read this when:

- A rule in RELEASES.md doesn't make sense and you're tempted to change it.
- A new contributor asks "why do we do X this way".
- You're adding a new release-flow rule and need to know where it fits the existing model.

## Branching model

### Forever `dev`, ephemeral release branches

`dev` is never deleted, even after a release. The next release cycle reuses the same `dev`. The repo's
`deleteBranchOnMerge: true` setting doesn't touch `dev` as long as `dev` is never the head of a PR. Using a short-lived
`release/*` head is what keeps the setting compatible with a forever integration branch.

Engineering docs (`docs/plans/`, `docs/solutions/`, `docs/brainstorms/`) live on `dev` only. They never reach `main`.
`guard-main-docs.yml` blocks them from PRs targeting `main`, and `guard-release-branch.yml` rejects any PR to main whose
head isn't `release/*`.

### Why the release branch is cut from `main`, never from `dev`

Every release squash-merges into `main`, so `dev` and `main` diverge in history even as their content converges: after
the first release they share only an ancient merge-base. Cutting the release branch from `dev` (or merging `dev` into
`main`) forces a 3-way merge across that divergence: `add/add` collisions on files both sides changed, plus
rename/delete pairs git cannot auto-resolve. The conflict pile is an artifact of the lineage, not of the content
shipping.

Always cut the release branch from `origin/main` and bring `dev`'s content onto it as a forward diff, never by
reconciling histories. The default is the whole-tree overlay (`git checkout origin/dev -- .`, then strip the guarded
set): `main` ships `dev`'s tree minus a small, known exclusion set, so asserting that end-state directly is simpler and
safer than hand-resolving a merge. The overlay commit carries no per-PR history, so the changelog is built from the PRs
merged into `dev` since the previous release (`generate-changelog.py --from-dev-prs`) rather than from the branch's
commits; the result is the same per-PR section a cherry-picked branch would yield. Cherry-picking the dev squash-commits
is kept only as an exception for a release with a stated reason it cannot overlay, at the cost of guarded-path conflict
handling.

Either way, the release must start from a `main` that `dev` fully contains. Security PRs, hotfixes, and config edits
land on `main` first, and both constructions take `dev`'s content for the files they touch, so anything `main` holds
that `dev` never received is reverted by the release. `scripts/release/drift.sh` lists that set and the cut waits until
it is empty.

### Release branches carry the stamp

Branch naming `release/v<version>` (mandatory) names each release branch after the deploy stamp of the `dev` commit it
ships ([`RELEASES.md` § Versioning](./RELEASES.md#versioning)). The stamp's middle number is that commit's committer
time, so release branches sort in cut order, and two cuts in flight have different names whenever they ship different
commits. `generate-changelog.py` reads the version off the branch name, and the postflight backport gate reads it off
the merged branch.

The `guard-release-branch.yml` workflow enforces the `release/` prefix on PRs targeting `main`; the `v<version>` form is
convention-enforced via review and the runbook.

## PR body conventions

### No explainer prose in the body

Every section of a PR body is user-facing substance only: what is changing for the consumer that was not already there —
the **net diff**, not the commit history or intermediate state that produced it. Workflow mechanics (cherry-pick,
regenerate, pre-push gate, CI behavior) is documented in RELEASES.md and `.github/`, NOT in the PR body. Triple-diff
output ("A: 12 files, B: none, C: clean"), leak-check narration ("`guard-main-docs` runs clean", "no guarded paths
leaked"), patch-id cherry-check counts, pre-push gate results, CI check status, exclusion rationale, and other
verification artifacts stay local; anomalies get fixed before push, not audit-trailed in the body.

The PR body is read by humans reviewing what shipped. Workflow mechanics and tool-fix provenance are noise from that
perspective; they belong in this file, the script outputs, and the commit history respectively.

### Why `feat`/`fix` are preferred over `chore`

`cliff.toml` skips `^chore` (and `^style` / `^test` / `^ci` / `^build`) regardless of body content. Mistyping a
user-facing change as `chore` silently strips it from release notes. Prefer `feat` / `fix` when the change has any
user-observable effect (config defaults, env vars, default behaviors).

### Why required-when-empty sub-headers

`Related Issues/Stories` has four labels (`Story:` / `Issue:` / `Architecture:` / `Related PRs:`). `Files Modified` has
four sub-headers (`Modified` / `Created` / `Renamed` / `Deleted`). All four must appear in every PR, even when empty;
write `- None.` or `n/a` rather than deleting the label. Reason: scanners and humans both rely on a known section shape.
Conditionally-absent sections force every reader to mentally check "did the author skip this or does it not apply?"

### Why no AI attribution

`Co-Authored-By: Claude …`, `🤖 Generated with [Claude Code]`, or any similar AI-attribution trailer is banned from
commit messages and PR bodies. Commits and PRs stand on their own technical content. Attribution trailers are noise and
they age poorly as tools shift.

### Why no hard line wraps

Author each paragraph and each bullet as one logical line, however long. GitHub soft-wraps for display. Hard wraps
within prose produce visible mid-sentence breaks in some renderers and interfere with the prose-check pipeline: Vale's
line-anchored output reports findings against split lines, LanguageTool's input handling can choke on certain
control-char interactions. The auto-format hook skips `/tmp/` paths so the body keeps its authored shape; don't undo
that with manual wrapping during composition. Same rule applies to commit messages composed via heredoc.

### Why release-PR bodies repeat changelog entries from upstream PRs

The release PR carries the same `### Added` / `### Changed` / `### Fixed` bullets as the feature PRs it ships. The
repetition is intentional and harmless: `cliff.toml`'s `^release` skip prevents the release-PR squash commit from being
double-counted in any future regeneration.

### Why internal-tooling commits don't appear in `## Changelog`

`chore(cliff): ...`, `chore(prose-check): ...`, and similar internal tooling commits don't appear in the PR body's
`## Changelog`. They are not user-facing. They belong in commit history and in the Files Modified / Key Details sections
of the PR body, not in the source-of-truth release notes.

## Triple-diff verification

The release-PR procedure runs three diffs (A: main→release, B: release→dev for non-doc paths, C: dev→main) plus, on a
cherry-picked branch, a patch-id cherry check. This is belt-and-suspenders because missed cherry-picks have shipped to
`main` on this and sibling repos before, and the file-level diff in B alone doesn't catch the patch-id false-negative
class.

### Why the guarded set resolves from the workflow

`guard-main-docs` is what CI enforces on a PR to `main`: the reusable workflow's hardcoded base list plus this repo's
`extra_paths`. Every hand-kept copy of that union (runbook, checklist, preflight script) drifted from it, and a copy
that omits a guarded path reports a real leak as clean while CI turns red after the push.
`scripts/release/guarded-paths.sh` reads `extra_paths` out of the caller workflow and adds the base list, so registering
a path in the workflow is the only edit a new guarded path needs. The base list is the one copy that still needs a
manual edit when the reusable changes, because it lives in another repo. Entries are globs with one rule set shared by
the reusable and the script (`**/` any depth, `*` and `?` within a segment, trailing slash guards the subtree), so
`**/.agent/` guards that directory wherever it appears and the two never disagree about what is guarded.

### Why the release enumerates what it adds

The leak check screens the diff against the registered set, so it says nothing about a category nobody registered. A new
engineering directory or a stray note under `docs/` passes the local check and `guard-main-docs` alike; that is how
`docs/TODOS.md` and `docs/designs/` reached an open release with a green guard-docs. Step D lists every `docs/` file and
every markdown file the release adds to `main` outside the guarded set and puts them in front of a human; each one needs
a reason to ship, or it gets registered in `extra_paths` and dropped from the branch. Root-level markdown is in scope
because an agent-facing glossary at the repo root is exactly the kind of addition a `docs/`-only listing misses.

### Why patch-id cherry-check output is noisy

In a squash-merge workflow, `git cherry HEAD origin/dev` produces many `+` lines that need human triage. They do NOT
auto-block the release. Expected sources of false positives:

1. **Historical commits squash-merged in prior releases.** The squash commit on main has a different patch-id than the
   dev commits it consolidates, so old commits show as `+` forever. Anything older than the previous release tag is
   almost always this.
2. **Cherry-picks where conflict resolution stripped guarded paths** (`docs/plans/`, `docs/brainstorms/`, etc.) or
   otherwise altered the tree. Same source-code intent, different patch-id.
3. **Intentionally skipped commits**: docs-only commits, release-prep backports, revert-and-redo prep steps.

A real miss looks like: a recent feat/fix/chore commit on dev whose *file content* is not yet on main. To triage a `+`
line:

```bash
git show <sha> --stat                       # what did it touch?
git diff origin/main..HEAD -- <those-files> # already on release?
```

If every touched file is guarded (`docs/plans/`, `docs/brainstorms/`, etc.) OR the content is already on main via a
prior squash, it's a false positive: no action. Otherwise cherry-pick the commit and re-run the triple-diff.

## CHANGELOG generation

### Generated, never hand-written

`scripts/generate-changelog.py` (vendored from the `github-repo-setup` skill, with the repo-local `cliff.toml`) is the
only sanctioned way to update `CHANGELOG.md`. On the overlay-built release branch it runs as `--from-dev-prs`: the PRs
merged into `dev` since the previous release are the entries, and each PR's body supplies its
`## Changelog → ### Breaking changes / Added / Changed / Deprecated / Fixed / Documentation` subsections (with author
and PR-link attribution). On a cherry-picked branch it runs `git-cliff` first to prepend a versioned entry from the
branch's commits, then expands the same way. Either way the version comes from the branch name, `release/v<version>`.

If a PR's body has no `## Changelog` section at all, its title becomes a `Changed` bullet, except for `chore`, `ci`,
`build`, `style`, and `test` PRs, which stay out unless they carry a `## Changelog` of their own. A PR that leaves its
`## Changelog` heading empty, as the template allows for a change that is not user-facing, adds nothing whatever its
type. To fix a wrong CHANGELOG entry, fix the input: edit the squash-merged PR body, then re-run the script. Do **not**
edit `CHANGELOG.md` directly.

### Why backport `main` → `dev` after publish

Once the release has merged and the tag and GitHub Release exist, `CHANGELOG.md` on `main` needs to reach `dev`, so the
next dev work starts from the released baseline and the next release's preflight diff-B stays quiet. The overlay also
depends on it: step 2 removes every file only `main` has, so a changelog `dev` never received would be deleted by the
next release.

The backport is a PR opened by `scripts/sync-dev-after-release.sh`, never a merge of `main` into `dev` and never a
direct push. The squash-merged branches share no recent history, so a merge conflicts on every file both sides touched,
and a direct push to `dev` bypasses its required status checks. The script copies `CHANGELOG.md` from `main`, writes no
`package.json` version (the tag is the version), and opens the PR; the postflight backport gate treats that merged PR
as the durable signal that the backport ran.

The script discovers other release-only edits rather than listing them. Release branches take edits for reasons nobody
predicts (a doc fix, a reverted payload, a deleted config), each such edit lands against `main`'s base, and a fixed list
misses it silently; the next release's overlay then restores `dev`'s copy over `main`'s and undoes the edit. The
previous `v*` tag, the last point the two branches agreed, bounds discovery, so it cannot revert `dev`'s unreleased
work: a path whose `dev` copy still matches that tag counts as release-prep and the script adopts it, while a path both
branches changed counts as contested, and the script reports it and adopts it only when the operator names it
(`--only PATH`) or takes every contested path (`--include-contested`). Guarded paths never enter discovery, since they
live on `dev` by design.

### Rollback

Rollback happens at the surface users consume (the production Worker deployment), not in git. `wrangler rollback`
re-points traffic at an earlier deployment in seconds and is reversible; rewriting `main` is neither, and the release
flow exists so that `main` only ever moves forward through a PR. After the rollback, the fix or revert lands through
`dev`, a release branch, and `main` like any other change, so the branch reconverges with what is live. Recording the
last-good deployment id before the release is what makes the rollback a single command under incident pressure. Two
platform limits bound it: a DO migration cannot be rolled back across (see
[§ DO migrations are one-way walls](#do-migrations-are-one-way-walls)), and a rolled-back Worker keeps serving only
while the container image tag it references stays in the registry (see
[§ Image-retention discipline](#image-retention-discipline)).

## Prose scrubbing scope

Pre-push covers `*.md` files in the repo via Vale + LanguageTool. Three release-flow artifacts live outside that net and
need a manual scrub before they ship:

- **PR bodies**: `gh pr create` and `gh pr edit` send body text directly to GitHub; pre-push has no reach there.
- **`CHANGELOG.md`**: a generated artifact built from upstream PR bodies; it inherits whatever prose those PR bodies
  carry, so scrubbing happens at generation time on the release branch.
- **Release-PR bodies**: the `release/*` PR to `main` carries contributor-authored wrap-up text composed after
  `CHANGELOG.md` has been generated, and the same out-of-repo gap applies.

Scrub-before-submit (author in `/tmp/`, scrub there, submit via `--body-file`) avoids the round-trip of "submit, scrub,
edit, scrub again". Every fix lands locally and the public PR sees only clean text. The auto-format hook skips `/tmp/`
paths so the body keeps its authored shape and no soft-wrapping is injected.

For a `CHANGELOG.md` finding, fix the upstream PR body (which `generate-changelog.py` re-fetches every run) and
regenerate. Hand-editing `CHANGELOG.md` directly produces drift the next regeneration overwrites.

## Docs-only deploy filter

The `paths-ignore` filter on the `push` trigger skips deploy when a commit only touches paths the build doesn't ingest.
The filter is symmetric across `dev` and `main`. In practice the `main` side is mostly theoretical:
`guard-main-docs.yml` already blocks `docs/plans|solutions|brainstorms|reviews/**` from reaching `main` via PR, and the
remaining ignored paths (root `*.md`, `DESIGN.md`, `docs/TODOS.md`) don't change build output; wrangler would redeploy a
bit-identical Worker.

If a future case needs unconditional main-branch deploys, swap the workflow-level filter for a job-level changed-files
check. The `workflow_dispatch` trigger is unaffected by `paths-ignore`, so manual redeploys always work regardless of
what changed.

## Sandbox image releases

### Soak-then-promote default

Most image changes go through a staging-soak cycle before reaching production. This protects prod from any sandbox
regression that only surfaces under real install traffic. The two `wrangler.jsonc` image pins (top-level prod,
`env.staging.containers[0].image`) are independent CF resources with separate version histories; they may legitimately
differ during a soak.

After merge to dev, CI deploys `agentnative-site-staging` to the new image. Soak: observability, integration tests, real
traffic on the staging.workers.dev URL. When the image is ready to ship, a release PR adds one promotion commit that
bumps the top-level pin to match staging.

### Lockstep-bump shortcut (low-risk only)

For image changes that don't need a soak (base-image security patch, dependency-only update with no behavior delta),
update BOTH pins in the same feat PR. The dev-targeting PR has equal pins from the start; the eventual release PR
carries equal pins; staging and prod deploy the new image in lockstep. The CI guard accepts this because both pins exist
in the registry on every PR.

Use the soak-then-promote default for any change that touches sandbox behavior: package manager additions, runtime
version bumps, `anc` upgrades, `cargo-binstall` upgrades, anything in `docker/sandbox/Dockerfile` past the base-image
FROM line.

### Deploy never rebuilds

`wrangler deploy --env staging` (and `wrangler deploy` on main) against the fully-qualified registry URI does NOT
trigger a rebuild. The image was already published during the local `wrangler containers build -p` step. Build is
decoupled from deploy: a Worker code-only deploy never rebuilds the image, and an image-only release never reships
Worker code unintentionally.

### Image-retention discipline

NEVER delete a tag from the CF managed registry that backed a shipped Worker version. Deletion silently breaks
`wrangler rollback` for any version that referenced the image (per
[Containers Limits](https://developers.cloudflare.com/containers/platform-details/limits/)). The 50 GB account-wide cap
is a quarterly prune review, not a routine cleanup. When a release tag ships, record the pair
`<git-tag> <-> <registry URI>` in the release commit body so the inventory survives.

Retention is what makes soak-then-promote safe: while a new image is soaking on staging, the prod pin still references
the previous release's tag, and that tag must remain in the registry for prod to keep serving.

### DO migrations are one-way walls

The first Worker version that applied `migrations[].new_sqlite_classes: ["Sandbox"]` (`v1`) cannot be rolled back across
that boundary via `wrangler rollback` (per
[Versions and deployments / Rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)).
Treat DO-migration commits as milestone releases that get an explicit reviewer note.

The only path past the wall is a follow-up migration with `deleted_classes: ["Sandbox"]` on a Worker version that no
longer references the DO binding. The Cloudflare platform destroys the durable storage attached to the deleted class as
part of applying the migration; this is a platform behaviour, not a project choice. The R2 score cache survives because
it lives on a separate binding (`SCORE_CACHE`). The kill-switch flag (`SCORE_KV.scoring_disabled`) and rate-limit
counters live on KV / rate-limit bindings and are also untouched. The only data loss is whatever the `Sandbox` DO's
SQLite storage held at the moment the `deleted_classes` migration applies.

Cross-migration recovery is therefore non-trivial: applying the rollback once destroys data, and re-introducing the
`Sandbox` class later requires a fresh migration tag (`v3-restore-sandbox` or similar; `v1` cannot be reused). The
rehearsal exists to prove the sequence works on staging before any prod cut depends on it, and to make the data-loss
cost concrete (the evidence table in `RELEASES.md` records DO instance counts at each step). Skipping the rehearsal is
what makes the first prod incident unrecoverable in practice.

### GHA fallback

If a local build is impossible, set `image:` to a Dockerfile path (`./docker/sandbox/Dockerfile`) and let
`cloudflare/wrangler-action` build inline on `ubuntu-latest` (~60-130s cold per deploy; no GHA-side layer cache; push is
auto-skipped when the existing tag still matches). This is a fallback, not the primary path; the local-build-once flow
is what the deploy workflow assumes.

### R2 score-cache lifecycle

Plan U7 caches successful live scorecards under `scores/{binary}/{anc-version}.json` in the `SCORE_CACHE` R2 bucket. A
7-day lifecycle rule reaps stale entries at the bucket level rather than per-write, keeping
`Cache-Control: public, max-age=300` on every object so CDN edges don't over-cache while the R2 origin holds the long
TTL.

The rule name (`scores-7day-ttl`) identifies the rule for future updates or removal. The prefix (`scores/`) scopes the
TTL so future writes under a different prefix in the same bucket are NOT affected. If a future change adds a new prefix
(e.g., `audit-logs/`), set up a matching lifecycle rule for it deliberately rather than broadening this one.

The `tests/wrangler-config.test.ts` drift-guard scans the RELEASES.md section for the exact literal command so a future
regression on the syntax surfaces in CI.

### Post-deploy smoke scope

The CI smoke step after staging deploys (`/api/score` with the `ripgrep` slug, asserting the response triad and
`registry_hit`) deliberately covers the registry-fast-path only. The motivation is two-sided.

First, the registry-fast-path is the surface every other branch of the pipeline depends on: if the curated
`/api/score?input=ripgrep` doesn't return `{ scorecard, spec_version, site_spec_version, anc_version, auditor_url }`, no
downstream tier works either. Failing the deploy on this surface catches the broadest class of regressions in the
shortest run time.

Second, the alternative branches each carry a cost the smoke step shouldn't pay on every deploy. Live-sandbox dispatch
spins a Container instance and pulls from package registries; doing it on every staging deploy multiplies billable
egress and surfaces ecosystem-dependency flakes as red builds. Gate behaviour (Turnstile bouncing, rate-limit
exhaustion) is a contract assertion that lives in unit tests, where it can be exercised deterministically without
external infrastructure. The opt-in `homepage-score-live` e2e suite covers the live round-trip on a manual / nightly
cadence where the cost and the latency are acceptable.

The smoke is therefore a high-leverage tripwire, not a full pipeline test. When it fails, the deploy is wrong; when it
passes, the deploy is at least serving the response triad to a curated input, not a proof that the live path works.

The live-path verification is preflight, not CI. The manual pre-release checklist at
[`RELEASES-PREFLIGHT.md` § Live-scoring Sandbox DO path (mandatory)](./RELEASES-PREFLIGHT.md#live-scoring-sandbox-do-path-mandatory)
runs once before every `release/*` PR with a fresh non-registry binary against staging, after waiting for the container
app to reach `STATE = ready`. The cost / flakiness tradeoff above is why it stays manual; the preflight cadence is why
the gap doesn't ship to production. The 2026-06-01 rename-vs-container coordination incident (documented at
[`docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md`](./docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md))
is the reason the preflight check is mandatory rather than advisory.

## MCP endpoint rate limits and cost gates

`POST /mcp` ships with two rate-limit bindings and one structural cost rule. The shape isn't accidental; each piece
exists because the alternative was worse.

### Why `score_cli` never bypasses the cache

The MCP surface has no `force_refresh` flag and no path that forces a fresh audit on an already-cached binary. The
obvious alternative (one tool with a `force` parameter) was rejected because it makes cost opaque to the caller. An
agent that sees a single `score_cli` tool with a boolean parameter cannot reason about which calls are cheap and which
are metered; the agent's prompt would have to encode the rule "set `force: false` unless you really need a fresh audit",
and prompts decay. A two-tool split (`get_scorecard` cheap, `score_cli` metered) makes the cost signal structural: the
tool selection IS the cost declaration.

The rule is contract, not enforcement at the platform layer. A future PR that adds a "force refresh" parameter would
silently break the cost model — there is no Cloudflare-side guard that would block the deploy. The regression guard is
`tests/worker-mcp-audit.test.ts`, which asserts that a cache hit on `score_cli` returns `audited: false` rather than
running the container. Any change that makes that test pass while running the container has broken the contract.

The honest framing for an operator: `score_cli` is "rate-limited" only in the sense that the cache is universally
respected. If the cache were bypassable, `MCP_AUDIT_LIMITER` would become the load-bearing cost ceiling and a single
malicious caller with a fresh binary per request could drain the audit budget. The cache rule is what makes the
audit-limiter ceiling tractable.

### Why two separate rate limiters

The dispatch tier and the audit tier have order-of-magnitude different costs per request. A single limiter sized for the
cheap tier (60 req/min) would let an attacker burn the audit budget at sixty containers per minute. A single limiter
sized for the expensive tier (5 req/hour) would make the read-only catalog tools unusable for legitimate agents.

`MCP_LIMITER` (60 req / 60s per IP) gates every `POST /mcp`. It exists because a small flood of cheap read calls matters
for Workers CPU time and dispatch latency, but the per-request cost is bounded. A shared `anon` bucket on missing
`cf-connecting-ip` is acceptable here: read-tier abuse degrades the surface but does not bill the operator
significantly.

`MCP_AUDIT_LIMITER` (5 req / 60s binding burst floor + KV-backed hourly window) gates only `score_cli` cache-miss
audits. The two layers exist because Cloudflare Rate Limiting only accepts `period: 10 | 60` seconds. The plan's "5 per
60 minutes" ceiling cannot be expressed in the binding alone; the binding holds the burst floor and an application-side
KV window in `SCORE_KV` (`mcp_audit:<hmac>:<hour_bucket>`, 2-hour TTL) enforces the hourly ceiling. **No anon fallback
at this tier** (KTD-4 of the MCP plan): a request with no `cf-connecting-ip` returns `-32099` immediately rather than
consuming a shared bucket, because container-run cost is non-trivial and a shared anon audit budget is a DoS vector.

The two-layer enforcement has a small TOCTOU race between the binding read and the KV write inside `score_cli`. The race
is bounded by the binding burst floor above it; worst-case overshoot is handfuls of audits per hour, not orders of
magnitude. Tightening the race would require a Durable Object counter per IP, which trades the race for permanent
single-writer latency on every audit; the cost / correctness tradeoff favors leaving the race in place until visitor
data shows it matters.

The "5 per 60 minutes" and "60 per 60 seconds" numbers are both pre-data placeholders sized from streamsgrp parity.
Review at 14 days of `mcp.request` log volume. The structure (binding floor + KV hourly window for audits; simple
binding for reads) survives any retuning; only the ceilings move.

### Why two kill switches instead of one

`MCP_ENABLED` and `MCP_LIVE_SCORING_ENABLED` are independent because the two failure modes they cover are independent.

A surface-level emergency (security issue, schema bug, abuse pattern at the dispatch layer) needs the whole `/mcp`
branch offline. `MCP_ENABLED=false` returns `503 Service Unavailable` with `Retry-After: 3600` and a plain-text body. No
JSON-RPC envelope, because the surface is off, not in-error; an agent that gets a 503 should back off, not retry within
a JSON-RPC handler.

A cost-level emergency (audit budget overrun, container instability surfacing only on `score_cli` runs) needs the
expensive tool off but the read tier alive. `MCP_LIVE_SCORING_ENABLED=false` starts no audit. A stored scorecard is
still answered, and an input with none returns `isError: false` with `audited: false` and a message that names no next
tool, because a `get_scorecard` miss names `score_cli` and naming either one would loop. Read tools (`list_tools`,
`get_principle`, etc.) keep serving.

Collapsing the two into a single switch would force the operator to choose between losing the catalog and losing the
audits. The split lets the cost emergency cost the operator nothing visible on the read surface.

## Wrangler env inheritance traps

Wrangler's per-env config inherits some keys from the top-level and not others. Mismatched expectations on either side
produced a real production incident on this repo (the 2026-04-30 routing-drift bug: every
`wrangler deploy --env staging` was silently re-attaching `anc.dev` to the staging Worker because `env.staging`
inherited the top-level `routes` array). The current `env.staging` block carries explicit overrides for every
inheritable key so the inheritance behavior is deliberate and visible, not silent.

### Inheritable keys: explicit override required

These keys inherit from top-level when absent under `env.staging`. The current block overrides each one.

- **`routes`** (load-bearing): empty `[]` array breaks the inheritance. Without the override, `env.staging` inherits the
  top-level `[{pattern: "anc.dev", custom_domain: true}]` and every `wrangler deploy --env staging` re-attaches anc.dev
  to the staging Worker. This is the 2026-04-30 routing-drift incident; the explicit `routes: []` under env.staging is
  the fix.
- **`triggers`** (prophylactic): empty `{crons: []}` override. There are no production cron schedules today, but
  `triggers.crons` inherits the same way `routes` does. The empty array forces a deliberate decision when a top-level
  schedule is added.
- **`vars`** (REPLACE semantics): when `env.staging.vars` exists, it fully replaces the top-level `vars`, not
  deep-merged. Staging carries the always-pass Turnstile test `sitekey` (`1x...AA`), which correctly isolates staging
  from the real production `sitekey`. Any future top-level `vars` addition must be mirrored under `env.staging.vars` or
  staging won't see it.

### Non-inheritable keys: mirror under env.staging

These keys do NOT inherit; `wrangler` warns when they're absent under an env. The staging block mirrors each one with
staging-specific values:

- `durable_objects`, `containers`, `migrations`, `ratelimits`, `r2_buckets`, `kv_namespaces`,
  `analytics_engine_datasets`.
- Staging-side values diverge from prod on resource identifiers (R2 bucket suffix `-staging`, distinct rate-limit
  namespace IDs `1002`/`1004`, distinct Analytics Engine dataset `anc_live_score_staging`) so prod and staging traffic
  stay isolated.

### Container app naming

The container app name doesn't follow wrangler's automatic `<worker>-<env>` env-suffix convention; the staging block
needs an explicit `name: "agentnative-site-staging"` so the container app derives as `agentnative-site-staging-sandbox`
and is distinct from prod's `agentnative-site-sandbox`. Without the explicit name, the derivation collides and a
`wrangler deploy --env staging` would target the production container app.

## CI workflow split

### Why the stub workflow exists

Required status checks + `paths-ignore` is a known
[GitHub Actions sharp edge](https://docs.github.com/en/actions/using-jobs/using-conditions-to-control-job-execution): if
the workflow is filtered out for a given PR, the required check shows as "Expected" forever and the PR can't merge. The
stub workflow (`ci-stub.yml`) fires exactly when `ci.yml` is filtered, emits the same check context as a no-op success,
and unblocks the PR.

### The paths-ignore invariant

`ci.yml`'s `paths-ignore:` list and `ci-stub.yml`'s `paths:` list must stay identical. Drift creates gaps (no workflow
fires → required check never reports → PR stuck) or benign double-runs on mixed PRs. A comment in both files calls this
out explicitly.

### Status-check context strings

The `required_status_checks[].context` strings in `protect-main.json` must match exactly what GitHub publishes for each
check:

- **Inline job** (with `name:` field): published as just `<job-name>` (no workflow-name prefix).
- **Reusable-workflow caller** (`uses: .../foo.yml@ref`): published as `<caller-job-id> / <reusable-job-id-or-name>`.

Mixing these produces a stuck-but-green PR: all actual checks report green, but the ruleset waits forever on a context
that will never appear. Confirm the real contexts after a first CI run with:

```bash
gh api repos/brettdavies/agentnative-site/commits/<sha>/check-runs --jq '.check_runs[].name'
```

## Visual-fidelity gates

Two visual-regression rules apply to any change touching CSS, layout, or rendered output: a "browser-verify before done"
agent-side rule (working today) and a Playwright snapshot diff in CI (planned, deferred until the design system
stabilizes). Both live in [`AGENTS.md` § Visual fidelity](./AGENTS.md#visual-fidelity), the source of truth. A release
that didn't satisfy those gates upstream isn't unblocked by the CI pipeline being green.

## Why the release branch deploys to staging

Staging deploys from `dev`. A release branch is `dev`'s tree minus the guarded paths, so the two build the same artifact
whenever the strip is inert, and a preflight run against `dev`-on-staging then does describe the release. The condition
is the problem: it holds for docs and prose config, and it stops holding the first time a guarded path reaches the
build. Deploying the release commit costs one workflow dispatch and removes the inference. The equality is worth
measuring rather than assuming, and it is cheap to measure: build both trees and compare the emitted files. On
2026-09-15 they differed only in two build timestamps.

The deploy has to land before the live gates, and the container rollout has to finish before them too, because
Cloudflare reports `wrangler deploy` success while instances are still draining. A gate that races the rollout reads a
warm OLD-image instance and fails in a way indistinguishable from a real defect.

Dispatch it with `--ref <release branch>`. A `workflow_dispatch` takes its workflow definition from the ref it is
dispatched against, which defaults to the repository's default branch, while `-f ref=<sha>` only moves what the job
checks out. The two therefore come apart exactly when a release changes the deploy workflow: `main`'s copy of a
post-deploy smoke runs against the release's build and rejects it. The 2026-09-15 release found this the first time the
step ran, when `main`'s link smoke, which greps the whole tool payload, rejected an envelope whose attached scorecard
names the canonical host on purpose. The release's own copy of that smoke reads the minted URLs instead and passes.

## Why the live e2e suites gate the release

`deep-check.yml` runs the four live Playwright projects on a schedule against `main`. That is the right place for them,
since they need a deployed Worker and make real outbound probes, but it means they validate the release that already
shipped. The PR gate runs `bun test` only. Between a contract change merging to `dev` and the next release, then,
nothing live asserts the browser flow, the negotiated surfaces, the MCP transport as a client drives it, or the
skip-Worker cache classes.

That window closed badly on the 2026-09-15 unified-funnel release. The last scheduled run against `dev` was 2026-09-11
and it had failed. Run against staging at release time, `edge-hit` would not start at all: two tests shared a title and
Playwright refuses a whole project on that, so the only proof of the per-result cache classes had been inert since they
landed. `staging-mcp` and `web-audit` each asserted fields the release had deliberately moved.

Two lessons are baked into the gate. It reads Playwright's counts rather than its exit status, because a project that
refuses to start exits non-zero with no failing test and a zero count: a shape that reads as "the suite failed" when it
means "the suite never ran". And a red suite here is a stale test until proven otherwise: every one of these projects
consumes a wire contract, so the release that renames a field is exactly the release whose suites go red. All five
failures on 2026-09-15 were stale consumers; none was a product defect. Trace each one to the source before treating it
as either.

## Skill releases

`/skill.json` and `/skill` advertise the `agent-native-cli` skill, which lives in this repo under
`skill/agent-native-cli/` and ships as one archive built from its git-tracked files. Surface contract in `DESIGN.md`
§3.9.

**Why identity gates the release, not the PR.** A package's bytes change whenever any tracked file under the skill
directory changes, and hosts and `anc` install by the archive's SHA-256. Two different archives under one version would
make `anc skill update` report "up to date" while the bytes differ, and `bin/check-update` compares versions only. The
`build` group's gate therefore refuses a release whose package differs from production's at the same version. It runs on
the release build, because only that build is what production will serve.

**Why a fixed archive.** The builder writes sorted `ustar` entries with fixed owner, `mtime`, and modes from the git index,
inside a stored-block gzip with a fixed header. The bytes depend on the tracked tree and its index modes alone, never on
the machine, the day, or the compressor version, so the digest in the record is reproducible from the commit and the
release gates can compare digests between builds and between environments.

**Why the update check reads a pointer.** Update detection at install sites is delegated to the skill bundle's
`bin/check-update`, which compares the local `VERSION` against `/.well-known/agent-skills/agent-native-cli/VERSION`. The
pointer is a one-line file served `text/plain` with a short cache, so a check costs one small request and never touches
the archive.

**Why five purged URLs and an archive that is never purged.** The record, the install page and its markdown twin, the discovery
index, and the version pointer are mutable: each is cached at the edge (`/skill.json` for 24 h `s-maxage`), and
without a purge a visitor sees the previous version for a day. The archive's URL names its version and its bytes are
immutable, so it is cached `immutable` and never purged. A version that reached production is never reused, because a
cached or installed copy of it must stay the bytes its digest names.

**Why a rollback past 0.8.0 is refused.** From `anc` 0.8.0 on, the installer reads only the archive-shaped record. A
record from before the archive is git-shaped, and every 0.8.0 install refuses it with `record-invalid`. A bad release is
therefore fixed forward with a higher version.

## Related docs

- [`RELEASES.md`](./RELEASES.md): operational runbook (commands, paths, decision tables)
- [`RELEASES-PREFLIGHT.md`](./RELEASES-PREFLIGHT.md): pre-cut checklist gating the release-branch cut
- [`RELEASES-POSTFLIGHT.md`](./RELEASES-POSTFLIGHT.md): post-deploy checklist, last-good identifier, backport
- [`AGENT.md`](./AGENT.md): onboarding, repo conventions, tool-site sequencing
- [`DESIGN.md`](./DESIGN.md): design system and build contract
- [`docs/TODOS.md`](./docs/TODOS.md): deferred work (not in v0 scope)
