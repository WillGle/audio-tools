# Audio scoring methodology

The scoring engine is read-only. It measures audio files, produces evidence and a heuristic score, and classifies files into practical library groups. It does not edit, tag, move, or re-encode files. Master provenance cannot be proven from a file alone, so strong spectral evidence is reported as a suspicion with measurements.

## Engine layout

- `core/audio_scoring/measurements.py`: streaming FFmpeg decode, sample statistics, spectral sections.
- `core/audio_scoring/tools.py`: ffprobe, FLAC integrity, loudness, tool versions, optional flaccheck adapter.
- `core/audio_scoring/__init__.py`: rule evaluation, aggregation, reference comparison, orchestration.
- `core/audio_scoring/classify.py`: maps scores and evidence to quality verdict groups.
- `core/audio_scoring/service.py`: SQLite cache, background jobs, progress, cancellation, export.
- `core/audio_scoring/api.py`: `/api/scoring/*` routes.
- `core/audio_scoring/rules.v1.json`: versioned weights, penalties, thresholds, modes, limits.

Engine version is `2.0.0`; rule version is `1.1.0`. `engine_signature()` hashes the Python source files in `core/audio_scoring/`, so code changes invalidate cached results.

## Modes

| Mode | Decode | Spectral sections | FLAC integrity | EBU R128 | Notes |
| --- | --- | --- | --- | --- | --- |
| `FAST` | First 20 seconds | 1 | Skipped | Skipped | Always preliminary; no numeric score. |
| `BALANCED` | Full file | 6 | `flac --test` | Yes | Default mode. |
| `DEEP` | Full file | 24 | `flac --test` | Yes | Optional flaccheck runs only here. |

All channels are kept at the native sample rate. The engine does not resample, downmix, or normalize.

## Measurements

### Decode and integrity

FFmpeg decodes the first audio stream to signed 32-bit integer PCM (or f64 for floating-point streams). The engine hashes decoded PCM, counts frames, measures decode errors, and checks whether the full file was decoded.

For FLAC in non-FAST modes, `flac --test --silent` verifies frames, CRC, and STREAMINFO MD5. Decode errors, frame errors, MD5 errors, or sample count mismatches are critical integrity failures. Missing MD5 is unverified, not a failure. A failed independent FLAC test remains a critical failure even if the FFmpeg decode hits a resource error.

### Bit depth

For integer PCM, the engine tracks which bits are ever nonzero per channel across the whole decoded file. It also tracks active sample counts, RMS level, and LSB nonzero percentage.

If declared depth is above 16 bits, there are enough active samples in every channel, RMS is above -70 dBFS, decode is complete and error-free, and all low bits of a channel are always zero, the bit-depth rule marks padding and deducts 80% of the bit-depth category weight.

- 24-bit file with 8 low bits always zero -> `FAKE_HIRES_PADDING`.
- A single nonzero low-bit sample prevents the padding verdict.
- Silence, very low level, partial decode, and floating-point storage abstain.
- Dither can fill low bits without adding real resolution; full bit usage does not prove native recording depth.

### Spectral screening

The engine takes 1-second PSD sections distributed across the file. Each section uses a 4096-sample Hann window at the native sample rate and per-channel FFT.

For each section and channel it records:

- occupied bandwidth above a -75 dB relative floor
- spectral boundary where left side is active above -60 dB, right side drops below -60 dB, and drop is at least 25 dB over a 2 kHz transition window
- boundary search from 14 kHz to just below Nyquist in 250 Hz steps
- 128-band coarse power profile

For lossless files, a marked boundary is evidence for `REVIEW` on the lossy-transcode rule. No lossy codec or bitrate is guessed and no lossy penalty is applied from spectral evidence alone. Optional flaccheck evidence remains experimental and never changes the score.

### Sample rate and upscaling

For files at or below 48 kHz, the sample-rate rule is `NOT_APPLICABLE`.

For files above 48 kHz, marked spectral boundaries below container Nyquist minus 1.5 kHz are collected. If at least one boundary exists:

- median boundary cutoff is computed
- peak drop is computed
- source rate family is estimated by cutoff:
  - <= 26.5 kHz -> 44.1 kHz
  - <= 29 kHz -> 48 kHz
  - <= 51 kHz -> 88.2 kHz
  - <= 56 kHz -> 96 kHz
  - <= 98 kHz -> 176.4 kHz
  - <= 105 kHz -> 192 kHz
- if peak drop is at least 40 dB, the sample-rate rule is `SUSPECT`, evidence code `UPSAMPLING_SUSPECTED`, and 90% of the sample-rate weight is deducted
- weaker boundaries stay `REVIEW` without penalty

This detects common upscaled files: for example, 44.1 kHz CD audio resampled to 96 or 192 kHz shows a strong boundary around 22-25 kHz while the container claims 96/192 kHz. The verdict is still a suspicion: a genuinely band-limited master can produce a similar spectrum. The UI shows the cutoff, drop, and estimated source rate so the user can judge.

### Signal defects

The engine measures per-channel DC offset, full-scale sample counts, longest consecutive full-scale runs, invalid float samples, silence regions, channel dropouts, and discontinuity candidates.

- NaN/Inf samples -> `FAIL`, 100% signal-defect weight deduction.
- At least 3 consecutive same-sign full-scale samples -> `SUSPECT`, 50% deduction (digital clipping plateau, though intentional synthetic waves can look similar).
- DC offset above 0.01, silence regions, dropouts, discontinuities -> `REVIEW` without automatic penalty.
- Loudness, DR, and true peak do not deduct points.

### Mastering diagnostics

These are stored as separate diagnostics, not score penalties:

- EBU R128 integrated LUFS, LRA, true peak from `ffmpeg -af ebur128=peak=true`
- sample peak, RMS, crest factor, stereo balance
- DR estimate: per-channel peak minus RMS of the loudest 20% of complete 3-second blocks, averaged across channels. This is not certified TT DR.
- quiet-block RMS (10th percentile) includes musical content and is not a recording noise floor.

### Reference comparison

An optional user-supplied reference file is compared by SHA-256 of full decoded native-rate/channel f64 PCM. No alignment, gain matching, or resampling is applied. Equal PCM means equality to that reference; it does not authenticate the reference's own history.

## Score and coverage

Category weights in `rules.v1.json`:

| Category | Weight |
| --- | ---: |
| Integrity | 20 |
| Metadata | 10 |
| Lossy transcode | 25 |
| Bit depth | 15 |
| Sample rate | 20 |
| Signal defects | 10 |

For each assessed category: `contribution = weight * (1 - penalty_fraction)`.

- `coverage = assessed_weight / applicable_weight`
- `score = 100 * sum(contributions) / assessed_weight` when coverage >= 0.6 and mode is not FAST; otherwise `score` is null.
- `NOT_APPLICABLE` categories leave the denominator.
- `INCONCLUSIVE` and unresolved `REVIEW` categories stay in the denominator but contribute no points or penalty.
- Critical integrity failure sets verdict `INTEGRITY_FAIL`, forces score 0 if a numeric score exists, and is always displayed independently.
- `assessment_confidence` is `LOW` when score is null or coverage < 0.8, otherwise `MEDIUM`.

Metadata rule checks declared user expectations (codec, container, sample rate, bit depth, lossless) and extension/header mismatches. Explicit claim mismatch deducts 100% of the metadata weight; extension/header mismatch deducts 50%. Multiple audio streams flag REVIEW; only the first audio stream is measured.

## Quality verdict classification

`classify.py` turns the result into one verdict for the library and quality views. The classifier does not add new measurements.

| Code | Group | Meaning | Tone |
| --- | --- | --- | --- |
| `INTEGRITY_FAIL` | corrupt | Decode, FLAC frame/MD5, or sample count failure. | danger |
| `LOSSY` | lossy | Lossy codec container (`mp3`, `aac`, `vorbis`, `opus`, `wma*`, `ac3`/`eac3`). | warn |
| `DSD_UNVERIFIED` | hires | DSD format; source not verified. | ok |
| `FAKE_HIRES_PADDING` | fake | >16-bit claim with exact low-bit zero padding. | danger |
| `FAKE_HIRES_UPSAMPLED` | fake | High-rate lossless file with strong early spectral cutoff; includes estimated source rate. | danger |
| `HIRES_OK` | hires | Hi-Res format with no padding or upscale evidence in measured sections. | ok |
| `HIRES_SPECTRAL_REVIEW` | review | Hi-Res format with a spectral cutoff but no strong upscale match. | warn |
| `LOSSLESS_SPECTRAL_REVIEW` | review | Lossless 16/44.1 with a spectral cutoff (may be low-pass mastering or lossy source). | warn |
| `CD_LOSSLESS` | lossless | Lossless at 16-bit/<=48 kHz with no spectral warning. | ok |
| `PRELIMINARY` | review | FAST mode result. | muted |
| `INSUFFICIENT_EVIDENCE` | review | Score unavailable or verdict inconclusive. | muted |
| `UNKNOWN` | review | Unreadable or unknown codec. | muted |

`quality.confidence` describes the strength of the verdict: `HIGH` for exact padding or a strong >=40 dB spectral boundary, otherwise `MEDIUM` or `LOW`. `assessment_confidence` describes score coverage. They are separate fields.

For `INTEGRITY_FAIL`, the summary and evidence list are built from the integrity measurements instead of a generic message: truncated sample counts (for example decoded 9,736,704 of 9,740,732 samples), missing frames, `partial file` container errors, `invalid sync code` / `invalid frame header`, decoder overread, `flac -t` failures such as `LOST_SYNC`, and unverified FLAC MD5. These details are also derived on read for existing cached results, so old scans show the concrete reason without rescanning.

## Caching and jobs

`AnalysisService` stores:

- `analysis_cache`: keyed by SHA-256 of file content, suffix, reference hash, config, tool versions, engine signature, mode, and claims.
- `analysis_files`: latest canonical result per relative file path. A `FAST` preliminary result can fill an unchecked file or refresh another preliminary result, but it never overwrites a `BALANCED`/`DEEP` canonical result.
- `scoring_jobs` and `scoring_results`: job state, options, progress, per-file results, and errors.

Jobs run in background threads with bounded concurrency (1-4), cancellation, resume, retry-errors, progress rows, and export as JSON, JSONL, or CSV. Restart marks unfinished jobs `INTERRUPTED`. Files changed during analysis are rejected. A failing or unavailable tool does not create a fake result.

## Limits

- Synthetic tests verify behavior on generated signals, not real-world music provenance accuracy.
- Spectral sections sample part of the timeline in BALANCED; short anomalies between sections can be missed. DEEP samples more sections but does not guarantee coverage.
- A spectral boundary can come from mastering or instruments, not only upscaling or lossy encoding.
- Missing ultrasonic energy alone is not used as proof of upscaling; the engine requires a clear boundary.
- Limits per file: 50 GiB, 6 hours, 384 kHz, 8 channels, 1800 s timeout. Jobs are capped at 100,000 files and 8 active jobs.
