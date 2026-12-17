import subprocess
import sys
import time

from core.metadata import read_metadata, write_metadata


def _tone(path, codec='flac'):
    subprocess.run(
        ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi',
         '-i', 'sine=frequency=440:duration=1', '-c:a', codec, str(path)],
        check=True, capture_output=True, timeout=60)


def test_read_existing_tags_even_when_title_missing(tmp_path):
    path = tmp_path / 'random_download_name.flac'
    _tone(path)
    write_metadata(path, {
        'artist': 'Ban nhạc', 'album': 'Album thử', 'albumartist': 'Ban nhạc',
        'track': '3/12', 'disc': '1', 'year': '2024', 'genre': 'Pop', 'composer': 'Nhạc sĩ',
    })
    data = read_metadata(path)
    assert data['editable'] is True
    assert data['fields']['title'] == ''
    assert data['fields']['artist'] == 'Ban nhạc'
    assert data['fields']['album'] == 'Album thử'
    assert data['fields']['albumartist'] == 'Ban nhạc'
    assert data['fields']['track'] == '3/12'
    assert data['fields']['disc'] == '1'
    assert data['fields']['year'] == '2024'
    assert data['fields']['genre'] == 'Pop'
    assert data['fields']['composer'] == 'Nhạc sĩ'
    assert data['filename_title'] == 'random_download_name'
    assert data['raw_tags']

    updated = write_metadata(path, {'title': 'Tên bài đã khôi phục', 'track': '4'})
    assert updated['fields']['title'] == 'Tên bài đã khôi phục'
    assert updated['fields']['track'] == '4/12'
    assert updated['fields']['artist'] == 'Ban nhạc'


def test_write_metadata_validates_and_clears_fields(tmp_path):
    path = tmp_path / 'tone.wav'
    _tone(path, 'pcm_s16le')
    result = write_metadata(path, {
        'title': 'WAV title', 'artist': 'Artist', 'album': 'Album',
        'track': '2/8', 'disc': '1/2', 'year': '2023', 'genre': 'Jazz', 'composer': 'Composer',
    })
    assert result['fields']['title'] == 'WAV title'
    assert result['fields']['track'] == '2/8'
    assert result['fields']['year'] == '2023'
    assert result['fields']['genre'] == 'Jazz'
    assert result['fields']['composer'] == 'Composer'
    cleared = write_metadata(path, {'title': '', 'artist': '', 'track': '', 'year': '', 'genre': '', 'composer': ''})
    assert cleared['fields']['title'] == ''
    assert cleared['fields']['artist'] == ''
    assert cleared['fields']['track'] == ''
    assert cleared['fields']['year'] == ''
    assert cleared['fields']['genre'] == ''
    assert cleared['fields']['composer'] == ''
    for bad in ({'track': 'abc'}, {'year': '24'}, {'unknown': 'x'}):
        try:
            write_metadata(path, bad)
        except ValueError:
            pass
        else:
            raise AssertionError(f'expected ValueError for {bad}')


def test_refresh_file_stat_keeps_existing_quality_result(tmp_path, monkeypatch):
    from core.audio_scoring.service import AnalysisService
    path = tmp_path / 'song.flac'
    _tone(path)
    svc = AnalysisService(tmp_path, tmp_path / 'cache' / 'analysis.sqlite')
    job = svc.submit(['song.flac'], mode='BALANCED', concurrency=1)
    for _ in range(300):
        if svc.job(job)['status'] == 'COMPLETED':
            break
        time.sleep(.05)
    before = svc.saved_result('song.flac')
    assert before is not None
    write_metadata(path, {'title': 'Đã đổi tên'})
    assert svc.saved_result('song.flac') is None
    assert svc.refresh_file_stat('song.flac') is True
    after = svc.saved_result('song.flac')
    assert after is not None
    assert after['quality']['code'] == before['quality']['code']


def test_metadata_api_endpoints(tmp_path, monkeypatch):
    vault = tmp_path / 'vault'
    vault.mkdir()
    path = vault / 'missing_title.mp3'
    _tone(path, 'libmp3lame')
    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    with TestClient(app_module.app) as client:
        got = client.get('/api/metadata', params={'filepath': 'missing_title.mp3'})
        assert got.status_code == 200
        assert got.json()['fields']['title'] == ''
        saved = client.post('/api/metadata', json={
            'filepath': 'missing_title.mp3',
            'fields': {'title': 'Tìm thấy tên', 'artist': 'Ca sĩ'},
        })
        assert saved.status_code == 200
        assert saved.json()['success'] is True
        assert saved.json()['metadata']['fields']['title'] == 'Tìm thấy tên'
        bad = client.post('/api/metadata', json={
            'filepath': 'missing_title.mp3', 'fields': {'track': 'x'}})
        assert bad.status_code == 400
        escaped = client.get('/api/metadata', params={'filepath': '../outside.mp3'})
        assert escaped.status_code == 403
        preview = client.post('/api/organize/preview', json={})
        assert preview.status_code == 200, preview.text
        plan_id = preview.json()['plan_id']
        assert (tmp_path / 'cache' / 'metadata_organize_plan.json').exists()
        saved_again = client.post('/api/metadata', json={
            'filepath': 'missing_title.mp3', 'fields': {'title': 'Tên mới hơn'}})
        assert saved_again.status_code == 200
        assert not (tmp_path / 'cache' / 'metadata_organize_plan.json').exists()
        stale = client.post('/api/organize/conflicts', json={'plan_id': plan_id})
        assert stale.status_code == 409
