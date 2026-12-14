---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: ce-plan-bootstrap
title: "The agent-native-cli skill served from anc.dev alone under the Agent Skills Discovery draft, and the agentnative-skill repo deleted - Plan"
type: feat
status: proposed
date: 2026-12-12
topic: skill-discovery-repo-retirement
---

# The agent-native-cli skill served from anc.dev alone under the Agent Skills Discovery draft, and the agentnative-skill repo deleted - Plan

## Goal Capsule

- **Objective:** an agent or person who discovers, installs, or updates the `agent-native-cli` skill, or any other skill anc.dev lists, gets it from anc.dev in the shape Cloudflare's Agent Skills Discovery draft v0.2.0 defines, and every path anc.dev offers works without `brettdavies/agentnative-skill` once that repo is deleted; the consumers anc.dev cannot reach are named with what they see (R10).
- **Means:** two site PRs. PR1 moves the discovery index out of the path-keyed cache class and checks every index digest at release (KTD4), and carries the repo's last release notes into `skill/CHANGELOG.md` (KTD6). PR2, at least 25 hours after PR1 reaches production, adds `name` to the page twins the index names and makes each index entry's description its twin's (KTD1 to KTD3), and fixes the draft link (KTD5). The other repos drop their links (U5), a read-only gate confirms nothing still depends on the repo (U6), and Brett deletes it (KTD7). Nothing is backed up: GitHub's 90-day restore is the only copy (KD4).
- **Authority:** Requirements win on behavior, KTDs on mechanism, and units override neither. Brett's directives of 2026-12-12 ("bring the skill onto the website following CF draft rfc", "skill repo to be deleted") bind; KD1 and KD2 record them. His answers to Q1, Q2, and Q3 of the same day bind too (§ Owner decisions). The plan `docs/plans/2026-11-14-0717-feat-hosted-skill-package-plan.md` (the hosted-package plan) holds the decisions the served package rests on; this plan changes none of them except its OD4 answer, archive, which KD1 replaces with deletion.
- **Execution profile:**
  - Two site PRs, each from a `feat/` branch cut from `dev`, squash-merged to `dev`, and released to production through `RELEASES.md` § Releasing dev to main: PR1 (U3, U4), then PR2 (U1, U2), which merges to `dev` no earlier than 25 hours after PR1's production deploy (KTD4). Other releases in those 25 hours, PR1's own included, ship as usual, and U3's gate reports an index copy left from the path-keyed class as an expected skip (Q5).
  - One-way handoffs to other repos' primes (U5, U8), one read-only gate (U6), Brett's deletion (U7), and a conditional solutions refresh (U9).
  - No CLI change and no skill package change: no byte under `skill/agent-native-cli/` changes, so the skill `VERSION` stays where it is (R5).
- **Stop conditions:**
  - A unit would change a byte under `skill/agent-native-cli/`: stop and report. That edit belongs to the spec-fold plan or to a skill release of its own.
  - PR2 is ready to merge less than 25 hours after PR1's production deploy: hold it (KTD4).
  - A host refuses a twin in U1's install run: stop and report (§ Known limits).
  - The pre-deletion gate (U6) fails any check: stop, report the failing check, and do not ask Brett for the deletion go.
  - Brett has not given an explicit go for U7 in the session that runs it: stop. An earlier go, a go relayed for another unit, or a go for "the plan" is not a go for U7.
  - Production and staging stay read-only for every planning session; a building slot follows its own brief.
- **Who finishes:**
  - Site slots build PR1 and PR2 and run each PR's reviews; Brett approves each merge.
  - The coordinating session (agentnative-site-prime) runs each post-merge staging gate, writes PR1's production deploy time and the end of the 25-hour window in the Review log, holds PR2's merge until that end, sends the one-way handoffs, launches the U6 gate slot, and relays the deletion question to Brett.
  - Brett runs U7 and gives the go for U8's local retirement.

---

## Product Contract

### Summary

anc.dev already serves the `agent-native-cli` skill as one hosted package, and its archive entry in the discovery index meets the draft. The other 69 index entries (`anc-mcp` and 68 web-audit fix skills) point at page twins whose frontmatter has no `name`, and one of them describes itself differently from its index entry. This plan adds `name` to those twins, makes each index entry carry its twin's description, and adds a release gate that checks every digest. It then removes every link to `brettdavies/agentnative-skill` that Brett controls, checks that nothing still depends on it, and deletes it on Brett's go. No backup is made.

### Problem Frame

This repo hosts the skill's archive and record (the hosted-package plan), `anc` 0.8.0 installs by download from anc.dev, and the skill repo is archived, its bridge `v0.7.1` `SKILL.md` telling every git checkout the skill moved. Two things remain.

The index does not fully meet the draft. Evidence gathered 2026-12-12 from the local build and plain GETs to anc.dev:

| Gap | Draft text | What is served |
| --- | --- | --- |
| G1 | § Skill Directory Contents: `SKILL.md` "MUST contain YAML frontmatter with `name` and `description`". | The 69 `skill-md` entries name `/mcp-skill.md` and `/fix/<id>.md`, page twins whose frontmatter is `title`, `description`, `url`, `dateModified`: no `name`. |
| G2 | § Skill entry fields: `description` "SHOULD match the `description` field in the skill's `SKILL.md` frontmatter". | `anc-mcp`'s index description ("Connect to anc.dev's Model Context Protocol server...") differs from its twin's ("anc.dev exposes the agent-native CLI standard catalog..."). The fix skills match. |
| G3 | § HTTP Considerations: servers SHOULD include CORS headers when skills are meant for browser clients. | The index, archive, and `VERSION` pointer carry `Access-Control-Allow-Origin: *`; `/mcp-skill.md` and `/fix/*.md` carry none. |
| G4 | The draft lives at `https://github.com/cloudflare/agent-skills-discovery-rfc`. | The served fix skill `/fix/agent-skills.md` (from `src/data/web-audit/remediation.yaml`) links `https://github.com/cloudflare/agent-skills-discovery`, which returns 404. |
| G5 | § Integrity: clients MUST NOT use content whose digest does not match. | Release gates check only the package entry's digest (`scripts/release/postflight.sh` `gate_purge`). The index is path-keyed (`s-maxage=86400`), and a path-keyed copy can hold a previous release's body for up to a day: the one observed was filled 17 seconds after a deploy ended, the layer holding it is unknown, and a by-URL zone purge did not evict it. The twins (`hit-1d`) start empty with each new Worker version. A release that changes a twin can leave the edge holding an index and an artifact that disagree, and no gate sees it. |

Conformant today, checked live: the index's `$schema` (`https://schemas.agentskills.io/discovery/0.2.0/schema.json`), every entry's name rules and description length (the package's is 1,007 characters), the package archive (root `SKILL.md`, no wrapper directory, no `..`, no links, digest equal to the served bytes, `application/gzip`, CORS, immutable cache), `application/json` on the index, HEAD on every route (`serveSite` in `src/worker/index.ts`), and 404 for an unknown archive version (`tests/worker.test.ts`).

The skill repo still exists. It is archived but public and cloneable: 222 clones from 57 unique cloners in the 14 days to 2026-12-12. Deleting it breaks what still reads it, so the plan names each consumer, moves what can move, and states what the rest see (R10).

### Requirements

**Discovery conformance**

- R1. Every entry in `/.well-known/agent-skills/index.json` names an artifact that meets the draft: a `skill-md` entry's markdown has YAML frontmatter whose `name` equals the entry's `name` and whose `description` equals the entry's `description`; an `archive` entry's archive holds `SKILL.md` at its root.
- R2. Every artifact the index names is served with `text/markdown` (a page twin) or `application/gzip` (an archive), answers GET and HEAD, carries `Cache-Control` and `Access-Control-Allow-Origin: *`, and a missing one answers 404.
- R3. After every production release, each index entry's `digest` equals the SHA-256 of the bytes its `url` serves, and a release gate fails when one does not. The one exception is an index copy filled under the path-keyed class before or during PR1's deploy, which the gate reports as an expected skip until the copy expires (Q5). The gate reads from the location that answers the machine running it.
- R4. Served text that links the draft links `https://github.com/cloudflare/agent-skills-discovery-rfc`.
- R5. The `agent-native-cli` package is unchanged: the same archive bytes, record, version pointer, and index entry.

**Retirement of the skill repo**

- R6. Before deletion, no file Brett controls links to or reads from `brettdavies/agentnative-skill`, except the files U6's allowlist names: change records (CHANGELOGs, plans, research notes), the vendored spec copies, the site's guard tests that assert the name is absent, the solutions docs U9 refreshes, the files the spec-fold plan owns (§ Overlap with the spec-fold plan, including the vendored `BRAND.md` copy in `brettdavies/agent-skills`, O3), and the dotfiles entries U8 retires after deletion.
- R7. Every file only the skill repo holds is either carried into this repo or dropped, and the Appendix records which, with a reason.
- R8. The repo is deleted only after U6 passes, on or after 2027-01-09 (Q1), and on Brett's explicit go in the session that runs U7.
- R9. After deletion, the repo's prime session is stopped, its rows in the agent-slot primes list are removed, and its local checkout goes to the trash (Q3).
- R10. Each consumer that cannot be changed is named with what it sees after deletion (§ Consumers after deletion). anc.dev gives each a working path, except git checkouts at skill 0.5.0 or older, for which Q1's wait is the only mitigation, and link-only readers, who need none. U6 runs those paths before the go and U7 runs them again after the deletion.

### Key Decisions

- KD1. **Delete the repo, not leave it archived.** Brett's directive of 2026-12-12, replacing the hosted-package plan's OD4 (a). Its cost: `anc` 0.4 to 0.7 `skill update` deletes an install before cloning, so after deletion it leaves no install, and git checkouts at skill 0.5.0 or older stop hearing about updates. The cost sets the timing (Q1) and the gate (U6), not the decision. GitHub can restore a deleted personal repo for 90 days when it has no forks, and this one has none. Governs R8, R10.
- KD2. **Conform every index entry, not only the package, through the page twins.** "Following CF draft rfc" covers the index as published; a client reading it meets all 70 entries. Brett's answer to Q2 sets the means: the twins the entries already name gain the fields the draft requires (KTD1). Governs R1, R2, R3.
- KD3. **No CLI unit.** `anc` 0.8.0 reads `https://anc.dev/skill.json` (`src/skill_install/record.rs` in `brettdavies/agentnative-cli`); the CLI names the skill repo only in its CHANGELOG and its vendored spec copy, and a released `anc` cannot change. Governs R6, R10.
- KD4. **No backup.** Brett's answer to Q3: no git bundle, no export of PRs, releases, or settings, and no copy of the checkout's local files. GitHub's 90-day restore is the only copy; after it ends, the history, PRs, releases, and the checkout's local-only branches and untracked files are gone. Governs R7, R9.

### Consumers after deletion

| Consumer | Reads today | After deletion | Path anc.dev gives it |
| --- | --- | --- | --- |
| `anc` 0.4 to 0.7, `skill install <host>` | `git clone` of the repo | The clone fails with no prompt (`GIT_TERMINAL_PROMPT=0`); nothing is written | `/skill`: below `anc` 0.8.0, use the manual install |
| `anc` 0.4 to 0.7, `skill update <host>` | Deletes the install directory, then clones | The install is gone and the clone fails | The same; the bundle's `references/update-check.md` already tells agents not to run `anc skill update` below 0.8.0 |
| A git checkout at skill 0.7.1 (the bridge) | `bin/check-update` reads `raw.githubusercontent.com/.../main/VERSION` | The read 404s and the check prints nothing; the moved notice in its `SKILL.md` stays | The notice names `anc skill update <host>` and `/skill` |
| A git checkout at skill 0.5.0 or older | The same raw `VERSION` read, which today prompts an update to the bridge | The prompt stops, so the checkout never learns the skill moved | None reaches it; Q1's wait is the only mitigation |
| `npx skills add brettdavies/agentnative-skill` installs, and the skills.sh listing `brettdavies/agentnative-skill/agent-native-cli` | The GitHub repo | Install and update fail; the listing points at a missing repo | `/skill` gives `npx skills add https://anc.dev --skill agent-native-cli` |
| GitHub topic pages, search results, a third-party note (`cast42/notes`) | Links | 404 | None needed |

### Known limits

- The Agent Skills reference validator (`skills-ref validate`, agentskills/agentskills at 83021e2) flags the twins' `title`, `url`, and `dateModified` fields, which the Agent Skills specification does not list. R1 holds the twins to Cloudflare's draft, whose § Skill Directory Contents (v0.2.0) requires only `name` and `description` of a `skill-md` artifact's frontmatter. The three fields stay: every dated twin opens with them (`tests/regression.test.ts`), and they carry the metadata the HTML page carries in its head (`src/shared/twin-frontmatter.ts`).
- A host that installs a `skill-md` entry receives those three fields with the rest of the twin. U1's install run with `npx skills add` shows whether one host accepts them.

### Scope Boundaries

- No change to the package, its record, its version pointer, or `bin/check-update` (R5). Moving `bin/check-update` under `scripts/`, where the draft says clients gate execution, was considered and not built: the draft's directory names are optional, and the path is a contract surface in `RELEASES.md` § The versioning contract, so moving it takes a major skill version for no conformance gain.
- No change to the web audit's `agent-skills` check, which grades presence of an index with a `skills` array. Grading `$schema`, `type`, `url`, and `digest` is a scoring change with its own rollout, not part of this plan.
- No edit to `src/data/web-audit/registry.yaml`, including its `agent-skills` hint text: the registry fingerprint covers that file, and a change sends every web scorecard down the rescore path.
- The page twins `/mcp-skill.md` and `/fix/<id>.md` keep their URLs, their bodies (except the draft link in `/fix/agent-skills.md`, U2), their `title`, `url`, and `dateModified` fields, and the `hit-1d` cache class. Their frontmatter gains `name` (KTD1), and their `.md` paths gain `Access-Control-Allow-Origin: *` (KTD3). The HTML pages, the negotiated markdown at `/mcp-skill` and `/fix/<id>`, and every other twin keep their headers. A retired check's page is in no index entry and gains no `name`.
- The fix pages' `dateModified` (page head, twin frontmatter, sitemap `lastmod`) moves to PR2's day, because U1 edits `src/build/15-web-audit-skills.mjs` and U2 edits `remediation.yaml`, both inputs of every fix page's date. `/audit`'s date moves to PR2's day too, because `src/build/07-subpages.mjs` is one of its date inputs; `11a-discovery-emit.mjs`, `util.mjs`, and `twin-frontmatter.ts` date no page. `/mcp-skill`'s date stays: its one date input is `content/mcp-skill.md`, which no unit edits. No `<title>` or meta description changes, so `src/data/head-dates.json` stays.
- No backup of the skill repo (KD4).
- No edit to the hosted-package plan; this plan cites it.
- Not built: a scheduled check of the index outside releases. R3's gate runs on every release, and nothing changes the index between releases.

#### Deferred to Follow-Up Work

- The hosted-package plan's S4 (serve the skill over the MCP skills extension, SEP-2640) remains unbuilt and is not part of this plan.
- A skill repo name in the solutions corpus beyond the docs U9 names is refreshed when a session next touches it.

### Overlap with the spec-fold plan

The spec-fold plan (`docs/plans/2026-12-12-1020-refactor-spec-fold-plan.md`, branch `docs/plan-spec-fold`) folds `brettdavies/agentnative` into this repo. Shared items and their owners:

- O1, spec-fold: the sentence in `principles/p8-discoverable-skill-bundle.md` that names "the `agentnative-skill` repo's `bin/check-update`". It is vendored into `src/data/spec/`, the bundle's `spec/`, and the CLI; changing it changes package bytes, so it rides a skill `VERSION` bump in that plan. It does not block deletion.
- O2, spec-fold: the spec repo's skill routing and links (`.github/ISSUE_TEMPLATE/config.yml`, `00-blank.yml`, `README.md`, `AGENTS.md`, `docs/syncs.md`, `docs/architecture/voice-enforcement.md`, `RELEASES.md`). Spec-fold U6, "Mark the spec repo deprecated and fix its public routing", removes them on spec `main` before spec-fold U7 makes the repo private. This plan's gate (U6) checks that spec-fold U6 is on spec `main`, or that the spec repo is private.
- O3, spec-fold: `BRAND.md`'s source of truth lists `agentnative-skill` as a channel; the copy in `brettdavies/agent-skills` follows that repo's next sync.
- O4, spec-fold: the bundle's links to the spec repo (`SKILL.md`, `getting-started.md`, `spec/README.md`, `spec/reading-the-spec.md`), which a private spec repo breaks.
- O5, spec-fold: any byte the fold changes in the bundle's `spec/` needs a skill `VERSION` bump (`RELEASES.md` § Skill releases).
- O6, whichever plan executes last: one solutions refresh (U9 here, U8 in the spec-fold plan).

This plan changes no package byte, so the two plans never bump the skill `VERSION` against each other.

### Sources

- Agent Skills Discovery via Well-Known URIs, draft v0.2.0 (published 2026-01-17, updated 2026-03-12; last commit 2026-03-24): `https://github.com/cloudflare/agent-skills-discovery-rfc`.
- Agent Skills specification, frontmatter fields: `https://agentskills.io/specification`; reference validator `skills-ref`, `https://github.com/agentskills/agentskills` at commit 83021e2be457a9b6679148719c1f6074f0ad975e (`ALLOWED_FIELDS` in `skills-ref/src/skills_ref/validator.py`).
- Token expiration and revocation (a new OAuth token leaves older ones valid; an unused token is revoked after a year): `https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation`.
- Restoring a deleted repository (90 days, no fork network): `https://docs.github.com/en/repositories/creating-and-managing-repositories/restoring-a-deleted-repository`.
- `docs/plans/2026-11-14-0717-feat-hosted-skill-package-plan.md`: the package, record, release flow, and § Existing installs.
- `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`: the skill bundle's versioning and its couplings.
- `docs/solutions/logic-errors/preflight-install-smoke-that-clones-published-main-tests-the-previous-release.md`: the skill repo's release smoke, which goes away with it.
- `docs/solutions/deployment-issues/release-deploy-leaves-changed-path-keyed-files-stale-at-the-edge.md`: a path-keyed copy filled 17 seconds after a production deploy held the previous release's body for a day, and a by-URL zone purge did not evict it; `hit-1d` and `hit-min` copies start empty with each new Worker version.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **`name` in the page twins' frontmatter.** Each `skill-md` entry's twin (`/mcp-skill.md` for `anc-mcp`, `/fix/<id>.md` for `web-audit-fix-<id>`) gains a `name` field equal to the entry's `name`, written after `title`, `description`, `url`, and `dateModified`. It rides the `extra` argument that `frontmatterFence` in `src/shared/twin-frontmatter.ts` already takes, so the twin's other fields, its body, and its URL stay, and every twin still opens with the four fields `tests/regression.test.ts` requires. Each name has one source: the `mcp-skill` entry of `SUB_PAGES` in `src/build/07-subpages.mjs` names `anc-mcp`, and `emitWebAuditSkillPages` in `src/build/15-web-audit-skills.mjs` names each fix skill and returns that name with the page. The index `url` stays the twin, and its `digest` follows the twin's new bytes, because the emitters already hash the bytes they write to `dist`. Brett's answer to Q2. Rejected: a separate `SKILL.md` per entry under `/.well-known/agent-skills/<name>/`, which passes the reference validator but adds 69 artifacts beside the twins; and dropping the 69 entries, which loses skills agents find today. § Known limits records what the validator still flags.
- KTD2. **One description per entry: the twin's.** Brett's rule of 2026-12-12, in his words: "Always reuse." Every index entry's `description` is its twin's existing frontmatter `description`, read from the same value, and no index entry carries text of its own. The fix skills already share one value (`description` in `emitWebAuditSkillPages` feeds both the twin and the returned entry). For `anc-mcp`, the index reads `name` and `description` from the frontmatter of `dist/mcp-skill.md`, the file it already reads for the digest, so the entry and the twin cannot disagree; that description is the page's meta description, `extractDescription` over `content/mcp-skill.md`: "anc.dev exposes the agent-native CLI standard catalog over a Model Context Protocol server at https://anc.dev/mcp." The index text "Connect to anc.dev's Model Context Protocol server to query the agent-native CLI standard: scorecards, the eight principles, and the vendored spec." goes. Rejected: writing the index text into the twin while the page keeps its meta description, which breaks the twin's promise to carry the page's head metadata (`src/shared/twin-frontmatter.ts`); and rewriting `content/mcp-skill.md`'s opening paragraph to the index text, a copy change to a search-visible description that moves the page's date and its `src/data/head-dates.json` record.
- KTD3. **CORS on the twins the index names.** `/mcp-skill.md` and every `/fix/<id>.md` answer with `Access-Control-Allow-Origin: *`. The header is set inside the markdown branch of `applyHeaders` in `src/worker/headers.ts`, which every `.md` path takes first, when the request path matches; a branch placed after it is never reached. The match is on the request path, so the negotiated markdown at `/mcp-skill` and `/fix/<id>`, and the HTML pages, keep their headers. Every `/fix/<id>.md` path matches, a retired id's included, because the path alone does not say whether a check is retired. The twins keep the rest of their markdown headers: `text/markdown; charset=utf-8`, `X-Robots-Tag: noindex`, no `Vary` on the `.md` path.
- KTD4. **The index leaves the path-keyed class a day before any twin changes, and every digest is checked at release.** `index.json` takes the existing `hit-min` class with no cache tag: `Cache-Control: public, max-age=0, must-revalidate` and `Cloudflare-CDN-Cache-Control: public, max-age=300`, with no `s-maxage` and no `stale-while-revalidate`. The check sits before the `.json` rule in `classifyCacheClass`, which otherwise returns `short` first. The index then lives, like the twins (`hit-1d`), in the Workers Caching layer that each new Worker version starts empty (`cache.cross_version_cache` is unset in `wrangler.jsonc`), so one Worker version serves an index and twins from one build, and the five-minute edge lifetime bounds any copy filled while a deploy propagates. `index.md` names no `skill-md` digest and already sits in `hit-1d`, which each new Worker version starts empty, so it stays. A copy of the index filled under the path-keyed class can outlive the deploy that ends the class by a day, and a by-URL zone purge is not a known way to evict it (§ Sources), so PR1 carries the class change and PR2, which changes every twin's bytes, merges to `dev` no earlier than 25 hours after PR1's production deploy: the 86,400-second `s-maxage` of a copy filled just after that deploy, plus an hour. Other releases in that window ship as usual (Q5). A pre-PR1 copy of the index, or one that an isolate still on the previous Worker version fills while PR1's deploy propagates, can then sit beside changed twins until it expires, and the gate reports exactly that case as an expected skip (U3). The postflight `purge` gate, which `all` already runs on every release, grows from the package entry to every index entry: it asserts that each `skill-md` entry's `url` names the environment's own origin and fetches it as written (the archive entry keeps its present origin handling), compares the SHA-256 with the `digest`, and re-checks every mismatched `skill-md` entry together, and every entry again when the index changes between rounds, in rounds 10 seconds apart for up to 360 seconds, before failing. The window is the 300-second lifetime plus 60 seconds for a copy the previous Worker version filled while the deploy propagated. Rejected: one PR with a one-time purge of the index at its release, because the purge may leave the old index live for a day beside 69 changed twins; and a manual purge on every release, which a person can skip with nothing noticing (R3).
- KTD5. **Fix the draft link in `src/data/web-audit/remediation.yaml` only.** The remediation catalog is outside the registry fingerprint, so no rescore follows. `brettdavies/agentnative-cli` vendors the file at a pinned site commit (`scripts/sync-web-audit.sh`) and picks the change up at its next pin bump; its drift check compares against the pin, so its CI stays green.
- KTD6. **`skill/CHANGELOG.md` carries the repo's last release, and its links stop pointing at the repo.** The `[0.7.1] - 2026-12-10` entry from the skill repo's `CHANGELOG.md` goes in under a heading that names it as the `agentnative-skill` repository's release, because the hosted package also has a 0.7.1 with different bytes. Every link to `github.com/brettdavies/agentnative-skill` becomes plain text that keeps the PR number (`agentnative-skill #36`). The `skill/AGENTS.md` row for the file names the range it covers. Rejected: leaving 49 links that 404, or dropping the entry, the only release record that outlives the repo (KD4).
- KTD7. **Brett deletes the repo on its GitHub settings page, so no token on this machine gains `delete_repo`.** Brett confirmed it on 2026-12-12. He opens `https://github.com/brettdavies/agentnative-skill/settings`, chooses Delete this repository under Danger Zone, and confirms with the repository's name. No agent session deletes it. Rejected: `gh repo delete`, which needs the `delete_repo` scope on the `gh` token every session on this machine shares; removing the scope afterwards with `gh auth refresh -r delete_repo` stores a new token and leaves the scoped one valid until it is revoked or goes a year unused (§ Sources). The restore path for 90 days is Settings, Repositories, Deleted repositories, Restore.

### Owner decisions

Brett answered these on 2026-12-12, through the coordinating session. The units follow his answers.

| ID | Question | Brett's answer | Units it shapes |
| --- | --- | --- | --- |
| Q1 | When to delete | On or after 2027-01-09, 30 days after `anc` 0.8.0, once U6 passes, with a final 14-day traffic read logged | U6, U7, U8, U9 |
| Q2 | How the 69 `skill-md` entries conform | Add `name` to the page twins `/mcp-skill.md` and `/fix/<id>.md`, equal to the index entry's `name`; their `description` equals the index entry's; no separate `SKILL.md` files. The index `url` values stay the twins and their digests follow the new bytes. The reference validator's flags on `title`, `url`, and `dateModified` are a known limit, because the draft requires only `name` and `description` | U1, U3 |
| Q3 | History and the local checkout | No backup: GitHub's 90-day restore is the only copy. The local retirement stays: stop agentnative-skill-prime, remove its primes-list rows, and trash the checkout | U8 |
| Q5 | Releases from PR1's until 25 hours after PR1's production deploy | (b), allow: releases in the window ship anyway; a gate failure there is expected, and the gate reruns after the window; agents may see mismatched digests for up to a day. The plan recommended (a), holding every release in the window that changes a twin | § Site PRs, U3 |

Q4, an off-machine copy of the backup, has no subject under Q3's answer and is not asked.

Settled without an owner question:

- U6's traffic read is informational and never fails the gate, because nothing in the count separates `anc` installs from crawlers, so no threshold has a basis; Brett weighs it at the go.
- U7 deletes through the repo's GitHub settings page, so no token on this machine gains `delete_repo` (KTD7). Brett confirmed it on 2026-12-12.
- The `anc-mcp` entry takes the twin's description, not the other way round (KTD2). Brett confirmed it on 2026-12-12 as the rule for every index entry: "Always reuse."
- The class change and the twin change ship as two PRs a day apart (KTD4).

### High-Level Technical Design

```mermaid
flowchart TD
  U3[U3 digest gate and index cache class] --> PR1[Site PR1: U3, U4]
  U4[U4 skill CHANGELOG] --> PR1
  PR1 -->|released, then 25 hours| PR2[Site PR2: U1, U2]
  U1[U1 name in the twins] --> PR2
  U2[U2 draft link] --> PR2
  PR2 -->|released| LIVE[anc.dev serves a conforming index]
  PR1 -->|merged to dev| U6
  U5[U5 links in other repos] --> U6
  O2[spec-fold U6 routing fix] --> U6
  U6[U6 pre-deletion gate] -->|passes, on or after 2027-01-09| GO{Brett's go}
  GO --> U7[U7 delete and verify]
  U7 --> U8[U8 local retirement]
  U7 --> U9[U9 solutions refresh, if last]
```

U6 waits on PR1's merge to `dev` for U4 only; the conformance work (U1 to U3) does not gate deletion.

### Assumptions

- The 69 `skill-md` entries are meant as installable skills; they were published as such (`3123dac`, `13f2abd`) and their bodies are written as instructions.
- The clone traffic comes from a mix of older `anc` installs, crawlers, and registries; nothing distinguishes them, so Q1's wait is a hedge, not a measured cutover.
- A new Worker version starts the `hit-1d` and `hit-min` copies empty (`DESIGN.md` §3.4, Cache strategy), so after PR1 the only cross-version copies are those a deploy's propagation fills, which U3's rounds outlast.
- Site `dev` reopens for this plan's PRs once `brettdavies/agentnative-site` #503 (https://github.com/brettdavies/agentnative-site/pull/503) and #504 (https://github.com/brettdavies/agentnative-site/pull/504), both open on 2026-12-12, merge; agentnative-site-prime checks both with `gh pr view 503` and `gh pr view 504` before it dispatches PR1 and records their state in PR1's body. If they have not merged by 2027-01-02, agentnative-site-prime asks Brett whether a docs-only PR carrying U4 may merge to `dev` ahead of them; on his yes, PR1 carries U3 alone.

### Risks

| Risk | Mitigation |
| --- | --- |
| A future repo named `brettdavies/agentnative-skill` would be cloned by every older `anc` | Never reuse the name, and never rename or delete the `brettdavies` account while those installs may be in use, because only that login holds the deleted name; U8's dotfiles note records both |
| A release that changes the twins reaches production while an index copy from the path-keyed class is still cached, so clients see mismatched digests for up to a day | PR2, which changes every twin, merges no earlier than 25 hours after PR1's production deploy (KTD4). Another release in that window that changes a twin ships anyway, and its mismatch is accepted (Q5); U3's gate reports it as an expected skip with its expiry, and fails any mismatch it cannot trace to a path-keyed index copy. The gate reads one location, so another location's copy can differ unseen until it expires |
| A fix-skill change ships and the gate is skipped | The gate is part of `postflight.sh all`, which every release runs (`RELEASES-POSTFLIGHT.md`) |
| A host refuses a twin for its `title`, `url`, or `dateModified` field | U1's install run with `npx skills add`; on a refusal, stop and report (§ Known limits) |
| The deletion runs before the spec repo stops routing skill issues to it | U6 checks spec-fold U6 first |
| After day 90 nothing of the repo remains: history, PRs, releases, and the checkout's local-only branches and untracked files | Accepted (KD4, Q3); the bundle source and the carried 0.7.1 entry live in this repo (Appendix) |

---

## Implementation Units

### Site PRs

PR1 carries U3 and U4; PR2 carries U1 and U2. Building waits on nothing; merging waits on site `dev` reopening after #503 and #504, and PR2's merge also waits 25 hours past PR1's production deploy (KTD4), the end of the `Deploy to production` step in that release's `deploy.yml` run. Each PR is carried out by a site slot (Sonnet) reporting to agentnative-site-prime. Reviews on each: `/compound-engineering:ce-code-review`, and `/devex-review`, because PR1 changes a release gate's output and PR2 changes the frontmatter and headers of 69 public twins.

Releases from PR1's until 25 hours after PR1's production deploy ship as usual (Q5). When PR1 deploys, the coordinating session writes its deploy time and the window's end, 25 hours later, in the Review log. A release in the window whose `purge` gate records the expected skip (U3) reruns `scripts/release/postflight.sh --env prod purge` after the time the skip names. A person tells the cases apart by the gate's line and the logged end: a skip before the window's end is the expected transition copy; a skip after it means the Worker serves the path-keyed class again, as after a rollback past PR1, and is a real fault; every gate failure is real, in the window or after it.

After each merge, agentnative-site-prime runs `scripts/release/postflight.sh --env staging purge` from a throwaway clone at `origin/dev` once the `dev` deploy lands, because the gate compares with the skill `VERSION` of the checkout it runs in, and logs the result in this plan's Review log.

### U1. `name` in the page twins

- **PR:** PR2.
- **Goal:** every `skill-md` entry's twin carries `name` and `description` equal to the entry's (G1, G2) and answers with CORS (G3).
- **Requirements:** R1, R2; KTD1, KTD2, KTD3.
- **Dependencies:** U3 on production for 25 hours (KTD4).
- **Files:**
  - `src/shared/twin-frontmatter.ts`: `renderFrontmatter` passes an optional `extra` record to `frontmatterFence`, which already writes it after the page fields.
  - `src/build/util.mjs`: `composeTwin` takes the same optional record and hands it to `renderFrontmatter`.
  - `src/build/07-subpages.mjs`: the `mcp-skill` entry of `SUB_PAGES` names its skill (`anc-mcp`), and `emitSubPages` writes it as the twin's `name`.
  - `src/build/15-web-audit-skills.mjs`: each indexed check's twin gets `name: web-audit-fix-<id>`, and the returned page entry carries that `name`; a retired check's twin gets none.
  - `src/build/11a-discovery-emit.mjs`: `emitAgentReadiness` parses the frontmatter of the `dist/mcp-skill.md` it already reads for the digest, with `js-yaml`, and fails the build naming the file when `name` or `description` is missing; `buildAgentSkillsIndex` builds the `anc-mcp` entry from those values in place of its literal name and description, and every fix entry, in `index.json` and `index.md`, from the page entry's `name` in place of its own `web-audit-fix-` prefix; `buildAgentSkillsIndexMd` names the MCP skill from the same frontmatter `name`, in place of its literal `anc-mcp`.
  - `src/worker/headers.ts`: `Access-Control-Allow-Origin: *` in the markdown branch for `/mcp-skill.md` and `/fix/<id>.md` (KTD3), and the row in the file's header table.
  - `DESIGN.md` §3.4 (the markdown-responses line names the CORS on those twins) and §3.9 (the index's `skill-md` entries name page twins whose frontmatter carries `name` and the entry's `description`).
  - `tests/build-discovery-emit.test.ts`, `tests/web-audit-skills.test.ts`, `tests/build.test.ts`, `tests/site-origin.test.ts`, `tests/worker.test.ts`.
  - `tests/e2e/discoverability.e2e.ts`: the index test asserts that `/mcp-skill.md`'s frontmatter `name` and `description` equal the `anc-mcp` entry's, and that `/mcp-skill.md` and `/fix/openapi.md` answer `Access-Control-Allow-Origin: *`. `bun test` does not run this suite, and `deep-check.yml` runs it against staging only after the merge, so the slot runs the spec once against its local Worker before pushing.
- **Approach:**
  1. `name` rides `frontmatterFence`'s `extra` argument, so it follows the four page fields and every twin without a skill keeps its bytes.
  2. The `anc-mcp` entry reads `name`, `description`, and the digest from one file, `dist/mcp-skill.md`, which the sub-pages stage writes before this stage.
  3. A fix entry's `name` and `description` are the values `emitWebAuditSkillPages` writes into the twin.
  4. The twin digests already hash the bytes written to `dist`, so they follow the new frontmatter with no change.
  5. Retired check ids keep their pages and stay out of the index, as today.
- **Patterns to follow:** `skillPackageIndexEntry` and the twin digests in `src/build/11a-discovery-emit.mjs`; the `extra` record `src/shared/result-spine.ts` passes to `frontmatterFence`; the archive and pointer branches in `src/worker/headers.ts`.
- **Test scenarios:**
  - In `tests/build-discovery-emit.test.ts`, under `.well-known/agent-skills/index.json (built dist/)`, a new test reads the built index and, for every `skill-md` entry, the twin in `dist/` at the entry's `url` path: the twin's frontmatter, parsed with `js-yaml`'s `load`, has `name` equal to the entry's `name` and `description` equal to the entry's `description`, and the twin's SHA-256 equals the entry's `digest`. This is the test that shows a twin's `name` equals its index entry's.
  - The `anc-mcp` entry's `description` equals the meta description of `dist/mcp-skill.html`.
  - The `mcp-skill.md` files `tests/build-discovery-emit.test.ts` and `tests/site-origin.test.ts` seed for `emitAgentReadiness` carry `name` and `description` frontmatter; `emitAgentReadiness` throws naming the file when either field is missing.
  - In `tests/web-audit-skills.test.ts`, every returned page entry's twin has `name` `web-audit-fix-<id>` equal to the entry's `name`, and the paged retired id's twin has no `name`.
  - In `tests/build.test.ts`, `renderFrontmatter` and `composeTwin` with an `extra` record write it after `dateModified`; with none, the bytes are the same as today.
  - `tests/regression.test.ts` stays green unchanged: every dated twin still opens with `title`, `description`, `url`, `dateModified`.
  - GET `/mcp-skill.md` and `/fix/openapi.md` answer `text/markdown; charset=utf-8` with `Access-Control-Allow-Origin: *`; HEAD answers the same headers with an empty body; `/mcp-skill` and `/fix/openapi` with `Accept: text/markdown`, and their HTML, carry no `Access-Control-Allow-Origin`.
  - GET `/fix/no-such-check.md` answers 404.
- **Verification:** with the local Worker built with `PUBLIC_BASE_URL=http://localhost:<port>`, `npx skills add http://localhost:<port> --skill anc-mcp -g -a claude-code -y`, and the same with `--skill web-audit-fix-openapi`, each with `HOME` set to a fresh temporary directory, install with the digest accepted, and the installed file's frontmatter has the entry's `name` (§ Verification Contract). A refusal of the twin's `title`, `url`, or `dateModified` field stops the unit for a report.

### U2. The draft link in the fix skill

- **PR:** PR2.
- **Goal:** served text links the draft where it lives (G4).
- **Requirements:** R4; KTD5.
- **Dependencies:** none beyond PR2's timing.
- **Files:** `src/data/web-audit/remediation.yaml`; `tests/web-audit-skills.test.ts`.
- **Approach:** change the `agent-skills` entry's resource URL; nothing else in the entry.
- **Test scenarios:**
  - `/fix/agent-skills.md` links `https://github.com/cloudflare/agent-skills-discovery-rfc` and has no link whose target is `https://github.com/cloudflare/agent-skills-discovery` itself.
- **Verification:** `git diff --exit-code origin/dev -- src/data/web-audit/registry.yaml` exits 0, so the registry fingerprint and every web scorecard stay as they are.

### U3. Every digest checked at release, and the index out of the path-keyed class

- **PR:** PR1.
- **Goal:** a release cannot leave an index entry whose digest disagrees with what its URL serves without a gate failing (G5), except an index copy from the path-keyed class in the window after PR1, which the gate reports as an expected skip with its expiry (Q5).
- **Requirements:** R3; KTD4.
- **Dependencies:** none.
- **Files:**
  - `src/worker/headers.ts`: the `hit-min` class, with no cache tag, for `/.well-known/agent-skills/index.json` (KTD4), checked before the `.json` rule in `classifyCacheClass`; the header table's cache rows.
  - `scripts/release/postflight.sh`: `gate_purge` checks every index entry.
  - `tests/postflight-purge.test.ts`, `tests/worker.test.ts`.
  - `RELEASES.md` § Skill releases step 5, with one line on why the window is 360 seconds; `RELEASES-POSTFLIGHT.md` (the `purge` row); `DESIGN.md` §3.4, Cache strategy (the index under HIT-min, out of the path-keyed list).
- **Approach:**
  1. Each environment's index names its own origin (`PUBLIC_BASE_URL` at build), so each `skill-md` entry's `url` must name the gate's `ENV_URL` origin; an entry on another origin fails naming both. The gate fetches each `url` as written, with the staging Access headers `ecurl` already adds. The archive entry keeps its present origin handling.
  2. Every `skill-md` entry is fetched once. While any differ, the gate runs further rounds 10 seconds apart, for at most 36 more rounds (360 seconds, KTD4). Each round re-fetches the index; when its bytes differ from the previous round's, every `skill-md` entry is checked again, otherwise only those still mismatched. The bound is a round count, not elapsed time, so a test that replaces `sleep` stays finite. The gate then fails once, listing each entry that still differs with both digests, and the next step: `fetch <url>?v=<epoch> and index.json?v=<epoch>; if those agree, the plain URL is a stale copy: log its fill time (Date minus Age) and rerun scripts/release/postflight.sh --env <env> purge after it expires; if they disagree, the build or the Worker serves bytes other than those it hashed: fix forward`.
  3. Before failing, the gate tells the transition copy from a real fault. It reads `index.json?v=<epoch>` and each still-differing `<url>?v=<epoch>`, distinct cache keys the Worker answers. When every such pair agrees and the plain `index.json` answers with `s-maxage=86400` in its `Cache-Control`, the plain index is a copy filled under the path-keyed class, which the Worker stops emitting at PR1's deploy: the gate records a skip, not a failure (Q5), with the line `skip: index copy from the path-keyed class (the window after PR1, Q5), filled <Date minus Age, UTC>; expected until <fill plus 86400 s, UTC>; rerun scripts/release/postflight.sh --env <env> purge after that time`. Every other outcome fails with step 2's next step.
  4. The archive entry keeps its single check, its step-4 pointer, and no retry. The five-URL manual purge for a skill release stays as it is.
- **Patterns to follow:** the archive digest check inside `gate_purge`; `scripts/release/postflight.sh` is two-space shfmt.
- **Test scenarios:**
  - Against a fixture index and twins that match, the gate passes and names the entry count.
  - With one twin changed after the index was built, the gate fails after its rounds and names that entry, both digests, and the next step, whose text names the `?v=` reads.
  - An index that changes between rounds re-checks every entry.
  - With every `skill-md` entry mismatched, the gate fails once listing all of them, and the stubbed `sleep` runs once per round, not once per entry.
  - A mismatch that clears on a retry passes.
  - With the plain index answering `s-maxage=86400` and an `Age` in its headers and the `?v=` reads agreeing, the gate records a skip, exits 0, and its line names the window, says the mismatch is expected, and gives the fill time plus 86400 seconds.
  - The same mismatch fails when the plain index answers the `hit-min` headers, or when the `?v=` reads disagree.
  - An entry whose `url` names another origin fails naming both origins.
  - An entry whose URL answers 404 fails the gate with the status.
  - `index.json` answers `Cache-Control: public, max-age=0, must-revalidate` and `Cloudflare-CDN-Cache-Control: public, max-age=300`, with no `s-maxage` and no `stale-while-revalidate`; `index.md`, `/mcp-skill.md`, and `/fix/openapi.md` keep `hit-1d`; the archive keeps `immutable`, and the version pointer the path-keyed class.
  - The retry tests replace `sleep` on `PATH`, so they wait no wall-clock time.
- **Verification:** before each PR's merge, against the slot's local Worker built with `PUBLIC_BASE_URL=http://localhost:<port>`, `scripts/release/postflight.sh --env prod --prod-url http://localhost:<port> purge` exits 0. After each `dev` deploy, agentnative-site-prime runs `scripts/release/postflight.sh --env staging purge` from a throwaway clone at `origin/dev` (§ Site PRs).

### U4. The skill changelog keeps the repo's last release

- **PR:** PR1.
- **Goal:** the only release record of the skill repo that outlives it carries no link into it.
- **Requirements:** R6, R7; KTD6.
- **Dependencies:** none.
- **Files:** `skill/CHANGELOG.md`, `skill/AGENTS.md`; `tests/skill-source.test.ts`.
- **Approach:** copy the skill repo's `CHANGELOG.md` `[0.7.1] - 2026-12-10` section from its `main` at tag `v0.7.1`, rewrite every repo link in the file to plain text, and update the `skill/AGENTS.md` row to name the range by version ("through 0.5.0, plus the repository release 0.7.1") without the string `agentnative-skill`, which U6's allowlist does not cover there.
- **Test scenarios:**
  - `skill/CHANGELOG.md` holds no `github.com/brettdavies/agentnative-skill` URL.
  - Its newest heading names the `agentnative-skill` repository release 0.7.1 and its date.
- **Verification:** `rg -l 'github.com/brettdavies/agentnative-skill'` over the site repo, outside `docs/plans/` and `docs/solutions/`, lists only `tests/skill-source.test.ts`, whose guard list names the URL.

### Handoffs and the retirement

### U5. Links in Brett's other repos

- **Goal:** no live doc in another of Brett's repos sends a reader to the skill repo.
- **Requirements:** R6.
- **Dependencies:** none.
- **Carried out by:** each target repo's prime, through a one-way handoff from the coordinating session; Brett if no prime is running.
- **Files:**
  - Target repo `brettdavies/brettdavies`: `README.md` (the "skill bundle" line links `https://anc.dev/skill`). That repo keeps one commit, amended and force-pushed with lease; the handoff says so.
  - Target repo `brettdavies/agent-skills`: `AGENTS.md` (its list of established submodules names `agentnative` → `brettdavies/agentnative-skill`, which the repo's `.gitmodules` does not list; the entry goes).
- **Test expectation:** none: a one-line change in each of two other repos, checked by U6's search.
- **Verification:** on each repo's default branch, the named file no longer contains `agentnative-skill`.

### U6. The pre-deletion gate

- **Goal:** one report that says whether anything still depends on the repo.
- **Requirements:** R6, R8, R10.
- **Dependencies:** PR1 merged to `dev` (U4); U5; spec-fold U6 ("Mark the spec repo deprecated and fix its public routing") on spec `main`, or spec-fold U7 done; 2027-01-09 reached (Q1).
- **Carried out by:** a site slot (Opus) with a read-only brief, launched by the coordinating session on or after 2027-01-09; it reports to agentnative-site-prime. The coordinating session keeps the date and this unit's launch brief in a dated local handoff note it reads at session start.
- **Files:** none. The slot sends its report to the coordinating session, which adds it to this plan's `## Review log`.
- **Approach:** each check prints one line, `PASS <n> <name>: <evidence>` or `FAIL <n> <name>: <evidence>`, and the report ends with `U6: PASS 6/6` or `U6: FAIL <check numbers>`.
  1. **Search.** For each repo `gh repo list brettdavies --limit 300 --json nameWithOwner` returns, except `brettdavies/agentnative-skill`: `gh repo clone <repo> <tmp> -- --depth 1 --quiet`, then `git -C <tmp> grep -n agentnative-skill`. For a repo with a `dev` branch, also `git -C <tmp> fetch --depth 1 origin dev` and `git -C <tmp> grep -n agentnative-skill FETCH_HEAD`, because the site, the CLI, and the spec repo integrate on `dev` and default to `main`. Hits are reported per branch. The check passes when every hit matches the allowlist below, and fails naming each hit that matches none.
  2. **Spec routing.** In check 1's clone of the spec repo (its default branch, `main`), `git grep -n agentnative-skill -- README.md AGENTS.md .github docs/syncs.md docs/architecture/voice-enforcement.md RELEASES.md` prints nothing; or `gh api repos/brettdavies/agentnative --jq .private` prints `true`.
  3. **Changelog.** `git show origin/dev:skill/CHANGELOG.md` in the slot's checkout has the heading naming the `agentnative-skill` repository release 0.7.1 and no `github.com/brettdavies/agentnative-skill` URL (U4).
  4. **Consumer paths,** each into a temporary `HOME`: `anc skill install claude_code` with `anc` 0.8.0 installs from the anc.dev archive and leaves `SKILL.md` at its destination; the manual install on `https://anc.dev/skill.md` installs and its `sha256sum -c -` passes; `npx skills add https://anc.dev --skill agent-native-cli -g -a claude-code -y` installs.
  5. **Traffic,** informational: the repo's clones and views for the last 14 days (`gh api repos/brettdavies/agentnative-skill/traffic/clones` and `.../traffic/views`). It always passes; Brett weighs it at the go.
  6. **Date.** Today is 2027-01-09 or later.

  Check 1's allowlist, each entry with what keeps it:
  - In any repo: `CHANGELOG.md` files, `docs/plans/**`, and `docs/research/**`, which are change records; every file in `brettdavies/solutions-docs`, which U9 refreshes.
  - `brettdavies/agentnative-site`: `src/data/spec/**` and `skill/agent-native-cli/spec/**` (vendored spec copies, O1); `skill/CHANGELOG.md` (the plain-text release record, KTD6); `tests/skill-source.test.ts` and `tests/skill-page.test.ts` (guard tests that assert the name is absent).
  - `brettdavies/agentnative-cli`: `src/principles/spec/**` (the vendored spec copy, O1).
  - The spec repo, under whatever name it has: every file when check 2 passed because the repo is private; otherwise only `principles/p8-discoverable-skill-bundle.md` (O1) and `BRAND.md` (O3), beside the change records above.
  - `brettdavies/dotfiles`: the primes list (`config/agent-slot-rex/primes.tsv` on `main`, `stow/agent-slot-config/dot-config/agent-slot/primes.tsv` on `dev`) and `stow/claude/dot-claude/guides/git-and-github.md` (U8 retires them after deletion).
  - `brettdavies/agent-skills`: `prose-check/vale/BRAND.md` (a vendored copy that follows its next sync, O3).
- **Test expectation:** none: a read-only check.
- **Verification:** the report ends `U6: PASS 6/6`, is in the Review log, and the coordinating session sends it to Brett with the U7 question.

### U7. Delete the repo, then verify

- **Goal:** the repo is gone, no token on this machine gained `delete_repo`, and anc.dev and `anc` 0.8.0 work as before.
- **Requirements:** R8, R10; KTD7.
- **Dependencies:** U6 passed and Brett's explicit go.
- **Carried out by:** Brett runs the deletion; the coordinating session runs the checks.
- **Files:** this plan's `## Review log`.
- **Approach:** Brett deletes the repo on its settings page (KTD7); the coordinating session then checks.
- **Test expectation:** none: an operator action.
- **Verification:**
  - `gh repo view brettdavies/agentnative-skill` exits non-zero with `Could not resolve to a Repository` on stderr. Any other error is rerun, not counted as a pass.
  - `gh auth status` lists no `delete_repo` scope.
  - U6's check 4 passes again.
  - The date, the method, and the restore deadline (deletion date plus 90 days) are in the Review log.

### U8. Retire the local checkout and its prime

- **Goal:** nothing on this machine still runs or registers the deleted repo.
- **Requirements:** R9.
- **Dependencies:** U7.
- **Carried out by:** Brett gives the go; the coordinating session stops agentnative-skill-prime and trashes the checkout; the dotfiles prime takes a one-way handoff.
- **Files (target repo `brettdavies/dotfiles`):** the agent-slot primes list, `stow/agent-slot-config/dot-config/agent-slot/primes.tsv` on `dev` (its `agentnative-skill` rows; `main` holds the list at `config/agent-slot-rex/primes.tsv` until `dev` ships); `stow/claude/dot-claude/guides/git-and-github.md` (the sentence that lists `agentnative-skill` among repos carrying the full prose stack); a line recording that the repo name `agentnative-skill` is never reused, and that the `brettdavies` account is not renamed or deleted while `anc` 0.4 to 0.7 installs or skill 0.5.0 checkouts may be in use, because only that login holds the deleted name.
- **Approach:**
  1. Stop the prime with `agent-slot prime agentnative-skill --stop --output json`. On `agent-busy`, follow the `next_step` it returns.
  2. Hand dotfiles its edits.
  3. Once the stop succeeds, the checkout `~/dev/agentnative-skill` goes to the trash with `trash`, its local-only branches and untracked files with it (KD4).
- **Test expectation:** none: local configuration.
- **Verification:** the stop exits 0, and its `stopped[]` names `agentnative-skill-prime` when the prime was running; once the dotfiles change is on the dotfiles checkout's branch that `~/.config/agent-slot/primes.tsv` links to, `rg -n agentnative-skill ~/.config/agent-slot/primes.tsv` prints nothing; `~/dev/agentnative-skill` does not exist.

### U9. Refresh the solutions docs, if this plan executes last

- **Goal:** the solutions corpus describes the repos that exist (O6).
- **Requirements:** R6.
- **Dependencies:** U7, and the spec-fold plan's units done.
- **Carried out by:** the session that runs the last unit of either plan.
- **Files:** `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`, `docs/solutions/best-practices/test-fixture-repos-2026-05-19.md`, `docs/solutions/documentation-gaps/skill-prose-scorecard-schema-version-drifts-across-anc-releases.md`, and any other doc `qmd query "agentnative-skill" --collection solutions` returns, published through `sd-commit-doc`.
- **Approach:** `/compound-engineering:ce-compound mode:refresh` over those docs.
- **Test expectation:** none: documentation.
- **Verification:** none of the docs U9 refreshes describes the skill repo as a live repo.

---

## Verification Contract

| Gate | Command or check | Units |
| --- | --- | --- |
| Build before tests | `bun run build`, then `bun test` | U1 to U4 |
| Lint and types | `bun run lint`, `bun run typecheck` | U1 to U4 |
| Twin frontmatter | The new `tests/build-discovery-emit.test.ts` test: every `skill-md` entry's twin in `dist/` has the entry's `name` and `description` in its frontmatter and hashes to the entry's `digest` | U1 |
| Observed failure | For each unit, stash the source change, keep the new tests, run them, and quote the failing output in the PR body; this covers the twin-frontmatter test, `tests/postflight-purge.test.ts`, and the header assertions in `tests/worker.test.ts` | U1 to U4 |
| Local Worker | `PUBLIC_BASE_URL=http://localhost:8787 bun run dev`; when another slot holds 8787, `PUBLIC_BASE_URL=http://localhost:<port> bun run build`, then `wrangler dev -c wrangler.jsonc -c src/og-render/wrangler.jsonc --env staging --local --port <port>`. GET and HEAD on `/mcp-skill.md`, `/fix/openapi.md`, the index, and `/fix/no-such-check.md`; `Accept: text/markdown` on `/mcp-skill`; `/fix/agent-skills.md` contains `agent-skills-discovery-rfc` and not `cloudflare/agent-skills-discovery)` | U1 to U3 |
| Real client | `npx skills add http://localhost:<port> --skill anc-mcp -g -a claude-code -y`, and the same with `--skill web-audit-fix-openapi`, each with `HOME` set to a fresh temporary directory | U1 |
| End-to-end spec | `ANC_STAGING_BASE_URL=http://localhost:<port> bunx playwright test --project=staging-mcp tests/e2e/discoverability.e2e.ts` before the push; `deep-check.yml` against staging after the merge | U1 |
| Release gate | `scripts/release/postflight.sh --env prod --prod-url http://localhost:<port> purge` before each merge; `--env staging purge` from a clone at `origin/dev` after each `dev` deploy (agentnative-site-prime); `--env prod all` at each release; in the window after PR1, an expected skip reruns after the time it names (Q5) | U3 |
| PR order | PR2 merges to `dev` no earlier than 25 hours after PR1's production deploy, whose time and window end the Review log records | U1, U3 |
| Registry untouched | `git diff --exit-code origin/dev -- src/data/web-audit/registry.yaml` | U2 |
| Deletion | U6's report ending `U6: PASS 6/6`; U7's checks | U6, U7 |

## Definition of Done

- Every `skill-md` entry's twin carries `name` and `description` equal to its index entry, and every index entry passes the release gate on production, at the location the gate reads (R1 to R3).
- Served text links the draft at `https://github.com/cloudflare/agent-skills-discovery-rfc` (R4).
- No file Brett controls links to the repo outside U6's allowlist (R6).
- The Appendix's dispositions hold: the carried entry is in `skill/CHANGELOG.md` (R7).
- The repo is deleted, with the date and restore deadline in the Review log (R8).
- The prime is stopped, its primes-list rows are gone, and the checkout is in the trash (R9).
- U6 check 4 passed before the go and again after the deletion (R10).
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
| Git history (74 commits on `dev`), tags `v0.2.0`, `v0.5.0`, `v0.7.1`, 3 releases, 54 PRs | Dropped (KD4) | GitHub's 90-day restore keeps them until it ends |
| Local-only branches, the uncommitted `.gitignore` edit, untracked local files in the prime's checkout | Dropped (KD4) | Not on GitHub; they go to the trash with the checkout (U8) |
| Settings: 1 star (Brett's), 0 forks, 0 watchers, no webhooks, deploy keys, secrets, or Pages | Nothing to keep | Checked through the GitHub API |

## Review log

- 2026-12-12: plan written.
- 2026-12-12: `/plan-devex-review` round 1 started on 67f497b, in its own `claude -p` process (Opus) from a clone of the pushed branch.
- 2026-12-12: `/plan-devex-review` round 1 ended on 2f08877 (plan text as at 67f497b): ready with fixes (P0 0, P1 6, P2 11, P3 3). All 20 findings applied. P1s: U7 check 1 takes an explicit allowlist and a per-repo `git grep` over every `brettdavies` repo, since `gh search code` missed the spec repo and the CLI; KTD7 fixes the backup directory and file names; U3's gate retries a `skill-md` mismatch for the 300-second edge lifetime (the index and `SKILL.md` files take the `hit-min` class) and each failure names its next step; PR1's first release purges the index once and the gate fails an index naming a pre-PR1 path; U1 adds `tests/e2e/discoverability.e2e.ts`. The review's two owner questions are decided here (§ Owner decisions): the traffic read is informational, and U8 removes the `delete_repo` scope. While applying check 1, the per-repo search found `brettdavies/agent-skills` `AGENTS.md` naming the skill repo as a submodule its `.gitmodules` no longer has; U5 now covers it.
- 2026-12-12: `/plan-eng-review` round 1 started on f989b7b, in its own `claude -p` process (Opus) from a clone of the pushed branch.
- 2026-12-12: `/plan-eng-review` round 1 ended on 0bace07 (plan text as at f989b7b): ready with fixes (P0 0, P1 2, P2 7, P3 8). All 17 findings applied. P1s: U7 check 2 and U8 run the purge gate from a throwaway clone at `origin/main` (and the staging run at `origin/dev`), because the gate compares with the checkout's own skill `VERSION`; U3's gate re-checks all mismatched entries together in rounds 10 seconds apart, bounded by a round count (360 seconds), not per entry. Also: U1 reads the fix twins from `dist/` so `15-web-audit-skills.mjs` stays untouched, and the fix pages' `dateModified` moving with U2 is in Scope Boundaries; the gate asserts each `url` names its own origin instead of rewriting it; U7 greps `dev` branches too and checks that U4 landed. No new owner questions.
- 2026-12-12: `/compound-engineering:ce-doc-review` round 1 started on the head that records this line, in its own `claude -p` process (Opus) from a clone of the pushed branch.
- 2026-12-12: `/compound-engineering:ce-doc-review` round 1 ended on 6dd96cf: ready with fixes (P0 0, P1 1, P2 6, P3 10). All 17 findings applied. P1: the dotfiles primes list sits at `stow/agent-slot-config/dot-config/agent-slot/primes.tsv` on dotfiles `dev`, so the U7 allowlist names both paths and U9 names the `dev` one. Also: R10 states its two exceptions; the spec-repo allowlist narrows unless the repo is private, and O2 adds the spec repo's `AGENTS.md`; U9 trashes the checkout after the stop, not after a listing only the trash clears; `npx skills add` carries `-g -a claude-code -y`; Q1 and Q3 name every unit they change; the package re-check (U7 check 2 and its U8 re-run) is dropped because deleting the repo cannot change what anc.dev serves and check 4 installs from the served archive; U10 and U11 are renumbered U9 and U10. New owner question Q4 (an off-machine copy of the backup) is sent to the coordinating session, with units written for its recommendation (a).
- 2026-12-12: Brett answered the owner questions through the coordinating session: Q1, delete on or after 2027-01-09; Q2, add `name` to the page twins in place of separate `SKILL.md` files; Q3, no backup. Q4 is moot under Q3 and dropped. The plan is revised to the answers (unit numbers before this line refer to the earlier numbering): KTD1 and KTD2 move onto the twins, KTD3 sets CORS on them, and the backup unit, KTD7 (the backup), and every `SKILL.md` path, test, purge, and risk row are removed. Units run U1 to U9: the gate is U6, the deletion U7, the local retirement U8, the solutions refresh U9; KTD7 is the deletion. Because U1 and U2 change every twin's bytes, and a path-keyed copy of the index can outlive a deploy by a day with a by-URL purge not known to evict it (`docs/solutions/deployment-issues/release-deploy-leaves-changed-path-keyed-files-stale-at-the-edge.md`), the work splits into PR1 (U3, U4: the gate and the index's move to `hit-min`) and PR2 (U1, U2), which merges no earlier than 25 hours after PR1's production deploy; the one-time index purge is dropped and the twins keep `hit-1d`.
- 2026-12-12: `/plan-eng-review` round 1 of the revision started on 257be24, in its own `claude -p` process (Opus) from a clone of the pushed branch.
- 2026-12-12: `/plan-eng-review` round 1 of the revision ended on 8ecc693: ready with fixes (P0 0, P1 0, P2 2, P3 7). All 9 findings applied. P2s: an isolate still on the old Worker version can fill a day-long copy of the path-keyed index while PR1's deploy propagates, so PR1's release and every release in the following 25 hours change no twin the index names, checked by comparing the `skill-md` digests of two builds (new owner question Q5, units written for (a)); the gate's next step reads `?v=` copies to tell a stale copy from a build that serves bytes other than those it hashed. Also: G5 says the layer holding a stale copy is unknown; the gate re-checks every entry when the index changes between rounds; `/audit`'s date moves with PR2; `index.md` names `anc-mcp` from the twin; the `mcp-skill.md` fixtures in two test files carry frontmatter; the #503 and #504 assumption names its repo and check; U8 verifies the primes list itself.
- 2026-12-12: `/compound-engineering:ce-doc-review` round 1 of the revision started on 9e0acf4, in its own `claude -p` process (Opus) from a clone of the pushed branch.
- 2026-12-12: Brett answered Q5 with (b), allow, through the coordinating session: releases in the 25 hours after PR1's production deploy ship anyway, PR1's own included. The pre-release index comparison and the release hold are removed. U3's gate reports an index copy from the path-keyed class as an expected skip naming the window and the copy's expiry, and fails every other mismatch; the coordinating session logs the window's end, so a skip after it reads as a fault. PR2 still waits for the end of the window (KTD4).
- 2026-12-12: `/compound-engineering:ce-doc-review` round 1 of the revision ended on 4c5ffd4 (plan text before the Q5 answer): ready with fixes (P0 0, P1 0, P2 3, P3 7). F1, F2, and F4, on the release hold and its build comparison, are superseded by Brett's Q5 answer (b); the other 7 are applied. P2: `gh auth refresh -r delete_repo` stores a new token and leaves the scoped one valid, so KTD7 moves the deletion to the repo's GitHub settings page and no token gains the scope (settled here; keeping `gh repo delete` and revoking the CLI authorization afterwards is the alternative). Also: R3, the risk row, and the Definition of Done say the gate reads one location; the Summary and Means say the index takes the twin's description; `index.md` names no `skill-md` digest; Scope Boundaries names U2's body change; the U4 fallback becomes a question to Brett on 2027-01-02 if #503 and #504 are still open; U8's note keeps the `brettdavies` login.
- 2026-12-12: Brett's answers after the reviews applied, through the coordinating session. He confirmed KTD7, that he deletes the repo on its GitHub settings page, and KTD2, that the `anc-mcp` entry reuses the twin's existing description, in his words "Always reuse." KTD2 states it as the rule for every index entry, and both settled decisions in § Owner decisions record his confirmation. No unit changes.
