# Song recognition (missing metadata)

Audio Tools can identify a song from its audio when tags are missing or empty. It uses a specialized audio-fingerprint detector (Chromaprint through `fpcalc`) rather than a large language or generative model: fingerprint matching is deterministic, lightweight, runs locally, and is the same class of technique used by Shazam-style services.

## How it works

1. **Fingerprint extraction**: `fpcalc` produces a Chromaprint fingerprint and duration from the file.
   - Raw integer fingerprints are used for local similarity matching.
   - The compact string fingerprint is used only for optional AcoustID lookup.
2. **Local catalog matching**: a background index stores fingerprints for tagged tracks in the music library (`fingerprints.sqlite` in the cache directory).
   - Files without title or artist tags are not indexed; they cannot supply useful metadata.
   - Indexing is incremental: unchanged files (same size/mtime/ctime) are skipped.
   - Matches are filtered by a duration window (`max(8 s, 8% of duration)`) and compared with the same shift-aligned Chromaprint similarity used for duplicate detection. Candidates need at least 70% similarity; the top 5 are returned.
   - Candidate tags are read from the current file, so metadata edits are reflected immediately. The query file itself is excluded.
   - Editing metadata inside the app updates the index entry immediately (or adds it if the file is newly tagged). Organizer apply/rollback remaps indexed paths to their new relative paths.
3. **Optional AcoustID lookup**: if an AcoustID client key is configured, files without a strong local match (less than 90% similarity) also query AcoustID/MusicBrainz.
   - Only the compact fingerprint and rounded duration are sent. Audio files, filenames, and library paths are never uploaded.
   - AcoustID network or HTTP errors are returned as a soft warning and never hide local results.
   - When there is no key, `online_status.skipped` is `not_configured` and recognition stays fully offline.
4. **Review before writing**: recognition results are suggestions until applied. The user clicks **Điền vào form** and then **Lưu metadata** in the metadata editor, or uses **Điền metadata** / the organize batch in **Sắp xếp**; files are only moved when the user clicks **Áp dụng** on the organize plan.

## Defaults and toggles

Recognition works out of the box with default settings; no manual index step or key is required for local matching. Settings are stored in `recognition.json` and all four toggles default to **ON**:

| Toggle / config key | Default | What it does |
| --- | --- | --- |
| `enabled` | `true` | Enables Chromaprint recognition in the metadata editor and organize view. Turning it off stops a running background index and makes `POST /api/recognize` return HTTP 400. |
| `auto_index` | `true` | Starts an incremental background index at app startup (when `fpcalc` is available) and when the toggle is re-enabled. |
| `auto_recognize` | `true` | Automatically runs recognition when the metadata editor opens a file whose title or artist tag is empty. |
| `online_lookup` | `true` | Allows AcoustID lookup when a client key is configured. Without a key it stays inactive and local matching still works. |

All toggles are in **Cài đặt → Tính năng & nhận diện** and save immediately. A manual **Cập nhật chỉ mục** / **Lập chỉ mục thư viện** button remains available for on-demand refreshes. Set `AUDIO_TOOLS_AUTO_INDEX=0` in the environment only for tests or to suppress startup indexing without changing the saved toggle.

## One-time setup

### 1. Make `fpcalc` available

`fpcalc` is bundled in the Docker image and Windows installer, and `start.sh` prepends `~/.nix-profile/bin` and `~/.local/bin` to `PATH` so user-profile installs are found automatically.

For source installs on Linux/macOS, install Chromaprint if `fpcalc` is not already on `PATH`:

- Debian/Ubuntu: `sudo apt-get install libchromaprint-tools`
- NixOS: `nix profile add nixpkgs#chromaprint` for the user profile, or `nix-shell -p ffmpeg flac chromaprint rsgain --run './start.sh'`
- Other systems: install the Chromaprint package that provides `fpcalc` and ensure it is on `PATH`.

Check availability:

```bash
curl -s http://127.0.0.1:5050/api/recognize/status
# "fpcalc_available": true, "enabled": true, "auto_index": true
```

### 2. Local index (automatic by default)

With `auto_index: true`, the app starts indexing in the background as soon as the server starts and `fpcalc` is available. The **Tính năng & nhận diện** card shows:

- `fpcalc` availability and overall status badge (`Sẵn sàng`, `Đang tắt`, `Thiếu fpcalc`)
- indexed track count and progress (`processed/total`) with a progress bar
- last index time and any error
- the four feature toggles and manual refresh controls

First index over a large library takes time because each tagged file is decoded by `fpcalc`; later runs only process new or changed files. Progress counters reset if the app stops during a run, while saved rows remain. The optional **AcoustID client key** field is collapsed under a disclosure in the same card.

### 3. Optional AcoustID key

1. Register a free application at `https://acoustid.org/new-application` to get a client key.
2. Paste the key in **Cài đặt → Tính năng & nhận diện → AcoustID client key (tùy chọn)** and click **Lưu key**, or set:

```bash
export ACOUSTID_CLIENT_KEY="your-client-key"
```

`ACOUSTID_CLIENT_KEY` takes precedence over a key saved in the UI. The saved key and feature toggles are stored in `AUDIO_TOOLS_CACHE_DIR/recognition.json` with mode `0600` (on Windows, `%LOCALAPPDATA%\AudioTools\cache\recognition.json`). The API exposes only whether a key is configured, its source (`env` or `settings`), and the last four characters; it never returns the full key.

## Using recognition in the UI

### Track panel metadata editor

1. Open a track from the quality table or library.
2. In the track inspector, open **Tổng quan → Sửa metadata**.
3. If the title or artist tag is empty and `auto_recognize` is on (default), **Nhận diện bài hát** runs automatically when the editor opens. It can also be started/re-run manually with the button in **Nhận diện từ âm thanh**.
4. Review the candidate cards:
   - source badge: **Thư viện** (local match) or **AcoustID**
   - match percentage
   - title, artist, album, year
   - local file path or `AcoustID`
5. Click **Điền vào form** on a candidate. Non-empty candidate fields are copied into the editor; `albumartist` falls back to `artist` when empty. Existing non-empty fields are replaced by the candidate's non-empty values, so review the form.
6. Click **Lưu metadata**. The library and quality result stay attached, and the local recognition index updates for that file.

If no candidate is found, the result box lists helpful hints such as missing AcoustID key or an empty local index. Missing `fpcalc` or unreadable audio returns an explicit error notice. When the feature is disabled in Settings, the editor shows a disabled notice instead of the recognition controls.

### Organize view

Recognition is available directly on REVIEW items in **Sắp xếp** without opening the track inspector:

- Each `REVIEW` row has a **Nhận diện Chromaprint** button. Clicking it runs recognition inline and shows candidate cards under the row; **Điền metadata** writes the selected candidate's non-empty fields to the file, refreshes the library, and rebuilds the organize preview automatically.
- The plan header has **Nhận diện thiếu metadata (N)** when REVIEW items lack title or artist. It processes the REVIEW items in the current filtered view one by one, with a progress bar and **Dừng** button.
  - Candidates with at least 85% similarity are applied automatically (local or AcoustID).
  - Weaker/no matches are counted as not confident and left unchanged for manual review.
  - Metadata writes are deferred from Navidrome scanning during the batch; one scan request is sent at the end if Navidrome is configured.
  - The plan is rebuilt after the batch and a summary notice shows identified / not confident / error counts. No files are moved until you click **Áp dụng**.
- While the startup index is still running, the batch button shows **Chromaprint đang lập chỉ mục…** and is disabled; per-row recognition remains available.

## API

### `POST /api/recognize`

Request:

```json
{"filepath": "Downloads/1031397141092101123.flac", "online": true}
```

`filepath` must resolve inside `HIRES_VAULT_DIR`. `online` defaults to `true`; online lookup still requires a configured key and is skipped on a strong local match.

Response (abridged):

```json
{
  "success": true,
  "filepath": "Downloads/1031397141092101123.flac",
  "duration": 214.6,
  "fingerprint_count": 1720,
  "local": [
    {
      "source": "local",
      "match_pct": 100.0,
      "filepath": "Artist/Album/03 - Song.flac",
      "title": "Song",
      "artist": "Artist",
      "albumartist": "Artist",
      "album": "Album",
      "track": "3",
      "disc": "",
      "year": "2023",
      "genre": "",
      "composer": "",
      "duration": 214.6
    }
  ],
  "online": [],
  "online_status": {
    "configured": false,
    "attempted": false,
    "skipped": "not_configured",
    "error": null
  },
  "index": {
    "fpcalc_available": true,
    "indexed_count": 214,
    "online_configured": false,
    "enabled": true,
    "auto_index": true,
    "online_lookup": true,
    "auto_recognize": true,
    "index": {"running": false, "total": 0, "processed": 0}
  }
}
```

`candidates` (omitted from the abridged example above) is `local + online`. `online_status.skipped` can be `not_configured`, `disabled`, or `local_match`. Errors: `403` path escape, `404` missing file, `400` unsupported format or fingerprint failure, `500` unexpected failure.

### `GET /api/recognize/status`

Returns the recognition status shape above:

```json
{
  "fpcalc_available": true,
  "indexed_count": 214,
  "last_indexed_at": "2026-12-17T14:34:41+00:00",
  "last_total": 230,
  "index": {
    "running": false,
    "force": false,
    "total": 230,
    "processed": 230,
    "indexed": 214,
    "skipped": 16,
    "failed": 0,
    "cancelled": false,
    "error": null,
    "started_at": "...",
    "finished_at": "..."
  },
  "online_configured": false,
  "client_key_saved": false,
  "client_key_source": "",
  "client_key_hint": "",
  "enabled": true,
  "auto_index": true,
  "online_lookup": true,
  "auto_recognize": true
}
```

### `POST /api/recognize/config`

Body accepts any subset of:

```json
{
  "client_key": "optional-key",
  "enabled": true,
  "auto_index": true,
  "online_lookup": true,
  "auto_recognize": true
}
```

- `client_key` validates and saves the key (4–120 characters: letters, digits, `_`, `-`); omitted fields keep their current values.
- Toggles update immediately and return the updated status shape. Turning `enabled` or `auto_index` off stops a running background index; turning them on while `fpcalc` is available starts an incremental index (if a stopped run is still winding down, the restart is queued). A stopped run reports `cancelled: true`, keeps its partial `processed` count, and does not overwrite `last_indexed_at`.
- Invalid values return HTTP 400.

### `DELETE /api/recognize/config`

Removes the saved key while preserving the feature toggles. An `ACOUSTID_CLIENT_KEY` environment variable still applies.

### `POST /api/recognize/index`

Body is optional: `{"force": false}`. Starts a background incremental index; `force: true` ignores file-stat skipping and re-fingerprints tagged files. If an index is already running, the current status is returned.

### `POST/DELETE /api/recognize/config`

- Configuration values are included in `GET /api/recognize/status` (`online_configured`, `client_key_saved`, `client_key_source`, `client_key_hint`).
- `POST /api/recognize/config` with `{"client_key": "..."}` validates and saves the key (4–120 characters: letters, digits, `_`, `-`).
- `DELETE /api/recognize/config` removes the saved key. An `ACOUSTID_CLIENT_KEY` environment variable still applies.
- The POST endpoint returns the updated status shape (same as `GET /api/recognize/status`).

## Storage

In `AUDIO_TOOLS_CACHE_DIR` (Windows: `%LOCALAPPDATA%\AudioTools\cache`):

| File | Contents |
| --- | --- |
| `fingerprints.sqlite` | `fingerprints` table: relative filepath, size/mtime/ctime, duration, raw Chromaprint intervals, updated timestamp; `index_meta` table: last index timestamp and total. Uses WAL mode. |
| `recognition.json` | Saved AcoustID client key and feature toggles (`enabled`, `auto_index`, `online_lookup`, `auto_recognize`), mode `0600`. |

`fingerprints.sqlite` is indexed automatically at startup by default; you can also refresh it with **Cập nhật chỉ mục** / **Lập chỉ mục thư viện** in Settings. It is safe to include in cache backups.

## Privacy

- Quality analysis, metadata editing, and local recognition never send data over the network.
- With an AcoustID key configured and online lookup enabled (default), the server queries AcoustID when the user runs recognition (manually, automatically on opening the metadata editor for missing metadata, or from the organize view) and no strong local match exists. That POST sends only `client`, `duration`, `fingerprint`, and `meta` to `https://api.acoustid.org/v2/lookup`.
- The audio file, file name, tags, and library path are not included in that request.
- AcoustID is an external service with its own privacy policy; turn off **Tra AcoustID trực tuyến** or remove the key to keep recognition offline-only.

## Limitations

- Local recognition can only return songs already present (and indexed) in the same music library with usable tags. It is not a general catalog.
- Local matching uses a duration window and compares the first aligned portion of Chromaprint fingerprints (shift ±15, up to 350 fingerprint items). Recordings with very different edits/intros or durations may not match locally.
- AcoustID coverage depends on its public fingerprint database and MusicBrainz metadata quality; some tracks are not present, and returned album/year values may need review.
- AcoustID requires network access and is subject to its API rate limits.
- Recognition itself does not move files. Metadata is written only when the user confirms **Điền metadata**, saves in the metadata editor, or confirms the organize batch; moving files still requires **Áp dụng** on the organize plan.
- Background indexing is single-threaded and uses one `fpcalc` process per file. Large libraries take time on first run; files that are corrupt or unsupported are counted as failed and skipped.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `fpcalc_available: false` | Install `libchromaprint-tools`/Chromaprint for source installs, or use the Docker/Windows build that bundles it. `start.sh` also checks `~/.nix-profile/bin` and `~/.local/bin`; restart the app after changing `PATH`. |
| No local matches | Keep `auto_index` on or click **Lập chỉ mục thư viện** in Settings; make sure the library contains a tagged copy of the recording. |
| AcoustID not queried | Enter a client key in **Cài đặt → Tính năng & nhận diện** or set `ACOUSTID_CLIENT_KEY`, keep **Tra AcoustID trực tuyến** on, and check the `online_status.error` field for HTTP/network errors. |
| Index progress stalls or resets | Restarting the app interrupts a background run; indexed rows are kept, and clicking **Cập nhật chỉ mục** resumes incrementally. |
| Wrong metadata suggested | Review before saving; AcoustID/MusicBrainz data can differ by release, and local matches can point to another edition. |
