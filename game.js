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

/* ---------- city layout ---------- */
const ROAD = 148;
const BLOCK = 296;
const COLS = 6, ROWS = 6;
const STEP = BLOCK + ROAD;
const WORLD_W = COLS * BLOCK + (COLS + 1) * ROAD;
const WORLD_H = ROWS * BLOCK + (ROWS + 1) * ROAD;

const blocks = [];
const solids = [];   // carts, vans, palms, kiosks — solid obstacles
const holes = [];    // potholes
const junk = [];     // trash / water puddles (slow)
const bumps = [];   // speed bumps (مطبات)

const ROOFS = ['#c9a98c', '#bfa48d', '#d3b79b', '#b89a83', '#cbb095'];
const WALLS = ['#e6d3ba', '#dcc6ab', '#e9d9c2', '#d6bfa5', '#e2cdb4'];
const AWNINGS = ['#d9534f', '#3f8f6f', '#3d6ea8', '#d9a13c', '#7b4f9e'];
const SIGNS = ['كشري', 'بقالة', 'مخبز', 'فرن', 'صيدلية', 'قهوة', 'جزار', 'حلاق', 'عصير', 'موبايلات', 'بلاستيك', 'خضار'];

function makeBlock(i, j) {
  const x = ROAD + i * STEP, y = ROAD + j * STEP;
  const b = {
    x, y, w: BLOCK, h: BLOCK,
    inner: { x: x + 30, y: y + 30, w: BLOCK - 60, h: BLOCK - 60 },
    wall: pick(WALLS), roof: pick(ROOFS),
    split: Math.random() < 0.6 ? rand(0.35, 0.65) : 0,
    vertical: Math.random() < 0.5,
    awning: pick(AWNINGS), sign: pick(SIGNS),
    tanks: [], dishes: [], rooms: [], laundry: []
  };
  const n = randInt(2, 4);
  for (let k = 0; k < n; k++) {
    b.tanks.push({ x: rand(0.14, 0.86), y: rand(0.14, 0.86), r: rand(9, 15) });
  }
  for (let k = 0; k < randInt(1, 2); k++) {
    b.dishes.push({ x: rand(0.12, 0.88), y: rand(0.12, 0.88), r: rand(7, 11) });
  }
  const rn = randInt(1, 2);
  for (let k = 0; k < rn; k++) {
    b.rooms.push({
      x: rand(0.05, 0.55), y: rand(0.05, 0.55),
      w: rand(0.28, 0.44), h: rand(0.22, 0.36),
      c: pick(['#c2a789', '#b79b7d', '#cdb497', '#ae9276'])
    });
  }
  if (Math.random() < 0.5) {
    b.laundry.push({ x: rand(0.15, 0.6), y: rand(0.6, 0.85), w: rand(0.2, 0.32) });
  }
  blocks.push(b);
  return b;
}
for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) makeBlock(i, j);

/* real El Mahalla El Kubra street names (first set from Ahmed; his full list replaces these) */
const STREETS_V = ['شارع الحرية', 'شارع سعد شحاتة', 'شارع عبد المنعم خليل', 'شارع شكري القوتلي'];
const STREETS_H = ['شارع ٢٣ يوليو', 'شارع العظماء', 'شارع أبو الفضل'];
const vNames = [], hNames = [];
for (let k = 0; k <= COLS; k++) vNames.push(STREETS_V[k % STREETS_V.length]);
for (let k = 0; k <= ROWS; k++) hNames.push(STREETS_H[k % STREETS_H.length]);

function inBlock(px, py, pad) {
  for (const b of blocks) {
    if (px > b.x - pad && px < b.x + b.w + pad && py > b.y - pad && py < b.y + b.h + pad) return b;
  }
  return null;
}

/* road point: somewhere on a road corridor, not inside a block */
function roadPoint(minFromPlayer) {
  for (let tries = 0; tries < 60; tries++) {
    const vertical = Math.random() < 0.5;
    let x, y;
    if (vertical) {
      const k = randInt(0, COLS);
      x = k * STEP + rand(20, ROAD - 20);
      y = rand(40, WORLD_H - 40);
    } else {
      const k = randInt(0, ROWS);
      y = k * STEP + rand(20, ROAD - 20);
      x = rand(40, WORLD_W - 40);
    }
    if (inBlock(x, y, 8)) continue;
    if (minFromPlayer && player && dist2(x, y, player.x, player.y) < minFromPlayer * minFromPlayer) continue;
    return { x, y };
  }
  return { x: WORLD_W / 2, y: ROAD / 2 };
}

/* ---------- static props ---------- */
function addCart(x, y, angle) {
  solids.push({ type: 'cart', x, y, w: 54, h: 30, angle });
}
function addVan(x, y, angle) {
  solids.push({ type: 'van', x, y, w: 74, h: 36, angle, color: pick(['#dfe6ee', '#e8dfc8', '#cfe0d6']) });
}
function addPalm(x, y) {
  solids.push({ type: 'palm', x, y, w: 16, h: 16, angle: 0 });
}
function addKiosk(x, y) {
  solids.push({ type: 'kiosk', x, y, w: 44, h: 34, angle: 0, color: pick(['#3f8f6f', '#d9534f', '#3d6ea8']) });
}

function populate() {
  // potholes: on roads, plenty of them — it's Mahalla
  for (let i = 0; i < 46; i++) {
    const p = roadPoint(0);
    holes.push({ x: p.x, y: p.y, r: rand(13, 26) });
  }
  // speed bumps: middle of a road segment, never in an intersection
  for (let k = 0; k <= COLS; k++) {
    for (let j = 0; j < ROWS; j++) {
      if (Math.random() > 0.22) continue;
      bumps.push({ x: k * STEP + ROAD / 2, y: j * STEP + ROAD + BLOCK / 2, vertical: true, hit: 0 });
    }
  }
  for (let k = 0; k <= ROWS; k++) {
    for (let i = 0; i < COLS; i++) {
      if (Math.random() > 0.18) continue;
      bumps.push({ x: i * STEP + ROAD + BLOCK / 2, y: k * STEP + ROAD / 2, vertical: false, hit: 0 });
    }
  }
  // trash and puddles
  for (let i = 0; i < 40; i++) {
    const p = roadPoint(0);
    junk.push({ x: p.x, y: p.y, r: rand(10, 20), kind: Math.random() < 0.55 ? 'trash' : 'water' });
  }
  // carts and vans parked at the road edge
  for (let i = 0; i < 44; i++) {
    const p = roadPoint(0);
    if (Math.random() < 0.55) addCart(p.x, p.y, rand(0, TAU));
    else addVan(p.x, p.y, Math.random() < 0.5 ? 0 : Math.PI / 2);
  }
  // parked tuk-tuks
  for (let i = 0; i < 9; i++) {
    const p = roadPoint(0);
    solids.push({ type: 'tuktuk', x: p.x, y: p.y, w: 46, h: 30, angle: Math.random() < 0.5 ? 0 : Math.PI / 2, color: pick(['#2f6fb0', '#d9534f', '#3f8f6f', '#d9a13c']) });
  }
  // kiosks on the corners
  for (let i = 0; i < 24; i++) {
    const p = roadPoint(0);
    addKiosk(p.x, p.y);
  }
  // palms on sidewalks
  for (const b of blocks) {
    const sides = [
      { x: b.x + rand(10, b.w - 10), y: b.y + 10 },
      { x: b.x + rand(10, b.w - 10), y: b.y + b.h - 10 },
      { x: b.x + 10, y: b.y + rand(10, b.h - 10) },
      { x: b.x + b.w - 10, y: b.y + rand(10, b.h - 10) }
    ];
    for (const s of sides) if (Math.random() < 0.45) addPalm(s.x, s.y);
  }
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
const player = {
  x: 3 * STEP + ROAD / 2,
  y: 3 * STEP + ROAD / 2,
  angle: -Math.PI / 2,
  speed: 0,
  radius: 19,
  hitFlash: 0,
  bump: 0
};

populate();

/* ---------- dynamic actors ---------- */
const peds = [];
for (let i = 0; i < 34; i++) {
  const p = roadPoint(0);
  peds.push({
    x: p.x, y: p.y, angle: rand(0, TAU), speed: rand(32, 62),
    tx: p.x, ty: p.y, run: 0, stun: 0, phase: rand(0, TAU), color: pick(['#3b4a6b', '#6b3b3b', '#2f5d4a', '#5b4b6b', '#7a6a3b']),
    skin: pick(['#c98d63', '#a86a45', '#e0b48c', '#8a5a3b'])
  });
}

const traffic = [];
for (let i = 0; i < 9; i++) {
  const vertical = Math.random() < 0.5;
  const lane = vertical ? pick([-32, 32]) : pick([-32, 32]);
  const k = randInt(1, 4);
  traffic.push({
    vertical,
    lane,
    pos: rand(0, vertical ? WORLD_H : WORLD_W),
    dir: pick([1, -1]),
    speed: rand(95, 175),
    kind: Math.random() < 0.3 ? 'van' : 'tuktuk',
    color: pick(['#d9534f', '#3f8f6f', '#3d6ea8', '#d9a13c']),
    road: k * STEP + ROAD / 2,
    honk: 0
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
  const p = roadPoint(620);
  game.pickup = { x: p.x, y: p.y, bob: 0 };
  game.dest = null;
  game.mode = 'pickup';
  game.timeLeft = 0;
  game.timeTotal = 0;
  el.timerwrap.classList.remove('on');
  el.taskline.textContent = 'روح ناحية الراكب اللي رافع إيده';
}
function boardPassenger() {
  const d = rand(700, 1500) + Math.min(game.fares * 45, 700);
  let p = roadPoint(0), tries = 0;
  while (dist2(p.x, p.y, player.x, player.y) < d * d * 0.55 && tries++ < 40) p = roadPoint(0);
  game.dest = { x: p.x, y: p.y };
  game.fareDist = d;
  game.mode = 'carry';
  game.pickup = null;
  game.timeTotal = clamp(9 + d / 120, 13, 46);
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
  player.x = 3 * STEP + ROAD / 2; player.y = 3 * STEP + ROAD / 2;
  player.angle = -Math.PI / 2; player.speed = 0;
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
  const before = Math.abs(player.speed);
  player.speed *= -0.18;
  game.shake = Math.min(14, game.shake + power);
  player.hitFlash = 0.25;
  if (before > 150) Sound.crash();
}

function updatePlayer(dt) {
  const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const sp = Math.abs(player.speed);
  player.angle += turn * Math.min(1, sp / 80) * 2.35 * dt * (player.speed < 0 ? -1 : 1);

  if (keys.gas) player.speed += 310 * dt;
  else if (keys.brake) player.speed -= 470 * dt;
  else {
    const drop = Math.min(Math.abs(player.speed), 165 * dt);
    player.speed -= Math.sign(player.speed) * drop;
  }
  player.speed = clamp(player.speed, -105, 335);

  player.x += Math.cos(player.angle) * player.speed * dt;
  player.y += Math.sin(player.angle) * player.speed * dt;

  // world edges
  if (player.x < 14) { player.x = 14; player.speed *= -0.2; }
  if (player.x > WORLD_W - 14) { player.x = WORLD_W - 14; player.speed *= -0.2; }
  if (player.y < 14) { player.y = 14; player.speed *= -0.2; }
  if (player.y > WORLD_H - 14) { player.y = WORLD_H - 14; player.speed *= -0.2; }

  // sidewalks slow you down, buildings stop you
  const b = inBlock(player.x, player.y, 0);
  if (b) {
    const inner = b.inner;
    if (pushOutRect(inner, player.radius)) bumpBack(8);
    else player.speed *= 0.995;
  }

  // static props
  for (const s of solids) {
    const swap = Math.abs(Math.sin(s.angle || 0)) > 0.7;
    const w = swap ? s.h : s.w, h = swap ? s.w : s.h;
    const r = { x: s.x - w / 2, y: s.y - h / 2, w, h };
    if (pushOutRect(r, player.radius + 4)) bumpBack(7);
  }

  // potholes and junk
  for (const hp of holes) {
    if (dist2(player.x, player.y, hp.x, hp.y) < (hp.r + 8) * (hp.r + 8)) {
      player.speed *= 0.988;
      game.shake = Math.max(game.shake, 3.5);
      player.bump = 0.25;
    }
  }
  for (const j of junk) {
    if (dist2(player.x, player.y, j.x, j.y) < (j.r + 8) * (j.r + 8)) player.speed *= 0.994;
  }
  // speed bumps
  for (const bp of bumps) {
    if (bp.hit > 0) { bp.hit -= dt; continue; }
    const near = bp.vertical
      ? Math.abs(player.y - bp.y) < 18 && Math.abs(player.x - bp.x) < ROAD / 2
      : Math.abs(player.x - bp.x) < 18 && Math.abs(player.y - bp.y) < ROAD / 2;
    if (near && Math.abs(player.speed) > 70) {
      bp.hit = 0.7;
      player.speed *= 0.72;
      game.shake = Math.max(game.shake, 6);
      player.bump = 0.3;
      Sound.crash();
    }
  }

  if (player.hitFlash > 0) player.hitFlash -= dt;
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
      player.speed *= 0.72;
      game.shake = Math.max(game.shake, 6);
      if (game.mode === 'carry') game.timeLeft = Math.max(0.4, game.timeLeft - 2);
      toast('خد بالك من الناس!', 'bad');
    }
  }
}

/* ---------- traffic ---------- */
function updateTraffic(dt) {
  const len = 60;
  for (const c of traffic) {
    c.pos += c.dir * c.speed * dt;
    const limit = c.vertical ? WORLD_H : WORLD_W;
    if (c.pos > limit + len) c.pos = -len;
    if (c.pos < -len) c.pos = limit + len;
    if (c.honk > 0) c.honk -= dt;

    const x = c.vertical ? c.road + c.lane : c.pos;
    const y = c.vertical ? c.pos : c.road + c.lane;
    c.x = x; c.y = y;
    c.angle = c.vertical ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI);

    if (game.state === 'play' && dist2(x, y, player.x, player.y) < 34 * 34) {
      const a = Math.atan2(player.y - y, player.x - x);
      player.x += Math.cos(a) * 3;
      player.y += Math.sin(a) * 3;
      if (Math.abs(player.speed) > 90) { bumpBack(9); }
      player.speed *= 0.55;
      if (c.honk <= 0) { c.honk = 3; }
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

function drawBlock(b) {
  const inner = b.inner;
  // sidewalk
  ctx.fillStyle = '#b5a892';
  roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(60,45,32,.30)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 1.5;
  roundRect(b.x + 7, b.y + 7, b.w - 14, b.h - 14, 9); ctx.stroke();

  // drop shadow
  ctx.fillStyle = 'rgba(20,14,10,.22)';
  roundRect(inner.x + 7, inner.y + 9, inner.w, inner.h, 8); ctx.fill();

  // wall base + roof
  ctx.fillStyle = b.wall;
  roundRect(inner.x, inner.y, inner.w, inner.h, 7); ctx.fill();
  ctx.fillStyle = b.roof;
  roundRect(inner.x + 8, inner.y + 8, inner.w - 16, inner.h - 16, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(80,55,35,.32)'; ctx.lineWidth = 2; ctx.stroke();

  // rooftop rooms
  for (const r of b.rooms) {
    const rx = inner.x + r.x * inner.w, ry = inner.y + r.y * inner.h;
    const rw = r.w * inner.w, rh = r.h * inner.h;
    ctx.fillStyle = 'rgba(0,0,0,.16)';
    roundRect(rx + 4, ry + 4, rw, rh, 3); ctx.fill();
    ctx.fillStyle = r.c;
    roundRect(rx, ry, rw, rh, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(70,48,30,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  // water tanks
  for (const t of b.tanks) {
    const tx = inner.x + t.x * inner.w, ty = inner.y + t.y * inner.h;
    ctx.fillStyle = 'rgba(0,0,0,.20)';
    ctx.beginPath(); ctx.ellipse(tx + 3, ty + 3, t.r, t.r * 0.9, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#eef2f5';
    ctx.beginPath(); ctx.arc(tx, ty, t.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,80,.25)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(120,150,175,.35)';
    ctx.beginPath(); ctx.arc(tx, ty, t.r * 0.42, 0, TAU); ctx.fill();
  }
  // satellite dishes
  for (const d of b.dishes) {
    const dx = inner.x + d.x * inner.w, dy = inner.y + d.y * inner.h;
    ctx.fillStyle = '#d6dde3';
    ctx.beginPath(); ctx.arc(dx, dy, d.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(60,70,85,.4)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.arc(dx, dy, d.r * 0.32, 0, TAU); ctx.fill();
  }
  // laundry on the line
  for (const l of b.laundry) {
    const lx = inner.x + l.x * inner.w, ly = inner.y + l.y * inner.h;
    ctx.strokeStyle = 'rgba(60,45,30,.4)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + l.w * inner.w, ly); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#e8e2d4', '#d9534f', '#3d6ea8', '#d9a13c'][i];
      ctx.fillRect(lx + 6 + i * (l.w * inner.w - 12) / 4, ly, 9, 13);
    }
  }

  // shop awning + sign on the street side
  const aw = inner.w - 24;
  ctx.fillStyle = b.awning;
  roundRect(inner.x + 12, b.y + b.h - 34, aw, 16, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.38)';
  for (let i = 0; i < 7; i++) ctx.fillRect(inner.x + 14 + i * (aw / 7), b.y + b.h - 34, aw / 14, 16);
  ctx.fillStyle = 'rgba(18,14,24,.62)';
  roundRect(b.x + b.w / 2 - 30, b.y + b.h - 25, 60, 17, 5); ctx.fill();
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '700 11px Cairo, Tahoma, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(b.sign, b.x + b.w / 2, b.y + b.h - 16);
}
function drawRoadMarks(view) {
  ctx.strokeStyle = 'rgba(240,232,200,.42)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  for (let k = 0; k <= COLS; k++) {
    const x = k * STEP + ROAD / 2;
    if (x < view.x - 40 || x > view.x + view.w + 40) continue;
    ctx.beginPath(); ctx.moveTo(x, Math.max(0, view.y)); ctx.lineTo(x, Math.min(WORLD_H, view.y + view.h)); ctx.stroke();
  }
  for (let k = 0; k <= ROWS; k++) {
    const y = k * STEP + ROAD / 2;
    if (y < view.y - 40 || y > view.y + view.h + 40) continue;
    ctx.beginPath(); ctx.moveTo(Math.max(0, view.x), y); ctx.lineTo(Math.min(WORLD_W, view.x + view.w), y); ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawStreetNames(view) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,246,214,.22)';
  ctx.font = '700 19px Cairo, Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let k = 0; k <= COLS; k++) {
    const x = k * STEP + ROAD / 2;
    if (x < view.x - 60 || x > view.x + view.w + 60) continue;
    const name = vNames[k];
    if (!name) continue;
    const y0 = Math.max(0, view.y), y1 = Math.min(WORLD_H, view.y + view.h);
    for (let y = Math.floor(y0 / 760) * 760 + 380; y < y1 + 40; y += 760) {
      ctx.save(); ctx.translate(x - ROAD / 2 + 20, y); ctx.rotate(Math.PI / 2); ctx.fillText(name, 0, 0); ctx.restore();
    }
  }
  for (let k = 0; k <= ROWS; k++) {
    const y = k * STEP + ROAD / 2;
    if (y < view.y - 60 || y > view.y + view.h + 60) continue;
    const name = hNames[k];
    if (!name) continue;
    const x0 = Math.max(0, view.x), x1 = Math.min(WORLD_W, view.x + view.w);
    for (let x = Math.floor(x0 / 760) * 760 + 380; x < x1 + 40; x += 760) ctx.fillText(name, x, y + ROAD / 2 - 20);
  }
  ctx.restore();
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

function drawWorld() {
  const vw = W / cam.zoom, vh = H / cam.zoom;
  const view = { x: cam.x - vw / 2, y: cam.y - vh / 2 - CAM_OFFSET_Y / cam.zoom, w: vw, h: vh + 80 };

  ctx.fillStyle = '#38373f';
  ctx.fillRect(view.x - 20, view.y - 20, view.w + 40, view.h + 40);

  // asphalt speckle for texture
  ctx.fillStyle = 'rgba(255,255,255,.025)';
  const gx = Math.floor(view.x / 70) * 70, gy = Math.floor(view.y / 70) * 70;
  for (let x = gx; x < view.x + view.w; x += 70) {
    for (let y = gy; y < view.y + view.h; y += 70) {
      ctx.fillRect(x + ((x * 7 + y * 13) % 40), y + ((x * 3 + y * 11) % 40), 3, 3);
    }
  }

  drawRoadMarks(view);
  drawStreetNames(view);

  for (const bp of bumps) {
    if (!visible(bp.x, bp.y, view, 60)) continue;
    const w = bp.vertical ? ROAD - 26 : 20;
    const h = bp.vertical ? 20 : ROAD - 26;
    ctx.fillStyle = '#e0b23c';
    roundRect(bp.x - w / 2, bp.y - h / 2, w, h, 5); ctx.fill();
    ctx.fillStyle = 'rgba(30,26,22,.75)';
    const n = 7;
    for (let i = 0; i < n; i++) {
      if (i % 2) continue;
      if (bp.vertical) ctx.fillRect(bp.x - w / 2 + (i * w) / n, bp.y - h / 2, w / n, h);
      else ctx.fillRect(bp.x - w / 2, bp.y - h / 2 + (i * h) / n, w, h / n);
    }
  }

  for (const b of blocks) if (visible(b.x + b.w / 2, b.y + b.h / 2, view, 260)) drawBlock(b);

  // potholes
  for (const hp of holes) {
    if (!visible(hp.x, hp.y, view, 40)) continue;
    ctx.fillStyle = '#22212a';
    ctx.beginPath(); ctx.ellipse(hp.x, hp.y, hp.r, hp.r * 0.72, 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2c2b34';
    ctx.beginPath(); ctx.ellipse(hp.x, hp.y - 1, hp.r * 0.68, hp.r * 0.46, 0.4, 0, TAU); ctx.fill();
  }
  // trash and puddles
  for (const j of junk) {
    if (!visible(j.x, j.y, view, 30)) continue;
    if (j.kind === 'water') {
      ctx.fillStyle = 'rgba(90,140,160,.35)';
      ctx.beginPath(); ctx.ellipse(j.x, j.y, j.r, j.r * 0.6, 0.6, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(150,130,90,.55)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(j.x + Math.cos(i * 2) * j.r * 0.5, j.y + Math.sin(i * 2) * j.r * 0.4, j.r * 0.35, 0, TAU);
        ctx.fill();
      }
    }
  }

  // static props
  for (const s of solids) {
    if (!visible(s.x, s.y, view, 70)) continue;
    if (s.type === 'cart') drawCart(s.x, s.y, s.angle);
    else if (s.type === 'van') drawVan(s.x, s.y, s.angle, s.color);
    else if (s.type === 'kiosk') drawKiosk(s.x, s.y, s.color);
    else if (s.type === 'tuktuk') drawTuktuk(s.x, s.y, s.angle, s.color, '#f0c04a');
    else drawPalm(s.x, s.y);
  }

  for (const p of peds) if (visible(p.x, p.y, view, 40)) drawPed(p);

  for (const c of traffic) {
    if (!visible(c.x, c.y, view, 90)) continue;
    if (c.kind === 'van') drawVan(c.x, c.y, c.angle, c.color);
    else drawTuktuk(c.x, c.y, c.angle, c.color, '#f0c04a');
  }

  // markers under the player
  if (game.pickup) drawPickupMarker(game.pickup);
  if (game.dest) drawDestMarker(game.dest);

  // player
  drawTuktuk(player.x, player.y, player.angle, player.hitFlash > 0 ? '#ff7a6b' : '#2f6fb0', '#f0c04a');

  // dust when fast
  if (Math.abs(player.speed) > 200) {
    ctx.fillStyle = 'rgba(200,190,170,.18)';
    for (let i = 0; i < 3; i++) {
      const a = player.angle + Math.PI + rand(-0.5, 0.5);
      ctx.beginPath();
      ctx.arc(player.x + Math.cos(a) * 26, player.y + Math.sin(a) * 26, rand(3, 7), 0, TAU);
      ctx.fill();
    }
  }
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

function currentStreet() {
  const kx = Math.round((player.x - ROAD / 2) / STEP);
  const ky = Math.round((player.y - ROAD / 2) / STEP);
  const dx = Math.abs(player.x - (kx * STEP + ROAD / 2));
  const dy = Math.abs(player.y - (ky * STEP + ROAD / 2));
  const onV = dx < ROAD / 2 + 6 && kx >= 0 && kx <= COLS;
  const onH = dy < ROAD / 2 + 6 && ky >= 0 && ky <= ROWS;
  if (onV && onH) return dx <= dy ? (vNames[kx] || '') : (hNames[ky] || '');
  if (onV) return vNames[kx] || '';
  if (onH) return hNames[ky] || '';
  return '';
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
  window.__game = game; window.__player = player; window.__keys = keys;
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
    keys.gas = !(Math.abs(d) > 1.0 && Math.abs(player.speed) > 120);
    keys.brake = (Math.abs(d) > 1.6 && Math.abs(player.speed) < 8) ? false : false;
    if (Math.abs(d) > 1.6 && Math.abs(player.speed) < 8) { keys.gas = false; keys.brake = true; }
  }, 60);
}

resize();
syncHud();
requestAnimationFrame(frame);
})();
