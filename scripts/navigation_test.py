"""Verify global vs desk-only navigation, draft continuity, pause and joint-grid duty in a real browser."""

import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.getenv("SHOTS", "var/navigation"))
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 900}, reduced_motion="reduce", locale="zh-CN"
    )
    page = ctx.new_page()
    page.set_default_timeout(60000)
    expect.set_options(timeout=45000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    if target == "offline":
        target = "http://127.0.0.1:4877/"
        page.route(
            target,
            lambda route: route.fulfill(path="release/index.html", content_type="text/html; charset=utf-8"),
        )
        ctx.set_offline(True)

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def click(label):
        button(label).click()

    def size(w, h):
        page.set_viewport_size({"width": w, "height": h})

    def shot(name):
        page.evaluate("async()=>{await document.fonts.ready;await new Promise(requestAnimationFrame)}")
        page.screenshot(path=out / (name + ".png"))
        result = page.locator(
            ".topbar,dialog:visible,.centerScroll:visible,.quickList:visible"
        ).evaluate_all(
            """els=>els.flatMap(e=>e.scrollWidth>e.clientWidth+2?[[e.className,e.scrollWidth,e.clientWidth]]:[])"""
        )
        assert not result, (name, result)

    try:
        page.goto(target)
        open_harbor(page)
        expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
        expect(page.locator(".gridIdentity")).to_contain_text("云港沿海电网")
        expect(page.locator(".gridIdentity")).to_contain_text("2,304")
        expect(page.locator(".gridIdentity:is(button,a,[role='button'],[tabindex])")).to_have_count(0)
        page.locator(".gridIdentity").click()
        expect(page.locator("dialog")).to_have_count(0)
        expect(button("演练中心")).to_have_count(1)
        expect(button("调度驾驶舱")).to_be_disabled()
        shot("cockpit")
        click("开始运行")
        expect(button("暂停")).to_be_visible()
        click("演练中心")
        center = page.locator("dialog.trainingCenter")
        expect(center).to_have_count(1)
        expect(center.locator(".eyebrow")).to_contain_text("已暂停")
        frozen = page.locator(".simClock strong").inner_text()
        expect(center.locator(".desk")).to_have_count(8)
        expect(center.locator(".trainingModes [data-page=library]")).to_contain_text("93")
        expect(center.locator(".trainingModes [data-page=emergency]")).to_contain_text("9")
        shot("academy")
        for w, h in [(320, 640), (390, 844), (844, 390), (1024, 768), (1280, 720)]:
            size(w, h)
            shot("academy" + str(w))
            expect(button("载入演练")).to_be_in_viewport()
            expect(button("应急挑战")).to_be_in_viewport()
        click("雪原区域调度席")
        page.locator("[data-course=mirror]").click()
        page.locator(".trainingOptions input").fill("47832")
        click("极限")
        page.locator(".academyOptions .radioSet button").last.click()
        shot("joint")
        click("应急挑战")
        page.locator("[data-incident=alert-plains]").click()
        page.get_by_label("挑战局号").fill("66")
        images = page.locator(".crisisCards img")
        expect(images).to_have_count(9)
        images.evaluate_all("async a=>{await Promise.all(a.map(i=>i.decode()))}")
        shot("incidents")
        size(390, 844)
        shot("incidents390")
        click("故障编排")
        field = page.get_by_role("group", name="事件 1").get_by_label("触发 / 秒")
        field.fill("18")
        click("添加事件")
        shot("program390")
        size(1440, 900)
        shot("program")
        click("应急挑战")
        expect(page.get_by_label("挑战局号")).to_have_value("66")
        expect(page.locator(".crisisBrief h3")).to_have_text("沙墙压境")
        click("故障编排")
        expect(field).to_have_value("18")
        expect(page.locator(".programRow")).to_have_count(2)
        click("席位任务")
        expect(page.locator(".trainingOptions input")).to_have_value("47832")
        expect(page.locator(".course.pick")).to_have_attribute("data-course", "mirror")
        expect(page.locator(".chosenTask:visible")).to_contain_text("50,000")
        expect(page.locator(".chosenTask:visible")).to_contain_text("极限")
        page.keyboard.press("Escape")
        expect(page.locator("dialog")).to_have_count(0)
        expect(page.locator(".simClock strong")).to_have_text(frozen)
        expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
        expect(button("演练中心")).to_be_focused()
        for w, h in [(320, 640), (390, 844), (844, 390), (1280, 720)]:
            size(w, h)
            expect(button("演练中心")).to_be_in_viewport()
            shot("cockpit" + str(w))
        click("切换任务")
        expect(page.locator("dialog.quickSwitch")).to_have_count(1)
        expect(page.locator(".desk,.nationalRoute,.trainingModes")).to_have_count(0)
        expect(button("载入任务")).to_be_disabled()
        page.locator("[data-lesson=quay]").click()
        shot("quick")
        size(390, 844)
        shot("quick390")
        size(320, 640)
        shot("quick320")
        click("关闭")
        expect(page.locator(".simClock strong")).to_have_text(frozen)
        size(1440, 900)
        click("演练中心")
        click("雪原区域调度席")
        page.locator("[data-course=mirror]").click()
        click("极限")
        page.locator(".academyOptions .radioSet button").last.click()
        click("载入演练")
        expect(page.locator(".missionMain h2")).to_have_text("镜场覆雪")
        click("切换任务")
        expect(page.locator(".quickList button")).to_have_count(11)
        expect(page.locator(".quickSwitch")).to_contain_text("雪原区域调度席")
        expect(page.locator(".quickSwitch")).to_contain_text("极限档")
        expect(page.locator("[data-lesson=mirror]")).to_be_disabled()
        page.locator("[data-lesson=ice]").click()
        shot("quickJoint")
        click("载入任务")
        expect(page.locator(".missionMain h2")).to_have_text("冰河南线")
        expect(page.locator(".missionTitle")).to_contain_text("雪原区域调度席")
        expect(page.locator(".gridIdentity")).to_contain_text("50,000")
        expect(page.locator(".missionMain .tierTag")).to_contain_text("极限")
        shot("ridge")
        click("复盘档案")
        expect(page.locator(".archive")).to_contain_text("镜场覆雪")
        expect(page.locator(".archive")).to_contain_text("海湾保供")
        assert not errors, errors
        print(
            "OK single navigation, paused clock, three drafts, 9 images, mobile, desk-only switch, 50k joint expert preserved"
        )
    except Exception:
        print(errors, page.locator("body").inner_text()[-500:], flush=True)
        page.screenshot(path=out / "failed.png")
        raise
    finally:
        browser.close()
