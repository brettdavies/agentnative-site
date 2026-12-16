# C34 mcpub.dev: draft MCP submission

Prepared 2026-12-15 for agentnative-site-prime under U14 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: ready-after-release: R14 (release 1 and U9's gate), then one call.
- Existing anc.dev entry: not checked. The only lookup is the `get` tool, a JSON-RPC POST to `https://mcpub.dev/mcp`, which this read-only pass does not call. The pre-check below runs it at submission.

## Endpoint and request shape

Source: `https://mcpub.dev` (page text, read 2026-12-15), the README and server source of `roverbird/mcpub` (`README.md`, `mcpub/src/main.rs` on `main`, last push 2026-06-04, read 2026-12-15).

- Endpoint: `POST https://mcpub.dev/mcp`, JSON-RPC `tools/call`. No auth, no key.
- `submit` input schema (from `main.rs`): `url` (required, "HTTPS base URL of your MCP server"), `description` ("What does your endpoint do? Be descriptive -- this is what agents search against.").
- Server behavior (from `main.rs`): the URL must start with `https://`; query, fragment and trailing slash are stripped; then it GETs `https://<domain>/.well-known/mcp.json` and accepts any status but 404 (reqwest follows redirects); a duplicate URL answers `-32602` "url already registered". The description has double quotes replaced with single quotes and line breaks with spaces. No name field exists.
- Liveness: `mcp-spider` POSTs `initialize` (protocol `2025-03-26`) to the submitted URL with only `Content-Type: application/json` and user agent `mcp-spider/0.2`, then `tools/list`. anc.dev reads an absent `Accept` as JSON (`src/worker/accept.ts`), so the probe gets an answer rather than the 406.

The URL is therefore the endpoint itself, not the domain root: the spider posts `initialize` to exactly that URL.

## Pre-check call

GET, run now: `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://anc.dev/.well-known/mcp.json` answered `301 https://anc.dev/.well-known/mcp/server-card.json` on 2026-12-15, which passes mcpub's non-404 test.

At submission (a POST; not run here):

```sh
curl -sS -X POST https://mcpub.dev/mcp -H 'Content-Type: application/json' -d '{
  "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": { "name": "get", "arguments": { "url": "https://anc.dev/mcp" } }
}'
```

Stop if it returns a record.

## MCP call arguments

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "submit",
    "arguments": {
      "url": "https://anc.dev/mcp",
      "description": "Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key."
    }
  }
}
```

`description` is copy.md `d200`; it carries no double quote, so it is stored unchanged. mcpub takes no contact field, so `support@anc.dev` does not appear.

Confirmation (KTD6 step 6), from `main.rs`: a text result `{"status": "registered", "message": "Your endpoint is live and will appear in search results immediately."}`. A missing well-known file answers `{"status": "error", "reason": "well_known_missing", ...}`.

## Terms on agent submissions

No terms page: `https://mcpub.dev/terms` and `https://mcpub.dev/llms.txt` answered 404 on 2026-12-15. The repository is Unlicense. The service's own words:

> "Open MCP endpoint directory: list any remote MCP server. No gatekeepers, no GitHub repo, no human review. If your modelcontextprotocol endpoint responds, it's listed!"

Source: `https://github.com/roverbird/mcpub` (repository description), read 2026-12-15.

> "If your server responds, it's listed -- no gatekeepers."

Source: `https://mcpub.dev`, read 2026-12-15.

Nothing read restricts submissions by an agent.

## Contradictions with the plan's A.1 row and the catalog

- U14 step 3 says "the submit call's answer shows whether it read the card". The source shows `submit` reads no card: it checks only that `/.well-known/mcp.json` on the domain does not answer 404, and its answer is `registered` or `well_known_missing`. The card's content never reaches mcpub.
- The catalog's need "`/.well-known/mcp.json` (301 to the SEP-1649 card)" holds: any non-404 passes, and the 301 is followed.
- mcpub has no update or delete tool, so a later description change means no edit path; the listing carries only the URL and the description.

## Fields copy.md does not supply

None.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed.
- The spider's user agent `mcp-spider/0.2` is not among the agents U9 step 5 tests against the zone's Browser Integrity Check; live mode depends on it passing. The archive listing does not.
- Decision 5: `repo_url_keyed: false`.
