# Post-deploy verification: `agentnative-site`

Operational post-flight checklist. Runs **after a deploy lands**, against either the staging Worker or the production
custom domain. Two environments to verify per release cycle:

- **staging** (`agentnative-site-staging.brettdavies.workers.dev`). Deploys on every push to `dev` per
  `.github/workflows/deploy.yml`. Run `--env staging` once dev is at the soak state for the release.
- **prod** (`anc.dev`). Deploys on every `release/v<version>` → `main` merge per
  [`RELEASES.md` § Releasing dev to main](./RELEASES.md#releasing-dev-to-main). Run `--env prod` after the merge fires
  `deploy.yml` at main.

Same gates run against both environments. Differences the script handles transparently:

- URL: staging Worker (workers.dev) vs `anc.dev` custom domain.
- Branch the deploy gate watches: `dev` (staging deploy) vs `main` (prod deploy).
- Container app name: `agentnative-site-staging-sandbox` vs `agentnative-site-sandbox`.
- Auth: staging is gated by CF Access (service token from `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` when both
  are exported, otherwise auto-staged from 1Password); prod is unauthenticated. Exported, the two variables make the
  script restart without them in its environment, with one notice line on stderr, so no child it starts can read them.
- Backport: the `main → dev` backport concept applies only to prod (the release branch can land edits on `main` that did
  not round-trip to `dev`); staging deploys from `dev` directly so the gate SKIPs there.

Companion to [`RELEASES-PREFLIGHT.md`](./RELEASES-PREFLIGHT.md), which gates the release-branch cut. Both docs follow
the same go/no-go shape: every box is explicit, an unchecked or red item motivates a hotfix.

## Quick start: run the automated gates

```bash
# After a dev push, verify staging
scripts/release/postflight.sh --env staging all

# After a release/* → main merge, verify prod
scripts/release/postflight.sh --env prod all
# (--env prod is the default; the flag is optional in this case)
```

The script (`scripts/release/postflight.sh`) covers the automatable post-deploy gates: `deploy.yml` conclusion,
container app readiness, front-page and leaderboard renders, the registry-fast-path `/api/score` smoke, the live MCP
suite via `scripts/release/mcp-smoke.sh`, the cache-purge confirmation for the skill package, and the prod-only
`main → dev` backport signal.

The production live-DO smoke against a non-registry binary requires a browser. The real Turnstile site key + secret gate
the JSON path until the service-token bypass ships per the plan at
[`docs/plans/2026-06-01-003-feat-production-live-do-smoke-bypass-plan.md`](./docs/plans/2026-06-01-003-feat-production-live-do-smoke-bypass-plan.md).
The script reports that gate as a SKIP with the manual recipe; the gate body in this doc carries the steps.

Sub-commands let you re-run one verification in isolation. Each is parameterized on `--env`:

| Sub-command | What it checks                                                                                                                                       | Source of truth                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `deploy`    | `deploy.yml` on the env's branch (`dev` for staging, `main` for prod): conclusion=success                                                            | `gh run view`                          |
| `container` | Env container app (`agentnative-site[-staging]-sandbox`) state is `ready`                                                                            | `bunx wrangler containers list`        |
| `pages`     | `<env-url>/`, `/scorecards`, `/api/score` registry-hit, and `/api/web-audit/version` all return expected                                             | `curl`                                 |
| `retired`   | Retired paths answer 404 with no redirect, and the published inbound links 301 to a pinned destination; run after the zone purge                     | `curl`                                 |
| `sitemap`   | Every `<loc>` in `<env-url>/sitemap.xml` returns 200                                                                                                 | `curl`                                 |
| `mcp`       | `<env-url>/mcp` initialize + `tools/list` + registry-tier symmetry + live audit against `$MCP_BINARY`                                                | `scripts/release/mcp-smoke.sh`         |
| `purge`     | `<env-url>/skill.json` version matches `skill/agent-native-cli/VERSION`; archive hashes to `source.digest`; index entry and pointer equal the record | `curl`                                 |
| `backport`  | `--release-slug`'s backport on `dev`, by its `chore(release):` subject (prod only; SKIPs on staging)                                                 | `git log`, `gh pr list`                |
| `all`       | Every above (live-DO smoke is documented manually below)                                                                                             |                                        |

Flags:

- `--env staging|prod` — target environment (default: `prod`)
- `--repo OWNER/REPO` — override the auto-detected nameWithOwner
- `--release-slug <slug>`: the release the backport gate looks for; pass the release tag (`v<version>`) to match the
  backport `scripts/sync-dev-after-release.sh` writes (default: the tag the newest `release/v<version>` branch merged
  into `main` names)
- `--mcp-binary <binary>` — override the live-audit binary (default: `${MCP_BINARY:-figlet}`)
- `--staging-url <url>` — override the staging Worker URL (default: `STAGING_URL_DEFAULT` in
  `scripts/release/release.env`)
- `--prod-url <url>` — override the prod URL (default: `PROD_URL_DEFAULT` in `scripts/release/release.env`)

## Checklist

### Deploy

Driven by `scripts/release/postflight.sh --env <staging|prod> deploy` and `scripts/release/postflight.sh --env
<staging|prod> container`.

- [ ] **Last-good identifier recorded.** Before the release merges, note the production deployment id a rollback needs
  somewhere reachable under incident pressure, so a rollback is a single command:

  ```bash
  bun x wrangler deployments list | head -20          # current production deployment id
  ```

  The container image tag `containers[0].image` points at is part of the same record: `wrangler rollback` keeps
  serving only while that tag stays in the registry. Commands:
  [`RELEASES.md` § Rollback](./RELEASES.md#rollback).
- [ ] **Rollback path confirmed.** If this release is bad, `bun x wrangler rollback` re-points production at the
  last-good deployment first; then land a `fix` or `revert` through the normal `dev` to `release/*` to `main` flow so
  `main` reconverges with what is live. A release that applied a DO migration cannot roll back across it (see
  [`RELEASES-RATIONALE.md` § DO migrations are one-way walls](./RELEASES-RATIONALE.md#do-migrations-are-one-way-walls)).

- [ ] **Env deploy green end-to-end.** The deploy gate watches `deploy.yml` on `dev` (staging) or `main` (prod). For the
  release flow, the `release/v<version> → main` PR merge triggers the prod run. Watch with
  `gh run watch <run-id> --exit-status`, then verify explicitly per `~/.claude/ci-watch-prompt.sh`:

  ```bash
  gh pr view <num> --json statusCheckRollup,mergeStateStatus \
    --jq '{merge: .mergeStateStatus, checks: [.statusCheckRollup[] | {name, conclusion}]}'
  ```

  Every conclusion must be `SUCCESS`. The watcher exit code alone is not authoritative (a completed watcher is not a
  green watcher).

- [ ] **Env container app reaches `ready`.** If the deploy advanced the env's container pin (`containers[0].image` for
  prod, `env.staging.containers[0].image` for staging), the container app rolls asynchronously after deploy. Wait for
  `ready` before smoking the live path:

  ```bash
  # staging
  bunx wrangler containers list | grep agentnative-site-staging-sandbox
  # prod
  bunx wrangler containers list | grep -E 'agentnative-site-sandbox(\s|$)' | grep -v staging
  # STATE must read `ready`, not `provisioning`
  ```

  Loop until `ready` or escalate after ~5 minutes. A smoke during `provisioning` lands on warm OLD-image instances.

### Distribution surface

Driven by `scripts/release/postflight.sh --env <staging|prod> pages` and `scripts/release/postflight.sh --env
<staging|prod> purge`. For staging, the orchestrator auto-stages CF Access service-token headers from 1Password so the
manual recipe below skips the headers; for prod the recipe runs unauthenticated.

- [ ] **Env front page + leaderboard + registry-hit `/api/score` render.** Smoke against the env URL. Substitute the
  staging Worker URL or the prod custom domain as appropriate:

  ```bash
  ENV_URL=https://anc.dev   # or https://agentnative-site-staging.brettdavies.workers.dev for staging
  # When staging, also: -H "CF-Access-Client-Id: $CFID" -H "CF-Access-Client-Secret: $CFSEC" (from 1Password)
  # and, for the version smoke, which reads no flags: export CF_ACCESS_CLIENT_ID="$CFID" CF_ACCESS_CLIENT_SECRET="$CFSEC"

  # Accept: text/html is required — curl's default Accept negotiates markdown on
  # extensionless URLs (same as the scripted gate_pages() in postflight.sh). Each
  # body is captured first: with pipefail set, `curl | grep -q` fails on a healthy page.
  home=$(curl -fSs -H 'Accept: text/html' "${ENV_URL}/") && grep -q 'hero__title' <<<"$home" && echo "home: ok"
  board=$(curl -fSs -H 'Accept: text/html' "${ENV_URL}/scorecards") && grep -q 'lrow' <<<"$board" && echo "leaderboard: ok"
  curl -fSs "${ENV_URL}/api/score" -X POST \
    -H 'Content-Type: application/json' \
    -d '{"target":"ripgrep","turnstile_token":"x"}' \
    | jq '.kind, .tier, .anc_version, .spec_version'
  # expect: "cli", "registry", <anc_version>, <spec_version>
  scripts/smoke-web-audit-version.sh "$ENV_URL"
  # expect: PASS and the signal's four fields
  ```

  All four must succeed. The registry-hit `/api/score` POST confirms the read tier composes `lookupOnly`'s curated
  branch correctly through the env's bindings.

- [ ] **Cache-purge after deploys that change the skill package.** Cloudflare's edge cache holds the five mutable skill
  URLs (`/skill`, `/skill.json`, `/skill.md`, `/.well-known/agent-skills/index.json`, and the version pointer) for the
  configured TTL; a manual purge brings the new version live immediately (the list and token in
  [`RELEASES.md` § Skill releases](./RELEASES.md#skill-releases) step 4). The `purge` gate then checks that the served
  record's version equals `skill/agent-native-cli/VERSION` at HEAD, the archive at `source.url` hashes to
  `source.digest` with no `Content-Encoding`, the index entry equals the record, and the pointer equals the version. A
  record the gate cannot read fails it:

  ```bash
  scripts/release/postflight.sh --env prod purge
  ```

- [ ] **og:video is enabled in production (manual, prod only).** Run on the release that first ships og:video, after its
  production deploy has published the render Worker, in this order:

  ```bash
  scripts/og/setup.sh production           # sets the render Worker's key, deletes the site's copy; reports switch-off
  printf true | bunx wrangler secret put OG_VIDEO_ENABLED --name agentnative-site
  curl -sSf -X POST -H "x-web-rescore-secret: $WEB_RESCORE_SECRET" https://anc.dev/api/og-curated-pass | jq -e .enabled
  scripts/og/setup.sh production --check   # must read ok
  ```

  The curated pass that ran with the deploy did so while the switch was off and asked for nothing, so the manual pass
  renders the curated clips now instead of at Sunday's cron. It answers 200 with `{enabled, requested, fresh, skipped}`,
  where `requested` counts the cards it asked for. `jq -e` fails the step unless `enabled` is `true`: a running isolate
  that has not picked up the new switch yet answers `enabled: false` and asks for nothing, and a rerun a few seconds later
  reaches the new one. `WEB_RESCORE_SECRET` is in the 1Password item
  `CF Worker Secret - WEB_RESCORE_SECRET (agentnative-site)`. Allow a few minutes for the clips before the playback
  check below.

- [ ] **og:video plays in iMessage and Discord (manual, prod only).** Run on the release that ships og:video and on any
  release that bumps `SCORE_OG_TEMPLATE`. Staging sits behind Cloudflare Access, so neither app's link crawler can fetch
  a staging scorecard. First confirm each page names its clip, then share one website scorecard and one CLI scorecard
  from anc.dev in an iMessage thread and in a Discord channel:

  ```bash
  scripts/og/status.sh https://anc.dev anc.dev    # must read og:video=named
  scripts/og/status.sh https://anc.dev ripgrep    # must read og:video=named
  # share https://anc.dev/score/anc.dev and https://anc.dev/score/ripgrep
  ```

  iMessage must play the clip in the link preview on its own; Discord must show the card and play the clip on click.
  `scripts/release/postflight.sh` does not drive this check.

### Live HTTP `/api/score` path (prod only)

**Prod only.** Staging uses CF's always-pass test Turnstile pair, so the staging live-DO smoke is already covered by
`scripts/release/preflight.sh do-smoke` against the staging deploy. Prod binds the real Turnstile site key + secret, so
the scripted recipe cannot satisfy this gate; NOT driven by `scripts/release/postflight.sh all`, which reports it as a
SKIP with a pointer to the manual recipe below. See the deferred-bypass plan at
[`docs/plans/2026-06-01-003-feat-production-live-do-smoke-bypass-plan.md`](./docs/plans/2026-06-01-003-feat-production-live-do-smoke-bypass-plan.md).

- [ ] **Production live-DO smoke against a non-registry binary.** Production binds the real Turnstile site key + secret
  (staging uses Cloudflare's always-pass test pair), so the staging-style curl recipe with `turnstile_token:"x"` returns
  `turnstile_failed` against `anc.dev`. Pick one of two paths:

- **Manual (operator-only path).** Open `https://anc.dev/` in a browser, paste the same fresh non-registry binary picked
  for staging into the form (e.g., `npm install -g cowsay`), submit, watch the live run complete, then visit the
  resulting `/score/<binary>` page and confirm the four scorecard sections render (`scorecard-audits`, `scorecard-meta`,
  `scorecard-embed`, `scorecard-cta`).
- **Service-token (CI / scripted path).** Once the service-token bypass lands per the plan at
  [`docs/plans/2026-06-01-003-feat-production-live-do-smoke-bypass-plan.md`](./docs/plans/2026-06-01-003-feat-production-live-do-smoke-bypass-plan.md),
  re-use the staging smoke recipe with an added `X-Anc-Smoke-Token: ${SMOKE_SERVICE_TOKEN}` header. The bypass skips
  Turnstile only; rate-limit + kill-switch stay enforced; bypassed runs emit a distinct telemetry tag
  (`freshness: "live-smoke"`) so they stay separable from user traffic in Analytics Engine.

  Either path satisfies the box. Until the bypass ships, the manual browser path is the only option;
  `scripts/release/postflight.sh all` reports this gate as a SKIP with the manual recipe.

### Live MCP surface (mandatory)

The deployed counterpart to PREFLIGHT's
[Live MCP surface against `wrangler dev --local`](./RELEASES-PREFLIGHT.md#live-mcp-surface-mandatory). What this section
catches and the preflight could not: deploy-side rate-limiter bindings (`MCP_LIMITER` 60/60s, `MCP_AUDIT_LIMITER` 5/60s
burst + 5/60min per-IP KV ceiling), binding drift between `wrangler.jsonc` and the live Worker, and either secret kill
switch (`MCP_ENABLED`, `MCP_LIVE_SCORING_ENABLED`) left off in the target environment. Those two are
`wrangler secret put` values that appear in no wrangler block, and an unset secret reads as off, so absence fails
closed. `score_cli` answers a stored scorecard with live scoring off, so `MCP_LIVE_SCORING_ENABLED` left off shows only
where the smoke needs a fresh audit: a binary with no stored scorecard, or staging's `bypass_cache` sub-gate. The
committed var `MCP_LEGACY_ENABLED` is the other shape: it rides the deploy, so drift there is a `wrangler.jsonc`
question, not a secret one. Shapes and flip verbs:
[`RELEASES.md` § Bindings added by the MCP endpoint](./RELEASES.md#bindings-added-by-the-mcp-endpoint).

Runs against both envs:

- Staging (`https://agentnative-site-staging.brettdavies.workers.dev/mcp`) — gated by CF Access. The orchestrator
  auto-stages the service token from 1Password and hands it to `scripts/release/mcp-smoke.sh` on a pipe. Run on its
  own, the smoke takes `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` from the environment, restarting itself to
  move them onto a pipe, and attaches them to every curl invocation.
- Prod (`https://anc.dev/mcp`) — unauthenticated (no CF Access on the custom domain).

Driven by `scripts/release/postflight.sh --env <staging|prod> mcp`, which delegates to `scripts/release/mcp-smoke.sh
<env-url>`. The same script is invoked from preflight against `http://localhost:8787` or the staging URL. Differences
between callers: the base URL, the env-driven auth headers when `--env staging`, and `--full-cache-coverage`. The smoke
passes `--full-cache-coverage` against staging (both preflight `--env staging` and postflight `--env staging`) and
against local (preflight `--env local`); it does NOT pass it against prod. With the flag set, the live-audit gate runs
as two sub-gates: cache-miss via `bypass_cache: true` (asserts `source=fresh-audit`) followed by cache-hit on the same
binary without bypass (asserts `source=live-cache`). Both paths must produce their expected outcome. Without the flag
(prod), the gate runs once and accepts either outcome.

- [ ] **Production `/mcp` dual-stack smoke passes checks 1–7.** Prefer the scripted suite:

  ```bash
  scripts/release/mcp-smoke.sh https://anc.dev
  ```

  Manual spot-checks when triaging a single gate:

  ```bash
  # Legacy initialize — client 2025-06-18; instructions mention server revision 2026-07-28
  curl -fsSL -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"postflight","version":"1"}}}' \
    https://anc.dev/mcp \
    | jq '{server: .result.serverInfo.name, instructions: (.result.instructions | contains("2026-07-28"))}'
  # expect: server: "anc", instructions: true

  # Legacy tools/list — 13 tools
  curl -fsSL -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
    https://anc.dev/mcp \
    | jq '.result.tools | length'
  # expect: 13

  META='"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"postflight","version":"1"},"io.modelcontextprotocol/clientCapabilities":{}}'
  curl -fsSL -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/list' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"tools/list\",\"params\":{${META}}}" \
    https://anc.dev/mcp \
    | jq '{count: (.result.tools | length), ttlMs: .result.ttlMs, cacheScope: .result.cacheScope}'
  # expect: count: 13, ttlMs: 300000, cacheScope: "public"
  ```

  A 503 / kill-switch envelope means the production `MCP_ENABLED` secret is unset or not `"true"`. Fix it with
  `wrangler secret put MCP_ENABLED` and no `--env` flag, because production is the top-level config and there is no
  `env.production` block; the value takes effect on the next request to a fresh isolate, with no redeploy. A non-13 tool
  count is a tool-wiring regression that escaped preflight — block and roll back if it cannot be hotfixed quickly.

- [ ] **Symmetry contract: registry tier returns matching envelopes from both scorecard tools.** Same shape as
  preflight, against prod. Confirms the orchestrator's curated-registry branch composes through the prod bindings
  (preflight validated the code path; this validates the live binding):

  ```bash
  curl -fsSL -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_scorecard","arguments":{"slug":"ripgrep"}}}' \
    https://anc.dev/mcp \
    | jq -r '.result.content[0].text' | jq '{source, scorecard_url}'
  # expect: source: "registry", scorecard_url: "https://anc.dev/score/ripgrep"

  curl -fsSL -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"score_cli","arguments":{"slug":"ripgrep"}}}' \
    https://anc.dev/mcp \
    | jq -r '.result.content[0].text' | jq '{audited, source, next_tool}'
  # expect: audited: false, source: "registry", next_tool: "get_scorecard"
  ```

  Drift between the envelopes means the shared registry-hit branch regressed under prod bindings (e.g., `SCORE_CACHE` R2
  binding misconfigured at top-level wrangler env) — block and investigate.

- [ ] **Live MCP audit via `score_cli` against a fresh non-registry binary.** Exercises the full DO path through the
  prod-side MCP surface AND the `MCP_AUDIT_LIMITER` binding. Consumes one unit of the 5/hour audit budget for the
  caller's IP. Re-use `MCP_BINARY` from preflight; must be in `mcp-smoke.sh`'s bin-producing allowlist (`figlet`,
  `prettier`, `tsx`, `nodemon`, `npm-check-updates`):

  ```bash
  MCP_BINARY=figlet
  grep -E "^- name: ${MCP_BINARY}$" registry.yaml && echo "FAIL: already in registry, pick another" || echo "ok"

  curl -fsSL -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":5,\"method\":\"tools/call\",\"params\":{\"name\":\"score_cli\",\"arguments\":{\"install\":\"npm install -g ${MCP_BINARY}\"}}}" \
    https://anc.dev/mcp \
    | jq -r '.result.content[0].text' | jq '{audited, source, has_scorecard: (.scorecard != null), anc_version, error}'
  ```

  Green outcome:

- `audited: true`, `has_scorecard: true`, `source: "fresh-audit"`
- `anc_version` populated
- no `error` field

  Red outcomes (motivate hotfix or rollback):

- `error: "anc_audit_failed"`, `"chain_resolved_install_failed"`, `"timeout"` or `"incomplete_response_contract"`, or the
  text `sandbox binding unavailable` in place of JSON: investigate per the live-scoring runbook
  ([`docs/runbooks/live-scoring-monitoring.md`](./docs/runbooks/live-scoring-monitoring.md)).
- JSON-RPC envelope at HTTP 200 with `error.code: -32099` (rate-limit breach) — `MCP_AUDIT_LIMITER` is misconfigured at
  the top-level wrangler env (binding should grant 5 / 60s) OR the per-IP KV-backed hourly ceiling regressed. Inspect
  `wrangler.jsonc` `ratelimits[]` and the KV `mcp_audit_hourly:*` keys.

Run `scripts/release/postflight.sh mcp` to run all three MCP gates in sequence.

### Backport (prod only)

Driven by `scripts/release/postflight.sh --env prod backport`. The gate SKIPs on `--env staging` because staging deploys
directly from `dev` — there is no `main → dev` flow to verify.

- [ ] **Backport `main` → `dev`** via the **PR `scripts/sync-dev-after-release.sh v<version>` opens against `dev`.** The
  release branch lands edits on `main` that never round-trip to `dev` (the `CHANGELOG.md` section, RELEASES.md
  meta-edits). The script copies `CHANGELOG.md` from `main`, so the next release's overlay keeps it rather than deleting
  it as a `main`-only file, and adopts every other release-only edit whose `dev` copy still matches the previous `v*`
  tag. It writes no `package.json` version: the tag is the version. It lists the contested paths both branches changed
  since that tag and leaves them out; name the ones to take with `--only PATH`, or take them all with
  `--include-contested`. It then opens a PR titled `chore(release): sync dev after v<version>`; merge it once CI is
  green. That keeps the next release's preflight diff-B quiet, so a real missed change stands out instead of hiding in
  expected divergence noise. Never merge `main` into `dev` or push to `dev` directly (see
  [`RELEASES.md` § After merge](./RELEASES.md#after-merge-tag-then-sync-dev-with-the-release)).

  The gate (`scripts/release/postflight.sh --env prod --release-slug v<version> backport`) reads the backport's
  subject, not the files it moved, since "which files" varies release-to-release. It passes on
  `chore(release): sync dev after v<version>` or `chore(release): backport v<version> artifacts to dev`, found in
  `origin/dev`'s first-parent history or among merged `dev` PR titles. A title that only mentions the version does not
  count.

## Related docs

- [`RELEASES-PREFLIGHT.md`][preflight]: pre-cut go/no-go checklist (runs BEFORE this one).
- [`RELEASES.md`][releases]: operational runbook for the full release lifecycle.
- [`RELEASES-RATIONALE.md`][rationale]: release-flow rationale (branching model, soak-then-promote, CI smoke scope).
- [sandbox-image-anc-cli-rename-coordination][sandbox-rename]: the rename-class failure mode the live-DO smoke catches.
- [cloudflare-container-rollout-readiness-before-smoke][rollout]: the rollout-readiness discipline that gates the
  live-DO smoke.
- [live-scoring-monitoring][monitoring]: operator telemetry, error-tier breakdown, kill-switch flip.

[preflight]: ./RELEASES-PREFLIGHT.md
[releases]: ./RELEASES.md
[rationale]: ./RELEASES-RATIONALE.md
[sandbox-rename]: ./docs/solutions/integration-issues/sandbox-image-anc-cli-rename-coordination-2026-06-01.md
[rollout]: ./docs/solutions/workflow-issues/cloudflare-container-rollout-readiness-before-smoke.md
[monitoring]: ./docs/runbooks/live-scoring-monitoring.md
