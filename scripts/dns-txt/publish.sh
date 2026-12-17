#!/usr/bin/env bash
# Write one TXT record at <name> without touching any other record there.
#
# Usage:
#   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... scripts/dns-txt/publish.sh <name> <prefix> <content>
#
# <name> is the full record name (two or more labels, such as _glama-claim.anc.dev)
# and <content> starts with <prefix>, so the record the script writes is the one
# a rerun finds again.
#
# The script lists the TXT records at <name> and acts on those whose content
# starts with <prefix>, after stripping one pair of surrounding double quotes
# from each record's content (a record entered with quotes in the dashboard
# still matches, so a rerun never adds a duplicate):
#   none  -> creates one record carrying <content>
#   one   -> updates that record, by id
#   more  -> stops
# No other record is read for anything but its listing, and nothing is deleted.
# An update replaces the record whole, so its TTL returns to automatic and any
# comment or tags on it are dropped.
#
# Every refusal prints `reason:` and `next:` lines and exits non-zero:
#   2  missing-input     an env value or argument is absent
#   2  invalid-input     <name> is not a full record name, or <content> does not start with <prefix>
#   3  ambiguous-match   more than one record carries the prefix
#   4  cloudflare-error  the API refused a call, or did not answer
# After a cloudflare-error a rerun is safe: the listing precedes every write.
#
# The token goes to curl through its config on stdin, so it never appears in
# a process listing. curl runs with -q so a ~/.curlrc cannot echo the
# Authorization header into an error line, and the zone id is left out of every
# message the script prints.

set -euo pipefail

API_BASE="https://api.cloudflare.com/client/v4"
USAGE="scripts/dns-txt/publish.sh <name> <prefix> <content>"

refuse() {
  local code="$1" reason="$2" message="$3" next="$4"
  {
    echo "error: ${message}"
    echo "reason: ${reason}"
    echo "next: ${next}"
  } >&2
  exit "$code"
}

NAME="${1:-}"
PREFIX="${2:-}"
CONTENT="${3:-}"
ZONE_ID="${CLOUDFLARE_ZONE_ID:-}"
API_TOKEN="${CLOUDFLARE_API_TOKEN:-}"

[[ -n "$API_TOKEN" ]] || refuse 2 missing-input "CLOUDFLARE_API_TOKEN is not set" \
  "export CLOUDFLARE_API_TOKEN with Zone.DNS Edit on the zone, then rerun: ${USAGE}"
[[ -n "$ZONE_ID" ]] || refuse 2 missing-input "CLOUDFLARE_ZONE_ID is not set" \
  "export CLOUDFLARE_ZONE_ID with the zone's id, then rerun: ${USAGE}"
[[ -n "$NAME" ]] || refuse 2 missing-input "the name argument is missing" "rerun with all three arguments: ${USAGE}"
[[ -n "$PREFIX" ]] || refuse 2 missing-input "the prefix argument is missing" "rerun with all three arguments: ${USAGE}"
[[ -n "$CONTENT" ]] || refuse 2 missing-input "the content argument is missing" "rerun with all three arguments: ${USAGE}"
[[ "$NAME" =~ ^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$ ]] || refuse 2 invalid-input \
  "the name ${NAME} is not a full record name" \
  "pass the name as the dashboard shows it, such as _glama-claim.anc.dev: ${USAGE}"
[[ "$CONTENT" == "$PREFIX"* ]] || refuse 2 invalid-input "the content does not start with the prefix ${PREFIX}" \
  "pass a prefix that begins the content, so a rerun finds the record this run writes: ${USAGE}"

RECORDS_URL="${API_BASE}/zones/${ZONE_ID}/dns_records"

# shown <text>: the text with the zone id left out, for every message the script prints.
shown() { printf '%s' "${1//"$ZONE_ID"/<zone-id>}"; }

# cf_call <method> <url> [<json body>]: prints the response body, or refuses with the cloudflare-error reason.
cf_call() {
  local method="$1" url="$2" body="${3:-}" response
  local args=(-q -sS -g -K - -X "$method")
  [[ -n "$body" ]] && args+=(-H "Content-Type: application/json" -d "$body")
  if ! response="$(curl "${args[@]}" "$url" <<<"header = \"Authorization: Bearer ${API_TOKEN}\"" 2>&1)"; then
    refuse 4 cloudflare-error "$(shown "${method} ${url} did not complete: ${response}")" \
      "check the network and the token, then rerun: ${USAGE} (the listing precedes every write, so a rerun is safe)"
  fi
  if ! jq -e . >/dev/null 2>&1 <<<"$response"; then
    refuse 4 cloudflare-error "$(shown "${method} ${url} did not return JSON: ${response}")" \
      "wait a minute and rerun: ${USAGE} (the listing precedes every write, so a rerun is safe)"
  fi
  if ! jq -e '.success == true' >/dev/null 2>&1 <<<"$response"; then
    refuse 4 cloudflare-error "$(shown "${method} ${url} was refused: ${response}")" \
      "fix what the body names, then rerun: ${USAGE} (the listing precedes every write, so a rerun is safe)"
  fi
  printf '%s' "$response"
}

LISTING="$(cf_call GET "${RECORDS_URL}?type=TXT&name=${NAME}&per_page=1000")"

MATCH_IDS="$(jq -r --arg prefix "$PREFIX" --arg name "$NAME" '
  .result[]
  | select(.type == "TXT" and (.name | ascii_downcase) == ($name | ascii_downcase))
  | select((.content | if (length >= 2 and startswith("\"") and endswith("\"")) then .[1:-1] else . end) | startswith($prefix))
  | .id' <<<"$LISTING")"
MATCH_COUNT="$(grep -c . <<<"$MATCH_IDS" || true)"

PAYLOAD="$(jq -nc --arg name "$NAME" --arg content "$CONTENT" '{type: "TXT", name: $name, content: $content, ttl: 1}')"

case "$MATCH_COUNT" in
  0)
    cf_call POST "$RECORDS_URL" "$PAYLOAD" >/dev/null
    echo "created TXT ${NAME}"
    ;;
  1)
    cf_call PUT "${RECORDS_URL}/${MATCH_IDS}" "$PAYLOAD" >/dev/null
    echo "updated TXT ${NAME} (${MATCH_IDS})"
    ;;
  *)
    refuse 3 ambiguous-match "${MATCH_COUNT} TXT records at ${NAME} start with ${PREFIX}: $(tr '\n' ' ' <<<"$MATCH_IDS" | sed 's/ $//')" \
      "the operator picks the record that stays and deletes the others in the Cloudflare dashboard (this script deletes nothing), then rerun: ${USAGE}"
    ;;
esac
