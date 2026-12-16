# C48 awesome-mcp.com: PR to the companion catalog

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate) and U15 step 1's read of `Xwordsman/awesome-mcp`'s CONTRIBUTING file, templates and recent merged PRs, which this pass did not make, so the entry is not drafted. C48 goes by PR to `Xwordsman/awesome-mcp`, and that PR counts as C48's approved item under Decision 3; the form is not used (Brett, 2026-12-16).
- Existing anc.dev entry: not checked.
- CAPTCHA: none in the served markup.

## Form

URL: `https://awesome-mcp.com/submit`. The fields render in the served page, so they are recorded with values; they were not filled. C48 does not use the form (Brett, 2026-12-16); the table stays as the record of the page read.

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

- The page offers a PR to `Xwordsman/awesome-mcp` beside the form. R8 puts a PR path before a web form, and that PR needs no OAuth grant. The PR counts as C48's approved item under Decision 3 (Brett, 2026-12-16), as the plan's A.1 row and the catalog record. Its CONTRIBUTING file was not read in this pass.

## Fields copy.md does not supply

- The subfolder URL form: copy.md gives the repository and the subfolder separately; the joined URL is built from them.

## Strings from PR #699

None.

## Blocks

- U15's procedure for the PR to `Xwordsman/awesome-mcp`, starting with its CONTRIBUTING file (Decision 3; Brett, 2026-12-16).
- R14: release 1 live and U9's gate passed.
- Decision 5: `repo_url_keyed: true`. A PR entry can be edited by a later PR, so it goes now under the current name (KTD13) and U19 edits it after the rename.
