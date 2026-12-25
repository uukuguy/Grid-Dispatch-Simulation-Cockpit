"""Read a trace, check a feeder and seal a blind answer via the UI only."""

import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.getenv("SHOTS", "var/hunt"))
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN", reduced_motion="reduce")
    page = ctx.new_page()
    page.set_default_timeout(30000)
    expect.set_options(timeout=35000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if url == "offline":
        url = "http://127.0.0.1:4684/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def snap(name):
        page.wait_for_timeout(230)
        page.screenshot(path=out / (name + ".png"))

    def blind():
        expect(
            page.locator(".originMark,.wavefronts,.sourceCrest,.waveOrigin,.huntFeedback")
        ).to_have_count(0)
        expect(page.get_by_label("振荡扰动源")).to_have_count(0)
        expect(page.get_by_role("button", name="源站波纹")).to_have_count(0)

    try:
        page.goto(url)
        open_harbor(page)
        btn("振荡传播")
        btn("湾枢线振荡功率")
        btn("量测工具")
        tick = page.get_by_label("振荡回放时刻")
        tick.fill("120")
        btn("标记游标 A")
        tick.fill("220")
        btn("标记游标 B")
        expect(page.locator(".meterSwitch")).to_contain_text("0.500 Hz")
        btn("查看 0.5 Hz 分量")
        expect(page.locator(".meterDirection")).to_contain_text("正向")
        btn("读图帮助")
        page.locator(".readGuide").scroll_into_view_if_needed()
        snap("tools")
        btn("辨源挑战")
        snap("intro")
        page.get_by_role("button", name="03　同线叠加").click()
        btn("开始辨源")
        expect(page.locator(".huntTools")).to_contain_text("2,295")
        blind()
        snap("district")
        btn("选取 B2")
        btn("查片区")
        expect(page.locator(".probePin").first).to_be_visible()
        blind()
        snap("station")
        page.locator(".waveStations button").last.click()
        btn("查馈线")
        expect(page.locator(".probePin").last).to_be_visible()
        blind()
        snap("feeder")
        page.locator(".probeLink").first.press("Enter")
        expect(page.locator(".meterDirection")).to_contain_text("有功能流")
        page.locator(".probePin").nth(2).press("Enter")
        expect(page.get_by_role("button", name="锁定判断")).to_be_visible()
        blind()
        page.set_viewport_size({"width": 390, "height": 844})
        snap("feeder390")
        assert page.locator(".waves").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        btn("锁定判断")
        expect(page.locator(".huntFeedback")).to_contain_text("源头")
        expect(page.locator(".originMark")).to_have_count(1)
        expect(page.locator(".wavefronts")).to_have_count(1)
        expect(page.get_by_role("button", name="锁定判断")).to_have_count(0)
        snap("reveal390")
        page.set_viewport_size({"width": 1440, "height": 900})
        snap("reveal")
        btn("退出辨源")
        expect(page.get_by_label("振荡扰动源")).to_be_visible()
        btn("关闭")
        expect(page.locator(".simClock strong")).to_have_text("19:30:00")
        assert not errors, errors
        print(
            "OK tools, no spoiler, hidden station, nested probes, single answer, replay and mobile",
            flush=True,
        )
    except Exception:
        print(errors, page.locator("body").inner_text()[-370:])
        snap("failure")
        raise
    finally:
        b.close()
