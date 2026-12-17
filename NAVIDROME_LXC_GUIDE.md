# Pairing Audio Tools with Navidrome (LXC and homelab)

Audio Tools is a companion service for Navidrome or any Subsonic-compatible server. It checks file quality, organizes albums, and writes quality tags. It does not replace the streaming server.

## How the two services connect

```text
Browser
  ├── Navidrome (port 4533): browse, playlists, streaming
  └── Audio Tools (port 5050): quality checks, album organizer, tagging
              │
              ├── reads and writes metadata in the shared music directory
              └── calls the Navidrome Subsonic API (ping, scan, smart playlists)

Shared music directory: for example /srv/music or /mnt/vault/GleVault/Hires
```

- Both services must see the same music library. The mounted path can be different in each container or LXC.
- Audio Tools sends one rescan request to Navidrome after a successful organize, tag, or duplicate-archive action. A Navidrome connection failure does not undo local changes.
- The track drawer has a local preview player. Normal listening stays in Navidrome.

## Option 1: Docker Compose

Use [`docker-compose.yml`](docker-compose.yml):

```bash
MUSIC_DIR=/srv/music docker compose up -d --build
```

This starts both `audio-tools` (port 5050) and `navidrome` (port 4533) with the same `MUSIC_DIR` mounted at `/music`. If you already run Navidrome separately, remove the `navidrome` service and the `depends_on` entry, then point Audio Tools at your existing server URL.

## Option 2: systemd inside an LXC

Example setup: source at `/opt/audio-tools`, music at `/srv/music`.

Create `/etc/systemd/system/audio-tools.service`:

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

[Install]
WantedBy=multi-user.target
```

Create `/etc/audio-tools/env`:

```bash
HIRES_VAULT_DIR=/srv/music
AUDIO_TOOLS_CACHE_DIR=/var/lib/audio-tools/cache
HOST=0.0.0.0
PORT=5050
```

Enable the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now audio-tools
```

Make sure the service user can read and write the music directory and the cache directory.

## Configure Navidrome in the UI

Open `http://<LXC-IP>:5050` and go to **Cài đặt** → **Navidrome / Subsonic**:

- **Server URL**: `http://127.0.0.1:4533` if Navidrome runs in the same LXC, `http://navidrome:4533` on the same Compose network, or the Navidrome hostname/IP.
- **Username / Password**: a Navidrome admin account.
- Click **Kiểm tra kết nối**, then **Lưu kết nối**.

The password is stored only on the server at `AUDIO_TOOLS_CACHE_DIR/navidrome.json` with mode `0600`. The API returns only `server_url`, `username`, `configured`, and `password_saved`.

Use **Quét thư viện** to request a normal scan, tick **Quét đầy đủ** for a full scan, and use **Trạng thái quét** to check whether Navidrome is scanning.

## Smart playlists

The **Smart Playlist** section can install `.nsp` files into the music directory. They filter by the quality tags written by Audio Tools, such as `Hi-Res — phổ đạt`, `Nghi upscale / fake Hi-Res`, and `Fake Hi-Res — padding bit`. These playlists filter tags only. They do not prove source provenance.

## Notes

- Run one application worker. Cache data lives in `AUDIO_TOOLS_CACHE_DIR`. Back it up to keep tag backups, duplicate decisions, and rollback journals.
- Audio Tools has no built-in authentication. Put it behind an authenticated reverse proxy if it is reachable from other machines.
- A verdict of "Nghi upscale / fake Hi-Res" is based on clear spectral or bit-padding evidence and includes the measured evidence. It is a strong heuristic, not proof of recording history.
