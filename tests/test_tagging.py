import subprocess
import sys

from mediafile import MediaFile


def test_apply_and_revert_quality_tag_on_wav(tmp_path, monkeypatch):
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    wav = tmp_path / 'tone.wav'
    subprocess.run(
        ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi',
         '-i', 'sine=frequency=440:duration=1', '-c:a', 'pcm_s16le', str(wav)],
        check=True, capture_output=True, timeout=60)
    from core.tagger import apply_audiophile_tags, revert_audiophile_tags
    audit = {
        'dynamic_range': {},
        'vault_tier': {'badge': 'Lossless CD'},
        'loudness': {},
    }
    ok, message = apply_audiophile_tags(str(wav), audit)
    assert ok, message
    audio = MediaFile(str(wav))
    assert 'Lossless CD' in (audio.comments or '')
    assert 'Lossless CD' in (audio.hires_status or '')
    assert audio.hires_verified == 'UNVERIFIED'

    ok, message = revert_audiophile_tags(str(wav))
    assert ok, message
    restored = MediaFile(str(wav))
    assert not (restored.comments or '')
    assert not (restored.hires_status or '')
    assert not (restored.hires_verified or '')

    full_audit = {
        'dynamic_range': {'dr_score': 8},
        'vault_tier': {'badge': 'Lossless CD'},
        'loudness': {
            'replaygain_track_gain': '+1.23 dB',
            'replaygain_track_peak': 0.5,
            'r128_track_gain': '-2.00 dB',
        },
    }
    ok, message = apply_audiophile_tags(str(wav), full_audit)
    assert ok, message
    audio = MediaFile(str(wav))
    assert audio.dynamic_range == 'DR8'
    assert audio.rg_track_gain == 1.23
    assert audio.rg_track_peak == 0.5
    assert audio.r128_track_gain == -2.0
    ok, message = revert_audiophile_tags(str(wav))
    assert ok, message


def _make_wav(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi',
         '-i', 'sine=frequency=440:duration=1', '-c:a', 'pcm_s16le', str(path)],
        check=True, capture_output=True, timeout=60)
    return path


def test_tag_backup_follows_rename(tmp_path, monkeypatch):
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    vault = tmp_path / 'vault'
    old = _make_wav(vault / 'Album' / 'old.wav')
    from core.tagger import apply_audiophile_tags, remap_tag_backups, revert_audiophile_tags
    ok, message = apply_audiophile_tags(str(old), {
        'dynamic_range': {},
        'vault_tier': {'badge': 'Lossless CD'},
        'loudness': {},
    })
    assert ok, message
    assert 'Lossless CD' in (MediaFile(str(old)).comments or '')
    new = old.with_name('new.wav')
    old.rename(new)
    assert remap_tag_backups(vault, [('Album/old.wav', 'Album/new.wav')]) == 1
    ok, message = revert_audiophile_tags(str(new))
    assert ok, message
    restored = MediaFile(str(new))
    assert not (restored.comments or '')
    assert not (restored.hires_status or '')
    assert not (restored.hires_verified or '')


def test_rollback_all_keeps_quality_result_attached(tmp_path, monkeypatch):
    vault = tmp_path / 'vault'
    wav = _make_wav(vault / 'tone.wav')
    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    with TestClient(app_module.app) as client:
        analyzed = client.post('/api/scoring/analyze', json={
            'filepath': 'tone.wav', 'mode': 'BALANCED'})
        assert analyzed.status_code == 200, analyzed.text
        applied = client.post('/api/tag/apply', json={'filepath': 'tone.wav', 'mode': 'quality'})
        assert applied.status_code == 200 and applied.json()['success'] is True
        rolled = client.post('/api/tag/rollback-all', json={})
        assert rolled.status_code == 200 and rolled.json()['reverted_count'] == 1
        track = client.get('/api/track', params={'filepath': 'tone.wav'})
        assert track.status_code == 200
        assert track.json()['result'] is not None
        assert track.json()['result']['quality'] is not None
        assert not (MediaFile(str(wav)).comments or '')
