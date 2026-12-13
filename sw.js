// RunnerSnap service worker: lets the app open with no internet.
// "Network first": when online you always get the newest version from GitHub Pages;
// when offline the last saved copy is used. (Your runs are stored separately and are never touched here.)
// If you change the list of files, also change the version number below.
const CACHE_NAME = 'runnersnap-v3';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './parser.js',
  './app.js',
  './logo.png',
  './logo-header.png',
  './manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok && new URL(event.request.url).origin === self.location.origin) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request).then(cached => cached || caches.match('./index.html'))
      )
  );
});
