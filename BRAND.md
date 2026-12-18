# BRAND.md: agentnative voice and identity

Source of truth for the voice and identity of the agentnative standard. Shared across the spec, the website, the linter,
the skill bundle, and any future channel. Each channel inherits from this document and adds channel-specific register
and artifacts in its own `PRODUCT.md`.

> **Source of truth: this file.** `agentnative-site` holds the authoritative copy. No script syncs it into another repo;
> a copy elsewhere follows by hand. File issues and PRs against this repo.

## Positioning

agentnative makes websites and APIs work for agents: an audit shows what a site lacks, and every check comes with the
context and the fix, in prose a person and an agent both read. The CLI standard is a second track, for maintainers of
command-line tools that agents operate. Wherever a surface names both, websites come first.

## Brand identity

**Three words: opinionated, precise, inviting.**

- **Opinionated.** The standard has a point of view. It does not enumerate tradeoffs and shrug; it states what to do,
  what breaks without it, and the fix. The point of view is what makes the standard worth citing.
- **Precise.** RFC 2119 language. Anchors stable and citable. Numbers measured, not asserted. Where a contract has a
  canonical realization (a flag spelling, an exit code, a path), it is named explicitly.
- **Inviting.** The reader (or agent handler) keeps reading by design. That comes from details: typography that rewards
  a slow read, prose that rewards a fast scan, code blocks that read like reference material a reader can trust.
  Inviting is not "friendly" and it is not "marketing." It rewards engagement.

## Voice anchor

Concrete before abstract. Show then tell. No filler adjectives. The standard speaks as a standard, not a person
(first-person singular is out), and a page that asks the reader to do something may address the reader as "you". Every
channel inherits the same sequence: answer the question or state the contract, show the failure mode, name the canonical
fix.

## Audiences

Two first-class consumers across all channels:

- **Humans** making a site or a tool work for agents. Web and API developers are the primary reader and arrive from a
  search or answer engine with one question; CLI maintainers follow the standard; spec readers are technically deep and
  skeptical; linter users invoke at the terminal. Each channel narrows further in its own `PRODUCT.md`.
- **AI agents** consuming the standard programmatically: markdown via `Accept: text/markdown`, requirement IDs via
  frontmatter parsing, skill bundles via `SKILL.md`/`AGENTS.md` discovery, linter findings via JSON. Their UX is "do
  anchors stay stable, do IDs survive reorganizations, does the channel render cleanly across versions." This is not a
  nice-to-have. The agent audience is first-class. Decisions that improve a channel for humans at the cost of agent
  legibility are regressions.

## Universal anti-patterns

These bans apply across every channel. The narrative below is authoritative for both the *why* and the *what*; a Vale
rule pack on the `dev` branch encodes the literal phrases for enforcement on contributor PRs (dev-only tooling).

- **No marketing register.** First-person belief and recommendation framings are out. The standard speaks in the third
  person about contracts, not in the first person about beliefs.
- **No hedge words.** Probabilistic softeners undercut MUST and SHOULD. The contract is the contract.
- **No filler adjectives.** Marketing modifiers do no work. Concrete before abstract; the noun carries the meaning.
- **No verbatim quotation from any single source.** Where multiple sources converge on a claim, the standard's wording
  sounds like triangulation, not citation. Lineage belongs in the README's `Acknowledgements` section, not in the
  contract.

## Voice anchors: concrete examples

The ✓ column shows the contract voice. The ✗ column names the category of failure rather than reproducing literal banned
phrases. The category labels describe the shape of the failure each ✓ phrasing replaces.

| ✓                                                                                                                         | ✗                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| "CLI tools MUST run without human input."                                                                                 | First-person belief framing with lowercase RFC keyword and audience speculation.       |
| "Authentication failed: token expired (`expires_at: 2026-03-25T00:00:00Z`). Run `tool auth refresh` or set `TOOL_TOKEN`." | Apologetic register with vague remediation and no actionable diagnostic.               |
| "Numeric output is locale-independent: `.` decimal, no thousands grouping, regardless of `LC_NUMERIC`."                   | First-person recommendation with hedge word and unspecific "potential issues" framing. |

## Channels

The shared identity above applies to every channel. Each channel adds register and artifacts in its own `PRODUCT.md`:

- **Spec** (`PRODUCT.md` in `agentnative-spec-archive`): RFC 2119 register, third-person standards voice, present tense,
  no first-person plural, no implementation leakage in MUSTs.
- **Site** (`agentnative-site/PRODUCT.md`): visual system (palette, typography, code-block treatment, OG image),
  tech-stack decisions (SSG, Worker, content negotiation), JS budget, dark-mode design.
- **Skill bundle**: instructional voice, second-person imperative is allowed, agent-loadable.
- **Linter (`anc`)**: terse error messages, ≤80-column help text, four-part error rubric (offending value, constraint,
  valid example, remediation).

## Channel artifacts

Each channel's repo carries its own narrow stack on top of this universal `BRAND.md`. The canonical layout:

| Channel      | `PRODUCT.md` location                 | Deep tier-3                          | Vale rule pack                | How `BRAND.md` arrives      |
| ------------ | ------------------------------------- | ------------------------------------ | ----------------------------- | --------------------------- |
| Spec         | `agentnative-spec-archive/PRODUCT.md` | `src/data/spec/principles/`          | `styles/spec/` (archive only) | (none; the spec is frozen)  |
| Site         | `agentnative-site/PRODUCT.md`         | `DESIGN.md` (root)                   | `styles/site/`                | (origin: this file)         |
| CLI (`anc`)  | `agentnative-cli/PRODUCT.md`          | `src/` (Rust source IS the artifact) | (planned)                     | a CLI-owned copy            |
| Skill bundle | `agentnative-site/skill/PRODUCT.md`   | `skill/agent-native-cli/`            | (planned)                     | (the site's copy covers it) |

Every channel has earned a `PRODUCT.md` today: each holds channel-specific decisions (visual system, error rubric,
instructional voice, etc.) that the universal `BRAND.md` cannot carry.

**Convention: deep tier-3 artifacts live at the repo root, not in `docs/`.** The site channel's `DESIGN.md` sits at
`agentnative-site/DESIGN.md` (not `docs/DESIGN.md`) so the `/impeccable` skill loader and human readers find it without
traversal. Future deep companions (e.g., a hypothetical `GOVERNANCE.md`) follow the same pattern. Only research
artifacts and historical plans live under `docs/`.

## Sync

This document is the source of truth, and no script syncs it. The CLI repo keeps its own copy, edited by its own PRs. The
Vale brand rules in `styles/brand/` link to this file's `#universal-anti-patterns` section.
