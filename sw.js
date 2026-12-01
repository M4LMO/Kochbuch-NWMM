// Service Worker: App offline verfügbar machen (Netz zuerst, sonst Cache)
const C = 'kochbuch-v2';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'util.js', 'config.js', 'manifest.webmanifest', 'icons/icon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const own = u.origin === location.origin, cdn = u.hostname === 'cdn.jsdelivr.net';
  if (!own && !cdn) return; // Supabase-Anfragen nie cachen
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
