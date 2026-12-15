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
  tod: 'dusk', sound: true, labels: true,
  topSpeed: 55, steering: 1.0,
  musicVol: 0.55, musicOn: true
};
const SET_KEY = 'tuktuk3.set.v1';
let SET = Object.assign({}, SET_DEFAULTS);
try {
  const raw = localStorage.getItem(SET_KEY);
  if (raw) Object.assign(SET, JSON.parse(raw));
} catch (e) {}
function saveSET() {
  try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) {}
}

/* ------------------------------------------------------------------ renderer */
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(SET.camFov, window.innerWidth / window.innerHeight, 0.1, 1400);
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

const texWalk = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#b8ae9b'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) {
    const v = (Math.random() * 30) | 0;
    g.fillStyle = 'rgba(' + (150 + v) + ',' + (140 + v) + ',' + (122 + v) + ',.55)';
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  g.strokeStyle = 'rgba(90,84,72,.45)'; g.lineWidth = 2;
  g.strokeRect(0, 0, w, h);
  g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
});

const texDirt = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#6d6252'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2200; i++) {
    const v = (Math.random() * 40) | 0;
    g.fillStyle = 'rgba(' + (96 + v) + ',' + (86 + v) + ',' + (70 + v) + ',.5)';
    g.fillRect(Math.random() * w, Math.random() * h, 2.4, 2.4);
  }
});

/* ---- facade textures: three distinct variants ---- */
function makeFacadeSet(o) {
  const win = [];
  const cw = 1 / o.cols, ch = 1 / o.rows;
  for (let r = 0; r < o.rows; r++) {
    for (let c = 0; c < o.cols; c++) {
      win.push({
        u: c * cw + cw * (0.5 - o.winW / 2),
        v: 1 - (r + 1) * ch + ch * (0.5 - o.winH / 2),
        w: cw * o.winW, h: ch * o.winH, lit: Math.random() < o.litP
      });
    }
  }
  const map = makeTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1300; i++) {
      g.fillStyle = 'rgba(204,198,188,.28)';
      g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
    if (o.balcony) {
      for (let r = 0; r < o.rows; r++) {
        const y = h * (1 - (r + 1) / o.rows) + h * 0.02;
        g.fillStyle = 'rgba(118,110,98,.5)';
        g.fillRect(0, y, w, h * 0.012);
      }
    }
    for (const q of win) {
      const x = q.u * w, y = (1 - q.v - q.h) * h, ww = q.w * w, wh = q.h * h;
      g.fillStyle = '#8b8375'; g.fillRect(x - 3, y - 3, ww + 6, wh + 6);
      g.fillStyle = q.lit ? '#ffd79a' : '#2b2f3a';
      g.fillRect(x, y, ww, wh);
      g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x, y, ww, wh * 0.18);
      g.strokeStyle = 'rgba(38,38,42,.5)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x + ww / 2, y); g.lineTo(x + ww / 2, y + wh); g.stroke();
      if (o.shutter) {
        g.fillStyle = 'rgba(46,54,48,.85)';
        g.fillRect(x - ww * 0.22, y, ww * 0.18, wh);
        g.fillRect(x + ww * 1.04, y, ww * 0.18, wh);
      }
    }
  });
  const emi = makeTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000000'; g.fillRect(0, 0, w, h);
    for (const q of win) {
      if (!q.lit) continue;
      g.fillStyle = '#ffd9a4';
      g.fillRect(q.u * w, (1 - q.v - q.h) * h, q.w * w, q.h * h);
    }
  });
  return { map, emi };
}
const SHOPS = ['#2f5f4a', '#7a3f3a', '#3c4f7a', '#8a6a33', '#4a4a52', '#5c3f5e'];
const FACADES = [
  makeFacadeSet({ cols: 4, rows: 2, winW: 0.50, winH: 0.60, litP: 0.20, balcony: false, shutter: false }),
  makeFacadeSet({ cols: 3, rows: 2, winW: 0.62, winH: 0.46, litP: 0.17, balcony: true, shutter: false }),
  makeFacadeSet({ cols: 5, rows: 2, winW: 0.60, winH: 0.56, litP: 0.24, balcony: false, shutter: true })
];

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
  for (const m of bldMats) m.emissiveIntensity = SET.tod === 'day' ? 0.22 : 1.15;
  if (typeof shopMat !== 'undefined' && shopMat) shopMat.emissiveIntensity = SET.tod === 'day' ? 0.12 : 0.55;
}

/* ------------------------------------------------------------------ street data */
const CLS_W = { trunk: 26, primary: 20, secondary: 15, tertiary: 12, residential: 9, service: 7, footway: 3, unclassified: 9 };
const W2 = OSM_W / 2, H2 = OSM_H / 2;
const LINES = [];        // { pts:[{x,z}], w, name, cls }
const segs = [];
for (const st of STREETS) {
  const w = CLS_W[st.c] || 9;
  for (const line of st.p) {
    if (line.length < 2) continue;
    const pts = line.map((p) => ({ x: p[0] - W2, z: p[1] - H2 }));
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
  new THREE.PlaneGeometry(3400, 3400),
  new THREE.MeshStandardMaterial({ map: (() => { const t = texDirt.clone(); t.needsUpdate = true; t.repeat.set(90, 90); return t; })(), roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.04, 0);
scene.add(ground);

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

    const wy = 0.17;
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
      { x: iL[i].x, y: 0, z: iL[i].z }, { x: iL[i + 1].x, y: 0, z: iL[i + 1].z },
      { x: iL[i + 1].x, y: wy, z: iL[i + 1].z }, { x: iL[i].x, y: wy, z: iL[i].z },
      [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], nl, null);
    if (okR) addQuad(B_kerb,
      { x: iR[i].x, y: 0, z: iR[i].z }, { x: iR[i + 1].x, y: 0, z: iR[i + 1].z },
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
const matWalk = new THREE.MeshStandardMaterial({ map: texWalk, roughness: 0.95, color: 0xd9d2c4, side: THREE.DoubleSide });
const matKerb = new THREE.MeshStandardMaterial({ color: 0xcfc8ba, roughness: 0.95, side: THREE.DoubleSide });
const matDash = new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.9, side: THREE.DoubleSide });
scene.add(new THREE.Mesh(toGeom(B_asphalt), matAsphalt));
scene.add(new THREE.Mesh(toGeom(B_walk), matWalk));
scene.add(new THREE.Mesh(toGeom(B_kerb), matKerb));
scene.add(new THREE.Mesh(toGeom(B_dash), matDash));

/* ------------------------------------------------------------------ buildings */
const WALLS_OK = [0xe8dcc2, 0xd7b98d, 0xc9a276, 0xefe6d2, 0xb7a390, 0xd9b7a4, 0xc08a6a, 0xa8b3a6, 0xb2a48e, 0xe0c9a6, 0xcfc3b4, 0xa98f76];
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

const texShop = makeTex(256, 128, (g, w, h) => {
  g.fillStyle = '#2a2e36'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    const x = i * (w / 3);
    g.fillStyle = SHOPS[(i * 2 + 1) % SHOPS.length];
    g.fillRect(x + 2, 2, w / 3 - 4, h * 0.14);
    g.fillStyle = 'rgba(14,16,22,.88)';
    g.fillRect(x + 6, h * 0.18, w / 3 - 12, h * 0.6);
    g.fillStyle = 'rgba(255,214,150,.5)';
    g.fillRect(x + 10, h * 0.24, w / 3 - 20, h * 0.42);
    g.fillStyle = 'rgba(20,22,28,.7)';
    g.fillRect(x + w / 6 - 2, h * 0.18, 4, h * 0.6);
  }
  g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, h * 0.9, w, h * 0.1);
});
const texShopEmi = makeTex(256, 128, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    const x = i * (w / 3);
    g.fillStyle = 'rgba(255,206,140,.75)';
    g.fillRect(x + 10, h * 0.26, w / 3 - 20, h * 0.3);
  }
});
const B_bld = [newBuf(true), newBuf(true), newBuf(true)];
const B_shop = newBuf(true);
const B_roof = newBuf(true);
const tankPos = [];
const _c = new THREE.Color();
const PLAIN_UV = [[0.9, 0.9], [0.99, 0.9], [0.99, 0.99], [0.9, 0.99]];

function addBuilding(cx, cz, w, d, h, ang, hex, collide, faceN) {
  const c = Math.cos(ang), sn = Math.sin(ang);
  const P = (lx, lz) => ({ x: cx + lx * c - lz * sn, z: cz + lx * sn + lz * c });
  const hw = w / 2, hd = d / 2;
  const A = P(-hw, -hd), Bp = P(hw, -hd), C = P(hw, hd), D = P(-hw, hd);
  const col = _c.setHex(hex).multiplyScalar(rand(0.86, 1.08)).clone();
  const v = Math.abs(Math.round(cx * 7 + cz * 13)) % 3;
  const B = B_bld[v];
  const y1 = h, y0 = 0;
  const uw = Math.max(1, Math.round(w / 3.4)), ud = Math.max(1, Math.round(d / 3.4));
  const V = (p, y) => ({ x: p.x, y, z: p.z });
  const n1 = { x: -sn, y: 0, z: c }, n2 = { x: c, y: 0, z: sn };
  const SHOP_H = Math.min(3.4, h * 0.45);
  const vh = Math.max(1, Math.round((h - SHOP_H) / 3.2));
  const wall = (p0, p1, n, width) => {
    const us = Math.max(1, width / 3.4);
    addQuad(B_shop, V(p0, 0), V(p1, 0), V(p1, SHOP_H), V(p0, SHOP_H), [[0, 0], [us, 0], [us, 1], [0, 1]], n, col);
    const uu = Math.max(1, width / 3.6);
    addQuad(B, V(p0, SHOP_H), V(p1, SHOP_H), V(p1, h), V(p0, h), [[0, 0], [uu, 0], [uu, vh], [0, vh]], n, col);
  };
  wall(A, Bp, { x: -n1.x, y: 0, z: -n1.z }, w);
  wall(Bp, C, n2, d);
  wall(C, D, n1, w);
  wall(D, A, { x: -n2.x, y: 0, z: -n2.z }, d);
  addQuad(B_roof, V(A, y1), V(Bp, y1), V(C, y1), V(D, y1), PLAIN_UV, UP, col.clone().multiplyScalar(0.72));

  /* balconies on the face that looks at the street */
  if (faceN && h > 7) {
    const fn = [{ x: sn, z: -c }, { x: c, z: sn }, { x: -sn, z: c }, { x: -c, z: -sn }];
    const edges = [[A, Bp], [Bp, C], [C, D], [D, A]];
    let bi = 0, bd = -2;
    for (let i = 0; i < 4; i++) {
      const dd = fn[i].x * faceN.x + fn[i].z * faceN.z;
      if (dd > bd) { bd = dd; bi = i; }
    }
    const p0 = edges[bi][0], p1 = edges[bi][1], nn = fn[bi];
    const bcol = col.clone().multiplyScalar(0.88);
    for (let y = 3.9; y < h - 1.6; y += 3.1) {
      if (Math.random() < 0.42) continue;
      const t0 = 0.16, t1 = 0.84, out = 0.8;
      const q0 = { x: p0.x + (p1.x - p0.x) * t0, z: p0.z + (p1.z - p0.z) * t0 };
      const q1 = { x: p0.x + (p1.x - p0.x) * t1, z: p0.z + (p1.z - p0.z) * t1 };
      const e0 = { x: q0.x + nn.x * out, z: q0.z + nn.z * out };
      const e1 = { x: q1.x + nn.x * out, z: q1.z + nn.z * out };
      addQuad(B, { x: q0.x, y: y + 0.14, z: q0.z }, { x: q1.x, y: y + 0.14, z: q1.z },
        { x: e1.x, y: y + 0.14, z: e1.z }, { x: e0.x, y: y + 0.14, z: e0.z }, PLAIN_UV, UP, bcol);
      addQuad(B, { x: e0.x, y: y + 0.14, z: e0.z }, { x: e1.x, y: y + 0.14, z: e1.z },
        { x: e1.x, y: y + 0.62, z: e1.z }, { x: e0.x, y: y + 0.62, z: e0.z }, PLAIN_UV, nn, bcol.clone().multiplyScalar(0.92));
    }
  }
  if (Math.random() < 0.6 && h > 8) {
    tankPos.push({ x: cx + rand(-hw * 0.5, hw * 0.5), z: cz + rand(-hd * 0.5, hd * 0.5), y: h + 0.75, r: rand(0.75, 1.05) });
  }
  if (collide !== false) {
    const o = { x: cx, z: cz, hw, hd, cos: c, sin: sn, h };
    obbs.push(o); bAdd(o);
  }
}

const placed = [];
function placeBuilding(cx, cz, w, d, h, ang, faceN) {
  for (const o of bNear(cx, cz, 26)) {
    if (Math.hypot(o.x - cx, o.z - cz) < (Math.max(o.hw, o.hd) + Math.max(w, d)) * 0.6) return false;
  }
  const cs = Math.cos(ang), sn = Math.sin(ang);
  for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) {
    const px = cx + lx * cs - lz * sn, pz = cz + lx * sn + lz * cs;
    const nr = nearestRoad(px, pz, 60);
    if (nr && nr.edge < 0.2) return false;
  }
  addBuilding(cx, cz, w, d, h, ang, pick(WALLS_OK), true, faceN);
  if (Math.random() < 0.4) {
    const sw2 = w * rand(0.28, 0.5), sd2 = d * rand(0.28, 0.5);
    addBuilding(cx + rand(-w * 0.18, w * 0.18), cz + rand(-d * 0.18, d * 0.18), sw2, sd2, h + rand(1.4, 3.2), ang, pick(WALLS_OK), false, null);
  }
  placed.push(1);
  return true;
}

const ARCH = [
  { p: 0.32, ww: [13, 21], dd: [9, 13], hh: [6, 9] },
  { p: 0.34, ww: [9, 15], dd: [9, 14], hh: [11, 17] },
  { p: 0.20, ww: [5, 8], dd: [8, 12], hh: [8, 16] },
  { p: 0.14, ww: [15, 23], dd: [10, 16], hh: [17, 25] }
];
function pickArch() {
  let r = Math.random(), acc = 0;
  for (const a of ARCH) { acc += a.p; if (r <= acc) return a; }
  return ARCH[0];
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
    const step = 12;
    const n = Math.max(1, Math.floor(segLen / step));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      for (const side of [1, -1]) {
        if (Math.random() < 0.1) continue;
        const arch = pickArch();
        const d = rand(arch.dd[0], arch.dd[1]);
        const w = rand(arch.ww[0], arch.ww[1]);
        const off = half + 3.2 + d / 2 + rand(0.2, 2.0);
        const cx = px + nx * side * off, cz = pz + nz * side * off;
        const dc = Math.hypot(cx, cz) / 520;
        const h = clamp(rand(arch.hh[0], arch.hh[1]) * (1 + (1 - clamp(dc, 0, 1)) * 0.18), 5.5, 27);
        placeBuilding(cx, cz, w, d, h, ang, { x: -nx * side, z: -nz * side });
      }
    }
  }
}

const bldMats = FACADES.map((f) => new THREE.MeshStandardMaterial({
  map: f.map, emissiveMap: f.emi, emissive: new THREE.Color(0xffc98a),
  emissiveIntensity: 1.1, vertexColors: true, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide
}));
for (let i = 0; i < 3; i++) scene.add(new THREE.Mesh(toGeom(B_bld[i]), bldMats[i]));
const shopMat = new THREE.MeshStandardMaterial({
  map: texShop, emissiveMap: texShopEmi, emissive: new THREE.Color(0xffc98a),
  emissiveIntensity: 0.55, vertexColors: true, roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide
});
scene.add(new THREE.Mesh(toGeom(B_shop), shopMat));
const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, color: 0x9d968a });
scene.add(new THREE.Mesh(toGeom(B_roof), roofMat));

/* rooftop water tanks */
if (tankPos.length) {
  const tankGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const tankMesh = new THREE.InstancedMesh(tankGeo, new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.8 }), tankPos.length);
  const dm = new THREE.Object3D();
  tankPos.forEach((t, i) => {
    dm.position.set(t.x, t.y, t.z);
    dm.scale.set(t.r, 1.5, t.r);
    dm.rotation.set(0, Math.random() * TAU, 0);
    dm.updateMatrix();
    tankMesh.setMatrixAt(i, dm.matrix);
  });
  tankMesh.instanceMatrix.needsUpdate = true;
  scene.add(tankMesh);
}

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
function makeWheel(r, w) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), matTyre);
  m.rotation.z = Math.PI / 2;
  return m;
}

const tuktuk = new THREE.Group();
tuktuk.add(boxMesh(1.5, 0.5, 2.9, matBlue, 0, 0.55, 0));
tuktuk.add(boxMesh(1.56, 0.34, 2.96, matYellow, 0, 0.86, 0));
tuktuk.add(boxMesh(1.44, 0.9, 1.62, matYellow, 0, 1.45, -0.52));
tuktuk.add(boxMesh(1.6, 0.12, 1.9, matYellow, 0, 1.95, -0.5));
tuktuk.add(boxMesh(1.34, 0.42, 0.8, matYellow, 0, 1.12, 1.02));
tuktuk.add(boxMesh(1.24, 0.62, 0.07, matGlass, 0, 1.55, 0.36));
tuktuk.add(boxMesh(0.09, 0.62, 0.5, matDark, -0.68, 1.55, -0.1));
tuktuk.add(boxMesh(0.09, 0.62, 0.5, matDark, 0.68, 1.55, -0.1));
tuktuk.add(boxMesh(1.2, 0.72, 0.08, matDark, 0, 1.42, -1.34));
tuktuk.add(boxMesh(1.14, 0.5, 1.1, new THREE.MeshStandardMaterial({ color: 0x8d2f2f, roughness: 0.9 }), 0, 1.05, -0.85));
tuktuk.add(boxMesh(1.14, 0.42, 0.12, new THREE.MeshStandardMaterial({ color: 0x6f2424, roughness: 0.9 }), 0, 1.5, -1.22));
tuktuk.add(boxMesh(0.1, 0.1, 1.5, matDark, -0.62, 1.99, -0.5));
tuktuk.add(boxMesh(0.1, 0.1, 1.5, matDark, 0.62, 1.99, -0.5));
tuktuk.add(boxMesh(1.2, 0.06, 0.7, matBlue, 0, 1.02, -0.7));
tuktuk.add(boxMesh(1.4, 0.14, 0.16, matDark, 0, 0.42, -1.48));
tuktuk.add(boxMesh(1.16, 0.08, 0.1, matDark, 0, 1.82, -1.32));
const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), matDark);
pipe.rotation.x = Math.PI / 2; pipe.position.set(0.5, 0.45, -1.5); tuktuk.add(pipe);
const wF = makeWheel(0.33, 0.22); wF.position.set(0, 0.33, 1.18); tuktuk.add(wF);
const wL = makeWheel(0.34, 0.24); wL.position.set(-0.7, 0.34, -0.95); tuktuk.add(wL);
const wR = makeWheel(0.34, 0.24); wR.position.set(0.7, 0.34, -0.95); tuktuk.add(wR);
const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), matHead); hl1.position.set(-0.42, 1.02, 1.44); tuktuk.add(hl1);
const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), matHead); hl2.position.set(0.42, 1.02, 1.44); tuktuk.add(hl2);
const tl1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), matTail); tl1.position.set(-0.52, 0.9, -1.47); tuktuk.add(tl1);
const tl2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), matTail); tl2.position.set(0.52, 0.9, -1.47); tuktuk.add(tl2);
const driver = new THREE.Group();
driver.add(boxMesh(0.42, 0.52, 0.3, new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.9 }), 0, 0, 0));
const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshStandardMaterial({ color: 0x9a7550, roughness: 0.9 }));
dHead.position.set(0, 0.38, 0); driver.add(dHead);
driver.position.set(-0.34, 1.36, 0.28);
tuktuk.add(driver);
const passenger = new THREE.Group();
passenger.add(boxMesh(0.44, 0.54, 0.3, new THREE.MeshStandardMaterial({ color: 0x3d5a7a, roughness: 0.9 }), 0, 0, 0));
const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshStandardMaterial({ color: 0xa8835c, roughness: 0.9 }));
pHead.position.set(0, 0.4, 0); passenger.add(pHead);
passenger.position.set(0.34, 1.3, -0.7);
passenger.visible = false;
tuktuk.add(passenger);

/* front end, mudguard, canopy stripe, mirrors */
tuktuk.add(boxMesh(1.5, 0.16, 0.3, matDark, 0, 0.5, 1.5));
const nose = boxMesh(1.2, 0.42, 0.5, matYellow, 0, 0.86, 1.36);
nose.rotation.x = -0.18; tuktuk.add(nose);
tuktuk.add(boxMesh(1.56, 0.1, 0.34, matDark, 0, 1.02, 1.44));
const guard = boxMesh(0.5, 0.16, 0.9, matBlue, 0, 0.62, 1.16);
tuktuk.add(guard);
tuktuk.add(boxMesh(1.62, 0.06, 0.24, matYellow, 0, 2.03, -0.5));
tuktuk.add(boxMesh(0.1, 0.12, 0.22, matDark, -0.86, 1.6, 0.62));
tuktuk.add(boxMesh(0.1, 0.12, 0.22, matDark, 0.86, 1.6, 0.62));
tuktuk.add(boxMesh(0.06, 0.06, 0.3, matDark, -0.9, 1.62, 0.5));
tuktuk.add(boxMesh(0.06, 0.06, 0.3, matDark, 0.9, 1.62, 0.5));
tuktuk.add(boxMesh(0.5, 0.5, 0.06, matGlass, 0, 1.42, -1.3));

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
function setInst(mesh, i, x, z, ang, scaleY) {
  dummy.position.set(x, 0, z);
  dummy.rotation.set(0, ang, 0);
  dummy.scale.set(1, scaleY || 1, 1);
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

/* pedestrians: bodies tinted + heads fixed */
const pedB = newBuf(true), headB = newBuf(true);
boxInto(pedB, 0, 0.78, 0, 0.44, 1.2, 0.32, 0xffffff);
boxInto(headB, 0, 1.52, 0, 0.3, 0.32, 0.3, 0xa8835c);
const PED_N = 44;
const pedMesh = new THREE.InstancedMesh(toGeom(pedB), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), PED_N);
const headMesh = new THREE.InstancedMesh(toGeom(headB), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), PED_N);
pedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
headMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pedMesh.frustumCulled = false; headMesh.frustumCulled = false;
scene.add(pedMesh); scene.add(headMesh);
for (let i = 0; i < PED_N; i++) {
  _cc.setHex(pick(PED_COLS));
  pedMesh.setColorAt(i, _cc);
  headMesh.setColorAt(i, new THREE.Color(0xffffff));
}
pedMesh.instanceColor.needsUpdate = true;
headMesh.instanceColor.needsUpdate = true;
const peds = [];
for (let i = 0; i < PED_N; i++) {
  const li = pick(drivable);
  peds.push({ idx: i, li, d: rand(0, lineLen[li].total), speed: rand(0.6, 1.3), dir: Math.random() < 0.5 ? 1 : -1, side: Math.random() < 0.5 ? 1 : -1 });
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
  const cap = onRoad ? maxSp : maxSp * 0.42;
  player.speed = clamp(player.speed, -3.5, cap);
  if (!onRoad && player.speed > 0) player.speed -= 3.4 * dt;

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
  if (!turn && nr && onRoad && Math.abs(player.speed) > 1) {
    const segAng = Math.atan2(nr.seg.x2 - nr.seg.x1, nr.seg.z2 - nr.seg.z1);
    let d = player.ang - segAng;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    if (Math.abs(Math.cos(d)) > 0.55) player.ang -= d * Math.min(1, 1.1 * dt);
  }

  if (!turn && nr && !onRoad && Math.abs(player.speed) > 1) {
    const wantAng = Math.atan2(nr.cx - player.x, nr.cz - player.z);
    let dd = wantAng - player.ang;
    while (dd > Math.PI) dd -= TAU;
    while (dd < -Math.PI) dd += TAU;
    player.ang += dd * Math.min(1, 1.7 * dt);
  }

  const lim = 760;
  player.x = clamp(player.x, -lim, lim);
  player.z = clamp(player.z, -lim, lim);

  player.wheelSpin += player.speed * dt * 2.6;
  wF.rotation.x = wL.rotation.x = wR.rotation.x = player.wheelSpin;

  tuktuk.position.set(player.x, 0, player.z);
  tuktuk.rotation.y = player.ang;
  tuktuk.rotation.z = clamp(-turn * 0.035 * grip, -0.05, 0.05);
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
  const n = clamp(Math.round(SET.traffic), 0, 22);
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (i >= n) { setInst(carMesh, c.idx, 0, -3000, 0); continue; }
    c.d += c.speed * dt * c.dir;
    let p = lineAt(c.li, c.d);
    if (Math.hypot(p.x - player.x, p.z - player.z) > 260) {
      const sp = spawnNear(40, 150);
      if (sp) { c.li = sp.li; c.d = sp.dd; p = lineAt(c.li, c.d); }
    }
    const half = LINES[c.li].w * 0.24;
    const nx = Math.cos(p.ang) * half * c.dir, nz = -Math.sin(p.ang) * half * c.dir;
    setInst(carMesh, c.idx, p.x + nx, p.z + nz, c.dir > 0 ? p.ang : p.ang + Math.PI);
  }
  carMesh.instanceMatrix.needsUpdate = true;
}
function updatePeds(dt) {
  const n = SET.peds ? clamp(Math.round(SET.pedCount), 0, PED_N) : 0;
  for (let i = 0; i < peds.length; i++) {
    const p = peds[i];
    if (i >= n) { setInst(pedMesh, p.idx, 0, -3000, 0); setInst(headMesh, p.idx, 0, -3000, 0); continue; }
    p.d += p.speed * dt * p.dir;
    let q = lineAt(p.li, p.d);
    if (Math.hypot(q.x - player.x, q.z - player.z) > 150) {
      const sp = spawnNear(15, 80);
      if (sp) { p.li = sp.li; p.d = sp.dd; q = lineAt(p.li, p.d); }
    }
    const off = LINES[p.li].w / 2 + 2.0;
    const nx = Math.cos(q.ang) * off * p.side, nz = -Math.sin(q.ang) * off * p.side;
    const ang = p.dir > 0 ? q.ang : q.ang + Math.PI;
    setInst(pedMesh, p.idx, q.x + nx, q.z + nz, ang);
    setInst(headMesh, p.idx, q.x + nx, q.z + nz, ang);
  }
  pedMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
}

/* ------------------------------------------------------------------ fares */
const game = { money: 0, fares: 0, best: 0, state: 'pickup', tx: 0, tz: 0, timeLeft: 0, limit: 0, dist: 0 };
try { game.best = parseInt(localStorage.getItem('tuktuk3.best') || '0', 10) || 0; } catch (e) {}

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
  const p = roadPointNear(60, 190);
  game.state = 'pickup'; game.tx = p.x; game.tz = p.z; game.timeLeft = 0; game.limit = 0;
  markPickup.position.set(p.x, 0, p.z); markPickup.visible = true;
  markDest.visible = false; passenger.visible = false;
  toast('راكب مستنيك في ' + Math.round(Math.hypot(p.x - player.x, p.z - player.z)) + ' متر', '');
  updateTask();
}
function pickupFare() {
  const p = roadPointNear(150, 430);
  const d = Math.hypot(p.x - player.x, p.z - player.z);
  game.state = 'dropoff'; game.tx = p.x; game.tz = p.z;
  game.limit = d / 5.2 + 22; game.timeLeft = game.limit;
  markPickup.visible = false;
  markDest.position.set(p.x, 0, p.z); markDest.visible = true;
  passenger.visible = true;
  toast('يلا وصلّه!', 'good');
  blip(660);
  updateTask();
}
function finishFare() {
  if (game.state !== 'dropoff') return;
  game.state = 'done';
  const left = game.timeLeft;
  const base = 9 + Math.round(Math.hypot(game.tx - player.x, game.tz - player.z) * 0.02);
  const tip = left > game.limit * 0.4 ? 6 : left > 0 ? 3 : 0;
  const total = base + tip;
  game.money += total; game.fares += 1;
  if (total > game.best) { game.best = total; try { localStorage.setItem('tuktuk3.best', String(total)); } catch (e) {} }
  toast('وصل! +' + total + ' ج' + (tip ? ' (بقشيش ' + tip + ')' : ''), 'good');
  blip(880);
  markDest.visible = false;
  setTimeout(newFare, 900);
}
function failFare() {
  if (game.state !== 'dropoff') return;
  game.state = 'done';
  toast('الوقت خلص والراكب نزل', 'bad');
  markDest.visible = false; passenger.visible = false;
  setTimeout(newFare, 1100);
}
function updateFare(dt) {
  const d = Math.hypot(game.tx - player.x, game.tz - player.z);
  game.dist = d;
  if (game.state === 'pickup') {
    markPickup.rotation.y += dt * 1.2;
    if (d < 6.5) pickupFare();
  } else if (game.state === 'dropoff') {
    game.timeLeft -= dt;
    markDest.rotation.y += dt * 1.2;
    if (d < 6.5) finishFare();
    else if (game.timeLeft <= 0) failFare();
  }
}

/* ------------------------------------------------------------------ hud */
let hudT = 0;
const elMoney = $('money'), elFares = $('fares'), elTask = $('taskline'),
  elStreet = $('street'), elTimerWrap = $('timerwrap'), elTimer = $('timerfill'),
  elArrow = $('arrow'), elArrowT = $('arrowt');
function updateTask() {
  elTask.textContent = game.state === 'pickup' ? 'روح ناحية الراكب' : 'وصّل الراكب';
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
  const nm = roadAhead && roadAhead.seg ? roadAhead.seg.name : '';
  if (elStreet.textContent !== nm) elStreet.textContent = nm || '';
  if (game.state === 'dropoff') {
    elTimerWrap.classList.add('on');
    const f = clamp(game.timeLeft / game.limit, 0, 1);
    elTimer.style.width = (f * 100) + '%';
    elTimer.className = f < 0.25 ? 'bad' : f < 0.5 ? 'warn' : '';
  } else elTimerWrap.classList.remove('on');

  const v = new THREE.Vector3(game.tx, 1.2, game.tz).project(camera);
  const behind = v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2;
  elArrow.classList.add('on');
  const sx = clamp(v.x, -0.85, 0.85), sy = clamp(v.y, -0.6, 0.6);
  elArrow.style.left = (50 + sx * 45) + '%';
  elArrow.style.top = (50 - sy * 42) + '%';
  elArrowT.textContent = Math.round(game.dist) + ' م';
  elArrow.style.opacity = behind ? 0.75 : 1;
}

/* ------------------------------------------------------------------ street labels */
const labelHost = $('labels');
const labelEls = [];
const seenNames = new Set();
for (const L of LINES) {
  if (!L.name || seenNames.has(L.name) || L.w < 9) continue;
  seenNames.add(L.name);
  const d = document.createElement('div');
  d.className = 'slabel';
  d.textContent = L.name;
  d.style.display = 'none';
  labelHost.appendChild(d);
  const mid = L.pts[Math.floor(L.pts.length / 2)];
  labelEls.push({ el: d, x: mid.x, z: mid.z, line: L });
}
function updateLabels() {
  if (!SET.labels) { for (const l of labelEls) l.el.style.display = 'none'; return; }
  const list = [];
  for (const l of labelEls) {
    const dx = l.x - player.x, dz = l.z - player.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 240 * 240) list.push({ l, d2 });
  }
  list.sort((a, b) => a.d2 - b.d2);
  const show = new Set();
  for (let i = 0; i < Math.min(5, list.length); i++) {
    const { l } = list[i];
    const p = new THREE.Vector3(l.x, 3.2, l.z).project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
    l.el.style.display = 'block';
    l.el.style.left = ((p.x * 0.5 + 0.5) * 100) + '%';
    l.el.style.top = ((-p.y * 0.5 + 0.5) * 100) + '%';
    show.add(l.el);
  }
  for (const l of labelEls) if (!show.has(l.el)) l.el.style.display = 'none';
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
function horn() {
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
  const ids = ['camHeight', 'camDist', 'camFov', 'traffic', 'pedCount', 'peds', 'tod', 'sound', 'labels', 'topSpeed', 'steering', 'musicVol', 'musicOn'];
  function paint() {
    for (const k of ids) {
      const el = $('s-' + k);
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = !!SET[k];
      else el.value = SET[k];
      const sv = el.parentElement.querySelector('.sv');
      if (sv) sv.textContent = (typeof SET[k] === 'number') ? (Math.round(SET[k] * 100) / 100) : '';
    }
  }
  for (const k of ids) {
    const el = $('s-' + k);
    if (!el) continue;
    el.addEventListener('input', () => {
      if (el.type === 'checkbox') SET[k] = el.checked;
      else if (k === 'tod') SET[k] = el.value;
      else SET[k] = parseFloat(el.value);
      saveSET();
      if (k === 'tod') applyTod();
      if (k === 'camFov') { camera.fov = SET.camFov; camera.updateProjectionMatrix(); }
      if (k === 'sound' && SET.sound) ensureAudio();
      paint();
    });
    el.addEventListener('change', () => { paint(); });
  }
  $('s-reset').addEventListener('click', () => { SET = Object.assign({}, SET_DEFAULTS); saveSET(); applyTod(); paint(); camera.fov = SET.camFov; camera.updateProjectionMatrix(); });
  $('s-close').addEventListener('click', () => { $('settings').classList.add('hidden'); $('gear').style.display = ''; });
  $('gear').addEventListener('click', () => { paint(); $('settings').classList.remove('hidden'); $('gear').style.display = 'none'; });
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
  player.speed = 0;
  camInit = false;
  newFare();
  ensureAudio();
  applyMusic();
  if (actx && actx.state === 'suspended') actx.resume();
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
    updateFare(dt);
    updateAudio();
  }
  updateCamera(dt);
  updateLabels();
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
}

/* ------------------------------------------------------------------ route + minimap */
const NAV_CELL = 12, NAV_X0 = -1400, NAV_Z0 = -1400;
const NAV_W = Math.ceil(2800 / NAV_CELL), NAV_H = NAV_W;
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
  mctx.beginPath();
  mctx.arc(game.tx, game.tz, pulse / K, 0, TAU);
  mctx.strokeStyle = col;
  mctx.lineWidth = 2 / K;
  mctx.stroke();
  mctx.beginPath();
  mctx.arc(game.tx, game.tz, 4.4 / K, 0, TAU);
  mctx.fillStyle = col;
  mctx.fill();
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
const musicEl = new Audio();
musicEl.loop = true;
musicEl.preload = 'auto';
musicEl.crossOrigin = 'anonymous';
let musicURL = null, musicName = '';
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
}
function useTrack(blob, name) {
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
  else paintMusicName();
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
  paintMusicName();
  await idbDel('music');
  toast('التراك اتمسح', '');
});

sizeMinimap();
window.addEventListener('resize', sizeMinimap);
loadMusic();
if (location.hash.indexOf('dev') >= 0) {
  window.__route = () => routePts;
  window.__findPath = findPath;
  window.__music = musicEl;
  window.__useTrack = useTrack;
  window.__minimap = mmCanvas;
}
