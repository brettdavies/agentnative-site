# C29 AllMCPs: draft API submission

Prepared 2026-12-15 for agentnative-site-prime under U14 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: ready-after-release: R14 (release 1 and U9's gate), then one call. U10 is not needed by this channel's fields, but R20 orders it after the registry.
- Existing anc.dev or dev.anc entry: none found. `GET https://allmcps.com/api/v1/search?q=anc.dev` and `?q=dev.anc` each returned one unrelated server (`930m310n/geomelon-mcp`); `?q=agent-native` returned 20 other products, among them "AgentNative Data Exchange" (`cazimedia.com/agentnative`), the other publisher Decision 2 names. Read 2026-12-15.

## Endpoint and request shape

Two equivalent paths, both public and keyless (source: `https://allmcps.com/llms.txt` and `https://allmcps.com/api/v1/openapi.json`, read 2026-12-15):

- REST: `POST https://allmcps.com/api/v1/submit`, flat JSON. OpenAPI `submitServer`: required `name`, `url` (uri), `description`, `category`, `email` (email); optional `tags` (array), `license`, `authType` (`none`, `api_key`, `oauth`, `other`), `pricingModel` (`free`, `freemium`, `paid`, `byok`), `maintenanceStatus` (`active`, `stable`, `experimental`, `archived`), `compatibleClients` (array), `supportUrl` (uri). `200` answers `success`, `id`, `status: "pending"`, `claim_url`, `badge_markdown`, `email_confirmation_required`.
- MCP: `tools/call` of `submit_mcp_server` at `https://allmcps.com/api/mcp`. llms.txt says to call `tools/list` first for the full schema; it adds `suggestedInstallCommand` and `suggestedInstallArgs`. A plain `GET https://allmcps.com/api/mcp` lists the tool names only (read 2026-12-15); `tools/list` is a POST and was not called here.

Use the REST path: its schema is published, so the body below is checked against it without a call.

## Pre-check calls (GET only)

```sh
UA='Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
curl -sS -A "$UA" 'https://allmcps.com/api/v1/search?q=anc.dev&transport=remote'
curl -sS -A "$UA" 'https://allmcps.com/api/v1/categories'
```

Stop if the search returns an entry whose `url` is on `anc.dev`. From the categories answer, take the exact stored value for "Developer Tools" (on 2026-12-15 the list carried label `Developer Tools`, slug `developer-tools`, stored with an emoji prefix) and put it in `category`.

## Request body

```json
{
  "name": "Agent Native (anc.dev)",
  "url": "https://anc.dev/mcp",
  "description": "Reads and runs agent-native scorecards for CLI tools and websites, and serves the standard's principles, spec sections and leaderboards over streamable HTTP. auth: none; no account or API key.",
  "category": "Developer Tools",
  "email": "support@anc.dev",
  "tags": ["agent-native", "cli", "website-audit", "scorecards", "developer-tools"],
  "license": "MIT",
  "authType": "none",
  "pricingModel": "free",
  "maintenanceStatus": "active",
  "compatibleClients": ["Claude Code", "Codex", "Cursor", "VS Code"],
  "supportUrl": "https://anc.dev/support"
}
```

Field notes:

- `description` is copy.md `d220` (192 characters).
- `url`: the API has one URL field and no separate endpoint field, while the web form has "Repository or website URL" plus "Hosted MCP endpoint". The body gives the endpoint so AllMCPs' remote health check reaches the server, and so a later DNS claim on `anc.dev` matches the listing's host (auth.md: a claim auto-approves when the proven host is "the same host as the listing's server URL"). If agentnative-site-prime prefers the docs page, use `https://anc.dev/mcp-skill`; both are on `anc.dev`.
- `pricingModel`, `maintenanceStatus` and `compatibleClients` are not on copy.md; see "Fields copy.md does not supply".
- `license` is the code license; the spec text's CC BY 4.0 has no slot.

```sh
curl -sS -X POST https://allmcps.com/api/v1/submit \
  -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
  -H 'Content-Type: application/json' --data @c29-body.json
```

Confirmation (KTD6 step 6): a `200` with `success: true`, an `id` and `status: "pending"`. Record `id` and `claim_url` in the ledger.

## Terms on agent submissions

> "submit spam, bulk, or unattended automated submissions, or otherwise abuse the submission or engagement-tracking features of the Site. A single submission made by an AI assistant acting on your behalf through our submission form, API, or MCP server is permitted, and you remain responsible for its accuracy;"

Source: `https://allmcps.com/terms#prohibited-conduct` (5. Prohibited Conduct), read 2026-12-15.

> "AI assistants may submit on behalf of the person authorised to list a server: one accurate submission per server, no bulk or unattended runs (https://allmcps.com/terms#prohibited-conduct)."

Source: `https://allmcps.com/llms.txt`, "Submit an MCP Server (Free)", read 2026-12-15.

> "Submit it with an email address (no account); it goes live after review. Paid placements are optional, labelled, and never change Verified status or organic ranking."

Source: `https://allmcps.com/llms.txt`, read 2026-12-15.

> `email_confirmation_required`: "True when the submitter email has not signed in or confirmed before: it was sent one confirmation link, and review emails go to it only after that link is clicked."

Source: `https://allmcps.com/api/v1/openapi.json`, `submitServer` 200 response, read 2026-12-15.

The plan's run is attended by agentnative-site-prime and sends one call, which fits the single-submission rule; the session that sends it should not run inside an unattended loop.

## Contradictions with the plan's A.1 row and the catalog

- The catalog's `captcha` already records the conflict: llms.txt and the OpenAPI description say the API takes no CAPTCHA ("no CAPTCHA (unlike the human /submit form)"), while auth.md's table lists "Free submit | Turnstile / anti-abuse | `POST /api/v1/submit`". If the call answers with a challenge, stop (`needs-operator`).
- The copy sheet's class `d220` reads "40 to 220" as a limit. The live form states it as advice: "One or two sentences -- 40–220 characters reads best on cards." The API schema sets no length limit.
- The confirmation link in `email_confirmation_required` reaches `support@anc.dev` and through the forward to the operator mailbox. Until it is clicked, review mail is not sent (O8).

## Fields copy.md does not supply

- `pricingModel` (`free`), `maintenanceStatus` (`active`) and `compatibleClients`: the values are facts about the server, not copy-sheet strings. The client list is the set the "Connect a client" section names (below).
- The web form's optional "How did you hear about AllMCPs?" and newsletter box: not on the API; not used.

## Strings from PR #699

- `compatibleClients` `["Claude Code", "Codex", "Cursor", "VS Code"]`: the clients the "Connect a client" section of `content/mcp-skill.md` names (from PR #699 at 4b37886; re-check at landing).

## Blocks

- R14: release 1 live and U9's gate passed (`https://anc.dev/support` answers only after release 1).
- PR #699 landed and released: the client list comes from it.
- O8: the confirmation link sent to `support@anc.dev`.
- Paid option (not used): listing boosts and Premium (A.3); llms.txt also offers a 50% promo code to agents. Needs the operator's approval of that one item.
- Decision 5: `repo_url_keyed: false`; the body names no repository.
