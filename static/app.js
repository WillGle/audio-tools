'use strict';

/* --------------------------------------------------------------------------
 * State & constants
 * ------------------------------------------------------------------------ */
const state = {
  view: 'quality',
  status: null,
  navidrome: null,
  navidromeTest: null,
  settingsDraft: null,
  settingsMessage: null,
  playlists: null,
  playlistsError: null,

  library: null,
  trackMap: new Map(),
  albumMap: new Map(),
  libraryMode: 'albums',
  librarySort: 'az',
  libraryFilter: 'all',
  librarySearch: '',
  libraryUnassignedLimit: 12,
  libraryAlbumLimit: 60,
  libraryFolderLimit: 60,
  libraryListLimit: 200,
  libraryScroll: 0,
  albumId: null,
  artistId: null,
  folderPath: null,

  duplicates: null,
  duplicatesLoading: false,
  duplicatesError: null,
  duplicatesTab: 'byte',
  duplicatesVisibleCount: 30,

  qualityFilter: 'all',
  qualitySearch: '',
  qualitySort: 'severity',
  qualityMode: 'BALANCED',
  qualityFolder: '',
  qualityConcurrency: '2',
  qualityLimit: 100,
  job: undefined, // undefined = not loaded yet, null = none
  pollTimers: {},

  albumJobs: new Map(),

  organizePlan: null,
  organizeMode: 'plan',
  organizeFolder: '',
  organizeFormat: '{track} - {title}',
  organizeFilter: 'all',
  organizeSearch: '',
  organizeBusy: false,
  organizeMessage: null,
  editPath: null,
  editValue: '',
  organizeRecognizingPath: null,
  organizeRecognition: null,
  organizeBatch: null,
  organizeConflicts: null,
  organizeVisibleCount: 80,
  organizeQualityOnly: false,
  organizeQualityJob: null,
  organizeQualityBusy: false,
  organizeQualityToken: null,
  organizeResolving: false,
  organizeApplying: false,
  organizeRecognitionToken: null,

  drawerOpen: false,
  trackPath: null,
  trackDetail: null,
  drawerResult: null,
  drawerLoading: false,
  drawerError: null,
  drawerTab: 'overview',
  trackAnalysis: null,
  trackAnalysisPath: null,
  trackAnalysisLoading: false,
  trackAnalysisError: null,
  spectrogramChannel: 'all',
  queueRenamingId: null,
  queueRenameDraft: '',
  drawerPickerSearch: '',
  renameEditing: false,
  renameDraft: '',
  renameError: null,
  renameSaving: false,
  trackBusy: false,
  spectrogramPath: null,
  spectrogramTitle: '',
  spectrogramZoom: false,
  spectrogramReturnFocus: null,
  metadataEditing: false,
  metadataLoading: false,
  metadataSaving: false,
  metadataData: null,
  metadataDraft: null,
  metadataError: null,
  metadataCandidates: null,
  metadataRecognizing: false,
  metadataRecognitionError: null,
  metadataRecognitionMeta: null,
  metadataAutoTried: false,
  metadataToken: null,
  metadataRecognizeToken: null,
  recognition: null,
  recognitionKeyDraft: '',
  recognitionMessage: null,
  recognitionPollTimer: null,
  lastFocusEl: null,
  historyLog: [],
  player: {
    track: null,
    queue: [],
    index: -1,
    playing: false,
    shuffle: false,
    repeat: 'off',
    volume: 80,
    currentTime: 0,
    duration: 0,
    audio: null,
    loadToken: null,
    pendingSeek: null,
    queues: [],
    activeQueueId: null,
  },
};

const MAX_QUEUES = 20;
const PLAYER_STORAGE_KEY = 'audio-tools-queues';
let playerPersistTimer = null;

const ICONS = {
  back: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"></path></svg>',
  play: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"></path></svg>',
  pause: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="3.5" height="14" rx="1"></rect><rect x="13.5" y="5" width="3.5" height="14" rx="1"></rect></svg>',
  more: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle></svg>',
  check: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"></path></svg>',
  warn: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8v5"></path><circle cx="12" cy="16.5" r=".8" fill="currentColor"></circle><circle cx="12" cy="12" r="9"></circle></svg>',
  minus: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"></path></svg>',
  folder: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>',
  sparkle: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v3m0 12v3M3 12h3m12 0h3"></path><circle cx="12" cy="12" r="3.5"></circle></svg>',
  close: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>',
};

const QUALITY_CARDS = [
  { key: 'all', label: 'Tất cả', sub: 'Toàn bộ tệp trong kho' },
  { key: 'hires', label: 'Hi-Res', sub: 'Lossless >16-bit hoặc >48 kHz' },
  { key: 'fake', label: 'Nghi fake', sub: 'Upscale hoặc padding bit' },
  { key: 'lossless', label: 'Lossless CD', sub: '16-bit / 44.1 kHz' },
  { key: 'lossy', label: 'Lossy', sub: 'MP3 / AAC / Opus…' },
  { key: 'review', label: 'Cần xem xét', sub: 'Phổ cắt hoặc chưa đủ dữ liệu' },
  { key: 'corrupt', label: 'Lỗi toàn vẹn', sub: 'Giải mã / checksum lỗi' },
  { key: 'unchecked', label: 'Chưa kiểm tra', sub: 'Chưa có kết quả còn hiệu lực' },
];

const SHORT_GROUPS = {
  hires: 'Hi-Res',
  fake: 'Nghi fake',
  lossless: 'Lossless',
  lossy: 'Lossy',
  review: 'Cần xét',
  corrupt: 'Lỗi',
  unchecked: 'Chưa KT',
};

const FORMAT_LABELS = {
  hires: 'Hi-Res',
  lossless: 'Lossless',
  lossy: 'Lossy',
  dsd: 'DSD',
  unknown: 'Khác',
};

const RULE_LABELS = {
  integrity: 'Toàn vẹn',
  metadata: 'Metadata',
  lossy_transcode: 'Nguồn lossy',
  bit_depth: 'Độ sâu bit',
  sample_rate: 'Sample rate',
  signal_defects: 'Lỗi tín hiệu',
};

const STATUS_LABELS = {
  PASS: 'Đạt',
  REVIEW: 'Xem xét',
  SUSPECT: 'Nghi vấn',
  FAIL: 'Lỗi',
  INCONCLUSIVE: 'Chưa kết luận',
  NOT_APPLICABLE: 'Không áp dụng',
};

const JOB_STATUS = {
  QUEUED: 'Đang chờ',
  SCANNING: 'Đang quét thư mục',
  RUNNING: 'Đang kiểm tra',
  CANCELLING: 'Đang huỷ',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã huỷ',
  FAILED: 'Lỗi',
  INTERRUPTED: 'Bị gián đoạn',
};

const ACTIVE_JOB_STATUS = new Set(['QUEUED', 'SCANNING', 'RUNNING', 'CANCELLING']);
const LAZY_PAGE_SIZE = { albums: 60, folders: 60, songs: 200, organize: 80, unassigned: 12 };

let lazyMoreObserver = null;
let lastRoutedHash = '';

function observeLazyMore() {
  if (lazyMoreObserver) {
    lazyMoreObserver.disconnect();
    lazyMoreObserver = null;
  }
  if (typeof IntersectionObserver === 'undefined') return;
  const targets = $$('[data-lazy-more]');
  if (!targets.length) return;
  lazyMoreObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const target = entry.target;
      lazyMoreObserver.unobserve(target);
      const button = target.matches('[data-action]') ? target : $('[data-action]', target);
      if (button && !button.disabled) button.click();
    }
  }, { rootMargin: '500px 0px' });
  targets.forEach((target) => lazyMoreObserver.observe(target));
}

/* --------------------------------------------------------------------------
 * Helpers
 * ------------------------------------------------------------------------ */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function fmtBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = n;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

function fmtDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('vi-VN');
}

function fmtDuration(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return '—';
  const total = Math.round(n);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function trackGroup(track) {
  return (track.quality && track.quality.group) || 'unchecked';
}

function trackMatchesGroup(track, group) {
  return group === 'all' || trackGroup(track) === group;
}

function qualityBadge(quality) {
  if (!quality) return '<span class="badge tone-muted">Chưa kiểm tra</span>';
  const tone = ['ok', 'warn', 'danger', 'info', 'muted'].includes(quality.tone) ? quality.tone : 'muted';
  return `<span class="badge tone-${tone}">${esc(quality.label || 'Chưa rõ')}</span>`;
}

function statusBadge(status) {
  const tone = { PASS: 'ok', REVIEW: 'warn', SUSPECT: 'danger', FAIL: 'danger', INCONCLUSIVE: 'muted', NOT_APPLICABLE: 'muted' }[status] || 'muted';
  return `<span class="badge tone-${tone}">${esc(STATUS_LABELS[status] || status || '—')}</span>`;
}

function jobStatusBadge(status) {
  const tone = status === 'COMPLETED' ? 'ok' : status === 'FAILED' ? 'danger'
    : status === 'CANCELLED' || status === 'INTERRUPTED' ? 'warn'
      : status === 'RUNNING' || status === 'SCANNING' ? 'info' : 'muted';
  return `<span class="badge tone-${tone}">${esc(JOB_STATUS[status] || status || '—')}</span>`;
}

function initials(text) {
  const words = String(text || '?').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function hashString(value) {
  let hash = 0;
  for (const ch of String(value || '')) hash = ((hash * 31) + ch.charCodeAt(0)) >>> 0;
  return hash;
}

function artClass(value) {
  return `art-${(hashString(value) % 6) + 1}`;
}

function trackCoverPath(track) {
  if (!track) return '';
  if (track.album_id) {
    const album = state.albumMap && state.albumMap.get(track.album_id);
    if (album && album.cover_track) return album.cover_track;
  }
  return track.path || '';
}

function coverInner(coverPath, label, glyph) {
  const safeLabel = esc(label || glyph || '♪');
  const img = coverPath
    ? `<img src="/api/cover?filepath=${encodeURIComponent(coverPath)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
    : '';
  return `<span class="cover-glyph">${safeLabel}</span>${img}`;
}

function albumCoverClass(album) {
  return artClass(album.id || album.album || album.album_artist);
}

function coverHtml(album, opts = {}) {
  const first = album.cover_track || '';
  const label = initials(album.album || album.album_artist);
  const cls = opts.hero ? 'cover hero' : 'cover';
  const extra = opts.round ? ' artist-cover' : '';
  const art = artClass(album.id || album.album || album.album_artist);
  return `<span class="${cls}${extra} ${art}" aria-hidden="true">${coverInner(first, label, label)}</span>`;
}

function trackCoverHtml(track, opts = {}) {
  const cls = opts.tiny ? 'cover tiny' : 'cover';
  const extra = opts.round ? ' artist-cover' : '';
  const art = artClass(track.path || track.title || '');
  return `<span class="${cls}${extra} ${art}" aria-hidden="true">${coverInner(trackCoverPath(track), initials(track.title || track.filename), '♪')}</span>`;
}

function groupTone(group) {
  if (group === 'corrupt' || group === 'fake') return 'danger';
  if (group === 'review') return 'warn';
  if (group === 'lossy') return 'warn';
  if (group === 'unchecked') return 'muted';
  if (group === 'hires') return 'good';
  if (group === 'lossless') return 'info';
  return 'muted';
}

function groupShortLabel(group) {
  const map = {
    hires: 'Hi-Res', lossless: 'Lossless', lossy: 'Lossy', review: 'Cần xét',
    fake: 'Nghi fake', corrupt: 'Lỗi', unchecked: 'Chưa KT',
  };
  return map[group] || group || 'Chưa KT';
}

function trackDurationSeconds(track) {
  const n = Number(track && track.duration);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function trackArtistName(track) {
  return (track && (track.artist || track.album_artist)) || 'Chưa rõ nghệ sĩ';
}

let artistCache = null;

function getArtists() {
  if (artistCache) return artistCache;
  const tracks = (state.library && state.library.tracks) || [];
  const albums = (state.library && state.library.albums) || [];
  const albumMap = new Map(albums.map((album) => [album.id, album]));
  const map = new Map();
  for (const track of tracks) {
    const name = trackArtistName(track);
    const key = name.trim().toLocaleLowerCase('vi');
    let entry = map.get(key);
    if (!entry) {
      entry = { name, tracks: [], albums: [], coverTrack: '', albumIds: new Set() };
      map.set(key, entry);
    }
    entry.tracks.push(track);
    if (track.album_id && !entry.albumIds.has(track.album_id)) {
      entry.albumIds.add(track.album_id);
      const album = albumMap.get(track.album_id);
      if (album) entry.albums.push(album);
    }
    if (!entry.coverTrack) {
      const album = track.album_id ? albumMap.get(track.album_id) : null;
      entry.coverTrack = (album && album.cover_track) || track.path || '';
    }
  }
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  const list = Array.from(map.values()).sort((a, b) => collator.compare(a.name, b.name));
  list.forEach((entry, index) => { entry.id = `a${index + 1}`; });
  artistCache = list;
  return artistCache;
}

function artistById(id) {
  return getArtists().find((artist) => artist.id === id) || null;
}

function albumById(id) {
  return state.albumMap.get(id) || null;
}

function albumTracks(album) {
  if (!album || !state.library) return [];
  const tracks = (state.library.tracks || []).filter((track) => track.album_id === album.id);
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  const discNum = (t) => (/^\d+$/.test(String(t.disc || '')) ? Number(t.disc) : 0);
  const trackNum = (t) => (/^\d+$/.test(String(t.track || '')) ? Number(t.track) : 0);
  return tracks.sort((a, b) => discNum(a) - discNum(b) || trackNum(a) - trackNum(b)
    || collator.compare(a.filename || '', b.filename || '') || collator.compare(a.path || '', b.path || ''));
}

function albumSummary(album) {
  const groups = album.quality_groups || {};
  const bad = (groups.corrupt || 0) + (groups.fake || 0);
  const review = groups.review || 0;
  const unchecked = groups.unchecked || 0;
  const lossy = groups.lossy || 0;
  const total = album.track_count || 0;
  if (bad) return { label: `${bad} bất thường`, tone: 'danger', note: `${bad} tệp nghi fake hoặc lỗi toàn vẹn` };
  if (review) return { label: `${review} cần xem xét`, tone: 'warn', note: `${review} tệp cần kiểm tra thêm` };
  if (unchecked === total && total) return { label: 'Chưa kiểm tra', tone: 'muted', note: 'Chưa có kết quả chất lượng' };
  if (lossy === total && total) return { label: 'Lossy', tone: 'muted', note: 'Toàn bộ là lossy' };
  if (unchecked) return { label: `${unchecked} chưa kiểm tra`, tone: 'muted', note: `${unchecked} tệp chưa có kết quả` };
  const good = (groups.hires || 0) + (groups.lossless || 0);
  return { label: 'Phổ đạt', tone: 'good', note: `${good}/${total} tệp đạt` };
}

function formatSummary(album) {
  const classes = Object.keys(album.format_classes || {});
  if (!classes.length) return 'Chưa rõ';
  return classes.map((key) => FORMAT_LABELS[key] || key).join(' · ');
}

function albumQualityBadges(album) {
  const groups = album.quality_groups || {};
  const order = ['corrupt', 'fake', 'review', 'unchecked', 'lossy', 'hires', 'lossless'];
  const badges = [];
  for (const key of order) {
    if (!groups[key]) continue;
    const tone = key === 'corrupt' || key === 'fake' ? 'danger'
      : key === 'review' || key === 'lossy' ? 'warn'
        : key === 'unchecked' ? 'muted' : 'ok';
    badges.push(`<span class="badge tone-${tone}">${groups[key]} ${esc(SHORT_GROUPS[key] || key)}</span>`);
    if (badges.length >= 3) break;
  }
  return badges.join('');
}

function isActiveJob(status) {
  return ACTIVE_JOB_STATUS.has(status);
}

function navidromeScanNote(scan) {
  if (!scan) return '';
  if (scan.success) return ' · đã yêu cầu Navidrome cập nhật';
  return ` · Navidrome: ${scan.message || 'chưa cập nhật được'}`;
}

function setLibrary(lib) {
  state.library = lib;
  state.trackMap = new Map((lib.tracks || []).map((track) => [track.path, track]));
  state.albumMap = new Map((lib.albums || []).map((album) => [album.id, album]));
  artistCache = null;
  const player = state.player;
  if (player) {
    if (player.track) {
      const fresh = state.trackMap.get(player.track.path);
      if (fresh) {
        player.track = fresh;
        if (player.queue && player.queue.length) {
          player.queue = player.queue.map((item) => state.trackMap.get(item.path) || item);
          const idx = player.queue.findIndex((item) => item.path === fresh.path);
          if (idx !== -1) player.index = idx;
        }
      }
    }
    if (player.queue && player.queue.length) {
      player.queue = player.queue.map((item) => state.trackMap.get(item.path) || item);
    }
  }
}

function recomputeQualityStats() {
  const lib = state.library;
  if (!lib) return;
  const totals = {};
  const albumCounts = new Map();
  for (const album of lib.albums || []) albumCounts.set(album.id, {});
  for (const track of lib.tracks || []) {
    const group = trackGroup(track);
    totals[group] = (totals[group] || 0) + 1;
    const counts = albumCounts.get(track.album_id);
    if (counts) counts[group] = (counts[group] || 0) + 1;
  }
  const quality = {};
  for (const key of ['hires', 'fake', 'lossless', 'lossy', 'review', 'corrupt', 'unchecked']) {
    quality[key] = totals[key] || 0;
  }
  lib.stats = { ...(lib.stats || {}), quality };
  for (const album of lib.albums || []) album.quality_groups = albumCounts.get(album.id) || {};
}

function updateChipCounts(action, counts) {
  $$(`#view .chip[data-action="${action}"]`).forEach((chip) => {
    const count = chip.querySelector('.chip-count');
    if (count) count.textContent = counts[chip.dataset.filter] ?? 0;
  });
}

function refreshLiveQualityUI() {
  if (!state.library) return;
  const stats = state.library.stats || { quality: {}, total_tracks: 0 };
  const counts = { all: stats.total_tracks || 0, ...(stats.quality || {}) };
  if (state.view === 'quality') {
    updateChipCounts('quality-filter', counts);
    renderQualityTable();
  } else if (state.view === 'library') {
    if (state.albumId || state.artistId) render();
    else renderLibraryContent();
  }
}

function applyQualityUpdates(updates) {
  if (!state.library || !Array.isArray(updates) || !updates.length) return;
  let changed = false;
  for (const update of updates) {
    const track = state.trackMap.get(update.filepath);
    const quality = update.quality;
    if (!track || !quality) continue;
    // FAST is preliminary: never hide an existing BALANCED/DEEP verdict live.
    if (quality.code === 'PRELIMINARY' && track.quality && track.quality.code !== 'PRELIMINARY') continue;
    if (track.quality && track.quality.code === quality.code && track.quality.label === quality.label
        && track.quality.summary === quality.summary && track.score === update.score && track.analyzed === true) continue;
    track.quality = quality;
    track.score = update.score;
    track.analyzed = true;
    changed = true;
  }
  if (!changed) return;
  recomputeQualityStats();
  refreshLiveQualityUI();
}

async function api(url, options = {}) {
  const opts = { ...options };
  if (opts.body && typeof opts.body !== 'string') opts.body = JSON.stringify(opts.body);
  if (opts.body) opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const response = await fetch(url, opts);
  let data = null;
  try { data = await response.json(); } catch (e) { data = null; }
  if (!response.ok) {
    const detail = data && data.detail ? data.detail : `Lỗi HTTP ${response.status}`;
    const error = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    error.status = response.status;
    throw error;
  }
  return data;
}

function toast(message, tone = 'info', timeout = 6000) {
  const stack = $('#toast-stack');
  if (!stack) return;
  const node = document.createElement('div');
  node.className = `toast ${tone}`;
  const dot = document.createElement('span');
  dot.className = 'toast-dot';
  dot.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Đóng thông báo');
  close.textContent = '×';
  close.addEventListener('click', () => node.remove());
  node.append(dot, text, close);
  stack.append(node);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  if (timeout > 0) setTimeout(() => node.remove(), timeout);
}

function updateThemeLabel() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const btn = $('#theme-toggle');
  if (btn) {
    const label = dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }
}

function toggleTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = dark ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('audio-tools-theme', next); } catch (e) {}
  updateThemeLabel();
}

/* --------------------------------------------------------------------------
 * Data loading
 * ------------------------------------------------------------------------ */
async function loadStatus() {
  state.status = await api('/api/status');
  state.navidrome = state.status.navidrome;
  if (state.navidrome) state.settingsDraft = null;
  updateSidebar();
}

async function loadRecognitionStatus() {
  try {
    state.recognition = await api('/api/recognize/status');
  } catch (e) {
    if (state.recognition) state.recognition.error = e.message;
  }
  scheduleRecognitionPoll();
  return state.recognition;
}

async function updateRecognitionSetting(key, value) {
  try {
    state.recognition = await api('/api/recognize/config', { method: 'POST', body: { [key]: value } });
    state.recognitionMessage = { tone: 'success', text: 'Đã lưu cài đặt nhận diện.' };
    scheduleRecognitionPoll();
    if (state.view === 'settings') render();
    if (state.trackPath && state.metadataEditing) renderDrawerBody();
    toast('Đã cập nhật cài đặt nhận diện.', 'ok');
  } catch (e) {
    toast(e.message, 'danger');
    await loadRecognitionStatus();
    if (state.view === 'settings') render();
  }
}

function renderWorkspaceIfActive() {
  if (['quality', 'library', 'organize'].includes(state.view)) render();
}

function scheduleRecognitionPoll() {
  if (state.recognitionPollTimer) {
    clearTimeout(state.recognitionPollTimer);
    state.recognitionPollTimer = null;
  }
  const running = Boolean(state.recognition && state.recognition.index && state.recognition.index.running);
  if (!running) return;
  state.recognitionPollTimer = setTimeout(async () => {
    state.recognitionPollTimer = null;
    const wasRunning = Boolean(state.recognition && state.recognition.index && state.recognition.index.running);
    await loadRecognitionStatus();
    const isRunning = Boolean(state.recognition && state.recognition.index && state.recognition.index.running);
    if (state.view === 'settings') render();
    else if (state.view === 'organize' && wasRunning && !isRunning) renderOrganizeView();
  }, 1500);
}

async function loadLibrary(force = false) {
  const lib = await api(`/api/library${force ? '?refresh=true' : ''}`);
  setLibrary(lib);
  if (state.status && lib.stats) state.status.stats = lib.stats;
}

async function refreshLibrary(force = true) {
  try {
    await loadLibrary(force);
  } catch (e) {
    toast(`Không làm mới được thư viện: ${e.message}`, 'danger');
  }
}

async function loadDuplicates(force = false) {
  if (state.duplicatesLoading) return;
  state.duplicatesLoading = true;
  state.duplicatesError = null;
  state.duplicatesVisibleCount = 30;
  if (state.view === 'organize' && state.organizeMode === 'duplicates') renderOrganizeView();
  else if (state.view === 'library') renderLibraryView();
  try {
    state.duplicates = await api(`/api/duplicates${force ? '?refresh=true' : ''}`);
  } catch (e) {
    state.duplicatesError = e.message;
  } finally {
    state.duplicatesLoading = false;
    if (state.view === 'organize' && state.organizeMode === 'duplicates') renderOrganizeView();
    else if (state.view === 'library') renderLibraryView();
  }
}

async function loadLatestJob() {
  try {
    const jobs = await api('/api/scoring/jobs');
    if (state.job !== undefined) return;
    state.job = jobs && jobs.length ? jobs[0] : null;
    if (state.job && isActiveJob(state.job.status)) startQualityPolling(state.job.id);
    if (state.view === 'quality') renderJobSlot();
  } catch (e) {
    if (state.view === 'quality') renderJobSlot();
  }
}

let playlistsRequested = false;
async function loadPlaylists(force = false) {
  if (playlistsRequested && state.playlists && !force) return;
  playlistsRequested = true;
  state.playlistsError = null;
  try {
    const res = await api('/api/navidrome/smart-playlists');
    state.playlists = res.playlists || [];
  } catch (e) {
    state.playlistsError = e.message;
  }
  if (state.view === 'settings') render();
}

/* --------------------------------------------------------------------------
 * Polling scoring jobs
 * ------------------------------------------------------------------------ */
function pollJob(jobId, onUpdate, onDone, onError) {
  if (state.pollTimers[jobId]) clearTimeout(state.pollTimers[jobId]);
  let failures = 0;
  const tick = async () => {
    try {
      const job = await api(`/api/scoring/jobs/${encodeURIComponent(jobId)}`);
      failures = 0;
      await onUpdate(job);
      if (!isActiveJob(job.status)) {
        delete state.pollTimers[jobId];
        await onDone(job);
        return;
      }
    } catch (e) {
      failures += 1;
      if (failures <= 3) {
        if (failures === 1) toast(`Không đọc được tiến độ quét: ${e.message}`, 'danger');
        state.pollTimers[jobId] = setTimeout(tick, 1500);
        return;
      }
      delete state.pollTimers[jobId];
      if (onError) await onError(e);
      else await onDone(null);
      return;
    }
    state.pollTimers[jobId] = setTimeout(tick, 1000);
  };
  tick();
}

function startQualityPolling(jobId) {
  let lastSeq = 0;
  const fetchUpdates = async () => {
    const updates = [];
    for (let page = 0; page < 40; page += 1) {
      const batch = await api(`/api/scoring/jobs/${encodeURIComponent(jobId)}/updates?after_seq=${lastSeq}&limit=500`);
      if (!Array.isArray(batch) || !batch.length) break;
      updates.push(...batch);
      lastSeq = batch[batch.length - 1].seq;
      if (batch.length < 500) break;
    }
    applyQualityUpdates(updates);
  };
  pollJob(jobId, async (job) => {
    state.job = job;
    if (state.view === 'quality') renderJobSlot();
    try {
      await fetchUpdates();
    } catch (e) {
      // Keep progress polling alive; the next tick retries from the same sequence.
    }
  }, async (job) => {
    state.job = job;
    try {
      await fetchUpdates();
    } catch (e) {}
    await refreshLibrary(true);
    if (job && job.status === 'COMPLETED') toast('Đã quét xong chất lượng.', 'ok');
    else if (job && job.status === 'FAILED') toast(job.message || 'Lượt quét lỗi.', 'danger');
    else if (job && job.status === 'CANCELLED') toast('Đã huỷ lượt quét; kết quả trước đó vẫn được giữ.', 'warn');
    else if (job && job.status === 'INTERRUPTED') toast(job.message || 'Lượt quét bị gián đoạn.', 'warn');
    if (state.view === 'quality') renderQualityView();
    else if (state.view === 'library') render();
  }, async (e) => {
    // Keep the active job visible instead of silently enabling a duplicate scan.
    if (state.job && state.job.id === jobId) {
      state.job = { ...state.job, message: `Không đọc được tiến độ quét: ${e.message}` };
      if (state.view === 'quality') renderJobSlot();
    }
  });
}

async function startQualityScan() {
  if (state.job && isActiveJob(state.job.status)) return;
  const folder = state.qualityFolder.trim();
  try {
    const res = await api('/api/scoring/jobs', {
      method: 'POST',
      body: {
        folder,
        mode: state.qualityMode,
        concurrency: Number(state.qualityConcurrency) || 2,
      },
    });
    state.job = {
      id: res.job_id, status: 'QUEUED', total: 0, completed: 0, errors: 0,
      options: { folder, mode: state.qualityMode, concurrency: Number(state.qualityConcurrency) || 2 },
    };
    startQualityPolling(res.job_id);
    if (state.view === 'quality') renderQualityView();
    toast('Đã bắt đầu quét chất lượng.', 'info');
  } catch (e) {
    toast(`Không bắt đầu được lượt quét: ${e.message}`, 'danger');
  }
}

async function startAlbumScan(album) {
  const existing = state.albumJobs.get(album.id);
  if (existing && isActiveJob(existing.status)) return;
  try {
    const res = await api('/api/scoring/jobs', {
      method: 'POST',
      body: { filepaths: album.track_paths, mode: 'BALANCED', concurrency: 2 },
    });
    const initial = {
      albumId: album.id, id: res.job_id, status: 'QUEUED',
      total: album.track_count, completed: 0, errors: 0, message: '',
    };
    state.albumJobs.set(album.id, initial);
    renderAlbumScanArea();
    pollJob(res.job_id, (job) => {
      if (!job) return;
      const current = state.albumJobs.get(album.id);
      if (!current || current.id !== res.job_id) return;
      state.albumJobs.set(album.id, { ...current, ...job, id: res.job_id, albumId: album.id });
      if (state.view === 'library' && state.albumId === album.id) renderAlbumScanArea();
    }, async (job) => {
      const current = state.albumJobs.get(album.id);
      if (!current || current.id !== res.job_id) return;
      if (job) {
        state.albumJobs.set(album.id, { ...current, ...job, id: res.job_id, albumId: album.id });
      } else {
        state.albumJobs.set(album.id, { ...current, status: 'FAILED', message: 'Không đọc được tiến độ kiểm tra album.' });
        toast('Không đọc được tiến độ kiểm tra album.', 'danger');
      }
      await refreshLibrary(true);
      if (job && job.status === 'COMPLETED') toast(`Đã kiểm tra album “${album.album}”.`, 'ok');
      else if (job && job.status === 'FAILED') toast(job.message || 'Kiểm tra album lỗi.', 'danger');
      if (state.view === 'library') render();
      else if (state.view === 'quality') renderQualityView();
    });
  } catch (e) {
    toast(`Không bắt đầu được kiểm tra album: ${e.message}`, 'danger');
  }
}

/* --------------------------------------------------------------------------
 * Sidebar & view shell
 * ------------------------------------------------------------------------ */
function updateSidebar() {
  $$('.tab[data-route]').forEach((btn) => {
    const route = btn.dataset.route;
    const active = route === state.view;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  const settingsBtn = $('#nav-settings');
  if (settingsBtn) {
    if (state.view === 'settings') settingsBtn.setAttribute('aria-current', 'page');
    else settingsBtn.removeAttribute('aria-current');
  }
  const pillText = $('#navidrome-pill-text');
  const dot = $('#navidrome-dot');
  const pill = $('#navidrome-pill');
  if (pillText && dot) {
    let label = 'Navidrome · Chưa kết nối';
    let shortLabel = 'Navidrome chưa kết nối';
    let cls = 'status-dot';
    if (state.navidromeTest && state.navidromeTest.success) {
      label = 'Navidrome · Đã kết nối';
      shortLabel = 'Navidrome đã kết nối';
      cls = 'status-dot ok';
    } else if (state.navidromeTest && state.navidromeTest.success === false) {
      label = 'Navidrome · Lỗi kết nối';
      shortLabel = 'Navidrome lỗi kết nối';
      cls = 'status-dot warn';
    } else if (state.navidrome && state.navidrome.configured) {
      label = 'Navidrome · Đã cấu hình';
      shortLabel = 'Navidrome đã cấu hình';
      cls = 'status-dot ok';
    }
    pillText.textContent = label;
    dot.className = cls;
    if (pill) {
      pill.setAttribute('aria-label', shortLabel);
      pill.title = shortLabel;
    }
  }
  updateThemeLabel();
}

function titleForView(view) {
  if (view === 'quality') return 'Kiểm tra chất lượng · Audio Tools';
  if (view === 'library') return 'Thư viện · Audio Tools';
  if (view === 'organize') return 'Sắp xếp · Audio Tools';
  return 'Cài đặt · Audio Tools';
}

function currentHash() {
  if (state.view === 'quality') {
    return state.qualityFilter && state.qualityFilter !== 'all' ? `#quality/${encodeURIComponent(state.qualityFilter)}` : '#quality';
  }
  if (state.view === 'organize') {
    if (state.organizeMode === 'duplicates') return '#organize/duplicates';
    return state.organizeFilter && state.organizeFilter !== 'all'
      ? `#organize/${encodeURIComponent(state.organizeFilter)}` : '#organize';
  }
  if (state.view === 'library') {
    if (state.artistId) return `#artist/${encodeURIComponent(state.artistId)}`;
    if (state.albumId) return `#album/${encodeURIComponent(state.albumId)}`;
    if (state.folderPath !== null) return `#folder/${encodeURIComponent(state.folderPath)}`;
    if (state.libraryMode === 'artists') return '#library/artists';
    if (state.libraryMode === 'songs') return '#library/songs';
    if (state.libraryMode === 'folders') return '#library/folders';
    return '#library';
  }
  return '#settings';
}

function syncHash(replace = false) {
  const next = currentHash();
  lastRoutedHash = next;
  if (!next || location.hash === next) return;
  try {
    if (replace) history.replaceState({ audioTools: true }, '', next);
    else history.pushState({ audioTools: true }, '', next);
  } catch (e) {
    try { location.hash = next; } catch (err) {}
  }
}

function render() {
  updateSidebar();
  const viewRoot = $('#view');
  if (!viewRoot) return;
  const albumFocus = state.view === 'library' && Boolean(state.albumId || state.artistId || state.folderPath !== null);
  viewRoot.classList.add('view', 'active');
  viewRoot.classList.toggle('album-focus-mode', albumFocus);
  viewRoot.dataset.view = state.view;
  const inspector = $('#track-inspector');
  if (inspector) {
    inspector.hidden = !state.drawerOpen;
    inspector.setAttribute('aria-hidden', state.drawerOpen ? 'false' : 'true');
  }
  document.body.classList.toggle('inspector-open', Boolean(state.drawerOpen));

  if (state.view === 'quality') renderQualityView();
  else if (state.view === 'library') {
    if (state.albumId) renderAlbumView();
    else if (state.artistId) renderArtistFocusView();
    else if (state.folderPath !== null) renderFolderFocusView();
    else renderLibraryView();
  } else if (state.view === 'organize') renderOrganizeView();
  else renderSettingsView();
  observeLazyMore();
}

function renderFatal(error) {
  const view = $('#view');
  view.innerHTML = `
    <div class="empty-state danger" role="alert">
      <h2>Không tải được ứng dụng</h2>
      <p>${esc(error.message || 'Lỗi không xác định')}</p>
      <p>Kiểm tra kết nối tới máy chủ rồi thử lại.</p>
      <button class="btn primary" type="button" data-action="reload-app">Thử lại</button>
    </div>`;
}

function setView(view) {
  navigate(view, { fromNav: true });
}

function navigate(route, options = {}) {
  if (route === 'duplicates' || route === 'inbox') {
    state.view = 'organize';
    state.organizeMode = 'duplicates';
  } else {
    state.view = route === 'settings' ? 'settings' : (['quality', 'organize', 'library'].includes(route) ? route : 'quality');
  }
  if (state.view === 'library' && options.fromNav) {
    state.albumId = null;
    state.artistId = null;
    state.folderPath = null;
    state.libraryMode = 'albums';
  }
  if (state.view === 'organize' && options.fromNav) state.organizeMode = 'plan';
  if (state.view !== 'library') {
    state.albumId = null;
    state.artistId = null;
    state.folderPath = null;
  }
  document.title = titleForView(state.view);
  if (!options.fromHash) syncHash(Boolean(options.replaceHash));
  if (state.view === 'quality' && state.job === undefined) {
    render();
    loadLatestJob();
  } else {
    render();
  }
  if (state.view === 'settings') {
    loadPlaylists();
    loadRecognitionStatus().then(() => {
      if (state.view === 'settings') render();
    });
  }
  if (!options.keepScroll) window.scrollTo(0, 0);
}

function parseLocationHash() {
  const raw = String(location.hash || '').replace(/^#/, '');
  if (!raw) return { route: 'quality' };
  // Legacy form #album=<id>
  const legacyAlbum = /^album=(.+)$/.exec(raw);
  if (legacyAlbum) {
    try { return { route: 'album', arg: decodeURIComponent(legacyAlbum[1]) }; } catch (e) { return { route: 'library' }; }
  }
  const parts = raw.split('/');
  const route = parts[0];
  let arg = parts.slice(1).join('/');
  try { arg = decodeURIComponent(arg); } catch (e) {}
  return { route, arg };
}

function applyLocationHash(options = {}) {
  lastRoutedHash = location.hash || '';
  const parsed = parseLocationHash();
  const { route, arg } = parsed;
  if (route === 'quality') {
    const valid = ['all', 'hires', 'fake', 'lossless', 'lossy', 'review', 'corrupt', 'unchecked'];
    state.qualityFilter = valid.includes(arg) ? arg : 'all';
    state.view = 'quality';
  } else if (route === 'library') {
    state.view = 'library';
    state.albumId = null;
    state.artistId = null;
    state.folderPath = null;
    if (arg === 'artists') state.libraryMode = 'artists';
    else if (arg === 'songs') state.libraryMode = 'songs';
    else if (arg === 'folders') state.libraryMode = 'folders';
    else if (arg === 'duplicates') {
      state.view = 'organize';
      state.organizeMode = 'duplicates';
    } else state.libraryMode = 'albums';
  } else if (route === 'album') {
    state.view = 'library';
    state.albumId = arg || null;
    state.artistId = null;
    state.folderPath = null;
    if (state.albumId && !state.albumMap.has(state.albumId)) state.albumId = null;
  } else if (route === 'artist') {
    state.view = 'library';
    state.libraryMode = 'artists';
    state.albumId = null;
    state.artistId = arg || null;
    state.folderPath = null;
    if (state.artistId && !artistById(state.artistId)) state.artistId = null;
  } else if (route === 'folder') {
    state.view = 'library';
    state.libraryMode = 'folders';
    state.albumId = null;
    state.artistId = null;
    state.folderPath = arg || '';
  } else if (route === 'organize') {
    state.view = 'organize';
    state.albumId = null;
    state.artistId = null;
    state.folderPath = null;
    if (arg === 'duplicates') state.organizeMode = 'duplicates';
    else {
      state.organizeMode = 'plan';
      const valid = ['all', 'READY', 'REVIEW', 'CONFLICT', 'UNCHANGED'];
      state.organizeFilter = valid.includes(arg) ? arg : 'all';
    }
  } else if (route === 'duplicates') {
    state.view = 'organize';
    state.organizeMode = 'duplicates';
  } else if (route === 'settings') {
    state.view = 'settings';
  } else if (route === 'track') {
    state.view = 'quality';
  } else {
    state.view = 'quality';
  }
  document.title = titleForView(state.view);
  if (!options.keepScroll) window.scrollTo(0, 0);
  render();
  if (state.view === 'settings') {
    loadPlaylists();
    loadRecognitionStatus().then(() => { if (state.view === 'settings') render(); });
  }
  if (state.view === 'quality' && state.job === undefined) loadLatestJob();
  if (route === 'track' && arg) openTrack(arg);
}

function pushHistory(title, meta, undoAction = '', undoLabel = 'Hoàn tác', moves = null) {
  const normalized = Array.isArray(moves)
    ? moves.filter((move) => move && move.from && move.to).map((move) => ({ from: move.from, to: move.to }))
    : [];
  state.historyLog.unshift({
    title, meta, action: undoAction, label: undoLabel, at: Date.now(),
    moves: normalized.length ? normalized : undefined,
  });
  if (state.historyLog.length > 20) state.historyLog.length = 20;
  renderHistoryPanel();
}

function fmtHistoryTime(ms) {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}

function renderHistoryPanel() {
  const body = $('#history-body');
  if (!body) return;
  const entries = state.historyLog || [];
  const logHtml = entries.length
    ? `<div class="history-section-title">Thao tác gần đây</div>${entries.map((entry) => `
        <div class="history-item">
          <div class="history-copy">
            <strong>${esc(entry.title)}</strong>
            <span class="muted">${esc(entry.meta)} · ${esc(fmtHistoryTime(entry.at))}</span>
            ${entry.action ? `<button class="btn small" type="button" data-action="${esc(entry.action)}">${esc(entry.label || 'Hoàn tác')}</button>` : ''}
          </div>
        </div>`).join('')}`
    : '<p class="field-help">Chưa có thao tác nào trong phiên này. Các nút bên dưới khôi phục trực tiếp từ journal trên máy chủ.</p>';
  body.innerHTML = `
    ${logHtml}
    <div class="history-section-title">Khôi phục từ journal</div>
    <div class="history-item">
      <div class="history-copy">
        <strong>Sắp xếp tệp</strong>
        <span class="muted">Trả tệp đã đổi tên/di chuyển về vị trí trước đó</span>
        <button class="btn small" type="button" data-action="organize-rollback">Khôi phục vị trí cũ</button>
      </div>
    </div>
    <div class="history-item">
      <div class="history-copy">
        <strong>Lưu trữ bài trùng</strong>
        <span class="muted">Khôi phục bản đã đưa vào _Duplicates_Archive</span>
        <button class="btn small" type="button" data-action="rollback-dupes">Hoàn tác lưu trữ</button>
      </div>
    </div>
    <div class="history-item">
      <div class="history-copy">
        <strong>Tag đã ghi</strong>
        <span class="muted">Khôi phục metadata gốc từ bản sao lưu SQLite</span>
        <button class="btn small" type="button" data-action="rollback-all-tags">Khôi phục toàn bộ tag</button>
      </div>
    </div>`;
}

function renderQueuePanel() {
  const body = $('#queue-body');
  if (!body) return;
  const p = state.player;
  const queues = p.queues || [];
  if (!queues.length) {
    body.innerHTML = `<div class="empty-state">
      <h3>Chưa có hàng đợi</h3>
      <p>Phát một album, nghệ sĩ, thư mục hoặc danh sách bài hát để tạo hàng đợi đầu tiên. Mỗi hàng đợi giữ riêng bài và vị trí đang nghe.</p>
    </div>`;
    return;
  }
  const active = currentQueueRecord();
  const cards = queues.map((queue) => {
    const isActive = Boolean(active && queue.id === active.id);
    const currentIndex = Math.max(0, Math.min(queue.paths.length - 1, Number(queue.index) || 0));
    const currentTrack = state.trackMap.get(queue.paths[currentIndex]);
    const renaming = state.queueRenamingId === queue.id;
    const head = renaming
      ? `<form id="queue-rename-form" class="inline-edit queue-rename-form" data-queue-id="${esc(queue.id)}">
          <input id="queue-rename-input" class="input" type="text" maxlength="80" value="${esc(state.queueRenameDraft)}" aria-label="Tên hàng đợi mới">
          <button type="submit" class="btn small primary">Lưu</button>
          <button type="button" class="btn small" data-action="queue-rename-cancel">Hủy</button>
        </form>`
      : `<div class="queue-card-head">
          <button type="button" class="queue-card-main" data-action="queue-activate" data-queue-id="${esc(queue.id)}">
            <strong>${esc(queue.name)}</strong>
            <span class="wt-meta">${queue.paths.length} bài${currentTrack ? ` · ${esc(currentTrack.title || currentTrack.filename)}` : ''}</span>
            ${isActive && Number(queue.currentTime) >= 0.5 ? `<span class="wt-meta">${p.playing ? 'Đang phát' : 'Tạm dừng'} · ${fmtDuration(queue.currentTime)}</span>` : ''}
          </button>
          <div class="row queue-card-actions">
            <button type="button" class="btn small${isActive ? '' : ' primary'}" data-action="queue-activate" data-queue-id="${esc(queue.id)}">${isActive ? (p.playing ? 'Tạm dừng' : 'Phát') : 'Phát'}</button>
            <button type="button" class="btn small ghost" data-action="queue-rename-start" data-queue-id="${esc(queue.id)}">Đổi tên</button>
            <button type="button" class="btn small ghost" data-action="queue-delete" data-queue-id="${esc(queue.id)}">Xóa</button>
          </div>
        </div>`;
    return `<div class="queue-card${isActive ? ' is-active' : ''}">${head}</div>`;
  }).join('');
  let activeHtml = '';
  if (active) {
    const rows = active.paths.map((path, index) => {
      const track = state.trackMap.get(path);
      if (!track) return '';
      const isCurrent = index === p.index;
      const playing = isCurrent && p.playing;
      return `<div class="queue-track${isCurrent ? ' is-current' : ''}">
        <button type="button" class="queue-track-main" data-action="queue-play-index" data-queue-id="${esc(active.id)}" data-index="${index}">
          <span class="queue-track-index muted tabular">${esc(String(index + 1).padStart(2, '0'))}</span>
          <span class="queue-track-copy">
            <strong>${esc(track.title || track.filename)}</strong>
            <span class="wt-meta">${esc(trackArtistName(track))}${track.album ? ` · ${esc(track.album)}` : ''}</span>
          </span>
          ${playing ? '<span class="badge tone-info">Đang phát</span>' : ''}
        </button>
        <button type="button" class="icon-btn queue-track-remove" data-action="queue-remove-track" data-queue-id="${esc(active.id)}" data-index="${index}" aria-label="Bỏ khỏi hàng đợi: ${esc(track.title || track.filename)}" title="Bỏ khỏi hàng đợi">×</button>
      </div>`;
    }).join('');
    activeHtml = `<div class="queue-section-title">Hàng đợi đang mở <span class="muted">${active.paths.length} bài</span></div>
      <div class="queue-track-list">${rows || '<p class="wt-meta">Hàng đợi trống.</p>'}</div>`;
  }
  body.innerHTML = `<div class="queue-section-title">Hàng đợi của tôi <span class="muted">${queues.length}/${MAX_QUEUES}</span></div>
    <div class="queue-cards">${cards}</div>
    ${activeHtml}
    <p class="field-help">Mỗi hàng đợi giữ riêng bài đang nghe và vị trí phát. Chuyển qua lại giữa tối đa ${MAX_QUEUES} hàng đợi mà không mất chỗ đang nghe.</p>`;
}

function saveQueueRename() {
  const form = $('#queue-rename-form');
  if (!form) return;
  const id = form.dataset.queueId || state.queueRenamingId;
  const input = $('#queue-rename-input');
  const name = String(input ? input.value : state.queueRenameDraft || '').trim();
  if (!name) {
    toast('Nhập tên hàng đợi trước khi lưu.', 'warn');
    return;
  }
  const record = (state.player.queues || []).find((queue) => queue.id === id);
  if (record) {
    record.name = name;
    record.updatedAt = Date.now();
  }
  state.queueRenamingId = null;
  state.queueRenameDraft = '';
  renderQueuePanel();
  persistPlayerState(true);
}

function openPanel(name) {
  $$('.side-panel').forEach((panel) => {
    const open = panel.id === `panel-${name}`;
    panel.classList.toggle('open', open);
    panel.setAttribute('aria-hidden', open ? 'false' : 'true');
  });
  const backdrop = $('#panel-backdrop');
  if (backdrop) backdrop.classList.add('show');
  if (name === 'history') renderHistoryPanel();
  if (name === 'queue') renderQueuePanel();
}

function closePanels() {
  $$('.side-panel').forEach((panel) => {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
  });
  const backdrop = $('#panel-backdrop');
  if (backdrop) backdrop.classList.remove('show');
}

function closeModal() {
  const modal = $('#modal');
  if (modal) modal.hidden = true;
  document.body.style.overflow = '';
}

/* --------------------------------------------------------------------------
 * Quality view
 * ------------------------------------------------------------------------ */
function libraryFolderOptions() {
  const folders = new Set();
  for (const track of (state.library && state.library.tracks) || []) {
    const parts = track.path.split('/').slice(0, -1);
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      folders.add(current);
    }
  }
  return Array.from(folders)
    .sort((a, b) => a.localeCompare(b, 'vi'))
    .slice(0, 300)
    .map((folder) => `<option value="${esc(folder)}"></option>`)
    .join('');
}

function rootPath() {
  return (state.status && state.status.root_directory) || (state.library && state.library.root) || '';
}

function qualityFilterChipsHtml(counts) {
  return QUALITY_CARDS.map((card) => `
    <button type="button" class="chip${state.qualityFilter === card.key ? ' active' : ''}" data-action="quality-filter" data-filter="${card.key}"
      aria-pressed="${state.qualityFilter === card.key}" title="${esc(card.sub)}">
      ${esc(card.label)} <em class="chip-count">${counts[card.key] ?? 0}</em>
    </button>`).join('');
}

function scanScopeLabel(folder) {
  const value = (folder || '').trim();
  return value ? value : 'toàn bộ kho';
}

function renderQualityView() {
  const lib = state.library;
  const stats = (lib && lib.stats) || { quality: {}, total_tracks: 0 };
  const counts = { all: stats.total_tracks || 0, ...(stats.quality || {}) };
  const root = rootPath();
  $('#view').innerHTML = `
    <div class="page-head">
      <div>
        <h1 id="quality-title">Kiểm tra</h1>
        <p class="page-sub">Đo phổ, phát hiện upscale / padding bit và phân loại lossless / lossy. Kết quả dùng để tham khảo, không thay thế việc nghe thử.</p>
      </div>
    </div>

    <section class="panel scan-panel" aria-label="Quét chất lượng">
      <div class="scan-row">
        <label class="field-inline">
          <span>Chế độ</span>
          <select id="quality-mode">
            <option value="FAST" ${state.qualityMode === 'FAST' ? 'selected' : ''}>FAST — sàng lọc nhanh</option>
            <option value="BALANCED" ${state.qualityMode === 'BALANCED' ? 'selected' : ''}>BALANCED — khuyến nghị</option>
            <option value="DEEP" ${state.qualityMode === 'DEEP' ? 'selected' : ''}>DEEP — nhiều cửa sổ phổ hơn</option>
          </select>
        </label>
        <label class="field-inline grow">
          <span>Thư mục</span>
          <input id="quality-folder" type="text" list="vault-folder-list" value="${esc(state.qualityFolder)}" placeholder="Để trống để quét toàn bộ kho — ví dụ Downloads">
          <datalist id="vault-folder-list">${libraryFolderOptions()}</datalist>
        </label>
        <label class="field-inline narrow">
          <span>Song song</span>
          <select id="quality-concurrency">
            ${[1, 2, 3, 4].map((n) => `<option value="${n}" ${state.qualityConcurrency === String(n) ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </label>
        <button class="btn primary scan-submit" type="button" id="quality-start" data-action="start-quality-scan">
          <span class="spinner" aria-hidden="true" hidden></span><span class="btn-label">Bắt đầu quét</span>
        </button>
      </div>
      <div class="scan-hint">
        <span>Kho: <code>${esc(root || '—')}</code> · Để trống hoặc nhập thư mục kho để quét toàn bộ; nhập đường dẫn tương đối / tuyệt đối trong kho để giới hạn phạm vi. Phạm vi: <strong id="quality-scope-preview">${esc(scanScopeLabel(state.qualityFolder))}</strong></span>
        <span class="scan-last" id="scan-status-badge">${state.job ? jobStatusBadge(state.job.status) : '<span class="muted">Chưa có lượt quét</span>'}</span>
      </div>
      <div id="job-slot"></div>
    </section>

    <section class="panel results-panel" aria-labelledby="quality-files-title">
      <div class="results-toolbar">
        <div class="chip-row" id="quality-filters" role="group" aria-label="Lọc kết quả chất lượng">${qualityFilterChipsHtml(counts)}</div>
        <div class="toolbar-right">
          <label class="search-field">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.2-3.3"></path></svg>
            <input id="quality-search" type="search" value="${esc(state.qualitySearch)}" placeholder="Tìm bài, album, nghệ sĩ…">
          </label>
          <select id="quality-sort" class="select-small" aria-label="Sắp xếp kết quả">
            <option value="severity" ${state.qualitySort === 'severity' ? 'selected' : ''}>Mức độ</option>
            <option value="score-asc" ${state.qualitySort === 'score-asc' ? 'selected' : ''}>Điểm thấp → cao</option>
            <option value="score-desc" ${state.qualitySort === 'score-desc' ? 'selected' : ''}>Điểm cao → thấp</option>
            <option value="title" ${state.qualitySort === 'title' ? 'selected' : ''}>Tên bài</option>
          </select>
          <button type="button" class="btn small" data-action="refresh-library" title="Làm mới thư viện">Làm mới</button>
        </div>
      </div>
      <h2 id="quality-files-title" class="sr-only">Danh sách tệp</h2>
      <div id="quality-table-container"></div>
      <div class="table-foot">
        <span class="muted" id="quality-table-count"></span>
        <span class="muted">Bấm một hàng để mở chi tiết bên phải — danh sách và bộ lọc vẫn giữ nguyên.</span>
      </div>
    </section>`;
  renderQualityTable();
  renderJobSlot();
}

function qualityJobCardHtml(job) {
  if (!job) return '';
  const total = job.total || 0;
  const done = job.completed || 0;
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const active = isActiveJob(job.status);
  const resumable = ['INTERRUPTED', 'FAILED', 'CANCELLED'].includes(job.status);
  const exports = job.status === 'COMPLETED' ? `
      <a class="btn small ghost" href="/api/scoring/jobs/${encodeURIComponent(job.id)}/export?format=json">JSON</a>
      <a class="btn small ghost" href="/api/scoring/jobs/${encodeURIComponent(job.id)}/export?format=jsonl">JSONL</a>
      <a class="btn small ghost" href="/api/scoring/jobs/${encodeURIComponent(job.id)}/export?format=csv">CSV</a>` : '';
  const modeLabel = (job.options && job.options.mode) || state.qualityMode;
  const scope = scanScopeLabel(job.options && job.options.folder);
  return `
    <div class="panel job-strip${active ? '' : ' stopped'}" id="scan-banner">
      <span class="spinner" aria-hidden="true" ${active ? '' : 'hidden'}></span>
      <div class="job-copy">
        <strong id="scan-title">${active ? `Đang quét ${esc(modeLabel)} · ${esc(scope)}` : `${esc(JOB_STATUS[job.status] || job.status)} · ${esc(modeLabel)} · ${esc(scope)}`}</strong>
        <span class="muted" id="scan-meta">${done}/${total || '?'} tệp · ${job.errors || 0} lỗi${job.message ? ` · ${esc(job.message)}` : ''}</span>
      </div>
      <div class="job-progress">
        <div class="progress" role="progressbar" aria-label="Tiến độ quét" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span id="scan-progress-fill" style="width:${pct}%"></span></div>
        <span class="muted tabular" id="scan-pct">${pct}%</span>
      </div>
      <div class="row">
        ${active ? `<button class="btn small ghost" type="button" data-action="cancel-job" data-job-id="${esc(job.id)}">Dừng</button>` : ''}
        ${resumable ? `<button class="btn small" type="button" data-action="resume-job" data-job-id="${esc(job.id)}">Tiếp tục quét</button>` : ''}
        ${exports}
      </div>
    </div>`;
}

function renderJobSlot() {
  const slot = $('#job-slot');
  if (slot) slot.innerHTML = state.job ? qualityJobCardHtml(state.job) : '';
  const statusBadge = $('#scan-status-badge');
  if (statusBadge) statusBadge.innerHTML = state.job ? jobStatusBadge(state.job.status) : '<span class="muted">Chưa có lượt quét</span>';
  const startBtn = $('#quality-start');
  if (startBtn) {
    const active = state.job && isActiveJob(state.job.status);
    startBtn.disabled = Boolean(active);
    const spinner = $('.spinner', startBtn);
    if (spinner) spinner.hidden = !active;
    const label = $('.btn-label', startBtn);
    if (label) label.textContent = active ? 'Đang quét…' : 'Bắt đầu quét';
  }
}

function filteredQualityTracks() {
  const tracks = (state.library && state.library.tracks) || [];
  const query = state.qualitySearch.trim().toLowerCase();
  const severity = { corrupt: 0, fake: 1, review: 2, lossy: 3, unchecked: 4, hires: 5, lossless: 6 };
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  const list = tracks.filter((track) => {
    if (!trackMatchesGroup(track, state.qualityFilter)) return false;
    if (!query) return true;
    const haystack = `${track.title} ${track.artist} ${track.album_artist} ${track.album} ${track.filename} ${track.format_label} ${(track.quality && track.quality.label) || ''}`.toLowerCase();
    return haystack.includes(query);
  });
  const scoreOf = (track) => (track.score == null || Number.isNaN(Number(track.score))) ? null : Number(track.score);
  const titleOf = (track) => track.title || track.filename || '';
  if (state.qualitySort === 'score-asc') {
    list.sort((a, b) => {
      const sa = scoreOf(a) ?? Number.POSITIVE_INFINITY;
      const sb = scoreOf(b) ?? Number.POSITIVE_INFINITY;
      return sa - sb || collator.compare(titleOf(a), titleOf(b));
    });
  } else if (state.qualitySort === 'score-desc') {
    list.sort((a, b) => {
      const sa = scoreOf(a) ?? Number.NEGATIVE_INFINITY;
      const sb = scoreOf(b) ?? Number.NEGATIVE_INFINITY;
      return sb - sa || collator.compare(titleOf(a), titleOf(b));
    });
  } else if (state.qualitySort === 'title') {
    list.sort((a, b) => collator.compare(titleOf(a), titleOf(b))
      || collator.compare(trackArtistName(a), trackArtistName(b)));
  } else {
    list.sort((a, b) => {
      const ga = severity[trackGroup(a)] ?? 9;
      const gb = severity[trackGroup(b)] ?? 9;
      if (ga !== gb) return ga - gb;
      return collator.compare(`${trackArtistName(a)} ${a.album} ${titleOf(a)}`, `${trackArtistName(b)} ${b.album} ${titleOf(b)}`);
    });
  }
  return list;
}

function renderQualityTable() {
  const container = $('#quality-table-container');
  if (!container) return;
  const tracks = filteredQualityTracks();
  const totalTracks = ((state.library && state.library.tracks) || []).length;
  const shown = tracks.slice(0, state.qualityLimit);
  const count = $('#quality-table-count');
  if (count) {
    const def = QUALITY_CARDS.find((item) => item.key === state.qualityFilter);
    const suffix = state.qualityFilter === 'all' ? '' : ` · nhóm “${def ? def.label : state.qualityFilter}”`;
    const searchSuffix = state.qualitySearch.trim() ? ` · khớp “${state.qualitySearch.trim()}”` : '';
    count.textContent = `Hiển thị ${tracks.length} / ${totalTracks} tệp${suffix}${searchSuffix}${tracks.length > shown.length ? ` · đang hiện ${shown.length}` : ''}`;
  }
  if (!tracks.length) {
    container.innerHTML = `<div class="empty-state">
      <h3>Không có tệp phù hợp</h3>
      <p>${state.qualityFilter === 'all' && !state.qualitySearch.trim() ? 'Kho nhạc trống hoặc chưa có tệp âm thanh.' : 'Không có tệp nào thuộc nhóm này. Hãy chọn nhóm khác, xóa từ khóa tìm kiếm hoặc quét kho nhạc.'}</p>
      <button class="btn small" type="button" data-action="quality-filter" data-filter="all">Xem tất cả tệp</button>
    </div>`;
    return;
  }
  const rows = shown.map((track) => {
    const group = trackGroup(track);
    const tone = groupTone(group);
    const score = track.score == null || Number.isNaN(Number(track.score)) ? 'N/A' : Math.round(Number(track.score));
    const scoreWidth = score === 'N/A' ? 0 : Math.max(0, Math.min(100, Number(score)));
    const summary = (track.quality && track.quality.summary) || SHORT_GROUPS[group] || '';
    return `<tr class="clickable" data-track-path="${esc(track.path)}" tabindex="0" role="button" aria-label="Mở chi tiết ${esc(track.title)}">
      <td data-label="Bài hát">
        <div class="song-cell">
          ${trackCoverHtml(track, { tiny: true })}
          <div class="song-copy">
            <span class="song-title">${esc(track.title)}</span>
            <span class="song-sub">${esc(track.artist)}${track.album ? ` · ${esc(track.album)}` : ''}</span>
          </div>
        </div>
      </td>
      <td data-label="Định dạng / tệp">
        <div class="format-cell"><span class="format-main">${esc(track.format_label)}</span><span class="format-sub">${esc(track.filename)}</span></div>
      </td>
      <td data-label="Điểm" class="num">
        <div class="score-cell">
          <span class="score-num">${esc(score)}</span>
          <div class="score-bar" style="--w:${scoreWidth}%;--tone:var(--${tone})" aria-hidden="true"><span></span></div>
        </div>
      </td>
      <td data-label="Kết quả">
        <div class="verdict-cell">
          ${qualityBadge(track.quality)}
          ${summary ? `<span class="verdict-reason">${esc(summary)}</span>` : ''}
        </div>
      </td>
    </tr>`;
  }).join('');
  container.innerHTML = `
    <div class="table-wrap">
      <table class="data-table quality-table">
        <thead><tr><th scope="col">Bài hát</th><th scope="col">Định dạng / tệp</th><th scope="col" class="num">Điểm</th><th scope="col">Kết quả</th></tr></thead>
        <tbody id="quality-rows">${rows}</tbody>
      </table>
    </div>
    ${tracks.length > shown.length ? `<div class="row lazy-more" data-lazy-more><button class="btn small" type="button" data-action="load-more-quality">Hiển thị thêm ${Math.min(100, tracks.length - shown.length)} tệp</button><span class="muted">Còn ${tracks.length - shown.length} tệp</span></div>` : ''}`;
  observeLazyMore();
}

/* --------------------------------------------------------------------------
 * Library view
 * ------------------------------------------------------------------------ */
function libraryTrackHaystack(track) {
  return `${track.title || ''} ${track.artist || ''} ${track.album_artist || ''} ${track.album || ''} ${track.filename || ''} ${track.path || ''} ${track.format_label || ''}`.toLowerCase();
}

function filteredAlbums() {
  const albums = (state.library && state.library.albums) || [];
  const tracks = (state.library && state.library.tracks) || [];
  const query = state.librarySearch.trim().toLowerCase();
  const matchingPaths = new Set();
  if (state.libraryFilter !== 'all' || query) {
    for (const track of tracks) {
      if (!trackMatchesGroup(track, state.libraryFilter)) continue;
      if (query && !libraryTrackHaystack(track).includes(query)) continue;
      matchingPaths.add(track.path);
    }
  }
  if (state.libraryFilter === 'all' && !query) return albums;
  return albums.filter((album) => album.track_paths.some((p) => matchingPaths.has(p)));
}

function filteredUnassignedTracks() {
  const tracks = (state.library && state.library.tracks) || [];
  const query = state.librarySearch.trim().toLowerCase();
  return tracks.filter((track) => !track.album_id
    && trackMatchesGroup(track, state.libraryFilter)
    && (!query || libraryTrackHaystack(track).includes(query)));
}

function filteredArtists() {
  const query = state.librarySearch.trim().toLowerCase();
  return getArtists().filter((artist) => artist.tracks.some((track) => {
    if (!trackMatchesGroup(track, state.libraryFilter)) return false;
    if (!query) return true;
    const hay = `${artist.name} ${artist.albums.map((album) => album.album).join(' ')} ${artist.tracks.map((item) => item.title).join(' ')} ${libraryTrackHaystack(track)}`.toLowerCase();
    return hay.includes(query);
  }));
}

function folderPathOf(track) {
  const path = String((track && track.path) || '');
  const slash = path.lastIndexOf('/');
  return slash === -1 ? '' : path.slice(0, slash);
}

function folderParentPath(path) {
  const value = String(path || '');
  const slash = value.lastIndexOf('/');
  return slash === -1 ? '' : value.slice(0, slash);
}

function folderDisplayName(path) {
  const value = String(path || '');
  if (!value) return 'Gốc thư viện';
  return value.split('/').pop() || value;
}

function folderLocationLabel(path) {
  const value = String(path || '');
  if (!value) return 'Gốc thư viện';
  return value.includes('/') ? value : 'Thư mục gốc';
}

function getFolders() {
  const tracks = (state.library && state.library.tracks) || [];
  const map = new Map();
  const ensure = (path) => {
    let folder = map.get(path);
    if (!folder) {
      folder = { path, name: folderDisplayName(path), tracks: [], children: [], allTracks: [] };
      map.set(path, folder);
    }
    return folder;
  };
  for (const track of tracks) {
    const dir = folderPathOf(track);
    ensure(dir).tracks.push(track);
    if (dir) {
      let parent = folderParentPath(dir);
      while (parent) {
        ensure(parent);
        parent = folderParentPath(parent);
      }
    }
  }
  for (const folder of map.values()) {
    if (!folder.path) continue;
    const parent = map.get(folderParentPath(folder.path));
    if (parent) parent.children.push(folder);
  }
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  for (const folder of map.values()) {
    folder.children.sort((a, b) => collator.compare(a.path, b.path));
  }
  const collect = (folder) => {
    const collected = folder.tracks.slice();
    for (const child of folder.children) collected.push(...collect(child));
    folder.allTracks = collected;
    return collected;
  };
  const roots = Array.from(map.values()).filter((folder) => !folder.path || !map.has(folderParentPath(folder.path)));
  for (const root of roots) collect(root);
  return Array.from(map.values()).sort((a, b) => collator.compare(a.path || '', b.path || ''));
}

function filteredFolders() {
  const query = state.librarySearch.trim().toLowerCase();
  const filtering = Boolean(query) || state.libraryFilter !== 'all';
  return getFolders().map((folder) => {
    const matchedTracks = (folder.allTracks || folder.tracks).filter((track) => trackMatchesGroup(track, state.libraryFilter)
      && (!query || `${folder.path} ${folder.name} ${libraryTrackHaystack(track)}`.toLowerCase().includes(query)));
    return { ...folder, matchedTracks };
  }).filter((folder) => {
    if (!folder.path && !folder.tracks.length) return false;
    return filtering ? folder.matchedTracks.length > 0 : true;
  });
}

function folderTracks(path) {
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  return ((state.library && state.library.tracks) || [])
    .filter((track) => folderPathOf(track) === String(path || ''))
    .sort((a, b) => collator.compare(a.filename || '', b.filename || '')
      || collator.compare(a.path || '', b.path || ''));
}

function folderChildFolders(path) {
  const parent = String(path || '');
  const node = getFolders().find((folder) => folder.path === parent);
  if (node) return node.children || [];
  return getFolders().filter((folder) => folder.path !== parent && folderParentPath(folder.path) === parent);
}

function folderSummary(folder) {
  const groups = {};
  const tracks = (folder && (folder.allTracks && folder.allTracks.length ? folder.allTracks : folder.tracks)) || [];
  for (const track of tracks) {
    const group = trackGroup(track);
    groups[group] = (groups[group] || 0) + 1;
  }
  return albumSummary({
    quality_groups: groups,
    track_count: tracks.length,
  });
}

function fmtTrackDate(ns) {
  const value = Number(ns);
  if (!Number.isFinite(value) || value <= 0) return '—';
  const date = new Date(value / 1000000);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('vi-VN');
}

function filteredLibraryTracks() {
  const tracks = (state.library && state.library.tracks) || [];
  const query = state.librarySearch.trim().toLowerCase();
  return tracks.filter((track) => trackMatchesGroup(track, state.libraryFilter)
    && (!query || libraryTrackHaystack(track).includes(query)));
}

function sortLibraryTracks(tracks) {
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  const artist = (track) => track.artist || track.album_artist || 'Chưa rõ nghệ sĩ';
  const album = (track) => track.album || 'Chưa gắn album';
  const title = (track) => track.title || track.filename || '';
  const compareText = (a, b) => collator.compare(a || '', b || '');
  const base = (a, b) => compareText(artist(a), artist(b))
    || compareText(album(a), album(b))
    || compareText(title(a), title(b))
    || compareText(a.filename || '', b.filename || '')
    || compareText(a.path || '', b.path || '');
  const list = tracks.slice();
  if (state.librarySort === 'recent') {
    list.sort((a, b) => (Number(b.mtime_ns) || 0) - (Number(a.mtime_ns) || 0) || base(a, b));
  } else if (state.librarySort === 'za') {
    list.sort((a, b) => base(b, a));
  } else {
    list.sort(base);
  }
  return list;
}

function galleryTrackRowHtml(track, playAttr, playValue, opts = {}) {
  const p = state.player;
  const active = Boolean(p.track && p.track.path === track.path);
  const playing = active && p.playing;
  const group = trackGroup(track);
  const tone = groupTone(group);
  const indexHtml = opts.index != null
    ? `<span class="track-index muted tabular">${esc(String(opts.index).padStart(2, '0'))}</span>` : '';
  const cover = opts.cover ? trackCoverHtml(track, { tiny: true }) : '';
  const albumBit = opts.showAlbum && track.album ? ` · ${esc(track.album)}` : '';
  const missing = [];
  if (track.has_title_tag === false) missing.push('Thiếu tên bài');
  if (track.has_artist_tag === false) missing.push('Thiếu nghệ sĩ');
  const sub = `${esc(trackArtistName(track))}${albumBit} · ${esc(track.format_label)}${missing.length ? ` · ${esc(missing.join(' · '))}` : ''}`;
  return `<div class="gallery-track${active ? ' is-current' : ''}${playing ? ' is-playing' : ''}" ${playAttr}="${esc(playValue)}" tabindex="0" role="button" aria-label="Phát ${esc(track.title)}">
    <button class="row-play-btn" type="button" ${playAttr}="${esc(playValue)}" aria-label="${playing ? 'Tạm dừng' : 'Phát'} ${esc(track.title)}">${playing ? ICONS.pause : ICONS.play}</button>
    ${indexHtml}
    ${cover}
    <div class="gallery-track-copy">
      <span class="gallery-track-title">${esc(track.title)}</span>
      <span class="gallery-track-sub">${sub}</span>
    </div>
    <span class="gallery-track-flag"><span class="q-dot" style="--tone:var(--${tone})" aria-hidden="true"></span>${esc(groupShortLabel(group))}</span>
    <span class="track-duration muted tabular">${esc(track.duration ? fmtDuration(track.duration) : '—')}</span>
    <button class="icon-btn row-more" type="button" data-open-track="${esc(track.path)}" data-action="open-track" data-track-path="${esc(track.path)}" aria-label="Chi tiết kỹ thuật của ${esc(track.title)}" title="Chi tiết kỹ thuật">${ICONS.more}</button>
  </div>`;
}

function renderUnassignedSection() {
  const container = $('#library-unassigned');
  if (!container) return;
  const tracks = filteredUnassignedTracks();
  if (!tracks.length) {
    container.hidden = true;
    container.innerHTML = '';
    return;
  }
  container.hidden = false;
  const shown = tracks.slice(0, state.libraryUnassignedLimit);
  const filtered = Boolean(state.librarySearch.trim()) || state.libraryFilter !== 'all';
  const missingHtml = (track) => {
    const flags = [];
    if (track.has_title_tag === false) flags.push('<span class="badge tone-warn">Thiếu tên bài</span>');
    if (track.has_artist_tag === false) flags.push('<span class="badge tone-warn">Thiếu nghệ sĩ</span>');
    return flags.join('');
  };
  container.innerHTML = `<section class="unassigned-section" aria-labelledby="unassigned-tracks-title">
    <div class="row-between">
      <div>
        <h3 id="unassigned-tracks-title">${filtered ? 'Tệp chưa gắn album phù hợp' : 'Chưa gắn album — thiếu metadata'} <span class="wt-meta">(${tracks.length} tệp)</span></h3>
        <p class="field-help">Tệp thiếu tên bài hoặc nghệ sĩ/album không bị gom thành album ảo. Bấm một tệp để mở chi tiết: nghe thử, sửa metadata hoặc đổi tên.</p>
      </div>
    </div>
    <div class="unassigned-list">
      ${shown.map((track) => `<button type="button" class="unassigned-row" data-action="open-track" data-track-path="${esc(track.path)}">
        <span class="unassigned-copy">
          <span class="cell-title">${esc(track.title || track.filename)}</span>
          <span class="cell-sub">${esc(track.artist || 'Chưa rõ nghệ sĩ')}${track.album ? ` · ${esc(track.album)}` : ''} · <span class="mono">${esc(track.path)}</span></span>
          <span class="badge-row">${missingHtml(track)}</span>
        </span>
        <span class="unassigned-side">
          <span class="wt-meta">${esc(track.format_label)}</span>
          ${qualityBadge(track.quality)}
          <span class="wt-meta">Chi tiết →</span>
        </span>
      </button>`).join('')}
    </div>
    ${tracks.length > shown.length ? `<div class="row lazy-more" data-lazy-more>
      <button type="button" class="btn small" data-action="show-more-unassigned">Hiển thị thêm ${Math.min(LAZY_PAGE_SIZE.unassigned, tracks.length - shown.length)} tệp</button>
      <span class="muted">Còn ${tracks.length - shown.length} tệp — dùng tìm kiếm để thu hẹp.</span>
    </div>` : ''}
  </section>`;
}

function renderAlbumGrid() {
  const grid = $('#album-grid');
  if (!grid) return;
  const albums = filteredAlbums();
  const unassigned = filteredUnassignedTracks();
  const shown = albums.slice(0, state.libraryAlbumLimit);
  const remaining = albums.length - shown.length;
  const caption = $('#library-caption');
  if (caption) {
    const tracksCount = albums.reduce((sum, album) => sum + (album.track_count || 0), 0);
    caption.textContent = `${albums.length} album · ${tracksCount} bài${unassigned.length ? ` · ${unassigned.length} tệp chưa gắn album` : ''}`;
  }
  if (!shown.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
      <h3>Không có album phù hợp</h3>
      <p>Thử xóa bộ lọc hoặc từ khóa tìm kiếm, hoặc làm mới thư viện nếu vừa thay đổi tệp.</p>
    </div>`;
  } else {
    grid.innerHTML = shown.map((album) => {
      const summary = albumSummary(album);
      return `<article class="album-card">
        <div class="album-cover-wrap">
          <button class="album-open-btn" type="button" data-action="open-album" data-album="${esc(album.id)}" data-album-card="${esc(album.id)}" aria-label="Mở album ${esc(album.album)} của ${esc(album.album_artist)}">
            ${coverHtml(album)}
          </button>
          <button class="play-fab" type="button" data-play-album="${esc(album.id)}" aria-label="Phát album ${esc(album.album)}" title="Phát album">${ICONS.play}</button>
        </div>
        <div class="album-info">
          <button class="album-title-btn" type="button" data-action="open-album" data-album="${esc(album.id)}" data-album-card="${esc(album.id)}"><strong>${esc(album.album)}</strong></button>
          <span class="album-meta">${esc(album.album_artist)}${album.year ? ` · ${esc(album.year)}` : ''}</span>
          <span class="album-meta album-status-line"><span class="q-dot" style="--tone:var(--${summary.tone})" aria-hidden="true"></span><span class="album-status-text">${album.track_count} bài · ${esc(summary.label)}</span></span>
        </div>
      </article>`;
    }).join('');
  }
  const more = $('#library-more');
  if (more) {
    more.innerHTML = remaining > 0 ? `<div class="row lazy-more" data-lazy-more>
      <button type="button" class="btn small" data-action="show-more-library-albums">Hiển thị thêm ${Math.min(LAZY_PAGE_SIZE.albums, remaining)} album</button>
      <span class="muted">Còn ${remaining} album</span>
    </div>` : '';
  }
  renderUnassignedSection();
  observeLazyMore();
}

function renderArtistsGrid() {
  const grid = $('#artists-grid');
  if (!grid) return;
  const artists = filteredArtists();
  const caption = $('#library-caption');
  if (caption) {
    const total = artists.reduce((sum, artist) => sum + artist.tracks.length, 0);
    caption.textContent = `${artists.length} nghệ sĩ · ${total} bài`;
  }
  if (!artists.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
      <h3>Không có nghệ sĩ phù hợp</h3>
      <p>Thử xóa bộ lọc hoặc từ khóa tìm kiếm.</p>
    </div>`;
    return;
  }
  grid.innerHTML = artists.map((artist) => {
    const art = artClass(artist.name);
    const img = artist.coverTrack
      ? `<img src="/api/cover?filepath=${encodeURIComponent(artist.coverTrack)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
      : '';
    return `<article class="album-card artist-card">
      <div class="album-cover-wrap">
        <button class="album-open-btn" type="button" data-action="open-artist" data-artist="${esc(artist.id)}" data-artist-card="${esc(artist.id)}" aria-label="Mở nghệ sĩ ${esc(artist.name)}">
          <span class="cover artist-cover ${art}" aria-hidden="true"><span class="cover-glyph">${esc(initials(artist.name))}</span>${img}</span>
        </button>
        <button class="play-fab" type="button" data-play-artist="${esc(artist.id)}" aria-label="Phát nhạc của ${esc(artist.name)}" title="Phát tất cả">${ICONS.play}</button>
      </div>
      <div class="album-info">
        <button class="album-title-btn" type="button" data-action="open-artist" data-artist="${esc(artist.id)}" data-artist-card="${esc(artist.id)}"><strong>${esc(artist.name)}</strong></button>
        <span class="album-meta">${artist.albums.length ? `${artist.albums.length} album · ` : ''}${artist.tracks.length} bài</span>
      </div>
    </article>`;
  }).join('');
  observeLazyMore();
}

function renderFoldersGrid() {
  const grid = $('#folders-grid');
  if (!grid) return;
  const folders = filteredFolders();
  const shown = folders.slice(0, state.libraryFolderLimit);
  const remaining = folders.length - shown.length;
  const caption = $('#library-caption');
  if (caption) {
    const trackPaths = new Set();
    folders.forEach((folder) => folder.tracks.forEach((track) => trackPaths.add(track.path)));
    caption.textContent = `${folders.length} thư mục · ${trackPaths.size} bài trực tiếp`;
  }
  const filtering = state.libraryFilter !== 'all' || Boolean(state.librarySearch.trim());
  if (!shown.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
      <h3>Không có thư mục phù hợp</h3>
      <p>Thử xóa bộ lọc hoặc từ khóa tìm kiếm, hoặc làm mới thư viện nếu vừa thay đổi tệp.</p>
    </div>`;
  } else {
    grid.innerHTML = shown.map((folder) => {
      const summary = folderSummary(folder);
      const allCount = (folder.allTracks && folder.allTracks.length) || folder.tracks.length;
      const matching = folder.matchedTracks ? folder.matchedTracks.length : allCount;
      const countLabel = filtering && matching !== allCount
        ? `${matching}/${allCount} bài`
        : (folder.tracks.length
          ? `${allCount} bài${folder.children.length ? ` · ${folder.children.length} thư mục con` : ''}`
          : `${folder.children.length} thư mục con · ${allCount} bài`);
      return `<article class="album-card folder-card">
        <div class="album-cover-wrap">
          <button class="album-open-btn" type="button" data-action="open-folder" data-folder="${esc(folder.path)}" data-folder-card="${esc(folder.path)}" aria-label="Mở thư mục ${esc(folder.name)}">
            <span class="cover folder-cover ${artClass(folder.path || 'root')}" aria-hidden="true">${ICONS.folder}</span>
          </button>
          <button class="play-fab" type="button" data-play-folder="${esc(folder.path)}" aria-label="Phát thư mục ${esc(folder.name)}" title="Phát thư mục">${ICONS.play}</button>
        </div>
        <div class="album-info">
          <button class="album-title-btn" type="button" data-action="open-folder" data-folder="${esc(folder.path)}" data-folder-card="${esc(folder.path)}"><strong>${esc(folder.name)}</strong></button>
          <span class="album-meta">${esc(folderLocationLabel(folder.path))}</span>
          <span class="album-meta album-status-line"><span class="q-dot" style="--tone:var(--${summary.tone})" aria-hidden="true"></span><span class="album-status-text">${esc(countLabel)} · ${esc(summary.label)}</span></span>
        </div>
      </article>`;
    }).join('');
  }
  const more = $('#library-more');
  if (more) {
    more.innerHTML = remaining > 0 ? `<div class="row lazy-more" data-lazy-more>
      <button type="button" class="btn small" data-action="show-more-folders">Hiển thị thêm ${Math.min(LAZY_PAGE_SIZE.folders, remaining)} thư mục</button>
      <span class="muted">Còn ${remaining} thư mục</span>
    </div>` : '';
  }
  observeLazyMore();
}

function renderFolderFocusView() {
  const path = state.folderPath !== null && state.folderPath !== undefined ? String(state.folderPath) : '';
  const tracks = folderTracks(path);
  const node = getFolders().find((folder) => folder.path === path);
  const children = node ? node.children : folderChildFolders(path);
  const folder = node || { path, name: folderDisplayName(path), tracks, allTracks: tracks, children };
  const summary = folderSummary(folder);
  const totalDuration = tracks.reduce((sum, track) => sum + trackDurationSeconds(track), 0);
  const totalSize = tracks.reduce((sum, track) => sum + (Number(track.size_bytes) || 0), 0);
  const locationLabel = folderLocationLabel(path);
  const focusStats = [`${tracks.length} bài`, ...(children.length ? [`${children.length} thư mục con`] : []),
    ...(tracks.length ? [fmtDuration(totalDuration), fmtBytes(totalSize)] : [])].join(' · ');
  $('#view').innerHTML = `
    <div class="album-focus">
      <div class="detail-back-row">
        <button class="btn small ghost" type="button" data-action="folder-back">${ICONS.back} Thư mục</button>
        <span class="muted">${tracks.length} bài${children.length ? ` · ${children.length} thư mục con` : ''}</span>
      </div>
      <section class="panel album-hero folder-hero">
        <span class="cover hero folder-cover ${artClass(path || 'root')}" aria-hidden="true">${ICONS.folder}</span>
        <div class="album-hero-info">
          <span class="track-eyebrow">Thư mục</span>
          <h2>${esc(folderDisplayName(path))}</h2>
          <p class="album-artist">${esc(locationLabel)} · ${esc(focusStats)}</p>
          <p class="album-quality-line"><span class="q-dot" style="--tone:var(--${summary.tone})" aria-hidden="true"></span>${esc(summary.label)} · ${esc(summary.note)}</p>
          <div class="album-actions">
            <button class="btn primary" type="button" data-play-folder="${esc(path)}" ${tracks.length ? '' : 'disabled'}>${ICONS.play}<span>${tracks.length ? 'Phát thư mục' : 'Không có bài trực tiếp'}</span></button>
          </div>
        </div>
      </section>
      ${children.length ? `<section class="panel folder-children-panel" aria-labelledby="folder-children-title">
        <div class="panel-head">
          <div>
            <h2 id="folder-children-title">Thư mục con</h2>
            <p class="panel-sub">Bấm để mở tiếp bên trong thư mục này.</p>
          </div>
          <span class="muted">${children.length}</span>
        </div>
        <div class="folder-child-list">
          ${children.map((child) => `<button type="button" class="folder-child" data-action="open-folder" data-folder="${esc(child.path)}">
            <span class="folder-child-icon" aria-hidden="true">${ICONS.folder}</span>
            <span class="folder-child-copy"><strong>${esc(child.name)}</strong><small>${child.tracks.length ? `${child.tracks.length} bài trực tiếp` : `${child.children.length} thư mục con`}${child.children.length && child.tracks.length ? ` · ${child.children.length} thư mục con` : ''}</small></span>
            <span class="muted">${child.path}</span>
          </button>`).join('')}
        </div>
      </section>` : ''}
      ${tracks.length ? `<section class="panel track-list-panel" aria-labelledby="folder-tracks-title">
        <div class="panel-head">
          <div>
            <h2 id="folder-tracks-title">Bài hát trong thư mục</h2>
            <p class="panel-sub">Bấm một bài để phát · nút ⋯ để xem chi tiết kỹ thuật.</p>
          </div>
          <span class="muted">${tracks.length} bài</span>
        </div>
        <div class="track-list">
          ${tracks.map((track, index) => galleryTrackRowHtml(track, 'data-play-folder-track', index, { index: index + 1 })).join('')}
        </div>
      </section>` : children.length ? '' : `<section class="panel">
        <div class="empty-state">
          <h3>Thư mục trống</h3>
          <p>Không có tệp âm thanh hoặc thư mục con trong thư mục này.</p>
        </div>
      </section>`}
    </div>`;
  updatePlayIndicators();
}

function renderLibrarySongs() {
  const container = $('#songs-list');
  if (!container) return;
  const sorted = sortLibraryTracks(filteredLibraryTracks());
  state.songListQueue = sorted;
  const shown = sorted.slice(0, state.libraryListLimit);
  const caption = $('#library-caption');
  if (caption) {
    caption.textContent = `${sorted.length} tệp${sorted.length > shown.length ? ` · đang hiển thị ${shown.length}` : ''}`;
  }
  if (!sorted.length) {
    container.innerHTML = `<div class="track-list-empty muted">Không có bài hát phù hợp. Thử xóa bộ lọc hoặc từ khóa tìm kiếm.</div>`;
  } else {
    container.innerHTML = shown.map((track) => galleryTrackRowHtml(track, 'data-play-song', track.path, { cover: true, showAlbum: true })).join('');
  }
  const more = $('#library-more');
  if (more) {
    const remaining = sorted.length - shown.length;
    more.innerHTML = remaining > 0 ? `<div class="row lazy-more" data-lazy-more>
      <button type="button" class="btn small" data-action="show-more-library-songs">Hiển thị thêm ${Math.min(LAZY_PAGE_SIZE.songs, remaining)} tệp</button>
      <span class="muted">Còn ${remaining} tệp — dùng tìm kiếm để thu hẹp.</span>
    </div>` : '';
  }
  observeLazyMore();
}

function renderLibraryContent() {
  const mode = state.libraryMode === 'artists' ? 'artists'
    : state.libraryMode === 'songs' ? 'songs'
      : state.libraryMode === 'folders' ? 'folders' : 'albums';
  const grid = $('#album-grid');
  const artistsGrid = $('#artists-grid');
  const foldersGrid = $('#folders-grid');
  const songsPanel = $('#songs-panel');
  const unassigned = $('#library-unassigned');
  if (grid) grid.hidden = mode !== 'albums';
  if (artistsGrid) artistsGrid.hidden = mode !== 'artists';
  if (foldersGrid) foldersGrid.hidden = mode !== 'folders';
  if (songsPanel) songsPanel.hidden = mode !== 'songs';
  if (unassigned && mode !== 'albums') unassigned.hidden = true;
  $$('[data-library-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.libraryMode === mode);
    btn.setAttribute('aria-pressed', String(btn.dataset.libraryMode === mode));
  });
  const search = $('#library-search');
  if (search) {
    search.placeholder = mode === 'artists' ? 'Tìm nghệ sĩ, album, bài hát…'
      : mode === 'songs' ? 'Tìm bài hát, nghệ sĩ, album…'
        : mode === 'folders' ? 'Tìm thư mục, đường dẫn, bài hát…'
          : 'Tìm album, nghệ sĩ, bài hát…';
    if (search.value !== state.librarySearch) search.value = state.librarySearch;
  }
  const filter = $('#library-filter');
  if (filter && filter.value !== state.libraryFilter) filter.value = state.libraryFilter;
  const sort = $('#library-sort-select');
  if (sort) {
    sort.hidden = mode !== 'songs';
    if (sort.value !== state.librarySort) sort.value = state.librarySort;
  }
  if (mode === 'albums') renderAlbumGrid();
  else if (mode === 'artists') renderArtistsGrid();
  else if (mode === 'folders') renderFoldersGrid();
  else renderLibrarySongs();
  updatePlayIndicators();
}

function renderLibraryView() {
  const mode = state.libraryMode === 'artists' ? 'artists'
    : state.libraryMode === 'songs' ? 'songs'
      : state.libraryMode === 'folders' ? 'folders' : 'albums';
  $('#view').innerHTML = `
    <div class="page-head">
      <div>
        <h1 id="library-title">Thư viện</h1>
        <p class="page-sub">Lọc theo album, nghệ sĩ, bài hát hoặc thư mục — bấm phát để nghe ngay.</p>
      </div>
      <div class="page-actions">
        <div class="segmented" role="group" aria-label="Lọc thư viện">
          <button type="button" class="${mode === 'albums' ? 'active' : ''}" data-action="set-library-mode" data-library-mode="albums" data-mode="albums" aria-pressed="${mode === 'albums'}">Album</button>
          <button type="button" class="${mode === 'artists' ? 'active' : ''}" data-action="set-library-mode" data-library-mode="artists" data-mode="artists" aria-pressed="${mode === 'artists'}">Nghệ sĩ</button>
          <button type="button" class="${mode === 'songs' ? 'active' : ''}" data-action="set-library-mode" data-library-mode="songs" data-mode="songs" aria-pressed="${mode === 'songs'}">Bài hát</button>
          <button type="button" class="${mode === 'folders' ? 'active' : ''}" data-action="set-library-mode" data-library-mode="folders" data-mode="folders" aria-pressed="${mode === 'folders'}">Thư mục</button>
        </div>
      </div>
    </div>
    <div class="library-browser" id="library-browser">
      <div class="toolbar-row" id="library-toolbar">
        <label class="search-field">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.2-3.3"></path></svg>
          <input id="library-search" type="search" value="${esc(state.librarySearch)}" placeholder="Tìm album, nghệ sĩ, bài hát…">
        </label>
        <div class="toolbar-right">
          <select id="library-filter" class="field-select-inline" aria-label="Lọc theo chất lượng">
            ${QUALITY_CARDS.map((card) => `<option value="${card.key}" ${state.libraryFilter === card.key ? 'selected' : ''}>${esc(card.key === 'all' ? 'Tất cả chất lượng' : card.label)}</option>`).join('')}
          </select>
          <select id="library-sort-select" class="field-select-inline" aria-label="Sắp xếp danh sách bài hát" ${mode === 'songs' ? '' : 'hidden'}>
            <option value="az" ${state.librarySort === 'az' ? 'selected' : ''}>A → Z</option>
            <option value="za" ${state.librarySort === 'za' ? 'selected' : ''}>Z → A</option>
            <option value="recent" ${state.librarySort === 'recent' ? 'selected' : ''}>Mới thêm</option>
          </select>
          <span class="muted" id="library-caption"></span>
        </div>
      </div>
      <div class="album-grid" id="album-grid" ${mode === 'albums' ? '' : 'hidden'}></div>
      <div class="panel track-list-panel" id="songs-panel" ${mode === 'songs' ? '' : 'hidden'}>
        <div class="track-list" id="songs-list"></div>
      </div>
      <div class="album-grid" id="artists-grid" ${mode === 'artists' ? '' : 'hidden'}></div>
      <div class="album-grid" id="folders-grid" ${mode === 'folders' ? '' : 'hidden'}></div>
      <div id="library-unassigned" hidden></div>
    </div>
    <div id="library-more"></div>`;
  renderLibraryContent();
}

const DUPLICATE_DECISION_LABELS = {
  keep_both: 'Giữ tất cả',
  different_edition: 'Khác bản phát hành',
  ignore: 'Bỏ qua nhóm',
};

function duplicateFilePath(file) {
  return typeof file === 'string' ? file : ((file && file.path) || '');
}

function duplicateEntry(file, group) {
  const path = duplicateFilePath(file);
  const details = (group.file_details && group.file_details[path]) || {};
  const info = typeof file === 'string' ? {} : (file || {});
  return {
    path,
    filename: info.filename || path.split('/').pop() || path,
    specs: info.specs || details.specs || '',
    size_mb: info.size_mb != null ? info.size_mb : null,
    reason: info.recommendation_reason || details.recommendation_reason || '',
    acoustic_match_pct: info.acoustic_match_pct,
  };
}

function duplicateRecommendedPath(group) {
  if (group.review_keeper) return '';
  const rec = group.recommended_keep;
  return typeof rec === 'string' ? rec : ((rec && rec.path) || '');
}

function duplicateFileRowHtml(file, group, showReason = true) {
  const entry = duplicateEntry(file, group);
  const track = state.trackMap.get(entry.path);
  const keeper = group.review_keeper || '';
  const recommended = duplicateRecommendedPath(group);
  const badges = [];
  if (keeper && keeper === entry.path) badges.push('<span class="badge tone-good">Đang chọn giữ</span>');
  else if (!keeper && recommended === entry.path) badges.push('<span class="badge tone-muted">Đề xuất giữ</span>');
  const metaBits = [];
  if (entry.specs) metaBits.push(entry.specs);
  if (entry.size_mb != null) metaBits.push(`${entry.size_mb} MB`);
  if (track && track.duration) metaBits.push(fmtDuration(track.duration));
  if (entry.acoustic_match_pct != null) metaBits.push(`khớp âm học ${entry.acoustic_match_pct}%`);
  const title = track ? track.title : entry.filename;
  const artistLine = track ? `${trackArtistName(track)}${track.album ? ` · ${track.album}` : ''}` : '';
  return `<button type="button" class="dup-file-row" data-action="open-track" data-track-path="${esc(entry.path)}">
    <span class="file-copy">
      <strong>${esc(title)}${artistLine ? ` — ${esc(artistLine)}` : ''}</strong>
      <span class="muted mono">${esc(entry.path)}</span>
      ${metaBits.length ? `<span class="muted">${esc(metaBits.join(' · '))}</span>` : ''}
      ${showReason && entry.reason ? `<span class="muted">${esc(entry.reason)}</span>` : ''}
    </span>
    <span class="badge-row">${badges.join('')}<span class="badge tone-info">Nghe &amp; sửa</span></span>
  </button>`;
}

function renderDuplicatesView() {
  const toolbar = (compact = false) => {
    const dup = state.duplicates || {};
    const tabs = [
      ['byte', 'Trùng byte', dup.byte_duplicates_count || 0],
      ['name', 'Trùng tên', dup.name_duplicates_count || 0],
      ['meta', 'Trùng metadata', dup.meta_duplicates_count || 0],
    ];
    const tabHtml = tabs.map(([key, label, n]) => `<button type="button" class="chip${state.duplicatesTab === key ? ' active' : ''}" data-action="duplicates-tab" data-tab="${key}" aria-pressed="${state.duplicatesTab === key}">${label} <em class="chip-count">${n}</em></button>`).join('');
    return `<div class="dup-tabs" id="duplicate-tabs" role="group" aria-label="Loại trùng lặp">
      ${tabHtml}
      <span class="dup-note muted">Bấm một tệp để nghe thử, chọn bản giữ và sửa metadata ở bảng chi tiết.</span>
      <div class="dup-actions">
        <button type="button" class="btn small" data-action="load-duplicates">${compact ? 'Quét lại' : 'Quét bài trùng'}</button>
        <button type="button" class="btn small ghost" data-action="rollback-dupes">Hoàn tác lưu trữ</button>
      </div>
    </div>`;
  };
  if (state.duplicatesLoading && !state.duplicates) {
    return `<div class="empty-state"><span class="spinner" aria-hidden="true"></span><p>Đang quét bài trùng…</p></div>`;
  }
  if (state.duplicatesError) {
    return `<div class="empty-state danger"><h3>Không quét được bài trùng</h3><p>${esc(state.duplicatesError)}</p>
      <button type="button" class="btn" data-action="load-duplicates">Thử lại</button></div>`;
  }
  if (!state.duplicates) {
    return `${toolbar(false)}<div class="empty-state"><p>Chưa có báo cáo bài trùng. Quét để tìm trùng byte, trùng tên và trùng metadata.</p>
      <button type="button" class="btn primary" data-action="load-duplicates">Quét bài trùng</button></div>`;
  }
  const dup = state.duplicates;
  const limit = state.duplicatesVisibleCount;
  const duplicatesMoreHtml = (total) => total > limit
    ? `<div class="row lazy-more" data-lazy-more>
      <button type="button" class="btn small" data-action="show-more-duplicates">Hiển thị thêm ${Math.min(30, total - limit)} nhóm</button>
      <span class="muted">Đang hiển thị ${limit}/${total} nhóm</span>
    </div>` : '';
  let groups = '';
  let moreHtml = '';
  if (state.duplicatesTab === 'byte') {
    const list = dup.byte_duplicates || [];
    moreHtml = duplicatesMoreHtml(list.length);
    groups = list.length ? list.slice(0, limit).map((group, index) => `
      <section class="panel dup-group">
        <header class="dup-head">
          <div>
            <strong>${group.files.length} tệp giống hệt byte · ${esc(group.size_mb)} MB</strong>
            <p class="muted">Cùng nội dung nhị phân — an toàn để lưu trữ bản phụ có chọn lọc.</p>
          </div>
          <button type="button" class="btn small" data-action="archive-byte-dupes" data-index="${index}">Lưu trữ bản phụ</button>
        </header>
        ${group.files.map((file) => duplicateFileRowHtml(file, group, false)).join('')}
      </section>`).join('') : `<div class="empty-state"><p>Không có bản trùng từng byte.</p></div>`;
  } else if (state.duplicatesTab === 'name') {
    const list = dup.name_duplicates || [];
    moreHtml = duplicatesMoreHtml(list.length);
    groups = list.length ? list.slice(0, limit).map((group) => `
      <section class="panel dup-group">
        <header class="dup-head">
          <div>
            <strong>${esc(group.filename)}</strong>
            <p class="muted">${group.files.length} tệp cùng tên ở thư mục khác nhau${group.review_keeper ? ` · đang chọn giữ: <span class="mono">${esc(group.review_keeper)}</span>` : ''}</p>
          </div>
          <span class="tag">${group.files.length} tệp</span>
        </header>
        ${group.files.map((file) => duplicateFileRowHtml(file, group)).join('')}
      </section>`).join('') : `<div class="empty-state"><p>Không có tệp trùng tên ở thư mục khác nhau.</p></div>`;
  } else {
    const list = dup.meta_duplicates || [];
    moreHtml = duplicatesMoreHtml(list.length);
    groups = list.length ? list.slice(0, limit).map((group) => `
      <section class="panel dup-group">
        <header class="dup-head">
          <div>
            <strong>${esc(group.artist)} — ${esc(group.title)}</strong>
            <p class="muted">${group.files.length} tệp · trùng metadata/tên bài${group.review_keeper ? ` · đang chọn giữ: <span class="mono">${esc(group.review_keeper)}</span>` : ''}</p>
          </div>
          <div class="row">
            ${group.review_decision ? `<span class="badge tone-muted">Đã đánh dấu: ${esc(DUPLICATE_DECISION_LABELS[group.review_decision] || group.review_decision)}</span>` : `
              <button type="button" class="btn small ghost" data-action="duplicate-decision" data-key="${esc(group.review_key || '')}" data-decision="keep_both">Giữ tất cả</button>
              <button type="button" class="btn small ghost" data-action="duplicate-decision" data-key="${esc(group.review_key || '')}" data-decision="different_edition">Khác bản phát hành</button>
              <button type="button" class="btn small ghost" data-action="duplicate-decision" data-key="${esc(group.review_key || '')}" data-decision="ignore">Bỏ qua nhóm</button>`}
          </div>
        </header>
        ${group.files.map((file) => duplicateFileRowHtml(file, group)).join('')}
      </section>`).join('') : `<div class="empty-state"><p>Không có nhóm trùng metadata.</p></div>`;
  }
  return `${toolbar(true)}<div class="dup-panels">${groups}${moreHtml}</div>`;
}

function renderAlbumView() {
  const album = state.albumMap.get(state.albumId);
  if (!album) {
    state.albumId = null;
    renderLibraryView();
    return;
  }
  const tracks = albumTracks(album);
  const summary = albumSummary(album);
  const totalDuration = album.duration || tracks.reduce((sum, track) => sum + trackDurationSeconds(track), 0);
  const albumJob = state.albumJobs.get(album.id);
  const active = Boolean(albumJob && isActiveJob(albumJob.status));
  $('#view').innerHTML = `
    <div class="album-focus">
      <div class="detail-back-row">
        <button class="btn small ghost" type="button" data-action="library-back">${ICONS.back} Thư viện</button>
        <span class="muted">${tracks.length} bài${totalDuration ? ` · ${fmtDuration(totalDuration)}` : ''}</span>
      </div>
      <section class="panel album-hero">
        ${coverHtml(album, { hero: true })}
        <div class="album-hero-info">
          <span class="track-eyebrow">Album${album.year ? ` · ${esc(album.year)}` : ''}</span>
          <h2>${esc(album.album)}</h2>
          <p class="album-artist">${esc(album.album_artist)} · ${tracks.length} bài${totalDuration ? ` · ${fmtDuration(totalDuration)}` : ''} · ${fmtBytes(album.size_bytes || 0)}</p>
          <p class="album-quality-line"><span class="q-dot" style="--tone:var(--${summary.tone})" aria-hidden="true"></span>${esc(summary.label)} · ${esc(summary.note)}</p>
          <div class="album-actions" id="album-scan-area">
            <button class="btn primary" type="button" data-play-album="${esc(album.id)}">${ICONS.play}<span>Phát album</span></button>
            <button class="btn small" type="button" data-action="scan-album" data-album="${esc(album.id)}" ${active ? 'disabled' : ''}>
              ${active ? '<span class="spinner" aria-hidden="true"></span>Đang kiểm tra…' : 'Kiểm tra album'}
            </button>
          </div>
        </div>
      </section>
      <div id="album-scan-slot" class="album-scan-slot"></div>
      <section class="panel track-list-panel" aria-labelledby="album-tracks-title">
        <div class="panel-head">
          <div>
            <h2 id="album-tracks-title">Danh sách bài</h2>
            <p class="panel-sub">Bấm một bài để phát · nút ⋯ để xem chi tiết kỹ thuật.</p>
          </div>
          <span class="muted">${tracks.length} bài</span>
        </div>
        <div class="track-list">
          ${tracks.length ? tracks.map((track, index) => galleryTrackRowHtml(track, 'data-play-album-track', `${album.id}:${index}`, { index: track.track || index + 1 })).join('')
            : '<div class="track-list-empty muted">Album không còn tệp âm thanh.</div>'}
        </div>
      </section>
    </div>`;
  renderAlbumScanArea();
  updatePlayIndicators();
}

function renderArtistFocusView() {
  const artist = state.artistId ? artistById(state.artistId) : null;
  if (!artist) {
    state.artistId = null;
    renderLibraryView();
    return;
  }
  const tracks = artist.tracks;
  const art = artClass(artist.name);
  const img = artist.coverTrack
    ? `<img src="/api/cover?filepath=${encodeURIComponent(artist.coverTrack)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
    : '';
  $('#view').innerHTML = `
    <div class="album-focus">
      <div class="detail-back-row">
        <button class="btn small ghost" type="button" data-action="library-back">${ICONS.back} Nghệ sĩ</button>
        <span class="muted">${artist.albums.length} album · ${tracks.length} bài</span>
      </div>
      <section class="panel album-hero artist-hero">
        <span class="cover hero artist-cover ${art}" aria-hidden="true"><span class="cover-glyph">${esc(initials(artist.name))}</span>${img}</span>
        <div class="album-hero-info">
          <span class="track-eyebrow">Nghệ sĩ</span>
          <h2>${esc(artist.name)}</h2>
          <p class="album-artist">${artist.albums.length ? artist.albums.map((album) => esc(album.album)).join(' · ') : 'Chưa gắn album'}</p>
          <div class="album-actions">
            <button class="btn primary" type="button" data-play-artist="${esc(artist.id)}">${ICONS.play}<span>Phát tất cả</span></button>
          </div>
        </div>
      </section>
      <section class="panel track-list-panel" aria-labelledby="artist-tracks-title">
        <div class="panel-head">
          <div>
            <h2 id="artist-tracks-title">Bài hát</h2>
            <p class="panel-sub">Bấm một bài để phát · nút ⋯ để xem chi tiết kỹ thuật.</p>
          </div>
          <span class="muted">${tracks.length} bài</span>
        </div>
        <div class="track-list">
          ${tracks.length ? tracks.map((track, index) => galleryTrackRowHtml(track, 'data-play-artist-track', `${artist.id}:${index}`, { index: index + 1, cover: true })).join('')
            : '<div class="track-list-empty muted">Nghệ sĩ chưa có bài hát.</div>'}
        </div>
      </section>
    </div>`;
  updatePlayIndicators();
}

function renderAlbumScanArea() {
  const area = $('#album-scan-area');
  const slot = $('#album-scan-slot');
  if (!area || !slot) return;
  const album = state.albumMap.get(state.albumId);
  if (!album) return;
  const job = state.albumJobs.get(album.id) || null;
  const active = job && isActiveJob(job.status);
  const btn = area.querySelector('[data-action="scan-album"]');
  if (btn) {
    btn.disabled = Boolean(active);
    btn.innerHTML = active ? '<span class="spinner" aria-hidden="true"></span>Đang kiểm tra…' : 'Kiểm tra album';
  }
  if (!job) {
    slot.innerHTML = '';
    return;
  }
  const total = job.total || album.track_count || 0;
  const done = job.completed || 0;
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  slot.innerHTML = `<div class="panel job-strip${active ? '' : ' stopped'}">
    <span class="spinner" aria-hidden="true" ${active ? '' : 'hidden'}></span>
    <div class="job-copy">
      <strong>${esc(JOB_STATUS[job.status] || job.status)} · kiểm tra album “${esc(album.album)}”</strong>
      <span class="muted">${done}/${total || '?'} bài${job.errors ? ` · ${job.errors} lỗi` : ''}${job.message ? ` · ${esc(job.message)}` : ''}</span>
    </div>
    <div class="job-progress">
      <div class="progress" role="progressbar" aria-label="Tiến độ kiểm tra album" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      <span class="muted tabular">${pct}%</span>
    </div>
  </div>`;
}

/* --------------------------------------------------------------------------
 * Organizer view
 * ------------------------------------------------------------------------ */
const ORGANIZE_STATUS = {
  READY: { label: 'Sẵn sàng', tone: 'info' },
  UNCHANGED: { label: 'Đã đúng vị trí', tone: 'muted' },
  REVIEW: { label: 'Cần xem xét', tone: 'warn' },
  CONFLICT: { label: 'Trùng đích', tone: 'danger' },
};

function organizeBatchRunning() {
  return Boolean(state.organizeBatch && state.organizeBatch.running);
}

function organizeMutationBlocked() {
  return Boolean(
    state.organizeBusy || state.organizeApplying || state.organizeQualityBusy ||
    state.organizeResolving || organizeBatchRunning() || state.organizeRecognizingPath
  );
}

function cancelOrganizeQualityJob() {
  const job = state.organizeQualityJob;
  if (job && job.id && isActiveJob(job.status)) {
    api(`/api/scoring/jobs/${encodeURIComponent(job.id)}/cancel`, {
      method: 'POST', body: {},
    }).catch(() => {});
  }
  state.organizeQualityToken = null;
  state.organizeQualityJob = null;
  state.organizeQualityBusy = false;
}

function resetOrganizePlanState() {
  if (state.organizeBatch && state.organizeBatch.running) state.organizeBatch.cancel = true;
  else state.organizeBatch = null;
  cancelOrganizeQualityJob();
  state.organizePlan = null;
  state.organizeConflicts = null;
  state.organizeQualityOnly = false;
  state.organizeVisibleCount = LAZY_PAGE_SIZE.organize;
  state.editPath = null;
  state.editValue = '';
  state.organizeRecognition = null;
  state.organizeRecognizingPath = null;
  state.organizeRecognitionToken = null;
}

function clearOrganizePlanForExternalChange(
  title = 'Kế hoạch sắp xếp đã cũ',
  text = 'Tệp vừa thay đổi; hãy tạo bản xem trước mới trước khi áp dụng.'
) {
  const hadPlan = Boolean(state.organizePlan || state.organizeConflicts || state.organizeBatch);
  resetOrganizePlanState();
  if (hadPlan && title) state.organizeMessage = { tone: 'info', title, text };
  return hadPlan;
}

function updatePatternPreview() {
  const input = $('#organize-format');
  const preview = $('#pattern-preview');
  if (!input || !preview) return;
  const pattern = input.value || '{track} - {title}';
  if (!pattern.includes('{title}')) {
    preview.textContent = 'Cần có {title} trong mẫu tên';
    preview.style.color = 'var(--warn)';
    return;
  }
  preview.style.color = '';
  const allTracks = (state.library && state.library.tracks) || [];
  const sampleTrack = allTracks.find((track) => track.has_title_tag && track.has_artist_tag)
    || allTracks.find((track) => track.has_title_tag)
    || allTracks[0] || {};
  const ext = (String(sampleTrack.filename || 'track.flac').match(/\.[^.]+$/) || ['.flac'])[0];
  const rendered = pattern
    .replace(/\{track\}/g, String(sampleTrack.track || '01').padStart(2, '0'))
    .replace(/\{title\}/g, sampleTrack.title || 'Tên bài hát')
    .replace(/\{artist\}/g, sampleTrack.artist || 'Nghệ sĩ')
    .replace(/\{album\}/g, sampleTrack.album || 'Album')
    .replace(/\{disc\}/g, String(sampleTrack.disc || '1'));
  preview.textContent = `${rendered}${ext}`;
}

function formatDestPathHtml(destPath) {
  const value = String(destPath || '');
  const slash = value.lastIndexOf('/');
  if (slash === -1) return `<b>${esc(value)}</b>`;
  return `<b>${esc(value.slice(0, slash + 1))}</b>${esc(value.slice(slash + 1))}`;
}

function renderOrganizeView() {
  const plan = state.organizePlan;
  const counts = plan ? plan.counts : null;
  const duplicatesMode = state.organizeMode === 'duplicates';
  const conflictGroups = organizeConflictGroups();
  const conflictCounts = (state.organizeConflicts && state.organizeConflicts.counts) || {};
  const actionableConflicts = conflictGroups.filter((group) => group.status === 'ready');
  const conflictFileTotal = conflictCounts.files || conflictGroups.reduce((sum, group) => sum + (group.files || []).length, 0);
  const missingReviewItems = plan
    ? filteredOrganizeItems().filter((item) => item.status === 'REVIEW' && (!item.title || !item.artist))
    : [];
  const missingReview = missingReviewItems.length;
  const missingReviewPlan = plan
    ? plan.items.filter((item) => item.status === 'REVIEW' && (!item.title || !item.artist)).length
    : 0;
  const rec = state.recognition || {};
  const recBusy = organizeBatchRunning();
  const indexRunning = Boolean(rec.index && rec.index.running);
  const actionBlocked = Boolean(
    state.organizeApplying || state.organizeQualityBusy || state.organizeResolving ||
    recBusy || state.organizeRecognizingPath
  );
  const recBlocked = rec.enabled === false || rec.fpcalc_available === false || recBusy
    || indexRunning || actionBlocked || !missingReview;
  const recButtonLabel = recBusy ? 'Đang nhận diện…'
    : indexRunning ? 'Chromaprint đang lập chỉ mục…'
      : `Nhận diện thiếu metadata (${missingReview})`;
  const planHint = plan && counts && counts.READY === 0
    ? `<div class="notice info plan-hint"><span>Không có tệp nào cần di chuyển hoặc đổi tên.${counts.UNCHANGED ? ` ${counts.UNCHANGED} tệp đã đúng vị trí.` : ''}${counts.REVIEW ? ` ${counts.REVIEW} tệp Cần xem xét được giữ nguyên bên ngoài${missingReviewPlan ? ` (${missingReviewPlan} thiếu metadata)` : ''}; hãy bổ sung metadata rồi xem trước lại.` : ''}</span></div>`
    : '';
  const readyDests = new Set((plan ? plan.items : [])
    .filter((item) => item.status === 'READY' && item.dest_path)
    .map((item) => item.dest_path.split('/')[0])
    .filter(Boolean));
  const applySummary = counts
    ? `${readyDests.size} thư mục album · ${counts.REVIEW || 0} cần xem xét · ${counts.CONFLICT || 0} trùng đích · có thể hoàn tác`
    : '';
  const planSummaryHtml = plan
    ? `<strong>${plan.total}</strong> tệp · <span>${counts ? counts.READY : 0}</span> sẵn sàng${counts && counts.REVIEW ? ` · <span>${counts.REVIEW}</span> xem xét` : ''}`
    : `${state.organizeBusy ? 'Đang đọc metadata…' : 'Chưa có bản xem trước'}`;
  $('#view').innerHTML = `
    <div class="page-head">
      <div>
        <h1 id="organize-title">Sắp xếp</h1>
        <p class="page-sub">Sắp xếp album và dọn bài trùng. Không ghi đè; mọi thao tác đều hoàn tác được từ Lịch sử.</p>
      </div>
      <div class="page-actions">
        <div class="segmented organize-mode-seg" role="group" aria-label="Chế độ sắp xếp">
          <button type="button" class="${duplicatesMode ? '' : 'active'}" data-action="organize-mode" data-organize-mode="plan" data-mode="plan" aria-pressed="${!duplicatesMode}">Kế hoạch</button>
          <button type="button" class="${duplicatesMode ? 'active' : ''}" data-action="organize-mode" data-organize-mode="duplicates" data-mode="duplicates" aria-pressed="${duplicatesMode}">Bài trùng</button>
        </div>
      </div>
    </div>

    <div id="organize-plan-view" ${duplicatesMode ? 'hidden' : ''}>
      ${planHint}
      ${state.organizeMessage ? `<div class="notice ${state.organizeMessage.tone || 'info'}">
        <div class="stack-sm"><strong>${esc(state.organizeMessage.title || '')}</strong>${state.organizeMessage.text ? `<span>${esc(state.organizeMessage.text)}</span>` : ''}
        ${state.organizeMessage.errors && state.organizeMessage.errors.length ? `<ul class="evidence-list">${state.organizeMessage.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}</div>
      </div>` : ''}

      <form id="organize-form" class="panel setup-strip">
        <div class="setup-cell">
          <label class="setup-label" for="organize-folder">Thư mục cần sắp xếp</label>
          <input id="organize-folder" class="setup-input" type="text" list="organize-folder-list" value="${esc(state.organizeFolder)}" placeholder="Để trống = toàn bộ kho">
          <datalist id="organize-folder-list">${libraryFolderOptions()}</datalist>
          <span class="muted mono">${esc(rootPath() || '—')}</span>
        </div>
        <div class="setup-cell grow">
          <label class="setup-label" for="organize-format">Mẫu tên file</label>
          <div class="pattern-wrap">
            <input id="organize-format" type="text" value="${esc(state.organizeFormat)}" list="organize-formats" maxlength="240" required placeholder="{track} - {title}">
            <span class="pattern-sample">→ <span id="pattern-preview"></span></span>
          </div>
          <datalist id="organize-formats">
            <option value="{track} - {title}">
            <option value="{artist} - {title}">
            <option value="{title}">
            <option value="{disc}-{track} - {title}">
          </datalist>
          <span class="field-help">Biến: {track}, {title}, {artist}, {album}, {disc}. Bắt buộc có {title}; đuôi file giữ tự động.</span>
        </div>
        <div class="setup-cell">
          <span class="setup-label">Kế hoạch</span>
          <span class="plan-total">${planSummaryHtml}</span>
          <span class="muted">${plan && plan.folder ? `Phạm vi: ${esc(plan.folder)}` : 'Bố cục: Album/Track - Title'}</span>
        </div>
        <div class="setup-cell scan-submit-cell">
          <button class="btn primary" type="submit" id="organize-preview" ${state.organizeBusy || actionBlocked ? 'disabled' : ''}>
            ${state.organizeBusy ? '<span class="spinner" aria-hidden="true"></span>Đang đọc metadata…' : 'Đọc metadata &amp; xem trước'}
          </button>
        </div>
      </form>

      ${plan ? `
        <div class="plan-head">
          <div class="chip-row plan-tabs" id="organize-tabs" role="group" aria-label="Lọc trạng thái kế hoạch">
            ${[['all', 'Tất cả'], ['READY', 'Sẵn sàng'], ['REVIEW', 'Cần xem xét'], ['CONFLICT', 'Trùng đích'], ['UNCHANGED', 'Đã đúng']].map(([key, label]) => `
              <button type="button" class="chip${state.organizeFilter === key ? ' active' : ''}" data-action="organize-filter" data-filter="${key}" data-organize-filter="${key}" aria-pressed="${state.organizeFilter === key}">
                ${label} <em class="chip-count">${key === 'all' ? plan.total : ((counts && counts[key]) || 0)}</em>
              </button>`).join('')}
          </div>
          <div class="plan-head-actions">
            ${missingReview ? `<span class="muted">${missingReview} tệp thiếu metadata</span>
              <button class="btn small" type="button" data-action="organize-recognize-batch" ${recBlocked ? 'disabled' : ''}>
                ${recBusy ? '<span class="spinner" aria-hidden="true"></span>' : ICONS.sparkle}${esc(recButtonLabel)}
              </button>` : ''}
          </div>
        </div>
        <div class="plan-tools">
          <label class="search-field organize-search-field">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.2-3.3"></path></svg>
            <input id="organize-search" type="search" value="${esc(state.organizeSearch)}" placeholder="Tìm theo tên bài, album, nghệ sĩ, đường dẫn…">
          </label>
          ${conflictGroups.length ? `<div class="conflict-tools">
            <button type="button" class="btn small" data-action="organize-quality-check" ${actionBlocked ? 'disabled' : ''}>
              ${state.organizeQualityBusy ? '<span class="spinner" aria-hidden="true"></span>Đang quick check…' : `Quick check chất lượng (${conflictFileTotal} tệp)`}
            </button>
            ${actionableConflicts.length ? `<button type="button" class="btn small ghost" data-action="organize-conflict-cleanup" ${actionBlocked ? 'disabled' : ''}>Dọn bản kém (${actionableConflicts.length} nhóm)</button>` : ''}
            <label class="row conflict-filter"><input id="organize-quality-only" type="checkbox" ${state.organizeQualityOnly ? 'checked' : ''}> <span class="muted">Chỉ hiện trùng đích có thể dọn theo chất lượng (${actionableConflicts.length})</span></label>
          </div>` : ''}
        </div>
        <div class="plan-slots">
          <div id="organize-quality-status"></div>
          <div id="organize-batch-status"></div>
        </div>
        <div class="plan-groups" id="organize-groups-container"></div>
        <div class="apply-bar" id="apply-bar">
          <div class="apply-copy">
            <div>
              <strong id="apply-title">Sẵn sàng áp dụng ${counts ? counts.READY : 0} tệp</strong>
              <span class="muted" id="apply-sub">${esc(applySummary)}</span>
            </div>
          </div>
          <div class="row">
            <button class="btn small ghost" type="button" data-panel="history">Xem lịch sử</button>
            <button class="btn primary" type="button" id="open-apply-modal" data-action="organize-apply" ${counts && counts.READY > 0 && !actionBlocked ? '' : 'disabled'}>Áp dụng${counts ? ` ${counts.READY} tệp` : ''}</button>
          </div>
        </div>` : `<div class="empty-state">
          ${state.organizeBusy
            ? '<span class="spinner" aria-hidden="true"></span><h3>Đang đọc metadata…</h3><p>Đang tạo bản xem trước mới.</p>'
            : '<h3>Chưa có bản xem trước</h3><p>Nhập phạm vi và mẫu tên file rồi bấm <strong>Đọc metadata &amp; xem trước</strong>. Chưa có tệp nào bị di chuyển cho đến khi bạn xác nhận Áp dụng.</p>'}
        </div>`}
    </div>

    <div id="organize-duplicates" ${duplicatesMode ? '' : 'hidden'}>
      ${duplicatesMode ? renderDuplicatesView() : ''}
    </div>`;
  updatePatternPreview();
  if (!duplicatesMode) {
    if (plan) {
      renderOrganizeGroups();
      renderOrganizeQualityStatus();
      renderOrganizeBatchStatus();
    }
  } else if (!state.duplicates && !state.duplicatesLoading && !state.duplicatesError) {
    loadDuplicates(false);
  }
  observeLazyMore();
}

function renderOrganizeQualityStatus() {
  const container = $('#organize-quality-status');
  if (!container) return;
  const job = state.organizeQualityJob;
  if (!job) {
    container.innerHTML = '';
    return;
  }
  const active = job.status === 'QUEUED' || isActiveJob(job.status);
  const done = job.completed || 0;
  const total = job.total || 0;
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const title = active ? `Đang quick check chất lượng ${done}/${total || '?'} tệp…`
    : job.status === 'CANCELLED' ? 'Đã dừng quick check chất lượng'
      : job.status === 'FAILED' ? 'Quick check chất lượng lỗi' : 'Quick check chất lượng đã xong';
  container.innerHTML = `<div class="notice ${job.status === 'COMPLETED' ? 'success' : job.status === 'FAILED' ? 'danger' : 'info'}">
    <div class="stack-sm">
      <div class="batch-status-head">
        <span class="batch-status-title">${esc(title)}</span>
        ${active ? `<button type="button" class="wt-button wt-small batch-stop-btn" data-action="organize-quality-cancel" ${job.cancelRequested ? 'disabled' : ''}>${job.cancelRequested ? 'Đang dừng…' : 'Dừng'}</button>` : ''}
      </div>
      <div class="progress" role="progressbar" aria-label="Tiến độ quick check chất lượng" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      <span class="wt-meta batch-status-meta">${job.errors ? `${job.errors} lỗi · ` : ''}${esc(job.message || 'Chỉ phân tích các tệp trong nhóm trùng đích bằng BALANCED; kết quả hiện có được tái sử dụng.')}</span>
    </div>
  </div>`;
}

function renderOrganizeBatchStatus() {
  const container = $('#organize-batch-status');
  if (!container) return;
  const batch = state.organizeBatch;
  if (!batch) {
    container.innerHTML = '';
    return;
  }
  const pct = batch.total ? Math.round((batch.done / batch.total) * 100) : 0;
  const title = batch.running ? `Đang nhận diện Chromaprint ${batch.done}/${batch.total} bài…`
    : batch.cancelled ? 'Đã dừng nhận diện Chromaprint' : 'Nhận diện Chromaprint hoàn tất';
  container.innerHTML = `<div class="notice ${batch.running ? 'info' : (batch.cancelled ? 'warn' : (batch.identified ? 'success' : 'info'))}">
    <div class="stack-sm">
      <div class="batch-status-head">
        <span class="batch-status-title">${esc(title)}</span>
        ${batch.running ? `<button type="button" class="wt-button wt-small batch-stop-btn" data-action="organize-batch-cancel" ${batch.cancel ? 'disabled' : ''}>${batch.cancel ? 'Đang dừng…' : 'Dừng'}</button>` : ''}
      </div>
      <div class="progress" role="progressbar" aria-label="Tiến độ nhận diện Chromaprint" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      <span class="wt-meta batch-status-meta">Đã điền metadata: ${batch.identified} · Chưa đủ chắc chắn: ${batch.skipped} · Lỗi: ${batch.failed}${batch.current ? ` · Đang xử lý: ${esc(batch.current)}` : ''}</span>
    </div>
  </div>`;
}

function organizeRecognitionPanel(item) {
  const rec = state.organizeRecognition;
  if (!rec || rec.path !== item.original_path) return '';
  if (rec.loading) {
    return `<div class="organize-recognition"><div class="recognition-loading"><span class="wt-spinner" aria-hidden="true"></span><span class="wt-meta">Đang trích vân tay Chromaprint và so khớp âm thanh…</span></div></div>`;
  }
  let html = `<div class="organize-recognition">`;
  if (rec.error) {
    html += `<div class="row-between"><div class="notice danger"><span>${esc(rec.error)}</span></div><button type="button" class="wt-button wt-small" data-action="organize-recognition-close">Đóng</button></div></div>`;
    return html;
  }
  const meta = rec.meta || {};
  const online = meta.online_status || {};
  const candidates = rec.candidates || [];
  if (online.error) html += `<div class="notice warn"><span>AcoustID: ${esc(online.error)}</span></div>`;
  if (!candidates.length) {
    const hints = [];
    const idx = meta.index || {};
    if (idx.index && idx.index.running) hints.push('thư viện đang lập chỉ mục');
    else if (!(idx.indexed_count > 0)) hints.push('thư viện chưa có chỉ mục');
    if (!online.configured) hints.push('chưa cấu hình AcoustID client key');
    html += `<div class="row-between"><div class="notice info"><span>Không tìm thấy bài hát khớp.${hints.length ? ` Gợi ý: ${esc(hints.join('; '))}.` : ''}</span></div><button type="button" class="wt-button wt-small" data-action="organize-recognition-close">Đóng</button></div>`;
  } else {
    html += `<div class="row-between"><span class="wt-meta">Kết quả Chromaprint</span><button type="button" class="wt-button wt-small" data-action="organize-recognition-close">Đóng</button></div>`;
    html += `<div class="recognition-results">${candidates.map((candidate, index) => {
      const sub = [candidate.artist, candidate.album, candidate.year].filter(Boolean).join(' · ') || 'Không có thông tin';
      const source = candidate.source === 'acoustid' ? 'AcoustID' : 'Thư viện';
      return `<div class="recognition-candidate">
        <div class="row-between">
          <div><strong>${esc(candidate.title || 'Không rõ tên')}</strong><div class="wt-meta">${esc(sub)}</div></div>
          <span class="badge tone-${candidate.source === 'acoustid' ? 'info' : 'ok'}">${source} · ${Math.round(Number(candidate.match_pct) || 0)}%</span>
        </div>
        <div class="row-between">
          <span class="wt-meta">${esc(candidate.source === 'acoustid' ? 'AcoustID' : (candidate.filepath || ''))}</span>
          <button type="button" class="wt-button wt-small wt-primary" data-action="organize-apply-recognition" data-path="${esc(item.original_path)}" data-index="${index}">Điền metadata</button>
        </div>
      </div>`;
    }).join('')}</div>`;
  }
  html += '</div>';
  return html;
}

async function recognizeOrganizeItem(path) {
  if (!path) return;
  if (state.organizeRecognizingPath) {
    if (state.organizeRecognizingPath !== path) {
      toast('Đang nhận diện một bài khác; hãy đợi hoàn tất.', 'info');
    }
    return;
  }
  if (state.organizeApplying || state.organizeQualityBusy || state.organizeResolving || organizeBatchRunning()) {
    toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
    return;
  }
  const token = {};
  state.organizeRecognitionToken = token;
  state.organizeRecognizingPath = path;
  state.organizeRecognition = { path, loading: true, candidates: [], meta: null, error: null };
  renderOrganizeGroups();
  try {
    const res = await api('/api/recognize', { method: 'POST', body: { filepath: path, online: true } });
    if (state.organizeRecognitionToken !== token) return;
    state.organizeRecognition = {
      path, loading: false, candidates: res.candidates || [], meta: res, error: null,
    };
    if (res.index) {
      state.recognition = res.index;
      scheduleRecognitionPoll();
    }
  } catch (e) {
    if (state.organizeRecognitionToken !== token) return;
    state.organizeRecognition = {
      path, loading: false, candidates: [], meta: null, error: e.message,
    };
  } finally {
    if (state.organizeRecognitionToken === token) {
      state.organizeRecognizingPath = null;
      if (state.view === 'organize') renderOrganizeGroups();
    }
  }
}

async function reloadOrganizePlan() {
  const source = state.organizePlan;
  if (!source) return;
  const sourceId = source.plan_id;
  const folder = source.folder || '';
  const filenameFormat = source.filename_format || '{track} - {title}';
  try {
    const plan = await api('/api/organize/preview', {
      method: 'POST',
      body: { folder, filename_format: filenameFormat },
    });
    if (!state.organizePlan || state.organizePlan.plan_id !== sourceId) return;
    state.organizePlan = plan;
    state.editPath = null;
    state.editValue = '';
    state.organizeVisibleCount = LAZY_PAGE_SIZE.organize;
    await refreshOrganizeConflicts();
    if (state.view === 'organize') renderOrganizeView();
  } catch (e) {
    toast(`Không làm mới được kế hoạch: ${e.message}`, 'danger');
  }
}

async function applyOrganizeRecognition(path, index) {
  const rec = state.organizeRecognition;
  if (!rec || rec.path !== path) return;
  if (organizeMutationBlocked()) {
    toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
    return;
  }
  const candidate = (rec.candidates || [])[Number(index)];
  const fields = candidateFields(candidate);
  if (!fields) {
    toast('Kết quả nhận diện không có tên bài/nghệ sĩ để điền.', 'warn');
    return;
  }
  const planId = state.organizePlan && state.organizePlan.plan_id;
  state.organizeApplying = true;
  try {
    const res = await api('/api/metadata', {
      method: 'POST',
      body: { filepath: path, fields },
    });
    toast(`${res.message || 'Đã lưu metadata.'} Đang cập nhật kế hoạch sắp xếp…`, 'ok');
    state.organizeRecognition = null;
    await refreshLibrary(true);
    if (state.organizePlan && state.organizePlan.plan_id === planId) {
      await reloadOrganizePlan();
    }
  } catch (e) {
    toast(e.message, 'danger');
  } finally {
    state.organizeApplying = false;
    if (state.view === 'organize') renderOrganizeView();
  }
}

async function organizeBatchMissing() {
  if (!state.organizePlan || organizeBatchRunning()) return;
  if (organizeMutationBlocked()) {
    toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
    return;
  }
  const rec = state.recognition || {};
  if (rec.enabled === false) {
    toast('Nhận diện bài hát đang tắt trong Cài đặt.', 'warn');
    return;
  }
  if (rec.fpcalc_available === false) {
    toast('Chưa có fpcalc (Chromaprint) trên máy.', 'warn');
    return;
  }
  if (rec.index && rec.index.running) {
    toast('Chromaprint đang lập chỉ mục thư viện — đợi hoàn tất rồi thử lại.', 'info');
    return;
  }
  const targets = filteredOrganizeItems().filter((item) => item.status === 'REVIEW' && (!item.title || !item.artist));
  if (!targets.length) {
    toast('Không có bài thiếu metadata trong danh sách đang xem.', 'info');
    return;
  }
  if (!confirm(`Nhận diện Chromaprint cho ${targets.length} bài đang xem? Các bài có kết quả khớp mạnh (≥ 85%) sẽ được điền metadata tự động; bạn vẫn xem lại kế hoạch trước khi bấm Áp dụng.`)) return;
  const run = {
    running: true, cancel: false, cancelled: false, total: targets.length, done: 0,
    identified: 0, skipped: 0, failed: 0, current: '',
  };
  state.organizeBatch = run;
  renderOrganizeView();
  for (const item of targets) {
    if (state.organizeBatch !== run || run.cancel) break;
    run.current = item.original_path;
    renderOrganizeBatchStatus();
    try {
      const res = await api('/api/recognize', { method: 'POST', body: { filepath: item.original_path, online: true } });
      const ranked = (res.candidates || []).map((candidate) => ({
        candidate,
        fields: candidateFields(candidate),
        pct: Number(candidate.match_pct) || 0,
      })).filter((entry) => entry.fields && entry.pct >= 85 &&
        (entry.candidate.source === 'local' || entry.candidate.source === 'acoustid'));
      ranked.sort((a, b) => b.pct - a.pct);
      const strong = ranked[0];
      if (strong && strong.fields && (strong.fields.title || strong.fields.artist)) {
        await api('/api/metadata', {
          method: 'POST',
          body: { filepath: item.original_path, fields: strong.fields, defer_scan: true },
        });
        run.identified += 1;
      } else {
        run.skipped += 1;
      }
    } catch (e) {
      run.failed += 1;
    }
    run.done += 1;
    if (state.organizeBatch === run) renderOrganizeBatchStatus();
  }
  const cancelled = Boolean(run.cancel);
  run.running = false;
  run.cancelled = cancelled;
  run.current = '';
  if (state.organizeBatch === run) {
    renderOrganizeBatchStatus();
    state.organizeBatch = null;
  }
  state.organizeMessage = {
    tone: cancelled ? 'warn' : (run.identified ? 'success' : 'info'),
    title: cancelled ? 'Đã dừng nhận diện Chromaprint' : 'Nhận diện Chromaprint hoàn tất',
    text: `Đã điền metadata ${run.identified}/${run.total} bài; ${run.skipped} bài chưa đủ chắc chắn; ${run.failed} lỗi.${cancelled ? ' Đã dừng theo yêu cầu.' : ''} Xem lại kế hoạch trước khi áp dụng sắp xếp.`,
  };
  await refreshLibrary(true);
  await reloadOrganizePlan();
  if (state.navidrome && state.navidrome.configured && run.identified > 0) {
    try {
      await api('/api/navidrome/scan', { method: 'POST', body: { full_scan: false } });
    } catch (e) {}
  }
}

async function refreshOrganizeConflicts() {
  const plan = state.organizePlan;
  if (!plan) {
    state.organizeConflicts = null;
    return;
  }
  try {
    state.organizeConflicts = await api('/api/organize/conflicts', {
      method: 'POST',
      body: { plan_id: plan.plan_id },
    });
  } catch (e) {
    state.organizeConflicts = null;
  }
}

function organizeConflictGroups() {
  return (state.organizeConflicts && state.organizeConflicts.groups) || [];
}

function organizeConflictMap() {
  const map = new Map();
  for (const group of organizeConflictGroups()) map.set(group.dest_path, group);
  return map;
}

function conflictQualityTech(quality) {
  if (!quality) return '';
  const parts = [];
  if (quality.codec) parts.push(String(quality.codec).toUpperCase());
  if (quality.sample_rate) parts.push(`${Number((Number(quality.sample_rate) / 1000).toFixed(1))} kHz`);
  if (quality.bit_depth) parts.push(`${quality.bit_depth}-bit`);
  return parts.length ? ` · ${parts.join(' / ')}` : '';
}

function conflictRoleLabel(file) {
  const roles = file.roles || [];
  const labels = [];
  if (roles.includes('source')) labels.push('Tệp hiện tại');
  if (roles.includes('destination')) labels.push('Tệp đang có ở đích');
  return labels.join(' + ') || 'Tệp';
}

function organizeConflictPanelHtml(group) {
  const keep = group.keep_path || '';
  const removes = new Set(group.remove_paths || []);
  const blocked = organizeMutationBlocked();
  const statusBadge = group.status === 'ready' ? '<span class="badge tone-ok">Có thể dọn theo chất lượng</span>'
    : group.status === 'tie' ? '<span class="badge tone-warn">Chất lượng tương đương</span>'
      : group.status === 'review' ? '<span class="badge tone-warn">Cần xem xét</span>'
        : '<span class="badge tone-muted">Chưa quick check</span>';
  return `<div class="conflict-check">
    <div class="row-between">
      <div><strong>Quick check chất lượng trùng đích</strong>
        <p class="wt-meta">${esc(group.reason || '')}</p>
      </div>
      ${statusBadge}
    </div>
    <div class="conflict-file-list">
      ${(group.files || []).map((file) => {
        const quality = file.quality;
        const isKeep = Boolean(keep && keep === file.path);
        const isRemove = removes.has(file.path);
        const metaParts = [conflictRoleLabel(file)];
        if (file.title) metaParts.push(file.artist ? `${file.title} — ${file.artist}` : file.title);
        if (quality) {
          const score = quality.score == null ? 'N/A điểm' : `điểm ${quality.score}`;
          metaParts.push(`${quality.label || quality.code || 'Đã kiểm tra'} · ${score}${quality.mode ? ` · ${quality.mode}` : ''}${conflictQualityTech(quality)}`);
        } else {
          metaParts.push('Chưa có kết quả chất lượng');
        }
        return `<div class="conflict-file-row${isKeep ? ' is-keep' : isRemove ? ' is-remove' : ''}">
          <div class="conflict-file-copy">
            <span class="mono">${esc(file.path)}</span>
            <span class="wt-meta">${esc(metaParts.join(' · '))}</span>
          </div>
          <div class="badge-row">
            ${isKeep ? '<span class="badge tone-ok">Nên giữ</span>' : ''}
            ${isRemove ? '<span class="badge tone-danger">Nên xóa</span>' : ''}
            ${quality ? qualityBadge(quality) : '<span class="badge tone-muted">Chưa kiểm tra</span>'}
          </div>
        </div>`;
      }).join('')}
    </div>
    ${group.status === 'ready' ? `<div class="row-between">
      <span class="wt-meta">Bản kém hơn được chuyển vào _Duplicates_Archive (hoàn tác ở Bài trùng → Hoàn tác lưu trữ).</span>
      <button type="button" class="wt-button wt-small wt-danger-quiet" data-action="organize-conflict-resolve" data-dest="${esc(group.dest_path)}" ${blocked ? 'disabled' : ''}>Xóa bản kém</button>
    </div>` : ''}
  </div>`;
}

async function startOrganizeQualityCheck() {
  if (!state.organizePlan || organizeMutationBlocked()) return;
  const planId = state.organizePlan.plan_id;
  const token = {};
  state.organizeQualityToken = token;
  state.organizeQualityBusy = true;
  state.organizeQualityJob = {
    id: null, status: 'QUEUED', total: 0, completed: 0, errors: 0,
    message: 'Đang chuẩn bị quick check chất lượng…',
  };
  renderOrganizeView();
  try {
    const res = await api('/api/organize/quality-check', {
      method: 'POST',
      body: { plan_id: planId },
    });
    if (state.organizeQualityToken !== token ||
        !state.organizePlan || state.organizePlan.plan_id !== planId) {
      if (res.job_id) {
        api(`/api/scoring/jobs/${encodeURIComponent(res.job_id)}/cancel`, {
          method: 'POST', body: {},
        }).catch(() => {});
      }
      if (state.organizeQualityToken === token) {
        state.organizeQualityBusy = false;
        state.organizeQualityJob = null;
        state.organizeQualityToken = null;
        if (state.view === 'organize') renderOrganizeView();
      }
      return;
    }
    state.organizeQualityJob = {
      id: res.job_id, status: 'QUEUED', total: res.total || 0,
      completed: 0, errors: 0, message: '',
    };
    renderOrganizeQualityStatus();
    pollJob(res.job_id, async (job) => {
      if (!job || state.organizeQualityToken !== token) return;
      state.organizeQualityJob = {
        ...(state.organizeQualityJob || {}), ...job, id: res.job_id,
      };
      renderOrganizeQualityStatus();
    }, async (job) => {
      if (state.organizeQualityToken !== token) return;
      state.organizeQualityBusy = false;
      state.organizeQualityJob = null;
      state.organizeQualityToken = null;
      const currentPlanId = state.organizePlan && state.organizePlan.plan_id;
      await refreshLibrary(true);
      if (currentPlanId === planId) await refreshOrganizeConflicts();
      if (job && job.status === 'COMPLETED') {
        const errors = job.errors || 0;
        toast(errors ? `Quick check xong nhưng có ${errors} tệp lỗi.` : 'Đã quick check chất lượng các tệp trùng đích.', errors ? 'warn' : 'ok');
      } else if (job && job.status === 'FAILED') {
        toast(job.message || 'Quick check chất lượng lỗi.', 'danger');
      } else if (job && job.status === 'CANCELLED') {
        toast('Đã dừng quick check chất lượng; kết quả đã xong vẫn được giữ.', 'warn');
      } else {
        toast('Không đọc được tiến độ quick check chất lượng.', 'danger');
      }
      if (state.view === 'organize') renderOrganizeView();
      else if (state.view === 'quality') renderQualityView();
      else if (state.view === 'library') render();
    }, async () => {
      if (state.organizeQualityToken !== token) return;
      state.organizeQualityBusy = false;
      state.organizeQualityJob = null;
      state.organizeQualityToken = null;
      if (state.view === 'organize') renderOrganizeView();
    });
  } catch (e) {
    if (state.organizeQualityToken === token) {
      state.organizeQualityBusy = false;
      state.organizeQualityJob = null;
      state.organizeQualityToken = null;
    }
    if (state.view === 'organize') renderOrganizeView();
    toast(e.message, 'danger');
  }
}

async function resolveOrganizeConflict(destPath, all) {
  const plan = state.organizePlan;
  if (!plan || organizeMutationBlocked()) return;
  const groups = organizeConflictGroups();
  const targets = all
    ? groups.filter((group) => group.status === 'ready' && group.remove_paths && group.remove_paths.length)
    : groups.filter((group) => group.dest_path === destPath && group.status === 'ready');
  if (!targets.length) {
    toast('Không có nhóm trùng đích đủ điều kiện xóa theo chất lượng.', 'info');
    return;
  }
  const removePaths = [...new Set(targets.flatMap((group) => group.remove_paths || []))];
  const description = all
    ? `xóa ${removePaths.length} bản kém hơn trong ${targets.length} nhóm trùng đích`
    : `xóa ${removePaths.length} bản kém hơn cho "${destPath}"`;
  if (!confirm(`Xác nhận ${description}? Tệp sẽ được chuyển vào _Duplicates_Archive và có thể hoàn tác.`)) return;
  state.organizeResolving = true;
  renderOrganizeView();
  try {
    const res = await api('/api/organize/conflicts/resolve', {
      method: 'POST',
      body: { plan_id: plan.plan_id, dest_path: all ? null : destPath },
    });
    if (state.organizePlan && state.organizePlan.plan_id === plan.plan_id) {
      state.organizePlan = res.plan || null;
      state.organizeConflicts = res.conflicts || null;
      const readyLeft = state.organizeConflicts && state.organizeConflicts.counts
        ? state.organizeConflicts.counts.ready : 0;
      if (state.organizeQualityOnly && !readyLeft) state.organizeQualityOnly = false;
      if (!state.organizePlan) state.organizeRecognition = null;
      state.organizeMessage = {
        tone: res.success ? 'success' : (res.archived_count ? 'warn' : 'info'),
        title: res.success ? 'Đã dọn bản kém theo chất lượng' : 'Dọn bản kém một phần',
        text: res.message || '',
        errors: res.errors || [],
      };
    }
    toast(`${res.message || ''}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'warn', 8000);
    if (res.archived_count) {
      pushHistory(`Dọn ${res.archived_count} bản kém trùng đích`, 'Đã chuyển vào _Duplicates_Archive', 'rollback-dupes', 'Hoàn tác lưu trữ');
    }
    await refreshLibrary(true);
  } catch (e) {
    toast(e.message, 'danger');
    await refreshOrganizeConflicts();
  } finally {
    state.organizeResolving = false;
    if (state.view === 'organize') renderOrganizeView();
  }
}

function filteredOrganizeItems() {
  const plan = state.organizePlan;
  if (!plan) return [];
  const query = state.organizeSearch.trim().toLowerCase();
  const conflictMap = state.organizeQualityOnly ? organizeConflictMap() : null;
  return plan.items.filter((item) => {
    if (state.organizeFilter !== 'all' && item.status !== state.organizeFilter) return false;
    if (conflictMap) {
      if (item.status !== 'CONFLICT') return false;
      const group = conflictMap.get(item.dest_path);
      if (!group || group.status !== 'ready') return false;
    }
    if (!query) return true;
    const haystack = `${item.title} ${item.artist} ${item.album_artist} ${item.album} ${item.original_path} ${item.dest_path || ''}`.toLowerCase();
    return haystack.includes(query);
  });
}

function organizeGroupKey(item) {
  const destFolder = item.dest_path ? item.dest_path.split('/')[0] : '';
  return destFolder || '__review__';
}

function renderOrganizeGroups() {
  const container = $('#organize-groups-container');
  if (!container) return;
  const allItems = filteredOrganizeItems();
  if (!allItems.length) {
    container.innerHTML = `<div class="empty-state"><p>Không có tệp phù hợp với bộ lọc hiện tại.</p></div>`;
    observeLazyMore();
    return;
  }
  const items = allItems.slice(0, state.organizeVisibleCount);
  const hiddenCount = allItems.length - items.length;
  const groupTotals = new Map();
  for (const item of allItems) {
    const key = organizeGroupKey(item);
    groupTotals.set(key, (groupTotals.get(key) || 0) + 1);
  }
  const groups = new Map();
  for (const item of items) {
    const key = organizeGroupKey(item);
    const destFolder = item.dest_path ? item.dest_path.split('/')[0] : '';
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: destFolder || 'Chưa đủ metadata — giữ nguyên',
        reviewOnly: !destFolder,
        items: [],
      });
    }
    groups.get(key).items.push(item);
  }
  const orderedGroups = Array.from(groups.values()).sort((a, b) =>
    (a.reviewOnly ? 1 : 0) - (b.reviewOnly ? 1 : 0) || a.label.localeCompare(b.label, 'vi'));
  const conflictMap = organizeConflictMap();
  const renderedConflictDests = new Set();
  const statusIcon = (status) => {
    if (status === 'READY') return ICONS.check;
    if (status === 'UNCHANGED') return ICONS.minus;
    return ICONS.warn;
  };
  const groupsHtml = orderedGroups.map((group) => {
    const totalInGroup = groupTotals.get(group.key) || group.items.length;
    const countLabel = group.items.length < totalInGroup
      ? `${group.items.length}/${totalInGroup} tệp`
      : `${group.items.length} tệp`;
    const groupHasConflict = group.items.some((item) => item.status === 'CONFLICT');
    return `
    <section class="panel plan-group" data-group data-group-key="${esc(group.key)}">
      <header class="plan-group-head">
        <div class="group-title">
          <span class="folder-icon ${group.reviewOnly ? 'warn' : (groupHasConflict ? 'danger' : '')}" aria-hidden="true">${group.reviewOnly ? ICONS.warn : ICONS.folder}</span>
          <strong>${esc(group.label)}${group.reviewOnly ? '' : '/'}</strong>
          <span class="muted" data-group-count>${countLabel}</span>
        </div>
        <span class="tag">${group.reviewOnly ? 'Không di chuyển' : 'Album'}</span>
      </header>
      <div class="plan-rows">
        ${group.items.map((item) => {
          const status = ORGANIZE_STATUS[item.status] || { label: item.status, tone: 'muted' };
          const editing = state.editPath === item.original_path;
          const unchanged = item.dest_path === item.original_path;
          const rec = state.recognition || {};
          const canRecognize = item.status === 'REVIEW';
          const rowBlocked = Boolean(
            state.organizeApplying || state.organizeQualityBusy || state.organizeResolving ||
            organizeBatchRunning() || (state.organizeRecognizingPath && state.organizeRecognizingPath !== item.original_path)
          );
          const recDisabled = rec.enabled === false || rec.fpcalc_available === false || rowBlocked;
          const recognizing = state.organizeRecognizingPath === item.original_path;
          const recActive = Boolean(state.organizeRecognition && state.organizeRecognition.path === item.original_path);
          const recLabel = recognizing ? '<span class="spinner" aria-hidden="true"></span>Đang nhận diện…'
            : recActive ? 'Nhận diện lại' : 'Nhận diện Chromaprint';
          const conflictGroup = item.status === 'CONFLICT' && item.dest_path ? conflictMap.get(item.dest_path) : null;
          let conflictHtml = '';
          if (conflictGroup && !renderedConflictDests.has(conflictGroup.dest_path)) {
            renderedConflictDests.add(conflictGroup.dest_path);
            conflictHtml = organizeConflictPanelHtml(conflictGroup);
          }
          const title = item.title || item.filename || item.original_path.split('/').pop() || 'Tệp';
          const metaBits = [item.artist || 'Chưa rõ nghệ sĩ'];
          if (item.album) metaBits.push(item.album);
          if (item.track) metaBits.push(`#${item.track}`);
          return `<div class="plan-row" data-status="${esc(item.status)}" data-row-id="${esc(item.original_path)}">
            <span class="status-icon tone-${status.tone}" aria-hidden="true">${statusIcon(item.status)}</span>
            <div class="plan-row-main">
              <div class="plan-title">
                <button class="link-btn strong" type="button" data-action="open-track" data-open-track="${esc(item.original_path)}" data-track-path="${esc(item.original_path)}">${esc(title)}</button>
                <span class="muted">${esc(metaBits.join(' · '))}</span>
                <span class="badge tone-${status.tone}">${esc(status.label)}</span>
              </div>
              <div class="path-diff${unchanged ? ' unchanged' : ''}">
                ${unchanged
                  ? `<span class="path-new">${formatDestPathHtml(item.dest_path || item.original_path)}</span><span class="muted">đã đúng vị trí</span>`
                  : `<span class="path-old">${esc(item.original_path)}</span><span class="diff-arrow" aria-hidden="true">→</span><span class="path-new">${item.dest_path ? formatDestPathHtml(item.dest_path) : '<span class="muted">giữ nguyên ngoài cấu trúc album</span>'}</span>`}
              </div>
              <div class="row-between">
                <span class="field-help">${esc(item.reason || '')}</span>
                <div class="row">
                  ${canRecognize ? `<button type="button" class="btn small" data-action="organize-recognize" data-path="${esc(item.original_path)}" ${recognizing || recDisabled ? 'disabled' : ''} title="${recDisabled ? 'Nhận diện đang tắt, thiếu fpcalc hoặc đang xử lý thao tác khác' : 'Nhận diện bằng vân tay Chromaprint'}">${recLabel}</button>` : ''}
                  ${editing ? `<div class="inline-edit">
                    <input id="organize-edit-input" class="input" type="text" value="${esc(state.editValue)}" aria-label="Tên file mới cho ${esc(title)}">
                    <button type="button" class="btn small primary" data-action="organize-save-edit" data-path="${esc(item.original_path)}" ${rowBlocked ? 'disabled' : ''}>Lưu tên</button>
                    <button type="button" class="btn small" data-action="organize-cancel-edit">Hủy</button>
                  </div>` : item.dest_path && item.status !== 'REVIEW' ? `<button type="button" class="btn small ghost" data-action="organize-edit" data-path="${esc(item.original_path)}" data-dest="${esc(item.dest_path)}" ${rowBlocked ? 'disabled' : ''}>Sửa tên</button>` : ''}
                </div>
              </div>
              ${conflictHtml}
              ${organizeRecognitionPanel(item)}
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>`;
  }).join('');
  const moreHtml = hiddenCount > 0 ? `<div class="row lazy-more" data-lazy-more>
    <button type="button" class="btn small" data-action="organize-show-more">Hiển thị thêm ${Math.min(LAZY_PAGE_SIZE.organize, hiddenCount)} tệp</button>
    <span class="muted">Đang hiển thị ${items.length}/${allItems.length} tệp</span>
  </div>` : '';
  container.innerHTML = `${groupsHtml}${moreHtml}`;
  observeLazyMore();
}

/* --------------------------------------------------------------------------
 * Settings view
 * ------------------------------------------------------------------------ */
function ensureSettingsDraft() {
  if (!state.settingsDraft) {
    const cfg = state.navidrome || {};
    state.settingsDraft = { server_url: cfg.server_url || '', username: cfg.username || '' };
  }
  return state.settingsDraft;
}

function renderSettingsView() {
  const st = state.status || {};
  const cfg = state.navidrome || {};
  const draft = ensureSettingsDraft();
  const stats = st.stats || {};
  const test = state.navidromeTest;
  const playlists = state.playlists;
  const rec = state.recognition;
  const recIndex = rec && rec.index ? rec.index : {};
  const recMsg = state.recognitionMessage;
  const recEnabled = rec ? rec.enabled !== false : true;
  const fpcalcOk = rec ? rec.fpcalc_available !== false : false;
  const recStatusTone = !rec ? 'muted' : !fpcalcOk ? 'warn' : !recEnabled ? 'muted' : 'ok';
  const recStatusLabel = !rec ? 'Đang tải…' : !fpcalcOk ? 'Thiếu fpcalc' : !recEnabled ? 'Đang tắt' : 'Sẵn sàng';
  const indexRunning = Boolean(recIndex.running);
  const indexPct = recIndex.total ? Math.min(100, Math.round(((Number(recIndex.processed) || 0) / recIndex.total) * 100)) : 0;
  $('#view').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Cài đặt</h1>
        <p class="page-sub">Cấu hình kho nhạc, Navidrome, nhận diện Chromaprint, smart playlist và sao lưu tag.</p>
      </div>
    </div>
    <div class="settings-grid">
      <div class="settings-column">
        <section class="card" aria-labelledby="vault-settings-title">
          <div class="section-head">
            <h2 id="vault-settings-title">Kho nhạc</h2>
            <button type="button" class="wt-button wt-small" data-action="refresh-status">Làm mới</button>
          </div>
          ${st.root_exists === false ? '<div class="notice danger"><span>Không tìm thấy thư mục kho nhạc. Kiểm tra biến môi trường HIRES_VAULT_DIR.</span></div>' : ''}
          <dl class="kv-grid">
            <div class="kv"><dt>Thư mục nhạc</dt><dd class="mono">${esc(st.root_directory || '—')}</dd></div>
            <div class="kv"><dt>Thư mục cache</dt><dd class="mono">${esc(st.cache_directory || '—')}</dd></div>
            <div class="kv"><dt>Thư viện</dt><dd>${stats.total_albums ?? '—'} album · ${stats.total_tracks ?? '—'} bài · ${fmtBytes(stats.total_bytes || 0)}</dd></div>
            <div class="kv"><dt>Phiên bản</dt><dd>${esc(st.version || '—')}</dd></div>
          </dl>
          <div class="row">
            <button type="button" class="wt-button" data-action="toggle-theme">Chuyển giao diện sáng/tối</button>
          </div>
        </section>

        <section class="card" aria-labelledby="navidrome-settings-title">
          <div class="section-head">
            <h2 id="navidrome-settings-title">Navidrome / Subsonic</h2>
            <span class="badge tone-${cfg.configured ? 'ok' : 'muted'}">${cfg.configured ? 'Đã cấu hình' : 'Chưa cấu hình'}</span>
          </div>
          <p class="wt-description">Dùng chung thư mục nhạc với Navidrome (hoặc máy chủ Subsonic tương thích). Sau khi sắp xếp hoặc ghi tag, ứng dụng yêu cầu Navidrome quét lại thư viện.</p>
          <form id="navidrome-form" class="stack" autocomplete="off">
            <div class="field-row">
              <label class="field"><span>URL máy chủ</span>
                <input id="settings-server-url" type="url" value="${esc(draft.server_url)}" placeholder="http://navidrome:4533" required>
              </label>
              <label class="field"><span>Tài khoản</span>
                <input id="settings-username" type="text" value="${esc(draft.username)}" placeholder="Tên đăng nhập" autocomplete="username">
              </label>
              <label class="field"><span>Mật khẩu</span>
                <input id="settings-password" type="password" value="${esc(state.settingsPassword || '')}" placeholder="${cfg.password_saved ? 'Đã lưu — để trống để giữ' : 'Mật khẩu'}" autocomplete="current-password">
              </label>
            </div>
            ${state.settingsMessage ? `<div class="notice ${state.settingsMessage.tone || 'info'}"><span>${esc(state.settingsMessage.text || state.settingsMessage)}</span></div>` : ''}
            ${test ? `<div class="notice ${test.success ? 'success' : 'danger'}"><span>${esc(test.message || (test.success ? 'Kết nối thành công' : 'Kết nối thất bại'))}</span></div>` : ''}
            <div class="form-actions row">
              <button type="button" class="wt-button wt-primary" data-action="navidrome-save">Lưu kết nối</button>
              <button type="button" class="wt-button" data-action="navidrome-test">Kiểm tra kết nối</button>
              <button type="button" class="wt-button" data-action="navidrome-scan">Quét thư viện</button>
              <button type="button" class="wt-button" data-action="navidrome-scan-status">Trạng thái quét</button>
            </div>
            <div class="row-between">
              <label class="row"><input id="settings-full-scan" type="checkbox"> <span class="wt-meta">Quét đầy đủ khi yêu cầu Navidrome quét</span></label>
              <button type="button" class="wt-button wt-small" data-action="navidrome-disconnect" ${cfg.configured ? '' : 'disabled'}>Ngắt kết nối</button>
            </div>
          </form>
        </section>

        <section class="card" aria-labelledby="tags-settings-title">
          <div class="section-head">
            <h2 id="tags-settings-title">Ghi tag &amp; hoàn tác</h2>
          </div>
          <p class="wt-description">Ứng dụng sao lưu tag gốc vào SQLite trước khi ghi nhãn chất lượng hoặc ReplayGain. Nút dưới đây khôi phục metadata gốc cho toàn bộ tệp đã ghi tag.</p>
          <div class="row">
            <button type="button" class="wt-button" data-action="rollback-all-tags">Khôi phục toàn bộ tag đã lưu</button>
          </div>
        </section>
      </div>

      <div class="settings-column">
        <section class="card" aria-labelledby="recognition-settings-title">
          <div class="section-head">
            <h2 id="recognition-settings-title">Tính năng &amp; nhận diện</h2>
            <span class="badge tone-${recStatusTone}">${recStatusLabel}</span>
          </div>
          <p class="wt-description">Chromaprint được bật sẵn: tự lập chỉ mục thư viện, tự nhận diện khi mở bài thiếu metadata và có nút nhận diện ngay trong Sắp xếp. Khi bật AcoustID, chỉ vân tay và thời lượng được gửi đi — không gửi nội dung âm thanh.</p>
          ${rec && !rec.fpcalc_available ? '<div class="notice danger"><span>Chưa tìm thấy fpcalc (Chromaprint) trên máy chạy. Bản Docker/Windows đã có sẵn; bản source cần cài Chromaprint (ví dụ gói <span class="mono">chromaprint</span> trên NixOS hoặc <span class="mono">libchromaprint-tools</span> trên Debian/Ubuntu).</span></div>' : ''}
          <div class="toggle-list" role="group" aria-label="Cài đặt nhận diện Chromaprint">
            <label class="toggle-row" for="rec-enabled">
              <span class="toggle-copy"><strong>Bật nhận diện bài hát (Chromaprint)</strong><span class="wt-meta">Dùng trong Sửa metadata và trực tiếp trong view Sắp xếp.</span></span>
              <input id="rec-enabled" class="toggle-switch" type="checkbox" role="switch" ${recEnabled ? 'checked' : ''} ${!rec ? 'disabled' : ''}>
            </label>
            <label class="toggle-row" for="rec-auto-index">
              <span class="toggle-copy"><strong>Tự động lập chỉ mục thư viện</strong><span class="wt-meta">Chạy nền khi khởi động và cập nhật tăng dần, không cần bấm thủ công.</span></span>
              <input id="rec-auto-index" class="toggle-switch" type="checkbox" role="switch" ${rec && rec.auto_index ? 'checked' : ''} ${!rec || !recEnabled ? 'disabled' : ''}>
            </label>
            <label class="toggle-row" for="rec-auto-recognize">
              <span class="toggle-copy"><strong>Tự động nhận diện khi thiếu metadata</strong><span class="wt-meta">Tự chạy khi mở Sửa metadata của bài thiếu tên hoặc nghệ sĩ.</span></span>
              <input id="rec-auto-recognize" class="toggle-switch" type="checkbox" role="switch" ${rec && rec.auto_recognize ? 'checked' : ''} ${!rec || !recEnabled ? 'disabled' : ''}>
            </label>
            <label class="toggle-row" for="rec-online">
              <span class="toggle-copy"><strong>Tra AcoustID trực tuyến</strong><span class="wt-meta">Chỉ gọi khi không khớp mạnh trong thư viện. ${rec && rec.online_configured ? 'Đã có client key.' : 'Chưa có client key — vẫn dùng chỉ mục nội bộ bình thường.'}</span></span>
              <input id="rec-online" class="toggle-switch" type="checkbox" role="switch" ${rec && rec.online_lookup ? 'checked' : ''} ${!rec || !recEnabled ? 'disabled' : ''}>
            </label>
          </div>
          ${recIndex.error ? `<div class="notice danger"><span>${esc(recIndex.error)}</span></div>` : ''}
          ${recMsg ? `<div class="notice ${recMsg.tone || 'info'}"><span>${esc(recMsg.text || recMsg)}</span></div>` : ''}
          <div class="recognition-summary">
            <div class="row-between">
              <span class="wt-meta">Chỉ mục: ${rec ? `${rec.indexed_count || 0} bài${indexRunning ? ` · đang lập chỉ mục ${recIndex.processed || 0}/${recIndex.total || 0}` : ''}` : 'Đang tải…'}</span>
              <div class="row">
                <button type="button" class="wt-button wt-small" data-action="recognition-index" ${!rec || !fpcalcOk || !recEnabled || indexRunning ? 'disabled' : ''}>
                  ${indexRunning ? '<span class="wt-spinner" aria-hidden="true"></span>Đang lập chỉ mục…' : (rec && rec.indexed_count ? 'Cập nhật chỉ mục' : 'Lập chỉ mục thư viện')}
                </button>
                <button type="button" class="wt-button wt-small" data-action="refresh-recognition">Làm mới</button>
              </div>
            </div>
            ${indexRunning ? `<div class="progress" role="progressbar" aria-label="Tiến độ lập chỉ mục nhận diện" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${indexPct}"><span style="width:${indexPct}%"></span></div>` : ''}
            <span class="wt-meta">Lần lập chỉ mục gần nhất: ${esc(fmtDateTime(rec && rec.last_indexed_at))}</span>
            ${recIndex.cancelled && !indexRunning ? '<span class="wt-meta">Lần lập chỉ mục gần nhất đã dừng trước khi hoàn tất.</span>' : ''}
          </div>
          <details class="drawer-details">
            <summary>AcoustID client key (tùy chọn)</summary>
            <div class="drawer-details-body stack-sm">
              <label class="field"><span>Client key</span>
                <input id="settings-acoustid-key" type="text" value="${esc(state.recognitionKeyDraft || '')}" placeholder="${rec && rec.online_configured ? (rec.client_key_source === 'env' ? 'Đang dùng ACOUSTID_CLIENT_KEY từ môi trường' : 'Đã lưu — nhập key mới để thay') : 'Dán client key từ acoustid.org/new-application'}" autocomplete="off" spellcheck="false">
                <span class="field-help">Tạo key miễn phí tại <a href="https://acoustid.org/new-application" target="_blank" rel="noopener">acoustid.org/new-application</a>. Cũng có thể đặt biến môi trường <span class="mono">ACOUSTID_CLIENT_KEY</span>.</span>
              </label>
              <div class="row">
                <button type="button" class="wt-button wt-small wt-primary" data-action="save-acoustid">Lưu key</button>
                <button type="button" class="wt-button wt-small" data-action="clear-acoustid" ${rec && rec.client_key_saved ? '' : 'disabled'}>Xóa key đã lưu</button>
              </div>
            </div>
          </details>
        </section>

        <section class="card" aria-labelledby="playlists-settings-title">
          <div class="section-head">
            <h2 id="playlists-settings-title">Smart Playlist</h2>
            <button type="button" class="wt-button wt-small" data-action="refresh-playlists">Làm mới</button>
          </div>
          <p class="wt-description">Tạo tệp .nsp trong thư mục nhạc để Navidrome lọc theo chất lượng đã ghi tag. Đây chỉ là bộ lọc theo tag, không xác minh nguồn master.</p>
          ${state.playlistsError ? `<div class="notice danger row-between"><span>${esc(state.playlistsError)}</span><button type="button" class="wt-button wt-small" data-action="refresh-playlists">Thử lại</button></div>` : ''}
          ${playlists === null ? (state.playlistsError
            ? '<div class="empty-state"><p>Không tải được danh sách smart playlist.</p></div>'
            : '<div class="empty-state"><span class="wt-spinner" aria-hidden="true"></span><p>Đang tải danh sách playlist…</p></div>')
            : !playlists.length ? '<div class="empty-state"><p>Chưa có mẫu smart playlist.</p></div>'
              : `<div class="playlist-list">${playlists.map((pl) => `
                  <div class="playlist-row">
                    <div><strong>${esc(pl.name)}</strong><p>${esc(pl.description || '')} · <span class="mono">${esc(pl.filename)}</span></p></div>
                    <button type="button" class="wt-button wt-small" data-action="install-playlist" data-file="${esc(pl.filename)}" ${pl.installed ? 'disabled' : ''}>${pl.installed ? 'Đã cài' : 'Cài đặt'}</button>
                  </div>`).join('')}</div>`}
        </section>
      </div>
    </div>`;
}

/* --------------------------------------------------------------------------
 * Persistent music player
 * ------------------------------------------------------------------------ */
function streamUrl(path) {
  return `/api/stream?filepath=${encodeURIComponent(path || '')}`;
}

function spectrogramUrl(path, channel = 'all') {
  const params = new URLSearchParams({ filepath: path || '' });
  if (channel && channel !== 'all') params.set('channel', channel);
  return `/api/spectrogram?${params.toString()}`;
}

function waveformSvg(track, peaks = null) {
  const seed = hashString(track && (track.path || track.title) || 'track');
  const bars = [];
  const count = 110;
  const source = Array.isArray(peaks) && peaks.length ? peaks : null;
  for (let i = 0; i < count; i += 1) {
    let value;
    if (source) {
      const idx = Math.min(source.length - 1, Math.floor(i * source.length / count));
      value = Math.max(0, Math.min(1, Number(source[idx]) || 0));
    } else {
      value = Math.abs(Math.sin(i * 0.27 + seed) * Math.cos(i * 0.08 + seed / 7)) * 0.68
        + Math.abs(Math.sin(i * 0.63 + seed * 0.31)) * 0.32;
    }
    const height = source ? Math.max(3, Math.round(value * 46) + 2) : Math.max(4, Math.round(value * 46) + 3);
    const y = (56 - height) / 2;
    bars.push(`<rect x="${i * 6 + 1}" y="${y.toFixed(1)}" width="4" height="${height}" rx="2"></rect>`);
  }
  const path = bars.join('');
  return `<svg class="waveform" id="waveform" viewBox="0 0 660 56" preserveAspectRatio="none" role="img" aria-label="Waveform xem trước, bấm để tua">
    <defs><clipPath id="wave-clip"><rect id="wave-clip-rect" x="0" y="0" width="0" height="56"></rect></clipPath></defs>
    <g fill="var(--faint)" opacity="0.32">${path}</g>
    <g fill="var(--accent)" clip-path="url(#wave-clip)">${path}</g>
  </svg>`;
}

function newQueueId() {
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function currentQueueRecord() {
  const p = state.player;
  return (p.queues || []).find((queue) => queue.id === p.activeQueueId) || null;
}

function syncActiveQueuePosition(touch = false) {
  const p = state.player;
  const record = currentQueueRecord();
  if (!record) return;
  record.index = Math.max(0, Number(p.index) || 0);
  record.currentTime = Math.max(0, Number(p.currentTime) || 0);
  if (touch) record.updatedAt = Date.now();
}

function trimQueueList(keepId = null) {
  const p = state.player;
  while (p.queues.length > MAX_QUEUES) {
    let removeIndex = -1;
    for (let i = p.queues.length - 1; i >= 0; i -= 1) {
      if (p.queues[i].id !== keepId) {
        removeIndex = i;
        break;
      }
    }
    if (removeIndex === -1) break;
    p.queues.splice(removeIndex, 1);
  }
}

function persistPlayerState(immediate = false) {
  if (!immediate) {
    if (playerPersistTimer) return;
    playerPersistTimer = setTimeout(() => {
      playerPersistTimer = null;
      persistPlayerState(true);
    }, 600);
    return;
  }
  try {
    syncActiveQueuePosition();
    const p = state.player;
    const payload = {
      activeQueueId: p.activeQueueId,
      shuffle: Boolean(p.shuffle),
      repeat: p.repeat,
      volume: Number(p.volume) || 80,
      queues: (p.queues || []).slice(0, MAX_QUEUES).map((queue) => ({
        id: queue.id,
        key: queue.key || null,
        name: queue.name || 'Hàng đợi',
        paths: Array.isArray(queue.paths) ? queue.paths : [],
        index: Math.max(0, Number(queue.index) || 0),
        currentTime: Math.round((Number(queue.currentTime) || 0) * 10) / 10,
        updatedAt: Number(queue.updatedAt) || Date.now(),
      })),
    };
    localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {}
}

function schedulePlayerPersist() {
  persistPlayerState(false);
}

function updateQueueButtons() {
  const p = state.player;
  const count = (p.queues || []).length;
  const label = count ? `Hàng đợi (${count})` : 'Hàng đợi';
  ['#queue-button', '#player-queue-btn'].forEach((selector) => {
    const button = $(selector);
    if (!button) return;
    button.setAttribute('aria-label', label);
    button.title = label;
  });
}

function renderQueuePanelIfOpen() {
  const panel = $('#panel-queue');
  if (panel && panel.classList.contains('open')) renderQueuePanel();
}

function restorePlayerState() {
  const p = state.player;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(PLAYER_STORAGE_KEY) || 'null');
  } catch (e) {
    saved = null;
  }
  if (!saved || !Array.isArray(saved.queues)) return;
  p.queues = saved.queues.slice(0, MAX_QUEUES).map((raw) => ({
    id: String(raw.id || newQueueId()),
    key: raw.key ? String(raw.key) : null,
    name: String(raw.name || 'Hàng đợi'),
    paths: Array.isArray(raw.paths) ? raw.paths.map(String).filter((path) => state.trackMap.has(path)) : [],
    index: Math.max(0, Number(raw.index) || 0),
    currentTime: Math.max(0, Number(raw.currentTime) || 0),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  })).filter((queue) => queue.paths.length)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_QUEUES);
  if (Number.isFinite(Number(saved.volume))) {
    p.volume = Math.max(0, Math.min(100, Number(saved.volume)));
    if (p.audio) p.audio.volume = p.volume / 100;
  }
  p.shuffle = Boolean(saved.shuffle);
  p.repeat = ['off', 'all', 'one'].includes(saved.repeat) ? saved.repeat : 'off';
  const active = p.queues.find((queue) => queue.id === saved.activeQueueId) || p.queues[0] || null;
  if (!active) {
    p.activeQueueId = null;
    updateQueueButtons();
    return;
  }
  p.activeQueueId = active.id;
  active.index = Math.max(0, Math.min(active.paths.length - 1, active.index));
  const tracks = active.paths.map((path) => state.trackMap.get(path)).filter(Boolean);
  p.queue = tracks;
  p.index = Math.min(active.index, Math.max(0, tracks.length - 1));
  p.track = tracks[p.index] || null;
  p.currentTime = Math.min(Number(active.currentTime) || 0, trackDurationSeconds(p.track));
  p.duration = trackDurationSeconds(p.track);
  p.playing = false;
  p.pendingSeek = p.currentTime > 0 ? p.currentTime : null;
  if (p.audio && p.track) {
    p.audio.pause();
    p.audio.src = streamUrl(p.track.path);
    p.audio.volume = Math.max(0, Math.min(1, (Number(p.volume) || 0) / 100));
  }
  updatePlayerUI();
  updatePlayIndicators();
  updateWaveUI();
  updateQueueButtons();
}

function stopPlayer() {
  const p = state.player;
  p.playing = false;
  p.loadToken = {};
  p.pendingSeek = null;
  if (p.audio) {
    try { p.audio.pause(); } catch (e) {}
    try { p.audio.removeAttribute('src'); } catch (e) {}
  }
  p.track = null;
  p.queue = [];
  p.index = -1;
  p.currentTime = 0;
  p.duration = 0;
  p.activeQueueId = null;
  updatePlayerUI();
  updatePlayIndicators();
  updateWaveUI();
  schedulePlayerPersist();
  renderQueuePanelIfOpen();
}

function playQueueRecord(record, indexOverride = null, autoplay = true, startTimeOverride = null) {
  const p = state.player;
  if (!record) return false;
  const entries = record.paths.map((path, index) => ({ path, index, track: state.trackMap.get(path) }))
    .filter((entry) => entry.track);
  if (!entries.length) {
    toast('Hàng đợi không còn tệp nào trong thư viện.', 'warn');
    return false;
  }
  const wantedIndex = indexOverride != null ? Number(indexOverride) : Number(record.index) || 0;
  let target = entries.find((entry) => entry.index === wantedIndex);
  if (!target) target = entries[Math.min(entries.length - 1, Math.max(0, wantedIndex))] || entries[0];
  record.paths = entries.map((entry) => entry.path);
  const tracks = entries.map((entry) => entry.track);
  const targetIndex = entries.indexOf(target);
  const startTime = startTimeOverride != null
    ? Math.max(0, Number(startTimeOverride) || 0)
    : (indexOverride == null ? Math.max(0, Number(record.currentTime) || 0) : 0);
  record.index = targetIndex;
  record.currentTime = startTime;
  playerStart(tracks, targetIndex, {
    queueId: record.id,
    queueName: record.name,
    autoplay,
    startTime,
  });
  return true;
}

function initPlayer() {
  if (state.player.audio) return;
  const audio = new Audio();
  audio.preload = 'none';
  audio.volume = Math.max(0, Math.min(1, (Number(state.player.volume) || 0) / 100));
  state.player.audio = audio;
  audio.addEventListener('timeupdate', () => {
    const p = state.player;
    if (p.audio !== audio || !p.track || p.pendingSeek != null) return;
    p.currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    if (Number.isFinite(audio.duration) && audio.duration > 0) p.duration = audio.duration;
    syncActiveQueuePosition();
    schedulePlayerPersist();
    updatePlayerUI();
    updateWaveUI();
  });
  audio.addEventListener('loadedmetadata', () => {
    const p = state.player;
    if (p.audio !== audio || !p.track) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) p.duration = audio.duration;
    if (p.pendingSeek != null) {
      const target = Math.max(0, p.pendingSeek);
      p.pendingSeek = null;
      try { audio.currentTime = target; } catch (e) {}
      p.currentTime = target;
    }
    syncActiveQueuePosition();
    schedulePlayerPersist();
    updatePlayerUI();
    updateWaveUI();
  });
  audio.addEventListener('play', () => {
    const p = state.player;
    if (p.audio !== audio || !p.track) return;
    p.playing = true;
    updatePlayerUI();
    updatePlayIndicators();
    updateWaveUI();
    updateQueueButtons();
    renderQueuePanelIfOpen();
    schedulePlayerPersist();
  });
  audio.addEventListener('ended', () => {
    const p = state.player;
    if (p.audio !== audio || !p.track) return;
    if (p.repeat === 'one') {
      p.currentTime = 0;
      try { audio.currentTime = 0; } catch (e) {}
      const promise = audio.play();
      if (promise && promise.catch) promise.catch(() => {});
      syncActiveQueuePosition();
      schedulePlayerPersist();
      updatePlayerUI();
      updateWaveUI();
      return;
    }
    playerNext(true);
  });
  audio.addEventListener('error', () => {
    const p = state.player;
    if (p.audio !== audio || !p.track) return;
    p.playing = false;
    p.pendingSeek = null;
    updatePlayerUI();
    updatePlayIndicators();
    updateWaveUI();
  });
}

function playerDuration() {
  const p = state.player;
  const audio = p.audio;
  if (audio && Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration;
  if (Number.isFinite(p.duration) && p.duration > 0) return p.duration;
  return trackDurationSeconds(p.track);
}

function playerProgress() {
  const p = state.player;
  const duration = playerDuration();
  if (!duration) return 0;
  return Math.max(0, Math.min(1, (Number(p.currentTime) || 0) / duration));
}

function updatePlayerUI() {
  const p = state.player;
  const bar = $('#player-bar');
  if (!bar) return;
  if (!p.track) {
    bar.hidden = true;
    document.body.classList.remove('player-open');
    updateQueueButtons();
    return;
  }
  bar.hidden = false;
  document.body.classList.add('player-open');
  const cover = $('#player-cover');
  if (cover) {
    cover.className = `cover tiny ${artClass(p.track.path || p.track.title)}`;
    cover.innerHTML = coverInner(trackCoverPath(p.track), initials(p.track.title || p.track.filename), '♪');
  }
  const title = $('#player-title');
  if (title) title.textContent = p.track.title || p.track.filename || '—';
  const sub = $('#player-sub');
  if (sub) sub.textContent = `${trackArtistName(p.track)}${p.track.album ? ` · ${p.track.album}` : ''}`;
  const playBtn = $('#player-play-btn');
  if (playBtn) {
    playBtn.innerHTML = p.playing ? ICONS.pause : ICONS.play;
    playBtn.setAttribute('aria-label', p.playing ? 'Tạm dừng' : 'Phát');
    playBtn.title = p.playing ? 'Tạm dừng' : 'Phát';
  }
  const total = playerDuration();
  const current = Math.max(0, Number(p.currentTime) || 0);
  const ratio = playerProgress();
  const curEl = $('#player-current-time');
  const totalEl = $('#player-total-time');
  if (curEl) curEl.textContent = fmtDuration(current > 0 ? current : 0).replace(/^—$/, '0:00');
  if (totalEl) totalEl.textContent = fmtDuration(total > 0 ? total : 0).replace(/^—$/, '0:00');
  const fill = $('#player-progress-fill');
  if (fill) fill.style.width = `${(ratio * 100).toFixed(1)}%`;
  const prog = $('#player-progress');
  if (prog) {
    const pct = Math.round(ratio * 100);
    prog.setAttribute('aria-valuenow', String(pct));
    prog.setAttribute('aria-valuetext', `${fmtDuration(current)} / ${fmtDuration(total)}`);
  }
  const shuffleBtn = $('#player-shuffle-btn');
  if (shuffleBtn) {
    shuffleBtn.classList.toggle('active', Boolean(p.shuffle));
    shuffleBtn.setAttribute('aria-pressed', String(Boolean(p.shuffle)));
    shuffleBtn.title = p.shuffle ? 'Trộn bài: bật' : 'Trộn bài: tắt';
    shuffleBtn.setAttribute('aria-label', p.shuffle ? 'Trộn bài: bật' : 'Trộn bài: tắt');
  }
  const repeatBtn = $('#player-repeat-btn');
  if (repeatBtn) {
    repeatBtn.classList.toggle('active', p.repeat !== 'off');
    repeatBtn.dataset.repeat = p.repeat;
    repeatBtn.setAttribute('aria-pressed', String(p.repeat !== 'off'));
    const label = p.repeat === 'one' ? 'Lặp lại một bài' : p.repeat === 'all' ? 'Lặp lại tất cả' : 'Lặp lại: tắt';
    repeatBtn.title = label;
    repeatBtn.setAttribute('aria-label', label);
  }
  const volume = $('#player-volume');
  if (volume && document.activeElement !== volume) volume.value = String(p.volume ?? 80);
  updateQueueButtons();
}

function updatePlayIndicators() {
  const p = state.player;
  const currentPath = p.track ? p.track.path : '';
  const setRow = (row, playBtn, active, playing, title) => {
    row.classList.toggle('is-current', active);
    row.classList.toggle('is-playing', active && playing);
    if (playBtn) {
      playBtn.innerHTML = active && playing ? ICONS.pause : ICONS.play;
      playBtn.setAttribute('aria-label', `${active && playing ? 'Tạm dừng' : 'Phát'} ${title || ''}`.trim());
    }
  };
  $$('[data-play-album]').forEach((btn) => {
    const album = albumById(btn.dataset.playAlbum);
    if (!album) return;
    const inAlbum = Boolean(currentPath && (album.track_paths || []).includes(currentPath));
    const playing = inAlbum && p.playing;
    const icon = playing ? ICONS.pause : ICONS.play;
    if (btn.classList.contains('play-fab')) {
      btn.innerHTML = icon;
      btn.setAttribute('aria-label', `${playing ? 'Tạm dừng' : 'Phát'} album ${album.album}`);
      btn.title = playing ? 'Tạm dừng' : 'Phát album';
    } else {
      btn.innerHTML = `${icon}<span>${playing ? 'Tạm dừng' : 'Phát album'}</span>`;
      btn.setAttribute('aria-label', `${playing ? 'Tạm dừng' : 'Phát'} album ${album.album}`);
    }
    btn.classList.toggle('is-playing', playing);
  });
  $$('[data-play-artist]').forEach((btn) => {
    const artist = artistById(btn.dataset.playArtist);
    if (!artist) return;
    const inArtist = Boolean(currentPath && artist.tracks.some((track) => track.path === currentPath));
    const playing = inArtist && p.playing;
    const icon = playing ? ICONS.pause : ICONS.play;
    if (btn.classList.contains('play-fab')) {
      btn.innerHTML = icon;
      btn.setAttribute('aria-label', `${playing ? 'Tạm dừng' : 'Phát'} nhạc của ${artist.name}`);
      btn.title = playing ? 'Tạm dừng' : 'Phát tất cả';
    } else {
      btn.innerHTML = `${icon}<span>${playing ? 'Tạm dừng' : 'Phát tất cả'}</span>`;
      btn.setAttribute('aria-label', `${playing ? 'Tạm dừng' : 'Phát'} nhạc của ${artist.name}`);
    }
    btn.classList.toggle('is-playing', playing);
  });
  $$('[data-play-album-track]').forEach((row) => {
    const [albumId, indexRaw] = String(row.dataset.playAlbumTrack || '').split(':');
    const album = albumById(albumId);
    const track = album ? albumTracks(album)[Number(indexRaw)] : null;
    const active = Boolean(currentPath && track && track.path === currentPath);
    setRow(row, row.querySelector('.row-play-btn'), active, p.playing, track ? track.title : '');
  });
  $$('[data-play-artist-track]').forEach((row) => {
    const [artistId, indexRaw] = String(row.dataset.playArtistTrack || '').split(':');
    const artist = artistById(artistId);
    const track = artist ? artist.tracks[Number(indexRaw)] : null;
    const active = Boolean(currentPath && track && track.path === currentPath);
    setRow(row, row.querySelector('.row-play-btn'), active, p.playing, track ? track.title : '');
  });
  $$('[data-play-folder]').forEach((btn) => {
    const folderPath = btn.dataset.playFolder || '';
    const tracks = folderTracks(folderPath);
    const inFolder = Boolean(currentPath && tracks.some((track) => track.path === currentPath));
    const playing = inFolder && p.playing;
    const icon = playing ? ICONS.pause : ICONS.play;
    if (btn.classList.contains('play-fab')) {
      btn.innerHTML = icon;
      btn.setAttribute('aria-label', `${playing ? 'Tạm dừng' : 'Phát'} thư mục ${folderDisplayName(folderPath)}`);
      btn.title = playing ? 'Tạm dừng' : 'Phát thư mục';
    } else {
      btn.innerHTML = `${icon}<span>${playing ? 'Tạm dừng' : (tracks.length ? 'Phát thư mục' : 'Không có bài trực tiếp')}</span>`;
      btn.setAttribute('aria-label', `${playing ? 'Tạm dừng' : 'Phát'} thư mục ${folderDisplayName(folderPath)}`);
    }
    btn.classList.toggle('is-playing', playing);
  });
  $$('[data-play-folder-track]').forEach((row) => {
    const index = Number(row.dataset.playFolderTrack);
    const tracks = folderTracks(state.folderPath !== null && state.folderPath !== undefined ? state.folderPath : '');
    const track = tracks[index];
    const active = Boolean(currentPath && track && track.path === currentPath);
    setRow(row, row.querySelector('.row-play-btn'), active, p.playing, track ? track.title : '');
  });
  $$('[data-play-song]').forEach((row) => {
    const track = state.trackMap.get(row.dataset.playSong || '');
    const active = Boolean(currentPath && track && track.path === currentPath);
    setRow(row, row.querySelector('.row-play-btn'), active, p.playing, track ? track.title : '');
  });
}

function updateWaveUI() {
  if (!state.trackPath) return;
  const track = (state.trackDetail && state.trackDetail.track) || state.trackMap.get(state.trackPath);
  if (!track) return;
  const p = state.player;
  const isCurrent = Boolean(p.track && p.track.path === track.path);
  const ratio = isCurrent ? playerProgress() : 0;
  const clip = $('#wave-clip-rect');
  if (clip) clip.setAttribute('width', (ratio * 660).toFixed(1));
  const total = isCurrent ? playerDuration() : trackDurationSeconds(track);
  const current = isCurrent ? Math.max(0, Number(p.currentTime) || 0) : 0;
  const timeEl = $('#wave-time');
  if (timeEl) timeEl.textContent = `${fmtDuration(current).replace(/^—$/, '0:00')} / ${fmtDuration(total).replace(/^—$/, '0:00')}`;
  const btn = $('#track-inspector [data-action="play-toggle"]');
  if (btn) {
    const playing = isCurrent && p.playing;
    btn.innerHTML = playing ? ICONS.pause : ICONS.play;
    btn.setAttribute('aria-label', playing ? 'Tạm dừng phát' : 'Phát bài này');
    btn.title = playing ? 'Tạm dừng' : 'Phát';
  }
}

function queueForTrack(track) {
  if (!track) return { queue: [], index: -1, queueKey: null, queueName: 'Hàng đợi' };
  if (track.album_id) {
    const album = albumById(track.album_id);
    if (album) {
      const tracks = albumTracks(album);
      const index = tracks.findIndex((item) => item.path === track.path);
      if (index !== -1) {
        return { queue: tracks, index, queueKey: `album:${album.id}`, queueName: album.album || 'Album' };
      }
    }
  }
  const tracks = sortLibraryTracks((state.library && state.library.tracks) || []);
  const index = tracks.findIndex((item) => item.path === track.path);
  if (index !== -1) return { queue: tracks, index, queueKey: 'library:all', queueName: 'Thư viện' };
  return {
    queue: [track], index: 0,
    queueKey: `track:${track.path}`,
    queueName: track.title || track.filename || 'Bài hát',
  };
}

function playerStart(queue, index, options = {}) {
  const p = state.player;
  if (!queue || !queue.length) return;
  const safeIndex = Math.max(0, Math.min(queue.length - 1, Number(index) || 0));
  const track = queue[safeIndex];
  if (!track) return;
  let record = null;
  if (options.queueId) record = (p.queues || []).find((item) => item.id === options.queueId) || null;
  else if (options.queueKey) record = (p.queues || []).find((item) => item.key === options.queueKey) || null;
  else if (options.reuseActive) record = currentQueueRecord();
  if (!record) {
    record = {
      id: options.queueId || newQueueId(),
      key: options.queueKey || null,
      name: options.queueName || 'Hàng đợi',
      paths: [],
      index: 0,
      currentTime: 0,
      updatedAt: Date.now(),
    };
    p.queues = p.queues || [];
    p.queues.unshift(record);
    trimQueueList(record.id);
  } else {
    if (!options.reuseActive) {
      if (options.queueKey && !options.queueId) record.key = options.queueKey;
      if (options.queueName) record.name = options.queueName;
      p.queues = [record, ...p.queues.filter((item) => item.id !== record.id)];
    } else if (options.queueName) {
      record.name = options.queueName;
    }
  }
  const paths = queue.map((item) => item.path).filter(Boolean);
  record.paths = paths;
  record.index = safeIndex;
  const startTime = Math.max(0, Number(options.startTime) || 0);
  record.currentTime = startTime;
  record.updatedAt = Date.now();
  p.activeQueueId = record.id;
  p.queue = queue.slice();
  p.index = safeIndex;
  p.track = track;
  p.currentTime = startTime;
  p.duration = trackDurationSeconds(track);
  p.playing = options.autoplay !== false;
  const token = {};
  p.loadToken = token;
  p.pendingSeek = startTime > 0 ? startTime : null;
  const audio = p.audio;
  if (audio) {
    try { audio.pause(); } catch (e) {}
    audio.src = streamUrl(track.path);
    audio.volume = Math.max(0, Math.min(1, (Number(p.volume) || 0) / 100));
    if (!p.pendingSeek) {
      try { audio.currentTime = 0; } catch (e) {}
    }
    if (p.playing) {
      const promise = audio.play();
      if (promise && promise.catch) {
        promise.catch((err) => {
          if (p.loadToken !== token) return;
          if (err && err.name === 'AbortError') return;
          p.playing = false;
          updatePlayerUI();
          updatePlayIndicators();
          updateWaveUI();
          renderQueuePanelIfOpen();
          toast(`Không phát được “${track.title || track.filename}”: ${(err && (err.message || err.name)) || 'lỗi phát'}`, 'danger');
        });
      }
    }
  }
  updatePlayerUI();
  updatePlayIndicators();
  updateWaveUI();
  renderQueuePanelIfOpen();
  persistPlayerState(true);
}

function playerPause() {
  const p = state.player;
  p.playing = false;
  p.loadToken = {};
  if (p.audio) {
    try { p.audio.pause(); } catch (e) {}
  }
  syncActiveQueuePosition();
  updatePlayerUI();
  updatePlayIndicators();
  updateWaveUI();
  renderQueuePanelIfOpen();
  persistPlayerState(true);
}

function playerResume() {
  const p = state.player;
  if (!p.track) return;
  p.playing = true;
  const token = {};
  p.loadToken = token;
  const audio = p.audio;
  if (audio) {
    if (!audio.getAttribute('src')) audio.src = streamUrl(p.track.path);
    if (playerDuration() && (Number(p.currentTime) || 0) >= playerDuration() - 0.15) {
      p.currentTime = 0;
      p.pendingSeek = null;
      try { audio.currentTime = 0; } catch (e) {}
    }
    audio.volume = Math.max(0, Math.min(1, (Number(p.volume) || 0) / 100));
    const promise = audio.play();
    if (promise && promise.catch) {
      promise.catch((err) => {
        if (p.loadToken !== token) return;
        if (err && err.name === 'AbortError') return;
        p.playing = false;
        updatePlayerUI();
        updatePlayIndicators();
        updateWaveUI();
        renderQueuePanelIfOpen();
        toast(`Không phát được “${p.track ? (p.track.title || p.track.filename) : ''}”: ${(err && (err.message || err.name)) || 'lỗi phát'}`, 'danger');
      });
    }
  }
  syncActiveQueuePosition();
  updatePlayerUI();
  updatePlayIndicators();
  updateWaveUI();
  renderQueuePanelIfOpen();
  persistPlayerState(true);
}

function playerToggle() {
  const p = state.player;
  if (!p.track) return;
  if (p.playing) playerPause();
  else playerResume();
}

function playerNext(auto = false) {
  const p = state.player;
  if (!p.queue.length) return;
  const length = p.queue.length;
  let nextIndex = p.index;
  if (p.shuffle && length > 1) {
    let guard = 0;
    do { nextIndex = Math.floor(Math.random() * length); } while (nextIndex === p.index && guard++ < 20);
  } else {
    nextIndex = p.index + 1;
    if (nextIndex >= length) {
      if (p.repeat === 'all' || !auto) nextIndex = 0;
      else {
        p.playing = false;
        p.currentTime = playerDuration();
        if (p.audio) { try { p.audio.pause(); } catch (e) {} }
        syncActiveQueuePosition();
        updatePlayerUI();
        updatePlayIndicators();
        updateWaveUI();
        renderQueuePanelIfOpen();
        persistPlayerState(true);
        return;
      }
    }
  }
  playerStart(p.queue.slice(), nextIndex, { reuseActive: true });
}

function playerPrev() {
  const p = state.player;
  if (!p.queue.length) return;
  if ((Number(p.currentTime) || 0) > 5) {
    seekPlayer(0);
    return;
  }
  let prevIndex = p.index - 1;
  if (prevIndex < 0) prevIndex = p.queue.length - 1;
  playerStart(p.queue.slice(), prevIndex, { reuseActive: true });
}

function toggleShuffle() {
  const p = state.player;
  p.shuffle = !p.shuffle;
  updatePlayerUI();
  persistPlayerState(true);
}

function cycleRepeat() {
  const p = state.player;
  p.repeat = p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off';
  updatePlayerUI();
  persistPlayerState(true);
}

function seekPlayer(ratio) {
  const p = state.player;
  if (!p.track) return;
  const safe = Math.max(0, Math.min(1, Number(ratio) || 0));
  const duration = playerDuration();
  const target = duration * safe;
  p.currentTime = target;
  p.pendingSeek = null;
  if (p.audio) {
    if (p.audio.readyState >= 1) {
      const max = Number.isFinite(p.audio.duration) && p.audio.duration > 0 ? p.audio.duration : target;
      try { p.audio.currentTime = Math.max(0, Math.min(max, target)); } catch (e) {}
    } else {
      p.pendingSeek = target;
    }
  }
  syncActiveQueuePosition();
  updatePlayerUI();
  updateWaveUI();
  renderQueuePanelIfOpen();
  persistPlayerState(true);
}

function togglePlay() {
  if (!state.trackPath) return;
  const track = (state.trackDetail && state.trackDetail.track) || state.trackMap.get(state.trackPath);
  if (!track) return;
  const p = state.player;
  if (p.track && p.track.path === track.path) {
    playerToggle();
    return;
  }
  const { queue, index, queueKey, queueName } = queueForTrack(track);
  playerStart(queue, index, { queueKey, queueName });
}

function playAlbum(albumId) {
  const album = albumById(albumId);
  if (!album) return;
  const tracks = albumTracks(album);
  if (!tracks.length) return;
  const p = state.player;
  if (p.track && tracks.some((track) => track.path === p.track.path)) {
    playerToggle();
    return;
  }
  playerStart(tracks, 0, { queueKey: `album:${album.id}`, queueName: album.album || 'Album' });
}

function playAlbumTrack(albumId, index) {
  const album = albumById(albumId);
  if (!album) return;
  const tracks = albumTracks(album);
  const track = tracks[index];
  if (!track) return;
  const p = state.player;
  if (p.track && p.track.path === track.path) {
    playerToggle();
    return;
  }
  playerStart(tracks, index, { queueKey: `album:${album.id}`, queueName: album.album || 'Album' });
}

function playArtist(artistId) {
  const artist = artistById(artistId);
  if (!artist || !artist.tracks.length) return;
  const p = state.player;
  if (p.track && artist.tracks.some((track) => track.path === p.track.path)) {
    playerToggle();
    return;
  }
  playerStart(artist.tracks, 0, { queueKey: `artist:${artist.id}`, queueName: artist.name || 'Nghệ sĩ' });
}

function playArtistTrack(artistId, index) {
  const artist = artistById(artistId);
  if (!artist || !artist.tracks[index]) return;
  const track = artist.tracks[index];
  const p = state.player;
  if (p.track && p.track.path === track.path) {
    playerToggle();
    return;
  }
  playerStart(artist.tracks, index, { queueKey: `artist:${artist.id}`, queueName: artist.name || 'Nghệ sĩ' });
}

function playSongByPath(path) {
  const track = state.trackMap.get(path);
  if (!track) return;
  const p = state.player;
  if (p.track && p.track.path === track.path) {
    playerToggle();
    return;
  }
  const list = state.songListQueue || [];
  let queue = list;
  let index = list.findIndex((item) => item.path === track.path);
  let queueKey = 'songs:library';
  let queueName = 'Thư viện · Bài hát';
  if (index === -1) {
    const fallback = queueForTrack(track);
    queue = fallback.queue;
    index = fallback.index;
    queueKey = fallback.queueKey;
    queueName = fallback.queueName;
  }
  if (index !== -1) playerStart(queue, index, { queueKey, queueName });
}

function playFolder(folderPath) {
  const path = String(folderPath || '');
  const tracks = folderTracks(path);
  if (!tracks.length) return;
  const p = state.player;
  if (p.track && tracks.some((track) => track.path === p.track.path)) {
    playerToggle();
    return;
  }
  playerStart(tracks, 0, {
    queueKey: `folder:${path}`,
    queueName: folderDisplayName(path),
  });
}

function playFolderTrack(index) {
  const path = state.folderPath !== null && state.folderPath !== undefined ? String(state.folderPath) : '';
  const tracks = folderTracks(path);
  const track = tracks[index];
  if (!track) return;
  const p = state.player;
  if (p.track && p.track.path === track.path) {
    playerToggle();
    return;
  }
  playerStart(tracks, index, {
    queueKey: `folder:${path}`,
    queueName: folderDisplayName(path),
  });
}

/* --------------------------------------------------------------------------
 * Track drawer (universal sidebar tool)
 * ------------------------------------------------------------------------ */
function drawerHeadHtml(title, sub, extra = '', cover = '') {
  return `<div class="insp-head">
    ${cover}
    <div class="insp-title-wrap">
      <h2 id="inspector-title">${esc(title)}</h2>
      <span class="muted">${esc(sub)}</span>
    </div>
    <div class="row">
      ${extra}
      <button class="icon-btn insp-close" type="button" data-action="close-drawer" aria-label="Đóng chi tiết bài hát" title="Đóng">${ICONS.close}</button>
    </div>
  </div>`;
}

function resetMetadataEditorState() {
  state.metadataEditing = false;
  state.metadataLoading = false;
  state.metadataSaving = false;
  state.metadataData = null;
  state.metadataDraft = null;
  state.metadataError = null;
  state.metadataCandidates = null;
  state.metadataRecognizing = false;
  state.metadataRecognitionError = null;
  state.metadataRecognitionMeta = null;
  state.metadataAutoTried = false;
  state.metadataToken = null;
  state.metadataRecognizeToken = null;
}

function resetRenameState() {
  state.renameEditing = false;
  state.renameDraft = '';
  state.renameError = null;
  state.renameSaving = false;
}

function showInspectorPanel() {
  state.drawerOpen = true;
  const drawer = $('#track-inspector');
  if (drawer) {
    drawer.hidden = false;
    drawer.setAttribute('aria-hidden', 'false');
  }
  document.body.classList.add('inspector-open');
  updateSidebar();
}

function openDrawer() {
  showInspectorPanel();
  renderDrawer();
}

function toggleDrawer() {
  if (state.drawerOpen) closeDrawer();
  else openDrawer();
}

function browseTracks() {
  showInspectorPanel();
  state.trackPath = null;
  state.trackDetail = null;
  state.drawerResult = null;
  state.drawerError = null;
  state.drawerLoading = false;
  state.drawerPickerSearch = '';
  state.trackAnalysis = null;
  state.trackAnalysisPath = null;
  state.trackAnalysisLoading = false;
  state.trackAnalysisError = null;
  state.spectrogramChannel = 'all';
  resetMetadataEditorState();
  resetRenameState();
  renderDrawer();
}

function openTrack(path) {
  if (!path) return;
  if (!state.drawerOpen) state.lastFocusEl = document.activeElement;
  showInspectorPanel();
  state.trackPath = path;
  state.trackDetail = null;
  state.drawerResult = null;
  state.drawerLoading = true;
  state.drawerError = null;
  state.drawerTab = 'overview';
  state.trackAnalysis = null;
  state.trackAnalysisPath = null;
  state.trackAnalysisLoading = false;
  state.trackAnalysisError = null;
  state.spectrogramChannel = 'all';
  resetMetadataEditorState();
  resetRenameState();
  const drawer = $('#track-inspector');
  if (drawer) drawer.scrollTop = 0;
  renderDrawer();
  loadTrackDetail(path);
}

async function loadTrackDetail(path) {
  if (state.trackAnalysisPath === path) {
    state.trackAnalysis = null;
    state.trackAnalysisPath = null;
    state.trackAnalysisLoading = false;
    state.trackAnalysisError = null;
  }
  try {
    const detail = await api(`/api/track?filepath=${encodeURIComponent(path)}`);
    if (state.trackPath !== path) return;
    state.trackDetail = detail;
    state.drawerResult = detail.result ?? null;
    const fresh = state.trackMap.get(path);
    if (fresh) detail.track = fresh;
    state.drawerLoading = false;
    renderDrawer();
  } catch (e) {
    if (state.trackPath !== path) return;
    state.drawerError = e.message;
    state.drawerLoading = false;
    renderDrawer();
  }
}

function closeDrawer() {
  const drawer = $('#track-inspector');
  if (!state.drawerOpen && (!drawer || drawer.hidden)) return;
  const restoreFocus = Boolean(drawer && drawer.contains(document.activeElement));
  if (drawer) {
    drawer.hidden = true;
    drawer.setAttribute('aria-hidden', 'true');
  }
  state.drawerOpen = false;
  state.trackPath = null;
  state.trackDetail = null;
  state.drawerResult = null;
  state.drawerError = null;
  state.drawerLoading = false;
  state.drawerPickerSearch = '';
  state.trackAnalysis = null;
  state.trackAnalysisPath = null;
  state.trackAnalysisLoading = false;
  state.trackAnalysisError = null;
  state.spectrogramChannel = 'all';
  resetMetadataEditorState();
  resetRenameState();
  document.body.classList.remove('inspector-open');
  updateSidebar();
  if (restoreFocus && state.lastFocusEl && document.contains(state.lastFocusEl)) {
    try { state.lastFocusEl.focus(); } catch (e) {}
  }
  state.lastFocusEl = null;
}

function drawerPickerResultsHtml() {
  const tracks = (state.library && state.library.tracks) || [];
  const query = state.drawerPickerSearch.trim().toLowerCase();
  if (!tracks.length) {
    return '<div class="empty-state"><p>Thư viện đang tải hoặc trống. Hãy làm mới thư viện rồi thử lại.</p></div>';
  }
  const filtered = query ? tracks.filter((track) => libraryTrackHaystack(track).includes(query)) : tracks;
  if (!filtered.length) {
    return `<div class="empty-state"><p>Không tìm thấy bài phù hợp với “${esc(state.drawerPickerSearch.trim())}”.</p></div>`;
  }
  const limit = 40;
  const shown = filtered.slice(0, limit);
  return `<p class="wt-meta">Hiển thị ${shown.length}/${filtered.length} bài${query ? ' phù hợp' : ' trong thư viện'}${filtered.length > shown.length ? ' — nhập thêm từ khoá để thu hẹp' : ''}.</p>
    <div class="drawer-picker-list">
      ${shown.map((track) => `<button type="button" class="drawer-pick-row" data-action="open-track" data-track-path="${esc(track.path)}">
        <span class="drawer-pick-main">
          <strong>${esc(track.title)}</strong>
          <span class="wt-meta">${esc(track.artist)}${track.album ? ` · ${esc(track.album)}` : ''} · ${esc(track.format_label)}</span>
          <span class="mono dupe-file-path">${esc(track.path)}</span>
        </span>
        ${qualityBadge(track.quality)}
      </button>`).join('')}
    </div>`;
}

function renderDrawerPicker(drawer) {
  drawer.innerHTML = `${drawerHeadHtml('Chọn bài hát', 'Mở chi tiết để nghe, đổi tên và sửa metadata')}
    <div class="drawer-section stack-sm">
      <label class="field"><span>Tìm bài trong thư viện</span>
        <input id="drawer-picker-search" type="search" value="${esc(state.drawerPickerSearch)}" placeholder="Tên bài, nghệ sĩ, album, tệp…" autocomplete="off">
      </label>
      <p class="field-help">Chọn một bài để mở trình nghe, đổi tên tệp và sửa metadata. Bảng chi tiết vẫn mở khi chuyển trang và không làm dừng nhạc.</p>
    </div>
    <div id="drawer-picker-results">${drawerPickerResultsHtml()}</div>`;
}

function findDuplicateGroup(path) {
  const dup = state.duplicates;
  if (!dup || !path) return null;
  const kinds = [
    ['name', 'name_duplicates'],
    ['meta', 'meta_duplicates'],
    ['byte', 'byte_duplicates'],
  ];
  for (const [kind, key] of kinds) {
    for (const group of dup[key] || []) {
      if ((group.files || []).some((file) => duplicateFilePath(file) === path)) return { kind, group };
    }
  }
  return null;
}

function duplicateKindLabel(kind) {
  if (kind === 'name') return 'Nhóm trùng tên';
  if (kind === 'meta') return 'Nhóm trùng metadata';
  return 'Nhóm trùng byte';
}

function duplicateGroupTitle(kind, group) {
  if (kind === 'name') return group.filename || '';
  if (kind === 'meta') return [group.artist, group.title].filter(Boolean).join(' — ');
  return `${(group.files || []).length} tệp giống hệt · ${group.size_mb ?? '?'} MB`;
}

function renderDuplicateContext() {
  const container = $('#drawer-dupe-context');
  if (!container) return;
  const path = state.trackPath;
  const found = findDuplicateGroup(path);
  if (!found) {
    container.innerHTML = '';
    return;
  }
  const { kind, group } = found;
  const files = (group.files || []).map((file) => duplicateEntry(file, group));
  const keeper = group.review_keeper || '';
  const recommended = duplicateRecommendedPath(group);
  const decisionLabels = DUPLICATE_DECISION_LABELS;
  const canChooseKeeper = kind !== 'byte' && Boolean(group.review_key);
  const currentChosen = keeper === path;
  container.innerHTML = `<section class="drawer-section dupe-context" aria-label="${esc(duplicateKindLabel(kind))}">
    <div class="row-between">
      <div>
        <h3>${esc(duplicateKindLabel(kind))} <span class="wt-meta">${files.length} tệp</span></h3>
        <p class="wt-meta">${esc(duplicateGroupTitle(kind, group))}</p>
      </div>
      ${keeper ? `<span class="badge tone-ok">Đã chọn giữ: ${esc(keeper.split('/').pop())}</span>`
        : group.review_decision ? `<span class="badge tone-muted">${esc(decisionLabels[group.review_decision] || group.review_decision)}</span>` : ''}
    </div>
    <p class="field-help">Bấm từng tệp để nghe thử rồi chọn bản giữ, đổi tên hoặc sửa metadata. Danh sách đầy đủ nằm ở Sắp xếp → Bài trùng.</p>
    <div class="dupe-file-list">
      ${files.map((file) => {
        const track = state.trackMap.get(file.path);
        const selected = file.path === path;
        const badges = [];
        if (selected) badges.push('<span class="badge tone-info">Đang mở</span>');
        if (keeper && keeper === file.path) badges.push('<span class="badge tone-ok">Đang chọn giữ</span>');
        else if (!keeper && recommended === file.path) badges.push('<span class="badge tone-muted">Đề xuất giữ</span>');
        return `<button type="button" class="dupe-file-row${selected ? ' is-current' : ''}" data-action="open-track" data-track-path="${esc(file.path)}">
          <span class="dupe-file-copy">
            <strong>${esc(track ? track.title : file.filename)}</strong>
            <span class="wt-meta">${esc(track ? `${track.artist}${track.album ? ` · ${track.album}` : ''}` : (file.specs || 'Chưa rõ thông tin'))}</span>
            <span class="mono dupe-file-path">${esc(file.path)}</span>
          </span>
          <span class="badge-row">${badges.join('')}</span>
        </button>`;
      }).join('')}
    </div>
    <div class="row">
      ${canChooseKeeper ? (currentChosen
        ? `<button type="button" class="wt-button wt-small" data-action="choose-duplicate-keeper" data-key="${esc(group.review_key)}" data-path="">Bỏ chọn giữ</button>`
        : `<button type="button" class="wt-button wt-small wt-primary" data-action="choose-duplicate-keeper" data-key="${esc(group.review_key)}" data-path="${esc(path)}">Chọn giữ bản này</button>`) : ''}
      <button type="button" class="wt-button wt-small" data-action="start-rename" data-path="${esc(path)}">Đổi tên</button>
      <button type="button" class="wt-button wt-small" data-action="edit-metadata">Sửa metadata</button>
    </div>
    <button type="button" class="btn small ghost" data-action="open-track-duplicates">Mở Sắp xếp → Bài trùng</button>
  </section>`;
}

function renderRenameForm(track) {
  const suffix = (String(track.filename || track.path || '').match(/\.[^.]+$/) || [''])[0];
  return `<form id="rename-form" class="rename-form stack-sm">
    <label class="field"><span>Đổi tên tệp (cùng thư mục)</span>
      <input id="rename-input" class="input" type="text" value="${esc(state.renameDraft)}" maxlength="255" autocomplete="off" spellcheck="false" aria-label="Tên tệp mới cho ${esc(track.filename)}">
      <span class="field-help">Giữ nguyên đuôi <span class="mono">${esc(suffix || 'gốc')}</span>; không ghi đè tệp khác. Có thể hoàn tác ở trang Sắp xếp.</span>
    </label>
    ${state.renameError ? `<div class="notice danger"><span>${esc(state.renameError)}</span></div>` : ''}
    <div class="row">
      <button type="submit" class="wt-button wt-primary wt-small" ${state.renameSaving ? 'disabled' : ''}>
        ${state.renameSaving ? '<span class="wt-spinner" aria-hidden="true"></span>Đang lưu tên…' : 'Lưu tên'}
      </button>
      <button type="button" class="wt-button wt-small" data-action="cancel-rename" ${state.renameSaving ? 'disabled' : ''}>Huỷ</button>
    </div>
  </form>`;
}

function openSpectrogram(path, title) {
  const modal = $('#spectrogram-modal');
  const img = $('#spectrogram-modal-img');
  if (!modal || !img) return;
  state.spectrogramReturnFocus = document.activeElement;
  state.spectrogramPath = path;
  state.spectrogramTitle = title || '';
  state.spectrogramZoom = false;
  img.src = spectrogramUrl(path, state.spectrogramChannel);
  img.alt = `Phổ tần của ${title || path}`;
  img.classList.remove('zoomed');
  const sub = $('#spectrogram-modal-sub');
  if (sub) sub.textContent = title || path;
  const zoom = $('#spectrogram-zoom-btn');
  if (zoom) zoom.textContent = 'Phóng to';
  modal.hidden = false;
  document.body.classList.add('modal-open');
  const close = $('#spectrogram-modal [data-action="close-spectrogram"]');
  if (close) close.focus();
}

function closeSpectrogram() {
  const modal = $('#spectrogram-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.classList.remove('modal-open');
  const img = $('#spectrogram-modal-img');
  if (img) img.removeAttribute('src');
  state.spectrogramPath = null;
  state.spectrogramTitle = '';
  state.spectrogramZoom = false;
  const back = state.spectrogramReturnFocus;
  state.spectrogramReturnFocus = null;
  if (back && document.contains(back)) {
    try { back.focus(); } catch (e) {}
  }
}

function toggleSpectrogramZoom() {
  const img = $('#spectrogram-modal-img');
  if (!img) return;
  state.spectrogramZoom = !state.spectrogramZoom;
  img.classList.toggle('zoomed', state.spectrogramZoom);
  const zoom = $('#spectrogram-zoom-btn');
  if (zoom) zoom.textContent = state.spectrogramZoom ? 'Thu về vừa khung' : 'Phóng to';
}

function drawerTrackSub(track) {
  const parts = [];
  if (track.artist) parts.push(track.artist);
  if (track.album_artist && track.album_artist !== track.artist) parts.push(track.album_artist);
  if (track.album) parts.push(track.album);
  return parts.join(' · ') || 'Chưa đủ metadata';
}

function renderDrawer() {
  const drawer = $('#track-inspector');
  if (!drawer) return;
  if (!state.drawerOpen) {
    drawer.hidden = true;
    drawer.setAttribute('aria-hidden', 'true');
    return;
  }
  drawer.hidden = false;
  drawer.setAttribute('aria-hidden', 'false');
  if (!state.trackPath) {
    renderDrawerPicker(drawer);
    return;
  }
  const browseBtn = '<button type="button" class="btn small ghost" data-action="browse-tracks" title="Chọn bài khác">Đổi bài</button>';
  if (state.drawerLoading) {
    drawer.innerHTML = `${drawerHeadHtml('Đang tải…', 'Đọc metadata và kết quả đã lưu', browseBtn)}
      <div class="empty-state"><span class="spinner" aria-hidden="true"></span><p>Đang tải thông tin bài hát…</p></div>`;
    return;
  }
  if (state.drawerError || !state.trackDetail) {
    drawer.innerHTML = `${drawerHeadHtml('Không mở được bài hát', state.trackPath || '', browseBtn)}
      <div class="empty-state danger"><p>${esc(state.drawerError || 'Không tìm thấy bài hát.')}</p>
      <button class="btn" type="button" data-action="retry-track" data-path="${esc(state.trackPath || '')}">Thử lại</button></div>`;
    return;
  }
  const track = state.trackDetail.track;
  const result = state.drawerResult ?? state.trackDetail.result ?? null;
  state.drawerResult = result;
  const quality = result && result.quality ? result.quality : track.quality;
  const cover = `<span class="cover tiny ${artClass(track.path || track.title)}" aria-hidden="true">${coverInner(trackCoverPath(track), initials(track.title || track.filename), '♪')}</span>`;
  const score = result && result.score != null ? Math.round(Number(result.score)) : (track.score != null ? Math.round(Number(track.score)) : null);
  const verdictSummary = (quality && quality.summary) || '';
  const tabs = [
    ['overview', 'Tổng quan'],
    ['quality', 'Chất lượng'],
    ['audio', 'Âm thanh'],
    ['spectrum', 'Phổ tần'],
  ];
  drawer.innerHTML = `
    ${drawerHeadHtml(track.title || track.filename, drawerTrackSub(track), browseBtn, cover)}
    <div class="insp-verdict">
      ${qualityBadge(quality)}
      ${score != null ? `<span class="score-inline"><strong>${esc(score)}</strong>/100</span>` : ''}
      ${verdictSummary ? `<span class="reason">${esc(verdictSummary)}</span>` : ''}
    </div>
    <div class="insp-meta-line">
      <span>${esc(track.format_label || '—')}</span>
      <span>${esc(track.duration ? fmtDuration(track.duration) : '—')}</span>
      <span>${esc(fmtBytes(track.size_bytes))}</span>
      <span class="mono">${esc(track.filename || '')}</span>
    </div>
    <div class="insp-actions">
      <button type="button" class="btn small primary" data-action="analyze-track" data-path="${esc(track.path)}" ${state.trackBusy ? 'disabled' : ''}>
        ${state.trackBusy ? '<span class="spinner" aria-hidden="true"></span>Đang phân tích…' : (result ? 'Phân tích lại' : 'Phân tích chất lượng')}
      </button>
      <button type="button" class="btn small" data-action="tag-quality" data-path="${esc(track.path)}" ${state.trackBusy ? 'disabled' : ''}>Ghi tag chất lượng</button>
      <button type="button" class="btn small" data-action="tag-full" data-path="${esc(track.path)}" ${state.trackBusy ? 'disabled' : ''}>Đo &amp; ghi ReplayGain</button>
      <button type="button" class="btn small ghost" data-action="revert-tag" data-path="${esc(track.path)}" ${state.trackBusy ? 'disabled' : ''}>Khôi phục tag gốc</button>
    </div>
    <div class="wave-panel" aria-label="Nghe thử">
      <button class="play-btn" type="button" data-action="play-toggle" aria-label="Phát bài này" title="Phát">${ICONS.play}</button>
      <div class="wave-wrap">
        ${waveformSvg(track, state.trackAnalysis && state.trackAnalysisPath === track.path ? state.trackAnalysis.waveform : null)}
        <div class="wave-meta">
          <span id="wave-time">0:00 / ${fmtDuration(trackDurationSeconds(track)).replace(/^—$/, '0:00')}</span>
          <span>Nghe từ /api/stream · bấm waveform để tua</span>
        </div>
      </div>
    </div>
    <div id="drawer-dupe-context"></div>
    <div class="segmented insp-tabs" role="tablist" aria-label="Chi tiết bài hát">
      ${tabs.map(([key, label]) => `<button type="button" role="tab" class="${state.drawerTab === key ? 'active' : ''}" aria-selected="${state.drawerTab === key}" data-action="drawer-tab" data-tab="${key}">${label}</button>`).join('')}
    </div>
    <div id="drawer-tab-content" role="tabpanel"></div>`;
  renderDrawerBody();
  renderDuplicateContext();
  updateWaveUI();
}
function renderRecognitionResults() {
  if (state.metadataRecognizing) {
    return `<div class="recognition-loading"><span class="wt-spinner" aria-hidden="true"></span><span class="wt-meta">Đang trích vân tay và so khớp âm thanh…</span></div>`;
  }
  if (state.metadataRecognitionError) {
    return `<div class="notice danger"><span>${esc(state.metadataRecognitionError)}</span></div>`;
  }
  const candidates = state.metadataCandidates;
  if (candidates === null) return '';
  const meta = state.metadataRecognitionMeta || {};
  const online = meta.online_status || {};
  const index = meta.index || {};
  let html = '';
  if (online.error) html += `<div class="notice warn"><span>AcoustID: ${esc(online.error)}</span></div>`;
  if (!candidates.length) {
    const hints = [];
    if (!online.configured) hints.push('chưa cấu hình AcoustID client key');
    if (!(index.indexed_count > 0)) hints.push('thư viện chưa được lập chỉ mục');
    const hint = hints.length ? ` Gợi ý: ${hints.join('; ')}.` : '';
    return html + `<div class="notice info"><span>Không tìm thấy bài hát khớp.${esc(hint)}</span></div>`;
  }
  html += `<div class="recognition-results">${candidates.map((candidate, index) => {
    const sub = [candidate.artist, candidate.album, candidate.year].filter(Boolean).join(' · ') || 'Không có thông tin';
    const source = candidate.source === 'acoustid' ? 'AcoustID' : 'Thư viện';
    const origin = candidate.source === 'acoustid' ? 'AcoustID' : (candidate.filepath || '');
    return `<div class="recognition-candidate">
      <div class="row-between">
        <div><strong>${esc(candidate.title || 'Không rõ tên')}</strong><div class="wt-meta">${esc(sub)}</div></div>
        <span class="badge tone-${candidate.source === 'acoustid' ? 'info' : 'ok'}">${source} · ${Math.round(Number(candidate.match_pct) || 0)}%</span>
      </div>
      <div class="row-between">
        <span class="wt-meta">${esc(origin)}</span>
        <button type="button" class="wt-button wt-small wt-primary" data-action="apply-recognition" data-index="${index}">Điền vào form</button>
      </div>
    </div>`;
  }).join('')}</div>`;
  if (online.skipped === 'local_match') {
    html += '<p class="wt-meta">Đã khớp mạnh trong thư viện; bỏ qua tra cứu AcoustID.</p>';
  }
  return html;
}

function candidateFields(candidate) {
  const fields = {};
  for (const field of ['title', 'artist', 'albumartist', 'album', 'track', 'disc', 'year', 'genre', 'composer']) {
    const value = candidate && candidate[field] != null ? String(candidate[field]).trim() : '';
    if (value) fields[field] = value;
  }
  if (!fields.title && !fields.artist) return null;
  if (!fields.albumartist && fields.artist) fields.albumartist = fields.artist;
  return fields;
}

function applyRecognitionCandidate(index) {
  const candidate = (state.metadataCandidates || [])[Number(index)];
  if (!candidate || !state.metadataDraft) return;
  for (const field of ['title', 'artist', 'albumartist', 'album', 'track', 'disc', 'year', 'genre', 'composer']) {
    if (candidate[field]) state.metadataDraft[field] = String(candidate[field]);
  }
  if (!state.metadataDraft.albumartist && candidate.artist) state.metadataDraft.albumartist = candidate.artist;
  renderDrawerBody();
  toast('Đã điền metadata từ kết quả nhận diện — kiểm tra rồi bấm Lưu metadata.', 'ok');
}

async function maybeAutoRecognize() {
  if (!state.metadataEditing || state.metadataRecognizing || state.metadataAutoTried) return;
  const rec = state.recognition || {};
  if (rec.enabled === false || rec.auto_recognize === false) return;
  const fields = state.metadataDraft || {};
  if (fields.title && fields.artist) return;
  state.metadataAutoTried = true;
  if (rec.fpcalc_available === false) {
    state.metadataRecognitionError = 'Chưa tìm thấy fpcalc (Chromaprint) trên máy nên không thể nhận diện bài hát.';
    renderDrawerBody();
    return;
  }
  await recognizeTrack();
}

async function recognizeTrack() {
  const path = state.trackPath;
  const editorToken = state.metadataToken;
  if (!path || state.metadataRecognizing || !state.metadataEditing) return;
  const form = $('#metadata-form');
  if (form && state.metadataDraft) {
    $$('[data-meta-field]', form).forEach((input) => {
      state.metadataDraft[input.dataset.metaField] = input.value;
    });
  }
  const requestToken = {};
  state.metadataRecognizeToken = requestToken;
  state.metadataRecognizing = true;
  state.metadataRecognitionError = null;
  state.metadataCandidates = null;
  state.metadataRecognitionMeta = null;
  renderDrawerBody();
  const isCurrent = () => state.trackPath === path && state.metadataEditing &&
    state.metadataToken === editorToken && state.metadataRecognizeToken === requestToken;
  try {
    const res = await api('/api/recognize', { method: 'POST', body: { filepath: path, online: true } });
    if (!isCurrent()) return;
    state.metadataCandidates = res.candidates || [];
    state.metadataRecognitionMeta = res;
    if (res.index) {
      state.recognition = res.index;
      scheduleRecognitionPoll();
    }
    if (!state.metadataCandidates.length) toast('Chưa tìm thấy bài hát khớp.', 'info');
  } catch (e) {
    if (isCurrent()) state.metadataRecognitionError = e.message;
  } finally {
    if (isCurrent()) {
      state.metadataRecognizing = false;
      renderDrawerBody();
    }
  }
}

function renderMetadataEditor(container) {
  const cancelButton = (disabled = false) => `<button type="button" class="wt-button wt-small" data-action="cancel-metadata" ${disabled ? 'disabled' : ''}>Huỷ</button>`;
  if (state.metadataLoading) {
    container.innerHTML = `
      <div class="drawer-section">
        <div class="row-between"><h3>Sửa metadata</h3>${cancelButton()}</div>
        <div class="empty-state"><span class="wt-spinner" aria-hidden="true"></span><p>Đang đọc metadata từ tệp…</p></div>
      </div>`;
    return;
  }
  const data = state.metadataData;
  if (!data) {
    container.innerHTML = `
      <div class="drawer-section">
        <div class="row-between"><h3>Sửa metadata</h3>${cancelButton()}</div>
        <div class="notice danger"><span>${esc(state.metadataError || 'Không đọc được metadata.')}</span></div>
        <div class="row">
          <button type="button" class="wt-button wt-primary" data-action="edit-metadata">Thử lại</button>
          ${cancelButton()}
        </div>
      </div>`;
    return;
  }
  const fields = state.metadataDraft || data.fields || {};
  const value = (key) => esc(fields[key] ?? '');
  const disabled = !data.editable || state.metadataSaving;
  const cancel = cancelButton(state.metadataSaving);
  const raw = data.raw_tags || [];
  const titlePlaceholder = data.filename_title
    ? `Chưa có tag — gợi ý từ tên tệp: ${data.filename_title}`
    : 'Chưa có tag';
  const rawHtml = raw.length
    ? `<div class="raw-tags">${raw.map((item) => `<div class="raw-tag-row"><span class="raw-tag-key">${esc(item.key)}</span><span class="raw-tag-value">${esc(item.value)}</span></div>`).join('')}</div>`
    : '<p class="wt-meta">Tệp không có tag nào.</p>';
  container.innerHTML = `
    <form id="metadata-form" class="drawer-section stack">
      <div class="row-between">
        <div>
          <h3>Sửa metadata</h3>
          <p class="wt-meta">Đọc trực tiếp từ tệp. Để trống để xoá tag.</p>
        </div>
        ${cancel}
      </div>
      ${state.recognition && state.recognition.enabled === false
        ? `<div class="recognize-box"><div><strong>Nhận diện từ âm thanh</strong><p class="wt-meta">Đang tắt trong Cài đặt → Tính năng &amp; nhận diện.</p></div></div>`
        : `<div class="recognize-box">
        <div class="row-between">
          <div>
            <strong>Nhận diện từ âm thanh</strong>
            <p class="wt-meta">${state.metadataAutoTried && !state.metadataRecognizing && state.metadataCandidates ? 'Tự động kiểm tra Chromaprint khi thiếu metadata' : 'Dùng vân tay Chromaprint để tìm bài hát khi metadata trống'}${state.recognition && state.recognition.online_configured && state.recognition.online_lookup !== false ? ' (có tra AcoustID)' : ''}.</p>
          </div>
          <button type="button" class="wt-button wt-small" data-action="recognize-track" ${state.metadataRecognizing ? 'disabled' : ''}>
            ${state.metadataRecognizing ? '<span class="wt-spinner" aria-hidden="true"></span>Đang nhận diện…' : (state.metadataCandidates !== null ? 'Nhận diện lại' : 'Nhận diện bài hát')}
          </button>
        </div>
        ${renderRecognitionResults()}
      </div>`}
      <label class="field"><span>Tên bài hát</span>
        <input id="meta-title" data-meta-field="title" type="text" value="${value('title')}" placeholder="${esc(titlePlaceholder)}" ${disabled ? 'disabled' : ''}>
      </label>
      <label class="field"><span>Nghệ sĩ</span>
        <input id="meta-artist" data-meta-field="artist" type="text" value="${value('artist')}" placeholder="Chưa có tag" ${disabled ? 'disabled' : ''}>
      </label>
      <label class="field"><span>Album artist</span>
        <input id="meta-albumartist" data-meta-field="albumartist" type="text" value="${value('albumartist')}" placeholder="Chưa có tag" ${disabled ? 'disabled' : ''}>
      </label>
      <label class="field"><span>Album</span>
        <input id="meta-album" data-meta-field="album" type="text" value="${value('album')}" placeholder="Chưa có tag (xếp vào Singles)" ${disabled ? 'disabled' : ''}>
      </label>
      <div class="field-row">
        <label class="field"><span>Bài / Tổng</span>
          <input id="meta-track" data-meta-field="track" type="text" value="${value('track')}" placeholder="VD: 3/12" ${disabled ? 'disabled' : ''}>
        </label>
        <label class="field"><span>Đĩa / Tổng</span>
          <input id="meta-disc" data-meta-field="disc" type="text" value="${value('disc')}" placeholder="VD: 1/2" ${disabled ? 'disabled' : ''}>
        </label>
      </div>
      <div class="field-row">
        <label class="field"><span>Năm</span>
          <input id="meta-year" data-meta-field="year" type="text" inputmode="numeric" maxlength="4" value="${value('year')}" placeholder="YYYY" ${disabled ? 'disabled' : ''}>
        </label>
        <label class="field"><span>Thể loại</span>
          <input id="meta-genre" data-meta-field="genre" type="text" value="${value('genre')}" placeholder="VD: Pop" ${disabled ? 'disabled' : ''}>
        </label>
      </div>
      <label class="field"><span>Nhạc sĩ</span>
        <input id="meta-composer" data-meta-field="composer" type="text" value="${value('composer')}" placeholder="Chưa có tag" ${disabled ? 'disabled' : ''}>
      </label>
      ${data.error ? `<div class="notice warn"><span>${esc(data.error)}</span></div>` : ''}
      ${!data.editable ? '<div class="notice warn"><span>Định dạng này chưa hỗ trợ ghi metadata; chỉ xem được tag hiện có.</span></div>' : ''}
      ${state.metadataError ? `<div class="notice danger"><span>${esc(state.metadataError)}</span></div>` : ''}
      <div class="row">
        <button type="submit" class="wt-button wt-primary" ${disabled ? 'disabled' : ''}>
          ${state.metadataSaving ? '<span class="wt-spinner" aria-hidden="true"></span>Đang lưu…' : 'Lưu metadata'}
        </button>
        ${cancel}
      </div>
      <details class="drawer-details">
        <summary>Tag gốc trong tệp (${raw.length})</summary>
        <div class="drawer-details-body">${rawHtml}</div>
      </details>
    </form>`;
}

async function openMetadataEditor() {
  if (!state.trackPath) return;
  const path = state.trackPath;
  const token = {};
  resetRenameState();
  state.metadataToken = token;
  state.metadataRecognizeToken = null;
  state.metadataEditing = true;
  state.metadataLoading = true;
  state.metadataError = null;
  state.metadataData = null;
  state.metadataDraft = null;
  state.metadataCandidates = null;
  state.metadataRecognizing = false;
  state.metadataRecognitionError = null;
  state.metadataRecognitionMeta = null;
  state.metadataAutoTried = false;
  if (state.drawerTab !== 'overview') state.drawerTab = 'overview';
  renderDrawerBody();
  const isCurrent = () => state.trackPath === path && state.metadataEditing && state.metadataToken === token;
  try {
    const data = await api(`/api/metadata?filepath=${encodeURIComponent(path)}`);
    if (!isCurrent()) return;
    state.metadataData = data;
    state.metadataDraft = { ...(data.fields || {}) };
  } catch (e) {
    if (!isCurrent()) return;
    state.metadataError = e.message;
  } finally {
    if (isCurrent()) {
      state.metadataLoading = false;
      renderDrawerBody();
    }
  }
  if (isCurrent() && state.metadataData) {
    await maybeAutoRecognize();
  }
}

async function refreshDuplicatesIfLoaded() {
  if (!state.duplicates) return;
  try {
    state.duplicates = await api('/api/duplicates');
  } catch (e) {
    // Keep the previous report if a refresh fails; the next explicit scan retries.
  }
}

async function saveMetadataEditor() {
  const path = state.trackPath;
  const editorToken = state.metadataToken;
  if (!path || !state.metadataDraft || state.metadataSaving) return;
  const form = $('#metadata-form');
  if (form) {
    $$('[data-meta-field]', form).forEach((input) => {
      state.metadataDraft[input.dataset.metaField] = input.value;
    });
  }
  state.metadataSaving = true;
  state.metadataError = null;
  renderDrawerBody();
  const isCurrentEditor = () => state.trackPath === path && state.metadataEditing &&
    state.metadataToken === editorToken;
  try {
    const res = await api('/api/metadata', {
      method: 'POST',
      body: { filepath: path, fields: { ...state.metadataDraft } },
    });
    toast(`${res.message || 'Đã lưu metadata.'}${navidromeScanNote(res.navidrome_scan)}`, 'ok', 8000);
    clearOrganizePlanForExternalChange();
    if (isCurrentEditor()) {
      state.metadataEditing = false;
      state.metadataSaving = false;
      state.metadataDraft = null;
      state.metadataData = res.metadata || null;
      state.metadataCandidates = null;
      state.metadataRecognitionError = null;
      state.metadataRecognitionMeta = null;
      state.metadataToken = null;
      state.metadataRecognizeToken = null;
    }
    await refreshLibrary(true);
    await refreshDuplicatesIfLoaded();
    renderWorkspaceIfActive();
    if (state.trackPath === path && state.drawerOpen) {
      await loadTrackDetail(path);
    }
  } catch (e) {
    if (isCurrentEditor()) {
      state.metadataError = e.message;
      state.metadataSaving = false;
      renderDrawerBody();
    } else {
      toast(e.message, 'danger');
    }
  } finally {
    if (isCurrentEditor() && state.metadataSaving) {
      state.metadataSaving = false;
      renderDrawerBody();
    }
  }
}

function startRename() {
  if (!state.trackDetail || !state.trackDetail.track) return;
  resetMetadataEditorState();
  state.drawerTab = 'overview';
  state.renameEditing = true;
  state.renameDraft = state.trackDetail.track.filename || '';
  state.renameError = null;
  state.renameSaving = false;
  renderDrawerBody();
  const input = $('#rename-input');
  if (input) {
    input.focus();
    input.select();
  }
}

function updatePlayerTrackPath(oldPath, newPath, filename = '') {
  const p = state.player;
  if (!oldPath || !newPath || oldPath === newPath) return false;
  const nextFilename = filename || newPath.split('/').pop() || '';
  let changed = false;
  let queuesChanged = false;
  if (Array.isArray(p.queues)) {
    p.queues.forEach((queue) => {
      if (!Array.isArray(queue.paths)) return;
      const nextPaths = queue.paths.map((path) => (path === oldPath ? newPath : path));
      if (nextPaths.some((path, index) => path !== queue.paths[index])) {
        queue.paths = nextPaths;
        queuesChanged = true;
      }
    });
  }
  if (p.track && p.track.path === oldPath) {
    p.track = { ...p.track, path: newPath, filename: nextFilename };
    changed = true;
  }
  if (Array.isArray(p.queue)) {
    p.queue = p.queue.map((item) => item.path === oldPath
      ? { ...item, path: newPath, filename: nextFilename } : item);
  }
  if (changed) {
    if (p.audio) {
      const position = Number(p.currentTime) || 0;
      const wasPlaying = p.playing;
      p.audio.src = streamUrl(newPath);
      try { p.audio.currentTime = position; } catch (e) {}
      if (wasPlaying) {
        const promise = p.audio.play();
        if (promise && promise.catch) promise.catch(() => {});
      }
    }
    updatePlayerUI();
    updatePlayIndicators();
    updateWaveUI();
  }
  if (changed || queuesChanged) {
    renderQueuePanelIfOpen();
    persistPlayerState(true);
  }
  return changed;
}

async function saveRename() {
  const path = state.trackPath;
  if (!path || state.renameSaving) return;
  const input = $('#rename-input');
  if (input) state.renameDraft = input.value;
  const filename = (state.renameDraft || '').trim();
  if (!filename) {
    state.renameError = 'Nhập tên tệp mới trước khi lưu.';
    renderDrawerBody();
    return;
  }
  state.renameSaving = true;
  state.renameError = null;
  renderDrawerBody();
  try {
    const res = await api('/api/files/rename', {
      method: 'POST',
      body: { filepath: path, filename },
    });
    toast(`${res.message || 'Đã đổi tên tệp.'}${navidromeScanNote(res.navidrome_scan)}`, 'ok', 8000);
    clearOrganizePlanForExternalChange(
      'Kế hoạch sắp xếp đã cũ',
      'Tệp vừa đổi tên; hãy tạo bản xem trước mới trước khi áp dụng.'
    );
    const currentTrack = state.trackPath === path;
    if (currentTrack) {
      state.renameSaving = false;
      resetRenameState();
      state.trackPath = res.new_path;
      state.trackDetail = null;
      state.drawerLoading = true;
      state.drawerError = null;
      state.drawerResult = null;
      state.drawerTab = 'overview';
      resetMetadataEditorState();
      updateSidebar();
    } else {
      state.renameSaving = false;
    }
    updatePlayerTrackPath(path, res.new_path, res.filename || filename);
    pushHistory(
      `Đổi tên tệp thành ${res.filename || filename}`,
      'Cùng thư mục hiện tại',
      'organize-rollback',
      'Hoàn tác đổi tên',
      [{ from: path, to: res.new_path }]
    );
    await refreshLibrary(true);
    await refreshDuplicatesIfLoaded();
    renderWorkspaceIfActive();
    if (currentTrack && state.drawerOpen) {
      render();
      renderDrawer();
      await loadTrackDetail(res.new_path);
    } else if (state.trackPath && state.trackDetail) {
      renderDuplicateContext();
    }
  } catch (e) {
    if (state.trackPath === path && state.renameEditing) {
      state.renameSaving = false;
      state.renameError = e.message;
      renderDrawerBody();
    } else {
      state.renameSaving = false;
      toast(e.message, 'danger');
    }
  }
}

async function chooseDuplicateKeeper(el) {
  const key = el.dataset.key;
  if (!key) return;
  const filepath = el.dataset.path || null;
  try {
    const res = await api('/api/duplicates/keeper', {
      method: 'POST',
      body: { group_key: key, filepath },
    });
    if (state.duplicates) {
      const apply = (list) => (list || []).forEach((group) => {
        if (group.review_key === key) group.review_keeper = res.review_keeper ?? filepath;
      });
      apply(state.duplicates.name_duplicates);
      apply(state.duplicates.meta_duplicates);
      apply(state.duplicates.byte_duplicates);
    }
    renderDuplicateContext();
    if (state.view === 'organize' && state.organizeMode === 'duplicates') renderOrganizeView();
    toast(res.message || (filepath ? 'Đã chọn bản giữ.' : 'Đã bỏ chọn bản giữ.'), 'ok');
  } catch (e) {
    toast(e.message, 'danger');
  }
}

async function loadTrackAnalysis(path, force = false) {
  if (!path) return;
  if (!force && state.trackAnalysisPath === path && state.trackAnalysis) {
    if (state.drawerTab === 'audio') renderDrawerBody();
    return;
  }
  if (state.trackAnalysisLoading && state.trackAnalysisPath === path) return;
  state.trackAnalysisPath = path;
  state.trackAnalysis = null;
  state.trackAnalysisLoading = true;
  state.trackAnalysisError = null;
  if (state.drawerTab === 'audio') renderDrawerBody();
  try {
    const data = await api(`/api/audio-analysis?filepath=${encodeURIComponent(path)}${force ? '&refresh=true' : ''}`);
    if (state.trackAnalysisPath !== path) return;
    state.trackAnalysis = data;
    state.trackAnalysisLoading = false;
    state.trackAnalysisError = null;
    updateWaveformFromAnalysis(path, data);
    if (state.trackPath === path && state.drawerTab === 'audio') renderDrawerBody();
  } catch (e) {
    if (state.trackAnalysisPath !== path) return;
    state.trackAnalysisError = e.message || 'Không phân tích được âm thanh.';
    state.trackAnalysisLoading = false;
    if (state.trackPath === path && state.drawerTab === 'audio') renderDrawerBody();
  }
}

function updateWaveformFromAnalysis(path, data) {
  if (!state.drawerOpen || state.trackPath !== path || !Array.isArray(data.waveform) || !data.waveform.length) return;
  const svg = $('#waveform');
  if (!svg) return;
  const track = (state.trackDetail && state.trackDetail.track) || state.trackMap.get(path) || { path };
  svg.outerHTML = waveformSvg(track, data.waveform);
  updateWaveUI();
}

function fmtMetricNumber(value, digits = 1, signed = false) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const num = Number(value);
  const text = num.toFixed(digits).replace('.', ',');
  return signed && num > 0 ? `+${text}` : text;
}

function fmtMetricClock(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) return '';
  const total = Math.max(0, Number(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = (total % 60).toFixed(1).padStart(4, '0');
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${secs}`;
  return `${minutes}:${secs}`;
}

function audioMetricCell(label, value, opts = {}) {
  const { help = '', sub = '', digits = 1, unit = '', signed = false, formatter = null } = opts;
  let display;
  if (formatter) display = formatter(value);
  else if (value === null || value === undefined || Number.isNaN(Number(value))) display = '—';
  else display = fmtMetricNumber(value, digits, signed) + (unit ? ` ${unit}` : '');
  return `<div class="audio-metric">
    <dt><span>${esc(label)}</span>${help ? `<span class="metric-help" role="img" aria-label="${esc(help)}" title="${esc(help)}">i</span>` : ''}</dt>
    <dd>${esc(display)}${sub ? `<span class="audio-metric-sub">${esc(sub)}</span>` : ''}</dd>
  </div>`;
}

function renderAudioAnalysis(container, track) {
  const isCurrentPath = state.trackAnalysisPath === track.path;
  if (state.trackAnalysisLoading && isCurrentPath) {
    container.innerHTML = `<div class="drawer-section audio-analysis">
      <div class="row-between">
        <div><h3>Phân tích âm thanh</h3><p class="wt-meta">Đo trực tiếp từ tệp</p></div>
      </div>
      <div class="empty-state"><span class="wt-spinner" aria-hidden="true"></span><p>Đang phân tích âm thanh…</p></div>
    </div>`;
    return;
  }
  if (state.trackAnalysisError && isCurrentPath) {
    container.innerHTML = `<div class="drawer-section audio-analysis">
      <div class="row-between">
        <div><h3>Phân tích âm thanh</h3><p class="wt-meta">Đo trực tiếp từ tệp</p></div>
        <button type="button" class="wt-button wt-small" data-action="reload-track-analysis">Thử lại</button>
      </div>
      <div class="notice danger"><span>${esc(state.trackAnalysisError)}</span></div>
    </div>`;
    return;
  }
  const data = isCurrentPath ? state.trackAnalysis : null;
  if (!data) {
    container.innerHTML = `<div class="drawer-section audio-analysis">
      <div class="row-between">
        <div><h3>Phân tích âm thanh</h3><p class="wt-meta">Đo trực tiếp từ tệp</p></div>
      </div>
      <div class="empty-state">
        <p>Chưa có dữ liệu phân tích âm thanh cho bài này.</p>
        <button type="button" class="wt-button wt-primary" data-action="reload-track-analysis">Phân tích âm thanh</button>
      </div>
    </div>`;
    return;
  }
  const bands = data.bands || {};
  const loudness = data.loudness || {};
  const gain = data.gain || {};
  const clipping = data.clipping || {};
  const silence = data.silence || {};
  const internalRegions = Array.isArray(silence.internal_regions) ? silence.internal_regions : [];
  const firstRegion = internalRegions[0];
  const channelLabel = data.channels === 1 ? 'Mono' : `${data.channels} kênh`;
  const formatSub = [channelLabel, data.source_sample_rate ? `${data.source_sample_rate} Hz` : '', data.bit_depth ? `${data.bit_depth}-bit` : '']
    .filter(Boolean).join(' · ');
  const bandHelp = 'Mức năng lượng trung bình theo dải tần, tính tương đối so với toàn dải (dB).';
  const channelsHtml = (data.channels_detail || []).map((channel) => `<div class="audio-channel-row">
    <div class="audio-channel-head">
      <strong>${esc(channel.label)}</strong>
      <span>Đỉnh ${esc(fmtMetricNumber(channel.peak_dbfs, 1))} dBFS · RMS ${esc(fmtMetricNumber(channel.rms_dbfs, 1))} dBFS</span>
    </div>
    <div class="audio-channel-meta">Crest ${esc(fmtMetricNumber(channel.crest_db, 1))} dB · ${channel.dr == null ? 'DR —' : `DR ${esc(Math.round(Number(channel.dr)))}`}</div>
  </div>`).join('');
  const afterGainSub = gain.after_suggested_gain_dbtp != null && Number(gain.after_suggested_gain_dbtp) > 0
    ? 'Có thể vượt 0 dBTP' : 'An toàn dưới 0 dBTP';
  const silenceMidSub = firstRegion
    ? `${fmtMetricClock(firstRegion.start)} – ${fmtMetricClock(firstRegion.end)}${internalRegions.length > 1 ? ` · +${internalRegions.length - 1} khoảng` : ''}`
    : '';
  container.innerHTML = `<div class="drawer-section audio-analysis">
    <div class="row-between audio-analysis-head">
      <div>
        <h3>Phân tích âm thanh</h3>
        <p class="wt-meta">${esc(formatSub)}</p>
      </div>
      <button type="button" class="wt-button wt-small" data-action="reload-track-analysis">Phân tích lại</button>
    </div>

    <section class="audio-section">
      <h4>Cân bằng phổ</h4>
      <dl class="audio-metric-grid">
        ${audioMetricCell('Bass', bands.bass_db, { unit: 'dB', help: `${bandHelp} Dải 60–250 Hz.` })}
        ${audioMetricCell('Mid', bands.mid_db, { unit: 'dB', help: `${bandHelp} Dải 250 Hz – 2 kHz.` })}
        ${audioMetricCell('Treble', bands.treble_db, { unit: 'dB', help: `${bandHelp} Dải 2–20 kHz.` })}
        ${audioMetricCell('Hạ âm', bands.sub_bass_db, { unit: 'dB', help: `${bandHelp} Dải 20–60 Hz.` })}
        ${audioMetricCell('Siêu âm', bands.ultrasonic_db, { unit: 'dB', help: `${bandHelp} Trên 20 kHz.` })}
      </dl>
    </section>

    <section class="audio-section">
      <h4>Đỉnh &amp; biên độ</h4>
      <dl class="audio-metric-grid">
        ${audioMetricCell('Đỉnh', data.peak_dbfs, { unit: 'dBFS', help: 'Mức mẫu lớn nhất (dBFS) và thời điểm đạt đỉnh.', sub: data.peak_time != null ? `tại ${fmtMetricClock(data.peak_time)}` : '' })}
        ${audioMetricCell('Đỉnh thực', data.true_peak_dbtp, { unit: 'dBTP', help: 'True peak lấy mẫu vượt tần số (dBTP); thời điểm theo khung 0,1 giây.', sub: data.true_peak_time != null ? `tại ${fmtMetricClock(data.true_peak_time)}` : '' })}
        ${audioMetricCell('Độ lệch DC', data.dc_offset_percent, { unit: '%', digits: 4, help: 'Độ lệch một chiều lớn nhất trên các kênh, tính theo % toàn thang.' })}
        ${audioMetricCell('RMS', data.rms_dbfs, { unit: 'dBFS', help: 'Mức căn bậc hai trung bình (dBFS) trên toàn bộ tệp.' })}
        ${audioMetricCell('Dải động', data.dynamic_range, { help: data.dr_method || 'Ước lượng dải động từ các block 3 giây.', formatter: (v) => v == null ? '—' : `DR${Math.round(Number(v))}` })}
      </dl>
    </section>

    <section class="audio-section">
      <h4>Theo kênh</h4>
      <div class="audio-channel-list">${channelsHtml || '<p class="wt-meta">Không có thông tin kênh.</p>'}</div>
    </section>

    <section class="audio-section">
      <h4>Độ to &amp; khuếch đại</h4>
      <dl class="audio-metric-grid">
        ${audioMetricCell('Độ to', loudness.integrated_lufs, { unit: 'LUFS', help: 'EBU R128 integrated loudness (LUFS).' })}
        ${audioMetricCell('LRA', loudness.lra_lu, { unit: 'LU', help: 'Loudness range (LRA) theo EBU R128.' })}
        ${audioMetricCell('PLR', loudness.plr_db, { unit: 'dB', help: 'Peak-to-loudness ratio = true peak (dBTP) − integrated loudness (LUFS).' })}
        ${audioMetricCell('Tức thời tối đa', loudness.momentary_max_lufs, { unit: 'LUFS', help: 'Momentary loudness cao nhất (cửa sổ 400 ms).', sub: loudness.momentary_max_time != null ? `tại ${fmtMetricClock(loudness.momentary_max_time)}` : '' })}
        ${audioMetricCell('Ngắn hạn tối đa', loudness.short_term_max_lufs, { unit: 'LUFS', help: 'Short-term loudness cao nhất (cửa sổ 3 giây).', sub: loudness.short_term_max_time != null ? `tại ${fmtMetricClock(loudness.short_term_max_time)}` : '' })}
        ${audioMetricCell('Khuếch đại bài hát đề xuất', gain.suggested_track_gain_db, { unit: 'dB', digits: 2, signed: true, help: 'ReplayGain 2.0: -18 LUFS trừ integrated loudness.' })}
        ${audioMetricCell('Khuếch đại trong album', gain.album_gain_db, { help: 'Chênh lệch giữa mục tiêu -18 LUFS và độ to tổng hợp của cả album.', formatter: (v) => v == null ? 'Không có album' : `${fmtMetricNumber(v, 2, true)} dB`, sub: gain.album_track_count > 1 && gain.album_gain_db != null ? `${gain.album_track_count} bài` : '' })}
        ${audioMetricCell('Khoảng dự trữ', gain.headroom_db, { unit: 'dB', digits: 2, signed: true, help: 'Khoảng dự trữ tới ngưỡng đỉnh -1 dBTP.' })}
        ${audioMetricCell('Sau khuếch đại đề xuất', gain.after_suggested_gain_dbtp, { unit: 'dBTP', digits: 2, signed: true, help: 'True peak sau khi cộng mức khuếch đại đề xuất.', sub: afterGainSub })}
        ${audioMetricCell('Sau khuếch đại trong album', gain.after_album_gain_dbtp, { help: 'True peak sau khi cộng album gain.', formatter: (v) => v == null ? 'Không có album' : `${fmtMetricNumber(v, 2, true)} dBTP`, sub: Number(gain.after_album_gain_dbtp) > 0 ? 'Có thể vượt 0 dBTP' : '' })}
        ${audioMetricCell('Vỡ tiếng', clipping.detected, { help: 'Có chuỗi mẫu chạm ngưỡng toàn thang từ 3 mẫu liên tiếp hoặc mẫu vượt 1.0 (float).', formatter: (v) => v ? 'Có dấu hiệu' : 'Không có', sub: clipping.detected ? `${clipping.full_scale_samples || 0} mẫu chạm ngưỡng` : '' })}
      </dl>
    </section>

    <section class="audio-section">
      <h4>Khoảng lặng</h4>
      <dl class="audio-metric-grid">
        ${audioMetricCell('Khoảng lặng đầu', silence.intro_seconds, { help: 'Thời gian im lặng dưới -60 dBFS ở đầu bài.', formatter: (v) => v == null ? '—' : `${fmtMetricNumber(v, 2)} s` })}
        ${audioMetricCell('Khoảng lặng cuối', silence.outro_seconds, { help: 'Thời gian im lặng dưới -60 dBFS ở cuối bài.', formatter: (v) => v == null ? '—' : `${fmtMetricNumber(v, 2)} s` })}
        ${audioMetricCell('Khoảng lặng giữa bài', internalRegions.length, { help: 'Các khoảng im lặng dài từ 0,5 giây ở giữa bài.', formatter: (v) => v ? `${v} khoảng` : 'Không có', sub: silenceMidSub })}
      </dl>
    </section>

    <details class="drawer-details">
      <summary>Phương pháp đo</summary>
      <div class="drawer-details-body">
        <p class="wt-meta">${esc(data.method || '')}</p>
        <p class="wt-meta">${esc(data.dr_method || '')}</p>
      </div>
    </details>
  </div>`;
}

function renderDrawerBody() {
  const container = $('#drawer-tab-content');
  if (!container || !state.trackDetail) return;
  $$('#track-inspector [data-action="drawer-tab"]').forEach((btn) => {
    const active = btn.dataset.tab === state.drawerTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const track = state.trackDetail.track;
  const result = state.drawerResult ?? state.trackDetail.result ?? null;
  const quality = (result && result.quality) || track.quality;
  if (state.drawerTab === 'spectrum') {
    const isMono = Number(track.channels || 0) === 1;
    const availableChannels = isMono ? ['all'] : ['all', 'left', 'right'];
    if (!availableChannels.includes(state.spectrogramChannel)) state.spectrogramChannel = 'all';
    const channel = state.spectrogramChannel;
    const channelLabel = channel === 'left' ? 'Kênh trái (L)' : channel === 'right' ? 'Kênh phải (R)' : (isMono ? 'Mono' : 'Tất cả kênh');
    const src = spectrogramUrl(track.path, channel);
    container.innerHTML = `
      <div class="drawer-section">
        <div class="row-between">
          <div>
            <h3>Phổ tần</h3>
            <p class="wt-meta">Bấm ảnh hoặc “Mở popup” để xem lớn.</p>
          </div>
          <button type="button" class="wt-button wt-small" data-action="open-spectrogram" data-path="${esc(track.path)}" data-title="${esc(track.title)}">Mở popup</button>
        </div>
        <div class="row-between spectrum-channel-row">
          <div class="segmented spectrum-channel-seg" role="group" aria-label="Kênh phổ tần">
            ${availableChannels.map((key) => `<button type="button" class="${channel === key ? 'active' : ''}" data-action="set-spectrogram-channel" data-channel="${key}" aria-pressed="${channel === key}">${key === 'all' ? 'Tất cả' : key === 'left' ? 'L' : 'R'}</button>`).join('')}
          </div>
          <span class="wt-meta">${esc(channelLabel)}</span>
        </div>
        <button type="button" class="spectrogram-trigger" data-action="open-spectrogram" data-path="${esc(track.path)}" data-title="${esc(track.title)}" aria-label="Mở popup phổ tần của ${esc(track.title)}">
          <img class="spectrogram" alt="Phổ tần ${esc(channelLabel.toLowerCase())} của ${esc(track.title)}" src="${src}" loading="lazy" decoding="async">
          <span class="spectrogram-hint">Phóng to</span>
        </button>
        <p class="field-help">Ảnh phổ do FFmpeg tạo từ tệp; đọc cùng các chỉ số ở tab Âm thanh và Chất lượng.</p>
      </div>`;
    return;
  }
  if (state.drawerTab === 'audio') {
    renderAudioAnalysis(container, track);
    return;
  }
  if (state.drawerTab === 'overview') {
    if (state.metadataEditing) {
      renderMetadataEditor(container);
      return;
    }
    container.innerHTML = `
      <div class="drawer-section">
        ${quality ? `<div class="stack-sm">
          <div class="row">${qualityBadge(quality)}<span class="wt-meta">Độ tin cậy: ${esc(quality.confidence || '—')}</span></div>
          <p class="wt-description">${esc(quality.summary || '')}</p>
        </div>` : '<p class="wt-description">Chưa có kết quả kiểm tra. Bấm “Phân tích chất lượng” để đo tệp này.</p>'}
      </div>
      <div class="drawer-section">
        <div class="row-between">
          <h3>Thông tin tệp</h3>
          <div class="row">
            <button type="button" class="wt-button wt-small" data-action="start-rename" data-path="${esc(track.path)}">Đổi tên tệp</button>
            <button type="button" class="wt-button wt-small" data-action="edit-metadata">Sửa metadata</button>
          </div>
        </div>
        ${state.renameEditing ? renderRenameForm(track) : ''}
        <dl class="detail-grid">
          <div><dt>Đường dẫn</dt><dd class="mono">${esc(track.path)}</dd></div>
          <div><dt>Tên tệp</dt><dd class="mono">${esc(track.filename)}</dd></div>
          <div><dt>Nghệ sĩ</dt><dd>${esc(track.artist)}</dd></div>
          <div><dt>Album artist</dt><dd>${esc(track.album_artist)}</dd></div>
          <div><dt>Album</dt><dd>${esc(track.album)}</dd></div>
          <div><dt>Năm / Đĩa / Bài</dt><dd>${esc(track.year || '—')} / ${esc(track.disc || '—')} / ${esc(track.track || '—')}</dd></div>
          <div><dt>Định dạng</dt><dd>${esc(track.format_label)}</dd></div>
          <div><dt>Thời lượng</dt><dd>${fmtDuration(track.duration)}</dd></div>
          <div><dt>Kích thước</dt><dd>${fmtBytes(track.size_bytes)}</dd></div>
          <div><dt>Sample rate / Bit depth</dt><dd>${track.sample_rate ? `${esc(track.sample_rate)} Hz` : '—'} / ${track.bit_depth ? `${esc(track.bit_depth)} bit` : '—'}</dd></div>
        </dl>
      </div>`;
    return;
  }
  if (!result) {
    container.innerHTML = `<div class="empty-state">
      <h3>Chưa có kết quả</h3>
      <p>Chạy phân tích BALANCED để đo phổ, bit depth và toàn vẹn của tệp này.</p>
      <button type="button" class="wt-button wt-primary" data-action="analyze-track" data-path="${esc(track.path)}">Phân tích ngay</button>
    </div>`;
    return;
  }
  const claims = (result.claims && result.claims.container_assertions) || {};
  const rules = result.rules || {};
  const mastering = result.mastering || {};
  const depth = (rules.bit_depth && rules.bit_depth.measurements) || {};
  const ruleRows = Object.entries(rules).map(([key, rule]) => `
    <div class="rule-row">
      <div class="rule-row-head">
        <strong>${esc(RULE_LABELS[key] || key)}</strong>
        ${statusBadge(rule.status)}
      </div>
      <p>${esc(rule.explanation || '')}</p>
    </div>`).join('');
  container.innerHTML = `
    <div class="drawer-section">
      <h3>Kết luận</h3>
      <div class="stack-sm">
        <div class="row">${qualityBadge(quality)}${result.mode ? `<span class="badge tone-muted">${esc(result.mode)}</span>` : ''}</div>
        <p class="wt-description">${esc((quality && quality.summary) || '')}</p>
        ${quality && quality.evidence && quality.evidence.length ? `<ul class="evidence-list">${quality.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>
    <div class="drawer-section">
      <h3>Chỉ số &amp; thông số</h3>
      <dl class="detail-grid">
        <div><dt>Điểm bằng chứng</dt><dd>${result.score == null ? 'N/A' : `${esc(result.score)}/100`}</dd></div>
        <div><dt>Coverage</dt><dd>${typeof result.coverage === 'number' ? `${(result.coverage * 100).toFixed(1)}%` : '—'}</dd></div>
        <div><dt>Độ tin cậy kết luận</dt><dd>${esc((quality && quality.confidence) || '—')}</dd></div>
        <div><dt>Độ tin cậy điểm</dt><dd>${esc(result.assessment_confidence || '—')}</dd></div>
        <div><dt>Codec / Container</dt><dd>${esc((claims.codec || '—').toUpperCase())} / ${esc(claims.container || '—')}</dd></div>
        <div><dt>Sample rate khai báo</dt><dd>${claims.sample_rate ? `${esc(claims.sample_rate)} Hz` : '—'}</dd></div>
        <div><dt>Bit depth khai báo</dt><dd>${claims.bit_depth ? `${esc(claims.bit_depth)} bit` : '—'}</dd></div>
        <div><dt>Băng thông đo được</dt><dd>${result.spectral && result.spectral.observed_bandwidth_hz ? `${Math.round(result.spectral.observed_bandwidth_hz)} Hz` : '—'}</dd></div>
        <div><dt>Nguồn nghi ngờ</dt><dd>${quality && quality.suspected_source_sample_rate ? `${esc(quality.suspected_source_sample_rate)} Hz` : '—'}</dd></div>
      </dl>
      ${result.warnings && result.warnings.length ? `<div class="notice warn"><span>${esc(result.warnings.join(' · '))}</span></div>` : ''}
      <details class="drawer-details">
        <summary>Thông số kỹ thuật (LUFS, true peak, bit depth)</summary>
        <div class="drawer-details-body">
          <dl class="detail-grid">
            <div><dt>Integrated LUFS</dt><dd>${mastering.integrated_lufs ?? '—'}</dd></div>
            <div><dt>True peak (dBTP)</dt><dd>${mastering.true_peak_dbtp ?? '—'}</dd></div>
            <div><dt>LRA (LU)</dt><dd>${mastering.lra_lu ?? '—'}</dd></div>
            <div><dt>DR ước lượng</dt><dd>${mastering.dr_estimate ?? '—'}</dd></div>
            <div><dt>Sample peak (dBFS)</dt><dd>${mastering.sample_peak_dbfs ?? '—'}</dd></div>
            <div><dt>Crest factor (dB)</dt><dd>${mastering.crest_factor_db ?? '—'}</dd></div>
            <div><dt>Bit thấp luôn bằng 0</dt><dd>${Array.isArray(depth.zero_low_bits) ? esc(depth.zero_low_bits.join(', ')) : '—'}</dd></div>
            <div><dt>Độ sâu sử dụng</dt><dd>${Array.isArray(depth.observed_bit_usage) ? esc(depth.observed_bit_usage.join(', ')) : '—'}</dd></div>
          </dl>
          ${mastering.method || mastering.dr_method ? `<p class="wt-meta">${esc(mastering.method || mastering.dr_method || '')}</p>` : ''}
        </div>
      </details>
    </div>
    <div class="drawer-section">
      <h3>Bằng chứng theo hạng mục</h3>
      <div class="rule-list">${ruleRows}</div>
    </div>`;
}

function openApplyModal() {
  const plan = state.organizePlan;
  if (!plan) return;
  if (organizeMutationBlocked()) {
    toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
    return;
  }
  const readyItems = (plan.items || []).filter((item) => item.status === 'READY');
  if (!readyItems.length) {
    toast('Không có tệp nào sẵn sàng để áp dụng.', 'warn');
    return;
  }
  const dests = new Set(readyItems.map((item) => item.dest_path.split('/')[0]).filter(Boolean));
  const shown = readyItems.slice(0, 12);
  const modal = $('#modal');
  const content = $('#modal-content');
  if (!modal || !content) return;
  content.innerHTML = `
    <h2 id="modal-title">Áp dụng kế hoạch sắp xếp?</h2>
    <p>${readyItems.length} tệp sẽ được di chuyển/đổi tên vào ${dests.size} thư mục album. Không tệp nào bị ghi đè; journal được ghi trước mỗi lần di chuyển.</p>
    <div class="modal-summary">
      ${shown.map((item) => `<div><span>${esc(item.title || item.filename || item.original_path)}</span><span>${esc(item.dest_path || '')}</span></div>`).join('')}
    </div>
    ${readyItems.length > shown.length ? `<p class="modal-note">… và ${readyItems.length - shown.length} tệp khác.</p>` : ''}
    <p class="modal-note">Tệp thiếu metadata và nhóm trùng đích chưa xử lý sẽ được bỏ qua. Có thể hoàn tác bất cứ lúc nào trong “Lịch sử &amp; hoàn tác”.</p>
    <div class="modal-actions">
      <button class="btn ghost" type="button" data-close-modal>Huỷ</button>
      <button class="btn primary" type="button" data-action="confirm-apply" data-count="${readyItems.length}">Áp dụng ${readyItems.length} tệp</button>
    </div>`;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  const confirmBtn = $('[data-action="confirm-apply"]', content);
  if (confirmBtn) confirmBtn.focus();
}

async function applyOrganizePlan() {
  const plan = state.organizePlan;
  if (!plan) return;
  if (organizeMutationBlocked()) {
    toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
    return;
  }
  const ready = (plan.counts && plan.counts.READY) || 0;
  const dests = new Set((plan.items || [])
    .filter((item) => item.status === 'READY' && item.dest_path)
    .map((item) => item.dest_path.split('/')[0])
    .filter(Boolean));
  closeModal();
  state.organizeApplying = true;
  renderOrganizeView();
  try {
    const res = await api('/api/organize/apply', { method: 'POST', body: { plan_id: plan.plan_id } });
    const moved = Number(res.success_count != null ? res.success_count : ready) || ready;
    const moves = (plan.items || [])
      .filter((item) => item.status === 'READY' && item.original_path && item.dest_path)
      .map((item) => ({ from: item.original_path, to: item.dest_path }));
    if (moved > 0) {
      moves.forEach((move) => updatePlayerTrackPath(move.from, move.to));
      pushHistory(
        `Sắp xếp ${moved} tệp · ${dests.size} thư mục album`,
        'Đã ghi journal',
        'organize-rollback',
        'Hoàn tác sắp xếp',
        moves
      );
    }
    resetOrganizePlanState();
    state.organizeMessage = {
      tone: res.success ? 'success' : 'warn',
      title: res.success ? 'Đã áp dụng sắp xếp' : 'Áp dụng một phần',
      text: `${res.message || ''}${navidromeScanNote(res.navidrome_scan)}`,
      errors: res.errors || [],
    };
    toast(`${res.message || 'Đã áp dụng.'}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'warn', 8000);
    await refreshLibrary(true);
  } catch (e) {
    toast(e.message, 'danger');
  } finally {
    state.organizeApplying = false;
    if (state.view === 'organize') renderOrganizeView();
    else render();
  }
}

/* --------------------------------------------------------------------------
 * Action handlers
 * ------------------------------------------------------------------------ */
async function runAction(action, el, event) {
  switch (action) {
    case 'reload-app':
      window.location.reload();
      return;
    case 'refresh-library': {
      await refreshLibrary(true);
      toast('Đã làm mới thư viện.', 'ok');
      render();
      return;
    }
    case 'quality-filter': {
      state.qualityFilter = el.dataset.filter || 'all';
      state.qualityLimit = 100;
      syncHash(true);
      renderQualityView();
      return;
    }
    case 'library-filter': {
      state.libraryFilter = el.dataset.filter || 'all';
      state.libraryUnassignedLimit = 12;
      state.libraryAlbumLimit = LAZY_PAGE_SIZE.albums;
      state.libraryFolderLimit = LAZY_PAGE_SIZE.folders;
      state.libraryListLimit = LAZY_PAGE_SIZE.songs;
      renderLibraryView();
      return;
    }
    case 'show-more-unassigned':
      state.libraryUnassignedLimit += LAZY_PAGE_SIZE.unassigned;
      renderLibraryContent();
      return;
    case 'show-more-library-albums':
      state.libraryAlbumLimit += LAZY_PAGE_SIZE.albums;
      renderLibraryContent();
      return;
    case 'show-more-folders':
      state.libraryFolderLimit += LAZY_PAGE_SIZE.folders;
      renderLibraryContent();
      return;
    case 'library-sort': {
      const sort = el.dataset.sort;
      if (!['az', 'za', 'recent'].includes(sort)) return;
      state.librarySort = sort;
      state.libraryListLimit = LAZY_PAGE_SIZE.songs;
      renderLibrarySongs();
      return;
    }
    case 'show-more-library-songs':
      state.libraryListLimit += LAZY_PAGE_SIZE.songs;
      renderLibrarySongs();
      return;
    case 'set-library-mode': {
      const mode = el.dataset.mode || el.dataset.libraryMode;
      if (!['albums', 'artists', 'songs', 'folders'].includes(mode)) return;
      state.libraryMode = mode;
      state.albumId = null;
      state.artistId = null;
      state.folderPath = null;
      if (mode === 'songs') state.libraryListLimit = LAZY_PAGE_SIZE.songs;
      if (mode === 'albums') state.libraryAlbumLimit = LAZY_PAGE_SIZE.albums;
      if (mode === 'folders') state.libraryFolderLimit = LAZY_PAGE_SIZE.folders;
      state.libraryScroll = 0;
      syncHash(true);
      renderLibraryView();
      return;
    }
    case 'open-artist': {
      const id = el.dataset.artist;
      if (!id || !artistById(id)) return;
      state.libraryScroll = window.scrollY;
      state.artistId = id;
      state.albumId = null;
      state.folderPath = null;
      state.libraryMode = 'artists';
      syncHash();
      render();
      window.scrollTo(0, 0);
      return;
    }
    case 'open-folder': {
      const path = el.dataset.folder !== undefined ? el.dataset.folder : '';
      state.libraryScroll = window.scrollY;
      state.folderPath = path;
      state.albumId = null;
      state.artistId = null;
      state.libraryMode = 'folders';
      state.view = 'library';
      syncHash();
      render();
      window.scrollTo(0, 0);
      return;
    }
    case 'folder-back': {
      state.folderPath = null;
      state.libraryMode = 'folders';
      state.view = 'library';
      syncHash(true);
      render();
      window.scrollTo(0, state.libraryScroll || 0);
      return;
    }
    case 'open-track-duplicates':
      closeDrawer();
      state.albumId = null;
      state.artistId = null;
      state.folderPath = null;
      state.organizeMode = 'duplicates';
      state.view = 'organize';
      syncHash();
      render();
      window.scrollTo(0, 0);
      return;
    case 'load-duplicates':
      await loadDuplicates(true);
      return;
    case 'duplicates-tab':
      state.duplicatesTab = el.dataset.tab;
      state.duplicatesVisibleCount = 30;
      if (state.view === 'organize' && state.organizeMode === 'duplicates') renderOrganizeView();
      else renderLibraryView();
      return;
    case 'show-more-duplicates':
      state.duplicatesVisibleCount += 30;
      if (state.view === 'organize' && state.organizeMode === 'duplicates') renderOrganizeView();
      else renderLibraryView();
      return;
    case 'archive-byte-dupes': {
      const group = state.duplicates && state.duplicates.byte_duplicates && state.duplicates.byte_duplicates[Number(el.dataset.index)];
      if (!group) return;
      const toArchive = group.files.slice(1);
      if (!confirm(`Lưu trữ ${toArchive.length} bản trùng byte vào _Duplicates_Archive? Có thể hoàn tác.`)) return;
      try {
        const res = await api('/api/duplicates/archive-byte-dupes', { method: 'POST', body: { files_to_archive: toArchive } });
        toast(`${res.message || 'Đã lưu trữ.'}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'warn');
        if (res.archived_count) {
          clearOrganizePlanForExternalChange();
          pushHistory(`Lưu trữ ${res.archived_count} bản trùng byte`, 'Đã chuyển vào _Duplicates_Archive', 'rollback-dupes', 'Hoàn tác lưu trữ');
        }
        await refreshLibrary(true);
        await loadDuplicates(true);
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'rollback-dupes': {
      if (!confirm('Khôi phục các bản đã lưu trữ về vị trí cũ?')) return;
      try {
        const res = await api('/api/duplicates/rollback', { method: 'POST', body: {} });
        toast(`${res.message || 'Đã khôi phục.'}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'warn');
        if (res.restored_count) clearOrganizePlanForExternalChange();
        await refreshLibrary(true);
        await loadDuplicates(true);
        renderWorkspaceIfActive();
        renderHistoryPanel();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'duplicate-decision': {
      const key = el.dataset.key;
      if (!key) return;
      try {
        await api('/api/duplicates/decision', { method: 'POST', body: { group_key: key, decision: el.dataset.decision } });
        toast('Đã lưu quyết định cho nhóm.', 'ok');
        await loadDuplicates(true);
        if (state.trackPath) renderDuplicateContext();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'open-album': {
      const id = el.dataset.album;
      if (!id) return;
      state.libraryScroll = window.scrollY;
      state.albumId = id;
      state.artistId = null;
      state.folderPath = null;
      state.view = 'library';
      syncHash();
      render();
      window.scrollTo(0, 0);
      return;
    }
    case 'library-back':
    case 'back-library': {
      state.albumId = null;
      state.artistId = null;
      state.folderPath = null;
      state.libraryScroll = state.libraryScroll || 0;
      if (state.view !== 'library') state.view = 'library';
      syncHash(true);
      render();
      window.scrollTo(0, state.libraryScroll || 0);
      return;
    }
    case 'organize-mode': {
      const mode = el.dataset.mode || el.dataset.organizeMode;
      if (!['plan', 'duplicates'].includes(mode)) return;
      state.organizeMode = mode;
      state.organizeVisibleCount = LAZY_PAGE_SIZE.organize;
      syncHash(true);
      renderOrganizeView();
      return;
    }
    case 'scan-album': {
      const album = state.albumMap.get(el.dataset.album);
      if (album) await startAlbumScan(album);
      return;
    }
    case 'start-quality-scan':
      await startQualityScan();
      return;
    case 'cancel-job': {
      try {
        await api(`/api/scoring/jobs/${encodeURIComponent(el.dataset.jobId)}/cancel`, { method: 'POST', body: {} });
        toast('Đã gửi yêu cầu huỷ lượt quét.', 'warn');
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'resume-job': {
      const jobId = el.dataset.jobId;
      if (!jobId) return;
      try {
        const res = await api(`/api/scoring/jobs/${encodeURIComponent(jobId)}/resume`, {
          method: 'POST', body: {},
        });
        if (!res || !res.job_id) return;
        state.job = {
          id: res.job_id, status: 'QUEUED', total: 0, completed: 0, errors: 0,
          options: (state.job && state.job.options) || {},
        };
        startQualityPolling(res.job_id);
        if (state.view === 'quality') renderQualityView();
        toast('Đã tiếp tục lượt quét.', 'info');
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'load-more-quality':
      state.qualityLimit += 100;
      renderQualityTable();
      return;
    case 'open-track':
      openTrack(el.dataset.trackPath || el.dataset.openTrack);
      return;
    case 'toggle-drawer':
      toggleDrawer();
      return;
    case 'browse-tracks':
      browseTracks();
      return;
    case 'close-drawer':
    case 'close-inspector':
      closeDrawer();
      return;
    case 'queue-activate': {
      const record = (state.player.queues || []).find((queue) => queue.id === el.dataset.queueId);
      if (!record) return;
      syncActiveQueuePosition();
      if (state.player.activeQueueId === record.id && state.player.track) {
        playerToggle();
        renderQueuePanel();
        return;
      }
      playQueueRecord(record, null, true);
      return;
    }
    case 'queue-play-index': {
      const record = (state.player.queues || []).find((queue) => queue.id === el.dataset.queueId);
      if (!record) return;
      const index = Number(el.dataset.index);
      if (state.player.activeQueueId === record.id && state.player.track && state.player.index === index) {
        playerToggle();
        return;
      }
      playQueueRecord(record, index, true, 0);
      return;
    }
    case 'queue-remove-track': {
      const record = (state.player.queues || []).find((queue) => queue.id === el.dataset.queueId);
      if (!record) return;
      const index = Number(el.dataset.index);
      if (!Number.isInteger(index) || index < 0 || index >= record.paths.length) return;
      const p = state.player;
      const wasActive = record.id === p.activeQueueId;
      const currentPath = p.track ? p.track.path : null;
      const wasPlaying = p.playing;
      record.paths.splice(index, 1);
      if (!record.paths.length) {
        if (wasActive) stopPlayer();
        else p.queues = p.queues.filter((queue) => queue.id !== record.id);
        renderQueuePanel();
        persistPlayerState(true);
        return;
      }
      if (wasActive) {
        const allValid = record.paths.every((path) => state.trackMap.has(path));
        if (currentPath && record.paths.includes(currentPath) && allValid) {
          const tracks = record.paths.map((path) => state.trackMap.get(path));
          const newIndex = record.paths.indexOf(currentPath);
          p.queue = tracks;
          p.index = newIndex;
          p.track = tracks[newIndex] || p.track;
          record.index = newIndex;
          updatePlayerUI();
          updatePlayIndicators();
          updateWaveUI();
          renderQueuePanel();
          persistPlayerState(true);
          return;
        }
        if (currentPath && record.paths.includes(currentPath)) {
          const newIndex = record.paths.indexOf(currentPath);
          record.currentTime = p.currentTime;
          playQueueRecord(record, newIndex, wasPlaying, p.currentTime);
          return;
        }
        const newIndex = Math.min(index, record.paths.length - 1);
        record.index = newIndex;
        record.currentTime = 0;
        playQueueRecord(record, newIndex, wasPlaying, 0);
        return;
      }
      renderQueuePanel();
      persistPlayerState(true);
      return;
    }
    case 'queue-rename-start': {
      const record = (state.player.queues || []).find((queue) => queue.id === el.dataset.queueId);
      if (!record) return;
      state.queueRenamingId = record.id;
      state.queueRenameDraft = record.name;
      renderQueuePanel();
      const input = $('#queue-rename-input');
      if (input) { input.focus(); input.select(); }
      return;
    }
    case 'queue-rename-cancel':
      state.queueRenamingId = null;
      state.queueRenameDraft = '';
      renderQueuePanel();
      return;
    case 'queue-delete': {
      const record = (state.player.queues || []).find((queue) => queue.id === el.dataset.queueId);
      if (!record) return;
      const activeWillStop = record.id === state.player.activeQueueId && Boolean(state.player.track);
      const prompt = `Xóa hàng đợi “${record.name}”?${activeWillStop ? ' Nhạc đang phát sẽ dừng.' : ''}`;
      if (!confirm(prompt)) return;
      if (record.id === state.player.activeQueueId) stopPlayer();
      state.player.queues = state.player.queues.filter((queue) => queue.id !== record.id);
      if (state.queueRenamingId === record.id) {
        state.queueRenamingId = null;
        state.queueRenameDraft = '';
      }
      renderQueuePanel();
      persistPlayerState(true);
      toast('Đã xóa hàng đợi.', 'ok');
      return;
    }
    case 'player-toggle':
      playerToggle();
      return;
    case 'player-prev':
      playerPrev();
      return;
    case 'player-next':
      playerNext(false);
      return;
    case 'player-shuffle':
      toggleShuffle();
      return;
    case 'player-repeat':
      cycleRepeat();
      return;
    case 'player-details':
      if (state.player.track) openTrack(state.player.track.path);
      return;
    case 'play-toggle':
      togglePlay();
      return;
    case 'start-rename':
      startRename();
      return;
    case 'cancel-rename':
      resetRenameState();
      renderDrawerBody();
      return;
    case 'choose-duplicate-keeper':
      await chooseDuplicateKeeper(el);
      return;
    case 'retry-track':
      state.drawerLoading = true;
      state.drawerError = null;
      renderDrawer();
      loadTrackDetail(el.dataset.path);
      return;
    case 'drawer-tab':
      state.drawerTab = el.dataset.tab;
      if (state.metadataEditing) resetMetadataEditorState();
      if (state.renameEditing) resetRenameState();
      renderDrawerBody();
      if (state.drawerTab === 'audio' && state.trackPath) {
        const needsLoad = state.trackAnalysisPath !== state.trackPath
          || (!state.trackAnalysis && !state.trackAnalysisLoading && !state.trackAnalysisError);
        if (needsLoad) await loadTrackAnalysis(state.trackPath);
      }
      return;
    case 'reload-track-analysis':
      if (state.trackPath) await loadTrackAnalysis(state.trackPath, true);
      return;
    case 'set-spectrogram-channel':
      state.spectrogramChannel = ['left', 'right'].includes(el.dataset.channel) ? el.dataset.channel : 'all';
      renderDrawerBody();
      return;
    case 'edit-metadata':
      await openMetadataEditor();
      return;
    case 'recognize-track':
      await recognizeTrack();
      return;
    case 'apply-recognition':
      applyRecognitionCandidate(el.dataset.index);
      return;
    case 'recognition-index': {
      try {
        state.recognition = await api('/api/recognize/index', { method: 'POST', body: { force: false } });
        state.recognitionMessage = { tone: 'info', text: 'Đã bắt đầu lập chỉ mục thư viện trong nền.' };
        scheduleRecognitionPoll();
        toast('Đang lập chỉ mục thư viện…', 'info');
        if (state.view === 'settings') render();
        if (state.trackPath && state.metadataEditing) renderDrawerBody();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'refresh-recognition': {
      await loadRecognitionStatus();
      state.recognitionMessage = null;
      if (state.view === 'settings') render();
      toast('Đã cập nhật trạng thái nhận diện.', 'ok');
      return;
    }
    case 'save-acoustid': {
      const input = $('#settings-acoustid-key');
      const key = (input ? input.value : (state.recognitionKeyDraft || '')).trim();
      if (!key) {
        toast('Nhập AcoustID client key trước khi lưu.', 'warn');
        return;
      }
      try {
        state.recognition = await api('/api/recognize/config', { method: 'POST', body: { client_key: key } });
        state.recognitionKeyDraft = '';
        state.recognitionMessage = { tone: 'success', text: 'Đã lưu AcoustID client key.' };
        toast('Đã lưu AcoustID client key.', 'ok');
        if (state.view === 'settings') render();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'clear-acoustid': {
      if (!confirm('Xóa AcoustID client key đã lưu?')) return;
      try {
        state.recognition = await api('/api/recognize/config', { method: 'DELETE' });
        state.recognitionKeyDraft = '';
        state.recognitionMessage = { tone: 'info', text: 'Đã xóa AcoustID client key.' };
        toast('Đã xóa AcoustID client key.', 'info');
        if (state.view === 'settings') render();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'cancel-metadata':
      resetMetadataEditorState();
      renderDrawerBody();
      return;
    case 'analyze-track': {
      const path = el.dataset.path;
      state.trackBusy = true;
      renderDrawer();
      try {
        const result = await api('/api/scoring/analyze', { method: 'POST', body: { filepath: path, mode: 'BALANCED' } });
        const currentTrack = state.trackPath === path;
        if (currentTrack) state.drawerResult = result;
        await refreshLibrary(true);
        if (currentTrack) {
          const fresh = state.trackMap.get(path);
          if (fresh && state.trackDetail && state.trackDetail.track) state.trackDetail.track = fresh;
        }
        toast(`Đã phân tích: ${(result.quality && result.quality.label) || 'xong'}.`, 'ok');
        renderWorkspaceIfActive();
      } catch (e) {
        toast(e.message, 'danger');
      } finally {
        state.trackBusy = false;
        renderDrawer();
      }
      return;
    }
    case 'tag-quality':
    case 'tag-full': {
      const path = el.dataset.path;
      const mode = action === 'tag-full' ? 'full' : 'quality';
      state.trackBusy = true;
      renderDrawer();
      try {
        const res = await api('/api/tag/apply', { method: 'POST', body: { filepath: path, mode } });
        toast(`${res.message || (res.success ? 'Đã ghi tag.' : 'Không ghi được tag.')}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'danger', 8000);
        if (res.success) {
          clearOrganizePlanForExternalChange();
          await refreshLibrary(true);
          renderWorkspaceIfActive();
        }
      } catch (e) {
        toast(e.message, 'danger');
      } finally {
        state.trackBusy = false;
        renderDrawer();
      }
      return;
    }
    case 'revert-tag': {
      if (!confirm('Khôi phục metadata gốc đã sao lưu cho tệp này?')) return;
      const path = el.dataset.path;
      state.trackBusy = true;
      renderDrawer();
      try {
        const res = await api('/api/tag/revert', { method: 'POST', body: { filepath: path } });
        toast(`${res.message || (res.success ? 'Đã khôi phục tag.' : 'Không khôi phục được.')}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'danger', 8000);
        if (res.success) {
          clearOrganizePlanForExternalChange();
          await refreshLibrary(true);
          renderWorkspaceIfActive();
        }
      } catch (e) {
        toast(e.message, 'danger');
      } finally {
        state.trackBusy = false;
        renderDrawer();
      }
      return;
    }
    case 'open-spectrogram':
      openSpectrogram(el.dataset.path, el.dataset.title || '');
      return;
    case 'close-spectrogram':
      closeSpectrogram();
      return;
    case 'toggle-spectrogram-zoom':
      toggleSpectrogramZoom();
      return;
    case 'organize-filter':
      state.organizeFilter = el.dataset.filter;
      state.organizeVisibleCount = LAZY_PAGE_SIZE.organize;
      syncHash(true);
      renderOrganizeView();
      return;
    case 'organize-show-more':
      state.organizeVisibleCount += LAZY_PAGE_SIZE.organize;
      renderOrganizeGroups();
      return;
    case 'organize-edit': {
      if (organizeMutationBlocked()) {
        toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
        return;
      }
      state.editPath = el.dataset.path;
      const dest = el.dataset.dest || '';
      state.editValue = dest.split('/').pop() || '';
      renderOrganizeGroups();
      const input = $('#organize-edit-input');
      if (input) { input.focus(); input.select(); }
      return;
    }
    case 'organize-cancel-edit':
      state.editPath = null;
      state.editValue = '';
      renderOrganizeGroups();
      return;
    case 'organize-save-edit': {
      const plan = state.organizePlan;
      if (!plan) return;
      if (organizeMutationBlocked()) {
        toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
        return;
      }
      const input = $('#organize-edit-input');
      const filename = (input ? input.value : state.editValue).trim();
      try {
        const updated = await api('/api/organize/edit', { method: 'POST', body: { plan_id: plan.plan_id, original_path: el.dataset.path, filename } });
        if (state.organizePlan && state.organizePlan.plan_id === plan.plan_id) {
          state.organizePlan = updated;
          state.editPath = null;
          state.editValue = '';
          await refreshOrganizeConflicts();
          renderOrganizeView();
          toast('Đã lưu tên đề xuất.', 'ok');
        }
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'organize-quality-check':
      await startOrganizeQualityCheck();
      return;
    case 'organize-quality-cancel': {
      const job = state.organizeQualityJob;
      if (!job || !job.id) return;
      job.cancelRequested = true;
      renderOrganizeQualityStatus();
      try {
        await api(`/api/scoring/jobs/${encodeURIComponent(job.id)}/cancel`, { method: 'POST', body: {} });
      } catch (e) {
        job.cancelRequested = false;
        renderOrganizeQualityStatus();
        toast(e.message, 'danger');
      }
      return;
    }
    case 'organize-conflict-resolve':
      await resolveOrganizeConflict(el.dataset.dest || '', false);
      return;
    case 'organize-conflict-cleanup':
      await resolveOrganizeConflict(null, true);
      return;
    case 'organize-recognize':
      await recognizeOrganizeItem(el.dataset.path);
      return;
    case 'organize-recognition-close':
      state.organizeRecognition = null;
      renderOrganizeGroups();
      return;
    case 'organize-apply-recognition':
      await applyOrganizeRecognition(el.dataset.path, el.dataset.index);
      return;
    case 'organize-recognize-batch':
      await organizeBatchMissing();
      return;
    case 'organize-batch-cancel':
      if (state.organizeBatch) {
        state.organizeBatch.cancel = true;
        renderOrganizeBatchStatus();
      }
      return;
    case 'organize-apply':
      openApplyModal();
      return;
    case 'confirm-apply':
      await applyOrganizePlan();
      return;
    case 'organize-rollback': {
      if (organizeMutationBlocked()) {
        toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất.', 'warn');
        return;
      }
      if (!confirm('Khôi phục các tệp về vị trí trước lần sắp xếp gần nhất?')) return;
      const lastUndo = (state.historyLog || []).find((entry) => entry.action === 'organize-rollback' && entry.moves && entry.moves.length);
      state.organizeApplying = true;
      renderOrganizeView();
      try {
        const res = await api('/api/organize/rollback', { method: 'POST', body: {} });
        if (res.restored_count && lastUndo) {
          lastUndo.moves.forEach((move) => updatePlayerTrackPath(move.to, move.from));
        }
        resetOrganizePlanState();
        state.organizeMessage = {
          tone: res.success ? 'success' : 'warn',
          title: res.success ? 'Đã khôi phục vị trí cũ' : 'Khôi phục một phần',
          text: `${res.message || ''}${navidromeScanNote(res.navidrome_scan)}`,
          errors: res.errors || [],
        };
        toast(`${res.message || 'Đã khôi phục.'}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'warn', 8000);
        await refreshLibrary(true);
        renderHistoryPanel();
      } catch (e) {
        toast(e.message, 'danger');
      } finally {
        state.organizeApplying = false;
        if (state.view === 'organize') renderOrganizeView();
        else renderWorkspaceIfActive();
      }
      return;
    }
    case 'navidrome-save':
    case 'navidrome-test': {
      const draft = ensureSettingsDraft();
      draft.server_url = ($('#settings-server-url') || {}).value?.trim() || '';
      draft.username = ($('#settings-username') || {}).value?.trim() || '';
      state.settingsPassword = ($('#settings-password') || {}).value || '';
      const body = { server_url: draft.server_url, username: draft.username, password: state.settingsPassword };
      try {
        if (action === 'navidrome-save') {
          const res = await api('/api/navidrome/config', { method: 'POST', body });
          state.navidrome = res;
          state.settingsDraft = null;
          state.settingsPassword = '';
          state.navidromeTest = null;
          state.settingsMessage = { tone: 'success', text: 'Đã lưu kết nối. Mật khẩu chỉ lưu phía máy chủ.' };
          toast('Đã lưu cấu hình Navidrome.', 'ok');
        } else {
          const res = await api('/api/navidrome/test', { method: 'POST', body });
          state.navidromeTest = res;
          if (res.success) toast(res.message || 'Kết nối Navidrome thành công.', 'ok');
          else toast(res.message || 'Kết nối Navidrome thất bại.', 'danger');
        }
        updateSidebar();
        render();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'navidrome-disconnect': {
      if (!confirm('Xoá cấu hình kết nối Navidrome trên máy chủ?')) return;
      try {
        state.navidrome = await api('/api/navidrome/config', { method: 'DELETE' });
        state.navidromeTest = null;
        state.settingsDraft = null;
        state.settingsPassword = '';
        state.settingsMessage = { tone: 'info', text: 'Đã ngắt kết nối Navidrome.' };
        toast('Đã ngắt kết nối Navidrome.', 'info');
        updateSidebar();
        render();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'navidrome-scan': {
      const fullScan = Boolean($('#settings-full-scan') && $('#settings-full-scan').checked);
      try {
        const res = await api('/api/navidrome/scan', { method: 'POST', body: { full_scan: fullScan } });
        state.settingsMessage = { tone: res.success ? 'success' : 'warn', text: res.message || 'Đã gửi yêu cầu quét.' };
        toast(res.message || 'Đã gửi yêu cầu quét Navidrome.', res.success ? 'ok' : 'warn');
        render();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'navidrome-scan-status': {
      try {
        const res = await api('/api/navidrome/scan-status', { method: 'POST', body: {} });
        const text = res.success ? (res.scanning ? `Navidrome đang quét (${res.count ?? 0} mục).` : `Navidrome không quét (${res.count ?? 0} mục).`) : (res.message || res.error || 'Không lấy được trạng thái.');
        state.settingsMessage = { tone: res.success ? 'info' : 'warn', text };
        toast(text, res.success ? 'info' : 'warn');
        render();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'refresh-playlists':
      await loadPlaylists(true);
      return;
    case 'install-playlist': {
      try {
        const res = await api('/api/navidrome/smart-playlists/install', { method: 'POST', body: { playlists: [el.dataset.file] } });
        toast(`${res.message || 'Đã cài playlist.'}${navidromeScanNote(res.navidrome_scan)}`, res.success ? 'ok' : 'warn');
        await loadPlaylists(true);
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'rollback-all-tags': {
      if (!confirm('Khôi phục metadata gốc cho toàn bộ tệp đã ghi tag? Thao tác này có thể ảnh hưởng nhiều tệp.')) return;
      try {
        const res = await api('/api/tag/rollback-all', { method: 'POST', body: {} });
        toast(`${res.message || 'Đã khôi phục tag.'}${navidromeScanNote(res.navidrome_scan)}`, 'ok', 8000);
        if (res.reverted_count) clearOrganizePlanForExternalChange();
        await refreshLibrary(true);
        render();
        renderHistoryPanel();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    case 'refresh-status':
      try {
        await loadStatus();
        await refreshLibrary(true);
        toast('Đã làm mới thông tin.', 'ok');
        render();
      } catch (e) { toast(e.message, 'danger'); }
      return;
    case 'toggle-theme':
      toggleTheme();
      return;
    default:
      return;
  }
}

/* --------------------------------------------------------------------------
 * Event wiring
 * ------------------------------------------------------------------------ */
function bindEvents() {
  document.addEventListener('click', (event) => {
    const target = event.target;

    // History side panel.
    if (target.closest('[data-close-panel]')) {
      closePanels();
      return;
    }
    if (target.id === 'panel-backdrop') {
      closePanels();
      return;
    }
    const panelBtn = target.closest('[data-panel]');
    if (panelBtn) {
      event.preventDefault();
      openPanel(panelBtn.dataset.panel);
      return;
    }

    // Modals / backdrop close.
    if (target.id === 'spectrogram-modal') {
      closeSpectrogram();
      return;
    }
    if (target.id === 'modal') {
      closeModal();
      return;
    }
    if (target.closest('[data-close-modal]')) {
      closeModal();
      return;
    }

    // Top-level navigation and theme.
    const routeBtn = target.closest('[data-route]');
    if (routeBtn) {
      event.preventDefault();
      if (routeBtn.dataset.route === 'settings') navigate('settings');
      else navigate(routeBtn.dataset.route, { fromNav: true });
      return;
    }
    if (target.closest('#navidrome-pill')) {
      navigate('settings');
      return;
    }
    if (target.closest('#theme-toggle')) {
      toggleTheme();
      return;
    }

    // Primary music playback triggers in the library gallery/player rows.
    const playAlbumBtn = target.closest('[data-play-album]');
    if (playAlbumBtn) {
      event.preventDefault();
      playAlbum(playAlbumBtn.dataset.playAlbum);
      return;
    }
    const playArtistBtn = target.closest('[data-play-artist]');
    if (playArtistBtn) {
      event.preventDefault();
      playArtist(playArtistBtn.dataset.playArtist);
      return;
    }
    const playAlbumTrackEl = target.closest('[data-play-album-track]');
    if (playAlbumTrackEl && !target.closest('.row-more')) {
      event.preventDefault();
      const [albumId, indexRaw] = String(playAlbumTrackEl.dataset.playAlbumTrack || '').split(':');
      playAlbumTrack(albumId, Number(indexRaw));
      return;
    }
    const playArtistTrackEl = target.closest('[data-play-artist-track]');
    if (playArtistTrackEl && !target.closest('.row-more')) {
      event.preventDefault();
      const [artistId, indexRaw] = String(playArtistTrackEl.dataset.playArtistTrack || '').split(':');
      playArtistTrack(artistId, Number(indexRaw));
      return;
    }
    const playFolderBtn = target.closest('[data-play-folder]');
    if (playFolderBtn) {
      event.preventDefault();
      playFolder(playFolderBtn.dataset.playFolder || '');
      return;
    }
    const playFolderTrackEl = target.closest('[data-play-folder-track]');
    if (playFolderTrackEl && !target.closest('.row-more')) {
      event.preventDefault();
      playFolderTrack(Number(playFolderTrackEl.dataset.playFolderTrack));
      return;
    }
    const playSongEl = target.closest('[data-play-song]');
    if (playSongEl && !target.closest('.row-more')) {
      event.preventDefault();
      playSongByPath(playSongEl.dataset.playSong);
      return;
    }

    // Explicit action buttons/links.
    const actionEl = target.closest('[data-action]');
    if (actionEl) {
      event.preventDefault();
      runAction(actionEl.dataset.action, actionEl, event).catch((e) => toast(e.message || 'Lỗi thao tác', 'danger'));
      return;
    }

    // Generic track rows in quality tables.
    const trackRow = target.closest('tr[data-track-path], [data-track-row]');
    if (trackRow) {
      if (target.closest('input, select, button, a, label')) return;
      openTrack(trackRow.dataset.trackPath);
      return;
    }

    // Player progress seek.
    if (target.closest('#player-progress')) {
      const bar = target.closest('#player-progress');
      if (!state.player.track) return;
      const rect = bar.getBoundingClientRect();
      if (!rect.width) return;
      seekPlayer((event.clientX - rect.left) / rect.width);
      return;
    }

    // Waveform seek inside the inspector.
    if (target.closest('#waveform')) {
      if (!state.trackPath) return;
      const track = (state.trackDetail && state.trackDetail.track) || state.trackMap.get(state.trackPath);
      if (!track) return;
      const svg = target.closest('#waveform');
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const p = state.player;
      if (!p.track || p.track.path !== track.path) {
        const { queue, index, queueKey, queueName } = queueForTrack(track);
        playerStart(queue, index, { queueKey, queueName });
      }
      seekPlayer(ratio);
      return;
    }
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    if (event.key === 'Escape' && state.spectrogramPath) {
      event.preventDefault();
      closeSpectrogram();
      return;
    }
    if (event.key === 'Tab' && state.spectrogramPath) {
      const modal = $('#spectrogram-modal');
      if (!modal) return;
      const focusables = $$('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modal)
        .filter((node) => !node.disabled && node.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    const editing = Boolean(target && target.matches && (target.matches('input, textarea, select') || target.isContentEditable));
    if (event.key === 'Escape') {
      const modal = $('#modal');
      if (modal && !modal.hidden) {
        event.preventDefault();
        closeModal();
        return;
      }
      const backdrop = $('#panel-backdrop');
      if (backdrop && backdrop.classList.contains('show')) {
        event.preventDefault();
        closePanels();
        return;
      }
      if (state.drawerOpen && !editing) {
        event.preventDefault();
        closeDrawer();
        return;
      }
    }
    if (target && target.id === 'player-progress' && state.player.track) {
      const p = state.player;
      const duration = playerDuration();
      if (!duration) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 5 : -5;
        seekPlayer(((p.currentTime || 0) + delta) / duration);
        return;
      }
      if (event.key === 'Home') { event.preventDefault(); seekPlayer(0); return; }
      if (event.key === 'End') { event.preventDefault(); seekPlayer(1); return; }
    }
    if ((event.key === 'Enter' || event.key === ' ') && target && target.matches && target.matches('.gallery-track')) {
      event.preventDefault();
      target.click();
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && target && target.matches && target.matches('[data-track-path]')) {
      if (target.closest('button, a, input, select, textarea')) return;
      event.preventDefault();
      openTrack(target.dataset.trackPath);
      return;
    }
  });

  document.addEventListener('input', (event) => {
    const id = event.target.id;
    const value = event.target.value;
    if (id === 'library-search') {
      state.librarySearch = value;
      state.libraryUnassignedLimit = 12;
      state.libraryAlbumLimit = LAZY_PAGE_SIZE.albums;
      state.libraryFolderLimit = LAZY_PAGE_SIZE.folders;
      state.libraryListLimit = LAZY_PAGE_SIZE.songs;
      if (state.view === 'library' && !state.albumId && !state.artistId && state.folderPath === null) renderLibraryContent();
    } else if (id === 'drawer-picker-search') {
      state.drawerPickerSearch = value;
      const results = $('#drawer-picker-results');
      if (results) results.innerHTML = drawerPickerResultsHtml();
    } else if (id === 'rename-input') {
      state.renameDraft = value;
    } else if (id === 'queue-rename-input') {
      state.queueRenameDraft = value;
    } else if (id === 'quality-search') {
      state.qualitySearch = value;
      state.qualityLimit = 100;
      renderQualityTable();
    } else if (id === 'organize-search') {
      state.organizeSearch = value;
      state.organizeVisibleCount = LAZY_PAGE_SIZE.organize;
      renderOrganizeGroups();
    } else if (id === 'organize-edit-input') {
      state.editValue = value;
    } else if (id === 'organize-folder') {
      state.organizeFolder = value;
    } else if (id === 'organize-format') {
      state.organizeFormat = value;
      updatePatternPreview();
    } else if (id === 'quality-folder') {
      state.qualityFolder = value;
      const preview = $('#quality-scope-preview');
      if (preview) preview.textContent = scanScopeLabel(value);
    } else if (id === 'player-volume') {
      state.player.volume = Number(value);
      if (state.player.audio) state.player.audio.volume = Math.max(0, Math.min(1, state.player.volume / 100));
      schedulePlayerPersist();
    } else if (id === 'settings-server-url') {
      ensureSettingsDraft().server_url = value;
    } else if (id === 'settings-username') {
      ensureSettingsDraft().username = value;
    } else if (id === 'settings-password') {
      state.settingsPassword = value;
    } else if (id === 'settings-acoustid-key') {
      state.recognitionKeyDraft = value;
    } else if (state.metadataDraft && event.target.dataset.metaField) {
      state.metadataDraft[event.target.dataset.metaField] = value;
    }
  });

  document.addEventListener('change', (event) => {
    const id = event.target.id;
    if (id === 'quality-mode') state.qualityMode = event.target.value;
    else if (id === 'quality-concurrency') state.qualityConcurrency = event.target.value;
    else if (id === 'quality-sort') {
      state.qualitySort = event.target.value;
      renderQualityTable();
    } else if (id === 'library-filter') {
      state.libraryFilter = event.target.value || 'all';
      state.libraryUnassignedLimit = 12;
      state.libraryAlbumLimit = LAZY_PAGE_SIZE.albums;
      state.libraryFolderLimit = LAZY_PAGE_SIZE.folders;
      state.libraryListLimit = LAZY_PAGE_SIZE.songs;
      if (state.view === 'library' && !state.albumId && !state.artistId && state.folderPath === null) renderLibraryContent();
    } else if (id === 'library-sort-select') {
      const sort = event.target.value;
      if (['az', 'za', 'recent'].includes(sort)) {
        state.librarySort = sort;
        state.libraryListLimit = LAZY_PAGE_SIZE.songs;
        renderLibrarySongs();
      }
    } else if (id === 'organize-quality-only') {
      state.organizeQualityOnly = event.target.checked;
      renderOrganizeGroups();
    } else if (id === 'rec-enabled') updateRecognitionSetting('enabled', event.target.checked);
    else if (id === 'rec-auto-index') updateRecognitionSetting('auto_index', event.target.checked);
    else if (id === 'rec-auto-recognize') updateRecognitionSetting('auto_recognize', event.target.checked);
    else if (id === 'rec-online') updateRecognitionSetting('online_lookup', event.target.checked);
  });

  document.addEventListener('submit', async (event) => {
    if (event.target.id === 'metadata-form') {
      event.preventDefault();
      await saveMetadataEditor();
      return;
    }
    if (event.target.id === 'rename-form') {
      event.preventDefault();
      await saveRename();
      return;
    }
    if (event.target.id === 'queue-rename-form') {
      event.preventDefault();
      saveQueueRename();
      return;
    }
    if (event.target.id !== 'organize-form') return;
    event.preventDefault();
    if (state.organizeBusy) return;
    if (organizeMutationBlocked()) {
      toast('Đang xử lý thao tác sắp xếp khác; hãy đợi hoàn tất trước khi tạo kế hoạch mới.', 'warn');
      return;
    }
    state.organizeFolder = ($('#organize-folder') || {}).value ?? state.organizeFolder;
    state.organizeFormat = ($('#organize-format') || {}).value ?? state.organizeFormat;
    state.organizeBusy = true;
    resetOrganizePlanState();
    state.organizeMessage = null;
    renderOrganizeView();
    try {
      const folder = state.organizeFolder.trim();
      const plan = await api('/api/organize/preview', {
        method: 'POST',
        body: { folder, filename_format: state.organizeFormat },
      });
      state.organizePlan = plan;
      state.organizeFilter = 'all';
      state.editPath = null;
      state.editValue = '';
      await refreshOrganizeConflicts();
      toast(`Đã tạo kế hoạch cho ${plan.total} tệp.`, 'ok');
    } catch (e) {
      state.organizeMessage = { tone: 'danger', title: 'Không xem trước được', text: e.message };
      toast(e.message, 'danger');
    } finally {
      state.organizeBusy = false;
      if (state.view === 'organize') renderOrganizeView();
    }
  });

  const handleLocationChange = () => {
    const hash = location.hash || '';
    if (hash === lastRoutedHash) return;
    applyLocationHash();
  };
  window.addEventListener('popstate', handleLocationChange);
  window.addEventListener('hashchange', handleLocationChange);
}

async function init() {
  initPlayer();
  bindEvents();
  updateThemeLabel();
  try {
    await Promise.all([loadStatus(), loadLibrary(false), loadRecognitionStatus()]);
  } catch (e) {
    renderFatal(e);
    return;
  }
  restorePlayerState();
  applyLocationHash();
  updatePlayerUI();
  updatePlayIndicators();
  updateWaveUI();
}

init();
