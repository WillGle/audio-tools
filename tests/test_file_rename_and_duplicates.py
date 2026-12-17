import subprocess
import sys

import pytest

from core.dedup import scan_duplicates
from core.duplicate_review import save_keeper
from core.file_ops import rename_file, validate_new_filename


def _tone(path, frequency=440, codec='flac'):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi',
         '-i', f'sine=frequency={frequency}:duration=1', '-c:a', codec, str(path)],
        check=True, capture_output=True, timeout=60)


def test_validate_new_filename_preserves_audio_extension():
    assert validate_new_filename('  Bài mới  ', '.flac') == 'Bài mới.flac'
    assert validate_new_filename('Bài mới.FLAC', '.flac') == 'Bài mới.flac'
    for bad in ('', '  ', '.', '..', '.hidden.flac', 'a/b.flac', 'a\\b.flac',
                'bad:name.flac', 'missing-ext.mp3', 'trailing.', 'CON.flac'):
        with pytest.raises(ValueError):
            validate_new_filename(bad, '.flac')


def test_duplicate_name_keeper_persists_and_validates_membership(tmp_path, monkeypatch):
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    vault = tmp_path / 'vault'
    first = vault / 'Album A' / 'Same Name.mp3'
    second = vault / 'Album B' / 'Same Name.mp3'
    _tone(first, 440, 'libmp3lame')
    _tone(second, 660, 'libmp3lame')

    report = scan_duplicates(vault, force_refresh=True)
    group = next(g for g in report['name_duplicates'] if g['filename'] == 'Same Name.mp3')
    assert group['review_keeper'] is None
    key = group['review_key']
    chosen = group['files'][1]['path']

    saved = save_keeper(vault, key, chosen)
    assert saved['review_keeper'] == chosen
    refreshed = next(g for g in scan_duplicates(vault)['name_duplicates']
                     if g['review_key'] == key)
    assert refreshed['review_keeper'] == chosen

    with pytest.raises(ValueError):
        save_keeper(vault, key, 'Album A/Not In Group.mp3')
    with pytest.raises(ValueError):
        save_keeper(vault, 'stale-key', chosen)

    cleared = save_keeper(vault, key, None)
    assert cleared['review_keeper'] is None
    refreshed = next(g for g in scan_duplicates(vault)['name_duplicates']
                     if g['review_key'] == key)
    assert refreshed['review_keeper'] is None


def test_rename_api_journal_validation_and_remap(tmp_path, monkeypatch):
    vault = tmp_path / 'vault'
    folder = vault / 'Album'
    first = folder / '01 - old.flac'
    second = folder / '02 - keep.flac'
    _tone(first, 440)
    _tone(second, 660)
    (tmp_path / 'outside.flac').write_bytes(b'not in vault')

    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    with TestClient(app_module.app) as client:
        initial = client.get('/api/library', params={'refresh': 'true'}).json()
        assert 'Album/01 - old.flac' in {t['path'] for t in initial['tracks']}
        analyzed = client.post('/api/scoring/analyze', json={
            'filepath': 'Album/01 - old.flac', 'mode': 'FAST'})
        assert analyzed.status_code == 200, analyzed.text

        renamed = client.post('/api/files/rename', json={
            'filepath': 'Album/01 - old.flac',
            'filename': '01 - Tên mới',
        })
        assert renamed.status_code == 200, renamed.text
        payload = renamed.json()
        assert payload['success'] is True
        assert payload['old_path'] == 'Album/01 - old.flac'
        assert payload['new_path'] == 'Album/01 - Tên mới.flac'
        assert not first.exists() and (folder / '01 - Tên mới.flac').is_file()
        assert (vault / '.metadata_organize_rollback.json').is_file()
        library = client.get('/api/library', params={'refresh': 'true'}).json()
        paths = {t['path'] for t in library['tracks']}
        assert 'Album/01 - Tên mới.flac' in paths
        assert 'Album/01 - old.flac' not in paths
        after_track = client.get('/api/track', params={'filepath': 'Album/01 - Tên mới.flac'})
        assert after_track.status_code == 200
        assert after_track.json()['result'] is not None
        assert after_track.json()['result']['filename'] == '01 - Tên mới.flac'

        conflict = client.post('/api/files/rename', json={
            'filepath': 'Album/02 - keep.flac', 'filename': '01 - Tên mới.flac'})
        assert conflict.status_code == 409
        assert (folder / '02 - keep.flac').is_file()
        assert (folder / '01 - Tên mới.flac').is_file()

        for body, status in [
            ({'filepath': 'Album/02 - keep.flac', 'filename': '../escape.flac'}, 400),
            ({'filepath': 'Album/02 - keep.flac', 'filename': 'changed.mp3'}, 400),
            ({'filepath': 'Album/02 - keep.flac', 'filename': '02 - keep.flac'}, 400),
            ({'filepath': '../outside.flac', 'filename': 'escape.flac'}, 403),
        ]:
            response = client.post('/api/files/rename', json=body)
            assert response.status_code == status, (body, response.status_code, response.text)

        rolled = client.post('/api/organize/rollback', json={})
        assert rolled.status_code == 200
        assert rolled.json()['success'] is True
        assert first.is_file() and not (folder / '01 - Tên mới.flac').exists()


def test_duplicate_keeper_api_round_trip(tmp_path, monkeypatch):
    vault = tmp_path / 'vault'
    _tone(vault / 'Folder A' / 'Same Song.mp3', 440, 'libmp3lame')
    _tone(vault / 'Folder B' / 'Same Song.mp3', 660, 'libmp3lame')
    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    with TestClient(app_module.app) as client:
        report = client.get('/api/duplicates').json()
        group = next(g for g in report['name_duplicates'] if g['filename'] == 'Same Song.mp3')
        key = group['review_key']
        chosen = group['files'][1]['path']
        assert group['review_keeper'] is None
        saved = client.post('/api/duplicates/keeper', json={
            'group_key': key, 'filepath': chosen})
        assert saved.status_code == 200, saved.text
        assert saved.json()['review_keeper'] == chosen
        refreshed = next(g for g in client.get('/api/duplicates').json()['name_duplicates']
                         if g['review_key'] == key)
        assert refreshed['review_keeper'] == chosen
        bad = client.post('/api/duplicates/keeper', json={
            'group_key': key, 'filepath': 'Folder A/Missing.mp3'})
        assert bad.status_code == 409
        cleared = client.post('/api/duplicates/keeper', json={
            'group_key': key, 'filepath': None})
        assert cleared.status_code == 200
        assert cleared.json()['review_keeper'] is None


def test_rename_rejects_symlink_source(tmp_path):
    vault = tmp_path / 'vault'
    target = vault / 'Album' / 'real.flac'
    _tone(target, 440)
    link = vault / 'Album' / 'link.flac'
    link.symlink_to(target)
    with pytest.raises(ValueError):
        rename_file(vault, 'Album/link.flac', 'Renamed.flac')
    assert target.is_file() and link.is_symlink()
