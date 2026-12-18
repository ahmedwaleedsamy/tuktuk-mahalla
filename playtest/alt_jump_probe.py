"""Probe: Left Alt jumps, J still jumps (Ahmed's 2026-12-18 key change)."""
import sys, time
sys.path.insert(0, ".")
from playwright.sync_api import sync_playwright

PORT = "8321"
URL = f"http://127.0.0.1:{PORT}/#dev"
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"

def peak_jump(pg, key, label):
    pg.keyboard.press(key)
    peak = 0.0
    t0 = time.time()
    while time.time() - t0 < 1.2:
        jy = pg.evaluate("() => window.__player.jumpY || 0")
        peak = max(peak, jy)
        if jy == 0 and time.time() - t0 > 0.9:
            break
        pg.wait_for_timeout(50)
    print(f"{label}: peak jumpY={peak:.2f} m")
    assert peak > 0.5, f"{label} did not jump (peak {peak})"
    # wait for landing before the next press
    t0 = time.time()
    while time.time() - t0 < 2:
        if pg.evaluate("() => window.__player.jumpY || 0") == 0:
            break
        pg.wait_for_timeout(50)

def main():
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True,
            args=["--no-sandbox", "--disable-gpu", "--use-angle=swiftshader",
                  "--enable-unsafe-swiftshader"])
        pg = b.new_page(viewport={"width": 1280, "height": 800})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL, wait_until="domcontentloaded")
        pg.wait_for_function("typeof window.__nearestRoad === 'function'", timeout=90000)
        pg.wait_for_timeout(2000)
        pg.evaluate("() => { window.__origRender = window.__renderer.render.bind(window.__renderer); window.__renderer.render = () => {}; }")
        # Start the game properly (like stunts_test.py): #dev alone leaves
        # `running` false, and doJump() gates on it.
        pg.evaluate("() => { window.__SET.mode = 'free'; window.__start(); }")
        pg.wait_for_function("() => window.__game.state === 'free'", timeout=10000)
        pg.evaluate("() => { window.__player.speed = 10; }")
        st = pg.evaluate("() => window.__game.state")
        print("state:", st)
        peak_jump(pg, "AltLeft", "Left Alt")
        peak_jump(pg, "j", "J key")
        b.close()
    assert not errors, f"page errors: {errors}"
    print("ALT-JUMP PROBE: PASS — Left Alt jumps, J still jumps, zero page errors")

if __name__ == "__main__":
    main()
