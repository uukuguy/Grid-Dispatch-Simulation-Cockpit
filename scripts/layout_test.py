"""Inspect real rendered layouts at operator, laptop and touch sizes."""

import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

out = Path("var/views")
out.mkdir(exist_ok=True, parents=True)
target = os.getenv("CHECKURL")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN", has_touch=True)
    page = ctx.new_page()
    failed = []
    page.on("pageerror", lambda e: failed.append(str(e)))
    page.set_default_timeout(45000)
    expect.set_options(timeout=30000)

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def resize(w, h):
        page.set_viewport_size({"width": w, "height": h})

    def shot(name):
        # Wait for the new layout and camera transition after viewport changes.
        page.evaluate("""async()=>{for(let i=0;i<3;i++) await new Promise(requestAnimationFrame)
          await Promise.all(document.getAnimations().filter(a=>a.transitionProperty==="transform" &&
            a.effect.target.classList.contains('world')).map(a=>a.finished.catch(()=>{}))) }""")
        page.wait_for_timeout(275)
        overlaps = page.evaluate("""()=>{
          const names = '.wireTag,.nodeBox,.province,.mapModes,.mapTools,.incident,.mobileTab,.tieChip,.stat,.pocketMission,.pocketSelection,.pocketStep'
          const a=[...document.querySelectorAll(names)].filter(e=>e.offsetWidth&&getComputedStyle(e).visibility!=="hidden")
            .map(e=>[e.className+' '+e.innerText.slice(0,9), e.getBoundingClientRect()])
          return a.flatMap(([name,q],i)=>a.slice(i+1).flatMap(([other,r])=>{
            const w=Math.min(q.right,r.right)-Math.max(q.left,r.left)
            const h=Math.min(q.bottom,r.bottom)-Math.max(q.top,r.top)
            return w>3 && h>4 && w*h>25 ? [[name,other,Math.round(w*h)]] : []
          }))
        }""")
        expect(page.locator(".simClock")).to_be_in_viewport()
        if overlaps or os.getenv("CAPTURE_LAYOUT"):
            page.screenshot(path=out / (name + ".png"))
        if overlaps:
            failed.append((name, overlaps))
        print(name, overlaps, flush=True)

    def select(model):
        btn("演练中心")
        if model == "union":
            page.locator(".nationalRoute").click()
        else:
            page.locator(f'[data-model="{model}"]').click()
        page.locator(".trainingOptions select").last.select_option(
            "national" if model == "union" else "scene"
        )
        btn("载入演练")
        expect(page.locator("dialog")).to_have_count(0)

    if not target:
        target = "http://127.0.0.1:4901/"
        page.route(
            target, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)
    page.goto(target)
    expect(page.locator(".mapNode").first).to_be_visible()
    sizes = [(1440, 900), (1280, 720), (1920, 1080), (1024, 768), (768, 1024), (390, 844), (850, 395)]
    modes = sys.argv[1:] or [
        "harbor",
        "valley",
        "plains",
        "metro",
        "works",
        "isles",
        "ridge",
        "flex",
        "union",
    ]
    current = "harbor"
    for model in modes:
        resize(1440, 900)
        if model != current:
            select(model)
            current = model
        page.wait_for_timeout(2200)
        for w, h in sizes if model in ["union", "harbor"] else [(1440, 900)]:
            resize(w, h)
            shot(model + str(w))
        resize(1440, 900)
        if model == "union":
            btn("云港省交换详情")
            shot("prov")
            page.locator(".skip").click()
            btn("单步 +5s")
            expect(page.locator(".incident")).to_be_visible()
            page.locator(".transferLinks button").filter(has_text="云港交流受入断面").click()
            expect(page.locator(".deviceHero h2")).to_have_text("云港交流受入断面")
            expect(page.locator(".deviceHero .state")).to_contain_text("超限")
            shot("transfer")
            btn("进入岚川省调")
            expect(page.locator(".deviceHero h2")).to_have_text("青峡调节电站")
            shot("area1")
    assert not failed, failed
    browser.close()
