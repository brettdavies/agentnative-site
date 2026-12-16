# C38 MobinX/awesome-mcp-list: draft PR

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate). The format is read and the entry is complete. The list takes an MCP server with a public GitHub repository, so a hosted server qualifies through the public repository `https://github.com/brettdavies/agentnative-site` (public, MIT, not archived, checked 2026-12-15).
- Existing anc.dev or dev.anc entry: none found. Searches run on 2026-12-15: a text search of the full `README.md` (1,764 lines) for `anc.dev`, `agentnative`, `agent-native`, and the repository owner's handle; the only `agent-native` hits are three other servers' descriptions (lines 320, 1291, 1542).
- Star required: no. CONTRIBUTING.md and the PR template name no star rule; the README's "Please star this repo if you find it useful" is a request, not an entry rule. Decision 3 approves a star: no (stars are approved for C26, C31 and C39 only).

## Target

- Repo: `MobinX/awesome-mcp-list` (default branch `main`, last push 2026-12-12T06:15:23Z, CC0-1.0, not archived)
- File: `README.md`, one bullet in the `Developer Tools` section (its `###` heading carries an icon character; lines 477 to 717 on 2026-12-15). CONTRIBUTING.md sets no order inside a section; recent merges appended at the end or inserted mid-section, so the bullet goes at the end of the section.
- Mechanism: PR

## Format rules read

> "A **public GitHub repository** for the server (required)"

> "Website-only / hosted endpoints **without** a public GitHub repo are not accepted, even if the server is listed on the MCP Registry."

> "Add **exactly one** new bullet to `README.md` in the right category."

> ```markdown
> -   **[owner/repo](https://github.com/owner/repo)** [![GitHub stars](https://img.shields.io/github/stars/owner/repo?style=social)](https://github.com/owner/repo): Short one-line description of what the MCP server does.
> ```

> "Use three spaces after `-`"; "Bold linked `owner/repo` pointing at the public GitHub repo"; "Include the GitHub stars badge for the **same** `owner/repo`"; "Keep the description to one concise sentence"; "Do not reformat unrelated lines".

> "Title like: `Add owner/repo to <Category>`"; "A short note: what the server does, repo URL, and which category you chose"; "Make sure the PR only changes `README.md`".

Source: https://github.com/MobinX/awesome-mcp-list/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "Description is accurate and one concise sentence, ending with a period"

Source: https://github.com/MobinX/awesome-mcp-list/blob/main/.github/PULL_REQUEST_TEMPLATE.md, read 2026-12-15.

Recent entries matched:

- https://github.com/MobinX/awesome-mcp-list/pull/1327 (merged 2026-11-17): "Add spider-rs/spider-cloud-mcp-v2 to Search", one bullet appended at the end of its section.
- https://github.com/MobinX/awesome-mcp-list/pull/1289 (merged 2026-11-17): "Add ElNeMeR70/smart-quota-orchestrator to Developer Tools".
- https://github.com/MobinX/awesome-mcp-list/pull/1307 (merged 2026-11-17): one bullet inserted mid-section.
- Hosted servers with public repos are listed, for example the `ltvspot/library-of-alexandria-mcp` bullet naming a "remote Streamable HTTP endpoint ... no key needed".

## Contradictions with the plan's A.1 row and the catalog

- The PR template requires "one concise sentence, ending with a period", and `d200` is two sentences, so the entry takes `d120`, the one-sentence class of at most 120 characters, which copy.md maps to C38 (Brett, 2026-12-16); no string is cut.
- The entry format names the server only as `owner/repo`; the display name `Agent Native (anc.dev)` has no place in it. The repository is the listing's key, as the catalog's `repo_url_keyed: true` records.
- None other found. The catalog's rule quote ("website-only or hosted endpoints without a public repo are closed") matches the source.

## Entry

One bullet, appended as the last line of the `Developer Tools` section:

```markdown
-   **[brettdavies/agentnative-site](https://github.com/brettdavies/agentnative-site)** [![GitHub stars](https://img.shields.io/github/stars/brettdavies/agentnative-site?style=social)](https://github.com/brettdavies/agentnative-site): Scores websites and CLIs against the agent-native standard; auth: none, no account or API key.
```

- `owner/repo`: the copy.md repository URL as named on the day of submission (KTD13).
- Description: copy.md `d120` verbatim (94 characters, one sentence, ends with a period).
- Category: copy.md's category rule takes Developer Tools.

## PR or issue title

```text
Add brettdavies/agentnative-site to Developer Tools
```

## PR body

````markdown
## What does this MCP server do?

Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. It is hosted at `https://anc.dev/mcp` (streamable HTTP, `auth: none`), and its code is public in the repository below, under `src/worker/mcp`.

-   **Repo URL:** https://github.com/brettdavies/agentnative-site
-   **Category:** Developer Tools

## Entry

```markdown
-   **[brettdavies/agentnative-site](https://github.com/brettdavies/agentnative-site)** [![GitHub stars](https://img.shields.io/github/stars/brettdavies/agentnative-site?style=social)](https://github.com/brettdavies/agentnative-site): Scores websites and CLIs against the agent-native standard; auth: none, no account or API key.
```

## Checklist

- [x] Public GitHub repo exists and is not archived
- [x] It is a real MCP server that people can run or connect to (not a website-only / hosted endpoint without a public repo)
- [x] Entry uses the exact format above (three spaces after `-`, bold linked `owner/repo`, stars badge for the **same** `owner/repo` with `style=social`, then `: ` and the description)
- [x] Placed in the best existing category
- [x] Not already listed in the README (I searched for my repo)
- [x] Description is accurate and one concise sentence, ending with a period
- [x] Diff is a single new bullet in `README.md` (no drive-by edits, no reformatting of unrelated lines)
````

The first paragraph of the PR body is copy.md `d200`'s first sentence plus copy.md URL, transport and auth facts; the template asks for one or two sentences there.

## Validate or test command

None defined. The repo has no workflows (`.github/` holds only `ISSUE_TEMPLATE` and `PULL_REQUEST_TEMPLATE.md`). Before sending, check that `git diff --stat` shows one line added to `README.md` and nothing else.

## Strings from PR #699

None.

## Blocks

- R14: release 1 live and U9's gate passed.
- Decision 5: the whole entry is the repository name. The entry is a README line a later PR can edit, so it goes now and U19 edits it after the rename. U19 replaces all four `brettdavies/agentnative-site` occurrences, including the shields.io badge path, since the badge reads the repository by name.
