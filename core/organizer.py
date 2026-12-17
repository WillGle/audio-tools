"""Album-centric metadata organization.

Albums are grouped by ALBUMARTIST (falling back to a shared artist when all
tracks agree, otherwise Various Artists) so a collaboration album is never
scattered across per-track artist folders.  Destination layout:

    <AlbumArtist>/<Album>/<Track> - <Title>.<ext>

Files are only moved after preview/confirmation; every move is journaled for
rollback.
"""
from collections import Counter
import os
from pathlib import Path
from string import Formatter

import mutagen

from core.paths import vault_path
from core.vault_tiering import AUDIO_EXTENSIONS, clean_name

ROLLBACK_NAME = '.metadata_organize_rollback.json'
DEFAULT_FILENAME_FORMAT = '{track} - {title}'
IGNORED_DIRS = {'_Duplicates_Archive', '_Vault_3_Tier_Symlinks'}


def validate_filename_format(pattern):
    if not pattern.strip() or len(pattern) > 240 or any(c in pattern for c in '/\\\x00'):
        raise ValueError('Mẫu tên phải có 1–240 ký tự, không chứa dấu / hoặc \\.')
    fields = []
    try:
        for _, field, spec, conversion in Formatter().parse(pattern):
            if field is not None:
                if field not in {'track', 'title', 'artist', 'album', 'disc'} or spec or conversion:
                    raise ValueError()
                fields.append(field)
    except ValueError:
        raise ValueError('Chỉ hỗ trợ {track}, {title}, {artist}, {album}, {disc}; không dùng định dạng bổ sung.')
    if 'title' not in fields:
        raise ValueError('Mẫu tên cần có {title} để giữ tên bài hát.')
    return fields


def file_stamp(path):
    stat = path.stat()
    return [stat.st_size, stat.st_mtime_ns, stat.st_ino]


def _tag(audio, key):
    try:
        values = audio.get(key, [])
    except Exception:
        return ''
    if not values:
        return ''
    return str(values[0]).strip()


def _read_metadata(path):
    audio = mutagen.File(path, easy=True)
    if audio is None:
        raise ValueError('Không đọc được metadata định dạng này')
    title = _tag(audio, 'title')
    artist = _tag(audio, 'artist')
    albumartist = _tag(audio, 'albumartist')
    album = _tag(audio, 'album')
    track = _tag(audio, 'tracknumber').split('/')[0]
    disc = _tag(audio, 'discnumber').split('/')[0]
    date = _tag(audio, 'date') or _tag(audio, 'year')
    year = date[:4] if len(date) >= 4 and date[:4].isdigit() else ''
    return {
        'title': title,
        'artist': artist,
        'albumartist': albumartist,
        'album': album,
        'track': track,
        'disc': disc,
        'year': year,
    }


def _album_key(item):
    # Year tags are often missing/inconsistent between tracks of one album;
    # keying on the album name keeps a collaboration album together.
    album = ' '.join(item['album'].split())
    if not album:
        return None
    return album.casefold()


def _resolve_album_artists(items):
    """Return one stable album artist per item (list aligned with items).

    Explicit ALBUMARTIST always wins.  Without it: one shared artist stays
    that artist; several artists make the album a Various Artists release
    instead of splitting it per track artist.  When an album title is reused
    by different explicit album artists they stay separate releases.
    """
    resolved = [item.get('albumartist') or item.get('artist') or '' for item in items]
    groups = {}
    for index, item in enumerate(items):
        key = _album_key(item)
        if key is not None:
            groups.setdefault(key, []).append(index)
    for indices in groups.values():
        group_items = [items[i] for i in indices]
        explicit = Counter(item['albumartist'] for item in group_items if item['albumartist'])
        if len(explicit) == 1:
            album_artist = next(iter(explicit))
            for i in indices:
                resolved[i] = album_artist
            continue
        if len(explicit) > 1:
            # Distinct explicit album artists: keep each release separate.
            fallback = _shared_artist(group_items)
            for i in indices:
                item = items[i]
                resolved[i] = item['albumartist'] or (item['artist'] if _shared_artist(group_items) else fallback)
            continue
        resolved_artist = _shared_artist(group_items)
        for i in indices:
            resolved[i] = resolved_artist
    return resolved


def _shared_artist(group_items):
    distinct = {}
    for item in group_items:
        if item['artist']:
            distinct.setdefault(item['artist'].casefold(), item['artist'])
    if len(distinct) == 1:
        return next(iter(distinct.values()))
    if len(distinct) > 1:
        return 'Various Artists'
    return ''


def metadata_plan(root, folder='', filename_format=DEFAULT_FILENAME_FORMAT):
    fields = validate_filename_format(filename_format)
    root = Path(root).resolve()
    source = vault_path(root, folder) if folder.strip() not in ('', '.') else root
    if not source.is_dir():
        raise ValueError('Không tìm thấy thư mục trong kho nhạc')

    raw_items = []
    for directory, dirs, files in os.walk(source, followlinks=False):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.') and
                         d not in IGNORED_DIRS and not (Path(directory) / d).is_symlink())
        for name in sorted(files):
            path = Path(directory) / name
            if path.suffix.lower() not in AUDIO_EXTENSIONS or path.is_symlink():
                continue
            item = {'original_path': str(path.relative_to(root)), 'dest_path': None,
                    'artist': '', 'album_artist': '', 'album': '', 'title': '',
                    'track': '', 'disc': '', 'year': '',
                    'status': 'REVIEW', 'reason': ''}
            try:
                vault_path(root, path)
                item['stamp'] = file_stamp(path)
                item.update(_read_metadata(path))
            except Exception as exc:
                item.update(status='REVIEW', reason=f'Không đọc được metadata: {exc}')
            raw_items.append(item)

    album_artists = _resolve_album_artists(raw_items)
    for index, item in enumerate(raw_items):
        if item.get('reason') and not item.get('title'):
            # Metadata read failure stays REVIEW with its own reason.
            continue
        try:
            title, artist, album = item['title'], item['artist'], item['album']
            if not title or title.lower() in {'unknown', 'untitled', 'no title'}:
                item['reason'] = 'Thiếu tên bài trong tag; giữ nguyên để kiểm tra.'
                item['album_artist'] = item['albumartist'] or artist or 'Unknown Artist'
                continue
            key = _album_key(item)
            if key is not None and album_artists[index]:
                album_artist = album_artists[index]
            else:
                album_artist = item['albumartist'] or artist
            if not album_artist or album_artist.lower() in {'unknown', 'none'}:
                if not artist and not item['albumartist']:
                    item['reason'] = 'Thiếu nghệ sĩ trong tag; giữ nguyên để kiểm tra.'
                    item['album_artist'] = 'Unknown Artist'
                    continue
                album_artist = album_artist or 'Unknown Artist'
            item['album_artist'] = album_artist

            track = item['track']
            disc = item['disc']
            number = f'{int(track):02d}' if track.isdigit() and int(track) > 0 else ''
            disc_number = f'{int(disc):02d}' if disc.isdigit() and int(disc) > 0 else ''
            filename = filename_format.format(
                track=number, title=clean_name(title),
                artist=clean_name(artist), album=clean_name(album) if album else '',
                disc=disc_number)
            filename = clean_name(filename).strip(' .-_')
            if disc_number and int(disc_number) > 1 and 'disc' not in fields:
                filename = f'D{disc_number} - {filename}'
            if len((filename + Path(item['original_path']).suffix).encode('utf-8')) > 255:
                raise ValueError('Tên đề xuất dài quá 255 byte; hãy rút gọn mẫu hoặc metadata.')
            album_folder = clean_name(album) if album else 'Singles'
            destination = root / clean_name(album_artist) / album_folder / (filename + Path(item['original_path']).suffix)
            destination = vault_path(root, destination)
            item['dest_path'] = str(destination.relative_to(root))
            item['status'] = 'UNCHANGED' if destination == root / item['original_path'] else 'READY'
            notes = ['Album gom theo album artist.'] if key is not None and album_artists[index] == album_artist else []
            if not item['albumartist'] and album_artists[index] == 'Various Artists':
                notes.append('Album nhiều nghệ sĩ, không có ALBUMARTIST: gom vào Various Artists.')
            item['reason'] = 'Đã đúng vị trí.' if item['status'] == 'UNCHANGED' else (
                ' '.join(notes) or 'Đổi tên và sắp xếp từ tag.')
            if not album:
                item['reason'] += ' Thiếu album: dùng nhóm Singles.'
        except Exception as exc:
            item.update(status='REVIEW', reason=f'Không lập được đường dẫn: {exc}')
            item['dest_path'] = None

    plan = {'folder': str(source.relative_to(root)) if source != root else '',
            'filename_format': filename_format, 'layout': 'AlbumArtist/Album/Track - Title',
            'items': raw_items, 'total': len(raw_items)}
    refresh_plan(root, plan)
    return plan


def refresh_plan(root, plan):
    """Recheck both sides of a conflict after a proposed filename is edited."""
    destinations = Counter(item['dest_path'].casefold() for item in plan['items'] if item['dest_path'])
    for item in plan['items']:
        if not item['dest_path'] or item['status'] == 'REVIEW':
            continue
        destination = vault_path(root, item['dest_path'])
        unchanged = item['dest_path'] == item['original_path']
        item.update(status='UNCHANGED' if unchanged else 'READY',
                    reason='Đã đúng vị trí.' if unchanged
                    else 'Tên đề xuất đã sửa thủ công.' if item.get('filename_edited')
                    else 'Đổi tên và sắp xếp từ tag.')
        if not item.get('album'):
            item['reason'] += ' Thiếu album: dùng nhóm Singles.'
        if not unchanged and (destination.exists() or destination.is_symlink()):
            item.update(status='CONFLICT', reason='Đích đã tồn tại; bỏ qua, không ghi đè.')
        elif not unchanged and destinations[item['dest_path'].casefold()] > 1:
            item.update(status='CONFLICT', reason='Nhiều tệp cùng đường dẫn đích; cần chọn bản giữ lại.')
    counts = Counter(item['status'] for item in plan['items'])
    plan['counts'] = {key: counts[key] for key in ('READY', 'REVIEW', 'CONFLICT', 'UNCHANGED')}


def edit_proposed_filename(root, plan, original_path, filename):
    item = next((item for item in plan['items'] if item['original_path'] == original_path), None)
    if not item or not item['dest_path'] or item['status'] == 'REVIEW':
        raise ValueError('Bài này chưa có đường dẫn đề xuất hợp lệ; cần kiểm tra metadata.')
    filename = filename.strip()
    if not filename or filename in {'.', '..'} or filename.endswith('.') or any(
            ord(c) < 32 or c in '/\\:*?"<>|' for c in filename):
        raise ValueError('Tên file không được rỗng hoặc chứa ký tự đường dẫn / \\ : * ? " < > | hay ký tự điều khiển.')
    if len(filename.encode('utf-8')) > 255:
        raise ValueError('Tên file dài quá 255 byte; hãy rút gọn.')
    suffix = Path(original_path).suffix
    if Path(filename).suffix != suffix or not filename[:-len(suffix)].strip(' .'):
        raise ValueError(f'Giữ nguyên đuôi file {suffix} và nhập tên bài phía trước.')
    if file_stamp(vault_path(root, original_path)) != item['stamp']:
        raise ValueError('Tệp nguồn đã thay đổi; hãy tạo bản xem trước mới.')
    destination = vault_path(root, Path(item['dest_path']).parent / filename)
    item.update(dest_path=str(destination.relative_to(Path(root).resolve())), filename_edited=True)
    refresh_plan(root, plan)
