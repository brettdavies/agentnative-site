#!/usr/bin/env bash
# canonical: repo-owned (the site's own gates: deploy, container, pages, retired, sitemap, mcp, purge, backport)
# Verify a freshly-deployed environment (staging OR prod) landed cleanly.
#
# Usage:
#   scripts/release/postflight.sh [--env staging|prod] <subcommand>
#
# Two environments to verify per release cycle:
#   - staging: deploys on every push to `dev` (per `.github/workflows/deploy.yml`).
#     Run `--env staging` once dev is at the soak state for the release.
#   - prod: deploys on every release/v<version> -> main merge. Run
#     `--env prod` after the merge fires deploy.yml at main.
#
# Same suite of gates against both environments. Differences the script handles
# transparently:
#   - URL: staging Worker (workers.dev) vs anc.dev custom domain.
#   - Branch the deploy gate watches: dev (staging deploy) vs main (prod deploy).
#   - Container app name: agentnative-site-staging-sandbox vs agentnative-site-sandbox.
#   - Auth: staging is gated by CF Access (service token read from 1Password);
#     prod is unauthenticated.
#   - Backport gate runs only against `--env prod` (the main -> dev backport
#     concept does not apply to staging, which deploys directly from dev).
#
# Subcommands:
#   deploy     deploy.yml on the env's branch (dev for staging, main for prod):
#              conclusion=success
#   container  Env container app state is `ready`
#   pages      `<env-url>/`, `/scorecards`, `/api/score` registry-hit,
#              `/api/web-audit/version` all return expected
#   retired    every path the funnel retired answers 404 with no redirect,
#              except the published inbound links, which 301 to a pinned
#              destination. Run after the zone purge, or a cached pre-cut
#              response answers first.
#   sitemap    every `<loc>` the sitemap advertises returns 200
#   mcp        Live MCP suite (transport + symmetry + live audit) via
#              scripts/release/mcp-smoke.sh against the env URL. Passes
#              --full-cache-coverage to mcp-smoke.sh against staging so the
#              live-audit gate runs as two sub-gates (cache-miss via
#              bypass_cache=true + cache-hit on the same binary); prod runs
#              accept either outcome (the bypass-gated path requires
#              MCP_CACHE_BYPASS_ALLOWED which is staging-only).
#   purge      The skill package after its cache purge: the served record's version equals
#              skill/agent-native-cli/VERSION at HEAD, the archive at its source.url hashes to its
#              source.digest with no Content-Encoding, the agent-skills index entry equals the
#              record, and the version pointer equals the version.
#   backport   The release's backport on dev: a commit in dev's first-parent history,
#              or a merged PR, whose subject is `chore(release): sync dev after <slug>`
#              or `chore(release): backport <slug> artifacts to dev` (prod only;
#              SKIPped on staging)
#   all        Run every above sequentially.
#
# The production live-DO smoke against a non-registry binary is NOT driven from
# this script. Production binds the real Turnstile site key + secret (staging
# uses CF's always-pass test pair), so the scripted /api/score recipe returns
# turnstile_failed against anc.dev. Manual browser path is the only option until
# the service-token bypass ships per docs/plans/2026-06-01-003-feat-production-
# live-do-smoke-bypass-plan.md. The doc carries the manual recipe.
#
# Flags:
#   --env staging|prod       Target environment (default: prod)
#   --repo OWNER/REPO        Override the auto-detected nameWithOwner
#   --release-slug <slug>    Override auto-detection for the backport gate
#                            (default: v<version> from the newest merged release/v<version> head)
#   --mcp-binary <binary>    Fresh non-registry binary for the live MCP audit
#                            (default: $MCP_BINARY env var or `figlet`)
#   --staging-url <url>      Staging URL (default: STAGING_URL_DEFAULT from release.env)
#   --prod-url <url>         Prod URL (default: PROD_URL_DEFAULT from release.env)
#
# Environment:
#   CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET
#                            Access service token for staging, read from 1Password when unset.
#                            Exported, they make the script restart without them in its
#                            environment, with one notice line on stderr, so no child can read
#                            them; the MCP smoke gets them on a pipe
#
# Exit codes:
#   0 = all gates passed (or skipped with reason)
#   1 = one or more gates failed
#   2 = setup error (missing required dependency, unauthenticated gh, etc.)
#
# Dependencies:
#   - gh, jaq, jq, curl, git on PATH
#   - bunx (for `wrangler containers list`)
#   - ~/.claude/skills/1password/scripts/read_field.sh (for staging CF Access token)

set -euo pipefail
# +x keeps the Access token out of a trace. +a keeps allexport from exporting it when
# this script assigns it.
{ set +ax; } 2>/dev/null

# A name the caller exports stays exported when assigned, and this one holds the token.
export -n ACCESS_HEADERS

# Shared output helpers, gate counters, dependency checks ------------------
#
# _lib.sh comes first, by parameter expansion rather than dirname, because sourcing
# it takes an exported Access service token out of this process's environment, and
# no child may start before that. delegate_to_subscript --with-access-token hands
# the token to the MCP smoke on a pipe.
RELEASE_DIR=${0%/*}
[[ "$RELEASE_DIR" != "$0" ]] || RELEASE_DIR=.
# shellcheck disable=SC2034  # read by _lib.sh
RELEASE_TAKES_ACCESS_TOKEN=1
# shellcheck disable=SC1091  # sibling _lib.sh, always vendored alongside
. "$RELEASE_DIR/_lib.sh"

# An older _lib.sh takes --with-access-token for the script to delegate to, runs
# nothing, and reports no failure, and one without take_access_token leaves the
# Access token in the environment.
declare -F take_access_token surface_reachable >/dev/null || {
  echo "scripts/release/_lib.sh is older than this script" >&2
  echo "fix: refresh it from github-repo-setup's templates/scripts/release/_lib.sh" >&2
  exit 2
}

REPO_ROOT="$(cd "$RELEASE_DIR/../.." && pwd)"
readonly REPO_ROOT
# CF Service Token - Staging CLI (agentnative-site)
readonly OP_ITEM_TOKEN="iuutxdlnh3ujmylvzmuflraeia"

. "$REPO_ROOT/scripts/release/skill-hash.sh"

# Argument parsing -----------------------------------------------------------

ENV="prod"
REPO=""
RELEASE_SLUG=""
MCP_BINARY="${MCP_BINARY:-figlet}"
STAGING_URL=""
PROD_URL=""
SUBCMD=""

# usage [CODE]: prints the header and exits CODE, 2 (a usage error) by default;
# --help passes 0.
usage() {
  print_usage_header
  exit "${1:-2}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)
      ENV="$2"
      shift 2
      ;;
    --repo)
      REPO="$2"
      shift 2
      ;;
    --release-slug)
      RELEASE_SLUG="$2"
      shift 2
      ;;
    --mcp-binary)
      MCP_BINARY="$2"
      shift 2
      ;;
    --staging-url)
      STAGING_URL="$2"
      shift 2
      ;;
    --prod-url)
      PROD_URL="$2"
      shift 2
      ;;
    -h | --help) usage 0 ;;
    deploy | container | pages | retired | sitemap | mcp | purge | backport | all)
      SUBCMD="$1"
      shift
      ;;
    *)
      echo "unknown arg: $1" >&2
      usage
      ;;
  esac
done

[[ -n "$SUBCMD" ]] || usage

# Env resolution -------------------------------------------------------------

case "$ENV" in
  staging)
    ENV_URL="${STAGING_URL:-${STAGING_URL_DEFAULT:-}}"
    ENV_BRANCH="dev"
    # Wrangler appends `-staging` to env-scoped container apps even when
    # `env.staging.name` is set in wrangler.jsonc, so the deployed container
    # name is `<worker>-sandbox-staging`, not `<worker>-sandbox`. The
    # wrangler.jsonc comment that claims otherwise is stale.
    ENV_CONTAINER="agentnative-site-staging-sandbox-staging"
    ENV_LABEL="staging"
    ENV_AUTH_NEEDED=1
    ;;
  prod)
    ENV_URL="${PROD_URL:-${PROD_URL_DEFAULT:-}}"
    ENV_BRANCH="main"
    ENV_CONTAINER="agentnative-site-sandbox"
    ENV_LABEL="prod"
    ENV_AUTH_NEEDED=0
    ;;
  *)
    echo "--env must be 'staging' or 'prod', got: $ENV" >&2
    exit 2
    ;;
esac
[[ -n "$ENV_URL" ]] || {
  echo "no $ENV URL: pass --${ENV}-url or set $(printf '%s' "$ENV" | tr '[:lower:]' '[:upper:]')_URL_DEFAULT in scripts/release/release.env" >&2
  exit 2
}

# Auth setup (staging only). Holds the CF Access service token, from the exported
# variables or 1Password, in ACCESS_HEADERS as curl config lines. ecurl hands those to
# curl through a process substitution, because an EXIT trap cannot clean up a file after
# a SIGKILL, and config lines never reach argv. mcp-smoke.sh gets the values on a pipe,
# from gate_mcp.

ACCESS_HEADERS=""
FETCH_BODY=$(mktemp)
trap 'rm -f "$FETCH_BODY"' EXIT

# A local preview sits behind no Access.
is_local_preview() {
  [[ "$ENV_URL" =~ ^http://(localhost|127\.0\.0\.1)(:[0-9]+)?(/|$) ]]
}

maybe_stage_cf_access() {
  if [[ "$ENV_AUTH_NEEDED" -ne 1 ]]; then
    # Values exported for staging must not reach a target behind no Access.
    unset CF_ACCESS_CLIENT_ID CF_ACCESS_CLIENT_SECRET
    return 0
  fi
  if [[ -z "${CF_ACCESS_CLIENT_ID:-}" || -z "${CF_ACCESS_CLIENT_SECRET:-}" ]]; then
    is_local_preview && return 0
    [[ -x "$OP_SKILL/read_field.sh" ]] || {
      echo "warn: 1Password skill not found at $OP_SKILL; staging gates that read the site through CF Access fail" >&2
      return 0
    }
    CF_ACCESS_CLIENT_ID=$("$OP_SKILL/read_field.sh" "$OP_ITEM_TOKEN" client_id 2>/dev/null) || return 0
    CF_ACCESS_CLIENT_SECRET=$("$OP_SKILL/read_field.sh" "$OP_ITEM_TOKEN" client_secret 2>/dev/null) || return 0
  fi
  [[ -n "$CF_ACCESS_CLIENT_ID" && -n "$CF_ACCESS_CLIENT_SECRET" ]] || return 0
  printf -v ACCESS_HEADERS 'header = "CF-Access-Client-Id: %s"\nheader = "CF-Access-Client-Secret: %s"\n' \
    "$CF_ACCESS_CLIENT_ID" "$CF_ACCESS_CLIENT_SECRET"
}

# The site leaves `anc-release-smoke/` requests out of its agent-resource counts. curl's own
# token stays first, because the Worker answers markdown to a `curl/` User-Agent. A failed
# read must not end the run here: each gate that needs curl reports a missing one itself.
read -r _ curl_version _ < <(curl -q --version 2>/dev/null) || true
SMOKE_UA="curl/${curl_version} anc-release-smoke/1.0"

# Curl wrapper that attaches CF Access headers when staging. -q comes first so curl reads
# no .curlrc, whose options can turn redirect following back on or print request headers.
# A caller's own -A replaces the User-Agent.
ecurl() {
  if [[ -n "$ACCESS_HEADERS" ]]; then
    curl -q -A "$SMOKE_UA" -K <(printf '%s' "$ACCESS_HEADERS") "$@"
  else
    curl -q -A "$SMOKE_UA" "$@"
  fi
}

# Common helpers ------------------------------------------------------------

# Without the token, staging answers with its Access login redirect, so every row would
# report the redirect rather than the missing token.
require_access() {
  if [[ "$ENV_AUTH_NEEDED" -eq 0 || -n "$ACCESS_HEADERS" ]] || is_local_preview; then
    return 0
  fi
  gate_fail "$ENV_URL $1" "no CF Access service token, exported or from 1Password (OP_SKILL=$OP_SKILL), so staging cannot be read"
  return 1
}

resolve_repo() {
  [[ -n "$REPO" ]] && {
    echo "$REPO"
    return
  }
  gh repo view --json nameWithOwner --jq .nameWithOwner 2>/dev/null \
    || {
      echo "could not resolve repo (pass --repo OWNER/REPO)" >&2
      exit 2
    }
}

resolve_release_slug() {
  if [[ -n "$RELEASE_SLUG" ]]; then
    echo "$RELEASE_SLUG"
    return
  fi
  local repo
  repo=$(resolve_repo)
  # The release branch is named release/v<version>, so the newest merged
  # release head names the tag the backport PR's title carries.
  gh pr list --repo "$repo" --base main --state merged --limit 10 \
    --json headRefName,mergedAt \
    --jq '[.[] | select(.headRefName | startswith("release/"))] | sort_by(.mergedAt) | .[-1] | .headRefName // empty' \
    2>/dev/null | sed 's|^release/||' || true
}

# Gate: deploy ---------------------------------------------------------------

gate_deploy() {
  header "$ENV_LABEL deploy (deploy.yml on $ENV_BRANCH push)"
  require_bin gh
  require_bin jaq
  local repo run
  repo=$(resolve_repo)

  run=$(gh run list --repo "$repo" --branch "$ENV_BRANCH" --workflow deploy.yml --limit 1 \
    --json databaseId,status,conclusion,event --jq '.[0]' 2>/dev/null || true)
  if [[ -z "$run" || "$run" == "null" ]]; then
    gate_skip "deploy.yml run on $ENV_BRANCH" "no run found (deploy may not have triggered yet)"
    return
  fi

  local status conclusion run_id event
  status=$(printf '%s' "$run" | jaq -r .status)
  conclusion=$(printf '%s' "$run" | jaq -r .conclusion)
  run_id=$(printf '%s' "$run" | jaq -r .databaseId)
  event=$(printf '%s' "$run" | jaq -r .event)

  if [[ "$status" != "completed" ]]; then
    gate_skip "deploy.yml run $run_id" "status=$status event=$event (still running)"
    return
  fi
  if [[ "$conclusion" == "success" ]]; then
    gate_pass "deploy.yml run $run_id (event=$event) on $ENV_BRANCH conclusion=success"
  else
    gate_fail "deploy.yml run $run_id (event=$event) on $ENV_BRANCH" \
      "conclusion=$conclusion (see gh run view $run_id --log-failed)"
  fi
}

# Gate: container ------------------------------------------------------------

gate_container() {
  header "$ENV_LABEL container app ready state ($ENV_CONTAINER)"
  if ! have_bin bunx; then
    gate_skip "container app state" "bunx not on PATH"
    return
  fi

  local row state
  # Match the exact container name with a trailing word boundary so a longer
  # name with the same prefix does not collide (e.g., agentnative-site-sandbox
  # would otherwise also match agentnative-site-sandbox-staging).
  row=$(bunx wrangler containers list 2>/dev/null \
    | grep -E "(^|[^[:alnum:]_-])${ENV_CONTAINER}([^[:alnum:]_-]|$)" \
    | head -1 || true)
  if [[ -z "$row" ]]; then
    gate_skip "$ENV_CONTAINER" "not visible in 'wrangler containers list'"
    return
  fi

  # Both `ready` and `active` are healthy steady states. `ready` is the
  # idle-instance steady state (prod's audit DO spins instances on demand);
  # `active` is the live-instances-handling-traffic steady state (staging
  # serves continuous test traffic so its instance pool stays warm).
  state=$(echo "$row" | awk '{for(i=1;i<=NF;i++) if($i ~ /^(ready|active|provisioning|stopped|error)$/) print $i}' | head -1)
  if [[ "$state" == "ready" || "$state" == "active" ]]; then
    gate_pass "$ENV_CONTAINER state=$state (safe to smoke live path)"
  elif [[ -n "$state" ]]; then
    gate_fail "$ENV_CONTAINER state" "state=$state (loop until ready/active)"
  else
    gate_skip "$ENV_CONTAINER state" "could not parse state from: $row"
  fi
}

# Gate: pages ----------------------------------------------------------------

# Fetches into FETCH_BODY with the given curl arguments, setting FETCH_STATUS (curl's
# exit), FETCH_CODE and FETCH_REDIRECT. To a file because curl truncates a file between
# retries; on stdout a failed attempt's bytes stay ahead of the next attempt's, so the
# marker from a dropped transfer would pass the row. --retry-max-time refuses a Retry-After
# over 30 s, which curl otherwise sleeps through; the site's own 30 s is one wait per row,
# and a page that recovers in it passes. No -L: curl keeps custom headers across hosts, so
# a fetch carrying the Access headers follows no redirect and stays on its target.
# A GET adds --retry-all-errors; a POST goes without, so a permanent error is not re-sent.
fetch_to() {
  local out
  : >"$FETCH_BODY"
  FETCH_STATUS=0
  out=$(ecurl -fSs -m 10 --retry 2 --retry-max-time 30 \
    -o "$FETCH_BODY" -w '%{http_code} %{redirect_url}' "$@") || FETCH_STATUS=$?
  FETCH_CODE=${out%% *}
  FETCH_REDIRECT=${out#* }
}

# The last fetch's outcome, for a row's failure detail.
fetch_detail() {
  printf 'HTTP %s%s' "${FETCH_CODE:-none}" "${FETCH_REDIRECT:+ to $FETCH_REDIRECT}"
}

# One page, checked for its marker. Accept: text/html is explicit because curl's default
# Accept negotiates text/markdown on extensionless URLs. grep reads the file because
# under `set -o pipefail` a pipe reports the writer's SIGPIPE when grep -q exits on an
# early marker, which fails the row on HTML that is fine.
page_row() {
  local path=$1 marker=$2 label=$3
  fetch_to --retry-all-errors -H 'Accept: text/html' "${ENV_URL}${path}"
  if [[ "$FETCH_STATUS" -ne 0 ]]; then
    gate_fail "$label" "curl exited $FETCH_STATUS ($(fetch_detail)) fetching ${ENV_URL}${path}"
  elif [[ "$FETCH_CODE" == "200" ]] && grep -q "$marker" "$FETCH_BODY"; then
    gate_pass "$label renders (has $marker)"
  else
    gate_fail "$label" "did not return HTML with $marker ($(fetch_detail))"
  fi
}

gate_pages() {
  header "Distribution surface against $ENV_URL"
  require_bin curl
  require_bin jq
  require_access pages || return 0

  page_row / hero__title "${ENV_URL}/ home page"
  page_row /scorecards lrow "${ENV_URL}/scorecards"

  local tier scorecard_url spec_v
  fetch_to "${ENV_URL}/api/score" -X POST \
    -H 'Content-Type: application/json' \
    -d '{"target":"ripgrep","turnstile_token":"x"}'
  tier=$(jq -r '.tier // empty' "$FETCH_BODY" 2>/dev/null || true)
  scorecard_url=$(jq -r '.scorecard_url // empty' "$FETCH_BODY" 2>/dev/null || true)
  spec_v=$(jq -r '.spec_version // empty' "$FETCH_BODY" 2>/dev/null || true)
  if [[ "$FETCH_STATUS" -eq 0 && "$FETCH_CODE" == "200" && "$tier" == "registry" && "$scorecard_url" == */score/ripgrep && -n "$spec_v" ]]; then
    gate_pass "${ENV_URL}/api/score registry hit returns tier=registry, $scorecard_url, spec=$spec_v"
  else
    gate_fail "${ENV_URL}/api/score registry hit" \
      "tier=$tier scorecard_url=$scorecard_url spec=$spec_v (curl exited $FETCH_STATUS, $(fetch_detail))"
  fi

  # The smoke reads the token from its environment, so the subshell that becomes
  # it exports the values. Its exit 2 (a target it will not send credentials to)
  # says nothing about the surface, so it reads as a skip rather than a broken signal.
  local signal_output signal_status=0
  signal_output=$(
    ((ENV_AUTH_NEEDED == 0)) || export CF_ACCESS_CLIENT_ID CF_ACCESS_CLIENT_SECRET
    SMOKE_RETRIES=2 exec "$REPO_ROOT/scripts/smoke-web-audit-version.sh" "$ENV_URL" 2>&1
  ) || signal_status=$?
  case "$signal_status" in
    0) gate_pass "${ENV_URL}/api/web-audit/version serves the version signal" ;;
    2) gate_skip "${ENV_URL}/api/web-audit/version" "$signal_output" ;;
    *) gate_fail "${ENV_URL}/api/web-audit/version" "$signal_output" ;;
  esac
}

# Gate: retired -------------------------------------------------------------
# Every path here has nothing behind it and answers the site 404 with no
# redirect. `/web-audit/skill/not-a-check` is the miss side of the fix-page
# rule: an id outside the remediation catalog is a 404, while a catalog id
# 301s (see RETIRED_REDIRECTS). Run this after the zone purge: a cached 200 or
# 301 from the pre-cut deploy would otherwise pass as a live answer. No
# --retry-all-errors here, for the same reason: a retry would paper over the
# very status this gate exists to read.

RETIRED_PATHS=(
  /check
  /web
  /web.md
  /web/scoring
  /web-audit/skill/not-a-check
  /score/live/ouch
  # The legacy GET read lane. `/api/score` itself still answers POST, which is
  # the transact endpoint, so only the suffixed representations are listed; the
  # bare path's retired `?input=` read is covered by tests/worker.test.ts.
  /api/score.md
  /api/score.json
  # OAuth metadata: the MCP endpoint needs no sign-in. `/oauth2/token` is not
  # listed because this gate sends HEAD, which that path answers 404 whether or
  # not a POST route exists there.
  /.well-known/oauth-protected-resource
  /.well-known/oauth-authorization-server
  /.well-known/jwks.json
)

# Retired paths that still resolve, as `<path>|<location>`. The entry page is
# one path; the website result and the fix page are each a rule, over every
# audited host and every remediation catalog id, and `/web/anc.dev` and
# `/web-audit/skill/openapi` are one live sample of each rather than the whole
# set. The gate pins each destination so a redirect cannot quietly become a
# 404 or start pointing somewhere else. Every row of RETIRED_REDIRECTS in
# src/shared/audit-routes.ts appears here; tests/postflight-retired.test.ts
# fails when one is missing, when a row here, rule samples included, is not
# a 301 from the Worker to its destination, and when a RETIRED_PATHS row is
# not a 404.
RETIRED_REDIRECTS=(
  "/web-audit|/audit?lane=web"
  "/web-audit.md|/audit.md"
  "/mcp.md|/mcp-docs.md"
  "/mcp.html|/mcp-docs"
  "/.well-known/ai-catalog.json|/.well-known/ard.json"
  "/fix/ai-catalog|/fix/ard"
  "/fix/ai-catalog.md|/fix/ard.md"
  "/fix/well-known-mcp-card|/fix/mcp-server-card"
  "/fix/well-known-mcp-card.md|/fix/mcp-server-card.md"
  "/web/anc.dev|/score/anc.dev"
  "/web-audit/skill/openapi|/fix/openapi"
)

gate_retired() {
  header "Retired paths against $ENV_URL"
  require_bin curl
  require_access retired || return 0

  local path out code location entry want
  for path in "${RETIRED_PATHS[@]}"; do
    out=$(ecurl -sSI -m 10 -o /dev/null -w '%{http_code} %{redirect_url}' "${ENV_URL}${path}" 2>/dev/null || true)
    code=${out%% *}
    location=${out#* }
    if [[ "$code" == "404" && -z "$location" ]]; then
      gate_pass "$path is 404 with no redirect"
    else
      gate_fail "$path retirement" "code=$code redirect=${location:-none}"
    fi
  done

  for entry in "${RETIRED_REDIRECTS[@]}"; do
    path=${entry%%|*}
    want=${entry#*|}
    out=$(ecurl -sSI -m 10 -o /dev/null -w '%{http_code} %{redirect_url}' "${ENV_URL}${path}" 2>/dev/null || true)
    code=${out%% *}
    location=${out#* }
    if [[ "$code" == "301" && "$location" == *"$want" ]]; then
      gate_pass "$path 301s to $want"
    else
      gate_fail "$path redirect" "code=$code redirect=${location:-none} want=$want"
    fi
  done
}

# Gate: sitemap -------------------------------------------------------------
# Every URL the sitemap advertises resolves. A retirement that missed an
# emitter shows up here as a 404 on a page the site still tells crawlers about.
# The sitemap names the canonical host on every deployment, so an entry on any other
# host fails, and each entry's path is read from the target: walking the entry itself
# would test production from a staging run, and send staging's Access credentials there.
# --retry-max-time sits just under the 30 s Retry-After the site answers with during a
# storage outage, because a walk of many pages would otherwise wait out each one in turn,
# and above -m, so an entry that stalls once still gets its retry.

gate_sitemap() {
  header "Sitemap walk against $ENV_URL"
  require_bin curl
  require_access sitemap || return 0

  local locs loc path code walk_status failures=0 total=0 canonical=${PROD_URL_DEFAULT:-}
  fetch_to --retry-all-errors -m 20 "${ENV_URL}/sitemap.xml"
  locs=$(grep -oE '<loc>[^<]+</loc>' "$FETCH_BODY" | sed -E 's#</?loc>##g' || true)
  if [[ "$FETCH_STATUS" -ne 0 || "$FETCH_CODE" != "200" || -z "$locs" ]]; then
    gate_fail "${ENV_URL}/sitemap.xml" "no complete list of <loc> entries (curl exited $FETCH_STATUS, $(fetch_detail))"
    return
  fi
  while IFS= read -r loc; do
    [[ -z "$loc" ]] && continue
    total=$((total + 1))
    if [[ -n "$canonical" && "$loc" != "$canonical" && "$loc" != "$canonical"/* ]]; then
      gate_fail "sitemap entry $loc" "names a host other than $canonical"
      failures=$((failures + 1))
      continue
    fi
    path=${loc#*://}
    if [[ "$path" == */* ]]; then path=/${path#*/}; else path=/; fi
    walk_status=0
    # The view tally reads this name and counts the walk apart from visitor views.
    code=$(ecurl -sS -m 15 --retry 2 --retry-all-errors --retry-max-time 29 -o /dev/null -w '%{http_code}' \
      -A 'anc-sitemap-walk/1.0 (+https://github.com/brettdavies/agentnative-site)' \
      -H 'Accept: text/html' "${ENV_URL}${path}" 2>/dev/null) || walk_status=$?
    code=${code:-000}
    if [[ "$walk_status" -ne 0 || "$code" != "200" ]]; then
      gate_fail "sitemap entry ${ENV_URL}${path}" "curl exited $walk_status, code=$code"
      failures=$((failures + 1))
    fi
  done <<<"$locs"
  if [[ "$failures" -eq 0 ]]; then
    gate_pass "all $total sitemap entries return 200"
  fi
}

# Gate: mcp -----------------------------------------------------------------
# Thin wrapper around scripts/release/mcp-smoke.sh.

gate_mcp() {
  require_access mcp || return 0

  # mcp-smoke.sh prints its own section header ("Live MCP surface against $BASE_URL"),
  # so we delegate directly without a duplicate header here.
  #
  # --full-cache-coverage splits the live-audit gate into two sub-gates:
  # cache-miss via bypass_cache=true (asserts source=fresh-audit) + cache-hit
  # on the same binary (asserts source=live-cache). Passed only against
  # staging; prod runs as a single relaxed gate (the bypass-gated leg
  # requires MCP_CACHE_BYPASS_ALLOWED which is staging-only, and mcp-smoke.sh
  # refuses the flag against anc.dev anyway).
  local extra=()
  if [[ "$ENV" == "staging" ]]; then
    extra+=(--full-cache-coverage)
  fi
  # Both values are unset on a target behind no Access, which mcp-smoke.sh reads as no token.
  delegate_to_subscript --with-access-token "$REPO_ROOT/scripts/release/mcp-smoke.sh" "$ENV_URL" \
    --mcp-binary "$MCP_BINARY" "${extra[@]}"
}

# Gate: purge ----------------------------------------------------------------

gate_purge() {
  header "Skill package cache-purge confirmation"
  require_bin curl
  require_bin jq
  require_access purge || return 0

  local record served_v src_v url digest
  fetch_to --retry-all-errors "${ENV_URL}/skill.json"
  record=$(<"$FETCH_BODY")
  served_v=$(jq -r '.version // empty' <<<"$record" 2>/dev/null || true)
  src_v=$(git -C "$REPO_ROOT" show "HEAD:skill/agent-native-cli/VERSION" 2>/dev/null | tr -d '[:space:]' || true)
  if [[ "$FETCH_STATUS" -ne 0 || "$FETCH_CODE" != "200" || -z "$served_v" || -z "$src_v" ]]; then
    gate_fail "skill.json served vs source" \
      "could not read one (served=${served_v:-none} source=${src_v:-none}; curl exited $FETCH_STATUS, $(fetch_detail)); check that ${ENV_URL}/skill.json answers, then rerun"
    return
  fi
  if [[ "$served_v" == "$src_v" ]]; then
    gate_pass "${ENV_URL}/skill.json version $served_v matches skill/agent-native-cli/VERSION"
  else
    gate_fail "${ENV_URL}/skill.json version drift" \
      "served=$served_v source=$src_v (purge edge cache: RELEASES.md § Skill releases step 4)"
    return
  fi

  # The archive is fetched from this environment's own origin: the record's
  # url names the origin the build targeted, which a staging run does not reach.
  url=$(jq -r '.source.url // empty' <<<"$record")
  digest=$(jq -r '.source.digest // empty' <<<"$record")
  local path=${url#*://}
  path=/${path#*/}
  if [[ -z "$url" || -z "$digest" ]]; then
    gate_fail "skill.json source" "the served record names no archive url or digest"
    return
  fi
  local headers body_digest
  headers=$(mktemp)
  fetch_to --retry-all-errors -m 30 -D "$headers" "${ENV_URL}${path}"
  body_digest=$(sha256_hex <"$FETCH_BODY")
  if [[ "$FETCH_STATUS" -ne 0 || "$FETCH_CODE" != "200" ]]; then
    gate_fail "skill archive" "no complete 200 from ${ENV_URL}${path} (curl exited $FETCH_STATUS, $(fetch_detail))"
  else
    if [[ "sha256:$body_digest" == "$digest" ]]; then
      gate_pass "archive at ${ENV_URL}${path} hashes to the record digest"
    else
      gate_fail "skill archive digest" "served sha256:${body_digest:-none} vs record $digest (purge edge cache: RELEASES.md § Skill releases step 4)"
    fi
    if grep -qi '^content-encoding:' "$headers"; then
      gate_fail "skill archive Content-Encoding" "the archive answers with a Content-Encoding, so a client can inflate it before the digest check"
    else
      gate_pass "archive answers with no Content-Encoding"
    fi
  fi
  rm -f "$headers"

  local entry
  fetch_to --retry-all-errors "${ENV_URL}/.well-known/agent-skills/index.json"
  entry=$(jq -r '.skills[] | select(.name == "agent-native-cli") | .url + " " + .digest' "$FETCH_BODY" 2>/dev/null || true)
  if [[ "$FETCH_STATUS" -eq 0 && "$FETCH_CODE" == "200" && "$entry" == "$url $digest" ]]; then
    gate_pass "agent-skills index entry equals the record"
  else
    gate_fail "agent-skills index entry" "index says '${entry:-none}', record says '$url $digest' (curl exited $FETCH_STATUS, $(fetch_detail); purge edge cache: RELEASES.md § Skill releases step 4)"
  fi

  local pointer
  fetch_to --retry-all-errors "${ENV_URL}/.well-known/agent-skills/agent-native-cli/VERSION"
  pointer=$(tr -d '[:space:]' <"$FETCH_BODY")
  if [[ "$FETCH_STATUS" -eq 0 && "$FETCH_CODE" == "200" && "$pointer" == "$served_v" ]]; then
    gate_pass "version pointer equals the record version ($served_v)"
  else
    gate_fail "skill version pointer" "pointer says '${pointer:-none}', record says $served_v (curl exited $FETCH_STATUS, $(fetch_detail); purge edge cache: RELEASES.md § Skill releases step 4)"
  fi
}

# Gate: backport (prod only) -------------------------------------------------

gate_backport() {
  if [[ "$ENV_LABEL" != "prod" ]]; then
    header "main -> dev backport"
    gate_skip "main -> dev backport" "prod-only (staging deploys from dev directly; no backport concept)"
    return
  fi
  header "main -> dev backport"
  require_bin gh
  require_bin jaq
  local repo slug
  repo=$(resolve_repo)
  slug=$(resolve_release_slug)

  if [[ -z "$slug" ]]; then
    gate_skip "main -> dev backport" \
      "could not auto-detect release slug (pass --release-slug or merge a release/* PR first)"
    return
  fi

  # The backport is recognized by the subject sync-dev-after-release.sh gives it. A
  # version anywhere else in a title proves nothing: a feature PR that mentions the
  # release would pass. Dev's first-parent history answers whether or not the backport
  # came through a PR; the PR query covers a checkout whose origin/dev is not fetched.
  local slug_re subject_re hit
  # shellcheck disable=SC2016  # a sed bracket expression; `$` is a literal to escape
  slug_re=$(printf '%s' "$slug" | sed 's/[][\\.*^$()+?{}|]/\\&/g')
  subject_re="^chore\\(release\\): (sync dev after ${slug_re}([[:space:]]|\$)|backport ${slug_re} artifacts to dev([[:space:]]|\$))"
  hit=""
  if git -C "$REPO_ROOT" rev-parse --verify --quiet origin/dev >/dev/null; then
    hit=$(grep -E -m 1 -- "$subject_re" \
      < <(git -C "$REPO_ROOT" log --first-parent --format='%s%x09%h' origin/dev) || true)
  fi
  if [[ -n "$hit" ]]; then
    gate_pass "backport of $slug on dev: ${hit%$'\t'*} (${hit##*$'\t'})"
    return
  fi

  local pr
  pr=$(gh pr list --repo "$repo" --base dev --state merged --limit 20 \
    --search "$slug" \
    --json number,title,mergedAt,headRefName 2>/dev/null || true)
  # shellcheck disable=SC2016  # a jaq program; `$re` is a jaq variable
  pr=$(jaq -c --arg re "$subject_re" \
    '[.[] | select(.title | test($re))] | sort_by(.mergedAt) | reverse | .[0] // empty' \
    <<<"${pr:-[]}" 2>/dev/null || true)

  if [[ -n "$pr" ]]; then
    local pr_num pr_title pr_head
    pr_num=$(printf '%s' "$pr" | jaq -r .number)
    pr_title=$(printf '%s' "$pr" | jaq -r .title)
    pr_head=$(printf '%s' "$pr" | jaq -r .headRefName)
    gate_pass "backport PR #$pr_num merged to dev from $pr_head: $pr_title"
  else
    gate_skip "main -> dev backport" \
      "no backport of $slug on dev; run scripts/sync-dev-after-release.sh $slug (RELEASES-POSTFLIGHT.md § backport)"
  fi
}

# Main dispatcher ------------------------------------------------------------

maybe_stage_cf_access

case "$SUBCMD" in
  deploy) gate_deploy ;;
  container) gate_container ;;
  pages) gate_pages ;;
  retired) gate_retired ;;
  sitemap) gate_sitemap ;;
  mcp) gate_mcp ;;
  purge) gate_purge ;;
  backport) gate_backport ;;
  all)
    gate_deploy
    gate_container
    gate_pages
    gate_retired
    gate_sitemap
    gate_mcp
    gate_purge
    gate_backport
    ;;
esac

print_summary

[[ $FAIL_COUNT -eq 0 ]] || exit 1
