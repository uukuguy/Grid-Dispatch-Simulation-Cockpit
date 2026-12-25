"""Build and run a self-authored drill without instructor privileges or transport dependencies."""

import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.getenv("SHOTS", "var/program"))
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(
        viewport={"width": 1280, "height": 720}, locale="zh-CN", reduced_motion="reduce"
    )
    page = ctx.new_page()
    expect.set_options(timeout=40000)
    page.set_default_timeout(45000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    if url == "offline":
        url = "http://127.0.0.1:4311/"
        page.route(
            url,
            lambda route: route.fulfill(path="release/index.html", content_type="text/html; charset=utf-8"),
        )
        ctx.set_offline(True)

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def shot(name):
        page.wait_for_timeout(260)
        page.screenshot(path=out / (name + ".png"))

    try:
        page.goto(url)
        open_harbor(page)
        btn("演练中心")
        btn("故障编排")
        first = page.get_by_role("group", name="事件 1")
        first.get_by_label("调度对象").select_option("L24")
        first.get_by_label("触发 / 秒").fill("20")
        first.get_by_label("释放 / 秒").fill("18")
        expect(page.get_by_role("button", name="载入自编练习")).to_be_disabled()
        first.get_by_label("释放 / 秒").fill("70")
        btn("添加事件")
        second = page.get_by_role("group", name="事件 2")
        second.get_by_label("调度对象").select_option("B3")
        second.get_by_label("触发 / 秒").fill("35")
        btn("添加事件")
        third = page.get_by_role("group", name="事件 3")
        third.get_by_label("类型").select_option("derate")
        third.get_by_label("调度对象").select_option("G1")
        third.get_by_label("上限 %").fill("62")
        page.get_by_label("时间偏移").select_option("15")
        btn("随机种子")
        shot("program")
        page.get_by_label("时间偏移").select_option("0")
        page.set_viewport_size({"width": 390, "height": 844})
        shot("program390")
        assert page.locator("dialog").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        btn("载入自编练习")
        expect(page.locator(".missionMain h2")).to_contain_text("自编")
        expect(page.locator(".mission .practiceStars")).to_have_count(0)
        page.set_viewport_size({"width": 1280, "height": 720})
        btn("值守")
        expect(page.locator(".simClock strong")).to_have_text("19:30:20")
        expect(page.locator("body")).to_contain_text("湾枢线 · 保护退出")
        shot("tripped")
        btn("值守")
        expect(page.locator(".simClock strong")).to_have_text("19:30:35")
        expect(page.locator(".study")).to_be_disabled()
        assert not errors, errors
        print("OK three authored disturbances, validated timing, launch, real trip, meter loss, mobile")
    except Exception:
        print(errors, page.locator("body").inner_text()[-370:])
        shot("failure")
        raise
    finally:
        browser.close()
