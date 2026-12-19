/* The level app moved to ../car-level/ (19 Dec 2026). This retires the old offline copy: it unregisters itself and
   leaves the cache list alone (Car Level tidies its own old copies). */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function () { self.registration.unregister(); });
