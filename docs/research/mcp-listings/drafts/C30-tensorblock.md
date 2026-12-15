# C30 TensorBlock MCP Index: draft issue

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U10 (the install field names `dev.anc/anc`), PR #699 landing and released (connect lines and supported clients).
- Existing anc.dev or dev.anc entry: none found. Searches run on 2026-12-15: issue and PR search on `TensorBlock/awesome-mcp-servers` for `anc.dev` (0), `dev.anc` (0), `agentnative` (0), the repository owner handle (0), `"agent-native"` (65 hits, all other products); grep of `docs/developer-productivity--utilities.md`, `docs/code-analysis--quality.md` and `docs/search.md` for `anc.dev`, `agentnative` and the repository owner handle. Code search hit the API rate limit, so the remaining category pages were not grepped; KTD6 step 1 repeats the duplicate check (the form's own checkbox requires it). Name collision to know about: `docs/developer-productivity--utilities.md` line 442 lists "Agent Native Registry" (`agentnativeregistry.com`), a different product with a similar name; it is not anc.dev.
- Star required: no. Closed submissions carry a maintainer comment "Please star https://github.com/TensorBlock/awesome-mcp-servers", a request after the merge, not a condition. Decision 3 approves a star: no, so none is given.

## Target

- Repo: `TensorBlock/awesome-mcp-servers` (default branch `main`, last push 2026-12-15)
- File or form: the issue form `add-mcp-server.yml` at `https://github.com/TensorBlock/awesome-mcp-servers/issues/new?template=add-mcp-server.yml`
- Mechanism: issue form

## Format rules read

> "Thanks for helping improve the TensorBlock MCP Index. If you can edit the category markdown directly, a pull request is still the fastest path. Use this issue form when you want help choosing the category or shaping the entry."

Source: `https://github.com/TensorBlock/awesome-mcp-servers/blob/main/.github/ISSUE_TEMPLATE/add-mcp-server.yml`, read 2026-12-15.

Form fields (same source): title prefix `Add MCP server: `, label `server-submission`.

| id | Label | Type | Required | Options |
| --- | --- | --- | --- | --- |
| `server-name` | Server name | input | yes | placeholder `owner/project-name`; "The public project or package name." |
| `project-url` | Project URL | input | yes | "GitHub repo, package page, homepage, or docs URL." |
| `category` | Best category | dropdown | yes | AI & LLM Integration; Browser Automation & Web Scraping; Cloud Platforms & Services; Code Execution; Databases; Developer Productivity & Utilities; Filesystems; Knowledge Management & Memory; Monitoring & Observability; Operating System & Command Line; Search; Security; Other / not sure |
| `description` | What can an agent do with this server? | textarea | yes | "Keep it short and specific. This text may become the indexed description." |
| `install` | Install or connection instructions | textarea | no | "Include commands, package names, remote endpoint URLs, and required environment variables." |
| `transport` | Transport | dropdown | no | stdio; sse; streamable-http; multiple; unknown |
| `auth` | Auth requirements | dropdown | no | no auth; api-key; oauth; bearer; unknown |
| `clients` | Known supported clients | input | no | placeholder `Claude Desktop, Cursor, Codex, VS Code, other` |
| `license` | License | input | no | placeholder `MIT, Apache-2.0, unknown` |
| `checks` | Before submitting | checkboxes | yes | "I searched the repo for this project URL or name to avoid duplicates." |

> "If you are not sure where the server belongs, use the Add MCP server issue form and we can help route it. When the form has enough information, automation can draft a PR with both the markdown entry and a metadata sidecar."

> "Add one markdown bullet using this format: `- [Server Name](https://github.com/owner/repo): Brief description of what the MCP server lets an agent do. Install: `npx your-package`.`"

Source: `https://github.com/TensorBlock/awesome-mcp-servers/blob/main/README.md` ("Add or Improve an Entry"), read 2026-12-15. The repo has no CONTRIBUTING.md (contents API 404); the README holds the rules.

Recent entries matched:

- `https://github.com/TensorBlock/awesome-mcp-servers/issues/9908` (StoreMundi, remote, opened and closed 2026-12-15): automation drafted PR #9909, merged the same day; it added one bullet to `docs/search.md` (the description field verbatim) and a sidecar `data/server-metadata/<id>.json` with `links.endpoint`, `transport`, `auth`, `clients`, `license`.
- `https://github.com/TensorBlock/awesome-mcp-servers/issues/9898` (FaxDash, remote, opened and closed 2026-12-15): same flow through PR #9899; the install field held the endpoint, transport and registry id.

## Contradictions with the plan's A.1 row and the catalog

- None that blocks. The README and the form both call a PR "the fastest path"; A.1 lists "issue form or PR" and U15 step 4 picks the form, which matches the observed same-day automation (issue to merged PR within hours).
- Category: copy.md's rule takes the first match of Developer Tools, Development, Testing, Other. No option is literally "Developer Tools"; the nearest is "Developer Productivity & Utilities", and a literal reading gives "Other / not sure". The entry takes "Developer Productivity & Utilities"; the prime confirms the reading at submission.

## Entry

Issue form answers, field by field:

- Server name:

  ```text
  Agent Native (anc.dev)
  ```

- Project URL:

  ```text
  https://anc.dev/mcp-skill
  ```

- Best category: `Developer Productivity & Utilities`
- What can an agent do with this server?

  ```text
  Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.
  ```

- Install or connection instructions:

  ````markdown
  Remote endpoint: https://anc.dev/mcp (streamable HTTP, auth: none). No account, API key, or OAuth step. No environment variables.
  Official MCP Registry: dev.anc/anc
  Documentation: https://anc.dev/mcp-skill

  - Claude Code: `claude mcp add --transport http anc https://anc.dev/mcp`
  - Codex: add a table to `~/.codex/config.toml`, or to a trusted project's `.codex/config.toml`:
    ```toml
    [mcp_servers.anc]
    url = "https://anc.dev/mcp"
    ```
  - Cursor: add the server to `~/.cursor/mcp.json`, or to a project's `.cursor/mcp.json`:
    ```json
    { "mcpServers": { "anc": { "url": "https://anc.dev/mcp" } } }
    ```
  - VS Code: run `Chat: Open Customizations`, select MCP Servers, then Add Server. Choose HTTP, enter `https://anc.dev/mcp`, and give it the ID `anc`.
  ````

- Transport: `streamable-http`
- Auth requirements: `no auth`
- Known supported clients:

  ```text
  Claude Code, Codex, Cursor, VS Code
  ```

- License:

  ```text
  MIT (code); the spec text is CC BY 4.0
  ```

- Before submitting: tick "I searched the repo for this project URL or name to avoid duplicates." only after KTD6 step 1's duplicate search passes.

PR alternative, if the prime prefers it: one bullet appended to `docs/developer-productivity--utilities.md` in the README's format, plus no sidecar (the README says the category page "is enough for the PR"):

```markdown
- [Agent Native (anc.dev)](https://anc.dev/mcp-skill): Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key. Install: `claude mcp add --transport http anc https://anc.dev/mcp`.
```

## PR or issue title

```text
Add MCP server: Agent Native (anc.dev)
```

## PR body

n/a (issue). The form's automation drafts the PR.

## Validate or test command

None for the issue route. For the PR alternative, the README lists these for metadata and indexer changes (not required for a plain bullet):

```sh
npm run catalog:build
npm run profiles:build
npm test
npm run typecheck
npm run build
```

Run later per U15 step 1 in a throwaway container that mounts only the fork checkout, with no host home, no inherited environment and no `gh` config, for example:

```sh
docker run --rm --network bridge -e HOME=/tmp -v "$PWD:/w" -w /w node:22@sha256:<digest> sh -c 'npm ci && npm test'
```

## Strings from PR #699

- The four connect lines in the install field (Claude Code, Codex, Cursor, VS Code) and the "No account, API key, or OAuth step." clause, copied from the "Connect a client" section of `content/mcp-skill.md`: from PR #699 at 4b37886; re-check at landing.
- The supported-clients value "Claude Code, Codex, Cursor, VS Code", which is the set of clients that section names: from PR #699 at 4b37886; re-check at landing.

## Blocks

- R14: release 1 live and U9's gate passed.
- U10: the install field names `dev.anc/anc`.
- PR #699 (U3) merged and released: the connect lines and the client list come from it.
- Decision 5: `repo_url_keyed` is false for C30; the entry links the docs URL, not the repository.
