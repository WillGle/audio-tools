# UI and UI3 rules

The frontend is plain HTML, CSS, and JavaScript served by FastAPI. It has no build step and no component framework.

## Design system

The UI follows Figma UI3 design-language constraints using local tokens. It does not use the OpenBranch paper/green theme.

`static/tokens.css` is the foundation layer. Raw color values exist only there:

- neutral light/dark surfaces: background, paper, muted surface, foreground, muted text, lines
- one blue action accent for primary actions and focus; status colors are reserved for state
- semantic status tints for success, warning, danger, info, and neutral states
- type scale: `--text-xs` 12, `--text-sm` 14, `--text-base` 16, `--text-md` 18, `--text-lg` 20, `--text-2xl` 24, `--text-xl` 29, `--text-3xl` 32, `--text-4xl` 40
- Vietnamese-friendly font stacks: `--font-sans` prefers Segoe UI / system UI / Noto Sans / DejaVu Sans; `--font-mono` prefers Cascadia Mono / Consolas / DejaVu Sans Mono / Noto Sans Mono. User-facing Vietnamese text and organizer path boxes use the sans stack rather than monospace so diacritics are not split across fallback fonts.
- line heights: 1.3 tight, 1.5 normal, 1.75 relaxed
- spacing scale: 1, 2, 3, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 60, 96 px tokens
- radius scale: 4, 6, 8, 12, 16 px
- control heights: compact 28 px, normal 40 px, touch 44 px
- icon sizes 16 and 24 px, stroke 1.75
- layout tokens: top bar height, content width, side panel width, drawer width, table min width, settings column width, search width, toast width
- elevation: light and dark shadow tokens

`static/style.css` uses only these tokens. `scripts/check_ui.py` rejects hard-coded colors in `style.css` and missing token definitions in CI.

## Theme

- Light and dark modes are driven by `data-theme="dark"` on `<html>`.
- Initial theme comes from `localStorage` key `audio-tools-theme`; otherwise the system color scheme decides.
- The top-bar theme icon toggles the theme. A text toggle also exists in Settings. The icon has a dynamic accessible label.

## Navigation and page placement

A single compact top bar replaces the previous sidebar:

- Left: Audio Tools brand.
- Primary navigation has two main workspaces: **Kiểm tra** (default) and **Sắp xếp**.
- Right utilities: **Công cụ** sidebar toggle, **Thư viện** link, Settings icon, theme icon, and Navidrome connection status pill.
- **Công cụ** opens the universal track sidebar on every page; the button keeps `aria-expanded` in sync and the sidebar stays open when switching workspaces or opening albums. With no track selected it shows a searchable library picker.
- **Thư viện** opens the album library and duplicate panel. It is a secondary workspace, not a third primary tab.
- **Cài đặt** is an icon button opening a two-column settings layout: the left column stacks **Kho nhạc**, **Navidrome / Subsonic**, and **Ghi tag & hoàn tác**; the right column stacks **Tính năng & nhận diện** and **Smart Playlist**. The **Tính năng & nhận diện** card shows `fpcalc` availability and an overall status badge (`Sẵn sàng`, `Đang tắt`, `Thiếu fpcalc`), default-on inline toggles that save immediately (`Bật nhận diện bài hát (Chromaprint)`, `Tự động lập chỉ mục thư viện`, `Tự động nhận diện khi thiếu metadata`, `Tra AcoustID trực tuyến`), indexed track count and progress bar, last index time, and a background **Cập nhật chỉ mục** / **Lập chỉ mục thư viện** action. The optional AcoustID client key lives in a collapsed disclosure in the same card.
- On small screens the top bar wraps into two rows: brand and utility icons on row 1, and a two-column segmented primary nav on row 2. Theme, tools, library, and status text collapse to icon/dot forms with accessible labels. When the sidebar is open on desktop, utility labels also collapse to icons so the top bar stays one line.

The page placement is optimized for checking files and organizing albums:

### Kiểm tra

- A compact scan panel at the top contains mode, optional folder, concurrency, and the primary start button in one row on desktop.
- Job status appears as a slim strip below the controls with counts, progress, cancel, and export links.
- During an active job, compact per-file updates are polled every second and merged into the library snapshot, so the progress bar, filter counts, and file table update live without rescanning the filesystem.
- Result filters are compact chips with counts, not large statistic cards.
- Search, refresh, and the file table follow directly below so results are visible in the first viewport.

### Sắp xếp

- A two-column layout on desktop: a sticky left side panel with the preview form and plan summary, and a wide right plan area.
- The plan targets `<Album>/<Track> - <Title>` directly under the vault; no artist folders are created. Files missing metadata stay outside the album layout at their current paths.
- The plan header holds the single primary **Áp dụng** action.
- Plan rows are grouped by destination album folder; rows without metadata are grouped under **Chưa đủ metadata — giữ nguyên**.
- The plan rows render 80 at a time and auto-load more near the end; each plan row shows two labeled path boxes: **Hiện tại** (neutral, original path) and **Đề xuất** (accent-tinted proposed destination), plus the status badge, reason, and rename action. Unchanged proposals return to the neutral style.
- `REVIEW` rows have an inline **Nhận diện Chromaprint** button (it runs automatically only in the metadata editor). Results expand beneath the row with source badge (`Thư viện` or `AcoustID`), match percentage, title/artist/album/year, and **Điền metadata**, which writes the candidate, refreshes the library, and rebuilds the plan.
- When visible `REVIEW` rows are missing title or artist, the plan header shows **Nhận diện thiếu metadata (N)**. After confirmation it processes the filtered list one by one with a progress bar and **Dừng** button; the status block fills the notice width and the **Dừng** button stays pinned at the right edge while the current filename changes. Candidates with ≥85% match are applied automatically, weaker matches are counted as not confident and left for manual review, and the plan rebuilds at the end. The buttons are disabled when recognition is off or `fpcalc` is unavailable, and the batch waits while the startup index is running.
- `CONFLICT` rows show a **Quick check chất lượng trùng đích** panel listing the source file and the existing/competing destination file(s) with roles (`Tệp hiện tại`, `Tệp đang có ở đích`), quality label, score, codec/rate/depth, and **Nên giữ** / **Nên xóa** badges. The plan tools expose **Quick check chất lượng (N tệp)**, a background BALANCED scoring job for only the conflicting files with progress, pinned **Dừng** button, and cached-result reuse; **Chỉ hiện trùng đích có thể dọn theo chất lượng (N)** filters the plan to actionable conflicts. Clear winners show per-group **Xóa bản kém** and bulk **Dọn bản kém (N nhóm)**, with confirmation that files move to `_Duplicates_Archive` and can be undone in **Bài trùng → Hoàn tác lưu trữ**. After cleanup the preview rebuilds: if the kept source won, it becomes `READY` for the destination; if the existing destination won, the duplicate source disappears. Ties, missing quality results, and uncertain review-only results stay visible with a warning and no delete action.
- If a preview has zero `READY` items, a notice explains that files are already in place and/or held in `Cần xem xét` for missing metadata. Starting a new preview clears the previous plan; a failed preview (for example a path outside the vault) shows the error with no stale plan left to apply.
- On mobile the side panel and plan stack in one column.

### Thư viện and album focus

- Library shows search, quality filter chips, and three segmented views: **Album**, **Bài hát** and **Bài trùng**.
- Each section renders in chunks with a `[data-lazy-more]` sentinel and an explicit **Hiển thị thêm** fallback:
  - Quality table: 100 rows per chunk.
  - Library album grid: 60 album cards per chunk; unassigned metadata-less list: 12 cards per chunk.
  - Library **Bài hát** list: 200 rows per chunk.
  - Duplicate groups: 30 groups per chunk.
  - Organizer plan rows: 80 rows per chunk (group headers show visible/total when a group is split across chunks).
- An `IntersectionObserver` with a ~500 px root margin clicks the chunk control automatically as the sentinel approaches the viewport; browsers without `IntersectionObserver` keep working with the manual buttons.
- Album cover images use `loading="lazy" decoding="async"`, drawer spectrogram images use `loading="lazy" decoding="async"`, and audio players use `preload="none"`.
- Large repeated cards/rows use CSS `content-visibility: auto` with intrinsic-size hints (album cards, organizer rows, duplicate groups) so off-screen content skips layout/paint.
- Cover responses send `Cache-Control: private, max-age=300`; generated spectrogram PNGs send `private, max-age=3600`. `/api/cover` and `/api/spectrogram` still generate/serve on demand only.
- Filtering/sorting/searching resets the relevant chunk to its first page, so typing never renders the full library.
- Library **Bài hát** lists every audio file (including metadata-less unassigned files) in a table with **Nghệ sĩ**, **Album**, **Bài hát** (title + filename + missing-tag badges), **Định dạng**, **Chất lượng**, and **Thêm** (file mtime date). Sort controls switch **A → Z**, **Z → A**, or **Mới thêm** (newest mtime first), using Vietnamese-aware alphabetic collation; search and quality filter chips apply to the list. Clicking a row opens the sidebar tool.
- Files with no album tag and missing a real title or artist tag never create a fake `Singles / Unknown Artist` album. They appear in a separate **Chưa gắn album — thiếu metadata** list below the album grid with **Thiếu tên bài** / **Thiếu nghệ sĩ** badges; the default view shows the first 12 cards and auto-loads/expands more, and search/filter matches appear in the same list. Every card is a display row that opens the sidebar tool on click.
- The **Bài trùng** tab lists byte, name, and metadata duplicate groups. Every file row is a display button that opens that file in the sidebar; duplicate-name groups show the persisted keeper (`đang chọn giữ`) in the list. Editing controls (listening, choose keeper, rename, metadata) live in the sidebar, not the main view. Duplicate groups render 30 at a time and auto-load more near the end; the duplicate scan itself still runs only when the user opens this mode.
- Opening an album enters focus mode with a back button to the library; the compact top bar stays visible so **Công cụ** and the rest of the utilities remain reachable.
- Browser history stores the album ID and `#album=<id>` so Back returns to the library view.

## Track drawer (universal sidebar tool)

The track panel is a non-modal right-side panel available from the top-bar **Công cụ** button on every page and from quality table rows, album track rows, Library unassigned cards, and duplicate file rows. The main view stays interactive and display-focused while it is open, so users can browse, filter, or start scans without closing the panel:

- header with title, smart subtitle (artist/album artist/album), **Đổi bài** button, and close button
- when no track is selected: a searchable picker of all library tracks (title, artist, album, format, path, quality badge); choosing a row loads that track in the sidebar
- audio preview using `/api/stream`
- quality badge, format badge, score badge
- primary action: analyze or re-analyze
- secondary actions: write quality tag, measure and write ReplayGain
- separate quiet destructive section: restore original tag
- duplicate context section above the tabs when the open file belongs to a loaded duplicate group: lists every group member with track tags, path, keeper/recommended badges, and clickable rows that switch the sidebar audio to that file; actions **Chọn giữ bản này** / **Bỏ chọn giữ** persist the choice, plus shortcuts to **Đổi tên** and **Sửa metadata**
- tabs:
  - **Tổng quan**: compact verdict summary and file metadata, plus **Đổi tên tệp** and **Sửa metadata**. Rename opens an inline same-folder form that keeps the audio extension, refuses overwrites, and can be undone in **Sắp xếp**. The metadata editor loads embedded tags directly from the file and edits title, artist, album artist, album, track/disc numbers, year, genre, and composer. Missing title shows a filename-based placeholder suggestion; a collapsible **Tag gốc trong tệp** viewer lists raw tags; unsupported/corrupt formats fall back to read-only raw metadata. The metadata editor includes **Nhận diện từ âm thanh** with a **Nhận diện bài hát** button; when `Tự động nhận diện khi thiếu metadata` is on (default), recognition runs automatically if title or artist is empty, and a disabled notice replaces the controls when recognition is turned off. Matching candidates show source, match percentage, title/artist/album/year, and an **Điền vào form** button that fills the editable fields for review before saving.
  - **Chất lượng**: verdict evidence, score, coverage, confidences, measured parameters, warnings, rule-by-rule status, and a collapsed technical block (LUFS, true peak, LRA, DR, crest factor, bit usage)
  - **Phổ tần**: spectrogram thumbnail and an **Mở popup** button; clicking the image or button opens a centered popup dialog with zoom toggle, Escape-to-close, backdrop-to-close, focus return, and body scroll lock

The spectrum popup is a modal `role="dialog"` / `aria-modal="true"` surface on top of the non-modal side panel; Escape closes the popup first, then the panel. The low-value on-demand advanced diagnostics section was removed from the panel; its backend endpoint remains available for API callers.

The panel stays open when switching workspaces or opening albums. On viewports at least 1280 px wide, the panel is docked beside the app shell: content reserves its width instead of being covered. Narrower viewports overlay the panel without a backdrop or dimming, so the visible main view remains clickable. There is no focus trap; Tab moves freely between the panel and the main view. Escape closes the panel unless focus is inside a text field, and focus returns to the opening control only when focus was inside the panel.

## States and feedback

- Empty, loading, error, and success states explain what happened and offer a next action where possible.
- Toasts appear in the bottom-right with a close button and auto-dismiss.
- Destructive actions ask for confirmation and are separated or styled quietly.
- Active jobs poll once per second; recognition index progress polls every 1.5 seconds while running, and completed jobs stop polling and show export links.
- Recognition toggles in Settings save immediately and update the status; inline organize recognition shows a loading state then candidates; batch recognition shows per-item counts, a progress bar, and a **Dừng** button; a summary notice and rebuilt plan follow completion.
- Sorting and filtering keep input focus by updating only the table or list container where practical.

## Accessibility

- Visible focus outlines use `--focus-ring` and are not removed.
- Icon-only buttons have `aria-label` and `title`.
- The top-bar **Công cụ** button uses `aria-expanded` and updates its accessible label when the sidebar opens and closes.
- Status uses text and shape plus color, never color alone.
- Active navigation sets `aria-current="page"`.
- Filter chips use `aria-pressed`; tabs use `role="tablist"`, `role="tab"`, and `aria-selected`.
- The track panel is an `<aside>` landmark labelled with `aria-labelledby`, not a modal dialog.
- The spectrogram popup uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, a focus trap between its controls, and returns focus to the trigger on close.
- Track rows are reachable by keyboard with Enter/Space.
- `prefers-reduced-motion` disables spinner and progress transitions.

## Responsive layout

- Desktop content max width is 1280 px with a sticky 56 px top bar. While the drawer is docked on wider desktop viewports, the top bar compacts utility buttons to icons to avoid wrapping.
- At <= 900 px the top bar wraps, the settings two-column grid stacks, the organizer switches to one column, album hero and detail grids stack, and the track panel narrows with the viewport; at <= 520 px it becomes full width.
- Track tables switch from columns to labeled cards at <= 720 px, so verdicts and scores stay on screen without horizontal scrolling.
- The organizer side panel is sticky on desktop with a viewport-bound max height and its own vertical scroll when content is taller than the screen.
- The scan bar uses full-width mode and folder fields on phones; placeholders are short examples while the help text below explains path rules.
- Verified at 280, 320, 390, 768, 1024, 1050, and 1440 px widths in light and dark themes, including short desktop viewports.
