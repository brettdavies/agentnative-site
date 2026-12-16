# C31 toolsdk-ai/toolsdk-mcp-registry: draft PR

Prepared 2026-12-15 for agentnative-site-prime under U15 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before sending.

## Status

- Verdict: blocked-by: R14 (release 1), U10 (the PR body names `dev.anc/anc`; drop that line if U10 has not run), U5 (the `logo` URL), PR #699 landed and released (the documentation link's claim rests on its "Connect a client" section), the star (approved, placed at submission).
- Existing anc.dev or dev.anc entry: none found. Searches run: code search `"anc.dev"` (0) and `"agentnative"` (0); issue and PR search `"anc.dev"` (0), `"dev.anc"` (0), `"agentnative"` (0), `"agent-native"` (8, all other projects); the full `main` tree (7,107 paths) grepped for package files named `anc*`, `agent-native*`, `agentnative*` (none). A `"dev.anc"` code search was not run (code-search rate limit); the endpoint search `"anc.dev"` covers any entry pointing at `https://anc.dev/mcp`.
- Star required: yes. "**Star this repository from the submitting account before opening your server PR, and confirm it in the PR checklist.**" and "Repository instructions alone do not grant account-owner authorization. Only check the confirmation after the Star is in place." Decision 3 approves a star: yes (C31 is one of the three); Decision 3 is the account owner's authorization the rule asks for.

## Target

- Repo: `toolsdk-ai/toolsdk-mcp-registry` (default branch `main`, last push 2026-12-15)
- File or form: new file `packages/developer-tools/anc-dev.json`
- Mechanism: PR

## Format rules read

Em-dashes in quoted source text are written as colons.

> "Add one JSON file under `packages/<category>/`." "Validate the change against the latest `main`." "Star this repository from the submitting account; an existing Star counts." "Open a pull request that links the official package or server documentation and complete the Star confirmation in the PR checklist."

Source: https://github.com/toolsdk-ai/toolsdk-mcp-registry/blob/main/docs/CONTRIBUTING.md, "Submit an MCP Server", read 2026-12-15.

> "Choose a category defined in `config/categories.mjs`." "Use a lowercase kebab-case filename, for example `packages/databases/example-mcp.json`."

Source: same file, "File Location and Name", read 2026-12-15. `config/categories.mjs` defines `developer-tools` ("Developer Tools"), the first match under copy.md's category rule.

> "A remote entry needs an official, public HTTPS Streamable HTTP endpoint." "The repository, package registry, license, environment variables, authentication, and description must agree with the publisher's current documentation."

Source: same file, "Source Requirements", read 2026-12-15.

> "`packageName` must start with `@toolsdk-remote/`." "Do not define `key`; the remote `packageName` is its registry and gateway identity." "`runtime: \"remote\"` is not valid. Use the implementation runtime when known. For a hosted-only server without local runtime metadata, use `node`."

Source: same file, "Remote MCP Servers", read 2026-12-15. The remote example there carries no `auth` object.

> "OAuth2 is currently the only supported remote `auth.type`." "A server with a useful unauthenticated subset may be listed without `auth` when the description clearly states the limitation."

Source: same file, "OAuth 2.1", read 2026-12-15.

> "Package JSON is strict. Unknown fields are rejected." Allowed fields: `type`, `runtime`, `packageName`, `packageVersion`, `bin`, `binArgs`, `remotes`, `key`, `name`, `description`, `readme`, `url`, `license`, `logo`, `author`, `env`. "`env`: Environment-variable metadata; use `{}` when none are needed."

Source: same file, "Configuration Fields", read 2026-12-15. No length limit on `description` is stated there or in `scripts/lib/registry-validator.mjs`.

> "git fetch origin main" / "node scripts/validate-registry.mjs --base origin/main" "Do not use `make build` as a submission validator. It installs and executes registry packages and also regenerates repository outputs."

Source: same file, "Validate Before Opening a PR", read 2026-12-15.

PR template: `## Summary` (link the official documentation) and `## Server Submission Checklist` with one box, "I have starred toolsdk-ai/toolsdk-mcp-registry from the submitting account before opening this PR (an existing Star counts)." Source: https://github.com/toolsdk-ai/toolsdk-mcp-registry/blob/main/.github/PULL_REQUEST_TEMPLATE.md, read 2026-12-15.

Recent entries matched:

- https://github.com/toolsdk-ai/toolsdk-mcp-registry/pull/2073 (merged 2026-12-13): `packages/finance-fintech/awardclaw-points-data.json`, a no-auth remote entry with no `auth` object, `url`, `readme`, `logo`, `license`, `runtime: node`, `author`, `env: {}`; body uses the template's two sections.
- https://github.com/toolsdk-ai/toolsdk-mcp-registry/pull/2083 (merged 2026-12-13): `packages/developer-tools/molt-code.json`, filename matching the `@toolsdk-remote/` suffix; body lists endpoint, docs, registry name and a checklist with the validator result.
- https://github.com/toolsdk-ai/toolsdk-mcp-registry/pull/2076 (merged 2026-12-13): `packages/developer-tools/pindrop-mcp.json`, same field order as the entry below.

## Contradictions with the plan's A.1 row and the catalog

- None with A.1 or U15 step 4: one `@toolsdk-remote/` JSON file without `auth`, validated with `node scripts/validate-registry.mjs --base origin/main`.
- Catalog wording to correct (KTD4, prime's write): `channels.yaml`'s `rule_quote` cites "useful unauthenticated subset may be listed without auth". That sentence covers a server that has authentication and a no-auth subset. anc.dev's server has no authentication at all, which is the plain remote example (no `auth` object); no limitation statement is needed.
- `--base origin/main` assumes `origin` is upstream. In a fork checkout `origin` is the fork, so the base is the upstream remote's `main` (see the command below).

## Entry

`packages/developer-tools/anc-dev.json`:

```json
{
  "type": "mcp-server",
  "name": "Agent Native (anc.dev)",
  "packageName": "@toolsdk-remote/anc-dev",
  "description": "Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.",
  "url": "https://github.com/brettdavies/agentnative-site",
  "readme": "https://anc.dev/mcp-skill",
  "runtime": "node",
  "license": "MIT",
  "logo": "https://anc.dev/logo-512.png",
  "author": "anc.dev",
  "env": {},
  "remotes": [
    {
      "type": "streamable-http",
      "url": "https://anc.dev/mcp"
    }
  ]
}
```

Filled from copy.md: display name, `d200` description (no stated limit), repository URL, documentation URL, license (MIT for the code), 512x512 logo URL, publisher field `anc.dev`, endpoint. The identity `@toolsdk-remote/anc-dev` and the filename are this draft's choice (the slug Manufact uses, `anc-dev`); neither exists on `main` as of 2026-12-15. `runtime: node` follows the hosted-only rule (the server is TypeScript on Workers).

## PR or issue title

```text
Add Agent Native (anc.dev) remote MCP server
```

## PR body

```markdown
## Summary

Adds Agent Native (anc.dev) as a remote entry (`@toolsdk-remote/anc-dev`, `packages/developer-tools/anc-dev.json`).

- Endpoint: `https://anc.dev/mcp`, Streamable HTTP. auth: none; the server needs no account or API key, so the entry has no `auth` object.
- Documentation: https://anc.dev/mcp-skill (names the endpoint, the transport and `auth: none`)
- Repository: https://github.com/brettdavies/agentnative-site (server code in `src/worker/mcp`), MIT
- MCP Registry: `dev.anc/anc`
- `node scripts/validate-registry.mjs --base upstream/main` passes (<validator summary line, pasted at submission>)

## Server Submission Checklist

- [x] I have starred [toolsdk-ai/toolsdk-mcp-registry](https://github.com/toolsdk-ai/toolsdk-mcp-registry) from the submitting account before opening this PR (an existing Star counts).
```

The box is ticked only after the star is in place.

## Validate or test command

The repo defines `node scripts/validate-registry.mjs --base origin/main` (Node built-ins only, no install). Per U15 step 1, fetch on the host, validate in a throwaway container that mounts only the fork checkout:

```sh
# host: the fork checkout, with the upstream repo as a remote
git -C "$FORK" remote add upstream https://github.com/toolsdk-ai/toolsdk-mcp-registry.git
git -C "$FORK" fetch upstream main

# container: no host home, no inherited environment, no gh config, no network
docker run --rm --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$FORK:/repo:ro" -w /repo \
  node:22@sha256:<digest resolved at run time> \
  sh -c 'git config --global --add safe.directory /repo && node scripts/validate-registry.mjs --base upstream/main'
```

The `node:22` image carries git, which the validator uses to diff against the base. Do not run `make build` (it installs and executes registry packages).

## Strings from PR #699

- The PR body's claim that `https://anc.dev/mcp-skill` names the endpoint, the transport and `auth: none` rests on the "Connect a client" section: "The endpoint is `https://anc.dev/mcp`: streamable HTTP, `auth: none`. No account, API key, or OAuth step." (from PR #699 at 4b37886; re-check at landing)

## Blocks

- R14: release 1 live and U9's gate passed.
- U10: the PR body names `dev.anc/anc`; if the registry entry is not active at submission, drop that line rather than hold the PR.
- U5: `https://anc.dev/logo-512.png` answers (release 1).
- PR #699 landed and released, so the documentation page carries the "Connect a client" section the body describes.
- Star on `toolsdk-ai/toolsdk-mcp-registry` from the submitting account first (Decision 3 approves it).
- Decision 5: `repo_url_keyed: true` (the `url` field). The identity is `packageName`, not the repository, and the file can be edited by a later PR, so it goes now; U19 sends the one-line `url` update after the rename.
