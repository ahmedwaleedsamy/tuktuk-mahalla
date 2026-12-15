/* توك توك المحلة — لعبة سواقة في شوارع المحلة */
(() => {
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);

/* ---------- helpers ---------- */
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- city: real street network from OpenStreetMap (ODbL) ---------- */
const ROOFS = ['#c9a98c', '#bfa48d', '#d3b79b', '#b89a83', '#cbb095', '#c4a98e'];
const WALLS = ['#e6d3ba', '#dcc6ab', '#e9d9c2', '#d6bfa5', '#e2cdb4', '#d8c4a9'];
const CLS_W = { trunk: 20, primary: 17, secondary: 14, tertiary: 11, residential: 9 };
const WORLD_W = OSM_W, WORLD_H = OSM_H;
const roads = [];
for (const st of STREETS) {
  for (const poly of st.p) {
    if (!poly || poly.length < 2) continue;
    const pts = poly.map(q => ({ x: q[0], y: q[1] }));
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const q of pts) { if (q.x < minx) minx = q.x; if (q.x > maxx) maxx = q.x; if (q.y < miny) miny = q.y; if (q.y > maxy) maxy = q.y; }
    roads.push({ name: st.n, cls: st.c, w: CLS_W[st.c] || 22, pts, minx, miny, maxx, maxy });
  }
}

const solids = [];   // carts, vans, kiosks, palms, parked tuk-tuks
const holes = [];    // potholes
const junk = [];     // trash and puddles
const bumps = [];    // speed bumps (مطبات)

/* segment grid for distance queries */
const SEG_CELL = 200;
const segGrid = new Map();
const segs = [];
for (const r of roads) {
  for (let i = 0; i < r.pts.length - 1; i++) {
    const a = r.pts[i], b = r.pts[i + 1];
    const id = segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, w: r.w, name: r.name, cls: r.cls }) - 1;
    const minx = Math.min(a.x, b.x) - r.w, maxx = Math.max(a.x, b.x) + r.w;
    const miny = Math.min(a.y, b.y) - r.w, maxy = Math.max(a.y, b.y) + r.w;
    for (let cx = Math.floor(minx / SEG_CELL); cx <= Math.floor(maxx / SEG_CELL); cx++) {
      for (let cy = Math.floor(miny / SEG_CELL); cy <= Math.floor(maxy / SEG_CELL); cy++) {
        const k = cx + ',' + cy;
        let arr = segGrid.get(k);
        if (!arr) segGrid.set(k, arr = []);
        arr.push(id);
      }
    }
  }
}

function segDist(px, py, sg) {
  const dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1;
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((px - sg.x1) * dx + (py - sg.y1) * dy) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = sg.x1 + t * dx, cy = sg.y1 + t * dy;
  return { d: Math.hypot(px - cx, py - cy), t, cx, cy };
}

function nearestRoad(px, py, radius) {
  const rad = radius || 140;
  const cells = Math.max(1, Math.ceil(rad / SEG_CELL));
  const cx0 = Math.floor(px / SEG_CELL), cy0 = Math.floor(py / SEG_CELL);
  let best = null, bestEdge = Infinity;
  for (let cx = cx0 - cells; cx <= cx0 + cells; cx++) {
    for (let cy = cy0 - cells; cy <= cy0 + cells; cy++) {
      const arr = segGrid.get(cx + ',' + cy);
      if (!arr) continue;
      for (const id of arr) {
        const sg = segs[id];
        const r = segDist(px, py, sg);
        const edge = r.d - sg.w / 2;
        if (edge < bestEdge) { bestEdge = edge; best = { seg: sg, d: r.d, edge, t: r.t, cx: r.cx, cy: r.cy }; }
      }
    }
  }
  return best;
}

/* a point somewhere on the street network, weighted by street length */
const roadWeights = [];
let roadWeightTotal = 0;
for (const r of roads) {
  let L = 0;
  for (let i = 0; i < r.pts.length - 1; i++) L += Math.hypot(r.pts[i + 1].x - r.pts[i].x, r.pts[i + 1].y - r.pts[i].y);
  r.len = L;
  roadWeightTotal += L;
  roadWeights.push(roadWeightTotal);
}
const CORE = { x: WORLD_W / 2, y: WORLD_H / 2, r: 540 };   // keep the shift inside the dense downtown
function nearestRoadPoint(cx, cy) {
  let best = null, bd = Infinity;
  for (const r of roads) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L2 = dx * dx + dy * dy || 1;
      let t = ((cx - a.x) * dx + (cy - a.y) * dy) / L2;
      t = Math.max(0, Math.min(1, t));
      const x = a.x + dx * t, y = a.y + dy * t;
      const d = dist2(x, y, cx, cy);
      if (d < bd) { bd = d; best = { x, y, road: r }; }
    }
  }
  return best;
}
function roadPoint(minFromPlayer) {
  for (let tries = 0; tries < 60; tries++) {
    const target = Math.random() * roadWeightTotal;
    let idx = 0;
    while (idx < roadWeights.length - 1 && roadWeights[idx] < target) idx++;
    const r = roads[idx];
    const k = randInt(0, r.pts.length - 2);
    const a = r.pts[k], b = r.pts[k + 1];
    const t = Math.random();
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (minFromPlayer && player && dist2(x, y, player.x, player.y) < minFromPlayer * minFromPlayer) continue;
    if (CORE && dist2(x, y, CORE.x, CORE.y) > CORE.r * CORE.r) continue;
    return { x, y, road: r };
  }
  const r = roads[0];
  return { x: r.pts[0].x, y: r.pts[0].y, road: r };
}

/* roadside point: on the shoulder of a street */
function shoulderPoint(minFromPlayer) {
  for (let tries = 0; tries < 40; tries++) {
    const p = roadPoint(minFromPlayer);
    const a = p.road.pts[0], b = p.road.pts[p.road.pts.length - 1];
    const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
    const off = p.road.w / 2 + rand(12, 26);
    const x = p.x + Math.cos(ang) * off * pick([-1, 1]);
    const y = p.y + Math.sin(ang) * off * pick([-1, 1]);
    const nr = nearestRoad(x, y, 120);
    if (nr && nr.edge > 6) return { x, y };
  }
  return roadPoint(minFromPlayer);
}

/* ---------- buildings ---------- */
const buildings = [];
const bGrid = new Map();
const B_CELL = 200;
function addBuilding(b) {
  const id = buildings.push(b) - 1;
  for (let cx = Math.floor(b.x / B_CELL); cx <= Math.floor((b.x + b.w) / B_CELL); cx++) {
    for (let cy = Math.floor(b.y / B_CELL); cy <= Math.floor((b.y + b.h) / B_CELL); cy++) {
      const k = cx + ',' + cy;
      let arr = bGrid.get(k);
      if (!arr) bGrid.set(k, arr = []);
      arr.push(id);
    }
  }
}
function nearbyBuildings(x, y) {
  const out = [];
  const cx = Math.floor(x / B_CELL), cy = Math.floor(y / B_CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const arr = bGrid.get((cx + i) + ',' + (cy + j));
    if (arr) for (const id of arr) out.push(id);
  }
  return out;
}

(function generateBuildings() {
  for (let gx = 70; gx < WORLD_W - 70; gx += 92) {
    for (let gy = 70; gy < WORLD_H - 70; gy += 92) {
      if (Math.random() < 0.1) continue;
      const cx = gx + rand(-18, 18), cy = gy + rand(-18, 18);
      const w = rand(52, 104), h = rand(52, 104);
      const corners = [
        [cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2],
        [cx - w / 2, cy + h / 2], [cx + w / 2, cy + h / 2], [cx, cy]
      ];
      let ok = true;
      for (const c of corners) {
        const nr = nearestRoad(c[0], c[1], 160);
        if (!nr || nr.edge < 17) { ok = false; break; }
      }
      if (!ok) continue;
      const b = {
        x: cx - w / 2, y: cy - h / 2, w, h,
        wall: pick(WALLS), roof: pick(ROOFS), tanks: [], rooms: [],
        hgt: rand(42, 120)
      };
      const n = randInt(0, 3);
      for (let k = 0; k < n; k++) b.tanks.push({ x: rand(0.16, 0.84), y: rand(0.16, 0.84), r: rand(7, 13) });
      if (Math.random() < 0.55) b.rooms.push({ x: rand(0.06, 0.5), y: rand(0.06, 0.5), w: rand(0.3, 0.44), h: rand(0.26, 0.4), c: pick(['#c2a789', '#b79b7d', '#cdb497', '#ae9276']) });
      addBuilding(b);
    }
  }
  // smaller workshops and sheds in the gaps
  for (let gx = 40; gx < WORLD_W - 40; gx += 62) {
    for (let gy = 40; gy < WORLD_H - 40; gy += 62) {
      if (Math.random() < 0.55) continue;
      const cx = gx + rand(-12, 12), cy = gy + rand(-12, 12);
      const w = rand(26, 46), h = rand(26, 46);
      const nr = nearestRoad(cx, cy, 120);
      if (!nr || nr.edge < 15) continue;
      let clash = false;
      for (const id of nearbyBuildings(cx, cy)) {
        const o = buildings[id];
        if (cx > o.x - w / 2 - 6 && cx < o.x + o.w + w / 2 + 6 && cy > o.y - h / 2 - 6 && cy < o.y + o.h + h / 2 + 6) { clash = true; break; }
      }
      if (clash) continue;
      addBuilding({ x: cx - w / 2, y: cy - h / 2, w, h, wall: pick(WALLS), roof: pick(['#b09a80', '#a89075', '#bda78c']), tanks: [], rooms: [], hgt: rand(16, 40) });
    }
  }
})();

/* ---------- props along the streets ---------- */
function addCart(x, y, angle) { solids.push({ type: 'cart', x, y, w: 11, h: 6, angle }); }
function addVan(x, y, angle) { solids.push({ type: 'van', x, y, w: 15, h: 7, angle, color: pick(['#dfe6ee', '#e8dfc8', '#cfe0d6']) }); }
function addPalm(x, y) { solids.push({ type: 'palm', x, y, w: 4, h: 4, angle: 0 }); }
function addKiosk(x, y) { solids.push({ type: 'kiosk', x, y, w: 9, h: 7, angle: 0, color: pick(['#3f8f6f', '#d9534f', '#3d6ea8']) }); }

function populate() {
  for (let i = 0; i < 120; i++) {
    const p = roadPoint(0);
    const off = rand(-p.road.w / 3, p.road.w / 3);
    const a = Math.atan2(p.road.pts[p.road.pts.length - 1].y - p.road.pts[0].y, p.road.pts[p.road.pts.length - 1].x - p.road.pts[0].x) + Math.PI / 2;
    holes.push({ x: p.x + Math.cos(a) * off, y: p.y + Math.sin(a) * off, r: rand(11, 24) });
  }
  for (let i = 0; i < 70; i++) {
    const p = roadPoint(0);
    junk.push({ x: p.x + rand(-p.road.w / 2, p.road.w / 2), y: p.y + rand(-p.road.w / 2, p.road.w / 2), r: rand(9, 18), kind: Math.random() < 0.5 ? 'trash' : 'water' });
  }
  for (let i = 0; i < 26; i++) {
    const p = roadPoint(0);
    const a = Math.atan2(p.road.pts[p.road.pts.length - 1].y - p.road.pts[0].y, p.road.pts[p.road.pts.length - 1].x - p.road.pts[0].x) + Math.PI / 2;
    bumps.push({ x: p.x, y: p.y, vertical: Math.abs(Math.sin(a)) < 0.5, hit: 0, road: p.road, ang: a });
  }
  for (let i = 0; i < 46; i++) {
    const p = shoulderPoint(0);
    if (Math.random() < 0.5) addCart(p.x, p.y, rand(0, TAU));
    else addVan(p.x, p.y, rand(0, TAU));
  }
  for (let i = 0; i < 26; i++) { const p = shoulderPoint(0); addKiosk(p.x, p.y); }
  for (let i = 0; i < 10; i++) {
    const p = shoulderPoint(0);
    solids.push({ type: 'tuktuk', x: p.x, y: p.y, w: 9, h: 6, angle: rand(0, TAU), color: pick(['#2f6fb0', '#d9534f', '#3f8f6f', '#d9a13c']) });
  }
  for (let i = 0; i < 90; i++) { const p = shoulderPoint(0); addPalm(p.x, p.y); }
}

/* ---------- sound ---------- */
const Sound = (() => {
  let ac = null, master = null, engOsc = null, engGain = null, engFilter = null, muted = false, ready = false;
  function init() {
    if (ready) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
    engGain = ac.createGain(); engGain.gain.value = 0;
    engFilter = ac.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 700;
    engOsc = ac.createOscillator(); engOsc.type = 'sawtooth'; engOsc.frequency.value = 42;
    engOsc.connect(engFilter); engFilter.connect(engGain); engGain.connect(master);
    engOsc.start();
    ready = true;
  }
  function engine(frac) {
    if (!ready) return;
    const t = ac.currentTime;
    engOsc.frequency.setTargetAtTime(38 + frac * 70, t, 0.08);
    engFilter.frequency.setTargetAtTime(420 + frac * 900, t, 0.1);
    engGain.gain.setTargetAtTime(muted ? 0 : 0.028 + frac * 0.05, t, 0.1);
  }
  function blip(freq, dur, type, vol) {
    if (!ready || muted) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.value = vol || 0.12;
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g); g.connect(master); o.start(); o.stop(ac.currentTime + dur);
  }
  return {
    init, engine,
    horn() { blip(420, 0.16, 'square', 0.14); setTimeout(() => blip(330, 0.18, 'square', 0.12), 130); },
    coin() { blip(880, 0.09, 'triangle', 0.16); setTimeout(() => blip(1320, 0.12, 'triangle', 0.14), 90); },
    crash() { blip(90, 0.22, 'sawtooth', 0.18); },
    tick() { blip(1100, 0.05, 'sine', 0.08); },
    setMuted(v) { muted = v; if (ready) engGain.gain.value = 0; }
  };
})();

/* ---------- player ---------- */
const startPoint = roadPoint(0);
function roadAngleAt(p) {
  const r = p.road || roads[0];
  const a = r.pts[0], b = r.pts[r.pts.length - 1];
  return Math.atan2(b.y - a.y, b.x - a.x);
}
const player = {
  x: startPoint.x,
  y: startPoint.y,
  angle: roadAngleAt(startPoint),
  speed: 0,
  radius: 3.6,
  hitFlash: 0,
  bumpCd: 0,
  bump: 0
};

populate();

/* ---------- dynamic actors ---------- */
const peds = [];
for (let i = 0; i < 110; i++) {
  const p = roadPoint(0);
  peds.push({
    x: p.x, y: p.y, angle: rand(0, TAU), speed: rand(32, 62),
    tx: p.x, ty: p.y, run: 0, stun: 0, phase: rand(0, TAU), color: pick(['#3b4a6b', '#6b3b3b', '#2f5d4a', '#5b4b6b', '#7a6a3b']),
    skin: pick(['#c98d63', '#a86a45', '#e0b48c', '#8a5a3b'])
  });
}

const traffic = [];
for (let i = 0; i < 150; i++) {
  const r = pick(roads);
  traffic.push({
    road: r,
    seg: randInt(0, Math.max(0, r.pts.length - 2)),
    t: Math.random(),
    dir: pick([1, -1]),
    speed: rand(70, 140),
    lane: pick([-1, 1]),
    kind: Math.random() < 0.3 ? 'van' : 'tuktuk',
    color: pick(['#d9534f', '#3f8f6f', '#3d6ea8', '#d9a13c']),
    x: r.pts[0].x, y: r.pts[0].y, angle: 0, honk: 0
  });
}

/* ---------- game state ---------- */
const game = {
  state: 'menu',
  money: 0,
  fares: 0,
  misses: 0,
  maxMisses: 3,
  mode: 'pickup',
  pickup: null,
  dest: null,
  timeLeft: 0,
  timeTotal: 0,
  lastTick: 99,
  delay: 0,
  shake: 0,
  t: 0,
  best: Number(localStorage.getItem('tuktuk_best') || 0)
};

const keys = { left: false, right: false, gas: false, brake: false };

function fmt(n) { return Math.round(n).toLocaleString('ar-EG'); }

/* ---------- UI refs ---------- */
const el = {
  money: document.getElementById('money'),
  fares: document.getElementById('fares'),
  taskline: document.getElementById('taskline'),
  timerwrap: document.getElementById('timerwrap'),
  timerfill: document.getElementById('timerfill'),
  toast: document.getElementById('toast'),
  start: document.getElementById('start'),
  paused: document.getElementById('paused'),
  over: document.getElementById('over'),
  best: document.getElementById('best'),
  overmoney: document.getElementById('overmoney'),
  overfares: document.getElementById('overfares'),
  overtext: document.getElementById('overtext'),
  street: document.getElementById('street')
};
let toastTimer = 0;
function toast(text, kind) {
  el.toast.textContent = text;
  el.toast.className = 'show ' + (kind || '');
  toastTimer = 1.7;
}
function syncHud() {
  el.money.textContent = fmt(game.money);
  el.fares.textContent = fmt(game.fares);
}
el.best.textContent = fmt(game.best);

/* ---------- fares ---------- */
function newFare() {
  const p = roadPoint(340);
  game.pickup = { x: p.x, y: p.y, bob: 0 };
  game.dest = null;
  game.mode = 'pickup';
  game.timeLeft = 0;
  game.timeTotal = 0;
  el.timerwrap.classList.remove('on');
  el.taskline.textContent = 'روح ناحية الراكب اللي رافع إيده';
}
function boardPassenger() {
  const d = rand(430, 900) + Math.min(game.fares * 40, 420);
  let p = roadPoint(0), tries = 0;
  while (dist2(p.x, p.y, player.x, player.y) < d * d * 0.55 && tries++ < 40) p = roadPoint(0);
  game.dest = { x: p.x, y: p.y };
  game.fareDist = d;
  game.mode = 'carry';
  game.pickup = null;
  game.timeTotal = clamp(9 + d / 45, 13, 48);
  game.timeLeft = game.timeTotal;
  game.lastTick = 99;
  el.timerwrap.classList.add('on');
  toast('الراكب ركب. يلا وصلّه!', 'good');
  Sound.coin();
}
function deliver() {
  const d = game.fareDist || 900;
  let fare = 8 + d / 90;
  const bonus = Math.max(0, game.timeLeft) * 1.6;
  let tip = 0;
  if (game.timeLeft > game.timeTotal * 0.4) tip = 5;
  const total = Math.round(fare + bonus + tip);
  game.money += total;
  game.fares++;
  syncHud();
  toast('تم التوصيل  +' + fmt(total) + ' ج' + (tip ? ' (بقشيش)' : ''), 'good');
  Sound.coin();
  game.mode = 'done';
  game.delay = 1.1;
  game.dest = null;
  game.pickup = null;
  el.timerwrap.classList.remove('on');
  el.taskline.textContent = 'تمام كده. مستنيين المشوار اللي بعده…';
  if (game.money > game.best) { game.best = game.money; localStorage.setItem('tuktuk_best', String(Math.round(game.best))); }
}
function missFare(reason) {
  game.misses++;
  game.mode = 'done';
  game.delay = 1.4;
  game.dest = null;
  game.pickup = null;
  el.timerwrap.classList.remove('on');
  toast(reason, 'bad');
  Sound.crash();
  if (game.misses >= game.maxMisses) {
    setTimeout(() => endShift(), 900);
  } else {
    el.taskline.textContent = 'فاضل لك ' + fmt(game.maxMisses - game.misses) + ' مشوار قبل ما تقفل';
  }
}
function endShift() {
  game.state = 'over';
  el.overmoney.textContent = fmt(game.money);
  el.overfares.textContent = fmt(game.fares);
  el.overtext.textContent = game.fares > 0
    ? 'قفلت الشغل بعد ' + fmt(game.fares) + ' مشوار. فلوسك في جيبك.'
    : 'الركاب زهقوا منك. جرّب تاني وابقى أسرع.';
  el.over.classList.remove('hidden');
}
function resetGame() {
  game.money = 0; game.fares = 0; game.misses = 0; game.state = 'play';
  const sp = nearestRoadPoint(CORE.x, CORE.y);
  player.x = sp.x; player.y = sp.y;
  player.angle = roadAngleAt(sp); player.speed = 0;
  cam3.init = false;
  syncHud();
  newFare();
  el.start.classList.add('hidden');
  el.over.classList.add('hidden');
  el.paused.classList.add('hidden');
}

/* ---------- collisions ---------- */
function pushOutRect(r, rad) {
  const cx = clamp(player.x, r.x, r.x + r.w);
  const cy = clamp(player.y, r.y, r.y + r.h);
  let dx = player.x - cx, dy = player.y - cy;
  let d2 = dx * dx + dy * dy;
  if (d2 > rad * rad) return false;
  if (d2 > 0.0001) {
    const d = Math.sqrt(d2);
    player.x = cx + (dx / d) * rad;
    player.y = cy + (dy / d) * rad;
  } else {
    // center inside the rect: push out through the nearest side
    const left = player.x - r.x, right = r.x + r.w - player.x;
    const top = player.y - r.y, bottom = r.y + r.h - player.y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) player.x = r.x - rad;
    else if (m === right) player.x = r.x + r.w + rad;
    else if (m === top) player.y = r.y - rad;
    else player.y = r.y + r.h + rad;
  }
  return true;
}

function bumpBack(power) {
  if (player.bumpCd > 0) return;
  player.bumpCd = 0.28;
  const before = Math.abs(player.speed);
  player.speed = Math.sign(player.speed) * Math.min(Math.abs(player.speed) * 0.45, 10);
  player.hitFlash = 0.2;
  if (before > 55) Sound.crash();
}

function updatePlayer(dt) {
  const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const sp = Math.abs(player.speed);
  player.angle += turn * Math.min(1, sp / 55) * 1.9 * dt * (player.speed < 0 ? -1 : 1);

  if (keys.gas) player.speed += 105 * dt;
  else if (keys.brake) player.speed -= 210 * dt;
  else {
    const drop = Math.min(Math.abs(player.speed), 62 * dt);
    player.speed -= Math.sign(player.speed) * drop;
  }
  player.speed = clamp(player.speed, -45, 165);

  player.x += Math.cos(player.angle) * player.speed * dt;
  player.y += Math.sin(player.angle) * player.speed * dt;

  // stay inside the downtown shift area
  if (CORE) {
    const ddx = player.x - CORE.x, ddy = player.y - CORE.y;
    const dd = Math.hypot(ddx, ddy);
    if (dd > CORE.r) {
      const f = dd - CORE.r;
      player.x -= (ddx / dd) * f;
      player.y -= (ddy / dd) * f;
      player.speed *= 0.86;
    }
  }

  // world edges
  if (player.x < 14) { player.x = 14; player.speed *= -0.2; }
  if (player.x > WORLD_W - 14) { player.x = WORLD_W - 14; player.speed *= -0.2; }
  if (player.y < 14) { player.y = 14; player.speed *= -0.2; }
  if (player.y > WORLD_H - 14) { player.y = WORLD_H - 14; player.speed *= -0.2; }

  // off the tarmac you slow down; buildings stop you
  const nearRoad = nearestRoad(player.x, player.y, 160);
  if (!nearRoad || nearRoad.edge > 4) {
    // off the tarmac: slow down and swing back towards the street
    player.speed *= 0.94;
    if (nearRoad) {
      const want = Math.atan2(nearRoad.cy - player.y, nearRoad.cx - player.x);
      let dd = want - player.angle;
      while (dd > Math.PI) dd -= TAU;
      while (dd < -Math.PI) dd += TAU;
      if (Math.abs(player.speed) > 3) player.angle += dd * 1.7 * dt;
      if (Math.abs(player.speed) > 55) player.speed *= 0.985;
    }
  }
  for (const id of nearbyBuildings(player.x, player.y)) {
    const b = buildings[id];
    if (pushOutRect({ x: b.x, y: b.y, w: b.w, h: b.h }, player.radius)) bumpBack(8);
  }

  // static props
  for (const s of solids) {
    const swap = Math.abs(Math.sin(s.angle || 0)) > 0.7;
    const w = swap ? s.h : s.w, h = swap ? s.w : s.h;
    const r = { x: s.x - w / 2, y: s.y - h / 2, w, h };
    if (pushOutRect(r, player.radius + 0.6)) bumpBack(7);
  }

  // potholes and junk
  for (const hp of holes) {
    if (dist2(player.x, player.y, hp.x, hp.y) < (hp.r + 8) * (hp.r + 8)) {
      player.speed *= 0.994;
      player.bump = 0.2;
    }
  }
  for (const j of junk) {
    if (dist2(player.x, player.y, j.x, j.y) < (j.r + 8) * (j.r + 8)) player.speed *= 0.994;
  }
  // speed bumps
  for (const bp of bumps) {
    if (bp.hit > 0) { bp.hit -= dt; continue; }
    const near = bp.vertical
      ? Math.abs(player.y - bp.y) < 16 && Math.abs(player.x - bp.x) < 62
      : Math.abs(player.x - bp.x) < 16 && Math.abs(player.y - bp.y) < 62;
    if (near && Math.abs(player.speed) > 70) {
      bp.hit = 0.7;
      player.speed *= 0.86;
      player.bump = 0.2;
    }
  }

  if (player.hitFlash > 0) player.hitFlash -= dt;
  if (player.bumpCd > 0) player.bumpCd -= dt;
  if (player.bump > 0) player.bump -= dt;
}

/* ---------- people ---------- */
function updatePeds(dt) {
  for (const p of peds) {
    if (p.stun > 0) { p.stun -= dt; continue; }
    const dx = p.tx - p.x, dy = p.ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 12) {
      const q = roadPoint(0);
      p.tx = q.x; p.ty = q.y;
    } else if (game.state === 'play' && dist2(p.x, p.y, player.x, player.y) < 190 * 190) {
      // people step across the street right in front of him
      const nr = nearestRoad(p.x, p.y, 60);
      if (nr && nr.edge < 12 && Math.random() < 0.06) {
        const sg = nr.seg;
        const ang = Math.atan2(sg.y2 - sg.y1, sg.x2 - sg.x1);
        const side = Math.random() < 0.5 ? 1 : -1;
        const dd = 20 + Math.random() * 16;
        p.tx = p.x + Math.cos(ang + Math.PI / 2) * dd * side;
        p.ty = p.y + Math.sin(ang + Math.PI / 2) * dd * side;
        p.run = 2.4;
      }
      const sp2 = (p.run > 0 ? 128 : p.speed);
      if (p.run > 0) p.run -= dt;
      p.x += (dx / d) * sp2 * dt;
      p.y += (dy / d) * sp2 * dt;
      p.angle = Math.atan2(dy, dx);
      p.phase += dt * (p.run > 0 ? 16 : 7);
    } else {
      const sp = (p.run > 0 ? 128 : p.speed);
      if (p.run > 0) p.run -= dt;
      p.x += (dx / d) * sp * dt;
      p.y += (dy / d) * sp * dt;
      p.angle = Math.atan2(dy, dx);
      p.phase += dt * (p.run > 0 ? 16 : 7);
    }
    p.x = clamp(p.x, 10, WORLD_W - 10);
    p.y = clamp(p.y, 10, WORLD_H - 10);

    // bumped by the tuk-tuk
    if (game.state === 'play' && Math.abs(player.speed) > 55 && dist2(p.x, p.y, player.x, player.y) < 26 * 26) {
      p.stun = 1.3; p.run = 1.6;
      const a = Math.atan2(p.y - player.y, p.x - player.x);
      p.tx = p.x + Math.cos(a) * 180; p.ty = p.y + Math.sin(a) * 180;
      player.speed *= 0.82;
      if (game.mode === 'carry') game.timeLeft = Math.max(0.4, game.timeLeft - 2);
      toast('خد بالك من الناس!', 'bad');
    }
  }
}

/* ---------- traffic ---------- */
function updateTraffic(dt) {
  for (const c of traffic) {
    const r = c.road;
    const nSeg = r.pts.length - 1;
    let a = r.pts[c.seg], b = r.pts[c.seg + 1];
    let L = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    c.t += (c.dir * c.speed * dt) / L;
    while (c.t > 1) {
      c.t -= 1;
      c.seg += 1;
      if (c.seg >= nSeg) { c.seg = nSeg - 1; c.dir = -1; c.t = 1 - c.t; break; }
    }
    while (c.t < 0) {
      c.t += 1;
      c.seg -= 1;
      if (c.seg < 0) { c.seg = 0; c.dir = 1; c.t = -c.t; break; }
    }
    a = r.pts[c.seg]; b = r.pts[c.seg + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const L2 = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / L2, ny = dx / L2;
    const off = c.lane * r.w * 0.22;
    c.x = a.x + dx * c.t + nx * off;
    c.y = a.y + dy * c.t + ny * off;
    c.angle = Math.atan2(dy, dx) + (c.dir < 0 ? Math.PI : 0);
    if (c.honk > 0) c.honk -= dt;

    if (game.state === 'play' && dist2(c.x, c.y, player.x, player.y) < 34 * 34) {
      const ang = Math.atan2(player.y - c.y, player.x - c.x);
      player.x += Math.cos(ang) * 3;
      player.y += Math.sin(ang) * 3;
      if (Math.abs(player.speed) > 90) bumpBack(9);
      player.speed *= 0.55;
      if (c.honk <= 0) c.honk = 3;
    }
  }
}

/* ---------- main update ---------- */
function update(dt) {
  game.t += dt;
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) el.toast.className = ''; }
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 26);

  updatePeds(dt);
  updateTraffic(dt);

  if (game.state !== 'play') return;
  updatePlayer(dt);

  if (game.mode === 'pickup' && game.pickup) {
    if (dist2(player.x, player.y, game.pickup.x, game.pickup.y) < 50 * 50) boardPassenger();
  } else if (game.mode === 'carry' && game.dest) {
    game.timeLeft -= dt;
    const frac = clamp(game.timeLeft / game.timeTotal, 0, 1);
    el.timerfill.style.width = (frac * 100).toFixed(1) + '%';
    el.timerfill.className = frac < 0.22 ? 'bad' : frac < 0.5 ? 'warn' : '';
    const secs = Math.ceil(game.timeLeft);
    el.taskline.textContent = 'وصّل الراكب  •  ' + fmt(Math.max(0, secs)) + ' ثانية';
    if (secs <= 5 && secs !== game.lastTick && secs > 0) { game.lastTick = secs; Sound.tick(); }
    if (game.timeLeft <= 0) missFare('الراكب زهق ونزل. المشوار ضاع');
    else if (dist2(player.x, player.y, game.dest.x, game.dest.y) < 54 * 54) deliver();
  } else if (game.mode === 'done') {
    game.delay -= dt;
    if (game.delay <= 0 && game.state === 'play') newFare();
  }
}

/* ---------- camera ---------- */
const cam = { x: player.x, y: player.y, zoom: 1 };
function updateCamera(dt) {
  const ahead = Math.min(Math.abs(player.speed) * 0.32, 95);
  const tx = player.x + Math.cos(player.angle) * ahead;
  const ty = player.y + Math.sin(player.angle) * ahead;
  const k = 1 - Math.pow(0.0015, dt);
  cam.x = lerp(cam.x, tx, k);
  cam.y = lerp(cam.y, ty, k);
  cam.zoom = clamp(Math.min(W, H) / 330, 1.0, 1.7);
}

/* ---------- drawing ---------- */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTuktuk(x, y, angle, body, roof) {
  ctx.save();
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.beginPath(); ctx.ellipse(2, 4, 26, 17, angle, 0, TAU); ctx.fill();
  ctx.rotate(angle);
  // rear wheels
  ctx.fillStyle = '#1b1b20';
  ctx.beginPath(); ctx.ellipse(-14, -12, 7, 5, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-14, 12, 7, 5, 0, 0, TAU); ctx.fill();
  // front wheel
  ctx.beginPath(); ctx.ellipse(17, 0, 5, 4, 0, 0, TAU); ctx.fill();
  // body
  ctx.fillStyle = body;
  roundRect(-23, -13, 44, 26, 8); ctx.fill();
  // roof canopy
  ctx.fillStyle = roof;
  roundRect(-20, -11, 26, 22, 7); ctx.fill();
  // windscreen
  ctx.fillStyle = 'rgba(190,225,235,.85)';
  roundRect(4, -10, 9, 20, 4); ctx.fill();
  // driver
  ctx.fillStyle = '#3a2b22';
  ctx.beginPath(); ctx.arc(-6, 0, 5.2, 0, TAU); ctx.fill();
  // decoration stripe
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.fillRect(-22, -3, 44, 2);
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.6;
  roundRect(-23, -13, 44, 26, 8); ctx.stroke();
  ctx.restore();
}

function drawVan(x, y, angle, color) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = 'rgba(0,0,0,.26)';
  ctx.beginPath(); ctx.ellipse(2, 4, 38, 20, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = color;
  roundRect(-36, -18, 72, 36, 7); ctx.fill();
  ctx.fillStyle = 'rgba(90,120,150,.85)';
  roundRect(10, -14, 22, 28, 3); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.fillRect(-6, -17, 12, 34);
  ctx.fillStyle = '#1b1b20';
  ctx.beginPath(); ctx.ellipse(-24, -18, 8, 4, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-24, 18, 8, 4, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(22, -18, 8, 4, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(22, 18, 8, 4, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawCart(x, y, angle) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(2, 3, 28, 16, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8a6238';
  roundRect(-24, -13, 48, 26, 3); ctx.fill();
  ctx.fillStyle = '#c9a24a';
  roundRect(-20, -10, 40, 20, 3); ctx.fill();
  ctx.fillStyle = '#6b4a28';
  ctx.beginPath(); ctx.arc(-10, -16, 8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-10, 16, 8, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3d2c18'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(-10, -16, 8, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.arc(-10, 16, 8, 0, TAU); ctx.stroke();
  ctx.restore();
}

function drawKiosk(x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(2, 3, 26, 19, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = color;
  roundRect(-22, -17, 44, 34, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  for (let i = 0; i < 5; i++) ctx.fillRect(-20 + i * 8.4, -17, 4, 8);
  ctx.fillStyle = 'rgba(20,16,24,.4)';
  ctx.fillRect(-16, 0, 32, 12);
  ctx.restore();
}

function drawPalm(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.beginPath(); ctx.ellipse(3, 4, 16, 12, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#4b7a3a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.cos(a) * 10, Math.sin(a) * 10, Math.cos(a) * 19, Math.sin(a) * 19);
    ctx.stroke();
  }
  ctx.fillStyle = '#6b4a28';
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawPed(p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(1, 3, 8, 5, 0, 0, TAU); ctx.fill();
  const bob = Math.sin(p.phase) * 1.6;
  ctx.fillStyle = p.color;
  ctx.beginPath(); ctx.ellipse(0, bob, 6, 8, p.angle + Math.PI / 2, 0, TAU); ctx.fill();
  ctx.fillStyle = p.skin;
  ctx.beginPath(); ctx.arc(0, bob - 7, 4.4, 0, TAU); ctx.fill();
  ctx.restore();
}

/* ---------- compose world ---------- */
const CAM_OFFSET_Y = 26;
function visible(x, y, view, pad) {
  return x > view.x - pad && x < view.x + view.w + pad && y > view.y - pad && y < view.y + view.h + pad;
}

function drawPickupMarker(p) {
  const t = game.t;
  const pulse = 1 + Math.sin(t * 4) * 0.12;
  ctx.strokeStyle = 'rgba(255,212,121,.85)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(p.x, p.y, 34 * pulse, 0, TAU); ctx.stroke();
  ctx.fillStyle = 'rgba(255,212,121,.16)';
  ctx.beginPath(); ctx.arc(p.x, p.y, 34 * pulse, 0, TAU); ctx.fill();
  // the waiting passenger
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ctx.beginPath(); ctx.ellipse(1, 4, 10, 6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath(); ctx.ellipse(0, 0, 7, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c98d63';
  ctx.beginPath(); ctx.arc(0, -10, 5, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(5, -2); ctx.lineTo(11, -12); ctx.stroke();
  // bubble
  ctx.fillStyle = '#ffd479';
  ctx.beginPath(); ctx.arc(0, -30 + Math.sin(t * 3) * 2, 11, 0, TAU); ctx.fill();
  ctx.fillStyle = '#241505';
  ctx.font = '900 15px Cairo, Tahoma, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, -29 + Math.sin(t * 3) * 2);
  ctx.restore();
}

function drawDestMarker(d) {
  const t = game.t;
  const pulse = 1 + Math.sin(t * 4) * 0.1;
  ctx.strokeStyle = 'rgba(126,224,168,.9)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(d.x, d.y, 36 * pulse, 0, TAU); ctx.stroke();
  ctx.fillStyle = 'rgba(126,224,168,.16)';
  ctx.beginPath(); ctx.arc(d.x, d.y, 36 * pulse, 0, TAU); ctx.fill();
  // pin
  ctx.fillStyle = '#7ee0a8';
  ctx.beginPath();
  ctx.moveTo(d.x, d.y + 6);
  ctx.lineTo(d.x - 9, d.y - 12);
  ctx.arc(d.x, d.y - 16, 10, Math.PI * 0.15, Math.PI * 0.85, true);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#12301f';
  ctx.beginPath(); ctx.arc(d.x, d.y - 16, 4, 0, TAU); ctx.fill();
}

/* ---------- off-screen arrows ---------- */
function drawArrow(target, color, label) {
  if (!target) return;
  const z = cam.zoom;
  let sx = (target.x - cam.x) * z + W / 2;
  let sy = (target.y - cam.y) * z + H / 2 + CAM_OFFSET_Y;
  const m = 54;
  const inside = sx > m && sx < W - m && sy > m + 60 && sy < H - m;
  if (inside) return;
  const cx = W / 2, cy = H / 2 + CAM_OFFSET_Y;
  let dx = sx - cx, dy = sy - cy;
  const ang = Math.atan2(dy, dx);
  const rx = (W / 2 - m), ry = (H / 2 - m);
  const k = Math.min(Math.abs(rx / (Math.cos(ang) || 0.001)), Math.abs(ry / (Math.sin(ang) || 0.001)));
  const px = cx + Math.cos(ang) * k;
  const py = cy + Math.sin(ang) * k;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(16, 0); ctx.lineTo(-10, 10); ctx.lineTo(-10, -10); ctx.closePath();
  ctx.fill();
  ctx.restore();
  const d = Math.round(Math.sqrt(dist2(target.x, target.y, player.x, player.y)) / 10);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  const tw = 62, th = 22;
  roundRect(px - tw / 2, py + 14, tw, th, 8); ctx.fill();
  ctx.fillStyle = color;
  ctx.font = '700 12px Cairo, Tahoma, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(fmt(d) + ' متر', px, py + 25);
}

/* ---------- render ---------- */
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = '#2b2a33';
  ctx.fillRect(0, 0, W, H);

  const sh = game.shake;
  const ox = sh ? rand(-sh, sh) : 0, oy = sh ? rand(-sh, sh) : 0;

  ctx.save();
  ctx.translate(W / 2 + ox, H / 2 + CAM_OFFSET_Y + oy);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawWorld();
  ctx.restore();

  drawArrow(game.pickup, '#ffd479');
  drawArrow(game.dest, '#7ee0a8');
}

/* ---------- 3D street view ---------- */
const cam3 = { x: 0, y: 0, z: 20, yaw: 0, focal: 600, horizon: 0, init: false };
let lastDt = 0.016;

function insideBuilding(x, y) {
  for (const id of nearbyBuildings(x, y)) {
    const b = buildings[id];
    if (x > b.x - 3 && x < b.x + b.w + 3 && y > b.y - 3 && y < b.y + b.h + 3) return true;
  }
  return false;
}

function setupCam() {
  const height = 26;
  const want = 38;
  let back = want;
  // pull the camera in until the whole player->camera line is clear of buildings
  const side = 8;
  for (let k = 1; k >= 0.12; k -= 0.06) {
    let clear = true;
    for (let t = 0.12; t <= 1.001; t += 0.08) {
      const bx = player.x - Math.cos(player.angle) * want * k * t;
      const by = player.y - Math.sin(player.angle) * want * k * t;
      const nx = -Math.sin(player.angle), ny = Math.cos(player.angle);
      if (insideBuilding(bx, by) || insideBuilding(bx + nx * side, by + ny * side) || insideBuilding(bx - nx * side, by - ny * side)) { clear = false; break; }
    }
    if (clear) { back = want * k; break; }
    back = want * 0.12;
  }
  const squeeze = 1 - back / want;
  const tx = player.x - Math.cos(player.angle) * back;
  const ty = player.y - Math.sin(player.angle) * back;
  if (!cam3.init) { cam3.x = tx; cam3.y = ty; cam3.yaw = player.angle; cam3.init = true; }
  const k2 = 1 - Math.pow(0.0000015, lastDt);
  cam3.x += (tx - cam3.x) * k2;
  cam3.y += (ty - cam3.y) * k2;
  // never let the camera sit inside a wall
  for (let g = 0; g < 6 && insideBuilding(cam3.x, cam3.y); g++) {
    cam3.x += (player.x - cam3.x) * 0.3;
    cam3.y += (player.y - cam3.y) * 0.3;
  }
  let dy = player.angle - cam3.yaw;
  while (dy > Math.PI) dy -= TAU;
  while (dy < -Math.PI) dy += TAU;
  cam3.yaw += dy * k2;
  cam3.z = height + squeeze * 46;
  cam3.focal = W * 1.05;
  cam3.horizon = H * (0.46 + squeeze * 0.16);
}

function proj(wx, wy, wz) {
  const dx = wx - cam3.x, dy = wy - cam3.y;
  const f = dx * Math.cos(cam3.yaw) + dy * Math.sin(cam3.yaw);
  if (f < 3) return null;
  const r = -dx * Math.sin(cam3.yaw) + dy * Math.cos(cam3.yaw);
  const k = cam3.focal / f;
  return { x: W / 2 + r * k, y: cam3.horizon - ((wz || 0) - cam3.z) * k, k, f };
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f) | 0;
  const g = Math.min(255, ((n >> 8) & 255) * f) | 0;
  const b = Math.min(255, (n & 255) * f) | 0;
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, cam3.horizon + 40);
  g.addColorStop(0, '#1b1e33');
  g.addColorStop(0.55, '#4a3a52');
  g.addColorStop(0.82, '#b9713f');
  g.addColorStop(1, '#e8a45c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, cam3.horizon + 2);
  const sx = W * 0.72, sy = cam3.horizon - H * 0.02;
  const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.34);
  rg.addColorStop(0, 'rgba(255,214,150,.75)');
  rg.addColorStop(0.4, 'rgba(255,160,90,.28)');
  rg.addColorStop(1, 'rgba(255,140,80,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, cam3.horizon + 2);
  ctx.fillStyle = '#655d52';
  ctx.fillRect(0, cam3.horizon, W, H - cam3.horizon);
}

function viewF(x, y) {
  return (x - cam3.x) * Math.cos(cam3.yaw) + (y - cam3.y) * Math.sin(cam3.yaw);
}
function clipSegNear(a, b) {
  const NEAR = 5;
  let fa = viewF(a.x, a.y), fb = viewF(b.x, b.y);
  if (fa < NEAR && fb < NEAR) return null;
  if (fa < NEAR) { const t = (NEAR - fa) / (fb - fa); a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
  else if (fb < NEAR) { const t = (NEAR - fb) / (fa - fb); b = { x: b.x + (a.x - b.x) * t, y: b.y + (a.y - b.y) * t }; }
  return [a, b];
}

function drawGround3D() {
  const R = 620;
  for (let pass = 0; pass < 2; pass++)
  for (const r of roads) {
    if (r.maxx < cam3.x - R || r.minx > cam3.x + R || r.maxy < cam3.y - R || r.miny > cam3.y + R) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      let a = r.pts[i], b = r.pts[i + 1];
      if (Math.hypot(a.x - cam3.x, a.y - cam3.y) > R && Math.hypot(b.x - cam3.x, b.y - cam3.y) > R) continue;
      // near-clip so the tarmac right under the camera still draws
      const cl = clipSegNear(a, b);
      if (!cl) continue;
      a = cl[0]; b = cl[1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L = Math.max(0.001, Math.hypot(dx, dy));
      const ux = -dy / L, uy = dx / L;
      const hw = r.w / 2;
      const p1 = proj(a.x + ux * hw, a.y + uy * hw, 0), p2 = proj(b.x + ux * hw, b.y + uy * hw, 0);
      const p3 = proj(b.x - ux * hw, b.y - uy * hw, 0), p4 = proj(a.x - ux * hw, a.y - uy * hw, 0);
      if (!p1 || !p2 || !p3 || !p4) continue;
      const d = Math.min(p1.f, p2.f);
      const fogf = clamp(1 - (d - 200) / 520, 0.45, 1);
      // sidewalk band
      const sw = hw + 4;
      const s1 = proj(a.x + ux * sw, a.y + uy * sw, 0), s2 = proj(b.x + ux * sw, b.y + uy * sw, 0);
      const s3 = proj(b.x - ux * sw, b.y - uy * sw, 0), s4 = proj(a.x - ux * sw, a.y - uy * sw, 0);
      if (pass === 0) {
        if (s1 && s2 && s3 && s4) {
          ctx.fillStyle = shade('#9c8f74', fogf);
          ctx.beginPath();
          ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.lineTo(s3.x, s3.y); ctx.lineTo(s4.x, s4.y);
          ctx.closePath(); ctx.fill();
        }
        continue;
      }
      ctx.fillStyle = shade('#3a3941', fogf);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
      ctx.closePath(); ctx.fill();
      // centre dashes on the bigger streets
      if (r.w > 12 && d < 420) {
        const m1 = proj(a.x, a.y, 0), m2 = proj(b.x, b.y, 0);
        if (m1 && m2) {
          ctx.strokeStyle = shade('#cfc7a8', fogf * 0.55);
          ctx.lineWidth = Math.max(1, 1.6 * m1.k * 0.02);
          ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.stroke();
        }
      }
    }
  }
}

function drawBuilding3D(b) {
  const x0 = b.x, x1 = b.x + b.w, y0 = b.y, y1 = b.y + b.h;
  const hgt = b.hgt || 60;
  const base = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pb = [], pt = [];
  for (const q of base) {
    const g = proj(q[0], q[1], 0), t = proj(q[0], q[1], hgt);
    if (!g || !t) return;
    pb.push(g); pt.push(t);
  }
  const dist = Math.hypot((x0 + x1) / 2 - cam3.x, (y0 + y1) / 2 - cam3.y);
  const fogf = clamp(1 - (dist - 220) / 620, 0.5, 1);
  const lightA = cam3.yaw + 2.2;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const ex = base[j][0] - base[i][0], ey = base[j][1] - base[i][1];
    const nx = ey, ny = -ex;
    const mx = (base[i][0] + base[j][0]) / 2, my = (base[i][1] + base[j][1]) / 2;
    if (nx * (cam3.x - mx) + ny * (cam3.y - my) <= 0) continue;
    const nl = Math.max(0.001, Math.hypot(nx, ny));
    const lit = 0.72 + 0.32 * Math.max(0, (nx / nl) * Math.cos(lightA) + (ny / nl) * Math.sin(lightA));
    ctx.fillStyle = shade(b.wall, lit * fogf);
    ctx.beginPath();
    ctx.moveTo(pb[i].x, pb[i].y);
    ctx.lineTo(pb[j].x, pb[j].y);
    ctx.lineTo(pt[j].x, pt[j].y);
    ctx.lineTo(pt[i].x, pt[i].y);
    ctx.closePath(); ctx.fill();

    if (dist < 380) {
      const bx = pb[j].x - pb[i].x, by = pb[j].y - pb[i].y;
      const wx = pt[i].x - pb[i].x, wy = pt[i].y - pb[i].y;
      for (let u = 0.1; u < 0.9; u += 0.18) {
        for (let v = 0.30; v < 0.82; v += 0.22) {
          const ax = pb[i].x + bx * u + wx * v;
          const ay = pb[i].y + by * u + wy * v;
          ctx.fillStyle = ((Math.round(u * 10) + Math.round(v * 10)) % 3 === 0) ? 'rgba(255,206,130,.55)' : 'rgba(26,30,44,.45)';
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax + bx * 0.08, ay + by * 0.08);
          ctx.lineTo(ax + bx * 0.08 + wx * 0.1, ay + by * 0.08 + wy * 0.1);
          ctx.lineTo(ax + wx * 0.1, ay + wy * 0.1);
          ctx.closePath(); ctx.fill();
        }
      }
      // ground-floor shops, awnings and balconies
      const at = (u, v) => ({ x: pb[i].x + bx * u + wx * v, y: pb[i].y + by * u + wy * v });
      const quad = (u0, v0, u1, v1, fill) => {
        const a1 = at(u0, v0), a2 = at(u1, v0), a3 = at(u1, v1), a4 = at(u0, v1);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.lineTo(a3.x, a3.y); ctx.lineTo(a4.x, a4.y);
        ctx.closePath(); ctx.fill();
      };
      const sid = Math.abs((b.x * 7 + b.y * 13) | 0);
      const shopCols = ['#2f5f4a', '#7a3f3a', '#3c4f7a', '#8a6a33', '#4a4a52', '#5c3f5e'];
      quad(0.03, 0.01, 0.97, 0.19, shopCols[sid % shopCols.length]);
      quad(0.06, 0.04, 0.29, 0.18, 'rgba(10,12,18,.74)');
      quad(0.36, 0.04, 0.63, 0.18, 'rgba(10,12,18,.52)');
      quad(0.70, 0.04, 0.94, 0.18, 'rgba(10,12,18,.66)');
      quad(0.03, 0.19, 0.97, 0.235, sid % 2 ? '#c9603f' : '#2f6f8f');
      quad(0.03, 0.235, 0.97, 0.255, 'rgba(0,0,0,.28)');
      for (let vv = 0.36; vv < 0.82; vv += 0.22) {
        quad(0.06, vv, 0.94, vv + 0.024, 'rgba(0,0,0,.32)');
        quad(0.06, vv + 0.024, 0.94, vv + 0.036, 'rgba(255,255,255,.10)');
      }
    }
  }
  ctx.fillStyle = shade(b.roof, 1.0 * fogf);
  ctx.beginPath();
  ctx.moveTo(pt[0].x, pt[0].y); ctx.lineTo(pt[1].x, pt[1].y);
  ctx.lineTo(pt[2].x, pt[2].y); ctx.lineTo(pt[3].x, pt[3].y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; ctx.stroke();
}

function drawCity3D() {
  const R = 640;
  const seen = new Set();
  const list = [];
  const cx0 = Math.floor((cam3.x - R) / B_CELL), cx1 = Math.floor((cam3.x + R) / B_CELL);
  const cy0 = Math.floor((cam3.y - R) / B_CELL), cy1 = Math.floor((cam3.y + R) / B_CELL);
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cy = cy0; cy <= cy1; cy++) {
      const arr = bGrid.get(cx + ',' + cy);
      if (!arr) continue;
      for (const id of arr) {
        if (seen.has(id)) continue;
        seen.add(id);
        const b = buildings[id];
        const d = Math.hypot(b.x + b.w / 2 - cam3.x, b.y + b.h / 2 - cam3.y);
        if (d > R || d < 14) continue;
        list.push({ b, d });
      }
    }
  }
  list.sort((a, b) => b.d - a.d);
  for (const it of list) drawBuilding3D(it.b);
}

function drawActor3D(x, y, hgt, w, color, kind) {
  const p = proj(x, y, 0);
  if (!p || p.f > 620 || p.f < 22) return;
  const h = hgt * p.k;
  const wpx = w * p.k;
  if (h < 1.5) return;
  const fogf = clamp(1 - (p.f - 200) / 520, 0.45, 1);
  ctx.fillStyle = shade(color, fogf);
  if (kind === 'ped') {
    ctx.fillRect(p.x - wpx / 2, p.y - h, wpx, h);
    ctx.beginPath();
    ctx.arc(p.x, p.y - h - wpx * 0.5, wpx * 0.55, 0, TAU);
    ctx.fill();
  } else {
    const topW = wpx * 0.7;
    ctx.fillStyle = shade(color, fogf);
    ctx.beginPath();
    ctx.moveTo(p.x - wpx / 2, p.y);
    ctx.lineTo(p.x + wpx / 2, p.y);
    ctx.lineTo(p.x + topW / 2, p.y - h);
    ctx.lineTo(p.x - topW / 2, p.y - h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade('#20242e', fogf);
    ctx.fillRect(p.x - topW / 2, p.y - h, topW, Math.max(1, h * 0.16));
    ctx.fillStyle = 'rgba(255,220,150,.35)';
    ctx.fillRect(p.x - topW / 2, p.y - h * 0.55, topW, Math.max(1, h * 0.1));
  }
}

function drawActors3D() {
  const items = [];
  for (const p of peds) {
    const d = Math.hypot(p.x - cam3.x, p.y - cam3.y);
    if (d < 600) items.push({ d, kind: 'ped', x: p.x, y: p.y, h: 3.6, w: 1.6, c: p.color });
  }
  for (const c of traffic) {
    const d = Math.hypot(c.x - cam3.x, c.y - cam3.y);
    if (d < 600) items.push({ d, kind: 'car', x: c.x, y: c.y, h: 5.5, w: 10, c: c.color });
  }
  for (const s of solids) {
    if (s.type === 'palm') continue;
    const d = Math.hypot(s.x - cam3.x, s.y - cam3.y);
    if (d < 320) items.push({ d, kind: 'car', x: s.x, y: s.y, h: s.type === 'van' ? 6 : 4, w: s.w, c: s.color || '#b98a4a' });
  }
  items.sort((a, b) => b.d - a.d);
  for (const it of items) drawActor3D(it.x, it.y, it.h, it.w, it.c, it.kind);
}

function drawMarker3D(target, color) {
  if (!target) return;
  const p = proj(target.x, target.y, 0);
  if (!p) return;
  const h = 26 * p.k;
  const bob = Math.sin(game.t * 3) * 0.1;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, 3 * p.k * 0.03);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 12 * p.k, 5 * p.k, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - h * (0.55 + bob));
  ctx.lineTo(p.x, p.y - h * 0.15);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.x, p.y - h * 0.62, Math.max(4, 7 * p.k * 0.06), 0, TAU);
  ctx.fill();
}

function drawPlayerSprite() {
  const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const w = Math.min(W * 0.26, 124), h = w * 0.95;
  const x = W / 2, y = H - 148;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn * 0.05);
  // ground shadow
  ctx.fillStyle = 'rgba(0,0,0,.40)';
  ctx.beginPath(); ctx.ellipse(0, 2, w * 0.50, h * 0.09, 0, 0, TAU); ctx.fill();
  // rear wheels
  ctx.fillStyle = '#141419';
  roundRect(-w * 0.50, -h * 0.30, w * 0.16, h * 0.30, 5); ctx.fill();
  roundRect(w * 0.34, -h * 0.30, w * 0.16, h * 0.30, 5); ctx.fill();
  // lower body (blue)
  const bg = ctx.createLinearGradient(0, -h * 0.95, 0, 0);
  bg.addColorStop(0, '#4a92d6');
  bg.addColorStop(1, '#1f4f83');
  ctx.fillStyle = bg;
  roundRect(-w * 0.42, -h * 0.86, w * 0.84, h * 0.86, h * 0.08); ctx.fill();
  // yellow canopy sides + roof
  ctx.fillStyle = '#efbe45';
  roundRect(-w * 0.46, -h * 1.08, w * 0.92, h * 0.30, h * 0.10); ctx.fill();
  roundRect(-w * 0.46, -h * 0.92, w * 0.10, h * 0.60, 4); ctx.fill();
  roundRect(w * 0.36, -h * 0.92, w * 0.10, h * 0.60, 4); ctx.fill();
  // roof lip shadow
  ctx.fillStyle = 'rgba(0,0,0,.20)';
  roundRect(-w * 0.46, -h * 0.82, w * 0.92, h * 0.05, 2); ctx.fill();
  // rear canvas opening
  ctx.fillStyle = 'rgba(20,24,32,.88)';
  roundRect(-w * 0.33, -h * 0.78, w * 0.66, h * 0.50, h * 0.05); ctx.fill();
  // passenger silhouette inside
  ctx.fillStyle = 'rgba(210,205,190,.28)';
  ctx.beginPath(); ctx.arc(w * 0.02, -h * 0.60, w * 0.09, 0, TAU); ctx.fill();
  roundRect(-w * 0.10, -h * 0.53, w * 0.24, h * 0.18, 5); ctx.fill();
  // rolled-up curtain along the top of the opening
  ctx.fillStyle = 'rgba(228,222,205,.40)';
  roundRect(-w * 0.31, -h * 0.77, w * 0.62, h * 0.09, 3); ctx.fill();
  // tail lights
  ctx.fillStyle = '#ff5a4a';
  roundRect(-w * 0.38, -h * 0.34, w * 0.09, h * 0.07, 2); ctx.fill();
  roundRect(w * 0.29, -h * 0.34, w * 0.09, h * 0.07, 2); ctx.fill();
  // plate + bumper
  ctx.fillStyle = '#e8e4d6';
  roundRect(-w * 0.14, -h * 0.22, w * 0.28, h * 0.07, 2); ctx.fill();
  ctx.fillStyle = '#1d1d24';
  roundRect(-w * 0.44, -h * 0.12, w * 0.88, h * 0.09, 3); ctx.fill();
  // exhaust wobble
  if (Math.abs(player.speed) > 6) {
    ctx.fillStyle = 'rgba(200,200,200,.12)';
    ctx.beginPath(); ctx.arc(-w * 0.30, -h * 0.05, w * 0.06 + (game.t * 20 % 8), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawArrows3D() {
  const list = [{ t: game.pickup, c: '#ffd479' }, { t: game.dest, c: '#7ee0a8' }];
  for (const it of list) {
    if (!it.t) continue;
    const p = proj(it.t.x, it.t.y, 0);
    if (p && p.x > 40 && p.x < W - 40 && p.y > 140 && p.y < H - 160) continue;
    let sx, sy;
    if (p) { sx = p.x; sy = p.y; }
    else {
      const ang = Math.atan2(it.t.y - player.y, it.t.x - player.x) - player.angle;
      sx = W / 2 + Math.sin(ang) * W * 0.4;
      sy = H * 0.7;
    }
    const mx = clamp(sx, 44, W - 44), my = clamp(sy, 150, H - 170);
    const ang = Math.atan2(my - H / 2, mx - W / 2);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(ang);
    ctx.fillStyle = it.c;
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-10, 10); ctx.lineTo(-10, -10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    const d = Math.round(Math.sqrt(dist2(it.t.x, it.t.y, player.x, player.y)) / 10);
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    roundRect(mx - 31, my + 14, 62, 22, 8); ctx.fill();
    ctx.fillStyle = it.c;
    ctx.font = '700 12px Cairo, Tahoma, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(fmt(d) + ' متر', mx, my + 25);
  }
}

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  setupCam();
  drawSky();
  drawGround3D();
  drawCity3D();
  drawActors3D();
  drawMarker3D(game.pickup, '#ffd479');
  drawMarker3D(game.dest, '#7ee0a8');
  drawPlayerSprite();
  drawArrows3D();
}

function currentStreet() {
  const nr = nearestRoad(player.x, player.y, 120);
  if (!nr || nr.edge > 9) return '';
  return nr.seg.name;
}

/* ---------- input ---------- */
document.querySelectorAll('.pbtn').forEach(btn => {
  const k = btn.dataset.k;
  const press = e => { e.preventDefault(); Sound.init(); keys[k] = true; btn.classList.add('on'); };
  const release = e => { if (e) e.preventDefault(); keys[k] = false; btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('contextmenu', e => e.preventDefault());
});

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a') keys.left = true;
  else if (k === 'arrowright' || k === 'd') keys.right = true;
  else if (k === 'arrowup' || k === 'w') keys.gas = true;
  else if (k === 'arrowdown' || k === 's') keys.brake = true;
  else if (k === ' ') { e.preventDefault(); honk(); }
  else if (k === 'escape' || k === 'p') togglePause();
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a') keys.left = false;
  else if (k === 'arrowright' || k === 'd') keys.right = false;
  else if (k === 'arrowup' || k === 'w') keys.gas = false;
  else if (k === 'arrowdown' || k === 's') keys.brake = false;
});

function honk() {
  Sound.init();
  Sound.horn();
  for (const p of peds) {
    if (dist2(p.x, p.y, player.x, player.y) < 330 * 330) {
      const a = Math.atan2(p.y - player.y, p.x - player.x);
      p.tx = p.x + Math.cos(a) * 190; p.ty = p.y + Math.sin(a) * 190;
      p.run = 1.3;
    }
  }
  for (const c of traffic) {
    if (dist2(c.x, c.y, player.x, player.y) < 250 * 250) c.honk = 2;
  }
}
document.getElementById('horn').addEventListener('pointerdown', e => { e.preventDefault(); honk(); });

/* ---------- buttons ---------- */
function togglePause() {
  if (game.state === 'play') {
    game.state = 'paused';
    el.paused.classList.remove('hidden');
    keys.gas = keys.brake = keys.left = keys.right = false;
    document.querySelectorAll('.pbtn').forEach(b => b.classList.remove('on'));
  } else if (game.state === 'paused') {
    game.state = 'play';
    el.paused.classList.add('hidden');
  }
}
document.getElementById('pause').addEventListener('click', togglePause);
document.getElementById('play').addEventListener('click', () => { Sound.init(); resetGame(); });
document.getElementById('again').addEventListener('click', () => { Sound.init(); resetGame(); });
document.getElementById('resume').addEventListener('click', togglePause);
document.getElementById('restart').addEventListener('click', () => { el.paused.classList.add('hidden'); resetGame(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'play') togglePause();
});

/* ---------- loop ---------- */
let last = performance.now();
function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;
  lastDt = dt;

  if (game.state === 'play') {
    update(dt);
  } else {
    game.t += dt;
    updatePeds(dt * 0.5);
    updateTraffic(dt * 0.5);
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) el.toast.className = ''; }
    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 26);
  }

  updateCamera(dt);

  if (game.state === 'play' && game.mode === 'pickup' && game.pickup) {
    const d = Math.round(Math.sqrt(dist2(player.x, player.y, game.pickup.x, game.pickup.y)) / 10);
    el.taskline.textContent = 'روح ناحية الراكب  •  ' + fmt(d) + ' متر';
  }

  if (el.street) {
    const nm = currentStreet();
    if (nm !== el.street.textContent) el.street.textContent = nm;
  }
  Sound.engine(game.state === 'play' ? Math.min(1, Math.abs(player.speed) / 335) : 0);
  render();
  requestAnimationFrame(frame);
}


/* dev harness: open index.html#dev to auto-drive for screenshots and checks */
if (location.hash.indexOf('dev') >= 0) {
  resetGame();
  window.__devAuto = true;
  window.__game = game; window.__player = player; window.__keys = keys; window.__roads = roads;
  setInterval(() => {
    document.title = 'M' + Math.round(game.money) + ' F' + game.fares + ' mode:' + game.mode +
      ' miss' + game.misses + ' state:' + game.state + ' spd' + Math.round(player.speed) +
      ' x' + Math.round(player.x) + ' y' + Math.round(player.y) + ' t' + Math.round(game.timeLeft);
  }, 500);
  setInterval(() => {
    if (game.state !== 'play' || !window.__devAuto) return;
    const tgt = game.mode === 'carry' ? game.dest : game.pickup;
    if (!tgt) { keys.gas = false; return; }
    let d = Math.atan2(tgt.y - player.y, tgt.x - player.x) - player.angle;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    keys.left = d < -0.06;
    keys.right = d > 0.06;
    keys.gas = Math.abs(player.speed) < 6 ? true : !(Math.abs(d) > 1.1 && Math.abs(player.speed) > 70);
    keys.brake = (Math.abs(d) > 1.6 && Math.abs(player.speed) < 8) ? false : false;
    if (Math.abs(d) > 1.6 && Math.abs(player.speed) < 8) { keys.gas = false; keys.brake = true; }
  }, 60);
}

resize();
syncHud();
requestAnimationFrame(frame);
})();
