# C46 mcprepository.com: draft form

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads the form before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate) and Decision 5: the one field is the repository URL and no edit route exists, so it waits for the rename (`held-for-rename`). Fit is doubtful: the indexer builds a page from a repository, and this repository is a website whose server lives in a subfolder.
- Existing anc.dev entry: not checked; the indexer answers "already been indexed" for a duplicate at send time.
- Sign-in: none. OAuth: none. CAPTCHA: none.

## Form

URL: `https://mcprepository.com/submit` (read with a plain GET, 2026-12-15).

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| GitHub Repository URL | url (`githubUrl`) | must start with `https://github.com/` (client check) | yes | `https://github.com/brettdavies/agentnative-site` |

The page script posts `{"url": ...}`-shaped JSON to `POST /api/index` (read in the served script; not called).

## Confirmation the form promises

From the served script:

- queued: "Your repository is now queued for validation and processing. Expected MCP Server URL: ${data.url}"
- duplicate: "This repository has already been indexed."
- rejected: "This URL does not point to a valid GitHub repository. Reason: ${data.reason}"

## Rules read

> "Submit a GitHub link if it's an MCP Server that hasn't been indexed on MCPRepository yet."

Source: `https://mcprepository.com/submit`, read 2026-12-15. No contact field, no terms on agent submissions.

## Contradictions with the plan's A.1 row and the catalog

- None found.

## Fields copy.md does not supply

None. No contact field exists, so `support@anc.dev` does not appear.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed.
- Decision 5: `repo_url_keyed: true`, not editable: `held-for-rename`.
