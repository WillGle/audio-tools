# Homelab deployment

Audio Tools is designed to run as one service beside Navidrome or another Subsonic-compatible server.

## Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `HIRES_VAULT_DIR` | `/mnt/vault/GleVault/Hires` | Music root. All API paths must resolve inside it. |
| `AUDIO_TOOLS_CACHE_DIR` | `./cache` (or `/tmp/audio-tools/cache` on Vercel) | Persistent state. Mount a volume or host path in production. |
| `HOST` | `127.0.0.1` | Set `0.0.0.0` in containers or for LAN access. |
| `PORT` | `5050` | HTTP port. |

Run one app worker. SQLite files and the in-memory semaphore assume a single process. Do not scale this app to multiple replicas sharing the cache directory.

## Docker Compose

`docker-compose.yml` contains both services:

```yaml
services:
  audio-tools:
    build: .
    environment:
      HIRES_VAULT_DIR: /music
      AUDIO_TOOLS_CACHE_DIR: /cache
      HOST: 0.0.0.0
      PORT: 5050
    volumes:
      - ${MUSIC_DIR:-./music}:/music
      - audio-tools-cache:/cache
    ports:
      - "5050:5050"
    depends_on:
      - navidrome

  navidrome:
    image: deluan/navidrome:latest
    environment:
      ND_MUSICFOLDER: /music
      ND_DATAFOLDER: /data
      ND_PORT: 4533
    volumes:
      - ${MUSIC_DIR:-./music}:/music
      - navidrome-data:/data
    ports:
      - "4533:4533"
```

Start:

```bash
MUSIC_DIR=/srv/music docker compose up -d --build
```

If you already run Navidrome separately, delete the `navidrome` service and the `depends_on` line from `audio-tools`. Mount the same music directory into both services. The mount path can differ between services.

The image is based on `python:3.12-slim` and installs:

- `ffmpeg`
- `flac`
- `libchromaprint-tools` (`fpcalc`)
- `curl` for the container health check

The default image does not install `rsgain`. The quality-tag action works without it. To measure ReplayGain, install `rsgain >= 3.6` in the image or place it in `PATH`.

Health check:

```bash
curl http://localhost:5050/api/health
```

## Pulling a prebuilt image

The build workflow publishes multi-arch images (`linux/amd64`, `linux/arm64`) to GHCR:

```bash
docker pull ghcr.io/<owner>/audio-tools:latest
```

If the GHCR package is private:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u <github-user> --password-stdin
```

The token needs `read:packages`. Package visibility and access are controlled in GitHub package settings.

## systemd

Example unit file: `deploy/audio-tools.service`.

```ini
[Unit]
Description=Audio Tools for Navidrome
After=network-online.target navidrome.service
Wants=network-online.target

[Service]
Type=simple
User=audio-tools
Group=audio-tools
WorkingDirectory=/opt/audio-tools
EnvironmentFile=-/etc/audio-tools/env
ExecStart=/usr/bin/env bash /opt/audio-tools/start.sh
Restart=always
RestartSec=5
ReadWritePaths=/srv/music /var/lib/audio-tools

[Install]
WantedBy=multi-user.target
```

Example environment file: `deploy/audio-tools.env.example`.

```bash
HIRES_VAULT_DIR=/srv/music
AUDIO_TOOLS_CACHE_DIR=/var/lib/audio-tools/cache
HOST=0.0.0.0
PORT=5050
```

Install:

```bash
sudo cp deploy/audio-tools.service /etc/systemd/system/
sudo install -d /etc/audio-tools
sudo cp deploy/audio-tools.env.example /etc/audio-tools/env
sudo systemctl daemon-reload
sudo systemctl enable --now audio-tools
```

Adjust paths and the service user. The user needs read/write access to the music directory and cache directory.

## Navidrome or Subsonic pairing

Open **Cài đặt** → **Navidrome / Subsonic**:

- URL examples:
  - same LXC or host: `http://127.0.0.1:4533`
  - same Compose network: `http://navidrome:4533`
  - separate host: `http://navidrome.lan:4533`
- Username and password: a Navidrome admin account.

Click **Kiểm tra kết nối** to ping the server, then **Lưu kết nối**.

Connection config is saved at `AUDIO_TOOLS_CACHE_DIR/navidrome.json` with mode `0600`. The API never returns the password. If the URL and username match the saved config and the password field is blank, the saved password is kept.

After organizer apply/rollback, tag apply/revert, or duplicate archive/restore changes at least one file, the app requests one Subsonic scan. The local result is reported separately from the scan result. A scan failure does not revert local changes.

## Reverse proxy and authentication

The app has no login page. For any untrusted network:

- put it behind an authenticated reverse proxy (Caddy, Traefik, Nginx, Authelia, etc.)
- restrict access to a trusted LAN or VPN
- consider HTTP basic auth plus HTTPS
- do not expose the raw port to the internet

The app only listens on `127.0.0.1` by default outside containers, which is the safest default for local use.

## Backups

Back up `AUDIO_TOOLS_CACHE_DIR` to keep:

- `navidrome.json`
- `tag_backups.sqlite` (needed for tag restore/rollback)
- `duplicate_review.sqlite`
- `audio_scoring.sqlite`
- scan caches

The music directory itself contains `.metadata_organize_rollback.json` and `_Duplicates_Archive/` when the corresponding actions are used. Keep your own regular backup of music files; the duplicate archive is inside the same vault and does not save disk space.
