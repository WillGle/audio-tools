import subprocess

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
