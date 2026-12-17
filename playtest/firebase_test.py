"""Firebase wiring test — real config, local server, headless Chromium.

Sandbox limitation: the headless browser has NO direct internet
(ERR_TUNNEL_CONNECTION_FAILED for every HTTPS host — the sandbox egress
proxy requires pre-emptive auth Chromium will not send; curl works).
So this test bridges the browser's external requests through Python
urllib (which uses the sandbox proxy fine): the page runs the REAL game
code + the REAL Firebase SDK downloaded from gstatic, and every
external call (gstatic SDK, identitytoolkit, firestore.googleapis.com,
Google Fonts) is forwarded to the real service and the real response
returned to the browser. The Firebase project itself is exercised for
real: sign-up, Firestore write/read, session persistence.

Checks:
  1. Page loads with zero console errors / failed requests.
  2. Firebase SDK loads and initialises (status 'ready', configured True).
  3. Auth UI shows Google + email/password options, buttons enabled.
  4. Real email/password sign-up round-trip with a throwaway test account,
     then reload -> session persists, cloud doc pulled back (pulls >= 1).
Google popup sign-in is NOT testable headless (popup flow) — not claimed.
"""
import json, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8321/"
TS = int(time.time())
EMAIL = f"toktuk-test-{TS}@example.com"
PASSWORD = "Test123456!"

HOP = {"host", "connection", "content-length", "content-encoding",
       "transfer-encoding", "keep-alive", "te", "trailer", "upgrade"}

def bridge(route):
    req = route.request
    url = req.url
    if "localhost:8321" in url or url.startswith(("data:", "blob:", "about:")):
        route.continue_()
        return
    headers = {k: v for k, v in req.headers.items() if k.lower() not in HOP}
    data = req.post_data_buffer
    r = urllib.request.Request(url, data=data, headers=headers, method=req.method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            body = resp.read()
            rh = {k: v for k, v in resp.headers.items() if k.lower() not in HOP}
            route.fulfill(status=resp.status, headers=rh, body=body)
    except urllib.error.HTTPError as e:
        route.fulfill(status=e.code, body=e.read())
    except Exception as e:
        print("BRIDGE ABORT:", url[:120], str(e)[:150])
        route.abort()

def cloud_state(page):
    return page.evaluate("() => window.__cloud ? window.__cloud.state() : null")

def wait_status(page, want, timeout=30):
    t0 = time.time()
    while time.time() - t0 < timeout:
        st = cloud_state(page)
        if st and st["status"] in want:
            return st
        time.sleep(0.5)
    return cloud_state(page)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path="/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome", args=["--use-gl=swiftshader", "--ignore-certificate-errors"])
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors, failed = [], []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("requestfailed", lambda r: failed.append(r.url))
    page.route("**/*", bridge)

    page.goto(BASE + "#dev", wait_until="load", timeout=60000)
    page.wait_for_timeout(3000)

    st = wait_status(page, {"ready", "signedin", "error"}, timeout=45)
    print("INIT STATE:", json.dumps(st, ensure_ascii=False))
    assert st and st["configured"] is True, "Firebase not configured"
    assert st["status"] in ("ready", "signedin"), f"Firebase init failed: {st}"

    # Auth UI
    page.evaluate("() => document.getElementById('auth-open').click()")  # JS click: start overlay covers the HUD button for hit-testing
    page.wait_for_timeout(500)
    status_text = page.inner_text("#auth-status")
    print("AUTH STATUS TEXT:", status_text)
    assert "لسه متجهزش" not in status_text, "auth UI still shows 'not set up'"
    for bid in ("#auth-google", "#auth-signin", "#auth-signup"):
        assert page.is_enabled(bid), f"{bid} disabled"
        print("ENABLED:", bid, "->", page.inner_text(bid).strip())
    assert page.is_enabled("#auth-email") and page.is_enabled("#auth-pass")

    # Real sign-up round-trip (throwaway test account)
    page.fill("#auth-email", EMAIL)
    page.fill("#auth-pass", PASSWORD)
    page.evaluate("() => document.getElementById('auth-signup').click()")
    st = wait_status(page, {"signedin"}, timeout=30)
    print("AFTER SIGNUP:", json.dumps(st, ensure_ascii=False))
    assert st["status"] == "signedin", f"sign-up failed: {st}"
    assert st["user"] == EMAIL, f"unexpected user: {st['user']}"
    page.wait_for_timeout(2500)  # let the post-signup cloudPush finish
    st = cloud_state(page)
    print("AFTER PUSH WAIT:", json.dumps(st, ensure_ascii=False))
    assert st["pushes"] >= 1, "no cloud push after sign-up"
    assert st["lastSync"], "no lastSync after sign-up"
    page.screenshot(path="playtest/firebase-signedin.png")

    # Reload -> session must persist and the cloud doc must pull back
    page.reload(wait_until="load", timeout=60000)
    page.wait_for_timeout(3000)
    st = wait_status(page, {"signedin"}, timeout=30)
    print("AFTER RELOAD:", json.dumps(st, ensure_ascii=False))
    assert st["status"] == "signedin", f"session did not persist: {st}"
    assert st["user"] == EMAIL
    page.wait_for_timeout(2000)
    st = cloud_state(page)
    print("AFTER RELOAD PULL:", json.dumps(st, ensure_ascii=False))
    assert st["pulls"] >= 1, "no cloud pull after reload (doc not read back)"
    assert st["lastSync"], "no lastSync after reload"
    assert not st["lastErr"], f"sync error: {st['lastErr']}"

    print("CONSOLE ERRORS:", len(errors))
    for e in errors: print("  ERR:", e[:300])
    print("FAILED REQUESTS:", len(failed))
    for u in failed: print("  FAIL:", u[:200])
    assert not errors, f"console errors: {errors}"
    assert not failed, f"failed requests: {failed}"
    print("FIREBASE TEST: ALL GREEN — test account:", EMAIL)
    browser.close()
