#!/usr/bin/env bash
# scripts/ops/export-anc-dev-config.sh
#
# Writes .cloudflare/anc-dev/ from the live Cloudflare account: the anc.dev zone's DNS records and DNSSEC status, a named
# list of zone settings, the bot-management switches, and the Turnstile widget "anc.dev - prod" (name, mode, domains).
# The directory is an export of live state; nothing applies it.
# Operator steps and refresh guidance: docs/runbooks/sitewide-analytics.md § Config export.
#
# Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment: the config export token, which reads the
# anc.dev zone (Zone, DNS, Zone Settings, Bot Management) and the account's Turnstile sites. Neither reaches argv.
#
# Every output is built from named fields, so a field the API adds later cannot reach the repo. Output carries no
# identifier, timestamp, sitekey, or secret. A record whose content holds a 32-hex string is written with its content
# withheld; any other 32-hex string in the output stops the run.
#
# Exit: 0 written, 3 usage or prerequisite missing, 4 export refused or Cloudflare error.
set -euo pipefail

EXPORT_NAME=export-anc-dev-config
export EXPORT_NAME
# shellcheck source=lib/cf-export.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/cf-export.sh"

case "${1:-}" in
  "") ;;
  -h | --help)
    sed -n '2,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    die invalid-argument 3 "this export takes no arguments" "scripts/ops/export-anc-dev-config.sh"
    ;;
esac
require_env

ZONE_NAME="anc.dev"
WIDGET_NAME="anc.dev - prod"
DEST="$ROOT/.cloudflare/anc-dev"
SETTINGS='["always_use_https","automatic_https_rewrites","brotli","browser_cache_ttl","early_hints","http3","0rtt","min_tls_version","security_header","security_level","ssl","tls_1_3"]'

paged() { # list_json label -> fail when the list spans more than one page
  printf '%s' "$1" | "$JQ" -e '(.result_info.total_count // 0) <= (.result | length)' >/dev/null \
    || die list-paged 4 "the $2 list spans more than one page" "extend the script to page before exporting"
}

zones="$(cf_get "/zones?name=$ZONE_NAME" zone)"
# shellcheck disable=SC2016  # $n is a jq variable
zone_id="$(printf '%s' "$zones" | "$JQ" -r --arg n "$ZONE_NAME" '[.result[] | select(.name == $n)] | if length == 1 then .[0].id else empty end')"
[ -n "$zone_id" ] || die resource-not-found 4 "no single zone named $ZONE_NAME" "check the token's zone scope (docs/runbooks/sitewide-analytics.md § Credentials)"
[[ "$zone_id" =~ ^[0-9a-f]{32}$ ]] || shape zone

dns="$(cf_get "/zones/$zone_id/dns_records?per_page=100" dns.json)"
paged "$dns" "DNS record"
dnssec="$(cf_get "/zones/$zone_id/dnssec" dns.json)"

# shellcheck disable=SC2016  # $z and $s are jq variables
dns_json="$(printf '%s' "$dns" | "$JQ" --arg z "$ZONE_NAME" --argjson s "$(printf '%s' "$dnssec" | "$JQ" '{status: .result.status}')" '
  def hex: test("[0-9a-fA-F]{32}");
  def withheld: (.content | hex) or (.proxied == true and ((.meta // {}).origin_worker_id == null));
  def owner:
    (.meta // {}) as $m
    | if $m.email_routing == true then "Cloudflare Email Sending (read-only)"
      elif $m.origin_worker_id != null then "Worker custom domain (read-only)"
      elif .type == "SVCB" and (.name | endswith("._agents." + $z)) then "scripts/dns-aid/publish-anc-dev.sh"
      else "added by hand" end;
  {
    zone: $z,
    dnssec: $s,
    records: ([.result[] | (
      {type, name}
      + (if .type == "MX" then {priority} else {} end)
      + (if withheld then {content: null, content_withheld: true} else {content} end)
      + {ttl, proxied, comment, owner: owner}
    )] | sort_by([.type, .name, (.priority // 0), (.content // "")]))
  }' 2>/dev/null)" || shape dns.json

settings="$(cf_get "/zones/$zone_id/settings" zone-settings.json)"
# shellcheck disable=SC2016  # $names is a jq variable
settings_json="$(printf '%s' "$settings" | "$JQ" --argjson names "$SETTINGS" '
  .result as $all
  | $names
  | map(. as $id
      | ([$all[] | select(.id == $id)]) as $hit
      | if ($hit | length) != 1 then error("missing setting " + $id) else $hit[0].value end
      | . as $v
      | if $id == "security_header" then
          {strict_transport_security: ($v.strict_transport_security | {enabled, max_age, include_subdomains, preload, nosniff})}
        elif ($v | type) as $t | $t == "string" or $t == "number" or $t == "boolean" then $v
        else error("setting " + $id + " is not a scalar") end
      | {key: $id, value: .})
  | from_entries')" \
  || die resource-not-found 4 "a named zone setting is missing or has an unexpected shape" \
    "check the setting names in this script against the zone's settings"

bot="$(cf_get "/zones/$zone_id/bot_management" bot-management.json)"
bot_json="$(printf '%s' "$bot" | "$JQ" '.result | {fight_mode, ai_bots_protection, crawler_protection, is_robots_txt_managed}' 2>/dev/null)" \
  || shape bot-management.json

widgets="$(cf_get "/accounts/$CLOUDFLARE_ACCOUNT_ID/challenges/widgets?per_page=100" turnstile.json)"
paged "$widgets" "Turnstile widget"
# shellcheck disable=SC2016  # $n is a jq variable
turnstile_json="$(printf '%s' "$widgets" | "$JQ" --arg n "$WIDGET_NAME" '
  [.result[] | select(.name == $n)] | if length == 1 then .[0] | {name, mode, domains: (.domains | sort)} else empty end' 2>/dev/null)" \
  || shape turnstile.json
[ -n "$turnstile_json" ] || die resource-not-found 4 "no single Turnstile widget named $WIDGET_NAME" \
  "check the widget's name in the dashboard, then in this script"

refuse_identifiers dns.json "$dns_json" zone-settings.json "$settings_json" bot-management.json "$bot_json" \
  turnstile.json "$turnstile_json"

mkdir -p "$DEST"
printf '%s\n' "$dns_json" >"$DEST/dns.json"
printf '%s\n' "$settings_json" >"$DEST/zone-settings.json"
printf '%s\n' "$bot_json" >"$DEST/bot-management.json"
printf '%s\n' "$turnstile_json" >"$DEST/turnstile.json"
printf 'wrote %s\n' "${DEST#"$ROOT"/}"
