# shellcheck shell=bash
# Sourced by the scripts that start the scorer image or set up its host.
#
# The image runs as `runner`, uid 1000. Which host uid that is depends on the
# daemon: a rootful one keeps the number, a rootless one maps container uid 0
# to the account and uid N to the account's Nth subordinate uid.

CONTAINER_UID=1000

# The socket path answers for a rootless daemon that is not running.
docker_is_rootless() {
  [[ "$(docker info --format '{{.SecurityOptions}}' 2>/dev/null)" == *name=rootless* ]] \
    || [[ "$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null)" == unix:///run/user/* ]]
}

# container_host_uid [<subuid file>]
# Print the host uid the container's user writes as.
container_host_uid() {
  local subuid=${1:-/etc/subuid} start
  if ! docker_is_rootless; then
    echo "$CONTAINER_UID"
    return
  fi
  start=$(awk -F: -v name="$(id -un)" -v uid="$(id -u)" '$1 == name || $1 == uid { print $2; exit }' "$subuid")
  if [[ -z "$start" ]]; then
    echo "error: Docker is rootless, but $subuid has no range for $(id -un)" >&2
    echo "       add one as in https://docs.docker.com/engine/security/rootless/" >&2
    return 1
  fi
  echo $((start + CONTAINER_UID - 1))
}

# container_grant_uid
# Print the host uid that needs a grant, or nothing when the container already
# writes as the account. Fails when a grant is needed and cannot be made.
container_grant_uid() {
  local host_uid owner
  host_uid=$(container_host_uid) || return
  [[ "$host_uid" != "$(id -u)" ]] || return 0
  owner=$(getent passwd "$host_uid" | cut -d: -f1) || true
  if [[ -n "$owner" ]]; then
    echo "error: the scorer container writes as uid $host_uid here, which is the account $owner; refusing to give it write access" >&2
    echo "       run this as $owner, or use a rootless Docker daemon" >&2
    return 1
  fi
  if ! command -v setfacl >/dev/null; then
    echo "error: the scorer container writes as uid $host_uid here, which needs setfacl to reach the output folders" >&2
    echo "       install it with: sudo apt-get install acl" >&2
    return 1
  fi
  echo "$host_uid"
}

# grant_container_write <dir>...
# Let the container's user write in each directory, and keep the account able
# to edit what it creates there. Only the account's own files are changed:
# setfacl refuses a file the container created, and that file inherited the
# default entries already.
grant_container_write() {
  local host_uid account
  host_uid=$(container_grant_uid) || return
  [[ -n "$host_uid" ]] || return 0
  account=$(id -u)
  find "$@" -user "$account" ! -type l -exec setfacl -m "u:${host_uid}:rwX" {} + || return
  find "$@" -user "$account" -type d -exec setfacl -d -m "u:${host_uid}:rwX,u:${account}:rwX" {} +
}
