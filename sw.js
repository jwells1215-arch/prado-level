/* Offline copy of the phone level page, so it opens at camp with no signal.
   Bump VERSION whenever any file here changes, or phones keep the old copy. */
var VERSION = 'level-20261219-12';
var FILES = ['./', 'index.html', 'level-core.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png',
  'fonts/doto-900-round-latin.woff2', 'fonts/space-grotesk-400-700-latin.woff2'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Network first (so an update shows when there is signal), the saved copy when there is none. */
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  /* Only this app's own files: the Camping node (local network) and other sites go straight to the network. */
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    var copy = r.clone();
    if (r.ok) caches.open(VERSION).then(function (c) { c.put(e.request, copy); });
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
