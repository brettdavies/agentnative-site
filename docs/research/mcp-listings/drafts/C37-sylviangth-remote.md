# C37 sylviangth/awesome-remote-mcp-servers: draft PR

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate). The entry names no registry id, so U10 does not block it. The format is read and the entry is complete.
- Existing anc.dev or dev.anc entry: none found. Searches run on 2026-12-15: issue and PR search for `"anc.dev"`, `"dev.anc"`, `"agentnative"`, `"agent-native"` in the repo (one hit, issue #48, another server); a text search of the full `README.md` for `anc.dev`, `agentnative`, `agent-native`, `agent native` (no hit).
- Star required: no. CONTRIBUTING.md names no star rule. Decision 3 approves a star: no (stars are approved for C26, C31 and C39 only).

## Target

- Repo: `sylviangth/awesome-remote-mcp-servers` (default branch `main`, last push 2026-11-23T07:07:58Z, MIT, not archived, 440 open issues and PRs)
- File: `README.md`, at the bottom of the `### Developer Tools` section (today after the `Runheed` entry, directly above `### Knowledge & Memory`)
- Mechanism: PR

## Format rules read

> "**Must be hosted/managed**: The service must be accessible via a URL endpoint and not require users to download or run code themselves."

> "**Network-accessible**: Should primarily use HTTP/SSE or Streamable HTTP transport."

> "**Documentation**: Must have documentation on how to access and use the MCP server."

> "Both free and commercial services are welcome, but please indicate any pricing requirements."

> "Choose only ONE most appropriate category for your server"

> "Add your entry at the bottom of that category's section"

> "Open a Pull Request (PR) and explain why the server fits the list criteria."

> ```markdown
> #### [Service Name](Official Service URL)
>
> - **Offers:** Brief description of what the MCP server provides
> - **Access:** Concise instructions on how to get access to the MCP endpoint
> ```

> "**Links** must be to the official service site, not affiliate links."

> "**No promotional language** - focus on objective capabilities."

Source: https://github.com/sylviangth/awesome-remote-mcp-servers/blob/main/CONTRIBUTING.md, read 2026-12-15.

The README's entry count (`<!-- MCP_COUNT -->`) is maintained by `.github/workflows/update-counter.yml`, so the PR leaves it alone. Source: https://github.com/sylviangth/awesome-remote-mcp-servers/tree/main/.github/workflows, read 2026-12-15.

Recent entries matched:

- https://github.com/sylviangth/awesome-remote-mcp-servers/pull/364 (merged 2026-11-23): one `####` heading plus `Offers` and `Access` bullets at the bottom of its category; the body explains fit and names the endpoint and registry id.
- https://github.com/sylviangth/awesome-remote-mcp-servers/pull/360 (merged 2026-11-23): "Add Runheed to Developer Tools", the last entry in the section today.
- Existing no-auth entries in the README use Access lines such as "Free public endpoint at `<url>` (Streamable HTTP); no account or API key required."

## Contradictions with the plan's A.1 row and the catalog

- None found. The catalog's summary (PR to README with name, Offers, Access; hosted or managed servers only; free and commercial both accepted) matches the source. The catalog's review note still holds: the last merges were all on 2026-11-23, and 440 issues and PRs are open, so KTD7's 90-day end may close this channel as `no-response`.

## Entry

Diff hunk against `README.md` (context lines abbreviated; the hunk is placed after the last entry of `### Developer Tools` on the day of submission):

```diff
 - **Access:** Add https://runheed.com/api/mcp as a remote MCP server and sign in with OAuth, ...
 
+#### [Agent Native (anc.dev)](https://anc.dev/mcp-skill)
+
+- **Offers:** Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.
+- **Access:** Connect to `https://anc.dev/mcp` (streamable HTTP); auth: none. The server needs no account or API key. Docs: https://anc.dev/mcp-skill
+
 ### Knowledge & Memory
```

- Heading link: copy.md "Website and documentation" URL. The homepage `https://anc.dev` is the alternative if a reviewer asks for the site root.
- Offers: copy.md `d200` verbatim.
- Access: copy.md facts only (MCP endpoint, transport, `auth: none`, the no-account fact, documentation URL). No pricing line is needed: the server needs no account, which is the pricing fact CONTRIBUTING.md asks for.

## PR or issue title

```text
Add Agent Native (anc.dev) to Developer Tools
```

## PR body

```markdown
Adds Agent Native (anc.dev), a hosted MCP server at `https://anc.dev/mcp` (streamable HTTP). It scores websites and CLI tools against the agent-native standard and serves the standard's principles, spec text and leaderboards.

Why it fits the list:

- Hosted: clients connect to the URL; nothing is downloaded or run locally.
- Transport: streamable HTTP.
- Access: `auth: none`. The server needs no account or API key.
- Documentation: https://anc.dev/mcp-skill

Submitted by the server's operator. The entry is placed at the bottom of Developer Tools, the one category it fits.
```

## Validate or test command

None defined. The repo has no lint or test workflow for entries; `update-counter.yml` only recounts entries. Check the rendered preview of the PR's `README.md` before sending (CONTRIBUTING.md: "check the preview of your PR").

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed.
- Not repo-keyed: the entry names no repository URL, so Decision 5 and U19 do not touch it.
