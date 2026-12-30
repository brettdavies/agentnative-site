<!-- canonical: version-scheme site -->
# Releasing agentnative-site

Operational runbook. Rationale lives in [`RELEASES-RATIONALE.md`](./RELEASES-RATIONALE.md).

```text
feature branch → PR to dev (squash merge)
              → deploy.yml publishes to staging (agentnative-site-staging.*.workers.dev)
              → overlay onto a release/* branch cut from main
              → PR to main (squash merge)
              → deploy.yml publishes to production (anc.dev)
```

Code reaches `dev` and `main` only through a PR, so every shipped change carries a PR number in its squash commit
message. `main` enforces this in its ruleset. `dev` does not, because the [dev-direct exception](#dev-direct-exception)
below names path categories that are committed straight to `dev` by design: they never ship to `main`, so a PR adds
review ceremony to something no release will ever carry.

## Branches

| Branch                       | Role                                    | Lifetime                                    | Protection                           |
| ---------------------------- | --------------------------------------- | ------------------------------------------- | ------------------------------------ |
| `main`                       | Production. Only release commits.       | Forever.                                    | `.github/rulesets/protect-main.json` |
| `dev`                        | Integration. All feature PRs land here. | Forever. Never delete.                      | `.github/rulesets/protect-dev.json`  |
| `feat/*`, `fix/*`, `chore/*` | Feature work.                           | One PR's worth. Auto-deleted on merge.      | None. Squash into dev freely.        |
| `release/*`                  | The head of a dev → main PR.            | One release's worth. Auto-deleted on merge. | None.                                |

→ Rationale: [`RELEASES-RATIONALE.md` § Branching model](./RELEASES-RATIONALE.md#branching-model).

## Daily development (feature → dev)

```bash
git checkout dev && git pull
git checkout -b feat/short-description
# ... work ...
git push -u origin feat/short-description
gh pr create --base dev --title "feat(scope): what changed"
# Wait for CI. Squash-merge (PR_BODY becomes the dev commit message).
```

- **Commit style**: [Conventional Commits](https://www.conventionalcommits.org/).
- **PR body**: follow `.github/pull_request_template.md`. See [§ PR body](#pr-body).
- **PR body prose scrub**: see [§ Prose scrubbing](#prose-scrubbing).

### Dev-direct exception

Paths that live only on `dev` and never ship to `main` can be committed directly to `dev` without a feature branch or
PR. The `guard-main-docs` workflow blocks them from `main` PRs regardless. The exception applies to:

- Engineering docs: `docs/architecture/`, `docs/brainstorms/`, `docs/designs/`, `docs/ideation/`, `docs/plans/`,
  `docs/research/`, `docs/reviews/`, `docs/solutions/`, `docs/TODOS.md`, and anything under `.context/`.
- Prose-check stack: `styles/`, `.vale.ini`, `scripts/prose-check.sh`, `scripts/check-banned-fonts.sh`,
  `scripts/scoring/`.

`scripts/release/guarded-paths.sh` prints the authoritative set, resolved from the workflow. Run it rather than trusting
this list, which is a reading aid.

The standard feature → PR → squash-merge flow remains required for everything else, including consumer-facing markdown
(README, AGENTS, CONTRIBUTING, the release runbook).

## PR body

Every PR uses `.github/pull_request_template.md` verbatim. Six sections, no inventions: `## Summary`, `## Changelog`,
`## Type of Change`, `## Related Issues/Stories`, `## Files Modified`, `## Testing`.

- **No explainer prose anywhere in the body.** User-facing substance only.
- **Summary describes the net diff only** — what merged `main` looks like vs the base branch. Not commit history,
  intermediate state, or cherry-pick mechanics.
- **Zero verification artifacts in the body.** No triple-diff stats, leak-check output ("`guard-main-docs` runs clean"),
  patch-id cherry-check counts, pre-push gate results, CI status, or prose-scrub findings. Anomalies get fixed before
  push, not audit-trailed.
- **Changelog** subsections (`### Breaking changes` / `### Added` / `### Changed` / `### Deprecated` / `### Fixed` /
  `### Documentation`, the six headings of [§ Versioning](#versioning)): 1-5 bullets each, delete empty subsections,
  each bullet starts with a verb.
- **Type of Change**: one checkbox. Prefer `feat`/`fix` over `chore` for any user-observable change.
- **Related Issues/Stories**: four labels (`Story:` / `Issue:` / `Architecture:` / `Related PRs:`). All four required
  even when empty (`- None.` / `n/a`).
- **Files Modified**: four sub-headers (`Modified` / `Created` / `Renamed` / `Deleted`). All four required even when
  empty.
- **No AI attribution** in commits or PR bodies.
- **No hard line wraps**: one logical line per paragraph or bullet.

→ Rationale: [`RELEASES-RATIONALE.md` § PR body conventions](./RELEASES-RATIONALE.md#pr-body-conventions).

## Versioning

The marked lines below are github-repo-setup's site section of `references/versioning.md`, which the drift check
compares, and line 1 declares the scheme.

<!-- canonical:begin versioning-site -->

This site's version is a deploy stamp, `<base>.<epoch>-g<sha7>`, tagged `v<version>`. Each release carries it in its
tag, its GitHub Release, its `CHANGELOG.md` section, and the backport to `dev`.

- `<base>` is `SITE_VERSION_BASE` in `scripts/release/release.env`, the site's major.minor. The maintainer raises it by
  hand, and it never goes down.
- `<epoch>` is the committer time, in Unix seconds, of the `dev` commit the release is cut from.
- `<sha7>` is the first seven characters of that commit's sha.

`scripts/release/site-version.sh` computes it, and every caller runs the helper rather than rebuilding the format: the
cut names its branch and changelog section from it, and preflight checks the changelog heading with
`site-version.sh --verify`. The site's release workflow must have `origin/dev`, through an explicit
`git fetch origin dev` or a checkout with `fetch-depth: 0`, and must run `scripts/release/site-version.sh --verify` on
the tag it releases before it publishes. `cliff.toml`'s `tag_pattern` region names the stamp too,
`^v[0-9]+\.[0-9]+\.[0-9]+(-g[0-9a-f]{7})?$`, so git-cliff reads each stamp tag as a release. The same commit always
gives the same version, and the helper refuses one that does not sort above the newest tag. The changelog keeps its six
headings (`Breaking changes`, `Added`, `Changed`, `Deprecated`, `Fixed`, `Documentation`) for the notes; they set no
version.

<!-- canonical:end versioning-site -->

The stamp names a release; no page displays it. The footer shows the spec version the site's principle pages are
reconciled to (see [`AGENTS.md` § Authoritative scope](./AGENTS.md#authoritative-scope)), and `/changelog` heads each
release's entry with the day it merged.

## Releasing dev to main

**Before step 0 — refresh the pass-rate snapshot.** `/pass-rates`, the guides and the fix pages print the share of the
curated web leaderboard that passes each check, read from `src/data/web-audit/pass-rates.json`. A release branch
overlays `dev`'s tree, and `src/data/` is outside the [dev-direct exception](#dev-direct-exception), so the refresh
lands on `dev` through its own PR before the cut:

```bash
git checkout dev && git pull
git checkout -b fix/pass-rates-$(date -u +%F)
bun scripts/web-audit/pass-rates.ts
git diff --stat src/data/web-audit/pass-rates.json
bun run build && bun test
git add src/data/web-audit/pass-rates.json
git commit --file <message-file>
git push origin HEAD
gh pr create --base dev
# merge the PR, then run the preflight checklist
```

The script reads production's public scorecard of each domain in `src/data/web-audit/seed.yaml` with GET only and
writes the file once every host has answered, so a stop leaves the committed file unchanged. Each stop prints
`error: <reason>: <message>` with the host named, then a `next:` line for that reason. A rerun fits a host that answers
5xx, that cannot be reached, or that still reports a running audit after 130 seconds; a redirect needs its seed row
fixed first, and a scorecard the script cannot read is a web-audit bug to report, with the snapshot left as it is. A
host with no scorecard yet, and a scorecard scored under an older registry, are left out and listed under `skipped`. A
normal run lists no `registry-outdated` host: when it lists one, a rescore is in flight or has not run since the
registry changed, so wait for it and run again before committing. A check added since the last refresh reads "not
measured yet" on every page until the next one.

**Step 0 — run the preflight checklist.** [`RELEASES-PREFLIGHT.md`](./RELEASES-PREFLIGHT.md) gates the cut of every
`release/*` branch. Every box must be checked, including the **mandatory live-scoring DO smoke** against a fresh
non-registry binary (the surface CI cannot cover and the one that caused the 2026-06-01 rename / container coordination
incident). Do not proceed to step 1 until preflight is green.

`main` and `dev` share only an ancient merge-base: every release squash-merges into `main`, so the two branches diverge
in history even as their content converges. Reconciling that with a merge, or a branch cut from `dev`, produces a pile
of rename/delete and lockfile conflicts that are artifacts of the lineage, not of the content shipping. The release
branch is therefore built as a **clean descendant of `main`** with `dev`'s tree overlaid on top, asserting the desired
end-state directly:

```bash
# 0. Nothing on main that dev never received (security PRs, hotfixes, config). Exits 1 while drift exists.
scripts/release/drift.sh

# 1. Name the release after the dev commit it ships, then branch from main, NOT dev.
#    <dev-sha> is that commit; steps 2 and 5 read it rather than origin/dev, which a
#    later fetch can move. site-version.sh prints <version>, its deploy stamp
#    (§ Versioning), and refuses a commit already released and a version that does
#    not sort above the newest tag.
git fetch origin
git rev-parse origin/dev                                        # <dev-sha>
scripts/release/site-version.sh --commit <dev-sha>              # <version>
git checkout -B release/v<version> origin/main

# 2. Overlay dev's entire tracked tree onto the main base. `checkout -- .` writes dev's
#    paths but does not delete files that exist on main and are absent on dev, so remove
#    those next (the 'D' rows are main-only files dev deleted or moved). `--no-renames`
#    lists a moved file as a deletion; rename detection would report it as an R row,
#    and the stale copy left behind would ship to main.
git checkout <dev-sha> -- .
git diff --no-renames --name-status origin/main <dev-sha> | grep '^D'
trash <each main-only file listed above>

# 3. Withhold any feature `dev` carries that this release must not ship. Each one
#    owns a script under scripts/release/, so the removal is applied rather than
#    re-derived, and the script's residue check fails the cut if the feature
#    changed shape on dev. This runs BEFORE the strip below: each script is
#    itself a guarded path, so stripping first would delete the tool that has
#    not run yet. Delete a script when its feature ships. See § Withheld
#    features for what is held back and why; with no feature listed there,
#    this step runs nothing. On exit 1, stop: the fix goes on dev by PR,
#    because step 3b strips the script from this branch, and the cut restarts
#    from step 1 with the new <dev-sha>.

# 3b. Strip the paths guard-main-docs forbids on main, the withholding scripts
#     among them. The set resolves from the workflow; never restate it inline,
#     because every hand-kept copy drifted from what CI enforces. An empty
#     pattern matches every path, so each command that reads GUARDED checks it
#     with `: "${GUARDED:?}"` before its pipeline starts, which stops the whole
#     command when the helper printed nothing.
GUARDED="$(scripts/release/guarded-paths.sh)"
: "${GUARDED:?}" && git ls-files | grep -E "$GUARDED" | xargs -r trash \
  && git add -A                                                 # stages adds, mods, AND deletions

# 4. Build this release's CHANGELOG.md section from the PRs merged into dev since the
#    previous release synced back. The overlay commit carries no per-PR history, so the
#    section is built from dev's PRs, not from this branch's commits. The generator reads
#    v<version> off the branch name. package.json carries no version: the tag is the
#    version (§ Versioning).
scripts/generate-changelog.py --from-dev-prs
git add -A

# 4b. Write this release's /changelog entry by hand in content/changelog.md, curated
#     from the section step 4 wrote. The page records what changed on anc.dev:
#     - Head it `## YYYY-MM-DD` with the date on the CHANGELOG.md heading step 4 wrote,
#       the UTC day of the cut. If the merge lands on a later UTC day, change the
#       heading before merging. A release on a day that has a heading joins it.
#     - Sort bullets under `### Added`, `### Changed`, `### Fixed`, `### Removed`, in
#       that order and each only when it has items, one to six bullets for the day.
#     - Keep what a visitor, an agent, or a CLI author reading a scorecard can see. Drop
#       CI, release tooling, runbooks, tests, refactors, unpublished docs, attributions,
#       PR and compare links, and anything this release does not ship, § Withheld
#       features included. Describe a hardening change by what now holds.
#     - Merge related bullets, say what changed in plain words, and link the page where
#       it shows by relative path (`/audit`, `/p3`); tests/content-changelog.test.ts
#       fails an absolute link to the site's own host.
#     - When the release changes content/principles/VERSION, name the new spec version
#       and link the principle pages it touched.
#     - A release with nothing visible adds no entry.
#     Release branches carry no prose stack, so before step 6 copy the file over
#     content/changelog.md in a checkout of dev, run scripts/prose-check.sh there, and
#     restore that checkout. Preflight's diff-B lists content/changelog.md for review
#     beside the withheld paths; that is expected. Edit this file only on release
#     branches; § After merge says why.
$EDITOR content/changelog.md
git add -A

# 5. Verify before committing.
#    A: staged tree equals dev's minus CHANGELOG.md, content/changelog.md, the stripped
#       guarded paths, and whatever step 3 withheld. Anything else printed here is a
#       mistake. The paths step 3 withheld print here too, each listed by the script as
#       it deleted it, and the "unexpected delta" line after them is then expected.
: "${GUARDED:?}" && git diff --cached --name-only <dev-sha> | grep -Ev "$GUARDED" \
  | grep -Ev '^(CHANGELOG|content/changelog)\.md$' \
  && echo "unexpected delta above; investigate" || echo "(clean: only intended deltas)"
#    B: no guarded path in the release tree.
: "${GUARDED:?}" && git diff --cached --name-only origin/main | grep -E "$GUARDED" \
  && echo "LEAKED a guarded path: reset and redo" || echo "(no guarded paths)"
#    D: what this release ADDS to main. The leak check screens against the registered
#       set, so it is blind to a category nobody registered yet; that blind spot is how
#       docs/TODOS.md and docs/designs/ reached an open release with a green guard-docs.
#       Every entry under docs/ and every added markdown file needs a reason to ship, or it
#       needs registering in the workflow's extra_paths and removing from the branch.
#       `--no-renames` lists a doc moved from one main carries as added; rename detection
#       would report it as R, and the A filter would drop it.
: "${GUARDED:?}" && git diff --cached --no-renames --diff-filter=A --name-only origin/main | grep -E '(^docs/|\.md$)' | grep -Ev "$GUARDED" || echo "(none unguarded)"

# 6. Commit the overlay as one commit sitting directly on top of main.
git commit

# 7. Push the branch, then deploy THIS commit to staging. Preflight's live gates
#    read the staging Worker, so until staging runs the release's own build they
#    describe dev, not the release. `--ref` is load-bearing and names the branch:
#    it selects the workflow DEFINITION as well as the code, and without it the
#    default branch's deploy.yml runs against the release's build. A release that
#    changes a post-deploy smoke then fails under main's copy of that smoke.
#    Wait for the deploy AND for the container rollout before any live gate:
#    instances drain asynchronously, so a gate that races the rollout hits a warm
#    OLD-image instance.
git push -u origin release/v<version>
gh workflow run deploy.yml --ref release/v<version> -f environment=staging
gh run watch <run-id> --exit-status
bun x wrangler containers list                                  # STATE = ready

# 8. Run every gate against the deployed release build. `all` includes `e2e`,
#    the four live Playwright projects plus the og-cards smoke; nothing else
#    exercises a browser, the edge cache classes, or a drawn social card.
scripts/release/preflight.sh all

# 9. Open the PR. Scrub body in /tmp/ first.
gh pr create --base main --head release/v<version> \
  --title "release: <summary>" --body-file /tmp/body.md
```

Staging keeps serving the release build until the next push to `dev` redeploys it. That is the intended window: it is
what makes step 8's gates describe the release. If the release is abandoned, push to `dev` or dispatch
`deploy.yml -f environment=staging` to put staging back on the integration branch.

The result is a single commit whose diff against `main` is the release, with `main` as an ancestor, so the PR merges
with zero conflicts.

**Branch naming** (mandatory): `release/v<version>`, the stamp step 1 prints (e.g.
`release/v0.0.1793577356-gc876821`). The stamp's middle number is the dev commit's committer time, so release branches
sort in cut order, and the postflight backport gate reads the tag off the merged branch's name.

When the PR merges, `deploy.yml` publishes to **production**: its `production` job gates on
`github.ref == 'refs/heads/main'`, and the `staging` job gates on `refs/heads/dev`, so a merge here goes live on
anc.dev. Auto-delete removes `release/v<version>` from the remote on merge. `dev` is untouched.

→ Rationale (why overlay, not merge; why cut from `main`):
[`RELEASES-RATIONALE.md` § Branching model](./RELEASES-RATIONALE.md#branching-model). CHANGELOG mechanics:
[`RELEASES-RATIONALE.md` § CHANGELOG generation](./RELEASES-RATIONALE.md#changelog-generation). Why step 7 deploys the
release commit rather than trusting staging-on-`dev`:
[`RELEASES-RATIONALE.md` § Why the release branch deploys to staging](./RELEASES-RATIONALE.md#why-the-release-branch-deploys-to-staging).
Why step 8's live suites gate the release:
[`RELEASES-RATIONALE.md` § Why the live e2e suites gate the release](./RELEASES-RATIONALE.md#why-the-live-e2e-suites-gate-the-release).

### Withheld features

A feature can be complete on `dev` and still not belong in a release. Rather than reverting it off the integration
branch, the release strips it at cut time: `dev` keeps every line and the feature ships whole once its blocker clears.

Each withheld feature owns a script under `scripts/release/`, run at step 3 before the guarded-path strip. The scripts
are themselves guarded, so they never reach `main`: a release describes what it ships, not what it held back, and a
script that removes files `main` does not have would be dead weight there. Running them first is what keeps the strip
from deleting a tool that has not run yet. The script is the record of what is held back, so the removal is applied
rather than re-derived by hand at each cut, and it is deliberately brittle: an exact match that no longer matches is a
hard error, because a silently skipped edit ships the feature. After applying, it greps the tree for every marker the
feature owns and fails on any survivor, which catches a miss whichever edit caused it. The grep reads `.github/`, where
a workflow would start the feature, and otherwise skips hidden, gitignored and binary files. It also skips `bun.lock`,
`node_modules`, `dist`, the script itself, the guarded paths, and top-level `scorecards/*.json`: a scorecard is audit
data about a third-party CLI, so its evidence strings can name a marker without carrying any of the feature. The script
also fails when a removal takes a `describe` or `test` the feature does not own, so an edit that matches too much cannot
strip unrelated tests from `main`. A script that only deletes whole files has no edit to match; it fails instead on a
test file its deletion globs match that names none of the feature's paths. A grep that cannot run is a hard error, never
a clean tree. `--check` runs the same removals in memory and the same grep on the tree they would leave, reports without
writing, exits 1 on a survivor, a test the feature does not own, or a grep that could not run, and exits 2 while
anything is still pending. Exit 2 with a file list is the expected result before the cut and predicts a cut that passes.

No feature is withheld.

Delete a feature's script, its test, its `guard-main-docs` entry, its release step 3 line and its entry here in the same
PR that clears the blocker; from the next cut the feature ships with everything else.
Expect the withheld paths to show up in preflight's diff-B gate, which reports every divergence from `dev` outside the
guarded set: that gate is how a withholding stays visible rather than becoming invisible drift.

### Exception: cherry-pick

The overlay is the release construction for this repo. Cherry-picking the dev squash-commits onto the `origin/main` base
is the exception, kept only for a release with a stated reason it cannot overlay; the per-PR changelog is not such a
reason, since `--from-dev-prs` builds it from `dev` either way. A cherry-pick release ships no single `dev` commit's
tree, so step 1 names it after the newest commit it picks (`site-version.sh --commit <newest-picked-sha>`), and
preflight's diff-B then lists the `dev` changes it leaves out. When cherry-picking, run the triple-diff verification:

```bash
# 2. List the dev commits not yet on main.
git log --oneline dev --not origin/main

# 3. Cherry-pick the ones to ship. Docs commits stay on dev.
git cherry-pick <sha1> <sha2> ...

# 4. Triple-diff verification. An empty pattern matches every path, so each
#    check that reads GUARDED stops on `: "${GUARDED:?}"` when it is empty.
GUARDED="$(scripts/release/guarded-paths.sh)"

git diff origin/main..HEAD --stat                                              # A: ship surface
: "${GUARDED:?}" && git diff HEAD..origin/dev --name-only | grep -Ev "$GUARDED" || echo "(none)"   # B: no missed picks
git diff origin/dev..origin/main --stat | tail -5                              # C: phantom-commits sanity

# Re-confirm no guarded paths leaked.
: "${GUARDED:?}" && git diff origin/main..HEAD --name-only \
  | grep -E "$GUARDED" \
  && echo "LEAKED: reset and redo" || echo "(clean)"

# D: what this release ADDS to main (see step 5 above for why).
# `--no-renames` lists a doc moved from one main carries as added; rename detection
# would report it as R, and the A filter would drop it.
: "${GUARDED:?}" && git diff --no-renames origin/main..HEAD --diff-filter=A --name-only | grep -E '(^docs/|\.md$)' | grep -Ev "$GUARDED" || echo "(none unguarded)"

# Patch-id cherry check (noisy in squash-merge workflow; triage per-line).
git cherry HEAD origin/dev | grep '^+' || echo "(none)"
```

Cherry-picks of PRs that touched guarded paths hit modify/delete, rename/delete, or rename/rename conflicts, since those
paths live on `dev` but are blocked from `main`. Trash each unmerged guarded path's worktree file first, if one is on
disk, then mark it deleted in the index:

```bash
# An empty pattern matches every path, so `:?` stops the listing if the helper printed nothing.
GUARDED="$(scripts/release/guarded-paths.sh)"
git diff --name-only --diff-filter=U | grep -E "${GUARDED:?}" | while IFS= read -r p; do
  { [ ! -e "$p" ] && [ ! -L "$p" ] || trash "$p"; } && git update-index --remove "$p"
done
git cherry-pick --continue --no-edit
```

The order matters: while a file is still on disk, `git update-index --remove` stages its content as an addition, and the
guarded path ships in the release commit. A path both sides renamed away (`DD` in `git status`) has no file on disk, so
it goes straight to the index; the `-L` test still trashes a dangling symlink, which `-e` alone would leave on disk to
be staged. A conflict on any path outside the guarded set stays unmerged, and `--continue` stops on it for a person to
resolve. If `--continue` still lists a guarded path, trash its file if one is on disk, run `git update-index --remove`
on the path, and run `--continue` again. Steps 4 to 9 of the overlay recipe then apply unchanged, including the staging
deploy of the release commit.

→ Triple-diff false-positive triage:
[`RELEASES-RATIONALE.md` § Triple-diff verification](./RELEASES-RATIONALE.md#triple-diff-verification).

### After merge: tag, then sync `dev` with the release

The deploy fires on the push to `main`. The tag names the release, and `drift.sh`, the changelog compare link, and the
backport script resolve against it. Check that the checkout is the release's merge commit and that the stamp matches the
dev commit it names, tag that commit, and publish the GitHub Release from the changelog section:

```bash
git checkout main && git pull
grep -q '^## \[<version>\]' CHANGELOG.md && echo "HEAD is the release" || echo "HEAD is not v<version>: pull again"
scripts/release/site-version.sh --verify v<version>
git tag -a -m "Release v<version>" v<version>
git push origin v<version>
awk -v v='<version>' '/^## \[/ { p = index($0, "[" v "]") > 0 } p' CHANGELOG.md > /tmp/notes-v<version>.md
git archive --format=tar.gz -o /tmp/gemini-extension.tar.gz v<version> gemini-extension.json
gh release create v<version> --title "v<version>" --notes-file /tmp/notes-v<version>.md /tmp/gemini-extension.tar.gz
```

Every release carries one asset, `gemini-extension.tar.gz`, which holds only `gemini-extension.json` at its root.
`gemini extensions install https://github.com/brettdavies/agentnative-site` installs from the Latest release and takes a
lone asset ahead of the source tarball, so the installed extension is the manifest and not the whole repository. An
update that changes only the manifest's `version` asks the user for no new consent, where the tarball changes on every
release and asks each time. Keep one asset under this name: a second asset, or none, sends Gemini back to the tarball.

The production deploy also starts a `search-presence-monitor` run, which sends the release's new and changed pages to
IndexNow. The run starts when the `deploy` run finishes. Find the one for this release, watch it, and read its summary:

```bash
gh run list --workflow search-presence-monitor.yml --branch main --event workflow_run --limit 5 \
  --json databaseId,status,conclusion,displayTitle \
  --jq ".[] | select(.displayTitle == \"search-presence release $(git rev-parse 'v<version>^{commit}')\")"
gh run watch <id> --exit-status --interval 30
gh run download <id> --name search-presence-report --dir /tmp/search-presence-<id>   # report.md is the summary
```

An empty list means the `deploy` run is still going: list again when it has finished. Dispatch the run as the runbook's
[§ Dispatch](docs/runbooks/search-presence-monitor.md#dispatch) says only when `deploy` succeeded and no run started, or
the run was cancelled. When the run failed, follow
[§ When a run fails](docs/runbooks/search-presence-monitor.md#when-a-run-fails): URLs that did not reach IndexNow take a
rerun, and a worsening needs no new run. When `deploy` failed after production went live, follow
[§ production live, deploy run red](docs/runbooks/search-presence-monitor.md#production-live-deploy-run-red).

A session then runs the runbook's [Google pass](docs/runbooks/search-presence-monitor.md#google) and
[Brave submissions](docs/runbooks/search-presence-monitor.md#brave) by hand: the workflow reads no Google and submits
nothing to Brave.

Then bring `CHANGELOG.md` and every other release-only edit back to `dev`, so the integration branch starts from the
released baseline and the next release's overlay keeps the changelog:

```bash
scripts/sync-dev-after-release.sh v<version> --dry-run   # preview: creates no branch, leaves the tree clean
scripts/sync-dev-after-release.sh v<version>
```

The script checks that the tag is reachable from `origin/main` and that the GitHub Release is published. It copies
`CHANGELOG.md` verbatim from `origin/main`, and with `SITE_VERSION_BASE` set it writes no version into `package.json`.
It stops with exit 1 when `scripts/release/guarded-paths.sh` prints no pattern, since an empty pattern matches every
path and the sync would carry nothing back. It then classifies every other path `main` and `dev` disagree about, guarded
paths excepted, against the previous `v*` tag:

- **release-prep**: `dev`'s copy still matches the previous tag, so only the release changed it. Adopted.
- **contested**: both branches changed it since the previous tag. Listed and left out; `--include-contested` adopts
  every contested path.

`--only PATH` (repeatable) adopts exactly the discovered paths it names, release-prep or contested, and no other
discovered path; the script syncs `CHANGELOG.md` either way. Resolve anything left out by hand. Discovery needs a
previous `v*` tag, so the first tagged release syncs `CHANGELOG.md` only.

`content/changelog.md` must reach `dev` every release: the next overlay writes `dev`'s copy over `main`'s, so an entry
the backport leaves out disappears from `/changelog`. It is release-prep while only release branches edit it; a `dev` PR
that edits it makes the next dry run list it as contested. Then read
`git diff origin/dev origin/main -- content/changelog.md`. When it shows only this release's entry, adopt the file with
`--only content/changelog.md`, naming beside it every other path the dry run lists under `syncing` except
`CHANGELOG.md`. When it shows more, `main`'s copy lacks a `dev` edit: leave the file out, and add this release's entry
to `dev`'s copy in the sync PR before merging it.

After committing, when the sync carried `CHANGELOG.md` and `git-cliff` is on `PATH`, the script runs
`scripts/generate-changelog.py --dry-run --tag v<version>` and warns with the generator's own reason if the regenerated
changelog would differ (a PR body edited after the release, or a difference in line wrapping only). The warning does not
block the backport. The script then opens a PR against `dev` titled `chore(release): sync dev after v<version>`; merge
it once CI is green. The postflight backport gate finds the backport by that subject:
`scripts/release/postflight.sh --env prod --release-slug v<version> backport`. Never merge `main` into `dev` or push to
`dev` directly: the squash-merged histories share no recent ancestry, so the merge conflicts on every file both sides
touched, and a direct push bypasses `dev`'s required checks.

→ Rationale:
[`RELEASES-RATIONALE.md` § Why backport main → dev after publish](./RELEASES-RATIONALE.md#why-backport-main--dev-after-publish).

### Releases that retire or rename a public path

A path this release removes still answers from the edge until its cached copy expires, and a cached 200 or 301 is
indistinguishable from a route that never got removed. Any release whose diff retires or renames a public path takes two
extra steps:

1. **Purge everything after the deploy and before postflight.** A tag purge is not enough: the retired path's cached
   entry carries the tag of the route that used to serve it, and that route is gone. Use the zone-wide purge-everything,
   then run `scripts/release/postflight.sh --env prod retired`, whose gate reads the raw status with no retry so a stale
   answer fails instead of being retried away.
2. **Purge again on rollback.** Rolling the Worker back re-exposes the old routes, and by then the edge may be holding
   the 404s this release taught it. The rollback is not complete until the zone is purged a second time.

## Rollback

A bad release is rolled back at the Worker first, then repaired in git. Rollback re-points what users get; it does not
revert history. After rolling back, land a `fix/*` or `revert` through the normal `dev` to `release/*` to `main` flow so
`main` matches what is live. Knowing the last-good deployment id before the release goes out is a
[`RELEASES-POSTFLIGHT.md`](./RELEASES-POSTFLIGHT.md) gate.

```bash
# Last-good identifier: record the current production deployment before the release merges.
bun x wrangler deployments list | head -20

# Roll production back to the previous deployment (interactive picker, or pass the id).
bun x wrangler rollback
bun x wrangler rollback <deployment-id>

# Staging (deploys from dev) rolls back the same way under --env staging.
bun x wrangler rollback --env staging
```

`wrangler rollback` re-points the Worker at an earlier version; it does not move Durable Object migrations, container
image pins, or KV state. A release that applied a DO migration cannot be rolled back across that boundary (see
[`RELEASES-RATIONALE.md` § DO migrations are one-way walls](./RELEASES-RATIONALE.md#do-migrations-are-one-way-walls)),
and a rolled-back Worker keeps serving only while the container image tag it references stays in the registry (see
[§ Image-retention discipline](./RELEASES-RATIONALE.md#image-retention-discipline)). The MCP kill switches in
[§ Kill-switch flip procedure](#kill-switch-flip-procedure) and the scoring kill switch in
[§ Cost guardrails](#cost-guardrails) take a surface offline faster than a rollback when the problem is cost or abuse
rather than a bad build.

→ Rationale: [`RELEASES-RATIONALE.md` § Rollback](./RELEASES-RATIONALE.md#rollback).

## Prose scrubbing

Pre-push covers `*.md` files via Vale + LanguageTool. Three artifacts live outside that net and need a manual scrub:

- PR bodies (`gh pr create` / `gh pr edit` send body text directly to GitHub).
- `CHANGELOG.md` (a generated artifact built from upstream PR bodies).
- Release-PR bodies (composed after `CHANGELOG.md` has been generated).

```bash
# 1. Author or fetch in /tmp/.
$EDITOR /tmp/body.md                                           # author from scratch
gh pr view <num> --json body --jq .body > /tmp/body.md         # fetch existing

# 2. Vale (local rule packs at error tier).
vale --no-global --output=line --minAlertLevel=error /tmp/body.md

# 3. LanguageTool grammar check via lt_check (~/dotfiles/config/shell/languagetool.sh).
#    An optional install: when LT is unreachable the check skips and the push
#    proceeds on Vale's verdict alone. Call it through lt_check, never the API
#    directly. Inspect: `lt_rules`, `lt_info`.
lt_check /tmp/body.md

# 4. unslop (em-dash density + AI-unique structural patterns).
~/.claude/skills/unslop/scripts/score.py /tmp/body.md

# 5. Apply fixes in /tmp/. Re-run 2-4 until 0 blocking + unslop score 0.

# 6. Submit once.
gh pr create --base <base> --title "..." --body-file /tmp/body.md      # new PR
gh pr edit <num> --body-file /tmp/body.md                              # existing PR
```

For a `CHANGELOG.md` finding, fix the upstream PR body (which `generate-changelog.py` re-fetches every run) and
regenerate. Hand-editing `CHANGELOG.md` directly produces drift the next regeneration overwrites.

→ Rationale + which artifacts need this:
[`RELEASES-RATIONALE.md` § Prose scrubbing scope](./RELEASES-RATIONALE.md#prose-scrubbing-scope).

## Deploy

`.github/workflows/deploy.yml` runs on pushes to `dev` or `main`:

| Branch | Worker                     | Domain                                             | Wrangler command                |
| ------ | -------------------------- | -------------------------------------------------- | ------------------------------- |
| `dev`  | `agentnative-site-staging` | `agentnative-site-staging.<subdomain>.workers.dev` | `wrangler deploy --env staging` |
| `main` | `agentnative-site`         | `anc.dev` (custom domain, `workers_dev: false`)    | `wrangler deploy`               |

The staging-host guard in `src/worker/headers.ts` adds `X-Robots-Tag: noindex` on `.workers.dev` hosts.

Manual deploys:

```bash
gh workflow run deploy.yml -f environment=staging              # redeploy staging
gh workflow run deploy.yml -f environment=production            # redeploy production
gh workflow run deploy.yml -f environment=staging -f ref=<sha>  # specific SHA to staging
```

`-f ref=<sha>` picks the code to build; the workflow definition still comes from the branch `gh` dispatches against,
which defaults to the repository's default branch. Pass `--ref <branch>` to move both together. That is the difference
between deploying a commit with today's workflow and deploying a branch with its own, and a release needs the second:
see step 7 of [§ Releasing dev to main](#releasing-dev-to-main).

### Docs-only commits skip deploy

A `paths-ignore` filter on the `push` trigger skips deploy when a commit only touches paths the build doesn't ingest:

- `docs/**`: all planning, design, and solution docs.
- Root-level `*.md`: `README.md`, `AGENTS.md`, `RELEASES.md`, `CHANGELOG.md`. The glob doesn't cross `/`, so
  `content/*.md` pages still deploy.

`workflow_dispatch` is unaffected by `paths-ignore`.

→ Rationale: [`RELEASES-RATIONALE.md` § Docs-only deploy filter](./RELEASES-RATIONALE.md#docs-only-deploy-filter).

### Sandbox image releases (live-scoring)

- **Base**: `python:3.12-slim-trixie` + Cloudflare Sandbox SDK + PMs (cargo-binstall, pip, uv, npm, bun, upstream Go).
- **Image**: `registry.cloudflare.com/<account-id>/anc-sandbox:<git-sha>`. Build decoupled from deploy.
- **Instance type**: staging and prod `standard-2` (1 vCPU, 6 GiB RAM, 12 GB disk). Promotion: release
  PR + soak.
- **Rationale + version-pin matrix**:
  [`docs/solutions/tooling-decisions/cloudflare-sandbox-python-3.12-base-2026-05-19.md`](docs/solutions/tooling-decisions/cloudflare-sandbox-python-3.12-base-2026-05-19.md).

`wrangler.jsonc` holds TWO independent image pins:

- `containers[0].image` (top-level) = PRODUCTION pin. Advances only at release time.
- `env.staging.containers[0].image` = STAGING pin. Advances independently during development.

#### Image bump (feat PR to dev)

Every anc release starts an image bump. The PR that bumps `src/data/anc/VERSION` (`scripts/sync-cli-version.sh`) also
points the tarball URL in `docker/sandbox/Dockerfile` and `docker/score/Dockerfile` at the new release, sets the digest
on each `sha256sum -c` line from the release's `sha256sum.txt`, and carries the new staging pin:

```bash
gh release download v<version> -R brettdavies/agentnative-cli -p sha256sum.txt -O - \
  | grep x86_64-unknown-linux-gnu.tar.gz
```

`tests/sandbox-anc-version.test.ts` fails the PR gate while either Dockerfile's anc differs from `src/data/anc/VERSION`
or the two pin different archives. `scripts/release/preflight.sh coord` fails while a pinned image bakes a different anc
than the Dockerfile.

`results[].status` in `src/worker/score/scorecard-shape.ts` lists anc's status values, and a run reporting any other
value fails. Compare it with the new release's `schema/scorecard.schema.json`, and add a new status in the same PR.

```bash
# from a clean working tree on dev
GIT_SHA=$(git rev-parse --short HEAD)
bun x wrangler containers build -p -t "anc-sandbox:$GIT_SHA" docker/sandbox/
```

A command audit sets `AGENTNATIVE_REPO` and `AGENTNATIVE_HOME_CONFIG` (`src/worker/score/sandbox-exec.ts`), and anc ignores
a variable it does not recognize. Check both names against the new anc before bumping.

Update **only `env.staging.containers[0].image`** in `wrangler.jsonc` with the new tag. Commit Dockerfile change +
staging-pin update together. PR to `dev`.

After the deploy completes, the staging container app rolls instances asynchronously — wait for
`wrangler containers list` to show `STATE = ready` before running any smoke that exercises the live container path.
Smokes that race the rollout will hit warm OLD-image instances and look identical to a real bug. Full pattern:
[`docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md`](./docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md).

#### Promotion (release PR to main)

Build the `release/*` branch per [§ Releasing dev to main](#releasing-dev-to-main), then add one promotion commit
bumping the top-level `containers[0].image` to match `env.staging.containers[0].image`. CI on a main-targeting PR
enforces: both pins exist in the CF managed registry AND both pins point at the same tag. The promotion commit lands
before step 8 of [§ Releasing dev to main](#releasing-dev-to-main): until it does, `scripts/release/preflight.sh coord`
fails on the production pin whenever the production image bakes a different anc than the Dockerfile.

#### Lockstep-bump shortcut

For low-risk image changes (security patch, dependency-only update with no behavior delta), update BOTH pins in the same
feat PR.

→ Soak-then-promote rationale, retention discipline, DO migration walls, GHA fallback:
[`RELEASES-RATIONALE.md` § Sandbox image releases](./RELEASES-RATIONALE.md#sandbox-image-releases).

#### R2 score-cache lifecycle

Configure once per bucket (idempotent on the rule name):

```bash
bun x wrangler r2 bucket lifecycle add anc-score-cache scores-7day-ttl scores/ --expire-days 7 -y
bun x wrangler r2 bucket lifecycle add anc-score-cache-staging scores-7day-ttl scores/ --expire-days 7 -y
bun x wrangler r2 bucket lifecycle add anc-score-cache og-30day-ttl og/ --expire-days 30 -y
bun x wrangler r2 bucket lifecycle add anc-score-cache-staging og-30day-ttl og/ --expire-days 30 -y
```

`og/` holds the scorecard social cards and clips the render Worker draws (`og/score/`, `og/clip/`) and the brand logos
it found for them (`og/logo/`, including stored misses). Storing a card or a clip deletes the target's older ones, so
the 30-day rule only bounds the objects whose target stopped being requested: an expired card is drawn again on its next
request, and an expired clip is rendered again by the target's next audit, or by the curated pass for a curated target,
which renders a clip again once it is 21 days old. The brand-logo fallback reads `CONTEXT_DEV_API_KEY`, a
`wrangler secret put` value on the render Worker in each environment (1Password item `Context.dev API Key`, field
`credential`), set by `scripts/og/setup.sh`; unset, cards skip that lookup and use the homepage's icon or the wordmark.

Verify:

```bash
bun x wrangler r2 bucket lifecycle list anc-score-cache
bun x wrangler r2 bucket lifecycle list anc-score-cache-staging
```

Both buckets were configured on 2026-05-19. The `tests/wrangler-config.test.ts` drift-guard pins the exact literal
command above.

#### og:video setup

Run once per environment before the og:video code first deploys there, whether by a staging dispatch of a branch or by
the merge, because the deploy of the site Worker fails without its `og-rendered` queue:

```bash
scripts/og/setup.sh staging
scripts/og/setup.sh production
```

The script creates the environment's queue (`og-rendered-staging`, `og-rendered`) when it is missing, sets
`CONTEXT_DEV_API_KEY` on the render Worker (`anc-og-render-staging`, `anc-og-render`) from 1Password without echoing it,
deletes the key from the site Worker, and reports the `OG_VIDEO_ENABLED` switch. Before the render Worker's first
deploy, its secret steps report `render-worker-missing` and the script exits non-zero: deploy, then rerun it. In
production that order spans a release: the preflight's release mechanics run the first pass before the merge, and the
postflight runs the rest after the deploy, turns the switch on, and asks for the curated pass. Every step is idempotent.
`--check` verifies without changing anything, `--json` prints one result object, and the reason codes are in
[`RELEASES-PREFLIGHT.md`](./RELEASES-PREFLIGHT.md#ogvideo-reason-codes). The release preflight runs
`scripts/og/setup.sh staging --check` before the og-cards smoke. `deploy.yml` deploys the render Worker before the site
Worker in both jobs, and calls `POST /api/og-curated-pass` after the rescore trigger.

A burst of clips, such as the first curated pass or the one after a template bump, outruns the Workers Cache purge rate
of 5 a minute. The `og-rendered` consumer batches each burst into a few purge calls and retries a refused one for about
15 minutes. An `og_rendered_gave_up` record in the site Worker's `hit-min-purge` logs names a page that will name its
clip only when its cached copy expires.

#### R2 telemetry-lake catalog

Configure once per bucket. The lake stores trace events indefinitely, so NO object-expiry lifecycle rules are
configured on either lake bucket — permanence is the point, and `anc-score-cache`'s prefix-scoped expiry rules never
apply here (dedicated buckets).

```bash
bun x wrangler r2 bucket create anc-telemetry-lake
bun x wrangler r2 bucket create anc-telemetry-lake-staging
RF=~/.claude/skills/1password/scripts/read_field.sh
export CLOUDFLARE_API_TOKEN="$($RF 'CF Token - Telemetry Lake Setup (agentnative-site)' credential)"
bun x wrangler r2 bucket catalog enable anc-telemetry-lake
bun x wrangler r2 bucket catalog enable anc-telemetry-lake-staging
PROD_WRITER="$($RF 'CF Token - Telemetry Lake Writer Production (agentnative-site)' credential)"
STAGING_WRITER="$($RF 'CF Token - Telemetry Lake Writer Staging (agentnative-site)' credential)"
bun x wrangler r2 bucket catalog compaction enable anc-telemetry-lake --target-size 128 \
  --token "$PROD_WRITER"
bun x wrangler r2 bucket catalog compaction enable anc-telemetry-lake-staging --target-size 128 \
  --token "$STAGING_WRITER"
bun x wrangler r2 bucket catalog snapshot-expiration enable anc-telemetry-lake \
  --older-than-days 7 --retain-last 10 --token "$PROD_WRITER"
bun x wrangler r2 bucket catalog snapshot-expiration enable anc-telemetry-lake-staging \
  --older-than-days 7 --retain-last 10 --token "$STAGING_WRITER"
```

Compaction and snapshot expiration are catalog-level settings, so each bucket's command takes that bucket's lake writer
as the catalog's service credential through `--token`; the writers' names and scopes are in the
[runbook's Credentials section](./docs/runbooks/sitewide-analytics.md#credentials). The snapshot-expiration flags are
explicit because Wrangler defaults to 30 days and 5 snapshots. `--token` puts the value on the command line, visible in
the process list while the command runs, so run these on a machine only you use. Run the lines once per environment
after `catalog enable`; they are idempotent.

Verify, in the same shell:

```bash
bun x wrangler r2 bucket catalog get anc-telemetry-lake
bun x wrangler r2 bucket catalog get anc-telemetry-lake-staging
```

`catalog get` reports the catalog's status. The maintenance state reads back from
`GET /accounts/<account_id>/r2-catalog/<bucket>/maintenance-configs`: `credential_status` is `present`, compaction is
`enabled` with `target_size_mb` `128`, and snapshot expiration is `enabled` with `max_snapshot_age` `7d` and
`min_snapshots_to_keep` `10`.

The catalog commands need an API token with the R2 Data Catalog permission, which the deploy token lacks; the lake's
setup token carries it (state: `docs/runbooks/sitewide-analytics.md` § Lake pipeline). No setup token is standing:
a run of this block starts by minting one and storing it in the item the export line reads. The block exports it as
`CLOUDFLARE_API_TOKEN` before `catalog enable`, and Wrangler reads that variable in place of its login, so the
verify commands read the catalog with the same token when they run in the same shell. The
`tests/wrangler-config.test.ts` drift-guard pins the exact literal catalog-enable commands above.

## Live-scoring (v3) release procedure

The live-scoring stack adds a Worker route (`/api/score`), a `Sandbox` Durable Object, a Container image, two R2
buckets, a KV namespace (`SCORE_KV`), and two rate-limit bindings to the static-site release. Static-site mechanics are
unchanged.

→ Rationale and platform constraints:
[`RELEASES-RATIONALE.md` § Sandbox image releases](./RELEASES-RATIONALE.md#sandbox-image-releases) and
[§ DO migrations are one-way walls](./RELEASES-RATIONALE.md#do-migrations-are-one-way-walls).

### Image rebuild path

Image build and registry push happen inside the local `wrangler containers build -p` step (see § Sandbox image releases
above). `wrangler deploy` does NOT rebuild. Pin format: `registry.cloudflare.com/<account-id>/anc-sandbox:<git-sha>`.
Immutability is per-Worker-version via `wrangler rollback`, not via a `@sha256:` literal.

### Migration v1: the rollback recipe

`migrations[].new_sqlite_classes: ["Sandbox"]` (tag `v1`) is a one-way gate; rationale lives in
[`RELEASES-RATIONALE.md` § DO migrations are one-way walls](./RELEASES-RATIONALE.md#do-migrations-are-one-way-walls).
The only path past `v1` is a follow-up migration:

```jsonc
// wrangler.jsonc
"migrations": [
  { "tag": "v1", "new_sqlite_classes": ["Sandbox"] },
  { "tag": "v2-drop-sandbox", "deleted_classes": ["Sandbox"] }
]
```

Apply via a normal `wrangler deploy` against a Worker version that no longer references the `Sandbox` DO binding. The
`SCORE_CACHE` R2 bucket, `SCORE_KV`, and rate-limit counters are untouched by the migration.

### Cross-migration rollback rehearsal

Run on staging before opening the first `release/*` PR to main. The recipe assumes a one-time discovery: the **container
application binding to the deleted DO namespace is the gotcha**, and a `wrangler containers delete` step between v2 and
v3 is mandatory. Without it, v3-restore-sandbox uploads the Worker version cleanly but the container-app half of
`wrangler deploy` refuses with `There is already an application with the name <...> deployed that is associated with a
different durable object namespace`.

```bash
# 1. Confirm migration v1 is live on staging.
bun x wrangler deployments list --env staging | head -20

# 2. Verify /api/score works against a curated slug.
curl -fSs -H "Content-Type: application/json" \
  -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
  -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
  -d '{"target":"ripgrep","turnstile_token":"x"}' \
  https://agentnative-site-staging.brettdavies.workers.dev/api/score \
  | jq '.kind, .tier, .spec_version'

# 3. Apply the follow-up migration on a throwaway branch.
#    Edit wrangler.jsonc to add the v2-drop-sandbox migration AND
#    remove the Sandbox DO binding AND the containers[] block under env.staging
#    (containers reference Sandbox class_name and will fail validation if the
#    class no longer exists), then:
bun x wrangler deploy --env staging

# 4. Verify /api/score now bounces cleanly and non-sandbox routes still serve.
#    Inputs that match the registry-fast-path still return 200 (no DO call).
#    Inputs that force the DO-invocation path return CF error 1101 today (no
#    handler guard); the upcoming fix returns a clean 503 sandbox_unavailable.
curl -i https://agentnative-site-staging.brettdavies.workers.dev/api/score \
  -H "Content-Type: application/json" -d '{}' | head -20
curl -fSsL https://agentnative-site-staging.brettdavies.workers.dev/ | head -5
curl -fSsL https://agentnative-site-staging.brettdavies.workers.dev/scorecards | head -5

# 5a. MANDATORY before v3 — delete the staging container application. Its
#     internal binding to the old (now-deleted) DO namespace blocks the v3
#     deploy. List first to capture the ID, then delete.
bun x wrangler containers list
bun x wrangler containers delete <staging-container-app-id>

# 5b. Restore the Sandbox DO with a NEW migration tag (cannot reuse v1).
#     Edit wrangler.jsonc to add a v3-restore-sandbox migration with
#     new_sqlite_classes: ["Sandbox"] and re-add the binding + containers, then:
bun x wrangler deploy --env staging

# 6. Confirm /api/score works again (step 2 repeated). The DO-invocation path
#    (e.g., a real GitHub URL not in the registry) now reaches the sandbox and
#    returns a real scorecard or a clean handler error, not CF 1101.
```

After the rehearsal, dev's `env.staging.migrations` MUST include all three tags (`v1`, `v2-drop-sandbox`,
`v3-restore-sandbox`) because Cloudflare DO migrations are append-only — staging will reject future deploys whose
migration list is a subset of what's already applied. Top-level `migrations` (production) stays at `v1` until prod runs
its own rollback.

#### Rehearsal evidence

| Step | Date       | Staging deploy ID                      | Container app / DO namespace                                                                       | Notes                                                                                                                                                                  |
| ---- | ---------- | -------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 2026-05-24 | `c626ddad-6ac2-4f81-a9ec-4a7a6dd926ec` | container `a0309fd2-9622-4dd8-a6a8-faf95292f08e` / DO namespace `a4fb92ed020241cb802c1d5176a39608` | v1 baseline. `env.SCORE (Sandbox)` + all live-scoring bindings present.                                                                                                |
| 2    | 2026-05-24 | (no deploy)                            | n/a                                                                                                | `/api/score` ripgrep returned 200; triad complete (`spec_version: 0.4.0`, `site_spec_version: 0.4.0`, `anc_version: 0.3.0`, `auditor_url`).                            |
| 3    | 2026-05-24 | `25107ae7-6727-4ea9-90ff-75996cba8cdc` | container unchanged / DO namespace dropped                                                         | v2-drop-sandbox applied. Worker bindings list no longer shows `env.SCORE`.                                                                                             |
| 4    | 2026-05-24 | (no deploy)                            | n/a                                                                                                | `-d '{}'` → 400 clean (`unrecognized_input`). `/` + `/scorecards` → 200. DO-forcing input (`xplr`) → CF 1101 (handler guard gap captured).                             |
| 5a   | 2026-05-24 | (no deploy)                            | container `a0309fd2-...` deleted                                                                   | `wrangler containers delete` required — first v3 deploy attempt failed with the "different durable object namespace" error.                                            |
| 5b   | 2026-05-24 | `d88ef7f1-5cd0-4469-a0be-4d8c08d35800` | container `a03d7221-b4ed-4aad-b534-41d7c34461da` / DO namespace `50c9a04e3d4649268d8e8957572e0cd0` | v3-restore-sandbox applied. `env.SCORE (Sandbox)` back; container app recreated fresh at `instances: 0, max_instances: 10`.                                            |
| 6    | 2026-05-24 | (no deploy)                            | n/a                                                                                                | `/api/score` ripgrep → 200 with full triad. DO-forcing input (`xplr`) → 502 `chain_resolved_install_failed` (sandbox ran, real install bug — outside rehearsal scope). |

### Sandbox image promotion

Standard staging-leads-prod soak (see § Sandbox image releases above). Two pins in `wrangler.jsonc`:
`env.staging.containers[0].image` advances first; `containers[0].image` (top-level production pin) advances on the
release PR. Lockstep-bump shortcut for low-risk image changes only. CI on a main-targeting PR enforces both pins exist
in the CF managed registry AND both pins point at the same tag.

### Post-deploy smoke

`.github/workflows/deploy.yml` runs a smoke step against staging after every successful staging deploy. POSTs to
`/api/score` for the `ripgrep` slug with the CF Access service-token headers and a Turnstile test token; asserts the
response triad (`spec_version`, `site_spec_version`, `anc_version`, `auditor_url`) plus
`scorecard.kind === "registry_hit"`. Fails the deploy on a missing field. No production smoke step runs until U10
promotes live scoring to anc.dev.

→ Scope rationale (why the smoke covers only the registry-fast-path):
[`RELEASES-RATIONALE.md` § Post-deploy smoke scope](./RELEASES-RATIONALE.md#post-deploy-smoke-scope).

### Pre-release live-path smoke (manual)

The CI post-deploy smoke above exercises the registry-fast-path only. The live DO path (install + `anc audit` inside the
Sandbox container) is not exercised by the deploy workflow and gates every `release/*` PR through
`scripts/release/preflight.sh all`, which runs it as the `do-smoke` and `mcp` gates against the deployed release build.
The browser-level and edge-level contracts gate the same way, as the `e2e` gate.

→ Procedure:
[`RELEASES-PREFLIGHT.md` § Live-scoring Sandbox DO path (mandatory)](./RELEASES-PREFLIGHT.md#live-scoring-sandbox-do-path-mandatory).
→ Why it stays manual (cost / flakiness tradeoff):
[`RELEASES-RATIONALE.md` § Post-deploy smoke scope](./RELEASES-RATIONALE.md#post-deploy-smoke-scope). → The 2026-06-01
incident that motivates the check:
[`docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md`](./docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md).

### Cost-watch hand-off

Operator telemetry queries, error-tier breakdowns, cache hit-rate watchpoints, and the kill-switch flip procedure live
in the live-scoring monitoring runbook:

- [`docs/runbooks/live-scoring-monitoring.md`](docs/runbooks/live-scoring-monitoring.md).

The queryable counterpart with canonical Analytics Engine SQL lives in the analytics runbook:

- [`docs/runbooks/live-scoring-analytics.md`](docs/runbooks/live-scoring-analytics.md).

og:video render volume is the count of `og.render` records with outcome `rendered` in the render Worker's Workers Logs
(`anc-og-render`, `anc-og-render-staging`). Each is one clip from the Media Transformations binding, about $0.002 at
$0.50 per 1,000 output seconds once the binding's beta ends.

### Cost guardrails

Four-layer cost-cap stance, ordered by speed-to-act:

1. **Implicit per-request limits.** `SCORE_LIMITER` (10 req/min/session) and `SCORE_LIMITER_IP` (30 req/min/IP) are the
   per-user cost ceilings. Live since U5. Analytics Engine confirms whether they are effective on the registry-hit-rate
   query in the analytics runbook (high registry-hit-rate means most traffic is unmetered; low rate means the limiters
   are the load-bearing ceiling).
2. **Manual kill switch.** Flip via `wrangler kv key put`:

   ```bash
   # Staging
   wrangler kv key put --remote --binding=SCORE_KV --env staging scoring_disabled true

   # Production
   wrangler kv key put --remote --binding=SCORE_KV scoring_disabled true
   ```

   Recovery time is bounded by the in-isolate cache TTL (30 s) and the KV global propagation (≤60 s). Reset by deleting
   the key:

   ```bash
   wrangler kv key delete --remote --binding=SCORE_KV --env staging scoring_disabled
   ```

   The operator-facing playbook lives in the monitoring runbook; this section names the procedure.
3. **Email-only Cloudflare Budget Alerts** at $5, $25, and $100 thresholds. Cloudflare has no native cost auto-cap; the
   billing dashboard is read-only at the API layer. Configure in the Cloudflare dashboard under Billing → Notifications.
   Add three separate Budget Alerts (one per threshold) with the operator email on the destination list; each alert
   fires once per billing cycle when the rolling charge crosses its threshold; setup is one-time per account and the
   alerts persist across deploys. Confirm the wiring with a test alert at a low threshold ($1) before relying on the
   production thresholds.
4. **Automated kill switch via cron.** DEFERRED to U10.1. Concept: a scheduled Worker queries the Analytics Engine
   dataset for rolling 24h request count and flips `scoring_disabled` past a threshold. Threshold tuning needs real
   traffic data; the pieces (dataset + kill switch + Workers cron primitive) all exist, but wiring them is its own
   discrete change. Do not speculate.

#### Analytics Engine datasets

Two distinct datasets keep staging traffic out of production aggregates:

| Environment | Binding           | Dataset                  |
| ----------- | ----------------- | ------------------------ |
| Production  | `SCORE_TELEMETRY` | `anc_live_score_prod`    |
| Staging     | `SCORE_TELEMETRY` | `anc_live_score_staging` |

Datasets are created on first write; no `wrangler analytics-engine create` step needed. Confirm in the Cloudflare
dashboard under Workers → Analytics Engine after the first post-deploy request.

Sample query (paste into the dashboard's AE SQL editor, replace dataset name per environment):

```sql
SELECT blob2 AS pm, COUNT() AS requests
FROM anc_live_score_staging
WHERE timestamp > NOW() - INTERVAL '24' HOUR
GROUP BY pm
ORDER BY requests DESC
FORMAT JSONCompact
```

The full canonical query playbook (daily volume, p50/p99 latency, error distribution, registry-hit-rate, top tools)
lives in [`docs/runbooks/live-scoring-analytics.md`](docs/runbooks/live-scoring-analytics.md).

## MCP endpoint release procedure

`POST /mcp` (the Model Context Protocol server) reuses the live-scoring stack's `Sandbox` DO, R2 cache, and `SCORE_KV`.
The MCP-specific additions to a release are two rate-limit bindings, three kill switches, and one structured
`mcp.request` log line per POST
([field table and query recipes](docs/runbooks/mcp-operator.md#structured-logging-mcprequest)). Operational
characteristics differ from `/api/score` and merit explicit verification at each release.

### Bindings added by the MCP endpoint

| Binding                    | Type       | Production            | Staging                             | Purpose                                                                                                                            |
| -------------------------- | ---------- | --------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `MCP_LIMITER`              | Rate Limit | 60 req / 60s per IP   | same                                | Gates every `POST /mcp`. Anon fallback on missing `cf-connecting-ip`.                                                              |
| `MCP_AUDIT_LIMITER`        | Rate Limit | 5 req / 60s per IP    | same                                | Gates `score_cli` cache-miss audits. **No anon fallback.** Binding floor only; hourly window enforced in `SCORE_KV` (see below).   |
| `MCP_ENABLED`              | secret     | `wrangler secret put` | `wrangler secret put --env staging` | Kill switch for the whole `/mcp` branch. Falsy returns 503 with `Retry-After: 3600` and plain text body (no JSON-RPC envelope).    |
| `MCP_LIVE_SCORING_ENABLED` | secret     | `wrangler secret put` | `wrangler secret put --env staging` | Kill switch for `score_cli` only. Falsy starts no audit; a miss gets `audited: false`, no `next_tool`. Reads stay live.            |
| `MCP_LEGACY_ENABLED`       | `vars`     | `"true"` (top-level)  | `"true"` (`env.staging`)            | Kill switch for the legacy `initialize` lane only. Falsy returns JSON-RPC `-32022` with `data.supported`. Modern lane stays live.  |

Both rate-limit bindings carry `namespace_id` values pinned in `wrangler.jsonc`. The CF Rate Limiting platform only
accepts `period: 10 | 60`, so `MCP_AUDIT_LIMITER` enforces a 5-per-60-seconds burst floor; the per-hour ceiling lives in
an application-side KV-backed window in `SCORE_KV` keyed `mcp_audit:<hmac>:<hour_bucket>` with a 2-hour TTL, where
`<hmac>` is the HMAC-SHA-256 of the client address under the `CLIENT_IP_HMAC_SECRET` Worker secret (§ Secrets).

The two kill-switch shapes are not interchangeable. Secrets are set out of band and survive every deploy, which is what
makes them usable mid-incident; an unset secret reads as off, so absence fails closed. The var is part of the deploy
contract, re-asserted on every deploy, which is what makes the legacy sunset reviewable. A name is one shape or the
other: `wrangler secret put` against a declared var name is rejected with Cloudflare API 10053.
`tests/wrangler-config.test.ts` pins the split.

### Promotion checklist (first MCP release to main)

1. **Flip both secret kill switches to live on production.** An unset secret reads as off, so promotion requires
   `wrangler secret put MCP_ENABLED true` and `wrangler secret put MCP_LIVE_SCORING_ENABLED true` against the production
   Worker. Secrets are env-scoped, not migration-scoped; no deploy needed once set. `MCP_LEGACY_ENABLED` needs no
   promotion step: it is committed `"true"` and the deploy binds it.
2. **Confirm both rate-limit bindings exist in `wrangler.jsonc` for the production env.** Production inherits from the
   top-level block by default; verify `MCP_LIMITER` and `MCP_AUDIT_LIMITER` both appear with the expected `namespace_id`
   and `simple` values.
3. **Verify discoverability surfaces.** After deploy, `curl -s https://anc.dev/.well-known/mcp/server-card.json | jq`
   returns the SEP-1649 server card with `protocolVersion: "2025-06-18"`, `authentication.required: false`, and
   `transport.type: "streamable-http"`. Legacy alias `curl -s https://anc.dev/.well-known/mcp | jq` returns the same
   body. `curl -s https://anc.dev/mcp-skill.md | head -1` returns the markdown twin's first heading.
   `/.well-known/ai.txt` carries `Programmatic-API: https://anc.dev/mcp` and
   `Contact: mailto:support@anc.dev`.
4. **Smoke the handshake.** `tests/e2e/mcp.e2e.ts` and `tests/e2e/discoverability.e2e.ts` ship as the staging-mcp
   Playwright project, which `scripts/release/preflight.sh e2e` runs against the deployed release build alongside the
   other three live projects. Run the gate rather than the project directly; it stages CF Access and fails on a project
   that refuses to start, which a bare `playwright test` reports as a non-zero exit with no failing test.

### Breaking: server-card schema moves to SEP-1649 shape

This release changes the wire shape of the descriptor served at `/.well-known/mcp/server-card.json` and its legacy
aliases (`/.well-known/mcp`, `/mcp.json`, `/.well-known/mcp.json`). Two fields changed value or type:

- `version` no longer carries the MCP spec revision. It is now the card-format version (`"1.0"`); the spec revision
  moved to a new `protocolVersion` field (`"2025-06-18"`).
- `transport` changed from the string `"streamable-http"` to an object `{ "type": "streamable-http", "endpoint": ... }`.

A client of the prior descriptor that read `version` for the spec revision, or compared
`transport === "streamable-http"`, must switch to `protocolVersion` and `transport.type`. The prior shape shipped to
production in the MCP discovery release, so the consumer base is small, but the change is not backward compatible and
ships without a compatibility shim.

### Cost-control posture: `score_cli` never bypasses the cache

The MCP surface has no `force_refresh` flag and no path that forces a fresh audit on an already-cached binary.
`get_scorecard` is the cheap read; `score_cli` is the cache-miss-only metered path. Operators relying on this rule
should note: the rule is contract, not enforcement. A future PR that adds a "force refresh" parameter would silently
break the cost model; the regression guard is `tests/worker-mcp-audit.test.ts`, which asserts that a cache hit on
`score_cli` returns `audited: false` rather than running the container.

→ Rationale and limiter-pair design:
[`RELEASES-RATIONALE.md` § MCP endpoint rate limits and cost gates](./RELEASES-RATIONALE.md#mcp-endpoint-rate-limits-and-cost-gates).

### Kill-switch flip procedure

```bash
# Take the whole endpoint offline (surface emergency).
wrangler secret put MCP_ENABLED                  # enter `false` when prompted
# Re-enable.
wrangler secret put MCP_ENABLED                  # enter `true` when prompted

# Disable only score_cli (MCP-only); reads stay live.
wrangler secret put MCP_LIVE_SCORING_ENABLED     # enter `false`
wrangler secret put MCP_LIVE_SCORING_ENABLED     # enter `true` to restore
```

Both are env-scoped: pass `--env staging` to flip staging only, and omit `--env` entirely for production, which is the
top-level config with no `env.production` block. Propagation is bounded by the secret-read TTL on the next request to a
fresh isolate; warm isolates pick up the new value when the underlying env mapping refreshes. Recovery from a
surface-level emergency uses `MCP_ENABLED`. A cost-level emergency uses `scoring_disabled` (see
[Cost guardrails](#cost-guardrails)), the `SCORE_KV` switch that stops every live CLI audit, `score_cli` included;
`MCP_LIVE_SCORING_ENABLED` is the MCP-only switch that stops `score_cli` and leaves `/api/score` running. Both keep the
read tier serving cached scorecards.

`OG_VIDEO_ENABLED` stops every og:video render request (audit hooks and the curated pass) without a deploy; pages keep
naming the clips that exist. It is a secret on the site Worker in both environments, read as `=== 'true'`, so unset is
off:

```bash
printf true | bunx wrangler secret put OG_VIDEO_ENABLED --name agentnative-site-staging   # staging on
printf false | bunx wrangler secret put OG_VIDEO_ENABLED --name agentnative-site          # production off
```

`MCP_LEGACY_ENABLED` is a var, so `wrangler secret put` on that name fails with Cloudflare API 10053. Flip it by editing
the committed `"true"` to `"false"` in the target environment's `wrangler.jsonc` block and shipping that through a PR;
`wrangler deploy --var MCP_LEGACY_ENABLED:false` is the transient drill override, and the next plain deploy reverts it.
Hazards and the full procedure: [`docs/runbooks/mcp-operator.md`](docs/runbooks/mcp-operator.md).

## Staging access (Cloudflare Access)

Staging Worker gated by CF Access. Browser: SSO/email-OTP at `https://agentnative-site-staging.brettdavies.workers.dev`
(90-day session). CLI: `CF-Access-Client-Id` + `CF-Access-Client-Secret` headers from 1Password (see
`scripts/staging-cache-smoke.sh` for the item lookup convention).

Bootstrap (idempotent):

```bash
CF_ACCOUNT_ID=<account-id> ./scripts/cf-access-bootstrap.sh
```

Inventory + rotation playbook + dashboard permission-group gotcha:
[`docs/solutions/tooling-decisions/cloudflare-access-staging-worker-2026-05-19.md`](docs/solutions/tooling-decisions/cloudflare-access-staging-worker-2026-05-19.md).

## CI

Two workflows gate pull requests:

| Workflow      | Fires on                                           | Purpose                                                                              |
| ------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `ci.yml`      | PR with any change outside `docs/**` / root `*.md` | Heavy pipeline: `bun install → lint → build → test → wrangler --dry-run`. ~30s warm. |
| `ci-stub.yml` | PR that touches only `docs/**` or root `*.md`      | No-op stub. Emits the required check name without running the heavy pipeline. ~5s.   |

Both jobs are named `lint · build · test · wrangler`.

`ci.yml`'s `paths-ignore:` list and `ci-stub.yml`'s `paths:` list must stay identical.

→ Rationale + status-check context pitfall:
[`RELEASES-RATIONALE.md` § CI workflow split](./RELEASES-RATIONALE.md#ci-workflow-split).

## Secrets

GitHub Actions secrets on `brettdavies/agentnative-site`:

| Secret          | Purpose                                                                                                 | Rotation                                |
| --------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `CF_API_TOKEN`  | Cloudflare API token with `Workers Scripts:Edit` + `Account:Read`. Used by `wrangler-action` to deploy. | Max 1 year; renew before expiry.        |
| `CF_ACCOUNT_ID` | Cloudflare account ID. Surfaces to wrangler via `CLOUDFLARE_ACCOUNT_ID` env.                            | Changes only if the CF account changes. |

`GITHUB_TOKEN` is provided by GitHub Actions automatically.

Worker secrets, set with `wrangler secret put` on each site Worker (`agentnative-site` and `agentnative-site-staging`).
The kill-switch secrets are in § Bindings added by the MCP endpoint.

| Worker secret           | Purpose                                                                                                                                                                                                                               | Rotation                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `CLIENT_IP_HMAC_SECRET` | HMAC key for the client address in every rate-limit key and hourly window. Generate it (`openssl rand -hex 32`), a different value on each Worker. Both Workers MUST hold it before a deploy, production before a release: without it `POST /mcp` answers 500 and every fresh audit on that Worker is refused. | Any time; rotating starts every bucket and window over. |

Secrets are also mirrored in 1Password for disaster recovery and cross-device use.

## Branch protection

Rulesets committed under `.github/rulesets/`, applied to the repo via the GitHub API:

- `protect-main.json`: required signatures, linear history, squash-only merges via PR, required status checks (`ci`,
  `guard-docs`, `guard-release-branch`), creation/deletion blocked, non-fast-forward blocked.
- `protect-dev.json`: required signatures, deletion blocked, non-fast-forward blocked. PR-only norm is convention +
  `guard-release-branch` on the main side.

Both sets grant the repository admin role `bypass_mode: always`, so every rule above describes what the rules stop
*other* actors doing. An admin can delete either branch, and "deletion blocked" will not intervene. That bypass is
deliberate: it is also what makes the branch recoverable, since restoring a deleted forever-branch means pushing it back
from a local clone. Recover `dev` with `git push origin dev:refs/heads/dev` from a checkout that still holds the tip;
the merge commit GitHub recorded for the last merged PR (`gh pr view <n> --json merge_commit_sha`) confirms which commit
the branch should land on.

### Applying changes

```bash
# First apply (creating a ruleset):
gh api -X POST repos/brettdavies/agentnative-site/rulesets \
  --input .github/rulesets/protect-dev.json

# Subsequent updates (replace by ID — find via `gh api repos/.../rulesets`):
gh api -X PUT repos/brettdavies/agentnative-site/rulesets/<id> \
  --input .github/rulesets/protect-main.json
```

→ Status-check context strings (inline vs reusable):
[`RELEASES-RATIONALE.md` § Status-check context strings](./RELEASES-RATIONALE.md#status-check-context-strings).

## Skill releases

The `agent-native-cli` skill lives in this repo under `skill/agent-native-cli/`. The build packs its git-tracked files
into one deterministic archive and publishes it with its record: `/skill.json` (the record), `/skill` (the install
page), `/.well-known/agent-skills/index.json` (the discovery index), and
`/.well-known/agent-skills/agent-native-cli/<version>.tar.gz` plus its `VERSION` pointer (the package). The archive's
bytes depend on the tracked tree and its index modes alone, so one tree always has one SHA-256. Surface contract in
`DESIGN.md` §3.9.

### The versioning contract

The skill's version lives in `skill/agent-native-cli/VERSION`, one SemVer line, and is independent of the site's release
stamp and of the spec the bundle vendors. The skill has no tags or GitHub Releases of its own: its release notes are the
site release's `skill`-scoped changelog bullets.

A PR that changes any tracked file under `skill/agent-native-cli/` bumps `VERSION` in the same PR, files its change
under the PR's `## Changelog` section, and uses the commit scope `skill` (`feat(skill):`, `fix(skill):`). Preflight
refuses a release whose package changed without a higher version.

The rules cover only the surfaces the contract names. The contract is what hosts, `anc skill install`, and agents
running an installed copy rely on:

- **The archive:** one `.tar.gz` whose root holds `SKILL.md`, at `/.well-known/agent-skills/agent-native-cli/<version>.tar.gz`,
  named by the record's `source.url`, `source.digest`, and `source.size`. The installer extracts it into the host's
  skills directory as `agent-native-cli`.
- **Skill identity:** the `name: agent-native-cli` field of `SKILL.md`'s frontmatter, which hosts find the skill by and
  which names the install directory.
- **The record:** the `/skill.json` keys at `schema_version` 1. A key is only ever added.
- **Update check:** `bin/check-update`'s path; its output, one `UPGRADE_AVAILABLE <old> <new>` line or nothing; its exit
  code, 0 in every case; its `AGENTNATIVE_SKILL_DIR`, `AGENTNATIVE_SKILL_REMOTE_URL`, and `AGENTNATIVE_SKILL_STATE_DIR`
  overrides; and the `update-snoozed` and `disabled` files an agent writes under `$HOME/.cache/agent-native-cli/`, as
  `references/update-check.md` describes.
- **Version file and pointer:** `VERSION`, one SemVer line at the archive root, and the same line at
  `/.well-known/agent-skills/agent-native-cli/VERSION`, which every installed copy's `bin/check-update` fetches and
  compares with its own.
- **Vendored spec:** `spec/`, holding the spec release `spec/VERSION` names, and its principles and their MUSTs. A
  re-vendor that renames or removes a principle, or tightens a MUST existing consumers meet, is a break; one that adds
  requirements without tightening an existing tier is an addition; prose-only edits are neither, whatever level the spec
  release itself took.

The names, layout, wording, and examples of `getting-started.md`, `references/`, and `templates/` are not contract, nor
is the wording of `SKILL.md`'s body, the `description` field's wording while it keeps the skill findable for the tasks it
covers, the code inside `templates/`, or `bin/check-update`'s cache file and TTLs.

| Bump  | Holds                                                                                                       |
| ----- | ----------------------------------------------------------------------------------------------------------- |
| Patch | Doc updates, internal cleanups, non-substantive template edits, a vendored patch-level spec bump            |
| Minor | New templates, reference docs, or bundle files (additions), a vendored spec bump that adds requirements     |
| Major | A contract surface removed, renamed, or retyped, or a vendored spec bump that tightens MUSTs consumers meet |

Before 1.0, a break or an addition moves the middle number and a fix moves the last: `0.6.0` becomes `0.7.0` or
`0.6.1`.

### Release procedure

1. **Change the package** in a PR to `dev`: edit under `skill/agent-native-cli/`, bump `skill/agent-native-cli/VERSION`
   by the table above, and commit with the `skill` scope. CI builds the package and runs the package tests.
2. **Staging.** The `dev` merge deploys the candidate package to staging.
3. **Release `dev` → `main`** through the standard `release/*` flow above. Preflight's `build` group compares the
   build's `version` and `source.digest` with production's `/skill.json`. It passes when both are equal or the version is
   higher by SemVer, and fails with `skill-package-changed-without-version-bump`, `skill-version-decreased`, or
   `skill-tree-dirty` (an uncommitted edit under `skill/agent-native-cli/`). With production unreachable it compares the
   release branch's `skill/agent-native-cli/` with `origin/main`'s and never skips. Its `dist` group checks the deployed
   staging build's record version and archive SHA-256 against the source.
4. **Cache-purge** after the deploy, through the Cloudflare cache-purge API (token in 1Password). The purge stays a
   manual step; no repo script calls it. Purge these five mutable URLs:

   - `https://anc.dev/skill.json`
   - `https://anc.dev/skill`
   - `https://anc.dev/skill.md`
   - `https://anc.dev/.well-known/agent-skills/index.json`
   - `https://anc.dev/.well-known/agent-skills/agent-native-cli/VERSION`

   With a Cloudflare API token that holds Cache Purge on the `anc.dev` zone in `CF_API_TOKEN` and the zone ID in
   `CF_ZONE_ID`:

   ```bash
   curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
     -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
     --data '{"files":["https://anc.dev/skill.json","https://anc.dev/skill","https://anc.dev/skill.md",
       "https://anc.dev/.well-known/agent-skills/index.json",
       "https://anc.dev/.well-known/agent-skills/agent-native-cli/VERSION"]}'
   ```

   The archive at `<version>.tar.gz` is immutable and is not purged: its URL names its version.
5. **Verify** with `scripts/release/postflight.sh --env prod purge`. It checks that the served record's `version` equals
   `skill/agent-native-cli/VERSION` at HEAD, that the archive at `source.url` hashes to `source.digest` with no
   `Content-Encoding`, that the index entry equals the record, and that the version pointer equals the version.

### Rollback

- A rollback across a skill version purges the same five mutable URLs as a release.
- A version that ever reached production is never reused: a fix after a bad release is a higher version. Preflight
  compares with what production serves now, so after a rollback it cannot see the version the rollback removed. Before
  choosing a version, list those that reached `main` and pick one above all of them:

  ```bash
  git log --format= -p origin/main -- skill/agent-native-cli/VERSION | grep -E '^\+[0-9]'
  ```

- Once `anc` 0.8.0 ships, the hosted install is fixed forward and never rolled back past: a record older than the
  archive shape is git-shaped, and every 0.8.0 install refuses it with `record-invalid`.

→ Rationale: [`RELEASES-RATIONALE.md` § Skill releases](./RELEASES-RATIONALE.md#skill-releases).

## Related docs

- [`RELEASES-PREFLIGHT.md`](./RELEASES-PREFLIGHT.md): pre-release verification checklist. Gates every `release/*` PR.
- [`RELEASES-POSTFLIGHT.md`](./RELEASES-POSTFLIGHT.md): post-deploy verification, last-good identifier, backport.
- [`RELEASES-RATIONALE.md`](./RELEASES-RATIONALE.md): release flow rationale, CI design, status-check pitfalls
- [`AGENT.md`](./AGENT.md): onboarding, repo conventions, tool-site sequencing
- [`DESIGN.md`](./DESIGN.md): design system and build contract
- [`docs/TODOS.md`](./docs/TODOS.md): deferred work (not in v0 scope)
