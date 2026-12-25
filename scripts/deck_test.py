"""Play one topology decision two ways, compare on the map, then commit just the first order."""

import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "offline"
images = Path(os.environ.get("SHOTS", "var/deck"))
images.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN", has_touch=True)
    page = ctx.new_page()
    page.set_default_timeout(20000)
    expect.set_options(timeout=15000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if url == "offline":
        url = "http://127.0.0.1:4982/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)
    page.goto(url)
    open_harbor(page)

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def snap(name):
        page.evaluate("async()=>{await document.fonts.ready}")
        page.wait_for_timeout(310)
        page.screenshot(path=images / (name + ".png"))

    def resize(w, h):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(195)

    def check():
        assert not errors, errors
        expect(page.locator(".side .breakers,.side .send,.side .commandOpen,.side .range")).to_have_count(0)
        assert page.evaluate("""()=>[...document.querySelectorAll('.controlDeck button,.controlDeck input')].every(b=>{
         const r=b.getBoundingClientRect()
         if(!r.width||!r.height)return true
         return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight&&r.bottom<=document.querySelector('.simClock').getBoundingClientRect().top+1
        })""")

    def generator(mw):
        page.locator(".mapNode[aria-label^=海湾电厂] .nodeBox").click()
        page.get_by_label("目标值", exact=True).fill(str(mw))
        btn("编入方案")

    try:
        expect(page.locator(".planning")).to_be_visible()
        expect(page.locator(".planCard")).to_have_count(0)
        check()
        snap("board")
        page.locator(".skip").click()
        for _ in range(3):
            btn("单步 +5s")
        expect(page.locator(".incident")).to_contain_text("湾枢线")
        expect(page.locator(".faultBeacon")).to_have_count(2)
        expect(page.locator(".mission")).not_to_contain_text("确认首个")
        snap("alarm")
        page.locator(".incident").click()
        btn("确认告警")
        page.locator(".loadingBar").wait_for(state="detached")
        page.locator('[data-link="L58"]').click()
        check()
        btn("合闸")
        expect(page.locator(".planCard")).to_have_count(1)
        generator(244)
        expect(page.locator(".planCard")).to_have_count(2)
        page.locator(".study").click()
        expect(page.locator(".simulated")).to_be_visible()
        expect(page.locator(".ghostLabel").first).to_be_visible()
        expect(page.locator(".simClock strong")).to_have_text("19:30:45")
        expect(page.locator('[data-link="L58"]')).to_contain_text("断开")
        snap("study")
        btn("方案 B")
        generator(238)
        page.locator(".study").click()
        expect(page.locator(".simulated")).to_contain_text("推演 B")
        btn("对比方案")
        expect(page.locator(".forecast")).to_have_count(2)
        scores = page.locator(".forecast").all_inner_texts()
        assert scores[0] != scores[1], scores
        snap("compare")
        page.locator(".laneTitle").first.click()
        btn("第 1 令后移")
        expect(page.locator(".forecast")).to_have_count(1)
        btn("第 1 令后移")
        btn("推演方案 A")
        expect(page.locator(".forecast")).to_have_count(2)
        btn("核对首令")
        page.get_by_placeholder("如 YG-001").fill("PLAN-01")
        page.get_by_placeholder("记录处置意图").fill("核实负荷转移及线路回报")
        btn("确认下令")
        expect(page.locator(".simClock strong")).to_have_text("19:30:47")
        expect(page.locator(".planCard")).to_have_count(1)
        expect(page.locator(".planCard")).to_contain_text("244")
        expect(page.locator('[data-link="L58"]')).not_to_contain_text("断开")
        btn("方案 B")
        expect(page.locator(".planFoot")).to_contain_text("工况已变")
        btn("移除第 1 令")
        btn("方案 A")
        for w, h in [(1280, 720), (1024, 768), (850, 395), (768, 1024), (390, 844), (320, 690)]:
            resize(w, h)
            check()
            snap("board" + str(w))
            page.locator(".mapNode[aria-label^=海湾电厂] .nodeBox").click()
            check()
            expect(page.get_by_label("目标值", exact=True)).to_have_value("268")
            if w <= 620:
                snap("editor" + str(w))
                btn("查看设备属性")
                expect(page.locator(".side .deviceHero")).to_be_in_viewport()
                btn("收起设备属性")
            btn("返回调度方案")
        btn("复核")
        btn("核对首令")
        btn("确认下令")
        expect(page.locator(".simClock strong")).to_have_text("19:30:50")
        expect(page.locator(".planCard")).to_have_count(0)
        assert not errors, errors
        print("A/B, reorder, delayed switch, stale forecast, mobile, single issuance OK", scores)
    except Exception:
        snap("failed")
        print("Failure", page.locator("body").inner_text()[-450:], errors)
        raise
    finally:
        browser.close()
