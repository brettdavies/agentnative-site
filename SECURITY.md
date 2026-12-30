# Security policy

## Report a vulnerability

Do not open a public issue. Use one of these instead:

- [GitHub's private reporting form](https://github.com/brettdavies/agentnative-site/security/advisories/new), which only
  the maintainer can read
- Email to `security@anc.dev`

Say which page, endpoint, or file is affected, give the steps to reproduce the problem, and describe what someone could
do with it.

One person maintains this project, so there is no guaranteed response time.

## What this policy covers

- `anc.dev`: its pages, its API, and the MCP server at `/mcp`
- The hosted audits, including the container that runs a CLI audit
- This repository's build, workflows, and the skill package in
  [`skill/agent-native-cli/`](./skill/agent-native-cli)

Report a vulnerability in the `anc` command-line tool to
[its own repository](https://github.com/brettdavies/agentnative-cli/security/advisories/new).

A wrong score or a check that graded something incorrectly is a bug, not a vulnerability. For a website audit, use this
repository's [issue forms](https://github.com/brettdavies/agentnative-site/issues/new/choose). For a CLI tool, including
a scorecard shown on `anc.dev`, use the
[`agentnative-cli` forms](https://github.com/brettdavies/agentnative-cli/issues/new/choose).

## Which versions get fixes

`anc.dev` runs one version, the latest release on `main`, and fixes ship there. The skill package gets fixes in its
latest version only.

## Test on a local copy

Reproduce a problem against a local copy where you can. [`CONTRIBUTING.md`](./CONTRIBUTING.md#dev-setup) has the setup.
Do not run load tests against `anc.dev`.
