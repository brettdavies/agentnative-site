# C09 Meta Muse: skip confirmed from the docs

Prepared 2026-12-15 for agentnative-site-prime under U17 step 3 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: cannot-list: Muse's submission requires business verification, and its value rule excludes a connector whose outcome is public pages or links. Both match the catalog's skip reason.
- Live form: not read. The docs say "Use the submission form" on the Muse Connector Platform; no public form URL is in the served docs page, and the platform is reached signed in. This pass stops at the docs.

## Rules read

Source: `https://platform.muse.ai/docs`, read 2026-12-15.

> "5.2 Business verification and terms: Provide the business information and supporting evidence requested to verify your organization and your authority to submit the connector. Keep these details consistent with your company website and connector listing."

> "A read-only Connector can qualify when the information is the outcome, such as an account report or live inventory analysis. A wrapper around public pages or a list of links alone is not enough."

> "5.5 Test user credentials and demo: Provide and maintain a dedicated test account configured with the permissions and data needed to exercise every submitted tool"

> "6. Review process: We review submissions in three stages. Meeting these guidelines does not guarantee approval."

## Portal fields the docs name

| Section | Field | Value |
| --- | --- | --- |
| 5.1 Connector overview | intended users, tasks, how it improves on browser use, restrictions | copy.md `d2000` would cover it |
| 5.2 Business verification and terms | business information and evidence | none: Brett is verified as an individual (R5) |
| 5.3 Data processing questionnaire | data accessed, protection, sharing, retention, deletion | `https://anc.dev/privacy` |
| 5.4 Integration credentials and tool documentation | endpoint, auth setup, scopes, credentials | `https://anc.dev/mcp`, `auth: none` |
| 5.5 Test user credentials and demo | test account | none needed |
| 5.6 Tool annotation | read/write per tool (coming soon) | n/a |

## Contradictions with the plan's A.1 row and the catalog

- None. The catalog's "(S)" mark on organization verification can drop: section 5.2 states it.

## Fields copy.md does not supply

Not applicable (skipped).

## Strings from PR #699

None.

## Blocks

- R5: business verification. The ledger row is `skipped` with the 5.2 quote.
