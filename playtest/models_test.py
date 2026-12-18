"""Models round (2026-12-18) — headless verification (Playwright, SwiftShader).
Ahmed sent vehicles-real.js (Bajaj RE tuk-tuk + Mazda 929 taxi) and
people-street.js (6 people kits + 6 street cars + 4 motorcycles + police),
and asked for the game's models to be rebuilt from them.

What changed (one local commit, sections 1-4 of the READMEs):
- S1 vehicles: tuk1/taxi are the real models (VEHICLE_GROUPS + VEHICLES
  seat/ground/mid from TUKTUK/TAXI); tuk2 stays the old clone; applyPaint
  also paints realTuk's body; chase camera +1.0 m in the taxi; the old
  tuktuk group is explicitly hidden (it is NOT in VEHICLE_GROUPS any more).
- S2 people: createPeople({ faceTex: texFace }) reusing the game's 7-cell
  face atlas; old ped/leg/arm/head meshes hidden; baseY is now SIDEWALK_Y
  on the sidewalk / 0.21 on asphalt (new models' feet are at y=0 — the old
  line would sink them 0.17 / float them 0.21).
- S3 street cars + motos: createStreetCars({ count: CAR_N }) — motos ride in
  the same fleet; all setInst(carMesh) replaced by street.hide/draw;
  parked-car collision boxes are per-type (hw = W/2+0.08, hd = L/2+0.05).
- S4 police: createPoliceCars({ count: POLICE_N }); chase logic untouched.

Checks: source markers; all 5 modes start; people kits (all 6) with feet ON
the ground (drawn torso y in [0.18, 0.35]) and swinging limbs; traffic mix
(6 car types + motos); parked collision per type (pickup stops the player
~1.5 m farther out than a moto; a moto can be passed beside at 1.9 m);
jump hops over moving traffic but NOT over a parked microbus; a full fare;
police chase works; new tuk-tuk (wheels spin, passenger, blob, headlight,
jump, drift), taxi (garage buy, 4 wheels, camera +1 m, not in the trunk),
garage paint recolours the new tuk-tuk, tuk2 still the old clone. Zero
unexpected page errors.
Usage: /tmp/pw-venv/bin/python playtest/models_test.py [port]
"""
import json, math, re, sys, time
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8321"
URL = f"http://127.0.0.1:{PORT}/#dev"
KNOWN_NOISE = ("fonts.g", "ERR_TUNNEL_CONNECTION_FAILED", "gstatic.com")
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"


def is_noise(u):
    return any(k in u for k in KNOWN_NOISE)


def is_aborted_music(u, s):
    return "/music/" in u and "ERR_ABORTED" in str(s)


def main():
    # ---- 0. source checks ----
    src = open("game3.js", encoding="utf-8").read()
    for name in ("import { buildRealTuktuk, buildRealTaxi, TUKTUK, TAXI } from './vehicles-real.js';",
                 "import { createPeople, createStreetCars, createPoliceCars } from './people-street.js';",
                 "const VEHICLE_GROUPS = { tuk1: realTuk, tuk2, taxi: realTaxi };",
                 "tuktuk.visible = false;",
                 "realTuk.userData.bodyMaterial.color.setHex(p.hex);",
                 "const camBack = SET.camDist + (vehDef().kind === 'taxi' ? 1.0 : 0);",
                 "const street = createStreetCars({ scene, count: CAR_N });",
                 "const people = createPeople({ scene, count: PED_N, faceTex: texFace });",
                 "const policeCars = createPoliceCars({ scene, count: POLICE_N });",
                 "const baseY = Math.abs(lat) <= LINES[p.li].w / 2 + 3.2 ? SIDEWALK_Y : 0.21;",
                 "people.pose(p.idx, p.x, p.z, ang, baseY + bob, p.scaleY, tilt, p.girth, p.phase);",
                 "const info = street.info(slot);",
                 "hw: Wd / 2 + 0.08, hd: L / 2 + 0.05"):
        assert name in src, f"missing: {name}"
    assert "setInst(carMesh" not in src, "stale setInst(carMesh) calls remain"
    assert "setInst(policeMesh, po.idx" not in src, "stale police draw calls remain"
    assert "setInst(pedMesh, p.idx, p.x" not in src, "stale ped draw calls remain"
    for f in ("people-street.js", "vehicles-real.js"):
        s2 = open(f, encoding="utf-8").read()
        assert "export" in s2, f"{f} has no exports"
    print("SOURCE OK: sections 1-4 markers present, no stale draw calls")

    errors, failed_req = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(
            executable_path=CHROME, headless=True,
            args=["--no-sandbox", "--disable-gpu", "--use-angle=swiftshader",
                  "--enable-unsafe-swiftshader"])
        pg = b.new_page(viewport={"width": 1280, "height": 800})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("response", lambda r: failed_req.append((r.url, r.status)) if r.status >= 400 else None)
        pg.on("requestfailed", lambda r: failed_req.append((r.url, "requestfailed: " + (r.failure or ""))))
        pg.on("console", lambda m: errors.append("console." + m.type + ": " + m.text)
              if m.type == "error" and not is_noise(m.text) else None)
        pg.goto(URL, wait_until="domcontentloaded")
        pg.wait_for_function("typeof window.__nearestRoad === 'function'", timeout=90000)
        pg.wait_for_timeout(2000)
        pg.evaluate("""() => {
          window.__origRender = window.__renderer.render.bind(window.__renderer);
          window.__renderer.render = () => {};
        }""")

        def render_on():
            pg.evaluate("() => { window.__renderer.render = window.__origRender; }")

        def render_off():
            pg.evaluate("() => { window.__renderer.render = () => {}; }")

        def snap():
            return pg.evaluate("""() => ({
              state: window.__game.state, money: window.__game.money,
              fares: window.__game.fares, timeLeft: window.__game.timeLeft,
              destName: window.__game.destName,
              waiting: (window.__game.waiting || []).map(w => ({x: w.x, z: w.z})),
              tx: window.__game.tx, tz: window.__game.tz,
              jumpY: window.__player.jumpY || 0, jumpV: window.__player.jumpV || 0,
              slide: window.__player.slide || 0, speed: window.__player.speed,
              px: window.__player.x, pz: window.__player.z,
              task: document.getElementById('taskline').textContent,
              toast: document.getElementById('toast').textContent})""")

        def wait_state(want, secs=12):
            t0 = time.time()
            while time.time() - t0 < secs:
                s = snap()
                if s["state"] == want:
                    return s
                pg.wait_for_timeout(200)
            return snap()

        def wait_states(wants, secs=12):
            t0 = time.time()
            while time.time() - t0 < secs:
                s = snap()
                if s["state"] in wants:
                    return s
                pg.wait_for_timeout(200)
            return snap()

        def face_and_place(tx, tz, dist):
            pg.evaluate("""([tx, tz, d]) => {
              const px = window.__player.x, pz = window.__player.z;
              const dx = tx - px, dz = tz - pz, L = Math.hypot(dx, dz) || 1;
              window.__player.x = tx - dx / L * d;
              window.__player.z = tz - dz / L * d;
              window.__player.speed = 0;
              window.__player.ang = Math.atan2(tx - window.__player.x, tz - window.__player.z);
            }""", [tx, tz, dist])

        def manual_shot(path, cam_js):
            """Render one frame from a hand-placed camera, then screenshot.
            Camera placement + render + re-stubbing happen in ONE synchronous
            evaluate: the game loop's updateCamera overwrites camera.position
            every frame, so a placement in one evaluate would be gone before
            a render in the next. With render stubbed again inside the same
            evaluate, later game frames cannot repaint the canvas."""
            body = cam_js.strip()
            assert body.startswith("() => {") and body.endswith("}"), "bad cam_js"
            body = body[len("() => {"):-1]
            pg.evaluate("() => {" + body + """
              window.__origRender(window.__scene, window.__camera);
              window.__renderer.render = () => {};
            }""")
            pg.wait_for_timeout(120)
            pg.screenshot(path=path)
            print("SHOT", path)

        # ---- 1. all 5 modes start ----
        for mode, want in [("fare", "pickup"), ("free", "free"), ("chase", "chase"),
                           ("rush", "pickup"), ("tour", "tour")]:
            pg.evaluate(f"() => {{ window.__SET.mode = '{mode}'; window.__start(); }}")
            s = wait_state(want, 10)
            print(f"MODE {mode}: state={s['state']}")
            assert s["state"] == want, f"mode {mode} did not start: {s}"

        # ---- 2. people: kits, feet on the ground, limb swing ----
        pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
        s = wait_state("pickup", 10)
        assert s["state"] == "pickup", s["state"]
        pg.wait_for_timeout(3500)  # let peds settle + hitGrace expire
        kits = pg.evaluate("""() => {
          const seen = {};
          for (let i = 0; i < 44; i++) {
            const inf = window.__people.info(i);
            if (inf) seen[inf.kit.def.id] = (seen[inf.kit.def.id] || 0) + 1;
          }
          return seen;
        }""")
        print("PED KITS:", json.dumps(kits, ensure_ascii=False))
        for _ in range(3):
            if len(kits) >= 6:
                break
            pg.evaluate("() => window.__people.remix()")
            pg.wait_for_timeout(300)
            kits = pg.evaluate("""() => {
              const seen = {};
              for (let i = 0; i < 44; i++) {
                const inf = window.__people.info(i);
                if (inf) seen[inf.kit.def.id] = (seen[inf.kit.def.id] || 0) + 1;
              }
              return seen;
            }""")
        assert len(kits) == 6, f"not all 6 people kits present: {kits}"

        def ped_drawn_ys():
            return pg.evaluate("""() => {
              const out = [];
              for (let i = 0; i < 44; i++) {
                const p = window.__peds[i];
                if (!p || p.x === undefined || p.z === -3000) continue;
                const inf = window.__people.info(i);
                if (!inf) continue;
                const e = inf.kit.meshes.torso.instanceMatrix.array;
                out.push({i, kit: inf.kit.def.id, y: e[inf.slot * 16 + 13]});
              }
              return out;
            }""")
        ys = ped_drawn_ys()
        bad_y = [d for d in ys if d["y"] < 0.18 or d["y"] > 0.35]
        print(f"PED FEET: n={len(ys)} y range "
              f"{min(d['y'] for d in ys):.2f}..{max(d['y'] for d in ys):.2f} m, bad={bad_y[:5]}")
        assert len(ys) >= 20, f"too few peds drawn: {len(ys)}"
        assert not bad_y, f"peds floating/sinking: {bad_y[:5]}"
        # limb swing: a leg matrix must change between two samples
        def leg_sig():
            return pg.evaluate("""() => {
              const inf = window.__people.info(0);
              const m = inf.kit.meshes.legs;
              return Array.from(m.instanceMatrix.array.slice(0, 32));
            }""")
        a1, a2 = leg_sig(), None
        pg.wait_for_timeout(700)
        a2 = leg_sig()
        assert a1 != a2, "leg matrices did not move — walk cycle frozen"
        print("PED SWING: leg matrices change over 0.7 s (walk cycle alive)")

        # ---- 3. traffic mix: 6 car types + motos ----
        mix = pg.evaluate("""() => {
          const seen = {}, motoMoving = [], carMoving = [];
          for (let i = 0; i < 22; i++) {
            const inf = window.__street.info(i);
            if (!inf) continue;
            seen[inf.ty.def.id] = (seen[inf.ty.def.id] || 0) + 1;
            (inf.ty.def.moto ? motoMoving : carMoving).push(i);
          }
          const parked = {};
          for (const pk of window.__parked) parked[pk.type] = (parked[pk.type] || 0) + 1;
          return {moving: seen, motoMoving: motoMoving.length, parked};
        }""")
        print("TRAFFIC moving:", json.dumps(mix["moving"], ensure_ascii=False),
              "| motos moving:", mix["motoMoving"], "| parked types:", len(mix["parked"]))
        for t in ("lada2107", "fiat128", "nasr127", "corolla", "pickup504", "microbus"):
            assert t in mix["parked"], f"car type {t} never parked"
        assert mix["motoMoving"] >= 1, "no motorcycle in moving traffic"
        assert any("moto" in t for t in mix["parked"]), "no motorcycle parked"
        print("TRAFFIC: all 6 car types + motos present")

        # street scene with new people + traffic mix: stand 10 m from the
        # nearest waiting passenger, facing them, so the sidewalk crowd and
        # the road traffic are both in the chase-cam frame.
        tgt0 = pg.evaluate("""() => {
          const n = window.__nearestWaiting();
          return n ? {x: n.w.x, z: n.w.z} : null;
        }""")
        if tgt0:
            face_and_place(tgt0["x"], tgt0["z"], 10)
        render_on()
        pg.wait_for_timeout(1500)
        pg.screenshot(path="playtest/models-street.png")
        print("SHOT playtest/models-street.png (new people + traffic mix)")
        render_off()

        # ---- 4. parked collision per type (free mode, no fare timer) ----
        pg.evaluate("() => { window.__SET.mode = 'free'; window.__start(); }")
        s = wait_state("free", 10)
        assert s["state"] == "free", s["state"]

        def parked_of(kind):
            return pg.evaluate("""(kind) => {
              const list = window.__parked.filter(p => kind === 'moto' ? p.type.indexOf('moto') === 0 : p.type === kind);
              return list.length ? list[0] : null;
            }""", kind)

        def drive_into(pk, dist=6.0, secs=2.5):
            """Teleport in front of a parked vehicle (nose side), drive at it,
            return the closest distance to its centre reached."""
            pg.evaluate("""([pk, d]) => {
              const fx = Math.sin(pk.ang), fz = Math.cos(pk.ang);
              window.__player.x = pk.x + fx * d;
              window.__player.z = pk.z + fz * d;
              window.__player.ang = pk.ang + Math.PI;
              window.__player.speed = 8;
            }""", [pk, dist])
            pg.keyboard.down("ArrowUp")
            mind = 1e9
            t0 = time.time()
            while time.time() - t0 < secs:
                d = pg.evaluate("""(pk) => Math.hypot(window.__player.x - pk.x, window.__player.z - pk.z)""", pk)
                mind = min(mind, d)
                pg.wait_for_timeout(100)
            pg.keyboard.up("ArrowUp")
            end = pg.evaluate("""(pk) => Math.hypot(window.__player.x - pk.x, window.__player.z - pk.z)""", pk)
            return mind, end

        pk_pickup = parked_of("pickup504")
        pk_moto = parked_of("moto")
        assert pk_pickup and pk_moto, f"need a parked pickup + moto: {pk_pickup}, {pk_moto}"
        mind_p, end_p = drive_into(pk_pickup)
        mind_m, end_m = drive_into(pk_moto)
        print(f"PARKED pickup: closest={mind_p:.2f} m end={end_p:.2f} m "
              f"(expect ~3.70 = hd 2.45 + R 1.25)")
        print(f"PARKED moto: closest={mind_m:.2f} m end={end_m:.2f} m "
              f"(expect ~2.23 = hd 0.98 + R 1.25)")
        assert 3.0 < end_p < 4.4, f"pickup did not stop the player at its box: {end_p}"
        assert 1.6 < end_m < 2.9, f"moto did not stop the player at its (small) box: {end_m}"
        assert end_p - end_m > 0.8, f"pickup/moto boxes not distinct: {end_p} vs {end_m}"
        # side pass beside a parked moto at 1.9 m: new box (hw 0.44 + R 1.25
        # = 1.69) clears it; the old fixed box (0.95 + 1.25 = 2.20) would push.
        pg.evaluate("""(pk) => {
          const fx = Math.sin(pk.ang), fz = Math.cos(pk.ang);
          const rx = -Math.cos(pk.ang), rz = Math.sin(pk.ang);
          window.__player.x = pk.x + fx * 6 + rx * 1.9;
          window.__player.z = pk.z + fz * 6 + rz * 1.9;
          window.__player.ang = pk.ang;
          window.__player.speed = 8;
        }""", pk_moto)
        pg.keyboard.down("ArrowUp")
        lats, speeds = [], []
        t0 = time.time()
        while time.time() - t0 < 1.2:
            side = pg.evaluate("""(pk) => {
              const rx = -Math.cos(pk.ang), rz = Math.sin(pk.ang);
              const dx = window.__player.x - pk.x, dz = window.__player.z - pk.z;
              return {lat: Math.abs(dx * rx + dz * rz), speed: window.__player.speed};
            }""", pk_moto)
            lats.append(side["lat"])
            speeds.append(side["speed"])
            pg.wait_for_timeout(100)
        pg.keyboard.up("ArrowUp")
        print(f"PARKED moto side pass at 1.9 m: lat range "
              f"{min(lats):.2f}..{max(lats):.2f} m, speed early {speeds[2]:.1f} m/s")
        assert max(lats) < 2.2 and min(lats) > 1.6, \
            f"player pushed off line passing a moto: lat {min(lats):.2f}..{max(lats):.2f}"
        assert speeds[2] > 4, f"player stalled while passing the moto: {speeds}"
        # jump must NOT hop over a parked microbus (obbPush is 2D, jumpY-blind)
        pk_bus = parked_of("microbus")
        assert pk_bus, "no parked microbus found"
        pg.evaluate("""([pk, d]) => {
          const fx = Math.sin(pk.ang), fz = Math.cos(pk.ang);
          window.__player.x = pk.x + fx * d;
          window.__player.z = pk.z + fz * d;
          window.__player.ang = pk.ang + Math.PI;
          window.__player.speed = 8;
        }""", [pk_bus, 6.0])
        pg.keyboard.down("ArrowUp")
        pg.keyboard.press("j")
        mind = 1e9
        t0 = time.time()
        while time.time() - t0 < 2.0:
            d = pg.evaluate("""(pk) => Math.hypot(window.__player.x - pk.x, window.__player.z - pk.z)""", pk_bus)
            mind = min(mind, d)
            pg.wait_for_timeout(100)
        pg.keyboard.up("ArrowUp")
        print(f"PARKED microbus jump attempt: closest={mind:.2f} m (must stay > 2.5 m)")
        assert mind > 2.5, f"jumped over/through a parked microbus: closest {mind}"

        # ---- 5. new tuk-tuk: wheels spin, headlight, blob, jump, drift ----
        veh = pg.evaluate("""() => {
          const v = window.__vehicle();
          let wheels = 0, spot = 0, blob = 0, pax = 0;
          v.traverse((o) => {
            if (o.userData.vehWheel) wheels++;
            if (o.isSpotLight) spot++;
            if (o.userData.vehBlob) blob++;
            if (o.userData.vehPassenger) pax++;
          });
          return {isRealTuk: v === window.__realTuk, oldHidden: !window.__tuktuk.visible,
                  wheels, spot, blob, pax};
        }""")
        print("TUKTUK model:", json.dumps(veh))
        assert veh["isRealTuk"] and veh["oldHidden"], "active vehicle is not the new tuk-tuk"
        assert veh["wheels"] == 3, f"new tuk-tuk must have 3 tagged wheels: {veh}"
        assert veh["spot"] == 1 and veh["blob"] == 1 and veh["pax"] == 1, f"missing parts: {veh}"
        # back to the open spawn street first (the microbus test left the
        # player nose-first against the microbus box — no wheel/drift check
        # can work while pinned there)
        pg.evaluate("""() => {
          const sp = window.__spawn;
          const nr = window.__nearestRoad(sp.x, sp.z, 60);
          window.__player.x = sp.x; window.__player.z = sp.z;
          /* nearestRoad has no .ang — the heading comes from its segment */
          window.__player.ang = nr ? Math.atan2(nr.seg.x2 - nr.seg.x1, nr.seg.z2 - nr.seg.z1) : 0;
          window.__player.speed = 0;
        }""")
        pg.wait_for_timeout(200)
        pg.evaluate("() => { window.__player.speed = 10; }")
        pg.keyboard.down("ArrowUp")
        rot1 = pg.evaluate("""() => {
          const w = [];
          window.__realTuk.traverse((o) => { if (o.userData.vehWheel) w.push(o.rotation.x); });
          return w;
        }""")
        pg.wait_for_timeout(900)
        rot2 = pg.evaluate("""() => {
          const w = [];
          window.__realTuk.traverse((o) => { if (o.userData.vehWheel) w.push(o.rotation.x); });
          return w;
        }""")
        pg.keyboard.up("ArrowUp")
        print(f"WHEELS spin: {['%.2f' % r for r in rot1]} -> {['%.2f' % r for r in rot2]}")
        assert rot1 != rot2, "wheels did not spin while driving"
        pg.keyboard.press("j")
        peak = 0
        t0 = time.time()
        while time.time() - t0 < 1.4:
            y = pg.evaluate("() => window.__vehicle().position.y")
            peak = max(peak, y)
            if pg.evaluate("() => window.__player.jumpY || 0") == 0 and time.time() - t0 > 0.9:
                break
            pg.wait_for_timeout(50)
        print(f"JUMP on new tuk-tuk: vehicle peak y={peak:.2f} m")
        assert peak > 0.5, f"new tuk-tuk jump too low: {peak}"
        pg.evaluate("() => { window.__player.speed = 10; }")
        pg.keyboard.down("ArrowUp")
        pg.keyboard.down("Shift")
        pg.keyboard.down("ArrowLeft")
        slides = []
        t0 = time.time()
        while time.time() - t0 < 1.4:
            slides.append(abs(pg.evaluate("() => window.__player.slide || 0")))
            pg.wait_for_timeout(100)
        pg.keyboard.up("ArrowLeft")
        pg.keyboard.up("Shift")
        pg.keyboard.up("ArrowUp")
        print(f"DRIFT on new tuk-tuk: max|slide|={max(slides):.2f} m/s")
        assert max(slides) > 0.5, "drift did not slide on the new model"

        # ---- 6. full fare (new tuk-tuk): passenger sits, jump A/B over traffic ----
        pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
        s = wait_state("pickup", 10)
        assert s["state"] == "pickup", s["state"]
        print("FARE START:", s["state"], "waiting in snap:", len(s["waiting"]))
        pg.wait_for_timeout(3500)
        # the pickup target is the NEAREST waiting passenger (updateFare
        # re-targets tx/tz to it every frame) — waiting[0] is array order,
        # not nearest, so ask the game directly. Poll a few seconds: the
        # pool refills synchronously at start, but be tolerant of timing.
        tgt = None
        for _ in range(12):
            dbg = pg.evaluate("""() => ({
              state: window.__game.state,
              wlen: window.__game.waiting.length,
              nearest: (() => { const n = window.__nearestWaiting();
                return n ? {x: n.w.x, z: n.w.z} : null; })()})""")
            if dbg["nearest"]:
                tgt = dbg["nearest"]
                break
            print("  waiting for pool:", dbg)
            pg.wait_for_timeout(500)
        assert tgt, "no waiting passenger found"
        face_and_place(tgt["x"], tgt["z"], 4)
        s = wait_state("dropoff", 12)
        assert s["state"] == "dropoff", f"pickup failed: {s['state']}"
        pax = pg.evaluate("""() => ({
          visible: window.__passenger.visible,
          parentIsVehicle: window.__passenger.parent === window.__vehicle()})""")
        print("PASSENGER in seat:", json.dumps(pax))
        assert pax["visible"] and pax["parentIsVehicle"], "passenger not in the new seat"
        # jump over a frozen moving car — REAL jump, timed so the overlap
        # only starts once airborne: player 3.5 m out (outside the 2.6 m hit
        # radius), speed 4, jump pressed at once. jumpY crosses 0.3 after
        # ~0.07 s, the player reaches the hit radius at ~0.22 s (jumpY ~0.7),
        # and lands ~on the car at ~0.86 s — so the airborne window must
        # cost only the normal countdown, and the hit fires on landing.
        car = pg.evaluate("""() => {
          for (let i = 0; i < 22; i++) {
            const c = window.__cars[i];
            if (c && c.x !== undefined && Math.hypot(c.x - window.__player.x, c.z - window.__player.z) > 30)
              return {i, x: c.x, z: c.z, speed: c.speed};
          }
          return null;
        }""")
        assert car, "no placed moving car found for the jump test"
        pg.evaluate("""(c) => {
          window.__cars[c.i].speed = 0;
          const fx = Math.sin(window.__player.ang), fz = Math.cos(window.__player.ang);
          window.__player.x = c.x - fx * 3.5;
          window.__player.z = c.z - fz * 3.5;
          window.__player.ang = Math.atan2(c.x - window.__player.x, c.z - window.__player.z);
          window.__player.speed = 4;
        }""", car)
        pg.keyboard.down("ArrowUp")
        t0 = pg.evaluate("() => window.__game.timeLeft")
        pg.keyboard.press("j")
        # airborne window: read timeLeft at the jump PEAK (jumpY > 0.3, so
        # checkHits cannot have fired yet — and the first 0.07 s below 0.3
        # the player was 3.5 m out, outside the 2.6 m hit radius).
        t_end = time.time()
        while time.time() - t_end < 1.5:
            if pg.evaluate("() => window.__player.jumpY || 0") > 0.3:
                break
            pg.wait_for_timeout(30)
        t_peak = pg.evaluate("() => window.__game.timeLeft")
        drop_air = t0 - t_peak
        # grounded window: land on the car, then wait for the hit to fire.
        t_end = time.time()
        while time.time() - t_end < 2.0:
            if pg.evaluate("() => window.__player.jumpY || 0") == 0 and time.time() - t_end > 0.5:
                break
            pg.wait_for_timeout(40)
        pg.wait_for_timeout(900)
        t2 = pg.evaluate("() => window.__game.timeLeft")
        toast = pg.evaluate("() => document.getElementById('toast').textContent")
        drop_ground = t_peak - t2
        pg.keyboard.up("ArrowUp")
        pg.evaluate("""(c) => { window.__cars[c.i].speed = c.speed; }""", car)
        print(f"JUMP over moving car: airborne drop={drop_air:.2f} (expect ~0.4), "
              f"landed drop={drop_ground:.2f} (expect ~6.3), toast={toast!r}")
        assert drop_air < 1.6, f"hit registered while airborne: drop {drop_air}"
        assert drop_ground > 4.5, f"no hit after landing on the car: drop {drop_ground}"
        assert "خبطت عربية" in toast, f"no car-hit toast after landing: {toast!r}"
        # finish the fare
        face_and_place(s["tx"], s["tz"], 4)
        s = wait_states(("done", "pickup", "over"), 12)
        assert s["state"] in ("done", "pickup", "over"), s["state"]
        print(f"FARE done: state={s['state']} money={s['money']} toast={s['toast']!r}")

        # ---- 7. police chase ----
        pg.evaluate("() => { window.__SET.mode = 'chase'; window.__start(); }")
        s = wait_state("chase", 10)
        assert s["state"] == "chase", s["state"]
        po = pg.evaluate("""() => ({
          x: window.__police[0].x, z: window.__police[0].z})""")
        pg.wait_for_timeout(2000)
        po2 = pg.evaluate("""() => ({
          x: window.__police[0].x, z: window.__police[0].z,
          type: window.__policeCars.info(0) ? window.__policeCars.info(0).ty.def.id : null})""")
        moved = math.hypot(po2["x"] - po["x"], po2["z"] - po["z"])
        print(f"POLICE: type={po2['type']} moved {moved:.1f} m in 2 s")
        assert po2["type"] == "police", f"police fleet type wrong: {po2['type']}"
        assert moved > 5, f"police car did not chase: moved {moved}"
        manual_shot("playtest/models-police.png", """() => {
          const px = window.__player.x, pz = window.__player.z;
          const ox = window.__police[0].x, oz = window.__police[0].z;
          const mx = (px + ox) / 2, mz = (pz + oz) / 2;
          const dx = ox - px, dz = oz - pz, L = Math.hypot(dx, dz) || 1;
          window.__camera.position.set(mx - dz / L * 14, 7, mz + dx / L * 14);
          window.__camera.lookAt(mx, 1, mz);
        }""")

        # ---- 8. taxi: garage buy, 4 wheels, camera +1 m, chase view ----
        pg.evaluate("() => { window.__SET.mode = 'free'; window.__start(); }")
        s = wait_state("free", 10)
        assert s["state"] == "free", s["state"]

        # camera check, stationary: the chase-cam lag grows with speed, so a
        # driving measurement confounds lag with distance. Parked on the open
        # spawn street, the camera settles at exactly camBack behind the
        # player: 4.2 m (tuk-tuk) vs 5.2 m (taxi, +1.0 m).
        pg.evaluate("""() => {
          const sp = window.__spawn;
          const nr = window.__nearestRoad(sp.x, sp.z, 60);
          window.__player.x = sp.x; window.__player.z = sp.z;
          window.__player.ang = nr ? Math.atan2(nr.seg.x2 - nr.seg.x1, nr.seg.z2 - nr.seg.z1) : 0;
          window.__player.speed = 0;
        }""")

        def cam_back_stationary():
            pg.evaluate("() => { window.__player.speed = 0; }")
            pg.wait_for_timeout(1500)
            ds = []
            for _ in range(5):
                ds.append(pg.evaluate("""() => {
                  const c = window.__camera.position;
                  return Math.hypot(c.x - window.__player.x, c.z - window.__player.z);
                }"""))
                pg.wait_for_timeout(150)
            return sum(ds) / len(ds)

        tuk_cam = cam_back_stationary()
        pg.evaluate("() => { window.__profile.wallet = 10000; window.__savePlayer(); window.__buyVehicle('taxi'); }")
        pg.wait_for_timeout(400)
        taxi = pg.evaluate("""() => {
          const v = window.__vehicle();
          let wheels = 0, spot = 0, blob = 0, pax = 0;
          v.traverse((o) => {
            if (o.userData.vehWheel) wheels++;
            if (o.isSpotLight) spot++;
            if (o.userData.vehBlob) blob++;
            if (o.userData.vehPassenger) pax++;
          });
          return {id: window.__vehDef().id, isRealTaxi: v === window.__realTaxi,
                  wheels, spot, blob, pax};
        }""")
        print(f"TAXI bought: {json.dumps(taxi)} tuk-cam back={tuk_cam:.2f} m")
        assert taxi["id"] == "taxi" and taxi["isRealTaxi"], "taxi did not become the active vehicle"
        assert taxi["wheels"] == 4, f"taxi must have 4 tagged wheels: {taxi}"
        assert taxi["spot"] == 1 and taxi["blob"] == 1 and taxi["pax"] == 1, f"taxi parts missing: {taxi}"
        taxi_cam = cam_back_stationary()
        print(f"TAXI camera back: {taxi_cam:.2f} m (expect ~5.2 = 4.2 + 1.0)")
        assert abs(tuk_cam - 4.2) < 0.4, f"tuk-tuk camera not at 4.2 m: {tuk_cam}"
        assert abs(taxi_cam - 5.2) < 0.4, f"taxi camera not at 5.2 m: {taxi_cam}"
        assert taxi_cam - tuk_cam > 0.7, f"taxi cam barely differs from tuk-tuk: {taxi_cam} vs {tuk_cam}"
        pg.evaluate("() => { window.__player.speed = 10; }")
        pg.keyboard.down("ArrowUp")
        pg.wait_for_timeout(2000)
        pg.keyboard.up("ArrowUp")
        render_on()
        pg.wait_for_timeout(1500)
        pg.screenshot(path="playtest/models-taxi-chase.png")
        print("SHOT playtest/models-taxi-chase.png (taxi chase cam)")
        render_off()

        # paint: garage red must recolour the NEW tuk-tuk body
        pg.evaluate("() => { window.__applyVehicle('tuk1'); window.__buyPaint('red'); }")
        pg.wait_for_timeout(300)
        paint = pg.evaluate("""() => ({
          bodyHex: window.__realTuk.userData.bodyMaterial.color.getHex(),
          active: window.__profile.activeColor})""")
        print(f"PAINT red: bodyHex=0x{paint['bodyHex']:06x} active={paint['active']}")
        assert paint["bodyHex"] == 0xc0392b, f"new tuk-tuk body did not turn red: {paint}"
        assert paint["active"] == "red", "active colour not red"
        # tuk2 stays the old clone and still drives
        pg.evaluate("() => { window.__applyVehicle('tuk2'); }")
        pg.wait_for_timeout(300)
        t2 = pg.evaluate("""() => ({
          isOld: window.__vehicle() !== window.__realTuk && window.__vehicle() !== window.__realTaxi,
          def: window.__vehDef().id})""")
        print("TUK2 (old clone):", json.dumps(t2))
        assert t2["isOld"] and t2["def"] == "tuk2", "tuk2 is not the old model"
        pg.evaluate("() => { window.__player.speed = 8; }")
        pg.keyboard.down("ArrowUp")
        pg.wait_for_timeout(800)
        pg.keyboard.up("ArrowUp")
        spd = pg.evaluate("() => window.__player.speed")
        assert spd > 2, f"tuk2 did not drive: speed {spd}"
        pg.evaluate("() => { window.__applyVehicle('tuk1'); }")
        pg.wait_for_timeout(300)

        # model portraits with a hand-placed camera (render stubbed)
        manual_shot("playtest/models-tuktuk-front.png", """() => {
          const p = window.__vehicle().position, a = window.__player.ang;
          const fx = Math.sin(a), fz = Math.cos(a);
          window.__camera.position.set(p.x + fx * 4.5, 1.6, p.z + fz * 4.5);
          window.__camera.lookAt(p.x, 0.8, p.z);
        }""")
        manual_shot("playtest/models-tuktuk-side.png", """() => {
          const p = window.__vehicle().position, a = window.__player.ang;
          const fx = Math.sin(a), fz = Math.cos(a);
          window.__camera.position.set(p.x - fz * 4.5, 1.4, p.z + fx * 4.5);
          window.__camera.lookAt(p.x, 0.8, p.z);
        }""")
        pg.evaluate("() => { window.__applyVehicle('taxi'); }")
        pg.wait_for_timeout(300)
        manual_shot("playtest/models-taxi-front.png", """() => {
          const p = window.__vehicle().position, a = window.__player.ang;
          const fx = Math.sin(a), fz = Math.cos(a);
          window.__camera.position.set(p.x + fx * 5.5, 1.6, p.z + fz * 5.5);
          window.__camera.lookAt(p.x, 0.8, p.z);
        }""")
        manual_shot("playtest/models-taxi-side.png", """() => {
          const p = window.__vehicle().position, a = window.__player.ang;
          const fx = Math.sin(a), fz = Math.cos(a);
          window.__camera.position.set(p.x - fz * 5.5, 1.4, p.z + fx * 5.5);
          window.__camera.lookAt(p.x, 0.8, p.z);
        }""")
        pg.evaluate("() => { window.__applyVehicle('tuk1'); }")
        pg.close()

        # ---- 9. mobile smoke: stunt buttons still work on the new model ----
        mp = b.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
        mp.on("pageerror", lambda e: errors.append("mobile: " + str(e)))
        mp.on("console", lambda m: errors.append("mobile console." + m.type + ": " + m.text)
              if m.type == "error" and not is_noise(m.text) else None)
        mp.goto(URL, wait_until="domcontentloaded")
        mp.wait_for_function("typeof window.__nearestRoad === 'function'", timeout=90000)
        mp.wait_for_timeout(2000)
        mp.evaluate("""() => {
          window.__origRender = window.__renderer.render.bind(window.__renderer);
          window.__renderer.render = () => {};
        }""")
        mp.evaluate("() => { window.__SET.mode = 'free'; window.__start(); }")
        mp.wait_for_timeout(1200)
        box = mp.evaluate("""() => {
          const el = document.getElementById('jumpbtn');
          const b = el.getBoundingClientRect();
          return {cx: b.x + b.width / 2, cy: b.y + b.height / 2};
        }""")
        mp.touchscreen.tap(box["cx"], box["cy"])
        mp.wait_for_timeout(300)
        jy = mp.evaluate("() => window.__player.jumpY || 0")
        print(f"MOBILE jump button on new tuk-tuk: jumpY={jy:.2f} m")
        assert jy > 0.3, f"mobile jump failed on the new model: {jy}"
        mp.close()
        b.close()

    # ---- errors ----
    bad = [f for f in failed_req if not is_noise(f[0]) and not is_aborted_music(f[0], f[1])]
    print("PAGE ERRORS:", errors if errors else "none")
    print("FAILED REQUESTS:", bad if bad else "none")
    assert not errors, f"page errors: {errors}"
    assert not bad, f"failed requests: {bad}"
    print("RESULT: models round OK — people + traffic + police + new tuk-tuk/taxi, "
          "all 5 modes, full fare, chase, paint, mobile jump")


if __name__ == "__main__":
    main()
