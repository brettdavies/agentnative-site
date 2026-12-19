# How do I contribute to anc.dev?

File an issue on the repository that matches your contribution. The site repository takes the website, the MCP server,
the web audit, and new tools for the leaderboard. The CLI repository takes `anc`, its false positives, and its scoring
bugs. The agent-native CLI standard is frozen at 0.8.0: no later version exists, and no change to spec text lands. This
page maps each kind of contribution to its repository and states the expected response time.

## What kinds of contribution are welcome

Three tiers, all welcome, none required. The shape of the contribution determines the intake.

| Tier            | What                                                                                                                                             | Where                                                              | Time     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | -------- |
| **1. Signal**   | A false positive or a scoring bug in `anc`, a broken link or wrong copy on the site, a bundle content issue, a tool proposal for the leaderboard | A repo-specific issue template (see "Per-repo intake" below)       | ~5 min   |
| **2. Proposal** | A new language auditor design, a new host runtime for the skill bundle                                                                           | An issue with the full case in the body, against the relevant repo | ~1-2 hrs |
| **3. Code**     | A new language auditor for `anc`, a site or skill-bundle improvement, a governance or workflow PR                                                | A pull request against the relevant repo's `dev` branch            | Variable |

## Per-repo intake

Each repo handles a different layer of the project. File against the one that matches the contribution's shape.

### Spec: [`src/data/spec/`](https://github.com/brettdavies/agentnative-site/tree/main/src/data/spec)

The principle text, the requirement IDs and the scoring rules, frozen at 0.8.0. Its text takes no changes; questions
and error reports about it are filed on the site repo. A grading finding on a scorecard goes to the CLI repo's
scoring-bug template below.

- [Ask about the spec or report an error in it](https://github.com/brettdavies/agentnative-site/issues/new?template=site-bug.yml) (Tier 1)
- [`src/data/spec/CHANGELOG.md`](https://github.com/brettdavies/agentnative-site/blob/main/src/data/spec/CHANGELOG.md):
  what changed in each version through 0.8.0
- [`BRAND.md`](https://github.com/brettdavies/agentnative-site/blob/main/BRAND.md): voice and identity

### Linter: [agentnative-cli](https://github.com/brettdavies/agentnative-cli)

`anc`, the Rust linter that scores any repo against the spec. The scoring engine and the language auditors.

- [Report a false positive](https://github.com/brettdavies/agentnative-cli/issues/new?template=false-positive.yml) (Tier
  1)
- [Request a feature](https://github.com/brettdavies/agentnative-cli/issues/new?template=feature-request.yml) (Tier 1 or
  2)
- [Report a scoring bug](https://github.com/brettdavies/agentnative-cli/issues/new?template=scoring-bug.yml) (Tier 1)
- [Source repo](https://github.com/brettdavies/agentnative-cli)

### Site: [agentnative-site](https://github.com/brettdavies/agentnative-site)

This site. The leaderboard and its tool registry, the live-scoring loop, the per-tool scorecard pages, the Worker.

- [File a site bug](https://github.com/brettdavies/agentnative-site/issues/new?template=site-bug.yml) (Tier 1)
- [Add a tool to the registry][add-tool] (Tier 1): propose a CLI for the anc.dev/scorecards leaderboard
- [Source repo](https://github.com/brettdavies/agentnative-site)

[add-tool]: https://github.com/brettdavies/agentnative-site/issues/new?template=add-tool-to-registry.yml

### Skill bundle: [skill/agent-native-cli](https://github.com/brettdavies/agentnative-site/tree/main/skill/agent-native-cli)

The `agent-native-cli` bundle that agents discover via filesystem convention. The install paths, the host-runtime
detection, the SKILL.md prose.

- [Source](https://github.com/brettdavies/agentnative-site/tree/main/skill/agent-native-cli)
- [File an issue](https://github.com/brettdavies/agentnative-site/issues/new?template=site-bug.yml)

## Response expectations (the honest part)

This is a solo-maintainer project. The honest framing:

- **Tier 1 and 2** are welcome and get a substantive reply when time allows. A report that names a specific failure
  mode, with the evidence behind it, is the contribution shape that lands fastest.
- **Tier 3 PRs** are reviewed when scope and time permit. Real PRs land. No merge-window promise; the queue is what the
  maintainer can actually read.

## Adjacent reading

The leaderboard at [`/scorecards`](/scorecards) is the running answer to "what does the spec catch in practice."
