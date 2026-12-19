/* LIVEEZE admin app: keeps the app shell available so it opens instantly from the home screen.
   Data calls to Supabase are never cached. */
const CACHE = 'lz-admin-v1';
const SHELL = ['/admin', '/admin/admin.css', '/admin/admin.js', '/admin/ui.js', '/admin/manifest.webmanifest',
  '/admin/icons/icon-192.png', '/admin/icons/apple-180.png', '/assets/logo/wordmark-ivory.png', '/assets/logo/wordmark-charcoal.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase, fonts, map tiles: straight to network
  if (!(u.pathname.startsWith('/admin') || u.pathname.startsWith('/assets/logo'))) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(cc => cc.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/admin'))));
});
