# C49 MCP Server Space: form not visible (script page, sign-in expected)

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: needs-sign-in: `GET https://mcpserver.space/submit/` returns a script shell whose only text is "Submit AI Tools"; the page loads Google Identity Services (`accounts.google.com/gsi/client`) and a `Login` component, which matches the catalog's roundup note of Google or GitHub sign-in (S). No form field is in the served markup, and this pass runs no script, so no field, limit or required flag was seen. Stop here; Brett signs in (O5) and the form is read then.
- Existing anc.dev entry: not checked.
- OAuth scopes: not visible. CAPTCHA: none in the served markup.

## Form

URL: `https://mcpserver.space/submit/`. Fields: not visible.

Expected values once the form is read, from copy.md: name `Agent Native (anc.dev)`; URL `https://anc.dev/mcp` (endpoint) or `https://anc.dev/mcp-skill` (docs), by the field's label; description `d200`; category by the rule; tags from copy.md; contact `support@anc.dev`.

## Rules read

None readable. The site links `/terms/` and `/privacy/`, not read in this pass.

## Contradictions with the plan's A.1 row and the catalog

- None found.

## Fields copy.md does not supply

Unknown until the form is read.

## Strings from PR #699

None.

## Blocks

- O5: Brett's sign-in; scopes read before approval (R9).
- R14: release 1 live and U9's gate passed.
- Decision 5: `repo_url_keyed: false`.
