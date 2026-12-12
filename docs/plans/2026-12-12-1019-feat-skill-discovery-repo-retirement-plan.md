---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: ce-plan-bootstrap
title: "The agent-native-cli skill served from anc.dev alone under the Agent Skills Discovery draft, and the agentnative-skill repo deleted - Plan"
type: feat
date: 2026-12-12
topic: skill-discovery-repo-retirement
---

# The agent-native-cli skill served from anc.dev alone under the Agent Skills Discovery draft, and the agentnative-skill repo deleted - Plan

## Goal Capsule

- **Objective:** an agent or person who discovers, installs, or updates the `agent-native-cli` skill, or any other skill anc.dev lists, gets it from anc.dev in the shape Cloudflare's Agent Skills Discovery draft v0.2.0 defines, and nothing they can reach depends on `brettdavies/agentnative-skill` once that repo is deleted.
- **Means:** one site PR makes every entry of `/.well-known/agent-skills/index.json` conform to the draft (KTD1 to KTD4) and carries the repo's last release notes into `skill/CHANGELOG.md` (KTD6). The other repos drop their links. The skill repo's history is backed up locally (KTD7), a read-only gate confirms nothing still depends on the repo (U7), and Brett deletes it (KTD8).
- **Authority:** Requirements win on behavior, KTDs on mechanism, and units override neither. Brett's directives of 2026-12-12 ("bring the skill onto the website following CF draft rfc", "skill repo to be deleted") bind; KD1 and KD2 record them. The plan `docs/plans/2026-11-14-0717-feat-hosted-skill-package-plan.md` (the hosted-package plan) holds the decisions the served package rests on; this plan changes none of them except its OD4 answer, archive, which KD1 replaces with deletion.
- **Execution profile:**
  - One site PR (U1 to U4) from a `feat/` branch cut from `dev`, squash-merged to `dev`, released to production through `RELEASES.md` § Releasing dev to main.
  - One-way handoffs to other repos' primes (U5, U10), one backup run by agentnative-skill-prime (U6), one read-only gate (U7), Brett's deletion (U8), and a conditional solutions refresh (U11).
  - No CLI change and no skill package change: no byte under `skill/agent-native-cli/` changes, so the skill `VERSION` stays where it is (R5).
- **Stop conditions:**
  - A unit would change a byte under `skill/agent-native-cli/`: stop and report. That edit belongs to the spec-fold plan or to a skill release of its own.
  - The pre-deletion gate (U7) fails any check: stop, report the failing check, and do not ask Brett for the deletion go.
  - Brett has not given an explicit go for U8 in the session that runs it: stop. An earlier go, a go relayed for another unit, or a go for "the plan" is not a go for U8.
  - Brett answers Q1, Q2, or Q3 differently from the recommendation: re-plan the affected units before building (§ Owner decisions).
  - Production and staging stay read-only for every planning session; a building slot follows its own brief.
- **Who finishes:**
  - A site slot builds U1 to U4 and runs the PR's reviews; Brett approves the merge.
  - The coordinating session (agentnative-site-prime) sends the one-way handoffs, launches the U7 gate slot, and relays the deletion question to Brett.
  - Brett runs U8 and gives the go for U10's local deletions.

---

## Product Contract

### Summary

anc.dev already serves the `agent-native-cli` skill as one hosted package, and its archive entry in the discovery index meets the draft. The other 69 index entries (`anc-mcp` and 68 web-audit fix skills) point at page twins that are not valid `SKILL.md` files, so this plan gives each a dedicated `SKILL.md` under `/.well-known/agent-skills/<name>/` and adds a release gate that checks every digest. It then removes every link to `brettdavies/agentnative-skill` that Brett controls, backs up the repo's history, checks that nothing still depends on it, and deletes it on Brett's go.

### Problem Frame

The hosted-package plan moved the skill into this repo, built the archive and record, shipped `anc` 0.8.0's download install, released a bridge `v0.7.1` in the skill repo whose `SKILL.md` tells every git checkout the skill moved, and archived the repo on 2026-12-10. Two things remain.

The index does not fully meet the draft. Evidence gathered 2026-12-12 from the local build and plain GETs to anc.dev:

| Gap | Draft text | What is served |
| --- | --- | --- |
| G1 | § Skill Directory Contents: `SKILL.md` "MUST contain YAML frontmatter with `name` and `description`". The Agent Skills spec allows only `name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`. | The 69 `skill-md` entries name `/mcp-skill.md` and `/fix/<id>.md`, page twins whose frontmatter is `title`, `description`, `url`, `dateModified`. The reference validator (`skills-ref validate`, agentskills/agentskills at 83021e2) rejects `anc-mcp`: no `name`, and `dateModified`, `title`, `url` are unexpected. |
| G2 | § Skill entry fields: `description` "SHOULD match the `description` field in the skill's `SKILL.md` frontmatter". | `anc-mcp`'s index description ("Connect to anc.dev's Model Context Protocol server...") differs from its file's ("anc.dev exposes the agent-native CLI standard catalog..."). The fix skills match. |
| G3 | § HTTP Considerations: servers SHOULD include CORS headers when skills are meant for browser clients. | The index, archive, and `VERSION` pointer carry `Access-Control-Allow-Origin: *`; `/mcp-skill.md` and `/fix/*.md` carry none. |
| G4 | The draft lives at `https://github.com/cloudflare/agent-skills-discovery-rfc`. | The served fix skill `/fix/agent-skills.md` (from `src/data/web-audit/remediation.yaml`) links `https://github.com/cloudflare/agent-skills-discovery`, which returns 404. |
| G5 | § Integrity: clients MUST NOT use content whose digest does not match. | Release gates check only the package entry's digest (`scripts/release/postflight.sh` `gate_purge`). A release that changes a fix skill can leave the edge holding an index and an artifact that disagree, and no gate sees it. |

Conformant today, checked live: the index's `$schema` (`https://schemas.agentskills.io/discovery/0.2.0/schema.json`), every entry's name rules and description length (the package's is 1,007 characters), the package archive (root `SKILL.md`, no wrapper directory, no `..`, no links, digest equal to the served bytes, `application/gzip`, CORS, immutable cache), `application/json` on the index, HEAD on every route (`serveSite` in `src/worker/index.ts`), and 404 for an unknown archive version (`tests/worker.test.ts`).

The skill repo still exists. It is archived but public and cloneable: 222 clones from 57 unique cloners in the 14 days to 2026-12-12. Deleting it breaks what still reads it, so the plan names each consumer, moves what can move, and states what the rest see (R10).

### Requirements

**Discovery conformance**

- R1. Every entry in `/.well-known/agent-skills/index.json` names an artifact that meets the draft: a `skill-md` entry's `SKILL.md` has frontmatter holding only fields the Agent Skills spec allows, with `name` equal to the entry's `name` and `description` equal to the entry's `description`; an `archive` entry's archive holds `SKILL.md` at its root.
- R2. Every artifact the index names is served with `text/markdown` (a `SKILL.md`) or `application/gzip` (an archive), answers GET and HEAD, carries `Cache-Control` and `Access-Control-Allow-Origin: *`, and a missing one answers 404.
- R3. After every production release, each index entry's `digest` equals the SHA-256 of the bytes its `url` serves, and a release gate fails when one does not.
- R4. Served text that links the draft links `https://github.com/cloudflare/agent-skills-discovery-rfc`.
- R5. The `agent-native-cli` package is unchanged: the same archive bytes, record, version pointer, and index entry.

**Retirement of the skill repo**

- R6. Before deletion, no file Brett controls links to or reads from `brettdavies/agentnative-skill`, except change records (CHANGELOGs, plans, the vendored spec copies) and the files the spec-fold plan owns (§ Overlap with the spec-fold plan).
- R7. Every file only the skill repo holds is either carried into this repo or kept in the local backup, and the Appendix records which, with a reason.
- R8. The repo is deleted only after U7 passes, at the time Q1 sets, and on Brett's explicit go in the session that runs U8.
- R9. After deletion, the repo's local checkout, its prime session, and its registration on this machine are retired as Q3 sets.
- R10. Each consumer that cannot be changed is named with what it sees after deletion (§ Consumers after deletion), and anc.dev already gives each a working path.

### Key Decisions

- KD1. **Delete the repo, not leave it archived.** Brett's directive of 2026-12-12, replacing the hosted-package plan's OD4 (a). Challenged once with its cost: `anc` 0.4 to 0.7 `skill update` deletes an install before cloning, so after deletion it leaves no install, and git checkouts at skill 0.5.0 or older stop hearing about updates. The challenge does not change the decision; it sets the timing (Q1) and the gate (U7). GitHub can restore a deleted personal repo for 90 days when it has no forks, and this one has none. Governs R8, R10.
- KD2. **Conform every index entry, not only the package.** "Following CF draft rfc" covers the index as published; a client reading it meets all 70 entries. Recommended option (a) of Q2, pending Brett. Governs R1, R2, R3.
- KD3. **No CLI unit.** `anc` 0.8.0 reads `https://anc.dev/skill.json` (`src/skill_install/record.rs` in `brettdavies/agentnative-cli`); the CLI names the skill repo only in its CHANGELOG and its vendored spec copy, and a released `anc` cannot change. Governs R6, R10.

### Consumers after deletion

| Consumer | Reads today | After deletion | Path anc.dev gives it |
| --- | --- | --- | --- |
| `anc` 0.4 to 0.7, `skill install <host>` | `git clone` of the repo | The clone fails with no prompt (`GIT_TERMINAL_PROMPT=0`); nothing is written | `/skill`: below `anc` 0.8.0, use the manual install |
| `anc` 0.4 to 0.7, `skill update <host>` | Deletes the install directory, then clones | The install is gone and the clone fails | The same; the bundle's `references/update-check.md` already tells agents not to run `anc skill update` below 0.8.0 |
| A git checkout at skill 0.7.1 (the bridge) | `bin/check-update` reads `raw.githubusercontent.com/.../main/VERSION` | The read 404s and the check prints nothing; the moved notice in its `SKILL.md` stays | The notice names `anc skill update <host>` and `/skill` |
| A git checkout at skill 0.5.0 or older | The same raw `VERSION` read, which today prompts an update to the bridge | The prompt stops, so the checkout never learns the skill moved | None reaches it; Q1's wait is the only mitigation |
| `npx skills add brettdavies/agentnative-skill` installs, and the skills.sh listing `brettdavies/agentnative-skill/agent-native-cli` | The GitHub repo | Install and update fail; the listing points at a missing repo | `/skill` gives `npx skills add https://anc.dev --skill agent-native-cli` |
| GitHub topic pages, search results, a third-party note (`cast42/notes`) | Links | 404 | None needed |

### Scope Boundaries

- No change to the package, its record, its version pointer, or `bin/check-update` (R5). Moving `bin/check-update` under `scripts/`, where the draft says clients gate execution, was considered and not built: the draft's directory names are optional, and the path is a contract surface in `RELEASES.md` § The versioning contract, so moving it takes a major skill version for no conformance gain.
- No change to the web audit's `agent-skills` check, which grades presence of an index with a `skills` array. Grading `$schema`, `type`, `url`, and `digest` is a scoring change with its own rollout, not part of this plan.
- No edit to `src/data/web-audit/registry.yaml`, including its `agent-skills` hint text: the registry fingerprint covers that file, and a change sends every web scorecard down the rescore path.
- The page twins `/mcp-skill.md` and `/fix/<id>.md` keep their frontmatter, headers, and URLs; the new `SKILL.md` files are separate artifacts (KTD1).
- No edit to the hosted-package plan; this plan cites it.
- Not built: a scheduled check of the index outside releases. R3's gate runs on every release, and nothing changes the index between releases.

#### Deferred to Follow-Up Work

- The hosted-package plan's S4 (serve the skill over the MCP skills extension, SEP-2640) remains unbuilt and is not part of this plan.
- A skill repo name in the solutions corpus beyond the docs U11 names is refreshed when a session next touches it.

### Overlap with the spec-fold plan

The spec-fold plan (`docs/plans/2026-12-12-1020-refactor-spec-fold-plan.md`, branch `docs/plan-spec-fold`) folds `brettdavies/agentnative` into this repo. The coordinating session assigned these shared items:

- O1, spec-fold: the sentence in `principles/p8-discoverable-skill-bundle.md` that names "the `agentnative-skill` repo's `bin/check-update`". It is vendored into `src/data/spec/`, the bundle's `spec/`, and the CLI; changing it changes package bytes, so it rides a skill `VERSION` bump in that plan. It does not block deletion.
- O2, spec-fold: the spec repo's skill routing and links (`.github/ISSUE_TEMPLATE/config.yml`, `00-blank.yml`, `README.md`, `docs/syncs.md`, `docs/architecture/voice-enforcement.md`, `RELEASES.md`). Spec-fold U6, "Mark the spec repo deprecated and fix its public routing", removes them on spec `main` before spec-fold U7 makes the repo private. This plan's U7 checks that spec-fold U6 is on spec `main`, or that the spec repo is private.
- O3, spec-fold: `BRAND.md`'s source of truth lists `agentnative-skill` as a channel; the copy in `brettdavies/agent-skills` follows that repo's next sync.
- O4, spec-fold: the bundle's links to the spec repo (`SKILL.md`, `getting-started.md`, `spec/README.md`, `spec/reading-the-spec.md`), which a private spec repo breaks.
- O5, spec-fold: any byte the fold changes in the bundle's `spec/` needs a skill `VERSION` bump (`RELEASES.md` § Skill releases).
- O6, whichever plan executes last: one solutions refresh (U11 here, U8 in the spec-fold plan).

This plan changes no package byte, so the two plans never bump the skill `VERSION` against each other.

### Sources

- Agent Skills Discovery via Well-Known URIs, draft v0.2.0 (published 2026-01-17, updated 2026-03-12; last commit 2026-03-24): `https://github.com/cloudflare/agent-skills-discovery-rfc`.
- Agent Skills specification, frontmatter fields: `https://agentskills.io/specification`; reference validator `skills-ref`, `https://github.com/agentskills/agentskills` at commit 83021e2be457a9b6679148719c1f6074f0ad975e (`ALLOWED_FIELDS` in `skills-ref/src/skills_ref/validator.py`).
- Restoring a deleted repository (90 days, no fork network): `https://docs.github.com/en/repositories/creating-and-managing-repositories/restoring-a-deleted-repository`.
- `docs/plans/2026-11-14-0717-feat-hosted-skill-package-plan.md`: the package, record, release flow, and § Existing installs.
- `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`: the skill bundle's versioning and its couplings.
- `docs/solutions/logic-errors/preflight-install-smoke-that-clones-published-main-tests-the-previous-release.md`: the skill repo's release smoke, which goes away with it.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A dedicated `SKILL.md` per `skill-md` entry at `/.well-known/agent-skills/<name>/SKILL.md`.** Its frontmatter is `name` and `description` only; its body is the page twin's body without the page frontmatter. The index `url` and `digest` name it. This is the draft's conventional path, which its § Discovery Index note says may become the default `url` for `skill-md` entries. Rejected: adding `name` to the page twins, which still fails the validator on `title`, `url`, and `dateModified` and changes the page contract; and dropping the 69 entries, which loses skills agents find today (Q2 (b)).
- KTD2. **One description source per entry.** The index description and the `SKILL.md` description come from one value. For `anc-mcp` that value is the current index text, because it says when to use the skill, and the page's meta description stays as it is, so `src/data/head-dates.json` does not move. The fix skills already share one value (`src/build/15-web-audit-skills.mjs`).
- KTD3. **The new artifacts join the `/.well-known/agent-skills/` header family.** They take `text/markdown; charset=utf-8`, `Access-Control-Allow-Origin: *`, `X-Robots-Tag: noindex`, and one representation: no `Link rel=alternate`, no `X-Llms-Txt`, no `Accept` rewrite to HTML. The header table in `src/worker/headers.ts` documents the archive and pointer rows; the new row sits beside them.
- KTD4. **A five-minute edge lifetime for the index and the `SKILL.md` artifacts, and every digest checked at release.** Both get browser and edge lifetimes of 300 seconds, so after a deploy the edge converges without a manual purge; the archive keeps its immutable cache because its URL names its version. The postflight `purge` gate, which `all` already runs on every release, grows from the package entry to every index entry: it fetches each `url` from the environment's own origin and compares the SHA-256 with the `digest`. Rejected: a manual purge on every release, which a person can skip with nothing noticing (R3).
- KTD5. **Fix the draft link in `src/data/web-audit/remediation.yaml` only.** The remediation catalog is outside the registry fingerprint, so no rescore follows. `brettdavies/agentnative-cli` vendors the file at a pinned site commit (`scripts/sync-web-audit.sh`) and picks the change up at its next pin bump; its drift check compares against the pin, so its CI stays green.
- KTD6. **`skill/CHANGELOG.md` carries the repo's last release, and its links stop pointing at the repo.** The `[0.7.1] - 2026-12-10` entry from the skill repo's `CHANGELOG.md` goes in under a heading that names it as the `agentnative-skill` repository's release, because the hosted package also has a 0.7.1 with different bytes. Every link to `github.com/brettdavies/agentnative-skill` becomes plain text that keeps the PR number (`agentnative-skill #36`). The `skill/AGENTS.md` row for the file names the range it covers. Rejected: leaving 49 links that 404, or dropping the entry, the only release record outside the backup.
- KTD7. **A local backup before deletion.** agentnative-skill-prime writes a `git bundle` of every ref in the local checkout, which holds the two local-only branches; a JSON export of the PRs with their comments and reviews, the releases, and the repo settings through `gh`; and a copy of the checkout's untracked local files. It all goes to a local directory outside every repository, which U6's handoff names. `git bundle verify` and a clone from the bundle prove it. Rejected: a mirror push to a new private repo, which adds a repo; and GitHub's 90-day restore alone, which ends.
- KTD8. **Deletion is one `gh` call by Brett.** `gh repo delete brettdavies/agentnative-skill --yes` needs the `delete_repo` scope, which Brett adds with `gh auth refresh -h github.com -s delete_repo`. The restore path for 90 days is Settings, Repositories, Deleted repositories, Restore.

### Owner decisions

Sent to Brett through the coordinating session on 2026-12-12; units are written for the recommended option of each.

| ID | Question | Options | Recommended | Units it changes |
| --- | --- | --- | --- | --- |
| Q1 | When to delete | (a) as soon as U7 passes; (b) on or after 2027-01-09, 30 days after `anc` 0.8.0, with U7 passing and a final 14-day traffic read logged; (c) do not delete | (b): the wait costs nothing, and the clone count shows something still clones the repo | U7, U8 |
| Q2 | Scope of conformance | (a) dedicated `SKILL.md` per `skill-md` entry (KTD1); (b) drop the 69 entries; (c) leave them | (a) | U1, U3 |
| Q3 | History and the local checkout | (a) backup (KTD7), then stop the prime, remove its registration, and delete the checkout; (b) the same but keep the checkout; (c) no backup | (a) | U6, U10 |

Under Q1 (c), U7, U8, and U10 are dropped and the plan ends at U6. Under Q2 (b), U1 removes the entries and U3 checks only the package entry. Under Q3 (c), U6 is dropped and U7 drops its backup check.

### High-Level Technical Design

```mermaid
flowchart TD
  U1[U1 SKILL.md artifacts] --> PR[Site PR: U1 to U4]
  U2[U2 draft link] --> PR
  U3[U3 digest gate and cache] --> PR
  U4[U4 skill CHANGELOG] --> PR
  PR -->|merged to dev| U7
  PR -->|released| LIVE[anc.dev serves conforming index]
  U5[U5 profile README link] --> U7
  U6[U6 history backup] --> U7
  O2[spec-fold U6 routing fix] --> U7
  U7[U7 pre-deletion gate] -->|passes, Q1 date reached| GO{Brett's go}
  GO --> U8[U8 delete and verify]
  U8 --> U10[U10 local retirement]
  U8 --> U11[U11 solutions refresh, if last]
```

U7 waits on the site PR's merge to `dev` for U4 only; the conformance work (U1 to U3) does not gate deletion.

### Assumptions

- The 69 `skill-md` entries are meant as installable skills; they were published as such (`3123dac`, `13f2abd`) and their bodies are written as instructions.
- The clone traffic comes from a mix of older `anc` installs, crawlers, and registries; nothing distinguishes them, so Q1's wait is a hedge, not a measured cutover.
- Site `dev` reopens after #503 and #504 merge, before Q1's date; if it does not, U4 can ship alone as a docs PR so U7 is not held.

### Risks

| Risk | Mitigation |
| --- | --- |
| A future repo named `brettdavies/agentnative-skill` would be cloned by every older `anc` | Never reuse the name; U10's dotfiles note records it |
| The `.md` path of a new `SKILL.md` meets the Worker's markdown negotiation and answers with a rewrite or 404 | U1 and U3 test GET, HEAD, and `Accept: text/html` on the new paths against the local Worker |
| A fix-skill change ships and the gate is skipped | The gate is part of `postflight.sh all`, which every release runs (`RELEASES-POSTFLIGHT.md`) |
| The deletion runs before the spec repo stops routing skill issues to it | U7 checks spec-fold U6 first |

---

## Implementation Units

### PR1: Discovery conformance and the skill changelog (site)

Waits on: nothing for building; merging waits on site `dev` reopening after #503 and #504. Carried out by a site slot (Sonnet) reporting to agentnative-site-prime. Reviews: `/compound-engineering:ce-code-review`, and `/devex-review` because the PR adds public URLs and changes a release gate's output.

### U1. A dedicated `SKILL.md` for each `skill-md` entry

- **Goal:** every `skill-md` entry names a valid `SKILL.md` whose description equals the entry's (G1, G2).
- **Requirements:** R1, R2; KTD1, KTD2, KTD3.
- **Dependencies:** none.
- **Files:**
  - `src/build/11a-discovery-emit.mjs`: emit `dist/.well-known/agent-skills/<name>/SKILL.md` for `anc-mcp` and each fix skill; point the index `url` and `digest` at them; one description value for `anc-mcp`; the `index.md` twin lists the same URLs.
  - `src/build/15-web-audit-skills.mjs`: hand the emitter each fix skill's body and description.
  - `src/build/build.mjs`: wiring only, if the emitter needs the bodies passed in.
  - `src/shared/skill-package-routes.ts`: the path helper for a skill's `SKILL.md`, beside `SKILL_PACKAGE_PATH`.
  - `src/worker/headers.ts`: the header row for the new paths.
  - `tests/build-discovery-emit.test.ts`, `tests/web-audit-skills.test.ts`, `tests/worker.test.ts`.
- **Approach:**
  1. The artifact body is the page twin's markdown after its frontmatter, so the page and the skill keep one prose source (`remediation.yaml` for fix skills, `content/mcp-skill.md` for `anc-mcp`).
  2. The digest is computed over the bytes written to `dist`, as the emitter already does for the twins.
  3. Retired check ids keep their pages and stay out of the index, as today.
- **Patterns to follow:** `skillPackageIndexEntry` and the twin digests in `src/build/11a-discovery-emit.mjs`; the archive and pointer rows in `src/worker/headers.ts`.
- **Test scenarios:**
  - Every `skill-md` entry's `url` resolves to a file under `dist/.well-known/agent-skills/<name>/SKILL.md` whose SHA-256 equals the entry's `digest`.
  - Each such file's frontmatter keys are a subset of `name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`; `name` equals the entry's `name` and the directory name; `description` equals the entry's `description`.
  - The `anc-mcp` description is identical in the index, its `SKILL.md`, and `index.md`.
  - A `SKILL.md` body equals its page twin's body.
  - GET `/.well-known/agent-skills/anc-mcp/SKILL.md` answers 200 with `text/markdown; charset=utf-8`, `Access-Control-Allow-Origin: *`, and no `Link rel=alternate`; HEAD answers the same headers with an empty body; `Accept: text/html` answers the same markdown.
  - GET `/.well-known/agent-skills/no-such-skill/SKILL.md` answers 404.
  - The page twins `/mcp-skill.md` and `/fix/openapi.md` answer with the same bytes and headers as before the change.
- **Verification:** the reference validator passes on every emitted `SKILL.md` and on the extracted archive (§ Verification Contract).

### U2. The draft link in the fix skill

- **Goal:** served text links the draft where it lives (G4).
- **Requirements:** R4; KTD5.
- **Dependencies:** none.
- **Files:** `src/data/web-audit/remediation.yaml`; `tests/web-audit-skills.test.ts`.
- **Approach:** change the `agent-skills` entry's resource URL; nothing else in the entry.
- **Test scenarios:**
  - `/fix/agent-skills.md` and its `SKILL.md` link `https://github.com/cloudflare/agent-skills-discovery-rfc` and nothing under `github.com/cloudflare/agent-skills-discovery/`.
- **Verification:** the registry fingerprint the build reports is unchanged.

### U3. Every digest checked at release, and a short edge lifetime

- **Goal:** a release cannot leave an index entry whose digest disagrees with what its URL serves without a gate failing (G5).
- **Requirements:** R3; KTD4.
- **Dependencies:** U1.
- **Files:**
  - `src/worker/headers.ts`: 300-second browser and edge lifetimes for `/.well-known/agent-skills/index.json` and the `SKILL.md` artifacts.
  - `scripts/release/postflight.sh`: `gate_purge` checks every index entry.
  - `tests/postflight-purge.test.ts`, `tests/worker.test.ts`.
  - `RELEASES.md` § Skill releases step 5, `RELEASES-POSTFLIGHT.md` (the `purge` row).
- **Approach:**
  1. The gate rewrites each entry's origin to the environment's own origin, as it already does for the archive, so a staging run reads staging.
  2. A failure names the entry, the served digest, and the index digest.
  3. The five-URL manual purge for a skill release stays as it is.
- **Patterns to follow:** the archive digest check inside `gate_purge`; `scripts/release/postflight.sh` is two-space shfmt.
- **Test scenarios:**
  - Against a fixture index and artifacts that match, the gate passes and names the entry count.
  - With one `skill-md` artifact changed after the index was built, the gate fails and names that entry.
  - An entry whose URL answers 404 fails the gate with the status.
  - The index and a `SKILL.md` answer `Cache-Control` with a 300-second lifetime and no day-long edge lifetime; the archive keeps `immutable`.
- **Verification:** `scripts/release/postflight.sh --env staging purge` passes after the PR's `dev` deploy.

### U4. The skill changelog keeps the repo's last release

- **Goal:** the only release record of the skill repo outside the backup survives its deletion, with no link into it.
- **Requirements:** R6, R7; KTD6.
- **Dependencies:** none.
- **Files:** `skill/CHANGELOG.md`, `skill/AGENTS.md`; `tests/skill-source.test.ts`.
- **Approach:** copy the skill repo's `CHANGELOG.md` `[0.7.1] - 2026-12-10` section from its `main` at tag `v0.7.1`, rewrite every repo link in the file to plain text, and update the `skill/AGENTS.md` row.
- **Test scenarios:**
  - `skill/CHANGELOG.md` holds no `github.com/brettdavies/agentnative-skill` URL.
  - Its newest heading names the `agentnative-skill` repository release 0.7.1 and its date.
- **Verification:** `rg 'github.com/brettdavies/agentnative-skill'` over the site repo, outside `docs/plans/` and `docs/solutions/`, finds only the two vendored spec `CHANGELOG.md` copies and the vendored `p8` sentence (O1).

### Handoffs and the retirement

### U5. The profile README link

- **Goal:** the GitHub profile stops linking the repo.
- **Requirements:** R6.
- **Dependencies:** none.
- **Carried out by:** the `brettdavies/brettdavies` prime, through a one-way handoff from the coordinating session; Brett if no prime is running.
- **Files (target repo `brettdavies/brettdavies`):** `README.md` (the "skill bundle" line links `https://anc.dev/skill`).
- **Approach:** that repo keeps one commit, amended and force-pushed with lease; the handoff says so.
- **Test expectation:** none: a one-line link change in another repo, checked by U7's search.
- **Verification:** the profile README on github.com links `https://anc.dev/skill`.

### U6. The skill repo's history backup

- **Goal:** everything the deletion drops is kept locally (R7).
- **Requirements:** R7; KTD7.
- **Dependencies:** none.
- **Carried out by:** agentnative-skill-prime, through a one-way handoff naming the backup directory.
- **Files:** none in any repository.
- **Approach:**
  1. `git bundle` of every ref from the prime's checkout, local branches `feat/testing-guidance` and `revert/pr-34-testing-guidance` included, after a fetch that adds no new branch.
  2. `gh` exports: every PR with its comments and reviews, the three releases with their notes, the repo's settings, topics, and rulesets.
  3. The checkout's untracked local files, its uncommitted `.gitignore` edit as a patch, and a list of what was copied.
- **Test expectation:** none: no code; U7 checks the result.
- **Verification:** `git bundle verify` passes, a clone from the bundle has the 74 commits of `dev`, the tags `v0.2.0`, `v0.5.0`, `v0.7.1`, and both local branches, and the PR export holds 54 PRs.

### U7. The pre-deletion gate

- **Goal:** one report that says whether anything still depends on the repo.
- **Requirements:** R6, R8, R10.
- **Dependencies:** PR1 merged to `dev` (U4); U5; U6; spec-fold U6 ("Mark the spec repo deprecated and fix its public routing") on spec `main`, or spec-fold U7 done.
- **Carried out by:** a site slot (Opus) with a read-only brief, launched by the coordinating session; it reports to agentnative-site-prime.
- **Files:** this plan's `## Review log` only.
- **Approach:** each check passes or fails with its evidence:
  1. `gh search code agentnative-skill` and a search of the local `brettdavies/*` checkouts find only change records, plans, solutions docs, and the vendored spec copies.
  2. anc.dev's `/skill.json`, index, and package entry are unchanged since the last release, and the archive's digest matches.
  3. Spec-fold U6 is on spec `main` (`rg agentnative-skill` over its `README.md`, `.github/`, `docs/syncs.md` and `RELEASES.md` finds nothing), or spec-fold U7 has made the spec repo private.
  4. U6's backup verifies.
  5. The repo's clone and view counts for the last 14 days are recorded.
  6. Q1's date has passed.
- **Test expectation:** none: a read-only check.
- **Verification:** the report is in the Review log and with the coordinating session, which sends it to Brett with the U8 question.

### U8. Delete the repo, then verify

- **Goal:** the repo is gone, and anc.dev and `anc` 0.8.0 work as before.
- **Requirements:** R8; KTD8.
- **Dependencies:** U7 passed and Brett's explicit go.
- **Carried out by:** Brett runs the deletion; the coordinating session runs the checks.
- **Files:** this plan's `## Review log`.
- **Approach:** Brett adds the `delete_repo` scope and runs the deletion in his own terminal; the coordinating session then checks.
- **Test expectation:** none: an operator action.
- **Verification:**
  - `gh repo view brettdavies/agentnative-skill` answers not found.
  - `anc skill install claude_code --dry-run` with `anc` 0.8.0 names the anc.dev archive.
  - anc.dev's `/skill.json` and index answer as before.
  - The date, the command, and the restore deadline (deletion date plus 90 days) are in the Review log.

### U10. Retire the local checkout and its prime

- **Goal:** nothing on this machine still runs or registers the deleted repo.
- **Requirements:** R9.
- **Dependencies:** U8; Q3.
- **Carried out by:** Brett gives the go; the coordinating session stops agentnative-skill-prime; the dotfiles prime takes a one-way handoff.
- **Files (target repo `brettdavies/dotfiles`):** the agent-slot primes list, `primes.tsv` (its `agentnative-skill` row); `stow/claude/dot-claude/guides/git-and-github.md` (the sentence that lists `agentnative-skill` among repos carrying the full prose stack); a line recording that the repo name is never reused.
- **Approach:**
  1. Stop the prime with `agent-slot prime agentnative-skill --stop`.
  2. Hand dotfiles its edits.
  3. After `agent-slot repos` no longer lists the repo and the backup verifies, the checkout goes to the trash.
- **Test expectation:** none: local configuration.
- **Verification:** `agent-slot repos --output json` does not list `agentnative-skill`, and no tmux session named `agentnative-skill-prime` runs.

### U11. Refresh the solutions docs, if this plan executes last

- **Goal:** the solutions corpus describes the repos that exist (O6).
- **Requirements:** R6.
- **Dependencies:** U8, and the spec-fold plan's units done.
- **Carried out by:** the session that runs the last unit of either plan.
- **Files:** `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`, `docs/solutions/best-practices/test-fixture-repos-2026-05-19.md`, `docs/solutions/documentation-gaps/skill-prose-scorecard-schema-version-drifts-across-anc-releases.md`, and any other doc `qmd query "agentnative-skill" --collection solutions` returns, published through `sd-commit-doc`.
- **Approach:** `/compound-engineering:ce-compound mode:refresh` over those docs.
- **Test expectation:** none: documentation.
- **Verification:** no solutions doc describes the skill repo as a live repo.

---

## Verification Contract

| Gate | Command or check | Units |
| --- | --- | --- |
| Build before tests | `bun run build`, then `bun test` | U1 to U4 |
| Lint and types | `bun run lint`, `bun run typecheck` | U1 to U4 |
| Reference validator | `uvx --from 'git+https://github.com/agentskills/agentskills@83021e2be457a9b6679148719c1f6074f0ad975e#subdirectory=skills-ref' skills-ref validate <dir>` over a copy of each emitted `SKILL.md` in a directory named for its skill, and over the extracted package archive | U1 |
| Local Worker | `bun run dev` on the slot's port; GET, HEAD, and `Accept: text/html` on `/.well-known/agent-skills/anc-mcp/SKILL.md`, one fix skill, the index, and a missing name | U1, U3 |
| Release gate | `scripts/release/postflight.sh --env staging purge` after the `dev` deploy; `--env prod all` at release | U3 |
| Deletion | U7's report; U8's checks | U7, U8 |

## Definition of Done

- Every index entry passes the reference validator and the release gate on production (R1 to R3).
- No file Brett controls links to the repo outside change records and the spec-fold plan's items (R6).
- The Appendix's dispositions hold: the carried entry is in `skill/CHANGELOG.md`, and the backup verifies (R7).
- The repo is deleted, with the date and restore deadline in the Review log (R8).
- The prime, registration, and checkout are retired per Q3 (R9).
- No byte under `skill/agent-native-cli/` changed (R5).
- No abandoned code or scratch file is left in any PR.

---

## Appendix

### What only the skill repo holds

Compared on 2026-12-12 between the skill repo's `main` (`v0.7.1`) and site `dev`. Bundle files that differ are older copies of what the site serves; the site's copies are newer and canonical.

| Path in the skill repo | Disposition | Reason |
| --- | --- | --- |
| Bundle files (`SKILL.md`, `VERSION`, `bin/`, `getting-started.md`, `references/`, `templates/`, `spec/`, licenses) | Dropped | The site's `skill/agent-native-cli/` is the source; the repo's copies are the bridge's moved notice or older |
| `evals/` | Dropped | Byte-equal in `skill/evals/` |
| `AGENTS.md`, `PRODUCT.md` | Dropped | `skill/AGENTS.md` and `skill/PRODUCT.md` describe the skill in this repo |
| `CHANGELOG.md` | `[0.7.1]` entry carried (U4) | The rest is already in `skill/CHANGELOG.md` |
| `README.md` | Dropped | The moved notice has no reader once the repo is gone |
| `BRAND.md` | Dropped | A vendored copy; the source is the spec-fold plan's (O3) |
| `CONTRIBUTING.md`, `SECURITY.md` | Dropped | The site's own files and `skill/AGENTS.md` cover contributions and reports |
| `RELEASES.md`, `RELEASES-PREFLIGHT.md`, `RELEASES-POSTFLIGHT.md`, `RELEASES-RATIONALE.md` | Dropped | `RELEASES.md` § Skill releases and the site's release gates replace the repo's flow |
| `docs/SYNCS.md` | Dropped | `scripts/SYNCS.md` holds the skill's flows |
| `scripts/` (release, hooks, `sync-spec.sh`, `generate-changelog.py`, `sync-dev-after-release.sh`, `check-workflow-concurrency.sh`) | Dropped | The site runs its own copies of the same templates; the site's `scripts/sync-spec.sh` writes the bundle's `spec/` |
| `cliff.toml`, `.editorconfig`, `.gitattributes`, `.gitignore`, `.markdownlint-cli2.yaml`, `spec/.markdownlint-cli2.yaml` | Dropped | Repo configuration; the site's own config governs `skill/` |
| `.github/` (workflows, rulesets, issue templates, CODEOWNERS, Dependabot, PR template) | Dropped | The site's issue templates route skill issues; nothing else applies outside the repo |
| Git history (74 commits on `dev`), tags `v0.2.0`, `v0.5.0`, `v0.7.1`, 3 releases, 54 PRs | Backed up (U6) | Only the backup and GitHub's 90-day restore keep them |
| Local-only branches, the uncommitted `.gitignore` edit, untracked local files in the prime's checkout | Backed up (U6) | Not on GitHub at all |
| Settings: 1 star (Brett's), 0 forks, 0 watchers, no webhooks, deploy keys, secrets, or Pages | Nothing to keep | Checked through the GitHub API |

## Review log

- 2026-12-12: plan written.
- 2026-12-12: `/plan-devex-review` round 1 started on 67f497b, in its own `claude -p` process (Opus) from a clone of the pushed branch.
