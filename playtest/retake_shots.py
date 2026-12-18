"""Retake the two weak screenshots from models_test.py with better framing:
- models-street.png: 5 m from the nearest waiting passenger (person big in
  frame) with road traffic behind them.
- models-police.png: camera 8 m behind the police car itself, on the road,
  so the car cannot hide behind a building.
- models-traffic.png: chase view with moving traffic ahead.
Atomic camera+render in one evaluate (see models_test.py manual_shot).
Usage: /tmp/pw-venv/bin/python playtest/retake_shots.py [port]
"""
import sys, time
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8321"
URL = f"http://127.0.0.1:{PORT}/#dev"
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"


def main():
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(
            executable_path=CHROME, headless=True,
            args=["--no-sandbox", "--disable-gpu", "--use-angle=swiftshader",
                  "--enable-unsafe-swiftshader"])
        pg = b.new_page(viewport={"width": 1280, "height": 800})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL, wait_until="domcontentloaded")
        pg.wait_for_function("typeof window.__nearestRoad === 'function'", timeout=90000)
        pg.wait_for_timeout(2000)
        pg.evaluate("""() => {
          window.__origRender = window.__renderer.render.bind(window.__renderer);
          window.__renderer.render = () => {};
        }""")

        def shot(path, cam_js):
            body = cam_js.strip()
            assert body.startswith("() => {") and body.endswith("}")
            body = body[len("() => {"):-1]
            pg.evaluate("() => {" + body + """
              window.__origRender(window.__scene, window.__camera);
              window.__renderer.render = () => {};
            }""")
            pg.wait_for_timeout(120)
            pg.screenshot(path=path)
            print("SHOT", path)

        # ---- street: 5 m from the nearest waiting passenger ----
        pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
        pg.wait_for_timeout(2500)
        pg.evaluate("""() => {
          const n = window.__nearestWaiting();
          const px = window.__player.x, pz = window.__player.z;
          const dx = n.w.x - px, dz = n.w.z - pz, L = Math.hypot(dx, dz) || 1;
          window.__player.x = n.w.x - dx / L * 5;
          window.__player.z = n.w.z - dz / L * 5;
          window.__player.speed = 0;
          window.__player.ang = Math.atan2(n.w.x - window.__player.x, n.w.z - window.__player.z);
        }""")
        pg.evaluate("() => { window.__renderer.render = window.__origRender; }")
        pg.wait_for_timeout(1800)
        pg.screenshot(path="playtest/models-street.png")
        print("SHOT playtest/models-street.png (passenger close-up)")
        pg.evaluate("() => { window.__renderer.render = () => {}; }")

        # ---- traffic: chase view with moving cars ahead ----
        pg.evaluate("""() => {
          let best = null;
          for (let i = 0; i < 22; i++) {
            const c = window.__cars[i];
            if (c && c.x !== undefined) { best = c; break; }
          }
          const px = window.__player.x, pz = window.__player.z;
          window.__player.x = best.x - Math.sin(best.ang) * 12;
          window.__player.z = best.z - Math.cos(best.ang) * 12;
          window.__player.ang = best.ang;
          window.__player.speed = 0;
        }""")
        pg.evaluate("() => { window.__renderer.render = window.__origRender; }")
        pg.wait_for_timeout(1800)
        pg.screenshot(path="playtest/models-traffic.png")
        print("SHOT playtest/models-traffic.png (moving traffic ahead)")
        pg.evaluate("() => { window.__renderer.render = () => {}; }")

        # ---- police: camera on the road behind the police car ----
        pg.evaluate("() => { window.__SET.mode = 'chase'; window.__start(); }")
        pg.wait_for_timeout(3500)
        shot("playtest/models-police.png", """() => {
          const po = window.__police[0];
          const bx = -Math.sin(po.ang), bz = -Math.cos(po.ang);
          window.__camera.position.set(po.x + bx * 9, 3.2, po.z + bz * 9);
          window.__camera.lookAt(po.x, 1.0, po.z);
        }""")
        b.close()
    print("ERRORS:", errors if errors else "none")
    assert not errors, errors
    print("RESULT: retakes OK")


if __name__ == "__main__":
    main()
