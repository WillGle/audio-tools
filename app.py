"""Audio Tools: album-centric library, quality checks and organizer companion for Navidrome."""
from contextlib import asynccontextmanager, closing
import json
import os
import sys
import time
from pathlib import Path
from threading import Lock
from typing import Dict, Optional, List
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

sys.path.insert(0, str(Path(__file__).resolve().parent))

from core.analyzer import analyze_audio_file, generate_spectrogram_image
from core.audio_analysis import get_album_gain, get_audio_analysis
from core.dedup import scan_duplicates
from core.fingerprint import compare_audio_files, get_audio_fingerprint
from core.library import scan_library
from core.metadata import read_metadata, write_metadata
from core.navidrome import (
    create_smart_playlists,
    get_available_smart_playlists,
    get_navidrome_scan_status,
    test_navidrome_connection,
    trigger_navidrome_scan,
)
from core.navidrome_config import public_config, read_config, resolve_config, write_config
from core.paths import cache_directory, resource_root, vault_path
from core.recognizer import (
    RecognitionService,
    delete_recognition_config,
    read_recognition_config,
    update_recognition_config,
)
from core.tagger import (
    apply_audiophile_tags,
    remap_tag_backups,
    revert_audiophile_tags,
    rollback_all_audiophile_tags,
)
from core.vault_tiering import AUDIO_EXTENSIONS, execute_tiering, rollback_vault_tiering

TOOLS_DIR = resource_root()
ROOT_DIR = Path(os.environ.get('HIRES_VAULT_DIR', '/mnt/vault/GleVault/Hires')).resolve()
CACHE_DIR = cache_directory()
SPECTROGRAM_CACHE = CACHE_DIR / 'spectrograms'
SPECTROGRAM_CACHE.mkdir(parents=True, exist_ok=True)
APP_VERSION = '2.0.0'

from core.audio_scoring.api import scoring_router
from core.audio_scoring.service import AnalysisService

scoring_service = AnalysisService(ROOT_DIR, CACHE_DIR / 'audio_scoring.sqlite')
recognizer = RecognitionService(ROOT_DIR, CACHE_DIR)


@asynccontextmanager
async def app_lifespan(_app):
    if os.environ.get('AUDIO_TOOLS_AUTO_INDEX', '1') != '0':
        try:
            recognizer.auto_index_if_enabled()
        except Exception:
            pass
    yield


app = FastAPI(
    title='Audio Tools for Navidrome',
    description='Kiểm tra chất lượng nhạc, thư viện theo album và sắp xếp an toàn cho homelab.',
    version=APP_VERSION,
    lifespan=app_lifespan,
)
app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.middleware('http')
async def add_no_cache_headers(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path == '/' or path.endswith(('.html', '.js', '.css')):
        response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        response.headers['Pragma'] = 'no-cache'
        response.headers['Expires'] = '0'
    return response


app.include_router(scoring_router(scoring_service))


# ---------------------------------------------------------------------------
# Paths & library snapshot
# ---------------------------------------------------------------------------
def audio_path(value):
    try:
        path = vault_path(ROOT_DIR, value)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    if not path.is_file():
        raise HTTPException(status_code=404, detail='Không tìm thấy tệp âm thanh')
    if path.suffix.lower() not in AUDIO_EXTENSIONS:
        raise HTTPException(status_code=400, detail='Định dạng âm thanh không hỗ trợ')
    return path


_library_lock = Lock()
_library_snapshot = None
_library_snapshot_key = None
_library_snapshot_time = 0.0


def _stamp(path):
    try:
        stat = path.stat()
        return (stat.st_mtime_ns, stat.st_size)
    except OSError:
        return None


def invalidate_library():
    global _library_snapshot, _library_snapshot_key, _library_snapshot_time
    with _library_lock:
        _library_snapshot = None
        _library_snapshot_key = None
        _library_snapshot_time = 0.0


def remap_analysis_results(moves):
    """Carry saved quality results to the new path after a journaled move.

    The decoded content did not change, only its relative path and ctime.
    Keeping the result attached avoids forcing a full rescan after organizing.
    """
    from contextlib import closing
    if not moves:
        return
    root = ROOT_DIR.resolve()
    with closing(scoring_service.connect()) as conn:
        for old_rel, new_rel in moves:
            if old_rel == new_rel:
                continue
            row = conn.execute('SELECT result FROM analysis_files WHERE filepath=?', (old_rel,)).fetchone()
            if not row:
                continue
            try:
                result = json.loads(row[0])
                stat = (root / new_rel).stat()
                result['filename'] = Path(new_rel).name
                result['file_stat'] = {'size_bytes': stat.st_size, 'mtime_ns': stat.st_mtime_ns,
                                       'ctime_ns': stat.st_ctime_ns}
                conn.execute('INSERT OR REPLACE INTO analysis_files(filepath,result) VALUES (?,?)',
                             (new_rel, json.dumps(result, ensure_ascii=False, allow_nan=False)))
                conn.execute('DELETE FROM analysis_files WHERE filepath=?', (old_rel,))
            except (OSError, ValueError):
                continue
        conn.commit()


def library_snapshot(force=False):
    global _library_snapshot, _library_snapshot_key, _library_snapshot_time
    db = scoring_service.db
    key = (str(ROOT_DIR), _stamp(ROOT_DIR), _stamp(db), _stamp(Path(str(db) + '-wal')))
    with _library_lock:
        stale = (time.monotonic() - _library_snapshot_time > 15)
        if force or _library_snapshot is None or key != _library_snapshot_key or stale:
            _library_snapshot = scan_library(ROOT_DIR, scoring_service.dashboard_results())
            _library_snapshot_key = key
            _library_snapshot_time = time.monotonic()
        return _library_snapshot


@app.get('/api/health')
def health():
    return {'status': 'ok', 'app': 'audio-tools', 'version': APP_VERSION,
            'root_directory': str(ROOT_DIR), 'root_exists': ROOT_DIR.is_dir()}


@app.get('/api/status')
def app_status():
    snap = library_snapshot()
    return {
        'version': APP_VERSION,
        'root_directory': str(ROOT_DIR),
        'root_exists': ROOT_DIR.is_dir(),
        'cache_directory': str(CACHE_DIR),
        'stats': snap['stats'],
        'navidrome': public_config(read_config(CACHE_DIR)),
    }


@app.get('/api/library')
def get_library(refresh: bool = False):
    if refresh:
        invalidate_library()
    return library_snapshot(force=refresh)


@app.post('/api/library/refresh')
def refresh_library():
    invalidate_library()
    snapshot = library_snapshot(force=True)
    return {'success': True, 'generated_at': snapshot['generated_at'], 'stats': snapshot['stats']}


@app.get('/api/track')
def get_track(filepath: str):
    path = audio_path(filepath)
    rel = str(path.relative_to(ROOT_DIR.resolve()))
    snapshot = library_snapshot()
    track = next((item for item in snapshot['tracks'] if item['path'] == rel), None)
    if track is None:
        raise HTTPException(status_code=404, detail='Không tìm thấy bài trong thư viện')
    result = scoring_service.saved_result(rel)
    return {'track': track, 'result': result}


# ---------------------------------------------------------------------------
# Media helpers
# ---------------------------------------------------------------------------
@app.get('/api/spectrogram')
def get_spectrogram(filepath: str, channel: str = 'all'):
    if channel not in ('all', 'left', 'right'):
        raise HTTPException(status_code=400, detail='Kênh phổ tần không hợp lệ.')
    p = audio_path(filepath)
    from core.audio_scoring.tools import file_hash
    out_png = SPECTROGRAM_CACHE / f'spec_v4_{file_hash(p)}_{channel}.png'
    if not out_png.exists():
        success = generate_spectrogram_image(str(p), str(out_png), channel=channel)
        if not success or not out_png.exists():
            raise HTTPException(status_code=500, detail='Không thể tạo biểu đồ spectrogram')
    return FileResponse(out_png, media_type='image/png',
                        headers={'Cache-Control': 'private, max-age=3600'})


@app.get('/api/audio-analysis')
def get_detailed_audio_analysis(filepath: str, refresh: bool = False):
    p = audio_path(filepath)
    try:
        data = get_audio_analysis(p, ROOT_DIR, CACHE_DIR / 'audio_analysis.sqlite', refresh=refresh)
        try:
            relative = str(p.relative_to(ROOT_DIR.resolve()))
            snapshot = library_snapshot()
            album = next((item for item in snapshot.get('albums', [])
                          if relative in item.get('track_paths', [])), None)
            if album and len(album.get('track_paths', [])) > 1:
                album_files = [ROOT_DIR / item for item in album['track_paths']
                               if (ROOT_DIR / item).is_file()]
                measurement = get_album_gain(album_files, CACHE_DIR / 'audio_analysis.sqlite')
                if measurement and measurement.get('available'):
                    gain = data.setdefault('gain', {})
                    album_gain = measurement.get('album_gain_db')
                    gain['album_gain_db'] = album_gain
                    gain['album_loudness_lufs'] = measurement.get('album_loudness_lufs')
                    gain['album_track_count'] = len(album_files)
                    true_peak = data.get('true_peak_dbtp')
                    if true_peak is not None and album_gain is not None:
                        gain['after_album_gain_dbtp'] = round(float(true_peak) + float(album_gain), 2)
                data['album'] = {
                    'id': album.get('id'),
                    'album': album.get('album'),
                    'album_artist': album.get('album_artist'),
                    'track_count': len(album_files),
                }
        except Exception:
            # Album context is optional; detailed track analysis must still return.
            pass
        return data
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f'Không phân tích được âm thanh: {exc}')


@app.get('/api/cover')
def get_cover(filepath: str):
    p = audio_path(filepath)
    for name in ('cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.jpeg',
                 'folder.png', 'front.jpg', 'front.jpeg', 'front.png', 'AlbumArt.jpg'):
        candidate = (p.parent / name).resolve()
        if candidate.is_file() and candidate.is_relative_to(ROOT_DIR.resolve()):
            media = 'image/png' if candidate.suffix.lower() == '.png' else 'image/jpeg'
            return FileResponse(str(candidate), media_type=media,
                                headers={'Cache-Control': 'private, max-age=300'})
    raise HTTPException(status_code=404, detail='Không có ảnh bìa')


def stream_needs_transcode(path):
    ext = path.suffix.lower()
    if ext in ('.dsf', '.dff'):
        return True
    if ext == '.m4a':
        try:
            import mutagen
            audio = mutagen.File(path)
            codec = (getattr(getattr(audio, 'info', None), 'codec', '') or '').lower()
            return not codec.startswith('mp4a')
        except Exception:
            return True
    return ext not in ('.mp3', '.flac', '.wav', '.ogg', '.opus')


def transcoded_stream(path):
    import subprocess
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-i', str(path),
           '-vn', '-map', '0:a:0', '-f', 'wav', '-ar', '48000',
           '-acodec', 'pcm_s16le', '-ac', '2', 'pipe:1']
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)

    def iter_proc():
        try:
            while True:
                chunk = proc.stdout.read(64 * 1024)
                if not chunk:
                    break
                yield chunk
        finally:
            try:
                proc.stdout.close()
            except Exception:
                pass
            if proc.poll() is None:
                proc.kill()
            try:
                proc.wait(timeout=2)
            except Exception:
                pass

    return StreamingResponse(iter_proc(), media_type='audio/wav',
                             headers={'Cache-Control': 'no-store'})


@app.get('/api/stream')
def stream_audio(filepath: str):
    p = audio_path(filepath)
    if stream_needs_transcode(p):
        return transcoded_stream(p)
    ext = p.suffix.lower()
    mime_map = {
        '.flac': 'audio/flac', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
        '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/opus',
    }
    return FileResponse(str(p), media_type=mime_map.get(ext, 'application/octet-stream'),
                        headers={'Accept-Ranges': 'bytes'})


# ---------------------------------------------------------------------------
# Navidrome pairing
# ---------------------------------------------------------------------------
class NavidromeConfig(BaseModel):
    server_url: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    full_scan: Optional[bool] = False


class SmartPlaylistsRequest(BaseModel):
    playlists: Optional[List[str]] = None
    navidrome_config: Optional[NavidromeConfig] = None


def connection_config(cfg=None):
    return resolve_config(CACHE_DIR, cfg.model_dump() if cfg else None)


def request_navidrome_scan(cfg=None, full_scan=False):
    config = connection_config(cfg)
    if not config.get('server_url'):
        return None
    try:
        return trigger_navidrome_scan(config['server_url'], config.get('username') or '',
                                      config.get('password') or '', full_scan)
    except Exception:
        return {'success': False, 'message': 'Không thể yêu cầu Navidrome cập nhật. Thay đổi cục bộ vẫn được giữ.'}


def finish_library_change(result, changed, cfg=None, *, defer_scan=False):
    if changed:
        invalidate_library()
    result['navidrome_scan'] = request_navidrome_scan(cfg) if changed and not defer_scan else None
    return result


@app.get('/api/navidrome/config')
def navidrome_config_status():
    return public_config(read_config(CACHE_DIR))


@app.post('/api/navidrome/config')
def save_navidrome_config(cfg: NavidromeConfig):
    try:
        return write_config(CACHE_DIR, cfg.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete('/api/navidrome/config')
def disconnect_navidrome():
    (CACHE_DIR / 'navidrome.json').unlink(missing_ok=True)
    return public_config({})


@app.post('/api/navidrome/test')
def test_navidrome(cfg: Optional[NavidromeConfig] = None):
    config = connection_config(cfg)
    if not config.get('server_url'):
        return {'success': False, 'message': 'Chưa cấu hình Navidrome.'}
    return test_navidrome_connection(config['server_url'], config.get('username') or '',
                                     config.get('password') or '')


@app.post('/api/navidrome/scan')
def trigger_scan(cfg: Optional[NavidromeConfig] = None):
    return request_navidrome_scan(cfg, bool(cfg and cfg.full_scan)) or {
        'success': False, 'message': 'Chưa cấu hình Navidrome.'}


@app.post('/api/navidrome/scan-status')
def scan_status():
    config = connection_config()
    if not config.get('server_url'):
        return {'success': False, 'scanning': False, 'message': 'Chưa cấu hình Navidrome.'}
    return get_navidrome_scan_status(config['server_url'], config.get('username') or '',
                                     config.get('password') or '')


@app.get('/api/navidrome/smart-playlists')
def get_smart_playlists():
    return get_available_smart_playlists(ROOT_DIR)


@app.post('/api/navidrome/smart-playlists/install')
def install_smart_playlists(req: Optional[SmartPlaylistsRequest] = None):
    keys = req.playlists if req else None
    res = create_smart_playlists(ROOT_DIR, keys)
    res['navidrome_scan'] = request_navidrome_scan(req.navidrome_config if req else None) if res.get('created') else None
    return res


# ---------------------------------------------------------------------------
# Organizer (album-centric)
# ---------------------------------------------------------------------------
_organize_lock = Lock()
_organize_plan_file = CACHE_DIR / 'metadata_organize_plan.json'


def clear_organize_plan():
    """Drop a saved preview after any file mutation that changes source stamps."""
    with _organize_lock:
        _organize_plan_file.unlink(missing_ok=True)


class OrganizeRequest(BaseModel):
    folder: str = ''
    plan_id: str = ''
    filename_format: str = '{track} - {title}'


class OrganizeEditRequest(BaseModel):
    plan_id: str
    original_path: str
    filename: str


class OrganizePlanRequest(BaseModel):
    plan_id: str


class OrganizeConflictResolveRequest(BaseModel):
    plan_id: str
    dest_path: Optional[str] = None


class OrganizeApplyRequest(BaseModel):
    plan_id: str


def save_organize_plan(plan):
    plan['plan_id'] = uuid4().hex
    temp = _organize_plan_file.with_suffix('.tmp')
    temp.write_text(json.dumps(plan, ensure_ascii=False), encoding='utf-8')
    temp.replace(_organize_plan_file)
    return plan


def load_organize_plan(plan_id):
    if not _organize_plan_file.exists():
        raise HTTPException(status_code=409, detail='Hãy tạo bản xem trước mới.')
    plan = json.loads(_organize_plan_file.read_text(encoding='utf-8'))
    if not plan_id or plan.get('plan_id') != plan_id:
        raise HTTPException(status_code=409, detail='Bản xem trước đã thay đổi. Hãy xem lại trước khi áp dụng.')
    return plan


@app.post('/api/organize/preview')
def preview_metadata_organization(req: OrganizeRequest):
    from core.organizer import metadata_plan
    with _organize_lock:
        try:
            plan = metadata_plan(ROOT_DIR, req.folder, req.filename_format)
        except (ValueError, OSError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return save_organize_plan(plan)


@app.post('/api/organize/edit')
def edit_metadata_organization(req: OrganizeEditRequest):
    from core.organizer import edit_proposed_filename
    with _organize_lock:
        plan = load_organize_plan(req.plan_id)
        try:
            edit_proposed_filename(ROOT_DIR, plan, req.original_path, req.filename)
        except (ValueError, OSError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return save_organize_plan(plan)


def _conflict_result(relative_path):
    try:
        return scoring_service.saved_result(relative_path)
    except (ValueError, OSError, FileNotFoundError):
        return None


@app.post('/api/organize/conflicts')
def organize_conflicts(req: OrganizePlanRequest):
    from core.organize_conflicts import evaluate_conflicts
    with _organize_lock:
        plan = load_organize_plan(req.plan_id)
    return evaluate_conflicts(ROOT_DIR, plan, _conflict_result)


@app.post('/api/organize/quality-check')
def organize_quality_check(req: OrganizePlanRequest):
    from core.organize_conflicts import conflict_file_paths
    with _organize_lock:
        plan = load_organize_plan(req.plan_id)
    paths = conflict_file_paths(ROOT_DIR, plan)
    if not paths:
        raise HTTPException(status_code=400, detail='Không có tệp trùng đích cần kiểm tra chất lượng.')
    try:
        job_id = scoring_service.submit(filepaths=paths, mode='BALANCED', concurrency=2)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {'job_id': job_id, 'filepaths': paths, 'total': len(paths), 'mode': 'BALANCED'}


@app.post('/api/organize/conflicts/resolve')
def organize_conflicts_resolve(req: OrganizeConflictResolveRequest):
    from core.duplicate_review import archive_files
    from core.organize_conflicts import evaluate_conflicts, resolve_plan_conflicts
    from core.organizer import DEFAULT_FILENAME_FORMAT, metadata_plan
    with _organize_lock:
        plan = load_organize_plan(req.plan_id)
        try:
            outcome = resolve_plan_conflicts(ROOT_DIR, plan, _conflict_result, archive_files, req.dest_path)
        except (ValueError, OSError) as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        archived_count = outcome.get('archived_count', 0)
        saved_plan = plan
        if archived_count:
            try:
                new_plan = metadata_plan(ROOT_DIR, plan.get('folder', ''),
                                         plan.get('filename_format', DEFAULT_FILENAME_FORMAT))
                saved_plan = save_organize_plan(new_plan)
            except (ValueError, OSError) as exc:
                outcome['errors'].append(f'Không tạo lại được kế hoạch: {exc}')
                outcome['success'] = False
                _organize_plan_file.unlink(missing_ok=True)
                saved_plan = None
        conflicts = evaluate_conflicts(ROOT_DIR, saved_plan, _conflict_result) if saved_plan else None
        response = {**{key: value for key, value in outcome.items() if key != 'evaluation'},
                    'plan': saved_plan, 'conflicts': conflicts}
        return finish_library_change(response, archived_count)


@app.post('/api/organize/apply')
def apply_metadata_organization(req: OrganizeApplyRequest):
    from core.organizer import ROLLBACK_NAME, file_stamp
    with _organize_lock:
        plan = load_organize_plan(req.plan_id)
        ready = [item for item in plan['items'] if item['status'] == 'READY']
        try:
            for item in ready:
                path = audio_path(item['original_path'])
                if file_stamp(path) != item['stamp']:
                    raise ValueError('Tệp nguồn đã thay đổi; hãy tạo bản xem trước mới.')
                dest = vault_path(ROOT_DIR, item['dest_path'])
                if dest.exists() or dest.is_symlink():
                    raise ValueError('Đích đã tồn tại; hãy tạo bản xem trước mới.')
        except (ValueError, OSError) as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        result = execute_tiering(ROOT_DIR, ready, mode='move', rollback_name=ROLLBACK_NAME)
        root = ROOT_DIR.resolve()
        moved = [(item['original_path'], item['dest_path']) for item in ready
                 if not (root / item['original_path']).exists() and (root / item['dest_path']).is_file()]
        remap_analysis_results(moved)
        try:
            recognizer.remap_moved(moved)
        except Exception:
            pass
        try:
            remap_tag_backups(ROOT_DIR, moved)
        except Exception:
            pass
        _organize_plan_file.unlink(missing_ok=True)
        return finish_library_change(result, result.get('success_count', 0))


@app.post('/api/organize/rollback')
def undo_metadata_organization():
    from core.organizer import ROLLBACK_NAME
    with _organize_lock:
        root = ROOT_DIR.resolve()
        rollback_file = root / ROLLBACK_NAME
        records = []
        if rollback_file.exists():
            try:
                records = json.loads(rollback_file.read_text(encoding='utf-8'))
            except (OSError, ValueError):
                records = []
        result = rollback_vault_tiering(ROOT_DIR, rollback_name=ROLLBACK_NAME)
        moved = []
        for record in records if isinstance(records, list) else []:
            try:
                old_rel = str(Path(record['moved_to']).resolve().relative_to(root))
                new_rel = str(Path(record['original']).resolve().relative_to(root))
                if not (root / old_rel).exists() and (root / new_rel).is_file():
                    moved.append((old_rel, new_rel))
            except (KeyError, ValueError, OSError):
                continue
        remap_analysis_results(moved)
        try:
            recognizer.remap_moved(moved)
        except Exception:
            pass
        try:
            remap_tag_backups(ROOT_DIR, moved)
        except Exception:
            pass
        _organize_plan_file.unlink(missing_ok=True)
        return finish_library_change(result, result.get('restored_count', 0))


# ---------------------------------------------------------------------------
# Duplicates
# ---------------------------------------------------------------------------
class ArchiveDupesRequest(BaseModel):
    files_to_archive: Optional[List[str]] = None


class DuplicateDecisionRequest(BaseModel):
    group_key: str
    decision: Optional[str] = None


class DuplicateKeeperRequest(BaseModel):
    group_key: str
    filepath: Optional[str] = None


class FileRenameRequest(BaseModel):
    filepath: str
    filename: str


@app.get('/api/duplicates')
def get_duplicates_report(refresh: bool = False):
    return scan_duplicates(ROOT_DIR, force_refresh=refresh)


@app.post('/api/duplicates/archive-byte-dupes')
def archive_byte_duplicates(payload: Optional[ArchiveDupesRequest] = None):
    from core.duplicate_review import archive_duplicates
    result = archive_duplicates(ROOT_DIR, payload.files_to_archive if payload else None)
    if result.get('archived_count'):
        clear_organize_plan()
    return finish_library_change(result, result['archived_count'])


@app.post('/api/duplicates/rollback')
def rollback_duplicate_archives():
    from core.duplicate_review import restore_archives
    result = restore_archives(ROOT_DIR)
    if result.get('restored_count'):
        clear_organize_plan()
    return finish_library_change(result, result['restored_count'])


@app.post('/api/duplicates/decision')
def duplicate_decision(req: DuplicateDecisionRequest):
    from core.duplicate_review import save_decision
    try:
        save_decision(ROOT_DIR, req.group_key, req.decision)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    invalidate_library()
    return {'success': True}


@app.post('/api/duplicates/keeper')
def duplicate_keeper(req: DuplicateKeeperRequest):
    from core.duplicate_review import save_keeper
    try:
        return save_keeper(ROOT_DIR, req.group_key, req.filepath)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=409, detail=str(exc))


# ---------------------------------------------------------------------------
# File rename (sidebar tool)
# ---------------------------------------------------------------------------
@app.post('/api/files/rename')
def rename_library_file(req: FileRenameRequest):
    from core.file_ops import rename_file
    raw = Path(req.filepath)
    raw_path = raw if raw.is_absolute() else ROOT_DIR.resolve() / raw
    if raw_path.is_symlink():
        raise HTTPException(status_code=400, detail='Không đổi tên tệp qua symlink; hãy chọn tệp gốc.')
    source = audio_path(req.filepath)
    old_rel = str(source.relative_to(ROOT_DIR.resolve()))
    try:
        result = rename_file(ROOT_DIR, old_rel, req.filename)
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=400 if isinstance(exc, ValueError) else 409, detail=str(exc))
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f'Không đổi tên được tệp: {exc}')
    moves = [(result['old_path'], result['new_path'])]
    remap_analysis_results(moves)
    try:
        recognizer.remap_moved(moves)
    except Exception:
        pass
    try:
        remap_tag_backups(ROOT_DIR, moves)
    except Exception:
        pass
    clear_organize_plan()
    return finish_library_change(result, 1)


# ---------------------------------------------------------------------------
# Tagging & diagnostics
# ---------------------------------------------------------------------------
class MetadataUpdateRequest(BaseModel):
    filepath: str
    fields: Dict[str, str]
    defer_scan: bool = False
    navidrome_config: Optional[NavidromeConfig] = None


class TagRequest(BaseModel):
    filepath: str
    mode: str = 'quality'  # quality | full
    defer_scan: bool = False
    navidrome_config: Optional[NavidromeConfig] = None


class TagRevertRequest(BaseModel):
    filepath: str
    navidrome_config: Optional[NavidromeConfig] = None


class TagRollbackAllRequest(BaseModel):
    navidrome_config: Optional[NavidromeConfig] = None


class BatchTagRequest(BaseModel):
    filepaths: List[str]
    mode: str = 'quality'
    navidrome_config: Optional[NavidromeConfig] = None


class AudiophileAuditRequest(BaseModel):
    filepath: str


class AudiophileAlbumAuditRequest(BaseModel):
    track_paths: List[str]


class CompareFingerprintRequest(BaseModel):
    file1: str
    file2: str


class RecognizeRequest(BaseModel):
    filepath: str
    online: bool = True


class RecognitionIndexRequest(BaseModel):
    force: bool = False


class RecognitionConfigRequest(BaseModel):
    client_key: Optional[str] = None
    enabled: Optional[bool] = None
    auto_index: Optional[bool] = None
    online_lookup: Optional[bool] = None
    auto_recognize: Optional[bool] = None


def _apply_quality_classification_tag(path, result):
    quality = result.get('quality') or {}
    audit = {
        'dynamic_range': {},
        'vault_tier': {'badge': quality.get('label') or result.get('verdict', 'UNVERIFIED')},
        'loudness': {},
    }
    return apply_audiophile_tags(str(path), audit)


def _tag_one(filepath, mode):
    p = audio_path(filepath)
    if mode not in ('quality', 'full'):
        raise HTTPException(status_code=400, detail='Chế độ ghi tag không hợp lệ')
    result = scoring_service.single(str(p.relative_to(ROOT_DIR.resolve())))
    if mode == 'full':
        from core.audiophile_engine import run_full_audiophile_audit
        audit = run_full_audiophile_audit(str(p), scoring=result)
        ok, msg = apply_audiophile_tags(str(p), audit)
        return ok, msg, audit
    ok, msg = _apply_quality_classification_tag(p, result)
    return ok, msg, result


def refresh_caches_after_tag_change(filepath):
    """Keep quality results and the recognition index attached after a tag write."""
    try:
        path = audio_path(filepath)
        rel = str(path.relative_to(ROOT_DIR.resolve()))
    except HTTPException:
        return
    try:
        scoring_service.refresh_file_stat(rel)
    except (ValueError, OSError):
        pass
    try:
        recognizer.sync_after_metadata_edit(rel)
    except Exception:
        pass


@app.get('/api/metadata')
def get_metadata(filepath: str):
    p = audio_path(filepath)
    return read_metadata(p)


@app.post('/api/metadata')
def update_metadata(req: MetadataUpdateRequest):
    p = audio_path(req.filepath)
    try:
        metadata = write_metadata(p, req.fields)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    rel = str(p.relative_to(ROOT_DIR.resolve()))
    try:
        scoring_service.refresh_file_stat(rel)
    except (ValueError, OSError):
        pass
    try:
        recognizer.sync_after_metadata_edit(rel)
    except Exception:
        pass
    clear_organize_plan()
    return finish_library_change({'success': True, 'message': 'Đã lưu metadata.', 'metadata': metadata},
                                 True, req.navidrome_config, defer_scan=req.defer_scan)


@app.post('/api/tag/apply')
def tag_apply(req: TagRequest):
    try:
        ok, msg, data = _tag_one(req.filepath, req.mode)
        if ok:
            refresh_caches_after_tag_change(req.filepath)
            clear_organize_plan()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return finish_library_change({'success': ok, 'message': msg, 'result': data},
                                 ok, req.navidrome_config, defer_scan=req.defer_scan)


@app.post('/api/tag/batch')
def tag_batch(req: BatchTagRequest):
    results, success_count = [], 0
    for fp in req.filepaths:
        try:
            ok, msg, _ = _tag_one(fp, req.mode)
        except Exception as exc:
            ok, msg = False, str(exc)
        if ok:
            success_count += 1
            refresh_caches_after_tag_change(fp)
        results.append({'filepath': fp, 'success': ok, 'message': msg})
    if success_count:
        clear_organize_plan()
    return finish_library_change({'success': True, 'total': len(req.filepaths),
                                  'tagged_count': success_count, 'results': results},
                                 success_count, req.navidrome_config)


@app.post('/api/tag/revert')
def tag_revert(req: TagRevertRequest):
    p = audio_path(req.filepath)
    ok, msg = revert_audiophile_tags(str(p))
    if ok:
        refresh_caches_after_tag_change(req.filepath)
        clear_organize_plan()
    return finish_library_change({'success': ok, 'message': msg}, ok, req.navidrome_config)


@app.post('/api/tag/rollback-all')
def tag_rollback_all(req: Optional[TagRollbackAllRequest] = None):
    count, reverted_paths = rollback_all_audiophile_tags(ROOT_DIR)
    for filepath in reverted_paths:
        refresh_caches_after_tag_change(filepath)
    if count:
        clear_organize_plan()
    return finish_library_change({
        'success': True, 'reverted_count': count,
        'message': f'Đã khôi phục metadata gốc cho {count} bài hát.',
    }, count, req.navidrome_config if req else None)


@app.post('/api/audiophile/audit')
def audiophile_audit(req: AudiophileAuditRequest):
    p = audio_path(req.filepath)
    try:
        from core.audiophile_engine import run_full_audiophile_audit
        return run_full_audiophile_audit(str(p), scoring=scoring_service.single(
            str(p.relative_to(ROOT_DIR.resolve()))))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f'Lỗi phân tích Audiophile: {exc}')


@app.post('/api/audiophile/audit-album')
def audiophile_album_audit(req: AudiophileAlbumAuditRequest):
    from core.audiophile_engine import audit_album_gapless_and_dr
    full_paths = [str(audio_path(fp)) for fp in req.track_paths]
    if not full_paths:
        raise HTTPException(status_code=400, detail='Không có tệp âm thanh hợp lệ.')
    try:
        return audit_album_gapless_and_dr(full_paths)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f'Lỗi phân tích Album: {exc}')


@app.get('/api/fingerprint/info')
def fingerprint_info(filepath: str):
    p = audio_path(filepath)
    fp = get_audio_fingerprint(str(p))
    return {'filepath': filepath, 'filename': p.name,
            'is_available': fp.get('is_available', False),
            'duration': fp.get('duration', 0.0),
            'sample_count': fp.get('sample_count', 0),
            'error': fp.get('error')}


@app.get('/api/recognize/status')
def recognition_status():
    return recognizer.status()


@app.post('/api/recognize/index')
def recognition_index(payload: Optional[RecognitionIndexRequest] = None):
    return recognizer.start_index(force=payload.force if payload else False)


@app.post('/api/recognize/config')
def recognition_config(req: RecognitionConfigRequest):
    changes = req.model_dump(exclude_none=True)
    before = read_recognition_config(CACHE_DIR)
    try:
        update_recognition_config(CACHE_DIR, **changes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    after = read_recognition_config(CACHE_DIR)
    if (not after['enabled'] or not after['auto_index']) and (before['enabled'] or before['auto_index']):
        try:
            recognizer.stop_index()
        except Exception:
            pass
    if after['enabled'] and after['auto_index'] and (not before['enabled'] or not before['auto_index']):
        try:
            recognizer.auto_index_if_enabled()
        except Exception:
            pass
    return recognizer.status()


@app.delete('/api/recognize/config')
def recognition_config_delete():
    delete_recognition_config(CACHE_DIR)
    return recognizer.status()


@app.post('/api/recognize')
def recognize_song(req: RecognizeRequest):
    p = audio_path(req.filepath)
    rel = str(p.relative_to(ROOT_DIR.resolve()))
    try:
        return recognizer.recognize(rel, online=req.online)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f'Lỗi nhận diện bài hát: {exc}')


@app.post('/api/fingerprint/compare')
def compare_fingerprints_endpoint(req: CompareFingerprintRequest):
    p1, p2 = audio_path(req.file1), audio_path(req.file2)
    pct = compare_audio_files(str(p1), str(p2))
    if pct >= 90:
        verdict, badge, explanation = ('IDENTICAL_RECORDING', 'Trùng bản thu (rất cao)', 'Cùng một bản ghi âm gốc theo Chromaprint.')
    elif pct >= 80:
        verdict, badge, explanation = ('SAME_RECORDING_VARIATION', 'Cùng bản thu (khác master/bitrate)', 'Cùng bản thu, có thể khác master hoặc nén.')
    elif pct >= 60:
        verdict, badge, explanation = ('SIMILAR_RECORDING', 'Tương đồng một phần', 'Có đoạn tương đồng (live/remix).')
    else:
        verdict, badge, explanation = ('DIFFERENT_RECORDING', 'Khác bản thu', 'Nội dung âm thanh khác biệt.')
    return {'file1': req.file1, 'file2': req.file2, 'match_pct': pct,
            'is_identical': pct >= 80.0, 'verdict': verdict, 'badge': badge, 'explanation': explanation}


# ---------------------------------------------------------------------------
# Legacy compatibility endpoint used by older scripts
# ---------------------------------------------------------------------------
@app.post('/api/analyze')
def analyze_track(req: AudiophileAuditRequest):
    p = audio_path(req.filepath)
    rel = str(p.relative_to(ROOT_DIR.resolve()))
    result = scoring_service.single(rel)
    invalidate_library()
    return {'filepath': str(p), 'quality': result.get('quality'), 'result': result}


# Mount static files last so API routes take precedence.
STATIC_DIR = TOOLS_DIR / 'static'
if STATIC_DIR.exists():
    app.mount('/', StaticFiles(directory=str(STATIC_DIR), html=True), name='static')


if __name__ == '__main__':
    import uvicorn
    host = os.environ.get('HOST', '127.0.0.1')
    port = int(os.environ.get('PORT', '5050'))
    print(f'Khởi động Audio Tools tại http://{host}:{port}')
    uvicorn.run('app:app', host=host, port=port)
