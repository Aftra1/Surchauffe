// SURCHAUFFE — Étape 3 : chaleur, ventilateurs, vue thermique
'use strict';

// ---------- Réglages (faciles à équilibrer) ----------
const CFG = {
  cols: 6, rows: 9,
  nightSeconds: 180,          // durée réelle d'une nuit (23 h -> 6 h)
  rateStart: 1.0,             // requêtes / s au début
  rateEnd: 11.0,              // requêtes / s à la fin (≈ 3 serveurs nécessaires)
  travelSpeed: 4,             // cases / s le long des câbles
  request: { process: 0.5, timeout: 8, gain: 1 },
  server: { cores: 2, queue: 6, price: 100 },
  lb: { buffer: 10, rate: 20 }, // file tampon + requêtes envoyées / s
  startMoney: 100,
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

function newServer() { return { queue: [], cores: [], incoming: 0, processed: 0, crashed: 0 }; }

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
    fans: [],               // {c, r, speed, angle}
    build: null,            // case libre visée pour un achat {c, r}
  };
}

// ---------- Simulation ----------
function currentRate() {
  const k = Math.min(1, S.t / CFG.nightSeconds);
  return CFG.rateStart + (CFG.rateEnd - CFG.rateStart) * k * k;
}

function freeRoom(sv) { return sv.crashed > 0 ? 0 : CFG.server.queue - sv.queue.length - sv.incoming; }

// ---------- Chaleur ----------
const idx = (c, r) => r * CFG.cols + c;
const tempAt = (c, r) => S.T[idx(c, r)];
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
  if (r === SLOT_ROW && SLOT_COLS.includes(c)) return true;
  return false;
}
const fanAt = (c, r) => S.fans.find(f => f.c === c && f.r === r);

function stepHeat(dt) {
  const H = CFG.heat, T = S.T;
  // sources
  S.servers.forEach((sv, i) => {
    if (!sv || sv.crashed > 0) return;
    const load = sv.cores.length / CFG.server.cores;
    T[idx(SLOT_COLS[i], SLOT_ROW)] += (H.idle + (H.full - H.idle) * load) * dt;
  });
  T[idx(lb.c, lb.r)] += H.lb * dt; T[idx(lb.c + 1, lb.r)] += H.lb * dt;
  // ventilateurs : zone 3×3
  for (const f of S.fans) {
    const cool = CFG.fan.cool[f.speed] * dt;
    if (!cool) continue;
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
      const c = f.c + dc, r = f.r + dr;
      if (c < 0 || r < 0 || c >= CFG.cols || r >= CFG.rows) continue;
      T[idx(c, r)] = Math.max(H.ambient, T[idx(c, r)] - cool);
    }
  }
  // diffusion vers les voisines + refroidissement naturel
  const N = T.slice();
  for (let r = 0; r < CFG.rows; r++) for (let c = 0; c < CFG.cols; c++) {
    let sum = 0, n = 0;
    if (c > 0) { sum += T[idx(c - 1, r)]; n++; } if (c < CFG.cols - 1) { sum += T[idx(c + 1, r)]; n++; }
    if (r > 0) { sum += T[idx(c, r - 1)]; n++; } if (r < CFG.rows - 1) { sum += T[idx(c, r + 1)]; n++; }
    const t = T[idx(c, r)];
    N[idx(c, r)] = t + (sum / n - t) * H.diffuse * dt - (t - H.ambient) * H.dissipate * dt;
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
  S.t += dt;

  // 1. Arrivée Internet
  S.spawnAcc += currentRate() * dt;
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

  // 5. Chaleur
  stepHeat(dt);
  for (const f of S.fans) f.angle += f.speed * 7 * dt;

  // 6. Serveurs
  S.servers.forEach((sv, i) => {
    if (!sv) return;
    const x = SLOT_COLS[i] + 0.5;
    const t = tempAt(SLOT_COLS[i], SLOT_ROW);
    if (sv.crashed > 0) {
      sv.crashed -= dt;
      for (const q of sv.queue) q.age += dt;
      sv.queue = sv.queue.filter(q => (q.age < CFG.request.timeout) || (loseRequest(x, SLOT_ROW), false));
      return;
    }
    if (t >= CFG.heat.crash) {               // arrêt d'urgence
      sv.crashed = CFG.heat.crashTime;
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
      S.money += CFG.request.gain * (fast ? 1.5 : 1);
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
['serveur', 'loadbalancer', 'internet', 'emplacement', 'dalle', 'ventilateur', 'helice'].forEach(n => {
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
  label(`${currentRate().toFixed(1)} req/s`, X(internet.c) + k(80), Y(internet.r) + k(38), '#6C82B0', k(8), 1, false);

  // Load balancer
  sprite('loadbalancer', lb.c, lb.r, 2, 1);
  if (S.selected === 'lb') selectRing(lb.c, lb.r, 2, 1);
  label(MODES[S.mode].id === 'rr' ? 'TOUR' : 'MIN', X(lb.c) + k(23), Y(lb.r) + k(19.5), C.violet, k(9));
  for (let i = 0; i < CFG.lb.buffer; i++) {
    const col = queueColor(S.lbBuffer[i]);
    rr(X(lb.c) + k(11 + i * 10.8), Y(lb.r) + k(47), k(8), k(7), k(1.5), col || '#111A33', !!col);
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
  if (S.build) {
    drawFan({ c: S.build.c, r: S.build.r, angle: 0 }, true);
    selectRing(S.build.c, S.build.r, 1, 1);
    label(`${CFG.fan.price} $`, X(S.build.c) + k(32), Y(S.build.r) + k(74), S.money >= CFG.fan.price ? C.green : C.red, k(10));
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
const DEFAULT_INFO = 'Touchez un module pour voir son état. « + » : acheter un serveur.\nTouchez une case vide du sol pour installer un ventilateur.';
function updateHud() {
  const minutes = Math.min(1, S.t / CFG.nightSeconds) * 7 * 60;
  const h = (23 + Math.floor(minutes / 60)) % 24, m = Math.floor(minutes % 60);
  $('hud-time').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  $('hud-rep').textContent = `${Math.round(S.rep)} %`;
  $('hud-rep').style.color = S.rep < 30 ? '#FF5050' : S.rep < 60 ? '#FFB020' : '#CFE8FF';
  $('hud-money').textContent = `${Math.floor(S.money)} $`;
  const a = S.arrivedWindow.length / 3, p = S.processedWindow.length / 3;
  $('g-flux').style.width = `${a ? Math.min(100, (p / a) * 100) : 100}%`;
  $('g-flux').style.background = a && p / a < 0.8 ? '#FFB020' : '#00DCFF';
  $('g-flux-txt').textContent = `${p.toFixed(1)}/${a.toFixed(1)} req/s`;
  const temps = S.servers.map((sv, i) => sv ? tempAt(SLOT_COLS[i], SLOT_ROW) : CFG.heat.ambient);
  const tmax = Math.max(...temps);
  $('g-heat').style.width = `${Math.max(2, Math.min(100, (tmax - CFG.heat.ambient) / (CFG.heat.crash - CFG.heat.ambient) * 100))}%`;
  $('g-heat').style.background = heatRGBA(tmax, 1);
  $('g-heat-txt').textContent = `${Math.round(tmax)} °C max`;

  const sel = S.selected;
  if (sel === 'lb') {
    $('info').textContent = `LOAD BALANCER — mode : ${MODES[S.mode].name}\nFile ${S.lbBuffer.length}/${CFG.lb.buffer} · Retouchez pour changer de mode.`;
  } else if (typeof sel === 'number' && S.servers[sel]) {
    const sv = S.servers[sel];
    const t = tempAt(SLOT_COLS[sel], SLOT_ROW), f = speedFactor(t);
    const state = sv.crashed > 0 ? `ARRÊT D'URGENCE (${Math.ceil(sv.crashed)} s)` : f < 1 ? `RALENTI ×${f}` : 'OK';
    $('info').textContent = `SERVEUR ${sel + 1} — ${Math.round(t)} °C · ${state}\n` +
      `Cœurs ${sv.cores.length}/${CFG.server.cores} · file ${sv.queue.length}/${CFG.server.queue} · traitées ${sv.processed}`;
  } else if (sel && sel.speed !== undefined) {
    $('info').textContent = `VENTILATEUR — vitesse ${sel.speed}/3 · −${CFG.fan.cool[sel.speed]} °C/s sur la zone 3×3\nTouchez-le pour changer de vitesse.`;
  }
}

// ---------- Entrées ----------
canvas.addEventListener('pointerdown', e => {
  if (!S.running) return;
  const rc = canvas.getBoundingClientRect();
  const c = Math.floor((e.clientX - rc.left - offX) / cell), r = Math.floor((e.clientY - rc.top - offY) / cell);
  if (r === lb.r && c >= lb.c && c < lb.c + lb.w) {
    if (S.selected === 'lb') S.mode = (S.mode + 1) % MODES.length;
    S.selected = 'lb'; S.build = null; return;
  }
  const i = SLOT_COLS.indexOf(c);
  if (r === SLOT_ROW && i >= 0) {
    S.build = null;
    if (!S.servers[i]) {
      if (S.money >= CFG.server.price) {
        S.money -= CFG.server.price; S.servers[i] = newServer();
        popups.push({ x: c + 0.5, y: SLOT_ROW - 0.1, txt: `-${CFG.server.price} $`, life: 1, bad: true });
        S.selected = i; updateHud(); $('info').textContent = `Serveur ${i + 1} acheté et branché !`; S.selected = null; return;
      }
      S.selected = i; $('info').textContent = `Pas assez d'argent : il faut ${CFG.server.price} $.`; S.selected = null; return;
    }
    S.selected = i; return;
  }
  if (c < 0 || r < 0 || c >= CFG.cols || r >= CFG.rows) { S.selected = null; S.build = null; $('info').textContent = DEFAULT_INFO; return; }
  const f = fanAt(c, r);
  if (f) {                                   // ventilateur : changer de vitesse
    if (S.selected === f) f.speed = (f.speed + 1) % 4;
    S.selected = f; S.build = null; return;
  }
  if (!isReserved(c, r)) {                   // case libre : 1er appui = aperçu, 2e appui = achat
    S.selected = null;
    if (S.build && S.build.c === c && S.build.r === r) {
      if (S.money >= CFG.fan.price) {
        S.money -= CFG.fan.price;
        const nf = { c, r, speed: 2, angle: 0 }; S.fans.push(nf); S.selected = nf; S.build = null;
        popups.push({ x: c + 0.5, y: r - 0.1, txt: `-${CFG.fan.price} $`, life: 1, bad: true });
      } else $('info').textContent = `Pas assez d'argent : il faut ${CFG.fan.price} $.`;
      return;
    }
    S.build = { c, r };
    $('info').textContent = `VENTILATEUR — ${CFG.fan.price} $ · refroidit la zone 3×3 autour de lui.\nTouchez encore cette case pour l'installer.`;
    return;
  }
  S.selected = null; S.build = null; $('info').textContent = DEFAULT_INFO;
});
$('btn-thermal').addEventListener('click', () => { S.thermal = !S.thermal; $('btn-thermal').classList.toggle('on', S.thermal); });

// ---------- Début / fin ----------
function endGame(won) {
  S.running = false;
  $('ov-title').textContent = won ? '6:00 — NUIT TENUE' : 'RÉPUTATION À 0 %';
  $('ov-text').textContent =
    `Requêtes traitées : ${S.processed}\nRequêtes perdues : ${S.lost}\nArgent : ${Math.floor(S.money)} $\nRéputation : ${Math.round(S.rep)} %`;
  $('ov-btn').textContent = 'REJOUER';
  $('overlay').classList.remove('hidden');
}
$('ov-btn').addEventListener('click', () => { const th = S.thermal; newGame(); S.thermal = th; $('info').textContent = DEFAULT_INFO; $('overlay').classList.add('hidden'); });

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
$('info').textContent = DEFAULT_INFO;
$('overlay').classList.remove('hidden');
resize(); requestAnimationFrame(loop);
