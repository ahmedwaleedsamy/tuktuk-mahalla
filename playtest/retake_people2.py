"""One-off: close-up of a WALKING pedestrian (new people model) at eye level.
Waiting passengers are markers only (by design — no person stands at the
ring); the walking peds are the visible people. Usage: same as retake_people.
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
    # pick a walking ped near the player spawn and frame them from the road
    pg.evaluate("""() => {
      const px = window.__player.x, pz = window.__player.z;
      let best = null, bd = 1e9;
      for (const q of window.__peds) {
        const d = Math.hypot(q.x - px, q.z - pz);
        if (d < bd && d > 5) { bd = d; best = q; }
      }
      const nr = window.__nearestRoad(best.x, best.z);
      const dx = nr.seg.x2 - nr.seg.x1, dz = nr.seg.z2 - nr.seg.z1;
      const L = Math.hypot(dx, dz) || 1;
      const sx = -dz / L, sz = dx / L;
      const toRoad = (nr.cx - best.x) * sx + (nr.cz - best.z) * sz > 0 ? 1 : -1;
      window.__camera.position.set(
        best.x + sx * toRoad * 4.5, 1.8, best.z + sz * toRoad * 4.5);
      window.__camera.lookAt(best.x, 1.0, best.z);
      window.__origRender(window.__scene, window.__camera);
      window.__renderer.render = () => {};
    }""")
    pg.wait_for_timeout(120)
    pg.screenshot(path="playtest/models-people.png")
    print("SHOT playtest/models-people.png")
    b.close()
print("ERRORS:", errs if errs else "none")
print("RESULT: walking-ped close-up OK")
