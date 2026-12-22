// Service worker: lets the app open with no network once it has been loaded.
// Needs HTTPS (or localhost); on plain http the app still keeps setlists in localStorage.
const VERSION = 'v5.7'; // bump whenever shell files change so devices pick up the new version
const SHELL_CACHE = `chordbook-shell-${VERSION}`;
const API_CACHE = 'chordbook-api'; // per-user data; cleared on sign-out
const VENDOR_CACHE = 'chordbook-vendor'; // libraries in versioned folders; kept across app updates
const SHELL = [
  '/', '/index.html', '/login.html', '/invite.html', '/manifest.webmanifest', '/icons/icon.svg', '/css/app.css',
  '/js/app.js', '/js/api.js', '/js/ui.js', '/js/render.js', '/js/transpose.js', '/js/chords.js', '/js/annotate.js', '/js/offline.js', '/js/stave.js', '/js/score.js', '/js/scoreview.js',
  '/fonts/noto-music.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names
      .filter((n) => n.startsWith('chordbook-shell-') && n !== SHELL_CACHE)
      .map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  if (url.pathname.startsWith('/api/public/') || url.pathname === '/api/csrf') return; // never cache tokens
  if (url.pathname.startsWith('/vendor/')) {
    event.respondWith(cacheFirst(request, VENDOR_CACHE));
  } else if (/^\/api\/songs\/\d+\/scores\/\d+$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request, API_CACHE)); // a score never changes once uploaded
  } else if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request, API_CACHE));
  } else if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && !response.redirected) await cache.put(request, response.clone()).catch(() => { /* storage full */ });
  return response;
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch (e) {
    const cached = await caches.match(request);
    if (cached) return cached;
    throw e;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response.ok && !response.redirected) cache.put(request, response.clone());
    return response;
  }).catch(() => cached);
  return cached ?? network;
}
