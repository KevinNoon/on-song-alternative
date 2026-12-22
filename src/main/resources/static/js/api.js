// Thin fetch wrapper: same-origin session cookie, CSRF header, problem-detail errors, 401 -> login.

export class ApiError extends Error {
  constructor(status, detail, body) {
    super(detail || `Request failed (${status})`);
    this.status = status;
    this.body = body;
  }
}

function csrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function request(method, url, body) {
  const headers = { Accept: 'application/json' };
  const token = csrfToken();
  if (token) headers['X-XSRF-TOKEN'] = token;
  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin' });
  if (res.status === 401) {
    location.href = '/login.html';
    throw new ApiError(401, 'Signed out');
  }
  if (res.status === 204) return null;
  const data = res.headers.get('Content-Type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, data?.detail, data);
  return data;
}

/** Ensures the XSRF-TOKEN cookie exists (Spring sets it lazily on the first API response). */
export async function ensureCsrfCookie() {
  if (!csrfToken()) await fetch('/api/csrf', { credentials: 'same-origin' }).catch(() => {});
  return csrfToken();
}

export const api = {
  logout: async () => {
    const token = await ensureCsrfCookie();
    return fetch('/logout', { method: 'POST', headers: token ? { 'X-XSRF-TOKEN': token } : {}, credentials: 'same-origin' });
  },
  me: () => request('GET', '/api/me'),
  searchSongs: (q, page = 0) => request('GET', `/api/songs?q=${encodeURIComponent(q)}&page=${page}&size=200`),
  song: (id) => request('GET', `/api/songs/${id}`),
  createSong: (source) => request('POST', '/api/songs', { source }),
  updateSong: (id, source) => request('PUT', `/api/songs/${id}`, { source }),
  deleteSong: (id) => request('DELETE', `/api/songs/${id}`),
  importFiles: (files) => {
    const form = new FormData();
    for (const f of files) form.append('files', f, f.name);
    return request('POST', '/api/songs/import', form);
  },
  setInstrument: (instrument) => request('PUT', '/api/me/instrument', { instrument }),
  changePassword: (body) => request('PUT', '/api/me/password', body),
  users: () => request('GET', '/api/users'),
  createUser: (user) => request('POST', '/api/users', user),
  updateUser: (id, patch) => request('PUT', `/api/users/${id}`, patch),
  resetPassword: (id, password) => request('PUT', `/api/users/${id}/password`, { password }),
  deleteUser: (id) => request('DELETE', `/api/users/${id}`),
  invites: () => request('GET', '/api/invites'),
  createInvite: (body) => request('POST', '/api/invites', body),
  revokeInvite: (id) => request('DELETE', `/api/invites/${id}`),
  setlists: () => request('GET', '/api/setlists'),
  setlist: (id) => request('GET', `/api/setlists/${id}`),
  setlistOffline: (id) => request('GET', `/api/setlists/${id}/offline`),
  createSetlist: (body) => request('POST', '/api/setlists', body),
  updateSetlist: (id, body) => request('PUT', `/api/setlists/${id}`, body),
  deleteSetlist: (id) => request('DELETE', `/api/setlists/${id}`),
  previewPdf: (file) => {
    const form = new FormData();
    form.append('file', file, file.name);
    return request('POST', '/api/songs/import/pdf', form);
  },
  importSources: (sources) => request('POST', '/api/songs/import/batch', { sources }),
  preferences: (id) => request('GET', `/api/songs/${id}/preferences`),
  savePreferences: (id, prefs) => request('PUT', `/api/songs/${id}/preferences`, prefs),
  addScore: (id, file, key) => {
    const form = new FormData();
    form.append('file', file, file.name);
    if (key) form.append('key', key);
    return request('POST', `/api/songs/${id}/scores`, form);
  },
  deleteScore: (id, scoreId) => request('DELETE', `/api/songs/${id}/scores/${scoreId}`),
  annotations: (id) => request('GET', `/api/songs/${id}/annotations`),
  saveAnnotations: (id, data) => request('PUT', `/api/songs/${id}/annotations`, { data }),
  deleteAnnotations: (id) => request('DELETE', `/api/songs/${id}/annotations`),
};
