---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: ce-plan-bootstrap
title: "Fold the spec into agentnative-site and retire the spec repo - Plan"
type: refactor
date: 2026-12-12
topic: spec-fold
---

# Fold the spec into agentnative-site and retire the spec repo - Plan

**Target repos:** `brettdavies/agentnative-site` (this repo; unprefixed paths), `brettdavies/agentnative-cli` (paths prefixed `cli:`), `brettdavies/agentnative` (the spec repo; paths prefixed `spec:`).

---

## Goal Capsule

- **Objective:** the agent-native CLI standard has one public home, `spec/` in agentnative-site, which readers, contributors, the skill bundle and the `anc` CLI all use. Nothing published still sends a reader or a build to `brettdavies/agentnative`, so that repo can go private without breaking a consumer.
- **Means:**
  - Import the spec repo's contract and governance files into top-level `spec/`, and edit them there from then on (KTD1 to KTD3).
  - Keep the site's stored data on a pinned spec version that moves only when anc grades a new one (KTD4).
  - Tag spec versions `spec-v<semver>` in this repo (KTD5, KTD6), and point the CLI's vendor at those tags (KTD10).
  - On Brett's go, rename the spec repo and make it private (KTD11, KTD16).
- **Authority:** Brett's instruction of 2026-12-12 outranks this plan: "deprecate the spec repo and bring it fully internal to this repo. cli to vendor from this repo. rename the spec repo and make it private."
  - Within the plan, Requirements outrank KTDs, and KTDs outrank unit text.
  - Each repo's own `AGENTS.md` and `RELEASES.md` govern its branches, releases, reviews and merges.
- **Execution profile:** four PRs in three repos, one site release, one CLI release, then operator actions by Brett. Units run unattended in agent slots and primes. Brett acts only where an action is irreversible or needs his account: merge approvals per each repo's norm, the profile README, and the rename.
- **Stop conditions:**
  - The freeze gate fails (KTD15): an open spec PR, a contract change on spec `dev` that no `v*` tag carries, or a local spec branch with no disposition.
  - Any file under `spec/principles/`, or `spec/VERSION` or `spec/CHANGELOG.md`, differs from the spec repo's tag (KTD3).
  - A guard refusal or a failing check: stop and report to agentnative-site-prime rather than working around it.
  - Before U7, any default-branch file, served page or vendor script still reads or links the spec repo (R12).
- **Who finishes:**
  - agentnative-site-prime coordinates and runs the site release (U4).
  - Site slots carry out U1, U2, U3 and U8.
  - agentnative-cli-prime carries out U5, and agentnative-spec-prime carries out U6.
  - Brett carries out U7 and the operator steps in U9.

---

## Product Contract

### Summary

The spec moves into this repo as top-level `spec/`, keeping the spec repo's layout so its contract files arrive byte-identical to the latest tag. The site, the MCP catalog and the skill bundle read `spec/` directly, and the network vendor `scripts/sync-spec.sh` goes away.

The site's stored scorecards, cache keys and boards stay on a pinned spec version, `src/data/spec/VERSION`. That pin moves only when the site adopts an anc that grades the new version, which matches today's vendor step.

Spec versions become `spec-v<semver>` tags in this repo, created by a workflow ported from the spec repo's `publish.yml`. The CLI's `scripts/sync-spec.sh` resolves those tags. Every published link and issue route moves to this repo. Once the CLI and both default branches no longer depend on the spec repo, Brett renames it and makes it private.

### Problem Frame

The standard lives in `brettdavies/agentnative`. The site, the CLI and the skill bundle each carry a copy that is re-vendored by hand. A spec change therefore needs a spec PR, a spec release, a site re-vendor, a CLI re-vendor and a skill bump, across repos whose release flows differ.

The spec repo has no open issues (none was ever filed), no open PRs and 3 stars. Readers reach the standard through anc.dev. What keeps the repo alive is consumers that link to it and vendor from it, and this plan removes both.

### Requirements

**Canonical home**

- R1. The spec's contract and governance files live in `spec/` in this repo, and contributors edit them there. `src/data/spec/` holds only the pinned version file, and the network vendor `scripts/sync-spec.sh` no longer exists.
- R2. Through the fold, the site's stored scorecards, cache keys, board aggregates, badges and footer keep their current values. After the fold, the version that partitions stored data moves only in the change that adopts an anc grading that version.
- R3. Two gates hold spec changes:
  - The PR gate checks spec frontmatter (the `requirements[]` shape, unique IDs, bullet-count parity) and the `last-revised` rule on every PR that touches `spec/principles/`.
  - The release preflight refuses a release in which a principle file changed while `spec/VERSION` did not move up.

**Versions and releases**

- R4. Each spec version is an immutable `spec-v<semver>` tag in this repo, with a GitHub Release. `spec-v0.8.0` exists after the first site release that carries `spec/`, and it matches the spec repo's `v0.8.0` on every principle file, `VERSION` and `CHANGELOG.md`.
- R5. Spec tags and releases leave the site's own release tags, stamp logic, changelog backport and "Latest" GitHub Release unchanged.

**CLI vendoring**

- R6. By default, the CLI's `scripts/sync-spec.sh` vendors from `spec/` in this repo at the latest `spec-v*` tag. It still accepts any branch, tag or SHA. Its re-vendor at `spec-v0.8.0` changes no vendored byte.
- R7. The CLI's docs, issue routing and release checklist name this repo as the spec's home.

**Links and routing**

- R8. Nothing links to `github.com/brettdavies/agentnative`: no file on the default branch of this repo or the CLI repo, and no anc.dev page, markdown twin, llms file or JSON-LD block. The one exception is the imported history in `spec/CHANGELOG.md` (KTD7).
- R9. Spec questions, pressure-tests and grading findings each have an issue template in this repo. Every routing text that sent them to the spec repo sends them here.
- R10. Every skill bundle link to the spec points into this repo, and the bundle's `spec/` copy holds the pinned version. One skill version bump covers the fold's bundle changes.

**Retirement**

- R11. Before it goes private, the spec repo shows a deprecation notice pointing at `spec/` in this repo, its publish workflow is disabled, and its public routing no longer names `brettdavies/agentnative-skill` (O2).
- R12. The spec repo is renamed and made private only on Brett's explicit go, after R6 to R11 hold on default branches and Brett's profile README no longer links the spec repo. Its history, tags, releases and PRs stay in the renamed repo.

### Key Decisions

- **Rename and make private, rather than delete it or keep it public.** This is Brett's instruction, and it governs R12.
- **No new anc.dev route serves the canonical spec files.** Readers reach the spec as repository files and through the existing MCP spec tools. The human principle pages stay the hand-written `content/principles/`. This governs R1 (Assumption A1).
- **The site keeps one constant per version event.**

  | Constant | Source | Meaning |
  | --- | --- | --- |
  | `SPEC_VERSION` | `src/data/spec/VERSION` | The graded pin |
  | `SITE_SPEC_VERSION` | `content/principles/VERSION` | The reconciled prose |
  | each scorecard's `spec_version` | the scorecard | The scored version |

  `spec/VERSION` adds the authored version. They hold `SITE_SPEC_VERSION <= SPEC_VERSION <= spec/VERSION`. This governs R2 (KTD4).

### Acceptance Examples

- AE1. Covers R4, R5.
  - **Given:** the fold release merges to `main` with `spec/VERSION` reading `0.8.0`.
  - **Then:** tag `spec-v0.8.0` and a GitHub Release `spec v0.8.0` exist, and the repo's "Latest" release is the new site stamp.
  - **And:** `git diff v0.8.0 spec-v0.8.0` restricted to `principles/`, `VERSION` and `CHANGELOG.md` across the two repos is empty.
- AE2. Covers R2, R3.
  - **Given:** a site PR moves `spec/VERSION` to `0.9.0` while `src/data/spec/VERSION` reads `0.8.0`.
  - **Then:** after `bun run build`, `SPEC_VERSION` is `0.8.0`, R2 keys and board aggregates keep their `0.8.0` partition, and the bundle's `spec/VERSION` reads `0.8.0`.
  - **And:** `list_spec_sections` reports `spec_version: "0.9.0"` for the text it serves.
  - **Given:** a release in which `spec/principles/p3-*.md` differs from `origin/main` while `spec/VERSION` does not.
  - **Then:** preflight refuses it.
- AE3. Covers R6.
  - **Given:** U5 has landed and the CLI's sync runs with no arguments.
  - **Then:** it reports vendoring `spec-v0.8.0` from `brettdavies/agentnative-site`, not a `v0.0.*` site stamp, and leaves `src/principles/spec/` unchanged.
  - **And:** with `--ref dev`, it reads this repo's `dev`.
- AE4. Covers R8, R12.
  - **Given:** U7 is done and an anonymous visitor opens an old `github.com/brettdavies/agentnative/...` link.
  - **Then:** GitHub answers 404.
  - **And:** no anc.dev page, CLI default-branch file, current skill bundle or profile README carries such a link.

### Scope Boundaries

**Non-goals (considered and not built)**

- **Serving `spec/` files as anc.dev routes.** Brett framed the spec as possibly unpublished, and the MCP spec tools already serve the text to agents. A visitor or agent asking for a canonical file URL would change this.
- **Serving the pinned spec text over MCP.** The spec tools serve `spec/` as authored, labelled with `spec/VERSION`, and scorecard tools keep `SPEC_VERSION`. Each answer names its own version. A client that needs the graded text over MCP would change this.
- **Importing the spec repo's git history.** `main` takes only squash-merged, signed `release/*` PRs, so a history merge cannot land there, and the renamed private repo keeps the history.
- **Recreating tags `v0.1.1` to `v0.7.0`.** Their notes live in `spec/CHANGELOG.md`, and no consumer pins them; the CLI pins only the latest.
- **A `repository_dispatch` on spec release.** Neither consumer ever handled `spec-release`.
- **A CLI spec-drift CI workflow.** None exists today, and the release checklist item is the gate (KTD10). A CLI release that ships a stale spec copy would change this.
- **Porting `spec:scripts/check-links.mjs`.** U1 checks the moved links once with `lychee --offline`. A broken `spec/` link reaching `main` would change this.
- **Moving the spec repo's planning docs and `docs/architecture/voice-enforcement.md`.** They stay in the private archive. The operative rules travel with `styles/spec/` and `RELEASES.md` § Spec releases.
- **Rewording the MCP server card's "vendored spec" description** (`src/build/11a-discovery-emit.mjs`), or the spec tools' descriptions. The Worker serves a bundled copy, so the phrase stays accurate, and registries index the card.
- **A public placeholder repo at the old name.** OQ2 recommends against it, and Brett decides.

### Deferred to Follow-Up Work

- **The agent-skills copies.** `brettdavies/agent-skills` `prose-check/vale/BRAND.md` follows the site's `BRAND.md` on its next sync (O3), and `unslop/scripts/score.py` names `agentnative-spec` in a message string. Owner: that repo.
- **Vale configs that point at the spec checkout.** The "Prose scrubbing" sections of several `RELEASES.md` files run Vale with the config in the spec repo's local checkout: `brettdavies/.github`, `brettdavies/lmgroktfy`, `brettdavies/xurl-rs`, and the `github-repo-setup` template in `brettdavies/agent-skills`. They keep working after U7 because the checkout stays (U9). They move to another config before that checkout is removed. Owner: the canon owner in `brettdavies/agent-skills`.
- **The CLI's own brand files.** The CLI's `BRAND.md` and `styles/brand/` are CLI-owned copies with no sync, so U5 repoints only their links.
- **A generator for spec changelog sections**, if OQ3 chooses it. It belongs to the canonical `scripts/generate-changelog.py`, whose owner is `brettdavies/agent-skills`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **The spec lives at top-level `spec/`, keeping the spec repo's layout.** Principle files link `../docs/decisions/p1-behavioral-must.md`, `../docs/badge.md` and `AGENTS.md` relatively. The same layout keeps every principle byte and link intact. `skill/agent-native-cli/` is the precedent for a top-level authored package in this repo.
  - Rejected: keeping the spec in `src/data/spec/`. It would need a `docs/` subtree under `src/` and would mix authored text with the pin.
  - Rejected: `content/spec/`, because `content/` holds the sources of rendered pages.
- KTD2. **`spec/` holds the contract and its governance, nothing else.**
  - It holds `README.md`, `VERSION`, `CHANGELOG.md`, `LICENSE` (CC BY 4.0), `CONTRIBUTING.md` and `PRODUCT.md`. It also holds `principles/` (`p1` to `p8`, `AGENTS.md`, `scoring.md`, `flag-names.md`), `docs/badge.md` and `docs/decisions/p1-behavioral-must.md`.
  - It leaves out the spec repo's release machinery (`RELEASES*.md`, `publish.yml`, `scripts/release/`, `cliff.toml`, `docs/syncs.md`), its planning docs, `docs/architecture/voice-enforcement.md` and `BRAND.md` (KTD14).
  - The site's root `LICENSE` stays MIT. `spec/LICENSE` carries the text licence, and both `spec/README.md` § License and the root `README.md` licence section state the carve-out for `spec/`.
- KTD3. **The import is copy-only on the contract paths.**
  - Files are copied from the spec repo's latest `v*` tag. That tag must equal spec `main` on `principles/`, `VERSION` and `CHANGELOG.md` (KTD15).
  - `spec/principles/*` (except `AGENTS.md`), `spec/VERSION` and `spec/CHANGELOG.md` stay byte-identical to the tag. `spec-v0.8.0` therefore names the same bytes as `v0.8.0`, and the CLI's re-vendor is a no-op (R4, R6).
  - The other files are edited in U1 for their new home: relative links to files KTD2 leaves out, the spec repo's issue templates, and the two-repo release text.
  - The O1 sentence in `p8` waits for the next spec version (KTD15). The spec's `CONTRIBUTING.md` versioning policy makes a principle prose edit a PATCH, and `spec:scripts/check-release-version.sh` refuses a release whose principle files changed without a bump.
- KTD4. **`SPEC_VERSION` reads a pin that moves only with the graded anc.**
  - `src/data/spec/VERSION` stays where it is and keeps its readers: `SPEC_VERSION_PATH` in `src/build/util.mjs`, the generator `src/build/00-spec-version-gen.mjs`, and preflight's coordination gate.
  - From the fold on, it is the pin, not a vendored copy. It keys CLI scorecards (`scores/<target>/<specVersion>.json`, `src/worker/score/cache.ts`), web scorecards (`audits/web/<hash>/<specVersion>.json`, `src/worker/audit-web/cache.ts`) and board aggregates. It is also written into every web scorecard and every `/api/score` answer.
  - If it read `spec/VERSION`, merging a spec bump would rotate every key and store scores from the old rubric under the new version, before any anc grades it.
  - The pin advances in the change that moves `src/data/anc/VERSION` to an anc grading the new version. That is the step the CLI's flag-capability plan calls U10.
  - A `bun test` holds `SITE_SPEC_VERSION <= SPEC_VERSION <= spec/VERSION` by semver.
- KTD5. **Spec tags are `spec-v<semver>`.**
  - The site's release tooling treats every `v[0-9]*` tag as a site release: `RELEASE_TAG_GLOBS` in `scripts/release/_lib.sh`, `newest_tag` in `scripts/release/site-version.sh`, and `cliff.toml`'s `tag_pattern`. A bare `v0.9.0` would therefore outrank the stamp `v0.0.<epoch>-g<sha7>`.
  - The `<name>-vX.Y.Z` form is the convention `scripts/generate-changelog.py` already uses for a member's tags.
- KTD6. **A workflow ported from `spec:.github/workflows/publish.yml` creates the tags.** `.github/workflows/spec-release.yml` runs on pushes to `main` that change `spec/VERSION`, and on `workflow_dispatch` with a `version` input. Its steps:
  1. Read `spec/VERSION`. Refuse a dispatch whose input differs from it or whose ref is not `main`.
  2. Find `## [X.Y.Z]` in `spec/CHANGELOG.md`, and fail the run when it is missing. The PR gate (U3) makes a missing heading unreachable, so failing beats the original's silent skip.
  3. Fail when `spec-vX.Y.Z` already exists locally or on origin.
  4. Push an annotated tag on `github.sha`. Create a GitHub Release titled `spec vX.Y.Z` with notes from that section and `make_latest: "false"`. The CLI's `rust-lib-release.yml` sets the same flag, and `cli:scripts/release/postflight.sh` checks it.

  More details:
  - It sends no dispatch, and its action pins reuse `publish.yml`'s SHAs.
  - The first site release that adds `spec/VERSION` counts as a change and creates `spec-v0.8.0`.
  - Rejected: tagging by hand in `RELEASES.md` § "After merge". A forgotten tag leaves the CLI pinned to the old version, and nothing would notice.
- KTD7. **`spec/CHANGELOG.md` keeps its history as imported, and OQ3 decides how new sections are written.**
  - The imported sections keep their 48 PR links and 8 compare links to the spec repo. They answer 404 after U7, the same as `skill/CHANGELOG.md`'s links to `brettdavies/agentnative-skill`. Rewriting them would be a hand edit to a generated changelog, which this repo's rules forbid.
  - New sections are needed from the first post-fold spec bump on. The spec repo built them with `scripts/generate-changelog.py --from-dev-prs` on a `release/v<version>` branch. The site's copy of that generator writes only the root `CHANGELOG.md` and the members Cargo declares.
  - Until OQ3 is answered, U3 documents the bump flow with the section's source left open, and nothing in the fold needs a new section.
- KTD8. **A local script copies the pinned spec into the skill bundle.**
  - `scripts/sync-skill-spec.sh` copies `spec/VERSION`, `spec/CHANGELOG.md` and `spec/principles/` (`p*-*.md`, `scoring.md`, `flag-names.md`) into `skill/agent-native-cli/spec/`.
  - It generates `reading-the-spec.md` from `spec/README.md` § "Reading the spec", pointing relative links at `https://github.com/brettdavies/agentnative-site/blob/spec-v<VERSION>/spec/`.
  - It refuses with a named reason when `spec/VERSION` differs from the pin. The bundle holds the graded spec, as the skill contract in `RELEASES.md` § Skill releases states.
  - `tests/skill-spec-copy.test.ts` checks three things. The bundle's `VERSION` equals the pin. When `spec/VERSION` equals the pin, the bundle is byte-equal to `spec/`. The links name the pin's tag.
  - Rejected: building the bundle's `spec/` at package time, which changes the skill archive build that the sibling plan owns.
- KTD9. **The MCP catalog reads the same file set from `spec/`.**
  - `src/build/11-mcp-catalog.mjs` reads an allowlist: root `README.md` and `CHANGELOG.md`, and `p*-*.md`, `scoring.md` and `flag-names.md` under `principles/`. `list_spec_sections` keeps its slugs.
  - Its `spec_version` comes from `spec/VERSION`, the version of the text it serves.
  - The `readme` section's body becomes the canonical spec README in place of the site's vendoring note. That is an agent-visible change, so PR1's `## Changelog` names it under `fix(mcp)`.
- KTD10. **The CLI vendors from this repo through the GitHub contents API at `spec-v*` tags.**
  - It keeps today's transport, `--ref` and local fallback. The source becomes `brettdavies/agentnative-site`, with a `spec/` path prefix.
  - The latest tag comes from `GET repos/{owner}/{repo}/git/matching-refs/tags/spec-v`. The site's stamp tags match the script's current `^v[0-9]+\.[0-9]+\.[0-9]+` filter, so the prefix is required.
  - The fallback is a site checkout.
  - Rejected: a file anc.dev serves. It has no version pin, exists only in production, and offers no `--ref dev` for in-flight spec work.
  - Rejected: a submodule, per `docs/solutions/best-practices/cross-repo-artifact-consumption-static-sites-2026-04-21.md`.
  - The CLI's release gate stays the `RELEASES-PREFLIGHT.md` checklist item, reworded to compare `src/principles/spec/VERSION` with this repo's latest `spec-v*` tag.
- KTD11. **Old links answer 404 after U7.**
  - GitHub redirects a renamed repo's URLs to the new name. After U7, an anonymous request therefore answers 404, while the owner's `gh` keeps resolving the private repo. An un-updated vendor script would read a frozen copy without any error. U5's verification and U7's precondition close that path.
  - Artifacts beyond reach keep their links, and those links answer 404: published crates' READMEs, installed skill bundles up to 0.7.2, the spec repo's own GitHub Releases, and search caches.
  - The name `brettdavies/agentnative` was itself reclaimed from the CLI's rename on 2026-04-20. Any new repo created at that name ends the redirect (`docs/solutions/best-practices/github-repo-rename-release-pipeline-resilience-2026-04-20.md`, "alias-shadow").
- KTD12. **Spec issue templates move here.** `spec:.github/ISSUE_TEMPLATE/{pressure-test,spec-question,grading-finding}.yml` port to `.github/ISSUE_TEMPLATE/` with their labels (`pressure-test`, `question`, `grading-finding`). Any label missing here is created. Their links point into `spec/`. Routing text in this repo, the CLI and the skill names these templates.
- KTD13. **The spec's checks run in this repo's gates.**
  - `spec:scripts/validate-principles.mjs` moves to `scripts/spec/` with its fixtures and `test-validate-principles.mjs`. `check-last-revised.mjs` moves there with its test. Both read `spec/principles/`.
  - A `bun test` file runs the validator and both test scripts. It also checks that `spec/CHANGELOG.md` holds a `## [<spec/VERSION>]` heading.
  - One `ci.yml` step runs `check-last-revised.mjs` against the PR base. It is a step in the existing job, not a new path-filtered workflow, so no required check waits on PRs that leave `spec/` alone.
  - `scripts/release/preflight.sh` gains the checks of `spec:scripts/check-release-version.sh`, compared with `origin/main`:
    - `spec/VERSION` is `X.Y.Z`.
    - A changed `spec/principles/p*-*.md` needs a higher `spec/VERSION`.
    - A changed `spec/VERSION` must be strictly greater, and `spec-v<VERSION>` must not exist yet.
  - The Vale spec register moves too. `spec:styles/spec/` goes to `styles/spec/`, which is dev-only under `guard-main-docs.yml`. A `[spec/**]` section in `.vale.ini` mirrors the spec repo's `.vale.ini`, and `scripts/prose-check.sh` lints `spec/` under it.
- KTD14. **The site's root `BRAND.md` is the voice source of truth.** It already drops the skill channel (O3).
  - Its header stops naming the spec repo.
  - `scripts/sync-prose-tooling.sh` is deleted. `styles/brand/`, its vocabularies and `scripts/generate-pack-readme.mjs` become site-owned.
  - Each Vale rule's `link:` points at this repo's `BRAND.md`, and `spec/PRODUCT.md`'s `BRAND.md` links point at `../BRAND.md`.
- KTD15. **The spec repo freezes before U1, and in-flight spec work lands first or moves here after U4.**
  - agentnative-site-prime sends the freeze to agentnative-spec-prime and agentnative-cli-prime. agentnative-spec-prime answers with every open PR, every contract change on spec `dev` that no tag carries, and every local branch and worktree of the spec repo, with each one's disposition.
  - At planning time the spec repo holds:
    - a P3 SHOULD branch `feat/p3-should-unprefixed-command-list` (`d593b3d`, a PATCH-tier change);
    - a README reading-rule branch `docs/dash-forms-reading-rule` (`735f07c`, in a second worktree);
    - an unpushed markdownlint branch.
  - The default for each: re-land as a site PR against `spec/` after U4. Spec work released before the freeze is in U1's copy.
  - `spec/` on site `dev` takes only this plan's edits until U4 confirms `spec-v0.8.0`. Without that rule, a version bump merged first would make the fold release tag a later version, and `spec-v0.8.0` would never exist.
  - After U4, spec changes are site PRs carried by site slots. The CLI's flag-capability plan (`cli:docs/plans/2026-12-10-2218-feat-flag-capability-detection-plan.md`) changes as follows:
    - Its spec PRs A1 (U1) and BC1 (U5, U7) become site PRs against `spec/`, requested through agentnative-site-prime.
    - Its `--ref` vendoring names a site branch.
    - Its U10 becomes "advance `src/data/anc/VERSION` and the pin, then refresh the bundle", in place of a re-vendor.
  - The O1 sentence rides the first of those spec PRs, so it reaches the CLI and the bundle with the next spec version.
- KTD16. **The rename waits for the CLI release that carries U5, and for the profile README.**
  - GitHub reads issue templates from the default branch, and the CLI's `main` routes spec issues to the spec repo until a CLI release lands U5.
  - `brettdavies/brettdavies` `README.md` line 15 links the spec repo, and that repo's single-commit policy (amend and force-push) makes the edit Brett's.

### High-Level Technical Design

The order of work and its gates:

```mermaid
flowchart TB
  F[Freeze spec repo, spec-prime reports in-flight work, KTD15] --> G{Gate: no open spec PR, no untagged contract change, every local branch dispositioned}
  G -->|fails| W[Stop, report, wait for a spec release or a disposition]
  G -->|holds| P1[PR1 on site dev: U1 copy-only import, U2 links and routing, U3 checks and spec-release workflow]
  P1 --> R1[U4 site release to main]
  R1 --> T[spec-release.yml tags spec-v0.8.0; spec/ freeze lifts]
  T --> C[U5 CLI vendors from site at spec-v0.8.0, then CLI release]
  T --> S[U6 spec repo notice, routing, publish.yml disabled]
  T --> N[In-flight spec work re-lands as site PRs]
  C --> V{U7 precondition sweep}
  S --> V
  V -->|clean, profile README fixed, Brett's go| X[U7 rename, private, archive per OQ2]
  X --> Z[U8 solutions refresh if last, U9 operator cleanup]
```

Who reads the spec, before and after:

| Consumer | Reads today | Reads after |
| --- | --- | --- |
| `SPEC_VERSION` (cache keys, stored scorecards, boards, preflight) | `src/data/spec/VERSION` (vendored) | `src/data/spec/VERSION` (pin, KTD4) |
| MCP spec tools | `src/data/spec/` | `spec/` at `spec/VERSION` |
| Skill bundle `skill/agent-native-cli/spec/` | written by `scripts/sync-spec.sh` from the spec repo | written by `scripts/sync-skill-spec.sh` from `spec/` at the pin |
| CLI `src/principles/spec/` | spec repo at latest `v*` | this repo's `spec/` at latest `spec-v*` |
| anc.dev footer, `sameAs`, `/coverage`, `/contribute`, `/changelog` | spec repo URLs | this repo's `spec/` URLs |
| Spec issues | spec repo templates | this repo's templates |

The spec author's flow after the fold:

1. A site PR edits `spec/principles/` and bumps `spec/VERSION` by the spec's tiers. The PR gate runs the frontmatter and date checks. The skill bundle is untouched because the pin has not moved.
2. A site release carries it to `main`, where preflight checks the version and `spec-release.yml` tags `spec-vX.Y.Z`.
3. The CLI re-vendors at that tag and releases an anc that grades it.
4. A site PR moves `src/data/anc/VERSION` and the pin to that version and refreshes the bundle with a skill bump. The deploy that ships it rotates keys and rescores, as a re-vendor does today.

### Assumptions

- A1. No anc.dev route is added for `spec/` files; the repository and the MCP tools are enough (Key Decisions).
- A2. Site `dev` reopens after #503 and #504 merge, before U1 starts. This plan's PRs wait for it.
- A3. The CLI ships a release after U5 within the window Brett is willing to keep the spec repo public. KTD16 holds U7 until then.
- A4. The spec repo's local checkout stays on the operator's machine after U7, until the follow-up Vale configs move (Deferred to Follow-Up Work).

### Risks & Dependencies

- **The pre-push prose gate may block PR1.** It lints each changed markdown file in full, and `spec/` arrives as new files.
  - The spec text passes the spec repo's own stack, and KTD13 gives `spec/**` that stack.
  - A finding on byte-copied spec text gets a vocabulary entry, not a text edit. A refusal that remains stops the push for a report.
  - Both repos set markdownlint MD013 to 120, so the wrap hook leaves the copied bytes alone.
- **Staging bundle links answer 404 until U4.** `reading-the-spec.md` names `spec-v0.8.0`, which appears only when the fold reaches `main` (KTD8). From then on, the bundle names the pin's tag, which always exists. Accepted.
- **Spec releases now ride site releases.** A spec version reaches `main`, and gets its tag, only through a site `release/*` PR, so it cannot ship while site `dev` holds work that cannot be released. `RELEASES.md` § Spec releases records this, with § Skill releases as the precedent.
- **The owner's `gh` follows the rename.** See KTD11. U5's verification and U7's precondition guard against it.
- **Dependency: site `dev` is frozen** until #503 and #504 merge (A2).
- **Dependency: the sibling plan** serves the skill from anc.dev alone and deletes `brettdavies/agentnative-skill`. Both plans touch `skill/agent-native-cli/` and `src/build/shell.mjs`. Coordination records who owns each overlap.

### System-Wide Impact

- **Agents through MCP:** `get_spec_section('readme')` returns the canonical spec README (KTD9). Slugs and the other sections are unchanged, and `spec_version` stays `0.8.0` through the fold.
- **Stored data:** nothing moves (KTD4). Scorecard `spec_version` fields, badge labels and cache keys keep `0.8.0`.
- **Contributors:** spec changes become site PRs. They follow `spec/CONTRIBUTING.md` and the site's branch, review and release flow. Every site merge already waits on Brett's approval, so the standard changes only on his go.
- **Other primes:**
  - agentnative-spec-prime retires after U7 (U9).
  - agentnative-cli-prime's flag-capability plan changes its spec units and U10 (KTD15).

---

## Implementation Units

### PR1: The spec becomes canonical in agentnative-site (site slot)

Waits on: nothing in this plan, but the PR cannot start until two conditions hold. Site `dev` must have reopened (A2), and agentnative-spec-prime must have answered the freeze with a gate that holds (KTD15).

### U1. Import the spec into `spec/` and read it there

- **Goal:** `spec/` holds the spec at its latest tag, and every site reader of spec text reads it.
- **Requirements:** R1, R2, R4, R10; KTD1 to KTD4, KTD8, KTD9, KTD15.
- **Dependencies:** none.
- **Files:**
  - Create: `spec/README.md`, `spec/VERSION`, `spec/CHANGELOG.md`, `spec/LICENSE`, `spec/CONTRIBUTING.md`, `spec/PRODUCT.md`, `spec/principles/*.md`, `spec/docs/badge.md`, `spec/docs/decisions/p1-behavioral-must.md`, `scripts/sync-skill-spec.sh`
  - Modify: `src/build/11-mcp-catalog.mjs`, `src/worker/mcp/tools/spec.ts` (comment only), `scripts/check-banned-fonts.sh`, `.markdownlint-cli2.yaml`, `skill/agent-native-cli/spec/**` (regenerated), `skill/agent-native-cli/spec/README.md`
  - Delete: `src/data/spec/README.md`, `src/data/spec/CHANGELOG.md`, `src/data/spec/principles/`, `scripts/sync-spec.sh` (`src/data/spec/VERSION` stays as the pin)
  - Test: `tests/skill-spec-copy.test.ts`, `tests/build-mcp-catalog.test.ts`, `tests/spec-version-gen.test.ts`, `tests/regression.test.ts`, `tests/helpers/funnel-path-guard.ts`
- **Approach:**
  1. Confirm the freeze gate (KTD15), and record in the PR body the spec tag and SHA the files come from.
  2. Copy the KTD2 file set from the tag with `git show`, not an editor, so no hook rewraps a line. Confirm that `diff -r` against the tag is empty for `principles/`, `VERSION` and `CHANGELOG.md`.
  3. Edit the non-contract files for the new home:
     - `spec/README.md`: in-repo paths; this repo's issue templates, which U2 creates; `RELEASES.md` § Spec releases, which U3 creates, in place of `RELEASES.md` and `docs/syncs.md`; and the licence carve-out.
     - `spec/CONTRIBUTING.md`: the same link changes, plus a rewritten coupled-release protocol that names this repo and the pin flow.
     - `spec/PRODUCT.md`: `BRAND.md` becomes `../BRAND.md`.
     - `spec/principles/AGENTS.md`: `../AGENTS.md` becomes the site root `AGENTS.md`, and the changelog line follows KTD7.
     - `spec/docs/badge.md`: its coupled-release link follows the rewritten protocol.
  4. Run `lychee --offline --include-fragments spec/` and fix every relative link that does not resolve, in non-contract files only.
  5. Point the MCP catalog allowlist (KTD9) and the lint exclusions at `spec/`. `SPEC_VERSION` keeps reading `src/data/spec/VERSION`.
  6. Add the version invariant test (KTD4) to `tests/spec-version-gen.test.ts`.
  7. Write `scripts/sync-skill-spec.sh` (KTD8), delete `scripts/sync-spec.sh` and the moved files, and regenerate the bundle copy. Edit the bundle's `spec/README.md` so it describes a copy of this repo's `spec/` at the pinned version.
- **Patterns to follow:**
  - `scripts/sync-coverage-matrix.sh` for a local copy script.
  - The `--help` header of the deleted `scripts/sync-spec.sh`.
  - `tests/skill-spec-copy.test.ts` as it stands.
- **Test scenarios:**
  - `SPEC_VERSION` equals the trimmed `src/data/spec/VERSION`, and `SITE_SPEC_VERSION <= SPEC_VERSION <= spec/VERSION` holds.
  - The invariant test fails on fixtures where the pin exceeds `spec/VERSION` and where `SITE_SPEC_VERSION` exceeds the pin.
  - The catalog's spec sections are exactly the allowlist. `principles/AGENTS.md`, `CONTRIBUTING.md`, `PRODUCT.md` and `docs/` add no section.
  - The catalog's `readme` body equals `spec/README.md`, its `changelog` body equals `spec/CHANGELOG.md`, and its `spec_version` equals `spec/VERSION`.
  - `skill/agent-native-cli/spec/` holds the same `VERSION`, `CHANGELOG.md` and principle file names and bytes as `spec/`.
  - Every absolute link in `reading-the-spec.md` names `blob/spec-v<pin>/spec/`, and none names `brettdavies/agentnative/`.
  - `scripts/sync-skill-spec.sh` run twice leaves no `git diff`.
  - The script exits non-zero with a named reason when `spec/VERSION` differs from the pin, and when `spec/README.md` has no "Reading the spec" section.
- **Verification:**
  - `bun run build` then `bun test` pass.
  - `rg 'src/data/spec/(principles|CHANGELOG|README)|sync-spec\.sh'` finds only intended mentions outside `docs/`.
  - The PR body records the copied tag and SHA, and the empty `diff -r`.

### U2. Point every link and route at the new home

- **Goal:** nothing in this repo or on anc.dev sends a reader to the spec repo, and spec issues have a home here.
- **Requirements:** R8, R9, R10; KTD7, KTD12, KTD14.
- **Dependencies:** U1.
- **Files:**
  - Create: `.github/ISSUE_TEMPLATE/pressure-test.yml`, `.github/ISSUE_TEMPLATE/spec-question.yml`, `.github/ISSUE_TEMPLATE/grading-finding.yml`
  - Modify:
    - Built pages: `src/build/shell.mjs` (`SOURCE_REPOS`, which feeds the footer and the JSON-LD `sameAs`), `src/build/coverage.mjs` (its links and the header comment that names the matrix's source).
    - Content: `content/contribute.md`, `content/changelog.md`, `content/principles/README.md`.
    - Issue routing: `.github/ISSUE_TEMPLATE/{config.yml,00-blank.yml,site-bug.yml,web-audit-bug.yml}`.
    - Repo docs: `README.md` (links and the licence carve-out), `CONTRIBUTING.md`, `PRODUCT.md`, `AGENTS.md` (§ Authoritative scope and the cross-repo table), `CONCEPTS.md`, `RELEASES.md` (§ Prose scrubbing pointer), `RELEASES-PREFLIGHT.md`, `scripts/SYNCS.md`, `BRAND.md` (header).
    - Vale rules: `styles/brand/*.yml` and `styles/brand/README.md` (`link:` fields).
    - Skill: `skill/agent-native-cli/SKILL.md`, `skill/agent-native-cli/getting-started.md`, `skill/PRODUCT.md`, `skill/agent-native-cli/VERSION`.
  - Delete: `scripts/sync-prose-tooling.sh`
  - Test: the footer test in `tests/build.test.ts`, `tests/skill-spec-copy.test.ts` (the link assertion), and the skill package tests that pin the archive digest
- **Approach:**
  1. The footer `spec` link and the `sameAs` entry become `https://github.com/brettdavies/agentnative-site/tree/main/spec`, matching the tree URL the `skill` entry already uses.
  2. `/contribute`'s Spec section links:
     - this repo's three templates;
     - `spec/CONTRIBUTING.md`;
     - `spec/principles/AGENTS.md#pressure-test-protocol`;
     - the root `BRAND.md`;
     - `spec/CHANGELOG.md`.

     `/changelog` and `/coverage` name `spec/`.
  3. Port the three templates (KTD12), and rewrite every routing line that names the spec repo.
  4. Rewrite `AGENTS.md` § Authoritative scope so that `spec/` is the source and `src/data/spec/VERSION` is the pin. Drop the vault path and the spec repo row of the cross-repo table. Update `CONCEPTS.md` and `RELEASES-PREFLIGHT.md` to the KTD4 version model.
  5. Bump `skill/agent-native-cli/VERSION` once (patch) for U1's and U2's bundle changes, per `RELEASES.md` § Skill releases (O4, O5).
  6. Retire `scripts/sync-prose-tooling.sh`, and repoint `BRAND.md` and the Vale `link:` fields (KTD14).
  7. Run `bun run head-dates` if a page title or description changed.
- **Patterns to follow:**
  - `SKILL_SOURCE_URL` in `src/build/shell.mjs`.
  - The routing footer of `.github/ISSUE_TEMPLATE/site-bug.yml`.
  - `RELEASES.md` § Skill releases for the bump.
- **Test scenarios:**
  - The built homepage HTML carries the footer `spec` link to `agentnative-site/tree/main/spec`, and its JSON-LD `sameAs` carries no spec-repo URL.
  - `rg 'github\.com[/:]brettdavies/agentnative([^-a-zA-Z]|$)'` finds nothing outside `spec/CHANGELOG.md`, the bundle's copy of it, `docs/plans/`, `docs/brainstorms/` and `docs/research/`. The same search over `dist/` finds nothing outside the served copies of that changelog.
  - The `/contribute` markdown twin and `llms-full.txt` link the three new templates by `agentnative-site/issues/new?template=`.
  - `skill.json`'s `version` equals the bumped `skill/agent-native-cli/VERSION`, and the archive digest test passes for the new bytes.
- **Verification:**
  - The built `dist/` and the skill archive carry no spec-repo link outside the imported changelog.
  - Each new issue template loads as YAML with the fields GitHub's form schema requires, and each label it names exists or is created.
  - The footer and `/contribute` render correctly in light and dark themes on `bun run dev`.

### U3. Spec release workflow and the spec's checks

- **Goal:** a spec version bump on `main` produces its tag and release, and spec edits meet the spec's checks before they merge or ship.
- **Requirements:** R3, R4, R5; KTD5, KTD6, KTD7, KTD13.
- **Dependencies:** U1.
- **Files:**
  - Create: `.github/workflows/spec-release.yml`, `scripts/spec/validate-principles.mjs`, `scripts/spec/test-validate-principles.mjs`, `scripts/spec/__fixtures__/**`, `scripts/spec/check-last-revised.mjs`, `scripts/spec/test-check-last-revised.mjs`, `styles/spec/*`, `tests/spec-principles.test.ts`
  - Modify: `.github/workflows/ci.yml` (one step), `scripts/release/preflight.sh` (spec version gate), `RELEASES-PREFLIGHT.md` (the gate's reasons), `.vale.ini`, `scripts/prose-check.sh`, `RELEASES.md` (new § Spec releases)
- **Approach:**
  1. Port `publish.yml` as KTD6 states, naming its concurrency group per `scripts/check-workflow-concurrency.sh`.
  2. Port the two checkers with their tests and fixtures, changing only the principles path. `tests/spec-principles.test.ts` runs the validator over `spec/principles/`, runs both test scripts, and checks the changelog heading for `spec/VERSION`.
  3. Add the `ci.yml` step that runs `check-last-revised.mjs` against `origin/<base>`.
  4. Add the preflight spec version gate (KTD13), with its reasons added to `RELEASES-PREFLIGHT.md`'s closed set in that file's style.
  5. Port `styles/spec/` and add the `[spec/**]` Vale section (KTD13).
  6. Write `RELEASES.md` § Spec releases:
     - the bump tiers from `spec/CONTRIBUTING.md`;
     - how the version's `CHANGELOG` section is produced (per OQ3);
     - that the release preflight gates the bump;
     - how the tag appears and how to re-cut it with `workflow_dispatch`;
     - the pin advance (KTD4) and the bundle refresh that follows it;
     - reconciling `content/principles/` and `content/principles/VERSION`;
     - the coupling of spec releases to site releases.
- **Execution note:** port by copying and adjusting paths. The workflow's real proof is AE1 at U4, since a dispatch from a branch is refused by design.
- **Patterns to follow:**
  - `spec:.github/workflows/publish.yml` and `spec:.github/workflows/check-last-revised.yml`.
  - `spec:scripts/check-release-version.sh` for the preflight gate.
  - The step style of `.github/workflows/ci.yml`, and the existing gate functions in `scripts/release/preflight.sh`.
- **Test scenarios:**
  - The validator passes on `spec/principles/` as copied.
  - Each ported fixture fails the validator: bad applicability, duplicate ID, level mismatch, conditional missing an antecedent, compound antecedent.
  - `check-last-revised.mjs` fails a fixture whose frontmatter `requirements` change keeps the old date, and passes a change to body prose only.
  - The changelog-heading check fails when `spec/VERSION` names a version with no `## [X.Y.Z]` heading.
  - The preflight gate refuses a scratch tree whose `spec/principles/p3-*.md` differs from `origin/main` while `spec/VERSION` does not (AE2). It also refuses a `spec/VERSION` lower than `origin/main`'s.
  - `actionlint` and `scripts/check-workflow-concurrency.sh` pass on `spec-release.yml`.
  - `spec.RFCKeywords` fires on a lowercase "must" in a scratch file under `spec/` when `scripts/prose-check.sh` runs.
- **Verification:**
  - `bun test` runs `tests/spec-principles.test.ts`, and CI shows the new step on PR1.
  - `RELEASES.md` § Spec releases names the workflow, the gates, the pin advance and the re-cut command.

### PR2: Site release to main (agentnative-site-prime)

Waits on: PR1, because the release carries PR1's merged `dev`. This is a separate PR because `main` takes only `release/*` PRs (`RELEASES.md`).

### U4. Release the fold and confirm the first spec tag

- **Goal:** anc.dev and this repo's `main` carry `spec/`, `spec-v0.8.0` exists, and the `spec/` freeze lifts.
- **Requirements:** R4, R5, R8 (served surfaces).
- **Dependencies:** U1, U2, U3.
- **Files:** none beyond the release PR that `RELEASES.md` defines.
- **Approach:**
  1. Cut the site release per `RELEASES.md`, with Brett's merge approval per this repo's norm.
  2. After merge, watch `spec-release.yml` and the deploy until both are green.
  3. Tag the site stamp and back-port as usual.
  4. Tell agentnative-spec-prime, agentnative-cli-prime and Brett that `spec/` is open for spec PRs.
- **Test expectation:** none, because this unit runs a release. Its checks are the verification below.
- **Verification:**
  - AE1 holds: `spec-v0.8.0` exists and is reachable from `origin/main`; `GET repos/brettdavies/agentnative-site/git/matching-refs/tags/spec-v` lists it; its Release is not marked latest; and the "Latest" release is the new site stamp.
  - A GET sweep finds no `github.com/brettdavies/agentnative"` or `github.com/brettdavies/agentnative/` link. It covers:
    - every page in `https://anc.dev/sitemap.xml` that is not a `/score/`, `/web/` or `/fix/` page;
    - `/llms.txt`, `/llms-full.txt` and `/skill.json`;
    - one `/score/` page and one `/fix/` page.
  - `https://anc.dev/skill.json` names the bumped skill version, and the archive it names downloads with the recorded digest.

### PR3: The CLI vendors from agentnative-site (agentnative-cli-prime)

Waits on: PR2, because U5's default resolution and its verification need `spec-v0.8.0` on this repo's `main`. This is a separate PR because it lives in another repo.

### U5. Point the CLI's spec vendor and routing at this repo

- **Goal:** the CLI vendors the spec from this repo and sends spec issues here.
- **Requirements:** R6, R7; KTD10, KTD12, KTD15, KTD16.
- **Dependencies:** U4.
- **Files:**
  - Modify:
    - The vendor and its docs: `cli:scripts/sync-spec.sh`, `cli:src/principles/spec/README.md`, `cli:scripts/SYNCS.md`.
    - Release docs: `cli:RELEASES-PREFLIGHT.md`, `cli:RELEASES-RATIONALE.md` (§ Spec-vendor pipeline).
    - Repo docs and brand files: `cli:CONTRIBUTING.md`, `cli:README.md`, `cli:PRODUCT.md`, `cli:BRAND.md`, `cli:styles/brand/*.yml`, `cli:styles/brand/README.md`.
    - Issue routing: `cli:.github/ISSUE_TEMPLATE/{config.yml,00-blank.yml,false-positive.yml,feature-request.yml,scoring-bug.yml,add-tool-to-registry.yml}`.
    - `cli:src/scorecard/mod.rs` (doc comments that name a spec-repo path).
    - The flag-capability plan, `cli:docs/plans/2026-12-10-2218-feat-flag-capability-detection-plan.md`, per KTD15.
  - Test: the CLI's existing `build.rs` and parser tests (`cli:tests/build_parser.rs`)
- **Approach:**
  1. Change the script's source per KTD10. Point `SPEC_ROOT`'s default at a site checkout, keep the env var names, and change the `--ref` examples to `spec-v*` tags.
  2. Run it with no arguments, and record the resolved tag and SHA in the PR body.
  3. Confirm `git status src/principles/spec/` is clean apart from the CLI-authored `README.md`. With no vendored byte changed, `build.rs`'s outputs cannot change.
  4. Repoint every link and routing line, and reword the preflight item (KTD10). `RELEASES-RATIONALE.md` claims a spec-fixture-drift workflow that does not exist; replace that claim with the checklist gate.
  5. Ship U5 in the CLI's next release. KTD16 makes that release U7's precondition.
- **Test scenarios:**
  - The sync with no arguments resolves `spec-v0.8.0` from `brettdavies/agentnative-site`, not a `v0.0.*` site stamp (AE3).
  - The sync with `--ref dev` resolves this repo's `dev` and prints its short SHA.
  - With `gh` failing, the sync falls back to the local site checkout and reads the `spec/` paths through `git show`.
- **Verification:**
  - `rg 'github\.com[/:]brettdavies/agentnative([^-a-zA-Z]|$)|brettdavies/agentnative\.git'` finds nothing in the CLI repo outside `docs/` and `src/principles/spec/CHANGELOG.md`. The same holds on the CLI's `main` after its release.
  - `cargo build` and the CLI's test suite pass.

### PR4: Spec repo deprecation notice (agentnative-spec-prime)

Waits on: PR2, because the notice links `spec/` on this repo's `main`. This is a separate PR because it lives in another repo.

### U6. Mark the spec repo deprecated and fix its public routing

- **Goal:** anyone who reaches the spec repo before it goes private is sent to `spec/` here. Its routing no longer names the skill repo, and nothing in it publishes.
- **Requirements:** R11; KTD15.
- **Dependencies:** U4.
- **Files:** `spec:README.md`, `spec:AGENTS.md`, `spec:.github/ISSUE_TEMPLATE/config.yml`, `spec:.github/ISSUE_TEMPLATE/00-blank.yml`, `spec:docs/syncs.md`, `spec:RELEASES.md`, `spec:docs/architecture/voice-enforcement.md` (dev only)
- **Approach:**
  1. Open `README.md` and `AGENTS.md` with a present-tense deprecation notice: the standard lives at `https://github.com/brettdavies/agentnative-site/tree/main/spec`, and this repository takes no changes.
  2. Point every issue template contact link at this repo's templates (KTD12).
  3. Remove each O2 mention of `brettdavies/agentnative-skill`: `README.md` lines 20, 136 and 178; `docs/syncs.md`; `docs/architecture/voice-enforcement.md` lines 253 to 259; `RELEASES.md` line 451.
  4. Land it on spec `main` through the spec repo's own release flow, with no `VERSION` or principle change, so no tag is cut.
  5. Disable `publish.yml` with `gh workflow disable`, so a stray push cannot tag or dispatch.
- **Test expectation:** none, because this is a docs and routing change. The spec repo's own pre-push gate applies.
- **Verification:**
  - On spec `main`, `README.md` opens with the notice.
  - `rg agentnative-skill` over `README.md`, `.github/`, `docs/syncs.md` and `RELEASES.md` finds nothing.
  - `gh workflow view publish.yml` reads disabled, and no publish run created a tag.

### Operator action O1: Retire the spec repo (Brett)

Waits on two things: PR3's CLI release on the CLI's `main` (KTD16), and PR4 on spec `main`. This action is separate because only Brett's account can edit the profile README under its single-commit policy and change a repo's name and visibility. The brief also requires his explicit go at execution time.

### U7. Rename the spec repo and make it private

- **Goal:** `brettdavies/agentnative` is private under its new name, with its history intact.
- **Requirements:** R12; KTD11, KTD16.
- **Dependencies:** U4, U5 (released), U6.
- **Files:** none in these repos.
- **Approach:**
  1. A site slot runs the precondition sweep and sends the result to agentnative-site-prime. The sweep covers:
     - U2's and U5's link searches on the `main` branch of both repos;
     - U4's anc.dev GET sweep;
     - the CLI's `main` `scripts/sync-spec.sh` naming `brettdavies/agentnative-site`;
     - `brettdavies/brettdavies` `README.md`;
     - zero open spec issues and PRs.
  2. agentnative-site-prime asks Brett for the go, with OQ1 and OQ2 answered. The request lists what answers 404 afterwards and cannot be edited:
     - published crate READMEs;
     - skill bundles 0.7.2 and older;
     - the spec repo's GitHub Releases and changelog links;
     - search caches;
     - the 3 stars, which going private removes.
  3. Brett points the profile README's `spec` link at `https://github.com/brettdavies/agentnative-site/tree/main/spec`.
  4. Brett renames the repo to the OQ1 name, sets it private, and archives it if OQ2 says so.
- **Test expectation:** none, because these are account actions.
- **Verification:**
  - With Brett's auth, `gh repo view brettdavies/<new name> --json visibility,isArchived` reads `PRIVATE`, and the archived flag matches OQ2.
  - An unauthenticated `curl -sI https://github.com/brettdavies/agentnative` answers 404 (AE4).

### PR5: Solutions docs refresh (site slot, only if this plan lands after the sibling skill plan)

Waits on: U7, because the docs describe the state after retirement. This is a separate change because the docs live in the solutions repo and publish through `sd-commit-doc`.

### U8. Refresh the solutions docs for the new version model

- **Goal:** the shared learnings describe one spec home, the graded pin and two consumers.
- **Requirements:** O6 (Coordination).
- **Dependencies:** U7, plus the sibling plan's final unit when that plan lands first.
- **Files:** `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`, `docs/solutions/best-practices/test-fixture-repos-2026-05-19.md`, `docs/solutions/documentation-gaps/skill-prose-scorecard-schema-version-drifts-across-anc-releases.md`, `docs/solutions/best-practices/cross-repo-artifact-consumption-static-sites-2026-04-21.md`, `docs/solutions/best-practices/sot-contract-for-spec-repos-with-downstream-consumers-2026-04-22.md`
- **Approach:**
  1. When this plan lands last, run `/compound-engineering:ce-compound mode:refresh mode:non-interactive` over the agentnative cross-repo docs, with the version model of KTD4 as the main change.
  2. Publish through `sd-commit-doc`.
  3. When the sibling plan lands last instead, its final unit runs this refresh and U8 is skipped.
- **Test expectation:** none, because this is documentation.
- **Verification:** no listed doc describes the spec repo as live, and none names `src/data/spec/` as anything but the pin.

### Operator action O2: Retire the spec prime and local state (Brett, with agentnative-site-prime)

Waits on: U7. This is separate because it changes the operator's machine configuration, which lives outside these repos.

### U9. Retire agentnative-spec-prime

- **Goal:** no session or slot treats the spec repo as live.
- **Requirements:** R12 (aftermath).
- **Dependencies:** U7.
- **Files:** none in these repos.
- **Approach:**
  1. Stop agentnative-spec-prime. Remove its entry from the agent-slot primes list, and remove the shell allow rule that names the spec checkout's `check-last-revised.mjs`.
  2. Keep the spec repo's local checkout until the Vale configs in Deferred to Follow-Up Work move (A4). Settle any local branch that KTD15's freeze left in place.
  3. Update the memory notes that describe the three-repo topology.
  4. Before revoking the fine-grained token behind the spec repo's `CI_RELEASE_TOKEN` secret, check whether anything else uses it. Then delete the secret.
- **Test expectation:** none, because this is operator housekeeping.
- **Verification:** `agent-slot repos --output json` lists no spec prime.

---

## Coordination

The sibling plan (the skill served from anc.dev, slot agentnative-site/2) overlaps this one. agentnative-site-prime assigned each overlap:

| ID | Overlap | Owner | Where |
| --- | --- | --- | --- |
| O1 | `p8` names the `agentnative-skill` repo's `bin/check-update` | this plan | KTD15: rides the first post-fold spec PR, because a principle prose edit is a PATCH and the fold is copy-only (KTD3). It names a repo, so nothing breaks while it waits. |
| O2 | Spec repo routing names `agentnative-skill` | this plan | U6, on spec `main` after U4 and before U7 |
| O3 | `BRAND.md` lists the skill channel | this plan | KTD14. The source moves to this repo's `BRAND.md`, which already drops it. `brettdavies/agent-skills` follows on its next sync (Deferred to Follow-Up Work). |
| O4 | Bundle links to the spec repo | this plan | U2, with the one skill bump |
| O5 | Changes to the bundle's `spec/` bytes need a skill bump | this plan | U1 and U2, with one bump in U2 |
| O6 | Solutions docs describe the old repo model | whichever plan lands last | U8 |

Both plans touch `skill/agent-native-cli/` and `src/build/shell.mjs`. agentnative-site-prime sequences the two PRs. The PR that lands second rebases, and if both change bundle bytes, it moves `skill/agent-native-cli/VERSION` above the first PR's bump.

---

## Verification Contract

| Gate | Command or check | Applies to |
| --- | --- | --- |
| Site build before tests | `bun run build`, then `bun test` | U1, U2, U3 |
| Site lint and types | `bun run lint`, `bun run typecheck`, `bash scripts/check-workflow-concurrency.sh` | U1, U2, U3 |
| Worker bundle | `bun x wrangler deploy --dry-run` | U1 |
| Copy-only import | `diff -r` against the spec tag on `principles/`, `VERSION`, `CHANGELOG.md` | U1 |
| Moved links | `lychee --offline --include-fragments spec/` | U1 |
| Prose gate | `scripts/prose-check.sh --changed-only` before pushing markdown | U1, U2, U3 |
| Browser check | footer and `/contribute` in light and dark themes on `bun run dev` | U2 |
| Release gates | `scripts/release/preflight.sh` per `RELEASES.md`, including the spec version gate | U4 |
| Spec tag | the AE1 checks | U4 |
| Served surfaces | U4's anc.dev GET sweep | U4, U7 |
| CLI | `cargo build`, the CLI's test suite, and a clean `src/principles/spec/` after re-vendor | U5 |
| Link sweep | the U2 and U5 `rg` patterns on each repo's `main`, plus the profile README | U7 |

Reviews follow the brief and each repo's rules:

- PR1 runs `ce-code-review` and `/devex-review`, because it adds a script, a workflow, a preflight gate and issue templates.
- PR1 also runs `/cso`, because `spec-release.yml` pushes tags with a write token.
- PR3 and PR4 follow their own repos' rules.

---

## Definition of Done

- Every R-ID holds, with AE1 to AE4 observed rather than inferred.
- `spec/` is the only place anyone edits the spec. `src/data/spec/` holds only the pin, and the site's `scripts/sync-spec.sh` and `scripts/sync-prose-tooling.sh` are gone.
- `spec-v0.8.0` exists and matches `v0.8.0` on the contract paths. The CLI on `main` vendors from it, and the spec repo is private under its new name.
- Each PR's body records the reviews it ran and their verdicts. Plan-level progress is logged in the Review log.
- No abandoned approach, scratch script or stray fixture remains in any diff.

---

## Open Questions

- OQ1. **What should the renamed private repo be called?** Blocks U7; Brett decides.
  - Options: `agentnative-spec-archive`, `agentnative-spec`, `agentnative-spec-retired`.
  - Recommendation: `agentnative-spec-archive`. It says the repo is not canonical, and it keeps the `agentnative-spec` stem that every doc already uses for this repo.
- OQ2. **Should the renamed repo be archived, and should a public placeholder go up at the old name?** Blocks U7; Brett decides.
  - Recommendation: archive it, and create no placeholder.
  - Archiving makes the repo read-only and stops its workflows and Dependabot.
  - A placeholder at `brettdavies/agentnative` would end GitHub's redirect for the owner too (KTD11), and it would be a new public repo to maintain. Deep links into the spec repo would still answer 404.
- OQ3. **How are `spec/CHANGELOG.md` sections written after the fold?** Blocks the first post-fold spec bump and U3's § Spec releases text, but not U1, U2 or U4; Brett decides.
  - **Option A, generated:** the canonical `scripts/generate-changelog.py` gains a member declared by path and tag prefix (`spec/`, `spec-v`, `spec/CHANGELOG.md`) as well as by Cargo metadata. The bump PR then runs it over the `spec`-scoped PRs since the last `spec-v` tag. This needs a canon change in `brettdavies/agent-skills` first.
  - **Option B, written in the bump PR:** the author compiles the section from the `spec`-scoped `## Changelog` entries of the PRs since the last tag. This is a stated exception to "never edit CHANGELOG.md by hand", limited to `spec/CHANGELOG.md`.
  - Recommendation: A. It keeps the no-hand-edit rule without an exception, and the generator already scopes members by path and tag prefix. B fits only if a canon change is unwelcome; spec releases are infrequent (nine in eight months).

---

## Review log

- 2026-12-12: plan written on branch `docs/plan-spec-fold`.
- 2026-12-12: `/plan-devex-review` round 1 started on 675657b.
