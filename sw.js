// Futura offline: the app itself is kept on the phone, price months are saved the first time you replay them,
// live.json always tries the network first. Bump V when the app files change.
const V = 'futura-v13';
const SHELL = ['./', 'index.html', 'app.css', 'futura.css', 'phone.css', 'lightweight-charts.standalone.production.js', 'engine.js', 'world.js', 'app.js', 'sync.js', 'futura.js', 'phone.js', 'news.js', 'tree.js', 'climb.js', 'offline.js', 'news.json',
  'manifest.json', 'icons/icon-180.png', 'icons/icon-192.png', 'data/days.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'futura-data').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'api.github.com') return;   // sync always goes straight to GitHub
  if (u.origin !== location.origin) {   // fonts: cache after first load
    e.respondWith(caches.open('futura-data').then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (u.pathname.endsWith('/live.json')) { e.respondWith(fetch(e.request).catch(() => caches.match(e.request))); return; }
  if (/\/data\/\d{6}\.txt$/.test(u.pathname)) {   // price months never change: keep forever once loaded
    e.respondWith(caches.open('futura-data').then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  // app files: always get the newest when online (so updates show up right away), saved copy when offline
  e.respondWith(caches.open(V).then(c => fetch(e.request, {cache: 'no-store'}).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })
    .catch(() => c.match(e.request, {ignoreSearch: true}))));
});
