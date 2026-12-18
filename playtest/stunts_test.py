"""Crazy Taxi stunts round (2026-12-18) — headless verification (Playwright, SwiftShader).
Ahmed asked for: (1) more waiting passengers, (2) a 5-trip shift instead of 3,
(3) a JUMP, and (4) jump + drift paying extra while carrying a passenger,
Crazy Taxi style. His correction the same morning: TWO SEPARATE buttons —
one for jump, one for drift (hold, handbrake-style) — NOT automatic drift
detection and NOT both together.

What changed: WAITING_N 3 -> 5 (+2 waiting markers); SHIFT_FARES 3 -> 5
(the timer is per-fare, so no timer scaling is needed — every fare still
gets its own full timer); jump (J key / نط button, single jump, ~0.9 m,
lands first, hops over traffic); drift (Shift key / دريفت button, HOLD —
rear loses grip, tail slides, releasing ends it); stunt bonus +5 ج per jump
and +5 ج per 0.5 s of sustained drift, only while a passenger is aboard,
capped at +30 ج per trip, shown live as a toast and in the drop-off payout
breakdown ("+ حركات N"). Space stays the horn (there is no handbrake in
the game). Garage prices unchanged.

Checks: source constants; 5 waiting passengers >= 150 m apart + HUD "5 ركاب"
+ fares chip "0/5"; jump on keyboard (J) and on the mobile نط button
(model lifts, lands, no double jump); drift on Shift and on the mobile
دريفت button (slide builds, stunt accrues, releases end it); payout
comparison — a plain fare vs a stunt fare (breakdown arithmetic, حركات in
the toast); a full 5-fare shift completing with overfares = 5; all 5 modes
start. Zero unexpected page errors.
Usage: /tmp/pw-venv/bin/python playtest/stunts_test.py [port]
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


def parse_breakdown(toast):
    """(أجرة 14 + بقشيش 6 + قيادة نظيفة 2 + حركات 10) -> dict or None."""
    m = re.search(r"أجرة (\d+) \+ بقشيش (\d+)(?: \+ قيادة نظيفة (\d+))?(?: \+ حركات (\d+))?", toast)
    if not m:
        return None
    return {"base": int(m.group(1)), "tip": int(m.group(2)),
            "clean": int(m.group(3) or 0), "stunt": int(m.group(4) or 0),
            "total": int(re.search(r"\+(\d+) ج", toast).group(1))}


def main():
    # ---- 0. source checks ----
    src = open("game3.js", encoding="utf-8").read()
    assert re.search(r"const SHIFT_FARES = 5;", src), "SHIFT_FARES is not 5"
    assert re.search(r"const WAITING_N = 5,", src), "WAITING_N is not 5"
    assert src.count("makeMarker(0x7ee0a8)") >= 5, "fewer than 5 waiting markers"
    for name in ("function doJump(", "function awardStunt(", "function setDrift(",
                 "JUMP_V = 4.2", "STUNT_CAP = 30", "STUNT_DRIFT_TICK = 0.5"):
        assert name in src, f"missing: {name}"
    assert "ShiftLeft" in src and "KeyJ" in src, "jump/drift keys missing"
    assert "driftbtn" in src and "jumpbtn" in src, "stunt buttons missing"
    assert "3 fares" not in src or "5 fares" in src, "stale 3-fare comment"
    print("SOURCE OK: SHIFT_FARES=5, WAITING_N=5, 5 markers, jump/drift wired")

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
        # Rendering under SwiftShader is extremely slow; stub it for the logic
        # checks (the frame loop still runs updatePlayer/updateFare/updateHUD)
        # and restore it only around screenshots.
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
              fares: window.__game.fares, stunt: window.__game.stunt || 0,
              destName: window.__game.destName,
              waiting: (window.__game.waiting || []).map(w => ({x: w.x, z: w.z})),
              tx: window.__game.tx, tz: window.__game.tz,
              jumpY: window.__player.jumpY || 0, jumpV: window.__player.jumpV || 0,
              slide: window.__player.slide || 0, speed: window.__player.speed,
              task: document.getElementById('taskline').textContent,
              faresChip: document.getElementById('fares').textContent,
              toast: document.getElementById('toast').textContent})""")

        def wait_state(want, secs=10):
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

        def window_px():
            return pg.evaluate("() => window.__player.x")

        def window_pz():
            return pg.evaluate("() => window.__player.z")

        # ---- 1. five waiting passengers ----
        pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
        s = wait_state("pickup", 10)
        assert s["state"] == "pickup", f"fare mode did not start: {s}"
        assert len(s["waiting"]) == 5, f"waiting pool is {len(s['waiting'])}, not 5"
        seps = [math.hypot(a["x"] - b["x"], a["z"] - b["z"])
                for i, a in enumerate(s["waiting"]) for b in s["waiting"][i + 1:]]
        # HUD chip updates on the frame loop, which is slow under SwiftShader —
        # poll until it shows the shift progress instead of asserting at once.
        t0 = time.time()
        while time.time() - t0 < 8:
            s = snap()
            if s["faresChip"] == "0/5":
                break
            pg.wait_for_timeout(200)
        print(f"WAITING: n=5 min_sep={min(seps):.0f} m task={s['task']!r} chip={s['faresChip']!r}")
        assert min(seps) >= 150, f"waiting passengers too close: min {min(seps):.0f} m"
        assert "5 ركاب" in s["task"], f"HUD does not say 5 waiting: {s['task']!r}"
        assert s["faresChip"] == "0/5", f"fares chip is {s['faresChip']!r}, not '0/5'"
        render_on()
        pg.wait_for_timeout(1500)
        pg.screenshot(path="playtest/stunts-waiting5.png")
        print("SHOT stunts-waiting5.png (5 waiting passengers + HUD)")
        render_off()

        # ---- 2. jump on keyboard (free mode) ----
        pg.evaluate("() => { window.__SET.mode = 'free'; window.__start(); }")
        s = wait_state("free", 10)
        assert s["state"] == "free", s["state"]
        pg.evaluate("() => { window.__player.speed = 10; }")
        pg.keyboard.press("j")
        peak, landed, v_after_2nd = 0, False, None
        t0 = time.time()
        while time.time() - t0 < 1.6:
            s = snap()
            peak = max(peak, s["jumpY"])
            if time.time() - t0 > 0.25 and v_after_2nd is None:
                pg.keyboard.press("j")  # second press mid-air: must NOT re-jump
                v_after_2nd = snap()["jumpV"]
            if s["jumpY"] == 0 and time.time() - t0 > 0.9:
                landed = True
                break
            pg.wait_for_timeout(50)
        print(f"JUMP keyboard: peak={peak:.2f} m landed={landed} jumpV_after_2nd_press={v_after_2nd}")
        assert peak > 0.5, f"jump too low: peak {peak}"
        assert landed, "tuk-tuk did not land"
        assert v_after_2nd is not None and v_after_2nd < 4.0, \
            f"double jump! jumpV reset to {v_after_2nd}"
        # mid-air screenshot: jump again with rendering on, catch it ~0.35 s in
        render_on()
        pg.keyboard.press("j")
        pg.wait_for_timeout(350)
        pg.screenshot(path="playtest/stunts-jump.png")
        print("SHOT stunts-jump.png (mid-air)")
        render_off()
        pg.wait_for_timeout(900)

        # ---- 3. jump + drift on the mobile buttons ----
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
        boxes = mp.evaluate("""() => {
          const r = id => { const el = document.getElementById(id); if (!el) return null;
            const b = el.getBoundingClientRect();
            return {x: b.x, y: b.y, w: b.width, h: b.height,
                    cx: b.x + b.width / 2, cy: b.y + b.height / 2,
                    visible: getComputedStyle(el).display !== 'none'}; };
          return {jump: r('jumpbtn'), drift: r('driftbtn'), horn: r('horn'),
                  gas: (() => { const b = document.querySelector('.pbtn.gas').getBoundingClientRect();
                    return {x: b.x, y: b.y, w: b.width, h: b.height}; })()}; }""")
        print("MOBILE BUTTONS:", json.dumps(boxes, ensure_ascii=False))
        assert boxes["jump"] and boxes["drift"], "stunt buttons missing on mobile"
        assert boxes["jump"]["visible"] and boxes["drift"]["visible"], "stunt buttons hidden"
        # no overlap between jump/drift buttons, and neither covers the gas pad
        def overlaps(a, b):
            return not (a["x"] + a["w"] <= b["x"] or b["x"] + b["w"] <= a["x"] or
                        a["y"] + a["h"] <= b["y"] or b["y"] + b["h"] <= a["y"])
        assert not overlaps(boxes["jump"], boxes["drift"]), "jump/drift buttons overlap"
        gas = boxes["gas"]
        assert not overlaps(boxes["jump"], gas) and not overlaps(boxes["drift"], gas), \
            "stunt button overlaps the gas pedal"
        mp.evaluate("() => { window.__SET.mode = 'free'; window.__start(); }")
        mp.wait_for_timeout(1200)
        mp.touchscreen.tap(boxes["jump"]["cx"], boxes["jump"]["cy"])
        mp.wait_for_timeout(300)
        jy = mp.evaluate("() => window.__player.jumpY || 0")
        print(f"MOBILE jump button tap: jumpY={jy:.2f} m")
        assert jy > 0.3, f"mobile jump button did not jump: jumpY={jy}"
        mp.wait_for_timeout(1000)
        # drift button hold: pointerdown, steer + gas, sample slide + class
        mp.evaluate("() => { window.__player.speed = 10; }")
        mp.dispatch_event("#driftbtn", "pointerdown")
        mp.keyboard.down("ArrowLeft")
        mp.keyboard.down("ArrowUp")
        slides, drift_on = [], None
        t0 = time.time()
        while time.time() - t0 < 1.2:
            slides.append(abs(mp.evaluate("() => window.__player.slide || 0")))
            pg.wait_for_timeout(100)
        drift_on = mp.evaluate("() => document.getElementById('driftbtn').classList.contains('on')")
        mp.dispatch_event("#driftbtn", "pointerup")
        mp.keyboard.up("ArrowLeft")
        mp.keyboard.up("ArrowUp")
        print(f"MOBILE drift button hold: max|slide|={max(slides):.2f} m/s on-class={drift_on}")
        assert max(slides) > 0.5, f"mobile drift did not slide: {max(slides)}"
        assert drift_on, "drift button did not light up while held"
        mp.wait_for_timeout(600)
        slide_after = abs(mp.evaluate("() => window.__player.slide || 0"))
        assert slide_after < 0.5, f"slide did not decay after release: {slide_after}"
        mp.evaluate("() => { window.__renderer.render = window.__origRender; }")
        mp.wait_for_timeout(1500)
        mp.screenshot(path="playtest/stunts-mobile.png")
        print("SHOT stunts-mobile.png (mobile stunt buttons)")
        mp.close()

        # ---- 4. drift on keyboard during a fare (stunt accrues) ----
        pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
        s = wait_state("pickup", 10)
        assert s["state"] == "pickup", s["state"]
        tgt = s["waiting"][0]
        face_and_place(tgt["x"], tgt["z"], 4)
        s = wait_state("dropoff", 12)
        assert s["state"] == "dropoff", f"pickup failed: {s['state']}"
        pg.evaluate("() => { window.__player.speed = 10; }")
        pg.keyboard.down("ArrowUp")
        pg.keyboard.down("Shift")
        pg.keyboard.down("ArrowLeft")
        slides, stunts = [], []
        t0 = time.time()
        while time.time() - t0 < 1.6:
            s = snap()
            slides.append(abs(s["slide"]))
            stunts.append(s["stunt"])
            pg.wait_for_timeout(100)
        pg.keyboard.up("ArrowLeft")
        pg.keyboard.up("Shift")
        pg.keyboard.up("ArrowUp")
        print(f"DRIFT keyboard: max|slide|={max(slides):.2f} m/s stunt={max(stunts)} ج")
        assert max(slides) > 0.5, f"keyboard drift did not slide: {max(slides)}"
        assert max(stunts) >= 5, f"drift paid nothing: stunt={max(stunts)}"
        # finish this fare by teleport (stunt fare is fare 1 of the shift);
        # rendering back on first so the payout screenshot catches the toast.
        render_on()
        s = snap()
        face_and_place(s["tx"], s["tz"], 4)
        s = wait_states(("done", "pickup", "over"), 12)
        assert s["state"] in ("done", "pickup", "over"), s["state"]
        bd_stunt = parse_breakdown(s["toast"])
        print("STUNT FARE payout:", bd_stunt, "toast:", s["toast"])
        assert bd_stunt and bd_stunt["stunt"] > 0, f"no stunt in payout: {s['toast']!r}"
        assert bd_stunt["total"] == bd_stunt["base"] + bd_stunt["tip"] + bd_stunt["clean"] + bd_stunt["stunt"], \
            f"payout arithmetic wrong: {bd_stunt}"
        assert "حركات" in s["toast"], "payout does not mention حركات"
        pg.screenshot(path="playtest/stunts-payout.png")
        print("SHOT stunts-payout.png (drop-off payout with stunt bonus)")
        render_off()
        fares_done = 1

        # ---- 5. a plain fare for comparison (no stunts) ----
        s = wait_states(("pickup", "over"), 12)
        assert s["state"] == "pickup", f"expected pickup for fare 2, got {s['state']}"
        tgt = s["waiting"][0]
        face_and_place(tgt["x"], tgt["z"], 4)
        s = wait_state("dropoff", 12)
        assert s["state"] == "dropoff", s["state"]
        face_and_place(s["tx"], s["tz"], 4)
        s = wait_states(("done", "pickup", "over"), 12)
        bd_plain = parse_breakdown(s["toast"])
        print("PLAIN FARE payout:", bd_plain, "toast:", s["toast"])
        assert bd_plain and bd_plain["stunt"] == 0, f"plain fare paid stunt: {bd_plain}"
        assert "حركات" not in s["toast"], "plain fare mentions حركات"
        fares_done = 2

        # ---- 6. finish the 5-fare shift ----
        while fares_done < 5:
            s = wait_states(("pickup", "over"), 12)
            if s["state"] == "over":
                break
            assert s["state"] == "pickup", f"expected pickup, got {s['state']}"
            tgt = s["waiting"][0]
            face_and_place(tgt["x"], tgt["z"], 4)
            s = wait_state("dropoff", 12)
            assert s["state"] == "dropoff", f"pickup failed on fare {fares_done + 1}: {s['state']}"
            face_and_place(s["tx"], s["tz"], 4)
            s = wait_states(("done", "pickup", "over"), 12)
            assert s["state"] in ("done", "pickup", "over"), s["state"]
            fares_done += 1
            if s["state"] == "done":
                s = wait_states(("pickup", "over"), 12)
        s = snap()
        over = pg.evaluate("""() => ({
          overVisible: !document.getElementById('over').classList.contains('hidden'),
          overFares: document.getElementById('overfares').textContent,
          overMoney: document.getElementById('overmoney').textContent,
          title: document.getElementById('overtitle').textContent})""")
        print(f"SHIFT: fares_done={fares_done} state={s['state']} over={over}")
        assert s["state"] == "over", f"shift did not end: {s['state']}"
        assert over["overVisible"] and over["overFares"] == "5", f"over overlay wrong: {over}"
        assert int(over["overMoney"]) == s["money"] and s["money"] > 0, "shift money wrong"

        # ---- 7. all 5 modes start ----
        for mode, want in [("fare", "pickup"), ("free", "free"), ("chase", "chase"),
                           ("rush", "pickup"), ("tour", "tour")]:
            pg.evaluate(f"() => {{ window.__SET.mode = '{mode}'; window.__start(); }}")
            s = wait_state(want, 10)
            print(f"MODE {mode}: state={s['state']}")
            assert s["state"] == want, f"mode {mode} did not start: {s}"

        # ---- errors ----
        bad = [f for f in failed_req if not is_noise(f[0]) and not is_aborted_music(f[0], f[1])]
        print("PAGE ERRORS:", errors if errors else "none")
        print("FAILED REQUESTS:", bad if bad else "none")
        assert not errors, f"page errors: {errors}"
        assert not bad, f"failed requests: {bad}"
        print("RESULT: stunts round OK — 5 waiting, 5-fare shift, jump + hold-to-drift, "
              f"stunt fare paid {bd_stunt['stunt']} ج vs plain fare 0 ج")


if __name__ == "__main__":
    main()
