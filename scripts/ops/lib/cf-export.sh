# shellcheck shell=bash
# Shared by the config export scripts under scripts/ops/; sourced, never run. A caller sets EXPORT_NAME before sourcing
# and calls require_env. Provides ROOT (the repository root), JQ (jq or jaq), die, require_env, cf_get, shape, and
# refuse_identifiers. Credentials reach curl only through a config fed on a process substitution, so neither the token
# nor an identifier appears on argv. Every script writes its files last, so an error in a read or a check leaves
# nothing written.

UA='Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
# shellcheck disable=SC2034  # read by the sourcing script
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
JQ=""

die() { # reason exit_code message next
  printf '%s: %s: %s (nothing was written)\nnext: %s\n' "$EXPORT_NAME" "$1" "$3" "$4" >&2
  exit "$2"
}

require_env() {
  JQ="$(command -v jq || command -v jaq || true)"
  [ -n "$JQ" ] || die missing-jq 3 "neither jq nor jaq is installed" "brew install jq"
  command -v curl >/dev/null || die missing-curl 3 "curl is not installed" "brew install curl"
  [ -n "${CLOUDFLARE_API_TOKEN:-}" ] \
    || die missing-token 3 "CLOUDFLARE_API_TOKEN is empty or unset" \
      "export it for this one command from the config export token (docs/runbooks/sitewide-analytics.md § Credentials); an empty value means the 1Password read before this command failed"
  [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] \
    || die missing-account-id 3 "CLOUDFLARE_ACCOUNT_ID is not set" \
      "export CLOUDFLARE_ACCOUNT_ID for this one command; the dashboard's account overview shows it"
}

redact() { # text -> the text without the account id, the token, or any 32-hex identifier
  local text="$1"
  text="${text//"$CLOUDFLARE_ACCOUNT_ID"/<account>}"
  text="${text//"$CLOUDFLARE_API_TOKEN"/<token>}"
  sed -E 's/[0-9a-fA-F]{32}/<id>/g' <<<"$text"
}

cf_get() { # path under /client/v4, then the export file the read fills; prints the response body
  local out body status
  out="$(
    curl -q -K <(
      printf 'url = "https://api.cloudflare.com/client/v4%s"\n' "$1"
      printf 'header = "Authorization: Bearer %s"\n' "$CLOUDFLARE_API_TOKEN"
      printf 'user-agent = "%s"\n' "$UA"
      printf 'silent\nshow-error\n'
      printf 'write-out = "\\n%%{http_code}"\n'
    )
  )" || die api-unreachable 4 "the request for $2 did not complete" "check the network, then rerun"
  status="${out##*$'\n'}"
  body="${out%$'\n'*}"
  if ! printf '%s' "$body" | "$JQ" -e '.success == true' >/dev/null 2>&1; then
    printf '%s' "$body" | "$JQ" -e . >/dev/null 2>&1 \
      || die api-error 4 "Cloudflare answered HTTP $status for $(redact "${1%%\?*}") ($2) with a body that is not JSON" \
        "retry the command; an HTTP 5xx or a gateway page is Cloudflare's, not the token's"
    local detail codes
    detail="$(redact "$(printf '%s' "$body" | "$JQ" -r '[.errors[]?.message] | join("; ")' 2>/dev/null || true)")"
    codes="$(printf '%s' "$body" | "$JQ" -r '[.errors[]?.code | tostring] | join(", ")' 2>/dev/null || true)"
    die api-error 4 "Cloudflare refused the read of $(redact "${1%%\?*}") for $2 (code ${codes:-none}, HTTP $status): ${detail:-no error detail}" \
      "check the token's permission groups in docs/runbooks/sitewide-analytics.md § Credentials"
  fi
  printf '%s' "$body"
}

shape() { # export file the response fills
  die unexpected-shape 4 "the response for $1 lacks a field this export names" \
    "compare the response with this script's projection of $1"
}

refuse_identifiers() { # file content [file content]..., or one assembled output
  local file="the export"
  while [ "$#" -gt 0 ]; do
    if [ "$#" -ge 2 ]; then
      file="$1"
      shift
    fi
    if grep -Eq '[0-9a-fA-F]{32}' <<<"$1"; then
      die identifier-in-output 4 "a 32-character hex string would be written to $file" \
        "find the field that carries it, then project around it in this script"
    fi
    shift
  done
}
