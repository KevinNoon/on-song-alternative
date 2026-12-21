// Offline support that works even without a service worker (plain http on a LAN):
// setlist bundles and the signed-in user are kept in localStorage, and personal settings
// changed while offline are queued and sent when the connection returns.
import { api, ApiError } from './api.js';

const PREFIX = 'chordbook.data.';
const key = (name) => PREFIX + name;

function read(name) {
  try { return JSON.parse(localStorage.getItem(key(name))); } catch { return null; }
}
function write(name, value) {
  try {
    localStorage.setItem(key(name), JSON.stringify(value));
    return true;
  } catch {
    return false; // storage full or disabled: offline copy just isn't kept
  }
}

export const isNetworkError = (e) => !(e instanceof ApiError);

/** Current user, falling back to the last known one when the server can't be reached. */
export async function currentUser() {
  try {
    const me = await api.me();
    write('me', me);
    return me;
  } catch (e) {
    const cached = read('me');
    if (isNetworkError(e) && cached) return cached;
    throw e;
  }
}

/** Keeps the signed-in user's latest details (e.g. a new instrument) for offline use. */
export function rememberUser(me) {
  write('me', me);
}

/** Loads a setlist bundle from the server and keeps a copy; uses the copy when offline. */
export async function loadSetlistBundle(id) {
  try {
    const bundle = await api.setlistOffline(id);
    const saved = write(`setlist.${id}`, { ...bundle, savedAt: new Date().toISOString() });
    return { bundle, offline: false, saved };
  } catch (e) {
    const cached = read(`setlist.${id}`);
    if (isNetworkError(e) && cached) return { bundle: cached, offline: true, saved: true };
    throw e;
  }
}

export const savedSetlist = (id) => read(`setlist.${id}`);

/** Saves personal settings, queueing them if the server is unreachable. */
export async function savePreferences(songId, prefs) {
  try {
    return await api.savePreferences(songId, prefs);
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    const pending = read('pendingPrefs') ?? {};
    pending[songId] = prefs;
    write('pendingPrefs', pending);
    return prefs;
  }
}

export async function flushPendingPreferences() {
  const pending = read('pendingPrefs');
  if (!pending) return;
  for (const [songId, prefs] of Object.entries(pending)) {
    try {
      await api.savePreferences(songId, prefs);
      delete pending[songId];
    } catch (e) {
      if (isNetworkError(e)) break; // still offline; try again later
      delete pending[songId]; // song gone or invalid: drop it
    }
  }
  write('pendingPrefs', pending);
}

/** Removes everything this app stored for the signed-in user (called on sign-out). */
export async function clearOfflineData() {
  Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  if ('caches' in window) {
    for (const name of await caches.keys()) if (name.startsWith('chordbook-api')) await caches.delete(name);
  }
}
