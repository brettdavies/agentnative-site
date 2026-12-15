# C48 awesome-mcp.com: form behind GitHub sign-in

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: needs-sign-in: the page reads "Sign in with GitHub to submit" (read 2026-12-15). This pass stops before the sign-in. The OAuth scopes the GitHub screen asks for were not seen; R9 refuses the grant if it asks for repository write.
- Existing anc.dev entry: not checked.
- CAPTCHA: none in the served markup.

## Form

URL: `https://awesome-mcp.com/submit`. The fields render in the served page, so they are recorded with values; they were not filled.

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| GitHub Repository or Component URL | url | 500 | yes | `https://github.com/brettdavies/agentnative-site/tree/main/src/worker/mcp` |
| Server Display Title | text | 150 | no | `Agent Native (anc.dev)` |
| Primary Category | select: developer-tools, databases-storage, browser-automation, ai-agents-models, search-web, file-systems-docs, communication-social, cloud-devops, productivity-work, auth-security, media-design, finance-crypto | one | not marked | `developer-tools` |
| Short Description | textarea | 10 to 5000 | yes | copy.md `d200` |
| I authorize publishing the title, description, repository URL, category and tags in a public GitHub preview PR when the worker is available. | checkbox | | no | unticked (a public PR is an upstream write outside A.1's approval) |

The "Component URL" label allows a subfolder; the repository's default branch is `main`. Use the bare repository URL instead if the form refuses a tree path.

## Confirmation the form promises

> "Propose factual server metadata for maintainer review. Listing, client compatibility and rankings are not guaranteed by submission."

Source: `https://awesome-mcp.com/submit`, read 2026-12-15.

## Rules read

> "Prefer a public proposal? Open a Pull Request on the companion catalog. Review is required for either submission method."

Source: `https://awesome-mcp.com/submit`, read 2026-12-15; the companion catalog is `github.com/Xwordsman/awesome-mcp`.

## Contradictions with the plan's A.1 row and the catalog

- A.1 and the catalog record only a form behind GitHub sign-in. The page also offers a PR to `Xwordsman/awesome-mcp`. R8 puts a PR path before a web form, and that PR needs no OAuth grant. Decision 3 approves A.1's items, and C48 is on A.1, but its approval names the channel's mechanism as a form; agentnative-site-prime decides whether the PR counts as C48's approved item. Its CONTRIBUTING file was not read in this pass.

## Fields copy.md does not supply

- The subfolder URL form: copy.md gives the repository and the subfolder separately; the joined URL is built from them.

## Strings from PR #699

None.

## Blocks

- O5: Brett's GitHub sign-in, with the scopes read before he approves (R9).
- Or, instead: a decision that the companion-catalog PR is C48's approved item, then U15's procedure.
- R14: release 1 live and U9's gate passed.
- Decision 5: `repo_url_keyed: true`; no edit route was read, so the form path waits for the rename (`held-for-rename`). A PR entry could be edited by a later PR (U19).
