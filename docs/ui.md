# UI and UI3 rules

The frontend is plain HTML, CSS, and JavaScript served by FastAPI. It has no build step and no component framework.

## Design system

`static/tokens.css` is the foundation layer. It defines raw values only there:

- semantic color roles: `--background`, `--foreground`, `--paper`, `--sidebar`, `--soft`, `--muted`, `--line`, `--interactive-border`, `--focus-ring`, `--overlay`, action colors, status tints
- light and dark values for every semantic color role via `:root[data-theme="dark"]`
- type scale: `--text-xs` 12, `--text-sm` 14, `--text-base` 16, `--text-md` 18, `--text-lg` 20, `--text-2xl` 24, `--text-xl` 29, `--text-3xl` 32, `--text-4xl` 40
- line heights: tight 1.3, normal 1.5, relaxed 1.75
- spacing scale: 1, 2, 3, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 60, 96 px tokens
- radius scale: 4, 8, 9, 12, 16 px
- control heights: compact 28 px, normal 40 px, touch 44 px
- icon sizes 16 and 24 px, stroke 1.75
- elevation: light shadow and dark-mode shadow tokens
- layout tokens: sidebar width, content max width, drawer width, table min width, cover sizes, toast width

`static/style.css` consumes only these tokens. It contains no hex, rgb, or hsl color values outside `tokens.css`. `scripts/check_ui.py` enforces this in CI.

## Theme

- Initial theme is read from `localStorage` key `audio-tools-theme`; otherwise the system color scheme decides.
- A toggle button appears in the sidebar and in Settings.
- Setting `data-theme="dark"` on `<html>` switches all semantic tokens.
- The sidebar button label changes between `Giao diện tối` and `Giao diện sáng`.

## Navigation

Only four top-level views exist:

1. **Kiểm tra** (default): quality scan controls, job card, eight summary cards, filterable track table.
2. **Thư viện**: album grid or duplicate panel, search, quality filter chips, library refresh.
3. **Sắp xếp**: organizer form, preview summary, grouped plan by album artist and album, per-track filename edit, apply, rollback.
4. **Cài đặt**: vault info, Navidrome/Subsonic settings, smart playlists, tag rollback, theme toggle.

Duplicates are a mode inside the Library view, not a separate navigation item. Tagging and diagnostics are inside the track drawer.

Navidrome connection status appears in the sidebar footer and opens Settings when clicked. The vault path is shown below it on desktop.

## Focus view

Opening an album from the Library:

- adds `focus-mode` to the app shell
- hides the sidebar on desktop and mobile
- shows a back button, album hero (cover, title, album artist, year, track count, duration, size, format and quality badges), an album scan action, and the track table
- stores the album ID in `history.state` and `#album=<id>` so browser Back returns to the library
- preserves the previous library scroll position where practical

The track drawer opens from any track row in the library, album view, or quality table.

## Track drawer

The drawer is a right-side dialog:

- header with title, artist, album artist, album, and close button
- audio player using `/api/stream`
- quality badge, format badge, score badge
- primary action: analyze or re-analyze
- secondary actions: write quality tag, measure and write ReplayGain
- separate quiet destructive section: restore original tag
- tabs:
  - **Tổng quan**: verdict summary, evidence list, file metadata
  - **Chất lượng**: score, coverage, confidence, measured band, estimated source rate, rule-by-rule status, warnings, spectrogram image
  - **Nâng cao**: loudness, true peak, LRA, DR estimate, bit usage, and on-demand advanced audit (ReplayGain, gapless, fingerprint, DSD)

The drawer supports Escape to close, returns focus to the opening control, traps Tab within visible focusable controls while open, and closes when clicking the backdrop.

## States and feedback

- Empty, loading, error, and success states include a short explanation and a next action where possible.
- Toasts appear in the bottom-right corner, have a close button, and auto-dismiss.
- Destructive actions (restore tags, restore organizer moves, archive duplicates, disconnect Navidrome) ask for confirmation and are visually separated or styled quietly.
- Scan jobs show status badge, progress bar, counts, errors, cancel button, and export links after completion.
- Job progress updates poll every second only while a job is active.

## Accessibility

- Visible focus outline using `--focus-ring` on all interactive controls; focus outlines are not removed.
- Icon-only buttons include `aria-label`.
- Status uses text plus color, never color alone.
- Nav buttons expose `aria-current="page"` for the active view.
- Filter chips and stat cards use `aria-pressed`.
- Tabs use `role="tablist"`, `role="tab"`, `aria-selected`.
- Drawer uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby`.
- Track rows are keyboard reachable with Enter/Space.
- `prefers-reduced-motion` disables spinner and progress transitions.
- Body text is not hidden or clipped for long Vietnamese labels.

## Responsive layout

- Desktop: fixed sticky sidebar (`--layout-sidebar`) and content max width (`--layout-content`).
- At <= 900 px: sidebar becomes a top header with brand, status pill, and a horizontal nav row; album hero and detail grids stack; drawer becomes full width.
- At <= 360 px: nav becomes a four-column grid with icon above label to keep all destinations visible.
- Tables keep a minimum width (`--layout-table-min`) and scroll inside `.table-wrap`; the page itself does not scroll horizontally.
- Verified at 320, 390, 768, 1050, and 1440 px widths.
