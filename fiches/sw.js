/* Service worker — Fiches clients Mission Poilus : fonctionne hors ligne.
   Incrémenter VERSION à chaque mise à jour des fichiers. */
var VERSION = 'fiches-v4';
var FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css?v=4',
  'js/icons.js?v=4', 'js/schema.js?v=4', 'js/relances.js?v=4', 'js/store.js?v=4', 'js/native.js?v=4', 'js/app.js?v=4',
  'fonts/poppins-400.woff2', 'fonts/poppins-500.woff2', 'fonts/poppins-600.woff2', 'fonts/poppins-700.woff2',
  'img/logo.png', 'img/icon-192.png', 'img/icon-512.png', 'integrations/relances-auto.gs'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Réseau d'abord pour la page (mises à jour), cache d'abord pour le reste */
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (r) {
      // On ne met en cache qu'une vraie page de l'app (pas une erreur ni un portail Wi-Fi)
      if (r.ok && !r.redirected && r.type === 'basic') { var copy = r.clone(); caches.open(VERSION).then(function (c) { c.put('index.html', copy); }); }
      return r;
    }).catch(function () { return caches.match('index.html'); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (r) {
      if (r.ok && !r.redirected) { var copy = r.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
      return r;
    });
  }));
});
