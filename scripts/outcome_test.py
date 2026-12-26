"""Exercise earned, lost and restored stars through the public controls only.

Use a clean profile. Pass a hosted root URL, file for direct file access, or omit it for the offline trial.
No writes to a server and no access to the user's data.
"""

import base64
import json
import os
import sys
from pathlib import Path

from play_trial import offline_url
from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.getenv("SHOTS", "var/outcomes"))
out.mkdir(exist_ok=True, parents=True)
errors = []
with sync_playwright() as pw:
    browser = (
        pw.firefox.launch()
        if os.getenv("BROWSER") == "firefox"
        else pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    )
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 900},
        locale="zh-CN",
        reduced_motion="reduce",
        has_touch=True,
        accept_downloads=True,
    )
    page = ctx.new_page()
    press_camera = ctx.new_cdp_session(page) if os.getenv("PRESS_SHOTS") == "1" else None
    page.on("pageerror", lambda e: errors.append(str(e)))
    expect.set_options(timeout=30000)
    page.set_default_timeout(35000)
    ribbon = page.locator(".missionRibbon")
    banner = page.locator(".resultBanner")

    def button(label):
        return page.get_by_role("button", name=label, exact=True).first

    def press(label):
        button(label).click()
        page.locator(".loadingBar").wait_for(state="detached")

    def resize(w=1440, h=900):
        page.set_viewport_size({"width": w, "height": h})
        page.evaluate("async () => {await document.fonts.ready; await new Promise(requestAnimationFrame)}")

    def shot(name):
        page.screenshot(path=out / (name + ".png"))
        if press_camera and name.removesuffix("-en") in {"guide", "clear", "scores"}:
            page.mouse.move(1, 1)
            page.evaluate(
                "async () => {await document.fonts.ready; await new Promise(requestAnimationFrame)}"
            )
            data = press_camera.send("Page.captureScreenshot", {"format": "webp", "quality": 93})
            (out / (name + ".webp")).write_bytes(base64.b64decode(data["data"]))
        assert not errors, errors

    def english_check(name):
        layer = page.locator("dialog[open]").last
        switch = (
            layer.locator(".languageSwitch") if layer.count() else page.locator("header .languageSwitch")
        )
        switch.click()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        shot(name + "-en")
        missing = page.evaluate(r"""() => {
          const root = [...document.querySelectorAll('dialog[open]')].at(-1) || document.querySelector('#root')
          const bad = new Set()
          for(const el of root.querySelectorAll('*')) {
            if(el.closest('[translate=no],[hidden]')) continue
            const strings=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent)
            for (const key of ['title','aria-label','aria-valuetext']) strings.push(el.getAttribute(key))
            for (const s of strings) if(s && /\p{Script=Han}/u.test(s)) bad.add(s)
          }
          return [...bad]
        }""")
        if missing:
            errors.append([name, missing[:12]])
        switch.click()
        expect(page.locator("html")).to_have_attribute("lang", "zh-CN")

    def sizes(name):
        for w, h in [
            (320, 568),
            (390, 844),
            (620, 720),
            (701, 650),
            (844, 390),
            (970, 720),
            (984, 641),
            (1030, 768),
            (1180, 820),
            (1280, 720),
            (1440, 900),
        ]:
            resize(w, h)
            issue = ribbon.evaluate("""r=>{
               const a=r.getBoundingClientRect()
               const p=r.parentElement.getBoundingClientRect()
               const hit=document.elementFromPoint(a.left+a.width*.5,a.top+a.height*.5)
               return !r.contains(hit) || a.right > p.right+1 || r.scrollWidth > r.clientWidth + 2
                 ? [a.x,a.y,a.width,r.scrollWidth,hit?.className] : null
            }""")
            if issue:
                errors.append((name, w, h, issue))
            if w in (390, 1440) or issue:
                page.screenshot(path=out / f"{name}-{w}.png")

    def incident():
        press("演练中心")
        press("应急挑战")
        page.locator("[data-incident=alert-isles]").click()
        page.get_by_label("挑战局号").fill("20261224")
        expect(page.locator(".winTag:visible")).to_contain_text("三星通关")
        press("接管现场")
        expect(page.locator(".missionMain h2")).to_have_text("灯塔熄灭")
        expect(ribbon).to_have_attribute("data-state", "active")
        expect(page.locator(".riskClock")).to_contain_text("0/24")

    def finish_automatically():
        for _ in range(20):
            if button("演练报告").is_visible():
                break
            press("值守")
        expect(button("演练报告")).to_be_visible()
        ribbon.click()
        expect(banner).to_be_visible()

    def evidence():
        with page.expect_download() as event:
            press("导出 JSON")
        report = json.loads(event.value.path().read_bytes())
        actual = page.locator(".scores strong").all_inner_texts()
        expected = [
            "—" if n is None else str(n) + ("%" if key == "recovery" else "")
            for key, n in report["scores"].items()
        ]
        assert actual == expected, (actual, expected)
        assert int(report["mission"]["stars"]) == page.locator(".starCriteria [data-state=earned]").count()
        return report

    try:
        if target == "file":
            ctx.set_offline(True)
            target = Path("release/index.html").resolve().as_uri()
        page.goto(offline_url(page, 4751) if target == "offline" else target, wait_until="commit")
        expect(ribbon).to_contain_text("三星通关条件")
        expect(page.locator(".taskPrompt")).to_contain_text("180.0 MW")
        expect(page.locator(".taskPrompt")).to_contain_text("340 MW")
        sizes("start")
        ribbon.click()
        expect(page.locator(".winRule")).to_contain_text("提前结束")
        expect(page.locator(".goalNow")).to_contain_text("云港增发")
        shot("guide")
        page.locator(".ruleNotes summary").click()
        expect(page.locator(".ruleNotes")).to_contain_text("TR-03")
        english_check("rules")
        page.locator(".ruleNotes summary").click()
        english_check("guide")
        resize(390, 844)
        shot("phone-guide")
        resize()
        press("保持暂停")
        press("结束演练")
        expect(page.locator(".shiftWarning")).to_contain_text("未通关")
        english_check("warning")
        press("确认结束")
        expect(banner).to_contain_text("未通关 · 提前结束")
        expect(page.locator(".scores strong").first).to_have_text("—")
        assert evidence()["elapsed"] == 0
        page.locator(".scoreDetails summary").click()
        english_check("early")
        press("同题再练")
        expect(page.locator(".simClock")).to_contain_text("分支练习")
        expect(ribbon).to_have_attribute("data-state", "active")
        print("Early end, unscored items and a separate retry OK", flush=True)

        incident()
        sizes("incident")
        press("值守")
        expect(page.locator(".riskClock")).to_contain_text("24/24")
        expect(ribbon).to_have_attribute("data-state", "active")
        press("值守")
        expect(ribbon).to_have_attribute("data-state", "locked")
        ribbon.click()
        expect(page.locator(".missReasons")).to_contain_text("风险超时")
        english_check("locked")
        press("关闭")
        finish_automatically()
        expect(banner).to_contain_text("未通关 · 已到时")
        expect(page.locator(".missReasons")).to_contain_text("首个扰动未按时确认")
        expect(page.locator(".missReasons")).to_contain_text("风险超时")
        report = evidence()
        assert report["mission"]["stars"] == 0
        shot("incomplete")
        page.locator(".scoreDetails summary").click()
        expect(page.locator(".scoreDetails")).to_contain_text("TR-03")
        english_check("incomplete")
        page.locator(".scoreDetails summary").click()
        press("查看差距")
        lost = page.locator(".missReasons li").filter(has_text="风险超时").locator("button")
        lost.click()
        expect(page.locator(".playback")).to_be_visible()
        lost_at = report["mission"]["handover"]["riskExceeded"]
        expect(page.locator(".playback input")).to_have_value(str(lost_at["v"]))
        expect(ribbon).to_have_attribute("data-state", "locked")
        press("查看报告")
        press("关闭")
        print("Missed handover, rule evidence and replay to first overrun OK", flush=True)

        incident()
        page.locator("[data-link=L57]").click()
        press("合闸")
        press("复核")
        press("核对首令")
        page.get_by_placeholder("如 YG-001").fill("TEST-01")
        page.get_by_placeholder("记录处置意图").fill("恢复离岛供电")
        press("确认下令")
        page.locator(".skip").click()
        expect(page.locator(".simClock strong")).to_have_text("19:31:12")
        expect(ribbon.locator(".starStep").nth(1)).to_have_attribute("data-state", "earned")
        expect(ribbon.locator(".starStep").first).to_have_attribute("data-state", "pending")
        expect(page.locator(".missionMain .practiceStars svg.lit:nth-child(2)")).to_have_count(1)
        page.locator("[data-link=L107]").click()
        press("确认告警")
        expect(ribbon).to_have_attribute("data-state", "ready")
        press("值守")
        expect(ribbon).to_have_attribute("data-state", "active")
        expect(page.locator(".taskPrompt")).to_contain_text("遥测")
        expect(ribbon.locator(".starStep").nth(1)).to_have_attribute("data-state", "pending")
        finish_automatically()
        expect(banner).to_have_attribute("data-state", "cleared")
        expect(banner).to_contain_text("已通关")
        expect(page.locator(".missionReview")).to_have_attribute("data-state", "cleared")
        expect(page.locator(".missReasons")).to_have_count(0)
        r = evidence()
        assert r["mission"]["stars"] == 3 and r["scores"]["safety"] < 100
        expect(page.locator(".scores > div").first).to_contain_text("失供 2 s")
        expect(page.locator(".report .toast")).to_have_count(0)
        shot("clear")
        english_check("clear")
        page.locator(".scoreDetails summary").click()
        expect(page.locator(".scoreDetails li")).to_have_count(5)
        expect(page.locator(".scoreDetails")).to_contain_text("100 ×")
        shot("scores")
        english_check("scores")
        resize(390, 844)
        page.locator(".scoreDetails summary").click()
        page.locator(".resultBanner").evaluate("e=>e.closest('dialog').scrollTop=0")
        shot("phone-report")
        press("关闭")
        page.reload()
        expect(ribbon).to_have_attribute("data-state", "cleared")
        ribbon.tap()
        expect(banner).to_have_attribute("data-state", "cleared")
        print("Second star earned first, telemetry reset, recovery and archived clear OK", flush=True)
        assert not errors, errors
    except Exception:
        print(page.locator("body").inner_text()[-600:], errors, flush=True)
        page.screenshot(path=out / "failure.png")
        raise
    finally:
        browser.close()
