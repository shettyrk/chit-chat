# shellcheck shell=bash
# Shared setup for the production scripts. Source it; do not execute it.
#
# Paths can be overridden with APP_DIR, ENV_FILE and COMPOSE_FILE.

lib_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app_dir="${APP_DIR:-$(cd "$lib_dir/.." && pwd)}"
env_file="${ENV_FILE:-$app_dir/.env}"
compose_file="${COMPOSE_FILE:-$app_dir/docker-compose.prod.yml}"

# Exports every variable in $env_file, except those the caller already set:
# the same precedence docker compose gives the shell over --env-file, so the
# Release workflow can pick IMAGE_TAG without editing the server's .env.
load_env() {
  if [ ! -f "$env_file" ]; then
    printf "ERROR: Environment file '%s' was not found. Copy .env.example to .env and fill production values.\n" "$env_file" >&2
    exit 1
  fi

  local -A caller=()
  local key
  while IFS='=' read -r key _; do
    if [[ $key =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && [ -n "${!key+x}" ]; then
      caller[$key]="${!key}"
    fi
  done < "$env_file"

  set -a
  # shellcheck disable=SC1090
  . "$env_file"
  set +a

  for key in "${!caller[@]}"; do
    export "$key=${caller[$key]}"
  done
}

compose() {
  docker compose --env-file "$env_file" -f "$compose_file" "$@"
}
