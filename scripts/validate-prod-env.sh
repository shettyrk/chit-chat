#!/usr/bin/env bash
set -Eeuo pipefail

env_file="${1:-.env}"

fail() {
  printf 'ERROR: %s\n' "$1" >&2
  exit 1
}

warn() {
  printf 'WARN: %s\n' "$1" >&2
}

if [ ! -f "$env_file" ]; then
  fail "Environment file '$env_file' was not found. Copy .env.example to .env and fill production values."
fi

set -a
# shellcheck disable=SC1090
. "$env_file"
set +a

required_vars=(
  MYSQL_ROOT_PASSWORD
  MYSQL_DATABASE
  JWT_SECRET
  PUBLIC_DOMAIN
  CORS_ALLOWED_ORIGIN_PATTERNS
  WEBSOCKET_ALLOWED_ORIGIN_PATTERNS
)

for var_name in "${required_vars[@]}"; do
  if [ -z "${!var_name:-}" ]; then
    fail "$var_name must be set in $env_file."
  fi
done

case "$MYSQL_ROOT_PASSWORD" in
  replace-*|change-*|password|root)
    fail "MYSQL_ROOT_PASSWORD still looks like a placeholder."
    ;;
esac

case "$JWT_SECRET" in
  replace-*|change-*|secret)
    fail "JWT_SECRET still looks like a placeholder."
    ;;
esac

if [ "${#JWT_SECRET}" -lt 32 ]; then
  fail "JWT_SECRET must be at least 32 characters for HS256 signing."
fi

if [ "${OTP_RETURN_CODE:-false}" != "false" ]; then
  fail "OTP_RETURN_CODE must be false for production."
fi

case "$CORS_ALLOWED_ORIGIN_PATTERNS" in
  *localhost*|*127.0.0.1*|*\**|*your-domain.example*)
    fail "CORS_ALLOWED_ORIGIN_PATTERNS must be a real production origin, not localhost, '*', or the example domain."
    ;;
esac

case "$WEBSOCKET_ALLOWED_ORIGIN_PATTERNS" in
  *localhost*|*127.0.0.1*|*\**|*your-domain.example*)
    fail "WEBSOCKET_ALLOWED_ORIGIN_PATTERNS must be a real production origin, not localhost, '*', or the example domain."
    ;;
esac

if [ "$PUBLIC_DOMAIN" = ":80" ] || [ "$PUBLIC_DOMAIN" = "localhost" ]; then
  warn "PUBLIC_DOMAIN is not a public HTTPS hostname. This is okay only for temporary IP-only testing."
fi

printf 'Production environment validation passed for %s\n' "$env_file"
