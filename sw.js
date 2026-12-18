/* NovaChat AI service worker: caches the app shell + static assets, never touches /api, shows an offline page when the network is down. */
const V = 'novachat-v3'
const SHELL = ['/offline.html', '/icon.svg', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())) })
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url)
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match('/offline.html'))); return }
  if (u.pathname.startsWith('/assets/')) { // hashed build files: cache first
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)) } return res })))
    return
  }
  e.respondWith(fetch(r).catch(() => caches.match(r)))
})
