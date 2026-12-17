import json
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest

from core import recognizer
from core.metadata import write_metadata


RAW_FINGERPRINT = [0x12345678 + i * 7919 for i in range(60)]


def _tone(path, codec='flac'):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi',
         '-i', 'sine=frequency=440:duration=1', '-c:a', codec, str(path)],
        check=True, capture_output=True, timeout=60)


def _fake_fingerprint(path):
    return {
        'duration': 30.0,
        'raw_ints': list(RAW_FINGERPRINT),
        'is_available': True,
        'sample_count': len(RAW_FINGERPRINT),
    }


def _fake_compact(path):
    return {'duration': 30.0, 'fingerprint': 'AQADtE0iSZQo', 'is_available': True}


def _install_fake_tools(monkeypatch):
    monkeypatch.setattr(recognizer, 'get_fpcalc_path', lambda: '/usr/bin/fpcalc')
    monkeypatch.setattr(recognizer, 'get_audio_fingerprint', _fake_fingerprint)
    monkeypatch.setattr(recognizer, 'get_compact_fingerprint', _fake_compact)


def _wait_index(service, timeout=5.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        status = service.status()
        if not status['index']['running']:
            return status
        time.sleep(0.02)
    raise AssertionError('indexing did not finish')


def test_local_index_recognizes_untagged_file(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    vault = tmp_path / 'vault'
    known = vault / 'Artist' / 'Album' / '01 - Known Song.flac'
    unknown = vault / '1031397141092101123.flac'
    _tone(known)
    write_metadata(known, {
        'title': 'Known Song', 'artist': 'Known Artist', 'albumartist': 'Known Artist',
        'album': 'Known Album', 'track': '1/10', 'year': '2024', 'genre': 'Pop',
        'composer': 'Writer',
    })
    _tone(unknown)

    service = recognizer.RecognitionService(vault, tmp_path / 'cache')
    service.start_index()
    status = _wait_index(service)
    assert status['indexed_count'] == 1  # untagged files are not useful candidates
    assert status['index']['failed'] == 0
    assert status['fpcalc_available'] is True

    result = service.recognize('1031397141092101123.flac', online=False)
    assert result['success'] is True
    assert result['online_status']['configured'] is False
    assert result['online_status']['attempted'] is False
    assert len(result['local']) == 1
    candidate = result['local'][0]
    assert candidate['source'] == 'local'
    assert candidate['title'] == 'Known Song'
    assert candidate['artist'] == 'Known Artist'
    assert candidate['album'] == 'Known Album'
    assert candidate['track'] == '1'
    assert candidate['year'] == '2024'
    assert candidate['match_pct'] == 100.0
    assert result['candidates'][0]['title'] == 'Known Song'

    # A newly tagged file becomes searchable immediately after a metadata edit.
    write_metadata(unknown, {'title': 'Now Tagged', 'artist': 'New Artist'})
    assert service.sync_after_metadata_edit('1031397141092101123.flac') is True
    assert service.status()['indexed_count'] == 2
    moved_to = vault / 'Moved' / 'Known Song.flac'
    moved_to.parent.mkdir()
    known.rename(moved_to)
    service.remap_moved([('Artist/Album/01 - Known Song.flac', 'Moved/Known Song.flac')])
    result = service.recognize('1031397141092101123.flac', online=False)
    assert any(item['filepath'] == 'Moved/Known Song.flac' for item in result['local'])


def test_online_acoustid_lookup_parses_candidates(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    vault = tmp_path / 'vault'
    vault.mkdir()
    query = vault / 'mystery.flac'
    query.write_bytes(b'not-real-audio')
    service = recognizer.RecognitionService(vault, tmp_path / 'cache')
    recognizer.write_recognition_config(tmp_path / 'cache', 'testclientkey')
    captured = {}

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps({
                'status': 'ok',
                'results': [{
                    'id': 'acoustid-1',
                    'score': 0.93,
                    'recordings': [{
                        'id': 'rec-1',
                        'title': 'Recognized Song',
                        'duration': 185,
                        'artists': [{'name': 'Singer One'}, {'name': 'Singer Two'}],
                        'releasegroups': [
                            {'title': 'Recognized Album', 'first-release-date': '2022-05-01'},
                        ],
                    }],
                }],
            }).encode()

    def fake_urlopen(request, timeout=12):
        captured['url'] = request.full_url
        captured['data'] = request.data.decode('utf-8')
        captured['timeout'] = timeout
        return FakeResponse()

    monkeypatch.setattr(recognizer.urllib.request, 'urlopen', fake_urlopen)
    result = service.recognize('mystery.flac', online=True)
    assert result['online_status']['configured'] is True
    assert result['online_status']['attempted'] is True
    assert result['online_status']['error'] is None
    assert len(result['online']) == 1
    candidate = result['online'][0]
    assert candidate['source'] == 'acoustid'
    assert candidate['title'] == 'Recognized Song'
    assert candidate['artist'] == 'Singer One, Singer Two'
    assert candidate['album'] == 'Recognized Album'
    assert candidate['year'] == '2022'
    assert candidate['match_pct'] == 93.0
    assert captured['url'] == recognizer.ACOUSTID_LOOKUP_URL
    assert 'client=testclientkey' in captured['data']
    assert 'fingerprint=AQADtE0iSZQo' in captured['data']
    assert 'duration=30' in captured['data']
    assert 'mystery.flac' not in captured['data']


def test_online_lookup_is_skipped_on_strong_local_match_and_errors_are_soft(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    vault = tmp_path / 'vault'
    known = vault / 'known.flac'
    query = vault / 'unknown.flac'
    _tone(known)
    write_metadata(known, {'title': 'Known', 'artist': 'Artist'})
    _tone(query)
    cache = tmp_path / 'cache'
    recognizer.write_recognition_config(cache, 'testclientkey')
    service = recognizer.RecognitionService(vault, cache)
    service.start_index()
    _wait_index(service)

    def fail_urlopen(*args, **kwargs):
        raise AssertionError('online lookup should be skipped for a strong local match')

    monkeypatch.setattr(recognizer.urllib.request, 'urlopen', fail_urlopen)
    result = service.recognize('unknown.flac', online=True)
    assert result['online_status']['skipped'] == 'local_match'
    assert result['online_status']['attempted'] is False
    assert len(result['local']) == 1

    # Without a local match, an online network error must not hide local results.
    query2 = vault / 'unknown2.flac'
    _tone(query2)
    with service.connect() as conn:
        conn.execute('DELETE FROM fingerprints')
        conn.commit()

    def failing_urlopen(request, timeout=12):
        raise recognizer.urllib.error.URLError('offline')

    monkeypatch.setattr(recognizer.urllib.request, 'urlopen', failing_urlopen)
    result = service.recognize('unknown2.flac', online=True)
    assert result['success'] is True
    assert result['online_status']['attempted'] is True
    assert 'AcoustID' in result['online_status']['error']
    assert result['local'] == []
    assert result['online'] == []


def test_recognition_config_validation_and_api(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    vault = tmp_path / 'vault'
    vault.mkdir()
    (vault / 'unknown.flac').write_bytes(b'not-real-audio')
    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    with TestClient(app_module.app) as client:
        status = client.get('/api/recognize/status')
        assert status.status_code == 200
        body = status.json()
        assert body['fpcalc_available'] is True
        assert body['online_configured'] is False
        assert body['indexed_count'] == 0

        bad = client.post('/api/recognize/config', json={'client_key': 'bad key!'})
        assert bad.status_code == 400
        saved = client.post('/api/recognize/config', json={'client_key': 'abc123key'})
        assert saved.status_code == 200
        assert saved.json()['online_configured'] is True
        assert saved.json()['client_key_saved'] is True
        assert saved.json()['client_key_hint'] == '3key'

        result = client.post('/api/recognize', json={'filepath': 'unknown.flac', 'online': False})
        assert result.status_code == 200
        assert result.json()['success'] is True
        assert result.json()['candidates'] == []
        assert result.json()['online_status']['attempted'] is False

        escape = client.post('/api/recognize', json={'filepath': '../outside.flac', 'online': False})
        assert escape.status_code == 403
        missing = client.post('/api/recognize', json={'filepath': 'missing.flac', 'online': False})
        assert missing.status_code == 404

        cleared = client.delete('/api/recognize/config')
        assert cleared.status_code == 200
        assert cleared.json()['online_configured'] is False


def test_recognition_config_env_key_precedence(tmp_path, monkeypatch):
    monkeypatch.setenv('ACOUSTID_CLIENT_KEY', 'envkey9999')
    recognizer.write_recognition_config(tmp_path, 'savedkey')
    config = recognizer.public_recognition_config(tmp_path)
    assert config['online_configured'] is True
    assert config['client_key_source'] == 'env'
    assert config['client_key_saved'] is True
    assert config['client_key_hint'] == '9999'
    with pytest.raises(ValueError):
        recognizer.write_recognition_config(tmp_path, 'x')


def test_recognition_defaults_and_toggle_api(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    vault = tmp_path / 'vault'
    vault.mkdir()
    (vault / 'unknown.flac').write_bytes(b'not-real-audio')
    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    defaults = recognizer.read_recognition_config(tmp_path / 'fresh-cache')
    assert defaults['enabled'] is True
    assert defaults['auto_index'] is True
    assert defaults['online_lookup'] is True
    assert defaults['auto_recognize'] is True

    with TestClient(app_module.app) as client:
        status = client.get('/api/recognize/status').json()
        assert status['enabled'] is True
        assert status['auto_index'] is True
        assert status['online_lookup'] is True
        assert status['auto_recognize'] is True

        disabled = client.post('/api/recognize/config', json={'enabled': False})
        assert disabled.status_code == 200
        assert disabled.json()['enabled'] is False
        assert disabled.json()['client_key_saved'] is False
        off = client.post('/api/recognize', json={'filepath': 'unknown.flac', 'online': False})
        assert off.status_code == 400
        assert 'đang tắt' in off.json()['detail']

        updated = client.post('/api/recognize/config', json={
            'enabled': True, 'auto_index': False, 'online_lookup': False, 'auto_recognize': False,
        })
        assert updated.status_code == 200
        body = updated.json()
        assert body['enabled'] is True
        assert body['auto_index'] is False
        assert body['online_lookup'] is False
        assert body['auto_recognize'] is False
        # Saving a key does not reset feature toggles.
        saved = client.post('/api/recognize/config', json={'client_key': 'savedkey1'}).json()
        assert saved['client_key_saved'] is True
        assert saved['auto_index'] is False
        assert saved['online_lookup'] is False
        # Deleting the key also keeps feature toggles.
        cleared = client.delete('/api/recognize/config').json()
        assert cleared['online_configured'] is False
        assert cleared['enabled'] is True
        assert cleared['auto_recognize'] is False


def test_index_cancel_reports_stopped_progress(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    vault = tmp_path / 'vault'
    vault.mkdir()
    base = vault / 'base.flac'
    _tone(base)
    for index in range(3):
        path = vault / f'track_{index}.flac'
        shutil.copyfile(base, path)
        write_metadata(path, {'title': f'Track {index}', 'artist': 'Artist'})
    base.unlink()
    gate = threading.Event()
    entered = threading.Event()
    calls = []

    def blocking_fingerprint(path):
        calls.append(path)
        if len(calls) == 1:
            entered.set()
            gate.wait(2)
        return _fake_fingerprint(path)

    monkeypatch.setattr(recognizer, 'get_audio_fingerprint', blocking_fingerprint)
    service = recognizer.RecognitionService(vault, tmp_path / 'cache')
    service.start_index()
    assert entered.wait(2)
    service.stop_index()
    gate.set()
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        status = service.status()
        if not status['index']['running']:
            break
        time.sleep(0.02)
    assert status['index']['cancelled'] is True
    assert status['index']['processed'] < status['index']['total']
    assert status['indexed_count'] == 1
    assert status['last_indexed_at'] is None

    service.start_index()
    status = _wait_index(service)
    assert status['index']['cancelled'] is False
    assert status['index']['processed'] == 3
    assert status['indexed_count'] == 3
    assert status['last_indexed_at'] is not None


def test_index_restarts_when_started_while_stopping(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    vault = tmp_path / 'vault'
    vault.mkdir()
    base = vault / 'base.flac'
    _tone(base)
    for index in range(3):
        path = vault / f'track_{index}.flac'
        shutil.copyfile(base, path)
        write_metadata(path, {'title': f'Track {index}', 'artist': 'Artist'})
    base.unlink()
    gate = threading.Event()
    entered = threading.Event()
    calls = []

    def blocking_fingerprint(path):
        calls.append(path)
        if len(calls) == 1:
            entered.set()
            gate.wait(2)
        return _fake_fingerprint(path)

    monkeypatch.setattr(recognizer, 'get_audio_fingerprint', blocking_fingerprint)
    service = recognizer.RecognitionService(vault, tmp_path / 'cache')
    service.start_index()
    assert entered.wait(2)
    service.stop_index()
    service.start_index()
    gate.set()
    deadline = time.monotonic() + 8
    status = service.status()
    while time.monotonic() < deadline:
        status = service.status()
        if (not status['index']['running'] and status['index']['processed'] == 3
                and status['indexed_count'] == 3 and status['last_indexed_at']):
            break
        time.sleep(0.02)
    assert status['index']['cancelled'] is False
    assert status['index']['processed'] == 3
    assert status['indexed_count'] == 3
    assert status['last_indexed_at'] is not None


def test_auto_index_runs_by_default_and_respects_toggle(tmp_path, monkeypatch):
    _install_fake_tools(monkeypatch)
    monkeypatch.delenv('ACOUSTID_CLIENT_KEY', raising=False)
    vault = tmp_path / 'vault'
    known = vault / 'known.flac'
    _tone(known)
    write_metadata(known, {'title': 'Known', 'artist': 'Artist'})
    cache = tmp_path / 'cache'
    service = recognizer.RecognitionService(vault, cache)
    service.auto_index_if_enabled()
    status = _wait_index(service)
    assert status['indexed_count'] == 1
    assert status['last_indexed_at'] is not None

    # Turning auto_index off prevents automatic runs on the next start.
    recognizer.update_recognition_config(cache, auto_index=False)
    second = recognizer.RecognitionService(vault, cache)
    status = second.auto_index_if_enabled()
    assert status['auto_index'] is False
    assert status['index']['running'] is False

    # Turning recognition off also blocks automatic indexing.
    recognizer.update_recognition_config(cache, enabled=False, auto_index=True)
    third = recognizer.RecognitionService(vault, cache)
    status = third.auto_index_if_enabled()
    assert status['enabled'] is False
    assert status['index']['running'] is False
