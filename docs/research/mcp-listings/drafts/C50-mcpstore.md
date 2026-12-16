# C50 MCP Store (mcpstore.co): form behind sign-in

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: needs-sign-in: `GET https://mcpstore.co/submit` redirects to `https://mcpstore.co/auth/login?next=/submit`, which offers "Sign in with GitHub" and "Sign in with Google" (read 2026-12-15). This pass stops there. OAuth scopes: not visible before the provider screen; R9 refuses repository write.
- Existing anc.dev entry: not checked.
- CAPTCHA: none in the served login page.

## Form

URL: `https://mcpstore.co/submit`. Fields: not visible behind the sign-in.

## Rules read

None on submissions. The home page's markup carries a server-instance form ("Server Name", "Select All Tools", "Authentication Required. Please provide the required environment variables"), which suggests the store runs installable servers for its users. Fit for a remote, no-auth server is read after sign-in.

## Contradictions with the plan's A.1 row and the catalog

- None found; the sign-in matches the catalog's roundup note (S), now confirmed.

## Fields copy.md does not supply

Unknown until the form is read.

## Strings from PR #699

None.

## Blocks

- O5: Brett's sign-in with GitHub or Google; scopes read first (R9).
- R14: release 1 live and U9's gate passed.
- Decision 5: `repo_url_keyed: false` in the catalog; re-read when the form is visible.
