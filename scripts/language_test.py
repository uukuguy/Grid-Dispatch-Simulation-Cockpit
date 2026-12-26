"""Exercise the language boundary in a clean, isolated trial profile.

Use no argument for disconnected Chromium, file for a direct local file,
or pass the root URL of a static deployment. Set BROWSER=firefox for Gecko.
The optional SHOTS folder holds unmodified captures for visual review.
"""

import json
import os
import sys
from pathlib import Path

from play_trial import offline_url, open_harbor
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "offline"
target = os.getenv("SHOTS")
if target:
    Path(target).mkdir(parents=True, exist_ok=True)

# Include SVG titles and accessibility text. Ignore only the language switch
# itself, literal player text and internal IDs that are never displayed.
han = r"""() => {
  const top = [...document.querySelectorAll('dialog[open]')].at(-1) || document.querySelector('#root')
  const bad = new Set()
  for (const node of [top,...top.querySelectorAll('*')]) {
    if (node.closest('[translate=no],[hidden]')) continue
    const strings = [...node.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent)
    for (const attr of ['title','aria-label','aria-valuetext','alt','placeholder'])
      strings.push(node.getAttribute(attr))
    for (const s of strings) if(s && /\p{Script=Han}/u.test(s)) bad.add(s)
  }
  return [...bad]
}"""

with sync_playwright() as pw:
    engine = os.getenv("BROWSER", "chromium")
    browser = (
        pw.firefox.launch()
        if engine == "firefox"
        else pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    )
    context = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    page = context.new_page()
    page.set_default_timeout(30000)
    expect.set_options(timeout=30000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request", lambda req: errors.append(req.url) if req.url.startswith("https://github.com/") else None
    )
    offline = url in ("offline", "file")
    if url == "file":
        url = Path("release/index.html").resolve().as_uri()
        context.set_offline(True)
    elif offline:
        url = offline_url(page, 4944)
    page.add_init_script("""(() => {
      const fill = CanvasRenderingContext2D.prototype.fillText
      window.mapTexts = []
      CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
        if (this.canvas.matches('.networkCanvas')) window.mapTexts.push(text)
        return fill.call(this, text, ...args)
      }
    })()""")

    def inspect(name):
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(180)
        if target:
            page.screenshot(path=Path(target) / (name + ".png"))
        missing = page.evaluate(han)
        assert not missing, (name, missing[:12])
        assert not errors, errors
        print(name, "OK", flush=True)

    def btn(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def switch(language, dialog=False):
        selector = "dialog[open] .languageSwitch" if dialog else ".topbar .languageSwitch"
        page.locator(selector).last.click()
        expect(page.locator("html")).to_have_attribute("lang", language)

    def escape():
        page.keyboard.press("Escape")

    def snapshot():
        with page.expect_download() as pending:
            page.locator(".saveControls button").first.click()
        return json.loads(pending.value.path().read_bytes())

    try:
        page.goto(url)
        expect(page.locator(".province")).to_have_count(8)
        link = page.locator("header .repoLink")
        expect(link).to_have_attribute("href", "https://github.com/uukuguy/Tidal-Grid")
        expect(link).to_have_attribute("target", "_blank")
        expect(link).to_have_attribute("rel", "noopener noreferrer")
        key = page.evaluate("localStorage.getItem('tide-file')")
        assert key
        btn("全网拓扑")
        expect(page.locator(".networkCanvas")).to_have_attribute("data-buses", "50000")
        page.wait_for_function("window.mapTexts.includes('云港')")
        page.evaluate("window.mapTexts.length = 0")
        switch("en")
        page.wait_for_function("window.mapTexts.includes('Yungang')")
        inspect("full-grid")
        btn("Overview")
        expect(page.locator(".province")).to_have_count(8)
        inspect("national")
        expect(page.locator(".gridIdentity")).to_contain_text("System Dispatch")
        btn("Regions")
        expect(page.locator(".provinceChoices section")).to_have_count(8)
        inspect("region-map")
        escape()
        btn("Training")
        expect(page.locator(".nationalRoute")).to_contain_text("System Dispatch")
        expect(page.locator(".deskCaption")).to_contain_text("Regional Dispatch")
        expect(page.locator('[data-model="county"]')).to_contain_text("Linhai Local Dispatch")
        inspect("roles")
        page.locator('[data-model="county"]').click()
        inspect("local-dispatch")
        page.locator('[data-model="ridge"]').click()
        page.locator(".subjectSwitch button").last.click()
        page.locator('[data-course="whiteout"]').click()
        page.locator(".briefStages:visible").click()
        expect(page.locator(".guideSteps li")).to_have_count(11)
        inspect("stages")
        switch("zh-CN", True)
        expect(page.locator(".stageGuide h2")).to_have_text("白障封关")
        switch("en", True)
        expect(page.locator(".stageGuide h2")).to_have_text("Whiteout")
        escape()
        btn("Emergencies")
        page.locator('[data-incident="alert-ridge"]').click()
        expect(page.locator(".crisisCards button")).to_have_count(9)
        page.set_viewport_size({"width": 390, "height": 844})
        inspect("phone-emergency")
        escape()
        link.click(trial=True)
        page.locator(".topbar .languageSwitch").click(trial=True)
        inspect("phone")
        page.set_viewport_size({"width": 1440, "height": 900})
        btn("Oscillations")
        page.get_by_label("Wave replay time", exact=True).fill("215")
        inspect("waves")
        switch("zh-CN", True)
        expect(page.get_by_label("振荡回放时刻")).to_have_value("215")
        expect(page.locator(".waveSvg")).to_contain_text("云港")
        switch("en", True)
        expect(page.locator(".waveSvg")).to_contain_text("Yungang")
        escape()
        page.keyboard.press("/")
        page.locator(".searchBox input").fill("glacier hydro")
        expect(page.locator(".searchList button").first).to_contain_text("Glacier Hydro")
        inspect("search")
        escape()
        assert key == page.evaluate("localStorage.getItem('tide-file')")
        switch("zh-CN")
        open_harbor(page)
        expect(page.locator(".gridIdentity")).to_contain_text("云港区域调度席")
        page.locator(".skip").click()
        for _ in range(3):
            btn("单步 +5s")
        page.locator(".incident").click()
        btn("确认告警")
        page.locator(".loadingBar").wait_for(state="detached")
        page.locator('[data-link="L58"]').click()
        btn("合闸")
        switch("en")
        for label, output in (("A", "244"), ("B", "238")):
            btn("Plan " + label)
            page.locator('[data-generator="G2"] .nodeBox').click()
            page.get_by_label("Setpoint", exact=True).fill(output)
            btn("Add to plan")
            page.locator(".study").click()
            expect(page.locator(".simulated")).to_contain_text("Preview " + label)
            inspect("overlay-" + label)
        btn("Compare plans")
        expect(page.locator(".forecast")).to_have_count(2)
        page.get_by_label("Preview time", exact=True).fill("14")
        inspect("compare")
        lines = page.locator(".studySeries").evaluate_all("els => els.map(e => e.getAttribute('d'))")
        assert len(lines) == 2 and lines[0] != lines[1]
        switch("zh-CN", True)
        expect(page.get_by_label("推演过程时刻")).to_have_value("14")
        expect(page.locator(".studyTrace")).to_contain_text("过程对比")
        assert lines == page.locator(".studySeries").evaluate_all(
            "els => els.map(e => e.getAttribute('d'))"
        )
        escape()
        btn("复盘档案")
        before = snapshot()
        switch("en", True)
        inspect("archive")
        after = snapshot()
        assert before["record"]["shifts"] == after["record"]["shifts"]
        assert before["record"]["last"] == after["record"]["last"]
        assert before["desks"] == after["desks"]
        page.reload()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        expect(page.locator(".missionMain h2")).to_have_text("Power the Bay")
        expect(page.locator(".simClock strong")).to_have_text("19:30:45")
        expect(page.locator(".planCard")).to_contain_text("238")
        btn("Plan A")
        expect(page.locator(".planCard")).to_have_count(2)
        btn("Review")
        btn("Review first order")
        page.get_by_placeholder("e.g. YG-001").fill("L10N-001")
        page.get_by_placeholder("Explain your intent").fill("恢复供电")
        switch("zh-CN", True)
        expect(page.get_by_placeholder("记录处置意图")).to_have_value("恢复供电")
        switch("en", True)
        btn("Issue order")
        expect(page.locator(".simClock strong")).to_have_text("19:30:47")
        btn("End shift")
        page.locator("dialog[open]").last.get_by_role("button", name="End shift", exact=True).click()
        expect(page.locator("dialog.report")).to_be_visible()
        inspect("report")
        btn("Order impact")
        expect(page.locator("dialog.report")).to_contain_text("恢复供电")
        inspect("effects")
        if not offline:
            page.goto(url + "?view=emergency&lang=zh")
            expect(page.locator("dialog.emergency")).to_be_visible()
            expect(page.locator("html")).to_have_attribute("lang", "zh-CN")
            switch("en", True)
            page.reload()
            expect(page.locator("html")).to_have_attribute("lang", "en")
            expect(page.locator(".missionMain h2")).to_have_text("Power the Bay")
            assert "view=" not in page.url
    except Exception:
        print(page.locator("body").inner_text()[-650:], errors, flush=True)
        if target:
            page.screenshot(path=Path(target) / "failed.png")
        raise
    finally:
        browser.close()
