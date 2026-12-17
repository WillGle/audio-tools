import shutil
from pathlib import Path

import pytest
from mutagen.flac import FLAC

from core.library import scan_library
from core.organizer import DEFAULT_FILENAME_FORMAT, metadata_plan, edit_proposed_filename


def make_track(source, destination: Path, **tags):
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, destination)
    audio = FLAC(destination)
    for key, value in tags.items():
        audio[key] = [value]
    audio.save()
    return destination


def test_collaboration_album_without_albumartist_stays_under_one_various_artists_folder(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / 'b.flac', title='Bài B', artist='Ca sĩ B',
               album='Album Hợp Tác', date='2024')
    make_track(source, downloads / 'c.flac', title='Bài C', artist='Ca sĩ C',
               album='Album Hợp Tác', date='2024')

    plan = metadata_plan(tmp_path, 'Downloads', DEFAULT_FILENAME_FORMAT)
    assert plan['counts']['READY'] == 2
    dests = sorted(item['dest_path'] for item in plan['items'])
    assert dests == ['Album Hợp Tác/Bài B.flac',
                     'Album Hợp Tác/Bài C.flac']
    assert all(item['album_artist'] == 'Various Artists' for item in plan['items'])


def test_explicit_albumartist_groups_album_and_track_artist_is_not_a_folder(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / '01.flac', title='Mở đầu', artist='Ca sĩ A',
               albumartist='Ban nhạc Chính', album='Album Chung', tracknumber='1')
    make_track(source, downloads / '02.flac', title='Tiếp theo', artist='Ca sĩ B',
               albumartist='Ban nhạc Chính', album='Album Chung', tracknumber='2')

    plan = metadata_plan(tmp_path, 'Downloads')
    dests = [item['dest_path'] for item in plan['items']]
    assert dests == ['Album Chung/01 - Mở đầu.flac',
                     'Album Chung/02 - Tiếp theo.flac']
    assert all('Ban nhạc Chính' not in d and 'Ca sĩ A' not in d and 'Ca sĩ B' not in d for d in dests)


def test_collaboration_album_with_shared_primary_in_credit_lists_stays_together(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / '05.flac', title='Dreamy Eyes', artist='Ian Rees',
               albumartist='Nhạc sĩ A', album='Nhạc phim', date='2019', tracknumber='5/21')
    make_track(source, downloads / '21.flac', title='Viết Lên Cây', artist='Ca sĩ B',
               albumartist='Nhạc sĩ A, Ca sĩ B', album='Nhạc phim', date='2019', tracknumber='21/21')
    plan = metadata_plan(tmp_path, 'Downloads')
    assert {item['album_artist'] for item in plan['items']} == {'Nhạc sĩ A'}
    assert sorted(item['dest_path'] for item in plan['items']) == [
        'Nhạc phim/05 - Dreamy Eyes.flac',
        'Nhạc phim/21 - Viết Lên Cây.flac',
    ]


def test_collaboration_album_with_disjoint_credit_lists_groups_under_various_artists(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / '01.flac', title='Bài A', artist='Ca sĩ A',
               albumartist='Ca sĩ A', album='Album Hợp Tác', date='2024', tracknumber='1/2')
    make_track(source, downloads / '02.flac', title='Bài B', artist='Ca sĩ B',
               albumartist='Ca sĩ B', album='Album Hợp Tác', date='2024', tracknumber='2/2')
    plan = metadata_plan(tmp_path, 'Downloads')
    assert {item['album_artist'] for item in plan['items']} == {'Various Artists'}
    assert sorted(item['dest_path'] for item in plan['items']) == [
        'Album Hợp Tác/01 - Bài A.flac',
        'Album Hợp Tác/02 - Bài B.flac',
    ]


def test_distinct_releases_sharing_album_title_keep_separate_album_artist_metadata(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / 'hyukoh.flac', title='Comes and Goes', artist='HYUKOH',
               albumartist='HYUKOH', album='22', tracknumber='6/17')
    make_track(source, downloads / 'mono.flac', title='Em Là', artist='Mono, Onionn.',
               albumartist='Mono', album='22', date='2022', tracknumber='3/11')
    plan = metadata_plan(tmp_path, 'Downloads')
    assert {item['album_artist'] for item in plan['items']} == {'HYUKOH', 'Mono'}
    assert sorted(item['dest_path'] for item in plan['items']) == [
        '22/03 - Em Là.flac',
        '22/06 - Comes and Goes.flac',
    ]


def test_accent_and_nbsp_albumartist_variants_collapse_to_majority_spelling(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / '01.flac', title='Bạn thỏ tivi nhỏ', artist='Ngot\u00a0',
               albumartist='Ngot\u00a0', album='Gieo', date='2022', tracknumber='1/3')
    make_track(source, downloads / '02.flac', title='Mấy Khi', artist='Ngọt',
               albumartist='Ngọt', album='Gieo', date='2022', tracknumber='2/3')
    make_track(source, downloads / '03.flac', title='Em Trang Trí', artist='Ngọt',
               albumartist='Ngọt', album='Gieo', date='2022', tracknumber='3/3')
    plan = metadata_plan(tmp_path, 'Downloads')
    assert {item['album_artist'] for item in plan['items']} == {'Ngọt'}
    assert sorted(item['dest_path'] for item in plan['items']) == [
        'Gieo/01 - Bạn thỏ tivi nhỏ.flac',
        'Gieo/02 - Mấy Khi.flac',
        'Gieo/03 - Em Trang Trí.flac',
    ]
    snapshot = scan_library(tmp_path)
    assert snapshot['stats']['total_albums'] == 1
    assert snapshot['albums'][0]['album_artist'] == 'Ngọt'
    assert snapshot['albums'][0]['track_count'] == 3


def test_single_shared_artist_album_falls_back_to_that_artist(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / '01.flac', title='Một', artist='Solo Artist',
               album='Solo Album', tracknumber='1')
    make_track(source, downloads / '02.flac', title='Hai', artist='Solo Artist',
               album='Solo Album', tracknumber='2')
    plan = metadata_plan(tmp_path, 'Downloads')
    assert sorted(item['dest_path'] for item in plan['items']) == [
        'Solo Album/01 - Một.flac',
        'Solo Album/02 - Hai.flac',
    ]
    assert {item['album_artist'] for item in plan['items']} == {'Solo Artist'}


def test_edit_filename_keeps_album_folder_and_checks_conflict(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    make_track(source, tmp_path / 'Downloads' / '01.flac', title='Gốc', artist='Solo',
               album='Album', tracknumber='1')
    plan = metadata_plan(tmp_path, 'Downloads')
    edit_proposed_filename(tmp_path, plan, plan['items'][0]['original_path'], '01 - Đổi tên.flac')
    assert plan['items'][0]['dest_path'] == 'Album/01 - Đổi tên.flac'
    assert plan['items'][0]['status'] == 'READY'


def test_absolute_folder_path_inside_vault_is_accepted(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / '01.flac', title='Một', artist='Solo',
               album='Album', tracknumber='1')
    plan = metadata_plan(tmp_path, str(downloads))
    assert plan['counts']['READY'] == 1
    assert plan['items'][0]['dest_path'] == 'Album/01 - Một.flac'
    assert plan['layout'] == 'Album/Track - Title'
    root_plan = metadata_plan(tmp_path, str(tmp_path))
    assert root_plan['folder'] == ''
    assert root_plan['total'] == 1
    assert metadata_plan(tmp_path, '.')['folder'] == ''
    from core.audio_scoring.service import AnalysisService
    service = AnalysisService(tmp_path, tmp_path / 'cache.sqlite')
    assert service.resolve(str(downloads), directory=True) == downloads.resolve()
    assert service.resolve(str(tmp_path), directory=True) == tmp_path.resolve()
    assert service.resolve('', directory=True) == tmp_path.resolve()
    with pytest.raises(ValueError):
        service.resolve(str(tmp_path / '..'), directory=True)
    with pytest.raises(ValueError):
        metadata_plan(tmp_path, str(tmp_path / '..'))


def test_missing_metadata_stays_in_place_while_tagged_tracks_move_to_album_folder(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    untagged = make_track(source, downloads / 'Old Artist' / 'Old Album' / 'untitled.flac',
                          artist='Old Artist', album='Old Album')
    audio = FLAC(untagged)
    del audio['title']
    audio.save()
    make_track(source, downloads / 'Old Artist' / 'Old Album' / '01.flac',
               title='Có tên', artist='Old Artist', album='Old Album', tracknumber='1')
    plan = metadata_plan(tmp_path, 'Downloads')
    by_path = {item['original_path']: item for item in plan['items']}
    kept = by_path['Downloads/Old Artist/Old Album/untitled.flac']
    assert kept['status'] == 'REVIEW'
    assert kept['dest_path'] is None
    moved = by_path['Downloads/Old Artist/Old Album/01.flac']
    assert moved['status'] == 'READY'
    assert moved['dest_path'] == 'Old Album/01 - Có tên.flac'
    assert all('/Old Artist/' not in (item['dest_path'] or '') for item in plan['items'])


def test_missing_album_with_title_and_artist_goes_to_root_singles_folder(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / 'Artist' / 'Singles' / 'track.flac', title='Đĩa đơn',
               artist='Ca sĩ', tracknumber='1')
    plan = metadata_plan(tmp_path, 'Downloads')
    assert plan['items'][0]['dest_path'] == 'Singles/01 - Đĩa đơn.flac'


def test_apply_moves_to_album_folder_prunes_empty_artist_folders_and_rolls_back(audio_library, tmp_path):
    from core.vault_tiering import execute_tiering, rollback_vault_tiering
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    old_dir = tmp_path / 'Old Artist' / 'Old Album'
    make_track(source, old_dir / '01.flac', title='Bài hát', artist='Old Artist',
               album='Album Mới', tracknumber='1')
    (old_dir / 'cover.jpg').write_bytes(b'cover')
    plan = metadata_plan(tmp_path)
    item = next(x for x in plan['items'] if x['original_path'].startswith('Old Artist/'))
    assert item['dest_path'] == 'Album Mới/01 - Bài hát.flac'
    moved = execute_tiering(tmp_path, [item], mode='move', rollback_name='.rollback.json')
    assert moved['success'] and moved['success_count'] == 1
    assert (tmp_path / 'Album Mới' / '01 - Bài hát.flac').is_file()
    # Sidecar files stay with the old folder, so it is not pruned.
    assert old_dir.is_dir() and (old_dir / 'cover.jpg').is_file()
    rollback_vault_tiering(tmp_path, rollback_name='.rollback.json')
    assert (old_dir / '01.flac').is_file()

    # Folder with no sidecar files is pruned when empty after the move.
    (old_dir / 'cover.jpg').unlink()
    plan = metadata_plan(tmp_path)
    item = next(x for x in plan['items'] if x['original_path'].startswith('Old Artist/'))
    moved = execute_tiering(tmp_path, [item], mode='move', rollback_name='.rollback.json')
    assert moved['success'] and moved['removed_empty_folders'] >= 2
    assert not (tmp_path / 'Old Artist').exists()


def test_library_scan_keeps_metadata_less_files_out_of_fake_singles_album(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    folder = tmp_path / 'Loose'
    untagged = make_track(source, folder / 'untagged.flac')
    audio = FLAC(untagged)
    for key in list(audio.keys()):
        del audio[key]
    audio.save()
    make_track(source, folder / 'no_artist.flac', title='Chỉ có tên')
    make_track(source, folder / 'single.flac', title='Đĩa đơn', artist='Ca sĩ')
    make_track(source, folder / 'album.flac', title='Trong album', artist='Ca sĩ',
               album='Album Thật', tracknumber='1')

    snapshot = scan_library(tmp_path)
    assert snapshot['stats']['total_tracks'] == 4
    assert sorted(album['album'] for album in snapshot['albums']) == ['Album Thật', 'Singles']
    unassigned = [track for track in snapshot['tracks'] if track['album_id'] is None]
    assert {track['filename'] for track in unassigned} == {'untagged.flac', 'no_artist.flac'}
    assert all(track['album'] == '' for track in unassigned)
    assert all(not track['has_title_tag'] or not track['has_artist_tag'] for track in unassigned)
    singles = next(album for album in snapshot['albums'] if album['album'] == 'Singles')
    assert singles['track_count'] == 1
    assert singles['album_artist'] == 'Ca sĩ'


def test_library_scan_groups_collaboration_album_and_reads_tags(audio_library, tmp_path):
    root, manifest = audio_library
    source = root / manifest['valid_cd']['path']
    downloads = tmp_path / 'Downloads'
    make_track(source, downloads / 'b.flac', title='Bài B', artist='Ca sĩ B',
               album='Album Hợp Tác', date='2024', tracknumber='2')
    make_track(source, downloads / 'c.flac', title='Bài C', artist='Ca sĩ C',
               album='Album Hợp Tác', date='2024', tracknumber='1')
    snapshot = scan_library(tmp_path)
    assert snapshot['stats']['total_albums'] == 1
    album = snapshot['albums'][0]
    assert album['album'] == 'Album Hợp Tác'
    assert album['album_artist'] == 'Various Artists'
    assert album['track_count'] == 2
    assert [t['title'] for t in snapshot['tracks']] == ['Bài C', 'Bài B']
    assert all(track['mtime_ns'] > 0 and track['ctime_ns'] > 0 for track in snapshot['tracks'])
