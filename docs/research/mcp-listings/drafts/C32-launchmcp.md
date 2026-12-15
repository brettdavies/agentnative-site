# C32 Launch MCP: draft API submission

Prepared 2026-12-15 for agentnative-site-prime under U14 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate) and one answer from Brett through agentnative-site-prime (O1): the newsletter field. The docs tell agents to ask the person and never invent it; the plan says omit it (see Contradictions).
- Existing anc.dev or dev.anc entry: none. `GET https://launchmcp.co/api/v1/check?endpoint_url=https://anc.dev/mcp` and `?github_url=https://github.com/brettdavies/agentnative-site` each answered `{"already_listed": false, "listings": [], "pending_submission": null}`; `GET /api/v1/servers?q=anc.dev` answered no results. Read 2026-12-15.

## Endpoint and request shape

Source: `https://launchmcp.co/llms-developers.txt`, `https://launchmcp.co/llms.txt` and `https://launchmcp.co/openapi.json`, read 2026-12-15.

- REST: `POST https://launchmcp.co/api/v1/submissions`, no key. OpenAPI `submitServer`: required `server_name`, `description` (minLength 20, maxLength 2000), `contact_email` (email); optional `github_url`, `endpoint_url`, `homepage_url`, `transport`, `category`, `install_command`, `newsletter` (boolean). `201` "Queued" returns an id and `status_url`; `200` means already listed or queued.
- MCP: `submit_mcp_server` at `https://launchmcp.co/mcp`, same fields.
- Status: `GET https://launchmcp.co/api/v1/submissions/{id}` (pending, approved, rejected, duplicate).

## Pre-check call (GET only)

```sh
curl -sS -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
  -H 'Accept: application/json' \
  'https://launchmcp.co/api/v1/check?endpoint_url=https://anc.dev/mcp'
```

Stop if `already_listed` is true or `pending_submission` is not null.

## Request body

```json
{
  "server_name": "Agent Native (anc.dev)",
  "description": "Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.",
  "endpoint_url": "https://anc.dev/mcp",
  "homepage_url": "https://anc.dev/mcp-skill",
  "github_url": "https://github.com/brettdavies/agentnative-site",
  "transport": "remote",
  "category": "Developer Tools",
  "contact_email": "support@anc.dev"
}
```

Field notes:

- `description` is copy.md `d200` (163 characters, inside 20 to 2000).
- `category`: "Developer Tools" is the first entry of the published list (llms-developers.txt, "Submission categories").
- `transport`: the schema types it as a free string, and the only example is `"local"`. `"remote"` is a guess at the opposite value; drop the field if `tools/list` on `https://launchmcp.co/mcp` shows an enum without it.
- `github_url` is optional. It is included because the launch rules require "a public, unarchived source repository" (below); the repository is public and not archived (`gh repo view`, 2026-12-15).
- `newsletter`: left out pending Brett's answer. If he answers no, add `"newsletter": false`.

```sh
curl -sS -X POST https://launchmcp.co/api/v1/submissions \
  -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' \
  -H 'Content-Type: application/json' --data @c32-body.json
```

Confirmation (KTD6 step 6): `201` with an id and `status_url`. The launch is not live until `GET /api/v1/submissions/{id}` says approved.

## Terms on agent submissions

> "When you submit a server (via the form, API, or MCP tools), you represent that the information is accurate, that you have rights to the content you provide (including logos and copy), and that the server does not intentionally distribute malware or violate applicable law."

Source: `https://launchmcp.co/terms`, "3. Submissions", read 2026-12-15 (page `dateModified` 2026-10-12).

> "Do not abuse rate limits, scrape in a way that degrades the service, attempt unauthorized access, submit fraudulent listings, or use the directory to distribute illegal or harmful material."

Source: `https://launchmcp.co/terms`, read 2026-12-15.

> "Agents **do not publish** community listings for end users unless using an approved partner key path -- default tools queue a **human review**."

Source: `https://launchmcp.co/llms-developers.txt`, read 2026-12-15.

> "Up to 30 submissions an hour per connection; every one is reviewed by a person. A submission also creates the maker's Launch MCP account for contact_email. ... Ask the person for the contact email and the newsletter answer; never invent either."

Source: `https://launchmcp.co/llms.txt`, "For agents", read 2026-12-15.

> "A passed readiness check: a public, unarchived source repository, a README of at least 400 characters, and at least one listed tool."

> "You need to sign in to upvote (GitHub, Google or email). ... Makers can't upvote their own launch."

Source: `https://launchmcp.co/launch-rules`, read 2026-12-15 (page `dateModified` 2026-12-02).

## Contradictions with the plan's A.1 row and the catalog

- U14 step 2 says `newsletter` omitted. The docs say to ask the person and "never invent" the answer, and the OpenAPI field note says "In the EU, UK and some US states they are only subscribed with true", which leaves the default elsewhere unstated. An explicit answer from Brett settles it.
- The launch rules add a readiness check the catalog does not record: a public source repository, a README of 400 characters or more, and at least one listed tool. The repository qualifies; whether its README reads as the server's README is the reviewer's call.
- The catalog's `review_window` (about 48 hours) covers review only; a free launch then takes "the next day with a free slot" (5 launches a day) and still needs 3 upvotes from other accounts. KTD7's 90-day end applies.

## Fields copy.md does not supply

- `transport`: no copy-sheet value; see the field note.
- `newsletter`: Brett's answer, not copy.

## Strings from PR #699

None. The body carries no connect line, example prompt or tool name.

## Blocks

- R14: release 1 live and U9's gate passed.
- O1: Brett's newsletter answer.
- O8: the account Launch MCP creates for `support@anc.dev` sends its mail through the forward; any sign-in link it sends is Brett's to click.
- 3 upvotes from accounts other than the maker's, which no agent can supply.
- Paid option (not used): Instant Launch $39 (A.3) and Newsletter Blast $150 (not in A.3; listed here for the record).
- Decision 5: `repo_url_keyed: false` in the catalog, though the body names the repository in `github_url`; the listing is keyed on the endpoint. U19 edits `github_url` from the maker dashboard if the channel allows it.
