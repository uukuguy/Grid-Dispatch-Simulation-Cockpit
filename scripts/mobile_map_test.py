"""Touch the full-network switch and tools on short phones, portrait screens and tablets."""

import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
folder = Path(os.environ.get("SHOTS", "var/mobile-map"))
folder.mkdir(parents=True, exist_ok=True)
portrait = [
    (320, 568),
    (360, 640),
    (375, 667),
    (390, 844),
    (393, 720),
    (430, 932),
    (540, 722),
    (617, 860),
    (690, 829),
    (768, 1024),
]
landscape = [
    (568, 320),
    (640, 360),
    (667, 375),
    (736, 360),
    (844, 390),
    (896, 414),
    (932, 430),
    (1024, 540),
    (1024, 768),
]

# Validate actual hit targets as well as layout rectangles. The stats background is
# a transparent gradient; only its visible readings and interactive controls count.
check = """async () => {
  await document.fonts.ready
  for (let i=0;i<2;i++) await new Promise(requestAnimationFrame)
  const visible = s=>[...document.querySelectorAll(s)].filter(e=>e.offsetWidth && e.offsetHeight &&
       getComputedStyle(e).visibility !== 'hidden')
  const errors=[]
  const groups=visible('.mapTools,.mapModes,.stat,.atlasBar,.atlasFocus,.voltageKey,.atlasArea,.pocketStep,.incident,.atlasDrill')
  const label=e=>e.getAttribute('aria-label')||e.className||e.textContent.slice(0,22)
  groups.forEach((e,i)=>{
    const a=e.getBoundingClientRect()
    if (e.matches('.atlasArea') && a.height < 80) errors.push(['short canvas',a.height])
    for (const other of groups.slice(i+1)) {
      const b=other.getBoundingClientRect()
      const w=Math.min(a.right,b.right)-Math.max(a.left,b.left)
      const h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)
      if (w>1 && h>1) errors.push([label(e),label(other),w,h])
    }
  })
  const buttons=visible('.mapModes button,.mapTools button,.atlasBar>b,.atlasBar button,.atlasFocus>*,.voltageKey button')
  for(const el of buttons){
    const r=el.getBoundingClientRect()
    for(const x of [0.22,0.5,0.78]){
      const hit=document.elementFromPoint(r.left+r.width*x,r.top+r.height*0.5)
      if(!el.contains(hit)) errors.push([label(el),'blocked by',hit&&label(hit)])
    }
  }
  return errors
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844}, has_touch=True, locale="zh-CN", reduced_motion="reduce"
    )
    page = ctx.new_page()
    page.set_default_timeout(65000)
    expect.set_options(timeout=60000)
    issues = []
    page.on("pageerror", lambda e: issues.append(str(e)))
    url = target
    if target == "offline":
        url = "http://127.0.0.1:4934/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)

    english = os.getenv("TRIAL_LANGUAGE") == "en"

    def tap(name, en):
        page.get_by_role("button", name=en if english else name, exact=True).first.tap()

    def inspect(mode):
        for w, h in [*portrait, *landscape]:
            page.set_viewport_size({"width": w, "height": h})
            failure = page.evaluate(check)
            if failure:
                issues.append((w, h, mode, failure))
            if failure or (
                os.getenv("CAPTURE_LAYOUT") and (w, h) in [(390, 844), (568, 320), (844, 390), (768, 1024)]
            ):
                page.screenshot(path=folder / f"{mode}-{w}x{h}.png")
        print(mode, len(portrait) + len(landscape), "sizes", len(issues), "issues", flush=True)

    try:
        page.goto(url, wait_until="commit")
        expect(page.locator(".province")).to_have_count(8)
        if english:
            page.locator(".topbar .languageSwitch").tap()
            expect(page.locator("html")).to_have_attribute("lang", "en")
        inspect("overview")
        page.set_viewport_size({"width": 568, "height": 320})
        tap("全网拓扑", "Full topology")
        expect(page.locator(".networkCanvas")).to_have_attribute("data-buses", "50000")
        expect(page.locator(".atlasBar>b")).to_have_text("Full grid" if english else "全网")
        inspect("full")
        for w, h in [(690, 829), (390, 844), (568, 320)]:
            page.set_viewport_size({"width": w, "height": h})
            tap("放大", "Zoom in")
            expect(page.locator(".atlasBar>b")).to_have_text("In view" if english else "视野内")
            tap("复位视角", "Reset view")
            expect(page.locator(".atlasBar>b")).to_have_text("Full grid" if english else "全网")
            tap("经营区总览", "Overview")
            expect(page.locator(".province")).to_have_count(8)
            tap("全网拓扑", "Full topology")
            expect(page.locator(".networkCanvas")).to_have_attribute("data-buses", "50000")
        assert not issues, issues
        print("OK full grid, counts, tools and actual touch navigation")
    finally:
        browser.close()
