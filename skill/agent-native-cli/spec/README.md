# Spec copy

This directory is a committed copy of the spec files in
[`src/data/spec/`](https://github.com/brettdavies/agentnative-site/tree/main/src/data/spec) of
`brettdavies/agentnative-site`, the home of the agent-native CLI standard. The standard is frozen at 0.8.0, so these
bytes do not move with a spec release. The skill bundle carries them so consumers hold the canonical principle text
alongside the skill metadata. The version is recorded in [`VERSION`](./VERSION).

For the standard's landing page, the leaderboard and the badge convention, see [anc.dev](https://anc.dev).

## Keeping the copy

Files here are not edited by hand. `tests/skill-spec-copy.test.ts` in the site repository holds each copied file
byte-equal to its source in `src/data/spec/`. This `README.md` and `reading-the-spec.md` have no source there. To
refresh a copied file, run `cp src/data/spec/<path> skill/agent-native-cli/spec/<path>` from the site repository's root.
A change to any byte here changes the skill package, so the same pull request bumps `../VERSION`.

## Layout

| Path                       | Source in `src/data/spec/`    | Purpose                                                                                   |
| -------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------- |
| `VERSION`                  | `VERSION`                     | Spec version string, `0.8.0`                                                              |
| `CHANGELOG.md`             | `CHANGELOG.md`                | Spec change history; informational                                                        |
| `principles/p*.md`         | `principles/p*.md`            | Frontmatter `requirements[]` is the machine-readable contract                             |
| `principles/scoring.md`    | `principles/scoring.md`       | Leaderboard formula, badge eligibility floor, and color bands                             |
| `principles/flag-names.md` | `principles/flag-names.md`    | How a flag name in requirement text applies to a tool's `--help`, single letters included |
| `reading-the-spec.md`      | none; authored in this bundle | `requirements[]` fields; links point at the site repository                               |

Each principle file has a YAML frontmatter block with `id`, `title`, `last-revised`, `status`, and `requirements[]`.
Each `requirements[]` entry carries a stable `id` (e.g. `p1-must-no-interactive`), a `level` (`must`/`should`/`may`), an
`applicability` (`universal` or `{if: <reason>}`), and a one-sentence `summary`. The `anc` auditor
([brettdavies/agentnative-cli](https://github.com/brettdavies/agentnative-cli)) emits these IDs in its scorecard so
agents can navigate from a finding directly to the requirement.

## Licensing

The spec text is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This skill bundle is
dual-licensed under MIT or Apache-2.0; copying a CC BY 4.0 source requires attribution only, satisfied by this README
and its link to `src/data/spec/`.
