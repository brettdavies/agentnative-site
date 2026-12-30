# shellcheck shell=bash
# Sourced by the scripts that may deploy a Worker for the first time.
#
# A Worker's first deploy uploads the script, then reads the Worker back from
# the Workers API to settle its workers.dev subdomain. That read can lag the
# upload and answer 10007 ("This Worker does not exist on your account"),
# which wrangler does not retry. The upload has landed by then, so the same
# deploy after a wait completes it; any other failure fails at once.

# wrangler_deploy <wrangler deploy argument>...
wrangler_deploy() {
  local waits log status attempt=0
  read -ra waits <<<"${OG_DEPLOY_RETRY_WAITS:-15 30 45}"
  log=$(mktemp)
  while :; do
    status=0
    bunx wrangler deploy "$@" 2>&1 | tee "$log" || status=$?
    if [[ "$status" -eq 0 ]] || ! grep -q 'code: 10007' "$log" || [[ "$attempt" -ge "${#waits[@]}" ]]; then
      rm -f "$log"
      return "$status"
    fi
    echo "wrangler_deploy: the Workers API does not list the uploaded Worker yet; deploying again in ${waits[$attempt]} s" >&2
    sleep "${waits[$attempt]}"
    attempt=$((attempt + 1))
  done
}
