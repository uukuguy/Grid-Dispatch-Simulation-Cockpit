"""Verify switching geography never silently switches the desk or the exercise."""

import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.environ.get("SHOTS", "var/desks"))
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN", has_touch=True)
    page = ctx.new_page()
    page.set_default_timeout(60000)
    expect.set_options(timeout=45000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    url = target
    if target == "offline":
        url = "http://127.0.0.1:4922/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)
    page.goto(url)

    def button(text):
        page.get_by_role("button", name=text, exact=True).first.click()

    def shot(name):
        page.evaluate(
            "async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))}"
        )
        page.wait_for_timeout(260)
        page.screenshot(path=out / (name + ".png"))

    def load():
        button("载入演练")
        expect(page.locator("dialog")).to_have_count(0)

    def choose():
        button("选择区域")
        expect(page.locator(".provinceChoices section")).to_have_count(8)

    def select_course(identifier):
        button("演练中心")
        page.locator(".nationalRoute").click()
        page.locator('[data-course="' + identifier + '"]').click()
        expect(page.locator(".trainingOptions select").last.locator("option")).to_have_count(2)
        load()
        expect(page.locator(".province")).to_have_count(8)

    def scope(headline, role):
        expect(page.locator(".missionMain h2")).to_have_text(headline)
        expect(page.locator(".missionTitle")).to_contain_text(role)

    try:
        expect(page.locator(".province")).to_have_count(8)
        button("单令模式")
        scope("跨区驰援", "云港协同")
        expect(page.locator(".mapModes").first).not_to_contain_text("云港")
        page.locator(".skip").click()
        clock = page.locator(".simClock strong")
        expect(clock).to_have_text("19:30:30")
        shot("national")
        choose()
        expect(page.locator(".provinceCard.canControl")).to_have_count(1)
        expect(page.locator(".provinceCard.canControl")).to_contain_text("云港")
        shot("choose")
        for w, h in [(1280, 720), (390, 844)]:
            page.set_viewport_size({"width": w, "height": h})
            shot("choose" + str(w))
            assert page.locator(".provincePicker").evaluate("(d)=>d.scrollWidth<=d.clientWidth+1")
        page.set_viewport_size({"width": 1440, "height": 900})
        page.locator(".provinceChoices [data-area=A1]").get_by_role("button", name="查看岚川电网").click()
        expect(page.locator(".mapNode")).to_have_count(10)
        scope("跨区驰援", "岚川仅监视")
        expect(page.locator(".mission .localPurpose")).to_contain_text("送端")
        expect(clock).to_have_text("19:30:30")
        expect(page.locator(".send")).to_be_disabled()
        expect(page.locator('input[aria-label="目标值"]')).to_be_disabled()
        expect(page.locator(".stats")).to_contain_text("岚川负荷")
        shot("watch")
        button("单线图")
        expect(page.locator(".chooseProvince")).to_have_text("岚川电网")
        button("经营区总览")
        button("查看云港电网")
        scope("跨区驰援", "云港协同调度")
        target_input = page.locator('input[aria-label="目标值"]')
        expect(target_input).to_be_enabled()
        expect(page.locator(".send")).to_be_disabled()
        target_input.fill("1200")
        expect(page.locator(".send")).to_be_enabled()
        expect(clock).to_have_text("19:30:30")
        shot("assist")
        button("全网拓扑")
        expect(page.locator(".networkCanvas")).to_have_attribute("data-buses", "50000")
        choose()
        page.locator(".provinceChoices [data-area=A5]").get_by_role("button", name="南屿区域任务").click()
        expect(page.locator(".desk[aria-pressed=true]")).to_have_attribute("data-model", "isles")
        expect(page.locator(".course.pick")).to_have_attribute("data-course", "island")
        expect(page.locator(".trainingOptions select").last).to_have_value("scene")
        expect(page.locator(".radioSet button").first).to_have_attribute("aria-pressed", "true")
        shot("new-duty")
        load()
        expect(page.locator(".mapNode")).to_have_count(13)
        scope("孤岛灯塔", "南屿区域调度席任务")
        expect(clock).to_have_text("19:30:00")
        button("复盘档案")
        page.locator(".archive button").filter(has_text="跨区驰援").first.click()
        expect(clock).to_have_text("19:30:30")
        # Restoring an archived duty should retain its last view and selection.
        expect(page.locator(".networkCanvas")).to_have_attribute("data-buses", "50000")
        expect(page.locator(".deviceHero")).to_contain_text("海湾电厂")
        expect(page.locator(".directControl")).to_have_attribute("data-target", "G2")
        button("经营区总览")
        expect(page.locator(".province")).to_have_count(8)
        select_course("northbound")
        expect(page.locator("[data-emphasis=focus]")).to_have_count(4)
        choose()
        expect(page.locator(".provinceCard.canControl")).to_have_count(1)
        expect(page.locator(".provinceCard.canControl")).to_contain_text("星岚")
        page.locator(".provinceChoices [data-area=A3]").get_by_role("button", name="查看星岚电网").click()
        scope("北电入城", "星岚协同调度")
        expect(page.locator(".deviceHero")).to_contain_text("科创燃机")
        shot("north")
        button("星岚区域任务")
        expect(page.locator(".course.pick")).to_have_attribute("data-course", "downtown")
        button("关闭")
        scope("北电入城", "星岚协同调度")
        select_course("loop")
        expect(page.locator("[data-emphasis=focus]")).to_have_count(3)
        choose()
        expect(page.locator(".provinceCard.canControl")).to_have_count(0)
        button("关闭")
        button("全网拓扑")
        expect(page.locator(".networkCanvas")).to_have_attribute("data-buses", "50000")
        expect(page.locator(".atlasDrill")).to_have_count(0)
        assert not errors, errors
        print(
            json.dumps(
                {
                    "target": target,
                    "provinces": 8,
                    "coordinated": ["A0", "A3", None],
                    "saved": 30,
                    "errors": errors,
                }
            )
        )
    except Exception:
        print("FAILED", page.locator("body").inner_text()[-530:], errors)
        page.screenshot(path=out / "failed.png")
        raise
    finally:
        browser.close()
