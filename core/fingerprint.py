import os
import shutil
import subprocess
import json
from pathlib import Path
from typing import Dict, Any, Optional, List


def get_fpcalc_path() -> Optional[str]:
    """Tìm đường dẫn thực thi của công cụ fpcalc (Chromaprint)."""
    p = shutil.which('fpcalc')
    if p:
        return p
    # Common user-profile locations when launched outside an interactive shell.
    nix_candidates = [
        '/run/current-system/sw/bin/fpcalc',
        str(Path.home() / '.nix-profile' / 'bin' / 'fpcalc'),
        str(Path.home() / '.local' / 'bin' / 'fpcalc'),
        '/usr/local/bin/fpcalc',
        '/nix/store/3ixi5f34xanddj5qf2wzc5ibxhzpv3rw-chromaprint-1.6.0/bin/fpcalc',
    ]
    for cand in nix_candidates:
        if os.path.exists(cand):
            return cand
    return None


def _run_fpcalc(filepath: str, raw: bool) -> Dict[str, Any]:
    p = Path(filepath)
    if not p.is_file():
        return {'error': f'Tệp không tồn tại: {filepath}'}

    fpcalc_bin = get_fpcalc_path()
    if not fpcalc_bin:
        return {'error': 'Không tìm thấy tiện ích fpcalc trên hệ thống'}

    cmd = [fpcalc_bin, '-json']
    if raw:
        cmd.append('-raw')
    cmd.append(str(p))
    try:
        flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0) if os.name == 'nt' else 0
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=30,
                             creationflags=flags)
        if res.returncode != 0:
            return {'error': f'fpcalc lỗi: {res.stderr.strip()}'}
        data = json.loads(res.stdout)
        duration = float(data['duration']) if data.get('duration') is not None else None
        fingerprint = data.get('fingerprint')
        return {'duration': duration, 'fingerprint': fingerprint, 'data': data}
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        return {'error': f'Lỗi trích xuất fingerprint: {exc}'}


def get_audio_fingerprint(filepath: str) -> Dict[str, Any]:
    """
    Trích xuất dấu vân tay âm học (Acoustic Fingerprint) bằng Chromaprint/fpcalc.
    Cho phép nhận diện bài hát độc lập hoàn toàn với metadata hoặc tên file.
    """
    result = _run_fpcalc(filepath, raw=True)
    if result.get('error'):
        return {'error': result['error']}
    fp_val = result.get('fingerprint', [])
    raw_ints = fp_val if isinstance(fp_val, list) else []
    return {
        'duration': result.get('duration'),
        'raw_ints': raw_ints,
        'is_available': bool(raw_ints),
        'sample_count': len(raw_ints),
    }


def get_compact_fingerprint(filepath: str) -> Dict[str, Any]:
    """Trả về fingerprint dạng chuỗi nén của fpcalc để tra AcoustID."""
    result = _run_fpcalc(filepath, raw=False)
    if result.get('error'):
        return {'error': result['error']}
    fingerprint = result.get('fingerprint')
    text = fingerprint if isinstance(fingerprint, str) else ''
    return {
        'duration': result.get('duration'),
        'fingerprint': text,
        'is_available': bool(text),
    }


def compare_fingerprints(fp1_raw: List[int], fp2_raw: List[int], max_shift: int = 15) -> float:
    """
    So sánh độ tương đồng âm thanh (Acoustic Match %) giữa 2 vân tay Chromaprint.
    Hỗ trợ căn chỉnh độ lệch pha/khoảng lặng mở đầu (lead-in shift alignment).
    Trả về tỷ lệ % khớp (0.0% đến 100.0%).
    Nếu match > 80%: Hai tệp chính là cùng một bản ghi âm (dù khác bitrate/format).
    """
    if not fp1_raw or not fp2_raw:
        return 0.0

    best_match = 0.0
    max_len = 350

    for shift in range(-max_shift, max_shift + 1):
        if shift >= 0:
            sub1 = fp1_raw[shift:]
            sub2 = fp2_raw
        else:
            sub1 = fp1_raw
            sub2 = fp2_raw[-shift:]
        l = min(len(sub1), len(sub2), max_len)
        if l < 20:
            continue
        diff_bits = sum((sub1[i] ^ sub2[i]).bit_count() for i in range(l))
        match_pct = (1.0 - (diff_bits / (l * 32))) * 100.0
        if match_pct > best_match:
            best_match = match_pct

    return round(max(0.0, min(100.0, best_match)), 1)


def compare_audio_files(path1: str, path2: str) -> float:
    """So sánh trực tiếp 2 tệp âm thanh xem có phải là bản ghi âm trùng lặp không."""
    fp1 = get_audio_fingerprint(path1)
    fp2 = get_audio_fingerprint(path2)
    raw1 = fp1.get('raw_ints', [])
    raw2 = fp2.get('raw_ints', [])
    return compare_fingerprints(raw1, raw2)
