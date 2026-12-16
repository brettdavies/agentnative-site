# C40 stacklok/toolhive-catalog: draft issue

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate) and U10 (the issue names `dev.anc/anc`). The issue is filed at release 1 (Brett, 2026-12-16). The catalog takes remote servers and the issue body is ready; three read rules bear on the outcome:
  1. Entries need "an approved issue before we review a PR", and the PR's commits need a DCO `Signed-off-by` trailer. If the maintainers approve the issue, each commit of the PR carries `Signed-off-by: <Brett's name> <his GitHub noreply address>`, with no other email (Brett, 2026-12-16), the plan's one exception to its sign-off stop.
  2. Maintainers decline on adoption: #1506 was closed citing "0 stars, 0 forks, 0 watchers, 1 contributor and 0 releases" and "We declined #1499 and #1502 on this same criterion recently". The repository has 1 star, 0 forks and one maintainer on a personal account.
  3. The criteria weigh "an automated "get listed everywhere" campaign" and "bulk registry submissions" against inclusion; this plan submits to about forty directories.
- Existing anc.dev or dev.anc entry: none found, searches run: issue/PR search and code search in `stacklok/toolhive-catalog` for `anc.dev`, `dev.anc`, `agentnative` (0 hits each) and `agent-native` (16 issue/PR hits, all other servers; 0 code hits).
- Star required: no; the template, README and CONTRIBUTING.md name no star. Decision 3 approves a star: no.

## Target

- Repo: `stacklok/toolhive-catalog` (default branch `main`, last push 2026-12-14)
- File or form: issue template "Add an MCP server" (`.github/ISSUE_TEMPLATE/add-an-mcp-server.md`), opened at https://github.com/stacklok/toolhive-catalog/issues/new?template=add-an-mcp-server.md; label `mcp` is applied by the template
- Mechanism: issue; after the `approved-for-pr` label, a PR adding `registries/toolhive/servers/<name>/server.json` and `icon.svg`

## Format rules read

> "New entries need an approved issue before we review a PR: 1. Review the Registry Inclusion Criteria, including the MCP server criteria ... 2. Open an Add an MCP server issue. 3. Wait for a maintainer to approve it. Approval is the `approved-for-pr` label. 4. Open a PR that references the issue with `Closes #<issue>`. The issue must still be open, and opened by you or assigned to you."
Source: https://github.com/stacklok/toolhive-catalog/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "All commits must include a Signed-off-by trailer at the end of each commit message to indicate that the contributor agrees to the Developer Certificate of Origin."
Source: https://github.com/stacklok/toolhive-catalog/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "An hourly job closes PRs that add a new server or skill without a linked, approved issue."
Source: https://github.com/stacklok/toolhive-catalog/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "MCP servers -- containerized or remote services that expose tools and resources via the Model Context Protocol (MCP)."
Source: https://github.com/stacklok/toolhive-catalog/blob/main/docs/registry-criteria.md, read 2026-12-15.

> "Must be fully open source with no exceptions." ... "Source code must be publicly accessible on a public hosting platform" ... "Licenses such as `Apache-2.0`, `MIT`, `BSD-2-Clause`, and `BSD-3-Clause`" are accepted.
Source: https://github.com/stacklok/toolhive-catalog/blob/main/docs/registry-criteria.md, read 2026-12-15.

> "Yellow flags: no releases or meaningful commits in the last 6 months, many unanswered issues, missing tests, incomplete documentation, single maintainer with no org backing, a brand-new repository or account (days-to-weeks old) with little organic adoption."
Source: https://github.com/stacklok/toolhive-catalog/blob/main/docs/registry-criteria.md, read 2026-12-15.

> "An account or organization that maintains a large fan-out of near-empty repositories created in a short window (per-language SDK clones, per-platform integration stubs, forks of registry repositories), indicating an automated "get listed everywhere" campaign rather than a maintained project." ... "A history composed largely of automated or marketing commits (SEO posts, bulk registry submissions) from bot identities"
Source: https://github.com/stacklok/toolhive-catalog/blob/main/docs/registry-criteria.md, read 2026-12-15.

> "Expected: entries should describe a concrete workflow they enable for ToolHive users and the value their MCP server or skill adds." ... "Promotional claims alone do not establish usefulness."
Source: https://github.com/stacklok/toolhive-catalog/blob/main/docs/registry-criteria.md, read 2026-12-15.

> Scoring table, Required: "Open source with public source code", "Permissive license", "Pinned dependencies / Actions pinned to SHAs", "Secure auth mechanisms (OAuth, TLS, API keys marked secret)", "Sensitive information handling", "Encryption in transit (TLS)", "No known unpatched critical/high CVEs". Recommended: "Security reporting (`SECURITY.md`)".
Source: https://github.com/stacklok/toolhive-catalog/blob/main/docs/server-criteria.md, read 2026-12-15.

> "Version consistency -- semantic versioning (`vX.Y.Z` tags)."
Source: https://github.com/stacklok/toolhive-catalog/blob/main/docs/server-criteria.md, read 2026-12-15.

> "Remote servers - Accessed via HTTP/HTTPS endpoints (use `remotes` field)" ... "For remotes: the `remotes[0].url` value" is the `_meta` extension key ... "`streamable-http` - HTTP streaming (recommended)"
Source: https://github.com/stacklok/toolhive-catalog/blob/main/README.md, read 2026-12-15.

> "Missing icons. No `icons` block and no `icon.svg` in the server directory. Both are required, and `task catalog:validate` does not catch their absence."
Source: maintainer comment on https://github.com/stacklok/toolhive-catalog/issues/1506, read 2026-12-15.

Recent entries matched:

- https://github.com/stacklok/toolhive-catalog/issues/1915, closed not planned 2026-11-11: "Add NFC Tap Builder by Tap.Giving (remote MCP server)"; template filled with each checkbox annotated inline; declined (repository created days before).
- https://github.com/stacklok/toolhive-catalog/issues/1506, closed 2026-08-31: "Add Wine Labs remote MCP server"; declined on a metadata-only repo, adoption, missing icons and unpinned Actions; no entry exists in the catalog.
- https://github.com/stacklok/toolhive-catalog/issues/1821, closed 2026-10-29 with `approved-for-pr`: "Add official hosted MCP integrations"; vendor-published remote entries.
- Open, unanswered remote requests: #2159 (Schedurly), #1978, #1916, #1794, #1788.

## Contradictions with the plan's A.1 row and the catalog

- A.1 and the catalog record the mechanism as `issue`. The repo's flow is an issue, then (only after the `approved-for-pr` label) a PR with DCO-signed commits. The PR falls under Decision 3's approval (see Blocks), and its commits carry the DCO sign-off above (Brett, 2026-12-16).
- The catalog's quote "repo and permissive license required" is incomplete: the criteria also weigh adoption, single-maintainer status and listing campaigns, and recent remote requests from small personal-account repos were declined on those grounds. A.1's "fit for a remote server read at submission" holds (remote servers are accepted); the fit for this repository is doubtful.
- The tool-stability rule asks for `vX.Y.Z` semver tags; this repo tags releases `v0.0.<epoch>-g<sha7>`.
- The repository has no `SECURITY.md` (Recommended). The Security Contact field takes copy.md's security contact, `security@anc.dev` (Brett, 2026-12-16).

## Entry

Issue body (the template, filled from copy.md):

```markdown
## MCP Server Information

**Server Name:** Agent Native (anc.dev)
**Repository URL:** https://github.com/brettdavies/agentnative-site
**Brief Description:** Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key. Remote streamable HTTP endpoint: https://anc.dev/mcp. MCP Registry name: dev.anc/anc. Server code: `src/worker/mcp` in the repository. Documentation: https://anc.dev/mcp-skill.

## Basic Requirements

- [x] **Open Source**: Uses acceptable license (Apache-2.0, MIT, BSD-2-Clause, BSD-3-Clause or other permissive license): MIT
- [x] **MCP Compliant**: Implements MCP API specification: streamable HTTP
- [x] **Active Development**: Recent commits and maintained
- [x] **Documentation**: Basic README and setup instructions: https://anc.dev/mcp-skill
- [x] **Security Contact**: Method for reporting security issues: security@anc.dev

## Submitter Checklist

- [x] I have read the [MCP Server Registry Inclusion Heuristics](https://github.com/stacklok/toolhive/blob/main/docs/registry/heuristics.md)
- [x] This server meets the basic requirements listed above
- [x] I understand this will undergo automated and manual review based on [Registry Management](https://github.com/stacklok/toolhive/blob/main/docs/registry/management.md)

---

## For Registry Maintainers Only

Evaluate the request following the [MCP Server Registry Inclusion Heuristics](https://github.com/stacklok/toolhive/blob/main/docs/registry/heuristics.md) document

**Review Checklist:**
- [ ] License verified
- [ ] MCP compliance confirmed  
- [ ] Security practices adequate
- [ ] Community health acceptable
- [ ] Documentation sufficient
- [ ] No significant duplication

**Decision:** [ ] Approved [ ] Rejected [ ] Needs Changes

**Notes:**
```

The maintainers-only block is left as the template renders it. The first checklist box asserts a reading of the heuristics document; the submitting agent reads https://github.com/stacklok/toolhive/blob/main/docs/registry/heuristics.md before ticking it.

Second step, only after `approved-for-pr`, with every commit signed off as above: `registries/toolhive/servers/anc/server.json` on the README's remote shape (`$schema` 2025-12-11, `name`, `description` d200, `title` `Agent Native (anc.dev)`, `repository` with copy.md's URL and `source: github`, `version` `<MCP_SERVER_VERSION at submission>`, one `remotes` entry `{ "type": "streamable-http", "url": "https://anc.dev/mcp" }`, `_meta` keyed on `https://anc.dev/mcp` with `tier: Community`, `status: Active`, copy.md's tags plus the catalog's `remote` tag, and the thirteen tool names below), an `icons` block, and an `icon.svg` beside it from `https://anc.dev/logo.svg`. Not drafted in full: the issue's outcome decides whether it is needed.

## PR or issue title

```text
Add Agent Native (anc.dev) remote MCP server (dev.anc/anc)
```

## PR body

n/a (issue). The second-step PR body is `Closes #<issue>` plus a one-line summary, written only if the issue is approved.

## Validate or test command

Repo-defined, for the second-step PR only: `task catalog:validate` (named in `docs/registry-criteria.md`; it does not check icons, per the #1506 comment). Container shape for later (U15 step 1): mount only the fork checkout, no host home, no inherited environment, no `gh` config; image with Go and Task, pinned by digest at run time.

```sh
docker run --rm --network bridge \
  -v "<fork checkout>:/src" -w /src \
  -e HOME=/tmp -e GOPATH=/tmp/go -e GOCACHE=/tmp/gocache \
  <go-plus-task image>@sha256:<digest> \
  sh -c 'task catalog:validate'
```

Nothing to run for the issue itself.

## Strings from PR #699

- Tool names for the second-step `_meta.tools` list: `get_website_audit`, `audit_website`, `list_website_audits`, `get_web_remediation`, `get_scorecard`, `score_cli`, `list_tools`, `get_tool`, `search_tools`, `list_principles`, `get_principle`, `list_spec_sections`, `get_spec_section` (from PR #699 at 4b37886; re-check at landing).
- The served title `Agent Native (anc.dev)` reaches `serverInfo.title` only after U4; at 4b37886 `MCP_SERVER_TITLE` is still `anc.dev agent-native standard` (from PR #699 at 4b37886; re-check at landing).

## Blocks

- R14: release 1 live and U9's gate passed.
- U10: the issue names `dev.anc/anc`, so send after the registry entry is active.
- U4 in release 1: the served title should equal the listing title.
- Fit: the issue is filed at release 1 (Brett, 2026-12-16), with the adoption and listing-campaign criteria above as known risks; a decline ends the channel `refused` under KTD7.
- Second step: each commit carries `Signed-off-by: <Brett's name> <his GitHub noreply address>` (Brett, 2026-12-16); U5 for `logo.svg` as the `icon.svg` source.
- Decision 5: `repo_url_keyed: true`. The issue can be edited after filing and the catalog entry after merge, so it goes now and U19 revisits it after the rename.
- Decision 3 approves the issue (APPR) and, under "each PR, issue ... on it", the follow-up PR; no star.
