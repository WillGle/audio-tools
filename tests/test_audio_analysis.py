import sys
import pytest
from fastapi.testclient import TestClient


def _client(audio_library, tmp_path, monkeypatch):
    root, _ = audio_library
    monkeypatch.setenv('HIRES_VAULT_DIR', str(root))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    sys.modules.pop('app', None)
    import app as app_module
    return TestClient(app_module.app), app_module


def test_detailed_audio_analysis_endpoint_and_cache(audio_library, tmp_path, monkeypatch):
    client, _ = _client(audio_library, tmp_path, monkeypatch)
    with client:
        response = client.get('/api/audio-analysis', params={'filepath': 'valid_cd.flac'})
        assert response.status_code == 200, response.text
        data = response.json()
        assert data['available'] is True
        assert data['cached'] is False
        assert data['channels'] == 2
        assert data['source_sample_rate'] == 44100
        assert -30 < data['peak_dbfs'] < 0
        assert data['peak_time'] is not None
        assert data['true_peak_dbtp'] is not None
        assert data['true_peak_time'] is not None
        assert data['rms_dbfs'] is not None
        assert data['dynamic_range'] is not None
        assert data['loudness']['available'] is True
        integrated = data['loudness']['integrated_lufs']
        true_peak = data['true_peak_dbtp']
        assert integrated is not None
        assert data['loudness']['plr_db'] == pytest.approx(true_peak - integrated, abs=0.03)
        assert data['gain']['suggested_track_gain_db'] == pytest.approx(-18.0 - integrated, abs=0.03)
        assert data['gain']['after_suggested_gain_dbtp'] == pytest.approx(
            true_peak + data['gain']['suggested_track_gain_db'], abs=0.03)
        assert data['gain']['headroom_db'] == pytest.approx(-1.0 - true_peak, abs=0.03)
        assert data['gain']['album_gain_db'] is None
        assert set(data['bands']) == {'sub_bass_db', 'bass_db', 'mid_db', 'treble_db', 'ultrasonic_db'}
        assert len(data['channels_detail']) == 2
        assert [item['label'] for item in data['channels_detail']] == ['L', 'R']
        assert len(data['waveform']) == 120
        assert max(data['waveform']) == 1.0
        assert data['silence']['intro_seconds'] is not None
        assert data['clipping']['detected'] is False

        cached = client.get('/api/audio-analysis', params={'filepath': 'valid_cd.flac'}).json()
        assert cached['cached'] is True
        refreshed = client.get('/api/audio-analysis',
                               params={'filepath': 'valid_cd.flac', 'refresh': 'true'}).json()
        assert refreshed['cached'] is False
        assert client.get('/api/audio-analysis', params={'filepath': '../escape.flac'}).status_code == 403


def test_detailed_audio_analysis_detects_clipping_and_dc(audio_library, tmp_path, monkeypatch):
    client, _ = _client(audio_library, tmp_path, monkeypatch)
    with client:
        clipped = client.get('/api/audio-analysis', params={'filepath': 'clipped.flac'}).json()
        assert clipped['clipping']['detected'] is True
        assert clipped['clipping']['full_scale_samples'] > 0
        dc = client.get('/api/audio-analysis', params={'filepath': 'dc_offset.flac'}).json()
        assert abs(dc['dc_offset_percent']) > 5.0
        silence = client.get('/api/audio-analysis', params={'filepath': 'silence.flac'}).json()
        assert silence['available'] is True
        assert silence['peak_dbfs'] is None
        assert silence['clipping']['detected'] is False


def test_spectrogram_channel_variants(audio_library, tmp_path, monkeypatch):
    client, _ = _client(audio_library, tmp_path, monkeypatch)
    with client:
        for channel in ('all', 'left', 'right'):
            response = client.get('/api/spectrogram',
                                  params={'filepath': 'valid_cd.flac', 'channel': channel})
            assert response.status_code == 200, response.text
            assert response.headers['content-type'] == 'image/png'
            assert response.content.startswith(b'\x89PNG')
            assert 'max-age=3600' in response.headers['cache-control']
        assert client.get('/api/spectrogram',
                          params={'filepath': 'valid_cd.flac', 'channel': 'center'}).status_code == 400


def test_detailed_audio_analysis_includes_album_gain(audio_library, tmp_path, monkeypatch):
    import subprocess
    fixture_root, _ = audio_library
    vault = tmp_path / 'album-vault'
    album_dir = vault / 'Album thử'
    album_dir.mkdir(parents=True)
    sources = ['valid_cd.flac', 'mono.flac']
    for index, name in enumerate(sources, start=1):
        dest = album_dir / f'0{index} - {name}'
        subprocess.run([
            'ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(fixture_root / name),
            '-c:a', 'copy', '-metadata', f'title=Bài {index}', '-metadata', 'artist=Nghệ sĩ thử',
            '-metadata', 'album=Album thử', '-metadata', 'album_artist=Nghệ sĩ thử',
            '-metadata', f'track={index}', str(dest),
        ], check=True, capture_output=True, timeout=60)
    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    monkeypatch.setenv('AUDIO_TOOLS_AUTO_INDEX', '0')
    sys.modules.pop('app', None)
    import app as app_module
    with TestClient(app_module.app) as client:
        params = {'filepath': 'Album thử/01 - valid_cd.flac'}
        response = client.get('/api/audio-analysis', params=params)
        assert response.status_code == 200, response.text
        data = response.json()
        assert data['album']['album'] == 'Album thử'
        assert data['album']['track_count'] == 2
        gain = data['gain']
        assert gain['album_track_count'] == 2
        assert gain['album_gain_db'] is not None
        assert gain['album_loudness_lufs'] is not None
        assert gain['album_gain_db'] == pytest.approx(-18.0 - gain['album_loudness_lufs'], abs=0.06)
        assert gain['after_album_gain_dbtp'] == pytest.approx(
            data['true_peak_dbtp'] + gain['album_gain_db'], abs=0.03)
        # Album gain stays available from cache without rescanning.
        again = client.get('/api/audio-analysis', params=params).json()
        assert again['gain']['album_gain_db'] == pytest.approx(gain['album_gain_db'], abs=0.01)
