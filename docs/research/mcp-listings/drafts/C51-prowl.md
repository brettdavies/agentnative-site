# C51 Prowl: draft API registration and domain claim

Prepared 2026-12-15 for agentnative-site-prime under U16 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: ready-after-release: R14 (release 1 and U9's gate). Prowl takes an unauthenticated `POST /v1/register` that queues the service as `pending_review`, so the listing needs no vendor account. The domain claim follows the listing (Brett, 2026-12-16): Brett creates the vendor account once in his own browser, which solves the proof of work at sign-up, since agents solve no challenge (R9). agentnative-site-prime then adds the `_prowl-verify` TXT record on anc.dev and completes the claim through `POST /claim` and `/claim/verify`. The claim lifts the 75 score cap and enables benchmarks.
- Existing anc.dev entry: none. `GET https://prowlrank.com/v1/services/by-domain/anc.dev` answered 404 "No service indexed for domain 'anc.dev'." on 2026-12-15.

## Endpoint and request shape

Source: `https://prowlrank.com/llms.txt`, `https://prowlrank.com/llms-full.txt` and `https://prowlrank.com/openapi.json`, read 2026-12-15.

- `POST https://prowlrank.com/v1/register`. OpenAPI: "Register a service in the Prowl catalog. Requires vendor JWT or agent key auth. Unauthenticated submissions are placed in pending_review status." `201` returns the `ServiceResponse`.
- `ServiceRegisterRequest`: required `name` (1 to 256), `website_url` (1 to 2048), `category` (array, at least 1); optional `description` (up to 4096), `agent_description` (up to 2048), `api_docs_url`, `openapi_spec_url`, `mcp_manifest_url`, `contact_email`, `supports_x402`, `agent_auth_methods` (api_key, wallet_auth, public, email_signup, oauth2_client_credentials, notlogin), `supports_streaming`, `has_sandbox`, `sdks`, `kind`, `usage_guide`, `source`.
- Categories: `GET https://prowlrank.com/v1/categories` (36 on 2026-12-15; no developer-tools entry; `testing` exists).

## Pre-check call (GET only)

```sh
curl -sS -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
  https://prowlrank.com/v1/services/by-domain/anc.dev
```

Stop on a 200.

## Request body

```json
{
  "name": "Agent Native (anc.dev)",
  "website_url": "https://anc.dev",
  "category": ["testing"],
  "description": "Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.",
  "agent_description": "Reads and runs agent-native scorecards for CLI tools and websites, and serves the standard's principles, spec sections and leaderboards over streamable HTTP. auth: none; no account or API key.",
  "api_docs_url": "https://anc.dev/mcp-skill",
  "mcp_manifest_url": "https://anc.dev/mcp/server-card",
  "contact_email": "support@anc.dev",
  "agent_auth_methods": ["public"],
  "supports_x402": false
}
```

Field notes: `category` follows the category rule (no Developer Tools or Development entry; Testing is next). `description` is `d200`, `agent_description` is `d220`. `kind`, `source`, `usage_guide`, `sdks`, `supports_streaming` and `has_sandbox` are left out: their allowed values are not in the schema read.

Confirmation (KTD6 step 6): `201` with a service `id` and `status: pending_review`.

## Terms on agent submissions

> "Register (free, no human step): POST https://prowlrank.com/v1/auth/agents/register"

> "Vendors: email and password (POST /v1/auth/register with a proof of work from GET /v1/auth/pow, /v1/auth/login), then `Authorization: Bearer <jwt>` to claim and manage services."

Source: `https://prowlrank.com/llms.txt`, read 2026-12-15. No terms page restricting agent submissions was read; the service addresses agents directly.

## Contradictions with the plan's A.1 row and the catalog

- A.1 and the catalog record "vendor account, then domain claim" with a proof-of-work challenge and `sign_in: Brett`. The docs offer `POST /v1/register` with no account; an unauthenticated registration goes to `pending_review`. R8 puts this API path first, which makes C51 a U14-style API channel, not a U16 form.
- The claim (account, proof of work, a `_prowl-verify` TXT or well-known file) is not needed to be listed; it lifts the 75 score cap and enables benchmarks. A proof of work is a challenge, which R9 keeps from agents, so Brett solves it at sign-up in his own browser and agentnative-site-prime does the rest (Brett, 2026-12-16).

## Fields copy.md does not supply

- `agent_auth_methods` (`public`) and `supports_x402` (`false`): facts about the server, not copy strings.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed.
- The claim, after the listing: Brett's vendor account, created once in his own browser (plan O10); then the `_prowl-verify` TXT record on anc.dev and the claim calls, by agentnative-site-prime (Brett, 2026-12-16).
- Paid option (not used): benchmarks and AI analysis per call.
- Decision 5: `repo_url_keyed: false`.
