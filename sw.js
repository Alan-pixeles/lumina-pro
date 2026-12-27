// Service Worker ligero para habilitar la instalación nativa (PWA / WebAPK)
// en Lumina Pro y Lumina Admin sin interferir con llamadas en vivo de /api/.
const CACHE = 'lumina-shell-v49';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // Estrategia network-first: siempre sirve la versión más reciente online.
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
