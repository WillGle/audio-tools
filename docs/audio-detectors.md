# Detectors and dependencies

Audio scoring and local song identification run locally. No audio, hash, or fingerprint is uploaded during quality scans. Song identification is enabled by default locally: the background index of tagged library tracks starts automatically at startup (toggle `auto_index` in Settings). Only when the user configures an AcoustID client key (Settings or `ACOUSTID_CLIENT_KEY`) and a recognition request has no strong local match does the app send the Chromaprint fingerprint and duration to AcoustID — never the audio file or its path. Turning off **Tra AcoustID trực tuyến** or removing the key keeps recognition offline-only.

## Tools

| Tool | License / packaging | How Audio Tools uses it | Score penalty |
| --- | --- | --- | --- |
| `ffmpeg` / `ffprobe` | LGPL/GPL depending on build; invoked as separate executables, not linked | Probe stream info; decode native PCM for measurements and spectra; detailed inspector PCM metrics (peak/RMS/DC/DR/crest/bands/clipping/silence/waveform); measure EBU R128; generate all/left/right spectrogram images; fallback album-loudness estimate | Integrity decode errors and signal defects yes; loudness/DR no |
| `flac` | CLI GPL; separate process | `flac --test --silent` verifies FLAC frames, CRC, and STREAMINFO MD5 | Integrity failures yes; missing MD5 is unverified, not failed |
| `rsgain` >= 3.6 | Optional external CLI | ReplayGain 2.0 measurement when writing full tags; album-gain measurement for the inspector **Âm thanh** tab (FFmpeg energy-weighted fallback when absent); DSD files use FFmpeg measurements | Not part of scoring |
| `fpcalc` (Chromaprint) | Optional external CLI; Debian/Ubuntu package `libchromaprint-tools`, bundled in Docker and Windows builds | Fingerprints and recording similarity comparison; local library recognition and optional AcoustID lookup | Not part of scoring |
| `flaccheck` 0.1.2 | MIT; optional external CLI, not bundled | Extra experimental spectral/artifact evidence in DEEP mode | Never applied to score |

The Docker image installs `ffmpeg`, `flac`, `libchromaprint-tools`, and `curl`. `rsgain` is optional and not installed in the default image; add it to `PATH` or the image if you need ReplayGain measurement. `fpcalc` is included in Docker and Windows builds; see [Song recognition](song-recognition.md) for local fingerprint indexing and optional AcoustID lookup.

## App-level spectral screening

The upscaling detector lives in `core/audio_scoring/`, not in flaccheck. It uses multi-section native-rate PSD from FFmpeg-decoded PCM:

- detect a boundary where active spectrum drops by at least 25 dB over a 2 kHz transition
- for files above 48 kHz, treat a boundary far below Nyquist with a peak drop >= 40 dB as `UPSAMPLING_SUSPECTED` and deduct 90% of the sample-rate weight
- estimate source sample rate family from the boundary frequency
- retain `REVIEW` without penalty for weaker boundaries

This is a practical heuristic for common upsampled libraries. A genuinely band-limited high-resolution master can show a similar cutoff, so the verdict is labeled as a suspicion and includes the measured boundary and drop. Lossless 16/44.1 files with low-pass filtering are not flagged as upsampled.

Exact low-bit padding is a separate, stronger signal because it is observed directly in decoded integer PCM across every sample and channel.

## Why flaccheck is optional and non-scoring

flaccheck is useful as an extra experimental opinion, but its upstream labels have known false positives on synthetic controls and it can miss mixed-source content. The adapter:

- only runs in DEEP mode
- only accepts the pinned version 0.1.2
- skips inputs whose full PCM buffer would exceed 256 MiB or whose duration is unknown
- discards `codec_guess`, `est_bitrate_kbps`, and `genuine_hires` fields
- keeps visible evidence without penalty

## Other tools considered

| Tool | Decision |
| --- | --- |
| Spek | Manual visual review only; no structured batch verdict API. |
| SoX | Not needed; FFmpeg already provides decode, loudness, and spectrogram. |
| audio-integrity-toolkit | Rejected for verdicts: duplicates existing measurements, downmixes channels, and maps cutoff to speculative codec/bitrate claims. |

## Python dependencies

Runtime: FastAPI, Uvicorn, Pydantic, Mutagen, MediaFile, NumPy. Tests also use `httpx` and `pytest` from the `dev` extra. Playwright is only in the optional `browser` extra and is not required by CI or runtime.

No third-party component library or Figma asset is imported. The UI3 token layer in `static/tokens.css` is a local foundation written for this app.

## Security and resource limits

- Subprocesses run with fixed executable names and argument arrays; no shell is used.
- FFmpeg protocol and format whitelists reject network and playlist inputs.
- Subprocesses have timeouts, bounded stdout/stderr queues, and memory limits on POSIX.
- File, duration, sample rate, channel, job, and concurrency limits are configured in `core/audio_scoring/rules.v1.json`.
- API paths resolve inside `HIRES_VAULT_DIR`; symlink escapes and non-audio inputs are rejected.
- Quality and ReplayGain tag writes use MediaFile ID3/MP4/Vorbis storage for FLAC, MP3, M4A, DSF, and WAV; other containers report an unsupported-format error instead of guessing.
- Analysis is read-only and never changes source files.
