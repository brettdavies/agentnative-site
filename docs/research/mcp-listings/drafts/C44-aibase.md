# C44 AIBase: draft form (account expected)

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted.

## Status

- Verdict: needs-sign-in: the page carries a login system (Google redirect to `https://mcp.aibase.com/login`, a user-center login URL, a `loginShow` state) and the catalog records an account (Google, email or phone) before submitting. The served form renders without a visible gate, but the send runs in script that was not executed, so whether it asks for sign-in at send time was not seen. Brett signs in once (O5); then the form is re-read.
- Existing anc.dev entry: not checked.
- OAuth: Google sign-in is offered; no scopes are visible. CAPTCHA: none in the served markup.

## Form

URL: `https://mcp.aibase.com/submit` (read with a plain GET, 2026-12-15).

| Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- |
| Name | text ("Please enter name") | none shown | not marked | `Agent Native (anc.dev)` |
| Type | select ("Please select type"); options load in script | one | not marked | the remote option (streamable HTTP) |
| URL | text ("Project URL or official URL") | none shown | not marked | `https://anc.dev/mcp-skill` |
| MCP logo | file upload, `image/*` | "Recommended image size within 500kb, supporting formats jpg/jpeg/png/gif" | not marked | `https://anc.dev/logo-512.png`, downloaded and uploaded |
| Service Configuration | textarea (JSON) | none shown | not marked | below |

Service Configuration, following the placeholder's shape with the key and header lines dropped, since the server takes neither:

```json
{
  "type": "streamableHttp",
  "config": {
    "mcpServers": {
      "anc": {
        "type": "streamableHttp",
        "url": "https://anc.dev/mcp"
      }
    }
  }
}
```

## Confirmation the form promises

Not visible.

## Rules read

> "Good products deserve to be seen, submit your product and let more people know about it"

Source: `https://mcp.aibase.com/submit`, read 2026-12-15. No terms on agent submissions were read; the page links none in its form.

## Contradictions with the plan's A.1 row and the catalog

- None found. The 500 KB logo rule matches; it is a recommendation on the page, and SVG is not among the formats.

## Fields copy.md does not supply

- Type: the option labels load in script; the value is the streamable-HTTP option.
- No contact field is visible; `support@anc.dev` is used if one appears after sign-in.

## Strings from PR #699

None.

## Blocks

- O5: Brett's sign-in in the listings profile; this pass stops before it.
- R14: release 1 live and U9's gate passed; U5 for the logo, whose file size must be read against 500 KB at submission.
- Decision 5: `repo_url_keyed: false`.
