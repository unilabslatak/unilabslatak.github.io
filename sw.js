// Service worker بسيط: بيخلي الموقع قابل للتثبيت كتطبيق. ما بيخزن الردود (البيانات دايماً من السيرفر).
const CACHE = 'shell-20261206';
const SHELL = ['./', './index.html', './style.css?v=20261207', './common.js?v=20261207', './icon.svg', './manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/rpc')) return;
  // الشبكة أولاً، والنسخة المخزنة إذا ما في نت
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(cc => cc.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});
