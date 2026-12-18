"""On-demand detailed audio analysis shown in the track inspector.

These measurements are deliberately kept outside ``core.audio_scoring`` so the
quality-analysis engine signature and cached verdicts are not invalidated when
the inspector gains extra diagnostic fields.
"""
from contextlib import closing
import hashlib
import json
import math
import os
import re
import shutil
import sqlite3
import subprocess
import threading
from pathlib import Path

import numpy as np

from .audio_scoring.process import ToolError
from .audio_scoring.tools import DEMUXERS, probe

CACHE_VERSION = 1
ALBUM_GAIN_VERSION = 1
FFT_SIZE = 4096
MAX_FFT_FRAMES = 4000
WAVEFORM_BUCKETS = 120
SILENCE_THRESHOLD = 0.001  # -60 dBFS
MIN_INTERNAL_SILENCE_SECONDS = 0.5
CLIPPING_RUN = 3
DR_BLOCK_SECONDS = 3.0
_DB_LOCK = threading.Lock()
_FFMPEG_INPUT_BASE = [
    'ffmpeg', '-nostdin', '-hide_banner',
    '-max_alloc', '268435456', '-threads', '1',
    '-protocol_whitelist', 'file,pipe', '-format_whitelist', DEMUXERS,
]


def _db(db_path):
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=30)
    conn.execute(
        """CREATE TABLE IF NOT EXISTS audio_analysis (
            path TEXT PRIMARY KEY,
            version INTEGER NOT NULL,
            size_bytes INTEGER NOT NULL,
            mtime_ns INTEGER NOT NULL,
            payload TEXT NOT NULL
        )"""
    )
    return conn


def get_audio_analysis(filepath, root, db_path, refresh=False):
    """Return cached detailed analysis for *filepath* or compute it on demand."""
    path = Path(filepath).resolve()
    root = Path(root).resolve()
    rel = str(path.relative_to(root))
    stat = path.stat()
    if not refresh:
        try:
            with closing(_db(db_path)) as conn:
                row = conn.execute(
                    'SELECT version, size_bytes, mtime_ns, payload FROM audio_analysis WHERE path=?',
                    (rel,),
                ).fetchone()
            if row and row[0] == CACHE_VERSION and row[1] == stat.st_size and row[2] == stat.st_mtime_ns:
                data = json.loads(row[3])
                data['cached'] = True
                return data
        except (sqlite3.Error, ValueError):
            pass
    data = analyze_audio_detailed(path)
    data.update({
        'filepath': rel,
        'filename': path.name,
        'version': CACHE_VERSION,
        'cached': False,
    })
    try:
        with _DB_LOCK, closing(_db(db_path)) as conn:
            conn.execute(
                """INSERT INTO audio_analysis(path, version, size_bytes, mtime_ns, payload)
                   VALUES (?,?,?,?,?)
                   ON CONFLICT(path) DO UPDATE SET
                     version=excluded.version, size_bytes=excluded.size_bytes,
                     mtime_ns=excluded.mtime_ns, payload=excluded.payload""",
                (rel, CACHE_VERSION, stat.st_size, stat.st_mtime_ns,
                 json.dumps(data, ensure_ascii=False, allow_nan=False)),
            )
            conn.commit()
    except (sqlite3.Error, OSError):
        # Cache failures must not hide a successful analysis.
        pass
    return data


def _album_signature(paths):
    parts = [f'v{ALBUM_GAIN_VERSION}']
    for path in paths:
        try:
            stat = path.stat()
        except OSError:
            return None
        parts.append(f'{path}:{stat.st_size}:{stat.st_mtime_ns}')
    return hashlib.sha1('\x00'.join(parts).encode('utf-8')).hexdigest()


def _measure_album_rsgain(paths):
    if not shutil.which('rsgain'):
        return None
    args = [
        'rsgain', 'custom', '-s', 's', '-l', '-18', '-a', '-t', '-O', '-q',
        *[str(path) for path in paths],
    ]
    try:
        result = subprocess.run(
            args, capture_output=True, text=True, encoding='utf-8', errors='replace',
            timeout=900, check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if result.returncode != 0:
        return None
    header = None
    for line in result.stdout.splitlines():
        columns = line.split('\t')
        if not columns:
            continue
        if columns[0] == 'Filename':
            header = columns
            continue
        if columns[0] != 'Album' or len(columns) < 3:
            continue
        try:
            loudness = float(columns[1])
            gain = float(columns[2])
        except ValueError:
            return None
        if not (math.isfinite(loudness) and math.isfinite(gain)):
            return None
        peak_db = None
        if header and 'Peak (dB)' in header:
            peak_index = header.index('Peak (dB)')
            if peak_index < len(columns):
                try:
                    value = float(columns[peak_index])
                    peak_db = _round(value, 2) if math.isfinite(value) else None
                except ValueError:
                    peak_db = None
        return {
            'available': True,
            'album_gain_db': round(-18.0 - loudness, 2),
            'album_loudness_lufs': _round(loudness, 2),
            'album_peak_dbtp': peak_db,
            'track_count': len(paths),
            'method': 'rsgain album scan (ReplayGain 2.0, target -18 LUFS, true peak).',
        }
    return None


def _measure_album_ffmpeg(paths):
    energies = []
    max_peak = None
    for path in paths:
        loudness = _measure_loudness(path, None)
        integrated = loudness.get('integrated_lufs')
        peak = loudness.get('true_peak_dbtp')
        if peak is not None:
            max_peak = peak if max_peak is None else max(max_peak, peak)
        if integrated is None:
            continue
        try:
            duration = float(probe(path).get('duration') or 0)
        except Exception:
            duration = 0.0
        energy = 10.0 ** ((float(integrated) + 0.691) / 10.0)
        energies.append((energy, max(0.0, duration)))
    if not energies:
        return None
    total_duration = sum(duration for _, duration in energies)
    if total_duration > 0:
        mean_energy = sum(energy * duration for energy, duration in energies) / total_duration
    else:
        mean_energy = sum(energy for energy, _ in energies) / len(energies)
    if mean_energy <= 0:
        return None
    album_loudness = 10.0 * math.log10(mean_energy) - 0.691
    return {
        'available': True,
        'album_gain_db': round(-18.0 - album_loudness, 2),
        'album_loudness_lufs': _round(album_loudness, 2),
        'album_peak_dbtp': _round(max_peak, 2),
        'track_count': len(paths),
        'method': 'Ước lượng album từ EBU R128 từng bài (trung bình năng lượng theo thời lượng).',
    }


def get_album_gain(files, db_path):
    """Measure album loudness/gain for a set of tracks, with SQLite caching."""
    paths = sorted({Path(item).resolve() for item in files if Path(item).is_file()}, key=str)
    if len(paths) < 2:
        return None
    signature = _album_signature(paths)
    if not signature:
        return None
    try:
        with closing(_db(db_path)) as conn:
            conn.execute(
                """CREATE TABLE IF NOT EXISTS album_gain (
                    signature TEXT PRIMARY KEY,
                    payload TEXT NOT NULL
                )"""
            )
            conn.commit()
            row = conn.execute('SELECT payload FROM album_gain WHERE signature=?', (signature,)).fetchone()
        if row:
            data = json.loads(row[0])
            data['cached'] = True
            return data
    except (sqlite3.Error, ValueError, OSError):
        pass
    data = _measure_album_rsgain(paths) or _measure_album_ffmpeg(paths)
    if not data:
        return None
    data['cached'] = False
    data['signature'] = signature
    try:
        with _DB_LOCK, closing(_db(db_path)) as conn:
            conn.execute(
                """CREATE TABLE IF NOT EXISTS album_gain (
                    signature TEXT PRIMARY KEY,
                    payload TEXT NOT NULL
                )"""
            )
            conn.execute(
                'INSERT INTO album_gain(signature, payload) VALUES (?,?) '
                'ON CONFLICT(signature) DO UPDATE SET payload=excluded.payload',
                (signature, json.dumps(data, ensure_ascii=False, allow_nan=False)),
            )
            conn.commit()
    except (sqlite3.Error, OSError):
        pass
    return data


def _db_float(value):
    if value is None or not math.isfinite(value) or value <= 0:
        return None
    return round(20.0 * math.log10(value), 4)


def _round(value, digits=2):
    if value is None or not math.isfinite(value):
        return None
    return round(float(value), digits)


def _channel_labels(channels):
    if channels == 1:
        return ['Mono']
    if channels == 2:
        return ['L', 'R']
    return [f'Kênh {index + 1}' for index in range(channels)]


def _measure_loudness(path, rate):
    args = [
        *_FFMPEG_INPUT_BASE, '-v', 'info', '-nostats',
        '-i', str(path), '-map', '0:a:0', '-vn', '-sn', '-dn',
    ]
    if rate:
        args += ['-ar', str(rate)]
    args += ['-filter_threads', '1', '-af', 'ebur128=peak=true', '-f', 'null', '-']
    try:
        result = subprocess.run(args, capture_output=True, timeout=1800, check=False)
    except (OSError, subprocess.SubprocessError) as exc:
        return {'available': False, 'error': f'Không chạy được FFmpeg ebur128: {exc}'}
    stderr = result.stderr.decode('utf-8', 'replace')
    if result.returncode != 0 and 'Summary:' not in stderr:
        return {'available': False, 'error': 'FFmpeg ebur128 không đo được độ to.'}

    def summary_number(pattern):
        match = re.search(pattern, summary)
        if not match:
            return None
        try:
            value = float(match.group(1))
        except ValueError:
            return None
        return value if math.isfinite(value) else None

    summary = stderr.rsplit('Summary:', 1)[-1] if 'Summary:' in stderr else ''
    integrated = summary_number(r'I:\s*(-?[0-9.]+)\s*LUFS')
    lra = summary_number(r'LRA:\s*(-?[0-9.]+)\s*LU')
    true_peak = summary_number(r'Peak:\s*(-?[0-9.]+)\s*dBFS')

    frame_re = re.compile(
        r't:\s*([0-9.]+).*?M:\s*(-?[0-9.]+)\s+S:\s*(-?[0-9.]+).*?FTPK:\s*(-?[0-9.]+)'
    )
    momentary_max = momentary_time = None
    short_max = short_time = None
    frame_peak_max = frame_peak_time = None
    for line in stderr.splitlines():
        if 'Parsed_ebur128' not in line:
            continue
        match = frame_re.search(line)
        if not match:
            continue
        try:
            t, m_val, s_val, ftpk = (float(match.group(i)) for i in range(1, 5))
        except ValueError:
            continue
        if m_val > -100 and (momentary_max is None or m_val > momentary_max):
            momentary_max, momentary_time = m_val, t
        if s_val > -100 and (short_max is None or s_val > short_max):
            short_max, short_time = s_val, t
        if frame_peak_max is None or ftpk > frame_peak_max:
            frame_peak_max, frame_peak_time = ftpk, t

    if true_peak is not None and frame_peak_max is not None and frame_peak_max > true_peak + 0.15:
        # Keep the accurate summary value; use the frame time only when comparable.
        frame_peak_time = None

    return {
        'available': all(value is not None for value in (integrated, lra, true_peak)),
        'integrated_lufs': _round(integrated, 2),
        'lra_lu': _round(lra, 2),
        'true_peak_dbtp': _round(true_peak, 2),
        'true_peak_time': _round(frame_peak_time, 2) if frame_peak_time is not None else None,
        'momentary_max_lufs': _round(momentary_max, 2),
        'momentary_max_time': _round(momentary_time, 2),
        'short_term_max_lufs': _round(short_max, 2),
        'short_term_max_time': _round(short_time, 2),
        'method': 'FFmpeg ebur128=peak=true (EBU R128 / ITU-R BS.1770) trên PCM gốc.',
    }


def _band_db(psd, freqs, total_power, low, high):
    if total_power <= 0:
        return None
    mask = (freqs >= low) & (freqs < high)
    power = float(psd[mask].sum())
    if power <= 0:
        return None
    return round(10.0 * math.log10(max(power / total_power, 1e-12)), 1)


def _analyze_stream(path, specs):
    channels = int(specs.get('channels') or 0)
    source_rate = int(specs.get('sample_rate') or 0)
    if channels < 1 or source_rate < 1:
        raise ValueError('Không đọc được thông số kênh hoặc sample rate.')
    codec = str(specs.get('codec') or '').lower()
    is_dsd = codec.startswith('dsd') or path.suffix.lower() in ('.dsf', '.dff')
    rate = 192000 if is_dsd else source_rate
    resize_args = ['-ar', str(rate)] if is_dsd else []
    bit_depth = specs.get('bit_depth')
    floating = str(specs.get('sample_format') or '').startswith(('flt', 'dbl'))
    duration_hint = specs.get('duration')
    duration_hint = float(duration_hint) if duration_hint and math.isfinite(float(duration_hint)) else None

    cmd = [
        *_FFMPEG_INPUT_BASE, '-v', 'error', '-i', str(path),
        '-map', '0:a:0', '-vn', '-sn', '-dn', *resize_args,
        '-c:a', 'pcm_f64le', '-f', 'f64le', 'pipe:1',
    ]
    proc = subprocess.Popen(
        cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        env={**os.environ, 'LC_ALL': 'C'},
    )
    frame_width = channels * 8
    window = np.hanning(FFT_SIZE)
    freqs = np.fft.rfftfreq(FFT_SIZE, 1.0 / rate)
    if duration_hint:
        expected_fft = max(1, int(duration_hint * rate) // FFT_SIZE)
    else:
        expected_fft = 1
    fft_stride = max(1, math.ceil(expected_fft / MAX_FFT_FRAMES))

    sums = np.zeros(channels, dtype=np.float64)
    squares = np.zeros(channels, dtype=np.float64)
    peaks = np.zeros(channels, dtype=np.float64)
    peak_frames = np.zeros(channels, dtype=np.int64)
    runs = np.zeros(channels, dtype=np.int64)
    last_rail = np.zeros(channels, dtype=bool)
    longest_runs = np.zeros(channels, dtype=np.int64)
    full_scale = 0
    over_full_scale = 0
    block_square = np.zeros(channels, dtype=np.float64)
    block_count = 0
    dr_blocks = []
    total_frames = 0
    pending = b''
    first_active = None
    last_active = None
    silent_run_start = None
    silent_runs = []
    wave_buckets = np.zeros(WAVEFORM_BUCKETS, dtype=np.float64)
    psd_sum = np.zeros(FFT_SIZE // 2 + 1, dtype=np.float64)
    fft_frame_count = 0
    fft_seen_blocks = 0
    fft_left = np.empty((0, channels), dtype=np.float64)

    if floating:
        rail_threshold = 1.0
    elif bit_depth and int(bit_depth) <= 32:
        rail_threshold = 1.0 - 2.0 ** (-(int(bit_depth) - 1))
    else:
        rail_threshold = 1.0

    def process(x):
        nonlocal sums, squares, peaks, peak_frames, runs, last_rail, longest_runs
        nonlocal full_scale, over_full_scale, block_square, block_count, total_frames
        nonlocal first_active, last_active, silent_run_start, wave_buckets
        nonlocal psd_sum, fft_frame_count, fft_seen_blocks, fft_left

        frame0 = total_frames
        n = len(x)
        total_frames += n
        sums += x.sum(axis=0)
        squares += np.einsum('ij,ij->j', x, x)
        absx = np.abs(x)
        chunk_peaks = absx.max(axis=0)
        for ch in range(channels):
            if chunk_peaks[ch] > peaks[ch]:
                idx = int(absx[:, ch].argmax())
                peaks[ch] = float(absx[idx, ch])
                peak_frames[ch] = frame0 + idx

        rails = absx >= rail_threshold
        full_scale += int(rails.sum())
        if floating:
            over_full_scale += int(np.count_nonzero(absx > 1.0))
        for ch in range(channels):
            r = rails[:, ch]
            if not r.any():
                runs[ch] = 0
                last_rail[ch] = False
                continue
            boundaries = np.r_[0, np.flatnonzero(r[1:] != r[:-1]) + 1, n]
            for left, right in zip(boundaries[:-1], boundaries[1:]):
                if r[left]:
                    extra = int(runs[ch]) if left == 0 and last_rail[ch] else 0
                    runs[ch] = right - left + extra
                    if runs[ch] > longest_runs[ch]:
                        longest_runs[ch] = runs[ch]
                else:
                    runs[ch] = 0
                last_rail[ch] = bool(r[left])

        frame_peaks = absx.max(axis=1)
        active = frame_peaks >= SILENCE_THRESHOLD
        if active.any():
            active_idx = np.flatnonzero(active)
            if first_active is None:
                first_active = frame0 + int(active_idx[0])
            last_active = frame0 + int(active_idx[-1])
        silent_mask = ~active
        if silent_mask.any() or (silent_run_start is not None and not silent_mask[0]):
            boundaries = np.r_[0, np.flatnonzero(silent_mask[1:] != silent_mask[:-1]) + 1, n]
            for left, right in zip(boundaries[:-1], boundaries[1:]):
                if silent_mask[left]:
                    if silent_run_start is None:
                        silent_run_start = frame0 + int(left)
                elif silent_run_start is not None:
                    silent_runs.append((silent_run_start, frame0 + int(left)))
                    silent_run_start = None

        if duration_hint and duration_hint > 0:
            times = (frame0 + np.arange(n, dtype=np.float64)) / rate
            bucket_idx = np.clip(
                (times / duration_hint * WAVEFORM_BUCKETS).astype(np.int64),
                0, WAVEFORM_BUCKETS - 1,
            )
            np.maximum.at(wave_buckets, bucket_idx, frame_peaks)

        # Complete 3-second blocks, matching the quality engine's DR estimate.
        block_frames = int(round(rate * DR_BLOCK_SECONDS))
        offset = 0
        while offset < n:
            need = block_frames - block_count
            take = min(need, n - offset)
            part = x[offset:offset + take]
            block_square += np.einsum('ij,ij->j', part, part)
            block_count += take
            offset += take
            if block_count == block_frames:
                dr_blocks.append(np.sqrt(block_square / block_count))
                block_square = np.zeros(channels, dtype=np.float64)
                block_count = 0

        data = np.vstack((fft_left, x)) if len(fft_left) else x
        n_blocks = len(data) // FFT_SIZE
        if n_blocks:
            blocks = data[:n_blocks * FFT_SIZE].reshape(n_blocks, FFT_SIZE, channels)
            selected = [
                idx for idx in range(n_blocks)
                if (fft_seen_blocks + idx) % fft_stride == 0
                and fft_frame_count + idx < MAX_FFT_FRAMES
            ]
            if selected:
                transformed = np.fft.rfft(blocks[selected] * window[None, :, None], axis=1)
                psd_sum += (transformed.real ** 2 + transformed.imag ** 2).sum(axis=(0, 2))
                fft_frame_count += len(selected)
            fft_seen_blocks += n_blocks
            fft_left = data[n_blocks * FFT_SIZE:]
        else:
            fft_left = data

    stderr = b''
    try:
        while True:
            raw = proc.stdout.read(262144)
            if not raw:
                break
            pending += raw
            usable = (len(pending) // frame_width) * frame_width
            if not usable:
                continue
            chunk = pending[:usable]
            pending = pending[usable:]
            samples = np.frombuffer(chunk, dtype='<f8').reshape(-1, channels)
            process(samples.astype(np.float64, copy=False))
        stderr = proc.stderr.read()
        return_code = proc.wait(timeout=30)
    except Exception:
        try:
            proc.kill()
        except OSError:
            pass
        try:
            proc.wait(timeout=5)
        except Exception:
            pass
        raise
    finally:
        try:
            proc.stdout.close()
            proc.stderr.close()
        except OSError:
            pass

    if return_code != 0 and total_frames == 0:
        detail = stderr.decode('utf-8', 'replace').strip().splitlines()
        raise ValueError(detail[-1] if detail else 'FFmpeg không giải mã được âm thanh.')
    if total_frames == 0:
        raise ValueError('Không giải mã được mẫu âm thanh từ tệp.')
    if silent_run_start is not None:
        silent_runs.append((silent_run_start, total_frames))

    rms_linear = np.sqrt(squares / total_frames)
    rms_overall_linear = float(np.sqrt(np.mean(squares) / total_frames))
    rms_db = [_db_float(value) for value in rms_linear]
    peak_db = [_db_float(value) for value in peaks]
    dc_per_channel = sums / total_frames
    dc_percent = [round(float(value) * 100.0, 6) for value in dc_per_channel]
    dc_max = max(dc_percent, key=abs) if dc_percent else None
    overall_peak = float(peaks.max()) if channels else 0.0
    overall_peak_db = _db_float(overall_peak)
    rms_overall_db = _db_float(rms_overall_linear)
    crest_overall = (
        round(overall_peak_db - rms_overall_db, 2)
        if overall_peak_db is not None and rms_overall_db is not None else None
    )
    crest_per_channel = [
        round(p - r, 2) if p is not None and r is not None else None
        for p, r in zip(peak_db, rms_db)
    ]
    peak_times = [round(float(frame) / rate, 3) for frame in peak_frames]
    overall_peak_channel = int(np.argmax(peaks)) if channels else 0
    peak_time = peak_times[overall_peak_channel] if peak_times else None

    dr_per_channel = [None] * channels
    dr_overall = None
    if dr_blocks:
        blocks = np.array(dr_blocks, dtype=np.float64)
        count = max(1, math.ceil(len(blocks) * 0.2))
        loud_rms = np.sqrt(np.mean(np.sort(blocks ** 2, axis=0)[-count:], axis=0))
        for ch in range(channels):
            if loud_rms[ch] > 0 and peaks[ch] > 0:
                dr_per_channel[ch] = round(20.0 * math.log10(peaks[ch] / loud_rms[ch]), 2)
        valid_dr = [value for value in dr_per_channel if value is not None]
        dr_overall = round(float(np.mean(valid_dr)), 2) if valid_dr else None

    total_power = float(psd_sum[freqs >= 20].sum())
    bands = {
        'sub_bass_db': _band_db(psd_sum, freqs, total_power, 20, 60),
        'bass_db': _band_db(psd_sum, freqs, total_power, 60, 250),
        'mid_db': _band_db(psd_sum, freqs, total_power, 250, 2000),
        'treble_db': _band_db(psd_sum, freqs, total_power, 2000, 20000),
        'ultrasonic_db': _band_db(psd_sum, freqs, total_power, 20000, rate / 2 + 1),
    }

    if first_active is None:
        intro_seconds = outro_seconds = None
        internal_regions = []
    else:
        intro_seconds = round(first_active / rate, 2)
        outro_seconds = round((total_frames - 1 - last_active) / rate, 2)
        internal_regions = []
        for start, end in silent_runs:
            duration = (end - start) / rate
            if start > first_active and end <= last_active and duration >= MIN_INTERNAL_SILENCE_SECONDS:
                internal_regions.append({
                    'start': round(start / rate, 2),
                    'end': round(end / rate, 2),
                    'duration': round(duration, 2),
                })

    if wave_buckets.max() > 0:
        waveform = [round(float(value / wave_buckets.max()), 3) for value in wave_buckets]
    else:
        waveform = [0.0] * WAVEFORM_BUCKETS

    clipping_detected = over_full_scale > 0 or int(longest_runs.max(initial=0)) >= CLIPPING_RUN
    labels = _channel_labels(channels)
    channels_detail = []
    for index, label in enumerate(labels):
        channels_detail.append({
            'index': index,
            'label': label,
            'peak_dbfs': peak_db[index],
            'peak_time': peak_times[index],
            'rms_dbfs': rms_db[index],
            'crest_db': crest_per_channel[index],
            'dr': dr_per_channel[index],
        })

    return {
        'available': True,
        'sample_rate': rate,
        'source_sample_rate': source_rate,
        'channels': channels,
        'bit_depth': bit_depth,
        'floating_point': floating,
        'duration': round(total_frames / rate, 3),
        'peak_dbfs': overall_peak_db,
        'peak_time': peak_time,
        'dc_offset_percent': round(dc_max, 6) if dc_max is not None else None,
        'dc_offset_per_channel_percent': dc_percent,
        'rms_dbfs': rms_overall_db,
        'rms_dbfs_per_channel': rms_db,
        'crest_factor_db': crest_overall,
        'crest_factor_db_per_channel': crest_per_channel,
        'dynamic_range': dr_overall,
        'dynamic_range_per_channel': dr_per_channel,
        'dr_method': 'Peak trừ RMS của các block 3 giây to nhất (20%) theo kênh; DR ước lượng, không phải chứng nhận TT DR.',
        'bands': bands,
        'channels_detail': channels_detail,
        'clipping': {
            'detected': clipping_detected,
            'full_scale_samples': int(full_scale),
            'over_full_scale_samples': int(over_full_scale),
            'longest_run': int(longest_runs.max(initial=0)),
        },
        'silence': {
            'intro_seconds': intro_seconds,
            'outro_seconds': outro_seconds,
            'internal_regions': internal_regions,
        },
        'waveform': waveform,
    }


def analyze_audio_detailed(filepath):
    """Compute detailed technical metrics for one audio file."""
    path = Path(filepath)
    if not path.is_file():
        raise ValueError('Tệp âm thanh không tồn tại.')
    try:
        specs = probe(path)
    except ToolError as exc:
        raise ValueError(f'FFprobe không đọc được tệp: {exc}') from exc
    metrics = _analyze_stream(path, specs)
    loudness = _measure_loudness(path, metrics['sample_rate'] if str(specs.get('codec') or '').lower().startswith('dsd') else None)
    integrated = loudness.get('integrated_lufs')
    true_peak = loudness.get('true_peak_dbtp')
    if true_peak is None:
        true_peak = metrics.get('peak_dbfs')
    plr = (
        round(true_peak - integrated, 2)
        if true_peak is not None and integrated is not None else None
    )
    suggested_gain = round(-18.0 - integrated, 2) if integrated is not None else None
    after_suggested = (
        round(true_peak + suggested_gain, 2)
        if true_peak is not None and suggested_gain is not None else None
    )
    headroom = round(-1.0 - true_peak, 2) if true_peak is not None else None
    loudness_out = {
        'available': bool(loudness.get('available')),
        'integrated_lufs': integrated,
        'lra_lu': loudness.get('lra_lu'),
        'plr_db': plr,
        'momentary_max_lufs': loudness.get('momentary_max_lufs'),
        'momentary_max_time': loudness.get('momentary_max_time'),
        'short_term_max_lufs': loudness.get('short_term_max_lufs'),
        'short_term_max_time': loudness.get('short_term_max_time'),
        'method': loudness.get('method'),
    }
    if loudness.get('error'):
        loudness_out['error'] = loudness['error']
    metrics['true_peak_dbtp'] = true_peak
    metrics['true_peak_time'] = loudness.get('true_peak_time')
    metrics['loudness'] = loudness_out
    metrics['gain'] = {
        'target_lufs': -18.0,
        'peak_ceiling_dbtp': -1.0,
        'suggested_track_gain_db': suggested_gain,
        'album_gain_db': None,
        'after_suggested_gain_dbtp': after_suggested,
        'after_album_gain_dbtp': None,
        'headroom_db': headroom,
    }
    metrics['method'] = (
        'Giải mã PCM gốc bằng FFmpeg cho peak/RMS/DC/DR/cân bằng phổ/khoảng lặng; '
        'EBU R128 cho LUFS/LRA/true peak/PLR.'
    )
    return metrics
