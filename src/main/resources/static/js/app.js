import { api, ApiError } from './api.js';
import { renderSheet } from './render.js';
import { viewKeys } from './transpose.js';

const $ = (sel) => document.querySelector(sel);
const app = $('#app');
const settings = loadSettings();
let me = null;
let wakeLock = null;
let scroller = null;

// ---------- global display settings (per device) ----------
function loadSettings() {
  const defaults = { fontSize: 20, dark: matchMedia('(prefers-color-scheme: dark)').matches, chords: true };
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
  $('meta[name=theme-color]').content = settings.dark ? '#111418' : '#ffffff';
}

// ---------- helpers ----------
function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}
function toast(message, isError = false) {
  const t = h('div', { class: `toast${isError ? ' error' : ''}`, role: 'status' }, message);
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}
function errorText(e) {
  return e instanceof ApiError ? e.message : 'Network problem. Check your connection.';
}
const isLeader = () => me?.role === 'LEADER';
const debounce = (fn, ms) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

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
          h('span', { class: 'meta' }, [s.artist, s.key && `Key ${s.key}`].filter(Boolean).join(' · ')))))
        : [h('li', { class: 'empty' }, q ? 'No songs match.' : 'No songs yet.')]));
    } catch (e) {
      toast(errorText(e), true);
    }
  };
  search.addEventListener('input', debounce(() => load(search.value.trim()), 200));

  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('h1', {}, 'Songs'),
      h('div', { class: 'actions' },
        isLeader() && h('a', { class: 'btn', href: '#/users' }, 'Users'),
        isLeader() && h('a', { class: 'btn', href: '#/import' }, 'Import'),
        isLeader() && h('a', { class: 'btn primary', href: '#/new' }, 'New'),
        h('button', { class: 'btn', 'aria-label': 'Toggle dark mode',
          onclick: () => { settings.dark = !settings.dark; saveSettings(); } }, 'Dark'),
        h('a', { class: 'btn', href: '#/account' }, 'Account'),
        h('button', { class: 'btn', onclick: () => api.logout().finally(() => { location.href = '/login.html?logout'; }) },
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
  keepAwake(true);
  const scrollKey = `chordbook.scroll.${id}`;
  let scrollSpeed = Number(localStorage.getItem(scrollKey)) || 5;

  const keyLabel = h('span', { class: 'key-label' });
  const capoLabel = h('span', { class: 'capo-label' });
  const sheetHost = h('div', { class: 'sheet-host' });
  const notesBox = h('textarea', { class: 'notes-input', rows: 3, placeholder: 'Your private notes for this song' });
  notesBox.value = prefs.notes ?? '';
  const notesView = h('div', { class: 'notes-view' });

  const persist = debounce(async () => {
    try {
      prefs = await api.savePreferences(id, prefs);
    } catch (e) {
      toast(`Couldn't save your settings: ${errorText(e)}`, true);
    }
  }, 500);

  const draw = () => {
    const v = viewKeys(song.key, prefs.transpose, prefs.capo);
    keyLabel.textContent = v.soundingKey ? `Key ${v.soundingKey}` : (prefs.transpose ? `${signed(prefs.transpose)}` : 'Key –');
    capoLabel.textContent = prefs.capo ? `Capo ${prefs.capo}${v.shapeKey ? ` (${v.shapeKey} shapes)` : ''}` : 'No capo';
    sheetHost.replaceChildren(renderSheet(song.sheet, { shift: v.shapeShift, useFlats: v.useFlats }));
    notesView.textContent = prefs.notes ?? '';
    notesView.hidden = !prefs.notes;
  };
  const change = (patch) => {
    prefs = { ...prefs, ...patch };
    draw();
    persist();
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
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: settings.chords,
        onchange: (e) => { settings.chords = e.target.checked; saveSettings(); } }), ' Show chords'),
    h('label', { class: 'notes-label' }, 'My notes', notesBox));
  notesBox.addEventListener('input', debounce(() => change({ notes: notesBox.value }), 400));

  const meta = [song.artist, song.tempo && `${song.tempo} bpm`, song.time].filter(Boolean).join(' · ');
  app.replaceChildren(
    h('header', { class: 'topbar song-top' },
      h('a', { class: 'btn icon', href: '#/', 'aria-label': 'Back to songs' }, '‹'),
      h('div', { class: 'song-heading' },
        h('h1', {}, song.title),
        h('div', { class: 'meta' }, meta)),
      isLeader() && h('a', { class: 'btn', href: `#/edit/${id}` }, 'Edit')),
    h('main', { class: 'song', onclick: () => scroller && stopScroll() },
      h('div', { class: 'song-info' }, keyLabel, capoLabel),
      notesView,
      sheetHost,
      song.copyright || song.ccliNumber
        ? h('footer', { class: 'credits' }, [song.copyright, song.ccliNumber && `CCLI Song # ${song.ccliNumber}`]
          .filter(Boolean).join(' · '))
        : null),
    settingsPanel,
    h('nav', { class: 'toolbar', 'aria-label': 'Song controls' },
      h('div', { class: 'group' },
        h('button', { class: 'btn', 'aria-label': 'Transpose down', onclick: () => change({ transpose: wrap(prefs.transpose - 1) }) }, '♭'),
        h('button', { class: 'btn', 'aria-label': 'Reset key', onclick: () => change({ transpose: 0 }) }, 'Key'),
        h('button', { class: 'btn', 'aria-label': 'Transpose up', onclick: () => change({ transpose: wrap(prefs.transpose + 1) }) }, '♯')),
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
  source.value = song?.source ?? '{title: }\n{artist: }\n{key: }\n\n{comment: Verse 1}\n[G]Lyrics go [C]here\n';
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
  const input = h('input', { type: 'file', multiple: true, accept: '.chordpro,.cho,.crd,.chopro,.pro,.txt,.onsong' });
  const results = h('ul', { class: 'import-results', 'aria-live': 'polite' });
  const button = h('button', { class: 'btn primary', disabled: true }, 'Import');
  input.addEventListener('change', () => { button.disabled = input.files.length === 0; });
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Importing…';
    try {
      const outcome = await api.importFiles(input.files);
      results.replaceChildren(...outcome.map((r) => h('li', { class: r.status.toLowerCase() },
        h('strong', {}, { CREATED: 'Added', DUPLICATE: 'Already in library', FAILED: 'Failed' }[r.status]), ' ',
        r.songId ? h('a', { href: `#/song/${r.songId}` }, r.title ?? r.fileName) : r.fileName,
        r.message && r.status === 'FAILED' ? h('div', { class: 'meta' }, r.message) : null)));
      const added = outcome.filter((r) => r.status === 'CREATED').length;
      toast(`${added} of ${outcome.length} added`);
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
      h('h1', {}, 'Import from SongSelect')),
    h('main', { class: 'import' },
      h('ol', { class: 'hint' },
        h('li', {}, 'In SongSelect, open a song and download its ChordPro file (or the lyrics .txt).'),
        h('li', {}, 'Pick one or many downloaded files below and tap Import.')),
      input, button, results));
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

  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('a', { class: 'btn icon', href: '#/', 'aria-label': 'Back to songs' }, '‹'),
      h('h1', {}, 'Users')),
    h('main', { class: 'users' }, list, form));
  load();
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
      form));
}

// ---------- router ----------
async function route() {
  stopScroll();
  const [, screen, id] = location.hash.match(/^#\/([a-z]*)\/?(\d+)?/) ?? [];
  switch (screen) {
    case 'song': return songScreen(Number(id));
    case 'edit': return editScreen(Number(id));
    case 'new': return editScreen(null);
    case 'import': return importScreen();
    case 'users': return usersScreen();
    case 'account': return accountScreen();
    default: return libraryScreen();
  }
}

// Bluetooth page-turner pedals send arrow / page keys. Step 3 adds next/previous song in a setlist.
document.addEventListener('keydown', (e) => {
  if (!location.hash.startsWith('#/song/') || e.target.matches('input, textarea, select')) return;
  const page = window.innerHeight * 0.85;
  if (['ArrowDown', 'PageDown', 'ArrowRight', ' '].includes(e.key)) { window.scrollBy({ top: page, behavior: 'smooth' }); e.preventDefault(); }
  if (['ArrowUp', 'PageUp', 'ArrowLeft'].includes(e.key)) { window.scrollBy({ top: -page, behavior: 'smooth' }); e.preventDefault(); }
});

applySettings();
window.addEventListener('hashchange', route);
api.me().then((user) => { me = user; route(); }).catch((e) => toast(errorText(e), true));
