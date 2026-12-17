import subprocess
import sys


def _tone(path, codec):
    subprocess.run(
        ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi',
         '-i', 'sine=frequency=440:duration=1', '-c:a', codec, str(path)],
        check=True, capture_output=True, timeout=60)


def test_stream_direct_aac_and_transcoded_alac(tmp_path, monkeypatch):
    vault = tmp_path / 'vault'
    vault.mkdir()
    _tone(vault / 'aac.m4a', 'aac')
    _tone(vault / 'alac.m4a', 'alac')
    _tone(vault / 'cda.wav', 'pcm_s16le')
    monkeypatch.setenv('HIRES_VAULT_DIR', str(vault))
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'cache'))
    sys.modules.pop('app', None)
    import app as app_module
    from fastapi.testclient import TestClient

    with TestClient(app_module.app) as client:
        aac = client.get('/api/stream', params={'filepath': 'aac.m4a'})
        assert aac.status_code == 200
        assert aac.headers['content-type'] == 'audio/mp4'
        wav = client.get('/api/stream', params={'filepath': 'cda.wav'})
        assert wav.status_code == 200
        assert wav.headers['content-type'] == 'audio/wav'
        assert wav.content[:4] == b'RIFF'
        alac = client.get('/api/stream', params={'filepath': 'alac.m4a'})
        assert alac.status_code == 200
        assert alac.headers['content-type'] == 'audio/wav'
        assert alac.content[:4] == b'RIFF'
        assert len(alac.content) > 10000
