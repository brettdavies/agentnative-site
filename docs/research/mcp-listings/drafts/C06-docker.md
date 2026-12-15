# C06 Docker MCP Catalog: draft PR

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U5 (logo URL), U4 in release 1 (served title), U10 (the PR body names `dev.anc/anc`), and a prime decision on the import test (see Contradictions). The entry itself is ready; the repo takes a no-auth remote streamable-HTTP server.
- Existing anc.dev or dev.anc entry: none found, searches run: issue/PR search and code search in `docker/mcp-registry` for `anc.dev`, `dev.anc`, `agentnative` (0 hits each), `agent-native` (45 issue/PR hits, all other servers using the words "agent native"; 0 code hits); `servers/anc` does not exist (404).
- Star required: no; CONTRIBUTING.md and the PR template name no star. Decision 3 approves a star: no.

## Target

- Repo: `docker/mcp-registry` (default branch `main`, last push 2026-12-15)
- File or form: new directory `servers/anc/` with `server.yaml`, `tools.json`, `readme.md`
- Mechanism: PR (fork under the submitting account, branch, PR to `main`)

## Format rules read

> "Remote servers are hosted externally and accessed via HTTP(S). They: Don't require a Dockerfile (already deployed somewhere); Use `streamable-http` or `sse` transport protocols"
Source: https://github.com/docker/mcp-registry/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "A publicly accessible MCP server endpoint (e.g., `https://mcp.example.com/mcp`); Knowledge of the transport protocol (`streamable-http` or `sse`); A documentation URL for your server; OAuth configuration details (if authentication is required)"
Source: https://github.com/docker/mcp-registry/blob/main/CONTRIBUTING.md (Prerequisites for Remote Servers), read 2026-12-15.

> "servers/my-remote-server/ ├── server.yaml # Server configuration ├── tools.json # Always [] for remote servers └── readme.md # Documentation link (required)"
Source: https://github.com/docker/mcp-registry/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "Remote servers without OAuth don't need the `oauth` field or `dynamic.tools` field in their configuration."
Source: https://github.com/docker/mcp-registry/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "Make sure that the license of your MCP Server allows people to consume it. (MIT or Apache 2 are great, GPL is not)."
Source: https://github.com/docker/mcp-registry/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "Every pull request requires a review from the Docker team before merging." ... "Once approved, all of your commits will be squashed into a single commit with your PR title."
Source: https://github.com/docker/mcp-registry/blob/main/CONTRIBUTING.md, read 2026-12-15.

> "Create a PR with their new entry to the mcp-registry repo. Use .github/PULL_REQUEST_TEMPLATE.md as the PR template." and "Ensure it has a readme.md with a link to the remote server documentation and a tools.json which should contain an empty list "[]"."
Source: https://github.com/docker/mcp-registry/blob/main/add_mcp_server.md, read 2026-12-15.

> "titles should not contain "MCP" or "Server" and every word should be capitalized" (code: a word passes when its first rune equals its upper-case form; "and" and "for" are exempt)
Source: https://github.com/docker/mcp-registry/blob/main/cmd/validate/main.go (`isTitleValid`), read 2026-12-15. `Agent Native (anc.dev)` passes: the third word starts with `(`.

> "name is not valid. It must be a lowercase string with only letters, numbers, and hyphens" and "server.yaml file has a invalid name. It must be %s" (the directory name)
Source: https://github.com/docker/mcp-registry/blob/main/cmd/validate/main.go (`isNameValid`, `isDirectoryValid`), read 2026-12-15.

> "YAML file is not formatted correctly. Run 'npx prettier --write %s' to fix"
Source: https://github.com/docker/mcp-registry/blob/main/cmd/validate/main.go (`isYamlIndentationValid`), read 2026-12-15.

> Icon check: PNG or JPEG at most 512x512 (`img.Width > 512 || img.Height > 512` warns), SVG, `image/x-icon` or WebP accepted, under 2 MB; every icon failure is a warning, not an error.
Source: https://github.com/docker/mcp-registry/blob/main/cmd/validate/main.go (`isIconValid`), read 2026-12-15 (paraphrase of the code, not a quote).

> Category: the remote wizard asks "Enter the category that best describes your MCP server (e.g., ai, database, devops, productivity, search, communication, etc.)" as free text and writes `tags: [<category>, remote]`.
Source: https://github.com/docker/mcp-registry/blob/main/cmd/remote-wizard/main.go, read 2026-12-15. `developer-tools` is in use (`servers/arm-mcp/server.yaml`).

PR template (`.github/PULL_REQUEST_TEMPLATE.md`): sections "MCP Server Information" (Server Name, Repository URL, Brief Description), "Basic Requirements" (Open Source, MCP Compliant, Active Development, Docker Artifact, Documentation, Security Contact) and "Submitter Checklist".
Source: https://github.com/docker/mcp-registry/blob/main/.github/PULL_REQUEST_TEMPLATE.md, read 2026-12-15.

Recent entries matched:

- https://github.com/docker/mcp-registry/pull/6557, merged 2026-11-03: "Add synter-remote MCP server"; three files `server.yaml`, `tools.json`, `readme.md`; body fills the PR template, with "Docker Artifact" answered as a remote streamable-http server.
- https://github.com/docker/mcp-registry/pull/1133, merged 2026-02-13: "Add excalidraw-remote MCP server"; no-auth remote, `dynamic: tools: true`, `transport_type: streamable-http`, `readme.md` is `Docs: <url>`, `tools.json` is `[]`.
- https://github.com/docker/mcp-registry/pull/1170, merged 2026-02-18: "Add Docker Docs remote MCP server"; no-auth remote, same three files and field order (`name`, `type`, `dynamic`, `meta`, `about`, `remote`).

## Contradictions with the plan's A.1 row and the catalog

- U15 step 4 says the PR follows "a local import test". The import test is `docker mcp catalog import $PWD/catalogs/anc/catalog.yaml`, which needs Docker Desktop's MCP Toolkit (`docker mcp` plugin). U15 step 1 requires every repo-defined step to run in a throwaway `docker run --rm` container with no host home and no inherited environment; the `docker mcp` plugin does not run there. `task validate` and `task build` run in a container; the import test needs a decision from agentnative-site-prime (skip it and say so in the PR body, or run it on a host with Docker Desktop outside the U15 step 1 isolation).
- copy.md's category table says "category rule from the wizard's list"; the wizard has no list, only free text with examples. The draft applies the category rule's first entry, Developer Tools, as `developer-tools`, a value already in the catalog.
- The plan's review-window note ("merge latency unknown") understates it: 4,739 PRs are open, and the last merged new-server PR from outside Docker is #6557 on 2026-11-03. Expect a long review; KTD7's 90-day end may apply.
- None found in the A.1 row itself (PR to `docker/mcp-registry`, GitHub, no CAPTCHA, APPR, docs URL).

## Entry

`servers/anc/server.yaml`:

```yaml
name: anc
type: remote
dynamic:
  tools: true
meta:
  category: developer-tools
  tags:
    - agent-native
    - cli
    - website-audit
    - scorecards
    - developer-tools
    - remote
about:
  title: Agent Native (anc.dev)
  description: "Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key."
  icon: https://anc.dev/logo-512.png
remote:
  transport_type: streamable-http
  url: https://anc.dev/mcp
```

The description is double-quoted because it contains `: ` (`auth: none`), which a plain YAML scalar cannot hold. The trailing `remote` tag is the repo's convention (the wizard writes it and every remote example carries it); the other five tags are copy.md's, in its order. `dynamic: tools: true` matches the wizard's output and the no-auth streamable-HTTP examples; CONTRIBUTING allows omitting it.

`servers/anc/tools.json`:

```json
[]
```

`servers/anc/readme.md`:

```text
Docs: https://anc.dev/mcp-skill
```

## PR or issue title

```text
Add Agent Native (anc.dev) remote MCP server
```

## PR body

```markdown
## MCP Server Information

**Server Name:** Agent Native (anc.dev) (anc)
**Repository URL:** https://github.com/brettdavies/agentnative-site (subfolder `src/worker/mcp`)
**Brief Description:** Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.

## Basic Requirements

- [x] **Open Source**: MIT License
- [x] **MCP Compliant**: Implements the MCP streamable HTTP transport; registry name `dev.anc/anc`
- [x] **Active Development**: Recent commits and maintained
- [x] **Docker Artifact**: Remote streamable-http MCP server at https://anc.dev/mcp, no Dockerfile
- [x] **Documentation**: https://anc.dev/mcp-skill
- [x] **Security Contact**: support@anc.dev

## Submitter Checklist

- [x] This server meets the basic requirements listed above
- [x] I understand this will undergo automated and manual review.
- [x] I have tested the MCP Server using `task validate -- --name anc`
- [x] I have built the MCP Server using `task build -- --tools anc`
- [ ] If the server requires credentials to test it, I have shared test credentials using this form (not needed: auth: none)
```

Tick the two `task` boxes only after both commands pass in the container below; otherwise leave them unticked and say what ran.

## Validate or test command

Repo-defined (`Taskfile.yml`): `task validate -- --name anc` (`go run ./cmd/validate --name anc`), `task build -- --tools anc` (`go run ./cmd/build --tools anc`), `task catalog -- anc` (`go run ./cmd/catalog anc`), then `docker mcp catalog import $PWD/catalogs/anc/catalog.yaml` and `docker mcp catalog reset`. Prerequisites stated: Go 1.24+, Docker Desktop, Task.

Container shape for later (U15 step 1): mount only the fork checkout, no host home, no inherited environment, no `gh` config. `validate` shells out to `npx prettier`, so the image needs Go 1.24+ and Node; pin it by digest at run time.

```sh
docker run --rm --network bridge \
  -v "<fork checkout>:/src" -w /src \
  -e HOME=/tmp -e GOPATH=/tmp/go -e GOCACHE=/tmp/gocache -e npm_config_cache=/tmp/npm \
  <go-1.24-plus-node image>@sha256:<digest> \
  sh -c 'go run ./cmd/validate --name anc && go run ./cmd/build --tools anc && go run ./cmd/catalog anc'
```

The `docker mcp catalog import` step is not runnable in that container (see Contradictions).

## Strings from PR #699

None. The entry takes no connect line, example prompt or tool name. The served title `Agent Native (anc.dev)` reaches `serverInfo.title` only after U4; at 4b37886 `MCP_SERVER_TITLE` is still `anc.dev agent-native standard` (from PR #699 at 4b37886; re-check at landing).

## Blocks

- R14: release 1 live and U9's gate passed.
- U5: `https://anc.dev/logo-512.png` answers only after release 1. The validator fetches it with Go's default client (no `Accept` header), so confirm a GET with no `Accept` returns `image/png`, not the markdown 404 (the U12 step 4 negotiation case); a failure there is a warning only.
- U4 in release 1: the served `serverInfo.title` should equal the listing title.
- The PR body names `dev.anc/anc`; send after U10 so the name resolves in the registry.
- Repository URL: `repo_url_keyed: false` for C06; the PR body links the repo, and GitHub redirects it after the rename (KTD13).
- Decision 3 approves this PR (APPR); no star.
