/* SQLForge service worker.
   The cache name carries the build stamp and every shell URL carries the same
   stamp in its query string, so a new build can never mix with old files. The
   install pass fetches each shell file with cache:'reload' so it cannot copy a
   stale HTTP-cache entry into the new cache. Navigations stay network-first so
   a share link always resolves to the current app; stamped assets are
   immutable, so they come from the cache and the app opens offline. */
const BUILD = '2026-12-18T20:00:00Z';
const CACHE = 'sqlforge-' + BUILD;
const V = '?v=' + BUILD;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './app.css' + V,
  './i18n.js' + V,
  './csv.js' + V,
  './share.js' + V,
  './chart.js' + V,
  './samples.js' + V,
  './store.js' + V,
  './app.js' + V,
  './sql-wasm.js',
  './sql-wasm.wasm',
  './xlsx.full.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) =>
        fetch(new Request(u, { cache: 'reload' }))
          .then((r) => (r && r.ok ? c.put(u, r) : null))
          .catch(() => null)
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req);
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = (await cache.match('./index.html')) || (await cache.match('./'));
      if (shell) return shell;
    }
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: false });
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { event.respondWith(networkFirst(req)); return; }
  event.respondWith(cacheFirst(req));
});
