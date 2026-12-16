# C03 Claude Connectors Directory: draft portal sheet

Prepared 2026-12-15 for agentnative-site-prime under U17 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before the portal is opened.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U8, O5 (Brett's sign-in on a paid plan at `claude.ai/directory/manage`), U17 step 1 (the custom-connector test of every tool), and PR #699 landed. The slug, use cases and data-handling answers are settled (Brett, 2026-12-16).
- Existing listing: not checked; the directory is reached signed in.
- CAPTCHA: not visible; the portal is behind sign-in.

## Rules read

Source: `https://claude.com/docs/connectors/building/submission.md`, read 2026-12-15, unless noted.

> "OAuth 2.0 if your tools act on a user's account, or no authentication for public data"

> "**Every tool has a `title` and a `readOnlyHint` or `destructiveHint` annotation**: the portal flags tools that are missing them"

> "**You've tested it in Claude**: add the server as a custom connector and call each tool from a conversation; the portal's **Test & launch** step asks you to confirm this"

> "**Your account can submit**: any paid Claude plan."

> "Plan: Pro, Max, Ultra, Team, or Enterprise. Free accounts can't submit" ... "on Pro, Max, and Ultra, you submit from your own account and there's no role to check."

Source: `https://claude.com/docs/directory/publish.md`, read 2026-12-15.

> "Anthropic scans your submission automatically for policy compliance and, by default, lists it as a Community connector with no action from you. ... Some submissions also get a review from a person, and those review times vary with queue volume."

## Attestations to read back to Brett

Directory terms, as the page states them:

> "All servers in the directory must comply with: Anthropic Software Directory Terms (https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms); Anthropic Software Directory Policy (https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy)"

> "By submitting a connector, you also agree to: Maintain your connector's security and functionality; Respond to security issues promptly; Provide accurate descriptions and documentation"

Test & launch:

> "Confirmation that you've run every tool yourself, either through MCP Inspector or as a custom connector in Claude. Don't put credentials in the portal."

Compliance step:

The public page lists seven required policy acknowledgments: the directory guidelines, first-party API usage, financial transactions, AI media generation, untrusted content in tool results, conversation data collection, and public documentation.

The public page names the seven topics, not their wording. agentnative-site-prime reads each acknowledgment in the portal back to Brett word for word before ticking it and records the text in the ledger note. The two terms documents were not read in this pass; the prime reads them with Brett at the same time.

## Portal fields

| Step | Field (limit) | Value |
| --- | --- | --- |
| 1. Connection | server URL | `https://anc.dev/mcp` (or the custom connector added in U17 step 1); one URL for all users |
| 2. Tools | synced from the server | thirteen tools; none should be flagged (every tool carries a title and all four hints) |
| 3. Listing | server name (100) | `Agent Native (anc.dev)` |
| 3. Listing | one-liner (200) | copy.md `d200` |
| 3. Listing | description (2,000) | copy.md `d2000` |
| 3. Listing | categories (1 to 5) | category rule against the portal's list; one category |
| 3. Listing | documentation URL | `https://anc.dev/mcp-skill` |
| 3. Listing | privacy policy URL | `https://anc.dev/privacy` |
| 3. Listing | support contact | `support@anc.dev` |
| 3. Listing | icon | `https://anc.dev/logo-512.png` (U5) |
| 3. Listing | URL slug (permanent once published) | `agentnative` (copy.md; Brett, 2026-12-16) |
| 4. Use cases | primary use cases | not on copy.md (see below) |
| 4. Use cases | what users need first | "The server needs no account or API key." (copy.md no-account fact) |
| 4. Use cases | reads, writes, or both | not on copy.md (see below) |
| 5. Company | company name | Brett's verified name, typed at submission (copy.md: the Company step as an individual) |
| 5. Company | website | `https://anc.dev` |
| 5. Company | primary contact for review updates | `support@anc.dev` |
| 6. Authentication | authentication requirement | not required (`auth: none`) |
| 7. Data handling | own API, partner's, or third party's | not on copy.md (see below) |
| 7. Data handling | personal health data; sponsored content | not on copy.md (see below) |
| 8. Test & launch | confirmation | after U17 step 1 |
| 9. Compliance | seven acknowledgments | read back to Brett |
| 10. Review and submit | final check | read every value back (KTD6 step 4) |

Answers for the gaps, each a fact about the server rather than copy. Brett chose the slug and confirmed the rest as proposed (Brett, 2026-12-16):

- Slug: `agentnative`, "for discoverability" (Brett, 2026-12-16). It is permanent once published.
- Primary use cases: read or run a website audit and get the fix for a failing check; read a CLI tool's stored agent-native scorecard, or run a fresh CLI audit when none is stored; read the eight principles and the spec text; browse the website leaderboard and the CLI registry. These restate copy.md `d2000`'s five surfaces.
- Reads, writes or both: both. `audit_website` and `score_cli` store a public scorecard (their `readOnlyHint` is false); every other tool reads.
- Data handling: the API is anc.dev's own; no personal health data; no sponsored content.

## Contradictions with the plan's A.1 row and the catalog

- U17 step 1 lists "example prompts" among the portal fields. The public portal steps name none; paired prompts appear only for an MCP App's carousel screenshots, and this server is not an MCP App.
- U17 step 1 says "the 'Company' step as an individual". The step asks for "Company name and website, plus a primary contact"; the docs name no individual option. On Pro, Max and Ultra the listing belongs to the submitting account.
- The catalog's `needs` lists the terms page; the connector requirements name documentation, privacy policy and support, not terms. Not a blocker.

## Fields copy.md does not supply

- Primary use cases; reads/writes; the data-handling answers. Answers above, confirmed by Brett (Brett, 2026-12-16). The slug is on copy.md.

## Strings from PR #699

- The thirteen tool names the Tools step should show, and that every tool carries its title and hints: from PR #699 at 4b37886 (contract test rule 1); re-check at landing.
- U17 step 1's zero-cost inputs for the custom-connector test: the "Calling every tool without spending a metered unit" table in `content/mcp-skill.md` (from PR #699 at 4b37886; re-check at landing): `list_tools`, `list_principles`, `list_spec_sections`, `list_website_audits` with no arguments; `get_tool` and `get_scorecard` and `score_cli` with `{ "slug": "ripgrep" }`; `search_tools` `{ "score_min": 80 }`; `get_principle` `{ "n": 3 }`; `get_spec_section` `{ "slug": "scoring" }`; `get_website_audit` `{ "url": "anc.dev" }`; `get_web_remediation` `{ "check_id": "llms-txt" }`; `audit_website` `{ "url": "localhost" }`.

## Blocks

- R14: release 1 live and U9's gate passed; U5 icon; U6 privacy and support pages.
- U8: review mail goes to `support@anc.dev`.
- O5: Brett's sign-in on his paid plan.
- U17 step 1: every tool called once as a custom connector.
- Decision 5: `repo_url_keyed: false`.
