# Pairing Audio Tools with Navidrome (LXC and homelab)

Audio Tools is a companion service for Navidrome or any Subsonic-compatible server. It checks file quality, edits metadata, identifies songs from audio fingerprints when tags are missing, organizes albums, and writes quality tags. It does not replace the streaming server.

## How the two services connect

```text
Browser
  ├── Navidrome (port 4533): browse, playlists, streaming
  └── Audio Tools (port 5050): quality checks, metadata editor, song recognition, organizer, tagging
              │
              ├── reads and writes metadata in the shared music directory
              └── calls the Navidrome Subsonic API (ping, scan, smart playlists)

Shared music directory: for example /srv/music or /mnt/vault/GleVault/Hires
```

- Both services must see the same music library. The mounted path can be different in each container or LXC.
- Audio Tools sends one rescan request to Navidrome after a successful organize, tag, metadata edit, or duplicate-archive action. A Navidrome connection failure does not undo local changes.
- The track panel has a local preview player. Normal listening stays in Navidrome.

## Option 1: Docker image or Compose

Use the published GHCR image or build from source with [`docker-compose.yml`](docker-compose.yml):

```bash
MUSIC_DIR=/srv/music docker compose pull
MUSIC_DIR=/srv/music docker compose up -d
# or build locally:
MUSIC_DIR=/srv/music docker compose up -d --build
```

This starts both `audio-tools` (port 5050) and `navidrome` (port 4533) with the same `MUSIC_DIR` mounted at `/music`. If you already run Navidrome separately, remove the `navidrome` service and the `depends_on` entry, then point Audio Tools at your existing server URL.

For a managed Linux install with update and uninstall commands, use [`scripts/audio-tools-docker.sh`](scripts/audio-tools-docker.sh):

```bash
sudo ./scripts/audio-tools-docker.sh install --music-dir /srv/music --port 5050
sudo ./scripts/audio-tools-docker.sh update
sudo ./scripts/audio-tools-docker.sh uninstall
```

See [docs/deployment.md](docs/deployment.md) for options, cache backups, and uninstall/data rules.

## Option 2: systemd inside an LXC

Example setup: source at `/opt/audio-tools`, music at `/srv/music`.

Create `/etc/systemd/system/audio-tools.service` (a full example is in [`deploy/audio-tools.service`](deploy/audio-tools.service)):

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

Create `/etc/audio-tools/env`:

```bash
HIRES_VAULT_DIR=/srv/music
AUDIO_TOOLS_CACHE_DIR=/var/lib/audio-tools/cache
HOST=0.0.0.0
PORT=5050
# Optional, for online AcoustID song recognition:
# ACOUSTID_CLIENT_KEY=your-client-key
```

Enable the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now audio-tools
```

Make sure the service user can read and write the music directory and the cache directory. Source installs need `ffmpeg`, `ffprobe`, `flac`, and Chromaprint (`fpcalc`) for song recognition and duplicate fingerprinting, plus `rsgain` for ReplayGain measurement. Install `fpcalc` with `libchromaprint-tools` (Debian/Ubuntu) or `nix profile add nixpkgs#chromaprint` (NixOS); `start.sh` adds `~/.nix-profile/bin` and `~/.local/bin` to `PATH`, so user-profile installs are found without changing the service environment.

## Configure Navidrome in the UI

Open `http://<LXC-IP>:5050` and go to **Cài đặt** → **Navidrome / Subsonic**:

- **Server URL**: `http://127.0.0.1:4533` if Navidrome runs in the same LXC, `http://navidrome:4533` on the same Compose network, or the Navidrome hostname/IP.
- **Username / Password**: a Navidrome admin account.
- Click **Kiểm tra kết nối**, then **Lưu kết nối**.

The password is stored only on the server at `AUDIO_TOOLS_CACHE_DIR/navidrome.json` with mode `0600`. The API returns only `server_url`, `username`, `configured`, and `password_saved`.

Use **Quét thư viện** to request a normal scan, tick **Quét đầy đủ khi yêu cầu Navidrome quét** for a full scan, and use **Trạng thái quét** to check whether Navidrome is scanning.

## Metadata editing and song recognition

- Open a track in the track panel and go to **Tổng quan → Sửa metadata** to read tags directly from the file, inspect raw tags, and edit title, artist, album artist, album, track/disc, year, genre, and composer. Saving tag-only edits keeps the existing quality result attached.
- Song recognition (Chromaprint) is enabled by default. At startup the app begins indexing tagged tracks in the background; the four toggles (`enabled`, `auto_index`, `auto_recognize`, `online_lookup`) live in **Cài đặt → Tính năng & nhận diện** and save immediately. Progress, indexed count, and a manual **Cập nhật chỉ mục** / **Lập chỉ mục thư viện** action are in the same card.
- If metadata is missing, opening the metadata editor runs **Nhận diện bài hát** automatically when `auto_recognize` is on; you can also click the button manually. Candidates show source (`Thư viện` or `AcoustID`), match percentage, title/artist/album/year, and **Điền vào form**; review and save with **Lưu metadata**.
- In **Sắp xếp**, `REVIEW` rows missing metadata have **Nhận diện Chromaprint** with inline candidates and **Điền metadata**; the plan header also offers **Nhận diện thiếu metadata (N)** with progress and **Dừng**, auto-filling strong matches (≥85%) and rebuilding the plan. Files are only moved when you click **Áp dụng**.
- With an optional AcoustID client key (**Cài đặt → Tính năng & nhận diện → AcoustID client key** or `ACOUSTID_CLIENT_KEY`), files without a strong local match query AcoustID while **Tra AcoustID trực tuyến** is on (default). Only the fingerprint and duration are sent; audio files, filenames, and paths are not uploaded. Without a key, recognition stays fully offline.
- Full details: [docs/song-recognition.md](docs/song-recognition.md).

## Smart playlists

The **Smart Playlist** section can install `.nsp` files into the music directory. They filter by the quality tags written by Audio Tools, such as `Hi-Res — phổ đạt`, `Nghi upscale / fake Hi-Res`, and `Fake Hi-Res — padding bit`. These playlists filter tags only. They do not prove source provenance.

## Notes

- Run one application worker. Cache data lives in `AUDIO_TOOLS_CACHE_DIR`. Back it up to keep tag backups, duplicate decisions, recognition index/config, and rollback journals.
- Audio Tools has no built-in authentication. Put it behind an authenticated reverse proxy if it is reachable from other machines.
- A verdict of "Nghi upscale / fake Hi-Res" is based on clear spectral or bit-padding evidence and includes the measured evidence. It is a strong heuristic, not proof of recording history.
- Windows x64 installers and Docker lifecycle scripts are documented in [docs/deployment.md](docs/deployment.md).
