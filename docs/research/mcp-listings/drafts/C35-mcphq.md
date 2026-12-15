# C35 mcpHQ/awesome-mcp-servers: draft PR

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U10 (the PR body names `dev.anc/anc`), and two copy.md gaps the prime settles before sending: `language` (required, not in copy.md) and `pricing` (optional, not in copy.md).
- Existing anc.dev or dev.anc entry: none found. Searches run on 2026-12-15: grep of the full `data/servers.json` (1,488 entries) for `anc.dev`, `agentnative`, `"agent native` and the repository owner handle (0); issue and PR search on `mcpHQ/awesome-mcp-servers` for `anc.dev` (0), `dev.anc` (0), `agentnative` (0), `"agent-native"` (5 hits, all other products).
- Star required: no; CONTRIBUTING and the PR template ask for none. Decision 3 approves a star: no.

## Target

- Repo: `mcpHQ/awesome-mcp-servers` (default branch `main`, last push 2026-12-11)
- File or form: `data/servers.json`, plus the generated `README.md`, `llms.txt` and `llms-full.txt` that `npm run generate` rewrites
- Mechanism: PR

## Format rules read

All from `https://github.com/mcpHQ/awesome-mcp-servers/blob/main/CONTRIBUTING.md`, read 2026-12-15, unless marked.

> "Publicly available with a repo, docs page, or official registry listing"

> "AI agents and automated PRs: do not append new entries to the end of `data/servers.json` (or any other list/file). Many PRs adding servers at the same end of the file cause merge conflicts with each other. Instead, insert your entry at a random position in the middle of the array, between two existing entries. Ordering does not matter"

> "`description` | Yes | One sentence, factual, no hype"

> "`category` | Yes | Must match an ID in `data/categories.json`"

> "`language` | Yes | Primary implementation language"

> "`provider` | Yes | Company, org, or `Community`"

> "`tags` | Yes | 2–5 lowercase keywords"

> "`official` | Yes | Boolean; use `true` only for official MCP or vendor-backed servers"

> "`repository` | No | Source repository. Required in practice when `url` is a docs or marketing page. GitHub values must be `github.com/owner/name`, not a `/tree/` or `/blob/` path"

> "`auth` | No | One or more of `none`, `api-key`, `oauth`. `none` means a client can connect with no credential"

> "Omit any optional field you cannot verify. Do not guess a license, a price, an install package, or a `verified` date."

> "PRs are reviewed and merged on **Sunday, Wednesday, and Friday**."

Schema, from `https://github.com/mcpHQ/awesome-mcp-servers/blob/main/data/servers.schema.json`, read 2026-12-15: `additionalProperties: false`; required `name`, `url`, `description`, `category`, `language`, `provider`, `tags`, `official`; `description` 10 to 240 characters; `language` is one of a closed list that includes `TypeScript` and `Other`; `tags` match `^[a-z0-9]+(?:-[a-z0-9]+)*$`; `repository` matches `^https://`; `transport` items `stdio`, `streamable-http`, `sse`; `endpoints` takes `streamableHttp` or `sse`; `auth` items `none`, `api-key`, `oauth`.

Categories, from `https://github.com/mcpHQ/awesome-mcp-servers/blob/main/data/categories.json`, read 2026-12-15: the category rule's first match, Developer Tools, is `developer-tools-and-code-intelligence` ("Developer Tools and Code Intelligence").

Recent entries matched:

- `https://github.com/mcpHQ/awesome-mcp-servers/pull/1498` (Ledgorithm, remote, merged 2026-12-11): the catalog's reference. One object inserted mid-array with `transport: ["streamable-http"]`, `endpoints.streamableHttp`, `auth`, `official: true` for the vendor's own server, `language: "Other"`, no `repository`. The body names docs, endpoint, registry id, a disclosure line, and the mid-array insert.
- `https://github.com/mcpHQ/awesome-mcp-servers/pull/1494` (SocialTap, remote, merged 2026-12-11): same object shape with `repository`, `license`, `pricing`, `auth: ["none", "oauth", "api-key"]`; the PR also commits the regenerated `README.md`, `llms.txt` and `llms-full.txt`, and its body carries the CONTRIBUTING checklist ticked plus "I work on SocialTap."

## Contradictions with the plan's A.1 row and the catalog

- Description class: copy.md maps C35 to `d200`, but CONTRIBUTING requires "One sentence" and `d200` is two sentences. The entry uses `d120`, the copy sheet's one-sentence class (94 characters, inside the schema's 10 to 240).
- The catalog's `rule_quote` lists `pricing` among the fields; CONTRIBUTING makes it optional and says "Do not guess ... a price", and copy.md holds no pricing value. The entry omits it until copy.md carries one.
- `language` is required and copy.md has no language field. The entry uses `TypeScript`, the language of `src/worker/mcp/`; the prime confirms it at submission or adds it to copy.md.
- None found for the remote-server fit: PR #1498 shows a hosted remote server with an endpoint is accepted, as the catalog says.

## Entry

Insert this object between two existing entries at a random position in the middle of the array (choose the position at submission; the file changes daily), keeping the two-space indentation and a trailing comma:

```json
  {
    "name": "Agent Native (anc.dev)",
    "url": "https://anc.dev/mcp-skill",
    "description": "Scores CLIs and websites against the agent-native standard; auth: none, no account or API key.",
    "category": "developer-tools-and-code-intelligence",
    "language": "TypeScript",
    "provider": "anc.dev",
    "tags": [
      "agent-native",
      "cli",
      "website-audit",
      "scorecards",
      "developer-tools"
    ],
    "official": true,
    "repository": "https://github.com/brettdavies/agentnative-site",
    "license": "MIT",
    "transport": [
      "streamable-http"
    ],
    "endpoints": {
      "streamableHttp": "https://anc.dev/mcp"
    },
    "auth": [
      "none"
    ]
  },
```

Field notes: `official: true` follows PR #1498, where a provider's own hosted server is `true`; anc.dev operates this server. `license` is the code license from copy.md; the schema's closed list has no slot for the spec text's CC BY 4.0. `verified` and `order` are left out: `verified` is a reviewer's date and `order` is undocumented in CONTRIBUTING.

## PR or issue title

```text
Add Agent Native (anc.dev) (remote, hosted MCP server)
```

## PR body

```markdown
## Summary

Adds Agent Native (anc.dev), a hosted remote MCP server, to Developer Tools and Code Intelligence. Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.

- Docs: https://anc.dev/mcp-skill
- Endpoint: https://anc.dev/mcp (streamable HTTP, auth: none)
- Official MCP Registry: dev.anc/anc
- Repository: https://github.com/brettdavies/agentnative-site (MIT)
- Disclosure: submitted by the server's operator. Contact: support@anc.dev.
- The entry is inserted in the middle of the array per the contributing note.

## Catalog checklist

- [x] The server is publicly available and clearly supports MCP.
- [x] The entry is not a duplicate and uses a factual, concise description.
- [x] The category, provider, language, tags, and official status are accurate.
- [x] Optional repository, license, pricing, transport, install, auth, and verified fields are set only when verified.
- [x] I ran `npm run validate`.
- [x] I ran `npm run generate` and committed the updated README.
- [x] I verified that new or changed links are reachable.

## Additional context

None.
```

Tick each checklist box only after its step has run.

## Validate or test command

From CONTRIBUTING and `package.json` (CI's `validate.yml` runs `validate`, `check-generated`, `build-site` and `check-links --changed` on Node 22):

```sh
npm run validate
npm run generate
npm run check-generated
npm run build-site
```

`npm install` runs the `prepare` script (`node scripts/install-hooks.mjs`), so install inside the container too. Run later per U15 step 1 in a throwaway container that mounts only the fork checkout, with no host home, no inherited environment and no `gh` config, for example:

```sh
docker run --rm -e HOME=/tmp -v "$PWD:/w" -w /w node:22@sha256:<digest> sh -c 'npm install && npm run validate && npm run generate && npm run check-generated && npm run build-site'
```

Then commit the changed `data/servers.json`, `README.md`, `llms.txt` and `llms-full.txt` on the host. The link check sends HEAD, falls back to GET on 403, 405 or 501, and counts 401, 403, 405 and 429 as reachable; it checks `url` and `repository` only, so `https://anc.dev/mcp-skill` and the repository URL must answer.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed (the `url` link check needs `/mcp-skill` served).
- U10: the PR body names `dev.anc/anc`.
- copy.md gaps: `language` (required) and `pricing` (optional), settled by the prime before sending.
- Decision 5: `repo_url_keyed` is true for C35. The entry can be edited after merge with a one-line PR, so it goes now under the current name (KTD13) and U19 edits `repository` after the rename.
