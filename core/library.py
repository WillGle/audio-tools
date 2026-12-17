"""Fast album-centric library snapshot built from file tags.

Reads metadata with mutagen (no per-file ffprobe) so the library UI can open
quickly.  Quality results come from the persistent analysis service and are
only attached while they still match the current file and engine.
"""
import hashlib
import os
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import mutagen

from core.audio_scoring import engine_signature, load_config
from core.audio_scoring.classify import LOSSY_CODECS
from core.audio_scoring.tools import is_lossless
from core.organizer import _album_key, _resolve_album_artists
from core.vault_tiering import AUDIO_EXTENSIONS

IGNORED_DIRS = {
    '.git', '.agents', '.gemini', 'brain', 'scratch', 'tools', 'scripts',
    'cache', '_Duplicates_Archive', '_Vault_3_Tier_Symlinks',
}
CODEC_BY_EXT = {
    '.flac': 'flac', '.mp3': 'mp3', '.m4a': '', '.aac': 'aac', '.wav': 'pcm',
    '.aif': 'pcm', '.aiff': 'pcm', '.ape': 'ape', '.ogg': 'vorbis', '.opus': 'opus',
    '.wma': 'wmav2', '.dsf': 'dsd', '.dff': 'dsd', '.wv': 'wavpack',
}


def _tag(audio, key):
    try:
        values = audio.get(key, [])
    except Exception:
        return ''
    return str(values[0]).strip() if values else ''


def _read_file(path, root):
    stat = path.stat()
    ext = path.suffix.lower()
    item = {
        'path': str(path.relative_to(root)), 'filename': path.name,
        'title': '', 'artist': '', 'albumartist': '', 'album': '',
        'has_title_tag': False, 'has_artist_tag': False,
        'track': '', 'disc': '', 'year': '',
        'duration': None, 'codec': CODEC_BY_EXT.get(ext, ext.lstrip('.')),
        'sample_rate': None, 'bit_depth': None, 'channels': None,
        'size_bytes': stat.st_size, 'mtime_ns': stat.st_mtime_ns, 'ctime_ns': stat.st_ctime_ns,
    }
    try:
        audio = mutagen.File(path, easy=True)
        if audio is not None:
            title_tag = _tag(audio, 'title')
            artist_tag = _tag(audio, 'artist')
            albumartist_tag = _tag(audio, 'albumartist')
            item.update({
                'title': title_tag,
                'artist': artist_tag,
                'albumartist': albumartist_tag,
                'album': _tag(audio, 'album'),
                'has_title_tag': bool(title_tag),
                'has_artist_tag': bool(artist_tag or albumartist_tag),
                'track': _tag(audio, 'tracknumber').split('/')[0],
                'disc': _tag(audio, 'discnumber').split('/')[0],
            })
            date = _tag(audio, 'date') or _tag(audio, 'year')
            item['year'] = date[:4] if len(date) >= 4 and date[:4].isdigit() else ''
            info = getattr(audio, 'info', None)
            if info is not None:
                sr = getattr(info, 'sample_rate', None)
                bits = getattr(info, 'bits_per_sample', None)
                channels = getattr(info, 'channels', None)
                length = getattr(info, 'length', None)
                item['sample_rate'] = int(sr) if sr else None
                item['bit_depth'] = int(bits) if bits else None
                item['channels'] = int(channels) if channels else None
                item['duration'] = round(float(length), 2) if length else None
                codec = getattr(info, 'codec', None)
                if codec:
                    codec = str(codec).lower()
                    if codec.startswith('mp4a.'):
                        codec = 'aac'
                    item['codec'] = codec
                if ext == '.m4a':
                    item['codec'] = item['codec'] or 'aac'
                if ext in ('.dsf', '.dff'):
                    item['codec'] = 'dsd'
        elif ext in ('.m4a',):
            item['codec'] = 'aac'
    except Exception:
        pass

    if not item['title']:
        item['title'] = path.stem
    if not item['artist']:
        item['artist'] = item['albumartist'] or 'Unknown Artist'
    codec = (item['codec'] or '').lower()
    if codec.startswith('dsd') or ext in ('.dsf', '.dff'):
        item['format_class'] = 'dsd'
    elif is_lossless(codec):
        bits, sr = item['bit_depth'] or 0, item['sample_rate'] or 0
        item['format_class'] = 'hires' if (bits > 16 or sr > 48000) else 'lossless'
    elif codec in LOSSY_CODECS:
        item['format_class'] = 'lossy'
    else:
        item['format_class'] = 'unknown'
    return item


def _format_label(item):
    codec = (item.get('codec') or '?').upper()
    if item.get('format_class') == 'dsd':
        rate = item.get('sample_rate')
        return f"DSD{' ' + str(rate/2822400) + 'x' if rate else ''}"
    parts = [codec]
    if item.get('bit_depth'):
        parts.append(f"{item['bit_depth']}bit")
    if item.get('sample_rate'):
        sr = item['sample_rate']
        parts.append(f"{sr/1000:g}kHz")
    return ' / '.join(parts)


def _current_result(result, track_path, root):
    if not result:
        return None
    try:
        stat = (root / track_path).stat()
    except OSError:
        return None
    expected = {'size_bytes': stat.st_size, 'mtime_ns': stat.st_mtime_ns, 'ctime_ns': stat.st_ctime_ns}
    if result.get('file_stat') != expected:
        return None
    if result.get('engine_signature') != engine_signature():
        return None
    if result.get('rule_version') != load_config()['version']:
        return None
    return result


def scan_library(root, analysis_results=None):
    root = Path(root).resolve()
    analysis_results = analysis_results or {}
    raw = []
    for directory, dirs, files in os.walk(root, followlinks=False):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.') and d not in IGNORED_DIRS
                         and not (Path(directory) / d).is_symlink())
        for name in sorted(files):
            path = Path(directory) / name
            if path.suffix.lower() not in AUDIO_EXTENSIONS or path.is_symlink():
                continue
            try:
                resolved = path.resolve()
                if not resolved.is_relative_to(root) or not resolved.is_file():
                    continue
                raw.append(_read_file(resolved, root))
            except OSError:
                continue

    album_artists = _resolve_album_artists(raw)
    tracks = []
    albums = {}
    for index, item in enumerate(raw):
        album = item['album'].strip()
        key = _album_key(item)
        if album:
            album_artist = (album_artists[index] or item['albumartist'] or item['artist']
                            or 'Unknown Artist')
            album_id = hashlib.sha1(f'{album_artist.casefold()}\x00{album.casefold()}'.encode('utf-8')).hexdigest()[:12]
        elif item.get('has_title_tag') and item.get('has_artist_tag'):
            album = 'Singles'
            album_artist = album_artists[index] or item['albumartist'] or item['artist'] or 'Unknown Artist'
            album_id = hashlib.sha1(f'{album_artist.casefold()}\x00{album.casefold()}'.encode('utf-8')).hexdigest()[:12]
        else:
            # Keep metadata-less files out of fake Unknown Artist/Singles albums.
            album = ''
            album_artist = item['albumartist'] or item['artist'] or 'Unknown Artist'
            album_id = None
        result = _current_result(analysis_results.get(item['path']), item['path'], root)
        quality = result.get('quality') if result else None
        track = {
            **{k: item[k] for k in (
                'path', 'filename', 'title', 'artist', 'album', 'year', 'track', 'disc',
                'duration', 'codec', 'sample_rate', 'bit_depth', 'channels', 'size_bytes',
                'mtime_ns', 'ctime_ns', 'format_class')},
            'album_artist': album_artist, 'album_id': album_id,
            'has_title_tag': bool(item.get('has_title_tag')),
            'has_artist_tag': bool(item.get('has_artist_tag')),
            'format_label': _format_label(item),
            'quality': quality,
            'score': result.get('score') if result else None,
            'analyzed': bool(result),
        }
        tracks.append(track)
        if album_id is None:
            continue
        entry = albums.setdefault(album_id, {
            'id': album_id, 'album': album, 'album_artist': album_artist,
            'year': item['year'], 'track_paths': [], 'format_classes': Counter(),
            'quality_groups': Counter(),
        })
        entry['track_paths'].append(track['path'])
        if not entry.get('year') and item['year']:
            entry['year'] = item['year']
        entry['format_classes'][track['format_class']] += 1
        entry['quality_groups'][(quality or {}).get('group', 'unchecked')] += 1

    def track_sort_key(track):
        disc = int(track['disc']) if str(track.get('disc', '')).isdigit() else 0
        num = int(track['track']) if str(track.get('track', '')).isdigit() else 0
        return (disc, num, track['filename'].casefold(), track['path'].casefold())

    tracks.sort(key=track_sort_key)
    by_album = {}
    for track in tracks:
        by_album.setdefault(track['album_id'], []).append(track)
    album_list = []
    for album in albums.values():
        album_tracks = by_album.get(album['id'], [])
        album['track_count'] = len(album_tracks)
        album['duration'] = round(sum(t.get('duration') or 0 for t in album_tracks), 2)
        album['size_bytes'] = sum(t['size_bytes'] for t in album_tracks)
        album['format_classes'] = dict(album['format_classes'])
        album['quality_groups'] = dict(album['quality_groups'])
        album['cover_track'] = None
        for path in album['track_paths']:
            parent = (root / path).parent
            if any((parent / name).is_file() for name in (
                    'cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.jpeg',
                    'folder.png', 'front.jpg', 'front.jpeg', 'front.png', 'AlbumArt.jpg')):
                album['cover_track'] = path
                break
        album_list.append(album)
    album_list.sort(key=lambda a: (a['album_artist'].casefold(), a.get('year') or '', a['album'].casefold()))

    groups = Counter()
    format_counts = Counter()
    for track in tracks:
        groups[(track['quality'] or {}).get('group', 'unchecked')] += 1
        format_counts[track['format_class']] += 1
    return {
        'root': str(root),
        'generated_at': datetime.now(timezone.utc).isoformat(),
        'tracks': tracks,
        'albums': album_list,
        'stats': {
            'total_tracks': len(tracks),
            'total_albums': len(album_list),
            'total_bytes': sum(t['size_bytes'] for t in tracks),
            'quality': {key: groups[key] for key in (
                'hires', 'fake', 'lossless', 'lossy', 'review', 'corrupt', 'unchecked')},
            'formats': dict(format_counts),
        },
    }
