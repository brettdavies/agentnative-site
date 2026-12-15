#!/usr/bin/env bash
# scripts/ops/export-telemetry-lake.sh <staging|production>
#
# Writes .cloudflare/telemetry-lake/<env>/ from the live Cloudflare account: the lake's stream, sink, pipeline SQL,
# Logpush job, and catalog maintenance config. The directory is an export of live state; nothing applies it.
# Operator steps and refresh guidance: docs/runbooks/sitewide-analytics.md § Config export.
#
# Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment. Neither reaches argv: curl reads its URL
# and header from a config fed through a process substitution. The token is the config export token: Pipelines Read
# with Workers Scripts Read (Pipelines lists answer code 100 without it), Logs Write (Cloudflare has no Logpush
# read permission), and Workers R2 Data Catalog Read. A refused read stops the run and names its file and code.
#
# Every output is built from named fields, so a field the API adds later cannot reach the repo. Output carries no
# identifier, timestamp, or credential; the script refuses to write if a 32-hex string appears anywhere in it.
#
# Exit: 0 written, 3 usage or prerequisite missing, 4 export refused or Cloudflare error.
set -euo pipefail

UA='Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

die() { # reason exit_code message next
  printf 'export-telemetry-lake: %s: %s\nnext: %s\n' "$1" "$3" "$4" >&2
  exit "$2"
}

case "${1:-}" in
  staging)
    BUCKET="anc-telemetry-lake-staging"
    ;;
  production)
    BUCKET="anc-telemetry-lake"
    ;;
  -h | --help)
    sed -n '2,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    die invalid-environment 3 "pass the environment: staging or production" \
      "scripts/ops/export-telemetry-lake.sh staging"
    ;;
esac
ENVIRONMENT="$1"

JQ="$(command -v jq || command -v jaq || true)"
[ -n "$JQ" ] || die missing-jq 3 "neither jq nor jaq is installed" "brew install jq"
command -v curl >/dev/null || die missing-curl 3 "curl is not installed" "brew install curl"
[ -n "${CLOUDFLARE_API_TOKEN:-}" ] \
  || die missing-token 3 "CLOUDFLARE_API_TOKEN is empty or unset" \
    "export it for this one command from the config export token (docs/runbooks/sitewide-analytics.md § Credentials); an empty value means the 1Password read before this command failed"
[ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] \
  || die missing-account-id 3 "CLOUDFLARE_ACCOUNT_ID is not set" \
    "export CLOUDFLARE_ACCOUNT_ID for this one command; the dashboard's account overview shows it"

STREAM="anc_telemetry_${ENVIRONMENT}_stream"
SINK="anc_telemetry_${ENVIRONMENT}_sink"
PIPELINE="anc_telemetry_${ENVIRONMENT}"
JOB="anc_telemetry_${ENVIRONMENT}"
DEST="$ROOT/.cloudflare/telemetry-lake/$ENVIRONMENT"

api() { # path under /accounts/<id>, then the export file the read fills
  local body
  body="$(
    curl -q -K <(
      printf 'url = "https://api.cloudflare.com/client/v4/accounts/%s%s"\n' "$CLOUDFLARE_ACCOUNT_ID" "$1"
      printf 'header = "Authorization: Bearer %s"\n' "$CLOUDFLARE_API_TOKEN"
      printf 'user-agent = "%s"\n' "$UA"
      printf 'silent\nshow-error\n'
    )
  )" || die api-unreachable 4 "the request for $1 did not complete" "check the network, then rerun"
  if ! printf '%s' "$body" | "$JQ" -e '.success == true' >/dev/null 2>&1; then
    local detail codes
    detail="$(printf '%s' "$body" | "$JQ" -r '[.errors[]?.message] | join("; ")' 2>/dev/null || true)"
    codes="$(printf '%s' "$body" | "$JQ" -r '[.errors[]?.code | tostring] | join(", ")' 2>/dev/null || true)"
    die api-error 4 "Cloudflare refused the read of ${1%%\?*} for $2 (code ${codes:-none}): ${detail:-no error detail}" \
      "check the token's permission groups in docs/runbooks/sitewide-analytics.md § Credentials"
  fi
  printf '%s' "$body"
}

shape() { # export file the response fills
  die unexpected-shape 4 "the response for $1 lacks a field this export names" \
    "compare the response with this script's projection of $1"
}

pick() { # list_json name label -> the one result whose name matches
  local one
  # shellcheck disable=SC2016  # $n is a jq variable
  one="$(printf '%s' "$1" | "$JQ" -c --arg n "$2" '
    if (.result_info.total_count // 0) > (.result | length) then error("paged") else . end
    | [.result[] | select(.name == $n)]')" \
    || die list-paged 4 "the $3 list spans more than one page" "extend the script to page before exporting"
  [ "$(printf '%s' "$one" | "$JQ" 'length')" = 1 ] \
    || die resource-not-found 4 "no single $3 named $2" \
      "stand the lake up for $ENVIRONMENT first (docs/runbooks/sitewide-analytics.md)"
  printf '%s' "$one" | "$JQ" '.[0]'
}

streams="$(api /pipelines/v1/streams stream.json)"
sinks="$(api /pipelines/v1/sinks sink.json)"
pipelines="$(api /pipelines/v1/pipelines pipeline.sql)"
jobs="$(api /logpush/jobs logpush-job.json)"
stream="$(pick "$streams" "$STREAM" stream)"
sink="$(pick "$sinks" "$SINK" sink)"
pipeline="$(pick "$pipelines" "$PIPELINE" pipeline)"
job="$(pick "$jobs" "$JOB" "Logpush job")"
catalog="$(api "/r2-catalog/$BUCKET/maintenance-configs" catalog.json)"

[ "$(printf '%s' "$job" | "$JQ" -r '.dataset')" = workers_trace_events ] \
  || die unexpected-dataset 4 "the Logpush job $JOB reads a dataset other than workers_trace_events" \
    "inspect the job in the dashboard before exporting"

unknown_options="$(printf '%s' "$job" | "$JQ" -r '[.output_options | keys[] | select(. != "field_names" and . != "timestamp_format")] | join(", ")' 2>/dev/null)" || shape logpush-job.json
[ -z "$unknown_options" ] \
  || die unexpected-output-option 4 "the job carries output_options keys the export does not name: $unknown_options" \
    "review them, then add them to this script's job projection"

stream_json="$(printf '%s' "$stream" | "$JQ" '{
  name,
  format: {type: .format.type, timestamp_format: .format.timestamp_format},
  http: {enabled: .http.enabled, authentication: .http.authentication, cors: .http.cors},
  worker_binding: {enabled: .worker_binding.enabled},
  schema: {fields: [.schema.fields[] | {name, type, required}
    + (if .items then {items: {type: .items.type, required: .items.required}} else {} end)]}
}' 2>/dev/null)" || shape stream.json

sink_json="$(printf '%s' "$sink" | "$JQ" '{
  name,
  type,
  format: {type: .format.type, compression: .format.compression},
  config: {
    bucket: .config.bucket,
    namespace: .config.namespace,
    table_name: .config.table_name,
    rolling_policy: {
      file_size_bytes: .config.rolling_policy.file_size_bytes,
      interval_seconds: .config.rolling_policy.interval_seconds
    }
  }
}' 2>/dev/null)" || shape sink.json

pipeline_sql="$(printf '%s' "$pipeline" | "$JQ" -er '.sql | strings' 2>/dev/null)" || shape pipeline.sql

job_json="$(printf '%s' "$job" | "$JQ" '
  def placeholder:
    if . == "pipeline_id" then "<pipeline id>"
    elif . == "header_Authorization" then "<secret: stream token>"
    else "<redacted>" end;
  {
    name,
    dataset,
    enabled,
    kind,
    frequency,
    max_upload_bytes,
    max_upload_records,
    max_upload_interval_seconds,
    output_options: {
      field_names: .output_options.field_names,
      timestamp_format: .output_options.timestamp_format
    },
    filter,
    destination_conf: (
      (.destination_conf | split("://")[0]) + "://<stream ingest host>?"
      + ([.destination_conf | sub("^[^?]*\\??"; "") | split("&")[] | select(length > 0) | split("=")[0]]
         | sort | map(. + "=" + (. | placeholder)) | join("&"))
    )
  }' 2>/dev/null)" || shape logpush-job.json

# shellcheck disable=SC2016  # $b is a jq variable
catalog_json="$(printf '%s' "$catalog" | "$JQ" --arg b "$BUCKET" '.result | {
  bucket: $b,
  credential_status,
  maintenance_config: {
    interval: .maintenance_config.interval,
    compaction: {
      state: .maintenance_config.compaction.state,
      target_size_mb: .maintenance_config.compaction.target_size_mb
    },
    snapshot_expiration: {
      state: .maintenance_config.snapshot_expiration.state,
      min_snapshots_to_keep: .maintenance_config.snapshot_expiration.min_snapshots_to_keep,
      max_snapshot_age: .maintenance_config.snapshot_expiration.max_snapshot_age
    }
  }
}' 2>/dev/null)" || shape catalog.json

everything="$stream_json$sink_json$pipeline_sql$job_json$catalog_json"
if grep -Eq '[0-9a-fA-F]{32}' <<<"$everything"; then
  die identifier-in-output 4 "a 32-character hex string would be written, so nothing was written" \
    "find the field that carries it, then project around it in this script"
fi

mkdir -p "$DEST"
printf '%s\n' "$stream_json" >"$DEST/stream.json"
printf '%s\n' "$sink_json" >"$DEST/sink.json"
printf '%s\n' "$pipeline_sql" >"$DEST/pipeline.sql"
printf '%s\n' "$job_json" >"$DEST/logpush-job.json"
printf '%s\n' "$catalog_json" >"$DEST/catalog.json"
printf 'wrote %s\n' "${DEST#"$ROOT"/}"
