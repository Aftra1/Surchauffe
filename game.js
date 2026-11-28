// SURCHAUFFE — Étape 1 : prototype gris
// Grille, arrivée Internet, un serveur, requêtes "page web" qui arrivent et sont traitées.
'use strict';

// ---------- Réglages (faciles à équilibrer) ----------
const CFG = {
  cols: 6, rows: 9,
  nightSeconds: 180,          // durée réelle d'une nuit (23 h -> 6 h)
  rateStart: 1.0,             // requêtes / s au début
  rateEnd: 6.0,               // requêtes / s à la fin
  travelSpeed: 4,             // cases / s le long du câble
  request: { cost: 1, process: 0.5, timeout: 8, gain: 1 },
  server: { cores: 2, queue: 6 },
  repStart: 80, repLossExpire: 2, repGainEvery: 20, repGain: 0.5,
};

// ---------- État ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let cell = 40, offX = 0, offY = 0;
let S; // état de la partie

const internet = { c: 2, r: 0, w: 2 };   // occupe 2 cases en haut
const server = { c: 2, r: 6 };

function newGame() {
  S = {
    t: 0, running: true, spawnAcc: 0,
    rep: CFG.repStart, money: 0,
    processed: 0, lost: 0, fastCount: 0,
    arrivedWindow: [], processedWindow: [],
    requests: [],          // sur le câble
    queue: [],             // en attente dans le serveur
    cores: [],             // en cours de traitement
    selected: false,
  };
}

// Chemin du câble : de l'arrivée Internet jusqu'au serveur
function cablePath() {
  const x0 = internet.c + internet.w / 2, y0 = internet.r + 1;
  const x1 = server.c + 0.5, y1 = server.r;
  return [[x0, y0], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2], [x1, y1]];
}
let PATH = cablePath(), PATH_LEN = pathLength(PATH);
function pathLength(p) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i-1][0], p[i][1] - p[i-1][1]); return L; }
function pointAt(p, d) {
  for (let i = 1; i < p.length; i++) {
    const seg = Math.hypot(p[i][0] - p[i-1][0], p[i][1] - p[i-1][1]);
    if (d <= seg) { const k = d / seg; return [p[i-1][0] + (p[i][0] - p[i-1][0]) * k, p[i-1][1] + (p[i][1] - p[i-1][1]) * k]; }
    d -= seg;
  }
  return p[p.length - 1];
}

// ---------- Simulation ----------
function currentRate() {
  const k = Math.min(1, S.t / CFG.nightSeconds);
  return CFG.rateStart + (CFG.rateEnd - CFG.rateStart) * k * k; // montée progressive
}

function step(dt) {
  if (!S.running) return;
  S.t += dt;

  // Arrivée des requêtes
  S.spawnAcc += currentRate() * dt;
  while (S.spawnAcc >= 1) {
    S.spawnAcc -= 1;
    S.requests.push({ d: 0, age: 0, wobble: Math.random() * 0.4 - 0.2 });
    S.arrivedWindow.push(S.t);
  }

  // Déplacement sur le câble
  for (const q of S.requests) { q.d += CFG.travelSpeed * dt; q.age += dt; }
  const arrived = S.requests.filter(q => q.d >= PATH_LEN);
  S.requests = S.requests.filter(q => q.d < PATH_LEN);
  for (const q of arrived) {
    if (S.queue.length < CFG.server.queue) S.queue.push(q);
    else loseRequest(); // file pleine : rejetée
  }

  // Vieillissement de la file + expiration
  for (const q of S.queue) q.age += dt;
  const expired = S.queue.filter(q => q.age >= CFG.request.timeout);
  S.queue = S.queue.filter(q => q.age < CFG.request.timeout);
  expired.forEach(loseRequest);

  // Cœurs libres -> prennent une requête
  while (S.cores.length < CFG.server.cores && S.queue.length) {
    const q = S.queue.shift();
    q.left = CFG.request.process;
    S.cores.push(q);
  }
  // Traitement
  for (const q of S.cores) { q.left -= dt; q.age += dt; }
  const done = S.cores.filter(q => q.left <= 0);
  S.cores = S.cores.filter(q => q.left > 0);
  for (const q of done) {
    const fast = q.age <= CFG.request.timeout / 2;
    S.money += CFG.request.gain * (fast ? 1.5 : 1);
    S.processed++;
    S.processedWindow.push(S.t);
    if (fast && ++S.fastCount % CFG.repGainEvery === 0) S.rep = Math.min(100, S.rep + CFG.repGain);
    popups.push({ x: server.c + 0.5, y: server.r - 0.1, txt: fast ? '+1,5 $' : '+1 $', life: 0.8 });
  }

  // Fenêtres glissantes de 3 s pour la jauge Flux
  const cut = S.t - 3;
  S.arrivedWindow = S.arrivedWindow.filter(t => t > cut);
  S.processedWindow = S.processedWindow.filter(t => t > cut);

  // Fin de partie
  if (S.rep <= 0) { S.rep = 0; endGame(false); }
  else if (S.t >= CFG.nightSeconds) endGame(true);
}

function loseRequest() {
  S.lost++;
  S.rep = Math.max(0, S.rep - CFG.repLossExpire);
  popups.push({ x: server.c + 0.5, y: server.r - 0.1, txt: '-2 %', life: 0.9, bad: true });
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

function draw(dt) {
  const r = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, r.width, r.height);

  // Grille
  ctx.strokeStyle = '#16203D'; ctx.lineWidth = 1;
  for (let c = 0; c <= CFG.cols; c++) { ctx.beginPath(); ctx.moveTo(X(c), Y(0)); ctx.lineTo(X(c), Y(CFG.rows)); ctx.stroke(); }
  for (let rr = 0; rr <= CFG.rows; rr++) { ctx.beginPath(); ctx.moveTo(X(0), Y(rr)); ctx.lineTo(X(CFG.cols), Y(rr)); ctx.stroke(); }

  // Câble
  ctx.strokeStyle = '#0E6F86'; ctx.lineWidth = Math.max(3, cell * 0.1); ctx.lineJoin = 'round';
  ctx.beginPath(); PATH.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))); ctx.stroke();

  // Arrivée Internet
  box(internet.c, internet.r, internet.w, 1, '#13204A', '#00DCFF');
  label('INTERNET', X(internet.c + internet.w / 2), Y(internet.r + 0.55), '#00DCFF', cell * 0.26);

  // Serveur
  const load = S.cores.length / CFG.server.cores;
  box(server.c, server.r, 1, 1, '#1A2440', S.selected ? '#FFFFFF' : '#5C7AB8');
  for (let i = 0; i < CFG.server.cores; i++) { // LED des cœurs
    ctx.fillStyle = i < S.cores.length ? '#00FFAA' : '#203050';
    ctx.fillRect(X(server.c) + cell * (0.15 + i * 0.2), Y(server.r) + cell * 0.15, cell * 0.12, cell * 0.12);
  }
  // File d'attente (petites cases)
  for (let i = 0; i < CFG.server.queue; i++) {
    const q = S.queue[i];
    ctx.fillStyle = !q ? '#141C33' : (q.age > CFG.request.timeout * 0.7 && (performance.now() / 150 | 0) % 2 ? '#FF3B3B' : '#3BA0FF');
    ctx.fillRect(X(server.c) + cell * (0.12 + (i % 3) * 0.27), Y(server.r) + cell * (0.5 + (i / 3 | 0) * 0.22), cell * 0.2, cell * 0.15);
  }
  label('SRV', X(server.c + 0.5), Y(server.r + 1.25), '#5C7AB8', cell * 0.22);
  // Barre de charge
  ctx.fillStyle = '#141C33'; ctx.fillRect(X(server.c), Y(server.r + 1.02), cell, 4);
  ctx.fillStyle = load >= 1 ? '#FFB020' : '#00FFAA'; ctx.fillRect(X(server.c), Y(server.r + 1.02), cell * load, 4);

  // Requêtes sur le câble
  for (const q of S.requests) {
    const [x, y] = pointAt(PATH, q.d);
    ctx.fillStyle = '#3BA0FF'; ctx.shadowColor = '#3BA0FF'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(X(x), Y(y), cell * 0.11, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;

  // Popups
  for (const p of popups) { p.life -= dt; p.y -= dt * 0.8; label(p.txt, X(p.x), Y(p.y), p.bad ? '#FF5050' : '#00FFAA', cell * 0.24, Math.max(0, p.life)); }
  while (popups.length && popups[0].life <= 0) popups.shift();

  // Flash rouge en cas de perte
  if (flash > 0) { flash -= dt; ctx.fillStyle = `rgba(255,40,40,${flash * 0.6})`; ctx.fillRect(0, 0, r.width, r.height); }
}
function box(c, r, w, h, fill, stroke) { ctx.fillStyle = fill; ctx.fillRect(X(c) + 2, Y(r) + 2, w * cell - 4, h * cell - 4); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.strokeRect(X(c) + 2, Y(r) + 2, w * cell - 4, h * cell - 4); }
function label(t, x, y, color, size, alpha = 1) { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.font = `bold ${Math.round(size)}px "Courier New", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y); ctx.globalAlpha = 1; }

// ---------- HUD ----------
const $ = id => document.getElementById(id);
function updateHud() {
  const minutes = Math.min(1, S.t / CFG.nightSeconds) * 7 * 60; // 7 h de jeu
  const h = (23 + Math.floor(minutes / 60)) % 24, m = Math.floor(minutes % 60);
  $('hud-time').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  $('hud-rep').textContent = `${Math.round(S.rep)} %`;
  $('hud-rep').style.color = S.rep < 30 ? '#FF5050' : S.rep < 60 ? '#FFB020' : '#CFE8FF';
  $('hud-money').textContent = `${Math.floor(S.money)} $`;
  const a = S.arrivedWindow.length / 3, p = S.processedWindow.length / 3;
  $('g-flux').style.width = `${a ? Math.min(100, (p / a) * 100) : 100}%`;
  $('g-flux').style.background = a && p / a < 0.8 ? '#FFB020' : '#00DCFF';
  $('g-flux-txt').textContent = `${p.toFixed(1)}/${a.toFixed(1)} req/s`;
  if (S.selected) {
    $('info').textContent =
      `SERVEUR BASIQUE — cœurs ${S.cores.length}/${CFG.server.cores} · file ${S.queue.length}/${CFG.server.queue}\n` +
      `Capacité max ≈ ${(CFG.server.cores / CFG.request.process).toFixed(0)} req/s · Traitées ${S.processed} · Perdues ${S.lost}`;
  }
}

// ---------- Entrées ----------
canvas.addEventListener('pointerdown', e => {
  const rc = canvas.getBoundingClientRect();
  const c = Math.floor((e.clientX - rc.left - offX) / cell), r = Math.floor((e.clientY - rc.top - offY) / cell);
  S.selected = (c === server.c && r === server.r);
  if (!S.selected) $('info').textContent = 'Touchez le serveur pour voir son état.';
});

// ---------- Début / fin ----------
function endGame(won) {
  S.running = false;
  $('ov-title').textContent = won ? '6:00 — NUIT TENUE' : 'RÉPUTATION À 0 %';
  $('ov-text').textContent =
    `Requêtes traitées : ${S.processed}\nRequêtes perdues : ${S.lost}\nArgent : ${Math.floor(S.money)} $\nRéputation : ${Math.round(S.rep)} %` +
    (won ? '' : '\n\nUn seul serveur ne suffit plus au rush… (étape 2 : load balancer)');
  $('ov-btn').textContent = 'REJOUER';
  $('overlay').classList.remove('hidden');
}
$('ov-btn').addEventListener('click', () => { newGame(); $('overlay').classList.add('hidden'); });

// ---------- Boucle ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  // simulation à pas fixe (10 ticks/s découpés finement pour la fluidité)
  let acc = dt; while (acc > 0) { const h = Math.min(0.02, acc); step(h); acc -= h; }
  draw(dt); updateHud();
  requestAnimationFrame(loop);
}

window.addEventListener('resize', resize);
newGame(); S.running = false;
$('overlay').classList.remove('hidden');
resize(); requestAnimationFrame(loop);
