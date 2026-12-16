import * as THREE from './vendor/three.module.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ settings */
const SET_DEFAULTS = {
  camHeight: 4.2, camDist: 9.4, camFov: 71,
  traffic: 10, pedCount: 20, peds: true,
  tod: 'dusk', sound: true,
  topSpeed: 45, steering: 1.0, difficulty: 'easy', mode: 'fare',
  musicVol: 0.55, musicOn: true,
  quality: 'high', plTrack: 0, plShuffle: false,
  assist: false
};
/* Settings key bumped to v2 (Phase 7: quality + playlist prefs added).
   Old v1 saves migrate in: read v1 if v2 is absent, then save as v2. */
const SET_KEY = 'tuktuk3.set.v2';
let SET = Object.assign({}, SET_DEFAULTS);
let _migrated = false;
try {
  let raw = localStorage.getItem(SET_KEY);
  if (!raw) { raw = localStorage.getItem('tuktuk3.set.v1'); _migrated = !!raw; }
  if (raw) Object.assign(SET, JSON.parse(raw));
} catch (e) {}
function saveSET() {
  try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) {}
}
if (_migrated) saveSET();
/* Validate the new v2 fields (old saves / hand-edited saves may lack them). */
if (SET.quality !== 'low' && SET.quality !== 'high') SET.quality = 'high';
if (typeof SET.plTrack !== 'number' || !isFinite(SET.plTrack)) SET.plTrack = 0;
SET.plShuffle = !!SET.plShuffle;
SET.assist = !!SET.assist;

/* Difficulty presets (Phase 2). Easy bundles the gentler values; normal is
   the pre-Phase-2 behaviour; hard is tighter + faster. SET.topSpeed stays the
   live speed value (the slider can override it); picking a preset resets it
   to that preset's top speed. */
const DIFFICULTY = {
  easy:   { topSpeed: 45, timerDiv: 4.5, timerBase: 30, offRoadCap: 0.6,  offRoadDecel: 1.5, trigger: 9,   assistCos: 0.35, assistRate: 1.3 },
  normal: { topSpeed: 55, timerDiv: 5.2, timerBase: 22, offRoadCap: 0.42, offRoadDecel: 3.4, trigger: 6.5, assistCos: 0.55, assistRate: 1.1 },
  hard:   { topSpeed: 65, timerDiv: 6.0, timerBase: 15, offRoadCap: 0.35, offRoadDecel: 4.5, trigger: 5,   assistCos: 0.7,  assistRate: 0.8 }
};
function diffParams() { return DIFFICULTY[SET.difficulty] || DIFFICULTY.easy; }
if (!DIFFICULTY[SET.difficulty]) SET.difficulty = 'easy';
/* Game modes (Phase 6): 'fare' = normal 3-fare shift, 'free' = free roam,
   'chase' = outrun the police, 'rush' = rush hour. Old saves have no mode. */
const MODES = ['fare', 'free', 'chase', 'rush'];
if (!MODES.includes(SET.mode)) SET.mode = 'fare';
/* Rush hour: 5 fares to win, one timed-out fare ends the run. Chase: survive
   CHASE_SURVIVE seconds; a police car within CHASE_CATCH_DIST for
   CHASE_CATCH_TIME seconds ends the run. */
const RUSH_FARES = 5, CHASE_SURVIVE = 90, CHASE_CATCH_DIST = 3, CHASE_CATCH_TIME = 2;
/* Rush hour forces heavy traffic regardless of the slider (max 20 = cars[] size). */
function effTraffic() { return SET.mode === 'rush' ? 20 : clamp(Math.round(SET.traffic), 0, 22); }

/* ------------------------------------------------------------------ renderer */
const canvas = $('game');
/* Graphics quality (Phase 7): 'high' = antialias + pixelRatio up to 2,
   'low' = no antialias + pixelRatio 1. Set in the dashboard; applies on
   reload (recreating the renderer mid-run is risky, so no live switch). */
const QUALITY_HIGH = SET.quality !== 'low';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY_HIGH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_HIGH ? 2 : 1));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(SET.camFov, window.innerWidth / window.innerHeight, 0.1, 6000);
scene.fog = new THREE.Fog(0x8a6a55, 80, 430);

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = SET.camFov;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 220));

/* ------------------------------------------------------------------ textures */
function makeTex(w, h, draw, rep) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rep) t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 4;
  return t;
}

const texAsphalt = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#3d3d45'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const v = (Math.random() * 34) | 0;
    g.fillStyle = 'rgba(' + (60 + v) + ',' + (60 + v) + ',' + (66 + v) + ',.5)';
    g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
  }
});

/* Sidewalk: reddish interlock pavers (authentic Egyptian street look) — a
   strong contrast against the dark asphalt, readable even at dusk. */
const texWalk = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#9c5f46'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) {
    const v = (Math.random() * 36) | 0;
    g.fillStyle = 'rgba(' + (170 + v) + ',' + (110 + v) + ',' + (82 + v) + ',.5)';
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  g.strokeStyle = 'rgba(110,66,50,.6)'; g.lineWidth = 2;
  g.strokeRect(0, 0, w, h);
  g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
});

const texDirt = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#6d6252'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2200; i++) {
    const v = (Math.random() * 40) | 0;
    g.fillStyle = 'rgba(' + (96 + v) + ',' + (86 + v) + ',' + (70 + v) + ',.5)';
    g.fillRect(Math.random() * w, Math.random() * h, 2.4, 2.4);
  }
});

/* facades: 4 canvas-texture variants (window grid, shop style, Arabic sign
   strips). Plain corner (u>.88,v>.88) stays bare plaster — reused for roofs,
   roof props, balconies and awnings (vertex colour does the tinting). */
const SHOP_WORDS = ['مخبز', 'صيدلية', 'قهوة', 'محل', 'مطعم', 'سوبر ماركت'];
const SHOP_COLS = ['#2f5f4a', '#7a3f3a', '#3c4f7a', '#8a6a33', '#4a4a52', '#5c3f5e'];
function makeFacadePlan(cols, rows, opts) {
  const o = opts || {};
  const vTop = 0.94, vShop = 0.16;
  const cw = 1 / cols, ch = (vTop - vShop) / rows;
  const win = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    win.push({
      u: c * cw + cw * 0.2, v: vTop - (r + 1) * ch + ch * 0.22,
      w: cw * 0.6, h: ch * 0.56, lit: Math.random() < 0.33
    });
  }
  return { cols, rows, vTop, vShop, win, awning: !!o.awning, shutters: !!o.shutters, shopCols: o.shopCols || SHOP_COLS, signWords: o.signWords || SHOP_WORDS };
}
function drawFacade(g, w, h, plan) {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) { g.fillStyle = 'rgba(206,202,194,.3)'; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  for (const q of plan.win) {
    const x = q.u * w, y = (1 - q.v - q.h) * h, ww = q.w * w, wh = q.h * h;
    g.fillStyle = '#8b8375'; g.fillRect(x - 3, y - 3, ww + 6, wh + 6);
    if (plan.shutters) { g.fillStyle = '#5d6b52'; g.fillRect(x - 8, y - 2, 6, wh + 4); g.fillRect(x + ww + 2, y - 2, 6, wh + 4); }
    g.fillStyle = q.lit ? '#ffd79a' : '#2b2f3a';
    g.fillRect(x, y, ww, wh);
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x, y, ww, wh * 0.18);
    g.strokeStyle = 'rgba(40,40,44,.5)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x + ww / 2, y); g.lineTo(x + ww / 2, y + wh); g.stroke();
  }
  const sy = h * (1 - plan.vShop);
  g.fillStyle = '#2a2e36'; g.fillRect(0, sy, w, h - sy);
  for (let i = 0; i < 4; i++) {
    const x = i * (w / 4);
    g.fillStyle = plan.shopCols[(i * 3 + 1) % plan.shopCols.length];
    g.fillRect(x + 2, sy + 2, w / 4 - 4, h * 0.055);
    g.fillStyle = '#f5efdf'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center';
    g.fillText(plan.signWords[(i + plan.cols) % plan.signWords.length], x + w / 8, sy + h * 0.048);
    if (plan.awning) {
      for (let s = 0; s < 6; s++) { g.fillStyle = s % 2 ? '#e8e2d2' : '#7a3f3a'; g.fillRect(x + 3 + s * (w / 24), sy + h * 0.058, w / 24, h * 0.045); }
    }
    g.fillStyle = 'rgba(12,14,20,.82)';
    g.fillRect(x + 6, sy + h * 0.065, w / 4 - 12, h * 0.07);
    g.fillStyle = 'rgba(255,214,150,.45)';
    g.fillRect(x + 9, sy + h * 0.072, w / 4 - 18, h * 0.035);
  }
  g.fillStyle = '#ece7dd'; g.fillRect(w * 0.88, h * 0.88, w * 0.12, h * 0.12);
}
const FACADE_VARIANTS = [
  makeFacadePlan(4, 3, {}),                                                              // classic
  makeFacadePlan(3, 2, { awning: true, shopCols: ['#3c4f7a', '#2f5f4a', '#5c3f5e', '#4a4a52'] }), // wide windows + striped awnings
  makeFacadePlan(5, 4, { shopCols: ['#2f5f4a', '#3c4f7a', '#7a3f3a', '#2f5f4a'] }),       // dense small windows
  makeFacadePlan(4, 3, { shutters: true, shopCols: ['#7a3f3a', '#8a6a33', '#7a3f3a', '#5c3f5e'] }) // shutters
];
const texFacades = FACADE_VARIANTS.map((p) => makeTex(256, 256, (g, w, h) => drawFacade(g, w, h, p)));
const texEmissives = FACADE_VARIANTS.map((p) => makeTex(256, 256, (g, w, h) => {
  g.fillStyle = '#000000'; g.fillRect(0, 0, w, h);
  for (const q of p.win) {
    if (!q.lit) continue;
    g.fillStyle = '#ffd9a4';
    g.fillRect(q.u * w, (1 - q.v - q.h) * h, q.w * w, q.h * h);
  }
  const sy = h * (1 - p.vShop);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = 'rgba(255,206,140,.85)';
    g.fillRect(i * (w / 4) + 9, sy + h * 0.072, w / 4 - 18, h * 0.035);
  }
}));

/* ------------------------------------------------------------------ sky + light */
const SKIES = {
  dusk: { top: 0x18213c, mid: 0x9c5a4e, bot: 0x2a2226, sun: 0xffa860, fog: 0x8f6a52, hemiSky: 0x9db4e0, hemiGround: 0x4a3f36, hemi: 0.85, dir: 0xffb27a, dirI: 1.35, amb: 0.5, lamp: 1.0, exp: 1.02 },
  day: { top: 0x2f6fb5, mid: 0xa9cbe8, bot: 0x6d6659, sun: 0xfff3d0, fog: 0xb9c6cf, hemiSky: 0xcfe4ff, hemiGround: 0x6a6152, hemi: 1.15, dir: 0xfff2d8, dirI: 2.0, amb: 0.7, lamp: 0.0, exp: 1.0 },
  night: { top: 0x04060e, mid: 0x0b1424, bot: 0x14161c, sun: 0x9fb8e0, fog: 0x141a26, hemiSky: 0x33456b, hemiGround: 0x1c1b20, hemi: 0.45, dir: 0x9fb4e0, dirI: 0.55, amb: 0.3, lamp: 1.5, exp: 1.08 }
};

const skyU = {
  top: { value: new THREE.Color() }, mid: { value: new THREE.Color() },
  bot: { value: new THREE.Color() }, sun: { value: new THREE.Color() },
  sunDir: { value: new THREE.Vector3(-0.62, 0.09, -0.78).normalize() }
};
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: [
    'varying vec3 vP; uniform vec3 top, mid, bot, sun, sunDir;',
    'void main(){',
    '  vec3 d = normalize(vP);',
    '  float h = d.y;',
    '  vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h,0.0,1.0),0.62)) : mix(mid, bot, pow(clamp(-h,0.0,1.0),0.45));',
    '  float s = max(dot(d, normalize(sunDir)), 0.0);',
    '  c += sun * (pow(s, 900.0) * 1.8 + pow(s, 24.0) * 0.42 + pow(s, 5.0) * 0.16);',
    '  c += sun * pow(1.0 - abs(h), 7.0) * 0.16;',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n')
});
const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 16), skyMat);
skyMesh.frustumCulled = false;
scene.add(skyMesh);

const hemi = new THREE.HemisphereLight(0x9db4e0, 0x4a3f36, 0.85);
scene.add(hemi);
const dir = new THREE.DirectionalLight(0xffb27a, 1.35);
dir.position.set(-60, 42, -110);
scene.add(dir);
const amb = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(amb);

function applyTod() {
  const S = SKIES[SET.tod] || SKIES.dusk;
  skyU.top.value.setHex(S.top);
  skyU.mid.value.setHex(S.mid);
  skyU.bot.value.setHex(S.bot);
  skyU.sun.value.setHex(S.sun);
  scene.fog.color.setHex(S.fog);
  hemi.color.setHex(S.hemiSky);
  hemi.groundColor.setHex(S.hemiGround);
  hemi.intensity = S.hemi;
  dir.color.setHex(S.dir);
  dir.intensity = S.dirI;
  amb.intensity = S.amb;
  renderer.toneMappingExposure = S.exp;
  if (matLampBulb) matLampBulb.color.setHex(S.lamp > 0.2 ? 0xffd9a0 : 0xbfc4cc);
  if (matWindowEmissive) for (const m of matWindowEmissive) m.emissiveIntensity = SET.tod === 'day' ? 0.25 : 1.15;
}

/* ------------------------------------------------------------------ street data */
const CLS_W = { trunk: 26, primary: 20, secondary: 15, tertiary: 12, residential: 9, service: 7, footway: 3, unclassified: 9 };
/* شارع محب is tagged residential in OSM but is a major street — render it wider. */
const NAME_W = { 'شارع محب': 16 };
const LINES = [];        // { pts:[{x,z}], w, name, cls }
const segs = [];
for (const st of STREETS) {
  const w = NAME_W[st.n] || CLS_W[st.c] || 9;
  for (const line of st.p) {
    if (line.length < 2) continue;
    const pts = line.map((p) => ({ x: p[0], z: p[1] }));   // streets.js is already in metres
    LINES.push({ pts, w, name: st.n, cls: st.c });
    for (let i = 0; i < pts.length - 1; i++) {
      segs.push({ x1: pts[i].x, z1: pts[i].z, x2: pts[i + 1].x, z2: pts[i + 1].z, w, name: st.n, cls: st.c });
    }
  }
}

const SCELL = 70;
const segGrid = new Map();
for (let i = 0; i < segs.length; i++) {
  const s = segs[i];
  const x0 = Math.floor((Math.min(s.x1, s.x2) - s.w) / SCELL), x1 = Math.floor((Math.max(s.x1, s.x2) + s.w) / SCELL);
  const z0 = Math.floor((Math.min(s.z1, s.z2) - s.w) / SCELL), z1 = Math.floor((Math.max(s.z1, s.z2) + s.w) / SCELL);
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const k = cx + ',' + cz;
    let a = segGrid.get(k);
    if (!a) segGrid.set(k, (a = []));
    a.push(i);
  }
}

function segDist(px, pz, s) {
  const dx = s.x2 - s.x1, dz = s.z2 - s.z1;
  const L2 = dx * dx + dz * dz;
  let t = L2 ? ((px - s.x1) * dx + (pz - s.z1) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = s.x1 + t * dx, cz = s.z1 + t * dz;
  return { d: Math.hypot(px - cx, pz - cz), t, cx, cz };
}

function nearestRoad(px, pz, radius) {
  const rad = radius || 120;
  const n = Math.max(1, Math.ceil(rad / SCELL));
  const cx0 = Math.floor(px / SCELL), cz0 = Math.floor(pz / SCELL);
  let best = null, bestEdge = Infinity;
  for (let cx = cx0 - n; cx <= cx0 + n; cx++) for (let cz = cz0 - n; cz <= cz0 + n; cz++) {
    const a = segGrid.get(cx + ',' + cz);
    if (!a) continue;
    for (const id of a) {
      const s = segs[id];
      const r = segDist(px, pz, s);
      const edge = r.d - s.w / 2;
      if (edge < bestEdge) { bestEdge = edge; best = { seg: s, d: r.d, edge, t: r.t, cx: r.cx, cz: r.cz }; }
    }
  }
  return best;
}

/* Nearest NAMED street to a point (N3: the passenger says where he's going):
   same spatial-grid scan as nearestRoad, but only segments with a name count.
   Returns the name, or '' when nothing named is within radius. */
function nearestNamedStreet(px, pz, radius) {
  const rad = radius || 300;
  const n = Math.max(1, Math.ceil(rad / SCELL));
  const cx0 = Math.floor(px / SCELL), cz0 = Math.floor(pz / SCELL);
  let best = '', bestD = Infinity;
  for (let cx = cx0 - n; cx <= cx0 + n; cx++) for (let cz = cz0 - n; cz <= cz0 + n; cz++) {
    const a = segGrid.get(cx + ',' + cz);
    if (!a) continue;
    for (const id of a) {
      const s = segs[id];
      if (!s.name) continue;
      const r = segDist(px, pz, s);
      if (r.d < bestD) { bestD = r.d; best = s.name; }
    }
  }
  return bestD <= rad ? best : '';
}

function offsetPoly(pts, d) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], prev = pts[i - 1], next = pts[i + 1];
    const a1 = prev ? Math.atan2(p.z - prev.z, p.x - prev.x) : Math.atan2(next.z - p.z, next.x - p.x);
    const a2 = next ? Math.atan2(next.z - p.z, next.x - p.x) : a1;
    let ax = -Math.sin(a1) - Math.sin(a2), az = Math.cos(a1) + Math.cos(a2);
    const L = Math.hypot(ax, az);
    if (L < 1e-4) { ax = -Math.sin(a1); az = Math.cos(a1); } else { ax /= L; az /= L; }
    let miter = 1;
    if (prev && next) {
      let dd = a2 - a1;
      while (dd > Math.PI) dd -= TAU;
      while (dd < -Math.PI) dd += TAU;
      miter = 1 / Math.max(0.5, Math.cos(dd / 2));
    }
    out.push({ x: p.x + ax * d * miter, z: p.z + az * d * miter });
  }
  return out;
}

/* ------------------------------------------------------------------ geometry helpers */
function newBuf(hasColor) { return { pos: [], nrm: [], uv: [], col: hasColor ? [] : null }; }
function addQuad(B, p0, p1, p2, p3, uv, n, col) {
  const P = [p0, p1, p2, p0, p2, p3];
  const U = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]];
  for (let i = 0; i < 6; i++) {
    B.pos.push(P[i].x, P[i].y, P[i].z);
    B.nrm.push(n.x, n.y, n.z);
    B.uv.push(U[i][0], U[i][1]);
    if (B.col) B.col.push(col.r, col.g, col.b);
  }
}
function toGeom(B) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
  if (B.col) g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
  g.computeBoundingSphere();
  return g;
}
const UP = { x: 0, y: 1, z: 0 };

/* ------------------------------------------------------------------ ground + roads */
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(4600, 4600),
  new THREE.MeshStandardMaterial({ map: (() => { const t = texDirt.clone(); t.needsUpdate = true; t.repeat.set(122, 122); return t; })(), roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(-536.5, -0.04, 818.0);
scene.add(ground);

/* Sidewalk height: clearly ABOVE the asphalt (0.21) so the kerb reads as a
   real step up from the road — the old 0.17 sat below the asphalt and the
   sidewalk blended into the road. */
const SIDEWALK_Y = 0.28;
const B_asphalt = newBuf(false), B_walk = newBuf(false), B_kerb = newBuf(false), B_dash = newBuf(false);
for (const L of LINES) {
  const hw = L.w / 2;
  const iL = offsetPoly(L.pts, hw), iR = offsetPoly(L.pts, -hw);
  const oL = offsetPoly(L.pts, hw + 3.2), oR = offsetPoly(L.pts, -hw - 3.2);
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 0.4) continue;
    const u0 = run / 9, u1 = (run + segLen) / 9;
    run += segLen;
    const y = 0.21;
    addQuad(B_asphalt,
      { x: iL[i].x, y, z: iL[i].z }, { x: iL[i + 1].x, y, z: iL[i + 1].z },
      { x: iR[i + 1].x, y, z: iR[i + 1].z }, { x: iR[i].x, y, z: iR[i].z },
      [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], UP, null);

    const wy = SIDEWALK_Y;
    const wmL = { x: (oL[i].x + iL[i].x + oL[i + 1].x + iL[i + 1].x) / 4, z: (oL[i].z + iL[i].z + oL[i + 1].z + iL[i + 1].z) / 4 };
    const wmR = { x: (oR[i].x + iR[i].x + oR[i + 1].x + iR[i + 1].x) / 4, z: (oR[i].z + iR[i].z + oR[i + 1].z + iR[i + 1].z) / 4 };
    const nrL = nearestRoad(wmL.x, wmL.z, 40), nrR = nearestRoad(wmR.x, wmR.z, 40);
    const okL = !nrL || nrL.edge > -0.8, okR = !nrR || nrR.edge > -0.8;
    if (okL) addQuad(B_walk,
      { x: oL[i].x, y: wy, z: oL[i].z }, { x: oL[i + 1].x, y: wy, z: oL[i + 1].z },
      { x: iL[i + 1].x, y: wy, z: iL[i + 1].z }, { x: iL[i].x, y: wy, z: iL[i].z },
      [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], UP, null);
    if (okR) addQuad(B_walk,
      { x: iR[i].x, y: wy, z: iR[i].z }, { x: iR[i + 1].x, y: wy, z: iR[i + 1].z },
      { x: oR[i + 1].x, y: wy, z: oR[i + 1].z }, { x: oR[i].x, y: wy, z: oR[i].z },
      [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], UP, null);

    const nl = { x: (iL[i].z - oL[i].z), y: 0, z: -(iL[i].x - oL[i].x) };
    const nr = { x: (oR[i].z - iR[i].z), y: 0, z: -(oR[i].x - iR[i].x) };
    if (okL) addQuad(B_kerb,
      { x: iL[i].x, y: 0.21, z: iL[i].z }, { x: iL[i + 1].x, y: 0.21, z: iL[i + 1].z },
      { x: iL[i + 1].x, y: wy, z: iL[i + 1].z }, { x: iL[i].x, y: wy, z: iL[i].z },
      [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], nl, null);
    if (okR) addQuad(B_kerb,
      { x: iR[i].x, y: 0.21, z: iR[i].z }, { x: iR[i + 1].x, y: 0.21, z: iR[i + 1].z },
      { x: iR[i + 1].x, y: wy, z: iR[i + 1].z }, { x: iR[i].x, y: wy, z: iR[i].z },
      [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], nr, null);

    if (L.w >= 12 && segLen > 2) {
      const steps = Math.max(1, Math.floor(segLen / 7));
      for (let k = 0; k < steps; k++) {
        const t0 = (k + 0.15) / steps, t1 = (k + 0.62) / steps;
        const p0 = { x: lerp(a.x, b.x, t0), z: lerp(a.z, b.z, t0) };
        const p1 = { x: lerp(a.x, b.x, t1), z: lerp(a.z, b.z, t1) };
        const nx = -(b.z - a.z) / segLen * 0.16, nz = (b.x - a.x) / segLen * 0.16;
        addQuad(B_dash,
          { x: p0.x + nx, y: 0.235, z: p0.z + nz }, { x: p1.x + nx, y: 0.235, z: p1.z + nz },
          { x: p1.x - nx, y: 0.235, z: p1.z - nz }, { x: p0.x - nx, y: 0.235, z: p0.z - nz },
          [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
      }
    }
  }
}

const matAsphalt = new THREE.MeshStandardMaterial({ map: texAsphalt, roughness: 0.78, metalness: 0.02, color: 0xf2f2f8, side: THREE.DoubleSide });
const matWalk = new THREE.MeshStandardMaterial({ map: texWalk, roughness: 0.95, color: 0xffffff, side: THREE.DoubleSide });
const matKerb = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.95, side: THREE.DoubleSide });
const matDash = new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.9, side: THREE.DoubleSide });
scene.add(new THREE.Mesh(toGeom(B_asphalt), matAsphalt));
scene.add(new THREE.Mesh(toGeom(B_walk), matWalk));
scene.add(new THREE.Mesh(toGeom(B_kerb), matKerb));
scene.add(new THREE.Mesh(toGeom(B_dash), matDash));

/* ------------------------------------------------------------------ buildings */
const WALLS_OK = [0xd7c6a8, 0xc9b596, 0xbda98c, 0xe0d2b8, 0xbfae94, 0xcdb9a0, 0xa8917a, 0xd2bfa2,
  0x9fb4b8, 0x8fa8a0, 0xe8e4da, 0xa8b8c8, 0x7d9b8a, 0xd8cfc0, 0xb8c4b0, 0xc8d4dc]; // + faded blues / greens / whitewash
const obbs = [];
const bGrid = new Map();
const BCELL = 30;
function bkey(x, z) { return Math.floor(x / BCELL) + ',' + Math.floor(z / BCELL); }
function bAdd(o) {
  const k = bkey(o.x, o.z);
  let a = bGrid.get(k);
  if (!a) bGrid.set(k, (a = []));
  a.push(o);
}
function bNear(x, z, r) {
  const out = [];
  const x0 = Math.floor((x - r) / BCELL), x1 = Math.floor((x + r) / BCELL);
  const z0 = Math.floor((z - r) / BCELL), z1 = Math.floor((z + r) / BCELL);
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const a = bGrid.get(cx + ',' + cz);
    if (a) for (const o of a) out.push(o);
  }
  return out;
}

/* deterministic per-building pick, so the city looks the same every load */
function hash01(x, z) { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); }

/* one merged buffer per facade variant (still 4 draw calls total, no per-building meshes) */
const B_bld = FACADE_VARIANTS.map(() => newBuf(true));
const _c = new THREE.Color();
/* plain-plaster UV (roof corner of every facade texture) for untextured parts */
const UV_PLAIN = [[0.9, 0.9], [0.99, 0.9], [0.99, 0.99], [0.9, 0.99]];
/* axis-aligned box (rotated by ang) pushed into buffer B, no bottom face */
function addBox(B, cx, cz, w, h, d, ang, y0, col) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const P = (lx, lz) => ({ x: cx + lx * c - lz * s, z: cz + lx * s + lz * c });
  const hw = w / 2, hd = d / 2;
  const A = P(-hw, -hd), Bp = P(hw, -hd), C = P(hw, hd), D = P(-hw, hd);
  const V = (p, y) => ({ x: p.x, y, z: p.z });
  const n1 = { x: -s, y: 0, z: c }, n2 = { x: c, y: 0, z: s };
  const y1 = y0 + h;
  addQuad(B, V(A, y0), V(Bp, y0), V(Bp, y1), V(A, y1), UV_PLAIN, { x: -n1.x, y: 0, z: -n1.z }, col);
  addQuad(B, V(Bp, y0), V(C, y0), V(C, y1), V(Bp, y1), UV_PLAIN, n2, col);
  addQuad(B, V(C, y0), V(D, y0), V(D, y1), V(C, y1), UV_PLAIN, n1, col);
  addQuad(B, V(D, y0), V(A, y0), V(A, y1), V(D, y1), UV_PLAIN, { x: -n2.x, y: 0, z: -n2.z }, col);
  addQuad(B, V(A, y1), V(Bp, y1), V(C, y1), V(D, y1), UV_PLAIN, UP, col.clone().multiplyScalar(0.85));
}
function addBuilding(cx, cz, w, d, h, ang, hex, collide, vi, faceN) {
  const B = B_bld[vi || 0];
  const c = Math.cos(ang), s = Math.sin(ang);
  const P = (lx, lz) => ({ x: cx + lx * c - lz * s, z: cz + lx * s + lz * c });
  const hw = w / 2, hd = d / 2;
  const A = P(-hw, -hd), Bp = P(hw, -hd), C = P(hw, hd), D = P(-hw, hd);
  const col = _c.setHex(hex).multiplyScalar(rand(0.86, 1.06)).clone();
  const y1 = h, y0 = 0;
  const uw = Math.max(1, Math.round(w / 3.4)), ud = Math.max(1, Math.round(d / 3.4));
  const V = (p, y) => ({ x: p.x, y, z: p.z });
  const n1 = { x: -s, y: 0, z: c }, n2 = { x: c, y: 0, z: s };
  addQuad(B, V(A, y0), V(Bp, y0), V(Bp, y1), V(A, y1), [[0, 0], [uw, 0], [uw, 1], [0, 1]], { x: -n1.x, y: 0, z: -n1.z }, col);
  addQuad(B, V(Bp, y0), V(C, y0), V(C, y1), V(Bp, y1), [[0, 0], [ud, 0], [ud, 1], [0, 1]], n2, col);
  addQuad(B, V(C, y0), V(D, y0), V(D, y1), V(C, y1), [[0, 0], [uw, 0], [uw, 1], [0, 1]], n1, col);
  addQuad(B, V(D, y0), V(A, y0), V(A, y1), V(D, y1), [[0, 0], [ud, 0], [ud, 1], [0, 1]], { x: -n2.x, y: 0, z: -n2.z }, col);
  addQuad(B, V(A, y1), V(Bp, y1), V(C, y1), V(D, y1), [[0.9, 0.9], [0.99, 0.9], [0.99, 0.99], [0.9, 0.99]], UP, col.clone().multiplyScalar(0.8));
  /* roof props (seeded): water tank / AC unit / satellite dish */
  const r1 = hash01(cx + 3.1, cz - 7.7);
  if (r1 < 0.55) {
    const tx = cx + (hash01(cx, cz + 1.3) - 0.5) * w * 0.4, tz = cz + (hash01(cx + 9.2, cz) - 0.5) * d * 0.4;
    if (r1 < 0.3) addBox(B, tx, tz, 1.5, 1.5, 1.5, ang, h, new THREE.Color(0x3a4148));
    else if (r1 < 0.45) addBox(B, tx, tz, 1.0, 0.6, 0.8, ang, h, new THREE.Color(0xb9bcbe));
    else { addBox(B, tx, tz, 0.12, 1.0, 0.12, ang, h, new THREE.Color(0x555555)); addBox(B, tx, tz, 0.9, 0.12, 0.9, ang + 0.6, h + 0.9, new THREE.Color(0xd8d8d8)); }
  }
  /* balcony slab on the street-facing facade (faceN) when known, else a seeded face — plus a ground-floor awning strip */
  const r2 = hash01(cx - 5.5, cz + 2.2);
  if (r2 < 0.4 && h > 8) {
    const face = faceN ? ((n2.x * faceN.x + n2.z * faceN.z) >= 0 ? 1 : -1) : (r2 < 0.2 ? -1 : 1);
    const bc = P(0, face * (hd + 0.45));
    addBox(B, bc.x, bc.z, Math.min(w * 0.7, 4), 0.22, 0.9, ang, h * 0.55, _c.setHex(hex).multiplyScalar(0.9).clone());
  }
  if (r2 > 0.7) {
    const ac = P(0, -(hd + 0.5));
    addBox(B, ac.x, ac.z, w * 0.8, 0.16, 1.0, ang, 3.3, new THREE.Color(0x7a3f3a));
  }
  if (collide !== false) {
    const o = { x: cx, z: cz, hw, hd, cos: c, sin: s, h };
    obbs.push(o); bAdd(o);
  }
}

const placed = [];
function placeBuilding(cx, cz, w, d, h, ang, faceN) {
  for (const o of bNear(cx, cz, 26)) {
    if (Math.hypot(o.x - cx, o.z - cz) < (Math.max(o.hw, o.hd) + Math.max(w, d)) * 0.6) return false;
  }
  /* one centre road check (half the footprint + margin) instead of 4 corner
     checks — the old 4-call version cost ~4.4 s on the 458 km network. */
  const nr = nearestRoad(cx, cz, 60);
  if (nr && nr.edge < Math.max(w, d) / 2 + 0.5) return false;
  const vi = Math.floor(hash01(cx, cz) * FACADE_VARIANTS.length) % FACADE_VARIANTS.length;
  addBuilding(cx, cz, w, d, h, ang, pick(WALLS_OK), true, vi, faceN);
  if (Math.random() < 0.35) {
    const sw2 = w * rand(0.3, 0.55), sd2 = d * rand(0.3, 0.55);
    addBuilding(cx + rand(-w * 0.2, w * 0.2), cz + rand(-d * 0.2, d * 0.2), sw2, sd2, h + rand(1.6, 3.4), ang, pick(WALLS_OK), false, vi, faceN);
  }
  placed.push(1);
  return true;
}

/* Landmark footprints — no generic buildings inside these (their own models
   go up in the landmarks section below). Rects are {x, z, hw, hd, ang}. */
const LANDMARK_CLEAR = [
  { x: 21.8, z: -603.2, hw: 42, hd: 32, ang: 0 },      // مول الشيشيني
  { x: 66.8, z: 375.8, hw: 30, hd: 14, ang: 0 },       // محطة القطار
  { x: -2025.1, z: 1739.0, hw: 110, hd: 90, ang: 0 },  // الموقف الجديد
  { x: 1182.1, z: -1151.0, hw: 32, hd: 45, ang: 0 },   // مسجد الشامي (hd covers the walled saha)
  { x: -543.0, z: -73.0, hw: 48, hd: 46, ang: 0 },     // مسجد المتولي
  { x: 420, z: 1320, hw: 85, hd: 65, ang: 0 },         // ستاد غزل المحلة
  { x: 353.1, z: 1260.2, hw: 12, hd: 12, ang: 0 },     // برج الساعة
  { x: 209.9, z: 210.0, hw: 55, hd: 45, ang: 0 },      // ميدان طلعت حرب
  { x: -524.9, z: 851.2, hw: 30, hd: 90, ang: 0 },     // ميدان الشون + flyover
  { x: -1488.7, z: 2398.7, hw: 22, hd: 10, ang: 0 }    // محطة منشية البكري
];
function inClearRect(x, z) {
  for (const r of LANDMARK_CLEAR) {
    const dx = x - r.x, dz = z - r.z;
    const c = Math.cos(-r.ang), s = Math.sin(-r.ang);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < r.hw + 8 && Math.abs(lz) < r.hd + 8) return true;
  }
  return false;
}

for (const L of LINES) {
  if (L.cls === 'footway') continue;
  const half = L.w / 2;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 6) continue;
    const ang = Math.atan2(b.x - a.x, b.z - a.z);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    const step = 20;   // was 13: 458 km of streets → ~34k attempts instead of ~66k
    const n = Math.max(1, Math.floor(segLen / step));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      for (const side of [1, -1]) {
        if (Math.random() < 0.2) continue;
        const d = rand(9, 15), w = rand(9, 17);
        const off = half + 3.2 + d / 2 + 0.4;
        const cx = px + nx * side * off, cz = pz + nz * side * off;
        if (inClearRect(cx, cz)) continue;
        /* height classes: 2-storey houses mixed between the towers */
        const hr = hash01(cx + 11.7, cz - 4.4);
        const h = hr < 0.30 ? rand(6.5, 8.5) : hr < 0.75 ? rand(9, 14) : rand(15, 24);
        placeBuilding(cx, cz, w, d, h, ang, { x: -nx * side, z: -nz * side });
      }
    }
  }
}

let matWindowEmissive = FACADE_VARIANTS.map((p, i) => new THREE.MeshStandardMaterial({
  map: texFacades[i], emissiveMap: texEmissives[i], emissive: new THREE.Color(0xffc98a),
  emissiveIntensity: 1.1, vertexColors: true, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide
}));
for (let i = 0; i < B_bld.length; i++) scene.add(new THREE.Mesh(toGeom(B_bld[i]), matWindowEmissive[i]));

/* ------------------------------------------------------------------ lamps, palms, kiosks */
const B_pole = newBuf(false), B_bulb = newBuf(false), B_trunk = newBuf(false), B_leaf = newBuf(false);
let matLampBulb = null;

function addPole(x, z, h) {
  const r = 0.11;
  addQuad(B_pole, { x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: h, z: z - r }, { x: x - r, y: h, z: z - r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: -1 }, null);
  addQuad(B_pole, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }, { x: x - r, y: h, z: z + r }, { x: x + r, y: h, z: z + r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: 1 }, null);
  addQuad(B_pole, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x + r, y: h, z: z + r }, { x: x + r, y: h, z: z - r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 1, y: 0, z: 0 }, null);
  addQuad(B_pole, { x: x - r, y: 0, z: z + r }, { x: x - r, y: 0, z: z - r }, { x: x - r, y: h, z: z - r }, { x: x - r, y: h, z: z + r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: -1, y: 0, z: 0 }, null);
  const s = 0.42;
  addQuad(B_bulb, { x: x - s, y: h, z: z - s }, { x: x + s, y: h, z: z - s }, { x: x + s, y: h + 0.25, z: z - s }, { x: x - s, y: h + 0.25, z: z - s }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: -1 }, null);
  addQuad(B_bulb, { x: x + s, y: h, z: z + s }, { x: x - s, y: h, z: z + s }, { x: x - s, y: h + 0.25, z: z + s }, { x: x + s, y: h + 0.25, z: z + s }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: 1 }, null);
  addQuad(B_bulb, { x: x - s, y: h + 0.25, z: z - s }, { x: x + s, y: h + 0.25, z: z - s }, { x: x + s, y: h + 0.25, z: z + s }, { x: x - s, y: h + 0.25, z: z + s }, [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
}

function addPalm(x, z) {
  const h = rand(4.5, 7), r = 0.22;
  addQuad(B_trunk, { x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: h, z: z - r }, { x: x - r, y: h, z: z - r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: -1 }, null);
  addQuad(B_trunk, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }, { x: x - r, y: h, z: z + r }, { x: x + r, y: h, z: z + r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: 1 }, null);
  const R = rand(2.1, 2.9);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand(-0.2, 0.2);
    const ex = x + Math.cos(a) * R, ez = z + Math.sin(a) * R;
    addQuad(B_leaf, { x: x, y: h + 0.5, z: z }, { x: ex, y: h - 0.55, z: ez }, { x: ex * 0.98 + 0.2, y: h - 0.95, z: ez }, { x: x, y: h + 0.1, z: z }, [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
  }
}

for (const L of LINES) {
  const half = L.w / 2;
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4) continue;
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    const n = Math.max(1, Math.floor(segLen / 26));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      const side = k % 2 ? 1 : -1;
      const off = half + 1.5;
      addPole(px + nx * side * off, pz + nz * side * off, rand(4.6, 5.6));
      if (L.w >= 15 && Math.random() < 0.55) {
        addPalm(px - nx * side * (half + 1.4), pz - nz * side * (half + 1.4));
      }
    }
    run += segLen;
  }
}

scene.add(new THREE.Mesh(toGeom(B_pole), new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.6, metalness: 0.35 })));
matLampBulb = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
scene.add(new THREE.Mesh(toGeom(B_bulb), matLampBulb));
scene.add(new THREE.Mesh(toGeom(B_trunk), new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 1 })));
scene.add(new THREE.Mesh(toGeom(B_leaf), new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 1, side: THREE.DoubleSide })));

/* ------------------------------------------------------------------ tuk-tuk */
const matYellow = new THREE.MeshStandardMaterial({ color: 0xf2c245, roughness: 0.45, metalness: 0.25 });
const matBlue = new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.5, metalness: 0.2 });
const matDark = new THREE.MeshStandardMaterial({ color: 0x1e2129, roughness: 0.55, metalness: 0.3 });
const matGlass = new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.15, metalness: 0.6 });
const matTyre = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.95 });
const matHead = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
const matTail = new THREE.MeshBasicMaterial({ color: 0xff4b3a });

function boxMesh(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}
/* extra shared materials for the remodel (all reused, no per-part materials) */
const matChrome = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.25, metalness: 0.8 });
const matAmber = new THREE.MeshBasicMaterial({ color: 0xffa726 });
const matShirt = new THREE.MeshStandardMaterial({ color: 0xe6dcc3, roughness: 0.9 });
const matSkin = new THREE.MeshStandardMaterial({ color: 0x9a7550, roughness: 0.9 });
const matSeat = new THREE.MeshStandardMaterial({ color: 0x8d2f2f, roughness: 0.9 });
const matSeatBack = new THREE.MeshStandardMaterial({ color: 0x6f2424, roughness: 0.9 });

function cylMesh(r, len, mat, x, y, z, rx, ry, rz, seg) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 10), mat);
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  if (ry) m.rotation.y = ry;
  if (rz) m.rotation.z = rz;
  return m;
}
/* wheels: tyre + chrome hub + dark cap. Hub/cap are children with NO own
   rotation, so they inherit the tyre's axle orientation and spin with it
   (updatePlayer still just sets wF/wL/wR.rotation.x = wheelSpin). */
function makeWheel(r, w) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), matTyre);
  m.rotation.z = Math.PI / 2;
  m.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.48, w + 0.05, 10), matChrome));
  m.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.18, r * 0.18, w + 0.09, 8), matDark));
  return m;
}

/* side livery decal: "TOKTUK / المحلة" on a transparent canvas texture,
   one texture shared by both side planes */
const texDecal = makeTex(256, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#1e2129';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 32px Arial';
  g.fillText('TOKTUK', w / 2, h / 2 - 10);
  g.font = 'bold 22px Arial';
  g.fillText('المحلة', w / 2, h / 2 + 18);
});
const matDecal = new THREE.MeshBasicMaterial({ map: texDecal, transparent: true });

const tuktuk = new THREE.Group();
/* --- body shell: blue skirt, yellow waist band, rear cabin (same footprint) --- */
tuktuk.add(boxMesh(1.5, 0.5, 2.9, matBlue, 0, 0.55, 0));
tuktuk.add(boxMesh(1.56, 0.34, 2.96, matYellow, 0, 0.86, 0));
tuktuk.add(boxMesh(1.44, 0.9, 1.62, matYellow, 0, 1.45, -0.52));
/* cabin side windows + black side stripes */
tuktuk.add(boxMesh(0.02, 0.5, 1.0, matGlass, -0.73, 1.5, -0.55));
tuktuk.add(boxMesh(0.02, 0.5, 1.0, matGlass, 0.73, 1.5, -0.55));
tuktuk.add(boxMesh(0.02, 0.1, 2.9, matDark, -0.79, 1.02, 0));
tuktuk.add(boxMesh(0.02, 0.1, 2.9, matDark, 0.79, 1.02, 0));
/* side decals (planes face outward, text reads correctly from each side) */
const decL = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.28), matDecal);
decL.position.set(-0.795, 0.84, -0.3); decL.rotation.y = -Math.PI / 2; tuktuk.add(decL);
const decR = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.28), matDecal);
decR.position.set(0.795, 0.84, -0.3); decR.rotation.y = Math.PI / 2; tuktuk.add(decR);
/* --- curved canopy: three angled segments faking the Bajaj roof curve --- */
const canRear = boxMesh(1.6, 0.1, 0.75, matYellow, 0, 1.97, -1.02);
canRear.rotation.x = -0.12; tuktuk.add(canRear);
tuktuk.add(boxMesh(1.6, 0.1, 0.8, matYellow, 0, 2.02, -0.35));
const canFront = boxMesh(1.6, 0.1, 0.7, matYellow, 0, 1.96, 0.18);
canFront.rotation.x = 0.28; tuktuk.add(canFront);
const canLip = boxMesh(1.62, 0.06, 0.1, matYellow, 0, 1.88, 0.5);
canLip.rotation.x = 0.28; tuktuk.add(canLip);
tuktuk.add(boxMesh(0.08, 0.08, 1.9, matDark, -0.66, 1.94, -0.5));
tuktuk.add(boxMesh(0.08, 0.08, 1.9, matDark, 0.66, 1.94, -0.5));
/* --- driver cockpit: dashboard cowl + seat base --- */
tuktuk.add(boxMesh(1.34, 0.42, 0.8, matYellow, 0, 1.12, 1.02));
tuktuk.add(boxMesh(1.2, 0.06, 0.7, matBlue, 0, 1.02, -0.7));
/* --- windshield: tinted panel tilted back, framed by dark A-pillars + rails --- */
const shield = boxMesh(1.24, 0.6, 0.05, matGlass, 0, 1.55, 0.38);
shield.rotation.x = -0.1; tuktuk.add(shield);
const pilL = boxMesh(0.08, 0.66, 0.08, matDark, -0.64, 1.55, 0.36);
pilL.rotation.x = -0.1; tuktuk.add(pilL);
const pilR = boxMesh(0.08, 0.66, 0.08, matDark, 0.64, 1.55, 0.36);
pilR.rotation.x = -0.1; tuktuk.add(pilR);
const railTop = boxMesh(1.36, 0.08, 0.08, matDark, 0, 1.86, 0.34);
railTop.rotation.x = -0.1; tuktuk.add(railTop);
tuktuk.add(boxMesh(1.36, 0.08, 0.1, matDark, 0, 1.24, 0.41));
/* --- handlebar with grips + stem --- */
tuktuk.add(cylMesh(0.035, 1.0, matChrome, 0, 1.32, 0.62, 0, 0, Math.PI / 2));
tuktuk.add(cylMesh(0.05, 0.2, matDark, -0.45, 1.32, 0.62, 0, 0, Math.PI / 2));
tuktuk.add(cylMesh(0.05, 0.2, matDark, 0.45, 1.32, 0.62, 0, 0, Math.PI / 2));
tuktuk.add(cylMesh(0.04, 0.3, matChrome, 0, 1.18, 0.6, 0.25));
tuktuk.add(boxMesh(0.12, 0.08, 0.12, matDark, 0, 1.32, 0.62));
/* --- front fork (twin chrome legs, raked) + two-piece front fender --- */
tuktuk.add(cylMesh(0.045, 0.76, matChrome, -0.09, 0.68, 1.08, -0.28));
tuktuk.add(cylMesh(0.045, 0.76, matChrome, 0.09, 0.68, 1.08, -0.28));
const fenF = boxMesh(0.5, 0.06, 0.5, matBlue, 0, 0.7, 1.38);
fenF.rotation.x = -0.4; tuktuk.add(fenF);
const fenR = boxMesh(0.5, 0.06, 0.45, matBlue, 0, 0.7, 1.0);
fenR.rotation.x = 0.35; tuktuk.add(fenR);
/* --- sloped front apron: nose + grille + single round headlamp + indicators --- */
tuktuk.add(boxMesh(1.5, 0.16, 0.3, matDark, 0, 0.5, 1.5));
const nose = boxMesh(1.2, 0.42, 0.5, matYellow, 0, 0.86, 1.36);
nose.rotation.x = -0.18; tuktuk.add(nose);
tuktuk.add(boxMesh(1.56, 0.1, 0.34, matDark, 0, 1.02, 1.44));
const grille = boxMesh(0.72, 0.24, 0.06, matDark, 0, 0.92, 1.58);
grille.rotation.x = -0.18; tuktuk.add(grille);
const slat1 = boxMesh(0.62, 0.035, 0.02, matChrome, 0, 0.88, 1.615);
slat1.rotation.x = -0.18; tuktuk.add(slat1);
const slat2 = boxMesh(0.62, 0.035, 0.02, matChrome, 0, 0.97, 1.615);
slat2.rotation.x = -0.18; tuktuk.add(slat2);
tuktuk.add(boxMesh(0.34, 0.2, 0.18, matYellow, 0, 1.16, 1.47));
tuktuk.add(cylMesh(0.15, 0.07, matChrome, 0, 1.2, 1.58, Math.PI / 2));
const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), matHead);
headlamp.position.set(0, 1.2, 1.62); tuktuk.add(headlamp);
const indL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), matAmber);
indL.position.set(-0.52, 1.02, 1.6); tuktuk.add(indL);
const indR = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), matAmber);
indR.position.set(0.52, 1.02, 1.6); tuktuk.add(indR);
/* --- rear bench seat + backrest + rear window + tail lights + plate --- */
tuktuk.add(boxMesh(1.14, 0.5, 1.1, matSeat, 0, 1.05, -0.85));
tuktuk.add(boxMesh(1.14, 0.08, 1.1, matSeatBack, 0, 1.32, -0.85));
tuktuk.add(boxMesh(1.14, 0.42, 0.12, matSeatBack, 0, 1.5, -1.22));
tuktuk.add(boxMesh(1.2, 0.72, 0.08, matDark, 0, 1.42, -1.34));
tuktuk.add(boxMesh(0.5, 0.5, 0.06, matGlass, 0, 1.42, -1.3));
tuktuk.add(boxMesh(1.16, 0.08, 0.1, matDark, 0, 1.82, -1.32));
const tl1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), matTail); tl1.position.set(-0.52, 0.9, -1.47); tuktuk.add(tl1);
const tl2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), matTail); tl2.position.set(0.52, 0.9, -1.47); tuktuk.add(tl2);
tuktuk.add(boxMesh(1.4, 0.14, 0.16, matDark, 0, 0.42, -1.48));
tuktuk.add(boxMesh(0.42, 0.14, 0.04, matHead, 0, 0.66, -1.5));
/* --- mirrors on stalks (chrome heads) --- */
const stalkL = boxMesh(0.05, 0.05, 0.4, matDark, -0.82, 1.66, 0.48);
stalkL.rotation.y = -0.75; tuktuk.add(stalkL);
const stalkR = boxMesh(0.05, 0.05, 0.4, matDark, 0.82, 1.66, 0.48);
stalkR.rotation.y = 0.75; tuktuk.add(stalkR);
tuktuk.add(boxMesh(0.06, 0.16, 0.22, matChrome, -0.95, 1.66, 0.62));
tuktuk.add(boxMesh(0.06, 0.16, 0.22, matChrome, 0.95, 1.66, 0.62));
/* --- exhaust: pipe + muffler + chrome tip --- */
const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 6), matDark);
pipe.rotation.x = Math.PI / 2; pipe.position.set(0.5, 0.45, -1.42); tuktuk.add(pipe);
tuktuk.add(cylMesh(0.09, 0.4, matDark, 0.5, 0.42, -1.3, Math.PI / 2));
tuktuk.add(cylMesh(0.055, 0.12, matChrome, 0.5, 0.42, -1.58, Math.PI / 2));
/* --- wheels (same centres / radii as before) --- */
const wF = makeWheel(0.33, 0.22); wF.position.set(0, 0.33, 1.18); tuktuk.add(wF);
const wL = makeWheel(0.34, 0.24); wL.position.set(-0.7, 0.34, -0.95); tuktuk.add(wL);
const wR = makeWheel(0.34, 0.24); wR.position.set(0.7, 0.34, -0.95); tuktuk.add(wR);
/* --- driver: galabeya shirt, arms to the handlebar, face + flat cap --- */
const driver = new THREE.Group();
driver.add(boxMesh(0.42, 0.52, 0.3, matShirt, 0, 0, 0));
const armL = boxMesh(0.1, 0.1, 0.55, matShirt, -0.17, 0.1, 0.24);
armL.rotation.x = 0.35; driver.add(armL);
const armR = boxMesh(0.1, 0.1, 0.55, matShirt, 0.17, 0.1, 0.24);
armR.rotation.x = 0.35; driver.add(armR);
const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), matSkin);
dHead.position.set(0, 0.38, 0); driver.add(dHead);
const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), matDark);
eyeL.position.set(-0.06, 0.42, 0.14); driver.add(eyeL);
const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), matDark);
eyeR.position.set(0.06, 0.42, 0.14); driver.add(eyeR);
driver.add(boxMesh(0.13, 0.03, 0.02, matDark, 0, 0.325, 0.148));
const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 10), matDark);
cap.position.set(0, 0.51, 0); driver.add(cap);
driver.add(boxMesh(0.2, 0.02, 0.1, matDark, 0, 0.5, 0.15));
driver.position.set(-0.34, 1.36, 0.28);
tuktuk.add(driver);
const passenger = new THREE.Group();
passenger.add(boxMesh(0.44, 0.54, 0.3, new THREE.MeshStandardMaterial({ color: 0x3d5a7a, roughness: 0.9 }), 0, 0, 0));
const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshStandardMaterial({ color: 0xa8835c, roughness: 0.9 }));
pHead.position.set(0, 0.4, 0); passenger.add(pHead);
passenger.position.set(0.34, 1.3, -0.7);
passenger.visible = false;
tuktuk.add(passenger);

const shadowTex = makeTex(64, 64, (g, w, h) => {
  const rg = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  rg.addColorStop(0, 'rgba(0,0,0,.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(0, 0, w, h);
});
const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
blob.rotation.x = -Math.PI / 2;
blob.position.y = 0.24;
tuktuk.add(blob);

const headLight = new THREE.SpotLight(0xffe6b0, 22, 42, 0.55, 0.5, 1.4);
headLight.position.set(0, 1.1, 1.5);
headLight.target.position.set(0, 0, 12);
tuktuk.add(headLight);
tuktuk.add(headLight.target);
scene.add(tuktuk);

/* ------------------------------------------------------------------ traffic + peds */
const lineLen = LINES.map((L) => {
  let s = 0;
  const cum = [0];
  for (let i = 0; i < L.pts.length - 1; i++) {
    s += Math.hypot(L.pts[i + 1].x - L.pts[i].x, L.pts[i + 1].z - L.pts[i].z);
    cum.push(s);
  }
  return { total: s, cum };
});
function lineAt(li, dist) {
  const L = LINES[li], M = lineLen[li];
  const d = ((dist % M.total) + M.total) % M.total;
  let i = 0;
  while (i < M.cum.length - 2 && M.cum[i + 1] < d) i++;
  const a = L.pts[i], b = L.pts[i + 1];
  const segLen = M.cum[i + 1] - M.cum[i] || 1;
  const t = (d - M.cum[i]) / segLen;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), ang: Math.atan2(b.x - a.x, b.z - a.z) };
}
const drivable = [];
for (let i = 0; i < LINES.length; i++) if (LINES[i].w >= 9 && lineLen[i].total > 30) drivable.push(i);

const CAR_COLS = [0xdfe6ee, 0xe8dfc8, 0xcfe0d6, 0xd9534f, 0x2f6fb0, 0x8d8f96, 0xd9a13c, 0x6d7f6a];
const PED_COLS = [0x8e4b3f, 0x2f5f4a, 0x3c4f7a, 0x8a6a33, 0x4a4a52, 0x7a3f6a, 0xb98a4a];

function boxInto(B, cx, cy, cz, w, h, d, hex) {
  const col = new THREE.Color(hex);
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const V = (x, y, z) => ({ x, y, z });
  const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
  addQuad(B, V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), UV, { x: 0, y: 0, z: 1 }, col);
  addQuad(B, V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), UV, { x: 0, y: 0, z: -1 }, col);
  addQuad(B, V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), UV, { x: 1, y: 0, z: 0 }, col);
  addQuad(B, V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), UV, { x: -1, y: 0, z: 0 }, col);
  addQuad(B, V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), UV, UP, col);
}

/* one merged car geometry, drawn as a single InstancedMesh */
const carB = newBuf(true);
boxInto(carB, 0, 0.62, 0, 1.75, 0.62, 4.1, 0xffffff);
boxInto(carB, 0, 1.16, -0.15, 1.6, 0.56, 1.9, 0x2a3340);
boxInto(carB, -0.82, 0.32, 1.3, 0.3, 0.64, 0.64, 0x14151a);
boxInto(carB, 0.82, 0.32, 1.3, 0.3, 0.64, 0.64, 0x14151a);
boxInto(carB, -0.82, 0.32, -1.3, 0.3, 0.64, 0.64, 0x14151a);
boxInto(carB, 0.82, 0.32, -1.3, 0.3, 0.64, 0.64, 0x14151a);
boxInto(carB, -0.58, 0.72, 2.06, 0.34, 0.16, 0.06, 0xfff0c0);
boxInto(carB, 0.58, 0.72, 2.06, 0.34, 0.16, 0.06, 0xfff0c0);
boxInto(carB, -0.58, 0.72, -2.06, 0.3, 0.14, 0.06, 0xff4b3a);
boxInto(carB, 0.58, 0.72, -2.06, 0.3, 0.14, 0.06, 0xff4b3a);
const CAR_N = 460;
const carMesh = new THREE.InstancedMesh(toGeom(carB), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }), CAR_N);
carMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
carMesh.frustumCulled = false;
scene.add(carMesh);

const dummy = new THREE.Object3D();
const _cc = new THREE.Color();
/* y = vertical bob offset, rz = sideways tilt, sxz = horizontal girth scale.
   All three default to the old behaviour, so existing callers are untouched. */
function setInst(mesh, i, x, z, ang, scaleY, y, rz, sxz) {
  dummy.position.set(x, y || 0, z);
  dummy.rotation.set(0, ang, rz || 0);
  dummy.scale.set(sxz || 1, scaleY || 1, sxz || 1);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
}
for (let i = 0; i < CAR_N; i++) {
  _cc.setHex(pick(CAR_COLS)).multiplyScalar(rand(0.85, 1.1));
  carMesh.setColorAt(i, _cc);
}
carMesh.instanceColor.needsUpdate = true;

/* AI traffic */
const cars = [];
for (let i = 0; i < 22; i++) {
  const li = pick(drivable);
  cars.push({ idx: i, li, d: rand(0, lineLen[li].total), speed: rand(4, 8), dir: Math.random() < 0.5 ? 1 : -1 });
}
let PARK_N = 0;
(function parkCars() {
  const cand = [];
  for (const L of LINES) {
    if (L.w < 9) continue;
    const half = L.w / 2;
    for (let i = 0; i < L.pts.length - 1; i++) {
      const p0 = L.pts[i], p1 = L.pts[i + 1];
      const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      if (segLen < 10) continue;
      const n = Math.max(1, Math.floor(segLen / 42));
      for (let k = 0; k < n; k++) {
        if (Math.random() < 0.35) continue;
        const t = (k + 0.5) / n;
        const px = lerp(p0.x, p1.x, t), pz = lerp(p0.z, p1.z, t);
        const nx = -(p1.z - p0.z) / segLen, nz = (p1.x - p0.x) / segLen;
        const side = Math.random() < 0.5 ? 1 : -1;
        const off = half - 1.35;
        const ang = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        cand.push([px + nx * side * off, pz + nz * side * off, side > 0 ? ang + Math.PI : ang]);
      }
    }
  }
  for (let i = cand.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
  let slot = 22;
  for (const c of cand) {
    if (slot >= CAR_N) break;
    setInst(carMesh, slot, c[0], c[1], c[2]);
    slot++; PARK_N++;
  }
  carMesh.instanceMatrix.needsUpdate = true;
})();

/* ------------------------------------------------------------------ face atlas (Phase 6)
   One 896x128 canvas = 7 cells of 128px: 6 face variants + a plain-skin cell
   (cell 6) for the sides/back/top of the head. Faces are bold and simple so
   they read at 2-5 m. Each variant gets its own head InstancedMesh (same
   texture, different front-face UVs) so instancing is kept. Skin tones vary
   both in the drawings and via a per-instance tint. */
const FACE_VARIANTS = 6, FACE_CELL = 128, FACE_CELLS = 7;
const FACE_SKINS = ['#c98e6a', '#a8764f', '#8a5a3b', '#e0ac82', '#b57a52', '#d9a06f'];
const texFace = (() => {
  const c = document.createElement('canvas');
  c.width = FACE_CELL * FACE_CELLS; c.height = FACE_CELL;
  const g = c.getContext('2d');
  const cell = (v) => v * FACE_CELL;
  function features(x0, skin, opts) {
    const o = opts || {};
    g.fillStyle = skin; g.fillRect(x0, 0, FACE_CELL, FACE_CELL);
    if (o.hijab) {
      g.fillStyle = o.hijab;
      g.fillRect(x0, 0, FACE_CELL, 40);
      g.fillRect(x0, 0, 20, FACE_CELL); g.fillRect(x0 + FACE_CELL - 20, 0, 20, FACE_CELL);
      g.beginPath(); g.ellipse(x0 + 64, 70, 44, 52, 0, 0, TAU); g.fillStyle = skin; g.fill();
    }
    if (o.hair) { // long hair down both sides (woman, no hijab)
      g.fillStyle = o.hair;
      g.fillRect(x0, 0, FACE_CELL, 26);
      g.fillRect(x0, 0, 22, FACE_CELL); g.fillRect(x0 + FACE_CELL - 22, 0, 22, FACE_CELL);
    }
    if (o.topHair) { g.fillStyle = o.topHair; g.fillRect(x0, 0, FACE_CELL, 24); }
    if (o.cap) { // cap: band + brim across the forehead
      g.fillStyle = o.cap; g.fillRect(x0, 6, FACE_CELL, 24);
      g.beginPath(); g.ellipse(x0 + 64, 34, 62, 10, 0, 0, TAU); g.fill();
    }
    if (o.beard) { // beard: jaw fill, mouth drawn over it
      g.fillStyle = o.beard;
      g.beginPath(); g.moveTo(x0 + 22, 84); g.lineTo(x0 + 106, 84);
      g.lineTo(x0 + 106, 122); g.quadraticCurveTo(x0 + 64, 132, x0 + 22, 122);
      g.closePath(); g.fill();
    }
    // eyebrows
    g.strokeStyle = '#241a12'; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0 + 36, 46); g.lineTo(x0 + 56, 43); g.stroke();
    g.beginPath(); g.moveTo(x0 + 72, 43); g.lineTo(x0 + 92, 46); g.stroke();
    // eyes: big and dark, with a white glint
    g.fillStyle = '#1c1410';
    g.beginPath(); g.ellipse(x0 + 46, 60, 8, 10, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(x0 + 82, 60, 8, 10, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(x0 + 49, 57, 2.5, 0, TAU); g.fill();
    g.beginPath(); g.arc(x0 + 85, 57, 2.5, 0, TAU); g.fill();
    if (o.glasses) {
      g.strokeStyle = '#22201e'; g.lineWidth = 4;
      g.beginPath(); g.arc(x0 + 46, 60, 15, 0, TAU); g.stroke();
      g.beginPath(); g.arc(x0 + 82, 60, 15, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(x0 + 61, 60); g.lineTo(x0 + 67, 60); g.stroke();
    }
    // mouth / mustache
    if (o.mustache) {
      g.fillStyle = o.mustache;
      g.beginPath(); g.ellipse(x0 + 64, 88, 22, 7, 0, 0, TAU); g.fill();
    }
    g.strokeStyle = o.beard ? '#e8b08a' : '#7a3b2e'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.arc(x0 + 64, 98, 14, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  }
  features(cell(0), FACE_SKINS[0], { mustache: '#241a12', topHair: '#241a12' });          // man, mustache
  features(cell(1), FACE_SKINS[1], { hijab: '#2f5f6e' });                                  // woman, hijab
  features(cell(2), FACE_SKINS[2], { cap: '#b03a2e', topHair: '#1c1410' });                // man, cap
  features(cell(3), FACE_SKINS[3], { beard: '#3a2a1a', topHair: '#3a2a1a' });              // bearded man
  features(cell(4), FACE_SKINS[4], { mustache: '#8a8a86', glasses: true, topHair: '#8a8a86' }); // older man, glasses
  features(cell(5), FACE_SKINS[5], { hair: '#241a12' });                                   // woman, long hair
  g.fillStyle = FACE_SKINS[0]; g.fillRect(cell(6), 0, FACE_CELL, FACE_CELL); // plain skin cell
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
})();
/* Head box with per-face UVs: front face maps to one atlas cell, the other
   faces map to the plain-skin cell. Same dims as the old head box
   (0.3 x 0.32 x 0.3, centred at y 1.52); vertex colour is white so the
   texture shows its true colours. UVs are inset 2px to avoid cell bleed. */
function makeHeadGeom(variant) {
  const B = newBuf(true);
  const u0 = (variant * FACE_CELL + 2) / (FACE_CELL * FACE_CELLS);
  const u1 = ((variant + 1) * FACE_CELL - 2) / (FACE_CELL * FACE_CELLS);
  const s0 = (6 * FACE_CELL + 2) / (FACE_CELL * FACE_CELLS);
  const s1 = (7 * FACE_CELL - 2) / (FACE_CELL * FACE_CELLS);
  const v0 = 2 / FACE_CELL, v1 = (FACE_CELL - 2) / FACE_CELL;
  const F = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; // face cell
  const S = [[s0, v0], [s1, v0], [s1, v1], [s0, v1]]; // plain skin
  const white = new THREE.Color(0xffffff);
  const cx = 0, cy = 1.52, cz = 0, w = 0.3, h = 0.32, d = 0.3;
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const V = (x, y, z) => ({ x, y, z });
  addQuad(B, V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), F, { x: 0, y: 0, z: 1 }, white);
  addQuad(B, V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), S, { x: 0, y: 0, z: -1 }, white);
  addQuad(B, V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), S, { x: 1, y: 0, z: 0 }, white);
  addQuad(B, V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), S, { x: -1, y: 0, z: 0 }, white);
  addQuad(B, V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), S, UP, white);
  return toGeom(B);
}

/* pedestrians: bodies tinted + heads fixed */
const pedB = newBuf(true);
boxInto(pedB, 0, 0.78, 0, 0.44, 1.2, 0.32, 0xffffff);
const PED_N = 44;
const pedMesh = new THREE.InstancedMesh(toGeom(pedB), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), PED_N);
/* One head InstancedMesh per face variant (Phase 6) — still instanced, just
   split by variant since a single InstancedMesh shares one geometry/UV set. */
const headMeshes = [];
for (let v = 0; v < FACE_VARIANTS; v++) {
  const m = new THREE.InstancedMesh(makeHeadGeom(v), new THREE.MeshStandardMaterial({ map: texFace, vertexColors: true, roughness: 0.9 }), PED_N);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  scene.add(m);
  headMeshes.push(m);
}
pedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pedMesh.frustumCulled = false;
scene.add(pedMesh);
const HEAD_TINTS = [0xffffff, 0xf2ddd0, 0xe8c8a8, 0xdfc0a0];
for (let i = 0; i < PED_N; i++) {
  _cc.setHex(pick(PED_COLS));
  pedMesh.setColorAt(i, _cc);
  for (const m of headMeshes) m.setColorAt(i, new THREE.Color(0xffffff));
  setInst(pedMesh, i, 0, -3000, 0);
  for (const m of headMeshes) setInst(m, i, 0, -3000, 0);
}
pedMesh.instanceColor.needsUpdate = true;
for (const m of headMeshes) m.instanceColor.needsUpdate = true;
const peds = [];
for (let i = 0; i < PED_N; i++) {
  const li = pick(drivable);
  /* face = atlas variant (fixed per ped), scaleY = height, girth = width,
     phase = walk-cycle phase. flee/fleeT/x/z are the Phase 2 fields. */
  peds.push({ idx: i, li, d: rand(0, lineLen[li].total), speed: rand(0.6, 1.3), dir: Math.random() < 0.5 ? 1 : -1, side: Math.random() < 0.5 ? 1 : -1, flee: 0, fleeT: 0, x: undefined, z: undefined, face: (Math.random() * FACE_VARIANTS) | 0, scaleY: rand(0.86, 1.14), girth: rand(0.9, 1.15), phase: rand(0, TAU) });
  _cc.setHex(pick(HEAD_TINTS));
  headMeshes[peds[i].face].setColorAt(i, _cc);
}
for (const m of headMeshes) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }

/* ------------------------------------------------------------------ police (Phase 6, chase mode)
   Recolored traffic cars: the same car geometry + a red/blue light bar on
   the roof, in their own InstancedMesh so normal traffic is untouched. */
const POLICE_N = 3;
const policeB = { pos: carB.pos.slice(), nrm: carB.nrm.slice(), uv: carB.uv.slice(), col: carB.col.slice() };
boxInto(policeB, -0.45, 1.56, -0.15, 0.7, 0.2, 0.5, 0xff2a2a);
boxInto(policeB, 0.45, 1.56, -0.15, 0.7, 0.2, 0.5, 0x2a5aff);
const policeMesh = new THREE.InstancedMesh(toGeom(policeB), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }), POLICE_N);
policeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
policeMesh.frustumCulled = false;
scene.add(policeMesh);
for (let i = 0; i < POLICE_N; i++) {
  _cc.setHex(0xf2f4f6);
  policeMesh.setColorAt(i, _cc);
  setInst(policeMesh, i, 0, -3000, 0);
}
policeMesh.instanceColor.needsUpdate = true;
policeMesh.instanceMatrix.needsUpdate = true;
const police = [];
for (let i = 0; i < POLICE_N; i++) police.push({ idx: i, x: 0, z: -3000, ang: 0, speed: 0, path: [], pi: 0, repathT: 0 });
function hidePolice() {
  for (const po of police) { setInst(policeMesh, po.idx, 0, -3000, 0); po.x = 0; po.z = -3000; po.path = []; po.pi = 0; }
  policeMesh.instanceMatrix.needsUpdate = true;
}
function resetPolice() {
  for (const po of police) {
    const sp = spawnNear(35, 90);
    if (sp) { const p = lineAt(sp.li, sp.dd); po.x = p.x; po.z = p.z; po.ang = p.ang; }
    else { po.x = player.x + 30; po.z = player.z; po.ang = player.ang; }
    po.speed = 6; po.path = []; po.pi = 0; po.repathT = 0;
  }
}

/* ------------------------------------------------------------------ markers */
function makeMarker(hex) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.22, 8, 28), new THREE.MeshBasicMaterial({ color: hex }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12; g.add(ring);
  const pin = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 10), new THREE.MeshBasicMaterial({ color: hex }));
  pin.rotation.x = Math.PI; pin.position.y = 3.4; g.add(pin);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.2, 6), new THREE.MeshBasicMaterial({ color: hex }));
  stem.position.y = 2.1; g.add(stem);
  scene.add(g);
  return g;
}
const markPickup = makeMarker(0x7ee0a8);
const markDest = makeMarker(0xffd479);
markPickup.visible = false; markDest.visible = false;

/* ------------------------------------------------------------------ landmarks
   Verified landmarks only (see landmarks-research.md). Lat/lon → metres with
   the same formula as the map: x=(lon-31.1683)*95430, z=(30.9724-lat)*110540.
   - مول الشيشيني (30.977857,31.168528): x=(0.000228)*95430=21.8, z=(-0.005457)*110540=-603.2
   - محطة القطار (~30.969,31.169): x=(0.0007)*95430=66.8, z=(0.0034)*110540=375.8
   - الموقف الجديد (30.956668,31.147079): x=(-0.021221)*95430=-2025.1, z=(0.015732)*110540=1739.0 (canonical: Meta Places; supersedes Ahmed's Google pin 30.9559923,31.1479381, ~111 m away)
   - مسجد الشامي (30.9828125,31.1806875): x=(0.0123875)*95430=1182.1, z=(-0.0104125)*110540=-1151.0
   - مسجد المتولي (30.97306,31.16261): x=(-0.00569)*95430=-543.0, z=(-0.00066)*110540=-73.0
   - ستاد غزل المحلة (30.9606,31.1725): x=(0.0042)*95430=400.8, z=(0.0118)*110540=1304.4 (bowl centred 420,1320)
   - برج الساعة (~30.961,31.172): x=(0.0037)*95430=353.1, z=(0.0114)*110540=1260.2
   - ميدان طلعت حرب (30.9705,31.1705): x=(0.0022)*95430=209.9, z=(0.0019)*110540=210.0
   - ميدان الشون + flyover (30.9647,31.1628): x=(-0.0055)*95430=-524.9, z=(0.0077)*110540=851.2
   - محطة منشية البكري (~30.9507,31.1527): x=(-0.0156)*95430=-1488.7, z=(0.0217)*110540=2398.7
   The Metwally minaret height is disputed (~74 m vs ~25 m) — modelled at a
   restrained ~30 m as the tallest local element. The flyover deck runs N-S;
   its real orientation is unverified. */
const LM = {
  concrete: new THREE.MeshStandardMaterial({ color: 0xcfc4ae, roughness: 0.95 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.9 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.15, metalness: 0.5 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x2f5f9f, roughness: 0.6 }),
  domeBlue: new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.35, metalness: 0.3 }),
  domeGrey: new THREE.MeshStandardMaterial({ color: 0xcfc9bd, roughness: 0.5 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.6 }),
  tan: new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.9 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xd8cbb2, roughness: 0.95 }),
  brick: new THREE.MeshStandardMaterial({ color: 0x8a5a44, roughness: 0.9 }),
  roofDark: new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.7 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.5, metalness: 0.5 }),
  yard: new THREE.MeshStandardMaterial({ color: 0xb0a894, roughness: 1 }),
  canopy: new THREE.MeshStandardMaterial({ color: 0x7a8894, roughness: 0.6, metalness: 0.3 }),
  stand: new THREE.MeshStandardMaterial({ color: 0xb8b0a0, roughness: 0.95 }),
  pitch: new THREE.MeshStandardMaterial({ color: 0x3d7a44, roughness: 1 }),
  deck: new THREE.MeshStandardMaterial({ color: 0x8a8d92, roughness: 0.8 })
};
function lmTextTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function lmSignPlane(w, h, tex, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.rotation.y = ry || 0; scene.add(m); return m;
}
function lmObb(x, z, hw, hd, ang, h) {
  const o = { x, z, hw, hd, cos: Math.cos(ang || 0), sin: Math.sin(ang || 0), h: h || 10 };
  obbs.push(o); bAdd(o);
}

/* 1 — مول الشيشيني: 3-storey glass podium + residential towers behind + orange-S-on-navy sign */
scene.add(boxMesh(64, 2, 40, LM.concrete, 21.8, 1, -603.2));
scene.add(boxMesh(60, 14, 36, LM.glass, 21.8, 7, -603.2));
scene.add(boxMesh(62, 1, 38, LM.concrete, 21.8, 14.5, -603.2));
for (const tx of [-0.2, 21.8, 43.8]) scene.add(boxMesh(16, 30, 16, LM.white, tx, 15, -633.2));
lmSignPlane(26, 6.5, lmTextTex(512, 128, (g, w, h) => {
  g.fillStyle = '#0a1f4d'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ff7a1a'; g.font = 'bold 92px sans-serif'; g.textAlign = 'left'; g.fillText('S', 18, 96);
  g.fillStyle = '#ffffff'; g.font = 'bold 58px sans-serif'; g.textAlign = 'right'; g.fillText('شيشيني مول', w - 18, 62);
  g.fillStyle = '#c8c8d8'; g.font = 'bold 22px sans-serif'; g.fillText('SHISHIENY MALL', w - 18, 104);
}), 21.8, 12, -603.2 + 18.3, 0);
lmObb(21.8, -618, 32, 40, 0, 30);

/* 2 — محطة القطار: elevated platform + iconic white sign on two poles (hall facade NOT modelled) */
scene.add(boxMesh(44, 1.2, 10, LM.concrete, 66.8, 0.6, 375.8));
scene.add(boxMesh(44, 0.8, 0.6, LM.white, 66.8, 1.6, 375.8 + 4.7));
scene.add(boxMesh(6, 3, 4, LM.white, 66.8 + 14, 2.7, 375.8 - 2));
scene.add(cylMesh(0.12, 6, LM.steel, 66.8 - 4, 4.2, 375.8 - 3));
scene.add(cylMesh(0.12, 6, LM.steel, 66.8 + 4, 4.2, 375.8 - 3));
lmSignPlane(11, 3.4, lmTextTex(512, 160, (g, w, h) => {
  g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1f4fa0'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.fillText('المحلة الكبرى', w / 2, 82);
  g.font = 'bold 36px sans-serif'; g.fillText('ELMEHALA ALKOBRA', w / 2, 132);
}), 66.8, 7.5, 375.8 - 3, 0);
lmObb(66.8, 375.8, 22, 5, 0, 2);

/* 3 — الموقف الجديد: flat yard + 6 microbus canopies + 2 bus canopies + admin block + gate + small mosque */
scene.add(boxMesh(180, 0.15, 140, LM.yard, -2025.1, 0.08, 1739.0));
for (const cz of [1695.3, 1725.3]) for (const cx of [-2077, -2025.1, -1973]) {
  scene.add(boxMesh(24, 0.4, 10, LM.canopy, cx, 4.6, cz));
  for (const [px, pz] of [[-10, -4], [10, -4], [-10, 4], [10, 4]]) scene.add(cylMesh(0.15, 4.5, LM.steel, cx + px, 2.25, cz + pz));
}
for (const cx of [-2062, -1988]) {
  scene.add(boxMesh(30, 0.4, 12, LM.canopy, cx, 5.2, 1780.3));
  for (const [px, pz] of [[-13, -5], [13, -5], [-13, 5], [13, 5]]) scene.add(cylMesh(0.15, 5, LM.steel, cx + px, 2.5, 1780.3 + pz));
}
scene.add(boxMesh(24, 5, 10, LM.white, -2025.1, 2.5, 1801.0));
lmObb(-2025.1, 1801.0, 12, 5, 0, 5);
scene.add(boxMesh(1.5, 6, 1.5, LM.concrete, -1937, 3, 1739.0 - 6));
scene.add(boxMesh(1.5, 6, 1.5, LM.concrete, -1937, 3, 1739.0 + 6));
scene.add(boxMesh(1.5, 1, 13.5, LM.concrete, -1937, 6.2, 1739.0));
lmObb(-1937, 1739.0 - 6, 1, 1, 0, 6); lmObb(-1937, 1739.0 + 6, 1, 1, 0, 6);
scene.add(boxMesh(8, 4, 8, LM.white, -2097, 2, 1790.3));
const lmMosqDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 14, 8, 0, TAU, 0, Math.PI / 2), LM.domeBlue);
lmMosqDome.position.set(-2097, 4, 1790.3); scene.add(lmMosqDome);
scene.add(cylMesh(0.8, 9, LM.white, -2092, 4.5, 1785.3));
lmObb(-2097, 1790.3, 5, 5, 0, 5);

/* 4 — مسجد الشامي: beige stone hall + PALE-GREY dome (no blue dome outside —
   the blue is the INTERIOR vault), square minaret with balcony, walled saha
   with arched gate + blue-tile base, palms in front. Modelled from the
   vetogate exterior photo (800x450o/493.jpg); photo is reference only. */
scene.add(boxMesh(50, 0.12, 30, LM.yard, 1182.1, 0.06, -1151.0 + 30));
scene.add(boxMesh(40, 12, 28, LM.stone, 1182.1, 6, -1151.0));
scene.add(boxMesh(42, 1, 30, LM.stone, 1182.1, 12.5, -1151.0)); // cornice / parapet lip
const lmShamiDome = new THREE.Mesh(new THREE.SphereGeometry(7, 18, 12, 0, TAU, 0, Math.PI / 2), LM.domeGrey);
lmShamiDome.position.set(1182.1, 12, -1151.0); scene.add(lmShamiDome);
scene.add(cylMesh(0.15, 2.5, LM.gold, 1182.1, 20, -1151.0)); // dome finial spike
const lmShamiFin = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), LM.gold);
lmShamiFin.position.set(1182.1, 21.4, -1151.0); scene.add(lmShamiFin);
scene.add(boxMesh(3.4, 22, 3.4, LM.stone, 1182.1 + 24, 11, -1151.0 - 8)); // square minaret shaft
scene.add(boxMesh(4.8, 0.6, 4.8, LM.stone, 1182.1 + 24, 22, -1151.0 - 8)); // minaret balcony slab
scene.add(boxMesh(2.4, 5, 2.4, LM.stone, 1182.1 + 24, 24.8, -1151.0 - 8)); // upper shaft
const lmShamiTop = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8, 0, TAU, 0, Math.PI / 2), LM.domeGrey);
lmShamiTop.position.set(1182.1 + 24, 27.3, -1151.0 - 8); scene.add(lmShamiTop);
scene.add(cylMesh(0.12, 2, LM.gold, 1182.1 + 24, 29.5, -1151.0 - 8)); // minaret finial
/* walled saha: low wall with blue-tile base + arched gate (dark-blue lattice) */
scene.add(boxMesh(50, 0.5, 1, LM.blue, 1182.1, 0.25, -1151.0 + 44));
scene.add(boxMesh(50, 1.0, 1, LM.stone, 1182.1, 1.0, -1151.0 + 44));
scene.add(boxMesh(6, 4.5, 0.4, LM.blue, 1182.1, 2.25, -1151.0 + 44.7));
scene.add(boxMesh(1, 5, 1, LM.stone, 1182.1 - 3.5, 2.5, -1151.0 + 44.7));
scene.add(boxMesh(1, 5, 1, LM.stone, 1182.1 + 3.5, 2.5, -1151.0 + 44.7));
scene.add(boxMesh(8, 0.6, 1.2, LM.stone, 1182.1, 4.8, -1151.0 + 44.7));
addPalm(1182.1 - 16, -1151.0 + 38); addPalm(1182.1 + 16, -1151.0 + 38); addPalm(1182.1 + 30, -1151.0 + 20);
lmObb(1182.1, -1151.0, 20, 14, 0, 12);

/* 5 — مسجد المتولي: low sprawling Mamluk mosque, courtyard + arcades, minaret ~30 m (height disputed) */
scene.add(boxMesh(74, 9, 50, LM.stone, -543.0, 4.5, -83.0));
scene.add(boxMesh(40, 3, 1, LM.stone, -543.0, 1.5, -73.0 + 10));
scene.add(boxMesh(40, 3, 1, LM.stone, -543.0, 1.5, -73.0 + 40));
scene.add(boxMesh(1, 3, 30, LM.stone, -543.0 - 20, 1.5, -73.0 + 25));
scene.add(boxMesh(1, 3, 30, LM.stone, -543.0 + 20, 1.5, -73.0 + 25));
scene.add(boxMesh(6, 12, 6, LM.stone, -573, 6, -98));
scene.add(cylMesh(2, 16, LM.stone, -573, 20, -98));
scene.add(cylMesh(3, 0.7, LM.stone, -573, 22, -98));
scene.add(cylMesh(3, 0.7, LM.stone, -573, 27, -98));
const lmMetTop = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5, 8), LM.roofDark);
lmMetTop.position.set(-573, 30.5, -98); scene.add(lmMetTop);
lmObb(-543.0, -73.0, 37, 35, 0, 10);

/* 6 — ستاد غزل المحلة: rectangular bowl, blue seats, floodlights + 4 beige cooling towers behind */
scene.add(boxMesh(100, 0.15, 64, LM.pitch, 420, 0.08, 1320));
scene.add(boxMesh(150, 12, 16, LM.stand, 420, 6, 1320 - 47));
scene.add(boxMesh(150, 12, 16, LM.stand, 420, 6, 1320 + 47));
scene.add(boxMesh(16, 12, 78, LM.stand, 420 + 67, 6, 1320));
scene.add(boxMesh(16, 12, 78, LM.stand, 420 - 67, 6, 1320));
scene.add(boxMesh(148, 0.5, 14, LM.blue, 420, 12.2, 1320 - 47));
scene.add(boxMesh(148, 0.5, 14, LM.blue, 420, 12.2, 1320 + 47));
scene.add(boxMesh(14, 0.5, 76, LM.blue, 420 + 67, 12.2, 1320));
scene.add(boxMesh(14, 0.5, 76, LM.blue, 420 - 67, 12.2, 1320));
for (const [fx, fz] of [[-75, -55], [75, -55], [-75, 55], [75, 55]]) {
  scene.add(cylMesh(0.3, 28, LM.steel, 420 + fx, 14, 1320 + fz));
  scene.add(boxMesh(6, 2, 1, LM.white, 420 + fx, 28, 1320 + fz));
}
for (const tx of [350, 395, 440, 485]) {
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(8, 12, 55, 14), LM.concrete);
  tower.position.set(tx, 27.5, 1415); scene.add(tower);
}
lmObb(420, 1320, 75, 55, 0, 12);

/* 7 — برج الساعة: tall slender tan tower ~90 m, 4 clock faces, dark pointed roof, reddish base */
scene.add(boxMesh(12, 8, 12, LM.brick, 353.1, 4, 1260.2));
scene.add(boxMesh(7, 62, 7, LM.tan, 353.1, 39, 1260.2));
const lmClockTex = lmTextTex(256, 256, (g, w, h) => {
  g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(128, 128, 124, 0, TAU); g.fill();
  g.strokeStyle = '#20242a'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 120, 0, TAU); g.stroke();
  g.fillStyle = '#20242a';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.beginPath(); g.arc(128 + Math.sin(a) * 104, 128 - Math.cos(a) * 104, i % 3 === 0 ? 7 : 4, 0, TAU); g.fill(); }
  g.strokeStyle = '#20242a'; g.lineWidth = 10; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 - 52, 128 - 62); g.stroke();
  g.lineWidth = 7; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 72, 128 - 18); g.stroke();
  g.fillStyle = '#20242a'; g.beginPath(); g.arc(128, 128, 9, 0, TAU); g.fill();
});
lmSignPlane(5, 5, lmClockTex, 353.1, 66, 1260.2 + 3.6, 0);
lmSignPlane(5, 5, lmClockTex, 353.1, 66, 1260.2 - 3.6, Math.PI);
lmSignPlane(5, 5, lmClockTex, 353.1 + 3.6, 66, 1260.2, Math.PI / 2);
lmSignPlane(5, 5, lmClockTex, 353.1 - 3.6, 66, 1260.2, -Math.PI / 2);
const lmClockRoof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 12, 4), LM.roofDark);
lmClockRoof.position.set(353.1, 76, 1260.2); lmClockRoof.rotation.y = Math.PI / 4; scene.add(lmClockRoof);
lmObb(353.1, 1260.2, 6, 6, 0, 8);

/* 8 — ميدان طلعت حرب: plaza in front of the factory gate + surrounding mid-rise blocks (NO statue) */
scene.add(boxMesh(90, 0.12, 70, LM.yard, 209.9, 0.06, 210.0));
scene.add(boxMesh(2, 7, 2, LM.concrete, 209.9 - 6, 3.5, 174.0));
scene.add(boxMesh(2, 7, 2, LM.concrete, 209.9 + 6, 3.5, 174.0));
scene.add(boxMesh(14, 1.2, 1.5, LM.concrete, 209.9, 7.2, 174.0));
for (const [bx, bz] of [[154.9, 165], [264.9, 165], [154.9, 255], [264.9, 255]]) {
  scene.add(boxMesh(20, 14, 14, LM.white, bx, 7, bz));
  lmObb(bx, bz, 10, 7, 0, 14);
}

/* 9 — ميدان الشون + Reza Hafez flyover: elevated deck on red-white-black banded pillars (road under stays drivable) */
scene.add(boxMesh(14.5, 1.2, 180, LM.deck, -524.9, 8, 851.2));
for (const pz of [851.2 - 72, 851.2 - 36, 851.2, 851.2 + 36, 851.2 + 72]) {
  scene.add(cylMesh(1.3, 2.6, new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.8 }), -524.9, 1.3, pz, 0, 0, 0, 12));
  scene.add(cylMesh(1.3, 2.6, new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8 }), -524.9, 3.9, pz, 0, 0, 0, 12));
  scene.add(cylMesh(1.3, 2.6, new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.8 }), -524.9, 6.5, pz, 0, 0, 0, 12));
}

/* 10 — محطة منشية البكري (APPROXIMATE coords): small run-down halt, low platform + basic shelter */
scene.add(boxMesh(30, 1, 6, LM.concrete, -1488.7, 0.5, 2398.7));
for (const [px, pz] of [[-3, -1.5], [3, -1.5], [-3, 1.5], [3, 1.5]]) scene.add(cylMesh(0.1, 2.6, LM.steel, -1488.7 + px, 1.3, 2398.7 + pz));
scene.add(boxMesh(8, 0.3, 4, LM.steel, -1488.7, 2.7, 2398.7));
lmObb(-1488.7, 2398.7, 15, 3, 0, 2);

/* ------------------------------------------------------------------ player */
const player = { x: 0, z: 0, ang: 0, speed: 0, wheelSpin: 0, bump: 0 };
(function startPos() {
  const nr = nearestRoad(0, 0, 400);
  if (nr) {
    player.x = nr.cx; player.z = nr.cz;
    player.ang = Math.atan2(nr.seg.z2 - nr.seg.z1, nr.seg.x2 - nr.seg.x1);
  }
})();
const RADIUS = 1.25;

/* ------------------------------------------------------------------ input */
const keys = { gas: false, brake: false, left: false, right: false };
const pointers = new Map();

function setKey(k, on) { if (k in keys) keys[k] = on; }
function releaseKey(id) {
  const k = pointers.get(id);
  if (k) { setKey(k, false); pointers.delete(id); }
  syncPadUI();
}
function releaseAll() {
  pointers.clear();
  for (const k in keys) keys[k] = false;
  syncPadUI();
}
function syncPadUI() {
  document.querySelectorAll('.pbtn').forEach((b) => {
    const k = b.dataset.k;
    b.classList.toggle('on', !!(keys[k] || [...pointers.values()].includes(k)));
  });
}
document.querySelectorAll('.pbtn').forEach((btn) => {
  const k = btn.dataset.k;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { btn.setPointerCapture && btn.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, k); setKey(k, true); syncPadUI();
    ensureAudio();
  });
  btn.addEventListener('pointerup', (e) => { e.preventDefault(); releaseKey(e.pointerId); });
  btn.addEventListener('pointercancel', (e) => { releaseKey(e.pointerId); });
  btn.addEventListener('pointerleave', (e) => { if (e.buttons === 0) releaseKey(e.pointerId); });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
});
window.addEventListener('pointerup', (e) => releaseKey(e.pointerId));
window.addEventListener('pointercancel', (e) => releaseKey(e.pointerId));
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); if (running) pauseGame(); } });

const KEYMAP = { ArrowUp: 'gas', w: 'gas', W: 'gas', ArrowDown: 'brake', s: 'brake', S: 'brake', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.key]) { setKey(KEYMAP[e.key], true); syncPadUI(); ensureAudio(); e.preventDefault(); }
  if (e.key === ' ') horn();
  if ((e.key === 'p' || e.key === 'P') && !e.repeat && running) {
    if (paused) { $('paused').classList.add('hidden'); paused = false; }
    else pauseGame();
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => { if (KEYMAP[e.key]) { setKey(KEYMAP[e.key], false); syncPadUI(); } });

/* ------------------------------------------------------------------ physics */
function obbPush(o) {
  const dx = player.x - o.x, dz = player.z - o.z;
  const lx = dx * o.cos + dz * o.sin;
  const lz = -dx * o.sin + dz * o.cos;
  const cx = clamp(lx, -o.hw, o.hw), cz = clamp(lz, -o.hd, o.hd);
  const ddx = lx - cx, ddz = lz - cz;
  const d2 = ddx * ddx + ddz * ddz;
  if (d2 > RADIUS * RADIUS) return false;
  let nx, nz, pen;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    nx = ddx / d; nz = ddz / d; pen = RADIUS - d;
  } else {
    const ox = o.hw - Math.abs(lx), oz = o.hd - Math.abs(lz);
    if (ox < oz) { nx = lx >= 0 ? 1 : -1; nz = 0; pen = ox + RADIUS; }
    else { nx = 0; nz = lz >= 0 ? 1 : -1; pen = oz + RADIUS; }
  }
  const wx = nx * o.cos - nz * o.sin;
  const wz = nx * o.sin + nz * o.cos;
  player.x += wx * pen;
  player.z += wz * pen;
  player.speed *= 0.55;
  return true;
}

let roadAhead = null;
function updatePlayer(dt) {
  const maxSp = SET.topSpeed / 3.6;
  const accel = 4.6, brakePow = 9.5;
  if (keys.gas) player.speed += accel * dt;
  else if (keys.brake) player.speed -= brakePow * dt;
  else player.speed -= Math.sign(player.speed) * Math.min(Math.abs(player.speed), 1.7 * dt);

  const nr = nearestRoad(player.x, player.z, 90);
  roadAhead = nr;
  const onRoad = nr && nr.edge < 0.4;
  const D = diffParams();
  const cap = onRoad ? maxSp : maxSp * D.offRoadCap;
  player.speed = clamp(player.speed, -3.5, cap);
  if (!onRoad && player.speed > 0) player.speed -= D.offRoadDecel * dt;

  const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const grip = clamp(Math.abs(player.speed) / 3.2, 0, 1) * (1 - 0.42 * clamp(Math.abs(player.speed) / maxSp, 0, 1));
  player.ang -= turn * SET.steering * 1.55 * grip * dt * (player.speed < 0 ? -1 : 1);

  const fx = Math.sin(player.ang), fz = Math.cos(player.ang);
  player.x += fx * player.speed * dt;
  player.z += fz * player.speed * dt;

  const near = bNear(player.x, player.z, 8);
  for (const o of near) obbPush(o);

  // lane-keeping help only when the driver is not steering: any assist while a
  // turn button is held makes the wheel feel like it is fighting back
  if (SET.assist && !turn && nr && onRoad && Math.abs(player.speed) > 1) {
    const segAng = Math.atan2(nr.seg.x2 - nr.seg.x1, nr.seg.z2 - nr.seg.z1);
    let d = player.ang - segAng;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    if (Math.abs(Math.cos(d)) > D.assistCos) player.ang -= d * Math.min(1, D.assistRate * dt);
  }

  if (SET.assist && !turn && nr && !onRoad && Math.abs(player.speed) > 1) {
    const wantAng = Math.atan2(nr.cx - player.x, nr.cz - player.z);
    let dd = wantAng - player.ang;
    while (dd > Math.PI) dd -= TAU;
    while (dd < -Math.PI) dd += TAU;
    player.ang += dd * Math.min(1, 1.7 * dt);
  }

  const lim = 3050;
  player.x = clamp(player.x, -lim, lim);
  player.z = clamp(player.z, -lim, lim);

  player.wheelSpin += player.speed * dt * 2.6;
  wF.rotation.x = wL.rotation.x = wR.rotation.x = player.wheelSpin;

  tuktuk.position.set(player.x, 0, player.z);
  tuktuk.rotation.y = player.ang;
  tuktuk.rotation.z = clamp(turn * 0.035 * grip, -0.05, 0.05);
  blob.rotation.z = 0;
}

/* ------------------------------------------------------------------ camera */
function inObb(o, x, z, pad) {
  const dx = x - o.x, dz = z - o.z;
  const lx = dx * o.cos + dz * o.sin, lz = -dx * o.sin + dz * o.cos;
  return Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad;
}
function camClear(px, pz, bx, bz, maxD) {
  for (let d = 1.4; d <= maxD; d += 0.7) {
    const x = px + bx * d, z = pz + bz * d;
    for (const o of bNear(x, z, 3)) if (inObb(o, x, z, 0.9)) return Math.max(1.4, d - 0.9);
  }
  return maxD;
}
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camInit = false;
function updateCamera(dt) {
  const fx = Math.sin(player.ang), fz = Math.cos(player.ang);
  const back = camClear(player.x, player.z, -fx, -fz, SET.camDist);
  const want = new THREE.Vector3(
    player.x - fx * back,
    SET.camHeight * (0.55 + 0.45 * (back / SET.camDist)),
    player.z - fz * back
  );
  const look = new THREE.Vector3(player.x + fx * 8.5, 2.3, player.z + fz * 8.5);
  if (!camInit) { camPos.copy(want); camLook.copy(look); camInit = true; }
  const k = 1 - Math.exp(-9 * dt);
  camPos.lerp(want, k);
  camLook.lerp(look, 1 - Math.exp(-11 * dt));
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  if (Math.abs(camera.fov - SET.camFov) > 0.05) { camera.fov = SET.camFov; camera.updateProjectionMatrix(); }
  skyMesh.position.copy(camPos);
}

/* ------------------------------------------------------------------ world actors */
function spawnNear(minD, maxD) {
  for (let i = 0; i < 60; i++) {
    const li = pick(drivable);
    const dd = rand(0, lineLen[li].total);
    const p = lineAt(li, dd);
    const d = Math.hypot(p.x - player.x, p.z - player.z);
    if (d >= minD && d <= maxD) return { li, dd };
  }
  return null;
}
function updateTraffic(dt) {
  const n = effTraffic();
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (i >= n) { setInst(carMesh, c.idx, 0, -3000, 0); c.x = 0; c.z = -3000; continue; }
    c.d += c.speed * dt * c.dir;
    let p = lineAt(c.li, c.d);
    if (Math.hypot(p.x - player.x, p.z - player.z) > 260) {
      const sp = spawnNear(40, 150);
      if (sp) { c.li = sp.li; c.d = sp.dd; p = lineAt(c.li, c.d); }
    }
    const half = LINES[c.li].w * 0.24;
    const nx = Math.cos(p.ang) * half * c.dir, nz = -Math.sin(p.ang) * half * c.dir;
    c.x = p.x + nx; c.z = p.z + nz;
    setInst(carMesh, c.idx, c.x, c.z, c.dir > 0 ? p.ang : p.ang + Math.PI);
  }
  carMesh.instanceMatrix.needsUpdate = true;
}
function updatePeds(dt) {
  const n = SET.peds ? clamp(Math.round(SET.pedCount), 0, PED_N) : 0;
  for (let i = 0; i < peds.length; i++) {
    const p = peds[i];
    if (i >= n) { setInst(pedMesh, p.idx, 0, -3000, 0); setInst(headMeshes[p.face], p.idx, 0, -3000, 0); p.x = 0; p.z = -3000; continue; }
    if (p.fleeT > 0) p.fleeT -= dt;
    const spd = p.speed * (p.fleeT > 0 ? 2.2 : 1);
    p.d += spd * dt * p.dir;
    let q = lineAt(p.li, p.d);
    if (Math.hypot(q.x - player.x, q.z - player.z) > 150) {
      const sp = spawnNear(15, 80);
      if (sp) { p.li = sp.li; p.d = sp.dd; q = lineAt(p.li, p.d); }
    }
    if (p.fleeT <= 0 && (p.flee || 0) > 0) p.flee = Math.max(0, p.flee - dt * 1.2);
    const off = LINES[p.li].w / 2 + 2.0 + (p.flee || 0);
    const nx = Math.cos(q.ang) * off * p.side, nz = -Math.sin(q.ang) * off * p.side;
    const ang = p.dir > 0 ? q.ang : q.ang + Math.PI;
    p.x = q.x + nx; p.z = q.z + nz;
    /* Walk cycle (Phase 6): cheap vertical bob + slight sideways tilt, driven
       by distance walked so fleeing peds bob faster. Height/girth vary per ped. */
    p.phase = (p.phase || 0) + spd * dt * 5.2;
    const bob = Math.abs(Math.sin(p.phase)) * 0.045;
    const tilt = Math.sin(p.phase) * 0.05;
    /* The ped body was tuned so its bottom sits at ~0.18, i.e. on the OLD
       sidewalk (0.17). The raised sidewalk is 0.11 higher, so lift peds
       standing on it; peds that fled off the sidewalk stay at ground level. */
    const baseY = off <= LINES[p.li].w / 2 + 3.2 ? SIDEWALK_Y - 0.17 : 0;
    setInst(pedMesh, p.idx, p.x, p.z, ang, p.scaleY, baseY + bob, tilt, p.girth);
    setInst(headMeshes[p.face], p.idx, p.x, p.z, ang, p.scaleY, baseY + bob, tilt, p.girth);
  }
  pedMesh.instanceMatrix.needsUpdate = true;
  for (const m of headMeshes) m.instanceMatrix.needsUpdate = true;
}

/* Police pursuit (Phase 6, chase mode only). Reuses the existing A* findPath
   (repathed ~every 1.2 s toward the player's nearest road point) and
   nearestRoad to snap the target onto the road. Police steer toward the next
   path waypoint with a capped turn rate so the player can out-manoeuvre them;
   they speed up when far and ease off when close. Caught = any police within
   CHASE_CATCH_DIST for CHASE_CATCH_TIME seconds. */
function updatePolice(dt) {
  const active = SET.mode === 'chase' && game.state === 'chase';
  const n = active ? (SET.difficulty === 'hard' ? 3 : 2) : 0;
  for (let i = 0; i < POLICE_N; i++) {
    const po = police[i];
    if (i >= n) { setInst(policeMesh, po.idx, 0, -3000, 0); po.x = 0; po.z = -3000; continue; }
    po.repathT -= dt;
    const dp = Math.hypot(player.x - po.x, player.z - po.z);
    if (po.repathT <= 0 || po.pi >= po.path.length) {
      const nr = nearestRoad(player.x, player.z, 60);
      po.path = findPath(po.x, po.z, nr ? nr.cx : player.x, nr ? nr.cz : player.z);
      po.pi = 0; po.repathT = 1.2;
    }
    let tx = player.x, tz = player.z;
    if (po.path.length > 1) {
      while (po.pi < po.path.length && Math.hypot(po.path[po.pi].x - po.x, po.path[po.pi].z - po.z) < 6) po.pi++;
      if (po.pi < po.path.length) { tx = po.path[po.pi].x; tz = po.path[po.pi].z; }
    }
    const want = Math.atan2(tx - po.x, tz - po.z);
    let dd = want - po.ang;
    while (dd > Math.PI) dd -= TAU;
    while (dd < -Math.PI) dd += TAU;
    po.ang += clamp(dd, -1.7 * dt, 1.7 * dt);
    const target = dp > 80 ? 13.5 : dp > 30 ? 11 : 9.5;
    po.speed += clamp(target - po.speed, -8 * dt, 5 * dt);
    po.x += Math.sin(po.ang) * po.speed * dt;
    po.z += Math.cos(po.ang) * po.speed * dt;
    setInst(policeMesh, po.idx, po.x, po.z, po.ang);
  }
  policeMesh.instanceMatrix.needsUpdate = true;
  if (active) {
    let near = false;
    for (let i = 0; i < n; i++) {
      if (Math.hypot(police[i].x - player.x, police[i].z - player.z) < CHASE_CATCH_DIST) { near = true; break; }
    }
    game.caughtT = near ? game.caughtT + dt : Math.max(0, game.caughtT - dt * 2);
    if (game.caughtT >= CHASE_CATCH_TIME) endRun('اتمسكت!', 'المرور قفشك بعد ما صمدت ' + Math.round(game.chaseT) + ' ثانية. جرّب تهرب تاني.', 'صمدت:', Math.round(game.chaseT));
  }
}

/* ------------------------------------------------------------------ fares */
const game = { money: 0, fares: 0, best: 0, state: 'pickup', tx: 0, tz: 0, timeLeft: 0, limit: 0, dist: 0, chaseT: 0, caughtT: 0, destName: '' };
try { game.best = parseInt(localStorage.getItem('tuktuk3.best') || '0', 10) || 0; } catch (e) {}
{ const _b = $('best'); if (_b) _b.textContent = game.best; }

/* Generic run end (Phase 6): shared by the shift end, chase win/caught and
   rush win/fail. `label`/`value` fill the overlay's second line
   (مشاوير: N / صمدت: N ث). */
function endRun(title, text, label, value) {
  if (game.state === 'over') return;
  game.state = 'over';
  running = false;
  markPickup.visible = false;
  markDest.visible = false;
  passenger.visible = false;
  $('overmoney').textContent = game.money;
  $('overfares').textContent = value;
  const _l = $('overlabel'); if (_l) _l.textContent = label;
  $('overtext').textContent = text;
  const _t = $('overtitle'); if (_t) _t.textContent = title;
  $('over').classList.remove('hidden');
  releaseAll();
  updateTask();
}

/* A shift is 3 completed fares, then the #over overlay shows the totals.
   Fare mode only — rush has its own 5-fare win, chase/free never end a shift. */
const SHIFT_FARES = 3;
function endShift() {
  if (game.fares < SHIFT_FARES || game.state === 'over') return;
  endRun('خلص الشيفت!', 'خلصت الشيفت! عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير.', 'مشاوير:', game.fares);
}

function roadPointNear(min, max) {
  for (let i = 0; i < 260; i++) {
    const li = pick(drivable);
    const p = lineAt(li, rand(0, lineLen[li].total));
    const d = Math.hypot(p.x - player.x, p.z - player.z);
    if (d >= min && d <= max) return p;
  }
  return lineAt(pick(drivable), rand(0, 60));
}
function newFare() {
  if (SET.mode === 'fare' && game.fares >= SHIFT_FARES) { endShift(); return; }
  if (SET.mode === 'rush' && game.fares >= RUSH_FARES) {
    endRun('خلصت زحمة الذروة!', 'عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير وسط الزحمة. برافو!', 'مشاوير:', game.fares);
    return;
  }
  const p = roadPointNear(60, 190);
  game.state = 'pickup'; game.tx = p.x; game.tz = p.z; game.timeLeft = 0; game.limit = 0;
  game.destName = '';
  markPickup.position.set(p.x, 0, p.z); markPickup.visible = true;
  markDest.visible = false; passenger.visible = false;
  toast('راكب مستنيك في ' + Math.round(Math.hypot(p.x - player.x, p.z - player.z)) + ' متر', '');
  updateTask();
}
function pickupFare() {
  const p = roadPointNear(150, 430);
  const d = Math.hypot(p.x - player.x, p.z - player.z);
  game.state = 'dropoff'; game.tx = p.x; game.tz = p.z;
  /* N3: the passenger says where he's going — nearest named street to the
     destination (within 300 m); falls back to just the distance. */
  game.destName = nearestNamedStreet(p.x, p.z, 300);
  const D = diffParams();
  /* Rush hour: tighter timers on top of the difficulty params. */
  game.limit = SET.mode === 'rush' ? d / (D.timerDiv * 1.2) + D.timerBase * 0.7 : d / D.timerDiv + D.timerBase;
  game.timeLeft = game.limit;
  markPickup.visible = false;
  markDest.position.set(p.x, 0, p.z); markDest.visible = true;
  passenger.visible = true;
  toast(game.destName ? '«ودّيني ' + game.destName + '» — ' + Math.round(d) + ' م' : 'يلا وصلّه! — ' + Math.round(d) + ' م', 'good');
  blip(660);
  updateTask();
}
function finishFare() {
  if (game.state !== 'dropoff') return;
  game.state = 'done';
  const left = game.timeLeft;
  const base = 9 + Math.round(Math.hypot(game.tx - player.x, game.tz - player.z) * 0.02);
  /* Rush hour pays bigger tips. */
  const tip = SET.mode === 'rush'
    ? (left > game.limit * 0.4 ? 12 : left > 0 ? 6 : 0)
    : (left > game.limit * 0.4 ? 6 : left > 0 ? 3 : 0);
  const total = base + tip;
  game.money += total; game.fares += 1;
  if (total > game.best) {
    game.best = total;
    try { localStorage.setItem('tuktuk3.best', String(total)); } catch (e) {}
    const _b = $('best'); if (_b) _b.textContent = total;
  }
  toast('وصل! +' + total + ' ج' + (tip ? ' (بقشيش ' + tip + ')' : ''), 'good');
  blip(880);
  markDest.visible = false;
  if (SET.mode === 'fare' && game.fares >= SHIFT_FARES) { setTimeout(endShift, 900); return; }
  if (SET.mode === 'rush' && game.fares >= RUSH_FARES) {
    setTimeout(() => endRun('خلصت زحمة الذروة!', 'عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير وسط الزحمة. برافو!', 'مشاوير:', game.fares), 900);
    return;
  }
  setTimeout(newFare, 900);
}
function failFare() {
  if (game.state !== 'dropoff') return;
  game.state = 'done';
  toast('الوقت خلص والراكب نزل', 'bad');
  markDest.visible = false; passenger.visible = false;
  /* Rush hour: one timed-out fare ends the run. Normal fares just get a new one. */
  if (SET.mode === 'rush') {
    endRun('الزحمة غلبتك!', 'الوقت خلص والراكب نزل وسط الزحمة. عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير.', 'مشاوير:', game.fares);
    return;
  }
  setTimeout(newFare, 1100);
}
function updateFare(dt) {
  /* Chase mode: survive the timer; the win is checked here, the caught check
     lives in updatePolice. Free roam has no fares at all. */
  if (game.state === 'chase') {
    game.chaseT += dt;
    if (game.chaseT >= CHASE_SURVIVE) {
      game.money += 150; // escape bonus
      endRun('هربت من المرور!', 'صمدت ' + CHASE_SURVIVE + ' ثانية والمرور زهق منك. مكافأة الهروب +150 ج.', 'صمدت:', CHASE_SURVIVE);
    }
    return;
  }
  if (game.state !== 'pickup' && game.state !== 'dropoff') return;
  const d = Math.hypot(game.tx - player.x, game.tz - player.z);
  game.dist = d;
  const trig = diffParams().trigger;
  if (game.state === 'pickup') {
    markPickup.rotation.y += dt * 1.2;
    if (d < trig) pickupFare();
  } else if (game.state === 'dropoff') {
    game.timeLeft -= dt;
    markDest.rotation.y += dt * 1.2;
    if (d < trig) finishFare();
    else if (game.timeLeft <= 0) failFare();
  }
}

/* Collisions cost TIME, never an instant fail (Phase 2). Cheap: only the
   active cars/peds, whose last drawn positions are cached on c.x/c.z and
   p.x/p.z by updateTraffic/updatePeds. One hit per 1.5 s, none in the first
   3 s after (re)start. */
let hitCooldown = 0, hitGrace = 0;
function checkHits(dt) {
  if (hitGrace > 0) { hitGrace -= dt; return; }
  if (hitCooldown > 0) { hitCooldown -= dt; return; }
  /* Fares, chase and free roam all collide (the player always slows down);
     only fare modes lose money/time. 'done'/'over' never collide. */
  if (game.state !== 'pickup' && game.state !== 'dropoff' && game.state !== 'chase' && game.state !== 'free') return;
  const inFare = game.state === 'dropoff';
  const nCars = effTraffic();
  for (let i = 0; i < nCars; i++) {
    const c = cars[i];
    if (c.x === undefined) continue;
    if (Math.hypot(c.x - player.x, c.z - player.z) < 2.6) {
      hitCooldown = 1.5;
      player.speed *= 0.4;
      if (inFare) { game.timeLeft = Math.max(0, game.timeLeft - 5); toast('خبطت عربية! −5 ثواني', 'bad'); }
      else if (game.state === 'pickup') { game.money = Math.max(0, game.money - 5); toast('خبطت عربية! −5 ج', 'bad'); }
      else toast('خبطت عربية!', 'bad');
      blip(180);
      return;
    }
  }
  if (Math.abs(player.speed) <= 1) return;
  const nPeds = SET.peds ? clamp(Math.round(SET.pedCount), 0, PED_N) : 0;
  for (let i = 0; i < nPeds; i++) {
    const p = peds[i];
    if (p.x === undefined) continue;
    if (Math.hypot(p.x - player.x, p.z - player.z) < 1.9) {
      hitCooldown = 1.5;
      player.speed *= 0.4;
      p.flee = Math.min((p.flee || 0) + 3.5, 6);
      p.fleeT = 1.4;
      if (inFare) { game.timeLeft = Math.max(0, game.timeLeft - 3); toast('خبطت حد! −3 ثواني', 'bad'); }
      else if (game.state === 'pickup') { game.money = Math.max(0, game.money - 3); toast('خبطت حد! −3 ج', 'bad'); }
      else toast('خبطت حد!', 'bad');
      blip(180);
      return;
    }
  }
}

/* ------------------------------------------------------------------ hud */
let hudT = 0;
const elMoney = $('money'), elFares = $('fares'), elTask = $('taskline'),
  elStreet = $('street'), elTimerWrap = $('timerwrap'), elTimer = $('timerfill'),
  elArrow = $('arrow'), elArrowT = $('arrowt');
function updateTask() {
  if (game.state === 'free') elTask.textContent = 'طيران حر — سوق براحتك';
  else if (game.state === 'chase') elTask.textContent = 'اهرب من المرور! صمدت ' + Math.ceil(game.chaseT || 0) + ' / ' + CHASE_SURVIVE + ' ث';
  else if (game.state === 'pickup') elTask.textContent = SET.mode === 'rush' ? 'روح ناحية الراكب — زحمة!' : 'روح ناحية الراكب';
  else if (game.state === 'dropoff') elTask.textContent = game.destName
    ? (SET.mode === 'rush' ? 'وصّل الراكب — ' + game.destName + ' — بسرعة!' : 'وصّل الراكب — ' + game.destName)
    : (SET.mode === 'rush' ? 'وصّل الراكب — بسرعة!' : 'وصّل الراكب');
  else if (game.state === 'over') elTask.textContent = SET.mode === 'fare' ? 'خلص الشيفت!' : 'خلص الجيم!';
  else elTask.textContent = 'وصّل الراكب';
}
function toast(msg, cls) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'show ' + (cls || '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = ''; }, 1900);
}
function updateHUD(dt) {
  hudT += dt;
  if (hudT < 0.1) return;
  hudT = 0;
  elMoney.textContent = game.money;
  elFares.textContent = game.fares;
  /* Chase countdown on the task line (refreshed with the HUD, 10x/sec). */
  if (game.state === 'chase') elTask.textContent = 'اهرب من المرور! صمدت ' + Math.ceil(game.chaseT || 0) + ' / ' + CHASE_SURVIVE + ' ث';
  const nm = roadAhead && roadAhead.seg ? roadAhead.seg.name : '';
  if (elStreet.textContent !== nm) elStreet.textContent = nm || '';
  if (game.state === 'dropoff') {
    elTimerWrap.classList.add('on');
    const f = clamp(game.timeLeft / game.limit, 0, 1);
    elTimer.style.width = (f * 100) + '%';
    elTimer.className = f < 0.25 ? 'bad' : f < 0.5 ? 'warn' : '';
  } else elTimerWrap.classList.remove('on');

  /* Arrow: fare target in fare modes; nearest police car in chase mode
     (so you can see where the threat is); hidden in free roam. */
  let ax = game.tx, az = game.tz, showArrow = game.state === 'pickup' || game.state === 'dropoff';
  if (game.state === 'chase') {
    let best = null, bestD = Infinity;
    for (const po of police) {
      if (po.z === -3000) continue;
      const d = Math.hypot(po.x - player.x, po.z - player.z);
      if (d < bestD) { bestD = d; best = po; }
    }
    if (best) { ax = best.x; az = best.z; showArrow = true; }
  }
  if (!showArrow) { elArrow.classList.remove('on'); return; }
  const v = new THREE.Vector3(ax, 1.2, az).project(camera);
  const behind = v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2;
  elArrow.classList.add('on');
  const sx = clamp(v.x, -0.85, 0.85), sy = clamp(v.y, -0.6, 0.6);
  elArrow.style.left = (50 + sx * 45) + '%';
  elArrow.style.top = (50 - sy * 42) + '%';
  elArrowT.textContent = Math.round(Math.hypot(ax - player.x, az - player.z)) + ' م';
  elArrow.style.opacity = behind ? 0.75 : 1;
}

/* POIs from streets.js: 3D ring+pin markers only (N4: the floating
   street-name labels were removed — only the current street shows, in the
   HUD bar via roadAhead). */
if (typeof POIS !== 'undefined') {
  for (const p of POIS) {
    const m = makeMarker(p.kind === 'mosque' ? 0x9fb8ff : 0x7ee0a8);
    m.position.set(p.x, 0, p.z);
  }
}

/* ------------------------------------------------------------------ audio */
let actx = null, engOsc = null, engGain = null, engFilter = null;
function ensureAudio() {
  if (!SET.sound || actx) return;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth';
    engFilter = actx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 420;
    engGain = actx.createGain(); engGain.gain.value = 0.0;
    engOsc.connect(engFilter); engFilter.connect(engGain); engGain.connect(actx.destination);
    engOsc.frequency.value = 55; engOsc.start();
  } catch (e) { actx = null; }
}
function updateAudio() {
  if (!actx || !engGain) return;
  const sp = Math.abs(player.speed) / (SET.topSpeed / 3.6);
  const on = SET.sound && running;
  engGain.gain.value = on ? 0.02 + sp * 0.07 : 0;
  engOsc.frequency.value = 48 + sp * 95;
  engFilter.frequency.value = 300 + sp * 900;
}
function blip(freq) {
  if (!SET.sound || !actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  g.gain.value = 0.0001;
  o.connect(g); g.connect(actx.destination);
  const t = actx.currentTime;
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.start(t); o.stop(t + 0.32);
}
/* Horn scares nearby pedestrians off the road (Phase 2): they step further
   sideways and hurry for a moment, then drift back. Runs even with sound off. */
function scarePeds() {
  for (const p of peds) {
    if (p.x === undefined) continue;
    if (Math.hypot(p.x - player.x, p.z - player.z) < 15) {
      p.flee = Math.min((p.flee || 0) + 3.5, 6);
      p.fleeT = 1.4;
    }
  }
}
function horn() {
  scarePeds();
  ensureAudio();
  if (!SET.sound || !actx) return;
  const t = actx.currentTime;
  for (const f of [392, 494]) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square'; o.frequency.value = f;
    g.gain.value = 0.0001; o.connect(g); g.connect(actx.destination);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    o.start(t); o.stop(t + 0.45);
  }
}
$('horn').addEventListener('pointerdown', (e) => { e.preventDefault(); horn(); });

/* ------------------------------------------------------------------ dashboard */
(function dashboard() {
  const ids = ['camHeight', 'camDist', 'camFov', 'traffic', 'pedCount', 'peds', 'tod', 'sound', 'topSpeed', 'steering', 'musicVol', 'musicOn', 'quality', 'assist'];
  function paintDiff() {
    document.querySelectorAll('[data-diff]').forEach((b) => b.classList.toggle('on', b.dataset.diff === SET.difficulty));
  }
  function paintMode() {
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === SET.mode));
  }
  document.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => {
    SET.difficulty = b.dataset.diff;
    SET.topSpeed = DIFFICULTY[SET.difficulty].topSpeed;
    saveSET();
    paint();
    paintDiff();
  }));
  /* Mode picker (Phase 6): the same [data-mode] buttons live on the start
     screen and in the dashboard. Picking a mode mid-run restarts the run in
     the new mode; on the start screen it just arms the choice for Play. */
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    if (SET.mode === b.dataset.mode) return;
    SET.mode = b.dataset.mode;
    saveSET();
    paintMode();
    if (running) { toast('وضع جديد — بدأنا من الأول', ''); startGame(); }
  }));
  function paint() {
    for (const k of ids) {
      const el = $('s-' + k);
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = !!SET[k];
      else el.value = SET[k];
      const sv = el.parentElement.querySelector('.sv');
      if (sv) sv.textContent = (typeof SET[k] === 'number') ? (Math.round(SET[k] * 100) / 100) : '';
    }
    paintDiff();
    paintMode();
    /* Playlist shuffle button state (Phase 7). */
    const sh = $('s-plShuffle');
    if (sh) sh.classList.toggle('on', !!SET.plShuffle);
  }
  for (const k of ids) {
    const el = $('s-' + k);
    if (!el) continue;
    el.addEventListener('input', () => {
      if (el.type === 'checkbox') SET[k] = el.checked;
      else if (k === 'tod') SET[k] = el.value;
      else if (k === 'quality') { SET[k] = el.value; toast('الجودة هتتطبق بعد ما تعيد تحميل اللعبة', ''); }
      else SET[k] = parseFloat(el.value);
      saveSET();
      if (k === 'tod') applyTod();
      if (k === 'camFov') { camera.fov = SET.camFov; camera.updateProjectionMatrix(); }
      if (k === 'sound' && SET.sound) ensureAudio();
      if (k === 'musicVol' || k === 'musicOn') applyMusic();
      paint();
    });
    el.addEventListener('change', () => { paint(); });
  }
  /* Playlist controls (Phase 7): next/prev/shuffle. nextTrack(dir) lives
     in the music section below (hoisted function declaration). Pressing
     next/prev while a user-uploaded track is playing jumps back to the
     built-in playlist. */
  $('s-plPrev').addEventListener('click', () => nextTrack(-1));
  $('s-plNext').addEventListener('click', () => nextTrack(1));
  $('s-plShuffle').addEventListener('click', () => { SET.plShuffle = !SET.plShuffle; saveSET(); paint(); });
  /* Reset progress (Phase 7): clears the best fare only. Two-tap confirm —
     first tap arms it for 3 s, second tap wipes. Settings are untouched. */
  let resetProgArm = null;
  $('s-resetprog').addEventListener('click', () => {
    const b = $('s-resetprog');
    if (!resetProgArm) {
      resetProgArm = setTimeout(() => { resetProgArm = null; b.textContent = 'مسح أحسن مشوار'; }, 3000);
      b.textContent = 'متأكد؟ دوس تاني للمسح';
      return;
    }
    clearTimeout(resetProgArm); resetProgArm = null;
    b.textContent = 'مسح أحسن مشوار';
    game.best = 0;
    try { localStorage.removeItem('tuktuk3.best'); } catch (e) {}
    const _b = $('best'); if (_b) _b.textContent = '0';
    toast('التقدم اتمسح', '');
  });
  $('s-reset').addEventListener('click', () => { SET = Object.assign({}, SET_DEFAULTS); saveSET(); applyTod(); paint(); paintMode(); camera.fov = SET.camFov; camera.updateProjectionMatrix(); });
  $('s-close').addEventListener('click', () => { $('settings').classList.add('hidden'); $('gear').style.display = ''; });
  $('gear').addEventListener('click', () => { paint(); $('settings').classList.remove('hidden'); $('gear').style.display = 'none'; });
  /* Dashboard from the pause screen too (Phase 7): same handler as the gear
     button — closing settings drops back to the pause overlay underneath. */
  const ps = $('pause-settings');
  if (ps) ps.addEventListener('click', () => { paint(); $('settings').classList.remove('hidden'); $('gear').style.display = 'none'; });
  paint();
})();

/* ------------------------------------------------------------------ flow */
let running = false, paused = false, lastT = performance.now(), fpsN = 0, fpsT = 0, fps = 0;
function startGame() {
  $('start').classList.add('hidden');
  $('paused').classList.add('hidden');
  $('over').classList.add('hidden');
  running = true; paused = false;
  game.money = 0; game.fares = 0;
  game.chaseT = 0; game.caughtT = 0; game.timeLeft = 0; game.limit = 0;
  hitCooldown = 0; hitGrace = 3;
  player.speed = 0;
  camInit = false;
  hidePolice();
  startRun();
  ensureAudio();
  applyMusic();
  if (actx && actx.state === 'suspended') actx.resume();
}
/* Mode-aware run start (Phase 6): fare/rush open a fare, free roam and chase
   set their own state — no fares, no timer, no shift end in those modes. */
function startRun() {
  markPickup.visible = false; markDest.visible = false; passenger.visible = false;
  if (SET.mode === 'free') {
    game.state = 'free'; game.tx = player.x; game.tz = player.z;
    toast('طيران حر — سوق براحتك، مفيش مؤقت ولا مشاوير', '');
  } else if (SET.mode === 'chase') {
    game.state = 'chase'; game.tx = player.x; game.tz = player.z;
    resetPolice();
    toast('المرور وراك! اهرب ' + CHASE_SURVIVE + ' ثانية', 'bad');
    blip(180);
  } else {
    newFare();
  }
  updateTask();
}
function pauseGame() {
  if (!running) return;
  paused = true;
  $('paused').classList.remove('hidden');
  releaseAll();
}
$('play').addEventListener('click', startGame);
$('again').addEventListener('click', startGame);
$('resume').addEventListener('click', () => { $('paused').classList.add('hidden'); paused = false; });
$('restart').addEventListener('click', startGame);
$('pause').addEventListener('click', () => { if (paused) { $('paused').classList.add('hidden'); paused = false; } else pauseGame(); });

function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  fpsN++; fpsT += dt;
  if (fpsT >= 0.5) { fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0; }
  if (running && !paused) {
    updatePlayer(dt);
    updateTraffic(dt);
    updatePeds(dt);
    updatePolice(dt);
    updateFare(dt);
    checkHits(dt);
    updateAudio();
  }
  updateCamera(dt);
  updateHUD(dt);
  ensureRoute(now);
  drawMinimap(now);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

applyTod();
onResize();
updateCamera(0.016);
requestAnimationFrame(frame);

if (location.hash.indexOf('dev') >= 0) {
  window.__game = game;
  window.__player = player;
  window.__keys = keys;
  window.__camera = camera;
  window.__scene = scene;
  window.__renderer = renderer;
  window.__SET = SET;
  window.__fps = () => fps;
  window.__start = startGame;
  window.__nearestRoad = nearestRoad;
  window.__tuktuk = tuktuk;
  window.__police = police;
  window.__peds = peds;
  window.__headMeshes = headMeshes;
}

/* ------------------------------------------------------------------ route + minimap */
const NAV_CELL = 12, NAV_X0 = -2710, NAV_Z0 = -1400;
const NAV_W = 363, NAV_H = 370;
const navWalk = new Uint8Array(NAV_W * NAV_H);
(function buildNav() {
  for (const s of segs) {
    const r = s.w / 2 + 3.5;
    const i0 = Math.max(0, Math.floor((Math.min(s.x1, s.x2) - r - NAV_X0) / NAV_CELL));
    const i1 = Math.min(NAV_W - 1, Math.floor((Math.max(s.x1, s.x2) + r - NAV_X0) / NAV_CELL));
    const j0 = Math.max(0, Math.floor((Math.min(s.z1, s.z2) - r - NAV_Z0) / NAV_CELL));
    const j1 = Math.min(NAV_H - 1, Math.floor((Math.max(s.z1, s.z2) + r - NAV_Z0) / NAV_CELL));
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const idx = j * NAV_W + i;
        if (navWalk[idx]) continue;
        const cx = NAV_X0 + (i + 0.5) * NAV_CELL, cz = NAV_Z0 + (j + 0.5) * NAV_CELL;
        if (segDist(cx, cz, s).d <= r) navWalk[idx] = 1;
      }
    }
  }
})();

const navG = new Float32Array(NAV_W * NAV_H);
const navFrom = new Int32Array(NAV_W * NAV_H);
const navSeen = new Int32Array(NAV_W * NAV_H);
let navStamp = 0;
const heapF = [], heapI = [];
function heapPush(f, i) {
  heapF.push(f); heapI.push(i);
  let k = heapF.length - 1;
  while (k > 0) {
    const p = (k - 1) >> 1;
    if (heapF[p] <= heapF[k]) break;
    const tf = heapF[p], ti = heapI[p];
    heapF[p] = heapF[k]; heapI[p] = heapI[k];
    heapF[k] = tf; heapI[k] = ti;
    k = p;
  }
}
function heapPop() {
  const top = heapI[0];
  const lf = heapF.pop(), li = heapI.pop();
  if (heapF.length) {
    heapF[0] = lf; heapI[0] = li;
    let k = 0;
    for (;;) {
      const l = k * 2 + 1, r = l + 1;
      let m = k;
      if (l < heapF.length && heapF[l] < heapF[m]) m = l;
      if (r < heapF.length && heapF[r] < heapF[m]) m = r;
      if (m === k) break;
      const tf = heapF[m], ti = heapI[m];
      heapF[m] = heapF[k]; heapI[m] = heapI[k];
      heapF[k] = tf; heapI[k] = ti;
      k = m;
    }
  }
  return top;
}
function cellAt(x, z) {
  const i = Math.floor((x - NAV_X0) / NAV_CELL), j = Math.floor((z - NAV_Z0) / NAV_CELL);
  if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H) return -1;
  return j * NAV_W + i;
}
function walkableNear(idx) {
  if (idx < 0) return -1;
  if (navWalk[idx]) return idx;
  const ci = idx % NAV_W, cj = (idx / NAV_W) | 0;
  for (let r = 1; r <= 8; r++) {
    for (let di = -r; di <= r; di++) {
      for (let dj = -r; dj <= r; dj++) {
        if (Math.abs(di) !== r && Math.abs(dj) !== r) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H) continue;
        const k = j * NAV_W + i;
        if (navWalk[k]) return k;
      }
    }
  }
  return -1;
}
function findPath(sx, sz, tx, tz) {
  const s0 = walkableNear(cellAt(sx, sz));
  const t0 = walkableNear(cellAt(tx, tz));
  if (s0 < 0 || t0 < 0) return [];
  navStamp++;
  heapF.length = 0; heapI.length = 0;
  const ti = t0 % NAV_W, tj = (t0 / NAV_W) | 0;
  const h = (idx) => {
    const i = idx % NAV_W, j = (idx / NAV_W) | 0;
    const dx = Math.abs(i - ti), dz = Math.abs(j - tj);
    return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
  };
  navG[s0] = 0; navFrom[s0] = -1; navSeen[s0] = navStamp;
  heapPush(h(s0), s0);
  let pops = 0, found = false;
  while (heapF.length && pops < 26000) {
    const cur = heapPop(); pops++;
    if (cur === t0) { found = true; break; }
    const ci = cur % NAV_W, cj = (cur / NAV_W) | 0;
    const g0 = navG[cur];
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H) continue;
        const k = j * NAV_W + i;
        if (!navWalk[k]) continue;
        if (di && dj && (!navWalk[cj * NAV_W + i] || !navWalk[j * NAV_W + ci])) continue;
        const step = (di && dj) ? Math.SQRT2 : 1;
        const ng = g0 + step;
        if (navSeen[k] === navStamp && navG[k] <= ng) continue;
        navSeen[k] = navStamp; navG[k] = ng; navFrom[k] = cur;
        heapPush(ng + h(k), k);
      }
    }
  }
  if (!found) return [];
  const out = [];
  let cur = t0;
  while (cur >= 0) {
    out.push({ x: NAV_X0 + ((cur % NAV_W) + 0.5) * NAV_CELL, z: NAV_Z0 + (((cur / NAV_W) | 0) + 0.5) * NAV_CELL });
    cur = navFrom[cur];
    if (out.length > 900) break;
  }
  out.reverse();
  out.unshift({ x: sx, z: sz });
  out.push({ x: tx, z: tz });
  return out;
}

let routePts = [], routeKey = '', routeAt = 0, routeStart = null;
function ensureRoute(now) {
  /* Free roam and chase have no destination: no route line, no target dot. */
  if (game.state === 'free' || game.state === 'chase') { routePts = []; return; }
  const key = game.state + ':' + Math.round(game.tx) + ',' + Math.round(game.tz);
  const moved = routeStart ? Math.hypot(player.x - routeStart.x, player.z - routeStart.z) : 1e9;
  if (key === routeKey && moved < 40 && now - routeAt < 9000) return;
  if (now - routeAt < 900) return;
  routeKey = key; routeAt = now;
  routeStart = { x: player.x, z: player.z };
  routePts = findPath(player.x, player.z, game.tx, game.tz);
}

const mmCanvas = $('minimap');
const mctx = mmCanvas.getContext('2d');
let mmSize = 126, mmDpr = 1;
function sizeMinimap() {
  const r = mmCanvas.getBoundingClientRect();
  mmDpr = Math.min(window.devicePixelRatio || 1, 2);
  mmSize = Math.max(90, Math.round(r.width || 126));
  mmCanvas.width = Math.round(mmSize * mmDpr);
  mmCanvas.height = Math.round(mmSize * mmDpr);
}
let mmTick = 0;
function drawMinimap(now) {
  if (!mmSize) return;
  const half = mmSize / 2;
  const range = 190;
  const K = half / range;
  const t = now / 1000;
  mctx.setTransform(mmDpr, 0, 0, mmDpr, 0, 0);
  mctx.clearRect(0, 0, mmSize, mmSize);
  mctx.save();
  mctx.beginPath();
  mctx.arc(half, half, half - 1, 0, TAU);
  mctx.clip();
  mctx.fillStyle = '#171420';
  mctx.fillRect(0, 0, mmSize, mmSize);
  mctx.translate(half, half);
  mctx.rotate(player.ang + Math.PI);
  mctx.scale(K, K);
  mctx.translate(-player.x, -player.z);
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';
  const lim = range * 1.7;
  for (const L of LINES) {
    let started = false;
    mctx.beginPath();
    for (let i = 0; i < L.pts.length; i++) {
      const p = L.pts[i];
      if (Math.abs(p.x - player.x) > lim || Math.abs(p.z - player.z) > lim) { started = false; continue; }
      if (!started) { mctx.moveTo(p.x, p.z); started = true; }
      else mctx.lineTo(p.x, p.z);
    }
    mctx.strokeStyle = L.w >= 15 ? 'rgba(150,162,186,.85)' : 'rgba(108,118,140,.7)';
    mctx.lineWidth = Math.max(2.4, L.w * 0.62);
    mctx.stroke();
  }
  if (routePts.length > 1) {
    mctx.beginPath();
    mctx.moveTo(routePts[0].x, routePts[0].z);
    for (let i = 1; i < routePts.length; i++) mctx.lineTo(routePts[i].x, routePts[i].z);
    mctx.strokeStyle = 'rgba(255,212,121,.95)';
    mctx.lineWidth = 3.4 / K;
    mctx.stroke();
  }
  const isPick = game.state === 'pickup';
  const col = isPick ? '#7ee0a8' : '#ffd479';
  const pulse = 6.5 + Math.sin(t * 3.4) * 2.2;
  if (game.state === 'pickup' || game.state === 'dropoff') {
    mctx.beginPath();
    mctx.arc(game.tx, game.tz, pulse / K, 0, TAU);
    mctx.strokeStyle = col;
    mctx.lineWidth = 2 / K;
    mctx.stroke();
    mctx.beginPath();
    mctx.arc(game.tx, game.tz, 4.4 / K, 0, TAU);
    mctx.fillStyle = col;
    mctx.fill();
  }
  mctx.restore();
  mctx.save();
  mctx.translate(half, half);
  mctx.beginPath();
  mctx.moveTo(0, -8);
  mctx.lineTo(5.5, 7);
  mctx.lineTo(0, 3.5);
  mctx.lineTo(-5.5, 7);
  mctx.closePath();
  mctx.fillStyle = '#ffffff';
  mctx.fill();
  mctx.strokeStyle = 'rgba(0,0,0,.5)';
  mctx.lineWidth = 1;
  mctx.stroke();
  mctx.restore();
  if (routePts.length > 1) {
    const last = routePts[routePts.length - 1];
    const dx = last.x - player.x, dz = last.z - player.z;
    const ca = Math.cos(player.ang), sa = Math.sin(player.ang);
    const rx = dx * ca - dz * sa;
    const rz = dx * sa + dz * ca;
    if (Math.hypot(rx, rz) > range * 0.92) {
      const a = Math.atan2(rx, -rz);
      mctx.save();
      mctx.translate(half + Math.sin(a) * (half - 9), half - Math.cos(a) * (half - 9));
      mctx.rotate(a);
      mctx.beginPath();
      mctx.moveTo(0, -5); mctx.lineTo(4.5, 4); mctx.lineTo(-4.5, 4);
      mctx.closePath();
      mctx.fillStyle = col;
      mctx.fill();
      mctx.restore();
    }
  }
}

/* ------------------------------------------------------------------ soundtrack */
/* ------------------------------------------------------------------ music playlist (Phase 7)
   Built-in tracks are CC BY 4.0, shipped in music/ — see music/README.md
   and the credits on the start screen. A user-uploaded track (IndexedDB
   'tuktuk3'/'files'/'music') overrides the playlist until cleared, then the
   playlist resumes. Deliberately NO commercial mahraganat: Hamo El-Marshdy
   and Hamo El-Geld are copyrighted (see music-research.md) — never ship
   their recordings in this public repo. */
const PLAYLIST = [
  { file: 'music/desert-city.mp3', title: 'Desert City', artist: 'Kevin MacLeod', credit: 'Desert City — Kevin MacLeod (incompetech.com), CC BY 4.0' },
  { file: 'music/ibn-al-noor.mp3', title: 'Ibn Al-Noor', artist: 'Kevin MacLeod', credit: 'Ibn Al-Noor — Kevin MacLeod (incompetech.com), CC BY 4.0' },
  { file: 'music/return-of-the-mummy.mp3', title: 'Return of the Mummy', artist: 'Kevin MacLeod', credit: 'Return of the Mummy — Kevin MacLeod (incompetech.com), CC BY 4.0' },
  { file: 'music/wandering-desert-caravan.mp3', title: 'Wandering Desert Caravan', artist: 'BudgetPixel', credit: 'Wandering Desert Caravan — BudgetPixel (budgetpixel.com), CC BY 4.0' }
];
const musicEl = new Audio();
musicEl.loop = false; /* playlist advances on 'ended'; a custom upload loops */
musicEl.preload = 'auto';
musicEl.crossOrigin = 'anonymous';
let musicURL = null, musicName = '', musicCustom = false;
const elMusicName = $('s-musicname');

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('tuktuk3', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('files')) r.result.createObjectStore('files'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(key) {
  try {
    const db = await openDB();
    return await new Promise((res, rej) => {
      const q = db.transaction('files', 'readonly').objectStore('files').get(key);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  } catch (e) { return null; }
}
async function idbPut(key, val) {
  try {
    const db = await openDB();
    await new Promise((res, rej) => {
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').put(val, key);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  } catch (e) {}
}
async function idbDel(key) {
  try {
    const db = await openDB();
    await new Promise((res, rej) => {
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').delete(key);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  } catch (e) {}
}
function paintMusicName() {
  if (elMusicName) elMusicName.textContent = musicName || 'مفيش تراك';
  const c = $('s-musiccredit');
  if (c) c.textContent = musicCustom ? 'تراك من جهازك' : (PLAYLIST[SET.plTrack] ? PLAYLIST[SET.plTrack].credit : '');
}
/* Play built-in playlist track i (wraps). Clears any custom upload state. */
function playBuiltIn(i) {
  if (!PLAYLIST.length) return;
  SET.plTrack = ((i % PLAYLIST.length) + PLAYLIST.length) % PLAYLIST.length;
  saveSET();
  musicCustom = false;
  musicEl.loop = false;
  if (musicURL) { try { URL.revokeObjectURL(musicURL); } catch (e) {} }
  musicURL = null;
  const t = PLAYLIST[SET.plTrack];
  musicEl.src = t.file;
  musicName = t.title + ' — ' + t.artist;
  paintMusicName();
  applyMusic();
}
/* Step through the playlist; shuffle picks a different track at random.
   From a custom upload, any step jumps back to the built-in playlist. */
function nextTrack(dir) {
  if (!PLAYLIST.length) return;
  if (SET.plShuffle && PLAYLIST.length > 1) {
    let n;
    do { n = (Math.random() * PLAYLIST.length) | 0; } while (n === SET.plTrack);
    playBuiltIn(n);
  } else playBuiltIn(SET.plTrack + dir);
}
musicEl.addEventListener('ended', () => { if (!musicCustom) nextTrack(1); });
function useTrack(blob, name) {
  musicCustom = true;
  musicEl.loop = true; /* a single uploaded track loops, as before */
  if (musicURL) { try { URL.revokeObjectURL(musicURL); } catch (e) {} }
  musicURL = URL.createObjectURL(blob);
  musicEl.src = musicURL;
  musicName = name || 'تراك';
  paintMusicName();
  applyMusic();
}
function applyMusic() {
  musicEl.volume = clamp(SET.musicVol, 0, 1);
  musicEl.muted = !SET.musicOn;
  if (!musicEl.src) return;
  if (SET.musicOn && running && !paused) musicEl.play().catch(() => {});
  else musicEl.pause();
}
async function loadMusic() {
  const rec = await idbGet('music');
  if (rec && rec.blob) useTrack(rec.blob, rec.name);
  else playBuiltIn(SET.plTrack || 0); /* sets src; applyMusic gates playback */
}
$('s-musicfile').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  useTrack(f, f.name);
  await idbPut('music', { blob: f, name: f.name });
  toast('التراك اتضاف: ' + f.name, 'good');
});
$('s-musicclear').addEventListener('click', async () => {
  musicEl.pause();
  musicEl.removeAttribute('src');
  musicEl.load();
  if (musicURL) { try { URL.revokeObjectURL(musicURL); } catch (e) {} }
  musicURL = null; musicName = '';
  await idbDel('music');
  playBuiltIn(SET.plTrack || 0); /* back to the built-in playlist */
  toast('التراك اتمسح', '');
});

sizeMinimap();
window.addEventListener('resize', sizeMinimap);
loadMusic();

/* ------------------------------------------------------------------ optional photos (Phase 7)
   Ahmed's own photos only — never ship press/publisher photos (see
   photos/README.md). Drop files in photos/ and the game picks them up;
   when a file is missing nothing happens and the default look stays.
   - photos/start-bg.jpg : start-screen background (dimmed by a dark overlay)
   - photos/billboard.jpg : in-3D billboard beside the road at the spawn
     point, facing the road. Reposition by editing BILLBOARD_* below. */
(function optionalPhotos() {
  const img = new Image();
  img.onload = () => {
    const s = $('start');
    if (!s) return;
    s.style.backgroundImage = 'linear-gradient(rgba(10,8,14,.55),rgba(10,8,14,.88)), url(photos/start-bg.jpg)';
    s.style.backgroundSize = 'cover';
    s.style.backgroundPosition = 'center';
  };
  img.onerror = () => {};
  img.src = 'photos/start-bg.jpg';

  const BILLBOARD_W = 6, BILLBOARD_H = 3.5, BILLBOARD_FWD = 6, BILLBOARD_SIDE = 7, BILLBOARD_Y = 2.4;
  new THREE.TextureLoader().load('photos/billboard.jpg', (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(BILLBOARD_W, BILLBOARD_H);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const board = new THREE.Mesh(geo, mat);
    const fx = Math.cos(player.ang), fz = Math.sin(player.ang);
    const rx = -fz, rz = fx; /* right of the driving direction */
    board.position.set(player.x + fx * BILLBOARD_FWD + rx * BILLBOARD_SIDE, BILLBOARD_Y, player.z + fz * BILLBOARD_FWD + rz * BILLBOARD_SIDE);
    board.rotation.y = Math.atan2(-rx, -rz); /* face the road */
    scene.add(board);
    /* Two simple posts so it doesn't float. */
    const postGeo = new THREE.BoxGeometry(0.18, BILLBOARD_Y, 0.18);
    const postMat = new THREE.MeshBasicMaterial({ color: 0x3a3340 });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(postGeo, postMat);
      /* posts sit at the board's left/right ends (its local x-axis). */
      const lx = Math.cos(board.rotation.y), lz = -Math.sin(board.rotation.y);
      p.position.set(board.position.x + lx * s * (BILLBOARD_W / 2 - 0.4), BILLBOARD_Y / 2, board.position.z + lz * s * (BILLBOARD_W / 2 - 0.4));
      scene.add(p);
    }
  }, undefined, () => {});
})();
if (location.hash.indexOf('dev') >= 0) {
  window.__route = () => routePts;
  window.__findPath = findPath;
  window.__music = musicEl;
  window.__useTrack = useTrack;
  window.__minimap = mmCanvas;
}

