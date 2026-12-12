{% load static %}// Service worker simples: guarda os arquivos fixos para o app abrir rápido; páginas sempre vêm da rede.
const CACHE = 'budega-app-v1';
const ASSETS = ["{% static 'css/budega.css' %}", "{% static 'img/logo.png' %}", "{% static 'img/icon-192.png' %}"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'GET' && url.pathname.startsWith('/static/')) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
  }
});
