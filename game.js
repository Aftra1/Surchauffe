// SURCHAUFFE — Étape 6 : événements (pic viral, DDoS, ventilateur bloqué, canicule) et mini-jeux
'use strict';

// ---------- Réglages (faciles à équilibrer) ----------
const CFG = {
  cols: 6, rows: 9,
  nightSeconds: 180,          // durée réelle d'une nuit (23 h -> 6 h)
  // Phases de la nuit (fractions de la nuit : 23 h = 0, 6 h = 1) et débit de requêtes au début/à la fin de chacune
  phases: [
    { name: 'CALME',  to: 2 / 7,   r0: 1,   r1: 2.5 },  // 23 h → 1 h
    { name: 'MONTÉE', to: 5 / 7,   r0: 2.5, r1: 8 },    // 1 h → 4 h
    { name: 'RUSH',   to: 6.5 / 7, r0: 8,   r1: 12 },   // 4 h → 5 h 30
    { name: 'FIN',    to: 1,       r0: 12,  r1: 5 },    // 5 h 30 → 6 h
  ],
  pauseBefore: ['MONTÉE', 'RUSH'], // courte pause (temps arrêté) avant ces phases
  prepTime: 30,               // s de préparation avant la nuit (temps arrêté)
  pauseTime: 10,              // s de pause entre deux phases
  travelSpeed: 4,             // cases / s le long des câbles
  request: { process: 0.5, timeout: 8, gain: 1 },
  server: { cores: 2, queue: 6, price: 100 },
  lb: { buffer: 10, rate: 20 }, // file tampon + requêtes envoyées / s
  startMoney: 250,
  repStart: 80, repLoss: 2, repGainEvery: 20, repGain: 0.5,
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
  fan: { price: 30, cool: [0, 1, 2, 3] }, // °C/s retirés sur la zone 3×3, par vitesse 0/1/2/3
  power: {
    base: 1000,            // W fournis par l'arrivée secteur au départ
    upgrade: 500, upgradePrice: 150, maxUpgrades: 3,  // augmenter l'abonnement
    server: [200, 400],    // W d'un serveur : à vide / à pleine charge
    lb: 100,               // W du load balancer
    fan: [0, 30, 60, 100], // W d'un ventilateur selon sa vitesse
    tripDelay: 2.5,        // s de surcharge avant que le disjoncteur saute
    offlineRepLoss: 1.2,   // % de réputation perdus par seconde quand le site est hors ligne (plus de courant)
    billPerKw: 10,         // $ par kW moyen consommé, facturés à chaque heure de jeu
    ups: { price: 150, capacity: 20000, recharge: 250 }, // onduleur : réserve en joules, recharge en W
    outage: { at: 0.6, duration: 12, warn: 6 },          // coupure : vers 3 h du matin, 12 s, annoncée 6 s avant
  },
  sellRatio: 0.5,
  // Événements de la nuit (at = fraction de la nuit, ±2 % au hasard). Tous annoncés 5 s avant, sauf le DDoS.
  events: [
    { at: 0.33, type: 'viral', dur: 20 },
    { at: 0.45, type: 'fan' },
    { at: 0.55, type: 'ddos', count: 14, dur: 9 },
    { at: 0.72, type: 'heatwave', dur: 38 },
    { at: 0.79, type: 'fan' },
    { at: 0.86, type: 'ddos', count: 22, dur: 10 },
  ],
  eventWarn: 5,
  viralMult: 2,
  heatwave: 8,                 // °C ajoutés à la salle pendant la canicule
  ddos: { speed: 1.6, leakLoss: 1, leakHeat: 4 }, // vitesse (cases/s) · requêtes légitimes perdues et chaleur par pique qui passe
  firewall: { price: 120, upgradePrice: 150, block: [0, 0.9, 1], power: 80, heat: 0.5 }, // niveau 0 = pas installé
  clean: { rub: 9, idle: 4 },  // cases de frottement pour nettoyer un ventilateur · s sans frotter avant d'abandonner
};
const MODES = [
  { id: 'rr',    name: 'TOUR PAR TOUR' },
  { id: 'least', name: 'MOINS CHARGÉ' },
];

// ---------- Plan de la salle ----------
const internet = { c: 2, r: 0, w: 2 };
const lb = { c: 2, r: 3, w: 2 };
const SLOT_COLS = [1, 2, 3, 4];
const SLOT_ROW = 7;
const panel = { c: 0, r: 0, w: 2 };
const firewall = { c: 2, r: 2, w: 2 }; // posé sur le câble Internet, juste au-dessus du load balancer

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let cell = 40, offX = 0, offY = 0;
let S;

// Câbles (coordonnées en cases)
const PATH_IN = [[3, 1], [3, 3]];
function pathToSlot(i) {
  const x = SLOT_COLS[i] + 0.5, sx = 2.6 + i * 0.27; // chaque sortie du LB est décalée
  const y = (i === 0 || i === 3) ? 5.3 : 5.7; // deux niveaux : les câbles ne se croisent pas
  return [[sx, 4], [sx, y], [x, y], [x, SLOT_ROW]];
}
const PATHS_OUT = SLOT_COLS.map((_, i) => pathToSlot(i));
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

function newServer() { return { queue: [], cores: [], incoming: 0, processed: 0, crashed: 0, off: false }; }

function newGame() {
  S = {
    t: 0, running: true, spawnAcc: 0, lbAcc: 0, rrIndex: 0, mode: 0,
    rep: CFG.repStart, money: CFG.startMoney,
    processed: 0, lost: 0, fastCount: 0,
    arrivedWindow: [], processedWindow: [],
    inbound: [],            // Internet -> LB
    lbBuffer: [],           // en attente dans le load balancer
    outbound: [],           // LB -> serveur
    servers: [newServer(), null, null, null],
    selected: null,         // 'lb' | numéro de case | {fan} | null
    T: new Array(CFG.cols * CFG.rows).fill(CFG.heat.ambient), // température de chaque case
    fans: [],               // {kind:'fan', c, r, speed, angle}
    upses: [],              // {kind:'ups', c, r, charge}
    power: { cap: CFG.power.base, upgrades: 0, demand: 0, overload: 0, tripped: false, onUps: false,
             outage: 0, outageDone: false, warned: false, energy: 0, hourAcc: 0 },
    banner: null,           // {txt, life} message en haut de la salle
    wait: { kind: 'prep', left: CFG.prepTime, label: 'PRÉPARATION' }, // temps arrêté : préparation ou pause
    phase: 0, pausesDone: [],
    stats: { crashes: 0, trips: 0, maxTemp: CFG.heat.ambient, earned: 0, bills: 0, ddosBlocked: 0, ddosTotal: 0 },
    events: CFG.events.map(e => ({ ...e, t: (e.at + (Math.random() - 0.5) * 0.04) * CFG.nightSeconds, warned: false, done: false })),
    viral: 0, heatwave: 0,  // secondes restantes
    bad: [], ddos: null,    // requêtes malveillantes sur le câble · vague en cours {n, rate, acc}
    mini: null,             // mini-jeu en cours {kind:'clean', fan, idle}
    firewall: 0, fwFlash: 0, // niveau du pare-feu · éclat quand il bloque
    particles: [],
    build: null,            // case libre visée pour un achat {c, r}
  };
}

// ---------- Simulation ----------
function phaseIndex(t = S.t) { const k = t / CFG.nightSeconds; const i = CFG.phases.findIndex(p => k < p.to); return i < 0 ? CFG.phases.length - 1 : i; }
function currentRate() {
  const i = phaseIndex(), p = CFG.phases[i], from = i ? CFG.phases[i - 1].to : 0;
  const k = Math.min(1, Math.max(0, (S.t / CFG.nightSeconds - from) / (p.to - from)));
  return p.r0 + (p.r1 - p.r0) * k;
}
const effectiveRate = () => currentRate() * (S.viral > 0 ? CFG.viralMult : 1);

// ---------- Événements ----------
const EVENT_TXT = {
  viral: 'PIC VIRAL : TRAFIC ×2 PENDANT 20 s',
  fan: 'UN VENTILATEUR VA SE BOUCHER…',
  heatwave: 'CANICULE : LA SALLE PREND +8 °C',
  ddos: 'ATTAQUE DDoS — UN PARE-FEU LA BLOQUE',
};
function startEvent(e) {
  if (e.type === 'viral') { S.viral = e.dur; S.banner = { txt: 'PIC VIRAL ! TRAFIC ×2', life: 3, bad: true }; }
  if (e.type === 'heatwave') { S.heatwave = e.dur; S.banner = { txt: 'CANICULE ! +8 °C DANS LA SALLE', life: 3, bad: true }; }
  if (e.type === 'ddos') { S.ddos = { n: e.count, rate: e.count / e.dur, acc: 0 }; S.stats.ddosTotal += e.count; S.banner = { txt: S.firewall ? 'ATTAQUE DDoS — LE PARE-FEU FILTRE' : 'ATTAQUE DDoS ! PAS DE PARE-FEU…', life: 3, bad: true }; }
  if (e.type === 'fan') {
    const ok = S.fans.filter(f => !f.blocked);
    if (!ok.length) return;
    const f = ok[Math.floor(Math.random() * ok.length)];
    f.blocked = true; f.dust = 1;
    S.banner = { txt: 'VENTILATEUR BOUCHÉ ! TOUCHE-LE POUR LE NETTOYER', life: 3.5, bad: true };
  }
}
function stepEvents(dt) {
  for (const e of S.events) {
    if (e.done) continue;
    if (!e.warned && S.t >= e.t - CFG.eventWarn) { e.warned = true; S.banner = { txt: `DANS ${CFG.eventWarn} s : ${EVENT_TXT[e.type]}`, life: CFG.eventWarn, bad: true }; }
    if (S.t >= e.t) { e.done = true; startEvent(e); }
  }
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
    // passage dans le pare-feu (au milieu de sa case)
    if (!b.checked && b.d >= 1.5) {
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
  // mini-jeu : abandon si on ne frotte plus
  if (S.mini && (S.mini.idle += dt) > CFG.clean.idle) S.mini = null;
}
const badPos = b => { const [x, y] = pointAt(PATH_IN, b.d); return [x + Math.sin(b.wob + b.d * 3) * 0.28, y]; };
function burst(x, y, color) { for (let i = 0; i < 10; i++) { const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 2; S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, color }); } }

function startPlay() { S.wait = null; S.banner = { txt: `PHASE ${CFG.phases[S.phase].name}`, life: 2 }; }

const serverRuns = sv => sv && !sv.off && sv.crashed <= 0 && !S.power.tripped;
function freeRoom(sv) { return !serverRuns(sv) ? 0 : CFG.server.queue - sv.queue.length - sv.incoming; }

// ---------- Chaleur ----------
const idx = (c, r) => r * CFG.cols + c;
const tempAt = (c, r) => S.T[idx(c, r)];
const ambient = () => CFG.heat.ambient + (S.heatwave > 0 ? CFG.heatwave : 0);
function speedFactor(t) { const H = CFG.heat; return t >= H.slow2 ? H.speed2 : t >= H.slow1 ? H.speed1 : 1; }
// Cases traversées par un câble (on ne peut rien poser dessus)
const CABLE_CELLS = new Set();
for (const p of [PATH_IN, ...PATHS_OUT]) for (let i = 1; i < p.length; i++) {
  const [x0, y0] = p[i - 1], [x1, y1] = p[i], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 20);
  for (let j = 0; j <= n; j++) {
    const x = x0 + (x1 - x0) * j / n, y = y0 + (y1 - y0) * j / n;
    for (const cx of new Set([Math.floor(x), Math.floor(x - 0.001)])) for (const cy of new Set([Math.floor(y), Math.floor(y - 0.001)])) CABLE_CELLS.add(cy * 100 + cx);
  }
}
function isReserved(c, r) {
  if (CABLE_CELLS.has(r * 100 + c)) return true;
  if (r === internet.r && c >= internet.c && c < internet.c + internet.w) return true;
  if (r === lb.r && c >= lb.c && c < lb.c + lb.w) return true;
  if (r === panel.r && c >= panel.c && c < panel.c + panel.w) return true;
  if (r === SLOT_ROW && SLOT_COLS.includes(c)) return true;
  return false;
}
const fanAt = (c, r) => S.fans.find(f => f.c === c && f.r === r);
const upsAt = (c, r) => S.upses.find(u => u.c === c && u.r === r);

// ---------- Énergie ----------
function serverWatts(sv) { if (!sv || sv.off || sv.crashed > 0) return 0; const P = CFG.power.server; return P[0] + (P[1] - P[0]) * sv.cores.length / CFG.server.cores; }
function computeDemand() {
  let w = CFG.power.lb;
  S.servers.forEach(sv => { w += serverWatts(sv); });
  for (const f of S.fans) w += CFG.power.fan[f.speed];
  if (S.firewall) w += CFG.firewall.power;
  return w;
}
const supplyNow = () => S.power.outage > 0 ? 0 : S.power.cap;
const upsCharge = () => S.upses.reduce((a, u) => a + u.charge, 0);

function trip(reason) {
  const P = S.power;
  P.tripped = true; P.overload = 0; S.stats.trips++;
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
  const P = S.power, O = CFG.power.outage, night = CFG.nightSeconds;
  // coupure de courant programmée
  if (!P.outageDone) {
    if (!P.warned && S.t >= O.at * night - O.warn) { P.warned = true; S.banner = { txt: `COUPURE DE COURANT DANS ${O.warn} s !`, life: O.warn, bad: true }; }
    if (S.t >= O.at * night) { P.outage = O.duration; P.outageDone = true; S.banner = { txt: 'COUPURE DE COURANT', life: O.duration, bad: true }; }
  }
  if (P.outage > 0) { P.outage -= dt; if (P.outage <= 0) S.banner = { txt: 'LE COURANT EST REVENU', life: 2 }; }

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
      if (supply === 0 || P.overload >= CFG.power.tripDelay) trip(supply === 0 ? 'PLUS DE COURANT — DISJONCTÉ' : 'SURCHARGE — DISJONCTÉ');
    }
  } else {
    P.overload = 0;
    const spare = -deficit, U = CFG.power.ups;
    const n = S.upses.filter(u => u.charge < U.capacity).length;
    for (const u of S.upses) if (u.charge < U.capacity) u.charge = Math.min(U.capacity, u.charge + Math.min(U.recharge, spare / n) * dt);
  }
  // facture d'électricité à chaque heure de jeu
  P.energy += P.demand * dt; P.hourAcc += dt;
  const hour = night / 7;
  if (P.hourAcc >= hour) {
    const cost = Math.round(P.energy / P.hourAcc / 1000 * CFG.power.billPerKw);
    S.money -= cost; S.stats.bills += cost; P.energy = 0; P.hourAcc -= hour;
    popups.push({ x: panel.c + 1, y: panel.r + 1.3, txt: `-${cost} $ élec.`, life: 1.6, bad: true });
  }
}

function stepHeat(dt) {
  const H = CFG.heat, T = S.T;
  // sources
  S.servers.forEach((sv, i) => {
    if (!serverRuns(sv)) return;
    const load = sv.cores.length / CFG.server.cores;
    T[idx(SLOT_COLS[i], SLOT_ROW)] += (H.idle + (H.full - H.idle) * load) * dt;
  });
  if (!S.power.tripped) { T[idx(lb.c, lb.r)] += H.lb * dt; T[idx(lb.c + 1, lb.r)] += H.lb * dt; }
  if (!S.power.tripped && S.firewall) { T[idx(firewall.c, firewall.r)] += CFG.firewall.heat * dt; T[idx(firewall.c + 1, firewall.r)] += CFG.firewall.heat * dt; }
  // ventilateurs : zone 3×3
  for (const f of S.fans) {
    const cool = S.power.tripped || f.blocked ? 0 : CFG.fan.cool[f.speed] * dt;
    if (!cool) continue;
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
      const c = f.c + dc, r = f.r + dr;
      if (c < 0 || r < 0 || c >= CFG.cols || r >= CFG.rows) continue;
      T[idx(c, r)] = Math.max(ambient(), T[idx(c, r)] - cool);
    }
  }
  // diffusion vers les voisines + refroidissement naturel
  const N = T.slice();
  for (let r = 0; r < CFG.rows; r++) for (let c = 0; c < CFG.cols; c++) {
    let sum = 0, n = 0;
    if (c > 0) { sum += T[idx(c - 1, r)]; n++; } if (c < CFG.cols - 1) { sum += T[idx(c + 1, r)]; n++; }
    if (r > 0) { sum += T[idx(c, r - 1)]; n++; } if (r < CFG.rows - 1) { sum += T[idx(c, r + 1)]; n++; }
    const t = T[idx(c, r)];
    N[idx(c, r)] = t + (sum / n - t) * H.diffuse * dt - (t - ambient()) * H.dissipate * dt;
  }
  S.T = N;
}

function pickServer() {
  const ids = S.servers.map((s, i) => (s && freeRoom(s) > 0 ? i : -1)).filter(i => i >= 0);
  if (!ids.length) return -1;
  if (MODES[S.mode].id === 'least') {
    return ids.reduce((best, i) => {
      const load = s => s.cores.length + s.queue.length + s.incoming;
      return load(S.servers[i]) < load(S.servers[best]) ? i : best;
    }, ids[0]);
  }
  // tour par tour : prochain serveur disponible après le dernier utilisé
  for (let k = 1; k <= 4; k++) {
    const i = (S.rrIndex + k) % 4;
    if (ids.includes(i)) { S.rrIndex = i; return i; }
  }
  return -1;
}

function step(dt) {
  if (!S.running) return;
  if (S.banner && (S.banner.life -= dt) <= 0) S.banner = null;
  if (S.wait) {                                // temps arrêté : on peut construire tranquillement
    S.wait.left -= dt;
    for (const f of S.fans) f.angle += f.speed * 2 * dt;
    S.power.demand = computeDemand();
    if (S.wait.left <= 0) startPlay();
    return;
  }
  S.t += dt;
  // changement de phase (+ pause éventuelle)
  const ph = phaseIndex();
  if (ph !== S.phase) {
    S.phase = ph;
    const name = CFG.phases[ph].name;
    if (CFG.pauseBefore.includes(name) && !S.pausesDone.includes(name)) {
      S.pausesDone.push(name);
      S.wait = { kind: 'pause', left: CFG.pauseTime, label: `PAUSE — PROCHAINE PHASE : ${name}` };
      return;
    }
    S.banner = { txt: `PHASE ${name}`, life: 2 };
  }

  // 1. Arrivée Internet (rien n'arrive si le site est hors ligne)
  if (S.power.tripped) { S.spawnAcc = 0; S.rep -= CFG.power.offlineRepLoss * dt; }
  else S.spawnAcc += effectiveRate() * dt;
  while (S.spawnAcc >= 1) {
    S.spawnAcc -= 1;
    S.inbound.push({ d: 0, age: 0 });
    S.arrivedWindow.push(S.t);
  }

  // 2. Câble Internet -> LB
  for (const q of S.inbound) { q.d += CFG.travelSpeed * dt; q.age += dt; }
  for (const q of S.inbound.filter(q => q.d >= LEN_IN)) {
    if (S.lbBuffer.length < CFG.lb.buffer) S.lbBuffer.push(q); else loseRequest(lb.c + 1, lb.r);
  }
  S.inbound = S.inbound.filter(q => q.d < LEN_IN);

  // 3. Load balancer : vieillissement, expiration, envoi
  for (const q of S.lbBuffer) q.age += dt;
  S.lbBuffer = S.lbBuffer.filter(q => (q.age < CFG.request.timeout) || (loseRequest(lb.c + 1, lb.r), false));
  S.lbAcc = Math.min(S.lbAcc + CFG.lb.rate * dt, 2);
  while (S.lbAcc >= 1 && S.lbBuffer.length) {
    const i = pickServer();
    if (i < 0) break;
    S.lbAcc -= 1;
    const q = S.lbBuffer.shift();
    q.d = 0; q.target = i;
    S.servers[i].incoming++;
    S.outbound.push(q);
  }

  // 4. Câbles LB -> serveurs
  for (const q of S.outbound) { q.d += CFG.travelSpeed * dt; q.age += dt; }
  for (const q of S.outbound.filter(q => q.d >= LEN_OUT[q.target])) {
    const sv = S.servers[q.target];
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
    const x = SLOT_COLS[i] + 0.5;
    const t = tempAt(SLOT_COLS[i], SLOT_ROW);
    if (t > S.stats.maxTemp) S.stats.maxTemp = t;
    if (sv.crashed > 0 || sv.off || S.power.tripped) {
      if (sv.crashed > 0) sv.crashed -= dt;
      for (const q of sv.queue) q.age += dt;
      sv.queue = sv.queue.filter(q => (q.age < CFG.request.timeout) || (loseRequest(x, SLOT_ROW), false));
      return;
    }
    if (t >= CFG.heat.crash) {               // arrêt d'urgence
      sv.crashed = CFG.heat.crashTime; S.stats.crashes++;
      sv.cores.forEach(() => loseRequest(x, SLOT_ROW));
      sv.cores = [];
      popups.push({ x, y: SLOT_ROW - 0.3, txt: 'SURCHAUFFE !', life: 1.6, bad: true });
      return;
    }
    const speed = speedFactor(t);
    for (const q of sv.queue) q.age += dt;
    sv.queue = sv.queue.filter(q => (q.age < CFG.request.timeout) || (loseRequest(x, SLOT_ROW), false));
    while (sv.cores.length < CFG.server.cores && sv.queue.length) {
      const q = sv.queue.shift(); q.left = CFG.request.process; sv.cores.push(q);
    }
    for (const q of sv.cores) { q.left -= dt * speed; q.age += dt; }
    for (const q of sv.cores.filter(q => q.left <= 0)) {
      const fast = q.age <= CFG.request.timeout / 2;
      S.money += CFG.request.gain * (fast ? 1.5 : 1); S.stats.earned += CFG.request.gain * (fast ? 1.5 : 1);
      S.processed++; sv.processed++;
      S.processedWindow.push(S.t);
      if (fast && ++S.fastCount % CFG.repGainEvery === 0) S.rep = Math.min(100, S.rep + CFG.repGain);
      if (Math.random() < 0.35) popups.push({ x, y: SLOT_ROW - 0.1, txt: fast ? '+1,5 $' : '+1 $', life: 0.7 });
    }
    sv.cores = sv.cores.filter(q => q.left > 0);
  });


  // Fenêtres glissantes de 3 s pour la jauge Flux
  const cut = S.t - 3;
  S.arrivedWindow = S.arrivedWindow.filter(t => t > cut);
  S.processedWindow = S.processedWindow.filter(t => t > cut);

  if (S.rep <= 0) { S.rep = 0; endGame(false); }
  else if (S.t >= CFG.nightSeconds) endGame(true);
}

function loseRequest(x, y) {
  S.lost++;
  S.rep = Math.max(0, S.rep - CFG.repLoss);
  popups.push({ x, y: y - 0.1, txt: '-2 %', life: 0.9, bad: true });
  flash = 0.25;
}

// ---------- Rendu ----------
const popups = [];
let flash = 0;

// Sprites dessinés dans Figma (fichier « SURCHAUFFE – Direction artistique »), exportés en SVG.
// Coordonnées des sprites en pixels de design : 1 case = 64 px.
const SPR = {};
['serveur', 'loadbalancer', 'internet', 'emplacement', 'dalle', 'ventilateur', 'helice', 'tableau', 'onduleur', 'requete-malveillante', 'poussiere', 'parefeu', 'emplacement-parefeu'].forEach(n => {
  const img = new Image(); img.onload = () => { SPR[n] = img; floorCache = null; }; img.src = `assets/sprites/${n}.svg`;
});
const C = { cyan: '#00DCFF', violet: '#A07CFF', green: '#00FFAA', amber: '#FFB020', red: '#FF4D4D', blue: '#3BA0FF', edge: '#3B5088', bay: '#080D1C', dim: '#1B2648', cable: '#0E5468' };
const FONT = '"JetBrains Mono", "Courier New", monospace';
let floorCache = null;

function resize() {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  canvas.width = r.width * dpr; canvas.height = r.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cell = Math.floor(Math.min(r.width / CFG.cols, r.height / CFG.rows));
  offX = Math.round((r.width - cell * CFG.cols) / 2); offY = Math.round((r.height - cell * CFG.rows) / 2);
  floorCache = null;
}
const X = c => offX + c * cell, Y = r => offY + r * cell;
const k = px => px * cell / 64;                 // pixels de design -> pixels écran

// Sol en dalles (pré-rendu une seule fois)
function drawFloor() {
  if (!SPR.dalle) return;
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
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
function dot(x, y, color) {
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = k(12);
  ctx.beginPath(); ctx.arc(X(x), Y(y), k(5), 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = '#E6F4FF';
  ctx.beginPath(); ctx.arc(X(x), Y(y), k(2), 0, Math.PI * 2); ctx.fill();
}
function rr(x, y, w, h, r, color, glow) {
  ctx.fillStyle = color;
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = k(6); }
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.shadowBlur = 0;
}
const blink = () => (performance.now() / 150 | 0) % 2;
const queueColor = q => !q ? null : (q.age > CFG.request.timeout * 0.7 ? (blink() ? C.red : '#7A1E2A') : C.blue);
function sprite(name, c, r, w = 1, h = 1) { if (SPR[name]) ctx.drawImage(SPR[name], X(c), Y(r), w * cell, h * cell); }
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
  for (let r = 0; r < CFG.rows; r++) for (let c = 0; c < CFG.cols; c++) {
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
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(f.angle || 0); ctx.drawImage(SPR.helice, -s / 2, -s / 2, s, s); ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (ghost) return;
  if (f.blocked) {
    ctx.globalAlpha = 0.35 + 0.65 * f.dust; sprite('poussiere', f.c, f.r); ctx.globalAlpha = 1;
    if (S.mini && S.mini.fan === f) {         // anneau de progression du nettoyage
      ctx.strokeStyle = C.cyan; ctx.lineWidth = k(4); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(X(f.c) + k(32), Y(f.r) + k(31), k(27), -Math.PI / 2, -Math.PI / 2 + (1 - f.dust) * Math.PI * 2); ctx.stroke();
    } else if ((performance.now() / 300 | 0) % 2) {
      rr(X(f.c) + k(44), Y(f.r) + k(2), k(16), k(16), k(8), C.red, true); label('!', X(f.c) + k(52), Y(f.r) + k(10.5), '#fff', k(11));
    }
  }
  for (let j = 0; j < 3; j++) rr(X(f.c) + k(22 + j * 8), Y(f.r) + k(59), k(6), k(2.5), k(1), j < f.speed ? C.cyan : '#1B2648', j < f.speed);
}

function draw(dt) {
  const r = canvas.getBoundingClientRect();
  ctx.fillStyle = '#0B1020'; ctx.fillRect(0, 0, r.width, r.height);
  drawFloor();
  if (S.thermal) drawThermal();

  // Câbles (sous les modules)
  drawPath(PATH_IN, C.cable, true);
  PATHS_OUT.forEach((p, i) => drawPath(p, C.cable, !!S.servers[i]));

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
  label(MODES[S.mode].id === 'rr' ? 'TOUR' : 'MIN', X(lb.c) + k(23), Y(lb.r) + k(19.5), C.violet, k(9));
  for (let i = 0; i < CFG.lb.buffer; i++) {
    const col = queueColor(S.lbBuffer[i]);
    rr(X(lb.c) + k(11 + i * 10.8), Y(lb.r) + k(47), k(8), k(7), k(1.5), col || '#111A33', !!col);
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
  if (S.build) {
    ctx.fillStyle = 'rgba(255,176,32,0.10)'; ctx.fillRect(X(S.build.c) + 2, Y(S.build.r) + 2, cell - 4, cell - 4);
    selectRing(S.build.c, S.build.r, 1, 1);
    label('?', X(S.build.c) + k(32), Y(S.build.r) + k(33), C.amber, k(22));
  }

  // Serveurs / emplacements
  SLOT_COLS.forEach((c, i) => {
    const sv = S.servers[i];
    if (!sv) {
      sprite('emplacement', c, SLOT_ROW);
      const ok = S.money >= CFG.server.price;
      label('+', X(c) + k(32), Y(SLOT_ROW) + k(27), ok ? C.green : C.edge, k(22));
      label(`${CFG.server.price} $`, X(c) + k(32), Y(SLOT_ROW) + k(46), ok ? C.green : C.edge, k(9));
      return;
    }
    const t = tempAt(c, SLOT_ROW);
    if (t > CFG.heat.slow1 - 10) {           // halo de chaleur
      const a = Math.min(0.85, (t - CFG.heat.slow1 + 10) / 35) * (0.8 + 0.2 * Math.sin(performance.now() / 180));
      const g = ctx.createRadialGradient(X(c + 0.5), Y(SLOT_ROW + 0.5), k(10), X(c + 0.5), Y(SLOT_ROW + 0.5), k(58));
      g.addColorStop(0, heatRGBA(t, a)); g.addColorStop(1, heatRGBA(t, 0));
      ctx.fillStyle = g; ctx.fillRect(X(c - 0.5), Y(SLOT_ROW - 0.5), cell * 2, cell * 2);
    }
    sprite('serveur', c, SLOT_ROW);
    if (S.selected === i) selectRing(c, SLOT_ROW, 1, 1);
    for (let j = 0; j < CFG.server.cores; j++) {
      const on = j < sv.cores.length;
      rr(X(c) + k(12 + j * 12), Y(SLOT_ROW) + k(13), k(8), k(6), k(1.5), on ? C.green : '#16213F', on);
    }
    for (let j = 0; j < CFG.server.queue; j++) {
      const col = queueColor(sv.queue[j]);
      rr(X(c) + k(11.5 + (j % 3) * 14.5), Y(SLOT_ROW) + k(30.5 + (j / 3 | 0) * 11), k(12), k(8), k(2), col || '#111A33', !!col);
    }
    if ((sv.off || S.power.tripped) && sv.crashed <= 0) {
      ctx.fillStyle = 'rgba(5,7,15,0.72)'; ctx.beginPath(); ctx.roundRect(X(c) + k(5), Y(SLOT_ROW) + k(4), k(54), k(54), k(6)); ctx.fill();
      label(sv.off ? 'ÉTEINT' : 'HORS', X(c) + k(32), Y(SLOT_ROW) + k(sv.off ? 31 : 25), '#6C82B0', k(9));
      if (!sv.off) label('TENSION', X(c) + k(32), Y(SLOT_ROW) + k(37), '#6C82B0', k(9));
    }
    if (sv.crashed > 0) {                    // arrêt d'urgence : écran noir + fumée
      ctx.fillStyle = 'rgba(5,7,15,0.72)'; ctx.beginPath(); ctx.roundRect(X(c) + k(5), Y(SLOT_ROW) + k(4), k(54), k(54), k(6)); ctx.fill();
      label('ARRÊT', X(c) + k(32), Y(SLOT_ROW) + k(24), C.red, k(10));
      label(`${Math.ceil(sv.crashed)} s`, X(c) + k(32), Y(SLOT_ROW) + k(38), C.red, k(12));
      const now = performance.now() / 1000;
      for (let p = 0; p < 4; p++) {
        const ph = (now * 0.6 + p / 4) % 1;
        ctx.fillStyle = `rgba(120,130,150,${0.35 * (1 - ph)})`;
        ctx.beginPath(); ctx.arc(X(c) + k(32 + Math.sin(now * 2 + p) * 8), Y(SLOT_ROW) - k(ph * 40), k(5 + ph * 9), 0, Math.PI * 2); ctx.fill();
      }
    }
  });

  // Étiquettes des serveurs (au-dessus de tout, lisibles même sur un ventilateur)
  S.servers.forEach((sv, i) => {
    if (!sv) return;
    const c = SLOT_COLS[i], t = tempAt(c, SLOT_ROW), load = sv.cores.length / CFG.server.cores;
    rr(X(c) + k(4), Y(SLOT_ROW) + k(62), k(56), k(22), k(5), 'rgba(8,13,28,0.92)');
    rr(X(c) + k(9), Y(SLOT_ROW) + k(65), k(46), k(3), k(1.5), '#1B2648');
    if (load > 0) rr(X(c) + k(9), Y(SLOT_ROW) + k(65), k(46) * load, k(3), k(1.5), load >= 1 ? C.amber : C.green, true);
    label(`SRV-${i + 1} · ${Math.round(t)}°`, X(c) + k(32), Y(SLOT_ROW) + k(76), tempColor(t), k(8.5), 1, t >= CFG.heat.slow1);
  });

  // Requêtes en mouvement
  for (const q of S.inbound) dot(...pointAt(PATH_IN, q.d), C.blue);
  for (const q of S.outbound) dot(...pointAt(PATHS_OUT[q.target], q.d), C.blue);
  for (const b of S.bad) {
    const [x, y] = badPos(b), sz = k(30), rot = performance.now() / 300 + b.wob;
    ctx.save(); ctx.translate(X(x), Y(y)); ctx.rotate(rot); ctx.shadowColor = C.red; ctx.shadowBlur = k(10);
    if (SPR['requete-malveillante']) ctx.drawImage(SPR['requete-malveillante'], -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
  }
  for (const p of S.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    ctx.globalAlpha = Math.max(0, p.life * 2); rr(X(p.x) - k(2), Y(p.y) - k(2), k(4), k(4), k(1), p.color); ctx.globalAlpha = 1;
  }
  S.particles = S.particles.filter(p => p.life > 0);
  // Mini-jeu de nettoyage : consigne
  if (S.mini) {
    const f = S.mini.fan, wig = Math.sin(performance.now() / 120) * k(8);
    rr(X(f.c) + k(6), Y(f.r) + k(20), k(52), k(22), k(6), 'rgba(8,13,28,0.85)');
    label('↔ FROTTE', X(f.c) + k(32) + wig, Y(f.r) + k(31.5), C.cyan, k(9));
  }
  // Canicule : bords de la salle orangés
  if (S.heatwave > 0) {
    const g = ctx.createRadialGradient(r.width / 2, r.height / 2, r.width * 0.35, r.width / 2, r.height / 2, r.height * 0.75);
    g.addColorStop(0, 'rgba(255,120,30,0)'); g.addColorStop(1, `rgba(255,120,30,${0.22 + 0.06 * Math.sin(performance.now() / 400)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, r.width, r.height);
  }

  // Temps arrêté : carte au centre de la salle
  if (S.wait) {
    ctx.fillStyle = 'rgba(5,7,15,0.35)'; ctx.fillRect(0, 0, r.width, r.height);
    const bw = Math.min(r.width - 24, k(330)), bh = k(64), bx = (r.width - bw) / 2, by = Y(1) + k(30);
    ctx.fillStyle = 'rgba(13,19,38,0.94)'; ctx.strokeStyle = C.cyan; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, k(10)); ctx.fill(); ctx.stroke();
    label(S.wait.label, r.width / 2, by + k(22), C.cyan, k(11));
    label(S.wait.kind === 'prep' ? 'Le temps est arrêté : installe ton matériel.' : 'Le temps est arrêté : réorganise ta salle.', r.width / 2, by + k(44), '#9FB6DA', k(8.5), 1, false);
    $('btn-go').style.top = `${Math.round(by + bh + k(12))}px`;
  }

  // Salle plongée dans le noir quand il n'y a plus de courant
  if (S.power.tripped || (S.power.outage > 0 && !S.power.onUps)) {
    ctx.fillStyle = 'rgba(2,3,8,0.45)'; ctx.fillRect(0, 0, r.width, r.height);
  }
  // Bandeau d'alerte en haut de la salle
  const msg = S.power.tripped && !S.banner ? { txt: 'DISJONCTÉ — TOUCHEZ LE TABLEAU ÉLECTRIQUE', bad: true } : S.banner;
  if (msg && !S.wait) {
    const bw = Math.min(r.width - 16, k(340)), bx = (r.width - bw) / 2, by = Y(4) + k(44);
    ctx.fillStyle = msg.bad ? 'rgba(60,8,16,0.92)' : 'rgba(6,40,30,0.92)';
    ctx.strokeStyle = msg.bad ? C.red : C.green; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, k(26), k(6)); ctx.fill(); ctx.stroke();
    label(msg.txt, r.width / 2, by + k(13.5), msg.bad ? '#FFD0D5' : '#C8FFEA', k(9));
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
function label(t, x, y, color, size, alpha = 1, bold = true) { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.font = `${bold ? 700 : 500} ${Math.round(size)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y); ctx.globalAlpha = 1; }

// ---------- HUD ----------
const $ = id => document.getElementById(id);
const DEFAULT_INFO = 'Touchez un module : état + actions.\nTouchez une case vide du sol\npour y installer un équipement.';
const fmtW = w => `${Math.round(w)} W`;

// Panneau d'info : texte + boutons d'action selon ce qui est sélectionné
let actionMap = {}, actionsKey = '';
function setInfo(text, actions = []) {
  $('info-text').textContent = text;
  const key = JSON.stringify(actions.map(a => [a.label, a.sub, !!a.disabled, a.tone]));
  actionMap = Object.fromEntries(actions.map((a, i) => [i, a.run]));
  if (key === actionsKey) return;
  actionsKey = key;
  $('info-actions').innerHTML = actions.map((a, i) =>
    `<button data-i="${i}" class="${a.tone || ''}" ${a.disabled ? 'disabled' : ''}>${a.label}${a.sub ? `<small>${a.sub}</small>` : ''}</button>`).join('');
}
$('info-actions').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const run = actionMap[b.dataset.i]; if (run) run();
});

function buy(price) {
  if (S.money < price) { S.banner = { txt: `IL FAUT ${price} $`, life: 1.5, bad: true }; return false; }
  S.money -= price; return true;
}
function sell(list, item, price) {
  list.splice(list.indexOf(item), 1);
  const back = Math.round(price * CFG.sellRatio); S.money += back;
  popups.push({ x: item.c + 0.5, y: item.r, txt: `+${back} $`, life: 1 });
  S.selected = null;
}

function infoFor(sel) {
  const P = S.power;
  if (S.build) {
    const { c, r } = S.build;
    return [`CASE LIBRE\nVentilo : refroidit 3×3\nOnduleur : courant de secours`, [
      { label: 'VENTILO', sub: `${CFG.fan.price} $`, disabled: S.money < CFG.fan.price, run: () => {
        if (!buy(CFG.fan.price)) return;
        const nf = { kind: 'fan', c, r, speed: 2, angle: 0 }; S.fans.push(nf); S.selected = nf; S.build = null;
        popups.push({ x: c + 0.5, y: r - 0.1, txt: `-${CFG.fan.price} $`, life: 1, bad: true }); } },
      { label: 'ONDULEUR', sub: `${CFG.power.ups.price} $`, disabled: S.money < CFG.power.ups.price, run: () => {
        if (!buy(CFG.power.ups.price)) return;
        const nu = { kind: 'ups', c, r, charge: CFG.power.ups.capacity }; S.upses.push(nu); S.selected = nu; S.build = null;
        popups.push({ x: c + 0.5, y: r - 0.1, txt: `-${CFG.power.ups.price} $`, life: 1, bad: true }); } },
    ]];
  }
  if (sel === 'panel') {
    const supply = supplyNow();
    const state = P.tripped ? 'DISJONCTÉ' : P.outage > 0 ? 'COUPURE' : P.overload > 0 ? 'SURCHARGE !' : 'OK';
    const acts = [];
    if (P.tripped) acts.push({ label: 'RÉARMER', tone: 'danger', run: rearm });
    if (P.upgrades < CFG.power.maxUpgrades) acts.push({ label: `+${CFG.power.upgrade} W`, sub: `${CFG.power.upgradePrice} $`,
      disabled: S.money < CFG.power.upgradePrice, run: () => { if (buy(CFG.power.upgradePrice)) { P.upgrades++; P.cap += CFG.power.upgrade; } } });
    return [`TABLEAU — ${state}\n${fmtW(P.demand)} / ${fmtW(supply)}\nAbonnement ${P.upgrades}/${CFG.power.maxUpgrades}`, acts];
  }
  if (sel === 'firewall') {
    const F = CFG.firewall, lv = S.firewall;
    if (!lv) return [`PARE-FEU — pas installé\nSans lui, chaque attaque DDoS\nfait perdre des requêtes.`,
      [{ label: 'INSTALLER', sub: `${F.price} $`, disabled: S.money < F.price, run: () => { if (buy(F.price)) { S.firewall = 1; popups.push({ x: firewall.c + 1, y: firewall.r - 0.1, txt: `-${F.price} $`, life: 1, bad: true }); } } }]];
    return [`PARE-FEU niv. ${lv} — bloque ${Math.round(F.block[lv] * 100)} %\nAttaques bloquées : ${S.stats.ddosBlocked}\nConso ${fmtW(F.power)}`,
      lv < 2 ? [{ label: 'NIVEAU 2', sub: `${F.upgradePrice} $`, disabled: S.money < F.upgradePrice, run: () => { if (buy(F.upgradePrice)) S.firewall = 2; } }] : []];
  }
  if (sel === 'lb') return [`LOAD BALANCER\nMode : ${MODES[S.mode].name}\nFile ${S.lbBuffer.length}/${CFG.lb.buffer} · ${fmtW(CFG.power.lb)}`,
    [{ label: 'MODE', sub: MODES[(S.mode + 1) % MODES.length].id === 'rr' ? 'tour/tour' : 'moins chargé', run: () => { S.mode = (S.mode + 1) % MODES.length; } }]];
  if (typeof sel === 'number' && S.servers[sel]) {
    const sv = S.servers[sel], t = tempAt(SLOT_COLS[sel], SLOT_ROW), f = speedFactor(t);
    const state = sv.off ? 'ÉTEINT' : P.tripped ? 'HORS TENSION' : sv.crashed > 0 ? `ARRÊT D'URGENCE (${Math.ceil(sv.crashed)} s)` : f < 1 ? `RALENTI ×${f}` : 'OK';
    return [`SERVEUR ${sel + 1} — ${Math.round(t)} °C\n${state}\nFile ${sv.queue.length}/${CFG.server.queue} · ${fmtW(serverWatts(sv))}`,
      [{ label: sv.off ? 'ALLUMER' : 'ÉTEINDRE', tone: sv.off ? '' : 'ghost', run: () => {
        if (!sv.off) { [...sv.cores, ...sv.queue].forEach(() => loseRequest(SLOT_COLS[sel] + 0.5, SLOT_ROW)); sv.cores = []; sv.queue = []; }
        sv.off = !sv.off; } }]];
  }
  if (S.mini) return [`NETTOYAGE — frotte l'écran\nvite, dans tous les sens !\nPoussière : ${Math.round(S.mini.fan.dust * 100)} %`,
    [{ label: 'ARRÊTER', tone: 'ghost', run: () => { S.mini = null; } }]];
  if (sel && sel.kind === 'fan' && sel.blocked) return [`VENTILATEUR BOUCHÉ !\nIl ne refroidit plus.\nPoussière : ${Math.round(sel.dust * 100)} %`,
    [{ label: 'NETTOYER', tone: 'danger', run: () => { S.mini = { kind: 'clean', fan: sel, idle: 0 }; } }]];
  if (sel && sel.kind === 'fan') return [`VENTILATEUR — vitesse ${sel.speed}/3\n−${CFG.fan.cool[sel.speed]} °C/s sur 3×3\nConso ${fmtW(CFG.power.fan[sel.speed])}`,
    [{ label: 'VITESSE', sub: `→ ${(sel.speed + 1) % 4}`, run: () => { sel.speed = (sel.speed + 1) % 4; } },
     { label: 'VENDRE', sub: `+${Math.round(CFG.fan.price * CFG.sellRatio)} $`, tone: 'ghost', run: () => sell(S.fans, sel, CFG.fan.price) }]];
  if (sel && sel.kind === 'ups') {
    const pct = Math.round(sel.charge / CFG.power.ups.capacity * 100);
    return [`ONDULEUR — ${pct} %\n${P.onUps ? 'EN DÉCHARGE' : pct < 100 ? 'En recharge' : 'Plein'}\nSecours si surcharge/coupure`,
      [{ label: 'VENDRE', sub: `+${Math.round(CFG.power.ups.price * CFG.sellRatio)} $`, tone: 'ghost', run: () => sell(S.upses, sel, CFG.power.ups.price) }]];
  }
  return [DEFAULT_INFO, []];
}

function updateHud() {
  const minutes = Math.min(1, S.t / CFG.nightSeconds) * 7 * 60;
  const h = (23 + Math.floor(minutes / 60)) % 24, m = Math.floor(minutes % 60);
  $('hud-time').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  $('hud-phase').textContent = S.wait ? (S.wait.kind === 'prep' ? 'PRÉPA' : 'PAUSE') : CFG.phases[S.phase].name;
  const go = $('btn-go');
  go.hidden = !S.wait || !S.running;
  if (S.wait) go.textContent = `${S.wait.kind === 'prep' ? 'LANCER LA NUIT' : 'REPRENDRE'} · ${Math.ceil(S.wait.left)} s`;
  $('hud-rep').textContent = `${Math.round(S.rep)} %`;
  $('hud-rep').style.color = S.rep < 30 ? '#FF5050' : S.rep < 60 ? '#FFB020' : '#CFE8FF';
  $('hud-money').textContent = `${Math.floor(S.money)} $`;
  $('hud-money').style.color = S.money < 0 ? '#FF4D4D' : '';
  const a = S.arrivedWindow.length / 3, p = S.processedWindow.length / 3;
  $('g-flux').style.width = `${a ? Math.min(100, (p / a) * 100) : 100}%`;
  $('g-flux').style.background = a && p / a < 0.8 ? '#FFB020' : '#00DCFF';
  $('g-flux-txt').textContent = `${p.toFixed(1)}/${a.toFixed(1)} req/s`;
  const temps = S.servers.map((sv, i) => sv ? tempAt(SLOT_COLS[i], SLOT_ROW) : CFG.heat.ambient);
  const tmax = Math.max(...temps);
  $('g-heat').style.width = `${Math.max(2, Math.min(100, (tmax - CFG.heat.ambient) / (CFG.heat.crash - CFG.heat.ambient) * 100))}%`;
  $('g-heat').style.background = heatRGBA(tmax, 1);
  $('g-heat-txt').textContent = `${Math.round(tmax)} °C max`;
  const P = S.power, sup = supplyNow(), ratio = sup ? P.demand / sup : 2;
  $('g-power').style.width = `${Math.max(2, Math.min(100, ratio * 100))}%`;
  $('g-power').style.background = P.tripped || ratio > 1 ? '#FF4D4D' : ratio > 0.85 ? '#FFB020' : '#00FFAA';
  $('g-power-txt').textContent = P.tripped ? 'DISJONCTÉ' : P.outage > 0 ? (P.onUps ? 'ONDULEUR' : 'COUPURE') : `${Math.round(P.demand)}/${sup} W`;

  const [text, actions] = infoFor(S.selected);
  setInfo(text, actions);
}

// ---------- Entrées ----------
canvas.addEventListener('pointerdown', e => {
  if (!S.running) return;
  const rc = canvas.getBoundingClientRect();
  const px = e.clientX - rc.left, py = e.clientY - rc.top;
  pointer = { down: true, x: px, y: py };
  if (S.mini) return;                        // pendant le nettoyage, l'écran sert à frotter
  const c = Math.floor((px - offX) / cell), r = Math.floor((py - offY) / cell);
  S.build = null;
  if (c < 0 || r < 0 || c >= CFG.cols || r >= CFG.rows) { S.selected = null; return; }
  if (r === panel.r && c >= panel.c && c < panel.c + panel.w) { S.selected = 'panel'; return; }
  if (r === firewall.r && c >= firewall.c && c < firewall.c + firewall.w) { S.selected = 'firewall'; return; }
  if (r === lb.r && c >= lb.c && c < lb.c + lb.w) {
    if (S.selected === 'lb') S.mode = (S.mode + 1) % MODES.length;
    S.selected = 'lb'; return;
  }
  const i = SLOT_COLS.indexOf(c);
  if (r === SLOT_ROW && i >= 0) {
    if (!S.servers[i]) {
      S.selected = null;
      if (buy(CFG.server.price)) {
        S.servers[i] = newServer(); S.selected = i;
        popups.push({ x: c + 0.5, y: SLOT_ROW - 0.1, txt: `-${CFG.server.price} $`, life: 1, bad: true });
      }
      return;
    }
    S.selected = i; return;
  }
  const f = fanAt(c, r);
  if (f) {
    if (f.blocked) { S.selected = f; S.mini = { kind: 'clean', fan: f, idle: 0 }; return; }
    if (S.selected === f) f.speed = (f.speed + 1) % 4; S.selected = f; return;
  }
  const u = upsAt(c, r);
  if (u) { S.selected = u; return; }
  if (!isReserved(c, r)) { S.selected = null; S.build = { c, r }; return; }
  S.selected = null;
});
let pointer = { down: false, x: 0, y: 0 };
canvas.addEventListener('pointermove', e => {
  if (!pointer.down || !S.mini) return;
  const rc = canvas.getBoundingClientRect(), px = e.clientX - rc.left, py = e.clientY - rc.top;
  const dist = Math.hypot(px - pointer.x, py - pointer.y);
  pointer.x = px; pointer.y = py;
  const f = S.mini.fan;
  f.dust = Math.max(0, f.dust - dist / (cell * CFG.clean.rub));
  S.mini.idle = 0;
  if (Math.random() < 0.3) burst(f.c + 0.5, f.r + 0.5, '#99A1AD');
  if (f.dust <= 0) { f.blocked = false; S.mini = null; popups.push({ x: f.c + 0.5, y: f.r - 0.1, txt: 'PROPRE !', life: 1 }); }
});
const pointerUp = () => { pointer.down = false; };
canvas.addEventListener('pointerup', pointerUp); canvas.addEventListener('pointercancel', pointerUp);
$('btn-thermal').addEventListener('click', () => { S.thermal = !S.thermal; $('btn-thermal').classList.toggle('on', S.thermal); });

// ---------- Début / fin ----------
// Étoiles : 1 = tenir jusqu'à 6 h · 2 = finir à 85 % de réputation ou plus · 3 = aucune surchauffe ni disjoncteur
const STAR_RULES = ['Tenir jusqu\'à 6 h', 'Réputation ≥ 85 %', 'Aucune surchauffe ni disjoncteur'];
function loadBest() { try { return JSON.parse(localStorage.getItem('surchauffe-best')) || {}; } catch { return {}; } }
function saveBest(b) { try { localStorage.setItem('surchauffe-best', JSON.stringify(b)); } catch {} }

function endGame(won) {
  S.running = false; S.wait = null;
  const got = [won, won && S.rep >= 85, won && S.stats.crashes === 0 && S.stats.trips === 0];
  const stars = got.filter(Boolean).length;
  const best = loadBest(), record = stars > (best.stars || 0) || (stars === (best.stars || 0) && S.processed > (best.processed || 0));
  if (record) saveBest({ stars, processed: S.processed, rep: Math.round(S.rep) });
  $('ov-title').textContent = won ? '6:00 — NUIT TENUE' : 'RÉPUTATION À 0 %';
  $('ov-stars').innerHTML = got.map(g => `<img src="assets/sprites/etoile-${g ? 'pleine' : 'vide'}.svg" alt="">`).join('');
  $('ov-stars').hidden = false;
  $('ov-goals').innerHTML = got.map((g, i) => `<li class="${g ? 'ok' : ''}">${g ? '✓' : '✗'} ${STAR_RULES[i]}</li>`).join('');
  $('ov-goals').hidden = false;
  $('ov-text').textContent =
    `Traitées ${S.processed} · perdues ${S.lost}\nGagné ${Math.round(S.stats.earned)} $ · facture ${S.stats.bills} $\n` +
    `Surchauffes ${S.stats.crashes} · disj. ${S.stats.trips} · ${Math.round(S.stats.maxTemp)} °C max\nAttaques bloquées ${S.stats.ddosBlocked}/${S.stats.ddosTotal}` +
    (record ? '\n★ NOUVEAU RECORD ★' : best.stars !== undefined ? `\nRecord : ${best.stars} étoile(s), ${best.processed} requêtes` : '');
  $('ov-btn').textContent = 'REJOUER';
  $('overlay').classList.remove('hidden');
}
$('ov-btn').addEventListener('click', () => { const th = S.thermal; newGame(); S.thermal = th; $('overlay').classList.add('hidden'); });
$('btn-go').addEventListener('click', () => { if (S.wait) startPlay(); });

// ---------- Boucle ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  let acc = dt; while (acc > 0) { const h = Math.min(0.02, acc); step(h); acc -= h; }
  draw(dt); updateHud();
  requestAnimationFrame(loop);
}

new ResizeObserver(resize).observe(document.getElementById('stage'));
newGame(); S.running = false; S.thermal = false;
$('overlay').classList.remove('hidden');
resize(); requestAnimationFrame(loop);
