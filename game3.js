import * as THREE from './vendor/three.module.js';
import { buildRealTuktuk, buildRealTaxi, TUKTUK, TAXI } from './vehicles-real.js';
import { createPeople, createStreetCars, createPoliceCars } from './people-street.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ settings */
/* Phase 3 — style rebuild (Alex Taxi rules): closer/lower chase camera by
   default (~3 m behind the rear bumper, ~2.5 m up, so buildings read big
   and the road fills the frame like the reference). The settings sliders
   are untouched — only the defaults changed. */
const SET_DEFAULTS = {
  camHeight: 2.5, camDist: 4.2, camFov: 68,
  traffic: 10, pedCount: 20, peds: true,
  tod: 'auto', sound: true, sfx: true, fog: false,
  engineVol: 0.6, sfxVol: 1.0, ambVol: 0.7,
  topSpeed: 45, steering: 1.0, difficulty: 'easy', mode: 'fare',
  musicVol: 0.55, musicOn: true,
  quality: 'auto', plTrack: 0, plShuffle: false,
  assist: false, mmCollapsed: false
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
/* 2026-12-19 — quality became a live dial: auto / high / medium / low.
   Saves written before this hold the old two-value high/low switch; move
   them to auto once so the adaptive controller actually runs for existing
   players (a value picked by hand after this is kept). */
if (!['auto', 'high', 'medium', 'low'].includes(SET.quality)) SET.quality = 'auto';
if (!SET.qMig) { SET.quality = 'auto'; SET.qMig = 1; saveSET(); }
if (typeof SET.plTrack !== 'number' || !isFinite(SET.plTrack)) SET.plTrack = 0;
SET.plShuffle = !!SET.plShuffle;
SET.assist = !!SET.assist;
SET.mmCollapsed = !!SET.mmCollapsed;
/* Phase 6: effects toggle defaults ON for old saves (only an explicit
   false turns effects off); fog defaults off. */
/* Sound Phase 1 (2026-12-17): engine + effects volume sliders, 0..1.
   Old saves without them fall back to the defaults above. */
SET.sfx = SET.sfx !== false;
SET.fog = !!SET.fog;
if (typeof SET.engineVol !== 'number' || !isFinite(SET.engineVol)) SET.engineVol = 0.6;
if (typeof SET.sfxVol !== 'number' || !isFinite(SET.sfxVol)) SET.sfxVol = 1.0;
/* 2026-12-18 — street ambience level (دوشة الشارع), 0..1. */
if (typeof SET.ambVol !== 'number' || !isFinite(SET.ambVol)) SET.ambVol = 0.7;
/* 2026-12-19 — day/night cycle: 'auto' follows the city clock, the three
   presets stay as manual locks. A save that still carries the old fixed
   'dusk' default is moved to 'auto' once (SET.todMig), so the cycle shows
   up for existing players; a preset picked by hand after that is kept. */
if (!['auto', 'dusk', 'day', 'night'].includes(SET.tod)) SET.tod = 'auto';
if (!SET.todMig) { if (SET.tod === 'dusk') SET.tod = 'auto'; SET.todMig = 1; saveSET(); }
SET.engineVol = clamp(SET.engineVol, 0, 1);
SET.sfxVol = clamp(SET.sfxVol, 0, 1);
SET.ambVol = clamp(SET.ambVol, 0, 1);

/* ------------------------------------------------------------------ player profile + garage (N6) */
/* Local player profile: virtual in-game money ONLY — no real payments, no
   accounts, no server. Earnings from a shift/rush run are banked into the
   wallet when the run ends (see endRun) and persist across sessions. */
const PLAYER_KEY = 'tuktuk3.player.v1';
const PLAYER_DEFAULTS = {
  name: 'أسطى', wallet: 0, shifts: 0,
  owned: ['tuk1'], activeVehicle: 'tuk1',
  colors: ['yellow'], activeColor: 'yellow',
  /* 2026-12-18 — paid upgrades (see UPGRADES in the garage catalogue).
     Every one of them pays better or buys patience; NONE of them touches
     speed, steering, jump or drift, so the handling stays exactly what
     Ahmed tuned. */
  upgrades: { seats: 0, meter: 0, rep: 0, horn: 0 },
  /* 2026-12-19 — city clock (hours, 0..24): the next shift picks up the
     day where this one stopped (see the day-cycle section). */
  clock: 7.2,
  /* Phase 4 — last local change (ms epoch). Drives the cloud merge rule:
     the newer side wins (see the Firebase section below). */
  updatedAt: 0
};
let PLAYER = Object.assign({}, PLAYER_DEFAULTS);
try {
  const _pr = localStorage.getItem(PLAYER_KEY);
  if (_pr) Object.assign(PLAYER, JSON.parse(_pr));
} catch (e) {}
/* Validate a hand-edited / older save so a bad value can never break the game. */
if (typeof PLAYER.name !== 'string' || !PLAYER.name.trim()) PLAYER.name = 'أسطى';
PLAYER.name = PLAYER.name.trim().slice(0, 20);
PLAYER.wallet = Math.max(0, Math.floor(Number(PLAYER.wallet)) || 0);
PLAYER.shifts = Math.max(0, Math.floor(Number(PLAYER.shifts)) || 0);
if (!Array.isArray(PLAYER.owned) || PLAYER.owned.indexOf('tuk1') < 0) PLAYER.owned = ['tuk1'];
if (PLAYER.owned.indexOf(PLAYER.activeVehicle) < 0) PLAYER.activeVehicle = 'tuk1';
if (!Array.isArray(PLAYER.colors) || PLAYER.colors.indexOf('yellow') < 0) PLAYER.colors = ['yellow'];
if (PLAYER.colors.indexOf(PLAYER.activeColor) < 0) PLAYER.activeColor = 'yellow';
PLAYER.updatedAt = Math.max(0, Math.floor(Number(PLAYER.updatedAt)) || 0);
if (typeof PLAYER.clock !== 'number' || !isFinite(PLAYER.clock) || PLAYER.clock < 0 || PLAYER.clock >= 24) PLAYER.clock = 7.2;
/* 2026-12-18 — upgrade levels: clamped to each upgrade's range here (not
   against the catalogue, which is declared further down), so a hand-edited
   or pre-upgrade save can never grant an out-of-range perk. */
const U_MAX = { seats: 3, meter: 3, rep: 3, horn: 2, tank: 2, eco: 2 };
if (!PLAYER.upgrades || typeof PLAYER.upgrades !== 'object') PLAYER.upgrades = {};
for (const k in U_MAX) {
  const v = Math.floor(Number(PLAYER.upgrades[k]));
  PLAYER.upgrades[k] = isFinite(v) ? Math.max(0, Math.min(U_MAX[k], v)) : 0;
}
/* Phase 4 — every profile change stamps updatedAt and schedules a cloud
   push (debounced, best-effort, never blocking). The push itself is a
   no-op unless a user is signed in AND Firebase is configured.
   fbPinUpdatedAt lets a cloud pull pin the local stamp to the cloud's
   time instead of stamping "now" (see cloudPull). */
let fbPinUpdatedAt = 0;
function savePlayer() {
  PLAYER.clock = cityClock.h;   /* the city clock rides along with the profile */
  PLAYER.updatedAt = fbPinUpdatedAt || Date.now();
  try { localStorage.setItem(PLAYER_KEY, JSON.stringify(PLAYER)); } catch (e) {}
  scheduleCloudPush();
}

/* ------------------------------------------------------------------ Phase 4: login + cloud save (Firebase, Spark) */
/* Firebase is OPTIONAL: the game is fully playable offline on the local
   profile (tuktuk3.player.v1). While FIREBASE_CONFIG is null (the default
   until Ahmed creates the project and hands over the keys), no Firebase
   code is loaded at all and the auth UI shows a "not set up yet" state.
   When a config is present, the SDK is loaded on demand (dynamic import,
   guarded) and the local profile syncs to Firestore `players/<uid>`.
   NEVER store passwords here: Firebase Auth handles them. No
   service-account keys anywhere — the web apiKey is a public identifier;
   security comes from the Firestore rules (NOTES.md, Phase 4). */
/* Firebase project created 2026-12-17 (Spark, free): toktuk-mahalla,
   eur3, players collection + own-document-only rules, web app toktuk-web.
   Config wired in 2026-12-17. The web apiKey is a public identifier by
   Firebase design — security comes from the Firestore rules (NOTES.md). */
let FIREBASE_CONFIG = {
  apiKey: "AIzaSyC8ulX2Bm-uJQOTUpD5WQxwFj1xmTvnzxY",
  authDomain: "toktuk-mahalla.firebaseapp.com",
  projectId: "toktuk-mahalla",
  storageBucket: "toktuk-mahalla.firebasestorage.app",
  messagingSenderId: "967866322828",
  appId: "1:967866322828:web:99f3a2642aee89f1f550a9"
};
const FB_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
let fbApp = null, fbAuth = null, fbDb = null, fbUser = null, fbMods = null;
/* off = no config · loading = SDK importing · ready = configured, signed
   out · signedin · error = SDK/config failed (game keeps working local). */
let fbStatus = 'off', fbStatusMsg = '', fbLastErr = '';
let fbLastSync = null, fbPushCount = 0, fbPullCount = 0;
let fbPushT = null, fbSuppressPush = false;

/* MERGE RULE (also in NOTES.md): on login, pull players/<uid>.
   - No cloud doc -> push the local profile up (first login keeps earnings).
   - Cloud doc exists -> compare updatedAt (ms). Cloud wins if newer by
     >2 s; local wins if newer by >2 s (push up); within 2 s keep local.
     The 2 s tolerance absorbs device/server clock skew so a just-synced
     profile does not flip-flop between devices. */
function profileToCloud() {
  return {
    displayName: PLAYER.name,
    wallet: PLAYER.wallet,
    shiftsCompleted: PLAYER.shifts,
    garage: { colors: PLAYER.colors.slice(), vehicles: PLAYER.owned.slice() },
    upgrades: Object.assign({}, PLAYER.upgrades),
    activeVehicle: PLAYER.activeVehicle,
    activeColor: PLAYER.activeColor
  };
}
/* Apply a cloud doc onto the local profile, with the same guards as the
   local-save validation above, so a bad cloud value can never break the game. */
function applyCloudProfile(d) {
  if (typeof d.displayName === 'string' && d.displayName.trim()) PLAYER.name = d.displayName.trim().slice(0, 20);
  if (typeof d.wallet === 'number' && isFinite(d.wallet)) PLAYER.wallet = Math.max(0, Math.floor(d.wallet));
  if (typeof d.shiftsCompleted === 'number' && isFinite(d.shiftsCompleted)) PLAYER.shifts = Math.max(0, Math.floor(d.shiftsCompleted));
  const g = d.garage || {};
  if (Array.isArray(g.vehicles) && g.vehicles.indexOf('tuk1') >= 0) PLAYER.owned = g.vehicles.filter((v) => VEHICLES[v]);
  if (Array.isArray(g.colors) && g.colors.indexOf('yellow') >= 0) PLAYER.colors = g.colors.filter((c) => PAINTS.some((p) => p.id === c));
  if (VEHICLES[d.activeVehicle] && PLAYER.owned.indexOf(d.activeVehicle) >= 0) PLAYER.activeVehicle = d.activeVehicle;
  if (PAINTS.some((p) => p.id === d.activeColor) && PLAYER.colors.indexOf(d.activeColor) >= 0) PLAYER.activeColor = d.activeColor;
  if (d.upgrades && typeof d.upgrades === 'object') {
    for (const k in U_MAX) {
      const v = Math.floor(Number(d.upgrades[k]));
      if (isFinite(v)) PLAYER.upgrades[k] = Math.max(0, Math.min(U_MAX[k], v));
    }
  }
}
async function cloudInit() {
  if (!FIREBASE_CONFIG || fbApp || fbStatus === 'loading') return false;
  fbStatus = 'loading'; fbStatusMsg = ''; fbLastErr = '';
  paintAuth();
  try {
    const appMod = await import(FB_SDK + 'firebase-app.js');
    const authMod = await import(FB_SDK + 'firebase-auth.js');
    const fsMod = await import(FB_SDK + 'firebase-firestore.js');
    fbApp = appMod.initializeApp(FIREBASE_CONFIG);
    fbAuth = authMod.getAuth(fbApp);
    fbDb = fsMod.getFirestore(fbApp);
    fbMods = { authMod, fsMod };
    authMod.onAuthStateChanged(fbAuth, (u) => {
      fbUser = u;
      if (u) { fbStatus = 'signedin'; cloudPull(); }
      else fbStatus = 'ready';
      paintAuth();
    });
    fbStatus = 'ready';
  } catch (e) {
    /* SDK load / init failed (no network, bad config, blocked CDN):
       stay local-only. The game never depends on this succeeding. */
    fbStatus = 'error';
    fbLastErr = String((e && e.message) || e);
    fbApp = fbAuth = fbDb = fbMods = null;
  }
  paintAuth();
  return !!fbApp;
}
async function cloudPull() {
  if (!fbDb || !fbUser) return;
  fbPullCount++;
  try {
    const ref = fbMods.fsMod.doc(fbDb, 'players', fbUser.uid);
    const snap = await fbMods.fsMod.getDoc(ref);
    if (!snap.exists()) {
      await cloudPush();
      fbStatusMsg = 'حساب جديد — تقدّمك المحلي اترفع للسحابة.';
    } else {
      const d = snap.data() || {};
      const cloudMs = d.updatedAt && typeof d.updatedAt.toMillis === 'function'
        ? d.updatedAt.toMillis()
        : (typeof d.updatedAt === 'number' ? d.updatedAt : 0);
      const localMs = PLAYER.updatedAt || 0;
      if (cloudMs > localMs + 2000) {
        fbSuppressPush = true;
        fbPinUpdatedAt = cloudMs;
        applyCloudProfile(d);
        savePlayer(); /* local save only — push suppressed, stamp pinned to the cloud time */
        applyVehicle(PLAYER.activeVehicle); /* re-apply vehicle/paint + repaint UI */
        fbSuppressPush = false;
        fbPinUpdatedAt = 0;
        fbStatusMsg = 'تقدّمك من السحابة اتحمّل.';
      } else if (localMs > cloudMs + 2000) {
        await cloudPush();
        fbStatusMsg = 'تقدّمك المحلي أحدث — اترفع للسحابة.';
      } else {
        fbStatusMsg = 'متزامن — مفيش حاجة أجدد.';
      }
    }
    fbLastSync = Date.now();
    fbLastErr = '';
  } catch (e) {
    fbLastErr = String((e && e.message) || e);
  }
  paintAuth();
}
/* Best-effort write of the local profile to players/<uid>. Never throws;
   a failed push just leaves the local save (which is always the truth). */
async function cloudPush() {
  if (!fbDb || !fbUser) return false;
  try {
    const doc = profileToCloud();
    doc.updatedAt = fbMods.fsMod.serverTimestamp();
    await fbMods.fsMod.setDoc(fbMods.fsMod.doc(fbDb, 'players', fbUser.uid), doc, { merge: true });
    fbPushCount++;
    fbLastSync = Date.now();
    fbLastErr = '';
    paintAuth();
    return true;
  } catch (e) {
    fbLastErr = String((e && e.message) || e);
    paintAuth();
    return false;
  }
}
/* Debounced push after every profile change (shift end, garage purchase,
   name change — all go through savePlayer). 1.5 s so a burst of saves
   becomes one write; never blocks gameplay. */
function scheduleCloudPush() {
  if (!fbDb || !fbUser || fbSuppressPush) return;
  if (fbPushT) clearTimeout(fbPushT);
  fbPushT = setTimeout(() => { fbPushT = null; cloudPush(); }, 1500);
}
function authErrText(e) {
  const code = (e && e.code) || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') return 'الإيميل أو كلمة السر غلط.';
  if (code === 'auth/user-not-found') return 'مفيش حساب بالإيميل ده — جرّب «إنشاء حساب».';
  if (code === 'auth/email-already-in-use') return 'الإيميل ده متسجّل قبل كده — جرّب الدخول.';
  if (code === 'auth/weak-password') return 'كلمة السر ضعيفة — 6 حروف على الأقل.';
  if (code === 'auth/invalid-email') return 'الإيميل مش مظبوط.';
  if (code === 'auth/popup-closed-by-user') return 'اتقفلت نافذة جوجل قبل ما تكمّل.';
  if (code === 'auth/unauthorized-domain') return 'الدومين ده مش مصرّح له — لازم يتضاف في إعدادات Firebase.';
  if (code === 'auth/network-request-failed') return 'مفيش اتصال — اتأكد من النت وجرّب تاني.';
  return (e && e.message) || 'حصلت مشكلة في تسجيل الدخول.';
}
async function cloudSignInGoogle() {
  if (!fbAuth) return;
  fbLastErr = '';
  try {
    const provider = new fbMods.authMod.GoogleAuthProvider();
    await fbMods.authMod.signInWithPopup(fbAuth, provider);
  } catch (e) { fbLastErr = authErrText(e); paintAuth(); }
}
async function cloudSignInEmail(email, pass) {
  if (!fbAuth) return;
  fbLastErr = '';
  try { await fbMods.authMod.signInWithEmailAndPassword(fbAuth, email, pass); }
  catch (e) { fbLastErr = authErrText(e); paintAuth(); }
}
async function cloudSignUpEmail(email, pass) {
  if (!fbAuth) return;
  fbLastErr = '';
  try {
    const cred = await fbMods.authMod.createUserWithEmailAndPassword(fbAuth, email, pass);
    /* New account: push the local profile up at once so the fresh cloud
       doc starts from what the player already earned. */
    if (cred && cred.user) await cloudPush();
  } catch (e) { fbLastErr = authErrText(e); paintAuth(); }
}
async function cloudSignOut() {
  if (!fbAuth) return;
  try { await fbMods.authMod.signOut(fbAuth); }
  catch (e) { fbLastErr = authErrText(e); }
  paintAuth();
}
/* Auth UI state: signed-in name/email + sign-out, or the signed-out form.
   With no config (or a failed SDK load) the form is disabled and the
   status line says plainly that login is not set up yet. */
function paintAuth() {
  const openBtn = $('auth-open');
  if (openBtn) openBtn.textContent = fbUser ? '👤 ' + (fbUser.displayName || fbUser.email || 'مسجّل') : 'دخول 👤';
  const pauseBtn = $('auth-open-pause');
  if (pauseBtn) pauseBtn.textContent = fbUser ? 'الحساب 👤' : 'دخول / حساب';
  const configured = !!FIREBASE_CONFIG && fbStatus !== 'error';
  const st = $('auth-status');
  if (st) {
    if (!FIREBASE_CONFIG) st.textContent = 'تسجيل الدخول لسه متجهزش — أحمد لسه معملش مشروع Firebase. تقدر تلعب عادي، والمحفظة والجراج بيتحفظوا على جهازك.';
    else if (fbStatus === 'loading') st.textContent = 'بيجهّز تسجيل الدخول…';
    else if (fbStatus === 'error') st.textContent = 'تعذّر تحميل تسجيل الدخول — اللعب المحلي شغال عادي. (' + (fbLastErr || 'اتصال؟') + ')';
    else if (fbUser) st.textContent = fbStatusMsg || 'مسجّل دخول — تقدّمك بيتزامن مع السحابة.';
    else st.textContent = 'دخولك بيحفظ محفظتك والجراج على السحابة وبيخليهم يتنقلوا بين أجهزتك.';
  }
  const so = $('auth-signedout'), si = $('auth-signedin');
  if (so) so.classList.toggle('hidden', !!fbUser || !configured);
  if (si) si.classList.toggle('hidden', !fbUser);
  const who = $('auth-who');
  if (who && fbUser) who.textContent = 'مسجّل دخول باسم: ' + (fbUser.displayName || PLAYER.name) + (fbUser.email ? ' — ' + fbUser.email : '');
  const sync = $('auth-sync');
  if (sync) sync.textContent = fbUser
    ? 'آخر مزامنة: ' + (fbLastSync ? new Date(fbLastSync).toLocaleTimeString('ar-EG') : 'لسه') + (fbLastErr ? ' — آخر خطأ: ' + fbLastErr : '')
    : '';
  const err = $('auth-err');
  if (err) err.textContent = (!fbUser && fbLastErr && configured) ? fbLastErr : '';
  const dis = !configured;
  ['auth-google', 'auth-signin', 'auth-signup'].forEach((id) => { const b = $(id); if (b) b.disabled = dis; });
  const em = $('auth-email'), pw = $('auth-pass');
  if (em) em.disabled = dis;
  if (pw) pw.disabled = dis;
}
function openAuth() { paintAuth(); $('auth').classList.remove('hidden'); }
$('auth-open').addEventListener('click', openAuth);
$('auth-open-pause').addEventListener('click', openAuth);
$('auth-close').addEventListener('click', () => $('auth').classList.add('hidden'));
$('auth-google').addEventListener('click', () => { cloudSignInGoogle(); });
$('auth-signin').addEventListener('click', () => { cloudSignInEmail($('auth-email').value.trim(), $('auth-pass').value); });
$('auth-signup').addEventListener('click', () => { cloudSignUpEmail($('auth-email').value.trim(), $('auth-pass').value); });
$('auth-signout').addEventListener('click', () => { cloudSignOut(); });
/* Try to connect in the background (a no-op while FIREBASE_CONFIG is null;
   restores a saved session when configured). Never blocks the game. */
cloudInit();
paintAuth();

/* Garage catalogue. Prices are tuned to a shift paying ~75–130 ج (5 fares,
   before stunt bonuses — a plain fare pays ~15–26 ج): a paint job after
   ~2–3 shifts, the second tuk-tuk after ~13 shifts, the
   taxi after ~35 shifts. speedMult/steerMult multiply the difficulty base
   (SET.topSpeed / SET.steering) — see effTopSpeed/effSteering. */
const PAINTS = [
  { id: 'yellow', name: 'أصفر', hex: 0xf2c245, css: '#f2c245', price: 0 },
  { id: 'green', name: 'أخضر', hex: 0x2e8b57, css: '#2e8b57', price: 150 },
  { id: 'blue', name: 'أزرق', hex: 0x2f6fb0, css: '#2f6fb0', price: 200 },
  { id: 'red', name: 'أحمر', hex: 0xc0392b, css: '#c0392b', price: 250 }
];
/* Passenger seat/ground/mid are local coords inside the vehicle (the
   boarding walk is relative to the vehicle — see startBoarding). */
const VEHICLES = {
  tuk1: { id: 'tuk1', name: 'توكتوك أصفر', desc: 'توكتوكك الأصلي — متوازن', price: 0,
    speedMult: 1, steerMult: 1, kind: 'tuk',
    seat: TUKTUK.seat, ground: TUKTUK.ground, mid: TUKTUK.mid },
  tuk2: { id: 'tuk2', name: 'توكتوك أخضر سريع', desc: 'أسرع شوية ولفّته أخف', price: 900,
    speedMult: 1.15, steerMult: 1.1, kind: 'tuk',
    seat: { x: 0.34, y: 1.3, z: -0.7 }, ground: { x: 2.1, y: 0.42, z: -0.7 }, mid: { x: 0.6, y: 0.42, z: -0.7 } },
  taxi: { id: 'taxi', name: 'تاكسي المحلة', desc: 'عربية سيدان — أسرع بكتير بس لفّتها أوسع', price: 2500,
    speedMult: 1.35, steerMult: 0.8, kind: 'taxi',
    seat: TAXI.seat, ground: TAXI.ground, mid: TAXI.mid }
};
/* 2026-12-18 — upgrades: the progression Ahmed asked for. Four lines, each
   with 2-3 levels, bought from the garage with the wallet money a shift
   pays (~75-130 ج). Deliberately fare-economy only:
     seats  مقاعد مريحة   — the smooth-driving tip can reach 10/12/14 ج (base 8)
     meter  عداد أجرة     — +2 ج base fare per level
     rep    سمعة الأسطى   — a waiting passenger tolerates +8 s before the
                            rival tuk-tuk takes him (see the rival section)
     horn   كلاكس قوي     — the horn clears pedestrians 15/19/23 m out
   Nothing here multiplies speed, steering, jump or drift. */
const UPGRADES = {
  seats: { id: 'seats', name: 'مقاعد مريحة', desc: 'الراكب بيدفع بقشيش أكتر للسواقة الناعمة', prices: [120, 240, 400] },
  meter: { id: 'meter', name: 'عداد أجرة ديجيتال', desc: '+٢ ج على أجرة كل مشوار', prices: [150, 300, 500] },
  rep: { id: 'rep', name: 'سمعة الأسطى', desc: 'الراكب يستناك ٨ ثواني زيادة قبل ما توكتوك تاني يخطفه', prices: [100, 220, 380] },
  horn: { id: 'horn', name: 'كلاكس قوي', desc: 'البوق بيبعّد المشاة من مسافة أوسع', prices: [80, 200] },
  /* 2026-12-19 — the two economy upgrades: they pay for themselves in
     petrol, and neither touches speed, steering, jump or drift. */
  tank: { id: 'tank', name: 'خزان أكبر', desc: '+٢٥ لتر في الخزان — مشوار أطول من غير تعبئة', prices: [140, 320] },
  eco: { id: 'eco', name: 'موتور اقتصادي', desc: '−١٥٪ بنزين في كل لفة', prices: [180, 380] }
};
function upLevel(id) { return (PLAYER.upgrades && PLAYER.upgrades[id]) || 0; }
function upPrice(id) { const u = UPGRADES[id]; const l = upLevel(id); return u && l < u.prices.length ? u.prices[l] : null; }
function vehDef() { return VEHICLES[PLAYER.activeVehicle] || VEHICLES.tuk1; }
/* Effective speed/steering: difficulty base × active vehicle. Capped so the
   taxi on hard (65 × 1.35) does not turn into a rocket. */
function effTopSpeed() { return Math.min(95, SET.topSpeed * vehDef().speedMult); }
function effSteering() { return SET.steering * vehDef().steerMult; }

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
   'chase' = outrun the police, 'rush' = rush hour, 'tour' = landmark tour
   (N1: drive to each of the 13 modelled landmarks in turn, no timer, no
   fares). Old saves have no mode. */
const MODES = ['fare', 'free', 'chase', 'rush', 'tour'];
if (!MODES.includes(SET.mode)) SET.mode = 'fare';
/* Rush hour: 5 fares to win, one timed-out fare ends the run. Chase: survive
   CHASE_SURVIVE seconds; a police car within CHASE_CATCH_DIST for
   CHASE_CATCH_TIME seconds ends the run. */
const RUSH_FARES = 5, CHASE_SURVIVE = 90, CHASE_CATCH_DIST = 3, CHASE_CATCH_TIME = 2;
/* Rush hour forces heavy traffic regardless of the slider (max 20 = cars[] size).
   Phase 7 — low quality halves the moving crowd on top of the renderer's
   antialias/pixelRatio cut, so the option is measurable: defaults go
   10 cars / 20 peds -> 5 / 10. Rush stays heavy (20 -> 14). */
function effTraffic() {
  if (SET.mode === 'rush') return QUALITY_HIGH ? 20 : 14;
  /* 2026-12-19 — the hour changes the street: a real rush at 08:00, a
     nearly empty road at 3 am. hourRush() is 1 for a normal hour. */
  return clamp(Math.round(SET.traffic * (QUALITY_HIGH ? 1 : 0.5) * Q_LEVELS[qLevel].traffic * hourRush(cityClock.h)), 0, 22);
}
function effPeds() { return SET.peds ? clamp(Math.round(SET.pedCount * (QUALITY_HIGH ? 1 : 0.5) * Q_LEVELS[qLevel].peds), 0, PED_N) : 0; }

/* ------------------------------------------------------------------ renderer */
const canvas = $('game');
/* Graphics quality (Phase 7): 'high' = antialias + pixelRatio up to 2 +
   full traffic/peds, 'low' = no antialias + pixelRatio 1 + half traffic/
   peds (see effTraffic/effPeds). Set in the dashboard; applies on
   reload (recreating the renderer mid-run is risky, so no live switch). */
const QUALITY_HIGH = SET.quality !== 'low';
/* 2026-12-19 — device pixel ratio cap. A 1080p phone reports dpr 3, which
   means a 3240-pixel-wide buffer: nine times the pixels of the same CSS
   size at dpr 1, for a difference nobody can see on a 6-inch screen. The
   cap keeps the laptop at 2 (retina crisp) and phones at 1.5. */
const COARSE_POINTER = (typeof matchMedia === 'function') && matchMedia('(pointer: coarse)').matches;
const DPR_CAP = COARSE_POINTER ? 1.5 : 2;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY_HIGH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

/* ------------------------------------------------------------------ quality levels (2026-12-19)
   One live dial instead of the old reload-only high/low switch. The level
   moves three things that cost real milliseconds and nothing that changes
   how the core streets look: the render scale (pixels), how far the
   chunked city and the props are kept (always at or past the fog plane),
   and how much traffic and how many people walk.
   'auto' starts at the top and steps down when the frame rate falls, with
   hysteresis and a ceiling so it never flaps between two levels. */
let renderScale = 1;
let chunkDistScale = 1;
let qLevel = COARSE_POINTER ? 1 : 2;
const Q_LEVELS = [
  { name: 'low',    scale: 0.70, dist: 0.60, traffic: 0.5,  peds: 0.5,  glow: 0 },
  { name: 'medium', scale: 0.85, dist: 0.80, traffic: 0.75, peds: 0.75, glow: 1 },
  { name: 'high',   scale: 1.00, dist: 1.00, traffic: 1.0,  peds: 1.0,  glow: 1 }
];
function applyPixelRatio() {
  const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP) * renderScale;
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}
function applyQuality() {
  const L = Q_LEVELS[clamp(qLevel, 0, Q_LEVELS.length - 1)];
  renderScale = L.scale;
  chunkDistScale = L.dist;
  applyPixelRatio();
  if (typeof applyNightExtras === 'function' && typeof lastLampI !== 'undefined') applyNightExtras(lastLampI);
}
function applyQualitySetting() {
  if (SET.quality === 'high') qLevel = 2;
  else if (SET.quality === 'medium') qLevel = 1;
  else if (SET.quality === 'low') qLevel = 0;
  qCeil = 2; qBadWin = 0; qGoodWin = 0;
  applyQuality();
}
/* Adaptive controller: EMA of frame time, a 1.2 s window, two slow windows
   in a row before a step down, four fast ones before a step back up, and a
   ceiling set at the level we dropped from so it cannot oscillate. */
let qEma = 0, qWin = 0, qGoodWin = 0, qBadWin = 0, qCeil = 2, qWarm = 0;
function updateAdaptiveQuality(ms) {
  if (SET.quality !== 'auto') return;
  if (qWarm < 3) { qWarm += ms / 1000; return; }
  qEma = qEma ? qEma * 0.85 + ms * 0.15 : ms;
  qWin += ms;
  if (qWin < 1200) return;
  qWin = 0;
  if (qEma > 24 && qLevel > 0) {
    qGoodWin = 0;
    if (++qBadWin >= 2) { qCeil = qLevel - 1; qLevel--; qBadWin = 0; applyQuality(); }
  } else if (qEma < 18.5 && qLevel < qCeil) {
    qBadWin = 0;
    if (++qGoodWin >= 4) { qLevel++; qGoodWin = 0; applyQuality(); }
  } else { qBadWin = 0; qGoodWin = 0; }
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(SET.camFov, window.innerWidth / window.innerHeight, 0.1, 6000);
scene.fog = new THREE.Fog(0x8a6a55, 80, 430);

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  applyPixelRatio();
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
  g.fillStyle = '#4a4a52'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const v = (Math.random() * 34) | 0;
    g.fillStyle = 'rgba(' + (60 + v) + ',' + (60 + v) + ',' + (66 + v) + ',.5)';
    g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
  }
});

/* Sidewalk: reddish interlock pavers (authentic Egyptian street look) — a
   strong contrast against the dark asphalt, readable even at dusk.
   Phase 3: a real interlock pattern now (offset brick rows in two red-brown
   tones with dark joints) instead of a flat speckle + 2x2 grid. */
const texWalk = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#96603f'; g.fillRect(0, 0, w, h);
  const bw = w / 6, bh = h / 3;
  for (let r = 0; r < 3; r++) {
    for (let c = -1; c < 7; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0), y = r * bh;
      g.fillStyle = (c + r) % 2 ? '#a86448' : '#9c6242';
      g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    }
  }
  g.strokeStyle = 'rgba(88,48,36,.75)'; g.lineWidth = 2;
  for (let r = 0; r <= 3; r++) { g.beginPath(); g.moveTo(0, r * bh); g.lineTo(w, r * bh); g.stroke(); }
  for (let r = 0; r < 3; r++) for (let c = 0; c <= 6; c++) {
    const x = c * bw + (r % 2 ? bw / 2 : 0);
    g.beginPath(); g.moveTo(x, r * bh); g.lineTo(x, (r + 1) * bh); g.stroke();
  }
  for (let i = 0; i < 900; i++) {
    const v = (Math.random() * 36) | 0;
    g.fillStyle = 'rgba(' + (170 + v) + ',' + (110 + v) + ',' + (82 + v) + ',.4)';
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
});

/* Phase 3 — kerb blocks: alternating black / yellow paint (the Alex
   Corniche device). One texture repeat = 9 m of kerb (the kerb quads map
   u = run/9), 6 blocks per repeat = 1.5 m blocks. No extra geometry. */
const texKerb = makeTex(128, 16, (g, w, h) => {
  for (let i = 0; i < 6; i++) {
    g.fillStyle = i % 2 ? '#191920' : '#e8b820';
    g.fillRect(i * (w / 6), 0, w / 6, h);
  }
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, w, 2);
});

/* Phase 3 — median strip: a flat patterned band down the centre of wide
   streets (w >= 15) — red-brown geometric tiles with yellow edge bands.
   Flat on purpose (y 0.24): a raised median would need the road graph split
   into carriageways, which is out of scope for this phase; from the chase
   camera it reads as the Alex median. */
const texMedian = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#8a4a38'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(232,214,180,.85)'; g.lineWidth = 3;
  const s = w / 4;
  for (let i = -1; i < 5; i++) {
    g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s + h, h); g.stroke();
    g.beginPath(); g.moveTo(i * s + h, 0); g.lineTo(i * s, h); g.stroke();
  }
  g.fillStyle = '#a85a40';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    if ((i + j) % 2) continue;
    g.save(); g.translate((i + 0.5) * s, (j + 0.5) * s); g.rotate(Math.PI / 4);
    g.fillRect(-s * 0.26, -s * 0.26, s * 0.52, s * 0.52); g.restore();
  }
  for (let i = 0; i < 700; i++) {
    const v = (Math.random() * 30) | 0;
    g.fillStyle = 'rgba(' + (150 + v) + ',' + (90 + v) + ',' + (66 + v) + ',.35)';
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  g.fillStyle = '#e8b820'; g.fillRect(0, 0, w, 9); g.fillRect(0, h - 9, w, 9);
  g.fillStyle = '#191920'; g.fillRect(0, 9, w, 2); g.fillRect(0, h - 11, w, 2);
});

const texDirt = makeTex(128, 128, (g, w, h) => {
  g.fillStyle = '#6d6252'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2200; i++) {
    const v = (Math.random() * 40) | 0;
    g.fillStyle = 'rgba(' + (96 + v) + ',' + (86 + v) + ',' + (70 + v) + ',.5)';
    g.fillRect(Math.random() * w, Math.random() * h, 2.4, 2.4);
  }
});

/* facades: 4 canvas-texture variants (window grid, shop style, plain
   coloured sign bands). Plain corner (u>.88,v>.88) stays bare plaster —
   reused for roofs, roof props, balconies and awnings (vertex colour does
   the tinting). */
/* Phase 3 — shopfronts: saturated sign colours (Alex: red/green/pink/yellow
   signs are what break a building into individual premises).
   2026-12-17 — NO text on the sign bands: Ahmed said the big generic words
   (محل/مطعم/سوبر ماركت…) look very bad and primitive. The coloured band
   stays, the letters are gone; a shop reads from its colour, awning and
   glazed front, not from a word on the wall. */
const SHOP_COLS = ['#b03a2e', '#1e7a4c', '#c85a7a', '#d8a020', '#2f5f4a', '#7a3f3a', '#3c4f7a', '#8a6a33', '#4a4a52', '#5c3f5e'];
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
  return { cols, rows, vTop, vShop, win, awning: !!o.awning, shutters: !!o.shutters, shopCols: o.shopCols || SHOP_COLS, cross: !!o.cross, awningCols: o.awningCols || null };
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
  /* Phase 8 — 3 big signs per texture width (was 4 small ones): with the
     shop band mapped to a fixed 3 m and repeating only every ~7 m, each sign
     is ~2.3 m wide on the wall and readable from the street.
     Phase 3 — signs are TALLER and bolder now (bigger coloured band), and
     each shop cell is either a glazed front (lit strip) or a closed roller
     shutter (horizontal slats), so neighbouring shops stop looking identical.
     2026-12-17 — the band is a PLAIN coloured board: no words on it
     (Ahmed: the generic words looked primitive). */
  for (let i = 0; i < 3; i++) {
    const x = i * (w / 3);
    g.fillStyle = plan.shopCols[(i * 3 + 1) % plan.shopCols.length];
    g.fillRect(x + 2, sy + 2, w / 3 - 4, h * 0.075);
    if (plan.awning) {
      const ac = plan.awningCols || ['#e8e2d2', '#7a3f3a'];
      for (let s = 0; s < 6; s++) { g.fillStyle = s % 2 ? ac[0] : ac[1]; g.fillRect(x + 3 + s * (w / 18), sy + h * 0.078, w / 18, h * 0.045); }
    }
    if (hash01(x + i * 91.7 + plan.cols * 13.1, sy) < 0.35) {
      /* closed roller shutter: horizontal slats */
      g.fillStyle = '#8a8578';
      g.fillRect(x + 6, sy + h * 0.085, w / 3 - 12, h * 0.065);
      g.fillStyle = 'rgba(40,38,34,.55)';
      for (let s = 0; s < 5; s++) g.fillRect(x + 6, sy + h * (0.09 + s * 0.012), w / 3 - 12, 2);
    } else {
      g.fillStyle = 'rgba(12,14,20,.82)';
      g.fillRect(x + 6, sy + h * 0.085, w / 3 - 12, h * 0.065);
      g.fillStyle = 'rgba(255,214,150,.45)';
      g.fillRect(x + 9, sy + h * 0.092, w / 3 - 18, h * 0.035);
    }
    /* POI merge — hospital/clinic variant: a green cross SYMBOL on the
       middle sign cell (a shape, not letters — the no-text rule stands). */
    if (plan.cross && i === 1) {
      const cx = x + w / 6, cy = sy + h * 0.0375, cw = w / 24, ch = h * 0.028;
      g.fillStyle = '#2e8b57';
      g.fillRect(cx - cw / 2, cy - ch, cw, ch * 2);
      g.fillRect(cx - cw * 1.5, cy - ch / 2, cw * 3, ch);
    }
  }
  g.fillStyle = '#ece7dd'; g.fillRect(w * 0.88, h * 0.88, w * 0.12, h * 0.12);
}
const FACADE_VARIANTS = [
  makeFacadePlan(4, 3, {}),                                                              // classic
  makeFacadePlan(3, 2, { awning: true, shopCols: ['#3c4f7a', '#2f5f4a', '#5c3f5e', '#4a4a52'] }), // wide windows + striped awnings
  makeFacadePlan(5, 4, { shopCols: ['#2f5f4a', '#3c4f7a', '#7a3f3a', '#2f5f4a'] }),       // dense small windows
  makeFacadePlan(4, 3, { shutters: true, shopCols: ['#7a3f3a', '#8a6a33', '#7a3f3a', '#5c3f5e'] }), // shutters
  makeFacadePlan(6, 5, { shutters: true, shopCols: ['#5c3f5e', '#2f5f4a', '#7a3f3a', '#3c4f7a'] }), // old-city dense
  makeFacadePlan(3, 4, { awning: true, shopCols: ['#8a6a33', '#7a3f3a', '#2f5f4a', '#4a4a52'] }),  // tower, tall windows
  /* POI merge — category shopfronts (colour/shape only, no text):
     6 restaurant (warm red/orange band + red awning, glazed front),
     7 cafe (green/brown band + green awning), 8 supermarket (blue/white
     wide front), 9 hospital/clinic (white band + green cross symbol). */
  makeFacadePlan(4, 3, { awning: true, shopCols: ['#b03a2e', '#c85a2a', '#d8a020', '#8a3a2a'], awningCols: ['#e8e2d2', '#b03a2e'] }),
  makeFacadePlan(3, 2, { awning: true, shopCols: ['#2f5f4a', '#5c4a33', '#7a6a3f', '#2f5f4a'], awningCols: ['#e8e2d2', '#2f5f4a'] }),
  makeFacadePlan(3, 2, { shopCols: ['#2f5f9f', '#1f4fa0', '#3c6fb0', '#2f5f9f'] }),
  makeFacadePlan(4, 3, { cross: true, shopCols: ['#f2f2f2', '#2e8b57', '#e8e8e8', '#2e8b57'] })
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
  for (let i = 0; i < 3; i++) {
    g.fillStyle = 'rgba(255,206,140,.85)';
    g.fillRect(i * (w / 3) + 9, sy + h * 0.092, w / 3 - 18, h * 0.035);
  }
}));

/* ------------------------------------------------------------------ sky + light */
const SKIES = {
  /* Phase 3 — dusk is now a warmer golden hour (the Alex look): deeper
     orange sun + peach haze, and a nearer fog far so distant buildings
     dissolve into orange silhouettes instead of staying crisp boxes.
     fogNear/fogFar are the clear-weather fog planes per preset (SET.fog
     still pulls them to 25–200 m). */
  dusk: { top: 0x1e2242, mid: 0xb06a44, bot: 0x33222a, sun: 0xff9a4d, fog: 0xa5703f, hemiSky: 0xb8a888, hemiGround: 0x54423a, hemi: 0.9, dir: 0xffb27a, dirI: 1.5, amb: 0.5, lamp: 1.0, exp: 1.06, fogNear: 60, fogFar: 340 },
  day: { top: 0x2f6fb5, mid: 0xa9cbe8, bot: 0x6d6659, sun: 0xfff3d0, fog: 0xb9c6cf, hemiSky: 0xcfe4ff, hemiGround: 0x6a6152, hemi: 1.15, dir: 0xfff2d8, dirI: 2.0, amb: 0.7, lamp: 0.0, exp: 1.0, fogNear: 100, fogFar: 500 },
  night: { top: 0x04060e, mid: 0x0b1424, bot: 0x14161c, sun: 0x9fb8e0, fog: 0x141a26, hemiSky: 0x33456b, hemiGround: 0x1c1b20, hemi: 0.45, dir: 0x9fb4e0, dirI: 0.55, amb: 0.3, lamp: 1.5, exp: 1.08, fogNear: 80, fogFar: 430 }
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

/* ------------------------------------------------------------------ day cycle (2026-12-19)
   The city keeps its own clock instead of one fixed preset. SET.tod 'auto'
   (the new default) follows it; 'dusk' / 'day' / 'night' stay as manual
   locks for photos and for anyone who wants a fixed look.
   TOD_KEYS holds every sky field at a handful of hours; between them the
   colours lerp in sRGB and the numbers lerp straight, so the same street
   reads differently at 07:00, at 13:00 and at 19:30 instead of snapping
   between three presets. The clock advances one game minute per real
   second while you drive (a 24 h day = 24 real minutes, a 5-fare shift
   covers ~5 game hours) and is stored on the profile, so the next shift
   picks up where this one stopped.
   The same curve drives the night extras: lamp bulbs and the additive
   pools under them, lit windows, and the tuk's headlight, all from the
   `lamp` field (0 = full day, ~1.6 = deep night). */
const TOD_KEYS = [
  { h: 0.0,  top: 0x04060f, mid: 0x0d1526, bot: 0x14161c, sun: 0x8aa4d0, fog: 0x141a26, hemiSky: 0x26354f, hemiGround: 0x151419, hemi: 0.34, dir: 0x8aa0c8, dirI: 0.30, amb: 0.22, lamp: 1.75, exp: 1.10, fogNear: 70,  fogFar: 380 },
  { h: 4.2,  top: 0x0a1020, mid: 0x1e2438, bot: 0x1c1c22, sun: 0x9aa8c8, fog: 0x1d2230, hemiSky: 0x33405c, hemiGround: 0x1e1c22, hemi: 0.42, dir: 0x94a2c4, dirI: 0.42, amb: 0.27, lamp: 1.5,  exp: 1.08, fogNear: 72,  fogFar: 390 },
  { h: 5.8,  top: 0x24365e, mid: 0xe8a878, bot: 0x5a4038, sun: 0xffc08a, fog: 0xc08a6a, hemiSky: 0xa89684, hemiGround: 0x4e4038, hemi: 0.80, dir: 0xffbe8c, dirI: 1.15, amb: 0.45, lamp: 0.70, exp: 1.05, fogNear: 66,  fogFar: 380 },
  { h: 7.0,  top: 0x2f5f9e, mid: 0xffd0a0, bot: 0x7a6650, sun: 0xffdca8, fog: 0xd9c0a4, hemiSky: 0xd0c4ae, hemiGround: 0x6a5c48, hemi: 1.02, dir: 0xffdcb0, dirI: 1.70, amb: 0.60, lamp: 0.10, exp: 1.02, fogNear: 84,  fogFar: 460 },
  { h: 9.5,  top: 0x2f6fb5, mid: 0xbcd6ee, bot: 0x7d7666, sun: 0xfff3d0, fog: 0xc4cfd6, hemiSky: 0xd4e6ff, hemiGround: 0x6a6152, hemi: 1.18, dir: 0xfff2d8, dirI: 2.05, amb: 0.72, lamp: 0.0,  exp: 1.0,  fogNear: 100, fogFar: 500 },
  { h: 12.5, top: 0x2f6fb5, mid: 0xa9cbe8, bot: 0x6d6659, sun: 0xfff3d0, fog: 0xb9c6cf, hemiSky: 0xcfe4ff, hemiGround: 0x6a6152, hemi: 1.15, dir: 0xfff2d8, dirI: 2.0,  amb: 0.70, lamp: 0.0,  exp: 1.0,  fogNear: 100, fogFar: 500 },
  { h: 16.5, top: 0x3570a8, mid: 0xc8cfcc, bot: 0x7a6a56, sun: 0xffeec2, fog: 0xc9c2b4, hemiSky: 0xd2dcea, hemiGround: 0x6a6152, hemi: 1.05, dir: 0xffe0a8, dirI: 1.70, amb: 0.62, lamp: 0.0,  exp: 1.02, fogNear: 92,  fogFar: 470 },
  { h: 18.2, top: 0x2a3a66, mid: 0xf2a05c, bot: 0x4a3630, sun: 0xff9a4d, fog: 0xd08a50, hemiSky: 0xc0a888, hemiGround: 0x54423a, hemi: 0.88, dir: 0xffb27a, dirI: 1.45, amb: 0.48, lamp: 0.40, exp: 1.05, fogNear: 64,  fogFar: 360 },
  { h: 19.6, top: 0x121c34, mid: 0x4a5478, bot: 0x24222a, sun: 0xc08a70, fog: 0x333a4a, hemiSky: 0x5a6480, hemiGround: 0x2a2428, hemi: 0.62, dir: 0xb09898, dirI: 0.80, amb: 0.38, lamp: 1.0,  exp: 1.07, fogNear: 76,  fogFar: 400 },
  { h: 20.9, top: 0x04060e, mid: 0x0b1424, bot: 0x14161c, sun: 0x9fb8e0, fog: 0x141a26, hemiSky: 0x33456b, hemiGround: 0x1c1b20, hemi: 0.45, dir: 0x9fb4e0, dirI: 0.55, amb: 0.30, lamp: 1.5,  exp: 1.08, fogNear: 80,  fogFar: 430 },
  { h: 23.0, top: 0x030409, mid: 0x080e1a, bot: 0x0f1116, sun: 0x93aacf, fog: 0x10151e, hemiSky: 0x2b3a56, hemiGround: 0x17161b, hemi: 0.37, dir: 0x93a8cc, dirI: 0.34, amb: 0.24, lamp: 1.65, exp: 1.09, fogNear: 74,  fogFar: 400 }
];
/* City clock in hours (0..24), restored from the profile: the next shift
   picks up the day where the last one stopped. */
const cityClock = { h: PLAYER.clock };
const _todC = {
  top: new THREE.Color(), mid: new THREE.Color(), bot: new THREE.Color(), sun: new THREE.Color(),
  fog: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), dir: new THREE.Color()
};
function lerpHex(out, h1, h2, t) {
  out.setRGB(
    lerp((h1 >> 16) & 255, (h2 >> 16) & 255, t) / 255,
    lerp((h1 >> 8) & 255, (h2 >> 8) & 255, t) / 255,
    lerp(h1 & 255, h2 & 255, t) / 255,
    THREE.SRGBColorSpace);
  return out;
}
/* Keyframe pair around hour h (wraps 23:00 -> 00:00). */
function todPair(h) {
  const K = TOD_KEYS, n = K.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (h >= K[k].h) i = k;
  const a = K[i], b = K[(i + 1) % n];
  let span = (b.h - a.h + 24) % 24;
  if (span <= 0) span = 24;
  const t = clamp(((h - a.h + 24) % 24) / span, 0, 1);
  return { a, b, t };
}
/* Interpolated sky for a given hour; also fills _todC with the colours. */
function todAt(h) {
  const { a, b, t } = todPair(h);
  const L = (k) => lerp(a[k], b[k], t);
  for (const k in _todC) lerpHex(_todC[k], a[k], b[k], t);
  return {
    top: _todC.top, mid: _todC.mid, bot: _todC.bot, sun: _todC.sun, fog: _todC.fog,
    hemiSky: _todC.hemiSky, hemiGround: _todC.hemiGround, dir: _todC.dir,
    hemi: L('hemi'), dirI: L('dirI'), amb: L('amb'), lamp: L('lamp'), exp: L('exp'),
    fogNear: L('fogNear'), fogFar: L('fogFar')
  };
}
/* How busy the street is at hour h: 1 = normal. Drives traffic density and
   how often the ambience fires (a morning rush sounds different from 3 am). */
function hourRush(h) {
  if (h >= 7 && h < 9.6) return 1.4;
  if (h >= 13.4 && h < 16.6) return 1.3;
  if (h >= 18 && h < 21.5) return 1.15;
  if (h >= 21.5 || h < 5.4) return 0.45;
  if (h < 6.8) return 0.7;
  return 1;
}
/* Night extras shared by both paths: lamp bulbs + pools, lit windows, the
   tuk's headlight. lamp 0 = noon, ~1.7 = deep night. */
let lastLampI = 0;
function applyNightExtras(lamp) {
  lastLampI = lamp;
  const night = clamp(lamp / 1.4, 0, 1);
  if (matLampBulb) matLampBulb.color.setHex(lamp > 0.2 ? 0xffd9a0 : 0xbfc4cc);
  if (matWindowEmissive) for (const m of matWindowEmissive) m.emissiveIntensity = 0.25 + 0.95 * night;
  if (lampGlowMat) { lampGlowMat.opacity = clamp(night * 0.85, 0, 0.85); lampGlowMesh.visible = night > 0.06 && Q_LEVELS[qLevel].glow > 0; }
  if (typeof headLight !== 'undefined' && headLight) headLight.intensity = 18 + 34 * night;
  const sun = clamp(1 - night * 1.15, 0, 1);
  dir.position.set(-60 - 40 * (sun - 0.5), 30 + 22 * sun, -110 + 30 * (0.5 - sun));
}
function applyTod() {
  let P;
  if (SET.tod === 'auto') P = todAt(cityClock.h);
  else {
    const S = SKIES[SET.tod] || SKIES.dusk;
    P = {
      top: _todC.top.setHex(S.top), mid: _todC.mid.setHex(S.mid), bot: _todC.bot.setHex(S.bot),
      sun: _todC.sun.setHex(S.sun), fog: _todC.fog.setHex(S.fog),
      hemiSky: _todC.hemiSky.setHex(S.hemiSky), hemiGround: _todC.hemiGround.setHex(S.hemiGround),
      dir: _todC.dir.setHex(S.dir),
      hemi: S.hemi, dirI: S.dirI, amb: S.amb, lamp: S.lamp, exp: S.exp, fogNear: S.fogNear, fogFar: S.fogFar
    };
  }
  skyU.top.value.copy(P.top);
  skyU.mid.value.copy(P.mid);
  skyU.bot.value.copy(P.bot);
  skyU.sun.value.copy(P.sun);
  scene.fog.color.copy(P.fog);
  hemi.color.copy(P.hemiSky);
  hemi.groundColor.copy(P.hemiGround);
  hemi.intensity = P.hemi;
  dir.color.copy(P.dir);
  dir.intensity = P.dirI;
  amb.intensity = P.amb;
  renderer.toneMappingExposure = P.exp;
  if (SET.fog) { scene.fog.near = 25; scene.fog.far = 200; }
  else { scene.fog.near = P.fogNear; scene.fog.far = P.fogFar; }
  applyNightExtras(P.lamp);
}
/* Called every frame: advances the city clock and re-applies the sky about
   once a second (cheap: a dozen colour copies), so the light drifts while
   you drive instead of jumping. */
let todTick = 0;
function updateDayCycle(dt) {
  if (SET.tod !== 'auto') return;
  cityClock.h = (cityClock.h + dt / 60) % 24;   /* 1 game minute per real second */
  todTick += dt;
  if (todTick < 0.9) return;
  todTick = 0;
  applyTod();
}

/* Phase 6 — optional light fog (weather variant): reuses the tod fog colour,
   only pulls the fog planes in. Normal: the tod preset's planes
   (dusk 60–340 m, day 100–500 m, night 80–430 m); foggy: 25–200 m. */
function applyFog() {
  if (SET.fog) { scene.fog.near = 25; scene.fog.far = 200; }
  else {
    const S = SKIES[SET.tod] || SKIES.dusk;
    scene.fog.near = S.fogNear; scene.fog.far = S.fogFar;
  }
}

/* ------------------------------------------------------------------ street data */
const CLS_W = { trunk: 26, primary: 20, secondary: 15, tertiary: 12, residential: 9, service: 7, footway: 3, unclassified: 9 };
/* شارع محب is tagged residential in OSM but is a major street — render it wider.
   Phase 2 — same for شارع شكري القوتلي: OSM says residential, but it is a
   ~16 m boulevard (Ahmed: "you never feel you reach Qawatli"). At w=16 it
   also gets the Phase 3 median band, zebras and double-arm lamps. */
const NAME_W = { 'شارع محب': 16, 'شارع شكري القوتلي (شارع مدرسة التجارة)': 16 };
const LINES = [];        // { pts:[{x,z}], w, name, cls }
const segs = [];
for (const st of STREETS) {
  const w = NAME_W[st.n] || CLS_W[st.c] || 9;
  for (const line of st.p) {
    if (line.length < 2) continue;
    const pts = line.map((p) => ({ x: p[0], z: p[1] }));   // streets.js is already in metres
    LINES.push({ pts, w, name: st.n, cls: st.c });
    for (let i = 0; i < pts.length - 1; i++) {
      /* Phase 5 — li/si let later passes map a street segment back to its
         line and distance along it (intersection crossing points). */
      segs.push({ x1: pts[i].x, z1: pts[i].z, x2: pts[i + 1].x, z2: pts[i + 1].z, w, name: st.n, cls: st.c, li: LINES.length - 1, si: i });
    }
  }
}

const SCELL = 70;
const segGrid = new Map();for (let i = 0; i < segs.length; i++) {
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

/* Phase 5 — marked crossing points per street line: [{d, kind}] sorted by
   distance along the line. Zebra crossings are recorded in the road build
   below; intersection points are added after the road graph is built.
   Peds cross the road only at these points. */
const crossD = LINES.map(() => []);

function segDist(px, pz, s) {
  const dx = s.x2 - s.x1, dz = s.z2 - s.z1;
  const L2 = dx * dx + dz * dz;
  let t = L2 ? ((px - s.x1) * dx + (pz - s.z1) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = s.x1 + t * dx, cz = s.z1 + t * dz;
  return { d: Math.hypot(px - cx, pz - cz), t, cx, cz };
}

/* 2026-12-18 — is there a segment of a DIFFERENT street within rad? Used to
   keep markings and medians out of junction boxes. */
function otherRoadNear(px, pz, li, rad) {
  const n = Math.max(1, Math.ceil(rad / SCELL));
  const cx0 = Math.floor(px / SCELL), cz0 = Math.floor(pz / SCELL);
  for (let cx = cx0 - n; cx <= cx0 + n; cx++) for (let cz = cz0 - n; cz <= cz0 + n; cz++) {
    const a = segGrid.get(cx + ',' + cz);
    if (!a) continue;
    for (const id of a) {
      const s = segs[id];
      if (s.li === li) continue;
      if (segDist(px, pz, s).d < rad) return true;
    }
  }
  return false;
}

/* 2026-12-18 — nearest segment of a DIFFERENT street: {d, edge, w} or null.
   Used for junction patches, zebra placement and marking exclusion. */
function otherRoadInfo(px, pz, li, rad) {
  const n = Math.max(1, Math.ceil(rad / SCELL));
  const cx0 = Math.floor(px / SCELL), cz0 = Math.floor(pz / SCELL);
  let best = null, bestE = Infinity;
  for (let cx = cx0 - n; cx <= cx0 + n; cx++) for (let cz = cz0 - n; cz <= cz0 + n; cz++) {
    const a = segGrid.get(cx + ',' + cz);
    if (!a) continue;
    for (const id of a) {
      const sg = segs[id];
      if (sg.li === li) continue;
      const d = segDist(px, pz, sg).d;
      const e = d - sg.w / 2;
      if (e < bestE) { bestE = e; best = { d, edge: e, w: sg.w, seg: sg }; }
    }
  }
  return best;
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

/* Phase 2 — nearest segment of a NAMED street (the spawn must land on
   Qawatli, not on whatever unnamed lane happens to be closest to the pin).
   namePart is a substring of the street's display name. */
function nearestNamedSeg(namePart, px, pz, radius) {
  const rad = radius || 120;
  const n = Math.max(1, Math.ceil(rad / SCELL));
  const cx0 = Math.floor(px / SCELL), cz0 = Math.floor(pz / SCELL);
  let best = null, bestD = Infinity;
  for (let cx = cx0 - n; cx <= cx0 + n; cx++) for (let cz = cz0 - n; cz <= cz0 + n; cz++) {
    const a = segGrid.get(cx + ',' + cz);
    if (!a) continue;
    for (const id of a) {
      const s = segs[id];
      if (!s.name || s.name.indexOf(namePart) < 0) continue;
      const r = segDist(px, pz, s);
      if (r.d < bestD) { bestD = r.d; best = { seg: s, d: r.d, cx: r.cx, cz: r.cz }; }
    }
  }
  return bestD <= rad ? best : null;
}

/* Phase 3 — destinations layer (destinations.js): nearest listed place to a
   point, within radius. Returns the entry or null. Place names live in that
   file only — never in the street geometry. */
function nearestDestination(px, pz, radius) {
  if (typeof DESTINATIONS === 'undefined') return null;
  const rad = radius || 120;
  let best = null, bestD = rad;
  for (const d of DESTINATIONS) {
    const dd = Math.hypot(d.x - px, d.z - pz);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best;
}

/* Fare category labels (2026-12-17, POI merge): when a dropoff is near a
   listed destination, the passenger names the place WITH its category —
   but only when the name doesn't already carry one («أولاد رجب» →
   «سوبر ماركت أولاد رجب», while «مطعم الاسناوي» / «كافيتريا الزعيم» /
   «مطاعم البغل الكبرى» / «ماركت القدس» stay as they are — no doubled
   «مطعم مطاعم البغل»). The task bar reads game.destName, so it shows
   the same labelled name; the tour keeps plain stop names (setTourTarget
   sets game.destName = stop.name directly, never through here). */
const CAT_LABEL = {
  restaurant: 'مطعم', fast_food: 'مطعم', cafe: 'كافيه', supermarket: 'سوبر ماركت',
  hospital: 'مستشفى', club: 'نادي', mall: 'مول', cinema: 'سينما', pitch: 'ملعب',
  shop: 'محل', dairy: 'ألبان', pharmacy: 'صيدلية', school: 'مدرسة', mosque: 'مسجد',
  church: 'كنيسة', bank: 'بنك', fuel: 'بنزينة'
};
const CAT_WORDS = ['مطعم', 'مطاعم', 'كافيه', 'كافيتريا', 'سوبر ماركت', 'ماركت',
  'مستشفى', 'نادي', 'مول', 'سينما', 'ملعب', 'محل', 'ألبان', 'صيدلية', 'مدرسة',
  'مسجد', 'محطة', 'ميدان', 'برج', 'ستاد', 'كنيسة', 'بنك', 'بنزينة'];
function destLabel(d) {
  if (!d) return '';
  const lab = CAT_LABEL[d.category];
  if (!lab) return d.name;
  for (const w of CAT_WORDS) if (d.name.indexOf(w) !== -1) return d.name;
  return lab + ' ' + d.name;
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

/* ------------------------------------------------------------------ chunked static geometry
   2026-12-19 — performance round. The city used to be a handful of
   city-wide merged meshes: one geometry per material holding every
   building, every kerb, every lamp. That cost two things at once. Nothing
   could be frustum-culled, because the bounding sphere of "all buildings"
   covers the whole map, so every frame submitted ~1.3M triangles no matter
   where the tuk-tuk stood; and each mesh was non-indexed, six vertices per
   quad instead of four.
   addChunked() splits a finished buffer into 260 m cells, one mesh per
   cell, indexed four-vertices-per-quad. Each cell then takes part in the
   renderer's frustum cull, and a per-family distance cut-off drops the
   cells that are already past the fog far plane (430-500 m depending on
   the hour), where they were invisible anyway. Every cut-off sits at or
   beyond that plane, so the core streets are untouched. */
const CHUNK_SIZE = 420;
const CHUNK_MESHES = [];
const FOG_SAFE = 560;          /* > the furthest fog far plane (day 500 m) */
/* Small families stay one merged mesh: they are a couple of draw calls and
   splitting them would only add objects. */
function addMerged(B, mat) {
  const g = toGeom(B);
  const mesh = new THREE.Mesh(g, mat);
  scene.add(mesh);
  return mesh;
}
const CHUNK_PENDING = [];
/* Register a finished buffer for chunking. The split itself runs once, in
   flushChunks() at the end of the build, because a few landmark props are
   added to the palm and trunk buffers long after the lamp section. */
function addChunked(B, mat, maxDist, opts) {
  /* 2026-12-19 (revert) — the cell split shipped a few hours ago shattered
     the facades on screen: each cell's buffer checked out in data (every
     quad still four tight vertices, every triangle short) yet the buildings
     rendered as long slivers with holes. Until that is redone properly the
     city goes back to one merged mesh per material. The rest of the perf
     pass (DPR cap, live quality levels) is untouched. */
  return addMerged(B, mat);
}
function flushChunks() {
  for (let i = 0; i < CHUNK_PENDING.length; i++) buildChunks(CHUNK_PENDING[i]);
  CHUNK_PENDING.length = 0;
}
function buildChunks(job) {
  const B = job.B, mat = job.mat, o = { keep: job.keep };
  const pos = B.pos;
  const quads = pos ? (pos.length / 18) | 0 : 0;
  if (!quads) return;
  const nrm = B.nrm, uv = B.uv, col = B.col;
  const cell = job.cell || CHUNK_SIZE;
  const keys = new Uint32Array(quads);
  const counts = new Map();
  const cellOf = (cx, cz) => ((Math.floor(cx / cell) + 1024) * 4096) + (Math.floor(cz / cell) + 1024);
  for (let q = 0; q < quads; q++) {
    const i = q * 18;
    const k = cellOf((pos[i] + pos[i + 3] + pos[i + 6] + pos[i + 9]) * 0.25,
                     (pos[i + 2] + pos[i + 5] + pos[i + 8] + pos[i + 11]) * 0.25);
    keys[q] = k;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const made = new Map();
  for (const [k, n] of counts) {
    const v = n * 4;
    const g = new THREE.BufferGeometry();
    const P = new Float32Array(v * 3), N = new Float32Array(v * 3), U = new Float32Array(v * 2);
    const C = col ? new Float32Array(v * 3) : null;
    const idx = new Uint32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    made.set(k, { g, P, N, U, C, idx, v: 0, q: 0 });
  }
  for (let q = 0; q < quads; q++) {
    const i = q * 18, u0 = q * 12;
    const m = made.get(keys[q]);
    const b = m.v;
    for (let k = 0; k < 4; k++) {
      const src = i + k * 3, dst = (b + k) * 3;
      m.P[dst] = pos[src]; m.P[dst + 1] = pos[src + 1]; m.P[dst + 2] = pos[src + 2];
      m.N[dst] = nrm[src]; m.N[dst + 1] = nrm[src + 1]; m.N[dst + 2] = nrm[src + 2];
      m.U[(b + k) * 2] = uv[u0 + k * 2]; m.U[(b + k) * 2 + 1] = uv[u0 + k * 2 + 1];
      if (m.C) { m.C[dst] = col[src]; m.C[dst + 1] = col[src + 1]; m.C[dst + 2] = col[src + 2]; }
    }
    const t = m.q * 6;
    m.idx[t] = b; m.idx[t + 1] = b + 1; m.idx[t + 2] = b + 2;
    m.idx[t + 3] = b; m.idx[t + 4] = b + 2; m.idx[t + 5] = b + 3;
    m.v += 4; m.q++;
  }
  for (const [, m] of made) {
    m.g.computeBoundingSphere();
    const mesh = new THREE.Mesh(m.g, mat);
    mesh.userData.maxDist = job.maxDist;
    CHUNK_MESHES.push(mesh);
    if (job.group) job.group.add(mesh); else scene.add(mesh);
  }
  if (!o.keep) { B.pos = null; B.nrm = null; B.uv = null; B.col = null; }
}
/* Distance cull for the chunked city: a few times a second is plenty for
   260 m cells, and every cut-off sits at or past the fog far plane, so a
   chunk that drops out here was already invisible. */
function updateChunkVisibility(px, pz) {
  /* A maxDist of 0 means "follow the fog plane": the far plane plus a
     quarter, which is past the point where the fog has swallowed
     everything the camera can see. Buildings keep a fixed 1.2 km so the
     far skyline silhouette is exactly what it always was. */
  const fogLim = scene.fog ? scene.fog.far * 1.25 : FOG_SAFE;
  for (let i = 0; i < CHUNK_MESHES.length; i++) {
    const m = CHUNK_MESHES[i];
    const bs = m.geometry.boundingSphere;
    if (!bs) continue;
    const dx = bs.center.x - px, dz = bs.center.z - pz;
    const lim = (m.userData.maxDist || fogLim) * chunkDistScale;
    m.visible = (dx * dx + dz * dz) <= (lim + bs.radius) * (lim + bs.radius);
  }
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
const B_asphalt = newBuf(false), B_walk = newBuf(false), B_kerb = newBuf(false), B_dash = newBuf(false), B_median = newBuf(false), B_patch = newBuf(true), B_yellow = newBuf(false);
for (let li = 0; li < LINES.length; li++) {
  const L = LINES[li];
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
    const y = 0.21 + (li % 7) * 0.0012; /* per-line lift: no z-fight where strips cross */
    addQuad(B_asphalt,
      { x: iL[i].x, y, z: iL[i].z }, { x: iL[i + 1].x, y, z: iL[i + 1].z },
      { x: iR[i + 1].x, y, z: iR[i + 1].z }, { x: iR[i].x, y, z: iR[i].z },
      [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], UP, null);

    const wy = SIDEWALK_Y;
    /* 2026-12-18 — the sidewalk and kerb strips used to run straight into
       the crossing street, so every junction showed a red X of pavers over
       the asphalt. Each strip is now trimmed back to where the other
       street's asphalt starts (its own kerb corner), which is what makes
       the corners read as corners. */
    const cl = (px2, pz2, qx2, qz2) => {
      const L2 = Math.hypot(qx2 - px2, qz2 - pz2) || 1;
      const maxT = Math.min(0.45, 9 / L2);
      for (let k = 0; k <= 6; k++) {
        const t = (maxT * k) / 6;
        const o = otherRoadInfo(px2 + (qx2 - px2) * t, pz2 + (qz2 - pz2) * t, li, 30);
        if (!o || o.edge > 0.15) return t;
      }
      return maxT;
    };
    const t0 = cl(a.x, a.z, b.x, b.z), t1 = 1 - cl(b.x, b.z, a.x, a.z);
    const mx2 = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
    if (t1 - t0 > 0.06) {
      const iL0 = mx2(iL[i], iL[i + 1], t0), iL1 = mx2(iL[i], iL[i + 1], t1);
      const iR0 = mx2(iR[i], iR[i + 1], t0), iR1 = mx2(iR[i], iR[i + 1], t1);
      const oL0 = mx2(oL[i], oL[i + 1], t0), oL1 = mx2(oL[i], oL[i + 1], t1);
      const oR0 = mx2(oR[i], oR[i + 1], t0), oR1 = mx2(oR[i], oR[i + 1], t1);
      const uu0 = u0 + (u1 - u0) * t0, uu1 = u0 + (u1 - u0) * t1;
      addQuad(B_walk,
        { x: oL0.x, y: wy, z: oL0.z }, { x: oL1.x, y: wy, z: oL1.z },
        { x: iL1.x, y: wy, z: iL1.z }, { x: iL0.x, y: wy, z: iL0.z },
        [[uu0, 0], [uu1, 0], [uu1, 1], [uu0, 1]], UP, null);
      addQuad(B_walk,
        { x: iR0.x, y: wy, z: iR0.z }, { x: iR1.x, y: wy, z: iR1.z },
        { x: oR1.x, y: wy, z: oR1.z }, { x: oR0.x, y: wy, z: oR0.z },
        [[uu0, 0], [uu1, 0], [uu1, 1], [uu0, 1]], UP, null);
      const nl = { x: (iL0.z - oL0.z), y: 0, z: -(iL0.x - oL0.x) };
      const nr = { x: (oR0.z - iR0.z), y: 0, z: -(oR0.x - iR0.x) };
      addQuad(B_kerb,
        { x: iL0.x, y: 0.21, z: iL0.z }, { x: iL1.x, y: 0.21, z: iL1.z },
        { x: iL1.x, y: wy, z: iL1.z }, { x: iL0.x, y: wy, z: iL0.z },
        [[uu0, 0], [uu1, 0], [uu1, 1], [uu0, 1]], nl, null);
      addQuad(B_kerb,
        { x: iR0.x, y: 0.21, z: iR0.z }, { x: iR1.x, y: 0.21, z: iR1.z },
        { x: iR1.x, y: wy, z: iR1.z }, { x: iR0.x, y: wy, z: iR0.z },
        [[uu0, 0], [uu1, 0], [uu1, 1], [uu0, 1]], nr, null);
    }

    /* 2026-12-18 — markings rebuilt. The old red diamond "median" band read
       as a carpet down the middle of every wide street and ran straight
       through junctions. Now: a painted double-yellow centre line on streets
       12 m and wider, white edge lines along both kerbs, asphalt patches and
       potholes for surface variation, and zebras at the junctions (where
       people actually cross) instead of every 260 m. All of it skips the
       junction box, and every line gets its own 1 mm lift so crossing
       strips cannot z-fight. */
    const dxs = (b.x - a.x) / segLen, dzs = (b.z - a.z) / segLen;
    const nxs = -dzs, nzs = dxs;
    const midJunc = otherRoadNear((a.x + b.x) / 2, (a.z + b.z) / 2, li, hw + 6.5);
    const yy = 0.21 + (li % 7) * 0.0012;
    /* a marking strip between two offsets from the centreline, t0..t1 along it */
    function markQuad(B, t0, t1, off0, off1, y) {
      const p0x = lerp(a.x, b.x, t0), p0z = lerp(a.z, b.z, t0);
      const p1x = lerp(a.x, b.x, t1), p1z = lerp(a.z, b.z, t1);
      addQuad(B,
        { x: p0x + nxs * off0, y, z: p0z + nzs * off0 },
        { x: p1x + nxs * off0, y, z: p1z + nzs * off0 },
        { x: p1x + nxs * off1, y, z: p1z + nzs * off1 },
        { x: p0x + nxs * off1, y, z: p0z + nzs * off1 },
        [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
    }
    if (segLen > 2.5) {
      if (!midJunc) {
        if (L.w >= 12) {
          /* white edge lines 0.45 m inside each kerb */
          for (const sd of [1, -1]) markQuad(B_dash, 0, 1, sd * (hw - 0.55) - 0.075, sd * (hw - 0.55) + 0.075, yy + 0.012);
          /* painted double-yellow centre line */
          markQuad(B_yellow, 0, 1, 0.14, 0.29, yy + 0.012);
          markQuad(B_yellow, 0, 1, -0.29, -0.14, yy + 0.012);
        }
      }
      /* surface variation: patched asphalt + the odd pothole, on every
         street, junction box included (a junction is patched too) */
      const nPat = Math.max(1, Math.round(segLen / 34));
      for (let k = 0; k < nPat; k++) {
        const t0 = (k + 0.15 + hash01(a.x + k * 7.1, a.z - k * 3.3) * 0.5) / nPat;
        const pw = 1.4 + hash01(a.x - k * 2.7, a.z + k * 5.1) * 2.6;
        const t1 = Math.min(1, t0 + pw / segLen);
        const o0 = (hash01(a.x + k * 1.9, a.z + k * 4.7) - 0.5) * (L.w - 1.6);
        const wd = 0.9 + hash01(a.x + k * 6.3, a.z - k * 1.1) * 1.5;
        const dark = hash01(a.x - k * 3.9, a.z - k * 2.3);
        const pc = new THREE.Color(dark < 0.5 ? 0x2f2f36 : 0x4a4a52).multiplyScalar(0.92 + dark * 0.12);
        const y2 = yy + 0.006;
        const p0x = lerp(a.x, b.x, t0), p0z = lerp(a.z, b.z, t0);
        const p1x = lerp(a.x, b.x, t1), p1z = lerp(a.z, b.z, t1);
        addQuad(B_patch,
          { x: p0x + nxs * o0, y: y2, z: p0z + nzs * o0 },
          { x: p1x + nxs * o0, y: y2, z: p1z + nzs * o0 },
          { x: p1x + nxs * (o0 + wd), y: y2, z: p1z + nzs * (o0 + wd) },
          { x: p0x + nxs * (o0 + wd), y: y2, z: p0z + nzs * (o0 + wd) },
          [[0, 0], [1, 0], [1, 1], [0, 1]], UP, pc);
      }
      /* zebras on the approaches to junctions */
      if (L.w >= 11 && segLen > 14) {
        for (const end of [0, 1]) {
          const ex = end ? b.x : a.x, ez = end ? b.z : a.z;
          const oth = otherRoadInfo(ex, ez, li, hw + 14);
          if (!oth || oth.edge > 0.6) continue;
          const zd = oth.w / 2 + 4.2;             /* just outside the junction box */
          const t = end ? 1 - zd / segLen : zd / segLen;
          if (t < 0.05 || t > 0.95) continue;
          if (end === 0) crossD[li].push({ d: run - segLen + zd, kind: 'zebra' });
          else crossD[li].push({ d: run - zd, kind: 'zebra' });
          const tc = t;
          for (const dm of [-1.5, -0.5, 0.5, 1.5]) {
            const tt = tc + dm * 1.05 / segLen;   /* 1.05 m pitch: bars stay separate */
            const hl = hw - 1.3;
            markQuad(B_dash, tt - 0.19 / segLen, tt + 0.19 / segLen, -hl, hl, yy + 0.013);
          }
        }
      }
    }
  }
}

const matAsphalt = new THREE.MeshStandardMaterial({ map: texAsphalt, roughness: 0.78, metalness: 0.02, color: 0xf2f2f8, side: THREE.DoubleSide });
const matWalk = new THREE.MeshStandardMaterial({ map: texWalk, roughness: 0.95, color: 0xffffff, side: THREE.DoubleSide });
/* Phase 3 — the kerb is no longer plain grey: black-and-yellow painted
   blocks (texKerb), the single strongest road-definition device in the
   reference. The texture repeats every 9 m along the kerb. */
const matKerb = new THREE.MeshStandardMaterial({ map: texKerb, roughness: 0.95, side: THREE.DoubleSide });
const matDash = new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.9, side: THREE.DoubleSide });
const matMedian = new THREE.MeshStandardMaterial({ map: texMedian, roughness: 0.9, side: THREE.DoubleSide });
addChunked(B_asphalt, matAsphalt, 0, { cell: 1100 });
addChunked(B_walk, matWalk, 0, { cell: 1100 });
addChunked(B_kerb, matKerb, 0, { cell: 1100 });
addChunked(B_dash, matDash, 0, { cell: 1100 });
if (B_median.pos.length) addChunked(B_median, matMedian, 0, { cell: 1100 });
/* 2026-12-18 — painted centre lines (double yellow), separate buffer so the
   colour does not fight the white edge lines and zebras. */
addChunked(B_yellow, new THREE.MeshStandardMaterial({ color: 0xd8b23a, roughness: 0.9, side: THREE.DoubleSide }), 0, { cell: 1100 });
/* 2026-12-18 — patched asphalt: vertex-coloured, no texture, sits 6 mm above
   the road so it reads as a repair without z-fighting. */
addChunked(B_patch, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide }), 0, { cell: 1100 });

/* ------------------------------------------------------------------ buildings */
/* Phase 8 — wider, less beige: faded terracotta / ochre / teal / dusty rose /
   steel blue / sage next to the old beige + blue / green / whitewash, so
   neighbouring buildings actually read as different colours from the chase
   camera instead of one beige mass. All still muted, sun-faded Egyptian
   street colours — nothing saturated enough to look cartoonish.
   Phase 3 — pushed further toward the Alex palette: cream, sand, pale
   ochre, light brown, off-white, occasional pale pink / red-brown. */
const WALLS_OK = [0xe6d6b8, 0xdcc49a, 0xd8b89a, 0xc9a184, 0xe0d2b8, 0xd2bfa2, 0xcdb9a0, 0xa8917a,
  0xd9a0a0, 0xc98a7a, 0xb0705a, 0xc8a86a, 0x9fb4b8, 0x8fa8a0, 0xe8e4da, 0xa8b8c8, 0x7d9b8a, 0xd8cfc0, 0xb8c4b0, 0xc8d4dc,
  0x7a9a8a, 0x8a7a9a, 0x6a8a9a, 0xd8c86a, 0xa85a5a, 0x9a8a6a,
  0x5a7a8a, 0xc09070, 0x8a9a6a, 0xb08a7a, 0x7a8a9a, 0xd8b878];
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
/* Phase 7 — scratch result: every caller consumes the list synchronously
   (no nested bNear, nothing retains it), so reuse one array instead of
   allocating ~13 arrays per frame from camClear + the collision push. */
const _bNearOut = [];
function bNear(x, z, r) {
  const out = _bNearOut;
  out.length = 0;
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

/* one merged buffer per facade variant (still 6 draw calls total, no per-building meshes) */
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
/* Phase 8 — one textured box, optionally an upper tier of a setback building:
   o.y0 = base height (0 for a ground box), o.top = false for a lower tier
   (no roof props — the upper tier owns the roof), o.street = false for an
   L-wing (its street face is hidden behind the main box, so no balcony or
   awning there), o.totalH = full building height for the collision OBB. */
function addBuilding(cx, cz, w, d, h, ang, hex, collide, vi, faceN, zone, o) {
  const B = B_bld[vi || 0];
  const y0 = (o && o.y0) || 0, top = !o || o.top !== false, street = !o || o.street !== false;
  const props = !o || o.props !== false;   /* roof props + cornice + balconies */
  const front = !o || o.front !== false;   /* awning + projecting shop sign */
  const c = Math.cos(ang), s = Math.sin(ang);
  const P = (lx, lz) => ({ x: cx + lx * c - lz * s, z: cz + lx * s + lz * c });
  const hw = w / 2, hd = d / 2;
  const A = P(-hw, -hd), Bp = P(hw, -hd), C = P(hw, hd), D = P(-hw, hd);
  const col = _c.setHex(hex).multiplyScalar(rand(0.8, 1.12)).clone();
  const y1 = y0 + h;
  const V = (p, y) => ({ x: p.x, y, z: p.z });
  const n1 = { x: -s, y: 0, z: c }, n2 = { x: c, y: 0, z: s };
  /* Phase 8 — split faces: the ground-floor shop band is a fixed 3 m tall
     (was 16% of the building height, so 1 m on a house and 4 m on a tower)
     and its signs repeat every ~7 m (was every 3.4 m like the windows, so
     16 tiny signs per face). The window band above it keeps the old repeat.
     Upper tiers have no shop band (plain window UVs). Factory sheds get a
     plain-plaster ground band instead of shops. */
  const shopH = (y0 === 0) ? Math.min(3.0, h * 0.45) : 0;
  const hasShop = shopH > 0 && zone !== 'fact';
  /* one side face (pA->pB, length L, outward normal nrm). split=true splits
     it into a fixed 3 m shop band + a window band; split=false keeps the old
     single quad (shop strip at 16% of the height). Only the +-z faces
     (street-facing + back) are split — the side faces keep the old mapping,
     which halves the extra triangles vs splitting all four. */
  function sideFace(pA, pB, L, nrm, split) {
    const u = Math.max(1, Math.round(L / 3.4)), sU = Math.max(1, Math.round(L / 7));
    if (split && shopH > 0) {
      addQuad(B, V(pA, y0), V(pB, y0), V(pB, y0 + shopH), V(pA, y0 + shopH),
        hasShop ? [[0, 0], [sU, 0], [sU, 0.16], [0, 0.16]] : UV_PLAIN, nrm, col);
      addQuad(B, V(pA, y0 + shopH), V(pB, y0 + shopH), V(pB, y1), V(pA, y1),
        [[0, 0.16], [u, 0.16], [u, 1], [0, 1]], nrm, col);
    } else if (shopH > 0) {
      addQuad(B, V(pA, y0), V(pB, y0), V(pB, y1), V(pA, y1),
        [[0, 0], [u, 0], [u, 1], [0, 1]], nrm, col);
    } else {
      addQuad(B, V(pA, y0), V(pB, y0), V(pB, y1), V(pA, y1),
        [[0, 0.16], [u, 0.16], [u, 1], [0, 1]], nrm, col);
    }
  }
  sideFace(A, Bp, w, { x: -n1.x, y: 0, z: -n1.z }, true);
  sideFace(Bp, C, d, n2, false);
  sideFace(C, D, w, n1, true);
  sideFace(D, A, d, { x: -n2.x, y: 0, z: -n2.z }, false);
  addQuad(B, V(A, y1), V(Bp, y1), V(C, y1), V(D, y1), [[0.9, 0.9], [0.99, 0.9], [0.99, 0.99], [0.9, 0.99]], UP, col.clone().multiplyScalar(0.8));
  /* roof: a cornice slab (slightly overhanging roof edge, very Egyptian)
     on a few buildings, then roof props on top of it when present. */
  let roofY = y1;
  if (props && top && hash01(cx + 5.9, cz - 3.3) < 0.15) {
    addBox(B, cx, cz, w + 0.4, 0.35, d + 0.4, ang, y1, col.clone().multiplyScalar(0.92));
    roofY = y1 + 0.35;
  }
  /* roof props (seeded): water tank / AC unit / satellite dish, sometimes two.
     Phase 3 — tanks are more common and bigger (Alex: tanks silhouetted
     against the sky are part of the skyline), AC second. */
  const r1 = hash01(cx + 3.1, cz - 7.7);
  if (props && top && r1 < 0.72) {
    const tx = cx + (hash01(cx, cz + 1.3) - 0.5) * w * 0.4, tz = cz + (hash01(cx + 9.2, cz) - 0.5) * d * 0.4;
    if (r1 < 0.4) addBox(B, tx, tz, 1.7, 1.7, 1.7, ang, roofY, new THREE.Color(0x2e3338));
    else if (r1 < 0.52) addBox(B, tx, tz, 1.0, 0.6, 0.8, ang, roofY, new THREE.Color(0xb9bcbe));
    else { addBox(B, tx, tz, 0.12, 1.0, 0.12, ang, roofY, new THREE.Color(0x555555)); addBox(B, tx, tz, 0.9, 0.12, 0.9, ang + 0.6, roofY + 0.9, new THREE.Color(0xd8d8d8)); }
    if (r1 > 0.55) {
      const tx2 = cx + (hash01(cx - 2.4, cz + 8.8) - 0.5) * w * 0.4, tz2 = cz + (hash01(cx + 7.7, cz - 4.1) - 0.5) * d * 0.4;
      if (r1 < 0.62) addBox(B, tx2, tz2, 1.0, 0.6, 0.8, ang, roofY, new THREE.Color(0xb9bcbe));
      else { addBox(B, tx2, tz2, 0.12, 1.0, 0.12, ang, roofY, new THREE.Color(0x555555)); addBox(B, tx2, tz2, 0.9, 0.12, 0.9, ang + 0.6, roofY + 0.9, new THREE.Color(0xd8d8d8)); }
    }
  }
  /* Phase 8 — balconies on the STREET-facing facade. The old code picked the
     face from the local +x normal but offset along local z, so balconies
     landed on a side face (and on diagonal streets, on the back). Buildings
     now sit square to the road (local z = road normal), so the street face
     is the +-z face whose outward normal (-s, c) points at faceN. One slab
     per building at most (a railing + stacked balconies cost ~40 tris each
     and blew the triangle budget); the slab alone reads as a balcony from
     the chase camera. */
  const r2 = hash01(cx - 5.5, cz + 2.2);
  const zn = { x: -s, z: c };
  const fz = faceN ? ((zn.x * faceN.x + zn.z * faceN.z) >= 0 ? 1 : -1) : (r2 < 0.2 ? -1 : 1);
  if (props && street && h > 8) {
    const floors = Math.floor(h / 3.1);
    for (let k = 1; k < floors; k++) {
      if (hash01(cx + k * 3.7, cz - k * 1.9) > 0.45) continue;
      const bc = P(0, fz * (hd + 0.45));
      addBox(B, bc.x, bc.z, Math.min(w * 0.7, 4), 0.22, 0.9, ang, y0 + k * 3.1, _c.setHex(hex).multiplyScalar(0.9).clone());
      break;
    }
  }
  /* shop awning over the ground-floor shops, on the street face.
     Phase 3 — awnings are more common on the commercial spine (55% there)
     and come in varied colours instead of one red. */
  if (front && street && y0 === 0 && r2 > (zone === 'comm' ? 0.35 : 0.62)) {
    const ac = P(0, fz * (hd + 0.5));
    addBox(B, ac.x, ac.z, w * 0.8, 0.16, 1.0, ang, 3.05, new THREE.Color(pick([0x7a3f3a, 0x2f5f4a, 0x3c4f7a, 0xd8a020, 0xc85a7a])));
  }
  /* Phase 3 — projecting sign: a thin bright blade sticking out of the
     street face above the shops (Alex's hanging shop banners — the device
     that breaks one long box into individual premises). Commercial
     buildings only, one per building at most. */
  if (front && street && y0 === 0 && zone === 'comm' && hash01(cx + 17.3, cz - 11.9) < 0.5) {
    const sc = P(0, fz * (hd + 0.55));
    addBox(B, sc.x, sc.z, 0.14, 0.85, 1.15, ang, 3.5, new THREE.Color(pick([0xb03a2e, 0x1e7a4c, 0xc85a7a, 0xd8a020, 0x2f5f4a])));
  }
  /* Phase 4 — factory sheds: a raised monitor roof + a brick chimney on
     some textile-belt buildings (main buildings only, not the rooftop
     add-ons). */
  if (zone === 'fact' && collide !== false) {
    const r3 = hash01(cx + 6.3, cz - 1.9);
    if (r3 < 0.5) addBox(B, cx, cz, w * 0.45, 1.1, d * 0.85, ang, y1, new THREE.Color(0x6f6a62));
    if (r3 > 0.65) {
      const chH = rand(9, 15);
      const chx = cx + (hash01(cx + 4.4, cz) - 0.5) * w * 0.5, chz = cz + (hash01(cx, cz - 6.6) - 0.5) * d * 0.5;
      addBox(B, chx, chz, 1.3, chH, 1.3, ang, y1, new THREE.Color(0x7a4a38));
      addBox(B, chx, chz, 1.7, 0.4, 1.7, ang, y1 + chH, new THREE.Color(0x5d3a2c));
    }
  }
  if (collide !== false) {
    const ob = { x: cx, z: cz, hw, hd, cos: c, sin: s, h: (o && o.totalH) || y1 };
    obbs.push(ob); bAdd(ob);
  }
}

const placed = [];
let wingN = 0, setbackN = 0; /* Phase 8 counters (dev hook only) */
/* Phase 8 — discrete floor counts per district (3.1 m/floor), so neighbours
   read as 2 floors vs 3 vs 5 vs 8 instead of a smooth 6.5–26 m wash. */
function floorsFor(zone, hr, hr2) {
  /* 2026-12-18 — pulled down a storey or two: Mahalla's spine is 3-6 floors
     with the odd 7-storey block, not a wall of towers. */
  if (zone === 'comm') return hr < 0.25 ? 3 : hr < 0.65 ? 4 + (hr2 < 0.5 ? 0 : 1) : 5 + Math.floor(hr2 * 2);
  if (zone === 'res') return hr < 0.6 ? 2 : 3;
  return hr < 0.30 ? 2 : hr < 0.55 ? 3 : hr < 0.8 ? 4 : 5 + Math.floor(hr2 * 2);
}
/* Phase 8 — height contrast: if the nearest already-placed neighbour is
   within one floor of this height, shift by a floor (either way, staying
   inside the district's band), so no two adjacent buildings match. */
function contrastHeight(cx, cz, h, zone) {
  if (zone === 'fact') return h;
  const hi = zone === 'comm' ? 27.9 : zone === 'res' ? 9.3 : 24.8;
  let best = null, bestD = Infinity;
  for (const o of bNear(cx, cz, 32)) {
    const d = Math.hypot(o.x - cx, o.z - cz);
    if (d < bestD) { bestD = d; best = o; }
  }
  if (best && Math.abs(best.h - h) < 3.0) {
    const up = hash01(cx + 3.3, cz - 9.1) < 0.5;
    const h2 = up ? h + 3.1 : h - 3.1, h3 = up ? h - 3.1 : h + 3.1;
    if (h2 >= 6.2 && h2 <= hi) return h2;
    if (h3 >= 6.2 && h3 <= hi) return h3;
  }
  return h;
}
function spotFree(cx, cz, w, d) {
  for (const o of bNear(cx, cz, 26)) {
    if (Math.hypot(o.x - cx, o.z - cz) < (Math.max(o.hw, o.hd) + Math.max(w, d)) * 0.6) return false;
  }
  return true;
}
/* Phase 8 — compose one house from 1–3 boxes instead of a single box:
   - setback: tall buildings (h >= 12) get a smaller upper tier (78% footprint)
     on top of the ground tier, so the skyline steps instead of slabbing;
   - L-wing: a smaller second box attached to the back side, offset along the
     street, so the footprint reads L-shaped from above and from the street.
   The wing is decided BEFORE the main box goes into the grid (it overlaps
   the main box by design, so it must not be rejected by its own building).
   Real OSM footprints (noWing) keep their true shape, no wing added. */
function buildHouse(cx, cz, w, d, h, ang, faceN, zone, vi, hex, noWing, extra) {
  let wing = null;
  const rW = hash01(cx - 13.7, cz + 6.1);
  if (!noWing && rW < 0.25 && w >= 9 && d >= 9) {
    const w2 = w * rand(0.45, 0.65), d2 = d * rand(0.45, 0.65);
    const c = Math.cos(ang), s = Math.sin(ang);
    const zn = { x: -s, z: c };
    const toward = faceN ? ((zn.x * faceN.x + zn.z * faceN.z) >= 0 ? 1 : -1) : 1;
    const ox = (hash01(cx - 8.8, cz + 5.5) - 0.5) * w * 0.5;
    const oz = -toward * (d * 0.12 + d2 * 0.25);
    const wx = cx + ox * c - oz * s, wz = cz + ox * s + oz * c;
    const nr2 = nearestRoad(wx, wz, 60);
    if (spotFree(wx, wz, w2, d2) && (!nr2 || nr2.edge >= Math.max(w2, d2) / 2 + 0.5)) {
      wing = { x: wx, z: wz, w: w2, d: d2, h: Math.max(6.2, h + (hash01(cx + 4.1, cz - 3.3) < 0.5 ? -3.1 : 0)) };
    }
  }
  const rS = hash01(cx + 21.3, cz - 8.8);
  /* Phase 3 — setbacks are more common on the commercial spine (55% of
     tall buildings), and the upper tier is now OFFSET along the street
     (±1.2 m) instead of centred, so the silhouette steps in plan as well
     as in height (Alex: facades stepping slightly in and out). */
  if (h >= 12 && rS < (zone === 'comm' ? 0.55 : 0.40)) {
    setbackN++;
    const h1 = Math.max(6.2, Math.floor(h * 0.55 / 3.1) * 3.1);
    const h2 = Math.max(3.1, h - h1);
    addBuilding(cx, cz, w, d, h1, ang, hex, true, vi, faceN, zone, Object.assign({ top: false, totalH: h }, extra || {}));
    const ox = (hash01(cx + 4.7, cz - 2.2) - 0.5) * 2.4;
    const _c = Math.cos(ang), _s = Math.sin(ang);
    addBuilding(cx + ox * _c, cz + ox * _s, w * 0.78, d * 0.78, h2, ang, hex, false, vi, faceN, zone, Object.assign({ y0: h1 }, extra || {}));
  } else {
    addBuilding(cx, cz, w, d, h, ang, hex, true, vi, faceN, zone, extra || {});
  }
  if (wing) { wingN++; addBuilding(wing.x, wing.z, wing.w, wing.d, wing.h, ang, hex, true, vi, faceN, zone, Object.assign({ street: false }, extra || {})); }
}
/* POI merge — commercial-spine facade pick: about half the shops keep the
   old awning/shutter variants, the rest get a category shopfront
   (restaurant / cafe / supermarket / hospital) by hash, so a street reads
   as mixed premises by colour and shape, never by letters. Indices 6–9
   are the category variants in FACADE_VARIANTS. */
function commVariant(x, z, zr) {
  const cr = hash01(x + 7.7, z - 3.3);
  if (cr < 0.16) return 6;   /* restaurant: red/orange band + red awning */
  if (cr < 0.32) return 7;   /* cafe: green/brown band + green awning */
  if (cr < 0.46) return 8;   /* supermarket: blue/white wide front */
  if (cr < 0.54) return 9;   /* hospital/clinic: white band + green cross */
  return zr < 0.4 ? 1 : zr < 0.7 ? 3 : 5;
}
function placeBuilding(cx, cz, w, d, h, ang, faceN, zone) {
  if (!spotFree(cx, cz, w, d)) return false;
  /* one centre road check (half the footprint + margin) instead of 4 corner
     checks — the old 4-call version cost ~4.4 s on the 458 km network. */
  const nr = nearestRoad(cx, cz, 60);
  if (nr && nr.edge < Math.max(w, d) / 2 + 0.5) return false;
  /* Phase 8 — height contrast runs HERE, not in the street loop: it scans
     nearby buildings, so running it for every street attempt (~36k) tripled
     load time; placements are only ~11k. */
  h = contrastHeight(cx, cz, h, zone);
  /* Phase 4 — district variety: facade variant + palette follow the zone
     (commercial = shop-heavy awnings/shutters, factory = plain, residential
     = plain whitewash). Phase 8: 6 variants now, spread across the zones. */
  const zr = hash01(cx + 1.1, cz + 2.2);
  let vi;
  if (zone === 'comm') vi = commVariant(cx, cz, zr);
  else if (zone === 'fact') vi = zr < 0.5 ? 0 : 2;
  else if (zone === 'res') vi = zr < 0.5 ? 0 : 4;
  else vi = Math.floor(hash01(cx, cz) * FACADE_VARIANTS.length) % FACADE_VARIANTS.length;
  const cols = ZONE_COLS[zone] || WALLS_OK;
  buildHouse(cx, cz, w, d, h, ang, faceN, zone, vi, pick(cols), false);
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
  { x: -1488.7, z: 2398.7, hw: 22, hd: 10, ang: 0 },   // محطة منشية البكري
  { x: 298, z: -551, hw: 33, hd: 21, ang: 0 },        // Alban/Dedosya complex (pin fix 2026-12-17): whole block E of Qawatli, Adel El-Refaey (S) to Omar Ibn El-Khattab (N); south face Locals/Dedosya/MR.X/Alban, north face C Square/Dota — replaces the old single-building rect
  { x: 489, z: -345, hw: 15, hd: 12, ang: 0 },         // مطعم الاسناوي (Task 4)
  { x: -17.5, z: 1572.5, hw: 16, hd: 13, ang: 0 },     // سوبر ماركت فتح الله (Task 4)
  /* POI merge (2026-12-17): the 5 newly located places, models 14–18 below.
     Baghl / Ragab / Quds centres are shifted off their pins so the model
     clears the road (same precedent as Esnawy/Fathallah): the Baghl pin
     sits 2.1 m from شارع الجيش's edge and the Ragab pin 1.2 m from
     شارع 23 يوليو's edge; the Quds pin IS the junction, so its model sits
     on the NE corner. Destination pins themselves are unchanged. Clear
     rects are generous (model half-extent + ~6 m) like the old landmarks:
     a rotated procedural box can otherwise poke a corner into the model
     from a centre just outside a tight rect (caught headless at Ragab). */
  { x: 682, z: -749.2, hw: 12, hd: 14, ang: 0 },       // مطاعم البغل الكبرى (model 11.5 m W of pin)
  { x: 62.4, z: 707.3, hw: 12, hd: 10, ang: 0 },       // كافيتريا الزعيم
  { x: 854, z: -712.0, hw: 12, hd: 14, ang: 0 },       // أولاد رجب (model ~13 m E of pin)
  { x: -510, z: 2050, hw: 12, hd: 10, ang: 0 },        // ماركت القدس (model on the NE corner of the junction)
  { x: 733.9, z: -469.1, hw: 30, hd: 22, ang: 0 },     // مستشفى المحلة الكبرى العام (hw covers the east wing)
  { x: 300, z: -618, hw: 14, hd: 12, ang: 0 }         // كنتاكي (pin fix 2026-12-17): Dabas street block NE of the complex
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

/* Phase 4 — district variety (cheap, keyed off map zones, no new geometry
   systems): the commercial spine around Moheb / Shoukry El-Qawatli reads
   taller with shop-heavy facades; the textile belt by the stadium / clock
   tower reads low with factory sheds + chimneys; the residential south
   reads as low 2-storey whitewash houses. Everything else stays generic. */
function zoneAt(x, z) {
  if (x > 120 && x < 850 && z > 850 && z < 1750) return 'fact';   // stadium / clock-tower textile belt
  if ((x > -200 && x < 500 && z > -1450 && z < -250) ||           // Moheb / Qawatli spine
      (x > -150 && x < 400 && z > -150 && z < 450)) return 'comm'; // centre / Talaat Harb
  if (z > 1500) return 'res';                                     // southern residential
  return 'gen';
}
const ZONE_COLS = {
  comm: [0xe6d6b8, 0xdcc49a, 0xd8b89a, 0xc9a184, 0xe0d2b8, 0xd9a0a0, 0xc98a7a, 0xb0705a, 0xc8a86a, 0x9fb4b8, 0x8fa8a0, 0xc8b090, 0xa8b8c8, 0xd8c86a],
  fact: [0x9a8f80, 0x8a7a6a, 0x7a7a72, 0x8a5a44, 0xa89a88, 0x6f6a62],
  res: [0xe8e4da, 0xdcd4c2, 0xe0d2b8, 0xd2c4ae, 0xcdb9a0, 0xefe8da, 0xd8c86a, 0x8a9a6a, 0xc09070],
  gen: WALLS_OK
};

/* Phase 8 — real OSM footprints (footprints.js, built from
   tools/overpass-buildings-core.json): placed BEFORE the procedural loop
   below, so the procedural overlap check keeps procedural boxes off them.
   Only 11 footprints — OSM building coverage in El Mahalla is very sparse —
   but they sit on their true rectangles at their true angles. No L-wing
   (that would distort the real shape); heights by district, capped by
   footprint size so a 4 m shed doesn't become a tower. */
let fpPlaced = 0;
if (typeof FOOTPRINTS !== 'undefined') {
  for (const f of FOOTPRINTS) {
    if (inClearRect(f.x, f.z)) continue;
    /* Real footprints are trusted over the road widths: this cluster fronts
       two narrow lanes (شارع على الدين / شارع القليني) whose OSM centrelines
       run ~2 m from the building centres, so the procedural margin
       (half-footprint + 0.5 m) rejects all 11. Skip only a footprint whose
       centre is deep inside a road (edge < -3.5 m); the rest sit on their
       true rectangles, even if they pinch the lane a little — the tuk-tuk
       still fits past on the other side. */
    const nr = nearestRoad(f.x, f.z, 60);
    if (nr && nr.edge < -3.5) continue;
    const zone = zoneAt(f.x, f.z);
    const hr = hash01(f.x + 11.7, f.z - 4.4);
    let h = zone === 'fact' ? rand(5, 8.5) : 3.1 * floorsFor(zone, hr, hash01(f.x - 6.6, f.z + 9.9));
    h = Math.min(h, Math.max(6.2, Math.min(f.w, f.d) * 1.8));
    const zr = hash01(f.x + 1.1, f.z + 2.2);
    let vi;
    if (zone === 'comm') vi = commVariant(f.x, f.z, zr);
    else if (zone === 'fact') vi = zr < 0.5 ? 0 : 2;
    else if (zone === 'res') vi = zr < 0.5 ? 0 : 4;
    else vi = Math.floor(hash01(f.x, f.z) * FACADE_VARIANTS.length) % FACADE_VARIANTS.length;
    const faceN = nr ? { x: nr.cx - f.x, z: nr.cz - f.z } : null;
    if (faceN) { const fl = Math.hypot(faceN.x, faceN.z) || 1; faceN.x /= fl; faceN.z /= fl; }
    buildHouse(f.x, f.z, f.w, f.d, h, f.ang, faceN, zone, vi, pick(ZONE_COLS[zone] || WALLS_OK), true);
    placed.push(1);
    fpPlaced++;
  }
}

/* ------------------------------------------------------------------ city blocks (2026-12-18 rebuild)
   The old pass dropped detached boxes along every street (80% chance per
   20 m, random 9-17 m widths, spotFree gaps of 2-5 m), so from the air the
   city read as villas floating in dirt lots and from the road you drove
   past holes. Now every street inside the core gets a CONTINUOUS street
   wall: the segment is divided into whole buildings that abut each other at
   a fixed setback from the kerb, the wall stops at junctions (the crossing
   road's asphalt is there) and resumes after it, and heights still follow
   the district. Outside the core the old sparse placement stays, so the
   far villages and fields do not cost anything. */
const CORE = { x0: -700, x1: 900, z0: -1100, z1: 800 };
function inCore(x, z) { return x > CORE.x0 && x < CORE.x1 && z > CORE.z0 && z < CORE.z1; }
/* Precise footprint test against the placed OBBs (separating axis, both
   boxes' axes) — spotFree's circle test rejected whole rows it did not need
   to, which is what left the gaps. */
function obbHit(cx, cz, w, d, ang, pad) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const hw = w / 2 + pad, hd = d / 2 + pad;
  for (const o of bNear(cx, cz, Math.max(w, d) + 10)) {
    const dx = o.x - cx, dz = o.z - cz;
    const reach = Math.hypot(o.hw, o.hd) + Math.hypot(hw, hd);
    if (dx * dx + dz * dz > reach * reach) continue;
    let sep = false;
    for (const ax of [[c, s], [-s, c], [o.cos, o.sin], [-o.sin, o.cos]]) {
      const pA = Math.abs(ax[0] * c + ax[1] * s) * hw + Math.abs(ax[0] * -s + ax[1] * c) * hd;
      const pB = Math.abs(ax[0] * o.cos + ax[1] * o.sin) * o.hw + Math.abs(ax[0] * -o.sin + ax[1] * o.cos) * o.hd;
      if (Math.abs(dx * ax[0] + dz * ax[1]) > pA + pB) { sep = true; break; }
    }
    if (!sep) return true;
  }
  return false;
}
function roadFreeAt(x, z, margin) {
  const nr = nearestRoad(x, z, 60);
  return !nr || nr.edge > margin;
}
/* 2026-12-18 — every facade the street wall builds is recorded here, so the
   shop-sign pass further down can hang a sign on it. The wall pass is the
   only place that knows a building's facade plane and which way it faces. */
const wallFacades = [];
let wallN = 0, wallSkip = 0, backN = 0; const wRej = { road: 0, clear: 0, obb: 0, core: 0, wide: 0, slots: 0 };
for (const L of LINES) {
  if (L.cls === 'footway') continue;
  const half = L.w / 2;
  const setBack = half + 3.2 + 0.45; /* kerb outer edge + a step, then the facade */
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 5) continue;
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    for (const side of [1, -1]) {
      /* Building width follows the district: shopfronts on the spine are
         narrow (5-9 m), houses in the residential south wider (7-12 m). */
      const tgt = L.w >= 15 ? rand(6, 10) : rand(7, 12);
      const n = Math.max(1, Math.round(segLen / tgt));
      const bw = segLen / n - 0.18; /* 18 cm party-wall joint: neighbours touch, never overlap */
      if (bw > 26) { wRej.wide++; continue; } /* a stray 200 m segment would make a shed */
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
        wRej.slots++;
        if (!inCore(px, pz)) { wRej.core++; continue; }
        const zone = zoneAt(px, pz);
        const depth = zone === 'fact' ? rand(14, 22) : L.w >= 15 ? rand(11, 16) : rand(9, 14);
        const cx = px + nx * side * (setBack + depth / 2);
        const cz = pz + nz * side * (setBack + depth / 2);
        /* front face clear of any other road's asphalt (junctions land here) */
        const fx = px + nx * side * setBack, fz = pz + nz * side * setBack;
        /* front face AND back face must be clear of any other road's asphalt:
           the back face is what used to poke into the alley behind the row */
        const bkx = px + nx * side * (setBack + depth), bkz = pz + nz * side * (setBack + depth);
        if (!roadFreeAt(fx, fz, 0.3) || !roadFreeAt(bkx, bkz, 0.3)) { wallSkip++; wRej.road++; continue; }
        if (inClearRect(cx, cz)) { wallSkip++; wRej.clear++; continue; }
        if (obbHit(cx, cz, bw, depth, ang, 0.02)) { wallSkip++; wRej.obb++; continue; }
        const hr = hash01(cx + 11.7, cz - 4.4);
        let h = zone === 'fact' ? rand(5, 8.5) : 3.1 * floorsFor(zone, hr, hash01(cx - 6.6, cz + 9.9));
        h = contrastHeight(cx, cz, h, zone);
        const zr = hash01(cx + 1.1, cz + 2.2);
        let vi;
        if (zone === 'comm') vi = commVariant(cx, cz, zr);
        else if (zone === 'fact') vi = zr < 0.5 ? 0 : 2;
        else if (zone === 'res') vi = zr < 0.5 ? 0 : 4;
        else vi = Math.floor(hash01(cx, cz) * FACADE_VARIANTS.length) % FACADE_VARIANTS.length;
        /* Every wall building keeps its shopfront (awning + projecting sign):
           that is the device that reads as a Mahalla street. Roof props and
           balconies stay on ~45% so the triangle budget holds on a phone. */
        const props = hash01(cx + 5.2, cz - 8.4) < 0.45;
        buildHouse(cx, cz, bw, depth, h, ang, { x: -nx * side, z: -nz * side }, zone, vi,
          pick(ZONE_COLS[zone] || WALLS_OK), false, { props, front: true });
        placed.push(1);
        wallN++;
        if (wallFacades.length < 6000) wallFacades.push({ x: fx, z: fz, ang, nx: -nx * side, nz: -nz * side, w: bw, h, zone });
        /* 2026-12-18 — block interior: one plain back building behind the
           street wall, so a block reads as built-up from above instead of a
           dirt lot behind a row of facades. Cheap box (no props, no
           shopfront, 2-4 floors), skipped wherever it would touch another
           road, a landmark or an existing building. */
        const bd = rand(8, 13);
        const bx = px + nx * side * (setBack + depth + 1.6 + bd / 2);
        const bz = pz + nz * side * (setBack + depth + 1.6 + bd / 2);
        const bfx = px + nx * side * (setBack + depth + 1.6), bfz = pz + nz * side * (setBack + depth + 1.6);
        const bkx2 = px + nx * side * (setBack + depth + 1.6 + bd), bkz2 = pz + nz * side * (setBack + depth + 1.6 + bd);
        if (!inClearRect(bx, bz) && roadFreeAt(bfx, bfz, 0.3) && roadFreeAt(bkx2, bkz2, 0.3) && !obbHit(bx, bz, bw * 0.94, bd, ang, 0.05)) {
          const bh = 3.1 * (2 + Math.floor(hash01(bx + 3.3, bz - 6.7) * 3));
          addBuilding(bx, bz, bw * 0.94, bd, bh, ang, pick(ZONE_COLS[zone] || WALLS_OK), true, vi,
            { x: -nx * side, z: -nz * side }, zone, { props: false, front: false });
          backN++;
        }
      }
    }
  }
}
/* Outskirts: the old sparse pass, unchanged, only where the core wall does
   not run — cheap plain boxes, no street detail, 55% of the old density. */
for (const L of LINES) {
  if (L.cls === 'footway') continue;
  const half = L.w / 2;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 6) continue;
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    const step = 22;
    const n = Math.max(1, Math.floor(segLen / step));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      if (inCore(px, pz)) continue;
      for (const side of [1, -1]) {
        if (Math.random() < 0.35) continue;
        const d = rand(9, 15), w = rand(9, 17);
        const off = half + 3.2 + d / 2 + 0.4;
        const cx = px + nx * side * off, cz = pz + nz * side * off;
        if (inClearRect(cx, cz)) continue;
        const zone = zoneAt(cx, cz);
        const hr = hash01(cx + 11.7, cz - 4.4);
        let h = zone === 'fact' ? rand(5, 8.5) : 3.1 * floorsFor(zone, hr, hash01(cx - 6.6, cz + 9.9));
        placeBuilding(cx, cz, w, d, h, ang, { x: -nx * side, z: -nz * side }, zone);
      }
    }
  }
}

let matWindowEmissive = FACADE_VARIANTS.map((p, i) => new THREE.MeshStandardMaterial({
  map: texFacades[i], emissiveMap: texEmissives[i], emissive: new THREE.Color(0xffc98a),
  emissiveIntensity: 1.1, vertexColors: true, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide
}));
for (let i = 0; i < B_bld.length; i++) addChunked(B_bld[i], matWindowEmissive[i], 0, { cell: 700 });

/* ------------------------------------------------------------------ lamps, palms, kiosks */
const B_pole = newBuf(false), B_bulb = newBuf(false), B_trunk = newBuf(false), B_leaf = newBuf(false);
let matLampBulb = null;
/* 2026-12-19 — lamp heads collected for the night light pools. */
const lampPts = [];
let lampGlowMesh = null, lampGlowMat = null;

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

/* Phase 3 — ornate double-arm lamps on main streets (Alex): a horizontal
   crossarm from the pole top toward the road + a second lamp head over the
   road, so the lamp reads as a double arm instead of a bare pole. Same
   merged buffers, +4 quads per main-street lamp. (dx, dz) points from the
   pole toward the road. */
function addLampArm(x, z, h, dx, dz) {
  const ex = x + dx * 1.15, ez = z + dz * 1.15;
  const px = -dz, pz = dx, t = 0.05;
  addQuad(B_pole, { x: x - px * t, y: h - 0.04, z: z - pz * t }, { x: ex - px * t, y: h - 0.04, z: ez - pz * t },
    { x: ex + px * t, y: h - 0.04, z: ez + pz * t }, { x: x + px * t, y: h - 0.04, z: z + pz * t },
    [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
  addQuad(B_pole, { x: x - px * t, y: h - 0.12, z: z - pz * t }, { x: ex - px * t, y: h - 0.12, z: ez - pz * t },
    { x: ex - px * t, y: h + 0.02, z: ez - pz * t }, { x: x - px * t, y: h + 0.02, z: z - pz * t },
    [[0, 0], [1, 0], [1, 1], [0, 1]], { x: -pz, y: 0, z: px }, null);
  const s = 0.3;
  addQuad(B_bulb, { x: ex - s, y: h - 0.1, z: ez - s }, { x: ex + s, y: h - 0.1, z: ez - s },
    { x: ex + s, y: h + 0.15, z: ez - s }, { x: ex - s, y: h + 0.15, z: ez - s },
    [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: -1 }, null);
  addQuad(B_bulb, { x: ex - s, y: h + 0.15, z: ez - s }, { x: ex + s, y: h + 0.15, z: ez - s },
    { x: ex + s, y: h + 0.15, z: ez + s }, { x: ex - s, y: h + 0.15, z: ez + s },
    [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
}

function addPalm(x, z) {
  const h = rand(4.5, 7), r = 0.22;
  addQuad(B_trunk, { x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: h, z: z - r }, { x: x - r, y: h, z: z - r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: -1 }, null);
  addQuad(B_trunk, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }, { x: x - r, y: h, z: z + r }, { x: x + r, y: h, z: z + r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: 1 }, null);
  const R = rand(2.1, 2.9);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand(-0.2, 0.2);
    const ex = x + Math.cos(a) * R, ez = z + Math.sin(a) * R;
    /* Phase 4 fix — the old third vertex was `ex * 0.98 + 0.2`: ex is an
       ABSOLUTE world x, so far from the origin the leaf quad stretched
       tens of metres and read as giant green slabs across the road
       (visible on the ring road). The tip is now offset sideways by a
       small local amount instead. */
    addQuad(B_leaf, { x: x, y: h + 0.5, z: z }, { x: ex, y: h - 0.55, z: ez }, { x: ex - Math.sin(a) * 0.35, y: h - 0.95, z: ez + Math.cos(a) * 0.35 }, { x: x, y: h + 0.1, z: z }, [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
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
      const lx = px + nx * side * off, lz = pz + nz * side * off;
      const lh = rand(4.6, 5.6);
      addPole(lx, lz, lh);
      /* 2026-12-19 — remember the main-street lamp heads for the night
         light pools (applyNightExtras fades them in with the clock). Capped
         so a merged buffer stays a single cheap draw call. */
      if (L.w >= 12 && lampPts.length < 4200) lampPts.push({ x: lx, z: lz, y: lh });
      if (L.w >= 15) addLampArm(lx, lz, lh, -nx * side, -nz * side);
      if (L.w >= 15 && Math.random() < 0.55) {
        addPalm(px - nx * side * (half + 1.4), pz - nz * side * (half + 1.4));
      }
    }
    run += segLen;
  }
}

addChunked(B_pole, new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.6, metalness: 0.35 }), 0, { cell: 700 });
matLampBulb = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
addChunked(B_bulb, matLampBulb, 0, { cell: 700 });
addChunked(B_trunk, new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 1 }), 0, { cell: 700 });
addChunked(B_leaf, new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 1, side: THREE.DoubleSide }), 0, { cell: 700 });

/* 2026-12-19 — night light pools: one additive, depth-write-off quad under
   every main-street lamp head, in a single merged mesh (one draw call for
   the whole city). Invisible by day; applyNightExtras fades the material
   in with the clock, so the street lights come on at dusk instead of
   popping. A real PointLight per lamp would cost far too much on a mid
   Android phone. */
(function buildLampGlow() {
  if (!lampPts.length) return;
  const tex = makeTex(64, 64, (g, w, h) => {
    const rg = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    rg.addColorStop(0, 'rgba(255,214,150,1)');
    rg.addColorStop(0.45, 'rgba(255,196,120,.42)');
    rg.addColorStop(1, 'rgba(255,180,100,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  });
  const B = newBuf(false);
  const S = 9.5;
  for (const p of lampPts) {
    addQuad(B,
      { x: p.x - S, y: 0.07, z: p.z - S }, { x: p.x + S, y: 0.07, z: p.z - S },
      { x: p.x + S, y: 0.07, z: p.z + S }, { x: p.x - S, y: 0.07, z: p.z + S },
      [[0, 0], [1, 0], [1, 1], [0, 1]], UP, null);
  }
  lampGlowMat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide
  });
  /* 2026-12-19 — chunked and distance-limited (280 m): additive quads are
     pure fill cost, and a pool 300 m away is a few dim pixels. */
  lampGlowMesh = addChunked(B, lampGlowMat, 280, { group: true, name: 'lampGlow' });
  if (lampGlowMesh) lampGlowMesh.visible = false;
})();

/* ------------------------------------------------------------------ street-life props (Phase 4)
   All merged — one buffer per family, no per-prop meshes. Counts are
   modest on purpose: bumps ~120, kiosks ~16, cables on 2 main streets. */
const DUMMY_COL = new THREE.Color(0xffffff); /* addBox needs a colour even when the buffer has no colour attribute */
const B_bump = newBuf(false), B_kiosk = newBuf(true), B_upole = newBuf(false);

/* speed bumps: low yellow boxes across residential streets, every ~110 m */
let bumpN = 0;
for (const L of LINES) {
  if (bumpN >= 120) break;
  if (L.cls !== 'residential' && L.cls !== 'service' && L.cls !== 'unclassified') continue;
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4) { run += segLen; continue; }
    /* Phase 8 — same rotation fix as buildings (atan2(dz, dx)), plus 90°:
       a bump's long side must lie ACROSS the road, i.e. local x = road
       normal, so the box is turned a quarter-turn from a building. */
    const ang = Math.atan2(b.z - a.z, b.x - a.x) + Math.PI / 2;
    for (let k = Math.max(1, Math.ceil(run / 110)); k * 110 <= run + segLen && bumpN < 120; k++) {
      const t = (k * 110 - run) / segLen;
      addBox(B_bump, lerp(a.x, b.x, t), lerp(a.z, b.z, t), L.w, 0.14, 0.7, ang, 0.21, DUMMY_COL);
      bumpN++;
    }
    run += segLen;
  }
}
addMerged(B_bump, new THREE.MeshStandardMaterial({ color: 0xd8c25a, roughness: 0.9 }));

/* kiosks: small box + awning slab + front valance, on the sidewalk of major
   streets, with collision so you can't drive through them */
const KIOSK_COLS = [0x7a3f3a, 0x2f5f4a, 0x3c4f7a, 0x8a6a33];
const kioskSpots = [];
let kioskN = 0;
for (const L of LINES) {
  if (kioskN >= 16) break;
  if (L.w < 15) continue;
  const half = L.w / 2;
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4) { run += segLen; continue; }
    /* Phase 8 — rotation fix (atan2(dz, dx), same as buildings): the kiosk
       front runs along the street instead of skewing on diagonal roads. */
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    for (let k = Math.max(1, Math.ceil(run / 380)); k * 380 <= run + segLen && kioskN < 16; k++) {
      const t = (k * 380 - run) / segLen;
      const side = k % 2 ? 1 : -1;
      const px = lerp(a.x, b.x, t) + nx * side * (half + 2.1), pz = lerp(a.z, b.z, t) + nz * side * (half + 2.1);
      if (inClearRect(px, pz)) continue;
      if (kioskSpots.some((s) => Math.hypot(s.x - px, s.z - pz) < 60)) continue;
      if (hash01(px + 0.7, pz - 1.3) > 0.55) continue;
      const bodyCol = new THREE.Color(pick(KIOSK_COLS));
      addBox(B_kiosk, px, pz, 2.4, 2.3, 1.9, ang, 0.28, bodyCol);
      const awnCol = new THREE.Color(pick([0xe8e2d2, 0x7a3f3a, 0x2f5f4a]));
      addBox(B_kiosk, px - nx * side * 0.35, pz - nz * side * 0.35, 2.9, 0.12, 2.5, ang, 2.62, awnCol);
      addBox(B_kiosk, px - nx * side * 1.55, pz - nz * side * 1.55, 2.9, 0.28, 0.06, ang, 2.36, new THREE.Color(0x2b2b30));
      const o = { x: px, z: pz, hw: 1.2, hd: 0.95, cos: Math.cos(ang), sin: Math.sin(ang), h: 2.7 };
      obbs.push(o); bAdd(o);
      kioskSpots.push({ x: px, z: pz });
      kioskN++;
    }
    run += segLen;
  }
}
addMerged(B_kiosk, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));

/* Phase 3 — street furniture: bins + benches on the sidewalks of major
   streets (w >= 12), every ~90 m, capped at 600. One merged buffer, no
   collision — they sit at the sidewalk edge off the carriageway, and a ped
   clipping one occasionally is cosmetic. */
const B_furn = newBuf(true);
let furnN = 0;
for (const L of LINES) {
  if (furnN >= 600) break;
  if (L.w < 12) continue;
  const half = L.w / 2;
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4) { run += segLen; continue; }
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    const cc = Math.cos(ang), ss = Math.sin(ang);
    for (let k = Math.max(1, Math.ceil(run / 90)); k * 90 <= run + segLen && furnN < 600; k++) {
      const t = (k * 90 - run) / segLen;
      const side = k % 2 ? 1 : -1;
      const px = lerp(a.x, b.x, t) + nx * side * (half + 1.6), pz = lerp(a.z, b.z, t) + nz * side * (half + 1.6);
      if (inClearRect(px, pz)) continue;
      if (hash01(px + 0.3, pz - 0.9) > 0.55) continue;
      if (hash01(px - 1.7, pz + 2.3) < 0.5) {
        addBox(B_furn, px, pz, 0.55, 0.95, 0.55, ang, SIDEWALK_Y, new THREE.Color(0x2f4a3a));
        addBox(B_furn, px, pz, 0.6, 0.08, 0.6, ang, SIDEWALK_Y + 0.95, new THREE.Color(0x222222));
      } else {
        addBox(B_furn, px, pz, 1.8, 0.12, 0.5, ang, SIDEWALK_Y + 0.45, new THREE.Color(0x8a6a42));
        addBox(B_furn, px + nx * side * 0.22, pz + nz * side * 0.22, 1.8, 0.5, 0.08, ang, SIDEWALK_Y + 0.55, new THREE.Color(0x7a5a38));
        addBox(B_furn, px - 0.7 * cc, pz - 0.7 * ss, 0.1, 0.45, 0.45, ang, SIDEWALK_Y, new THREE.Color(0x2b2b30));
        addBox(B_furn, px + 0.7 * cc, pz + 0.7 * ss, 0.1, 0.45, 0.45, ang, SIDEWALK_Y, new THREE.Color(0x2b2b30));
      }
      furnN++;
    }
    run += segLen;
  }
}
addMerged(B_furn, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));

/* overhead cables on two main streets: tall utility poles on both sides
   with crossarms, + 2 sagging wires per side in one LineSegments */
function addUPole(x, z, h) {
  const r = 0.09;
  addQuad(B_upole, { x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: h, z: z - r }, { x: x - r, y: h, z: z - r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: -1 }, null);
  addQuad(B_upole, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }, { x: x - r, y: h, z: z + r }, { x: x + r, y: h, z: z + r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 0, y: 0, z: 1 }, null);
  addQuad(B_upole, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x + r, y: h, z: z + r }, { x: x + r, y: h, z: z - r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: 1, y: 0, z: 0 }, null);
  addQuad(B_upole, { x: x - r, y: 0, z: z + r }, { x: x - r, y: 0, z: z - r }, { x: x - r, y: h, z: z - r }, { x: x - r, y: h, z: z + r }, [[0, 0], [1, 0], [1, 1], [0, 1]], { x: -1, y: 0, z: 0 }, null);
}
const cablePts = [];
/* (the cable builder that used to sit here covered two named streets only;
   it is replaced by addCableLine over every main street — see the local
   flavour section.) */
/* 2026-12-18 — the wire tangle and the pole line are built further down, in
   the pavement-life section (addCableLine runs over every main street, and
   the poles/cables meshes are added there once the runs are known). */

/* ------------------------------------------------------------------ pavement life + local flavour (2026-12-18)
   Ahmed's list after the city rebuild: life on the pavement (vegetable
   carts, a street vendor's stall, café tables, kids playing with a ball)
   and the local flavour that makes a Mahalla street read as Mahalla (shop
   signs carrying Egyptian names, real OSM street-name plates, wall ad
   boards, and the overhead wire tangle over the main streets).

   Budget rules, same as every other prop family in this file:
     - each family is merged into ONE buffer = one draw call, no per-prop
       meshes and no collision geometry (they are street dressing, like the
       bins and benches above);
     - nothing lands on the carriageway: a spot is rejected unless
       nearestRoad puts the kerb edge between 0.35 m and 2.95 m away (the
       sidewalk band) and no building OBB is within 1.2 m;
     - counts are capped and placement is hash-seeded, so the city looks the
       same on every load and the cost is fixed.
   Draw calls added: pavement props 1, balls 1, shop signs 1, plates 2,
   ad boards 2. */

/* --- shared helpers for the text atlases ------------------------------- */
function atlasUV(col, row, cols, rows) {
  const u0 = col / cols, u1 = (col + 1) / cols;
  const v0 = 1 - (row + 1) / rows, v1 = 1 - row / rows;
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
}
/* Shrink until the text fits the cell. Arabic shaping is the canvas's own
   (same as the landmark signs), so no bidi handling is needed here. */
function fitCanvasText(g, text, maxW, px) {
  let size = px;
  const set = () => { g.font = 'bold ' + size + 'px Arial, "Noto Sans Arabic", sans-serif'; };
  set();
  while (size > 8 && g.measureText(text).width > maxW) { size = Math.floor(size * 0.93); set(); }
  return size;
}
/* One textured panel centred at (x, z), height yc, normal (nx, nz).
   doubleFace adds the back face with mirrored UVs, so a freestanding plate
   reads correctly from both directions instead of showing mirrored text. */
function addPanel(B, x, z, nx, nz, w, h, yc, uv, doubleFace) {
  const tx = nz, tz = -nx;
  const hw = w / 2, hh = h / 2;
  const p0 = { x: x - tx * hw, y: yc - hh, z: z - tz * hw };
  const p1 = { x: x + tx * hw, y: yc - hh, z: z + tz * hw };
  const p2 = { x: x + tx * hw, y: yc + hh, z: z + tz * hw };
  const p3 = { x: x - tx * hw, y: yc + hh, z: z - tz * hw };
  addQuad(B, p0, p1, p2, p3, uv, { x: nx, y: 0, z: nz }, null);
  if (doubleFace) addQuad(B, p1, p0, p3, p2, [uv[1], uv[0], uv[3], uv[2]], { x: -nx, y: 0, z: -nz }, null);
}

/* --- 1. shop signs: 64 Egyptian shop names in one atlas ----------------- */
/* Names, not category words (Ahmed's rule of 2026-12-17: no «محل / مطعم /
   سوبر ماركت» on a facade). Each is a plausible Mahalla shopfront, invented
   for the game — no real brand is claimed. */
const SHOP_NAMES = [
  'بقالة الحاج سيد', 'مخبز أبو خالد', 'قهوة النادي', 'ورشة عم رجب',
  'حلاق الأسطى فتحي', 'عطارة الشفاء', 'موبايلات النور', 'جزارة أبو حمزة',
  'كشري التحرير', 'فول وطعمية الصفا', 'مكتبة الأمل', 'صيدلية الشعبية',
  'بلاستيك المحلة', 'حداد أبو علي', 'نجارة الحاج مسعد', 'ألبان وأجبان النور',
  'فرن الشامي', 'عصير قصب الأسطى حسن', 'سوبر ماركت الوفاء', 'حلويات قنديل',
  'بصريات النيل', 'مفروشات الأمانة', 'كاوتش السلام', 'ميكانيكا عم صابر',
  'دش وستالايت النجوم', 'خضار وفاكهة منصور', 'سمك بلطي طازة', 'دجاج وطيور أبو مالك',
  'أدوات منزلية الشرق', 'كهرباء الحاج رشاد', 'سباكة عم مجدي', 'مقاولات النصر',
  'ملابس أطفال', 'أحذية الشعب', 'عطور الشرق', 'سجاد وكليم',
  'ألوميتال الحاج سامي', 'رخام وجرانيت الأمل', 'غيار زيت سريع', 'بوفيه المحطة',
  'سندوتشات الشامي', 'مشويات أبو رامي', 'كافيتريا الصفوة', 'مطعم البركة',
  'بيتزا الأصدقاء', 'آيس كريم وحلويات', 'عصائر طبيعية', 'بقالة التوفيق',
  'تموين العيلة', 'لوازم مدرسية', 'ألعاب أطفال', 'ورشة ألومنيوم',
  'خراطة عم إبراهيم', 'دوكو وسمكرة', 'مغسلة الملابس', 'كوافير نور',
  'حريمي وأطفال', 'رجالي كلاسيك', 'شنط وأحذية', 'موبايلات وصيانة',
  'كمبيوتر وتصليح', 'بلاستيك وأدوات', 'قرطاسية الأمل', 'بوفيه الجامع'
];
/* [background, text] — painted-metal sign colours, the saturated red/green/
   navy/yellow bands that break an Egyptian street wall into premises. */
const SIGN_STYLES = [
  ['#8a1c1c', '#ffe9b0'], ['#12386b', '#ffffff'], ['#0f5a3a', '#f4ffd9'],
  ['#f2c245', '#241608'], ['#f4f1e6', '#8a1c1c'], ['#5a1c5a', '#ffe9f7'],
  ['#1c1c22', '#f2c245'], ['#c85a2a', '#ffffff']
];
const texShopSigns = makeTex(2048, 512, (g, w, h) => {
  g.fillStyle = '#0d0d10'; g.fillRect(0, 0, w, h);
  const CW = w / 8, CH = h / 8;
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) * CW, y = ((i / 8) | 0) * CH;
    const st = SIGN_STYLES[i % SIGN_STYLES.length];
    g.fillStyle = st[0]; g.fillRect(x + 1, y + 1, CW - 2, CH - 2);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    g.strokeRect(x + 3, y + 3, CW - 6, CH - 6);
    g.fillStyle = st[1];
    g.textAlign = 'center'; g.textBaseline = 'middle';
    fitCanvasText(g, SHOP_NAMES[i], CW * 0.86, Math.floor(CH * 0.6));
    g.fillText(SHOP_NAMES[i], x + CW / 2, y + CH / 2 + 1);
  }
});
const matShopSign = new THREE.MeshBasicMaterial({ map: texShopSigns });
const B_shopSign = newBuf(false);

/* The street-wall pass recorded every facade it built (wallFacades). A sign
   sits on the shop band of that facade, just under the awning (2.97 m), the
   way a painted shop sign does — never floating in the road, never inside
   the awning or the projecting blade above it. */
let signN = 0;
for (const f of wallFacades) {
  if (signN >= 4200) break;
  if (f.zone === 'fact') continue;
  if (hash01(f.x * 1.31 + 7.7, f.z * 0.77 - 3.3) > 0.5) continue;  /* ~half of the wall gets one */
  const sw = Math.min(f.w * 0.74, 3.5);
  if (sw < 1.7) continue;
  const cell = Math.floor(hash01(f.x - 4.4, f.z + 9.1) * 64) % 64;
  addPanel(B_shopSign, f.x + f.nx * 0.07, f.z + f.nz * 0.07, f.nx, f.nz,
    sw, 0.72, 2.56, atlasUV(cell % 8, (cell / 8) | 0, 8, 8), false);
  signN++;
  /* a wide shopfront carries two signs, so one long wall reads as two
     premises instead of one giant shop */
  if (f.w > 9 && hash01(f.x + 2.2, f.z - 5.5) < 0.45) {
    const cell2 = Math.floor(hash01(f.x + 8.8, f.z - 2.2) * 64) % 64;
    const sw2 = Math.min(f.w * 0.4, 3.0);
    const off = (hash01(f.x - 1.1, f.z + 6.6) < 0.5 ? 1 : -1) * f.w * 0.25;
    const tx = f.nz, tz = -f.nx;
    addPanel(B_shopSign, f.x + f.nx * 0.07 + tx * off, f.z + f.nz * 0.07 + tz * off, f.nx, f.nz,
      sw2, 0.72, 2.56, atlasUV(cell2 % 8, (cell2 / 8) | 0, 8, 8), false);
    signN++;
  }
}
if (signN) addMerged(B_shopSign, matShopSign);

/* --- 2. street-name plates: the real OSM names, on posts at the kerb ---- */
/* 1,798 distinct names is far too many for one atlas, so the 32 longest
   streets in the map data get a plate cell — those are the ones a player
   actually drives down. A street whose name is not in the atlas simply gets
   no plate (never a wrong name). */
const PLATE_NAMES = (() => {
  const len = new Map();
  for (const L of LINES) {
    if (!L.name || L.w < 9) continue;
    let d = 0;
    for (let i = 0; i < L.pts.length - 1; i++) {
      /* only the part inside the built core counts — a 5 km ring road
         outside the city should not push a real street off the atlas */
      const mx = (L.pts[i].x + L.pts[i + 1].x) / 2, mz = (L.pts[i].z + L.pts[i + 1].z) / 2;
      if (inCore(mx, mz)) d += Math.hypot(L.pts[i + 1].x - L.pts[i].x, L.pts[i + 1].z - L.pts[i].z);
    }
    if (d > 0) len.set(L.name, (len.get(L.name) || 0) + d);
  }
  return [...len.entries()].sort((a, b) => b[1] - a[1]).slice(0, 64).map((e) => e[0]);
})();
const plateCell = new Map(PLATE_NAMES.map((n, i) => [n, i]));
const texPlates = makeTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#d8d8d2'; g.fillRect(0, 0, w, h);
  const CW = w / 4, CH = h / 16;      /* 4 x 16 = 64 plates, 4:1 like the board */
  for (let i = 0; i < 64; i++) {
    const x = (i % 4) * CW, y = ((i / 4) | 0) * CH;
    g.fillStyle = '#f6f6f2'; g.fillRect(x + 1, y + 1, CW - 2, CH - 2);
    g.strokeStyle = '#12386b'; g.lineWidth = 6;
    g.strokeRect(x + 6, y + 6, CW - 12, CH - 12);
    g.fillStyle = '#12386b';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    fitCanvasText(g, PLATE_NAMES[i], CW * 0.84, Math.floor(CH * 0.44));
    g.fillText(PLATE_NAMES[i], x + CW / 2, y + CH / 2);
  }
});
const matPlates = new THREE.MeshBasicMaterial({ map: texPlates });
const B_plate = newBuf(false), B_platePost = newBuf(false);
let plateN = 0;
for (const L of LINES) {
  const cell = plateCell.get(L.name);
  if (cell === undefined) continue;
  const half = L.w / 2;
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 6) { run += segLen; continue; }
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    for (let k = Math.max(1, Math.ceil(run / 150)); k * 150 <= run + segLen && plateN < 340; k++) {
      const t = (k * 150 - run) / segLen;
      const side = k % 2 ? 1 : -1;
      const px = lerp(a.x, b.x, t) + nx * side * (half + 2.35);
      const pz = lerp(a.z, b.z, t) + nz * side * (half + 2.35);
      if (!inCore(px, pz) || inClearRect(px, pz)) continue;
      if (!roadFreeAt(px, pz, 0.25)) continue;
      if (obbHit(px, pz, 0.6, 0.6, 0, 0.05)) continue;
      addBox(B_platePost, px, pz, 0.09, 2.12, 0.09, ang, SIDEWALK_Y, DUMMY_COL);
      /* faces along the street, so you read it as you drive up to it */
      addPanel(B_plate, px, pz, Math.cos(ang), Math.sin(ang), 1.45, 0.36, SIDEWALK_Y + 1.98,
        atlasUV(cell % 4, (cell / 4) | 0, 4, 16), true);
      plateN++;
    }
    run += segLen;
  }
}
addMerged(B_platePost, new THREE.MeshStandardMaterial({ color: 0x6d6d72, roughness: 0.7, metalness: 0.3 }));
if (plateN) addMerged(B_plate, matPlates);

/* --- 3. wall ad boards: the painted-advertising look, freestanding ------- */
const AD_TEXTS = [
  ['مياه غازية', 'باردة على طول'], ['شاي العروسة', 'الطعم الأصلي'],
  ['موبايل جديد', 'قسط شهري'], ['عرض الصيف', 'خصم ٢٠٪'],
  ['صابون الغسيل', 'نظافة وبس'], ['بوية ودهانات', 'ألوان تفرح'],
  ['كشري', 'طبق بـ ١٥ جنيه'], ['دخان بلدي', 'من المصنع']
];
const texAds = makeTex(1024, 512, (g, w, h) => {
  const CW = w / 4, CH = h / 2;
  const bgs = ['#12386b', '#8a1c1c', '#0f5a3a', '#f2c245', '#5a1c5a', '#c85a2a', '#1c1c22', '#f4f1e6'];
  const fgs = ['#ffffff', '#ffe9b0', '#f4ffd9', '#241608', '#ffe9f7', '#ffffff', '#f2c245', '#8a1c1c'];
  for (let i = 0; i < 8; i++) {
    const x = (i % 4) * CW, y = ((i / 4) | 0) * CH;
    g.fillStyle = bgs[i]; g.fillRect(x, y, CW, CH);
    g.fillStyle = fgs[i];
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 34px Arial, "Noto Sans Arabic", sans-serif';
    fitCanvasText(g, AD_TEXTS[i][0], CW * 0.86, 34);
    g.fillText(AD_TEXTS[i][0], x + CW / 2, y + CH * 0.38);
    fitCanvasText(g, AD_TEXTS[i][1], CW * 0.8, 26);
    g.fillText(AD_TEXTS[i][1], x + CW / 2, y + CH * 0.68);
  }
});
const matAds = new THREE.MeshBasicMaterial({ map: texAds });
const B_adBoard = newBuf(false), B_adPost = newBuf(false);
let adN = 0;
for (const L of LINES) {
  if (adN >= 80) break;
  if (L.w < 12) continue;
  const half = L.w / 2;
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 8) { run += segLen; continue; }
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    for (let k = Math.max(1, Math.ceil(run / 210)); k * 210 <= run + segLen && adN < 80; k++) {
      const t = (k * 210 - run) / segLen;
      const side = k % 2 ? -1 : 1;
      const px = lerp(a.x, b.x, t) + nx * side * (half + 1.95);
      const pz = lerp(a.z, b.z, t) + nz * side * (half + 1.95);
      if (!inCore(px, pz) || inClearRect(px, pz)) continue;
      if (!roadFreeAt(px, pz, 0.3)) continue;
      if (obbHit(px, pz, 2.4, 0.6, ang, 0.05)) continue;
      const tx = Math.cos(ang), tz = Math.sin(ang);
      for (const o of [-1.05, 1.05]) {
        addBox(B_adPost, px + tx * o, pz + tz * o, 0.12, 2.3, 0.12, ang, SIDEWALK_Y, DUMMY_COL);
      }
      const cell = Math.floor(hash01(px + 3.7, pz - 8.1) * 8) % 8;
      addPanel(B_adBoard, px - nx * side * 0.08, pz - nz * side * 0.08, -nx * side, -nz * side,
        2.5, 1.5, SIDEWALK_Y + 1.55, atlasUV(cell % 4, (cell / 4) | 0, 4, 2), true);
      adN++;
    }
    run += segLen;
  }
}
addMerged(B_adPost, new THREE.MeshStandardMaterial({ color: 0x4a4a50, roughness: 0.8 }));
if (adN) addMerged(B_adBoard, matAds);

/* --- 4. pavement life: carts, a vendor, café tables, kids --------------- */
const B_life = newBuf(true);
/* shirt colours for the pavement people (kept local: PED_COLS lives further
   down, in the traffic/peds section) */
const LIFE_COLS = [0x8e4b3f, 0x2f5f4a, 0x3c4f7a, 0x8a6a33, 0x4a4a52, 0x7a3f6a, 0xb98a4a];
const LC = (hex) => new THREE.Color(hex);
const PC = {
  wood: 0x8a6a42, wood2: 0x6b5236, metal: 0x9aa0a6, dark: 0x2b2b30, tyre: 0x1b1b20,
  canvas: 0xe4dcc4, crate: 0xa8834f, green: 0x2f6b3c, red: 0xb03a2e, orange: 0xd9822b,
  yellow: 0xd8b23a, aubergine: 0x4a2b52, tomato: 0xc0392b, leaf: 0x3f7a45, table: 0x7a5a38,
  shisha: 0x9a8a5a, glass: 0x6f8f8a
};
/* A tiny standing/sitting figure: legs, torso, head. 3 boxes standing,
   2 sitting — cheap, and at 2 m it reads as a person on the pavement. */
function propFigure(x, z, ang, hgt, shirt, sitting) {
  const w = 0.34, d = 0.22;
  const legH = sitting ? 0 : hgt * 0.42;
  const torH = hgt * 0.42;
  if (!sitting) {
    addBox(B_life, x, z, w * 0.9, legH, d * 0.9, ang, SIDEWALK_Y, LC(0x2f3a4a));
  }
  addBox(B_life, x, z, w, torH, d, ang, SIDEWALK_Y + legH, LC(shirt));
  addBox(B_life, x, z, 0.2, 0.2, 0.19, ang, SIDEWALK_Y + legH + torH, LC(0xa9793f));
}
/* Vegetable cart: bed, four legs, two wheels, side rails, produce on top,
   the vendor behind it. ~20 boxes. */
function propCart(x, z, ang, nx, nz) {
  const y = SIDEWALK_Y;
  addBox(B_life, x, z, 1.85, 0.1, 1.1, ang, y + 0.72, LC(PC.wood));
  for (const ox of [-0.75, 0.75]) for (const oz of [-0.45, 0.45]) {
    addBox(B_life, x + Math.cos(ang) * ox - Math.sin(ang) * oz, z + Math.sin(ang) * ox + Math.cos(ang) * oz,
      0.08, 0.72, 0.08, ang, y, LC(PC.wood2));
  }
  for (const oz of [-0.6, 0.6]) {
    addBox(B_life, x - Math.sin(ang) * oz, z + Math.cos(ang) * oz, 0.12, 0.6, 0.6, ang, y + 0.3, LC(PC.tyre));
  }
  for (const oz of [-0.52, 0.52]) {
    addBox(B_life, x - Math.sin(ang) * oz, z + Math.cos(ang) * oz, 1.85, 0.24, 0.06, ang, y + 0.82, LC(PC.wood2));
  }
  const prods = [PC.tomato, PC.leaf, PC.orange, PC.aubergine, PC.yellow];
  for (let i = 0; i < 4; i++) {
    const ox = -0.62 + i * 0.41;
    addBox(B_life, x + Math.cos(ang) * ox, z + Math.sin(ang) * ox, 0.36, 0.2, 0.7, ang, y + 0.82,
      LC(prods[(i + Math.floor(hash01(x, z) * 5)) % 5]));
  }
  propFigure(x - nx * 0.95, z - nz * 0.95, ang, 1.05, pick(LIFE_COLS), false);
}
/* Street vendor stall: table, awning on two poles, crates, the vendor. */
function propStall(x, z, ang, nx, nz) {
  const y = SIDEWALK_Y;
  addBox(B_life, x, z, 1.5, 0.08, 0.85, ang, y + 0.84, LC(PC.table));
  for (const ox of [-0.6, 0.6]) for (const oz of [-0.32, 0.32]) {
    addBox(B_life, x + Math.cos(ang) * ox - Math.sin(ang) * oz, z + Math.sin(ang) * ox + Math.cos(ang) * oz,
      0.07, 0.84, 0.07, ang, y, LC(PC.wood2));
  }
  for (const oz of [-0.62, 0.62]) {
    addBox(B_life, x - Math.sin(ang) * oz, z + Math.cos(ang) * oz, 0.07, 2.2, 0.07, ang, y, LC(PC.metal));
  }
  addBox(B_life, x, z, 2.0, 0.06, 1.7, ang, y + 2.2, LC(PC.canvas));
  addBox(B_life, x, z, 1.9, 0.28, 0.05, ang, y + 1.95, LC(PC.green));
  addBox(B_life, x + Math.cos(ang) * 0.5, z + Math.sin(ang) * 0.5, 0.45, 0.34, 0.4, ang, y, LC(PC.crate));
  addBox(B_life, x + Math.cos(ang) * 0.5, z + Math.sin(ang) * 0.5, 0.42, 0.3, 0.38, ang, y + 0.34, LC(PC.crate));
  addBox(B_life, x, z, 0.4, 0.16, 0.3, ang, y + 0.92, LC(PC.orange));
  propFigure(x - nx * 0.85, z - nz * 0.85, ang, 1.05, pick(LIFE_COLS), false);
}
/* Café seating: two tables, chairs, a couple of seated men, a shisha. */
function propCafe(x, z, ang) {
  const y = SIDEWALK_Y;
  for (const ox of [-0.85, 0.85]) {
    const cx = x + Math.cos(ang) * ox, cz = z + Math.sin(ang) * ox;
    addBox(B_life, cx, cz, 0.72, 0.06, 0.72, ang, y + 0.72, LC(PC.table));
    addBox(B_life, cx, cz, 0.08, 0.72, 0.08, ang, y, LC(PC.metal));
    for (const oz of [-0.62, 0.62]) {
      addBox(B_life, cx - Math.sin(ang) * oz, cz + Math.cos(ang) * oz, 0.42, 0.42, 0.42, ang, y + 0.2, LC(PC.wood2));
      addBox(B_life, cx - Math.sin(ang) * oz * 1.1, cz + Math.cos(ang) * oz * 1.1, 0.42, 0.5, 0.07, ang, y + 0.6, LC(PC.wood2));
    }
    if (hash01(cx + 1.7, cz - 2.3) < 0.6) propFigure(cx - Math.sin(ang) * 0.62, cz + Math.cos(ang) * 0.62, ang, 0.95, pick(LIFE_COLS), true);
  }
  addBox(B_life, x, z, 0.2, 0.26, 0.2, ang, y, LC(PC.shisha));
  addBox(B_life, x, z, 0.06, 0.5, 0.06, ang, y + 0.26, LC(PC.metal));
  addBox(B_life, x, z, 0.14, 0.12, 0.14, ang, y + 0.76, LC(PC.dark));
}
/* Kids playing: three small figures around a ball (the ball itself is the
   animated InstancedMesh below, so it can actually travel between them). */
const ballSpots = [];
function propKids(x, z, ang) {
  const y = SIDEWALK_Y;
  const cols = [0xd94f4f, 0x3f7ac0, 0xe0b83a, 0x3f9a6a];
  const kid = [];
  for (let i = 0; i < 3; i++) {
    const a = ang + i * 2.1;
    const kx = x + Math.cos(a) * 0.85, kz = z + Math.sin(a) * 0.85;
    addBox(B_life, kx, kz, 0.28, 0.3, 0.2, ang, y, LC(0x3a4a5a));
    addBox(B_life, kx, kz, 0.3, 0.32, 0.21, ang, y + 0.3, LC(cols[i % cols.length]));
    addBox(B_life, kx, kz, 0.17, 0.17, 0.16, ang, y + 0.62, LC(0xa9793f));
    kid.push({ x: kx, z: kz });
  }
  ballSpots.push({ a: kid[0], b: kid[1], phase: hash01(x, z) * 6.28 });
}
/* Placement: walk every street, every ~85 m, alternate sides, hash-gated so
   the pattern never looks like a grid. One spot check keeps them all off the
   carriageway and out of buildings/landmarks/kiosks. */
const LIFE_TYPES = { cart: 0, stall: 0, cafe: 0, kids: 0 };
const LIFE_CAP = { cart: 70, stall: 45, cafe: 45, kids: 55 };
const lifeSpots = [];
for (const L of LINES) {
  if (L.w < 9 || L.cls === 'footway') continue;
  const half = L.w / 2;
  let run = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 8) { run += segLen; continue; }
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    for (let k = Math.max(1, Math.ceil(run / 85)); k * 85 <= run + segLen; k++) {
      const t = (k * 85 - run) / segLen;
      const side = k % 2 ? 1 : -1;
      const px = lerp(a.x, b.x, t) + nx * side * (half + 2.1);
      const pz = lerp(a.z, b.z, t) + nz * side * (half + 2.1);
      if (!inCore(px, pz) || inClearRect(px, pz)) continue;
      if (hash01(px + 4.4, pz - 7.7) > 0.45) continue;
      const nr = nearestRoad(px, pz, 30);
      if (!nr || nr.edge < 0.35 || nr.edge > 2.95) continue;   /* sidewalk band only */
      if (obbHit(px, pz, 1.4, 1.4, ang, 0.05)) continue;
      let clash = false;
      for (const s of kioskSpots) if (Math.hypot(s.x - px, s.z - pz) < 14) { clash = true; break; }
      if (!clash) for (const s of lifeSpots) if (Math.hypot(s.x - px, s.z - pz) < 34) { clash = true; break; }
      if (clash) continue;
      const r = hash01(px - 3.3, pz + 8.8);
      let type = r < 0.3 ? 'cart' : r < 0.5 ? 'stall' : r < 0.76 ? 'cafe' : 'kids';
      if (LIFE_TYPES[type] >= LIFE_CAP[type]) type = LIFE_TYPES.cart < LIFE_CAP.cart ? 'cart' : null;
      if (!type) continue;
      LIFE_TYPES[type]++;
      lifeSpots.push({ x: px, z: pz });
      /* props face the street: their local +z runs along it, their front
         (the side the vendor stands on) is the road side */
      const rx = -nx * side, rz = -nz * side;
      if (type === 'cart') propCart(px, pz, ang, rx, rz);
      else if (type === 'stall') propStall(px, pz, ang, rx, rz);
      else if (type === 'cafe') propCafe(px, pz, ang);
      else propKids(px, pz, ang);
    }
    run += segLen;
  }
}
addMerged(B_life, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));

/* The ball each group of kids kicks back and forth. One InstancedMesh, so
   the whole city's balls cost one draw call; a parabolic arc between two of
   the kids reads as play from any distance. */
const ballMesh = new THREE.InstancedMesh(
  new THREE.SphereGeometry(0.11, 8, 6),
  new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.7 }),
  Math.max(1, ballSpots.length)
);
ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
ballMesh.frustumCulled = false;
ballMesh.visible = ballSpots.length > 0;
if (ballSpots.length) scene.add(ballMesh);
function updateBalls(t) {
  for (let i = 0; i < ballSpots.length; i++) {
    const s = ballSpots[i];
    const u = (Math.sin(t * 1.15 + s.phase) + 1) / 2;      /* 0..1 and back */
    const x = lerp(s.a.x, s.b.x, u), z = lerp(s.a.z, s.b.z, u);
    const hop = Math.sin(u * Math.PI) * 0.75;              /* arc mid-flight */
    dummy.position.set(x, SIDEWALK_Y + 0.14 + hop, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ballMesh.setMatrixAt(i, dummy.matrix);
  }
  ballMesh.instanceMatrix.needsUpdate = true;
}

/* --- 5. the wire tangle: overhead cables over every main street --------- */
/* 2026-12-18 — was two named streets; now every street w >= 12 in the core,
   widest first, capped at 720 poles so the triangle budget holds on a
   phone. Same construction as before: a pole per side with a crossarm and
   two sagging wires between neighbours. */
function addCableLine(L, budget) {
  const half = L.w / 2;
  const sidePoles = { '1': [], '-1': [] };
  let poles = 0;
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4) continue;
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    const nx = -(b.z - a.z) / segLen, nz = (b.x - a.x) / segLen;
    const n = Math.max(1, Math.floor(segLen / 40));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
      if (!inCore(px, pz)) continue;
      for (const side of [1, -1]) {
        if (poles >= budget) return poles;
        const x = px + nx * side * (half + 1.6), z = pz + nz * side * (half + 1.6);
        addUPole(x, z, 6.5);
        addBox(B_upole, x, z, 0.14, 0.14, 1.7, ang, 6.35, DUMMY_COL);
        sidePoles[String(side)].push({ x, z });
        poles++;
      }
    }
  }
  for (const side of ['1', '-1']) {
    const arr = sidePoles[side];
    for (let i = 0; i < arr.length - 1; i++) {
      const p0 = arr[i], p1 = arr[i + 1];
      const d = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      if (d > 60 || d < 5) continue;   /* skip gaps between polylines */
      const px = -(p1.z - p0.z) / d, pz = (p1.x - p0.x) / d;
      for (const off of [-0.7, 0.7]) {
        const mx = (p0.x + p1.x) / 2 + px * off, mz = (p0.z + p1.z) / 2 + pz * off;
        cablePts.push(p0.x + px * off, 6.5, p0.z + pz * off, mx, 6.1, mz);
        cablePts.push(mx, 6.1, mz, p1.x + px * off, 6.5, p1.z + pz * off);
      }
    }
  }
  return poles;
}
{
  const cand = LINES.filter((L) => L.w >= 12 && L.pts.some((p) => inCore(p.x, p.z)));
  cand.sort((a, b) => b.w - a.w);
  let used = 0;
  for (const L of cand) {
    if (used >= 720) break;
    used += addCableLine(L, 720 - used);
  }
}

/* the pole line and the wires themselves: one mesh each, built once the runs
   above are known (same materials as before, so the look is unchanged) */
addMerged(B_upole, new THREE.MeshStandardMaterial({ color: 0x3a3230, roughness: 0.8 }));
if (cablePts.length) {
  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3));
  scene.add(new THREE.LineSegments(cableGeo, new THREE.LineBasicMaterial({ color: 0x14141a })));
}

/* ------------------------------------------------------------------ tuk-tuk */
const matYellow = new THREE.MeshStandardMaterial({ color: 0xf2c245, roughness: 0.45, metalness: 0.25 });
const matDark = new THREE.MeshStandardMaterial({ color: 0x1e2129, roughness: 0.55, metalness: 0.3 });
/* P8 remodel — glossy black canopy: low roughness + DoubleSide so the
   inside of the dome shell reads as a dark roof lining, not a see-through. */
const matCanopy = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.22, metalness: 0.5, side: THREE.DoubleSide });
const matGlass = new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.15, metalness: 0.6 });
/* Phase 4 — rear window glass: semi-transparent so the red bench back
   behind it reads from the chase camera. */
const matGlassRear = new THREE.MeshStandardMaterial({ color: 0x2a3a48, roughness: 0.12, metalness: 0.5, transparent: true, opacity: 0.32 });
const matTyre = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.95 });
const matHead = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
/* Phase 2 — brake lights + indicators: dedicated emissive materials so the
   lights can glow. Dim state = dark lens; lit state = bright emissive.
   Left/right indicators get separate materials so each side blinks alone. */
const matBrake = new THREE.MeshStandardMaterial({ color: 0x4a1210, emissive: 0xff2a18, emissiveIntensity: 0.25, roughness: 0.4 });
const matIndL = new THREE.MeshStandardMaterial({ color: 0x4a3208, emissive: 0xffa726, emissiveIntensity: 0.15, roughness: 0.4 });
const matIndR = new THREE.MeshStandardMaterial({ color: 0x4a3208, emissive: 0xffa726, emissiveIntensity: 0.15, roughness: 0.4 });

function boxMesh(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}
/* extra shared materials for the remodel (all reused, no per-part materials) */
const matChrome = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.25, metalness: 0.8 });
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

/* P8 remodel — rear tailgate decal: "TOKTUK — المحلة" with black lightning
   swooshes, drawn on a transparent canvas (no wordmark other than TOKTUK). */
const texRearDecal = makeTex(512, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#1e2129';
  const bolt = (x0, flip) => {
    g.beginPath();
    const s = flip ? -1 : 1;
    g.moveTo(x0, 78); g.lineTo(x0 + 52 * s, 34); g.lineTo(x0 + 84 * s, 34);
    g.lineTo(x0 + 44 * s, 78); g.lineTo(x0 + 76 * s, 78); g.lineTo(x0 + 30 * s, 116);
    g.lineTo(x0 + 14 * s, 116); g.closePath(); g.fill();
  };
  bolt(18, false); bolt(494, true);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 44px Arial';
  g.fillText('TOKTUK', w / 2, 44);
  g.font = 'bold 30px Arial';
  g.fillText('المحلة', w / 2, 96);
});
const matRearDecal = new THREE.MeshBasicMaterial({ map: texRearDecal, transparent: true });

/* P8 remodel — yellow lightning swooshes for the black lower side panels:
   two long slashes + a thin speed line, transparent background. */
const texBolt = makeTex(512, 96, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#f2c245';
  g.beginPath();
  g.moveTo(30, 78); g.lineTo(230, 18); g.lineTo(300, 18); g.lineTo(150, 78); g.closePath(); g.fill();
  g.beginPath();
  g.moveTo(210, 88); g.lineTo(380, 30); g.lineTo(440, 30); g.lineTo(300, 88); g.closePath(); g.fill();
  g.fillStyle = '#f2c245'; g.fillRect(360, 12, 140, 7);
});
const matBolt = new THREE.MeshBasicMaterial({ map: texBolt, transparent: true });

/* Phase 4 — rear number plate: white Egyptian plate, blue border + text
   (numbers right, letters left, as on a real plate). P8 — blue EG strip on
   the left edge, like a real Egyptian plate. */
const texPlate = makeTex(256, 80, (g, w, h) => {
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#1f4fa0'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#1f4fa0'; g.fillRect(6, 6, 34, h - 12);
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 24px Arial';
  g.save(); g.translate(23, h / 2); g.rotate(-Math.PI / 2); g.fillText('EG', 0, 0); g.restore();
  g.fillStyle = '#1f4fa0';
  g.font = 'bold 40px Arial';
  g.fillText('٣٤٥٦ س م أ', w / 2 + 18, h / 2);
});
const matPlate = new THREE.MeshBasicMaterial({ map: texPlate });

const tuktuk = new THREE.Group();
/* --- P9 slim proportions (Ahmed: the P8 remodel read like a Jeep): the
   shell is ~0.26 m narrower (1.30 m wide, real-Bajaj width), the roofline
   is ~0.15 m lower, the cabin sides are OPEN (waist-high panels + big
   glass, the red bench shows through), and the front wheel sits ahead of
   the body with fork + fender clearly visible from the side. Same pivot,
   same collision (RADIUS is a fixed 1.25 m circle), same references
   (brake/indicator materials, decals, plate, seats) — visual shell only. --- */
/* body shell: narrower black lower skirt + yellow waist band, front edge
   pulled back so the front wheel reads ahead of the body */
tuktuk.add(boxMesh(1.3, 0.5, 2.46, matDark, 0, 0.55, -0.18));
tuktuk.add(boxMesh(1.36, 0.34, 2.43, matYellow, 0, 0.86, -0.195));
/* open cabin: waist-high solid side panels + a solid rear lower panel, with
   big glass above the panels — the cabin is no longer a solid yellow box */
tuktuk.add(boxMesh(0.06, 0.42, 1.5, matYellow, -0.62, 1.18, -0.55));
tuktuk.add(boxMesh(0.06, 0.42, 1.5, matYellow, 0.62, 1.18, -0.55));
tuktuk.add(boxMesh(1.24, 0.4, 0.08, matYellow, 0, 1.0, -1.3));
tuktuk.add(boxMesh(0.02, 0.5, 1.5, matGlassRear, -0.66, 1.56, -0.55));
tuktuk.add(boxMesh(0.02, 0.5, 1.5, matGlassRear, 0.66, 1.56, -0.55));
/* black side stripes along the waist band */
tuktuk.add(boxMesh(0.02, 0.1, 2.43, matDark, -0.685, 1.02, -0.195));
tuktuk.add(boxMesh(0.02, 0.1, 2.43, matDark, 0.685, 1.02, -0.195));
/* side decals (planes face outward, text reads correctly from each side) */
const decL = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.26), matDecal);
decL.position.set(-0.685, 0.84, -0.3); decL.rotation.y = -Math.PI / 2; tuktuk.add(decL);
const decR = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.26), matDecal);
decR.position.set(0.685, 0.84, -0.3); decR.rotation.y = Math.PI / 2; tuktuk.add(decR);
/* P8 — yellow lightning swooshes on the black lower side panels (both sides) */
const boltL = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.4), matBolt);
boltL.position.set(-0.66, 0.54, -0.1); boltL.rotation.y = -Math.PI / 2; tuktuk.add(boltL);
const boltR = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.4), matBolt);
boltR.position.set(0.66, 0.54, -0.1); boltR.rotation.y = Math.PI / 2; tuktuk.add(boltR);
/* --- curved canopy (P8 remodel, P9 slimmed + lowered): a real rounded dome,
   glossy black, with a thin yellow under-rim peeking out as the trim edge,
   plus a black visor strip bridging the gap over the windshield. --- */
const canDome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), matCanopy);
canDome.scale.set(0.78, 0.5, 1.3); canDome.position.set(0, 1.8, -0.35); tuktuk.add(canDome);
const canRim = new THREE.Mesh(new THREE.SphereGeometry(0.87, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), matYellow);
canRim.scale.set(0.8, 0.46, 1.28); canRim.position.set(0, 1.77, -0.35); tuktuk.add(canRim);
tuktuk.add(boxMesh(1.3, 0.05, 0.35, matCanopy, 0, 1.8, 0.55));
/* --- driver cockpit: dashboard cowl + seat base --- */
tuktuk.add(boxMesh(1.16, 0.42, 0.8, matYellow, 0, 1.12, 1.02));
tuktuk.add(boxMesh(1.05, 0.06, 0.7, matDark, 0, 1.02, -0.7));
/* --- windshield: tinted panel tilted back, framed by dark A-pillars + rails --- */
const shield = boxMesh(1.06, 0.6, 0.05, matGlass, 0, 1.55, 0.38);
shield.rotation.x = -0.1; tuktuk.add(shield);
const pilL = boxMesh(0.08, 0.66, 0.08, matDark, -0.54, 1.55, 0.36);
pilL.rotation.x = -0.1; tuktuk.add(pilL);
const pilR = boxMesh(0.08, 0.66, 0.08, matDark, 0.54, 1.55, 0.36);
pilR.rotation.x = -0.1; tuktuk.add(pilR);
const railTop = boxMesh(1.16, 0.08, 0.08, matDark, 0, 1.86, 0.34);
railTop.rotation.x = -0.1; tuktuk.add(railTop);
tuktuk.add(boxMesh(1.16, 0.08, 0.1, matDark, 0, 1.24, 0.41));
/* --- handlebar with grips + stem --- */
tuktuk.add(cylMesh(0.035, 0.84, matChrome, 0, 1.32, 0.62, 0, 0, Math.PI / 2));
tuktuk.add(cylMesh(0.05, 0.2, matDark, -0.37, 1.32, 0.62, 0, 0, Math.PI / 2));
tuktuk.add(cylMesh(0.05, 0.2, matDark, 0.37, 1.32, 0.62, 0, 0, Math.PI / 2));
tuktuk.add(cylMesh(0.04, 0.3, matChrome, 0, 1.18, 0.6, 0.25));
tuktuk.add(boxMesh(0.12, 0.08, 0.12, matDark, 0, 1.32, 0.62));
/* --- front fork (twin chrome legs, raked) + two-piece front fender, now
   ahead of the body so the single front wheel reads clearly from the side --- */
tuktuk.add(cylMesh(0.045, 0.76, matChrome, -0.09, 0.68, 1.3, -0.28));
tuktuk.add(cylMesh(0.045, 0.76, matChrome, 0.09, 0.68, 1.3, -0.28));
const fenF = boxMesh(0.46, 0.06, 0.5, matDark, 0, 0.7, 1.56);
fenF.rotation.x = -0.4; tuktuk.add(fenF);
const fenR = boxMesh(0.46, 0.06, 0.45, matDark, 0, 0.7, 1.22);
fenR.rotation.x = 0.35; tuktuk.add(fenR);
/* --- sloped front apron: nose + grille + single round headlamp + indicators --- */
tuktuk.add(boxMesh(1.3, 0.16, 0.3, matDark, 0, 0.56, 1.5));
const nose = boxMesh(1.02, 0.42, 0.5, matYellow, 0, 0.86, 1.36);
nose.rotation.x = -0.18; tuktuk.add(nose);
tuktuk.add(boxMesh(1.34, 0.1, 0.34, matDark, 0, 1.02, 1.44));
const grille = boxMesh(0.62, 0.24, 0.06, matDark, 0, 0.92, 1.58);
grille.rotation.x = -0.18; tuktuk.add(grille);
const slat1 = boxMesh(0.54, 0.035, 0.02, matChrome, 0, 0.88, 1.615);
slat1.rotation.x = -0.18; tuktuk.add(slat1);
const slat2 = boxMesh(0.54, 0.035, 0.02, matChrome, 0, 0.97, 1.615);
slat2.rotation.x = -0.18; tuktuk.add(slat2);
tuktuk.add(boxMesh(0.3, 0.2, 0.18, matYellow, 0, 1.16, 1.47));
tuktuk.add(cylMesh(0.15, 0.07, matChrome, 0, 1.2, 1.58, Math.PI / 2));
const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), matHead);
headlamp.position.set(0, 1.2, 1.62); tuktuk.add(headlamp);
const indL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), matIndL);
indL.position.set(-0.44, 1.02, 1.6); tuktuk.add(indL);
const indR = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), matIndR);
indR.position.set(0.44, 1.02, 1.6); tuktuk.add(indR);
/* --- rear bench seat + backrest + rear window + tail lights + plate --- */
tuktuk.add(boxMesh(1.0, 0.5, 1.1, matSeat, 0, 1.05, -0.85));
tuktuk.add(boxMesh(1.0, 0.08, 1.1, matSeatBack, 0, 1.32, -0.85));
tuktuk.add(boxMesh(1.0, 0.42, 0.12, matSeatBack, 0, 1.5, -1.22));
/* rear window frame: dark pillars + rails, the red bench back visible
   through tinted glass, and a chrome grab rail under the window. */
tuktuk.add(boxMesh(0.14, 0.72, 0.08, matDark, -0.46, 1.42, -1.37));
tuktuk.add(boxMesh(0.14, 0.72, 0.08, matDark, 0.46, 1.42, -1.37));
tuktuk.add(boxMesh(1.06, 0.1, 0.08, matDark, 0, 1.73, -1.37));
tuktuk.add(boxMesh(1.06, 0.1, 0.08, matDark, 0, 1.11, -1.37));
tuktuk.add(boxMesh(0.8, 0.5, 0.04, matSeat, 0, 1.42, -1.345));
const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.52, 0.04), matGlassRear);
rearGlass.position.set(0, 1.42, -1.38); tuktuk.add(rearGlass);
tuktuk.add(boxMesh(1.02, 0.08, 0.1, matDark, 0, 1.82, -1.32));
tuktuk.add(boxMesh(1.02, 0.05, 0.05, matChrome, 0, 1.04, -1.37));
/* P8 — round tail lights (chrome ring + red lens, wired to matBrake so they
   still glow when braking) instead of the old flat boxes. */
function roundTail(x) {
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 14), matChrome);
  ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.9, -1.47); tuktuk.add(ring);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.06, 14), matBrake);
  lens.rotation.x = Math.PI / 2; lens.position.set(x, 0.9, -1.475); tuktuk.add(lens);
}
roundTail(-0.44); roundTail(0.44);
/* rear indicators (Phase 2): small amber lenses beside the tail lights, wired
   to the same left/right materials as the front indicators */
const indRearL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.06), matIndL); indRearL.position.set(-0.6, 0.9, -1.47); tuktuk.add(indRearL);
const indRearR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.06), matIndR); indRearR.position.set(0.6, 0.9, -1.47); tuktuk.add(indRearR);
tuktuk.add(boxMesh(1.3, 0.14, 0.16, matDark, 0, 0.42, -1.48));
/* black lower rear panel so the black/yellow split reads from behind, +
   textured number plate + mudflaps behind the rear wheels. */
tuktuk.add(boxMesh(1.3, 0.5, 0.06, matDark, 0, 0.6, -1.48));
/* P8 — "TOKTUK — المحلة" tailgate decal between the tail lights, + angular
   yellow trim slashes on the black lower rear panel. */
const rearDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.18), matRearDecal);
rearDecal.position.set(0, 0.88, -1.495); rearDecal.rotation.y = Math.PI; tuktuk.add(rearDecal);
const trimL = boxMesh(0.45, 0.05, 0.02, matYellow, -0.44, 0.6, -1.52);
trimL.rotation.z = 0.6; tuktuk.add(trimL);
const trimR = boxMesh(0.45, 0.05, 0.02, matYellow, 0.44, 0.6, -1.52);
trimR.rotation.z = -0.6; tuktuk.add(trimR);
const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.15), matPlate);
plate.position.set(0, 0.66, -1.53); plate.rotation.y = Math.PI; tuktuk.add(plate);
tuktuk.add(boxMesh(0.34, 0.26, 0.03, matDark, -0.6, 0.3, -1.32));
tuktuk.add(boxMesh(0.34, 0.26, 0.03, matDark, 0.6, 0.3, -1.32));
/* --- mirrors on stalks (chrome heads) --- */
const stalkL = boxMesh(0.05, 0.05, 0.4, matDark, -0.7, 1.66, 0.48);
stalkL.rotation.y = -0.75; tuktuk.add(stalkL);
const stalkR = boxMesh(0.05, 0.05, 0.4, matDark, 0.7, 1.66, 0.48);
stalkR.rotation.y = 0.75; tuktuk.add(stalkR);
tuktuk.add(boxMesh(0.06, 0.16, 0.22, matChrome, -0.83, 1.66, 0.62));
tuktuk.add(boxMesh(0.06, 0.16, 0.22, matChrome, 0.83, 1.66, 0.62));
/* --- exhaust: pipe + muffler + chrome tip --- */
const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 6), matDark);
pipe.rotation.x = Math.PI / 2; pipe.position.set(0.44, 0.45, -1.42); tuktuk.add(pipe);
tuktuk.add(cylMesh(0.09, 0.4, matDark, 0.44, 0.42, -1.3, Math.PI / 2));
tuktuk.add(cylMesh(0.055, 0.12, matChrome, 0.44, 0.42, -1.58, Math.PI / 2));
/* --- wheels (front moved forward so it reads ahead of the body; same radii) --- */
const wF = makeWheel(0.33, 0.22); wF.position.set(0, 0.33, 1.38); wF.userData.vehWheel = 'F'; tuktuk.add(wF);
const wL = makeWheel(0.34, 0.24); wL.position.set(-0.62, 0.34, -0.95); wL.userData.vehWheel = 'L'; tuktuk.add(wL);
const wR = makeWheel(0.34, 0.24); wR.position.set(0.62, 0.34, -0.95); wR.userData.vehWheel = 'R'; tuktuk.add(wR);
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
/* N6 — `passenger` is a `let`: each vehicle carries its own passenger child
   (the tuk-tuk clone and the taxi), and applyVehicle() re-points it. */
let passenger = new THREE.Group();
passenger.add(boxMesh(0.44, 0.54, 0.3, new THREE.MeshStandardMaterial({ color: 0x3d5a7a, roughness: 0.9 }), 0, 0, 0));
const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshStandardMaterial({ color: 0xa8835c, roughness: 0.9 }));
pHead.position.set(0, 0.4, 0); passenger.add(pHead);
passenger.position.set(0.34, 1.3, -0.7);
passenger.visible = false;
passenger.userData.vehPassenger = true; /* N6: found again in a cloned vehicle */
tuktuk.add(passenger);
/* Phase 2 — passenger enter/exit: instead of popping in/out, the passenger
   walks in from the sidewalk beside the tuk-tuk and steps up into the seat
   (~0.7 s), and walks back out on dropoff. Two phases so the head ducks under
   the cabin side window while walking (y stays low until inside, x < 0.6),
   then steps up onto the seat. Local coords: the walk is relative to the
   tuk-tuk, so it stays coherent even if the player drives off mid-boarding. */
/* N6 — seat/ground/mid are `let`: the taxi's rear bench sits lower and
   further back than the tuk-tuk's, so applyVehicle() re-points them. */
let PASS_SEAT = { x: 0.34, y: 1.3, z: -0.7 };
let PASS_GROUND = { x: 2.1, y: 0.42, z: -0.7 };
let PASS_MID = { x: 0.6, y: 0.42, z: -0.7 };
let passAnim = null; /* { t, dur, fx, fy, fz, tx, ty, tz, hideAtEnd, bobSeg } */
const smooth01 = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function startBoarding() {
  passenger.position.set(PASS_GROUND.x, PASS_GROUND.y, PASS_GROUND.z);
  passenger.visible = true;
  passAnim = { t: 0, dur: 0.7, fx: PASS_GROUND.x, fy: PASS_GROUND.y, fz: PASS_GROUND.z, tx: PASS_SEAT.x, ty: PASS_SEAT.y, tz: PASS_SEAT.z, hideAtEnd: false, bobSeg: 1 };
}
function startAlighting() {
  if (!passenger.visible) return;
  passAnim = { t: 0, dur: 0.7, fx: passenger.position.x, fy: passenger.position.y, fz: passenger.position.z, tx: PASS_GROUND.x, ty: PASS_GROUND.y, tz: PASS_GROUND.z, hideAtEnd: true, bobSeg: 2 };
}
/* Hides the passenger immediately and cancels any in-progress walk (used by
   run end / new fare / restart, where the walk must not linger). */
function hidePassenger() { passAnim = null; passenger.visible = false; }
function updatePassengerAnim(dt) {
  if (!passAnim) return;
  passAnim.t += dt;
  const k = clamp(passAnim.t / passAnim.dur, 0, 1);
  const s1 = 0.55; /* fraction of the walk spent on the flat (walking) part */
  let x, y, z;
  if (k < s1) {
    const e = smooth01(k / s1);
    x = lerp(passAnim.fx, PASS_MID.x, e);
    z = lerp(passAnim.fz, PASS_MID.z, e);
    y = lerp(passAnim.fy, PASS_MID.y, e) + (passAnim.bobSeg === 1 ? Math.abs(Math.sin(e * Math.PI * 3)) * 0.06 : 0);
  } else {
    const e = smooth01((k - s1) / (1 - s1));
    x = lerp(PASS_MID.x, passAnim.tx, e);
    z = lerp(PASS_MID.z, passAnim.tz, e);
    y = lerp(PASS_MID.y, passAnim.ty, e) + (passAnim.bobSeg === 2 ? Math.abs(Math.sin(e * Math.PI * 3)) * 0.06 : 0);
  }
  passenger.position.set(x, y, z);
  if (k >= 1) {
    passenger.position.set(passAnim.tx, passAnim.ty, passAnim.tz);
    if (passAnim.hideAtEnd) passenger.visible = false;
    passAnim = null;
  }
}

const shadowTex = makeTex(64, 64, (g, w, h) => {
  const rg = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  rg.addColorStop(0, 'rgba(0,0,0,.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(0, 0, w, h);
});
const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
blob.rotation.x = -Math.PI / 2;
blob.position.y = 0.24;
blob.userData.vehBlob = true; /* N6: found again in a cloned vehicle */
tuktuk.add(blob);

const headLight = new THREE.SpotLight(0xffe6b0, 22, 42, 0.55, 0.5, 1.4);
headLight.position.set(0, 1.1, 1.5);
headLight.target.position.set(0, 0, 12);
headLight.target.userData.vehHeadTarget = true; /* N6: removed from the tuk2 clone (its copy would be detached) */
tuktuk.add(headLight);
tuktuk.add(headLight.target);
scene.add(tuktuk);

/* ------------------------------------------------------------------ N6: garage vehicles */
/* The active vehicle is `vehicle` (not the `tuktuk` const): updatePlayer
   drives whichever group is active, and the parts it needs (wheels,
   passenger, blob shadow) are found by the userData tags above, so the
   tuk-tuk clone and the taxi both work with the same code. */
let vehicle = tuktuk;
let vehWheels = [wF, wL, wR];
let vehBlob = blob;
function vehParts(g) {
  const p = { wheels: {}, passenger: null, blob: null };
  g.traverse((o) => {
    if (o.userData.vehWheel) p.wheels[o.userData.vehWheel] = o;
    if (o.userData.vehPassenger) p.passenger = o;
    if (o.userData.vehBlob) p.blob = o;
  });
  return p;
}
function addHeadlight(g, x, y, z) {
  const h = new THREE.SpotLight(0xffe6b0, 22, 42, 0.55, 0.5, 1.4);
  h.position.set(x, y, z);
  h.target.position.set(0, 0, 12);
  g.add(h); g.add(h.target);
  return h;
}

/* --- second tuk-tuk: a clone of the remodelled one, re-bodied in green.
   Same shape/pivot/references (constraint: model shape untouched); only
   its body material is swapped. The cloned spotlight + target are replaced
   (three r160 clones the target detached — it would point at the origin). */
const matGreenBody = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.45, metalness: 0.25 });
const tuk2 = tuktuk.clone(true);
{
  const drop = [];
  tuk2.traverse((o) => {
    if (o.isMesh && o.material === matYellow) o.material = matGreenBody;
    if (o.isSpotLight || o.userData.vehHeadTarget) drop.push(o);
  });
  for (const o of drop) if (o.parent) o.parent.remove(o);
  addHeadlight(tuk2, 0, 1.1, 1.5);
}
tuk2.visible = false;
scene.add(tuk2);

/* --- taxi: a real second model, not a recolour — a small black/yellow
   sedan (4 wheels, longer silhouette, roof TAXI sign). Own materials
   (matTaxiYellow stays yellow even when the tuk-tuk is repainted) and own
   brake/indicator lenses wired to the shared matBrake/matIndL/matIndR so
   updateLights() keeps working. */
const matTaxiBlack = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.4, metalness: 0.45 });
const matTaxiYellow = new THREE.MeshStandardMaterial({ color: 0xf2c245, roughness: 0.45, metalness: 0.25 });
const texTaxiSign = makeTex(256, 96, (g, w, h) => {
  g.fillStyle = '#f2c245'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#14161c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 56px Arial'; g.fillText('TAXI', w / 2, h / 2);
});
const matTaxiSign = new THREE.MeshBasicMaterial({ map: texTaxiSign });
function buildTaxi() {
  const t = new THREE.Group();
  /* body: black lower shell + yellow waist band + cabin */
  t.add(boxMesh(1.8, 0.5, 4.4, matTaxiBlack, 0, 0.55, 0));
  t.add(boxMesh(1.84, 0.18, 4.44, matTaxiYellow, 0, 0.86, 0));
  t.add(boxMesh(1.6, 0.55, 2.2, matTaxiBlack, 0, 1.22, -0.3));
  /* glass: side windows, windshield (tilted), rear glass */
  t.add(boxMesh(0.02, 0.4, 1.6, matGlass, -0.81, 1.25, -0.3));
  t.add(boxMesh(0.02, 0.4, 1.6, matGlass, 0.81, 1.25, -0.3));
  const shieldT = boxMesh(1.5, 0.5, 0.05, matGlass, 0, 1.3, 0.82);
  shieldT.rotation.x = -0.22; t.add(shieldT);
  t.add(boxMesh(1.5, 0.42, 0.05, matGlassRear, 0, 1.25, -1.42));
  /* yellow roof + TAXI sign */
  t.add(boxMesh(1.62, 0.06, 2.0, matTaxiYellow, 0, 1.53, -0.3));
  t.add(boxMesh(0.72, 0.18, 0.32, matTaxiSign, 0, 1.65, -0.3));
  /* hood + trunk (slightly sloped) + bumpers */
  const hood = boxMesh(1.7, 0.28, 1.0, matTaxiBlack, 0, 0.98, 1.65); hood.rotation.x = -0.08; t.add(hood);
  const trunk = boxMesh(1.7, 0.28, 0.85, matTaxiBlack, 0, 0.98, -1.7); trunk.rotation.x = 0.08; t.add(trunk);
  t.add(boxMesh(1.84, 0.18, 0.24, matDark, 0, 0.42, 2.22));
  t.add(boxMesh(1.84, 0.18, 0.24, matDark, 0, 0.42, -2.22));
  /* grille + headlights + front indicators */
  t.add(boxMesh(0.9, 0.2, 0.06, matDark, 0, 0.85, 2.18));
  t.add(cylMesh(0.14, 0.07, matChrome, -0.55, 0.95, 2.18, Math.PI / 2));
  t.add(cylMesh(0.14, 0.07, matChrome, 0.55, 0.95, 2.18, Math.PI / 2));
  const hlL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), matHead);
  hlL.position.set(-0.55, 0.95, 2.22); t.add(hlL);
  const hlR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), matHead);
  hlR.position.set(0.55, 0.95, 2.22); t.add(hlR);
  const indFL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), matIndL);
  indFL.position.set(-0.78, 0.95, 2.18); t.add(indFL);
  const indFR = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), matIndR);
  indFR.position.set(0.78, 0.95, 2.18); t.add(indFR);
  /* tail lights (shared matBrake → glow on braking) + rear indicators + plate */
  t.add(boxMesh(0.3, 0.14, 0.06, matBrake, -0.6, 0.95, -2.2));
  t.add(boxMesh(0.3, 0.14, 0.06, matBrake, 0.6, 0.95, -2.2));
  t.add(boxMesh(0.12, 0.1, 0.06, matIndL, -0.82, 0.95, -2.2));
  t.add(boxMesh(0.12, 0.1, 0.06, matIndR, 0.82, 0.95, -2.2));
  const plateT = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.15), matPlate);
  plateT.position.set(0, 0.62, -2.23); plateT.rotation.y = Math.PI; t.add(plateT);
  /* mirrors */
  t.add(boxMesh(0.06, 0.14, 0.2, matChrome, -0.95, 1.2, 0.8));
  t.add(boxMesh(0.06, 0.14, 0.2, matChrome, 0.95, 1.2, 0.8));
  /* seats: two front seats + rear bench */
  t.add(boxMesh(0.5, 0.45, 0.5, matSeat, -0.42, 0.78, 0.55));
  t.add(boxMesh(0.5, 0.45, 0.5, matSeat, 0.42, 0.78, 0.55));
  t.add(boxMesh(1.4, 0.4, 0.6, matSeat, 0, 0.7, -0.95));
  t.add(boxMesh(1.4, 0.45, 0.12, matSeatBack, 0, 0.95, -1.28));
  /* driver (same galabeya figure as the tuk-tuk) */
  const drv = new THREE.Group();
  drv.add(boxMesh(0.42, 0.52, 0.3, matShirt, 0, 0, 0));
  const dHeadT = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), matSkin);
  dHeadT.position.set(0, 0.38, 0); drv.add(dHeadT);
  const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 10), matDark);
  capT.position.set(0, 0.51, 0); drv.add(capT);
  drv.position.set(-0.42, 1.15, 0.55);
  t.add(drv);
  /* passenger (rear right seat — the boarding walk targets this seat) */
  const pax = new THREE.Group();
  pax.add(boxMesh(0.44, 0.54, 0.3, new THREE.MeshStandardMaterial({ color: 0x3d5a7a, roughness: 0.9 }), 0, 0, 0));
  const pHeadT = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshStandardMaterial({ color: 0xa8835c, roughness: 0.9 }));
  pHeadT.position.set(0, 0.4, 0); pax.add(pHeadT);
  pax.position.set(0.35, 0.85, -0.95);
  pax.visible = false;
  pax.userData.vehPassenger = true;
  t.add(pax);
  /* 4 wheels + bigger blob shadow + headlight */
  const wFL = makeWheel(0.35, 0.24); wFL.position.set(-0.82, 0.35, 1.45); wFL.userData.vehWheel = 'FL'; t.add(wFL);
  const wFR = makeWheel(0.35, 0.24); wFR.position.set(0.82, 0.35, 1.45); wFR.userData.vehWheel = 'FR'; t.add(wFR);
  const wRL = makeWheel(0.35, 0.24); wRL.position.set(-0.82, 0.35, -1.45); wRL.userData.vehWheel = 'RL'; t.add(wRL);
  const wRR = makeWheel(0.35, 0.24); wRR.position.set(0.82, 0.35, -1.45); wRR.userData.vehWheel = 'RR'; t.add(wRR);
  const blobT = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.4), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  blobT.rotation.x = -Math.PI / 2; blobT.position.y = 0.24; blobT.userData.vehBlob = true;
  t.add(blobT);
  t.add(cylMesh(0.06, 0.3, matDark, 0.6, 0.4, -2.2, Math.PI / 2)); /* exhaust */
  addHeadlight(t, 0, 1.1, 2.0);
  return t;
}
const taxi = buildTaxi();
taxi.visible = false;
scene.add(taxi);

/* vehicles-real.js — the real Bajaj RE tuk-tuk and Mazda 929 taxi replace the
   old procedural models for tuk1/taxi. tuk2 stays the old model (a clone of
   the old tuktuk, per the README). The old tuktuk group is retired here so it
   never renders as a ghost at the origin — applyVehicle only toggles
   VEHICLE_GROUPS members, and the old group is no longer one. */
const realTuk = buildRealTuktuk();  realTuk.visible = false;  scene.add(realTuk);
const realTaxi = buildRealTaxi();   realTaxi.visible = false; scene.add(realTaxi);
tuktuk.visible = false;
const VEHICLE_GROUPS = { tuk1: realTuk, tuk2, taxi: realTaxi };
/* ---------------------------------------------------------------- body lean (cosmetic only)
   2026-12-18 — the body rolls into a turn while the wheels stay planted and
   the physics does not change at all: every part of a vehicle except its
   wheels and its ground blob is re-parented under one pivot group, and only
   that group's rotation.z moves. Wheels, blob and collision are untouched,
   and updatePlayer still positions the whole vehicle exactly as before. */
function makeLeanRig(g) {
  if (!g || g.userData.leanPivot) return g && g.userData.leanPivot;
  const piv = new THREE.Group();
  piv.name = 'leanPivot';
  const move = [];
  for (const ch of g.children) {
    if (ch.userData.vehWheel || ch.userData.vehBlob || ch.name === 'ground_shadow') continue;
    move.push(ch);
  }
  for (const ch of move) piv.add(ch); /* reparent: local transforms are preserved */
  g.add(piv);
  g.userData.leanPivot = piv;
  return piv;
}
for (const k in VEHICLE_GROUPS) makeLeanRig(VEHICLE_GROUPS[k]);
/* Repaint the default tuk-tuk's body (matYellow is its body material — the
   canopy stays black, the taxi and the green tuk-tuk keep their own colours). */
function applyPaint() {
  const p = PAINTS.find((x) => x.id === PLAYER.activeColor) || PAINTS[0];
  matYellow.color.setHex(p.hex);
  realTuk.userData.bodyMaterial.color.setHex(p.hex);
}
/* Switch the active vehicle: group visibility, wheels/passenger/blob
   re-pointing, boarding seat coords, paint. Persists the choice. */
function applyVehicle(id) {
  const def = VEHICLES[id] || VEHICLES.tuk1;
  PLAYER.activeVehicle = def.id;
  savePlayer();
  vehicle = VEHICLE_GROUPS[def.id];
  for (const k in VEHICLE_GROUPS) VEHICLE_GROUPS[k].visible = (k === def.id);
  const parts = vehParts(vehicle);
  vehWheels = ['F', 'L', 'R', 'FL', 'FR', 'RL', 'RR'].map((k) => parts.wheels[k]).filter(Boolean);
  if (parts.passenger) passenger = parts.passenger;
  if (parts.blob) vehBlob = parts.blob;
  PASS_SEAT = def.seat; PASS_GROUND = def.ground; PASS_MID = def.mid;
  hidePassenger();
  applyPaint();
  paintProfile();
  paintGarage();
}

/* ------------------------------------------------------------------ N6: garage + profile UI */
/* Profile row on the start screen: name (editable), wallet, shift count.
   `paintProfile` never clobbers the name field while the player is typing. */
function paintProfile() {
  const n = $('pname');
  if (n && document.activeElement !== n && n.value !== PLAYER.name) n.value = PLAYER.name;
  const w = $('pwallet'); if (w) w.textContent = PLAYER.wallet;
  const s = $('pshifts'); if (s) s.textContent = PLAYER.shifts;
  const gw = $('gwallet'); if (gw) gw.textContent = PLAYER.wallet;
}
/* Garage list: paints + vehicles, rebuilt on every open/purchase so prices,
   owned state and the active item always match PLAYER. */
function paintGarage() {
  const pl = $('paint-list');
  if (pl) {
    pl.innerHTML = '';
    for (const p of PAINTS) {
      const owned = PLAYER.colors.indexOf(p.id) >= 0;
      const active = PLAYER.activeColor === p.id;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gitem' + (active ? ' on' : '');
      b.innerHTML = '<span class="swatch" style="background:' + p.css + '"></span>' +
        '<span class="gname">' + p.name + '</span>' +
        '<span class="gprice">' + (active ? 'مختار ✓' : owned ? 'اختار' : p.price + ' ج') + '</span>';
      b.addEventListener('click', () => buyPaint(p.id));
      pl.appendChild(b);
    }
  }
  /* 2026-12-18 — upgrades list (built the same way as paints/vehicles). */
  const ul = $('upgrade-list');
  if (ul) {
    ul.innerHTML = '';
    for (const k of ['seats', 'meter', 'rep', 'horn', 'tank', 'eco']) {
      const u = UPGRADES[k];
      const lv = upLevel(k);
      const max = u.prices.length;
      const price = upPrice(k);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gitem up' + (lv >= max ? ' on' : '');
      b.innerHTML = '<span class="gname">' + u.name + ' <b class="ulv">' + lv + '/' + max + '</b></span>' +
        '<span class="gdesc">' + u.desc + '</span>' +
        '<span class="gprice">' + (price === null ? 'خالص ✓' : price + ' ج') + '</span>';
      b.addEventListener('click', () => buyUpgrade(k));
      ul.appendChild(b);
    }
  }
  const vl = $('vehicle-list');
  if (vl) {
    vl.innerHTML = '';
    for (const k of ['tuk1', 'tuk2', 'taxi']) {
      const v = VEHICLES[k];
      const owned = PLAYER.owned.indexOf(k) >= 0;
      const active = PLAYER.activeVehicle === k;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gitem v' + (active ? ' on' : '');
      b.innerHTML = '<span class="gname">' + v.name + '</span>' +
        '<span class="gdesc">' + v.desc + ' · السرعة ×' + v.speedMult + ' · اللف ×' + v.steerMult + '</span>' +
        '<span class="gprice">' + (active ? 'بتسوق بيه ✓' : owned ? 'اختار' : v.price + ' ج') + '</span>';
      b.addEventListener('click', () => buyVehicle(k));
      vl.appendChild(b);
    }
  }
  paintProfile();
}
/* Garage feedback goes to the #gmsg line inside the garage card — the toast
   sits under the overlay (z-index) and would be invisible while shopping. */
function garageMsg(t, bad) {
  const m = $('gmsg');
  if (m) { m.textContent = t; m.classList.toggle('bad', !!bad); }
}
function buyPaint(id) {
  const p = PAINTS.find((x) => x.id === id);
  if (!p) return;
  if (PLAYER.colors.indexOf(id) < 0) {
    if (PLAYER.wallet < p.price) {
      garageMsg('مش معاك فلوس كفاية — اللون ده بـ ' + p.price + ' ج ومعاك ' + PLAYER.wallet + ' ج. كمّل شيفتات!', true);
      blip(180);
      return;
    }
    PLAYER.wallet -= p.price;
    PLAYER.colors.push(id);
    garageMsg('اشتريت لون ' + p.name + ' بـ ' + p.price + ' ج — التوكتوك بقى ' + p.name + '!', false);
  } else {
    garageMsg('التوكتوك بقى ' + p.name + '.', false);
  }
  PLAYER.activeColor = id;
  savePlayer();
  applyPaint();
  paintGarage();
}
/* 2026-12-18 — buy the next level of an upgrade (wallet money only). */
function buyUpgrade(id) {
  const u = UPGRADES[id];
  if (!u) return;
  const lv = upLevel(id);
  const price = upPrice(id);
  if (price === null) { garageMsg(u.name + ' على أعلى مستوى.', false); return; }
  if (PLAYER.wallet < price) {
    garageMsg('مش معاك فلوس كفاية — ' + u.name + ' المستوى الجديد بـ ' + price + ' ج ومعاك ' + PLAYER.wallet + ' ج. كمّل شيفتات!', true);
    blip(180);
    return;
  }
  PLAYER.wallet -= price;
  PLAYER.upgrades[id] = lv + 1;
  savePlayer();
  paintGarage();
  garageMsg('اترقّى: ' + u.name + ' بقى مستوى ' + (lv + 1) + '/' + u.prices.length + ' — خدت ' + price + ' ج من المحفظة.', false);
  sfxJingle();
}
function buyVehicle(id) {
  const v = VEHICLES[id];
  if (!v) return;
  let bought = false;
  if (PLAYER.owned.indexOf(id) < 0) {
    if (PLAYER.wallet < v.price) {
      garageMsg('مش معاك فلوس كفاية — ' + v.name + ' بـ ' + v.price + ' ج ومعاك ' + PLAYER.wallet + ' ج. كمّل شيفتات!', true);
      blip(180);
      return;
    }
    PLAYER.wallet -= v.price;
    PLAYER.owned.push(id);
    bought = true;
  }
  applyVehicle(id); /* also saves PLAYER, including the purchase */
  garageMsg(bought
    ? 'مبروك! اشتريت ' + v.name + ' بـ ' + v.price + ' ج — وبتسوق بيه دلوقتي.'
    : 'بتسوق دلوقتي بـ ' + v.name + '.', false);
}
$('garage-open').addEventListener('click', () => { paintGarage(); garageMsg('', false); $('garage').classList.remove('hidden'); });
$('garage-open-pause').addEventListener('click', () => { paintGarage(); garageMsg('', false); $('garage').classList.remove('hidden'); });
$('garage-close').addEventListener('click', () => $('garage').classList.add('hidden'));
$('pname').addEventListener('change', () => {
  const v = $('pname').value.trim();
  PLAYER.name = v ? v.slice(0, 20) : 'أسطى';
  savePlayer();
  paintProfile();
});
/* Init: restore the saved vehicle + paint before the first frame. */
applyVehicle(PLAYER.activeVehicle);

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

const CAR_COLS = [0xdfe6ee, 0xe8dfc8, 0xcfe0d6, 0xd9534f, 0x2f6fb0, 0x8d8f96, 0xd9a13c, 0x6d7f6a, 0x3a6a6a, 0x5a3a3a, 0x4a5a3a]; /* Phase 3: +3 dusty colours */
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
/* people-street.js — عربيات الشارع والموتوسيكلات (6 عربيات + 4 موتوسيكلات
   في نفس الـ fleet، فالموتوسيكلات بتدخل المرور لوحدها) */
const street = createStreetCars({ scene, count: CAR_N });
for (let i = 0; i < CAR_N; i++) street.autoAssign(i);
carMesh.visible = false;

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
/* Phase 5 — ped limbs (walk cycle): place one leg/arm instance with its
   pivot at the hip/shoulder. `lat` is the sideways offset from the body
   centreline (right = (-cos ang, sin ang)); `swing` is the forward/back
   pitch about the limb's own lateral axis, so the rotation order is YXZ
   (yaw first, then pitch in the facing frame). Order is restored so the
   shared dummy behaves exactly as setInst expects afterwards. */
function setLimb(mesh, i, x, y, z, ang, swing, scaleY, sxz, lat) {
  const la = lat || 0;
  dummy.position.set(x - Math.cos(ang) * la, y, z + Math.sin(ang) * la);
  dummy.rotation.order = 'YXZ';
  dummy.rotation.set(swing, ang, 0);
  dummy.scale.set(sxz || 1, scaleY || 1, sxz || 1);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
  dummy.rotation.order = 'XYZ';
}
for (let i = 0; i < CAR_N; i++) {
  _cc.setHex(pick(CAR_COLS)).multiplyScalar(rand(0.85, 1.1));
  carMesh.setColorAt(i, _cc);
}
carMesh.instanceColor.needsUpdate = true;

/* AI traffic — Phase 5: cars drive on the road graph, not on one street
   polyline. `node`/`ei`/`d` are the graph position (edge ei out of node,
   metres along it); `li`/`d`/`dir` stay only as the fallback when
   ROAD_GRAPH failed to load. `factor` scales the per-class speed.
   Cars start unplaced (node -1, hidden) and are placed on their first
   update, out of the player's view. `carUTurns` counts dead-end
   turn-arounds (dev hook only — a car should almost never need one). */
let carUTurns = 0;
const cars = [];
for (let i = 0; i < 22; i++) {
  const li = pick(drivable);
  cars.push({ idx: i, li, d: rand(0, lineLen[li].total), speed: rand(4, 8), dir: Math.random() < 0.5 ? 1 : -1, node: -1, ei: -1, factor: rand(0.85, 1.15), lane: 2.2, snapAng: true, x: undefined, z: undefined, ang: 0 });
  street.hide(i);
}
carMesh.instanceMatrix.needsUpdate = true;
let PARK_N = 0;
const parked = []; /* parked-car positions, for collision + dev hooks */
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
    street.draw(slot, c[0], c[1], c[2]);
    /* people-street.js — the parked box follows the parked vehicle's real
       size: a pickup (4.80 m) blocks like a pickup, a parked moto is easy
       to pass beside. info() must be read BEFORE slot++ (it is the slot
       that was just drawn). */
    const info = street.info(slot);
    const L = info.ty.def.L, Wd = info.ty.def.W;
    slot++; PARK_N++;
    parked.push({ x: c[0], z: c[1], ang: c[2], type: info.ty.def.id, L, W: Wd });
    /* parked cars collide like buildings: an OBB so updatePlayer's obbPush
       shoves the player out (and slows them) instead of driving through.
       Length along its forward axis.
       NOTE the sin sign: setInst rotates with THREE rotation.y, whose
       local->world map is the mirror of the building P-convention that
       obbPush/inObb assume, so o.sin = -sin(ang) here. */
    const po = { x: c[0], z: c[1], hw: Wd / 2 + 0.08, hd: L / 2 + 0.05, cos: Math.cos(c[2]), sin: -Math.sin(c[2]), h: 1.5 };
    obbs.push(po); bAdd(po);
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
/* Phase 5 — walk cycle limbs: two instanced meshes (2 instances per ped).
   Each limb box is built with its pivot at the top (hip/shoulder) so a
   pitch rotation swings it like a real leg/arm. Same instancing rules as
   the bodies — no per-ped Mesh, 2 extra draw calls total. */
const legB = newBuf(true);
boxInto(legB, 0, -0.26, 0, 0.15, 0.52, 0.15, 0xffffff);
const legMesh = new THREE.InstancedMesh(toGeom(legB), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), PED_N * 2);
legMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
legMesh.frustumCulled = false;
scene.add(legMesh);
const armB = newBuf(true);
boxInto(armB, 0, -0.21, 0, 0.12, 0.42, 0.12, 0xffffff);
const armMesh = new THREE.InstancedMesh(toGeom(armB), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), PED_N * 2);
armMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
armMesh.frustumCulled = false;
scene.add(armMesh);
/* people-street.js — رجالة وستات وأطفال (6 أشكال). texFace is reused as-is
   (same 7-cell face atlas), so the old faces stay. The old ped/leg/arm/head
   meshes below stay in the scene but hidden — their init + colour code is
   untouched. */
const people = createPeople({ scene, count: PED_N, faceTex: texFace });
for (let i = 0; i < PED_N; i++) people.autoAssign(i);
pedMesh.visible = false; legMesh.visible = false; armMesh.visible = false;
for (const m of headMeshes) m.visible = false;
const HEAD_TINTS = [0xffffff, 0xf2ddd0, 0xe8c8a8, 0xdfc0a0];
for (let i = 0; i < PED_N; i++) {
  _cc.setHex(pick(PED_COLS));
  pedMesh.setColorAt(i, _cc);
  /* limbs take the body colour, legs a shade darker (trousers). */
  _cc.multiplyScalar(0.75);
  legMesh.setColorAt(2 * i, _cc);
  legMesh.setColorAt(2 * i + 1, _cc);
  _cc.multiplyScalar(1 / 0.75);
  armMesh.setColorAt(2 * i, _cc);
  armMesh.setColorAt(2 * i + 1, _cc);
  for (const m of headMeshes) m.setColorAt(i, new THREE.Color(0xffffff));
  setInst(pedMesh, i, 0, -3000, 0);
  for (const m of headMeshes) setInst(m, i, 0, -3000, 0);
  setLimb(legMesh, 2 * i, 0, -3000, 0, 0, 0, 1, 1, 0);
  setLimb(legMesh, 2 * i + 1, 0, -3000, 0, 0, 0, 1, 1, 0);
  setLimb(armMesh, 2 * i, 0, -3000, 0, 0, 0, 1, 1, 0);
  setLimb(armMesh, 2 * i + 1, 0, -3000, 0, 0, 0, 1, 1, 0);
}
pedMesh.instanceColor.needsUpdate = true;
legMesh.instanceColor.needsUpdate = true;
armMesh.instanceColor.needsUpdate = true;
legMesh.instanceMatrix.needsUpdate = true;
armMesh.instanceMatrix.needsUpdate = true;
for (const m of headMeshes) m.instanceColor.needsUpdate = true;
const peds = [];
for (let i = 0; i < PED_N; i++) {
  const li = pick(drivable);
  /* face = atlas variant (fixed per ped), scaleY = height, girth = width,
     phase = walk-cycle phase. flee/fleeT/x/z are the Phase 2 fields. */
  /* cross/crossFrom/crossTo/crossCd are the Phase 5 crossing state:
     cross = progress 0..1 across the road (0 = on the sidewalk),
     crossFrom/crossTo = the sidewalk sides, crossCd = cooldown before
     the ped may start another crossing. */
  peds.push({ idx: i, li, d: rand(0, lineLen[li].total), speed: rand(0.6, 1.3), dir: Math.random() < 0.5 ? 1 : -1, side: Math.random() < 0.5 ? 1 : -1, flee: 0, fleeT: 0, cross: 0, crossFrom: 1, crossTo: -1, crossCd: rand(0, 10), x: undefined, z: undefined, face: (Math.random() * FACE_VARIANTS) | 0, scaleY: rand(0.86, 1.14), girth: rand(0.9, 1.15), phase: rand(0, TAU) });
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
/* people-street.js — عربية الشرطة من نفس عيلة العربيات الستة (كورولا بيضا +
   شريط كحلي + بار نور أحمر/أزرق). The old policeMesh stays hidden. */
const policeCars = createPoliceCars({ scene, count: POLICE_N });
policeMesh.visible = false;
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
  for (const po of police) { policeCars.hide(po.idx); po.x = 0; po.z = -3000; po.path = []; po.pi = 0; }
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
/* One world marker per waiting passenger (green ring+pin, same look as the
   old single pickup marker). markPickup is retired — the pool uses these. */
const markWait = [makeMarker(0x7ee0a8), makeMarker(0x7ee0a8), makeMarker(0x7ee0a8), makeMarker(0x7ee0a8), makeMarker(0x7ee0a8)]; /* 5 waiting passengers */
markWait.forEach(m => { m.visible = false; });
function hideWaitingMarkers() { for (const m of markWait) { m.visible = false; m.scale.setScalar(1); } }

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
   Task 4 (2026-12-16) — three more buildings, same projection; CORRECTED
   by the pin fix (2026-12-17, Ahmed's own map screenshots — see below):
   - ألبان مشعل (SE corner of the complex, south face on Adel El-Refaey):
     pin 30.977249,31.17158 → x=313.0, z=-536.0 (verified:true); model
     centre (315.5,-536.1). ديدوسيا is its own unit on the same face,
     ~27 m west: pin 30.977249,31.171297 → x=286.0, z=-536.0
     (verified:true), model centre (286,-536). The old "one building,
     Dedosya above the dairy" model (Meta Places pin) was WRONG.
   - مطعم الاسناوي (Ahmed's coords 30.975578,31.173449):
     x=(0.005149)*95430=491.4, z=(-0.003178)*110540=-351.3; building centre
     (489,-345), front on the unnamed side street off شارع الجيش. (Centre
     shifted ~2 m off the pin so the NW corner clears El Geish's edge.)
   - سوبر ماركت فتح الله (Ahmed's coords 30.958246,31.168156):
     x=(-0.000144)*95430=-13.7, z=(0.014154)*110540=1564.6; building centre
     (-17.5,1572.5), front on شارع وابور النور. (Centre shifted ~8 m south
     of the pin so the NE corner clears the road's bend.)
   Pin fix (2026-12-17, Ahmed's map screenshots + his own words):
   - C Square cafe (north face, fronting Omar Ibn El-Khattab): pin
     30.97752,31.17137 → x=293.0, z=-566.0 (verified:true); model centre
     (293,-560). Dota restaurant, literally attached to C Square: pin
     30.97752,31.171486 → x=304.0, z=-566.0 (verified:true); model centre
     (304,-560). كنتاكي ('El Mahala Dabas', Dabas street block NE of the
     complex — NOT on Qawatli despite the list address): pin
     30.977991,31.171444 → x=300.0, z=-618.0 (verified:true); model centre
     (300,-618). Short manual شارع عادل الرفاعي stub [[260,-524],[340,-524]]
     added to streets.js so the south face is drivable (OSM has no such way).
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
  deck: new THREE.MeshStandardMaterial({ color: 0x8a8d92, roughness: 0.8 }),
  glowWarm: new THREE.MeshBasicMaterial({ color: 0xffd27a }),
  glowWhite: new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
  /* POI merge (2026-12-17): category colours for the new models */
  green: new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.6 }),
  red: new THREE.MeshStandardMaterial({ color: 0xb03a2e, roughness: 0.6 }),
  orange: new THREE.MeshStandardMaterial({ color: 0xc85a2a, roughness: 0.6 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.95 })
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
/* Real-name sign text (2026-12-17): Ahmed's real places carry their REAL
   name on the sign band. Generic category words (محل/مطعم/سوبر ماركت/...)
   stay OFF every building texture — only real names on real places. */
function lmSign(g, w, h, text, fg) {
  g.fillStyle = fg || '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = Math.floor(h * 0.7);
  const setF = () => { g.font = 'bold ' + size + 'px Arial, "Noto Sans Arabic", sans-serif'; };
  setF();
  const maxW = w * 0.92;
  while (size > 10 && g.measureText(text).width > maxW) { size = Math.floor(size * 0.9); setF(); }
  g.fillText(text, w / 2, h / 2 + size * 0.05);
}

function lmObb(x, z, hw, hd, ang, h) {
  const o = { x, z, hw, hd, cos: Math.cos(ang || 0), sin: Math.sin(ang || 0), h: h || 10 };
  obbs.push(o); bAdd(o);
}

/* 1 — مول الشيشيني: 3-storey glass podium + residential towers behind + navy sign board with the real name (names restored 2026-12-17) */
scene.add(boxMesh(64, 2, 40, LM.concrete, 21.8, 1, -603.2));
scene.add(boxMesh(60, 14, 36, LM.glass, 21.8, 7, -603.2));
scene.add(boxMesh(62, 1, 38, LM.concrete, 21.8, 14.5, -603.2));
for (const tx of [-0.2, 21.8, 43.8]) scene.add(boxMesh(16, 30, 16, LM.white, tx, 15, -633.2));
lmSignPlane(32, 7.5, lmTextTex(512, 128, (g, w, h) => {
  g.fillStyle = '#0a1f4d'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'مول الشيشيني', '#ffffff');
}), 21.8, 11.5, -603.2 + 18.3, 0);
lmObb(21.8, -618, 32, 40, 0, 30);
/* P9 — illuminated pylon sign at the mall forecourt + glow strip on the
   podium top edge, so the mall reads from far down the street at dusk */
scene.add(boxMesh(1.5, 20, 1.5, LM.steel, 50, 10, -582));
scene.add(boxMesh(8, 4.5, 1, LM.steel, 50, 21, -582));
lmSignPlane(7.5, 2, lmTextTex(512, 128, (g, w, h) => {
  g.fillStyle = '#0a1f4d'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'الشيشيني', '#ffffff');
}), 50, 21, -581.4, 0);
scene.add(boxMesh(62, 0.18, 0.1, LM.glowWarm, 21.8, 14.5, -584.1));

/* 2 — محطة القطار: elevated platform + iconic white sign board on two poles (hall facade NOT modelled) — board with the real name (names restored 2026-12-17) */
scene.add(boxMesh(44, 1.2, 10, LM.concrete, 66.8, 0.6, 375.8));
scene.add(boxMesh(44, 0.8, 0.6, LM.white, 66.8, 1.6, 375.8 + 4.7));
scene.add(boxMesh(6, 3, 4, LM.white, 66.8 + 14, 2.7, 375.8 - 2));
scene.add(cylMesh(0.12, 9, LM.steel, 66.8 - 4, 5.7, 375.8 - 3));
scene.add(cylMesh(0.12, 9, LM.steel, 66.8 + 4, 5.7, 375.8 - 3));
lmSignPlane(14, 4.3, lmTextTex(512, 160, (g, w, h) => {
  g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'محطة القطار', '#20242a');
}), 66.8, 7.8, 375.8 - 3, 0);
/* P9 — glow strip under the station sign so it reads at dusk */
scene.add(boxMesh(14, 0.15, 0.15, LM.glowWarm, 66.8, 5.5, 375.8 - 2.9));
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
/* P9 — gate sign board with the real name + glow strips on the canopy edges so the terminal reads at dusk */
lmSignPlane(8, 1.5, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#1f4fa0'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'الموقف الجديد', '#ffffff');
}), -1936.2, 6.2, 1739.0, Math.PI / 2);
for (const cz of [1695.3, 1725.3]) scene.add(boxMesh(72, 0.14, 0.14, LM.glowWarm, -2025.1, 4.35, cz + 4.9));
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
scene.add(boxMesh(5.0, 0.15, 5.0, LM.glowWarm, 1182.1 + 24, 22.4, -1151.0 - 8)); // P9 lit band over the balcony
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
/* P9 — lit rims over the minaret balconies */
scene.add(cylMesh(3.1, 0.15, LM.glowWarm, -573, 22.4, -98));
scene.add(cylMesh(3.1, 0.15, LM.glowWarm, -573, 27.4, -98));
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
  scene.add(boxMesh(6, 2, 1, LM.glowWhite, 420 + fx, 28, 1320 + fz)); // P9 lit floodlight heads
}
for (const tx of [350, 395, 440, 485]) {
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(8, 12, 55, 14), LM.concrete);
  tower.position.set(tx, 27.5, 1415); scene.add(tower);
}
/* P9 — scoreboard on the south stand so the stadium reads as a stadium (real name on the board) */
scene.add(boxMesh(1, 4, 1, LM.steel, 420 - 9, 14, 1375));
scene.add(boxMesh(1, 4, 1, LM.steel, 420 + 9, 14, 1375));
scene.add(boxMesh(20, 8, 1, LM.roofDark, 420, 17, 1375));
lmSignPlane(18, 6, lmTextTex(512, 160, (g, w, h) => {
  g.fillStyle = '#101418'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'ستاد غزل المحلة', '#f4f4f4');
}), 420, 17, 1375.6, 0);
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
/* P9 — glowing halos behind the clock faces so the tower reads at dusk */
scene.add(cylMesh(2.9, 0.08, LM.glowWhite, 353.1, 66, 1260.2 + 3.55, Math.PI / 2));
scene.add(cylMesh(2.9, 0.08, LM.glowWhite, 353.1, 66, 1260.2 - 3.55, Math.PI / 2));
scene.add(cylMesh(2.9, 0.08, LM.glowWhite, 353.1 + 3.55, 66, 1260.2, 0, 0, Math.PI / 2));
scene.add(cylMesh(2.9, 0.08, LM.glowWhite, 353.1 - 3.55, 66, 1260.2, 0, 0, Math.PI / 2));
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
/* P9 — two lamp posts so the square reads at dusk */
for (const [lx, lz] of [[180, 190], [240, 230]]) {
  scene.add(cylMesh(0.12, 5, LM.steel, lx, 2.5, lz));
  scene.add(boxMesh(0.8, 0.4, 0.8, LM.glowWarm, lx, 5.2, lz));
}

/* 9 — ميدان الشون + Reza Hafez flyover: elevated deck on red-white-black banded pillars (road under stays drivable) */
scene.add(boxMesh(14.5, 1.2, 180, LM.deck, -524.9, 8, 851.2));
for (const pz of [851.2 - 72, 851.2 - 36, 851.2, 851.2 + 36, 851.2 + 72]) {
  scene.add(cylMesh(1.3, 2.6, new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.8 }), -524.9, 1.3, pz, 0, 0, 0, 12));
  scene.add(cylMesh(1.3, 2.6, new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8 }), -524.9, 3.9, pz, 0, 0, 0, 12));
  scene.add(cylMesh(1.3, 2.6, new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.8 }), -524.9, 6.5, pz, 0, 0, 0, 12));
}
/* P9 — light strips along both deck edges */
scene.add(boxMesh(0.3, 0.2, 180, LM.glowWarm, -524.9 - 7.1, 8.7, 851.2));
scene.add(boxMesh(0.3, 0.2, 180, LM.glowWarm, -524.9 + 7.1, 8.7, 851.2));

/* 10 — محطة منشية البكري (APPROXIMATE coords): small run-down halt, low platform + basic shelter */
scene.add(boxMesh(30, 1, 6, LM.concrete, -1488.7, 0.5, 2398.7));
for (const [px, pz] of [[-3, -1.5], [3, -1.5], [-3, 1.5], [3, 1.5]]) scene.add(cylMesh(0.1, 2.6, LM.steel, -1488.7 + px, 1.3, 2398.7 + pz));
scene.add(boxMesh(8, 0.3, 4, LM.steel, -1488.7, 2.7, 2398.7));
/* P9 — station sign board with the real name hanging under the shelter roof */
lmSignPlane(8, 1.6, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'منشية البكري', '#20242a');
}), -1488.7, 1.9, 2398.7 - 2.2, 0);
lmObb(-1488.7, 2398.7, 15, 3, 0, 2);

/* 11 — ألبان مشعل (pin fix, 2026-12-17; Ahmed's map screenshots). Dairy at
   the SE corner of the complex (pin 313,-536, verified:true), south face on
   Adel El-Refaey. The old model had ديدوسيا above the dairy — WRONG: the
   workspace is its own unit ~27 m west (model 19). This building is now
   the dairy shop + apartments above; shop front faces +z (south). */
scene.add(boxMesh(16, 9.7, 12, LM.white, 315.5, 4.85, -536.1));
scene.add(boxMesh(16.6, 0.4, 12.6, LM.concrete, 315.5, 9.9, -536.1)); // roof cornice
scene.add(boxMesh(15, 1.0, 0.35, LM.blue, 315.5, 3.1, -529.95)); // shop fascia band
scene.add(boxMesh(2.0, 2.6, 0.15, LM.roofDark, 315.5, 1.3, -530.0)); // shop door
for (const wx of [311.5, 319.5]) scene.add(boxMesh(3.2, 2.0, 0.15, LM.glass, wx, 1.4, -530.0)); // shop windows
scene.add(boxMesh(15.5, 0.18, 1.3, LM.brick, 315.5, 4.05, -529.55)); // shop awning
scene.add(boxMesh(15, 0.15, 0.15, LM.glowWarm, 315.5, 3.85, -529.5)); // P9 lit strip under the awning
for (const wx of [310, 313.5, 317.5, 321]) scene.add(boxMesh(2.2, 1.6, 0.15, LM.glass, wx, 5.2, -530.0)); // 1st-floor windows
for (const wx of [310, 321]) scene.add(boxMesh(2.2, 1.6, 0.15, LM.glass, wx, 8.3, -530.0)); // 2nd-floor outer windows
scene.add(cylMesh(0.9, 1.6, LM.steel, 312, 10.9, -538)); // roof water tank
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 319, 10.3, -534)); // roof AC unit
for (const cx of [313.6, 317.4]) scene.add(cylMesh(0.35, 0.9, LM.white, cx, 0.45, -529.3)); // milk churns by the door
lmSignPlane(11, 1.8, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#1f4fa0'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'ألبان مشعل', '#ffffff');
}), 315.5, 3.1, -529.6, 0);
lmObb(315.5, -536.1, 8, 6, 0, 10);

/* 12 — مطعم الاسناوي (Ahmed's coords), Task 4. Restaurant on the unnamed
   side street just north of شارع الجيش (street is NORTH of the building,
   so the sign + terrace face -z). Warm stone front, red-brown band and
   awning, two terrace tables with parasols on the sidewalk. */
scene.add(boxMesh(18, 6.5, 12, LM.stone, 489, 3.25, -345));
scene.add(boxMesh(18.5, 0.4, 12.5, LM.roofDark, 489, 6.7, -345)); // roof slab
scene.add(boxMesh(18, 3.2, 0.4, LM.brick, 489, 1.6, -351.1)); // ground-floor band
scene.add(boxMesh(2.2, 2.6, 0.15, LM.roofDark, 489, 1.3, -351.35)); // door
for (const wx of [483, 495]) scene.add(boxMesh(3.0, 2.0, 0.15, LM.glass, wx, 1.6, -351.35)); // windows
scene.add(boxMesh(18, 0.18, 1.5, LM.brick, 489, 3.5, -351.6)); // awning
scene.add(boxMesh(18, 0.15, 0.15, LM.glowWarm, 489, 3.35, -351.6)); // P9 lit strip under the awning
for (const [tx, tz] of [[481.5, -353.5], [496.5, -353.5]]) { // terrace tables + parasols
  scene.add(cylMesh(0.06, 0.75, LM.steel, tx, 0.38, tz));
  scene.add(cylMesh(0.7, 0.08, LM.white, tx, 0.78, tz));
  const lmPara = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.7, 10), LM.brick);
  lmPara.position.set(tx, 2.0, tz); scene.add(lmPara);
  scene.add(cylMesh(0.05, 1.4, LM.steel, tx, 1.3, tz));
}
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 485, 7.1, -348)); // roof AC unit
lmSignPlane(15, 2.8, lmTextTex(640, 128, (g, w, h) => {
  g.fillStyle = '#8d2f2f'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'الاسناوي', '#ffffff');
}), 489, 5.0, -351.25, Math.PI);
lmSignPlane(6, 1.8, lmTextTex(320, 96, (g, w, h) => {
  g.fillStyle = '#8d2f2f'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'الاسناوي', '#ffffff');
}), 498.15, 4.9, -345, Math.PI / 2);
lmObb(489, -345, 9, 6, 0, 7);

/* 13 — سوبر ماركت فتح الله (Ahmed's coords), Task 4. Supermarket on
   شارع وابور النور (street is NORTH of the building, so the sign + glass
   front face -z). Big white box, blue sign fascia, glass shopfront. */
scene.add(boxMesh(20, 6.5, 14, LM.white, -17.5, 3.25, 1572.5));
scene.add(boxMesh(20.5, 0.4, 14.5, LM.roofDark, -17.5, 6.7, 1572.5)); // roof slab
scene.add(boxMesh(19, 2.2, 0.4, LM.blue, -17.5, 5.0, 1565.4)); // sign fascia band
for (const wx of [-26, -22.5, -12.5, -9]) scene.add(boxMesh(3.0, 2.6, 0.15, LM.glass, wx, 1.8, 1565.4)); // glass front
scene.add(boxMesh(2.4, 2.8, 0.15, LM.roofDark, -17.5, 1.4, 1565.4)); // door
scene.add(boxMesh(20, 0.18, 1.6, LM.blue, -17.5, 3.6, 1564.8)); // awning
scene.add(boxMesh(20, 0.15, 0.15, LM.glowWarm, -17.5, 3.45, 1564.8)); // P9 lit strip under the awning
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, -23, 7.1, 1570)); // roof AC unit
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, -12, 7.1, 1575)); // roof AC unit
lmSignPlane(16, 2.4, lmTextTex(768, 112, (g, w, h) => {
  g.fillStyle = '#1f4fa0'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'فتح الله', '#ffffff');
}), -17.5, 5.0, 1565.1, Math.PI);
lmSignPlane(6, 1.8, lmTextTex(320, 96, (g, w, h) => {
  g.fillStyle = '#1f4fa0'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'فتح الله', '#ffffff');
}), -7.35, 5.0, 1572.5, Math.PI / 2);
lmObb(-17.5, 1572.5, 10, 7, 0, 7);

/* 14 — مطاعم البغل الكبرى (POI merge, 2026-12-17; OSM fast_food pin).
   Researched: a famous baladi foul/ta'ameya house — started as a small
   cart in El Mahalla (1939), now a chain; busy, modest, open 24 h, with
   tables out on the street. No photo of THIS branch's facade was found,
   so the facade is a researched-informed archetype in the chain's warm
   red/orange: 2-storey stone front, red sign band with the real name, red
   awning, glazed takeaway front, street tables with red parasols.
   The pin sits 2.1 m from شارع الجيش's edge (the diagonal street EAST
   of the pin), so the model centre is 11.5 m WEST of the pin (682) with
   its front facing +x (east, toward the street) — same shift precedent
   as Esnawy/Fathallah. */
scene.add(boxMesh(12, 7, 18, LM.stone, 682, 3.5, -749.2));
scene.add(boxMesh(12.5, 0.4, 18.5, LM.roofDark, 682, 7.2, -749.2)); // roof slab
scene.add(boxMesh(0.4, 3.2, 18, LM.brick, 688.1, 1.6, -749.2)); // ground-floor band
scene.add(boxMesh(0.15, 2.6, 2.2, LM.roofDark, 688.2, 1.3, -749.2)); // door
for (const wz of [-754, -744]) scene.add(boxMesh(0.15, 2.0, 3.0, LM.glass, 688.2, 1.6, wz)); // takeaway windows
scene.add(boxMesh(1.6, 0.18, 18, LM.red, 688.8, 3.6, -749.2)); // red awning
scene.add(boxMesh(0.15, 0.15, 18, LM.glowWarm, 688.9, 3.45, -749.2)); // lit strip under the awning
for (const wz of [-756, -752, -748, -744]) scene.add(boxMesh(0.15, 1.6, 2.2, LM.glass, 688.2, 5.4, wz)); // upper windows
for (const [tx, tz] of [[692, -755], [692, -749.2], [692, -743.5]]) { // street tables + red parasols
  scene.add(cylMesh(0.06, 0.75, LM.steel, tx, 0.38, tz));
  scene.add(cylMesh(0.7, 0.08, LM.white, tx, 0.78, tz));
  const lmPara = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.7, 10), LM.red);
  lmPara.position.set(tx, 2.0, tz); scene.add(lmPara);
  scene.add(cylMesh(0.05, 1.4, LM.steel, tx, 1.3, tz));
}
scene.add(cylMesh(0.9, 1.6, LM.steel, 679, 8.2, -752)); // roof water tank
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 685, 7.6, -745)); // roof AC unit
lmSignPlane(15, 2.4, lmTextTex(640, 112, (g, w, h) => {
  g.fillStyle = '#b03a2e'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'مطاعم البغل', '#ffffff');
}), 688.3, 5.2, -749.2, Math.PI / 2);
lmObb(682, -749.2, 6, 9, 0, 7);

/* 15 — كافيتريا الزعيم (POI merge, 2026-12-17; OSM cafe pin on شارع الثورة).
   No reference for this cafe's look was found (web results are other
   towns' الزعيم cafes), so this is a clean cafe archetype in category
   colours: cream walls, green fascia band + green awning, glazed front,
   outdoor tables with green parasols. Front faces -z (north, toward the
   street). Model centre = pin. */
scene.add(boxMesh(16, 6.5, 10, LM.cream, 62.4, 3.25, 707.3));
scene.add(boxMesh(16.5, 0.4, 10.5, LM.roofDark, 62.4, 6.7, 707.3)); // roof slab
scene.add(boxMesh(16, 3.2, 0.4, LM.green, 62.4, 1.6, 702.1)); // ground-floor band
scene.add(boxMesh(2.2, 2.6, 0.15, LM.roofDark, 62.4, 1.3, 702.0)); // door
for (const wx of [56, 69]) scene.add(boxMesh(3.0, 2.0, 0.15, LM.glass, wx, 1.6, 702.0)); // windows
scene.add(boxMesh(16, 0.18, 1.5, LM.green, 62.4, 3.6, 701.5)); // green awning
scene.add(boxMesh(16, 0.15, 0.15, LM.glowWarm, 62.4, 3.45, 701.5)); // lit strip under the awning
for (const [tx, tz] of [[57, 699.5], [68, 699.5]]) { // outdoor tables + green parasols
  scene.add(cylMesh(0.06, 0.75, LM.steel, tx, 0.38, tz));
  scene.add(cylMesh(0.7, 0.08, LM.white, tx, 0.78, tz));
  const lmPara = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.7, 10), LM.green);
  lmPara.position.set(tx, 2.0, tz); scene.add(lmPara);
  scene.add(cylMesh(0.05, 1.4, LM.steel, tx, 1.3, tz));
}
scene.add(cylMesh(0.9, 1.6, LM.steel, 58, 7.6, 709)); // roof water tank
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 67, 7.1, 705)); // roof AC unit
lmSignPlane(12, 2.0, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#2e8b57'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'كافيتريا الزعيم', '#ffffff');
}), 62.4, 5.0, 702.0, Math.PI);
lmObb(62.4, 707.3, 8, 5, 0, 7);

/* 16 — أولاد رجب (POI merge, 2026-12-17; OSM supermarket pin).
   Researched: one of Egypt's biggest supermarket chains (75 branches).
   No photo of the Mahalla branch's facade was found, so this is a chain-
   colour archetype: big white box, blue fascia + blue awning, wide glass
   front, red trim stripe under the fascia. The pin sits 1.2 m from
   شارع 23 يوليو's edge (the wide diagonal street WEST of the pin), so the
   model centre is ~13 m EAST of the pin (854) with its front facing -x
   (west, toward the street). */
scene.add(boxMesh(12, 7, 16, LM.white, 854, 3.5, -712));
scene.add(boxMesh(12.5, 0.4, 16.5, LM.roofDark, 854, 7.2, -712)); // roof slab
scene.add(boxMesh(0.4, 2.2, 15, LM.blue, 847.9, 5.0, -712)); // sign fascia band
scene.add(boxMesh(0.4, 0.5, 15, LM.red, 847.9, 3.7, -712)); // red trim stripe
for (const wz of [-718, -714.5, -709.5, -706]) scene.add(boxMesh(0.15, 2.6, 3.0, LM.glass, 847.8, 1.8, wz)); // glass front
scene.add(boxMesh(0.15, 2.8, 2.4, LM.roofDark, 847.8, 1.4, -712)); // door
scene.add(boxMesh(1.6, 0.18, 16, LM.blue, 847.3, 3.6, -712)); // awning
scene.add(boxMesh(0.15, 0.15, 16, LM.glowWarm, 847.2, 3.45, -712)); // lit strip under the awning
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 851, 7.6, -716)); // roof AC unit
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 857, 7.6, -708)); // roof AC unit
lmSignPlane(13, 2.4, lmTextTex(576, 112, (g, w, h) => {
  g.fillStyle = '#1f4fa0'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'أولاد رجب', '#ffffff');
}), 847.6, 5.0, -712, -Math.PI / 2);
lmObb(854, -712, 6, 8, 0, 7);

/* 17 — ماركت القدس (POI merge, 2026-12-17; junction pin الجمهورية × المصرف,
   approximate — see tools/poi-review.json). The pin IS the junction, so the
   model sits on the NE corner: centre (-510, 2050), ~40 m NE of the pin
   (same shift precedent as Esnawy/Fathallah, larger here because the pin
   is on the asphalt and شارع عبد الواحد ابو الليف clips the corner
   further north). Clean supermarket archetype: white box, blue fascia +
   awning, glass front. Front faces +z (south, toward شارع عبد الحميد الجمل). */
scene.add(boxMesh(16, 6.5, 10, LM.white, -510, 3.25, 2050));
scene.add(boxMesh(16.5, 0.4, 10.5, LM.roofDark, -510, 6.7, 2050)); // roof slab
scene.add(boxMesh(15, 2.2, 0.4, LM.blue, -510, 5.0, 2055.1)); // sign fascia band
for (const wx of [-516, -510, -504]) scene.add(boxMesh(3.0, 2.6, 0.15, LM.glass, wx, 1.8, 2055.1)); // glass front
scene.add(boxMesh(2.4, 2.8, 0.15, LM.roofDark, -510, 1.4, 2055.1)); // door
scene.add(boxMesh(16, 0.18, 1.6, LM.blue, -510, 3.6, 2055.8)); // awning
scene.add(boxMesh(16, 0.15, 0.15, LM.glowWarm, -510, 3.45, 2055.8)); // lit strip under the awning
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, -515, 7.1, 2048)); // roof AC unit
lmSignPlane(12, 2.2, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#1f4fa0'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'ماركت القدس', '#ffffff');
}), -510, 5.0, 2055.4, 0);
lmObb(-510, 2050, 8, 5, 0, 7);

/* 18 — مستشفى المحلة الكبرى العام (POI merge, 2026-12-17; OSM hospital pin,
   شارع البحر / امتداد 6 أكتوبر). No photo of the building was found, so
   this is the institutional archetype the task allows: white/beige
   multi-block (main 13 m block + 9 m wing), glazed floor strips, entrance
   canopy, and a green-cross SYMBOL (two boxes + white backing — a shape,
   not text) on the west face. Front faces -x (west, toward شارع 23 يوليو,
   the nearest named road — the pin is ~65 m from any road, deep in the
   hospital grounds, like the stadium). Model centre = pin. */
scene.add(boxMesh(24, 13, 36, LM.white, 733.9, 6.5, -469.1)); // main block
scene.add(boxMesh(24.5, 0.5, 36.5, LM.concrete, 733.9, 13.2, -469.1)); // roof slab
scene.add(boxMesh(16, 9, 20, LM.concrete, 754, 4.5, -469.1)); // east wing
scene.add(boxMesh(16.5, 0.4, 20.5, LM.roofDark, 754, 9.2, -469.1)); // wing roof slab
for (const wy of [3.5, 7, 10.5]) scene.add(boxMesh(0.15, 1.4, 30, LM.glass, 721.8, wy, -469.1)); // glazed floor strips, west face
scene.add(boxMesh(0.4, 1.6, 20, LM.green, 721.8, 8.0, -469.1)); // green fascia band, west face
scene.add(boxMesh(0.2, 4.5, 4.5, LM.white, 721.7, 11.5, -469.1)); // cross backing panel
scene.add(boxMesh(0.25, 4, 1.2, LM.green, 721.6, 11.5, -469.1)); // cross, vertical bar
scene.add(boxMesh(0.25, 1.2, 4, LM.green, 721.6, 11.5, -469.1)); // cross, horizontal bar
scene.add(boxMesh(6, 0.3, 10, LM.canopy, 719, 3.4, -469.1)); // entrance canopy
for (const cz of [-473, -465]) scene.add(cylMesh(0.15, 3.4, LM.steel, 716.5, 1.7, cz)); // canopy columns
scene.add(boxMesh(2.4, 2.8, 0.15, LM.roofDark, 721.9, 1.4, -469.1)); // entrance door
scene.add(cylMesh(0.9, 1.6, LM.steel, 728, 14.1, -478)); // roof water tank
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 740, 13.6, -460)); // roof AC unit
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 754, 9.6, -462)); // wing AC unit
/* Hospital name on the west fascia band (names restored 2026-12-17;
   the hospital had no sign plane before — green cross symbol only) */
lmSignPlane(12, 1.6, lmTextTex(640, 96, (g, w, h) => {
  g.fillStyle = '#2e8b57'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'مستشفى المحلة العام', '#ffffff');
}), 721.55, 8.0, -469.1, -Math.PI / 2);
lmObb(733.9, -469.1, 12, 18, 0, 13);
lmObb(754, -469.1, 8, 10, 0, 9);

/* 19 — ديدوسيا (pin fix, 2026-12-17; Ahmed's map screenshots). The workspace
   is its OWN unit on the south face of the complex (pin 286,-536,
   verified:true), ~27 m WEST of Alban — NOT above the dairy as modelled
   before. Modern 2-storey workspace front: big glass ground floor, balcony
   on the 1st floor, roof tank + AC. Front faces +z (south, toward
   شارع عادل الرفاعي). Model centre = pin (the road is south of the front,
   and the front elements sit on the road edge like Alban's). */
scene.add(boxMesh(14, 9.7, 12, LM.white, 286, 4.85, -536));
scene.add(boxMesh(14.6, 0.4, 12.6, LM.concrete, 286, 9.9, -536)); // roof cornice
scene.add(boxMesh(13, 1.0, 0.35, LM.cream, 286, 3.1, -529.95)); // fascia band
scene.add(boxMesh(2.0, 2.6, 0.15, LM.roofDark, 286, 1.3, -530.0)); // entrance door
for (const wx of [281, 291]) scene.add(boxMesh(3.2, 2.0, 0.15, LM.glass, wx, 1.4, -530.0)); // ground-floor glass
scene.add(boxMesh(13.5, 0.18, 1.3, LM.brick, 286, 4.05, -529.55)); // entrance awning
scene.add(boxMesh(13, 0.15, 0.15, LM.glowWarm, 286, 3.85, -529.5)); // P9-style lit strip
for (const wx of [281.5, 290.5]) scene.add(boxMesh(2.2, 1.6, 0.15, LM.glass, wx, 5.2, -530.0)); // 1st-floor windows
for (const wx of [281.5, 290.5]) scene.add(boxMesh(2.2, 1.6, 0.15, LM.glass, wx, 8.3, -530.0)); // 2nd-floor windows
scene.add(boxMesh(7, 0.25, 1.0, LM.concrete, 286, 6.7, -529.7)); // workspace balcony slab
scene.add(cylMesh(0.9, 1.6, LM.steel, 282, 10.9, -538)); // roof water tank
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 290, 10.3, -534)); // roof AC unit
lmSignPlane(10, 2.0, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#f4efe2'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'ديدوسيا', '#20242a');
}), 286, 7.9, -529.95, 0);
lmObb(286, -536, 7, 6, 0, 10);

/* 20 — MR.X (pin fix, 2026-12-17; Ahmed's map screenshots). Clothing store
   on the south face between Dedosya and Alban (model centre ~300,-536,
   interpolated along the face). MODEL ONLY — not a fare destination (its
   pin is interpolated, not parent-given). 2-storey grey-blue shopfront,
   glass front, awning. Front faces +z (south). */
scene.add(boxMesh(12, 6.5, 10, LM.cream, 300, 3.25, -536));
scene.add(boxMesh(12.5, 0.4, 10.5, LM.roofDark, 300, 6.7, -536)); // roof slab
scene.add(boxMesh(11, 1.0, 0.35, LM.steel, 300, 3.1, -530.95)); // fascia band
scene.add(boxMesh(2.4, 2.8, 0.15, LM.roofDark, 300, 1.4, -530.9)); // shop door
for (const wx of [296, 304]) scene.add(boxMesh(3.0, 2.6, 0.15, LM.glass, wx, 1.8, -530.9)); // glass front
scene.add(boxMesh(12, 0.18, 1.6, LM.steel, 300, 3.6, -530.4)); // shop awning
scene.add(boxMesh(12, 0.15, 0.15, LM.glowWarm, 300, 3.45, -530.4)); // lit strip
lmSignPlane(10, 2.0, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#5d6d7e'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'MR.X', '#ffffff');
}), 300, 5.0, -530.7, 0);
lmObb(300, -536, 6, 5, 0, 7);

/* 21 — C Square cafe (pin fix, 2026-12-17; Ahmed's map screenshots). North
   face of the complex, fronting Omar Ibn El-Khattab (pin 293,-566,
   verified:true). Cafe archetype: cream walls, orange fascia + awning,
   glazed front, outdoor tables with orange parasols. Front faces -z
   (north, toward the street). Model centre is 6 m south of the pin
   (293,-560) so the front clears Omar's road edge — same shift precedent
   as Esnawy/Fathallah/Baghl. The two north-face units are exactly
   adjacent: C Square is 11 m wide (x 287.5–298.5) and Dota 11 m wide
   (x 298.5–309.5), sharing the wall at x=298.5. */
scene.add(boxMesh(11, 6.5, 10, LM.cream, 293, 3.25, -560));
scene.add(boxMesh(11, 0.4, 10.5, LM.roofDark, 293, 6.7, -560)); // roof slab
scene.add(boxMesh(10, 1.0, 0.35, LM.orange, 293, 3.1, -565.05)); // fascia band
scene.add(boxMesh(2.0, 2.6, 0.15, LM.roofDark, 293, 1.3, -565.0)); // cafe door
for (const wx of [289.5, 296.5]) scene.add(boxMesh(2.8, 2.0, 0.15, LM.glass, wx, 1.4, -565.0)); // glazed front
scene.add(boxMesh(10.5, 0.18, 1.3, LM.orange, 293, 4.05, -565.45)); // cafe awning
scene.add(boxMesh(10, 0.15, 0.15, LM.glowWarm, 293, 3.85, -565.5)); // P9-style lit strip
for (const wx of [289.5, 296.5]) scene.add(boxMesh(2.0, 1.6, 0.15, LM.glass, wx, 5.2, -565.0)); // upper windows
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 289, 7.0, -558)); // roof AC unit
lmSignPlane(9, 1.8, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#c85a2a'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'C Square', '#ffffff');
}), 293, 3.1, -565.4, Math.PI); /* sign faces -z (north, toward Omar Ibn El-Khattab) — ry=0 showed the BACK of the plane, i.e. mirrored text; fixed 2026-12-17 */
for (const tx of [288, 297]) { // outdoor cafe tables + parasols
  scene.add(cylMesh(0.6, 0.1, LM.roofDark, tx, 0.9, -568.5));
  scene.add(cylMesh(0.05, 0.9, LM.steel, tx, 0.45, -568.5));
  scene.add(cylMesh(0.9, 0.06, LM.orange, tx, 1.7, -568.5));
  scene.add(cylMesh(0.05, 0.9, LM.steel, tx, 2.1, -568.5));
}
lmObb(293, -560, 5.5, 5, 0, 9);

/* 22 — Dota restaurant (pin fix, 2026-12-17; Ahmed's own words — 'دوتا
   لازق في سي سكوير حرفيا'). Immediately attached to C Square on the
   north face (pin 304,-566, verified:true), neighbouring unit. Restaurant
   archetype: white walls, green fascia + awning, glass front, a bit taller
   than C Square so the two units read as separate. Front faces -z
   (north, toward Omar Ibn El-Khattab). Model centre 6 m south of the pin
   (304,-560), same shift as C Square; the units share the wall at
   x=298.5 (Dota is 11 m wide, x 298.5–309.5). */
scene.add(boxMesh(11, 7.5, 10, LM.white, 304, 3.75, -560));
scene.add(boxMesh(11, 0.4, 10.5, LM.roofDark, 304, 7.7, -560)); // roof slab
scene.add(boxMesh(10, 1.0, 0.35, LM.green, 304, 3.1, -565.05)); // fascia band
scene.add(boxMesh(2.0, 2.6, 0.15, LM.roofDark, 304, 1.3, -565.0)); // restaurant door
for (const wx of [300.5, 307.5]) scene.add(boxMesh(2.8, 2.0, 0.15, LM.glass, wx, 1.4, -565.0)); // glazed front
scene.add(boxMesh(10.5, 0.18, 1.3, LM.green, 304, 4.05, -565.45)); // restaurant awning
scene.add(boxMesh(10, 0.15, 0.15, LM.glowWarm, 304, 3.85, -565.5)); // P9-style lit strip
for (const wx of [300.5, 307.5]) scene.add(boxMesh(2.0, 1.6, 0.15, LM.glass, wx, 5.2, -565.0)); // upper windows
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 301, 8.2, -558)); // roof AC unit
lmSignPlane(9, 1.8, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#2e8b57'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'Dota', '#ffffff');
}), 304, 3.1, -565.4, Math.PI); /* sign faces -z (north) — ry=0 showed the BACK of the plane, i.e. mirrored text; fixed 2026-12-17 */
lmObb(304, -560, 5.5, 5, 0, 9);

/* 23 — كنتاكي (pin fix, 2026-12-17; Ahmed's map screenshots — 'KFC | El
   Mahala Dabas'). Fast-food archetype in KFC red/white: white box, red
   fascia band + awning, glass front, red roof trim. Separate block NE of
   the complex on Dabas street (pin 300,-618, verified:true). Front faces
   -z (north, toward the unnamed road / Dabas side). Model centre = pin:
   the building sits in the ~10 m strip between Qawatli (west) and a long
   diagonal unnamed residential way [[276.4,-534.1],[331.1,-680.3]] (east),
   so a 16 m box's NE corner sits on that minor way — accepted, because
   shifting west would put the box ON Qawatli itself (tried: centre
   292,-618 blocks Qawatli's centreline, caught by the road-edge check).
   Qawatli's centreline stays 6.5 m clear of the box; only the minor
   diagonal way is partly blocked near its NE end, and players route
   around it via Qawatli or شارع محمد دعبس. If Ahmed says the real
   building is east of that way, move the model there. */
scene.add(boxMesh(16, 7, 12, LM.white, 300, 3.5, -618));
scene.add(boxMesh(16.5, 0.4, 12.5, LM.red, 300, 7.2, -618)); // red roof trim
scene.add(boxMesh(15, 1.0, 0.35, LM.red, 300, 3.1, -624.05)); // fascia band
scene.add(boxMesh(2.0, 2.6, 0.15, LM.roofDark, 300, 1.3, -624.0)); // entrance door
for (const wx of [294, 306]) scene.add(boxMesh(3.2, 2.0, 0.15, LM.glass, wx, 1.4, -624.0)); // glazed front
scene.add(boxMesh(15.5, 0.18, 1.3, LM.red, 300, 4.05, -624.45)); // red awning
scene.add(boxMesh(15, 0.15, 0.15, LM.glowWarm, 300, 3.85, -624.5)); // P9-style lit strip
for (const wx of [294, 298, 302, 306]) scene.add(boxMesh(2.2, 1.6, 0.15, LM.glass, wx, 5.2, -624.0)); // upper windows
scene.add(boxMesh(1.0, 0.6, 0.8, LM.steel, 296, 7.7, -616)); // roof AC unit
lmSignPlane(11, 1.8, lmTextTex(512, 96, (g, w, h) => {
  g.fillStyle = '#b03a2e'; g.fillRect(0, 0, w, h);
  lmSign(g, w, h, 'KFC', '#ffffff');
}), 300, 3.1, -624.4, Math.PI); /* sign faces -z (north, toward Dabas) — ry=0 showed the BACK of the plane, i.e. mirrored text; fixed 2026-12-17 */
lmObb(300, -618, 8, 6, 0, 10);

/* ------------------------------------------------------------------ player */
const player = { x: 0, z: 0, ang: 0, speed: 0, wheelSpin: 0, bump: 0, jumpY: 0, jumpV: 0, slide: 0 };
/* Phase 2 — spawn ON شارع شكري القوتلي at its south end (Ahmed's pin
   30.97574,31.17032 -> x=192.8, z=-369.2), facing NORTH up the boulevard
   toward Moheb. The old spawn (0,0) sat on an unnamed residential lane
   ~50 m from any named street, so the street pill was empty and the player
   never felt they were on Qawatli. nearestNamedSeg pins the spawn to a
   Qawatli segment (not just the nearest road, which could be a crossing
   lane); the generic nearestRoad is the fallback only. */
const SPAWN = { x: 192.7, z: -369.2, street: 'شكري القوتلي' };
(function startPos() {
  const nr = nearestNamedSeg(SPAWN.street, SPAWN.x, SPAWN.z, 60) || nearestRoad(SPAWN.x, SPAWN.z, 60);
  if (nr) {
    player.x = nr.cx; player.z = nr.cz;
    let ang = Math.atan2(nr.seg.x2 - nr.seg.x1, nr.seg.z2 - nr.seg.z1);
    if (Math.cos(ang) > 0) ang += Math.PI; /* face north (decreasing z) */
    player.ang = ang;
  }
})();
const RADIUS = 1.25;

/* ------------------------------------------------------------------ input */
const keys = { gas: false, brake: false, left: false, right: false };
const pointers = new Map();
/* Phase 10 — steering wheel: analog value in [-1, 1] (0 = centered). The wheel
   feeds the same turn path as the keys; updatePlayer prefers `steer` while it
   is non-zero, so assist, indicators and body lean all keep working. */
let steer = 0;
let wheelPointer = null, wheelStartX = 0, wheelStartSteer = 0;

function setKey(k, on) { if (k in keys) keys[k] = on; }
function releaseKey(id) {
  const k = pointers.get(id);
  if (k) { setKey(k, false); pointers.delete(id); }
  syncPadUI();
}
function releaseAll() {
  pointers.clear();
  for (const k in keys) keys[k] = false;
  steer = 0; wheelPointer = null;
  setDrift(false);
  syncPadUI();
}
function syncPadUI() {
  document.querySelectorAll('.pbtn').forEach((b) => {
    const k = b.dataset.k;
    b.classList.toggle('on', !!(keys[k] || [...pointers.values()].includes(k)));
  });
  paintWheel();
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

/* Phase 10 — steering wheel wiring. Drag left/right: the wheel graphic
   rotates with the drag and springs back to center on release. Pointer
   capture per pointer id, so steering with one finger while gas/brake is
   held with another works — releasing the wheel never releases gas/brake
   and vice versa (gas/brake use the separate `pointers` map). */
const wheelEl = $('wheel'), wheelRot = $('wheel-rot');
const WHEEL_TRAVEL = 70; /* px of horizontal drag for full lock */
const WHEEL_MAXDEG = 140;
function paintWheel() {
  const v = wheelPointer !== null ? steer : ((keys.right ? 1 : 0) - (keys.left ? 1 : 0));
  if (wheelRot) wheelRot.style.transform = `rotate(${v * WHEEL_MAXDEG}deg)`;
  if (wheelEl) wheelEl.classList.toggle('on', Math.abs(v) > 0.04);
}
function setSteer(v) {
  steer = clamp(v, -1, 1);
  paintWheel();
}
function endWheel(e) {
  if (e.pointerId !== wheelPointer) return;
  wheelPointer = null;
  if (wheelRot) wheelRot.classList.remove('live');
  if (wheelEl) wheelEl.classList.remove('grabbed');
  setSteer(0);
}
if (wheelEl) {
  wheelEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { wheelEl.setPointerCapture(e.pointerId); } catch (_) {}
    wheelPointer = e.pointerId;
    wheelStartX = e.clientX;
    wheelStartSteer = steer;
    if (wheelRot) wheelRot.classList.add('live');
    wheelEl.classList.add('grabbed');
    ensureAudio();
  });
  wheelEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== wheelPointer) return;
    setSteer(wheelStartSteer + (e.clientX - wheelStartX) / WHEEL_TRAVEL);
  });
  wheelEl.addEventListener('pointerup', endWheel);
  wheelEl.addEventListener('pointercancel', endWheel);
  wheelEl.addEventListener('contextmenu', (e) => e.preventDefault());
}
window.addEventListener('pointerup', (e) => endWheel(e));
window.addEventListener('pointercancel', (e) => endWheel(e));

const KEYMAP = { ArrowUp: 'gas', w: 'gas', W: 'gas', ArrowDown: 'brake', s: 'brake', S: 'brake', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
/* Phase 10 — physical-key fallback (e.code): with an Arabic keyboard layout
   active, pressing the W key produces 'ص' not 'w', so e.key alone would
   break WASD for Egyptian users. e.code is layout-independent. */
const KEYCODE = { KeyW: 'gas', KeyS: 'brake', KeyA: 'left', KeyD: 'right' };
function keyAction(e) { return KEYMAP[e.key] || KEYCODE[e.code]; }
/* Crazy Taxi stunts (2026-12-18) — jump + drift, TWO separate controls
   (Ahmed's correction: not automatic drift, not both together).
   Jump: Left Alt (J still works too) / نط button (press — single jump, must land first).
   Drift: Shift key / دريفت button (HOLD like a handbrake — the rear loses
   grip and the tail slides; releasing ends it). Space stays the horn:
   there is no handbrake in the game, so Space was never free to take.
   Stunt bonus pays only while a passenger is aboard (state 'dropoff'):
   +5 ج per jump, +5 ج per 0.5 s of sustained drift, capped at +30 ج per
   trip (game.stunt). The bonus plugs into the drop-off payout, on top of
   the existing mood/time tip — that logic is untouched. */
const JUMP_V = 4.2, JUMP_G = 9.8; /* ~0.9 m high, ~0.86 s airtime */
const STUNT_JUMP = 5, STUNT_DRIFT = 5, STUNT_DRIFT_TICK = 0.5, STUNT_CAP = 30;
const DRIFT_MIN_SPEED = 4; /* m/s — drifting only counts while moving */
let driftHeld = false, driftAcc = 0, landDip = 0;
function setDrift(v) { driftHeld = v; const b = $('driftbtn'); if (b) b.classList.toggle('on', !!v); }
function sfxJump() {
  ensureAudio();
  if (sfxTone({ type: 'sine', f0: 300, f1: 620, dur: 0.16, vol: SFX_VOL.board })) sfxLog.push('jump');
}
function awardStunt(amount, label) {
  if (game.state !== 'dropoff') return;
  const room = STUNT_CAP - (game.stunt || 0);
  if (room <= 0) return;
  const paid = Math.min(amount, room);
  game.stunt = (game.stunt || 0) + paid;
  toast('+' + paid + ' ج ' + label, 'good');
  blip(990);
}
function doJump() {
  if (!running || paused) return;
  if (overlayOpen('settings') || overlayOpen('garage') || overlayOpen('auth') || overlayOpen('paused')) return;
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName)) return;
  if (game.state !== 'pickup' && game.state !== 'dropoff' && game.state !== 'waitspot' && game.state !== 'chase' && game.state !== 'free' && game.state !== 'tour') return;
  if (player.jumpY > 0 || player.jumpV !== 0) return; /* single jump — land first */
  player.jumpV = JUMP_V;
  sfxJump();
  awardStunt(STUNT_JUMP, 'نطة!');
}
window.addEventListener('keydown', (e) => {
  const ka = keyAction(e);
  if (ka) { setKey(ka, true); syncPadUI(); ensureAudio(); e.preventDefault(); }
  if (e.key === ' ') horn();
  /* Stunts: Left Alt (or J) jumps; Shift held = drift (handbrake-style). e.code so the
     Arabic keyboard layout works (AltLeft / KeyJ / ShiftLeft / ShiftRight are
     layout-independent, like the WASD fallback above). */
  if ((e.code === 'AltLeft' || e.code === 'KeyJ' || e.key === 'j' || e.key === 'J') && !e.repeat) { doJump(); e.preventDefault(); }
  if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') setDrift(true);
  if ((e.key === 'p' || e.key === 'P' || e.code === 'KeyP') && !e.repeat && running) {
    if (paused) { $('paused').classList.add('hidden'); paused = false; }
    else pauseGame();
    e.preventDefault();
  }
  /* Phase 11 — ESC is "go back one step" (same as the on-screen ← button):
     close the topmost panel, resume from pause, or pause while driving. */
  if (e.key === 'Escape' && !e.repeat) { goBack(); e.preventDefault(); }
});
window.addEventListener('keyup', (e) => { const ka = keyAction(e); if (ka) { setKey(ka, false); syncPadUI(); } if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') setDrift(false); });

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
/* Phase 2 — lights: brake lights glow while braking; the indicator on the
   turning side blinks (~1.4 Hz: 0.35 s on / 0.35 s off). */
let blinkT = 0;
function updateLights(dt, braking, turn) {
  blinkT += dt;
  const on = (blinkT % 0.7) < 0.35;
  matBrake.emissiveIntensity = braking ? 2.4 : 0.25;
  matIndL.emissiveIntensity = turn < 0 && on ? 2.2 : 0.15;
  matIndR.emissiveIntensity = turn > 0 && on ? 2.2 : 0.15;
}
/* Phase 2 — suspension state: smoothed pitch + bob phase. player.bump carries
   the current bob offset so the dev hooks can read it. */
let suspPitch = 0, suspT = 0;
/* Body-lean spring state (visual only — see makeLeanRig). */
let leanRoll = 0, leanV = 0;
function updatePlayer(dt) {
  const spdBefore = player.speed;
  const maxSp = effTopSpeed() / 3.6; /* N6: difficulty base × active vehicle */
  const accel = 4.6, brakePow = 9.5;
  /* 2026-12-19 — an empty tank means the engine is off: no throttle, the
     tuk rolls to a stop. Everything else (steering, jump, drift, caps)
     behaves exactly as before, and a jerry-can or a pump gets you going. */
  const engineOn = game.fuel === undefined || game.fuel > 0;
  if (keys.gas && engineOn) player.speed += accel * dt;
  else if (keys.brake) player.speed -= brakePow * dt;
  else player.speed -= Math.sign(player.speed) * Math.min(Math.abs(player.speed), 1.7 * dt);

  const nr = nearestRoad(player.x, player.z, 90);
  roadAhead = nr;
  const onRoad = nr && nr.edge < 0.4;
  const D = diffParams();
  const cap = onRoad ? maxSp : maxSp * D.offRoadCap;
  /* Phase 2 — off-road slowdown eases down instead of snapping: hitting dirt
     used to cut the speed to the cap in a single frame (e.g. 12.5 -> 7.5 m/s
     instantly). Now it bleeds off at 6 m/s^2 on top of the difficulty decel;
     the cap and decel values themselves are untouched. */
  if (!onRoad && player.speed > cap) player.speed = Math.max(cap, player.speed - 6 * dt);
  else player.speed = clamp(player.speed, -3.5, cap);
  if (!onRoad && player.speed > 0) player.speed -= D.offRoadDecel * dt;

  /* Phase 10 — the steering wheel's analog value wins while it is held;
     otherwise the binary keys (arrows/WASD) drive the turn exactly as before. */
  const turn = steer !== 0 ? steer : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  /* Phase 5 — minimum steering authority at a standstill: without it, a
     player pressed nose-first against a parked car or a wall can never
     build enough speed to turn away (the push-out cancels forward motion
     every frame), so gas+steer leaves them pinned. Below ~1 m/s the wheel
     still turns at 30% authority — enough to rotate off the obstacle and
     drive away. Above that speed the grip curve is untouched. */
  const grip = Math.max(
    clamp(Math.abs(player.speed) / 3.2, 0, 1) * (1 - 0.42 * clamp(Math.abs(player.speed) / maxSp, 0, 1)),
    turn !== 0 && Math.abs(player.speed) < 1 ? 0.3 : 0);
  player.ang -= turn * effSteering() * 1.55 * grip * dt * (player.speed < 0 ? -1 : 1); /* N6: vehicle steering */

  const fx = Math.sin(player.ang), fz = Math.cos(player.ang);
  player.x += fx * player.speed * dt;
  player.z += fz * player.speed * dt;

  /* Jump: vertical velocity + gravity; landing dips the body a touch.
     Single jump only (doJump gates on grounded). */
  if (player.jumpV !== 0 || player.jumpY > 0) {
    player.jumpY += player.jumpV * dt;
    player.jumpV -= JUMP_G * dt;
    if (player.jumpY <= 0) { player.jumpY = 0; player.jumpV = 0; landDip = 0.06; }
  }
  if (landDip > 0) landDip = Math.max(0, landDip - dt * 0.5);

  /* Drift (hold Shift / دريفت button): while held and moving, the rear
     loses grip — the tail swings out (extra yaw + lateral slide) and a
     little speed scrubs off. Releasing restores grip. Stunt credit accrues
     only while a passenger is aboard (awardStunt gates on 'dropoff'). */
  const drifting = driftHeld && Math.abs(player.speed) > DRIFT_MIN_SPEED && running && !paused;
  if (drifting) {
    player.slide = clamp(player.slide - turn * 6 * dt, -3.5, 3.5);
    player.ang -= turn * 0.9 * dt * clamp(Math.abs(player.speed) / 8, 0, 1);
    player.speed -= Math.sign(player.speed) * 0.8 * dt;
    if (game.state === 'dropoff') {
      driftAcc += dt;
      if (driftAcc >= STUNT_DRIFT_TICK) { driftAcc = 0; awardStunt(STUNT_DRIFT, 'دريفت!'); }
    } else driftAcc = 0;
  } else {
    player.slide *= Math.max(0, 1 - 4 * dt);
    driftAcc = 0;
  }
  /* Lateral slide, perpendicular to the heading (right = (-cos, sin)). */
  player.x += -Math.cos(player.ang) * player.slide * dt;
  player.z += Math.sin(player.ang) * player.slide * dt;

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
  for (const w of vehWheels) w.rotation.x = player.wheelSpin; /* N6: active vehicle's wheels */

  /* Phase 2 — lights: brake lights glow while braking; the indicator on the
     turning side blinks. */
  updateLights(dt, keys.brake, turn);

  /* Phase 2 — suspension: smoothed pitch (nose up on accel, dive on brake)
     and a small vertical bob; off-road adds a rougher shake. Amplitudes are
     tiny (±0.03 rad / ±0.035 m) so the body never looks broken. YXZ order so
     pitch is about the tuk-tuk's own lateral axis whatever the heading is
     (with the default XYZ order it would pitch about the world X axis). */
  /* N6 — `vehicle` is the active group (tuk-tuk / green tuk-tuk / taxi). */
  vehicle.rotation.order = 'YXZ';
  const pitchTarget = ((keys.brake ? 0.028 : 0) - (keys.gas ? 0.02 : 0)) * clamp(Math.abs(player.speed) / 4, 0, 1);
  suspPitch += (pitchTarget - suspPitch) * Math.min(1, 5 * dt);
  suspT += dt * (5 + Math.abs(player.speed) * 1.1);
  const bobAmp = (onRoad ? 0.008 : 0.032) * clamp(Math.abs(player.speed) / 4, 0, 1);
  const suspBob = onRoad
    ? Math.sin(suspT) * bobAmp
    : (Math.sin(suspT) * 0.6 + Math.sin(suspT * 1.7 + 1.3) * 0.4) * bobAmp;
  player.bump = suspBob;
  vehicle.position.set(player.x, suspBob + (player.jumpY || 0) - landDip, player.z);
  vehicle.rotation.y = player.ang;
  vehicle.rotation.x = suspPitch;
  vehicle.rotation.z = 0; /* the roll lives on the body pivot, not the wheels */
  /* 2026-12-18 — body lean, cosmetic: the shell rolls into the turn (and a
     little further on a drift) while the wheels and the ground blob stay
     flat. A spring, so it leans in and settles back instead of snapping.
     Nothing here feeds back into speed, heading, jump or slide. */
  const leanPiv = vehicle.userData.leanPivot;
  if (leanPiv) {
    const spd01 = clamp(Math.abs(player.speed) / Math.max(1, maxSp), 0, 1);
    const dir = player.speed < 0 ? -1 : 1;
    const leanTarget = turn * dir * (0.055 + 0.105 * spd01) * grip
      + (driftHeld && Math.abs(player.speed) > DRIFT_MIN_SPEED ? turn * 0.06 : 0)
      + clamp(player.slide * 0.018, -0.05, 0.05);
    leanV += ((leanTarget - leanRoll) * 62 - leanV * 11.5) * dt;
    leanRoll = clamp(leanRoll + leanV * dt, -0.2, 0.2);
    leanPiv.rotation.z = leanRoll;
  }
  vehBlob.rotation.z = 0;
  /* The fake shadow stays glued to the road while the tuk-tuk is airborne,
     shrinking a little with height. */
  vehBlob.position.y = 0.24 - suspBob - (player.jumpY || 0) + landDip;
  const _bs = 1 - Math.min(0.35, (player.jumpY || 0) * 0.25);
  vehBlob.scale.set(_bs, _bs, 1);
  comfortTick(dt, spdBefore, player.speed, onRoad);
}

/* ---------------------------------------------------------------- smooth-driving tip
   2026-12-18 — the passenger tips for a smooth ride. game.comfort is 0..1:
   it drains on hard braking, flooring it, running flat out and leaving the
   asphalt, and it recovers while you drive normally; a hit costs a big
   chunk. finishFare turns it into the tip. Cosmetic scoring only — nothing
   in the driving model reads it. */
function comfortTick(dt, sp0, sp1, onRoad) {
  if (game.state !== 'dropoff') return;
  if (game.comfort === undefined) game.comfort = 0.7;
  const acc = (sp1 - sp0) / Math.max(1e-3, dt);
  let d = 0;
  if (acc < -8) d -= Math.min(0.07, 0.02 + (-8 - acc) * 0.006);      /* slammed the brake */
  else if (acc > 7) d -= Math.min(0.04, (acc - 7) * 0.005);          /* floored it */
  if (Math.abs(sp1) > (effTopSpeed() / 3.6) * 0.92) d -= 0.09 * dt; /* flat out */
  if (!onRoad) d -= 0.07 * dt;
  game.comfort = clamp(game.comfort + d + (d === 0 ? 0.20 * dt : 0), 0, 1);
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
/* Phase 7 — scratch vectors: updateCamera ran 2 `new Vector3` per frame. */
const _wantV = new THREE.Vector3();
const _lookV = new THREE.Vector3();
let camInit = false;
function updateCamera(dt) {
  const fx = Math.sin(player.ang), fz = Math.cos(player.ang);
  /* vehicles-real.js — the taxi is ~0.95 m longer at the rear than the
     tuk-tuk, so the chase camera gets ~1 m more room when driving it,
     otherwise it sits inside the trunk. */
  const camBack = SET.camDist + (vehDef().kind === 'taxi' ? 1.0 : 0);
  const back = camClear(player.x, player.z, -fx, -fz, camBack);
  _wantV.set(
    player.x - fx * back,
    SET.camHeight * (0.55 + 0.45 * (back / camBack)),
    player.z - fz * back
  );
  _lookV.set(player.x + fx * 8.5, 2.1, player.z + fz * 8.5); /* Phase 3: 2.3 -> 2.1, closer camera looks slightly down the road */
  if (!camInit) { camPos.copy(_wantV); camLook.copy(_lookV); camInit = true; }
  const k = 1 - Math.exp(-9 * dt);
  camPos.lerp(_wantV, k);
  camLook.lerp(_lookV, 1 - Math.exp(-11 * dt));
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  if (Math.abs(camera.fov - SET.camFov) > 0.05) { camera.fov = SET.camFov; camera.updateProjectionMatrix(); }
  skyMesh.position.copy(camPos);
}

/* ------------------------------------------------------------------ world actors */
/* Phase 5 — no pop-in: a point is "hidden" when it is behind the player,
   outside the forward view cone (~140°, wider than the camera FOV so the
   screen edges are covered too), or far away. Spawns only use hidden
   points, so a car/ped never appears suddenly in front of the player. */
function hiddenFromPlayer(x, z) {
  const dx = x - player.x, dz = z - player.z;
  const d = Math.hypot(dx, dz);
  if (d > 130) return true;
  if (d < 1e-6) return false;
  const fx = Math.sin(player.ang), fz = Math.cos(player.ang);
  return (dx * fx + dz * fz) / d < 0.35;
}
function spawnNear(minD, maxD) {
  for (let i = 0; i < 60; i++) {
    const li = pick(drivable);
    const dd = rand(0, lineLen[li].total);
    const p = lineAt(li, dd);
    const d = Math.hypot(p.x - player.x, p.z - player.z);
    if (d >= minD && d <= maxD && hiddenFromPlayer(p.x, p.z)) return { li, dd };
  }
  return null;
}
/* Graph version of spawnNear for traffic: pick a random point in the
   distance band, snap to the nearest graph node, return a random edge
   out of it. Falls back to any random edge when nothing is in the band. */
function spawnGraphNear(minD, maxD) {
  if (!graphAdj) return null;
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * TAU;
    const r = rand(minD, maxD);
    const x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r;
    if (!hiddenFromPlayer(x, z)) continue;
    const node = nearestGraphNode(x, z, 80);
    if (node < 0 || !graphAdj[node].length) continue;
    const ei = (Math.random() * graphAdj[node].length) | 0;
    /* Skip edges that end in a dead end, so a fresh car never has to
       turn around immediately; the last try takes whatever it gets. */
    if (graphAdj[graphAdj[node][ei].to].length < 2 && i < 39) continue;
    return { node, ei };
  }
  return null;
}
/* Phase 5 — speed by road class (m/s): faster on trunk/primary, slower
   on residential streets. Multiplied by the car's own factor (0.85-1.15). */
const CLS_SPEED = { trunk: 10.5, primary: 9.5, secondary: 8, tertiary: 7, residential: 5.5, unclassified: 5, service: 4.5 };
/* Point + heading at distance d along a graph edge (pts are [x, z] pairs,
   cum is the precomputed cumulative length). */
function edgeAt(e, d) {
  const dd = clamp(d, 0, e.len);
  let i = 0;
  while (i < e.cum.length - 2 && e.cum[i + 1] < dd) i++;
  const a = e.pts[i], b = e.pts[i + 1];
  if (!b) return { x: a[0], z: a[1], ang: 0 };
  const segLen = e.cum[i + 1] - e.cum[i] || 1;
  const t = (dd - e.cum[i]) / segLen;
  return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), ang: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}
function edgeEndAng(e) {
  const p = e.pts;
  if (p.length < 2) return 0;
  return Math.atan2(p[p.length - 1][0] - p[p.length - 2][0], p[p.length - 1][1] - p[p.length - 2][1]);
}
/* Put a car at the start of edge ei out of node: per-class speed + the
   right-lane offset for that street (a quarter of the road width, read
   off the nearest street segment at the edge midpoint). */
function carEnterEdge(c, node, ei) {
  const e = graphAdj[node][ei];
  c.node = node; c.ei = ei; c.d = 0;
  c.speed = (CLS_SPEED[e.cls] || 6) * c.factor;
  const mid = e.pts[(e.pts.length / 2) | 0];
  const nr = nearestRoad(mid[0], mid[1], 40);
  c.lane = nr ? nr.seg.w * 0.25 : 2.2;
}
/* At a node, pick the next edge: never the one we came from (no instant
   U-turn) unless it is the only edge (dead end). Among the rest, prefer
   edges that keep going roughly forward, with a weighted random pick so
   traffic spreads through intersections instead of all going straight.
   Edges that end in a dead end (a node with a single edge) are avoided
   unless nothing else is available, so cars almost never have to turn
   around at all. */
function carNextEdge(arrived, prev, inAng) {
  const opts = graphAdj[arrived];
  let deadEnd = -1;
  const pool = [], stubs = [];
  for (let i = 0; i < opts.length; i++) {
    if (opts[i].to === prev) { deadEnd = i; continue; }
    if (opts[i].len < 0.5 || opts[i].pts.length < 2) continue;
    const p0 = opts[i].pts[0], p1 = opts[i].pts[1];
    let dd = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) - inAng;
    while (dd > Math.PI) dd -= TAU;
    while (dd < -Math.PI) dd += TAU;
    const entry = { i, s: Math.cos(dd) };
    if (graphAdj[opts[i].to].length < 2) stubs.push(entry);
    else pool.push(entry);
  }
  const cands = pool.length ? pool : stubs;
  if (!cands.length) { carUTurns++; return deadEnd; }
  const fwd = cands.filter((o) => o.s > -0.2);
  const pick = fwd.length ? fwd : cands;
  let tot = 0;
  for (const o of pick) tot += o.s + 1.2;
  let r = Math.random() * tot;
  for (const o of pick) { r -= o.s + 1.2; if (r <= 0) return o.i; }
  return pick[pick.length - 1].i;
}
function updateTraffic(dt) {
  const n = effTraffic();
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (i >= n) { street.hide(c.idx); c.x = 0; c.z = -3000; continue; }
    if (!graphAdj) {
      /* Fallback when ROAD_GRAPH failed to load: the old polyline drive. */
      c.d += c.speed * dt * c.dir;
      let p = lineAt(c.li, c.d);
      if (Math.hypot(p.x - player.x, p.z - player.z) > 260) {
        const sp = spawnNear(40, 150);
        if (sp) { c.li = sp.li; c.d = sp.dd; p = lineAt(c.li, c.d); }
      }
      const half = LINES[c.li].w * 0.24;
      const nx = Math.cos(p.ang) * half * c.dir, nz = -Math.sin(p.ang) * half * c.dir;
      c.x = p.x + nx; c.z = p.z + nz; c.ang = c.dir > 0 ? p.ang : p.ang + Math.PI;
      street.draw(c.idx, c.x, c.z, c.ang);
      continue;
    }
    if (c.node < 0) {
      const sp = spawnGraphNear(40, 150);
      if (sp) carEnterEdge(c, sp.node, sp.ei);
      else {
        const rn = (Math.random() * graphNodes.length) | 0;
        if (graphAdj[rn].length) carEnterEdge(c, rn, (Math.random() * graphAdj[rn].length) | 0);
      }
      if (c.node < 0) { street.hide(c.idx); continue; }
      c.snapAng = true; /* fresh spawn: face the path at once */
    }
    c.d += c.speed * dt;
    let e = graphAdj[c.node][c.ei];
    let guard = 0;
    while (c.d >= e.len && guard++ < 8) {
      c.d -= e.len;
      const arrived = e.to, prev = c.node, inAng = edgeEndAng(e);
      const ni = carNextEdge(arrived, prev, inAng);
      if (ni < 0) { c.d = e.len; break; }
      carEnterEdge(c, arrived, ni);
      e = graphAdj[c.node][c.ei];
    }
    let p = edgeAt(e, c.d);
    /* Respawn out of view when the car has driven far from the player. */
    if (Math.hypot(p.x - player.x, p.z - player.z) > 260) {
      const sp = spawnGraphNear(40, 150);
      if (sp) { carEnterEdge(c, sp.node, sp.ei); e = graphAdj[c.node][c.ei]; p = edgeAt(e, c.d); c.snapAng = true; }
    }
    /* Lane discipline: right-hand side of the road (right of the travel
       direction is (-cos ang, sin ang)), a quarter-width off the centre.
       The visual heading eases toward the path heading (max ~3.5 rad/s)
       so a turn at an intersection reads as a turn, not a snap — and a
       dead-end U-turn reads as a real turn-around. Position still follows
       the path exactly; only the rendered yaw lags. Fresh spawns snap
       straight to the path heading. */
    const ox = -Math.cos(p.ang) * c.lane, oz = Math.sin(p.ang) * c.lane;
    c.x = p.x + ox; c.z = p.z + oz;
    if (c.snapAng) { c.ang = p.ang; c.snapAng = false; }
    else {
      let da = p.ang - c.ang;
      while (da > Math.PI) da -= TAU;
      while (da < -Math.PI) da += TAU;
      c.ang += clamp(da, -3.5 * dt, 3.5 * dt);
    }
    street.draw(c.idx, c.x, c.z, c.ang);
  }
  carMesh.instanceMatrix.needsUpdate = true;
}
function updatePeds(dt) {
  const n = effPeds();
  for (let i = 0; i < peds.length; i++) {
    const p = peds[i];
    if (i >= n) {
      people.hide(p.idx);
      p.x = 0; p.z = -3000; continue;
    }
    /* First placement: keep the ped out of the player's view. */
    if (p.x === undefined) {
      const sp = spawnNear(15, 80);
      if (sp) { p.li = sp.li; p.d = sp.dd; }
    }
    if (p.fleeT > 0) p.fleeT -= dt;
    if (p.crossCd > 0) p.crossCd -= dt;
    const spd = p.speed * (p.fleeT > 0 ? 2.2 : 1);
    const M = lineLen[p.li];
    const prevD = p.d;
    const prevDir = p.dir;
    p.d += spd * dt * p.dir;
    /* Phase 5 — no wrap teleport: turn around at the end of the block
       instead of jumping back to the start of the line. */
    if (p.d >= M.total) { p.d = M.total; p.dir = -1; }
    else if (p.d <= 0) { p.d = 0; p.dir = 1; }
    /* Phase 5 — cross only at a marked point (zebra / intersection):
       when the ped steps over one, it sometimes starts crossing to the
       far sidewalk instead of staying on this side. Never while fleeing.
       NOTE the check uses prevDir (the direction before the line-end
       turn-around above): a point sitting exactly at the end of a line
       would otherwise never trigger, because dir flips first. */
    if (p.cross <= 0 && p.fleeT <= 0 && p.crossCd <= 0) {
      const pts = crossD[p.li];
      if (pts) {
        for (const cp of pts) {
          const stepped = prevDir > 0 ? (prevD < cp.d && p.d >= cp.d) : (prevD > cp.d && p.d <= cp.d);
          if (stepped && Math.random() < 0.45) {
            p.cross = 0.001; p.crossFrom = p.side; p.crossTo = -p.side; p.crossCd = 25;
            break;
          }
        }
      }
    }
    let q = lineAt(p.li, p.d);
    if (Math.hypot(q.x - player.x, q.z - player.z) > 150) {
      const sp = spawnNear(15, 80);
      if (sp) { p.li = sp.li; p.d = sp.dd; q = lineAt(p.li, p.d); p.cross = 0; }
    }
    if (p.fleeT <= 0 && (p.flee || 0) > 0) p.flee = Math.max(0, p.flee - dt * 1.2);
    const w2 = LINES[p.li].w / 2 + 2.0;
    /* Signed sideways distance from the centreline (positive = one side).
       While crossing it drifts from one sidewalk to the other. */
    let lat;
    if (p.cross > 0) {
      p.cross += dt * 1.4 / (LINES[p.li].w + 4.5);
      if (p.cross >= 1) { p.side = p.crossTo; p.cross = 0; p.crossCd = 20; lat = p.side * w2; }
      else {
        const s = p.cross * p.cross * (3 - 2 * p.cross); /* smoothstep */
        lat = (p.crossFrom * (1 - s) + p.crossTo * s) * w2;
      }
    } else lat = p.side * (w2 + (p.flee || 0));
    const nx = Math.cos(q.ang) * lat, nz = -Math.sin(q.ang) * lat;
    const ang = p.dir > 0 ? q.ang : q.ang + Math.PI;
    p.x = q.x + nx; p.z = q.z + nz;
    /* Walk cycle (Phase 5): the bob/tilt stay, and the legs/arms now swing
       with the stride (same phase, so fleeing peds swing faster too).
       Height/girth vary per ped. */
    p.phase = (p.phase || 0) + spd * dt * 5.2;
    const bob = Math.abs(Math.sin(p.phase)) * 0.045;
    const tilt = Math.sin(p.phase) * 0.05;
    /* people-street.js — the new models' feet sit at y=0 (the old body was
       tuned so its bottom sat at ~0.18), so the ground level is the raw
       sidewalk/asphalt height: feet ON the ground, no sinking/floating. */
    const baseY = Math.abs(lat) <= LINES[p.li].w / 2 + 3.2 ? SIDEWALK_Y : 0.21;
    people.pose(p.idx, p.x, p.z, ang, baseY + bob, p.scaleY, tilt, p.girth, p.phase);
  }
  pedMesh.instanceMatrix.needsUpdate = true;
  for (const m of headMeshes) m.instanceMatrix.needsUpdate = true;
  legMesh.instanceMatrix.needsUpdate = true;
  armMesh.instanceMatrix.needsUpdate = true;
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
    if (i >= n) { policeCars.hide(po.idx); po.x = 0; po.z = -3000; continue; }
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
    policeCars.draw(po.idx, po.x, po.z, po.ang);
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
const game = { money: 0, fares: 0, best: 0, state: 'pickup', tx: 0, tz: 0, timeLeft: 0, limit: 0, dist: 0, tripDist: 0, chaseT: 0, caughtT: 0, destName: '', fareHits: 0, stunt: 0, comfort: 0.7, mood: null, runT0: 0, waiting: [], tourPinX: 0, tourPinZ: 0, tourPinTrig: 0, warnSec: 0 };

/* N1 — landmark tour (Task 5a): the 20 modelled landmark sites, built from
   DESTINATIONS. نادي بلدية المحلة has no 3D model so it is not a tour stop,
   and the two face-pairs share one building each, so they are one stop:
   ألبان مشعل + ديدوسيا («ألبان مشعل وديدوسيا» at the shop-front pin) and
   سي سكوير + دوتا («سي سكوير ودوتا» at the C Square pin, pin fix
   2026-12-17). 23 entries − 1 unmodelled − 2 merged = 20 stops, each
   with a real 3D model to drive up to. */
/* P9 — distinct tour access (Task C): the stadium pin (420,1320) and the
   clock-tower pin (353.1,1260.2) both resolve through nearestRoad to the
   same factory-gate road point (190,1198) on شارع محمد حسين, so the tour
   checked both stops off in one spot. OSM has almost no roads inside the
   Ghazl factory/stadium complex, so each stop gets its own probe point
   (ax/az): the tower is approached from شارع العرابى on the west (road
   point 174.2,1221.9), the stadium from the unnamed road south of the
   complex (road point 268.5,1685.6) — 473 m apart, a real drive between
   them. Verified against the live nearestRoad hook (playtest/p9_tour_verify.py). */
const TOUR_ACCESS = {
  'clock-tower': { ax: 210, az: 1245 },
  'ghazl-stadium': { ax: 330, az: 1510 }
};
const TOUR_STOPS = (typeof DESTINATIONS !== 'undefined' ? DESTINATIONS : [])
  .filter((d) => d.id !== 'baladeya-club' && d.id !== 'dedosya' && d.id !== 'dota')
  .map((d) => {
    const base = d.id === 'alban-mishaal'
      ? { id: 'alban-dedosya', name: 'ألبان مشعل وديدوسيا', category: d.category, x: d.x, z: d.z }
      : d.id === 'c-square'
      ? { id: 'c-square-dota', name: 'سي سكوير ودوتا', category: d.category, x: d.x, z: d.z }
      : { id: d.id, name: d.name, category: d.category, x: d.x, z: d.z };
    return TOUR_ACCESS[base.id] ? { ...base, ...TOUR_ACCESS[base.id] } : base;
  });
/* tour = { order: [stops in visit order], idx: index of the current stop }. */
let tour = null;
/* Greedy nearest-neighbour order from the player's position, so the tour
   flows from landmark to landmark instead of zig-zagging across the map. */
function tourOrder() {
  const rest = TOUR_STOPS.slice();
  const order = [];
  let cx = player.x, cz = player.z;
  while (rest.length) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < rest.length; i++) {
      const d = Math.hypot(rest[i].x - cx, rest[i].z - cz);
      if (d < bd) { bd = d; bi = i; }
    }
    const s = rest.splice(bi, 1)[0];
    order.push(s); cx = s.x; cz = s.z;
  }
  return order;
}
/* Point the shared route/arrow/minimap machinery at the current tour stop
   (game.tx/tz + the yellow destination marker, same as a fare dropoff).
   The target is the NEAREST ROAD POINT to the landmark pin, not the pin
   itself: pins sit in the middle of buildings (the mall pin is 32 m inside
   its OBB, the stadium pin 236 m from the nearest road), so a pin target
   can never be reached by driving. The marker sits on that road point too;
   the minimap pulse ring stays on the pin itself. Check-off (updateFare)
   accepts either the road point (9 m trigger) or the pin within
   tourPinTrig — the pin rule covers the two stops whose road point falls
   inside the landmark's OBB (mall, Metwally: the player gets pushed to the
   OBB edge, 25–32 m out, but still 33–36 m from the pin, inside the
   pin trigger). tourPinTrig is capped at 60 m so it can never swallow a
   neighbouring stop (closest pair, stadium/clock tower, is 65 m apart). */
function setTourTarget() {
  const stop = tour && tour.order[tour.idx];
  if (!stop) return;
  /* P9 — access override (Task C): probe from the stop's own access point
     when it has one, so the stadium and clock tower get different roads. */
  const px = stop.ax !== undefined ? stop.ax : stop.x;
  const pz = stop.az !== undefined ? stop.az : stop.z;
  const nr = nearestRoad(px, pz, 400);
  const rx = nr ? nr.cx : stop.x, rz = nr ? nr.cz : stop.z;
  const roadD = nr ? nr.d : 0;
  game.tx = rx; game.tz = rz; game.destName = stop.name;
  game.tourPinX = stop.x; game.tourPinZ = stop.z;
  game.tourPinTrig = Math.min(roadD + 40, 60);
  markDest.position.set(rx, 0, rz); markDest.visible = true;
  updateTask();
}
/* Multi-passenger pool (Task 1): ~3 waiting passengers at once in fare/rush
   modes. game.waiting holds {x, z} road points; game.tx/tz always point at
   the NEAREST waiting one (so the route line, HUD arrow and minimap target
   keep working off the same fields). The shift still ends after 3 COMPLETED
   fares (game.fares), not after 3 pickups. */
try { game.best = parseInt(localStorage.getItem('tuktuk3.best') || '0', 10) || 0; } catch (e) {}
{ const _b = $('best'); if (_b) _b.textContent = game.best; }

/* Phase 6 — light Egyptian passenger dialogue. {D} is the destination
   name. pickLine never repeats the previous line from the same pool. */
const BOARD_LINES = ['ودّيني {D}', 'عايز أروح {D}', '{D} لو سمحت', 'على {D} على طول', 'خدني على {D}'];
const THANKS_LINES = ['تسلم إيدك!', 'شكرًا يا أسطى!', 'الله ينور عليك!', 'أحسن توكتوك في المحلة!', 'تمام كده، شكرًا!'];
let lastBoard = -1, lastThanks = -1;
function pickLine(pool, last) {
  let i;
  do { i = (Math.random() * pool.length) | 0; } while (pool.length > 1 && i === last);
  return { line: pool[i], idx: i };
}
/* 2026-12-19 — passenger personalities (replaces the three Phase-6 moods).
   Each one changes three things and they pull against each other, so the
   passenger in the street is a decision, not a reskin:
     timerMult  how much road time he gives you (lower = tighter clock)
     tipBonus   what he adds to the tip (ج)
     patience   how long he stands at the kerb before the rival tuk-tuk
                takes him (multiplies rivalPatience())
     chatter    what he says on the way (a bubble over the HUD)
   مستعجل pays best and waits least; حكّاء keeps you company; ساكت pays a
   little more for silence; كريم pays the most but wants a calm ride. */
const PERSONAS = [
  { key: 'normal', name: 'عادي', timerMult: 1, tipBonus: 0, patience: 1, w: 6, chatter: [] },
  { key: 'hurried', name: 'مستعجل', timerMult: 0.78, tipBonus: 9, patience: 0.6, w: 4,
    chatter: ['بسرعة يا أسطى، أنا متأخر!', 'لو وصلتني بدري هديك زيادة', 'خد أقرب طريق، مش مهم الطريق حلو'] },
  { key: 'talker', name: 'حكّاء', timerMult: 1.05, tipBonus: 3, patience: 1.2, w: 3,
    chatter: ['الشارع ده اتغير خالص يا أسطى', 'أنا كنت ساكن هنا زمان', 'الغزل شغال تاني ولا لسه؟', 'الحياة غالية اليومين دول، مش كده؟'] },
  { key: 'silent', name: 'ساكت', timerMult: 1, tipBonus: 4, patience: 1, w: 3, chatter: [] },
  { key: 'generous', name: 'كريم', timerMult: 1.12, tipBonus: 12, patience: 1.3, w: 2,
    chatter: ['على مهلك، مش مستعجل', 'خد وقتك في الطريق', 'الجو حلو النهاردة'] }
];
function weightedPick(list) {
  let tot = 0;
  for (const m of list) tot += m.w;
  let r = Math.random() * tot;
  for (const m of list) { r -= m.w; if (r <= 0) return m; }
  return list[0];
}
function pickPersona() { return weightedPick(PERSONAS); }

/* ------------------------------------------------------------------ mission types (2026-12-19)
   A shift is no longer five identical fares. Every waiting spot carries one
   job, and the spot's marker colour says which:
     fare      أخضر   مشوار        — the classic passenger ride
     delivery  أزرق   توصيل طلبية  — no passenger: take the parcel, drop it
     stand     برتقالي من الموقف   — three riders board at once, pay ×1.6
     urgent    أحمر   مستعجل       — tight clock, pays ×1.45
     wait      بنفسجي استناني      — he asks you to wait before the trip
   payMult multiplies (base + tip); timerMult multiplies the clock. Nothing
   here touches the driving model. */
const MISSIONS = {
  fare:     { key: 'fare',     name: 'مشوار',        color: 0x7ee0a8, w: 5, payMult: 1,    timerMult: 1 },
  delivery: { key: 'delivery', name: 'توصيل طلبية',  color: 0x7ec8e0, w: 3, payMult: 0.9,  timerMult: 0.92 },
  stand:    { key: 'stand',    name: 'من الموقف',    color: 0xffa94d, w: 2, payMult: 1.6,  timerMult: 1.05 },
  urgent:   { key: 'urgent',   name: 'مستعجل',       color: 0xff7a6b, w: 3, payMult: 1.45, timerMult: 0.7 },
  wait:     { key: 'wait',     name: 'استناني',      color: 0xc9a0ff, w: 2, payMult: 1.15, timerMult: 1.15 }
};
const MISSION_LIST = Object.keys(MISSIONS).map((k) => MISSIONS[k]);
function pickMission() { return weightedPick(MISSION_LIST); }
/* What the passenger says when he boards, per mission. */
const MISSION_BOARD = {
  fare: '', stand: 'احنا تلاتة على نفس الطريق — ',
  urgent: 'مستعجل! الوقت قصير — ', wait: 'استناني شوية قبل ما نتحرك — '
};

/* Generic run end (Phase 6): shared by the shift end, chase win/caught and
   rush win/fail. `label`/`value` fill the overlay's second line
   (مشاوير: N / صمدت: N ث). */
function endRun(title, text, label, value, jingle) {
  if (game.state === 'over') return;
  game.money = Math.round(game.money);   /* petrol leaves fractions behind */
  game.state = 'over';
  running = false;
  /* Task 6 — win jingle on shift/rush/chase/tour wins (call sites pass
     true); caught / failed runs stay silent. */
  if (jingle) sfxJingle();
  /* N6 — bank the run's earnings into the local player wallet (fare/rush
     only — the chase escape bonus and tour/free pay nothing into the wallet).
     A completed shift/rush run also counts toward PLAYER.shifts. This runs
     once per run (the guard above), and partial money from a failed shift
     still banks — you keep what you earned. */
  let banked = 0, bill = 0;
  if ((SET.mode === 'fare' || SET.mode === 'rush') && game.money > 0) {
    /* 2026-12-19 — damage you did not fix at the pump is billed now, at a
       worse rate, so a crashy shift eats its own profit. */
    bill = Math.round((game.damage || 0) * REPAIR_BILL_RATE);
    banked = Math.max(0, game.money - bill);
    PLAYER.wallet += banked;
    if ((SET.mode === 'fare' && game.fares >= SHIFT_FARES) ||
        (SET.mode === 'rush' && game.fares >= RUSH_FARES)) PLAYER.shifts += 1;
    savePlayer();
  }
  game.banked = banked;
  game.bill = bill;
  markPickup.visible = false;
  hideWaitingMarkers();
  markDest.visible = false;
  hidePassenger();
  $('overmoney').textContent = game.money;
  $('overfares').textContent = value;
  const _wr = $('overwalletrow');
  if (_wr) {
    _wr.style.display = banked > 0 ? '' : 'none';
    const _bk = $('overbanked'); if (_bk) _bk.textContent = banked;
    const _wl = $('overwallet'); if (_wl) _wl.textContent = PLAYER.wallet;
  }
  /* 2026-12-19 — what the shift cost: fuel bought at the pump, repairs paid
     there, and the end-of-run bill for what was left bent. */
  const _of = $('overfuel'); if (_of) _of.textContent = Math.round(game.spentFuel || 0);
  const _or = $('overrepair'); if (_or) _or.textContent = Math.round((game.spentRepair || 0) + bill);
  const _sr = $('overspendrow'); if (_sr) _sr.style.display = (game.spentFuel || game.spentRepair || bill) ? '' : 'none';
  paintProfile();
  const _l = $('overlabel'); if (_l) _l.textContent = label;
  $('overtext').textContent = text;
  const _t = $('overtitle'); if (_t) _t.textContent = title;
  /* Phase 6 — run summary: best fare (fare/rush only, hidden when 0) and
     run duration (mm:ss, from startGame). */
  const _b = $('overbest'); if (_b) _b.textContent = game.best;
  const _br = $('overbestrow');
  if (_br) _br.style.display = (game.best > 0 && (SET.mode === 'fare' || SET.mode === 'rush')) ? '' : 'none';
  const _t2 = $('overtime');
  if (_t2) {
    const s = Math.max(0, Math.round((performance.now() - (game.runT0 || performance.now())) / 1000));
    _t2.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  $('over').classList.remove('hidden');
  releaseAll();
  updateTask();
}

/* A shift is 5 completed fares, then the #over overlay shows the totals.
   Fare mode only — rush has its own 5-fare win, chase/free never end a shift.
   The timer is per-fare (pickupFare sets game.limit from the trip length),
   so a 5-fare shift needs no timer change — every fare still gets its own
   full timer. */
const SHIFT_FARES = 5;
function endShift() {
  if (game.fares < SHIFT_FARES || game.state === 'over') return;
  endRun('خلص الشيفت!', 'خلصت الشيفت! عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير.', 'مشاوير:', game.fares, true);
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
const WAITING_N = 5, WAITING_MIN_SEP = 150;
/* Nearest waiting passenger + distance, or null when the pool is empty. */
function nearestWaiting() {
  let best = null, bestD = Infinity;
  for (const w of game.waiting) {
    const d = Math.hypot(w.x - player.x, w.z - player.z);
    if (d < bestD) { bestD = d; best = w; }
  }
  return best ? { w: best, d: bestD } : null;
}
/* Point game.tx/tz at the nearest waiting passenger (route line, HUD arrow
   and minimap all read those fields). */
function syncPickupTarget() {
  const n = nearestWaiting();
  if (n) { game.tx = n.w.x; game.tz = n.w.z; game.dist = n.d; }
}
/* A road point spread away from the other waiting passengers (≥150 m apart
   so they land in different areas, not clustered) and 60–450 m from the
   player. Rejection-samples; falls back to the best-separated candidate. */
function pickWaitingSpot() {
  let fallback = null;
  for (let i = 0; i < 60; i++) {
    const p = roadPointNear(60, 450);
    let ok = true, minSep = Infinity;
    for (const w of game.waiting) {
      const d = Math.hypot(w.x - p.x, w.z - p.z);
      minSep = Math.min(minSep, d);
      if (d < WAITING_MIN_SEP) { ok = false; break; }
    }
    if (ok) return p;
    if (!fallback || minSep > fallback.sep) fallback = { p, sep: minSep };
  }
  return fallback ? fallback.p : roadPointNear(60, 450);
}
function syncWaitingMarkers() {
  for (let i = 0; i < markWait.length; i++) {
    const w = game.waiting[i], m = markWait[i];
    if (w) {
      m.position.set(w.x, 0, w.z); m.visible = true; m.scale.setScalar(1);
      /* 2026-12-19 — the ring/pin colour tells you which job it is before
         you drive over (see MISSIONS). */
      const col = (MISSIONS[w.m] || MISSIONS.fare).color;
      if (m.userData.col !== col) {
        m.userData.col = col;
        for (const c of m.children) if (c.material && c.material.color) c.material.color.setHex(col);
      }
    }
    else { m.visible = false; m.scale.setScalar(1); }
  }
}
/* Top the waiting pool back up to WAITING_N (called at run start and after
   every dropoff/timeout, so ~5 are always waiting). */
/* 2026-12-19 — a waiting spot is a job, not just a point: the mission type
   (MISSIONS) and the personality of the person standing there (PERSONAS)
   are rolled once, when the spot appears, so the marker colour and the
   patience clock agree with what happens when you arrive. */
function makeSpot(p) {
  return { x: p.x, z: p.z, ang: p.ang, m: pickMission(), pax: pickPersona() };
}
function refillWaiting() {
  while (game.waiting.length < WAITING_N) game.waiting.push(makeSpot(pickWaitingSpot()));
  syncWaitingMarkers();
  syncPickupTarget();
}
function newFare() {
  if (SET.mode === 'fare' && game.fares >= SHIFT_FARES) { endShift(); return; }
  if (SET.mode === 'rush' && game.fares >= RUSH_FARES) {
    endRun('خلصت زحمة الذروة!', 'عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير وسط الزحمة. برافو!', 'مشاوير:', game.fares, true);
    return;
  }
  refillWaiting();
  game.state = 'pickup'; game.timeLeft = 0; game.limit = 0;
  game.destName = ''; game.mood = null; game.fareHits = 0; game.warnSec = 0; game.stunt = 0;
  markDest.visible = false; hidePassenger();
  const n = nearestWaiting();
  toast(n ? game.waiting.length + ' ركاب مستنيين — أقرب واحد على بُعد ' + Math.round(n.d) + ' م' : 'راكب على بُعد …', '');
  updateTask();
}
function pickupFare(spot) {
  const mission = MISSIONS[(spot && spot.m) || 'fare'] || MISSIONS.fare;
  const persona = (spot && spot.pax) || PERSONAS[0];
  game.mission = mission;
  game.mood = persona;
  const p = roadPointNear(150, 430);
  const d = Math.hypot(p.x - player.x, p.z - player.z);
  game.tripDist = d; /* fare base scales with the trip length, not with the
     ~0 m left at dropoff (finishFare used to price the remaining distance) */
  game.state = 'dropoff'; game.tx = p.x; game.tz = p.z;
  /* N3: the passenger says where he's going — nearest named street to the
     destination (within 300 m); falls back to just the distance.
     Phase 3: if the dropoff is near a listed destination, name the place
     (e.g. «مول الشيشيني») instead of the street. */
  const destPlace = nearestDestination(p.x, p.z, 120);
  game.destName = destPlace ? destLabel(destPlace) : nearestNamedStreet(p.x, p.z, 300);
  const D = diffParams();
  game.fareHits = 0; game.stunt = 0; /* stunt bonus resets every trip */
  game.comfort = 0.7; /* smooth-driving tip meter (see comfortTick) */
  /* Rush hour: tighter timers on top of the difficulty params. The persona
     and the mission both scale the clock (see PERSONAS / MISSIONS). */
  const baseLimit = SET.mode === 'rush' ? d / (D.timerDiv * 1.2) + D.timerBase * 0.7 : d / D.timerDiv + D.timerBase;
  game.limit = baseLimit * persona.timerMult * mission.timerMult;
  game.timeLeft = game.limit;
  game.warnSec = 0;
  markPickup.visible = false;
  markDest.position.set(p.x, 0, p.z); markDest.visible = true;
  /* 2026-12-19 — mission shape. A delivery has nobody aboard; an
     "استناني" job holds the trip until the passenger is ready (state
     'waitspot', driven from updateFare). */
  game.waitT = 0; game.waitPaid = 0; game.pendX = p.x; game.pendZ = p.z;
  if (mission.key === 'delivery') {
    hidePassenger();
    const shop = destPlace ? destPlace.name : nearestNamedStreet(spot ? spot.x : player.x, spot ? spot.z : player.z, 200);
    toast('خدت الطلبية من ' + (shop || 'المحل') + ' — سلّمها · ' + Math.round(d) + ' م', 'good');
    sfxPickup();
  } else {
    startBoarding();
    sfxBoard(); /* Task 6 — boarding hop, delayed 0.3 s inside sfxBoard */
    /* Boarding line varies (never repeats the previous one); the persona and
       the mission are flagged up front so the player knows the deal. */
    const bl = pickLine(BOARD_LINES, lastBoard); lastBoard = bl.idx;
    const pre = MISSION_BOARD[mission.key] || '';
    const moodPre = persona.key === 'hurried' ? 'مستعجل! ' : persona.key === 'generous' ? 'على مهلك — ' : '';
    toast(game.destName ? '«' + pre + moodPre + bl.line.replace('{D}', game.destName) + '» · ' + Math.round(d) + ' م' : 'وصّل · ' + Math.round(d) + ' م', 'good');
    sfxPickup(); /* Task 6 — pickup chime (was blip 660) */
    if (mission.key === 'wait') {
      game.state = 'waitspot';
      game.waitT = 15 + Math.round(Math.random() * 10);
      game.waitLeft = game.waitT;
      markDest.visible = false;
      /* Stay at the kerb: the route, the arrow and the "did he drive off?"
         check all read tx/tz, so they must point at the pickup spot until
         beginDropoff swaps in the destination. */
      if (spot) { game.tx = spot.x; game.tz = spot.z; }
      toast('«استناني شوية» — اقف جنبه · ' + game.waitT + ' ث', 'good');
    }
  }
  updateTask();
}
/* N6 — the fare flow parks a setTimeout (next fare / shift end) after every
   dropoff. startGame() clears it: without this, a restart (or a mode
   switch + restart) inside that ~1 s window lets the stale timer fire into
   the fresh run — newFare() would drag a free/chase/tour run back to
   'pickup', and a stale rush endRun() would end the new run outright. */
let fareTimer = null;
function finishFare() {
  if (game.state !== 'dropoff') return;
  game.state = 'done';
  const left = game.timeLeft;
  const mission = game.mission || MISSIONS.fare;
  /* 2026-12-18 — the عداد upgrade adds a flat +2 ج per level to the meter
     fare (the tip/smooth/stunt lines are untouched). 2026-12-19 — the base
     and the tip are then scaled by the mission's payMult, and a parcel pays
     a little less than a person. */
  const base = (mission.key === 'delivery' ? 8 : 9) + Math.round((game.tripDist || 0) * 0.02) + 2 * upLevel('meter');
  /* Rush hour pays bigger tips. The tip is the time bonus: full tip when
     more than 40% of the timer is left, half tip otherwise. Phase 6: a
     hurried passenger adds +6 on top. */
  const tipBase = SET.mode === 'rush'
    ? (left > game.limit * 0.4 ? 12 : left > 0 ? 6 : 0)
    : (left > game.limit * 0.4 ? 6 : left > 0 ? 3 : 0);
  const tip = tipBase + (game.mood ? game.mood.tipBonus : 0);
  /* 2026-12-18 — smooth-driving tip: the passenger pays up to 8 ج for a
     ride he did not have to brace for (see comfortTick). Replaces the old
     flat +2 clean-driving bonus. */
  /* 2026-12-18 — the مقاعد upgrade lifts the smooth-driving tip ceiling
     (8 → 10/12/14 ج) without touching how comfort is earned. */
  /* A parcel does not tip for a smooth ride; a waiting job pays for the
     time you stood there (0.35 ج a second). */
  const smooth = mission.key === 'delivery' ? 0
    : Math.round((game.comfort === undefined ? 0.7 : game.comfort) * (8 + 2 * upLevel('seats')));
  const waitFee = Math.round((game.waitT || 0) * 0.35);
  /* Stunt bonus (jump + drift, capped at STUNT_CAP per trip — see awardStunt). */
  const stunt = game.stunt || 0;
  const total = Math.round((base + tip) * mission.payMult) + smooth + stunt + waitFee;
  game.money += total; game.fares += 1;
  if (total > game.best) {
    game.best = total;
    try { localStorage.setItem('tuktuk3.best', String(total)); } catch (e) {}
    const _b = $('best'); if (_b) _b.textContent = total;
  }
  /* Phase 6 — payout breakdown (base + tip + clean bonus) plus a varied
     thanks line, never the same as the previous fare's. */
  const th = pickLine(THANKS_LINES, lastThanks); lastThanks = th.idx;
  const mTag = mission.key === 'fare' ? '' : mission.name + ' · ';
  toast(mTag + th.line + ' +' + total + ' ج (أجرة ' + base + ' + بقشيش ' + tip + (smooth ? ' + سواقة ناعمة ' + smooth : '') + (waitFee ? ' + استنى ' + waitFee : '') + (stunt ? ' + حركات ' + stunt : '') + ')', 'good');
  sfxDropoff(); /* Task 6 — dropoff chime (was blip 880) */
  sfxCash(); /* Task 6 — cha-ching, staggered just after the chime */
  markDest.visible = false;
  startAlighting();
  if (SET.mode === 'fare' && game.fares >= SHIFT_FARES) { fareTimer = setTimeout(endShift, 900); return; }
  if (SET.mode === 'rush' && game.fares >= RUSH_FARES) {
    fareTimer = setTimeout(() => endRun('خلصت زحمة الذروة!', 'عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير وسط الزحمة. برافو!', 'مشاوير:', game.fares, true), 900);
    return;
  }
  fareTimer = setTimeout(newFare, 900);
}
function failFare() {
  if (game.state !== 'dropoff') return;
  game.state = 'done';
  toast('خلص الوقت!', 'bad');
  sfxCancel(); /* Task 6 — timeout alert (two descending notes) */
  markDest.visible = false; startAlighting();
  /* Rush hour: one timed-out fare ends the run. Normal fares just get a new one. */
  if (SET.mode === 'rush') {
    endRun('الزحمة غلبتك!', 'الوقت خلص والراكب نزل وسط الزحمة. عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير.', 'مشاوير:', game.fares);
    return;
  }
  fareTimer = setTimeout(newFare, 1100);
}
function updateFare(dt) {
  /* Chase mode: survive the timer; the win is checked here, the caught check
     lives in updatePolice. Free roam has no fares at all. */
  if (game.state === 'chase') {
    game.chaseT += dt;
    if (game.chaseT >= CHASE_SURVIVE) {
      game.money += 150; // escape bonus
      endRun('هربت من المرور!', 'صمدت ' + CHASE_SURVIVE + ' ثانية والمرور زهق منك. مكافأة الهروب +150 ج.', 'صمدت:', CHASE_SURVIVE, true);
    }
    return;
  }
  /* N1 — tour mode: no timer, no fares. Drive up to the current landmark
     (same trigger distance as a dropoff) to check it off, then the next
     stop becomes the target; finishing all 13 ends the run. */
  if (game.state === 'tour') {
    const stop = tour && tour.order[tour.idx];
    if (!stop) return;
    markDest.rotation.y += dt * 1.2;
    const td = Math.hypot(game.tx - player.x, game.tz - player.z);
    game.dist = td;
    /* Check-off: at the road point, or close enough to the landmark pin
       (see setTourTarget — the pin rule covers stops whose road point
       falls inside the landmark's OBB). */
    const pd = Math.hypot((game.tourPinX || 0) - player.x, (game.tourPinZ || 0) - player.z);
    if (td < diffParams().trigger || pd < (game.tourPinTrig || 0)) {
      tour.idx++;
      blip(880);
      if (tour.idx >= tour.order.length) {
        markDest.visible = false;
        endRun('خلصت الجولة!', 'زرت كل المعالم الـ ' + tour.order.length + ' في المحلة. برافو!', 'معالم:', tour.order.length, true);
      } else {
        toast('✓ ' + stop.name + ' — ' + tour.idx + '/' + tour.order.length + ' معلم', 'good');
        setTourTarget();
      }
    }
    return;
  }
  /* 2026-12-19 — "استناني" job: the passenger is aboard but not ready. He
     waits a few seconds at the kerb; you have to stay put (drive off and he
     gets out). The trip clock only starts when he says go. */
  if (game.state === 'waitspot') {
    game.waitLeft -= dt;
    const stayD = Math.hypot(game.tx - player.x, game.tz - player.z);
    game.dist = stayD;
    if (stayD > 28) {
      toast('الراكب زهق ونزل ومشي!', 'bad');
      sfxCancel();
      game.state = 'done';
      markDest.visible = false;
      startAlighting();
      if (SET.mode === 'rush') {
        endRun('الزحمة غلبتك!', 'الراكب نزل قبل ما تتحركوا. عملت ' + game.money + ' ج في ' + game.fares + ' مشاوير.', 'مشاوير:', game.fares);
      } else fareTimer = setTimeout(newFare, 1100);
      updateTask();
      return;
    }
    if (game.waitLeft <= 0) beginDropoff();
    return;
  }
  if (game.state !== 'pickup' && game.state !== 'dropoff') return;
  const d = Math.hypot(game.tx - player.x, game.tz - player.z);
  game.dist = d;
  const trig = diffParams().trigger;
  if (game.state === 'pickup') {
    /* Multi-passenger: the target is always the NEAREST waiting passenger;
       driving into any one of them boards that one, the rest stay waiting. */
    const n = nearestWaiting();
    if (n) { game.tx = n.w.x; game.tz = n.w.z; game.dist = n.d; }
    const tNow = performance.now() / 1000;
    for (let i = 0; i < markWait.length; i++) {
      const m = markWait[i], w = game.waiting[i];
      if (!m.visible || !w) continue;
      m.rotation.y += dt * 1.2;
      /* Nearest passenger is highlighted: slightly bigger + pulsing. */
      m.scale.setScalar(n && w === n.w ? 1.15 + Math.sin(tNow * 4) * 0.08 : 1);
    }
    if (n && n.d < trig) {
      const spot = n.w;
      game.waiting.splice(game.waiting.indexOf(spot), 1);
      syncWaitingMarkers();
      pickupFare(spot);
    }
  } else if (game.state === 'dropoff') {
    game.timeLeft -= dt;
    /* 2026-12-19 — a talkative passenger says something on the way. */
    if (game.mood && game.mood.chatter && game.mood.chatter.length) {
      game.chatterT = (game.chatterT === undefined ? 9 : game.chatterT) - dt;
      if (game.chatterT <= 0) { game.chatterT = 12 + Math.random() * 9; paxSay(pick(game.mood.chatter)); }
    }
    /* Task 6 — timer warning: one beep per whole second in the last 10 s
       (game.warnSec remembers the last second beeped, so it can't stack). */
    if (game.timeLeft <= 10 && game.timeLeft > 0) {
      const s = Math.ceil(game.timeLeft);
      if (s !== game.warnSec) { game.warnSec = s; sfxWarn(); }
    }
    markDest.rotation.y += dt * 1.2;
    if (d < trig) finishFare();
    else if (game.timeLeft <= 0) failFare();
  }
}

/* 2026-12-19 — the "استناني" job: the passenger is ready, the trip clock
   starts now and the destination marker goes live. */
function beginDropoff() {
  game.state = 'dropoff';
  game.tx = game.pendX; game.tz = game.pendZ;
  game.waitPaid = game.waitT;
  markDest.position.set(game.pendX, 0, game.pendZ);
  markDest.visible = true;
  const D = diffParams();
  const mission = game.mission || MISSIONS.fare;
  const persona = game.mood || PERSONAS[0];
  const baseLimit = SET.mode === 'rush'
    ? game.tripDist / (D.timerDiv * 1.2) + D.timerBase * 0.7
    : game.tripDist / D.timerDiv + D.timerBase;
  game.limit = baseLimit * persona.timerMult * mission.timerMult;
  game.timeLeft = game.limit;
  game.warnSec = 0;
  game.comfort = 0.7;
  toast('يلا بينا — ' + game.destName + ' · ' + Math.round(game.tripDist) + ' م', 'good');
  sfxBoard();
  updateTask();
}
/* A small speech bubble over the HUD for passenger chatter (the toast is
   reserved for fares, timers and money). */
let paxSayT = null;
function paxSay(msg) {
  const el = $('paxsay');
  if (!el || !msg) return;
  el.textContent = '«' + msg + '»';
  el.classList.add('show');
  clearTimeout(paxSayT);
  paxSayT = setTimeout(() => el.classList.remove('show'), 3600);
}

/* Collisions cost TIME, never an instant fail (Phase 2). Cheap: only the
   active cars/peds, whose last drawn positions are cached on c.x/c.z and
   p.x/p.z by updateTraffic/updatePeds. One hit per 1.5 s, none in the first
   3 s after (re)start. */
let hitCooldown = 0, hitGrace = 0;
function checkHits(dt) {
  if (hitGrace > 0) { hitGrace -= dt; return; }
  if (hitCooldown > 0) { hitCooldown -= dt; return; }
  /* Fares, chase, tour and free roam all collide (the player always slows
     down); only fare modes lose money/time. 'done'/'over' never collide. */
  if (game.state !== 'pickup' && game.state !== 'dropoff' && game.state !== 'waitspot' && game.state !== 'chase' && game.state !== 'free' && game.state !== 'tour') return;
  if ((player.jumpY || 0) > 0.3) return; /* airborne: a jump hops over traffic */
  const inFare = game.state === 'dropoff';
  const nCars = effTraffic();
  for (let i = 0; i < nCars; i++) {
    const c = cars[i];
    if (c.x === undefined) continue;
    if (Math.hypot(c.x - player.x, c.z - player.z) < 2.6) {
      hitCooldown = 1.5;
      player.speed *= 0.4;
      if (inFare) { game.timeLeft = Math.max(0, game.timeLeft - 5); game.fareHits = (game.fareHits || 0) + 1; toast('خبطت عربية! −5 ث', 'bad'); }
      else if (game.state === 'pickup') { game.money = Math.max(0, game.money - 1); toast('خبطت عربية! −1 ج', 'bad'); }
      /* 2026-12-19 — body damage: repaired at a petrol station for money,
         or billed at the end of the run (see updateService / endRun). */
      game.damage = clamp((game.damage || 0) + 7, 0, 100);
      if (inFare) game.comfort = clamp((game.comfort === undefined ? 0.7 : game.comfort) - 0.3, 0, 1);
      else toast('خبطت عربية!', 'bad');
      sfxThudCar(); /* Task 6 — car thud (was blip 180) */
      return;
    }
  }
  if (Math.abs(player.speed) <= 1) return;
  const nPeds = effPeds();
  for (let i = 0; i < nPeds; i++) {
    const p = peds[i];
    if (p.x === undefined) continue;
    if (Math.hypot(p.x - player.x, p.z - player.z) < 1.9) {
      hitCooldown = 1.5;
      player.speed *= 0.4;
      p.flee = Math.min((p.flee || 0) + 3.5, 6);
      p.fleeT = 1.4;
      if (inFare) { game.timeLeft = Math.max(0, game.timeLeft - 3); game.fareHits = (game.fareHits || 0) + 1; toast('خبطت حد! −3 ث', 'bad'); }
      else if (game.state === 'pickup') { game.money = Math.max(0, game.money - 1); toast('خبطت حد! −1 ج', 'bad'); }
      game.damage = clamp((game.damage || 0) + 4, 0, 100);
      if (inFare) game.comfort = clamp((game.comfort === undefined ? 0.7 : game.comfort) - 0.45, 0, 1);
      else toast('خبطت حد!', 'bad');
      sfxThudPed(); /* Task 6 — ped bump, softer + higher than the car thud (was blip 180) */
      return;
    }
  }
}

/* ------------------------------------------------------------------ fuel, repairs, petrol stations (2026-12-19)
   The money had to become a decision, not a score. A shift now costs:
     - بنزين: the tank drains with speed and distance. A full tank is ~5
       minutes of steady driving, so a 5-fare shift usually needs one stop.
       Refuelling is paid from the money in your hand, then the wallet.
     - إصلاح: every crash dents the body. Damage is repaired at the same
       station for money, or billed at the end of the run (a worse rate),
       so a reckless shift eats its own profit.
   Both prices are per unit, so a top-up is proportional: a quick splash
   costs what it gives. Nothing here touches speed, steering, jump or
   drift; an empty tank only cuts the throttle (the engine is off), which
   is what an empty tank should do.
   The four stations are the real El Mahalla petrol stations from OSM
   (amenity=fuel), converted with the map's own lat/lon formula and snapped
   to the nearest drivable road, so every one of them is reachable. */
const FUEL_PRICE = 0.15;        /* ج per tank unit — a full 100-unit tank = 15 ج */
const REPAIR_PRICE = 0.35;      /* ج per damage point at the pump */
const REPAIR_BILL_RATE = 0.5;   /* ج per damage point left unrepaired at run end */
const FUEL_UNITS_PER_S = 30;    /* pump flow */
const REPAIR_PTS_PER_S = 18;    /* workshop speed */
function fuelMax() { return 100 + 25 * upLevel('tank'); }
function ecoMult() { return 1 - 0.15 * upLevel('eco'); }
const STATIONS = [
  { name: 'بنزينة الأسيوطي', lat: 30.9791418, lon: 31.177436 },
  { name: 'بنزينة الكموني', lat: 30.9749345, lon: 31.1684864 },
  { name: 'بنزينة التعاون', lat: 30.9648773, lon: 31.1631907 },
  { name: 'بنزينة لواية', lat: 30.9662107, lon: 31.1634714 }
].map((st) => ({
  name: st.name,
  x: (st.lon - 31.1683) * 95430,
  z: (30.9724 - st.lat) * 110540,
  r: 18
}));
/* Snap every pump onto the road (the OSM point can sit inside the station
   forecourt, off the drivable network). */
for (const st of STATIONS) {
  const nr = nearestRoad(st.x, st.z, 400);
  if (nr) { st.x = nr.cx; st.z = nr.cz; }
}
/* A simple canopy + pumps + sign per station (4 groups, ~6 meshes each —
   cheap enough for the low-quality path, and they read as a بنزينة from
   the road). */
(function buildStations() {
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.8 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.7, metalness: 0.3 });
  const pumpMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.6 });
  const signMat = new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.7, emissive: 0x1b3d63, emissiveIntensity: 0.5 });
  for (const st of STATIONS) {
    const g = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.BoxGeometry(9, 0.45, 6), roofMat);
    roof.position.y = 3.9; g.add(roof);
    for (const dx of [-3.4, 3.4]) for (const dz of [-2.1, 2.1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.9, 0.35), postMat);
      post.position.set(dx, 1.95, dz); g.add(post);
    }
    for (const dx of [-2.2, 2.2]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 0.6), pumpMat);
      pump.position.set(dx, 0.75, 0); g.add(pump);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 0.65), signMat);
      head.position.set(dx, 1.65, 0); g.add(head);
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.4, 0.35), postMat);
    sign.position.set(-6.4, 1.2, 0); g.add(sign);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.1, 2.6), signMat);
    board.position.set(-6.4, 2.7, 0); g.add(board);
    /* Sit the canopy beside the road, not on it: offset along the road
       normal so traffic keeps its lane. */
    const nr = nearestRoad(st.x, st.z, 60);
    let px = 1, pz = 0;
    if (nr && nr.seg) {
      const dx = nr.seg.x2 - nr.seg.x1, dz = nr.seg.z2 - nr.seg.z1;
      const L = Math.hypot(dx, dz) || 1;
      px = -dz / L; pz = dx / L;
    }
    g.position.set(st.x + px * 15, 0, st.z + pz * 15);
    g.rotation.y = Math.atan2(-px, -pz);
    scene.add(g);
    st.cx = st.x + px * 15; st.cz = st.z + pz * 15;
    /* A small blue marker on the road point so the pump is findable. */
    st.marker = makeMarker(0x6fd3ff);
    st.marker.position.set(st.x, 0, st.z);
    st.marker.scale.setScalar(0.5);
  }
})();
function stationNear() {
  for (const st of STATIONS) if (Math.hypot(st.x - player.x, st.z - player.z) < st.r) return st;
  return null;
}
/* Pay a cost from the money in hand first, then the wallet. Returns false
   (and takes nothing) when the two cannot cover it. */
function payCost(cost) {
  if (cost <= 0) return true;
  if (game.money + PLAYER.wallet + 1e-6 < cost) return false;
  let left = cost;
  const a = Math.min(game.money, left);
  game.money -= a; left -= a;
  if (left > 1e-6) {
    const b = Math.min(PLAYER.wallet, left);
    PLAYER.wallet -= b; left -= b;
    if (b > 0) savePlayer();
  }
  return left <= 1e-6;
}
/* Tank drain: an idle engine sips, speed burns. 100 units ≈ 5 minutes at
   45 km/h, so a long shift wants a stop at the pump. */
function updateFuel(dt) {
  if (game.state === 'over') return;
  const kmh = Math.abs(player.speed) * 3.6;
  const burn = (0.10 + 0.0052 * kmh) * ecoMult();
  const before = game.fuel;
  game.fuel = Math.max(0, game.fuel - burn * dt);
  if (before > 0 && game.fuel <= 0 && !game.fuelWarned) {
    game.fuelWarned = true;
    toast('البنزين خلص! الموتور وقف — عبي أو اطلب جركن', 'bad');
    sfxCancel();
  }
  if (game.fuel > 6) game.fuelWarned = false;
  updateService(dt);
}
/* Standing still inside a station forecourt: fill the tank, then fix the
   body, both paid per unit while you wait. Driving off stops it. */
let serviceMsg = '';
function updateService(dt) {
  const st = stationNear();
  game.atStation = st ? st.name : '';
  if (!st) { serviceMsg = ''; return; }
  if (Math.abs(player.speed) > 1.6) { serviceMsg = st.name + ' — قف عشان تعبي'; return; }
  let did = '';
  if (game.fuel < fuelMax() - 0.5) {
    const want = Math.min(fuelMax() - game.fuel, FUEL_UNITS_PER_S * dt);
    const afford = Math.min(want, (game.money + PLAYER.wallet) / FUEL_PRICE);
    if (afford > 0.02 && payCost(afford * FUEL_PRICE)) {
      game.fuel = Math.min(fuelMax(), game.fuel + afford);
      game.spentFuel = (game.spentFuel || 0) + afford * FUEL_PRICE;
      did = 'بتعبي بنزين';
    } else if (!game.noMoneyWarn) {
      game.noMoneyWarn = true;
      toast('مش معاك فلوس تعبي بنزين', 'bad');
    }
  } else if (game.damage > 0.5) {
    const want = Math.min(game.damage, REPAIR_PTS_PER_S * dt);
    const afford = Math.min(want, (game.money + PLAYER.wallet) / REPAIR_PRICE);
    if (afford > 0.02 && payCost(afford * REPAIR_PRICE)) {
      game.damage = Math.max(0, game.damage - afford);
      game.spentRepair = (game.spentRepair || 0) + afford * REPAIR_PRICE;
      did = 'بتصلّح العربية';
    }
  }
  serviceMsg = did
    ? st.name + ' — ' + did + ' · بنزين ' + Math.round(game.fuel) + '/' + fuelMax() + ' · معاك ' + Math.round(game.money + PLAYER.wallet) + ' ج'
    : (game.fuel >= fuelMax() - 0.5 && game.damage <= 0.5 ? st.name + ' — تمام، متكمل' : '');
}
/* Jerry-can rescue: the one way out of an empty tank when no pump is near.
   Six pounds, or free when you have nothing at all (a nearby driver helps
   out) — so an empty tank can never strand a run with no money. */
function buyJerry() {
  if (game.fuel > 0.5) return;
  const cost = 6;
  if (payCost(cost)) toast('جركن بنزين — ' + cost + ' ج', 'good');
  else toast('الأسطى اللي جنبك عطاك جركن ببلاش', '');
  game.fuel = Math.min(fuelMax(), game.fuel + 25);
  game.fuelWarned = false;
  sfxCash();
  updateHUD(1);
}

/* ------------------------------------------------------------------ rival tuk-tuk (2026-12-18)
   A second driver works the same streets. Every waiting passenger has a
   clock: once he has stood there longer than the rival's patience, the
   green tuk-tuk (tuk2 — the same model the garage sells, so no new geometry)
   shows up ~110 m down the street, drives to him and takes the fare. The
   player loses that passenger and a fresh one appears somewhere else, so
   dawdling has a price even when nobody is chasing him.
   Patience is the progression lever: 40 s base, +8 s per سمعة level, and
   the difficulty shifts it. If the player is driving the green tuk himself
   the rival stays home (one tuk per colour).
   Nothing here touches the player's physics: the rival drives in a straight
   line along the street it spawned on, ignores the road-graph and the
   collision system entirely, and only reads/writes game.waiting. */
const RIVAL_SPEED = 11;
const rival = { on: false, phase: 'idle', t: 0, w: null, x: 0, z: 0, ang: 0, dx: 0, dz: 0, wheelSpin: 0, stolen: 0 };
const rivalAge = new Map();          /* waiting-spot object -> seconds waited */
const rivalWheels = (() => {
  const p = vehParts(tuk2);
  return ['F', 'L', 'R', 'FL', 'FR', 'RL', 'RR'].map((k) => p.wheels[k]).filter(Boolean);
})();
function rivalPatience() {
  const d = SET.difficulty === 'hard' ? -8 : SET.difficulty === 'easy' ? 8 : 0;
  return 40 + upLevel('rep') * 8 + d;
}
/* 2026-12-19 — a personality's own patience: a مستعجل gets picked up by the
   rival tuk-tuk sooner, a كريم waits longer. */
function spotPatience(w) {
  return rivalPatience() * ((w && w.pax && w.pax.patience) || 1);
}
function rivalAllowed() { return PLAYER.activeVehicle !== 'tuk2' && (SET.mode === 'fare' || SET.mode === 'rush'); }
function hideRival() {
  rival.on = false; rival.phase = 'idle'; rival.w = null;
  if (PLAYER.activeVehicle !== 'tuk2') tuk2.visible = false;
  updateTask();
}
function startRival(w) {
  /* the waiting spot came from lineAt(li, d), so w.ang is the exact heading
     of the street it stands on — use it when present, otherwise the nearest
     road segment. (A crossing street's normal used to send the rival off at
     right angles, which is why he could miss a passenger on a bend.) */
  let dx, dz;
  if (typeof w.ang === 'number') {
    dx = Math.sin(w.ang); dz = Math.cos(w.ang);
  } else {
    const nr = nearestRoad(w.x, w.z, 60);
    if (!nr || !nr.seg) return;
    const sgm = nr.seg;
    const len = Math.hypot(sgm.x2 - sgm.x1, sgm.z2 - sgm.z1) || 1;
    dx = (sgm.x2 - sgm.x1) / len; dz = (sgm.z2 - sgm.z1) / len;
  }
  /* approach from whichever end is further from the player, so the rival
     does not materialise in front of him */
  const ax = w.x + dx * 110, az = w.z + dz * 110;
  const bx = w.x - dx * 110, bz = w.z - dz * 110;
  if (Math.hypot(bx - player.x, bz - player.z) > Math.hypot(ax - player.x, az - player.z)) {
    rival.x = bx; rival.z = bz;
  } else { rival.x = ax; rival.z = az; dx = -dx; dz = -dz; }
  rival.dx = dx; rival.dz = dz;
  rival.ang = Math.atan2(dx, dz);
  rival.w = w; rival.on = true; rival.phase = 'drive'; rival.t = 0;
  tuk2.position.set(rival.x, 0, rival.z);
  tuk2.rotation.y = rival.ang;
  tuk2.visible = true;
  toast('توكتوك تاني بيروح على الراكب! بسرعة', 'bad');
  updateTask();
}
function stealFare() {
  const w = rival.w;
  const i = w ? game.waiting.indexOf(w) : -1;
  if (i >= 0) {
    game.waiting.splice(i, 1);
    rivalAge.delete(w);
    syncWaitingMarkers();
    refillWaiting();
    toast('توكتوك تاني خطف الراكب!', 'bad');
    rival.stolen++;
    sfxCancel();
  }
  rival.w = null;
  rival.phase = 'leave'; rival.t = 2.6;
  updateTask();
}
function updateRival(dt) {
  if (!rivalAllowed()) { if (rival.on) hideRival(); return; }
  /* forget ages of passengers that are gone (picked up or stolen) */
  if (rivalAge.size) for (const [w] of rivalAge) if (game.waiting.indexOf(w) < 0) rivalAge.delete(w);
  if (game.state === 'pickup') {
    for (const w of game.waiting) rivalAge.set(w, (rivalAge.get(w) || 0) + dt);
  }
  if (!rival.on) {
    if (game.state !== 'pickup' || !game.waiting.length) return;
    const pat = rivalPatience();
    const near = nearestWaiting();
    let target = null, bestAge = 0;
    for (const w of game.waiting) {
      const age = rivalAge.get(w) || 0;
      const wp = spotPatience(w);
      if (age < wp) continue;
      /* the passenger the player is already driving at is spared a little
         longer, so the rival punishes standing still, not a long approach */
      if (near && w === near.w && age < wp * 1.6) continue;
      if (age > bestAge) { bestAge = age; target = w; }
    }
    if (target) startRival(target);
    return;
  }
  if (rival.phase === 'drive') {
    const w = rival.w;
    const d = w ? Math.hypot(w.x - rival.x, w.z - rival.z) : 0;
    if (d < 9) { rival.phase = 'steal'; rival.t = 0.9; }
    else {
      rival.x += rival.dx * RIVAL_SPEED * dt;
      rival.z += rival.dz * RIVAL_SPEED * dt;
      rival.ang = Math.atan2(rival.dx, rival.dz);
      rival.t += dt;
      if (rival.t > 22) { hideRival(); return; }   /* never reached him (a gap in the map) */
    }
  } else if (rival.phase === 'steal') {
    rival.t -= dt;
    if (rival.t <= 0) stealFare();
  } else if (rival.phase === 'leave') {
    rival.t -= dt;
    rival.x += rival.dx * RIVAL_SPEED * dt;
    rival.z += rival.dz * RIVAL_SPEED * dt;
    if (rival.t <= 0) { hideRival(); return; }
  }
  rival.wheelSpin += RIVAL_SPEED * dt * 2.6;
  for (const wh of rivalWheels) wh.rotation.x = rival.wheelSpin;
  tuk2.position.set(rival.x, 0, rival.z);
  tuk2.rotation.y = rival.ang;
  tuk2.visible = true;
}
/* The task line warns while the rival is on his way (both the fare-mode
   branches of updateTask/updateHUD read this). */
function rivalWarn() { return rival.on ? ' — في توكتوك تاني بيروحله!' : ''; }

/* ------------------------------------------------------------------ hud */
let hudT = 0;
const elMoney = $('money'), elFares = $('fares'), elTask = $('taskline'),
  elStreet = $('street'), elTimerWrap = $('timerwrap'), elTimer = $('timerfill'),
  elSmoothWrap = $('smoothwrap'), elSmooth = $('smoothfill'),
  elWallet = $('wallet'), /* N6: wallet balance on the HUD */
  elArrow = $('arrow'), elArrowT = $('arrowt'),
  /* 2026-12-19 — fuel + condition bars, station line, jerry-can button. */
  elFuel = $('fuelfill'), elFuelPct = $('fuelpct'), elDmg = $('dmgfill'), elDmgPct = $('dmgpct'),
  elService = $('serviceline'), elJerry = $('jerry'), elClock = $('clockchip');
/* What the dropoff line says, per mission type. */
function missionVerb() {
  const m = game.mission || MISSIONS.fare;
  if (m.key === 'delivery') return 'سلّم الطلبية';
  if (m.key === 'stand') return 'وصّل التلاتة';
  if (m.key === 'urgent') return 'وصّل بسرعة (مستعجل)';
  return 'وصّل الراكب';
}
function clockStr() {
  const h = SET.tod === 'auto' ? cityClock.h
    : SET.tod === 'night' ? 22 : SET.tod === 'dusk' ? 18.4 : 12.5;
  const hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return h12 + ':' + String(mm).padStart(2, '0') + (hh < 12 ? ' ص' : ' م');
}
function updateTask() {
  if (game.state === 'free') elTask.textContent = 'طيران حر — سوق براحتك';
  else if (game.state === 'tour') {
    /* N1 — tour: current stop + progress (distance is appended live by
       updateHUD, same as the pickup line). */
    const stop = tour && tour.order[tour.idx];
    elTask.textContent = stop
      ? 'جولة المعالم — ' + stop.name + ' · ' + (tour.idx + 1) + '/' + tour.order.length
      : 'جولة المعالم';
  }
  else if (game.state === 'chase') elTask.textContent = 'اهرب من المرور! صمدت ' + Math.ceil(game.chaseT || 0) + ' / ' + CHASE_SURVIVE + ' ث';
  else if (game.state === 'pickup') elTask.textContent = game.waiting.length > 1
    ? game.waiting.length + ' ركاب مستنيين — اختار أقرب واحد' + (SET.mode === 'rush' ? ' — زحمة!' : '') + rivalWarn()
    : (SET.mode === 'rush' ? 'روح ناحية الراكب — زحمة!' : 'روح ناحية الراكب') + rivalWarn();
  else if (game.state === 'waitspot') elTask.textContent = 'استنى الراكب — ' + Math.ceil(game.waitLeft || 0) + ' ث';
  else if (game.state === 'dropoff') {
    /* The mission and the passenger's personality both ride along on the
       task line, so the deal stays visible for the whole trip. */
    const ms = game.mood && game.mood.key !== 'normal' ? ' — ' + game.mood.name : '';
    const rush = SET.mode === 'rush' ? ' — بسرعة!' : '';
    elTask.textContent = game.destName
      ? missionVerb() + ' — ' + game.destName + ms + rush
      : missionVerb() + ms + rush;
  }
  else if (game.state === 'over') elTask.textContent = SET.mode === 'fare' ? 'خلص الشيفت!' : 'خلص الجيم!';
  else if (game.state === 'done') elTask.textContent = 'تمام! راكب جديد جاي…';
  else elTask.textContent = 'وصّل الراكب';
}
function toast(msg, cls) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'show ' + (cls || '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = ''; }, 1400);
}
/* ------------------------------------------------------------------ compass (N1, Task 5a)
   Heading from player.ang: forward is (sin ang, cos ang) in (x east, z
   south), so north is -z and the compass bearing is atan2(east, north). */
function headingDeg() {
  return (Math.atan2(Math.sin(player.ang), -Math.cos(player.ang)) * 180 / Math.PI + 360) % 360;
}
function compassName(h) {
  if (h < 22.5 || h >= 337.5) return 'شمال';
  if (h < 67.5) return 'شمال شرق';
  if (h < 112.5) return 'شرق';
  if (h < 157.5) return 'جنوب شرق';
  if (h < 202.5) return 'جنوب';
  if (h < 247.5) return 'جنوب غرب';
  if (h < 292.5) return 'غرب';
  return 'شمال غرب';
}
/* Nearest DESTINATIONS entries with distance + relative bearing (0 = dead
   ahead, + = to the right). Shared by the compass strip and the minimap
   edge arrows. */
function nearestLandmarks(n) {
  if (typeof DESTINATIONS === 'undefined') return [];
  const h = headingDeg();
  return DESTINATIONS.map((d) => {
    const dx = d.x - player.x, dz = d.z - player.z;
    const brg = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
    return { id: d.id, name: d.name, category: d.category, x: d.x, z: d.z,
      d: Math.hypot(dx, dz), rel: ((brg - h + 540) % 360) - 180 };
  }).sort((a, b) => a.d - b.d).slice(0, n);
}
const elCompassStrip = $('compass-strip'), elCompassNear = $('compass-near');
const cctx = elCompassStrip ? elCompassStrip.getContext('2d') : null;
const CARD_NAMES = { 0: 'شمال', 45: 'شمال شرق', 90: 'شرق', 135: 'جنوب شرق', 180: 'جنوب', 225: 'جنوب غرب', 270: 'غرب', 315: 'شمال غرب' };
function drawCompassStrip(h) {
  if (!cctx) return;
  const W = elCompassStrip.width, H = elCompassStrip.height;
  cctx.clearRect(0, 0, W, H);
  const span = 150; /* degrees visible across the strip */
  const px = W / span, cx = W / 2;
  cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
  const start = Math.floor((h - span / 2) / 15) * 15;
  for (let d = start; d <= h + span / 2; d += 15) {
    const dn = ((d % 360) + 360) % 360;
    const x = cx + (((d - h + 540) % 360) - 180) * px;
    const isCard = dn % 90 === 0, isMid = dn % 45 === 0;
    cctx.strokeStyle = 'rgba(255,255,255,.85)';
    cctx.lineWidth = isCard ? 3 : isMid ? 2 : 1;
    cctx.beginPath(); cctx.moveTo(x, 6); cctx.lineTo(x, isCard ? 22 : isMid ? 17 : 12); cctx.stroke();
    if (isCard) {
      cctx.fillStyle = '#ffd479'; cctx.font = 'bold 18px Cairo, Tahoma, sans-serif';
      cctx.fillText(CARD_NAMES[dn], x, 36);
    } else if (isMid) {
      cctx.fillStyle = 'rgba(255,255,255,.75)'; cctx.font = '13px Cairo, Tahoma, sans-serif';
      cctx.fillText(CARD_NAMES[dn], x, 36);
    }
  }
  /* Centre caret + live heading readout. */
  cctx.fillStyle = '#ff9d5c';
  cctx.beginPath(); cctx.moveTo(cx - 7, 0); cctx.lineTo(cx + 7, 0); cctx.lineTo(cx, 9); cctx.closePath(); cctx.fill();
  cctx.fillStyle = '#fff'; cctx.font = 'bold 15px Cairo, Tahoma, sans-serif';
  cctx.fillText(compassName(h) + ' ' + Math.round(h) + '°', cx, 56);
}
const COMPASS_ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
let compassCache = '';
function updateCompass() {
  const h = headingDeg();
  if (cctx) drawCompassStrip(h);
  if (elCompassNear) {
    const html = nearestLandmarks(3).map((n) =>
      '<span>' + COMPASS_ARROWS[((Math.round(n.rel / 45) % 8) + 8) % 8] + ' ' + n.name + ' · ' + Math.round(n.d) + ' م</span>'
    ).join(' &nbsp;•&nbsp; ');
    if (html !== compassCache) { compassCache = html; elCompassNear.innerHTML = html; }
  }
}

function updateHUD(dt) {
  hudT += dt;
  if (hudT < 0.1) return;
  hudT = 0;
  elMoney.textContent = Math.round(game.money);   /* petrol leaves fractions behind */
  /* Fare/rush show shift progress (fares / shift length), other modes the plain count. */
  elFares.textContent = SET.mode === 'fare' ? game.fares + '/' + SHIFT_FARES
    : SET.mode === 'rush' ? game.fares + '/' + RUSH_FARES : game.fares;
  if (elWallet) elWallet.textContent = PLAYER.wallet; /* N6: wallet on the HUD */
  /* Chase countdown on the task line (refreshed with the HUD, 10x/sec). */
  if (game.state === 'chase') elTask.textContent = 'اهرب من المرور! صمدت ' + Math.ceil(game.chaseT || 0) + ' / ' + CHASE_SURVIVE + ' ث';
  /* Pickup task line, live: how many are waiting + distance to the nearest
     and what job he is offering (see MISSIONS). */
  if (game.state === 'pickup') {
    const n = nearestWaiting();
    const job = n && n.w && n.w.m ? ' · ' + (MISSIONS[n.w.m] || MISSIONS.fare).name : '';
    elTask.textContent = game.waiting.length > 1
      ? game.waiting.length + ' مستنيين — أقرب واحد ' + (n ? Math.round(n.d) : '…') + ' م' + job + (SET.mode === 'rush' ? ' — زحمة!' : '') + rivalWarn()
      : (SET.mode === 'rush' ? 'روح ناحية الراكب — زحمة!' : 'روح ناحية الراكب') + job + rivalWarn();
  }
  /* 2026-12-19 — the wait job counts down on the task line. */
  if (game.state === 'waitspot') {
    elTask.textContent = 'استنى الراكب — ' + Math.ceil(game.waitLeft || 0) + ' ث';
  }
  if (game.state === 'dropoff' && game.destName) {
    const ms = game.mood && game.mood.key !== 'normal' ? ' — ' + game.mood.name : '';
    elTask.textContent = missionVerb() + ' — ' + game.destName + ms + (SET.mode === 'rush' ? ' — بسرعة!' : '');
  }
  /* Vitals: fuel and body condition (2026-12-19). */
  if (elFuel) {
    const fmax = fuelMax();
    const f = clamp((game.fuel === undefined ? fmax : game.fuel) / fmax, 0, 1);
    elFuel.style.width = (f * 100).toFixed(0) + '%';
    elFuel.className = f < 0.15 ? 'bad' : f < 0.35 ? 'warn' : '';
    if (elFuelPct) elFuelPct.textContent = Math.round(f * 100) + '%';
  }
  if (elDmg) {
    const dmg = clamp(game.damage || 0, 0, 100);
    elDmg.style.width = (100 - dmg).toFixed(0) + '%';
    elDmg.className = dmg > 65 ? 'bad' : dmg > 30 ? 'warn' : '';
    if (elDmgPct) elDmgPct.textContent = dmg < 5 ? 'تمام' : dmg < 35 ? 'خفيف' : dmg < 70 ? 'مخبوط' : 'تعبان';
  }
  if (elService) {
    elService.textContent = serviceMsg || '';
    elService.classList.toggle('hidden', !serviceMsg);
  }
  if (elJerry) {
    const need = (game.fuel === undefined ? 1 : game.fuel) <= 0.5;
    elJerry.classList.toggle('hidden', !(need && running && game.state !== 'over'));
  }
  /* N1 — tour task line, live: current stop + progress + distance to the
     drive-to point (game.tx/tz, the nearest road point to the landmark). */
  if (game.state === 'tour') {
    const stop = tour && tour.order[tour.idx];
    if (stop) {
      const d = Math.round(Math.hypot(game.tx - player.x, game.tz - player.z));
      elTask.textContent = 'جولة المعالم — ' + stop.name + ' · ' + (tour.idx + 1) + '/' + tour.order.length + ' · ' + d + ' م';
    }
  }
  /* N1 — compass: heading strip + nearest landmarks, live (10 Hz with the HUD). */
  updateCompass();
  /* Phase 2 — the pill never stays empty on an unnamed lane: fall back to
     the nearest named street within 80 m (the old spawn left it blank). */
  let nm = roadAhead && roadAhead.seg ? roadAhead.seg.name : '';
  if (!nm) nm = nearestNamedStreet(player.x, player.z, 80);
  if (elStreet.textContent !== (nm || '')) elStreet.textContent = nm || '';
  /* 2026-12-19 — the city clock in the compass card's corner. */
  if (elClock) {
    const cs = running ? clockStr() : '—';
    if (elClock.textContent !== cs) elClock.textContent = cs;
  }
  if (game.state === 'waitspot') {
    elTimerWrap.classList.add('on');
    const f = clamp((game.waitLeft || 0) / (game.waitT || 1), 0, 1);
    elTimer.style.width = (f * 100) + '%';
    elTimer.className = f < 0.4 ? 'warn' : '';
    if (elSmoothWrap) elSmoothWrap.classList.remove('on');
  } else if (game.state === 'dropoff') {
    elTimerWrap.classList.add('on');
    const f = clamp(game.timeLeft / game.limit, 0, 1);
    elTimer.style.width = (f * 100) + '%';
    elTimer.className = f < 0.25 ? 'bad' : f < 0.5 ? 'warn' : '';
    /* smooth-driving meter (the tip you are earning) */
    if (elSmoothWrap) {
      elSmoothWrap.classList.add('on');
      const cf = clamp(game.comfort === undefined ? 0.7 : game.comfort, 0, 1);
      elSmooth.style.width = (cf * 100) + '%';
      elSmooth.style.background = cf > 0.7 ? '#7ee0a8' : cf > 0.4 ? '#7ec8e0' : '#ff9d5c';
    }
  } else { elTimerWrap.classList.remove('on'); if (elSmoothWrap) elSmoothWrap.classList.remove('on'); }

  /* Arrow: fare target in fare modes; nearest police car in chase mode
     (so you can see where the threat is); tour target in tour mode;
     hidden in free roam. */
  let ax = game.tx, az = game.tz, showArrow = game.state === 'pickup' || game.state === 'dropoff' || game.state === 'tour';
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

/* ------------------------------------------------------------------ audio
   Sound Phase 1 (2026-12-17): the engine is a soft tuk-tuk putt-putt, not
   the old raw sawtooth pair (48–143 Hz + lowpass up to 1200 Hz — that
   harsh harmonic stack is what Ahmed found annoying). Chain:
     sine base osc (28–60 Hz by speed) -> putt gain (AM) -> lowpass
       (180–400 Hz) -> master engine gain -> destination
     looped white-noise source -> bandpass ~260 Hz -> small chug gain
       -> same lowpass (adds the exhaust chug texture)
     square LFO (putt rate 5–19 Hz by speed) -> ±0.5 on the putt gain,
       so the base pulses 0..1 instead of droning.
   Everything still tracks speed; the master gain stays quiet
   (0.015–0.065 × SET.engineVol) and SET.sound still mutes it. */
let actx = null, engOsc = null, engLfo = null, engNoise = null, engPutt = null, engChug = null, engGain = null, engFilter = null;
let _engNoiseBuf = null;
/* 2026-12-18 — skid voice + street bed (see ensureAudio/updateAudio). */
let skidSrc = null, skidFilter = null, skidGain = null;
let ambSrc = null, ambGain = null, murSrc = null, murGain = null, _ambBuf = null;
function ensureAudio() {
  if (actx) return;
  /* Task 6 — the context is shared by the engine AND the effects: it is
     created on demand even when the engine master (SET.sound) is off, so
     SET.sfx can still play. updateAudio keeps the engine silent then. */
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    /* Base: one low sine — almost no harmonics of its own. */
    engOsc = actx.createOscillator(); engOsc.type = 'sine'; engOsc.frequency.value = 30;
    /* Putt: an AM gain stage. Base level 0.5, LFO swings it ±0.5. */
    engPutt = actx.createGain(); engPutt.gain.value = 0.5;
    engLfo = actx.createOscillator(); engLfo.type = 'square'; engLfo.frequency.value = 6;
    const lfoGain = actx.createGain(); lfoGain.gain.value = 0.5;
    engLfo.connect(lfoGain); lfoGain.connect(engPutt.gain);
    /* Chug: looped noise through a low bandpass, kept quiet. */
    _engNoiseBuf = actx.createBuffer(1, actx.sampleRate * 1, actx.sampleRate);
    const d = _engNoiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    engNoise = actx.createBufferSource(); engNoise.buffer = _engNoiseBuf; engNoise.loop = true;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 0.7;
    engChug = actx.createGain(); engChug.gain.value = 0.35;
    engNoise.connect(bp); bp.connect(engChug); engChug.connect(engPutt);
    engFilter = actx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 200;
    engGain = actx.createGain(); engGain.gain.value = 0.0;
    engOsc.connect(engPutt); engPutt.connect(engFilter);
    engFilter.connect(engGain); engGain.connect(actx.destination);
    engOsc.start(); engLfo.start(); engNoise.start();
    /* 2026-12-18 — tyres: one band-passed noise voice shared by the drift
       slide and the hard-brake squeal (so they never stack), silent until
       updateAudio raises it. */
    _ambBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 2), actx.sampleRate);
    const ad = _ambBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < ad.length; i++) { const wn = Math.random() * 2 - 1; last = (last + 0.02 * wn) / 1.02; ad[i] = last * 3.2; }
    skidSrc = actx.createBufferSource(); skidSrc.buffer = _ambBuf; skidSrc.loop = true;
    skidFilter = actx.createBiquadFilter(); skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1900; skidFilter.Q.value = 1.4;
    skidGain = actx.createGain(); skidGain.gain.value = 0;
    skidSrc.connect(skidFilter); skidFilter.connect(skidGain); skidGain.connect(actx.destination);
    skidSrc.start();
    /* 2026-12-18 — street bed: a low rumble (slow brown noise through a
       lowpass) plus a mid murmur (white noise, band-passed, slowly
       breathing). Both very quiet and both under SET.sound × SET.ambVol. */
    ambSrc = actx.createBufferSource(); ambSrc.buffer = _ambBuf; ambSrc.loop = true; ambSrc.playbackRate.value = 0.5;
    const alow = actx.createBiquadFilter(); alow.type = 'lowpass'; alow.frequency.value = 240;
    ambGain = actx.createGain(); ambGain.gain.value = 0;
    ambSrc.connect(alow); alow.connect(ambGain); ambGain.connect(actx.destination);
    ambSrc.start();
    murSrc = actx.createBufferSource(); murSrc.buffer = _engNoiseBuf; murSrc.loop = true; murSrc.playbackRate.value = 0.7;
    const mbp = actx.createBiquadFilter(); mbp.type = 'bandpass'; mbp.frequency.value = 520; mbp.Q.value = 0.6;
    murGain = actx.createGain(); murGain.gain.value = 0;
    const mlfo = actx.createOscillator(); mlfo.type = 'sine'; mlfo.frequency.value = 0.13;
    const mlfoG = actx.createGain(); mlfoG.gain.value = 0.004;
    mlfo.connect(mlfoG); mlfoG.connect(murGain.gain);
    murSrc.connect(mbp); mbp.connect(murGain); murGain.connect(actx.destination);
    murSrc.start(); mlfo.start();
  } catch (e) { actx = null; }
}
function updateAudio() {
  if (!actx || !engGain) return;
  const sp = Math.abs(player.speed) / (effTopSpeed() / 3.6); /* N6: vehicle top speed */
  const on = SET.sound && running;
  /* Quiet master: 0.015 at idle, 0.065 at top speed, scaled by the slider. */
  engGain.gain.value = on ? (0.015 + sp * 0.05) * clamp(SET.engineVol, 0, 1) : 0;
  engOsc.frequency.value = 28 + sp * 32;          /* 28–60 Hz base */
  engLfo.frequency.value = 5 + sp * 14;           /* 5–19 Hz putt rate */
  engFilter.frequency.value = 180 + sp * 220;     /* 180–400 Hz, rolled off */
  /* 2026-12-18 — tyres: the drift slide and a hard brake at speed share the
     one noise voice. The gain is smoothed per frame so it fades in and out
     instead of clicking, and SET.sfx gates it like every other effect. */
  const spAbs = Math.abs(player.speed);
  const sliding = driftHeld && spAbs > DRIFT_MIN_SPEED && running && !paused;
  const squeal = keys.brake && spAbs > 9 && running && !paused;
  const skidTarget = (SET.sfx && (sliding || squeal))
    ? clamp((sliding ? 0.075 : 0.04) * sfxMaster(), 0, 0.09) : 0;
  skidGain.gain.value += (skidTarget - skidGain.gain.value) * 0.18;
  skidFilter.frequency.value = sliding ? 1750 : 2400;
  /* 2026-12-18 — the street bed follows the master sound switch and its own
     slider, and only runs while the game is actually running. */
  const ambOn = SET.sound && running && !paused;
  const av = ambOn ? clamp(SET.ambVol, 0, 1) : 0;
  ambGain.gain.value = 0.022 * av;
  murGain.gain.value = 0.012 * av;
}
function blip(freq) {
  /* Phase 6 — blips are effects (SET.sfx), not the engine (SET.sound). */
  if (!SET.sfx || !actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  g.gain.value = 0.0001;
  o.connect(g); g.connect(actx.destination);
  const t = actx.currentTime;
  g.gain.exponentialRampToValueAtTime(0.16 * sfxMaster(), t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.start(t); o.stop(t + 0.32);
}

/* ------------------------------------------------------------------ SFX set (Task 6, 2026-12-16)
   Full effects set, WebAudio synthesis ONLY — no audio files, so the repo
   stays binary-free and there is nothing to license. Every sound goes
   through SET.sfx (effects on/off, separate from the engine master
   SET.sound and from music); per-sound volumes live in SFX_VOL below —
   a plain gain table, no mixer UI. All sounds are short and quiet on
   purpose; the timer beep is throttled to one per second and the siren
   is a single loop, so nothing stacks into noise.
   Headless testing CANNOT judge how these sound — the spy log (sfxLog,
   exposed as __sfx.log under #dev) only proves each code path ran.
   Ahmed judges the actual sound on a real device. */
/* Per-sound peak gains (0..1). */
const SFX_VOL = { click: 0.10, pickup: 0.16, board: 0.10, dropoff: 0.16, cash: 0.13,
  thudCar: 0.24, thudPed: 0.15, cancel: 0.14, warn: 0.11, jingle: 0.16 };
/* Sound Phase 1 (2026-12-17): the effects volume slider (SET.sfxVol, 0..1)
   scales every effect — sfxTone/sfxNoise multiply the per-sound peak by
   it, and the few sounds with inline gains (blip, horn, siren, distant
   horn) multiply theirs too. SET.sfx stays the master on/off switch. */
const sfxMaster = () => clamp(typeof SET.sfxVol === 'number' ? SET.sfxVol : 1, 0, 1);
/* Dev spy: names of every SFX actually played, in order (see __sfx.log). */
const sfxLog = [];
/* One enveloped oscillator, optional pitch glide (f0 -> f1) and start delay
   (at, seconds). Returns false when effects are off / no context, so
   callers can log only sounds that really played. */
function sfxTone(o) {
  if (!SET.sfx || !actx) return false;
  const dur = o.dur || 0.2, t0 = actx.currentTime + (o.at || 0);
  const osc = actx.createOscillator(), g = actx.createGain();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(Math.max(1, o.f0), t0);
  if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime((o.vol || 0.15) * sfxMaster(), t0 + (o.attack || 0.015));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(actx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
  return true;
}
/* One enveloped burst of filtered noise (thuds, metallic tings). */
let _noiseBuf = null;
function sfxNoise(o) {
  if (!SET.sfx || !actx) return false;
  if (!_noiseBuf) {
    _noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.5, actx.sampleRate);
    const d = _noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const dur = o.dur || 0.25, t0 = actx.currentTime + (o.at || 0);
  const src = actx.createBufferSource(); src.buffer = _noiseBuf; src.loop = true;
  const f = actx.createBiquadFilter();
  f.type = o.ftype || 'lowpass'; f.frequency.value = o.freq || 400; f.Q.value = o.q || 0.8;
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime((o.vol || 0.2) * sfxMaster(), t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(actx.destination);
  src.start(t0); src.stop(t0 + dur + 0.05);
  return true;
}
/* UI click: one short square blip, 1250 Hz. Wired below to every <button>. */
function sfxClick() {
  ensureAudio();
  if (sfxTone({ type: 'square', f0: 1250, dur: 0.05, vol: SFX_VOL.click })) sfxLog.push('click');
}
/* Pickup chime: two rising sine notes (660 -> 880), bright and short. */
function sfxPickup() {
  ensureAudio();
  let ok = sfxTone({ f0: 660, dur: 0.14, vol: SFX_VOL.pickup });
  ok = sfxTone({ f0: 880, at: 0.11, dur: 0.22, vol: SFX_VOL.pickup }) || ok;
  if (ok) sfxLog.push('pickup');
}
/* Boarding: a soft little upward hop (triangle 280 -> 480 Hz) as the
   passenger steps in, delayed 0.3 s so it lands mid-walk, not on the chime. */
function sfxBoard() {
  ensureAudio();
  if (sfxTone({ type: 'triangle', f0: 280, f1: 480, at: 0.3, dur: 0.18, vol: SFX_VOL.board })) sfxLog.push('board');
}
/* Dropoff success: three-note major chime (523 / 659 / 784). */
function sfxDropoff() {
  ensureAudio();
  let ok = sfxTone({ f0: 523, dur: 0.25, vol: SFX_VOL.dropoff });
  ok = sfxTone({ f0: 659, at: 0.09, dur: 0.25, vol: SFX_VOL.dropoff }) || ok;
  ok = sfxTone({ f0: 784, at: 0.18, dur: 0.3, vol: SFX_VOL.dropoff }) || ok;
  if (ok) sfxLog.push('dropoff');
}
/* Cha-ching: two high metallic triangle notes (1568 / 2093) + a tiny
   high-frequency ting, staggered just after the dropoff chime. */
function sfxCash() {
  ensureAudio();
  let ok = sfxTone({ type: 'triangle', f0: 1568, at: 0.18, dur: 0.12, vol: SFX_VOL.cash });
  ok = sfxTone({ type: 'triangle', f0: 2093, at: 0.25, dur: 0.3, vol: SFX_VOL.cash }) || ok;
  ok = sfxNoise({ ftype: 'highpass', freq: 5000, at: 0.18, dur: 0.08, vol: 0.05 }) || ok;
  if (ok) sfxLog.push('cash');
}
/* Car collision: low thump — filtered noise burst + a 75 -> 45 Hz sine.
   Deliberately heavier than the ped bump below. */
function sfxThudCar() {
  ensureAudio();
  let ok = sfxNoise({ dur: 0.28, vol: SFX_VOL.thudCar, freq: 320 });
  ok = sfxTone({ f0: 75, f1: 45, dur: 0.25, vol: 0.28 }) || ok;
  if (ok) sfxLog.push('thud-car');
}
/* Ped collision: softer and higher — a short 220 -> 110 Hz "boop" plus a
   quiet noise tap. No low thump, so it never reads as a car hit. */
function sfxThudPed() {
  ensureAudio();
  let ok = sfxTone({ f0: 220, f1: 110, dur: 0.16, vol: SFX_VOL.thudPed });
  ok = sfxNoise({ dur: 0.12, vol: 0.08, freq: 900 }) || ok;
  if (ok) sfxLog.push('thud-ped');
}
/* Passenger cancel / fare timeout: two descending triangle notes (392 -> 311),
   a flat little "aww" instead of an alarm. */
function sfxCancel() {
  ensureAudio();
  let ok = sfxTone({ type: 'triangle', f0: 392, dur: 0.18, vol: SFX_VOL.cancel });
  ok = sfxTone({ type: 'triangle', f0: 311, at: 0.16, dur: 0.3, vol: SFX_VOL.cancel }) || ok;
  if (ok) sfxLog.push('cancel');
}
/* Timer warning: one short 988 Hz beep. The call site (updateFare)
   throttles it to one per whole second in the last 10 s. */
function sfxWarn() {
  ensureAudio();
  if (sfxTone({ type: 'triangle', f0: 988, dur: 0.1, vol: SFX_VOL.warn })) sfxLog.push('warn');
}
/* Shift / run-end jingle: four ascending sine notes (523 / 659 / 784 / 1047). */
function sfxJingle() {
  ensureAudio();
  let ok = sfxTone({ f0: 523, dur: 0.3, vol: SFX_VOL.jingle });
  ok = sfxTone({ f0: 659, at: 0.11, dur: 0.3, vol: SFX_VOL.jingle }) || ok;
  ok = sfxTone({ f0: 784, at: 0.22, dur: 0.3, vol: SFX_VOL.jingle }) || ok;
  ok = sfxTone({ f0: 1047, at: 0.33, dur: 0.5, vol: SFX_VOL.jingle }) || ok;
  if (ok) sfxLog.push('jingle');
}
/* Police siren (chase mode): ONE looping two-tone siren — a triangle osc
   at ~850 Hz whose pitch is swung ±180 Hz by a slow 0.55 Hz LFO, quiet
   (0.045). syncSiren() in the frame loop starts it when a chase is live
   and stops it the moment the chase ends, pauses, or effects go off. */
let sirenNodes = null;
function sirenStart() {
  if (sirenNodes || !SET.sfx || !actx) return;
  const osc = actx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 850;
  const lfo = actx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.55;
  const lfoGain = actx.createGain(); lfoGain.gain.value = 180;
  const g = actx.createGain(); g.gain.value = 0.0001;
  lfo.connect(lfoGain); lfoGain.connect(osc.frequency);
  osc.connect(g); g.connect(actx.destination);
  osc.start(); lfo.start();
  g.gain.exponentialRampToValueAtTime(0.045 * sfxMaster(), actx.currentTime + 0.4);
  sirenNodes = { osc, lfo, g };
  sfxLog.push('siren-start');
}
function sirenStop() {
  if (!sirenNodes) return;
  const n = sirenNodes; sirenNodes = null;
  try {
    const t = actx.currentTime;
    n.g.gain.cancelScheduledValues(t);
    n.g.gain.setValueAtTime(n.g.gain.value, t);
    n.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    n.osc.stop(t + 0.3); n.lfo.stop(t + 0.3);
  } catch (e) { try { n.osc.stop(); n.lfo.stop(); } catch (e2) {} }
  sfxLog.push('siren-stop');
}
function syncSiren() {
  const want = SET.mode === 'chase' && game.state === 'chase' && running && !paused && SET.sfx && !!actx;
  if (want && !sirenNodes) sirenStart();
  else if (!want && sirenNodes) sirenStop();
}
/* Every UI button gets the click sound (except the horn button — it
   already plays the horn on pointerdown). Delegated, so new buttons
   (garage, tour, settings) are covered without touching their handlers. */
document.addEventListener('click', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('button') && !t.closest('#horn')) sfxClick();
});
/* Horn scares nearby pedestrians off the road (Phase 2): they step further
   sideways and hurry for a moment, then drift back. Runs even with sound off. */
function scarePeds() {
  /* 2026-12-18 — the كلاكس upgrade widens the scare radius (15 → 19/23 m). */
  const rad = 15 + 4 * upLevel('horn');
  for (const p of peds) {
    if (p.x === undefined) continue;
    if (Math.hypot(p.x - player.x, p.z - player.z) < rad) {
      p.flee = Math.min((p.flee || 0) + 3.5, 6);
      p.fleeT = 1.4;
    }
  }
}
function horn() {
  scarePeds();
  ensureAudio();
  /* Phase 6 — the horn is an effect (SET.sfx); the scare still runs
     with effects off, since it's gameplay, not sound.
     Sound Phase 1 (2026-12-17) — proper tuk-tuk "poop-poop": two quick
     blasts, 0.12 s apart, each a soft dual tone (triangle 370 + 466 Hz,
     F#4+A#4) with a fast attack and a short decay. No more square-wave
     buzz chord. The ped scare (15 m) is unchanged. */
  if (!SET.sfx || !actx) return;
  const vol = 0.20;
  let ok = false;
  for (const at of [0, 0.12]) {
    for (const f of [370, 466]) {
      ok = sfxTone({ type: 'triangle', f0: f, at, dur: 0.14, vol }) || ok;
    }
  }
  if (ok) sfxLog.push('horn');
}
$('horn').addEventListener('pointerdown', (e) => { e.preventDefault(); horn(); });
/* 2026-12-19 — jerry-can rescue, only visible with an empty tank. */
if (elJerry) elJerry.addEventListener('click', () => buyJerry());
/* Stunt buttons (Crazy Taxi, 2026-12-18): نط = jump (press), دريفت = drift
   (HOLD — pointer capture, like the gas/brake pads, so multi-touch works:
   steer with one finger, hold drift with another). */
const _jb = $('jumpbtn');
if (_jb) {
  _jb.addEventListener('pointerdown', (e) => { e.preventDefault(); _jb.classList.add('on'); doJump(); });
  _jb.addEventListener('pointerup', () => _jb.classList.remove('on'));
  _jb.addEventListener('pointercancel', () => _jb.classList.remove('on'));
  _jb.addEventListener('contextmenu', (e) => e.preventDefault());
}
const _db = $('driftbtn');
if (_db) {
  _db.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { _db.setPointerCapture && _db.setPointerCapture(e.pointerId); } catch (_) {}
    setDrift(true); ensureAudio();
  });
  _db.addEventListener('pointerup', () => setDrift(false));
  _db.addEventListener('pointercancel', () => setDrift(false));
  _db.addEventListener('pointerleave', (e) => { if (e.buttons === 0) setDrift(false); });
  _db.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* Phase 6 — one cheap procedural street sound: a distant service/microbus
   horn, every ~18–40 s while driving. Same oscillator trick as the horn,
   quieter (0.025) and detuned, so it reads as "somewhere down the street".
   A market murmur would need audio files — skipped deliberately. */
/* 2026-12-18 — one more procedural voice for the street bed: a cart rattle,
   a distant call, a metal clank. Each is a couple of enveloped noise/
   oscillator bursts, quiet on purpose (they sit under the engine), gated by
   SET.sound and scaled by SET.ambVol. updateAmbience fires one every 9-23 s. */
function ambBurst(o) {
  if (!SET.sound || !actx) return;
  const t0 = actx.currentTime + (o.at || 0);
  const dur = o.dur || 0.08;
  const src = actx.createBufferSource(); src.buffer = _engNoiseBuf; src.loop = true;
  const f = actx.createBiquadFilter(); f.type = o.ftype || 'bandpass';
  f.frequency.value = o.freq || 900; f.Q.value = o.q || 1.2;
  const g = actx.createGain();
  const peak = (o.vol || 0.05) * clamp(SET.ambVol, 0, 1);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(actx.destination);
  src.start(t0); src.stop(t0 + dur + 0.05);
}
function ambCart() {          /* a hand cart over cobbles: 5 quick rattles */
  for (let i = 0; i < 5; i++) ambBurst({ at: i * 0.11 + Math.random() * 0.03, dur: 0.07, freq: 780 + Math.random() * 400, q: 1.6, vol: 0.045 });
}
function ambVoice() {         /* somebody calling down the street */
  if (!SET.sound || !actx) return;
  const t = actx.currentTime;
  for (const [at, f0, f1] of [[0, 240, 210], [0.34, 215, 190]]) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, t + at);
    o.frequency.exponentialRampToValueAtTime(f1, t + at + 0.3);
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.03 * clamp(SET.ambVol, 0, 1)), t + at + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.34);
    o.connect(g); g.connect(actx.destination);
    o.start(t + at); o.stop(t + at + 0.38);
  }
}
function ambClank() {         /* a workshop gate / a metal tray */
  ambBurst({ dur: 0.22, ftype: 'highpass', freq: 2200, q: 0.8, vol: 0.035 });
  ambBurst({ at: 0.05, dur: 0.3, freq: 1400, q: 3, vol: 0.025 });
}
let ambEventT = 6 + Math.random() * 8;
function updateAmbience(dt) {
  if (!actx || !SET.sound || !running || paused) return;
  ambEventT -= dt;
  if (ambEventT > 0) return;
  ambEventT = 9 + Math.random() * 14;
  const r = Math.random();
  if (r < 0.4) ambCart();
  else if (r < 0.75) ambVoice();
  else ambClank();
}
let ambHornT = 14 + Math.random() * 10;
function distantHorn() {
  if (!SET.sfx || !actx) return;
  const t = actx.currentTime;
  const pair = pick([[311, 370], [330, 392], [277, 349]]);
  for (const f of pair) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square'; o.frequency.value = f * rand(0.97, 1.03);
    g.gain.value = 0.0001; o.connect(g); g.connect(actx.destination);
    g.gain.exponentialRampToValueAtTime(0.025 * sfxMaster(), t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.start(t); o.stop(t + 0.65);
  }
}

/* ------------------------------------------------------------------ dashboard */
(function dashboard() {
  const ids = ['camHeight', 'camDist', 'camFov', 'traffic', 'pedCount', 'peds', 'tod', 'sound', 'sfx', 'engineVol', 'sfxVol', 'ambVol', 'fog', 'topSpeed', 'steering', 'musicVol', 'musicOn', 'quality', 'assist'];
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
    if (running) { toast('بدأنا من الأول', ''); startGame(); }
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
      else if (k === 'quality') { SET[k] = el.value; applyQualitySetting(); }
      else SET[k] = parseFloat(el.value);
      saveSET();
      if (k === 'tod') applyTod();
      if (k === 'fog') applyFog();
      if (k === 'camFov') { camera.fov = SET.camFov; camera.updateProjectionMatrix(); }
      if (k === 'sound' && SET.sound) ensureAudio();
      if (k === 'engineVol' || k === 'ambVol') updateAudio(); /* live: next frame applies it too */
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
let running = false, paused = false, lastT = performance.now(), fpsN = 0, fpsT = 0, fps = 0, chunkTick = 1;
function startGame() {
  /* N6: drop any fare timer parked by the previous run (see fareTimer). */
  if (fareTimer) { clearTimeout(fareTimer); fareTimer = null; }
  $('start').classList.add('hidden');
  $('paused').classList.add('hidden');
  $('over').classList.add('hidden');
  running = true; paused = false;
  game.money = 0; game.fares = 0;
  game.chaseT = 0; game.caughtT = 0; game.timeLeft = 0; game.limit = 0;
  game.fareHits = 0; game.comfort = 0.7; game.mood = null; game.runT0 = performance.now();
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
  markPickup.visible = false; markDest.visible = false; hidePassenger();
  /* 2026-12-18 — a fresh run forgets every passenger clock and sends the
     rival home (see the rival section). */
  rivalAge.clear();
  hideRival();
  /* 2026-12-19 — every run starts with a full tank and a straight body;
     the shift's own fuel and repair spending is what the economy meters. */
  game.fuel = fuelMax(); game.fuelWarned = false; game.noMoneyWarn = false;
  game.damage = 0; game.spentFuel = 0; game.spentRepair = 0; game.bill = 0;
  game.mission = MISSIONS.fare; game.mood = null; game.waitLeft = 0; game.waitT = 0;
  game.waiting = []; hideWaitingMarkers();
  if (SET.mode === 'free') {
    game.state = 'free'; game.tx = player.x; game.tz = player.z;
    toast('طيران حر — سوق براحتك', '');
  } else if (SET.mode === 'chase') {
    game.state = 'chase'; game.tx = player.x; game.tz = player.z;
    resetPolice();
    toast('المرور وراك! اهرب ' + CHASE_SURVIVE + ' ث', 'bad');
    blip(180);
  } else if (SET.mode === 'tour') {
    /* N1 — landmark tour: no timer, no fares, no passengers. Visit the 13
       modelled landmarks in nearest-first order; each stop is checked off
       when you drive up to it (updateFare). */
    tour = { order: tourOrder(), idx: 0 };
    game.state = 'tour'; game.timeLeft = 0; game.limit = 0;
    game.destName = ''; game.mood = null; game.fareHits = 0;
    setTourTarget();
    toast('جولة المعالم — أول محطة: ' + (tour.order[0] ? tour.order[0].name : ''), '');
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

/* ------------------------------------------------------------------ back (ESC / ←) */
/* One shared "go back one step" action (Phase 11): the Escape key and the
   on-screen ← button do exactly the same thing. Order is topmost panel
   first — a submenu closes onto whatever sits underneath it (pause menu or
   start screen, or the road if settings was opened from the gear while
   driving); the pause menu resumes; driving pauses. The start screen and
   the game-over screen have nowhere to go back to, so ESC does nothing
   there (game-over only moves forward, with "تاني"). */
function overlayOpen(id) { const el = $(id); return !!el && !el.classList.contains('hidden'); }
function goBack() {
  /* A text field has focus (player name on start, login email/password):
     the first ESC just leaves the field; the next one navigates. */
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) { ae.blur(); return; }
  if (overlayOpen('settings')) $('s-close').click();
  else if (overlayOpen('garage')) $('garage-close').click();
  else if (overlayOpen('auth')) $('auth-close').click();
  else if (overlayOpen('paused')) $('resume').click();
  else if (running && !paused) pauseGame();
  syncBackBtn();
}
function syncBackBtn() {
  const b = $('backbtn'); if (!b) return;
  /* Visible on every screen that has somewhere to go back to: any submenu
     (settings / garage / login) and the pause menu. Hidden on the start
     screen, while driving with no menu open, and on the game-over screen. */
  b.classList.toggle('hidden',
    !(overlayOpen('settings') || overlayOpen('garage') || overlayOpen('auth') || overlayOpen('paused')));
}
$('backbtn').addEventListener('click', () => { goBack(); });
/* Keep the arrow in sync no matter which code path opened or closed a panel
   (gear, pause-settings, play/again, visibility auto-pause, …). */
const _backObs = new MutationObserver(syncBackBtn);
['start', 'settings', 'garage', 'auth', 'paused', 'over'].forEach((id) => {
  const el = $(id); if (el) _backObs.observe(el, { attributes: true, attributeFilter: ['class'] });
});
syncBackBtn();

function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  fpsN++; fpsT += dt;
  if (fpsT >= 0.5) { fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0; }
  if (running && !paused) {
    updateDayCycle(dt);
    updatePlayer(dt);
    updateFuel(dt);
    updateTraffic(dt);
    updatePeds(dt);
    updatePolice(dt);
    updateFare(dt);
    updatePassengerAnim(dt);
    checkHits(dt);
    updateAudio();
    updateAmbience(dt);
    updateRival(dt);
    /* Phase 6 — distant street horn on a slow timer (effects-gated). */
    if (SET.sfx && actx) {
      ambHornT -= dt;
      if (ambHornT <= 0) { ambHornT = 18 + Math.random() * 22; distantHorn(); }
    }
  }
  /* Task 6 — police siren follows the chase (starts/stops here, so it
     also stops on pause, run end, restart and effects-off). */
  syncSiren();
  updateCamera(dt);
  updateHUD(dt);
  ensureRoute(now);
  /* Phase 7 — the minimap redraws all 1,803 streets every frame; 8 Hz is
     plenty for a 126 px map and cuts its per-frame cost ~7x. mmTick was
     declared (unused) with the minimap code; now it drives the throttle. */
  if (!SET.mmCollapsed) { mmTick += dt; if (mmTick >= 0.12) { mmTick = 0; drawMinimap(now); } }
  updateBalls(now / 1000);
  /* 2026-12-19 — chunk distance culling (5 Hz) and the adaptive quality
     controller, both cheap enough to sit in the frame loop. */
  chunkTick += dt;
  if (chunkTick >= 0.2) { chunkTick = 0; updateChunkVisibility(camera.position.x, camera.position.z); }
  updateAdaptiveQuality(dt * 1000);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

flushChunks();
applyQualitySetting();
applyTod();
onResize();
updateCamera(0.016);
requestAnimationFrame(frame);

if (location.hash.indexOf('dev') >= 0) {
  window.__game = game;
  window.__player = player;
  window.__waiting = () => game.waiting;
  window.__nearestWaiting = nearestWaiting;
  window.__tour = () => tour;
  window.__tourStops = TOUR_STOPS;
  window.__destLabel = destLabel; /* POI merge — fare category label */
  window.__compass = () => ({ heading: headingDeg(), nearest: nearestLandmarks(3) });
  window.__keys = keys;
  window.__steer = () => steer;
  window.__camera = camera;
  window.__scene = scene;
  window.__renderer = renderer;
  window.__SET = SET;
  window.__fps = () => fps;
  window.__start = startGame;
  window.__nearestRoad = nearestRoad;
  window.__nearestNamedSeg = nearestNamedSeg;
  window.__spawn = SPAWN;
  window.__tuktuk = tuktuk;
  window.__passenger = passenger;
  /* N6 — wallet/garage hooks (test only; no cheat is shipped in the UI).
     Named __profile on purpose: __player is already the position object. */
  window.__profile = PLAYER;
  window.__savePlayer = savePlayer;
  /* Phase 4 — login/cloud hooks (test only): state, a fake-config setter
     for the graceful-failure test, and manual init/push/pull. */
  window.__cloud = {
    state: () => ({ configured: !!FIREBASE_CONFIG, status: fbStatus, user: fbUser ? (fbUser.email || fbUser.uid) : null, lastSync: fbLastSync, lastErr: fbLastErr, pushes: fbPushCount, pulls: fbPullCount }),
    setTestConfig: (cfg) => { FIREBASE_CONFIG = cfg; },
    init: cloudInit,
    push: () => cloudPush(),
    pull: () => cloudPull(),
    signOut: cloudSignOut,
    paint: paintAuth
  };
  window.__vehicle = () => vehicle;
  window.__lean = () => ({ roll: leanRoll, pivot: vehicle.userData.leanPivot ? vehicle.userData.leanPivot.rotation.z : null, comfort: game.comfort });
  window.__vehDef = vehDef;
  window.__applyVehicle = applyVehicle;
  window.__buyVehicle = buyVehicle;
  window.__buyPaint = buyPaint;
  window.__paintGarage = paintGarage;
  window.__effTopSpeed = effTopSpeed;
  window.__effSteering = effSteering;
  window.__passAnim = () => passAnim;
  /* Task 6 — SFX hooks (test only): every sound function + the spy log
     (__sfx.log) and the siren state (__sfx.sirenOn). */
  window.__sfx = {
    click: sfxClick, pickup: sfxPickup, board: sfxBoard, dropoff: sfxDropoff,
    cash: sfxCash, thudCar: sfxThudCar, thudPed: sfxThudPed, cancel: sfxCancel,
    warn: sfxWarn, jingle: sfxJingle, horn: horn,
    sirenStart: sirenStart, sirenStop: sirenStop, sirenOn: () => !!sirenNodes,
    log: sfxLog, clearLog: () => { sfxLog.length = 0; }
  };
  /* Sound Phase 1 — engine node state (test only): base freq, putt rate,
     filter cutoff, master gain and the slider value; null before the
     AudioContext exists. */
  window.__engine = () => (!actx ? null : {
    baseHz: Math.round(engOsc.frequency.value * 10) / 10,
    puttHz: Math.round(engLfo.frequency.value * 10) / 10,
    cutoffHz: Math.round(engFilter.frequency.value),
    gain: Math.round(engGain.gain.value * 10000) / 10000,
    vol: SET.engineVol, sfxVol: SET.sfxVol, on: SET.sound
  });
  window.__set = () => SET;
  /* 2026-12-19 — quality/perf hooks (test only). */
  window.__q = () => ({
    level: qLevel, name: Q_LEVELS[qLevel].name, setting: SET.quality,
    scale: renderScale, dist: chunkDistScale, dpr: Math.round(renderer.getPixelRatio() * 100) / 100,
    chunks: CHUNK_MESHES.length, visibleChunks: CHUNK_MESHES.reduce((a, m) => a + (m.visible ? 1 : 0), 0),
    ema: Math.round(qEma * 10) / 10
  });
  window.__setQ = (lv) => { qLevel = clamp(lv, 0, 2); qCeil = qLevel; applyQuality(); updateChunkVisibility(camera.position.x, camera.position.z); };
  window.__sirenOn = () => !!sirenNodes;
  window.__lights = { brake: matBrake, indL: matIndL, indR: matIndR };
  window.__police = police;
  window.__parked = parked;
  window.__peds = peds;
  window.__cars = cars;
  window.__carUTurns = () => carUTurns;
  window.__crossD = crossD;
  window.__legMesh = legMesh;
  window.__armMesh = armMesh;
  window.__hiddenFromPlayer = hiddenFromPlayer;
  window.__headMeshes = headMeshes;
  window.__people = people; /* people-street.js fleets (models round) */
  window.__street = street;
  window.__policeCars = policeCars;
  window.__realTuk = realTuk; /* vehicles-real.js models */
  window.__realTaxi = realTaxi;
  window.__p4 = { bumps: bumpN, kiosks: kioskN, cableVerts: cablePts.length / 3, zoneAt, kioskSpots };
  /* 2026-12-18 — pavement life / local flavour / progression / rival hooks
     (test only). lifeSpots is what the prop test scans for road clearance. */
  window.__life = {
    spots: lifeSpots, counts: LIFE_TYPES, signs: signN, plates: plateN, ads: adN,
    facades: wallFacades.length, balls: ballSpots.length,
    nearRoad: nearestRoad, roadFree: roadFreeAt
  };
  window.__upgrades = { defs: UPGRADES, level: upLevel, price: upPrice, buy: buyUpgrade, max: U_MAX };
  /* 2026-12-18 — deterministic simulation step (test only): the software
     renderer in CI runs at well under 1 fps, so the probe advances the game
     by hand instead of waiting on requestAnimationFrame. Same order as the
     real frame loop. */
  window.__step = (n, dt) => {
    const d = dt || 1 / 60;
    for (let i = 0; i < (n || 60); i++) {
      updateDayCycle(d);
      updatePlayer(d);
      updateFuel(d);
      updateTraffic(d);
      updatePeds(d);
      updatePolice(d);
      updateFare(d);
      updatePassengerAnim(d);
      checkHits(d);
      updateAudio();
      updateAmbience(d);
      updateRival(d);
    }
    return { state: game.state, speed: player.speed, x: player.x, z: player.z };
  };
  window.__signs = () => {
    const g = B_shopSign;
    const out = [];
    for (let i = 0; i < g.pos.length && out.length < 24; i += 18) {   /* one vertex per quad */
      out.push({ x: Math.round(g.pos[i] * 10) / 10, y: Math.round(g.pos[i + 1] * 100) / 100, z: Math.round(g.pos[i + 2] * 10) / 10 });
    }
    return { quads: g.pos.length / 18, sample: out };
  };
  window.__drift = () => ({ held: driftHeld, slide: player.slide });
  /* 2026-12-19 — day cycle, economy and mission hooks (test only). */
  window.__clock = () => ({
    h: Math.round(cityClock.h * 100) / 100, tod: SET.tod,
    glow: lampGlowMat ? Math.round(lampGlowMat.opacity * 100) / 100 : null,
    glowVisible: !!(lampGlowMesh && lampGlowMesh.visible),
    windowEmissive: matWindowEmissive ? Math.round(matWindowEmissive[0].emissiveIntensity * 100) / 100 : null,
    traffic: effTraffic(), rush: hourRush(cityClock.h), fog: [scene.fog.near, scene.fog.far]
  });
  window.__setClock = (h) => { cityClock.h = ((h % 24) + 24) % 24; applyTod(); };
  window.__fuel = () => ({
    fuel: Math.round((game.fuel || 0) * 10) / 10, max: fuelMax(),
    damage: Math.round((game.damage || 0) * 10) / 10,
    spentFuel: Math.round((game.spentFuel || 0) * 10) / 10,
    spentRepair: Math.round((game.spentRepair || 0) * 10) / 10,
    bill: game.bill || 0, station: game.atStation || '', msg: serviceMsg || ''
  });
  window.__setFuel = (f) => { game.fuel = f; };
  window.__setDamage = (d) => { game.damage = d; };
  window.__stations = () => STATIONS.map((s) => ({ name: s.name, x: Math.round(s.x), z: Math.round(s.z), r: s.r, cx: Math.round(s.cx), cz: Math.round(s.cz) }));
  window.__missions = { defs: MISSIONS, personas: PERSONAS, fuelPrice: FUEL_PRICE, repairPrice: REPAIR_PRICE };
  window.__jerry = buyJerry;
  window.__teleport = (x, z, ang) => { player.x = x; player.z = z; if (ang !== undefined) player.ang = ang; player.speed = 0; };
  window.__testSpot = (mKey, pKey, dist) => {
    const d0 = dist || 18;
    const p = roadPointNear(d0, d0 + 6);
    const w = { x: p.x, z: p.z, ang: p.ang, m: MISSIONS[mKey] ? mKey : 'fare', pax: PERSONAS.find((q) => q.key === pKey) || PERSONAS[0] };
    game.waiting = [w];
    syncWaitingMarkers(); syncPickupTarget();
    return { x: Math.round(w.x), z: Math.round(w.z), m: w.m, pax: w.pax.key };
  };
  window.__rival = {
    state: () => ({ on: rival.on, phase: rival.phase, x: rival.x, z: rival.z, t: rival.t, w: rival.w, stolen: rival.stolen }),
    age: () => { const o = {}; for (const [w, a] of rivalAge) o[Math.round(w.x) + ',' + Math.round(w.z)] = Math.round(a * 10) / 10; return o; },
    patience: rivalPatience, start: startRival, hide: hideRival, tuk: tuk2
  };
  window.__amb = () => (!actx ? null : {
    amb: Math.round(ambGain.gain.value * 10000) / 10000,
    murmur: Math.round(murGain.gain.value * 10000) / 10000,
    skid: Math.round(skidGain.gain.value * 10000) / 10000,
    vol: SET.ambVol, on: SET.sound, events: () => ambEventT
  });
  window.__bld = { junc: () => juncN, rej: () => wRej, wall: () => wallN, back: () => backN, placed: () => placed.length, obbs: () => obbs.length, obbList: obbs, footprints: () => (typeof FOOTPRINTS !== 'undefined' ? FOOTPRINTS.length : 0), fpPlaced: () => fpPlaced, wings: () => wingN, setbacks: () => setbackN };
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

/* ------------------------------------------------------------------ Phase 3: graph router (road-graph.js)
   A* over ROAD_GRAPH nodes/edges, alongside the grid findPath above. The
   graph is built from the same streets.js data (tools/build_road_graph.py),
   so its geometry matches the rendered roads exactly. Streets are two-way
   in-game, so every edge is traversable in both directions. Snap radius is
   generous (250 m) because fares/landmarks can sit off-road (yards,
   squares); the returned path is anchored at the exact start/end points,
   like findPath. If the graph has no route (disconnected component),
   ensureRoute falls back to the grid router. */
const USE_GRAPH_ROUTE = true; /* headless comparison 2026-12-16: graph is equal-or-better than the grid router on all 6 sample pairs (spawn->mall 854 m vs grid 785 m; mall->shoun 1734 vs 1690; metwally->bakry 3236 vs 3223; shami->talaat 2089 vs 2226) and the grid router returns [] on the two long pairs (spawn->new station, spawn->clock tower) where the graph finds a route. Grid stays as fallback when the graph has no route. */
let graphAdj = null;   /* node idx -> [{to, len, pts}] */
let graphNodes = null; /* [{x, z}] */
if (typeof ROAD_GRAPH !== 'undefined') {
  graphNodes = ROAD_GRAPH.nodes;
  const graphNodeId = new Map();
  graphNodes.forEach((n, i) => graphNodeId.set(n.id, i));
  graphAdj = graphNodes.map(() => []);
  for (const e of ROAD_GRAPH.edges) {
    const a = graphNodeId.get(e.from), b = graphNodeId.get(e.to);
    if (a === undefined || b === undefined) continue;
    let len = 0;
    const cum = [0];
    for (let i = 0; i < e.points.length - 1; i++) {
      len += Math.hypot(e.points[i + 1][0] - e.points[i][0], e.points[i + 1][1] - e.points[i][1]);
      cum.push(len);
    }
    /* Phase 5 — traffic needs more than findPathGraph did: `cls` (road
       class, for per-class speeds), `cum` (cumulative lengths, for walking
       the edge), and each direction keeps its own point order (from its own
       node to `to`) so a car can follow the edge without reversing arrays.
       findPathGraph only reads to/len/pts, so it is unaffected. */
    graphAdj[a].push({ to: b, len, pts: e.points, cls: e.roadClass, cum });
    graphAdj[b].push({ to: a, len, pts: e.points.slice().reverse(), cls: e.roadClass, cum: cum.slice().reverse().map((v) => len - v) });
  }
}
/* Phase 5 — intersection crossing points: graph nodes with 3+ edges are
   junctions; snap each to its nearest street segment and record the
   distance along that line, so peds can cross there as well as at zebras.
   Merged with the zebra points, sorted, near-duplicates (< 5 m) dropped. */
if (graphNodes) {
  for (let ni = 0; ni < graphNodes.length; ni++) {
    if (graphAdj[ni].length < 3) continue;
    const n = graphNodes[ni];
    const nr = nearestRoad(n.x, n.z, 12);
    if (!nr || nr.seg.li === undefined) continue;
    const segLen = Math.hypot(nr.seg.x2 - nr.seg.x1, nr.seg.z2 - nr.seg.z1);
    crossD[nr.seg.li].push({ d: lineLen[nr.seg.li].cum[nr.seg.si] + nr.t * segLen, kind: 'x' });
  }
  for (const arr of crossD) {
    arr.sort((a, b) => a.d - b.d);
    for (let i = arr.length - 1; i > 0; i--) if (arr[i].d - arr[i - 1].d < 5) arr.splice(i, 1);
  }
}
function nearestGraphNode(x, z, radius) {
  if (!graphNodes) return -1;
  let best = -1, bestD = radius || 250;
  for (let i = 0; i < graphNodes.length; i++) {
    const d = Math.hypot(graphNodes[i].x - x, graphNodes[i].z - z);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
function findPathGraph(sx, sz, tx, tz) {
  const s0 = nearestGraphNode(sx, sz, 250), t0 = nearestGraphNode(tx, tz, 250);
  if (s0 < 0 || t0 < 0 || !graphAdj) return [];
  const N = graphNodes.length;
  const g = new Float64Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const fromPts = new Array(N).fill(null); /* edge shape used to reach this node */
  const closed = new Uint8Array(N);
  const hf = [], hi = []; /* binary heap of (f, node) */
  const push = (f, i) => {
    hf.push(f); hi.push(i);
    let k = hf.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p] <= hf[k]) break;
      const tf = hf[p]; hf[p] = hf[k]; hf[k] = tf;
      const ti = hi[p]; hi[p] = hi[k]; hi[k] = ti;
      k = p;
    }
  };
  const pop = () => {
    const top = hi[0];
    const lf = hf.pop(), li = hi.pop();
    if (hf.length) {
      hf[0] = lf; hi[0] = li;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < hf.length && hf[l] < hf[m]) m = l;
        if (r < hf.length && hf[r] < hf[m]) m = r;
        if (m === k) break;
        const tf = hf[m]; hf[m] = hf[k]; hf[k] = tf;
        const ti = hi[m]; hi[m] = hi[k]; hi[k] = ti;
        k = m;
      }
    }
    return top;
  };
  const h = (i) => Math.hypot(graphNodes[i].x - graphNodes[t0].x, graphNodes[i].z - graphNodes[t0].z);
  g[s0] = 0; push(h(s0), s0);
  let found = false, pops = 0;
  while (hf.length && pops < 20000) {
    const cur = pop(); pops++;
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === t0) { found = true; break; }
    for (const e of graphAdj[cur]) {
      const ng = g[cur] + e.len;
      if (ng < g[e.to]) {
        g[e.to] = ng; from[e.to] = cur; fromPts[e.to] = e.pts;
        push(ng + h(e.to), e.to);
      }
    }
  }
  if (!found) return [];
  const chain = [];
  let cur = t0;
  while (cur >= 0) { chain.push(cur); cur = from[cur]; if (chain.length > 4000) break; }
  chain.reverse();
  const out = [{ x: sx, z: sz }];
  for (let i = 1; i < chain.length; i++) {
    const pts = fromPts[chain[i]];
    if (!pts) continue;
    const a = graphNodes[chain[i - 1]], b = graphNodes[chain[i]];
    const fwd = Math.hypot(pts[0][0] - a.x, pts[0][1] - a.z) <= Math.hypot(pts[pts.length - 1][0] - a.x, pts[pts.length - 1][1] - a.z);
    const seq = fwd ? pts : pts.slice().reverse();
    for (let j = 0; j < seq.length; j++) {
      const last = out[out.length - 1];
      if (Math.hypot(seq[j][0] - last.x, seq[j][1] - last.z) > 0.5) out.push({ x: seq[j][0], z: seq[j][1] });
    }
  }
  const last = out[out.length - 1];
  if (Math.hypot(tx - last.x, tz - last.z) > 0.5) out.push({ x: tx, z: tz });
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
  /* Phase 3: graph router first when enabled; grid router stays as fallback
     (graph returns [] when start/end sit in different components). */
  let rp = [];
  if (USE_GRAPH_ROUTE && graphNodes) rp = findPathGraph(player.x, player.z, game.tx, game.tz);
  if (!rp.length) rp = findPath(player.x, player.z, game.tx, game.tz);
  routePts = rp;
}

const mmCanvas = $('minimap');
const mctx = mmCanvas.getContext('2d');
let mmSize = 126, mmDpr = 1;
/* Phase 4 — collapsible minimap: tap the map to shrink it to a small dot
   (route/target keep rendering when expanded); state persists in SET. */
function applyMinimapCollapsed() {
  $('minimap-wrap').classList.toggle('collapsed', !!SET.mmCollapsed);
  if (!SET.mmCollapsed) sizeMinimap();
}
function toggleMinimap() {
  SET.mmCollapsed = !SET.mmCollapsed;
  saveSET();
  applyMinimapCollapsed();
}
$('minimap-wrap').addEventListener('click', toggleMinimap);
function sizeMinimap() {
  const r = mmCanvas.getBoundingClientRect();
  mmDpr = Math.min(window.devicePixelRatio || 1, 2);
  mmSize = Math.max(90, Math.round(r.width || 126));
  mmCanvas.width = Math.round(mmSize * mmDpr);
  mmCanvas.height = Math.round(mmSize * mmDpr);
}
let mmTick = 0;
/* N1 — minimap landmark icons (Task 5a): one icon per DESTINATIONS entry,
   drawn in the rotated world transform so it sits on the right street.
   Colour + shape by category; size s is in world units (≈7 px on screen). */
const LM_COLOR = {
  mosque: '#9fb8ff', mall: '#ff9f68', train_station: '#ffd479', bus_station: '#e0aaff',
  stadium: '#7ee0a8', clock_tower: '#ff8f80', square: '#e8e8e8', restaurant: '#ff7a6b',
  supermarket: '#6bc5ff', dairy: '#fff3b0', workspace: '#b8b0ff', club: '#8fe6c0',
  cafe: '#d8a860', fast_food: '#ff7a6b', hospital: '#5ad08a', cinema: '#e08aff',
  pitch: '#7ed67e'
};
function lmIcon(c, cat, x, z, s) {
  const col = LM_COLOR[cat] || '#ffffff';
  const h = s / 2, lw = Math.max(s / 6, 0.4);
  c.save();
  c.translate(x, z);
  c.fillStyle = col; c.strokeStyle = col; c.lineWidth = lw;
  c.lineJoin = 'round';
  if (cat === 'mosque') {
    /* dome + minaret */
    c.beginPath(); c.arc(0, h * 0.15, h * 0.55, Math.PI, 0); c.fill();
    c.fillRect(-h * 0.55, h * 0.1, h * 1.1, h * 0.55);
    c.fillRect(h * 0.62, -h * 0.95, h * 0.18, h * 1.6);
  } else if (cat === 'mall') {
    c.fillRect(-h * 0.7, -h * 0.7, h * 1.4, h * 1.4);
    c.strokeStyle = 'rgba(0,0,0,.6)';
    c.beginPath(); c.moveTo(-h * 0.7, -h * 0.1); c.lineTo(h * 0.7, -h * 0.1);
    c.moveTo(-h * 0.7, h * 0.35); c.lineTo(h * 0.7, h * 0.35); c.stroke();
  } else if (cat === 'train_station') {
    /* rails + ties */
    c.beginPath(); c.moveTo(-h * 0.8, -h * 0.35); c.lineTo(h * 0.8, -h * 0.35);
    c.moveTo(-h * 0.8, h * 0.35); c.lineTo(h * 0.8, h * 0.35); c.stroke();
    c.beginPath();
    for (const tx of [-0.55, 0, 0.55]) { c.moveTo(tx * h, -h * 0.35); c.lineTo(tx * h, h * 0.35); }
    c.stroke();
  } else if (cat === 'bus_station') {
    c.fillRect(-h * 0.8, -h * 0.45, h * 1.6, h * 0.9);
    c.fillStyle = 'rgba(0,0,0,.55)';
    c.fillRect(-h * 0.5, -h * 0.2, h * 0.35, h * 0.4);
    c.fillRect(h * 0.15, -h * 0.2, h * 0.35, h * 0.4);
  } else if (cat === 'stadium') {
    c.beginPath(); c.ellipse(0, 0, h * 0.85, h * 0.55, 0, 0, TAU); c.stroke();
    c.beginPath(); c.ellipse(0, 0, h * 0.45, h * 0.25, 0, 0, TAU); c.fill();
  } else if (cat === 'clock_tower') {
    c.fillRect(-h * 0.25, -h, h * 0.5, h * 1.7);
    c.beginPath(); c.arc(0, -h * 0.55, h * 0.38, 0, TAU);
    c.fillStyle = '#fff'; c.fill();
    c.beginPath(); c.arc(0, -h * 0.55, h * 0.1, 0, TAU); c.fillStyle = col; c.fill();
  } else if (cat === 'square') {
    c.beginPath(); c.moveTo(0, -h * 0.8); c.lineTo(h * 0.8, 0); c.lineTo(0, h * 0.8); c.lineTo(-h * 0.8, 0); c.closePath(); c.fill();
  } else if (cat === 'restaurant' || cat === 'fast_food') {
    /* plate + fork prongs (fast_food shares the restaurant plate) */
    c.beginPath(); c.arc(0, h * 0.15, h * 0.6, 0, TAU); c.stroke();
    c.beginPath(); c.arc(0, h * 0.15, h * 0.18, 0, TAU); c.fill();
    c.beginPath();
    for (const fx of [-0.45, 0, 0.45]) { c.moveTo(fx * h, -h * 0.9); c.lineTo(fx * h, -h * 0.45); }
    c.stroke();
  } else if (cat === 'cafe') {
    /* cup + handle + steam */
    c.beginPath(); c.arc(0, h * 0.25, h * 0.5, 0, Math.PI); c.fill();
    c.fillRect(-h * 0.5, h * 0.2, h * 1.0, h * 0.45);
    c.beginPath(); c.arc(h * 0.62, h * 0.4, h * 0.28, -Math.PI / 2, Math.PI / 2); c.stroke();
    c.beginPath();
    for (const sx of [-0.25, 0.25]) { c.moveTo(sx * h, -h * 0.5); c.quadraticCurveTo(sx * h + h * 0.2, -h * 0.7, sx * h, -h * 0.9); }
    c.stroke();
  } else if (cat === 'hospital') {
    /* cross symbol */
    c.fillRect(-h * 0.22, -h * 0.8, h * 0.44, h * 1.6);
    c.fillRect(-h * 0.8, -h * 0.22, h * 1.6, h * 0.44);
  } else if (cat === 'cinema') {
    /* screen + play triangle */
    c.fillRect(-h * 0.8, -h * 0.7, h * 1.6, h * 1.0);
    c.fillStyle = '#171420';
    c.beginPath(); c.moveTo(-h * 0.15, -h * 0.45); c.lineTo(-h * 0.15, h * 0.05); c.lineTo(h * 0.35, -h * 0.2); c.closePath(); c.fill();
  } else if (cat === 'pitch') {
    /* ball: circle + pentagon dot */
    c.beginPath(); c.arc(0, 0, h * 0.7, 0, TAU); c.stroke();
    c.beginPath(); c.arc(0, 0, h * 0.22, 0, TAU); c.fill();
  } else if (cat === 'supermarket') {
    /* basket */
    c.beginPath(); c.moveTo(-h * 0.6, -h * 0.2); c.lineTo(h * 0.6, -h * 0.2);
    c.lineTo(h * 0.4, h * 0.7); c.lineTo(-h * 0.4, h * 0.7); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-h * 0.6, -h * 0.2); c.lineTo(-h * 0.8, -h * 0.7);
    c.moveTo(h * 0.6, -h * 0.2); c.lineTo(h * 0.8, -h * 0.7); c.stroke();
  } else if (cat === 'dairy') {
    /* milk bottle */
    c.fillRect(-h * 0.3, -h * 0.3, h * 0.6, h * 1.0);
    c.fillRect(-h * 0.18, -h * 0.85, h * 0.36, h * 0.6);
  } else if (cat === 'workspace') {
    /* house: square + roof */
    c.fillRect(-h * 0.6, -h * 0.1, h * 1.2, h * 0.8);
    c.beginPath(); c.moveTo(-h * 0.85, -h * 0.1); c.lineTo(0, -h * 0.85); c.lineTo(h * 0.85, -h * 0.1); c.closePath(); c.fill();
  } else if (cat === 'club') {
    /* 5-point star */
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? h * 0.85 : h * 0.38;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath(); c.fill();
  } else {
    c.beginPath(); c.arc(0, 0, h * 0.6, 0, TAU); c.fill();
  }
  c.restore();
}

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
    /* Phase 2 — named streets are first-class on the minimap; unnamed /
       minor lanes are demoted to a faint hairline so they stop cluttering
       the map. (1,796 of the 1,803 streets are named lanes, so the name
       alone can't decide prominence — width does: w>=12 major, the rest
       minor, unnamed faintest of all.) */
    if (L.w >= 12) {
      mctx.strokeStyle = L.w >= 15 ? 'rgba(168,180,204,.95)' : 'rgba(150,162,186,.85)';
      mctx.lineWidth = Math.max(2.4, L.w * 0.62);
    } else if (L.name) {
      mctx.strokeStyle = 'rgba(108,118,140,.55)';
      mctx.lineWidth = 1.6;
    } else {
      mctx.strokeStyle = 'rgba(108,118,140,.30)';
      mctx.lineWidth = 1.0;
    }
    mctx.stroke();
  }
  /* Phase 2 — labels for major named streets only (w >= 15 boulevards):
     one label per street, at the in-range segment closest to the player,
     rotated along the street and flipped upright on screen. The
     parenthetical suffix is stripped ("شارع شكري القوتلي (شارع مدرسة
     التجارة)" -> "شارع شكري القوتلي"). Max 5 labels, widest first. */
  {
    const cands = [], seenNames = new Set();
    for (const L of LINES) {
      if (L.w < 15 || !L.name || seenNames.has(L.name)) continue;
      let best = null, bestD = Infinity;
      for (let i = 0; i < L.pts.length - 1; i++) {
        const a = L.pts[i], b = L.pts[i + 1];
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        if (Math.abs(mx - player.x) > lim || Math.abs(mz - player.z) > lim) continue;
        const d = Math.hypot(mx - player.x, mz - player.z);
        if (d < bestD) { bestD = d; best = { x: mx, z: mz, ang: Math.atan2(b.z - a.z, b.x - a.x), w: L.w }; }
      }
      if (best) { seenNames.add(L.name); cands.push({ name: L.name, d: bestD, ...best }); }
    }
    cands.sort((a, b) => b.w - a.w || a.d - b.d);
    mctx.font = 'bold ' + (11 / K) + 'px sans-serif';
    mctx.textAlign = 'center';
    mctx.textBaseline = 'middle';
    for (let i = 0; i < Math.min(5, cands.length); i++) {
      const c = cands[i];
      const label = c.name.split(' (')[0];
      let a = c.ang;
      /* The map itself is rotated by player.ang + PI: keep the label
         upright on screen by flipping it when the final angle is past 90°. */
      let sa = player.ang + Math.PI + a;
      while (sa > Math.PI) sa -= TAU;
      while (sa < -Math.PI) sa += TAU;
      if (Math.abs(sa) > Math.PI / 2) a += Math.PI;
      mctx.save();
      mctx.translate(c.x, c.z);
      mctx.rotate(a);
      mctx.strokeStyle = 'rgba(23,20,32,.9)';
      mctx.lineWidth = 3 / K;
      mctx.strokeText(label, 0, 0);
      mctx.fillStyle = 'rgba(232,228,218,.95)';
      mctx.fillText(label, 0, 0);
      mctx.restore();
    }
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
    /* Multi-passenger: every waiting passenger gets a green dot; the nearest
       gets the pulsing ring. In dropoff the yellow destination dot/ring is
       drawn on top of the same block. */
    for (const w of game.waiting) {
      mctx.beginPath();
      mctx.arc(w.x, w.z, 4.4 / K, 0, TAU);
      mctx.fillStyle = '#7ee0a8';
      mctx.fill();
    }
    const nW = isPick ? nearestWaiting() : null;
    const ringX = isPick ? (nW ? nW.w.x : null) : game.tx;
    const ringZ = isPick ? (nW ? nW.w.z : null) : game.tz;
    if (ringX !== null) {
      mctx.beginPath();
      mctx.arc(ringX, ringZ, pulse / K, 0, TAU);
      mctx.strokeStyle = col;
      mctx.lineWidth = 2 / K;
      mctx.stroke();
      if (!isPick) {
        mctx.beginPath();
        mctx.arc(game.tx, game.tz, 4.4 / K, 0, TAU);
        mctx.fillStyle = col;
        mctx.fill();
      }
    }
  }
  /* N1 — landmark icons on the minimap: every DESTINATIONS entry in range
     gets its category icon; the current tour stop gets the pulsing ring. */
  if (typeof DESTINATIONS !== 'undefined') {
    const s = 7 / K;
    for (const d of DESTINATIONS) {
      if (Math.abs(d.x - player.x) > lim || Math.abs(d.z - player.z) > lim) continue;
      lmIcon(mctx, d.category, d.x, d.z, s);
    }
    if (game.state === 'tour' && tour && tour.order[tour.idx]) {
      const st = tour.order[tour.idx];
      mctx.beginPath();
      mctx.arc(st.x, st.z, pulse / K, 0, TAU);
      mctx.strokeStyle = '#ffd479';
      mctx.lineWidth = 2 / K;
      mctx.stroke();
    }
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
  /* Multi-passenger: edge arrows for waiting passengers off the map
     (pickup state only — in dropoff the route-end arrow points at the
     destination and the waiting dots stay visible inside the map). */
  if (game.state === 'pickup') {
    const ca = Math.cos(player.ang), sa = Math.sin(player.ang);
    for (const w of game.waiting) {
      const dx = w.x - player.x, dz = w.z - player.z;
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
        mctx.fillStyle = '#7ee0a8';
        mctx.fill();
        mctx.restore();
      }
    }
  }
  /* N1 — edge arrows for the 3 nearest landmarks when they are off the map
     (same mechanism as the passenger arrows, smaller and in the landmark's
     category colour, so the player can always see where the nearest
     landmarks are). */
  if (typeof DESTINATIONS !== 'undefined') {
    const ca = Math.cos(player.ang), sa = Math.sin(player.ang);
    for (const n of nearestLandmarks(3)) {
      const dx = n.x - player.x, dz = n.z - player.z;
      const rx = dx * ca - dz * sa;
      const rz = dx * sa + dz * ca;
      if (Math.hypot(rx, rz) <= range * 0.92) continue;
      const a = Math.atan2(rx, -rz);
      mctx.save();
      mctx.translate(half + Math.sin(a) * (half - 14), half - Math.cos(a) * (half - 14));
      mctx.rotate(a);
      mctx.beginPath();
      mctx.moveTo(0, -4); mctx.lineTo(3.6, 3.2); mctx.lineTo(-3.6, 3.2);
      mctx.closePath();
      mctx.fillStyle = LM_COLOR[n.category] || '#ffffff';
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
  toast('اتضاف: ' + f.name, 'good');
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
applyMinimapCollapsed();
window.addEventListener('resize', sizeMinimap);
loadMusic();

/* ------------------------------------------------------------------ optional photos (Phase 7)
   Ahmed's own photos only — never ship press/publisher photos (see
   photos/README.md). Drop files in photos/ and the game picks them up;
   when a file is missing nothing happens and the default look stays.
   - photos/mahalla-aerial.jpg : start-screen background (dimmed by a dark overlay) — Ahmed's own aerial photo of the Mahalla textile company complex with the clock tower (2026-12-17); replaced the old CC BY night-canal photo (photos/start-bg.jpg, still in the repo)
   - photos/billboard.jpg : in-3D billboard beside the road at the spawn
     point, facing the road. Reposition by editing BILLBOARD_* below. */
(function optionalPhotos() {
  const img = new Image();
  img.onload = () => {
    const s = $('start');
    if (!s) return;
    s.style.backgroundImage = 'linear-gradient(rgba(10,8,14,.55),rgba(10,8,14,.88)), url(photos/mahalla-aerial.jpg)';
    s.style.backgroundSize = 'cover';
    s.style.backgroundPosition = 'center';
  };
  img.onerror = () => {};
  img.src = 'photos/mahalla-aerial.jpg';

  const BILLBOARD_W = 6, BILLBOARD_H = 3.5, BILLBOARD_FWD = 6, BILLBOARD_SIDE = 7, BILLBOARD_Y = 2.4;
  new THREE.TextureLoader().load('photos/billboard.jpg', (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(BILLBOARD_W, BILLBOARD_H);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const board = new THREE.Mesh(geo, mat);
    const fx = Math.sin(player.ang), fz = Math.cos(player.ang);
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
  window.__roadGraph = (typeof ROAD_GRAPH !== 'undefined') ? ROAD_GRAPH : null;
  window.__graphAdj = graphAdj;
  window.__edgeAt = edgeAt;
  window.__lineAt = lineAt;
  window.__destinations = (typeof DESTINATIONS !== 'undefined') ? DESTINATIONS : null;
  window.__findPathGraph = findPathGraph;
  window.__nearestDestination = nearestDestination;
  window.__routeMode = () => (USE_GRAPH_ROUTE && graphNodes) ? 'graph' : 'grid';
  window.__music = musicEl;
  window.__useTrack = useTrack;
  window.__minimap = mmCanvas;
}

