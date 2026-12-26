"""Render the bilingual documentation layouts locally with Chromium."""

import base64
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = root / "art" / "renders" / "press"
out.mkdir(parents=True, exist_ok=True)


def serve_layout(route):
    # Only load the checked-in scenes, layout data and typefaces for these pages.
    path = urlsplit(route.request.url).path
    if not path.startswith(("/art/", "/web/src/", "/data/", "/node_modules/@fontsource/")):
        route.abort()
        return
    route.fulfill(path=root / path.lstrip("/"))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    page = browser.new_page(viewport={"width": 2000, "height": 740}, locale="zh-CN")
    camera = page.context.new_cdp_session(page)
    page.route("**/*", serve_layout)
    page.set_default_timeout(60000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    for name, w, h in (("cover", 2000, 740), ("provinces", 1920, 870)):
        page.set_viewport_size({"width": w, "height": h})
        for lang in ("en", "zh"):
            page.goto(f"http://layout.local/art/{name}.html?lang={lang}")
            page.locator("body[data-ready=true]").wait_for()
            page.evaluate("""async () => {
                await document.fonts.ready
                for (let i=0; i<2; i++) await new Promise(requestAnimationFrame)
            }""")
            if name == "cover":
                data = camera.send("Page.captureScreenshot", {"format": "webp", "quality": 93})
                (out / f"{name}-{lang}.webp").write_bytes(base64.b64decode(data["data"]))
            else:
                panels = page.locator("article").all()
                assert len(panels) == 8
                for panel in panels:
                    assert panel.evaluate("""el => el.querySelector('h2').getBoundingClientRect().right
                        <= el.getBoundingClientRect().right - 15""")
                    panel.screenshot(path=out / f"{panel.get_attribute('id')}-{lang}.png")
            print("Captured", name, lang, flush=True)
    assert not errors, errors
    browser.close()
