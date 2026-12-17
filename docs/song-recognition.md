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
4. **Review before writing**: results are suggestions only. The user clicks **Điền vào form** in the metadata editor, reviews/edits the fields, then clicks **Lưu metadata**.

## One-time setup

### 1. Make `fpcalc` available

`fpcalc` is bundled in the Docker image and Windows installer. Source installs need Chromaprint:

- Debian/Ubuntu: `sudo apt-get install libchromaprint-tools`
- NixOS: add `chromaprint` to the environment, for example `nix-shell -p ffmpeg flac chromaprint rsgain --run './start.sh'`
- Other systems: install the Chromaprint package that provides `fpcalc` and ensure it is on `PATH`.

Check availability:

```bash
curl -s http://127.0.0.1:5050/api/recognize/status
# "fpcalc_available": true
```

### 2. Build the local index

Open **Cài đặt → Nhận diện bài hát** and click **Lập chỉ mục thư viện**. Indexing runs in a background thread with progress polling in the settings card. The card shows:

- `fpcalc` availability
- indexed track count and current progress (`processed/total`)
- last index time and any error
- AcoustID configuration state

The first index over a large library can take a while because each tagged file is decoded by `fpcalc`. Later runs only process new or changed files. Index entries survive restarts; progress counters reset if the app stops during a run.

### 3. Optional AcoustID key

1. Register a free application at `https://acoustid.org/new-application` to get a client key.
2. Paste the key in **Cài đặt → Nhận diện bài hát → AcoustID client key** and click **Lưu key**, or set:

```bash
export ACOUSTID_CLIENT_KEY="your-client-key"
```

`ACOUSTID_CLIENT_KEY` takes precedence over a key saved in the UI. A saved key is stored in `AUDIO_TOOLS_CACHE_DIR/recognition.json` with mode `0600` (on Windows, `%LOCALAPPDATA%\AudioTools\cache\recognition.json`). The API exposes only whether a key is configured, its source (`env` or `settings`), and the last four characters; it never returns the full key.

## Using recognition in the UI

1. Open a track from the quality table or library.
2. In the track panel, open **Tổng quan → Sửa metadata**.
3. Click **Nhận diện bài hát** in the **Nhận diện từ âm thanh** box.
4. Review the candidate cards:
   - source badge: **Thư viện** (local match) or **AcoustID**
   - match percentage
   - title, artist, album, year
   - local file path or `AcoustID`
5. Click **Điền vào form** on a candidate. Non-empty candidate fields are copied into the editor; `albumartist` falls back to `artist` when empty. Existing non-empty fields are replaced by the candidate's non-empty values, so review the form.
6. Click **Lưu metadata**. The library and quality result stay attached, and the local recognition index updates for that file.

If no candidate is found, the result box lists helpful hints such as missing AcoustID key or an empty local index. Missing `fpcalc` or unreadable audio returns an explicit error notice.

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
    "error": null,
    "started_at": "...",
    "finished_at": "..."
  },
  "online_configured": false,
  "client_key_saved": false,
  "client_key_source": "",
  "client_key_hint": ""
}
```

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
| `recognition.json` | Saved AcoustID client key, mode `0600`. |

`fingerprints.sqlite` can be regenerated at any time by clicking **Lập chỉ mục thư viện**; it is safe to include in cache backups.

## Privacy

- Quality analysis, metadata editing, and local recognition never send data over the network.
- With AcoustID configured, only when the user clicks **Nhận diện bài hát** and no strong local match exists does the server POST `client`, `duration`, `fingerprint`, and `meta` to `https://api.acoustid.org/v2/lookup`.
- The audio file, file name, tags, and library path are not included in that request.
- AcoustID is an external service with its own privacy policy; remove the key or keep it unset to enforce offline-only behavior.

## Limitations

- Local recognition can only return songs already present (and indexed) in the same music library with usable tags. It is not a general catalog.
- Local matching uses a duration window and compares the first aligned portion of Chromaprint fingerprints (shift ±15, up to 350 fingerprint items). Recordings with very different edits/intros or durations may not match locally.
- AcoustID coverage depends on its public fingerprint database and MusicBrainz metadata quality; some tracks are not present, and returned album/year values may need review.
- AcoustID requires network access and is subject to its API rate limits.
- Recognition does not write tags by itself; the user always reviews the form before saving.
- Background indexing is single-threaded and uses one `fpcalc` process per file. Large libraries take time on first run; files that are corrupt or unsupported are counted as failed and skipped.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `fpcalc_available: false` | Install `libchromaprint-tools`/Chromaprint for source installs, or use the Docker/Windows build that bundles it. Restart the app after changing `PATH`. |
| No local matches | Build or update the index in Settings; make sure the library contains a tagged copy of the recording. |
| AcoustID not queried | Enter a client key in Settings or set `ACOUSTID_CLIENT_KEY`; check the `online_status.error` field for HTTP/network errors. |
| Index progress stalls or resets | Restarting the app interrupts a background run; indexed rows are kept, and clicking **Cập nhật chỉ mục** resumes incrementally. |
| Wrong metadata suggested | Review before saving; AcoustID/MusicBrainz data can differ by release, and local matches can point to another edition. |
