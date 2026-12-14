#!/usr/bin/env bash
#
# Deploys the production stack and waits for every health check to pass.
#
# Pull mode (DEPLOY_BUILD_ON_SERVER=false, what the Release workflow uses) also
# rolls back to the previously deployed tag when the new release is unhealthy.
set -Eeuo pipefail

# shellcheck source=lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
# The last tag that came up healthy; the rollback target for the next deploy.
release_file="$app_dir/.deployed-release"

cd "$app_dir"

bash "$lib_dir/validate-prod-env.sh" "$env_file"
load_env

export REGISTRY_IMAGE_PREFIX="${REGISTRY_IMAGE_PREFIX:-chit-chat}"
export IMAGE_TAG="${IMAGE_TAG:-latest}"
DEPLOY_BUILD_ON_SERVER="${DEPLOY_BUILD_ON_SERVER:-true}"
wait_timeout="${DEPLOY_WAIT_TIMEOUT:-600}"

up() {
  compose up -d --remove-orphans --wait --wait-timeout "$wait_timeout" "$@"
}

if [ -n "${REGISTRY_SERVER:-}" ] && [ -n "${REGISTRY_USERNAME:-}" ] && [ -n "${REGISTRY_TOKEN:-}" ]; then
  printf '%s' "$REGISTRY_TOKEN" | docker login "$REGISTRY_SERVER" -u "$REGISTRY_USERNAME" --password-stdin
fi

compose config >/dev/null

previous_tag=""
if [ -f "$release_file" ]; then
  previous_tag="$(cat "$release_file")"
fi

# Flyway migrations run as the new services start, so take the backup first.
# Skipped on a first deploy, when there is no database yet.
if [ "${BACKUP_BEFORE_DEPLOY:-true}" = "true" ] && [ -n "$(compose ps -q mysql 2>/dev/null)" ]; then
  bash "$lib_dir/backup-mysql.sh"
fi

printf 'Deploying %s/*:%s (previous: %s)\n' "$REGISTRY_IMAGE_PREFIX" "$IMAGE_TAG" "${previous_tag:-none}"

if [ "$DEPLOY_BUILD_ON_SERVER" = "true" ]; then
  up --build
else
  # Pull before touching running containers, so a missing tag fails cleanly.
  compose pull --quiet

  if ! up --no-build; then
    printf 'ERROR: release %s did not become healthy.\n' "$IMAGE_TAG" >&2
    compose ps >&2 || true
    compose logs --tail=80 >&2 || true

    if [ -n "$previous_tag" ] && [ "$previous_tag" != "$IMAGE_TAG" ]; then
      printf 'Rolling back to %s\n' "$previous_tag" >&2
      IMAGE_TAG="$previous_tag" up --no-build
      printf 'Rolled back to %s. Database migrations from the failed release, if any, are still applied.\n' "$previous_tag" >&2
    fi
    exit 1
  fi

  printf '%s\n' "$IMAGE_TAG" > "$release_file"
fi

compose ps

if [ "${PRUNE_IMAGES_AFTER_DEPLOY:-false}" = "true" ]; then
  docker image prune -f
fi
