"""One-off: a close-up of a waiting passenger (new people model) on the
sidewalk, camera at eye level 4 m away. The player stays at spawn so no
pickup triggers. Usage: /tmp/pw-venv/bin/python playtest/retake_people.py [port]
"""
import sys
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8321"
URL = f"http://127.0.0.1:{PORT}/#dev"
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"

with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=CHROME, headless=True,
        args=["--no-sandbox", "--disable-gpu", "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until="domcontentloaded")
    pg.wait_for_function("typeof window.__nearestRoad === 'function'", timeout=90000)
    pg.wait_for_timeout(2000)
    pg.evaluate("""() => {
      window.__origRender = window.__renderer.render.bind(window.__renderer);
      window.__renderer.render = () => {};
    }""")
    pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
    pg.wait_for_timeout(2500)
    # find a waiting passenger AND a nearby walking ped; frame the passenger
    # from the road side at eye level.
    pg.evaluate("""() => {
      const n = window.__nearestWaiting();
      const w = n.w;
      // road direction at the passenger: use the nearest road segment
      const nr = window.__nearestRoad(w.x, w.z);
      const dx = nr.seg.x2 - nr.seg.x1, dz = nr.seg.z2 - nr.seg.z1;
      const L = Math.hypot(dx, dz) || 1;
      // side vector toward the road centre
      const sx = -dz / L, sz = dx / L;
      const toRoad = (nr.cx - w.x) * sx + (nr.cz - w.z) * sz > 0 ? 1 : -1;
      window.__camera.position.set(
        w.x + sx * toRoad * 4.5, 1.8, w.z + sz * toRoad * 4.5);
      window.__camera.lookAt(w.x, 1.0, w.z);
      window.__origRender(window.__scene, window.__camera);
      window.__renderer.render = () => {};
    }""")
    pg.wait_for_timeout(120)
    pg.screenshot(path="playtest/models-people.png")
    print("SHOT playtest/models-people.png")
    b.close()
print("ERRORS:", errs if errs else "none")
print("RESULT: people close-up OK")
