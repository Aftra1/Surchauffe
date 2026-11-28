// SURCHAUFFE — Étape 2 : load balancer, plusieurs serveurs, files d'attente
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
  return [[sx, 4], [sx, 5.5], [x, 5.5], [x, SLOT_ROW]];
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

function newServer() { return { queue: [], cores: [], incoming: 0, processed: 0 }; }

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
    selected: null,         // 'lb' | numéro de case | null
  };
}

// ---------- Simulation ----------
function currentRate() {
  const k = Math.min(1, S.t / CFG.nightSeconds);
  return CFG.rateStart + (CFG.rateEnd - CFG.rateStart) * k * k;
}

function freeRoom(sv) { return CFG.server.queue - sv.queue.length - sv.incoming; }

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

  // 5. Serveurs
  S.servers.forEach((sv, i) => {
    if (!sv) return;
    const x = SLOT_COLS[i] + 0.5;
    for (const q of sv.queue) q.age += dt;
    sv.queue = sv.queue.filter(q => (q.age < CFG.request.timeout) || (loseRequest(x, SLOT_ROW), false));
    while (sv.cores.length < CFG.server.cores && sv.queue.length) {
      const q = sv.queue.shift(); q.left = CFG.request.process; sv.cores.push(q);
    }
    for (const q of sv.cores) { q.left -= dt; q.age += dt; }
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

function resize() {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  canvas.width = r.width * dpr; canvas.height = r.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cell = Math.floor(Math.min(r.width / CFG.cols, r.height / CFG.rows));
  offX = (r.width - cell * CFG.cols) / 2; offY = (r.height - cell * CFG.rows) / 2;
}
const X = c => offX + c * cell, Y = r => offY + r * cell;

function drawPath(p, color) {
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(3, cell * 0.08); ctx.lineJoin = 'round';
  ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))); ctx.stroke();
}
function dot(x, y, color) {
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.arc(X(x), Y(y), cell * 0.1, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
}
const blink = () => (performance.now() / 150 | 0) % 2;

function draw(dt) {
  const r = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, r.width, r.height);

  // Grille
  ctx.strokeStyle = '#16203D'; ctx.lineWidth = 1;
  for (let c = 0; c <= CFG.cols; c++) { ctx.beginPath(); ctx.moveTo(X(c), Y(0)); ctx.lineTo(X(c), Y(CFG.rows)); ctx.stroke(); }
  for (let rr = 0; rr <= CFG.rows; rr++) { ctx.beginPath(); ctx.moveTo(X(0), Y(rr)); ctx.lineTo(X(CFG.cols), Y(rr)); ctx.stroke(); }

  // Câbles
  drawPath(PATH_IN, '#0E6F86');
  PATHS_OUT.forEach((p, i) => { if (S.servers[i]) drawPath(p, '#0E6F86'); });

  // Internet
  box(internet.c, internet.r, internet.w, 1, '#13204A', '#00DCFF');
  label('INTERNET', X(internet.c + internet.w / 2), Y(internet.r + 0.55), '#00DCFF', cell * 0.26);

  // Load balancer
  box(lb.c, lb.r, lb.w, 1, '#1D1A40', S.selected === 'lb' ? '#FFFFFF' : '#A07CFF');
  label('LOAD BAL.', X(lb.c + 1), Y(lb.r + 0.3), '#A07CFF', cell * 0.2);
  label(MODES[S.mode].name, X(lb.c + 1), Y(lb.r + 0.55), '#7C6AC0', cell * 0.15);
  for (let i = 0; i < CFG.lb.buffer; i++) {
    const q = S.lbBuffer[i];
    ctx.fillStyle = !q ? '#141C33' : (q.age > CFG.request.timeout * 0.7 && blink() ? '#FF3B3B' : '#3BA0FF');
    ctx.fillRect(X(lb.c) + cell * (0.15 + i * 0.172), Y(lb.r) + cell * 0.74, cell * 0.13, cell * 0.12);
  }

  // Cases serveurs
  SLOT_COLS.forEach((c, i) => {
    const sv = S.servers[i];
    if (!sv) {
      ctx.setLineDash([4, 4]); box(c, SLOT_ROW, 1, 1, '#0D1328', S.selected === i ? '#FFFFFF' : '#2A3A66'); ctx.setLineDash([]);
      const ok = S.money >= CFG.server.price;
      label('+', X(c + 0.5), Y(SLOT_ROW + 0.4), ok ? '#00FFAA' : '#3A4A70', cell * 0.4);
      label(`${CFG.server.price} $`, X(c + 0.5), Y(SLOT_ROW + 0.78), ok ? '#00FFAA' : '#3A4A70', cell * 0.18);
      return;
    }
    const load = sv.cores.length / CFG.server.cores;
    box(c, SLOT_ROW, 1, 1, '#1A2440', S.selected === i ? '#FFFFFF' : '#5C7AB8');
    for (let k = 0; k < CFG.server.cores; k++) {
      ctx.fillStyle = k < sv.cores.length ? '#00FFAA' : '#203050';
      ctx.fillRect(X(c) + cell * (0.15 + k * 0.2), Y(SLOT_ROW) + cell * 0.15, cell * 0.12, cell * 0.12);
    }
    for (let k = 0; k < CFG.server.queue; k++) {
      const q = sv.queue[k];
      ctx.fillStyle = !q ? '#141C33' : (q.age > CFG.request.timeout * 0.7 && blink() ? '#FF3B3B' : '#3BA0FF');
      ctx.fillRect(X(c) + cell * (0.12 + (k % 3) * 0.27), Y(SLOT_ROW) + cell * (0.5 + (k / 3 | 0) * 0.22), cell * 0.2, cell * 0.15);
    }
    ctx.fillStyle = '#141C33'; ctx.fillRect(X(c), Y(SLOT_ROW + 1.02), cell, 4);
    ctx.fillStyle = load >= 1 ? '#FFB020' : '#00FFAA'; ctx.fillRect(X(c), Y(SLOT_ROW + 1.02), cell * load, 4);
    label(`SRV ${i + 1}`, X(c + 0.5), Y(SLOT_ROW + 1.3), '#5C7AB8', cell * 0.18);
  });

  // Requêtes en mouvement
  for (const q of S.inbound) dot(...pointAt(PATH_IN, q.d), '#3BA0FF');
  for (const q of S.outbound) dot(...pointAt(PATHS_OUT[q.target], q.d), '#3BA0FF');

  // Popups
  for (const p of popups) { p.life -= dt; p.y -= dt * 0.8; label(p.txt, X(p.x), Y(p.y), p.bad ? '#FF5050' : '#00FFAA', cell * 0.22, Math.max(0, p.life)); }
  for (let i = popups.length - 1; i >= 0; i--) if (popups[i].life <= 0) popups.splice(i, 1);

  if (flash > 0) { flash -= dt; ctx.fillStyle = `rgba(255,40,40,${flash * 0.5})`; ctx.fillRect(0, 0, r.width, r.height); }
}
function box(c, r, w, h, fill, stroke) { ctx.fillStyle = fill; ctx.fillRect(X(c) + 2, Y(r) + 2, w * cell - 4, h * cell - 4); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.strokeRect(X(c) + 2, Y(r) + 2, w * cell - 4, h * cell - 4); }
function label(t, x, y, color, size, alpha = 1) { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.font = `bold ${Math.round(size)}px "Courier New", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y); ctx.globalAlpha = 1; }

// ---------- HUD ----------
const $ = id => document.getElementById(id);
const DEFAULT_INFO = 'Touchez un module pour voir son état.\nTouchez une case « + » pour acheter un serveur.';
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

  const sel = S.selected;
  if (sel === 'lb') {
    $('info').textContent = `LOAD BALANCER — mode : ${MODES[S.mode].name}\nFile ${S.lbBuffer.length}/${CFG.lb.buffer} · Retouchez pour changer de mode.`;
  } else if (typeof sel === 'number' && S.servers[sel]) {
    const sv = S.servers[sel];
    $('info').textContent = `SERVEUR ${sel + 1} — cœurs ${sv.cores.length}/${CFG.server.cores} · file ${sv.queue.length}/${CFG.server.queue}\n` +
      `Capacité ≈ ${(CFG.server.cores / CFG.request.process).toFixed(0)} req/s · Traitées ${sv.processed} · Total perdues ${S.lost}`;
  } else if (typeof sel === 'number') {
    $('info').textContent = S.money >= CFG.server.price ? `Serveur acheté !` : `Pas assez d'argent : il faut ${CFG.server.price} $.`;
  }
}

// ---------- Entrées ----------
canvas.addEventListener('pointerdown', e => {
  if (!S.running) return;
  const rc = canvas.getBoundingClientRect();
  const c = Math.floor((e.clientX - rc.left - offX) / cell), r = Math.floor((e.clientY - rc.top - offY) / cell);
  if (r === lb.r && c >= lb.c && c < lb.c + lb.w) {
    if (S.selected === 'lb') S.mode = (S.mode + 1) % MODES.length;
    S.selected = 'lb'; return;
  }
  const i = SLOT_COLS.indexOf(c);
  if (r === SLOT_ROW && i >= 0) {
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
  S.selected = null; $('info').textContent = DEFAULT_INFO;
});

// ---------- Début / fin ----------
function endGame(won) {
  S.running = false;
  $('ov-title').textContent = won ? '6:00 — NUIT TENUE' : 'RÉPUTATION À 0 %';
  $('ov-text').textContent =
    `Requêtes traitées : ${S.processed}\nRequêtes perdues : ${S.lost}\nArgent : ${Math.floor(S.money)} $\nRéputation : ${Math.round(S.rep)} %`;
  $('ov-btn').textContent = 'REJOUER';
  $('overlay').classList.remove('hidden');
}
$('ov-btn').addEventListener('click', () => { newGame(); $('info').textContent = DEFAULT_INFO; $('overlay').classList.add('hidden'); });

// ---------- Boucle ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  let acc = dt; while (acc > 0) { const h = Math.min(0.02, acc); step(h); acc -= h; }
  draw(dt); updateHud();
  requestAnimationFrame(loop);
}

window.addEventListener('resize', resize);
newGame(); S.running = false;
$('overlay').classList.remove('hidden');
resize(); requestAnimationFrame(loop);
