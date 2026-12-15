---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: ce-plan-bootstrap
title: "Keep the spec in src/data/spec, retire the spec repo, and rename this repo to agentnative - Plan"
type: refactor
status: proposed
date: 2026-12-12
topic: spec-fold
---

# Keep the spec in src/data/spec, retire the spec repo, and rename this repo to agentnative - Plan

**Target repos:** `brettdavies/agentnative-site` (this repo; unprefixed paths, `brettdavies/agentnative` after U11), `brettdavies/agentnative-cli` (paths prefixed `cli:`), `brettdavies/agentnative` (the spec repo, `brettdavies/agentnative-spec-archive` after U7; paths prefixed `spec:`), `brettdavies/dotfiles` (paths prefixed `dotfiles:`).

---

## Goal Capsule

- **Objective:** this repo holds the agent-native CLI standard, frozen at 0.8.0, in `src/data/spec/`, the CLI vendors it from there, the spec repo is frozen, renamed `agentnative-spec-archive`, private and archived, and this repo carries the name `brettdavies/agentnative`.
- **Means:**
  - Keep only the spec files in `src/data/spec/`, which already holds them, and leave every other spec-repo file in the archive (KTD1, Appendix).
  - Freeze `src/data/spec/` at spec 0.8.0, so `SPEC_VERSION` stays `0.8.0` with one meaning (KTD2).
  - Point the CLI's vendor at this repo's release tags (KTD3).
  - Retire the spec repo, then rename this repo once the name is free (KTD6 to KTD9).
- **Authority:** Brett's answers of 2026-12-12 (Key Decisions) outrank this plan. Within it, Requirements outrank KTDs, and KTDs outrank unit text. Each repo's own `AGENTS.md` and `RELEASES.md` govern its branches, releases, reviews and merges.
- **Execution profile:** one site PR (PR1) and its release, one CLI PR and release, Brett's account actions for the spec repo, a dotfiles PR that drops the spec prime's config, a site PR and release that point the spec changelog at the archive with the CLI's re-vendor and the solutions docs' spec links, then the rename: Brett's account action, one site PR and release, one CLI PR, one dotfiles PR, and a solutions refresh. Each unit names the session that carries it out.
- **Stop conditions:**
  - The freeze report (U1) shows an open spec PR, a contract change on spec `dev` or `main` that `v0.8.0` does not carry, or a local spec branch with no disposition.
  - PR1 changes a byte of `src/data/spec/VERSION`, `src/data/spec/CHANGELOG.md`, or any `src/data/spec/principles/` file, or adds a file to `src/data/spec/` (R1).
  - A guard refusal or a failing check: stop and report to agentnative-site-prime rather than working around it.
  - Before U7, a default-branch file of this repo or the CLI, or a served anc.dev surface, outside R6's changelog exceptions, still links or reads the spec repo (U6).
  - Before U11, any clone, script default or link that means the spec still names `brettdavies/agentnative`, outside R10's exceptions (KTD7).
- **Who finishes:** agentnative-site-prime coordinates every unit and runs the releases (U4, U9, U12). Each unit's heading names its carrier.

---

## Product Contract

### Summary

The spec stays where the site already vendors it, `src/data/spec/`, and the folder becomes the spec's only home. It already holds every spec file, byte-equal to spec tag `v0.8.0`: `VERSION`, `CHANGELOG.md`, the eight principle files, `scoring.md` and `flag-names.md`. Nothing else comes from the spec repo; PR1 rewrites the folder's README note and points every link at this repo.

The spec does not change after 0.8.0 (Brett). `src/data/spec/VERSION` keys stored scorecards and board aggregates and stays `0.8.0`.

The CLI's `scripts/sync-spec.sh` reads `src/data/spec/` at this repo's latest release tag. Once nothing published reads or links the spec repo, Brett freezes, renames, privatizes and archives it. With the name `brettdavies/agentnative` free, Brett renames this repo to it, and one sweep per repo moves every reference to the new name.

### Problem Frame

The standard lives in `brettdavies/agentnative`, and the site, the CLI and the skill bundle each carry a copy re-vendored by hand. The site is turning toward the web audit, Brett expects to deprecate the spec, and the spec takes no version after 0.8.0. Until it is deprecated, the spec needs one home that the CLI can vendor and that survives the spec repo's retirement.

The spec repo has no open issues or PRs, 3 stars and no forks. Readers reach the standard through anc.dev. What keeps the repo alive is the consumers that link to it and vendor from it, and this plan moves both.

### Requirements

**The spec in this repo**

- R1. `src/data/spec/` holds the spec files (`VERSION`, `CHANGELOG.md`, `p*-*.md`, `scoring.md`, `flag-names.md`) and the site's README note, and no other spec-repo file; the Appendix records why each other file stays in the archive. Through PR1 the spec files keep the bytes of spec tag `v0.8.0`.
- R2. `src/data/spec/` ships on `main`. Nothing guards it off `main`.
- R3. `SPEC_VERSION` stays `0.8.0`, and stored scorecards, cache keys, board aggregates, badges and the footer keep their values.
- R4. `src/data/spec/` holds spec 0.8.0 for good (Brett): `VERSION` and the principle files (`p*-*.md`, `scoring.md`, `flag-names.md`) keep the bytes of spec tag `v0.8.0`.

**CLI vendoring**

- R5. The CLI's `scripts/sync-spec.sh` vendors `src/data/spec/` from this repo. With no arguments it reads this repo's latest release tag; `--ref` takes any branch, tag or SHA. Its first run after U5 changes no vendored byte.

**Links and routing**

- R6. Nothing sends a reader or a build to the spec repo: no file on the default branch of this repo or the CLI repo, and no anc.dev page, markdown twin, llms file or JSON-LD block. The exceptions are generated change history: `src/data/spec/CHANGELOG.md` and its copies in the bundle and the CLI, this repo's and the CLI's root `CHANGELOG.md`, and `skill/CHANGELOG.md`.
- R7. Every skill bundle link to the spec points into this repo. The bundle's `spec/` equals the copied set of `src/data/spec/`, and each change to bundle bytes carries one skill version bump.

**Retirement and rename**

- R8. The spec repo is frozen with every in-flight branch dispositioned, then renamed `agentnative-spec-archive`, made private and archived, each on Brett's go. Its history, tags, releases, issues and PRs stay in the archive.
- R9. Once R8 holds, this repo is `brettdavies/agentnative`, and every file in the sweep set (U10, U13, U14, U15) names the new slug. Worker names, hostnames and Cloudflare resources keep `agentnative-site`.
- R10. Before this repo takes the name, every local clone, script default and link that means the spec names the archive, so nothing that means the spec reaches this repo through the reused name. The exceptions are the copies on U6's wrong-target list, which Brett accepts at U11's go, and `brettdavies/agentnative-skill`'s links if the sibling plan keeps that repo.

### Key Decisions

Brett's answers of 2026-12-12, relayed by agentnative-site-prime, are settled. Brett's own words on the direction: "we're likely going to deprecate the spec all together as the site pivots toward web audit vs cli. let's ensure this repo has the spec files in the existing vendor folder structure and they are guarded off main (if they are already)."

- **No canonical spec home outside the vendor folder (Brett).** The spec files stay in `src/data/spec/`. No top-level spec directory, no spec tags, and no spec release workflow.
- **This repo holds the spec files and nothing else from the spec repo (Brett).** His words of 2026-12-12: "maybe not required. we only need the spec files themselves and maybe supporting files (if any), not the whole repo." `src/data/spec/` already holds the spec files; the Appendix gives, for each other file, why nothing in this repo or the CLI needs it.
- **The spec repo's issue templates stay in the archive (Brett).** His words of 2026-12-12: "not sure any of them are actually required for the website repo. can stay in the spec repo which is private and archived." `pressure-test`, `spec-question` and `grading-finding` do not come to this repo, and no routing text names them. Grading findings already have the CLI's `scoring-bug` template.
- **`src/data/spec/` stays on `main` (Brett).** It is not guarded today. Production reads `src/data/spec/VERSION`, which keys stored scorecards, and the MCP spec tools serve the folder. Guarding it waits for the spec's deprecation.
- **The CLI vendors from this repo's `src/data/spec/` (Brett).**
- **The spec does not change after 0.8.0 (Brett).** His words of 2026-12-12: "the spec [won't] change from here on out." No spec version follows 0.8.0 and no change to spec text lands, the flag-capability plan's pending A1 and BC1 included; agentnative-site-prime takes those two up with agentnative-cli-prime (KTD2).
- **No test holds the freeze (Brett, 2026-12-12).** Review of each PR holds it.
- **The spec repo is frozen, renamed `agentnative-spec-archive`, made private, and archived (Brett).** Archiving was agentnative-site-prime's recommendation, and Brett did not object. Brett gives the go for each step at execution time.
- **This repo becomes `brettdavies/agentnative` as the final step (Brett),** once the spec repo has freed the name.
- **The sibling skill plan's overlaps O1 to O6 keep their owners (Brett),** rechecked in Coordination.
- **The P3 SHOULD `p3-should-unprefixed-command-list` is in spec 0.8.0.** `feat/p3-should-unprefixed-command-list` merged into spec `dev` as #53 (8b84077), and `v0.8.0` and `src/data/spec/principles/p3-progressive-help-discovery.md` carry the rule. No spec version follows 0.8.0 (U1).
- **Directory listings keyed on this repo's GitHub URL wait for the rename or are edited after it (Brett).** The MCP directory listings plan records each one as its Decision 6 (L1 in Coordination).

### Acceptance Examples

- AE1. Covers R1, R3.
  - **Given:** PR1 has merged to `dev`.
  - **Then:** `git diff origin/main -- src/data/spec/VERSION src/data/spec/CHANGELOG.md 'src/data/spec/principles/p*-*.md' src/data/spec/principles/scoring.md src/data/spec/principles/flag-names.md` prints nothing, and `SPEC_VERSION` is `0.8.0`.
  - **And:** `get_spec_section('readme')` returns the rewritten note, and `list_spec_sections` lists the same slugs as before PR1.
- AE2. Covers R5.
  - **Given:** U5 has landed and the CLI's sync runs with no arguments.
  - **Then:** it prints `vendoring v0.0.<epoch>-g<sha7> (<sha7>) from github.com:brettdavies/agentnative-site via gh api` and leaves `src/principles/spec/` unchanged.
- AE3. Covers R8, R9, R10.
  - **Given:** U12 is done.
  - **Then:** `gh repo view brettdavies/agentnative-spec-archive --json visibility,isArchived` reads `PRIVATE` and `true`; `git -C ~/dev/agentnative-spec remote get-url origin` names `agentnative-spec-archive`; an anonymous `curl -sI https://github.com/brettdavies/agentnative-site` answers `301` to `https://github.com/brettdavies/agentnative`.
  - **And:** `src/data/spec/CHANGELOG.md` names no `github.com/brettdavies/agentnative/` link.

### Scope Boundaries

**Non-goals (considered and not built)**

- **A spec home outside `src/data/spec/`, spec tags, or a spec release workflow.** Brett's decision.
- **A spec version after 0.8.0, or any change to spec text.** Brett's decision; U9's link rewrite in `CHANGELOG.md` changes no spec text.
- **Importing the spec repo's other files** (its README, contributing, product and licence files, issue templates, `principles/AGENTS.md`, `docs/`). Brett's decision; the archive keeps them (Appendix).
- **A test that holds the frozen files.** Brett's decision; review holds the freeze.
- **Guarding `src/data/spec/` off `main`.** It waits for the spec's deprecation (Brett).
- **Serving `src/data/spec/` files as anc.dev routes.** The repository and the MCP spec tools serve the text.
- **Importing the spec repo's git history.** `main` takes only squash-merged, signed `release/*` PRs, and the archive keeps the history.
- **A deprecation notice in the spec repo.** It needs a PR through the spec repo's own release flow, and the repo goes private once nothing links it (U7). A reader who follows an old link then gets GitHub's 404.
- **The spec repo's checks** (`validate-principles`, `check-last-revised`, `check-release-version`, `check-links`, the Vale spec register and its prose tests). They check spec edits, and the frozen spec takes none.
- **Renaming the Workers, their `workers.dev` hostnames, Cloudflare resources, `package.json`'s `name`, the local checkout path, slot directories or the prime's name** (KTD8).
- **Rewording "vendored" in the MCP spec tools' descriptions or the server card** (`src/build/11a-discovery-emit.mjs`). The Worker serves a bundled copy, so the word stays accurate, and registries index both texts.
- **A public placeholder repo at either old name.** This repo takes `brettdavies/agentnative`, and no repo is ever created at `brettdavies/agentnative-site`, which would end GitHub's redirect.

### Deferred to Follow-Up Work

- **The agent-skills copies.** `brettdavies/agent-skills` `prose-check/vale/BRAND.md` follows this repo's `BRAND.md` on its next sync (O3), and `unslop/scripts/score.py` names `agentnative-spec` in a message string. Owner: that repo.
- **Vale configs that point at the spec checkout.** The "Prose scrubbing" sections of `brettdavies/.github`, `brettdavies/lmgroktfy` and `brettdavies/xurl-rs`, and the `github-repo-setup` template in `brettdavies/agent-skills`, run Vale with the config in `~/dev/agentnative-spec`. They keep working while the checkout stays (A4), and move to another config before it is removed. Owner: the canon owner in `brettdavies/agent-skills`.
- **The CLI's own brand files.** `cli:BRAND.md` and `cli:styles/brand/` are CLI-owned copies with no sync; U5 repoints only their links.
- **Retiring the spec itself** when Brett deprecates it: guarding or removing `src/data/spec/`, the MCP spec tools and the bundle's `spec/`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **`src/data/spec/` holds the spec files and its README note, nothing more.**
  - The spec files are already there, byte-equal to `v0.8.0`. `scoring.md` and `flag-names.md` stay beside the principle files because consumers read them: the CLI vendors both, the MCP spec tools serve them, and the site's `/methodology` and `/about` pages mirror them by hand.
  - Every other spec-repo file stays in the archive (Appendix). The principle files keep their relative links to `principles/AGENTS.md`, `docs/badge.md` and `docs/decisions/p1-behavioral-must.md` as written: nothing builds from those targets, and the links do not resolve in `src/data/spec/`, the bundle or the CLI's copy today.
  - `src/data/spec/README.md` stays the site's note, rewritten for the frozen spec: what the folder holds, that it is the spec's home at 0.8.0 and the CLI vendors from it, the archive's name, and the CC BY 4.0 terms the spec text carries, which the root `README.md` licence section points at. The note's version table is already in `scripts/SYNCS.md`, and `AGENTS.md` points there (U3).
  - Rejected: a separate spec directory, and importing the spec repo's README, contributing, product, licence and process files (Brett).
- KTD2. **`src/data/spec/` is frozen at spec 0.8.0.**
  - Brett's answer (Key Decisions): no spec version follows 0.8.0. `VERSION` and the principle files keep their `v0.8.0` bytes, so every reader sees one version with one meaning:
    - `SPEC_VERSION` keeps reading `src/data/spec/VERSION`. It keys CLI scorecards (`scores/<target>/<specVersion>.json`, `src/worker/score/cache.ts`), web scorecards and board aggregates (`audits/web/<hash>/<specVersion>.json`, `src/worker/audit-web/cache.ts`), and is written into every web scorecard and every `/api/score` answer.
    - The MCP spec tools serve the text that graded the scorecards beside them, labelled with the same version.
    - The bundle's `spec/` copies the folder, and `tests/principle-reconciliation.test.ts` keeps reading it.
  - No cache key rotates and no board rescore starts from the spec. `CHANGELOG.md` changes once, in U9's link rewrite, which changes link targets and no spec text.
- KTD3. **The CLI pins this repo's release tags.**
  - `cli:scripts/sync-spec.sh` reads `src/data/spec/{VERSION,CHANGELOG.md}` and `src/data/spec/principles/{p*-*.md,scoring.md,flag-names.md}` from `brettdavies/agentnative-site` (`SPEC_REMOTE_URL`) into `cli:src/principles/spec/`, through the GitHub contents API as it does today.
  - With no `--ref`, it resolves this repo's latest release tag, the stamp `v<base>.<epoch>-g<sha7>` that `RELEASES.md` § After merge cuts on each production release, matched by the stamp form of `RELEASE_TAG_RE` (`scripts/release/_lib.sh`) so a raised `SITE_VERSION_BASE` still resolves: `gh api --paginate repos/brettdavies/agentnative-site/git/matching-refs/tags/v --jq '.[].ref | sub("refs/tags/"; "")' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+-g[0-9a-f]{7}$' | sort -V | tail -n 1`. The tag is immutable and names what production serves. The spec at every such tag is 0.8.0 (KTD2), so after U5 a run writes at most `CHANGELOG.md`, as it does once for U9's link rewrite.
  - `--ref <branch|tag|SHA>` reads any ref, as it does today. Every run prints the line it prints today, `vendoring <ref> (<sha7>) from github.com:<owner>/<repo> via gh api`, for the PR body.
  - A ref GitHub answers 404 or 422 for exits 1 with `error: ref <ref> not found on brettdavies/agentnative-site (latest release tag <tag>)` and `fix: scripts/sync-spec.sh` or `--ref <branch>`. Only a transport or auth failure before the first file arrives falls back to `SPEC_ROOT`; a failure after it exits 1 with the vendored tree unchanged. A ref that exists but carries no `src/data/spec/VERSION`, such as one on an override that still names the spec repo, exits 1 before writing any file, naming the repo, the ref and the latest release tag.
  - It fetches every file into a temporary directory and copies them into `src/principles/spec/` only once all have arrived, so a failed fetch leaves the vendored tree as it was.
  - The local fallback (`SPEC_ROOT`) is a site checkout, `$HOME/dev/agentnative-site` by default, read through `git show`.
  - `--help` prints the header comment block up to its first non-comment line, in place of today's fixed `sed -n '2,58p'`, because the rewritten header changes the line count.
  - The CLI's release gate stays the `cli:RELEASES-PREFLIGHT.md` checklist item, reworded: a sync with no arguments leaves no diff.
  - Rejected: `main` as the default ref. It holds the same bytes as the latest release tag but moves, so a recorded ref would not say which release it read.
  - Rejected: a file anc.dev serves. It has no version pin.
- KTD4. **The bundle's spec copy is committed, and a test holds it.**
  - `skill/agent-native-cli/spec/` keeps its copy of `VERSION`, `CHANGELOG.md` and `principles/{p*-*.md,scoring.md,flag-names.md}`, and `tests/skill-spec-copy.test.ts` keeps holding each byte-equal to `src/data/spec/`. The spec is frozen, so U9's changelog link rewrite is the one change to those bytes, and U9 copies the file.
  - `reading-the-spec.md` stays a committed bundle file. Its `flag-names.md` link points at `https://github.com/brettdavies/agentnative-site/blob/main/src/data/spec/principles/flag-names.md`, and its `principles/AGENTS.md` link becomes plain text naming the archive. The test keeps every link absolute and adds that none names `github.com/brettdavies/agentnative/`.
  - `scripts/sync-spec.sh` is deleted: its source is the spec repo, and nothing replaces it.
- KTD5. **The site's `BRAND.md` and Vale brand pack are site-owned.** `scripts/sync-prose-tooling.sh` reads the spec repo's `main`, so it is deleted. The root `BRAND.md`, which already drops the skill channel, is the voice source of truth (O3); its header stops naming the spec repo, and each `styles/brand/*.yml` `link:` field and `styles/brand/README.md` point at it. The site's copy is the right home: this repo's Vale brand pack links it, and `PRODUCT.md` and `skill/PRODUCT.md` name it. The spec repo's `BRAND.md` stays in the archive.
- KTD6. **The spec repo is retired in a fixed order.**
  1. Freeze (U1): no new spec work, every branch dispositioned, `publish.yml` disabled.
  2. Nothing published reads or links it: PR1 released (U4) and the CLI release that carries U5.
  3. Rename to `agentnative-spec-archive`, make private, archive, in that order, each on Brett's go (U7). A rename keeps GitHub's redirect from the old name, a private repo answers 404 to an anonymous reader, and archiving makes it read-only and stops its workflows and Dependabot.
  - The skill repo's routing (O2) is settled by the private flip, which the sibling plan's deletion check accepts.
- KTD7. **This repo takes the name only after the spec's clones and links move to the archive name.**
  - When a repo takes a name that is only a redirect, GitHub ends that redirect: `docs/solutions/best-practices/github-repo-rename-release-pipeline-resilience-2026-04-20.md` names this "alias-shadow". After U11, `brettdavies/agentnative` is this repo, so any clone, script or link that still means the spec by that name reaches this repo instead:
    - a clone whose `origin` is `brettdavies/agentnative.git` fetches and pushes this repo. Today that is `~/dev/agentnative-spec` and its worktree `~/dev/agentnative-spec-dashforms`; the directories under `~/slots/agentnative-spec/` hold no git checkout;
    - `src/data/spec/CHANGELOG.md`'s 56 links to spec PRs, issues and compare views resolve to this repo's PRs and issues of the same numbers;
    - the CLI's sync default before U5 would read this repo's root, find no `principles/` and fail.
  - U8 repoints the spec clones; U9 points the changelog links (in a site release and in the CLI's copy) and the solutions docs that mean the spec at the archive name; and U5 has moved the CLI before U7. U11 waits on all three.
- KTD8. **The rename changes the GitHub slug and keeps every other name.**
  - Changed: every `github.com/brettdavies/agentnative-site` URL and `brettdavies/agentnative-site` slug in the sweep set, `cliff.toml`'s `[remote.github] repo`, and each `gh … --repo` or `-R` argument.
  - Kept: the Worker names `agentnative-site` and `agentnative-site-staging`, the `agentnative-site-staging.brettdavies.workers.dev` hostname that Cloudflare Access, `ANC_STAGING_BASE_URL` and the release scripts name, the R2, KV, queue and container names, `package.json`'s `name` (it names no published package), and change records: `docs/plans/`, `docs/brainstorms/`, `docs/research/`, the root `CHANGELOG.md`, `skill/CHANGELOG.md`.
  - Kept: the local checkout path `~/dev/agentnative-site`, the slot directories `~/slots/agentnative-site/<n>`, the prime's name `agentnative-site-prime` and its `primes.tsv` line. Decided by this plan:
    - agent-slot names a repo by its checkout directory (`agent-slot repos` lists `agentnative-spec` with origin `brettdavies/agentnative.git` today), so a checkout name that differs from the GitHub name works.
    - Claude Code keys a project's memory on the checkout path, so moving the checkout detaches the prime's memory.
    - `dotfiles:stow/local/dot-config/systemd/user/search-presence-release.service`, the CLI's `SKILL_SITE_ROOT` default (and `SPEC_ROOT` after U5), and the solutions docs name the path.
    - The cost: `agent-slot repos` shows `agentnative-site` with origin `brettdavies/agentnative.git`.
  - Kept: `src/data/spec/principles/scoring.md`'s one link to `brettdavies/agentnative-site`. GitHub's redirect resolves it, and the file is frozen (KTD2).
- KTD9. **What GitHub's redirect does not carry.** GitHub redirects the old slug for browsers, `git` and the REST API, so a link that is missed keeps working. These break anyway:
  - **Search qualifiers.** GitHub search does not follow a rename: `gh search issues --repo brettdavies/agentnative-site` in three issue templates, and the `repo:brettdavies/agentnative-site` queries in Brett's profile README, return nothing after U11.
  - **String comparisons.** `deploy.yml`'s concurrency group is `deploy-${{ github.repository }}`, so a deploy started before U11 and one started after it do not wait for each other. U11 runs with no `deploy.yml` run in progress. Tests and fixtures that assert the slug as text fail until the sweep updates them.
  - **Alias-shadow** (KTD7).
  - **Directory listings keyed on the repository URL** (L1 in Coordination).
  - **Not affected:** GitHub App installations, Actions secrets and environments (`production`, `staging`), rulesets (`Protect dev`, `Protect main`), deploy keys (none) and webhooks (none) are keyed on the repository ID. Cloudflare deploys run through `cloudflare/wrangler-action` with the `CF_API_TOKEN` and `CF_ACCOUNT_ID` secrets, so Cloudflare keys nothing on the repo name. U11 confirms that no Worker has a connected repository under Settings → Builds.
  - User-Agent strings that carry the repo URL (`anc-search-presence-monitor`, `anc-sitemap-walk`) change with the sweep. `src/worker/telemetry/client-class.ts` classifies them by product token, so their classes stay.
- KTD10. **Bundle bumps.** PR1 changes bundle bytes once (U2's reading-guide links and `spec/README.md`, U3's links) with one skill bump in U3. U9 changes the bundle's changelog copy with one more, and U10 its links with another.

### High-Level Technical Design

The order of work and its gates:

```mermaid
flowchart TB
  U1[U1 freeze spec repo, dispositions, publish.yml disabled] --> G{freeze report clean}
  G -->|no| W[stop and report]
  G -->|yes| P1[PR1 on site dev: U2 spec home, U3 links and routing]
  G -->|yes| U5[U5 CLI vendors from src/data/spec, CLI release]
  P1 --> U4[U4 site release]
  U4 --> U6{U6 precondition sweep}
  U5 --> U6
  U6 -->|clean| U7[U7 Brett: profile link, rename to agentnative-spec-archive, private, archive]
  U7 --> U8[U8 spec clones repointed, spec prime retired]
  U8 --> D1[U14 dotfiles: spec retirement]
  U8 --> U9[U9 spec changelog and solutions docs name the archive: site release, CLI copy]
  U9 --> U10[U10 rename sweep branch prepared]
  U10 --> U11[U11 Brett renames this repo to agentnative]
  U11 --> U12[U12 origins repointed, U10 merged and released]
  U11 --> U13[U13 CLI sweep]
  U11 --> D2[U14 dotfiles: rename]
  U12 --> U15[U15 solutions refresh]
```

Who reads the spec, before and after:

| Consumer | Reads today | Reads after |
| --- | --- | --- |
| `SPEC_VERSION` (cache keys, stored scorecards, boards, preflight) | `src/data/spec/VERSION` (vendored) | `src/data/spec/VERSION` (frozen at 0.8.0, KTD2) |
| MCP spec tools | every root `.md` and `principles/*.md` in `src/data/spec/` | the same files; the `readme` section serves the rewritten note (U2) |
| Skill bundle `skill/agent-native-cli/spec/` | written by `scripts/sync-spec.sh` from the spec repo | a committed copy of `src/data/spec/`, held byte-equal by `tests/skill-spec-copy.test.ts` (KTD4) |
| CLI `src/principles/spec/` | spec repo at its latest `v*` tag | this repo's `src/data/spec/` at its latest release tag (KTD3) |
| Root `BRAND.md`, `styles/brand/` | `scripts/sync-prose-tooling.sh` from spec `main` | site-owned (KTD5) |
| anc.dev footer, `sameAs`, `/coverage`, `/contribute`, `/changelog` | spec repo URLs | this repo's `src/data/spec/` URLs |
| Spec issues | spec repo templates | none; the templates stay in the archive (Key Decisions), and grading findings go to the CLI's `scoring-bug` template |

### Assumptions

- A1. No anc.dev route is added for `src/data/spec/` files; the repository and the MCP tools are enough.
- A2. PR1 starts when agentnative-site-prime clears site `dev` for it. #503 and #504 are open; agentnative-site-prime checks both with `gh pr view 503` and `gh pr view 504` before it dispatches U2, and records their state in PR1's body.
- A3. The CLI ships a release that carries U5 within the window Brett is willing to keep the spec repo public; U7 waits for it.
- A4. The spec checkout stays on the operator's machine after U7, repointed to the archive (U8), until the Vale configs in Deferred to Follow-Up Work move.
- A5. GitHub lets this repo take the name `brettdavies/agentnative` once the spec repo has moved off it, because the name is then only a redirect. If GitHub refuses, U11 stops and reports.

### Risks & Dependencies

- **The owner's `gh` follows renames.** Between U7 and U11, `gh` with Brett's auth resolves `brettdavies/agentnative` to the private archive. U5 moves the CLI off that name before U7.
- **Dependency: the sibling skill plan** serves the skill from anc.dev and deletes `brettdavies/agentnative-skill`. Both plans touch `skill/agent-native-cli/` and `src/build/shell.mjs` (Coordination).

### System-Wide Impact

- **Agents through MCP:** `get_spec_section('readme')` returns the rewritten note (U2). Slugs and other sections are unchanged, and `spec_version` stays `0.8.0` (KTD2).
- **Stored data:** nothing moves (R3). The spec is frozen, so no key rotates and no board rescore starts from it (KTD2).
- **Contributors:** the spec takes no changes (KTD2), and its issue templates stay in the archive; grading findings go to the CLI's `scoring-bug` template. Edits to the folder's README note follow the site's branch, review and release flow.
- **Other primes:** agentnative-spec-prime retires (U8).

---

## Implementation Units

### U1. Freeze the spec repo and settle its branches (agentnative-spec-prime)

- **Goal:** the spec repo takes no new work, and every branch, worktree and open item has a disposition.
- **Requirements:** R8; KTD6.
- **Dependencies:** none. agentnative-site-prime sends the freeze brief.
- **Files:** none in these repos.
- **Approach:**
  1. Report open PRs and issues (`gh pr list -R brettdavies/agentnative`, `gh issue list -R brettdavies/agentnative`), and `git diff --stat v0.8.0 origin/main` and `git diff --stat v0.8.0 origin/dev`, both limited to `principles/ VERSION CHANGELOG.md`, and `git -C ~/dev/agentnative-spec status --porcelain`. At planning time the first four are empty, and the checkout holds an uncommitted two-line `.gitignore` edit and an untracked `docs/research/` file.
  2. Apply these dispositions and report each:

     | Item | State at planning time | Disposition | Reason |
     | --- | --- | --- | --- |
     | `feat/p3-should-unprefixed-command-list` | merged into spec `dev` as #53 (8b84077); `p3-should-unprefixed-command-list` is in `v0.8.0` | none: merged | `v0.8.0` and `src/data/spec/principles/p3-progressive-help-discovery.md` carry the rule |
     | `docs/dash-forms-reading-rule` | merged into spec `dev` as #59 (359c2e1); no worktree remains | none: merged | `principles/flag-names.md` at `v0.8.0` states the single-dash rule that the README change restates |
     | `chore/exclude-solutions-symlink-from-markdownlint` | `089c177`, local only, its remote branch deleted | local branch deleted | its one change, the `docs/solutions/**` ignore, is on spec `dev` |
     | local `dev` | one docs commit behind `origin/dev` | fast-forwarded | nothing local to keep |
     | `docs/plans/2026-10-29-2259-fix-anc-v0.7.0-spec-alignment-plan.md` | `status: blocked` on spec `dev` | stays in the archive | its open unit, U20, is anc work that the CLI's flag-capability plan decides |
     | other remote branches | merged or stale feature branches | stay in the archive | history |
     | uncommitted `.gitignore` edit | two added lines, not committed | reported with its diff, then discarded unless agentnative-spec-prime names a use for it | the archive takes no new commits |
     | untracked `docs/research/2026-09-10-platform-pm-agentic-commerce-market-signal.md` | never committed | moved to the agentnative research folder in the Obsidian vault, beside the shared research index | market research, not spec text, and an untracked file is lost with the checkout |

  3. On Brett's go, run `gh workflow disable publish.yml -R brettdavies/agentnative`, so a stray push cannot tag a release or dispatch.
  4. Take no new spec work: the spec is frozen at 0.8.0 (KTD2), and any request goes to agentnative-site-prime.
- **Test expectation:** none, because this unit changes no repository content.
- **Verification:**
  - The report lists every item above with its disposition, and `git -C ~/dev/agentnative-spec branch` and `git -C ~/dev/agentnative-spec worktree list` show nothing without one, and `git -C ~/dev/agentnative-spec status --porcelain` prints nothing.
  - `gh workflow view publish.yml -R brettdavies/agentnative` reads disabled.

### U2. Make `src/data/spec/` the frozen spec's home (site slot, PR1)

- **Goal:** `src/data/spec/` describes itself as the frozen spec's home, nothing in this repo reads the spec repo, and the bundle's spec copy names no spec-repo URL.
- **Requirements:** R1, R2, R3, R7; KTD1, KTD4.
- **Dependencies:** U1's report is clean, and A2.
- **Files:**
  - Modify: `src/data/spec/README.md` (rewritten, KTD1), `src/build/util.mjs` (its fail-fast message for a missing `VERSION` names `src/data/spec/VERSION` instead of `scripts/sync-spec.sh`, and its comment describes the folder as the spec's frozen home), `skill/agent-native-cli/spec/README.md`, `skill/agent-native-cli/spec/reading-the-spec.md` (two links)
  - Delete: `scripts/sync-spec.sh`
  - Test: `tests/build-mcp-catalog.test.ts`, `tests/skill-spec-copy.test.ts` (its header comment, and the new link case)
- **Approach:**
  1. Record in the PR body the spec tag (`v0.8.0`) and its SHA.
  2. Rewrite `src/data/spec/README.md` per KTD1. The MCP `readme` section serves it, so PR1's `## Changelog` names the change under `fix(mcp)`.
  3. Update `src/build/util.mjs`'s message and comment.
  4. Delete `scripts/sync-spec.sh` (KTD4). Rewrite the bundle's `spec/README.md` to describe a committed copy of this repo's `src/data/spec/`, and change the two links in `reading-the-spec.md` (KTD4).
  5. Confirm that the AE1 diff prints nothing and that `git ls-files src/data/spec/` lists the same files as on `origin/main`.
- **Patterns to follow:** `tests/skill-spec-copy.test.ts` as it stands.
- **Test scenarios:**
  - The catalog lists the same spec sections as before PR1, its `readme` body equals the rewritten `src/data/spec/README.md`, and its `spec_version` is `0.8.0`.
  - The bundle copy stays byte-equal to `src/data/spec/`, every link in `reading-the-spec.md` is absolute, and none names `github.com/brettdavies/agentnative/`.
- **Verification:**
  - `bun run build`, then `bun test`, pass.
  - `git grep -n 'sync-spec\.sh' -- ':!docs/' ':!*CHANGELOG.md'` finds only intended mentions.
  - The PR body records the tag, the SHA and the empty AE1 diff.

### U3. Point every link and route at this repo (site slot, PR1)

- **Goal:** nothing in this repo or on anc.dev sends a reader to the spec repo, and no prose tooling syncs from the spec repo.
- **Requirements:** R6, R7; KTD5, KTD10.
- **Dependencies:** U2, on the same branch.
- **Files:**
  - Modify:
    - Built pages: `src/build/shell.mjs` (`SOURCE_REPOS`, which feeds the footer and the JSON-LD `sameAs`), `src/build/coverage.mjs` (its links and header comment).
    - Content: `content/contribute.md`, `content/principles/README.md`. `content/changelog.md` changes on U4's release branch, because `RELEASES.md` edits it only on release branches.
    - Issue routing: `.github/ISSUE_TEMPLATE/{config.yml,00-blank.yml,site-bug.yml,web-audit-bug.yml}`.
    - Repo docs: `README.md` (links, licence carve-out), `CONTRIBUTING.md` (links, and a line near the top that states the spec is frozen), `PRODUCT.md`, `AGENTS.md` (§ Authoritative scope and the cross-repo table), `CONCEPTS.md`, `RELEASES.md` (§ Prose scrubbing pointer), `RELEASES-PREFLIGHT.md`, `scripts/SYNCS.md`, `BRAND.md` (its header and the Spec channel rows that name `agentnative-spec/PRODUCT.md`).
    - Vale rules: `styles/brand/*.yml` and `styles/brand/README.md` (`link:` fields).
    - Skill: `skill/agent-native-cli/SKILL.md`, `skill/agent-native-cli/getting-started.md`, `skill/PRODUCT.md`, `skill/agent-native-cli/VERSION`.
  - Delete: `scripts/sync-prose-tooling.sh`
  - Test: the footer test in `tests/build.test.ts`, and `tests/skill-dist.test.ts`, which checks the record's version and digest against the emitted archive
- **Approach:**
  1. The footer `spec` link and the `sameAs` entry become `https://github.com/brettdavies/agentnative-site/tree/main/src/data/spec`, the tree-URL form the `skill` entry (`SKILL_SOURCE_URL`) uses.
  2. `/contribute`'s Spec section states that the spec is frozen at 0.8.0 and links the root `BRAND.md` and `src/data/spec/CHANGELOG.md` in place of its three spec-repo template links. `/coverage` names `src/data/spec/`.
  3. Rewrite every routing line that names the spec repo: it drops the spec route, since the spec takes no changes, and a grading finding goes to the CLI's `scoring-bug` template. A link to a spec-repo file that `src/data/spec/` does not hold (Appendix) becomes plain text naming the file in `brettdavies/agentnative-spec-archive`, with no URL, because the archive is private: the `BRAND.md` Spec channel rows and `skill/PRODUCT.md`'s link to the spec's `PRODUCT.md`.
  4. Rewrite `AGENTS.md` § Authoritative scope: `src/data/spec/` is the spec's home, frozen at 0.8.0 (KTD2), `content/principles/` is written from it, and `scripts/SYNCS.md` holds the version table that `src/data/spec/README.md` held. Drop the vault principles path and the spec repo's row in the cross-repo table. Update `CONCEPTS.md`, `RELEASES-PREFLIGHT.md` § Vendored spec VERSION coherence and `scripts/SYNCS.md` (its diagram and tables) to KTD2 and KTD3.
  5. Retire `scripts/sync-prose-tooling.sh`, and repoint `BRAND.md`'s header and the Vale `link:` fields (KTD5).
  6. Bump `skill/agent-native-cli/VERSION` once (patch) for U2's and U3's bundle changes, per `RELEASES.md` § Skill releases (O4, O5).
  7. Run `bun run head-dates` if a page title or description changed.
- **Patterns to follow:** `SKILL_SOURCE_URL` in `src/build/shell.mjs`; the routing footer of `.github/ISSUE_TEMPLATE/site-bug.yml`; `RELEASES.md` § Skill releases.
- **Test scenarios:**
  - The built homepage carries the footer `spec` link to `agentnative-site/tree/main/src/data/spec`, and its JSON-LD `sameAs` carries no spec-repo URL.
  - `git grep -nE 'brettdavies/agentnative([^-a-zA-Z]|$)' -- ':!docs/' ':!*CHANGELOG.md' ':!content/changelog.md'` and `git grep -nE 'agentnative-spec([^-a-zA-Z]|$)' -- ':!docs/' ':!*CHANGELOG.md' ':!content/changelog.md'` find nothing, `.github/` included, except, for the second, the provenance comments in `scripts/prose-check.sh`, `scripts/test-prose-check.mjs`, `src/worker/audit-web/scorecard.ts` and `tests/regression.test.ts`, which send no reader anywhere. The bare-slug pattern also catches `gh search issues --repo` lines and plain slugs that a URL pattern misses. `rg --hidden` with the same patterns over `dist/`, which `git grep` does not see, finds nothing outside the served copies of the R6 changelogs and `/changelog`.
  - `skill.json`'s `version` equals the bumped `skill/agent-native-cli/VERSION`, and the archive digest test passes for the new bytes.
- **Verification:**
  - The built `dist/` and the skill archive carry no spec-repo link outside R6's exceptions.
  - The footer and `/contribute` read correctly in light and dark themes on `bun run dev`.

### U4. Release PR1 to production (agentnative-site-prime)

- **Goal:** anc.dev and this repo's `main` carry the rewritten spec note and the repointed links.
- **Requirements:** R2, R3, R6 (served surfaces).
- **Dependencies:** PR1 (U2, U3) merged to `dev`. A separate PR, because `main` takes only `release/*` PRs (`RELEASES.md`).
- **Files:** none beyond the release PR that `RELEASES.md` defines.
- **Approach:** cut the site release per `RELEASES.md` with Brett's merge approval, editing `content/changelog.md`'s introduction on the release branch so it links `src/data/spec/CHANGELOG.md` rather than the spec repo's changelog; watch the deploy to green, and tag the stamp and back-port as usual.
- **Test expectation:** none, because this unit runs a release; its checks are the verification below.
- **Verification:**
  - The served-link sweep prints nothing for the pattern `github\.com/brettdavies/agentnative([^-a-zA-Z]|$)`. It GETs every page in `https://anc.dev/sitemap.xml` that is not a `/score/`, `/web/` or `/fix/` page, the first `/score/` and `/fix/` pages, `/llms.txt`, `/llms-full.txt` and `/skill.json`:

    ```bash
    s=$(curl -s https://anc.dev/sitemap.xml | rg -o '<loc>([^<]+)</loc>' -r '$1')
    { rg -v '/(score|web|fix)/' <<<"$s"; rg -m 1 '/score/' <<<"$s"; rg -m 1 '/fix/' <<<"$s"; printf 'https://anc.dev/%s\n' llms.txt llms-full.txt skill.json; } \
      | xargs -n 1 curl -s -H 'Accept: text/html' | rg -o '<pattern>' | sort | uniq -c
    ```

  - `https://anc.dev/skill.json` names the bumped skill version, and its archive downloads with the recorded digest.
  - `/api/score` answers carry `spec_version` `0.8.0`.

### U5. The CLI vendors from `src/data/spec/` (agentnative-cli-prime)

- **Goal:** the CLI vendors the spec from this repo, and nothing in it sends a reader to the spec repo.
- **Requirements:** R5, R6; KTD3.
- **Dependencies:** U1's report is clean. Ships in the CLI's next release, which U6 checks.
- **Files:**
  - Modify:
    - The vendor and its docs: `cli:scripts/sync-spec.sh`, `cli:src/principles/spec/README.md`, `cli:scripts/SYNCS.md`.
    - Release docs: `cli:RELEASES-PREFLIGHT.md`, `cli:RELEASES-RATIONALE.md` (§ Spec-vendor pipeline).
    - Repo docs and brand files: `cli:AGENTS.md`, `cli:CLAUDE.md`, `cli:CONTRIBUTING.md`, `cli:README.md`, `cli:PRODUCT.md`, `cli:BRAND.md`, `cli:styles/brand/*.yml`, `cli:styles/brand/README.md`.
    - Issue routing: `cli:.github/ISSUE_TEMPLATE/{config.yml,00-blank.yml,false-positive.yml,feature-request.yml,scoring-bug.yml,add-tool-to-registry.yml}`.
    - `cli:src/scorecard/mod.rs` (doc comments that name a spec-repo path), `cli:schema/scorecard.schema.json`, `cli:src/principles/spec/.markdownlint-cli2.yaml` and `cli:scripts/prose-check.sh` (plain mentions of `agentnative-spec`).
  - Test: the CLI's `build.rs` and parser tests (`cli:tests/build_parser.rs`)
- **Approach:**
  1. Change the script per KTD3: source repo, path prefix, default ref, the missing-`VERSION` refusal, the local fallback and the `--help` printer.
  2. Run it with no arguments and record the resolved tag and SHA in the PR body. `git status src/principles/spec/` is clean apart from the CLI-authored `README.md`, so `build.rs`'s outputs cannot change.
  3. Repoint every link, and drop the spec route from every routing line, since the spec takes no changes; a pointer to the spec's `grading-finding` template points at the CLI's `scoring-bug` template. Reword the release checklist item (KTD3). `RELEASES-RATIONALE.md` claims a spec-fixture-drift workflow that does not exist; replace the claim with the checklist gate.
- **Test scenarios:**
  - The sync with no arguments resolves the latest `v0.0.*` tag of `brettdavies/agentnative-site` and leaves `src/principles/spec/` unchanged (AE2).
  - `--ref dev` reads this repo's `dev` and prints its short SHA.
  - With `gh` failing, the sync falls back to the local site checkout and reads `src/data/spec/` through `git show`.
  - `--ref v0.8.0`, a tag this repo does not have, exits 1 with `error: ref v0.8.0 not found on brettdavies/agentnative-site (latest release tag <tag>)` and does not fall back to `SPEC_ROOT`. A `SPEC_REMOTE_URL` naming the spec repo exits 1 before writing any file, naming the repo, the ref and the latest release tag.
  - With `gh` failing after the first file, the sync exits 1 and the vendored tree is unchanged.
  - `scripts/sync-spec.sh --help` prints the whole header and no code line.
- **Verification:**
  - `git grep -nE 'brettdavies/agentnative([^-a-zA-Z]|$)' -- ':!docs/' ':!*CHANGELOG.md'` and `git grep -nE 'agentnative-spec([^-a-zA-Z]|$)' -- ':!docs/' ':!*CHANGELOG.md'` find nothing in the CLI repo, `.github/` included, and the same holds on the CLI's `main` after its release.
  - `cargo build` and the CLI's test suite pass.

### U6. Check the spec repo's retirement preconditions (site slot)

- **Goal:** agentnative-site-prime holds the evidence Brett's go for U7 needs.
- **Requirements:** R6, R8; KTD6.
- **Dependencies:** U4, and the CLI release that carries U5.
- **Files:** none; read-only checks.
- **Approach:** run each check and send the results to agentnative-site-prime:
  1. In this repo and in the CLI repo, after `git fetch origin main`: `git grep -E 'brettdavies/agentnative([^-a-zA-Z]|$)' origin/main -- ':!docs/' ':!*CHANGELOG.md'` prints nothing.
  2. U4's anc.dev GET sweep.
  3. The CLI's `main` `scripts/sync-spec.sh` names `brettdavies/agentnative-site`, and the CLI's latest release carries it.
  4. Zero open spec issues and PRs, and `publish.yml` disabled (U1).
  5. The list of what answers 404 after U7 and cannot be edited: published crate READMEs, installed skill bundles up to the current version, the spec repo's GitHub Releases and changelog links, search caches, and the 3 stars, which going private removes. With it, the list of what points at the wrong target after U11 and cannot be edited: the spec changelog copies in published CLI crates (`Cargo.toml`'s exclude list keeps `src/principles/spec/CHANGELOG.md`), in installed skill bundles below U9's bump, and on the CLI's `main` until its next release after U9. Their 56 links then open this repo's PR or issue of the same number. Brett accepts the first list at U7's go and the second at U11's.
- **Test expectation:** none, because this unit only reads.
- **Verification:** agentnative-site-prime receives each check's command and result, and forwards the go request with the 404 list to Brett.

### U7. Retire the spec repo (Brett)

- **Goal:** the spec repo is `brettdavies/agentnative-spec-archive`, private and archived, and Brett's profile README links this repo's spec.
- **Requirements:** R8; KTD6.
- **Dependencies:** U6's results and Brett's go. Brett carries this unit because the profile README's single-commit policy (amend and force-push) and a repo's name, visibility and archive state are his account's actions.
- **Files:** `brettdavies/brettdavies` `README.md` (the `spec` link on line 15).
- **Approach:**
  1. Point the profile README's `spec` link at `https://github.com/brettdavies/agentnative-site/tree/main/src/data/spec`.
  2. Rename `brettdavies/agentnative` to `agentnative-spec-archive` (Settings → General, or `gh repo rename agentnative-spec-archive -R brettdavies/agentnative`).
  3. Make it private: `gh repo edit brettdavies/agentnative-spec-archive --visibility private --accept-visibility-change-consequences`.
  4. Archive it: `gh repo archive brettdavies/agentnative-spec-archive --yes`.
  5. Tell agentnative-site-prime, which starts U8.
- **Test expectation:** none, because these are account actions.
- **Verification:**
  - With Brett's auth, `gh repo view brettdavies/agentnative-spec-archive --json visibility,isArchived` reads `PRIVATE` and `true`.
  - An anonymous `curl -sI https://github.com/brettdavies/agentnative` answers 404.

### U8. Repoint the spec checkout and retire agentnative-spec-prime (agentnative-spec-prime)

- **Goal:** no local clone that means the spec names `brettdavies/agentnative`, and no session treats the spec repo as live.
- **Requirements:** R10; KTD7.
- **Dependencies:** U7.
- **Files:** none in these repos.
- **Approach:**
  1. Run `git -C ~/dev/agentnative-spec remote set-url origin git@github.com:brettdavies/agentnative-spec-archive.git`, and confirm `git fetch` reads the archive.
  2. Confirm that U1 removed the worktree `~/dev/agentnative-spec-dashforms`, and that `agent-slot list --output json` shows no live `agentnative-spec` slot.
  3. Report to agentnative-site-prime, which asks Brett to stop agentnative-spec-prime. The checkout stays on disk (A4).
  4. Before Brett revokes the fine-grained token behind the archive's `CI_RELEASE_TOKEN` secret, agentnative-site-prime checks whether anything else uses it.
- **Test expectation:** none, because this is operator housekeeping.
- **Verification:** `git -C ~/dev/agentnative-spec remote get-url origin` names `agentnative-spec-archive`, and agentnative-spec-prime is stopped.

### U9. Point the spec changelog's and the solutions docs' links at the archive (site slot, then agentnative-cli-prime)

- **Goal:** before this repo takes the name, the spec changelog this repo serves, the copy the CLI vendors, and the solutions docs that mean the spec name `brettdavies/agentnative-spec-archive`, not `brettdavies/agentnative`.
- **Requirements:** R10; KTD2, KTD4, KTD7, KTD10.
- **Dependencies:** U7, so the archive name exists. U11 waits for this unit.
- **Files:** `src/data/spec/CHANGELOG.md`, `skill/agent-native-cli/spec/CHANGELOG.md` (a copy, KTD4), `skill/agent-native-cli/VERSION`; then `cli:src/principles/spec/CHANGELOG.md`; and the solutions docs that use `brettdavies/agentnative` to mean the spec (13 at planning time).
- **Approach:**
  1. A site slot rewrites the 56 `github.com/brettdavies/agentnative/` links in `src/data/spec/CHANGELOG.md` to `github.com/brettdavies/agentnative-spec-archive/`, copies the file to `skill/agent-native-cli/spec/CHANGELOG.md`, and bumps `skill/agent-native-cli/VERSION` (patch). The rewrite changes link targets only and no spec text: `VERSION` stays `0.8.0`, and the principle files stay as they are (KTD8). Between U7 and U11 both link forms answer 404 to an anonymous reader, so the rewrite makes nothing worse.
  2. agentnative-site-prime merges it with Brett's approval and cuts the site release that carries it.
  3. agentnative-cli-prime runs `scripts/sync-spec.sh` with no arguments and merges the result to the CLI's `dev`. The sync writes what the tag holds and checks no version, and the CLI's `build.rs` reads no `CHANGELOG.md`, so `src/principles/spec/CHANGELOG.md` is the only change. The CLI's `main` carries it from its next release; until then its copy is on U6's wrong-target list.
  4. A site slot repoints the solutions docs that use `brettdavies/agentnative` to mean the spec to `brettdavies/agentnative-spec-archive`, and publishes them with `sd-commit-doc`. Among them, `docs/solutions/workflow-issues/ruleset-deploy-cwd-and-branch-trap.md` gives a `gh api -X PUT repos/brettdavies/agentnative/rulesets/…` command that would write to this repo after U11.
- **Test scenarios:** `rg -l 'brettdavies/agentnative([^-a-zA-Z]|$)' docs/solutions/` lists no doc that means the spec; `git grep -n 'github\.com/brettdavies/agentnative/' -- src/data/spec/CHANGELOG.md skill/agent-native-cli/spec/CHANGELOG.md` prints nothing; `tests/skill-spec-copy.test.ts` passes.
- **Verification:** the release's deploy is green; the CLI's sync prints the new release tag and changes only `src/principles/spec/CHANGELOG.md`.

### U10. Prepare the rename sweep for this repo (site slot)

- **Goal:** one PR that moves every reference to this repo's old slug to the new one, ready to merge once U11 is done.
- **Requirements:** R9; KTD8, KTD9, KTD10.
- **Dependencies:** U9. The PR merges only after U11, because before it the new slug names the spec archive.
- **Files:**
  - Modify:
    - Workflows and scripts: `.github/workflows/search-presence-monitor.yml`, `scripts/search-presence/contract.ts`, `scripts/og/contract.sh`, `scripts/release/postflight.sh` (the sitemap walk's User-Agent), `cliff.toml` (`[remote.github] repo`).
    - Issue templates: `.github/ISSUE_TEMPLATE/{config.yml,00-blank.yml,site-bug.yml,web-audit-bug.yml}`, including the `gh search issues --repo` lines.
    - Built pages and content: `src/build/shell.mjs` (`SOURCE_REPOS`, `SKILL_SOURCE_URL`), `src/shared/scorecard-format.mjs`, `content/{about,badge,contribute,methodology,privacy,scorecard-schema}.md`.
    - Repo docs: `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `RELEASES.md`, `RELEASES-RATIONALE.md`, `RELEASES-PREFLIGHT.md`, `RELEASES-POSTFLIGHT.md`, `scripts/SYNCS.md`, `DESIGN.md`, `PRODUCT.md`, `BRAND.md`, `styles/site/*.yml`, `styles/site/README.md`, `docs/runbooks/*.md`, `docs/designs/webmcp-page-collaboration.md`.
    - The spec folder's README note: `src/data/spec/README.md`.
    - Skill: `skill/agent-native-cli/SKILL.md`, `getting-started.md`, `references/testing.md`, `templates/tests/README.md`, `spec/README.md`, `spec/reading-the-spec.md` (its `flag-names.md` link), and `skill/agent-native-cli/VERSION`.
    - Tests and fixtures that assert the slug: `tests/search-presence-*.test.ts`, `tests/fixtures/search-presence/*`, `tests/telemetry-*.test.ts`, `tests/postflight-*.test.ts`, `tests/structured-data.test.ts` and the others the search finds.
- **Approach:**
  1. Replace `github.com/brettdavies/agentnative-site` and `brettdavies/agentnative-site` with `github.com/brettdavies/agentnative` and `brettdavies/agentnative` across the sweep set, by search and review, not a blind substitution: Worker names, the `workers.dev` hostname, Cloudflare resource names, `package.json`, local paths and change records stay (KTD8).
  2. Bump `skill/agent-native-cli/VERSION` once (patch).
  3. Run `bun run head-dates` if a page title or description changed.
  4. Push the branch and open the PR as a draft; agentnative-site-prime merges it in U12.
- **Test scenarios:**
  - `git grep -n 'brettdavies/agentnative-site' -- ':!docs/plans/' ':!docs/brainstorms/' ':!docs/research/' ':!docs/TODOS.md' ':!*CHANGELOG.md' ':!content/changelog.md'` finds only `src/data/spec/principles/scoring.md` and its bundle copy, `.github/` included. `content/changelog.md` changes on U12's release branch, because only release branches edit it.
  - `rg 'agentnative-site-staging|"name": "agentnative-site"' wrangler.jsonc` still finds the Worker names.
  - The footer `spec` and `site` links and the `sameAs` entries name `github.com/brettdavies/agentnative`.
- **Verification:** `bun run build`, then `bun test`, pass on the branch.

### U11. Rename this repo to `brettdavies/agentnative` (Brett)

- **Goal:** this repo carries the name `brettdavies/agentnative`.
- **Requirements:** R9; KTD7, KTD9.
- **Dependencies:** U8, U9 (its site release, the CLI's re-vendor merged, and the solutions docs published) and U10's branch; the sibling plan's deletion of `brettdavies/agentnative-skill`, whose files name `brettdavies/agentnative` for the spec and would resolve to this repo afterwards (if the sibling keeps the repo, U11 proceeds and accepts those links); Brett's go.
- **Files:** `brettdavies/brettdavies` `README.md` (the profile's `spec` link, its prose mention of `agentnative-site`, and the `repo:brettdavies/agentnative-site` search queries).
- **Approach:**
  1. Confirm no `deploy.yml` run is in progress or queued: `gh run list -R brettdavies/agentnative-site --workflow deploy.yml --status in_progress` and the same with `--status queued` both print nothing.
  2. Rename the repo to `agentnative` (Settings → General, or `gh repo rename agentnative -R brettdavies/agentnative-site`). If GitHub refuses the name, stop and report (A5).
  3. Under Settings → GitHub Apps, confirm each installation still lists the repo, and in the Cloudflare dashboard confirm that neither Worker has a connected repository under Settings → Builds.
  4. Update the profile README per its single-commit policy: links name `brettdavies/agentnative`, and the search queries use `repo:brettdavies/agentnative`.
  5. Tell agentnative-site-prime, which starts U12, U13 and U14.

  The rename changes only the GitHub slug. The prime keeps its name `agentnative-site-prime`, its checkout `~/dev/agentnative-site` and its `primes.tsv` line `agentnative-site`, and slots keep their directories `~/slots/agentnative-site/<n>` (KTD8).
- **Test expectation:** none, because these are account actions.
- **Verification:** `gh repo view brettdavies/agentnative --json name,visibility` reads `agentnative` and `PUBLIC`, and an anonymous `curl -sI https://github.com/brettdavies/agentnative-site` answers 301 to `https://github.com/brettdavies/agentnative`.

### U12. Land the rename in this repo (agentnative-site-prime)

- **Goal:** clones use the new URL, U10 is on `dev` and in production, and the repo's settings survived the rename.
- **Requirements:** R9; KTD8, KTD9.
- **Dependencies:** U11.
- **Files:** none beyond U10's PR and the release PR.
- **Approach:**
  1. Run `git -C ~/dev/agentnative-site remote set-url origin git@github.com:brettdavies/agentnative.git`, so new slots clone the new URL. Each live slot does the same in its clone or is torn down.
  2. Confirm with read-only `gh api` that the environments (`production`, `staging`), the rulesets (`Protect dev`, `Protect main`) and `gh secret list` are unchanged.
  3. Rebase U10's PR on `dev`, mark it ready once CI is green, and merge it with Brett's approval. Cut the site release that carries it, and on its release branch point `content/changelog.md`'s introduction link at `https://github.com/brettdavies/agentnative/blob/main/src/data/spec/CHANGELOG.md`, as U4 does.
  4. Update the prime's memory notes that name the repo slug.
- **Test expectation:** none, because this unit merges and releases; its checks are the verification below.
- **Verification:**
  - `agent-slot repos --output json` lists `agentnative-site` with origin `git@github.com:brettdavies/agentnative.git`.
  - The served footer and `sameAs` on anc.dev name `github.com/brettdavies/agentnative`, and `/contribute` links `brettdavies/agentnative/issues/new?template=`.
  - The served-link sweep (U4) prints nothing for the pattern `github\.com/brettdavies/agentnative-(site|spec-archive)`. After U11 every `github.com/brettdavies/agentnative/` link means this repo, so U4's pattern no longer applies.
  - The release's deploy and post-deploy checks are green.

### U13. Land the rename in the CLI (agentnative-cli-prime)

- **Goal:** the CLI names this repo by its new slug.
- **Requirements:** R9.
- **Dependencies:** U11.
- **Files:** `cli:scripts/sync-spec.sh`, `cli:scripts/sync-web-audit.sh`, `cli:scripts/sync-skill-fixture.sh` (their `*_REMOTE_URL` defaults and messages), `cli:src/json_error.rs` (`SKILL_ISSUES_DOCS`), `cli:README.md`, `cli:CONTRIBUTING.md`, `cli:.github/ISSUE_TEMPLATE/*`, `cli:scripts/SYNCS.md`, `cli:src/principles/spec/README.md`.
- **Approach:** replace the slug in the files above; local-path defaults (`$HOME/dev/agentnative-site`) stay (KTD8). Then run the spec sync with no arguments, which changes nothing after U9.
- **Test scenarios:** the sync prints `from github.com:brettdavies/agentnative via gh api`; `scripts/sync-web-audit.sh` and `scripts/sync-skill-fixture.sh` resolve their pinned refs under the new slug.
- **Verification:** `git grep -n 'brettdavies/agentnative-site' -- ':!docs/' ':!*CHANGELOG.md'` finds nothing in the CLI repo, `.github/` included; `cargo build` and the test suite pass.

### U14. Land the rename and the spec retirement in dotfiles (dotfiles)

- **Goal:** the operator's machine config names the new slug and no spec prime.
- **Requirements:** R8, R9; KTD8.
- **Dependencies:** two PRs. The spec retirement (`primes.tsv`, `settings.json`, the guide) lands after U8; the rename (the search-presence unit, its test and runbook) lands after U11.
- **Files:** `dotfiles:stow/local/dot-config/systemd/user/search-presence-release.service`, `dotfiles:tests/host-scheduled-jobs.bats`, `dotfiles:docs/runbooks/search-presence-monitor.md`, `dotfiles:stow/agent-slot-config/dot-config/agent-slot/primes.tsv`, `dotfiles:stow/claude/dot-claude/settings.json`, `dotfiles:stow/claude/dot-claude/guides/git-and-github.md`
- **Approach:**
  1. The search-presence unit's `--repo brettdavies/agentnative-site` becomes `--repo brettdavies/agentnative`, with its test and runbook; `--site-repo %h/dev/agentnative-site` stays.
  2. In `primes.tsv`, the `agentnative-spec` line is removed, and the `agentnative-site` line stays (KTD8). The deployed copy, `~/.config/agent-slot/primes.tsv`, is a stow link to this file, so it changes when the dotfiles checkout carries the merge.
  3. Remove the `settings.json` allow rules for `check-last-revised.mjs` (one names the spec checkout's copy; no active repo carries the script after U7), and drop `agentnative-spec` from the git-and-github guide's list of repos with a "Prose scrubbing" section.
- **Test scenarios:** `bats tests/host-scheduled-jobs.bats` passes with the new `--repo`.
- **Verification:** after the merge, `readlink -f ~/.config/agent-slot/primes.tsv` resolves into the dotfiles checkout and the file holds no `agentnative-spec` line; `systemctl --user cat search-presence-release.service` shows `--repo brettdavies/agentnative`.

### U15. Refresh the solutions docs (site slot)

- **Goal:** the shared learnings describe the frozen spec in `src/data/spec/`, the archive and this repo's new slug.
- **Requirements:** O6.
- **Dependencies:** U12, and the sibling plan's final unit when that plan lands first. When the sibling lands last, its refresh runs this one and U15 is skipped.
- **Files:** the solutions docs that describe the spec repo as live or name the old slug, starting with `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`, `.../cross-repo-artifact-consumption-static-sites-2026-04-21.md`, `.../sot-contract-for-spec-repos-with-downstream-consumers-2026-04-22.md`, `.../test-fixture-repos-2026-05-19.md`, `docs/solutions/documentation-gaps/skill-prose-scorecard-schema-version-drifts-across-anc-releases.md`, and `docs/solutions/workflow-issues/verify-sync-script-scope-before-revendoring.md`. At planning time 59 docs name the slug.
- **Approach:**
  1. Run `/compound-engineering:ce-compound mode:refresh mode:non-interactive` over the agentnative cross-repo docs. The main changes are KTD2's freeze, KTD3's pin and the slug; U9 has already moved the docs that mean the spec to the archive name. Local paths under `~/dev/agentnative-site` stay (KTD8).
  2. Publish through `sd-commit-doc`.
- **Test expectation:** none, because this is documentation.
- **Verification:** no listed doc describes the spec repo as live or names `src/data/spec/` as a vendored snapshot, and `rg -l 'brettdavies/agentnative-site'` over the solutions corpus finds only history that names the old slug on purpose.

---

## Coordination

The sibling plan (`docs/plans/2026-12-12-1019-feat-skill-discovery-repo-retirement-plan.md`, branch `docs/plan-skill-onto-site`) serves the skill from anc.dev and deletes `brettdavies/agentnative-skill`. Its `skill-md` entries add `name` to the page twins, and it keeps no backup. agentnative-site-prime assigned each overlap; each owner stands for this plan's shape:

| ID | Overlap | Owner | Where |
| --- | --- | --- | --- |
| O1 | `p8` names the `agentnative-skill` repo's `bin/check-update` | this plan | No edit: `p8` is frozen (KTD2). The mention is prose, not a link, so nothing breaks; after the sibling's deletion it names a repo that no longer exists. |
| O2 | Spec repo routing names `agentnative-skill` | this plan | U7: the spec repo goes private before the sibling's deletion check, which accepts a private spec repo. No spec PR. |
| O3 | `BRAND.md` lists the skill channel | this plan | U3 (KTD5): the site's `BRAND.md`, which already drops the channel, is the source of truth; `brettdavies/agent-skills` follows on its next sync (Deferred). |
| O4 | Bundle links to the spec repo | this plan | U3, with PR1's skill bump; U10 moves them to the new slug with one more bump (KTD10). |
| O5 | Changes to the bundle's `spec/` bytes need a skill bump | this plan | U3, U9 and U10 (KTD10). |
| O6 | Solutions docs describe the old repo model | whichever plan lands last | U15 here, which also covers the rename. |
| O7 | Both plans touch `skill/agent-native-cli/` and `src/build/shell.mjs`, and the sibling changes the page twins U3 and U10 relink | agentnative-site-prime | It sequences the PRs; the one that lands second rebases, and if both change bundle bytes it moves `skill/agent-native-cli/VERSION` above the first one's bump. |
| O8 | U11 waits on the sibling's deletion of `brettdavies/agentnative-skill` | this plan | U11's dependencies. |

The MCP directory listings plan puts this repo's URL on public listings:

| ID | Item | Owner | Where |
| --- | --- | --- | --- |
| L1 | Listings that carry this repo's GitHub URL: plugin manifests' `repository`, awesome-list entries, and directories that index a server by its repository | the listings plan | GitHub's redirect keeps each link working after U11, but a directory that keys its entry on the URL can show the old name or treat the renamed repo as a new server. Brett's answer, the listings plan's Decision 6: that plan records every listing that names the URL, and each one either waits for U11 or is edited after U12. Listings keyed on `https://anc.dev/mcp` or the DNS-verified name `dev.anc/anc` are unaffected. |

---

## Verification Contract

| Gate | Command or check | Applies to |
| --- | --- | --- |
| Site build before tests | `bun run build`, then `bun test` | U2, U3, U9, U10 |
| Site lint and types | `bun run lint`, `bun run typecheck`, `bash scripts/check-workflow-concurrency.sh` | U2, U3, U10 |
| Worker bundle | `bun x wrangler deploy --dry-run` | U2, U10 |
| Contract bytes | the AE1 diff prints nothing | U2 |
| Prose gate | `scripts/prose-check.sh --changed-only` before pushing markdown | U2, U3, U9, U10 |
| Browser check | footer and `/contribute` in light and dark themes on `bun run dev` | U3, U10 |
| Release gates | `scripts/release/preflight.sh` per `RELEASES.md` | U4, U9, U12 |
| Served surfaces | the served-link sweep (U4), with U4's pattern for U4 and U6 and U12's own after the rename | U4, U6, U12 |
| CLI | `cargo build`, the test suite, and a clean `src/principles/spec/` after the sync | U5, U13 |
| Link sweep | U6's `git grep` on each repo's `origin/main` | U6 |
| Slug sweep | U10's and U13's `git grep` patterns | U10, U13 |

Reviews follow each repo's rules:

- PR1 runs `ce-code-review` and `/devex-review`, because it removes a sync command and changes the MCP `readme` output.
- U9's and U10's PRs run `ce-code-review`.
- The CLI and dotfiles PRs follow their own repos' rules.

---

## Definition of Done

- Every R-ID holds, with AE1 to AE2 observed rather than inferred.
- `src/data/spec/` holds the frozen spec files and its README note, and this repo holds no script that reads the spec repo.
- The CLI on `main` vendors from this repo, the spec repo is `agentnative-spec-archive`, private and archived, and this repo is `brettdavies/agentnative`.
- Each PR's body records the reviews it ran and their verdicts.
- No abandoned approach, scratch script or stray fixture remains in any diff.

---

## Open Questions

None. Brett's answers (Key Decisions) settle every question this plan raised.

---

## Appendix: spec repo inventory

Every file of the spec repo at `v0.8.0` (`main`) and the `dev`-only files, against `src/data/spec/`:

| Spec repo path | Decision | Reason |
| --- | --- | --- |
| `VERSION`, `CHANGELOG.md`, `principles/p1-*.md` to `p8-*.md`, `principles/scoring.md`, `principles/flag-names.md` | already in `src/data/spec/`, byte-equal to `v0.8.0` | the spec files; the CLI and the bundle copy them, and consumers read `scoring.md` and `flag-names.md` (KTD1) |
| `principles/AGENTS.md` | dropped | `scoring.md` links it and five principle files cite its pressure-test protocol by name, but nothing builds from it: the CLI's sync and the bundle copy skip it, and the links do not resolve in `src/data/spec/`, the bundle or the CLI's copy today (KTD1) |
| `AGENTS.md` | dropped | the spec repo's agent overview; this repo's root `AGENTS.md` governs |
| `README.md` | dropped | the spec repo's front door; `src/data/spec/README.md` stays the site's note, rewritten (KTD1), and the bundle's reading guide stays a committed file (KTD4) |
| `CONTRIBUTING.md` | dropped | it describes changing the spec, which takes no changes, and the badge claim lives on anc.dev's `/badge` |
| `PRODUCT.md` | dropped | the register for writing spec text, which the frozen spec takes none of; `BRAND.md` and `skill/PRODUCT.md` name it in prose only (U3) |
| `LICENSE` | dropped | nothing reads the file, and the CLI vendors the spec without it today; `src/data/spec/README.md` states the CC BY 4.0 terms (KTD1) |
| `LICENSE-MIT`, `LICENSE-APACHE` | dropped | they cover the spec repo's scripts, none of which is imported |
| `docs/badge.md`, `docs/decisions/p1-behavioral-must.md` | dropped | `scoring.md` and `p1` link them relatively, but nothing builds from them, and the links do not resolve in `src/data/spec/`, the bundle or the CLI's copy today; anc.dev's `/badge` page is site-authored (`content/badge.md`) (KTD1) |
| `docs/syncs.md` | dropped | the spec repo's sync map; `scripts/SYNCS.md` covers this repo's |
| `BRAND.md` | dropped, archive-only | the site's root `BRAND.md` is the right home: this repo's Vale brand pack links it, and `PRODUCT.md` and `skill/PRODUCT.md` name it (KTD5) |
| `.github/ISSUE_TEMPLATE/{pressure-test,spec-question,grading-finding}.yml` | dropped, archive-only | the spec takes no changes, and Brett keeps them in the archive (Key Decisions); grading findings have the CLI's `scoring-bug` template |
| `.github/ISSUE_TEMPLATE/{config.yml,00-blank.yml}` | dropped, archive-only | the spec repo's own routing; this repo's routing files drop the spec route (U3) |
| `.github/workflows/*` (`publish`, `check-last-revised`, `lint`, `guard-main-docs`, `guard-main-provenance`, `guard-release-branch`), `.github/rulesets/*`, `.github/CODEOWNERS`, `.github/dependabot.yml`, `.github/pull_request_template.md` | dropped | the spec repo's own machinery; this repo's equivalents govern |
| `RELEASES.md`, `RELEASES-RATIONALE.md`, `cliff.toml`, `scripts/release/*`, `scripts/generate-changelog.py`, `scripts/sync-dev-after-release.sh`, `scripts/check-release-version.sh` | dropped | no spec tags, releases or versions (Brett) |
| `scripts/validate-principles.mjs`, `scripts/test-validate-principles.mjs`, `scripts/__fixtures__/{bad-applicability,duplicate-id,level-mismatch,conditional-missing-antecedent,conditional-compound-antecedent}/` | dropped | they check spec edits, and the frozen spec takes none (KTD2); the archive keeps them |
| `scripts/check-last-revised.mjs`, `scripts/test-check-last-revised.mjs` | dropped | the frozen spec takes no edits for them to check (Non-goals) |
| `scripts/check-links.mjs` | dropped | nothing is imported for it to check |
| `scripts/check-workflow-concurrency.sh`, `scripts/generate-pack-readme.mjs`, `scripts/hooks/{pre-commit,pre-push}` | dropped | this repo has its own copies and hooks |
| `scripts/test-prose-check.mjs`, `scripts/__fixtures__/prose-check/**`, and on `dev` only `scripts/prose-check.sh`, `styles/**`, `.vale.ini` | dropped | this repo has its own prose gate and Vale packs, and `src/data/spec/` stays outside the gate |
| `docs/architecture/voice-enforcement.md` (`dev` only) | dropped | the spec repo's prose-tooling design; the archive keeps it |
| `docs/plans/**`, `docs/brainstorms/**` (`dev` only) | dropped | planning records; the archive keeps them (U1) |
| `.editorconfig`, `.gitattributes`, `.gitignore`, `.markdownlint-cli2.yaml` | dropped | repo config; this repo's own apply |
| Git history, tags `v0.1.1` to `v0.8.0`, GitHub Releases, issues and PRs | stay in the archive | the private archive keeps them (R8) |

---

## Review log

- 2026-12-12: plan written to Brett's answers of 2026-12-12 on branch `docs/plan-spec-fold`.
- 2026-12-12: `/plan-devex-review` round 1 started on 838275d.
- 2026-12-12: `/plan-devex-review` round 1 ended (Opus, 0 P0, 1 P1, 8 P2, 9 P3). All eighteen are applied in place: the CLI sync's no-argument guard compares principle bytes as well as `VERSION` (the P1), the CLI release checklist, U14's own post-rename sweep, bare-slug searches, the changelog-section scope of KTD2 and the step 6 check, missing-ref errors and `fix:` lines, the version PR's site changelog, finding the open version branch, the spec root `AGENTS.md` row, the release-tag regex, the printed vendoring line, the sweep and `git grep` commands, plain spec-repo mentions, the preflight test setup, the KTD4 `fix:` wording, staged fetches, the U16 split, and the local gate for PRs into a version branch. Not in scope: CI on PRs into `feat/spec-*`, a docs-only pre-push path, and the bundle's `../docs/` links from `p1` and `scoring.md`, which do not resolve today either. The reviewer answered its own setup questions from the plan (persona: the agents that carry each unit; mode: polish).
- 2026-12-12: `/plan-eng-review` round 1 started on 385f7da.
- 2026-12-12: `/plan-eng-review` round 1 ended (Opus, 0 P0, 2 P1, 8 P2, 6 P3). The round ran from a local clone of 6776b34 while machine load held the pre-push gate back; that commit carries the same plan text as 385f7da. All sixteen are applied in place: a new U11 points the spec changelog's links at the archive in a site release and the CLI's copy before U13 (the first P1, which renumbers the units), every link and slug sweep uses `git grep` so `.github/` is searched (the second P1), a new U7 carries the changelog generator, the KTD4 gate compares the spec `VERSION` with the pinned anc's vendored one, Brett approves a version's text before the CLI release that grades it, `content/changelog.md` changes only on release branches, U1 dispositions the spec checkout's uncommitted files, U6 adds `cli:AGENTS.md` and `cli:CLAUDE.md`, U2 adds `src/build/util.mjs`, U8 adds the wrong-target list, and the preflight rationale, the skill digest test, queued deploys, the validator's default path, `docs/TODOS.md` and one-sided principle files are corrected. The reviewer accepted the scope as Key Decisions fix it.
- 2026-12-12: `/compound-engineering:ce-doc-review` round 1 started on 3af8f50.
- 2026-12-12: `/compound-engineering:ce-doc-review` round 1 ended (Opus, 0 P0, 0 P1, 6 P2, 5 P3). Seven are applied in place: the post-rename `/changelog` link moves on U14's release branch, R11 and the stop condition name the links the units accept, U11 moves the solutions docs that mean the spec to the archive name before U13, KTD5's fallback applies only before the first file, KTD5 says a run between versions writes at most `CHANGELOG.md`, the dotfiles PR that drops the spec prime sits before the rename in the flowchart and the execution profile, and Who finishes names U11's release. Not applied: the CLI re-vendor during a version branch, the CLI release held by version-branch text, a byte check in the KTD4 gate, the U4 anc-pin test case, and the residual concern about abandoning a version branch. Brett's answer that the spec does not change removes the machinery all five concern (next entry). The reviewer ran the coherence, feasibility, scope-guardian and adversarial lenses, ran no cross-model pass, and answered its own setup questions from the plan.
- 2026-12-12: restructured after the three reviews to Brett's answer that the spec does not change after 0.8.0. The restructure removes machinery and adds none but the freeze test: the spec version branches and their version commit, the CLI vendoring a version branch with `--ref`, the sync's no-argument guard, the release preflight's spec gates, the changelog generator unit and its open question, the ported frontmatter validator, Brett's approval of a version's text, and every unit step and coordination row that carried the flag-capability plan's A1 and BC1. U4 becomes a short test that holds the frozen files, which agentnative-site-prime may strike. The units after U6 and the KTDs after KTD3 are renumbered; the entries above keep the numbers of their time.
- 2026-12-12: reshaped to Brett's two answers of 2026-12-12, relayed by agentnative-site-prime. The freeze test is struck: U4, AE2, its Verification row and R4's test clause are gone. Only the spec files stay in `src/data/spec/`, which already holds them, so PR1 imports nothing: the spec repo's README, contributing, product and licence files, `principles/AGENTS.md` and `docs/` stay in the archive, each with its reason in the Appendix; the planned bundle copy script and the MCP catalog allowlist go with them, because nothing new lands in the folder. U2 now rewrites the folder's README note. The units after U3, the KTDs and the AEs are renumbered; the entries above keep the numbers of their time.
- 2026-12-12: Brett's answer after the reviews applied: the spec repo's issue templates stay in the archive. His words: "not sure any of them are actually required for the website repo. can stay in the spec repo which is private and archived." KTD6 and R7 are removed, with U3's template port, its Create lines, test and verification lines, the `/contribute` template links, the CONTRIBUTING routing line, PR1's review reason, and the CLI unit's wait for the templates to reach `main`, so U5 follows the freeze alone and runs beside PR1. U3's step 3 keeps its routing rewrite and its plain-text rule for archive-only files; routing lines drop the spec route, and grading findings go to the CLI's `scoring-bug` template. The Appendix marks the three templates, `config.yml` and `00-blank.yml` archive-only. R8 to R11 become R7 to R10 and KTD7 to KTD11 become KTD6 to KTD10; the entries above keep the numbers of their time.
- 2026-12-15: `/compound-engineering:ce-code-review` round 1 started on 2e685a0.
- 2026-12-15: `/devex-review` round 1 started on 2e685a0.
- 2026-12-15: `/compound-engineering:ce-code-review` round 1 ended (Opus, 0 P0, 0 P1, 0 P2, 3 P3). Verdict: ready to merge. Applied in 9c671e8: the self-contradicting sentence in the README note the MCP `readme` section serves. Not applied: the AI disclosure link in `CONTRIBUTING.md` (a follow-up after U7, as agreed with agentnative-site-prime) and the stale instruction in `scripts/prose-check.sh`, which sits outside this PR's file list.
- 2026-12-15: `/devex-review` round 1 ended (Opus, 0 P0, 0 P1, 1 P2, 5 P3). Verdict: ship once the P2 is fixed. The P2 is the same AI disclosure link, left for the follow-up after U7. Applied in 9c671e8: the `cp` step for refreshing the bundle's spec copy, the missing-`VERSION` error naming `git restore`, and the inline LanguageTool note in `RELEASES.md`. Not applied: the CLI vendoring wording in the `readme` note and `scripts/SYNCS.md`, which holds once U5 lands, so U4 gates on it; and the stale instruction in `scripts/prose-check.sh`. The reviewer answered its own setup questions from the plan.
- 2026-12-15: U5 (CLI PR brettdavies/agentnative-cli#389): `/compound-engineering:ce-code-review` round 1 (Opus) and `/devex-review` round 1 (Opus) started on 2ae815f. A no-argument sync resolved `v0.0.1797273852-g31df6e9` (the release merge commit a310d12) through `gh api` and left `src/principles/spec/` unchanged; U5's two `git grep` sweeps print nothing.
- 2026-12-15: U5 round 1 ended on 2ae815f, no round 2. `/compound-engineering:ce-code-review` (Opus, 0 P0, 0 P1, 0 P2, 5 P3), verdict ready to merge. `/devex-review` (Opus, 7/10, 0 P0, 0 P1, 3 P2, 4 P3), verdict approve with follow-ups. The fix commit fetches files at the resolved SHA, prints an `env -u SPEC_ROOT` hint for a stale `SPEC_ROOT`, names a non-default `SPEC_ROOT` in each fallback error, and copies the spec v0.8.0 AI disclosure policy into the CLI's `CONTRIBUTING.md`.
- 2026-12-15: PR1 merged to `dev` as #693. The site's AI disclosure policy is copied into this repo's `CONTRIBUTING.md` in a follow-up PR before U7, not after it, because U7 makes the archive that `CONTRIBUTING.md` points PR authors to private.
- 2026-12-15: PR #698 (the AI disclosure policy in `CONTRIBUTING.md`, plus Brett's 2026-12-15 routing request: website, skill, spec and tool-registry issues go to this repo, the CLI repo keeps only CLI issues): `/compound-engineering:ce-code-review` round 1 started on 5b093dc.
- 2026-12-15: PR #698 round 1 ended on 5b093dc, no round 2. `/compound-engineering:ce-code-review` (Opus, 0 P0, 0 P1, 0 P2, 4 P3), verdict ready to merge after small fixes. Applied in ebecf4e: CLI feature requests in the README routing sentence, a description field on the site issue form that takes questions, and tool proposals moved to Tier 1 on `/contribute`. Brett's routing request of 2026-12-15 ("site is the new primary repo and should receive all things website, skill, spec. cli is only for the cli") brings spec questions and error reports to this repo's site issue form, so routing lines carry a spec route again; the spec's text stays frozen and its own templates stay in the archive. The CLI repo's templates follow once the site templates reach `main`.
