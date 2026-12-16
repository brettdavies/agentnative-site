# C43 MCP Atlas: draft form (form does not post anywhere)

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: cannot-list as served: the form's `action` is `https://formspree.io/f/xformid`, a placeholder form id, with `method="POST"` and no script that replaces it in the served page (read 2026-12-15). A send would go to a Formspree id that does not name a real form, so the submission would not reach the site. Do not send; recheck the form at KTD7's next pass.
- Existing anc.dev entry: not checked (the site has a Browse page; no search URL was read).
- Sign-in: none. OAuth: none. CAPTCHA: none in the served markup.

## Form

URL: `https://mcpatlas.dev/submit` (static HTML; read with a plain GET, 2026-12-15).

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| Server Name | text (`name`) | none shown | yes | `Agent Native (anc.dev)` |
| Repository URL | url (`repositoryUrl`) | none shown | yes | `https://github.com/brettdavies/agentnative-site` |
| Package Name (optional) | text | none shown | no | blank (no package) |
| Category | select: Databases & Data, API Integrations, Code & Development, DevOps & Infrastructure, Files & Storage, Knowledge & Search, Communication, AI & Machine Learning, Monitoring & Observability, Security, Content & Media, Productivity | one | yes | `Code & Development` |
| Description | textarea | none shown | yes | copy.md `d200` |
| Capabilities (tools, resources, prompts) | text | none shown | no | `get_website_audit, audit_website, list_website_audits, get_web_remediation, get_scorecard, score_cli, list_tools, get_tool, search_tools, list_principles, get_principle, list_spec_sections, get_spec_section` |
| Contact Email | email | none shown | yes | `support@anc.dev` |

Category note: the list has no "Developer Tools"; "Code & Development" is the entry that carries the rule's second term, "Development".

## Confirmation the form promises

> "Have an MCP server you'd like listed? Fill out the form below and we'll review it for inclusion in the registry."

Source: `https://mcpatlas.dev/submit`, read 2026-12-15. No success text is in the page.

## Contradictions with the plan's A.1 row and the catalog

- The catalog records a working hand-reviewed form. The served form posts to a placeholder Formspree id, so it cannot deliver a submission today.
- The Description field shows no 200-character limit; the catalog's `d200` default applies.

## Fields copy.md does not supply

- Capabilities: the thirteen tool names are not a copy-sheet string; they come from PR #699.

## Strings from PR #699

- The thirteen tool names in Capabilities (from PR #699 at 4b37886; re-check at landing).

## Blocks

- The placeholder form action: nothing to send until the site fixes it.
- R14: release 1 live and U9's gate passed.
- Decision 5: `repo_url_keyed: true`; no edit route was found, so a working form would wait for the rename (`held-for-rename`) unless agentnative-site-prime decides the entry is editable.
- Paid option (not used): paid upgrades, price not recorded.
