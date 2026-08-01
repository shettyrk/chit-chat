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
  # Calling: without these, coturn will not start and relayed calls fail.
  TURN_SECRET
  TURN_REALM
  TURN_EXTERNAL_IP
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

case "$TURN_SECRET" in
  replace-*|change-*|secret)
    fail "TURN_SECRET still looks like a placeholder."
    ;;
esac

# coturn must advertise a routable address. A private one means every relayed
# call fails, and it fails silently at ICE time rather than at startup.
case "$TURN_EXTERNAL_IP" in
  10.*|192.168.*|127.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*)
    warn "TURN_EXTERNAL_IP ($TURN_EXTERNAL_IP) is a private address. Relayed calls will fail unless this is the VM's public IP."
    ;;
  '')
    fail "TURN_EXTERNAL_IP must be set to the server's public IP."
    ;;
esac

if [ "${#JWT_SECRET}" -lt 32 ]; then
  fail "JWT_SECRET must be at least 32 characters; services refuse to start otherwise."
fi

if [ "${OTP_RETURN_CODE:-false}" = "true" ]; then
  fail "OTP_RETURN_CODE=true returns login codes in API responses. Never enable this in production."
fi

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
