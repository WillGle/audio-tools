# Audio Tools — homelab service paired with Navidrome / Subsonic
FROM python:3.12-slim

ARG AUDIO_TOOLS_VERSION=2.0.0
ARG VCS_REF=unknown

LABEL org.opencontainers.image.title="Audio Tools" \
      org.opencontainers.image.description="Album-centric audio quality checker and music organizer for Navidrome/homelab" \
      org.opencontainers.image.version="${AUDIO_TOOLS_VERSION}" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.source="https://github.com/WillGle/audio-tools" \
      org.opencontainers.image.licenses="MIT"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HIRES_VAULT_DIR=/music \
    AUDIO_TOOLS_CACHE_DIR=/cache \
    HOST=0.0.0.0 \
    PORT=5050 \
    PUID=1000 \
    PGID=1000 \
    HOME=/home/audio-tools

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        ffmpeg \
        flac \
        gosu \
        libchromaprint-tools \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 audio-tools \
    && useradd --uid 1000 --gid 1000 --create-home --shell /usr/sbin/nologin audio-tools \
    && mkdir -p /music /cache /app \
    && chown audio-tools:audio-tools /music /cache /app

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=audio-tools:audio-tools app.py organize_library.py check_hires.py ./
COPY --chown=audio-tools:audio-tools core ./core
COPY --chown=audio-tools:audio-tools static ./static
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh

VOLUME ["/music", "/cache"]
EXPOSE 5050

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT:-5050}/api/health" || exit 1

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port \"${PORT:-5050}\""]
