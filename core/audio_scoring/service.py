"""Persistent results and bounded background scans. Only cache files are written."""
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import threading
import uuid

from core.paths import vault_path
from . import analyze, load_config, engine_signature
from .models import Expectations
from .process import AnalysisCancelled, ToolError, checkpoint
from .tools import file_hash, tool_versions

AUDIO_EXTENSIONS = {'.flac', '.wav', '.m4a', '.mp3', '.ape', '.ogg', '.wma', '.aac', '.opus', '.aif', '.aiff', '.dsf', '.dff', '.wv'}


class AnalysisService:
    def __init__(self, root, db):
        self.root = Path(root).resolve()
        self.db = Path(db)
        self.db.parent.mkdir(parents=True, exist_ok=True)
        self.config = load_config()
        self.lock = threading.Lock()
        self.events = {}
        self.slots = threading.BoundedSemaphore(self.config['limits']['max_workers'])
        with closing(self.connect()) as conn:
            conn.executescript('''
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS analysis_cache (key TEXT PRIMARY KEY, result TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS analysis_files (filepath TEXT PRIMARY KEY, result TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS scoring_jobs (id TEXT PRIMARY KEY, status TEXT NOT NULL,
                    total INTEGER DEFAULT 0, completed INTEGER DEFAULT 0, errors INTEGER DEFAULT 0,
                    options TEXT NOT NULL, message TEXT DEFAULT '');
                CREATE TABLE IF NOT EXISTS scoring_results (seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    job_id TEXT NOT NULL, filepath TEXT NOT NULL, payload TEXT NOT NULL);
                CREATE INDEX IF NOT EXISTS scoring_results_job ON scoring_results(job_id,seq);
            ''')
            # Keep one result per file across scans, including jobs created before the dashboard.
            conn.execute("""INSERT OR IGNORE INTO analysis_files
                SELECT r.filepath, json_extract(r.payload, '$.result') FROM scoring_results r
                JOIN (SELECT filepath, MAX(seq) seq FROM scoring_results
                      WHERE json_extract(payload, '$.result') IS NOT NULL GROUP BY filepath) latest
                ON latest.seq = r.seq""")
            conn.execute("UPDATE scoring_jobs SET status='INTERRUPTED', message='Ứng dụng đã khởi động lại; hãy tạo lượt quét mới.' WHERE status IN ('QUEUED','SCANNING','RUNNING','CANCELLING')")
            conn.commit()

    def connect(self):
        return sqlite3.connect(self.db, timeout=30)

    def resolve(self, value, directory=False):
        # Resolve symlinks and reject FIFOs/devices before any decoder is invoked.
        if directory and value in ('', '.'):
            path = self.root
        else:
            path = vault_path(self.root, value)
        if directory:
            if not path.is_dir():
                raise FileNotFoundError('Không tìm thấy thư mục')
        elif not path.is_file() or path.suffix.lower() not in AUDIO_EXTENSIONS:
            raise FileNotFoundError('Không tìm thấy tệp audio được hỗ trợ')
        return path

    def single(self, value, *, mode='BALANCED', expectations=None, reference=None, cancel=None, versions=None):
        path = self.resolve(value)
        ref = self.resolve(reference) if reference else None
        if mode not in self.config['modes']:
            raise ValueError('Chế độ không hợp lệ')
        if path.stat().st_size > self.config['limits']['file_bytes'] or (ref and ref.stat().st_size > self.config['limits']['file_bytes']):
            raise ValueError('Tệp vượt giới hạn kích thước')
        claims = Expectations.model_validate(expectations or {}).model_dump(exclude_none=True)
        # A current canonical result is already keyed by the file metadata and
        # engine/rule signatures. Reuse it before reading the audio to hash it.
        if mode != 'FAST' and not claims and ref is None:
            cached = self.saved_result(value)
            if cached and cached.get('mode') == mode:
                cached['cache_hit'] = True
                cached['filename'] = path.name
                return cached
        while not self.slots.acquire(timeout=.1):
            checkpoint(cancel)
        try:
            checkpoint(cancel)
            before = path.stat()
            ref_before = ref.stat() if ref else None
            sha = file_hash(path, cancel)
            ref_sha = file_hash(ref, cancel) if ref else None
            versions = versions if versions is not None else tool_versions(cancel)
            key = hashlib.sha256(json.dumps({'sha': sha, 'suffix': path.suffix.lower(), 'reference': ref_sha,
                                             'config': self.config, 'tools': versions, 'engine': engine_signature(),
                                             'mode': mode, 'claims': claims}, sort_keys=True).encode()).hexdigest()
            with closing(self.connect()) as conn:
                row = conn.execute('SELECT result FROM analysis_cache WHERE key=?', (key,)).fetchone()
            if row:
                data = json.loads(row[0])
                data['cache_hit'] = True
                data['filename'] = path.name
            else:
                data = analyze(path, mode=mode, expectations=claims, reference=ref, config=self.config,
                               cancel=cancel, versions=versions, file_sha256=sha)
                data['cache_hit'] = False
                if data['file_sha256'] != sha or (ref_sha and data.get('reference') and data['reference']['file_sha256'] != ref_sha):
                    raise ToolError('Tệp thay đổi trong lúc phân tích')
            data = self._with_integrity_details(data)
            after = path.stat()
            if self._changed(before, after) or (ref and self._changed(ref_before, ref.stat())):
                raise ToolError('Tệp thay đổi trong lúc phân tích')
            data['file_stat'] = {'size_bytes': after.st_size, 'mtime_ns': after.st_mtime_ns, 'ctime_ns': after.st_ctime_ns}
            # Keep the dashboard's non-FAST canonical result independent of FAST
            # scans, user claims, and reference comparisons. FAST may fill an
            # unchecked file or replace an older preliminary result, but never
            # downgrade a canonical BALANCED/DEEP result.
            canonical = mode != 'FAST' and not claims and ref is None
            preliminary = mode == 'FAST' and not claims and ref is None
            if not row or canonical or preliminary:
                with closing(self.connect()) as conn:
                    payload = json.dumps(data, ensure_ascii=False, allow_nan=False)
                    if not row:
                        conn.execute('INSERT OR REPLACE INTO analysis_cache VALUES (?,?)', (key, payload))
                    if canonical:
                        conn.execute('INSERT OR REPLACE INTO analysis_files VALUES (?,?)',
                                     (str(path.relative_to(self.root)), payload))
                    elif preliminary:
                        conn.execute(
                            """INSERT INTO analysis_files(filepath,result) VALUES (?,?)
                               ON CONFLICT(filepath) DO UPDATE SET result=excluded.result
                               WHERE json_extract(analysis_files.result, '$.preliminary') = 1""",
                            (str(path.relative_to(self.root)), payload))
                    conn.commit()
            return data
        finally:
            self.slots.release()

    @staticmethod
    def _with_integrity_details(result):
        if result and (result.get('quality') or {}).get('code') == 'INTEGRITY_FAIL':
            from .classify import integrity_failure_details
            return {**result, 'quality': {**result['quality'], **integrity_failure_details(result)}}
        return result

    def dashboard_results(self):
        with closing(self.connect()) as conn:
            rows = conn.execute("SELECT filepath,json_remove(result, '$.spectral', '$.mastering', '$.reference') FROM analysis_files").fetchall()
        return {path: self._with_integrity_details(json.loads(result)) for path, result in rows}

    def saved_result(self, value):
        path = self.resolve(value)
        with closing(self.connect()) as conn:
            row = conn.execute('SELECT result FROM analysis_files WHERE filepath=?',
                               (str(path.relative_to(self.root)),)).fetchone()
        if not row:
            return None
        result = json.loads(row[0])
        stat = path.stat()
        if (result.get('file_stat') != {'size_bytes': stat.st_size, 'mtime_ns': stat.st_mtime_ns, 'ctime_ns': stat.st_ctime_ns}
                or result.get('engine_signature') != engine_signature() or result.get('rule_version') != self.config['version']):
            return None
        return self._with_integrity_details(result)

    def refresh_file_stat(self, value):
        """Keep an existing quality result attached after a tag-only file edit."""
        path = self.resolve(value)
        rel = str(path.relative_to(self.root))
        stat = path.stat()
        with closing(self.connect()) as conn:
            row = conn.execute('SELECT result FROM analysis_files WHERE filepath=?', (rel,)).fetchone()
            if not row:
                return False
            result = json.loads(row[0])
            result['file_stat'] = {'size_bytes': stat.st_size, 'mtime_ns': stat.st_mtime_ns,
                                   'ctime_ns': stat.st_ctime_ns}
            conn.execute('UPDATE analysis_files SET result=? WHERE filepath=?',
                         (json.dumps(result, ensure_ascii=False, allow_nan=False), rel))
            conn.commit()
        return True

    @staticmethod
    def _changed(before, after):
        return (before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_size, after.st_mtime_ns, after.st_ctime_ns)

    def submit(self, filepaths=None, *, folder=None, mode='BALANCED', concurrency=2, expectations=None, reference=None):
        if mode not in self.config['modes'] or not 1 <= concurrency <= self.config['limits']['max_workers']:
            raise ValueError('Chế độ hoặc concurrency không hợp lệ')
        if bool(filepaths) == (folder is not None):
            raise ValueError('Chọn danh sách file hoặc một thư mục')
        if filepaths and len(filepaths) > self.config['limits']['max_files']:
            raise ValueError('Quá nhiều tệp')
        # Validate explicit paths before creating the job. Recursive enumeration is background work.
        if filepaths:
            filepaths = list(dict.fromkeys(str(self.resolve(p).relative_to(self.root)) for p in filepaths))
        if folder is not None:
            folder = str(self.resolve(folder, directory=True).relative_to(self.root))
        if reference:
            reference = str(self.resolve(reference).relative_to(self.root))
        expectations = Expectations.model_validate(expectations or {}).model_dump(exclude_none=True)
        options = {'filepaths': filepaths, 'folder': folder, 'mode': mode, 'concurrency': concurrency,
                   'expectations': expectations, 'reference': reference}
        return self._submit_options(options)

    def _submit_options(self, options):
        with self.lock:
            if len(self.events) >= self.config['limits']['max_jobs']:
                raise ToolError('Hàng đợi đã đầy')
            job_id = uuid.uuid4().hex
            self.events[job_id] = threading.Event()
            with closing(self.connect()) as conn:
                conn.execute('INSERT INTO scoring_jobs(id,status,options) VALUES (?,?,?)',
                             (job_id, 'QUEUED', json.dumps(options, ensure_ascii=False)))
                conn.commit()
            threading.Thread(target=self._work, args=(job_id, options, self.events[job_id]), daemon=True).start()
        return job_id

    def recover(self, job_id, retry_errors=False):
        previous = self.job(job_id)
        if previous['status'] in ('QUEUED', 'SCANNING', 'RUNNING', 'CANCELLING'):
            raise ValueError('Hãy dừng lượt quét trước khi tiếp tục hoặc thử lại')
        options = dict(previous['options'])
        options.pop('resume_from', None)
        if retry_errors:
            with closing(self.connect()) as conn:
                rows = conn.execute("SELECT filepath FROM scoring_results WHERE job_id=? AND json_extract(payload, '$.error') IS NOT NULL", (job_id,)).fetchall()
            if not rows:
                raise ValueError('Không có tệp lỗi để thử lại')
            options['filepaths'] = [row[0] for row in rows]
            options['folder'] = None
            options.pop('scan_paths', None)
        else:
            options['resume_from'] = job_id
        return self._submit_options(options)

    def _update(self, job_id, **fields):
        # Column names are fixed internal keys, values use SQL parameters.
        allowed = {'status', 'total', 'completed', 'errors', 'message'}
        assert fields.keys() <= allowed
        with closing(self.connect()) as conn:
            conn.execute('UPDATE scoring_jobs SET '+','.join(f'{k}=?' for k in fields)+' WHERE id=?', (*fields.values(), job_id))
            conn.commit()

    def _paths(self, options, cancel):
        if 'scan_paths' in options:
            yield from options['scan_paths']
            return
        if options['filepaths']:
            yield from options['filepaths']
            return
        root = self.resolve(options['folder'], directory=True)
        seen = set()
        for directory, dirs, files in os.walk(root, followlinks=False):
            checkpoint(cancel)
            dirs[:] = sorted(d for d in dirs if not d.startswith('.') and d not in {'_Vault_3_Tier', '_Duplicates_Archive'} and not (Path(directory)/d).is_symlink())
            for name in sorted(files):
                checkpoint(cancel)
                candidate = Path(directory)/name
                if candidate.suffix.lower() not in AUDIO_EXTENSIONS:
                    continue
                try:
                    resolved = self.resolve(candidate)
                except (ValueError, FileNotFoundError, OSError):
                    continue
                if resolved in seen:
                    continue
                seen.add(resolved)
                if len(seen) > self.config['limits']['max_files']:
                    raise ToolError('Thư mục vượt giới hạn số tệp; chọn thư mục nhỏ hơn')
                yield str(resolved.relative_to(self.root))

    def _work(self, job_id, options, event):
        completed = errors = 0
        write_conn = None
        try:
            self._update(job_id, status='SCANNING')
            paths = list(self._paths(options, event))
            if options.get('resume_from'):
                with closing(self.connect()) as conn:
                    rows = conn.execute("SELECT filepath,payload FROM scoring_results WHERE job_id=?", (options['resume_from'],)).fetchall()
                finished = {}
                for name, payload in rows:
                    result = json.loads(payload).get('result')
                    if result:
                        finished[name] = result
                remaining = []
                for name in paths:
                    checkpoint(event)
                    result = finished.get(name)
                    try:
                        st = self.resolve(name).stat()
                        current = (result and result.get('file_stat') == {'size_bytes': st.st_size, 'mtime_ns': st.st_mtime_ns, 'ctime_ns': st.st_ctime_ns}
                                   and result.get('engine_signature') == engine_signature() and result.get('rule_version') == self.config['version'])
                        if options.get('reference'):
                            # Reference changes can invalidate an otherwise unchanged result.
                            current = False
                    except (ValueError, OSError):
                        current = False
                    if not current:
                        remaining.append(name)
                paths = remaining
            # Keep a stable manifest for recovery even if the folder later changes.
            options['scan_paths'] = paths
            with closing(self.connect()) as conn:
                conn.execute('UPDATE scoring_jobs SET options=? WHERE id=?', (json.dumps(options, ensure_ascii=False), job_id))
                conn.commit()
            checkpoint(event)
            self._update(job_id, status='RUNNING', total=len(paths))
            versions = tool_versions(event)
            iterator = iter(paths)
            with ThreadPoolExecutor(max_workers=options['concurrency']) as pool:
                pending = {}
                write_conn = self.connect()
                def fill():
                    while len(pending) < options['concurrency']:
                        checkpoint(event)
                        path = next(iterator, None)
                        if path is None:
                            break
                        future = pool.submit(self.single, path, mode=options['mode'], expectations=options['expectations'],
                                             reference=options['reference'], cancel=event, versions=versions)
                        pending[future] = path
                fill()
                while pending:
                    checkpoint(event)
                    done, _ = wait(pending, timeout=.2, return_when=FIRST_COMPLETED)
                    try:
                        for future in done:
                            path = pending.pop(future)
                            try:
                                data = {'filepath': path, 'result': future.result(), 'error': None}
                            except AnalysisCancelled:
                                raise
                            except Exception as exc:
                                errors += 1
                                # Relative path is stored separately; avoid exposing decoder/private paths.
                                message = str(exc) if isinstance(exc, (ToolError, ValueError, FileNotFoundError)) else 'Lỗi phân tích; kết quả chưa có'
                                message = message.replace(str(self.root), '<vault>')[:1000]
                                data = {'filepath': path, 'result': None, 'error': message}
                            completed += 1
                            write_conn.execute('INSERT INTO scoring_results(job_id,filepath,payload) VALUES (?,?,?)',
                                               (job_id, path, json.dumps(data, ensure_ascii=False, allow_nan=False)))
                            write_conn.execute('UPDATE scoring_jobs SET completed=?, errors=? WHERE id=?',
                                               (completed, errors, job_id))
                    finally:
                        # Release SQLite before executor shutdown can wait for
                        # cache-writing workers, including cancellation paths.
                        write_conn.commit()
                    fill()
                write_conn.close()
                write_conn = None
            checkpoint(event)
            self._update(job_id, status='COMPLETED')
        except AnalysisCancelled:
            if write_conn is not None:
                write_conn.commit()
                write_conn.close()
                write_conn = None
            self._update(job_id, status='CANCELLED', message='Đã hủy; kết quả hoàn tất trước đó vẫn được giữ.')
        except Exception as exc:
            if write_conn is not None:
                write_conn.rollback()
                write_conn.close()
                write_conn = None
            self._update(job_id, status='FAILED', message=(str(exc).replace(str(self.root), '<vault>')[:1000] if isinstance(exc, (ToolError, ValueError, OSError)) else 'Lỗi hàng đợi'))
        finally:
            if write_conn is not None:
                write_conn.close()
            with self.lock:
                self.events.pop(job_id, None)

    def cancel(self, job_id):
        state = self.job(job_id)
        with self.lock:
            event = self.events.get(job_id)
            if event:
                # Publish cancellation before waking the worker; never overwrite a terminal state.
                with closing(self.connect()) as conn:
                    conn.execute("UPDATE scoring_jobs SET status='CANCELLING' WHERE id=? AND status IN ('QUEUED','SCANNING','RUNNING')", (job_id,))
                    conn.commit()
                event.set()
        return state

    def job(self, job_id):
        with closing(self.connect()) as conn:
            conn.row_factory = sqlite3.Row
            row = conn.execute('SELECT * FROM scoring_jobs WHERE id=?', (job_id,)).fetchone()
        if row is None:
            raise KeyError('Không tìm thấy lượt quét')
        data = dict(row)
        data['options'] = json.loads(data['options'])
        return data

    def jobs(self):
        with closing(self.connect()) as conn:
            rows = conn.execute('SELECT id FROM scoring_jobs ORDER BY rowid DESC LIMIT 30').fetchall()
        return [self.job(row[0]) for row in rows]

    def results(self, job_id, offset=0, limit=100, sort='sequence', descending=False):
        self.job(job_id)
        score = "json_extract(payload, '$.result.score')"
        coverage = "json_extract(payload, '$.result.coverage')"
        # Match dashboard warning priority without decoding every stored result in Python.
        severity = f"""CASE
            WHEN json_extract(payload, '$.error') IS NOT NULL
                OR json_extract(payload, '$.result') IS NULL
                OR json_extract(payload, '$.result.critical_failure') = 1
                OR EXISTS (SELECT 1 FROM json_each(payload, '$.result.rules') WHERE json_extract(value, '$.status') = 'FAIL')
                OR {score} < json_extract(payload, '$.result.configuration.bands[2].min') THEN 5
            WHEN EXISTS (SELECT 1 FROM json_each(payload, '$.result.rules') WHERE json_extract(value, '$.status') = 'SUSPECT')
                OR {score} < json_extract(payload, '$.result.configuration.bands[1].min') THEN 4
            WHEN EXISTS (SELECT 1 FROM json_each(payload, '$.result.rules') WHERE json_extract(value, '$.status') = 'REVIEW')
                OR json_extract(payload, '$.result.verdict') = 'REVIEW'
                OR {score} < json_extract(payload, '$.result.configuration.bands[0].min') THEN 3
            WHEN {score} IS NULL THEN 2
            WHEN {coverage} < json_extract(payload, '$.result.configuration.confidence_coverage') THEN 3
            ELSE 1 END"""
        columns = {'sequence': 'seq', 'filepath': 'filepath COLLATE NOCASE',
                   'score': score, 'coverage': coverage, 'warning': severity}
        if sort not in columns:
            raise ValueError('Cột sắp xếp không hợp lệ')
        direction = 'DESC' if descending else 'ASC'
        nulls = f'{columns[sort]} IS NULL ASC, ' if sort in ('score', 'coverage') else ''
        with closing(self.connect()) as conn:
            rows = conn.execute(f'SELECT payload FROM scoring_results WHERE job_id=? ORDER BY {nulls}{columns[sort]} {direction}, seq ASC LIMIT ? OFFSET ?',
                                (job_id, limit, offset)).fetchall()
        return [json.loads(row[0]) for row in rows]

    def updates(self, job_id, after_seq=0, limit=500):
        """Compact per-file results for incremental live UI updates."""
        self.job(job_id)
        with closing(self.connect()) as conn:
            rows = conn.execute(
                'SELECT seq,filepath,payload FROM scoring_results WHERE job_id=? AND seq>? ORDER BY seq ASC LIMIT ?',
                (job_id, after_seq, limit)).fetchall()
        out = []
        for seq, filepath, payload in rows:
            data = json.loads(payload)
            result = self._with_integrity_details(data.get('result') or {})
            out.append({
                'seq': seq,
                'filepath': filepath,
                'error': data.get('error'),
                'quality': result.get('quality') if result else None,
                'score': result.get('score') if result else None,
            })
        return out
