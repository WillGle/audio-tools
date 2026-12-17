# Deployment

Audio Tools runs as one service beside Navidrome or another Subsonic-compatible server. Three supported deployment methods are Docker (Linux), the Windows `.exe` installer, and a source/systemd install.

## Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `HIRES_VAULT_DIR` | `/mnt/vault/GleVault/Hires` (source) / `/music` (Docker) | Music root. All API paths must resolve inside it. |
| `AUDIO_TOOLS_CACHE_DIR` | `./cache` (source), `/cache` (Docker), `%LOCALAPPDATA%\AudioTools\cache` (Windows app) | Persistent state: SQLite databases, Navidrome config, rollback logs, spectrograms, tag backups, logs. |
| `HOST` | `127.0.0.1` | Set `0.0.0.0` in containers for LAN access. |
| `PORT` | `5050` | HTTP port. |
| `PUID` / `PGID` | `1000` / `1000` | Docker only. UID/GID used for files written into the mounted music directory. |
| `AUDIO_TOOLS_AUTO_INDEX` | `1` | Set `0` to suppress the startup recognition index run (tests/maintenance) without changing the saved toggle. |
| `ACOUSTID_CLIENT_KEY` | unset | Optional. AcoustID application key for online song identification. Can also be saved in Settings (stored in the cache directory with mode `0600`). |

Run one app worker. SQLite files and the in-memory semaphore assume a single process. Do not scale this app to multiple replicas sharing the cache directory.

## Docker image (Linux)

The build workflow publishes multi-arch images (`linux/amd64`, `linux/arm64`):

```bash
docker pull ghcr.io/willgle/audio-tools:latest
```

If the GHCR package is private:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u <github-user> --password-stdin
```

The token needs `read:packages`. Package visibility and access are controlled in GitHub package settings.

The image is based on `python:3.12-slim` and includes:

- `ffmpeg` and `ffprobe`
- `flac`
- `libchromaprint-tools` (`fpcalc`)
- `curl` for the container health check
- `gosu` for dropping root to `PUID`/`PGID` at startup

The default image does not install `rsgain`. Quality classification tags work without it. To write ReplayGain tags, build a custom image that installs `rsgain >= 3.6` or place `rsgain` in `PATH`.

Container defaults:

- Music root: `/music` (mount your library read/write)
- Cache: `/cache` (mount a named volume or host directory)
- Internal HTTP port: `5050`
- Runtime user: `PUID:PGID` (default `1000:1000`; set `PUID`/`PGID` to the host owner of the music directory)

### Managed install, update, and uninstall

`scripts/audio-tools-docker.sh` writes a Compose file and `.env` into `/opt/audio-tools` (override with `--home DIR` or `AUDIO_TOOLS_HOME`) and uses the Compose project `audio-tools` (override with `--project NAME`).

```bash
# Install: requires the music directory; creates it if missing.
sudo ./scripts/audio-tools-docker.sh install --music-dir /srv/music --port 5050
# Bind to localhost only:
sudo ./scripts/audio-tools-docker.sh install --music-dir /srv/music --bind 127.0.0.1

# Check status and follow logs
sudo ./scripts/audio-tools-docker.sh status
sudo ./scripts/audio-tools-docker.sh logs

# Update: pull the image, snapshot the cache volume, recreate the container.
sudo ./scripts/audio-tools-docker.sh update
sudo ./scripts/audio-tools-docker.sh update --version 2.0.0

# Uninstall: stops and removes the container/network; keeps cache volume and backups.
sudo ./scripts/audio-tools-docker.sh uninstall
# Also delete the cache volume and backups (asks for confirmation unless --yes):
sudo ./scripts/audio-tools-docker.sh uninstall --purge
```

Install options: `--music-dir DIR`, `--port PORT`, `--bind ADDR`, `--image IMAGE`, `--version TAG`, `--puid UID`, `--pgid GID`, `--home DIR`, `--project NAME`, `--no-pull` (use a local image, useful for testing).

Data rules:

- **Music directory**: never deleted or modified by install/update/uninstall. The app itself may edit files when you explicitly organize, tag, or edit metadata in the UI.
- **Cache volume**: named `${PROJECT}_audio-tools-cache`. It survives updates and normal uninstall, so a reinstall reattaches existing analysis results, Navidrome settings, and tag backups. Only `uninstall --purge` removes it.
- **Update backup**: before recreating the container, `update` writes a compressed snapshot of the cache volume to `<home>/backups/cache-<UTC timestamp>.tar.gz` and keeps the newest 5 files. If the backup fails, the update continues with a warning.
- **Config**: `<home>/docker-compose.yml` and `<home>/.env` (mode `0600`). Re-run `install` only after uninstalling, or edit the `.env` values and run `update`/Compose manually.

The script auto-detects `SUDO_UID`/`SUDO_GID` when run with `sudo`, so files written into the music directory are owned by the invoking user. If the music directory is owned by a different user, pass `--puid`/`--pgid` explicitly.

### Manual Docker Compose

`docker-compose.yml` in the repository contains both Audio Tools and Navidrome sharing `MUSIC_DIR`:

```bash
# Use the published image:
MUSIC_DIR=/srv/music docker compose pull
MUSIC_DIR=/srv/music docker compose up -d

# Or build from source:
MUSIC_DIR=/srv/music docker compose up -d --build
```

Mount the same music directory into Navidrome and Audio Tools. The mount path can differ between services. Remove the `navidrome` service and `depends_on` entry if you already run Navidrome separately.

Health check:

```bash
curl http://localhost:5050/api/health
# {"status":"ok","app":"audio-tools","version":"2.0.0",...}
```

Container logs and health:

```bash
docker logs -f audio-tools
docker inspect --format '{{.State.Health.Status}}' audio-tools
```

## Windows x64 installer

The Windows build produces a portable application folder and an Inno Setup installer named `AudioTools-Setup-<version>.exe`. It is attached to GitHub Releases for tags such as `v2.0.0`.

Requirements: Windows 10/11 x64 (or Windows Server 2019/2022 x64). No separate Python, FFmpeg, or FLAC installation is needed; the app bundles them.

### Install flow

1. Run `AudioTools-Setup-<version>.exe`. The installer is per-user (`PrivilegesRequired=lowest`) and installs by default to `%LOCALAPPDATA%\Programs\AudioTools`.
2. Choose the music library folder on the **Thư viện nhạc** page. It defaults to `Documents\Music`, is created if missing, and is remembered for later upgrades.
3. Optional: enable the Desktop shortcut task (unchecked by default). A Start Menu shortcut is always created.
4. At the end, **Khởi chạy Audio Tools** is checked. The launcher starts the local server and opens `http://127.0.0.1:5050/` in the default browser.

Installed layout:

| Path | Contents |
| --- | --- |
| `%LOCALAPPDATA%\Programs\AudioTools\AudioTools.exe` | Desktop launcher and local server. |
| `%LOCALAPPDATA%\Programs\AudioTools\_internal\tools\` | Bundled `ffmpeg.exe`, `ffprobe.exe`, `flac.exe`, `rsgain.exe`, `fpcalc.exe`, required DLLs, presets, and third-party license files. |
| `%APPDATA%\AudioTools\config.ini` | Installer-written settings: `music_dir`, `port`, `open_browser`. |
| `%LOCALAPPDATA%\AudioTools\cache\` | Persistent state (SQLite databases, Navidrome config, tag backups, spectrograms). |
| `%LOCALAPPDATA%\AudioTools\cache\logs\audio-tools.log` | Runtime log file. |

### Running

Launching `AudioTools.exe` opens a small control window showing the music folder, cache, log path, and current URL, with **Mở giao diện** and **Dừng và thoát** buttons.

- The launcher opens the browser once the server is healthy.
- If Audio Tools is already running on the configured port, launching `AudioTools.exe` again opens the existing web UI instead of starting a second server.
- If another program uses port 5050, the launcher picks the next free port (up to 25 ports ahead) and shows it in the control window and browser URL.
- Closing the control window or clicking **Dừng và thoát** stops the server gracefully.
- Changing the music folder without reinstalling: edit `music_dir=` in `%APPDATA%\AudioTools\config.ini` (or set `HIRES_VAULT_DIR`) and restart the app.

Command-line flags for `AudioTools.exe`:

- `--vault PATH` — override the music library root.
- `--cache-dir PATH` — override the cache directory.
- `--port PORT` — preferred HTTP port.
- `--no-browser` — start without opening the browser.
- `--headless` — run the server without the Tk control window (for scripts/tests).
- `--self-test` — verify bundled tools, static files, and app imports, then exit with code 0 or 1.

### Update flow

Run the newer `AudioTools-Setup-<version>.exe` over the existing installation:

- The installer uses the same `AppId`, closes the running `AudioTools.exe` through Restart Manager, and replaces files in place.
- The music-library page is pre-filled from the existing `%APPDATA%\AudioTools\config.ini`, so the previous folder is preserved by default.
- `%LOCALAPPDATA%\AudioTools\cache` (analysis results, tag backups, Navidrome config) and `%APPDATA%\AudioTools\config.ini` are preserved.
- Music files are never touched by the installer.

### Uninstall flow

Use Windows **Settings → Apps → Audio Tools → Uninstall**, or the Start Menu uninstaller.

- The uninstaller removes the application files and shortcuts.
- It asks whether to delete cached analysis data and settings under `%LOCALAPPDATA%\AudioTools` and `%APPDATA%\AudioTools` (default is **No**, keep them).
- The music folder is never deleted.
- Silent uninstall (`unins000.exe /VERYSILENT /SUPPRESSMSGBOXES`) keeps cache and settings by default.

### Building the Windows installer locally

Requirements on Windows: Python 3.12 x64, Inno Setup 6 (for `ISCC.exe`), PowerShell, and internet access for the first tool download.

```powershell
python -m pip install -r requirements.txt pyinstaller
powershell -ExecutionPolicy Bypass -File packaging\windows\build-installer.ps1 -Version 2.0.0
```

Outputs:

- Portable app folder: `build\windows\dist\AudioTools\`
- Installer: `build\windows\installer\AudioTools-Setup-2.0.0.exe`
- Checksum: `build\windows\installer\AudioTools-Setup-2.0.0.exe.sha256`

`fetch-tools.ps1` downloads pinned versions of FLAC 1.5.0, rsgain 3.8, and Chromaprint fpcalc 1.6.2 with SHA-256 verification, plus the FFmpeg 8.1 shared Windows build from FFmpeg-Builds. Downloads are cached in `packaging\windows\.cache`. Third-party binaries are placed in `packaging\windows\tools` (git-ignored) and bundled into the installer with their license files.

The CI workflow builds the installer on `windows-latest`; see [ci.md](ci.md).

## Song recognition (missing metadata)

**Nhận diện bài hát** uses Chromaprint fingerprints (`fpcalc`). Full details, API reference, privacy notes, and troubleshooting are in [song-recognition.md](song-recognition.md).

Recognition works out of the box with default settings; the four feature toggles are **ON** in **Cài đặt → Tính năng & nhận diện** and save immediately:

- **Automatically builds the local catalog**: with `auto_index` on (default), startup begins an incremental background index of tagged tracks in the library (`fingerprints.sqlite` in the cache directory). Progress and indexed count appear in **Tính năng & nhận diện** with a progress bar and manual **Cập nhật chỉ mục** / **Lập chỉ mục thư viện** action. Turning `enabled` or `auto_index` off stops a running index. Re-indexing is incremental; tagged files edited inside the app are updated immediately, and organizer moves remap index entries.
- **Metadata editor**: with `auto_recognize` on (default), opening **Sửa metadata** on a file whose title or artist tag is empty runs recognition automatically; **Nhận diện bài hát** can also be run manually. Candidates show source, match percentage, title/artist/album/year, and **Điền vào form** to fill the editor before saving.
- **Organize view**: `REVIEW` rows in **Sắp xếp** have **Nhận diện Chromaprint** with inline candidates and **Điền metadata**, which refreshes the library and rebuilds the plan. The plan header also offers **Nhận diện thiếu metadata (N)** for filtered review rows missing title/artist; after confirmation it applies strong matches (≥85%) automatically with progress and **Dừng**, leaves weaker matches for manual review, and rebuilds the plan. Files are still only moved by **Áp dụng**.
- **Online AcoustID lookup (optional)**: register a free application key at `https://acoustid.org/new-application`, then paste it in **Cài đặt → Tính năng & nhận diện → AcoustID client key (tùy chọn)** or set `ACOUSTID_CLIENT_KEY`. When a key is configured and **Tra AcoustID trực tuyến** is on (default), files without a strong local match send only their Chromaprint fingerprint and duration to AcoustID; audio files, filenames, and library paths are never uploaded. The environment variable takes precedence over a saved key.
- **No key**: recognition remains fully offline and only matches tracks already indexed from the tagged library.
- **`fpcalc`**: included in the Docker image and Windows installer. Source installs need `libchromaprint-tools` (Debian/Ubuntu) or the Chromaprint package for their distribution; `start.sh` prepends `~/.nix-profile/bin` and `~/.local/bin` to `PATH`, so user-profile installs such as `nix profile add nixpkgs#chromaprint` are found automatically.

## systemd (source install)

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

Update a source install by updating the checkout and restarting the service:

```bash
sudo systemctl stop audio-tools
git pull --ff-only
# reinstall Python dependencies if requirements changed
sudo systemctl start audio-tools
```

Uninstall:

```bash
sudo systemctl disable --now audio-tools
sudo rm -f /etc/systemd/system/audio-tools.service
sudo rm -rf /opt/audio-tools /var/lib/audio-tools
# remove /etc/audio-tools/env only if you do not need the settings
# /srv/music is never removed
```

## Navidrome or Subsonic pairing

Open **Cài đặt** → **Navidrome / Subsonic**:

- URL examples:
  - same LXC or host: `http://127.0.0.1:4533`
  - same Compose network: `http://navidrome:4533`
  - separate host: `http://navidrome.lan:4533`
- Username and password: a Navidrome admin account.

Click **Kiểm tra kết nối** to ping the server, then **Lưu kết nối**.

Connection config is saved at `AUDIO_TOOLS_CACHE_DIR/navidrome.json` with mode `0600`. The API never returns the password. If the URL and username match the saved config and the password field is blank, the saved password is kept.

After organizer apply/rollback, inspector rename, tag apply/revert, or duplicate archive/restore changes at least one file, the app requests one Subsonic scan. The local result is reported separately from the scan result. A scan failure does not revert local changes.

## Reverse proxy and authentication

The app has no login page. For any untrusted network:

- put it behind an authenticated reverse proxy (Caddy, Traefik, Nginx, Authelia, etc.)
- restrict access to a trusted LAN or VPN
- consider HTTP basic auth plus HTTPS
- do not expose the raw port to the internet

The source app listens on `127.0.0.1` by default. The Windows launcher also binds `127.0.0.1`. The Docker image listens on all interfaces inside the container; the managed script publishes it on `0.0.0.0` by default (`--bind 127.0.0.1` for local-only), and the Compose file uses `${BIND_ADDRESS:-0.0.0.0}:${PORT:-5050}:5050`.

## Backups

For all deployment methods, back up the cache directory to keep:

- `navidrome.json`
- `recognition.json` (saved AcoustID client key and recognition feature toggles, mode `0600`)
- `fingerprints.sqlite` (local recognition index; rebuilt by the automatic startup index or manual refresh)
- `tag_backups.sqlite` (needed for tag restore/rollback)
- `duplicate_review.sqlite` (review decisions, selected keepers, archive/restore journal)
- `audio_scoring.sqlite`
- scan caches

For Docker, the cache lives in the named volume `${PROJECT}_audio-tools-cache`; `scripts/audio-tools-docker.sh update` snapshots it under `<home>/backups/`. For Windows, it is `%LOCALAPPDATA%\AudioTools\cache`. For source installs, it is `AUDIO_TOOLS_CACHE_DIR`.

The music directory itself contains `.metadata_organize_rollback.json` and `_Duplicates_Archive/` (byte-duplicate archives and quality-conflict cleanup copies) when the corresponding actions are used. Keep your own regular backup of music files; the duplicate archive is inside the same vault and does not save disk space.
