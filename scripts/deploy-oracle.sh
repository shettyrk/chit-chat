#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app_dir="${APP_DIR:-$(cd "$script_dir/.." && pwd)}"
env_file="${ENV_FILE:-$app_dir/.env}"
compose_file="${COMPOSE_FILE:-$app_dir/docker-compose.prod.yml}"

cd "$app_dir"

"$script_dir/validate-prod-env.sh" "$env_file"

set -a
# shellcheck disable=SC1090
. "$env_file"
set +a

export REGISTRY_IMAGE_PREFIX="${REGISTRY_IMAGE_PREFIX:-chit-chat}"
export IMAGE_TAG="${IMAGE_TAG:-latest}"
export DEPLOY_BUILD_ON_SERVER="${DEPLOY_BUILD_ON_SERVER:-true}"

if [ -n "${REGISTRY_SERVER:-}" ] && [ -n "${REGISTRY_USERNAME:-}" ] && [ -n "${REGISTRY_TOKEN:-}" ]; then
  printf '%s' "$REGISTRY_TOKEN" | docker login "$REGISTRY_SERVER" -u "$REGISTRY_USERNAME" --password-stdin
fi

docker compose --env-file "$env_file" -f "$compose_file" config >/dev/null

if [ "$DEPLOY_BUILD_ON_SERVER" = "true" ]; then
  docker compose --env-file "$env_file" -f "$compose_file" up -d --build --remove-orphans
else
  docker compose --env-file "$env_file" -f "$compose_file" pull
  docker compose --env-file "$env_file" -f "$compose_file" up -d --remove-orphans
fi

docker compose --env-file "$env_file" -f "$compose_file" ps

if [ "${PRUNE_IMAGES_AFTER_DEPLOY:-false}" = "true" ]; then
  docker image prune -f
fi
