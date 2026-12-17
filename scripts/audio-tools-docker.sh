#!/usr/bin/env bash
# Install, update, inspect, and uninstall Audio Tools using the Docker image.
set -euo pipefail

DEFAULT_IMAGE="ghcr.io/willgle/audio-tools:latest"
HOME_DIR="${AUDIO_TOOLS_HOME:-/opt/audio-tools}"
PROJECT="${AUDIO_TOOLS_PROJECT:-audio-tools}"
COMMAND=""
MUSIC_DIR=""
PORT=""
BIND_ADDRESS=""
IMAGE=""
VERSION=""
PUID=""
PGID=""
NO_PULL=0
PURGE=0
YES=0
ENV_FILE=""
COMPOSE_FILE=""

usage() {
    cat <<'EOF'
Usage: audio-tools-docker.sh <command> [options]

Commands:
  install     Install Audio Tools as a Docker Compose service
  update      Pull a newer image and recreate the service (keeps music and cache)
  uninstall   Remove the service; keeps the cache volume unless --purge is used
  status      Show service status and health
  logs        Follow container logs

Options:
  --music-dir DIR   Music library root on the host (required for install)
  --port PORT       Host port (default: 5050)
  --bind ADDR       Host bind address (default: 0.0.0.0; use 127.0.0.1 for local only)
  --image IMAGE     Full Docker image reference
  --version TAG     Image tag on ghcr.io/willgle/audio-tools (for example 2.0.0)
  --puid UID        Host UID for files written by the container (default: current user)
  --pgid GID        Host GID for files written by the container (default: current group)
  --home DIR        Install/config directory (default: /opt/audio-tools)
  --project NAME    Docker Compose project name (default: audio-tools)
  --no-pull         Do not pull the image (use a locally built image)
  --purge           With uninstall: also delete the cache volume and backups
  --yes, -y         Assume yes for --purge confirmation
  -h, --help        Show this help

Environment:
  AUDIO_TOOLS_HOME     Same as --home
  AUDIO_TOOLS_PROJECT  Same as --project
EOF
}

log() { printf '[audio-tools] %s\n' "$*"; }
die() { printf '[audio-tools] error: %s\n' "$*" >&2; exit 1; }

require_docker() {
    command -v docker >/dev/null 2>&1 || die "docker is not installed"
    docker info >/dev/null 2>&1 || die "cannot talk to the Docker daemon (is it running and is your user allowed to use docker?)"
    docker compose version >/dev/null 2>&1 || die "Docker Compose v2 plugin is required (docker compose)"
}

env_quote() {
    local v="$1"
    v="${v//\\/\\\\}"
    v="${v//\"/\\\"}"
    v="${v//\$/\\\$}"
    printf '"%s"' "$v"
}

env_get() {
    local key="$1" line val
    [ -f "$ENV_FILE" ] || return 1
    line="$(grep -E "^${key}=" "$ENV_FILE" | tail -n 1)" || return 1
    val="${line#*=}"
    if [ "${val:0:1}" = '"' ] && [ "${val: -1}" = '"' ]; then
        val="${val:1:$((${#val} - 2))}"
        val="${val//\\\"/\"}"
        val="${val//\\\$/\$}"
        val="${val//\\\\/\\}"
    fi
    printf '%s' "$val"
}

load_installed() {
    ENV_FILE="$HOME_DIR/.env"
    COMPOSE_FILE="$HOME_DIR/docker-compose.yml"
    [ -f "$ENV_FILE" ] && [ -f "$COMPOSE_FILE" ] || die "Audio Tools is not installed in $HOME_DIR (missing .env or docker-compose.yml)"
    MUSIC_DIR="${MUSIC_DIR:-$(env_get MUSIC_DIR || true)}"
    PORT="${PORT:-$(env_get PORT || true)}"
    BIND_ADDRESS="${BIND_ADDRESS:-$(env_get BIND_ADDRESS || true)}"
    PUID="${PUID:-$(env_get PUID || true)}"
    PGID="${PGID:-$(env_get PGID || true)}"
    IMAGE_FROM_ENV="$(env_get AUDIO_TOOLS_IMAGE || true)"
    IMAGE="${IMAGE:-$IMAGE_FROM_ENV}"
    PORT="${PORT:-5050}"
    BIND_ADDRESS="${BIND_ADDRESS:-0.0.0.0}"
    PUID="${PUID:-1000}"
    PGID="${PGID:-1000}"
}

compose() {
    docker compose -p "$PROJECT" --project-directory "$HOME_DIR" --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

write_compose_file() {
    cat > "$COMPOSE_FILE" <<'EOF'
services:
  audio-tools:
    image: ${AUDIO_TOOLS_IMAGE}
    restart: unless-stopped
    environment:
      HIRES_VAULT_DIR: /music
      AUDIO_TOOLS_CACHE_DIR: /cache
      HOST: 0.0.0.0
      PORT: 5050
      PUID: ${PUID}
      PGID: ${PGID}
    volumes:
      - ${MUSIC_DIR}:/music
      - audio-tools-cache:/cache
    ports:
      - "${BIND_ADDRESS}:${PORT}:5050"

volumes:
  audio-tools-cache:
EOF
}

write_env_file() {
    local tmp="${ENV_FILE}.tmp.$$"
    umask 077
    {
        printf 'COMPOSE_PROJECT_NAME=%s\n' "$PROJECT"
        printf 'AUDIO_TOOLS_IMAGE=%s\n' "$(env_quote "$IMAGE")"
        printf 'MUSIC_DIR=%s\n' "$(env_quote "$MUSIC_DIR")"
        printf 'BIND_ADDRESS=%s\n' "$(env_quote "$BIND_ADDRESS")"
        printf 'PORT=%s\n' "$(env_quote "$PORT")"
        printf 'PUID=%s\n' "$(env_quote "$PUID")"
        printf 'PGID=%s\n' "$(env_quote "$PGID")"
    } > "$tmp"
    mv "$tmp" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
}

health_url() {
    local host="$BIND_ADDRESS"
    case "$host" in
        ''|0.0.0.0|::) host="127.0.0.1" ;;
        ::1) host="[::1]" ;;
    esac
    printf 'http://%s:%s/api/health' "$host" "$PORT"
}

health_ok() {
    local url body
    url="$(health_url)"
    if command -v curl >/dev/null 2>&1; then
        body="$(curl -fsS --max-time 3 "$url" 2>/dev/null || true)"
    elif command -v wget >/dev/null 2>&1; then
        body="$(wget -qO- --timeout=3 "$url" 2>/dev/null || true)"
    else
        body=""
    fi
    if printf '%s' "$body" | grep -q '"status":"ok"'; then
        return 0
    fi
    local container status
    container="$(compose ps -q audio-tools 2>/dev/null || true)"
    [ -n "$container" ] || return 1
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container" 2>/dev/null || true)"
    [ "$status" = "healthy" ]
}

wait_healthy() {
    local i
    for i in $(seq 1 75); do
        if health_ok; then
            return 0
        fi
        sleep 1
    done
    return 1
}

show_access() {
    local host="$BIND_ADDRESS"
    local display="$host"
    case "$host" in
        ''|0.0.0.0|::) display="127.0.0.1" ;;
    esac
    log "Audio Tools is ready: http://${display}:${PORT}/"
    if [ "$host" = "0.0.0.0" ]; then
        log "Listening on all interfaces (port ${PORT}). Put it behind an authenticated reverse proxy before exposing it to the internet."
    fi
    log "Music library: ${MUSIC_DIR}"
    log "Cache volume: $(cache_volume_name || echo "${PROJECT}_audio-tools-cache")"
}

cache_volume_name() {
    local name=""
    name="$(docker volume ls -q \
        --filter "label=com.docker.compose.project=${PROJECT}" \
        --filter "label=com.docker.compose.volume=audio-tools-cache" 2>/dev/null | head -n 1 || true)"
    if [ -z "$name" ] && docker volume inspect "${PROJECT}_audio-tools-cache" >/dev/null 2>&1; then
        name="${PROJECT}_audio-tools-cache"
    fi
    [ -n "$name" ] && printf '%s' "$name"
}

resolve_music_dir() {
    if [ -z "$MUSIC_DIR" ]; then
        if [ -t 0 ]; then
            read -r -p "Music library directory: " MUSIC_DIR
        else
            die "--music-dir is required for install"
        fi
    fi
    case "$MUSIC_DIR" in
        "~"|"~/"*) MUSIC_DIR="$HOME${MUSIC_DIR#\~}" ;;
    esac
    [ -n "$MUSIC_DIR" ] || die "--music-dir is required for install"
    mkdir -p "$MUSIC_DIR" || die "cannot create music directory: $MUSIC_DIR"
    [ -d "$MUSIC_DIR" ] || die "music path is not a directory: $MUSIC_DIR"
    MUSIC_DIR="$(cd "$MUSIC_DIR" && pwd -P)"
    [ "$MUSIC_DIR" != "/" ] || die "refusing to use / as the music library directory"
}

validate_number() {
    local name="$1" value="$2"
    case "$value" in
        ''|*[!0-9]*) die "$name must be a positive number: $value" ;;
    esac
    [ "$value" -gt 0 ] || die "$name must be a positive number: $value"
}

validate_numeric() {
    local name="$1" value="$2"
    case "$value" in
        ''|*[!0-9]*) die "$name must be a number: $value" ;;
    esac
}

default_uid() {
    if [ -n "${PUID:-}" ]; then
        printf '%s' "$PUID"
    elif [ "$(id -u)" = "0" ] && [ -n "${SUDO_UID:-}" ]; then
        printf '%s' "$SUDO_UID"
    else
        id -u
    fi
}

default_gid() {
    if [ -n "${PGID:-}" ]; then
        printf '%s' "$PGID"
    elif [ "$(id -u)" = "0" ] && [ -n "${SUDO_GID:-}" ]; then
        printf '%s' "$SUDO_GID"
    else
        id -g
    fi
}

cmd_install() {
    require_docker
    if [ -f "$HOME_DIR/.env" ] || [ -f "$HOME_DIR/docker-compose.yml" ]; then
        die "Audio Tools is already installed in $HOME_DIR. Use '$0 update' to upgrade or '$0 uninstall' first."
    fi
    resolve_music_dir
    PORT="${PORT:-5050}"
    validate_number "port" "$PORT"
    [ "$PORT" -le 65535 ] || die "port must be between 1 and 65535"
    BIND_ADDRESS="${BIND_ADDRESS:-0.0.0.0}"
    PUID="$(default_uid)"
    PGID="$(default_gid)"
    validate_numeric "PUID" "$PUID"
    validate_numeric "PGID" "$PGID"
    if [ -n "$IMAGE" ] && [ -n "$VERSION" ]; then
        die "use either --image or --version, not both"
    fi
    if [ -z "$IMAGE" ]; then
        if [ -n "$VERSION" ]; then
            IMAGE="ghcr.io/willgle/audio-tools:${VERSION}"
        else
            IMAGE="$DEFAULT_IMAGE"
        fi
    fi
    mkdir -p "$HOME_DIR" || die "cannot create $HOME_DIR (try sudo or --home DIR)"
    [ -w "$HOME_DIR" ] || die "directory is not writable: $HOME_DIR (try sudo or --home DIR)"
    ENV_FILE="$HOME_DIR/.env"
    COMPOSE_FILE="$HOME_DIR/docker-compose.yml"
    write_compose_file
    write_env_file

    if [ "$NO_PULL" = "0" ]; then
        log "Pulling ${IMAGE}..."
        compose pull audio-tools
    else
        docker image inspect "$IMAGE" >/dev/null 2>&1 || die "local image not found: $IMAGE"
    fi
    log "Starting Audio Tools..."
    compose up -d --remove-orphans
    if ! wait_healthy; then
        log "Container logs:"
        compose logs --tail=100 || true
        die "Audio Tools did not become healthy in time. Check logs with '$0 logs --home $HOME_DIR --project $PROJECT'."
    fi
    show_access
    log "Uninstall with: $0 uninstall --home $HOME_DIR --project $PROJECT"
}

cmd_update() {
    require_docker
    load_installed
    if [ -n "$IMAGE" ] && [ -n "$VERSION" ]; then
        die "use either --image or --version, not both"
    fi
    if [ -n "$IMAGE" ]; then
        NEW_IMAGE="$IMAGE"
    elif [ -n "$VERSION" ]; then
        repo="$IMAGE"
        last="${repo##*/}"
        if [ "${last#*:}" != "$last" ]; then
            repo="${repo%:*}"
        fi
        NEW_IMAGE="${repo}:${VERSION}"
    else
        NEW_IMAGE="$IMAGE"
    fi
    [ -n "$NEW_IMAGE" ] || die "no image configured"
    log "Updating Audio Tools: ${IMAGE} -> ${NEW_IMAGE}"
    if [ "$NO_PULL" = "0" ]; then
        docker pull "$NEW_IMAGE" || die "could not pull $NEW_IMAGE"
    else
        docker image inspect "$NEW_IMAGE" >/dev/null 2>&1 || die "local image not found: $NEW_IMAGE"
    fi

    # Best-effort cache snapshot before recreating the container.
    local volume backup_dir stamp backup_file
    volume="$(cache_volume_name || true)"
    if [ -n "$volume" ]; then
        backup_dir="$HOME_DIR/backups"
        stamp="$(date -u +%Y%m%dT%H%M%SZ)"
        backup_file="cache-${stamp}.tar.gz"
        mkdir -p "$backup_dir" 2>/dev/null || true
        if [ -d "$backup_dir" ] && [ -w "$backup_dir" ]; then
            log "Backing up cache volume to ${backup_dir}/${backup_file}..."
            if ! docker run --rm --user "$(id -u):$(id -g)" --entrypoint python \
                -v "${volume}:/cache:ro" \
                -v "${backup_dir}:/backup" \
                "$NEW_IMAGE" -c "import tarfile; t=tarfile.open('/backup/${backup_file}', 'w:gz'); t.add('/cache', arcname='cache'); t.close()" >/dev/null 2>&1; then
                log "Warning: cache backup failed; continuing with the update."
                rm -f "${backup_dir}/${backup_file}" 2>/dev/null || true
            else
                ls -1t "${backup_dir}"/cache-*.tar.gz 2>/dev/null | tail -n +6 | while read -r old; do
                    rm -f "$old" || true
                done
            fi
        fi
    fi

    IMAGE="$NEW_IMAGE"
    write_env_file
    compose up -d --remove-orphans
    if ! wait_healthy; then
        log "Container logs:"
        compose logs --tail=100 || true
        die "updated container did not become healthy. Cache backup (if created) is in ${HOME_DIR}/backups."
    fi
    log "Audio Tools updated to image ${IMAGE}."
    show_access
}

confirm_purge() {
    if [ "$YES" = "1" ]; then
        return 0
    fi
    [ -t 0 ] || die "--purge requires --yes in non-interactive mode"
    printf 'Delete the Audio Tools cache volume and backups? Music files are never touched. [y/N] '
    read -r answer
    case "$answer" in
        y|Y|yes|YES) return 0 ;;
        *) return 1 ;;
    esac
}

cmd_uninstall() {
    require_docker
    if [ ! -f "$HOME_DIR/.env" ] && [ ! -f "$HOME_DIR/docker-compose.yml" ]; then
        log "Audio Tools is not installed in $HOME_DIR."
        return 0
    fi
    load_installed
    if [ "$PURGE" = "1" ] && ! confirm_purge; then
        log "Uninstall cancelled."
        return 1
    fi
    local volume=""
    volume="$(cache_volume_name || true)"
    log "Stopping and removing the Audio Tools container..."
    compose down --remove-orphans || die "could not stop the Audio Tools container"
    rm -f "$ENV_FILE" "$COMPOSE_FILE"
    if [ "$PURGE" = "1" ]; then
        if [ -n "$volume" ]; then
            docker volume rm "$volume" >/dev/null 2>&1 || log "Warning: could not remove cache volume ${volume}"
        fi
        rm -rf "$HOME_DIR/backups"
        rmdir "$HOME_DIR" 2>/dev/null || true
        log "Removed cache volume and backups. Music library was not touched: ${MUSIC_DIR}"
    else
        log "Removed the service. The cache volume and backups were kept."
        log "Music library was not touched: ${MUSIC_DIR}"
        log "Re-run uninstall with --purge to remove cached analysis data and backups."
    fi
}

cmd_status() {
    require_docker
    load_installed
    log "Install directory: ${HOME_DIR}"
    log "Image:             ${IMAGE}"
    log "Music library:     ${MUSIC_DIR}"
    log "Bind address:      ${BIND_ADDRESS}:${PORT}"
    compose ps || true
    if health_ok; then
        log "Health:            healthy ($(health_url))"
    else
        log "Health:            not healthy ($(health_url))"
        return 1
    fi
}

cmd_logs() {
    require_docker
    load_installed
    compose logs -f --tail=200
}

while [ "$#" -gt 0 ]; do
    case "$1" in
        install|update|uninstall|status|logs)
            if [ -n "$COMMAND" ]; then
                die "unexpected command: $1"
            fi
            COMMAND="$1"
            shift
            ;;
        --music-dir) MUSIC_DIR="${2:-}"; [ -n "$MUSIC_DIR" ] || die "--music-dir needs a value"; shift 2 ;;
        --music-dir=*) MUSIC_DIR="${1#*=}"; shift ;;
        --port) PORT="${2:-}"; [ -n "$PORT" ] || die "--port needs a value"; shift 2 ;;
        --port=*) PORT="${1#*=}"; shift ;;
        --bind) BIND_ADDRESS="${2:-}"; [ -n "$BIND_ADDRESS" ] || die "--bind needs a value"; shift 2 ;;
        --bind=*) BIND_ADDRESS="${1#*=}"; shift ;;
        --image) IMAGE="${2:-}"; [ -n "$IMAGE" ] || die "--image needs a value"; shift 2 ;;
        --image=*) IMAGE="${1#*=}"; shift ;;
        --version) VERSION="${2:-}"; [ -n "$VERSION" ] || die "--version needs a value"; shift 2 ;;
        --version=*) VERSION="${1#*=}"; shift ;;
        --home) HOME_DIR="${2:-}"; [ -n "$HOME_DIR" ] || die "--home needs a value"; shift 2 ;;
        --home=*) HOME_DIR="${1#*=}"; shift ;;
        --project) PROJECT="${2:-}"; [ -n "$PROJECT" ] || die "--project needs a value"; shift 2 ;;
        --project=*) PROJECT="${1#*=}"; shift ;;
        --puid) PUID="${2:-}"; [ -n "$PUID" ] || die "--puid needs a value"; shift 2 ;;
        --puid=*) PUID="${1#*=}"; shift ;;
        --pgid) PGID="${2:-}"; [ -n "$PGID" ] || die "--pgid needs a value"; shift 2 ;;
        --pgid=*) PGID="${1#*=}"; shift ;;
        --no-pull) NO_PULL=1; shift ;;
        --purge) PURGE=1; shift ;;
        --yes|-y) YES=1; shift ;;
        -h|--help) usage; exit 0 ;;
        *) die "unknown option or command: $1 (use --help)" ;;
    esac
done

[ -n "$COMMAND" ] || { usage >&2; exit 1; }
ENV_FILE="$HOME_DIR/.env"
COMPOSE_FILE="$HOME_DIR/docker-compose.yml"

case "$COMMAND" in
    install) cmd_install ;;
    update) cmd_update ;;
    uninstall) cmd_uninstall ;;
    status) cmd_status ;;
    logs) cmd_logs ;;
esac
