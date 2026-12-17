"""Quality-based comparison and cleanup for organizer destination conflicts.

The organizer plan flags a CONFLICT when a proposed destination already exists
or when several files propose the same destination.  This module gathers the
real files involved, compares their current Audio Tools quality results, and
offers a deterministic recommendation: keep the better-quality copy and remove
the weaker copies into the reversible duplicate archive.
"""
from collections import Counter
from pathlib import Path

from core.organizer import _read_metadata
from core.paths import vault_path
from core.vault_tiering import AUDIO_EXTENSIONS


def _safe_file(root, relative):
    try:
        raw = root / str(relative)
        if raw.is_symlink():
            return None
        path = vault_path(root, relative)
        if path != raw or not path.is_file() or path.suffix.lower() not in AUDIO_EXTENSIONS:
            return None
        return path
    except (ValueError, OSError):
        return None


def _plan_item_meta(item):
    return {
        'title': item.get('title') or '',
        'artist': item.get('artist') or '',
        'album': item.get('album') or '',
        'track': item.get('track') or '',
    }


def _destination_meta(path, relative):
    try:
        meta = _read_metadata(path)
    except Exception:
        meta = {}
    return {
        'title': meta.get('title') or Path(relative).stem,
        'artist': meta.get('artist') or '',
        'album': meta.get('album') or '',
        'track': meta.get('track') or '',
    }


def _conflict_items(plan):
    grouped = {}
    for item in plan.get('items') or []:
        if item.get('status') != 'CONFLICT' or not item.get('dest_path'):
            continue
        grouped.setdefault(item['dest_path'], []).append(item)
    return dict(sorted(grouped.items()))


def conflict_file_groups(root, plan):
    """Return conflict destinations with their existing files and roles."""
    root = Path(root).resolve()
    result = []
    for dest_rel, items in _conflict_items(plan).items():
        entries = {}

        def add(relative, role, meta=None):
            if relative in entries:
                if role not in entries[relative]['roles']:
                    entries[relative]['roles'].append(role)
                return
            path = _safe_file(root, relative)
            if path is None:
                return
            stat = path.stat()
            info = meta if meta is not None else _destination_meta(path, relative)
            entries[relative] = {
                'path': relative,
                'filename': path.name,
                'roles': [role],
                'title': info.get('title') or '',
                'artist': info.get('artist') or '',
                'album': info.get('album') or '',
                'track': info.get('track') or '',
                'size_bytes': stat.st_size,
                'mtime_ns': stat.st_mtime_ns,
            }

        if _safe_file(root, dest_rel) is not None:
            add(dest_rel, 'destination')
        for item in items:
            add(item['original_path'], 'source', _plan_item_meta(item))
        if len(entries) >= 2:
            result.append({
                'dest_path': dest_rel,
                'destination_exists': any('destination' in entry['roles'] for entry in entries.values()),
                'files': list(entries.values()),
            })
    return result


def conflict_file_paths(root, plan):
    paths = []
    for group in conflict_file_groups(root, plan):
        for entry in group['files']:
            if entry['path'] not in paths:
                paths.append(entry['path'])
    return paths


def normalize_quality(result):
    if not result:
        return None
    quality = result.get('quality') or {}
    if not quality:
        return None
    claims = (result.get('claims') or {}).get('container_assertions') or {}
    return {
        'code': quality.get('code') or '',
        'group': quality.get('group') or '',
        'label': quality.get('label') or '',
        'tone': quality.get('tone') or 'muted',
        'summary': quality.get('summary') or '',
        'confidence': quality.get('confidence') or 'LOW',
        'score': result.get('score'),
        'verdict': result.get('verdict') or '',
        'mode': result.get('mode') or '',
        'preliminary': bool(result.get('preliminary')),
        'critical_failure': bool(result.get('critical_failure')),
        'codec': claims.get('codec') or '',
        'container': claims.get('container') or '',
        'sample_rate': claims.get('sample_rate'),
        'bit_depth': claims.get('bit_depth'),
        'duration': claims.get('duration'),
    }


def quality_tier(quality):
    if not quality or quality.get('preliminary'):
        return None
    group = str(quality.get('group') or '').lower()
    code = str(quality.get('code') or '')
    if quality.get('critical_failure') or code == 'INTEGRITY_FAIL' or group == 'corrupt':
        return 0
    if group == 'lossy':
        return 1
    if code in ('UNKNOWN', 'INSUFFICIENT_EVIDENCE', 'PRELIMINARY') or group == 'review':
        return 2
    if group == 'fake':
        return 3
    if group == 'lossless':
        return 4
    if group == 'hires':
        return 5 if code == 'HIRES_OK' else 4
    return 2


def quality_rank(quality, size_bytes=0):
    """Return a comparable quality key, or None when a current result is missing."""
    tier = quality_tier(quality)
    if tier is None:
        return None
    score = float(quality['score']) if quality.get('score') is not None else -1.0
    sample_rate = int(quality.get('sample_rate') or 0)
    bit_depth = int(quality.get('bit_depth') or 0)
    duration = quality.get('duration')
    size = size_bytes or quality.get('size_bytes') or 0
    if tier == 1:
        bitrate = 0
        if duration and size:
            kbps = (float(size) * 8 / float(duration)) / 1000.0
            bitrate = int(round(kbps / 8.0) * 8)
        return (tier, bitrate, score, sample_rate, bit_depth, 0)
    return (tier, score, sample_rate, bit_depth, 0, 0)


def _score_text(quality):
    score = quality.get('score') if quality else None
    if isinstance(score, (int, float)):
        return f'điểm {score:g}'
    return 'chưa có điểm'


def _recommend(entries):
    if len(entries) < 2:
        return 'unchecked', None, [], 'Không đủ tệp để so sánh chất lượng.'
    missing = [entry for entry in entries if not entry.get('has_current_quality')]
    if missing:
        names = ', '.join(entry['filename'] for entry in missing)
        return ('unchecked', None, [],
                f'Chưa có kết quả chất lượng hiện tại cho: {names}. Hãy chạy Quick check chất lượng.')
    ranked = sorted(
        entries,
        key=lambda entry: quality_rank(entry['quality'], entry['size_bytes']) or (0, 0, 0, 0, 0, 0),
        reverse=True,
    )
    best, second = ranked[0], ranked[1]
    best_rank = quality_rank(best['quality'], best['size_bytes'])
    second_rank = quality_rank(second['quality'], second['size_bytes'])
    if best_rank == second_rank:
        return 'tie', None, [], 'Chất lượng tương đương nhau; cần chọn bản giữ thủ công.'
    best_tier = best_rank[0]
    if best_tier in (0, 2):
        return ('review', None, [],
                f'Bản tốt hơn vẫn chưa đủ chắc chắn ({best["quality"].get("label")}); nên kiểm tra thủ công.')
    remove = [entry['path'] for entry in entries if entry['path'] != best['path']]
    remove_summary = '; '.join(
        f'{entry["filename"]} ({entry["quality"].get("label")}, {_score_text(entry["quality"])})'
        for entry in entries if entry['path'] != best['path']
    )
    reason = (f'Nên giữ {best["filename"]} ({best["quality"].get("label")}, {_score_text(best["quality"])}) '
              f'và xóa {len(remove)} bản kém hơn: {remove_summary}.')
    return 'ready', best['path'], remove, reason


def evaluate_conflicts(root, plan, get_result):
    root = Path(root).resolve()
    groups = []
    all_paths = []
    for raw_group in conflict_file_groups(root, plan):
        entries = []
        for entry in raw_group['files']:
            try:
                result = get_result(entry['path'])
            except (ValueError, OSError, FileNotFoundError):
                result = None
            quality = normalize_quality(result)
            if quality is not None:
                quality['size_bytes'] = entry['size_bytes']
            ready = bool(quality and quality_tier(quality) is not None)
            entries.append({**entry, 'quality': quality, 'has_current_quality': ready})
            if entry['path'] not in all_paths:
                all_paths.append(entry['path'])
        status, keep_path, remove_paths, reason = _recommend(entries)
        groups.append({
            'dest_path': raw_group['dest_path'],
            'destination_exists': raw_group['destination_exists'],
            'files': entries,
            'status': status,
            'keep_path': keep_path,
            'remove_paths': remove_paths,
            'reason': reason,
        })
    status_counts = Counter(group['status'] for group in groups)
    return {
        'groups': groups,
        'files': all_paths,
        'counts': {
            'groups': len(groups),
            'files': len(all_paths),
            'ready': status_counts.get('ready', 0),
            'tie': status_counts.get('tie', 0),
            'review': status_counts.get('review', 0),
            'unchecked': status_counts.get('unchecked', 0),
        },
    }


def resolve_plan_conflicts(root, plan, get_result, archive_fn, dest_path=None):
    root = Path(root).resolve()
    evaluation = evaluate_conflicts(root, plan, get_result)
    groups = evaluation['groups']
    if dest_path:
        targets = [group for group in groups if group['dest_path'] == dest_path]
        if not targets:
            raise ValueError('Nhóm trùng đích đã thay đổi; hãy tạo lại bản xem trước.')
        group = targets[0]
        if group['status'] != 'ready' or not group.get('remove_paths'):
            messages = {
                'unchecked': 'Chưa quick check chất lượng cho nhóm này.',
                'tie': 'Chất lượng tương đương; không tự động xóa.',
                'review': 'Bản tốt hơn chưa đủ chắc chắn; hãy kiểm tra thủ công.',
            }
            raise ValueError(messages.get(group['status'], group.get('reason') or 'Không thể xóa theo chất lượng.'))
        selected = [group]
    else:
        selected = [group for group in groups if group['status'] == 'ready' and group.get('remove_paths')]
    keep_paths = {group['keep_path'] for group in selected if group.get('keep_path')}
    remove_paths, skipped = [], []
    for group in selected:
        removals = [path for path in group['remove_paths'] if path not in keep_paths]
        if len(removals) != len(group['remove_paths']):
            skipped.append({
                'dest_path': group['dest_path'],
                'reason': 'Đường dẫn giữ/xóa trùng giữa các nhóm; hãy xử lý từng nhóm.',
            })
            continue
        remove_paths.extend(removals)
    unique = list(dict.fromkeys(remove_paths))
    if not unique:
        if dest_path:
            raise ValueError('Không có tệp nào cần xóa.')
        return {
            'success': True,
            'archived_count': 0,
            'archived': [],
            'errors': [],
            'skipped': skipped,
            'removed_empty_folders': 0,
            'message': 'Không có nhóm trùng đích nào đủ điều kiện xóa theo chất lượng.',
        }
    result = archive_fn(root, unique)
    archived_count = result.get('archived_count', 0)
    errors = result.get('errors', [])
    message = f'Đã xóa khỏi thư viện {archived_count} bản chất lượng kém hơn (lưu trữ an toàn, có thể hoàn tác).'
    if errors:
        message += f' {len(errors)} lỗi.'
    return {
        'success': bool(result.get('success')) and archived_count > 0,
        'archived_count': archived_count,
        'archived': result.get('archived', []),
        'errors': errors,
        'skipped': skipped,
        'removed_empty_folders': result.get('removed_empty_folders', 0),
        'message': message,
    }
