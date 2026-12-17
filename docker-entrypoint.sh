#!/bin/sh
# Run the app as a matching host UID/GID so organized files stay writable on the host.
set -eu

PUID="${PUID:-1000}"
PGID="${PGID:-1000}"
APP_USER="audio-tools"

if [ "$(id -u)" = "0" ]; then
    case "$PUID" in
        ''|*[!0-9]*) echo "PUID must be numeric" >&2; exit 1 ;;
    esac
    case "$PGID" in
        ''|*[!0-9]*) echo "PGID must be numeric" >&2; exit 1 ;;
    esac
    current_uid="$(id -u "$APP_USER")"
    current_gid="$(id -g "$APP_USER")"
    if [ "$current_gid" != "$PGID" ]; then
        groupmod -o -g "$PGID" "$APP_USER"
    fi
    if [ "$current_uid" != "$PUID" ]; then
        usermod -o -u "$PUID" "$APP_USER"
    fi
    mkdir -p /cache "$HOME" 2>/dev/null || true
    chown -R "$PUID:$PGID" /cache 2>/dev/null || true
    chown "$PUID:$PGID" "$HOME" 2>/dev/null || true
    exec gosu "$PUID:$PGID" "$@"
fi

exec "$@"
