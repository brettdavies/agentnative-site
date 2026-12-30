#!/usr/bin/env bash
# Deploys the og:video render Worker (anc-og-render) for one environment.
#
#   scripts/og/deploy-render.sh <staging|production>
#
# Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID, or wrangler logged in.

set -euo pipefail

case "${1:-}" in
  staging) ENV_FLAGS=(--env staging) ;;
  production) ENV_FLAGS=(--env=) ;;
  *)
    echo "usage: scripts/og/deploy-render.sh <staging|production>" >&2
    exit 2
    ;;
esac

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONFIG="$REPO_ROOT/src/og-render/wrangler.jsonc"
# shellcheck source=scripts/og/wrangler-deploy.sh
source "$REPO_ROOT/scripts/og/wrangler-deploy.sh"
wrangler_deploy --config "$CONFIG" "${ENV_FLAGS[@]}"
