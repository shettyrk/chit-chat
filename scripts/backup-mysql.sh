#!/usr/bin/env bash
set -Eeuo pipefail

# shellcheck source=lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
load_env
backup_dir="${BACKUP_DIR:-$app_dir/backups}"

mkdir -p "$backup_dir"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_file="$backup_dir/mysql-${MYSQL_DATABASE:-messaging}-$timestamp.sql.gz"

cd "$app_dir"

# Dump to a temporary name so a failed dump never looks like a valid backup.
partial_file="$backup_file.partial"
trap 'rm -f "$partial_file"' EXIT

# --single-transaction takes a consistent InnoDB snapshot without locking
# tables, so the app keeps serving during the dump.
compose exec -T mysql \
  sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --routines --triggers "$MYSQL_DATABASE"' \
  | gzip > "$partial_file"
mv "$partial_file" "$backup_file"

printf 'Wrote MySQL backup to %s\n' "$backup_file"

retention_days="${BACKUP_RETENTION_DAYS:-14}"
if [ "$retention_days" -gt 0 ]; then
  find "$backup_dir" -name 'mysql-*.sql.gz' -type f -mtime +"$retention_days" -print -delete
fi
