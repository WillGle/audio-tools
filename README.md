# Audio Tools

Audio Tools is a small homelab web app for checking music file quality and organizing a music library by album. It runs beside Navidrome (or another Subsonic-compatible server) and shares the same music directory.

Main features:

- **Practical quality checks**: detect suspected upscaled Hi-Res files, bit-depth padding, lossy containers, corrupt files, and files that need review. Results include spectral evidence, an estimated source sample rate, a score, coverage, and a spectrogram.
- **Calm music workspace**: three top-bar workspaces — **Kiểm tra**, **Sắp xếp**, and **Thư viện** — plus **Lịch sử** undo, **Hàng đợi**, theme, Settings, and a Navidrome status pill. The UI3 light-first design uses neutral tokens, one restrained blue accent, and no gradients/neon/glow/score rings. Musicolet-inspired folder browsing and multiple queues add capability without extra top-level chrome.
- **Album-centric organizer**: move tagged tracks into an album folder directly under the vault root using `<Album>/<Track> - <Title>`; no per-artist folders are created. Files missing title or artist metadata stay unchanged outside the album structure. Library album grouping still resolves collaboration credits via `ALBUMARTIST`, a shared primary artist, or `Various Artists`. **Bài trùng** lives inside **Sắp xếp** as the **Kế hoạch / Bài trùng** mode switch.
- **Library gallery, folders, without fake albums**: **Thư viện** has **Album / Nghệ sĩ / Bài hát / Thư mục** gallery modes with search, quality filter, song sort, lazy-loaded chunks, play buttons, and album/artist/folder focus views. **Thư mục** combines a flat folder gallery with hierarchical child-folder navigation, path deep links (`#folder/<path>`), folder search, and one-tap play. Files with no album tag and missing real title or artist tags are not turned into a fake `Singles / Unknown Artist` card; they stay searchable in a separate **Chưa gắn album — thiếu metadata** list, and clicking one opens the inspector.
- **Persistent player with multiple queues**: a bottom player bar streams through `/api/stream` with play/pause, previous/next, shuffle, repeat off/all/one, keyboard-accessible progress seek, and volume. Up to 20 independent named queues keep their own track and playback position; the **Hàng đợi** panel (top bar or player icon) supports switching, inline rename, delete, jump-to-track, and remove-track, and queues persist in `localStorage` to restore paused on reload. Playback continues while switching workspaces, opening albums/artists/folders, renaming the playing file, or opening/closing the track inspector.
- **Right-side track inspector**: clicking **⋯** on a row, a song/album/artist/folder track, a duplicate file, or **Chi tiết** in the player opens a non-modal detail panel with verdict, quality evidence, waveform play/seek, metadata editor, rename, tag/ReplayGain/revert actions, duplicate context, and four tabs (**Tổng quan / Chất lượng / Âm thanh / Phổ tần**). The **Âm thanh** tab shows detailed levels, spectral balance, per-channel Crest/DR, EBU R128 loudness, gain/headroom recommendations with album gain when available, clipping, and silence regions; **Phổ tần** supports stereo **Tất cả / L / R** spectrograms and a popup viewer. **Đổi bài** opens a searchable track picker on any workspace.
- **Same-name duplicate review**: **Sắp xếp → Bài trùng** lists byte, filename, and metadata duplicate groups. Click a file to open it in the inspector, listen to candidates in order, pick and persist the keeper copy, rename the file, or edit metadata; byte copies can be archived and restored, and metadata groups support persisted review decisions.
- **Quality-based conflict cleanup**: destination conflicts in **Sắp xếp** show a **Quick check chất lượng** action that analyzes only the files involved in conflicts with BALANCED quality scoring. Results show each file's quality verdict/score, recommend keeping the better copy, support filtering to actionable conflicts, and can archive the weaker duplicates out of the library with one per-group or bulk action; archived files stay restorable.
- **History and undo**: the top-bar **Lịch sử** panel records in-session actions with matching undo buttons for organizer apply, rename, archive, conflict cleanup, and tag rollback, plus direct journal restores for moves, archives, and tags.
- **Lazy rendering and on-demand work**: large lists render in chunks and auto-load more as the user approaches the end (quality table, album/artist gallery, song list, unassigned tracks, duplicate groups, organizer plan); cover/spectrogram images use lazy/async loading, audio uses `preload="none"`, and duplicate scans, recognitions, spectrograms, conflict comparisons, and inspector details stay on demand.
- **UI3 design system**: neutral light/dark tokens with one blue action accent; colors, spacing, type sizes, radii, and elevation come from `static/tokens.css`. Raw colors exist only there; `scripts/check_ui.py` enforces token discipline. The approved `preview/` folder is design reference only and is not loaded at runtime.
- **Metadata editor**: reads tags directly from the file (including a raw-tag viewer), shows a filename-based suggestion when the title tag is missing, and edits title, artist, album artist, album, track/disc numbers, year, genre, and composer for FLAC/MP3/M4A/DSF/WAV. Saving a tag-only change refreshes the library while keeping an existing quality result attached.
- **Musicolet-inspired UI research**: community praise for Musicolet centers on multiple independent queues, folder browsing/tree navigation, a single row of one-tap tabs, offline minimalism, and clean light/dark themes, while its busiest settings/controls draw criticism. This app adopts the praised queue and folder patterns inside its existing calm surfaces and avoids extra top-level chrome; see [docs/ui.md](docs/ui.md).
- **Audio recognition (missing metadata)**: uses Chromaprint fingerprints to identify a song from its audio content. It ships ready to use with default-on settings: the local index of tagged tracks builds in the background at startup, the metadata editor auto-recognizes files missing title/artist, and **Sắp xếp** offers **Nhận diện Chromaprint** on `REVIEW` rows plus bulk **Nhận diện thiếu metadata (N)** for missing metadata. Local matching is offline; an optional AcoustID/MusicBrainz lookup activates when an AcoustID client key is configured. Review candidates and click **Điền vào form** / **Điền metadata** before saving; the organize batch only auto-fills strong matches (≥85%), and the plan still requires **Áp dụng**. Only the fingerprint and duration are sent to AcoustID; audio is never uploaded.
- **Existing features kept**: background scans with progress, cancel, and JSON/JSONL/CSV export; quality tags and ReplayGain tags when `rsgain` is installed; tag backup and rollback; duplicate review and archive; Chromaprint fingerprints; Navidrome/Subsonic connection and rescan requests.

Quality verdicts are based on file evidence. A spectral cutoff or padding pattern is strong evidence, but it cannot prove the recording's master history. The UI uses labels such as "suspected upscale / fake Hi-Res" and shows the measured evidence instead of claiming absolute proof.

## Documentation

- [Documentation index](docs/README.md)
- [Architecture](docs/architecture.md)
- [Song recognition](docs/song-recognition.md)
- [Library and organizer](docs/library-and-organizer.md)
- [Scoring methodology](docs/audio-scoring-methodology.md)
- [Detectors and dependencies](docs/audio-detectors.md)
- [Test results](docs/audio-test-results.md)
- [UI and UI3 rules](docs/ui.md)
- [Homelab deployment](docs/deployment.md)
- [CI and image builds](docs/ci.md)
- [Navidrome LXC guide](NAVIDROME_LXC_GUIDE.md)

## Install

### Linux / homelab: Docker image

The published image supports `linux/amd64` and `linux/arm64`. The helper script manages install, update, and uninstall while keeping your music directory untouched:

```bash
# Install (writes /opt/audio-tools/docker-compose.yml + .env and starts the service)
sudo ./scripts/audio-tools-docker.sh install --music-dir /srv/music --port 5050

# Update to a newer image (pulls, recreates the container, keeps music + cache, backs up the cache volume)
sudo ./scripts/audio-tools-docker.sh update
sudo ./scripts/audio-tools-docker.sh update --version 2.0.0

# Status / logs
sudo ./scripts/audio-tools-docker.sh status
sudo ./scripts/audio-tools-docker.sh logs

# Uninstall (keeps the cache volume and backups by default; music is never removed)
sudo ./scripts/audio-tools-docker.sh uninstall
sudo ./scripts/audio-tools-docker.sh uninstall --purge   # also removes cache volume + backups
```

`sudo` is only needed for `/opt/audio-tools` and Docker permissions; pass `--home DIR` to use another directory. The container runs as `PUID`/`PGID` (defaults to the installing user) so organized files stay writable on the host. A direct image run also works:

```bash
docker run -d --name audio-tools --restart unless-stopped \
  -p 5050:5050 \
  -v /srv/music:/music \
  -v audio-tools-cache:/cache \
  -e PUID=1000 -e PGID=1000 \
  ghcr.io/willgle/audio-tools:latest
```

### Windows x64: installer `.exe`

Download `AudioTools-Setup-<version>.exe` from [GitHub Releases](https://github.com/WillGle/audio-tools/releases) and run it. The installer is per-user and does not need administrator rights.

- **Install**: choose the music library folder; the installer creates it if needed. It installs the portable app (including bundled `ffmpeg`, `ffprobe`, `flac`, `rsgain`, and `fpcalc`) under `%LOCALAPPDATA%\Programs\AudioTools`, saves settings in `%APPDATA%\AudioTools\config.ini`, and creates Start Menu and optional Desktop shortcuts.
- **Run**: launch **Audio Tools**; a small control window opens and the browser opens `http://127.0.0.1:5050/`. If port 5050 is busy, the launcher picks the next free port. Cache, logs, and databases live in `%LOCALAPPDATA%\AudioTools\cache`.
- **Update**: run the newer `AudioTools-Setup-<version>.exe`. It detects the existing installation, closes the running app, and upgrades in place while preserving the selected music folder, settings, cache, and tag backups. Music files are never modified by the installer.
- **Uninstall**: use Windows **Settings → Apps** or the Start Menu uninstaller. The uninstaller asks whether to delete cached analysis data and settings (default: keep them). It never deletes your music folder.

The desktop app also accepts `--vault PATH`, `--cache-dir PATH`, `--port PORT`, `--no-browser`, `--headless`, and `--self-test`. See [docs/deployment.md](docs/deployment.md) for installer layout, update details, and local build instructions.

### From source (Python)

#### Requirements

##### Python

```bash
pip install -r requirements.txt
# or
uv run python app.py
```

##### System tools

These tools must be in `PATH`:

- `ffmpeg` and `ffprobe`: decode audio, measure EBU R128 loudness, and generate spectrograms.
- `flac`: check FLAC frames and MD5.
- `rsgain` >= 3.6 (optional): measure and write ReplayGain 2.0. Without it, the "Đo & ghi ReplayGain" action reports an error, but quality classification tags still work.
- `fpcalc` from Chromaprint (optional for scoring, needed for song recognition): fingerprints and recording comparison. On Debian/Ubuntu, install `libchromaprint-tools`; on NixOS, `nix profile add nixpkgs#chromaprint` (or use the `nix-shell` command below). `start.sh` adds `~/.nix-profile/bin` and `~/.local/bin` to `PATH`, so user-profile installs are discovered automatically. It is bundled in the Docker image and Windows installer; recognition is enabled by default once `fpcalc` is available.

On NixOS:

```bash
nix-shell -p ffmpeg flac chromaprint rsgain --run './start.sh'
```

`start.sh` also prepends `/run/current-system/sw/share/nix-ld/lib` to `LD_LIBRARY_PATH` when that NixOS shim exists, so NumPy can load `libstdc++.so.6` and `libz.so.1` without setting the variable manually.

## Run locally

```bash
HIRES_VAULT_DIR="/path/to/Music" ./start.sh
# default URL: http://127.0.0.1:5050
```

Environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `HIRES_VAULT_DIR` | `/mnt/vault/GleVault/Hires` | Music root boundary. API paths must stay inside this directory. |
| `AUDIO_TOOLS_CACHE_DIR` | `./cache` | SQLite databases, Navidrome config, rollback logs, spectrograms, and tag backups. |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` in a container or to allow LAN access. |
| `PORT` | `5050` | HTTP port. |
| `AUDIO_TOOLS_AUTO_INDEX` | `1` | Set `0` to skip the startup recognition index run (tests or maintenance) without changing the saved Settings toggle. |
| `ACOUSTID_CLIENT_KEY` | unset | Optional. Enables online AcoustID lookup for song recognition; can also be saved in Settings. |

The app has no built-in login. If it is reachable from a LAN or the internet, put it behind an authenticated reverse proxy (Authelia, Traefik, Caddy basic auth, etc.) or limit access to a trusted network.

## Homelab deployment

### Docker Compose with Navidrome

Set `MUSIC_DIR` to the real music directory. Use the published image or build locally:

```bash
MUSIC_DIR=/srv/music docker compose pull
MUSIC_DIR=/srv/music docker compose up -d
# or, building the image from this checkout:
MUSIC_DIR=/srv/music docker compose up -d --build
```

[`docker-compose.yml`](docker-compose.yml) starts:

- `audio-tools` on port `5050`, with `MUSIC_DIR` mounted at `/music` (read/write for organizing and tagging) and a persistent `/cache` volume.
- `navidrome` on port `4533`, with the same music directory mounted at `/music`.

Remove the `navidrome` service and the `depends_on` entry if you already run Navidrome elsewhere.

In Audio Tools, open **Cài đặt** → **Navidrome / Subsonic**:

- URL: `http://navidrome:4533` inside the same Compose network, or the URL of your existing Navidrome server.
- Enter a Navidrome admin username and password, click **Kiểm tra kết nối**, then **Lưu kết nối**.

See [docs/deployment.md](docs/deployment.md) for systemd, reverse proxy, and image usage.

### Systemd

Use [deploy/audio-tools.service](deploy/audio-tools.service) and [deploy/audio-tools.env.example](deploy/audio-tools.env.example) as templates. Edit paths, user, and environment values for your host.

## Quality checks

The default screen is **Kiểm tra**. The current music root is shown above the scan bar. Choose a mode (`FAST`, `BALANCED`, or `DEEP`), optional folder, and concurrency, then click **Bắt đầu quét**. The folder field accepts a relative path inside the library (for example `Downloads`), an absolute path inside the library (for example `/srv/music/Downloads`), or the music root itself; leave it empty to scan the whole library. Subfolders are included, and existing folders are suggested while typing. Filter chips show counts for each verdict group; the file table sits directly below. While a job runs, the progress bar, verdict counts, and per-file results update live as each file finishes. Results are cached in SQLite by file content and engine version. When a file is moved by the organizer, its saved result follows the new path.

Result groups:

- `Hi-Res — phổ đạt`: lossless file above 16-bit or 48 kHz with no padding or upscale evidence.
- `Nghi upscale / fake Hi-Res`: high-rate container with a clear early spectral cutoff. The result includes the measured boundary, drop in dB, and estimated source rate.
- `Fake Hi-Res — padding bit`: file declares more than 16 bits, but low bits are always zero across the decoded PCM.
- `Lossless CD`, `Lossy`, `Lỗi toàn vẹn` (integrity error), and `Cần xem xét` (review needed).

See [docs/audio-scoring-methodology.md](docs/audio-scoring-methodology.md) for the full model and limits.

## Album organizer

Open **Sắp xếp** (default **Kế hoạch** mode). The full-width setup strip shows the current music root and holds the folder field, filename pattern (`{track} - {title}` by default) with live example preview, plan summary, and preview button. The folder field accepts a relative path inside the library, an absolute path inside the library, or the music root itself; leave it empty for the whole library. Click **Đọc metadata & xem trước** to build the grouped plan below. **Bài trùng** is the other segment of the same workspace.

Destination layout:

```text
<Album>/<Track> - <Title>.<ext>
```

Rules:

- Tagged tracks go directly under `<Album>/` at the vault root; no `AlbumArtist/` folder is created.
- Files missing title or artist stay unchanged where they are (outside organized album folders); the app does not guess from filenames.
- Missing album tag goes to the root `Singles/` folder.
- Files are never overwritten or re-encoded.
- Discs numbered 2 or higher get a `D02 - ` prefix when `{disc}` is not in the pattern.
- Preview supports per-track filename edits and conflict detection.
- Destination conflicts can be checked with **Quick check chất lượng** (BALANCED scoring for only the conflicting files, cached results reused, with progress/cancel). Conflict rows show each file's verdict/score and a clear recommendation; **Xóa bản kém** (or bulk **Dọn bản kém**) archives weaker copies into `_Duplicates_Archive`, rebuilds the preview, and can be undone with duplicate rollback. Ties, missing results, and uncertain review-only results are left for manual handling.
- `REVIEW` rows missing title or artist can be recognized inline with **Nhận diện Chromaprint**; **Điền metadata** applies a candidate and rebuilds the preview. The plan header's **Nhận diện thiếu metadata (N)** button processes the filtered review list with progress and **Dừng**, auto-filling confirmed matches ≥85%. Recognition never moves files.
- Apply opens a confirmation modal and moves only `READY` items, writing `.metadata_organize_rollback.json` before each move. **Khôi phục vị trí cũ** in **Lịch sử** restores moves still in the journal, including same-folder inspector renames.
- After a move, old source folders left completely empty are pruned; folders containing untagged files or sidecar files remain untouched.
- Inspector **Đổi tên tệp** renames one audio file inside its current folder; it keeps the audio extension, refuses overwrites, is journaled in `.metadata_organize_rollback.json`, and remaps quality and recognition paths. It rejects path separators, symlinks, reserved names, and longer than 255-byte names. If the file is playing, the player rebinds to the new path and keeps its position and playback state.
- Cover images, CUE files, and other sidecar files are not moved.
- Quality results are remapped to new paths after apply and rollback.

Library album grouping ignores the destination layout and resolves `ALBUMARTIST` for metadata views: Unicode/diacritic/whitespace variants collapse to the majority spelling (`Ngot` → `Ngọt`); inconsistent collaboration credit lists stay together under a shared primary artist (for example `Christopher Wong`) or `Various Artists`; genuinely different releases sharing a title stay separate when track totals/years conflict or track numbers overlap. If `ALBUMARTIST` is missing, a shared track artist is used, otherwise `Various Artists`.

CLI:

```bash
python organize_library.py --dry-run /path/to/vault
python organize_library.py --execute /path/to/vault
python organize_library.py --rollback /path/to/vault
```

See [docs/library-and-organizer.md](docs/library-and-organizer.md) for details and group rules.

## Navidrome pairing

- Connection settings are stored on the server at `AUDIO_TOOLS_CACHE_DIR/navidrome.json` with mode `0600`. The API never returns the password.
- After organizing, tagging, or archiving duplicates, the app calls Subsonic `/rest/startScan.view` once. A connection failure does not undo local changes.
- Smart playlist `.nsp` files match the quality labels written by the app (for example `Hi-Res — phổ đạt` and `Nghi upscale / fake Hi-Res`). They filter by tag; they do not verify master provenance.
- The persistent bottom player (and inspector waveform) plays through `/api/stream` and continues across workspaces and inspector changes. Common formats stream directly; ALAC `.m4a`, DSD, AIFF, WMA, APE, and other browser-unsupported formats are transcoded on demand to 48 kHz 16-bit WAV through FFmpeg. Normal library listening still happens in Navidrome.

## Tests and CLI

```bash
uv sync --extra dev
uv run pytest -q
python scripts/check_ui.py
node --check static/app.js
uv run python -m tests.calibrate_audio /tmp/audio-fixtures /tmp/audio-results
python check_hires.py "/path/to/track.flac" BALANCED
```

The test suite generates synthetic audio in a temporary directory. It covers upscaled 96/192 kHz files, 24-bit padding, MP3/AAC transcodes, FLAC corruption, organizer grouping for collaboration albums, album-only layout, job persistence/export, metadata editing, same-folder rename validation/journal/remap, duplicate keeper persistence, quality-rank conflict cleanup/rollback, metadata-less files kept out of fake `Singles` albums, default-on recognition settings and startup auto-index behavior, local/AcoustID song recognition (mocked `fpcalc`/HTTP), desktop launcher behavior, and path safety.

## CI and Docker image

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pull requests, `workflow_dispatch`, and as a reusable workflow:
  - Python tests on Ubuntu with `ffmpeg`, `flac`, and `libchromaprint-tools`; Python 3.11 and 3.13; `uv sync --frozen`.
  - JavaScript syntax check, HTML parse check, and UI3 token audit (`scripts/check_ui.py`).
  - Docker build without push, then a container health check on `/api/health`.
- [`.github/workflows/build.yml`](.github/workflows/build.yml) runs on pushes to `main`, tags `v*`, and manual dispatch. It runs CI first, then:
  - builds and pushes `linux/amd64` and `linux/arm64` images to GHCR (`ghcr.io/<owner>/<repo>:main`, `:latest`, `:sha-...`; tag `v2.0.0` also produces `:2.0.0`, `:2.0`, and `:v2.0.0`);
  - builds the Windows x64 portable app and Inno Setup installer on `windows-latest`, smoke-tests the executable and installer lifecycle, uploads the installer artifact, and attaches `AudioTools-Setup-<version>.exe` plus its `.sha256` to the GitHub Release for `v*` tags.

See [docs/ci.md](docs/ci.md) for details and permissions notes.

## Main API endpoints

- `GET /api/library`, `GET /api/track?filepath=...`, `POST /api/library/refresh`, `POST /api/files/rename` (safe same-folder rename with rollback journal and cache remap)
- `GET /api/audio-analysis?filepath=...&refresh=...` (detailed inspector analysis cache; `GET /api/library`/`/api/spectrogram` cover library and channel-aware spectrograms)
- `GET /api/metadata?filepath=...`, `POST /api/metadata` (read/save editable metadata tags)
- `POST /api/recognize` (Chromaprint local/AcoustID song identification), `GET /api/recognize/status`, `POST /api/recognize/index`, `POST/DELETE /api/recognize/config`
- `GET /api/status`, `GET /api/health`
- `/api/scoring/*`: `config`, `analyze`, `jobs` (create/status/cancel/resume/results/export JSON/JSONL/CSV)
- `/api/organize/preview|edit|apply|rollback`, `conflicts` (quality comparison), `quality-check` (BALANCED job for conflict files), `conflicts/resolve` (archive weaker duplicates and rebuild plan)
- `/api/duplicates`, `archive-byte-dupes`, `rollback`, `decision`, `keeper`
- `/api/tag/apply|batch|revert|rollback-all`, `/api/audiophile/audit|audit-album`, `/api/fingerprint/info|compare`
- `/api/navidrome/config|test|scan|scan-status|smart-playlists`

Back up the cache directory to keep settings, duplicate decisions, tag backups, and rollback ability. Do not use temporary cache storage for tagging or file management if you need long-term recovery.
