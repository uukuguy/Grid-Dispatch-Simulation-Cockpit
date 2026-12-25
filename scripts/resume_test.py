"""Close the whole browser between turns. Test a persistent profile, not a warm reload."""

import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
folder = Path(os.getenv("SHOTS", "var/resume"))
folder.mkdir(exist_ok=True, parents=True)
html = Path("release/index.html").resolve()
with TemporaryDirectory(prefix="tide-reopen-") as profile, sync_playwright() as pw:
    expect.set_options(timeout=70000)
    errors = []

    def reopen():
        kwargs = {"viewport": {"width": 1440, "height": 900}, "locale": "zh-CN", "reduced_motion": "reduce"}
        browser = pw.firefox if target == "file" else pw.chromium
        if target != "file":
            kwargs["executable_path"] = os.getenv("CHROMIUM", "/usr/bin/chromium")
        ctx = browser.launch_persistent_context(profile, **kwargs)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.set_default_timeout(75000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        url = target
        if target == "offline":
            url = "http://127.0.0.1:4787/"
            page.route(url, lambda r: r.fulfill(path=html, content_type="text/html; charset=utf-8"))
        if target == "file":
            url = html.as_uri()
        if target in ("offline", "file"):
            ctx.set_offline(True)
        page.goto(url)
        expect(page.locator(".missionMain h2")).to_be_visible()
        return ctx, page

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    def shot(name):
        page.evaluate("async()=>{await document.fonts.ready}")
        page.wait_for_timeout(320)
        page.screenshot(path=folder / (name + ".png"))

    def setpoint(value):
        page.locator(".mapNode[aria-label^=海湾电厂] .nodeBox").click()
        page.get_by_label("目标值", exact=True).fill(str(value))
        btn("编入方案").click()

    ctx, page = reopen()
    try:
        expect(page.locator(".missionMain h2")).to_have_text("跨区驰援")
        expect(page.locator(".province")).to_have_count(8)
        expect(btn("重点潮流")).to_have_attribute("aria-pressed", "true")
        expect(page.locator(".simClock strong")).to_have_text("19:30:00")
        shot("first")
        btn("全部潮流").click()
        page.locator(".skip").click()
        expect(page.locator(".simClock strong")).to_have_text("19:30:30")
        shot("before")
        print("First duty, 8 provinces, highlight and clock OK", flush=True)
        ctx.close()
        ctx, page = reopen()
        expect(page.locator(".simClock strong")).to_have_text("19:30:30")
        expect(btn("全部潮流")).to_have_attribute("aria-pressed", "true")
        btn("查看云港省网").click()
        btn("单线图").click()
        btn("放大").click()
        setpoint(895)
        btn("方案 B").click()
        setpoint(945)
        shot("two-drafts")
        camera = page.locator(".world").evaluate("e=>e.style.transform")
        print("Reopened clock, stage A+B and province view OK", flush=True)
        open_harbor(page)
        page.locator(".skip").click()
        expect(page.locator(".simClock strong")).to_have_text("19:30:30")
        btn("单步 +5s").click()
        expect(page.locator(".simClock strong")).to_have_text("19:30:35")
        btn("复盘档案").click()
        expect(page.locator(".archive button")).to_have_count(2)
        shot("history")
        page.locator(".archive button").filter(has_text="跨区驰援").first.click()
        expect(page.locator(".missionMain h2")).to_have_text("跨区驰援")
        expect(page.locator(".planCard")).to_contain_text("945")
        ctx.close()
        ctx, page = reopen()
        expect(page.locator(".missionMain h2")).to_have_text("跨区驰援")
        expect(page.locator(".simClock strong")).to_have_text("19:30:30")
        expect(page.locator(".chooseProvince")).to_contain_text("云港")
        expect(btn("单线图")).to_have_class("selected")
        expect(btn("方案 B")).to_have_attribute("aria-pressed", "true")
        expect(page.locator(".planCard")).to_contain_text("945")
        expect(page.locator(".simulated")).to_have_count(0)
        shot("restored")
        assert camera == page.locator(".world").evaluate("e=>e.style.transform")
        btn("方案 A").click()
        expect(page.locator(".planCard")).to_contain_text("895")
        print("Browser closed twice, desk, camera, selected draft and clock restored", flush=True)
        btn("复盘档案").click()
        page.locator(".archive button").filter(has_text="海湾保供").first.click()
        expect(page.locator(".simClock strong")).to_have_text("19:30:35")
        expect(page.locator(".planCard")).to_have_count(0)
        btn("开始运行").click()
        expect(btn("暂停")).to_be_visible()
        ctx.close()
        ctx, page = reopen()
        expect(btn("开始运行")).to_be_visible()
        expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
        frozen = page.locator(".simClock strong").inner_text()
        page.wait_for_timeout(1350)
        expect(page.locator(".simClock strong")).to_have_text(frozen)
        if target in ("file", "offline"):
            page.evaluate("localStorage.removeItem('tide-file')")
            page.reload()
            expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
            expect(page.locator(".simClock strong")).to_have_text(frozen)
        btn("复盘档案").click()
        expect(page.locator(".archive button")).to_have_count(2)
        assert not errors, errors
        print(
            "OK", target, "3 browser restarts, paused recovery, retained both shifts, no duplicate episodes"
        )
    except Exception:
        print(errors, page.locator("body").inner_text()[-460:], flush=True)
        shot("failure")
        raise
    finally:
        ctx.close()
