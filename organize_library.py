#!/usr/bin/env python3
"""CLI sắp xếp kho nhạc theo album artist.

Cấu trúc đích: <AlbumArtist>/<Album>/<Track> - <Title>.<ext>
Album nhiều ca sĩ hợp tác được gom theo ALBUMARTIST (hoặc Various Artists)
thay vì tách theo từng nghệ sĩ của bài hát.

Cách dùng:
  python organize_library.py [--dry-run|--execute|--rollback] [thu_muc_kho]
"""
import sys
from pathlib import Path

from core.organizer import DEFAULT_FILENAME_FORMAT, ROLLBACK_NAME, metadata_plan
from core.vault_tiering import execute_tiering, rollback_vault_tiering


def main():
    mode = '--dry-run'
    target_dir = None
    filename_format = DEFAULT_FILENAME_FORMAT
    args = iter(sys.argv[1:])
    for arg in args:
        if arg in ('--execute', '-e'):
            mode = '--execute'
        elif arg == '--rollback':
            mode = '--rollback'
        elif arg in ('--dry-run', '-d'):
            mode = '--dry-run'
        elif arg == '--format':
            filename_format = next(args, filename_format)
        elif not arg.startswith('-'):
            target_dir = Path(arg).resolve()

    script_dir = Path(__file__).resolve().parent
    if target_dir:
        root = target_dir
    elif script_dir.name in ('tools', 'scripts', 'app'):
        root = script_dir.parent
    else:
        root = Path.cwd().resolve()

    if mode == '--rollback':
        result = rollback_vault_tiering(root, rollback_name=ROLLBACK_NAME)
        print(result['message'])
        return 0 if result['success'] else 1

    plan = metadata_plan(root, '', filename_format)
    counts = plan['counts']
    albums = sorted({(item.get('album_artist') or '?', item.get('album') or 'Singles')
                     for item in plan['items'] if item.get('dest_path')})
    print(f"Kho nhạc: {root}")
    print(f"Cấu trúc:  {plan['layout']}  ({plan['total']} tệp, {len(albums)} album)")
    print(f"Trạng thái: READY={counts['READY']} UNCHANGED={counts['UNCHANGED']} "
          f"REVIEW={counts['REVIEW']} CONFLICT={counts['CONFLICT']}")
    for item in plan['items']:
        if item['status'] in ('READY', 'CONFLICT'):
            print(f"  [{item['status']}] {item['original_path']} -> {item['dest_path']}")

    if mode == '--execute':
        ready = [item for item in plan['items'] if item['status'] == 'READY']
        result = execute_tiering(
            root,
            [{'original_path': item['original_path'], 'dest_path': item['dest_path']} for item in ready],
            mode='move', rollback_name=ROLLBACK_NAME)
        print(result['message'])
        for error in result['errors']:
            print(error, file=sys.stderr)
        return 0 if result['success'] else 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
