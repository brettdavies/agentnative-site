# AGENTS.md

Agent instructions for `skill/`, the producer side of the `agent-native-cli` skill. The repo-level
[`AGENTS.md`](../AGENTS.md) covers the site; this file covers what an agent changing the skill needs to know.

The skill is not a Rust CLI and not a compliance auditor. It is the agent-facing guide that pairs with
[`anc`](https://github.com/brettdavies/agentnative-cli) (the canonical auditor) and the
[`agentnative` spec](https://github.com/brettdavies/agentnative) (the canonical principle text, vendored at
`skill/agent-native-cli/spec/`). It teaches agents how to use `anc` and supplies the context (spec, idioms, templates)
that `anc` findings reference.

## Layout

The build packs the git-tracked files of `skill/agent-native-cli/` into one archive whose root is that directory, and
the site publishes it at [`anc.dev/skill`](https://anc.dev/skill). A host extracts the archive into its skills directory
and discovers `SKILL.md` at the root. Everything beside `skill/agent-native-cli/` stays in this repo and never reaches a
host.

<!-- unslop: off -->

| Path                                        | Packaged | Purpose                                                                                      |
| ------------------------------------------- | -------- | -------------------------------------------------------------------------------------------- |
| `skill/agent-native-cli/SKILL.md`           | yes      | Skill metadata and the entry-point pointer to `getting-started.md`.                          |
| `skill/agent-native-cli/getting-started.md` | yes      | The three working loops (existing CLI, new Rust CLI, other language).                        |
| `skill/agent-native-cli/bin/check-update`   | yes      | Consumer-side update check; compares the local `VERSION` to the version anc.dev publishes.   |
| `skill/agent-native-cli/spec/`              | yes      | Vendored copy of the spec: principle text and machine-readable requirements.                 |
| `skill/agent-native-cli/references/`        | yes      | Implementation guidance: framework idioms, project structure, update-check detail.           |
| `skill/agent-native-cli/templates/`         | yes      | Drop-in starter files for greenfield Rust CLIs.                                              |
| `skill/agent-native-cli/VERSION`            | yes      | One SemVer line: the skill's version, and the version the archive is named for.              |
| `skill/PRODUCT.md`                          | no       | Channel design context; inherits from the repo-level `BRAND.md`.                             |
| `skill/evals/`                              | no       | Self-contained eval prompts that exercise the bundle's workflow.                             |
| `skill/CHANGELOG.md`                        | no       | Release notes through 0.5.0; later releases are the site's `skill`-scoped changelog bullets. |

<!-- unslop: on -->

## Package rules

- Only a git-tracked file ships. An untracked file never enters the archive, so `git add` it before a build or a test.
- The build fails, naming the path, on a tracked symlink, a file whose name starts with a dot, a path over 100 bytes, or
  a path segment outside `[A-Za-z0-9._-]`. The installer enforces the same rules.
- A change to any tracked file under `skill/agent-native-cli/` bumps `skill/agent-native-cli/VERSION` in the same PR by
  the contract in [`RELEASES.md` § Skill releases](../RELEASES.md#skill-releases), and the PR uses the commit scope
  `skill`. Preflight refuses a release whose package changed without a higher version.
- `SKILL.md`'s `description` stays within 1,024 characters. The discovery index at
  `/.well-known/agent-skills/index.json` carries it, and the Agent Skills spec sets that limit.

## Spec sync

The canonical principle text lives in the spec repo. `scripts/sync-spec.sh` vendors the latest released `v*` tag into
`src/data/spec/` and `skill/agent-native-cli/spec/` together; run it, review `git diff`, and commit. A re-vendor changes
the package bytes, so the same PR bumps `VERSION`.

## Voice and prose rules

Channel-specific design context lives in [`PRODUCT.md`](PRODUCT.md), which inherits from [`BRAND.md`](../BRAND.md). Read
both before authoring skill prose (`SKILL.md`, `getting-started.md`, `references/`, `templates/`).

## What an agent should NEVER do

- Edit anything under `skill/agent-native-cli/spec/` by hand. A required change is a PR against the spec repo, then a
  `scripts/sync-spec.sh` run here.
- Reimplement `anc`. The skill holds no shell-script duplicates of `anc`'s checks; point at `anc audit --output json`.
- Change `SKILL.md`'s `name` or `description` frontmatter without coordinating with consumers; those fields drive skill
  discovery on every host.
- Reuse a version that reached production. A fix after a bad release is a higher version.
- Add Rust or Cargo scaffolding. The skill is markdown, templates, and one small bash update check.

## Common pitfalls

- `templates/agents-md-template.md` is for downstream Rust CLI tools (`cargo build`, `cargo test`). This file describes
  the skill's producer side and is intentionally different.
- `skill/agent-native-cli/spec/` is a vendored copy, not a symlink or submodule. Stale orphan files can appear when the
  spec renames or removes a principle; `git status` after `scripts/sync-spec.sh` surfaces them, and deletion resolves
  them.

## References

- [`RELEASES.md` § Skill releases](../RELEASES.md#skill-releases): versioning contract, purge, rollback
- [`DESIGN.md` §3.9](../DESIGN.md): the `/skill`, `/skill.json`, and package surfaces
- [`agent-native-cli/getting-started.md`](agent-native-cli/getting-started.md): the agent's three working loops
- [`agent-native-cli/references/update-check.md`](agent-native-cli/references/update-check.md): the update-check flow
