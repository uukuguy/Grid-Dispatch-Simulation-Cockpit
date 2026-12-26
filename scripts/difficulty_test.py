"""Play the same course with different clocks, fault scripts and mastery budgets."""

import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.getenv("SHOTS", "var/tier"))
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(
        viewport={"width": 1280, "height": 720}, locale="zh-CN", reduced_motion="reduce"
    )
    page = ctx.new_page()
    page.set_default_timeout(45000)
    expect.set_options(timeout=45000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    if url == "offline":
        url = "http://127.0.0.1:8128/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def shot(name):
        page.wait_for_timeout(250)
        page.screenshot(path=out / (name + ".png"))

    def choose(name):
        btn(name)
        expect(page.get_by_role("button", name=name, exact=True)).to_have_attribute("aria-pressed", "true")

    def done():
        page.locator(".loadingBar").wait_for(state="detached")

    try:
        page.goto(url)
        btn("演练中心")
        btn("云港区域调度席")
        page.locator('[data-course="outage"]').click()
        choose("跟班")
        expect(page.locator(".tierField")).to_contain_text("15 秒")
        shot("guided")
        btn("载入演练")
        expect(page.locator(".missionMain .tierTag")).to_contain_text("跟班")
        expect(page.locator(".simClock strong")).to_have_text("19:30:45")
        expect(page.get_by_role("button", name="值守", exact=True)).to_be_visible()
        btn("演练中心")
        choose("极限")
        expect(page.locator(".tierField")).to_contain_text("追加跳闸")
        shot("expert")
        btn("载入演练")
        expect(page.locator(".missionMain .tierTag")).to_contain_text("极限")
        expect(page.locator(".simClock strong")).to_have_text("19:30:00")
        for _ in range(12):
            if "二次跳闸" in page.locator(".taskPrompt").inner_text():
                break
            btn("值守")
            done()
        expect(page.locator(".taskPrompt")).to_contain_text("二次跳闸")
        shot("second")
        btn("任务简报")
        expect(page.locator(".stageRules")).to_contain_text("未复役")
        shot("instructions")
        btn("关闭")
        btn("演练中心")
        btn("应急挑战")
        page.locator('[data-incident="alert-isles"]').click()
        choose("跟班")
        expect(page.locator(".crisisLimits")).to_contain_text("48 s")
        choose("标准")
        expect(page.locator(".crisisLimits")).to_contain_text("24 s")
        choose("极限")
        expect(page.locator(".crisisLimits")).to_contain_text("5 令")
        shot("emergency")
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator(".tierField:visible").scroll_into_view_if_needed()
        shot("emergency390")
        assert page.locator("dialog").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        btn("接管现场")
        expect(page.locator(".riskClock")).to_contain_text("0/5")
        expect(page.locator(".simClock strong")).to_have_text("19:30:40")
        shot("expert390")
        assert not errors, errors
        print("OK guided takeover, hidden second fault, challenge limits and mobile")
    except Exception:
        print(errors, page.locator("body").inner_text()[-500:])
        shot("error")
        raise
    finally:
        browser.close()
