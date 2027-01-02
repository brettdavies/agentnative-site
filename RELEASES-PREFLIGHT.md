# Pre-release verification: `agentnative-site`

Operational pre-flight checklist. Runs **before** step 1 of
[`RELEASES.md` § Releasing dev to main](./RELEASES.md#releasing-dev-to-main). Gates the cut of the
`release/v<version>` branch, not the daily dev integration. Each box is an explicit go/no-go. If any item is
unchecked or red, hold the release.

CI (`lint · build · test · wrangler`, the post-deploy smoke against the registry-fast-path, prose-scrub on `*.md`)
catches mechanical regressions inside this repo. This checklist covers what CI structurally can't:

- The live-scoring Sandbox DO path. CI smoke only exercises the registry-fast-path slug (`ripgrep`) — a curated
  scorecard that never invokes the container. The first non-registry input after a release goes live is the surface that
  exposes any drift between the Worker's CLI invocation and the container's baked `anc` binary. This category of bug
  shipped silently for three days in 2026-05 / 2026-06 (see
  [`docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md`](./docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md))
  and is the reason this preflight exists.
- Cross-repo version coherence (vendored spec, baked anc CLI vs Worker invocation) and skill package identity (the
  package's bytes against its version).
- Container rollout state. Cloudflare reports `wrangler deploy` success the moment the application manifest is updated
  while instances drain asynchronously. A smoke that races the rollout sees an OLD-image instance and looks identical to
  a real bug (see
  [`docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md`](./docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md)).
- Distribution surfaces that only exercise on real artifacts (markdown twins, canonical redirects, Static-Assets cache
  headers, skill record and archive live render).
- The browser-level and edge-level contracts. `deep-check.yml` runs the four live Playwright projects on a schedule
  against `main`, so they describe the PREVIOUS release; the PR gate runs `bun test` only. A contract a release changes
  therefore has no automated live coverage at the moment the release is cut, which is what the `e2e` gate supplies.

## Quick start: run the automated gates

```bash
scripts/release/preflight.sh all
```

The script (`scripts/release/preflight.sh`) drives every gate section except the pass-rate snapshot, drift first, since
nothing else matters while `main` holds changes `dev` never received. Each gate is skip-safe when prerequisites are not
met (no docker for the container-pin inspect, no 1Password access for the CF Access service token, no local Worker
running for the MCP suite) so the operator sees the full picture rather than aborting on the first SKIP.

Sub-commands let you re-run one section in isolation:

| Sub-command | What it checks                                                                                                                                | Source of truth                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `drift`     | Commits on `main` whose changes `dev` lacks, `.github/` parity, lockfile packages `main` resolves newer                                       | `scripts/release/drift.sh`                                                   |
| `surface`   | Commits + diff vs the last `v*` tag, breaking markers (SKIPs while the repo has no `v*` tag)                                                  | `git log`, `git diff`                                                        |
| `coord`     | Vendored spec / anc / principles `VERSION` files, Dockerfile anc URL + sha, both pins' baked anc, staging anc vocabulary                      | `cat`, `gh api`, `curl -I`, `docker run`                                     |
| `build`     | `bun run build` exit, skill package identity vs production, scorecard corpus orphans, badge SVG coverage, markdown twin coverage              | `bun run build`                                                              |
| `do-smoke`  | Live `/api/score` smoke against the `--env` target (fresh non-registry github URL)                                                            | `curl` + `~/.claude/skills/1password` (staging mode)                         |
| `mcp`       | Delegates to `scripts/release/mcp-smoke.sh` against the `--env` target                                                                        | `scripts/release/mcp-smoke.sh` + `~/.claude/skills/1password` (staging mode) |
| `dist`      | Served `skill.json` version and archive SHA-256 vs source against the `--env` target; `X-Robots-Tag: noindex` only in staging mode            | `curl`                                                                       |
| `e2e`       | The four live Playwright projects against the `--env` target: `staging-mcp`, `edge-hit`, `web-audit`, `web-audit-webkit`. SKIPs in local mode | `bun x playwright test` + `~/.claude/skills/1password` (staging mode)        |
| `mechanics` | Leak check vs `origin/main`, unguarded docs added to `main`, diff-B vs `origin/dev` filtered by the guarded set, both Workers' HMAC secret    | `git`, `scripts/release/guarded-paths.sh`, `wrangler` (skips logged out)     |
| `all`       | every above sequentially, drift first                                                                                                         |                                                                              |

Flags:

- `--env <env>` — preflight target: `staging` (default) or `local`. Also honored as the `$ENV` env var. Drives the URL
  and auth shape for `do-smoke`, `mcp`, and `dist`. Local mode hits `$LOCAL_URL` without auth (requires
  `bunx wrangler dev --env staging --local` running); staging mode hits the staging Worker through CF Access (service
  token from 1Password). `coord`, `build`, and `mechanics` are not env-dependent.
- `--binary <name>` — fresh non-registry binary for do-smoke (default: `$BINARY` env var or `emoj`). The name resolves
  to a GitHub `owner/repo` the live scorer fetches: `emoj` to `sindresorhus/emoj`, `cowsay` to `piuccio/cowsay`,
  otherwise `sindresorhus/<name>`. Add a binary to the `do_fixture_repo` map in `scripts/release/preflight.sh` when its
  source lives outside the `sindresorhus` namespace.
- `--mcp-binary <name>` — fresh non-registry binary for the live MCP audit (default: `$MCP_BINARY` env var or `figlet`)
- `--staging-url <url>` — override the staging Worker URL (default: `STAGING_URL_DEFAULT` in `scripts/release/release.env`)
- `--local-url <url>` — override the local `wrangler dev` URL
- `--tag <tag>`: override `LAST_TAG` resolution for `surface` (default: newest `v*` tag)

## Establish the surface

Everything below assumes you know what's changing. Run this first.

Driven by `scripts/release/preflight.sh surface`. The surface is `origin/main..origin/dev`: this repo's lineage is
squash-only, so no tag is an ancestor of `dev`, and `preflight.sh surface` SKIPs the tag counts while no `v*` tag
exists.

```bash
LAST_RELEASE=$(git log origin/main --oneline -n 1 --format='%H')
git log "$LAST_RELEASE..origin/dev" --oneline                    # commits going out
git diff "$LAST_RELEASE..origin/dev" --stat                      # file-level scope
git log "$LAST_RELEASE..origin/dev" --grep '^[a-z]\+\(([^)]*)\)\?!:' --oneline   # breaking markers, scoped or not
git diff "$LAST_RELEASE..origin/dev" -- wrangler.jsonc           # bindings, pins, env drift
git diff "$LAST_RELEASE..origin/dev" -- src/worker/score/        # live-scoring surface
git diff "$LAST_RELEASE..origin/dev" -- docker/sandbox/          # container image
git diff "$LAST_RELEASE..origin/dev" -- src/data/                # vendored spec / anc VERSIONs
git diff "$LAST_RELEASE..origin/dev" -- skill/                   # skill package and its VERSION
git diff "$LAST_RELEASE..origin/dev" -- scorecards/              # scored corpus changes
git diff "$LAST_RELEASE..origin/dev" -- registry.yaml            # editorial changes
```

Note which of `wrangler.jsonc`, `docker/sandbox/`, `src/data/spec/VERSION`, `src/data/anc/VERSION`,
`skill/agent-native-cli/`, or `src/worker/score/sandbox-exec.ts` changed. Each one drives a specific check below.

Every `!:` commit (`feat!:` and `feat(scope)!:` alike) gets a row in the release's `### Breaking changes` section.

## Checklist

### Branch drift (main ahead of dev)

Driven by `scripts/release/preflight.sh drift` (delegates to `scripts/release/drift.sh`).

Security PRs, hotfixes, and config edits land on `main` first. The release branch is cut from `main` and then takes
`dev`'s tree, so anything `main` holds that `dev` never received is reverted by the release or collides with it, and
Dependabot raises the same fix again.

<!-- canonical:begin drift-gate -->

- [ ] The previous release's own bookkeeping reached `dev` (gate 0).

  Gate 0 checks the version carriers and `CHANGELOG.md` as the release left them. It fails when a backport never ran;
  run `scripts/sync-dev-after-release.sh v<previous>`, merge its PR, and rerun.

- [ ] Every commit on `main` since the last release has its changes on `dev` (gate 1).

  Gate 1 lists each commit that does not, as `differs` or `missing`. Backport them by PR into `dev` first, merge, and
  rerun.

- [ ] Nothing under `.github/` on `main` is missing from `dev` (gate 2).

  `.github/` reaches `main` through the release, so config that has reached `dev` and not `main` is what this release
  delivers, and the gate counts it. The gate fails on the other direction, where `main` holds workflow or ruleset
  config `dev` never received, and names each path as `missing` or `differs`.

- [ ] No lockfile package resolves newer on `main` than on `dev` (gate 3).

  Gate 3 reads `package-lock.json`, `bun.lock`, and `Cargo.lock`. The one benign case is a version still inside the
  local package manager's release-age window when the advisory is already patched at `dev`'s version.

- [ ] `dev`-newer packages are the routine updates this release ships; the gate counts them and does not list them.

<!-- canonical:end drift-gate -->

In this repo the release changes one carrier, the `CHANGELOG.md` section: `package.json` carries no version
([`RELEASES.md` § Versioning](./RELEASES.md#versioning)). Until the first `v*` tag exists, gates 0 and 1 anchor on the
newest `release:` squash on `main`; pass `--since <sha>` to anchor elsewhere. Gate 2 counts a `.github/` path `dev`
deleted as delivered while `main` still has the anchor's copy. Gate 3 reads `bun.lock` and `scripts/design/bun.lock` one
line per package name, strips their trailing commas before parsing, and fails when it parses zero packages. Only
resolved versions compare: a `file:`, `workspace:`, `link:`, or git spec is left out, and a copy `main` nests under a
package `dev` no longer carries is not counted.

### Pass-rate snapshot

Checked by hand: no `scripts/release/preflight.sh` sub-command checks the snapshot's date. Run this section before the
gates below, because a refresh adds a commit to `dev` that they then read.

- [ ] **The pass-rate snapshot on `dev` is current.** `/pass-rates`, the guides and the fix pages print the share of the
  curated web leaderboard that passes each check, read from `src/data/web-audit/pass-rates.json`, and `read_on` there is
  the day the snapshot was read. [`RELEASES.md` § Releasing dev to main](./RELEASES.md#releasing-dev-to-main) refreshes
  it through its own PR to `dev` before the cut, and the release branch overlays `dev`'s tree, so read the file on
  `origin/dev`: its `read_on` must be today (UTC):

  ```bash
  git fetch -q origin dev
  git show origin/dev:src/data/web-audit/pass-rates.json | jq -r .read_on
  date -u +%F
  ```

  The two days match when the refresh read the board today and its PR has merged. An earlier `read_on` means the refresh
  has not reached `dev` for this cut, or it read the board before UTC midnight: run the refresh, merge its PR to `dev`,
  and rerun this box. A check added since the last refresh reads "not measured yet" on every page until the next one.

  ```bash
  git checkout dev && git pull
  git checkout -b fix/pass-rates-$(date -u +%F)
  bun scripts/web-audit/pass-rates.ts
  ```

  The script reads production's public scorecards with GET only, and a stop leaves the committed file unchanged; each
  stop prints its reason and a `next:` line, and `RELEASES.md` gives the commit, push and PR that follow.

### Cross-repo coordination

This is the section where rename-class coordination bugs live. The fixes are mechanical but the failure mode is silent
until traffic exercises the affected surface.

Driven by `scripts/release/preflight.sh coord`.

- [ ] **Both container pins bake the Dockerfile's anc.** The gate reads `containers[0].image` (production) and
  `env.staging.containers[0].image` (staging) from `wrangler.jsonc`, runs `anc --version` in each image (once when both
  pins name the same image), and fails when either differs from the release in the `docker/sandbox/Dockerfile` tarball
  URL. A staging mismatch means the staging pin was not advanced after the Dockerfile bump
  ([`RELEASES.md` § Image bump](./RELEASES.md#image-bump-feat-pr-to-dev)); a production mismatch means the release's
  promotion commit is missing ([`RELEASES.md` § Promotion](./RELEASES.md#promotion-release-pr-to-main)). The staging pin
  MUST pass before the cut. Before the cut, the production pin fails whenever the Dockerfile's anc has moved past the
  production image; it MUST pass on the release branch, after the promotion commit, at step 8 of
  [`RELEASES.md` § Releasing dev to main](./RELEASES.md#releasing-dev-to-main). The gate skips when docker is absent or
  an image is neither local nor available to pull.

  ```bash
  bun -e 'const c = Bun.JSONC.parse(await Bun.file("wrangler.jsonc").text()); console.log(c.containers[0].image); console.log(c.env.staging.containers[0].image)'
  grep -oE 'agentnative-cli/releases/download/v[^/]+' docker/sandbox/Dockerfile
  docker run --rm --entrypoint /usr/local/bin/anc "<pin>" --version
  ```

- [ ] **`anc` CLI baked in the staging container matches the Worker's invocation vocabulary.** Pull the staging image
  pin from `wrangler.jsonc` (`env.staging.containers[0].image`) and confirm the baked binary supports the subcommand the
  Worker shells out to:

  ```bash
  STAGING_PIN=$(bun -e 'console.log(Bun.JSONC.parse(await Bun.file("wrangler.jsonc").text()).env.staging.containers[0].image)')
  docker pull "$STAGING_PIN"
  docker run --rm --entrypoint /usr/local/bin/anc "$STAGING_PIN" --version
  docker run --rm --entrypoint /usr/local/bin/anc "$STAGING_PIN" --help | grep -E '^  (audit|check) '
  grep -nE "anc (audit|check)" src/worker/score/sandbox-exec.ts
  ```

  The subcommand the Worker shells out to MUST be one of the subcommands listed in the baked binary's `--help`. The
  one-line failure case: Worker invokes `anc audit ...` against a container that still bakes the pre-rename `anc`
  (which only knows `check`). Result: 500 on every non-registry input.

- [ ] **Production container pin baked anc supports the same vocabulary.** Repeat the check above against the top-level
  `containers[0].image` pin if production scoring is enabled OR if this release will lockstep-bump both pins.
- [ ] **Spec VERSION coherence.** `src/data/spec/VERSION` reads `0.8.0`, the frozen spec version: no later spec
  version exists. Confirm:

  ```bash
  cat src/data/spec/VERSION
  cat src/data/anc/VERSION
  cat content/principles/VERSION
  ```

  The site footer and the `/api/score` response envelope's `site_spec_version` read `content/principles/VERSION`, and
  the envelope's `spec_version` reads `src/data/spec/VERSION`. The Worker's build-time `SPEC_VERSION` constant in
  `src/worker/spec-version.gen.ts` is regenerated from `src/data/spec/VERSION`; if you bumped one without regenerating
  the other, the build will fail loud — confirm `bun run build` ran clean during CI.
- [ ] **CLI release URL in `docker/sandbox/Dockerfile` resolves.** The Dockerfile fetches a specific anc release tarball
  at build time. Confirm the URL is reachable and that the recorded sha256 matches. The recorded sha is the one on the
  `sha256sum -c` line after the tarball URL; the file's first digest belongs to the base image:

  ```bash
  URL=$(grep -oE 'https://github.com/[^ ]*agentnative-x86_64-unknown-linux-gnu.tar.gz' docker/sandbox/Dockerfile)
  SHA=$(sed -n '/agentnative-x86_64-unknown-linux-gnu\.tar\.gz/,/sha256sum -c/p' docker/sandbox/Dockerfile \
    | grep 'sha256sum -c' | grep -oE '[a-f0-9]{64}')
  curl -fsSL "$URL" -o /tmp/anc.tgz && sha256sum /tmp/anc.tgz && echo "Expected: $SHA"
  ```

  Bit-rot here means the next image rebuild will fail at the integrity check — caught loud but only when the rebuild
  is actually attempted.

### Build and asset integrity

Catches build-time invariant drift before it reaches a deploy.

Driven by `scripts/release/preflight.sh build`.

- [ ] **`bun run build` exits 0 from a clean working tree.** Watches for invariant violations in
  `runScorecardInvariants` (every scorecard file in `scorecards/` must match its filename slug to a `registry.yaml`
  entry, every scorecard must declare a supported `schema_version`, `tool.version` from the filename must align with the
  scorecard body).

  ```bash
  bun run build
  ```

- [ ] **Skill package identity.** A release whose package differs from production's carries a higher
  `skill/agent-native-cli/VERSION`. The gate reads `version` and `source.digest` from the fresh `dist/skill.json` and
  from `${PRODUCTION_URL}/skill.json` (default `https://anc.dev`), and passes when both are equal or the version is
  higher by SemVer. It fails with `skill-package-changed-without-version-bump` (same version, different digest),
  `skill-version-decreased`, or `skill-tree-dirty` (an uncommitted edit under `skill/agent-native-cli/`). When
  production is unreachable it compares the release branch's `skill/agent-native-cli/` with `origin/main`'s and never
  skips. A failure names the next patch and minor versions above the baseline, and is fixed by bumping `VERSION` by
  the contract in [`RELEASES.md` § Skill releases](./RELEASES.md#skill-releases) in a `fix(skill)` PR to `dev` for a
  patch or a `feat(skill)` PR for a minor. The `dist` group fails, and does not skip, when the Worker serves no record
  or a record that names no archive.
- [ ] **Scorecard corpus integrity.** Confirm no scorecard is below the supported `schema_version` floor and no registry
  entry is orphaned:

  ```bash
  ls scorecards/*.json | wc -l            # all curated scorecards
  bun run build 2>&1 | grep -i "WARNINGS_JSON"
  ```

  `WARNINGS_JSON` should be `{"scorecardOrphans":[],"registryOrphans":[]}`. Anything else means the curated corpus and
  the registry have drifted and the leaderboard will silently exclude rows.
- [ ] **Badge SVGs exist for every registry tool.** The build emits `dist/badge/<name>.svg` per scored tool. A missing
  SVG ships as a broken image on the embedded badge anywhere consumers reference it. After `bun run build`:

  ```bash
  diff <(ls scorecards/ | sed -E 's/-v[^/]+\.json$//' | sort -u) \
       <(ls dist/badge/ | sed -E 's/\.svg$//' | sort -u)
  ```

  Empty diff is green. Any registry entry without a badge SVG is a regression.
- [ ] **Markdown twins exist for every emitted HTML page.** Every page on the site ships a `.md` twin
  (`Accept: text/markdown` and the URL-suffix path both resolve). After build:

  ```bash
  diff <(find dist -name '*.html' -not -path 'dist/_internal/*' | sed -E 's/\.html$//' | sort) \
       <(find dist -name '*.md' | sed -E 's/\.md$//' | sort)
  ```

  Empty diff is green. Pages without twins break the content-negotiation invariant.

### Live-scoring Sandbox DO path (mandatory)

The reason this preflight file exists. CI cannot catch this category, and the cost of letting it ship is a user-facing
500 on every non-registry input. **Do not skip these checks. Do not accept "but it worked last release."**

Driven by `scripts/release/preflight.sh do-smoke`. The fresh-binary picker is the only manual step; the script accepts
`--binary <name>` or reads `$BINARY` from the environment.

- [ ] **Pick a fresh non-registry binary for this release.** Do not re-use a fixture indefinitely — once a binary is
  added to `registry.yaml`, it stops exercising the DO path because the registry-fast-path short-circuits before the
  Sandbox is invoked. Confirm the binary is NOT in the registry:

  ```bash
  BINARY=emoj   # rotate per release; pick something tiny and stable
  grep -E "^- name: ${BINARY}$" registry.yaml && echo "FAIL: already in registry, pick another" || echo "ok"
  ```

  Suggested rotation (small, stable, real GitHub repos): `emoj` (`sindresorhus/emoj`), `cowsay` (`piuccio/cowsay`). The
  binary name must resolve to a real `owner/repo` through `do_fixture_repo` in `scripts/release/preflight.sh` — a name
  with no matching repo there falls back to `sindresorhus/<name>`, which 404s the scorer (`sindresorhus/cowsay` does not
  exist). These are for the HTTP `do-smoke` gate, NOT the MCP live-audit gate; that gate uses a separate
  bin-producing-npm allowlist enforced by
  `scripts/release/mcp-smoke.sh` (`figlet`, `prettier`, `tsx`, `nodemon`, `npm-check-updates`). The MCP gate now passes
  `--full-cache-coverage` against staging, which exercises BOTH a cache-miss (via `bypass_cache: true`) and a cache-hit
  (subsequent call on the same binary without bypass) sub-gate. The bypass is gated by the staging-only
  `MCP_CACHE_BYPASS_ALLOWED="true"` binding in `wrangler.jsonc` env.staging.vars and is silently ignored on prod.
- [ ] **Container app is in `ready` state on staging.** If any commit in this release modifies `docker/sandbox/` or
  advances `env.staging.containers[0].image` in `wrangler.jsonc`, the staging container app rolls asynchronously after
  deploy. Wait for `ready` before smoking. Full pattern in
  [`docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md`](./docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md);
  one-liner:

  ```bash
  bun x wrangler containers list | grep agentnative-site-staging-sandbox-staging
  # STATE must read `ready`, not `provisioning`
  ```

  Loop until `ready` or escalate after ~5 minutes. A smoke during `provisioning` is inconclusive and will land on
  warm OLD-image instances.
- [ ] **Live DO smoke against staging returns a full scorecard.** With CF Access service-token headers from 1Password
  (see [`RELEASES.md` § Staging access](./RELEASES.md#staging-access-cloudflare-access)):

  ```bash
  curl -fSs -H "Content-Type: application/json" \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    -d "{\"target\":\"https://github.com/<owner>/${BINARY}\",\"turnstile_token\":\"x\"}" \
    https://agentnative-site-staging.brettdavies.workers.dev/api/score \
    | jq '{
        ok:           (.scorecard != null and .scorecard.tool.binary != null),
        binary:       .scorecard.tool.binary,
        score_pct:    .scorecard.badge.score_pct,
        anc_version:  .anc_version,
        spec_version: .spec_version,
        tier:         .tier,
        scorecard_url: .scorecard_url,
        error:        .error
      }'
  ```

  Green outcome (all must be true):

- `ok: true`, no `error`
- `binary` matches the input
- `anc_version` and `spec_version` populated
- `tier` is `live` and `scorecard_url` ends in `/score/<binary>`

  Red outcomes (block the release):

- HTTP 500, `error.code: "incomplete_response_contract"` →
- `details: anc_audit_failed: ...` → CLI invocation incompatible with the container's `anc` binary. Bump the container
  image and the staging pin, redeploy, re-run this check after the rollout reaches `ready`.
- `details: chain_resolved_install_failed: pm=<pm>` → install pipeline broke for that package manager inside the
  sandbox. Investigate the install layer.
- `details: timeout` → DO budget exceeded. Check install or audit duration in observability.
- HTTP 503 `sandbox_unavailable` → container app not bound. Verify the staging `containers[]` block and
  `wrangler containers list`.
- [ ] **The result page renders the full scorecard.** Confirm the `scorecard_url` the smoke just minted renders:

  ```bash
  curl -fSs -H 'Accept: text/html' \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/score/${BINARY} \
    | grep -oE 'class="scorecard-(audits|meta|embed|cta)' | sort -u
  ```

  All four sections (`scorecard-audits`, `scorecard-meta`, `scorecard-embed`, `scorecard-cta`) should appear, the same
  set a curated `/score/<slug>` page renders, proving the shared renderer is producing parity sections. The `Accept`
  header is required: without it the URL negotiates the markdown twin, which carries no classes.
- [ ] **A curated tool's binary alias still 301s to its slug.** One tool owns one page, so the binary name redirects
  rather than rendering a second copy. Pick any registry binary whose name differs from its slug (`rg` for `ripgrep`):

  ```bash
  curl -sSI -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/score/rg \
    | grep -E '^(HTTP|location:)'
  ```

  Expect `HTTP/2 301` and `location: /score/ripgrep`. A 200 here means a curated tool renders twice, under its slug and
  under its binary, with no canonical hint.

### Live MCP surface (mandatory)

The MCP transport surface composes the same orchestrator core (`lookupOnly` for the read tier, `runFreshOnly` for the
run-fresh tier) as the HTTP `/api/score` handler. What this section covers and the HTTP smoke above does not: transport
wiring, the 13-tool dual-stack surface (legacy + modern SEP-2243), MCP kill switches (`MCP_ENABLED`,
`MCP_LIVE_SCORING_ENABLED`, `MCP_LEGACY_ENABLED`), and the orchestrator's MCP-side result envelope (`next_tool`
bouncing, `source: "registry" | "live-cache" | "fresh-audit"`).

Preflight defaults to the **staging** target (`https://agentnative-site-staging.brettdavies.workers.dev` through CF
Access), matching the target shape of `do-smoke` and `dist`. This catches MCP regressions on the deployed staging code
(which mirrors what the release branch will ship to main) without a local-wrangler prerequisite or Docker dependency.
Pass `--env local` to opt into the historical mode: hits `http://localhost:8787` (an operator-started
`bunx wrangler dev --env staging --local`) with no auth. Use local when iterating on Worker code locally; use staging
for the release-gate run. Postflight runs the same suite against both deployed envs (see
[`RELEASES-POSTFLIGHT.md`](./RELEASES-POSTFLIGHT.md) § Live MCP surface): `--env staging` exercises the staging Worker
through CF Access, `--env prod` exercises `https://anc.dev` unauthenticated. Together they catch deploy-side regressions
that only surface at the edge: rate-limiter bindings (`MCP_LIMITER`, `MCP_AUDIT_LIMITER`), the KV-backed hourly audit
ceiling, and any binding drift between `wrangler.jsonc` and the live Workers.

Driven by `scripts/release/preflight.sh mcp` (default target=staging). In staging mode the script stages the CF Access
service token from 1Password and delegates to
`scripts/release/mcp-smoke.sh https://agentnative-site-staging.brettdavies.workers.dev`. In local mode (`--env local`)
it skips the auth staging and delegates to `scripts/release/mcp-smoke.sh http://localhost:8787` after a reachability
check. The same `mcp-smoke.sh` is invoked by `scripts/release/postflight.sh --env staging mcp` (staging Worker, CF
Access service-token headers also auto-staged from 1Password) and by `scripts/release/postflight.sh --env prod mcp`
(`anc.dev`, no auth). The only differences between callers are the base URL and, against staging, the service token,
which the orchestrator hands `mcp-smoke.sh` on a pipe rather than in its environment. A token exported to
`preflight.sh` is not read: the script restarts without it in its environment, with one notice line on stderr, before
it starts anything.

The curl recipes below show the **staging** shape (with CF Access headers). For the **local** shape, drop the two
`CF-Access-Client-*` header lines and replace the staging URL with `http://localhost:8787`.

- [ ] **`/mcp` dual-stack smoke passes checks 1–7.** Prefer the scripted suite (legacy initialize + modern list/call,
  server card `2026-07-28`, cache hints, malformed-body parse error):

  ```bash
  scripts/release/mcp-smoke.sh https://agentnative-site-staging.brettdavies.workers.dev
  ```

  Manual spot-checks when triaging a single gate:

  ```bash
  # Legacy initialize — client sends 2025-06-18; server declares 2026-07-28 in instructions
  curl -fsS -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"preflight","version":"1"}}}' \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/mcp \
    | jq '{server: .result.serverInfo.name, instructions: (.result.instructions | contains("2026-07-28"))}'
  # expect: server: "anc", instructions: true

  # Legacy tools/list — 13 tools
  curl -fsS -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/mcp \
    | jq '.result.tools | length'
  # expect: 13

  META='"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"preflight","version":"1"},"io.modelcontextprotocol/clientCapabilities":{}}'
  # Modern tools/list — no initialize; cache hints on result
  curl -fsS -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/list' \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    -d "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"tools/list\",\"params\":{${META}}}" \
    https://agentnative-site-staging.brettdavies.workers.dev/mcp \
    | jq '{count: (.result.tools | length), ttlMs: .result.ttlMs, cacheScope: .result.cacheScope}'
  # expect: count: 13, ttlMs: 300000, cacheScope: "public"
  ```

  A 503 or `MCP_ENABLED` kill-switch envelope means the switch is unset or not `"true"` on the staging Worker. It is a
  secret and appears in no wrangler env block: read it with `wrangler secret list --env staging` and set it with
  `wrangler secret put MCP_ENABLED --env staging`. A non-13 tool count is a tool-wiring regression: block.

- [ ] **Symmetry contract: registry tier returns matching envelopes from both scorecard tools.** Exercises the
  curated-registry branch shared by `lookupOnly` and `runFreshOnly`. No cache write, no container invocation, no audit
  budget consumed — purely structural:

  ```bash
  # get_scorecard hits lookupOnly's curated branch
  curl -fsS -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_scorecard","arguments":{"slug":"ripgrep"}}}' \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/mcp \
    | jq -r '.result.content[0].text' | jq '{source, scorecard_url}'
  # expect: source: "registry", scorecard_url: "https://anc.dev/score/ripgrep"

  # score_cli hits runFreshOnly's registry pre-check and bounces to get_scorecard
  curl -fsS -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"score_cli","arguments":{"slug":"ripgrep"}}}' \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/mcp \
    | jq -r '.result.content[0].text' | jq '{audited, source, next_tool}'
  # expect: audited: false, source: "registry", next_tool: "get_scorecard"
  ```

  Both must return `source: "registry"`. Drift between the envelopes means the shared registry-hit branch in
  `src/worker/score/orchestrate.ts` regressed — block release and investigate the `lookupOnly` / `runFreshOnly` wrappers.

- [ ] **Live MCP audit via `score_cli` against a fresh non-registry binary.** Exercises the full DO path through the MCP
  surface and confirms the container's baked `anc` binary is compatible with the Worker's MCP-side invocation
  vocabulary. Pick a SECOND fresh binary distinct from the HTTP-smoke `${BINARY}` so both surfaces independently
  exercise their audit paths:

  ```bash
  MCP_BINARY=figlet   # rotate per release; must be in mcp-smoke's bin-producing allowlist
                      # (figlet, prettier, tsx, nodemon, npm-check-updates) and distinct from $BINARY
  grep -E "^- name: ${MCP_BINARY}$" registry.yaml && echo "FAIL: already in registry, pick another" || echo "ok"

  curl -fsS -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":5,\"method\":\"tools/call\",\"params\":{\"name\":\"score_cli\",\"arguments\":{\"install\":\"npm install -g ${MCP_BINARY}\"}}}" \
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/mcp \
    | jq -r '.result.content[0].text' | jq '{audited, source, has_scorecard: (.scorecard != null), anc_version, error}'
  ```

  Green outcome (all must hold):

- `audited: true`, `has_scorecard: true`, `source: "fresh-audit"`
- `anc_version` populated
- no `error` field

  Red outcomes (block release):

- `error: "anc_audit_failed"`, `"chain_resolved_install_failed"`, `"timeout"` or `"incomplete_response_contract"`, or the
  text `sandbox binding unavailable` in place of JSON: same investigation paths as the HTTP smoke above.
  `anc_audit_failed` here means the container's baked `anc` does not understand the Worker's MCP-side invocation.
- JSON-RPC envelope at HTTP 200 with `error.code: -32099` (rate-limit breach) — `MCP_AUDIT_LIMITER` is misconfigured on
  the staging wrangler env (binding should grant 5 / 60s) OR the per-IP KV-backed hourly ceiling regressed. Inspect
  `wrangler.jsonc env.staging.ratelimits[]` and the staging KV `mcp_audit_hourly:*` keys.
- JSON-RPC envelope at HTTP 200 with `error.code: -32603` or similar — orchestrator wiring regression on the deployed
  staging Worker. Inspect `src/worker/score/orchestrate.ts` and the latest staging deploy.

### Distribution and asset serving

Surfaces that don't fail unit tests but break the user experience.

Driven by `scripts/release/preflight.sh dist`.

- [ ] **Skill record and archive serve the built package.** If anything under `skill/agent-native-cli/` changed in this
  release:

  ```bash
  curl -fSs -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/skill.json | jq '.version, .source.digest'
  ```

  The version must equal `skill/agent-native-cli/VERSION`, and the archive at the record's `source.url` path must hash
  to `source.digest`. Mismatch means the asset cache is stale; purge via the cache-purge API (see
  [`RELEASES.md` § Skill releases](./RELEASES.md#skill-releases) step 4).
- [ ] **Staging Worker carries `X-Robots-Tag: noindex`.** Prevents the staging clone from being indexed. Verify on any
  page:

  ```bash
  curl -sSI -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}" \
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}" \
    https://agentnative-site-staging.brettdavies.workers.dev/ | grep -i x-robots-tag
  # x-robots-tag: noindex
  ```

  If absent on staging, the staging-host guard in `src/worker/headers.ts` regressed.

### Live e2e suites (mandatory)

Driven by `scripts/release/preflight.sh e2e`.

These four projects are the only coverage of the browser flow, the negotiated markdown and HTML surfaces, the MCP
transport as a client drives it, and the skip-Worker edge cache classes. `wrangler dev` cannot produce a skip-Worker
HIT, so `edge-hit` has no local equivalent and the gate SKIPs in local mode; run it in staging mode.

- [ ] The release commit is deployed to staging (step 7 of the overlay recipe) and `wrangler containers list` shows
  `STATE = ready`. Until then these gates describe `dev`, not the release.
- [ ] That deploy was dispatched with `--ref <release branch>`, not with `-f ref=<sha>` alone. The input selects the
  code; the dispatch ref selects the workflow, and the default branch's `deploy.yml` running against the release's build
  fails any post-deploy smoke the release itself changed. A green `Deploy to staging` step under a red job is this: the
  Worker published and a stale smoke rejected it.
- [ ] `staging-mcp`, `edge-hit`, `web-audit`, and `web-audit-webkit` all pass, with a non-zero test count for each.
- [ ] `scripts/og/setup.sh staging --check` passes before the smoke runs: the `og-rendered-staging` queue exists, the
  render Worker holds `CONTEXT_DEV_API_KEY`, the site Worker does not, and `OG_VIDEO_ENABLED` is set.
- [ ] The `og-cards smoke` sub-gate passes with three tests. `scripts/og/smoke.sh` deploys the `anc-og-fixtures` Worker
  on three fresh `og-<kind>-<run>.anc.dev` custom domains, audits each over MCP, and follows the scorecard's `og:image`.
  Each card must come back a 1200x630 immutable PNG with `x-anc-card` `drawn` or `stored` (`stored` when the audit's
  render job wins the race), and the same bytes on a second request. `x-anc-card-logo` must name the tier the fixture
  forces: `homepage` for the 512px icon, `brand` for the 32px favicon and for the data URI that does not decode. A
  `tile` there means the brand lookup returned nothing: check the render Worker's `CONTEXT_DEV_API_KEY` secret first.
  The page must then name its clip in `og:video` within 60 seconds, and the clip must come back as `video/mp4` with an
  `ftyp` box, a 1200x630 track, a `206` for `Range: bytes=-1000` with the matching `Content-Range`, and the same bytes
  twice. Each test prints one result line: host, logo tier, `x-anc-card`, seconds from the audit to `og:video`, the
  range result, and the clip URL. When the clip does not appear, the failure names the `x-anc-clip` value from an
  uncached `?v=` fetch and the next command, per the table below. The script deletes the fixture Worker and its domains
  on exit. If it is killed first, run `bun x wrangler delete --config tests/e2e/og-cards-fixture/wrangler.jsonc --force`.

#### og:video reason codes

`scripts/og/setup.sh` and `scripts/og/status.sh` print one of these reasons, prose by default and one JSON object with
`--json` (`{reason, exit_code, message, value, next_step: {action, command, docs}}`), and exit with its code. A
scorecard page's `x-anc-clip` header maps to the reasons that name it; the og-cards smoke names the same cause and
command when a clip does not appear (`tests/e2e/og-clip-causes.ts`). In a command, `<env>` is `staging` or `production`,
`<base>` the site, `<target>` the scorecard, `<run>` the `x-anc-clip-run` id, and `<render-worker>` / `<site-worker>`
that environment's Worker. `scripts/og/status.sh <base> <target>` prints all of it for one scorecard.

| Reason | Exit | `x-anc-clip` | Cause | Next command |
| --- | --- | --- | --- | --- |
| `ok` | 0 | `present` | The clip exists and the page names it; for `setup.sh`, the queue, the key and the switch are in place. | `scripts/og/status.sh <base> <target>` |
| `usage` | 2 | | An argument is missing, unknown or malformed, and the script stopped before any work; the message names it. | `scripts/og/setup.sh --help` or `scripts/og/status.sh --help` |
| `queue-missing` | 10 | | The environment's `og-rendered` queue does not exist. | `scripts/og/setup.sh <env>` |
| `render-worker-missing` | 11 | | The render Worker is not deployed, so its secret steps are pending; deploy it, then rerun `setup.sh`. | `gh workflow run deploy.yml --ref <branch> -f ref=<branch> -f environment=<env>` |
| `secret-missing` | 12 | | `CONTEXT_DEV_API_KEY` is not set on the render Worker. | `scripts/og/setup.sh <env>` |
| `site-secret-present` | 13 | | The site Worker still holds `CONTEXT_DEV_API_KEY`. | `scripts/og/setup.sh <env>` |
| `switch-off` | 14 | `off` | `OG_VIDEO_ENABLED` is not set on the site Worker, so no render is asked for; `setup.sh` prints the flip command. | `scripts/og/setup.sh <env> --check` |
| `clip-missing` | 20 | `none` | No render was asked for the current card, or its job ended without a stored clip. | `bunx wrangler tail <site-worker> --format json --search score.og` |
| `clip-rendering` | 21 | `queued`, `rendering` | The RenderJob is waiting for its alarm, or drawing or encoding the clip. | `bunx wrangler tail <render-worker> --format json --search <run>` |
| `clip-failed` | 22 | `failed` | The RenderJob failed its last retry; its `og.render` records carry the error and the binding code. | `bunx wrangler tail <render-worker> --format json --search <run>` |
| `card-fallback` | 23 | | The render Worker could not draw the card, and the site served its default card. | `bunx wrangler tail <site-worker> --format json --search fallback` |
| `clip-unknown` | 24 | `unknown` | The RenderJob did not answer the page's status call within 250 ms, as happens while it draws frames; the next fetch asks again. | `scripts/og/status.sh <base> <target>` |
| `wrangler-failed` | 30 | | wrangler could not list queues or secrets: it is not logged in, or lacks Queues or Workers access. | `bunx wrangler whoami` |

**A zero count is a failure, not a pass.** Playwright refuses an entire project on a configuration error — a duplicate
test title is the one that has actually happened — and reports it as a non-zero exit with no failing test. The gate
reads the counts for that reason; if you run `bun x playwright test` by hand instead, check that tests actually ran.

**Read a failure as a stale test before reading it as a product defect, and then prove which.** Every one of these
projects consumes a wire contract, so a release that renames a request key or moves a response field breaks the suite
that asserts the old shape. Trace each failure to the source: the 2026-09-15 unified-funnel release had five stale
consumers across the gates and the specs, and no product defect behind any of them.

### PR changelog sections

Driven by `scripts/release/preflight.sh changelog-sections`.

- [ ] **Every PR this release carries answers its `## Changelog` section.** The gate runs
  `scripts/generate-changelog.py --audit-sections`, which lists each PR whose entry would fall back to its title because
  its body never offered the section, and fails while any does. Fill the section in the PR body on GitHub (it stays
  editable after merge), or leave the heading standing with no bullets when the PR ships nothing user-facing, then
  rerun.

### Release mechanics sanity

These items duplicate steps from `RELEASES.md` deliberately: easy to skip, expensive to recover from. Confirm
explicitly.

Driven by `scripts/release/preflight.sh mechanics`. Expected to surface as a real signal only on a `release/v<version>`
branch (where the diff vs `origin/main` is the release); running on the integration `dev` branch will correctly report
guarded planning paths as leaked.

- [ ] **Leak check before pushing the release branch.** No guarded path may surface in the diff vs `origin/main` (these
  paths are `dev`-direct per the branching rule):

  ```bash
  # Resolved from .github/workflows/guard-main-docs.yml, so it cannot drift from
  # what CI enforces. Never restate the pattern inline. An empty pattern matches
  # every path, so each check that reads GUARDED stops on `: "${GUARDED:?}"` when
  # it is empty.
  GUARDED="$(scripts/release/guarded-paths.sh)"

  : "${GUARDED:?}" && git diff origin/main..HEAD --name-only \
    | grep -E "$GUARDED" \
    && echo "LEAKED: reset and redo" || echo "(clean)"
  ```

- [ ] **Every doc this release adds to `main` is meant to ship.** The leak check screens against the registered set, so
  it cannot flag a category nobody registered yet. Enumerate the additions (anything under `docs/`, plus markdown
  anywhere, so a root-level glossary shows up) and read them:

  ```bash
  : "${GUARDED:?}" && git diff --no-renames origin/main..HEAD --diff-filter=A --name-only | grep -E '(^docs/|\.md$)' | grep -Ev "$GUARDED" || echo "(none unguarded)"
  ```

  An entry that should not ship needs both: registering in the workflow's `extra_paths`, and removing from the release
  branch.

- [ ] **Diff-B filtered by the guarded set.** Files the release branch lacks or changes against `<dev-sha>`, the commit
  its stamp names, excluding only the guarded set (not all of `docs/`, since `docs/runbooks/` ships to `main` and would
  hide a missed pick) and the release's own `CHANGELOG.md` section. The gate reads `<dev-sha>` from the stamp in
  `CHANGELOG.md`, not from `origin/dev`, which can move past it after the cut:

  ```bash
  git diff origin/main..HEAD --stat                                              # A: ship surface
  : "${GUARDED:?}" && git diff HEAD..<dev-sha> --name-only | grep -Ev "$GUARDED" \
    | grep -Ev '^CHANGELOG\.md$' || echo "(none)"                                  # B: no missed picks
  git diff origin/dev..origin/main --stat | tail -5                              # C: phantom-commits sanity
  ```

- [ ] **`CHANGELOG.md` top section names this release.** Its heading is `[<version>]`, the stamp of the `dev` commit the
  release was cut from, and the file has no `[Unreleased]` placeholder. The gate runs
  `scripts/release/site-version.sh --verify v<version>`, and fails a section that is already tagged or whose stamp does
  not match its commit on `origin/dev`.

- [ ] **Both site Workers hold `CLIENT_IP_HMAC_SECRET`.** A deploy onto a Worker without it fails closed: `POST /mcp`
  answers 500 and every fresh audit is refused. The gate lists each Worker's secret names, fails a Worker that lacks it,
  and skips when wrangler is not logged in. Set a missing one with a generated value, a different one on each Worker.
  `--env=` selects the top-level config, so `--name` is taken as written:

  ```bash
  openssl rand -hex 32 | bunx wrangler secret put CLIENT_IP_HMAC_SECRET --name agentnative-site --env=
  openssl rand -hex 32 | bunx wrangler secret put CLIENT_IP_HMAC_SECRET --name agentnative-site-staging --env=
  ```

- [ ] **og:video production setup is in place.** Run `scripts/og/setup.sh production --check`; it reads `ok` once
  og:video is live in production. Before the release that first ships og:video, run `scripts/og/setup.sh production`
  instead: the production deploy of the site Worker fails without the `og-rendered` queue it creates. That run reports
  `render-worker-missing` (exit 11), the expected result until the deploy publishes `anc-og-render`; its remaining
  steps run after the deploy, in [`RELEASES-POSTFLIGHT.md`](./RELEASES-POSTFLIGHT.md).

- [ ] **PR body scrubbed via `/unslop`.** Author in `/tmp/`, run Vale + LanguageTool + `/unslop`, submit via
  `--body-file`. Never inline `--body` / `-m` / heredoc (the `heredoc-pr-guard.sh` PreToolUse hook will reject it). Full
  procedure: [`RELEASES.md` § Prose scrubbing](./RELEASES.md#prose-scrubbing).
- [ ] **No em-dashes in the PR body.** Strip `—` before submission. Use colons, periods, or parentheses.

After the `release/*` PR merges to `main` and the production deploy fires, the checklist continues in
[`RELEASES-POSTFLIGHT.md`](./RELEASES-POSTFLIGHT.md).

## Related docs

- [`RELEASES-POSTFLIGHT.md`][postflight]: post-merge verification (runs AFTER this one).
- [`RELEASES.md`][releases]: operational runbook for the full release lifecycle.
- [`RELEASES-RATIONALE.md`][rationale]: release-flow rationale (branching model, soak-then-promote, CI smoke scope).
- [sandbox-image-anc-cli-rename-coordination][sandbox-rename]: the rename-class failure mode this checklist gates
  against.
- [cloudflare-container-rollout-readiness-before-smoke][rollout]: the rollout-readiness discipline that gates the
  live-DO smoke.
- [live-scoring-monitoring][monitoring]: operator telemetry, error-tier breakdown, kill-switch flip.

[postflight]: ./RELEASES-POSTFLIGHT.md
[releases]: ./RELEASES.md
[rationale]: ./RELEASES-RATIONALE.md
[sandbox-rename]: ./docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md
[rollout]: ./docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md
[monitoring]: ./docs/runbooks/live-scoring-monitoring.md
