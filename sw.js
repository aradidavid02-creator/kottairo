/* Kiadáskor a CACHE és az index.html-beli ?v= számot együtt kell növelni, hogy régi és új fájl ne keveredjen.
   Internet nélküli működés: először a hálózat (így mindig a friss verzió fut), ha nincs, a mentett példány. */
const CACHE = 'kottairo-7';
const FILES = ['./', 'index.html', 'app.js?v=7', 'kotta.js?v=7', 'vexflow.js?v=7', 'hang.js?v=7', 'felismero.js?v=7', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kottairo-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const own = new URL(e.request.url).origin === location.origin;
  e.respondWith((own ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request)).then(r => {
    if (r.ok || r.type === 'opaque') { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request)) || (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
