import { api } from './api.js';
import { renderSheet } from './render.js';
import { keyChoices, transposeKey, viewKeys } from './transpose.js';
import { effectiveChordOptions, INSTRUMENT_SHIFT } from './chords.js';
import { AnnotationLayer, parseDrawing, PEN_COLOURS } from './annotate.js';
import { chooseScore, keyFromFileName } from './score.js';
import { saveScoresOffline, scoreUrl, ScoreView } from './scoreview.js';
import { debounce, errorText, formatDate, h, toast } from './ui.js';
import {
  clearOfflineData, currentUser, flushPendingPreferences, loadSetlistBundle, rememberUser, savePreferences, savedSetlist,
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
  document.documentElement.classList.toggle('side-setlist', Boolean(settings.sideSetlist));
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
  light: ['#e08a00', '#4338ca', '#1d4ed8', '#dc2626', '#15803d', '#c2410c', '#7e22ce', '#0f172a'],
  dark: ['#fbbf24', '#a5b4fc', '#7cb3ff', '#f87171', '#4ade80', '#fb923c', '#d8b4fe', '#f8fafc'],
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
          s.key && h('span', { class: 'pill', title: `Key ${myKey(s.key)}` }, myKey(s.key)))))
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
  mountSongView({ song, prefs });
}

// ---------- icons (constant SVG markup, never user data) ----------
const ICONS = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  pen: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  highlight: '<path d="m9 11-5 5v4h4l5-5"/><path d="m9 11 6-6 4 4-6 6z"/><path d="M14 20h6"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  select: '<path d="M4 4h4M4 4v4M20 4h-4M20 4v4M4 20h4M4 20v-4"/><path d="m12 12 8 3-3.5 1.5L15 20z"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  dock: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
};
function icon(name) {
  const span = h('span', { class: 'icon', 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

/** A row of mutually exclusive buttons. `options` is [[value, label], ...]. */
function segmented(label, options, value, onPick) {
  return h('div', { class: 'opt-row' },
    h('div', { class: 'opt-label' }, label),
    h('div', { class: 'segmented', role: 'group', 'aria-label': label }, options.map(([v, text]) =>
      h('button', { type: 'button', class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => onPick(v) }, text))));
}

const INSTRUMENTS = [['OFF', 'Off'], ['B_FLAT', 'B♭'], ['E_FLAT', 'E♭'], ['F', 'F'], ['G', 'G']];
/** What each transposing setting suits, for the Account screen. */
const INSTRUMENT_EXAMPLES = {
  OFF: 'Concert pitch: piano, keys, guitar, bass, voice, flute, violin, trombone',
  B_FLAT: 'B♭: trumpet, cornet, clarinet, soprano and tenor sax, flugelhorn',
  E_FLAT: 'E♭: alto and baritone sax, E♭ horn',
  F: 'F: French horn, cor anglais',
  G: 'G: alto flute',
};

const instrumentName = (k) => INSTRUMENTS.find(([x]) => x === k)?.[1] ?? k;
/** A key as the signed-in player reads it on their instrument (Account › My instrument). */
const myKey = (key, transpose = 0) => transposeKey(key, transpose + (INSTRUMENT_SHIFT[me?.instrument] ?? 0));

/** The player's own chord defaults: their instrument (kept on the server, so it follows them) plus this device's other choices. */
const systemChords = () => ({ ...settings.chordSystem, instrument: me?.instrument ?? 'OFF' });

/** Saves the player's instrument to their account; every song without its own instrument setting follows it. */
async function setMyInstrument(instrument) {
  const previous = me.instrument;
  me = { ...me, instrument };
  rememberUser(me);
  try {
    me = await api.setInstrument(instrument);
    rememberUser(me);
  } catch (e) {
    me = { ...me, instrument: previous };
    rememberUser(me);
    toast(`Couldn't save your instrument: ${errorText(e)}`, true);
    throw e;
  }
}

const INSTRUMENT_OPTIONS = [['OFF', 'Concert pitch (piano, guitar, voice)'], ['B_FLAT', 'B♭ (trumpet, clarinet, tenor sax)'],
  ['E_FLAT', 'E♭ (alto and baritone sax)'], ['F', 'F (French horn)'], ['G', 'G (alto flute)']];

/** A compact "My instrument" dropdown for the setlist; it changes the same account setting as Account › My instrument. */
function instrumentSelect(onChange = () => {}) {
  const select = h('select', { 'aria-label': 'My instrument' },
    INSTRUMENT_OPTIONS.map(([k, text]) => h('option', { value: k }, text)));
  select.value = me?.instrument ?? 'OFF';
  select.addEventListener('change', async () => {
    const pending = setMyInstrument(select.value);
    onChange();
    try { await pending; } catch { select.value = me?.instrument ?? 'OFF'; }
    onChange();
  });
  return h('label', { class: 'instrument-select' }, h('span', {}, 'My instrument'), select);
}

/** Instrument used to be a per-device setting; move it to the account the first time this device signs in. */
function adoptDeviceInstrument() {
  const old = settings.chordSystem?.instrument;
  if (!old) return;
  delete settings.chordSystem.instrument;
  saveSettings();
  if (old !== 'OFF' && (me.instrument ?? 'OFF') === 'OFF') setMyInstrument(old).catch(() => {});
}
const POSITIONS = [['ABOVE', 'Above'], ['INLINE', 'Inline']];
const STYLES = [['ALPHA', 'Alpha'], ['NUMERIC', 'Numeric'], ['ROMAN', 'Roman'], ['SOLFEGE', 'Solfège']];
const STAVE_CHOICES = [['OFF', 'Off'], ['TREBLE', 'Treble'], ['BASS', 'Bass'], ['PIANO', 'Piano']];
const SPLITS = [['BOTH', 'Both'], ['BASS_ONLY', 'Bass only'], ['CHORD_ONLY', 'Chord only']];

/**
 * Renders a song: a minimal top bar (menu, title and key, settings), the chart, and a side drawer with the
 * setlist (or the library). Used for a single song and for each song of a setlist in performance mode.
 * `bandTranspose` is the setlist's key change for everyone; personal transpose, capo and chord options apply on top.
 * `nav` (performance mode) supplies the setlist, position and previous/next handlers.
 */
function mountSongView({ song, prefs, bandTranspose = 0, itemNotes = null, nav = null, onPrefs = null }) {
  keepAwake(true);
  const id = song.id;
  const scrollKey = `chordbook.scroll.${id}`;
  let scrollSpeed = Number(localStorage.getItem(scrollKey)) || 5;
  let panelTab = 'chords';

  const sheetHost = h('div', { class: 'sheet-host' });
  const annotHost = h('div', { class: 'annot-host' }, sheetHost);
  const layer = new AnnotationLayer(annotHost);
  api.annotations(id).then((a) => { if (a?.data) layer.load(parseDrawing(a.data)); }).catch(() => { /* offline: no marks */ });
  const scoreView = new ScoreView();
  const scoreNotice = h('p', { class: 'score-notice', role: 'status', hidden: true });
  const scoreHost = h('div', { class: 'score-host' }, scoreNotice, scoreView.element);
  const viewSwitch = h('div', { class: 'view-switch' });
  const showsScore = () => Boolean(song.scores?.length) && settings.view === 'SCORE';
  const notesView = h('div', { class: 'notes-view' });
  const titleButton = h('button', { class: 'title-button', type: 'button', 'aria-haspopup': 'dialog',
    onclick: () => togglePanel('chords') });
  const panelBody = h('div', { class: 'panel-body' });
  const panel = h('div', { class: 'song-panel', role: 'dialog', 'aria-label': 'Song settings', hidden: true },
    panelBody);

  const persist = debounce(async () => {
    try {
      prefs = await savePreferences(id, prefs);
      onPrefs?.(prefs);
    } catch (e) {
      toast(`Couldn't save your settings: ${errorText(e)}`, true);
    }
  }, 500);

  const chordOptions = () => effectiveChordOptions(prefs.chords, systemChords());
  const view = () => {
    const opts = chordOptions();
    return { opts, ...viewKeys(song.key, bandTranspose + prefs.transpose, prefs.capo, prefs.spelling ?? null, INSTRUMENT_SHIFT[opts.instrument]) };
  };

  const titleBlock = (v, { capo = true } = {}) => {
    const total = bandTranspose + prefs.transpose;
    const keyText = v.readKey ?? (total ? signed(total) : null);
    const facts = [
      keyText && `Key - ${keyText}`,
      v.opts.instrument !== 'OFF' && v.soundingKey ? `${instrumentName(v.opts.instrument)} instrument, concert ${v.soundingKey}` : null,
      capo && prefs.capo ? `Capo ${prefs.capo}${v.shapeKey ? ` (${v.shapeKey} shapes)` : ''}` : null,
      song.time && `Time - ${song.time}`,
      song.tempo && `${song.tempo} BPM`,
    ].filter(Boolean);
    return h('header', { class: 'title-block' },
      h('h2', {}, song.title),
      song.artist ? h('div', { class: 'artist' }, song.artist) : null,
      facts.length ? h('div', { class: 'facts' }, facts.join(' | ')) : null);
  };

  /** The piano score, in the same key as the chart. A capo changes guitar shapes only, so it doesn't move the score. */
  const drawScore = (v) => {
    const shift = bandTranspose + prefs.transpose + INSTRUMENT_SHIFT[v.opts.instrument];
    const { score, interval, wrongKey } = chooseScore(song.scores, v.readKey, { songKey: song.key, shift });
    scoreNotice.hidden = !wrongKey;
    scoreNotice.replaceChildren(...(wrongKey ? [
      h('strong', {}, `This score is in ${score.key}, not ${v.readKey ?? 'the key you picked'}.`),
      ` It's a PDF, which can't change key${isLeader() && !nav?.offline ? '. ' : '.'}`,
      isLeader() && !nav?.offline ? h('a', { href: `#/scores/${id}` }, `Add a copy in ${v.readKey ?? 'this key'}`) : ''] : []));
    scoreHost.querySelector('.title-block')?.remove();
    scoreHost.prepend(titleBlock(v, { capo: false }));
    scoreView.show({ url: scoreUrl(id, score.id), kind: score.kind, interval, fontSize: settings.fontSize });
  };
  const setView = (x) => { settings.view = x; saveSettings(); draw(); };

  const draw = () => {
    const v = view();
    const score = showsScore();
    annotHost.hidden = score;
    scoreHost.hidden = !score;
    penButton.hidden = score; // marks are placed on the chord chart
    viewSwitch.hidden = !song.scores?.length;
    viewSwitch.replaceChildren(h('div', { class: 'segmented small', role: 'group', 'aria-label': 'Show' },
      [['CHART', 'Chords'], ['SCORE', 'Piano score']].map(([k, t]) =>
        h('button', { type: 'button', class: (k === 'SCORE') === score ? 'on' : '', 'aria-pressed': String((k === 'SCORE') === score),
          onclick: () => setView(k) }, t))));
    if (score) drawScore(v);
    titleButton.replaceChildren(h('span', { class: 'title-text' }, song.title),
      v.readKey ? h('span', { class: 'title-key' }, ` [${v.readKey}]`) : null, h('span', { class: 'caret' }, ' ▾'));
    sheetHost.replaceChildren(renderSheet(song.sheet, {
      header: titleBlock(v), position: v.opts.position,
      shift: v.shapeShift, useFlats: v.useFlats, style: v.opts.style, split: v.opts.split, key: v.shapeKey,
      stave: settings.stave && settings.stave !== 'OFF' ? settings.stave : null,
    }));
    notesView.textContent = [itemNotes, prefs.notes].filter(Boolean).join('\n');
    notesView.hidden = !itemNotes && !prefs.notes;
    if (!panel.hidden) drawPanel();
  };
  const change = (patch) => {
    prefs = { ...prefs, ...patch };
    draw();
    persist();
  };
  const scope = () => settings.chordScope ?? 'SONG';
  const setChordOption = (k, value) => {
    if (scope() === 'SYSTEM' && k === 'instrument') {
      setMyInstrument(value).catch(() => {}).finally(draw);
      draw();
    } else if (scope() === 'SYSTEM') {
      settings.chordSystem = { ...settings.chordSystem, [k]: value };
      saveSettings();
      draw();
    } else {
      change({ chords: { ...prefs.chords, [k]: value } });
    }
  };

  // ----- settings panel: Chords and Display tabs -----
  const chordsTab = () => {
    const v = view();
    const shift = INSTRUMENT_SHIFT[v.opts.instrument];
    const original = transposeKey(song.key, bandTranspose + shift);
    const current = viewKeys(song.key, bandTranspose + prefs.transpose, 0, prefs.spelling ?? null, shift).readKey;
    const isCurrent = (c) => c.transpose === prefs.transpose && (!current || c.key === current);
    const shown = scope() === 'SYSTEM' ? effectiveChordOptions(null, systemChords()) : v.opts;
    const songHasOwn = Object.values(prefs.chords ?? {}).some((x) => x != null);
    return [
      h('div', { class: 'opt-row' },
        h('div', { class: 'opt-label' }, 'Key', original ? h('span', { class: 'muted' }, ` · original ${original}`) : null),
        h('div', { class: 'key-grid compact' }, keyChoices(song.key, bandTranspose + shift).map((group) =>
          h('div', { class: `key-cell${group.length > 1 ? ' pair' : ''}` }, group.map((c) =>
            h('button', { type: 'button', class: `key-choice${isCurrent(c) ? ' current' : ''}`, 'aria-pressed': String(isCurrent(c)),
              onclick: () => change({ transpose: c.transpose, spelling: c.spelling }) }, c.key)))))),
      h('div', { class: 'opt-row' },
        h('div', { class: 'opt-label' }, 'Capo'),
        h('div', { class: 'stepper' },
          h('button', { type: 'button', 'aria-label': 'Capo down', disabled: prefs.capo <= 0, onclick: () => change({ capo: prefs.capo - 1 }) }, '−'),
          h('output', {}, prefs.capo ? `Fret ${prefs.capo}` : 'None'),
          h('button', { type: 'button', 'aria-label': 'Capo up', disabled: prefs.capo >= 11, onclick: () => change({ capo: prefs.capo + 1 }) }, '+'))),
      segmented('Transposing instrument', INSTRUMENTS, shown.instrument, (x) => setChordOption('instrument', x)),
      segmented('Position', POSITIONS, shown.position, (x) => setChordOption('position', x)),
      segmented('Style', STYLES, shown.style, (x) => setChordOption('style', x)),
      segmented('Split chord', SPLITS, shown.split, (x) => setChordOption('split', x)),
      segmented('Stave', STAVE_CHOICES, settings.stave ?? 'OFF', (x) => { settings.stave = x; saveSettings(); draw(); }),
      h('div', { class: 'scope-row' },
        h('div', { class: 'segmented small', role: 'group', 'aria-label': 'Apply chord options to' },
          [['SONG', 'This song'], ['SYSTEM', 'All songs']].map(([k, t]) =>
            h('button', { type: 'button', class: scope() === k ? 'on' : '', 'aria-pressed': String(scope() === k),
              onclick: () => { settings.chordScope = k; saveSettings(); drawPanel(); } }, t))),
        scope() === 'SONG' && songHasOwn
          ? h('button', { type: 'button', class: 'link', onclick: () => change({ chords: null }) }, 'Use my all-songs settings')
          : null),
      h('p', { class: 'hint small' }, scope() === 'SONG'
        ? 'Instrument, position, style and split apply to this song only. Key and capo are always per song.'
        : 'Your instrument follows you to every device. Position, style and split apply on this device. Songs with their own setting keep it.'),
    ];
  };

  const notesBox = h('textarea', { class: 'notes-input', rows: 3, placeholder: 'Your private notes for this song' });
  notesBox.value = prefs.notes ?? '';
  notesBox.addEventListener('input', debounce(() => change({ notes: notesBox.value }), 400));
  const displayTab = () => [
    h('div', { class: 'opt-row' },
      h('div', { class: 'opt-label' }, 'Text size'),
      h('div', { class: 'stepper' },
        h('button', { type: 'button', 'aria-label': 'Smaller text', onclick: () => { settings.fontSize = Math.max(12, settings.fontSize - 2); saveSettings(); draw(); } }, 'A−'),
        h('output', {}, `${settings.fontSize}`),
        h('button', { type: 'button', 'aria-label': 'Larger text', onclick: () => { settings.fontSize = Math.min(48, settings.fontSize + 2); saveSettings(); draw(); } }, 'A+'))),
    segmented('Columns', [['auto', 'Auto'], ['1', 'One'], ['2', 'Two']], settings.columns, (x) => { settings.columns = x; saveSettings(); drawPanel(); }),
    segmented('Chords', [[true, 'Show'], [false, 'Hide']], settings.chords, (x) => { settings.chords = x; saveSettings(); drawPanel(); }),
    segmented('Setlist at the side', [[false, 'Off'], [true, 'On']], Boolean(settings.sideSetlist), (x) => { settings.sideSetlist = x; saveSettings(); drawer.setOpen(false); drawer.refresh(); drawPanel(); }),
    segmented('Theme', [[false, 'Light'], [true, 'Dark']], settings.dark, (x) => { settings.dark = x; saveSettings(); drawPanel(); }),
    h('div', { class: 'opt-row' },
      h('label', { class: 'opt-label', for: 'scroll-speed' }, 'Auto-scroll speed'),
      h('input', { id: 'scroll-speed', type: 'range', min: 1, max: 20, value: scrollSpeed,
        oninput: (e) => {
          scrollSpeed = Number(e.target.value);
          localStorage.setItem(scrollKey, scrollSpeed);
          if (scroller) startScroll(scrollSpeed);
        } })),
    h('div', { class: 'opt-row' }, h('label', { class: 'opt-label' }, 'My notes'), notesBox),
    h('div', { class: 'panel-links' },
      h('a', { class: 'btn', href: '#/colours' }, 'Colours…'),
      isLeader() && !nav?.offline ? h('a', { class: 'btn', href: `#/edit/${id}` }, 'Edit song') : null,
      isLeader() && !nav?.offline ? h('a', { class: 'btn', href: `#/scores/${id}` }, 'Piano score…') : null),
  ];

  const drawPanel = () => {
    panelBody.replaceChildren(
      h('div', { class: 'panel-tabs', role: 'tablist' }, [['chords', 'Chords'], ['display', 'Display']].map(([k, t]) =>
        h('button', { type: 'button', role: 'tab', class: panelTab === k ? 'on' : '', 'aria-selected': String(panelTab === k),
          onclick: () => { panelTab = k; drawPanel(); } }, t)),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close settings', onclick: () => togglePanel() }, icon('close'))),
      ...(panelTab === 'chords' ? chordsTab() : displayTab()));
  };
  const togglePanel = (tab) => {
    const open = panel.hidden || (tab && tab !== panelTab);
    if (tab) panelTab = tab;
    panel.hidden = !open;
    if (open) drawPanel();
  };

  const penButton = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Annotate', onclick: () => annotate.start() }, icon('pen'));
  const annotate = annotationMode({ id, title: () => titleButton.textContent.replace(' ▾', ''), layer });

  // ----- side drawer: the setlist (performance mode) or the library -----
  const drawer = songDrawer({ song, nav, onInstrument: () => draw() });
  drawer.setOpen(drawerPinned() && wideScreen());

  const prevNext = nav ? h('div', { class: 'float-nav' },
    h('button', { type: 'button', class: 'fab', 'aria-label': 'Previous song', disabled: !nav.prev, onclick: () => nav.prev?.() }, icon('prev')),
    h('button', { type: 'button', class: 'fab', 'aria-label': 'Next song', disabled: !nav.next, onclick: () => nav.next?.() }, icon('next'))) : null;
  const scrollButton = h('button', { type: 'button', class: 'fab', id: 'scroll-btn', 'aria-label': 'Auto-scroll',
    onclick: (e) => { e.stopPropagation(); scroller ? stopScroll() : startScroll(scrollSpeed); } }, icon('play'));

  const main = h('main', { class: 'song', onclick: () => { if (scroller) stopScroll(); if (!panel.hidden) togglePanel(); } },
    viewSwitch,
    notesView,
    annotHost,
    scoreHost,
    song.copyright || song.ccliNumber
      ? h('footer', { class: 'credits' }, [song.copyright, song.ccliNumber && `CCLI Song # ${song.ccliNumber}`]
        .filter(Boolean).join(' · '))
      : null,
    nav?.nextTitle ? h('div', { class: 'up-next' }, 'Next: ', h('strong', {}, nav.nextTitle)) : null);
  if (nav) addSwipe(main, nav);

  app.replaceChildren(
    drawer.element,
    h('div', { class: 'song-shell' },
      h('header', { class: 'topbar song-top' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Setlist and songs', 'aria-expanded': String(drawer.isOpen()),
          onclick: (e) => { drawer.toggle(); e.currentTarget.setAttribute('aria-expanded', String(drawer.isOpen())); } }, icon('menu')),
        h('div', { class: 'title-wrap' }, titleButton,
          nav?.position ? h('div', { class: 'position' }, nav.position) : null),
        nav?.offline ? h('span', { class: 'badge', title: 'Showing the copy saved on this device' }, 'Offline') : null,
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Song settings', onclick: () => togglePanel('display') }, icon('sliders')),
        penButton),
      annotate.bar,
      main,
      panel,
      h('div', { class: 'fab-stack' }, scrollButton),
      prevNext,
      annotate.tools));
  draw();
  window.scrollTo(0, 0);
}

/**
 * Annotation mode: the top bar becomes Cancel | title | Save and a tool menu floats bottom right
 * (colour, Annotate, Highlight, Text, Select, Undo, Clear). Marks are saved for this user only.
 */
function annotationMode({ id, title, layer }) {
  let before = null;
  const heading = h('div', { class: 'title-wrap' }, h('strong', { class: 'annot-title' }));
  const bar = h('header', { class: 'topbar song-top annot-bar', hidden: true },
    h('button', { type: 'button', class: 'link', onclick: () => stop(false) }, 'Cancel'),
    heading,
    h('button', { type: 'button', class: 'link strong', onclick: () => stop(true) }, 'Save'));
  const tools = h('div', { class: 'annot-tools', role: 'toolbar', 'aria-label': 'Annotation tools', hidden: true });

  const tool = (key, label, iconName, onclick, { on = false, disabled = false } = {}) =>
    h('button', { type: 'button', class: `annot-tool${on ? ' on' : ''}`, 'aria-pressed': key ? String(on) : null, disabled, onclick },
      h('span', { class: 'annot-label' }, label), h('span', { class: 'annot-icon' }, icon(iconName)));
  const drawTools = () => {
    const pick = (t) => () => { layer.setTool(t); drawTools(); };
    tools.replaceChildren(...[
      h('button', { type: 'button', class: 'annot-colour', style: `--pen:${layer.colour}`, 'aria-label': 'Pen colour',
        onclick: () => { layer.colour = PEN_COLOURS[(PEN_COLOURS.indexOf(layer.colour) + 1) % PEN_COLOURS.length]; drawTools(); } }),
      tool('pen', 'Annotate', 'pen', pick('pen'), { on: layer.tool === 'pen' }),
      tool('highlight', 'Highlight', 'highlight', pick('highlight'), { on: layer.tool === 'highlight' }),
      tool('text', 'Text', 'text', pick('text'), { on: layer.tool === 'text' }),
      tool('select', 'Select', 'select', pick('select'), { on: layer.tool === 'select' }),
      layer.selected != null ? tool(null, 'Delete', 'trash', () => layer.deleteSelected()) : null,
      tool(null, 'Undo', 'undo', () => layer.undo(), { disabled: layer.history.length === 0 }),
      tool(null, 'Clear', 'close', () => { if (confirm('Remove all your marks on this song?')) layer.clear(); }, { disabled: layer.isEmpty() }),
    ].filter(Boolean));
  };
  layer.onChange = drawTools;

  const start = () => {
    if (scroller) stopScroll();
    before = layer.serialize();
    heading.firstChild.textContent = title();
    document.documentElement.classList.add('annotating');
    bar.hidden = false;
    tools.hidden = false;
    layer.setEditing(true);
    drawTools();
  };
  const stop = async (save) => {
    if (save) {
      try {
        if (layer.isEmpty()) await api.deleteAnnotations(id); else await api.saveAnnotations(id, layer.serialize());
        toast('Annotations saved');
      } catch (e) {
        toast(`Couldn't save annotations: ${errorText(e)}`, true);
        return;
      }
    } else {
      layer.load(parseDrawing(before));
    }
    document.documentElement.classList.remove('annotating');
    bar.hidden = true;
    tools.hidden = true;
    layer.setEditing(false);
  };
  return { bar, tools, start };
}

const drawerPinned = () => sessionStorage.getItem('chordbook.drawer') === 'open';

/** The left drawer. In a setlist it lists the set with Reorder, Edit, Share and Print; otherwise the library. */
function songDrawer({ song, nav, onInstrument }) {
  const set = nav?.set;
  const backdrop = h('div', { class: 'drawer-backdrop', onclick: () => toggle(false) });
  const list = h('ol', { class: 'drawer-list' });
  const actions = h('div', { class: 'drawer-actions' });
  let reordering = null; // working copy of the items while reordering

  const setOpen = (open) => {
    document.documentElement.classList.toggle('drawer-open', open);
    sessionStorage.setItem('chordbook.drawer', open ? 'open' : 'closed');
  };
  const isOpen = () => docked() || document.documentElement.classList.contains('drawer-open');
  // While docked, ☰ and ✕ undock the panel; otherwise they open and close the drawer.
  const toggle = (open = !isOpen()) => {
    if (docked()) {
      dock(false);
      if (!open) setOpen(false);
    } else {
      setOpen(open);
    }
  };
  const dock = (on) => {
    settings.sideSetlist = on;
    saveSettings();
    setOpen(false);
    drawHead();
  };

  const songRow = (title, key, href, current) => h('li', { class: current ? 'current' : '' },
    h('a', { href, 'aria-current': current ? 'true' : null, onclick: () => { if (!wideScreen() && !docked()) setOpen(false); } },
      h('span', { class: 'title' }, title), key ? h('strong', { class: 'key' }, ` [${key}]`) : null));

  const drawSet = () => {
    const items = reordering ?? set.bundle.items;
    list.replaceChildren(...items.map((item, i) => {
      const key = myKey(item.song.key, item.transpose);
      if (!reordering) return songRow(item.song.title, key, `#/play/${set.id}/${i}`, i === set.index);
      const move = (d) => {
        const j = i + d;
        [reordering[i], reordering[j]] = [reordering[j], reordering[i]];
        drawSet();
      };
      return h('li', { class: `reorder${item === set.bundle.items[set.index] ? ' current' : ''}` },
        h('span', { class: 'title' }, item.song.title),
        h('button', { type: 'button', class: 'icon-btn small', 'aria-label': `Move ${item.song.title} up`, disabled: i === 0, onclick: () => move(-1) }, '↑'),
        h('button', { type: 'button', class: 'icon-btn small', 'aria-label': `Move ${item.song.title} down`, disabled: i === items.length - 1, onclick: () => move(1) }, '↓'));
    }));
    const canEdit = isLeader() && !nav.offline;
    actions.replaceChildren(...(reordering
      ? [h('button', { type: 'button', class: 'link', onclick: () => { reordering = null; drawSet(); } }, 'Cancel'),
        h('button', { type: 'button', class: 'link strong', onclick: saveOrder }, 'Done')]
      : [canEdit && h('button', { type: 'button', class: 'link', onclick: () => { reordering = [...set.bundle.items]; drawSet(); } }, 'Reorder'),
        canEdit && h('a', { class: 'link', href: `#/setlist-edit/${set.id}` }, 'Edit'),
        h('button', { type: 'button', class: 'link', onclick: shareSet }, 'Share'),
        h('a', { class: 'link', href: `#/print/${set.id}` }, 'Print')].filter(Boolean)));
  };

  const saveOrder = async () => {
    const { bundle } = set;
    const currentItem = bundle.items[set.index];
    try {
      await api.updateSetlist(set.id, {
        name: bundle.name, eventDate: bundle.eventDate, notes: bundle.notes,
        items: reordering.map((i) => ({ songId: i.song.id, transpose: i.transpose, notes: i.notes })),
      });
      bundle.items = reordering;
      reordering = null;
      toast('Order saved');
      performance$ = null; // reload the saved bundle (and offline copy) on the next song
      const newIndex = bundle.items.indexOf(currentItem);
      if (newIndex !== set.index) location.hash = `#/play/${set.id}/${newIndex}`; else drawSet();
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  const shareSet = async () => {
    const { bundle } = set;
    const text = [`${bundle.name} (${formatDate(bundle.eventDate)})`,
      ...bundle.items.map((item, i) => {
        const key = transposeKey(item.song.key, item.transpose);
        return `${i + 1}. ${item.song.title}${key ? ` [${key}]` : ''}`;
      })].join('\n');
    try {
      if (navigator.share) await navigator.share({ title: bundle.name, text });
      else { await navigator.clipboard.writeText(text); toast('Setlist copied'); }
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Could not share the setlist', true);
    }
  };

  const drawLibrary = () => {
    const search = h('input', { type: 'search', placeholder: 'Search songs', 'aria-label': 'Search songs', autocomplete: 'off' });
    const load = async () => {
      try {
        const page = await api.searchSongs(search.value.trim());
        list.replaceChildren(...page.items.map((s) => songRow(s.title, myKey(s.key), `#/song/${s.id}`, s.id === song.id)));
      } catch { list.replaceChildren(h('li', { class: 'empty' }, 'Songs are not available offline.')); }
    };
    search.addEventListener('input', debounce(load, 200));
    actions.replaceChildren(search);
    load();
  };

  const head = h('div', { class: 'drawer-head' });
  const drawHead = () => head.replaceChildren(...[
    h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Home' }, icon('home')),
    h('div', { class: 'drawer-title' },
      h('strong', {}, set ? set.bundle.name : 'Songs'),
      set ? h('span', { class: 'muted' }, formatDate(set.bundle.eventDate)) : null),
    settings.sideSetlist
      ? null
      : h('button', { type: 'button', class: 'icon-btn dock-btn', 'aria-label': 'Keep at the side', title: 'Keep at the side', onclick: () => dock(true) }, icon('dock')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': settings.sideSetlist ? 'Hide side panel' : 'Close',
      onclick: () => toggle(false) }, icon('close')),
  ].filter(Boolean));
  drawHead();
  const element = h('div', { class: 'drawer-root' },
    backdrop,
    h('aside', { class: 'drawer', 'aria-label': set ? 'Setlist' : 'Songs' },
      head,
      actions,
      list,
      h('div', { class: 'drawer-instrument' }, instrumentSelect(onInstrument)),
      h('div', { class: 'drawer-foot' },
        h('a', { href: '#/setlists' }, 'Setlists'),
        h('a', { href: '#/account' }, icon('gear'), ` ${me?.displayName ?? 'Settings'}`))));
  if (set) drawSet(); else drawLibrary();
  return { element, toggle, setOpen, isOpen, refresh: drawHead };
}

const wideScreen = () => matchMedia('(min-width: 1000px)').matches;
/** "Setlist at the side" docks the drawer beside the chart on tablets; phones always use the drawer. */
const docked = () => Boolean(settings.sideSetlist) && matchMedia('(min-width: 700px)').matches;

/** A whole setlist laid out for printing: each song on a new page with the band key and the player's settings. */
async function printScreen(setlistId) {
  keepAwake(false);
  let bundle;
  try {
    ({ bundle } = await loadSetlistBundle(setlistId));
  } catch (e) {
    toast(errorText(e), true);
    location.hash = '#/setlists';
    return;
  }
  const pages = bundle.items.map((item) => {
    const p = item.preferences ?? { transpose: 0, capo: 0 };
    const opts = effectiveChordOptions(p.chords, systemChords());
    const v = viewKeys(item.song.key, item.transpose + p.transpose, p.capo, p.spelling ?? null, INSTRUMENT_SHIFT[opts.instrument]);
    const facts = [v.readKey && `Key - ${v.readKey}`, p.capo ? `Capo ${p.capo}` : null,
      item.song.time && `Time - ${item.song.time}`, item.song.tempo && `${item.song.tempo} BPM`].filter(Boolean);
    return h('article', { class: 'print-song' },
      renderSheet(item.song.sheet, {
        header: h('header', { class: 'title-block' }, h('h2', {}, item.song.title),
          item.song.artist ? h('div', { class: 'artist' }, item.song.artist) : null,
          facts.length ? h('div', { class: 'facts' }, facts.join(' | ')) : null,
          item.notes ? h('div', { class: 'notes-view' }, item.notes) : null),
        position: opts.position, shift: v.shapeShift, useFlats: v.useFlats, style: opts.style, split: opts.split, key: v.shapeKey,
      }));
  });
  app.replaceChildren(
    h('header', { class: 'topbar no-print' },
      h('a', { class: 'btn icon', href: `#/play/${setlistId}/0`, 'aria-label': 'Back' }, '‹'),
      h('h1', {}, `Print: ${bundle.name}`),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: () => window.print() }, 'Print'))),
    h('main', { class: 'song print-view' },
      h('section', { class: 'print-cover' }, h('h1', {}, bundle.name), h('p', {}, formatDate(bundle.eventDate)),
        h('ol', {}, bundle.items.map((item) => {
          const key = myKey(item.song.key, item.transpose);
          return h('li', {}, item.song.title, key ? h('strong', {}, ` [${key}]`) : null);
        }))),
      ...pages));
  setTimeout(() => window.print(), 300);
}

function addSwipe(target, nav) {
  let start = null;
  target.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  target.addEventListener('touchend', (e) => {
    if (!start || document.documentElement.classList.contains('annotating')) return;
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
    onPrefs: (p) => { item.preferences = p; },
    nav: {
      set: { id: setlistId, bundle, index: i },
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
          + 'you\'ll see each song first so you can check the titles before importing.'),
        h('li', {}, 'Piano scores are added to a song once it\'s here: open the song, then Settings › Piano score.')),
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

const SCORE_KEYS = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SCORE_MINOR_KEYS = ['Cm', 'C#m', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];

/** Leaders add and remove a song's piano scores: one MusicXML file for every key, or a PDF per key. */
async function scoresScreen(id) {
  keepAwake(false);
  if (!isLeader()) { location.hash = `#/song/${id}`; return; }
  let song;
  try { song = await api.song(id); } catch (e) { toast(errorText(e), true); location.hash = '#/'; return; }

  const list = h('ul', { class: 'user-list' });
  // No `accept` filter, for the same reason as the song import: iPadOS greys out .musicxml and .mxl.
  const input = h('input', { type: 'file', 'aria-label': 'Score file' });
  const keySelect = h('select', {}, h('option', { value: '' }, 'Choose the key'),
    (song.key && /^[A-G][#b]?m(?!aj)/.test(song.key) ? SCORE_MINOR_KEYS : SCORE_KEYS).map((k) => h('option', { value: k }, k)));
  const keyRow = h('label', { hidden: true }, 'Key this PDF is printed in', keySelect);
  const button = h('button', { class: 'btn primary', type: 'button', disabled: true }, 'Add score');
  const isPdf = () => input.files[0]?.name.toLowerCase().endsWith('.pdf');
  const ready = () => { button.disabled = !input.files.length || (isPdf() && !keySelect.value); };
  input.addEventListener('change', () => {
    keyRow.hidden = !isPdf();
    keySelect.value = isPdf() ? keyFromFileName(input.files[0].name) ?? '' : '';
    if (keySelect.selectedIndex < 0) keySelect.value = '';
    ready();
  });
  keySelect.addEventListener('change', ready);

  const refresh = async () => {
    performance$ = null; // a setlist opened earlier holds the old list
    song = await api.song(id);
    drawList();
  };
  const drawList = () => list.replaceChildren(...(song.scores.length ? song.scores.map((s) => h('li', {},
    h('div', { class: 'who' }, h('strong', {}, s.kind === 'PDF' ? `PDF in ${s.key}` : 'MusicXML, any key'), ' ',
      h('span', { class: 'meta' }, s.fileName)),
    h('button', { class: 'btn danger', type: 'button', onclick: async () => {
      if (!confirm(`Remove "${s.fileName}" for everyone?`)) return;
      try { await api.deleteScore(id, s.id); await refresh(); toast('Removed'); } catch (e) { toast(errorText(e), true); }
    } }, 'Remove')))
    : [h('li', { class: 'empty' }, 'No piano score yet.')]));

  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Adding…';
    try {
      await api.addScore(id, input.files[0], isPdf() ? keySelect.value : null);
      input.value = '';
      keyRow.hidden = true;
      await refresh();
      toast('Piano score added');
    } catch (e) {
      toast(errorText(e), true);
    } finally {
      button.textContent = 'Add score';
      ready();
    }
  });

  drawList();
  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Back',
        onclick: () => (history.length > 1 ? history.back() : (location.hash = `#/song/${id}`)) }, '‹'),
      h('h1', {}, `Piano score: ${song.title}`)),
    h('main', { class: 'users scores' },
      h('ul', { class: 'hint' },
        h('li', {}, h('strong', {}, 'MusicXML'), ' (.musicxml, .mxl) changes key with the chords. Add it once.'),
        h('li', {}, h('strong', {}, 'PDF'), " can't be moved to another key, so add a copy for each key you play. The song shows the one that matches.")),
      list, input, keyRow, button));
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

/** Account setting: the instrument this player reads for. Charts show in that instrument's written key. */
function instrumentPicker() {
  const box = h('section', { class: 'instrument-picker' });
  const draw = () => box.replaceChildren(
    h('h2', {}, 'My instrument'),
    h('p', { class: 'hint small' }, 'Chords are shown in the key your instrument reads, on every device. A song can still have its own setting.'),
    h('div', { class: 'choice-list', role: 'radiogroup', 'aria-label': 'My instrument' },
      Object.entries(INSTRUMENT_EXAMPLES).map(([k, text]) => {
        const on = (me.instrument ?? 'OFF') === k;
        return h('button', { type: 'button', role: 'radio', class: `choice${on ? ' on' : ''}`, 'aria-checked': String(on),
          onclick: async () => {
            if (on) return;
            const pending = setMyInstrument(k);
            draw();
            try { await pending; toast('Instrument saved'); } catch { /* toast shown */ }
            draw();
          } }, text);
      })));
  draw();
  return box;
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
      instrumentPicker(),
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

  const statusLine = h('p', { class: `offline-status${offline ? ' is-offline' : ''}` }, status);
  if (!offline) {
    saveScoresOffline(bundle.items.map((item) => item.song)).then((ok) => {
      if (!ok) statusLine.textContent = `${status}, except some piano scores`;
    });
  }

  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: '#/setlists', 'aria-label': 'Back to setlists' }, '‹'),
      h('div', { class: 'song-heading' }, h('h1', {}, bundle.name), h('div', { class: 'meta' }, formatDate(bundle.eventDate))),
      h('div', { class: 'actions' },
        isLeader() && !offline && h('a', { class: 'btn', href: `#/setlist-edit/${id}` }, 'Edit'),
        bundle.items.length > 0 && h('a', { class: 'btn primary', href: `#/play/${id}/0` }, 'Start'))),
    h('main', { class: 'library' },
      statusLine,
      instrumentSelect(),
      bundle.notes ? h('div', { class: 'notes-view' }, bundle.notes) : null,
      h('ol', { class: 'song-list setlist-items' }, bundle.items.map((item, i) => {
        const key = myKey(item.song.key, item.transpose);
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
  if (screen !== 'play' && screen !== 'song') document.documentElement.classList.remove('drawer-open');
  document.documentElement.classList.remove('annotating');
  switch (screen) {
    case 'setlists': return setlistsScreen();
    case 'setlist': return setlistScreen(Number(id));
    case 'setlist-edit': return setlistEditScreen(id ? Number(id) : null);
    case 'play': return playScreen(Number(id), Number(index ?? 0));
    case 'print': return printScreen(Number(id));
    case 'song': return songScreen(Number(id));
    case 'edit': return editScreen(Number(id));
    case 'new': return editScreen(null);
    case 'scores': return scoresScreen(Number(id));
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
  const inSong = /^#\/(song|play)\//.test(location.hash) && !document.documentElement.classList.contains('annotating');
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
  .then((user) => { me = user; adoptDeviceInstrument(); route(); flushPendingPreferences(); })
  .catch((e) => toast(errorText(e), true));
