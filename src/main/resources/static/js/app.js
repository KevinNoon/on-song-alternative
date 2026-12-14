import { api } from './api.js';
import { renderSheet } from './render.js';
import { keyChoices, transposeKey, viewKeys } from './transpose.js';
import { debounce, errorText, formatDate, h, toast } from './ui.js';
import {
  clearOfflineData, currentUser, flushPendingPreferences, loadSetlistBundle, savePreferences, savedSetlist,
} from './offline.js';

const $ = (sel) => document.querySelector(sel);
const app = $('#app');
const settings = loadSettings();
let me = null;
let wakeLock = null;
let scroller = null;

// ---------- global display settings (per device) ----------
function loadSettings() {
  const defaults = { fontSize: 20, dark: matchMedia('(prefers-color-scheme: dark)').matches, chords: true, columns: 'auto' };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('chordbook.settings')) };
  } catch {
    return defaults;
  }
}
function saveSettings() {
  localStorage.setItem('chordbook.settings', JSON.stringify(settings));
  applySettings();
}
function applySettings() {
  document.documentElement.classList.toggle('dark', settings.dark);
  document.documentElement.style.setProperty('--sheet-font', `${settings.fontSize}px`);
  document.documentElement.classList.toggle('hide-chords', !settings.chords);
  document.documentElement.dataset.columns = settings.columns;
  $('meta[name=theme-color]').content = settings.dark ? '#131a2b' : '#ffffff';
  applyColours();
}

// ---------- custom colours (per device, separately for light and dark mode) ----------
const COLOUR_FIELDS = [
  { key: 'chord', label: 'Chords', prop: '--chord', fallback: '--chord' },
  { key: 'lyric', label: 'Lyrics', prop: '--lyric', fallback: '--fg' },
  { key: 'section', label: 'Section headings', prop: '--section', fallback: '--accent' },
  { key: 'background', label: 'Song background', prop: '--sheet-bg', fallback: '--surface' },
  { key: 'accent', label: 'Buttons and highlights', prop: '--accent', fallback: '--accent' },
];
const CHORD_SWATCHES = {
  light: ['#4338ca', '#1d4ed8', '#dc2626', '#15803d', '#c2410c', '#7e22ce', '#0f172a'],
  dark: ['#a5b4fc', '#7cb3ff', '#f87171', '#4ade80', '#fb923c', '#d8b4fe', '#f8fafc'],
};
const colourMode = () => (settings.dark ? 'dark' : 'light');

function applyColours() {
  const root = document.documentElement.style;
  const custom = settings.colours?.[colourMode()] ?? {};
  for (const f of COLOUR_FIELDS) {
    if (custom[f.key]) root.setProperty(f.prop, custom[f.key]);
    else root.removeProperty(f.prop);
  }
  if (custom.accent) root.setProperty('--accent-soft', `color-mix(in srgb, ${custom.accent} 14%, var(--surface))`);
  else root.removeProperty('--accent-soft');
}

/** The colour currently in effect for a field, as #rrggbb for the colour input. */
function currentColour(field) {
  const custom = settings.colours?.[colourMode()]?.[field.key];
  if (custom) return custom;
  const probe = h('span', { style: `color: var(${field.fallback})` });
  document.body.append(probe);
  const [r, g, b] = getComputedStyle(probe).color.match(/\d+/g).map(Number);
  probe.remove();
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function setColour(key, value) {
  const mode = colourMode();
  settings.colours = { ...settings.colours, [mode]: { ...settings.colours?.[mode] } };
  if (value) settings.colours[mode][key] = value;
  else delete settings.colours[mode][key];
  saveSettings();
}

const isLeader = () => me?.role === 'LEADER';

// ---------- screen wake lock (keeps the display on while a song is open) ----------
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
    }
  } catch { /* not supported or denied: harmless */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && location.hash.startsWith('#/song/')) keepAwake(true);
});

// ---------- auto-scroll ----------
function stopScroll() {
  if (scroller) cancelAnimationFrame(scroller.frame);
  scroller = null;
  $('#scroll-btn')?.classList.remove('active');
}
function startScroll(speed) {
  stopScroll();
  const pxPerSecond = speed * 6;
  let last = performance.now();
  let carry = 0;
  const step = (now) => {
    carry += ((now - last) / 1000) * pxPerSecond;
    last = now;
    const whole = Math.floor(carry);
    if (whole >= 1) {
      window.scrollBy(0, whole);
      carry -= whole;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1) return stopScroll();
    scroller.frame = requestAnimationFrame(step);
  };
  scroller = { frame: requestAnimationFrame(step) };
  $('#scroll-btn')?.classList.add('active');
}

// ---------- screens ----------
async function libraryScreen(query = sessionStorage.getItem('chordbook.q') || '') {
  keepAwake(false);
  const list = h('ul', { class: 'song-list', 'aria-live': 'polite' });
  const search = h('input', {
    type: 'search', placeholder: 'Search title, artist or CCLI #', value: query,
    'aria-label': 'Search songs', autocomplete: 'off',
  });
  const load = async (q) => {
    sessionStorage.setItem('chordbook.q', q);
    try {
      const page = await api.searchSongs(q);
      list.replaceChildren(...(page.items.length ? page.items.map((s) =>
        h('li', {}, h('a', { href: `#/song/${s.id}` },
          h('span', { class: 'title' }, s.title),
          h('span', { class: 'meta' }, s.artist || '\u00a0'),
          s.key && h('span', { class: 'pill', title: `Key ${s.key}` }, s.key))))
        : [h('li', { class: 'empty' }, q ? 'No songs match.' : 'No songs yet.')]));
    } catch (e) {
      toast(errorText(e), true);
    }
  };
  search.addEventListener('input', debounce(() => load(search.value.trim()), 200));

  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('img', { class: 'brand-mark', src: '/icons/icon.svg', alt: '' }),
      h('h1', {}, 'Songs'),
      h('div', { class: 'actions' },
        h('a', { class: 'btn primary', href: '#/setlists' }, 'Setlists'),
        isLeader() && h('a', { class: 'btn', href: '#/new' }, 'New song'),
        isLeader() && h('a', { class: 'btn ghost', href: '#/import' }, 'Import'),
        isLeader() && h('a', { class: 'btn ghost', href: '#/users' }, 'Users'),
        h('button', { class: 'btn ghost', 'aria-label': 'Toggle dark mode',
          onclick: () => { settings.dark = !settings.dark; saveSettings(); } }, 'Dark'),
        h('a', { class: 'btn ghost', href: '#/account' }, 'Account'),
        h('button', { class: 'btn ghost', onclick: () => Promise.allSettled([api.logout(), clearOfflineData()]).finally(() => { location.href = '/login.html?logout'; }) },
          'Sign out'))),
    h('main', { class: 'library' }, search, list));
  await load(query);
}

async function songScreen(id) {
  let song;
  let prefs;
  try {
    [song, prefs] = await Promise.all([api.song(id), api.preferences(id)]);
  } catch (e) {
    toast(errorText(e), true);
    location.hash = '#/';
    return;
  }
  mountSongView({ song, prefs, backHref: '#/' });
}

/**
 * Renders a song with its controls. Used for a single song and for each song of a setlist in performance mode.
 * `bandTranspose` is the setlist's key change for everyone; personal transpose and capo apply on top.
 * `nav` (performance mode) supplies position text and previous/next handlers.
 */
function mountSongView({ song, prefs, backHref, bandTranspose = 0, itemNotes = null, nav = null, onPrefs = null }) {
  keepAwake(true);
  const id = song.id;
  const scrollKey = `chordbook.scroll.${id}`;
  let scrollSpeed = Number(localStorage.getItem(scrollKey)) || 5;

  const keyLabel = h('button', { class: 'key-label', type: 'button', 'aria-label': 'Choose key', onclick: () => openKeyPicker() });
  const capoLabel = h('span', { class: 'capo-label' });
  const sheetHost = h('div', { class: 'sheet-host' });
  const notesBox = h('textarea', { class: 'notes-input', rows: 3, placeholder: 'Your private notes for this song' });
  notesBox.value = prefs.notes ?? '';
  const notesView = h('div', { class: 'notes-view' });

  const persist = debounce(async () => {
    try {
      prefs = await savePreferences(id, prefs);
      onPrefs?.(prefs);
    } catch (e) {
      toast(`Couldn't save your settings: ${errorText(e)}`, true);
    }
  }, 500);

  const draw = () => {
    const v = viewKeys(song.key, bandTranspose + prefs.transpose, prefs.capo, prefs.spelling ?? null);
    const total = bandTranspose + prefs.transpose;
    keyLabel.textContent = v.soundingKey ? `Key ${v.soundingKey}` : (total ? signed(total) : 'Key –');
    capoLabel.textContent = prefs.capo ? `Capo ${prefs.capo}${v.shapeKey ? ` (${v.shapeKey} shapes)` : ''}` : 'No capo';
    sheetHost.replaceChildren(renderSheet(song.sheet, { shift: v.shapeShift, useFlats: v.useFlats }));
    notesView.textContent = [itemNotes, prefs.notes].filter(Boolean).join('\n');
    notesView.hidden = !itemNotes && !prefs.notes;
  };
  const change = (patch) => {
    prefs = { ...prefs, ...patch };
    draw();
    persist();
  };

  // Tap "Key" to jump straight to any key; keys with two names (C#/Db) offer both, and the choice of name
  // also decides whether chords are written with sharps or flats. Saved as this user's personal settings.
  const openKeyPicker = () => {
    const original = transposeKey(song.key, bandTranspose);
    const current = viewKeys(song.key, bandTranspose + prefs.transpose, 0, prefs.spelling ?? null).soundingKey;
    const isCurrent = (c) => c.transpose === prefs.transpose && (!current || c.key === current);
    const pick = (patch) => { change(patch); dialog.close(); };
    const dialog = h('dialog', { class: 'key-picker', 'aria-label': 'Choose key',
      onclose: () => dialog.remove(),
      onclick: (e) => { if (e.target === dialog) dialog.close(); } },
      h('div', { class: 'key-picker-body' },
        h('h2', {}, 'Choose key'),
        h('div', { class: 'key-grid' }, keyChoices(song.key, bandTranspose).map((group) =>
          h('div', { class: `key-cell${group.length > 1 ? ' pair' : ''}` }, group.map((c) =>
            h('button', { type: 'button', class: `btn key-choice${isCurrent(c) ? ' current' : ''}`,
              'aria-pressed': String(isCurrent(c)),
              onclick: () => pick({ transpose: c.transpose, spelling: c.spelling }) },
              c.key, c.transpose === 0 && c.key === original ? h('small', {}, 'original') : null))))),
        h('div', { class: 'key-picker-actions' },
          h('button', { type: 'button', class: 'btn', onclick: () => pick({ transpose: 0, spelling: null }) },
            original ? `Original (${original})` : 'Original'),
          h('button', { type: 'button', class: 'btn primary', onclick: () => dialog.close() }, 'Close'))));
    document.body.append(dialog);
    dialog.showModal();
  };

  const settingsPanel = h('div', { class: 'panel', hidden: true },
    h('label', {}, 'Capo ',
      h('select', { 'aria-label': 'Capo', onchange: (e) => change({ capo: Number(e.target.value) }) },
        Array.from({ length: 12 }, (_, i) => h('option', { value: i, selected: i === prefs.capo }, i ? `Fret ${i}` : 'None')))),
    h('label', {}, 'Scroll speed ',
      h('input', { type: 'range', min: 1, max: 20, value: scrollSpeed, 'aria-label': 'Scroll speed',
        oninput: (e) => {
          scrollSpeed = Number(e.target.value);
          localStorage.setItem(scrollKey, scrollSpeed);
          if (scroller) startScroll(scrollSpeed);
        } })),
    h('label', {}, 'Columns ',
      h('select', { 'aria-label': 'Columns', onchange: (e) => { settings.columns = e.target.value; saveSettings(); } },
        [['auto', 'Auto (2 on tablets)'], ['1', 'One'], ['2', 'Two']].map(([v, t]) => h('option', { value: v, selected: v === settings.columns }, t)))),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: settings.chords,
        onchange: (e) => { settings.chords = e.target.checked; saveSettings(); } }), ' Show chords'),
    h('a', { class: 'btn', href: '#/colours' }, 'Colours…'),
    h('label', { class: 'notes-label' }, 'My notes', notesBox));
  notesBox.addEventListener('input', debounce(() => change({ notes: notesBox.value }), 400));

  const meta = [song.artist, song.tempo && `${song.tempo} bpm`, song.time].filter(Boolean).join(' · ');
  const main = h('main', { class: 'song', onclick: () => scroller && stopScroll() },
    h('div', { class: 'song-info' }, keyLabel, capoLabel),
    notesView,
    sheetHost,
    song.copyright || song.ccliNumber
      ? h('footer', { class: 'credits' }, [song.copyright, song.ccliNumber && `CCLI Song # ${song.ccliNumber}`]
        .filter(Boolean).join(' · '))
      : null,
    nav?.nextTitle ? h('div', { class: 'up-next' }, 'Next: ', h('strong', {}, nav.nextTitle)) : null);
  if (nav) addSwipe(main, nav);

  app.replaceChildren(
    h('header', { class: 'topbar song-top' },
      h('a', { class: 'btn icon', href: backHref, 'aria-label': 'Back' }, '‹'),
      h('div', { class: 'song-heading' },
        h('h1', {}, song.title),
        h('div', { class: 'meta' }, [nav?.position, meta].filter(Boolean).join(' · '))),
      nav?.offline ? h('span', { class: 'badge', title: 'Showing the copy saved on this device' }, 'Offline') : null,
      !nav && isLeader() && h('a', { class: 'btn', href: `#/edit/${id}` }, 'Edit')),
    main,
    settingsPanel,
    h('nav', { class: 'toolbar', 'aria-label': 'Song controls' },
      nav && h('div', { class: 'group' },
        h('button', { class: 'btn', 'aria-label': 'Previous song', disabled: !nav.prev, onclick: () => nav.prev?.() }, '⏮'),
        h('button', { class: 'btn', 'aria-label': 'Next song', disabled: !nav.next, onclick: () => nav.next?.() }, '⏭')),
      h('div', { class: 'group' },
        h('button', { class: 'btn', 'aria-label': 'Transpose down', onclick: () => change({ transpose: wrap(prefs.transpose - 1), spelling: null }) }, '♭'),
        h('button', { class: 'btn', 'aria-label': 'Choose key', onclick: () => openKeyPicker() }, 'Key'),
        h('button', { class: 'btn', 'aria-label': 'Transpose up', onclick: () => change({ transpose: wrap(prefs.transpose + 1), spelling: null }) }, '♯')),
      h('div', { class: 'group' },
        h('button', { class: 'btn', 'aria-label': 'Smaller text', onclick: () => { settings.fontSize = Math.max(12, settings.fontSize - 2); saveSettings(); } }, 'A−'),
        h('button', { class: 'btn', 'aria-label': 'Larger text', onclick: () => { settings.fontSize = Math.min(48, settings.fontSize + 2); saveSettings(); } }, 'A+')),
      h('div', { class: 'group' },
        h('button', { class: 'btn', id: 'scroll-btn', 'aria-label': 'Auto-scroll',
          onclick: (e) => { e.stopPropagation(); scroller ? stopScroll() : startScroll(scrollSpeed); } }, '▶'),
        h('button', { class: 'btn', 'aria-label': 'Dark mode', onclick: () => { settings.dark = !settings.dark; saveSettings(); } }, 'Dark'),
        h('button', { class: 'btn', 'aria-label': 'More settings', 'aria-expanded': 'false',
          onclick: (e) => {
            settingsPanel.hidden = !settingsPanel.hidden;
            e.currentTarget.setAttribute('aria-expanded', String(!settingsPanel.hidden));
          } }, '⋯'))));
  draw();
  window.scrollTo(0, 0);
}

function addSwipe(target, nav) {
  let start = null;
  target.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  target.addEventListener('touchend', (e) => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 2) return;
    if (dx < 0) nav.next?.(); else nav.prev?.();
  }, { passive: true });
}

// ---------- performance mode ----------
let performance$ = null; // { id, bundle, offline } cached while moving between songs of one setlist

async function playScreen(setlistId, index) {
  if (performance$?.id !== setlistId) {
    try {
      const { bundle, offline } = await loadSetlistBundle(setlistId);
      performance$ = { id: setlistId, bundle, offline: offline || !navigator.onLine };
    } catch (e) {
      toast(errorText(e), true);
      location.hash = '#/setlists';
      return;
    }
  }
  const { bundle, offline } = performance$;
  if (bundle.items.length === 0) {
    toast('This setlist has no songs yet');
    location.hash = `#/setlist/${setlistId}`;
    return;
  }
  const i = Math.min(Math.max(index, 0), bundle.items.length - 1);
  const item = bundle.items[i];
  const go = (n) => { location.hash = `#/play/${setlistId}/${n}`; };
  mountSongView({
    song: item.song,
    prefs: item.preferences,
    bandTranspose: item.transpose,
    itemNotes: item.notes,
    backHref: `#/setlist/${setlistId}`,
    onPrefs: (p) => { item.preferences = p; },
    nav: {
      position: `${i + 1} of ${bundle.items.length}`,
      offline,
      nextTitle: bundle.items[i + 1]?.song.title,
      prev: i > 0 ? () => go(i - 1) : null,
      next: i < bundle.items.length - 1 ? () => go(i + 1) : null,
    },
  });
  currentNav = { prev: i > 0 ? () => go(i - 1) : null, next: i < bundle.items.length - 1 ? () => go(i + 1) : null };
}
let currentNav = null;

const wrap = (n) => (n > 11 ? n - 12 : n < -11 ? n + 12 : n);
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

async function editScreen(id) {
  keepAwake(false);
  if (!isLeader()) { location.hash = '#/'; return; }
  let song = null;
  if (id) {
    try { song = await api.song(id); } catch (e) { toast(errorText(e), true); location.hash = '#/'; return; }
  }
  const source = h('textarea', { class: 'editor', spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'ChordPro source' });
  source.value = song?.source ?? '{title: }\n{artist: }\n{key: }\n{capo: 0}\n\n{comment: Verse 1}\n[G]Lyrics go [C]here\n';
  const save = async () => {
    try {
      const saved = id ? await api.updateSong(id, source.value) : await api.createSong(source.value);
      toast('Saved');
      location.hash = `#/song/${saved.id}`;
    } catch (e) {
      toast(e.status === 409 && e.body?.existingId
        ? `${e.message}. Open the existing song from the library.` : errorText(e), true);
    }
  };
  const remove = async () => {
    if (!confirm(`Delete "${song.title}" for everyone?`)) return;
    try { await api.deleteSong(id); toast('Deleted'); location.hash = '#/'; } catch (e) { toast(errorText(e), true); }
  };
  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: id ? `#/song/${id}` : '#/', 'aria-label': 'Cancel' }, '‹'),
      h('h1', {}, id ? 'Edit song' : 'New song'),
      h('div', { class: 'actions' },
        id && h('button', { class: 'btn danger', onclick: remove }, 'Delete'),
        h('button', { class: 'btn primary', onclick: save }, 'Save'))),
    h('main', { class: 'edit' },
      h('p', { class: 'hint' }, 'ChordPro format: put chords in square brackets before the syllable, e.g. ',
        h('code', {}, 'A[G]mazing [C]grace'), '. Section headings: ', h('code', {}, '{comment: Chorus}'), '.'),
      source));
}

function importScreen() {
  keepAwake(false);
  if (!isLeader()) { location.hash = '#/'; return; }
  // No `accept` filter: iPadOS greys out extensions it has no file type for (.cho, .chordpro, .pro),
  // so any file can be picked and the server reports unsupported ones per file.
  const input = h('input', { type: 'file', multiple: true });
  const results = h('ul', { class: 'import-results', 'aria-live': 'polite' });
  const previewHost = h('div', { class: 'pdf-preview' });
  const button = h('button', { class: 'btn primary', disabled: true }, 'Import');
  input.addEventListener('change', () => { button.disabled = input.files.length === 0; });

  const showResults = (outcome) => {
    results.append(...outcome.map((r) => h('li', { class: r.status.toLowerCase() },
      h('strong', {}, { CREATED: 'Added', DUPLICATE: 'Already in library', FAILED: 'Failed' }[r.status]), ' ',
      r.songId ? h('a', { href: `#/song/${r.songId}` }, r.title ?? r.fileName) : r.fileName,
      r.message && r.status === 'FAILED' ? h('div', { class: 'meta' }, r.message) : null)));
    const added = outcome.filter((r) => r.status === 'CREATED').length;
    toast(`${added} of ${outcome.length} added`);
  };

  button.addEventListener('click', async () => {
    const files = [...input.files];
    const pdfs = files.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
    const others = files.filter((f) => !pdfs.includes(f));
    button.disabled = true;
    button.textContent = 'Reading…';
    results.replaceChildren();
    previewHost.replaceChildren();
    try {
      if (others.length) showResults(await api.importFiles(others));
      for (const pdf of pdfs) previewHost.append(await pdfPreview(pdf, showResults));
    } catch (e) {
      toast(errorText(e), true);
    } finally {
      button.textContent = 'Import';
      button.disabled = false;
    }
  });
  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: '#/', 'aria-label': 'Back to songs' }, '‹'),
      h('h1', {}, 'Import songs')),
    h('main', { class: 'import' },
      h('ul', { class: 'hint' },
        h('li', {}, 'SongSelect: download each song\'s ChordPro file (or lyrics .txt).'),
        h('li', {}, 'Chord sheets with chords on the line above the lyrics: .txt or PDF. A PDF can hold many songs; '
          + 'you\'ll see each song first so you can check the titles before importing.')),
      input, button, previewHost, results));
}

/** Shows the songs found in one PDF; the leader edits titles, unticks songs, then imports. */
async function pdfPreview(file, showResults) {
  const songs = await api.previewPdf(file);
  const wrap = h('section', { class: 'pdf-file' }, h('h2', {}, `${file.name}: ${songs.length} song${songs.length === 1 ? '' : 's'} found`));
  if (!songs.length) {
    wrap.append(h('p', { class: 'hint' }, 'No songs found. If this PDF is a scan (a picture of the page), it has no text to read.'));
    return wrap;
  }
  const rows = songs.map((s) => {
    const include = h('input', { type: 'checkbox', checked: !s.existingSongId, 'aria-label': `Import ${s.title}` });
    const title = h('input', { value: s.title, 'aria-label': 'Title', maxlength: 200 });
    const source = h('textarea', { class: 'editor small', spellcheck: 'false', 'aria-label': `ChordPro for ${s.title}` });
    source.value = s.source;
    title.addEventListener('input', () => {
      source.value = source.value.replace(/^\{title:[^}]*\}/m, `{title: ${title.value.trim()}}`);
    });
    const row = h('li', {},
      h('div', { class: 'pdf-song-head' }, include, title,
        h('span', { class: 'meta' }, `page ${s.page}`),
        s.chordLines === 0 ? h('span', { class: 'meta warn' }, 'no chords found') : null,
        s.existingSongId ? h('a', { class: 'meta warn', href: `#/song/${s.existingSongId}` }, 'already in library') : null),
      h('details', {}, h('summary', {}, 'Check or edit'), source));
    return { include, source, row };
  });
  const go = h('button', { class: 'btn primary' }, 'Import ticked songs');
  go.addEventListener('click', async () => {
    const chosen = rows.filter((r) => r.include.checked).map((r) => r.source.value);
    if (!chosen.length) { toast('Tick at least one song', true); return; }
    go.disabled = true;
    try {
      showResults(await api.importSources(chosen));
      wrap.remove();
    } catch (e) {
      toast(errorText(e), true);
      go.disabled = false;
    }
  });
  wrap.append(h('ol', { class: 'pdf-songs' }, rows.map((r) => r.row)), go);
  return wrap;
}

function usersScreen() {
  keepAwake(false);
  if (!isLeader()) { location.hash = '#/'; return; }
  const list = h('ul', { class: 'user-list' });
  const roleSelect = (value, onchange) => h('select', { 'aria-label': 'Role', onchange },
    h('option', { value: 'MEMBER', selected: value === 'MEMBER' }, 'Member'),
    h('option', { value: 'LEADER', selected: value === 'LEADER' }, 'Leader'));

  const load = async () => {
    try {
      const users = await api.users();
      list.replaceChildren(...users.map((u) => {
        const self = u.username === me.username;
        return h('li', {},
          h('div', { class: 'who' },
            h('strong', {}, u.displayName), ' ', h('span', { class: 'meta' }, `@${u.username}${self ? ' (you)' : ''}`)),
          h('div', { class: 'user-actions' },
            self ? h('span', { class: 'meta' }, u.role === 'LEADER' ? 'Leader' : 'Member')
              : roleSelect(u.role, async (e) => {
                try { await api.updateUser(u.id, { role: e.target.value }); toast('Role updated'); } catch (err) { toast(errorText(err), true); }
                load();
              }),
            !self && h('button', { class: 'btn', onclick: async () => {
              const pw = prompt(`New password for ${u.displayName} (at least 8 characters):`);
              if (!pw) return;
              try { await api.resetPassword(u.id, pw); toast('Password reset. Let them know the new one.'); } catch (err) { toast(errorText(err), true); }
            } }, 'Reset password'),
            !self && h('button', { class: 'btn danger', onclick: async () => {
              if (!confirm(`Remove ${u.displayName}? Their personal song settings are deleted too.`)) return;
              try { await api.deleteUser(u.id); toast('Removed'); load(); } catch (err) { toast(errorText(err), true); }
            } }, 'Remove')));
      }));
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  const form = h('form', { class: 'add-user' },
    h('h2', {}, 'Add a band member'),
    h('label', {}, 'Name', h('input', { name: 'displayName', placeholder: 'e.g. Sam (drums)', maxlength: 100 })),
    h('label', {}, 'Username', h('input', { name: 'username', required: true, autocapitalize: 'off', autocomplete: 'off',
      pattern: '[A-Za-z0-9._\\-]+', title: 'Letters, numbers, dots, dashes or underscores', maxlength: 50 })),
    h('label', {}, 'Password', h('input', { name: 'password', type: 'password', required: true, minlength: 8, autocomplete: 'new-password' })),
    h('label', {}, 'Role', roleSelect('MEMBER')),
    h('button', { class: 'btn primary', type: 'submit' }, 'Add'));
  form.querySelector('select').name = 'role';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    try {
      await api.createUser(data);
      toast(`Added ${data.displayName || data.username}. Share their username and password with them.`);
      form.reset();
      load();
    } catch (err) {
      toast(errorText(err), true);
    }
  });

  // ----- invite links -----
  const invites = h('ul', { class: 'user-list invites' });
  const linkBox = h('div', { class: 'invite-link', hidden: true });
  const loadInvites = async () => {
    try {
      const pending = await api.invites();
      invites.replaceChildren(...pending.map((i) => h('li', {},
        h('div', { class: 'who' }, h('strong', {}, i.displayName || 'Anyone with the link'), ' ',
          h('span', { class: 'meta' }, `${i.role === 'LEADER' ? 'Leader' : 'Member'} · expires ${new Date(i.expiresAt).toLocaleDateString()}`)),
        h('button', { class: 'btn danger', onclick: async () => {
          try { await api.revokeInvite(i.id); toast('Invite cancelled'); loadInvites(); } catch (err) { toast(errorText(err), true); }
        } }, 'Cancel'))));
    } catch (e) { toast(errorText(e), true); }
  };
  const inviteForm = h('form', { class: 'add-user' },
    h('h2', {}, 'Invite with a link'),
    h('p', { class: 'hint' }, 'They choose their own username and password. Links work once and last 7 days.'),
    h('label', {}, 'Name (optional)', h('input', { name: 'displayName', maxlength: 100, placeholder: 'e.g. Alex (keys)' })),
    h('label', {}, 'Role', roleSelect('MEMBER')),
    h('button', { class: 'btn primary', type: 'submit' }, 'Create invite link'),
    linkBox);
  inviteForm.querySelector('select').name = 'role';
  inviteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const created = await api.createInvite(Object.fromEntries(new FormData(inviteForm)));
      const url = `${location.origin}/invite.html?token=${encodeURIComponent(created.token)}`;
      const field = h('input', { value: url, readonly: true, 'aria-label': 'Invite link', onfocus: (ev) => ev.target.select() });
      linkBox.replaceChildren(
        h('p', {}, 'Send this link to them. It is only shown once.'),
        field,
        h('div', { class: 'user-actions' },
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { field.select(); toast('Select the link and copy it'); }
          } }, 'Copy'),
          navigator.share && h('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ title: 'Join the band on Chordbook', url }).catch(() => {}) }, 'Share')));
      linkBox.hidden = false;
      inviteForm.reset();
      loadInvites();
    } catch (err) { toast(errorText(err), true); }
  });

  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: '#/', 'aria-label': 'Back to songs' }, '‹'),
      h('h1', {}, 'Users')),
    h('main', { class: 'users' }, list, inviteForm, h('h2', { class: 'section-title' }, 'Open invites'), invites, form));
  load();
  loadInvites();
}

function accountScreen() {
  keepAwake(false);
  const form = h('form', { class: 'add-user' },
    h('h2', {}, 'Change your password'),
    h('label', {}, 'Current password', h('input', { name: 'currentPassword', type: 'password', required: true, autocomplete: 'current-password' })),
    h('label', {}, 'New password', h('input', { name: 'newPassword', type: 'password', required: true, minlength: 8, autocomplete: 'new-password' })),
    h('button', { class: 'btn primary', type: 'submit' }, 'Change password'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.changePassword(Object.fromEntries(new FormData(form)));
      toast('Password changed');
      form.reset();
    } catch (err) {
      toast(errorText(err), true);
    }
  });
  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: '#/', 'aria-label': 'Back to songs' }, '‹'),
      h('h1', {}, 'Account')),
    h('main', { class: 'users' },
      h('p', {}, `Signed in as ${me.displayName} (@${me.username}), ${me.role === 'LEADER' ? 'leader' : 'member'}.`),
      h('a', { class: 'btn', href: '#/colours' }, 'Colours…'),
      form));
}

function coloursScreen() {
  keepAwake(false);
  const preview = h('div', { class: 'song colour-preview' },
    renderSheet({ sections: [
      { type: 'VERSE', label: 'Verse 1', lines: [
        { kind: 'LYRICS', segments: [{ chord: null, text: 'A' }, { chord: 'G', text: 'mazing ' }, { chord: 'G7', text: 'grace how ' }, { chord: 'C', text: 'sweet the ' }, { chord: 'G', text: 'sound' }] }] },
      { type: 'CHORUS', label: 'Chorus', lines: [
        { kind: 'LYRICS', segments: [{ chord: 'C', text: 'My chains are ' }, { chord: 'G', text: 'gone' }] }] },
    ] }, { shift: 0 }));
  const body = h('div', { class: 'colour-fields' });
  const draw = () => {
    const modeLabel = settings.dark ? 'dark' : 'light';
    body.replaceChildren(
      h('div', { class: 'colour-mode' },
        h('p', { class: 'hint' }, `Changing colours for ${modeLabel} mode on this device.`),
        h('button', { class: 'btn', type: 'button', onclick: () => { settings.dark = !settings.dark; saveSettings(); draw(); } },
          settings.dark ? 'Switch to light mode' : 'Switch to dark mode')),
      ...COLOUR_FIELDS.map((f) => h('div', { class: 'colour-row' },
        h('label', {}, f.label,
          h('input', { type: 'color', value: currentColour(f), 'aria-label': f.label,
            oninput: (e) => setColour(f.key, e.target.value), onchange: () => draw() })),
        f.key === 'chord' && h('div', { class: 'swatches', role: 'group', 'aria-label': 'Quick chord colours' },
          CHORD_SWATCHES[colourMode()].map((c) => h('button', { type: 'button', class: 'swatch', style: `background:${c}`,
            'aria-label': `Chord colour ${c}`, onclick: () => { setColour('chord', c); draw(); } }))),
        settings.colours?.[colourMode()]?.[f.key]
          ? h('button', { class: 'btn ghost', type: 'button', onclick: () => { setColour(f.key, null); draw(); } }, 'Default')
          : null)),
      h('button', { class: 'btn danger', type: 'button',
        onclick: () => { settings.colours = { ...settings.colours, [colourMode()]: {} }; saveSettings(); draw(); } },
        `Reset all ${modeLabel} colours`));
  };
  draw();
  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Back',
        onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/account')) }, '‹'),
      h('h1', {}, 'Colours')),
    h('main', { class: 'users colours' }, preview, body));
}

// ---------- setlists ----------
async function setlistsScreen() {
  keepAwake(false);
  const list = h('ul', { class: 'song-list setlists' });
  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: '#/', 'aria-label': 'Back to songs' }, '‹'),
      h('h1', {}, 'Setlists'),
      h('div', { class: 'actions' }, isLeader() && h('a', { class: 'btn primary', href: '#/setlist-edit/new' }, 'New'))),
    h('main', { class: 'library' }, list));
  try {
    const setlists = await api.setlists();
    list.replaceChildren(...(setlists.length ? setlists.map((s) => h('li', {},
      h('a', { href: `#/setlist/${s.id}` },
        h('span', { class: 'title' }, s.name),
        h('span', { class: 'meta' }, `${formatDate(s.eventDate)} · ${s.songCount} song${s.songCount === 1 ? '' : 's'}`
          + (savedSetlist(s.id) ? ' · saved offline' : '')))))
      : [h('li', { class: 'empty' }, isLeader() ? 'No setlists yet. Tap New to make one.' : 'No setlists yet.')]));
  } catch (e) {
    // Offline: show what this device has saved.
    const saved = Object.keys(localStorage).filter((k) => k.startsWith('chordbook.data.setlist.'))
      .map((k) => JSON.parse(localStorage.getItem(k)));
    list.replaceChildren(...(saved.length ? saved.map((s) => h('li', {},
      h('a', { href: `#/setlist/${s.id}` }, h('span', { class: 'title' }, s.name),
        h('span', { class: 'meta' }, `${formatDate(s.eventDate)} · saved on this device`))))
      : [h('li', { class: 'empty' }, errorText(e))]));
  }
}

async function setlistScreen(id) {
  keepAwake(false);
  performance$ = null; // reload the bundle when (re)starting the set
  let result;
  try {
    result = await loadSetlistBundle(id);
  } catch (e) {
    toast(errorText(e), true);
    location.hash = '#/setlists';
    return;
  }
  const { bundle, saved } = result;
  // A service worker may answer from its cache, so also trust the browser's own connectivity flag.
  const offline = result.offline || !navigator.onLine;
  performance$ = { id, bundle, offline };
  const status = offline
    ? `Offline: showing the copy saved on this device${bundle.savedAt ? ` (${new Date(bundle.savedAt).toLocaleString()})` : ''}`
    : saved ? 'Saved on this device for offline use' : 'Could not save an offline copy (storage full)';

  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: '#/setlists', 'aria-label': 'Back to setlists' }, '‹'),
      h('div', { class: 'song-heading' }, h('h1', {}, bundle.name), h('div', { class: 'meta' }, formatDate(bundle.eventDate))),
      h('div', { class: 'actions' },
        isLeader() && !offline && h('a', { class: 'btn', href: `#/setlist-edit/${id}` }, 'Edit'),
        bundle.items.length > 0 && h('a', { class: 'btn primary', href: `#/play/${id}/0` }, 'Start'))),
    h('main', { class: 'library' },
      h('p', { class: `offline-status${offline ? ' is-offline' : ''}` }, status),
      bundle.notes ? h('div', { class: 'notes-view' }, bundle.notes) : null,
      h('ol', { class: 'song-list setlist-items' }, bundle.items.map((item, i) => {
        const key = transposeKey(item.song.key, item.transpose);
        return h('li', {}, h('a', { href: `#/play/${id}/${i}` },
          h('span', { class: 'title' }, item.song.title),
          h('span', { class: 'meta' }, [key && `Key ${key}${item.transpose ? ' (band key)' : ''}`, item.notes]
            .filter(Boolean).join(' · '))));
      }))));
}

async function setlistEditScreen(id) {
  keepAwake(false);
  if (!isLeader()) { location.hash = '#/setlists'; return; }
  let setlist = { name: '', eventDate: null, notes: '', items: [] };
  if (id) {
    try { setlist = await api.setlist(id); } catch (e) { toast(errorText(e), true); location.hash = '#/setlists'; return; }
  }
  // Working copy of the running order: { song: {id,title,key}, transpose, notes }
  const items = setlist.items.map((i) => ({ song: i.song, transpose: i.transpose, notes: i.notes ?? '' }));

  const name = h('input', { value: setlist.name, required: true, maxlength: 200, placeholder: 'e.g. Sunday morning' });
  const date = h('input', { type: 'date', value: setlist.eventDate ?? '' });
  const notes = h('textarea', { rows: 2, maxlength: 4000, placeholder: 'Notes for the band (optional)' });
  notes.value = setlist.notes ?? '';
  const rows = h('ol', { class: 'edit-items' });

  const keyOptions = (item) => Array.from({ length: 23 }, (_, n) => n - 11).map((t) => {
    const k = transposeKey(item.song.key, t);
    const label = t === 0 ? `${k ?? 'Original'} (original)` : `${k ?? ''} ${t > 0 ? '+' : ''}${t}`.trim();
    return h('option', { value: t, selected: t === item.transpose }, label);
  });
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    drawRows();
  };
  const drawRows = () => {
    rows.replaceChildren(...items.map((item, i) => h('li', {},
      h('div', { class: 'item-title' }, h('strong', {}, `${i + 1}. ${item.song.title}`)),
      h('div', { class: 'item-controls' },
        h('select', { 'aria-label': `Band key for ${item.song.title}`, onchange: (e) => { item.transpose = Number(e.target.value); } },
          keyOptions(item)),
        h('input', { value: item.notes, placeholder: 'Note, e.g. 2x chorus', maxlength: 1000, 'aria-label': 'Note',
          oninput: (e) => { item.notes = e.target.value; } }),
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Move down', disabled: i === items.length - 1, onclick: () => move(i, 1) }, '↓'),
        h('button', { class: 'btn danger', type: 'button', 'aria-label': 'Remove', onclick: () => { items.splice(i, 1); drawRows(); drawResults(); } }, '✕')))));
    if (!items.length) rows.append(h('li', { class: 'empty' }, 'No songs yet. Search below to add some.'));
  };

  const search = h('input', { type: 'search', placeholder: 'Filter songs: title, artist or CCLI #', autocomplete: 'off' });
  const results = h('ul', { class: 'add-results' });
  let library = [];
  const drawResults = () => {
    const inSet = new Set(items.map((i) => i.song.id));
    results.replaceChildren(...(library.length ? library.map((s) => h('li', {},
      h('button', { class: 'btn add', type: 'button', onclick: () => {
        items.push({ song: s, transpose: 0, notes: '' });
        drawRows();
        drawResults();
        toast(`Added ${s.title}`);
      } }, '+ ', s.title,
        h('span', { class: 'meta' }, [s.key, inSet.has(s.id) && 'in set'].filter(Boolean).map((t) => ` · ${t}`).join('')))))
      : [h('li', { class: 'empty' }, search.value.trim() ? 'No songs match.' : 'The library is empty.')]));
  };
  // Empty search shows the whole library (A–Z); typing filters it.
  const loadLibrary = async () => {
    try {
      library = (await api.searchSongs(search.value.trim())).items;
      drawResults();
    } catch (e) { toast(errorText(e), true); }
  };
  search.addEventListener('input', debounce(loadLibrary, 200));
  loadLibrary();

  const save = async () => {
    if (!name.value.trim()) { toast('Give the setlist a name', true); name.focus(); return; }
    const body = {
      name: name.value.trim(),
      eventDate: date.value || null,
      notes: notes.value,
      items: items.map((i) => ({ songId: i.song.id, transpose: i.transpose, notes: i.notes })),
    };
    try {
      const saved = id ? await api.updateSetlist(id, body) : await api.createSetlist(body);
      toast('Setlist saved');
      location.hash = `#/setlist/${saved.id}`;
    } catch (e) { toast(errorText(e), true); }
  };
  const remove = async () => {
    if (!confirm(`Delete the setlist "${setlist.name}"? The songs stay in the library.`)) return;
    try { await api.deleteSetlist(id); toast('Setlist deleted'); location.hash = '#/setlists'; } catch (e) { toast(errorText(e), true); }
  };

  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: id ? `#/setlist/${id}` : '#/setlists', 'aria-label': 'Cancel' }, '‹'),
      h('h1', {}, id ? 'Edit setlist' : 'New setlist'),
      h('div', { class: 'actions' },
        id && h('button', { class: 'btn danger', onclick: remove }, 'Delete'),
        h('button', { class: 'btn primary', onclick: save }, 'Save'))),
    h('main', { class: 'library setlist-edit' },
      h('label', {}, 'Name', name),
      h('label', {}, 'Date', date),
      h('label', {}, 'Notes', notes),
      h('h2', {}, 'Running order'),
      rows,
      h('h2', {}, 'Add songs'),
      search,
      results));
  drawRows();
}

// ---------- router ----------
async function route() {
  stopScroll();
  const [, screen, id, index] = location.hash.match(/^#\/([a-z-]*)\/?(\d+)?\/?(\d+)?/) ?? [];
  if (screen !== 'play') currentNav = null;
  switch (screen) {
    case 'setlists': return setlistsScreen();
    case 'setlist': return setlistScreen(Number(id));
    case 'setlist-edit': return setlistEditScreen(id ? Number(id) : null);
    case 'play': return playScreen(Number(id), Number(index ?? 0));
    case 'song': return songScreen(Number(id));
    case 'edit': return editScreen(Number(id));
    case 'new': return editScreen(null);
    case 'import': return importScreen();
    case 'users': return usersScreen();
    case 'account': return accountScreen();
    case 'colours': return coloursScreen();
    default: return libraryScreen();
  }
}

// Bluetooth page-turner pedals send arrow or page keys.
// Left/Right always change song in a setlist. Down/PageDown/Space scroll a page, and at the bottom of a song move
// to the next one; Up/PageUp scroll back, and at the top go to the previous song.
document.addEventListener('keydown', (e) => {
  const inSong = /^#\/(song|play)\//.test(location.hash);
  if (!inSong || e.target.matches('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
  const page = window.innerHeight * 0.8;
  const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  const atTop = window.scrollY <= 4;
  let handled = true;
  if (e.key === 'ArrowRight') currentNav?.next?.();
  else if (e.key === 'ArrowLeft') currentNav?.prev?.();
  else if (['ArrowDown', 'PageDown', ' '].includes(e.key)) {
    if (atBottom && currentNav?.next) currentNav.next(); else window.scrollBy({ top: page, behavior: 'smooth' });
  } else if (['ArrowUp', 'PageUp'].includes(e.key)) {
    if (atTop && currentNav?.prev) currentNav.prev(); else window.scrollBy({ top: -page, behavior: 'smooth' });
  } else handled = false;
  if (handled) e.preventDefault();
});

applySettings();
window.addEventListener('hashchange', route);
window.addEventListener('online', flushPendingPreferences);
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* offline shell unavailable; localStorage copies still work */ });
}
currentUser()
  .then((user) => { me = user; route(); flushPendingPreferences(); })
  .catch((e) => toast(errorText(e), true));
