// sw.js — App liegt komplett im Cache und läuft offline. VERSION bei jedem Release erhöhen.
const VERSION = 'capkick-0.5.0';
const ASSETS = [
  './', 'index.html', 'manifest.json', 'css/styles.css', 'fonts/archivo.woff2',
  'js/app.js', 'js/art.js', 'js/audio.js', 'js/bot.js', 'js/changes.js', 'js/config.js', 'js/i18n.js',
  'js/league.js', 'js/match.js', 'js/physics.js', 'js/render.js', 'js/storage.js',
  'js/online.js', 'js/net.js', 'js/room.js', 'js/netgame.js',
  'vendor/firebase/firebase-app.js', 'vendor/firebase/firebase-auth.js', 'vendor/firebase/firebase-database.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];
// `reload`: am Browser-Zwischenspeicher vorbei. GitHub Pages erlaubt 10 Minuten Zwischenspeichern — sonst
// landen beim Update alte Dateien in der neuen Version und bleiben dort.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('capkick-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
