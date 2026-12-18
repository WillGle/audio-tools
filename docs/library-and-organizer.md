# Library and organizer

## Library scan and album grouping

`core/library.py` builds the library snapshot from file tags using mutagen. It does not run ffprobe per file, so opening the library stays fast.

For each audio file it reads:

- `title`, `artist`, `albumartist`, `album`, `tracknumber`, `discnumber`, `date`/`year`
- format fields from mutagen info: codec, sample rate, bit depth, channels, duration
- file size and timestamps: `size_bytes`, `mtime_ns`, `ctime_ns` (the UI uses `mtime_ns` for the **Mới thêm** song-list sort)

Album artist resolution (`_resolve_album_artists` in `core/organizer.py`, shared by library and organizer):

1. If tracks have one explicit `ALBUMARTIST` value (after Unicode/diacritic/whitespace normalization), every track in that album uses it. A track missing `ALBUMARTIST` joins the same album. Spelling variants choose the majority display form.
2. If tracks have multiple different explicit `ALBUMARTIST` values:
   - Credit-list variants sharing a primary artist (`A` vs `A, B`) collapse to that shared primary artist.
   - Disjoint credit lists collapse to `Various Artists` when release metadata is compatible: non-empty year/track-total sets do not conflict and track positions do not overlap. A dominant credit can be used if it covers a majority of tracks.
   - Conflicting track totals/years or overlapping track numbers are treated as different releases (or duplicate copies) sharing a title and stay separate.
3. If no track has `ALBUMARTIST`:
   - all tracks share one normalized artist -> use the majority spelling of that artist
   - tracks have different artists -> use `Various Artists`
   - no artist info -> leave empty until fallback (`Unknown Artist`)
4. Album grouping keys on the normalized album title; missing or inconsistent year tags do not split one album, while the release-compatibility checks above prevent unrelated same-title releases from merging.

Tracks with a real title and artist tag but no album tag are grouped under `Singles` for their artist. Files with no album tag that also lack a real title or artist tag are not assigned to a fake album card: they stay in the `tracks` list with `album_id = null` and `album = ''`, appear in the Library **Chưa gắn album — thiếu metadata** display list with missing-tag badges, are still searchable and available in the inspector track picker, and remain outside organized album folders.

Albums receive a stable short ID from album artist and album title. Each album also gets `cover_track` when a standard cover image exists in the track folder (`cover.jpg`, `folder.jpg`, `front.png`, `AlbumArt.jpg`, etc.). The API serves it through `/api/cover`.

### Song list view

The Library **Bài hát** view lists every track returned by `GET /api/library`, including tracks with `album_id = null`. Rows are compact music-gallery entries with cover, play/pause button, title, artist · album · format, quality flag, duration, and a **⋯** button that opens the track inspector; missing-album files show `Chưa gắn album`, and untagged files include `Thiếu tên bài` / `Thiếu nghệ sĩ`. Clicking the row or play button starts playback in the persistent bottom player. Sort options are A → Z, Z → A (Vietnamese collation over artist, album, title, filename, path), and **Mới thêm** (descending `mtime_ns`, then A → Z). The list renders the first 200 matching tracks with **Hiển thị thêm** and auto-load, and library search/quality select apply to it. The separate **Album**, **Nghệ sĩ**, and **Thư mục** modes show cover-card galleries with play buttons and focus views.

### Folder view

The Library **Thư mục** mode browses the vault's directory structure without requiring album tags. Folders are derived client-side from each track's vault-relative path (the path before the final `/`, with the vault root represented as an empty path) and assembled into a parent/child tree.

- **Flat gallery**: lists real folders as cards with folder icon, name, full relative path, direct/descendant track counts, child-folder count, quality summary, a play button for direct tracks, and a quality filter/search that include tracks in descendants. The synthetic empty root is omitted unless tracks live directly at the vault root. Folders render 60 at a time with lazy-more.
- **Hierarchical focus**: opening a folder shows its hero (path, direct-track count/duration/size, aggregate quality line, primary **Phát thư mục** enabled only when the folder has direct tracks), a **Thư mục con** list to descend into children, and **Bài hát trong thư mục** rows for direct tracks with play and **⋯** inspector actions. Parent folders without direct tracks skip the empty track panel.
- **Search**: folder mode search matches folder name/path and descendant track metadata (`title`, artist, album, filename, path); the quality filter applies to descendant tracks and folder cards show matching/total counts.
- **Routing**: `#library/folders` is the gallery; `#folder/<encodedPath>` opens a focus view (for example `#folder/Downloads%2FInbox`). **Thư mục** back returns to the folder gallery, while browser Back/Forward follows the same focus routes.
- **Playback**: **Phát thư mục** or a folder track row starts playback from the folder's direct tracks (Vietnamese-aware filename sort) as a queue keyed `folder:<path>`. Existing queues are reused by key and preserve their own positions; see **Playback queues** below.

## Playback queues

The persistent player keeps independent named queues (up to 20) so listeners can switch contexts without losing their place, inspired by the multiple-queues pattern praised in Musicolet:

- Playing an album, artist, folder, or filtered song list creates or updates a queue keyed by context (`album:<id>`, `artist:<id>`, `folder:<path>`, `songs:library`, `library:all`). Each queue stores its display name, paths, current index, current time, and update timestamp.
- Opening **Hàng đợi** (top bar or player icon) lists queues with track count/current track, active highlight, **Phát / Tạm dừng**, inline **Đổi tên**, and confirmed **Xóa**. The active queue lists its tracks for one-tap jumps and per-track removal; removing the current track advances to the next one.
- Switching queues moves the selected queue to the front and resumes its saved track and position. Pausing updates that queue's position. Deleting the active queue stops playback after confirmation but keeps other queues; deleting an inactive queue removes only that queue. Adding a 21st queue drops the oldest non-active record.
- State persists in `localStorage` under `audio-tools-queues` (queues, activeQueueId, volume, shuffle, repeat). Reloading restores the active queue paused at its saved track time and filters out paths no longer present in the library.
- Renaming, applying the organizer, or rolling back moves remaps paths in every stored queue as well as the active playback queue.


Quality results from `audio_scoring.sqlite` are attached only when engine signature, rule version, and file stats still match. Tracks without a current result are shown as `Chưa kiểm tra`.

## Organizer destination layout

```text
<Album>/<Track> - <Title>.<ext>
```

- Folders are created only for albums directly under the vault root; no `AlbumArtist/` or per-track artist folder is created.
- `ALBUMARTIST` does not appear in the destination path. It is still resolved for library album grouping and metadata labels (see above).
- Missing album -> root `Singles/`.
- Missing title or artist -> item stays `REVIEW` and keeps its current path; it is not moved into an album folder.
- Filename pattern default: `{track} - {title}`.
- Supported fields: `{track}`, `{title}`, `{artist}`, `{album}`, `{disc}`. `{title}` is required. No path separators or extra format specs.
- Track and disc numbers are zero-padded to two digits.
- Disc 2 or higher adds `D02 - ` automatically when `{disc}` is not in the pattern.
- Proposed filenames longer than 255 UTF-8 bytes are rejected.
- Two releases with the same album title share the same destination folder; destination filename collisions stay `CONFLICT` and are never overwritten.

## Preview and edit

`POST /api/organize/preview` scans the selected folder or the whole vault and builds a plan saved in `metadata_organize_plan.json`. The folder may be relative, an absolute path inside the vault, or the vault root itself; the root is treated the same as leaving the folder empty.

Each item contains:

- original path, destination path
- title, artist, album artist, album, track, disc, year
- status and reason
- source file stamp (`size`, `mtime_ns`, `ino`)

Status values:

| Status | Meaning |
| --- | --- |
| `READY` | Destination differs and no conflict. |
| `UNCHANGED` | File is already at the proposed path. |
| `REVIEW` | Missing metadata or invalid path; file stays unchanged. |
| `CONFLICT` | Destination exists on disk, or multiple items share a destination path. |

`POST /api/organize/edit` lets the user change the filename for one item. The folder part stays fixed, the extension must stay the same, and the source file stamp must still match. The plan is refreshed and conflicts are checked again.

The UI groups plan items by their destination album folder, with files lacking metadata grouped under **Chưa đủ metadata — giữ nguyên** outside the album layout. On `REVIEW` rows missing title or artist, **Nhận diện Chromaprint** shows candidates inline and **Điền metadata** applies one then rebuilds the preview; the plan header's **Nhận diện thiếu metadata (N)** batch processes the filtered list with progress/cancel, auto-filling strong matches (≥85%). Files are still only moved by **Áp dụng**. See [song-recognition.md](song-recognition.md).

## Apply and rollback

`POST /api/organize/apply`:

1. Loads the saved plan by `plan_id`.
2. Rechecks source file stamps and destination conflicts for every `READY` item.
3. Calls `execute_tiering(..., mode='move', rollback_name='.metadata_organize_rollback.json')`.
4. The move helper writes a journal entry (`original`, `moved_to`) before each `shutil.move` and refuses to overwrite an existing destination.
5. After moves, saved quality results are remapped from old to new relative paths with updated file stats and filename, local recognition fingerprint entries and original-tag backup rows are moved to the new relative path.
6. Clears the plan and invalidates the library snapshot.
7. Requests one Navidrome scan if configured.

`POST /api/organize/rollback` reads the journal before rollback, restores files in reverse order without overwriting, remaps quality results and tag-backup rows back to original paths, clears the plan, invalidates the library snapshot, and requests one Navidrome scan.

Errors are collected per item. Partial success keeps local changes and the journal entries for files that could not be restored or moved.

Limitations:

- Sidecar files such as cover images, CUE sheets, logs, and playlists are not moved or deleted.
- Source folders left completely empty after moves are removed; folders containing untagged files or sidecars remain.
- Moving a file changes its path and ctime; the quality result and recognition index entry are remapped in the database, but any external tool keyed by the old path will not know the new path.

## Inspector rename

`POST /api/files/rename` (body `filepath`, `filename`) renames one audio file in its current folder from the track inspector:

- Paths resolve through `vault_path`; escaping the vault returns 403 and symlink sources are rejected.
- The new name is a plain filename (no `/`, `\`, control characters, reserved Windows names, leading dot, or trailing dot/space), keeps the original audio extension, and is limited to 255 UTF-8 bytes. If no extension is supplied, the original one is appended.
- A destination that already exists or is a symlink returns 409 and is never overwritten; renaming to the current name is rejected.
- The move uses the same `execute_tiering` journal and `.metadata_organize_rollback.json` as the organizer, so **Khôi phục vị trí cũ** in **Lịch sử** restores it. If the renamed file is currently playing, the persistent player rebinds to the new path at the same position without pausing.
- The saved quality result, recognition fingerprint index entry, and original-tag backup record are remapped to the new relative path, the open organize preview is cleared, the library snapshot is invalidated, and one Navidrome scan is requested when configured.
- The Library duplicate report is reloaded by the UI after rename or metadata save so duplicate-name groups and keeper choices reflect the changed files.

## Quality-based conflict cleanup

`POST /api/organize/conflicts` (body `plan_id`) evaluates every `CONFLICT` destination group from the current plan:

- Groups include the existing destination file (if present, labelled `destination`) and every plan source item proposing that destination (labelled `source`); symlinks/missing/unsupported files are skipped and each file carries its tags, size, mtime, and current saved quality result.
- `POST /api/organize/quality-check` collects the unique files across conflict groups and submits one background BALANCED scoring job (`/api/scoring/jobs`); existing current BALANCED results are reused by the scoring cache, and the UI polls progress with cancel. The job only evaluates conflict files, never whole-library rescans.
- Quality ranking tiers, highest to lowest: verified Hi-Res (`HIRES_OK`) → lossless CD → fake Hi-Res (`FAKE_HIRES_*`) → review/unknown → lossy → integrity failure/corrupt. Within a tier, lossless files compare score, sample rate, and bit depth; lossy files compare effective bitrate computed from file size and duration before score; final ties stay `tie`.
- Group status is `unchecked` when any file lacks a current non-preliminary result, `tie` when top ranks are equal, `review` when the top file's tier is corrupt/review (not confident enough to auto-delete), or `ready` with `keep_path` and `remove_paths` when a clear quality winner exists.
- `POST /api/organize/conflicts/resolve` (body `plan_id`, optional `dest_path`; omit `dest_path` for all ready groups) archives every `remove_path` through `archive_files` into `_Duplicates_Archive/<id>/<relative path>` with SHA-256 journaled in `duplicate_review.sqlite`, rebuilds the organizer preview, and returns the updated plan plus fresh conflict evaluation. Refusing unchecked/tie/review groups returns HTTP 409. Restore uses `POST /api/duplicates/rollback`, which verifies recorded SHA-256 values and never overwrites an existing file.
- After cleanup, a winning source file becomes `READY` to move into the now-free destination; removing a losing source resolves the conflict without touching the better existing destination. Empty source folders are pruned; sidecars keep their folders. The UI's quality-only filter and per-group/bulk delete buttons call this endpoint with confirmation, and `finish_library_change` invalidates the snapshot and requests a Navidrome scan when files were archived.

## CLI

`organize_library.py` uses the same plan and move helpers:

```bash
python organize_library.py --dry-run /path/to/vault
python organize_library.py --execute /path/to/vault
python organize_library.py --rollback /path/to/vault
python organize_library.py --format "{title}" /path/to/vault
```

The CLI prints status counts and changes. `--execute` only moves `READY` items.

## Duplicates

Duplicates live inside **Sắp xếp** as the **Kế hoạch / Bài trùng** mode switch (`#organize/duplicates`), not in the Library workspace. `GET /api/duplicates` runs `core/dedup.py`, which finds:

- byte-identical files by size, 4 KB header hash, and full MD5
- same filename in different folders
- metadata clusters with normalized title, artist, and duration heuristics, plus Chromaprint similarity when `fpcalc` is available

Byte-duplicate archival is verified: the app rechecks SHA-256 against the kept copy, refuses to archive the last copy of a group, journals the move before touching the file, and stores archived files under `_Duplicates_Archive/<id>/...`. Restore verifies hashes and refuses to overwrite existing files. Other duplicate groups are review candidates and cannot be auto-archived. Decisions (`keep_both`, `different_edition`, `ignore`) are stored in `duplicate_review.sqlite` and tied to vault, group membership, and file stamps, so changed groups need a new decision.

Same-name and metadata duplicate review happens in the track inspector opened from the duplicate list:

- **Sắp xếp → Bài trùng** has byte, filename, and metadata tabs with counts (`Trùng byte`, `Trùng tên`, `Trùng metadata`). Main lists are display-focused; each file row is clickable and opens that file in the inspector.
- The inspector duplicate context lists every member of the loaded group. Clicking a row switches playback to that file so candidates can be listened to in order; the inspector also offers **Đổi tên** and **Sửa metadata** for the open file and a shortcut back to **Sắp xếp → Bài trùng**.
- **Chọn giữ bản này** / **Bỏ chọn giữ** persists the selected keeper path through `POST /api/duplicates/keeper` in the `keepers` table of `duplicate_review.sqlite`, keyed by vault and group review key. The main duplicate list and inspector show `Đang chọn giữ` for the chosen file; recommended-keep ordering remains when no keeper is chosen.
- Metadata duplicate groups support persisted decisions `keep_both` (**Giữ tất cả**), `different_edition` (**Khác bản phát hành**), and `ignore` (**Bỏ qua nhóm**) via `POST /api/duplicates/decision`; the group header shows the saved decision badge.
- Byte duplicates can be archived with **Lưu trữ bản phụ** after confirmation and restored with **Hoàn tác lưu trữ** from the duplicate toolbar or **Lịch sử**. Quality-conflict cleanup archives share the same rollback journal.
- Keeper selections and decisions are tied to the same group membership/file-stamp key, so renaming or editing a member changes the group key and requires a fresh choice.
