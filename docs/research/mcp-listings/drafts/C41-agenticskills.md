# C41 AgenticSkills: draft form

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads the form before sending.

## Status

- Verdict: ready-after-release: R14 (release 1 and U9's gate), U8, and Brett's verified name typed at submission (a required author field). PR #699 landed for the client list.
- Existing anc.dev entry: none seen; `https://agenticskills.io/search?q=anc.dev` returned no page naming `anc.dev/mcp`, `dev.anc/anc` or the repository (2026-12-15).
- Sign-in: none on the page. OAuth: none. CAPTCHA: none in the served markup.

## Form

URL: `https://agenticskills.io/submit?type=mcp` (server-rendered; read with a plain GET, 2026-12-15).

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| MCP Server Name | text (`name`) | none shown | yes | `Agent Native (anc.dev)` |
| Repository or MCP URL | url (`githubUrl`) | none shown | yes | `https://anc.dev/mcp` |
| Category | select: productivity, developer-tools, cloud-infrastructure, databases, communication, web-search, file-storage, ai-ml, finance, crm-sales, design, analytics, content-cms, security, maps-location, utilities, knowledge-memory, code-execution, home-iot, healthcare, aggregators | one | yes | `developer-tools` |
| Short Description | textarea | 200 ("200 characters max", `maxlength="200"`) | yes | copy.md `d200` |
| Tags | text, comma-separated | none shown | no | `agent-native, website-audit, cli, scorecards, developer-tools` |
| Client Compatibility | checkboxes: Claude, ChatGPT, Cursor, VS Code, Windsurf, Any MCP Client, Other | many | yes | Claude, Cursor, VS Code, Any MCP Client |
| Author Name | text (`authorName`) | none shown | yes | Brett's verified name, typed at submission |
| Email | email | none shown | yes | `support@anc.dev` |
| Website or Twitter | text | none shown | no | `https://anc.dev` |

Repository fallback: the label takes a repository too. If the triage asks for source, the repository is `https://github.com/brettdavies/agentnative-site` (subfolder `src/worker/mcp`).

## Confirmation the form promises

Not visible: the success text is not in the served markup. Record the page's own answer after the send.

## Rules read

> "Listing is free, and every submission is checked against our published criteria before anything appears in the directory."

> "Every submission is checked for a public source, a valid format, and security, then triaged weekly against our inclusion criteria. Listing is selective -- not every submission is added."

Source: `https://agenticskills.io/submit?type=mcp`, read 2026-12-15.

> "When submitting skills, provide accurate information and only submit content you have the right to share."

Source: `https://agenticskills.io/terms`, read 2026-12-15. No rule on agent submissions was found.

## Contradictions with the plan's A.1 row and the catalog

- None against A.1. The form adds a "public source" check the catalog does not record; the repository is public (`gh repo view`, 2026-12-15).

## Fields copy.md does not supply

- Client Compatibility: no copy-sheet value. The ticks follow the clients the "Connect a client" section names (Claude Code, Cursor, VS Code; Codex has no box) plus "Any MCP Client" for a streamable-HTTP server.

## Strings from PR #699

- The client ticks rest on the "Connect a client" section of `content/mcp-skill.md` (from PR #699 at 4b37886; re-check at landing).

## Blocks

- R14: release 1 live and U9's gate passed.
- U8: replies go to `support@anc.dev`.
- Brett's verified name in Author Name, typed in the form by agentnative-site-prime at submission from Brett's answer; not stored here.
- PR #699 landed and released.
- Decision 5: `repo_url_keyed: false`.
