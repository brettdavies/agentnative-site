# C42 MCP Market: form not readable

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: needs-sign-in or operator: the form page is behind a challenge. `GET https://mcpmarket.com/submit` answered HTTP 429 with a "Vercel Security Checkpoint" page ("We're verifying your browser") on 2026-12-15. This pass stops there, as the plan's CAPTCHA rule requires; no field was read.
- Existing anc.dev entry: not checked (the site answers the same checkpoint).

## Form

URL: `https://mcpmarket.com/submit`. Fields, limits, sign-in and confirmation: not visible behind the checkpoint.

The catalog's entry (from roundups, marked S) says a GitHub repository form with a free review queue of 4 to 6 weeks. If that holds when the operator clears the checkpoint in the listings profile, the values are:

| Expected field (S) | Value |
| --- | --- |
| Repository URL | `https://github.com/brettdavies/agentnative-site` |
| Name | `Agent Native (anc.dev)` |
| Description | copy.md `d200` |
| Category | category rule (Developer Tools first) |
| Contact | `support@anc.dev` |

## Rules read

None readable on 2026-12-15.

## Contradictions with the plan's A.1 row and the catalog

- None found; the checkpoint matches the catalog's `captcha: "Vercel checkpoint"`.

## Fields copy.md does not supply

Unknown until the form is read.

## Strings from PR #699

None.

## Blocks

- O6: the Vercel checkpoint, cleared by Brett in the listings profile (`$B handoff`), then the form is read before any value is typed.
- SIGN if the form asks for an account (O5).
- R14: release 1 live and U9's gate passed.
- Decision 5: `repo_url_keyed: true`. Whether an entry can be edited after submission is unknown; until that is read, the channel waits for the rename (`held-for-rename`).
- Paid option (not used): fast track $69 (S), A.3.
