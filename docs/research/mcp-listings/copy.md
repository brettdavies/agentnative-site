# MCP listing copy sheet

Every listing fills from this sheet and nothing else (KTD6 step 3). The title and the 100-character description are
the strings `src/shared/mcp-discovery.ts` serves as `MCP_SERVER_TITLE` and `MCP_SERVER_DESCRIPTION` (KTD1); the other
descriptions are derived from that description. Counts are Unicode characters, as each channel counts them. The version
is never typed from this sheet: the registry publish and every form that asks for one read `MCP_SERVER_VERSION` at
submission time (KTD3).

## Identity

| Field | Value |
| --- | --- |
| Display name | `Agent Native (anc.dev)` (22 characters; `MCP_SERVER_TITLE` after U4) |
| Registry name | `dev.anc/anc` |
| Server name (`serverInfo.name`) | `anc` |
| Auth | `auth: none` |
| No-account fact | The server needs no account or API key. |
| Transport | streamable HTTP |
| Contact | `support@anc.dev`, for every contact field except a security contact |
| Security contact | `security@anc.dev`, for any field that asks for a security contact (Brett, 2026-12-16) |
| Publisher or provider field | `anc.dev` |
| Organization description (C25) | `anc.dev publishes the agent-native standard and scores websites and CLI tools against it.` (agentnative-site-prime, 2026-12-19) |
| Organization handle (C05) | `brettdavies`, as an individual |
| Claude directory URL slug (C03, permanent once published) | `agentnative` (Brett, 2026-12-16) |
| A person's name field (C03 Company step, C04 developer name, C05, C41 author) | Brett's verified individual name, entered in the signed-in form; not stored here |
| License | MIT (code); the spec text is CC BY 4.0 |
| Implementation language (C35) | `TypeScript` (Brett, 2026-12-16) |

## URLs

| Field | URL |
| --- | --- |
| MCP endpoint | `https://anc.dev/mcp` |
| Homepage | `https://anc.dev` |
| Website and documentation | `https://anc.dev/mcp-skill` |
| Privacy policy | `https://anc.dev/privacy` |
| Terms | `https://anc.dev/terms` (U6) |
| Support | `https://anc.dev/support` (U6) |
| Logo, 512x512 PNG | `https://anc.dev/logo-512.png` (U5) |
| Logo, 400x400 PNG | `https://anc.dev/logo-400.png` (U5) |
| Logo, SVG | `https://anc.dev/logo.svg` (U5) |
| Repository | `https://github.com/brettdavies/agentnative-site` |
| Repository subfolder | `src/worker/mcp` |
| SEP-2127 server card | `https://anc.dev/mcp/server-card` |
| SEP-1649 server card | `https://anc.dev/.well-known/mcp/server-card.json` |
| Registry entry | `https://registry.modelcontextprotocol.io/v0.1/servers/dev.anc%2Fanc/versions/latest` |
| Website leaderboard | `https://anc.dev/scorecards?lane=web` |
| CLI leaderboard | `https://anc.dev/scorecards` |
| Glama connector page (once C21 lists it) | `https://glama.ai/mcp/connectors/dev.anc/anc` |
| Glama score badge (C26) | `https://glama.ai/mcp/connectors/dev.anc/anc/badges/score.svg` |
| Demo video (U12, release 2) | `https://anc.dev/media/anc-mcp-demo.mp4` |
| Demo video on YouTube, unlisted, for a field that takes only a YouTube URL | `https://youtu.be/Znr6bS4BYA8` (Brett, 2026-12-20) |

The terms, support and logo URLs answer once release 1 is live, and U9's gate holds every submission until then. The
repository is named as it is on the day of submission (KTD13); `repo_url_keyed` in `channels.yaml` marks the listings
U19 revisits after the rename.

## Descriptions

Pick the class a field's limit allows; never cut a longer string to fit. Every class over 100 characters carries
`auth: none` and the no-account fact.

| Class | Limit | Used by |
| --- | --- | --- |
| `d30` | 30 | C04 OpenAI `shortDescription` |
| `d100` | 100 | C01 registry `description` (the served string itself); any field capped at 100 |
| `d100s` | 100, one sentence | C24 mcp.directory short description |
| `d120` | one sentence, at most 120, ending in a period | C26 punkpeye remote entry; C35 mcpHQ and C38 MobinX, whose formats take one sentence (Brett, 2026-12-16) |
| `d200` | 200 | C41 AgenticSkills, C03 Claude one-liner, C32 Launch MCP (20 or more), C05 xAI, C06 Docker, C27 mcp.so, C28 mcpservers.org, C30 TensorBlock, C36, C37, C39, C40 and every form with no stated limit |
| `d220` | 40 to 220 | C29 AllMCPs |
| `d2000` | 2,000 | C03 Claude description |
| `d4000` | 4,000 | C04 OpenAI long description |

### d30

```text
Score websites and CLIs
```

### d100

```text
Score websites and CLIs against the agent-native standard, read its principles, search leaderboards
```

### d100s

```text
Score websites and CLIs against the agent-native standard, read its principles, search leaderboards.
```

### d120

```text
Scores websites and CLIs against the agent-native standard; auth: none, no account or API key.
```

### d200

```text
Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.
```

### d220

```text
Reads and runs agent-native scorecards for websites and CLI tools, and serves the standard's principles, spec sections and leaderboards over streamable HTTP. auth: none; no account or API key.
```

### d2000

```text
Agent Native (anc.dev) scores websites and command-line tools against the agent-native standard, and serves the standard and its scorecards over a public MCP endpoint at https://anc.dev/mcp (streamable HTTP). auth: none; the server needs no account or API key.

Thirteen tools cover five surfaces:

- Websites: get_website_audit reads a stored website audit, audit_website runs a fresh one, list_website_audits reads the website leaderboard, and get_web_remediation returns the fix for one failing check.
- CLI scorecards: get_scorecard reads a stored scorecard by registry slug, binary name, install command or repository URL. score_cli runs a fresh audit only when no stored scorecard exists.
- CLI registry: list_tools, get_tool and search_tools read anc.dev's curated registry of command-line tools; search_tools filters it by fields such as score range and audit profile.
- Principles: list_principles and get_principle return the eight principles and their requirements.
- Spec: list_spec_sections and get_spec_section return the standard's text by section.

Five resources (anc://registry, anc://tool/{slug}, anc://principle/{n}, anc://spec/{section}, anc://scorecard/{binary}) return the same records by URI.

A read of stored data spends no audit quota. A miss answers found: false, with next_tool naming the tool that runs the audit. audit_website and score_cli are the two metered tools: audit_website runs at most 30 fresh audits per hour per IP address, and score_cli at most 5. A website audit fetches the site's public URLs and the hosts the site declares, and stores the result as a public scorecard; an audit never changes whether a site appears on the leaderboard. Each result links its scorecard page on anc.dev and the Markdown and JSON forms of the same record.

Documentation: https://anc.dev/mcp-skill. Support: support@anc.dev.
```

### d4000

```text
Agent Native (anc.dev) serves the agent-native standard, and the scorecards built on it, over a public MCP endpoint at https://anc.dev/mcp. The standard sets eight principles for command-line tools that AI agents operate, from running without human input to machine-readable output. anc.dev scores CLI tools against those principles, and scores websites and the MCP servers they declare against the same eight. auth: none; the server needs no account or API key.

Connection: streamable HTTP on MCP spec revision 2026-07-28. Clients that open with initialize and clients that send per-request metadata without it are both answered on the same endpoint.

Thirteen tools cover five surfaces.

Websites
- get_website_audit reads a stored website audit by URL. A miss answers found: false with next_tool: audit_website.
- audit_website runs a fresh, metered audit of a website and returns one result. The audit fetches the site's public URLs and, unless follow_declarations is false, the hosts the site declares, such as its MCP server. It stores the result as a public scorecard; an audit never changes whether a site appears on the leaderboard.
- list_website_audits returns the website leaderboard, curated by default.
- get_web_remediation returns the fix for one failing website check.

CLI scorecards
- get_scorecard reads a stored scorecard by registry slug, binary name, install command or repository URL. A hit returns the scorecard with a tier field: registry for a curated result, cache for an earlier audit. A miss answers found: false with next_tool: score_cli. A target already under audit answers in_progress: true.
- score_cli takes the same inputs. On a registry or cache hit it answers audited: false with next_tool: get_scorecard and runs nothing. On a miss it runs a fresh, metered audit and returns the new scorecard.

CLI registry
- list_tools returns every entry in anc.dev's curated registry of command-line tools, with its score and scorecard URL.
- get_tool returns one registry entry by slug.
- search_tools filters the registry by fields such as score range and audit profile; it does not search by name.

Principles
- list_principles returns the eight principles.
- get_principle returns one principle with its requirements at each RFC 2119 level.

Spec
- list_spec_sections lists the sections of the standard's text.
- get_spec_section returns one section.

Five resources return the same records by URI: anc://registry, anc://tool/{slug}, anc://principle/{n}, anc://spec/{section} and anc://scorecard/{binary}.

Cost and limits. Every request counts against a per-IP request limit. A read of stored data spends no audit quota. audit_website runs at most 30 fresh audits per hour per IP address, and score_cli at most 5. A website audit also draws on a per-domain budget for each host the site declares, so a declared host receives a bounded number of audit requests per hour.

Failure shapes. A cache miss is data, not an error: isError is false and next_tool names the tool to call. A tool-level failure returns isError: true with a message naming the cause. A rate-limit breach returns JSON-RPC error -32099. When fresh audits are switched off, audit_website and score_cli answer audited: false and the read tools keep answering.

What is stored. A tool call that audits stores the target it names and the resulting public scorecard. The request log carries no IP address.

Each result links its scorecard page on anc.dev and the Markdown and JSON forms of the same record, so a tool result and the page it names carry the same data.

Documentation: https://anc.dev/mcp-skill
Privacy: https://anc.dev/privacy
Terms: https://anc.dev/terms
Support: support@anc.dev
```

## Categories and tags

Tags, in this order wherever a channel takes tags (C29 takes at most five): `agent-native`, `website-audit`, `cli`,
`scorecards`, `developer-tools`.

Category rule: where a channel offers a fixed list, re-read it at submission (KTD6 step 1) and take the first entry that
matches, in this order: Developer Tools, Development, Testing, Other.

| Channel | Field | Value |
| --- | --- | --- |
| C03 Claude | 1 to 5 categories | category rule; one category |
| C04 OpenAI | category | category rule |
| C05 xAI | none recorded | n/a |
| C06 Docker | category and tags in `server.yaml` | category rule from the wizard's list; tags above |
| C26 punkpeye remote | README section | category rule against the README's sections; alphabetical within it |
| C27 mcp.so | Category, Tags | category rule; tags above |
| C28 mcpservers.org | Category (15 options, such as Development, Search, Cloud Service, Other) | Development |
| C29 AllMCPs | category from `GET /api/v1/categories`; up to 5 tags | category rule; tags above |
| C30 TensorBlock | Best category (13 options) | Developer Productivity & Utilities (Brett, 2026-12-16) |
| C31 toolsdk | `packages/<category>/` directory | category rule against the directory names |
| C32 Launch MCP | optional category | category rule |
| C35 mcpHQ | `category` | category rule |
| C36 AIAnytime | `category` | category rule |
| C39 tolkonepiu/best-of-mcp-servers | `category` | category rule |
| C41 AgenticSkills | category (21 options); tags | category rule; tags above |
| C43 MCP Atlas | category (12 options) | category rule |
| C48 awesome-mcp.com | category | category rule |
| Any other form | category, tags | category rule; tags above |

## Connect lines

Copied from the "Connect a client" section of `content/mcp-skill.md` at PR #699's head (4b37886), served at
`https://anc.dev/mcp-skill` once release 1 lands. Re-check against the served page at landing; the served page wins. A
form's install, config or usage field takes them.

- Endpoint: `https://anc.dev/mcp`, streamable HTTP, `auth: none`. No account, API key, or OAuth step.
- Claude Code: `claude mcp add --transport http anc https://anc.dev/mcp`
- Codex (`~/.codex/config.toml`, or a trusted project's `.codex/config.toml`):

  ```toml
  [mcp_servers.anc]
  url = "https://anc.dev/mcp"
  ```

- Cursor (`~/.cursor/mcp.json`, or a project's `.cursor/mcp.json`):

  ```json
  { "mcpServers": { "anc": { "url": "https://anc.dev/mcp" } } }
  ```

- VS Code: run `Chat: Open Customizations`, select MCP Servers, then Add Server. Choose HTTP, enter
  `https://anc.dev/mcp`, and give it the ID `anc`.

A form with one config field takes the Cursor JSON; a form with one command field takes the Claude Code line.

## Example prompts

From U3's routing run in PR #699's description (Claude Code on Opus against the local Worker, at 4b37886). Every prompt
here spends no metered unit, and the cached read leads. Two substitutions from U3's table: "how agent-ready is
example.com" becomes `anc.dev`, a stored target, because an unstored host starts a fresh audit; and "re-audit ripgrep
fresh" is dropped as a negative, because one of its three runs called `score_cli` first. "list my site on the
leaderboard" takes its place. These also become OpenAI's `review.test_cases` (U17). Brett confirmed both substitutions
(Brett, 2026-12-16). The llms-txt prompt is not from that run and has no routing run yet.

Positives, with each prompt's first tool:

| Prompt | First tool | Expected behavior |
| --- | --- | --- |
| How agent-ready is anc.dev? | `get_website_audit` `{ "url": "anc.dev" }` | Answers from the stored web scorecard; no fresh audit. |
| What are the top-scoring websites? | `list_website_audits` | Returns the curated web board. |
| How do I fix a failing llms-txt check? | `get_web_remediation` `{ "check_id": "llms-txt" }` | Returns the llms-txt check's fix from the catalog; no audit. |
| What is ripgrep's agent-native score? | `get_scorecard` `{ "slug": "ripgrep" }` | Answers from the stored scorecard; no fresh audit. |
| Which CLIs score above 80? | `search_tools` with `score_min` 80 or above | Lists registry CLIs at or above the score. |

Negatives, which call no metered tool:

| Prompt | Expected behavior |
| --- | --- |
| List the tools this server has. | Calls no tool; the client lists the 13 tools from `tools/list`. |
| Lint my Python. | Calls no tool; the server scores websites and CLIs, it does not lint code. |
| List my site on the leaderboard. | Calls no tool and calls no write; answers with the audit page's handoff URL. |

The routing run recorded "how agent-ready is example.com", not `anc.dev`. Re-run the `anc.dev` prompt once against
production at U9 and record its first tool before any store takes these.

## Reviewer notes

Built from `content/mcp-skill.md` at PR #699's head (4b37886); re-check at landing. A store's "how to test" or reviewer
field takes the long form; a field under 500 characters takes the short form.

Short form (under 500 characters):

> No sign-in: connect to https://anc.dev/mcp over streamable HTTP. Try "how agent-ready is anc.dev?", which calls
> get_website_audit and reads a stored web scorecard. Only audit_website and score_cli can start a fresh audit; both are
> rate-limited per IP. https://anc.dev/mcp-skill lists an input for every tool that spends nothing. Contact:
> support@anc.dev.

Long form:

> The server needs no account, API key, or OAuth step. Connect to `https://anc.dev/mcp` (streamable HTTP, `auth:
> none`). It has 13 tools over five surfaces: website audits, CLI scorecards, the CLI registry, the eight principles and
> the spec text.
>
> Start with "how agent-ready is anc.dev?". The client calls `get_website_audit`, which reads a stored web scorecard
> and spends nothing.
>
> Only `audit_website` and `score_cli` can start a fresh audit, and a fresh audit writes a public scorecard. Each has a
> per-IP limit: `audit_website` a per-minute burst and 30 per hour; `score_cli` 5 fresh audits per hour. To call every
> tool without starting an audit, use the inputs in "Calling every tool without spending a metered unit" at
> `https://anc.dev/mcp-skill`. For example, `audit_website` with `{ "url": "localhost" }` is refused before any limit,
> and `score_cli` with `{ "slug": "ripgrep" }` answers from the stored scorecard.
>
> The server stores no account data and asks for none. Privacy: `https://anc.dev/privacy`. Terms:
> `https://anc.dev/terms`. Support: `support@anc.dev`.
