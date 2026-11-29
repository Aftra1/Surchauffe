# CLOUD EMPIRE

*(anciennement SURCHAUFFE)*

Jeu mobile (site web installable) : tu es le gérant d'UN datacenter. Pars d'un garage avec 4 serveurs et agrandis ta salle jusqu'au grand hall de 32 serveurs pour devenir le datacenter n° 1. Pensé pour être compris sans rien connaître à l'informatique (bouton « C'EST QUOI ? » et lexique).

## Jouer sur ton téléphone
1. Ouvre le lien GitHub Pages du dépôt dans Chrome (Android) ou Safari (iPhone).
2. Menu ⋮ → **Ajouter à l'écran d'accueil** (iPhone : bouton Partager → Sur l'écran d'accueil).
3. Lance-le depuis l'icône : plein écran, marche hors ligne.

## Mettre en ligne (GitHub Pages)
Settings → Pages → Source : *Deploy from a branch* → `main` / `(root)` → Save.

## Avancement
- [x] **Refonte « un seul datacenter »** — plus de carte du monde : ta salle grandit en 5 étapes (garage 4 → 8 → aile droite 12 → 18 → grand hall 32 serveurs), câbles par chemin de câbles le long du mur, écran Gestion (bureau avec conseils, équipe, clients, chantiers du bâtiment), événements dans ta salle, rangs jusqu'à « Datacenter n° 1 », lexique et bouton « C'EST QUOI ? », tutoriel réécrit, tout le monde repart de zéro
- [x] **200 améliorations** (10 lots) — salle QG (outils, ARM, stockage froid, sol surélevé, 2e salle), sites (spécialités, énergie verte, sécurité, risques locaux, ville secrète, onglet SITES, zoom de la carte), onglet $ (finances, coffre du jour, placement, emprunt, marché), clients (grands comptes, gouvernement, campagnes régionales, fidélité, guerre des prix, Black Friday et Noël), équipe (moral, formation, directeurs, PDG, conseil, pilote automatique), 14 événements mondiaux avec choix, confort téléphone et PC (barre du bas, recherche, pastilles, raccourcis, sélection multiple), sons et ambiance, progression (Empire galactique, prestige, vente de l'entreprise, scénarios, collection, série de jours, score, code ami, informatique quantique)
- [x] **Fin de partie** — au rang Géant du cloud : 5 nouvelles villes (Dubaï, Johannesburg, Séoul, Toronto, Stockholm) et la région Afrique et Moyen-Orient, baies Gen 2 et Gen 3 (capacité ×2 par datacenter), 3 mégaprojets (câble sous-marin, satellites, datacenter polaire) ; écran de fin à 10 millions de clients (Empire mondial, vers 4 jours de jeu) ; hors ligne, la salle ne fait plus baisser la satisfaction
- [x] **Grosse mise à jour « Cloud Empire »** (tout le monde repart de zéro) — rangs Garage → Empire mondial, valorisation, écran Société (bouton globe) : datacenters sur la carte du monde (10 villes, 5 régions, heures de pointe décalées, baies, refroidissement, managers, crises), employés, campagnes marketing, rachats de concurrents ; plus de bourse (boutique de bonus par rang) ; 1 million de clients en ~2 jours de jeu
- [x] Mode infini : progression continue, clients, améliorations (menu), événements au hasard, sauvegarde auto, usine qui tourne hors ligne
- [x] Étape 1 — prototype : grille, arrivée Internet, un serveur, requêtes web
- [x] Étape 2 — load balancer, plusieurs serveurs, files
- [x] Étape 3 — chaleur + ventilateurs
- [x] Étape 4 — énergie + PSU + onduleur
- [x] Étape 5 — nuit complète + étoiles
- [x] Étape 6 — événements (pic viral, DDoS bloqué par un pare-feu, ventilateur bouché + filtre à poussière, canicule) — tout en un tap, aucun mini-jeu
- [x] Itération 2 — salle agrandissable, niveaux de serveur, 5 types de requêtes, serveurs BDD/GPU, objectifs, contrats clients, entrée en bourse (prestige), tutoriel, sons, graphique
- [x] Itération 3 — climatiseur, panneaux solaires, cache ; usure des serveurs (entretien, panne, support/technicien) ; nom de l'entreprise ; 21 succès permanents (onglet 🏆) ; résumé d'absence détaillé avec journal ; rééquilibrage de la fin de partie
- [x] Itération 4 — version PC (colonne centrée, menu à côté du jeu, clavier : M, T, 1–8, A/O/C/S, Échap), bridage thermique, changer de type / vendre un serveur, déplacer les équipements, boutique d'actions, missions du jour, datacenter de fin de partie, revenus par heure, résumé d'absence regroupé avec barre de progression, attaques DDoS en requêtes rouges qui traversent le pare-feu
- [x] Itération 5 — transfert de partie (code exporter/importer), astuces contextuelles, événements bug logiciel et client VIP, Gestionnaire (achat auto), démarrage plus rapide, jour/nuit dans la salle, ambiance sonore, graphique des revenus, apparences de serveurs (succès) ; hors ligne : 10 min simulées puis extrapolation, sans événements
- [x] Itération 6 — GPU +30 % chaleur/watts, requête IA (GPU seulement), niveaux de serveur 6 à 10, pertes par type + alerte de saturation, gains par serveur, page « Comment jouer », « Tout entretenir », Ventilos intelligents
- [x] Itération 7 (50 améliorations) — switchs, stockage, sauvegarde, LB dédié, fibre, reconditionnés, watercooling, groupe électrogène, heures creuses, fuites ; R&D, prêt, assurance, tarif, marketing ciblé, fusion, régions du datacenter, objectifs infinis, défi hebdo ; 3 contrats, personnalités, pénalités, investisseurs, concurrent, avis ; glisser-déposer, zoom PC, pause/vitesse, journal, notifications, annuler, info-bulles, taille du texte ; LED, fumée, câbles colorés, confettis, musique, bruitages, météo, technicien ; classement, défis, partage de salle, mode difficile, graines, sauvegarde en fichier, police embarquée (100 % hors ligne) ; tableaux annexes ; démarrage accéléré

Tous les réglages d'équilibrage sont en haut de `game.js` (objet `CFG`).
À chaque mise à jour, change `VERSION` dans `sw.js`.

## Direction artistique
- Source des visuels : fichier Figma **SURCHAUFFE – Direction artistique** — https://www.figma.com/design/o8eeseZG7nadWgic7zg3e3
  - Variables de couleur `Surchauffe / Couleurs` (mêmes noms que les variables CSS de `style.css`)
  - Composants `Sprite/…` exportés en SVG dans `assets/sprites/` (1 case = 64 px)
- Règle : tout nouveau visuel est d'abord dessiné dans Figma, puis exporté (exception : clim, solaire, cache, variantes de serveur et icônes BDD/GPU ont été dessinés à la main en SVG avec la même palette, quota Figma atteint — à recopier dans Figma) ; le code ne dessine que les éléments dynamiques (LED, files, requêtes, textes).
- Police : JetBrains Mono.
