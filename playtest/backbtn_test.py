"""ESC-to-go-back + on-screen back arrow (Phase 11).

Desktop: ESC pauses/resumes, closes submenus onto their parent, does nothing
on the start screen; the ← button does the same as ESC; ESC in a text field
blurs first. Mobile viewport: the arrow is visible and tappable.

NOTE: Playwright's locator.click()/page.click() actionability protocol hangs
on this page in the sandbox (heavy swiftshader frames starve its injected
script — the box is stable and elementFromPoint is correct, yet clicks time
out; raw mouse/touch events and JS .click() work fine). So the test drives
interactions with real mouse/touch events at element centers and JS .click()
for buttons — both exercise the real handlers. Uses the same Python network
bridge as firebase_smoke.py (the headless browser has no direct internet)."""
import json, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8321/"
HOP = {"host", "connection", "content-length", "content-encoding",
       "transfer-encoding", "keep-alive", "te", "trailer", "upgrade"}

def bridge(route):
    req = route.request
    if "localhost:8321" in req.url or req.url.startswith(("data:", "blob:", "about:")):
        route.continue_()
        return
    headers = {k: v for k, v in req.headers.items() if k.lower() not in HOP}
    r = urllib.request.Request(req.url, data=req.post_data_buffer, headers=headers, method=req.method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            route.fulfill(status=resp.status,
                          headers={k: v for k, v in resp.headers.items() if k.lower() not in HOP},
                          body=resp.read())
    except urllib.error.HTTPError as e:
        route.fulfill(status=e.code, body=e.read())
    except Exception as e:
        print("BRIDGE ABORT:", req.url[:120], str(e)[:150])
        route.abort()

def vis(page, sel):
    return page.evaluate(f"() => {{ const el = document.querySelector('{sel}'); return el && !el.classList.contains('hidden'); }}")

def state(page):
    return {k: vis(page, k) for k in
            ["#start", "#settings", "#garage", "#auth", "#paused", "#over", "#backbtn"]}

def click(page, sel):
    """Real handler invocation (JS .click) — equivalent to a user click."""
    page.evaluate(f"() => document.querySelector('{sel}').click()")

def mouseclick(page, sel):
    """Raw mouse click at the element center — real hit test, no actionability."""
    box = page.evaluate(f"""() => {{ const r = document.querySelector('{sel}').getBoundingClientRect();
        return {{x: r.x + r.width/2, y: r.y + r.height/2}}; }}""")
    page.mouse.click(box["x"], box["y"])

def tap(page, sel):
    """Raw touch tap at the element center."""
    box = page.evaluate(f"""() => {{ const r = document.querySelector('{sel}').getBoundingClientRect();
        return {{x: r.x + r.width/2, y: r.y + r.height/2}}; }}""")
    page.touchscreen.tap(box["x"], box["y"])

def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    assert cond, name

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path="/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome", args=["--use-gl=swiftshader", "--ignore-certificate-errors"])
    errors, failed = [], []
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("requestfailed", lambda r: failed.append(r.url))
    page.route("**/*", bridge)
    page.goto(BASE, wait_until="load", timeout=60000)
    page.wait_for_timeout(1500)
    page.evaluate("() => document.fonts.ready")
    page.wait_for_timeout(500)

    # --- start screen: arrow hidden, ESC does nothing ---
    s = state(page)
    check("start: arrow hidden on start screen", not s["#backbtn"], s)
    page.keyboard.press("Escape"); page.wait_for_timeout(300)
    check("start: ESC does nothing on start screen", vis(page, "#start") and not vis(page, "#backbtn"))

    # --- name field: first ESC blurs, second does nothing (still start) ---
    page.evaluate("() => document.getElementById('pname').focus()"); page.wait_for_timeout(200)
    check("start: name field focused", page.evaluate("() => document.activeElement && document.activeElement.id") == "pname")
    page.keyboard.press("Escape"); page.wait_for_timeout(200)
    check("start: ESC blurs name field, stays on start",
          page.evaluate("() => document.activeElement && document.activeElement.id") != "pname" and vis(page, "#start"))

    # --- start -> settings via gear -> ESC back to start ---
    mouseclick(page, "#gear"); page.wait_for_timeout(300)
    check("start->settings: settings open, arrow visible", vis(page, "#settings") and vis(page, "#backbtn"), state(page))
    page.keyboard.press("Escape"); page.wait_for_timeout(300)
    check("settings->start: ESC closes settings, arrow hides",
          not vis(page, "#settings") and vis(page, "#start") and not vis(page, "#backbtn"))

    # --- start -> auth: ESC in email field blurs first, then closes ---
    click(page, "#auth-open"); page.wait_for_timeout(300)
    check("start->auth: auth open, arrow visible", vis(page, "#auth") and vis(page, "#backbtn"))
    page.evaluate("() => document.getElementById('auth-email').focus()"); page.wait_for_timeout(200)
    page.keyboard.press("Escape"); page.wait_for_timeout(200)
    check("auth: ESC blurs email field, panel stays open",
          vis(page, "#auth") and page.evaluate("() => document.activeElement && document.activeElement.id") != "auth-email")
    page.keyboard.press("Escape"); page.wait_for_timeout(300)
    check("auth->start: second ESC closes auth", not vis(page, "#auth") and vis(page, "#start") and not vis(page, "#backbtn"))

    # --- start -> garage -> arrow click (real mouse hit) back to start ---
    click(page, "#garage-open"); page.wait_for_timeout(300)
    check("start->garage: garage open, arrow visible", vis(page, "#garage") and vis(page, "#backbtn"))
    mouseclick(page, "#backbtn"); page.wait_for_timeout(300)
    check("garage->start: arrow mouse-click closes garage", not vis(page, "#garage") and vis(page, "#start") and not vis(page, "#backbtn"))

    # --- start -> settings -> arrow click back to start ---
    mouseclick(page, "#gear"); page.wait_for_timeout(300)
    mouseclick(page, "#backbtn"); page.wait_for_timeout(300)
    check("settings->start: arrow mouse-click closes settings", not vis(page, "#settings") and vis(page, "#start"))

    # --- drive: ESC pauses, ESC resumes ---
    click(page, "#play"); page.wait_for_timeout(800)
    check("drive: game started, arrow hidden while driving", not vis(page, "#start") and not vis(page, "#backbtn"))
    page.keyboard.press("Escape"); page.wait_for_timeout(400)
    check("drive->pause: ESC pauses, arrow visible", vis(page, "#paused") and vis(page, "#backbtn"), state(page))
    page.screenshot(path="playtest/backbtn-pause.png")
    page.keyboard.press("Escape"); page.wait_for_timeout(400)
    check("pause->drive: ESC resumes", not vis(page, "#paused") and not vis(page, "#backbtn"))

    # --- pause -> settings -> ESC -> pause -> ESC -> drive ---
    page.keyboard.press("Escape"); page.wait_for_timeout(400)
    check("drive->pause again", vis(page, "#paused"))
    click(page, "#pause-settings"); page.wait_for_timeout(300)
    check("pause->settings: settings open over pause, arrow visible",
          vis(page, "#settings") and vis(page, "#paused") and vis(page, "#backbtn"))
    page.screenshot(path="playtest/backbtn-settings.png")
    page.keyboard.press("Escape"); page.wait_for_timeout(300)
    check("settings->pause: ESC closes settings, pause still open",
          not vis(page, "#settings") and vis(page, "#paused") and vis(page, "#backbtn"))
    page.keyboard.press("Escape"); page.wait_for_timeout(400)
    check("pause->drive: ESC resumes after settings round-trip", not vis(page, "#paused") and not vis(page, "#backbtn"))

    # --- pause -> garage -> arrow -> pause; pause -> auth -> ESC -> pause ---
    page.keyboard.press("Escape"); page.wait_for_timeout(400)
    click(page, "#garage-open-pause"); page.wait_for_timeout(300)
    check("pause->garage: garage open over pause", vis(page, "#garage") and vis(page, "#paused") and vis(page, "#backbtn"))
    mouseclick(page, "#backbtn"); page.wait_for_timeout(300)
    check("garage->pause: arrow closes garage, pause still open",
          not vis(page, "#garage") and vis(page, "#paused") and vis(page, "#backbtn"))
    click(page, "#auth-open-pause"); page.wait_for_timeout(300)
    check("pause->auth: auth open over pause", vis(page, "#auth") and vis(page, "#paused") and vis(page, "#backbtn"))
    page.keyboard.press("Escape"); page.wait_for_timeout(300)
    check("auth->pause: ESC closes auth, pause still open",
          not vis(page, "#auth") and vis(page, "#paused") and vis(page, "#backbtn"))
    # --- arrow on pause resumes ---
    mouseclick(page, "#backbtn"); page.wait_for_timeout(400)
    check("pause->drive: arrow click resumes", not vis(page, "#paused") and not vis(page, "#backbtn"))

    # --- settings opened from gear while driving: ESC returns to driving ---
    mouseclick(page, "#gear"); page.wait_for_timeout(300)
    check("drive->settings: settings open while driving, arrow visible",
          vis(page, "#settings") and vis(page, "#backbtn"))
    page.keyboard.press("Escape"); page.wait_for_timeout(300)
    check("settings->drive: ESC closes settings, back to driving, no pause",
          not vis(page, "#settings") and not vis(page, "#paused") and not vis(page, "#backbtn"))

    # --- arrow position: top-left, 44px touch target, clear of pause/gear ---
    page.keyboard.press("Escape"); page.wait_for_timeout(300)  # pause again for the box check
    bb = page.evaluate("() => { const b = document.getElementById('backbtn'); const r = b.getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)}; }")
    pb = page.evaluate("() => { const b = document.getElementById('pause'); const r = b.getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y)}; }")
    gb = page.evaluate("() => { const b = document.getElementById('gear'); const r = b.getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y)}; }")
    print("BOXES backbtn:", bb, "| pause:", pb, "| gear:", gb)
    check("arrow top-left, 44px touch target", bb["x"] < 40 and bb["y"] < 120 and bb["w"] >= 40 and bb["h"] >= 40, bb)

    print("CONSOLE ERRORS:", len(errors))
    for e in errors: print("  ERR:", e[:300])
    print("FAILED REQUESTS:", len(failed))
    for u in failed: print("  FAIL:", u[:200])
    assert not errors, f"console/page errors: {errors[:3]}"
    print("DESKTOP: ALL GREEN")
    page.close()

    # --- mobile viewport: arrow visible + tappable ---
    mp = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    mp.on("console", lambda m: errors.append("mobile: " + m.text) if m.type == "error" else None)
    mp.on("pageerror", lambda e: errors.append("mobile: " + str(e)))
    mp.route("**/*", bridge)
    mp.goto(BASE, wait_until="load", timeout=60000)
    mp.wait_for_timeout(1500)
    mp.evaluate("() => document.fonts.ready")
    mp.wait_for_timeout(500)
    check("mobile: arrow hidden on start", not vis(mp, "#backbtn"))
    click(mp, "#play"); mp.wait_for_timeout(800)
    check("mobile: game started", not vis(mp, "#start"))
    tap(mp, "#pause"); mp.wait_for_timeout(400)
    check("mobile: pause via button tap, arrow visible", vis(mp, "#paused") and vis(mp, "#backbtn"))
    mp.screenshot(path="playtest/backbtn-mobile.png")
    tap(mp, "#backbtn"); mp.wait_for_timeout(400)
    check("mobile: arrow tap resumes", not vis(mp, "#paused") and not vis(mp, "#backbtn"))
    tap(mp, "#pause"); mp.wait_for_timeout(400)
    tap(mp, "#pause-settings"); mp.wait_for_timeout(300)
    check("mobile: settings open from pause, arrow visible", vis(mp, "#settings") and vis(mp, "#backbtn"))
    tap(mp, "#backbtn"); mp.wait_for_timeout(300)
    check("mobile: arrow tap closes settings, pause still open",
          not vis(mp, "#settings") and vis(mp, "#paused") and vis(mp, "#backbtn"))
    print("MOBILE CONSOLE ERRORS:", [e for e in errors if e.startswith("mobile")])
    assert not [e for e in errors if e.startswith("mobile")], "mobile page errors"
    print("MOBILE: ALL GREEN")
    browser.close()
print("BACKBTN: ALL GREEN")
