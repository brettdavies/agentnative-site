# Cross-repo sync map

How CLI / spec / skill data flows into this repo, and how site artifacts flow out.

This is the source of truth for sync mechanisms: the scripts, the directions, the drift checks, and what is *planned but
not built*. Update this file whenever a sync script, workflow, endpoint, or vendored artifact changes shape.

Existing top-level docs cover adjacent concerns but none give a single map:

- `RELEASES.md` documents the skill-release procedure (package version, cache purge, rollback) and the deploy pipeline,
  but treats syncs as one step in a larger runbook.
- `DESIGN.md` §3.9 / §3.10 cover the `/skill` and `/install` build contracts, not the cross-repo data flow.
- `AGENTS.md` describes endpoints and content authorship, not sync direction.

This file gives the bidirectional view in one place. Per-script detail still lives in each script's header comment.

## Cross-repo data map

```mermaid
flowchart LR
    subgraph In ["Inbound"]
        spec[brettdavies/agentnative<br/>spec @ pinned tag]
        cliRegistry[brettdavies/agentnative-cli<br/>coverage/matrix.json]
        cliVersion[brettdavies/agentnative-cli<br/>Cargo.toml @ pinned tag]
        dockerImage[docker/score/ image<br/>anc + scored binaries pre-installed]
    end

    site[("agentnative-site<br/>this repo")]

    subgraph Out ["Outbound"]
        cliFixture[brettdavies/agentnative-cli<br/>src/skill_install/skill.json<br/><i>(SoT lives here, fixture lives there)</i>]
        cliContract[brettdavies/agentnative-cli<br/>src/web_audit/vendored/contract/<br/>tests/fixtures/web-audit-contract/<br/><i>(generated here, pinned copy lives there)</i>]
        cf[Cloudflare Workers<br/>anc.dev]
        agentHosts[External agents,<br/>scorecard consumers,<br/>badge embedders]
    end

    spec -- "scripts/sync-spec.sh<br/>(gh api, manual, latest v* tag<br/>or --ref &lt;branch|tag|SHA&gt;)" --> site
    cliRegistry -- "scripts/sync-coverage-matrix.sh<br/>(manual)" --> site
    cliVersion -- "scripts/sync-cli-version.sh<br/>(gh api, manual, latest v* tag<br/>or --ref &lt;branch|tag|SHA&gt;)" --> site
    dockerImage -- "docker/score/build.sh --run<br/>(anc audit JSON inside container)" --> site

    site -- "git pull from CLI's<br/>sync-skill-fixture.sh" --> cliFixture
    site -- "CLI's sync-web-audit.sh<br/>at a pinned site commit" --> cliContract
    site -- "wrangler deploy<br/>via deploy.yml" --> cf
    cf -- "anc.dev endpoints<br/>(serves the rendered site)" --> agentHosts
```

## Upstream: data flowing INTO this repo

| Source                                                                                                                                                                                                                                              | Mechanism                                                                                                                                                                                                                                                                         | What's synced                                                                                                                                                                                                                                                                                                                                            | Trigger / cadence                                                                                                                                                                                                                                                                                                  | Drift check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brettdavies/agentnative-cli` `coverage/matrix.json`                                                                                                                                                                                                | `scripts/sync-coverage-matrix.sh` (manual `cp` from `$ANC_ROOT/coverage/matrix.json`)                                                                                                                                                                                             | → `src/data/coverage-matrix.json`                                                                                                                                                                                                                                                                                                                        | After CLI bumps the matrix (new checks, registry changes)                                                                                                                                                                                                                                                          | CLI's CI enforces `anc generate coverage-matrix --check` against the committed CLI artifact. Site trusts the synced copy; no site-side `--check` mode. Resync is manual; `git diff` after sync is the review surface.                                                                                                                                                                                                                                                                                      |
| `brettdavies/agentnative` (spec) `principles/p*-*.md` + `VERSION` + `CHANGELOG.md`                                                                                                                                                                  | `scripts/sync-spec.sh` (manual; `gh api` against `SPEC_REMOTE_URL`, falls back to local `SPEC_ROOT` when offline; default resolves latest `v*` tag; `--ref <branch\|tag\|SHA>` or `SPEC_REF` env var vendors any explicit ref for cross-repo coordination of in-flight spec work) | → `src/data/spec/{VERSION,CHANGELOG.md,principles/p*-*.md}` (`principles/AGENTS.md` filtered out, spec-side internal)                                                                                                                                                                                                                                    | After a spec release. Spec's `repository_dispatch:spec-release` already fires here on tag publish. Cross-repo coordination: rerun with `--ref dev` (or a SHA) to consume in-flight spec work before a release cuts; record the resolved SHA the script prints in the consumer PR body for post-merge traceability. | None automated on this side (consumer-side handler that auto-PRs the resync is tracked as follow-up). Spec repo's `scripts/hooks/pre-push` enforces source-side correctness. `git diff src/data/spec/` after sync is the review surface. `src/data/spec/README.md` documents the workflow.                                                                                                                                                                                                                 |
| `brettdavies/agentnative-cli` `Cargo.toml` `[package].version`                                                                                                                                                                                      | `scripts/sync-cli-version.sh` (manual; `gh api` against `CLI_REMOTE_URL`, falls back to local `CLI_ROOT` when offline; default resolves latest `v*` tag; `--ref <branch\|tag\|SHA>` or `CLI_REF` env var vendors any explicit ref)                                                | → `src/data/anc/VERSION` (one-line semver). Build-time emitter `00-spec-version-gen.mjs` reads it and emits `ANC_VERSION` into `src/worker/spec-version.gen.ts`. The same PR advances the live-scoring image: the `docker/sandbox/Dockerfile` anc tarball URL + sha256 and the staging pin in `wrangler.jsonc` (`RELEASES.md` § Sandbox image releases). | After an agentnative-cli release. The default API query picks up new tags automatically; rerun with `--ref dev` (or a SHA) during cross-repo coordination of an in-flight cli release.                                                                                                                             | `tests/spec-version-gen.test.ts` (drift guard) fails CI if `spec-version.gen.ts` lags the vendored `src/data/anc/VERSION`. `tests/spec-version-hardcoding.test.ts` (red-team) fails CI if a test file carries `ANC_VERSION`-shaped string literals instead of importing the constant. `tests/sandbox-anc-version.test.ts` fails CI if the `docker/sandbox/Dockerfile` anc tarball differs from `src/data/anc/VERSION`; `scripts/release/preflight.sh coord` fails if a pinned image bakes a different anc. |
| `docker/score/` image: pre-installs the full ANC 100 toolset (`anc` + 96 scored binaries) inside a reproducible Ubuntu container; iterates `registry.yaml` and runs `anc audit --command <bin> [--audit-profile <category>] --output json` for each | `bash docker/score/build.sh --run` (default: installs the `anc` release `src/data/anc/VERSION` names from its sha256-pinned archive; with `--from-source <cli-repo>` cargo-builds anc on the host and injects the binary into the image instead)                                  | → `scorecards/<name>-v<version>.json` (96 files) + `docker/score/out/score-failures.txt` for any install/score failures                                                                                                                                                                                                                                  | After a new `anc` release, after registry changes, or to refresh the full leaderboard. Inject mode is also the way to score against an unreleased anc (feature branch in agentnative-cli before tag + bottle).                                                                                                     | Build-time schema 0.5 invariant validation in `src/build/scorecards.mjs`; auto-discovery picks the highest-versioned scorecard per slug, silently superseding stale ones. Filename's `-v<version>` suffix is the version anchor (registry no longer carries `version:` per entry post-U4). The container is the source of truth; host-side ad-hoc scoring is deprecated.                                                                                                                                   |
| `modelcontextprotocol/experimental-ext-server-card` `schema.json` (the MCP Server Card extension schema, SEP-2127)                                                                                                                                  | `scripts/sync-server-card-schema.sh` (manual; `gh api` at the commit pinned in the script's `PINNED_REF`; `--ref <branch\|tag\|SHA>` or `SERVER_CARD_SCHEMA_REF` env var vendors any explicit ref and prints its full SHA)                                                        | → `src/data/web-audit/server-card.schema.json`, byte for byte                                                                                                                                                                                                                                                                                            | When the spec-drift poll reports `mcp-server-card-schema` drift and the new shape has been reviewed: vendor the new commit, then re-pin the manifest entry and `PINNED_REF`.                                                                                                                                       | `tests/standards-drift.test.ts` fails CI when the vendored file's canonical hash differs from the `mcp-server-card-schema` pin in `src/data/standards/watch.yaml`; `bun scripts/standards/check-drift.ts` reports upstream movement against that pin.                                                                                                                                                                                                                                                      |
| `ards-project/ard-spec` `spec/schemas/ard-entry.schema.json` (the ARD v0.91 entry and manifest schema)                                                                                                                                              | `scripts/sync-ard-schema.sh` (manual; `gh api` at the commit pinned in the script's `PINNED_REF`; `--ref <branch\|tag\|SHA>` or `ARD_SCHEMA_REF` env var vendors any explicit ref and prints its full SHA)                                                                        | → `src/data/web-audit/ard-entry.schema.json`, formatted by Biome (the canonical hash matches the upstream file)                                                                                                                                                                                                                                          | When the spec-drift poll reports `ard-entry-schema` drift and the new shape has been reviewed: vendor the new commit, then re-pin the manifest entry and `PINNED_REF`.                                                                                                                                             | `tests/standards-drift.test.ts` fails CI when the vendored file's canonical hash differs from the `ard-entry-schema` pin in `src/data/standards/watch.yaml`; `tests/build-discovery-emit.test.ts` validates the site's own `/.well-known/ard.json` against it.                                                                                                                                                                                                                                             |

### Watched upstream specifications

`src/data/standards/watch.yaml` pins the upstream specifications the web audit and the site's discovery documents track
without vendoring them: the MCP Server Cards SEP (SEP-2127) and its extension repository, both Server Card `$schema`
URLs, the MCP Registry's `server.json` schema version, the ARD entry schema, the ARD specification, and the IETF drafts
behind the draft-tier checks (DNS-AID, Web Bot Auth, Content Signals). Each entry carries an id, a stability tier
(`rfc`, `spec`, `draft`, `proposal`, `convention`), a source type (`github-pr`, `github-file`, `url-status`,
`ietf-draft`, `json-field`), a canonicalization rule, and the value observed on the pin date. The file sits outside
`src/data/web-audit/`, so neither the build nor the web-audit registry fingerprint reads it.

`bun scripts/standards/check-drift.ts` fetches every source, canonicalizes both sides (sorted-key JSON, or bytes as
served for text files) before comparing or hashing, and prints a JSON report on stdout. It exits 0 when every source
matches its pin, 1 when any source drifted (each listed with its id, tier, type, URL, and old and new values), and 2
when a source could not be checked; drift found in the same run is still listed. Each error names its next step: `retry`
for a network failure, a timeout, a rate limit, or a server error, and `fix-manifest` when the watched file answers 404
or 410 or a JSON Pointer no longer resolves, since those need the entry re-pointed rather than re-pinned.
`.github/workflows/spec-drift.yml` runs it daily from `main` and keeps one open `spec-drift` issue per drifted source;
the [spec-drift poll runbook](../docs/runbooks/spec-drift-poll.md) covers the issues, re-pinning, and the forced-drift
proof. After reviewing an upstream change, re-pin by copying the report's `new` value into the entry's `pinned`.

Two watched sources are also vendored. The `mcp-server-card-schema` entry's `pinned` hash is the canonical hash of
`src/data/web-audit/server-card.schema.json`, which `scripts/sync-server-card-schema.sh` writes from a pinned commit,
and the `ard-entry-schema` entry's is the canonical hash of `src/data/web-audit/ard-entry.schema.json`, which
`scripts/sync-ard-schema.sh` writes the same way, so a change to either shape upstream reads as drift.

### How spec version flows into rendering

### How spec versions flow into rendering surfaces

The site shows version labels in three places. **Each pulls from a different source by design** because the three
sources move at different cadences (vendoring, scoring, manual reconciliation), and conflating them into one would lie
about at least one of those movements.

```mermaid
flowchart LR
    vendoredVersion[src/data/spec/VERSION<br/>vendored snapshot]
    siteVersion[content/principles/VERSION<br/>site reconciliation marker]
    scorecardJsons[scorecards/&lt;tool&gt;-v&lt;ver&gt;.json<br/>per-tool, embeds spec_version]

    util[src/build/util.mjs<br/>exports SPEC_VERSION + SITE_SPEC_VERSION]

    footer[src/build/shell.mjs<br/>footer: v$&#123;SITE_SPEC_VERSION&#125;]
    badges[src/build/build.mjs:377<br/>renderBadgeSvg&#40;score, scorecard.spec_version&#41;]
    og[scripts/og/generate.ts<br/>reads content/principles/VERSION]
    diff[git diff workflow<br/>operator-only — no rendered surface]

    vendoredVersion --> util
    siteVersion --> util
    util -- "SITE_SPEC_VERSION" --> footer
    scorecardJsons -- "scorecard.spec_version" --> badges
    siteVersion -- "same file as the footer" --> og
    util -. "SPEC_VERSION (reference only)" .-> diff
```

| Surface         | Source                                             | Bumped by                                                                                                |
| --------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Footer          | `SITE_SPEC_VERSION` ← `content/principles/VERSION` | Manual, by the contributor who reconciles `content/principles/p*-*.md` after a `sync-spec.sh` run.       |
| Per-tool badges | Each scorecard's `spec_version` field              | Automatic; bumps when the scorecard is regenerated against a newer `anc` build (via `docker/score/`).    |
| OG card         | `SITE_SPEC_VERSION` ← `content/principles/VERSION` | Manual: `bun run og` after the footer bump; the regenerated `public/og-image.png` is committed.          |
| (no surface)    | `SPEC_VERSION` ← `src/data/spec/VERSION`           | Automatic; `./scripts/sync-spec.sh` overwrites whenever the spec ships a new tag. Reference / diff only. |

Why three sources, not one: vendoring (we got a snapshot), scoring (anc was compiled against this spec), and site
reconciliation (the prose has been updated to match) are three independent events. Conflating them into one constant
forces at least one surface to lie about its actual currency. Full rationale in `src/data/spec/README.md` and the
cross-repo version-model doc at `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`. There is no
site-own version (`package.json` is `"0.0.0"` deliberately: the spec version IS the site's "version" by intent).

## Downstream: data flowing OUT of this repo

### Build-time vendoring by other repos

| Consumer                                                     | Mechanism                                                                                | What's exported        | Trigger / cadence                                                                                                         | Drift check                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brettdavies/agentnative-cli` `src/skill_install/skill.json` | CLI's `scripts/sync-skill-fixture.sh` pulls from this repo's `src/data/skill/skill.json` | Skill host map fixture | When this repo changes `src/data/skill/skill.json` (a host or stable metadata change; a skill release changes none of it) | CLI's `skill-fixture-drift` GitHub Actions workflow runs the fixture's `--check` equivalent on every PR; CLI side fails if its vendored copy lags this repo. Effectively the inverse of the coverage-matrix arrangement: source-of-truth lives here, drift gate lives there. |
| `brettdavies/agentnative-cli` `src/web_audit/vendored/contract/` + `tests/fixtures/web-audit-contract/` | CLI's `scripts/sync-web-audit.sh` maps this repo's `src/data/web-audit/contract/build/` and `test/` whole, at the site commit its `SITE_SHA` pins | The web-audit vendoring contract: the normalized registry and fix catalog, the engine settings and user agents, the server card and ARD entry schemas, the conformance corpus with each scenario's request set, the score-parity cases, and `build/FINGERPRINT`, a hash over them (layout and consumers in `src/data/web-audit/contract/README.md`) | A site PR that changes the registry, the fix catalog, the vendored schema, a conformance scenario, an engine setting, or the requests the engine sends regenerates the contract in that PR with `bun scripts/web-audit/gen-fixtures.ts`. The CLI picks it up when it moves its pin. | `tests/web-audit-contract.test.ts` fails the site PR on a stale file or an unpinned entry, naming the file and the command; `tests/regression.test.ts` holds `build/`, compacted by the build's JSON minify step, equal to the `dist/_internal/` projections. CLI's `web-audit-drift` workflow holds its copy to the pin. `.github/workflows/web-audit-cli-parity.yml` reports on each contract-changing PR what the CLI's next bump would carry, against CLI `dev` and its ledger at its pin (a `workflow_dispatch` input selects another ref); it is informational and in no ruleset. |

### Runtime reads by other repos

| Consumer                                         | Mechanism                                                                                          | What's read                                                  | Trigger / cadence                  | Drift detection                                                                                                                                                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brettdavies/agentnative-cli` staleness note     | `GET /api/web-audit/version`, compared with the CLI's vendored web-audit contract                   | `spec_version`, `registry_fingerprint`, `contract_fingerprint`, `web_schema_version` | Each public-target `anc web` run, in a CLI release carrying the note | `tests/web-audit-version-signal.test.ts` pins the route and body here; `scripts/smoke-web-audit-version.sh` checks each deployed environment. A client treats any failure as no signal, so a broken endpoint surfaces only in those gates. |

### Deploy-time emission to Cloudflare Workers

| Surface                        | Mechanism                                                   | What's emitted                                                                                                                                                                                                                                                                                                              | Trigger / cadence                                                                                                                                               | Drift check                                                                                                                                            |
| ------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `anc.dev` (Cloudflare Workers) | `wrangler deploy` invoked by `.github/workflows/deploy.yml` | `dist/`: HTML pages, CSS, JS, 107 per-tool scorecard HTML pages + markdown twins, 96 badge SVGs, OG image, fonts, `skill.{json,html,md}`, the skill archive and its `VERSION` pointer under `/.well-known/agent-skills/agent-native-cli/`, `install.{html,md}` (no `install.json`; see DESIGN §3.10), llms.txt, sitemap.xml | Push to `dev` (staging Worker `agentnative-site-staging`) or `main` (production `anc.dev`); `paths-ignore: docs/**, *.md` skips deploy on planning-only commits | None automated; production canary is by hand. The pre-deploy CI pipeline (`ci.yml`) gates on `bun install → lint → build → test → wrangler --dry-run`. |

## Release / sync orchestration

The flows interact, but each is independently triggered:

1. **CLI registry changes upstream** → maintainer runs `bun run scripts/sync-coverage-matrix.sh` locally → commits the
   updated `src/data/coverage-matrix.json` → next site build picks up the new matrix. CLI-side CI is the integrity gate;
   this repo trusts the bytes.

2. **A scored tool ships a new version** (or `anc` itself does) → maintainer runs `bash docker/score/build.sh --run`
   from the repo root → `docker/score/build.sh` installs the `anc` release `src/data/anc/VERSION` names inside the
   image, bakes it in, and runs `score-anc100.sh` against the full registry inside the container; bind-mounts write the
   new `scorecards/<tool>-v<new>.json` files back to the host. Old per-tool files are silently superseded by
   auto-discovery → next build refreshes the badge SVG and `/score/<tool>` page. The container is the source of truth
   for scoring; host-side ad-hoc scoring (the prior `regen-scorecards.sh` flow) is deprecated.

3. **Spec cuts a new tag (principles/contract)** → maintainer runs `bash scripts/sync-spec.sh` (auto-picks the latest v*
   tag from the spec remote via `gh api`) → vendored `src/data/spec/{VERSION,CHANGELOG.md,principles/p*-*.md}` updates →
   next site build picks up the new `SPEC_VERSION`, which no rendered surface displays (the footer and the OG card move
   only when `content/principles/VERSION` is bumped after reconciliation). For cross-repo coordination of in-flight spec
   work that hasn't tagged yet, pass `--ref dev` (or a specific commit SHA, or set `SPEC_REF=<ref>`) — the script prints
   the resolved short SHA on every run so the consumer PR body can record the exact pin. Site contributor reviews
   `git diff src/data/spec/principles/` and decides whether to manually reconcile any prose changes into
   `content/principles/p*-*.md` (the two file shapes are intentionally different; see `src/data/spec/README.md` for the
   workflow). Spec's `repository_dispatch:spec-release` event already fires here on tag publish; a consumer-side handler
   that auto-PRs the resync is tracked as follow-up work.

4. **CLI cuts a new tag (binary release)** → maintainer runs `bash scripts/sync-cli-version.sh` (auto-picks the latest
   v\* tag from the cli remote via `gh api`, extracts `Cargo.toml [package].version`) → vendored `src/data/anc/VERSION`
   updates → `bun run build` regenerates `src/worker/spec-version.gen.ts` so `ANC_VERSION` reflects the new release.
   Test fixtures that mock `anc_version` (cache payloads, response triads, `anc --version` stdout) import `ANC_VERSION`
   and pick up the new value automatically; the red-team meta-test in `tests/spec-version-hardcoding.test.ts` blocks any
   fixture that drifts back to a hardcoded literal. For cross-repo coordination of an in-flight cli release that hasn't
   tagged yet, pass `--ref dev` (or a SHA, or set `CLI_REF=<ref>`) and record the resolved short SHA in the consumer PR
   body.

5. **Skill change** → PR to `dev` edits `skill/agent-native-cli/` and bumps its `VERSION` → merge deploys the candidate
   package to staging → release flow to `main` (preflight compares the package with production's `/skill.json`) →
   `wrangler deploy` publishes the archive, the record, and the `VERSION` pointer on `anc.dev` → Cloudflare cache purge
   → postflight checks the served package. Installed users learn about the release through the skill bundle's
   `bin/check-update`, which reads the pointer. A change to `src/data/skill/skill.json` (a host or stable metadata
   change) also moves the CLI's fixture: the CLI's next PR exercises `skill-fixture-drift` against it. Full runbook in
   `RELEASES.md` §"Skill releases".

6. **Site code/content change** → push to `dev` (auto-deploys to staging Worker) → PR `dev` → `main` → push to `main`
   (auto-deploys to `anc.dev`).

## Reference

- `scripts/sync-coverage-matrix.sh`: header comment for usage and `ANC_ROOT` env var.
- `scripts/sync-spec.sh`: header comment for usage; `--ref <branch|tag|SHA>` flag and `SPEC_REF` env var for vendoring
  explicit refs; `SPEC_REMOTE_URL` / `SPEC_ROOT` env vars; `gh api`-based resolution with local-checkout fallback for
  offline use.
- `scripts/sync-cli-version.sh`: header comment for usage; `--ref` flag and `CLI_REF` env var for vendoring explicit
  refs; `CLI_REMOTE_URL` / `CLI_ROOT` env vars; same `gh api` + local-fallback resolution shape as `sync-spec.sh`.
  Writes the resolved cli release version to `src/data/anc/VERSION`; consumed by `src/build/00-spec-version-gen.mjs` and
  re-exported as `ANC_VERSION` from `src/build/util.mjs` and `src/worker/spec-version.gen.ts`.
- `scripts/standards/check-drift.ts`: header comment for usage, exit codes, and the canonicalization rules;
  `src/data/standards/watch.yaml` header for the manifest fields; `docs/runbooks/spec-drift-poll.md` for the scheduled
  poll, its issues, and re-pinning.
- `docker/score/README.md` + `docker/score/build.sh`: the canonical scoring pipeline. `build.sh --run` builds the image
  and runs `score-anc100.sh` inside the container, writing scorecards back to the host via bind mount. The container is
  the single source of truth for scoring; host-side `regen-scorecards.sh` is deprecated.
- `src/data/spec/README.md`: what's vendored, why, and the manual reconciliation workflow when spec prose drifts.
- `RELEASES.md` §"Skill releases": the skill versioning contract and the release procedure end-to-end (package change →
  preflight identity gate → cache-purge → live verify → rollback).
- `DESIGN.md` §3.9 (`/skill` + `/skill.json` build contract) and §3.10 (`/install` HTML-only contract).
- `AGENTS.md`: repo conventions and the `content/principles/` vs `src/data/spec/principles/` separation rule.
- `docs/plans/2026-04-23-001-feat-sync-spec-plan.md` (dev branch only, gated off main): the plan that introduced
  `sync-spec.sh` + vendored `src/data/spec/` + the SPEC_VERSION wiring.
- `docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`: cross-repo version model. What version means
  in each of the four agentnative repos, why the site has no own version, where each version is read or displayed.
- `docs/solutions/best-practices/cross-repo-artifact-consumption-static-sites-2026-04-21.md`: governing pattern
  (commit-a-copy over build-time fetch over symlinks).
- CLI's reference implementation of `sync-spec.sh`: `~/dev/agentnative-cli/scripts/sync-spec.sh`.
- CLI's `scripts/sync-skill-fixture.sh` and `skill-fixture-drift` workflow: the inverse-direction drift gate that
  protects the `src/data/skill/skill.json` → CLI fixture flow (the host map, not the built record).
