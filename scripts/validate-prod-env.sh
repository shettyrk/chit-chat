#!/usr/bin/env bash
set -Eeuo pipefail

# shellcheck source=lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
env_file="${1:-$env_file}"

fail() {
  printf 'ERROR: %s\n' "$1" >&2
  exit 1
}

warn() {
  printf 'WARN: %s\n' "$1" >&2
}

load_env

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
  password|root)
    fail "MYSQL_ROOT_PASSWORD still looks like a placeholder."
    ;;
esac

# MESSAGE_ENCRYPTION_KEY is optional (falls back to JWT_SECRET), but
# .env.example ships a placeholder for it like the others.
for var_name in MYSQL_ROOT_PASSWORD JWT_SECRET TURN_SECRET MESSAGE_ENCRYPTION_KEY; do
  case "${!var_name:-}" in
    replace-*|change-*|secret)
      fail "$var_name still looks like a placeholder."
      ;;
  esac
done

# coturn must advertise a routable address. A private one means every relayed
# call fails, and it fails silently at ICE time rather than at startup.
case "$TURN_EXTERNAL_IP" in
  10.*|192.168.*|127.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*)
    warn "TURN_EXTERNAL_IP ($TURN_EXTERNAL_IP) is a private address. Relayed calls will fail unless this is the VM's public IP."
    ;;
esac

if [ "${#JWT_SECRET}" -lt 32 ]; then
  fail "JWT_SECRET must be at least 32 characters; services refuse to start otherwise."
fi

# Allowed until an SMS provider is wired into OtpService, but it means anyone
# can sign in as any phone number, so it must never be on silently.
if [ "${OTP_RETURN_CODE:-false}" != "false" ]; then
  warn "OTP_RETURN_CODE=true: login codes are returned by the API and shown in the app. Anyone can sign in as any phone number. Turn this off once SMS delivery works."
fi

for var_name in CORS_ALLOWED_ORIGIN_PATTERNS WEBSOCKET_ALLOWED_ORIGIN_PATTERNS; do
  case "${!var_name}" in
    *localhost*|*127.0.0.1*|*\**|*your-domain.example*)
      fail "$var_name must be a real production origin, not localhost, '*', or the example domain."
      ;;
  esac
done

if [ "$PUBLIC_DOMAIN" = ":80" ] || [ "$PUBLIC_DOMAIN" = "localhost" ]; then
  warn "PUBLIC_DOMAIN is not a public HTTPS hostname. This is okay only for temporary IP-only testing."
fi

printf 'Production environment validation passed for %s\n' "$env_file"
