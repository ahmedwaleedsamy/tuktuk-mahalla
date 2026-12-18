/* vehicles-real.js — real-proportioned tuk-tuk and taxi for the Mahalla game.
   Conventions (identical to game3.js):
     +Z = forward, +Y = up, origin on the ground at the middle of the vehicle,
     metres, wheel groups spin with rotation.x, parts tagged in userData:
       vehWheel: 'F' | 'L' | 'R' | 'FL' | 'FR' | 'RL' | 'RR'
       vehPassenger, vehBlob, vehHeadTarget
   Everything is plain THREE geometry, no external assets, no loader. */
import * as THREE from './vendor/three.module.js';

const HAS_DOM = typeof document !== 'undefined';

/* ---------------------------------------------------------------- helpers */
function std(color, roughness = 0.55, metalness = 0.0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function canvasTex(w, h, draw) {
  if (!HAS_DOM) return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function box(w, h, d, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  if (ry) m.rotation.y = ry;
  if (rz) m.rotation.z = rz;
  return m;
}

function cyl(r, h, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 20, open = false) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg, 1, open), material);
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  if (ry) m.rotation.y = ry;
  if (rz) m.rotation.z = rz;
  return m;
}

/* Side-view profile (points are [z, y]) extruded across the vehicle width.
   Used for the body masses so they read as moulded shells, not crates. */
function sideProfile(points, width, bevel, material) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], p[1])));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 2, curveSegments: 12, steps: 1
  });
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

/* Top-view rounded rectangle extruded upwards (roofs, sign boxes). */
function roundRectXZ(w, d, r, cx = 0, cz = 0) {
  const pts = [];
  const hw = w / 2 - r, hd = d / 2 - r;
  const corner = (ox, oz, a0) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2);
      pts.push([cx + ox + Math.cos(a) * r, cz + oz + Math.sin(a) * r]);
    }
  };
  corner(hw, hd, 0);
  corner(-hw, hd, Math.PI / 2);
  corner(-hw, -hd, Math.PI);
  corner(hw, -hd, Math.PI * 1.5);
  return pts;
}

function upProfile(points, height, bevel, material) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], p[1])));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 2, curveSegments: 12, steps: 1
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height, 0);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

/* Wheel: tyre + rim + hubcap, built so the axle runs along X and the whole
   group spins with rotation.x (the game sets w.rotation.x = wheelSpin). */
function makeWheel(r, w, tyreMat, rimMat, hubMat, spokes = 0) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 26), tyreMat);
  tyre.rotation.z = Math.PI / 2;
  g.add(tyre);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.66, r * 0.66, w * 1.04, 22), rimMat);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.64, 22), rimMat);
  face.rotation.y = Math.PI / 2; face.position.x = w / 2 + 0.002;
  g.add(face);
  const face2 = face.clone(); face2.rotation.y = -Math.PI / 2; face2.position.x = -w / 2 - 0.002;
  g.add(face2);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hubMat);
  hub.rotation.z = -Math.PI / 2; hub.scale.set(1, 0.55, 1); hub.position.x = w / 2 + 0.004;
  g.add(hub);
  for (let i = 0; i < spokes; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.012, r * 1.05, r * 0.09), rimMat);
    s.rotation.x = (i / spokes) * Math.PI;
    s.position.x = w / 2 + 0.003;
    g.add(s);
  }
  return g;
}

/* Soft ground blob (browser only — needs a canvas texture). */
function blobShadow(w, d, y) {
  const tex = canvasTex(64, 64, (g, cw, ch) => {
    const rg = g.createRadialGradient(cw / 2, ch / 2, 2, cw / 2, ch / 2, cw / 2);
    rg.addColorStop(0, 'rgba(0,0,0,.5)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, cw, ch);
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ color: tex ? 0xffffff : 0x101010, map: tex || null, transparent: true, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

function egyptPlate() {
  const tex = canvasTex(256, 80, (g, w, h) => {
    g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1f4fa0'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#1f4fa0'; g.fillRect(6, 6, 34, h - 12);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 24px Arial';
    g.save(); g.translate(23, h / 2); g.rotate(-Math.PI / 2); g.fillText('EG', 0, 0); g.restore();
    g.fillStyle = '#1f4fa0'; g.font = 'bold 40px Arial';
    g.fillText('٣٤٥٦ س م أ', w / 2 + 18, h / 2);
  });
  const mat = tex ? new THREE.MeshBasicMaterial({ map: tex }) : std(0xf2f2ee, 0.8);
  return mat;
}

function headlightRig(group, x, y, z) {
  const h = new THREE.SpotLight(0xffe6b0, 22, 42, 0.55, 0.5, 1.4);
  h.position.set(x, y, z);
  h.target.position.set(0, 0, 14);
  h.target.userData.vehHeadTarget = true;
  group.add(h); group.add(h.target);
  return h;
}

/* ---------------------------------------------------------------- tuk-tuk */
/* Bajaj RE 4S proportions: 2.74 m long, 1.30 m wide, 1.66 m to the canopy.
   Space frame with panelled sides, moulded front apron, single front wheel
   on a raked fork, two rear wheels outboard of the body, curved canopy. */
export const TUKTUK = {
  length: 2.74, width: 1.30, height: 1.66, wheelbase: 1.80,
  seat: { x: 0.28, y: 1.06, z: -0.78 },
  ground: { x: 1.95, y: 0.42, z: -0.78 },
  mid: { x: 0.62, y: 0.42, z: -0.78 }
};

export function buildRealTuktuk(opts = {}) {
  const bodyColor = opts.bodyColor !== undefined ? opts.bodyColor : 0xf2c245;
  const canopyColor = opts.canopyColor !== undefined ? opts.canopyColor : 0x17181c;
  const seatColor = opts.seatColor !== undefined ? opts.seatColor : 0x8d2f2f;

  const matBody = std(bodyColor, 0.45, 0.25);
  const matCanopy = std(canopyColor, 0.28, 0.45);
  const matTrim = std(0x1e2129, 0.55, 0.3);
  const matChrome = std(0xdfe4ea, 0.32, 0.5);
  const matSeat = std(seatColor, 0.9, 0.0);
  const matSeatBack = std(0x6f2424, 0.9, 0.0);
  const matTyre = std(0x14151a, 0.95, 0.0);
  const matRim = std(0xc4cad2, 0.35, 0.55);
  const matGlass = new THREE.MeshStandardMaterial({ color: 0x4a6472, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.55 });
  const matHead = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
  const matBrake = new THREE.MeshStandardMaterial({ color: 0x4a1210, emissive: 0xff2a18, emissiveIntensity: 0.3, roughness: 0.4 });
  const matInd = new THREE.MeshStandardMaterial({ color: 0x4a3208, emissive: 0xffa726, emissiveIntensity: 0.2, roughness: 0.4 });
  const matShirt = std(0xe6dcc3, 0.9, 0.0);
  const matSkin = std(0x9a7550, 0.9, 0.0);
  const matCloth = std(0x3d5a7a, 0.9, 0.0);

  const t = new THREE.Group();
  t.name = 'tuktuk-real';
  const SIDE = 0.50;   /* cabin side panel plane */

  /* chassis floor + driver floorboard */
  t.add(box(0.94, 0.07, 1.72, matTrim, 0, 0.375, -0.30));
  t.add(box(0.86, 0.05, 0.46, matTrim, 0, 0.40, 0.72));

  /* front apron: moulded yellow leg shield, raked, headlamp on its face.
     The extrusion bevel pushes the real face out, so the face plane is
     measured from the mesh instead of assumed. */
  const apron = sideProfile([[0.44, 0.30], [0.78, 0.30], [0.88, 0.50], [0.88, 0.92], [0.74, 1.02], [0.44, 1.04]], 0.88, 0.055, matBody);
  t.add(apron);
  const AZ = new THREE.Box3().setFromObject(apron).max.z - 0.002;
  /* black lower valance + grille + headlamp */
  t.add(box(0.92, 0.13, 0.22, matTrim, 0, 0.35, AZ - 0.16));
  t.add(box(0.40, 0.16, 0.03, matTrim, 0, 0.62, AZ + 0.008, -0.06));
  for (let i = 0; i < 3; i++) t.add(box(0.35, 0.016, 0.02, matChrome, 0, 0.56 + i * 0.05, AZ + 0.020, -0.06));
  /* headlamp: chrome bezel ring, lens, housing */
  t.add(cyl(0.095, 0.06, matTrim, 0, 0.86, AZ - 0.055, Math.PI / 2, 0, 0, 16));
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.016, 8, 20), matChrome);
  bezel.position.set(0, 0.86, AZ + 0.012); t.add(bezel);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.092, 20), matHead);
  lens.position.set(0, 0.86, AZ + 0.006); t.add(lens);
  t.add(box(0.08, 0.055, 0.03, matInd, -0.32, 0.50, AZ + 0.010));
  t.add(box(0.08, 0.055, 0.03, matInd, 0.32, 0.50, AZ + 0.010));
  /* black crease + chrome trim across the shield */
  t.add(box(0.84, 0.03, 0.02, matTrim, 0, 0.75, AZ + 0.006));
  t.add(box(0.84, 0.02, 0.02, matChrome, 0, 0.44, AZ + 0.010));

  /* cabin side panels (proud of the floor), black rub strip, top rail */
  for (const s of [-1, 1]) {
    t.add(sideProfile([[-1.28, 0.42], [-1.28, 1.02], [0.56, 1.02], [0.56, 0.42]], 0.06, 0.02, matBody)
      .translateX(s * SIDE));
    t.add(box(0.015, 0.05, 1.82, matTrim, s * (SIDE + 0.045), 0.60, -0.36));
    t.add(cyl(0.017, 1.82, matChrome, s * (SIDE + 0.02), 1.035, -0.36, Math.PI / 2, 0, 0, 8));
  }

  /* rear: yellow back panel, black lower panel, bumper, lamps, plate */
  t.add(box(1.00, 0.58, 0.06, matBody, 0, 0.73, -1.31));
  t.add(box(1.02, 0.34, 0.05, matTrim, 0, 0.55, -1.335));
  t.add(box(1.08, 0.13, 0.13, matTrim, 0, 0.40, -1.345));
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.10), egyptPlate());
  plate.position.set(0, 0.56, -1.365); plate.rotation.y = Math.PI;
  t.add(plate);
  for (const s of [-1, 1]) {
    t.add(cyl(0.075, 0.04, matChrome, s * 0.40, 0.88, -1.345, Math.PI / 2, 0, 0, 14));
    t.add(cyl(0.058, 0.045, matBrake, s * 0.40, 0.88, -1.36, Math.PI / 2, 0, 0, 14));
    t.add(box(0.08, 0.06, 0.03, matInd, s * 0.56, 0.86, -1.35));
  }

  /* canopy: curved black roof with a yellow trim line, four pillars, glass */
  t.add(upProfile(roundRectXZ(1.07, 1.80, 0.21, 0, -0.32), 0.085, 0.05, matCanopy).translateY(1.505));
  t.add(upProfile(roundRectXZ(1.08, 1.81, 0.21, 0, -0.32), 0.018, 0.01, matBody).translateY(1.502));
  for (const s of [-1, 1]) {
    t.add(box(0.05, 0.56, 0.05, matTrim, s * 0.525, 1.26, 0.48, -0.16));
    t.add(box(0.05, 0.54, 0.05, matTrim, s * 0.525, 1.25, -1.22, 0.12));
  }
  t.add(box(1.00, 0.54, 0.02, matGlass, 0, 1.26, 0.45, -0.16));
  t.add(box(1.02, 0.04, 0.05, matTrim, 0, 1.50, 0.415, -0.16));
  t.add(box(1.02, 0.04, 0.05, matTrim, 0, 1.03, 0.485, -0.16));
  t.add(box(0.88, 0.42, 0.02, matGlass, 0, 1.24, -1.19, 0.12));
  t.add(box(0.92, 0.04, 0.05, matTrim, 0, 1.43, -1.225, 0.12));
  t.add(box(0.92, 0.04, 0.05, matTrim, 0, 1.05, -1.165, 0.12));

  /* dashboard cowl, handlebar, steering stem */
  t.add(sideProfile([[0.44, 0.92], [0.76, 0.92], [0.78, 1.06], [0.44, 1.06]], 0.94, 0.03, matBody));
  t.add(cyl(0.024, 0.80, matChrome, 0, 1.14, 0.62, 0, 0, Math.PI / 2, 10));
  t.add(cyl(0.042, 0.15, matTrim, -0.35, 1.14, 0.62, 0, 0, Math.PI / 2, 10));
  t.add(cyl(0.042, 0.15, matTrim, 0.35, 1.14, 0.62, 0, 0, Math.PI / 2, 10));
  t.add(cyl(0.030, 0.30, matChrome, 0, 0.99, 0.60, 0.26, 0, 0, 8));
  t.add(box(0.09, 0.06, 0.09, matTrim, 0, 1.14, 0.62));

  /* front fork legs, fender, wheel */
  for (const s of [-1, 1]) t.add(cyl(0.026, 0.78, matChrome, s * 0.072, 0.60, 1.02, -0.42, 0, 0, 8));
  const fender = new THREE.Mesh(new THREE.CylinderGeometry(0.272, 0.272, 0.135, 18, 1, true, Math.PI / 2 - 0.95, 1.90), matBody);
  fender.rotation.z = Math.PI / 2; fender.position.set(0, 0.25, 1.18);
  t.add(fender);

  const wF = makeWheel(0.245, 0.09, matTyre, matRim, matChrome, 4);
  wF.position.set(0, 0.245, 1.18); wF.userData.vehWheel = 'F'; wF.name = 'wheel_F';
  t.add(wF);
  for (const [s, tag] of [[-1, 'L'], [1, 'R']]) {
    const w = makeWheel(0.255, 0.13, matTyre, matRim, matChrome, 4);
    w.position.set(s * 0.585, 0.255, -0.72);
    w.userData.vehWheel = tag;
    w.name = 'wheel_' + tag;
    t.add(w);
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.292, 0.292, 0.13, 18, 1, true, Math.PI / 2 - 0.9, 1.85), matTrim);
    guard.rotation.z = Math.PI / 2; guard.position.set(s * 0.585, 0.255, -0.72);
    t.add(guard);
  }

  /* seats: driver bench + rear bench */
  t.add(box(0.90, 0.09, 0.42, matSeat, 0, 0.755, 0.30));
  t.add(box(0.90, 0.34, 0.07, matSeatBack, 0, 0.94, 0.09));
  t.add(box(0.96, 0.09, 0.54, matSeat, 0, 0.865, -0.78));
  t.add(box(0.96, 0.36, 0.08, matSeatBack, 0, 1.07, -1.05));
  t.add(box(0.96, 0.07, 0.10, matTrim, 0, 0.90, -0.50));

  /* mirrors */
  for (const s of [-1, 1]) {
    t.add(box(0.025, 0.025, 0.26, matTrim, s * 0.54, 1.34, 0.58, 0, s * 0.55));
    t.add(box(0.04, 0.11, 0.15, matChrome, s * 0.66, 1.34, 0.68));
  }

  /* exhaust */
  t.add(cyl(0.038, 0.26, matTrim, 0.36, 0.33, -1.22, Math.PI / 2, 0, 0, 10));
  t.add(cyl(0.048, 0.09, matChrome, 0.36, 0.33, -1.36, Math.PI / 2, 0, 0, 10));

  /* driver */
  const driver = new THREE.Group();
  driver.add(box(0.38, 0.48, 0.26, matShirt, 0, 0, 0));
  driver.add(box(0.085, 0.085, 0.46, matShirt, -0.15, 0.07, 0.21, 0.34));
  driver.add(box(0.085, 0.085, 0.46, matShirt, 0.15, 0.07, 0.21, 0.34));
  driver.add(box(0.13, 0.13, 0.40, matShirt, -0.10, -0.20, 0.26, 0.10));
  driver.add(box(0.13, 0.13, 0.40, matShirt, 0.10, -0.20, 0.26, 0.10));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), matSkin);
  head.position.set(0, 0.35, 0); driver.add(head);
  driver.add(cyl(0.15, 0.04, matTrim, 0, 0.46, 0, 0, 0, 0, 12));
  driver.add(box(0.18, 0.02, 0.08, matTrim, 0, 0.445, 0.13));
  driver.position.set(-0.28, 0.96, 0.34);
  driver.name = 'driver';
  t.add(driver);

  /* passenger slot */
  const pax = new THREE.Group();
  pax.add(box(0.42, 0.52, 0.28, matCloth, 0, 0, 0));
  const ph = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), matSkin);
  ph.position.set(0, 0.39, 0); pax.add(ph);
  pax.position.set(TUKTUK.seat.x, TUKTUK.seat.y, TUKTUK.seat.z);
  pax.visible = false;
  pax.userData.vehPassenger = true;
  pax.name = 'passenger';
  t.add(pax);

  const bl = blobShadow(1.9, 3.2, 0.015);
  bl.userData.vehBlob = true;
  bl.name = 'ground_shadow';
  t.add(bl);
  headlightRig(t, 0, 0.94, 1.05);

  t.userData.bodyMaterial = matBody;
  t.userData.canopyMaterial = matCanopy;
  return t;
}

/* ------------------------------------------------------------------ taxi */
/* Mazda 929 (late-70s LA2) proportions: 4.56 m long, 1.66 m wide, 1.38 m
   tall, 2.61 m wheelbase. Boxy three-box saloon with an upright greenhouse,
   rectangular headlamps, chrome bumpers with a black insert and roof rack
   rails. Mahalla taxi livery from Ahmed's photos: dark navy body, yellow
   doors / roof / pillars, black rocker, chrome trim. */
export const TAXI = {
  length: 4.56, width: 1.66, height: 1.40, wheelbase: 2.61,
  seat: { x: 0.32, y: 0.84, z: -0.75 },
  ground: { x: 2.00, y: 0.42, z: -0.75 },
  mid: { x: 0.78, y: 0.42, z: -0.75 }
};

export function buildRealTaxi(opts = {}) {
  const navyColor = opts.bodyColor !== undefined ? opts.bodyColor : 0x1d2440;
  const yellowColor = opts.roofColor !== undefined ? opts.roofColor : 0xf0c22a;
  const withSign = opts.sign !== false;

  const matNavy = std(navyColor, 0.34, 0.4);
  const matYellow = std(yellowColor, 0.42, 0.25);
  const matBlack = std(0x14151a, 0.6, 0.25);
  const matChrome = std(0xc8ccd4, 0.25, 0.8);
  const matTyre = std(0x14151a, 0.95, 0.0);
  const matSteel = std(0x8d949c, 0.45, 0.6);
  const matSeat = std(0x8d2f2f, 0.9, 0.0);
  const matDash = std(0x1a1b1f, 0.7, 0.1);
  const matGlass = new THREE.MeshStandardMaterial({ color: 0x4a6472, roughness: 0.09, metalness: 0.6, transparent: true, opacity: 0.55 });
  const matHead = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
  const matBrake = new THREE.MeshStandardMaterial({ color: 0x4a1210, emissive: 0xff2a18, emissiveIntensity: 0.3, roughness: 0.4 });
  const matInd = new THREE.MeshStandardMaterial({ color: 0x4a3208, emissive: 0xffa726, emissiveIntensity: 0.2, roughness: 0.4 });
  const matShirt = std(0xe6dcc3, 0.9, 0.0);
  const matSkin = std(0x9a7550, 0.9, 0.0);
  const matCloth = std(0x3d5a7a, 0.9, 0.0);

  const t = new THREE.Group();
  t.name = 'taxi-real';
  const SIDE = 0.83;   /* body side plane */

  /* hull: navy shell with cut wheel arches, beltline at 0.98 m */
  t.add(sideProfile([
    [2.16, 0.36], [1.76, 0.36],
    [1.72, 0.58], [1.58, 0.74], [1.30, 0.78], [1.06, 0.74], [0.92, 0.58], [0.88, 0.36],
    [-0.84, 0.36],
    [-0.88, 0.58], [-1.02, 0.74], [-1.31, 0.78], [-1.58, 0.74], [-1.72, 0.58], [-1.76, 0.36],
    [-2.16, 0.36], [-2.16, 0.70], [-2.12, 0.84], [-1.97, 0.94], [-1.40, 0.96], [-1.34, 0.98],
    [0.96, 0.98], [1.02, 0.96], [1.88, 0.92], [2.04, 0.86], [2.14, 0.72], [2.16, 0.50]
  ], 1.56, 0.05, matNavy));

  /* dark wheel wells so the arches do not see through the car */
  for (const z of [1.30, -1.31]) t.add(box(1.30, 0.56, 0.86, matDash, 0, 0.56, z));

  /* yellow door skins, black rocker, door seams, handles, chrome belt line */
  for (const s of [-1, 1]) {
    t.add(sideProfile([[-0.86, 0.46], [-0.86, 0.995], [1.00, 0.995], [1.00, 0.46]], 0.03, 0.012, matYellow)
      .translateX(s * SIDE));
    t.add(box(0.02, 0.13, 1.72, matBlack, s * (SIDE + 0.012), 0.40, 0.03));
    t.add(box(0.012, 0.52, 0.012, matBlack, s * (SIDE + 0.03), 0.73, 0.98));
    t.add(box(0.012, 0.52, 0.012, matBlack, s * (SIDE + 0.03), 0.73, 0.02));
    t.add(box(0.012, 0.52, 0.012, matBlack, s * (SIDE + 0.03), 0.73, -0.84));
    t.add(box(0.025, 0.03, 0.15, matChrome, s * (SIDE + 0.035), 0.90, 0.55));
    t.add(box(0.025, 0.03, 0.15, matChrome, s * (SIDE + 0.035), 0.90, -0.55));
    t.add(box(0.018, 0.018, 2.24, matChrome, s * (SIDE + 0.03), 0.985, -0.19));
  }
  /* bonnet + boot shut lines */
  t.add(box(1.28, 0.01, 0.012, matBlack, 0, 0.958, 1.02));
  t.add(box(1.28, 0.01, 0.012, matBlack, 0, 0.945, -1.36));

  /* greenhouse: roof slab, pillars, glass */
  t.add(upProfile(roundRectXZ(1.52, 1.52, 0.10, 0, -0.18), 0.055, 0.03, matYellow).translateY(1.325));
  for (const s of [-1, 1]) {
    /* A pillar (raked) */
    t.add(box(0.085, 0.55, 0.09, matYellow, s * 0.755, 1.155, 0.755, -0.85));
    /* B pillar */
    t.add(box(0.075, 0.36, 0.075, matBlack, s * 0.755, 1.15, -0.21));
    /* C pillar (raked the other way) */
    t.add(box(0.085, 0.57, 0.09, matYellow, s * 0.755, 1.155, -1.12, 0.90));
    /* side glass: front door, rear door, quarter light */
    t.add(box(0.02, 0.29, 0.70, matGlass, s * 0.752, 1.16, 0.24));
    t.add(box(0.02, 0.29, 0.56, matGlass, s * 0.752, 1.16, -0.55));
    t.add(box(0.02, 0.26, 0.18, matGlass, s * 0.752, 1.15, -0.90));
    /* chrome window surrounds */
    t.add(box(0.02, 0.02, 1.02, matChrome, s * 0.762, 1.015, 0.44));
    t.add(box(0.02, 0.02, 0.62, matChrome, s * 0.762, 1.015, -0.55));
    t.add(box(0.02, 0.02, 1.98, matChrome, s * 0.762, 1.325, -0.16));
  }
  /* windscreen + rear screen (raked panels inside yellow frames) */
  t.add(box(1.36, 0.54, 0.02, matGlass, 0, 1.155, 0.755, -0.85));
  t.add(box(1.30, 0.56, 0.02, matGlass, 0, 1.155, -1.12, 0.90));
  t.add(box(1.44, 0.05, 0.05, matYellow, 0, 1.345, 0.545, -0.85));
  t.add(box(1.36, 0.05, 0.05, matYellow, 0, 1.345, -0.92, 0.90));

  /* real front/rear face planes of the hull (the bevel pushes them out) */
  const hullBB = new THREE.Box3().setFromObject(t.children[0]);
  const FZ = hullBB.max.z, RZ = hullBB.min.z;
  /* bumpers: chrome with a black insert, plus overriders */
  for (const z of [1, -1]) {
    const zz = z > 0 ? FZ + 0.055 : RZ - 0.055;
    t.add(box(1.70, 0.13, 0.15, matChrome, 0, 0.53, zz));
    t.add(box(1.72, 0.045, 0.05, matBlack, 0, 0.53, zz + z * 0.065));
    t.add(box(0.09, 0.19, 0.13, matChrome, -0.52, 0.50, zz - z * 0.055));
    t.add(box(0.09, 0.19, 0.13, matChrome, 0.52, 0.50, zz - z * 0.055));
  }
  /* grille, headlamps, indicators */
  t.add(box(1.10, 0.22, 0.05, matBlack, 0, 0.74, FZ + 0.005));
  t.add(box(1.14, 0.022, 0.06, matChrome, 0, 0.855, FZ + 0.012));
  t.add(box(1.14, 0.022, 0.06, matChrome, 0, 0.625, FZ + 0.012));
  for (let i = 0; i < 3; i++) t.add(box(1.06, 0.014, 0.02, matChrome, 0, 0.69 + i * 0.045, FZ + 0.028));
  for (const s of [-1, 1]) {
    t.add(box(0.36, 0.18, 0.03, matChrome, s * 0.56, 0.78, FZ + 0.012));
    t.add(box(0.32, 0.15, 0.03, matHead, s * 0.56, 0.78, FZ + 0.026));
    t.add(box(0.14, 0.10, 0.03, matInd, s * 0.79, 0.76, FZ + 0.010));
  }
  /* tail lamps, rear chrome strip, plates */
  for (const s of [-1, 1]) {
    t.add(box(0.40, 0.16, 0.03, matBrake, s * 0.56, 0.82, RZ - 0.010));
    t.add(box(0.13, 0.10, 0.03, matInd, s * 0.80, 0.80, RZ - 0.010));
  }
  t.add(box(1.08, 0.025, 0.04, matChrome, 0, 0.82, RZ - 0.016));
  const plateR = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.10), egyptPlate());
  plateR.position.set(0, 0.60, RZ - 0.075); plateR.rotation.y = Math.PI; t.add(plateR);
  const plateF = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.10), egyptPlate());
  plateF.position.set(0, 0.42, FZ + 0.075); t.add(plateF);

  /* roof rack rails + crossbars */
  for (const s of [-1, 1]) {
    t.add(cyl(0.019, 1.14, matChrome, s * 0.56, 1.395, -0.18, Math.PI / 2, 0, 0, 8));
    for (const z of [0.28, -0.64]) t.add(box(0.04, 0.05, 0.04, matChrome, s * 0.56, 1.365, z));
  }
  t.add(box(1.14, 0.018, 0.028, matChrome, 0, 1.395, 0.12));
  t.add(box(1.14, 0.018, 0.028, matChrome, 0, 1.395, -0.48));

  /* TAXI roof sign (opts.sign === false leaves it off) */
  if (withSign) {
    t.add(box(0.40, 0.11, 0.20, matYellow, 0, 1.425, -0.20));
    const tex = canvasTex(256, 96, (g, w, h) => {
      g.fillStyle = '#f0c22a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#14161c'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 54px Arial'; g.fillText('TAXI', w / 2, h / 2);
    });
    if (tex) for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.095), new THREE.MeshBasicMaterial({ map: tex }));
      p.position.set(s * 0.201, 1.425, -0.20); p.rotation.y = s * Math.PI / 2;
      t.add(p);
    }
  }

  /* wheels: steel rim + chrome hubcap + trim ring */
  for (const [sx, tagX] of [[-1, 'L'], [1, 'R']]) {
    for (const [z, tagZ] of [[1.30, 'F'], [-1.31, 'R']]) {
      const w = makeWheel(0.325, 0.19, matTyre, matSteel, matChrome, 0);
      w.position.set(sx * 0.715, 0.325, z);
      w.userData.vehWheel = tagZ + tagX;
      w.name = 'wheel_' + tagZ + tagX;
      t.add(w);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.022, 8, 24), matChrome);
      ring.position.set(sx * 0.812, 0.325, z); ring.rotation.y = Math.PI / 2;
      t.add(ring);
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.035, 20, 1, true, Math.PI / 2 - 1.25, 2.5), matBlack);
      lip.rotation.z = Math.PI / 2; lip.position.set(sx * 0.80, 0.325, z);
      t.add(lip);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), matChrome);
      cap.rotation.z = -sx * Math.PI / 2; cap.scale.set(1, 0.42, 1);
      cap.position.set(sx * 0.814, 0.325, z);
      t.add(cap);
    }
  }

  /* interior: floor, dash, wheel, bench seats */
  t.add(box(1.36, 0.05, 2.90, matDash, 0, 0.44, -0.22));
  t.add(box(1.36, 0.20, 0.34, matDash, 0, 0.86, 0.84));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.02, 8, 20), matBlack);
  rim.position.set(-0.34, 0.90, 0.60); rim.rotation.x = 1.15;
  t.add(rim);
  t.add(box(1.22, 0.13, 0.48, matSeat, 0, 0.57, 0.16));
  t.add(box(1.22, 0.40, 0.09, matSeat, 0, 0.76, -0.08));
  t.add(box(1.22, 0.13, 0.50, matSeat, 0, 0.57, -0.70));
  t.add(box(1.22, 0.38, 0.09, matSeat, 0, 0.75, -0.96));
  /* door mirrors */
  for (const s of [-1, 1]) {
    t.add(box(0.04, 0.025, 0.025, matChrome, s * 0.84, 1.00, 0.86));
    t.add(box(0.045, 0.09, 0.13, matChrome, s * 0.91, 1.02, 0.88));
  }

  /* driver */
  const driver = new THREE.Group();
  driver.add(box(0.38, 0.46, 0.26, matShirt, 0, 0, 0));
  const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), matSkin);
  dHead.position.set(0, 0.34, 0); driver.add(dHead);
  driver.add(cyl(0.15, 0.04, matBlack, 0, 0.45, 0, 0, 0, 0, 12));
  driver.position.set(-0.34, 0.90, 0.18);
  driver.name = 'driver';
  t.add(driver);

  /* passenger slot on the rear bench */
  const pax = new THREE.Group();
  pax.add(box(0.42, 0.52, 0.28, matCloth, 0, 0, 0));
  const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), matSkin);
  pHead.position.set(0, 0.39, 0); pax.add(pHead);
  pax.position.set(TAXI.seat.x, TAXI.seat.y, TAXI.seat.z);
  pax.visible = false;
  pax.userData.vehPassenger = true;
  pax.name = 'passenger';
  t.add(pax);

  const bl = blobShadow(2.4, 5.4, 0.015);
  bl.userData.vehBlob = true;
  bl.name = 'ground_shadow';
  t.add(bl);
  headlightRig(t, 0, 0.78, 2.28);

  t.userData.bodyMaterial = matNavy;
  t.userData.roofMaterial = matYellow;
  return t;
}
