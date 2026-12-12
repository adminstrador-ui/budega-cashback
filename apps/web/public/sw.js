// Service worker mínimo: deixa a tela Balcão instalável e abre offline o "casco" do app.
const CACHE = 'balcao-v1';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/balcao', '/logo.png', '/icon-192.png'])));
  self.skipWaiting();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API sempre online
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
