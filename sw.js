// Service worker : permet de jouer hors ligne.
// Change VERSION à chaque mise à jour pour forcer le téléphone à recharger les fichiers.
const VERSION = 'surchauffe-v63';
const FILES = ['./', 'index.html', 'style.css', 'game.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'assets/sprites/serveur.svg', 'assets/sprites/loadbalancer.svg', 'assets/sprites/internet.svg', 'assets/sprites/emplacement.svg', 'assets/sprites/dalle.svg',
  'assets/sprites/ventilateur.svg', 'assets/sprites/helice.svg', 'assets/sprites/thermique.svg',
  'assets/sprites/tableau.svg', 'assets/sprites/onduleur.svg',
  'assets/sprites/etoile-pleine.svg', 'assets/sprites/etoile-vide.svg',
  'assets/sprites/requete-malveillante.svg', 'assets/sprites/poussiere.svg',
  'assets/sprites/parefeu.svg', 'assets/sprites/emplacement-parefeu.svg', 'assets/sprites/filtre.svg', 'assets/sprites/menu.svg', 'assets/sprites/serveur-pro.svg', 'assets/sprites/serveur-elite.svg', 'assets/sprites/icone-bdd.svg', 'assets/sprites/icone-gpu.svg', 'assets/sprites/clim.svg', 'assets/sprites/solaire.svg', 'assets/sprites/cache.svg', 'assets/sprites/monde.svg', 'assets/sprites/gestion.svg',
  'assets/fonts/jetbrains-mono-latin-500-normal.woff2', 'assets/fonts/jetbrains-mono-latin-600-normal.woff2', 'assets/fonts/jetbrains-mono-latin-700-normal.woff2', 'assets/fonts/jetbrains-mono-latin-800-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Réseau d'abord (pour avoir la dernière version), cache si hors ligne
// Réseau d'abord en forçant la vérification auprès du serveur (pas de vieux fichier en cache du navigateur),
// cache seulement si hors ligne.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
