"""Song identification from audio fingerprints (local index + optional AcoustID).

Uses Chromaprint through fpcalc. Nothing is uploaded unless the user configures
an AcoustID client key; only the fingerprint and duration are sent, never audio.
"""
from contextlib import closing
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request

import mutagen

from core.fingerprint import (
    compare_fingerprints,
    get_audio_fingerprint,
    get_compact_fingerprint,
    get_fpcalc_path,
)
from core.paths import vault_path
from core.vault_tiering import AUDIO_EXTENSIONS

IGNORED_DIRS = {
    '.git', '.agents', '.gemini', 'brain', 'scratch', 'tools', 'scripts',
    'cache', '_Duplicates_Archive', '_Vault_3_Tier_Symlinks',
}
RECOGNITION_FIELDS = (
    'title', 'artist', 'albumartist', 'album', 'track', 'disc',
    'year', 'genre', 'composer',
)
ACOUSTID_LOOKUP_URL = 'https://api.acoustid.org/v2/lookup'
LOCAL_MATCH_THRESHOLD = 70.0
LOCAL_STRONG_MATCH = 90.0
ONLINE_MATCH_THRESHOLD = 0.5
DEFAULT_RECOGNITION_SETTINGS = {
    'enabled': True,
    'auto_index': True,
    'online_lookup': True,
    'auto_recognize': True,
}


def _config_file(cache_dir):
    return Path(cache_dir) / 'recognition.json'


def _read_raw_config(cache_dir):
    try:
        data = json.loads(_config_file(cache_dir).read_text(encoding='utf-8'))
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    return {}


def read_recognition_config(cache_dir):
    raw = _read_raw_config(cache_dir)
    config = {'client_key': str(raw.get('client_key') or '').strip()}
    for key, default in DEFAULT_RECOGNITION_SETTINGS.items():
        value = raw.get(key)
        config[key] = value if isinstance(value, bool) else default
    return config


def _save_config(cache_dir, config):
    cache_path = Path(cache_dir)
    cache_path.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix='.recognition-', dir=cache_path)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as handle:
            json.dump(config, handle)
        try:
            os.chmod(temporary, 0o600)
        except OSError:
            pass
        os.replace(temporary, _config_file(cache_path))
    finally:
        Path(temporary).unlink(missing_ok=True)
    return config


def _validate_client_key(client_key):
    key = str(client_key or '').strip()
    if not key:
        raise ValueError('AcoustID client key không được để trống.')
    if len(key) > 120 or not re.fullmatch(r'[A-Za-z0-9_-]{4,120}', key):
        raise ValueError('AcoustID client key không hợp lệ (chỉ gồm chữ, số, _ hoặc -, 4–120 ký tự).')
    return key


def resolve_client_key(cache_dir):
    env_key = os.environ.get('ACOUSTID_CLIENT_KEY', '').strip()
    if env_key:
        return env_key
    return read_recognition_config(cache_dir).get('client_key', '').strip()


def public_recognition_config(cache_dir):
    config = read_recognition_config(cache_dir)
    saved = config['client_key']
    env_key = os.environ.get('ACOUSTID_CLIENT_KEY', '').strip()
    key = env_key or saved
    return {
        'online_configured': bool(key),
        'client_key_saved': bool(saved),
        'client_key_source': 'env' if env_key else ('settings' if saved else ''),
        'client_key_hint': key[-4:] if key else '',
        'enabled': config['enabled'],
        'auto_index': config['auto_index'],
        'online_lookup': config['online_lookup'],
        'auto_recognize': config['auto_recognize'],
    }


def write_recognition_config(cache_dir, client_key):
    config = read_recognition_config(cache_dir)
    config['client_key'] = _validate_client_key(client_key)
    _save_config(cache_dir, config)
    return public_recognition_config(cache_dir)


def update_recognition_config(cache_dir, **changes):
    config = read_recognition_config(cache_dir)
    if changes.get('client_key') is not None:
        config['client_key'] = _validate_client_key(changes['client_key'])
    for key in DEFAULT_RECOGNITION_SETTINGS:
        if key in changes and changes[key] is not None:
            config[key] = bool(changes[key])
    _save_config(cache_dir, config)
    return public_recognition_config(cache_dir)


def delete_recognition_config(cache_dir):
    config = read_recognition_config(cache_dir)
    config['client_key'] = ''
    if _config_file(cache_dir).exists():
        _save_config(cache_dir, config)
    return public_recognition_config(cache_dir)


def _first(audio, *keys):
    for key in keys:
        try:
            values = audio.get(key) or []
        except Exception:
            values = []
        if values:
            text = str(values[0]).strip()
            if text:
                return text
    return ''


def read_index_metadata(path):
    """Lightweight normalized tags used to fill the metadata editor."""
    fields = {field: '' for field in RECOGNITION_FIELDS}
    try:
        audio = mutagen.File(path, easy=True)
    except Exception:
        audio = None
    if audio is None:
        return fields
    fields['title'] = _first(audio, 'title')
    fields['artist'] = _first(audio, 'artist')
    fields['albumartist'] = _first(audio, 'albumartist', 'album artist')
    fields['album'] = _first(audio, 'album')
    fields['track'] = _first(audio, 'tracknumber')
    fields['disc'] = _first(audio, 'discnumber')
    date_value = _first(audio, 'date', 'year')
    if len(date_value) >= 4 and date_value[:4].isdigit():
        fields['year'] = date_value[:4]
    fields['genre'] = _first(audio, 'genre')
    fields['composer'] = _first(audio, 'composer')
    return fields


def _has_identity(meta):
    return bool(meta.get('title') or meta.get('artist'))


class RecognitionService:
    def __init__(self, root, cache_dir):
        self.root = Path(root).resolve()
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.db = self.cache_dir / 'fingerprints.sqlite'
        self._lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._cancel = threading.Event()
        self._thread = None
        self._pending_restart = None
        self._progress = self._empty_progress()
        with closing(self.connect()) as conn:
            conn.executescript('''
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS fingerprints (
                    filepath TEXT PRIMARY KEY,
                    size_bytes INTEGER NOT NULL,
                    mtime_ns INTEGER NOT NULL,
                    ctime_ns INTEGER NOT NULL,
                    duration REAL,
                    raw_ints TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS index_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT
                );
            ''')
            conn.commit()

    def connect(self):
        return sqlite3.connect(self.db, timeout=30)

    @staticmethod
    def _empty_progress():
        return {
            'running': False, 'force': False, 'total': 0, 'processed': 0,
            'indexed': 0, 'skipped': 0, 'failed': 0, 'error': None,
            'cancelled': False, 'started_at': None, 'finished_at': None,
        }

    def status(self):
        with self._state_lock:
            progress = dict(self._progress)
        progress['running'] = bool(progress.get('running'))
        with closing(self.connect()) as conn:
            indexed = conn.execute('SELECT COUNT(*) FROM fingerprints').fetchone()[0]
            last = conn.execute("SELECT value FROM index_meta WHERE key='last_indexed_at'").fetchone()
            total_meta = conn.execute("SELECT value FROM index_meta WHERE key='last_total'").fetchone()
        payload = {
            'fpcalc_available': bool(get_fpcalc_path()),
            'indexed_count': indexed,
            'last_indexed_at': last[0] if last else None,
            'last_total': int(total_meta[0]) if total_meta and str(total_meta[0]).isdigit() else None,
            'index': progress,
        }
        payload.update(public_recognition_config(self.cache_dir))
        return payload

    def _audio_files(self):
        root = self.root
        for directory, dirs, files in os.walk(root, followlinks=False):
            dirs[:] = sorted(
                d for d in dirs
                if not d.startswith('.') and d not in IGNORED_DIRS
                and not (Path(directory) / d).is_symlink()
            )
            for name in sorted(files):
                path = Path(directory) / name
                if path.suffix.lower() not in AUDIO_EXTENSIONS or path.is_symlink():
                    continue
                try:
                    resolved = path.resolve()
                    if not resolved.is_relative_to(root) or not resolved.is_file():
                        continue
                except OSError:
                    continue
                yield resolved, str(resolved.relative_to(root))

    def auto_index_if_enabled(self):
        config = read_recognition_config(self.cache_dir)
        if not config['enabled'] or not config['auto_index'] or not get_fpcalc_path():
            return self.status()
        return self.start_index(force=False)

    def stop_index(self):
        with self._lock:
            self._pending_restart = None
            self._cancel.set()
        return self.status()

    def _start_thread_locked(self, force=False):
        self._cancel.clear()
        with self._state_lock:
            self._progress = self._empty_progress()
            self._progress['force'] = bool(force)
            self._progress['running'] = True
            self._progress['started_at'] = datetime.now(timezone.utc).isoformat()
        self._thread = threading.Thread(
            target=self._run_index, args=(bool(force),),
            name='audio-fingerprint-index', daemon=True)
        self._thread.start()

    def _finish_index_thread(self):
        with self._lock:
            if self._thread is threading.current_thread():
                self._thread = None
            pending = self._pending_restart
            self._pending_restart = None
            if pending is not None:
                self._start_thread_locked(pending)

    def start_index(self, force=False):
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                if self._cancel.is_set():
                    # A stop was requested while the previous run is winding
                    # down; queue the restart instead of dropping it.
                    self._pending_restart = bool(force) or bool(self._pending_restart)
                return self.status()
            self._start_thread_locked(force)
        return self.status()

    def _set_progress(self, **values):
        with self._state_lock:
            self._progress.update(values)

    def _run_index(self, force):
        started = datetime.now(timezone.utc).isoformat()
        self._set_progress(running=True, cancelled=False, started_at=started,
                           finished_at=None, error=None)
        processed = indexed = skipped = failed = 0
        cancelled = False
        try:
            if not get_fpcalc_path():
                self._set_progress(
                    running=False, cancelled=False,
                    error='Không tìm thấy fpcalc (Chromaprint); không thể lập chỉ mục nhận diện.',
                    finished_at=datetime.now(timezone.utc).isoformat())
                return
            files = list(self._audio_files())
            total = len(files)
            self._set_progress(total=total)
            with closing(self.connect()) as conn:
                conn.execute("INSERT OR REPLACE INTO index_meta(key,value) VALUES('last_total',?)", (str(total),))
                existing = {
                    row[0]: tuple(row[1:])
                    for row in conn.execute('SELECT filepath, size_bytes, mtime_ns, ctime_ns FROM fingerprints')
                }
                pending = 0
                for full, rel in files:
                    if self._cancel.is_set():
                        cancelled = True
                        break
                    processed += 1
                    try:
                        stat = full.stat()
                        previous = existing.get(rel)
                        if not force and previous == (stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns):
                            skipped += 1
                        else:
                            meta = read_index_metadata(full)
                            if not _has_identity(meta):
                                skipped += 1
                                if previous is not None:
                                    conn.execute('DELETE FROM fingerprints WHERE filepath=?', (rel,))
                                    pending += 1
                            else:
                                fingerprint = get_audio_fingerprint(str(full))
                                raw = fingerprint.get('raw_ints') or []
                                if fingerprint.get('error') or not raw:
                                    failed += 1
                                else:
                                    conn.execute(
                                        '''INSERT INTO fingerprints
                                           (filepath, size_bytes, mtime_ns, ctime_ns, duration, raw_ints, updated_at)
                                           VALUES(?,?,?,?,?,?,?)
                                           ON CONFLICT(filepath) DO UPDATE SET
                                               size_bytes=excluded.size_bytes,
                                               mtime_ns=excluded.mtime_ns,
                                               ctime_ns=excluded.ctime_ns,
                                               duration=excluded.duration,
                                               raw_ints=excluded.raw_ints,
                                               updated_at=excluded.updated_at''',
                                        (rel, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns,
                                         fingerprint.get('duration'),
                                         json.dumps(raw, separators=(',', ':')),
                                         datetime.now(timezone.utc).isoformat()))
                                    indexed += 1
                                    pending += 1
                    except OSError:
                        failed += 1
                    if pending >= 10:
                        conn.commit()
                        pending = 0
                    if processed % 5 == 0 or processed == total:
                        self._set_progress(processed=processed, indexed=indexed,
                                           skipped=skipped, failed=failed)
                conn.commit()
                finished = datetime.now(timezone.utc).isoformat()
                if not cancelled:
                    conn.execute(
                        "INSERT OR REPLACE INTO index_meta(key,value) VALUES('last_indexed_at',?)",
                        (finished,))
                    conn.commit()
            self._set_progress(
                running=False, cancelled=cancelled, processed=processed,
                indexed=indexed, skipped=skipped, failed=failed, finished_at=finished)
        except Exception as exc:
            self._set_progress(
                running=False, cancelled=False, error=str(exc),
                finished_at=datetime.now(timezone.utc).isoformat())
        finally:
            self._finish_index_thread()

    def search_local(self, rel_query, query_raw, duration, limit=5):
        if not query_raw:
            return []
        rel_query = str(rel_query)
        with closing(self.connect()) as conn:
            if duration is not None:
                tolerance = max(8.0, float(duration) * 0.08)
                rows = conn.execute(
                    '''SELECT filepath, duration, raw_ints FROM fingerprints
                       WHERE duration IS NOT NULL AND ABS(duration - ?) <= ?
                       ORDER BY ABS(duration - ?) LIMIT 120''',
                    (duration, tolerance, duration)).fetchall()
            else:
                rows = conn.execute(
                    'SELECT filepath, duration, raw_ints FROM fingerprints LIMIT 120').fetchall()
        matches = []
        for rel, candidate_duration, raw_json in rows:
            if rel == rel_query:
                continue
            try:
                raw_ints = json.loads(raw_json)
            except (TypeError, ValueError):
                continue
            if not isinstance(raw_ints, list) or not raw_ints:
                continue
            score = compare_fingerprints(query_raw, raw_ints)
            if score < LOCAL_MATCH_THRESHOLD:
                continue
            try:
                candidate_path = vault_path(self.root, rel)
            except (ValueError, OSError):
                continue
            if not candidate_path.is_file():
                continue
            meta = read_index_metadata(candidate_path)
            if not _has_identity(meta):
                continue
            candidate = {
                'source': 'local',
                'match_pct': score,
                'filepath': rel,
                'duration': candidate_duration,
            }
            for field in RECOGNITION_FIELDS:
                candidate[field] = meta[field]
            if not candidate['albumartist']:
                candidate['albumartist'] = candidate['artist']
            matches.append(candidate)
        matches.sort(key=lambda item: (-item['match_pct'], item.get('filepath', '')))
        return matches[:limit]

    def lookup_acoustid(self, path, duration, client_key):
        compact = get_compact_fingerprint(str(path))
        if compact.get('error') or not compact.get('fingerprint'):
            return [], compact.get('error') or 'Không tạo được vân tay AcoustID'
        fp_duration = compact.get('duration') or duration or 0
        data = urllib.parse.urlencode({
            'client': client_key,
            'duration': str(int(round(float(fp_duration)))),
            'fingerprint': compact['fingerprint'],
            'meta': 'recordings releasegroups compress',
        }).encode('utf-8')
        request = urllib.request.Request(
            ACOUSTID_LOOKUP_URL, data=data, method='POST',
            headers={
                'User-Agent': 'AudioTools/2.0 (+https://github.com/WillGle/audio-tools)',
                'Content-Type': 'application/x-www-form-urlencoded',
            })
        try:
            with urllib.request.urlopen(request, timeout=12) as response:
                payload = json.loads(response.read().decode('utf-8'))
        except urllib.error.HTTPError as exc:
            return [], f'AcoustID trả về HTTP {exc.code}'
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            return [], f'Không gọi được AcoustID: {exc}'
        if not isinstance(payload, dict) or payload.get('status') != 'ok':
            message = payload.get('error', {}).get('message') if isinstance(payload, dict) and isinstance(payload.get('error'), dict) else None
            return [], message or 'AcoustID trả về trạng thái lỗi'
        candidates = []
        seen = set()
        results = payload.get('results') or []
        for result in sorted(results, key=lambda item: float(item.get('score') or 0), reverse=True)[:10]:
            score = round(float(result.get('score') or 0) * 100, 1)
            if score < 50:
                continue
            for recording in (result.get('recordings') or [])[:5]:
                title = str(recording.get('title') or '').strip()
                if not title:
                    continue
                artists = [
                    str(artist.get('name') or '').strip()
                    for artist in (recording.get('artists') or [])
                    if isinstance(artist, dict) and str(artist.get('name') or '').strip()
                ]
                artist = ', '.join(artists)
                album = ''
                year = ''
                for release_group in recording.get('releasegroups') or []:
                    if not isinstance(release_group, dict):
                        continue
                    rg_title = str(release_group.get('title') or '').strip()
                    if rg_title and not album:
                        album = rg_title
                    for date_key in ('first-release-date', 'date', 'year'):
                        date_value = str(release_group.get(date_key) or '')
                        if len(date_value) >= 4 and date_value[:4].isdigit():
                            if not year:
                                year = date_value[:4]
                            break
                    if album and year:
                        break
                dedupe_key = (title.casefold(), artist.casefold(), album.casefold())
                if dedupe_key in seen:
                    continue
                seen.add(dedupe_key)
                candidates.append({
                    'source': 'acoustid',
                    'match_pct': score,
                    'filepath': '',
                    'duration': recording.get('duration'),
                    'title': title,
                    'artist': artist,
                    'albumartist': artist,
                    'album': album,
                    'track': '',
                    'disc': '',
                    'year': year,
                    'genre': '',
                    'composer': '',
                    'acoustid_id': result.get('id') or '',
                    'recording_id': recording.get('id') or '',
                })
                if len(candidates) >= 5:
                    break
            if len(candidates) >= 5:
                break
        return candidates, None

    def recognize(self, rel, online=True):
        rel = str(rel)
        config = read_recognition_config(self.cache_dir)
        if not config['enabled']:
            raise RuntimeError('Nhận diện bài hát đang tắt trong Cài đặt.')
        path = vault_path(self.root, rel)
        if not path.is_file():
            raise FileNotFoundError('Không tìm thấy tệp âm thanh')
        fingerprint = get_audio_fingerprint(str(path))
        if fingerprint.get('error') or not fingerprint.get('raw_ints'):
            raise RuntimeError(
                fingerprint.get('error') or 'Không trích được vân tay âm thanh; hãy kiểm tra fpcalc/Chromaprint.')
        raw_ints = fingerprint['raw_ints']
        duration = fingerprint.get('duration')
        local = self.search_local(rel, raw_ints, duration)
        key = resolve_client_key(self.cache_dir)
        online_status = {'configured': bool(key), 'attempted': False, 'skipped': None, 'error': None}
        online_candidates = []
        if not key:
            online_status['skipped'] = 'not_configured'
        elif not online or not config['online_lookup']:
            online_status['skipped'] = 'disabled'
        elif local and local[0]['match_pct'] >= LOCAL_STRONG_MATCH:
            online_status['skipped'] = 'local_match'
        else:
            online_status['attempted'] = True
            online_candidates, error = self.lookup_acoustid(path, duration, key)
            online_status['error'] = error
        candidates = local + online_candidates
        return {
            'success': True,
            'filepath': rel,
            'duration': duration,
            'fingerprint_count': len(raw_ints),
            'local': local,
            'online': online_candidates,
            'candidates': candidates,
            'online_status': online_status,
            'index': self.status(),
        }

    def sync_after_metadata_edit(self, rel):
        """Keep the local index useful immediately after editing tags in the app."""
        rel = str(rel)
        try:
            path = vault_path(self.root, rel)
        except (ValueError, OSError):
            return False
        if not path.is_file():
            return False
        meta = read_index_metadata(path)
        try:
            stat = path.stat()
        except OSError:
            return False
        timestamp = datetime.now(timezone.utc).isoformat()
        with closing(self.connect()) as conn:
            row = conn.execute('SELECT 1 FROM fingerprints WHERE filepath=?', (rel,)).fetchone()
            if not _has_identity(meta):
                if row:
                    conn.execute('DELETE FROM fingerprints WHERE filepath=?', (rel,))
                    conn.commit()
                return False
            if row:
                conn.execute(
                    '''UPDATE fingerprints SET size_bytes=?, mtime_ns=?, ctime_ns=?, updated_at=?
                       WHERE filepath=?''',
                    (stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns, timestamp, rel))
                conn.commit()
                return True
        if not get_fpcalc_path():
            return False
        fingerprint = get_audio_fingerprint(str(path))
        raw = fingerprint.get('raw_ints') or []
        if fingerprint.get('error') or not raw:
            return False
        with closing(self.connect()) as conn:
            conn.execute(
                '''INSERT INTO fingerprints
                   (filepath, size_bytes, mtime_ns, ctime_ns, duration, raw_ints, updated_at)
                   VALUES(?,?,?,?,?,?,?)
                   ON CONFLICT(filepath) DO UPDATE SET
                       size_bytes=excluded.size_bytes, mtime_ns=excluded.mtime_ns,
                       ctime_ns=excluded.ctime_ns, duration=excluded.duration,
                       raw_ints=excluded.raw_ints, updated_at=excluded.updated_at''',
                (rel, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns,
                 fingerprint.get('duration'), json.dumps(raw, separators=(',', ':')), timestamp))
            conn.commit()
        return True

    def remap_moved(self, moves):
        """Carry index entries to new relative paths after organizer apply/rollback."""
        pairs = [(str(old), str(new)) for old, new in moves if str(old) != str(new)]
        if not pairs:
            return
        with closing(self.connect()) as conn:
            for old_rel, new_rel in pairs:
                row = conn.execute(
                    '''SELECT size_bytes, mtime_ns, ctime_ns, duration, raw_ints, updated_at
                       FROM fingerprints WHERE filepath=?''', (old_rel,)).fetchone()
                if not row:
                    continue
                try:
                    full = vault_path(self.root, new_rel)
                    stat = full.stat()
                except (ValueError, OSError):
                    continue
                conn.execute('DELETE FROM fingerprints WHERE filepath=?', (old_rel,))
                conn.execute(
                    '''INSERT INTO fingerprints
                       (filepath, size_bytes, mtime_ns, ctime_ns, duration, raw_ints, updated_at)
                       VALUES(?,?,?,?,?,?,?)
                       ON CONFLICT(filepath) DO UPDATE SET
                           size_bytes=excluded.size_bytes, mtime_ns=excluded.mtime_ns,
                           ctime_ns=excluded.ctime_ns, duration=excluded.duration,
                           raw_ints=excluded.raw_ints, updated_at=excluded.updated_at''',
                    (new_rel, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns,
                     row[3], row[4], row[5]))
            conn.commit()
