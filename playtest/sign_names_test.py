"""Sign names round (2026-12-17) — headless verification (Playwright, SwiftShader).
Ahmed noticed the landmark signs had no names. The truth: the names were
NEVER drawn — every sign plane only filled a solid colour. His 2026-12-17
complaint was only about big GENERIC words (محل/مطعم/سوبر ماركت) looking
primitive, so this round draws each real place's REAL name on its sign
band (new lmSign() helper) while generic words stay OFF every texture.
Also renames the workspace Latin spelling Didousia -> Dedosya everywhere
(Ahmed's correction; Arabic "ديدوسيا" unchanged), including the functional
ids 'didousia' -> 'dedosya' and 'alban-didousia' -> 'alban-dedosya'.

Checks: lmSign exists; destinations 23 with id 'dedosya' (verified) and no
'didousia'; naming from real points (Dedosya/Alban/C Square/Dota/KFC);
source check that every lmSign text is a real name (no bare generic word);
day screenshots of 9 sign fronts (south face, north face, KFC, Esnawy,
Fathallah, mall, hospital, station, stadium scoreboard) — visually confirm
each name is legible, not clipped/mirrored/upside down; live fares biased
to Dedosya trying to catch a fare naming it; all 5 modes start; full
20-stop tour by teleport (proves the renamed tour ids resolve).
Zero unexpected page errors.
Usage: /tmp/pw-venv/bin/python playtest/sign_names_test.py [port]
"""
import json, math, re, sys, time
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8321"
URL = f"http://127.0.0.1:{PORT}/#dev"
KNOWN_NOISE = ("fonts.g", "ERR_TUNNEL_CONNECTION_FAILED", "gstatic.com")
DEDOSYA = (286, -536)
# (label, cam xyz, look xyz) — cameras on the street facing each sign front.
# South face: the pinfix angle from ON the Adel El-Refaey stub — a camera
# south of the stub is blocked by procedural mid-rise (outside LANDMARK_CLEAR).
SHOTS = [
    ("southface", (255, 7, -524), (315, 3, -536)),
    ("dedosya", (272, 5, -524), (286, 7, -530)),
    ("northface", (298, 4, -586), (298, 3.5, -560)),
    ("kfc", (300, 5, -646), (300, 3.5, -618)),
    ("esnawy", (489, 4, -373), (489, 4, -345)),
    ("esnawy-side", (515, 5, -345), (498, 5, -345)),
    ("fathallah", (-17.5, 4, 1545), (-17.5, 4, 1572.5)),
    ("fathallah-side", (10, 5, 1572.5), (-7.35, 5, 1572.5)),
    ("mall", (21.8, 9, -552), (21.8, 11, -603)),
    ("hospital", (694, 8, -469), (722, 8, -469)),
    ("station", (66.8, 7, 402), (66.8, 8, 373)),
    ("stadium", (420, 14, 1422), (420, 17, 1375)),
    ("zaeim", (62.4, 4, 680), (62.4, 5, 702)),
    ("ragab", (820, 5, -712), (847.6, 5, -712)),
    ("quds", (-510, 4, 2075), (-510, 5, 2055.4)),
    ("bakri", (-1488.7, 3, 2420), (-1488.7, 2, 2396.5)),
    ("terminal", (-1900, 6, 1739), (-1936.2, 6.2, 1739)),
]
# every lmSign text must be one of these real names (21 calls, Esnawy x2 + Fathallah x2)
EXPECTED_SIGNS = {
    "مول الشيشيني", "الشيشيني", "محطة القطار", "الموقف الجديد",
    "ستاد غزل المحلة", "منشية البكري", "ألبان مشعل", "الاسناوي",
    "فتح الله", "مطاعم البغل", "كافيتريا الزعيم", "أولاد رجب",
    "ماركت القدس", "مستشفى المحلة العام", "ديدوسيا", "MR.X",
    "C Square", "Dota", "KFC",
}
GENERIC_BARE = {"محل", "مطعم", "سوبر ماركت", "صيدلية", "مخبز", "قهوة",
                "كافيه", "كشري", "عصير", "فرن", "حلاق", "موبايل", "خضار",
                "جزارة", "بقالة", "ملابس"}


def is_noise(u):
    return any(k in u for k in KNOWN_NOISE)


def is_aborted_music(u, s):
    return "/music/" in u and "ERR_ABORTED" in str(s)


def main():
    # ---- 0. source check: every lmSign text is a real name, no generic word ----
    src = open("game3.js", encoding="utf-8").read()
    texts = re.findall(r"lmSign\(g, w, h, '([^']+)'", src)
    print("SIGN TEXTS:", len(texts), json.dumps(sorted(set(texts)), ensure_ascii=False))
    assert len(texts) == 21, f"expected 21 lmSign calls, got {len(texts)}"
    assert set(texts) == EXPECTED_SIGNS, f"unexpected sign texts: {set(texts) ^ EXPECTED_SIGNS}"
    assert not (set(texts) & GENERIC_BARE), f"bare generic word on a sign: {set(texts) & GENERIC_BARE}"
    assert "Didousia" not in src and "didousia" not in src, "old spelling still in game3.js"
    dest_src = open("destinations.js", encoding="utf-8").read()
    assert '"id": "dedosya"' in dest_src and '"id": "didousia"' not in dest_src

    errors, failed_req = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(
            executable_path="/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome",
            headless=True,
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

        # ---- 1. lmSign + destinations + rename ----
        data = pg.evaluate("""() => {
          const out = {n: window.__destinations.length, byId: {}};
          for (const d of window.__destinations) out.byId[d.id] = {name: d.name, cat: d.category, verified: d.verified};
          out.dedosya = out.byId['dedosya'] || null;
          out.hasDidousia = !!out.byId['didousia'];
          out.naming = {};
          for (const [k, x, z] of [['dedosya', 286, -536], ['alban', 313, -536], ['csquare', 293, -566],
                                   ['dota', 304, -566], ['kfc', 300, -618], ['esnawy', 489, -351], ['fathallah', -17.5, 1565]]) {
            const d = window.__nearestDestination(x, z, 120);
            out.naming[k] = d ? {name: d.name, label: window.__destLabel(d)} : null;
          }
          return out;
        }""")
        print("DESTINATIONS:", json.dumps(data, ensure_ascii=False))
        # (lmSign is a top-level function in the classic script scope — not
        # exposed on window; the source check above + screenshots below are
        # the proof it runs.)
        assert data["n"] == 23, data["n"]
        assert data["dedosya"] and data["dedosya"]["name"] == "ديدوسيا" and data["dedosya"]["verified"] is True
        assert not data["hasDidousia"], "old id 'didousia' still present"
        assert data["naming"]["dedosya"]["name"] == "ديدوسيا", data["naming"]
        assert data["naming"]["dedosya"]["label"] == "ديدوسيا", data["naming"]
        assert data["naming"]["alban"]["name"] == "ألبان مشعل"
        assert data["naming"]["csquare"]["name"] == "C Square"
        assert data["naming"]["dota"]["name"] == "Dota"
        assert data["naming"]["kfc"]["name"] == "كنتاكي"
        assert data["naming"]["esnawy"]["name"] == "مطعم الاسناوي"
        assert data["naming"]["fathallah"]["name"] == "سوبر ماركت فتح الله"

        # ---- 2. day mode + sign screenshots ----
        pg.evaluate("() => { document.getElementById('gear').click(); }")
        t0 = time.time()
        while time.time() - t0 < 10:
            if pg.evaluate("() => !document.getElementById('settings').classList.contains('hidden')"):
                break
            pg.wait_for_timeout(300)
        try:
            pg.select_option("#s-tod", "day", timeout=15000)
        except Exception:
            pg.evaluate("""() => { const s = document.getElementById('s-tod');
              s.value = 'day'; s.dispatchEvent(new Event('input', {bubbles: true})); }""")
        pg.wait_for_timeout(400)
        assert pg.evaluate("() => window.__SET.tod") == "day", "tod did not switch to day"
        pg.evaluate("() => { document.getElementById('s-close').click(); }")
        pg.wait_for_timeout(400)
        pg.evaluate("() => { window.__SET.mode = 'free'; window.__SET.assist = false; window.__start(); }")
        pg.wait_for_timeout(1500)
        pg.evaluate("""() => {
          window.__origRender = window.__renderer.render.bind(window.__renderer);
          window.__renderer.render = () => {};
        }""")
        pg.wait_for_timeout(300)
        for label, cam, look in SHOTS:
            pg.evaluate("""([cam, look]) => {
              const c = window.__camera;
              c.position.set(cam[0], cam[1], cam[2]);
              c.lookAt(look[0], look[1], look[2]);
              c.updateProjectionMatrix();
              const sky = window.__scene.children.find(o => o.material && o.material.isShaderMaterial);
              if (sky) sky.position.set(cam[0], 0, cam[2]);
              window.__origRender(window.__scene, c);
            }""", [list(cam), list(look)])
            pg.wait_for_timeout(200)
            pg.screenshot(path=f"playtest/sign-{label}.png")
            print("SHOT sign-%s.png" % label)
        pg.evaluate("() => { window.__renderer.render = window.__origRender; }")
        pg.wait_for_timeout(800)

        # ---- 3. live fares biased to Dedosya ----
        def snap():
            return pg.evaluate("""() => ({
              state: window.__game.state,
              destName: window.__game.destName,
              waiting: (window.__game.waiting || []).map(w => ({x: w.x, z: w.z})),
              tx: window.__game.tx, tz: window.__game.tz})""")

        def wait_state(want, secs):
            t0 = time.time()
            while time.time() - t0 < secs:
                s = snap()
                if s["state"] == want:
                    return s
                pg.wait_for_timeout(200)
            return snap()

        def wait_states(wants, secs):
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

        pg.evaluate("() => { window.__renderer.render = () => {}; }")
        pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
        s = wait_state("pickup", 10)
        assert s["state"] == "pickup", f"fare mode did not start: {s}"
        dests_seen, hit, fares_done = [], None, 0
        while fares_done < 20 and not hit:
            s = snap()
            if s["state"] == "over":
                pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
                s = wait_state("pickup", 10)
                if s["state"] != "pickup":
                    print("FARE LOOP: restart failed:", s["state"]); break
            if s["state"] != "pickup":
                print("FARE LOOP: unexpected state at loop top:", s["state"]); break
            # waiting passenger 200-400 m from the Dedosya pin: the dropoff
            # annulus (150-430 m from the pickup) then overlaps the complex,
            # so the fare may name it. (Picking the NEAREST passenger fails:
            # standing ~50 m from the pin puts every dropoff 150+ m away,
            # outside the 120 m naming radius — 15/15 street names.)
            in_band = [w for w in s["waiting"]
                       if 200 <= math.hypot(w["x"] - DEDOSYA[0], w["z"] - DEDOSYA[1]) <= 400]
            if in_band:
                tgt = min(in_band, key=lambda w: math.hypot(w["x"] - DEDOSYA[0], w["z"] - DEDOSYA[1]))
            else:
                tgt = min(s["waiting"], key=lambda w: math.hypot(w["x"] - DEDOSYA[0], w["z"] - DEDOSYA[1]))
            face_and_place(tgt["x"], tgt["z"], 4)
            s = wait_state("dropoff", 12)
            if s["state"] != "dropoff":
                print(f"FARE {fares_done + 1}: pickup failed (state={s['state']})")
                break
            dests_seen.append(s["destName"])
            print(f"FARE {fares_done + 1}: dest={s['destName']!r}")
            if s["destName"] == "ديدوسيا":
                hit = s["destName"]
                pg.evaluate("() => { window.__renderer.render = window.__origRender; }")
                pg.wait_for_timeout(1200)
                pg.screenshot(path="playtest/sign-fare-dedosya.png")
                print("SHOT sign-fare-dedosya.png (live fare to Dedosya)")
                pg.evaluate("() => { window.__renderer.render = () => {}; }")
            face_and_place(s["tx"], s["tz"], 4)
            s = wait_states(("done", "pickup", "over"), 12)
            if s["state"] not in ("done", "pickup", "over"):
                print(f"FARE {fares_done + 1}: dropoff did not finish (state={s['state']})")
                break
            fares_done += 1
            if s["state"] == "done":
                s = wait_states(("pickup", "over"), 12)
        print("LIVE FARES:", fares_done, "dests seen:", json.dumps(dests_seen, ensure_ascii=False),
              "DEDOSYA HIT:", hit)
        pg.evaluate("() => { window.__renderer.render = window.__origRender; }")

        # ---- 4. all 5 modes start ----
        for mode, want in [("free", "free"), ("chase", "chase"), ("rush", "pickup"), ("tour", "tour")]:
            pg.evaluate(f"() => {{ window.__SET.mode = '{mode}'; window.__start(); }}")
            s = wait_state(want, 10)
            print(f"MODE {mode}: state={s['state']}")
            assert s["state"] == want, f"mode {mode} did not start: {s}"

        # ---- 5. full 20-stop tour by teleport (renamed ids must resolve) ----
        pg.evaluate("() => { window.__SET.mode = 'tour'; window.__start(); }")
        pg.wait_for_timeout(1200)

        def tour_state():
            return pg.evaluate("""() => {
              const t = window.__tour();
              const s = t ? t.order[t.idx] : null;
              return {state: window.__game.state, idx: t ? t.idx : -1, total: t ? t.order.length : 0,
                      stopId: s ? s.id : null, stopName: s ? s.name : null,
                      tx: window.__game.tx, tz: window.__game.tz};
            }""")

        st0 = tour_state()
        ids = pg.evaluate("() => window.__tour().order.map(s => s.id)")
        print("TOUR IDS:", ids)
        assert "alban-dedosya" in ids, "renamed tour stop 'alban-dedosya' missing"
        assert "didousia" not in ids and "alban-didousia" not in ids, "old tour ids still present"
        assert len(ids) == 20, len(ids)
        seen, t0 = [], time.time()
        for step in range(25):
            st = tour_state()
            if st["state"] == "over":
                print(f"TOUR DONE after {step} teleports: idx={st['idx']}/{st['total']}")
                break
            assert st["stopId"], f"no current stop at step {step}: {st}"
            assert st["stopId"] not in seen, f"stop {st['stopId']} visited twice"
            seen.append(st["stopId"])
            pg.evaluate(f"() => {{ window.__player.x = {st['tx']}; window.__player.z = {st['tz']}; }}")
            ok = False
            for _ in range(20):
                pg.wait_for_timeout(150)
                if tour_state()["idx"] != st["idx"]:
                    ok = True
                    break
            assert ok, f"stop {st['stopId']} did not check off after teleport"
        st = tour_state()
        assert st["state"] == "over" and st["idx"] == 20, st
        print(f"TOUR 20/20 COMPLETED in {time.time() - t0:.1f}s")

        # ---- errors ----
        bad = [f for f in failed_req if not is_noise(f[0]) and not is_aborted_music(f[0], f[1])]
        print("PAGE ERRORS:", errors if errors else "none")
        print("FAILED REQUESTS:", bad if bad else "none")
        assert not errors, f"page errors: {errors}"
        assert not bad, f"failed requests: {bad}"
        print("RESULT: sign names + Dedosya rename OK; live Dedosya fare hit:", hit,
              ("(no Dedosya fare in %d tries — naming proven at real points above)" % fares_done) if not hit else "")


if __name__ == "__main__":
    main()
