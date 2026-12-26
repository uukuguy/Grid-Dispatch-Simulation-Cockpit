"""Nanyu ring inlets, filter semantics, entry tracing and a real supply loss."""

import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.environ.get("SHOTS", "var/feeder"))
out.mkdir(exist_ok=True, parents=True)
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        locale="zh-CN",
        has_touch=True,
        device_scale_factor=2,
        reduced_motion="reduce",
    )
    page = ctx.new_page()
    page.set_default_timeout(60000)
    expect.set_options(timeout=50000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    if target == "offline":
        target = "http://127.0.0.1:4938/"
        page.route(
            target, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)

    def tap(name):
        page.get_by_role("button", name=name, exact=True).first.tap()

    def shot(name):
        page.evaluate(
            "async()=>{await document.fonts.ready;for(let i=0;i<3;i++) await new Promise(requestAnimationFrame)}"
        )
        page.screenshot(path=out / (name + ".png"))

    def find(asset):
        tap("搜索设备 ( / )")
        search = page.get_by_placeholder("站点名称、设备编号或馈线编号")
        search.fill(asset)
        search.press("Enter")
        expect(page.locator("dialog")).to_have_count(0)

    canvas = page.locator(".all:not(.syncing) .networkCanvas")
    try:
        page.goto(target, wait_until="commit")
        tap("演练中心")
        tap("南屿区域调度席")
        page.locator('[data-course="island"]').tap()
        tap("载入演练")
        expect(page.locator(".missionMain h2")).to_have_text("孤岛灯塔")
        tap("全网拓扑")
        expect(canvas).to_have_attribute("data-buses", "2816")
        expect(canvas).to_have_attribute("data-links", "2949")
        expect(canvas).to_have_attribute("data-inlets", "130")
        shot("mobile")
        tap("放大")
        tap("放大")
        shot("zoom")
        tap("复位视角")
        tap("仅骨干")
        expect(canvas).to_have_attribute("data-inlets", "0")
        expect(canvas).to_have_attribute("data-buses", "13")
        tap("仅骨干")
        expect(canvas).to_have_attribute("data-inlets", "130")
        find("B5D003.6")
        expect(canvas).to_have_attribute("data-trace", "TB5D003")
        expect(page.get_by_role("button", name="查看进线", exact=True)).to_be_visible()
        shot("selected")
        tap("复位视角")
        expect(canvas).to_have_attribute("data-trace", "TB5D003")
        expect(canvas).to_have_attribute("data-inlets", "130")
        shot("overview")
        page.locator(".voltageKey button", has_text="35 kV").tap()
        expect(canvas).to_have_attribute("data-inlets", "0")
        expect(canvas).to_have_attribute("data-trace", "")
        tap("定位馈线及上级接入")
        expect(canvas).to_have_attribute("data-trace", "TB5D003")
        tap("查看进线")
        expect(page.get_by_role("button", name="上级站", exact=True)).to_be_visible()
        shot("inlet")
        tap("上级站")
        expect(canvas).to_have_attribute("data-trace", "")
        page.set_viewport_size({"width": 1440, "height": 900})
        expect(page.locator(".deviceId")).to_contain_text("B5")
        find("FB5D003.5.6")
        expect(canvas).to_have_attribute("data-trace", "TB5D003")
        expect(page.locator(".upstream")).to_contain_text("南湾登陆站")
        shot("line")
        find("L57")
        expect(page.locator(".heroText")).to_contain_text("单端断开")
        tap("复位视角")
        shot("full")
        page.locator(".skip").click()
        expect(page.locator(".simClock strong")).to_have_text("19:30:30")
        for second in (35, 40):
            tap("单步 +5s")
            expect(page.locator(".simClock strong")).to_have_text(f"19:30:{second}")
        find("L107")
        expect(page.locator(".heroText")).to_contain_text("故障退出")
        find("B12D001.1")
        expect(canvas).to_have_attribute("data-trace", "TB12D001")
        expect(page.locator(".heroText")).to_contain_text("失电")
        shot("loss")
        find("TB12D001")
        expect(page.locator(".heroText")).to_contain_text("失电")
        expect(canvas).to_have_attribute("data-trace", "TB12D001")
        assert not errors, errors
        print("OK 2816 buses, 2949 branches, 130 inlets, upstream, filters and loss of supply at t=40")
    except Exception:
        print(errors, page.locator("body").inner_text()[-400:], flush=True)
        page.screenshot(path=out / "error.png")
        raise
    finally:
        browser.close()
