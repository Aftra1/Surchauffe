// SURCHAUFFE — Mode infini : progression continue, sauvegarde automatique, améliorations, événements au hasard
'use strict';

// ---------- Réglages (faciles à équilibrer) ----------
const CFG = {
  cols: 6, rows: 12,          // 12 rangées au maximum ; 9 visibles avant l'agrandissement
  dayLength: 360,             // secondes réelles pour 24 h de jeu (1 heure de jeu = 15 s)
  // Utilisateurs : ils font le trafic, et ils viennent (ou partent) selon la qualité du service
  users: { start: 40, perReq: 50,          // 50 utilisateurs = 1 requête/s en moyenne
           gainFast: 0.02, gainSlow: 0.005, lossLost: 0.15, lossOffline: 0.5, min: 10 },
  slotPrices: [0, 250, 2000, 8000, 20000, 45000, 90000, 160000, 400000, 500000, 650000, 800000, 5e6, 6e6, 7e6, 8.5e6, 1e7, 1.2e7, 3e7, 3.5e7, 4e7, 4.5e7, 5e7, 6e7, 7e7, 8.5e7, 1e8, 1.2e8, 1.5e8, 1.8e8, 2.2e8, 2.6e8], // prix des emplacements (le 1er est offert)
  roomPrice: 25000,                        // (ancien) agrandir la salle
  serverLevel: { max: 10, cost: 300, growth: 3, speed: 0.25, heat: 0.15 }, // niveaux de serveur
  priceGrowth: { fan: 1.5, ups: 1.6 },     // chaque achat du même type coûte plus cher
  travelSpeed: 4,             // cases / s le long des câbles
  request: { process: 0.5, timeout: 8, gain: 1 },  // valeurs de base, modifiées par les améliorations
  server: { cores: 2, queue: 6 },
  lb: { buffer: 10, rate: 20 },
  startMoney: 100,
  heat: {
    ambient: 22,          // °C de la salle
    idle: 1,              // °C/s produits par un serveur allumé à vide
    full: 8,              // °C/s produits par un serveur à pleine charge
    lb: 0.4,              // °C/s produits par le load balancer
    dissipate: 0.03,      // refroidissement naturel (proportionnel à l'écart avec l'ambiante)
    diffuse: 0.3,         // vitesse à laquelle la chaleur se propage aux cases voisines
    slow1: 60, slow2: 75, crash: 85,   // seuils
    speed1: 0.7, speed2: 0.4,          // vitesse de traitement au-dessus de slow1 / slow2
    crashTime: 15,        // secondes d'arrêt d'urgence
  },
  wear: { full: 0.03, support: 90, idle: 0.3, hotFrom: 45, hotSpan: 15, warn: 70, repair: 60, repairPct: 0.08, techDelay: 30 }, // usure %/s à pleine charge (≈ 9 jours de jeu) · le support répare tout seul une panne après 6 h de jeu (technicien : 30 s)
  fan: { price: 30, cool: [0, 1, 2, 3], filterPrice: 20 }, // °C/s retirés sur la zone 3×3 par vitesse · filtre à poussière
  power: {
    base: 1000,            // W fournis par l'arrivée secteur au départ
    upgrade: 500, upgradePrice: 150, upgradeGrowth: 1.8, maxUpgrades: 30,  // augmenter l'abonnement (prix ×1,8 par palier, puis ×1,3 après le 10e)
    server: [150, 300],    // W d'un serveur à 2 cœurs : à vide / à pleine charge
    lb: 100,               // W du load balancer
    fan: [0, 30, 60, 100], // W d'un ventilateur selon sa vitesse
    tripDelay: 2.5,        // s de surcharge avant que le disjoncteur saute
    billPerKw: 2,          // $ par kW moyen consommé, facturés à chaque heure de jeu (15 s)
    ups: { price: 150, capacity: 20000, recharge: 250 }, // onduleur : réserve en joules, recharge en W
  },
  sellRatio: 0.5,
  liquidPrice: 5000,   // refroidissement liquide d'un serveur : sa chaleur ×0,4
  offline: { fullSim: 600 },   // 10 premières minutes simulées en détail, la suite au rythme mesuré
  dc: { price: 300000, rackPrice: 60000, rackGrowth: 1.7, rackRate: 8, maxRacks: 10, margin: 0.7, overflow: 0.5 }, // datacenter : 1 baie incluse, 8 req/s par baie, 70 % du gain (loyer)
  // Événements au hasard : un toutes les 80 à 160 s, parmi ceux débloqués (selon le nombre d'utilisateurs)
  events: {
    first: 150, every: [80, 160],
    pool: [
      { type: 'viral', users: 0, dur: 20 },
      { type: 'fan', users: 0 },
      { type: 'outage', users: 60, dur: 12 },
      { type: 'heatwave', users: 90, dur: 38 },
      { type: 'ddos', users: 110, dur: 10 },
      { type: 'bug', users: 150, dur: 20 },
      { type: 'vip', users: 300, dur: 8 },
      { type: 'leak', users: 0 },
      { type: 'promo', users: 400, dur: 40 },
    ],
  },
  eventWarn: 5,
  viralMult: 2,
  heatwave: 8,                 // °C ajoutés à la salle pendant la canicule
  ddos: { speed: 2.5, leakLoss: 1, leakHeat: 4 }, // vitesse (cases/s) · requêtes légitimes perdues et chaleur par pique qui passe
  ac:    { price: 800, growth: 1.6, power: 600, cool: 4, warmup: 5, users: 150 },  // climatiseur : refroidit 3 rangées entières
  solar: { price: 500, growth: 1.5, watts: 350, users: 100 },                      // panneau solaire : W au plus fort du jour
  cache: { price: 600, growth: 1.8, power: 60, hit: 0.25, max: 0.6, users: 250 },  // cache : sert 25 % des pages web (max 60 %)
  firewall: { price: 120, upgradePrice: 150, block: [0, 0.9, 1], power: 80, heat: 0.5 }, // niveau 0 = pas installé
};
// Arbre d'améliorations (menu) : chaque niveau coûte cost × growth^niveau
const UPGRADES = [
  { id: 'marketing', name: 'Marketing',          desc: 'Les nouveaux clients arrivent 15 % plus vite',      max: 10, cost: 60,   growth: 2.4 },
  { id: 'premium',   name: 'Offre premium',      desc: '+0,2 $ par requête traitée',                        max: 10, cost: 100,  growth: 2.3 },
  { id: 'speed',     name: 'Optimisation code',  desc: 'Les serveurs traitent 10 % plus vite',              max: 8,  cost: 150,  growth: 2.6 },
  { id: 'queue',     name: 'Mémoire tampon',     desc: '+2 places dans la file de chaque serveur',          max: 3,  cost: 120,  growth: 3 },
  { id: 'cores',     name: 'Processeurs',        desc: '+1 cœur par serveur (plus de chaleur et de watts)', max: 2,  cost: 1500, growth: 5 },
  { id: 'lbcap',     name: 'Load balancer pro',  desc: '+5 places tampon et +10 envois/s (le goulot des grosses usines)', max: 5,  cost: 800,  growth: 4 },
  { id: 'cooling',   name: 'Ventilos turbo',     desc: 'Les ventilateurs refroidissent 25 % de plus',       max: 3,  cost: 300,  growth: 3 },
  { id: 'eco',       name: 'Basse consommation', desc: 'Les serveurs consomment 10 % de moins',             max: 3,  cost: 400,  growth: 3 },
  { id: 'breaker',   name: 'Disjoncteur intelligent', desc: 'Se réarme tout seul 8 s après avoir sauté',    max: 1,  cost: 600,  growth: 1 },
  { id: 'autofan',   name: 'Ventilos intelligents', desc: 'Les ventilateurs règlent leur vitesse tout seuls selon la chaleur (moins de watts quand c\'est froid)', max: 1, cost: 2500, growth: 1 },
  { id: 'fiber',     name: 'Fibre optique',      desc: '+40 requêtes/s sur le câble Internet (sinon le trafic plafonne)', max: 4, cost: 15000, growth: 4 },
  { id: 'lb2',       name: 'Load balancer dédié', desc: 'Un 2e load balancer pour un type de requête (à choisir sur le load balancer)', max: 1, cost: 12000, growth: 1 },
  { id: 'auto',      name: 'Gestionnaire',       desc: 'Achète tout seul l\'amélioration la moins chère dès que tu as 3× son prix', max: 1, cost: 40000, growth: 1 },
  { id: 'throttle',  name: 'Bridage thermique',  desc: 'À 80 °C, un serveur ne prend plus de nouvelles requêtes au lieu de planter (reprend sous 70 °C)', max: 1, cost: 700, growth: 1 },
  { id: 'floor',     name: 'Sol surélevé',       desc: 'L\'air froid passe sous les serveurs : −10 % de chaleur dans toute la salle', max: 1, cost: 8000, growth: 1 },
  { id: 'tech',      name: 'Technicien',         desc: 'Nettoie les ventilateurs bouchés et répare les serveurs en panne tout seul (niv. 2 : entretien préventif)', max: 2,  cost: 900,  growth: 3 },
];
// Prestige : actions gagnées en entrant en bourse, permanentes (gardées d'une partie à l'autre)
// GROSSE MISE À JOUR « Cloud Empire » : nouvelles clés de sauvegarde, tout le monde repart de zéro
const META_KEY = 'surchauffe-meta-v3';
const OLD_KEYS = ['surchauffe-infini', 'surchauffe-meta', 'surchauffe-v2', 'surchauffe-meta-v2'];
const OLD_SAVE = (() => { try { return OLD_KEYS.some(k2 => localStorage.getItem(k2)); } catch { return false; } })();
try { OLD_KEYS.forEach(k2 => localStorage.removeItem(k2)); } catch {}
const META = (() => { try { return { shares: 0, ipos: 0, ...JSON.parse(localStorage.getItem(META_KEY) || '{}') }; } catch { return { shares: 0, ipos: 0 }; } })();
const saveMeta = () => { try { localStorage.setItem(META_KEY, JSON.stringify(META)); } catch {} };
// Rangs de l'entreprise : chaque rang donne 1 point de boutique et débloque du contenu
const RANKS = [
  { name: 'Garage',          at: 0 },
  { name: 'Startup',         at: 1000,     unlock: 'l\'écran Gestion : ton équipe, tes clients et les chantiers' },
  { name: 'PME',             at: 5000,     unlock: 'les influenceurs et de nouveaux employés' },
  { name: 'Scale-up',        at: 50000,    unlock: 'la pub TV et les grands comptes' },
  { name: 'Licorne',         at: 250000,   unlock: 'la pub mondiale et de nouveaux chantiers' },
  { name: 'Géant du cloud',  at: 1000000,  unlock: 'les derniers chantiers et l\'informatique quantique' },
  { name: 'Datacenter n° 1', at: 10000000, unlock: 'la nouvelle ère (prestige)' },
  { name: 'Légende',         at: 100000000 },
];
// ===================== EMPIRE MONDIAL : datacenters sur la carte du monde =====================
const REGIONS = {
  eu: { name: 'Europe',           tz: 1,  w: 0.30 },
  na: { name: 'Amérique du Nord', tz: -5, w: 0.30 },
  sa: { name: 'Amérique du Sud',  tz: -3, w: 0.10 },
  as: { name: 'Asie',             tz: 8,  w: 0.22 },
  oc: { name: 'Océanie',          tz: 10, w: 0.08 },
  af: { name: 'Afrique et Moyen-Orient', tz: 3, w: 0.10, rank: 5 },   // marché ouvert au rang Géant du cloud
};
const regOpen = reg => (S.rank || 0) >= (REGIONS[reg].rank || 0);
const regW = reg => { let t = 0; for (const k in REGIONS) if (regOpen(k)) t += REGIONS[k].w; return regOpen(reg) ? REGIONS[reg].w / t : 0; };
const CITIES = [
  { id: 'paris',     name: 'Paris',         reg: 'eu', lon: 2.35,   lat: 48.85, rank: 1, lx: 4, ly: 24 },
  { id: 'londres',   name: 'Londres',       reg: 'eu', lon: -0.12,  lat: 51.5,  rank: 1, lx: -26, ly: 2 },
  { id: 'newyork',   name: 'New York',      reg: 'na', lon: -74,    lat: 40.7,  rank: 1 },
  { id: 'francfort', name: 'Francfort',     reg: 'eu', lon: 8.68,   lat: 50.11, rank: 2, lx: 30, ly: 4 },
  { id: 'sanfran',   name: 'San Francisco', reg: 'na', lon: -122.4, lat: 37.8,  rank: 2 },
  { id: 'tokyo',     name: 'Tokyo',         reg: 'as', lon: 139.7,  lat: 35.7,  rank: 3 },
  { id: 'saopaulo',  name: 'São Paulo',     reg: 'sa', lon: -46.6,  lat: -23.5, rank: 3 },
  { id: 'singapour', name: 'Singapour',     reg: 'as', lon: 103.8,  lat: 1.35,  rank: 4 },
  { id: 'mumbai',    name: 'Mumbai',        reg: 'as', lon: 72.8,   lat: 19.1,  rank: 4 },
  { id: 'sydney',    name: 'Sydney',        reg: 'oc', lon: 151.2,  lat: -33.9, rank: 4 },
  { id: 'dubai',     name: 'Dubaï',         reg: 'af', lon: 55.3,   lat: 25.2,  rank: 5, lx: -12 },
  { id: 'joburg',    name: 'Johannesburg',  reg: 'af', lon: 28,     lat: -26.2, rank: 5 },
  { id: 'seoul',     name: 'Séoul',         reg: 'as', lon: 127,    lat: 37.6,  rank: 5, lx: -14, ly: -2 },
  { id: 'toronto',   name: 'Toronto',       reg: 'na', lon: -79.4,  lat: 43.7,  rank: 5, lx: -10, ly: -4 },
  { id: 'stockholm', name: 'Stockholm',     reg: 'eu', lon: 18.1,   lat: 59.3,  rank: 5 },
  { id: 'reykjavik', name: 'Reykjavik',     reg: 'eu', lon: -21.9,  lat: 64.1,  rank: 4, secret: () => (S.world && S.world.dcs.length >= 8) || (S.goalsDone || []).length >= 30 },   // ville secrète : 8 datacenters
];
// prix de l'électricité (×) et risque naturel par ville
const CITY_X = { paris: [1], londres: [1.1], newyork: [1.1, 'ouragan'], francfort: [1.15], sanfran: [1.2, 'séisme'], tokyo: [1.3, 'séisme'], saopaulo: [0.9], singapour: [1.2, 'typhon'], mumbai: [0.8, 'canicule'], sydney: [1.1, 'canicule'],
  dubai: [0.7, 'canicule'], joburg: [0.85], seoul: [1.1], toronto: [0.8], stockholm: [0.6], reykjavik: [0.4] };
const cityOpen = c => (S.rank || 0) >= c.rank && (!c.secret || c.secret()) && (S.challenge !== 'europe' || c.reg === 'eu');
const SPECS = { none: { name: 'Généraliste', txt: 'aucun bonus' }, ia: { name: 'IA', txt: '+3 % de revenus de tous les datacenters' }, stock: { name: 'Stockage', txt: '−25 % d\'entretien ici' }, stream: { name: 'Streaming', txt: '+15 % de capacité ici' } };
// Baies nouvelle génération (par datacenter) et mégaprojets : la fin de partie, à partir du rang Géant du cloud
const GENS = [{ name: 'Gen 1', mult: 1 }, { name: 'Gen 2', mult: 2, price: 4e8 }, { name: 'Gen 3', mult: 4, price: 1.5e9 }];
const genPrice = d => Math.round(GENS[(d.gen || 0) + 1].price * (1 + d.racks / 20));
const MEGA = [
  { id: 'cable', name: 'Câble sous-marin',     txt: 'Les continents s\'entraident à 100 % (au lieu de 70 %) et +10 % de revenus des datacenters', price: 3e9 },
  { id: 'sat',   name: 'Satellites',           txt: 'Deux fois moins de crises, plus aucune coupure de courant dans les datacenters', price: 8e9 },
  { id: 'polar', name: 'Datacenter polaire',   txt: '+25 % de capacité partout et entretien des baies divisé par 2 (refroidissement gratuit)', price: 2e10 },
  { id: 'sub',   name: 'Datacenter sous-marin', txt: '+15 % de capacité partout, refroidi par l\'océan, et les crises de surchauffe disparaissent', price: 4e10 },
  { id: 'orbit', name: 'Datacenter en orbite',  txt: 'Le projet ultime : +40 % de capacité partout et les régions s\'entraident sans limite', price: 1.5e11 },
];
const hasMega = id => !!(S && S.world && (S.world.mega || []).includes(id));
const WCFG = {
  dcPrices: [150e3, 600e3, 2.5e6, 10e6, 40e6, 150e6, 500e6, 1.2e9, 2e9, 3e9, 4e9, 5e9, 6.5e9, 8e9, 1e10],
  rackPrice: 20000, rackGrowth: 1.04, rackCap: 2500, rackUpkeep: 12,   // clients par baie, $/s par baie
  coolPrice: 60000, coolMax: 3,                                            // +10 % de capacité par niveau, moins de surchauffes
  mgrHire: 50000, mgrSalary: 15,
  crisisEvery: [150, 320], mgrFix: 15, crisisMult: { panne: 0.5, surchauffe: 0.4, coupure: 0.2, 'séisme': 0.3, ouragan: 0.35, typhon: 0.35, canicule: 0.5, cyberattaque: 0.4, 'rançongiciel': 0.2 },
};
const STAFF = {
  ing:  { name: 'Ingénieurs',  txt: 'Chacun rend tous tes serveurs 3 % plus rapides', salary: 8 },
  com:  { name: 'Commerciaux', txt: '+2 % de croissance des clients chacun',                             salary: 6 },
  tech: { name: 'Techniciens', txt: 'Réparent tout seuls les serveurs en panne (plus vite à plusieurs)', salary: 5 },
  sec:  { name: 'Équipe sécurité', txt: 'Bloquent une partie des attaques et des pirates (−5 % chacun, jusqu\'à −50 %)', salary: 7, rank: 2 },
  rd:   { name: 'Équipe R&D',      txt: 'Points de recherche 10 % plus vite chacun', salary: 6, rank: 1 },
  sup:  { name: 'Équipe support',  txt: 'Remonte la satisfaction en continu', salary: 4, rank: 1 },
  int:  { name: 'Stagiaires',      txt: '+1 % de croissance chacun, pas chers… mais parfois maladroits', salary: 1, rank: 1 },
};
const CAMPAIGNS = [                              // coût = ~40 $ par client gagné ; relances longues (le rythme reste sur plusieurs jours)
  { id: 'web',   name: 'Pub sur le web',    gain: 0.03, cd: 10800,  cost: 1.2, rank: 0 },
  { id: 'influ', name: 'Influenceurs',      gain: 0.06, cd: 43200,  cost: 2.4, rank: 2 },
  { id: 'tv',    name: 'Pub à la télé',     gain: 0.10, cd: 86400, cost: 4,   rank: 3 },
  { id: 'world', name: 'Campagne mondiale', gain: 0.20, cd: 259200, cost: 8,   rank: 4 },
];
const RIVALS = [
  { id: 'nimbus',  name: 'NimbusHost',  users: 3000,    price: 250e3, rank: 1 },
  { id: 'berry',   name: 'CloudBerry',  users: 40000,   price: 12e6,  rank: 3 },
  { id: 'forge',   name: 'ByteForge',   users: 100000,  price: 150e6, rank: 4 },
  { id: 'stratus', name: 'Stratus',     users: 500000,     price: 1.5e9, rank: 5 },
  { id: 'mega',    name: 'MegaGrid',    users: 2.5e6,     price: 12e9,  rank: 5 },
  { id: 'titan',   name: 'TitanCloud',  users: 5e6,       price: 4e10,  rank: 6 },
  { id: 'omni',    name: 'OmniHost',    users: 1e7,       price: 1e11,  rank: 6 },
  { id: 'hyper',   name: 'HyperScale',  users: 2e7,       price: 2.5e11, rank: 6 },
];
const W = () => S.world || (S.world = { dcs: [], staff: { ing: 0, com: 0, tech: 0 }, cds: {}, bought: [], nextCrisis: 0, last: {} });
const worldDCs = () => (S && S.world ? S.world.dcs : []);
const cityOf = id => CITIES.find(c => c.id === id);
const dcUpkeep = d => d.racks * WCFG.rackUpkeep * (hasMega('polar') ? 0.5 : 1) * ((CITY_X[d.city] || [1])[0]) * (d.green ? 0.6 : S.hard ? 1.2 : 1) * (d.spec === 'stock' ? 0.75 : 1);
const rackUpkeepAll = () => worldDCs().reduce((a, d) => a + dcUpkeep(d), 0);
const totalRacks = () => worldDCs().reduce((a, d) => a + d.racks, 0);
const dcPrice = () => WCFG.dcPrices[Math.min(WCFG.dcPrices.length - 1, worldDCs().length)];
const rackPrice2 = () => Math.round(WCFG.rackPrice * Math.pow(WCFG.rackGrowth, totalRacks()));
const coolPrice = d => Math.round(WCFG.coolPrice * Math.pow(4, d.cool || 0) * (1 + worldDCs().length * 0.5));
const staffN = k => (W().staff[k] || 0);
const rankPay = () => 1 + 0.5 * (S.rank || 0);
const staffHire = k => Math.round(STAFF[k].salary * 600 * Math.pow(1.25, staffN(k)) * rankPay());
const salaries = () => Object.keys(STAFF).reduce((a, k) => a + staffN(k) * STAFF[k].salary * rankPay(), 0) + worldDCs().filter(d => d.mgr).length * WCFG.mgrSalary * rankPay() + (S.world && S.world.dirs ? Object.keys(S.world.dirs).length * 40 * rankPay() : 0);
const dcCap = d => d.racks * WCFG.rackCap * (1 + 0.5 * Math.max(0, (S.rank || 0) - 3)) * (1 + 0.1 * (d.cool || 0)) * (1 + 0.05 * effN('ing')) * (1 + 0.05 * ceoLv('tech')) * (hasRes('dcopt') ? 1.25 : 1) * (d.crisis ? WCFG.crisisMult[d.crisis.type] : 1) * GENS[d.gen || 0].mult * (hasMega('polar') ? 1.25 : 1) * (hasMega('sub') ? 1.15 : 1) * (hasMega('orbit') ? 1.4 : 1) * (d.spec === 'stream' ? 1.15 : 1) * evCap(d) * (hasRes('ia2') ? 1.1 : 1);
const localHour = reg => ((hourOfDay() - 1 + REGIONS[reg].tz) % 24 + 24) % 24;
const regionLoad = reg => 0.7 + 0.35 * Math.cos(2 * Math.PI * (localHour(reg) - 15) / 24);   // pic vers 15 h locale
const roomW = () => (S.world && S.world.roomW != null ? S.world.roomW : 1);   // poids de la salle dans la satisfaction
const roomRate = () => Math.max(1, Math.min(fiberCap(), capacity() / 2.5, Math.min(lbRateN(), netCap())));   // req/s que la salle QG peut vraiment traiter
const roomClients = () => roomRate() / Math.max(0.3, dayMult()) * CFG.users.perReq * reqScale();   // clients que ta salle peut servir
const REQ_SCALE = [1, 3, 15, 80, 900];
const NET_STAGE = [1, 1.3, 1.7, 2.2, 3.5];   // un plus grand datacenter a un plus gros répartiteur et un réseau plus rapide
const reqScale = () => REQ_SCALE[stage()] * (hasWork('ai') ? 1.25 : 1);   // plus la salle est moderne, plus une requête représente de clients
function worldFlow() {                            // un seul datacenter : les clients en trop ne sont pas servis
  const C = S.users + contractUsers(), rest = Math.max(0, C - roomClients());
  return { C, rest, served: 0, unmet: rest, u: C > 0 ? rest / C : 0, per: {}, cap: 0 };
}
function worldFlowOld() {
  const C = S.users + contractUsers(), rest = Math.max(0, C - roomClients());
  let served = 0, unmet = 0, spare = 0; const per = {};
  for (const reg in REGIONS) {
    const dem = rest * regW(reg) * regionLoad(reg) * evDem(reg), cap = worldDCs().filter(d => cityOf(d.city).reg === reg).reduce((a, d) => a + dcCap(d), 0) + (reg === 'eu' ? hq2Cap() : 0);
    const sv = Math.min(dem, cap); served += sv; unmet += dem - sv; spare += cap - sv; per[reg] = { dem, cap, sv };
  }
  const cross = evOn('cable') ? 0 : Math.min(unmet, spare * (hasMega('orbit') ? 1.5 : hasMega('cable') ? 1 : 0.7));    // un autre continent peut aider, avec de la latence
  served += cross; unmet -= cross;
  return { C, rest, served, unmet, u: C > 0 ? unmet / C : 0, per, cap: worldDCs().reduce((a, d) => a + dcCap(d), 0) + hq2Cap() };
}
function stepWorld(dt) {
  const w = W(), F = worldFlow(); w.last = F;
  // revenus des datacenters et dépenses (baies, salaires)
  const income = 0;
  const costs = salaries() * dt;
  S.money += income - costs; S.stats.earned += income; S.stats.bills += costs; S.stats.dcEarned = (S.stats.dcEarned || 0) + income; S.stats.rackCost = (S.stats.rackCost || 0) + rackUpkeepAll() * dt; S.stats.salCost = (S.stats.salCost || 0) + salaries() * dt;
  // croissance : bouche-à-oreille (fort au début) + effet boule de neige, freinés si des clients ne sont pas servis
  const sf = Math.max(0, Math.min(1, (S.rep - 40) / 45)), C = S.users;
  const g = 0.018 * (1 + 0.15 * Math.max(0, (S.rank || 0) - 3)) * (1 + 0.02 * effN('com') + 0.01 * effN('int') + 0.05 * ceoLv('grow')) * (hasRes('viral') ? 1.2 : 1) * shareUsers() * growthExt();
  const organic = S.power.tripped ? 0 : sf * (2.5 * Math.max(0, 1 - C / 20000) + C * g / 3600) * Math.pow(1 - Math.min(1, F.u), 2);
  const loss = C * F.u * 0.00006 * (S.loyal ? 0.7 : 1); w.loss = loss;
  S.users = Math.max(CFG.users.min, S.users + (organic - loss) * dt); w.net = organic - loss;
  // satisfaction : la part de clients servie par les datacenters compte autant que ce qui se passe dans la salle
  const share = F.C > 0 ? Math.min(1, (F.served + F.unmet) / F.C) : 0; w.roomW = Math.max(0.05, 1 - share);
  if (share > 0.01 || F.u > 0.02) S.rep += (100 * (1 - F.u) - S.rep) * Math.min(1, 0.15 * Math.max(share, F.u > 0.02 ? 0.5 : 0) * dt);
  if (F.u > 0.1 && !catchup && (w.warnAt || 0) < S.t && S.t > 300) { w.warnAt = S.t + 180; S.banner = { txt: `${Math.round(F.u * 100)} % DE TES CLIENTS N'ONT PAS DE PLACE : AJOUTE DES SERVEURS OU AGRANDIS TA SALLE`, life: 4, bad: true }; }
  if (S.money < 0 && salaries() > 0 && (w.quitAt = (w.quitAt || 0) + dt) >= 60) {
    w.quitAt = 0; const k = Object.keys(STAFF).find(x => staffN(x) > 0);
    if (k) { w.staff[k]--; S.banner = { txt: `TRÉSORERIE NÉGATIVE : UN EMPLOYÉ (${STAFF[k].name.toUpperCase()}) DÉMISSIONNE`, life: 3.5, bad: true }; }
    else { const d = worldDCs().find(x => x.mgr); if (d) { d.mgr = false; S.banner = { txt: 'TRÉSORERIE NÉGATIVE : UN MANAGER DÉMISSIONNE', life: 3.5, bad: true }; } }
  }
  // crises dans les datacenters (seulement quand tu joues)
  for (const d of worldDCs()) if (d.crisis) {
    d.crisis.age = (d.crisis.age || 0) + dt;
    const fix = d.crisis.type === 'rançongiciel' ? 600 : (d.mgr || S.auto ? WCFG.mgrFix : effN('tech') > 0 ? 60 / (1 + 0.25 * effN('tech')) : Infinity) * (S.plans && S.plans.backup ? 0.5 : 1);
    if (d.crisis.age >= fix) { d.crisis = null; S.stats.crisesFixed = (S.stats.crisesFixed || 0) + 1; if (Math.random() < 0.01) dropItem(); }
  }
  if (!catchup && !S.zen && worldDCs().length && S.t >= (w.nextCrisis || 0)) {
    w.nextCrisis = S.t + (WCFG.crisisEvery[0] + rng() * (WCFG.crisisEvery[1] - WCFG.crisisEvery[0])) * (hasMega('sat') ? 2 : 1) / freqMult() * (evOn('storm') ? 0.5 : 1) / (S.challenge === 'crisis' ? 3 : 1);
    if (w.nextCrisis && S.t > 60) {
      const d = worldDCs()[Math.floor(rng() * worldDCs().length)];
      if (d && !d.crisis && rng() >= 0.2 * (d.sec || 0) && rng() >= Math.min(0.5, 0.05 * effN('sec'))) {   // la sécurité du site évite une partie des crises
        const risk = (CITY_X[d.city] || [])[1];
        const types = ['panne', ...(hasMega('sat') ? [] : ['coupure']), ...(rng() > (d.cool || 0) * 0.3 && !hasMega('sub') ? ['surchauffe', 'surchauffe'] : []), ...(risk ? [risk] : [])], type = types[Math.floor(rng() * types.length)];
        d.crisis = { type, age: 0 }; logCrisis(d); S.banner = { txt: `CRISE À ${cityOf(d.city).name.toUpperCase()} : ${type.toUpperCase()} (TOUCHE ICI)`, life: 5, bad: true, city: d.city }; sfx(CRISIS_SFX[type] || 'alarm');
      }
    }
  }
}
const rankOf = u => RANKS.reduce((r, R2, i) => (u >= R2.at ? i : r), 0);
// Sur PC (souris), « touche » devient « clique » partout
const MOUSE = matchMedia('(hover: hover) and (pointer: fine)').matches;
const T = txt => !MOUSE || !txt ? txt : txt.replace(/touche = /g, 'clic = ')
  .replace(/\b(T|t)ouche-(le|les|la)\b/g, (m, a) => (a === 'T' ? 'C' : 'c') + 'lique dessus').replace(/\bTOUCHE-(LE|LES|LA)\b/g, 'CLIQUE DESSUS')
  .replace(/\b(T|t)ouchez\b/g, (m, a) => (a === 'T' ? 'C' : 'c') + 'liquez sur').replace(/TOUCHEZ/g, 'CLIQUEZ SUR')
  .replace(/\b(T|t)ouche\b/g, (m, a) => (a === 'T' ? 'C' : 'c') + 'lique sur').replace(/\bTOUCHE\b/g, 'CLIQUE SUR')
  .replace(/sur (encore|ici|une fois)/gi, '$1').replace(/\bd'un tap\b/g, "d'un clic").replace(/\bun tap\b/g, 'un clic');
if (!Array.isArray(META.ach)) META.ach = [];
// ---------- Succès (permanents : ils restent après une entrée en bourse) ----------
const ACH = [
  { id: 'k1',      name: 'Premier billet',       txt: 'Gagner 1 000 $ au total',                  ok: () => S.stats.earned >= 1000 },
  { id: 'hot',     name: 'Ça sent le brûlé',     txt: 'Subir une première surchauffe',            ok: () => S.stats.crashes >= 1 },
  { id: 'day7',    name: 'Une semaine en ligne', txt: 'Atteindre le jour 7',                      ok: () => dayNumber() >= 7 },
  { id: 'kinds',   name: 'Spécialiste',          txt: 'Avoir les 3 types de serveurs',            ok: () => ['std', 'db', 'gpu'].every(k => S.servers.some(sv => sv && (sv.kind || 'std') === k)) },
  { id: 'night',   name: 'Nuit blanche',         txt: 'Laisser tourner l\'usine 8 h hors ligne',   ok: () => S.longAway },
  { id: 'notrip',  name: 'Courant stable',       txt: '3 jours de jeu sans faire sauter le disjoncteur', ok: () => S.t - (S.lastTrip || 0) >= 3 * CFG.dayLength },
  { id: 'k100',    name: 'Petite entreprise',    txt: 'Gagner 100 000 $ au total',                ok: () => S.stats.earned >= 1e5 },
  { id: 'ddos50',  name: 'Forteresse',           txt: 'Bloquer 50 attaques DDoS',                 ok: () => S.stats.ddosBlocked >= 50 },
  { id: 'sun3',    name: 'Énergie verte',        txt: 'Installer 3 panneaux solaires',            ok: () => S.solars.length >= 3 },
  { id: 'cache10k',name: 'Mémoire d\'éléphant',  txt: 'Servir 10 000 réponses depuis le cache',   ok: () => (S.stats.cacheHits || 0) >= 1e4 },
  { id: 'fix10',   name: 'Mécano',               txt: 'Réparer ou entretenir 10 serveurs',        ok: () => (S.stats.repairs || 0) >= 10 },
  { id: 'k5',      name: 'Partenaire fiable',    txt: 'Réussir 5 contrats',                       ok: () => (S.stats.contractsDone || 0) >= 5 },
  { id: 'maxupg',  name: 'À fond',               txt: 'Monter une amélioration au maximum',       ok: () => UPGRADES.some(u => lvl(u.id) >= u.max) },
  { id: 'sat500',  name: 'Clients ravis',        txt: '100 % de satisfaction avec 500 clients',   ok: () => S.users >= 500 && Math.round(S.rep) >= 100 },
  { id: 'cool8',   name: 'Salle frigo',          txt: '8 serveurs allumés, aucun au-dessus de 45 °C', ok: () => srvCount() >= 8 && S.servers.every((sv, i) => sv && serverRuns(sv) && tempAt(SLOTS[i].c, SLOTS[i].r) <= 45) },
  { id: 'elite3',  name: 'Matériel de pro',      txt: 'Avoir 3 serveurs au niveau 5',             ok: () => S.servers.filter(sv => sv && (sv.level || 1) >= 5).length >= 3 },
  { id: 'day30',   name: 'Un mois sans fermer',  txt: 'Atteindre le jour 30',                     ok: () => dayNumber() >= 30 },
  { id: 'm1',      name: 'Millionnaire',         txt: 'Gagner 1 000 000 $ au total',              ok: () => S.stats.earned >= 1e6 },
  { id: 'u10k',    name: 'Géant du web',         txt: 'Atteindre 10 000 clients',                 ok: () => S.users >= 1e4 },
  { id: 'dc',      name: 'Ça s\'agrandit',       txt: 'Agrandir ta salle pour la première fois',  ok: () => stage() >= 1 },
  { id: 'licorne', name: 'Licorne',              txt: 'Atteindre le rang Licorne (250 000 clients)', ok: () => (S.rank || 0) >= 4 },
  { id: 'geant',   name: 'Géant du cloud',       txt: 'Atteindre 1 million de clients',           ok: () => (S.rank || 0) >= 5 },
  { id: 'empire',  name: 'Datacenter n° 1',      txt: 'Atteindre 10 millions de clients',         ok: () => (S.rank || 0) >= 6 },
  { id: 'gen3',    name: 'Salle pleine',         txt: 'Remplir les 32 emplacements du grand hall', ok: () => stage() >= 4 && S.servers.filter(Boolean).length >= 32 },
  { id: 'mega3',   name: 'Bâtisseur',            txt: 'Terminer 3 chantiers du bâtiment',         ok: () => ((S.world && S.world.works) || []).length >= 3 },
  { id: 'arm1',    name: 'Sobriété',             txt: 'Installer un serveur ARM',                 ok: () => S.servers.some(sv => sv && sv.kind === 'arm') },
  { id: 'cold1',   name: 'Au frais',             txt: 'Installer un serveur de stockage froid',   ok: () => S.servers.some(sv => sv && sv.kind === 'cold') },
  { id: 'floor',   name: 'Les pieds au frais',   txt: 'Poser un sol surélevé',                    ok: () => lvl('floor') >= 1 },
  { id: 'hq2',     name: 'L\'aile droite',       txt: 'Ouvrir l\'aile droite de ta salle',       ok: () => stage() >= 2 },
  { id: 'aisle',   name: 'Maniaque',             txt: 'Ranger une allée (même type sur une rangée)', ok: () => !!S.aisleSeen },
  { id: 'dc10',    name: 'Trois rangées',        txt: 'Ouvrir la troisième rangée',               ok: () => stage() >= 3 },
  { id: 'secret',  name: 'Tout en quantique',    txt: 'Avoir 8 serveurs quantiques',              ok: () => S.servers.filter(sv => sv && sv.kind === 'quantum').length >= 8 },
  { id: 'spec3',   name: 'Touche-à-tout',        txt: 'Avoir 6 types de serveurs différents',     ok: () => new Set(S.servers.filter(Boolean).map(sv => sv.kind || 'std')).size >= 6 },
  { id: 'green5',  name: 'Datacenter vert',      txt: 'Toiture solaire et 6 panneaux solaires',   ok: () => hasWork('roof') && S.solars.length >= 6 },
  { id: 'sec3',    name: 'Coffre-fort',          txt: 'Construire la salle blindée',              ok: () => hasWork('vault') },
  { id: 'racks500', name: 'Tout au max',         txt: '10 serveurs au niveau maximum',            ok: () => S.servers.filter(sv => sv && (sv.level || 1) >= CFG.serverLevel.max).length >= 10 },
  { id: 'sav',     name: 'Bas de laine',         txt: 'Placer 1 million de dollars',              ok: () => (S.savings || 0) >= 1e6 },
  { id: 'chest7',  name: 'Fidèle au poste',      txt: 'Ouvrir 7 coffres du jour',                 ok: () => (S.stats.chests || 0) >= 7 },
  { id: 'day1m',   name: 'Grosse journée',       txt: 'Finir un jour de jeu à +1 million de dollars', ok: () => (S.days || []).some(d => d[1] >= 1e6) },
  { id: 'deal',    name: 'Grand compte',         txt: 'Tenir un contrat de grand compte',         ok: () => (S.stats.deals || 0) >= 1 },
  { id: 'gov',     name: 'Au service de l\'État', txt: 'Tenir un contrat de gouvernement',       ok: () => (S.stats.gov || 0) >= 1 },
  { id: 'star5',   name: 'Cinq étoiles',         txt: 'Note de 5 étoiles avec 100 000 clients',   ok: () => S.users >= 1e5 && stars() >= 5 },
  { id: 'neg',     name: 'Négociateur',          txt: 'Réussir une négociation',                  ok: () => (S.stats.negOK || 0) >= 1 },
  { id: 'team50',  name: 'Grande famille',       txt: 'Avoir 50 employés',                        ok: () => staffTotal() >= 50 },
  { id: 'dir3',    name: 'Comité de direction',  txt: 'Avoir 5 types d\'employés différents',    ok: () => Object.keys(STAFF).filter(k => staffN(k) > 0).length >= 5 },
  { id: 'ceo9',    name: 'PDG accompli',         txt: 'Monter toutes les compétences du PDG',     ok: () => ['grow', 'fin', 'tech'].every(k => ceoLv(k) >= 3) },
  { id: 'board5',  name: 'Le conseil t\'adore',  txt: 'Réussir 5 objectifs du conseil',          ok: () => ((S.board && S.board.won) || 0) >= 5 },
  { id: 'auto',    name: 'Pilote automatique',   txt: 'Laisser ta salle tourner seule',           ok: () => !!S.auto },
  { id: 'crisis50', name: 'Pompier',             txt: 'Régler 50 crises',                         ok: () => (S.stats.crisesFixed || 0) >= 50 },
  { id: 'ev10',    name: 'Survivant',            txt: 'Traverser 10 événements mondiaux',         ok: () => (S.stats.evCount || 0) >= 10 },
  { id: 'plan',    name: 'Prévoyant',            txt: 'Préparer un plan de secours',              ok: () => !!(S.plans && S.plans.backup) },
  { id: 'orbit',   name: 'Chantier final',       txt: 'Construire le centre de contrôle IA',      ok: () => hasWork('ai') },
  { id: 'galaxy',  name: 'Légende',              txt: 'Atteindre 100 millions de clients',        ok: () => (S.rank || 0) >= 7 },
  { id: 'quantum', name: 'Saut quantique',       txt: 'Installer un serveur quantique',           ok: () => S.servers.some(sv => sv && sv.kind === 'quantum') },
  { id: 'prestige', name: 'Nouvelle ère',        txt: 'Recommencer avec un bonus de prestige',    ok: () => (META.prestige || 0) >= 1 },
  { id: 'dc5',     name: 'Grand hall',           txt: 'Ouvrir le grand hall',                     ok: () => stage() >= 4 },
];
// ---------- Missions du jour (renouvelées chaque jour réel, elles avancent aussi hors ligne) ----------
const upgTotal = () => Object.values(S.upg).reduce((a, b) => a + b, 0);
const MISSIONS = [
  { id: 'proc',  txt: n => `Traiter ${fmtN(n)} requêtes`,               stat: () => S.processed,               goal: () => Math.max(300, Math.round(currentRate() * 900 / 50) * 50) },
  { id: 'earn',  txt: n => `Gagner ${fmtN(n)} $`,                        stat: () => S.stats.earned,            goal: () => Math.max(500, Math.round(gainPerReq() * currentRate() * 1200 / 100) * 100) },
  { id: 'ddos',  txt: n => `Bloquer ${n} attaques DDoS`,                 stat: () => S.stats.ddosBlocked,       goal: () => 8,  ok: () => S.firewall },
  { id: 'cool',  txt: n => `Tenir ${n} min de jeu sans surchauffe`,      stat: () => Math.floor((S.t - (S.lastCrash || 0)) / 60), goal: () => 15, best: true },
  { id: 'fix',   txt: n => `Entretenir ou réparer ${n} serveurs`,        stat: () => S.stats.repairs || 0,      goal: () => 2,  ok: () => S.t > 1800 },
  { id: 'upg',   txt: n => `Acheter ${n} améliorations`,                 stat: upgTotal,                        goal: () => 2,  ok: () => UPGRADES.some(u => lvl(u.id) < u.max) },
  { id: 'cache', txt: n => `Servir ${fmtN(n)} réponses depuis le cache`, stat: () => S.stats.cacheHits || 0,    goal: () => 500, ok: () => S.caches.length },
  { id: 'ctr',   txt: n => `Réussir ${n} contrat`,                       stat: () => S.stats.contractsDone || 0, goal: () => 1, ok: () => S.users >= CONTRACT.minUsers },
];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const missionVal = m => { const M = MISSIONS.find(x => x.id === m.id); return M.best ? M.stat() : M.stat() - m.base; };
// revenus par heure : échantillon toutes les 10 s sur les 10 dernières minutes
let fanAcc = 0;
function stepAutoFans(dt) {                       // vitesse selon la température la plus haute dans la zone 3×3 du ventilateur
  if (!lvl('autofan') || (fanAcc += dt) < 1) return; fanAcc = 0;
  for (const f of S.fans) {
    if (f.manual) continue;
    let t = 0; for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) { const c = f.c + dc, r = f.r + dr; if (c >= 0 && r >= 0 && c < COLS() && r < ROWS()) t = Math.max(t, tempAt(c, r)); }
    f.speed = t >= 55 ? 3 : t >= 42 ? 2 : t >= 30 ? 1 : 0;
  }
}
// 5. alerte de saturation : un type de requête perdu en masse → conseil adapté
let satAcc = 0;
function stepSaturation(dt) {
  if ((satAcc += dt) < 10) return; satAcc = 0;
  const L = S.stats.lostBy || {}, prev = S.lostPrev || {}; S.lostPrev = { ...L };
  if (catchup || (S.satCool || 0) > S.t) return;
  let worst = null, n = 0;
  for (const t in L) { const d = L[t] - (prev[t] || 0); if (d > n) { n = d; worst = t; } }
  if (!worst || n < 8) return;
  const advice = worst === 'db' ? 'AJOUTE UN SERVEUR BDD' : worst === 'ai' ? 'AJOUTE UN SERVEUR GPU' : (worst === 'image' || worst === 'stream') ? 'AJOUTE UN GPU OU UN SERVEUR' : 'AJOUTE UN SERVEUR OU AMÉLIORE LE LOAD BALANCER';
  S.banner = { txt: `${REQ[worst].name.toUpperCase()} : ${n} PERDUES EN 10 s — ${advice}`, life: 4, bad: true }; S.satCool = S.t + 90;
}
function showWin() {                               // écran de fin : Empire mondial atteint, on peut continuer
  S.winPending = false;
  const w = W(), st = S.stats;
  $('ov-title').textContent = 'DATACENTER N° 1 !';
  $('ov-stars').hidden = true; $('ov-goals').hidden = true; $('ov-prog').hidden = true; $('ov-name').hidden = true; $('ov-more').hidden = true;
  $('ov-text').textContent = `Le datacenter de ${companyName()} est devenu le n° 1 : 10 millions de clients te font confiance.\n\n` +
    `Temps de jeu : ${fmtDur(S.t)} (jour ${dayNumber()})\n` +
    `Clients : ${fmtN(S.users)}\n` +
    `Salle : ${STAGES[stage()].name} · ${S.servers.filter(Boolean).length} serveurs\n` +
    `Chantiers : ${(w.works || []).length}/${WORKS.length} · gagné ${fmtN(st.earned)} $\n` +
    `Valeur : ${fmtN(valuation())} $ · score ${fmtN(finalScore())}\n` +
    `\nTu peux continuer à grandir.`;
  $('ov-btn').textContent = 'CONTINUER À JOUER'; $('ov-btn').hidden = false;
  $('overlay').classList.remove('hidden'); S.running = false; sfx('rank'); fireworks(6); (S.runLog = S.runLog || []).push([dayNumber(), 'Datacenter n° 1']);
}
const valuation = () => Math.round(Math.max(0, incomePerHour()) * 15 + S.users * 60 + S.money * 0.5);
function stepRank() {
  const r = rankOf(S.users);
  if (r > (S.rank || 0)) {
    S.rank = r; META.points = (META.points || 0) + 1;
    const best = META.best || (META.best = { rank: 0, users: 0 }); best.rank = Math.max(best.rank, r); saveMeta();
    S.banner = { txt: `NOUVEAU RANG : ${RANKS[r].name.toUpperCase()} ! +1 POINT DE BOUTIQUE`, life: 4.5 }; sfx('rank'); (S.runLog = S.runLog || []).push([dayNumber(), `Rang ${RANKS[r].name}`]); if (!catchup) setTimeout(() => fireworks(2.5), 300);
    if (!catchup) celebrate(RANKS[r].name.toUpperCase(), RANKS[r].unlock ? `Débloqué : ${RANKS[r].unlock}` : `${fmtN(RANKS[r].at)} clients`);
  }
  if ((S.rank || 0) >= 6 && !S.won) { S.won = true; META.wins = (META.wins || 0) + 1; saveMeta(); if (catchup) S.winPending = true; else setTimeout(showWin, 4200); }
  const best = META.best || (META.best = { rank: 0, users: 0 });
  if (S.users > best.users) { best.users = Math.round(S.users); best.stage = Math.max(best.stage || 0, stage()); best.days = Math.max(best.days || 0, dayNumber()); }
}
function stepChallenge() {
  stepRank();
  const CH = S.challenge && CHALLENGES[S.challenge];
  if (CH && CH.limit && !S.challengeDone && !S.challengeFailed && S.t > CH.limit) { S.challengeFailed = true; S.banner = { txt: `DÉFI « ${CH.name.toUpperCase()} » RATÉ : TEMPS ÉCOULÉ`, life: 4.5, bad: true }; }
  if (!S.challenge || S.challengeDone || S.challengeFailed || (CH && CH.free) || S.users < ((CH && CH.goal) || 5000)) return;
  S.challengeDone = true; META.points = (META.points || 0) + 3; (META.challenges = META.challenges || []).includes(S.challenge) || META.challenges.push(S.challenge); saveMeta();
  S.banner = { txt: `DÉFI « ${CHALLENGES[S.challenge].name.toUpperCase()} » RÉUSSI : +3 POINTS DE BOUTIQUE`, life: 4.5 }; sfx('ipo'); celebrate('DÉFI RÉUSSI', CHALLENGES[S.challenge].name);
}
function stepEconomy(dt) {
  stepChallenge();
  // R&D : un point toutes les 5 min de jeu
  const rdT = 300 / (1 + 0.1 * effN('rd')); if ((S.rdAcc = (S.rdAcc || 0) + dt) >= rdT) { S.rdAcc -= rdT; S.rd = (S.rd || 0) + 1; if (!catchup) S.banner = { txt: '+1 POINT DE RECHERCHE (MENU → AMÉLIO.)', life: 2.5 }; }
  // prêt : remboursé automatiquement chaque seconde
  if (S.loan) { const p = Math.min(S.loan.left, S.loan.perSec * dt); S.money -= p; S.loan.left -= p; S.stats.bills += p; if (S.loan.left <= 0.5) { S.loan = null; if (!catchup) S.banner = { txt: 'PRÊT REMBOURSÉ', life: 2.5 }; } }
  // assurance : prime à chaque minute de jeu
  if (S.insured && (S.insAcc = (S.insAcc || 0) + dt) >= 60) { S.insAcc -= 60; const prem = insPremium(); S.money -= prem; S.stats.bills += prem; S.stats.insPaid = (S.stats.insPaid || 0) + prem; }
  stepEndless(); stepWeekly();
}
const insPremium = () => Math.max(20, Math.round(incomePerHour() * 0.04 / 60));   // ≈ 4 % des revenus
// ---------- 19. Objectifs infinis (quand les 18 sont faits) ----------
function stepEndless() {
  if (GOALS.some(g => !S.goalsDone.includes(g.id))) return;
  const E = S.endless;
  if (!E) { const n = (S.endlessN = (S.endlessN || 0) + 1), kind = ['users', 'proc', 'earn'][n % 3];
    const goal = kind === 'users' ? Math.round(S.stats.maxUsers * 1.25 / 100) * 100 : kind === 'proc' ? Math.round(S.processed * 1.5 / 1000) * 1000 : Math.round(S.stats.earned * 1.5 / 1000) * 1000;
    S.endless = { kind, goal, reward: Math.max(5000, Math.round(incomePerHour() * 0.5 / 100) * 100), n }; return; }
  const cur = E.kind === 'users' ? S.users : E.kind === 'proc' ? S.processed : S.stats.earned;
  if (cur >= E.goal) { S.money += E.reward; S.banner = { txt: `OBJECTIF BONUS ${E.n} : +${fmtN(E.reward)} $`, life: 3 }; sfx('goal'); S.endless = null; }
}
const endlessTxt = E => E.kind === 'users' ? `Atteindre ${fmtN(E.goal)} clients` : E.kind === 'proc' ? `Traiter ${fmtN(E.goal)} requêtes au total` : `Gagner ${fmtN(E.goal)} $ au total`;
const endlessCur = E => E.kind === 'users' ? S.users : E.kind === 'proc' ? S.processed : S.stats.earned;
// ---------- 20. Défi de la semaine ----------
const weekKey = () => { const d = new Date(), j = new Date(d.getFullYear(), 0, 1); return `${d.getFullYear()}-S${Math.ceil(((d - j) / 864e5 + j.getDay() + 1) / 7)}`; };
const WEEKLY = [
  { id: 'proc',  txt: n => `Traiter ${fmtN(n)} requêtes cette semaine`,       stat: () => S.processed,          goal: () => Math.max(5000, Math.round(currentRate() * 3600 * 2 / 1000) * 1000) },
  { id: 'earn',  txt: n => `Gagner ${fmtN(n)} $ cette semaine`,               stat: () => S.stats.earned,       goal: () => Math.max(20000, Math.round(incomePerHour() * 3 / 1000) * 1000) },
  { id: 'ddos',  txt: n => `Bloquer ${n} attaques cette semaine`,             stat: () => S.stats.ddosBlocked,  goal: () => 60 },
  { id: 'miss',  txt: n => `Réussir ${n} missions du jour cette semaine`,     stat: () => S.stats.missions || 0, goal: () => 9 },
  { id: 'racks', txt: n => `Ajouter ${n} baies cette semaine`,                stat: () => totalRacks(),         goal: () => 40,  ok: () => (S.rank || 0) >= 5 },
  { id: 'crises', txt: n => `Régler ${n} crises cette semaine`,               stat: () => S.stats.crisesFixed || 0, goal: () => 25, ok: () => (S.rank || 0) >= 5 },
  { id: 'deals', txt: n => `Tenir ${n} grands comptes cette semaine`,         stat: () => S.stats.deals || 0,  goal: () => 3,   ok: () => (S.rank || 0) >= 5 },
];
function stepWeekly() {
  if (!S.weekly || S.weekly.week !== weekKey()) { const pool = WEEKLY.filter(x => !x.ok || x.ok()), W = pool[Math.floor(Math.random() * pool.length)];
    S.weekly = { week: weekKey(), id: W.id, base: W.stat(), goal: W.goal(), reward: Math.max(3000, Math.round(incomePerHour() / 100) * 100), done: false }; }
  const w = S.weekly, W = WEEKLY.find(x => x.id === w.id);
  if (!w.done && W.stat() - w.base >= w.goal) { w.done = true; S.money += w.reward; S.banner = { txt: `DÉFI DE LA SEMAINE RÉUSSI : +${fmtN(w.reward)} $`, life: 3.5 }; sfx('goal'); }
}
let autoAcc = 0;
function stepAutoBuy(dt) {
  if (!lvl('auto') || (autoAcc += dt) < 2) return; autoAcc = 0;
  const u = UPGRADES.filter(x => x.id !== 'auto' && lvl(x.id) < x.max && upgOpen(x)).sort((a, b) => upgCost(a) - upgCost(b))[0];
  if (u && S.money >= upgCost(u) * 3) { const c = upgCost(u); S.money -= c; S.upg[u.id] = lvl(u.id) + 1; S.stats.autoBuys = (S.stats.autoBuys || 0) + 1;
    if (!catchup) S.banner = { txt: `GESTIONNAIRE : ${u.name.toUpperCase()} NIV. ${lvl(u.id)}`, life: 2 }; }
}
function stepIncome() {
  S.inc = S.inc || [];
  if (!S.inc.length || S.t - S.inc[S.inc.length - 1][0] >= 10) { S.inc.push([S.t, S.stats.earned - S.stats.bills]); if (S.inc.length > 61) S.inc.shift(); }
}
const incomePerHour = () => { const a = S.inc || []; if (a.length < 2) return 0; const [t0, e0] = a[0], [t1, e1] = a[a.length - 1]; return t1 > t0 ? (e1 - e0) / (t1 - t0) * 3600 : 0; };
function stepDaily() {
  if (!S.daily || S.daily.date !== today()) {
    const pool = MISSIONS.filter(m => !m.ok || m.ok()).sort(() => Math.random() - 0.5).slice(0, 3);
    S.daily = { date: today(), list: pool.map(m => ({ id: m.id, base: m.best ? 0 : m.stat(), goal: m.goal(), done: false,
      reward: Math.max(300, Math.round(gainPerReq() * currentRate() * 600 / 50) * 50) })) };
    if (S.started && S.t > 60) S.banner = { txt: '3 NOUVELLES MISSIONS DU JOUR (MENU → OBJECTIFS)', life: 3.5 };
  }
  for (const m of S.daily.list) if (!m.done && missionVal(m) >= m.goal) {
    m.done = true; S.money += m.reward; S.stats.earned += m.reward; S.stats.missions = (S.stats.missions || 0) + 1;
    S.banner = { txt: `MISSION ACCOMPLIE : +${fmtN(m.reward)} $`, life: 3 }; sfx('goal');
  }
}
let achAcc = 0;
function checkAch(dt) {
  if ((achAcc += dt) < 1) return; achAcc = 0;
  stepDaily(); stepIncome(); stepAutoBuy(1); checkTips(); stepAutoFans(1); stepSaturation(1); stepEconomy(1);
  if (S.sandbox) return;
  for (const a of ACH) {
    if (META.ach.includes(a.id) || !a.ok()) continue;
    META.ach.push(a.id); saveMeta(); S.newAch = true;
    S.banner = { txt: `🏆 SUCCÈS : ${a.name.toUpperCase()}`, life: 3.5 }; sfx('goal');
  }
}
const sharesFor = maxUsers => Math.floor(Math.sqrt(maxUsers / 200));
// ---------- Boutique d'actions : chaque action gagnée donne 1 point à dépenser (le bonus passif reste) ----------
if (!Array.isArray(META.perks)) META.perks = [];
if (META.points == null) META.points = META.shares;
const PERKS = [
  { id: 'cash',   name: 'Trésorerie',          txt: 'Commence chaque partie avec 2 000 $ de plus',     cost: 1 },
  { id: 'fw',     name: 'Pare-feu inclus',     txt: 'Le pare-feu est déjà installé au départ',         cost: 1 },
  { id: 'srv2',   name: 'Deuxième serveur',    txt: 'Commence avec 2 serveurs standard',               cost: 2 },
  { id: 'turbo',  name: 'Ventilos d\'usine',   txt: 'Ventilos turbo niveau 1 offert',                  cost: 2 },
  { id: 'tech',   name: 'Technicien fidèle',   txt: 'Le technicien (niv. 1) est déjà embauché',        cost: 3 },
  { id: 'steel',  name: 'Matériel renforcé',   txt: 'Les serveurs s\'usent 30 % moins vite',            cost: 3 },
  { id: 'room',   name: 'Grande salle',        txt: 'La salle est déjà agrandie',                      cost: 5 },
  { id: 'brand',  name: 'Marque connue',       txt: 'Commence avec 100 clients au lieu de 25',         cost: 4 },
];
const hasPerk = id => META.perks.includes(id);
function applyPerk(id) { const was = META.perks; META.perks = [id]; applyPerks(); META.perks = was; }
function applyPerks() {
  if (hasPerk('cash')) S.money += 2000;
  if (hasPerk('fw')) S.firewall = 1;
  if (hasPerk('srv2')) S.servers[1] = newServer();
  if (hasPerk('turbo')) S.upg.cooling = Math.max(1, S.upg.cooling || 0);
  if (hasPerk('tech')) S.upg.tech = Math.max(1, S.upg.tech || 0);
  if (hasPerk('room') && stage() < 1) { S.stage = 1; S.expanded = true; try { floorCache = null; resize(); } catch {} }
  if (hasPerk('brand')) S.users = Math.max(S.users, 100);
}
const shareMoney = () => (1 + 0.1 * (META.prestige || 0)) * (1 + 0.01 * ((S && S.collect) || []).length) * (S && S.challenge === 'budget' ? 0.7 : 1) * (1 + 0.1 * META.shares) * (1 + 0.5 * (META.merges || 0)) * (S ? (S.tarif || 1) * offerMoney() : 1), shareUsers = () => (1 + 0.1 * (META.prestige || 0)) * (1 + 0.05 * META.shares) * (S ? Math.pow(1 / (S.tarif || 1), 1.5) * offerUsers() : 1);
// Recherche (R&D) : 1 point toutes les 5 min de jeu, à dépenser dans des technologies (pour la partie en cours)
const RESEARCH = [
  { id: 'ia2',      name: 'IA de gestion',        txt: '+10 % de vitesse de tous les serveurs',      cost: 6,  rank: 5 },
  { id: 'quantum',  name: 'Informatique quantique', txt: 'Débloque les serveurs quantiques (×3 de vitesse)', cost: 10, rank: 5 },
  { id: 'fastcode', name: 'Compilateur optimisé', txt: 'Serveurs 15 % plus rapides',            cost: 2 },
  { id: 'bigqueue', name: 'Files élargies',       txt: '+2 places dans chaque file',            cost: 2 },
  { id: 'cheapfix', name: 'Pièces détachées',     txt: 'Entretiens et réparations −50 %',        cost: 2 },
  { id: 'coolchip', name: 'Puces basse chaleur',  txt: 'Serveurs −15 % de chaleur',              cost: 3 },
  { id: 'greenpsu', name: 'Alimentations vertes', txt: 'Serveurs −15 % de watts',                cost: 3 },
  { id: 'viral',    name: 'Bouche-à-oreille',     txt: '+20 % de nouveaux clients',              cost: 4 },
  { id: 'dcopt',    name: 'Datacenter optimisé',  txt: 'Datacenter +25 % de débit',              cost: 4 },
  { id: 'aiopt',    name: 'Modèles compressés',   txt: 'Requêtes IA ×1,5 $',                     cost: 5 },
];
// coup de pouce de lancement : les nouveaux clients arrivent jusqu'à 5× plus vite au début, l'effet disparaît vers 500 clients
const launchBoost = () => S && S.users < 500 ? 1 + 4 * (1 - S.users / 500) : 1;
const hasRes = id => S && (S.research || []).includes(id);
const lvl = id => (S.upg && S.upg[id]) || 0;
const upgCost = u => Math.round(u.cost * Math.pow(u.growth, lvl(u.id)));
const coresN = () => CFG.server.cores + lvl('cores');
const queueN = () => CFG.server.queue + 2 * lvl('queue') + (hasRes('bigqueue') ? 2 : 0);
const processT = () => CFG.request.process * Math.pow(0.9, lvl('speed'));
const lbBufferN = () => CFG.lb.buffer + 5 * lvl('lbcap');
const lbRateN = () => Math.round((CFG.lb.rate + 10 * lvl('lbcap')) * NET_STAGE[stage()]);
const gainPerReq = () => (CFG.request.gain + 0.2 * lvl('premium')) * shareMoney() * (S && S.hard ? 2 : 1) * (S ? reqScale() * (1 + 0.05 * ceoLv('fin')) / (evOn('bots') ? 1.2 : 1) : 1);
const coolMult = () => Math.pow(1.25, lvl('cooling'));
const fanPrice = () => Math.round(CFG.fan.price * Math.pow(CFG.priceGrowth.fan, S.fans.length));
const acPrice = () => Math.round(CFG.ac.price * Math.pow(CFG.ac.growth, S.acs.length));
const solarPrice = () => Math.round(CFG.solar.price * Math.pow(CFG.solar.growth, S.solars.length));
const cachePrice = () => Math.round(CFG.cache.price * Math.pow(CFG.cache.growth, S.caches.length));
const upsPrice = () => Math.round(CFG.power.ups.price * Math.pow(CFG.priceGrowth.ups, S.upses.length));

// Objectifs : guident la progression, récompense en $ versée automatiquement
const srvCount = () => S.servers.filter(Boolean).length;
const maxLevel = () => Math.max(...S.servers.map(sv => (sv && sv.level) || 0));
const GOALS = [
  { id: 'c40',    txt: 'Atteindre 40 clients',              cur: () => S.users,        goal: 40,      reward: 100 },
  { id: 'fan1',   txt: 'Installer un ventilateur',          cur: () => S.fans.length,  goal: 1,       reward: 50 },
  { id: 'upg5',   txt: 'Acheter 5 améliorations',           cur: upgTotal,             goal: 5,       reward: 300 },
  { id: 'srv2',   txt: 'Avoir 2 serveurs',                  cur: srvCount,             goal: 2,       reward: 300 },
  { id: 'c100',   txt: 'Atteindre 100 clients',             cur: () => S.users,        goal: 100,     reward: 600 },
  { id: 'ups1',   txt: 'Installer un onduleur',             cur: () => S.upses.length, goal: 1,       reward: 300 },
  { id: 'fw',     txt: 'Installer le pare-feu',             cur: () => S.firewall,     goal: 1,       reward: 400 },
  { id: 'req5k',  txt: 'Traiter 5 000 requêtes',            cur: () => S.processed,    goal: 5000,    reward: 800 },
  { id: 'lvl3',   txt: 'Monter un serveur au niveau 3',     cur: maxLevel,             goal: 3,       reward: 1500 },
  { id: 'srv4',   txt: 'Avoir 4 serveurs',                  cur: srvCount,             goal: 4,       reward: 3000 },
  { id: 'c500',   txt: 'Atteindre 500 clients',             cur: () => S.users,        goal: 500,     reward: 4000 },
  { id: 'room',   txt: 'Agrandir la salle',                 cur: () => stage(),        goal: 1,       reward: 6000 },
  { id: 'srv6',   txt: 'Avoir 6 serveurs',                  cur: srvCount,             goal: 6,       reward: 10000 },
  { id: 'c2000',  txt: 'Atteindre 2 000 clients',           cur: () => S.users,        goal: 2000,    reward: 20000 },
  { id: 'lvl5',   txt: 'Monter un serveur au niveau 5',     cur: maxLevel,             goal: 5,       reward: 25000 },
  { id: 'srv8',   txt: 'Remplir les 8 emplacements',        cur: srvCount,             goal: 8,       reward: 40000 },
  { id: 'c5000',  txt: 'Atteindre 5 000 clients',           cur: () => S.users,        goal: 5000,    reward: 80000 },
  { id: 'st2',    txt: 'Ouvrir l\'aile droite de ta salle',  cur: () => stage(),        goal: 2,       reward: 100000 },
  { id: 'c25k',   txt: 'Atteindre 25 000 clients',          cur: () => S.users,        goal: 25000,   reward: 250000 },
  { id: 'st3',    txt: 'Ouvrir la troisième rangée',        cur: () => stage(),        goal: 3,       reward: 1e6 },
  { id: 'c100k',  txt: 'Atteindre 100 000 clients',         cur: () => S.users,        goal: 1e5,     reward: 3e6 },
  { id: 'st4',    txt: 'Ouvrir le grand hall',              cur: () => stage(),        goal: 4,       reward: 2e7 },
  { id: 'c1m',    txt: 'Atteindre 1 million de clients',    cur: () => S.users,        goal: 1e6,     reward: 1e8 },
  { id: 'c10m',   txt: 'Atteindre 10 millions de clients',  cur: () => S.users,        goal: 1e7,     reward: 2e9 },
];
// ---------- Sons (synthétisés, aucun fichier) et vibrations ----------
const OPTS = (() => { try { return { sound: true, vibe: true, ...JSON.parse(localStorage.getItem('surchauffe-opts') || '{}') }; } catch { return { sound: true, vibe: true }; } })();
function applyLook() { delete OPTS.theme; delete document.body.dataset.theme; document.documentElement.style.setProperty('--ui', OPTS.ui || 1); }
const saveOpts = () => { try { localStorage.setItem('surchauffe-opts', JSON.stringify(OPTS)); } catch {} };
let actx = null;
// Ambiance : souffle de ventilation (bruit filtré) qui monte quand la salle chauffe et travaille
let amb = null;
function updateAmbient() {
  const want = actx && OPTS.sound && OPTS.ambient !== false && !catchup && !document.hidden && S && S.started;
  if (!amb && want) {
    try {
      const len = actx.sampleRate * 2, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
      let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }   // bruit « brun »
      const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
      const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
      const g = actx.createGain(); g.gain.value = 0;
      src.connect(lp).connect(g).connect(actx.destination); src.start();
      amb = { src, lp, g };
    } catch { return; }
  }
  if (!amb) return;
  const tmax = Math.max(CFG.heat.ambient, ...S.servers.map((sv, i) => sv ? tempAt(SLOTS[i].c, SLOTS[i].r) : 0));
  const heat = Math.min(1, (tmax - CFG.heat.ambient) / (CFG.heat.crash - CFG.heat.ambient));
  const busy = Math.min(1, srvCount() / 8 + S.fans.reduce((a, f) => a + (f.blocked ? 0 : f.speed || 0), 0) / 30);
  if (typeof rainAmb === 'function') rainAmb(want);
  const vol = want ? 0.025 + 0.05 * busy + 0.06 * heat : 0;
  amb.g.gain.setTargetAtTime(vol, actx.currentTime, 0.6);
  amb.lp.frequency.setTargetAtTime(380 + 900 * heat + 300 * busy, actx.currentTime, 0.8);
}
setInterval(() => { try { updateAmbient(); } catch {} }, 500);
// Musique : électro douce générée en direct (accords + arpège + petite basse), 92 BPM
const MUSIC = { next: 0, step: 0, bus: null };
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];   // la min, fa, do, sol
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
function musicNote(freq, t, dur, type, vol, cutoff) {
  const o = actx.createOscillator(), g = actx.createGain(), f = actx.createBiquadFilter();
  o.type = type; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.08, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(MUSIC.bus); o.start(t); o.stop(t + dur + 0.05);
}
setInterval(() => {
  try {
    const on = actx && OPTS.sound && OPTS.music && !catchup && !document.hidden && S && S.started;
    if (!on) { if (MUSIC.bus) MUSIC.bus.gain.setTargetAtTime(0, actx.currentTime, 0.3); return; }
    if (!MUSIC.bus) { MUSIC.bus = actx.createGain(); MUSIC.bus.connect(actx.destination); MUSIC.next = actx.currentTime + 0.1; }
    const night = hourOfDay() >= 22 || hourOfDay() < 6, rk = S.rank || 0;
    MUSIC.bus.gain.setTargetAtTime(0.5 * (OPTS.volMusic ?? 1) * (night ? 0.6 : 1), actx.currentTime, 0.5);
    const eighth = 60 / ((night ? 78 : 92) + rk * 3) / 2;
    while (MUSIC.next < actx.currentTime + 0.4) {
      const st = MUSIC.step, ch = CHORDS[Math.floor(st / 16) % 4].map(n => n + [0, 2, 3, 5, 7, 8, 10, 12][S.rank || 0]), t = MUSIC.next;
      if (st % 16 === 0) ch.forEach(n => musicNote(midi(n), t, eighth * 16, 'sawtooth', 0.018, 900));          // nappe
      if (st % 4 === 0) musicNote(midi(ch[0] - 24), t, eighth * 1.6, 'triangle', 0.06, 400);                    // basse
      if (!night && (st % 2 === 0 || Math.random() < 0.3)) musicNote(midi(ch[(st * 3) % 3] + 12 + (st % 8 > 5 ? 7 : 0)), t, eighth * 0.9, 'square', 0.012, 2200);   // arpège
      MUSIC.next += eighth; MUSIC.step++;
    }
  } catch {}
}, 150);
try { applyLook(); } catch {}
function tone(freq, dur, type = 'sine', vol = 0.08, when = 0, slide = 0) {
  const t = actx.currentTime + when, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(toneOut()); o.start(t); o.stop(t + dur + 0.02);
}
const SFX = {
  buy:   () => { tone(660, 0.08, 'triangle'); tone(990, 0.12, 'triangle', 0.07, 0.07); },
  goal:  () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.07, i * 0.09)); },
  offer: () => { tone(880, 0.1, 'sine', 0.06); tone(1175, 0.16, 'sine', 0.06, 0.1); },
  alarm: () => { for (let i = 0; i < 3; i++) tone(440, 0.12, 'square', 0.04, i * 0.18, 0.8); },
  crash: () => { tone(220, 0.5, 'sawtooth', 0.06, 0, 0.4); },
  trip:  () => { tone(120, 0.35, 'square', 0.07, 0, 0.5); tone(80, 0.4, 'sawtooth', 0.05, 0.05); },
  tap:   () => { tone(1400, 0.03, 'sine', 0.025); },
  viral: () => { [440, 554, 659, 880].forEach((f, i) => tone(f, 0.1, 'square', 0.035, i * 0.05)); },
  ddos:  () => { for (let i = 0; i < 5; i++) tone(180 + i * 40, 0.06, 'sawtooth', 0.04, i * 0.07); },
  heat:  () => { tone(300, 0.6, 'sine', 0.05, 0, 1.6); },
  power: () => { tone(400, 0.5, 'sawtooth', 0.05, 0, 0.25); },
  bug:   () => { [900, 300, 900, 300].forEach((f, i) => tone(f, 0.05, 'square', 0.03, i * 0.06)); },
  vip:   () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.14, 'sine', 0.05, i * 0.07)); },
  water: () => { for (let i = 0; i < 6; i++) tone(1200 - i * 120, 0.05, 'sine', 0.03, i * 0.05); },
  ipo:   () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.25, 'triangle', 0.06, i * 0.11)); },
  rank:  () => { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.06, i * 0.13)); tone(1568, 0.6, 'sine', 0.05, 0.7); tone(784, 0.6, 'sine', 0.04, 0.7); },
  dcopen: () => { [262, 330, 392, 523].forEach((f, i) => tone(f, 0.4, 'sawtooth', 0.025, i * 0.08)); [1047, 1319, 1568].forEach((f, i) => tone(f, 0.25, 'triangle', 0.05, 0.4 + i * 0.1)); },
  quake: () => { tone(60, 0.9, 'sawtooth', 0.08, 0, 0.6); tone(45, 0.9, 'square', 0.05, 0.1, 0.7); },
  storm: () => { for (let i = 0; i < 8; i++) tone(200 + Math.random() * 600, 0.08, 'sawtooth', 0.025, i * 0.06); },
  cyber: () => { [1200, 600, 1200, 600, 1500].forEach((f, i) => tone(f, 0.06, 'square', 0.035, i * 0.07)); },
};
const ALERT_SFX = ['alarm', 'crash', 'trip', 'ddos', 'power', 'quake', 'storm', 'cyber', 'heat'];
let toneCat = 'sfx'; const VBUS = {};
function toneOut() { const v = toneCat === 'alert' ? (OPTS.volAlert ?? 1) : (OPTS.volSfx ?? 1); if (!VBUS[toneCat]) { VBUS[toneCat] = actx.createGain(); VBUS[toneCat].connect(actx.destination); } VBUS[toneCat].gain.value = v; return VBUS[toneCat]; }
const CRISIS_SFX = { 'séisme': 'quake', ouragan: 'storm', typhon: 'storm', cyberattaque: 'cyber', 'rançongiciel': 'cyber', canicule: 'heat', surchauffe: 'heat', coupure: 'power' };
const VIBES = { alarm: [80, 60, 80], crash: [200], trip: [120, 80, 200], goal: [40, 40, 40], offer: [30] };
function sfx(name) {
  if (catchup) return;                                   // pas de bruit pendant le rattrapage hors ligne
  if (OPTS.sound && actx && SFX[name]) { try { toneCat = ALERT_SFX.includes(name) ? 'alert' : 'sfx'; SFX[name](); } catch {} }
  if (OPTS.vibe && VIBES[name] && navigator.vibrate) navigator.vibrate(VIBES[name]);
}
// le son ne peut démarrer qu'après un premier toucher de l'écran
document.addEventListener('pointerdown', () => { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch {} } else if (actx.state === 'suspended') actx.resume(); }, { capture: true });
let goalAcc = 0;
function checkGoals(dt) {
  if ((goalAcc += dt) < 1) return; goalAcc = 0;
  for (const g of GOALS) {
    if (S.goalsDone.includes(g.id) || g.cur() < g.goal) continue;
    S.goalsDone.push(g.id); S.money += g.reward;
    S.banner = { txt: `OBJECTIF : ${g.txt.toUpperCase()} · +${fmtN(g.reward)} $`, life: 3.5 }; sfx('goal');
  }
}
const nextStage = () => STAGES[stage() + 1];
function expandRoom() {
  const N = nextStage(); if (!N || !buy(N.price)) return;
  S.stage = stage() + 1; S.expanded = S.stage >= 1; floorCache = null; cableKey = null; resize();
  S.banner = { txt: `TA SALLE S'AGRANDIT : ${N.name.toUpperCase()} (${N.srv} EMPLACEMENTS DE SERVEUR)`, life: 4 }; sfx('rank');
  S.banner = { txt: 'SALLE AGRANDIE : 4 NOUVEAUX EMPLACEMENTS EN BAS', life: 3.5 };
  save();
}

// ---------- Contrats clients ----------
const CONTRACT = { first: 240, every: [180, 300], offerTime: 120, minUsers: 50, graceBad: 30 };
const CLIENT_NAMES = ['ShopMax', 'StreamFlix', 'BanqueÉclair', 'GameHub', 'InfoDirect', 'MétéoPlus', 'PixelStudio', 'LivrExpress', 'MusiCloud', 'SantéConnect'];
// Clients : jusqu'à 3 contrats en même temps, chacun avec une personnalité ; certains ont une pénalité en cas d'échec
const TRAITS = {
  exigeant: { name: 'Exigeant',    txt: 'satisfaction +5 %, prime ×1,3' },
  patient:  { name: 'Patient',     txt: 'tolère 2× plus longtemps une baisse' },
  payeur:   { name: 'Gros payeur', txt: 'plus de clients, prime ×1,5' },
  presse:   { name: 'Pressé',      txt: 'contrat plus court, prime ×1,2' },
};
const CLIENT_COLORS = ['#3BA0FF', '#00FFAA', '#FFB020', '#FF5CC8', '#B98CFF', '#2FE0C8', '#FF8A3D'];
const contracts = () => S.contracts || (S.contracts = []);
const contractSlots = () => S.users >= 3000 ? 3 : S.users >= 800 ? 2 : 1;
function newContract() {
  const tk = Object.keys(TRAITS)[Math.floor(Math.random() * 4)];
  let extra = Math.round(Math.max(20, S.users * (0.2 + Math.random() * 0.15)));
  let minSat = [75, 80, 85][Math.floor(Math.random() * 3)], dur = 360 + Math.round(Math.random() * 4) * 60, mult = 1;
  if (tk === 'exigeant') { minSat = Math.min(95, minSat + 5); mult = 1.3; }
  if (tk === 'payeur') { extra = Math.round(extra * 1.3); mult = 1.5; }
  if (tk === 'presse') { dur = Math.round(dur * 0.6); mult = 1.2; }
  let reward = Math.round(extra * dur / 60 * 3 * (1 + (minSat - 80) / 20) * mult), penalty = 0;
  if (Math.random() < 0.3) { reward *= 2; penalty = Math.round(reward * 0.4); }       // contrat à pénalité
  const name = CLIENT_NAMES[Math.floor(rng() * CLIENT_NAMES.length)];
  return { id: Math.random().toString(36).slice(2, 8), state: 'offer', name, trait: tk, color: CLIENT_COLORS[Math.floor(Math.random() * CLIENT_COLORS.length)],
           extra, minSat, dur, left: dur, reward, penalty, expire: CONTRACT.offerTime, bad: 0 };
}
function stepContracts(dt) {
  const L = contracts();
  if (L.length < contractSlots() && S.t >= S.nextContract && S.users >= CONTRACT.minUsers) {
    const K = newContract(); L.push(K); S.nextContract = S.t + rand(CONTRACT.every);
    S.banner = { txt: `NOUVEAU CONTRAT : ${K.name}${K.penalty ? ' (À PÉNALITÉ)' : ''} — VOIR LE MENU`, life: 3.5 }; sfx('offer');
  }
  for (const K of [...L]) {
    const drop = () => L.splice(L.indexOf(K), 1);
    if (K.state === 'offer') { if ((K.expire -= dt) <= 0) drop(); continue; }
    K.left -= dt;
    K.bad = S.rep < K.minSat ? K.bad + dt : 0;
    if (K.bad >= CONTRACT.graceBad * (K.trait === 'patient' ? 2 : 1)) {       // contrat rompu
      S.users = Math.max(CFG.users.min, S.users - K.extra * 0.01);
      if (K.penalty) { S.money -= K.penalty; S.stats.bills += K.penalty; }
      S.banner = { txt: `CONTRAT ROMPU : ${K.name} PART (−${fmtN(K.extra * 0.01)} clients${K.penalty ? `, −${fmtN(K.penalty)} $` : ''})`, life: 4, bad: true }; sfx('alarm');
      S.stats.contractsFailed = (S.stats.contractsFailed || 0) + 1; kHist(K, false); drop(); continue;
    }
    if (K.left <= 0) {                                    // contrat réussi
      S.money += K.reward; S.stats.earned += K.reward; S.users += K.extra * 0.01;
      S.banner = { txt: `CONTRAT RÉUSSI : +${fmtN(K.reward)} $ ET +${fmtN(K.extra * 0.01)} CLIENTS`, life: 4 }; sfx('goal');
      S.stats.contractsDone = (S.stats.contractsDone || 0) + 1; kHist(K, true); if (Math.random() < 0.05) dropItem(); drop();
    }
  }
  stepInvestor(dt); stepRival(dt);
}
// ---------- Investisseurs : de l'argent tout de suite contre un objectif de clients ----------
function stepInvestor(dt) {
  const I = S.investor;
  if (!I) { if (S.users >= 500 && S.t >= (S.nextInvestor ?? 1200)) {
      S.investor = { state: 'offer', name: ['Capital Nova', 'Fonds Orion', 'Atlas Ventures', 'Banque Lumière'][Math.floor(Math.random() * 4)],
        amount: Math.max(5000, Math.round(incomePerHour() * 0.4 / 100) * 100), goal: Math.round(S.users * 1.25 / 10) * 10, time: 900, left: 900, expire: 120 };
      S.banner = { txt: `UN INVESTISSEUR TE PROPOSE ${fmtN(S.investor.amount)} $ (MENU → CONTRATS)`, life: 3.5 }; sfx('offer'); }
    return; }
  const end = () => { S.investor = null; S.nextInvestor = S.t + 1200 + Math.random() * 900; };
  if (I.state === 'offer') { if ((I.expire -= dt) <= 0) end(); return; }
  I.left -= dt;
  if (S.users >= I.goal) { S.banner = { txt: `OBJECTIF ATTEINT : ${I.name} EST RAVI, L'ARGENT EST À TOI`, life: 3.5 }; sfx('goal'); S.stats.investOk = (S.stats.investOk || 0) + 1; end(); }
  else if (I.left <= 0) { const back = Math.round(I.amount * 1.5); S.money -= back; S.stats.bills += back; S.banner = { txt: `OBJECTIF MANQUÉ : TU REMBOURSES ${fmtN(back)} $ À ${I.name}`, life: 4, bad: true }; end(); }
}
// ---------- Concurrent : il te prend des clients quand ta qualité baisse (ou pendant ses promos) ----------
function stepRival(dt) {
  if (S.users < 200 || (S.rival && S.rival.gone)) return;
  const R2 = S.rival || (S.rival = { name: 'NimbusHost', stolen: 0, promo: 0 });
  if (R2.promo > 0) R2.promo -= dt;
  const rate = (S.rep < 80 ? 0.0005 * (80 - S.rep) / 20 : 0) + (R2.promo > 0 ? 0.0003 : 0);
  if (rate > 0) { const n = S.users * rate * dt; S.users = Math.max(CFG.users.min, S.users - n); R2.stolen += n; }
}
const rand = ([a, b]) => a + Math.random() * (b - a);
// capacité théorique de l'usine (requêtes/s) et charge au pic de la journée avec le contrat
const capacity = () => S.servers.reduce((a, sv) => a + (sv && !sv.off ? coresN() / processT() * levelSpeed(sv) : 0), 0);
const peakLoad = extra => (S.users + extra) / CFG.users.perReq * 1.2;
const contractUsers = () => contracts().reduce((a, K) => a + (K.state === 'active' ? K.extra : 0), 0);

const subPrice = () => { const n = S.power.upgrades; return Math.round(CFG.power.upgradePrice * Math.pow(CFG.power.upgradeGrowth, Math.min(n, 10)) * Math.pow(1.3, Math.max(0, n - 10))); };

// Types de requêtes : débloqués selon le nombre de clients (poids = part du trafic)
const REQ = {
  web:    { name: 'Page web',        color: '#3BA0FF', w: 1,   gain: 1, timeout: 8,  users: 0,   weight: 60 },
  image:  { name: 'Image',           color: '#2FE0C8', w: 2,   gain: 2, timeout: 10, users: 80,  weight: 22 },
  db:     { name: 'Base de données', color: '#B98CFF', w: 2.5, gain: 3, timeout: 12, users: 200, weight: 12 },
  stream: { name: 'Streaming',       color: '#FF8A3D', w: 4,   gain: 5, timeout: 10, users: 450, weight: 7 },
  pay:    { name: 'Paiement',        color: '#FFE27A', w: 1,   gain: 8, timeout: 5,  users: 900, weight: 4 },
  ai:     { name: 'IA',              color: '#FF5CC8', w: 6,   gain: 16, timeout: 14, users: 2000, weight: 5 },   // seuls les GPU la traitent
};
const typeUnlocked = t => S.users >= REQ[t].users || (S.typesSeen || []).includes(t);
// les requêtes BDD n'arrivent que si un serveur BDD peut les traiter (sinon elles seraient toutes perdues)
const typeServed = t => (t !== 'db' && t !== 'ai') || S.servers.some(sv => sv && kindOf(sv).accepts(t));
const REQ_KEYS = Object.keys(REQ);
function typeList() {
  if (typeUnlocked('db') && !typeServed('db') && !S.dbHint) { S.dbHint = true; S.banner = { txt: 'DES CLIENTS VEULENT UNE BASE DE DONNÉES : INSTALLE UN SERVEUR BDD', life: 5 }; }
  if (S.users >= REQ.ai.users && !typeServed('ai') && !S.aiHint) { S.aiHint = true; S.banner = { txt: 'DES CLIENTS VEULENT DE L\'IA : SEULS LES SERVEURS GPU PEUVENT LA TRAITER', life: 5 }; }
  const ts = REQ_KEYS.filter(t => typeUnlocked(t) && typeServed(t));
  ts.tot = ts.reduce((a, t) => a + REQ[t].weight, 0); return ts;
}
function pickType(ts = typeList()) {
  const wt = t => REQ[t].weight * (S.focus === t ? 2.5 : 1);   // marketing ciblé
  let x = Math.random() * ts.reduce((a, t) => a + wt(t), 0);
  for (const t of ts) { x -= wt(t); if (x <= 0) return t; }
  return 'web';
}
const tmo = q => REQ[q.type || 'web'].timeout;
// Types de serveurs : standard, BDD (seul à traiter la base de données), GPU (2× plus rapide sur images et streaming)
const KINDS = {
  std: { name: 'Standard', mult: 1,   unlock: null,     accepts: t => t !== 'db' && t !== 'ai' },
  db:  { name: 'BDD',      mult: 1.5, unlock: 'db',     accepts: t => t === 'db' || t === 'web' },   // seul à traiter la base de données
  gpu: { name: 'GPU',      mult: 2,   unlock: 'stream', accepts: t => t !== 'db', fast: ['image', 'stream', 'ai'], heat: 1.3 },   // +30 % chaleur et watts
  arm: { name: 'ARM',      mult: 1.3, rank: 1, accepts: t => t !== 'db' && t !== 'ai', heat: 0.55, spd: 0.85 },                        // économe : −45 % de watts et de chaleur, 15 % plus lent
  quantum: { name: 'Quantique', mult: 8, rank: 5, res: 'quantum', accepts: () => true, fast: ['ai', 'db', 'stream', 'image'], heat: 1.6, spd: 3 },
  cold: { name: 'Stockage froid', mult: 1.6, rank: 2, unlock: 'stream', accepts: t => t === 'image' || t === 'stream', fast: ['image', 'stream'], heat: 0.5 },   // fichiers lourds seulement, très frais
};
const kindOpen = k => (!KINDS[k].unlock || typeUnlocked(KINDS[k].unlock)) && (S.rank || 0) >= (KINDS[k].rank || 0) && (!KINDS[k].res || hasRes(KINDS[k].res));
const kindOf = sv => KINDS[sv.kind || 'std'];
const preferred = t => (t === 'db' ? 'db' : t === 'image' || t === 'stream' || t === 'ai' ? 'gpu' : 'std');

const MODES = [
  { id: 'rr',    name: 'TOUR PAR TOUR' },
  { id: 'least', name: 'MOINS CHARGÉ' },
  { id: 'type',  name: 'PAR TYPE' },
];

// ---------- Plan de la salle ----------
const internet = { c: 2, r: 0, w: 2 };
const lb = { c: 2, r: 3, w: 2 };
// La salle grandit en 5 étapes : de 4 à 32 emplacements de serveur
const STAGES = [
  { name: 'Garage',        cols: 6,  rows: 9,  srv: 4,  price: 0 },
  { name: 'Deuxième rangée', cols: 6,  rows: 12, srv: 8,  price: 25000 },
  { name: 'Aile droite',   cols: 8,  rows: 12, srv: 12, price: 1e6 },
  { name: 'Troisième rangée', cols: 8,  rows: 15, srv: 18, price: 1.5e7 },
  { name: 'Grand hall',    cols: 10, rows: 18, srv: 32, price: 3e8 },
];
const MAXC = 10, MAXR = 18, SRV_R = [7, 10, 13, 16];
// emplacements dans l'ordre où ils apparaissent (un serveur garde toujours le même numéro)
const SLOTS = [];
[[0, [1, 2, 3, 4]], [1, [1, 2, 3, 4]]].forEach(([row, cs], st) => cs.forEach(c => SLOTS.push({ c, r: SRV_R[row], row, st })));
[0, 1].forEach(row => [5, 6].forEach(c => SLOTS.push({ c, r: SRV_R[row], row, st: 2 })));
[1, 2, 3, 4, 5, 6].forEach(c => SLOTS.push({ c, r: SRV_R[2], row: 2, st: 3 }));
[0, 1, 2].forEach(row => [7, 8].forEach(c => SLOTS.push({ c, r: SRV_R[row], row, st: 4 })));
[1, 2, 3, 4, 5, 6, 7, 8].forEach(c => SLOTS.push({ c, r: SRV_R[3], row: 3, st: 4 }));
const stage = () => (S && S.stage) || 0;
const COLS = () => STAGES[stage()].cols;
const ROWS = () => STAGES[stage()].rows;
const slotOpen = i => SLOTS[i] && SLOTS[i].st <= stage();
const openSlots = () => SLOTS.map((_, i) => i).filter(slotOpen);
const panel = { c: 0, r: 0, w: 2 };
const firewall = { c: 2, r: 2, w: 2 };
// Datacenter distant (fin de partie) : en haut à droite, il récupère le trafic qui déborde du load balancer
const dcSite = { c: 4, r: 0, w: 2 };
const dcRate = () => (S.dc ? Math.round(S.dc.racks * CFG.dc.rackRate * (hasRes('dcopt') ? 1.25 : 1) * (1 + 0.6 * (S.dc.regions || 0))) : 0);
const regionPrice = () => [1500000, 5000000][(S.dc && S.dc.regions) || 0] || 0;
const rackPrice = () => Math.round(CFG.dc.rackPrice * Math.pow(CFG.dc.rackGrowth, S.dc ? S.dc.racks - 1 : 0)); // posé sur le câble Internet, juste au-dessus du load balancer

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let cell = 40, offX = 0, offY = 0;
const view = { z: 1, x: 0, y: 0 };           // zoom et décalage (molette / clic droit sur PC)
let S = null;

// Câbles (coordonnées en cases)
const PATH_IN = [[3, 1], [3, 3]];
function pathToSlot(i) {
  const s = SLOTS[i], x = s.c + 0.5, W = COLS();
  if (s.row > 0 || s.c > 4) {                      // rangées du bas et aile droite : chemin de câbles le long du mur de droite, puis goulotte au-dessus de la rangée
    const by = s.row === 0 ? 5 : s.r - 0.5;
    return [[4, 3.5], [W - 0.5, 3.5], [W - 0.5, by], [x, by], [x, s.r]];
  }
  if (i < 4) {                                     // 1re rangée : par le bas du load balancer
    const sx = 2.6 + i * 0.27, y = (i === 0 || i === 3) ? 5.3 : 5.7; // deux niveaux : les câbles ne se croisent pas
    return [[sx, 4], [sx, y], [x, y], [x, s.r]];
  }
  // 2e rangée : par les côtés du load balancer, le long des murs (imbriqués pour ne jamais se croiser)
  const left = i < 6, far = i === 5 || i === 6;
  const ex = left ? 2 : 4, ey = far ? 3.65 : 3.35, wx = left ? (far ? 0.65 : 0.35) : (far ? 5.35 : 5.65), hy = far ? 9.3 : 9.7;
  return [[ex, ey], [wx, ey], [wx, hy], [x, hy], [x, s.r]];
}
let pathsStage = -1, PATHS_CACHE = [], LEN_CACHE = [];
const pathLen = i => { if (pathsStage !== stage()) PATHS_OUT.length; return LEN_CACHE[i] || 0; };
const PATHS_OUT = new Proxy([], { get(t, p) { if (pathsStage !== stage()) { pathsStage = stage(); PATHS_CACHE = SLOTS.map((_, i) => pathToSlot(i)); LEN_CACHE = PATHS_CACHE.map(pp => len(pp)); } const v = PATHS_CACHE[p]; return typeof v === 'function' ? v.bind(PATHS_CACHE) : v; } });
const len = p => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i-1][0], p[i][1] - p[i-1][1]); return L; };
const LEN_IN = len(PATH_IN), LEN_OUT = PATHS_OUT.map(len);
function pointAt(p, d) {
  for (let i = 1; i < p.length; i++) {
    const seg = Math.hypot(p[i][0] - p[i-1][0], p[i][1] - p[i-1][1]);
    if (d <= seg) { const k = d / seg; return [p[i-1][0] + (p[i][0] - p[i-1][0]) * k, p[i-1][1] + (p[i][1] - p[i-1][1]) * k]; }
    d -= seg;
  }
  return p[p.length - 1];
}

function newServer() { return { queue: [], cores: [], incoming: 0, processed: 0, crashed: 0, off: false, level: 1 }; }
const levelSpeed = sv => (1 + CFG.serverLevel.speed * ((sv.level || 1) - 1)) * (hasRes('fastcode') ? 1.15 : 1) * (kindOf(sv).spd || 1) * ((S.rank || 0) === 0 && srvCount() <= 3 ? 1.25 : 1) * (1 + 0.03 * effN('ing')) * (1 + 0.05 * ceoLv('tech')) * (hasWork('ai') ? 1.15 : 1) * (evOn('update') ? 0.9 : 1);   // garage : +25 % tant qu'on a 3 serveurs ou moins
const levelHeat = sv => 1 + CFG.serverLevel.heat * ((sv.level || 1) - 1);
const levelCost = sv => Math.round(CFG.serverLevel.cost * Math.pow(CFG.serverLevel.growth, (sv.level || 1) - 1));

function rng() {                                  // mulberry32 sur S.rngState (même graine = mêmes événements)
  let t = (S.rngState = (S.rngState + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const seedOf = txt => { let h = 2166136261; for (const ch of String(txt)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
// ---------- 45 + 47. défis et mode difficile ----------
const CHALLENGES = {
  noac:   { name: 'Sans clim',             txt: 'Climatiseurs interdits.' },
  gpu:    { name: 'Que des GPU',           txt: 'Seuls les serveurs GPU (et BDD) sont autorisés.' },
  power:  { name: 'Électricité limitée',   txt: 'Abonnement bloqué à 3 paliers, pas de tableau annexe.' },
  tokyo:  { name: 'Départ de Tokyo',       txt: 'Ton premier datacenter est offert à Tokyo.', goal: 1e5 },
  crisis: { name: 'Crise permanente',      txt: 'Trois fois plus de crises dans les datacenters.', goal: 1e5 },
  budget: { name: 'Budget serré',          txt: 'Tu pars sans argent et chaque requête rapporte 30 % de moins.', goal: 5e4 },
  europe: { name: 'Un seul continent',     txt: 'Seules les villes d\'Europe sont ouvertes.', goal: 1e6 },
  race:   { name: 'Course contre la montre', txt: '1 million de clients en moins de 3 jours réels.', goal: 1e6, limit: 259200 },
  zen:    { name: 'Mode zen',              txt: 'Aucune crise ni aucun événement mondial. Pas de points.', goal: 0, free: true },
  sandbox: { name: 'Bac à sable',          txt: 'Argent illimité pour tout essayer. Pas de points ni de succès.', goal: 0, free: true },
};
function startNewRun(opts = {}) {                 // nouvelle partie : normale, difficile, défi, avec ou sans graine
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  const th = S && S.thermal; newGame(); S.thermal = th; S.started = true; S.tuto = 99;
  S.hard = !!opts.hard; S.challenge = opts.challenge || null;
  S.seed = opts.seed ? String(opts.seed) : String(Math.floor(Math.random() * 1e6)); S.rngState = seedOf(S.seed);
  if (S.challenge === 'gpu') S.servers[0].kind = 'gpu';
  if (S.challenge === 'budget') S.money = 0;
  if (S.challenge === 'zen') S.zen = true;
  if (S.challenge === 'sandbox') { S.sandbox = true; S.money = 1e15; }
  if (S.challenge === 'tokyo') W().dcs.push({ city: 'tokyo', racks: 1, cool: 0, mgr: false, crisis: null });
  if (opts.prestige) { META.prestige = (META.prestige || 0) + 1; saveMeta(); }
  META.career = META.career || {}; META.career.games = (META.career.games || 0) + 1; saveMeta();
  floorCache = null; resize(); menuOpen = false; $('menu').classList.add('hidden');
  S.banner = { txt: S.challenge ? `DÉFI : ${CHALLENGES[S.challenge].name.toUpperCase()}${CHALLENGES[S.challenge].free ? '' : ` — ATTEINS ${fmtN(CHALLENGES[S.challenge].goal || 5000)} CLIENTS`}` : S.hard ? 'MODE DIFFICILE : GAINS ×2' : `NOUVELLE PARTIE · GRAINE ${S.seed}`, life: 4 }; save();
}
function newGame() {
  S = {
    t: 0, running: true, spawnAcc: 0, lbAcc: 0, rrIndex: 0, mode: 0,
    rep: 100, money: CFG.startMoney + 100 * META.shares, users: CFG.users.start, usersHist: [],
    processed: 0, lost: 0,
    arrivedWindow: [], processedWindow: [],
    inbound: [], lbBuffer: [], outbound: [],
    servers: [newServer(), ...new Array(SLOTS.length - 1).fill(null)],
    expanded: false, goalsDone: [],
    selected: null,
    T: new Array(MAXC * MAXR).fill(CFG.heat.ambient), stage: 0,
    fans: [], upses: [], acs: [], solars: [], caches: [], gear: [],
    power: { cap: CFG.power.base, upgrades: 0, demand: 0, overload: 0, tripped: false, onUps: false, outage: 0, energy: 0, hourAcc: 0, solarFirst: true },
    banner: null,
    upg: {},
    hist: [], histAcc: 0, tuto: 0,
    stats: { crashes: 0, trips: 0, maxTemp: CFG.heat.ambient, earned: 0, bills: 0, ddosBlocked: 0, ddosTotal: 0, maxUsers: CFG.users.start },
    nextEvent: CFG.events.first, pending: null, contract: null, nextContract: CONTRACT.first,   // prochain événement (temps) · événement annoncé {type, at}
    viral: 0, heatwave: 0,
    bad: [], ddos: null,
    firewall: 0, fwFlash: 0,
    particles: [],
    build: null,
  };
  S.seed = String(Math.floor(Math.random() * 1e6)); S.rngState = seedOf(S.seed);
  applyPerks();
}

// ---------- Simulation ----------
// Heure de la journée (0–24) et jour en cours
const hourOfDay = () => (8 + S.t / CFG.dayLength * 24) % 24;    // on commence à 8 h du matin
const dayNumber = () => 1 + Math.floor((8 + S.t / CFG.dayLength * 24) / 24);
// Le trafic suit la journée : creux vers 5 h, pic vers 21 h
const dayMult = () => 0.6 + 0.6 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (hourOfDay() - 21) / 24));
function currentRate() { return (S.users + contractUsers()) / (CFG.users.perReq * reqScale()) * dayMult() * (evOn('bots') ? 1.2 : 1) * (evOn('launch') ? 1.3 : 1); }
const effectiveRate = () => currentRate() * (S.viral > 0 ? CFG.viralMult : 1);

// ---------- Événements ----------
const EVENT_TXT = {
  viral: 'PIC VIRAL : TRAFIC ×2 PENDANT 20 s',
  fan: 'DE LA POUSSIÈRE ARRIVE (les filtres protègent)',
  heatwave: 'CANICULE : LA SALLE PREND +8 °C',
  ddos: 'ATTAQUE DDoS — UN PARE-FEU LA BLOQUE',
  outage: 'COUPURE DE COURANT (un onduleur tient le coup)',
  bug: 'BUG LOGICIEL SUR UN SERVEUR (touche-le pour corriger)',
  vip: 'GROS CLIENT VIP : RAFALE DE PAIEMENTS ×3 $',
  leak: 'FUITE D\'EAU SUR UN CLIMATISEUR !',
  promo: 'LE CONCURRENT LANCE UNE PROMO',
};
const EVENT_SFX = { viral: 'viral', ddos: 'ddos', heatwave: 'heat', outage: 'power', bug: 'bug', vip: 'vip', leak: 'water', promo: 'alarm', fan: 'alarm' };
function startEvent(e) {
  sfx(EVENT_SFX[e.type] || 'alarm');
  if (e.type === 'bug') {
    const ids = S.servers.map((sv, i) => sv && serverRuns(sv) ? i : -1).filter(i => i >= 0); if (!ids.length) return;
    const i = ids[Math.floor(Math.random() * ids.length)]; S.servers[i].bug = e.dur;
    S.banner = { txt: `BUG SUR LE SERVEUR ${i + 1} : IL TOURNE 2× MOINS VITE — TOUCHE-LE`, life: 4, bad: true }; return;
  }
  if (e.type === 'promo') { (S.rival || (S.rival = { name: 'NimbusHost', stolen: 0, promo: 0 })).promo = e.dur; S.banner = { txt: `${S.rival.name} LANCE UNE PROMO : GARDE TA SATISFACTION AU TOP !`, life: 3.5, bad: true }; return; }
  if (e.type === 'leak') {                        // la clim fuit : les serveurs proches s'usent d'un coup
    const a = S.acs[Math.floor(Math.random() * S.acs.length)]; if (!a) return;
    let n = 0; S.servers.forEach((sv, i) => { if (sv && Math.abs(SLOTS[i].r - a.r) <= 1 && Math.abs(SLOTS[i].c - a.c) <= 2) { sv.wear = Math.min(99, (sv.wear || 0) + 25); n++; } });
    burst(a.c + 0.5, a.r + 0.8, '#3BA0FF');
    S.banner = { txt: n ? `FUITE D'EAU : ${n} SERVEUR(S) PROCHE(S) ABÎMÉ(S) (+25 % D'USURE)` : 'FUITE D\'EAU SUR UNE CLIM — AUCUN SERVEUR TOUCHÉ', life: 4, bad: true }; return;
  }
  if (e.type === 'vip') { const n = Math.round(20 + S.users / 40); S.vip = { n, rate: n / e.dur, acc: 0 }; S.banner = { txt: `CLIENT VIP : ${n} PAIEMENTS ×3 $ ARRIVENT !`, life: 3.5 }; return; }
  if (e.type === 'viral') { S.viral = e.dur; S.banner = { txt: 'PIC VIRAL ! TRAFIC ×2', life: 3, bad: true }; }
  if (e.type === 'heatwave') { S.heatwave = e.dur; S.banner = { txt: 'CANICULE ! +8 °C DANS LA SALLE', life: 3, bad: true }; }
  if (e.type === 'outage') { S.power.outage = e.dur; S.banner = { txt: 'COUPURE DE COURANT', life: e.dur, bad: true }; }
  if (e.type === 'ddos') {
    const count = Math.round(6 + S.users / 12);
    S.ddos = { n: count, rate: count / e.dur, acc: 0 }; S.stats.ddosTotal += count;
    S.banner = { txt: S.firewall ? 'ATTAQUE DDoS — LE PARE-FEU FILTRE' : 'ATTAQUE DDoS ! PAS DE PARE-FEU…', life: 3, bad: true };
  }
  if (e.type === 'fan') {
    if (!S.fans.length) return;
    const ok = S.fans.filter(f => !f.blocked && !f.filter);
    if (!ok.length) { if (S.fans.every(f => f.filter)) S.banner = { txt: 'LES FILTRES ONT ARRÊTÉ LA POUSSIÈRE', life: 2.5 }; return; }
    const f = ok[Math.floor(Math.random() * ok.length)];
    f.blocked = true;
    S.banner = { txt: 'VENTILATEUR BOUCHÉ ! TOUCHE-LE POUR LE NETTOYER', life: 3.5, bad: true };
  }
}
function stepEvents(dt) {
  const E = CFG.events;
  // tirage du prochain événement parmi ceux débloqués, annoncé 5 s avant
  // hors ligne : aucun événement (pic viral, DDoS, canicule, coupure, poussière) — on repousse simplement le prochain
  if (catchup) { S.pending = null; if (S.nextEvent < S.t + 60) S.nextEvent = S.t + 60; }
  else if (!S.pending && S.t >= S.nextEvent - CFG.eventWarn) {
    const pool = E.pool.filter(e => S.users >= e.users && (e.type !== 'fan' || S.fans.length) && (e.type !== 'leak' || S.acs.length));
    const e = pool[Math.floor(rng() * pool.length)];
    S.pending = { ...e, at: S.nextEvent };
    S.banner = { txt: `DANS ${CFG.eventWarn} s : ${EVENT_TXT[e.type]}`, life: CFG.eventWarn, bad: true }; sfx('alarm');
  }
  if (S.pending && S.t >= S.pending.at) {
    startEvent(S.pending); S.pending = null;
    S.nextEvent = S.t + (E.every[0] + rng() * (E.every[1] - E.every[0])) * (S.hard ? 0.5 : 1);
  }
  // technicien : nettoie les ventilateurs bouchés tout seul
  if (lvl('tech')) for (const f of S.fans) if (f.blocked && (f.blockedFor = (f.blockedFor || 0) + dt) >= (lvl('tech') > 1 ? 10 : 20)) { f.blockedFor = 0; cleanFan(f); techWalk(f.c, f.r + 1); }
  if (S.viral > 0) S.viral -= dt;
  if (S.heatwave > 0 && (S.heatwave -= dt) <= 0) S.banner = { txt: 'FIN DE LA CANICULE', life: 2 };
  // DDoS : apparition et avancée des piques
  if (S.power.tripped) { S.bad = []; S.ddos = null; }
  if (S.ddos) {
    S.ddos.acc += S.ddos.rate * dt;
    while (S.ddos.acc >= 1 && S.ddos.n > 0) { S.ddos.acc--; S.ddos.n--; S.bad.push({ d: 0, wob: Math.random() * Math.PI * 2 }); }
    if (S.ddos.n <= 0) S.ddos = null;
  }
  const D = CFG.ddos;
  if (S.fwFlash > 0) S.fwFlash -= dt;
  for (const b of S.bad) {
    b.d += D.speed * dt;
    if (!b.checked && b.d >= 1.5) {            // passage dans le pare-feu
      b.checked = true;
      if (S.firewall && Math.random() < CFG.firewall.block[S.firewall]) {
        b.dead = true; S.stats.ddosBlocked++; S.fwFlash = 0.25; burst(...badPos(b), C.red);
      }
    }
  }
  for (const b of S.bad.filter(b => !b.dead && b.d >= LEN_IN)) {   // la pique a percé : elle bouche le load balancer
    for (let j = 0; j < D.leakLoss; j++) { if (S.lbBuffer.length) S.lbBuffer.pop(); loseRequest(lb.c + 1, lb.r); }
    S.T[idx(lb.c, lb.r)] += D.leakHeat; S.T[idx(lb.c + 1, lb.r)] += D.leakHeat;
  }
  S.bad = S.bad.filter(b => !b.dead && b.d < LEN_IN);
}
const badPos = b => pointAt(PATH_IN, b.d);   // les fichiers malveillants suivent le même câble que les autres
const inFirewall = d => S.firewall && d > 1.06 && d < 1.94;   // à l'intérieur du pare-feu : caché par lui
function burst(x, y, color) { if (catchup) return; for (let i = 0; i < 10; i++) { const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 2; S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, color }); } }


const serverRuns = sv => sv && !sv.off && !sv.broken && sv.crashed <= 0 && !S.power.tripped;
const repairCost = (sv, i) => Math.round((CFG.wear.repair + CFG.wear.repairPct * CFG.slotPrices[i]) * (1 + 0.3 * ((sv.level || 1) - 1)) * (sv.broken ? 1.5 : Math.max(0.2, (sv.wear || 0) / 100)) * (hasRes('cheapfix') ? 0.5 : 1) * (S.insured ? 0 : 1));
function repair(sv, i, auto) {
  const p = repairCost(sv, i); if (S.money < p) return false;
  S.money -= p; S.stats.bills += p; sv.wear = 0; sv.broken = false; sv.brokenFor = 0; S.stats.repairs = (S.stats.repairs || 0) + 1;
  popups.push({ x: SLOTS[i].c + 0.5, y: SLOTS[i].r - 0.1, txt: auto ? `${auto} -${fmtN(p)} $` : `RÉPARÉ -${fmtN(p)} $`, life: 1.2 }); return true;
}
function freeRoom(sv) { return !serverRuns(sv) || sv.throttled ? 0 : queueN() - sv.queue.length - sv.incoming; }

// ---------- Chaleur ----------
const idx = (c, r) => r * MAXC + c;
const tempAt = (c, r) => S.T[idx(c, r)];
const ambient = () => CFG.heat.ambient + (S.heatwave > 0 ? CFG.heatwave : 0);
function speedFactor(t) { const H = CFG.heat; return t >= H.slow2 ? H.speed2 : t >= H.slow1 ? H.speed1 : 1; }
// Cases traversées par un câble (on ne peut rien poser dessus)
let cableCache = null, cableKey = null;
function cableCells() {
  const key = stage();
  if (cableKey === key) return cableCache;
  const CABLE_CELLS = new Set();
  for (const p of [PATH_IN, ...openSlots().map(i => PATHS_OUT[i])]) for (let i = 1; i < p.length; i++) {
  const [x0, y0] = p[i - 1], [x1, y1] = p[i], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 20);
  for (let j = 0; j <= n; j++) {
    const x = x0 + (x1 - x0) * j / n, y = y0 + (y1 - y0) * j / n;
    for (const cx of new Set([Math.floor(x), Math.floor(x - 0.001)])) for (const cy of new Set([Math.floor(y), Math.floor(y - 0.001)])) CABLE_CELLS.add(cy * 100 + cx);
  }
}
  cableCache = CABLE_CELLS; cableKey = key; return CABLE_CELLS;
}
function isReserved(c, r) {
  if (cableCells().has(r * 100 + c)) return true;
  if (r === internet.r && c >= internet.c && c < internet.c + internet.w) return true;
  if (r === lb.r && c >= lb.c && c < lb.c + lb.w) return true;
  if (r === panel.r && c >= panel.c && c < panel.c + panel.w) return true;
  if (S.dc && r === dcSite.r && c >= dcSite.c && c < dcSite.c + dcSite.w) return true;
  if (SLOTS.some((sl, i) => sl.c === c && sl.r === r && slotOpen(i))) return true;
  return false;
}
const occupied = (c, r) => !!(fanAt(c, r) || upsAt(c, r) || equipAt(c, r));
const fanAt = (c, r) => S.fans.find(f => f.c === c && f.r === r);
const upsAt = (c, r) => S.upses.find(u => u.c === c && u.r === r);
const equipAt = (c, r) => [...S.acs, ...S.solars, ...S.caches, ...(S.gear || [])].find(e => e.c === c && e.r === r);
// Équipements « réseau / stockage / secours » (dessinés en code, pas de sprite)
const GEAR = {
  switch:  { name: 'Switch réseau',     code: 'SW',  color: '#3BA0FF', price: 1500, growth: 1.6, power: 40, users: 600, desc: '+30 requêtes/s de débit entre le load balancer et les serveurs.' },
  storage: { name: 'Baie de stockage',  code: 'HDD', color: '#B98CFF', price: 2500, growth: 1.5, power: 30, users: 200, desc: 'Place pour les données de tes clients (base de données). Pleine = BDD 2× moins rentables.' },
  backup:  { name: 'Sauvegarde',        code: 'BAK', color: '#00FFAA', price: 4000, growth: 3,   power: 50, users: 300, desc: 'Quand un serveur plante ou tombe en panne, ses requêtes repartent au load balancer.' },
  subpanel: { name: 'Tableau annexe',   code: 'TAB', color: '#FFB020', price: 20000, growth: 1.8, power: 0, users: 0, desc: 'Un 2e arrivée électrique : +3 000 W d\'abonnement en plus du tableau principal.' },
  genset:  { name: 'Groupe électrogène', code: 'GEN', color: '#FFB020', price: 3000, growth: 2,  power: 0,  users: 150, desc: 'Donne 1 500 W pendant les coupures, tant qu\'il a du carburant.' },
};
const gearOf = k => (S.gear || []).filter(g => g.kind === k);
const gearPrice = k => Math.round(GEAR[k].price * Math.pow(GEAR[k].growth, gearOf(k).length));
const netCap = () => Math.round((60 + 30 * gearOf('switch').length) * NET_STAGE[stage()]);                       // débit LB → serveurs
const storageCap = () => 400 + 1200 * gearOf('storage').length;
const storageNeed = () => typeUnlocked('db') ? Math.round(S.users * 0.3) : 0;
const storageFull = () => storageNeed() > storageCap();
const fiberCap = () => (60 + 40 * lvl('fiber')) * (hasWork('fiber') ? 1.5 : 1) * (evOn('cable') ? 0.5 : 1);                                  // débit du câble Internet
const gensetW = () => (S.power.outage > 0 ? gearOf('genset').filter(g => g.fuel > 0).length * 1500 : 0);
const offPeak = () => { const h = hourOfDay(); return h >= 22 || h < 6; };      // heures creuses : électricité 2× moins chère
// Soleil : 0 la nuit, 1 vers 13 h
const weather = () => { const d = dayNumber(); const x = Math.sin(d * 12.9898 + (S.seed || 0) * 7.1) * 43758.5453; const f = x - Math.floor(x); return f < 0.2 ? 'pluie' : f < 0.5 ? 'nuages' : 'soleil'; };   // météo du jour
const weatherMult = () => ({ soleil: 1, nuages: 0.55, pluie: 0.25 })[weather()];
const sunFactor = () => { const h = hourOfDay(); return h < 6 || h > 20 ? 0 : Math.sin(Math.PI * (h - 6) / 14) * weatherMult(); };
const solarW = () => S.solars.length * CFG.solar.watts * sunFactor();

// ---------- Énergie ----------
function serverWatts(sv) {
  if (!sv || sv.off || sv.broken || sv.crashed > 0) return 0;
  const P = CFG.power.server, size = coresN() / CFG.server.cores;   // plus de cœurs = plus de watts
  return (P[0] + (P[1] - P[0]) * sv.cores.length / coresN()) * size * levelHeat(sv) * (kindOf(sv).heat || 1) * Math.pow(0.9, lvl('eco')) * (hasRes('greenpsu') ? 0.85 : 1);
}
function computeDemand() {
  let w = CFG.power.lb;
  S.servers.forEach(sv => { w += serverWatts(sv); });
  for (const f of S.fans) w += CFG.power.fan[f.speed];
  if (S.firewall) w += CFG.firewall.power;
  for (const a of S.acs) if (a.on) w += CFG.ac.power;
  w += S.caches.length * CFG.cache.power;
  for (const g of S.gear || []) w += GEAR[g.kind].power;
  return w;
}
const annexW = () => 3000 * gearOf('subpanel').length;
const supplyNow = () => Math.round((S.power.outage > 0 ? 0 : (S.power.cap + annexW()) * (hasWork('line') ? 1.5 : 1)) + solarW() + gensetW());   // le solaire marche même pendant une coupure
const upsCharge = () => S.upses.reduce((a, u) => a + u.charge, 0);

function trip(reason, auto = false) {
  const P = S.power;
  P.tripped = true; P.overload = 0; P.autoClear = auto; P.trippedFor = 0;
  if (!auto) { S.stats.trips++; S.lastTrip = S.t; }
  sfx('trip');
  // le site tombe : tout ce qui était en route est perdu (compté, mais la pénalité passe par le temps hors ligne)
  let dropped = S.inbound.length + S.lbBuffer.length + S.outbound.length;
  S.servers.forEach(sv => { if (!sv) return; dropped += sv.cores.length + sv.queue.length; sv.cores = []; sv.queue = []; sv.incoming = 0; });
  S.inbound = []; S.lbBuffer = []; S.outbound = [];
  S.lost += dropped;
  S.banner = { txt: reason, life: 3, bad: true };
  flash = 0.6;
}
function rearm() {
  const P = S.power;
  if (!P.tripped) return;
  if (supplyNow() === 0) { S.banner = { txt: 'PAS DE COURANT : ATTENDS LA FIN DE LA COUPURE', life: 2.5, bad: true }; return; }
  P.tripped = false; P.overload = 0;
  S.banner = { txt: 'DISJONCTEUR RÉARMÉ', life: 1.5 };
}

function stepPower(dt) {
  const P = S.power;
  if (P.outage > 0) for (const g of gearOf('genset')) if (g.fuel > 0) g.fuel = Math.max(0, g.fuel - dt);   // 100 s de carburant
  if (P.outage > 0) {
    P.outage -= dt;
    if (P.outage <= 0) { S.banner = { txt: 'LE COURANT EST REVENU', life: 2 }; if (P.tripped && P.autoClear) { P.tripped = false; P.autoClear = false; } }
  }
  // disjoncteur intelligent : réarmement automatique
  if (P.tripped && !P.autoClear && lvl('breaker') && supplyNow() > 0 && (P.trippedFor = (P.trippedFor || 0) + dt) >= 8) rearm();

  P.demand = computeDemand();
  P.onUps = false;
  if (P.tripped) return;
  const supply = supplyNow(), deficit = P.demand - supply;
  if (deficit > 0) {
    const need = deficit * dt, have = upsCharge();
    if (have >= need) {                      // l'onduleur prend le relais
      for (const u of S.upses) u.charge -= need * (u.charge / have);
      P.onUps = true; P.overload = 0;
    } else {
      for (const u of S.upses) u.charge = 0;
      P.overload += dt;
      if (supply === 0) trip('COUPURE : SITE HORS LIGNE', true);
      else if (P.overload >= CFG.power.tripDelay) trip('SURCHARGE — DISJONCTÉ');
    }
  } else {
    P.overload = 0;
    const spare = -deficit, U = CFG.power.ups;
    const n = S.upses.filter(u => u.charge < U.capacity).length;
    const boost = P.solarFirst === false && solarW() > 0 ? 2 : 1;
    for (const u of S.upses) if (u.charge < U.capacity) u.charge = Math.min(U.capacity, u.charge + Math.min(U.recharge * boost, spare / n) * dt);
  }
  // facture d'électricité à chaque heure de jeu
  const sun = solarW(), grid = P.solarFirst !== false ? Math.max(0, P.demand - sun) : P.demand;
  if (P.solarFirst !== false) S.stats.solarSaved = (S.stats.solarSaved || 0) + (P.demand - grid) * dt / 1000 / (CFG.dayLength / 24) * CFG.power.billPerKw;
  P.energy += grid * (S.fixedEnergy ? 0.8 : offPeak() ? 0.5 : 1) * (hasWork('roof') ? 0.7 : 1) * dt; P.hourAcc += dt;
  const hour = CFG.dayLength / 24;
  if (P.hourAcc >= hour) {
    const cost = Math.round(P.energy / P.hourAcc / 1000 * CFG.power.billPerKw);
    S.money -= cost; S.stats.bills += cost; S.stats.elec = (S.stats.elec || 0) + cost; P.energy = 0; P.hourAcc -= hour;
    popups.push({ x: panel.c + 1, y: panel.r + 1.3, txt: `-${cost} $ élec.`, life: 1.6, bad: true });
  }
}

function stepHeat(dt) {
  const H = CFG.heat, T = S.T;
  // sources
  S.servers.forEach((sv, i) => {
    if (!serverRuns(sv)) return;
    if (sv.throttled && !sv.cores.length) return;            // bridé et vide : en veille, il ne chauffe plus
    const load = sv.cores.length / coresN(), size = coresN() / CFG.server.cores;
    T[idx(SLOTS[i].c, SLOTS[i].r)] += (H.idle + (H.full - H.idle) * load) * size * levelHeat(sv) * (kindOf(sv).heat || 1) * (sv.liquid ? 0.4 : 1) * (hasRes('coolchip') ? 0.85 : 1) * (S.hard ? 1.2 : 1) * (lvl('floor') ? 0.9 : 1) * (aisleOK(i) ? 0.9 : 1) * (hasWork('river') ? 0.8 : 1) * dt;
  });
  if (!S.power.tripped) { T[idx(lb.c, lb.r)] += H.lb * dt; T[idx(lb.c + 1, lb.r)] += H.lb * dt; }
  if (!S.power.tripped && S.firewall) { T[idx(firewall.c, firewall.r)] += CFG.firewall.heat * dt; T[idx(firewall.c + 1, firewall.r)] += CFG.firewall.heat * dt; }
  // ventilateurs : zone 3×3
  for (const f of S.fans) {
    const cool = S.power.tripped || f.blocked ? 0 : CFG.fan.cool[f.speed] * coolMult() * dt;
    if (!cool) continue;
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
      const c = f.c + dc, r = f.r + dr;
      if (c < 0 || r < 0 || c >= COLS() || r >= ROWS()) continue;
      T[idx(c, r)] = Math.max(ambient(), T[idx(c, r)] - cool);
    }
  }
  // climatiseurs : 3 rangées entières, après 5 s de démarrage
  for (const a of S.acs) {
    if (!a.on || S.power.tripped) { a.warm = 0; continue; }
    a.warm = Math.min(CFG.ac.warmup, (a.warm || 0) + dt);
    if (a.warm < CFG.ac.warmup) continue;
    const cool = CFG.ac.cool * coolMult() * dt;
    for (let r = a.r - 1; r <= a.r + 1; r++) for (let c = 0; c < COLS(); c++) if (r >= 0 && r < ROWS()) T[idx(c, r)] = Math.max(ambient(), T[idx(c, r)] - cool);
  }
  if (!S.power.tripped) for (const k2 of S.caches) T[idx(k2.c, k2.r)] += 0.5 * dt;
  // diffusion vers les voisines + refroidissement naturel
  const N = T.slice();
  for (let r = 0; r < ROWS(); r++) for (let c = 0; c < COLS(); c++) {
    let sum = 0, n = 0;
    if (c > 0) { sum += T[idx(c - 1, r)]; n++; } if (c < COLS() - 1) { sum += T[idx(c + 1, r)]; n++; }
    if (r > 0) { sum += T[idx(c, r - 1)]; n++; } if (r < ROWS() - 1) { sum += T[idx(c, r + 1)]; n++; }
    const t = T[idx(c, r)];
    N[idx(c, r)] = t + (sum / n - t) * H.diffuse * dt - (t - ambient()) * H.dissipate * dt;
  }
  S.T = N;
}

function pickServer(q) {                       // appelée des milliers de fois : boucles simples, aucun tableau temporaire
  const t = q.type || 'web', mode = MODES[S.mode].id, SV = S.servers, n = SV.length;
  const ok = i => { const s = SV[i]; return s && freeRoom(s) > 0 && kindOf(s).accepts(t); };
  const load = s => s.cores.length + s.queue.length + s.incoming;
  if (mode === 'rr') {                           // tour par tour : prochain serveur disponible après le dernier utilisé
    for (let k = 1; k <= n; k++) { const i = (S.rrIndex + k) % n; if (ok(i)) { S.rrIndex = i; return i; } }
    return -1;
  }
  const pk = mode === 'type' ? preferred(t) : null;
  let best = -1, bestL = Infinity, bestP = -1, bestPL = Infinity;
  for (let i = 0; i < n; i++) {
    if (!ok(i)) continue;
    const l = load(SV[i]);
    if (l < bestL) { bestL = l; best = i; }
    if (pk && (SV[i].kind || 'std') === pk && l < bestPL) { bestPL = l; bestP = i; }
  }
  return bestP >= 0 ? bestP : best;
}

function notify(txt) {
  if (!OPTS.notif || catchup || document.hasFocus() || !('Notification' in window) || Notification.permission !== 'granted') return;
  try { navigator.serviceWorker && navigator.serviceWorker.ready.then(r => r.showNotification('Cloud Empire', { body: txt, icon: 'icons/icon-192.png', tag: 'srch' })).catch(() => new Notification('Cloud Empire', { body: txt })); } catch {}
}
function journal() {                             // chaque bandeau est noté dans le journal (80 derniers)
  if (S.banner && S.banner !== S._jb) { S._jb = S.banner; const J = S.journal || (S.journal = []);
    if (S.banner.bad && /PANNE|DISJONCT|SURCHAUFFE|ROMPU|COUPURE|FUITE/.test(S.banner.txt)) notify(S.banner.txt.charAt(0) + S.banner.txt.slice(1).toLowerCase());
    if (!/^DANS \d|^VITESSE|^PAUSE|^IL FAUT/.test(S.banner.txt)) { J.push([`J${dayNumber()} ${String(Math.floor(hourOfDay())).padStart(2, '0')} h`, S.banner.txt, !!S.banner.bad]); if (J.length > 80) J.shift(); } }
}
function step(dt) {
  if (!S.running) return;
  journal();
  stepWorld(dt);
  stepExt(dt);
  if (S.banner && (S.banner.life -= dt) <= 0) S.banner = null;
  S.t += dt;

  // 1. Arrivée Internet (rien n'arrive si le site est hors ligne)
  if (S.power.tripped) { S.spawnAcc = 0; S.users = Math.max(CFG.users.min, S.users - CFG.users.lossOffline * Math.max(1, reqScale() * 0.006) * dt); S.rep += (0 - S.rep) * 0.05 * dt; }
  else {
    const want = effectiveRate(), cap = roomRate() * 0.85;   // le reste du trafic part vers les datacenters (ou n'est pas servi)
    S.spawnAcc += Math.min(want, cap) * dt;
    if (want > cap * 1.05 && !catchup && (S.fiberHint || 0) < S.t && worldDCs().length === 0) { S.fiberHint = S.t + 180; S.banner = { txt: (S.rank || 0) >= 1 ? 'TA SALLE EST PLEINE : CONSTRUIS UN DATACENTER (BOUTON GLOBE)' : fiberCap() <= roomRate() + 0.5 ? 'LA FIBRE EST SATURÉE : AMÉLIORE « FIBRE OPTIQUE »' : 'TA SALLE EST PLEINE : AJOUTE DES SERVEURS', life: 4, bad: true }; }
  }
  const types = S.spawnAcc >= 1 ? typeList() : null;
  while (S.spawnAcc >= 1) {
    S.spawnAcc -= 1;
    const type = pickType(types);
    if (!(S.typesSeen || (S.typesSeen = [])).includes(type)) {
      S.typesSeen.push(type);
      if (type !== 'web') S.banner = { txt: type === 'db' ? 'NOUVEAU : REQUÊTES BASE DE DONNÉES — IL FAUT UN SERVEUR BDD' : type === 'ai' ? 'NOUVEAU : REQUÊTES IA — SEULS LES GPU LES TRAITENT (×16 $)' : `NOUVEAU TYPE DE REQUÊTE : ${REQ[type].name.toUpperCase()}`, life: 4 };
    }
    S.inbound.push({ d: 0, age: 0, type });
    S.arrivedWindow.push(S.t);
  }
  if (S.vip && !S.power.tripped) {                // rafale de paiements du client VIP
    S.vip.acc += S.vip.rate * dt;
    while (S.vip.acc >= 1 && S.vip.n > 0) { S.vip.acc--; S.vip.n--; S.inbound.push({ d: 0, age: 0, type: 'pay', vip: true }); S.arrivedWindow.push(S.t); }
    if (S.vip.n <= 0) S.vip = null;
  }

  // 2. Câble Internet -> LB
  for (const q of S.inbound) { q.d += CFG.travelSpeed * dt; q.age += dt; }
  for (const q of S.inbound.filter(q => q.d >= LEN_IN)) {
    if (q.type === 'web' && S.caches.length && Math.random() < Math.min(CFG.cache.max, CFG.cache.hit * S.caches.length)) { serveFromCache(q); continue; }
    // débordement : quand le load balancer est à moitié plein, le datacenter prend la requête s'il a de la place
    if (S.dc && S.lbBuffer.length >= lbBufferN() * CFG.dc.overflow && S.dc.tokens >= 1) { S.dc.tokens--; serveFromDC(q); continue; }
    if (S.lbBuffer.length < lbBufferN()) S.lbBuffer.push(q); else loseRequest(lb.c + 1, lb.r, q);
  }
  if (S.dc) S.dc.tokens = Math.min(dcRate() * Math.max(dt, 0.25), S.dc.tokens + dcRate() * dt);
  S.inbound = S.inbound.filter(q => q.d < LEN_IN);

  // 3. Load balancer : vieillissement, expiration, envoi
  for (const q of S.lbBuffer) q.age += dt;
  S.lbBuffer = S.lbBuffer.filter(q => (q.age < tmo(q)) || (loseRequest(lb.c + 1, lb.r, q), false));
  S.lbAcc = Math.min(S.lbAcc + lbRateN() * dt, lbRateN() * dt + 2);   // plafond proportionnel au pas : même débit en jeu et en rattrapage hors ligne
  // load balancer dédié : un type de requête choisi passe par un 2e load balancer, sans attendre le premier
  if (lvl('lb2') && S.lb2Type) {
    S.lb2Acc = Math.min((S.lb2Acc || 0) + lbRateN() * dt, lbRateN() * dt + 2);
    for (let k = 0; k < S.lbBuffer.length && S.lb2Acc >= 1; k++) {
      const q = S.lbBuffer[k]; if ((q.type || 'web') !== S.lb2Type) continue;
      const i = pickServer(q); if (i < 0) continue;
      S.lb2Acc--; S.lbBuffer.splice(k, 1); k--; q.d = 0; q.target = i; S.servers[i].incoming++; S.outbound.push(q);
    }
  }
  S.lbAcc = Math.min(S.lbAcc, Math.min(lbRateN(), netCap()) * dt + 2);   // le réseau interne limite aussi le débit
  while (S.lbAcc >= 1 && S.lbBuffer.length) {
    // on cherche, parmi les premières requêtes en attente, une qui a un serveur compatible libre
    let j = -1, i = -1;
    for (let k = 0; k < Math.min(6, S.lbBuffer.length); k++) { i = pickServer(S.lbBuffer[k]); if (i >= 0) { j = k; break; } }
    if (j < 0) break;
    S.lbAcc -= 1;
    const q = S.lbBuffer.splice(j, 1)[0];
    q.d = 0; q.target = i;
    S.servers[i].incoming++;
    S.outbound.push(q);
  }

  // 4. Câbles LB -> serveurs
  for (const q of S.outbound) { q.d += Math.max(CFG.travelSpeed, pathLen(q.target) / 1.5) * dt; q.age += dt; }   // les longs câbles de la grande salle sont plus rapides
  for (const q of S.outbound.filter(q => q.d >= LEN_OUT[q.target])) {
    const sv = S.servers[q.target];
    if (!sv) { loseRequest(SLOTS[q.target].c + 0.5, SLOTS[q.target].r, q); continue; }   // serveur vendu entre-temps
    sv.incoming--; sv.queue.push(q);
  }
  S.outbound = S.outbound.filter(q => q.d < LEN_OUT[q.target]);

  // 5. Énergie puis chaleur
  stepPower(dt);
  stepHeat(dt);
  if (!S.power.tripped) for (const f of S.fans) if (!f.blocked) f.angle += f.speed * 7 * dt;
  stepEvents(dt);

  // 6. Serveurs
  S.servers.forEach((sv, i) => {
    if (!sv) return;
    const x = SLOTS[i].c + 0.5, y = SLOTS[i].r;
    const t = tempAt(SLOTS[i].c, SLOTS[i].r);
    if (t > S.stats.maxTemp) S.stats.maxTemp = t;
    if (sv.broken && (sv.brokenFor = (sv.brokenFor || 0) + dt) >= (lvl('tech') ? CFG.wear.techDelay : CFG.wear.support)) { if (repair(sv, i, lvl('tech') ? 'TECHNICIEN' : 'SUPPORT')) techWalk(SLOTS[i].c, SLOTS[i].r + 1); }
    if (sv.crashed > 0 || sv.off || sv.broken || S.power.tripped) {
      if (sv.crashed > 0) sv.crashed -= dt;
      for (const q of sv.queue) q.age += dt;
      sv.queue = sv.queue.filter(q => (q.age < tmo(q)) || (loseRequest(x, y, q), false));
      return;
    }
    // bridage thermique : il finit son travail mais n'accepte plus rien tant qu'il est trop chaud
    if (lvl('throttle')) { if (t >= CFG.heat.crash - 5) { if (!sv.throttled) S.stats.throttles = (S.stats.throttles || 0) + 1; sv.throttled = true; } else if (t < CFG.heat.crash - 15) sv.throttled = false; }
    else sv.throttled = false;
    if (t >= CFG.heat.crash) {               // arrêt d'urgence
      sv.crashed = CFG.heat.crashTime; S.stats.crashes++; S.lastCrash = S.t; sfx('crash');
      sv.cores.forEach(q => rescue(q) || loseRequest(x, y, q));
      sv.cores = [];
      popups.push({ x, y: y - 0.3, txt: 'SURCHAUFFE !', life: 1.6, bad: true });
      if (!catchup) { for (let n = 0; n < 14; n++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 1.5 + Math.random() * 3; S.particles.push({ x, y: y + 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6, color: n % 3 ? '#FFB020' : '#FFFFFF' }); }
        for (let n = 0; n < 8; n++) S.particles.push({ x: x + (Math.random() - 0.5) * 0.6, y: y + 0.3, vx: (Math.random() - 0.5) * 0.4, vy: -0.6 - Math.random() * 0.6, life: 1.2, color: '#5A6478', smoke: true }); }
      return;
    }
    // usure : plus vite à pleine charge et quand il fait chaud
    const W = CFG.wear, ld = sv.cores.length / coresN();
    sv.wear = (sv.wear || 0) + (hasPerk('steel') ? 0.7 : 1) * (sv.refurb ? 2 : 1) * W.full * (W.idle + (1 - W.idle) * ld) * (1 + Math.max(0, t - W.hotFrom) / W.hotSpan) * dt;
    if (sv.wear >= W.warn && !S.wearSeen) { S.wearSeen = true; S.banner = { txt: 'UN SERVEUR S\'USE — TOUCHE-LE POUR L\'ENTRETENIR', life: 4 }; }
    if (lvl('tech') > 1 && sv.wear >= 85 && repair(sv, i, 'TECHNICIEN')) techWalk(SLOTS[i].c, SLOTS[i].r + 1);
    if (sv.wear >= 100) {
      sv.wear = 100; sv.broken = true; sv.brokenFor = 0; S.stats.breakdowns = (S.stats.breakdowns || 0) + 1; sfx('crash');
      [...sv.cores, ...sv.queue].forEach(q => rescue(q) || loseRequest(x, y, q)); sv.cores = []; sv.queue = [];
      popups.push({ x, y: y - 0.3, txt: 'EN PANNE !', life: 1.6, bad: true }); S.banner = { txt: `SERVEUR ${i + 1} EN PANNE (USURE)`, life: 3, bad: true };
      return;
    }
    const speed = speedFactor(t);
    for (const q of sv.queue) q.age += dt;
    sv.queue = sv.queue.filter(q => (q.age < tmo(q)) || (loseRequest(x, y, q), false));
    while (sv.cores.length < coresN() && sv.queue.length) {
      const q = sv.queue.shift(), K = kindOf(sv);
      q.left = processT() * REQ[q.type || 'web'].w / (K.fast && K.fast.includes(q.type) ? 2 : 1); sv.cores.push(q);
    }
    if (sv.bug > 0) sv.bug -= dt;
    const bugF = sv.bug > 0 ? 0.5 : 1;
    for (const q of sv.cores) { q.left -= dt * speed * levelSpeed(sv) * bugF; q.age += dt; }
    for (const q of sv.cores.filter(q => q.left <= 0)) {
      const fast = q.age <= tmo(q) / 2, g = gainPerReq() * REQ[q.type || 'web'].gain * (fast ? 1.5 : 1) * (q.vip ? 3 : 1) * (q.type === 'db' && storageFull() ? 0.5 : 1) * (q.type === 'ai' && hasRes('aiopt') ? 1.5 : 1);
      S.money += g; S.stats.earned += g;
      S.processed++; sv.processed++; sv.earned = (sv.earned || 0) + g;
      S.processedWindow.push(S.t);
      const U = CFG.users, mk = Math.pow(1.15, lvl('marketing')) * shareUsers() * (hasRes('viral') ? 1.2 : 1) * launchBoost();
      S.users += (fast ? U.gainFast : U.gainSlow) * mk * roomW();   // à grande échelle, la croissance vient surtout de la réputation globale
      S.rep += ((fast ? 100 : 60) - S.rep) * 0.005 * roomW() * roomW();   // satisfaction lissée ; compte moins quand les datacenters servent la plupart des clients
      if (Math.random() < 0.3) popups.push({ x, y: y - 0.1, txt: `+${g.toFixed(g % 1 ? 2 : 0).replace('.', ',')} $`, life: 0.7 });
    }
    sv.cores = sv.cores.filter(q => q.left > 0);
  });


  // Fenêtres glissantes de 3 s pour la jauge Flux
  const cut = S.t - 3;
  let a = 0; while (a < S.arrivedWindow.length && S.arrivedWindow[a] <= cut) a++; if (a) S.arrivedWindow.splice(0, a);
  let b = 0; while (b < S.processedWindow.length && S.processedWindow[b] <= cut) b++; if (b) S.processedWindow.splice(0, b);

  if (S.users > S.stats.maxUsers) S.stats.maxUsers = S.users;
  checkGoals(dt);
  checkAch(dt);
  stepContracts(dt);
  // historique pour le graphique : un point par heure de jeu, 48 points (2 jours)
  if ((S.histAcc = (S.histAcc || 0) + dt) >= CFG.dayLength / 24) {
    S.histAcc = 0; S.hist.push([Math.round(S.users), Math.round(S.money), Math.round(S.stats.earned - S.stats.bills)]); if (S.hist.length > 48) S.hist.shift();
  }
}

function serveFromDC(q) {
  const g = gainPerReq() * REQ[q.type || 'web'].gain * CFG.dc.margin; S.money += g; S.stats.earned += g; S.processed++; S.processedWindow.push(S.t);
  S.dc.served = (S.dc.served || 0) + 1; S.dc.flash = 0.3;
  S.users += CFG.users.gainFast * Math.pow(1.15, lvl('marketing')) * shareUsers() * launchBoost() * roomW(); S.rep += (100 - S.rep) * 0.005 * roomW();
}
function serveFromCache(q) {                     // le cache répond tout de suite, sans serveur
  const g = gainPerReq() * 1.5; S.money += g; S.stats.earned += g; S.processed++; S.processedWindow.push(S.t);
  S.stats.cacheHits = (S.stats.cacheHits || 0) + 1;
  S.users += CFG.users.gainFast * Math.pow(1.15, lvl('marketing')) * shareUsers() * launchBoost() * roomW(); S.rep += (100 - S.rep) * 0.005 * roomW();
}
function rescue(q) {                              // module Sauvegarde : la requête repart au load balancer
  if (!q || !gearOf('backup').length || S.lbBuffer.length >= lbBufferN()) return false;
  q.d = 0; delete q.target; delete q.left; S.lbBuffer.push(q); S.stats.saved = (S.stats.saved || 0) + 1; return true;
}
function loseRequest(x, y, q) {
  S.lost++;
  if (q) { const t = q.type || 'web', L = S.stats.lostBy || (S.stats.lostBy = {}); L[t] = (L[t] || 0) + 1; }
  S.users = Math.max(CFG.users.min, S.users - CFG.users.lossLost * roomW() * Math.max(1, reqScale() * 0.006));
  S.rep += (0 - S.rep) * 0.005 * roomW();
  popups.push({ x, y: y - 0.1, txt: '-1 client', life: 0.9, bad: true });
  flash = 0.2;
}

// ---------- Rendu ----------
const popups = [];
// au plus 30 textes flottants à la fois (les alertes rouges passent toujours) : l'écran reste lisible et fluide
const pushPopup = function (o) { if (this.length >= 30 && !o.bad) return this.length; return Array.prototype.push.call(this, o); };
popups.push = pushPopup;
let flash = 0;

// Sprites dessinés dans Figma (fichier « SURCHAUFFE – Direction artistique »), exportés en SVG.
// Coordonnées des sprites en pixels de design : 1 case = 64 px.
const SPR = {};
['serveur', 'loadbalancer', 'internet', 'emplacement', 'dalle', 'ventilateur', 'helice', 'tableau', 'onduleur', 'requete-malveillante', 'poussiere', 'parefeu', 'emplacement-parefeu', 'filtre', 'serveur-pro', 'serveur-elite', 'icone-bdd', 'icone-gpu', 'clim', 'solaire', 'cache'].forEach(n => {
  const img = new Image(); img.onload = () => { SPR[n] = img; floorCache = null; }; img.src = `assets/sprites/${n}.svg`;
});
const C = { cyan: '#00DCFF', violet: '#A07CFF', green: '#00FFAA', amber: '#FFB020', red: '#FF4D4D', blue: '#3BA0FF', edge: '#3B5088', bay: '#080D1C', dim: '#1B2648', cable: '#0E5468' };
const FONT = '"JetBrains Mono", "Courier New", monospace';
let floorCache = null;

function resize() {
  const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = r.width * dpr; canvas.height = r.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const base = Math.floor(Math.min(r.width / COLS(), r.height / ROWS()));
  cell = Math.floor(base * view.z);
  offX = Math.round((r.width - cell * COLS()) / 2 + view.x); offY = Math.round((r.height - cell * ROWS()) / 2 + view.y);
  floorCache = null;
}
const X = c => offX + c * cell, Y = r => offY + r * cell;
const k = px => px * cell / 64;                 // pixels de design -> pixels écran

// Sol en dalles (pré-rendu une seule fois)
function drawFloor() {
  if (!SPR.dalle) return;
  const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!floorCache) {
    floorCache = document.createElement('canvas');
    floorCache.width = r.width * dpr; floorCache.height = r.height * dpr;
    const f = floorCache.getContext('2d');
    const x0 = offX - Math.ceil(offX / cell) * cell, y0 = offY - Math.ceil(offY / cell) * cell;
    for (let x = x0; x < r.width; x += cell) for (let y = y0; y < r.height; y += cell) f.drawImage(SPR.dalle, x * dpr, y * dpr, cell * dpr, cell * dpr);
    // vignette : les bords de la salle plus sombres
    const W = floorCache.width, H = floorCache.height;
    const g = f.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, H * 0.62);
    g.addColorStop(0, 'rgba(5,7,15,0)'); g.addColorStop(1, 'rgba(5,7,15,0.7)');
    f.fillStyle = g; f.fillRect(0, 0, W, H);
  }
  ctx.drawImage(floorCache, 0, 0, r.width, r.height);
}

function drawPath(p, color, active) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = '#05070F'; ctx.lineWidth = k(7);
  ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))); ctx.stroke();
  ctx.strokeStyle = active ? color : C.dim; ctx.lineWidth = k(3);
  ctx.stroke();
}
const DOTS = new Map();
function dot(x, y, color) {                       // point lumineux pré-dessiné (l'ombre floue coûte cher à chaque image)
  const dpr = Math.min(2, window.devicePixelRatio || 1), R5 = k(5), pad = k(14), size = Math.ceil((R5 + pad) * 2 * dpr), key = color + size;
  let c = DOTS.get(key);
  if (!c) {
    if (DOTS.size > 60) DOTS.clear();
    c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), m = size / 2;
    g.scale(dpr, dpr); const mm = m / dpr;
    g.fillStyle = color; g.shadowColor = color; g.shadowBlur = k(12);
    g.beginPath(); g.arc(mm, mm, R5, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 0; g.fillStyle = '#E6F4FF'; g.beginPath(); g.arc(mm, mm, k(2), 0, Math.PI * 2); g.fill();
    DOTS.set(key, c);
  }
  const w = size / dpr; ctx.drawImage(c, X(x) - w / 2, Y(y) - w / 2, w, w);
}
function rr(x, y, w, h, r, color, glow) {
  ctx.fillStyle = color;
  if (glow) {                                   // halo léger sans ombre floue (bien moins coûteux)
    const g = k(2.5); ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.roundRect(x - g, y - g, w + 2 * g, h + 2 * g, r + g); ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}
const blink = () => (performance.now() / 150 | 0) % 2;
const queueColor = q => !q ? null : (q.age > tmo(q) * 0.7 ? (blink() ? C.red : '#7A1E2A') : REQ[q.type || 'web'].color);
// Les SVG sont « rastérisés » une seule fois à la bonne taille : dessiner une image déjà prête est bien plus rapide
const RASTER = new Map();
function raster(name, w, h) {
  const img = SPR[name]; if (!img) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1), pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr)), key = `${name}|${pw}|${ph}`;
  let c = RASTER.get(key);
  if (!c) {
    if (RASTER.size > 300) RASTER.clear();
    c = document.createElement('canvas'); c.width = pw; c.height = ph;
    c.getContext('2d').drawImage(img, 0, 0, pw, ph); RASTER.set(key, c);
  }
  return c;
}
const SKINS = [
  { id: 'base',  name: 'Origine',    need: 0,  tint: null },
  { id: 'neon',  name: 'Néon violet', need: 4,  tint: 'rgba(160,90,255,.38)' },
  { id: 'ice',   name: 'Glace',      need: 8,  tint: 'rgba(80,220,255,.34)' },
  { id: 'red',   name: 'Rouge',      need: 12, tint: 'rgba(255,60,80,.34)' },
  { id: 'gold',  name: 'Or',         need: 16, tint: 'rgba(255,190,40,.40)' },
];
const skinTint = () => { const sk = SKINS.find(x => x.id === (OPTS.skin || 'base')); return sk && META.ach.length >= sk.need ? sk.tint : null; };
function rasterTint(name, w, h, tint) {
  const base = raster(name, w, h); if (!base || !tint) return base;
  const key = `T|${name}|${base.width}|${base.height}|${tint}`; let c = RASTER.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = base.width; c.height = base.height; const g = c.getContext('2d');
    g.drawImage(base, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = tint; g.fillRect(0, 0, c.width, c.height); RASTER.set(key, c);
  }
  return c;
}
function sprite(name, c, r, w = 1, h = 1) { const im = raster(name, w * cell, h * cell); if (im) ctx.drawImage(im, X(c), Y(r), w * cell, h * cell); }
function selectRing(c, r, w, h) {
  ctx.strokeStyle = C.amber; ctx.lineWidth = 2.5; ctx.shadowColor = C.amber; ctx.shadowBlur = k(8); ctx.setLineDash([k(6), k(4)]);
  ctx.lineDashOffset = -performance.now() / 40;
  ctx.beginPath(); ctx.roundRect(X(c) + 1.5, Y(r) + 1.5, w * cell - 3, h * cell - 3, k(9)); ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
}

// Couleur d'une température : bleu (froid) -> orange -> rouge
function heatRGBA(t, a) {
  const H = CFG.heat, x = Math.max(0, Math.min(1, (t - H.ambient) / (H.crash - H.ambient)));
  const lerp = (p, q, k) => Math.round(p + (q - p) * k);
  const [r, g, b] = x < 0.55 ? [lerp(30, 255, x / 0.55), lerp(107, 176, x / 0.55), lerp(255, 32, x / 0.55)]
                             : [255, lerp(176, 59, (x - 0.55) / 0.45), lerp(32, 47, (x - 0.55) / 0.45)];
  return `rgba(${r},${g},${b},${a})`;
}
const tempColor = t => t >= CFG.heat.slow2 ? C.red : t >= CFG.heat.slow1 ? C.amber : '#6C82B0';

function drawThermal() {
  for (let r = 0; r < ROWS(); r++) for (let c = 0; c < COLS(); c++) {
    const t = tempAt(c, r);
    ctx.fillStyle = heatRGBA(t, 0.18 + 0.4 * Math.min(1, (t - CFG.heat.ambient) / 50));
    ctx.fillRect(X(c), Y(r), cell, cell);
  }
}

function drawFan(f, ghost) {
  ctx.globalAlpha = ghost ? 0.45 : 1;
  sprite('ventilateur', f.c, f.r);
  if (SPR.helice) {
    const cx = X(f.c) + k(32), cy = Y(f.r) + k(31), s = k(44);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(f.angle || 0); ctx.drawImage(raster('helice', s, s), -s / 2, -s / 2, s, s); ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (ghost) return;
  if (f.filter) sprite('filtre', f.c, f.r);
  if (f.blocked) {
    sprite('poussiere', f.c, f.r);
    if ((performance.now() / 300 | 0) % 2) {
      rr(X(f.c) + k(44), Y(f.r) + k(2), k(16), k(16), k(8), C.red, true); label('!', X(f.c) + k(52), Y(f.r) + k(10.5), '#fff', k(11));
    }
  }
  for (let j = 0; j < 3; j++) rr(X(f.c) + k(22 + j * 8), Y(f.r) + k(59), k(6), k(2.5), k(1), j < f.speed ? C.cyan : '#1B2648', j < f.speed);
}

function draw(dt) {
  const r = canvas.getBoundingClientRect();
  ctx.fillStyle = '#0B1020'; ctx.fillRect(0, 0, r.width, r.height);
  drawFloor();
  // éclairage jour / nuit : la salle s'assombrit et bleuit la nuit (les modules restent lumineux)
  if (!S.thermal) {
    const h = hourOfDay(), night = h >= 21 || h < 5 ? 1 : h >= 18 ? (h - 18) / 3 : h < 8 ? (8 - h) / 3 : 0;
    if (night > 0) { ctx.fillStyle = `rgba(6,10,40,${(0.42 * night).toFixed(3)})`; ctx.fillRect(0, 0, r.width, r.height); }
    else { const noon = 1 - Math.abs(h - 13) / 5; if (noon > 0) { ctx.fillStyle = `rgba(120,170,255,${(0.035 * noon).toFixed(3)})`; ctx.fillRect(0, 0, r.width, r.height); } }
  }
  if (S.thermal) drawThermal();

  // Câbles (sous les modules)
  drawPath(PATH_IN, (() => { const a = S.arrivedWindow.length / 3, f = a / Math.max(1, fiberCap()); return f > 0.9 ? '#FF4D4D' : f > 0.7 ? '#FFB020' : C.cable; })(), true);
  const loadCol = f => f > 0.85 ? '#FF4D4D' : f > 0.6 ? '#FFB020' : f > 0.15 ? '#1FA97A' : C.cable;   // vert → orange → rouge
  PATHS_OUT.forEach((p, i) => { if (slotOpen(i)) { const sv = S.servers[i]; drawPath(p, sv ? loadCol((sv.cores.length + sv.queue.length + sv.incoming) / (coresN() + queueN())) : C.cable, !!sv); } });

  // Internet
  sprite('internet', internet.c, internet.r, 2, 1);
  label('INTERNET', X(internet.c) + k(80), Y(internet.r) + k(24), C.cyan, k(11));
  label(S.viral > 0 ? `VIRAL ×${CFG.viralMult}` : `${effectiveRate().toFixed(1)} req/s`, X(internet.c) + k(80), Y(internet.r) + k(38), S.viral > 0 ? C.amber : '#6C82B0', k(8), 1, S.viral > 0);

  // Tableau électrique : écran de puissance + manette du disjoncteur
  {
    const P = S.power, sup = supplyNow(), ratio = sup ? P.demand / sup : 2;
    sprite('tableau', panel.c, panel.r, 2, 1);
    const warn = P.tripped || P.overload > 0 || P.outage > 0;
    const blinkOn = (performance.now() / 220 | 0) % 2;
    const col = P.tripped || ratio > 1 ? C.red : ratio > 0.85 ? C.amber : C.green;
    if (P.outage > 0 && !P.tripped) {
      label('COUPURE', X(panel.c) + k(45), Y(panel.r) + k(20), blinkOn ? C.red : '#7A1E2A', k(10));
      label(P.onUps ? 'ONDULEUR' : 'SANS SECOURS', X(panel.c) + k(45), Y(panel.r) + k(30), C.amber, k(7), 1, false);
    } else if (P.tripped) {
      label('DISJONCTÉ', X(panel.c) + k(45), Y(panel.r) + k(24), blinkOn ? C.red : '#7A1E2A', k(10));
    } else {
      label(`${Math.round(P.demand)} W`, X(panel.c) + k(45), Y(panel.r) + k(20), col, k(11));
      label(`/ ${sup} W`, X(panel.c) + k(45), Y(panel.r) + k(30), '#6C82B0', k(7.5), 1, false);
    }
    // manette : en haut = armé (vert), en bas = disjoncté (rouge)
    const ly = P.tripped ? 33 : 17;
    rr(X(panel.c) + k(97), Y(panel.r) + k(ly), k(14), k(14), k(3), P.tripped ? C.red : C.green, true);
    if (warn && blinkOn) { ctx.strokeStyle = C.red; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(X(panel.c) + k(3), Y(panel.r) + k(4), k(122), k(54), k(8)); ctx.stroke(); }
    if (S.selected === 'panel') selectRing(panel.c, panel.r, 2, 1);
  }

  // Load balancer
  sprite('loadbalancer', lb.c, lb.r, 2, 1);
  if (S.selected === 'lb') selectRing(lb.c, lb.r, 2, 1);
  label({ rr: 'TOUR', least: 'MIN', type: 'TYPE' }[MODES[S.mode].id], X(lb.c) + k(23), Y(lb.r) + k(19.5), C.violet, k(9));
  const nb = lbBufferN(), cw = 108 / nb;
  for (let i = 0; i < nb; i++) {
    const col = queueColor(S.lbBuffer[i]);
    rr(X(lb.c) + k(11 + i * cw), Y(lb.r) + k(47), k(cw - 2.5), k(7), k(1.5), col || '#111A33', !!col);
  }

  // Pare-feu (ou son emplacement vide)
  if (S.firewall) {
    sprite('parefeu', firewall.c, firewall.r, 2, 1);
    if (S.firewall > 1) { rr(X(firewall.c) + k(110), Y(firewall.r) + k(3), k(16), k(12), k(3), C.cyan); label('II', X(firewall.c) + k(118), Y(firewall.r) + k(9.5), '#0B1020', k(8)); }
    if (S.fwFlash > 0) { ctx.strokeStyle = C.cyan; ctx.lineWidth = 3; ctx.shadowColor = C.cyan; ctx.shadowBlur = k(14); ctx.beginPath(); ctx.roundRect(X(firewall.c) + k(3), Y(firewall.r) + k(4), k(122), k(54), k(8)); ctx.stroke(); ctx.shadowBlur = 0; }
  } else {
    sprite('emplacement-parefeu', firewall.c, firewall.r, 2, 1);
    const ok = S.money >= CFG.firewall.price;
    label('PARE-FEU', X(firewall.c) + k(94), Y(firewall.r) + k(25), C.red, k(9));
    label(`${CFG.firewall.price} $`, X(firewall.c) + k(94), Y(firewall.r) + k(39), ok ? C.green : C.edge, k(9));
  }
  if (S.selected === 'firewall') selectRing(firewall.c, firewall.r, 2, 1);
  // Datacenter (ou son emplacement une fois la salle agrandie)
  if (S.dc) {
    const x0 = X(dcSite.c) + k(4), y0 = Y(dcSite.r) + k(4), w = k(120), h = k(56);
    ctx.save(); ctx.setLineDash(S.dc ? [] : [k(5), k(4)]);
    ctx.fillStyle = S.dc ? '#0E1530' : 'rgba(8,13,28,.7)'; ctx.strokeStyle = S.dc ? C.violet : C.edge; ctx.lineWidth = 1.5;
    if (S.dc && S.dc.flash > 0) { ctx.shadowColor = C.violet; ctx.shadowBlur = k(12); }
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, k(8)); ctx.fill(); ctx.stroke(); ctx.restore();
    if (S.dc) {
      if (S.dc.flash > 0) S.dc.flash -= 1 / 60;
      for (let i = 0; i < CFG.dc.maxRacks; i++) rr(x0 + k(8 + i * 10.5), y0 + k(34), k(8), k(14), k(1.5), i < S.dc.racks ? (S.dc.flash > 0 && i % 2 ? C.cyan : C.violet) : '#1B2648', i < S.dc.racks && S.dc.flash > 0);
      label('DATACENTER', x0 + w / 2, y0 + k(13), C.violet, k(9));
      label(`${dcRate()} req/s`, x0 + w / 2, y0 + k(25), '#9FB6DA', k(8), 1, false);
    } else {
      label('DATACENTER', x0 + w / 2, y0 + k(20), C.edge, k(9));
      label(`${fmtN(CFG.dc.price)} $`, x0 + w / 2, y0 + k(36), S.money >= CFG.dc.price ? C.green : C.edge, k(9));
    }
    if (S.selected === 'dc') selectRing(dcSite.c, dcSite.r, 2, 1);
  }

  // Ventilateurs (+ zone de refroidissement si sélectionné)
  for (const f of S.fans) {
    if (S.selected === f) {
      ctx.fillStyle = 'rgba(0,220,255,0.07)'; ctx.strokeStyle = 'rgba(0,220,255,0.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([k(5), k(4)]);
      ctx.beginPath(); ctx.roundRect(X(f.c - 1) + 2, Y(f.r - 1) + 2, cell * 3 - 4, cell * 3 - 4, k(10)); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    }
    drawFan(f);
    if (S.selected === f) selectRing(f.c, f.r, 1, 1);
  }
  // Onduleurs : 5 barres de charge
  for (const u of S.upses) {
    sprite('onduleur', u.c, u.r);
    const lvl = u.charge / CFG.power.ups.capacity, bars = Math.ceil(lvl * 5 - 0.001);
    const col = S.power.onUps ? ((performance.now() / 250 | 0) % 2 ? C.amber : '#7A5410') : lvl < 0.25 ? C.red : C.green;
    for (let j = 0; j < 5; j++) rr(X(u.c) + k(15.5 + j * 7), Y(u.r) + k(19), k(5.5), k(18), k(1.5), j < bars ? col : '#16213F', j < bars);
    if (S.selected === u) selectRing(u.c, u.r, 1, 1);
  }
  // Climatiseurs, panneaux solaires, caches
  for (const a of S.acs) {
    sprite('clim', a.c, a.r);
    if (a.on && a.warm >= CFG.ac.warmup && !S.power.tripped) {      // souffle froid
      const now = performance.now() / 1000;
      for (let p = 0; p < 5; p++) { const ph = (now * 0.8 + p / 5) % 1; ctx.fillStyle = `rgba(127,216,255,${0.5 * (1 - ph)})`; ctx.beginPath(); ctx.arc(X(a.c) + k(14 + p * 9), Y(a.r) + k(56 + ph * 16), k(2), 0, Math.PI * 2); ctx.fill(); }
    } else if (a.on) label('…', X(a.c) + k(32), Y(a.r) + k(45), '#7FD8FF', k(12));
    else { ctx.fillStyle = 'rgba(5,7,15,0.55)'; ctx.fillRect(X(a.c) + k(7), Y(a.r) + k(6), k(50), k(50)); }
    if (S.selected === a) selectRing(a.c, a.r, 1, 1);
  }
  for (const so of S.solars) {
    sprite('solaire', so.c, so.r);
    const sun = sunFactor();
    if (sun > 0) { ctx.fillStyle = `rgba(255,226,122,${0.18 * sun})`; ctx.fillRect(X(so.c) + k(7), Y(so.r) + k(6), k(50), k(50)); }
    if (S.selected === so) selectRing(so.c, so.r, 1, 1);
  }
  for (const ca of S.caches) {
    sprite('cache', ca.c, ca.r);
    if (!S.power.tripped && (performance.now() / 250 | 0) % 3 === 0) rr(X(ca.c) + k(12), Y(ca.r) + k(50), k(4), k(3), k(1), C.green, true);
    if (S.selected === ca) selectRing(ca.c, ca.r, 1, 1);
  }
  for (const g of S.gear || []) {                   // équipements dessinés en code
    const G = GEAR[g.kind], x0 = X(g.c) + k(8), y0 = Y(g.r) + k(8), w = k(48);
    ctx.fillStyle = '#0E1530'; ctx.strokeStyle = G.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(x0, y0, w, w, k(7)); ctx.fill(); ctx.stroke();
    for (let j = 0; j < 4; j++) rr(x0 + k(6), y0 + k(24 + j * 5), k(36), k(3), k(1), '#16213F');
    const on = !S.power.tripped && (g.kind !== 'genset' || S.power.outage > 0);
    if (on && (performance.now() / 300 + g.c) % 2 < 1) rr(x0 + k(38), y0 + k(6), k(4), k(4), k(1), G.color, true);
    label(G.code, x0 + w / 2, y0 + k(14), G.color, k(10));
    if (g.kind === 'genset') rr(x0 + k(6), y0 + k(42), k(36) * (g.fuel || 0) / 100, k(3), k(1), (g.fuel || 0) > 25 ? C.amber : C.red);
    if (g.kind === 'storage') { const f = Math.min(1, storageNeed() / storageCap()); rr(x0 + k(6), y0 + k(42), k(36) * f, k(3), k(1), f >= 1 ? C.red : G.color); }
    if (S.selected === g) selectRing(g.c, g.r, 1, 1);
  }
  if (S.plan) {                                     // plan d'un ami : ce qui n'est pas encore construit, en pointillés
    ctx.save(); ctx.setLineDash([k(4), k(4)]); ctx.lineWidth = 1.5;
    for (const [kind, c, r] of S.plan.e || []) {
      if (r >= ROWS() || occupied(c, r)) continue;
      ctx.strokeStyle = 'rgba(160,124,255,.8)'; ctx.beginPath(); ctx.roundRect(X(c) + k(6), Y(r) + k(6), cell - k(12), cell - k(12), k(8)); ctx.stroke();
      label(({ fan: 'VENT', ups: 'OND', ac: 'CLIM', solar: 'SOL', cache: 'CACHE' })[kind] || (GEAR[kind] ? GEAR[kind].code : '?'), X(c) + cell / 2, Y(r) + cell / 2, 'rgba(160,124,255,.9)', k(9));
    }
    (S.plan.s || []).forEach((kd, i) => { if (kd && !S.servers[i] && slotOpen(i)) label(KINDS[kd] ? KINDS[kd].name : '', X(SLOTS[i].c) + cell / 2, Y(SLOTS[i].r) + k(54), 'rgba(160,124,255,.9)', k(8)); });
    ctx.restore();
  }
  if (drag && drag.on && drag.c >= 0 && drag.r >= 0 && drag.c < COLS() && drag.r < ROWS()) {
    const ok = !isReserved(drag.c, drag.r) && !occupied(drag.c, drag.r);
    ctx.fillStyle = ok ? 'rgba(0,220,255,.18)' : 'rgba(255,77,77,.18)'; ctx.strokeStyle = ok ? C.cyan : C.red; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(X(drag.c) + 3, Y(drag.r) + 3, cell - 6, cell - 6, k(8)); ctx.fill(); ctx.stroke();
  }
  if (S.slotSel != null) selectRing(SLOTS[S.slotSel].c, SLOTS[S.slotSel].r, 1, 1);
  if (S.build) {
    ctx.fillStyle = 'rgba(255,176,32,0.10)'; ctx.fillRect(X(S.build.c) + 2, Y(S.build.r) + 2, cell - 4, cell - 4);
    selectRing(S.build.c, S.build.r, 1, 1);
    label('?', X(S.build.c) + k(32), Y(S.build.r) + k(33), C.amber, k(22));
  }

  // Serveurs / emplacements
  SLOTS.forEach(({ c, r: SR }, i) => {
    if (!slotOpen(i)) return;
    const sv = S.servers[i];
    if (!sv) {
      sprite('emplacement', c, SR);
      const price = CFG.slotPrices[i], ok = S.money >= price;
      label('+', X(c) + k(32), Y(SR) + k(27), ok ? C.green : C.edge, k(22));
      label(`${fmtN(price)} $`, X(c) + k(32), Y(SR) + k(46), ok ? C.green : C.edge, k(9));
      return;
    }
    const t = tempAt(c, SR);
    if (t > CFG.heat.slow1 - 10) {           // halo de chaleur
      const a = Math.min(0.85, (t - CFG.heat.slow1 + 10) / 35) * (0.8 + 0.2 * Math.sin(performance.now() / 180));
      const g = ctx.createRadialGradient(X(c + 0.5), Y(SR + 0.5), k(10), X(c + 0.5), Y(SR + 0.5), k(58));
      g.addColorStop(0, heatRGBA(t, a)); g.addColorStop(1, heatRGBA(t, 0));
      ctx.fillStyle = g; ctx.fillRect(X(c - 0.5), Y(SR - 0.5), cell * 2, cell * 2);
    }
    { const im = rasterTint((sv.level || 1) >= 5 ? 'serveur-elite' : (sv.level || 1) >= 3 ? 'serveur-pro' : 'serveur', cell, cell, skinTint()); if (im) ctx.drawImage(im, X(c), Y(SR), cell, cell); }
    if (sv.kind && sv.kind !== 'std') { const ic = raster('icone-' + (sv.kind === 'db' ? 'bdd' : 'gpu'), k(18), k(18)); if (ic) ctx.drawImage(ic, X(c) + k(38), Y(SR) + k(8), k(18), k(18)); }
    if (S.selected === i) selectRing(c, SR, 1, 1);
    if (serverRuns(sv)) {                     // LED d'activité : plus le serveur travaille, plus elle clignote vite
      const ld = (sv.cores.length + sv.queue.length) / (coresN() + queueN()), per = 900 - 780 * ld;
      if ((performance.now() + i * 137) % per < per / 2) rr(X(c) + k(50), Y(SR) + k(51), k(5), k(3), k(1), ld > 0.7 ? C.amber : C.green, true);
    }
    const nc = coresN(), cs = 24 / nc;
    for (let j = 0; j < nc; j++) {
      const on = j < sv.cores.length;
      rr(X(c) + k(11 + j * cs), Y(SR) + k(13), k(cs - 3), k(6), k(1.5), on ? C.green : '#16213F', on);
    }
    const nq = queueN(), qc = nq / 2, qw = 44 / qc;
    for (let j = 0; j < nq; j++) {
      const col = queueColor(sv.queue[j]);
      rr(X(c) + k(10.5 + (j % qc) * qw), Y(SR) + k(30.5 + (j / qc | 0) * 11), k(qw - 2.5), k(8), k(2), col || '#111A33', !!col);
    }
    if (sv.liquid) { rr(X(c) + k(4), Y(SR) + k(10), k(3), k(44), k(1.5), '#3BA0FF', true); rr(X(c) + k(57), Y(SR) + k(10), k(3), k(44), k(1.5), '#3BA0FF', true); }
    if (sv.refurb) label('R', X(c) + k(10), Y(SR) + k(58), '#7A8BB5', k(8));
    if (sv.bug > 0 && !sv.broken) label(blink() ? 'BUG !' : '', X(c) + k(32), Y(SR) + k(10), C.violet, k(9));
    if (sv.throttled && !sv.broken && sv.crashed <= 0) label('BRIDÉ', X(c) + k(32), Y(SR) + k(10), C.amber, k(8));
    if (sv.broken) {
      ctx.fillStyle = 'rgba(5,7,15,0.78)'; ctx.beginPath(); ctx.roundRect(X(c) + k(5), Y(SR) + k(4), k(54), k(54), k(6)); ctx.fill();
      label('EN', X(c) + k(32), Y(SR) + k(25), C.red, k(10)); label('PANNE', X(c) + k(32), Y(SR) + k(38), C.red, k(10));
    } else if ((sv.off || S.power.tripped) && sv.crashed <= 0) {
      ctx.fillStyle = 'rgba(5,7,15,0.72)'; ctx.beginPath(); ctx.roundRect(X(c) + k(5), Y(SR) + k(4), k(54), k(54), k(6)); ctx.fill();
      label(sv.off ? 'ÉTEINT' : 'HORS', X(c) + k(32), Y(SR) + k(sv.off ? 31 : 25), '#6C82B0', k(9));
      if (!sv.off) label('TENSION', X(c) + k(32), Y(SR) + k(37), '#6C82B0', k(9));
    }
    if (sv.crashed > 0) {                    // arrêt d'urgence : écran noir + fumée
      ctx.fillStyle = 'rgba(5,7,15,0.72)'; ctx.beginPath(); ctx.roundRect(X(c) + k(5), Y(SR) + k(4), k(54), k(54), k(6)); ctx.fill();
      label('ARRÊT', X(c) + k(32), Y(SR) + k(24), C.red, k(10));
      label(`${Math.ceil(sv.crashed)} s`, X(c) + k(32), Y(SR) + k(38), C.red, k(12));
      const now = performance.now() / 1000;
      for (let p = 0; p < 4; p++) {
        const ph = (now * 0.6 + p / 4) % 1;
        ctx.fillStyle = `rgba(120,130,150,${0.35 * (1 - ph)})`;
        ctx.beginPath(); ctx.arc(X(c) + k(32 + Math.sin(now * 2 + p) * 8), Y(SR) - k(ph * 40), k(5 + ph * 9), 0, Math.PI * 2); ctx.fill();
      }
    }
  });

  // Étiquettes des serveurs (au-dessus de tout, lisibles même sur un ventilateur)
  S.servers.forEach((sv, i) => {
    if (!sv) return;
    const c = SLOTS[i].c, SR = SLOTS[i].r, t = tempAt(c, SR), load = sv.cores.length / coresN();
    rr(X(c) + k(4), Y(SR) + k(62), k(56), k(22), k(5), 'rgba(8,13,28,0.92)');
    rr(X(c) + k(9), Y(SR) + k(65), k(46), k(3), k(1.5), '#1B2648');
    if (load > 0) rr(X(c) + k(9), Y(SR) + k(65), k(46) * load, k(3), k(1.5), load >= 1 ? C.amber : C.green, true);
    const w = (sv.wear || 0) / 100;
    if (w > 0.02) rr(X(c) + k(9), Y(SR) + k(80), k(46) * w, k(2), k(1), w >= 0.85 ? C.red : w >= CFG.wear.warn / 100 ? C.amber : '#3A5A8C', w >= CFG.wear.warn / 100);
    // étiquette courte : S2 B4 63°  (B = BDD, G = GPU, N = niveau d'un standard)
    const kl = sv.kind === 'db' ? 'B' : sv.kind === 'gpu' ? 'G' : (sv.level || 1) > 1 ? 'N' : '';
    const tag = kl ? ` ${kl}${(sv.level || 1) > 1 ? sv.level : ''}` : '';
    const txt = `S${i + 1}${tag} ${Math.round(t)}°`;
    ctx.font = `700 ${Math.round(k(8.5))}px ${FONT}`;
    const fs = Math.min(k(8.5), k(8.5) * k(58) / Math.max(1, ctx.measureText(txt).width));
    label(txt, X(c) + k(32), Y(SR) + k(76), tempColor(t), fs, 1, t >= CFG.heat.slow1);
  });

  // Requêtes en mouvement
  for (const q of S.inbound) if (!inFirewall(q.d)) dot(...pointAt(PATH_IN, q.d), REQ[q.type || 'web'].color);
  for (const q of S.outbound) dot(...pointAt(PATHS_OUT[q.target], q.d), REQ[q.type || 'web'].color);
  for (const b of S.bad) {                 // fichier malveillant : une requête normale, mais rouge
    if (inFirewall(b.d)) continue;
    dot(...badPos(b), C.red);
  }
  for (const T4 of S.techs || []) {                 // le technicien : aller (1 s), travail (1 s), retour (1 s)
    T4.t += dt; const ph = T4.t < 1 ? T4.t : T4.t < 2 ? 1 : Math.max(0, 3 - T4.t);
    const x = T4.x0 + (T4.x1 - T4.x0) * ph, y = T4.y0 + (T4.y1 - T4.y0) * ph, bob = Math.sin(T4.t * 18) * k(1.5);
    ctx.fillStyle = '#FFB020'; ctx.beginPath(); ctx.arc(X(x), Y(y) - k(9) + bob, k(4), 0, Math.PI * 2); ctx.fill();          // casque
    rr(X(x) - k(4), Y(y) - k(5) + bob, k(8), k(10), k(2), '#3BA0FF');                                                         // combinaison
    if (T4.t >= 1 && T4.t < 2 && (performance.now() / 120 | 0) % 2) rr(X(x) + k(5), Y(y) - k(8), k(3), k(3), k(1), '#FFFFFF', true);   // étincelle d'outil
  }
  if (S.techs) S.techs = S.techs.filter(T4 => T4.t < 3);
  for (const p of S.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.smoke) { ctx.globalAlpha = Math.max(0, p.life * 0.5); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), k(5 + (1.2 - p.life) * 10), 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; continue; }
    ctx.globalAlpha = Math.max(0, p.life * 2); rr(X(p.x) - k(2), Y(p.y) - k(2), k(4), k(4), k(1), p.color); ctx.globalAlpha = 1;
  }
  S.particles = S.particles.filter(p => p.life > 0);
  // Canicule : bords de la salle orangés
  if (S.heatwave > 0) {
    const g = ctx.createRadialGradient(r.width / 2, r.height / 2, r.width * 0.35, r.width / 2, r.height / 2, r.height * 0.75);
    g.addColorStop(0, 'rgba(255,120,30,0)'); g.addColorStop(1, `rgba(255,120,30,${0.22 + 0.06 * Math.sin(performance.now() / 400)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, r.width, r.height);
  }

  // Salle plongée dans le noir quand il n'y a plus de courant
  if (S.power.tripped || (S.power.outage > 0 && !S.power.onUps)) {
    ctx.fillStyle = 'rgba(2,3,8,0.45)'; ctx.fillRect(0, 0, r.width, r.height);
  }
  // Bandeau d'alerte en haut de la salle
  const msg = S.power.tripped && !S.power.autoClear && !S.banner ? { txt: 'DISJONCTÉ — TOUCHEZ LE TABLEAU ÉLECTRIQUE', bad: true } : S.banner;
  if (msg) {
    const bw = Math.min(r.width - 16, k(340)), bx = (r.width - bw) / 2, by = Y(4) + k(44);
    ctx.fillStyle = msg.bad ? 'rgba(60,8,16,0.92)' : 'rgba(6,40,30,0.92)';
    ctx.strokeStyle = msg.bad ? C.red : C.green; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, k(26), k(6)); ctx.fill(); ctx.stroke();
    label(T(msg.txt), r.width / 2, by + k(13.5), msg.bad ? '#FFD0D5' : '#C8FFEA', k(9));
  }

  // Popups
  for (const p of popups) { p.life -= dt; p.y -= dt * 0.8; label(p.txt, X(p.x), Y(p.y), p.bad ? C.red : C.green, k(12), Math.max(0, Math.min(1, p.life * 2))); }
  for (let i = popups.length - 1; i >= 0; i--) if (popups[i].life <= 0) popups.splice(i, 1);

  if (flash > 0) {
    flash -= dt;
    const g = ctx.createRadialGradient(r.width / 2, r.height / 2, r.width * 0.3, r.width / 2, r.height / 2, r.height * 0.7);
    g.addColorStop(0, 'rgba(255,40,60,0)'); g.addColorStop(1, `rgba(255,40,60,${flash * 1.4})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, r.width, r.height);
  }
}
let lastFont = '';
function label(t, x, y, color, size, alpha = 1, bold = true) {
  const f = `${bold ? 700 : 500} ${Math.round(size)}px ${FONT}`;
  if (f !== lastFont || ctx.font !== f) { ctx.font = f; lastFont = f; }   // changer de police coûte cher : seulement si besoin
  ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y); ctx.globalAlpha = 1;
}

// ---------- HUD ----------
const $ = id => document.getElementById(id);
const REVIEWS = {
  good: [['Site ultra rapide, rien à redire !', 'Léa'], ['Jamais eu une coupure, bravo.', 'Karim'], ['Mon shop tourne nickel.', 'Inès'], ['Le meilleur hébergeur du coin.', 'Tom'], ['Paiements instantanés, top.', 'Sarah']],
  mid:  [['Parfois un peu lent le soir…', 'Hugo'], ['Correct, sans plus.', 'Nina'], ['Quelques pages qui rament.', 'Yanis']],
  bad:  [['Mon site est encore tombé !!', 'Paul'], ['Je pars chez NimbusHost.', 'Chloé'], ['Lent, lent, lent.', 'Max'], ['Remboursez-moi.', 'Julie']],
};
let reviewIdx = 0, reviewAt = 0;
function review() {
  const set = S.rep >= 85 ? REVIEWS.good : S.rep >= 60 ? REVIEWS.mid : REVIEWS.bad;
  if (performance.now() > reviewAt) { reviewIdx = Math.floor(Math.random() * 100); reviewAt = performance.now() + 7000; }
  const [t, n] = set[reviewIdx % set.length]; return `${S.rep >= 85 ? '★★★★★' : S.rep >= 60 ? '★★★☆☆' : '★☆☆☆☆'} « ${t} » — ${n}`;
}
const DEFAULT_INFO = 'Touche un élément de la salle pour voir ce qu\'il fait.';
const fmtW = w => `${Math.round(w)} W`;
const fmtN = n => (n >= 1e9 ? (n / 1e9).toFixed(2) + 'Md' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.floor(n).toString()).replace('.', ',');

// Panneau d'info : texte + boutons d'action selon ce qui est sélectionné
let actionMap = {}, actionsKey = '';
function setInfo(text, actions = []) {
  $('info-text').textContent = T(text);
  const key = JSON.stringify(actions.map(a => [a.label, a.sub, !!a.disabled, a.tone]));
  actionMap = Object.fromEntries(actions.map((a, i) => [i, a.run]));
  if (key === actionsKey) return;
  actionsKey = key;
  $('info-actions').classList.toggle('compact', actions.length >= 3);
  $('info-actions').classList.toggle('grid4', actions.length >= 4);
  $('info-actions').innerHTML = actions.map((a, i) =>
    `<button data-i="${i}" class="${a.tone || ''}" ${a.disabled ? 'disabled' : ''}>${a.label}${a.sub ? `<small>${a.sub}</small>` : ''}</button>`).join('');
}
$('info-actions').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const run = actionMap[b.dataset.i]; if (run) run();
});

let gameSpeed = 1;                               // 0 = pause, 1, 2 ou 4
const SPEEDS = [1, 2, 4, 0];
function cycleSpeed(dir = 1) { const i = SPEEDS.indexOf(gameSpeed); gameSpeed = SPEEDS[(i + dir + SPEEDS.length) % SPEEDS.length]; S.banner = { txt: gameSpeed ? `VITESSE ×${gameSpeed}` : 'PAUSE', life: 1.5 }; }
const undoStack = []; let bigArm = null, ecoSkip = false;
let undo = null;                                 // dernier achat annulable pendant 5 s
function offerUndo(txt, refund, revert) {
  if (undo) { undoStack.push({ ...undo, until: performance.now() + 60000 }); if (undoStack.length > 10) undoStack.shift(); }
  undo = { txt, refund, revert, until: performance.now() + 5000 };
  const el = $('undo'); el.hidden = false; el.textContent = `↶ ANNULER : ${txt}`;
}
function doUndo() {
  if (!undo || performance.now() > undo.until) { undo = null; while (undoStack.length && !undo) { const u = undoStack.pop(); if (performance.now() <= u.until) undo = u; } }
  if (!undo) return;
  try { undo.revert(); } catch {}
  S.money += undo.refund; S.banner = { txt: `ANNULÉ : ${undo.txt.toUpperCase()} (+${fmtN(undo.refund)} $)`, life: 2 }; undo = null; $('undo').hidden = true; S.selected = null; save();
}
function buy(price) {
  if (price >= 1e6 && price > S.money * 0.5 && S.money >= price && !catchup && OPTS.confirm !== false) { const now = performance.now();
    if (!(bigArm && bigArm.p === price && now < bigArm.t)) { bigArm = { p: price, t: now + 3000 }; S.banner = { txt: `GROS ACHAT (${fmtN(price)} $) : TOUCHE ENCORE POUR CONFIRMER`, life: 2.5 }; return false; } bigArm = null; }
  if (S.money < price) { S.banner = { txt: `IL FAUT ${fmtN(price)} $`, life: 1.5, bad: true }; return false; }
  S.money -= price; sfx('buy'); return true;
}
function sell(list, item, price) {
  list.splice(list.indexOf(item), 1);
  const back = Math.round(price * sellRatio()); S.money += back;
  popups.push({ x: item.c + 0.5, y: item.r, txt: `+${back} $`, life: 1 });
  S.selected = null;
}

function slotPrice(i, kind) { return Math.round((Math.round(CFG.slotPrices[i] * KINDS[kind].mult) || (kind === 'std' ? 0 : Math.round(300 * KINDS[kind].mult))) * (kind === 'gpu' ? gpuMarket() : 1) * (S && S.shortage > S.t ? 1.5 : 1)); }
const convertCost = (i, k) => Math.max(150, Math.round(slotPrice(i, k) * 0.3));
const serverValue = (i, sv) => Math.round(slotPrice(i, sv.kind || 'std') * sellRatio());
const MOVABLE = ['fan', 'ups', 'ac', 'solar', 'cache', 'switch', 'storage', 'backup', 'genset'];
// priorité solaire : le courant du soleil est utilisé en premier, le réseau (et la facture) ne paie que le reste
// priorité réseau : tout est facturé, mais le soleil recharge les onduleurs 2× plus vite (secours pour les coupures)
const solarToggle = () => S.power.solarFirst !== false
  ? { label: 'PRIO. RÉSEAU', tone: 'ghost', run: () => { S.power.solarFirst = false; save(); } }
  : { label: 'PRIO. SOLAIRE', run: () => { S.power.solarFirst = true; save(); } };
function infoFor(sel) {
  if (S.moving) return [`DÉPLACEMENT\nTouche une case vide du sol\npour y poser l'équipement.`, [{ label: 'ANNULER', tone: 'ghost', run: () => { S.moving = null; } }]];
  const P = S.power;
  if (S.slotSel != null) {
    const i = S.slotSel, c = SLOTS[i].c, r = SLOTS[i].r;
    const kinds = Object.keys(KINDS).filter(k => (kindOpen(k) || (S.challenge === 'gpu' && k === 'gpu')) && (S.challenge !== 'gpu' || k !== 'std'));
    return [`EMPLACEMENT ${i + 1} — quel serveur ?\nStandard : tout sauf BDD\n${kinds.includes('gpu') ? 'BDD : bases de données · GPU : ×2 images/vidéo' : kinds.includes('db') ? 'BDD : bases de données + pages web' : 'D\'autres types arriveront avec tes clients'}`,
      [...kinds.map(k => ({ label: KINDS[k].name.toUpperCase(), sub: `${fmtN(slotPrice(i, k))} $`, disabled: S.money < slotPrice(i, k), run: () => {
        const p = slotPrice(i, k); if (!buy(p)) return;
        S.servers[i] = Object.assign(newServer(), { kind: k }); S.slotSel = null; S.selected = i;
        popups.push({ x: c + 0.5, y: r - 0.1, txt: `-${fmtN(p)} $`, life: 1, bad: true }); save();
        offerUndo(`serveur ${KINDS[k].name}`, p, () => { const sv = S.servers[i]; if (sv) { [...sv.cores, ...sv.queue].forEach(q => S.lbBuffer.push(q)); S.servers[i] = null; } });
      } })),
      i > 0 ? { label: 'RECOND.', sub: `${fmtN(Math.round(slotPrice(i, 'std') * 0.5))} $`, tone: 'ghost', disabled: S.money < Math.round(slotPrice(i, 'std') * 0.5), run: () => {   // standard reconditionné : moitié prix, s'use 2× plus vite
        const p = Math.round(slotPrice(i, 'std') * 0.5); if (!buy(p)) return;
        S.servers[i] = Object.assign(newServer(), { kind: 'std', refurb: true }); S.slotSel = null; S.selected = i; save();
      } } : null].filter(Boolean)];
  }
  if (sel === 'panel') {
    const supply = supplyNow();
    const state = P.tripped && P.autoClear ? 'COUPURE' : P.tripped ? 'DISJONCTÉ' : P.outage > 0 ? 'COUPURE' : P.overload > 0 ? 'SURCHARGE !' : 'OK';
    const acts = [];
    if (P.tripped && !P.autoClear) acts.push({ label: 'RÉARMER', tone: 'danger', run: rearm });
    if (P.upgrades < (S.challenge === 'power' ? 3 : CFG.power.maxUpgrades)) acts.push({ label: `+${CFG.power.upgrade} W`, sub: `${fmtN(subPrice())} $`,
      disabled: S.money < subPrice(), run: () => { if (buy(subPrice())) { P.upgrades++; P.cap += CFG.power.upgrade; save(); } } });
    if (S.solars.length) acts.push(solarToggle());
    return [`TABLEAU — ${state}\n${fmtW(P.demand)} / ${fmtW(supply)}${S.solars.length ? ` (dont ${fmtW(solarW())} solaire)` : ''}${annexW() ? ` (dont ${fmtW(annexW())} annexes)` : ''}\nAbonnement ${P.upgrades}/${CFG.power.maxUpgrades}${offPeak() ? ' · HEURES CREUSES (−50 %)' : ''}`, acts];
  }
  if (sel === 'dc') {
    if (!S.dc) {
      const blocked = occupied(dcSite.c, dcSite.r) || occupied(dcSite.c + 1, dcSite.r);
      return [`DATACENTER — à construire\nUn 2e site qui prend le trafic\nquand ton load balancer déborde.${blocked ? '\nLibère les 2 cases d\'abord !' : ''}`,
        [{ label: 'CONSTRUIRE', sub: `${fmtN(CFG.dc.price)} $`, disabled: blocked || S.money < CFG.dc.price, run: () => { if (!blocked && buy(CFG.dc.price)) { S.dc = { racks: 1, tokens: 0, served: 0 }; S.banner = { txt: 'DATACENTER EN LIGNE : IL PREND LE TRAFIC EN TROP', life: 3.5 }; sfx('goal'); save(); } } }]];
    }
    const D = S.dc;
    return [`DATACENTER — ${D.racks}/${CFG.dc.maxRacks} baies · ${dcRate()} req/s\nPrend le trafic quand le load balancer\nest à moitié plein · servies : ${fmtN(D.served || 0)}`,
      [D.racks < CFG.dc.maxRacks ? { label: '+1 BAIE', sub: `${fmtN(rackPrice())} $`, disabled: S.money < rackPrice(), run: () => { if (buy(rackPrice())) { D.racks++; save(); } } } : null,
       (D.regions || 0) < 2 ? { label: `+ ${['USA', 'ASIE'][D.regions || 0]}`, sub: `${fmtN(regionPrice())} $`, disabled: S.money < regionPrice(), run: () => { if (buy(regionPrice())) { D.regions = (D.regions || 0) + 1; S.banner = { txt: `CLOUD MONDIAL : RÉGION ${['USA', 'ASIE'][D.regions - 1]} EN LIGNE (+60 % DE DÉBIT)`, life: 3.5 }; sfx('goal'); save(); } } } : null].filter(Boolean)];
  }
  if (sel === 'firewall') {
    const F = CFG.firewall, lv = S.firewall;
    if (!lv) return [`PARE-FEU — pas installé\nSans lui, chaque attaque DDoS\nfait perdre des requêtes.`,
      [{ label: 'INSTALLER', sub: `${F.price} $`, disabled: S.money < F.price, run: () => { if (buy(F.price)) { S.firewall = 1; popups.push({ x: firewall.c + 1, y: firewall.r - 0.1, txt: `-${F.price} $`, life: 1, bad: true }); } } }]];
    return [`PARE-FEU niv. ${lv} — bloque ${Math.round(F.block[lv] * 100)} %\nAttaques bloquées : ${S.stats.ddosBlocked}\nConso ${fmtW(F.power)}`,
      lv < 2 ? [{ label: 'NIVEAU 2', sub: `${F.upgradePrice} $`, disabled: S.money < F.upgradePrice, run: () => { if (buy(F.upgradePrice)) S.firewall = 2; } }] : []];
  }
  if (sel === 'lb') return [`RÉPARTITEUR — ${MODES[S.mode].name}\nFile ${S.lbBuffer.length}/${lbBufferN()} · ${Math.min(lbRateN(), netCap())} envois/s${netCap() < lbRateN() ? ' (limité par le réseau)' : ''}\n${lvl('lb2') ? `Dédié : ${S.lb2Type ? REQ[S.lb2Type].name : 'aucun'}` : fmtW(CFG.power.lb)}`,
    [{ label: 'MODE', sub: MODES[(S.mode + 1) % MODES.length].id === 'rr' ? 'tour/tour' : 'moins chargé', run: () => { S.mode = (S.mode + 1) % MODES.length; } },
     lvl('lb2') ? { label: 'DÉDIÉ', sub: S.lb2Type ? REQ[S.lb2Type].name.slice(0, 8) : 'aucun', run: () => { const ts = [null, ...REQ_KEYS.filter(typeUnlocked)]; S.lb2Type = ts[(ts.indexOf(S.lb2Type || null) + 1) % ts.length]; } } : null].filter(Boolean)];
  if (typeof sel === 'number' && S.servers[sel]) {
    const sv = S.servers[sel], t = tempAt(SLOTS[sel].c, SLOTS[sel].r), f = speedFactor(t);
    const state = sv.broken ? 'EN PANNE' : sv.off ? 'ÉTEINT' : P.tripped ? 'HORS TENSION' : sv.crashed > 0 ? `ARRÊT D'URGENCE (${Math.ceil(sv.crashed)} s)` : sv.throttled ? 'BRIDÉ : trop chaud, il refroidit' : f < 1 ? `RALENTI ×${f}` : 'OK';
    const wr = Math.round(sv.wear || 0), rc = repairCost(sv, sel);
    const fix = sv.broken || wr >= 20 ? { label: sv.broken ? 'RÉPARER' : 'ENTRETIEN', sub: `${fmtN(rc)} $`, tone: sv.broken || wr >= CFG.wear.warn ? 'danger' : '', disabled: S.money < rc, run: () => { repair(sv, sel); save(); } } : null;
    if (S.srvMore === sel) {                 // 2e page : changer de type / vendre
      const kinds = Object.keys(KINDS).filter(k => k !== (sv.kind || 'std') && kindOpen(k));
      const acts = kinds.map(k => ({ label: `→ ${KINDS[k].name.toUpperCase()}`, sub: `${fmtN(convertCost(sel, k))} $`, disabled: S.money < convertCost(sel, k), run: () => {
        if (!buy(convertCost(sel, k))) return;
        sv.kind = k; const ok = q => kindOf(sv).accepts(q.type || 'web');
        sv.queue = sv.queue.filter(q => ok(q) || (loseRequest(SLOTS[sel].c + 0.5, SLOTS[sel].r, q), false));
        popups.push({ x: SLOTS[sel].c + 0.5, y: SLOTS[sel].r - 0.1, txt: KINDS[k].name.toUpperCase(), life: 1.2 }); S.srvMore = null; save(); } }));
      if (!sv.liquid) acts.push({ label: 'WATERCOOL.', sub: `${fmtN(CFG.liquidPrice)} $`, disabled: S.money < CFG.liquidPrice, run: () => { if (buy(CFG.liquidPrice)) { sv.liquid = true; S.srvMore = null; save(); } } });
      if (srvCount() > 1) acts.push({ label: 'VENDRE', sub: `+${fmtN(serverValue(sel, sv))} $`, tone: 'danger', run: () => {
        [...sv.cores, ...sv.queue].forEach(q => loseRequest(SLOTS[sel].c + 0.5, SLOTS[sel].r, q));
        S.outbound = S.outbound.filter(q => q.target !== sel || (loseRequest(SLOTS[sel].c + 0.5, SLOTS[sel].r, q), false));
        S.money += serverValue(sel, sv); S.servers[sel] = null; S.selected = null; S.srvMore = null; save(); } });
      acts.push({ label: 'RETOUR', tone: 'ghost', run: () => { S.srvMore = null; } });
      return [`SRV ${sel + 1} — type, watercooling ou vente${sv.liquid ? ' (watercoolé)' : ''}\nLe niveau et l'usure sont gardés.\nVendre rend ${Math.round(sellRatio() * 100)} % du prix de l'emplacement.`, acts];
    }
    return [`SRV ${sel + 1} ${kindOf(sv).name} niv. ${sv.level || 1} — ${Math.round(t)} °C\n${state} · usure ${wr} %${sv.broken ? ` · ${lvl('tech') ? 'technicien' : 'support'} dans ${Math.max(0, Math.ceil((lvl('tech') ? CFG.wear.techDelay : CFG.wear.support) - (sv.brokenFor || 0)))} s` : ''}\nFile ${sv.queue.length}/${queueN()} · ${fmtW(serverWatts(sv))} · +${fmtN(sv.earned || 0)} $`,
      [fix, (sv.level || 1) < CFG.serverLevel.max ? { label: `NIVEAU ${(sv.level || 1) + 1}`, sub: `${fmtN(levelCost(sv))} $`, disabled: S.money < levelCost(sv),
         run: () => { const p = levelCost(sv); if (buy(p)) { sv.level = (sv.level || 1) + 1; popups.push({ x: SLOTS[sel].c + 0.5, y: SLOTS[sel].r - 0.1, txt: `NIVEAU ${sv.level} !`, life: 1.2 }); save(); } } } : null,
       { label: sv.off ? 'ALLUMER' : 'ÉTEINDRE', tone: sv.off ? '' : 'ghost', run: () => {
        if (!sv.off) { [...sv.cores, ...sv.queue].forEach(q => loseRequest(SLOTS[sel].c + 0.5, SLOTS[sel].r, q)); sv.cores = []; sv.queue = []; }
        sv.off = !sv.off; } },
       { label: '⋯', tone: 'ghost', run: () => { S.srvMore = sel; } }].filter(Boolean)];
  }
  if (sel && sel.kind === 'fan' && sel.blocked) return [`VENTILATEUR BOUCHÉ !\nIl ne refroidit plus.\nTouche-le pour le nettoyer.`,
    [{ label: 'NETTOYER', tone: 'danger', run: () => cleanFan(sel) }]];
  if (sel && sel.kind === 'fan') return [`VENTILATEUR — vitesse ${sel.speed}/3${lvl('autofan') ? (sel.manual ? ' (manuel)' : ' (AUTO)') : ''}\n${sel.filter ? 'Filtre : protégé de la poussière' : 'Sans filtre : peut se boucher'}\nConso ${fmtW(CFG.power.fan[sel.speed])} · touche = vitesse`,
    [lvl('autofan') && sel.manual ? { label: 'AUTO', run: () => { sel.manual = false; } } : null, sel.filter ? null : { label: 'FILTRE', sub: `${CFG.fan.filterPrice} $`, disabled: S.money < CFG.fan.filterPrice, run: () => { if (buy(CFG.fan.filterPrice)) { sel.filter = true; popups.push({ x: sel.c + 0.5, y: sel.r - 0.1, txt: `-${CFG.fan.filterPrice} $`, life: 1, bad: true }); } } },
     { label: 'VENDRE', sub: `+${Math.round((sel.paid || CFG.fan.price) * sellRatio())} $`, tone: 'ghost', run: () => sell(S.fans, sel, sel.paid || CFG.fan.price) }].filter(Boolean)];
  if (sel && sel.kind === 'ac') return [`CLIMATISEUR — ${sel.on ? (sel.warm >= CFG.ac.warmup ? 'EN MARCHE' : 'DÉMARRAGE…') : 'ÉTEINT'}\nRefroidit 3 rangées entières\nConso ${fmtW(sel.on ? CFG.ac.power : 0)}`,
    [{ label: sel.on ? 'ÉTEINDRE' : 'ALLUMER', tone: sel.on ? 'ghost' : '', run: () => { sel.on = !sel.on; } },
     { label: 'VENDRE', sub: `+${fmtN(sel.paid * sellRatio())} $`, tone: 'ghost', run: () => sell(S.acs, sel, sel.paid) }]];
  if (sel && sel.kind === 'solar') return [`PANNEAU SOLAIRE — ${S.power.solarFirst !== false ? 'priorité SOLAIRE' : 'priorité RÉSEAU'}\nProduit ${fmtW(CFG.solar.watts * sunFactor())} en ce moment\n${S.power.solarFirst !== false ? `Facture économisée : ${fmtN(S.stats.solarSaved || 0)} $` : 'Recharge les onduleurs 2× plus vite'}`,
    [solarToggle(), { label: 'VENDRE', sub: `+${fmtN(sel.paid * sellRatio())} $`, tone: 'ghost', run: () => sell(S.solars, sel, sel.paid) }]];
  if (sel && GEAR[sel.kind]) {
    const G = GEAR[sel.kind], acts = [];
    let txt = `${G.name.toUpperCase()}\n${G.desc}`;
    if (sel.kind === 'switch') txt = `SWITCH RÉSEAU — débit total ${netCap()} req/s\nLe load balancer envoie au plus\n${Math.min(lbRateN(), netCap())} req/s vers les serveurs`;
    if (sel.kind === 'storage') txt = `STOCKAGE — ${fmtN(storageNeed())} / ${fmtN(storageCap())} Go\n${storageFull() ? 'PLEIN : les BDD rapportent 2× moins !' : 'Assez de place pour tes clients'}\nAjoute des baies quand tes clients grandissent`;
    if (sel.kind === 'genset') { txt = `GROUPE ÉLECTROGÈNE — carburant ${Math.round(sel.fuel || 0)} %\n${S.power.outage > 0 && sel.fuel > 0 ? 'EN MARCHE : +1 500 W' : 'Démarre tout seul en cas de coupure'}\n100 % = 100 s de courant`;
      if ((sel.fuel || 0) < 100) acts.push({ label: 'PLEIN', sub: '200 $', disabled: S.money < 200, run: () => { if (buy(200)) sel.fuel = 100; } }); }
    if (sel.kind === 'subpanel') txt = `TABLEAU ANNEXE — +3 000 W\nTotal disponible : ${fmtW(supplyNow())}\n(coupé lui aussi pendant une coupure de courant)`;
    if (sel.kind === 'backup') txt = `SAUVEGARDE — ${fmtN(S.stats.saved || 0)} requêtes sauvées\nQuand un serveur plante ou tombe en panne,\nses requêtes repartent au load balancer`;
    acts.push({ label: 'VENDRE', sub: `+${fmtN(sel.paid * sellRatio())} $`, tone: 'ghost', run: () => sell(S.gear, sel, sel.paid) });
    return [txt, acts];
  }
  if (sel && sel.kind === 'cache') return [`CACHE — sert ${Math.round(Math.min(CFG.cache.max, CFG.cache.hit * S.caches.length) * 100)} % des pages web\nsans passer par les serveurs\nRéponses servies : ${fmtN(S.stats.cacheHits || 0)}`,
    [{ label: 'VENDRE', sub: `+${fmtN(sel.paid * sellRatio())} $`, tone: 'ghost', run: () => sell(S.caches, sel, sel.paid) }]];
  if (sel && sel.kind === 'ups') {
    const pct = Math.round(sel.charge / CFG.power.ups.capacity * 100);
    return [`ONDULEUR — ${pct} %\n${P.onUps ? 'EN DÉCHARGE' : pct < 100 ? 'En recharge' : 'Plein'}\nSecours si surcharge/coupure`,
      [{ label: 'VENDRE', sub: `+${Math.round((sel.paid || CFG.power.ups.price) * sellRatio())} $`, tone: 'ghost', run: () => sell(S.upses, sel, sel.paid || CFG.power.ups.price) }]];
  }
  return [`${DEFAULT_INFO.split('\n')[0]}\n${review()}`, []];
}

function updateHud() {
  const hd = hourOfDay(), h = Math.floor(hd), m = Math.floor((hd % 1) * 60);
  $('hud-time').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  $('hud-val').textContent = `${RANKS[S.rank || 0].name.toUpperCase()}`;
  $('hud-phase').textContent = `${({ soleil: '☀', nuages: '⛅', pluie: '🌧' })[weather()]} JOUR ${dayNumber()}${gameSpeed === 0 ? ' · ⏸' : gameSpeed > 1 ? ` · ×${gameSpeed}` : ''}`;
  $('hud-rep').textContent = fmtN(S.users);
  $('hud-sat').textContent = `${Math.round(S.rep)} %`;
  $('hud-sat').style.color = S.rep < 50 ? '#FF5050' : S.rep < 75 ? '#FFB020' : '#00FFAA';
  if (menuOpen) renderMenu();
  if (S.build && !$('build').classList.contains('hidden')) renderBuild();
  const canBuy = (nextStage() && S.money >= nextStage().price) || UPGRADES.some(u => lvl(u.id) < u.max && S.money >= upgCost(u));
  $('btn-menu').classList.toggle('badge', canBuy || S.newAch || contracts().some(K => K.state === 'offer') || (S.investor && S.investor.state === 'offer'));
  $('hud-money').textContent = `${S.money < 0 ? '−' : ''}${fmtN(Math.abs(S.money))} $`;
  $('hud-money').style.color = S.money < 0 ? '#FF4D4D' : '';
  const a = S.arrivedWindow.length / 3, p = S.processedWindow.length / 3;
  $('g-flux').style.width = `${a ? Math.min(100, (p / a) * 100) : 100}%`;
  $('g-flux').style.background = a && p / a < 0.8 ? '#FFB020' : '#00DCFF';
  $('g-flux-txt').textContent = `${p.toFixed(1)}/${a.toFixed(1)} req/s`;
  const temps = S.servers.map((sv, i) => sv ? tempAt(SLOTS[i].c, SLOTS[i].r) : CFG.heat.ambient);
  const tmax = Math.max(...temps);
  $('g-heat').style.width = `${Math.max(2, Math.min(100, (tmax - CFG.heat.ambient) / (CFG.heat.crash - CFG.heat.ambient) * 100))}%`;
  $('g-heat').style.background = heatRGBA(tmax, 1);
  $('g-heat-txt').textContent = `${Math.round(tmax)} °C max`;
  const P = S.power, sup = supplyNow(), ratio = sup ? P.demand / sup : 2;
  $('g-power').style.width = `${Math.max(2, Math.min(100, ratio * 100))}%`;
  $('g-power').style.background = P.tripped || ratio > 1 ? '#FF4D4D' : ratio > 0.85 ? '#FFB020' : '#00FFAA';
  $('g-power-txt').textContent = P.tripped && P.autoClear ? 'COUPURE' : P.tripped ? 'DISJONCTÉ' : P.outage > 0 ? (P.onUps ? 'ONDULEUR' : 'COUPURE') : `${Math.round(P.demand)}/${sup} W`;

  $('btn-world').hidden = (S.rank || 0) < 1;
  if (worldOpen) { if (performance.now() - wRendered > 1000) renderWorld(); }   // texte rafraîchi 1×/s : les boutons restent faciles à toucher
  const [text, actions] = infoFor(S.selected);
  const eq = S.selected;
  if (!S.moving && eq && typeof eq === 'object' && MOVABLE.includes(eq.kind) && !(eq.kind === 'fan' && eq.blocked))
    actions.splice(Math.max(0, actions.length - 1), 0, { label: 'DÉPLACER', tone: 'ghost', run: () => { S.moving = eq; } });
  setInfo(text, actions);
}

// ---------- Entrées ----------
canvas.addEventListener('pointerdown', e => {
  if (!S.running || e.button > 0) return;
  const rc = canvas.getBoundingClientRect();
  const px = e.clientX - rc.left, py = e.clientY - rc.top;
  const c = Math.floor((px - offX) / cell), r = Math.floor((py - offY) / cell);
  if (S.srvMore != null && S.selected !== S.srvMore) S.srvMore = null;
  if (S.moving) {                                   // on pose l'équipement déplacé
    const m = S.moving; S.moving = null;
    if (c >= 0 && r >= 0 && c < COLS() && r < ROWS() && !isReserved(c, r) && !occupied(c, r)) {
      m.c = c; m.r = r; S.selected = m; burst(c + 0.5, r + 0.5, C.cyan); save();
    }
    return;
  }
  S.build = null; S.slotSel = null; S.srvMore = null;
  if (c < 0 || r < 0 || c >= COLS() || r >= ROWS()) { S.selected = null; return; }
  if (r === panel.r && c >= panel.c && c < panel.c + panel.w) { S.selected = 'panel'; return; }
  if (r === firewall.r && c >= firewall.c && c < firewall.c + firewall.w) { S.selected = 'firewall'; return; }
  if (S.dc && r === dcSite.r && c >= dcSite.c && c < dcSite.c + dcSite.w && !occupied(c, r)) { S.selected = 'dc'; return; }
  if (r === lb.r && c >= lb.c && c < lb.c + lb.w) {
    if (S.selected === 'lb') S.mode = (S.mode + 1) % MODES.length;
    S.selected = 'lb'; return;
  }
  const i = SLOTS.findIndex(sl => sl.c === c && sl.r === r && slotOpen(SLOTS.indexOf(sl)));
  if (i >= 0) {
    if (!S.servers[i]) { S.selected = null; S.slotSel = i; return; }   // choix du type de serveur dans le panneau
    if (S.servers[i].bug > 0) { S.servers[i].bug = 0; S.stats.bugsFixed = (S.stats.bugsFixed || 0) + 1; popups.push({ x: c + 0.5, y: r - 0.1, txt: 'BUG CORRIGÉ !', life: 1.2 }); burst(c + 0.5, r + 0.5, C.cyan); }
    S.selected = i; return;
  }
  const f = fanAt(c, r);
  if (f) {
    if (f.blocked) { S.selected = f; cleanFan(f); return; }      // un tap suffit à nettoyer
    if (S.selected === f) { f.speed = (f.speed + 1) % 4; if (lvl('autofan')) f.manual = true; } S.selected = f; return;
  }
  const u = upsAt(c, r);
  if (u) { S.selected = u; return; }
  const eq = equipAt(c, r);
  if (eq) { S.selected = eq; return; }
  if (!isReserved(c, r)) { S.selected = null; S.build = { c, r }; openBuild(); return; }
  S.selected = null;
});
function celebrate(title, sub) {                  // confettis plein écran pendant 4 s
  const cv = document.createElement('canvas'); cv.id = 'confetti'; document.body.appendChild(cv);
  const g = cv.getContext('2d'), W = cv.width = innerWidth, H = cv.height = innerHeight, cols = ['#00DCFF', '#00FFAA', '#FFB020', '#FF5CC8', '#A07CFF'];
  const P = Array.from({ length: 160 }, () => ({ x: Math.random() * W, y: -Math.random() * H * 0.5, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, r: Math.random() * 6, s: 4 + Math.random() * 6, c: cols[Math.floor(Math.random() * 5)] }));
  const t0 = performance.now();
  (function fr(now) {
    const e = (now - t0) / 1000; g.clearRect(0, 0, W, H);
    g.globalAlpha = Math.min(1, 4 - e); g.fillStyle = 'rgba(5,7,15,.55)'; g.fillRect(0, H * 0.36, W, H * 0.2);
    g.textAlign = 'center'; g.fillStyle = '#FFB020'; g.font = `800 ${Math.round(Math.min(W / 12, 46))}px ${FONT}`; g.fillText(title, W / 2, H * 0.45);
    g.fillStyle = '#E6F4FF'; g.font = `600 ${Math.round(Math.min(W / 26, 20))}px ${FONT}`; g.fillText(sub, W / 2, H * 0.51);
    for (const p of P) { p.x += p.vx; p.y += p.vy; p.r += 0.1; g.fillStyle = p.c; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }
    if (e < 4) requestAnimationFrame(fr); else cv.remove();
  })(t0);
}
function techWalk(c, r) {                         // petit technicien qui va jusqu'à la panne
  if (catchup) return; (S.techs = S.techs || []).push({ x0: lb.c + 1, y0: lb.r + 1, x1: c + 0.5, y1: r + 0.5, t: 0 });
}
function cleanFan(f) {
  f.blocked = false; burst(f.c + 0.5, f.r + 0.5, '#99A1AD');
  popups.push({ x: f.c + 0.5, y: f.r - 0.1, txt: 'PROPRE !', life: 1 });
}
$('btn-thermal').addEventListener('click', () => { S.thermal = !S.thermal; $('btn-thermal').classList.toggle('on', S.thermal); });

// ---------- Panneau de construction (case vide du sol) ----------
const BUILD = [
  { id: 'fan',   name: 'Ventilateur',     desc: 'Refroidit la zone 3×3 autour de lui. 3 vitesses.',            price: () => fanPrice(),   users: 0 },
  { id: 'ups',   name: 'Onduleur',        desc: 'Batterie de secours pendant les coupures et surcharges.',     price: () => upsPrice(),   users: 0 },
  { id: 'solar', name: 'Panneau solaire', desc: `Jusqu'à ${CFG.solar.watts} W gratuits le jour (0 la nuit).`,    price: () => solarPrice(), users: CFG.solar.users },
  { id: 'ac',    name: 'Climatiseur',     desc: `Refroidit 3 rangées entières. Consomme ${CFG.ac.power} W.`,       price: () => acPrice(),    users: CFG.ac.users },
  ...Object.entries(GEAR).map(([id, G]) => ({ id, name: G.name, desc: G.desc, price: () => gearPrice(id), users: G.users })),
  { id: 'cache', name: 'Cache',           desc: 'Répond seul à une partie des pages web (+25 % chacun).',     price: () => cachePrice(), users: CFG.cache.users },
];
function openBuild() { $('build').classList.remove('hidden'); renderBuild(); }
function closeBuild() { $('build').classList.add('hidden'); S.build = null; }
function renderBuild() {
  if (!S.build) return;
  $('build-title').textContent = `INSTALLER ICI`;
  const html = BUILD.filter(b => !(S.challenge === 'noac' && b.id === 'ac') && !(S.challenge === 'power' && b.id === 'subpanel')).map(b => {
    const locked = S.stats.maxUsers < b.users, p = b.price();
    return `<div class="upg"><div class="upg-txt"><b>${b.name}</b><small>${locked ? `Débloqué à ${fmtN(b.users)} clients` : b.desc}</small></div>` +
      `<button data-build="${b.id}" ${locked || S.money < p ? 'disabled' : ''}>${locked ? '🔒' : fmtN(p) + ' $'}</button></div>`;
  }).join('');
  const body = $('build-body'); if (body.dataset.html !== html) { body.innerHTML = html; body.dataset.html = html; }
}
$('build-close').addEventListener('click', closeBuild);
$('build-body').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled || !S.build) return;
  const { c, r } = S.build, item = BUILD.find(x => x.id === b.dataset.build), p = item.price();
  if (occupied(c, r) || !buy(p)) return;
  let o;
  if (item.id === 'fan') { o = { kind: 'fan', c, r, speed: 2, angle: 0, paid: p }; S.fans.push(o); }
  if (item.id === 'ups') { o = { kind: 'ups', c, r, charge: CFG.power.ups.capacity, paid: p }; S.upses.push(o); }
  if (item.id === 'solar') { o = { kind: 'solar', c, r, paid: p }; S.solars.push(o); }
  if (item.id === 'ac') { o = { kind: 'ac', c, r, on: true, warm: 0, paid: p }; S.acs.push(o); }
  if (item.id === 'cache') { o = { kind: 'cache', c, r, paid: p }; S.caches.push(o); }
  if (GEAR[item.id]) { o = { kind: item.id, c, r, paid: p, fuel: 100 }; (S.gear = S.gear || []).push(o); }
  popups.push({ x: c + 0.5, y: r - 0.1, txt: `-${fmtN(p)} $`, life: 1, bad: true });
  closeBuild(); S.selected = o; save();
  const list = { fan: S.fans, ups: S.upses, solar: S.solars, ac: S.acs, cache: S.caches }[o.kind] || S.gear;
  offerUndo(item.name, p, () => { const ix = list.indexOf(o); if (ix >= 0) list.splice(ix, 1); });
});

// ---------- Menu : améliorations, statistiques, options ----------
let exportCode = '', importArmed = 0, importRaw = '', mergeArmed = 0, runArmed = null, layoutCode = '';
let menuOpen = false, menuTab = 'upg', resetArmed = 0, ipoArmed = 0;
function renderMenu() {
  document.querySelectorAll('#menu-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === menuTab));
  let html = '';
  if (menuTab === 'upg') {
    const worn = S.servers.map((sv, i) => sv && !sv.broken && (sv.wear || 0) >= 30 ? i : -1).filter(i => i >= 0);
    const wornCost = worn.reduce((a, i) => a + repairCost(S.servers[i], i), 0);
    const loanAmt = Math.max(1000, Math.round(incomePerHour() * 0.5 / 100) * 100);
    const eco = `<div class="goal eco"><div class="goal-top"><b>Banque, assurance et tarifs</b><span></span></div>` +
      (S.loan ? `<small>Prêt en cours : reste ${fmtN(S.loan.left)} $ à rembourser (automatique).</small>` : `<div class="perk"><div><b>Prêt</b><small>Reçois ${fmtN(loanAmt)} $ tout de suite, rembourse 120 % en 30 min (prélevé tout seul).</small></div><button data-loan="1">EMPRUNTER</button></div>`) +
      `<div class="perk"><div><b>Assurance ${S.insured ? '(active)' : ''}</b><small>Entretiens et réparations gratuits contre ${fmtN(insPremium())} $ par minute de jeu.</small></div><button data-ins="1">${S.insured ? 'RÉSILIER' : 'SOUSCRIRE'}</button></div>` +
      `<div class="perk"><div><b>Tarif : ×${(S.tarif || 1).toFixed(2).replace('.', ',')}</b><small>Plus cher = chaque requête rapporte plus, mais moins de nouveaux clients.</small></div><button data-tarif="1">CHANGER</button></div>` +
      `<div class="perk"><div><b>Marketing ciblé : ${S.focus ? REQ[S.focus].name : 'aucun'}</b><small>Le type choisi arrive 2,5× plus souvent.</small></div><button data-focus="1">CHANGER</button></div></div>`;
    const rd = `<div class="goal rdbox"><div class="goal-top"><b>Recherche (R&D)</b><span>${S.rd || 0} point(s)</span></div><small>+1 point toutes les 5 min de jeu. Valable pour la partie en cours.</small>` +
      RESEARCH.map(x => { const own = hasRes(x.id), lock = (S.rank || 0) < (x.rank || 0); return `<div class="perk${own ? ' own' : ''}"><div><b>${x.name}</b><small>${x.txt}</small></div>${own ? '<span>✓</span>' : `<button data-res="${x.id}" ${lock || (S.rd || 0) < x.cost ? 'disabled' : ''}>${lock ? '🔒 ' + RANKS[x.rank].name : x.cost + ' pt'}</button>`}</div>`; }).join('') + `</div>`;
    html = roomTools() + (worn.length ? `<div class="upg maint"><div class="upg-txt"><b>Tout entretenir</b><small>${worn.length} serveur(s) usé(s) à plus de 30 % — remis à neuf d'un coup.</small></div><button data-maint="1" ${S.money < wornCost ? 'disabled' : ''}>${fmtN(wornCost)} $</button></div>` : '') + (!nextStage() ? '' : `<div class="upg room"><div class="upg-txt"><b>Agrandir la salle : ${nextStage().name}</b><small>Étape ${stage() + 2} sur ${STAGES.length} : ta salle passe à ${nextStage().srv} emplacements de serveur${nextStage().cols > COLS() ? ' et s\'élargit' : ''}${nextStage().rows > ROWS() ? ' et s\'allonge' : ''}.</small></div>` +
      `<button data-room="1" ${S.money < nextStage().price ? 'disabled' : ''}>${fmtN(nextStage().price)} $</button></div>`) + UPGRADES.map(u => {
      const l = lvl(u.id), max = l >= u.max, cost = upgCost(u), lock = !upgOpen(u);
      return `<div class="upg"><div class="upg-txt"><b>${u.name}</b> <span class="lv">niv. ${l}/${u.max}</span><small>${u.desc}</small></div>` +
        `<button data-upg="${u.id}" ${max || lock || S.money < cost ? 'disabled' : ''}>${max ? 'MAX' : lock ? `🔒 ${RANKS[u.rank].name}` : fmtN(cost) + ' $'}</button></div>`;
    }).join('') + rd + eco;
  } else if (menuTab === 'goals') {
    const open = GOALS.filter(g => !S.goalsDone.includes(g.id)).slice(0, 4);
    const shop = (S.rank || 0) >= 1 || META.points > 0 || META.perks.length ? `<div class="goal shop"><div class="goal-top"><b>Boutique de bonus</b><span>${META.points} point(s)</span></div><small>Chaque nouveau rang d'entreprise donne 1 point (et chaque défi réussi 3). Un bonus acheté s'applique tout de suite, et aussi à tes prochaines parties.</small>` +
      PERKS.map(pk => { const own = hasPerk(pk.id); return `<div class="perk${own ? ' own' : ''}"><div><b>${pk.name}</b><small>${pk.txt}</small></div>${own ? '<span>✓</span>' : `<button data-perk="${pk.id}" ${META.points < pk.cost ? 'disabled' : ''}>${pk.cost} pt</button>`}</div>`; }).join('') + `</div>` : '';
    const dl = S.daily ? S.daily.list : [];
    const now = new Date(), mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), left = Math.max(0, mid - now) / 1000;
    const daily = `<div class="goal daily"><div class="goal-top"><b>Missions du jour</b><span>${dl.filter(m => m.done).length}/${dl.length} · nouvelles dans ${fmtDur(left)}</span></div>` +
      dl.map(m => { const M = MISSIONS.find(x => x.id === m.id), v = Math.min(m.goal, missionVal(m));
        return `<div class="mission${m.done ? ' done' : ''}"><div class="goal-top"><small>${m.done ? '✓ ' : ''}${M.txt(m.goal)}</small><span>+${fmtN(m.reward)} $</span></div><div class="bar"><div style="width:${(v / m.goal * 100).toFixed(1)}%"></div></div></div>`; }).join('') + `</div>`;
    const wk = S.weekly, WW = wk && WEEKLY.find(x => x.id === wk.id);
    const weekly = wk ? `<div class="goal daily"><div class="goal-top"><b>Défi de la semaine</b><span>+${fmtN(wk.reward)} $</span></div><small>${wk.done ? '✓ ' : ''}${WW.txt(wk.goal)}</small><div class="bar"><div style="width:${Math.min(100, (WW.stat() - wk.base) / wk.goal * 100).toFixed(1)}%"></div></div></div>` : '';
    const endless = S.endless ? `<div class="goal"><div class="goal-top"><b>Objectif bonus ${S.endless.n} : ${endlessTxt(S.endless)}</b><span>+${fmtN(S.endless.reward)} $</span></div><div class="bar"><div style="width:${Math.min(100, endlessCur(S.endless) / S.endless.goal * 100).toFixed(1)}%"></div></div></div>` : '';
    const rk = S.rank || 0, nx = RANKS[rk + 1];
    const rank = `<div class="goal ipo"><div class="goal-top"><b>Rang : ${RANKS[rk].name}</b><span>${rk + 1}/${RANKS.length}</span></div>` + (nx ? `<div class="bar"><div style="width:${Math.min(100, S.users / nx.at * 100).toFixed(1)}%"></div></div><small>Prochain rang : ${nx.name} à ${fmtN(nx.at)} clients${nx.unlock ? ` — débloque ${nx.unlock}` : ''}</small>` : '<small>Rang maximum atteint !</small>') + `</div>`;
    html = rank + daily + weekly + shop + endless + `<p class="opt">${S.goalsDone.length} / ${GOALS.length} objectifs atteints</p>` + open.map(g => {
      const pct = Math.min(100, g.cur() / g.goal * 100);
      return `<div class="goal"><div class="goal-top"><b>${g.txt}</b><span>+${fmtN(g.reward)} $</span></div><div class="bar"><div style="width:${pct.toFixed(1)}%"></div></div>` +
        `<small>${fmtN(Math.min(g.cur(), g.goal))} / ${fmtN(g.goal)}</small></div>`;
    }).join('') + (open.length ? '' : '<p class="opt">Tous les objectifs sont atteints. Bravo !</p>');
  } else if (menuTab === 'contracts') {
    const L = contracts();
    const card = K => {
      const T2 = TRAITS[K.trait] || TRAITS.patient, logo = `<span class="logo" style="background:${K.color || '#3BA0FF'}">${K.name.slice(0, 2).toUpperCase()}</span>`;
      const info = `<div class="goal-top"><b>${logo}${K.name}</b><span>+${fmtN(K.reward)} $</span></div>` +
        `<small><b class="trait">${T2.name}</b> — ${T2.txt}${K.penalty ? ` · <b class="warn">À PÉNALITÉ : −${fmtN(K.penalty)} $ si rompu</b>` : ''}<br>+${fmtN(K.extra)} clients pendant ${Math.round(K.dur / 60)} min · satisfaction ≥ ${K.minSat} %<br>Si la satisfaction reste sous ${K.minSat} % plus de ${CONTRACT.graceBad * (K.trait === 'patient' ? 2 : 1)} s : rompu, −${fmtN(K.extra * 0.05)} clients.<br>Charge au pic avec ce contrat : <b class="${peakLoad(K.extra) > capacity() * 0.8 ? 'warn' : 'okc'}">${peakLoad(K.extra).toFixed(1).replace('.', ',')} req/s</b> · ta capacité ≈ ${capacity().toFixed(0)} req/s</small>`;
      if (K.state === 'offer') return `<div class="goal contract">${info}<p class="opt">Offre valable encore ${Math.ceil(K.expire)} s</p><div class="row2"><button data-k="yes:${K.id}">ACCEPTER</button><button data-k="no:${K.id}" class="ghost">REFUSER</button></div>${K.neg ? '<small class="opt">Déjà négocié.</small>' : `<button data-kn="${K.id}" class="wide ghost">NÉGOCIER (+30 % ou le client s'en va)</button>`}</div>`;
      return `<div class="goal contract">${info}<div class="bar"><div style="width:${(100 - K.left / K.dur * 100).toFixed(1)}%"></div></div><small>Reste ${fmtDur(K.left)} · satisfaction ${Math.round(S.rep)} %${K.bad > 0 ? ` · <b class="warn">sous le seuil depuis ${Math.ceil(K.bad)} s !</b>` : ''}</small></div>`;
    };
    const I = S.investor;
    const inv = I ? `<div class="goal shop"><div class="goal-top"><b>Investisseur : ${I.name}</b><span>${fmtN(I.amount)} $</span></div><small>Il te donne ${fmtN(I.amount)} $ tout de suite si tu atteins ${fmtN(I.goal)} clients en ${Math.round(I.time / 60)} min. Sinon tu lui rends 150 % (${fmtN(I.amount * 1.5)} $).</small>` +
      (I.state === 'offer' ? `<p class="opt">Offre valable encore ${Math.ceil(I.expire)} s</p><div class="row2"><button data-inv="yes">ACCEPTER</button><button data-inv="no" class="ghost">REFUSER</button></div>` : `<div class="bar"><div style="width:${Math.min(100, S.users / I.goal * 100).toFixed(1)}%"></div></div><small>${fmtN(S.users)} / ${fmtN(I.goal)} clients · reste ${fmtDur(I.left)}</small>`) + `</div>` : '';
    const R2 = S.rival;
    const rival = R2 ? `<div class="goal"><div class="goal-top"><b>Concurrent : ${R2.name}</b><span class="warn">−${fmtN(R2.stolen)} clients</span></div><small>${R2.promo > 0 ? '<b class="warn">PROMO EN COURS : il attire tes clients !</b><br>' : ''}Il te prend des clients quand ta satisfaction passe sous 80 %.</small></div>` : '';
    html = (L.length ? L.map(card).join('') : `<p class="opt">Aucune offre pour l'instant. Les gros clients proposent des contrats dès ${CONTRACT.minUsers} clients (2 en même temps dès 800 clients, 3 dès 3 000).</p>`) +
      inv + rival + `<p class="opt">Contrats réussis : ${S.stats.contractsDone || 0} · rompus : ${S.stats.contractsFailed || 0}</p>` +
      ((S.kHist || []).length ? `<p class="opt-h">Historique des contrats</p><table>${S.kHist.slice(-12).reverse().map(([d, n, ok, v]) => `<tr><td>J${d} · ${n}</td><td class="${ok ? 'okc' : 'warn'}">${ok ? '✓ +' : '✗ −'}${fmtN(Math.abs(v))} $</td></tr>`).join('')}</table>` : '');
  } else if (menuTab === 'ach') {
    S.newAch = false;
    html = collectHTML() + `<p class="opt">${META.ach.length} / ${ACH.length} succès débloqués · ils restent même si tu recommences une partie</p><div class="achs">` + ACH.map(a => {
      const on = META.ach.includes(a.id);
      return `<div class="ach ${on ? 'on' : ''}"><span class="ach-ic">${on ? '🏆' : '🔒'}</span><div><b>${a.name}</b><small>${a.txt}</small></div></div>`;
    }).join('') + '</div>' +
      `<p class="opt-h">Tes records</p>` + (() => { const b = META.best || {}; return `<table class="ranks"><tr><td>Meilleur rang</td><td>${RANKS[b.rank || 0].name}</td></tr><tr><td>Record de clients</td><td>${fmtN(b.users || 0)}</td></tr><tr><td>Plus grande salle</td><td>${STAGES[Math.min(STAGES.length - 1, b.stage || 0)].name}</td></tr><tr><td>Jours tenus</td><td>${b.days || 0}</td></tr></table>`; })() +
      `<p class="opt">Défis réussis : ${(META.challenges || []).map(c => CHALLENGES[c].name).join(', ') || 'aucun'}</p>`;
  } else if (menuTab === 'help') {
    const H = (t, x) => `<div class="help"><b>${t}</b><p>${x}</p></div>`;
    html = `<button data-back="1" class="wide ghost">← RETOUR</button>` +
      H('Le principe en une phrase', 'Tu es le gérant d\'un datacenter : une salle remplie d\'ordinateurs (les serveurs) qui font tourner les sites et les applis de tes clients. Plus tu sers de clients sans les faire attendre, plus tu gagnes d\'argent.') +
      H('Ce qui circule dans la salle', 'Chaque petit point lumineux est une requête : un client qui demande quelque chose (une page web, une photo, une vidéo…). Elle arrive d\'Internet en haut, passe le pare-feu, puis le répartiteur l\'envoie à un serveur. Servie à temps = de l\'argent. Perdue = un client mécontent.') +
      H('Les sortes de requêtes', Object.values(REQ).map(r => `<span style="color:${r.color}">●</span> ${r.name} : rapporte ×${r.gain} (à partir de ${fmtN(r.users)} clients)`).join('<br>')) +
      H('Ta salle grandit', `5 étapes : ${STAGES.map(x => `${x.name} (${x.srv} serveurs)`).join(' → ')}. Agrandis-la dans Menu → AMÉLIO. ou dans Gestion → BUREAU.`) +
      H('Les 3 problèmes à surveiller', '1. La chaleur : un serveur trop chaud ralentit puis plante. Pose des ventilateurs et des clims à côté.<br>2. L\'électricité : si tu consommes plus que ton abonnement, tout s\'éteint. Augmente l\'abonnement sur le tableau électrique (en haut à gauche).<br>3. L\'usure : un serveur s\'abîme avec le temps. Entretiens-le avant qu\'il tombe en panne.') +
      H('L\'écran Gestion (bouton presse-papiers)', 'Dès 1 000 clients. BUREAU : l\'état de ton datacenter et des conseils. ÉQUIPE : embauche des gens qui travaillent pour toi. CLIENTS : publicité et gros contrats. CHANTIERS : grands travaux qui améliorent tout le bâtiment.') +
      H('Progression', 'Rangs : ' + RANKS.map(r => `${r.name} (${fmtN(r.at)})`).join(' → ') + '. Chaque rang débloque de nouvelles choses. Objectifs, missions du jour et succès te guident.') +
      H('Contrôles', 'Touche l\'heure (en haut à gauche) pour accélérer ou mettre en pause. Appui long sur une case = infos. Sur PC : molette = zoom, glisser-déposer pour déplacer un équipement, ? = raccourcis.') +
      H('Pendant ton absence', 'Ton datacenter continue de tourner tout seul. À ton retour, un résumé t\'attend.') +
      `<p class="opt-h">Lexique : c'est quoi ?</p>` + Object.entries(GLOSS).map(([k2, v]) => H(k2, v)).join('');
  } else if (menuTab === 'fin') {
    html = finHTML();
  } else if (menuTab === 'stats') {
    const st = S.stats, rows = [
      ['Jour', dayNumber()], ['Objectifs', `${S.goalsDone.length}/${GOALS.length}`], ['Rang', RANKS[S.rank || 0].name], ['Valorisation', fmtN(valuation()) + ' $'], ['Clients', fmtN(S.users)], ['Record de clients', fmtN(st.maxUsers)],
      ['Satisfaction', Math.round(S.rep) + ' %'], ['Requêtes traitées', fmtN(S.processed)], ['Requêtes perdues', fmtN(S.lost)], ...Object.keys(REQ).filter(t => (S.stats.lostBy || {})[t]).map(t => [`· dont ${REQ[t].name}`, fmtN(S.stats.lostBy[t])]),
      ['Revenus actuels (net)', `${fmtN(Math.max(0, incomePerHour()))} $/h`], ['Argent gagné', fmtN(st.earned) + ' $'], ['Factures d\'électricité', fmtN(st.bills) + ' $'], ['Économisé grâce au solaire', fmtN(st.solarSaved || 0) + ' $'],
      ['Surchauffes', st.crashes], ['Pannes (usure)', st.breakdowns || 0], ['Bridages (chaleur)', st.throttles || 0], ['Réparations', st.repairs || 0], ['Graine de la partie', S.seed || '?'], ['Mode', S.challenge ? 'Défi : ' + CHALLENGES[S.challenge].name : S.hard ? 'Difficile' : 'Normal'], ['Missions du jour réussies', st.missions || 0], ['Clients pris par le concurrent', fmtN(S.rival ? S.rival.stolen : 0)], ['Bugs corrigés', st.bugsFixed || 0], ['Achats du gestionnaire', st.autoBuys || 0], ['Disjoncteur sauté', st.trips], ['Température max', Math.round(st.maxTemp) + ' °C'],
      ['Attaques bloquées', `${st.ddosBlocked}/${st.ddosTotal}`],
    ];
    rows.unshift(...roomReport());
    html = progressHTML() + `<button data-xstats="1" class="wide ghost">EXPORTER LES STATISTIQUES (TABLEUR)</button>` + chartSVG() + `<table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>` +
      `<p class="opt-h">Journal</p><ul class="journal">${(S.journal || []).slice(-30).reverse().map(([w, t, bad]) => `<li class="${bad ? 'bad' : ''}"><span>${w}</span> ${t.charAt(0) + t.slice(1).toLowerCase()}</li>`).join('') || '<li>Rien pour l\'instant.</li>'}</ul>`;
  } else {
    html = `<div class="row2 toggles"><button data-opt="sound" class="${OPTS.sound ? '' : 'ghost'}">SONS : ${OPTS.sound ? 'OUI' : 'NON'}</button>` +
      `<button data-opt="vibe" class="${OPTS.vibe ? '' : 'ghost'}">VIBRATIONS : ${OPTS.vibe ? 'OUI' : 'NON'}</button></div>` +
      `<div class="row2 toggles"><button data-notif="1" class="${OPTS.notif ? '' : 'ghost'}">NOTIFS : ${OPTS.notif ? 'OUI' : 'NON'}</button><button data-ui="1">TEXTE : ${Math.round((OPTS.ui || 1) * 100)} %</button></div>` +
      `<div class="row2 toggles"><button data-music="1" class="${OPTS.music ? '' : 'ghost'}">MUSIQUE : ${OPTS.music ? 'OUI' : 'NON'}</button><span></span></div>` +
      `<div class="row2 toggles"><button data-opt="ambient" class="${OPTS.ambient !== false ? '' : 'ghost'}">AMBIANCE : ${OPTS.ambient !== false ? 'OUI' : 'NON'}</button><span></span></div>` +
      extOptsHTML() +
      `<button data-help="1" class="wide">COMMENT JOUER</button>` +
      `<p class="opt-h">Apparence des serveurs</p><div class="skins">` + SKINS.map(sk => { const ok = META.ach.length >= sk.need, on = (OPTS.skin || 'base') === sk.id;
        return `<button data-skin="${sk.id}" class="skin${on ? ' on' : ''}" ${ok ? '' : 'disabled'} style="--tint:${sk.tint || 'transparent'}"><i></i>${sk.name}<small>${ok ? (on ? 'choisie' : '') : `🔒 ${sk.need} succès`}</small></button>`; }).join('') + `</div>` +
      `<p class="opt-h">Nouvelle partie (remplace la partie en cours)</p><input id="seed-in" class="seed" maxlength="12" placeholder="Graine (facultatif) — ta graine : ${S.seed || '?'}">` +
      `<div class="row2 toggles"><button data-run="normal">NORMALE</button><button data-run="hard" class="danger2">DIFFICILE (gains ×2)</button></div>` +
      `<div class="challenges">` + Object.entries(CHALLENGES).map(([id, c]) => `<button data-run="${id}" class="ghost"><b>Défi : ${c.name}</b><small>${c.txt} Objectif 5 000 clients · +3 points${(META.challenges || []).includes(id) ? ' · ✓ réussi' : ''}</small></button>`).join('') + `</div>` +
      (runArmed && runArmed.until > Date.now() ? `<p class="opt warn">Touche encore « ${runArmed.label} » pour confirmer : ta partie actuelle sera remplacée.</p>` : '') +
      `<p class="opt-h">Partager ma salle</p>` +
      (layoutCode ? `<textarea readonly rows="2">${layoutCode}</textarea>` : `<button data-layout="1" class="wide">CRÉER UN CODE DE MA SALLE</button>`) +
      `<textarea id="plan-code" rows="2" placeholder="Colle le code d'un ami : sa salle s'affiche en pointillés"></textarea><div class="row2"><button data-plan="1" class="ghost">AFFICHER SON PLAN</button><button data-plan="clear" class="ghost">EFFACER LE PLAN</button></div>` +
      `<p class="opt-h">Transférer ma partie</p>` +
      `<div class="row2"><button data-file="save">TÉLÉCHARGER (fichier)</button><button data-file="load" class="ghost">CHARGER UN FICHIER</button></div>` +
      `<p class="opt">Astuce : range le fichier dans ton Google Drive pour ne jamais perdre ta partie.</p>` +
      (exportCode ? `<textarea id="exp-code" readonly rows="3">${exportCode}</textarea><button data-copy="1" class="wide">COPIER LE CODE</button>` : `<button data-export="1" class="wide">EXPORTER (code à recopier sur l'autre appareil)</button>`) +
      `<textarea id="imp-code" rows="2" placeholder="Colle ici un code exporté…"></textarea><button data-import="1" class="wide ghost">${importArmed > Date.now() ? 'TOUCHE ENCORE : REMPLACER MA PARTIE' : 'IMPORTER'}</button>` +
      `<div class="rename"><input id="opt-name" maxlength="24" value="${companyName().replace(/"/g, '&quot;')}" aria-label="Nom de l'entreprise"><button data-rename="1">RENOMMER</button></div>` +
      `<p class="pc-keys">Raccourcis clavier : <kbd>M</kbd> menu · <kbd>T</kbd> vue thermique · <kbd>1</kbd>–<kbd>8</kbd> serveurs · <kbd>A</kbd> <kbd>O</kbd> <kbd>C</kbd> <kbd>S</kbd> onglets · <kbd>Échap</kbd> fermer</p>` +
      `<p class="opt">Sauvegarde automatique toutes les 5 s sur cet appareil.<br>Ton usine continue de tourner quand le jeu est fermé.</p>` +
      `<button id="btn-reset" class="danger">${resetArmed > Date.now() ? 'TOUCHE ENCORE POUR CONFIRMER' : 'RECOMMENCER À ZÉRO'}</button>`;
  }
  const body = $('menu-body');
  html = T(html);
  if (body.dataset.html !== html) { body.innerHTML = html; body.dataset.html = html; addTitles(body); }
  menuExtras();
}
// ---------- PC : raccourcis clavier + curseur ----------
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') { if (e.key === 'Enter' && e.target.id === 'ov-name') $('ov-btn').click(); return; }
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    if (worldOpen) $('world-close').click();
    else if (!$('build').classList.contains('hidden')) closeBuild();
    else if (menuOpen) $('menu-close').click();
    else { S.selected = null; S.slotSel = null; S.build = null; }
  } else if (k === 'm') { menuOpen ? $('menu-close').click() : $('btn-menu').click(); }
  else if (k === 't') $('btn-thermal').click();
  else if (k === 'g' && (S.rank || 0) >= 1) worldOpen ? $('world-close').click() : openWorld();
  else if (k === ' ' || k === 'p') { e.preventDefault(); gameSpeed = gameSpeed === 0 ? 1 : 0; S.banner = { txt: gameSpeed ? 'REPRISE' : 'PAUSE', life: 1.2 }; }
  else if (k === '+' || k === '=') cycleSpeed(1);
  else if (k === '-') cycleSpeed(-1);
  else if ((e.ctrlKey || e.metaKey) && k === 'z') doUndo();
  else if ((k === 'enter' || k === ' ') && !$('overlay').classList.contains('hidden') && !$('ov-btn').hidden) { e.preventDefault(); $('ov-btn').click(); }
  else if (/^[1-8]$/.test(k) && S.running) { const i = +k - 1; if (slotOpen(i)) { S.build = null; S.selected = S.servers[i] ? i : null; S.slotSel = S.servers[i] ? null : i; } }
  else if (menuOpen && ['a', 'o', 'c', 's'].includes(k)) { const tab = { a: 'upg', o: 'goals', c: 'contracts', s: 'stats' }[k]; document.querySelector(`[data-tab=${tab}]`)?.click(); }
});
const cellAt = e => { const rc = canvas.getBoundingClientRect(); return [Math.floor((e.clientX - rc.left - offX) / cell), Math.floor((e.clientY - rc.top - offY) / cell), e.clientX - rc.left, e.clientY - rc.top]; };
// 26. glisser-déposer : on appuie sur un équipement, on glisse, on lâche sur une case vide
let drag = null;
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !S.running) return;
  const [c, r] = cellAt(e), o = fanAt(c, r) || upsAt(c, r) || equipAt(c, r);
  drag = o && MOVABLE.includes(o.kind) ? { o, x: e.clientX, y: e.clientY, on: false, c, r } : null;
}, { capture: true });
window.addEventListener('pointermove', e => {
  if (drag && !drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 12) drag.on = true;
  if (drag && drag.on) { const [c, r] = cellAt(e); drag.c = c; drag.r = r; }
});
window.addEventListener('pointerup', () => {
  if (!drag) return; const d = drag; drag = null;
  if (!d.on) return;
  const { o, c, r } = d;
  if (c >= 0 && r >= 0 && c < COLS() && r < ROWS() && !isReserved(c, r) && !occupied(c, r)) { o.c = c; o.r = r; S.selected = o; burst(c + 0.5, r + 0.5, C.cyan); save(); }
});
// 27. zoom à la molette (PC), décalage au clic droit, double-clic droit = vue normale
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const rc = canvas.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top;
  const wx = (mx - offX) / cell, wy = (my - offY) / cell;              // case sous la souris
  view.z = Math.max(1, Math.min(2.5, view.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
  if (view.z === 1) { view.x = 0; view.y = 0; resize(); return; }
  resize(); view.x += mx - (offX + wx * cell); view.y += my - (offY + wy * cell); resize();
}, { passive: false });
let pan = null;
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => { if (e.button === 2 || e.button === 1) pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; });
window.addEventListener('pointermove', e => { if (pan) { view.x = pan.vx + e.clientX - pan.x; view.y = pan.vy + e.clientY - pan.y; resize(); } });
window.addEventListener('pointerup', () => { pan = null; });
canvas.addEventListener('dblclick', e => { if (view.z !== 1) { view.z = 1; view.x = 0; view.y = 0; resize(); } });
// 33. info-bulles au survol (PC)
function hoverText(c, r) {
  const i = SLOTS.findIndex(sl => sl.c === c && sl.r === r && slotOpen(SLOTS.indexOf(sl)));
  if (i >= 0) { const sv = S.servers[i]; if (!sv) return `Emplacement ${i + 1} : ${fmtN(slotPrice(i, 'std'))} $`;
    return `S${i + 1} ${kindOf(sv).name} niv. ${sv.level || 1} · ${Math.round(tempAt(c, r))} °C · file ${sv.queue.length}/${queueN()} · usure ${Math.round(sv.wear || 0)} %`; }
  const o = fanAt(c, r) || upsAt(c, r) || equipAt(c, r);
  if (o) return o.kind === 'fan' ? `Ventilateur vitesse ${o.speed}/3 · ${Math.round(tempAt(c, r))} °C` : o.kind === 'ups' ? `Onduleur ${Math.round(o.charge / CFG.power.ups.capacity * 100)} %` : o.kind === 'ac' ? 'Climatiseur' : o.kind === 'solar' ? `Panneau solaire ${fmtW(CFG.solar.watts * sunFactor())}` : o.kind === 'cache' ? 'Cache' : GEAR[o.kind] ? GEAR[o.kind].name : '';
  if (r === lb.r && c >= lb.c && c < lb.c + 2) return `Load balancer · file ${S.lbBuffer.length}/${lbBufferN()}`;
  if (r === panel.r && c >= panel.c && c < panel.c + 2) return `Tableau ${fmtW(S.power.demand)} / ${fmtW(supplyNow())}`;
  if (r === firewall.r && c >= firewall.c && c < firewall.c + 2) return S.firewall ? `Pare-feu niv. ${S.firewall}` : 'Pare-feu (à installer)';
  if (c >= 0 && r >= 0 && c < COLS() && r < ROWS() && !isReserved(c, r)) return `${Math.round(tempAt(c, r))} °C · case libre`;
  return '';
}
if (MOUSE) canvas.addEventListener('pointermove', e => {
  const [c, r, px, py] = cellAt(e), inside = c >= 0 && c < COLS() && r >= 0 && r < ROWS();
  canvas.style.cursor = drag && drag.on ? 'grabbing' : inside ? 'pointer' : 'default';
  const t = inside && !drag ? hoverText(c, r) : '', tip = $('hovertip');
  if (!t) { tip.hidden = true; return; }
  tip.hidden = false; tip.textContent = t; tip.style.left = Math.min(px + 14, canvas.clientWidth - tip.offsetWidth - 6) + 'px'; tip.style.top = (py + 16) + 'px';
});
canvas.addEventListener('pointerleave', () => { $('hovertip').hidden = true; });
document.querySelector('#hud .stat').addEventListener('click', () => cycleSpeed());
$('undo').addEventListener('click', doUndo);
// ===================== Écran SOCIÉTÉ (carte du monde, équipe, marketing, rachats) =====================
let worldOpen = false, wTab = 'map', wSel = 'paris', wRendered = 0;
const CONTINENTS = [
  [[-168,66],[-140,70],[-95,72],[-75,62],[-60,55],[-55,48],[-67,44],[-75,35],[-81,25],[-97,25],[-105,20],[-95,16],[-83,9],[-78,8],[-90,15],[-105,22],[-115,30],[-124,40],[-125,49],[-135,57],[-150,60],[-165,60]],
  [[-50,60],[-40,65],[-20,72],[-30,82],[-60,80],[-70,77],[-55,68]],
  [[-78,8],[-60,10],[-50,0],[-35,-6],[-40,-22],[-48,-28],[-58,-38],[-65,-50],[-72,-52],[-74,-40],[-71,-20],[-80,-5],[-80,2]],
  [[-10,36],[-9,43],[-2,44],[-5,48],[0,50],[5,54],[8,57],[5,62],[15,69],[28,71],[40,67],[45,55],[40,46],[30,46],[28,41],[23,37],[15,38],[12,44],[3,42]],
  [[-5,50],[1,51],[0,53],[-3,56],[-5,58],[-6,55]],
  [[-17,15],[-12,28],[-6,36],[10,37],[32,31],[35,28],[43,12],[51,11],[40,-3],[40,-15],[33,-25],[20,-35],[15,-28],[12,-15],[10,-1],[6,4],[-8,5],[-15,10]],
  [[28,41],[40,46],[45,55],[40,67],[60,70],[80,73],[110,77],[140,72],[170,70],[180,66],[160,60],[140,55],[135,45],[127,38],[121,31],[120,22],[108,20],[105,10],[100,13],[98,8],[103,1],[98,16],[92,22],[80,15],[77,8],[72,20],[66,25],[57,25],[52,27],[48,30],[44,38],[36,36]],
  [[130,31],[140,35],[142,43],[145,44],[140,40],[135,34]],
  [[114,-22],[122,-18],[130,-12],[137,-12],[142,-11],[146,-19],[153,-26],[150,-37],[140,-38],[130,-32],[115,-34]],
  [[95,5],[105,-6],[115,-8],[125,-9],[120,-2],[110,2],[100,2]],
];
function mapXY(lon, lat, w, h) { const x = (lon + 170) / 345 * w, y = (78 - lat) / 135 * h; return [(x - w / 2) * mapView.z + w / 2 + mapView.x, (y - h / 2) * mapView.z + h / 2 + mapView.y]; }
const mapView = { z: 1, x: 0, y: 0 }; let mapDragged = false;
function drawWorldMap() {
  const cv = $('world-map'); if (!cv || cv.hidden) return;
  const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#080D1C'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(59,80,136,.25)'; g.lineWidth = 1;
  for (let x = 0; x < w; x += w / 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += h / 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  // nuit : bande sombre là où il fait nuit (heure du jeu = heure de Paris)
  const h0 = hourOfDay();
  for (let i = 0; i < 48; i++) { const lon = -170 + i * 345 / 48, lh = ((h0 - 1 + lon / 15) % 24 + 24) % 24; if (lh < 6 || lh > 21) { const [x] = mapXY(lon, 0, w, h); g.fillStyle = 'rgba(3,5,20,.45)'; g.fillRect(x, 0, w / 48 + 1, h); } }
  g.fillStyle = 'rgba(59,160,255,.13)'; g.strokeStyle = 'rgba(59,160,255,.45)'; g.lineWidth = 1.2;
  for (const poly of CONTINENTS) { g.beginPath(); poly.forEach(([lo, la], i) => { const [x, y] = mapXY(lo, la, w, h); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); g.stroke(); }
  // liaisons entre le QG et les datacenters
  const [px, py] = mapXY(2.35, 48.85, w, h), t = performance.now() / 1000;
  const FL = S.world && S.world.last && S.world.last.per ? S.world.last.per : {};
  for (const d of worldDCs()) { const c = cityOf(d.city), [x, y] = mapXY(c.lon, c.lat, w, h), pr = FL[c.reg], ld = pr && pr.cap ? Math.min(1, pr.sv / pr.cap) : 0;
    g.lineWidth = 1 + ld * 2.5; g.strokeStyle = d.crisis ? 'rgba(255,77,77,.5)' : ld > 0.9 ? 'rgba(255,176,32,.6)' : 'rgba(160,124,255,.45)'; g.setLineDash([4, 4]); g.lineDashOffset = -t * 20; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo((px + x) / 2, Math.min(py, y) - 30, x, y); g.stroke(); g.setLineDash([]); }
  for (const c of CITIES) {
    if (c.secret && !c.secret()) continue;
    const [x, y] = mapXY(c.lon, c.lat, w, h), d = worldDCs().find(o => o.city === c.id), open = cityOpen(c), sel = wSel === c.id;
    if (d) { const pulse = 6 + 2 * Math.sin(t * 3); g.fillStyle = d.crisis ? (Math.floor(t * 4) % 2 ? '#FF4D4D' : '#7A1E2A') : '#A07CFF'; g.shadowColor = g.fillStyle; g.shadowBlur = 12; g.beginPath(); g.arc(x, y, pulse, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
      g.fillStyle = '#E6F4FF'; g.font = `700 10px ${FONT}`; g.textAlign = 'center'; g.fillText(d.racks, x, y + 3.5); }
    else { g.strokeStyle = open ? '#00DCFF' : '#2A3A66'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.stroke(); }
    if (sel) { g.strokeStyle = '#FFB020'; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    g.fillStyle = open || d ? '#9FB6DA' : '#3B5088'; g.font = `600 9px ${FONT}`; g.textAlign = 'center'; g.fillText(c.name, x + (c.lx || 0), y - 10 + (c.ly || 0));
  }
  drawMapLife(g, w, h, px, py);
  g.fillStyle = '#00FFAA'; g.beginPath(); g.arc(px, py, 2.5, 0, Math.PI * 2); g.fill();      // QG
  const RV = ['newyork', 'sanfran', 'londres', 'tokyo', 'singapour', 'francfort', 'saopaulo', 'sydney', 'mumbai', 'seoul'].slice(0, Math.min(10, 1 + 2 * (S.rank || 0)) - (S.world ? S.world.bought.length : 0));
  g.fillStyle = 'rgba(255,77,77,.75)'; for (const id of RV) { const c = cityOf(id), [x, y] = mapXY(c.lon, c.lat, w, h); g.fillRect(x + 7, y + 3, 4, 4); }   // datacenters des concurrents
}
function renderWorld() {
  wRendered = performance.now();
  const w = W(), F = w.last && w.last.C != null ? w.last : worldFlow(), rk = S.rank || 0;
  const tt = `${logoSVG()}${esc2(companyName().toUpperCase())} <span class="rkb">${RANKS[rk].name.toUpperCase()}</span>`; if ($('world-title').dataset.h !== tt) { $('world-title').innerHTML = tt; $('world-title').dataset.h = tt; }
  document.querySelectorAll('#world-tabs button').forEach(b => b.classList.toggle('on', b.dataset.wtab === wTab));
  $('world-sum').innerHTML = `<div><b>${fmtN(S.users)}</b><small>clients</small></div><div><b>${fmtN(roomClients())}</b><small>places</small></div>` +
    `<div><b class="${F.u > 0.05 ? 'warn' : 'okc'}">${Math.round((1 - F.u) * 100)} %</b><small>servis</small></div><div><b>${fmtN(valuation())} $</b><small>valeur</small></div>`;
  $('world-sum').dataset.alert = alertLevel();
  $('world-map').hidden = true;
  let html = '';
  if (wTab === 'map') {
    html = officeHTML();
  } else if (wTab === 'staff') {
    html = teamTop() + Object.entries(STAFF).map(([k, st]) => { const lock = rk < (st.rank || 0);
      return `<div class="upg"><div class="upg-txt"><b>${st.name}</b> <span class="lv">${staffN(k)}${staffN(k) ? ` · niv. ${xpLv(k)}` : ''}</span><small>${st.txt} · salaire ${fmtN(st.salary * rankPay())} $/s chacun</small></div>` +
      `<div class="col2"><button data-hire="${k}" ${lock || S.money < staffHire(k) ? 'disabled' : ''}>${lock ? '🔒 ' + RANKS[st.rank].name : fmtN(staffHire(k)) + ' $'}</button>${staffN(k) ? `<button data-train="${k}" class="ghost" ${S.money < trainPrice(k) ? 'disabled' : ''}>FORMER ${fmtN(trainPrice(k))} $</button><button data-fire="${k}" class="ghost">RENVOYER</button>` : ''}</div></div>`; }).join('') +
      `<p class="opt">Salaires en tout : ${fmtN(salaries())} $/s, payés en continu.</p>` + teamBottom();
  } else if (wTab === 'mkt') {
    html = CAMPAIGNS.map(cp => { const left = Math.max(0, (w.cds[cp.id] || 0) - S.t), cost = Math.round(Math.max(500, S.users * cp.cost)), lock = rk < cp.rank;
      return `<div class="upg"><div class="upg-txt"><b>${cp.name}</b><small>+${Math.round(cp.gain * 100)} % de clients d'un coup (${fmtN(S.users * cp.gain)}) · relance ${fmtDur(cp.cd)}</small></div>` +
        `<button data-camp="${cp.id}" ${lock || left > 0 || S.money < cost ? 'disabled' : ''}>${lock ? `🔒 ${RANKS[cp.rank].name}` : left > 0 ? fmtDur(left) : fmtN(cost) + ' $'}</button></div>`; }).join('') +
      `<p class="opt">Attention : chaque nouveau client a besoin de place dans ta salle. S'il n'y en a pas, il repart vite et la satisfaction baisse.</p>` +
      `<p class="opt"><b>Reprendre les clients d'un concurrent</b> : il ferme et ses clients viennent chez toi d'un coup (prévois la place !).</p>` +
      RIVALS.map(rv => { const own = w.bought.includes(rv.id), lock = rk < rv.rank;
        return `<div class="upg"><div class="upg-txt"><b>${rv.name}</b><small>+${fmtN(rv.users)} clients${rv.id === 'nimbus' ? ' · il arrête aussi de te voler des clients' : ''}</small></div>` +
          `<button data-rival="${rv.id}" ${own || lock || S.money < rv.price ? 'disabled' : ''}>${own ? 'REPRIS ✓' : lock ? `🔒 ${RANKS[rv.rank].name}` : fmtN(rv.price) + ' $'}</button></div>`; }).join('') + mktExtra();
  } else {
    html = worksHTML() + crisisLogHTML() + endgameHTML();
  }
  html = T(html); const body = $('world-body'); if (body.dataset.html !== html) { body.innerHTML = html; body.dataset.html = html; addTitles(body); }
  worldBadges();
}
const fixPrice = () => Math.round(Math.max(2000, incomePerHour() * 0.02));
function openWorld() { worldOpen = true; $('world').classList.remove('hidden'); renderWorld(); }
$('btn-world').addEventListener('click', openWorld);
$('world-close').addEventListener('click', () => { worldOpen = false; $('world').classList.add('hidden'); });
$('world-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { wTab = b.dataset.wtab; renderWorld(); } });
$('world-map').addEventListener('click', e => {
  const cv = $('world-map'), rc = cv.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top;
  let best = null, bd = 28;
  if (mapDragged) return; bd = MOUSE ? 28 : 38;
  for (const c of CITIES) { if (c.secret && !c.secret()) continue; const [x, y] = mapXY(c.lon, c.lat, rc.width, rc.height), dd = Math.hypot(x - mx, y - my); if (dd < bd) { bd = dd; best = c; } }
  if (best) { wSel = best.id; renderWorld(); sfx('tap'); }
});
$('world-body').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const w = W(), d = worldDCs().find(o => o.city === wSel), rk = S.rank || 0;
  if (b.dataset.dc === 'build' && !d && cityOpen(cityOf(wSel)) && buy(dcPrice())) { w.dcs.push({ city: wSel, racks: 1, cool: 0, mgr: false, crisis: null }); S.banner = { txt: `DATACENTER OUVERT À ${cityOf(wSel).name.toUpperCase()} !`, life: 3.5 }; sfx('dcopen'); (S.runLog = S.runLog || []).push([dayNumber(), `Datacenter à ${cityOf(wSel).name}`]); celebrate('NOUVEAU DATACENTER', cityOf(wSel).name); }
  if (b.dataset.dc === 'rack' && d && buy(rackPrice2())) d.racks++;
  if (d) dcExtraClick(b, d);
  if (b.dataset.dc === 'autoracks') autoRacks(10);
  if (b.dataset.dc === 'gen' && d && rk >= 5 && (d.gen || 0) < GENS.length - 1 && buy(genPrice(d))) { d.gen = (d.gen || 0) + 1; S.banner = { txt: `${cityOf(d.city).name.toUpperCase()} PASSE EN BAIES ${GENS[d.gen].name.toUpperCase()} : CAPACITÉ ×2`, life: 3.5 }; sfx('ipo'); }
  if (b.dataset.mega) { const m = MEGA.find(x => x.id === b.dataset.mega); w.mega = w.mega || [];
    if (!w.mega.includes(m.id) && rk >= 5 && buy(m.price)) { w.mega.push(m.id); S.banner = { txt: `MÉGAPROJET TERMINÉ : ${m.name.toUpperCase()} !`, life: 4 }; sfx('ipo'); celebrate('MÉGAPROJET', m.name); } }
  if (b.dataset.dc === 'cool' && d && (d.cool || 0) < WCFG.coolMax && buy(coolPrice(d))) d.cool = (d.cool || 0) + 1;
  if (b.dataset.dc === 'mgr' && d && !d.mgr && buy(WCFG.mgrHire * (1 + rk))) { d.mgr = true; d.mgrName = randName(); }
  if (b.dataset.dc === 'fix' && d && d.crisis && buy(fixPrice())) { d.crisis = null; S.stats.crisesFixed = (S.stats.crisesFixed || 0) + 1; }
  if (b.dataset.hire && rk >= (STAFF[b.dataset.hire].rank || 0) && buy(staffHire(b.dataset.hire))) w.staff[b.dataset.hire] = staffN(b.dataset.hire) + 1;
  if (b.dataset.fire) w.staff[b.dataset.fire] = Math.max(0, staffN(b.dataset.fire) - 1);
  if (b.dataset.camp) { const cp = CAMPAIGNS.find(x => x.id === b.dataset.camp), cost = Math.round(Math.max(500, S.users * cp.cost));
    if (rk >= cp.rank && (w.cds[cp.id] || 0) <= S.t && buy(cost)) { const n = S.users * cp.gain; S.users += n; w.cds[cp.id] = S.t + cp.cd; S.banner = { txt: `${cp.name.toUpperCase()} : +${fmtN(n)} CLIENTS !`, life: 3 }; } }
  if (b.dataset.rival) { const rv = RIVALS.find(x => x.id === b.dataset.rival);
    if (!w.bought.includes(rv.id) && rk >= rv.rank && buy(rv.price)) { w.bought.push(rv.id); S.users += rv.users; if (rv.id === 'nimbus' && S.rival) S.rival.gone = true; S.banner = { txt: `RACHAT DE ${rv.name.toUpperCase()} : +${fmtN(rv.users)} CLIENTS`, life: 4 }; sfx('ipo'); celebrate('RACHAT', `${rv.name} · +${fmtN(rv.users)} clients`); } }
  save(); renderWorld();
});
$('btn-menu').addEventListener('click', () => { $('menu-title').textContent = companyName().toUpperCase(); menuOpen = true; $('menu').classList.remove('hidden'); renderMenu(); });
$('menu-close').addEventListener('click', () => { menuOpen = false; $('menu').classList.add('hidden'); });
$('menu-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { menuTab = b.dataset.tab; renderMenu(); } });
$('menu-body').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.opt) { OPTS[b.dataset.opt] = !OPTS[b.dataset.opt]; saveOpts(); sfx('tap'); }
  if (b.dataset.room) expandRoom();
  if (b.dataset.loan && !S.loan) { const a = Math.max(1000, Math.round(incomePerHour() * 0.5 / 100) * 100); S.money += a; S.loan = { left: a * 1.2, perSec: a * 1.2 / 1800 }; S.banner = { txt: `PRÊT : +${fmtN(a)} $`, life: 2.5 }; }
  if (b.dataset.ins) S.insured = !S.insured;
  if (b.dataset.tarif) { const T2 = [0.8, 1, 1.25, 1.5]; S.tarif = T2[(T2.indexOf(S.tarif || 1) + 1) % T2.length]; }
  if (b.dataset.focus) { const ts = [null, ...REQ_KEYS.filter(typeUnlocked)]; S.focus = ts[(ts.indexOf(S.focus || null) + 1) % ts.length]; }
  if (b.dataset.res) { const x = RESEARCH.find(y => y.id === b.dataset.res); if (x && !hasRes(x.id) && (S.rank || 0) >= (x.rank || 0) && (S.rd || 0) >= x.cost) { S.rd -= x.cost; (S.research = S.research || []).push(x.id); S.banner = { txt: `RECHERCHE : ${x.name.toUpperCase()}`, life: 2.5 }; sfx('goal'); } }
  if (b.dataset.help) menuTab = 'help';
  if (b.dataset.back) menuTab = 'opt';
  if (b.dataset.maint) { let n = 0; S.servers.forEach((sv, i) => { if (sv && !sv.broken && (sv.wear || 0) >= 30 && repair(sv, i)) n++; }); if (n) { S.banner = { txt: `${n} SERVEUR(S) ENTRETENU(S)`, life: 2.5 }; save(); } }
  if (b.dataset.notif) {
    if (!OPTS.notif && 'Notification' in window) Notification.requestPermission().then(p => { OPTS.notif = p === 'granted'; saveOpts(); if (p !== 'granted') S.banner = { txt: 'NOTIFICATIONS REFUSÉES PAR LE NAVIGATEUR', life: 2.5, bad: true }; });
    else { OPTS.notif = false; saveOpts(); }
  }
  if (b.dataset.ui) { const U = [1, 1.15, 1.3, 0.9]; OPTS.ui = U[(U.indexOf(OPTS.ui || 1) + 1) % U.length]; saveOpts(); applyLook(); }
  if (b.dataset.music) { OPTS.music = !OPTS.music; saveOpts(); }
  if (b.dataset.run) {
    const id = b.dataset.run, label = b.textContent.trim().split('\n')[0];
    if (runArmed && runArmed.id === id && runArmed.until > Date.now()) { const seed = ($('seed-in') && $('seed-in').value.trim()) || runArmed.seed; runArmed = null; startNewRun({ hard: id === 'hard', challenge: CHALLENGES[id] ? id : null, seed }); return; }
    runArmed = { id, label, until: Date.now() + 4000, seed: $('seed-in') ? $('seed-in').value.trim() : '' };
  }
  if (b.dataset.layout) {                         // code de la salle : serveurs + équipements (sans argent ni progression)
    const L2 = { s: S.servers.map(sv => sv ? sv.kind || 'std' : 0), x: stage(), e: [...S.fans, ...S.upses, ...S.acs, ...S.solars, ...S.caches, ...(S.gear || [])].map(o => [o.kind, o.c, o.r]) };
    layoutCode = 'SALLE1.' + btoa(JSON.stringify(L2));
  }
  if (b.dataset.plan === 'clear') S.plan = null;
  else if (b.dataset.plan) { try { S.plan = JSON.parse(atob(($('plan-code').value || '').trim().replace(/^SALLE1\./, ''))); S.banner = { txt: 'PLAN AFFICHÉ EN POINTILLÉS DANS TA SALLE', life: 3 }; menuOpen = false; $('menu').classList.add('hidden'); } catch { S.banner = { txt: 'CODE DE SALLE INVALIDE', life: 2.5, bad: true }; } }
  if (b.dataset.file === 'save') {
    save(); const blob = new Blob([JSON.stringify({ s: serialize(), m: META })], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `cloud-empire-${companyName().replace(/[^a-z0-9]+/gi, '-')}-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  if (b.dataset.file === 'load') {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; f.text().then(txt => { try { const data = JSON.parse(txt); if (!data.s || !data.s.v) throw 0; importing = true; localStorage.setItem(SAVE_KEY, JSON.stringify(data.s)); if (data.m) localStorage.setItem(META_KEY, JSON.stringify(data.m)); location.reload(); } catch { S.banner = { txt: 'FICHIER DE SAUVEGARDE INVALIDE', life: 2.5, bad: true }; } }); };
    inp.click();
  }
  if (b.dataset.skin) { OPTS.skin = b.dataset.skin; saveOpts(); }
  if (b.dataset.export) { save(); exportCode = 'SRCH1.' + btoa(unescape(encodeURIComponent(JSON.stringify({ s: serialize(), m: META })))); }
  if (b.dataset.copy) { try { navigator.clipboard.writeText(exportCode); S.banner = { txt: 'CODE COPIÉ', life: 2 }; } catch { $('exp-code').select(); } }
  if (b.dataset.import) {
    const raw = ($('imp-code').value || '').trim() || importRaw; importRaw = raw;   // le champ est redessiné entre les 2 clics
    let data = null; try { data = JSON.parse(decodeURIComponent(escape(atob(raw.replace(/^SRCH1\./, ''))))); } catch {}
    if (!data || !data.s || !data.s.v) { S.banner = { txt: 'CODE INVALIDE', life: 2.5, bad: true }; importArmed = 0; }
    else if (importArmed > Date.now()) {
      importing = true;
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(data.s)); if (data.m) localStorage.setItem(META_KEY, JSON.stringify(data.m)); } catch {}
      location.reload();
    } else importArmed = Date.now() + 4000;
  }
  if (b.dataset.perk) { const pk = PERKS.find(x => x.id === b.dataset.perk); if (pk && !hasPerk(pk.id) && META.points >= pk.cost) { META.points -= pk.cost; META.perks.push(pk.id); saveMeta(); applyPerk(pk.id); floorCache = null; resize(); S.banner = { txt: `BONUS DÉBLOQUÉ : ${pk.name.toUpperCase()}`, life: 3 }; sfx('goal'); } }
  if (b.dataset.rename) { const v = $('opt-name').value.trim(); if (v) { META.company = v.slice(0, 24); saveMeta(); $('menu-title').textContent = companyName().toUpperCase(); S.banner = { txt: `NOUVEAU NOM : ${companyName().toUpperCase()}`, life: 2.5 }; } }
  if (b.dataset.k) {
    const [act, id] = b.dataset.k.split(':'), K = contracts().find(x => x.id === id);
    if (K && K.state === 'offer') {
      if (act === 'yes') { K.state = 'active'; S.banner = { txt: `CONTRAT SIGNÉ AVEC ${K.name.toUpperCase()}`, life: 3 }; }
      else contracts().splice(contracts().indexOf(K), 1);
      save();
    }
  }
  if (b.dataset.inv && S.investor && S.investor.state === 'offer') {
    if (b.dataset.inv === 'yes') { S.investor.state = 'active'; S.money += S.investor.amount; S.banner = { txt: `+${fmtN(S.investor.amount)} $ DE ${S.investor.name.toUpperCase()}`, life: 3 }; }
    else { S.investor = null; S.nextInvestor = S.t + 1200; }
    save();
  }
  if (b.dataset.upg) {
    const u = UPGRADES.find(x => x.id === b.dataset.upg), cost = upgCost(u);
    if (lvl(u.id) < u.max && upgOpen(u) && buy(cost)) { S.upg[u.id] = lvl(u.id) + 1; S.banner = { txt: `${u.name.toUpperCase()} → NIVEAU ${S.upg[u.id]}`, life: 2 }; save(); const id = u.id; offerUndo(u.name, cost, () => { S.upg[id] = Math.max(0, lvl(id) - 1); }); }
  }
  if (b.id === 'btn-reset') {
    if (resetArmed > Date.now()) { try { localStorage.removeItem(SAVE_KEY); } catch {} newGame(); S.started = true; resetArmed = 0; menuOpen = false; $('menu').classList.add('hidden'); save(); }
    else resetArmed = Date.now() + 3000;
  }
  renderMenu();
});

// Graphique : clients (cyan) et argent (vert) sur les 48 dernières heures de jeu, chaque courbe à sa propre échelle
function chartSVG() {
  const H = S.hist; if (H.length < 2) return `<p class="opt">Le graphique apparaît après 2 heures de jeu (30 s).</p>`;
  const W = 340, Hh = 110, pad = 6;
  const line = (k, color) => {
    const vals = H.map(p => p[k]), mn = Math.min(...vals), mx = Math.max(...vals), span = mx - mn || 1;
    const pts = vals.map((v, i) => `${(pad + i / (vals.length - 1) * (W - 2 * pad)).toFixed(1)},${(Hh - pad - (v - mn) / span * (Hh - 2 * pad)).toFixed(1)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  };
  const last = H[H.length - 1], first = H[0];
  return `<div class="chart"><svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none">` +
    [0.25, 0.5, 0.75].map(f => `<line x1="0" x2="${W}" y1="${Hh * f}" y2="${Hh * f}" stroke="#1B2648" stroke-width="1"/>`).join('') +
    line(1, '#00FFAA') + line(0, '#00DCFF') + `</svg>` +
    `<div class="legend"><span class="c">● Clients ${fmtN(first[0])} → ${fmtN(last[0])}</span><span class="m">● Argent ${fmtN(first[1])} → ${fmtN(last[1])} $</span></div>` +
    `<small>${H.length} dernières heures de jeu</small></div>` + incomeChart();
}
function incomeChart() {                       // barres : argent net gagné à chaque heure de jeu
  const H = S.hist.filter(p => p[2] != null); if (H.length < 3) return '';
  const inc = H.slice(1).map((p, i) => Math.max(0, p[2] - H[i][2])), mx = Math.max(...inc, 1), W = 340, Hh = 80, bw = W / inc.length;
  const avg = inc.reduce((a, b) => a + b, 0) / inc.length;
  return `<div class="chart"><svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none">` +
    inc.map((v, i) => `<rect x="${(i * bw + 1).toFixed(1)}" y="${(Hh - v / mx * (Hh - 4)).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${(v / mx * (Hh - 4)).toFixed(1)}" rx="1.5" fill="${i === inc.length - 1 ? '#FFB020' : '#00FFAA'}" opacity="${i === inc.length - 1 ? 1 : 0.65}"/>`).join('') +
    `</svg><div class="legend"><span class="m">● Revenus par heure de jeu (net)</span><span>moy. ${fmtN(avg)} $</span></div></div>`;
}

// ---------- Tutoriel (premier lancement) ----------
const TUTO = [
  { txt: 'Bienvenue, gérant ! Ton datacenter commence dans un garage. Les petits points qui arrivent d\'en haut sont des clients qui demandent quelque chose. Touche ton premier serveur.', target: () => ({ c: SLOTS[0].c, r: SLOTS[0].r }), done: () => S.selected === 0 },
  { txt: 'Chaque demande servie te rapporte de l\'argent. Mais un serveur qui travaille chauffe : touche la case sous lui pour poser un ventilateur.',
    target: () => ({ c: 1, r: 8 }), done: () => S.fans.length > 0 },
  { txt: 'Bien ! Le menu (en haut à droite) contient les améliorations, les objectifs et l\'aide. Astuce : sur chaque élément, le bouton C\'EST QUOI ? explique à quoi il sert.', target: null, done: () => menuOpen },
  { txt: 'Achète ta première amélioration dans l\'onglet AMÉLIO. du menu (Marketing, par exemple).', target: null, done: () => upgTotal() >= 1 || S.t > 900 },
  { txt: 'Ton but : servir toujours plus de clients et agrandir ta salle jusqu\'au grand hall. Elle continue de tourner même jeu fermé. Bonne chance !', target: null, done: () => S.tutoTimer > 7 },
];
// Astuces : une bulle la première fois qu'une mécanique devient utile (après le tutoriel)
const TIPS = [
  { id: 'thermal', when: () => S.stats.maxTemp > 60,                    txt: 'Astuce : le bouton thermomètre (à droite des jauges) montre où la salle chauffe.' },
  { id: 'more',    when: () => srvCount() >= 2,                           txt: 'Astuce : le bouton ⋯ d\'un serveur permet de changer son type (BDD, GPU…) ou de le vendre.' },
  { id: 'move',    when: () => S.fans.length + S.upses.length + S.acs.length + S.solars.length + S.caches.length >= 1, txt: 'Astuce : touche un équipement puis DÉPLACER pour le poser ailleurs, sans le revendre.' },
  { id: 'wear',    when: () => S.servers.some(sv => sv && sv.wear >= 40), txt: 'Les serveurs s\'usent avec la chaleur et le travail : touche-les pour un ENTRETIEN avant la panne.' },
  { id: 'missions', when: () => S.t > 600,                                txt: 'Chaque jour, 3 missions rapportent de l\'argent : Menu → Objectifs.' },
  { id: 'throttle', when: () => S.stats.crashes >= 3 && !lvl('throttle'), txt: 'Ça surchauffe souvent : l\'amélioration « Bridage thermique » évite les plantages.' },
  { id: 'solar',   when: () => S.solars.length > 0,                       txt: 'Panneau solaire : en PRIORITÉ SOLAIRE, ton courant gratuit passe avant le réseau et ta facture baisse.' },
  { id: 'export',  when: () => S.t > 1800,                                txt: 'Tu peux continuer ta partie sur un autre appareil : Menu → ⚙ → EXPORTER, puis IMPORTER là-bas.' },
  { id: 'world',   when: () => (S.rank || 0) >= 1,                        txt: 'Rang Startup ! Le nouveau bouton presse-papiers (à côté du menu) ouvre l\'écran GESTION : ton équipe, tes clients et les grands chantiers de ton datacenter.' },
  { id: 'shop',    when: () => META.points > 0,                           txt: 'Tu as des points de boutique : dépense-les dans la Boutique de bonus (Menu → Objectifs).' },
];
function checkTips() {
  if (catchup || S.tip || S.tuto == null || S.tuto < TUTO.length) return;
  S.tipsSeen = S.tipsSeen || [];
  const t = TIPS.find(x => !S.tipsSeen.includes(x.id) && x.when());
  if (t) { S.tipsSeen.push(t.id); S.tip = t.txt; sfx('tap'); }
}
function stepTuto(dt) {
  if (S.tip || S.tuto == null || S.tuto >= TUTO.length) {
    if (S.tip) { $('tuto').hidden = false; $('tuto-skip').textContent = 'OK'; if ($('tuto-txt').textContent !== T(S.tip)) $('tuto-txt').textContent = T(S.tip); }
    else $('tuto').hidden = true;
    return;
  }
  const st = TUTO[S.tuto];
  if (S.tuto === TUTO.length - 1) S.tutoTimer = (S.tutoTimer || 0) + dt;
  if (st.done()) { S.tuto++; S.tutoTimer = 0; sfx('tap'); save(); return; }
  $('tuto').hidden = false;
  if ($('tuto-txt').textContent !== T(st.txt)) $('tuto-txt').textContent = T(st.txt);
}
function drawTutoTarget() {
  if (S.tuto == null || S.tuto >= TUTO.length) return;
  const st = TUTO[S.tuto]; if (!st.target) return;
  const { c, r } = st.target(), p = 0.5 + 0.5 * Math.sin(performance.now() / 200);
  ctx.strokeStyle = `rgba(0,255,170,${0.5 + 0.5 * p})`; ctx.lineWidth = 3; ctx.shadowColor = '#00FFAA'; ctx.shadowBlur = k(14);
  ctx.beginPath(); ctx.roundRect(X(c) - k(4 + p * 4), Y(r) - k(4 + p * 4), cell + k(8 + p * 8), cell + k(8 + p * 8), k(12)); ctx.stroke(); ctx.shadowBlur = 0;
}
$('tuto-skip').addEventListener('click', () => { if (S.tip) { S.tip = null; save(); return; } S.tuto = TUTO.length; $('tuto-skip').textContent = 'OK'; save(); });

// ---------- Sauvegarde + temps hors ligne ----------
const SAVE_KEY = 'surchauffe-v3';
function serialize() {
  return {
    v: 1, savedAt: Date.now(), t: S.t, money: S.money, users: S.users, rep: S.rep, mode: S.mode, upg: S.upg,
    processed: S.processed, lost: S.lost, stats: S.stats, nextEvent: S.nextEvent, firewall: S.firewall,
    viral: S.viral, heatwave: S.heatwave, expanded: S.expanded, stage: stage(), goalsDone: S.goalsDone, contracts: contracts(), investor: S.investor || null, nextInvestor: S.nextInvestor || 0, rival: S.rival || null, nextContract: S.nextContract, hist: S.hist, tuto: S.tuto,
    servers: S.servers.map(sv => sv && { off: sv.off, processed: sv.processed, crashed: sv.crashed, level: sv.level || 1, kind: sv.kind || 'std', earned: Math.round(sv.earned || 0), refurb: !!sv.refurb, liquid: !!sv.liquid, wear: Math.round((sv.wear || 0) * 100) / 100, broken: !!sv.broken, brokenFor: sv.brokenFor || 0 }), wearSeen: !!S.wearSeen, dbHint: !!S.dbHint, aiHint: !!S.aiHint, daily: S.daily || null, world: S.world ? { ...S.world, last: {} } : null, rank: S.rank || 0, seed: S.seed, rngState: S.rngState, hard: !!S.hard, challenge: S.challenge || null, challengeDone: !!S.challengeDone, plan: S.plan || null, journal: (S.journal || []).slice(-80), rd: S.rd || 0, rdAcc: S.rdAcc || 0, research: S.research || [], loan: S.loan || null, insured: !!S.insured, tarif: S.tarif || 1, focus: S.focus || null, endless: S.endless || null, endlessN: S.endlessN || 0, weekly: S.weekly || null, lb2Type: S.lb2Type || null, tipsSeen: S.tipsSeen || [], dc: S.dc ? { racks: S.dc.racks, served: S.dc.served || 0, regions: S.dc.regions || 0 } : null, lastCrash: S.lastCrash || 0, lastTrip: S.lastTrip || 0, typesSeen: S.typesSeen || [],
    fans: S.fans.map(f => ({ c: f.c, r: f.r, speed: f.speed, manual: !!f.manual, filter: !!f.filter, blocked: !!f.blocked, paid: f.paid })),
    upses: S.upses.map(u => ({ c: u.c, r: u.r, charge: u.charge, paid: u.paid })),
    acs: S.acs.map(a => ({ c: a.c, r: a.r, on: a.on, paid: a.paid })), solars: S.solars.map(o => ({ c: o.c, r: o.r, paid: o.paid })), caches: S.caches.map(o => ({ c: o.c, r: o.r, paid: o.paid })), gear: (S.gear || []).map(g => ({ kind: g.kind, c: g.c, r: g.r, paid: g.paid, fuel: g.fuel })),
    power: { cap: S.power.cap, upgrades: S.power.upgrades, tripped: S.power.tripped, autoClear: !!S.power.autoClear, outage: S.power.outage, solarFirst: S.power.solarFirst !== false },
    T: S.T.map(t => Math.round(t * 10) / 10),
    ext: extSave(),
  };
}
let importing = false;
function save() { if (importing || catchup || !S || !S.started) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(serialize())); } catch {} }
function load() {
  let d; try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch {}
  if (!d || d.v !== 1) return null;
  newGame();
  Object.assign(S, { t: d.t, money: d.money, users: d.users, rep: d.rep, mode: d.mode, upg: d.upg || {}, processed: d.processed, lost: d.lost,
    stats: { ...S.stats, ...d.stats }, nextEvent: d.nextEvent, firewall: d.firewall, viral: d.viral || 0, heatwave: d.heatwave || 0,
    expanded: !!d.expanded, stage: d.stage != null ? d.stage : (d.expanded ? 1 : 0), goalsDone: d.goalsDone || [], contracts: d.contracts || (d.contract ? [{ id: 'old', trait: 'patient', penalty: 0, ...d.contract }] : []), investor: d.investor || null, nextInvestor: d.nextInvestor || 0, rival: d.rival || null, nextContract: d.nextContract || CONTRACT.first, hist: d.hist || [], tuto: d.tuto == null ? 99 : d.tuto, typesSeen: d.typesSeen || [], wearSeen: !!d.wearSeen, dbHint: !!d.dbHint, aiHint: !!d.aiHint, daily: d.daily || null, world: d.world || null, rank: d.rank || 0, seed: d.seed || '0', rngState: d.rngState || seedOf(d.seed || '0'), hard: !!d.hard, challenge: d.challenge || null, challengeDone: !!d.challengeDone, plan: d.plan || null, journal: d.journal || [], rd: d.rd || 0, rdAcc: d.rdAcc || 0, research: d.research || [], loan: d.loan || null, insured: !!d.insured, tarif: d.tarif || 1, focus: d.focus || null, endless: d.endless || null, endlessN: d.endlessN || 0, weekly: d.weekly || null, lb2Type: d.lb2Type || null, tipsSeen: d.tipsSeen || [], dc: d.dc ? { racks: d.dc.racks, served: d.dc.served || 0, regions: d.dc.regions || 0, tokens: 0 } : null, lastCrash: d.lastCrash || 0, lastTrip: d.lastTrip || 0 });
  S.servers = d.servers.map(x => x && Object.assign(newServer(), x));
  while (S.servers.length < SLOTS.length) S.servers.push(null);
  S.fans = d.fans.map(f => ({ kind: 'fan', angle: 0, ...f }));
  S.upses = d.upses.map(u => ({ kind: 'ups', ...u }));
  S.acs = (d.acs || []).map(a => ({ kind: 'ac', warm: 0, ...a })); S.solars = (d.solars || []).map(o => ({ kind: 'solar', ...o })); S.caches = (d.caches || []).map(o => ({ kind: 'cache', ...o })); S.gear = d.gear || [];
  Object.assign(S.power, d.power);
  if (d.T && d.T.length === S.T.length) S.T = d.T;
  if (d.ext) Object.assign(S, d.ext);
  floorCache = null;
  S.started = true;
  return d.savedAt;
}

// Simulation accélérée du temps passé loin du jeu : exactement les mêmes règles qu'en jeu
let catchup = null;
function startCatchup(seconds) {
  if (seconds < 5) return;
  // les événements en cours s'arrêtent : l'absence se passe au calme
  S.viral = 0; S.heatwave = 0; S.ddos = null; S.bad = []; S.pending = null; S.vip = null; S.servers.forEach(sv => sv && (sv.bug = 0));
  if (S.power.outage > 0) { S.power.outage = 0; if (S.power.tripped && S.power.autoClear) { S.power.tripped = false; S.power.autoClear = false; } }
  const goals0 = S.goalsDone.length; const before = { money: S.money, users: S.users, processed: S.processed, lost: S.lost, rep: S.rep, stats: { ...S.stats } };
  catchup = { total: seconds, done: 0, before, log: [], lastBanner: S.banner };
  popups.push = () => 0;                 // aucune animation à préparer pour des heures déjà passées
  if (seconds >= 8 * 3600) S.longAway = true;
  $('overlay').classList.remove('hidden');
  $('ov-btn').hidden = true;
  catchupChunk();
}
const OFFLINE_STATS = ['earned', 'bills', 'crashes', 'trips', 'ddosBlocked', 'ddosTotal', 'repairs', 'breakdowns', 'cacheHits', 'throttles', 'contractsDone', 'contractsFailed'];
function offlineSnap() {
  const v = { money: S.money, processed: S.processed, lost: S.lost, users: S.users, dcServed: S.dc ? S.dc.served || 0 : 0 };
  for (const k of OFFLINE_STATS) v[k] = S.stats[k] || 0;
  return { v };
}
function catchupChunk() {
  const C2 = catchup, dt = Math.min(C2.total, CFG.offline.fullSim) > 7200 ? 0.5 : 0.2, t0 = performance.now();   // longue absence : pas de 0,5 s (même résultat, 2,5× plus rapide)
  // Seules les 10 premières minutes sont simulées en détail ; la suite continue au rythme mesuré
  // pendant les 5 dernières minutes simulées — mêmes gains, calcul quasi instantané.
  const SIM = CFG.offline.fullSim, sim = Math.min(C2.total, SIM);
  while (C2.done < sim && performance.now() - t0 < 120) {  // gros paquets de calcul : l'écran derrière n'est pas redessiné pendant ce temps
    const h = Math.min(dt, sim - C2.done); step(h); C2.done += h;
    if (S.rep < C2.before.rep && !(S.world && S.world.last && S.world.last.u > 0.02)) S.rep = C2.before.rep;   // hors ligne, la salle ne fait plus baisser la satisfaction
    if (C2.total > SIM && !C2.snap && C2.done >= SIM / 2) C2.snap = offlineSnap();
    if (S.banner && S.banner !== C2.lastBanner) {          // tout ce qui s'affiche en bandeau devient une ligne du journal
      const txt = S.banner.txt;
      if (!/^DANS \d|^NOUVEAU CONTRAT|^NOUVEAU TYPE|^FIN DE LA|^UN SERVEUR S'USE|^COUPURE : SITE/.test(txt) && (!C2.log.length || C2.log[C2.log.length - 1][1] !== txt))
        C2.log.push([`J${dayNumber()} ${String(Math.floor(hourOfDay())).padStart(2, '0')} h`, txt, !!S.banner.bad]);
    }
    C2.lastBanner = S.banner;
  }
  popups.length = 0; S.particles = []; flash = 0;
  $('ov-title').textContent = companyName().toUpperCase();
  $('ov-text').textContent = `Ton usine tourne en accéléré : ${fmtDur(C2.done)} / ${fmtDur(sim)}` + (C2.total > sim ? `\n(puis ${fmtDur(C2.total - sim)} au même rythme)` : '') + `\n\n${C2.tipTxt || (C2.tipTxt = T(LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)]))}`;
  $('ov-prog').hidden = false; $('ov-prog-bar').style.width = (C2.done / sim * 100).toFixed(1) + '%';
  if (C2.done < sim) { setTimeout(catchupChunk, 0); return; }
  if (C2.total > C2.done) {                    // extrapolation du reste de l'absence
    const now = offlineSnap(), span = C2.done - SIM / 2, extra = C2.total - C2.done, f = extra / span;
    for (const k in now.v) {
      const inc = (now.v[k] - C2.snap.v[k]) * f;
      if (k === 'users') { const capC = roomClients() + worldFlow().cap, inc2 = Math.max(-0.1 * S.users, (W().net || 0) * extra);   // croissance du modèle (réputation, capacité), sans le bruit des 10 min mesurées
        S.users = Math.max(CFG.users.min, inc2 > 0 ? Math.min(S.users + inc2, Math.max(S.users, capC * 1.05)) : S.users + inc2); }
      else if (k === 'money') S.money += inc; else if (k === 'processed') S.processed += inc; else if (k === 'lost') S.lost += inc;
      else if (k === 'dcServed') { if (S.dc) S.dc.served = (S.dc.served || 0) + inc; } else S.stats[k] = (S.stats[k] || 0) + inc;
    }
    for (const k of ['processed', 'lost']) S[k] = Math.round(S[k]);
    for (const k of OFFLINE_STATS) if (S.stats[k] != null) S.stats[k] = Math.round(S.stats[k]);
    S.t += extra; C2.extrapolated = extra; C2.done = C2.total;
  }
  const b = C2.before, st = S.stats, du = S.users - b.users, d = k => (st[k] || 0) - (b.stats[k] || 0);
  const broken = S.servers.filter(sv => sv && sv.broken).length;
  $('ov-text').textContent = T(
    `Absent ${fmtDur(C2.total)} (${fmtN(C2.total / CFG.dayLength)} jour(s) de jeu)` + (C2.extrapolated > 60 ? `\n${fmtDur(CFG.offline.fullSim)} simulées en détail, la suite au même rythme` : '') + `\n\n` +
    `Argent : ${S.money - b.money >= 0 ? '+' : ''}${fmtN(S.money - b.money)} $` + (d('bills') > 0 ? ` (dont ${fmtN(d('bills'))} $ de factures)` : '') + `\n` +
    `Revenus : ≈ ${fmtN(Math.max(0, (S.money - b.money) / C2.total * 3600))} $/h\n` +
    `Clients : ${du >= 0 ? '+' : '−'}${fmtN(Math.abs(du))} (${fmtN(S.users)})\n` +
    `Requêtes : ${fmtN(S.processed - b.processed)} traitées, ${fmtN(S.lost - b.lost)} perdues\n` +
    `Satisfaction : ${Math.round(b.rep)} % → ${Math.round(S.rep)} %` +
    (S.power.tripped && !S.power.autoClear ? '\n\nLE SITE EST HORS LIGNE : réarme le tableau électrique !' : '') +
    (broken ? `\n\n${broken} SERVEUR(S) EN PANNE : touche-les pour les réparer !` : ''));
  // bilan chiffré + journal des événements
  const tally = [
    d('trips') && `⚡ Disjoncteur sauté ${d('trips')} fois`, d('crashes') && `🔥 ${d('crashes')} surchauffe(s)`, d('throttles') && `🌡 ${d('throttles')} bridage(s) pour éviter la surchauffe`, d('crashes') > 20 && !lvl('throttle') && `💡 Astuce : l'amélioration « Bridage thermique » évite ces plantages`,
    d('breakdowns') && `🔧 ${d('breakdowns')} panne(s) d'usure`, d('repairs') && `🛠 ${d('repairs')} réparation(s)`,
    d('ddosTotal') && `🛡 Attaques : ${d('ddosBlocked')} bloquées sur ${d('ddosTotal')}`,
    (d('contractsDone') || d('contractsFailed')) && `📄 Contrats : ${d('contractsDone')} réussi(s), ${d('contractsFailed')} rompu(s)`,
    d('cacheHits') && `💾 ${fmtN(d('cacheHits'))} réponses servies par le cache`,
  ].filter(Boolean);
  // journal regroupé : un événement répété n'apparaît qu'une fois, avec son nombre et sa dernière date
  const log = C2.log, groups = new Map();
  log.forEach(([w, t, bad], n) => { const g = groups.get(t) || { t, bad, count: 0 }; g.count++; g.last = w; g.n = n; groups.set(t, g); });
  const MAXL = 14, list = [...groups.values()].sort((a, b) => b.n - a.n).slice(0, MAXL);
  const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const nice = t => esc((t.charAt(0) + t.slice(1).toLowerCase()).replace(/°c/g, '°C').replace(/ddos/g, 'DDoS'));
  $('ov-goals').innerHTML = tally.map(x => `<li>${esc(T(x))}</li>`).join('') +
    (log.length ? `<li class="sep">Journal · ${groups.size} type(s) d'événement${groups.size > MAXL ? ` (${MAXL} plus récents)` : ''}</li>` +
      list.map(g => `<li class="${g.bad ? 'bad' : 'ok'}">${g.count > 1 ? `<b class="cnt">×${g.count}</b> ` : ''}${nice(g.t)} <span>${g.count > 1 ? 'dernier ' : ''}${g.last}</span></li>`).join('') : '');
  $('ov-goals').hidden = true; $('ov-more').hidden = !(tally.length || log.length); $('ov-more').textContent = 'VOIR LE DÉTAIL';
  if (S.goalsDone.length > (C2.goals0 || 0) || S.users > C2.before.users * 1.1) notify(`Pendant ton absence : ${fmtN(S.users - C2.before.users)} clients en plus${S.goalsDone.length > (C2.goals0 || 0) ? ` et ${S.goalsDone.length - C2.goals0} objectif(s) atteint(s)` : ''}`);
  $('ov-prog').hidden = true;
  popups.push = pushPopup;
  $('ov-btn').textContent = 'CONTINUER'; $('ov-btn').hidden = false;
  catchup = null; save();
  if (S.winPending) setTimeout(showWin, 300);
}
const fmtDur = s => s >= 86400 ? `${Math.floor(s / 86400)} j ${Math.floor(s % 86400 / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min${s % 60 >= 1 ? ` ${Math.floor(s % 60)} s` : ''}` : `${Math.floor(s)} s`;

$('ov-btn').addEventListener('click', () => {
  $('ov-goals').hidden = true;
  if (!$('ov-name').hidden) { META.company = ($('ov-name').value.trim() || 'Mon Hébergeur').slice(0, 24); saveMeta(); $('ov-name').hidden = true; }
  $('overlay').classList.add('hidden'); S.running = true; S.started = true; save();
});
const companyName = () => (OPTS.streamer ? 'Mon entreprise' : META.company || 'Mon Hébergeur');
// téléphone verrouillé / appli en arrière-plan : on sauvegarde, et au retour on rattrape le temps écoulé
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); save(); }
  else if (hiddenAt && !catchup) { const gone = (Date.now() - hiddenAt) / 1000; hiddenAt = 0; last = performance.now(); startCatchup(gone); }
});
window.addEventListener('pagehide', save);
setInterval(save, 5000);

// ---------- Boucle ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!catchup && gameSpeed > 0) { let acc = dt * gameSpeed; while (acc > 0) { const h = Math.min(0.02, acc); step(h); acc -= h; } }
  if (undo && performance.now() > undo.until) { undo = null; $('undo').hidden = true; }
  if (!catchup) { if (!OPTS.eco || (ecoSkip = !ecoSkip)) { draw(dt); if (S.started) { drawAmbience(); drawExt(); drawTutoTarget(); } drawFPS(); } if (S.started) stepTuto(dt); updateHud(); extHud(); extUI(); stepUIWatch(); }   // pendant le rattrapage, l'écran est caché : on ne dessine rien
  requestAnimationFrame(loop);
}

// (le démarrage est tout en bas du fichier, après les extensions)

// =====================================================================================
// ===================== EXTENSIONS (lots de la liste des 200 améliorations) =====================
// =====================================================================================
function upgOpen(u) { return (S.rank || 0) >= (u.rank || 0); }
function hq2Cap() { return S && S.upg ? lvl('hq2') * 25000 : 0; }
function aisleOK(i) {                              // allée bien rangée : tous les serveurs d'une rangée du même type
  const list = SLOTS.map((sl, j) => (sl.row === SLOTS[i].row && slotOpen(j) ? S.servers[j] : null)).filter(Boolean);
  return list.length >= 3 && list.every(sv => (sv.kind || 'std') === (list[0].kind || 'std'));
}
function bottleneck() {                            // ce qui limite le débit de la salle
  const L = [['la fibre', fiberCap()], ['le load balancer', lbRateN()], ['le réseau interne (switchs)', netCap()], ['les serveurs', capacity() / 2.5]];
  const need = effectiveRate(); const m = L.reduce((a, b) => (b[1] < a[1] ? b : a));
  if (computeDemand() > supplyNow() * 0.95) return 'l\'électricité';
  return need > m[1] * 0.9 ? m[0] : null;
}
let chestHinted = false;
function stepExt(dt) {
  if (popups.length > 40) popups.splice(0, popups.length - 40);
  if (S.particles.length > 300) S.particles.splice(0, S.particles.length - 300);
  (S.evts || []).forEach(e => { if (e.id === 'ransom' && e.until <= S.t) unlockRansom(e); });
  stepFinance(dt); stepDeals(dt); stepMarket(dt); stepTeam(dt); stepEvts(dt); stepProgress(dt);
  if (!catchup && !chestHinted && S.started && S.t > 20 && chestReady()) { chestHinted = true; S.banner = { txt: 'LE COFFRE DU JOUR T\'ATTEND : MENU → $', life: 4 }; }
  // 5. serveur éteint depuis longtemps
  if (!catchup) S.servers.forEach((sv, i) => { if (!sv) return; sv.offFor = sv.off ? (sv.offFor || 0) + dt : 0;
    if (sv.offFor > 120 && !sv.offWarned) { sv.offWarned = true; S.banner = { txt: `LE SERVEUR ${i + 1} EST ÉTEINT DEPUIS 2 MIN : RALLUME-LE OU VENDS-LE`, life: 4 }; }
    if (!sv.off) sv.offWarned = false; });
  if (!catchup && S.world && S.world.last && S.world.last.per) for (const reg in S.world.last.per) { const pr = S.world.last.per[reg];
    const RW = S.world.regWarn = S.world.regWarn || {}; if (pr.cap > 0 && pr.dem / pr.cap > 0.9 && S.t - (RW[reg] == null ? -1e9 : RW[reg]) > 600) { RW[reg] = S.t; S.banner = { txt: `${REGIONS[reg].name.toUpperCase()} : DATACENTERS CHARGÉS À ${Math.round(pr.dem / pr.cap * 100)} % — AJOUTE DES BAIES`, life: 4, bad: true }; } }
  if (!catchup && !S.aisleSeen && S.servers.some((sv, i) => sv && aisleOK(i))) { S.aisleSeen = true; S.banner = { txt: 'ALLÉE BIEN RANGÉE : SERVEURS DU MÊME TYPE SUR UNE RANGÉE = −10 % DE CHALEUR', life: 4.5 }; }
}
function zone3(c, r, col) {                       // zone 3×3 d'un ventilateur
  ctx.fillStyle = col; ctx.strokeStyle = col.replace(/[\d.]+\)$/, '0.9)'); ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
  ctx.fillRect(X(c - 1), Y(r - 1), cell * 3, cell * 3); ctx.strokeRect(X(c - 1) + 1, Y(r - 1) + 1, cell * 3 - 2, cell * 3 - 2); ctx.setLineDash([]);
}
function drawExt() {
  // 8. aperçu de la zone refroidie avant de poser un ventilateur  / 9. pendant le glisser
  if (S.build && !$('build').classList.contains('hidden')) zone3(S.build.c, S.build.r, 'rgba(0,220,255,.10)');
  if (drag && drag.on && drag.o.kind === 'fan') zone3(drag.c, drag.r, 'rgba(0,220,255,.12)');
  // 3. pendant les 10 premières minutes : on montre l'emplacement libre que tu peux acheter
  if (S.t < 600 && S.tuto >= TUTO.length && !S.tip) {
    const i = S.servers.findIndex((sv, j) => !sv && slotOpen(j));
    if (i >= 0 && S.money >= slotPrice(i, 'std')) { const p = 0.5 + 0.5 * Math.sin(performance.now() / 220);
      ctx.strokeStyle = `rgba(0,255,170,${0.4 + 0.5 * p})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(X(SLOTS[i].c) - k(4 + p * 4), Y(SLOTS[i].r) - k(4 + p * 4), cell + k(8 + p * 8), cell + k(8 + p * 8), k(12)); ctx.stroke();
      label('↓', X(SLOTS[i].c) + cell / 2, Y(SLOTS[i].r) - k(14 + p * 6), '#00FFAA', k(22)); }
  }
}
let extHudAt = 0;
function extHud() {                               // 2. barre « prochaine étape » sous les jauges
  const now = performance.now(); if (now - extHudAt < 500) return; extHudAt = now;
  const el = $('nextbar'); if (!el) return;
  const rk = S.rank || 0, nx = RANKS[rk + 1], g = GOALS.find(x => !S.goalsDone.includes(x.id)), bn = bottleneck();
  const parts = [];
  if (nx) parts.push(`Rang ${nx.name} : ${fmtN(S.users)} / ${fmtN(nx.at)}`);
  if (g) parts.push(`Objectif : ${g.txt}`);
  if (bn) parts.push(`<b>Goulot : ${bn}</b>`);
  if (MOUSE) parts.push(`${fmtN(incomePerHour())} $/h`);
  if ((S.rank || 0) >= 1 && alertLevel() !== 'vert') parts.unshift(`<b>Alerte ${alertLevel()}</b>`);
  const html = parts.join(' · '); if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}
function bestFanSpot() {                          // 7. case libre qui refroidit le plus
  let best = null, bv = -1;
  for (let c = 0; c < COLS(); c++) for (let r = 0; r < ROWS(); r++) {
    if (isReserved(c, r) || occupied(c, r)) continue;
    let v = 0; for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) { const cc = c + dc, rr2 = r + dr; if (cc >= 0 && rr2 >= 0 && cc < COLS() && rr2 < ROWS()) v += Math.max(0, tempAt(cc, rr2) - 30); }
    if (v > bv) { bv = v; best = [c, r]; }
  }
  return bv > 0 ? best : null;
}
const coldFans = () => S.fans.filter(f => { let t = 0; for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) { const cc = f.c + dc, rr2 = f.r + dr; if (cc >= 0 && rr2 >= 0 && cc < COLS() && rr2 < ROWS()) t = Math.max(t, tempAt(cc, rr2)); } return t < 30; });
function nextUpgList() { return UPGRADES.filter(u => lvl(u.id) < u.max && upgOpen(u)).sort((a, b) => upgCost(a) - upgCost(b)); }
function roomTools() {
  const spot = bestFanSpot(), cold = coldFans(), row1 = [0, 1, 2, 3].map(i => S.servers[i]), canCopy = S.expanded && [4, 5, 6, 7].some((j, n) => !S.servers[j] && row1[n]);
  const ups = nextUpgList(); let tot = 0, n = 0; for (const u of ups) if (tot + upgCost(u) <= S.money) { tot += upgCost(u); n++; }
  return `<div class="goal"><div class="goal-top"><b>Outils de la salle</b><span></span></div>` +
    `<div class="perk"><div><b>Tout améliorer d'un niveau</b><small>Achète ${n} amélioration(s), de la moins chère à la plus chère, tant que tu as l'argent.</small></div><button data-x="upall" ${n ? '' : 'disabled'}>${n ? fmtN(tot) + ' $' : '—'}</button></div>` +
    `<div class="perk"><div><b>Ventilateur au meilleur endroit</b><small>${spot ? `Pose un ventilateur là où la salle chauffe le plus (case ${spot[0] + 1},${spot[1] + 1}).` : 'Rien ne chauffe assez pour l\'instant.'}</small></div><button data-x="autofan" ${spot && S.money >= fanPrice() ? '' : 'disabled'}>${fmtN(fanPrice())} $</button></div>` +
    (cold.length ? `<div class="perk"><div><b>Vendre les ventilateurs inutiles</b><small>${cold.length} ventilateur(s) dans une zone sous 30 °C. Revendus à 50 %.</small></div><button data-x="sellfans">VENDRE</button></div>` : '') +
    (S.expanded ? `<div class="perk"><div><b>Copier la rangée 1 sur la rangée 2</b><small>Achète les mêmes types de serveurs sur les emplacements vides du bas.</small></div><button data-x="copyrow" ${canCopy ? '' : 'disabled'}>COPIER</button></div>` : '') + `</div>`;
}
function roomReport() {                           // 20. rapport de la salle
  const list = S.servers.map((sv, i) => sv ? { i, e: sv.earned || 0, t: tempAt(SLOTS[i].c, SLOTS[i].r) } : null).filter(Boolean);
  if (!list.length) return [];
  const best = list.reduce((a, b) => (b.e > a.e ? b : a)), hot = list.reduce((a, b) => (b.t > a.t ? b : a));
  return [['Serveur le plus rentable', `n° ${best.i + 1} (${fmtN(best.e)} $)`], ['Serveur le plus chaud', `n° ${hot.i + 1} (${Math.round(hot.t)} °C)`], ['Goulot d\'étranglement', bottleneck() || 'aucun']];
}
$('menu-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-x]'); if (!b || b.disabled) return;
  const x = b.dataset.x;
  if (x === 'upall') { let n = 0; for (const u of nextUpgList()) { const c = upgCost(u); if (S.money >= c) { S.money -= c; S.upg[u.id] = lvl(u.id) + 1; n++; } } if (n) { sfx('buy'); S.banner = { txt: `${n} AMÉLIORATION(S) ACHETÉE(S)`, life: 2.5 }; } }
  if (x === 'autofan') { const sp = bestFanSpot(); if (sp && buy(fanPrice())) { const p = fanPrice(); S.fans.push({ kind: 'fan', c: sp[0], r: sp[1], speed: 3, angle: 0, filter: true, paid: p }); burst(sp[0] + 0.5, sp[1] + 0.5, C.cyan); } }
  if (x === 'sellfans') { let back = 0; for (const f of coldFans()) { S.fans.splice(S.fans.indexOf(f), 1); back += Math.round((f.paid || CFG.fan.price) * sellRatio()); } S.money += back; S.banner = { txt: `VENTILATEURS REVENDUS : +${fmtN(back)} $`, life: 2.5 }; }
  if (x === 'copyrow') { let n = 0; [4, 5, 6, 7].forEach((j, m) => { const src = S.servers[m]; if (!S.servers[j] && src) { const kd = src.kind || 'std', p = slotPrice(j, kd); if (S.money >= p) { S.money -= p; S.servers[j] = Object.assign(newServer(), { kind: kd }); n++; } } }); if (n) { sfx('buy'); S.banner = { txt: `${n} SERVEUR(S) COPIÉ(S) SUR LA RANGÉE 2`, life: 2.5 }; } }
  save(); renderMenu();
});

// champs ajoutés par les extensions, sauvegardés à part
const EXT_KEYS = ['won', 'fin', 'offers', 'savings', 'bigLoan', 'fixedEnergy', 'days', 'h7', 'h7Acc', 'kHist', 'trialUntil', 'referral', 'loyal', 'priceWar', 'shortage', 'nextShort', 'finDay', 'finDayStart', 'aisleSeen',
  'ceo', 'board', 'auto', 'remote', 'alert', 'evts', 'plans', 'crisisLog', 'freq', 'nextEvt', 'evQueue', 'collect', 'parcours', 'runLog', 'careerMark', 'lastBig', 'zen', 'sandbox', 'challengeFailed', 'logo', 'prestige', 'collect', 'streak', 'bestScore', 'started7', 'zen', 'sandbox', 'scenario', 'qres', 'runLog'];
function extSave() { const o = {}; for (const k of EXT_KEYS) if (S[k] !== undefined) o[k] = S[k]; return o; }
// ---------- Lot B : datacenters et carte ----------
function latency(c) { const R = Math.PI / 180, a = Math.sin((c.lat - 48.85) * R / 2) ** 2 + Math.cos(48.85 * R) * Math.cos(c.lat * R) * Math.sin((c.lon - 2.35) * R / 2) ** 2; return Math.max(2, Math.round(6371 * 2 * Math.asin(Math.sqrt(a)) / 100)); }
function dcIncome(d) {                             // $/s rapportés par ce datacenter (sa part du trafic servi dans sa région)
  const F = S.world && S.world.last && S.world.last.per ? S.world.last.per : null, pr = F && F[cityOf(d.city).reg]; if (!pr || !pr.cap) return 0;
  return pr.sv * dcCap(d) / pr.cap / CFG.users.perReq * gainPerReq() * 1.8 * 0.85;
}
function loadCurve(reg) {                          // 36. courbe de charge sur 24 h (heure locale)
  const pts = []; for (let hh = 0; hh <= 24; hh++) pts.push([hh, 0.7 + 0.35 * Math.cos(2 * Math.PI * (hh - 15) / 24)]);
  const W2 = 240, H2 = 34, P = pts.map(([x, y]) => `${(x / 24 * W2).toFixed(1)},${(H2 - (y - 0.3) / 0.8 * H2).toFixed(1)}`).join(' '), now = localHour(reg) / 24 * W2;
  return `<svg class="curve" viewBox="0 0 ${W2} ${H2 + 10}" preserveAspectRatio="none"><polyline points="${P}" fill="none" stroke="#A07CFF" stroke-width="1.5"/><line x1="${now.toFixed(1)}" y1="0" x2="${now.toFixed(1)}" y2="${H2}" stroke="#FFB020" stroke-width="1.5"/><text x="0" y="${H2 + 9}" fill="#5D6F99" font-size="8">0 h</text><text x="${W2 / 2 - 8}" y="${H2 + 9}" fill="#5D6F99" font-size="8">12 h</text><text x="${W2 - 22}" y="${H2 + 9}" fill="#5D6F99" font-size="8">24 h</text></svg>`;
}
const greenPrice = d => Math.round(dcPrice() * 0.15 + d.racks * 4000);
const secPrice = d => Math.round(50000 * Math.pow(6, d.sec || 0) * (1 + (S.rank || 0)));
const specPrice = () => Math.round(Math.max(1e5, dcPrice() * 0.05));
function dcExtraTop() { return ''; }
function dcExtraButtons(d, c) {
  const p5 = rackBatchPrice(5), p10 = rackBatchPrice(10);
  const perRack = dcIncome(d) / Math.max(1, d.racks), payback = perRack > 0 ? rackPrice2() / perRack : 0;
  return `<small class="opt">Une baie de plus se rembourse en ≈ ${payback ? fmtDur(payback) : '—'} · remise de 5 % par lot de 5, 10 % par lot de 10</small><div class="row2"><button data-dc="r5" ${S.money < p5 ? 'disabled' : ''}>+5 BAIES ${fmtN(p5)} $</button><button data-dc="r10" ${S.money < p10 ? 'disabled' : ''}>+10 BAIES ${fmtN(p10)} $</button></div>` +
    `<div class="row2"><button data-dc="spec" ${S.money < specPrice() ? 'disabled' : ''}>SPÉCIALITÉ → ${SPECS[nextSpec(d)].name.toUpperCase()} ${fmtN(specPrice())} $</button>` +
    ((d.sec || 0) < 3 ? `<button data-dc="sec" ${S.money < secPrice(d) ? 'disabled' : ''}>SÉCURITÉ ${fmtN(secPrice(d))} $</button>` : '<button disabled>SÉCURITÉ MAX</button>') + `</div>` +
    `<div class="row2">${d.green ? '<button disabled>ÉNERGIE VERTE ✓</button>' : `<button data-dc="green" ${S.money < greenPrice(d) ? 'disabled' : ''}>ÉNERGIE VERTE ${fmtN(greenPrice(d))} $</button>`}<button data-dc="name" class="ghost">RENOMMER</button></div>` +
    `<div class="row2"><span></span><button data-dc="close" class="ghost">${closeArmed === d.city && closeAt > Date.now() ? 'CONFIRMER LA FERMETURE' : `FERMER (+${fmtN(dcRefund(d))} $)`}</button></div>`;
}
const SPEC_ORDER = ['none', 'ia', 'stock', 'stream'];
const nextSpec = d => SPEC_ORDER[(SPEC_ORDER.indexOf(d.spec || 'none') + 1) % SPEC_ORDER.length];
function rackBatchPrice(n) { let t = 0; const R = totalRacks(); for (let i = 0; i < n; i++) t += Math.round(WCFG.rackPrice * Math.pow(WCFG.rackGrowth, R + i)); return Math.round(t * (n >= 10 ? 0.9 : n >= 5 ? 0.95 : 1)); }   // remise en gros : −5 % par 5, −10 % par 10
const dcRefund = d => Math.round((WCFG.dcPrices[Math.max(0, worldDCs().length - 1)] + rackBatchPrice(0)) * 0.5);
let closeArmed = null, closeAt = 0;
function dcExtraClick(b, d) {
  const a = b.dataset.dc;
  if (a === 'r5' || a === 'r10') { const n = a === 'r5' ? 5 : 10, p = rackBatchPrice(n); if (buy(p)) d.racks += n; }
  if (a === 'spec' && buy(specPrice())) { d.spec = nextSpec(d); S.banner = { txt: `${cityOf(d.city).name.toUpperCase()} : SPÉCIALITÉ ${SPECS[d.spec].name.toUpperCase()} (${SPECS[d.spec].txt})`, life: 3.5 }; }
  if (a === 'sec' && (d.sec || 0) < 3 && buy(secPrice(d))) d.sec = (d.sec || 0) + 1;
  if (a === 'green' && !d.green && buy(greenPrice(d))) { d.green = true; S.banner = { txt: 'ÉNERGIE VERTE : −40 % D\'ENTRETIEN SUR CE SITE', life: 3 }; }
  if (a === 'name') { const v = prompt('Nom du datacenter', d.name || 'Datacenter ' + cityOf(d.city).name); if (v != null) d.name = v.trim().slice(0, 28) || null; }
  if (a === 'close') {
    if (closeArmed === d.city && closeAt > Date.now()) { const back = dcRefund(d); S.world.dcs.splice(S.world.dcs.indexOf(d), 1); S.money += back; closeArmed = null; S.banner = { txt: `DATACENTER FERMÉ : +${fmtN(back)} $`, life: 3, bad: true }; }
    else { closeArmed = d.city; closeAt = Date.now() + 3000; }
  }
}
function autoRacks(n) {                           // 24. ajoute des baies là où la demande dépasse le plus la capacité
  let k2 = 0;
  for (; k2 < n; k2++) {
    const F = worldFlow(); let best = null, bv = -Infinity;
    for (const d of worldDCs()) { const pr = F.per[cityOf(d.city).reg]; const v = (pr.dem - pr.cap) / Math.max(1, pr.cap) - d.racks * 0.001; if (v > bv) { bv = v; best = d; } }
    if (!best || S.money < rackPrice2()) break; S.money -= rackPrice2(); best.racks++;
  }
  if (k2) { sfx('buy'); S.banner = { txt: `${k2} BAIE(S) AJOUTÉE(S) LÀ OÙ IL EN MANQUE`, life: 2.5 }; }
}
function dcListHTML() {                           // 38/40. comparatif et classement des sites
  const SK = { inc: x => x.inc, cap: x => x.cap, racks: x => x.d.racks }[dcSort] || (x => x.inc), L = worldDCs().map(d => ({ d, inc: dcIncome(d) - dcUpkeep(d), cap: dcCap(d) })).sort((a, b) => SK(b) - SK(a));
  if (!L.length) return '<p class="opt">Aucun datacenter pour l\'instant.</p>';
  return `<button data-dc="autoracks" class="wide" ${S.money < rackPrice2() ? 'disabled' : ''}>RÉPARTIR 10 BAIES LÀ OÙ IL EN MANQUE</button>` +
    `<table class="dclist"><tr><th>#</th><th>Site</th><th data-sort="racks">Baies${dcSort === 'racks' ? ' ▼' : ''}</th><th data-sort="cap">Capacité${dcSort === 'cap' ? ' ▼' : ''}</th><th data-sort="inc">Bénéfice/h${dcSort === 'inc' ? ' ▼' : ''}</th></tr>` +
    L.map((x, i) => `<tr data-city="${x.d.city}"><td>${i + 1}</td><td>${x.d.name || cityOf(x.d.city).name}${x.d.crisis ? ' ⚠' : ''}</td><td>${x.d.racks} · ${GENS[x.d.gen || 0].name}</td><td>${fmtN(x.cap)}</td><td class="${x.inc < 0 ? 'warn' : 'okc'}">${fmtN(x.inc * 3600)} $</td></tr>`).join('') + `</table><p class="opt">Touche une ligne pour ouvrir le site sur la carte.</p>`;
}
$('world-body').addEventListener('click', e => { const tr = e.target.closest('tr[data-city]'); if (tr) { wSel = tr.dataset.city; wTab = 'map'; renderWorld(); } });
// 21. zoom et déplacement sur la carte (molette, glisser, double-toucher)
(() => {
  const cv = $('world-map'); let dragM = null;
  cv.addEventListener('wheel', e => { e.preventDefault(); mapView.z = Math.max(1, Math.min(4, mapView.z * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); if (mapView.z === 1) { mapView.x = 0; mapView.y = 0; } }, { passive: false });
  cv.addEventListener('pointerdown', e => { dragM = { x: e.clientX, y: e.clientY, vx: mapView.x, vy: mapView.y }; mapDragged = false; });
  window.addEventListener('pointermove', e => {
    if (dragM && mapView.z > 1) { const dx = e.clientX - dragM.x, dy = e.clientY - dragM.y; if (Math.hypot(dx, dy) > 6) { mapDragged = true; mapView.x = dragM.vx + dx; mapView.y = dragM.vy + dy; } }
    if (e.target === cv && MOUSE) {                // 22. infos au survol
      const rc = cv.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top; let best = null, bd = 18;
      for (const c of CITIES) { if (c.secret && !c.secret()) continue; const [x, y] = mapXY(c.lon, c.lat, rc.width, rc.height), dd = Math.hypot(x - mx, y - my); if (dd < bd) { bd = dd; best = c; } }
      const d = best && worldDCs().find(o => o.city === best.id);
      const PR = S.world && S.world.last && S.world.last.per && S.world.last.per[best ? best.reg : ''];
      cv.title = best ? `${best.name} (${REGIONS[best.reg].name}) · ${String(Math.floor(localHour(best.reg))).padStart(2, '0')} h${PR ? ` · demande région ${fmtN(PR.dem)} / capacité ${fmtN(PR.cap)}` : ''}` + (d ? ` · ${d.racks} baies · ${fmtN(dcCap(d))} clients${d.crisis ? ' · CRISE' : ''}` : cityOpen(best) ? ' · libre' : ' · verrouillée') : '';
    }
  });
  window.addEventListener('pointerup', () => { dragM = null; setTimeout(() => { mapDragged = false; }, 0); });
  cv.addEventListener('dblclick', e => { const rc = cv.getBoundingClientRect(); if (mapView.z > 1) { mapView.z = 1; mapView.x = 0; mapView.y = 0; } else { mapView.z = 2; mapView.x = -(e.clientX - rc.left - rc.width / 2); mapView.y = -(e.clientY - rc.top - rc.height / 2); } });
})();

// ---------- Lot C : économie ----------
const REG_PRICE = { eu: 1, na: 1.1, sa: 0.8, as: 1, oc: 1.1, af: 0.85 };       // 45. prix moyen payé par les clients selon la région
function regionServedValue(F) { let v = 0, sv = 0; for (const reg in F.per) { v += F.per[reg].sv * (REG_PRICE[reg] || 1); sv += F.per[reg].sv; } return v + Math.max(0, F.served - sv); }
const offerMoney = () => (S.priceWar && S.priceWar.matched && S.priceWar.until > S.t ? 0.9 : 1) * (S.offers && S.offers.free ? 0.9 : 1) * (S.offers && S.offers.ent && S.rep >= 85 ? 1.15 : 1) * (S.trialUntil > S.t ? 0.85 : 1);
const offerUsers = () => (S.offers && S.offers.free ? 1.2 : 1) * (S.offers && S.offers.ent ? 0.95 : 1) * (S.trialUntil > S.t ? 1.4 : 1);
const dayHash = (d, salt) => { const x = Math.sin((d + 1) * 12.9898 + salt * 78.233 + (S.seed || 0)) * 43758.5453; return x - Math.floor(x); };
const sellRatio = () => (S ? 0.35 + 0.3 * dayHash(dayNumber(), 3) : 0.5);           // 51. occasion : de 35 à 65 % selon le jour
const gpuMarket = () => (S ? 0.8 + 0.5 * dayHash(dayNumber(), 7) : 1);               // 52. prix des GPU : ×0,8 à ×1,3
const bigLoanAmt = () => Math.max(1e5, Math.round(Math.max(0, incomePerHour()) * 10 / 1000) * 1000);
const chestReady = () => (META.chest || '') !== today();
const chestValue = () => Math.max(500, Math.round(Math.max(0, incomePerHour()) / 6));
function finSample() {                            // relevé toutes les 30 s pour les débits par source
  const st = S.stats, v = { t: S.t, room: st.earned - (st.dcEarned || 0), dc: st.dcEarned || 0, elec: st.elec || 0, racks: st.rackCost || 0, sal: st.salCost || 0, other: st.bills - (st.elec || 0) - (st.rackCost || 0) - (st.salCost || 0) };
  const F = S.fin = S.fin || { a: null, b: null };
  if (!F.b || S.t - F.b.t >= 30) { F.a = F.b; F.b = v; }
}
function finRates() { const F = S.fin; if (!F || !F.a || !F.b) return null; const dt2 = (F.b.t - F.a.t) / 3600, r = {}; for (const k in F.b) if (k !== 't') r[k] = (F.b[k] - F.a[k]) / dt2; return r; }
function stepFinance(dt) {
  finSample();
  // 46. placement : 0,1 % par jour de jeu
  if (S.savings > 0) { const g = S.savings * 0.001 * dt / CFG.dayLength; S.savings += g; S.stats.interest = (S.stats.interest || 0) + g; }
  // 47. emprunt d'entreprise
  if (S.bigLoan) { const p = Math.min(S.bigLoan.left, S.bigLoan.perSec * dt); S.money -= p; S.bigLoan.left -= p; S.stats.bills += p; if (S.bigLoan.left <= 0.5) { S.bigLoan = null; if (!catchup) S.banner = { txt: 'EMPRUNT D\'ENTREPRISE REMBOURSÉ', life: 2.5 }; } }
  // 48. impôts (mode difficile) : 10 % du bénéfice de chaque jour au-delà de 100 000 $
  // 49. subvention verte / 57. résumé du jour / 58. records
  const day = dayNumber();
  if (S.finDay == null) { S.finDay = day; S.finDayStart = S.stats.earned - S.stats.bills; }
  if (day !== S.finDay) {
    const net = S.stats.earned - S.stats.bills - S.finDayStart;
    let tax = 0; if (S.hard && net > 1e5) { tax = Math.round((net - 1e5) * 0.1); S.money -= tax; S.stats.bills += tax; S.stats.taxes = (S.stats.taxes || 0) + tax; }
    const green = S.solars.length >= 5 || worldDCs().filter(d => d.green).length >= 3; let sub = 0;
    if (green) { sub = Math.round(Math.max(200, Math.abs(net) * 0.05)); S.money += sub; S.stats.earned += sub; S.stats.subsidies = (S.stats.subsidies || 0) + sub; }
    const best = META.best || (META.best = { rank: 0, users: 0 }); if (net > (best.day || 0)) { best.day = Math.round(net); saveMeta(); }
    (S.days = S.days || []).push([S.finDay, Math.round(net)]); if (S.days.length > 30) S.days.shift();
    if (!catchup) S.banner = { txt: `FIN DU JOUR ${S.finDay} : ${net >= 0 ? '+' : '−'}${fmtN(Math.abs(net))} $${tax ? ` (impôts −${fmtN(tax)} $)` : ''}${sub ? ` · SUBVENTION VERTE +${fmtN(sub)} $` : ''}`, life: 4 };
    if (staffTotal() && !catchup) (S.journal = S.journal || []).push([`J${S.finDay}`, `ÉQUIPE : ${staffTotal()} EMPLOYÉS, MORAL ${Math.round(morale())} %`, false]);
    S.finDay = day; S.finDayStart = S.stats.earned - S.stats.bills;
  }
  const iph = incomePerHour(), best = META.best || (META.best = { rank: 0, users: 0 });
  if (iph > (best.iph || 0) && S.t > 120) { best.iph = Math.round(iph); }
  // 42/59. historique long : un point tous les quarts de journée, 28 points = 7 jours
  if ((S.h7Acc = (S.h7Acc || 0) + dt) >= CFG.dayLength / 4) { S.h7Acc = 0; (S.h7 = S.h7 || []).push([Math.round(S.money), valuation()]); if (S.h7.length > 28) S.h7.shift(); }
  // 53. pénurie de puces (rare)
  if (!catchup && (S.nextShort == null || S.t >= S.nextShort)) { const first = S.nextShort == null; S.nextShort = S.t + 3600 + rng() * 5400;
    if (!first && S.t > 1800) { S.shortage = S.t + 900; S.banner = { txt: 'PÉNURIE DE PUCES : LES SERVEURS COÛTENT 50 % DE PLUS PENDANT 15 MIN', life: 4.5, bad: true }; } }
}
function lineSVG(vals, col) {
  if (vals.length < 2) return '<p class="opt">Le graphique se remplit au fil des jours de jeu.</p>';
  const W2 = 300, H2 = 70, mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
  const P = vals.map((v, i) => `${(i / (vals.length - 1) * W2).toFixed(1)},${(H2 - (v - mn) / sp * (H2 - 6) - 3).toFixed(1)}`).join(' ');
  return `<svg class="curve" viewBox="0 0 ${W2} ${H2}" preserveAspectRatio="none" style="height:70px"><polyline points="${P}" fill="none" stroke="${col}" stroke-width="2"/></svg><small class="opt">de ${fmtN(mn)} à ${fmtN(mx)}</small>`;
}
function finHTML() {
  const r = finRates(), iph = incomePerHour(), best = META.best || {};
  const row = (a, v, bad) => `<tr><td>${a}</td><td class="${Math.round(v) === 0 ? '' : bad ? 'warn' : 'okc'}">${Math.round(v) === 0 ? '0' : (bad ? '−' : '+') + fmtN(Math.abs(v))} $/h</td></tr>`;
  const src = r ? `<table>${row('Requêtes servies', r.room)}${row('Électricité', r.elec, 1)}${row('Salaires', r.sal, 1)}${row('Autres (prêts, réparations…)', Math.max(0, r.other), 1)}</table>` : '<p class="opt">Mesure en cours (30 s)…</p>';
  const days = (S.days || []).slice(-5).reverse().map(([d, n]) => `<tr><td>Jour ${d}</td><td class="${n < 0 ? 'warn' : 'okc'}">${n >= 0 ? '+' : '−'}${fmtN(Math.abs(n))} $</td></tr>`).join('');
  const off = S.offers || {};
  return `<div class="goal"><div class="goal-top"><b>Revenus et dépenses par source</b><span>${fmtN(iph)} $/h net</span></div>${src}<small>Dans 1 h de jeu réel, tu auras ≈ <b>${fmtN(S.money + iph)} $</b>.</small></div>` +
    `<div class="goal"><div class="goal-top"><b>Coffre du jour</b><span>${chestReady() ? 'prêt !' : 'demain'}</span></div><div class="perk"><div><small>Une fois par jour : 10 min de revenus offertes.</small></div><button data-f="chest" ${chestReady() ? '' : 'disabled'}>+${fmtN(chestValue())} $</button></div></div>` +
    `<div class="goal"><div class="goal-top"><b>Formules d'abonnement</b><span></span></div>` +
      `<div class="perk"><div><b>Offre gratuite ${off.free ? '(active)' : ''}</b><small>+20 % de nouveaux clients, −10 % de revenus par requête.</small></div><button data-f="free">${off.free ? 'ARRÊTER' : 'LANCER'}</button></div>` +
      `<div class="perk"><div><b>Offre entreprise ${off.ent ? '(active)' : ''}</b><small>+15 % de revenus tant que la satisfaction reste ≥ 85 %, −5 % de nouveaux clients.</small></div><button data-f="ent">${off.ent ? 'ARRÊTER' : 'LANCER'}</button></div></div>` +
    `<div class="goal"><div class="goal-top"><b>Placement</b><span>${fmtN(S.savings || 0)} $</span></div><small>Rapporte 0,1 % par jour de jeu. Intérêts gagnés : ${fmtN(S.stats.interest || 0)} $.</small><div class="row2"><button data-f="dep" ${S.money < 1000 ? 'disabled' : ''}>PLACER 50 %</button><button data-f="wd" class="ghost" ${(S.savings || 0) < 1 ? 'disabled' : ''}>TOUT RETIRER</button></div></div>` +
    `<div class="goal"><div class="goal-top"><b>Emprunt d'entreprise</b><span></span></div>${S.bigLoan ? `<small>Reste ${fmtN(S.bigLoan.left)} $ à rembourser (prélevé tout seul sur 6 h).</small>` : `<div class="perk"><div><small>Reçois ${fmtN(bigLoanAmt())} $ (10 h de revenus) pour un gros achat, rembourse 115 % sur 6 h.</small></div><button data-f="loan" ${(S.rank || 0) >= 2 ? '' : 'disabled'}>${(S.rank || 0) >= 2 ? 'EMPRUNTER' : '🔒 PME'}</button></div>`}</div>` +
    `<div class="goal"><div class="goal-top"><b>Énergie</b><span></span></div><div class="perk"><div><b>Contrat à prix fixe ${S.fixedEnergy ? '(actif)' : ''}</b><small>Le courant coûte toujours 80 % du tarif plein, jour comme nuit (sans heures creuses).</small></div><button data-f="fixed">${S.fixedEnergy ? 'RÉSILIER' : 'SIGNER'}</button></div></div>` +
    `<div class="goal"><div class="goal-top"><b>Marché du jour</b><span></span></div><small>Revente d'occasion : ${Math.round(sellRatio() * 100)} % du prix · GPU : ×${gpuMarket().toFixed(2).replace('.', ',')}${S.shortage > S.t ? ` · <b class="warn">pénurie de puces encore ${fmtDur(S.shortage - S.t)}</b>` : ''}${S.hard ? ' · impôts : 10 % du bénéfice journalier au-delà de 100 000 $ (mode difficile), coût carbone +20 % sur les sites non verts' : ''}</small></div>` +
    `<div class="goal"><div class="goal-top"><b>Argent et valeur sur 7 jours de jeu</b><span></span></div>${lineSVG((S.h7 || []).map(x => x[0]), '#00FFAA')}${lineSVG((S.h7 || []).map(x => x[1]), '#A07CFF')}</div>` +
    `<div class="goal"><div class="goal-top"><b>Derniers jours</b><span></span></div>${days ? `<table>${days}</table>` : '<p class="opt">Rien encore.</p>'}<small>Records : ${fmtN(best.iph || 0)} $/h · meilleure journée ${fmtN(best.day || 0)} $${S.stats.subsidies ? ` · subventions vertes ${fmtN(S.stats.subsidies)} $` : ''}</small></div>`;
}
$('menu-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-f]'); if (!b || b.disabled) return; const f = b.dataset.f; S.offers = S.offers || {};
  if (f === 'chest' && chestReady()) { S.stats.chests = (S.stats.chests || 0) + 1; const v = chestValue(); S.money += v; S.stats.earned += v; META.chest = today(); saveMeta(); sfx('ipo'); S.banner = { txt: `COFFRE DU JOUR : +${fmtN(v)} $`, life: 3 }; }
  if (f === 'free' || f === 'ent') S.offers[f] = !S.offers[f];
  if (f === 'dep') { const a = Math.floor(S.money * 0.5); S.money -= a; S.savings = (S.savings || 0) + a; }
  if (f === 'wd') { S.money += Math.floor(S.savings || 0); S.savings = 0; }
  if (f === 'loan' && !S.bigLoan) { const a = bigLoanAmt(); S.money += a; S.bigLoan = { left: a * 1.15, perSec: a * 1.15 / 21600 }; S.banner = { txt: `EMPRUNT D'ENTREPRISE : +${fmtN(a)} $`, life: 3 }; }
  if (f === 'fixed') S.fixedEnergy = !S.fixedEnergy;
  sfx('tap'); save(); renderMenu();
});

// ---------- Lot D : clients, marketing, contrats ----------
function festive() { const d = new Date(), m = d.getMonth(), j = d.getDate(); return m === 10 && j >= 23 && j <= 30 ? 'Black Friday' : m === 11 && j >= 18 && j <= 26 ? 'Noël' : null; }
const stars = () => Math.max(1, Math.min(5, Math.round((S.rep - 40) / 12 + (S.world && S.world.last ? -S.world.last.u * 10 : 0))));
function growthExt() { return (S.referral ? 1.1 : 1) * Math.min(1, 0.8 + 0.04 * stars()) * (festive() ? 1.1 : 1) * (S.priceWar && S.priceWar.until > S.t && !S.priceWar.matched ? 0.7 : 1); }
const regSat = reg => Math.round((S.world && S.world.regSat && S.world.regSat[reg] != null ? S.world.regSat[reg] : 100));
function segments() { const rk = S.rank || 0, gc = Math.min(0.25, 0.02 + 0.04 * rk), pme = Math.min(0.35, 0.1 + 0.04 * rk); return { part: 1 - gc - pme, pme, gc }; }
const DEAL_NAMES = { corp: ['Banque Continentale', 'AutoMotiv', 'MédiaPlus', 'TélécomUnion', 'RetailMax'], gov: ['Ministère du Numérique', 'Agence spatiale', 'Santé publique'] };
function newDeal() {
  const gov = (S.rank || 0) >= 4 && rng() < 0.3, city = null, reg = null;
  const users = Math.round(S.users * (gov ? 0.08 : 0.04)), names = DEAL_NAMES[gov ? 'gov' : 'corp'];
  return { id: 'd' + Math.floor(S.t), gov, name: names[Math.floor(rng() * names.length)], reg, city, users, need: gov ? 0.995 : 0.98, dur: gov ? 3600 : 1800, left: gov ? 3600 : 1800,
    reward: Math.round(Math.max(1e4, incomePerHour() * (gov ? 1.5 : 0.6))), penalty: Math.round(Math.max(5000, incomePerHour() * (gov ? 1 : 0.3))), state: 'offer', expire: 300, bad: 0 };
}
function stepDeals(dt) {
  if ((S.rank || 0) < 3) return;
  const w = W(); w.deals = w.deals || [];
  if (!catchup && S.t >= (w.nextDeal ?? 600) && w.deals.length < 2) { w.nextDeal = S.t + 1200 + rng() * 1200; const D = newDeal(); w.deals.push(D); S.banner = { txt: `${D.gov ? 'CONTRAT DE GOUVERNEMENT' : 'GRAND COMPTE'} : ${D.name.toUpperCase()} (GESTION → CLIENTS)`, life: 4 }; sfx('offer'); }
  const F = w.last;
  for (const D of [...w.deals]) {
    const drop = () => w.deals.splice(w.deals.indexOf(D), 1);
    if (D.state === 'offer') { if ((D.expire -= dt) <= 0) drop(); continue; }
    D.left -= dt;
    const served = Math.min(1 - (F ? F.u : 0), S.rep / 100 + 0.02), okCity = true;
    D.bad = served < D.need || !okCity ? D.bad + dt : Math.max(0, D.bad - dt);
    if (D.bad > 120) { S.money -= D.penalty; S.stats.bills += D.penalty; S.users = Math.max(CFG.users.min, S.users - D.users * 0.5); S.banner = { txt: `${D.name.toUpperCase()} ROMPT LE CONTRAT : −${fmtN(D.penalty)} $`, life: 4, bad: true }; kHist(D, false); drop(); continue; }
    if (D.left <= 0) { S.stats.deals = (S.stats.deals || 0) + 1; if (D.gov) S.stats.gov = (S.stats.gov || 0) + 1; dropItem(); S.money += D.reward; S.stats.earned += D.reward; S.banner = { txt: `${D.name.toUpperCase()} : CONTRAT TENU, +${fmtN(D.reward)} $`, life: 4 }; sfx('goal'); kHist(D, true); drop(); }
  }
}
function kHist(K, ok) { (S.kHist = S.kHist || []).push([dayNumber(), K.name, ok, ok ? K.reward : -(K.penalty || 0)]); if (S.kHist.length > 40) S.kHist.shift(); }
function stepMarket(dt) {
  const w = S.world; if (!w) return;
  // 65. satisfaction par région
  if (w.last && w.last.per) { w.regSat = w.regSat || {}; for (const reg in w.last.per) { const pr = w.last.per[reg], tgt = pr.dem > 0 ? 100 * pr.sv / pr.dem : 100; w.regSat[reg] = (w.regSat[reg] ?? 100) + (tgt - (w.regSat[reg] ?? 100)) * Math.min(1, 0.02 * dt); } }
  // 69. parrainage : coûte 2 % des revenus
  if (S.referral) { const c = Math.max(0, incomePerHour()) * 0.02 / 3600 * dt; S.money -= c; S.stats.bills += c; }
  if (catchup || (S.rank || 0) < 2) return;
  // 74. panne chez un concurrent / 76. guerre des prix
  if (S.t >= (w.nextMkt ?? 1800)) { w.nextMkt = S.t + 2400 + rng() * 2400;
    if (rng() < 0.5) { const n = Math.round(S.users * 0.01); S.users += n; S.banner = { txt: `PANNE GÉANTE CHEZ UN CONCURRENT : +${fmtN(n)} CLIENTS ARRIVENT CHEZ TOI !`, life: 4.5 }; sfx('viral'); }
    else { S.priceWar = { until: S.t + 1200, matched: false }; S.banner = { txt: 'GUERRE DES PRIX : UN CONCURRENT BAISSE SES TARIFS (GESTION → CLIENTS)', life: 4.5, bad: true }; sfx('alarm'); } }
  const fe = festive(); if (fe && !w.festSeen) { w.festSeen = true; S.banner = { txt: `${fe.toUpperCase()} : +10 % DE NOUVEAUX CLIENTS CETTE SEMAINE !`, life: 4.5 }; }
}
const loyalPrice = () => Math.round(Math.max(5e4, S.users * 2));
const sponsorCost = () => Math.round(S.users * 6);
const regCampCost = reg => Math.round(Math.max(2e4, S.users * regW(reg) * 1.5));
function mktExtra() {
  const w = W(), sg = segments(), rk = S.rank || 0, churn = S.users > 0 ? (w.loss || 0) * 3600 / S.users * 100 : 0;
  const st = '★'.repeat(stars()) + '☆'.repeat(5 - stars()), pw = S.priceWar && S.priceWar.until > S.t ? S.priceWar : null;
  let h = `<div class="goal"><div class="goal-top"><b>Tes clients</b><span>${st}</span></div><small>${fmtN(S.users * sg.part)} particuliers · ${fmtN(S.users * sg.pme)} PME · ${fmtN(S.users * sg.gc)} grands comptes<br>Départs : ${churn.toFixed(2).replace('.', ',')} % par heure · note ${stars()}/5 (la note joue sur la croissance)${festive() ? ` · <b class="okc">${festive()} : +10 % de nouveaux clients</b>` : ''}</small>` +
    `<div class="review">${review()}</div></div>`;
  if (pw) h += `<div class="goal contract"><div class="goal-top"><b class="warn">Guerre des prix</b><span>${fmtDur(pw.until - S.t)}</span></div><small>${pw.matched ? 'Tu as suivi la baisse : −10 % de revenus, ta croissance est protégée.' : 'Un concurrent casse ses prix : −30 % de nouveaux clients.'}</small>${pw.matched ? '' : '<button data-m="war" class="wide">SUIVRE LA BAISSE (−10 % DE REVENUS PENDANT LA GUERRE)</button>'}</div>`;
  h += `<div class="upg"><div class="upg-txt"><b>Offre d'essai gratuite (1 h)</b><small>+40 % de nouveaux clients pendant 1 h, −15 % de revenus.</small></div><button data-m="trial" ${S.trialUntil > S.t ? 'disabled' : ''}>${S.trialUntil > S.t ? fmtDur(S.trialUntil - S.t) : 'LANCER'}</button></div>` +
    `<div class="upg"><div class="upg-txt"><b>Parrainage ${S.referral ? '(actif)' : ''}</b><small>Tes clients en amènent d'autres : +10 % de croissance, coûte 2 % de tes revenus.</small></div><button data-m="ref">${S.referral ? 'ARRÊTER' : 'LANCER'}</button></div>` +
    `<div class="upg"><div class="upg-txt"><b>Programme fidélité</b><small>Les clients restent : −30 % de départs quand tu ne peux pas les servir.</small></div><button data-m="loyal" ${S.loyal || S.money < loyalPrice() ? 'disabled' : ''}>${S.loyal ? 'ACTIF ✓' : fmtN(loyalPrice()) + ' $'}</button></div>` +
    `<div class="upg"><div class="upg-txt"><b>Sponsoring d'un grand événement</b><small>+12 % de clients d'un coup · relance 2 jours réels.</small></div><button data-m="sponsor" ${rk < 4 || (w.cds.sponsor || 0) > S.t || S.money < sponsorCost() ? 'disabled' : ''}>${rk < 4 ? '🔒 ' + RANKS[4].name : (w.cds.sponsor || 0) > S.t ? fmtDur(w.cds.sponsor - S.t) : fmtN(sponsorCost()) + ' $'}</button></div>`;
  const regs = Object.keys(REGIONS).filter(r => regOpen(r) && worldDCs().some(d => cityOf(d.city).reg === r));
  if (regs.length) h += `<p class="opt"><b>Campagnes régionales</b> (+4 % de clients, relance 6 h, il faut un datacenter dans la région)</p>` + regs.map(r => { const cd = (w.cds['reg_' + r] || 0) - S.t;
    return `<div class="upg"><div class="upg-txt"><b>${REGIONS[r].name}</b><small>satisfaction régionale ${regSat(r)} %</small></div><button data-m="reg:${r}" ${cd > 0 || S.money < regCampCost(r) ? 'disabled' : ''}>${cd > 0 ? fmtDur(cd) : fmtN(regCampCost(r)) + ' $'}</button></div>`; }).join('');
  const deals = w.deals || [];
  h += `<p class="opt"><b>Grands comptes et gouvernement</b> ${rk < 3 ? '(à partir du rang Scale-up)' : deals.length ? '' : '(une offre arrive de temps en temps)'}</p>` + deals.map(D => {
    const where = 'à servir dans ta salle';
    const info = `<div class="goal-top"><b>${D.gov ? '🏛 ' : ''}${D.name}</b><span>+${fmtN(D.reward)} $</span></div><small>${fmtN(D.users)} utilisateurs ${where} · tes clients doivent être servis à ${(D.need * 100).toFixed(1).replace('.', ',')} % pendant ${fmtDur(D.dur)} · pénalité ${fmtN(D.penalty)} $</small>`;
    return D.state === 'offer' ? `<div class="goal contract">${info}<div class="row2"><button data-m="dyes:${D.id}">ACCEPTER</button><button data-m="dno:${D.id}" class="ghost">REFUSER</button></div></div>`
      : `<div class="goal contract">${info}<div class="bar"><div style="width:${(100 - D.left / D.dur * 100).toFixed(1)}%"></div></div><small>Reste ${fmtDur(D.left)}${D.bad > 0 ? ` · <b class="warn">exigence non tenue depuis ${Math.ceil(D.bad)} s (rupture à 120 s)</b>` : ''}</small></div>`; }).join('');
  return h;
}
$('world-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-m]'); if (!b || b.disabled) return; const [m, arg] = b.dataset.m.split(':'), w = W();
  if (m === 'trial') S.trialUntil = S.t + 3600;
  if (m === 'ref') S.referral = !S.referral;
  if (m === 'loyal' && buy(loyalPrice())) S.loyal = true;
  if (m === 'sponsor' && buy(sponsorCost())) { const n = Math.round(S.users * 0.12); S.users += n; w.cds.sponsor = S.t + 172800; S.banner = { txt: `SPONSORING : +${fmtN(n)} CLIENTS !`, life: 3.5 }; celebrate('SPONSORING', `+${fmtN(n)} clients`); }
  if (m === 'reg' && buy(regCampCost(arg))) { const n = Math.round(S.users * 0.04); S.users += n; w.cds['reg_' + arg] = S.t + 21600; S.banner = { txt: `CAMPAGNE ${REGIONS[arg].name.toUpperCase()} : +${fmtN(n)} CLIENTS`, life: 3 }; }
  if (m === 'war' && S.priceWar) { S.priceWar.matched = true; S.trialUntil = Math.max(S.trialUntil || 0, 0); S.warCut = S.priceWar.until; }
  if (m === 'dyes' || m === 'dno') { const D = (w.deals || []).find(x => x.id === arg); if (D) { if (m === 'dno') w.deals.splice(w.deals.indexOf(D), 1); else { D.state = 'run'; S.users += D.users; } } }
  save(); renderWorld();
});
// 78. négocier un contrat
$('menu-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-kn]'); if (!b) return; const K = contracts().find(x => x.id === b.dataset.kn); if (!K || K.neg) return;
  if (Math.random() < 0.5) { K.reward = Math.round(K.reward * 1.3); K.neg = true; S.stats.negOK = (S.stats.negOK || 0) + 1; S.banner = { txt: `NÉGOCIATION RÉUSSIE : ${K.name} PAIERA ${fmtN(K.reward)} $`, life: 3 }; sfx('goal'); }
  else { contracts().splice(contracts().indexOf(K), 1); S.banner = { txt: `${K.name} REFUSE DE NÉGOCIER ET S'EN VA`, life: 3, bad: true }; }
  save(); renderMenu();
});


// ---------- Lot E : équipe et gestion ----------
const FIRST = ['Léa', 'Karim', 'Inès', 'Tom', 'Sarah', 'Hugo', 'Nina', 'Yanis', 'Chloé', 'Max', 'Julie', 'Paul', 'Aïcha', 'Lucas', 'Emma', 'Noah', 'Jade', 'Sami', 'Zoé', 'Ivan'];
const LAST = ['Martin', 'Bernard', 'Durand', 'Moreau', 'Petit', 'Roux', 'Fontaine', 'Garcia', 'Nguyen', 'Diallo', 'Rossi', 'Kowalski', 'Tanaka', 'Silva'];
const randName = () => `${FIRST[Math.floor(Math.random() * FIRST.length)]} ${LAST[Math.floor(Math.random() * LAST.length)]}`;
const staffTotal = () => Object.keys(STAFF).reduce((a, k) => a + staffN(k), 0);
const officeCap = () => (1 + ((S.world && S.world.offices) || 0)) * 10 * (S.remote ? 2 : 1);
const morale = () => (S.world && S.world.morale != null ? S.world.morale : 80);
const xpLv = k => Math.min(5, Math.floor(Math.sqrt(((S.world && S.world.xp && S.world.xp[k]) || 0) / 600)));
function effN(k) { const n = staffN(k); if (!n) return 0; const w = S.world; if (w && w.strike > S.t) return 0; return n * (1 + 0.04 * xpLv(k)) * (0.85 + 0.2 * morale() / 100); }
const trainPrice = k => Math.round(staffHire(k) * 2 * (1 + xpLv(k)));
const bonusPrice = () => Math.round(Math.max(5000, salaries() * 600));
const officePrice = () => Math.round(5e4 * Math.pow(3, (S.world && S.world.offices) || 0));
const dirPrice = () => Math.round(5e5 * (1 + (S.rank || 0)));
const autoPrice = () => 3e8;
// arbre du PDG : 3 branches, 3 niveaux
const CEO = { grow: { name: 'Croissance', txt: '+5 % de nouveaux clients par niveau' }, fin: { name: 'Finance', txt: '+5 % d\'argent par requête par niveau' }, tech: { name: 'Technique', txt: '+5 % de vitesse des serveurs par niveau' } };
const ceoLv = k => (S && S.ceo && S.ceo[k]) || 0;
const ceoPts = () => (S.rank || 0) + Math.floor((S.goalsDone || []).length / 10) + ((S.board && S.board.won) || 0) - Object.keys(CEO).reduce((a, k) => a + ceoLv(k), 0);
function newBoard() { const tgt = Math.round(S.users * 1.3); return { goal: tgt, until: S.t + 10800, reward: Math.round(Math.max(2e4, Math.max(0, incomePerHour()) * 0.4)), won: (S.board && S.board.won) || 0, failed: (S.board && S.board.failed) || 0 }; }
function stepTeam(dt) {
  const w = S.world; if (!w || (S.rank || 0) < 1) return;
  // 85. expérience
  w.xp = w.xp || {}; for (const k in STAFF) if (staffN(k)) w.xp[k] = (w.xp[k] || 0) + dt;
  // 86/89/97. moral
  if (w.morale == null) w.morale = 80;
  const over = staffTotal() > officeCap(), target = (S.money < 0 ? 20 : 80) - (over ? 25 : 0) - (S.remote ? 5 : 0) + Math.min(15, (w.bonusUntil || 0) > S.t ? 15 : 0);
  w.morale += (target - w.morale) * Math.min(1, 0.002 * dt);
  // 96. grève
  w.lowFor = w.morale < 20 && staffTotal() > 0 ? (w.lowFor || 0) + dt : 0;
  if (w.lowFor > 300 && !(w.strike > S.t)) { w.strike = S.t + 600; w.lowFor = 0; if (!catchup) { S.banner = { txt: 'GRÈVE ! LE MORAL EST TROP BAS : TES ÉQUIPES ARRÊTENT 10 MIN (VERSE UNE PRIME)', life: 5, bad: true }; sfx('alarm'); } }
  // 84. support
  if (effN('sup') > 0) S.rep += (100 - S.rep) * Math.min(1, 0.0015 * effN('sup') * dt);
  // 95. stagiaires maladroits
  if (!catchup && staffN('int') && worldDCs().length && Math.random() < 0.00002 * staffN('int') * dt) { const d = worldDCs()[Math.floor(Math.random() * worldDCs().length)]; if (!d.crisis) { d.crisis = { type: 'panne', age: 0 }; S.banner = { txt: `UN STAGIAIRE A DÉBRANCHÉ UNE BAIE À ${cityOf(d.city).name.toUpperCase()} !`, life: 3.5, bad: true }; } }
  // techniciens : réparent seuls les serveurs en panne ; pilote automatique : entretien et améliorations
  if (effN('tech') > 0 || S.auto) { w.techAcc = (w.techAcc || 0) + dt; const every = S.auto ? 10 : 40 / (1 + 0.25 * effN('tech'));
    if (w.techAcc >= every) { w.techAcc = 0; const i = S.servers.findIndex(sv => sv && sv.broken); if (i >= 0) { const sv = S.servers[i]; sv.broken = false; sv.wear = 0; S.stats.crisesFixed = (S.stats.crisesFixed || 0) + 1; if (!catchup) S.banner = { txt: `UN TECHNICIEN A RÉPARÉ LE SERVEUR ${i + 1}`, life: 2.5 }; }
      else if (S.auto) { const j = S.servers.findIndex(sv => sv && (sv.wear || 0) > 60); if (j >= 0) S.servers[j].wear = 0; const u = nextUpgList()[0]; if (u && S.money > upgCost(u) * 5) { S.money -= upgCost(u); S.upg[u.id] = lvl(u.id) + 1; } } } }
  // (ancien) directeurs régionaux
  if ((w.dirAcc = (w.dirAcc || 0) + dt) >= 30) { w.dirAcc = 0; const F = w.last;
    if (F && F.per) for (const reg in F.per) { if (!(w.dirs && w.dirs[reg]) && !S.auto) continue; const pr = F.per[reg];
      if (pr.cap > 0 && pr.dem / pr.cap > 0.85) { const ds = worldDCs().filter(d => cityOf(d.city).reg === reg); if (ds.length && S.money > rackPrice2() * 5) { const d = ds.reduce((a, b) => (a.racks <= b.racks ? a : b)); S.money -= rackPrice2(); d.racks++; S.stats.dirRacks = (S.stats.dirRacks || 0) + 1; } } }
    // 90. recrutement automatique
    if (w.autoHire && morale() > 50 && staffTotal() < officeCap()) { const k = ['ing', 'com', 'tech', 'sup', 'sec', 'rd'].filter(x => (S.rank || 0) >= (STAFF[x].rank || 0)).sort((a, b) => staffHire(a) - staffHire(b))[0];
      if (k && S.money > staffHire(k) * 10 && salaries() < Math.max(0, incomePerHour()) / 3600 * 0.2) { S.money -= staffHire(k); w.staff[k] = staffN(k) + 1; } }
    // 100. pilote automatique : campagnes
    if (S.auto) for (const cp of CAMPAIGNS) { const cost = Math.round(Math.max(500, S.users * cp.cost)); if ((S.rank || 0) >= cp.rank && (w.cds[cp.id] || 0) <= S.t && S.money > cost * 4 && F && F.u < 0.01) { S.money -= cost; S.users += S.users * cp.gain; w.cds[cp.id] = S.t + cp.cd; } }
  }
  // 94. conseil d'administration
  if ((S.rank || 0) >= 2) { if (!S.board || !S.board.goal) S.board = newBoard();
    const B = S.board; if (S.users >= B.goal && S.t > (B.until - 10800) + 1800) { S.money += B.reward; S.stats.earned += B.reward; B.won++; if (!catchup) { S.banner = { txt: `LE CONSEIL D'ADMINISTRATION EST RAVI : +${fmtN(B.reward)} $ ET +1 POINT DE PDG`, life: 4 }; sfx('goal'); } Object.assign(B, newBoard(), { won: B.won }); }
    else if (S.t > B.until) { B.failed++; w.morale = Math.max(0, w.morale - 10); if (!catchup) S.banner = { txt: 'OBJECTIF DU CONSEIL MANQUÉ : LE MORAL BAISSE', life: 3.5, bad: true }; Object.assign(B, newBoard(), { won: B.won, failed: B.failed }); } }
}
function teamTop() {
  const w = W(), m = Math.round(morale()), B = S.board, pts = ceoPts();
  const org = `<div class="org"><div class="org-ceo">PDG<br><small>${META.company || 'Toi'}</small></div><div class="org-row">${Object.keys(REGIONS).filter(r => w.dirs && w.dirs[r]).map(r => `<span>Dir. ${REGIONS[r].name}</span>`).join('') || '<span>aucun directeur</span>'}</div><div class="org-row">${Object.keys(STAFF).filter(k => staffN(k)).map(k => `<span>${STAFF[k].name} ×${staffN(k)}</span>`).join('') || '<span>aucune équipe</span>'}${worldDCs().filter(d => d.mgr).length ? `<span>Managers ×${worldDCs().filter(d => d.mgr).length}</span>` : ''}</div></div>`;
  return `<div class="goal"><div class="goal-top"><b>Équipe</b><span class="${m < 40 ? 'warn' : 'okc'}">moral ${m} %</span></div>` +
    `<small>${staffTotal()} employé(s) · bureaux pour ${officeCap()}${S.remote ? ' (télétravail)' : ''}${w.strike > S.t ? ` · <b class="warn">GRÈVE encore ${fmtDur(w.strike - S.t)}</b>` : ''}<br>Le moral règle l'efficacité de tes équipes (de 85 % à 105 %). Sous 20 % pendant 5 min : grève.</small>${org}` +
    `<div class="row2"><button data-t="bonus" ${S.money < bonusPrice() ? 'disabled' : ''}>PRIME ${fmtN(bonusPrice())} $</button><button data-t="office" ${S.money < officePrice() ? 'disabled' : ''}>BUREAUX +10 ${fmtN(officePrice())} $</button></div>` +
    `<div class="row2"><button data-t="remote" class="ghost">${S.remote ? 'FIN DU TÉLÉTRAVAIL' : 'TÉLÉTRAVAIL'}</button><button data-t="autohire" class="ghost">RECRUTEMENT AUTO : ${w.autoHire ? 'OUI' : 'NON'}</button></div></div>` +
    (B && B.goal ? `<div class="goal"><div class="goal-top"><b>Conseil d'administration</b><span>+${fmtN(B.reward)} $</span></div><small>Objectif : ${fmtN(B.goal)} clients avant ${fmtDur(Math.max(0, B.until - S.t))} · réussis ${B.won} · manqués ${B.failed}</small><div class="bar"><div style="width:${Math.min(100, S.users / B.goal * 100).toFixed(1)}%"></div></div></div>` : '') +
    `<div class="goal"><div class="goal-top"><b>Compétences du PDG</b><span>${pts} point(s)</span></div><small>1 point par rang, par 10 objectifs et par objectif du conseil réussi.</small>` +
    Object.entries(CEO).map(([k, c]) => `<div class="perk"><div><b>${c.name} ${'●'.repeat(ceoLv(k))}${'○'.repeat(3 - ceoLv(k))}</b><small>${c.txt}</small></div><button data-t="ceo:${k}" ${pts < 1 || ceoLv(k) >= 3 ? 'disabled' : ''}>${ceoLv(k) >= 3 ? 'MAX' : '1 pt'}</button></div>`).join('') + `</div>`;
}
function teamBottom() {
  const rk = S.rank || 0;
  return `<div class="upg"><div class="upg-txt"><b>Pilote automatique</b><small>Ta salle tourne seule : serveurs réparés et entretenus, améliorations et campagnes lancées automatiquement.</small></div><button data-t="auto" ${S.auto || rk < 5 || S.money < autoPrice() ? 'disabled' : ''}>${S.auto ? 'ACTIF ✓' : rk < 5 ? '🔒 ' + RANKS[5].name : fmtN(autoPrice()) + ' $'}</button></div>`;
}
$('world-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-t], button[data-train]'); if (!b || b.disabled) return; const w = W();
  if (b.dataset.train) { const k = b.dataset.train; if (buy(trainPrice(k))) { w.xp = w.xp || {}; const L = xpLv(k) + 1; w.xp[k] = Math.max(w.xp[k] || 0, L * L * 600); S.banner = { txt: `${STAFF[k].name.toUpperCase()} FORMÉS : NIVEAU ${xpLv(k)}`, life: 2.5 }; } }
  const [t, arg] = (b.dataset.t || '').split(':');
  if (t === 'bonus' && buy(bonusPrice())) { w.morale = Math.min(100, morale() + 20); w.bonusUntil = S.t + 1800; w.strike = 0; S.banner = { txt: 'PRIME VERSÉE : LE MORAL REMONTE', life: 2.5 }; }
  if (t === 'office' && buy(officePrice())) w.offices = (w.offices || 0) + 1;
  if (t === 'remote') S.remote = !S.remote;
  if (t === 'autohire') w.autoHire = !w.autoHire;
  if (t === 'ceo' && ceoPts() > 0 && ceoLv(arg) < 3) { S.ceo = S.ceo || {}; S.ceo[arg] = ceoLv(arg) + 1; sfx('goal'); }
  if (t === 'dir' && buy(dirPrice())) { (w.dirs = w.dirs || {})[arg] = randName(); S.banner = { txt: `${w.dirs[arg].toUpperCase()} DEVIENT DIRECTEUR ${REGIONS[arg].name.toUpperCase()}`, life: 3 }; }
  if (t === 'auto' && buy(autoPrice())) { S.auto = true; celebrate('PILOTE AUTOMATIQUE', 'Ta salle tourne seule'); }
  save(); renderWorld();
});

// ---------- Lot F : événements et crises ----------
const FREQ = { calme: 0.5, normal: 1, intense: 1.6 };
const freqMult = () => FREQ[S.freq || 'normal'];
const evOn = id => !!(S && S.evts && S.evts.some(e => e.id === id && e.until > S.t));
const evGet = id => S && S.evts && S.evts.find(e => e.id === id && e.until > S.t);
function evCap(d) { let m = 1; if (evOn('heat') && (d.cool || 0) < 2) m *= 0.85; if (evOn('update')) m *= 0.9; return m; }
function evDem(reg) { let m = 1; const L = evGet('launch'); if (L && L.reg === reg) m *= 1.3; if (evOn('bots')) m *= 1.2; return m; }
function logEv(name) { (S.crisisLog = S.crisisLog || []).push([dayNumber(), Math.floor(hourOfDay()), 'Ta salle', name]); if (S.crisisLog.length > 40) S.crisisLog.shift(); }
function unlockRansom(E) { const sv = S.servers[E.srv]; if (sv && sv.ransom) { sv.ransom = false; sv.off = false; } E.until = S.t; }
function logCrisis(d) { (S.crisisLog = S.crisisLog || []).push([dayNumber(), Math.floor(hourOfDay()), cityOf(d.city).name, d.crisis.type]); if (S.crisisLog.length > 40) S.crisisLog.shift(); }
function setCrisis(d, type) { if (!d || d.crisis) return; d.crisis = { type, age: 0 }; logCrisis(d); }
const secLevel = () => 0.1 * effN('sec') + (S.firewall ? 0.5 : 0) + (hasWork('vault') ? 1 : 0);
const soften = () => (S.plans && S.plans.backup ? 0.7 : 1) * (hasWork('vault') ? 0.5 : 1);
function alertLevel() { const n = S.servers.filter(sv => sv && sv.broken).length + (S.evts || []).filter(e => e.until > S.t && e.bad).length; return n >= 3 ? 'rouge' : n >= 1 ? 'orange' : 'vert'; }
function pushEv(e) { (S.evts = (S.evts || []).filter(x => x.until > S.t)).push(e); }
const EVENTS = [
  { id: 'cyber', w: 2, run() { if (rng() < Math.min(0.6, secLevel() * 0.3)) { say('CYBERATTAQUE BLOQUÉE PAR TA SÉCURITÉ'); return; } startEvent({ type: 'ddos', dur: 14 }); say('CYBERATTAQUE : UNE VAGUE DE FAUSSES REQUÊTES ARRIVE (LE PARE-FEU LES FILTRE)', true); logEv('Cyberattaque'); if (rng() < 0.3) chain('leak', 120); } },
  { id: 'ransom', w: 1, run() { const ids = S.servers.map((sv, i) => (sv && !sv.off && !sv.broken ? i : -1)).filter(i => i >= 0); if (!ids.length || rng() < Math.min(0.6, secLevel() * 0.3)) return; const i = ids[Math.floor(rng() * ids.length)];
      S.servers[i].off = true; S.servers[i].ransom = true; pushEv({ id: 'ransom', srv: i, until: S.t + 600, bad: true, choice: true, price: Math.round(Math.max(1e4, incomePerHour() * 0.3)) }); say(`PIRATES : LE SERVEUR ${i + 1} EST BLOQUÉ. PAYER OU ATTENDRE 10 MIN ? (GESTION)`, true); logEv('Serveur bloqué par des pirates'); } },
  { id: 'leak', w: 1, run() { const lossR = Math.round(15 * soften() * (1 - Math.min(0.6, secLevel() * 0.2))); S.rep = Math.max(0, S.rep - lossR); say(`FUITE DE DONNÉES : LA SATISFACTION CHUTE DE ${lossR} POINTS`, true); logEv('Fuite de données'); } },
  { id: 'cable', w: 1, run() { pushEv({ id: 'cable', until: S.t + 900 * soften(), bad: true }); say('TRAVAUX DANS LA RUE : TA FIBRE INTERNET EST À MOITIÉ COUPÉE PENDANT 15 MIN', true); logEv('Fibre abîmée'); } },
  { id: 'regpower', w: 1, run() { startEvent({ type: 'outage', dur: Math.round(20 * soften()) }); say('PANNE ÉLECTRIQUE DANS LE QUARTIER : TES ONDULEURS PRENNENT LE RELAIS', true); logEv('Panne électrique du quartier'); } },
  { id: 'heat', w: 1, run() { startEvent({ type: 'heatwave', dur: Math.round(240 * soften()) }); say('CANICULE : IL FAIT PLUS CHAUD DANS TA SALLE, SURVEILLE TES SERVEURS', true); logEv('Canicule'); if (rng() < 0.3) chain('regpower', 300); } },
  { id: 'update', w: 1, run() { pushEv({ id: 'update', until: S.t + 900, bad: true, choice: true, price: Math.round(Math.max(5000, incomePerHour() * 0.1)) }); say('MISE À JOUR RATÉE : SERVEURS 10 % PLUS LENTS. L\'ANNULER ? (GESTION)', true); logEv('Mise à jour ratée'); } },
  { id: 'audit', w: 1, run() { const ok = secLevel() >= 1, v = Math.round(Math.max(1e4, incomePerHour() * 0.5)); if (ok) { S.money += v; S.stats.earned += v; say(`CONTRÔLE DE SÉCURITÉ RÉUSSI : PRIME +${fmtN(v)} $`); } else { S.money -= v / 2; S.stats.bills += v / 2; say(`CONTRÔLE DE SÉCURITÉ RATÉ : AMENDE −${fmtN(v / 2)} $ (PARE-FEU ET ÉQUIPE SÉCURITÉ CONSEILLÉS)`, true); } logEv('Contrôle de sécurité'); } },
  { id: 'press', w: 1, run() { pushEv({ id: 'press', until: S.t + 300, choice: true, price: Math.round(Math.max(5000, incomePerHour() * 0.2)) }); say('UN JOURNALISTE VEUT VISITER TON DATACENTER : ACCEPTER ? (GESTION)'); } },
  { id: 'eco', w: 1, run() { const ok = S.solars.length >= 4 || hasWork('roof'), v = Math.round(Math.max(1e4, incomePerHour() * 0.4)); if (ok) { S.money += v; S.stats.earned += v; say(`INSPECTION ÉCOLOGIQUE : FÉLICITATIONS, +${fmtN(v)} $`); } else { S.money -= v / 2; S.stats.bills += v / 2; say(`INSPECTION ÉCOLOGIQUE : PAS ASSEZ DE SOLAIRE, −${fmtN(v / 2)} $`, true); } logEv('Inspection écologique'); } },
  { id: 'storm', w: 1, run() { const ids = S.servers.map((sv, i) => (sv && !sv.broken ? i : -1)).filter(i => i >= 0); if (!ids.length || (S.upses.length && rng() < 0.5)) { say('ORAGE : TES ONDULEURS ONT PROTÉGÉ LA SALLE'); return; } const i = ids[Math.floor(rng() * ids.length)]; S.servers[i].broken = true; say(`ORAGE : LA FOUDRE A GRILLÉ LE SERVEUR ${i + 1} (TOUCHE-LE POUR LE RÉPARER)`, true); logEv('Orage'); } },
  { id: 'bots', w: 1, run() { if (secLevel() >= 2) { say('ROBOTS BLOQUÉS PAR TON ÉQUIPE SÉCURITÉ'); return; } pushEv({ id: 'bots', until: S.t + 600 * soften(), bad: true }); say('DES ROBOTS ENVOIENT DES REQUÊTES INUTILES : +20 % DE TRAFIC QUI NE RAPPORTE RIEN (10 MIN)', true); logEv('Robots'); } },
  { id: 'star', w: 1, run() { const n = Math.round(S.users * 0.01); S.users += n; say(`UNE STAR PARLE DE TOI EN DIRECT : +${fmtN(n)} CLIENTS !`); sfx('viral'); } },
  { id: 'launch', w: 1, run() { pushEv({ id: 'launch', until: S.t + 1800 }); say('UN GRAND JEU EN LIGNE SORT : +30 % DE TRAFIC PENDANT 30 MIN'); } },
];
function say(txt, bad) { if (!catchup) { S.banner = { txt, life: 4.5, bad: !!bad }; sfx(bad ? 'alarm' : 'goal'); } }
function chain(id, delay) { (S.evQueue = S.evQueue || []).push([S.t + delay, id]); }
function stepEvts(dt) {
  if (catchup || (S.rank || 0) < 1 || S.zen) return;
  S.evts = (S.evts || []).filter(e => e.until > S.t);
  // 116. enchaînements
  if (S.evQueue && S.evQueue.length) { const q = S.evQueue.filter(x => x[0] <= S.t); S.evQueue = S.evQueue.filter(x => x[0] > S.t); q.forEach(([, id]) => { const E = EVENTS.find(x => x.id === id); if (E) E.run(); }); }
  // fin du jeu en ligne : clients gagnés si la région a suivi
  const L = (S.evts || []).find(e => e.id === 'launch'); if (L && L.until - S.t < 1 && !L.paid) { L.paid = true; if (S.rep > 85) { const n = Math.round(S.users * 0.01); S.users += n; say(`LES JOUEURS SONT RESTÉS : +${fmtN(n)} CLIENTS`); } }
  if (S.nextEvt == null) S.nextEvt = S.t + 900;
  if (S.t >= S.nextEvt) { S.nextEvt = S.t + (900 + rng() * 1500) / freqMult();
    S.stats.evCount = (S.stats.evCount || 0) + 1; const tot = EVENTS.reduce((a, e) => a + e.w, 0); let r = rng() * tot; const E = EVENTS.find(e => (r -= e.w) < 0) || EVENTS[0]; E.run(); }
}
function evCards() {
  const L = (S.evts || []).filter(e => e.until > S.t); if (!L.length && alertLevel() === 'vert') return '';
  const lv = alertLevel(), NAMES = { ransom: 'Serveur bloqué par des pirates', cable: 'Fibre abîmée', heat: 'Canicule', update: 'Mise à jour ratée', press: 'Journaliste', storm: 'Orage', bots: 'Robots', launch: 'Sortie d\'un grand jeu' };
  return `<div class="goal alert-${lv}"><div class="goal-top"><b>Alerte : ${lv.toUpperCase()}</b><span class="${lv === 'vert' ? 'okc' : 'warn'}">${S.servers.filter(sv => sv && sv.broken).length} panne(s)</span></div>` + L.map(e => {
    const left = fmtDur(e.until - S.t);
    if (e.choice === false) return `<small><b class="warn">${NAMES[e.id] || e.id}</b> · encore ${left}</small><br>`;
    if (e.id === 'ransom') return `<small><b class="warn">${NAMES[e.id]}</b> sur le serveur ${e.srv + 1} · ${left}</small><div class="row2"><button data-v="pay:ransom" ${S.money < e.price ? 'disabled' : ''}>PAYER ${fmtN(e.price)} $</button><button data-v="wait:ransom" class="ghost">ATTENDRE (10 MIN)</button></div>`;
    if (e.id === 'update') return `<small><b class="warn">${NAMES[e.id]}</b> · ${left}</small><div class="row2"><button data-v="pay:update" ${S.money < e.price ? 'disabled' : ''}>ANNULER LA MISE À JOUR ${fmtN(e.price)} $</button><button data-v="wait:update" class="ghost">LAISSER</button></div>`;
    if (e.id === 'press') return `<small><b>${NAMES[e.id]}</b> · ${left}</small><div class="row2"><button data-v="pay:press" ${S.money < e.price ? 'disabled' : ''}>INTERVIEW (COM.) ${fmtN(e.price)} $</button><button data-v="wait:press" class="ghost">IGNORER</button></div>`;
    return `<small><b class="${e.bad ? 'warn' : 'okc'}">${NAMES[e.id] || e.id}</b> · encore ${left}</small><br>`; }).join('') + `</div>`;
}
function crisisLogHTML() {
  const L = (S.crisisLog || []).slice(-12).reverse(), pb = S.plans && S.plans.backup, f = S.freq || 'normal';
  return `<div class="goal"><div class="goal-top"><b>Plan de secours</b><span>${pb ? 'prêt ✓' : ''}</span></div><small>Crises réglées 2× plus vite, événements 30 % moins graves.</small>${pb ? '' : `<button data-v="plan" class="wide" ${S.money < planPrice() ? 'disabled' : ''}>PRÉPARER LE PLAN — ${fmtN(planPrice())} $</button>`}</div>` +
    `<div class="goal"><div class="goal-top"><b>Fréquence des événements</b><span>${f}</span></div><div class="row3">${Object.keys(FREQ).map(k => `<button data-v="freq:${k}" class="${k === f ? '' : 'ghost'}">${k.toUpperCase()}</button>`).join('')}</div></div>` +
    `<p class="opt-h">Historique des crises</p>` + (L.length ? `<table class="dclist">${L.map(([d, h, c, t]) => `<tr><td>J${d} ${String(h).padStart(2, '0')} h</td><td>${c}</td><td class="warn">${t}</td></tr>`).join('')}</table>` : '<p class="opt">Aucune crise pour l\'instant.</p>');
}
const planPrice = () => Math.round(Math.max(2e5, dcPrice() * 0.2));
$('world-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-v]'); if (!b || b.disabled) return; const [a, id] = b.dataset.v.split(':');
  const E = (S.evts || []).find(x => x.id === id && x.until > S.t);
  if (a === 'pay' && E && buy(E.price)) {
    if (id === 'ransom') { unlockRansom(E); say('RANÇON PAYÉE : LE SERVEUR REDÉMARRE'); }
    if (id === 'update') say('MISE À JOUR ANNULÉE : TOUT REVIENT À LA NORMALE');
    if (id === 'press') { const n = Math.round(S.users * (S.rep >= 75 ? 0.04 : 0.01)); S.users += n; say(`BEL ARTICLE : +${fmtN(n)} CLIENTS`); }
    E.until = S.t;
  }
  if (a === 'wait' && E) { E.choice = false; if (id === 'press') { E.until = S.t; if (S.rep < 85) { S.users *= 0.98; say('ARTICLE NÉGATIF : −2 % DE CLIENTS', true); } else say('L\'ARTICLE EST NEUTRE'); } }
  if (a === 'plan' && buy(planPrice())) S.plans = Object.assign(S.plans || {}, { backup: true });
  if (a === 'freq') S.freq = id;
  save(); renderWorld();
});

// ---------- Lots G et H : interface téléphone et PC ----------
const OPT_LIST = [['bottombar', 'BARRE D\'ONGLETS EN BAS'], ['onehand', 'MODE UNE MAIN'], ['bignum', 'GROS CHIFFRES'], ['eco', 'ÉCONOMIE DE BATTERIE'], ['confirm', 'CONFIRMER LES GROS ACHATS', true], ['fps', 'AFFICHER LES IMAGES/S'], ['streamer', 'MODE STREAMER (NOM CACHÉ)']];
function extOptsHTML() {
  return `<p class="opt-h">Affichage et confort</p>` + OPT_LIST.map(([k, n, def], i) => { const on = OPTS[k] === undefined ? !!def : !!OPTS[k];
    return (i % 2 === 0 ? '<div class="row2 toggles">' : '') + `<button data-xo="${k}" class="${on ? '' : 'ghost'}">${n} : ${on ? 'OUI' : 'NON'}</button>` + (i % 2 === 1 || i === OPT_LIST.length - 1 ? (i % 2 === 0 ? '<span></span>' : '') + '</div>' : ''); }).join('') +
    `<p class="opt-h">Volumes</p><div class="row3 toggles">${[['volMusic', 'MUSIQUE'], ['volSfx', 'BRUITAGES'], ['volAlert', 'ALERTES']].map(([k2, n]) => `<button data-vol="${k2}">${n} ${Math.round((OPTS[k2] ?? 1) * 100)} %</button>`).join('')}</div>` +
    `<p class="opt-h">Logo de l'entreprise</p><div class="row2 toggles"><button data-logo="s" class="ghost">${logoSVG()} FORME : ${LOGO_SHAPES[((META.logo || {}).s || 0) % 4]}</button><button data-logo="c" class="ghost">COULEUR SUIVANTE</button></div>` +
    `<div class="row2 toggles"><button data-seedcopy="1" class="ghost">COPIER MA GRAINE (${S.seed || '?'})</button><span></span></div>` +
    `<div class="row2 toggles"><button data-xo="fullscreen" class="ghost">PLEIN ÉCRAN</button><button data-xo="keys" class="ghost">RACCOURCIS CLAVIER</button></div>`;
}
function applyExtOpts() {
  const B = document.body; B.classList.toggle('onehand', !!OPTS.onehand); B.classList.toggle('bignum', !!OPTS.bignum); B.classList.toggle('bottombar', !!OPTS.bottombar);
  $('tabbar').hidden = !OPTS.bottombar;
}
$('menu-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-xo]'); if (!b) return; const k = b.dataset.xo;
  if (k === 'fullscreen') { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); return; }
  if (k === 'keys') { showKeys(); return; }
  const def = (OPT_LIST.find(x => x[0] === k) || [])[2]; OPTS[k] = !(OPTS[k] === undefined ? !!def : OPTS[k]); saveOpts(); applyExtOpts(); sfx('tap'); renderMenu();
});
// 121. barre d'onglets en bas (option)
$('tabbar').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const t = b.dataset.go;
  if (t === 'room') { if (worldOpen) $('world-close').click(); if (menuOpen) $('menu-close').click(); }
  if (t === 'world' && (S.rank || 0) >= 1) { if (menuOpen) $('menu-close').click(); wTab = 'map'; openWorld(); }
  if (t === 'team' && (S.rank || 0) >= 1) { if (menuOpen) $('menu-close').click(); wTab = 'staff'; openWorld(); }
  if (t === 'menu') { if (worldOpen) $('world-close').click(); if (!menuOpen) $('btn-menu').click(); } });
// 122. glisser pour changer d'onglet dans Société
(() => { let sx = null, sy = 0; const el = $('world-body');
  el.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) { const T2 = ['map', 'staff', 'mkt', 'buy'], i = T2.indexOf(wTab); wTab = T2[(i + (dx < 0 ? 1 : T2.length - 1)) % T2.length]; renderWorld(); sfx('tap'); } }, { passive: true }); })();
// 131. bouton « retour en haut »
['menu-body', 'world-body'].forEach(id => { const el = $(id), up = document.createElement('button'); up.className = 'totop'; up.textContent = '↑'; up.hidden = true; el.parentElement.appendChild(up);
  el.addEventListener('scroll', () => { up.hidden = el.scrollTop < 500; }, { passive: true }); up.addEventListener('click', () => { el.scrollTo({ top: 0, behavior: 'smooth' }); }); });
// 132/133. recherche et filtre dans les améliorations (barre fixe au-dessus de la liste)
let upgQuery = '', upgAffordable = false;
$('upg-search').addEventListener('input', e => { upgQuery = e.target.value.trim().toLowerCase(); menuExtras(); });
$('upg-afford').addEventListener('click', () => { upgAffordable = !upgAffordable; $('upg-afford').classList.toggle('ghost', !upgAffordable); menuExtras(); });
function menuExtras() {
  $('upg-tools').hidden = menuTab !== 'upg';
  if (menuTab === 'upg') $('menu-body').querySelectorAll('.upg, .perk').forEach(r => { const txt = r.textContent.toLowerCase(), btn = r.querySelector('button');
    r.style.display = (upgQuery && !txt.includes(upgQuery)) || (upgAffordable && (!btn || btn.disabled)) ? 'none' : ''; });
  menuBadges();
}
// 134. pastilles sur les onglets
function menuBadges() {
  const set = (sel, on) => { const el = document.querySelector(sel); if (el) el.classList.toggle('badge', !!on); };
  set('#menu-tabs [data-tab=contracts]', contracts().some(K => K.state === 'offer') || (S.investor && S.investor.state === 'offer'));
  set('#menu-tabs [data-tab=fin]', chestReady());
  set('#menu-tabs [data-tab=upg]', UPGRADES.some(u => lvl(u.id) < u.max && upgOpen(u) && S.money >= upgCost(u)));
  set('#btn-menu', chestReady() || contracts().some(K => K.state === 'offer'));
}
function worldBadges() {
  const set = (sel, on) => { const el = document.querySelector(sel); if (el) el.classList.toggle('badge', !!on); };
  set('#world-tabs [data-wtab=map]', (S.evts || []).some(e => e.choice && e.until > S.t));
  set('#world-tabs [data-wtab=mkt]', ((S.world && S.world.deals) || []).some(D => D.state === 'offer'));
}
// 144. info-bulles : chaque bouton reprend la description de sa ligne
function addTitles(root) { if (!MOUSE) return; root.querySelectorAll('.upg, .perk').forEach(r => { const sm = r.querySelector('small'); if (sm) r.querySelectorAll('button').forEach(b => { if (!b.title) b.title = sm.textContent; }); }); }
// 136. bouton « tout réparer » / 137. bannière de crise cliquable
let fixAllAt = 0;
function extUI() {
  const now = performance.now(); if (now - fixAllAt < 400) return; fixAllAt = now;
  const broken = S.servers.map((sv, i) => (sv && sv.broken ? i : -1)).filter(i => i >= 0), cost = broken.reduce((a, i) => a + repairCost(S.servers[i], i), 0);
  const fb = $('fixall'); fb.hidden = !broken.length; if (broken.length) fb.textContent = `🛠 TOUT RÉPARER (${broken.length}) — ${fmtN(cost)} $`;
  worldBadges(); if (!menuOpen) menuBadges();
  applyExtOpts();
}
$('fixall').addEventListener('click', () => { S.servers.forEach((sv, i) => { if (sv && sv.broken) repair(sv, i); }); save(); });
canvas.addEventListener('pointerdown', e => {
  const rc = canvas.getBoundingClientRect();
  const by = Y(4) + k(44), my = e.clientY - rc.top;
  if (S.banner && S.banner.city && my >= by - 6 && my <= by + k(26) + 6 && (S.rank || 0) >= 1) { wSel = S.banner.city; wTab = 'map'; openWorld(); e.stopImmediatePropagation(); }
}, { capture: true });
// 130. appui long sur la salle = info-bulle (téléphone)
(() => { let t = null; canvas.addEventListener('pointerdown', e => { if (MOUSE) return; const [c, r] = cellAt(e); clearTimeout(t);
    t = setTimeout(() => { const txt = typeof hoverText === 'function' ? hoverText(c, r) : ''; if (!txt) return; const tip = $('hovertip'); tip.textContent = txt; tip.hidden = false; tip.style.left = '10px'; tip.style.top = '10px'; if (OPTS.vibe && navigator.vibrate) navigator.vibrate(15); setTimeout(() => { tip.hidden = true; }, 2500); }, 550); });
  ['pointerup', 'pointercancel', 'pointermove'].forEach(ev => canvas.addEventListener(ev, e => { if (ev !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 4) clearTimeout(t); })); })();
// 126. trésorerie négative → notification
let negNotified = false;
function stepUIWatch() { if (S.money < 0 && !negNotified) { negNotified = true; notify('Trésorerie négative : tes employés risquent de démissionner'); } if (S.money > 0) negNotified = false; }
// 141/142/146/147/149/152. PC : raccourcis
let hoverCell = null, clip = null, selBox = null, multiSel = [];
canvas.addEventListener('pointermove', e => { const [c, r] = cellAt(e); hoverCell = [c, r]; if (selBox) { selBox.c1 = c; selBox.r1 = r; } });
canvas.addEventListener('pointerdown', e => { if (e.shiftKey && e.button === 0) { const [c, r] = cellAt(e); selBox = { c0: c, r0: r, c1: c, r1: r }; multiSel = []; e.stopImmediatePropagation(); } }, { capture: true });
window.addEventListener('pointerup', () => { if (!selBox) return; const b = selBox; selBox = null; const [ca, cb] = [Math.min(b.c0, b.c1), Math.max(b.c0, b.c1)], [ra, rb] = [Math.min(b.r0, b.r1), Math.max(b.r0, b.r1)];
  multiSel = [...S.fans, ...S.upses, ...S.acs, ...S.solars, ...S.caches, ...(S.gear || [])].filter(o => o.c >= ca && o.c <= cb && o.r >= ra && o.r <= rb);
  if (multiSel.length) S.banner = { txt: `${multiSel.length} ÉQUIPEMENT(S) SÉLECTIONNÉ(S) : FLÈCHES POUR DÉPLACER, SUPPR POUR VENDRE`, life: 3.5 }; });
function moveMulti(dc, dr) {
  const ok = multiSel.every(o => { const c = o.c + dc, r = o.r + dr; return c >= 0 && r >= 0 && c < COLS() && r < ROWS() && !isReserved(c, r) && (!occupied(c, r) || multiSel.some(x => x.c === c && x.r === r)); });
  if (!ok) { S.banner = { txt: 'IMPOSSIBLE : UNE CASE EST DÉJÀ PRISE', life: 1.5, bad: true }; return; } multiSel.forEach(o => { o.c += dc; o.r += dr; }); save();
}
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const k = e.key;
  if (worldOpen && /^[1-4]$/.test(k)) { e.stopImmediatePropagation(); wTab = ['map', 'staff', 'mkt', 'buy'][+k - 1]; renderWorld(); return; }
  if (k === '?') { showKeys(); return; }
  if (k === 'f' || k === 'F') { if (!e.ctrlKey && !e.metaKey) (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); return; }
  if (multiSel.length && k.startsWith('Arrow')) { e.preventDefault(); e.stopImmediatePropagation(); moveMulti(k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0); return; }
  if (multiSel.length && (k === 'Delete' || k === 'Backspace')) { let back = 0; for (const o of multiSel) { const L = o.kind === 'fan' ? S.fans : o.kind === 'ups' ? S.upses : o.kind === 'ac' ? S.acs : o.kind === 'solar' ? S.solars : o.kind === 'cache' ? S.caches : S.gear;
      const i = L.indexOf(o); if (i >= 0) { L.splice(i, 1); back += Math.round((o.paid || 0) * sellRatio()); } } S.money += back; S.banner = { txt: `${multiSel.length} ÉQUIPEMENT(S) VENDU(S) : +${fmtN(back)} $`, life: 2.5 }; multiSel = []; save(); return; }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'c' && S.selected && typeof S.selected === 'object' && S.selected.kind) { clip = S.selected.kind; S.banner = { txt: `COPIÉ : ${clip.toUpperCase()} (CTRL+V SUR UNE CASE VIDE)`, life: 2 }; }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'v' && clip && hoverCell) { const [c, r] = hoverCell; if (c >= 0 && r >= 0 && c < COLS() && r < ROWS() && !isReserved(c, r) && !occupied(c, r)) { S.build = { c, r }; const B2 = BUILD.find(x => x.id === clip); if (B2) { const btn = document.createElement('button'); btn.dataset.build = clip; $('build-body').appendChild(btn); btn.click(); btn.remove(); } S.build = null; closeBuild(); } }
  if (k === 'Escape') multiSel = [];
}, { capture: true });
function showKeys() {
  const L = [['M', 'menu'], ['G', 'écran Gestion'], ['1 à 5', 'onglets de la société'], ['T', 'vue thermique'], ['1 à 8', 'choisir un serveur'], ['Espace / P', 'pause'], ['+ / −', 'vitesse'], ['Ctrl+Z', 'annuler (plusieurs fois)'], ['Ctrl+C / Ctrl+V', 'copier un équipement / le poser sous la souris'], ['Maj + glisser', 'sélectionner plusieurs équipements'], ['Flèches / Suppr', 'déplacer / vendre la sélection'], ['F', 'plein écran'], ['?', 'cette aide'], ['Échap', 'fermer']];
  S.tip = 'RACCOURCIS — ' + L.map(([a, b]) => `${a} : ${b}`).join(' · ');
}
// 155. images par seconde / 128. économie de batterie
let fpsN = 0, fpsT = performance.now(), fpsV = 0;
function drawFPS() { fpsN++; const now = performance.now(); if (now - fpsT > 1000) { fpsV = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
  if (OPTS.fps) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(4, 4, 64, 18); ctx.fillStyle = '#00FFAA'; ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(`${fpsV} img/s`, 8, 17); }
  if (selBox) { ctx.strokeStyle = '#FFB020'; ctx.setLineDash([4, 3]); ctx.lineWidth = 2; const ca = Math.min(selBox.c0, selBox.c1), ra = Math.min(selBox.r0, selBox.r1); ctx.strokeRect(X(ca), Y(ra), (Math.abs(selBox.c1 - selBox.c0) + 1) * cell, (Math.abs(selBox.r1 - selBox.r0) + 1) * cell); ctx.setLineDash([]); }
  for (const o of multiSel) { ctx.strokeStyle = '#FFB020'; ctx.lineWidth = 2; ctx.strokeRect(X(o.c) + 2, Y(o.r) + 2, cell - 4, cell - 4); } }
// 142. clic droit sur une ville de la carte : +1 baie (ou sélection)
$('world-map').addEventListener('contextmenu', e => { e.preventDefault(); const cv = $('world-map'), rc = cv.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top; let best = null, bd = 24;
  for (const c of CITIES) { if (c.secret && !c.secret()) continue; const [x, y] = mapXY(c.lon, c.lat, rc.width, rc.height), dd = Math.hypot(x - mx, y - my); if (dd < bd) { bd = dd; best = c; } }
  if (!best) return; wSel = best.id; const d = worldDCs().find(o => o.city === best.id); if (d && buy(rackPrice2())) { d.racks++; S.banner = { txt: `+1 BAIE À ${best.name.toUpperCase()}`, life: 1.5 }; } renderWorld(); });
// 158. tri des colonnes
let dcSort = 'inc';
$('world-body').addEventListener('click', e => { const th = e.target.closest('th[data-sort]'); if (th) { dcSort = th.dataset.sort; renderWorld(); } });
// 159. exporter les statistiques
function exportStats() {
  const rows = [['Statistique', 'Valeur'], ['Jour', dayNumber()], ['Clients', Math.round(S.users)], ['Argent', Math.round(S.money)], ['Argent gagné', Math.round(S.stats.earned)], ['Factures', Math.round(S.stats.bills)], ['Requêtes traitées', S.processed], ['Requêtes perdues', S.lost], ['Datacenters', worldDCs().length], ['Baies', totalRacks()], ['Valeur', valuation()], [], ['Heure', 'Clients', 'Argent', 'Bénéfice cumulé'], ...(S.hist || []).map((h, i) => [i, ...h])];
  const csv = rows.map(r => r.join(';')).join('\n'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `cloud-empire-stats-jour${dayNumber()}.csv`; a.click();
}
$('menu-body').addEventListener('click', e => { if (e.target.closest('button[data-xstats]')) exportStats(); });

$('ov-more').addEventListener('click', () => { const g = $('ov-goals'); g.hidden = !g.hidden; $('ov-more').textContent = g.hidden ? 'VOIR LE DÉTAIL' : 'MASQUER LE DÉTAIL'; });
$('ov-btn').addEventListener('click', () => { $('ov-more').hidden = true; });

// ---------- Lot I : ambiance ----------
const LOAD_TIPS = ['Astuce : une allée de serveurs du même type chauffe 10 % de moins.', 'Astuce : les techniciens réparent tout seuls les serveurs en panne.', 'Astuce : le coffre du jour t\'attend dans Menu → $.', 'Astuce : chaque agrandissement fait compter plus de clients par requête.', 'Astuce : le bouton C\'EST QUOI ? explique chaque élément de la salle.', 'Astuce : les heures creuses (22 h – 6 h) divisent la facture d\'électricité par 2.', 'Astuce : appuie longtemps sur la salle pour voir les infos d\'une case.', 'Astuce : le plan de secours règle les crises deux fois plus vite.'];
let rainNode = null;
function rainAmb(want) {                          // 169. pluie : bruit blanc filtré quand il pleut
  const on = want && weather() === 'pluie' && OPTS.ambient !== false;
  if (on && !rainNode) { try { const len = actx.sampleRate * 2, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = actx.createBufferSource(); src.buffer = buf; src.loop = true; const hp = actx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2500; hp.Q.value = 0.6; const g = actx.createGain(); g.gain.value = 0;
      src.connect(hp).connect(g).connect(actx.destination); src.start(); rainNode = { src, g }; } catch { return; } }
  if (rainNode) rainNode.g.gain.setTargetAtTime(on ? 0.012 * (OPTS.volSfx ?? 1) : 0, actx.currentTime, 1);
}
function fireworks(sec) {                         // 176/178. feux d'artifice
  if (OPTS.eco) return;
  const cv = document.createElement('canvas'); cv.className = 'fw'; document.body.appendChild(cv);
  const g = cv.getContext('2d'), Wd = cv.width = innerWidth, Hd = cv.height = innerHeight, cols = ['#00DCFF', '#00FFAA', '#FFB020', '#FF5CC8', '#A07CFF'], P = []; let next = 0; const t0 = performance.now();
  (function fr(now) { const e = (now - t0) / 1000; g.clearRect(0, 0, Wd, Hd);
    if (e < sec && now > next) { next = now + 280; const x = Wd * (0.15 + Math.random() * 0.7), y = Hd * (0.1 + Math.random() * 0.35), c = cols[Math.floor(Math.random() * 5)]; for (let i = 0; i < 40; i++) { const a = Math.PI * 2 * i / 40, v = 1.5 + Math.random() * 2.5; P.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, c }); } }
    for (const p of P) { p.x += p.vx; p.y += p.vy; p.vy += 0.04; p.l -= 0.012; g.globalAlpha = Math.max(0, p.l); g.fillStyle = p.c; g.fillRect(p.x, p.y, 3, 3); }
    for (let i = P.length - 1; i >= 0; i--) if (P[i].l <= 0) P.splice(i, 1);
    if (e < sec + 1.5) requestAnimationFrame(fr); else cv.remove(); })(t0);
}
const LOGO_SHAPES = ['rond', 'carré', 'triangle', 'losange'], LOGO_COLS = ['#00DCFF', '#A07CFF', '#00FFAA', '#FFB020', '#3BA0FF'];
function logoSVG() { const L = META.logo || { s: 0, c: 0 }, col = LOGO_COLS[L.c % 5], sh = [`<circle cx="8" cy="8" r="6"/>`, `<rect x="2" y="2" width="12" height="12" rx="2"/>`, `<path d="M8 2 L14 14 L2 14 Z"/>`, `<path d="M8 1 L15 8 L8 15 L1 8 Z"/>`][L.s % 4];
  return `<svg class="logo16" viewBox="0 0 16 16" fill="${col}">${sh}</svg>`; }
const esc2 = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function drawAmbience() {                         // 171. écran de la salle / 172. chaleur qui monte
  if (OPTS.eco) return;
  const rate = S.processedWindow.length / 3; label(`${rate.toFixed(1).replace('.', ',')} req/s`, X(lb.c + lb.w) + k(30), Y(lb.r) + k(10), 'rgba(0,220,255,.75)', k(8));
  const t = performance.now() / 1000;
  S.servers.forEach((sv, i) => { if (!sv) return; const T2 = tempAt(SLOTS[i].c, SLOTS[i].r); if (T2 < 60) return; const a = Math.min(0.6, (T2 - 60) / 40);
    for (let n = 0; n < 3; n++) { const ph = (t * 0.8 + n / 3 + i * 0.13) % 1; ctx.fillStyle = `rgba(255,140,40,${(a * (1 - ph)).toFixed(2)})`; ctx.beginPath(); ctx.arc(X(SLOTS[i].c) + cell * (0.3 + 0.2 * n) + Math.sin(t * 3 + n) * k(3), Y(SLOTS[i].r) - ph * cell * 0.6, k(2.2), 0, Math.PI * 2); ctx.fill(); } });
}
// 173/174. avions et lumières de la nuit sur la carte (appelé depuis drawWorldMap)
function drawMapLife(g, w, h, px, py) {
  if (OPTS.eco) return; const t = performance.now() / 1000;
  worldDCs().forEach((d, i) => { const c = cityOf(d.city), [x, y] = mapXY(c.lon, c.lat, w, h), u = ((t * 0.12 + i * 0.37) % 1), cx = (px + x) / 2, cy = Math.min(py, y) - 30;
    const bx = (1 - u) * (1 - u) * px + 2 * (1 - u) * u * cx + u * u * x, by = (1 - u) * (1 - u) * py + 2 * (1 - u) * u * cy + u * u * y; g.fillStyle = '#E6F4FF'; g.fillRect(bx - 1, by - 1, 2.5, 2.5);
    const lh = localHour(c.reg); if (lh < 6 || lh > 20) { g.fillStyle = 'rgba(255,200,80,.25)'; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill(); } });
}
// ---------- Lot J : progression ----------
const COLLECT = [['gold', 'Serveur doré'], ['crystal', 'Câble de cristal'], ['badge', 'Badge du fondateur'], ['fan', 'Ventilateur légendaire'], ['chip', 'Puce prototype'], ['disk', 'Disque du premier client'], ['key', 'Clé du datacenter n° 1'], ['trophy', 'Trophée du cloud']];
function dropItem() { const have = S.collect = S.collect || []; const left = COLLECT.filter(x => !have.includes(x[0])); if (!left.length) return; const it = left[Math.floor(Math.random() * left.length)]; have.push(it[0]);
  if (!catchup) { S.banner = { txt: `OBJET RARE TROUVÉ : ${it[1].toUpperCase()} (+1 % DE REVENUS)`, life: 4 }; sfx('vip'); } }
function finalScore() { const hrs = Math.max(1, S.t / 3600); return Math.round(Math.log10(valuation() + 1) * 1000 + Math.log10(S.users + 1) * 600 + Math.max(0, 4000 - hrs * 25) + (S.collect || []).length * 100 + (META.prestige || 0) * 250); }
let streakDone = false, careerAcc = 0;
function stepProgress(dt) {
  // 191. série de jours
  if (!streakDone && S.started && !catchup) { streakDone = true; const st = META.streak || { last: '', n: 0 }, td = today(), y = new Date(Date.now() - 864e5), yd = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
    if (st.last !== td) { st.n = st.last === yd ? st.n + 1 : 1; st.last = td; META.streak = st;
      if (st.n % 7 === 0) { META.points = (META.points || 0) + 2; const v = Math.max(1000, Math.round(Math.max(0, incomePerHour()))); S.money += v; S.banner = { txt: `${st.n} JOURS DE SUITE ! +2 POINTS DE BOUTIQUE ET +${fmtN(v)} $`, life: 5 }; sfx('rank'); }
      else S.banner = { txt: `SÉRIE : ${st.n} JOUR(S) DE SUITE (RÉCOMPENSE AU 7E)`, life: 3.5 }; saveMeta(); } }
  // 187. carrière / 200. parcours
  if ((careerAcc += dt) >= 30) { careerAcc = 0; const C = META.career = META.career || {}; C.earned = (C.earned || 0) + Math.max(0, S.stats.earned - (S.careerMark || S.stats.earned)); S.careerMark = S.stats.earned;
    C.bestUsers = Math.max(C.bestUsers || 0, Math.round(S.users)); C.bestRank = Math.max(C.bestRank || 0, S.rank || 0); C.wins = META.wins || 0; const sc = finalScore(); if (sc > (META.bestScore || 0) && (S.rank || 0) >= 3) META.bestScore = sc; saveMeta();
    const P = S.parcours = S.parcours || []; if (!P.length || S.t - P[P.length - 1][0] >= 1800) { P.push([Math.round(S.t), Math.round(S.users)]); if (P.length > 120) P.splice(1, 1); } }
  if (S.sandbox && S.money < 1e14) S.money = 1e15;
  // 188. grandes dates : rachats et mégaprojets
  const w = S.world; if (w) { const n = (w.bought || []).length + (w.mega || []).length; if (S.lastBig == null) S.lastBig = n; if (n > S.lastBig) { S.lastBig = n; (S.runLog = S.runLog || []).push([dayNumber(), [...(w.mega || []).map(m => (MEGA.find(x => x.id === m) || {}).name), ...(w.bought || []).map(b => 'Rachat de ' + (RIVALS.find(x => x.id === b) || {}).name)].pop()]); } }
}
function progressHTML() {                          // onglet STATS : parcours, carrière, code record
  const P = S.parcours || [], C = META.career || {}, code = btoa(unescape(encodeURIComponent(JSON.stringify({ n: companyName(), u: C.bestUsers || 0, s: META.bestScore || 0, r: C.bestRank || 0, w: META.wins || 0 }))));
  return `<div class="goal"><div class="goal-top"><b>Ton parcours</b><span>score ${fmtN(finalScore())}</span></div>${lineSVG(P.map(x => Math.log10(Math.max(1, x[1]))), '#00DCFF')}<small>Clients (échelle logarithmique), du garage à aujourd'hui.</small>` +
    ((S.runLog || []).length ? `<table>${S.runLog.slice(-10).reverse().map(([d, t]) => `<tr><td>Jour ${d}</td><td>${esc2(t)}</td></tr>`).join('')}</table>` : '') + `</div>` +
    `<div class="goal"><div class="goal-top"><b>Carrière (toutes les parties)</b><span>${C.games || 1} partie(s)</span></div><small>Argent gagné : ${fmtN(C.earned || 0)} $ · record de clients ${fmtN(C.bestUsers || 0)} · meilleur rang ${RANKS[C.bestRank || 0].name} · empires ${META.wins || 0} · prestige ${META.prestige || 0} (+${(META.prestige || 0) * 10} % partout) · meilleur score ${fmtN(META.bestScore || 0)}${(META.best || {}).sale ? ` · meilleure vente ${fmtN(META.best.sale)} $` : ''} · série ${(META.streak || {}).n || 0} jour(s)</small></div>` +
    `<div class="goal"><div class="goal-top"><b>Comparer avec un ami</b><span></span></div><small>Ton code record : <b class="code">${code}</b></small><div class="row2"><button data-p="copy">COPIER MON CODE</button><button data-p="cmp" class="ghost">COLLER LE CODE D'UN AMI</button></div>${friendCmp ? friendCmp : ''}</div>`;
}
let friendCmp = '';
function collectHTML() { const have = S.collect || []; return `<p class="opt-h">Collection d'objets rares (${have.length}/${COLLECT.length}) · +1 % de revenus chacun</p><div class="achs">` + COLLECT.map(([id, n]) => `<div class="ach${have.includes(id) ? ' on' : ''}"><b>${have.includes(id) ? '◆' : '◇'} ${n}</b><small>${have.includes(id) ? 'trouvé' : 'contrats, grands comptes, crises réglées…'}</small></div>`).join('') + `</div>`; }
function endgameHTML() {                           // 182/194. nouvelle ère et vente
  const rk = S.rank || 0, sale = valuation();
  return `<p class="opt"><b>FIN DE PARTIE</b></p>` +
    `<div class="upg"><div class="upg-txt"><b>Nouvelle ère (prestige)</b><small>Recommence une partie avec +10 % de revenus et de croissance pour toujours (cumulable). Débloqué à Empire mondial.</small></div><button data-p="era" ${S.won ? '' : 'disabled'}>${S.won ? (eraArm > Date.now() ? 'CONFIRMER' : 'RECOMMENCER') : '🔒 ' + RANKS[6].name}</button></div>` +
    `<div class="upg"><div class="upg-txt"><b>Vendre l'entreprise</b><small>Une autre fin : vends ta société au prix de sa valeur (${fmtN(sale)} $), ton score est enregistré et tu repars de zéro avec +1 prestige.</small></div><button data-p="sell" class="danger2" ${rk >= 5 ? '' : 'disabled'}>${rk >= 5 ? (sellArm > Date.now() ? 'CONFIRMER' : 'VENDRE') : '🔒 ' + RANKS[5].name}</button></div>`;
}
let eraArm = 0, sellArm = 0;
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-p]'); if (!b || b.disabled) return; const a = b.dataset.p;
  if (a === 'copy') { const el = document.querySelector('.code'); if (el && navigator.clipboard) navigator.clipboard.writeText(el.textContent).catch(() => {}); S.banner = { txt: 'CODE COPIÉ : ENVOIE-LE À UN AMI', life: 2.5 }; }
  if (a === 'cmp') { const v = prompt('Colle le code record de ton ami'); if (v) { try { const f = JSON.parse(decodeURIComponent(escape(atob(v.trim())))), C = META.career || {};
        const row = (n, a2, b2) => `<tr><td>${n}</td><td class="${a2 >= b2 ? 'okc' : ''}">${fmtN(a2)}</td><td class="${b2 > a2 ? 'okc' : ''}">${fmtN(b2)}</td></tr>`;
        friendCmp = `<table><tr><th></th><th>Toi</th><th>${esc2(f.n)}</th></tr>${row('Record de clients', C.bestUsers || 0, f.u)}${row('Meilleur score', META.bestScore || 0, f.s)}${row('Meilleur rang', C.bestRank || 0, f.r)}${row('Empires', META.wins || 0, f.w)}</table>`; } catch { S.banner = { txt: 'CODE INVALIDE', life: 2, bad: true }; } } }
  if (a === 'era' && S.won) { if (eraArm > Date.now()) { eraArm = 0; worldOpen = false; $('world').classList.add('hidden'); startNewRun({ prestige: true }); celebrate('NOUVELLE ÈRE', `Prestige ${META.prestige} : +${META.prestige * 10} % partout`); } else eraArm = Date.now() + 3000; }
  if (a === 'sell' && (S.rank || 0) >= 5) { if (sellArm > Date.now()) { sellArm = 0; const v = valuation(), best = META.best || (META.best = { rank: 0, users: 0 }); best.sale = Math.max(best.sale || 0, v); META.bestScore = Math.max(META.bestScore || 0, finalScore()); saveMeta();
      worldOpen = false; $('world').classList.add('hidden'); startNewRun({ prestige: true }); celebrate('ENTREPRISE VENDUE', `${fmtN(v)} $ · prestige ${META.prestige}`); } else sellArm = Date.now() + 3000; }
  if (worldOpen) renderWorld(); if (menuOpen) renderMenu();
});

$('menu-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-vol], button[data-logo], button[data-seedcopy]'); if (!b) return;
  if (b.dataset.vol) { const k2 = b.dataset.vol, v = OPTS[k2] ?? 1; OPTS[k2] = v >= 1 ? 0 : Math.round((v + 0.25) * 100) / 100; saveOpts(); }
  if (b.dataset.logo) { META.logo = META.logo || { s: 0, c: 0 }; META.logo[b.dataset.logo] = (META.logo[b.dataset.logo] || 0) + 1; saveMeta(); }
  if (b.dataset.seedcopy && navigator.clipboard) { navigator.clipboard.writeText(String(S.seed || '')).catch(() => {}); S.banner = { txt: `GRAINE ${S.seed} COPIÉE : UN AMI PEUT JOUER LA MÊME PARTIE`, life: 3 }; }
  sfx('tap'); renderMenu();
});

// ===================== UN SEUL DATACENTER : bureau du gérant et chantiers =====================
const WORKS = [
  { id: 'roof',  name: 'Toiture solaire',               txt: 'Des panneaux sur tout le toit : la facture d\'électricité baisse de 30 %.', price: 1e6, rank: 2 },
  { id: 'fiber', name: 'Fibre directe',                 txt: 'Un deuxième câble Internet : ta salle peut recevoir 50 % de requêtes en plus.', price: 5e6, rank: 3 },
  { id: 'line',  name: 'Ligne électrique dédiée',       txt: 'Un câble électrique rien que pour toi : +50 % de puissance disponible.', price: 1e7, rank: 3 },
  { id: 'river', name: 'Refroidissement à l\'eau de rivière', txt: 'L\'eau froide de la rivière refroidit la salle : −20 % de chaleur partout.', price: 1e8, rank: 4 },
  { id: 'vault', name: 'Salle blindée',                 txt: 'Murs renforcés et accès surveillés : les attaques et les pannes du quartier font moitié moins de dégâts.', price: 3e8, rank: 4 },
  { id: 'ai',    name: 'Centre de contrôle IA',         txt: 'Une IA pilote ta salle : serveurs 15 % plus rapides et chaque requête compte 25 % de clients en plus.', price: 2e9, rank: 5 },
];
const hasWork = id => !!(S && S.world && (S.world.works || []).includes(id));
function officeHTML() {                            // onglet BUREAU : ton datacenter d'un coup d'œil, en mots simples
  const st = STAGES[stage()], N = nextStage(), used = S.servers.filter(Boolean).length, cap = roomClients(), F = worldFlow(), bn = bottleneck();
  const fill = Math.min(100, S.users / Math.max(1, cap) * 100);
  return evCards() + `<div class="goal"><div class="goal-top"><b>Ton datacenter : ${st.name}</b><span>étape ${stage() + 1}/${STAGES.length}</span></div>` +
    `<small>${used} serveur(s) sur ${st.srv} emplacements. Ta salle peut servir environ <b>${fmtN(cap)} clients</b> en ce moment.${reqScale() > 1 ? ` Plus ta salle est grande et moderne, plus chaque requête qui circule représente de clients (×${String(reqScale()).replace('.', ',')}).` : ''}</small>` +
    `<div class="bar"><div style="width:${fill.toFixed(1)}%"></div></div><small>${fmtN(S.users)} clients / ${fmtN(cap)} places${F.u > 0.02 ? ` · <b class="warn">${Math.round(F.u * 100)} % n'ont pas de place</b>` : ' · tout le monde est servi'}</small>` +
    (bn ? `<small><br>Ce qui te freine en ce moment : <b class="warn">${bn}</b>.</small>` : '') +
    (N ? `<button data-room="1" class="wide" ${S.money < N.price ? 'disabled' : ''}>AGRANDIR : ${N.name.toUpperCase()} (${N.srv} EMPLACEMENTS) — ${fmtN(N.price)} $</button>` : '<p class="opt">Ta salle a atteint sa taille maximale.</p>') + `</div>` +
    `<div class="goal"><div class="goal-top"><b>Conseils du jour</b><span></span></div><small>${advice().map(a => '• ' + a).join('<br>')}</small></div>`;
}
function advice() {                                // conseils simples, selon la situation
  const L = [], F = worldFlow();
  if (F.u > 0.05) L.push(srvCount() < openSlots().length ? 'Des clients attendent : achète un serveur sur un emplacement vide (+).' : nextStage() ? 'Toutes les places sont prises : agrandis ta salle.' : 'Monte le niveau de tes serveurs pour en servir plus.');
  if (S.servers.some(sv => sv && sv.broken)) L.push('Un serveur est en panne : touche-le pour le réparer (ou embauche des techniciens).');
  if (bottleneck() === 'l\'électricité') L.push('Ton électricité est au maximum : augmente l\'abonnement sur le tableau électrique (en haut à gauche).');
  if (S.servers.some((sv, i) => sv && tempAt(SLOTS[i].c, SLOTS[i].r) > CFG.heat.slow1)) L.push('Ça chauffe : pose des ventilateurs ou une clim à côté des serveurs rouges.');
  if (S.rep < 70) L.push('La satisfaction baisse : des requêtes se perdent. Ajoute de la capacité avant de faire de la pub.');
  if (!L.length) L.push(F.u < 0.01 && S.users > roomClients() * 0.7 ? 'Tu approches de la limite : prépare le prochain agrandissement.' : 'Tout va bien : lance une campagne (onglet CLIENTS) pour attirer du monde.');
  return L;
}
function worksHTML() {
  const rk = S.rank || 0, w = W();
  return `<p class="opt">Les chantiers améliorent tout ton bâtiment, une fois pour toutes.</p>` + WORKS.map(x => { const own = (w.works || []).includes(x.id), lock = rk < x.rank;
    return `<div class="upg"><div class="upg-txt"><b>${x.name}</b><small>${x.txt}</small></div><button data-work="${x.id}" ${own || lock || S.money < x.price ? 'disabled' : ''}>${own ? 'FAIT ✓' : lock ? '🔒 ' + RANKS[x.rank].name : fmtN(x.price) + ' $'}</button></div>`; }).join('');
}
$('world-body').addEventListener('click', e => {
  const b = e.target.closest('button[data-work], button[data-room]'); if (!b || b.disabled) return;
  if (b.dataset.room) expandRoom();
  if (b.dataset.work) { const x = WORKS.find(y => y.id === b.dataset.work), w = W(); w.works = w.works || [];
    if (x && !w.works.includes(x.id) && (S.rank || 0) >= x.rank && buy(x.price)) { w.works.push(x.id); (S.runLog = S.runLog || []).push([dayNumber(), `Chantier : ${x.name}`]); celebrate('CHANTIER TERMINÉ', x.name); sfx('dcopen'); } }
  save(); renderWorld();
});

// ===================== COMPRENDRE LE JEU : lexique et bouton « C'est quoi ? » =====================
const GLOSS = {
  'Datacenter': 'Un bâtiment rempli d\'ordinateurs allumés jour et nuit. Les sites web, les applis et les jeux en ligne y sont stockés et y tournent.',
  'Serveur': 'Un ordinateur sans écran, très puissant, qui répond aux demandes des clients. Plus il a de niveaux, plus il va vite.',
  'Requête': 'Une demande d\'un client : afficher une page, envoyer une photo, lancer une vidéo… Chaque point lumineux dans la salle en est une.',
  'Répartiteur (load balancer)': 'Le chef d\'orchestre : il envoie chaque requête vers un serveur libre pour que personne n\'attende.',
  'Pare-feu': 'Un filtre à l\'entrée : il bloque les fausses requêtes envoyées par des pirates (les points rouges).',
  'Attaque DDoS': 'Des pirates envoient des milliers de fausses requêtes en même temps pour bloquer ta salle. Le pare-feu les arrête.',
  'Base de données (BDD)': 'Un grand classeur numérique (comptes, commandes…). Seuls les serveurs BDD savent le lire.',
  'GPU': 'Un serveur avec une carte graphique : idéal pour les images, les vidéos et l\'intelligence artificielle, mais il chauffe plus.',
  'Fibre optique': 'Le gros câble qui relie ta salle à Internet. S\'il est trop petit, les requêtes font la queue dehors.',
  'Onduleur': 'Une grosse batterie de secours : si le courant coupe, il garde la salle allumée quelques instants.',
  'Tableau électrique et abonnement': 'L\'abonnement fixe combien d\'électricité tu peux utiliser en même temps. Si tu dépasses, le disjoncteur saute et tout s\'éteint.',
  'Watts (W)': 'L\'unité de l\'électricité consommée. Chaque serveur, ventilateur ou clim en utilise.',
  'Usure': 'Comme une voiture, un serveur s\'abîme. L\'entretien le remet à neuf ; à 100 % d\'usure il tombe en panne.',
  'Satisfaction': 'L\'humeur de tes clients. Elle baisse quand des requêtes se perdent ou attendent trop, et elle fait venir (ou partir) du monde.',
  'Cache': 'Une mémoire rapide qui garde les pages les plus demandées et les renvoie sans déranger les serveurs.',
};
const WHAT = {   // explications simples affichées par « C'EST QUOI ? »
  lb: 'Répartiteur (load balancer)', firewall: 'Pare-feu', internet: 'Fibre optique', panel: 'Tableau électrique et abonnement',
  fan: 'Ventilateur : il souffle de l\'air frais sur les 9 cases autour de lui (3×3). Plus vite = plus de froid mais plus d\'électricité.',
  ac: 'Climatiseur : il refroidit fort 3 rangées entières, mais met du temps à démarrer et consomme beaucoup.',
  solar: 'Panneau solaire : de l\'électricité gratuite pendant la journée.', ups: 'Onduleur', cache: 'Cache',
  server: 'Serveur', slot: 'Emplacement vide : touche-le pour acheter un serveur. Standard = pour presque tout ; BDD = bases de données ; GPU = images, vidéos, IA.',
};
const whatText = key => { const v = WHAT[key]; if (!v) return null; return GLOSS[v] ? `${v.toUpperCase()} — ${GLOSS[v]}` : v; };
function whatKey(sel) {
  if (sel === 'lb' || sel === 'firewall' || sel === 'internet' || sel === 'panel') return sel;
  if (typeof sel === 'number') return S.servers[sel] ? 'server' : 'slot';
  if (sel && sel.kind) return { fan: 'fan', ac: 'ac', solar: 'solar', ups: 'ups', cache: 'cache' }[sel.kind] || null;
  return null;
}
const _infoFor = infoFor;
infoFor = function (sel) {
  const r = _infoFor(sel), key = whatKey(sel != null ? sel : (S.slotSel != null ? S.slotSel : null));
  if (r && key && whatText(key) && Array.isArray(r[1]) && r[1].length < 4) r[1] = [...r[1], { label: 'C\'EST QUOI ?', tone: 'ghost', run: () => { S.tip = whatText(key); } }];
  return r;
};

// ===================== DÉMARRAGE =====================
new ResizeObserver(resize).observe(document.getElementById('stage'));
resize();
const savedAt = load();
if (savedAt) { S.running = true; startCatchup((Date.now() - savedAt) / 1000); }
else { newGame(); S.running = false; $('overlay').classList.remove('hidden');
  if (OLD_SAVE) { $('ov-title').textContent = 'GROSSE MISE À JOUR'; $('ov-text').textContent = 'Cloud Empire devient le jeu du gérant d\'UN seul datacenter : le tien !\n\nPars d\'un garage avec 4 serveurs et agrandis ta salle jusqu\'au grand hall de 32 serveurs. Embauche ton équipe, attire des clients, lance des chantiers et deviens le datacenter n° 1.\n\nTout le monde repart de zéro.'; }
  if (!META.company) { $('ov-name').hidden = false; $('ov-btn').textContent = 'CRÉER MON ENTREPRISE'; } }
S.thermal = false;
requestAnimationFrame(loop);
