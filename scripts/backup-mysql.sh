#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app_dir="${APP_DIR:-$(cd "$script_dir/.." && pwd)}"
env_file="${ENV_FILE:-$app_dir/.env}"
compose_file="${COMPOSE_FILE:-$app_dir/docker-compose.prod.yml}"
backup_dir="${BACKUP_DIR:-$app_dir/backups}"

if [ ! -f "$env_file" ]; then
  printf 'ERROR: Environment file %s was not found.\n' "$env_file" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$env_file"
set +a

mkdir -p "$backup_dir"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_file="$backup_dir/mysql-${MYSQL_DATABASE:-messaging}-$timestamp.sql.gz"

cd "$app_dir"

docker compose --env-file "$env_file" -f "$compose_file" exec -T mysql \
  sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"' \
  | gzip > "$backup_file"

printf 'Wrote MySQL backup to %s\n' "$backup_file"
