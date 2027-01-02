#!/usr/bin/env bash
# Live MCP surface smoke. Runs dual-stack checks 1–7 plus anc-specific extensions
# against `<base-url>/mcp`:
#
#   1. server-card: protocolVersion=2026-07-28, mcp_endpoint points at {base}/mcp
#   2. legacy-initialize: client 2025-06-18, instructions mention 2026-07-28
#   3. legacy-tools-list: 13 tools with core names
#   4. legacy-get-scorecard: registry hit on curated slug ripgrep
#   5. modern-tools-list: _meta + headers, ttlMs=300000, cacheScope=public
#   6. modern-get-scorecard: hit on ripgrep + miss on unknown slug
#   7. malformed-body: non-JSON POST answers HTTP 400 + JSON-RPC -32700
#
# Anc-specific extensions (after check 7):
#   - Symmetry contract: get_scorecard and score_cli on ripgrep both report
#     tier=registry; score_cli bounces with source=registry and
#     next_tool=get_scorecard. `source` is the audit tool's cost signal and
#     the shared envelope leaves it off the pure read.
#   - Live audit: score_cli against `--mcp-binary` (fresh non-registry binary)
#     completes with audited=true, source=fresh-audit, anc_version populated, no error.
#
# Same suite against any base URL. Callers:
#   - scripts/release/preflight.sh mcp                   -> http://localhost:8787 (local wrangler dev)
#   - scripts/release/postflight.sh --env staging mcp    -> staging Worker (through CF Access)
#   - scripts/release/postflight.sh --env prod mcp       -> https://anc.dev (no auth)
#   - .github/workflows/deploy.yml (staging job)         -> staging Worker, --core-only
#
# Usage:
#   scripts/release/mcp-smoke.sh [<base-url>] [--mcp-binary <binary>] [--core-only]
#                                [--full-cache-coverage] [--result-file PATH]
#
# Environment:
#   MCP_SMOKE_BASE         Aliases positional <base-url> when set and no URL arg given.
#
# Flags:
#   --core-only            Run checks 1–7 and skip the symmetry and live-audit
#                          gates. Those two each spend a unit of the per-IP audit
#                          budget and minutes of wall clock, which a per-deploy
#                          probe cannot afford. The exit contract is unchanged.
#   --mcp-binary <binary>  Fresh non-registry binary for the live audit (default:
#                          $MCP_BINARY or `figlet`). Must be in the bin-producing
#                          allowlist; library-only packages (lodash, chalk, etc.)
#                          install cleanly but produce no executable, and the
#                          sandbox correctly returns chain_resolved_no_binary_produced.
#   --full-cache-coverage  Run the live-audit gate as TWO sub-gates instead of one:
#                          first call with `bypass_cache: true` -> assert
#                          source=fresh-audit (exercises the container DO path);
#                          second call on the same binary without bypass -> assert
#                          source=live-cache (exercises the R2 read-tier short-circuit
#                          on the binary the first call just populated). Both paths
#                          must produce their expected outcome for the gate to pass.
#                          Refused when the base URL hostname matches a prod surface
#                          (anc.dev). The bypass argument is silently ignored by the
#                          Worker unless MCP_CACHE_BYPASS_ALLOWED="true" is bound
#                          (staging env only), so even bypassing the script's
#                          hostname check cannot change prod behavior.
#   --result-file PATH     When set, the script writes "<pass> <fail> <skip>" to PATH
#                          at exit so a parent orchestrator script can aggregate
#                          counters across its own gates. Without this flag, prints
#                          a colored summary line instead.
#
# Auth (optional, env-driven):
#   When CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET are both set, the script
#   attaches CF Access service-token headers to every curl invocation. This makes
#   the same suite usable against CF-Access-gated surfaces (staging) without
#   changing the call shape. Unset -> no headers (local wrangler dev, prod anc.dev).
#   The orchestrators hand the values to this script on a pipe; run with them
#   exported, it restarts itself with them on a pipe, with one notice line on
#   stderr, so no child reads them from /proc/<pid>/environ.
#
# Exit codes:
#   0 = all gates passed (or skipped)
#   1 = one or more gates failed
#   2 = setup error (missing dep, no base URL, etc.)
#
# Dependencies:
#   - curl, jq on PATH

set -uo pipefail
# +x keeps the Access token out of a trace. +a keeps allexport from exporting it when
# this script assigns it.
{ set +ax; } 2>/dev/null
# A name the caller exports stays exported when assigned, and this one holds the token.
export -n ACCESS_HEADERS

# Shared output helpers, gate counters, dependency checks ------------------
#
# _lib.sh comes first, by parameter expansion rather than dirname: it reads the
# token from the pipe the orchestrator gave this script, or restarts this script
# with one when the token is exported, and no child may start before that.
RELEASE_DIR=${0%/*}
[[ "$RELEASE_DIR" != "$0" ]] || RELEASE_DIR=.
# shellcheck disable=SC2034  # read by _lib.sh
RELEASE_TAKES_ACCESS_TOKEN=1
# shellcheck disable=SC1091  # sibling _lib.sh, always vendored alongside
. "$RELEASE_DIR/_lib.sh"
declare -F take_access_token >/dev/null || {
  echo "scripts/release/_lib.sh is older than this script" >&2
  echo "fix: refresh it from github-repo-setup's templates/scripts/release/_lib.sh" >&2
  exit 2
}

# Held in this shell alone, as curl config lines, and unset before the first child.
ACCESS_HEADERS=""
if [[ -n "${CF_ACCESS_CLIENT_ID:-}" && -n "${CF_ACCESS_CLIENT_SECRET:-}" ]]; then
  printf -v ACCESS_HEADERS 'header = "CF-Access-Client-Id: %s"\nheader = "CF-Access-Client-Secret: %s"\n' \
    "$CF_ACCESS_CLIENT_ID" "$CF_ACCESS_CLIENT_SECRET"
fi
unset CF_ACCESS_CLIENT_ID CF_ACCESS_CLIENT_SECRET

REPO_ROOT="$(cd "$RELEASE_DIR/../.." && pwd)"
readonly REPO_ROOT

# Modern-era _meta envelope (embedded in JSON-RPC params). -----------------

META='"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"anc-mcp-smoke","version":"0"},"io.modelcontextprotocol/clientCapabilities":{}}'

# Argument parsing -----------------------------------------------------------

BASE_URL=""
MCP_BINARY="${MCP_BINARY:-figlet}"
RESULT_FILE=""
FULL_CACHE_COVERAGE=0
CORE_ONLY=0

# Bin-producing npm allowlist. Add only after confirming `npm view <pkg> bin`
# returns a non-empty bin map; library-only packages produce no executable and
# the sandbox correctly returns chain_resolved_no_binary_produced for them.
readonly MCP_BINARY_ALLOWLIST=(figlet prettier tsx nodemon npm-check-updates)

# Hostnames considered "prod", for the --full-cache-coverage refusal rule and for dropping
# Access credentials. Grow this list if additional production surfaces are added.
readonly MCP_PROD_HOSTS=(anc.dev www.anc.dev)

usage() {
  print_usage_header
  exit "${1:-2}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mcp-binary)
      MCP_BINARY="$2"
      shift 2
      ;;
    --core-only)
      CORE_ONLY=1
      shift
      ;;
    --full-cache-coverage)
      FULL_CACHE_COVERAGE=1
      shift
      ;;
    --result-file)
      RESULT_FILE="$2"
      shift 2
      ;;
    -h | --help) usage 0 ;;
    -*)
      echo "unknown flag: $1" >&2
      usage
      ;;
    *)
      [[ -z "$BASE_URL" ]] && BASE_URL="$1" || {
        echo "unexpected arg: $1" >&2
        usage
      }
      shift
      ;;
  esac
done

[[ -n "$BASE_URL" ]] || BASE_URL="${MCP_SMOKE_BASE:-}"
[[ -n "$BASE_URL" ]] || {
  echo "base URL required (positional arg or MCP_SMOKE_BASE)" >&2
  usage
}

require_bin curl
require_bin jq

# Strip any trailing slash from BASE_URL so `${BASE_URL}/mcp` is always clean.
BASE_URL="${BASE_URL%/}"

# Validate --mcp-binary against the bin-producing allowlist.
in_allowlist() {
  local needle=$1 hay
  for hay in "${MCP_BINARY_ALLOWLIST[@]}"; do
    [[ "$hay" == "$needle" ]] && return 0
  done
  return 1
}
if ! in_allowlist "$MCP_BINARY"; then
  echo "--mcp-binary '$MCP_BINARY' is not in the bin-producing allowlist." >&2
  echo "Allowed: ${MCP_BINARY_ALLOWLIST[*]}" >&2
  echo "Library-only packages install cleanly but produce no executable; the sandbox" >&2
  echo "returns chain_resolved_no_binary_produced and the live-audit gate cannot pass." >&2
  exit 2
fi

base_host=$(printf '%s' "$BASE_URL" | sed -E 's|^[a-zA-Z]+://||; s|/.*$||; s|^.*@||; s|:.*$||; s|\.$||' | tr '[:upper:]' '[:lower:]')
target_is_prod=0
for prod_host in "${MCP_PROD_HOSTS[@]}"; do
  [[ "$base_host" == "$prod_host" ]] && target_is_prod=1
done

# Refuse --full-cache-coverage against prod surfaces. The script-side hostname
# match is the first layer; the second layer is the Worker-side gating
# (MCP_CACHE_BYPASS_ALLOWED env var bound only on staging), so even if a caller
# bypasses the script and forges `bypass_cache: true` against prod the Worker
# silently ignores it.
if [[ "$FULL_CACHE_COVERAGE" -eq 1 && "$target_is_prod" -eq 1 ]]; then
  echo "--full-cache-coverage is refused against prod ($base_host)." >&2
  echo "Prod runs accept live-cache; the cache-miss-via-bypass leg requires" >&2
  echo "MCP_CACHE_BYPASS_ALLOWED bound at the Worker, which is staging-only." >&2
  exit 2
fi

# Production sits behind no Access, so credentials exported for staging must not reach it.
[[ "$target_is_prod" -eq 1 ]] && ACCESS_HEADERS=""

OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

# The site leaves `anc-release-smoke/` requests out of its agent-resource counts. curl's own
# token stays first, because the Worker answers markdown to a `curl/` User-Agent.
read -r _ curl_version _ < <(curl -q --version)
SMOKE_UA="curl/${curl_version} anc-release-smoke/1.0"

# Handed to curl through a process substitution, because an EXIT trap cannot clean up a
# file after a SIGKILL, and config lines never reach argv. An empty config is a no-op. -q
# comes first so curl reads no .curlrc, whose options can turn redirect following back
# on.
ecurl() {
  curl -q -A "$SMOKE_UA" -K <(printf '%s' "$ACCESS_HEADERS") "$@"
}

emit_summary_or_result() {
  if [[ -n "$RESULT_FILE" ]]; then
    printf "%d %d %d\n" "$PASS_COUNT" "$FAIL_COUNT" "$SKIP_COUNT" >"$RESULT_FILE"
  else
    print_summary
  fi
}

# Dual-stack check reporter. Updates PASS_COUNT / FAIL_COUNT for --result-file
# aggregation alongside gate_pass / gate_fail from anc-specific extensions.
report() {
  local num=$1 name=$2 status=$3 detail=$4
  if [[ "$status" == "ok" ]]; then
    printf "  CHECK %s [%s]: PASS %s\n" "$num" "$name" "$detail"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    printf "  CHECK %s [%s]: FAIL %s\n" "$num" "$name" "$detail"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

# Scripted checks 1–6 --------------------------------------------------------

run_check_1_server_card() {
  local http_code protocol endpoint
  http_code=$(ecurl -sS -w '%{http_code}' -o "$OUT/1-card.json" -m 15 \
    "${BASE_URL}/.well-known/mcp/server-card.json" 2>/dev/null || echo "000")
  protocol=$(jq -r '.protocolVersion // empty' "$OUT/1-card.json" 2>/dev/null || true)
  endpoint=$(jq -r '.mcp_endpoint // empty' "$OUT/1-card.json" 2>/dev/null || true)

  if [[ "$http_code" == "503" ]]; then
    report 1 server-card no "HTTP 503 (MCP_ENABLED off?)"
    return
  fi
  if [[ "$http_code" == "200" && "$protocol" == "2026-07-28" && "$endpoint" == "${BASE_URL}/mcp" ]]; then
    report 1 server-card ok "protocolVersion=$protocol mcp_endpoint=$endpoint"
  else
    report 1 server-card no \
      "http=$http_code protocolVersion=$protocol mcp_endpoint=$endpoint (expected ${BASE_URL}/mcp)"
  fi
}

run_check_2_legacy_initialize() {
  local http_code server instructions
  http_code=$(ecurl -sS -w '%{http_code}' -o "$OUT/2-init.json" -m 15 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"anc-mcp-smoke","version":"0"}}}' \
    "${BASE_URL}/mcp" 2>/dev/null || echo "000")
  server=$(jq -r '.result.serverInfo.name // empty' "$OUT/2-init.json" 2>/dev/null || true)
  instructions=$(jq -r '.result.instructions // empty' "$OUT/2-init.json" 2>/dev/null || true)

  if [[ "$http_code" == "503" ]]; then
    report 2 legacy-initialize no "HTTP 503 (MCP_ENABLED off?)"
    return
  fi
  if [[ "$http_code" == "200" && "$server" == "anc" && "$instructions" == *2026-07-28* ]]; then
    report 2 legacy-initialize ok "server=$server instructions mention 2026-07-28"
  else
    report 2 legacy-initialize no \
      "http=$http_code server=$server instructions_2026-07-28=$([[ "$instructions" == *2026-07-28* ]] && echo yes || echo no)"
  fi
}

run_check_3_legacy_tools_list() {
  local http_code tool_count missing=() name
  http_code=$(ecurl -sS -w '%{http_code}' -o "$OUT/3-tools-list.json" -m 15 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
    "${BASE_URL}/mcp" 2>/dev/null || echo "000")
  tool_count=$(jq '.result.tools | length' "$OUT/3-tools-list.json" 2>/dev/null || echo "0")

  for name in get_scorecard list_principles score_cli; do
    if ! jq -e --arg n "$name" '.result.tools[] | select(.name == $n)' "$OUT/3-tools-list.json" >/dev/null 2>&1; then
      missing+=("$name")
    fi
  done

  if [[ "$http_code" == "503" ]]; then
    report 3 legacy-tools-list no "HTTP 503 (MCP_ENABLED off?)"
    return
  fi
  if [[ "$http_code" == "200" && "$tool_count" == "13" && ${#missing[@]} -eq 0 ]]; then
    report 3 legacy-tools-list ok "13 tools, core names present"
  else
    report 3 legacy-tools-list no "http=$http_code count=$tool_count missing=${missing[*]:-none}"
  fi
}

run_check_4_legacy_get_scorecard() {
  local http_code inner tier has_scorecard
  http_code=$(ecurl -sS -w '%{http_code}' -o "$OUT/4-get-scorecard.json" -m 15 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_scorecard","arguments":{"slug":"ripgrep"}}}' \
    "${BASE_URL}/mcp" 2>/dev/null || echo "000")
  inner=$(jq -r '.result.content[0].text // empty' "$OUT/4-get-scorecard.json" 2>/dev/null || true)
  tier=$(printf '%s' "$inner" | jq -r '.tier // empty' 2>/dev/null || true)
  has_scorecard=$(printf '%s' "$inner" | jq -r '.scorecard != null' 2>/dev/null || echo "false")

  if [[ "$http_code" == "503" ]]; then
    report 4 legacy-get-scorecard no "HTTP 503 (MCP_ENABLED off?)"
    return
  fi
  if [[ "$http_code" == "200" && ("$tier" == "registry" || "$has_scorecard" == "true") ]]; then
    report 4 legacy-get-scorecard ok "tier=$tier registry hit on ripgrep"
  else
    report 4 legacy-get-scorecard no "http=$http_code tier=$tier has_scorecard=$has_scorecard"
  fi
}

run_check_5_modern_tools_list() {
  local http_code tool_count ttl cache_scope
  http_code=$(ecurl -sS -w '%{http_code}' -o "$OUT/5-modern-list.json" -m 15 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/list' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":10,\"method\":\"tools/list\",\"params\":{$META}}" \
    "${BASE_URL}/mcp" 2>/dev/null || echo "000")
  tool_count=$(jq '.result.tools | length' "$OUT/5-modern-list.json" 2>/dev/null || echo "0")
  # -r: cacheScope is a JSON string; without raw output the value is `"public"`
  # (quoted) and the == public comparison fails even when the field is correct.
  ttl=$(jq -r '[.. | objects | .ttlMs? // empty] | first // empty' "$OUT/5-modern-list.json" 2>/dev/null || true)
  cache_scope=$(jq -r '[.. | objects | .cacheScope? // empty] | first // empty' "$OUT/5-modern-list.json" 2>/dev/null || true)

  if [[ "$http_code" == "503" ]]; then
    report 5 modern-tools-list no "HTTP 503 (MCP_ENABLED off?)"
    return
  fi
  if [[ "$http_code" == "200" && "$tool_count" == "13" && "$ttl" == "300000" && "$cache_scope" == "public" ]]; then
    report 5 modern-tools-list ok "13 tools ttlMs=$ttl cacheScope=$cache_scope"
  else
    report 5 modern-tools-list no "http=$http_code count=$tool_count ttlMs=$ttl cacheScope=$cache_scope (want http=200 count=13 ttlMs=300000 cacheScope=public)"
  fi
}

run_check_6_modern_get_scorecard() {
  local http_hit http_miss inner_hit inner_miss tier has_sc found hit_ok miss_ok
  http_hit=$(ecurl -sS -w '%{http_code}' -o "$OUT/6-modern-hit.json" -m 15 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/call' -H 'Mcp-Name: get_scorecard' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":11,\"method\":\"tools/call\",\"params\":{\"name\":\"get_scorecard\",\"arguments\":{\"slug\":\"ripgrep\"},$META}}" \
    "${BASE_URL}/mcp" 2>/dev/null || echo "000")
  inner_hit=$(jq -r '.result.content[0].text // empty' "$OUT/6-modern-hit.json" 2>/dev/null || true)
  tier=$(printf '%s' "$inner_hit" | jq -r '.tier // empty' 2>/dev/null || true)
  has_sc=$(printf '%s' "$inner_hit" | jq -r '.scorecard != null' 2>/dev/null || echo "false")

  http_miss=$(ecurl -sS -w '%{http_code}' -o "$OUT/6-modern-miss.json" -m 15 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/call' -H 'Mcp-Name: get_scorecard' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":12,\"method\":\"tools/call\",\"params\":{\"name\":\"get_scorecard\",\"arguments\":{\"github_url\":\"https://github.com/example/anc-smoke-no-scorecard\"},$META}}" \
    "${BASE_URL}/mcp" 2>/dev/null || echo "000")
  # Unknown registry slugs are validator rejection (isError:true,
  # unrecognized_input), not cache-miss. A well-formed github_url that is
  # absent from registry + R2 is the miss shape: found:false + next_tool.
  inner_miss=$(jq -r '.result.content[0].text // empty' "$OUT/6-modern-miss.json" 2>/dev/null || true)
  found=$(printf '%s' "$inner_miss" | jq -r 'if has("found") then .found|tostring else "" end' 2>/dev/null || true)

  if [[ "$http_hit" == "503" || "$http_miss" == "503" ]]; then
    report 6 modern-get-scorecard no "HTTP 503 (MCP_ENABLED off?)"
    return
  fi

  hit_ok=0
  miss_ok=0
  if [[ "$http_hit" == "200" && ("$tier" == "registry" || "$has_sc" == "true") ]]; then
    hit_ok=1
  fi
  if [[ "$http_miss" == "200" && "$found" == "false" ]]; then
    miss_ok=1
  fi

  if [[ "$hit_ok" -eq 1 && "$miss_ok" -eq 1 ]]; then
    report 6 modern-get-scorecard ok "hit tier=$tier; miss found=false"
  else
    report 6 modern-get-scorecard no \
      "hit http=$http_hit tier=$tier has_scorecard=$has_sc; miss http=$http_miss found=$found"
  fi
}

# The Worker parses the JSON-RPC body from `request.clone()` and hands the
# original stream to the SDK. That split is runtime-specific, and a lenient
# `Request.clone()` in the unit-test runtime cannot reproduce how workerd drives
# it, so only a probe over real HTTP exercises this contract.
run_check_7_malformed_body() {
  local http_code error_code
  http_code=$(ecurl -sS -w '%{http_code}' -o "$OUT/7-malformed.json" -m 15 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    --data-binary 'not json at all' \
    "${BASE_URL}/mcp" 2>/dev/null || echo "000")
  error_code=$(jq -r '.error.code // empty' "$OUT/7-malformed.json" 2>/dev/null || true)

  if [[ "$http_code" == "503" ]]; then
    report 7 malformed-body no "HTTP 503 (MCP_ENABLED off?)"
    return
  fi
  if [[ "$http_code" == "400" && "$error_code" == "-32700" ]]; then
    report 7 malformed-body ok "HTTP 400 with JSON-RPC $error_code parse error"
  else
    report 7 malformed-body no "http=$http_code error.code=$error_code (expected http=400 error.code=-32700)"
  fi
}

# Anc-specific extensions (symmetry + live audit) ----------------------------

# Calls one scorecard tool on the curated slug and echoes the envelope fields
# this gate grades, tab-separated: tier, then the tool-specific field named by
# $2 ("" when the tool carries none).
symmetry_probe() {
  local tool=$1 extra=$2 filter
  filter=".tier // \"\""
  [[ -n "$extra" ]] && filter="$filter, (.${extra} // \"\")"
  ecurl -fsS -m 15 -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":20,\"method\":\"tools/call\",\"params\":{\"name\":\"${tool}\",\"arguments\":{\"slug\":\"ripgrep\"}}}" \
    "${BASE_URL}/mcp" 2>/dev/null \
    | jq -r '.result.content[0].text' 2>/dev/null \
    | jq -r "[${filter}] | @tsv" 2>/dev/null || true
}

# The read tool and the audit tool agree that a curated slug is registry-tier,
# and the audit tool meters nothing for it. `source` is graded on `score_cli`
# alone: it reports how an audit was satisfied, which is the cost signal, and
# the shared envelope deliberately leaves it off the pure read.
run_gate_symmetry() {
  local read_tier read_found audit_tier audit_source audit_next
  IFS=$'\t' read -r read_tier read_found < <(symmetry_probe get_scorecard found)
  IFS=$'\t' read -r audit_tier audit_source < <(symmetry_probe score_cli source)
  IFS=$'\t' read -r _ audit_next < <(symmetry_probe score_cli next_tool)

  if [[ "$read_tier" == "registry" && "$read_found" == "true" &&
    "$audit_tier" == "registry" && "$audit_source" == "registry" &&
    "$audit_next" == "get_scorecard" ]]; then
    gate_pass "symmetry contract: both scorecard tools report tier=registry on curated slug; score_cli defers to the read"
  else
    gate_fail "symmetry contract" \
      "get_scorecard.tier=$read_tier found=$read_found score_cli.tier=$audit_tier source=$audit_source next_tool=$audit_next"
  fi
}

# Issue one `score_cli tools/call` and populate the SCORE_CLI_* shell vars with
# the parsed envelope fields. Callers grade those vars; this helper does not
# call gate_pass / gate_fail itself.
#
# Args:
#   $1  bypass_cache (0 or 1) -> sent as `"bypass_cache": true|false` in arguments
#   $2  request id (integer) -> JSON-RPC id, for distinguishing the two sub-calls
#
# Sets:
#   SCORE_CLI_RAW         the raw response body (first 200 bytes used on failure)
#   SCORE_CLI_RPC_ERR     `.error.code` from the JSON-RPC envelope (e.g., -32099)
#   SCORE_CLI_RESULT_TEXT `.result.content[0].text` (the inner orchestrator envelope)
#   SCORE_CLI_AUDITED     audited boolean as string ("true"/"false"/"")
#   SCORE_CLI_HAS_SC      "true"/"false" -> .scorecard != null
#   SCORE_CLI_SOURCE      .source ("registry" | "live-cache" | "fresh-audit" | "")
#   SCORE_CLI_ANC         .anc_version
#   SCORE_CLI_NEXT        .next_tool
#   SCORE_CLI_ERR         .error (string form, .code, .message, or "")
do_score_cli_call() {
  local bypass=$1 rpc_id=$2
  local bypass_json=false
  [[ "$bypass" -eq 1 ]] && bypass_json=true
  local body
  body=$(ecurl -fsS -m 60 -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":${rpc_id},\"method\":\"tools/call\",\"params\":{\"name\":\"score_cli\",\"clientInfo\":{\"name\":\"anc-mcp-smoke\",\"version\":\"0\"},\"arguments\":{\"install\":\"npm install -g ${MCP_BINARY}\",\"bypass_cache\":${bypass_json}}}}" \
    "${BASE_URL}/mcp" 2>/dev/null || true)
  SCORE_CLI_RAW=$body
  SCORE_CLI_RPC_ERR=$(printf '%s' "$body" | jq -r '.error.code // empty' 2>/dev/null || true)
  SCORE_CLI_RESULT_TEXT=$(printf '%s' "$body" | jq -r '.result.content[0].text // empty' 2>/dev/null || true)
  # `.field // empty` treats JSON booleans (true/false) as nullish, so a
  # legitimate `"audited": false` would silently round-trip through `// empty`
  # as the empty string. Use `if has(...)` to preserve the boolean payload.
  SCORE_CLI_AUDITED=$(printf '%s' "$SCORE_CLI_RESULT_TEXT" | jq -r 'if has("audited") then .audited|tostring else "" end' 2>/dev/null || true)
  SCORE_CLI_HAS_SC=$(printf '%s' "$SCORE_CLI_RESULT_TEXT" | jq -r '.scorecard != null | tostring' 2>/dev/null || echo "false")
  SCORE_CLI_SOURCE=$(printf '%s' "$SCORE_CLI_RESULT_TEXT" | jq -r '.source // empty' 2>/dev/null || true)
  SCORE_CLI_ANC=$(printf '%s' "$SCORE_CLI_RESULT_TEXT" | jq -r '.anc_version // empty' 2>/dev/null || true)
  SCORE_CLI_NEXT=$(printf '%s' "$SCORE_CLI_RESULT_TEXT" | jq -r '.next_tool // empty' 2>/dev/null || true)
  # `.error` can arrive as:
  #   - missing (no field) -> empty
  #   - an object (`{"code": -1, "message": "..."}`) -> prefer `.code` then `.message`
  #   - a string (sandbox returns `"error": "chain_resolved_no_binary_produced"`) -> use as-is
  # Earlier shape `.error.code // empty` silently swallowed the string form, so a
  # legit sandbox failure surfaced as empty fields with no diagnostic.
  SCORE_CLI_ERR=$(printf '%s' "$SCORE_CLI_RESULT_TEXT" | jq -r '
        if (has("error") | not) or .error == null then ""
        elif (.error | type) == "string" then .error
        elif (.error | type) == "object" then (.error.code // .error.message // (.error | tostring))
        else (.error | tostring)
        end' 2>/dev/null || true)
}

# Grade the most recent do_score_cli_call against a required source:
#   $1  gate label (printed on pass / fail)
#   $2  required source: "fresh-audit" | "live-cache" | "any"
# "any" passes on either fresh-audit OR live-cache (the existing relaxed shape;
# used by the prod-side single-gate path).
grade_score_cli() {
  local label=$1 required=$2
  if [[ "$SCORE_CLI_RPC_ERR" == "-32099" ]]; then
    gate_fail "$label" \
      "JSON-RPC -32099 rate-limit breach (MCP_AUDIT_LIMITER misconfigured OR per-IP KV hourly ceiling consumed)"
    return
  fi
  if [[ -z "$SCORE_CLI_RESULT_TEXT" ]]; then
    gate_fail "$label" "no result body or unexpected envelope: $(printf '%s' "$SCORE_CLI_RAW" | head -c 200)"
    return
  fi
  if [[ -n "$SCORE_CLI_ERR" ]]; then
    gate_fail "$label" "error: $SCORE_CLI_ERR"
    return
  fi
  if [[ "$SCORE_CLI_AUDITED" == "false" && -z "$SCORE_CLI_SOURCE" && -z "$SCORE_CLI_NEXT" ]]; then
    gate_fail "$label" \
      "score_cli started no audit: MCP_LIVE_SCORING_ENABLED is off or SCORE_KV scoring_disabled is set"
    return
  fi
  case "$required" in
    fresh-audit)
      if [[ "$SCORE_CLI_SOURCE" == "fresh-audit" && "$SCORE_CLI_AUDITED" == "true" && "$SCORE_CLI_HAS_SC" == "true" && -n "$SCORE_CLI_ANC" ]]; then
        gate_pass "$label: source=fresh-audit anc=$SCORE_CLI_ANC (full DO path exercised)"
      elif [[ "$SCORE_CLI_SOURCE" == "live-cache" ]]; then
        gate_fail "$label" \
          "expected source=fresh-audit but got live-cache. MCP_LIVE_SCORING_ENABLED off or scoring_disabled set? MCP_CACHE_BYPASS_ALLOWED not bound? (staging env.staging.vars; absent on prod). Or bypass_cache silently ignored by an older deploy."
      else
        gate_fail "$label" \
          "audited=$SCORE_CLI_AUDITED has_scorecard=$SCORE_CLI_HAS_SC source=$SCORE_CLI_SOURCE next_tool=$SCORE_CLI_NEXT anc=$SCORE_CLI_ANC err=$SCORE_CLI_ERR"
      fi
      ;;
    live-cache)
      if [[ "$SCORE_CLI_SOURCE" == "live-cache" && "$SCORE_CLI_AUDITED" == "false" && "$SCORE_CLI_NEXT" == "get_scorecard" ]]; then
        gate_pass "$label: source=live-cache next_tool=get_scorecard (R2 short-circuit exercised)"
      else
        gate_fail "$label" \
          "expected source=live-cache but got audited=$SCORE_CLI_AUDITED source=$SCORE_CLI_SOURCE next_tool=$SCORE_CLI_NEXT (R2 write from the prior call did not land? cache key drift?)"
      fi
      ;;
    any)
      if [[ "$SCORE_CLI_SOURCE" == "fresh-audit" && "$SCORE_CLI_AUDITED" == "true" && "$SCORE_CLI_HAS_SC" == "true" && -n "$SCORE_CLI_ANC" ]]; then
        gate_pass "$label: source=fresh-audit anc=$SCORE_CLI_ANC (full DO path exercised)"
      elif [[ "$SCORE_CLI_SOURCE" == "live-cache" && "$SCORE_CLI_AUDITED" == "false" && "$SCORE_CLI_NEXT" == "get_scorecard" ]]; then
        gate_pass "$label: source=live-cache (cached from prior run; pass --full-cache-coverage to also exercise the live container path via bypass_cache)"
      else
        gate_fail "$label" \
          "audited=$SCORE_CLI_AUDITED has_scorecard=$SCORE_CLI_HAS_SC source=$SCORE_CLI_SOURCE next_tool=$SCORE_CLI_NEXT anc=$SCORE_CLI_ANC err=$SCORE_CLI_ERR"
      fi
      ;;
  esac
}

run_gate_live_audit() {
  if grep -E "^- name: ${MCP_BINARY}$" "$REPO_ROOT/registry.yaml" >/dev/null 2>&1; then
    gate_fail "MCP audit binary selection" "$MCP_BINARY is in registry.yaml; pick another via --mcp-binary"
    return
  fi

  if [[ "$FULL_CACHE_COVERAGE" -eq 1 ]]; then
    # Sub-gate A: cache-miss via bypass_cache. score_cli sees bypass_cache=true
    # AND MCP_CACHE_BYPASS_ALLOWED=true on the Worker, skips both R2 tiers,
    # runs the container DO end-to-end, and writes the cache as a side effect.
    # Consumes one unit of the per-IP audit budget (5 per 60s burst, 5 per
    # hour KV-backed). Expected: source=fresh-audit.
    do_score_cli_call 1 30
    grade_score_cli "live MCP audit on $MCP_BINARY (cache-miss via bypass_cache=true)" fresh-audit
    # Sub-gate B: cache-hit on the same binary. The previous call just wrote
    # the cache, so lookupOnly's R2 tier is now warm. Expected: source=live-cache.
    # Does not consume audit budget (lookupOnly short-circuits before the
    # MCP_AUDIT_LIMITER gate).
    do_score_cli_call 0 31
    grade_score_cli "live MCP audit on $MCP_BINARY (cache-hit, no bypass)" live-cache
  else
    # Single relaxed gate (prod runs; local runs without coverage). Accepts
    # either fresh-audit (uncached binary) or live-cache (R2 short-circuit).
    do_score_cli_call 0 30
    grade_score_cli "live MCP audit on $MCP_BINARY" any
  fi
}

# Main -----------------------------------------------------------------------

header "Live MCP surface against $BASE_URL"
run_check_1_server_card
run_check_2_legacy_initialize
run_check_3_legacy_tools_list
run_check_4_legacy_get_scorecard
run_check_5_modern_tools_list
run_check_6_modern_get_scorecard
run_check_7_malformed_body
if [[ "$CORE_ONLY" -eq 0 ]]; then
  run_gate_symmetry
  run_gate_live_audit
fi

printf "\nRESULT: %d pass / %d fail\n" "$PASS_COUNT" "$FAIL_COUNT"
printf "Response capture dir: %s\n" "$OUT"

emit_summary_or_result

[[ $FAIL_COUNT -eq 0 ]] || exit 1
