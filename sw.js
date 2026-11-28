// Service worker : permet de jouer hors ligne.
// Change VERSION à chaque mise à jour pour forcer le téléphone à recharger les fichiers.
const VERSION = 'surchauffe-v5';
const FILES = ['./', 'index.html', 'style.css', 'game.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'assets/sprites/serveur.svg', 'assets/sprites/loadbalancer.svg', 'assets/sprites/internet.svg', 'assets/sprites/emplacement.svg', 'assets/sprites/dalle.svg',
  'assets/sprites/ventilateur.svg', 'assets/sprites/helice.svg', 'assets/sprites/thermique.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Réseau d'abord (pour avoir la dernière version), cache si hors ligne
self.addEventListener('fetch', e => {
  e.respondWith(
    fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request))
  );
});
