"""Album-centric metadata organization.

Albums are grouped by ALBUMARTIST (falling back to a shared artist when all
tracks agree, otherwise Various Artists) so a collaboration album is never
scattered across per-track artist folders.  Destination layout:

    <AlbumArtist>/<Album>/<Track> - <Title>.<ext>

Files are only moved after preview/confirmation; every move is journaled for
rollback.
"""
from collections import Counter
from html import unescape
import os
from pathlib import Path
import re
from string import Formatter
import unicodedata

import mutagen

from core.paths import vault_folder, vault_path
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
    track_raw = _tag(audio, 'tracknumber')
    track, _, inline_total = track_raw.partition('/')
    track_total = _tag(audio, 'tracktotal') or _tag(audio, 'totaltracks') or inline_total
    disc = _tag(audio, 'discnumber').split('/')[0]
    date = _tag(audio, 'date') or _tag(audio, 'year')
    year = date[:4] if len(date) >= 4 and date[:4].isdigit() else ''
    return {
        'title': title,
        'artist': artist,
        'albumartist': albumartist,
        'album': album,
        'track': track.strip(),
        'track_total': track_total.strip(),
        'disc': disc,
        'year': year,
    }


_CREDIT_SPLIT_RE = re.compile(
    r'\s*(?:,|;|/|&|\+|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*', re.IGNORECASE)
_GENERIC_CREDITS = {'various artists', 'various', 'unknown artist', 'unknown', 'none'}


def _clean_text(value):
    return ' '.join(unicodedata.normalize('NFKC', unescape(str(value or ''))).split())


def _fold_text(value):
    text = unicodedata.normalize('NFKC', _clean_text(value))
    text = text.replace('đ', 'd').replace('Đ', 'D')
    text = ''.join(ch for ch in unicodedata.normalize('NFD', text)
                   if unicodedata.category(ch) != 'Mn')
    return ' '.join(text.split()).casefold()


def _artist_key(value):
    folded = re.sub(r'[^\w\s-]', ' ', _fold_text(value))
    return ' '.join(folded.split()).strip(' -')


def _credit_tokens(value):
    folded = _fold_text(value)
    tokens = set()
    for part in _CREDIT_SPLIT_RE.split(folded):
        token = _artist_key(part)
        if token and token not in _GENERIC_CREDITS:
            tokens.add(token)
    return tokens


def _preferred_display(values):
    cleaned = [name for name in (_clean_text(value) for value in values) if name]
    if not cleaned:
        return ''
    counts = Counter(cleaned)
    return sorted(counts, key=lambda name: (-counts[name], _fold_text(name), name))[0]


def _album_key(item):
    # Year tags are often missing/inconsistent between tracks of one album;
    # keying on the album name keeps a collaboration album together.
    album = _clean_text(item.get('album'))
    if not album:
        return None
    return album.casefold()


def _track_total_set(group_items):
    totals = set()
    for item in group_items:
        value = str(item.get('track_total') or '').strip()
        if value.isdigit() and int(value) > 0:
            totals.add(int(value))
    return totals


def _year_set(group_items):
    return {str(item.get('year') or '')[:4] for item in group_items
            if str(item.get('year') or '')[:4].isdigit()}


def _track_positions(group_items):
    positions = set()
    for item in group_items:
        track = str(item.get('track') or '').split('/')[0].strip()
        if not track.isdigit() or int(track) <= 0:
            continue
        disc = str(item.get('disc') or '').split('/')[0].strip()
        disc_number = int(disc) if disc.isdigit() and int(disc) > 0 else 1
        positions.add((disc_number, int(track)))
    return positions


def _clusters_mergeable(cluster_a, cluster_b, items):
    group_a = [items[i] for i in cluster_a['indices']]
    group_b = [items[i] for i in cluster_b['indices']]
    years_a, years_b = _year_set(group_a), _year_set(group_b)
    if years_a and years_b and years_a.isdisjoint(years_b):
        return False
    totals_a, totals_b = _track_total_set(group_a), _track_total_set(group_b)
    if totals_a and totals_b and totals_a.isdisjoint(totals_b):
        return False
    if _track_positions(group_a) & _track_positions(group_b):
        return False
    if cluster_a['tokens'] & cluster_b['tokens']:
        return True
    # Unrelated credit lists can still describe one compilation/collab release
    # when release-level tags agree and track positions do not collide.
    return bool((years_a & years_b) or (totals_a & totals_b))


def _merged_album_artist(clusters, component_indices, items):
    common = set.intersection(*(cluster['tokens'] for cluster in clusters)) if clusters else set()
    if common:
        exact = [(len(cluster['indices']), cluster['display']) for cluster in clusters
                 if cluster['tokens'] == common]
        if exact:
            exact.sort(key=lambda pair: (-pair[0], _fold_text(pair[1]), pair[1]))
            return exact[0][1]
    total = len(component_indices)
    best_name = ''
    best_support = 0
    for cluster in clusters:
        support = 0
        for index in component_indices:
            item = items[index]
            explicit = _artist_key(item.get('albumartist'))
            if explicit:
                if explicit == cluster['key']:
                    support += 1
            elif (_artist_key(item.get('artist')) == cluster['key']
                  or (_credit_tokens(item.get('artist')) & cluster['tokens'])):
                support += 1
        if support > best_support:
            best_support = support
            best_name = cluster['display']
    if best_support * 2 > total:
        return best_name
    return 'Various Artists'


def _resolve_album_artists(items):
    """Return one stable album artist per item (list aligned with items).

    Tracks sharing an album title are kept in one album when their release
    metadata agrees: one explicit ALBUMARTIST wins, credit-list variants that
    share an artist collapse to that primary artist, and collab/compilation
    credits with compatible year/total-tracks and non-overlapping track numbers
    collapse to Various Artists.  Truly distinct releases that reuse a title
    (conflicting track totals/years or overlapping track numbers) stay apart.
    """
    resolved = [item.get('albumartist') or item.get('artist') or '' for item in items]
    groups = {}
    for index, item in enumerate(items):
        key = _album_key(item)
        if key is not None:
            groups.setdefault(key, []).append(index)
    for indices in groups.values():
        group_items = [items[i] for i in indices]
        explicit_indices = [i for i in indices if _artist_key(items[i].get('albumartist'))]
        if not explicit_indices:
            shared = _shared_artist(group_items)
            for i in indices:
                resolved[i] = shared
            continue

        clusters = {}
        for i in explicit_indices:
            raw = _clean_text(items[i].get('albumartist'))
            key = _artist_key(raw)
            cluster = clusters.setdefault(
                key, {'key': key, 'values': [], 'indices': [], 'tokens': set()})
            cluster['values'].append(raw)
            cluster['indices'].append(i)
            cluster['tokens'].update(_credit_tokens(raw))
        cluster_list = []
        for cluster in clusters.values():
            cluster['display'] = _preferred_display(cluster.pop('values'))
            cluster_list.append(cluster)

        parent = list(range(len(cluster_list)))

        def find(value):
            while parent[value] != value:
                parent[value] = parent[parent[value]]
                value = parent[value]
            return value

        def union(left, right):
            root_left, root_right = find(left), find(right)
            if root_left != root_right:
                parent[root_right] = root_left

        for left in range(len(cluster_list)):
            for right in range(left + 1, len(cluster_list)):
                if _clusters_mergeable(cluster_list[left], cluster_list[right], items):
                    union(left, right)
        components = {}
        for index, cluster in enumerate(cluster_list):
            components.setdefault(find(index), []).append(cluster)

        component_displays = []
        for component in components.values():
            component_indices = [i for cluster in component for i in cluster['indices']]
            if len(component) == 1:
                display = component[0]['display']
            else:
                display = _merged_album_artist(component, component_indices, items)
            component_displays.append((component, display))
            for i in component_indices:
                resolved[i] = display

        missing = [i for i in indices if not _artist_key(items[i].get('albumartist'))]
        if not missing:
            continue
        if len(component_displays) == 1:
            display = component_displays[0][1]
            for i in missing:
                resolved[i] = display
            continue
        for i in missing:
            item = items[i]
            artist_key = _artist_key(item.get('artist'))
            artist_tokens = _credit_tokens(item.get('artist'))
            matches = []
            for component, display in component_displays:
                keys = {cluster['key'] for cluster in component}
                tokens = set().union(*(cluster['tokens'] for cluster in component))
                if artist_key in keys or (artist_tokens & tokens):
                    matches.append(display)
            if len(set(matches)) == 1:
                resolved[i] = matches[0]
            else:
                resolved[i] = _clean_text(item.get('artist')) or _shared_artist(group_items) or ''
    return resolved


def _shared_artist(group_items):
    distinct = {}
    for item in group_items:
        display = _clean_text(item.get('artist'))
        key = _artist_key(display)
        if key:
            distinct.setdefault(key, []).append(display)
    if len(distinct) == 1:
        return _preferred_display(next(iter(distinct.values())))
    if len(distinct) > 1:
        return 'Various Artists'
    return ''


def metadata_plan(root, folder='', filename_format=DEFAULT_FILENAME_FORMAT):
    fields = validate_filename_format(filename_format)
    root = Path(root).resolve()
    source = vault_folder(root, folder)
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
                    'track': '', 'track_total': '', 'disc': '', 'year': '',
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
