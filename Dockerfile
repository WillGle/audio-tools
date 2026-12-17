# Audio Tools — homelab service paired with Navidrome / Subsonic
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HIRES_VAULT_DIR=/music \
    AUDIO_TOOLS_CACHE_DIR=/cache \
    HOST=0.0.0.0 \
    PORT=5050

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        ffmpeg \
        flac \
        libchromaprint-tools \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py organize_library.py check_hires.py ./
COPY core ./core
COPY static ./static

RUN mkdir -p /music /cache
VOLUME ["/music", "/cache"]
EXPOSE 5050

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:5050/api/health || exit 1

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "5050"]
