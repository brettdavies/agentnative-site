# C02 GitHub MCP Registry (github.com/mcp): draft Discussion comment

Prepared 2026-12-15 for agentnative-site-prime under U13 step 4 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not posted. KTD6 step 1 re-reads every source below before posting.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U10 (the registry entry must read `active` and `isLatest: true`), then one comment.
- Existing entry: none. `https://registry.modelcontextprotocol.io/v0.1/servers?search=dev.anc` and `https://api.mcp.github.com/v0.1/servers?search=dev.anc` both returned an empty list, and `.../servers/dev.anc%2Fanc/versions/latest` answered 404 (2026-12-15). A Discussion search for `anc.dev` in `github/github-mcp-server` found 0.
- Approval: Decision 3 approves C02's Discussion comment.

## Target

- Discussion: `https://github.com/github/github-mcp-server/discussions/1257` ("MCP Server Published But Not Visible on github.com/mcp Registry", 1,172 comments on 2026-12-15)
- Mechanism: a top-level comment, posted with `gh api graphql` (`addDiscussionComment`) from Brett's account.

## Format rules read

> "Publish to the open-source MCP Registry first. Your entry should be `active` and `isLatest`." "Request onboarding here. Adding a new server to github.com/mcp is a manual curation step." "After that, new versions sync automatically from the open-source registry. No need to ask again for updates."

> "Include all of these in your request: Registry name (e.g. `io.github.you/server` or a domain-verified namespace), linked to its registry entry; Version, `active` + `isLatest`; Package and transport (npm / PyPI / cargo, stdio), or the remote endpoint and auth (streamable HTTP, OAuth / API key); Repository; License; What it does, in one or two lines; Verification: the registry `curl` below, so the values can be checked."

> "Check before you post (read the values from the registry, not from memory)."

Source: the Discussion's pinned community notes ("Update, Oct 2026: how onboarding works"), read 2026-12-15. The four most recent requests (2026-12-15) follow the same shape: a heading naming the registry name, then one line or table row per field.

## Comment body

Every value in angle brackets is read from the registry's answer on the day, never from this sheet. The version is the one U9 releases (`MCP_SERVER_VERSION`).

```markdown
### Onboarding request: `dev.anc/anc`

- **Registry name:** [`dev.anc/anc`](https://registry.modelcontextprotocol.io/v0.1/servers/dev.anc%2Fanc/versions/latest) (namespace verified by DNS on `anc.dev`)
- **Version:** <version>, `active`, `isLatest: true` (checked <YYYY-MM-DD>)
- **Remote:** Streamable HTTP at `https://anc.dev/mcp`, no authentication
- **Repository:** <repository URL from the registry entry>
- **License:** MIT
- **Website:** https://anc.dev/mcp-skill
- **What it does:** <copy.md d200>

Verification (checked <YYYY-MM-DD>):

    curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=dev.anc/anc"
```

`What it does` takes copy.md's 200-character description (`d200`, 162 characters), the class the "one or two lines" rule fits.

## Fields copy.md does not supply

- Version and status: the registry's answer on the day.
- Repository: the registry entry's `repository.url`, which U7's generator sets from `MCP_SERVER_REPOSITORY`. Decision 5: post with the repository name of the day; `repo_url_keyed: true`, but GitHub syncs later versions from the registry, so the rename reaches github.com/mcp through the next registry version (U19), with no second comment.
- License: `LICENSE` at the repository root (MIT; GitHub's license API reads `MIT`).

## Strings from PR #699

None. The comment names no tool, connect line or example prompt.

## Blocks

- R14: release 1 live and U9's gate passed.
- U10: registry entry `active` and `isLatest: true`.

## After posting

Record the comment URL in the ledger. Read `https://api.mcp.github.com/v0.1/servers?search=dev.anc` at KTD7's checkpoints; the row closes when it lists `dev.anc/anc`.
