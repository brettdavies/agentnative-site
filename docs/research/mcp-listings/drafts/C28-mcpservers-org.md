# C28 mcpservers.org: draft form

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads the form before sending.

## Status

- Verdict: ready-after-release: R14 (release 1 and U9's gate) and U8 (the contact address). U10 for the optional registry-name field.
- Existing anc.dev entry: none seen; `https://mcpservers.org/search?query=anc.dev` returned no page naming `anc.dev/mcp`, `dev.anc/anc` or the repository (2026-12-15).
- Sign-in: none on the page. OAuth: none. CAPTCHA: none in the served markup.

## Form

URL: `https://mcpservers.org/submit` (server-rendered; read with a plain GET, 2026-12-15).

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| Server Name | text (`name`) | none shown | yes | `Agent Native (anc.dev)` |
| Category | select (`category`): Development, Productivity, Database, Search, Web Scraping, File System, Version Control, Communication, Cloud Service, Cloud Storage, Marketing, Finance, Design, Memory, Other | one | yes | `Development` (copy.md) |
| Short Description | text (`description`) | 200 (`maxLength="200"` in the markup) | yes | copy.md `d200`: `Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.` |
| Repository, Website or Documentation | url (`url`) | 512 | yes | `https://anc.dev/mcp-skill` |
| Official MCP Registry Name (optional) | text (`registryName`) | 200 | no | `dev.anc/anc` (after U10) |
| This server supports remote connections | checkbox | | no | checked |
| Contact Email | email (`email`) | none shown | yes | `support@anc.dev` |
| Submission plan | radio: Free ($0, "Review within 2 weeks."), Premium Submit ($39) | one | yes | Free |

Not visible: whether the remote-connections box reveals a further field (an endpoint URL) when ticked. The page's script was not run. If one appears, its value is `https://anc.dev/mcp`.

## Confirmation the form promises

> "{name} submitted successfully. You'll receive an email once your submission is approved."

Source: the page's bundled strings, `https://mcpservers.org/submit`, read 2026-12-15.

## Rules read

> "Listings on mcpservers.org are free. You can optionally upgrade to Premium submit below."

Source: `https://mcpservers.org/submit`, read 2026-12-15. No rule on agent submissions was found on the page.

## Contradictions with the plan's A.1 row and the catalog

- None found. The catalog's 2-week free review and $39 Premium match.

## Fields copy.md does not supply

None.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed.
- U8: the approval mail goes to `support@anc.dev`.
- U10: fill the registry-name field only once `dev.anc/anc` reads active; leave it blank otherwise.
- Paid option (not used): Premium $39 (A.3).
- Decision 5: `repo_url_keyed: false`.
