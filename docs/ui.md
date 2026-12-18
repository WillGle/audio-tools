# UI and UI3 rules

The frontend is plain HTML, CSS, and JavaScript served by FastAPI. It has no build step and no component framework. The product UI is a calm, light-first music workspace: neutral surfaces, one restrained blue action accent, quiet chrome, and one primary action per context. `preview/` is kept only as the approved design reference and is not loaded at runtime.

## Design system

The UI follows Figma UI3 design-language constraints using local tokens. It does not use gradients, neon/glow effects, score rings, or the older OpenBranch paper/green theme.

`static/tokens.css` is the foundation layer. Raw color values exist only there:

- neutral light/dark surfaces: `--bg`, `--paper`, `--surface-muted`, `--surface-subtle`, `--surface-hover`, foreground `--text`, muted text `--muted`, faint text `--faint`, lines `--line`/`--line-strong`
- one blue action accent (`--accent`, `--primary-bg`, `--primary-fg`, `--soft`) for primary actions and focus; semantic status colors (`--good`, `--info`, `--warn`, `--danger`) with matching `-bg`/`-border` tints are reserved for state
- type scale: `--text-xs` 12, `--text-sm` 14, `--text-base` 16, `--text-md` 18, `--text-lg` 20, `--text-2xl` 24, `--text-xl` 29, `--text-3xl` 32, `--text-4xl` 40
- Vietnamese-friendly font stacks: `--font-sans` prefers Segoe UI / system UI / Noto Sans / DejaVu Sans; `--font-mono` prefers Cascadia Mono / Consolas / DejaVu Sans Mono / Noto Sans Mono. User-facing Vietnamese text and organizer path boxes use the sans stack rather than monospace so diacritics are not split across fallback fonts.
- line heights: 1.3 tight, 1.5 normal, 1.75 relaxed
- spacing scale: 1, 2, 3, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 60, 96 px tokens
- radius scale: 4, 6, 8, 12, 16 px
- control heights: compact 28 px, normal 36 px, touch 44 px
- icon sizes 16 and 24 px, stroke 1.75
- layout tokens: top bar height 52 px, 1280 px content, 400 px inspector width, 320 px side panel width, album grid minimums, search width, toast width
- elevation: subtle tokens for panels, floats, drawer, player, backdrop, segmented controls, and focus ring

`static/style.css` uses only these tokens. `scripts/check_ui.py` rejects hard-coded colors in `style.css`, validates HTML IDs, checks that every CSS variable exists in `tokens.css`, verifies dark-mode tokens, and checks the UI3 token/font requirements in CI.

## Theme

- Light and dark modes are driven by `data-theme="dark"` on `<html>`.
- Initial theme comes from `localStorage` key `audio-tools-theme`; a `?theme=light|dark` query override is also supported for previewing, otherwise the system color scheme decides.
- The top-bar theme icon toggles the theme. A text toggle also exists in Settings. The icon has a dynamic accessible label.

## Navigation and shell

A single compact sticky top bar is the whole navigation shell:

- Left: Audio Tools brand and mark.
- Primary workspaces: **Kiểm tra** (default), **Sắp xếp**, and **Thư viện**.
- Right utilities: Navidrome connection status pill (click opens Settings), **Lịch sử** button (opens the history/undo panel), **Hàng đợi** button (opens the multi-queue panel — the player bar also has an icon shortcut), theme icon, and Settings icon.
- There is no inbox, dashboard, or separate tools sidebar. Settings is a utility workspace, not a fourth primary tab. The old top-bar **Công cụ** toggle and the Library **Bài trùng** tab were removed; `Bài trùng` now lives inside **Sắp xếp**.
- The top bar stays visible over the gallery, focus views, inspector, and player. Active navigation buttons set `aria-current="page"`; the Settings icon does the same while Settings is open.

The app uses hash deep links, kept in sync with `history.pushState`/`replaceState` and handled on `popstate`/`hashchange`:

| Route | Destination |
| --- | --- |
| `#quality` / `#quality/<filter>` | **Kiểm tra** with optional filter (`all`, `hires`, `fake`, `lossless`, `lossy`, `review`, `corrupt`, `unchecked`) |
| `#organize` / `#organize/<status>` | **Sắp xếp → Kế hoạch** with optional status filter (`all`, `READY`, `REVIEW`, `CONFLICT`, `UNCHANGED`) |
| `#organize/duplicates` | **Sắp xếp → Bài trùng** |
| `#library` | **Thư viện** album gallery |
| `#library/artists` / `#library/songs` / `#library/folders` | **Thư viện** artist gallery / song list / folder gallery |
| `#album/<id>` | Album focus view |
| `#artist/<id>` | Artist focus view |
| `#folder/<encodedPath>` | Folder focus view (relative path inside the vault; empty means vault root) |
| `#track/<path>` | Open the track inspector for that file |
| `#settings` | Settings utility |
| `#album=<id>` | Legacy album-focus link (still accepted) |

Unknown hashes fall back to **Kiểm tra**. Browser Back/Forward restores the workspace, focus view, and filter. Opening an album or artist pushes history so Back returns to the library; switching primary tabs starts the tab at its default view.

## Kiểm tra

- A compact scan panel at the top contains mode (`FAST`, `BALANCED`, `DEEP`), optional folder, concurrency, and the single primary **Bắt đầu quét** action in one row on desktop, plus a scope/status hint line.
- Job status appears as a slim strip inside the scan panel with counts, progress bar, cancel/resume, and export links. During an active job, updates are polled every second and merged into the library snapshot, so the progress bar, filter counts, and table update live without rescanning the filesystem.
- Result filters are compact chips with counts (`all`, Hi-Res, fake Hi-Res, lossless, lossy, review, corrupt, unchecked), not large statistic cards. Search and sort (`Mức độ`, score ascending/descending, title) sit to the right, followed by refresh.
- The results table follows directly below so files are visible in the first viewport. Clicking a row opens the right-side track inspector without changing the filter or selection. The table renders 100 rows per chunk and auto-loads more near the end.

## Sắp xếp

The workspace has a segmented mode switch in the page head:

### Kế hoạch

- A full-width setup strip replaces the old side panel: folder field with folder suggestions, filename pattern with live example preview, plan summary, and the primary **Đọc metadata & xem trước** button.
- The plan targets `<Album>/<Track> - <Title>` directly under the vault; no artist folders are created. Files missing metadata stay outside the album layout at their current paths. The pattern fields are `{track}`, `{title}`, `{artist}`, `{album}`, `{disc}`; `{title}` is required and the extension is preserved automatically.
- If a preview has zero `READY` items, a notice explains that files are already in place and/or held in `Cần xem xét` for missing metadata. Starting a new preview clears the previous plan; a failed preview (for example a path outside the vault) shows the error with no stale plan left to apply.
- Plan header: status filter chips with counts (`Tất cả`, `Sẵn sàng`, `Cần xem xét`, `Trùng đích`, `Đã đúng`), and when visible review rows lack title or artist, **Nhận diện thiếu metadata (N)**.
- Plan tools: search field plus, when conflicts exist, **Quick check chất lượng (N tệp)**, bulk **Dọn bản kém (N nhóm)**, and a **Chỉ hiện trùng đích có thể dọn theo chất lượng** checkbox.
- Plan groups render as panel cards grouped by destination album folder, with rows without metadata grouped under **Chưa đủ metadata — giữ nguyên**. Plan rows render 80 at a time and auto-load more near the end. Each row shows the status badge, reason, current path and proposed destination, plus inline edit/recognition actions.
- `REVIEW` rows have an inline **Nhận diện Chromaprint** button. Results expand beneath the row with source badge (`Thư viện` or `AcoustID`), match percentage, title/artist/album/year, and **Điền metadata**, which writes the candidate, refreshes the library, and rebuilds the plan. The batch action processes filtered missing-metadata review rows with progress and **Dừng**, auto-applies candidates ≥85%, and rebuilds the plan at the end; it is disabled when recognition is off, `fpcalc` is unavailable, or the startup index is running.
- `CONFLICT` rows show the conflict-quality comparison panel: every source/destination file with role, quality label, score, codec/rate/depth, and **Nên giữ** / **Nên xóa** badges. **Quick check chất lượng** runs a background BALANCED job for only conflicting files with progress, cancel, and cached-result reuse. Clear winners show per-group **Xóa bản kém** and bulk cleanup with confirmation; files move to `_Duplicates_Archive` and can be undone from **Lịch sử** or **Bài trùng → Hoàn tác lưu trữ**. After cleanup the preview rebuilds so a winning source becomes `READY` for the freed destination. Ties, missing results, and uncertain review-only results stay visible with a warning and no delete action.
- The sticky apply bar holds the single primary **Áp dụng N tệp** action and a **Xem lịch sử** shortcut. Apply opens the shared confirmation modal listing destinations; confirming moves only `READY` items, writes the rollback journal, logs an in-session history entry, and refreshes the library.

### Bài trùng

- Opening the mode triggers a duplicate scan on demand when no report is loaded; **Quét lại** refreshes it. Byte, filename, and metadata duplicate groups are shown in compact tabs with counts.
- Byte duplicates offer **Lưu trữ bản phụ** (verified archive to `_Duplicates_Archive`, with confirmation) and **Hoàn tác lưu trữ**. Metadata duplicates show persisted decision badges (`Giữ tất cả`, `Khác bản phát hành`, `Bỏ qua nhóm`) or decision buttons. Filename and metadata groups show the persisted keeper (`đang chọn giữ`) in the group header.
- Main duplicate rows are display-focused buttons that open the track inspector for listening, keeper selection, rename, and metadata editing. Duplicate groups render 30 at a time and auto-load more near the end.
- Quality-conflict cleanup archives and duplicate archives share the same rollback journal; **Hoàn tác lưu trữ** restores them from the **Lịch sử** panel or the duplicate tab toolbar.

## Thư viện

A music gallery with a segmented switch for **Album**, **Nghệ sĩ**, **Bài hát**, and **Thư mục**, plus search, a quality filter select, and (in song mode) a sort select `A → Z`, `Z → A`, or **Mới thêm** (newest mtime first, Vietnamese-aware collation). Search and filter changes update only the active gallery content so input focus is preserved.

- **Album** (default): responsive cover grid of album cards with cover art (lazy/async image with generated glyph fallback), title, album artist/year, track count, and quality summary dot. Each card has a play/pause button (`Phát album`) and opens the album focus view on click.
- **Nghệ sĩ**: artist cards with round avatar/cover fallback, album/track counts, play-all button, and click-through to the artist focus view.
- **Bài hát**: every audio file (including metadata-less tracks) as a compact gallery row with cover, title, artist · album · format, quality flag, duration, play/pause button, and an overflow **⋯** button that opens the track inspector. Clicking the row/play button starts playback in the persistent player.
- **Thư mục**: folder browser derived from each track's vault-relative path, combining a flat folder gallery with hierarchical focus navigation. The gallery lists real folders (not the synthetic empty vault root) with folder icon, path, direct/descendant track counts, child-folder count, quality summary, play button for direct tracks, and click-through to the folder focus view. Search matches folder names, paths, and tracks in descendants; the quality filter applies across descendant tracks too. Focus view shows the folder hero, **Thư mục con** list (click to descend further), and **Bài hát trong thư mục** table of direct tracks with play/⋯ actions; parent folders without direct tracks hide the empty track panel. `#folder/<encodedPath>` deep links restore a folder, Back returns to the folder gallery, and playing a folder starts/activates a queue keyed `folder:<path>` (direct tracks only).
- **Chưa gắn album — thiếu metadata**: files with no album tag and missing real title or artist never create a fake `Singles / Unknown Artist` album. They appear in a separate list below the album grid with **Thiếu tên bài** / **Thiếu nghệ sĩ** badges. The list shows 12 files at a time with lazy-more; clicking a file opens the inspector for tagging/renaming.
- Lazy chunk sizes: albums 60, folders 60, songs 200, unassigned 12, duplicate groups 30, quality rows 100, organizer rows 80. An `IntersectionObserver` with a ~500 px root margin clicks the chunk control automatically near the viewport, and explicit **Hiển thị thêm** buttons remain as fallback. Filtering/searching resets relevant limits so typing never renders the full library.
- Cover images use `loading="lazy" decoding="async"`; spectrogram images use lazy/async loading; the persistent audio element uses `preload="none"`. Repeated cards/rows use CSS `content-visibility: auto` with intrinsic-size hints.
- **Album focus**: back button to the library, hero cover, year, artist, track/duration/size summary, quality line, primary **Phát album**, and **Kiểm tra album** which starts a background job limited to that album and shows a progress strip. Below is the album track list with play buttons and **⋯** inspector buttons.
- **Artist focus**: back button, hero avatar/cover, album list, primary **Phát tất cả**, and the artist's track list.
- `/api/cover` responses send `Cache-Control: private, max-age=300`; generated spectrogram PNGs send `private, max-age=3600`. Both still generate/serve on demand only.

## Persistent music player

- A fixed bottom player bar spans every workspace, focus view, and the inspector. It stays hidden until the user plays something and does not pause when navigating between workspaces, opening/closing the inspector, opening albums/artists, or editing metadata.
- A single persistent `Audio` object streams the current file through `/api/stream`. Common formats stream directly; ALAC `.m4a`, DSD, AIFF, WMA, APE, and other browser-unsupported formats are transcoded on demand to 48 kHz 16-bit WAV through FFmpeg.
- Controls: shuffle, previous (restarts current track when past 5 seconds), play/pause, next, and repeat cycling off → all → one. Progress is a keyboard-accessible slider (`ArrowLeft`/`ArrowRight` ±5 s, `Home`/`End`) with current/total time; volume range slider; cover, title, artist/album; **Chi tiết** opens the inspector for the current track.
- Queues come from the album, artist, folder, or the currently filtered song list. Each distinct context key (`album:<id>`, `artist:<id>`, `folder:<path>`, `songs:library`, `library:all`) maps to one named queue record. Playing the active track toggles pause; track end advances respecting repeat/shuffle. Renaming the playing file rebinds the stream URL and paths in every saved queue while preserving position and playback state.
- **Multiple queues (up to 20)**: every queue stores its name, track paths, current index, current time, context key, and update time. Opening **Hàng đợi** in the top bar or player shows all queues with track count/current track, an active highlight, and **Phát / Tạm dừng**, **Đổi tên**, and **Xóa** actions. The active queue lists its tracks with one-tap jump, current-track badge, and per-track remove; removing the current track advances to the next one. Switching queues moves the chosen queue to the front and resumes its own saved track and position; the previous queue keeps its position. Deleting the active queue stops playback (with confirmation) while keeping the other queues; deleting an inactive queue removes only that queue. The list is capped at 20, dropping the oldest non-active record. Queues, active queue ID, shuffle/repeat, and volume persist in `localStorage` under `audio-tools-queues`; on reload the active queue is restored paused at its saved track and position, filtering out paths no longer in the library.

## Track inspector

The right-side inspector (`<aside id="track-inspector">`) is a non-modal detail panel, not a modal drawer. It has four tabs — **Tổng quan**, **Chất lượng**, **Âm thanh**, and **Phổ tần** — and opens from:

- the **⋯** button on quality table rows, gallery/song rows, album/artist track rows, and duplicate file rows,
- **Chi tiết** in the player bar,
- the **#track/<path>** deep link,
- duplicate context or unassigned entries.

On desktop ≥1181 px the main content reserves the 400 px panel width (`margin-right`); narrower viewports overlay the panel without dimming. The main view remains interactive while the inspector is open. Closing it never pauses or resets playback.

Contents:

- Header with cover, title, artist/album subtitle, **Đổi bài** (opens a searchable track picker), and close button.
- Verdict band with quality badge, score, and summary; meta line with format, duration, size, filename.
- Action row: primary **Phân tích chất lượng** / **Phân tích lại**, **Ghi tag chất lượng**, **Đo & ghi ReplayGain**, and quiet **Khôi phục tag gốc** (confirmed; backed up tags only).
- **Nghe thử** waveform panel linked to the global player: play/pause this track, click the waveform to play/seek, and a live progress clip/time label. Playback continues if the inspector is closed or another workspace is opened.
- Duplicate context section when the open file belongs to a loaded duplicate group: shows all group members, badges (`Đang mở`, `Đang chọn giữ`, `Đề xuất giữ`), click-to-switch listening, **Chọn giữ bản này** / **Bỏ chọn giữ** (persisted via `/api/duplicates/keeper`), **Đổi tên**, **Sửa metadata**, and a shortcut to **Sắp xếp → Bài trùng**.
- Tabs (`role="tablist"`):
  - **Tổng quan**: verdict summary, file details (path, filename, artist, album artist, album, year/disc/track, format, duration, size, sample rate/bit depth), **Đổi tên tệp** inline same-folder form (extension preserved, overwrite refused, journaled, undoable via **Lịch sử**), and **Sửa metadata** editor. The editor loads embedded tags directly, edits title, artist, album artist, album, track/disc numbers, year, genre, and composer, shows a filename-based placeholder hint, lists raw tags in a collapsible block, falls back to read-only for unsupported formats, and offers **Nhận diện từ âm thanh** with Chromaprint candidates and **Điền vào form**. When `Tự động nhận diện khi thiếu metadata` is on, opening the editor for a file missing title/artist auto-runs recognition; a disabled notice replaces recognition controls when recognition is off.
  - **Chất lượng**: verdict evidence, score, coverage, confidence, declared codec/container/rate/depth, measured bandwidth, suspected source rate, warnings, collapsible technical measurements (LUFS, true peak, LRA, DR, sample peak, crest factor, bit usage), and rule-by-rule status.
  - **Âm thanh**: on-demand detailed analysis from `GET /api/audio-analysis` (cached in `audio_analysis.sqlite`; **Phân tích lại** forces a refetch). Sections show spectral balance (**Bass**, **Mid**, **Treble**, **Hạ âm**, **Siêu âm** relative dB with help tooltips), peaks and levels (**Đỉnh** and **Đỉnh thực** with timestamps, **Độ lệch DC**, **RMS**, **Dải động**), **Theo kênh** peak/RMS/Crest/DR rows, **Độ to & khuếch đại** (integrated **Độ to**, **LRA**, **PLR**, **Tức thời tối đa** and **Ngắn hạn tối đa** with timestamps, **Khuếch đại bài hát đề xuất**, **Khuếch đại trong album**, **Khoảng dự trữ**, **Sau khuếch đại đề xuất**, **Sau khuếch đại trong album**, **Vỡ tiếng** with full-scale sample count), and **Khoảng lặng** (intro, outro, internal regions with first region time range). Album gain is measured across the library album group (rsgain when available, FFmpeg EBU R128 energy-weighted fallback) and cached by album file stamps; standalone tracks without album context show **Không có album**. A collapsible **Phương pháp đo** disclosure documents the formulas. Loading the analysis replaces the synthetic waveform bars with the measured 120-bucket waveform.
  - **Phổ tần**: lazy spectrogram thumbnail from `/api/spectrogram` with **Mở popup** and a **Tất cả / L / R** channel segmented control for stereo tracks (mono tracks show **Tất cả** only). Channel switching requests `/api/spectrogram?channel=all|left|right` (FFmpeg pan filter) and the selected channel also applies when opening the popup. Clicking the image or **Mở popup** opens the centered popup dialog with zoom toggle, Escape/backdrop close, focus trap/return, and body scroll lock.

Escape closes the spectrogram popup first, then the apply modal, then the history side panel, then the inspector (unless focus is inside a text field). Rename and metadata saves do not close the inspector; the library, duplicates, and player state refresh in place.

## Musicolet-inspired patterns

Community discussion around Musicolet (Android music player forums and store reviews) repeatedly praises a small set of interaction patterns: multiple independent queues as the "crown jewel", folder browsing with a folder tree (often called a dealbreaker when an app lacks it), a single row of one-tap primary tabs, functional offline-first minimalism, no ads, and clean light/dark themes. The recurring criticism is that its settings and some playback controls can feel busy or overwhelming.

Audio Tools copies the praised patterns without copying the clutter:

- up to 20 independent queues that each remember their own track and position, switchable from a dedicated slide-over panel rather than permanent player chrome;
- flat folder gallery plus hierarchical folder focus with child folders, deep links, and one-tap folder play;
- three one-row primary tabs and one primary action per context, keeping new functionality inside existing surfaces (inspector tabs, queue side panel, library mode segment) instead of adding top-level navigation;
- calm UI3 neutral surfaces and restrained accent, with local/offline library browsing and no added trackers or ads.

## Settings

The Settings icon or `#settings` opens a two-column card layout; the left column stacks **Kho nhạc**, **Navidrome / Subsonic**, and **Ghi tag & hoàn tác**; the right column stacks **Tính năng & nhận diện** and **Smart Playlist**.

- **Kho nhạc**: refresh status, vault/cache paths, album/track/size totals, version, and a light/dark toggle button.
- **Navidrome / Subsonic**: URL, username, password (write-only; server stores it with mode `0600`), save/test/scan/scan-status actions, full-scan checkbox, and disconnect. The top-bar pill reflects unconfigured/configured/connected/error states.
- **Ghi tag & hoàn tác**: explains tag backups and restores all saved tags with confirmation; logs to history.
- **Tính năng & nhận diện**: `fpcalc` availability and status badge (`Sẵn sàng`, `Đang tắt`, `Thiếu fpcalc`), custom switch toggles saving immediately (`Bật nhận diện bài hát (Chromaprint)`, `Tự động lập chỉ mục thư viện`, `Tự động nhận diện khi thiếu metadata`, `Tra AcoustID trực tuyến`), indexed track count/progress/last-index time, background **Cập nhật chỉ mục** / **Lập chỉ mục thư viện** action, refresh status, and a collapsed AcoustID client key disclosure.
- **Smart Playlist**: load, retry, and install `.nsp` playlist templates with installed state.

## Lịch sử & hoàn tác

The **Lịch sử** utility opens a right-side slide-over panel with backdrop:

- **Thao tác gần đây** lists up to 20 in-session actions with timestamp and the matching undo button when applicable: organizer apply, rename, duplicate archive, conflict cleanup, and tag rollback. In-session log entries drive the same API rollback endpoints.
- **Khôi phục từ journal** always exposes direct controls for **Khôi phục vị trí cũ** (`organize-rollback`), **Hoàn tác lưu trữ** (`rollback-dupes`), and **Khôi phục toàn bộ tag** (`rollback-all-tags`).
- Undo actions confirm once, refresh the library and duplicate report, rebuild the active workspace, and update the panel. Escape or backdrop closes the panel.

## States and feedback

- Empty, loading, error, and success states explain what happened and offer a next action where possible.
- Toasts appear in the bottom-right (above the player when it is open), include a close button, use tone colors plus text, and auto-dismiss.
- Destructive actions ask for confirmation and are styled quietly or separated.
- Active scan/recognition/quick-check jobs poll without blocking navigation; recognition index polling runs while active; completed jobs stop polling and expose export links.
- Recognition toggles save immediately and update status; inline organizer recognition shows loading then candidates; batch recognition shows per-item counts, progress, and **Dừng**, then a summary notice and rebuilt plan.
- Inline text/search inputs re-render only the affected list/table container where practical so focus is preserved.

## User-flow state machine

The interactive UI is driven by explicit state transitions that were verified end-to-end in a browser harness against a temporary vault:

| Area | States and transitions |
| --- | --- |
| App shell | `boot/loading` → `quality loaded`; primary tabs switch `quality` ↔ `organize(plan)` ↔ `library(albums)`, utilities open `settings`, `history panel`, and `queue panel`; hash deep links restore the same state; `popstate` follows the same transitions |
| Quality scan | `idle` → `job QUEUED/RUNNING` ↔ live merge into table → `COMPLETED` / `CANCELLED` / `FAILED`; filter/search/sort updates only results; row click → `inspector loading` → `overview` |
| Library | `albums` ↔ `artists` ↔ `songs` ↔ `folders`; filter/search/sort update content; card → `album focus` / `artist focus` / `folder focus` (`thư mục con` descent) → back; play → `player active` (not paused by tab/inspector/focus changes); `#folder/<path>` deep links restore focus; lazy-more expands chunks |
| Organizer plan | `empty` → `busy(reading metadata)` → `plan(READY/REVIEW/CONFLICT/UNCHANGED)` → `edit saved` / `recognition candidates → metadata applied → plan rebuilt` / `quick check running → comparison ready → resolve → plan rebuilt` → `apply modal` → `applying` → `applied` (library refreshed, history logged) → `rollback` restores plan/files |
| Duplicates | `unloaded` → `loading` → `report(byte/name/meta tabs)` → `keeper chosen/cleared` or `decision saved` → `archive confirmed → archived` → `rollback restored`; file row opens inspector with duplicate context |
| Inspector | `closed` → `loading` → `overview` ↔ `quality` ↔ `audio(loading → ready/error, cached/reload)` ↔ `spectrum(channel all/left/right)` ↔ `metadata editor` ↔ `rename form`; duplicate context click switches track; **Đổi bài** opens `picker`; Spectrum popup opens/closes independently; Escape closes inspector/history/modal in order; close never changes `player.playing` |
| Player | `hidden` → `playing` ↔ `paused`; multiple named queues created/switched/renamed/deleted/trimmed at 20, each preserving index/currentTime across switches; pause/switch persists to `localStorage` and reload restores paused at saved track/position; `next/prev/shuffle/repeat` transition queue position/repeat mode; `seek` updates audio time; rename rebinds path in all queues and keeps `playing`; audio continues across all UI state changes |
| Settings | `loading recognition` → `ready`; toggles persist immediately; Navidrome `draft` → `test`/`saved`/`disconnected` updates the top-bar pill; playlists load/install; deep link `#settings` works |

## Accessibility

- Visible focus outlines use `--accent` / `--focus-ring` and are not removed.
- Icon-only buttons have `aria-label` and `title`; active toggle/icon buttons update their labels.
- Status uses text and shape plus color, never color alone.
- Active navigation sets `aria-current="page"`; segmented mode buttons use `aria-pressed`; tabs use `role="tablist"`, `role="tab"`, and `aria-selected`.
- The inspector is an `<aside>` landmark labelled with `aria-label`, not a modal dialog; the history panel is a labelled `<aside>`.
- The spectrogram modal uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, a focus trap between its controls, and returns focus to its trigger. The apply modal is a labelled dialog with initial focus on the confirm button.
- Gallery track rows, album/artist cards, and unassigned rows are keyboard reachable (Enter/Space).
- Player progress supports keyboard arrows/Home/End; volume and range inputs are labelled.
- Filter chips use `aria-pressed`; the player has a labelled toolbar region.
- `prefers-reduced-motion` disables spinner and transition animations.

## Responsive layout

- Desktop content max width is 1280 px (view max 1240 px) under a sticky 52 px top bar. At ≥1181 px the inspector docks beside the shell by reserving its 400 px width; at ≤1180 px it becomes an overlay without backdrop/dimming; at ≤760 px it is full width below the top bar and the player becomes a compact two-row bar.
- At ≤900 px the settings grid stacks, the album grid drops to 3 columns, gallery quality flags hide, and Navidrome pill text collapses to its dot with an accessible label.
- At ≤760 px the top bar hides brand text, collapses utility labels to icons, and keeps scrollable primary tabs; scan/setup rows stack, the organizer plan rows wrap, compare grids stack, the inspector becomes full width below the top bar, and the player's volume hides while progress stays full width.
- At ≤560 px the top bar hides the brand block and tightens gaps so all three primary tabs plus four utility icons fit a 390 px viewport; the album grid is 2 columns, durations hide in song rows, field rows stack without stretching, settings key-value grids become single-column, unassigned rows become vertical cards, mobile drawers fill the viewport, and the audio metric grid remains two columns. At ≤380 px the Navidrome status pill hides so tabs and icons still fit a 360 px viewport. Docked inspector mode keeps the top bar and page content aligned by reserving the same 400 px inspector width.
- The main content gets bottom padding when the persistent player is visible so the last rows and apply bar remain reachable; toasts move above the player.
- Verified at 390 px (library modes including folders, folder focus, folder search, organizer, settings, inspector audio tab, queue panel — zero horizontal overflow) and 1440 px (all workspaces, focus views, inspector overview/quality/audio/spectrum, queue panel, folder focus, settings, light/dark), with light and dark screenshot review.
