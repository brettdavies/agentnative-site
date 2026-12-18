# How do I install anc?

Install `anc` with `brew install brettdavies/tap/agentnative` or `cargo install agentnative`, then run `anc audit .` on
a CLI project.

`anc` is the reference linter for the agent-native CLI standard. It scores any CLI against the eight principles and
tells you, by audit ID, where it passes and where it falls short. Point it at a binary or a project directory. Auditing
a website needs no install: use the [audit page](/audit?lane=web).

## Homebrew

```bash
brew install brettdavies/tap/agentnative
```

## Cargo

```bash
cargo install agentnative
```

For a prebuilt binary without compiling from source (requires
[`cargo-binstall`](https://github.com/cargo-bins/cargo-binstall); skip if you don't already have it):

```bash
cargo binstall agentnative
```

## GitHub Releases

Platform archives, including Windows builds and SHA256 checksums, live at
[github.com/brettdavies/agentnative-cli/releases](https://github.com/brettdavies/agentnative-cli/releases). Download the
archive for your platform, extract, and put the `anc` binary on `$PATH`.

## Audit a local site

The website audit on this site contacts public hosts only. Once `anc` is installed, `anc web` runs the same checks from
your own network, so it reaches a localhost port, a private address, or an internal hostname:

```bash
anc web localhost:8443
```

`anc web` needs anc 0.9.0 or later; `anc --version` prints the version you have. `anc web` sends HTTPS only, local
targets included, so a server that speaks only plain HTTP reads as unreachable until it serves TLS. A server whose
certificate comes from a private or development CA needs `--ca-cert <FILE>`, or that CA in the OS trust store. The
[anc README](https://github.com/brettdavies/agentnative-cli#auditing-a-website) covers every option.

## What's next

Once installed, invoke the CLI as `anc`. See [/audit](/audit) for usage: flags, output shapes, and how to interpret the
per-principle audit IDs. [The CLI guide](/guides/cli) walks the eight principles, with one page per principle
(`/p1` through `/p8`).

To install the **agent-native-cli skill bundle** instead (the Claude Code / Codex / Cursor / OpenCode skill that teaches
an agent to write CLIs against this standard), see [/skill](/skill).
