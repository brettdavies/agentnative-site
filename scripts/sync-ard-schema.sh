#!/usr/bin/env bash
# Vendor the ARD entry schema (Agentic Resource Discovery v0.91, Appendix
# D.1) into src/data/web-audit/ard-entry.schema.json.
#
# Default behavior: fetches spec/schemas/ard-entry.schema.json from
# ards-project/ard-spec at the pinned commit PINNED_REF below and formats it
# with the repo's Biome config, which the lint gate holds every JSON file
# under src/ to. Formatting changes whitespace only, so the canonical hash the
# drift manifest pins is the upstream file's. The spec repository has no
# releases or tags, so a commit SHA is the only immutable ref; the pin moves
# only by editing PINNED_REF in a reviewed change.
#
# Override behavior (--ref / ARD_SCHEMA_REF): vendors an explicit branch
# HEAD, tag, or commit SHA instead of the pin, to inspect an upstream change
# before re-pinning. The resolved full SHA is always printed so the
# vendoring is traceable; record it in the consumer PR body.
#
# The spec-drift manifest (src/data/standards/watch.yaml, entry
# `ard-entry-schema`) pins the canonical hash of this same file on the spec
# repository's main branch, and tests/standards-drift.test.ts requires the
# two to agree. After vendoring a new commit, copy the hash that
# `bun scripts/standards/check-drift.ts` reports for that entry into its
# `pinned` value, and update PINNED_REF and the manifest comment.
#
# Transport: `gh api` against the GitHub REST contents endpoint, so
# branches, tags, and SHAs take the same code path. Requires `gh`
# authenticated against github.com.
#
# Usage:
#   scripts/sync-ard-schema.sh                  # the pinned commit
#   scripts/sync-ard-schema.sh --ref main       # HEAD of main
#   ARD_SCHEMA_REF=<sha> scripts/sync-ard-schema.sh
#
# Flags:
#   --ref <git-ref>  Branch name, tag, or commit SHA to vendor. Wins over
#                    ARD_SCHEMA_REF.

set -euo pipefail

REPO="ards-project/ard-spec"
SCHEMA_PATH="spec/schemas/ard-entry.schema.json"
PINNED_REF="03063a3c15a16ddf26e9772211b73fec1883590a"
REF="${ARD_SCHEMA_REF:-$PINNED_REF}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ref)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "error: --ref requires a value (branch, tag, or SHA)" >&2
        exit 2
      fi
      REF="$2"
      shift 2
      ;;
    --ref=*)
      REF="${1#--ref=}"
      if [[ -z "$REF" ]]; then
        echo "error: --ref= requires a value (branch, tag, or SHA)" >&2
        exit 2
      fi
      shift
      ;;
    -h | --help)
      sed -n '2,37p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "error: unknown argument: $1" >&2
      echo "       run \`$0 --help\` for usage" >&2
      exit 2
      ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$REPO_ROOT/src/data/web-audit/ard-entry.schema.json"

if ! full_sha="$(gh api "repos/$REPO/commits/$REF" --jq '.sha')"; then
  echo "error: could not resolve \`$REF\` in $REPO" >&2
  echo "       check \`gh auth status\` and network access." >&2
  exit 1
fi

echo "vendoring $SCHEMA_PATH at $REF ($full_sha) from github.com:$REPO"

tmp="$(mktemp)"
trap 'trash "$tmp" 2>/dev/null || true' EXIT
gh api -H "Accept: application/vnd.github.raw" "repos/$REPO/contents/$SCHEMA_PATH?ref=$full_sha" >"$tmp"
cp "$tmp" "$DEST"
(cd "$REPO_ROOT" && bunx biome format --write "$DEST" >/dev/null)

echo "wrote $DEST"
echo
echo "next: review \`git diff\`, then run \`bun test tests/standards-drift.test.ts\`; re-pin the manifest if it fails."
