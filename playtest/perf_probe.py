"""Perf probe — frame time + draw calls + triangles, desktop vs mobile.
Runs BEFORE and AFTER the models integration so the cost is a measured
before/after, not a guess. Rendering stays ON (SwiftShader software
rendering, so absolute fps is NOT a real device — only the before/after
delta and the exact draw-call/triangle counts are meaningful).
Usage: /tmp/pw-venv/bin/python playtest/perf_probe.py [port] [label]
"""
import json, statistics, sys, time
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8321"
LABEL = sys.argv[2] if len(sys.argv) > 2 else "run"
URL = f"http://127.0.0.1:{PORT}/#dev"
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"
KNOWN_NOISE = ("fonts.g", "ERR_TUNNEL_CONNECTION_FAILED", "gstatic.com")


def probe(pg, name, seconds=15):
    pg.evaluate("""() => {
      window.__perf = { deltas: [], last: 0 };
      const tick = (t) => {
        if (window.__perf.last) window.__perf.deltas.push(t - window.__perf.last);
        window.__perf.last = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""")
    pg.evaluate("() => { window.__SET.mode = 'fare'; window.__start(); }")
    pg.wait_for_timeout(1500)
    pg.keyboard.down("ArrowUp")
    pg.wait_for_timeout(seconds * 1000)
    pg.keyboard.up("ArrowUp")
    r = pg.evaluate("""() => {
      const d = window.__perf.deltas.slice();
      d.sort((a, b) => a - b);
      const info = window.__renderer.info.render;
      return {
        frames: d.length,
        avgMs: d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0,
        p95Ms: d.length ? d[Math.floor(d.length * 0.95)] : 0,
        fps: window.__fps ? window.__fps() : 0,
        calls: info.calls, triangles: info.triangles,
        state: window.__game.state
      };
    }""")
    r["label"] = LABEL
    r["viewport"] = name
    print(json.dumps(r))
    return r


def main():
    errors = []
    results = []
    with sync_playwright() as p:
        b = p.chromium.launch(
            executable_path=CHROME, headless=True,
            args=["--no-sandbox", "--disable-gpu", "--use-angle=swiftshader",
                  "--enable-unsafe-swiftshader"])
        pg = b.new_page(viewport={"width": 1280, "height": 800})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append("console." + m.type + ": " + m.text)
              if m.type == "error" and not any(k in m.text for k in KNOWN_NOISE) else None)
        pg.goto(URL, wait_until="domcontentloaded")
        pg.wait_for_function("typeof window.__nearestRoad === 'function'", timeout=90000)
        pg.wait_for_timeout(2000)
        results.append(probe(pg, "desktop-1280x800"))
        pg2 = b.new_page(viewport={"width": 390, "height": 844})
        pg2.on("pageerror", lambda e: errors.append("mobile: " + str(e)))
        pg2.on("console", lambda m: errors.append("mobile console." + m.type + ": " + m.text)
              if m.type == "error" and not any(k in m.text for k in KNOWN_NOISE) else None)
        pg2.goto(URL, wait_until="domcontentloaded")
        pg2.wait_for_function("typeof window.__nearestRoad === 'function'", timeout=90000)
        pg2.wait_for_timeout(2000)
        results.append(probe(pg2, "mobile-390x844"))
        b.close()
    print("ERRORS:", errors if errors else "none")
    with open(f"/tmp/perf-{LABEL}.json", "w") as f:
        json.dump(results, f, indent=1)


if __name__ == "__main__":
    main()
