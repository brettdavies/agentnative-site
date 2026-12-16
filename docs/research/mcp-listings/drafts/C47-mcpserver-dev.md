# C47 MCP Server Hub (mcpserver.dev): draft form

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads the form before sending.

## Status

- Verdict: ready-after-release, with one unknown: R14 (release 1 and U9's gate). The header offers "Sign in" and "Publishers Sign in", and the form opens as a dialog whose send runs in script that was not executed, so whether the send asks for sign-in was not seen. If it does, it goes to O5.
- Existing anc.dev entry: none seen; `https://mcpserver.dev/mcp-servers?q=anc.dev` returned no page naming `anc.dev/mcp`, `dev.anc/anc` or the repository (2026-12-15).
- OAuth: none visible. CAPTCHA: none in the served markup.
- Cost: no price is stated for a listing; the footer offers "Promote a listing" (paid, not used).

## Form

URL: `https://mcpserver.dev/mcp-hub`, "Submit server" dialog (read with a plain GET, 2026-12-15).

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| URL | text | none shown | yes | `https://anc.dev/mcp-skill` |
| Title | text | none shown | yes | `Agent Native (anc.dev)` |
| Description | textarea | none shown | yes | copy.md `d200` |
| Logo | file, PNG, JPEG or WebP | none shown | no ("Optional") | `https://anc.dev/logo-512.png`, downloaded and uploaded |
| Category | select: Choose automatically, Browser & Web, Databases & Storage, Search & Knowledge, Developer Tools, Files & Documents, Communication, Productivity, Cloud & DevOps, Data & Analytics, Commerce & Finance, Media Generation, Game Development, Security & Identity, Other | one | no ("We will classify it automatically if omitted.") | `Developer Tools` |
| Keywords | textarea | none shown | no | `agent-native, website-audit, cli, scorecards, developer-tools` |

## Confirmation the form promises

Not visible. The dialog says: "Add a public MCP server repository or page for review."

## Rules read

> "Add a public MCP server repository or page for review."

Source: `https://mcpserver.dev/mcp-hub`, read 2026-12-15. No terms on agent submissions were read.

## Contradictions with the plan's A.1 row and the catalog

- None found. The catalog's `cost: "not stated"` still holds.

## Fields copy.md does not supply

- No contact field is visible; none is sent.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed; U5 for the logo.
- O5 if the send asks for sign-in.
- Decision 5: `repo_url_keyed: false` (the URL is the docs page).
