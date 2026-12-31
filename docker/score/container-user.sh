# shellcheck shell=bash
# Sourced by the scripts that start the scorer image or set up its host.
#
# The image runs as `runner`, uid 1000. Which host uid that is depends on the
# daemon: a rootful one keeps the number, a rootless one maps container uid 0
# to the account and uid N to the account's Nth subordinate uid.

CONTAINER_UID=1000

docker_is_rootless() { [[ "$(docker info --format '{{.SecurityOptions}}' 2>/dev/null)" == *name=rootless* ]]; }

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
    return 1
  fi
  echo $((start + CONTAINER_UID - 1))
}

# grant_container_write <dir>...
# Let the container's user write in each directory, and keep the account able
# to edit what it creates there. Only the account's own files are changed:
# setfacl refuses a file the container created, and that file inherited the
# default entries already.
grant_container_write() {
  local host_uid account
  host_uid=$(container_host_uid) || return
  account=$(id -u)
  [[ "$host_uid" != "$account" ]] || return 0
  if ! command -v setfacl >/dev/null; then
    echo "error: the scorer container writes as uid $host_uid here, which needs setfacl to reach $*" >&2
    echo "       install it with: sudo apt-get install acl" >&2
    return 1
  fi
  find "$@" -user "$account" ! -type l -exec setfacl -m "u:${host_uid}:rwX" {} + || return
  find "$@" -user "$account" -type d -exec setfacl -d -m "u:${host_uid}:rwX,u:${account}:rwX" {} +
}
