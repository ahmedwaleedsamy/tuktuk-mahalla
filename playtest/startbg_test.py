"""Screenshot the start screen to verify the new aerial background."""
import sys
sys.path.insert(0, '/tmp/pw-venv/lib/python3.12/site-packages')
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome')
    pg = b.new_page(viewport={'width': 1280, 'height': 800})
    errors = []
    failed = []
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: failed.append(r.url))
    pg.goto('http://localhost:8321/index.html', wait_until='networkidle', timeout=60000)
    pg.wait_for_timeout(4000)
    bg = pg.evaluate("() => { const s = document.getElementById('start'); return s ? getComputedStyle(s).backgroundImage : 'NO START EL'; }")
    print('backgroundImage:', bg[:200])
    print('console errors:', errors[:5])
    print('failed requests:', failed[:5])
    pg.screenshot(path='/home/hatch/workspace/tuktuk-mahalla/playtest/start-bg-aerial.png')
    b.close()
print('saved playtest/start-bg-aerial.png')
