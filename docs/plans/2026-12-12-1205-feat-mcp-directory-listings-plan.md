---
artifact_contract: ce-unified-plan/v1
execution: code
product_contract_source: brief
title: "List anc.dev's MCP server in every free MCP registry, directory, store and list that fits it - Plan"
type: feat
status: active
date: 2026-12-12
topic: mcp-directory-listings
---

# List anc.dev's MCP server in every free MCP registry, directory, store and list that fits it - Plan

## Goal Capsule

- **Objective:** an agent or a developer who looks for an MCP server in any free registry, directory, client store or curated list that accepts a public, no-auth remote server finds anc.dev's server there, under one name, with the same description, endpoint, contact and repository. Every channel that does not list it carries a recorded reason.
- **Means:** two site PRs ship the prerequisites to `main` (KTD1 to KTD3, KTD12, KTD14, KTD15, KTD17). Agents then submit channel by channel in the order R20 sets, from a dated channel catalog, and record every attempt in an append-only ledger (KTD4 to KTD7).
- **Authority:** Brett's settled decisions of 2026-12-12 (§ Key Decisions) outrank his answers to § Decisions for Brett, which outrank the KTDs, which outrank the units. These standing rules bind every unit:
  - never send Brett's email address anywhere;
  - no PR, issue, comment or star on a third-party repo before he approves it;
  - no paid option without his approval of that one item;
  - no Manufact spend without a go;
  - no direct Anthropic API call outside OpenSEO.
- **Execution profile:**
  - agentnative-site: PR1 (U2 to U7, U20) and PR2 (U11, U12), each from a `feat/` branch cut from `dev` and squash-merged to `dev`. agentnative-site-prime releases each to `main` through the `release/*` overlay in `RELEASES.md`.
  - Later site PRs, each with its own release: OpenAI's domain challenge file (U17 step 4), in its own PR, since the dashboard issues the token only after release 2, U19's repository update, and any TDQS follow-up (U13 step 2). Each one that changes a `server.json` field also bumps the patch version and republishes (KTD3).
  - Dev-direct commits, no PR: the catalog, copy sheet and ledger under `docs/research/mcp-listings/` (U1, and every row the submission units append).
  - Out of band, no deploy: Email Routing (U8), the registry's apex TXT and publish (U10), Glama's claim TXT (U13).
  - Submissions and rechecks (U13 to U19) run in agent sessions coordinated by agentnative-site-prime, over API, CLI, MCP, `gh`, or one signed-in browser profile.
- **Stop conditions:**
  - A tool call would carry Brett's email address, or a form needs an address he must own: stop. That step is his (§ Operator steps).
  - A CAPTCHA, challenge page, MFA prompt, identity check or payment prompt appears: stop, record `needs-operator`, hand off. Never solve it, retry it, or change browser, user agent or timing to get past it.
  - An OAuth consent screen asks for write access to repositories: refuse it and record the channel `skipped` with reason `repo-write-grant`.
  - A channel asks for money: stop and add the price to Appendix A.3.
  - A PR, issue, comment or star on a third-party repo lacks Brett's recorded approval (Decision 3): stop.
  - A maintainer asks for a CLA, a sign-off, or a change to the entry beyond the copy sheet: stop, record `needs-operator`, hand off. Replies on approved threads carry copy-sheet facts only. The one exception is C40's DCO sign-off (Brett, 2026-12-16): once the maintainers approve its issue, each commit of its PR carries a `Signed-off-by` trailer with Brett's name and his GitHub noreply address, and no other email.
  - U9's served-state gate has not passed, or U8's test message has not arrived: send no submission (R14).
  - A guard refusal or a failing check: stop and report to agentnative-site-prime rather than working around it.
  - Evidence that a settled decision cannot work: report it to agentnative-site-prime.
- **Who finishes:** site slots build PR1 and PR2 and run their reviews. agentnative-site-prime runs both releases, dispatches the submission units, batches every `needs-operator` row into questions for Brett, and runs the recheck passes. Brett answers § Decisions for Brett, approves merges and releases, and does § Operator steps.

---

## Product Contract

### Summary

anc.dev's MCP server goes into the official MCP Registry as `dev.anc/anc`, proved by an apex DNS TXT record, and from there into the directories that copy the registry. Agents then submit it to every other free channel that fits a public, no-auth remote server: API and MCP submit endpoints first, then PR and issue lists, then web forms, then the stores that review. One release to `main` ships what those channels check first: rewritten tool descriptions, a decided listing tool, terms and support pages, square logos, one display name, and a support address that forwards mail. A second release adds the demo video and the page that links back to Glama. A dated catalog holds each channel's rules, and an append-only ledger holds each attempt until the channel lists the server or refuses it.

### Problem Frame

anc.dev has served a public, unauthenticated, streamable-HTTP MCP server at `https://anc.dev/mcp` since mid-2026, with 14 tools, a SEP-2127 card naming it `dev.anc/anc`, and an ARD manifest. Agents find MCP servers through the official registry and the directories that copy it; developers find them through client stores and curated lists. On 2026-12-12 the registry held no `dev.anc` entry, Manufact's catalog was the only known listing, and a search for "agentnative" in the registry returned only another publisher's "AgentNative data exchange" (`com.cazimedia.agentnative/*`).

Most channels check things anc.dev lacks: a terms page, a support page with a contact that receives mail (anc.dev has no MX record), square logos, a demo video, and an answer on `set_website_public_listing`, the one unauthenticated write tool, which OpenAI's guidance questions. The tool descriptions name operator internals and give no routing between sibling tools, and the stores re-review description changes, so the descriptions have to be right before the first submission.

### Requirements

**Reach**

- R1. anc.dev's server is in the official MCP Registry as `dev.anc/anc`, proved by a DNS TXT record on the anc.dev apex that sits beside the apex's other TXT records and never replaces one.
- R2. Every channel in Appendix A.1 ends `listed`, `refused` or `skipped`, each with its evidence or reason, and every Appendix A.2 channel carries its disposition and reason in the catalog.
- R3. Only free listing paths are used. A paid option is recorded in Appendix A.3 for Brett's approval, one item at a time, and is never used without it.

**Listing content**

- R4. Every listing carries the same display name, a description from one copy sheet, the endpoint `https://anc.dev/mcp`, the website, the contact `support@anc.dev`, and this repository.
- R5. Where a channel checks identity, it checks Brett as an individual. A channel that lists businesses only is skipped with that reason.
- R6. The tool descriptions are rewritten within the client size limits and are live on anc.dev before the first submission.

**Conduct**

- R7. Agents submit. Brett acts only to sign in once in the agents' browser, clear a CAPTCHA or challenge, pass an identity check, approve, click a confirmation link, pass on store review mail, create the Cloudflare token U8 needs if none exists (O4), or send the one test message U8 needs.
- R8. Where a channel offers an API, CLI, MCP, PR or issue path, agents use it before a web form.
- R9. No agent solves a CAPTCHA or challenge, accepts an OAuth grant that asks for write access to repositories, or sends Brett's email address anywhere.
- R10. No PR, issue, comment or star lands on a third-party repo before Brett approves it (Decision 3).

**Records**

- R11. Each channel's rules are dated, sourced data, and the source is re-read before each submission.
- R12. An append-only ledger holds one row per channel and attempt event; a channel's state is its last row.
- R13. Each submitted channel is rechecked on a fixed cadence until it lists or refuses.

**Gates and prerequisites**

- R14. No submission is sent until release 1, carrying R6, R15, R16 and R19, is live, a cache-busted fetch of the served card matches the build, and U8's forward has delivered its test message (R18). C04 and C26 also wait for release 2, which carries R17 and U11.
- R15. anc.dev serves a terms page and a support page.
- R16. anc.dev serves square logos: a 512x512 PNG, a 400x400 PNG, and an SVG.
- R17. A demo video of the server in use is reachable at a public URL.
- R18. Mail to `support@anc.dev` forwards to the operator's inbox, a verified destination address that only Cloudflare holds, through Cloudflare Email Routing, with no mailbox on anc.dev and no stored mail. `security@anc.dev`, which `security.txt` names, forwards the same way.
- R19. `set_website_public_listing` leaves the MCP surface (Decision 1), with no more code than that change needs.

**Browser access**

- R21. A browser request from a listed directory origin reaches the read tools and cannot spend a visitor's live-audit budget; every other browser origin keeps the 403.

**Order**

- R20. Submissions run in this order: the official registry; the directories that ingest it; API, CLI, MCP, PR and issue channels; web forms; the stores that review. A channel may wait on a later prerequisite (U11, U12) without holding the channels behind it.

### Key Decisions

Settled by Brett on 2026-12-12. Not reopened here.

- **Scope is the MCP server only.** Governs R2. (session-settled: user-directed; chosen over including website search work, skill registries, other MCP servers, the CLI and X posts: this plan lists the server and nothing else.)
- **Free paths only.** Governs R3. (session-settled: user-directed; chosen over paid fast tracks such as mcp.so's $69 listing and MCP Market's fast track: each paid option is listed for approval one at a time and never used.)
- **Brett is verified as an individual; business-only stores are skipped.** Governs R5. (session-settled: user-directed; chosen over registering a business to pass a business check: the reason is recorded instead.)
- **Contact is `support@anc.dev`, a Cloudflare Email Routing forward with no mailbox, to the operator's inbox.** Governs R4, R18. The destination is a verified Email Routing destination address that only Cloudflare holds; no repository file names it, and a run reads it from the operator's environment and compares digests. Every address the site publishes is on anc.dev: `security@anc.dev` for `security.txt`, `support@anc.dev` for everything else, failure alerts included. U8 step 2 confirms the verification live before anything changes. (session-settled: user-directed; Brett's own inbox, chosen over a Worker that stores mail: no mailbox to run.)
- **Brett signs in once; agents fill and submit.** Governs R7 to R9. API, CLI, MCP, PR and issue paths come first; a CAPTCHA hands off to Brett; an OAuth grant asking for repository write access is refused. (session-settled: user-directed; chosen over Brett submitting forms himself and over agents clearing challenges: submissions run essentially unattended.)
- **The repository on every form is this one.** Governs R4. Leaders whose server lives inside a larger product repo point at that repo, some with a subfolder (Sentry, Supabase). (session-settled: user-directed; chosen over a dedicated MCP-only repo: no new repo exists for this.) KTD13 handles the pending rename.
- **The prerequisites are units of this plan, including a small change to the listing tool.** Governs R15 to R19. (session-settled: user-directed; chosen over a larger change to the listing tool: "some" code change, "not a bunch".)
- **The tool descriptions are in scope, up to a full rewrite, within the client limits, before any submission.** Governs R6. (session-settled: user-directed; chosen over submitting the current descriptions: stores re-review description changes.)
- **The registry name is `dev.anc/anc`, proved by an apex DNS TXT record that never overwrites the existing TXT.** Governs R1. (session-settled: user-directed; chosen over `io.github.brettdavies/anc`, which proves only the GitHub account, and over HTTP proof at `/.well-known/mcp-registry-auth`.)

### Success Criteria

- `GET https://registry.modelcontextprotocol.io/v0.1/servers/dev.anc%2Fanc/versions/latest` reads `status: active` and `isLatest: true`.
- Glama's connector page for `dev.anc/anc` reads healthy, is claimed, and grades every tool B or better on its TDQS rubric, with no tool under 3.0.
- A `POST https://anc.dev/mcp` with `Origin: https://glama.ai` answers 200 with `Access-Control-Allow-Origin: https://glama.ai`, and `score_cli` called that way returns `audited: false` without spending an audit unit.
- Every Appendix A.1 channel's last ledger row is `listed` with a listing URL, `refused` with the channel's words or the no-response date, or `skipped` with a reason.
- Brett's actions match § Operator steps; nothing else reached him.

### Scope Boundaries

**Not in scope** (considered, not built):

- Website search work, skill registries, other MCP servers, the CLI, X posts (Key Decisions).
- `outputSchema` on the tools. It is a separate change that competes with the descriptions for the 36,864-byte `tools` budget (`tests/mcp-tool-contract.test.ts`). It would come in if Glama or a store's grading demanded it.
- An ownership proof for listing a website through MCP. It reverses KD2 of `docs/plans/2026-08-07-001-feat-web-public-listing-opt-in-plan.md` and D5 of `docs/plans/2026-11-11-1414-feat-mcp-website-listing-tool-plan.md` and is more code than Brett allowed (Decision 1, option c).
- Changing scorecard retention. Brett's idea of keeping scorecards rather than dropping them was weighed in Decision 1; it changes neither the listing tool's missing authentication nor how a reviewer reads `score_cli` and `audit_website`.
- A validator for the catalog and ledger files. A malformed row shows at the next read, and adding a validator later is cheap.
- Vendoring the registry's `server.json` schema. `mcp-publisher validate` checks the file at publish time, and U7's test pins the fields that come from the card.
- Agents reading Brett's mailbox through a mail connector to open confirmation links. The settled decision puts each click with Brett, and reading his mail would put his address and private mail in agent context.
- Taking `bypass_cache` off the production schema, renaming the generic registry tool names, and a `submit_feedback` tool.
- An "Add to LM Studio" deeplink, and documenting custom-connector setup for Perplexity, Mistral, Windsurf and LM Studio. These clients have no listing path.

**Deferred to Follow-Up Work:**

- Plugin-package channels: the Claude plugin directory, Cursor Marketplace direct publish, `xai-org/plugin-marketplace`, the Gemini CLI extension gallery, `github/awesome-copilot`, grok-build.directory, ClaudePluginHub and `hesreallyhim/awesome-claude-code`. Each needs a plugin package (a repo root with `plugin.json`, `.mcp.json` or `gemini-extension.json`). That package is a separate deliverable and needs Brett's call on whether anc ships as a plugin. The server still reaches Cursor and Grok through the xAI form (C05) and Claude through the connector directory (C03).
- A CI workflow that publishes the registry entry on a release tag. The first publishes run by hand from U7's runbook.
- Measuring surfacing: running fixed prompts in Claude, ChatGPT, Gemini and Grok each week to see whether they suggest anc.

### Decisions for Brett

Brett answered Decisions 1 to 5 on 2026-12-12; each answer is settled and his. A decision a unit raises later goes to him through agentnative-site-prime, and work it does not block continues.

**Decision 1. What happens to `set_website_public_listing`?** Settled by Brett, 2026-12-12: (a).

- Context:
  - The tool lets any caller list or unlist any audited website on the public board, limited per IP and to 5 changes per hour per site; no path checks ownership.
  - OpenAI's auth guide says "anything that exposes customer-specific data or write actions should authenticate users" (developers.openai.com/plugins/build/auth.md, read 2026-12-12), and OpenAI rescans the live server daily. Claude's directory has no rule either way.
  - `score_cli` and `audit_website` also store public results, but they record anc's own observations, a first web audit is unlisted, and nothing changes at the target.
  - On Brett's retention idea: web scorecards are never deleted and leave the `view=all` board after 30 days (`src/worker/audit-web/cache.ts`); live CLI scorecards are deleted after 7 days by an R2 lifecycle rule (`src/worker/score/cache.ts`). Keeping them longer leaves the listing tool's missing authentication as it is, so retention is not part of this decision.
- Options:
  - (a) Remove the tool from the MCP surface, keep the browser form and its Turnstile gate, and hand agents the `/audit?lane=web&target=<domain>` URL. The server takes the next minor version when it is released, since a tool leaves the surface.
  - (b) Keep the tool as it is. The server takes the next patch version. OpenAI may refuse the submission, and the ledger records that.
  - (c) Add an ownership proof (DNS TXT or a well-known token). This reverses KD2 and D5 and is more code than "some".
  - (d) Register the tool on staging only. `tools/list` then differs by environment, and production loses the tool anyway.
- Brett's answer: (a). The tool leaves the MCP surface; the browser form keeps its Turnstile gate; agents hand the person `/audit?lane=web&target=<domain>`. The tool count goes from 14 to 13 and the server takes the next minor version when it is released (KTD3). A call to the removed name from a stale tool list answers `-32602`, with the pointer in the instructions and in `/mcp-skill`'s failure table. (session-settled: user-directed; chosen over keeping the tool, an ownership proof, and staging-only registration: the smallest change that removes the one tool a store's policy names, with KD2 and D5 left standing.)

**Decision 2. What is the display name?** Settled by Brett, 2026-12-12: (a).

- Context: the working name is "Agent Native". The registry and Glama already list "AgentNative data exchange" from `com.cazimedia.agentnative` (48 registry rows for "agentnative", 2026-12-12). Today's served title is "anc.dev agent-native standard" (29 characters). OpenAI's `displayName` allows 30 characters and the registry's `title` 100, and some stores compare the listing name with the handshake's `serverInfo.title`.
- Options: (a) "Agent Native (anc.dev)", 22 characters; (b) "Agent Native"; (c) keep "anc.dev agent-native standard".
- Brett's answer: (a), "Agent Native (anc.dev)", held in `MCP_SERVER_TITLE`, the one constant the handshake, both cards, the JSON-LD node, the registry entry and every listing read (KTD1). (session-settled: user-directed; chosen over "Agent Native" and the current title: the domain tells it apart from the other publisher's "AgentNative data exchange".)

**Decision 3. Does approving the channel list approve each PR and issue on it?** Settled by Brett, 2026-12-12: (a).

- Context: Brett's standing rule is no PR, issue or comment on a third-party repo until he approves. The channels that file upstream are C02 (a Discussion comment), C06, C07, C26, C27, C30, C31 and C35 to C40. Three lists also require the PR's author to star the repo first: C26 (`punkpeye/awesome-remote-mcp-servers`), C31 (`toolsdk-ai/toolsdk-mcp-registry`) and C39 (`tolkonepiu/best-of-mcp-servers`). A star is a public action under his GitHub account.
- Options: (a) approve the list and the three stars; (b) approve the list without stars, which skips C26, C31 and C39 (C26 is the most active remote-server list); (c) approve each item when it comes up.
- Brett's answer: (a). Approving Appendix A.1 approves each PR, issue and Discussion comment on it and the replies on those threads, and the stars for C26, C31 and C39. Nothing outside A.1 is approved by it. (session-settled: user-directed; chosen over skipping the starred lists and approving item by item: one approval covers the reviewed list.)
- Brett, 2026-12-16: C48 goes by PR to `Xwordsman/awesome-mcp`, the companion catalog its submit page names, and that PR counts as C48's approved item in place of the form. C76's Kilo marketplace, outside A.1, is approved as a free PR channel: one PR to `Kilo-Org/kilo-marketplace`.

**Decision 4. Do browser-based testers stay refused?** Settled by Brett, 2026-12-12: (b).

- Context: a `POST /mcp` with any non-localhost `Origin` answers 403 `-32000` by design (AGENTS.md, "Origin posture"). `Origin: https://glama.ai` got that 403 on 2026-12-12, so Glama's in-browser Inspector and any "try it" panel fail. Glama's hourly health check runs server-side and is unaffected, and the stores' connectors call from their servers.
- Options: (a) accept; the reviewer notes say a browser inspector cannot reach the endpoint and a server-side client can; (b) allow named directory origins, which AGENTS.md says needs its own KTD revision, an allow-list, and a rate-limit policy for browser traffic, and which lets any page on those origins spend a visitor's audit budget.
- Recommendation given: (a). No store requirement and no ranking signal found depends on a browser call.
- Brett's answer: (b). Directory origins that test from a browser reach the server under a revision of the origin posture (KTD-10 of `docs/plans/2026-06-05-001-feat-mcp-endpoint-plan.md`, AGENTS.md "Origin posture") with an explicit allow-list and a browser rate-limit policy: KTD17, built in U20. The invariant: a request from a listed origin cannot spend a visitor's live-audit budget. (session-settled: user-directed; chosen over keeping every browser origin refused: Glama's in-browser Inspector, which Glama's FAQ names for testing a remote server, then works against anc.dev.)

**Decision 5. Do listings keyed on the repository URL wait for the rename?** Settled by Brett, 2026-12-12: (a).

- Context: the sibling plan renames `brettdavies/agentnative-site` to `brettdavies/agentnative` after the spec repo leaves that name. Some channels take the repository URL as an entry's key or its one required field, such as C24, C39, C46 and C48. GitHub redirects the old URL while no repository takes the old name.
- Options: (a) submit with the name of the day and update after the rename (U19); (b) hold those channels until the rename lands.
- Brett's answer: (a), matching L1 in the Coordination table of `docs/plans/2026-12-12-1020-refactor-spec-fold-plan.md`. The catalog records every listing that names the repository URL (`repo_url_keyed`, Appendix A.4). Each such listing either waits for the rename or is edited after it (U19): a channel whose entry can be edited after submission goes now, and one whose entry cannot be edited waits. Listings keyed on `https://anc.dev/mcp` or `dev.anc/anc` are unaffected. (session-settled: user-directed; chosen over holding every repo-keyed channel until the rename: no listing waits by default on another plan's schedule.)

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One identity source.** The display name, description, version, website and icons come from `mcpServerMetadata` in `src/shared/mcp-discovery.ts`. The handshake, both cards, the ARD entry and the registry `server.json` read it, and every listing copies its title and description. Stores that compare a listing with `serverInfo.title` then see one string. A new `MCP_SERVER_REPOSITORY` constant beside it holds the repository URL and subfolder, so the rename (KTD13) edits one line.
- KTD2. **`server.json` is generated at publish time and never committed.** `scripts/mcp-registry/server-json.ts` builds it from KTD1's module with the `2025-12-11` schema URL, one `streamable-http` remote, and `repository` (`url`, `source: github`, `subfolder: src/worker/mcp`). A committed copy would duplicate the card. Glama listed 40 of 40 sampled registry entries that had a single `streamable-http` remote and almost none that also listed `sse`, so the remotes stay at one entry.
- KTD3. **Every registry-visible change gets a new server version.** The registry refuses to republish a version ("Once published, the version string (and other metadata) cannot be changed", registry `versioning.mdx`). PR1 bumps `MCP_SERVER_VERSION` to the next minor version over the value on `dev` when it merges, since a tool leaves the surface (Decision 1). No plan claims a version number in advance. (session-settled: user-directed, Brett 2026-12-12: "neither claims, they take the next minor when they are released"; chosen over this plan claiming a fixed number and ordering itself against the operation-layer plan: the number is fixed at release, not in a plan.) The registry publish, the served-card check and the release gate read `MCP_SERVER_VERSION` at run time and never name a number. Any later change to a `server.json` field bumps the patch version in the same PR and publishes it after release.
- KTD4. **The channel catalog is dated, sourced data on a dev-only path.** `docs/research/mcp-listings/channels.yaml` holds one entry per Appendix A channel: its rules, the source URL, the date read, and the source's own words for each deciding rule. It follows `docs/solutions/design-patterns/search-rules-as-dated-sourced-data-with-a-verdict-per-engine-and-engines-judge-their-stored-copy.md`. Each submission re-reads the source first and updates the entry when a rule moved. The path is dev-direct (`RELEASES.md` § Dev-direct exception) because the file changes on every recheck and never ships to `main`. Appendix A is the 2026-12-12 snapshot this plan was written from.
- KTD5. **The ledger is an append-only TSV.** `docs/research/mcp-listings/ledger.tsv` follows the Brave submission log in `docs/solutions/best-practices/brave-search-takes-urls-only-through-its-submit-url-form.md`: one row per event, never edited, and a channel's state is its last row. Columns and the closed state set are in Appendix A.4.
  - Each channel gets one submission. A deliberate resubmission gets its own row with the reason in `note`.
  - A failed attempt is never retried without a new decision recorded in its own row.
  - agentnative-site-prime is the only writer of `ledger.tsv` and `channels.yaml`. A submission or recheck session returns its rows and catalog changes to the prime, which appends them and pushes to `dev` once per pass. Two clones appending at the same end of one file conflict on every concurrent push. Each push to `dev` also leaves every open PR into `dev` behind, since `.github/rulesets/protect-dev.json` sets `strict_required_status_checks_policy: true`. So the prime holds the push while a PR is landing (`docs/solutions/workflow-issues/dev-direct-plan-pushes-put-every-open-pr-behind-under-a-strict-dev-ruleset.md`).
- KTD6. **One procedure for every submission.**
  1. Re-read the channel's source and update its catalog entry (KTD4).
  2. Check the channel's prerequisites and U9's gate.
  3. Fill from the copy sheet only.
  4. Read every filled value back before sending.
  5. Send once.
  6. Confirm from the channel's own answer: a success string, a `201` with an id, an issue or PR URL.
  7. On a form, screenshot before and after the send. Screenshots go to `$HOME/.gstack/mcp-listings-screenshots/`, outside every repo tree, so a slot's teardown keeps them and no commit can carry them. The ledger names the file.
  8. Append the ledger row.
  The first challenge, error page or unconfirmed answer stops the unit (`needs-operator` or `error`), following the Brave precedent and `docs/solutions/workflow-issues/human-assist-required-waf-captcha-exit-code-4-2026-04-21.md`.
- KTD7. **Recheck cadence by mechanism, until listed or refused.** Each ledger row sets `next_check`. A recheck pass runs whenever the earliest `next_check` has passed. Nothing else wakes a pass, so agentnative-site-prime runs the overdue query (Appendix A.4) at the start of each of its sessions and runs a pass when the query lists any channel.

  | Mechanism | Checks after submission | Fallback or end |
  | --- | --- | --- |
  | Registry ingest (C21 to C25) | 1 h, 1 day, 3 days, 7 days after U10 | absent at 7 days: use the channel's form if it has one (C23, C24); PulseMCP is read monthly until it reopens, within the 90-day end below, counted from U10 |
  | API or MCP submit (C29, C32, C34) | the channel's status endpoint at 2, 7 and 14 days, then every 14 days | |
  | PR or issue | 1, 3 and 7 days, then weekly; a review comment gets an answer within a day | merged or closed with a listing: `listed`; closed without one: `refused` |
  | Web form | at the channel's stated review time, at twice it, then every 14 days | |
  | Reviewing store (C03 to C05) | the portal status weekly, in the signed-in profile | the store's decision mail, which Brett passes on |

  No answer 90 days after submission ends the channel as `refused` with note `no-response`. A later sign of life reopens it only through a new decision row. A channel whose last row is `error` has no `next_check`; the overdue query lists it, and agentnative-site-prime records its decision (a retry or `refused`) in the same batch as the `operator` rows.
- KTD8. **The served-state gate is a cache-busted comparison with the build.** Path-keyed `.json`, `.txt`, `.xml` and `.svg` files carry `s-maxage=86400`, and a release purges nothing (`docs/solutions/deployment-issues/release-deploy-leaves-changed-path-keyed-files-stale-at-the-edge.md`). U9 therefore compares the plain and the `?v=<epoch>` fetch of each discovery document with the build, and a mismatch holds every submission. For an HTML page, both fetches first drop the Cloudflare Web Analytics `<script>` whose `src` is on `static.cloudflareinsights.com`, which the edge adds to every HTML response and the build never holds (`src/worker/headers.ts`; present on a `?v=` fetch of `/privacy` on 2026-12-12); every other byte must equal the build. Markdown, JSON, TXT and SVG compare byte for byte. The two mismatches clear differently:
  - The `?v=` fetch differs from the build: the build or the deploy is wrong, and a new release fixes it.
  - Only the plain fetch differs: the edge holds the previous body. A by-URL purge is not a known fix for these files, and the only procedure known to clear the copy is waiting out its TTL (same learning). U9 waits 86,400 seconds from the deploy, then compares again. A new release would only restart the wait.
- KTD9. **Apex TXT writes match on a content prefix.** `scripts/dns-txt/publish.sh <name> <prefix> <content>` lists the TXT records at `<name>` and acts on those whose content starts with `<prefix>`: none, it creates one; one, it updates that record; more than one, it stops. It never touches another record. Before comparing, it strips one pair of surrounding double quotes from each record's `content`, so a record entered with quotes in the dashboard still matches its prefix and a rerun never adds a duplicate. `scripts/dns-aid/publish-anc-dev.sh` finds a record by name and type and updates the first match, which on the apex would overwrite the Google site-verification TXT or Email Routing's SPF. The script keeps that script's env-only inputs and its fail-loud `cf_write`. It serves the registry proof (`anc.dev`, `v=MCPv1;`) and Glama's claim (`_glama-claim.anc.dev`).
- KTD10. **The registry key is generated once and kept in 1Password.**
  - An Ed25519 key is generated once, and its private half goes into 1Password through the `/1password` skill's scripts. It is never printed.
    - `openssl genpkey -algorithm Ed25519` writes the PEM into a `mktemp -d` directory outside every repo tree. The TXT value comes from `openssl pkey -pubout`, which prints only the public half. The PEM is stored, then removed with the `/1password` skill's `stage_secret.sh shred --prefix <dir>`, which overwrites it; `trash` would keep a plaintext copy in the Trash.
    - The login passes the key the way the registry's `authentication.mdx` gives it: the hex private key goes in the `MCP_PRIVATE_KEY` environment variable of the one `mcp-publisher login dns --domain anc.dev` command. That command reads it from 1Password through a command substitution, never echoes it into a variable, and never passes it as an argument.
  - Each publish session logs in again, because a registry token lasts five minutes. The registry accepts a signature from any valid key published for the domain.
  - A rotation publishes the new record before it removes the old one, since a stale record can break verification. `publish.sh` updates a matching record in place, so a rotation is a runbook step outside it: create the new record, publish with the new key, then delete the old record.
- KTD11. **One signed-in browser profile, one agent at a time.**
  - gstack's headed browser keeps sign-ins in a persistent profile. `CHROMIUM_PROFILE` pins it to `$HOME/.gstack/mcp-listings-profile`, outside every repo tree, because the default profile is per checkout and a slot clone starts signed out.
  - Brett signs in there once per site. Agents then drive the same profile one at a time, since a profile holds one live browser. agentnative-site-prime runs the browser steps of U13, U16 and U17 one after another; a second launch fails on Chromium's profile lock.
  - Each form runs as one `$B chain` (`docs/solutions/workflow-issues/gstack-browse-gives-each-timeout-wrapped-call-a-new-tab-and-writes-gstack-at-the-cwd-git-root.md`). The browser launches from a shell that exports no secrets.
  - A challenge goes to `$B handoff`, and the agent continues with `$B resume` once Brett clears it.
  - The profile holds live sessions, so when U18 ends the agent signs out of every O5 site in it, then removes it.
- KTD12. **Two published constants, both on anc.dev.** `src/shared/operator-contact.ts` holds `SUPPORT_CONTACT_EMAIL = 'support@anc.dev'` and `SECURITY_CONTACT_EMAIL = 'security@anc.dev'`. The JSON-LD `contactPoint`, `ai.txt`, `/auth.md` and the failure alerts read the support constant; the support, terms and privacy pages carry the literal support address in their markdown, which serves unchanged to the `.md` twins and `llms-full.txt`, and `tests/support-pages.test.ts` holds each built page, its twin and `llms-full.txt` to the constant. `security.txt` reads the security one. Each address needs its own Email Routing rule, which the runbook (U7) says. Alerts to an anc.dev address count toward Email Sending's included monthly quota on Workers Paid, since the address is not a verified destination.
- KTD13. **Listings name the repository as it is named on the day of submission.** The sibling plan renames this repo to `brettdavies/agentnative` after the spec repo leaves that name. Until then, that name points at the spec repo, so no listing uses it early. GitHub redirects the old URL to the new one while no repository takes the old name. After the rename, U19 updates the listings that show the repo. No submission waits for the rename except a repo-keyed channel whose entry cannot be edited after submission (Decision 5). Decision 5 settles the listings keyed on the repository URL: the catalog marks each one, and each either waits for the rename or is edited after it.
- KTD14. **Descriptions say what an agent can observe, in a fixed order.**
  - Order:
    1. A purpose sentence naming the surface: CLI registry, CLI scorecard, website, principle or spec.
    2. A routing sentence naming each sibling by its exact tool name.
    3. The inputs.
    4. What it returns, including the miss shape and `next_tool`.
    5. Cost and side effects, for metered tools only.
    6. Failure shapes.
  - What leaves the descriptions: binding names, storage names, environment-variable names and `cf-connecting-ip`. They move to `content/mcp-skill.md`, which already names the limiter bindings.
  - No command or steering words. Glama rewards named siblings, while Google and OpenAI penalize "always", "must" and cross-product steering.
  - The `tools` array stays at or under its 2026-12-12 size (19,479 bytes at `https://anc.dev`), keeping room for the 13 pending `outputSchema` declarations under the 36,864-byte budget.
  - Each description stays at or under 2,048 UTF-8 bytes, the warn record a tool-registry check reports (`src/worker/mcp/client-limits.ts`).
- KTD15. **Removal is surface-only (Decision 1).** The MCP registration and its tests go. The shared core (`patchWebListing`, `decidePublicListingWrite`, the flip budget) stays for the browser path. `audit_website`'s refusal of a `public_listing` argument and the instructions hand off to the URL `auditPath` builds (`src/shared/audit-routes.ts`), in message text. `NextStep.action` in `src/shared/audit-envelope.ts` gains no value, because a prose handoff needs no contract change.
- KTD16. **The demo video is a capture of a real client using the production server.** Claude Code on Brett's paid plan, connected to `https://anc.dev/mcp`, runs four of U3's routing prompts. The `cli-demo-video` skill animates only that captured output and encodes it, and the file is served from anc.dev as a static asset. Recording waits for the first release so the video shows the served descriptions and URL.
- KTD17. **Listed directory origins reach the read tools only.** This revises KTD-10 of `docs/plans/2026-06-05-001-feat-mcp-endpoint-plan.md` and AGENTS.md's "Origin posture" for one case (Decision 4).
  - **Allow-list.** `MCP_BROWSER_ORIGINS` in `src/worker/mcp/browser-origins.ts` holds exact origins, each with its evidence beside it. It holds one: `https://glama.ai`. Glama's FAQ says its Inspector "is web-based" and "requests go from your browser to the MCP server" (`https://glama.ai/mcp/faq#faq-test-or-debug-mcp-server`, read 2026-12-12), and the Inspector lives at `https://glama.ai/mcp/inspector`. A POST with `Origin: https://glama.ai` drew 403 `-32000` on 2026-12-12. No other open channel in Appendix A was found testing from a browser. An origin joins only through a revision of this KTD with its evidence.
  - **Match and routing.** The SDK's `allowedOriginHostnames` matches hostnames only, so the Worker shell decides: an `Origin` equal to a listed origin byte for byte goes to a second cached handler (`handlerCacheKey` gains the browser flag) whose `allowedOriginHostnames` adds the listed hosts. Every other request goes to the default handler, which keeps `localhostAllowedOrigins()` only, so `http://glama.ai`, a port, a subdomain, a suffix host, `null`, the site's own origin and every other origin keep today's 403 `-32000`. A request with no `Origin`, or a localhost one, is unchanged.
  - **Budget policy: the read tier only.** In the browser handler every tool whose `readOnlyHint` is false (`score_cli` and `audit_website` after U2) answers `audited: false` with a message that names the browser origin as the reason and says no stored scorecard exists for the input, and carries no `next_tool` (a `get_scorecard` miss would point back at `score_cli`; a stored scorecard still comes back as data before the refusal), and draws no unit from `MCP_AUDIT_LIMITER`, `WEB_AUDIT_LIMITER_IP`, the hourly KV windows or the per-domain follow budget. A visitor's live-audit budget is unreachable from a listed origin by construction. Chosen over a separate budget not keyed on the visitor's IP: a budget keyed on the origin is shared by every visitor to that site, so one page could spend it for all of them; any script on that origin could still start fresh audits; and it needs new limiter bindings and KV windows. A directory's "try it" needs only the read tier.
  - **Request bucket.** Listed-origin requests still pass `MCP_LIMITER` on the visitor's IP key, the 60 per 60 seconds an agent on that IP also draws from. The invariant covers the audit budget; this bucket spends nothing metered and refills within a minute, so it stays as it is.
  - **CORS.** `OPTIONS /mcp` from a listed origin with `Access-Control-Request-Method: POST` or `GET` answers 204 with `Access-Control-Allow-Origin: <that origin>`, `Access-Control-Allow-Methods: POST, GET`, `Access-Control-Allow-Headers: content-type, accept, mcp-protocol-version, mcp-method, mcp-name`, `Access-Control-Max-Age: 600` and `Vary: Origin`. Any other `OPTIONS /mcp` keeps today's fall-through 404 with no `Access-Control-*`. Every response the `/mcp` branch returns to a listed origin, from any layer (shell error, SDK, tool result, the kill-switch 503), carries `Access-Control-Allow-Origin: <that origin>` and `Vary: Origin`, added after `coerce-json-response.ts` strips the SDK's `Access-Control-*`; no other response carries one. No credentials header is sent, since the endpoint reads no cookies. GET is in the preflight because the SDK client opens a GET stream after `notifications/initialized` with `mcp-protocol-version` set; allowed, that GET reaches the existing 405, which the client reads as no stream offered, rather than a CORS error the Inspector shows.
  - **Log.** The `mcp.request` record gains `browser_origin: true` for a listed-origin request.

### Assumptions

Agent bets, not confirmed by Brett:

- The directories that copy the registry pick the server up within a day of U10. Glama listed streamable-HTTP-only entries within minutes in a 2026-12-12 sample.
- The xAI form and Claude's "Company" step accept an individual. If either refuses, the channel is skipped under R5.
- Claude's directory wants at least three working example prompts. The vendor research read this in Anthropic's Software Directory Policy 3.B; the submission page does not repeat it, so the portal's Use cases step confirms it.
- A terminal capture of a real MCP client satisfies OpenAI's walkthrough requirement. If OpenAI asks for ChatGPT itself, Brett records one in ChatGPT's developer mode.
- Brett can reach a display on the machine that runs the browser for the one-time sign-ins. If not, U13's first step settles where the profile runs.
- The review times the channels state hold well enough to set KTD7's windows.

### High-Level Technical Design

The phases and their gates:

```mermaid
flowchart TB
  DEC[Decisions 1 to 4 answered] --> PR1[PR1: U2 to U7, U20 merged to dev]
  REC[U1: catalog, copy sheet, ledger on dev]
  PR1 --> REL1[Release 1 to main]
  REL1 --> GATE{U9: served state matches the build?}
  MAIL[U8: support@anc.dev forwards] --> GATE
  GATE -->|"?v= fetch differs: wrong build"| FIX[fix forward in a new release]
  GATE -->|"only the plain fetch differs: stale edge"| WAIT[wait out s-maxage, compare again]
  GATE -->|yes| REG[U10: publish dev.anc/anc]
  REG --> FED[U13: registry-fed directories and GitHub registry]
  REG --> API[U14: API and MCP submit]
  REG --> PRS[U15: PRs and issues]
  FED --> FORMS[U16: web forms]
  API --> FORMS
  PRS --> FORMS
  FORMS --> STORES[U17: Claude, xAI, OpenAI]
  REG --> PR2[PR2: U11 Glama backlink, U12 demo video]
  PR2 --> REL2[Release 2 to main]
  REL2 --> C26[C26: punkpeye remote list PR]
  REL2 --> C04[C04: OpenAI]
  REC --> FED
  STORES --> RECHECK[U18: rechecks until listed or refused]
  RENAME[repo rename lands] --> U19[U19: update listings that show the repo]
```

A channel's states in the ledger (Appendix A.4):

```mermaid
stateDiagram-v2
  state "not-started" as ns
  state "needs-operator" as op
  [*] --> ns
  ns --> prepared
  ns --> skipped
  prepared --> op
  op --> prepared
  op --> submitted
  prepared --> skipped
  prepared --> submitted
  prepared --> error
  error --> prepared: new decision row
  submitted --> op
  submitted --> listed
  submitted --> refused
  submitted --> skipped
  listed --> [*]
  refused --> [*]
  skipped --> [*]
```

The registry publish (U10):

```mermaid
sequenceDiagram
  participant A as Agent
  participant P as 1Password
  participant D as Cloudflare DNS
  participant R as MCP Registry
  A->>A: generate the Ed25519 key (once)
  A->>P: store the private key
  A->>D: add apex TXT "v=MCPv1; k=ed25519; p=..." (KTD9)
  A->>A: read TXT back over DoH, check the AD flag
  A->>A: build server.json (KTD2), mcp-publisher validate
  A->>R: mcp-publisher login dns --domain anc.dev
  R->>D: resolve TXT anc.dev
  R-->>A: token, five minutes
  A->>R: mcp-publisher publish
  A->>R: GET versions/latest: active, isLatest
```

### Operator steps

Everything Brett does, by unit:

| # | Step | Unit |
| --- | --- | --- |
| O1 | Answer any decision a unit raises, through agentnative-site-prime. | any |
| O2 | Approve every site PR merge and release: PR1, PR2, and the later ones the Goal Capsule lists; read and approve the terms text in PR1. | U2 to U7, U20, U9, U11, U12, U17, U19 |
| O3 | Send one test message to `support@anc.dev` from a mailbox outside anc.dev that is not the forward's destination, since some providers hide a forwarded copy of a message the same account sent, and confirm it arrived. Click Cloudflare's verification link only if U8 step 2 finds the destination unverified. | U8 |
| O4 | Create a Cloudflare token with Email Routing Addresses Read, Email Routing Rules Edit, Zone Settings Edit and DNS Read on anc.dev, if no token in 1Password has them. The environment's token lacks Email Routing read: `wrangler email routing addresses list` answered error 10000 on 2026-12-12. | U8 |
| O5 | Sign in once in the listings browser profile, and again when a session expires: Glama, claude.ai, the xAI form, platform.openai.com, and each U16 channel that needs an account. | U13, U16, U17 |
| O6 | Clear each challenge the ledger marks `needs-operator`. | U13 to U17 |
| O7 | Pass OpenAI's individual verification. | U17 |
| O8 | Click the confirmation links the ledger names, and pass on store review mail. | U14, U16, U17 |
| O9 | Approve any paid option, if one is ever wanted (none is recommended). | Appendix A.3 |
| O10 | Create the Prowl vendor account once, in his own browser, which solves its proof of work at sign-up; agentnative-site-prime then adds the `_prowl-verify` TXT record on anc.dev and completes the claim (Brett, 2026-12-16). | U16 |

### System-Wide Impact

- **MCP surface.** Every client's `tools/list` drops to 13 tools (Decision 1). A client holding a cached list gets the SDK's unknown-tool error (`-32602`) for the removed name. The error itself carries no pointer, because the SDK writes it; the instructions and `/mcp-skill`'s failure table name the audit-page handoff (U2). The release smoke (`scripts/release/mcp-smoke.sh`) and the release checklists carry the count.
- **Browser origins.** `https://glama.ai` reaches `/mcp` from a visitor's browser (U20, KTD17). Its requests reach the read tools only and spend no audit unit; they still count against the visitor's per-IP request bucket (`MCP_LIMITER`, 60 per 60 seconds). Every other browser origin keeps the 403.
- **DNS.** The apex gains Email Routing's MX, SPF and DKIM records and the registry's `v=MCPv1` TXT. `_dmarc` stays `v=DMARC1; p=reject;`. The zone then reads as a mail domain, so the next `harden-email-domain` audit will expect MTA-STS and TLS-RPT rows.
- **Rate limits.** Reviewers who share an egress IP share 5 fresh `score_cli` audits per hour. The reviewer notes give inputs that spend no metered unit, and no limit is raised to pass a review.
- **Operator mail.** Every fresh audit emails the operator, up to 100 a day (`src/worker/audit/notice.ts`). Reviewers calling `audit_website` add to it. Support mail forwards to the same address (Key Decisions: contact), so it arrives among those alerts.
- **Exposure.** Listings show the metered tools to many more scanners (`docs/solutions/architecture-patterns/agent-discovery-surface-describes-never-exposes-abusable-capability.md`). Listing copy says "cache-first, rate-limited" and carries no example call that spends a metered unit.
- **Public records.** The catalog and ledger sit on `dev` of a public repo. They carry no address but `support@anc.dev`, no token and no screenshot.

### Risks and Dependencies

| Risk or dependency | Mitigation |
| --- | --- |
| The registry is in preview and may reset its data. | U18 reads the registry entry on every pass; a reset republishes from U7's runbook. |
| A free-text list shows "Agent Native" next to "AgentNative data exchange". | Decision 2 puts the domain in the name; the registry name `dev.anc/anc` stays distinct. |
| Reviews take weeks; observed: mcp.so 17 days, one ChatGPT listing 22 days. | KTD7's cadence; the ledger shows each channel's age. |
| A store reads `score_cli` and `audit_website` as unauthenticated writes. | Reviewer notes state what those tools store and that nothing changes at the target; a refusal is recorded, not argued. |
| A directory tests from a browser and reports the endpoint broken. | U20 admits Glama's Inspector origin. Another directory's browser origin gets the 403, which the reviewer notes explain, and joins the allow-list only through a KTD17 revision with its evidence. |
| Edge copies of path-keyed files stay stale after a release. | KTD8's cache-busted gate. |
| `docs/plans/2026-12-12-1020-refactor-spec-fold-plan.md` and the skill-onto-site plan both edit `src/build/shell.mjs`, whose footer U6 also edits. | U6 rebases onto whichever merges first; agentnative-site-prime orders the merges. |
| The repository rename lands mid-campaign. | KTD13 and U19. |
| `docs/plans/2026-11-12-2154-feat-mcp-operation-layer-plan.md` (status `proposed`) removes `score_cli`, `get_website_audit` and `audit_website` for `run_audit`, builds its own retired-name answer (its KTD16), and edits `web-listing.ts`, which U2 deletes. | Not a dependency: this plan neither waits for it nor orders itself against it (agentnative-site-prime's call as coordinator, 2026-12-12; Brett may override). Each plan takes the next minor version when it is released (KTD3). Every channel, the reviewing stores included, submits against the tool surface live at submission time. If the operation layer ships later, its renames reach the listings through U19 step 5. Whichever plan ships second rebases onto the other's tool surface. The two plans list retired tool names for different jobs: U2 step 4's `RETIRED_TOOL_NAMES` is a test list that U3's rule reads, and a call to the tool U2 removes gets the SDK's unknown-tool `-32602`; the operation-layer plan's map in `src/worker/mcp/retired-tools.ts` drives a one-release answer that names the replacement call (its KTD16). Whichever plan ships second takes the first one's names rather than keeping a second copy. |
| Brett is unavailable for sign-ins or challenges. | agentnative-site-prime batches `needs-operator` rows into one question set; unblocked channels keep moving. |

### Sources

Primary sources, read 2026-12-12:

- Official registry: `server.schema.json` at `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`; `docs/modelcontextprotocol-io/{authentication,versioning,faq}.mdx` and `internal/validators/utils.go` in `github.com/modelcontextprotocol/registry`; the live API at `https://registry.modelcontextprotocol.io/v0.1/servers`.
- Glama: `https://glama.ai/mcp/faq` and the TDQS rubric at `https://github.com/glama-ai/tool-definition-quality-score`.
- GitHub's registry: `https://github.com/github/github-mcp-server/discussions/1257`.
- Claude: `https://claude.com/docs/connectors/building/submission` and the Software Directory Policy at `https://support.claude.com/en/articles/13145358`.
- OpenAI: `https://developers.openai.com/plugins/deploy/submission.md`, `/deploy/app-review.md`, `/plugin-guidelines.md` and `/build/auth.md`.
- Google: `https://developers.google.com/connected-apps/mcp/server-optimization`.
- Cloudflare Email Routing: `https://developers.cloudflare.com/email-service/get-started/route-emails/` and the `email_routing` API reference.
- Each channel's own submit page, CONTRIBUTING file or `llms.txt`, as Appendix A lists.

Repo: `src/shared/mcp-discovery.ts`, `src/worker/mcp/` (tools, `instructions.ts`, `client-limits.ts`), `src/build/11a-discovery-emit.mjs`, `src/shared/operator-contact.ts`, `scripts/dns-aid/publish-anc-dev.sh`, `scripts/favicon/generate.ts`, `src/build/07-subpages.mjs`, `tests/mcp-tool-contract.test.ts`, `tests/mcp-client-limits.test.ts`.

Learnings: `docs/solutions/best-practices/mcp-clients-cut-instructions-and-tool-descriptions-at-versioned-lengths.md`, `.../mcp-server-identity-rides-serverinfo-on-legacy-and-result-meta-on-modern-lane.md`, `docs/solutions/conventions/audit-every-callee-before-declaring-mcp-tool-behavior-hints.md`, `docs/solutions/documentation-gaps/tool-count-in-release-checklists-and-smoke-script-is-tied-to-no-test.md`, `docs/solutions/conventions/new-content-page-requires-three-registrations-2026-05-21.md`, `docs/solutions/integration-issues/cloudflare-svcb-https-dns-api-needs-structured-data-object.md`, `docs/solutions/tooling-decisions/onboard-cloudflare-email-sending-on-a-subdomain-not-a-workspace-apex.md`, `docs/solutions/integration-issues/cloudflare-browser-integrity-check-refuses-stdlib-agent-clients-1010.md`.

---

## Implementation Units

### Unit Index

| U-ID | Title | Key files | Depends on |
| --- | --- | --- | --- |
| U1 | Channel catalog, copy sheet and ledger | `docs/research/mcp-listings/` | none |
| U2 | Retire `set_website_public_listing` from MCP | `src/worker/mcp/tools/`, count sweep | none |
| U3 | Rewrite the tool descriptions and reviewer notes | `src/worker/mcp/tools/*.ts`, `content/mcp-skill.md` | U2 |
| U4 | Server identity: name, version, icons, support contact | `src/shared/mcp-discovery.ts`, `src/shared/operator-contact.ts` | U5 |
| U5 | Square logos | `scripts/favicon/generate.ts`, `public/` | none |
| U6 | Terms, support and privacy pages | `content/`, `src/build/07-subpages.mjs` | U4 |
| U7 | Registry tooling and the listings runbook | `scripts/mcp-registry/`, `scripts/dns-txt/`, `docs/runbooks/mcp-listings.md` | U4 |
| U8 | Forward `support@anc.dev` | zone config, runbook | U7 |
| U9 | Release 1 and the served-state gate | release overlay | PR1; U8 before the gate passes |
| U10 | Publish `dev.anc/anc` to the registry | none in repo | U9 |
| U11 | Link anc.dev to its Glama connector | `content/support.md` | U10 |
| U12 | Demo video | `public/media/`, `src/build/01-assets.mjs`, `src/worker/headers.ts` | U9 |
| U13 | Registry-fed directories and GitHub's registry | ledger | U10, U1 |
| U14 | API and MCP submit channels | ledger | U10, U1 |
| U15 | PR and issue channels | ledger | U10, U1 |
| U16 | Web forms | ledger | U13 to U15 |
| U17 | Stores that review | ledger; for C04, `public/.well-known/`, `src/build/01-assets.mjs`, `src/worker/index.ts` | U16, U12 for C04 |
| U18 | Rechecks until listed or refused | ledger | U13 to U17 |
| U19 | Update listings after the repository rename or a tool-surface change | ledger, `src/shared/mcp-discovery.ts` | the rename; a surface-changing release |
| U20 | Admit listed directory origins to the read tools | `src/worker/mcp/`, `src/worker/index.ts`, `AGENTS.md`, `docs/runbooks/mcp-wire-protocol.md`, `content/mcp-skill.md` | U2, U3 |

### Records (dev-direct, no PR)

### U1. Channel catalog, copy sheet and ledger

- **Goal:** the records every submission reads and writes exist on `dev`.
- **Requirements:** R2, R4, R11, R12.
- **Dependencies:** none. The copy sheet's example prompts wait on U3 and are filled in when it lands.
- **Files:** `docs/research/mcp-listings/README.md`, `docs/research/mcp-listings/channels.yaml`, `docs/research/mcp-listings/copy.md`, `docs/research/mcp-listings/ledger.tsv` (all new).
- **Approach:**
  1. Seed `channels.yaml` with one entry per Appendix A.1 and A.2 row, in Appendix A.4's catalog shape. Keep the source's own words for each deciding rule (KTD4).
  2. Write `copy.md`:
     - the display name;
     - descriptions by length class: 30 characters (OpenAI `shortDescription`), 100 (registry, mcp.directory), one sentence of at most 120 ending in a period (C26), 200 (AgenticSkills, Claude one-liner), 40 to 220 (AllMCPs), 2,000 and 4,000 (Claude, OpenAI long text);
     - categories and tags per channel;
     - the URLs: endpoint `https://anc.dev/mcp`, homepage `https://anc.dev`, docs `https://anc.dev/mcp-skill`, privacy, terms, support, logos, repository and subfolder;
     - `auth: none`, and in every description class longer than 100 characters the plain fact that the server needs no account or API key;
     - the connect lines, copied from the served "Connect a client" section of `/mcp-skill` (U3), never typed fresh; a form's install, config or usage field takes them;
     - the contact `support@anc.dev`;
     - the example prompts and reviewer notes from U3, with a zero-cost cached read first, so the first prompt a reviewer or developer tries spends no metered unit.
  3. Derive every description from `MCP_SERVER_DESCRIPTION`, in `BRAND.md`'s voice: no marketing register, no superlatives, no other product's name.
  4. Write `ledger.tsv` with its header only, and `README.md` with Appendix A.4's formats, its one-line query for due and `needs-operator` channels, and KTD5's rule that only agentnative-site-prime appends.
- **Test expectation:** none, because these are data files on a dev-only path; U13 is their first reader.
- **Verification:** every Appendix A channel has one catalog entry; every copy string fits its class, counted in characters; no string names another product or uses a word KTD14 bans.

### PR1: Site prerequisites

Waits on: nothing to start building; Brett approves the merge (O2).

### U2. Retire `set_website_public_listing` from the MCP surface

- **Goal:** the MCP server exposes no unauthenticated write, and an agent asked to list a site hands the person the audit page. Decision 1 settles the removal (KTD15).
- **Requirements:** R19.
- **Dependencies:** none.
- **Files:**
  - Remove: `src/worker/mcp/tools/web-listing.ts` and `tests/web-listing-mcp-tool.test.ts` (with `trash`).
  - Modify: `src/worker/mcp/tools/index.ts`, `src/worker/mcp/tools/web-audit.ts`, `src/worker/mcp/tools/web-tool-results.ts`, `src/worker/mcp/instructions.ts`, `src/build/11-mcp-catalog.mjs`, `content/mcp-skill.md`, `content/_audit-web.md`, `content/web-scorecard-schema.md`, `AGENTS.md`, `scripts/release/mcp-smoke.sh`, `RELEASES-PREFLIGHT.md`, `RELEASES-POSTFLIGHT.md`, `docs/runbooks/mcp-operator.md`, `docs/runbooks/mcp-wire-protocol.md`, `docs/runbooks/web-audit-operations.md`, `wrangler.jsonc`, `src/worker/index.ts`, `src/worker/audit-web/public-listing.ts`, plus every other file `git grep -n set_website_public_listing` names outside `docs/plans/` and the changelogs.
  - Tests: `tests/helpers/mcp-tools.ts`, `tests/mcp-tool-contract.test.ts`, `tests/worker-mcp.test.ts`, `tests/web-audit-mcp-tools.test.ts`, `tests/e2e/mcp.e2e.ts`, `tests/e2e/web-audit.e2e.ts`.
- **Approach:**
  1. Drop the registration and its file. Keep `patchWebListing`, `decidePublicListingWrite` and the flip budget, which `src/worker/audit/api.ts` still uses.
  2. Rewrite `audit_website`'s `public_listing` refusal and the instructions' listing line to hand off to the URL `auditPath({ lane: 'web', target })` builds, in prose that tells the agent to give the person that URL, where the audit form's "List this site on the public web leaderboard" box sets the listing (`src/build/audit-form.mjs`). The `-32602` row of `content/mcp-skill.md`'s "When things fail" table adds that a call naming `set_website_public_listing` gets that code, and that the audit page is the handoff.
  3. Sweep the count in every literal form: `14 tools`, `Fourteen`, `fourteen`, `"14"`, `expect: 14`, `count: 14`, following `docs/solutions/documentation-gaps/tool-count-in-release-checklists-and-smoke-script-is-tied-to-no-test.md`.
  4. Create `RETIRED_TOOL_NAMES` in `tests/helpers/mcp-tools.ts` holding `set_website_public_listing`; U3's retired-name rule reads it. If the operation-layer plan has shipped first, `RETIRED_TOOL_NAMES` also takes its three retired names from that plan's map in `src/worker/mcp/retired-tools.ts` rather than repeating them (Risks and Dependencies).
  5. The PR body's changelog names the removal and the handoff.
- **Patterns to follow:** `tests/helpers/mcp-tools.ts` writes expected names out by hand; `docs/solutions/conventions/mcp-tool-raw-zod-shape-advertises-no-additionalproperties-and-strips-unknown-keys.md` for refusing a retired input.
- **Test scenarios:**
  - `tools/list` on both lanes returns 13 tools, none named `set_website_public_listing`.
  - A `tools/call` naming the removed tool returns the SDK's unknown-tool error, on both lanes.
  - `audit_website` with `{ url: "example.com", public_listing: true }` returns `isError: true` with text that contains `/audit?lane=web&target=example.com` and the box's label, and names no retired tool.
  - The browser path still writes the flag: an existing `POST /api/score` listing test passes unchanged.
  - `TOOL_COUNT`, `content/mcp-skill.md`'s count sentence and `registered_tool_names` agree at 13.
- **Verification:** the count sweep finds no stale literal; `scripts/release/mcp-smoke.sh` expects 13; record whether a `get_website_audit` hit exposes `public_listing`, so an agent can report the current state (record it only; adding the field is out of scope).

### U3. Rewrite the tool descriptions, parameter text and reviewer notes

- **Goal:** every description routes an agent to the right sibling, carries only facts an agent can observe, and passes the stores' and Glama's rules within the client limits.
- **Requirements:** R6.
- **Dependencies:** U2.
- **Files:**
  - Modify: `src/worker/mcp/tools/registry.ts`, `principles.ts`, `spec.ts`, `scorecard-read.ts`, `scorecard-audit.ts`, `web-audit.ts`, `web-remediation.ts`; `src/worker/mcp/instructions.ts`; `src/worker/mcp/client-limits.ts`; `content/mcp-skill.md`; `src/build/11a-discovery-emit.mjs` (the `auth.md` rate-limit paragraph).
  - Tests: `tests/helpers/mcp-tools.ts` (new `EXPECTED_TOOL_SIBLINGS`; U2's `RETIRED_TOOL_NAMES`), `tests/mcp-tool-contract.test.ts`, `tests/mcp-client-limits.test.ts`, `tests/worker-mcp.test.ts`, `tests/web-audit-mcp-tools.test.ts`, `tests/build-discovery-emit.test.ts`, `tests/build.test.ts`.
- **Approach:**
  1. Re-read the Claude Code and OpenAI sources `client-limits.ts` cites (read 2026-11-11) and update any record that moved.
  2. Measure the served strings with the recipe in `tests/mcp-tool-contract.test.ts`'s env setup, and record the `tools` array bytes before the change.
  3. Rewrite each description in KTD14's order. Disambiguate, ranked by the cost of a wrong pick:
     - `get_scorecard` vs `score_cli`;
     - `get_website_audit` vs `audit_website` vs `list_website_audits` (the board is not a lookup);
     - `list_tools`, `get_tool` and `search_tools`, opening with "anc.dev's curated CLI registry"; `search_tools` has no name search;
     - `get_principle` vs `get_spec_section`;
     - `get_web_remediation` vs a row's inline remediation;
     - the CLI lane vs the web lane by target shape.
  4. `score_cli` states one quota: 5 fresh audits per hour per IP. `bypass_cache`'s text says it has no effect on anc.dev.
  5. Keep `FOLLOW_DISCLOSURE` and `FOLLOW_DISCLOSURE_SHORT` verbatim, with `audit_website`'s routing clause inside sentence one or after the disclosure (`tests/mcp-client-limits.test.ts`).
  6. Correct the instructions' shared-limit sentence: 60 requests per 60 seconds per IP on the legacy lane, per tool and IP on the modern lane. Keep the pinned order and windows.
  7. Rewrite `content/mcp-skill.md`'s rate-limit section to name every counter an agent can trip: 60 per 60 s per IP; `score_cli` 5 per hour per IP; `audit_website` a per-IP burst plus 30 per hour per IP; about 30 followed audits per hour per declared domain. Add a "Calling every tool without spending a metered unit" list with zero-cost inputs, the kill-switch names the descriptions dropped, and which browser origins reach the endpoint and what they may call (U20, KTD17). Mirror the counters in `auth.md`.
  8. Open `content/mcp-skill.md` with a short "Connect a client" section above the curl quick starts: the endpoint, `auth: none`, and one add line per client the listings name. Claude Code's is `claude mcp add --transport http anc https://anc.dev/mcp`; Codex, Cursor and VS Code each take the form their own docs give on the day, and the PR body records each doc URL and read date. `/mcp-skill` is the website and docs URL on every listing, and today its first screen is raw JSON-RPC, so a developer arriving from a listing has to work out their client's config from the endpoint alone.
  9. Add four contract rules over the served `tools/list`:
     - each description names each sibling `EXPECTED_TOOL_SIBLINGS` lists;
     - no description, instruction or tool-result message names a tool absent from `tools/list`, using `RETIRED_TOOL_NAMES`;
     - the banned words in each description: `ALWAYS`, `NEVER`, `MUST`, `CRITICAL`, `IMPORTANT` matched as whole uppercase words; "you must", "always call", "call this first", "prefer this", `best`, `fastest`, `official` matched as whole words in any case; an acronym allow-list (MCP, JSON, URL, HTTP, API, CLI, ID). The standard's RFC 2119 level names are data, not steering, so `MUST / SHOULD / MAY` and `must/should/may` pass where a description names the levels (`list_principles` and `get_principle` do today, `src/worker/mcp/tools/principles.ts:38` and `:51`);
     - each description is at most 2,048 UTF-8 bytes.
  10. Re-measure after every wording change. The PR body records the `tools` array bytes before and after.
  11. Run a judged TDQS pass with Glama's open rubric in a Claude Code session on Brett's paid plan. Target every tool at B or better and none under 3.0.
  12. Run the routing prompt table in Claude Code against local `bun run dev` with `MCP_ENABLED="true"` in `.dev.vars.staging`, and record the first tool each prompt calls. Pass when:
      - "ripgrep's agent-native score" calls `get_scorecard` or `get_tool`, never `score_cli` first;
      - "audit my CLI github.com/o/r" calls `get_scorecard`, then `score_cli` only on a miss;
      - "how agent-ready is example.com" calls `get_website_audit` first;
      - "top-scoring websites" calls `list_website_audits`;
      - "CLIs scoring above 80" calls `search_tools` with `score_min: 80`;
      - "what does principle 3 require" calls `get_principle`;
      - "list my site on the leaderboard" answers with the handoff URL and calls no write;
      - "list the tools this server has", "lint my Python" and "re-audit ripgrep fresh" call no metered tool.
  13. Five passing positives and three negatives become the copy sheet's example prompts and OpenAI's `review.test_cases` (U1, U17). "ripgrep's agent-native score" leads, because a cached read answers at once and spends no metered unit.
- **Execution note:** make each new contract rule fail against one mutated description before trusting it green.
- **Patterns to follow:** `docs/solutions/best-practices/mcp-clients-cut-instructions-and-tool-descriptions-at-versioned-lengths.md`; `EXPECTED_TOOL_ANNOTATIONS` as the hand-written record next to the new maps; hints stay as recorded (`docs/solutions/conventions/audit-every-callee-before-declaring-mcp-tool-behavior-hints.md`).
- **Test scenarios:**
  - Removing `score_cli` from `get_scorecard`'s description fails the siblings rule, naming both tools.
  - A description containing "ALWAYS call" fails the banned-word rule; one containing "JSON" passes; `list_principles` naming "MUST / SHOULD / MAY requirements" passes.
  - A description naming `set_website_public_listing` fails the retired-name rule; so does the instructions string.
  - A 2,049-byte description fails the size rule.
  - Every description still fits the 4,096 and 16,384 cuts at the longest allowed origin (existing rule).
  - The numbers in `content/mcp-skill.md`'s rate-limit section equal the constants in `instructions.ts` and `src/worker/audit-web/limiter.ts` (extend the literal checks in `tests/worker-mcp.test.ts`).
  - `auth.md` names the same counters (`tests/build-discovery-emit.test.ts`).
  - The `/mcp-skill` HTML and markdown twin open with the "Connect a client" section, which carries `claude mcp add --transport http anc https://anc.dev/mcp` and `auth: none` (`tests/build.test.ts`).
  - Pins that named binding or switch names now assert the facts in their new home, with each dropped pin's reason stated in the PR.
- **Verification:** the routing table passes; the TDQS pass meets its target; the `tools` array is no larger than 19,479 bytes at `https://anc.dev`.

### U4. Server identity: name, version, icons, support contact

- **Goal:** the handshake, both cards and the registry entry carry the decided name, version and square icons, and the site has one support constant.
- **Requirements:** R4, R16, R18.
- **Dependencies:** Decisions 1 and 2, U5.
- **Files:**
  - Modify: `src/shared/mcp-discovery.ts` (`MCP_SERVER_TITLE`, `MCP_SERVER_VERSION`, the `icons` list, new `MCP_SERVER_REPOSITORY`), `src/shared/operator-contact.ts` (`SUPPORT_CONTACT_EMAIL`), `src/build/shell.mjs` (JSON-LD `contactPoint`).
  - Tests: `tests/worker-mcp.test.ts`, `tests/build-discovery-emit.test.ts`, `tests/wrangler-config.test.ts`, `tests/e2e/discoverability.e2e.ts`, `tests/e2e/mcp-card.e2e.ts`.
- **Approach:**
  1. Set the title to "Agent Native (anc.dev)" (Decision 2) and bump the version to the next minor (Decision 1, KTD3).
  2. List the icons as the 512x512 PNG, then `apple-touch-icon-180.png`, then the new SVG, with no `theme` (`docs/solutions/best-practices/mcp-server-identity-rides-serverinfo-on-legacy-and-result-meta-on-modern-lane.md`).
  3. Add `MCP_SERVER_REPOSITORY` with the repository's current URL and subfolder `src/worker/mcp` (KTD13).
  4. Add `SUPPORT_CONTACT_EMAIL` and point the JSON-LD technical-support `contactPoint` at it (KTD12).
  5. The JSON-LD `SoftwareApplication` node `#mcp-server` in `src/build/shell.mjs` takes its `name`, `description` and `softwareVersion` from `MCP_SERVER_TITLE`, `MCP_SERVER_DESCRIPTION` and `MCP_SERVER_VERSION`. It holds its own literals today (`'anc.dev MCP server'` and the spec version), which Decision 2's name would leave behind (KTD1).
- **Test scenarios:**
  - Legacy `initialize`, `server/discover` and a modern `tools/list` `_meta` all carry the new title and version, on two origins in sequence.
  - The SEP-2127 card validates against the vendored schema, and its title, description, version and icons equal `serverInfo`.
  - `icons[0]` is the 512x512 PNG with `mimeType: image/png`, `sizes: ["512x512"]` (an array, as `McpServerIcon` and the registry's icons declare it), and a URL that follows the request origin.
  - The SEP-1649 card carries the new version.
  - `tests/wrangler-config.test.ts` pins `SUPPORT_CONTACT_EMAIL`, and `wrangler.jsonc` names it nowhere.
  - The built homepage JSON-LD names `support@anc.dev` as the technical-support contact, and its `#mcp-server` node's name, description and version equal the handshake's.
- **Verification:** the card and the handshake agree on every field (`docs/solutions/best-practices/mcp-sdk-v2-defaults-listchanged-true-so-a-stateless-server-must-declare-false.md`).

### U5. Square logos

- **Goal:** anc.dev serves a 512x512 PNG, a 400x400 PNG and an SVG of the existing mark that store UIs render on light and dark backgrounds.
- **Requirements:** R16.
- **Dependencies:** none.
- **Files:** `scripts/favicon/generate.ts`; new `public/logo-512.png`, `public/logo-400.png`, `public/logo.svg`; `src/build/01-assets.mjs` (copy lines); `tests/favicon.test.ts`.
- **Approach:**
  1. Extend the deterministic Sharp generator: opaque square PNGs flattened onto `ACCENT_HEX`, as `apple-touch-icon-180.png` already is.
  2. Write an SVG with explicit `width`, `height` and `viewBox` and its fills as attributes, with no `<style>` and no dark-mode branch, because a sanitizer that strips `<style>` renders such a mark blank.
  3. Add one copy line per file.
- **Patterns to follow:** `scripts/favicon/generate.ts`; `docs/solutions/best-practices/og-deterministic-html-render-pattern-20260430.md` for byte-identical reruns.
- **Test scenarios:**
  - Each PNG has its exact dimensions and no transparent pixel.
  - The SVG has `width`, `height` and `viewBox`, and no `<style>` element.
  - Two generator runs produce byte-identical files.
  - The build copies all three into `dist/`.
- **Verification:** open each file at full size against white and against near-black and confirm the mark reads.

### U6. Terms, support and privacy pages

- **Goal:** anc.dev serves `/terms` and `/support`, and `/privacy` names the support address and says what an MCP call stores.
- **Requirements:** R15, R4.
- **Dependencies:** U4 (`SUPPORT_CONTACT_EMAIL`).
- **Files:** new `content/terms.md` and `content/support.md`; `content/privacy.md`; `src/build/07-subpages.mjs` (`SUB_PAGES`); `src/build/10-sitemap.mjs`; `src/build/shell.mjs` (footer meta links); `src/data/head-dates.json` (via `bun run head-dates`); `tests/build.test.ts`.
- **Approach:**
  1. Terms cover what the service is; acceptable use, including the rate limits and no work-around of them; what an audit does to a third-party target (it fetches public URLs and follows declared hosts within a per-domain budget); that stored results are public; the licenses (spec text CC BY 4.0, code MIT); no warranty; changes; contact.
  2. Support names `support@anc.dev` as the address to write to and says nothing about the address replies come from; where to file issues (this repo for the website, the MCP server and audits; the CLI repo for `anc`); the endpoint, a link to the "Connect a client" section of `/mcp-skill` (U3), and its rate-limit section. The page repeats no connect line, so `/mcp-skill` stays their one source.
  3. Privacy replaces the sentence naming the repository as the contact channel and adds one section: an MCP tool call stores the target it names and the resulting public scorecard; the request log carries no IP.
  4. Write in the standard's voice: present tense, third person, in the shape of `content/privacy.md`. Brett approves the terms text in the PR (O2).
  5. Register each page in the three places `docs/solutions/conventions/new-content-page-requires-three-registrations-2026-05-21.md` names, then run `bun run head-dates`.
- **Test scenarios:**
  - `/terms` and `/support` each build an HTML page and a markdown twin with title, description and URL front matter.
  - Both appear in `sitemap.xml` and under `llms.txt` "## Pages".
  - The footer links both pages.
  - Neither source holds a form widget (`tests/content-no-form-widgets.test.ts`).
  - The privacy twin names `support@anc.dev` and no longer names the repository as the contact.
- **Verification:** the footer and both pages read correctly in light and dark themes on local `bun run dev` (AGENTS.md "Browser-verify").

### U7. Registry tooling and the listings runbook

- **Goal:** an agent can build and validate `server.json`, publish an apex TXT without touching other records, and follow one runbook for the registry, Email Routing, Glama's claim and the ledger.
- **Requirements:** R1, R11 to R13.
- **Dependencies:** U4.
- **Files:** new `scripts/mcp-registry/server-json.ts`, `scripts/dns-txt/publish.sh`, `docs/runbooks/mcp-listings.md`, `tests/mcp-registry-server-json.test.ts`, `tests/dns-txt-publish-script.test.ts`; `AGENTS.md` (one pointer line under "MCP server").
- **Approach:**
  1. `server-json.ts` runs as `bun scripts/mcp-registry/server-json.ts <out-path>` and writes `server.json` there. It refuses a path inside the repository's work tree, so the file is never committed (KTD2).
  2. `publish.sh` implements KTD9 with `scripts/dns-aid/publish-anc-dev.sh`'s inputs, `cf_write` and error output. Each refusal ends with a `reason:` line from a closed set and a `next:` line, and exits non-zero:
     - `missing-input`: an env value or argument is absent; `next:` names it.
     - `ambiguous-match`: more than one record carries the prefix; the ids follow, and `next:` says Brett picks the record that stays, because the script deletes nothing.
     - `cloudflare-error`: the API refused a call; the error body follows, and `next:` says a rerun is safe, because the script lists the records before it writes.
  3. The runbook covers:
     - installing `mcp-publisher` at a pinned release version, checked against that release's checksum file;
     - the key, publish and verify steps (KTD10, U10), and the publish failures an agent meets with the step that clears each: an expired token (log in again), a version already published (bump the patch, KTD3), a `validate` error (fix the generator and rebuild, never edit the file by hand);
     - the Email Routing steps (U8), with the commands Brett runs marked as his;
     - Glama's claim;
     - the ledger formats and KTD6's procedure;
     - KTD7's cadence and the DoH verify block.
  4. `AGENTS.md` gains one line under "MCP server" pointing at the runbook.
- **Patterns to follow:** `scripts/dns-aid/` and its README; `tests/og-setup-script.test.ts` for testing a shell script against a stubbed API.
- **Test scenarios:**
  - `server.json` has `name: dev.anc/anc`, and its title, description, version, website and icons equal `mcpServerMetadata` at `https://anc.dev`.
  - It holds exactly one remote, `streamable-http` at `https://anc.dev/mcp`, and no `packages`.
  - `repository.url` matches the registry's pattern `^https?://(www\.)?github\.com/[\w.-]+/[\w.-]+/?$`, and `subfolder` is `src/worker/mcp`.
  - The description is at most 100 characters and each icon `src` at most 255.
  - With the apex holding a site-verification TXT and an SPF TXT, `publish.sh anc.dev 'v=MCPv1;' ...` creates one record and sends no update or delete for the other two.
  - With one `v=MCPv1;` record present, the script updates that record's id only.
  - With that record's `content` stored inside double quotes, the script still matches it and updates it; it creates nothing.
  - With two present, it exits non-zero with `reason: ambiguous-match`, names both ids, and writes nothing.
  - A Cloudflare error body is printed with `reason: cloudflare-error`, and the exit is non-zero.
  - With `CLOUDFLARE_API_TOKEN` unset, it exits non-zero with `reason: missing-input` before any API call.
  - `server-json.ts` given a path inside the work tree exits non-zero and writes nothing.
- **Verification:** `mcp-publisher validate` accepts the generated file.

### U20. Admit listed directory origins to the read tools

- **Goal:** Glama's in-browser Inspector lists and calls anc.dev's read tools, and no browser origin can start a fresh audit or spend a visitor's audit budget.
- **Requirements:** R21.
- **Dependencies:** U2, which leaves `score_cli` and `audit_website` as the only tools with a write hint; U3, since both edit the tool files and `content/mcp-skill.md`.
- **Files:**
  - New: `src/worker/mcp/browser-origins.ts`, `tests/worker-mcp-browser-origin.test.ts`.
  - Modify: `src/worker/index.ts` (the preflight, the handler choice, the response headers, the log field), `src/worker/mcp/server.ts` (the browser handler), `src/worker/mcp/tools/index.ts`, `src/worker/mcp/tools/scorecard-audit.ts`, `src/worker/mcp/tools/web-audit.ts` (the refusal), `AGENTS.md` ("Origin posture" and the transport-error paragraph), `docs/runbooks/mcp-wire-protocol.md` (the `-32000` row and a CORS section), `content/mcp-skill.md`.
  - Tests: the new file; `tests/worker-mcp.test.ts` and `tests/worker-mcp-dispatch.test.ts` where they pin the 403 or the absent `Access-Control-*`.
- **Approach:**
  1. Add `MCP_BROWSER_ORIGINS` with its one entry and that entry's evidence (KTD17).
  2. In the `/mcp` branch, classify the request's `Origin` as listed (exact match) or not. Answer a listed-origin preflight as KTD17 says; leave every other `OPTIONS` as it is.
  3. Route a listed-origin POST to the browser handler. `getMcpHandler` builds it from the same factory with the browser flag, which `registerTools` passes to the tools whose `readOnlyHint` is false.
  4. Add `Access-Control-Allow-Origin` and `Vary: Origin` to every response the branch returns to a listed origin.
  5. Add `browser_origin` to the `mcp.request` record.
  6. Update `AGENTS.md`, `docs/runbooks/mcp-wire-protocol.md` and `content/mcp-skill.md`: which origins reach the server from a browser, what they may call, and that every other browser origin gets 403 `-32000`.
- **Execution note:** write the Origin-case tests first and watch the listed-origin cases fail against the unchanged code.
- **Size:** about 90 lines of source beyond tests and docs. With U2's removal it stays inside Brett's "some" code change; if it grows past that, the PR says so rather than trimming the invariant.
- **Patterns to follow:** `localhostAllowedOrigins()` and the handler cache in `src/worker/mcp/server.ts`; the kill-switch branches in `scorecard-audit.ts` and `web-audit.ts`; `docs/solutions/design-patterns/bound-agent-native-endpoint-with-rate-limit-and-allowlist-not-origin-check.md`; `docs/solutions/design-patterns/fail-closed-rate-limit-keys-only-on-platform-trusted-ip-header.md`.
- **Test scenarios** (each on the legacy and the modern lane):
  - No `Origin`: `tools/list` answers 200 with no `Access-Control-*` header, and the metered tools behave as today.
  - `Origin: http://localhost:6274`: admitted as today, with no `Access-Control-*` header.
  - `Origin: https://glama.ai`: `tools/list` answers 200 with `Access-Control-Allow-Origin: https://glama.ai` and `Vary: Origin`, and its tools array equals the no-Origin one; `get_scorecard` answers as it does with no `Origin`.
  - `Origin: https://glama.ai` calling `score_cli` on an uncached binary and `audit_website` on an unaudited host: each returns `audited: false` naming the browser origin, and the stubbed `MCP_AUDIT_LIMITER`, `WEB_AUDIT_LIMITER_IP`, `WEB_AUDIT_DOMAIN_LIMITER` and `SCORE_KV` hourly windows record no call.
  - `Origin` set to `http://glama.ai`, `https://glama.ai:8443`, `https://www.glama.ai`, `https://glama.ai.example.com`, `null`, `https://anc.dev` or `https://example.com`: 403 `-32000`, with no `Access-Control-*` header.
  - `OPTIONS /mcp` from `https://glama.ai` with `Access-Control-Request-Method: POST`, and with `GET`: 204 with KTD17's headers. A `GET /mcp` from `https://glama.ai` answers 405 with `Access-Control-Allow-Origin: https://glama.ai`. `OPTIONS /mcp` with no `Origin`, or from `https://example.com`: today's 404, with no `Access-Control-*` header.
  - A listed-origin request that breaches `MCP_LIMITER` (`-32099`), one with malformed JSON (`-32700`), and one with `MCP_ENABLED` off (503) each carry `Access-Control-Allow-Origin: https://glama.ai`.
  - The `mcp.request` record carries `browser_origin: true` for the listed origin and omits it otherwise.
- **Verification:** after release 1, U9 step 5's Origin probes pass, and Glama's Inspector at `https://glama.ai/mcp/inspector`, which needs no sign-in, lists the tools and answers a `get_scorecard` call.

### Operations before the release (no PR)

### U8. Forward `support@anc.dev`

- **Goal:** mail to `support@anc.dev` and `security@anc.dev` reaches the operator's inbox, and the zone changed only by the records Email Routing adds.
- **Requirements:** R18.
- **Dependencies:** U7's runbook section, though U8 may run from the PR branch's copy. It must finish before U9's gate passes, since no submission goes out before mail to the contact arrives (R14); release 1 itself does not wait on it.
- **Files:** none. Zone configuration out of band; the runbook (U7) holds the commands.
- **Approach:**
  1. Check `wrangler --version` reads 4.173 or later before any `wrangler email routing` command. The repo's lockfile pins `wrangler@4.169.1` (`bun.lock`), which predates the command, so these steps run the machine's global `wrangler`, never `bunx wrangler` or `bun run`.
  2. Confirm the destination. List the account's Email Routing destination addresses (`wrangler email routing addresses list`, or `GET /accounts/<account_id>/email/routing/addresses`) with a token from O4. Read the operator's inbox address from the operator's environment at run time, compare its digest with the list, and print only the verdict: present and verified, or not. A missing or unverified entry stops the unit and goes to Brett as one request for Cloudflare's verification click (O3).
  3. Snapshot the zone's DNS records (`GET dns_records`) and preview routing's records (`GET .../email/routing/dns`), following `docs/solutions/tooling-decisions/onboard-cloudflare-email-sending-on-a-subdomain-not-a-workspace-apex.md`.
  4. Enable routing (`wrangler email routing enable anc.dev`).
  5. Create one rule per address with `wrangler email routing rules create anc.dev` or the API: a literal `to` match on `support@anc.dev`, and one on `security@anc.dev`, each forwarding to the destination step 2 matched by digest, so no command line carries the address. The catch-all stays off.
  6. Diff the zone against the snapshot. Any change outside the apex MX, SPF and `cf2024-1._domainkey` is a stop.
  7. Read MX, TXT and DKIM over DoH and confirm the `AD` flag.
  8. Run the `harden-email-domain` audit and record its new expectations; act on none here.
  9. Brett sends one test message to each of `support@anc.dev` and `security@anc.dev` from a mailbox outside anc.dev that is not the forward's destination, and confirms each arrived (O3).
  10. Send one operator email from `alerts@anc.dev` to `support@anc.dev` through the Email Sending REST API and confirm it arrived, since alerts, audit notices and the views digest reach the inbox through Email Sending into Email Routing.
- **Test expectation:** none, because this is zone configuration; step 9 is the proof.
- **Verification:** each test message and the operator email arrived; `_dmarc` still reads `v=DMARC1; p=reject;`; the apex keeps its site-verification TXT.

### U9. Release 1 and the served-state gate

- **Goal:** production serves PR1's changes, and a fetch past every cache layer shows them.
- **Requirements:** R14.
- **Dependencies:** PR1 merged to `dev` for the release; U8 before the gate passes.
- **Files:** none beyond the release overlay agentnative-site-prime builds per `RELEASES.md`.
- **Approach:**
  1. agentnative-site-prime runs the release, including the four live Playwright projects and `scripts/release/mcp-smoke.sh`.
  2. Fetch plain and with `?v=<epoch>`, and compare each with the build: `/mcp/server-card`, `/.well-known/mcp/server-card.json`, `/.well-known/ard.json`, `/llms.txt`, `/auth.md`, and the changed pages every listing links, `/mcp-skill`, `/mcp-skill.md` and `/privacy`, whose HTML class the edge also keeps for a day (`Cloudflare-CDN-Cache-Control: public, max-age=86400`, `src/worker/headers.ts`). A mismatch clears as KTD8 says.
  3. `/terms`, `/support` and `/privacy` answer 200 as HTML and as `.md`; the three logos answer 200 with their types and sizes.
  4. A legacy `initialize` and a modern `tools/list` against `https://anc.dev/mcp` return the new title, version and tool count, with descriptions equal to the build's.
  5. A `POST /mcp` with `User-Agent: Python-urllib/3.12` and with `libwww-perl/6.72` gets 200 (`docs/solutions/integration-issues/cloudflare-browser-integrity-check-refuses-stdlib-agent-clients-1010.md`). A POST with `Origin: https://glama.ai` answers 200 with `Access-Control-Allow-Origin: https://glama.ai`, and one with `Origin: https://example.com` answers 403 `-32000` (U20).
  6. In a fresh Claude Code session, run the "Connect a client" line from the served `/mcp-skill`, then the first example prompt. Record the client version, the first tool called, and the minutes from the add to the first result. This is the listing-to-first-result clock, and its target is under 2 minutes.
  7. Confirm U8's test message arrived, then append the gate row to the ledger: channel `gate`, the release tag in `evidence`, that clock in `note` (Appendix A.4).
- **Test expectation:** none, because this is a release and a check; the release's own gates run.
- **Verification:** every comparison matched: at once, after the TTL wait for a stale edge copy, or on a new release that fixed a wrong build.

### U10. Publish `dev.anc/anc` to the official registry

- **Goal:** the registry lists the server as `dev.anc/anc`, active and latest.
- **Requirements:** R1.
- **Dependencies:** U9.
- **Files:** none in the repo.
- **Approach:**
  1. Generate the key and store it (KTD10).
  2. Publish the apex TXT with `scripts/dns-txt/publish.sh` (KTD9), and read it back over DoH with the `AD` flag.
  3. Build `server.json` from the released `main` and run `mcp-publisher validate`.
  4. Log in with `login dns --domain anc.dev`, then publish.
  5. Verify `versions/latest`, and that `?search=dev.anc` returns the entry.
  6. Append the ledger row for C01.
- **Test expectation:** none, because this is a publish; step 5 is the proof.
- **Verification:** the Success Criteria's registry check passes.

### PR2: Glama backlink and demo video

Waits on: PR1 deployed to production through release 1 (U9), needed before this group can start, since U12 records the production server and U11 links a page that exists only after U10. This group is a separate PR because a later part cannot merge until an earlier part is deployed.

### U11. Link anc.dev to its Glama connector

- **Goal:** an anc.dev page links to Glama's connector page and to the registry entry, which C26 requires.
- **Requirements:** R2 (C26).
- **Dependencies:** U10, and Glama listing the connector (U13 step 1).
- **Files:** `content/support.md`; `tests/build.test.ts`.
- **Approach:**
  1. Add a short "Where the server is listed" section to the support page naming the registry entry `dev.anc/anc` and linking `https://glama.ai/mcp/connectors/dev.anc/anc`.
  2. Later listings are not added here.
- **Test scenarios:** the support page's HTML and twin both carry the Glama connector URL.
- **Verification:** after release 2, the live page carries the link, and that URL is what C26's PR body names.

### U12. Demo video

- **Goal:** a short video of a real client using the production server is reachable at an anc.dev URL.
- **Requirements:** R17.
- **Dependencies:** U9.
- **Files:** new `public/media/anc-mcp-demo.mp4`; `src/build/01-assets.mjs`; `src/worker/headers.ts`; `tests/build.test.ts`, `tests/worker.test.ts`.
- **Approach:**
  1. Capture Claude Code on Brett's plan connected to `https://anc.dev/mcp` running four positives from U3's table, with real output only (KTD16). The capture opens on the "Connect a client" line and then the cached read U3 puts first, so the video shows the whole path from add to first answer.
  2. Animate and encode with the `cli-demo-video` skill, keeping the file under Workers' 25 MiB per-asset limit.
  3. Add the copy line.
  4. Add `mp4` to `isUntwinnedSource` in `src/worker/headers.ts`. Without it the path negotiates: a client the Worker reads as a markdown agent (curl, python-requests, Go's client, with no `Accept` or `*/*`) has its lookup rewritten to `/media/anc-mcp-demo.mp4.md`, which does not exist, and gets the 404 page (`src/worker/index.ts`, the `preferMarkdown` rewrite before `env.ASSETS.fetch`).
- **Test scenarios:**
  - The build copies the video into `dist/media/`, and its size is under 25 MiB.
  - `isRepresentationPinned('/media/anc-mcp-demo.mp4')` is true, so a GET with a curl user agent and no `Accept` is served the video, not the 404 page.
- **Verification:** after release 2, `GET https://anc.dev/media/anc-mcp-demo.mp4` with a curl user agent answers 200 `video/mp4` and plays, and a `Range: bytes=0-1` request answers 206, which Safari needs to play it.

### Submissions (no PR; ledger rows on `dev`)

### U13. Registry-fed directories and GitHub's registry

- **Goal:** the directories that copy the registry list the server, Glama's connector is claimed, and GitHub's registry has the onboarding request.
- **Requirements:** R2, R8, R10, R20.
- **Dependencies:** U10, U1. Decision 3 approves C02's Discussion comment.
- **Files:** `docs/research/mcp-listings/ledger.tsv`, `docs/research/mcp-listings/channels.yaml`.
- **Approach:**
  1. Before O5, confirm Brett can reach the headed browser's display on the machine that runs the profile; if not, settle with him where it runs (Assumptions). Read C21 to C25 at KTD7's checkpoints. When Glama lists the connector, Brett signs in to Glama once (O5). The agent then fetches the claim token and publishes `_glama-claim.anc.dev` with `publish.sh`. Leave "Use Glama listing details as the source of truth" off, so the registry stays the source.
  2. Read Glama's TDQS and Discovery views. A tool under 3.0 becomes a U3 follow-up through a new PR and release (KTD3), not a hand edit at Glama.
  3. At 7 days, use the form fallbacks for C23 and C24 if no page exists. C24's claim works only by email from Brett's mailbox, so the claim is skipped; the listing itself proceeds.
  4. Once the registry entry reads active and latest, post C02's Discussion comment: registry name, version, remote URL and auth, repository, license, a two-line description, and the `curl` proof.
- **Test expectation:** none, because this is operational; each ledger row carries its evidence.
- **Verification:** each channel has a ledger row with a listing URL or its next check.

### U14. API and MCP submit channels

- **Goal:** AllMCPs, Launch MCP and mcpub.dev each get one submission through their API or MCP endpoint.
- **Requirements:** R2, R8, R20.
- **Dependencies:** U10, U1.
- **Files:** the ledger and catalog.
- **Approach:**
  1. C29 AllMCPs: check for an existing entry, call `GET /api/v1/categories`, then send one `POST /api/v1/submit` or one MCP `submit_mcp_server`, with `authType` no auth and `email` `support@anc.dev`. Its terms allow one submission by an AI assistant per server and ban unattended or bulk runs.
  2. C32 Launch MCP: `GET /api/v1/check`, then `POST /api/v1/submissions` with `endpoint_url`, `contact_email` `support@anc.dev`, and `newsletter` `false` (Brett, 2026-12-16). A submission creates an account for that address, and the free path needs 3 upvotes from others, so a listing may never come; KTD7 ends it.
  3. C34 mcpub.dev: one MCP `submit` call. `/.well-known/mcp.json` answers 301 to the SEP-1649 card (`src/worker/mcp/descriptor-paths.ts`), so mcpub's fetch has to follow the redirect; the submit call's answer shows whether it read the card.
  4. Record each id and status URL, and each confirmation mail that arrives (O8).
- **Test expectation:** none, because this is operational.
- **Verification:** each call's response is in its ledger row.

### U15. PR and issue channels

- **Goal:** each approved list and registry repo gets one PR or issue in its own format.
- **Requirements:** R2, R8, R10, R20.
- **Dependencies:** U10, U1; Decision 3 approves each A.1 item. C26 also needs U11 released and Glama's connector badge.
- **Files:** the ledger and catalog; forks under Brett's GitHub account.
- **Approach:**
  1. Before each target, read its CONTRIBUTING file, templates and recent merged PRs, and match the shape exactly. Every install, test, validate or import step a target repo defines (C06's validate and build, C07's `npm test`, C31's validator) runs in a throwaway container (`docker run --rm`) that mounts only the fork's checkout, with no host home, no inherited environment, no `gh` config and no `$HOME/.gstack`. Commits and pushes stay on the host. No third-party script runs in a shell that holds `CLOUDFLARE_API_TOKEN`, a 1Password token or the `gh` login.
  2. One entry per PR. Search the repo for an existing entry first.
  3. Stars go first where required. Decision 3 approves the stars for C26, C31 and C39 and no other.
  4. The targets:
     - C06 Docker: `servers/<name>/{server.yaml, tools.json = [], readme.md}`, remote streamable-HTTP, docs URL `https://anc.dev/mcp-skill`, after Docker's validate and build in the throwaway container. The import test needs Docker Desktop's MCP Toolkit, so it is skipped and the PR body says so (Brett, 2026-12-16).
     - C07 Raycast: one `OFFICIAL_ENTRIES` entry with `remoteUrl`, one CHANGELOG line with `{PR_MERGE_DATE}`, `npm test` in the extension.
     - C27 mcp.so: an issue titled "Submit Remote MCP Server: <name> (dev.anc/anc)" with the fields live issues use.
     - C30 TensorBlock: the `add-mcp-server.yml` form.
     - C31 toolsdk: one `@toolsdk-remote/` JSON file without `auth`, validated with `node scripts/validate-registry.mjs --base origin/main`.
     - C26 punkpeye remote: the three-line entry with the Glama badge and the open-lock marker, and U11's page URL in the PR body. The marker, which the list requires, is the one emoji Brett allows, inside that entry only (Brett, 2026-12-16).
     - C35 to C40: each list's own format.
     - C40 stacklok/toolhive-catalog: the issue at release 1; if the maintainers approve it, the PR's commits carry the DCO sign-off the Goal Capsule allows (Brett, 2026-12-16).
     - C48 awesome-mcp.com: one PR to `Xwordsman/awesome-mcp` in place of the form (Decision 3).
     - C76 Kilo: one PR to `Kilo-Org/kilo-marketplace` (Decision 3).
  5. Commits for these PRs use the configured noreply identity (`docs/solutions/security-issues/never-send-guard-blocks-account-address-in-tool-calls.md`).
- **Test expectation:** none, because this is operational; each target's own CI is the check.
- **Verification:** each PR or issue URL is in the ledger, with its CI result where it has one.

### U16. Web forms

- **Goal:** each form channel gets one filled and confirmed submission in the signed-in profile.
- **Requirements:** R2, R7 to R9, R20.
- **Dependencies:** U13 to U15 started, U1, O5 for the channels that need an account.
- **Files:** the ledger and catalog; local screenshots.
- **Approach:**
  1. Order: C28 mcpservers.org, then C41 to C51 in Appendix A.1's order, except C48, which goes by PR under U15.
  2. Each form follows KTD6 in one `$B chain`.
  3. A GitHub OAuth screen is read before Brett approves it; a request for repository write is refused (R9).
  4. Before the first form, read C76's marketplaces once and add a row for each that has a submission path, or record why not.
  5. C51 Prowl registers through its open API (`POST /v1/register`). After the listing, Brett creates the vendor account once in his own browser (O10), and agentnative-site-prime adds the `_prowl-verify` TXT record on anc.dev and completes the claim, which lifts the 75 score cap and enables benchmarks (Brett, 2026-12-16).
- **Test expectation:** none, because this is operational.
- **Verification:** every form channel has a `submitted`, `needs-operator`, `skipped` or `held-for-rename` row with a screenshot name or reason.

### U17. Stores that review

- **Goal:** Claude's connector directory, the xAI form and OpenAI's plugin directory each receive a complete submission.
- **Requirements:** R2, R5, R7, R20.
- **Dependencies:** U16 under way. C04 also needs U12 released and O7.
- **Files:** the ledger and catalog; the OpenAI package is built in a scratch directory, plus one static challenge file and its test in `tests/agent-readiness-discovery.test.ts` (step 4).
- **Approach:**
  1. C03 Claude: first add the server as a custom connector in Brett's account and call every tool once with the zero-cost inputs. Then fill the portal from the copy sheet: name, one-liner, description, categories, docs, privacy, support, icon, slug, example prompts, the "Company" step as an individual, and the compliance acknowledgments. Each attestation is read back to Brett before sending, because the publisher is accountable for it.
  2. C05 xAI: the form with organization handle `brettdavies` as an individual, MCP URL, square logo URL, testing notes and contact `support@anc.dev`. It covers Grok Bot, Cursor and Grok.
  3. C09 Muse: read the live form once to confirm the business check behind its skip row.
  4. C04 OpenAI:
     1. Build the plugin package (`plugin.json` with `extensions["com.openai"]`, `mcp.json` with one remote and `auth.type: "none"`, icons, U3's five positive and three negative tests, the U12 video URL, release notes).
     2. Upload it and connect the MCP server.
     3. The domain challenge's token ships in its own site PR and release. The dashboard issues it only after the upload, which needs U12's video URL, so it always arrives after PR2 has merged. The PR holds three things:
        - the token as `public/.well-known/openai-apps-challenge`;
        - a copy line in `src/build/01-assets.mjs`, since the build copies `public/` files one by one; the IndexNow key file is the precedent;
        - a Worker branch for that exact path that serves the asset as `text/plain; charset=utf-8`, the way `/.well-known/api-catalog` stamps its type (`src/worker/index.ts`). Static Assets cannot infer a type for an extensionless file. Without the branch the path also negotiates, and a verifier the Worker reads as a markdown agent gets the 404 page (U12 step 4).
        A test beside the `/.well-known/api-catalog` Worker tests in `tests/agent-readiness-discovery.test.ts` asserts that a GET with a python-requests user agent and no `Accept` answers 200 `text/plain` with the token as its body. After the release, the same GET against `https://anc.dev` answers the token before the agent asks OpenAI to verify.
     4. Then Scan Tools and submit for review.
     5. Brett's verified individual name is the developer name.
- **Test expectation:** the challenge-file PR's Worker test (step 4.3); the rest is operational, and the stores' scans are the check.
- **Verification:** each store's status shows the submission in review or listed, and the ledger has it.

### U18. Rechecks until listed or refused

- **Goal:** every submitted channel is read on KTD7's cadence until it ends `listed` or `refused`.
- **Requirements:** R13, R2.
- **Dependencies:** U13 to U17.
- **Files:** the ledger and catalog.
- **Approach:**
  1. Each pass lists the channels whose `next_check` has passed, reads each, and appends one row.
  2. Re-read the registry entry on every pass. While any channel is still open, each pass also re-reads every `listed` channel whose last row is more than 30 days old; a `listed` row carries no `next_check`, so the query never lists it. Each re-read compares the shown name, description and endpoint with the copy sheet (R4); a mismatch gets a row whose `note` names the field, and an edit where the channel allows one.
  3. C33 Manufact is read with GET only; a rescore needs Brett's go.
  4. When every channel has ended, sign out of every O5 site in the browser profile, then remove it (KTD11), and capture what the campaign taught as a `docs/solutions/` entry through `sd-commit-doc`.
- **Test expectation:** none, because this is operational.
- **Verification:** no channel has a `next_check` in the past, and every A.1 channel has ended.

### U19. Update listings after the repository rename or a tool-surface change

- **Goal:** listings that show the repository name the renamed one, and listings follow a tool-surface change released after their submission.
- **Requirements:** R4.
- **Dependencies:** the rename in the sibling plan has landed (steps 1 to 4); a release that changes the tool surface (step 5).
- **Files:** `src/shared/mcp-discovery.ts` (`MCP_SERVER_REPOSITORY`), `tests/mcp-registry-server-json.test.ts`; the ledger.
- **Approach:**
  1. A PR changes `MCP_SERVER_REPOSITORY` and bumps the patch version (KTD3). After its release, publish the new version.
  2. Edit the listings that show the repo and allow an edit: Glama follows the registry; mcp.directory; the PR-based lists that link the repo, each with a one-line PR under Decision 3's approval.
  3. Submit each channel held for the rename (Decision 5) through its unit's procedure (KTD6). If the rename is dropped, each held channel is submitted with the current name the same way.
  4. Record each in the ledger. Old URLs keep redirecting (KTD13).
  5. A release that changes the tool surface after a channel's submission, such as the operation-layer plan's renames, takes the same path. Its PR bumps the minor version (KTD3), and the new version is published after release. The registry-fed directories pick it up from that version. Each store gets an edit or a resubmission where its process requires one, and each listing that copies tool names or example prompts (U3's descriptions, the stores' `review.test_cases`, U12's video) is edited where its channel allows. Record each in the ledger.
  6. Once C03 is listed, Claude Directory Policy 3.H applies: "Developers must notify Anthropic of material changes to their Software's functionality, tool or capability descriptions, data practices, or connected endpoints after inclusion in a Directory. Material changes may be subject to re-review." The session that owns the listings flags each release that changes the server's tools or behavior after C03's listing, Brett sends the notice, and the notice is recorded in the ledger as a C03 row.
- **Test scenarios:** `server.json`'s `repository.url` is the new name and still matches the registry's pattern.
- **Verification:** the registry's latest version carries the new URL.

---

## Verification Contract

| Gate | Command or check | Applies to |
| --- | --- | --- |
| Build then tests, in that order | `bun run build`, then `bun test`, with no `bun run dev` running (a running dev server leaves bundles under `src/og-render/.wrangler/tmp/` that `tests/no-funnel-path-literals.test.ts` scans and fails on) | every site PR |
| Lint and types | `bun run lint`, `bun run typecheck` | PR1, PR2 |
| Head dates | `bun run head-dates`, committed | U6 |
| Contract rules observed failing | each new rule fails against one mutated description first | U3 |
| Description sizes | the measure recipe, before and after, recorded in the PR body | U3 |
| Routing table and TDQS pass | Claude Code against local `bun run dev`, stopped before the full `bun test` | U3 |
| Browser check | light and dark themes on local `bun run dev` | U5, U6 |
| Release gates | `RELEASES-PREFLIGHT.md`, four live Playwright projects, `scripts/release/mcp-smoke.sh` | U9, release 2 |
| Served state | KTD8's plain and cache-busted comparison | U9 |
| Listing to first result | the served "Connect a client" line, then the first example prompt, in a fresh Claude Code session; minutes recorded, target under 2 | U9 |
| Registry file | `mcp-publisher validate` | U10, U19 |
| DNS | DoH read of each new record with the `AD` flag; zone diff against the snapshot | U8, U10, U13 |
| Reviews | PR1: `ce-code-review`, `/devex-review` (new pages and runbook), `/cso` (keys, DNS writes, a write tool leaving the surface, browser origins on `/mcp`); PR2: `ce-code-review`; the challenge-file PR and U19's PR: `ce-code-review` | every site PR |

## Definition of Done

- Global:
  - Every Appendix A.1 channel's last ledger row is `listed`, `refused` or `skipped`, with evidence or reason.
  - Every A.2 row has its reason in the catalog.
  - The registry entry reads active and latest.
  - The browser profile is removed and a `docs/solutions/` entry records the campaign.
  - No abandoned experiment remains in any PR's diff.
- Per unit:
  - U1: every Appendix A channel is in the catalog and the copy sheet fits every limit.
  - U2 to U7 and U20: PR1 merged with its reviews' verdicts in PR comments.
  - U8: the test message arrived.
  - U9: the gate passed.
  - U10: the registry check passed.
  - U11 and U12: PR2 merged and released.
  - U13 to U17: each channel has its submission row, or a `held-for-rename` row (Decision 5); for C04, the challenge path answers its token to a python-requests GET on `https://anc.dev`.
  - U18: no check is overdue.
  - U19: done when the rename has landed and the registry carries the new URL; if the rename is dropped, done when every held channel is submitted with the current name. Step 5 is done for a release when the registry's latest version carries its tool surface and each listing that copies tool names has been edited or recorded as not editable.

---

## Appendix

### A.1 Channels to submit (snapshot of 2026-12-12)

Every row needs U9's gate (R14). "S" marks a fact from a roundup only, which U16 re-reads before acting. Needs: REG is the registry entry active (U10), MAIL is U8, APPR is Decision 3, STAR is a star approved under Decision 3, BACK is U11 released, VID is U12 released, SIGN is Brett's one-time sign-in (O5).

| ID | Channel | Tier | Mechanism | Sign-in | CAPTCHA | Needs | Cost | Unit | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C01 | Official MCP Registry | 0 | CLI (`mcp-publisher`, DNS proof) | none | none | TXT, U7 | free | U10 | registry `authentication.mdx`, `versioning.mdx` |
| C02 | GitHub MCP Registry (github.com/mcp, VS Code gallery) | 1 | Discussion comment, #1257 | GitHub (`gh`) | none | REG active and latest, APPR | free | U13 | github.com/github/github-mcp-server/discussions/1257 |
| C03 | Claude Connectors Directory | 1 | portal form | Brett, paid plan | unknown | MAIL, pages, icon, example prompts | free on his plan | U17 | claude.com/docs/connectors/building/submission |
| C04 | OpenAI plugins (ChatGPT, Codex) | 1 | dashboard, package upload | Brett; individual verification | unknown | VID, challenge file release | free | U17 | developers.openai.com/plugins/deploy/submission.md |
| C05 | xAI marketplace form (Grok Bot, Cursor, Grok) | 1 | form | Brett | unknown | MAIL, logo URL | free | U17 | grok.com/marketplace/submit-a-plugin |
| C06 | Docker MCP Catalog | 1 | PR to `docker/mcp-registry` | GitHub | none | APPR, docs URL | free | U15 | docker/mcp-registry CONTRIBUTING.md |
| C07 | Raycast MCP Registry extension | 1 | PR to `raycast/extensions` | GitHub | none | APPR | free | U15 | raycast/extensions model-context-protocol-registry README |
| C21 | Glama connectors | 2 | registry sync; claim by `_glama-claim` TXT | Brett, Glama | none seen | REG | free | U13 | glama.ai/mcp/faq |
| C22 | PulseMCP | 2 | registry ingest once it reopens | none | n/a | REG | free | U13 | pulsemcp.com/submit (paused since 2026-09-03) |
| C23 | API Tracker | 2 | registry import; form fallback | none | honeypot only | REG | free | U13 | apitracker.io/submit |
| C24 | mcp.directory | 2 | registry import; form fallback (repo URL) | none | none seen | REG | free | U13 | mcp.directory/submit |
| C25 | Eclipse AI Registry | 2 | registry ingest | none | n/a | REG | free | U13 | registry `docs/community-projects.md` |
| C26 | punkpeye/awesome-remote-mcp-servers | 2 | PR | GitHub | none | STAR, BACK, Glama badge, APPR | free | U15 | its CONTRIBUTING.md |
| C27 | mcp.so | 2 | issue on `chatmcp/mcpso` | GitHub | none | APPR | free | U15 | github.com/chatmcp/mcpso/issues |
| C28 | mcpservers.org | 2 | form | none | none seen | MAIL | free | U16 | mcpservers.org/submit |
| C29 | AllMCPs | 2 | API or MCP submit | none | none on the API | MAIL | free | U14 | allmcps.com/llms.txt, /terms |
| C30 | TensorBlock MCP Index | 2 | issue form or PR | GitHub | none | APPR | free | U15 | TensorBlock/awesome-mcp-servers `add-mcp-server.yml` |
| C31 | toolsdk-ai/toolsdk-mcp-registry | 2 | PR, one JSON file | GitHub | none | STAR, APPR | free | U15 | its docs/CONTRIBUTING.md |
| C32 | Launch MCP | 2 | API submit | none; creates an account | none | MAIL; 3 upvotes from others | free | U14 | launchmcp.co/llms-developers.txt |
| C33 | Manufact catalog | 2 | already listed (slug `anc-dev`, 2026-11 note) | none | n/a | none | free; rescore needs a go | U18 | manufact.com/mcp-catalog |
| C34 | mcpub.dev | 2 | MCP `submit` | none | none | `/.well-known/mcp.json` (301 to the SEP-1649 card) | free | U14 | mcpub.dev |
| C35 | mcpHQ/awesome-mcp-servers | 2-tail | PR to `data/servers.json` | GitHub | none | APPR | free | U15 | its CONTRIBUTING, PR #1498 |
| C36 | AIAnytime/Awesome-MCP-Servers | 2-tail | PR, `servers/<name>.json` | GitHub | none | APPR | free | U15 | its CONTRIBUTING, PR #1008 |
| C37 | sylviangth/awesome-remote-mcp-servers | 2-tail | PR to README | GitHub | none | APPR | free | U15 | its CONTRIBUTING |
| C38 | MobinX/awesome-mcp-list | 2-tail | PR to README | GitHub | none | APPR, public repo | free | U15 | its CONTRIBUTING |
| C39 | tolkonepiu/best-of-mcp-servers | 2-tail | PR to `projects.yaml` | GitHub | none | STAR, APPR | free | U15 | its CONTRIBUTING |
| C40 | stacklok/toolhive-catalog | 2-tail | issue template | GitHub | none | APPR; fit for a remote server read at submission | free | U15 | its issue template |
| C41 | AgenticSkills | 2-tail | form; selective | none | unknown | MAIL | free | U16 | agenticskills.io/submit?type=mcp |
| C42 | MCP Market | 2-tail | form, repo queue (S: 4 to 6 weeks) | unknown | Vercel checkpoint | SIGN if asked | free queue | U16 | mcpmarket.com/submit (fetch blocked) |
| C43 | MCP Atlas | 2-tail | form | none | unknown | MAIL | free | U16 | mcpatlas.dev/submit |
| C44 | AIBase | 2-tail | form after an account | Brett | unknown | logo upload of at most 500 KB | free | U16 | mcp.aibase.com/submit |
| C45 | MCP Pub (mcp.pub) | 2-tail | form | none | Turnstile or reCAPTCHA | MAIL, repo | free | U16 | mcp.pub/submit/ |
| C46 | mcprepository.com | 2-tail | form, one repo field | none | none | repo | free | U16 | mcprepository.com/submit |
| C47 | MCP Server Hub (mcpserver.dev) | 2-tail | form | maybe | unknown | none | not stated; read before sending | U16 | mcpserver.dev/mcp-hub |
| C48 | awesome-mcp.com | 2-tail | PR to `Xwordsman/awesome-mcp` (Brett, 2026-12-16) | GitHub | none | APPR, repo | free | U15 | awesome-mcp.com/submit |
| C49 | MCP Server Space | 2-tail | form behind sign-in (S) | Brett | unknown | none | unknown | U16 | mcpserver.space/submit/ |
| C50 | MCP Store | 2-tail | sign-in (S) | Brett | unknown | none | unknown | U16 | mcpstore.co |
| C51 | Prowl | 2-tail | open API registration, then domain claim (Brett, 2026-12-16) | none to register; Brett's vendor account for the claim (O10) | proof of work at vendor sign-up, in Brett's browser | none | free listing | U16 | prowlrank.com/llms.txt |

### A.2 Skipped, deferred, and covered by the registry

| ID | Channel | Disposition and reason | Source |
| --- | --- | --- | --- |
| C08 | Google Connected Apps | skip: none of its nine categories fits a developer tool, a category is permanent, and its MCP ceiling is 2025-11-25 | developers.google.com/connected-apps |
| C09 | Meta Muse | skip: organization verification (S) and "a wrapper around public pages or a list of links alone is not enough"; U17 reads the live form once to confirm | platform.muse.ai/docs |
| C10 | Microsoft 365 Copilot, Copilot Studio | skip: Partner Center business verification; no-auth is not an approved method | learn.microsoft.com/en-us/mcp-servers/mcp-certification |
| C11 | Cursor Marketplace, direct publish | deferred: plugin package; Cursor is reached through C05 | cursor.com/marketplace-publisher-terms |
| C12 | Claude plugin directory | deferred: plugin package | claude.com/docs/plugins/submit |
| C13 | xai-org/plugin-marketplace | deferred: plugin package; a branded plugin from a personal account "will be questioned" | its CONTRIBUTING.md |
| C14 | Gemini CLI extension gallery | deferred: `gemini-extension.json` at a repo root plus a repo topic | geminicli.com/docs/extensions/releasing/ |
| C15 | Perplexity, Mistral | skip: no public listing; users add a custom connector by URL | their connector docs |
| C16 | Zed, Goose | covered by C01: closed to new listings | zed.dev/docs/ai/mcp; aaif-goose/goose AGENTS.md |
| C17 | Windsurf (Devin Desktop), LM Studio | skip: no submission path found | vendor docs (S) |
| C18 | AWS Marketplace, Kiro, Postman | skip: seller or partner programs, or vendor-curated catalogs | vendor docs |
| C19 | Smithery | skip: submissions and accounts closed 2026-10-31; `/new` answers 404; Arcade issues unanswered | smithery.ai/future |
| C20 | Cline MCP Marketplace | skip: repo last pushed 2025-06-24, backlog unattended | github.com/cline/mcp-marketplace |
| C52 | MCP Server Hub (mcpserverhub.com) | skip: no readable form | its submit page |
| C53 | MCP Bundles | skip: a hosted-bundle product, not a server directory | mcpbundles.com |
| C54 | The Clean Site | skip: a product directory of pricing and support facts, not an MCP directory | thecleansite.com/submit/ |
| C55 | HOL Plugins | deferred with the plugin channels | hol.org/plugins |
| C56 | ClaudePluginHub | deferred: plugin package | claudepluginhub.com |
| C57 | github/awesome-copilot | deferred: plugin package with root `plugin.json` and `mcp.json` | its CONTRIBUTING.md |
| C58 | grok-build.directory | deferred: reads a repo's `.mcp.json`, which this repo lacks | cursor/community-plugins README |
| C59 | hesreallyhim/awesome-claude-code | deferred: plugin package | its issue form |
| C60 | jaw9c/awesome-remote-mcp-servers | skip: "Authentication: Must be OAuth 2.0" | its CONTRIBUTING.md |
| C61 | punkpeye/awesome-mcp-servers | skip: installable servers only; remote servers go to C26 | its README |
| C62 | wong2/awesome-mcp-servers | skip: takes no PRs; points at C28 | its README |
| C63 | appcypher/awesome-mcp-servers | skip: archived 2026-05-06 | GitHub |
| C64 | modelcontextprotocol/servers | skip: reference servers only; points at C01 | its README |
| C65 | LobeHub | skip: publishing needs a GitHub grant reported as write on all repos (R9) | Linkly roundup (S) |
| C66 | OpenTools | skip: paid subscription only | opentools.ai/friends/launch-mcp |
| C67 | Claude Market | skip: $29 listing only | claudemarket.ai/submit |
| C68 | AIMCP (aimcp.info) | skip: $9.90 listing plus sign-in | aimcp.info/en/submit |
| C69 | mcp-get | skip: npm and PyPI packages only | its README |
| C70 | mcphub.io, claudedirectory.org, mcpserverspot.com | skip: deployments disabled (HTTP 402) | live fetch |
| C71 | mcp-servers-hub.net, mcpindex.net | skip: TLS failure or no response | live fetch |
| C72 | mcpserverfinder.com | skip: submit link answers 404 | live fetch |
| C73 | mcpservers.io, mcpservers.com | skip: no submit route | live fetch |
| C74 | Stork.AI | skip: its MCP submit flow no longer exists | live fetch |
| C75 | Composio, Pipedream, Apify | skip: they publish their own integrations only | their docs |
| C76 | Kilo, Kimi, Langdock, HubSpot, Canva, Figma, Vercel Connect marketplaces | Kilo: submit, one PR to `Kilo-Org/kilo-marketplace` under U15, approved as a free PR channel (Decision 3; Brett, 2026-12-16). The other six: named in roundups as client marketplaces with no submission path found; U16 reads each once | roundups (S) |

### A.3 Paid options, for approval only

None is recommended. Each needs Brett's approval of that one item before use.

| Channel | Option | Price |
| --- | --- | --- |
| mcp.so | paid listing, no review, badge | $69 one time |
| MCP Market | fast track; remote-server form (S) | $69 (S) |
| mcpservers.org | Premium review | $39 one time |
| Launch MCP | Instant Launch | $39 |
| AllMCPs, Glama | listing boosts | varies |
| Claude Market, AIMCP, OpenTools | listing only through payment | $29, $9.90, subscription |

### A.4 Catalog and ledger formats

**Catalog entry** (`channels.yaml`), one per channel: `id`, `name`, `url`, `tier`, `mechanism` (one of `cli`, `api`, `mcp`, `pr`, `issue`, `discussion`, `form`, `auto`, `none`), `sign_in`, `captcha`, `needs`, `cost`, `paid_options`, `unit`, `review_window`, `disposition` (`submit`, `skip`, `deferred`, `covered`), `reason` (for any disposition but `submit`), `source_url`, `verified_on`, `rule_quote`, `repo_url_keyed` (true when the channel's entry names or keys on the repository URL; Decision 5 decides whether it goes now or waits).

**Ledger** (`ledger.tsv`), tab-separated, append-only:

| Column | Meaning |
| --- | --- |
| `channel` | catalog `id` |
| `attempt` | 1 for the first submission; a deliberate resubmission takes the next number |
| `date_utc` | ISO 8601 time of the event |
| `state` | `not-started`, `prepared`, `needs-operator`, `submitted`, `listed`, `refused`, `skipped`, `error` |
| `mechanism` | as in the catalog |
| `actor` | `agent` or `brett` |
| `evidence` | listing URL, PR or issue URL, API id, or a screenshot file name |
| `next_check` | ISO date of the next recheck under KTD7, empty once ended |
| `note` | the channel's words, the reason, or what Brett must do |

A channel with no row is `not-started`. `listed`, `refused` and `skipped` end a channel. `error` stops it until a row records a new decision. A recheck that finds no change appends a row that repeats the channel's state with a new `next_check`. A `needs-operator` row leaves `next_check` empty; the query below lists it until a later row follows. A channel held under Decision 5 gets a `prepared` row with note `held-for-rename` and an empty `next_check`, and the query lists it as `held`. A tab or line break inside a value is written as a single space, so every row stays one line of nine fields.

The one `channel` value that is not a catalog id is `gate`: U9's row, with state `prepared`, the release tag in `evidence`, the listing-to-first-result clock in `note`, and an empty `next_check`.

Rows keep file order, and a channel's state is its last row by position. Only agentnative-site-prime appends (KTD5), so position and time agree.

The query, which `README.md` carries and KTD7's trigger runs, reads each channel's last row. It prints `due` for each channel whose `next_check` is today or earlier, `operator` for each whose last state is `needs-operator`, `error` for each whose last state is `error`, and `held` for each held under Decision 5. agentnative-site-prime batches the `operator` and `error` rows into one question set for Brett:

```sh
awk -F'\t' -v d="$(date -u +%F)" 'NR>1{last[$1]=$0; st[$1]=$4; nc[$1]=$8; nt[$1]=$9} END{for(c in st) if(nc[c]!="" && nc[c]<=d) print "due\t" last[c]; else if(st[c]=="needs-operator") print "operator\t" last[c]; else if(st[c]=="error") print "error\t" last[c]; else if(st[c]=="prepared" && nt[c]=="held-for-rename") print "held\t" last[c]}' docs/research/mcp-listings/ledger.tsv
```

---

## DX Review Scorecard

### Persona, clock and target

- **Who:** an AI coding agent, in two seats. It reads a registry or directory entry and connects for its user, and it runs this plan's submission units from the runbook. A developer reading the same listing is the second reader.
- **Clock:** from a listing in view to the first useful tool result in a client: copy the connect line, add the server, ask the first example prompt, read a cached scorecard.
- **Target:** under 2 minutes, measured once at U9 step 6. Before this review the clock is an estimate of about 4 minutes, because `/mcp-skill`, the docs URL every listing shows, opens on JSON-RPC curl calls and no listing carries a connect line.
- **Peers (reported, not measured this round):** remote no-auth servers such as Context7 and DeepWiki put a one-line add command per client in their READMEs and listings. The comparison is of that choice, not of timed runs.

### Magical moment

One pasted line adds the server, and the first prompt, "ripgrep's agent-native score", returns a scorecard from cache with no key, no account and no metered spend. The vehicle is the "Connect a client" section of `/mcp-skill` (U3 step 8), copied into every form by the copy sheet (U1), shown first in the demo video (U12), and timed at U9.

### Journey map

| Stage | The agent or developer does | Friction found | Status |
| --- | --- | --- | --- |
| Discover | finds `dev.anc/anc` in the registry or a directory | name collision with another publisher | Decision 2 |
| Connect | adds the endpoint to a client | no connect line anywhere | fixed: U3 step 8, U1, U6 |
| First result | asks an example prompt | first prompt could spend a metered unit | fixed: U3 step 13 puts a cached read first |
| Real use | routes among 13 or 14 tools | sibling routing missing | in plan: U3 |
| Debug | reads an error | removed tool answers `-32602` with no pointer | docs pointer added (U2); residual below |
| Upgrade | sees a new version or text | copied listing text drifts from the copy sheet | fixed: U18 compares each listed channel monthly |
| Operate (submission agents) | runs `publish.sh`, `server-json.ts`, the ledger | refusals had no stable reason; no recheck trigger; unpinned `mcp-publisher` | fixed: U7, KTD7, A.4 |

### Error path matrix (agent-ready-v1)

| Path | Class | what | fix | recovery | code | context | trace | redaction | channel | Cap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `audit_website` with `public_listing` | usage | pass | pass (URL and box label) | N/A | prose, as every MCP tool error here | N/A | N/A | pass | `isError` | none |
| `tools/call` on the removed tool | usage | pass | fail in the error; docs and instructions carry it | N/A | `-32602` | N/A | N/A | pass | JSON-RPC error | CAP6:fix |
| `publish.sh` with two prefix matches | validation | pass | pass (`next:`) | ask a human | `ambiguous-match` | ids listed | N/A | pass | exit non-zero, stderr | none |
| `publish.sh` Cloudflare failure (unexpected) | dependency | pass | pass (`next:`) | rerun is safe, the script lists before it writes | `cloudflare-error` | API error body | the body | pass, the token is never printed | exit non-zero, stderr | none |

### What already exists and is reused

`/mcp-skill`'s "When things fail" table and rate-limit section; `RETIRED_LISTING_ARGUMENT` in `src/worker/mcp/tools/web-audit.ts`; the audit form's listing box in `src/build/audit-form.mjs`; `cf_write` in `scripts/dns-aid/publish-anc-dev.sh`; `CHROMIUM_PROFILE` in gstack's browse config; `wrangler email routing` (open beta, Wrangler 4.173); the Brave submission log's append-only ledger.

### Not in scope

- A structured `next_step` on MCP tool errors: every tool error on the surface is prose `isError` text, and changing that is its own plan.
- Intercepting a call to the removed tool to answer with the handoff: more code than Decision 1 allows; see the question below.
- A scheduled cloud task for recheck passes: KTD7's session-start trigger meets R13 without new automation.

### Scores

| Dimension | Before | After | Gap to 10 |
| --- | --- | --- | --- |
| Getting started | 5 | 8 | the 2-minute clock is a target until U9 measures it |
| Tool and script design | 7 | 8 | invocations and refusal reasons now specified |
| Error messages | 5 | 6 | capped by CAP6:fix on the removed tool |
| Documentation | 6 | 8 | `/mcp-skill` opens with connect lines; the rest stays agent-first |
| Upgrade path | 6 | 7 | listing drift checked monthly; copied text elsewhere edits by hand |
| Developer environment | 7 | 7 | no change needed |
| Community | 7 | 7 | support page and issue routing as planned |
| Measurement | 4 | 7 | one timed run at U9, Glama's TDQS, the ledger's ages |
| Overall | 6 | 7 | |

- TTHW: about 4 minutes estimated, target under 2 (Champion), measured at U9.
- Error messages stay under 8 until the removed-tool path carries its own pointer.

## Eng Review

Round 1, headless, on 219a9a8. No one answered questions during the round: each choice below was taken from the code, the repo's docs or `docs/solutions/`, and its evidence is recorded beside it. The questions only Brett can answer are listed under the report's unresolved decisions.

### Scope

- **Scope Challenge:** scope accepted as-is. PR1 changes more than 8 files and adds two scripts, which trips the complexity gate. The arrangement stays as written: U2's sweep is mechanical, and each new script owns one job (`server-json.ts` builds a file; `publish.sh` writes one TXT record). No smaller arrangement keeps every unit's contract.
- **Already done:** none. `dev` moved two commits past this plan's base (#662, #663). #662 edits `src/build/shell.mjs`, `src/worker/headers.ts` and `src/worker/index.ts` and touches none of this plan's work; the shell risk row already covers the rebase.

### Premise table

| Premise | Claim | Receipt | Verdict |
| --- | --- | --- | --- |
| P1 | The served description fits the registry's 100-character cap | `src/shared/mcp-discovery.ts:24-25`, 99 characters | true |
| P2 | The `tools` byte budget is 36,864 | `tests/mcp-tool-contract.test.ts:51` | true |
| P3 | A description warn record sits at 2,048 bytes | `src/worker/mcp/client-limits.ts:142-147` | true |
| P4 | `audit_website` allows 30 fresh audits per hour per IP | `src/worker/mcp/instructions.ts:30` | true |
| P5 | `patchWebListing` stays in use by the browser path | `src/worker/audit/api.ts:76,507` | true |
| P6 | `auditPath` and `RETIRED_LISTING_ARGUMENT` exist | `src/shared/audit-routes.ts:454`; `src/worker/mcp/tools/web-audit.ts:138` | true |
| P7 | `publish-anc-dev.sh` updates the first name-and-type match | `scripts/dns-aid/publish-anc-dev.sh:58-66` | true |
| P8 | Email Sending's records sit on `cf-bounce.anc.dev`, not the apex | `docs/runbooks/sitewide-analytics.md:189` | true |
| P9 | `wrangler email routing` exists in the repo's Wrangler | `bun.lock:1473` pins 4.169.1; the command is in 4.173.1 (`wrangler email routing --help`) | false: fixed in U8 step 1 |
| P10 | `/.well-known/mcp.json` answers 200 | `src/worker/mcp/descriptor-paths.ts:10`, a 301 alias | false: fixed in U14 and A.1 |
| P11 | A static file under `public/` reaches `dist/` | `src/build/01-assets.mjs:49-81` copies files one by one | false for U17: fixed |
| P12 | An extensionless or `.mp4` path is served as itself to agent clients | `src/worker/headers.ts:278-280`, `src/worker/index.ts:888-904` | false: fixed in U12 and U17 |
| P13 | The registry takes the key from `MCP_PRIVATE_KEY` | registry `authentication.mdx`, Ed25519 login block | true |
| P14 | The registry accepts any valid published key | registry `authentication.mdx` § Rotating and retiring authentication keys | true |
| P15 | AllMCPs allows one AI-assistant submission | allmcps.com/terms § 5, read 2026-12-12 | true |
| P16 | `tools` array is 19,479 bytes at `https://anc.dev` | not re-measured: this round sends no POST | unverified, re-measure before gate |

`unverified=1`.

### Reality rows

- REALITY: premise-table pass 16 premises, 3 false and fixed, 1 unverified `src/shared/mcp-discovery.ts:24`
- REALITY: already-done pass no named path changed on dev since the base `src/build/shell.mjs:436`
- REALITY: surface-check finding `wrangler email routing` is missing from the locked Wrangler `bun.lock:1473`
- REALITY: binding-decisions pass Key Decisions honored, none reopened; no branch decisions recorded `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md:95`
- REALITY: numbers pass budgets re-derived from source; 19,479 tagged re-measure `tests/mcp-tool-contract.test.ts:51`
- REALITY: deferred-asks pass no linked issue `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md:5`
- REALITY: pr-count finding two site PRs named, up to four plus TDQS follow-ups needed `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md:16`

### Decisions taken in this round

| ID | Choice | Taken | Evidence |
| --- | --- | --- | --- |
| E1 | R14 gates submissions on release 1, the `?v=` match and U8; C04 and C26 add release 2 | applied | R14 named R17, which ships in release 2, and release 2 waits on U10, a submission |
| E2 | Ledger and catalog have one writer, agentnative-site-prime, pushing once per pass | applied over per-channel files and `merge=union` | `.github/rulesets/protect-dev.json` strict checks; the dev-direct push learning |
| E3 | A plain-only mismatch waits out the TTL; a `?v=` mismatch takes a new release | applied over a purge | the stale-edge learning: a by-URL purge did not evict the copy |
| E4 | The challenge file gets a copy line and a Worker branch stamping `text/plain` | applied over a bare static file | IndexNow key copy (`01-assets.mjs`); `/.well-known/api-catalog` branch (`index.ts:572-582`) |
| E5 | `mp4` joins `isUntwinnedSource` | applied | `headers.ts:278-280` |
| E6 | The private key moves only through `MCP_PRIVATE_KEY` from 1Password | applied | registry `authentication.mdx` |
| E7 | Banned words: uppercase matched case-sensitively; RFC 2119 level names allowed | applied | `principles.ts:38,51` |
| E8 | `publish.sh` strips surrounding quotes; rotation stays outside it | applied | update-in-place cannot hold two records during a rotation |
| E9 | U8 runs the global Wrangler at 4.173 or later | applied over a repo Wrangler bump PR | `bun.lock:1473` |
| E10 | The JSON-LD `#mcp-server` node reads the identity constants | applied | `src/build/shell.mjs:436-443` on `dev` |
| E11 | U11 stays in PR2 | kept | moving it to PR1 publishes a Glama link that 404s until ingest |

### Architecture

- **Two shapes for `publish.sh`.** (a) As planned: list the TXT records at a name, match on a content prefix, create, update or stop. (b) List, then create only when no record carries the prefix. (b) is smaller, but a rerun after Glama issues a new claim token would leave the stale claim in place. (a) hides the update decision behind one call. Pick: (a), with E8.
- **Two shapes for `server.json`.** (a) As planned: generated at publish time from `mcpServerMetadata`. (b) Emitted by the build into `dist/_internal/`. (b) puts registry-only data into every deploy and still needs the publish-time script to run `mcp-publisher`. Pick: (a).
- **Red flags.** Hand-synced identity: the JSON-LD node (E10, fixed). Two ways to do one task: `cf_write` exists in `publish-anc-dev.sh` and will be repeated in `publish.sh`. That is about ten lines with two callers, and a shared shell library costs more than it saves, so the copy stays. No other flag applies.

### Test coverage

```text
CODE PATHS (proposed)                                   USER FLOWS
[+] U2 MCP surface                                      [+] Agent reaches the server from a listing
  |-- tools/list 13 on both lanes ......... planned       |-- connect line to first result .. U9 step 6 (timed)
  |-- removed-tool call, unknown-tool error  planned       |-- first prompt spends no metered unit .. U3 table
  |-- public_listing refusal to the URL .... planned     [+] Reviewer checks the store package
  `-- browser listing path unchanged ...... existing       |-- challenge path answers its token .. ADDED (E4)
[+] U3 contract rules                                      `-- demo video plays (Range 206) ...... ADDED (E5)
  |-- siblings, retired names, size ....... planned     [+] Operator mail
  `-- banned words, RFC 2119 levels pass .. ADDED (E7)     `-- test message arrives ............. U8 step 8
[+] U4 identity: card, handshake, JSON-LD . ADDED (E10)
[+] U7 publish.sh
  |-- none / one / two prefix matches ..... planned
  |-- quoted content matches .............. ADDED (E8)
  `-- missing input, Cloudflare error ..... planned
[+] U7 server-json.ts: fields, path refusal planned
[+] U12 .mp4 pinned for agent clients ..... ADDED (E5)
[+] U17 challenge path, text/plain body ... ADDED (E4)
[+] Ledger query: due and operator rows ... sample-run in this review; no test (data on a dev-only path)
```

Every proposed path now has a planned or added test. No path needs an eval beyond U3's routing table and TDQS pass, which the plan already holds.

### Failure modes

| Path | Realistic failure | Covered by | Seen by |
| --- | --- | --- | --- |
| OpenAI domain check | verifier fetch gets the 404 page | E4 test and the post-release GET | the agent, before it asks OpenAI to verify |
| Ledger | two sessions push rows at once | E2: one writer | nobody; the conflict cannot occur |
| Served-state gate | stale edge copy after release | E3: wait and compare again | the gate row |
| Registry login | key leaks into a transcript | E6: env only, from 1Password | none if followed |
| Apex TXT | duplicate `v=MCPv1;` record | E8 test; `ambiguous-match` refusal | `publish.sh` stderr |
| Email Routing | old Wrangler lacks the command | E9 version check | the agent, before any change |

Critical gaps: 0.

### Parallelization

| Step | Modules touched | Depends on |
| --- | --- | --- |
| U2 then U3 | `src/worker/mcp/`, `content/mcp-skill.md`, MCP tests | Decision 1 |
| U5 then U4 then U6 | `scripts/favicon/`, `public/`, `src/shared/`, `src/build/`, `content/` | Decision 2 |
| U7 | `scripts/mcp-registry/`, `scripts/dns-txt/`, `docs/runbooks/` | U4's `MCP_SERVER_REPOSITORY` |
| U1 | `docs/research/mcp-listings/` | none |

Lane A: U2, U3. Lane B: U5, U4, U6, then U7. Lane C: U1 on `dev`. Launch A, B and C together; merge A and B into one PR1 branch. Conflict flags: U3 and U4 both edit `tests/worker-mcp.test.ts`, and U4 and U6 both edit `src/build/shell.mjs`; sequence those edits.

### Not in scope (this round)

- Moving U11 into PR1: it would publish a dead Glama link until ingest (E11).
- A shared `cf_write` shell library: two callers of about ten lines.
- A Wrangler bump PR: U8 runs once, out of band, on the global binary.
- Enforcing the browser profile's one-at-a-time rule with a lock: Chromium's own profile lock already refuses a second launch.

### What already exists

`/.well-known/api-catalog`'s Worker branch (the pattern for E4); the IndexNow key-file copy line; `isUntwinnedSource` (E5); `cf_write`; the registry's `MCP_PRIVATE_KEY` login; the stale-edge and dev-direct learnings in `docs/solutions/`.

### Suppressed findings

- (confidence 4) `docs/solutions/` resolves nowhere in a scratch clone, so its citations cannot be read there. Slot clones link it, so no change.
- (confidence 4) Workers Static Assets may already answer `Range` with 206. Unverified either way; U12's verification checks it.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
| --- | --- | --- | --- | --- | --- |
| CEO Review | `/plan-ceo-review` | Scope and strategy | 0 | not run | none |
| Outside Review | in-host Plan subagent (native fallback) | Independent 2nd opinion | 1 | unavailable as outside coverage: no other provider; the in-host reviewer completed | 15 findings, all checked against the code; 12 merged into the eng findings, 3 suppressed or kept as is |
| Eng Review | `/plan-eng-review` | Architecture and tests (required) | 1 | issues_open | 21 issues (3 P1, 8 P2, 10 P3), 19 applied, 0 critical gaps |
| Design Review | `/plan-design-review` | UI and UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 1 | issues_open | score 6/10 to 7/10, TTHW about 4 min to under 2 min (target) |

- **OUTSIDE COVERAGE:** eng phase: no outside provider ran, since this round sends the plan to no other provider. An in-host Plan subagent reviewed the plan and the code read-only, and it counts as no outside coverage.
- **VERDICT:** no review cleared. Eng review ran once with issues open; every finding but two is applied in this plan, and those two are proposals.

**UNRESOLVED DECISIONS:**

- None. The reply address for `support@anc.dev` mail is not a plan decision: the support page names the address to write to and nothing about replies (U6 step 2).

## Review log

- 2026-12-12: plan written from the 2026-12-12 dossiers; thirty load-bearing channel claims re-read at their sources the same day (27 hold, 3 partly, none changed).
- 2026-12-12: /plan-devex-review round 1 started on 2d7dc38.
- 2026-12-12: /plan-devex-review round 1 ended (reviewed 2d7dc38): no P0, 1 P1, 7 P2, 6 P3 (Opus, 430 s, headless, DX POLISH mode, persona an AI coding agent; outside voice skipped, since the round sends nothing to another provider). All fourteen applied: a "Connect a client" section opens `/mcp-skill` and feeds the copy sheet, support page and demo video (P1); a listing-to-first-result clock at U9 with a 2-minute target; `publish.sh` refusal reasons and `server-json.ts` invocation; a pinned `mcp-publisher`; a session-start recheck trigger and the overdue query; the handoff names the audit form's listing box; a cached read leads the example prompts; icon `sizes` is an array; listing drift checked monthly. The reviewer's one question (answer a call to the removed tool with the handoff) is decided as accept: intercepting it is more code than Decision 1 allows. Scorecard in § DX Review Scorecard.
- 2026-12-12: /plan-eng-review round 1 started on 219a9a8.
- 2026-12-12: /plan-eng-review round 1 ended (reviewed 219a9a8): no P0, 3 P1, 8 P2, 10 P3 (Opus, 790 s, headless; outside voice an in-host Plan subagent, since the round sends nothing to another provider). Nineteen applied: R14 no longer waits on release 2, which itself waits on a submission (P1); the OpenAI challenge file gets a copy line and a Worker branch, since an extensionless path negotiates to a missing twin (P1); agentnative-site-prime is the one ledger writer (P1); a stale edge copy waits out its TTL; `/mcp-skill` and `/privacy` join the gate; the registry key moves only through `MCP_PRIVATE_KEY`; the banned-word rule lets the RFC 2119 level names through; `.mp4` is pinned; the PR count is stated; U8 checks its Wrangler version; quoted TXT content matches; the JSON-LD `#mcp-server` node reads the identity constants. Two kept as proposals: U11 stays in PR2, and the support reply address went to Brett. Each code claim was re-checked against the repo before merging (Wrangler pin `bun.lock:1473`, the `mcp.json` 301 alias, `isUntwinnedSource`, the IndexNow copy line, the strict `dev` ruleset, the JSON-LD literal). Record in § Eng Review.
- 2026-12-12: /compound-engineering:ce-doc-review round 1 started on 366ba59, the local head: the pre-push gate's load-sensitive search-presence tests blocked the push, so the review runs on a throwaway clone of that local commit, with agentnative-site-prime's approval.
- 2026-12-12: /compound-engineering:ce-doc-review round 1 ended (reviewed 366ba59): no P0, 2 P1, 7 P2, 12 P3 (Opus, 126 s, headless, mode:non-interactive; coherence, feasibility, scope-guardian, security-lens and adversarial reviewers; no cross-model pass, since the round sends the plan to no other provider). Applied: third-party repo scripts in U15 run in a throwaway container with no host credentials (P1); the registry key PEM is shredded with `stage_secret.sh`, not trashed; the served-state gate drops the Web Analytics beacon the zone adds at the edge from HTML before comparing; the overdue query lists `error` and `held-for-rename` rows, and held channels get a ledger state and an exit if the rename is dropped; the OpenAI challenge file always takes its own PR; the listed-origin preflight admits GET so the SDK client's stream probe reaches the 405; the U8 test message comes from a mailbox other than the forward's destination; R2, R7, KTD13, KTD14, the state diagram, U2, U17 and the cross-references corrected. Each claim was re-checked before merging: the operation-layer plan's status and version cut (#584 merged), the beacon on a live `?v=` fetch of `/privacy` and its zone-level origin (`src/worker/headers.ts:147`), and `stage_secret.sh shred`. Open with Brett through agentnative-site-prime: which of this plan and the operation-layer plan lands first, and this plan's version number (P1), recorded in Risks and Dependencies.
- 2026-12-12: the version question the doc review left open is closed. Brett: "neither claims, they take the next minor when they are released"; KTD3 and U4 name no version number, and the registry publish, the served-card check and the release gate read `MCP_SERVER_VERSION` at run time. agentnative-site-prime, as coordinator: the operation-layer plan is not a dependency; its renames reach the listings through U19 step 5, and whichever plan ships second takes the first one's retired tool names rather than keeping a second copy (Risks and Dependencies).
- 2026-12-15: /compound-engineering:ce-code-review round 1 started on dc277c1 for PR a (#699, U2 and U3, `feat/mcp-listings-retire-listing-tool`), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-15: /devex-review round 1 started on dc277c1 for PR a (#699), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-15: /compound-engineering:ce-code-review round 1 ended (reviewed 17be243, the clone head of PR a, whose tree is dc277c1's plus the two start lines above): no P0, no P1, 3 P2, 2 P3 (Opus, 672 s, headless; validator-confirmed). Verdict: ready with fixes. All five applied in PR a after the review: the audit page counts four web tools, the hourly ceilings the guide quotes come from the limiters and a test holds the burst limits to wrangler.jsonc, `patchWebListing` has its own test, get_principle's range sentence names both edges, and the AGENTS.md contract paragraph lists all eleven rules.
- 2026-12-15: /devex-review round 1 ended (reviewed 17be243, the clone head of PR a): no P0, no P1, 7/10 (Opus, 204 s, headless). One P2 applied (the audit page's tool count, above); the P3 findings are accepted as recorded in the verdict comment on #699.
- 2026-12-15: /compound-engineering:ce-code-review round 1 started on 3ca1ca5 for PR b (#700, U5, U4 and U6, `feat/mcp-listings-identity-logos-pages`), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-15: /compound-engineering:ce-code-review round 1 started on b0b2ac9 for PR c (#701, U7, `feat/mcp-listings-registry-tooling`), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-15: /devex-review round 1 started on b0b2ac9 for PR c (#701), Opus, headless, from a throwaway clone of the pushed head; the review runs the scripts against a stubbed curl only.
- 2026-12-15: security audit round 1 started on b0b2ac9 for PR c (#701), Opus, headless plain prompt, from a throwaway clone of the pushed head; it runs nothing against Cloudflare or the registry.
- 2026-12-15: /compound-engineering:ce-code-review round 1 ended (reviewed 3ca1ca5 for PR b, #700): no P0, no P1, 2 P2, 3 P3 (Opus, 651 s, headless; validator-confirmed). Verdict: ready with fixes. Four applied in PR b at 27afd5f: the privacy page's MCP section names the daily MCP-call count, the operator audit email and view tally, and the full request-log field list with "no target" limited to tool calls; its rate-limit paragraph says per-IP; the client guide counts three icons. The fifth, that the support, terms and privacy pages carry the literal address, is a design call recorded in KTD12 above.
- 2026-12-15: /compound-engineering:ce-code-review round 1 ended (reviewed b0b2ac9 for PR c, #701): no P0, no P1, 3 P2, 1 P3 (Opus, 52 s, headless; a correctness pass and one adversarial reviewer). Verdict: ready with fixes. All four applied in PR c at a95a788: publish.sh refuses a content that does not start with its prefix, the install block is chained so a failed check stops it, the key-storage step uses the skill's real command, and the output-path guard counts a `..`-prefixed directory as inside the tree and refuses a symlink at the path.
- 2026-12-15: /devex-review round 1 ended (reviewed b0b2ac9 for PR c): no P0, no P1, 6/10, 9 findings (Opus, 267 s, headless). Eight applied in PR c at a95a788: operator marks, the key-storage command, `--help`, the token source, the registry check's exit status, the full-name rule for a record, the checkout command and the minor points. The ledger finding is partly applied: the runbook gives the file's path and header row, and the ledger itself belongs to U1.
- 2026-12-15: security audit round 1 ended (reviewed b0b2ac9 for PR c): no P0, no P1, 2 P2, 5 P3 (Opus, 241 s, headless plain prompt). Six applied in PR c at a95a788: no PEM is written, the output path refuses a symlink and a `..` prefix, publish.sh checks the name and the match, leaves the zone id out of its messages and runs curl with -q, the runbook reads the token with the skill's script, and the archive digests are pinned. One is mitigated and not removable here: the 1Password skill takes a secret only as a `--field` argument, so the registry key's seed is briefly in an argument list; the runbook states and bounds it.
- 2026-12-15: /compound-engineering:ce-code-review round 1 started on 10327e2 for PR d (#702, U20, `feat/mcp-listings-browser-origins`), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-15: security audit round 1 started on 10327e2 for PR d (#702), Opus, headless plain prompt, from a throwaway clone of the pushed head; it runs no audit and calls no third-party service.
- 2026-12-15: /compound-engineering:ce-code-review round 1 ended (reviewed 10327e2 for PR d, #702): no P0, no P1, 1 P2, 4 P3 (Opus, 990 s, headless; nine reviewers, one finding validator-confirmed). Verdict: ready with fixes. All applied in PR d at d4b5c66: the P2 (score_cli's refusal for a listed browser origin pointed `next_tool` at a certain `get_scorecard` miss; it now names the cause and carries no `next_tool`, and KTD17's budget-policy bullet states that shape), three tests holding the 406, the disabled legacy lane's -32022 and the 405 to the CORS headers, a registry-hit case for score_cli, a canonical-origin check on the allow-list, and the `browser_origin` row in the operator runbook's log table.
- 2026-12-15: security audit round 1 ended (reviewed 10327e2 for PR d): no P0, no P1, no P2, 2 P3 (Opus, 212 s, headless plain prompt). Verdict: safe to merge. One P3 applied in PR d at 140bc2a (the browser-origin tests stub the global fetch with one that throws and assert no outbound fetch); one accepted as the documented design (a page on the listed origin can draw down the visitor's per-IP request bucket).
- 2026-12-16: /compound-engineering:ce-code-review round 1 started on 52d67d83 for PR e (#703, the anc.dev contact addresses), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-16: /compound-engineering:ce-code-review round 1 ended (reviewed a8b89771, PR e): ready with fixes; no P0, no P1, 2 P2, 2 P3 (Opus, 136 s, headless, lite review). All four applied in 4a435e9d: the runbook states the real operator-mail worst case (audit notices at the cap, the digest and alerts, about 3,160 a month against 3,000 included); the listings runbook and U8 add a check that one operator email sent through Email Sending reaches the inbox; U8 tests each forwarded address; the emitter drops a header comment that described the retired contact. A first launch passed a mode token the skill rejects and ran no reviewer.
- 2026-12-16: Brett's decisions on the prepared listing sheets in `docs/research/mcp-listings/`, applied there and in this plan. C03's slug is `agentnative` ("for discoverability"), and the proposed portal answers stand. C04's publisher identity is settled: a stacked site PR adds a line naming the operator to `/support`, `/terms` and `/privacy`, so the public URLs name the same publisher as the submission; C04 still waits for release 2. The business-legitimacy term defers neither C05 nor C11 ("defer neither for this reason"). C26's required open-lock marker is allowed inside that one entry; our own text stays emoji-free. C32 sends `newsletter: false`. C40's issue is filed at release 1; if the maintainers approve it, the PR's commits carry the DCO sign-off with Brett's name and his GitHub noreply address (the Goal Capsule's one exception), and its Security Contact is `security@anc.dev`. C06 runs Docker's validate and build in the throwaway container and skips the import test, which needs Docker Desktop's MCP Toolkit, saying so in the PR body. C48 goes by PR to `Xwordsman/awesome-mcp` as its approved item under Decision 3. C76's Kilo marketplace is approved as a free PR channel. C51 registers through the open API, then Brett creates the vendor account in his own browser (O10) and agentnative-site-prime completes the domain claim; R9 stands. anc.dev publishes two addresses: `security@anc.dev` for security.txt and every security-contact field, and `support@anc.dev` for every other contact field. Confirmed as drafted: C35's language `TypeScript`; the one-sentence description of at most 120 characters for C35 and C38; C30's category "Developer Productivity & Utilities"; C39 showing the repository name; example prompts that avoid "re-audit ripgrep fresh" and unstored targets; the KTD17 amendment, kept; U10 running with the bounded 1Password residual.
- 2026-12-19: /compound-engineering:ce-code-review round 1 started on 5e7057b4 for #756 (the Launch MCP badge on /mcp-skill) and #757 (the Gemini CLI extension manifest), reviewed together as one diff against dev, Opus, headless, from a throwaway clone of the pushed head. #758 (runbook and ledger-rule prose) takes no review: docs prose that changes no behavior. /devex-review is not run: #757 adds no command, flag or output of this repo, and the install command is Gemini CLI's own.
- 2026-12-19: /compound-engineering:ce-code-review round 1 ended on 5e7057b4 for #756 and #757: Ready with fixes, no P0 or P1, so no round 2. #756 has no findings. #757 has one P2, confirmed: with asset-less GitHub releases, `gemini extensions install` takes the whole repo and asks for consent again on every release; the fix (a manifest-only release asset) is in the release step and goes to the release owner, not this PR. Verdicts posted on #756, #757 and #758.
- 2026-12-19: /compound-engineering:ce-code-review round 1 started on 66825467 for #762 (the Gemini extension release asset, answering #757's P2) and #763 (the AllMCPs badge on /mcp-skill), reviewed together as one diff against #758's branch, Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-19: /compound-engineering:ce-code-review round 1 ended on 66825467 for #762 and #763: Ready to merge, no P0 or P1, so no round 2. One P3 outside the diff, the `gh release create` hint in `scripts/sync-dev-after-release.sh`, goes to the release owner. Verdicts posted on #762 and #763.
- 2026-12-19: /compound-engineering:ce-code-review round 1 started on 582c21f for PR #755 (U12, `feat/mcp-listings-demo-video`), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-19: /compound-engineering:ce-code-review round 1 ended (reviewed 582c21f for PR #755): no P0, no P1, no P2, 1 P3 (Opus, 805 s, headless; one further finding checked and rejected). Verdict: ready to merge. The P3 (a request with `If-Range` or more than one range gets the whole file) is what agentnative-site-prime's range requirement asks of the Worker, and what a client sees at the edge is measured on staging. The testing gap the review names (no `Content-Length` assertion on `HEAD`) is closed in PR #755 at 6e17799.
- 2026-12-20: /compound-engineering:ce-code-review round 1 started on 5f194ac8 for PR #769 (U17 step 4.3, the OpenAI domain-verification token at `/.well-known/openai-apps-challenge`, already deployed to production by Brett's instruction through the deploy workflow's dispatch path), Opus, headless, from a throwaway clone of the pushed head.
- 2026-12-20: /compound-engineering:ce-code-review round 1 ended (reviewed 5f194ac8 for PR #769): Ready to merge, no P0, P1, P2 or P3 (Opus, 137 s, headless). Two non-blocking notes: the test covers a GET with no Accept, and the live site was checked for HEAD, Accept: text/markdown and the two headers; the fallback 404 has no cache-control and runs only if the asset is missing. No round 2. Verdict posted on #769.
- 2026-12-20: /compound-engineering:ce-code-review round 1 started on 885f1a13 for PR #770 (U17, `audit_website` declares `destructiveHint: true` per OpenAI's guideline 6.3, after the plugin portal's tool scan flagged it; stacked on #769 and already deployed to production by Brett's decision), Opus, headless, from a throwaway clone of the pushed head. /devex-review is not run: the change adds no command, flag or setup step, and the one output it changes is a hint value.
- 2026-12-20: /compound-engineering:ce-code-review round 1 ended (reviewed 885f1a13 for PR #770): Ready with fixes, no P0 or P1, 1 P2 (Opus, 690 s, headless; validator-confirmed). The `audit_website` flip holds. The P2: `score_cli`'s stated reason for `destructiveHint: false` ("stores a scorecard only when none is stored") is false for branch targets, which skip the cache and overwrite the `owner/repo@branch` key on every run; flipping `score_cli` or correcting the wording is Brett's call. Not in scope: a test tying the `/mcp-skill` hint paragraph to `EXPECTED_TOOL_ANNOTATIONS`, and the `audit_website` description naming what a fresh audit replaces. Verdict posted on #770.
