# `src/data/spec/`: the agent-native CLI standard, frozen at 0.8.0

This folder is the standard's home. It holds the spec files and this note, and no other file from the spec's former
repository. The spec is frozen at version 0.8.0: no later version exists, and no change to spec text lands here.

## What lives here

- `VERSION`: one line, `0.8.0`. `src/build/util.mjs` reads it at module load and exports `SPEC_VERSION`, which keys
  stored CLI scorecards, web scorecards and board aggregates, and is a data field on `/api/score` and
  `/api/web-audit/version`. No page renders it.
- `CHANGELOG.md`: the spec's change history through 0.8.0, in Keep-a-Changelog format.
- `principles/p*-*.md`: the eight principle files. Each carries YAML frontmatter (`id`, `title`, `last-revised`,
  `status`, and a `requirements` array whose entries have a stable `id`, a `level`, an `applicability` and a `summary`)
  above the formal prose. The `/p1` to `/p8` pages render `content/principles/`, which is written by hand from these
  files; no page renders this folder.
- `principles/scoring.md`: the scoring formula: denominator set, credit weights, eligibility floor and cohort bands.
  `/methodology` mirrors it by hand.
- `principles/flag-names.md`: how a flag name in requirement text applies to a tool's `--help`, single-dash spellings
  and single letters included. The "Flag names" section of `/about` mirrors it by hand.

## Who reads the folder

| Reader                                                                                         | What it reads                                                                                                                                    |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| MCP spec tools (`list_spec_sections`, `get_spec_section`, the `anc://spec/{section}` resource) | every `.md` file at the folder's root, this note included as the `readme` section, and every `principles/*.md` file                              |
| `agentnative-cli`                                                                              | `VERSION`, `CHANGELOG.md`, `principles/p*-*.md`, `scoring.md` and `flag-names.md`, which its `scripts/sync-spec.sh` vendors from this repository |
| Skill bundle                                                                                   | `skill/agent-native-cli/spec/` is a committed copy of the same files, and `tests/skill-spec-copy.test.ts` holds it byte-equal                    |
| Site build                                                                                     | `VERSION`, through `SPEC_VERSION`                                                                                                                |

## Frozen at 0.8.0

`VERSION` and the principle files keep the bytes of spec tag `v0.8.0`. A change to either is a change to the standard,
and none lands. Edits to this note follow the site's branch, review and release flow.

The spec's history, tags, releases, issues and pull requests are kept in `brettdavies/agentnative-spec-archive`. Its
issue templates and process files stay there, and a grading finding goes to the `scoring-bug` template of
[`brettdavies/agentnative-cli`](https://github.com/brettdavies/agentnative-cli).

## Version labels

Three version labels exist on this site, each from its own source: this folder's `SPEC_VERSION`, the footer's
`SITE_SPEC_VERSION` (read from `content/principles/VERSION`, the spec version the site's prose has been reconciled to),
and each scorecard's own `spec_version`. The version table lives in
[`scripts/SYNCS.md`](https://github.com/brettdavies/agentnative-site/blob/main/scripts/SYNCS.md).

## Licence

The spec text (`VERSION`, `CHANGELOG.md` and `principles/`) is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): reuse requires attribution. The root `README.md` licence
section points here. The rest of this repository is under the root [`LICENSE`](https://github.com/brettdavies/agentnative-site/blob/main/LICENSE).
