// Offline support: keeps a copy of the app so it opens in a gym with no signal.
// Network first (so coaches always get the newest version when online), cache as fallback.

const CACHE = 'hoops-plays-v1';
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'vendor/qrcode.js',
  'js/app.js',
  'js/animator.js',
  'js/editor.js',
  'js/geometry.js',
  'js/model.js',
  'js/print.js',
  'js/render.js',
  'js/samples.js',
  'js/share.js',
  'js/storage.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
];
const NETWORK_TIMEOUT = 3500;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hoops-plays-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  // Share links put the play after "#", so every page load is the same index.html.
  const key = req.mode === 'navigate' ? './' : req;
  const fromNetwork = fetch(req).then((res) => {
    if (res.ok) cache.put(key, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT, 'timeout'));
  try {
    const res = await Promise.race([fromNetwork, timeout]);
    if (res !== 'timeout') return res;
  } catch {
    /* offline: fall through to the saved copy */
  }
  const hit = await cache.match(key, { ignoreSearch: true });
  return hit || fromNetwork; // slow network and nothing saved yet: keep waiting
}
