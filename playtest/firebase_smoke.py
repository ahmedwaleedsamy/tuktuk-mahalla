"""Firebase smoke check — page load + SDK init + auth UI, no sign-in attempt.
Uses the same Python network bridge as firebase_test.py (the headless
browser has no direct internet in this sandbox)."""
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

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path="/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome", args=["--use-gl=swiftshader", "--ignore-certificate-errors"])
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors, failed = [], []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("requestfailed", lambda r: failed.append(r.url))
    page.route("**/*", bridge)
    page.goto(BASE + "#dev", wait_until="load", timeout=60000)
    # Poll for init: the SDK import through the sandbox proxy can take a while.
    st = None
    t0 = time.time()
    while time.time() - t0 < 45:
        st = page.evaluate("() => window.__cloud ? window.__cloud.state() : null")
        if st and st["status"] in ("ready", "signedin", "error"):
            break
        time.sleep(0.5)
    print("CLOUD STATE:", json.dumps(st, ensure_ascii=False))
    page.evaluate("() => document.getElementById('auth-open').click()")
    page.wait_for_timeout(500)
    print("AUTH STATUS:", page.inner_text("#auth-status"))
    print("GOOGLE BTN:", page.inner_text("#auth-google").strip(), "enabled:", page.is_enabled("#auth-google"))
    print("SIGNIN BTN enabled:", page.is_enabled("#auth-signin"), "| SIGNUP BTN enabled:", page.is_enabled("#auth-signup"))
    print("EMAIL enabled:", page.is_enabled("#auth-email"), "| PASS enabled:", page.is_enabled("#auth-pass"))
    print("CONSOLE ERRORS:", len(errors))
    for e in errors: print("  ERR:", e[:300])
    print("FAILED REQUESTS:", len(failed))
    for u in failed: print("  FAIL:", u[:200])
    assert st and st["configured"] and st["status"] == "ready", f"init not ready: {st}"
    assert not errors and not failed, "page errors present"
    print("SMOKE: ALL GREEN")
    browser.close()
