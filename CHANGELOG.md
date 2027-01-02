# Changelog

All notable changes to this project will be documented in this file.

## [0.0.1798861721-g9562f2e] - 2027-01-02

### Changed

- Update three pass rates on `/pass-rates`, the guides and the `/fix/` pages from a second audit pass on 2026-12-30. by @brettdavies in [#807](https://github.com/brettdavies/agentnative-site/pull/807)

### Documentation

- Fix the audit profiles link on the scorecard schema page. by @brettdavies in [#805](https://github.com/brettdavies/agentnative-site/pull/805)

**Full Changelog**: [v0.0.1798638701-g465b4b5...v0.0.1798861721-g9562f2e](https://github.com/brettdavies/agentnative-site/compare/v0.0.1798638701-g465b4b5...v0.0.1798861721-g9562f2e)

## [0.0.1798638701-g465b4b5] - 2026-12-30

### Added

- Serve OpenAI's domain-verification token at `/.well-known/openai-apps-challenge`. by @brettdavies in [#769](https://github.com/brettdavies/agentnative-site/pull/769)
- Name the MCP server's registry entry and link its Glama connector page from the support page. by @brettdavies in [#771](https://github.com/brettdavies/agentnative-site/pull/771)
- Serve the Manufact domain-verification file at `/.well-known/manufact-verification.txt`. by @brettdavies in [#773](https://github.com/brettdavies/agentnative-site/pull/773)
- Serve the Muse domain-challenge file at its extensionless `/.well-known/muse-challenge/<token>` path. by @brettdavies in [#774](https://github.com/brettdavies/agentnative-site/pull/774)
- Add AllMCPs' site-verification meta tag to the homepage `<head>`, which AllMCPs reads to verify anc.dev for its listing's website link. by @brettdavies in [#776](https://github.com/brettdavies/agentnative-site/pull/776)
- Add the Launch Llama badge at the bottom of `/mcp-skill`, beside the Launch MCP and AllMCPs badges. by @brettdavies in [#777](https://github.com/brettdavies/agentnative-site/pull/777)
- Add the TheAIToolsDir and Toolpilot badges at the bottom of `/mcp-skill`, beside the other directory badges. by @brettdavies in [#778](https://github.com/brettdavies/agentnative-site/pull/778)
- Add the Neeed, tools.cafe and LaunchStag badges at the bottom of `/mcp-skill`, beside the other directory badges. by @brettdavies in [#779](https://github.com/brettdavies/agentnative-site/pull/779)
- Add the Nick Launches badge at the bottom of `/mcp-skill`, beside the other directory badges. by @brettdavies in [#783](https://github.com/brettdavies/agentnative-site/pull/783)
- Add the Altern badge at the bottom of `/mcp-skill`, beside the other directory badges. by @brettdavies in [#785](https://github.com/brettdavies/agentnative-site/pull/785)
- Add a guide at `/guides/website-readiness` that answers how to check whether a website is ready for AI agents: run the free audit, read the relative and global scores and N/A rows, fix rows by tier, and audit again. The homepage and `/audit` link it. by @brettdavies in [#788](https://github.com/brettdavies/agentnative-site/pull/788)
- Add a Sponsor button to the GitHub repository page. by @brettdavies in [#791](https://github.com/brettdavies/agentnative-site/pull/791)
- Add the LaunchScaler badge at the bottom of `/mcp-skill`, beside the other directory badges. by @brettdavies in [#796](https://github.com/brettdavies/agentnative-site/pull/796)

### Changed

- Change `audit_website` to declare `destructiveHint: true`, since a fresh audit replaces the site's stored scorecard and can delete its `www.` sibling's record; clients that read the hint now ask before running it. by @brettdavies in [#770](https://github.com/brettdavies/agentnative-site/pull/770)
- Change `score_cli` to declare `destructiveHint: true`, since an audit of a branch target replaces that branch's stored scorecard; clients that read the hint now ask before running it.
- Change the pass rates on `/pass-rates`, the guides and the `/fix/` pages to the 2026-12-30 audits. by @brettdavies in [#798](https://github.com/brettdavies/agentnative-site/pull/798)

### Fixed

- Fix repeat audits of a scoped npm or bun package (`@scope/name`) running again instead of returning the stored scorecard, which spent a fresh audit each time. by @brettdavies in [#775](https://github.com/brettdavies/agentnative-site/pull/775)
- Fix the title of `/fix/mcp-modern-version-reject` so it names MCP error -32022, opens with what the code means, and tells a client that receives it to retry with a version from `error.data.supported`. by @brettdavies in [#788](https://github.com/brettdavies/agentnative-site/pull/788)
- Fix links on the `/fix/` and `/score/` pages that were hard to read when the site's theme differed from the system's. by @brettdavies in [#797](https://github.com/brettdavies/agentnative-site/pull/797)

### Documentation

- Add `SECURITY.md`, with how to report a vulnerability in private and what the policy covers. by @brettdavies in [#790](https://github.com/brettdavies/agentnative-site/pull/790)
- Add `GOVERNANCE.md`, with who decides and how a change is made.
- Fix `GOVERNANCE.md` to say that some CLI tools are graded under an audit profile. by @brettdavies in [#793](https://github.com/brettdavies/agentnative-site/pull/793)
- Fix `SECURITY.md` and the web audit issue form to say which repository takes CLI scoring bugs and incomplete `anc web` runs. by @brettdavies in [#795](https://github.com/brettdavies/agentnative-site/pull/795)

**Full Changelog**: [v0.0.1797726064-g6f8b7d2...v0.0.1798638701-g465b4b5](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797726064-g6f8b7d2...v0.0.1798638701-g465b4b5)

## [0.0.1797726064-g6f8b7d2] - 2026-12-20

### Added

- Add a demo video of the MCP server at `https://anc.dev/media/anc-mcp-demo.mp4`, showing how to add it to Claude Code and ask about scorecards, checks and leaderboards. by @brettdavies in [#755](https://github.com/brettdavies/agentnative-site/pull/755)
- Add byte-range answers for the videos under `/media/`, so Safari can play them.
- Show the "Featured on Launch MCP" badge at the bottom of the `/mcp-skill` page. by @brettdavies in [#756](https://github.com/brettdavies/agentnative-site/pull/756)
- Add a Gemini CLI extension manifest, so `gemini extensions install https://github.com/brettdavies/agentnative-site` connects Gemini CLI to anc.dev's MCP server. by @brettdavies in [#757](https://github.com/brettdavies/agentnative-site/pull/757)
- Show the AllMCPs badge at the bottom of the `/mcp-skill` page. by @brettdavies in [#763](https://github.com/brettdavies/agentnative-site/pull/763)

### Changed

- Change the scoring sandbox's release delay for pip and uv packages from 7 days to 3, so a package published three days ago can be scored. by @brettdavies in [#754](https://github.com/brettdavies/agentnative-site/pull/754)
- Refresh the pass rates on `/pass-rates`, the guides and the fix pages from the curated web leaderboard's scorecards as audited at 17:00 UTC on 2026-12-19. by @brettdavies in [#765](https://github.com/brettdavies/agentnative-site/pull/765)

### Fixed

- Fix `list_website_audits` so it returns the website board ranked by score, highest first, in the order the board on `/scorecards` shows. Under `view: "all"`, the bound on user-submitted rows keeps the highest-scoring ones. by @brettdavies in [#761](https://github.com/brettdavies/agentnative-site/pull/761)

**Full Changelog**: [v0.0.1797695347-gd231986...v0.0.1797726064-g6f8b7d2](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797695347-gd231986...v0.0.1797726064-g6f8b7d2)

## [0.0.1797695347-gd231986] - 2026-12-19

### Added

- Add post-release search steps: each release sends its new and changed pages to IndexNow, followed by a documented Google and Brave pass. by @brettdavies in [#746](https://github.com/brettdavies/agentnative-site/pull/746)

### Changed

- Refresh the pass rates on `/pass-rates`, the guides and the fix pages from the curated web leaderboard's scorecards as audited on 2026-12-19. by @brettdavies in [#748](https://github.com/brettdavies/agentnative-site/pull/748)

**Full Changelog**: [v0.0.1797659667-g0fb26dc...v0.0.1797695347-gd231986](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797659667-g0fb26dc...v0.0.1797695347-gd231986)

## [0.0.1797659667-g0fb26dc] - 2026-12-19

### Breaking changes

- `audit_website` and `score_cli` no longer return `summary_html` unless the call passes `include_summary_html: true`. by @brettdavies in [#733](https://github.com/brettdavies/agentnative-site/pull/733)
- `audit_website` returns `freshness.refresh_after: null` for a result that was not saved.

### Added

- Add `/guides`, nine web guides and a CLI guide, each with a markdown twin. by @brettdavies in [#730](https://github.com/brettdavies/agentnative-site/pull/730)
- Add a link from each fix page to the guide that covers its check.
- Add "Guides" and "CLI standard" to the site navigation.
- Add `/pass-rates`, the share of the curated web leaderboard that passes each web-audit check. by @brettdavies in [#734](https://github.com/brettdavies/agentnative-site/pull/734)
- Add `/agent-traffic`, each client class's and agent's share of requests for the agent-facing files over complete UTC days.
- Add each check's pass rate to its guide and fix page.
- Add a maintainer script that refreshes the pass-rate snapshot before a release.
- Add `anc.dev/cli`, the homepage with the CLI lane selected, with its own CLI social card in link previews. by @brettdavies in [#740](https://github.com/brettdavies/agentnative-site/pull/740)
- Add `/cli.md`, the markdown twin of the CLI lane's page.

### Changed

- Change each `/fix/<id>` page to answer a question, with sections for what the thing is, why it matters, the fix, an example, how to verify it, the resources and the copy-paste prompt. by @brettdavies in [#727](https://github.com/brettdavies/agentnative-site/pull/727)
- Change the `goal` and `fix` text that `get_web_remediation`, audit rows and WebMCP return for every web-audit check. `contract_fingerprint` on `GET /api/web-audit/version` changes with it.
- Change the header's primary action to "Audit your site", the homepage and `/llms.txt` to lead with websites, and every page to open on the question it answers. by @brettdavies in [#730](https://github.com/brettdavies/agentnative-site/pull/730)
- Change the principle pages to point to their step in the CLI guide.
- Change the operator's per-run audit email to name why a bounced or errored run did not complete: a new `reason:` line carries the run's own details, package manager, or message. by @brettdavies in [#737](https://github.com/brettdavies/agentnative-site/pull/737)
- Change the live-audit bounce for a Go module the sandbox cannot install to `install_unsupported` with `pm: "go"`, in place of `chain_resolved_install_failed`. The scoring page reads "The sandbox can't install a Go module." and links to installing `anc` locally. by @brettdavies in [#742](https://github.com/brettdavies/agentnative-site/pull/742)
- Change the `score_cli` reply to a caller that joins a run already in flight: an unsupported install carries `details: "pm=<pm>"`, as the starting caller's reply does.

### Fixed

- Fix the `Leaderboard` breadcrumb on scorecard pages so a CLI scorecard opens the CLI board and a website scorecard opens the website board, whichever lane the visitor last chose. by @brettdavies in [#722](https://github.com/brettdavies/agentnative-site/pull/722)
- Fix the `set_surface` WebMCP tool description, which claimed the site navigation follows the stored surface.
- Fix `/api/score` and the scoring page answering a mistyped website with CLI-only wording: the message and the call to action now name a website as well as a tool. by @brettdavies in [#723](https://github.com/brettdavies/agentnative-site/pull/723)
- Fix copy-paste prompts that ran over the 1,500-character WebMCP cap with long audit evidence (seven checks), and `get_fix_prompts` omitting the `mcp-server-card` or `mcp-accept-unsatisfiable` prompt in that case. by @brettdavies in [#727](https://github.com/brettdavies/agentnative-site/pull/727)
- Fix the lake export script's errors: a Cloudflare gateway page now reads as an HTTP 5xx instead of a permissions refusal, a refused read names its HTTP status, every error says nothing was written, and an unknown environment is named. by @brettdavies in [#728](https://github.com/brettdavies/agentnative-site/pull/728)
- Refresh the anc.dev DNS export with the Email Routing, Email Sending, and MCP registry records.
- Fix the evidence line of a passing llms.txt format or when-to-use row, which read `llms.txt -> error`; it now names the findings the row read. by @brettdavies in [#732](https://github.com/brettdavies/agentnative-site/pull/732)
- Fix `audit_website` returning a 115,000-character answer for a run that saved nothing. The answer no longer carries `summary_html`, the rendered HTML page, unless the call passes the new `include_summary_html: true`; `message` says why the run was not saved and, for a run a declared domain's probe budget held back, when to retry and where the saved scorecard is. by @brettdavies in [#733](https://github.com/brettdavies/agentnative-site/pull/733)
- Fix scorecard answers going to a file in Claude Code: `get_scorecard`, `score_cli`, `get_website_audit` and `audit_website` serve compact JSON, about 30% smaller, and declare `_meta["anthropic/maxResultSizeChars"]` (350,000 on the website tools, 100,000 on the CLI tools).
- Fix the markdown leaderboard at `/scorecards/` serving an unfilled `{{WEB_BOARD_ROWS}}` placeholder, so agents that follow the slash form read the website board like they do at `/scorecards`. by @brettdavies in [#736](https://github.com/brettdavies/agentnative-site/pull/736)
- Fix the homepage's markdown twin serving the raw `{{WEB_BOARD_ROWS}}` placeholder at `/index` and `/index/`; both spellings now carry the web board, in the same cache class and purge tag as `/`. by @brettdavies in [#739](https://github.com/brettdavies/agentnative-site/pull/739)
- After the release, request `/index` once with `Accept: text/markdown`, and purge that URL only if the placeholder is still there.

### Documentation

- State in the web scorecard schema that remediation text is cached by check id and `contract_fingerprint`. by @brettdavies in [#727](https://github.com/brettdavies/agentnative-site/pull/727)
- State on `/privacy` that the archive's `Logs` can hold text a visitor typed as an audit target, up to 128 characters. by @brettdavies in [#728](https://github.com/brettdavies/agentnative-site/pull/728)
- Document the lake purge order, the stale-lake playbook, the status-line fields, the Logs Write reason, and the lake reader token in the sitewide analytics runbook, and list the config export scripts and exit codes in the ops README.
- Define "Guide" in the project glossary. by @brettdavies in [#735](https://github.com/brettdavies/agentnative-site/pull/735)
- Describe the seven-link header and the page-date inputs of the guide pages in `DESIGN.md`.
- Add a pass-rate snapshot box to the release preflight checklist.
- Change the Reference register in the voice guide to an answer-first opening paragraph, then the list or table.
- Update the privacy page to say the operator's audit email carries a failed run's reason, including up to 200 characters of install output, and that no email contains a visitor's IP address. by @brettdavies in [#737](https://github.com/brettdavies/agentnative-site/pull/737)
- Add the mcptry status badge for the anc.dev MCP server to the README. by @brettdavies in [#738](https://github.com/brettdavies/agentnative-site/pull/738)

### Removed

- Remove the install-command pill from the site header; `/install` and the CLI guide carry the commands. by @brettdavies in [#730](https://github.com/brettdavies/agentnative-site/pull/730)

**Full Changelog**: [v0.0.1797485488-g37bd4ae...v0.0.1797659667-g0fb26dc](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797485488-g37bd4ae...v0.0.1797659667-g0fb26dc)

## [0.0.1797485488-g37bd4ae] - 2026-12-17

### Breaking changes

- Remove the `set_website_public_listing` MCP tool. A site's leaderboard listing is set on the audit page, `/audit?lane=web&target=<domain>`, and `audit_website` returns that URL when a call passes `public_listing`. by @brettdavies in [#699](https://github.com/brettdavies/agentnative-site/pull/699)

### Added

- Add square logo marks at `/logo-512.png`, `/logo-400.png` and `/logo.svg`. by @brettdavies in [#700](https://github.com/brettdavies/agentnative-site/pull/700)
- Add `/terms` and `/support`, each with a markdown twin, and link both from the footer.
- Add a section to `/privacy` on what an MCP tool call stores.
- Add browser access to `/mcp` for `https://glama.ai`, whose Inspector tests a server from the visitor's browser: a CORS preflight answer, and `Access-Control-Allow-Origin` and `Vary: Origin` on every response to that origin. The browser origin reads stored scorecards and starts no audit. by @brettdavies in [#702](https://github.com/brettdavies/agentnative-site/pull/702)
- Add the `CLIENT_IP_HMAC_SECRET` Worker secret, required on both Workers. Without it `POST /mcp` answers 500 and fresh audits answer `service_misconfigured`. by @brettdavies in [#707](https://github.com/brettdavies/agentnative-site/pull/707)
- Name the operator of anc.dev on the support and terms pages. by @brettdavies in [#708](https://github.com/brettdavies/agentnative-site/pull/708)

### Changed

- [/contribute](/contribute) routes questions about the spec, skill package issues, and tool proposals for the leaderboard to this site's repository. Only `anc` CLI bugs, grading findings and CLI feature requests go to the CLI repository. by @brettdavies in [#698](https://github.com/brettdavies/agentnative-site/pull/698)
- Rewrite the descriptions and parameter text of all 13 MCP tools so each opens with what it does and names the tool to use instead. The `tools` array shrinks from 20,775 to 19,385 bytes. by @brettdavies in [#699](https://github.com/brettdavies/agentnative-site/pull/699)
- Rewrite the MCP rate-limit section of `/mcp-skill` and `/auth.md` around the four counters, with a table of calls that spend no metered unit.
- Change the MCP server's title to "Agent Native (anc.dev)" and its version to 0.2.0, and list `/logo-512.png` first among its icons, in the handshake and both server cards. by @brettdavies in [#700](https://github.com/brettdavies/agentnative-site/pull/700)
- Change the contact on `/privacy` and in the site's structured data from the repository and the operator address to `support@anc.dev`.
- Change `/mcp` to record `browser_origin: true` on the `mcp.request` log line for a request from a listed browser origin, and say so on `/privacy`. by @brettdavies in [#702](https://github.com/brettdavies/agentnative-site/pull/702)
- Change the contact in `/.well-known/security.txt` to `security@anc.dev`, and the contact in `/.well-known/ai.txt` and `/auth.md` to `support@anc.dev`. Both forward to the operator. by @brettdavies in [#703](https://github.com/brettdavies/agentnative-site/pull/703)
- Change the per-client rate limits to key on an HMAC-SHA-256 of the client address, so no rate-limit key or hourly window holds an IP address. Per-client counters restart when this deploys. by @brettdavies in [#707](https://github.com/brettdavies/agentnative-site/pull/707)
- Change the footer's "Ask an AI" links on scorecards, principle pages and the leaderboard to ask about that page, naming its markdown version on anc.dev. by @brettdavies in [#711](https://github.com/brettdavies/agentnative-site/pull/711)
- Change the footer question on other pages (terms, privacy, about, install, not-found and the rest) from the CLI standard to the website audit.
- Change the MCP server description, representative queries and instructions to name websites first, and change `tools/list` to return the four website tools ahead of the CLI, principle and spec tools. by @brettdavies in [#712](https://github.com/brettdavies/agentnative-site/pull/712)
- Change `auth.md`, the agent-skills index, the JSON-LD graph, `llms.txt` (website scorecards now precede the CLI scorecards, under a renamed `## CLI scorecards` heading), and the WebMCP tool descriptions to name websites before CLIs.
- Change the `error.message` and `error.cta` text of the `invalid_body`, `target_empty` and `invalid_target` responses on `/api/score`, and the matching form messages, to name a website first. Codes and field names are unchanged.
- Change the default lane on the homepage, `/scorecards` and `/audit` from CLI to Website. A stored CLI preference and an explicit `?lane=` still win. by @brettdavies in [#714](https://github.com/brettdavies/agentnative-site/pull/714)
- List Website before CLI in the lane toggle on the homepage, `/scorecards` and `/audit`.
- Change the site-wide social card to three website-first lines, with its meter captioned as anc.dev's website audit score on the checks that apply. by @brettdavies in [#715](https://github.com/brettdavies/agentnative-site/pull/715)
- Change the site-wide card's URL in `og:image`, `twitter:image`, and the JSON-LD `image` to `/og-image-<hash>.png`, cached for a year, so a redrawn card gets a new URL.
- Change `/og-image.png` from a year-long immutable cache to the short cache. It serves the current card.
- Change the `/scorecards` heading and lede to follow the selected tab, showing the website leaderboard's copy by default. by @brettdavies in [#716](https://github.com/brettdavies/agentnative-site/pull/716)
- Change the `/scorecards` page title and meta description to name both leaderboards, websites first.

### Fixed

- Fix `/privacy`, which said no record the site writes contains a client IP address. It now says the rate-limit counters, the platform's bindings and the hourly windows in Workers KV, are keyed on the client's IP address, expire within two hours, and serve nothing but the limits. by @brettdavies in [#700](https://github.com/brettdavies/agentnative-site/pull/700)
- Fix the `/privacy` section on what an MCP tool call stores. A read-only call also adds one unit to the daily count of MCP calls, an audit call is also counted in the view tally and sent to the operator as an audit email, and the request log line carries more fields than the page listed. A read of a templated resource names the resource.
- Fix the client guide's server-cards section, which said the card carries two icons. It carries three.
- Fix `score_cli` sending a caller to `get_scorecard` and back when live scoring is off: an input with no stored scorecard now gets a message saying none exists and no audit can run, with no next tool. by @brettdavies in [#709](https://github.com/brettdavies/agentnative-site/pull/709)
- Fix `score_cli` answering "disabled" for a tool that already has a stored scorecard while live scoring is off: it returns the scorecard as usual.
- Fix `audit_website` pointing at `get_website_audit` when the website audit is switched off and the site has no stored scorecard, which sent agents in a loop between the two tools. by @brettdavies in [#710](https://github.com/brettdavies/agentnative-site/pull/710)
- Fix the CORS section of `auth.md` to name the listed browser origin that can reach the read tools. by @brettdavies in [#712](https://github.com/brettdavies/agentnative-site/pull/712)
- Fix the website audit form asking to unlist a site when nobody touched the listing box. by @brettdavies in [#713](https://github.com/brettdavies/agentnative-site/pull/713)
- Fix curated websites being stored or reported as unlisted: they are always listed.
- Show one footer ask-an-AI block, not both, in a browser without `:has()`. by @brettdavies in [#714](https://github.com/brettdavies/agentnative-site/pull/714)

### Documentation

- Add a "Connect a client" section to `/mcp-skill` with the Claude Code, Codex, Cursor and VS Code connection steps. by @brettdavies in [#699](https://github.com/brettdavies/agentnative-site/pull/699)
- Change the privacy page to say that rate-limit counters are keyed on an HMAC of the address. by @brettdavies in [#707](https://github.com/brettdavies/agentnative-site/pull/707)

## [0.0.1797347131-g20e121e] - 2026-12-15

### Changed

- Change the daily operator email to open with a summary and group audits, answers, views and agent-resource requests by type, with each audit's surface, result and links. by @brettdavies in [#692](https://github.com/brettdavies/agentnative-site/pull/692)
- Change the per-audit operator email to a single `result:` line, with the audited site or tool source linked.
- Change the privacy page to describe the stored per-audit rows (including the text typed when no scorecard was saved), the web app and API surface labels, and the links in the operator emails.

### Fixed

- Fix the archive tier line on `/privacy`: it now lists the trace-event fields the tier holds, states that collection begins on the date its export is enabled, and no longer describes the tier as holding raw events. by @brettdavies in [#689](https://github.com/brettdavies/agentnative-site/pull/689)
- Fix the `readme` section of `get_spec_section` to describe `src/data/spec/` as the frozen spec's home at 0.8.0. `list_spec_sections` lists the same slugs. by @brettdavies in [#693](https://github.com/brettdavies/agentnative-site/pull/693)
- Fix the footer `spec` link, the `sameAs` entry, `/coverage` and `/contribute` to point at `src/data/spec` in this repo, and state on `/contribute` that the spec takes no changes.
- Fix the `agent-native-cli` skill's links to the spec: the bundle's spec README and reading guide, `SKILL.md` and `getting-started.md` point at this repo. The skill is now 0.7.5.

### Documentation

- Document that the spec is frozen at 0.8.0 in the README, CONTRIBUTING, AGENTS, PRODUCT, BRAND and the sync map, and remove the spec repo from issue routing. by @brettdavies in [#693](https://github.com/brettdavies/agentnative-site/pull/693)

**Full Changelog**: [v0.0.1797273852-g31df6e9...v0.0.1797347131-g20e121e](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797273852-g31df6e9...v0.0.1797347131-g20e121e)

## [0.0.1797273852-g31df6e9] - 2026-12-14

### Changed

- Change `/privacy` to say that requests for agent-facing resources (`llms.txt`, `llms-full.txt`, markdown pages, MCP server cards and MCP calls) are counted per day by client class and tool name, kept 90 days, with no address, path or User-Agent text. by @brettdavies in [#677](https://github.com/brettdavies/agentnative-site/pull/677)

**Full Changelog**: [v0.0.1797266070-g6978aa4...v0.0.1797273852-g31df6e9](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797266070-g6978aa4...v0.0.1797273852-g31df6e9)

## [0.0.1797266070-g6978aa4] - 2026-12-14

### Changed

- Change live CLI scoring on staging to anc 0.9.1, which keeps scorecard schema 0.10. When it audits a GitHub branch's source, anc no longer flags code inside an inline `#[cfg(test)]` item. by @brettdavies in [#684](https://github.com/brettdavies/agentnative-site/pull/684)
- Change every CLI scorecard to anc 0.9.1. No score moves because of anc: mods reads 72 instead of 74 on `p3-should-about-long-about`, a row that flips from run to run, and the other 95 tools hold. 60 tools hold the badge.

### Fixed

- Fix the agent-native-cli skill's version table, which named anc 0.8.0 as the current release; the skill is now 0.7.3. by @brettdavies in [#681](https://github.com/brettdavies/agentnative-site/pull/681)
- Fix the agent-native-cli skill's version table to name anc 0.9.1; the skill is now 0.7.4. by @brettdavies in [#684](https://github.com/brettdavies/agentnative-site/pull/684)

**Full Changelog**: [v0.0.1797248125-g9a61d62...v0.0.1797266070-g6978aa4](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797248125-g9a61d62...v0.0.1797266070-g6978aa4)

## [0.0.1797248125-g9a61d62] - 2026-12-14

### Added

- Add a dedicated refusal for local, private, and internal website targets that names `anc web <host>`, on `POST /api/score`, the audit progress page, the `/score/<host>` result page, and the `get_website_audit` and `audit_website` MCP tools. A single-label host such as `https://intranet/` gets it on `POST /api/score` and the MCP tools. The JSON error gains `reason` (`local_target`), `value`, and `next_step`; `code` stays `invalid_target`, at HTTP 400. by @brettdavies in [#509](https://github.com/brettdavies/agentnative-site/pull/509)
- Add an "Audit a local site" section to `/install`.

### Changed

- Change not-run rows and the score note on website results to name the `anc web` command that evaluates those checks from your own network, where it can. by @brettdavies in [#509](https://github.com/brettdavies/agentnative-site/pull/509)
- Change the website audit's reason for a `.internal` host to `internal hostnames are not public hosts`, keeping `cloud metadata hostnames are blocked` for `metadata.google.internal`, the strings `anc web` gives.
- Change live CLI scoring on staging to anc 0.9.0, which keeps scorecard schema 0.10. by @brettdavies in [#678](https://github.com/brettdavies/agentnative-site/pull/678)
- Change every CLI scorecard to anc 0.9.0. `p2-must-output-flag` finds a JSON output flag declared two command levels down, so gh rises from 69 to 71 and earns the badge. anc's own `web` verb takes anc from 100 to 99, and mods reads 74 on `p3-should-about-long-about`, a row that flips from run to run. 2 tools score higher, 1 lower, 93 hold, and 60 hold the badge.

### Fixed

- Fix links in the audit failure panel, which rendered in the browser's default blue and were close to invisible in dark mode. by @brettdavies in [#509](https://github.com/brettdavies/agentnative-site/pull/509)
- Fix fragment links, which landed their heading under the sticky header on every page.

**Full Changelog**: [v0.0.1797228641-g7ae48a6...v0.0.1797248125-g9a61d62](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797228641-g7ae48a6...v0.0.1797248125-g9a61d62)

## [0.0.1797228641-g7ae48a6] - 2026-12-14

### Added

- Add `GET /api/web-audit/version`, a public JSON signal carrying `spec_version`, `registry_fingerprint`, and `web_schema_version` for the deployed web audit. by @brettdavies in [#503](https://github.com/brettdavies/agentnative-site/pull/503)
- Add `contract_fingerprint` to `/api/web-audit/version`, a value that moves when the data the `anc` CLI mirrors from this site changes, including a handler or scoring change that moves a conformance scorecard. by @brettdavies in [#504](https://github.com/brettdavies/agentnative-site/pull/504)
- Add `Strict-Transport-Security: max-age=31536000` to every https response. by @brettdavies in [#662](https://github.com/brettdavies/agentnative-site/pull/662)
- Add star-rating markup to scorecard pages. A CLI scorecard at 70 or above, and a website scorecard at 70 or above whose audit found an API, an MCP server, or a sign-in surface, now carries a Schema.org Review that rates the tool or site out of 100 with the score the page prints. Search results can show stars for these pages. Scorecards below 70, documentation and content sites, leaderboards, and anc's own entries carry no rating. by @brettdavies in [#672](https://github.com/brettdavies/agentnative-site/pull/672)

### Fixed

- Fix website scorecard evidence so cutting a long value to 200 characters never splits a character pair, which strict JSON parsers refuse to read. by @brettdavies in [#658](https://github.com/brettdavies/agentnative-site/pull/658)
- Fix the website audit so it reads a JSON response holding an unpaired surrogate as invalid JSON, so no value it reads from JSON carries one into a stored scorecard. by @brettdavies in [#659](https://github.com/brettdavies/agentnative-site/pull/659)
- Fix the `agent-native-cli` skill's Rust references to name xr as the example tool; a pattern xr does not use names no tool. by @brettdavies in [#660](https://github.com/brettdavies/agentnative-site/pull/660)
- Fix `/llms.txt` so its MCP item links the endpoint's description and names `POST https://anc.dev/mcp` in its notes, and stop `/changelog` linking a redirected path, so anc.dev passes its own `llms-txt-links` check. by @brettdavies in [#662](https://github.com/brettdavies/agentnative-site/pull/662)
- Fix revalidation: markdown twins and result-page JSON carry an `ETag` and answer a matching `If-None-Match` with 304.
- Fix crawler 404s: `/sitemap.xml.gz` and `/sitemaps.xml` redirect to `/sitemap.xml`, `/score/<cli>.md` redirects to the scorecard's markdown twin, and the sitemap lists publicly listed website results that search may index.
- Fix the flagged structured-data and Lighthouse warnings: the MCP server states its free offer, the brew install switch's spoken name contains its visible label, audit tables name their columns, and the badge preview states its size.
- Fix a stored scorecard being deleted or reported as missing when storage briefly could not read it. The record stays stored. `POST /api/score` answers 503 `cache_unavailable` with `retry-after`. `get_scorecard` and `score_cli` return `isError: true` with `cache_unavailable` instead of `found: false` or a fresh, metered audit. by @brettdavies in [#671](https://github.com/brettdavies/agentnative-site/pull/671)
- Fix the MCP website tools (`audit_website`, `get_website_audit`, `set_website_public_listing`) so a single-label target (a hostname with no dot, such as `https://intranet/`) is refused by name before any request, with the tool error `blocked: single-label hostname is not a public host`, the way `localhost` and `*.internal` are refused. A single-label host that a site declares or redirects to during an audit is recorded `blocked` and never requested. `anc web` classes the same names local. by @brettdavies in [#674](https://github.com/brettdavies/agentnative-site/pull/674)

### Documentation

- Document the `cache_unavailable` answer from `get_scorecard` and `score_cli` in the MCP client skill. by @brettdavies in [#671](https://github.com/brettdavies/agentnative-site/pull/671)

**Full Changelog**: [v0.0.1797042921-g579791a...v0.0.1797228641-g7ae48a6](https://github.com/brettdavies/agentnative-site/compare/v0.0.1797042921-g579791a...v0.0.1797228641-g7ae48a6)

## [0.0.1797042921-g579791a] - 2026-12-12

### Added

- Add the `/privacy` page, which states what anc.dev derives from a visit, what it never stores, and how long each kind of record is kept, linked from every page footer. by @brettdavies in [#630](https://github.com/brettdavies/agentnative-site/pull/630)
- Add operator email alerts, each naming its environment, when a website audit task fails or the telemetry lake stops receiving events.
- Add an email to the operator for each audit a visitor starts through the audit form, `score_cli`, or `audit_website`, capped at 100 a day, with no IP address or User-Agent in it by @brettdavies in [#632](https://github.com/brettdavies/agentnative-site/pull/632)
- Add the `notify.audit-run` log record, one for each started run, naming whether its email was sent and why not
- Add an ARD v0.91 manifest at `/.well-known/ard.json` that lists the MCP server card with a display name, a description and five representative queries, advertised with `rel="ard"` on every discovery surface. by @brettdavies in [#635](https://github.com/brettdavies/agentnative-site/pull/635)
- Add the `representative-queries` advisory: an ARD manifest entry without 2 to 5 `representativeQueries` passes with a note naming what to add. by @brettdavies in [#636](https://github.com/brettdavies/agentnative-site/pull/636)
- Add a daily email to the operator with the previous day's scorecard page views per scorecard and client class, the audit emails sent and held back, the audit requests answered without a new audit, and the site's own sitemap walks by @brettdavies in [#638](https://github.com/brettdavies/agentnative-site/pull/638)
- Add the `notify.views-digest` and `views.tally` log records
- Add `declared_hosts_omitted` to the web scorecard: how many declared URLs the stored `declared_hosts` trail leaves out. The result page and its markdown twin show the number. by @brettdavies in [#639](https://github.com/brettdavies/agentnative-site/pull/639)
- Add a "scored under older check rules" notice to website scorecards scored under an earlier check registry, with a re-run step: a notice on `/score/<target>`, a line in its markdown twin, an "older rules" mark on website board rows, and additive `registry_outdated`, `current_registry_fingerprint`, and `next_step` fields on web result JSON and on `get_website_audit` (which also returns `next_tool: "audit_website"`). `list_website_audits` rows carry `registry_outdated`. by @brettdavies in [#641](https://github.com/brettdavies/agentnative-site/pull/641)

### Changed

- Change the release preflight and postflight to fail a delegated check that ends without reporting a result, instead of passing it. by @brettdavies in [#634](https://github.com/brettdavies/agentnative-site/pull/634)
- Change both scripts to exit 2 when `scripts/release/_lib.sh` is older than they are.
- Change `/.well-known/ai-catalog.json` to a 301 redirect to `/.well-known/ard.json`, ARD's current manifest location. by @brettdavies in [#635](https://github.com/brettdavies/agentnative-site/pull/635)
- Change the website audit's `ai-catalog` check to `ard`: it reads `/.well-known/ard.json` first and the legacy `/.well-known/ai-catalog.json` second, and holds the manifest to the ARD v0.91 entry schema (required fields, URN identifier, exactly one of `url` or `data`). A manifest found only at the legacy location passes with the `superseded` advisory; a broken manifest at `/.well-known/ard.json` reads `broken` even when the legacy location holds a valid one. by @brettdavies in [#636](https://github.com/brettdavies/agentnative-site/pull/636)
- Change the fix page `/fix/ai-catalog` to a 301 redirect to `/fix/ard`, and `get_web_remediation` to answer `ai-catalog` with the `ard` remediation.
- Change how audit emails are counted so audits that finish together are each counted and emailed, up to the daily cap by @brettdavies in [#638](https://github.com/brettdavies/agentnative-site/pull/638)
- Change the release postflight's sitemap walk to identify itself as `anc-sitemap-walk/1.0`
- Change the link from a website scorecard to the audited site to carry `rel="nofollow"` unless the site is curated and its headline score is 70 or more. by @brettdavies in [#643](https://github.com/brettdavies/agentnative-site/pull/643)
- Change the link from a CLI scorecard to the tool's repository, homepage or package page to carry `rel="nofollow"`.
- Change the ask-an-AI links in the page footer to carry `rel="nofollow"`.
- Expand the `/fix/robots`, `/fix/sitemap` and `/fix/content-signals` pages with the failure each file prevents, a working example, and how to verify it. by @brettdavies in [#647](https://github.com/brettdavies/agentnative-site/pull/647)
- Change the `robots` web check so a site that answers `/robots.txt` with an HTML page, such as a single-page app shell, fails it and scores lower. by @brettdavies in [#648](https://github.com/brettdavies/agentnative-site/pull/648)
- Change the `sitemap` web check so `/sitemap.xml` no longer passes on any `200`: it needs an XML sitemap, an RSS or Atom feed, or a line that is a URL, and an HTML page never passes. Sites that fail it score lower.

### Fixed

- Fix the release preflight and postflight exporting the Cloudflare Access token to child processes when run under `bash -a`. by @brettdavies in [#634](https://github.com/brettdavies/agentnative-site/pull/634)
- Fix the postflight `backport` gate passing on a merged PR whose title only mentions the release version.
- Fix the web scorecard storing a `declared_hosts` entry for every URL a server card lists, with no limit: it keeps every entry anc requested or a result row names, plus the first five others. by @brettdavies in [#639](https://github.com/brettdavies/agentnative-site/pull/639)
- Fix web-audit rows storing unbounded evidence when an audited site sends a very long list: the MCP server card, `server/discover` and authorization server rows now name the first five items and count the rest, and values an MCP server sends in its handshake are cut at 200 characters.
- Fix `HEAD` on the MCP server cards, the API catalog, the ARD manifest and their alias paths returning 405 when the request reaches the Worker; it now gets the same status and headers as `GET`. by @brettdavies in [#640](https://github.com/brettdavies/agentnative-site/pull/640)
- Fix the `Allow` header on those paths' 405 to list `HEAD`: `Allow: GET, HEAD`.
- Fix `/favicon.ico` answering 404. It now serves the site icon at 16, 32 and 48 px, with the same cache headers as `/favicon.svg`. by @brettdavies in [#642](https://github.com/brettdavies/agentnative-site/pull/642)
- Fix low-contrast text in light mode on the SHOULD requirement labels and on amber score text, including the `warn` and `partial` scorecard badges. by @brettdavies in [#646](https://github.com/brettdavies/agentnative-site/pull/646)
- Fix low-contrast comment lines in code blocks.
- Redirect the retired `/fix/well-known-mcp-card` page to `/fix/mcp-server-card`, and answer `get_web_remediation` for `well-known-mcp-card` with the `mcp-server-card` remediation. by @brettdavies in [#647](https://github.com/brettdavies/agentnative-site/pull/647)
- Fix the `content-signals` web check to accept a `Content-Signal` line limited to a path, such as `Content-Signal: /blog/ ai-train=no`. Sites that use only that form score higher. by @brettdavies in [#648](https://github.com/brettdavies/agentnative-site/pull/648)
- Fix the footer's "Ask an AI" links on website scorecards, fix pages, and the web scorecard schema page so they ask about the website audit instead of the CLI standard. by @brettdavies in [#651](https://github.com/brettdavies/agentnative-site/pull/651)
- Fix the same links on the homepage, the leaderboards page, and the audit page so they follow the CLI/Website toggle.
- Fix the heading above those links to read "Ask an AI about this audit" on website pages.

### Documentation

- Change the privacy page to describe the operator emails and to list the three-month audit analytics tier by @brettdavies in [#632](https://github.com/brettdavies/agentnative-site/pull/632)
- Change the privacy page to list the two-day view tally and to describe the daily summary email by @brettdavies in [#638](https://github.com/brettdavies/agentnative-site/pull/638)
- Document the served-only registry fields in the web scorecard schema and in the MCP client guide. by @brettdavies in [#641](https://github.com/brettdavies/agentnative-site/pull/641)

**Full Changelog**: [v0.0.1796878535-g600d31f...v0.0.1797042921-g579791a](https://github.com/brettdavies/agentnative-site/compare/v0.0.1796878535-g600d31f...v0.0.1797042921-g579791a)

## [0.0.1796878535-g600d31f] - 2026-12-10

### Changed

- Change the `agent-native-cli` skill to describe `anc` 0.8.0 and scorecard schema 0.10, including the `waivers` field on `p5-must-force-yes` rows, and bump it to 0.7.1. by @brettdavies in [#625](https://github.com/brettdavies/agentnative-site/pull/625)
- Change live CLI scoring on staging to anc 0.8.0, which writes scorecard schema 0.10. by @brettdavies in [#626](https://github.com/brettdavies/agentnative-site/pull/626)
- Change every CLI scorecard to anc 0.8.0 and spec v0.8.0. `p3-must-version` judges `--version` alone, the JSON error rows run under a JSON mode a top-level subcommand declares, and `p7-should-timeout` applies only to serving and watching commands, so 23 tools score higher, 29 lower, and 60 hold the badge.
- Change the coverage matrix to anc 0.8.0: `p1-should-tty-detection` gets its own source audit for prompts read without a stdin terminal check, the color terminal check moves to `p6-must-no-color`, and `p6-agents-md` is gone.

### Removed

- Remove xsv from the leaderboard: its Homebrew formula is disabled because the upstream repository is archived. by @brettdavies in [#626](https://github.com/brettdavies/agentnative-site/pull/626)

**Full Changelog**: [v0.0.1796777648-gbebfcf4...v0.0.1796878535-g600d31f](https://github.com/brettdavies/agentnative-site/compare/v0.0.1796777648-gbebfcf4...v0.0.1796878535-g600d31f)

## [0.0.1796777648-gbebfcf4] - 2026-12-09

### Breaking changes

- Change `/skill.json` `source.type` from `git` to `archive` and `source.url` from the git remote to the archive URL. Readers that clone `source.url` must download the archive and check `source.digest`. The `install.<host>` and `update` values become `anc skill install <host>` and `anc skill update <host>`. by @brettdavies in [#603](https://github.com/brettdavies/agentnative-site/pull/603)

### Added

- Add the hosted skill package: the archive at `/.well-known/agent-skills/agent-native-cli/<version>.tar.gz`, a `VERSION` pointer beside it, and an `archive` entry in `/.well-known/agent-skills/index.json`. by @brettdavies in [#603](https://github.com/brettdavies/agentnative-site/pull/603)
- Add `source.digest`, `source.size`, `source.media_type`, `source.files`, and `destinations` to `/skill.json`.
- Add `anc_min_version` to `/skill.json`: a top-level string, `"0.8.0"`, the first `anc` release whose `anc skill install` and `anc skill update` read the hosted archive. The page and the WebMCP tool read the same constant.
- Add the WebMCP tool `get_skill_package`, which returns the skill's version, archive URL and digest, and per-host install commands to a browser agent on `/skill`, the homepage, `/mcp-docs`, and the principle pages. by @brettdavies in [#604](https://github.com/brettdavies/agentnative-site/pull/604)
- Add `principles/flag-names.md` to the skill bundle's vendored spec, and bump the `agent-native-cli` skill to 0.7.0 with the spec at v0.8.0. by @brettdavies in [#621](https://github.com/brettdavies/agentnative-site/pull/621)

### Changed

- Change: the `/fix/<id>.md` markdown twins now open with the standard frontmatter block. by @brettdavies in [#587](https://github.com/brettdavies/agentnative-site/pull/587)
- Change the agent-native-cli skill's description to 1,006 characters, so the agent-skills discovery index accepts it. by @brettdavies in [#596](https://github.com/brettdavies/agentnative-site/pull/596)
- Change the skill's update check to compare against the version anc.dev publishes, and its upgrade prompt to check `anc --version` before it runs `anc skill update`.
- Change the skill's update-check instruction to run from the directory `SKILL.md` was read from instead of `$(dirname "$0")`.
- Bump the skill to 0.6.0.
- Change `/skill` to install from the verified archive, with a manual download-and-check path and the `npx skills add` line. by @brettdavies in [#603](https://github.com/brettdavies/agentnative-site/pull/603)
- Change the principle pages to spec v0.8.0: P5 defines a destructive operation by its effect and accepts an author's declaration except for `delete`, `destroy`, `purge`, and `wipe`; P2 accepts an output-format option under another name and defines JSON errors by role; P1's headless-auth requirement covers browser-based flows only; P7's timeout requirement covers commands that can run unbounded; and P1, P6, and P7 name more accepted flag spellings. by @brettdavies in [#621](https://github.com/brettdavies/agentnative-site/pull/621)
- Change the "Flag names" section on `/about` to the v0.8.0 rule: a single letter meets a requirement only when its help definition states that requirement's meaning. Every principle page links to it.
- Change the site's reconciled spec version, shown in the footer and on the social card, to v0.8.0.

### Fixed

- Fix: list every `/fix/<id>` page in `sitemap.xml`, with a `<lastmod>`. by @brettdavies in [#587](https://github.com/brettdavies/agentnative-site/pull/587)
- Fix: redirect the retired `/web-audit/skill/<id>` fix-page paths, and their `.md` twins, to `/fix/<id>` with a 301.
- Fix: link the spec, the web leaderboard, the audit page and the MCP skill page at their final URLs instead of retired or redirecting paths.
- Fix: stop linking the POST-only `/mcp` endpoint from every page's entry list, the homepage and `/mcp-docs`; the endpoint is named as code and `/mcp-docs` is linked. by @brettdavies in [#591](https://github.com/brettdavies/agentnative-site/pull/591)
- Fix: add the Organization `description`, the MCP application `operatingSystem` and the article `datePublished` to the structured data.
- Fix: answer a trailing-slash URL such as `/p1/` with a 301 (a 308 for non-GET methods) instead of a temporary 307.
- Fix the site name that search engines and social cards read: `og:site_name` and the JSON-LD `Organization` and `WebSite` names say `agentnative`, with `anc.dev` as an alternate name. by @brettdavies in [#608](https://github.com/brettdavies/agentnative-site/pull/608)
- Fix the build to accept scorecards at schema 0.10, the version the next `anc` release emits. Scorecards at 0.5 through 0.9 still build. by @brettdavies in [#618](https://github.com/brettdavies/agentnative-site/pull/618)
- Fix page dates staying put when only a page's title or meta description changes: the sitemap `<lastmod>`, JSON-LD `dateModified`, `article:modified_time` and markdown twin date now move with them. by @brettdavies in [#619](https://github.com/brettdavies/agentnative-site/pull/619)

### Documentation

- Document the skill versioning contract, the cache purge, and the rollback rules in `RELEASES.md`. by @brettdavies in [#603](https://github.com/brettdavies/agentnative-site/pull/603)
- Document that the `agent-native-cli` skill is built and released from this repo, and route skill bundle issues to this repo's templates. by @brettdavies in [#605](https://github.com/brettdavies/agentnative-site/pull/605)
- Add schema 0.10's `waivers` row field to the scorecard schema reference: each subcommand a `.anc.toml` `[p5] not_destructive` declaration took out of `p5-must-force-yes`, and the file that declared it. by @brettdavies in [#618](https://github.com/brettdavies/agentnative-site/pull/618)

**Full Changelog**: [v0.0.1796712206-gd29e8fe...v0.0.1796777648-gbebfcf4](https://github.com/brettdavies/agentnative-site/compare/v0.0.1796712206-gd29e8fe...v0.0.1796777648-gbebfcf4)

## [0.0.1796712206-gd29e8fe] - 2026-12-08

### Added

- Add a `## Website scorecards` section to `llms.txt` that lists each curated website scorecard as a markdown twin link named by its domain. by @brettdavies in [#584](https://github.com/brettdavies/agentnative-site/pull/584)

### Changed

- Change `postflight.sh pages`, `sitemap` and `purge` to retry each fetch twice before failing, so a page that recovers within the retries passes. The `/api/score` POST retries only on transient errors. by @brettdavies in [#506](https://github.com/brettdavies/agentnative-site/pull/506)
- Change the `tools/list`, `resources/list`, and `resources/templates/list` cache hint from one hour to five minutes (`ttlMs: 300000`); `resources/read` keeps one hour. by @brettdavies in [#584](https://github.com/brettdavies/agentnative-site/pull/584)

### Fixed

- Fix `postflight.sh`, `preflight.sh` and `mcp-smoke.sh` following redirects on fetches that carry the CF Access credentials; the credentials now go only to the target a gate was given, and `postflight.sh sitemap` reads that target. by @brettdavies in [#506](https://github.com/brettdavies/agentnative-site/pull/506)
- Fix `postflight.sh pages`, `sitemap` and `purge` passing a row whose transfer failed or answered other than 200; the row now fails and names curl's exit status and the HTTP status.
- Fix `postflight.sh pages` passing the home row on the CF Access login page, and `postflight.sh purge` exiting 0 having verified nothing on a missing or rejected token; on staging, `pages`, `retired`, `sitemap`, `purge` and `mcp` now fail and name a missing token.
- Fix `postflight.sh`, `preflight.sh` and `mcp-smoke.sh` keeping the CF Access credentials in a temp file and in every child's environment, and reading an operator's `.curlrc`.
- Fix `postflight.sh --env prod mcp` and `mcp-smoke.sh` against a production host carrying exported staging credentials.
- Fix `flip-kill-switch.sh` and the manual kill-switch recipes writing to wrangler's local store, which reported success and left the deployed Worker serving; they now write deployed KV. by @brettdavies in [#510](https://github.com/brettdavies/agentnative-site/pull/510)
- Fix `check-kill-switch.sh` reading wrangler's local store instead of deployed KV, and reporting a failed read as `ok` when its error said "not found"; any failed read is now `error`.
- Fix the website audit's address check so it audits only global unicast IPv6 addresses, and classifies the IPv6 translation and tunnel spellings of an IPv4 address (NAT64, IPv4-translated, 6to4, ISATAP) by the IPv4 address they carry. by @brettdavies in [#515](https://github.com/brettdavies/agentnative-site/pull/515)
- Fix the website audit's address check so it refuses the multicast, reserved, benchmarking and documentation IPv4 ranges and Azure's metadata address.
- Fix the MCP handshake on both lanes and the SEP-1649 server card to declare `listChanged: false` for tools and resources and no `prompts`; a `subscriptions/listen` call now gets an empty acknowledgement and a stream that ends. by @brettdavies in [#584](https://github.com/brettdavies/agentnative-site/pull/584)
- Fix `get_web_remediation`, `get_scorecard`, and `POST /api/score` to treat a name that is not a table key (such as `constructor`) as unknown: `get_web_remediation` answers `found: false` instead of erroring, and the other two refuse it as unrecognized input.
- Fix `get_scorecard` and `GET /score/<tool>/json` curated answers to report `freshness.scored_at` from the committed scorecard's run start.
- Fix scorecard pages and twins to name principles P4, P5, and P6 as their principle pages do.
- Fix meta descriptions on 18 pages so search engines show them whole: plain text, 25-160 characters, ending at a sentence boundary instead of an ellipsis. Scorecard page descriptions now end with a full stop. by @brettdavies in [#588](https://github.com/brettdavies/agentnative-site/pull/588)
- Fix page titles so every page names agentnative and stays within 15-70 characters: the home page reads `agentnative: the agent-native CLI standard` and every other page ends in ` · agentnative`. by @brettdavies in [#589](https://github.com/brettdavies/agentnative-site/pull/589)
- Fix the `/mcp` `tools/list` entry for `set_website_public_listing` to declare `openWorldHint: true`, because it changes the public listing of any audited website. by @brettdavies in [#593](https://github.com/brettdavies/agentnative-site/pull/593)
- Fix live CLI scoring of npm and bun packages whose command differs from the package name (such as `@hono/cli`, which installs `hono`): the scorer now audits the command the package declares in its `package.json` `bin`, and when it cannot pick one command, the error names the commands the package declares. by @brettdavies in [#610](https://github.com/brettdavies/agentnative-site/pull/610)

### Documentation

- Fix the manual page checks in `RELEASES-POSTFLIGHT.md`, which could never print `leaderboard: ok`, and remove `-L` from the recipes carrying CF Access credentials. by @brettdavies in [#506](https://github.com/brettdavies/agentnative-site/pull/506)
- Fix the R2 reachability recipe in `live-scoring-monitoring.md`, which named a wrangler command that does not exist. by @brettdavies in [#510](https://github.com/brettdavies/agentnative-site/pull/510)
- Fix the client guide's example answers to carry the spec version the server sends; the curated `get_scorecard` example carries the spec, score, and `anc_version` of its committed scorecard. by @brettdavies in [#584](https://github.com/brettdavies/agentnative-site/pull/584)

**Full Changelog**: [v0.0.1794552806-gcc795eb...v0.0.1796712206-gd29e8fe](https://github.com/brettdavies/agentnative-site/compare/v0.0.1794552806-gcc795eb...v0.0.1796712206-gd29e8fe)

## [0.0.1794552806-gcc795eb] - 2026-11-13

### Added

- Add `title`, `description`, `websiteUrl`, and `icons` to the MCP server's `serverInfo`, on the legacy `initialize` result and in every modern result's `_meta`. by @brettdavies in [#578](https://github.com/brettdavies/agentnative-site/pull/578)
- Add `icons` to the SEP-2127 server card at `/mcp/server-card`.
- Add the `set_website_public_listing` MCP tool, which opts a site in to or out of the public website leaderboard and does nothing else. by @brettdavies in [#579](https://github.com/brettdavies/agentnative-site/pull/579)
- Add a `web-listing.change` log record for each listing change `set_website_public_listing` applies, so Workers Logs shows when and for which site a listing changed through MCP. by @brettdavies in [#580](https://github.com/brettdavies/agentnative-site/pull/580)

### Changed

- Change the MCP server's title and description, on both server cards and the handshake, to cover website scoring and the leaderboards alongside CLI scoring and the principles. by @brettdavies in [#578](https://github.com/brettdavies/agentnative-site/pull/578)
- Change `audit_website` so it no longer accepts `public_listing`; a call that sends it is refused with a pointer to `set_website_public_listing`, and an audit never changes a site's listing. by @brettdavies in [#579](https://github.com/brettdavies/agentnative-site/pull/579)
- Change `audit_website` to refuse any argument it does not declare, where it ignored one before.
- Change every MCP tool to refuse an argument it does not declare, with `isError: true` and an `Input validation error` message naming the key, where the tool ignored the argument before. by @brettdavies in [#582](https://github.com/brettdavies/agentnative-site/pull/582)
- Change the eleven read tools to declare `idempotentHint: true`.

### Fixed

- Fix a held followed website audit writing back a listing it resolved before the run, so it keeps the listing stored when it writes. by @brettdavies in [#581](https://github.com/brettdavies/agentnative-site/pull/581)

### Removed

- Remove `search_tools`' `principle_min_score`, which filtered nothing. by @brettdavies in [#582](https://github.com/brettdavies/agentnative-site/pull/582)

**Full Changelog**: [v0.0.1794455323-g5392089...v0.0.1794552806-gcc795eb](https://github.com/brettdavies/agentnative-site/compare/v0.0.1794455323-g5392089...v0.0.1794552806-gcc795eb)

## [0.0.1794455323-g5392089] - 2026-11-12

### Added

- Add the standard `title`, `description`, `url`, and `dateModified` frontmatter keys to `/scorecards.md`, `/coverage.md`, `/skill.md`, and every `/score/<target>` markdown twin. by @brettdavies in [#573](https://github.com/brettdavies/agentnative-site/pull/573)
- Add `dateModified` and `article:modified_time` to website, live CLI, and branch scorecard pages, giving the day the scoring ran.

### Changed

- Change the sitemap so each curated website scorecard carries a `<lastmod>`: the day its audit ran. by @brettdavies in [#573](https://github.com/brettdavies/agentnative-site/pull/573)
- Change the dates on `/` and `/scorecards`, in the sitemap, JSON-LD, `article:modified_time`, and the twin, to the later of the page's own content date and the newest website audit its board shows.

### Fixed

- Fix the `/scorecards` description, which said the scores run against seven agent-native principles; the standard has eight. by @brettdavies in [#573](https://github.com/brettdavies/agentnative-site/pull/573)

**Full Changelog**: [v0.0.1794452714-g3b6a03d...v0.0.1794455323-g5392089](https://github.com/brettdavies/agentnative-site/compare/v0.0.1794452714-g3b6a03d...v0.0.1794455323-g5392089)

## [0.0.1794452714-g3b6a03d] - 2026-11-12

### Added

- Add a `dateModified` key to the markdown twin frontmatter of the homepage, the principle pages, and the content sub-pages, giving the day the page's content last changed. by @brettdavies in [#569](https://github.com/brettdavies/agentnative-site/pull/569)
- Add `dateModified` to each page's `TechArticle` JSON-LD node, and an `article:modified_time` meta tag, carrying the same date.

### Changed

- Change `/changelog` to record what changed on anc.dev, release by release since launch, with a link to the spec repository's changelog for the standard's own history. by @brettdavies in [#568](https://github.com/brettdavies/agentnative-site/pull/568)
- Change each sitemap `<lastmod>` from the build date to the day the page's content last changed. A curated CLI scorecard page uses the day its audit ran. A seeded website result is listed without a `<lastmod>`. by @brettdavies in [#569](https://github.com/brettdavies/agentnative-site/pull/569)

**Full Changelog**: [v0.0.1794439906-g7cd7f26...v0.0.1794452714-g3b6a03d](https://github.com/brettdavies/agentnative-site/compare/v0.0.1794439906-g7cd7f26...v0.0.1794452714-g3b6a03d)

## [0.0.1794439906-g7cd7f26] - 2026-11-11

### Added

- Web audits treat `www.<domain>` and `<domain>` as one site when either redirects to the other; the scorecard is stored and shown under `<domain>`, `/score/www.<domain>` answers 301, scorecards gain an optional `site_hosts` field, and the unreachable error names a `www.` or bare host that answered. by @brettdavies in [#557](https://github.com/brettdavies/agentnative-site/pull/557)
- Add the site's IndexNow key file at the root. by @brettdavies in [#565](https://github.com/brettdavies/agentnative-site/pull/565)

### Fixed

- Fix `score_cli` starting a live container audit while the `scoring_disabled` kill switch is on; it now answers as it does with live scoring disabled. by @brettdavies in [#552](https://github.com/brettdavies/agentnative-site/pull/552)
- Fix `score_cli`'s live-scoring-disabled answer to carry `next_tool: "get_scorecard"`, as documented.
- Fix a second audit from the same IP within one second failing with `service_misconfigured` (browser and API) or a raw storage error (`score_cli`); the counter write retries once, and a third audit started at the same moment is told to retry in 2 seconds instead of being told the hourly limit is spent. by @brettdavies in [#553](https://github.com/brettdavies/agentnative-site/pull/553)
- Fix a board rebuild dropping a site from the web leaderboard when its stored record could not be read; the site keeps its existing row. by @brettdavies in [#555](https://github.com/brettdavies/agentnative-site/pull/555)
- Fix a failed operator alert email suppressing the next alert for the same failure for an hour. by @brettdavies in [#556](https://github.com/brettdavies/agentnative-site/pull/556)
- Fix the `/mcp` `tools/list` response so each of the eleven read tools declares `destructiveHint: false` and `openWorldHint: false` beside `readOnlyHint: true`, giving every tool all three behavior hints as booleans. by @brettdavies in [#558](https://github.com/brettdavies/agentnative-site/pull/558)
- Fix a CLI scorecard page answering 404 "No audit exists" when its stored record could not be read; it now answers 503 with `Retry-After`, and so does its social card. by @brettdavies in [#559](https://github.com/brettdavies/agentnative-site/pull/559)
- Fix two `score_cli` calls for the same input running two container audits; the second call now waits for the first run and is answered from its result. by @brettdavies in [#560](https://github.com/brettdavies/agentnative-site/pull/560)
- The MCP server instructions now fit the 4,096 characters Claude Code delivers whole, and lead with what the server is for, the guide link, which tool to call first, and what a website audit sends to third-party hosts. The `audit_website` description carries the short third-party disclosure, and its `follow_declarations` parameter carries the full one. by @brettdavies in [#563](https://github.com/brettdavies/agentnative-site/pull/563)
- Fix the `/mcp` server instructions to lead with the purpose, the cache-first sequence with both metered-audit quotas, and the shared 60-per-60-seconds limit, and drop the result-shape paragraph. by @brettdavies in [#564](https://github.com/brettdavies/agentnative-site/pull/564)

### Documentation

- Document `scoring_disabled` as the switch that stops every live CLI audit, with `MCP_LIVE_SCORING_ENABLED` as the MCP-only switch. by @brettdavies in [#552](https://github.com/brettdavies/agentnative-site/pull/552)

**Full Changelog**: [v0.0.1794364986-ga6ad604...v0.0.1794439906-g7cd7f26](https://github.com/brettdavies/agentnative-site/compare/v0.0.1794364986-ga6ad604...v0.0.1794439906-g7cd7f26)

## [0.0.1794364986-ga6ad604] - 2026-11-11

### Fixed

- Fix the web audit reading an MCP server card that says `required: false` and lists no scheme as declaring authentication; `oauth-protected-resource`, `oauth-discovery` and `auth-md` now read not applicable for that open server. by @brettdavies in [#547](https://github.com/brettdavies/agentnative-site/pull/547)
- Remove the OAuth discovery metadata anc.dev published for its MCP server (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/.well-known/jwks.json`, and the `POST /oauth2/token` stub). The server needs no sign-in, and the metadata told clients it did. Each path now answers 404 like any unknown path; `/auth.md` and the server card's `authentication.required: false` remain the statement of the no-auth posture. by @brettdavies in [#548](https://github.com/brettdavies/agentnative-site/pull/548)

**Full Changelog**: [v0.0.1794347407-g9c1e97a...v0.0.1794364986-ga6ad604](https://github.com/brettdavies/agentnative-site/compare/v0.0.1794347407-g9c1e97a...v0.0.1794364986-ga6ad604)

## [0.0.1794347407-g9c1e97a] - 2026-11-10

### Fixed

- Fix MCP clients on the 2026-07-28 protocol timing out on connect when they open a `subscriptions/listen` stream. by @brettdavies in [#543](https://github.com/brettdavies/agentnative-site/pull/543)

### Documentation

- Note in the MCP client skill that `subscriptions/listen` always answers an open `text/event-stream`, whatever the `Accept` value. by @brettdavies in [#543](https://github.com/brettdavies/agentnative-site/pull/543)

**Full Changelog**: [v0.0.1794281993-gc008640...v0.0.1794347407-g9c1e97a](https://github.com/brettdavies/agentnative-site/compare/v0.0.1794281993-gc008640...v0.0.1794347407-g9c1e97a)

## [0.0.1794281993-gc008640] - 2026-11-10

### Added

- Add search indexing for a repo's default-branch scorecard page when the tool earns the agent-native badge. by @brettdavies in [#518](https://github.com/brettdavies/agentnative-site/pull/518)
- Add a link from a CLI scorecard with no repo or homepage to its package's registry page. by @brettdavies in [#534](https://github.com/brettdavies/agentnative-site/pull/534)
- Add a `sandbox_busy` error to the score API, returned with HTTP 503 and the message "The scoring sandbox is busy. Try again in a minute." when no container can be started. by @brettdavies in [#539](https://github.com/brettdavies/agentnative-site/pull/539)

### Changed

- Change website scorecard pages for on-demand audits to be indexable by search engines when the headline score is 70 or more. by @brettdavies in [#520](https://github.com/brettdavies/agentnative-site/pull/520)
- Change the live-scoring image to carry an unprivileged audit user and an execute-only auditor. by @brettdavies in [#532](https://github.com/brettdavies/agentnative-site/pull/532)
- Change live CLI scoring to install and audit each tool as an unprivileged user, with the audit in its own network namespace. by @brettdavies in [#536](https://github.com/brettdavies/agentnative-site/pull/536)
- Change pasted install commands to accept registry package names only. A URL, git form, or path returns `unparseable_install_command`.
- Change live CLI audits to run in a new container for each run, keyed to the audit's target. by @brettdavies in [#539](https://github.com/brettdavies/agentnative-site/pull/539)

### Fixed

- Fix the audit progress page loading the WebMCP in-page tool script, which that page must never load. Live CLI results and the no-audit page stop loading it too, and website results load it once instead of twice. by @brettdavies in [#512](https://github.com/brettdavies/agentnative-site/pull/512)
- Fix JSON-LD on result pages so breadcrumb text stays inside its script element. by @brettdavies in [#514](https://github.com/brettdavies/agentnative-site/pull/514)
- Fix the markdown twins of not-found and progress pages so a target stays inside its code span.
- Fix on-demand CLI scorecards staying out of search results when the tool earns the agent-native badge. by @brettdavies in [#517](https://github.com/brettdavies/agentnative-site/pull/517)
- Fix outbound links from anc.dev to tell the destination site that the visit came from anc.dev. by @brettdavies in [#525](https://github.com/brettdavies/agentnative-site/pull/525)
- Fix a scorecard's link to the audited site or tool so it tells that site which scorecard the visitor came from. by @brettdavies in [#526](https://github.com/brettdavies/agentnative-site/pull/526)
- Fix scorecard pages so the badge score, result status, and coverage counts are HTML-escaped like every other scorecard field. by @brettdavies in [#528](https://github.com/brettdavies/agentnative-site/pull/528)
- Fix live CLI scoring so a run stores only a scorecard that matches anc's published shape. by @brettdavies in [#529](https://github.com/brettdavies/agentnative-site/pull/529)
- Fix live CLI scoring so a direct install cannot be audited under the auditor's own name. by @brettdavies in [#531](https://github.com/brettdavies/agentnative-site/pull/531)
- Fix scorecard pages keeping inbound tracking parameters in the address: they now drop any query parameters on load. by @brettdavies in [#535](https://github.com/brettdavies/agentnative-site/pull/535)
- Fix pages whose text contains a `$` sequence so the text renders as written. by @brettdavies in [#537](https://github.com/brettdavies/agentnative-site/pull/537)
- Fix pages whose text spells a template token, such as `{{BODY}}`, so the text renders as written and the page's JSON-LD stays valid.
- Fix the homepage web board and website audit probe paths so a `$` sequence in a site's title or declared MCP endpoint stays as written.

**Full Changelog**: [v0.0.1793762860-g031ec6e...v0.0.1794281993-gc008640](https://github.com/brettdavies/agentnative-site/compare/v0.0.1793762860-g031ec6e...v0.0.1794281993-gc008640)

## [0.0.1793762860-g031ec6e] - 2026-11-09

### Added

- Add a social card for every scorecard page: a 1200×630 image with the ANC × brand lockup, the score in its band color, and the audit date or tool version, linked from the page's Open Graph and Twitter card tags. by @brettdavies in [#461](https://github.com/brettdavies/agentnative-site/pull/461)
- Add `x-anc-card` and `x-anc-card-logo` response headers on scorecard card images, naming whether the card was drawn or read from storage and where its logo came from.
- Add og:video clips to scorecard pages: a finished scorecard gets a ~3.5 s 1200x630 MP4 that counts up to its score, named in `og:video` once it exists and served at `/og/clip/<target>/<key>.mp4`. by @brettdavies in [#482](https://github.com/brettdavies/agentnative-site/pull/482)
- Add the `OG_VIDEO_ENABLED` switch, which stops every clip render without a deploy while pages keep naming the clips that exist.
- Add `scripts/og/setup.sh` and `scripts/og/status.sh`, with prose output and a `--json` result contract, to set og:video up per environment and to diagnose one scorecard's card and clip.
- Add the `x-anc-clip` and `x-anc-clip-run` diagnostic headers on scorecard pages.
- Add a "Flag names" section to `/about` that states how a requirement's double-dash flag name applies to tools whose help uses single-dash flags, and that a single-letter flag meets only a requirement naming that letter. by @brettdavies in [#486](https://github.com/brettdavies/agentnative-site/pull/486)

### Changed

- Change scorecard card drawing to a separate render Worker; a card the render Worker cannot draw falls back to the site's default card with `x-anc-card: fallback`. by @brettdavies in [#482](https://github.com/brettdavies/agentnative-site/pull/482)
- Change curated scorecard pages to carry `Cache-Tag: cli:<slug>`, purged when their clip lands.
- Change P2, P3, and P5 to the v0.7.0 rules: a documented introspection command such as `kubectl explain` satisfies the runtime-schema requirement, a documented confirmation flag such as `-auto-approve` on `terraform destroy` satisfies the destructive-operation requirement (`schema` / `--schema` and `--yes` / `--force` stay the recommended names), and the per-subcommand example requirement exempts subcommands whose usage line is their whole call shape (`tool version`, `tool logout`). by @brettdavies in [#486](https://github.com/brettdavies/agentnative-site/pull/486)
- Change the site's reconciled spec version, shown in the footer and on the social card, to v0.7.0.
- Change live CLI scoring on staging to anc 0.7.0. `anc audit` exits 3 when an audit errored or none applied; a scorecard it prints is still scored. by @brettdavies in [#488](https://github.com/brettdavies/agentnative-site/pull/488)
- Change every CLI scorecard to anc 0.7.0. The P8 skill-bundle rows read not applicable for a tool with no bundle, flags count only where an option definition declares them, and an output flag no safe probe can validate reads skip, so 70 tools score lower, 19 higher, and 60 hold the badge.
- Change live CLI scoring so a run whose scorecard reports an errored audit is shown but not saved: the next request for the tool scores it fresh, and the progress page says why the result has no page. by @brettdavies in [#490](https://github.com/brettdavies/agentnative-site/pull/490)

### Fixed

- Fix a GitHub repo URL entered in the audit form, such as `https://github.com/owner/repo`, stopping at "That target has no result page" instead of running the audit, and `github.com/owner/repo` failing as unrecognized input. Every spelling of a repo URL now audits the repo it names. by @brettdavies in [#483](https://github.com/brettdavies/agentnative-site/pull/483)
- Fix `scripts/og/smoke.sh` starting its live fixture deploy on anc.dev for `--help`, a missing argument, or an argument that is not an `http://` or `https://` URL; it now prints the usage and exits before any deploy. by @brettdavies in [#485](https://github.com/brettdavies/agentnative-site/pull/485)
- Fix `scripts/og/setup.sh` and `scripts/og/status.sh` printing only their usage text for a bad argument, even under `--json`; they now name the argument and, with `--json`, return the `usage` reason (exit 2).
- Fix principle pages so every "Measured by" list names the audit IDs `anc` reports, and P1, P2, P3, P4, P6, and P7 no longer add conditions, exemptions, or requirements the standard does not have, including P3's top-level example count (2–3) and P1's headless-auth scope (any CLI that authenticates against a remote service). by @brettdavies in [#486](https://github.com/brettdavies/agentnative-site/pull/486)
- Fix `/coverage` and the MCP catalog's requirement summaries for P2's schema surface, P3's subcommand examples, and P5's confirmation flag, which still stated the 0.6.0 rules.
- Fix the scorecard schema page's `evidence` field, which anc 0.7.0 fills on passing rows. by @brettdavies in [#488](https://github.com/brettdavies/agentnative-site/pull/488)
- Fix release changelog entries for PRs whose descriptions use Windows (CRLF) or old Mac (CR) line endings: their bullets no longer break across two lines, and their changelog section is no longer replaced by the PR title. by @brettdavies in [#493](https://github.com/brettdavies/agentnative-site/pull/493)

### Documentation

- Document the scorecard card key, edition, logo lookup, storage, and fonts in `DESIGN.md` §4.13, and the og-cards smoke in `RELEASES-PREFLIGHT.md`. by @brettdavies in [#461](https://github.com/brettdavies/agentnative-site/pull/461)
- Document og:video in `AGENTS.md`, its setup, switch, purge rate and cost watch in `RELEASES.md`, its reason codes in `RELEASES-PREFLIGHT.md`, its iMessage and Discord playback check in `RELEASES-POSTFLIGHT.md`, and the clip, purge and template bump rules in `DESIGN.md` §4.13. by @brettdavies in [#482](https://github.com/brettdavies/agentnative-site/pull/482)
- Document the production og:video enable sequence in the release checklists: `setup.sh production` before the first og:video release merges, then setup, the switch, the curated pass and a check after its deploy. by @brettdavies in [#485](https://github.com/brettdavies/agentnative-site/pull/485)
- Define the curated pass in `CONCEPTS.md`. by @brettdavies in [#487](https://github.com/brettdavies/agentnative-site/pull/487)
- Document in the MCP client guide that a fresh CLI audit reporting an errored audit returns null URLs and is not cached. by @brettdavies in [#490](https://github.com/brettdavies/agentnative-site/pull/490)
