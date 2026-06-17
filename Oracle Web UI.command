#!/bin/zsh
set -e

LOCAL_PORT="${ORACLE_WEB_LOCAL_PORT:-8790}"
REMOTE_PORT="${ORACLE_WEB_REMOTE_PORT:-8790}"
URL="${ORACLE_WEB_URL:-http://127.0.0.1:${LOCAL_PORT}}"

if ! nc -z 127.0.0.1 "$LOCAL_PORT" >/dev/null 2>&1; then
  ssh -fNT \
    -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 \
    -o ServerAliveCountMax=3 \
    -L "${LOCAL_PORT}:127.0.0.1:${REMOTE_PORT}" \
    oracle1
fi

TOKEN="$(ssh oracle1 "sudo sed -n 's/^ORACLE_WEB_TOKEN=//p' /etc/oracle-web/oracle-web.env")"
open "${URL}#token=${TOKEN}"
