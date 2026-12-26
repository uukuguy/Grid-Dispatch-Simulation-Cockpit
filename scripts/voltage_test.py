"""Exercise direct voltage, planned orders, and local continuation through the player UI."""

import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.environ.get("SHOTS", "var/voltage"))
out.mkdir(exist_ok=True, parents=True)
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 900}, locale="zh-CN", has_touch=True, reduced_motion="reduce"
    )
    page = ctx.new_page()
    page.set_default_timeout(60000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    expect.set_options(timeout=40000)
    if target == "offline":
        target = "http://127.0.0.1:4935/"
        page.route(
            target, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)

    def button(name, scope=page):
        return scope.get_by_role("button", name=name, exact=True).first

    def shot(name):
        page.evaluate(
            "async()=>{await document.fonts.ready;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)}"
        )
        page.screenshot(path=out / (name + ".png"))

    def type_value(field, value):
        field.focus()
        field.press("Control+a")
        field.press_sequentially(value)
        expect(field).to_have_value(value, timeout=2200)
        field.press("Tab")

    try:
        page.goto(target, wait_until="commit")
        open_harbor(page)
        button("单令模式").tap()
        page.locator(".mapNode[aria-label^=云岭水电站] .nodeBox").tap()
        controls = page.get_by_role("region", name="当前调度对象")
        expect(controls).to_have_attribute("data-target", "G1")
        button("电压", controls).tap()
        field = controls.get_by_label("目标值", exact=True)
        send = controls.locator(".send")
        expect(send).to_be_disabled()
        expect(field).to_have_value("1.025")
        button("提高目标", controls).click()
        expect(field).to_have_value("1.026")
        field.fill("1.045")
        expect(send).to_be_disabled()
        type_value(field, "1.032")
        expect(send).to_be_enabled()
        for w, h in [(1440, 900), (1280, 720), (390, 844), (320, 568), (844, 390), (568, 320)]:
            page.set_viewport_size({"width": w, "height": h})
            shot("control-" + str(w))
            problems = controls.evaluate("""e=>[...e.querySelectorAll('button,input')].flatMap(b=>{
                const r=b.getBoundingClientRect()
                if(!r.width || !r.height)return []
                let x=r.x+r.width/2,y=r.y+r.height/2
                const hit=document.elementFromPoint(x,y)
                return hit && b.contains(hit)?[]:[[b.getAttribute('aria-label')||b.textContent,Math.round(x),Math.round(y),hit?.className]]
            })""")
            if problems:
                errors.append((w, problems))
        page.set_viewport_size({"width": 390, "height": 844})
        send.tap()
        modal = page.locator("dialog[open]")
        expect(modal).to_contain_text("1.032 pu")
        expect(modal).to_contain_text("1.025 pu")
        page.get_by_placeholder("记录处置意图").fill("核实水电站无功余量")
        shot("confirm")
        button("确认下令").tap()
        expect(page.locator(".simClock strong")).to_have_text("19:30:02")
        expect(page.locator(".voltageInfo")).to_contain_text("1.032 pu")
        shot("measured")
        page.set_viewport_size({"width": 1440, "height": 900})
        expect(page.locator(".regulatorValues")).to_contain_text("1.032 pu")
        button("返回调度方案").click()
        button("调度指令").click()
        dispatch = page.locator("dialog.dispatch")
        dispatch.locator(".orderList button", has_text="云岭水电站").first.click()
        button("电压", dispatch).click()
        type_value(dispatch.get_by_label("目标值", exact=True), "1.028")
        shot("chooser")
        button("编入方案", dispatch).click()
        expect(page.locator(".planCard")).to_contain_text("1.028 pu")
        expect(page.locator(".simClock strong")).to_have_text("19:30:02")
        if page.locator(".trialMark").count():
            page.wait_for_function("()=>JSON.stringify(localStorage).includes('1.028')", timeout=10000)
            page.reload()
            expect(page.locator(".planCard")).to_contain_text("1.028 pu")
            expect(page.locator(".simClock strong")).to_have_text("19:30:02")
            shot("resume")
        assert not errors, errors
        print(
            "OK G1 direct setpoint, timed receipt, six control layouts, dispatch draft and local recovery"
        )
    except Exception:
        print(errors[:4], page.locator("body").inner_text()[-420:], flush=True)
        page.screenshot(path=out / "error.png")
        raise
    finally:
        browser.close()
