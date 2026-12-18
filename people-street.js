/* people-street.js — pedestrians (men, women, children) and the ordinary cars
   that drive in Mahalla streets, for the tuktuk-mahalla game.

   Same conventions as the game (and as vehicles-real.js):
     metres, +Y up, +Z forward, origin on the ground.
   Two ways to use it:

   1. Instanced (what the game already does for peds and traffic):
        const people  = createPeople({ scene, count: PED_N });
        const street  = createStreetCars({ scene, count: CAR_N });   // cars + motorcycles
        const policeCars = createPoliceCars({ scene, count: POLICE_N });
      then one call per frame instead of the old setInst/setLimb lines.

   2. As objects (Blender / GLB / cutscenes):
        buildPerson('womanHijab', { dress: 0x6b2f4a })
        buildStreetCar('lada2107', { body: 0xe8e2d4 })
        buildStreetCar('motoStreet', { body: 0x8d1f1f })

   No external assets, no loader: every mesh is plain THREE geometry with
   vertex colours, so one InstancedMesh per part draws the whole crowd. */

import * as THREE from './vendor/three.module.js';

const HAS_DOM = typeof document !== 'undefined';

/* =====================================================================
   1. merged, vertex-coloured geometry builder
   ===================================================================== */
function newBuf() { return { pos: [], nrm: [], uv: [], col: [] }; }

function addQuad(B, p0, p1, p2, p3, uv, n, col) {
  const tri = (a, b, c) => {
    B.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) B.nrm.push(n.x, n.y, n.z);
  };
  tri(p0, p1, p2); tri(p0, p2, p3);
  B.uv.push(uv[0][0], uv[0][1], uv[1][0], uv[1][1], uv[2][0], uv[2][1]);
  B.uv.push(uv[0][0], uv[0][1], uv[2][0], uv[2][1], uv[3][0], uv[3][1]);
  for (let i = 0; i < 6; i++) B.col.push(col.r, col.g, col.b);
}

const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const _c = new THREE.Color();

/* Quad with an outward normal worked out from the shape centre, so callers
   never have to get the winding right by hand. */
function quadAuto(B, p0, p1, p2, p3, colHex, cx = 0, cy = 0, cz = 0, uv = UV) {
  const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = p1.z - p0.z;
  const vx = p3.x - p0.x, vy = p3.y - p0.y, vz = p3.z - p0.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const mx = (p0.x + p1.x + p2.x + p3.x) / 4 - cx;
  const my = (p0.y + p1.y + p2.y + p3.y) / 4 - cy;
  const mz = (p0.z + p1.z + p2.z + p3.z) / 4 - cz;
  if (nx * mx + ny * my + nz * mz < 0) {
    nx = -nx; ny = -ny; nz = -nz;
    const t = p1; p1 = p3; p3 = t;
    uv = [uv[0], uv[3], uv[2], uv[1]];
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  _c.setHex(colHex);
  addQuad(B, p0, p1, p2, p3, uv, { x: nx / l, y: ny / l, z: nz / l }, _c);
}

const V = (x, y, z) => ({ x, y, z });

/* Vertical tapered box: two rectangles (bottom, top) joined by four sides.
   The workhorse for torsos, sleeves, hair, hats, car shells. */
function hex(B, y0, y1, w0, d0, w1, d1, colHex, cx = 0, cz = 0) {
  const b = [
    V(cx - w0 / 2, y0, cz - d0 / 2), V(cx + w0 / 2, y0, cz - d0 / 2),
    V(cx + w0 / 2, y0, cz + d0 / 2), V(cx - w0 / 2, y0, cz + d0 / 2)
  ];
  const t = [
    V(cx - w1 / 2, y1, cz - d1 / 2), V(cx + w1 / 2, y1, cz - d1 / 2),
    V(cx + w1 / 2, y1, cz + d1 / 2), V(cx - w1 / 2, y1, cz + d1 / 2)
  ];
  const cy = (y0 + y1) / 2;
  quadAuto(B, b[0], b[1], b[2], b[3], colHex, cx, cy, cz);          // bottom
  quadAuto(B, t[3], t[2], t[1], t[0], colHex, cx, cy, cz);          // top
  quadAuto(B, b[0], b[1], t[1], t[0], colHex, cx, cy, cz);          // -Z back
  quadAuto(B, b[1], b[2], t[2], t[1], colHex, cx, cy, cz);          // +X right
  quadAuto(B, b[2], b[3], t[3], t[2], colHex, cx, cy, cz);          // +Z front
  quadAuto(B, b[3], b[0], t[0], t[3], colHex, cx, cy, cz);          // -X left
}

/* Free-form hexahedron from 8 corners (bottom quad b0..b3, top quad t0..t3
   in the same order). Used for raked panels: windscreens, hoods, beds. */
function hex8(B, b, t, colHex, cx = 0, cy = 0, cz = 0) {
  quadAuto(B, b[0], b[1], b[2], b[3], colHex, cx, cy, cz);
  quadAuto(B, t[3], t[2], t[1], t[0], colHex, cx, cy, cz);
  quadAuto(B, b[0], b[1], t[1], t[0], colHex, cx, cy, cz);
  quadAuto(B, b[1], b[2], t[2], t[1], colHex, cx, cy, cz);
  quadAuto(B, b[2], b[3], t[3], t[2], colHex, cx, cy, cz);
  quadAuto(B, b[3], b[0], t[0], t[3], colHex, cx, cy, cz);
}

function addTri(B, p0, p1, p2, n, col) {
  B.pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  for (let i = 0; i < 3; i++) B.nrm.push(n.x, n.y, n.z);
  B.uv.push(0, 0, 1, 0, 1, 1);
  for (let i = 0; i < 3; i++) B.col.push(col.r, col.g, col.b);
}

/* Wheel: a prism on the X axis (dark tyre) with a hub disc on each side.
   Cheap, and reads correctly at game distance. */
function wheelX(B, cx, cy, cz, r, hw, tyreCol, hubCol, segs = 8) {
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ring.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let i = 0; i < segs; i++) {
    const a = ring[i], b = ring[(i + 1) % segs];
    quadAuto(B, V(cx - hw, cy + a[1], cz + a[0]), V(cx - hw, cy + b[1], cz + b[0]),
      V(cx + hw, cy + b[1], cz + b[0]), V(cx + hw, cy + a[1], cz + a[0]), tyreCol, cx, cy, cz);
  }
  _c.setHex(tyreCol);
  const tyre = _c.clone();
  _c.setHex(hubCol);
  const hub = _c.clone();
  for (const s of [-1, 1]) {
    const n = { x: s, y: 0, z: 0 };
    const fx = cx + s * hw;
    for (let i = 0; i < segs; i++) {
      const a = ring[i], b = ring[(i + 1) % segs];
      const pa = V(fx, cy + a[1], cz + a[0]);
      const pb = V(fx, cy + b[1], cz + b[0]);
      const ctr = V(fx, cy, cz);
      if (s > 0) addTri(B, ctr, pa, pb, n, tyre); else addTri(B, ctr, pb, pa, n, tyre);
      /* hub: same fan at 55% radius, a hair proud of the tyre face */
      const hx = fx + s * 0.012;
      const qa = V(hx, cy + a[1] * 0.55, cz + a[0] * 0.55);
      const qb = V(hx, cy + b[1] * 0.55, cz + b[0] * 0.55);
      const hc = V(hx, cy, cz);
      if (s > 0) addTri(B, hc, qa, qb, n, hub); else addTri(B, hc, qb, qa, n, hub);
    }
  }
}

function toGeom(B) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
  g.computeBoundingSphere();
  return g;
}

/* =====================================================================
   2. face atlas + head geometry
   Same 7-cell layout as the game's own atlas (6 faces + one plain-skin
   cell), so `createPeople({ faceTex: texFace })` can reuse the game's
   texture as-is. With no faceTex the module draws its own.
   ===================================================================== */
const FACE_CELL = 128, FACE_CELLS = 7;
const SKIN_CELL = 6;
const FACE_SKINS = ['#c98e6a', '#a8764f', '#8a5a3b', '#e0ac82', '#b57a52', '#d9a06f'];

export function makeFaceAtlas() {
  if (!HAS_DOM) return null;
  const c = document.createElement('canvas');
  c.width = FACE_CELL * FACE_CELLS; c.height = FACE_CELL;
  const g = c.getContext('2d');
  const cell = (i) => i * FACE_CELL;
  const TAU = Math.PI * 2;
  function face(i, skin, o = {}) {
    const x0 = cell(i);
    g.fillStyle = skin; g.fillRect(x0, 0, FACE_CELL, FACE_CELL);
    /* soft jaw shading so the flat quad reads as a head */
    g.fillStyle = 'rgba(0,0,0,0.06)';
    g.fillRect(x0, 96, FACE_CELL, 32);
    /* brows */
    g.strokeStyle = o.brow || '#3a2418'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0 + 26, 52); g.lineTo(x0 + 52, 48); g.stroke();
    g.beginPath(); g.moveTo(x0 + 76, 48); g.lineTo(x0 + 102, 52); g.stroke();
    /* eyes */
    g.fillStyle = '#241812';
    g.beginPath(); g.ellipse(x0 + 40, 67, 7, 8, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(x0 + 88, 67, 7, 8, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.arc(x0 + 42, 64, 2.1, 0, TAU); g.fill();
    g.beginPath(); g.arc(x0 + 90, 64, 2.1, 0, TAU); g.fill();
    /* nose */
    g.strokeStyle = 'rgba(90,50,30,0.55)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x0 + 64, 70); g.lineTo(x0 + 60, 86); g.stroke();
    /* mouth */
    if (o.lips) {
      g.fillStyle = '#a8545a';
      g.beginPath(); g.ellipse(x0 + 64, 101, 13, 5.5, 0, 0, TAU); g.fill();
    } else {
      g.strokeStyle = '#7a3b2e'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.arc(x0 + 64, 96, 12, 0.18 * Math.PI, 0.82 * Math.PI); g.stroke();
    }
    if (o.moustache) {
      g.fillStyle = o.moustache;
      g.beginPath(); g.ellipse(x0 + 64, 90, 20, 4.5, 0, 0, TAU); g.fill();
    }
    if (o.beard) {
      g.fillStyle = o.beard;
      g.beginPath(); g.ellipse(x0 + 64, 112, 27, 22, 0, 0, Math.PI); g.fill();
    }
    if (o.glasses) {
      g.strokeStyle = '#2a2a2a'; g.lineWidth = 3;
      g.beginPath(); g.arc(x0 + 39, 66, 15, 0, TAU); g.stroke();
      g.beginPath(); g.arc(x0 + 89, 66, 15, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(x0 + 54, 66); g.lineTo(x0 + 74, 66); g.stroke();
    }
  }
  face(0, FACE_SKINS[0], { moustache: '#241a12' });                 // man, moustache
  face(1, FACE_SKINS[1], { lips: true });                          // woman
  face(2, FACE_SKINS[2], {});                                      // young man
  face(3, FACE_SKINS[3], { beard: '#3a2a1a' });                    // bearded man
  face(4, FACE_SKINS[4], { moustache: '#8a8a86', glasses: true, brow: '#8a8a86' }); // older man
  face(5, FACE_SKINS[5], { lips: true });                          // young woman
  g.fillStyle = FACE_SKINS[0]; g.fillRect(cell(6), 0, FACE_CELL, FACE_CELL); // plain skin
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* Head: a tapered block (narrow jaw, wider crown) whose front face carries
   one atlas cell. Sides/back/top use the plain-skin cell. */
function headGeom(cellIndex) {
  const B = newBuf();
  const hw0 = 0.102, hd0 = 0.106, hw1 = 0.127, hd1 = 0.126;
  const y0 = -0.132, y1 = 0.128;
  const b = [
    V(-hw0, y0, -hd0), V(hw0, y0, -hd0), V(hw0, y0, hd0), V(-hw0, y0, hd0)
  ];
  const t = [
    V(-hw1, y1, -hd1), V(hw1, y1, -hd1), V(hw1, y1, hd1), V(-hw1, y1, hd1)
  ];
  const cells = FACE_CELLS;
  const u0 = (cellIndex * FACE_CELL + 2) / (FACE_CELL * cells);
  const u1 = ((cellIndex + 1) * FACE_CELL - 2) / (FACE_CELL * cells);
  const s0 = (SKIN_CELL * FACE_CELL + 2) / (FACE_CELL * cells);
  const s1 = ((SKIN_CELL + 1) * FACE_CELL - 2) / (FACE_CELL * cells);
  const v0 = 2 / FACE_CELL, v1 = (FACE_CELL - 2) / FACE_CELL;
  const F = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const S = [[s0, v0], [s1, v0], [s1, v1], [s0, v1]];
  const WHITE = 0xffffff;
  quadAuto(B, b[3], b[2], t[2], t[3], WHITE, 0, 0, 0, F);   /* front (+Z) = face */
  quadAuto(B, b[0], b[1], t[1], t[0], WHITE, 0, 0, 0, S);   /* back */
  quadAuto(B, b[2], b[1], t[1], t[2], WHITE, 0, 0, 0, S);   /* +X */
  quadAuto(B, b[0], b[3], t[3], t[0], WHITE, 0, 0, 0, S);   /* -X */
  quadAuto(B, b[0], b[1], b[2], b[3], WHITE, 0, 0, 0, S);   /* bottom */
  quadAuto(B, t[3], t[2], t[1], t[0], WHITE, 0, 0, 0, S);   /* top */
  return toGeom(B);
}

/* =====================================================================
   3. body parts — every clothing surface is white (tinted per instance),
   skin and shoes are baked, so one InstancedMesh per part draws a whole
   crowd with individual colours.
   ===================================================================== */
const W = 0xffffff;                 /* tinted by the instance colour */
const SKIN = 0xb07a52;              /* baked: neck, hands, bare shins */
const SHOE = 0x2a2620;
const SANDAL = 0x4a3524;

/* Leg: pivot at the hip (y=0), hangs to -len. `clothFrac` is the part
   covered by trousers/shorts (tinted); below it the shin is bare skin. */
function legGeom(o) {
  const B = newBuf();
  const len = o.len, w = o.w, d = o.d;
  const cf = o.clothFrac === undefined ? 1 : o.clothFrac;
  const knee = -len * 0.5;
  const clothTo = -len * cf;
  if (cf >= 1) {
    hex(B, knee, 0, w * 1.08, d * 1.06, w, d, W);
    hex(B, -len + 0.055, knee, w * 0.82, d * 0.85, w * 1.02, d, W);
  } else {
    hex(B, clothTo, 0, w * 1.06, d * 1.04, w, d, W);            /* shorts */
    hex(B, knee, clothTo, w * 0.92, d * 0.95, w * 1.04, d, SKIN); /* thigh */
    hex(B, -len + 0.05, knee, w * 0.78, d * 0.82, w * 0.94, d, SKIN);
  }
  /* shoe / sandal */
  const shoeL = o.shoeLen || 0.24;
  const shoeCol = o.shoeCol === undefined ? SHOE : o.shoeCol;
  hex(B, -len, -len + 0.065, w * 0.95, shoeL, w * 0.9, shoeL * 0.92, shoeCol, 0, (shoeL - d) * 0.34);
  return toGeom(B);
}

/* Arm: pivot at the shoulder (y=0), hangs to -len. Whole arm is tinted
   (skin for a short-sleeve body, cloth for a long sleeve), with a baked
   hand at the end. */
function armGeom(o) {
  const B = newBuf();
  const len = o.len, w = o.w;
  hex(B, -len * 0.55, 0, w, w * 1.02, w * 1.08, w * 1.1, W);
  hex(B, -len + 0.07, -len * 0.55, w * 0.86, w * 0.9, w * 1.02, w * 1.04, W);
  hex(B, -len, -len + 0.085, w * 0.9, w * 1.05, w * 0.82, w * 0.95, SKIN);
  return toGeom(B);
}

/* ---------- torsos ---------- */
function manTorso() {
  const B = newBuf();
  hex(B, 0.86, 1.08, 0.34, 0.21, 0.33, 0.20, W);          /* waist */
  hex(B, 1.08, 1.34, 0.40, 0.235, 0.395, 0.23, W);        /* chest */
  hex(B, 1.34, 1.45, 0.385, 0.225, 0.34, 0.20, W);        /* shoulders */
  hex(B, 1.425, 1.50, 0.095, 0.095, 0.088, 0.09, SKIN);   /* neck */
  for (const s of [-1, 1]) {                               /* short sleeves */
    hex(B, 1.15, 1.37, 0.125, 0.20, 0.115, 0.185, W, s * 0.20, 0);
  }
  hex(B, 1.40, 1.44, 0.11, 0.10, 0.10, 0.09, 0xd8d2c4);   /* collar band */
  return toGeom(B);
}

function galabeyaTorso() {
  const B = newBuf();
  hex(B, 0.12, 0.52, 0.48, 0.34, 0.45, 0.31, W);           /* hem, flared */
  hex(B, 0.52, 1.02, 0.45, 0.31, 0.40, 0.26, W);
  hex(B, 1.02, 1.38, 0.40, 0.26, 0.42, 0.25, W);           /* chest */
  hex(B, 1.38, 1.45, 0.42, 0.25, 0.36, 0.21, W);           /* shoulders */
  hex(B, 1.425, 1.50, 0.095, 0.095, 0.088, 0.09, SKIN);
  for (const s of [-1, 1]) {                                /* wide sleeves */
    hex(B, 1.06, 1.39, 0.165, 0.225, 0.13, 0.20, W, s * 0.215, 0);
  }
  hex(B, 1.41, 1.46, 0.14, 0.12, 0.12, 0.10, 0xf2efe6);   /* collar */
  return toGeom(B);
}

function womanDressTorso(hemY, hemW, hemD, shoulderY) {
  const B = newBuf();
  hex(B, hemY, hemY + 0.42, hemW, hemD, hemW * 0.88, hemD * 0.86, W);
  hex(B, hemY + 0.42, shoulderY - 0.42, hemW * 0.88, hemD * 0.86, 0.34, 0.23, W);
  hex(B, shoulderY - 0.42, shoulderY - 0.06, 0.34, 0.23, 0.36, 0.22, W);
  hex(B, shoulderY - 0.06, shoulderY, 0.36, 0.22, 0.33, 0.20, W);
  hex(B, shoulderY - 0.02, shoulderY + 0.06, 0.085, 0.085, 0.078, 0.08, SKIN);
  return toGeom(B);
}

function childTorso(hemY, shoulderY) {
  const B = newBuf();
  hex(B, hemY, shoulderY - 0.12, 0.30, 0.19, 0.32, 0.19, W);
  hex(B, shoulderY - 0.12, shoulderY, 0.32, 0.19, 0.30, 0.18, W);
  hex(B, shoulderY - 0.03, shoulderY + 0.05, 0.085, 0.085, 0.08, 0.08, SKIN);
  for (const s of [-1, 1]) hex(B, shoulderY - 0.16, shoulderY - 0.01, 0.105, 0.17, 0.10, 0.16, W, s * 0.165, 0);
  return toGeom(B);
}

/* ---------- headwear (all measured from the head centre) ---------- */
function hairCap(headY) {
  const B = newBuf();
  const top = headY + 0.152, capY = headY + 0.108;
  hex(B, capY, top, 0.272, 0.276, 0.25, 0.252, W);                        /* crown */
  hex(B, headY - 0.06, capY, 0.268, 0.048, 0.272, 0.052, W, 0, -0.116);  /* back of the hair */
  for (const s of [-1, 1]) hex(B, headY - 0.02, capY, 0.026, 0.20, 0.03, 0.21, W, s * 0.126, -0.012);
  return toGeom(B);
}

function skullcap(headY) {
  const B = newBuf();
  hex(B, headY + 0.085, headY + 0.152, 0.252, 0.256, 0.205, 0.208, W);
  return toGeom(B);
}

function baseballCap(headY) {
  const B = newBuf();
  hex(B, headY + 0.075, headY + 0.165, 0.265, 0.27, 0.235, 0.24, W);
  hex(B, headY + 0.062, headY + 0.10, 0.215, 0.145, 0.195, 0.13, W, 0, 0.195); /* brim */
  return toGeom(B);
}

function hijabGeom(headY) {
  const B = newBuf();
  const top = headY + 0.152, low = headY - 0.17;
  hex(B, headY + 0.075, top, 0.272, 0.278, 0.225, 0.228, W);            /* crown */
  for (const s of [-1, 1]) {                                            /* side panels */
    hex(B, low, headY + 0.10, 0.042, 0.268, 0.05, 0.272, W, s * 0.124, 0);
  }
  hex(B, low, headY + 0.10, 0.255, 0.05, 0.25, 0.055, W, 0, -0.122);    /* back */
  hex(B, low - 0.16, low + 0.02, 0.315, 0.26, 0.30, 0.245, W);          /* neck drape */
  hex(B, low - 0.34, low - 0.15, 0.40, 0.31, 0.335, 0.265, W);          /* shoulders */
  return toGeom(B);
}

function longHair(headY) {
  const B = newBuf();
  const top = headY + 0.148, low = headY - 0.165;
  hex(B, headY + 0.055, top, 0.272, 0.276, 0.235, 0.24, W);
  hex(B, low, headY + 0.07, 0.258, 0.08, 0.268, 0.085, W, 0, -0.108);
  for (const s of [-1, 1]) hex(B, headY - 0.14, headY + 0.06, 0.045, 0.17, 0.05, 0.19, W, s * 0.125, 0.015);
  return toGeom(B);
}

function pigtails(headY) {
  const B = newBuf();
  const top = headY + 0.148, low = headY - 0.165;
  hex(B, headY + 0.06, top, 0.272, 0.276, 0.235, 0.24, W);
  hex(B, low + 0.02, headY + 0.08, 0.262, 0.062, 0.268, 0.068, W, 0, -0.105);
  for (const s of [-1, 1]) hex(B, headY - 0.09, headY + 0.09, 0.08, 0.08, 0.095, 0.095, W, s * 0.148, -0.02);
  return toGeom(B);
}

/* =====================================================================
   4. the kits: men, women and children of Mahalla
   ===================================================================== */
const SKIN_TINTS = [0xffffff, 0xf6e6d8, 0xefd8c2, 0xf7ece0, 0xe8cdb4];
const CLOTH_MAN = [0x8e4b3f, 0x2f5f4a, 0x3c4f7a, 0x4a4a52, 0x9a9a94, 0xc9c3b4, 0x7a6a4a, 0x6a7f96];
const TROUSER = [0x2b2f38, 0x3a3f4a, 0x4a4a45, 0x6b6355, 0x2f3b4a];
const CLOTH_ROBE = [0xe8e4d8, 0xd8d2c2, 0xb9c4cc, 0x8f9aa4, 0xd9cdb4, 0xa8b0b8];
const CLOTH_WOMAN = [0x6b2f4a, 0x2f4a5f, 0x4a3a5f, 0x7a4a3a, 0x3f5a4a, 0x8a7a5a, 0x5a5a6a];
const HIJAB_COL = [0x2f5f6e, 0x6b2f4a, 0x3a3a4a, 0x7a6a4a, 0x2f4a3a, 0x8a6a7a, 0x4a4a52];
const CLOTH_KID = [0xd9534f, 0x2f6fb0, 0xd9a13c, 0x4aa06a, 0xb06ad9, 0xe07a3a, 0x3fa8a0];
const HAIR_COL = [0x1c1410, 0x241a12, 0x3a2a1a, 0x4a3a2a];

function kitGeo(d) {
  return {
    torso: d.torso(),
    leg: legGeom(d.leg),
    arm: armGeom(d.arm),
    headwear: d.headwear ? d.headwear(d) : null
  };
}

const KIT_DEFS = [
  {
    id: 'man', label: 'رجل', height: 1.76, weight: 30,
    hipY: 0.92, shY: 1.42, armX: 0.215, headY: 1.60,
    faceCells: [0, 2, 3, 4],
    torso: manTorso,
    leg: { len: 0.92, w: 0.135, d: 0.15, clothFrac: 1, shoeLen: 0.25 },
    arm: { len: 0.66, w: 0.088 },
    headwear: (d) => hairCap(d.headY),
    armTint: 'skin', legTint: 'cloth',
    pal: { cloth: CLOTH_MAN, leg: TROUSER, head: HAIR_COL }
  },
  {
    id: 'galabeya', label: 'رجل بجلباب', height: 1.74, weight: 18,
    hipY: 0.90, shY: 1.40, armX: 0.215, headY: 1.58,
    faceCells: [0, 3, 4, 2],
    torso: galabeyaTorso,
    leg: { len: 0.90, w: 0.13, d: 0.145, clothFrac: 0.1, shoeLen: 0.26, shoeCol: SANDAL },
    arm: { len: 0.64, w: 0.082 },
    headwear: (d) => skullcap(d.headY),
    armTint: 'cloth', legTint: 'skin',
    pal: { cloth: CLOTH_ROBE, leg: TROUSER, head: [0xf2efe6, 0xe8e4d8, 0xffffff] }
  },
  {
    id: 'womanHijab', label: 'ست بحجاب', height: 1.60, weight: 22,
    hipY: 0.84, shY: 1.30, armX: 0.185, headY: 1.46,
    faceCells: [1, 5],
    torso: () => womanDressTorso(0.10, 0.50, 0.36, 1.30),
    leg: { len: 0.84, w: 0.12, d: 0.13, clothFrac: 0.0, shoeLen: 0.22, shoeCol: SANDAL },
    arm: { len: 0.60, w: 0.075 },
    headwear: (d) => hijabGeom(d.headY),
    armTint: 'cloth', legTint: 'skin',
    pal: { cloth: CLOTH_WOMAN, leg: TROUSER, head: HIJAB_COL }
  },
  {
    id: 'womanHair', label: 'ست بشعر', height: 1.62, weight: 8,
    hipY: 0.86, shY: 1.32, armX: 0.19, headY: 1.48,
    faceCells: [1, 5],
    torso: () => womanDressTorso(0.12, 0.46, 0.34, 1.32),
    leg: { len: 0.86, w: 0.12, d: 0.13, clothFrac: 0.0, shoeLen: 0.22, shoeCol: SANDAL },
    arm: { len: 0.61, w: 0.076 },
    headwear: (d) => longHair(d.headY),
    armTint: 'cloth', legTint: 'skin',
    pal: { cloth: CLOTH_WOMAN, leg: TROUSER, head: HAIR_COL }
  },
  {
    id: 'childBoy', label: 'طفل', height: 1.18, weight: 12,
    hipY: 0.60, shY: 0.96, armX: 0.165, headY: 1.06,
    faceCells: [2, 0],
    torso: () => childTorso(0.54, 0.96),
    leg: { len: 0.60, w: 0.105, d: 0.115, clothFrac: 0.42, shoeLen: 0.20 },
    arm: { len: 0.44, w: 0.068 },
    headwear: (d) => baseballCap(d.headY),
    armTint: 'skin', legTint: 'cloth',
    pal: { cloth: CLOTH_KID, leg: TROUSER, head: CLOTH_KID }
  },
  {
    id: 'childGirl', label: 'طفلة', height: 1.14, weight: 10,
    hipY: 0.58, shY: 0.94, armX: 0.16, headY: 1.03,
    faceCells: [5, 1],
    torso: () => womanDressTorso(0.30, 0.36, 0.26, 0.94),
    leg: { len: 0.58, w: 0.10, d: 0.11, clothFrac: 0.0, shoeLen: 0.19, shoeCol: SANDAL },
    arm: { len: 0.42, w: 0.066 },
    headwear: (d) => pigtails(d.headY),
    armTint: 'cloth', legTint: 'skin',
    pal: { cloth: CLOTH_KID, leg: TROUSER, head: HAIR_COL }
  }
];

export const PERSON_KITS = KIT_DEFS.map((d) => ({
  id: d.id, label: d.label, height: d.height, hipY: d.hipY, shY: d.shY, headY: d.headY
}));

/* =====================================================================
   5. instanced crowd
   ===================================================================== */
const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

function setInst(mesh, i, x, z, ang, scaleY, y, tilt, girth) {
  _dummy.position.set(x, y || 0, z);
  _dummy.rotation.set(0, ang, tilt || 0);
  _dummy.scale.set(girth || 1, scaleY || 1, girth || 1);
  _dummy.updateMatrix();
  mesh.setMatrixAt(i, _dummy.matrix);
}

function setLimb(mesh, i, x, y, z, ang, swing, scaleY, girth, lat) {
  _dummy.position.set(x - Math.cos(ang) * lat, y, z + Math.sin(ang) * lat);
  _dummy.rotation.order = 'YXZ';
  _dummy.rotation.set(swing, ang, 0);
  _dummy.scale.set(girth || 1, scaleY || 1, girth || 1);
  _dummy.updateMatrix();
  mesh.setMatrixAt(i, _dummy.matrix);
  _dummy.rotation.order = 'XYZ';
}

const pick = (a) => a[(Math.random() * a.length) | 0];

export function createPeople(opts = {}) {
  const scene = opts.scene;
  const count = Math.max(1, opts.count || 44);
  const faceVariants = Math.max(1, Math.min(3, opts.faceVariants === undefined ? 3 : opts.faceVariants));
  const tex = opts.faceTex || makeFaceAtlas();
  const matBody = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const matHead = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.9 });

  const kits = KIT_DEFS.map((d) => {
    const geo = kitGeo(d);
    const mk = (g, n, mat) => {
      const m = new THREE.InstancedMesh(g, mat || matBody, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      if (scene) scene.add(m);
      return m;
    };
    const meshes = {
      torso: mk(geo.torso, count),
      legs: mk(geo.leg, count * 2),
      arms: mk(geo.arm, count * 2),
      headwear: geo.headwear ? mk(geo.headwear, count) : null,
      heads: []
    };
    for (let v = 0; v < faceVariants; v++) {
      const cell = d.faceCells[v % d.faceCells.length];
      meshes.heads.push(mk(headGeom(cell), count, matHead));
    }
    /* start hidden and white */
    const all = [meshes.torso, meshes.legs, meshes.arms, meshes.headwear].filter(Boolean).concat(meshes.heads);
    for (const m of all) {
      const n = m.count;
      for (let i = 0; i < n; i++) {
        setInst(m, i, 0, -3000, 0);
        m.setColorAt(i, _col.setHex(0xffffff));
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    return { def: d, geo, meshes, used: 0, all };
  });

  const people = [];

  function colour(kit, slot, c) {
    const m = kit.meshes;
    const put = (mesh, hex) => { if (!mesh) return; mesh.setColorAt(slot, _col.setHex(hex)); mesh.instanceColor.needsUpdate = true; };
    put(m.torso, c.cloth);
    put(m.legs, 2 * slot, c.leg); put(m.legs, 2 * slot + 1, c.leg);
    put(m.arms, 2 * slot, c.arm); put(m.arms, 2 * slot + 1, c.arm);
    put(m.headwear, c.head);
    for (const h of m.heads) put(h, c.skin);
  }

  function blank(i) {
    const p = people[i];
    if (!p) return;
    for (const m of p.kit.all) {
      if (m === p.kit.meshes.legs || m === p.kit.meshes.arms) {
        setLimb(m, 2 * p.slot, 0, -3000, 0, 0, 0, 1, 1, 0);
        setLimb(m, 2 * p.slot + 1, 0, -3000, 0, 0, 0, 1, 1, 0);
      } else {
        setInst(m, p.slot, 0, -3000, 0);
      }
      m.instanceMatrix.needsUpdate = true;
    }
  }

  function assign(i, cfg = {}) {
    const def = cfg.kit ? KIT_DEFS.find((k) => k.id === cfg.kit) : null;
    let kit = kits.find((k) => k.def === (def || null));
    if (!kit || kit.used >= count) {
      kit = kits.find((k) => k.used < count) || kits[0];
    }
    const slot = kit.used++;
    const d = kit.def;
    const skin = cfg.skin !== undefined ? cfg.skin : pick(SKIN_TINTS);
    const cloth = cfg.cloth !== undefined ? cfg.cloth : pick(d.pal.cloth);
    const c = {
      skin,
      cloth,
      leg: cfg.leg !== undefined ? cfg.leg : (d.legTint === 'skin' ? skin : pick(d.pal.leg)),
      arm: cfg.arm !== undefined ? cfg.arm : (d.armTint === 'skin' ? skin : cloth),
      head: cfg.head !== undefined ? cfg.head : pick(d.pal.head)
    };
    people[i] = { kit, slot, c, face: (Math.random() * kit.meshes.heads.length) | 0 };
    colour(kit, slot, c);
    blank(i);
    return people[i];
  }

  function autoAssign(i) {
    if (!people[i]) {
      const total = KIT_DEFS.reduce((s, k) => s + k.weight, 0);
      let r = Math.random() * total;
      let chosen = KIT_DEFS[0].id;
      for (const k of KIT_DEFS) { r -= k.weight; if (r <= 0) { chosen = k.id; break; } }
      assign(i, { kit: chosen });
    }
    return people[i];
  }

  /* One call per pedestrian per frame — replaces the game's old
     setInst(body)+setInst(head)+4×setLimb block. */
  function pose(i, x, z, ang, y, scaleY, tilt, girth, phase) {
    const p = people[i];
    if (!p) return;
    const k = p.kit, d = k.def, m = k.meshes, slot = p.slot;
    const sy = scaleY === undefined ? 1 : scaleY;
    const sxz = girth === undefined ? 1 : girth;
    const yy = y || 0;
    const swing = Math.sin(phase || 0) * 0.55;
    setInst(m.torso, slot, x, z, ang, sy, yy, tilt, sxz);
    setInst(m.heads[p.face], slot, x, z, ang, sy, yy + d.headY * sy, tilt, sxz);
    if (m.headwear) setInst(m.headwear, slot, x, z, ang, sy, yy, tilt, sxz);
    const hipY = yy + d.hipY * sy, shY = yy + d.shY * sy;
    setLimb(m.legs, 2 * slot, x, hipY, z, ang, swing, sy, sxz, -0.11 * sxz);
    setLimb(m.legs, 2 * slot + 1, x, hipY, z, ang, -swing, sy, sxz, 0.11 * sxz);
    setLimb(m.arms, 2 * slot, x, shY, z, ang, -swing * 0.8, sy, sxz, -d.armX * sxz);
    setLimb(m.arms, 2 * slot + 1, x, shY, z, ang, swing * 0.8, sy, sxz, d.armX * sxz);
    m.torso.instanceMatrix.needsUpdate = true;
    m.heads[p.face].instanceMatrix.needsUpdate = true;
    if (m.headwear) m.headwear.instanceMatrix.needsUpdate = true;
    m.legs.instanceMatrix.needsUpdate = true;
    m.arms.instanceMatrix.needsUpdate = true;
  }

  function hide(i) { blank(i); }

  const meshes = [];
  for (const k of kits) for (const m of k.all) meshes.push(m);

  return {
    kits: PERSON_KITS, count, meshes,
    assign, autoAssign, pose, hide,
    info: (i) => people[i],
    /* swap the whole crowd's kit mix without touching the update loop */
    remix() { for (let i = 0; i < count; i++) { people[i] = null; autoAssign(i); } }
  };
}

/* =====================================================================
   6. single person as a THREE.Group (Blender / GLB / cutscenes)
   Colours are baked into the vertices, so the GLB looks exactly like the
   game. Parts keep their pivots, so limbs animate the same way.
   ===================================================================== */
function tintGeometry(geo, hex) {
  const g = geo.clone();
  const col = g.getAttribute('color');
  const t = new THREE.Color(hex);
  for (let i = 0; i < col.count; i++) {
    const r = col.getX(i), gg = col.getY(i), b = col.getZ(i);
    if (r > 0.98 && gg > 0.98 && b > 0.98) col.setXYZ(i, t.r, t.g, t.b);
  }
  col.needsUpdate = true;
  return g;
}

export function buildPerson(kitId, opts = {}) {
  const d = KIT_DEFS.find((k) => k.id === kitId) || KIT_DEFS[0];
  const geo = kitGeo(d);
  const skin = opts.skin !== undefined ? opts.skin : 0xf6e6d8;
  const cloth = opts.cloth !== undefined ? opts.cloth : pick(d.pal.cloth);
  const legCol = opts.leg !== undefined ? opts.leg : (d.legTint === 'skin' ? skin : pick(d.pal.leg));
  const armCol = opts.arm !== undefined ? opts.arm : (d.armTint === 'skin' ? skin : cloth);
  const headCol = opts.head !== undefined ? opts.head : pick(d.pal.head);
  const mat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

  const g = new THREE.Group();
  g.name = 'person-' + d.id;

  const torso = new THREE.Mesh(tintGeometry(geo.torso, cloth), mat());
  torso.name = 'torso';
  g.add(torso);

  if (geo.headwear) {
    const hw = new THREE.Mesh(tintGeometry(geo.headwear, headCol), mat());
    hw.name = 'headwear';
    g.add(hw);
  }
  const headMat = new THREE.MeshStandardMaterial({ map: opts.faceTex || makeFaceAtlas(), vertexColors: true, roughness: 0.9, color: skin });
  const head = new THREE.Mesh(headGeom(opts.face !== undefined ? opts.face : d.faceCells[0]), headMat);
  head.name = 'head';
  head.position.y = d.headY;
  g.add(head);

  const legGeo = tintGeometry(geo.leg, legCol);
  const armGeo = tintGeometry(geo.arm, armCol);
  const legL = new THREE.Mesh(legGeo, mat()); legL.name = 'legL';
  const legR = new THREE.Mesh(legGeo, mat()); legR.name = 'legR';
  legL.position.set(-0.11, d.hipY, 0); legR.position.set(0.11, d.hipY, 0);
  const armL = new THREE.Mesh(armGeo, mat()); armL.name = 'armL';
  const armR = new THREE.Mesh(armGeo, mat()); armR.name = 'armR';
  armL.position.set(-d.armX, d.shY, 0); armR.position.set(d.armX, d.shY, 0);
  g.add(legL, legR, armL, armR);

  /* a small walk pose so a still render reads as a person, not a T-pose */
  const sw = opts.walk === undefined ? 0.42 : opts.walk;
  legL.rotation.x = sw; legR.rotation.x = -sw;
  armL.rotation.x = -sw * 0.8; armR.rotation.x = sw * 0.8;
  g.userData = { kit: d.id, height: d.height, hipY: d.hipY, shY: d.shY, headY: d.headY };
  return g;
}

/* =====================================================================
   7. ordinary street cars
   Same vertex-colour format as the game's own traffic geometry: the body
   is white (tinted per instance), glass/tyres/lights are baked, so one
   InstancedMesh per model draws the whole fleet.
   ===================================================================== */
const GLASS = 0x2a3340;
const TYRE = 0x14151a;
const HUB = 0xb9bec4;
const LAMP = 0xfff0c0;
const TAIL = 0xff4b3a;
const CHROME = 0xb9bec4;
const DARK = 0x1e2128;
const PLATE = 0xf2f2ea;
const POLICE_BLUE = 0x1c3f86;       /* baked livery: survives the instance tint */
const SEAT = 0x22262e;
const JACKET = 0x2b303a;
const MOTO_TROUSER = 0x23262c;
const HELMET = 0x1b1e24;
const HAIR = 0x241c16;

export const STREET_CAR_TYPES = [
  { id: 'lada2107', label: 'لادا ٢١٠٧', L: 4.14, W: 1.62, H: 1.44, wb: 2.42, kind: 'sedan', weight: 26,
    pal: [0xe8e2d4, 0xdfe6ee, 0x2f6fb0, 0x8d8f96, 0x4a6a5a, 0xd9a13c, 0x7a2a2a] },
  { id: 'fiat128', label: 'فيات ١٢٨', L: 3.86, W: 1.58, H: 1.36, wb: 2.44, kind: 'sedan', weight: 20,
    pal: [0xe8e2d4, 0xcfe0d6, 0x9a3f3a, 0x6d7f6a, 0x8d8f96, 0x2f6fb0] },
  { id: 'nasr127', label: 'نصر ١٢٧', L: 3.62, W: 1.55, H: 1.36, wb: 2.22, kind: 'hatch', weight: 14,
    pal: [0xdfe6ee, 0xd9a13c, 0x3a6a6a, 0x8e4b3f, 0xcfe0d6] },
  { id: 'corolla', label: 'تويوتا كورولا', L: 4.30, W: 1.66, H: 1.40, wb: 2.46, kind: 'sedan', weight: 18,
    pal: [0xdfe6ee, 0xe8dfc8, 0x8d8f96, 0x2f6fb0, 0x3a3f4a, 0xd9534f] },
  { id: 'pickup504', label: 'بيجو ٥٠٤ بيك أب', L: 4.80, W: 1.70, H: 1.56, wb: 3.00, kind: 'pickup', weight: 12,
    pal: [0xe8e2d4, 0xcfe0d6, 0x9a9a94, 0x2f5f4a] },
  { id: 'microbus', label: 'ميكروباص', L: 4.70, W: 1.69, H: 1.98, wb: 2.60, kind: 'van', weight: 10,
    pal: [0xf2f2ea, 0xe8e2d4] },
  /* Police: same family as the street cars, never in random traffic (weight 0
     and the police flag keep it out of createStreetCars). It has its own
     fleet, createPoliceCars(), because the game draws the chase cars from a
     separate InstancedMesh. */
  { id: 'police', label: 'عربية شرطة', L: 4.30, W: 1.66, H: 1.60, wb: 2.46, kind: 'sedan', weight: 0, police: true,
    pal: [0xf2f4f6] }
];

const CAR_DIMS = {
  lada2107: { r: 0.30, ride: 0.34, belt: 0.90, hoodY: 0.93, roofY: 1.42, cabFront: 0.72, cabRear: -1.40, roofW: 1.42, roofLen: 1.62, chrome: true },
  fiat128: { r: 0.28, ride: 0.32, belt: 0.86, hoodY: 0.89, roofY: 1.34, cabFront: 0.64, cabRear: -1.18, roofW: 1.38, roofLen: 1.44 },
  nasr127: { r: 0.27, ride: 0.31, belt: 0.84, hoodY: 0.87, roofY: 1.34, cabFront: 0.56, cabRear: -1.44, roofW: 1.36, roofLen: 1.66 },
  corolla: { r: 0.30, ride: 0.34, belt: 0.92, hoodY: 0.95, roofY: 1.40, cabFront: 0.66, cabRear: -1.42, roofW: 1.44, roofLen: 1.60 },
  pickup504: { r: 0.33, ride: 0.38, belt: 0.98, hoodY: 1.00, roofY: 1.56, cabFront: 0.84, cabRear: -0.24, roofW: 1.48, roofLen: 0.94, chrome: true },
  microbus: { r: 0.32, ride: 0.36, belt: 1.10, hoodY: 1.16, roofY: 1.96, cabFront: 1.62, cabRear: -2.30, roofW: 1.58, roofLen: 4.10 },
  police: { r: 0.30, ride: 0.34, belt: 0.92, hoodY: 0.95, roofY: 1.40, cabFront: 0.66, cabRear: -1.42, roofW: 1.44, roofLen: 1.60 }
};

function carGeometry(id) {
  const t = STREET_CAR_TYPES.find((x) => x.id === id) || STREET_CAR_TYPES[0];
  const o = CAR_DIMS[t.id];
  const B = newBuf();
  const L = t.L, Wd = t.W, hL = L / 2, ww = 0.24, wb = t.wb;

  /* --- main shell (sills up to the beltline), with tapered nose and tail.
     The shell is narrower than the track so the wheels read from the side. */
  hex(B, o.ride - 0.02, o.belt - 0.22, Wd - 0.34, L - 0.34, Wd - 0.16, L - 0.20, W);
  hex(B, o.belt - 0.22, o.belt, Wd - 0.16, L - 0.20, Wd - 0.20, L - 0.26, W);
  hex(B, o.ride + 0.02, o.belt - 0.06, Wd - 0.34, 0.30, Wd - 0.22, 0.34, W, 0, hL - 0.16);
  hex(B, o.ride + 0.02, o.belt - 0.06, Wd - 0.34, 0.30, Wd - 0.22, 0.34, W, 0, -hL + 0.16);

  if (t.kind === 'van') {
    /* tall box body: white sides, dark window band, flat nose */
    hex(B, o.belt, o.roofY - 0.10, Wd, L - 0.30, Wd * 0.97, L - 0.44, W);
    hex(B, o.roofY - 0.10, o.roofY, Wd * 0.97, L - 0.44, Wd * 0.90, L - 0.70, W);
    /* window band both sides + rear */
    for (const s of [-1, 1]) {
      hex(B, o.belt + 0.16, o.belt + 0.66, 0.03, L - 0.90, 0.03, L - 1.00, GLASS, s * (Wd / 2 - 0.005), 0.10);
    }
    hex(B, o.belt + 0.10, o.belt + 0.72, Wd - 0.10, 0.03, Wd - 0.16, 0.03, GLASS, 0, -hL + 0.17);
    /* windscreen (raked) and front panel */
    hex8(B, [
      V(-Wd * 0.44, o.belt + 0.02, o.cabFront), V(Wd * 0.44, o.belt + 0.02, o.cabFront),
      V(Wd * 0.44, o.belt + 0.02, o.cabFront - 0.06), V(-Wd * 0.44, o.belt + 0.02, o.cabFront - 0.06)
    ], [
      V(-Wd * 0.40, o.roofY - 0.16, o.cabFront - 0.34), V(Wd * 0.40, o.roofY - 0.16, o.cabFront - 0.34),
      V(Wd * 0.40, o.roofY - 0.16, o.cabFront - 0.40), V(-Wd * 0.40, o.roofY - 0.16, o.cabFront - 0.40)
    ], GLASS, 0, o.belt, o.cabFront);
    /* blue livery stripe (baked: the fleet is white) */
    for (const s of [-1, 1]) hex(B, o.belt - 0.06, o.belt + 0.10, 0.025, L - 1.10, 0.025, L - 1.10, 0x1f4a8a, s * (Wd / 2 - 0.004), 0.06);
  } else {
    /* hood and boot */
    const hoodDepth = hL - 0.18 - o.cabFront;
    hex(B, o.belt, o.hoodY, Wd * 0.96, hoodDepth, Wd * 0.92, hoodDepth * 0.94, W, 0, (o.cabFront + hL - 0.18) / 2);
    if (t.kind === 'pickup') {
      /* bed: floor + side walls + tailgate, white like the cab */
      const bz0 = -hL + 0.10, bz1 = o.cabRear - 0.06;
      hex(B, o.belt - 0.06, o.belt + 0.02, Wd * 0.96, bz1 - bz0, Wd * 0.94, bz1 - bz0, W, 0, (bz0 + bz1) / 2);
      for (const s of [-1, 1]) {
        hex(B, o.belt, o.belt + 0.40, 0.07, bz1 - bz0, 0.07, bz1 - bz0, W, s * Wd * 0.465, (bz0 + bz1) / 2);
      }
      hex(B, o.belt, o.belt + 0.40, Wd * 0.93, 0.07, Wd * 0.91, 0.07, W, 0, bz0 + 0.035);   /* tailgate */
      hex(B, o.belt, o.belt + 0.40, Wd * 0.93, 0.07, Wd * 0.91, 0.07, W, 0, bz1 - 0.035);   /* headboard */
    } else if (t.kind !== 'hatch') {
      const bootDepth = o.cabRear - (-hL + 0.18);
      hex(B, o.belt, o.belt + 0.06, Wd * 0.96, bootDepth, Wd * 0.93, bootDepth * 0.94, W, 0, (o.cabRear + -hL + 0.18) / 2);
    }
    /* cabin: a dark glass block with a body-coloured roof and pillars */
    const bz0 = o.cabRear, bz1 = o.cabFront;
    const tz0 = o.cabRear + (t.kind === 'hatch' ? -0.08 : 0.26), tz1 = o.cabFront - 0.34;
    const midZ = (bz0 + bz1) / 2, roofZ = (tz0 + tz1) / 2;
    const gw = (Wd - 0.30) / 2;               /* glass sits inset from the body */
    hex8(B, [
      V(-gw, o.belt, bz0), V(gw, o.belt, bz0),
      V(gw, o.belt, bz1), V(-gw, o.belt, bz1)
    ], [
      V(-o.roofW / 2, o.roofY - 0.04, tz0), V(o.roofW / 2, o.roofY - 0.04, tz0),
      V(o.roofW / 2, o.roofY - 0.04, tz1), V(-o.roofW / 2, o.roofY - 0.04, tz1)
    ], GLASS, 0, o.belt + 0.2, midZ);
    /* roof slab (overhangs the glass) + pillars + mirrors */
    hex(B, o.roofY - 0.06, o.roofY, o.roofW + 0.03, Math.abs(tz1 - tz0) + 0.06, o.roofW - 0.05, Math.abs(tz1 - tz0), W, 0, roofZ);
    for (const s of [-1, 1]) {
      hex(B, o.belt, o.roofY - 0.04, 0.05, 0.09, 0.06, 0.09, W, s * (gw + 0.005), bz1 - 0.12);   /* A pillar */
      hex(B, o.belt, o.roofY - 0.04, 0.05, 0.08, 0.06, 0.08, W, s * (gw + 0.005), -0.06);        /* B pillar */
      hex(B, o.belt, o.roofY - 0.04, 0.05, 0.09, 0.06, 0.09, W, s * (gw + 0.005), bz0 + 0.12);   /* C pillar */
      /* door mirror */
      hex(B, o.belt + 0.04, o.belt + 0.14, 0.05, 0.16, 0.04, 0.14, W, s * (Wd / 2 - 0.02), bz1 - 0.20);
    }
  }

  /* --- bumpers, grille, lights, plate */
  const bumperCol = o.chrome ? CHROME : DARK;
  hex(B, o.ride + 0.06, o.ride + 0.22, Wd * 0.92, 0.20, Wd * 0.90, 0.18, bumperCol, 0, hL - 0.10);
  hex(B, o.ride + 0.06, o.ride + 0.22, Wd * 0.92, 0.20, Wd * 0.90, 0.18, bumperCol, 0, -hL + 0.10);
  hex(B, o.ride + 0.26, o.ride + 0.46, Wd * 0.52, 0.06, Wd * 0.50, 0.05, DARK, 0, hL - 0.14);
  for (const s of [-1, 1]) {
    hex(B, o.belt - 0.30, o.belt - 0.14, 0.34, 0.06, 0.32, 0.05, LAMP, s * Wd * 0.30, hL - 0.14);
    hex(B, o.belt - 0.30, o.belt - 0.16, 0.30, 0.06, 0.28, 0.05, TAIL, s * Wd * 0.30, -hL + 0.14);
    hex(B, o.ride + 0.24, o.ride + 0.32, 0.10, 0.04, 0.09, 0.04, 0xffa726, s * Wd * 0.44, hL - 0.12);
  }
  hex(B, o.ride + 0.26, o.ride + 0.40, 0.34, 0.03, 0.34, 0.03, PLATE, 0, -hL + 0.11);
  /* exhaust */
  hex(B, o.ride - 0.02, o.ride + 0.06, 0.06, 0.10, 0.06, 0.10, DARK, Wd * 0.32, -hL + 0.04);

  /* --- police livery. Everything here is baked colour, so it stays put
     under the per-instance body tint: a blue door band on both sides and a
     red/blue light bar on the roof (red on the car's left, blue on the right,
     same as the game's old police car). */
  if (t.police) {
    /* half-width of the tapered shell at height y, so the band sits on the
       body instead of floating beside it */
    const halfW = (y) => {
      const y0 = o.ride - 0.02, y1 = o.belt - 0.22, y2 = o.belt;
      const w0 = Wd - 0.34, w1 = Wd - 0.16, w2 = Wd - 0.20;
      const w = y <= y1 ? w0 + (w1 - w0) * (y - y0) / (y1 - y0)
                        : w1 + (w2 - w1) * (y - y1) / (y2 - y1);
      return w / 2;
    };
    const bz0 = o.cabRear + 0.10, bz1 = o.cabFront - 0.08;
    const by0 = o.belt - 0.30, by1 = o.belt - 0.02;
    const bx = halfW((by0 + by1) / 2) + 0.012;
    for (const s of [-1, 1]) {
      hex(B, by0, by1, 0.035, bz1 - bz0, 0.035, bz1 - bz0, POLICE_BLUE, s * bx, (bz0 + bz1) / 2);
    }
    /* light bar: dark base + red half + blue half, sitting on the roof */
    const barY = o.roofY - 0.01, barZ = -0.14;
    hex(B, barY, barY + 0.05, 1.30, 0.30, 1.30, 0.30, DARK, 0, barZ);
    hex(B, barY + 0.05, barY + 0.19, 0.60, 0.26, 0.60, 0.26, 0xff2a2a, -0.33, barZ);
    hex(B, barY + 0.05, barY + 0.19, 0.60, 0.26, 0.60, 0.26, 0x2a5aff, 0.33, barZ);
  }

  /* --- wheels */
  for (const sz of [1, -1]) {
    for (const sx of [-1, 1]) {
      wheelX(B, sx * (Wd / 2 - ww / 2 - 0.015), o.r, sz * wb / 2, o.r, ww / 2, TYRE, HUB, 8);
    }
  }
  return toGeom(B);
}

/* =====================================================================
   8. motorcycles
   Same format and axis convention as the cars: metres, +Z forward, +Y up,
   origin on the ground at the centre of the wheelbase, body white so the
   instance colour tints it, everything else baked. The rider is baked into
   the geometry (dark jacket, helmet or bare head) so a bike never drives
   around empty.
   ===================================================================== */
export const MOTO_TYPES = [
  { id: 'motoStreet', moto: true, label: 'موتوسيكل ١٥٠', L: 1.86, W: 0.72, H: 1.46, wb: 1.26, kind: 'moto', weight: 12,
    pal: [0x1e2128, 0x8d1f1f, 0x1f3f6a, 0x6a6f78, 0x2a2f38, 0xd9a13c] },
  { id: 'motoDelivery', moto: true, label: 'موتوسيكل دليفري', L: 1.86, W: 0.72, H: 1.46, wb: 1.26, kind: 'delivery', weight: 6,
    pal: [0x1e2128, 0x8d1f1f, 0x2a2f38] },
  { id: 'motoScooter', moto: true, label: 'سكوتر', L: 1.66, W: 0.68, H: 1.42, wb: 1.18, kind: 'scooter', weight: 6,
    pal: [0xdfe6ee, 0x8d1f1f, 0x2a2f38, 0x2f6fb0, 0xcfe0d6] },
  { id: 'motoTrike', moto: true, label: 'تروسيكل', L: 2.20, W: 0.96, H: 1.46, wb: 1.34, kind: 'trike', weight: 4,
    pal: [0x2f6fb0, 0x8d1f1f, 0x2a2f38, 0x6a6f78] }
];

const MOTO_DIMS = {
  motoStreet:   { r: 0.29, seatY: 0.76, forkZ: 0.50, zf: 0.63, zr: -0.63, barsY: 1.03, barsZ: 0.44, barsW: 0.62 },
  motoDelivery: { r: 0.29, seatY: 0.76, forkZ: 0.50, zf: 0.63, zr: -0.63, barsY: 1.03, barsZ: 0.44, barsW: 0.62, box: true },
  motoScooter:  { r: 0.22, seatY: 0.72, forkZ: 0.40, zf: 0.62, zr: -0.60, barsY: 1.02, barsZ: 0.34, barsW: 0.56, step: true },
  motoTrike:    { r: 0.28, seatY: 0.76, forkZ: 0.50, zf: 0.74, zr: -0.60, barsY: 1.03, barsZ: 0.44, barsW: 0.64, trike: true }
};

/* A rectangular strut in the YZ plane: from (z0,y0) to (z1,y1), `w` wide in
   x and `t` thick across the run. Forks, frame tubes, arms, legs, exhausts. */
function yzStrut(B, x, z0, y0, z1, y1, w, t, colHex) {
  const dz = z1 - z0, dy = y1 - y0, len = Math.hypot(dz, dy) || 1;
  const nz = -dy / len * (t / 2), ny = dz / len * (t / 2);
  const b = [
    V(x - w / 2, y0 - ny, z0 - nz), V(x + w / 2, y0 - ny, z0 - nz),
    V(x + w / 2, y0 + ny, z0 + nz), V(x - w / 2, y0 + ny, z0 + nz)
  ];
  const tp = [
    V(x - w / 2, y1 - ny, z1 - nz), V(x + w / 2, y1 - ny, z1 - nz),
    V(x + w / 2, y1 + ny, z1 + nz), V(x - w / 2, y1 + ny, z1 + nz)
  ];
  hex8(B, b, tp, colHex, x, (y0 + y1) / 2, (z0 + z1) / 2);
}

/* The rider: seated, leaning to the bars. Bare head on the street bike and
   the scooter, helmet on the delivery bike and the trike. */
function motoRider(B, o, bare) {
  const hipY = o.seatY + 0.09, hipZ = -0.12;
  const shY = hipY + 0.38, shZ = hipZ + 0.18;
  const kneeY = hipY - 0.14, kneeZ = hipZ + (o.step ? 0.32 : 0.28);
  const pegY = o.step ? 0.30 : 0.34, pegZ = o.step ? 0.12 : -0.02;
  hex(B, hipY - 0.08, hipY + 0.05, 0.30, 0.28, 0.30, 0.26, MOTO_TROUSER, 0, hipZ);
  yzStrut(B, 0, hipZ, hipY, shZ, shY, 0.33, 0.23, JACKET);
  hex(B, shY + 0.02, shY + 0.21, 0.19, 0.20, 0.17, 0.18, bare ? SKIN : HELMET, 0, shZ + 0.02);
  if (bare) hex(B, shY + 0.14, shY + 0.22, 0.195, 0.205, 0.18, 0.19, HAIR, 0, shZ + 0.02);
  else hex(B, shY + 0.10, shY + 0.17, 0.18, 0.02, 0.17, 0.02, GLASS, 0, shZ + 0.125);
  for (const s of [-1, 1]) {
    yzStrut(B, s * 0.16, shZ, shY - 0.02, o.barsZ - 0.03, o.barsY + 0.02, 0.09, 0.09, JACKET);
    yzStrut(B, s * 0.12, hipZ, hipY - 0.02, kneeZ, kneeY, 0.14, 0.15, MOTO_TROUSER);
    yzStrut(B, s * 0.13, kneeZ, kneeY, pegZ, pegY + 0.02, 0.11, 0.12, MOTO_TROUSER);
    hex(B, pegY - 0.06, pegY + 0.02, 0.11, 0.23, 0.10, 0.21, DARK, s * 0.13, pegZ + 0.04);
  }
}

function motoGeometry(id) {
  const t = MOTO_TYPES.find((x) => x.id === id) || MOTO_TYPES[0];
  const o = MOTO_DIMS[t.id];
  const B = newBuf();
  const r = o.r;
  const clampY = o.step ? 0.90 : 0.95;

  /* --- wheels: one front, one rear (two on the trike) */
  wheelX(B, 0, r, o.zf, r, 0.05, TYRE, HUB, 10);
  if (o.trike) {
    for (const s of [-1, 1]) wheelX(B, s * 0.42, r, o.zr, r, 0.055, TYRE, HUB, 10);
  } else {
    wheelX(B, 0, r, o.zr, r, 0.05, TYRE, HUB, 10);
  }

  /* --- front end: forks, triple clamp, mudguard, headlight, bars, mirrors */
  for (const s of [-1, 1]) yzStrut(B, s * 0.07, o.forkZ, clampY, o.zf, r, 0.045, 0.045, CHROME);
  hex(B, clampY - 0.05, clampY + 0.05, 0.10, 0.10, 0.09, 0.09, DARK, 0, o.forkZ - 0.02);
  hex(B, 2 * r - 0.01, 2 * r + 0.07, 0.15, 0.34, 0.14, 0.28, W, 0, o.zf);           /* front mudguard */
  hex(B, clampY - 0.17, clampY - 0.05, 0.15, 0.11, 0.14, 0.10, LAMP, 0, o.forkZ + 0.03);
  hex(B, o.barsY - 0.025, o.barsY + 0.025, o.barsW, 0.05, o.barsW, 0.05, DARK, 0, o.barsZ);
  for (const s of [-1, 1]) {
    hex(B, o.barsY + 0.02, o.barsY + 0.13, 0.025, 0.025, 0.025, 0.025, DARK, s * (o.barsW / 2 - 0.02), o.barsZ);
    hex(B, o.barsY + 0.11, o.barsY + 0.18, 0.09, 0.025, 0.08, 0.025, DARK, s * (o.barsW / 2 - 0.02), o.barsZ);
  }

  if (o.step) {
    /* --- scooter: floorboard, raked leg shield, fat rear body */
    hex(B, 0.24, 0.30, 0.32, 0.54, 0.32, 0.50, DARK, 0, 0.16);                       /* floorboard */
    hex8(B, [
      V(-0.16, 0.26, 0.48), V(0.16, 0.26, 0.48), V(0.16, 0.26, 0.40), V(-0.16, 0.26, 0.40)
    ], [
      V(-0.12, 0.88, 0.34), V(0.12, 0.88, 0.34), V(0.12, 0.88, 0.26), V(-0.12, 0.88, 0.26)
    ], W, 0, 0.60, 0.37);                                                            /* leg shield */
    hex(B, 0.28, 0.68, 0.34, 0.62, 0.32, 0.54, W, 0, -0.20);                         /* rear body */
    hex(B, 0.68, 0.74, 0.32, 0.58, 0.28, 0.52, W, 0, -0.22);
    hex(B, 0.74, 0.81, 0.26, 0.56, 0.24, 0.50, SEAT, 0, -0.22);                      /* seat */
    hex(B, 0.56, 0.64, 0.16, 0.05, 0.15, 0.05, TAIL, 0, -0.52);                      /* rear light */
    hex(B, 0.42, 0.54, 0.17, 0.03, 0.17, 0.03, PLATE, 0, -0.54);                     /* plate */
    for (const s of [-1, 1]) yzStrut(B, s * 0.09, -0.24, 0.34, o.zr, r, 0.055, 0.055, DARK);
  } else {
    /* --- frame, engine, tank, seat (street, delivery, trike) */
    yzStrut(B, 0, o.forkZ - 0.04, clampY - 0.08, 0.08, 0.52, 0.09, 0.09, DARK);      /* down tube */
    yzStrut(B, 0, 0.08, 0.52, o.zr + 0.10, 0.50, 0.09, 0.09, DARK);                  /* lower rail */
    hex(B, 0.24, 0.52, 0.26, 0.40, 0.24, 0.34, DARK, 0, 0.06);                       /* engine */
    hex(B, 0.50, o.seatY + 0.02, 0.26, 0.44, 0.20, 0.36, W, 0, 0.16);                /* tank */
    hex(B, 0.44, 0.62, 0.22, 0.26, 0.20, 0.22, W, 0, -0.18);                         /* side cover */
    hex(B, o.seatY + 0.02, o.seatY + 0.09, 0.24, 0.56, 0.22, 0.50, SEAT, 0, -0.22);  /* seat */
    yzStrut(B, 0, -0.28, 0.50, o.zr, r, 0.08, 0.08, DARK);                           /* swingarm */
    hex(B, 0.30, 0.34, 0.50, 0.05, 0.50, 0.05, DARK, 0, 0.00);                       /* foot pegs */
    yzStrut(B, 0.12, 0.00, 0.40, o.zr + 0.08, 0.34, 0.06, 0.06, HUB);                /* exhaust */
    if (!o.trike) {
      hex(B, 2 * r - 0.02, 2 * r + 0.06, 0.17, 0.40, 0.15, 0.34, W, 0, o.zr);        /* rear mudguard */
      hex(B, 0.62, 0.70, 0.12, 0.05, 0.11, 0.05, TAIL, 0, o.zr - 0.20);              /* rear light */
      hex(B, 0.46, 0.58, 0.17, 0.03, 0.17, 0.03, PLATE, 0, o.zr - 0.22);             /* plate */
    }
  }

  if (o.box) {
    /* --- delivery box on the rear rack */
    hex(B, 0.84, 0.90, 0.34, 0.32, 0.32, 0.30, DARK, 0, -0.50);                      /* rack */
    hex(B, 0.90, 1.24, 0.42, 0.38, 0.40, 0.36, 0xcf3f2a, 0, -0.50);                  /* box */
    hex(B, 1.18, 1.24, 0.43, 0.39, 0.42, 0.38, PLATE, 0, -0.50);                     /* lid */
  }

  if (o.trike) {
    /* --- cargo bed behind the rider */
    hex(B, 0.34, 0.40, 0.94, 0.94, 0.92, 0.90, DARK, 0, -0.68);                      /* bed floor */
    for (const s of [-1, 1]) hex(B, 0.40, 0.64, 0.05, 0.94, 0.05, 0.90, W, s * 0.46, -0.68);
    hex(B, 0.40, 0.64, 0.94, 0.05, 0.92, 0.05, W, 0, -1.13);                         /* tailgate */
    hex(B, 0.40, 0.64, 0.94, 0.05, 0.92, 0.05, W, 0, -0.23);                         /* headboard */
    hex(B, 0.58, 0.66, 0.14, 0.04, 0.13, 0.04, TAIL, 0, -1.15);                      /* rear light */
    hex(B, 0.26, 0.34, 0.30, 0.58, 0.28, 0.52, DARK, 0, -0.60);                      /* frame under the bed */
    hex(B, r - 0.03, r + 0.03, 0.88, 0.07, 0.88, 0.07, DARK, 0, o.zr);               /* rear axle */
  }

  motoRider(B, o, t.kind !== 'delivery' && !o.trike);
  return toGeom(B);
}

/* =====================================================================
   9. one fleet for traffic: cars, motorcycles, and the police
   ===================================================================== */
function typeGeometry(t) { return t.moto ? motoGeometry(t.id) : carGeometry(t.id); }

function buildFleet(opts, list) {
  const scene = opts.scene;
  const count = Math.max(1, opts.count || 460);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
  const types = list.map((t) => {
    const m = new THREE.InstancedMesh(typeGeometry(t), mat, count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    if (scene) scene.add(m);
    for (let i = 0; i < count; i++) {
      setInst(m, i, 0, -3000, 0);
      m.setColorAt(i, _col.setHex(0xffffff));
    }
    m.count = 0;                 /* grown by assign(): unused instances cost nothing */
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    return { def: t, mesh: m, used: 0 };
  });
  const slots = [];

  function assign(i, typeId) {
    const def = typeId ? list.find((t) => t.id === typeId) : null;
    let ty = types.find((t) => t.def === (def || null));
    if (typeId && !def && !warnedFleet) {
      warnedFleet = true;
      console.warn('[people-street] "' + typeId + '" is not in this fleet — police cars need createPoliceCars()');
    }
    if (!ty || ty.used >= count) ty = types.find((t) => t.used < count) || types[0];
    const slot = ty.used++;
    ty.mesh.count = ty.used;
    const pal = ty.def.pal;
    const hex = pal[(Math.random() * pal.length) | 0];
    ty.mesh.setColorAt(slot, _col.setHex(hex).multiplyScalar(0.9 + Math.random() * 0.2));
    ty.mesh.instanceColor.needsUpdate = true;
    slots[i] = { ty, slot };
    hide(i);
    return slots[i];
  }

  function autoAssign(i) {
    if (!slots[i]) {
      const total = list.reduce((s, t) => s + t.weight, 0) || 1;
      let r = Math.random() * total, chosen = list[0].id;
      for (const t of list) { r -= t.weight; if (r <= 0) { chosen = t.id; break; } }
      assign(i, chosen);
    }
    return slots[i];
  }

  function draw(i, x, z, ang) {
    const s = slots[i] || autoAssign(i);
    setInst(s.ty.mesh, s.slot, x, z, ang);
    s.ty.mesh.instanceMatrix.needsUpdate = true;
  }

  function hide(i) {
    const s = slots[i];
    if (!s) return;
    setInst(s.ty.mesh, s.slot, 0, -3000, 0);
    s.ty.mesh.instanceMatrix.needsUpdate = true;
  }

  const meshes = types.map((t) => t.mesh);
  return { types: list, count, meshes, assign, autoAssign, draw, hide, info: (i) => slots[i] };
}
let warnedFleet = false;

/* Traffic: the six street cars plus the motorcycles, mixed by weight.
   `motos: false` leaves the bikes out. */
export function createStreetCars(opts = {}) {
  const list = STREET_CAR_TYPES.filter((t) => !t.police)
    .concat(opts.motos === false ? [] : MOTO_TYPES);
  return buildFleet(opts, list);
}

/* The chase cars. Same API as createStreetCars, one model, white body. */
export function createPoliceCars(opts = {}) {
  return buildFleet({ ...opts, count: opts.count || 3 }, STREET_CAR_TYPES.filter((t) => t.police));
}

/* A single street car as a Group (Blender / GLB), colours baked. */
export function buildStreetCar(typeId, opts = {}) {
  const moto = MOTO_TYPES.find((x) => x.id === typeId);
  const t = moto || STREET_CAR_TYPES.find((x) => x.id === typeId) || STREET_CAR_TYPES[0];
  const hex = opts.body !== undefined ? opts.body : t.pal[0];
  const geo = tintGeometry(typeGeometry(t), hex);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));
  m.name = (moto ? 'moto-' : 'car-') + t.id;
  const g = new THREE.Group();
  g.add(m);
  g.userData = { type: t.id, L: t.L, W: t.W, H: t.H, wb: t.wb, moto: !!moto };
  return g;
}

/* Alias that reads better in the GLB script: buildMotorcycle('motoStreet') */
export function buildMotorcycle(typeId, opts = {}) { return buildStreetCar(typeId, opts); }
