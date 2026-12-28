const CACHE_NAME = 'kakeibo-v2-shell-v29';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
  './js/config.js',
  './js/cycle.js',
  './js/firebase.js',
  './js/export.js',
  './js/payslip.js',
  './js/mascot.js',
  './js/ai-gatekeeper.js',
  './js/ui-home.js',
  './js/ui-calendar.js',
  './js/ui-history.js',
  './js/ui-yearly.js',
  './js/ui-todo.js',
  './js/ui-settings.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Only cache same-origin static shell files; always bypass Firebase/GAS APIs
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
