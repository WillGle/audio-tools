# Architecture

Audio Tools is a FastAPI backend that serves a vanilla HTML/CSS/JavaScript frontend. It runs as a single process and uses SQLite files in `AUDIO_TOOLS_CACHE_DIR`.

## Runtime flow

```text
Browser
  │  fetch /api/*
  ▼
app.py (FastAPI)
  ├── core/library.py        library snapshot and album grouping
  ├── core/file_ops.py       safe same-folder rename with rollback journal
  ├── core/organizer.py      album-centric rename/move plans
  ├── core/organize_conflicts.py quality comparison and cleanup for plan conflicts
  ├── core/audio_scoring/    measurements, score, verdicts, jobs, cache
  ├── core/audio_analysis.py detailed inspector analysis, album gain, SQLite cache
  ├── core/tagger.py         quality and ReplayGain tags with backups
  ├── core/dedup.py          duplicate detection
  ├── core/duplicate_review.py duplicate decisions, keepers and archive/restore journal
  ├── core/navidrome.py      Subsonic API client and smart playlists
  ├── core/audiophile_engine.py ReplayGain, gapless, DSD, album diagnostics
  ├── core/fingerprint.py    Chromaprint wrapper
  ├── core/recognizer.py     local fingerprint index and AcoustID lookup
  └── core/metadata.py       read/edit embedded metadata tags
        │
        ▼
Shared music directory (HIRES_VAULT_DIR) and cache directory (AUDIO_TOOLS_CACHE_DIR)
```

At startup, the FastAPI lifespan calls `recognizer.auto_index_if_enabled()`. With the default-on `enabled` and `auto_index` settings and a working `fpcalc`, an incremental background fingerprint index starts without user action; `AUDIO_TOOLS_AUTO_INDEX=0` suppresses this for tests/maintenance. Organizer moves remap index paths, and metadata edits update indexed rows immediately.

## Backend modules

| Path | Responsibility |
| --- | --- |
| `app.py` | FastAPI app, route handlers, library snapshot cache, organizer/duplicate/tag/Navidrome endpoints, static file server. |
| `core/library.py` | Walks the music root with mutagen (no per-file ffprobe), builds tracks and albums, attaches current quality results, exposes file `mtime_ns`/`ctime_ns`, and keeps metadata-less files out of fake album cards (`album_id = null`). |
| `core/file_ops.py` | Validates and performs safe same-folder audio renames through the organizer rollback journal, preserving extensions and refusing overwrites/symlinks. |
| `core/organizer.py` | Reads metadata, resolves collaboration/collab-credit album artists for library metadata grouping, builds album-only destination paths (`Album/Track - Title`, never artist folders), validates formats, checks conflicts, supports filename edits. |
| `core/organize_conflicts.py` | Groups destination conflicts with existing files, compares current quality results, ranks copies, and selects weaker duplicates for archival cleanup. |
| `core/vault_tiering.py` | Safe move/symlink helper with rollback journal used by the organizer and CLI. |
| `core/audio_scoring/` | Read-only analysis engine, verdict classification, SQLite cache/job service, and `/api/scoring/*` router. |
| `core/audio_analysis.py` | On-demand detailed inspector analysis kept separate from scoring: streams PCM for peak/RMS/DC/DR/crest, band balance, clipping, silence regions, waveform buckets, and spectral stats; parses FFmpeg EBU R128 momentary/short-term/true-peak output; computes ReplayGain-style suggested gain, PLR, headroom, and post-gain peaks; computes album gain across an album's files via rsgain (FFmpeg energy-weighted fallback); caches track and album results in `audio_analysis.sqlite`. |
| `core/tagger.py` | MediaFile quality/ReplayGain tag writing, SQLite tag backup, revert, and rollback-all. |
| `core/metadata.py` | Reads normalized and raw metadata tags, validates and writes core metadata edits via MediaFile for FLAC/MP3/M4A/DSF/WAV and other MediaFile-supported formats. |
| `core/dedup.py` | Byte, filename, and metadata duplicate scans with incremental cache. |
| `core/duplicate_review.py` | Persistent keep/different-edition/ignore decisions, selected-keeper paths, verified byte-duplicate archive, generic `archive_files` for quality-conflict cleanup, and restore journal. |
| `core/navidrome.py` | Subsonic ping, startScan, scan status, smart playlist files. |
| `core/navidrome_config.py` | Server-side Navidrome settings stored with mode `0600`. |
| `core/audiophile_engine.py` | Optional advanced diagnostics: DSD noise check, ReplayGain measurement, gapless check, full audit, album audit. |
| `core/fingerprint.py` | `fpcalc` wrapper (raw and compact fingerprint output), fingerprint comparison, and executable discovery including `PATH`, `~/.nix-profile/bin`, and `~/.local/bin`. |
| `core/recognizer.py` | Background local fingerprint index, candidate matching, metadata suggestion fields, optional AcoustID lookup, default-on recognition config/toggles, startup auto-index and stop support, index remapping after moves. |
| `core/paths.py` | Resource root (including PyInstaller `_MEIPASS`), cache directory resolver, and path containment guard. |

## Packaging and launcher

| Path | Responsibility |
| --- | --- |
| `run_desktop.py` | Windowed/desktop launcher: reads `%APPDATA%\AudioTools\config.ini`, sets music/cache/PATH for bundled tools, handles port conflicts and single-instance browser opening, starts Uvicorn, and provides the Tk control window plus `--headless`/`--self-test` modes. |
| `Dockerfile`, `docker-entrypoint.sh` | Linux image with FFmpeg/FLAC/Chromaprint, `gosu` entrypoint honoring `PUID`/`PGID`, health check, and configurable internal port. |
| `scripts/audio-tools-docker.sh` | Docker lifecycle helper: `install`, `update` (pull, cache snapshot, recreate), `uninstall` (keep or purge cache), `status`, `logs`. |
| `packaging/windows/AudioTools.spec` | PyInstaller onedir build collecting the app, static assets, scoring rules/sources, and bundled tools. |
| `packaging/windows/fetch-tools.ps1` | Downloads and verifies Windows FFmpeg/FLAC/rsgain/fpcalc builds and licenses into `tools/`. |
| `packaging/windows/AudioTools.iss` | Inno Setup per-user installer with music folder selection, in-place upgrade, shortcuts, and optional cache/settings removal on uninstall. |
| `packaging/windows/build-installer.ps1` | Local and CI build driver for PyInstaller and Inno Setup. |

## Frontend files

| Path | Responsibility |
| --- | --- |
| `static/index.html` | App shell: sticky top bar with three workspace tabs and utilities (including **Hàng đợi**), `#view` workspace container, persistent right-side `#track-inspector`, fixed `#player-bar`, history and queue side panels, shared apply modal, spectrogram popup, toast stack. |
| `static/tokens.css` | UI3 foundation layer: neutral light/dark color tokens, one blue accent, semantic status tints, Vietnamese-friendly font stacks, spacing, type scale, radii, control/layout tokens, elevation. All raw colors live here. |
| `static/style.css` | Product components (top bar, gallery, player, inspector, organizer, duplicates, settings, dialogs). Uses only tokens from `tokens.css`; no hard-coded colors. |
| `static/app.js` | Vanilla JavaScript state, hash routing, rendering, persistent `Audio` player with up to 20 independent persisted queues, track inspector (overview/quality/audio/spectrum + popup), folder gallery/focus browsing, chunked list rendering with IntersectionObserver lazy-more sentinels, event delegation, job polling, organizer preview/edit/recognition/conflict cleanup, duplicates, settings, history log. |
| `static/favicon.svg` | App icon. |
| `preview/` | Approved design reference only; not loaded or linked by the production app. |

## Frontend state and navigation

The frontend keeps a small in-memory state object. The top bar has three primary workspaces — `Kiểm tra` (default), `Sắp xếp`, and `Thư viện` — plus right-side utilities: Navidrome status pill (opens Settings), **Lịch sử** panel, **Hàng đợi** panel, theme toggle, and Settings icon. There is no tools sidebar or inbox/dashboard. Hash routes are kept in sync via `history.pushState`/`replaceState` and restored on `popstate`/`hashchange`: `#quality[/<filter>]`, `#organize[/<status>|/duplicates]`, `#library[/artists|/songs|/folders]`, `#album/<id>` (and legacy `#album=<id>`), `#artist/<id>`, `#folder/<encodedPath>`, `#track/<path>`, and `#settings`.

- `quality`: compact scan bar (mode/folder/concurrency/start), slim job strip with progress/cancel/resume/export, live-polled updates, filter chips with counts, search/sort/refresh, and chunked results table. Row click opens the inspector.
- `organize`: segmented **Kế hoạch / Bài trùng** mode switch. **Kế hoạch** has a full-width setup strip (folder, filename pattern with live preview, plan summary, preview button), status chips, search, conflict quality tools, inline filename edit, inline Chromaprint recognition on `REVIEW` rows, bulk missing-metadata recognition with progress/cancel, destination-conflict **Quick check chất lượng** (BALANCED scoring job, comparison panel, actionable filter, per-group/bulk archive cleanup, rollback), grouped plan cards, and a sticky apply bar whose confirmation modal applies only `READY` items. **Bài trùng** loads `/api/duplicates` on demand and shows byte/name/meta tabs, byte archive, meta decisions, keeper badges, rollback, and clickable file rows that open the inspector.
- `library`: gallery segmented **Album / Nghệ sĩ / Bài hát / Thư mục** with search, quality filter, and song sort (`A → Z`, `Z → A`, **Mới thêm**). Albums and artists render as cover/avatar card grids with play buttons and focus views (album hero with **Phát album** / **Kiểm tra album** and track list; artist hero with **Phát tất cả** and track list). Songs list every file including metadata-less tracks with cover, play button, quality flag, duration, and **⋯** inspector button. Folders are derived client-side from track paths into a parent/child tree: the flat folder gallery lists real folders with direct/descendant counts and quality summary; folder focus shows **Thư mục con** and direct track rows; `#folder/<encodedPath>` restores focus; folder search matches paths/names/descendant tracks; playing a folder starts a queue keyed by `folder:<path>`. Metadata-less unassigned files (no album, missing real title/artist) appear in a separate **Chưa gắn album — thiếu metadata** list instead of fake albums. All large lists lazy-load chunks; focus views stay under the top bar and persistent player.
- `settings` (utility): two-column cards — **Kho nhạc** (status/theme), **Navidrome / Subsonic** (save/test/scan/scan-status/disconnect), **Ghi tag & hoàn tác**, **Tính năng & nhận diện** (default-on recognition switches, index progress/action, AcoustID key disclosure), and **Smart Playlist** install list. Theme toggle lives in the top bar and Settings.

The persistent player is a fixed bottom bar driven by one `Audio` element streaming `/api/stream`. It appears after the first play and keeps playing across workspace switches, album/artist/folder focus changes, inspector open/close, and metadata/rename edits. It maintains up to 20 independent named queue records (`state.player.queues`, `activeQueueId`) keyed by album/artist/folder/song-list context; each record keeps its paths, index, current time, and update time so switching queues resumes that queue's track and position. The **Hàng đợi** slide-over lists queues with play/pause, inline rename, delete confirmation, active queue track list, jump-to-track, and remove-track actions. Queue state (active queue, queues, volume, shuffle, repeat) persists in `localStorage` key `audio-tools-queues`; on boot the active queue loads paused at its saved track and position (paths missing from the library are dropped, capped at 20). The player also provides prev/next, shuffle, repeat off/all/one, progress seek (pointer and keyboard), volume, cover/title/artist/album, and a **Chi tiết** shortcut that opens the inspector for the current track. Renaming the playing file rebinds the stream URL and every queue path while preserving position and playback state.

The right-side `#track-inspector` is a non-modal detail panel with four tabs (overview, quality, audio, spectrum), a verdict/action header, waveform linked to the global player (replaced with measured waveform buckets after audio analysis loads), and a duplicate-group context section. It opens from row **⋯** buttons, gallery/album/artist/folder/duplicate rows, the player's **Chi tiết** button, `#track/<path>`, and a searchable picker via **Đổi bài**. It loads `/api/track`, `/api/audio-analysis`, `/api/spectrogram`, `/api/scoring/analyze`, and `/api/tag/*` on demand. The **Âm thanh** tab calls `GET /api/audio-analysis?filepath=...` (and `refresh=true` for **Phân tích lại**), showing spectral balance, peaks/timestamps, DC/RMS/DR, per-channel rows, loudness metrics, gain/headroom/post-gain peaks, clipping, silence regions, methods, and optional album gain computed from library album grouping. The **Phổ tần** tab passes `channel=all|left|right` to `/api/spectrogram` for stereo tracks and keeps the selected channel in the popup lightbox. Rename posts to `/api/files/rename`; keeper selection posts to `/api/duplicates/keeper`. The metadata editor loads `/api/metadata` and calls `/api/recognize` for Chromaprint recognition (index status comes from `/api/recognize/status`). Opening the metadata editor for a file missing title or artist auto-runs recognition when `auto_recognize` is on; settings toggles post to `/api/recognize/config`. Organizer recognition calls `/api/recognize` and `/api/metadata`, then reloads the preview with `/api/organize/preview`. The optional `/api/audiophile/audit` endpoint remains available for API callers even though the inspector no longer shows an on-demand diagnostics section.

The **Lịch sử & hoàn tác** slide-over keeps an in-session log (up to 20 actions) with matching undo buttons for organizer apply, rename, duplicate archive, conflict cleanup, and tag rollback, plus permanent journal controls for `organize-rollback`, `rollback-dupes`, and `rollback-all-tags`. Escape closes popups/panels/inspector in order; focus returns to the trigger where appropriate.

## Storage

All persistent state is under `AUDIO_TOOLS_CACHE_DIR`:

| File | Contents |
| --- | --- |
| `audio_scoring.sqlite` | `analysis_cache`, `analysis_files`, `scoring_jobs`, `scoring_results`. |
| `audio_analysis.sqlite` | `audio_analysis` (per-track detailed inspector payload keyed by relative path + file size/mtime) and `album_gain` (album loudness/gain cached by album file-stamp signature). |
| `tag_backups.sqlite` | Original tags per file before the first app-managed tag write. |
| `duplicate_review.sqlite` | Duplicate review decisions, selected keepers, and archive/restore journal. |
| `scan_cache-<hash>.sqlite` | Incremental duplicate scan cache per vault. |
| `navidrome.json` | Server-side Navidrome URL, username, password. Mode `0600`. |
| `recognition.json` | Optional AcoustID client key and feature toggles (`enabled`, `auto_index`, `online_lookup`, `auto_recognize`; all default `true`). Mode `0600`. |
| `fingerprints.sqlite` | `fingerprints` (relative path, file stat, duration, raw Chromaprint ints) and `index_meta` (last index totals/timestamp) for local song recognition. |
| `metadata_organize_plan.json` | Current preview plan waiting for apply. |
| `spectrograms/` | Cached spectrogram PNG files, keyed by file hash and channel (`all`, `left`, `right`). |

The vault itself stores `.metadata_organize_rollback.json` for organizer undo and `_Duplicates_Archive/` for archived byte duplicates and quality-conflict cleanup copies. Both are excluded from library and duplicate scans.

## Library snapshot cache

`library_snapshot()` caches the scan result in memory for up to 15 seconds. The cache key includes the music root stamp and SQLite database/WAL stamps. Mutations call `invalidate_library()`, and the UI can force a refresh with `POST /api/library/refresh`. Quality results are attached only when the stored engine signature, rule version, and file stats still match the current file.

## Safety boundaries

- All file API paths resolve through `core.paths.vault_path`, which rejects paths outside `HIRES_VAULT_DIR`, the vault root as a file path, and symlink escapes. Directory selection uses `core.paths.vault_folder`, which applies the same containment checks but allows the vault root itself.
- Directory traversal skips symlinks and internal directories.
- Organizer apply validates source stamps and destination conflicts before moving; `execute_tiering` writes rollback intent before each move and refuses overwrites.
- Inspector rename validates a plain same-folder filename, preserves the extension, rejects symlinks/overwrites/reserved names, journals through `execute_tiering`, clears stale organize previews, and remaps saved quality results and recognition fingerprints.
- Moving or renaming a file remaps its saved quality result to the new path and updates file stats.
- Duplicate archive/restore verifies SHA-256 before and after, refuses to archive the last copy, and uses hard links to avoid overwriting.
- Quality-conflict cleanup only archives files from conflict groups with current BALANCED results and a clear winning tier; unchecked/tie/review groups are refused. Files are SHA-256 verified and journaled before moving to `_Duplicates_Archive`, then the organizer preview is rebuilt; `/api/duplicates/rollback` restores them without overwriting.
- Tag writes back up original managed tags before writing; revert restores from the backup. Tag-only edits refresh the stored file stat so existing quality results remain attached without re-decoding audio. Any metadata or tag mutation clears the saved organizer preview because the source stamps changed; the organizer apply/rollback/rename and inspector rename paths also remap original-tag backup rows.
- Subprocess calls use fixed executable names and argument arrays, no shell, with timeouts and resource limits.
- Decoder protocol and demuxer whitelists reject network/playlist inputs.

## Main API groups

- Library: `GET /api/library`, `POST /api/library/refresh`, `GET /api/track?filepath=...`, `POST /api/files/rename` (safe same-folder rename), `GET /api/metadata?filepath=...`, `POST /api/metadata` (edit title/artist/album artist/album/track/disc/year/genre/composer), `GET /api/audio-analysis?filepath=...&refresh=true|false` (detailed inspector metrics + optional album gain, SQLite-cached, vault-contained), `GET /api/cover?filepath=...` (private 5-minute cache header), `GET /api/spectrogram?filepath=...&channel=all|left|right` (private 1-hour cache header for generated PNGs; invalid channel returns 400), `GET /api/stream` (direct for MP3/FLAC/WAV/OGG/Opus and AAC M4A, FFmpeg-transcoded WAV for ALAC M4A, DSD, AIFF, WMA, APE, and other unsupported codecs).
- Status: `GET /api/health`, `GET /api/status`.
- Scoring: `/api/scoring/config`, `/api/scoring/analyze`, `/api/scoring/jobs` and job subroutes including `results`, `cancel`, `resume`, and `export`.
- Organizer: `POST /api/organize/preview`, `/edit`, `/apply`, `/rollback`, `/conflicts` (quality comparison), `/quality-check` (BALANCED job for conflict files), `/conflicts/resolve` (archive weaker duplicates and rebuild plan).
- Duplicates: `GET /api/duplicates`, `POST /api/duplicates/archive-byte-dupes`, `/rollback`, `/decision`, `/keeper`. Rollback also restores quality-conflict cleanup archives.
- Tags and diagnostics: `POST /api/tag/apply`, `/batch`, `/revert`, `/rollback-all`; `POST /api/audiophile/audit`, `/audit-album`; `GET /api/fingerprint/info`; `POST /api/fingerprint/compare`.
- Song recognition: `POST /api/recognize` (`filepath`, `online`), `GET /api/recognize/status`, `POST /api/recognize/index` (`force`), `POST/DELETE /api/recognize/config` (AcoustID client key and feature toggles; status returns all toggle states). Local matching uses the `fingerprints.sqlite` index built from currently tagged library files; startup auto-indexes when enabled and `fpcalc` is available. Turning `enabled` or `auto_index` off stops a running index; turning them on starts an incremental index. Online lookup sends only fingerprint and duration to AcoustID when configured, `online_lookup` is on, and no strong local match exists. Recognition resolves file paths through `vault_path` containment and returns HTTP 400 when disabled.
- Navidrome: `GET/POST/DELETE /api/navidrome/config`, `POST /api/navidrome/test`, `/scan`, `/scan-status`, `GET /api/navidrome/smart-playlists`, `POST /api/navidrome/smart-playlists/install`.

`POST /api/analyze` is kept as a small compatibility endpoint that runs a BALANCED analysis and returns the result and quality verdict.
