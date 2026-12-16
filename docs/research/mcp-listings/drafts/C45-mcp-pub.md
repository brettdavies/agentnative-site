# C45 MCP Pub (mcp.pub): draft form

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads the form before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U8, and Decision 5: the entry is keyed on the repository URL and no edit route was found, so it waits for the rename (`held-for-rename`) unless agentnative-site-prime reads an edit path first.
- Existing anc.dev entry: not checked (site search at `https://mcp.pub/?s=`, not run).
- Sign-in: none. OAuth: none. CAPTCHA: no CAPTCHA element in the served markup; the WPForms script carries only the plugin's generic reCAPTCHA and Turnstile failure strings.

## Form

URL: `https://mcp.pub/submit/` (WPForms form 56; read with a plain GET, 2026-12-15).

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| GitHub Repository URL | text (`wpforms[fields][1]`), "Use the public repository URL" | none shown | yes | `https://github.com/brettdavies/agentnative-site` |
| Contact Email | email (`wpforms[fields][2]`) | none shown | yes | `support@anc.dev` |
| Notes | textarea (`wpforms[fields][3]`), "Optional context for the editor." | none shown | no | below |

Notes, from copy.md facts:

```text
Agent Native (anc.dev): remote MCP server at https://anc.dev/mcp, streamable HTTP, auth: none; the server needs no account or API key. MCP Registry name: dev.anc/anc. Server code: src/worker/mcp in the repository. Documentation: https://anc.dev/mcp-skill. Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP.
```

Drop the registry sentence if U10 has not run.

## Confirmation the form promises

Not visible in the served markup. The page describes the next step:

> "Receive the GitHub repository URL and contact email." ... "Email the structured field table to MCP Pub for manual approval."

Source: `https://mcp.pub/submit/`, read 2026-12-15.

## Rules read

> "Submit one GitHub URL. MCP Pub turns it into a review draft. You only need to send the repository link and a contact email. Our AI-assisted review reads public GitHub data, identifies MCP parameters, and prepares the field table for editorial review."

Source: `https://mcp.pub/submit/`, read 2026-12-15. No rule on agent submissions was found.

## Contradictions with the plan's A.1 row and the catalog

- The catalog records "Turnstile or reCAPTCHA"; the served form has no challenge element. A challenge at send time still stops the unit (O6).
- The intake reads the repository to identify the server; this repository is a website with the server in `src/worker/mcp`, so the Notes field carries the endpoint and subfolder.

## Fields copy.md does not supply

None; Notes is assembled from copy.md strings.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed.
- U8: the editorial mail goes to `support@anc.dev`.
- U10: the registry sentence in Notes.
- Decision 5: `repo_url_keyed: true`, no edit route read: `held-for-rename`.
