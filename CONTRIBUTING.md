# Contributing to `agentnative-site`

This is the source for [anc.dev](https://anc.dev): the rendered spec, the live leaderboard, the live-scoring loop, the
per-tool scorecard pages, the badge surface, and the skill-distribution endpoint. The spec in
[`src/data/spec/`](./src/data/spec) is frozen at 0.8.0 and takes no changes; scoring-engine work belongs in the
[CLI repo](https://github.com/brettdavies/agentnative-cli). For visitor-facing cross-repo navigation, see
[`anc.dev/contribute`](https://anc.dev/contribute).

## Contribution tiers

The site accepts three shapes of contribution. All three are welcome; none required. Site work skews toward Tier 3
because the site is the public surface. Most improvements are concrete code or copy changes.

| Tier            | Shape                                                                                                                                             | Intake                                                                                         | Effort   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------- |
| **1. Signal**   | Site bug, rendering issue, broken link, copy critique, mobile-layout regression, performance regression                                           | [`site-bug`](https://github.com/brettdavies/agentnative-site/issues/new?template=site-bug.yml) | ~5 min   |
| **2. Proposal** | A new page or section, a scorecard renderer rework, a Worker route addition, a build-pipeline change, a live-scoring surface change               | Issue with the design before opening a PR                                                      | ~1-2 hrs |
| **3. Code**     | Site copy or design polish, scorecard renderer improvements, Worker route or header work, build-pipeline work, accessibility fixes, OG image work | PR against `dev`; `release/v<version>` cut from `main` for deploys                             | Variable |

**Scorecard submissions** (adding a tool to the leaderboard at [`/scorecards`](https://anc.dev/scorecards)) go through
this repo's [`add-tool-to-registry`](https://github.com/brettdavies/agentnative-site/issues/new?template=add-tool-to-registry.yml)
template, not a PR. The registry is [`registry.yaml`](./registry.yaml) in this repo, and the build renders the
leaderboard and the scorecard pages from it. A check that graded a tool wrong goes to the cli repo's
[`scoring-bug`](https://github.com/brettdavies/agentnative-cli/issues/new?template=scoring-bug.yml) template.

**Response expectations:** Tier 1 and Tier 2 are welcome and get a substantive reply when time allows. Tier 3 PRs are
reviewed when scope and time permit. A solo maintainer cannot promise merge windows; real PRs land.

## Branch model

```text
feat/* → PR to dev (squash merge)
       → overlay onto release/v<version> (cut from main)
       → PR release/* to main (squash merge)
       → deploy.yml fires on push-to-main → Cloudflare Workers production
```

`dev` is the integration branch. `main` is what `anc.dev` serves. The site deploys via Cloudflare's `deploy.yml` on
push-to-main. Each release is tagged `v<version>`, the deploy stamp for the site, with a GitHub Release and a
`CHANGELOG.md` section (see [`RELEASES.md` § Versioning](./RELEASES.md#versioning)). Engineering docs (`docs/plans/`,
`docs/solutions/`, `docs/brainstorms/`, `docs/reviews/`) live on `dev` only and are blocked from `main` by
`guard-main-docs.yml`.

## Dev setup

```bash
git clone https://github.com/brettdavies/agentnative-site && cd agentnative-site
bun install
bun run build              # produces dist/
bun run dev                # local dev server with hot reload
bun x playwright test      # end-to-end suite
```

Each built page's `<title>` and meta description are recorded in `src/data/head-dates.json` with the day they last
changed, and that day dates the page (see [`DESIGN.md` § 4.14](./DESIGN.md)). A change that rewords either one, or adds
a page, fails `bun test` and lists the pages. Run `bun run head-dates` and commit the record with the change. On a merge
conflict in the record, take `dev`'s copy (`git checkout origin/dev -- src/data/head-dates.json`) and run the command
again.

Worker dev against the staging bindings:

```bash
wrangler dev --env staging
```

The site uses Cloudflare Workers, Durable Objects (Sandbox for live scoring), R2 (score cache), and KV (kill switch +
rate limits). The full binding inventory is in [`wrangler.jsonc`](./wrangler.jsonc).

## Git hooks

The repo ships a pre-commit hook and a pre-push hook under `scripts/hooks/`. Activate both once after clone:

```bash
git config core.hooksPath scripts/hooks
```

### pre-commit

Staged-file-scoped, mirrors the fast half of CI's `bun run lint`:

1. **biome** (`biome check --staged`)
2. **markdownlint-cli2** (staged `.md` files only)

Keeps the commit loop fast; heavier stages stay in pre-push.

### pre-push

Mirrors CI plus the prose-check stages CI doesn't run. Eleven stages:

1. **lint** (`biome check` + `markdownlint-cli2` + `knip`)
2. **type check** (`tsc --noEmit` over the client, worker, and node projects)
3. **build** (`bun src/build/build.mjs`)
4. **tests** (`bun test`, unit + regression)
5. **wrangler dry-run** (`wrangler deploy --dry-run`, config + bundle validation)
6. **pack-README drift** (`bun scripts/generate-pack-readme.mjs site --check`)
7. **banned-fonts** (`bash scripts/check-banned-fonts.sh`, deployment-layer scan against `styles/site/BannedFonts.yml`)
8. **shellcheck** (`shellcheck --severity=warning` over every tracked `*.sh` plus `scripts/hooks/*`)
9. **concurrency** (`scripts/check-workflow-concurrency.sh`)
10. **prose-check** (`bash scripts/prose-check.sh`, Vale plus LanguageTool when reachable; skips cleanly otherwise)
11. **twin prose** (Vale over the built `dist/fix/*.md` and `dist/guides/*.md` when `remediation.yaml`, `guides.yaml`,
    or `content/guides/` changed; a hit in `dist/fix/<id>.md` comes from that id's catalog entry)

PRs that pass the hook locally also pass CI for stages 1-5 and 9; stages 6-8, 10, and 11 are pre-push-only. Fix locally
before pushing.

## Pull requests

- **Title format:** [Conventional Commits](https://www.conventionalcommits.org/) (`type(scope): description`). The PR
  title becomes the squash-merge commit subject.
- **Body:** follow [`.github/pull_request_template.md`](.github/pull_request_template.md). The `## Changelog` section
  captures user-visible changes for the eventual release-PR `CHANGELOG.md` entry.
- **Tests:** new pages ship a regression test that asserts the rendered HTML contains expected anchors and the markdown
  twin renders. Worker routes ship unit tests under `tests/`; e2e tests live under `tests/e2e/`.
- **Voice:** copy follows [`docs/research/VOICE.md`](docs/research/VOICE.md). Before each push the pre-push hook runs
  Vale (the brand and site rule packs) and LanguageTool over changed markdown; run `vale sync` once, then
  `scripts/prose-check.sh --changed-only` while writing. Fix-page text lives in `remediation.yaml`, so lint its built
  twins with `bun run build && vale --minAlertLevel=error dist/fix/*.md`.

## Releases

Each cut is named for the deploy stamp of the `dev` commit it ships, `release/v<version>`
([`RELEASES.md` § Versioning](./RELEASES.md#versioning)). The release branch is cut from `main` with `dev`'s tree
overlaid, and its PR against `main` merges via squash. `deploy.yml` fires on push-to-main and reaches `anc.dev` within ~2
minutes; the tag, the GitHub Release, and the backport to `dev` follow the merge. The full procedure lives in
[`RELEASES.md`](./RELEASES.md).

## AI disclosure

Every contribution carries a one-sentence AI disclosure stating what was AI-written and what was human-written:

- Issues: the AI disclosure field, required in every issue template.
- Pull requests: one sentence in the PR body.
- Follow-up comments on issues and PRs: when the comment was AI-assisted, a disclosure at its end.

Examples:

- "Entirely human-written."
- "Evidence gathered by hand; proposed wording drafted with Claude and edited."
- "Bug reproduction is human-observed; analysis section was AI-assisted."

## Security

Do not file security issues in the public tracker. Use the
[GitHub private security advisories channel](https://github.com/brettdavies/agentnative-site/security/advisories/new).
[`SECURITY.md`](./SECURITY.md) has the email address and what the policy covers.
The Sandbox container, the Worker, and the R2 cache are the primary surfaces of concern.

## License

See [`LICENSE`](./LICENSE).

## Cross-repo navigation

The full visitor-facing menu lives at [`anc.dev/contribute`](https://anc.dev/contribute). Per-repo intakes:

- [Spec](./src/data/spec): principle text, frozen at 0.8.0; its text takes no changes, and questions about it are
  filed in this repo
- [Linter](https://github.com/brettdavies/agentnative-cli): `anc` and the scoring engine
- This repo: the site, the leaderboard and its tool registry, the live-scoring loop, and the skill bundle
  ([`skill/agent-native-cli/`](./skill/agent-native-cli): agent-facing bundle, install paths)
