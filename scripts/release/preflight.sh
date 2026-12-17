#!/usr/bin/env bash
# Canonical version: 2026.11.03 (generic)
#
# Run release preflight gates against the current checkout, plus the chosen
# preflight target environment (--env local or --env staging; default staging).
#
# Usage:
#   scripts/release/preflight.sh <subcommand>
#
# Subcommands:
#   drift     Branch drift: what main carries that dev never received (delegated to drift.sh).
#             Not env-dependent.
#   surface   Establish surface: dev's commits since the last release synced back, files changed
#             since its tag, breaking markers. SKIPs while the repo has no `v*` tag. Not
#             env-dependent.
#   coord     Cross-repo coordination — vendored spec VERSION, Dockerfile
#             anc release URL + tarball sha, and (when docker is available) the anc each wrangler.jsonc
#             container pin bakes (production and staging) vs the Dockerfile's, plus the staging pin's
#             anc vocabulary vs the Worker's invocation site. Not env-dependent.
#   build     bun run build + the skill package identity gate (a changed package needs a higher
#             skill/agent-native-cli/VERSION than production serves) + scorecard corpus integrity
#             + badge SVGs + markdown twins. Local only.
#   do-smoke  Live-scoring DO smoke against the --env target.
#               - staging: hits agentnative-site-staging through CF Access (reads the service
#                 token from 1Password via the /1password skill).
#               - local:   hits $LOCAL_URL (no auth); requires `bunx wrangler dev --env staging
#                 --local` running in another terminal.
#   mcp       Live MCP suite against the --env target. Three gates: transport + 9-tool surface,
#             registry-tier symmetry contract, live audit via score_cli against $MCP_BINARY.
#             Same env semantics as do-smoke. Always passes --full-cache-coverage to mcp-smoke.sh
#             so the live-audit gate runs as two sub-gates: cache-miss via bypass_cache=true
#             (asserts source=fresh-audit) + cache-hit on the same binary without bypass
#             (asserts source=live-cache). Both paths must produce their expected outcome; the
#             cache-miss leg requires MCP_CACHE_BYPASS_ALLOWED bound at the Worker (staging-only).
#   dist      Distribution surfaces against the --env target: the
#             skill.json served version vs skill/agent-native-cli/VERSION, and the served archive's SHA-256
#             vs the record's digest. The X-Robots-Tag: noindex check runs only in
#             staging mode (the staging-host guard does not fire for localhost in local mode).
#   e2e       The four live-staging Playwright projects against the --env target: staging-mcp,
#             edge-hit, web-audit, web-audit-webkit. These are the browser-level and edge-level
#             contracts no curl gate reaches, and deep-check runs them on a schedule against main,
#             so they validate the PREVIOUS release unless a release runs them itself. Staging mode
#             stages CF Access from 1Password into the env vars the specs read. SKIPs in local mode:
#             the specs target a deployed Worker, and edge-hit asserts skip-Worker cache classes
#             wrangler dev cannot produce. After them, the og-cards smoke (scripts/og/smoke.sh)
#             deploys a fixture Worker on fresh og-*.anc.dev hosts, audits each one, and checks the
#             scorecard card the target draws for it; it needs wrangler logged in with Workers
#             write on the anc.dev zone.
#   changelog-sections
#             No PR this release carries leaves its changelog entry to its title for want of a
#             ## Changelog section (generate-changelog.py --audit-sections). Not env-dependent.
#   mechanics Release mechanics sanity: leak check (no guarded paths in the diff vs origin/main),
#             unguarded docs the release adds to main, CHANGELOG.md's top section names this
#             release's deploy stamp (site-version.sh --verify), both site Workers hold the
#             CLIENT_IP_HMAC_SECRET secret (SKIPs when wrangler is not logged in), and diff-B
#             against the commit that stamp names (origin/dev without one), filtered by the
#             guarded set. Not env-dependent.
#   all       Run every above sequentially, drift first. Sub-gates within each section continue past
#             individual failures so the operator sees the full picture; the script exits 1 if any
#             gate failed.
#
# Flags:
#   --env <env>          Preflight target: `staging` (default) or `local`. Also honored as $ENV.
#                        Drives do-smoke, mcp, and dist URL + auth selection.
#   --tag <tag>          Override LAST_TAG resolution for `surface` (default: the newest `v[0-9]*` tag).
#   --binary <name>      Fresh non-registry binary for do-smoke (default: $BINARY or `emoj`). The name
#                        resolves to a GitHub owner/repo via do_fixture_repo (emoj -> sindresorhus/emoj,
#                        cowsay -> piuccio/cowsay; otherwise sindresorhus/<name>).
#   --mcp-binary <name>  Fresh non-registry binary for mcp audit (default: $MCP_BINARY or `figlet`)
#   --staging-url <url>  Override staging URL (default: STAGING_URL_DEFAULT from release.env)
#   --local-url <url>    Override local wrangler dev URL (default: http://localhost:8787)
#
# Environment:
#   PRODUCTION_URL       Production origin the build gate reads /skill.json from (default: https://anc.dev)
#   CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET
#                        Not read: the gates read the service token from 1Password. Exported, they make
#                        the script restart without them in its environment, with one notice line on
#                        stderr, so no child can read them
#
# Exit codes:
#   0 = all gates passed (or skipped with reason)
#   1 = one or more gates failed
#   2 = setup error (missing required dependency, unauthenticated gh, etc.)
#
# Dependencies:
#   - bun, bunx, git, gh, jq, jaq, curl, grep on PATH
#   - uv (changelog-sections runs scripts/generate-changelog.py, which starts through `uv run --script`)
#   - docker (optional; coord's pull-and-inspect gate skips if absent)
#   - wrangler, on PATH or in node_modules (mechanics' secret check skips when not logged in)
#   - ~/.claude/skills/1password/scripts/read_field.sh (for --env staging CF Access token)
#
# Companion to scripts/release/postflight.sh (runs AFTER release/* merges to main). Postflight
# uses --env staging|prod with the same shape.

set -euo pipefail
# +x keeps the Access token out of a trace. +a keeps allexport from exporting it when
# this script assigns it.
{ set +ax; } 2>/dev/null

# A name the caller exports stays exported when assigned, and these hold the token.
export -n ACCESS_HEADERS cid csec

# Shared output helpers, gate counters, dependency checks ------------------
#
# Each gate reads the token from 1Password and gives it only to the child that
# needs it. _lib.sh comes first, by parameter expansion rather than dirname,
# because sourcing it restarts this script without a token the caller exported,
# which would otherwise stay readable in this process's /proc/<pid>/environ, and
# no child may start before that.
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
readonly DEFAULT_LOCAL_URL="http://localhost:8787"
readonly SKILL_TREE="skill/agent-native-cli"
PRODUCTION_URL="${PRODUCTION_URL:-https://anc.dev}"

. "$REPO_ROOT/scripts/release/skill-hash.sh"

# Argument parsing -----------------------------------------------------------

SUBCMD=""
LAST_TAG=""
BINARY="${BINARY:-emoj}"
MCP_BINARY="${MCP_BINARY:-figlet}"
ENV="${ENV:-staging}"
STAGING_URL=""
LOCAL_URL="$DEFAULT_LOCAL_URL"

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
    --binary)
      BINARY="$2"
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
    --local-url)
      LOCAL_URL="$2"
      shift 2
      ;;
    --tag)
      LAST_TAG="$2"
      shift 2
      ;;
    -h | --help) usage 0 ;;
    drift | surface | coord | build | do-smoke | mcp | dist | e2e | changelog-sections | mechanics | all)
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

case "$ENV" in
  local | staging) ;;
  *)
    echo "invalid --env: $ENV (must be 'local' or 'staging')" >&2
    exit 2
    ;;
esac

# Derived per-env values used by gate_do_smoke, gate_mcp, gate_dist.
case "$ENV" in
  staging)
    ENV_URL="${STAGING_URL:-${STAGING_URL_DEFAULT:-}}"
    ENV_AUTH_NEEDED=1
    ;;
  local)
    ENV_URL="$LOCAL_URL"
    ENV_AUTH_NEEDED=0
    ;;
esac
[[ -n "$ENV_URL" ]] || {
  echo "no $ENV URL: pass --staging-url or set STAGING_URL_DEFAULT in scripts/release/release.env" >&2
  exit 2
}

# Playwright prints a failed request's headers, and a failed gate's tail reaches
# the operator's terminal and any agent transcript reading it.
redact_access_cookie() {
  sed -E 's/(CF_Authorization=)[^;[:space:]]+/\1<redacted>/g'
}

# 1Password helpers (read-only) ---------------------------------------------

read_op_field() {
  [[ -x "$OP_SKILL/read_field.sh" ]] || {
    echo "1Password skill not found at $OP_SKILL" >&2
    return 2
  }
  "$OP_SKILL/read_field.sh" "$1" "$2" 2>/dev/null
}

# Holds the CF Access service token in ACCESS_HEADERS as curl config lines, handed to curl
# through a process substitution, because an EXIT trap cannot clean up a file after a
# SIGKILL, and config lines never reach argv. An empty config is a no-op.
ACCESS_HEADERS=""
stage_cf_access_headers() {
  local cid csec
  cid=$(read_op_field "$OP_ITEM_TOKEN" client_id) || return 1
  csec=$(read_op_field "$OP_ITEM_TOKEN" client_secret) || return 1
  [[ -n "$cid" && -n "$csec" ]] || return 1
  printf -v ACCESS_HEADERS 'header = "CF-Access-Client-Id: %s"\nheader = "CF-Access-Client-Secret: %s"\n' "$cid" "$csec"
}

# Gate: drift (delegated to drift.sh) ----------------------------------------
#
# Security PRs, hotfixes, and config edits land on main first. The release
# branch is cut from main and then takes dev's tree, so anything main holds
# that dev never received is reverted by the release or collides with it.
# drift.sh lists that set (commits since the last release whose changes dev
# lacks, .github/ parity, and lockfile packages main resolves newer) and
# fails while any exist. Run it before cutting the release branch.

gate_drift() {
  local drift_script
  drift_script="$REPO_ROOT/scripts/release/drift.sh"
  [[ -x "$drift_script" ]] || return 0
  header "Branch drift (delegated to drift.sh)"
  if ! git rev-parse --verify --quiet origin/dev >/dev/null 2>&1; then
    gate_skip "drift" "no origin/dev branch (single-branch repo)"
    return
  fi
  delegate_to_subscript "$drift_script"
}

# Gate: surface --------------------------------------------------------------
#
# Confirms what is actually changing since the last release. Counts feed the
# human's gut-check on release scope.
#
# The window is read on dev. Every release squash-merges into main, so its tag
# shares no recent history with dev, and a log from the tag counts dev's whole
# past. When the tag is not an ancestor, the window opens at the commit that
# synced the tag back into dev instead. A PR merged after the previous cut and
# before that commit sits outside this window; generate-changelog.py reads
# those PRs too, so its section, not this count, is the complete list.

# The commit on REF whose subject syncs TAG back, the way generate-changelog.py
# finds it: `chore(release): sync dev after <tag>`, or `backport <tag>` from
# older backport scripts. Only the subject counts, because a later message can
# quote it. Empty when no commit names the tag. awk reads the whole log rather
# than exiting at the match: an early exit leaves git log writing into a closed
# pipe, and under pipefail the SIGPIPE ends the script on any long history.
release_backport_commit() {
  git log --format='%H %s' "$1" 2>/dev/null | awk -v tag="$2" '
    !found {
      subject = substr($0, index($0, " ") + 1)
      split("chore(release): sync dev after |chore(release): backport ", prefixes, "|")
      for (i = 1; i <= 2; i++) {
        lead = prefixes[i] tag
        rest = substr(subject, length(lead) + 1)
        if (index(subject, lead) == 1 && (rest == "" || substr(rest, 1, 1) == " ")) {
          print $1
          found = 1
          break
        }
      }
    }'
}

gate_surface() {
  header "Establish surface"
  local last_tag head_ref window anchor="" commits files breaking
  # last_release_tag reads only `v[0-9]*` tags: the competition-baseline* tags
  # mark scorecard corpus snapshots, not releases.
  last_tag="${LAST_TAG:-$(last_release_tag)}"
  [[ -n "$last_tag" ]] || {
    gate_skip "LAST_TAG" "no tags in repo yet (first release); surface is everything on the branch"
    return
  }
  head_ref=origin/dev
  git rev-parse --verify --quiet "$head_ref" >/dev/null 2>&1 || head_ref=HEAD
  window="$last_tag..$head_ref"
  if ! git merge-base --is-ancestor "$last_tag" "$head_ref" 2>/dev/null; then
    anchor=$(release_backport_commit "$head_ref" "$last_tag")
    if [[ -z "$anchor" ]]; then
      gate_skip "LAST_TAG" \
        "$last_tag is no ancestor of $head_ref and no commit there syncs it back; read the surface as origin/main..$head_ref"
      return
    fi
    window="$anchor..$head_ref"
  fi
  # Files compare trees, so they read from the tag directly, minus the guarded
  # set: dev carries engineering docs that never ship.
  local guarded
  guarded=$("$REPO_ROOT/scripts/release/guarded-paths.sh" 2>/dev/null) || guarded='^$'
  commits=$(git log "$window" --oneline | wc -l | tr -d '[:space:]')
  files=$(git diff "$last_tag" "$head_ref" --name-only | { grep -Ev "$guarded" || true; } | wc -l | tr -d '[:space:]')
  # Scoped markers count too: `feat(api)!:` is breaking as much as `feat!:`.
  breaking=$(git log "$window" --grep '^[a-z]\+\(([^)]*)\)\?!:' --oneline | wc -l | tr -d '[:space:]')
  gate_pass "LAST_TAG = $last_tag  ($commits commits, $files files, $breaking breaking${anchor:+, counted from its backport ${anchor:0:12} on $head_ref})"
}

# Gate: coord (cross-repo coordination) -------------------------------------

# Prints the anc version an image bakes. Returns 2 when the image is neither
# local nor pullable, 1 when its anc does not answer --version.
baked_anc_version() {
  local out
  docker image inspect "$1" >/dev/null 2>&1 || docker pull "$1" >/dev/null 2>&1 || return 2
  out=$(docker run --rm --entrypoint /usr/local/bin/anc "$1" --version 2>/dev/null) || return 1
  [[ "$out" =~ ^anc[[:space:]]+([^[:space:]]+) ]] || return 1
  printf '%s\n' "${BASH_REMATCH[1]}"
}

gate_coord() {
  header "Cross-repo coordination"
  require_bin jq

  # Vendored spec VERSION coherence — spec, anc, principles VERSIONs all readable.
  local spec_v anc_v principles_v worker_v
  spec_v=$(cat "$REPO_ROOT/src/data/spec/VERSION" 2>/dev/null || true)
  anc_v=$(cat "$REPO_ROOT/src/data/anc/VERSION" 2>/dev/null || true)
  principles_v=$(cat "$REPO_ROOT/content/principles/VERSION" 2>/dev/null || true)
  worker_v=$(grep -E '^export const SPEC_VERSION' "$REPO_ROOT/src/worker/spec-version.gen.ts" 2>/dev/null \
    | sed -E "s/.*'([^']+)'.*/\1/" || true)

  if [[ -n "$spec_v" && -n "$principles_v" && -n "$worker_v" ]]; then
    if [[ "$spec_v" == "$worker_v" ]]; then
      gate_pass "vendored spec VERSION ($spec_v) matches worker SPEC_VERSION constant"
    else
      gate_fail "vendored spec VERSION mismatch" "spec/VERSION=$spec_v vs spec-version.gen.ts=$worker_v (rerun bun run build)"
    fi
    gate_pass "vendored VERSIONs readable: spec=$spec_v anc=${anc_v:-?} principles=$principles_v"
  else
    gate_fail "vendored VERSION files" "missing or unreadable (spec=$spec_v anc=$anc_v principles=$principles_v worker=$worker_v)"
  fi

  # Dockerfile release URL + sha verification. The sha is the one on the first
  # sha256sum -c line after the anc tarball URL; the file's first digest is
  # the base image's.
  local url sha docker_anc_v
  url=$(grep -oE 'https://github.com/[^ ]*agentnative-x86_64-unknown-linux-gnu.tar.gz' \
    "$REPO_ROOT/docker/sandbox/Dockerfile" 2>/dev/null | head -1 || true)
  sha=$(sed -n '/agentnative-x86_64-unknown-linux-gnu\.tar\.gz/,/sha256sum -c/p' \
    "$REPO_ROOT/docker/sandbox/Dockerfile" 2>/dev/null | grep 'sha256sum -c' \
    | grep -oE '[a-f0-9]{64}' | head -1 || true)
  docker_anc_v=""
  if [[ "$url" =~ /download/v([^/]+)/ ]]; then
    docker_anc_v="${BASH_REMATCH[1]}"
  fi
  if [[ -n "$url" && -n "$sha" ]]; then
    if curl -fsSL -I "$url" >/dev/null 2>&1; then
      gate_pass "Dockerfile anc v$docker_anc_v release URL resolves; tarball sha=${sha:0:12}... (full sha verification on rebuild)"
    else
      gate_fail "Dockerfile anc release URL" "HEAD request failed against $url"
    fi
  else
    gate_skip "Dockerfile anc release URL + sha" "could not parse from docker/sandbox/Dockerfile"
  fi

  # Container pins, parsed as JSONC (comments and trailing commas stripped).
  local pins prod_pin staging_pin
  pins=$(WRANGLER_JSONC="$REPO_ROOT/wrangler.jsonc" bun -e '
    const raw = await Bun.file(process.env.WRANGLER_JSONC).text();
    const config = JSON.parse(
      raw
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, (_, keep) => keep)
        .replace(/,(\s*[}\]])/g, (_, close) => close),
    );
    console.log(config.containers?.[0]?.image ?? "");
    console.log(config.env?.staging?.containers?.[0]?.image ?? "");
  ' 2>/dev/null || true)
  prod_pin=$(sed -n 1p <<<"$pins")
  staging_pin=$(sed -n 2p <<<"$pins")

  # The anc each pinned image bakes vs the Dockerfile's. Staging advances with
  # the Dockerfile; production advances in the release's promotion commit.
  if [[ -z "$prod_pin" || -z "$staging_pin" ]]; then
    gate_fail "wrangler.jsonc container pins" \
      "could not read containers[0].image and env.staging.containers[0].image (production=$prod_pin staging=$staging_pin)"
  elif ! have_bin docker; then
    gate_skip "container pins baked anc version" "docker not on PATH"
  elif [[ -z "$docker_anc_v" ]]; then
    gate_skip "container pins baked anc version" "could not parse the anc version from docker/sandbox/Dockerfile"
  else
    local staging_fix prod_fix i baked rc
    local -a labels pinned fixes
    staging_fix="the staging pin was not advanced after the Dockerfile bump: build the image and move env.staging.containers[0].image (RELEASES.md § Image bump)"
    prod_fix="the release's promotion commit is missing: set containers[0].image to the staging pin (RELEASES.md § Promotion)"
    if [[ "$prod_pin" == "$staging_pin" ]]; then
      labels=("production and staging pin")
      pinned=("$staging_pin")
      fixes=("$staging_fix")
    else
      labels=("staging pin" "production pin")
      pinned=("$staging_pin" "$prod_pin")
      fixes=("$staging_fix" "$prod_fix")
    fi
    for i in "${!pinned[@]}"; do
      rc=0
      baked=$(baked_anc_version "${pinned[i]}") || rc=$?
      if [[ $rc -eq 2 ]]; then
        gate_skip "${labels[i]} baked anc version" "docker pull failed for ${pinned[i]##*/} (registry auth?)"
      elif [[ $rc -ne 0 ]]; then
        gate_fail "${labels[i]} baked anc version" "anc --version did not answer in ${pinned[i]##*/}"
      elif [[ "$baked" == "$docker_anc_v" ]]; then
        gate_pass "${labels[i]} ${pinned[i]##*/} bakes anc $baked, matching docker/sandbox/Dockerfile"
      else
        gate_fail "${labels[i]} ${pinned[i]##*/} bakes anc $baked but docker/sandbox/Dockerfile installs $docker_anc_v" \
          "${fixes[i]}"
      fi
    done
  fi

  # Staging container pin: baked anc binary vocabulary vs Worker invocation site.
  if have_bin docker; then
    local worker_cmd baked_help
    worker_cmd=$(grep -oE 'anc (audit|check)' "$REPO_ROOT/src/worker/score/sandbox-exec.ts" 2>/dev/null \
      | head -1 | awk '{print $2}' || true)
    if [[ -n "$staging_pin" && -n "$worker_cmd" ]]; then
      if docker image inspect "$staging_pin" >/dev/null 2>&1 \
        || docker pull "$staging_pin" >/dev/null 2>&1; then
        if baked_help=$(docker run --rm --entrypoint /usr/local/bin/anc "$staging_pin" --help 2>/dev/null) \
          && grep -qE "^  $worker_cmd " <<<"$baked_help"; then
          gate_pass "staging container pin baked anc supports '$worker_cmd' (Worker invocation)"
        else
          gate_fail "staging container baked anc vocabulary" \
            "Worker invokes 'anc $worker_cmd' but baked binary in $staging_pin does not list it (sandbox-image-anc-cli-rename-coordination)"
        fi
      else
        gate_skip "staging container baked anc inspect" "docker pull failed for $staging_pin (registry auth?)"
      fi
    else
      gate_skip "staging container baked anc inspect" "could not parse pin=$staging_pin or worker_cmd=$worker_cmd"
    fi
  else
    gate_skip "staging container baked anc inspect" "docker not on PATH"
  fi
}

# Skill package identity ------------------------------------------------------
# A package that differs from the one production serves must carry a higher
# VERSION: the same version names the same bytes everywhere an installer or an
# edge cache has seen it. The gate reads the build this run just made, never a
# dist/ an earlier checkout left behind.

# semver_cmp A B: prints -1, 0, or 1 as A is lower than, equal to, or higher
# than B by SemVer 2.0.0 precedence (build metadata ignored).
semver_cmp() {
  local LC_ALL=C a=${1%%+*} b=${2%%+*} a_pre="" b_pre="" i x y n
  local -a ac bc ap bp
  [[ "$a" == *-* ]] && a_pre=${a#*-}
  [[ "$b" == *-* ]] && b_pre=${b#*-}
  IFS=. read -r -a ac <<<"${a%%-*}"
  IFS=. read -r -a bc <<<"${b%%-*}"
  for i in 0 1 2; do
    if ((10#${ac[i]:-0} > 10#${bc[i]:-0})); then
      echo 1
      return
    fi
    if ((10#${ac[i]:-0} < 10#${bc[i]:-0})); then
      echo -1
      return
    fi
  done
  if [[ -z "$a_pre" && -z "$b_pre" ]]; then
    echo 0
    return
  fi
  if [[ -z "$a_pre" ]]; then
    echo 1
    return
  fi
  if [[ -z "$b_pre" ]]; then
    echo -1
    return
  fi
  IFS=. read -r -a ap <<<"$a_pre"
  IFS=. read -r -a bp <<<"$b_pre"
  n=${#ap[@]}
  ((${#bp[@]} > n)) && n=${#bp[@]}
  for ((i = 0; i < n; i++)); do
    x=${ap[i]-}
    y=${bp[i]-}
    if [[ -z "$x" ]]; then
      echo -1
      return
    fi
    if [[ -z "$y" ]]; then
      echo 1
      return
    fi
    if [[ "$x" =~ ^[0-9]+$ && "$y" =~ ^[0-9]+$ ]]; then
      if ((10#$x > 10#$y)); then
        echo 1
        return
      fi
      if ((10#$x < 10#$y)); then
        echo -1
        return
      fi
    elif [[ "$x" =~ ^[0-9]+$ ]]; then
      echo -1
      return
    elif [[ "$y" =~ ^[0-9]+$ ]]; then
      echo 1
      return
    elif [[ "$x" > "$y" ]]; then
      echo 1
      return
    elif [[ "$x" < "$y" ]]; then
      echo -1
      return
    fi
  done
  echo 0
}

# next_skill_versions BASE: prints the patch and the minor bump above BASE, or
# nothing when BASE is not a numeric X.Y.Z.
next_skill_versions() {
  local base=${1%%[-+]*} major minor patch
  IFS=. read -r major minor patch <<<"$base"
  [[ "$major" =~ ^[0-9]+$ && "$minor" =~ ^[0-9]+$ && "$patch" =~ ^[0-9]+$ ]] || return 0
  echo "$major.$minor.$((10#$patch + 1)) $major.$((10#$minor + 1)).0"
}

# skill_verdict CMP SAME_DIGEST BASELINE_LABEL BASELINE_V BUILT_V: reports one
# gate result from the comparison of the release's package with a baseline.
skill_verdict() {
  local cmp=$1 same_digest=$2 label=$3 base_v=$4 built_v=$5
  local patch="" minor="" choose="a higher version"
  read -r patch minor <<<"$(next_skill_versions "$base_v")"
  [[ -n "$patch" ]] && choose="$patch for a fix(skill) PR or $minor for a feat(skill) PR"
  local fix="bump $SKILL_TREE/VERSION to $choose (the skill SemVer contract), merge it to dev, then run preflight again (RELEASES.md § Skill releases)"
  if [[ "$cmp" == "1" ]]; then
    gate_pass "skill package version $built_v is higher than $label ($base_v)"
  elif [[ "$cmp" == "0" && "$same_digest" == "1" ]]; then
    gate_pass "skill package unchanged from $label at version $built_v"
  elif [[ "$cmp" == "0" ]]; then
    gate_fail "skill-package-changed-without-version-bump" \
      "this release builds $built_v with a different package than $label serves at $base_v; $fix"
  else
    gate_fail "skill-version-decreased" \
      "this release builds $built_v, below $label at $base_v; $fix"
  fi
}

gate_skill_package() {
  local dirty
  dirty=$(git -C "$REPO_ROOT" diff --name-only HEAD -- "$SKILL_TREE" 2>/dev/null || true)
  if [[ -n "$dirty" ]]; then
    gate_fail "skill-tree-dirty" \
      "uncommitted edits under $SKILL_TREE ($(count_and_list "$dirty")); commit them with the VERSION bump in a fix(skill) or feat(skill) PR to dev, or run git restore $SKILL_TREE to drop them, then run preflight again"
    return
  fi

  local built_v built_d
  built_v=$(jq -r '.version // empty' "$REPO_ROOT/dist/skill.json" 2>/dev/null || true)
  built_d=$(jq -r '.source.digest // empty' "$REPO_ROOT/dist/skill.json" 2>/dev/null || true)
  if [[ -z "$built_v" || -z "$built_d" ]]; then
    gate_fail "skill-record-unreadable" "dist/skill.json carries no version or source.digest after the build"
    return
  fi

  local prod prod_v prod_d
  if prod=$(curl -fsSL -m 10 "${PRODUCTION_URL}/skill.json" 2>/dev/null) \
    && prod_v=$(jq -r '.version // empty' <<<"$prod" 2>/dev/null) && [[ -n "$prod_v" ]]; then
    prod_d=$(jq -r '.source.digest // empty' <<<"$prod" 2>/dev/null || true)
    local same=0
    [[ -n "$prod_d" && "$prod_d" == "$built_d" ]] && same=1
    skill_verdict "$(semver_cmp "$built_v" "$prod_v")" "$same" "production" "$prod_v" "$built_v"
    return
  fi

  # Production did not answer. The release branch's package is compared with
  # origin/main's instead, so the gate never skips: it is the only enforcement
  # of the version rule.
  if ! git -C "$REPO_ROOT" rev-parse --verify --quiet origin/main >/dev/null; then
    gate_fail "skill-baseline-unreadable" \
      "production did not answer at ${PRODUCTION_URL}/skill.json and origin/main is not fetched; fetch origin and run preflight again"
    return
  fi
  local main_v same=0
  main_v=$(git -C "$REPO_ROOT" show "origin/main:$SKILL_TREE/VERSION" 2>/dev/null | tr -d '[:space:]' || true)
  if git -C "$REPO_ROOT" diff --quiet origin/main HEAD -- "$SKILL_TREE" 2>/dev/null; then
    same=1
  fi
  skill_verdict "$(semver_cmp "$built_v" "${main_v:-0.0.0}")" "$same" "origin/main (production unreachable)" "${main_v:-none}" "$built_v"
}

# Gate: build ----------------------------------------------------------------

gate_build() {
  header "Build + asset integrity"
  require_bin bun

  local build_log
  build_log=$(mktemp)
  if (cd "$REPO_ROOT" && bun run build >"$build_log" 2>&1); then
    gate_pass "bun run build exits 0"
  else
    gate_fail "bun run build" "non-zero exit; see $build_log"
    return
  fi

  gate_skill_package

  # WARNINGS_JSON should be {"scorecardOrphans":[],"registryOrphans":[]}
  local warnings
  warnings=$(grep -oE 'WARNINGS_JSON[^[:space:]]*=[^[:space:]]*' "$build_log" 2>/dev/null \
    | tail -1 || true)
  if [[ "$warnings" == *'"scorecardOrphans":[]'* && "$warnings" == *'"registryOrphans":[]'* ]]; then
    gate_pass "scorecard corpus integrity (no orphans)"
  elif [[ -n "$warnings" ]]; then
    gate_fail "scorecard corpus integrity" "WARNINGS_JSON: $warnings"
  else
    gate_skip "scorecard corpus integrity" "WARNINGS_JSON not emitted by build (may be optional)"
  fi
  trash "$build_log" 2>/dev/null || rm -f "$build_log"

  # Badge SVG coverage.
  if [[ -d "$REPO_ROOT/dist/badge" && -d "$REPO_ROOT/scorecards" ]]; then
    local missing
    missing=$(comm -23 <(find "$REPO_ROOT/scorecards" -maxdepth 1 -name '*.json' -printf '%f\n' | sed -E 's/-v[^/]+\.json$//' | sort -u) \
      <(ls "$REPO_ROOT/dist/badge" | sed -E 's/\.svg$//' | sort -u))
    if [[ -z "$missing" ]]; then
      gate_pass "badge SVGs cover every scorecard"
    else
      gate_fail "badge SVG coverage" "scorecards with no badge: $(count_and_list "$missing")"
    fi
  else
    gate_skip "badge SVG coverage" "dist/badge or scorecards directory missing"
  fi

  # Markdown twin coverage.
  if [[ -d "$REPO_ROOT/dist" ]]; then
    local twin_diff
    twin_diff=$(comm -23 <(find "$REPO_ROOT/dist" -name '*.html' -not -path "$REPO_ROOT/dist/_internal/*" \
      | sed -E 's/\.html$//' | sort) \
      <(find "$REPO_ROOT/dist" -name '*.md' | sed -E 's/\.md$//' | sort))
    if [[ -z "$twin_diff" ]]; then
      gate_pass "markdown twin exists for every emitted HTML page"
    else
      gate_fail "markdown twin coverage" "HTML pages with no twin: $(count_and_list "$twin_diff")"
    fi
  else
    gate_skip "markdown twin coverage" "dist not present"
  fi
}

# Resolve a do-smoke binary name to the GitHub owner/repo the live scorer
# fetches. The binary name drives the registry-membership precheck and the
# scorecard_url assertion; the owner/repo is the resolvable source. Names with no
# mapped repo fall back to the sindresorhus namespace. A case statement keeps
# this portable to bash 3.2.
do_fixture_repo() {
  case "$1" in
    emoj) echo "sindresorhus/emoj" ;;
    cowsay) echo "piuccio/cowsay" ;;
    *) echo "sindresorhus/$1" ;;
  esac
}

# Gate: do-smoke (live-scoring DO against staging) --------------------------

gate_do_smoke() {
  header "Live-scoring DO smoke against $ENV_URL"
  require_bin curl
  require_bin jq

  # Check the fresh binary is not already in the registry.
  if grep -E "^- name: ${BINARY}$" "$REPO_ROOT/registry.yaml" >/dev/null 2>&1; then
    gate_fail "fresh binary selection" "$BINARY is already in registry.yaml; pick another via --binary"
    return
  fi
  gate_pass "fresh non-registry binary $BINARY confirmed outside registry.yaml"

  # Local mode: reachability gate. wrangler dev must be running.
  if [[ "$ENV_AUTH_NEEDED" -eq 0 ]]; then
    if ! curl -fsSL -m 3 "${ENV_URL}/" >/dev/null 2>&1; then
      gate_skip "live-scoring DO smoke" \
        "local Worker not reachable at $ENV_URL — start with 'bunx wrangler dev --env staging --local'"
      return
    fi
  fi

  if [[ "$ENV_AUTH_NEEDED" -eq 1 ]]; then
    if ! stage_cf_access_headers; then
      gate_skip "live-scoring DO smoke" "could not stage CF Access service token from 1Password ($OP_ITEM_TOKEN)"
      return
    fi
  fi

  # POST a non-registry github-url and assess.
  local repo body
  repo=$(do_fixture_repo "$BINARY")
  body=$(curl -q -fsS -K <(printf '%s' "$ACCESS_HEADERS") -H 'Content-Type: application/json' \
    -d "{\"target\":\"https://github.com/${repo}\",\"turnstile_token\":\"x\"}" \
    "${ENV_URL}/api/score" 2>/dev/null || true)

  if [[ -z "$body" ]]; then
    gate_fail "live-scoring DO smoke" "no response body (network, CF Access, or Worker down?)"
    return
  fi

  local ok binary_resp anc_v scorecard_url tier err
  ok=$(printf '%s' "$body" | jq -r '.scorecard != null and .scorecard.tool.binary != null' 2>/dev/null || echo "false")
  binary_resp=$(printf '%s' "$body" | jq -r '.scorecard.tool.binary // empty' 2>/dev/null || true)
  anc_v=$(printf '%s' "$body" | jq -r '.anc_version // empty' 2>/dev/null || true)
  scorecard_url=$(printf '%s' "$body" | jq -r '.scorecard_url // empty' 2>/dev/null || true)
  tier=$(printf '%s' "$body" | jq -r '.tier // empty' 2>/dev/null || true)
  err=$(printf '%s' "$body" | jq -r '.error.code // empty' 2>/dev/null || true)

  # The envelope mints an absolute URL on the origin it was served from, so the
  # gate asserts the path it ends with rather than pinning a host.
  if [[ "$ok" == "true" && -n "$binary_resp" && -n "$anc_v" && -n "$tier" &&
    "$scorecard_url" == */score/"${binary_resp}" ]]; then
    gate_pass "$ENV /api/score returned a $tier scorecard for $binary_resp (anc $anc_v, $scorecard_url)"
  else
    gate_fail "$ENV /api/score response shape" \
      "ok=$ok binary=$binary_resp anc=$anc_v tier=$tier scorecard_url=$scorecard_url error=$err"
  fi
}

# Gate: mcp (live MCP against the --env target) -----------------------------

# Thin wrapper around scripts/release/mcp-smoke.sh, which holds the actual
# gate logic and is shared with postflight.sh. Target picked via $ENV.
#   - staging: mcp-smoke.sh gets the service token from 1Password on a pipe.
#   - local:   no auth; we verify $ENV_URL reachability before delegating.
gate_mcp() {
  require_bin curl

  if [[ "$ENV_AUTH_NEEDED" -eq 0 ]]; then
    if ! curl -fsSL -m 3 "${ENV_URL}/" >/dev/null 2>&1; then
      header "Live MCP surface against $ENV_URL"
      gate_skip "all MCP gates" \
        "local Worker not reachable at $ENV_URL — start with 'bunx wrangler dev --env staging --local'"
      return
    fi
    # mcp-smoke.sh prints its own section header; the local-Worker
    # reachability precheck is silent on success. --full-cache-coverage is
    # safe in local mode (the prod-host refusal rule in mcp-smoke.sh covers
    # anc.dev; localhost falls through).
    delegate_to_subscript "$REPO_ROOT/scripts/release/mcp-smoke.sh" "$ENV_URL" \
      --mcp-binary "$MCP_BINARY" --full-cache-coverage
    return
  fi

  # Staging: stage CF Access from 1Password and delegate. The locals carry the names
  # --with-access-token hands over.
  local CF_ACCESS_CLIENT_ID CF_ACCESS_CLIENT_SECRET
  CF_ACCESS_CLIENT_ID=$(read_op_field "$OP_ITEM_TOKEN" client_id) || true
  CF_ACCESS_CLIENT_SECRET=$(read_op_field "$OP_ITEM_TOKEN" client_secret) || true
  if [[ -z "$CF_ACCESS_CLIENT_ID" || -z "$CF_ACCESS_CLIENT_SECRET" ]]; then
    header "Live MCP surface against $ENV_URL"
    gate_skip "all MCP gates" \
      "could not stage CF Access service token from 1Password ($OP_ITEM_TOKEN)"
    return
  fi

  # Staging is the canonical release-smoke surface; --full-cache-coverage
  # ensures the live container DO path is exercised every run instead of
  # silently passing on a live-cache short-circuit.
  delegate_to_subscript --with-access-token "$REPO_ROOT/scripts/release/mcp-smoke.sh" "$ENV_URL" \
    --mcp-binary "$MCP_BINARY" --full-cache-coverage
}

# Gate: dist (distribution surfaces against staging) ------------------------

gate_dist() {
  header "Distribution surfaces against $ENV_URL"
  require_bin curl
  require_bin jq

  # Local mode: reachability gate. wrangler dev must be running.
  if [[ "$ENV_AUTH_NEEDED" -eq 0 ]]; then
    if ! curl -fsSL -m 3 "${ENV_URL}/" >/dev/null 2>&1; then
      gate_skip "distribution surfaces" \
        "local Worker not reachable at $ENV_URL — start with 'bunx wrangler dev --env staging --local'"
      return
    fi
  fi

  if [[ "$ENV_AUTH_NEEDED" -eq 1 ]]; then
    if ! stage_cf_access_headers; then
      gate_skip "all dist gates" "could not stage CF Access service token from 1Password"
      return
    fi
  fi

  # The served record's version matches VERSION at HEAD, and the served
  # archive hashes to the record's digest.
  local record served_v src_v served_d archive_path archive_d
  record=$(curl -q -fsS -K <(printf '%s' "$ACCESS_HEADERS") "${ENV_URL}/skill.json" 2>/dev/null || true)
  served_v=$(jq -r '.version // empty' <<<"$record" 2>/dev/null || true)
  served_d=$(jq -r '.source.digest // empty' <<<"$record" 2>/dev/null || true)
  src_v=$(git -C "$REPO_ROOT" show "HEAD:$SKILL_TREE/VERSION" 2>/dev/null | tr -d '[:space:]' || true)
  if [[ -n "$served_v" && "$served_v" == "$src_v" ]]; then
    gate_pass "skill.json served version ($served_v) matches $SKILL_TREE/VERSION"
  elif [[ -n "$served_v" && -n "$src_v" ]]; then
    gate_fail "skill.json served vs source" "served=$served_v source=$src_v (cache may need purge)"
  else
    gate_fail "skill.json served vs source" "could not read one (served=${served_v:-none} source=${src_v:-none}); check that ${ENV_URL}/skill.json answers"
  fi
  archive_path=$(jq -r '.source.url // empty' <<<"$record" 2>/dev/null | sed -E 's#^https?://[^/]+##' || true)
  if [[ -n "$served_d" && -n "$archive_path" ]]; then
    archive_d=$(curl -q -fsS -K <(printf '%s' "$ACCESS_HEADERS") "${ENV_URL}${archive_path}" 2>/dev/null | sha256_hex || true)
    if [[ "sha256:$archive_d" == "$served_d" ]]; then
      gate_pass "served skill archive hashes to the record digest ($served_d)"
    else
      gate_fail "served skill archive" "digest sha256:${archive_d:-none} from ${ENV_URL}${archive_path} vs record $served_d"
    fi
  else
    gate_fail "served skill archive" "the record names no archive (url=${archive_path:-none} digest=${served_d:-none})"
  fi

  # X-Robots-Tag: noindex check. Staging-only: the staging-host guard in
  # src/worker/headers.ts matches *.workers.dev hostnames, which a local
  # wrangler dev (host=localhost) does not.
  if [[ "$ENV_AUTH_NEEDED" -eq 1 ]]; then
    local robots
    robots=$(curl -q -sSI -K <(printf '%s' "$ACCESS_HEADERS") "${ENV_URL}/" 2>/dev/null \
      | grep -i '^x-robots-tag:' | head -1 || true)
    if [[ "$robots" == *"noindex"* ]]; then
      gate_pass "staging Worker emits X-Robots-Tag: noindex on /"
    else
      gate_fail "staging X-Robots-Tag noindex" "header missing or wrong: $robots"
    fi
  else
    gate_skip "X-Robots-Tag noindex check" \
      "local mode — the staging-host guard does not fire for localhost"
  fi
}

# Gate: e2e (live-staging Playwright projects) -------------------------------

# The projects that only run against a deployed Worker. Named here rather than
# discovered from playwright.config.ts so that adding a project to the config
# is a deliberate decision to gate releases on it.
readonly E2E_PROJECTS=(staging-mcp edge-hit web-audit web-audit-webkit)

gate_e2e() {
  header "Live e2e suites against $ENV_URL"

  if [[ "$ENV_AUTH_NEEDED" -eq 0 ]]; then
    gate_skip "live e2e suites" \
      "local mode: the specs target a deployed Worker, and edge-hit asserts skip-Worker cache classes wrangler dev cannot produce"
    return
  fi

  local cid csec
  cid=$(read_op_field "$OP_ITEM_TOKEN" client_id) || true
  csec=$(read_op_field "$OP_ITEM_TOKEN" client_secret) || true
  if [[ -z "$cid" || -z "$csec" ]]; then
    gate_skip "live e2e suites" \
      "could not stage CF Access service token from 1Password ($OP_ITEM_TOKEN)"
    return
  fi

  local args=()
  local project
  for project in "${E2E_PROJECTS[@]}"; do args+=(--project="$project"); done

  # ANC_STAGING_BASE_URL is what makes playwright.config skip its local
  # wrangler webServer and target the deployed origin.
  local out status=0
  out=$(
    ANC_STAGING_BASE_URL="$ENV_URL" \
      ANC_STAGING_ACCESS_CLIENT_ID="$cid" \
      ANC_STAGING_ACCESS_CLIENT_SECRET="$csec" \
      bun x playwright test "${args[@]}" --reporter=line 2>&1
  ) || status=$?

  # A duplicate test title, a missing browser, or a config error makes
  # Playwright refuse a whole project while still exiting non-zero, so the
  # counts are read rather than the exit status alone: "0 passed" with a
  # non-zero exit is a project that never ran, not a suite that failed.
  local passed failed
  passed=$(printf '%s' "$out" | grep -oE '[0-9]+ passed' | tail -1 | grep -oE '[0-9]+' || true)
  failed=$(printf '%s' "$out" | grep -oE '[0-9]+ failed' | tail -1 | grep -oE '[0-9]+' || true)

  if [[ "$status" -eq 0 && -n "$passed" && "$passed" -gt 0 ]]; then
    gate_pass "${#E2E_PROJECTS[@]} live projects, $passed tests passing (${E2E_PROJECTS[*]})"
  else
    gate_fail "live e2e suites" "passed=${passed:-0} failed=${failed:-0} exit=$status"
    printf '%s\n' "$out" | tail -25 | redact_access_cookie | sed 's/^/    /'
  fi

  gate_og_cards "$cid" "$csec"
}

# The og-cards project audits hosts that exist for one run only, so it runs
# through scripts/og/smoke.sh, which deploys them first and deletes them after.
gate_og_cards() {
  local cid="$1" csec="$2"

  if ! (cd "$REPO_ROOT" && whoami_out=$(bun x wrangler whoami 2>/dev/null) \
    && grep -q 'You are logged in' <<<"$whoami_out"); then
    gate_skip "og-cards smoke" "wrangler is not logged in; the smoke deploys a fixture Worker on anc.dev"
    return
  fi

  # The smoke asserts clips, so og:video's queue, key and switch must be in
  # place first; the check names what is missing and the command that fixes it.
  local setup setup_status=0
  setup=$("$REPO_ROOT/scripts/og/setup.sh" staging --check 2>&1) || setup_status=$?
  if [[ "$setup_status" -ne 0 ]]; then
    gate_fail "og:video setup" "scripts/og/setup.sh staging --check exited $setup_status"
    printf '%s\n' "$setup" | sed 's/^/    /'
    return
  fi

  local out status=0
  out=$(
    ANC_STAGING_ACCESS_CLIENT_ID="$cid" \
      ANC_STAGING_ACCESS_CLIENT_SECRET="$csec" \
      "$REPO_ROOT/scripts/og/smoke.sh" "$ENV_URL" 2>&1
  ) || status=$?

  local passed failed
  passed=$(printf '%s' "$out" | grep -oE '[0-9]+ passed' | tail -1 | grep -oE '[0-9]+' || true)
  failed=$(printf '%s' "$out" | grep -oE '[0-9]+ failed' | tail -1 | grep -oE '[0-9]+' || true)

  if [[ "$status" -eq 0 && -n "$passed" && "$passed" -gt 0 ]]; then
    gate_pass "og-cards smoke: $passed fixtures with cards drawn, logo tiers as expected, served twice, and clips named"
    return
  fi

  gate_fail "og-cards smoke" "passed=${passed:-0} failed=${failed:-0} exit=$status"
  printf '%s\n' "$out" | tail -25 | redact_access_cookie | sed 's/^/    /'
}

# Gate: changelog-sections ---------------------------------------------------
#
# Every PR this release carries answers its changelog section, so no entry
# falls back to the PR title. The PRs come from dev's history since the
# previous release synced back, as the changelog itself reads them. A section
# left empty on purpose passes.

gate_changelog_sections() {
  header "PR changelog sections"
  have_bin gh || {
    gate_skip "PR changelog sections" "gh not installed"
    return
  }
  have_bin uv || {
    gate_fail "PR changelog sections" "uv is not installed; scripts/generate-changelog.py starts through uv run --script
    fix: install uv (brew install uv), then rerun scripts/release/preflight.sh changelog-sections"
    return
  }
  local out
  if out=$(cd "$REPO_ROOT" && scripts/generate-changelog.py --audit-sections --dev-branch dev 2>&1); then
    gate_pass "PR changelog sections: ${out%%$'\n'*}"
  else
    gate_fail "PR changelog sections" "$out
    fix: give each PR listed above a ## Changelog section in its body on GitHub (an empty heading says it ships nothing user-facing), then rerun scripts/release/preflight.sh changelog-sections"
  fi
}

# check_release_changelog: the changelog's top section names the release, the
# deploy stamp of the dev commit the release was cut from, which
# site-version.sh --verify checks. Off a release branch the top section is
# the last release's, synced back to dev. Sets STAMP_SHA to the commit a
# verified stamp names, and leaves it empty otherwise.
check_release_changelog() {
  local release_changelog changelog_version verified
  STAMP_SHA=""
  release_changelog="$REPO_ROOT/$(release_changelog)"
  if [[ "$(git branch --show-current)" != release/* ]]; then
    gate_skip "$(release_changelog) top section" "not a release/* branch; RELEASES.md step 4 writes this release's section on the release branch"
    return
  fi
  if [[ ! -f "$release_changelog" ]]; then
    gate_fail "$(release_changelog)" "missing on a release branch
    fix: run RELEASES.md step 4, scripts/generate-changelog.py --from-dev-prs"
    return
  fi
  changelog_version=$(grep -m1 -oE '^## \[[0-9]+\.[0-9]+\.[0-9]+(-g[0-9a-f]{7})?\]' "$release_changelog" | tr -d '[]## ' || true)
  if git rev-parse --verify --quiet "refs/tags/v$changelog_version" >/dev/null; then
    gate_fail "$(release_changelog) top section = [$changelog_version]" "v$changelog_version is already tagged, so this is a released section, not this release's
    fix: run RELEASES.md step 4 on this branch, which writes the section for the next stamp"
  elif verified=$("$REPO_ROOT/scripts/release/site-version.sh" --verify "v$changelog_version" 2>&1); then
    gate_pass "$(release_changelog) top section = [$changelog_version] (site-version.sh: ${verified#v"$changelog_version" })"
    STAMP_SHA=${verified#* is the stamp of }
    STAMP_SHA=${STAMP_SHA%% *}
  else
    gate_fail "$(release_changelog) top section = [${changelog_version:-none}]" "$verified"
  fi
  # The heading, not the text: a released section may quote `[Unreleased]`.
  if grep -qE '^## \[Unreleased\]' "$release_changelog"; then
    gate_fail "$(release_changelog)" "has [Unreleased] placeholder"
  else
    gate_pass "$(release_changelog) has no [Unreleased] placeholder"
  fi
}

# check_client_ip_secret: both site Workers hold CLIENT_IP_HMAC_SECRET, without
# which a deployed Worker refuses /mcp and every fresh audit.
check_client_ip_secret() {
  local gate="CLIENT_IP_HMAC_SECRET on both site Workers"
  local -x PATH="$PATH:$REPO_ROOT/node_modules/.bin"
  local whoami_out
  if ! whoami_out=$(cd "$REPO_ROOT" && wrangler whoami 2>/dev/null) \
    || ! grep -q 'You are logged in' <<<"$whoami_out"; then
    gate_skip "$gate" "wrangler is not logged in; run bunx wrangler login or set CLOUDFLARE_API_TOKEN"
    return
  fi
  local worker secrets
  for worker in agentnative-site agentnative-site-staging; do
    if ! secrets=$(cd "$REPO_ROOT" && wrangler secret list --name "$worker" --format json 2>/dev/null); then
      gate_fail "$gate" "wrangler could not list the secrets of $worker" \
        "bunx wrangler secret list --name $worker --env="
    elif jq -e 'any(.[]; .name == "CLIENT_IP_HMAC_SECRET")' <<<"$secrets" >/dev/null; then
      gate_pass "$worker holds CLIENT_IP_HMAC_SECRET"
    else
      gate_fail "$worker lacks CLIENT_IP_HMAC_SECRET" "it refuses /mcp and every fresh audit until the secret is set" \
        "openssl rand -hex 32 | bunx wrangler secret put CLIENT_IP_HMAC_SECRET --name $worker --env="
    fi
  done
}

# Gate: mechanics (release mechanics sanity) --------------------------------

gate_mechanics() {
  header "Release mechanics sanity"
  require_bin git

  # Both screens below match against the guarded set the workflow enforces,
  # resolved from it rather than restated here. A restated copy drifts, and a
  # copy that omits a guarded path reports a leak as clean.
  local guarded
  if ! guarded=$("$REPO_ROOT/scripts/release/guarded-paths.sh" 2>/dev/null); then
    gate_fail "guarded-path list" "scripts/release/guarded-paths.sh resolved no pattern"
    return
  fi

  # Leak check: no guarded path in what the release adds to main.
  local leaked
  leaked=$(git diff origin/main..HEAD --name-only 2>/dev/null \
    | grep -E "$guarded" || true)
  if [[ -z "$leaked" ]]; then
    gate_pass "no guarded paths leaked into the diff vs origin/main"
  else
    gate_fail "guarded paths leaked" "$leaked"
  fi

  # The leak check only rejects paths already registered as guarded, so it is
  # blind to a category nobody has registered yet. Enumerate what the release
  # newly adds to main instead of screening it (anything under docs/, plus
  # markdown anywhere, so a root-level glossary shows up) and put every added
  # doc in front of a human: that is the class the guarded list keeps missing.
  if git rev-parse --verify origin/main >/dev/null 2>&1; then
    local added_docs
    # Guarded paths are the leak check's job above. What is left over is the
    # actual blind spot: docs nobody has classified either way. --no-renames,
    # because rename detection reports a doc moved from one main carries as R,
    # and the A filter then drops it.
    added_docs=$(git diff --no-renames origin/main..HEAD --diff-filter=A --name-only 2>/dev/null \
      | grep -E '(^docs/|\.md$)' | grep -Ev "$guarded" || true)
    if [[ -z "$added_docs" ]]; then
      gate_pass "no unguarded docs newly added to main by this release"
    else
      gate_skip "unguarded docs added to main (confirm each is meant to ship)" \
        "$(echo "$added_docs" | tr '\n' ' ')"
    fi
  fi

  check_release_changelog
  check_client_ip_secret

  # Triple-diff sanity vs origin/main + origin/dev. diff-B reads the commit the
  # changelog's stamp names: origin/dev can move past it after the cut, and a
  # tree that differs from the stamped commit ships something the version
  # does not name.
  if git rev-parse --verify origin/dev >/dev/null 2>&1 \
    && git rev-parse --verify origin/main >/dev/null 2>&1; then
    local missed against="${STAMP_SHA:-origin/dev}" label="origin/dev"
    [[ -z "$STAMP_SHA" ]] || label="${STAMP_SHA:0:12}, the commit the stamp names"
    # Excluding all of docs/ would hide a missed pick under docs/runbooks,
    # which ships to main; exclude only what is actually guarded. The
    # changelog section is the release's only edit of its own.
    missed=$(git diff "HEAD..$against" --name-only 2>/dev/null | grep -Ev "$guarded" \
      | grep -Ev '^CHANGELOG\.md$' || true)
    if [[ -z "$missed" ]]; then
      gate_pass "diff-B: no missed picks vs $label"
    else
      gate_skip "diff-B" "this branch differs from $label outside the guarded set (review each): $(count_and_list "$missed")"
    fi
  else
    gate_skip "triple-diff" "origin/main or origin/dev not fetched"
  fi
}

# Main dispatcher ------------------------------------------------------------

case "$SUBCMD" in
  drift) gate_drift ;;
  surface) gate_surface ;;
  coord) gate_coord ;;
  build) gate_build ;;
  do-smoke) gate_do_smoke ;;
  mcp) gate_mcp ;;
  dist) gate_dist ;;
  e2e) gate_e2e ;;
  changelog-sections) gate_changelog_sections ;;
  mechanics) gate_mechanics ;;
  all)
    gate_drift
    gate_surface
    gate_coord
    gate_build
    gate_do_smoke
    gate_mcp
    gate_dist
    gate_e2e
    gate_changelog_sections
    gate_mechanics
    ;;
esac

print_summary

[[ $FAIL_COUNT -eq 0 ]] || exit 1
