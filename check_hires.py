#!/usr/bin/env python3
"""CLI kiểm tra chất lượng âm thanh (kể cả nghi fake Hi-Res / upscale).

Cách dùng:
    python3 check_hires.py "tên_bài_hát.flac"
    python3 check_hires.py ./thu_muc_nhac/
"""
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from core.audio_scoring import analyze

AUDIO_EXTENSIONS = {'.flac', '.wav', '.dsf', '.dff', '.m4a', '.mp3', '.ape',
                    '.ogg', '.opus', '.wma', '.aac', '.aif', '.aiff', '.wv'}


def print_help():
    print("""
Kiểm tra chất lượng âm thanh — phát hiện nghi fake Hi-Res / upscale
Cách sử dụng:
  python3 check_hires.py <file_hoặc_thư_mục> [FAST|BALANCED|DEEP]
""")


def check_single_file(filepath: Path, mode='BALANCED'):
    if not filepath.is_file():
        return
    print(f"\nFile: {filepath.name}")
    try:
        res = analyze(str(filepath), mode=mode)
        specs = res['claims']['container_assertions']
        codec = (specs.get('codec') or filepath.suffix.lstrip('.')).upper()
        sr = specs.get('sample_rate')
        bits = specs.get('bit_depth')
        quality = res['quality']
        score = f"{res['score']}/100" if res['score'] is not None else 'N/A'
        cov = res['coverage'] if res['coverage'] is not None else 0
        print(f"  Thông số: {codec} | {bits or '—'}-bit / {(sr / 1000):g} kHz" if sr else f"  Thông số: {codec}")
        print(f"  Kết luận: {quality['label']} ({quality['code']}, tin cậy {quality['confidence']})")
        print(f"  Điểm / Coverage: {score} / {cov:.1%}")
        print(f"  Chi tiết: {quality['summary']}")
        for item in quality.get('evidence') or []:
            print(f"    - {item}")
    except Exception as exc:
        print(f"  Lỗi phân tích: {exc}")


def main():
    if len(sys.argv) < 2:
        print_help()
        sys.exit(0)
    target = Path(sys.argv[1])
    mode = sys.argv[2].upper() if len(sys.argv) > 2 else 'BALANCED'
    if mode not in ('FAST', 'BALANCED', 'DEEP'):
        print('Chế độ phải là FAST, BALANCED hoặc DEEP')
        sys.exit(2)
    if not target.exists():
        print(f"Lỗi: Không tìm thấy '{target}'")
        sys.exit(1)
    if target.is_file():
        check_single_file(target, mode)
    elif target.is_dir():
        files = sorted(f for f in target.rglob('*')
                       if f.is_file() and f.suffix.lower() in AUDIO_EXTENSIONS)
        print(f"Tìm thấy {len(files)} tệp trong '{target.name}'.")
        for path in files:
            check_single_file(path, mode)


if __name__ == '__main__':
    main()
