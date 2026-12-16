# C26 punkpeye/awesome-remote-mcp-servers: draft PR

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1), U10 (registry publish), Glama listing the connector (C21; `https://glama.ai/mcp/connectors/dev.anc/anc` answered 404 on 2026-12-15), U11 released in release 2 (the backlink), the star (approved, placed at submission).
- Existing anc.dev or dev.anc entry: none found. Searches run: the full `README.md` at `main` grepped for `anc.dev`, `dev.anc`, `agentnative`, `agent-native`; issue and PR search for `"anc.dev"` (0), `"dev.anc"` (0), `"agentnative"` (2), `"agent-native"` (17). Neither hit is ours: open PR #7206 "Add AgentNative (6 endpoints)" lists another publisher's `agentnative.dennery.ai` endpoints under Glama namespace `com.cazimedia.agentnative`, the name Decision 2's `(anc.dev)` suffix tells apart; #7208 is the same author's other PR.
- Star required: yes. "Star the repository. **This is required: PRs are not merged unless the account opening them has starred the repo.**" Decision 3 approves a star: yes (C26 is one of the three).

## Target

- Repo: `punkpeye/awesome-remote-mcp-servers` (default branch `main`, last push 2026-12-14)
- File or form: `README.md` section "Developer Tools" (anchor `#developer-tools`)
- Mechanism: PR

## Format rules read

Em-dashes in quoted source text (here and in Status) are written as colons.

> "We only merge PRs that show your website links back to your [Glama connector](https://glama.ai/mcp/connectors) listing. Put the URL of the page with the link in the PR description. A GitHub README or the Glama page itself doesn't count."

Source: https://github.com/punkpeye/awesome-remote-mcp-servers/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "Be reachable at a public URL. The endpoint has to answer an MCP `initialize` request. CI checks this on every PR."
> "Be listed as a Glama connector. Every entry carries the connector badge."

Source: same CONTRIBUTING.md, "What belongs here", read 2026-12-15.

> "One entry, three lines" ... "1. Name and homepage. Link the name to the product's homepage or docs: not a GitHub repo." "2. Endpoint in backticks, exactly as a user would paste it into a client." "3. Glama connector badge on the second line." "4. Markers, then ` - `, then a one-sentence description ending in a period, up to 120 characters."

Source: same CONTRIBUTING.md, "Entry format", read 2026-12-15.

> "Every entry needs an authentication marker" with the table: open lock (U+1F513) "No authentication", key "API key or token", locked with key "OAuth".

Source: same CONTRIBUTING.md, "Markers", read 2026-12-15.

> "`NAMESPACE/NAME` is the reverse-DNS identifier from your connector's URL ... CI verifies the connector exists; a badge pointing at a missing connector will fail the check." "The badge is required. PRs that add an entry without one are not merged."

Source: same CONTRIBUTING.md, "Glama connector badge", read 2026-12-15.

> "Alphabetical within each category, case-insensitive."

Source: same CONTRIBUTING.md, "Ordering", read 2026-12-15.

> "CI will label your PR with what it found: whether the endpoint answered, which auth it detected, and whether the badge is present and resolves. If a check disagrees with your entry, fix the entry rather than the check."

Source: same CONTRIBUTING.md, "How to contribute", read 2026-12-15.

PR template fields: `**Server:**`, `**Endpoint:**`, `**Backlink:**` (comment: "page on your website that links to your Glama listing") and four checkboxes. Source: https://github.com/punkpeye/awesome-remote-mcp-servers/blob/main/.github/PULL_REQUEST_TEMPLATE.md, read 2026-12-15.

CI (`check-submission.yml`, `pull_request_target`, runs from the base branch): parses added README lines with three regexes (head line, badge line, marker line), POSTs `initialize` with `protocolVersion` and `MCP-Protocol-Version` `2025-06-18`, no credentials and no `Origin`, follows redirects, 20 s timeout; a JSON body with `result` reads as no auth, a 401 or 403 as key or OAuth. It then GETs `https://glama.ai/mcp/connectors/<slug>` and wants 200. It labels `endpoint-ok`/`endpoint-unreachable`, `has-connector`/`missing-connector`, `invalid-format`, `duplicate`, and always posts the backlink notice. Source: https://github.com/punkpeye/awesome-remote-mcp-servers/blob/main/.github/workflows/check-submission.yml, read 2026-12-15.

Recent entries matched:

- https://github.com/punkpeye/awesome-remote-mcp-servers/pull/8286 (merged 2026-12-13): no-auth server, three-line entry with open lock; body names the endpoint, the Glama connector, and the website page linking to it.
- https://github.com/punkpeye/awesome-remote-mcp-servers/pull/8281 (merged 2026-12-13): no-auth server; body gives the connector URL and "Our page linking to it".
- https://github.com/punkpeye/awesome-remote-mcp-servers/pull/8282 (merged 2026-12-13): same shape with a key marker; body lists the MCP Registry name too.

## Contradictions with the plan's A.1 row and the catalog

- None found. A.1 (STAR, BACK, Glama badge, APPR), U15 step 4 (three-line entry, Glama badge, open-lock marker, U11's page URL in the PR body), copy.md's d120 mapping and the catalog summary all match the CONTRIBUTING file.
- Not in the plan: CI's handshake is a legacy `initialize` with `2025-06-18`. It passes only while `MCP_LEGACY_ENABLED` is `"true"`; with the legacy lane off, the answer is `-32022` with no `result`, and CI labels the PR `endpoint-unreachable`.

## Entry

Insert in the "Developer Tools" section after the `Aeon` entry and before `Agent Stack Directory` (case-insensitive order: "aeon" < "agent native" < "agent stack directory"). Line 3 starts with the open-lock marker (U+1F513), which the format and CI require. Brett allows that one character inside this one entry (Brett, 2026-12-16); this sheet and the rest of our text stay emoji-free, so the block below writes the marker's name, `<open-lock marker U+1F513>`, and the README line in the PR carries the character in its place.

```markdown
- [Agent Native (anc.dev)](https://anc.dev) `https://anc.dev/mcp`
  [![Agent Native (anc.dev) MCP connector](https://glama.ai/mcp/connectors/dev.anc/anc/badges/score.svg)](https://glama.ai/mcp/connectors/dev.anc/anc)
  <open-lock marker U+1F513> - Scores websites and CLIs against the agent-native standard; auth: none, no account or API key.
```

Description is copy.md class `d120` (94 characters, one sentence, ends in a period). Name, homepage, endpoint, connector page and badge URLs are copy.md values. Re-check at submission that the connector URL Glama shows is `dev.anc/anc`; if Glama assigns another slug, both badge URLs change to it and copy.md is corrected first.

## PR or issue title

```text
Add Agent Native (anc.dev) remote MCP server
```

## PR body

```markdown
**Server:** Agent Native (anc.dev)
**Endpoint:** `https://anc.dev/mcp`
**Backlink:** https://anc.dev/support

- [x] The endpoint is public and answers an MCP `initialize` request
- [x] Entry is in the correct category, in alphabetical order
- [x] Entry has its Glama connector badge on the second line
- [x] Auth marker matches what the endpoint actually does

Adds Agent Native (anc.dev) under Developer Tools. Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.

- Glama connector: https://glama.ai/mcp/connectors/dev.anc/anc
- Page on anc.dev that links to it: https://anc.dev/support
- Documentation: https://anc.dev/mcp-skill
- MCP Registry: `dev.anc/anc`
```

Each box is ticked only after the pre-send checks below confirm it.

## Validate or test command

None defined for contributors; the repo's CI runs on its side. No third-party script runs, so no container is needed. Pre-send checks against our own server and Glama (outbound reads with the Googlebot User-Agent):

```sh
# CI's handshake, same body and headers; expect a JSON-RPC "result"
curl -sS -X POST https://anc.dev/mcp \
  -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2025-06-18' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"precheck","version":"1.0.0"}}}'

# CI's connector check; expect 200
curl -s -o /dev/null -w '%{http_code}\n' \
  -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
  https://glama.ai/mcp/connectors/dev.anc/anc

# The backlink is live on the served support page; expect a match
curl -s -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
  -H 'Accept: text/html,application/xhtml+xml' 'https://anc.dev/support?v=1' | grep -c 'glama.ai/mcp/connectors/dev.anc/anc'
```

## Strings from PR #699

None. Every string comes from copy.md.

## Blocks

- R14: release 1 live and U9's gate passed.
- U10: the registry entry `dev.anc/anc` is active (the PR body names it, and Glama's connector syncs from it).
- C21: Glama lists the connector at `https://glama.ai/mcp/connectors/dev.anc/anc` (404 on 2026-12-15), so the badge resolves.
- U11 released (PR2, release 2): `https://anc.dev/support` links the Glama connector page; U6 ships the support page itself in release 1.
- Star on `punkpeye/awesome-remote-mcp-servers` from the submitting account first (Decision 3 approves it).
- `MCP_LEGACY_ENABLED` stays `"true"` until CI has labelled the PR `endpoint-ok`.
- Decision 5: not repo-keyed (`repo_url_keyed: false`); the entry names no repository.
