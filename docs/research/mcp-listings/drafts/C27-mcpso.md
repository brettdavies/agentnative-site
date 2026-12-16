# C27 mcp.so: draft issue

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U10 (the title and body name `dev.anc/anc`), U5 (logo URL), PR #699 landing and released (connect lines and example prompt).
- Existing anc.dev or dev.anc entry: none found. Searches run on 2026-12-15 over `chatmcp/mcpso` issues and PRs, open and closed: `anc.dev` (0), `dev.anc` (0), `agentnative` (0), the repository owner handle (0), `anc.dev/mcp` (0), `"agent-native standard"` (1 hit, #2137, another product), `agent-native` and `"Agent Native"` (hits are other products using the adjective; none is anc.dev). The repo holds the site's source, not its listings, so code search does not apply.
- Star required: no; no rule read asks for one. Decision 3 approves a star: no.

## Target

- Repo: `chatmcp/mcpso` (default branch `main`, last push 2026-10-25)
- File or form: a blank issue at `https://github.com/chatmcp/mcpso/issues/new`; the repo has no `.github/ISSUE_TEMPLATE/` directory (contents API answered 404 on 2026-12-15).
- Mechanism: issue

## Format rules read

> "Add an MCP server, client, CLI, Agent Skill, or Loop to the directory. Choose free review or publish immediately with Premium."

Source: `https://mcp.so/submit` (meta description), read 2026-12-15.

> "You can list MCP servers (with their GitHub repository), remote MCP servers (a hosted endpoint URL), MCP clients, AI products, CLI tools, Agent Skills and Loops. A paid listing is a one-time $69 fee: it is published immediately without review and gets a verified badge, featured and priority placement and a dofollow project link."

Source: `https://mcp.so/submit` (page text), read 2026-12-15. The server-rendered page shows only the paid path; the free path in use is a GitHub issue on `chatmcp/mcpso`, titled `Submit Remote MCP Server: <name> (<registry name>)` (3,305 such issues as of 2026-12-15, about a dozen opened that day).

> "Thanks for submitting! It's now listed on MCP.so: https://mcp.so/servers/atmet-chat"

Source: maintainer close on `https://github.com/chatmcp/mcpso/issues/8268`, read 2026-12-15. This is the confirmation string for KTD6 step 6.

The category list read for the category rule: `https://mcp.so/categories` (2026-12-15) offers `developer-tools`, so the category rule picks "Developer Tools".

Recent entries matched:

- `https://github.com/chatmcp/mcpso/issues/8268`: opened 2026-11-28, closed as listed 2026-12-14. Bold `**Field:**` lines: Name, Official MCP Registry name, Remote endpoint URL, Transport, Authentication, Website / Docs, Contact; then Description, Tools, Category.
- `https://github.com/chatmcp/mcpso/issues/8267`: opened 2026-11-28, closed as listed 2026-12-14. Same field set in plain `Field:` lines, plus Repository, Registry, Pricing.
- `https://github.com/chatmcp/mcpso/issues/7787`: opened 2026-11-22, closed as listed 2026-12-08. The closest shape: a no-auth remote server with Name, Type, Server URL, Auth, Homepage, Docs, Repository, Official MCP Registry, Privacy, Support, Category, Tags, Tagline, Description, Install, Example prompt, Logo. The entry below follows this field set.

Observed review window: 16 days from open to the listed close on all three.

## Contradictions with the plan's A.1 row and the catalog

- None found. A.1 and U15 step 4 match the live title pattern and the free issue route. The catalog's `review_window` (about 17 days) matches the 16 days observed.
- Note, not a contradiction: the literal title pattern with the display name gives a doubled parenthesis, `Agent Native (anc.dev) (dev.anc/anc)`. The title below keeps the pattern as U15 step 4 writes it.

## Entry

````markdown
**Name:** Agent Native (anc.dev)
**Type:** Remote MCP Server (Streamable HTTP)
**Server URL:** https://anc.dev/mcp
**Auth:** auth: none. The server needs no account or API key.
**Homepage:** https://anc.dev
**Docs:** https://anc.dev/mcp-skill
**Repository:** https://github.com/brettdavies/agentnative-site (subfolder `src/worker/mcp`; MIT for the code, CC BY 4.0 for the spec text)
**Official MCP Registry:** dev.anc/anc
**Privacy:** https://anc.dev/privacy
**Terms:** https://anc.dev/terms
**Support:** support@anc.dev
**Category:** Developer Tools
**Tags:** agent-native, cli, website-audit, scorecards, developer-tools

**Description:**
Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.

**Tools:**
- CLI registry: `list_tools`, `get_tool`, `search_tools`
- CLI scorecards: `get_scorecard`, `score_cli`
- Websites: `get_website_audit`, `audit_website`, `list_website_audits`, `get_web_remediation`
- Principles: `list_principles`, `get_principle`
- Spec: `list_spec_sections`, `get_spec_section`

**Install:**
- Claude Code: `claude mcp add --transport http anc https://anc.dev/mcp`
- Codex: add a table to `~/.codex/config.toml`, or to a trusted project's `.codex/config.toml`:
  ```toml
  [mcp_servers.anc]
  url = "https://anc.dev/mcp"
  ```
- Cursor: add the server to `~/.cursor/mcp.json`, or to a project's `.cursor/mcp.json`:
  ```json
  { "mcpServers": { "anc": { "url": "https://anc.dev/mcp" } } }
  ```
- VS Code: run `Chat: Open Customizations`, select MCP Servers, then Add Server. Choose HTTP, enter `https://anc.dev/mcp`, and give it the ID `anc`.

**Example prompt:**
- what is ripgrep's agent-native score?

**Logo:** https://anc.dev/logo-512.png
````

## PR or issue title

```text
Submit Remote MCP Server: Agent Native (anc.dev) (dev.anc/anc)
```

## PR body

n/a (issue)

## Validate or test command

None defined. The issue route runs no repo script.

## Strings from PR #699

- The four Install lines (Claude Code, Codex, Cursor, VS Code), copied from the "Connect a client" section of `content/mcp-skill.md`: from PR #699 at 4b37886; re-check at landing.
- The example prompt "what is ripgrep's agent-native score?" (`content/mcp-skill.md` line 29): from PR #699 at 4b37886; re-check at landing.
- The thirteen tool names in Tools: they match copy.md's d2000 text and the served surface at PR #699 at 4b37886 (no `set_website_public_listing`); re-check at landing.

## Blocks

- R14: release 1 live and U9's gate passed.
- U10: the title and the body name `dev.anc/anc`, so the registry entry must read active and latest first.
- U5: the Logo line links `https://anc.dev/logo-512.png`, which answers only after release 1.
- U6: the Terms line links `https://anc.dev/terms`, which answers only after release 1.
- PR #699 (U2, U3) merged and released: the Install lines, the example prompt and the thirteen-tool list come from it.
- Decision 5: `repo_url_keyed` is false for C27; the Repository line names the repo as it is on the day of submission (KTD13), and a rename edit goes through a reply on the issue or mcp.so's own edit route (U19).
- Paid option (not used): $69 one-time listing, already in A.3; needs the operator's approval of that one item.
