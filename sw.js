// ScholarSuite service worker. Bump VERSION on each release; clients are offered the update (never forced mid-exam).
const VERSION = 'v11', SHELL = 'ss-shell-' + VERSION, RUNTIME = 'ss-runtime-' + VERSION;
const ASSETS = ['./', './index.html', './styles.css', './app/app.css', './app/main.js', './app/upload.js', './app/views.js', './app/views2.js', './app/views3.js', './app/views4.js', './app/views5.js', './app/offline.js', './app/idb.js', './app/api.js', './app/state.js', './core/permissions.js', './core/auth.js', './core/assessment.js', './core/csv.js', './core/cbt.js', './core/money.js', './core/finance.js', './core/subscription.js', './core/school.js', './core/platform.js', './core/reportcard.js', './core/qr.js', './core/qrcode.js', './core/library.js', './core/notifications.js', './core/lessonnote.js', './core/homework.js', './core/storage.js', './core/analytics.js', './core/restore.js', './core/tenant.js', './core/ai.js', './pwa.js', './manifest.webmanifest', './public/icon.svg', './public/icon-192.png', './public/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, RUNTIME].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/firebase-config.js')) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match('./index.html'))); return; }
  if (/\.(js|css|html)$/i.test(u.pathname)) {
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(RUNTIME).then(x => x.put(r, c)); } return res; }).catch(() => caches.match(r)));
    return;
  }
  e.respondWith(caches.match(r).then(hit => { const net = fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(RUNTIME).then(x => x.put(r, c)); } return res; }).catch(() => hit); return hit || net; }));
});
self.addEventListener('sync', e => { if (e.tag === 'ss-outbox') e.waitUntil(self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage('FLUSH_OUTBOX')))); });