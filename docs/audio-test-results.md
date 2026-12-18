# Test results

These tests verify implementation behavior on generated audio fixtures. They do not prove real-world music provenance accuracy.

## Automated test suite

Command:

```bash
uv sync --extra dev
uv run pytest -q
```

Current result: **83 passed**.

Environment used for the latest run: Linux x86_64 (NixOS development host), Python 3.13, FFmpeg/ffprobe 8.1.3, FLAC 1.5.0. Chromaprint `fpcalc` 1.6.0 and `rsgain` were installed in the user Nix profile; pytest recognition tests mock `fpcalc` and AcoustID HTTP responses instead of depending on host tools, and tests requiring optional tools not on `PATH` gracefully skip or report missing tools. Real `fpcalc` flows were verified separately with local Playwright and in the Docker image (see below).

Coverage includes:

- scoring:
  - exact per-channel 24-bit padding detection
  - single nonzero low-bit counterexample
  - dither, silence, low-level, opposite-polarity channel controls
  - valid CD and valid Hi-Res controls
  - upscaled 96 kHz and 192 kHz files detected as `FAKE_HIRES_UPSAMPLED` with estimated source rate 44.1 kHz
  - MP3/AAC transcodes kept as review evidence without unsupported penalty
  - corrupt FLAC, missing MD5, metadata-only FLAC
  - clipping plateau, NaN/Inf, float headroom, DC offset
  - claims, reference comparison, FAST mode, coverage gate
  - cancellation, cache invalidation, content hash, tool limits, API export
- jobs and backup:
  - persistent job state, restart recovery, results export JSON/JSONL/CSV
  - symlink escape rejection, cancellation
- detailed audio analysis:
  - streaming PCM metrics: sample/true peaks with timestamps, DC offset, RMS, dynamic range, spectral-balance bands, per-channel peak/RMS/crest/DR, clipping evidence, intro/outro/internal silence regions, and 120-bucket waveform
  - EBU R128 loudness parsing, PLR formula, suggested track gain (-18 LUFS target), post-gain true peak, headroom to -1 dBTP
  - SQLite track cache hit/refresh, path containment rejection, spectrogram `all`/`left`/`right` PNG variants and invalid-channel HTTP 400
  - album gain across album-grouped files with file-stamp cache, loudness-to-gain and post-album-peak formulas
- metadata editor and recognition:
  - read existing tags when title is missing, validation, write/clear fields, keep quality results attached
  - local fingerprint index skips untagged files, matches an untagged file against a tagged library copy at 100%, updates on metadata edit and organizer move remap
  - AcoustID HTTP request/response parsing, candidate fields, fingerprint-only payload, invalid key validation, config persistence and deletion
  - default-on recognition config and toggles, toggles preserved when saving/clearing the AcoustID key, disabled recognition returning HTTP 400
  - automatic startup index when enabled, skipped when `auto_index` or `enabled` is off, `AUDIO_TOOLS_AUTO_INDEX=0` test override
  - online lookup skipped on strong local match; network errors are reported without hiding local results
  - desktop launcher config, port selection, bundled-tool PATH, health identification, PyInstaller resource root
- library and organizer:
  - organizer moves tagged tracks directly under `<Album>/<Track> - <Title>` with no per-artist destination folders
  - missing title/artist items stay `REVIEW` in place outside the album layout; missing album goes to root `Singles`
  - collaboration album without `ALBUMARTIST` groups under `Various Artists`
  - explicit collaboration credit variants with a shared primary stay in one album group; disjoint compatible credits group under `Various Artists`; conflicting totals/overlapping tracks stay separate; accent/NBSP variants collapse to the majority spelling
  - single shared artist fallback
  - filename edit keeps album folder and stays conflict-checked
  - apply prunes empty source folders, preserves sidecar folders, and rolls back restored paths
  - library scan groups collaboration albums and orders tracks
  - metadata-less files with no album stay out of fake `Singles` album cards (`album_id = null`, `album = ''`) while remaining in `tracks` and searchable; real title+artist singles still form `Singles`
  - safe same-folder rename validation (extension preservation, path traversal, overwrite conflict, symlink rejection, missing filename), rollback journal restore, and quality-result remap to the new path
  - duplicate-name keeper persistence, round-trip API, membership validation, and clearing a keeper
  - organizer conflict quality comparison: quality-rank ordering (Hi-Res/lossless/fake/review/lossy/corrupt, lossy bitrate), unchecked/tie groups refuse deletion, BALANCED quick-check job on only conflict files, resolve endpoint archives the weaker duplicate, rebuilds the preview so the winning source becomes `READY`, and duplicate rollback restores the archived destination
  - library tracks expose `mtime_ns`/`ctime_ns` for recent-added sorting
  - DSD files remain grouped as DSD

## Generated fixtures

`tests/audio_fixtures.py` uses a fixed random seed and real FFmpeg encoders/decoders. All audio is self-generated; no copyrighted music is shipped. Fixtures include valid CD, valid Hi-Res, padded 24-bit, dithered 24-bit, low-pass controls, upsampled 96/192 kHz, MP3 128/320 kbps and AAC transcodes, mixed-source audio, clipped, DC offset, truncated FLAC, missing MD5, ALAC, and float WAV.

`tests/calibrate_audio.py` runs DEEP analysis on the fixtures and writes JSON examples to `docs/examples/`.

## Current example results

Files in [`examples/`](examples/) are generated by the current engine (`schema_version 2.0.0`, `rule_version 1.1.0`):

| Example | Quality verdict | Score / coverage | Key evidence |
| --- | --- | --- | --- |
| [valid_cd.json](examples/valid_cd.json) | `CD_LOSSLESS` | 100 / 61.54% | Full decode, FLAC checksum verified. |
| [padded_24.json](examples/padded_24.json) | `FAKE_HIRES_PADDING` | 78.2 / 68.75% | 8 low bits zero on both channels. |
| [upsampled_96000.json](examples/upsampled_96000.json) | `FAKE_HIRES_UPSAMPLED` | 76 / 75% | Boundary ~25 kHz, ~55 dB drop, estimated source 44.1 kHz. |
| [mp3_128k.json](examples/mp3_128k.json) | `HIRES_SPECTRAL_REVIEW` | 100 / 68.75% | Lossless container with spectral cutoff; review only, no score penalty. |
| [truncated.json](examples/truncated.json) | `INTEGRITY_FAIL` | N/A / 46.15% | Decode/FLAC integrity failure. |
| [legitimate_lowpass.json](examples/legitimate_lowpass.json) | `LOSSLESS_SPECTRAL_REVIEW` | 100 / 61.54% | 20 kHz low-pass control; marked review, not accused as upscale. |
| [calibration.json](examples/calibration.json) | Summary | - | All fixture rows for the current run. |

`calibration.json` shows automatic lossy-transcode accusations: 0 true positives, 0 false positives, 4 positives abstained, 9 lossless controls abstained. Review screening: 4 true positives, 2 false positives among 9 controls (the two intentional low-pass controls), recall 100%.

These numbers describe small synthetic fixtures only. They are not accuracy benchmarks for real music.

## Runtime sample

`docs/examples/performance.json` from `tests/performance_audio.py` on a 96 kHz stereo FLAC in BALANCED mode:

| Duration | Engine wall time | Python peak RSS | Largest child peak RSS |
| ---: | ---: | ---: | ---: |
| 4 s | ~1.12 s | ~55.7 MiB | ~85.2 MiB |
| 120 s | ~3.95 s | ~56.0 MiB | ~84.9 MiB |

Memory remains bounded for these inputs because PCM is streamed. This is not a large-library throughput benchmark.

## UI verification

The redesigned UI3 frontend was verified with headless Firefox using same-origin test harnesses against a real Uvicorn server and fresh temporary vaults, plus screenshot inspection.

Final browser verification (state-machine flow, 131 checks passed, 0 page errors):

- boot → default **Kiểm tra** workspace, three primary tabs, top-bar utilities, player/inspector initially hidden, library loaded
- quality scan `active → COMPLETED`, live badges/stats merged into rows, filter/search/sort transitions, inspector loading → overview → quality → spectrum, spectrogram popup Escape order, metadata editor cancel
- library **Album / Nghệ sĩ / Bài hát** galleries, album/artist focus views, unassigned metadata list, album scan job completion, song filter/sort/search, song row **⋯** vs play actions
- persistent player: play from artist focus, playback across workspace/inspector changes, player **Chi tiết** inspector, pause/resume, next/prev, shuffle, repeat off/all/one/off, pointer and keyboard seek, volume, looped playback across rename/organizer/duplicate flows
- inspector waveform play, rename while playing, history undo rename restoring both library and playing path, history panel Escape/backdrop close
- organizer plan `READY/REVIEW/CONFLICT` mix, status filter hash sync, inline edit/cancel, batch recognition cancel-confirm + completion, quick-check ready conflict, conflict cleanup archive + history undo, apply modal Escape cancel, apply moving READY file, history undo organizer rollback, and playing-track path remap across both apply and rollback (including audio continuing)
- duplicates mode report with byte/name/meta counts, byte archive + toolbar rollback, filename duplicate inspector context, keeper selection/clearing, metadata decision badge, playback continuing throughout
- settings 5 cards, theme toggle persistence, recognition switch immediate save/restore, Navidrome save → pill configured, failed test → pill error, disconnect → pill reset; playlists loaded
- deep links `#library/artists`, `#library/songs` + browser Back, `#organize/duplicates`, `#quality/lossy`, legacy `#album=<id>`, `#track/<path>`; history journal controls
- 390 px responsive checks for library, settings, organizer, and inspector with zero horizontal overflow; 1440 px main flow
- light/dark screenshot review covered quality-scanned, organize, duplicates, library gallery, album focus, artist focus, song list, inspector overview/quality, settings, dark library/quality; Settings switches verified visually after CSS fix
- additional smoke harnesses exercised quality metadata/tag/revert, organizer inline recognition, conflict cleanup rollback, duplicate meta decisions, settings deep links, and lazy-more loading; zero page errors

New-feature browser verification (features harness: 34 checks passed, 0 page errors; stereo-channel harness: 7 checks passed; mobile checks: 4 checks passed):

- **Âm thanh** inspector tab: loads all requested sections/metrics from `/api/audio-analysis` (spectral balance, peaks/timestamps, DC/RMS/DR, per-channel Crest/DR, integrated loudness/LRA/PLR, momentary/short-term maxima with times, suggested and album gain, headroom, post-gain peaks, clipping, intro/outro/internal silence), shows measured album gain for an album-grouped track, replaces the waveform from analysis buckets, renders from cache without reload, and **Phân tích lại** refetches with `refresh=true`
- **Phổ tần** stereo channel switching: stereo track shows **Tất cả / L / R**, switching updates state, labels, `channel=left|right` requests, and loaded PNGs; mono tracks show only **Tất cả**
- multiple queues: album play creates a named queue, pause saves position, second play from another artist creates an independent queue, inline rename persists, switching back resumes saved track/position, remove-track updates the active queue, deleting the active queue stops playback and preserves the other queue, 390 px panel fits
- queue persistence: localStorage payload contains queue names; a second fresh iframe/session restores queues paused at the same track and position with the player bar visible
- folder browsing: folder gallery lists nested folders with hash `#library/folders`, parent focus shows child folders, back returns, search finds descendant-track folders, playing a folder creates a `folder:<path>` queue with active row indicator, `#folder/<path>` deep link restores focus
- mobile 390 px: topbar tabs/icons all fit, folder gallery and audio inspector and queue panel have zero horizontal overflow; screenshot review covered desktop audio tab, queue panel, folder focus, stereo spectrum, and mobile folder/queue/audio states

Static checks also run in CI:

```bash
node --check static/app.js
python scripts/check_ui.py
```

`scripts/check_ui.py` parses the HTML, checks duplicate IDs, verifies every CSS variable used in `style.css` exists in `tokens.css`, checks dark-mode tokens exist, verifies Vietnamese-friendly font stacks, and rejects hard-coded hex/rgb/hsl colors in `style.css`.

## Docker, packaging, and CI verification

- Local `docker build -t audio-tools:local .` completed successfully with the version/revision labels.
- Container smoke test: started as UID/GID 1000, `GET /api/health` returned `{"status":"ok","app":"audio-tools",...}`, `GET /api/library` listed the mounted fixture track, and the static page returned HTTP 200.
- Docker lifecycle script tested locally with an isolated home/project: `install`, `status`, `update` (cache backup archive created), `uninstall` (music and cache volume kept), reinstall reattaching the volume, and `uninstall --purge --yes` (cache volume removed, music kept).
- PowerShell 5.1 scripts, the PyInstaller spec, and the Inno Setup script are built and smoke-tested on `windows-latest` by `.github/workflows/build.yml` (self-test, headless server health, static page, synthetic WAV analysis, silent install, in-place upgrade, silent uninstall keeping data). They are not compiled on the Linux development host.
- Both workflow YAML files and `docker-compose.yml` parse as valid YAML.
- Real `fpcalc` recognition test inside the Docker image: indexed a tagged FLAC and matched an untagged copy of the same audio at 100%, returning title/artist/album/year fields. The latest local Playwright smoke used the host-installed `fpcalc`; rebuild the Docker image to pick up the latest default-on toggles and organize-view recognition UI.
- Python test suite: 83 passed, including detailed inspector audio-analysis/album-gain/spectrogram-channel tests, desktop launcher tests, metadata editor tests, collaboration album grouping tests, album-only organizer tests, same-folder file rename/journal/remap tests, duplicate keeper tests, organizer conflict quality-cleanup tests, recognition config/default tests, and recognition tests.
- The GitHub workflows run Python tests for 3.11 and 3.13, frontend checks, Docker build with health smoke check, multi-arch image publish to GHCR on main/tags, and Windows installer build/release attachment.

## Known limits

- Synthetic fixture results do not measure real-music false positive/negative rates.
- The upscaling heuristic can flag a genuinely band-limited high-rate master; evidence is shown for review.
- Lossy-container detection does not guess exact codec or bitrate.
- No soak test of thousands of files or multi-hour files is included.
- Docker image does not include `rsgain`; full ReplayGain measurement requires installing it. The Windows bundle includes `rsgain`.
- The Windows installer is unsigned; Windows SmartScreen may show a warning until the binary is signed with a code-signing certificate.
