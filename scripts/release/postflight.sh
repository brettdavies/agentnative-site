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
#   pages      `<env-url>/`, `/scorecards`, `/api/score` registry-hit all return
#              expected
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
#   backport   Merged PR to dev with the release slug in its title (prod only;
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

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
readonly REPO_ROOT
# CF Service Token - Staging CLI (agentnative-site)
readonly OP_ITEM_TOKEN="iuutxdlnh3ujmylvzmuflraeia"

# Shared output helpers, gate counters, dependency checks ------------------

. "$REPO_ROOT/scripts/release/_lib.sh"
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
  echo "no $ENV URL: pass --${ENV}-url or set ${ENV^^}_URL_DEFAULT in scripts/release/release.env" >&2
  exit 2
}

# Auth setup (staging only). Reads the CF Access service token from 1Password
# and exports CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET into the env. Every
# curl below uses `-K "$CF_CONFIG"`; mcp-smoke.sh picks up the same env vars
# directly. Values never reach argv: shell-builtin printf into a mode-600 file
# consumed via curl's -K flag.

CF_CONFIG=""
maybe_stage_cf_access() {
  [[ "$ENV_AUTH_NEEDED" -eq 1 ]] || return 0
  [[ -x "$OP_SKILL/read_field.sh" ]] || {
    echo "warn: 1Password skill not found at $OP_SKILL; staging gates that need CF Access will SKIP" >&2
    return 0
  }
  local cid csec
  cid=$("$OP_SKILL/read_field.sh" "$OP_ITEM_TOKEN" client_id 2>/dev/null) || return 0
  csec=$("$OP_SKILL/read_field.sh" "$OP_ITEM_TOKEN" client_secret 2>/dev/null) || return 0
  [[ -n "$cid" && -n "$csec" ]] || return 0

  export CF_ACCESS_CLIENT_ID="$cid"
  export CF_ACCESS_CLIENT_SECRET="$csec"

  CF_CONFIG=$(mktemp)
  chmod 600 "$CF_CONFIG"
  trap 'rm -f "$CF_CONFIG"' EXIT
  printf 'header = "CF-Access-Client-Id: %s"\n' "$cid" >>"$CF_CONFIG"
  printf 'header = "CF-Access-Client-Secret: %s"\n' "$csec" >>"$CF_CONFIG"
}

# Curl wrapper that attaches CF Access headers when staging.
ecurl() {
  if [[ -n "$CF_CONFIG" ]]; then
    curl -K "$CF_CONFIG" "$@"
  else
    curl "$@"
  fi
}

# Common helpers ------------------------------------------------------------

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

gate_pages() {
  header "Distribution surface against $ENV_URL"
  require_bin curl
  require_bin jq

  # Explicit Accept: text/html — curl's default Accept negotiates text/markdown
  # on extensionless URLs (agent-native content negotiation). Capture the body
  # before grepping: with `set -o pipefail`, `curl | grep -q` false-fails when
  # the marker appears early (curl gets SIGPIPE / exit 23) even though HTML is fine.
  local home_html scorecards_html
  home_html=$(ecurl -fSsL -m 10 -H 'Accept: text/html' "${ENV_URL}/" 2>/dev/null || true)
  if printf '%s' "$home_html" | grep -q '<title>'; then
    gate_pass "${ENV_URL}/ home page renders (has <title>)"
  else
    gate_fail "${ENV_URL}/ home page" "did not return HTML with <title>"
  fi

  scorecards_html=$(ecurl -fSsL -m 10 -H 'Accept: text/html' "${ENV_URL}/scorecards" 2>/dev/null || true)
  if printf '%s' "$scorecards_html" | grep -q 'lrow'; then
    gate_pass "${ENV_URL}/scorecards renders (has lrow)"
  else
    gate_fail "${ENV_URL}/scorecards" "did not return HTML with lrow"
  fi

  local body tier scorecard_url spec_v
  body=$(ecurl -fSsL -m 10 "${ENV_URL}/api/score" -X POST \
    -H 'Content-Type: application/json' \
    -d '{"target":"ripgrep","turnstile_token":"x"}' 2>/dev/null || true)
  tier=$(printf '%s' "$body" | jq -r '.tier // empty' 2>/dev/null || true)
  scorecard_url=$(printf '%s' "$body" | jq -r '.scorecard_url // empty' 2>/dev/null || true)
  spec_v=$(printf '%s' "$body" | jq -r '.spec_version // empty' 2>/dev/null || true)
  if [[ "$tier" == "registry" && "$scorecard_url" == */score/ripgrep && -n "$spec_v" ]]; then
    gate_pass "${ENV_URL}/api/score registry hit returns tier=registry, $scorecard_url, spec=$spec_v"
  else
    gate_fail "${ENV_URL}/api/score registry hit" "tier=$tier scorecard_url=$scorecard_url spec=$spec_v"
  fi
}

# Gate: retired -------------------------------------------------------------
# Every path R20 removed answers the site 404 with no redirect. Run this after
# the zone purge: a cached 200 or 301 from the pre-cut deploy would otherwise
# pass as a live answer. No --retry-all-errors here, for the same reason: a
# retry would paper over the very status this gate exists to read.

RETIRED_PATHS=(
  /check
  /web
  /web.md
  /web/scoring
  /web-audit/skill/openapi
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
# one path; the website result is a rule over every audited host, and the row
# below is one live sample of it rather than the whole set. The gate pins each
# destination so a redirect cannot quietly become a 404 or start pointing
# somewhere else. Every row of RETIRED_REDIRECTS in src/shared/audit-routes.ts
# appears here; tests/postflight-retired.test.ts fails when one is missing.
RETIRED_REDIRECTS=(
  "/web-audit|/audit?lane=web"
  "/web-audit.md|/audit.md"
  "/mcp.md|/mcp-docs.md"
  "/mcp.html|/mcp-docs"
  "/web/anc.dev|/score/anc.dev"
)

gate_retired() {
  header "Retired paths against $ENV_URL"
  require_bin curl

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

gate_sitemap() {
  header "Sitemap walk against $ENV_URL"
  require_bin curl

  local xml locs loc code failures=0 total=0
  xml=$(ecurl -fSsL -m 20 "${ENV_URL}/sitemap.xml" 2>/dev/null || true)
  locs=$(printf '%s' "$xml" | grep -oE '<loc>[^<]+</loc>' | sed -E 's#</?loc>##g' || true)
  if [[ -z "$locs" ]]; then
    gate_fail "${ENV_URL}/sitemap.xml" "no <loc> entries parsed"
    return
  fi
  while IFS= read -r loc; do
    [[ -z "$loc" ]] && continue
    total=$((total + 1))
    code=$(ecurl -sS -m 15 --retry 2 --retry-all-errors -o /dev/null -w '%{http_code}' \
      -H 'Accept: text/html' "$loc" 2>/dev/null || echo "000")
    if [[ "$code" != "200" ]]; then
      gate_fail "sitemap entry $loc" "code=$code"
      failures=$((failures + 1))
    fi
  done <<<"$locs"
  if [[ "$failures" -eq 0 ]]; then
    gate_pass "all $total sitemap entries return 200"
  fi
}

# Gate: mcp -----------------------------------------------------------------
# Thin wrapper around scripts/release/mcp-smoke.sh. mcp-smoke.sh reads CF_ACCESS_CLIENT_ID
# / CF_ACCESS_CLIENT_SECRET from the env, which maybe_stage_cf_access exported
# above when --env staging.

gate_mcp() {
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
  delegate_to_subscript "$REPO_ROOT/scripts/release/mcp-smoke.sh" "$ENV_URL" \
    --mcp-binary "$MCP_BINARY" "${extra[@]}"
}

# Gate: purge ----------------------------------------------------------------

gate_purge() {
  header "Skill package cache-purge confirmation"
  require_bin curl
  require_bin jq

  local record served_v src_v url digest
  record=$(ecurl -fsSL -m 10 "${ENV_URL}/skill.json" 2>/dev/null || true)
  served_v=$(jq -r '.version // empty' <<<"$record" 2>/dev/null || true)
  src_v=$(git -C "$REPO_ROOT" show "HEAD:skill/agent-native-cli/VERSION" 2>/dev/null | tr -d '[:space:]' || true)
  if [[ -z "$served_v" || -z "$src_v" ]]; then
    gate_fail "skill.json served vs source" \
      "could not read one (served=${served_v:-none} source=${src_v:-none}); check that ${ENV_URL}/skill.json answers, then rerun"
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
  local archive headers body_digest
  archive=$(mktemp)
  headers=$(ecurl -sSL -m 30 -D - -o "$archive" "${ENV_URL}${path}" 2>/dev/null || true)
  body_digest=$(sha256_hex <"$archive")
  rm -f "$archive"
  if [[ "sha256:$body_digest" == "$digest" ]]; then
    gate_pass "archive at ${ENV_URL}${path} hashes to the record digest"
  else
    gate_fail "skill archive digest" "served sha256:${body_digest:-none} vs record $digest (purge edge cache: RELEASES.md § Skill releases step 4)"
  fi
  if grep -qi '^content-encoding:' <<<"$headers"; then
    gate_fail "skill archive Content-Encoding" "the archive answers with a Content-Encoding, so a client can inflate it before the digest check"
  else
    gate_pass "archive answers with no Content-Encoding"
  fi

  local entry
  entry=$(ecurl -fsSL -m 10 "${ENV_URL}/.well-known/agent-skills/index.json" 2>/dev/null \
    | jq -r '.skills[] | select(.name == "agent-native-cli") | .url + " " + .digest' 2>/dev/null || true)
  if [[ "$entry" == "$url $digest" ]]; then
    gate_pass "agent-skills index entry equals the record"
  else
    gate_fail "agent-skills index entry" "index says '${entry:-none}', record says '$url $digest' (purge edge cache: RELEASES.md § Skill releases step 4)"
  fi

  local pointer
  pointer=$(ecurl -fsSL -m 10 "${ENV_URL}/.well-known/agent-skills/agent-native-cli/VERSION" 2>/dev/null | tr -d '[:space:]' || true)
  if [[ "$pointer" == "$served_v" ]]; then
    gate_pass "version pointer equals the record version ($served_v)"
  else
    gate_fail "skill version pointer" "pointer says '${pointer:-none}', record says $served_v (purge edge cache: RELEASES.md § Skill releases step 4)"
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

  local pr
  pr=$(gh pr list --repo "$repo" --base dev --state merged --limit 20 \
    --search "$slug" \
    --json number,title,mergedAt,headRefName \
    --jq "[.[] | select(.title | test(\"$slug\"))] | sort_by(.mergedAt) | reverse | .[0]" \
    2>/dev/null || true)
  [[ "$pr" == "null" ]] && pr=""

  if [[ -n "$pr" ]]; then
    local pr_num pr_title pr_head
    pr_num=$(printf '%s' "$pr" | jaq -r .number)
    pr_title=$(printf '%s' "$pr" | jaq -r .title)
    pr_head=$(printf '%s' "$pr" | jaq -r .headRefName)
    gate_pass "backport PR #$pr_num merged to dev from $pr_head: $pr_title"
  else
    gate_skip "main -> dev backport" \
      "no PR titled '*$slug*' merged to dev (see RELEASES-POSTFLIGHT.md § backport)"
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
