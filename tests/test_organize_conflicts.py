import shutil
import sys
import time
from pathlib import Path

from mutagen.flac import FLAC

from core.organize_conflicts import evaluate_conflicts, quality_rank


def make_tagged(source, destination, **tags):
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, destination)
    audio = FLAC(destination)
    for key, value in tags.items():
        audio[key] = [value]
    audio.save()
    return destination


def wait_job(client, job_id, timeout=120):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        job = client.get(f'/api/scoring/jobs/{job_id}').json()
        if job['status'] in ('COMPLETED', 'FAILED', 'CANCELLED', 'INTERRUPTED'):
            return job
        time.sleep(.1)
    raise AssertionError('scoring job timeout')


def test_quality_rank_orders_lossless_hires_lossy_and_fake():
    lossless = {'code': 'CD_LOSSLESS', 'group': 'lossless', 'score': 100,
                'sample_rate': 44100, 'bit_depth': 16}
    hires = {'code': 'HIRES_OK', 'group': 'hires', 'score': 100,
             'sample_rate': 96000, 'bit_depth': 24}
    fake = {'code': 'FAKE_HIRES_PADDING', 'group': 'fake', 'score': 78.2,
            'sample_rate': 44100, 'bit_depth': 24}
    lossless_100 = {'code': 'LOSSY', 'group': 'lossy', 'score': 100,
                    'sample_rate': 44100, 'bit_depth': 16, 'duration': 200}
    assert quality_rank(hires) > quality_rank(lossless) > quality_rank(fake) > quality_rank(lossless_100)
    low = quality_rank(lossless_100, int(128000 * 200 / 8))
    high = quality_rank(lossless_100, int(320000 * 200 / 8))
    assert high > low


def test_conflict_evaluation_marks_unchecked_and_ties(tmp_path):
    (tmp_path / 'source.flac').write_bytes(b'x')
    (tmp_path / 'Album').mkdir()
    (tmp_path / 'Album' / '04 - Song.flac').write_bytes(b'y')
    plan = {'items': [{
        'original_path': 'source.flac',
        'dest_path': 'Album/04 - Song.flac',
        'status': 'CONFLICT',
        'title': 'Song', 'artist': 'Artist', 'album': 'Album', 'track': '4',
    }]}
    same_quality = {'quality': {'code': 'CD_LOSSLESS', 'group': 'lossless',
                                'label': 'Lossless CD', 'tone': 'ok', 'score': 100},
                    'score': 100, 'claims': {'container_assertions': {
                        'codec': 'flac', 'sample_rate': 44100, 'bit_depth': 16}}}
    unchecked = evaluate_conflicts(tmp_path, plan, lambda path: None)
    assert unchecked['groups'][0]['status'] == 'unchecked'
    assert unchecked['groups'][0]['remove_paths'] == []
    tie = evaluate_conflicts(tmp_path, plan, lambda path: same_quality)
    assert tie['groups'][0]['status'] == 'tie'
    assert tie['groups'][0]['keep_path'] is None
    assert tie['groups'][0]['remove_paths'] == []


def test_organize_conflict_quality_check_resolve_and_rollback(audio_library, tmp_path, monkeypatch):
    root, manifest = audio_library
    good = root / manifest['valid_cd']['path']
    padded = root / manifest['padded_24']['path']
    vault = tmp_path / 'vault'
    source = make_tagged(good, vault / 'messy_old' / 'Shape Of You.flac',
                         title='Shape Of You', artist='Ed Sheeran', album='Divide', tracknumber='4')
    destination = make_tagged(padded, vault / 'Divide' / '04 - Shape Of You.flac',
                              title='Shape Of You', artist='Ed Sheeran', album='Divide', tracknumber='4')
    assert destination.is_file()

    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    with TestClient(app_module.app) as client:
        plan = client.post('/api/organize/preview', json={}).json()
        plan_id = plan['plan_id']
        item = next(x for x in plan['items'] if x['original_path'] == 'messy_old/Shape Of You.flac')
        assert item['status'] == 'CONFLICT'
        assert item['dest_path'] == 'Divide/04 - Shape Of You.flac'

        before = client.post('/api/organize/conflicts', json={'plan_id': plan_id}).json()
        group = before['groups'][0]
        assert group['status'] == 'unchecked'
        assert group['dest_path'] == 'Divide/04 - Shape Of You.flac'
        assert {entry['path'] for entry in group['files']} == {
            'messy_old/Shape Of You.flac', 'Divide/04 - Shape Of You.flac'}
        refused = client.post('/api/organize/conflicts/resolve', json={
            'plan_id': plan_id, 'dest_path': group['dest_path']})
        assert refused.status_code == 409

        job = client.post('/api/organize/quality-check', json={'plan_id': plan_id})
        assert job.status_code == 200, job.text
        payload = job.json()
        assert payload['total'] == 2
        finished = wait_job(client, payload['job_id'])
        assert finished['status'] == 'COMPLETED'
        assert finished['completed'] == 2

        checked = client.post('/api/organize/conflicts', json={'plan_id': plan_id}).json()
        group = checked['groups'][0]
        assert group['status'] == 'ready'
        assert group['keep_path'] == 'messy_old/Shape Of You.flac'
        assert group['remove_paths'] == ['Divide/04 - Shape Of You.flac']
        labels = {entry['path']: entry['quality']['label'] for entry in group['files']}
        assert 'Lossless' in labels['messy_old/Shape Of You.flac']
        assert 'Fake' in labels['Divide/04 - Shape Of You.flac']

        resolved = client.post('/api/organize/conflicts/resolve', json={
            'plan_id': plan_id, 'dest_path': group['dest_path']})
        assert resolved.status_code == 200, resolved.text
        result = resolved.json()
        assert result['success'] is True
        assert result['archived_count'] == 1
        assert result['conflicts']['groups'] == []
        new_plan = result['plan']
        moved_item = next(x for x in new_plan['items']
                          if x['original_path'] == 'messy_old/Shape Of You.flac')
        assert moved_item['status'] == 'READY'
        assert moved_item['dest_path'] == 'Divide/04 - Shape Of You.flac'
        assert source.is_file()
        assert not destination.exists()
        archived = list(vault.glob('_Duplicates_Archive/*/Divide/04 - Shape Of You.flac'))
        assert len(archived) == 1

        restored = client.post('/api/duplicates/rollback', json={})
        assert restored.status_code == 200
        assert restored.json()['restored_count'] == 1
        assert destination.is_file()
