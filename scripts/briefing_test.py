"""Check mission previews on touch screens. Set TRIAL_LANGUAGE=en for the English run."""

import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.environ.get("SHOTS", "var/brief"))
out.mkdir(exist_ok=True, parents=True)
sizes = [
    (320, 568),
    (360, 640),
    (390, 844),
    (430, 932),
    (500, 320),
    (568, 320),
    (667, 375),
    (844, 390),
    (932, 430),
    (768, 1024),
    (1024, 690),
    (1280, 720),
    (1440, 900),
]
errors = []
english = os.getenv("TRIAL_LANGUAGE") == "en"


def copy_for_language(zh, en):
    return en if english else zh


def check_language(panel):
    if english:
        # Look at the actual text and accessible descriptions, including composite labels.
        untranslated = panel.evaluate(r"""root => [root, ...root.querySelectorAll('*')].flatMap(el => {
          if (el.closest('[translate=no],[hidden]')) return []
          const copy = [...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent)
          for (const name of ['aria-label','alt','title']) copy.push(el.getAttribute(name))
          return copy.filter(v=>v && /\p{Script=Han}/u.test(v))
        })""")
        assert not untranslated, untranslated[:4]


# A visible locator can still be under a sticky footer or clipped by its scroller.
bounds = """async () => {
 await document.fonts.ready
 await new Promise(requestAnimationFrame)
 const dialog=document.querySelector('dialog[open]')
 const visible=s=>[...dialog.querySelectorAll(s)].filter(e=>!!e.offsetWidth && !!e.offsetHeight)
 const checks=visible('.taskBrief header,.taskBrief .stageLink,.briefStages, .newShift button.primary')
 const problems=[]
 if (checks.length!==4) problems.push(['fields',checks.length])
 for(const e of checks) {
   const r=e.getBoundingClientRect()
   for (const x of [.08,.5,.89]) for(const y of [.08,.5,.92]) {
     const hit=document.elementFromPoint(r.left+r.width*x,r.top+r.height*y)
     if(!e.contains(hit)) {problems.push([e.className||e.tagName,Math.round(r.top),Math.round(r.bottom),hit?.className]);break}
   }
 }
 const heading = dialog.querySelector('.modalHead h2')?.getBoundingClientRect()
 const modes = dialog.querySelector('.trainingModes')?.getBoundingClientRect()
 if (heading && modes && heading.right>modes.left && heading.bottom>modes.top && modes.bottom>heading.top)
   problems.push(['training title hidden by navigation'])
 // Hover zooms the card artwork deliberately. Only the labels have to stay inside the card.
 for(const card of visible('.crisisCards button')){
   const box=card.getBoundingClientRect()
   for(const label of card.querySelectorAll('span,small,strong')){
     const r=label.getBoundingClientRect()
     if(r.width && (r.left < box.left-1 || r.right > box.right+1))
       problems.push([card.dataset.incident,'clipped',label.innerText])
   }
 }
 for(const e of [dialog,...visible('.centerScroll,.taskBrief,.briefStages,.quickList,.nationalRoute,.organization .desk,.trainingModes')]){
   if(e.scrollWidth > e.clientWidth+2) problems.push([e.className,'horizontal overflow',e.scrollWidth,e.clientWidth])
 }
 return problems
}"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 900}, locale="zh-CN", has_touch=True, reduced_motion="reduce"
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(60000)
    expect.set_options(timeout=45000)
    if target == "offline":
        target = "http://127.0.0.1:4867/"
        page.route(
            target, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)

    def tap(zh, en):
        page.get_by_role("button", name=copy_for_language(zh, en), exact=True).first.tap()

    def inspect(name, shot=True):
        problems = page.evaluate(bounds)
        if problems:
            print("FAIL", name, str(problems)[:200], flush=True)
            errors.append((name, problems))
        if shot or problems:
            page.screenshot(path=out / f"{name}.png")

    def size(w, h):
        page.set_viewport_size({"width": w, "height": h})

    def select(card, attribute):
        identifier = card.get_attribute(attribute)
        card.tap()
        brief = page.locator(".taskBrief:visible")
        expect(brief).to_have_attribute("data-preview", identifier)
        check_language(brief)
        check_language(card)
        expect(brief.locator("header b")).to_have_text(copy_for_language("任务简介", "Mission brief"))
        title = brief.locator("h3").inner_text()
        assert title in card.inner_text()
        assert len(brief.locator("p").inner_text()) > 8
        expect(brief.locator(".stageLink")).to_contain_text(copy_for_language("阶段目标", "Objectives"))
        assert len(brief.locator(".goalHighlights").inner_text()) > 2
        if attribute == "data-course":
            assert len(card.locator(".courseGoal").inner_text()) > 4
        expect(page.locator(".chosenTask:visible")).to_contain_text(title)
        return identifier

    def goals(shot="", keep=False):
        selected = page.locator(".taskBrief:visible")
        title = selected.locator("h3").inner_text()
        selected.locator(".briefStages").tap()
        sheet = page.locator("dialog.stageGuide")
        expect(sheet.locator("h2")).to_have_text(title)
        expect(sheet.locator(".guideStar")).to_have_count(3)
        items = sheet.locator(".guideSteps li span").all_inner_texts()
        check_language(sheet)
        assert len(items) >= 6 and items[-1] == copy_for_language(
            "满足全部条件交班", "Meet all handover criteria"
        )
        assert items[-2].startswith(copy_for_language("连续复稳", "Stable for"))
        if shot:
            page.screenshot(path=out / (shot + ".png"))
        for el in (sheet, sheet.locator(".guideColumns"), sheet.locator(".guideSteps")):
            assert el.evaluate("e=>e.scrollWidth - e.clientWidth") < 3
        for el in [sheet.locator(".guideSteps li").last, sheet.locator(".guideStar").last]:
            el.scroll_into_view_if_needed()
            assert el.evaluate(
                """e=>{let r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+20,r.bottom-6))}"""
            )
        expect(sheet.locator(".primary")).to_be_in_viewport()
        if not keep:
            sheet.get_by_role("button", name=copy_for_language("返回选择", "Back to selection")).tap()
            expect(page.locator(".briefStages:visible")).to_be_focused()
        return items

    try:
        page.goto(target, wait_until="commit")
        expect(page.locator(".province")).to_have_count(8)
        if english:
            page.locator(".topbar .languageSwitch").tap()
            expect(page.locator("html")).to_have_attribute("lang", "en")
        tap("演练中心", "Training")
        seen = set()
        for desk in [
            "union",
            "harbor",
            "valley",
            "plains",
            "metro",
            "works",
            "isles",
            "ridge",
            "flex",
            "county",
        ]:
            page.locator(
                ".nationalRoute" if desk == "union" else f".organization [data-model={desk}]"
            ).tap()
            groups = page.locator(".subjectSwitch button").all()
            if groups:
                assert [button.inner_text().splitlines()[0].split(" ")[0] for button in groups] == [
                    copy_for_language("本区专属", "Regional"),
                    copy_for_language("八区共训", "Shared"),
                    copy_for_language("综合处置", "Combined"),
                ]
            for idx, group in enumerate(groups or [None]):
                if group:
                    group.tap()
                    expect(page.locator(".course")).to_have_count([3, 5, 3][idx])
                for card in page.locator(".course").all():
                    key = select(card, "data-course")
                    assert key not in seen
                    seen.add(key)
                    inspect(key, False)
                    goals()
        assert len(seen) == 93
        print("Checked", len(seen), "desk missions", flush=True)
        tap("应急挑战", "Emergencies")
        for card in page.locator(".crisisCards button").all():
            inspect(select(card, "data-incident"), False)
            goals()
        expect(page.locator(".crisisCards button")).to_have_count(9)
        print("Checked nine emergency previews", flush=True)
        tap("席位任务", "Desk missions")
        tap("雪原区域调度席", "Snowfield Regional Dispatch")
        page.locator('.subjectSwitch [data-kind="进阶"]').tap()
        select(page.locator('[data-course="whiteout"]'), "data-course")
        tap("南屿区域调度席", "Nanyu Regional Dispatch")
        expect(page.locator(".course.pick")).to_have_attribute("data-course", "lifeline")
        tap("雪原区域调度席", "Snowfield Regional Dispatch")
        solo = goals("solo")
        tap("极限", "Expert")
        expert = goals("expert")
        assert len(expert) == len(solo) + 2 and expert[-2] != solo[-2]
        page.locator(".academyOptions .radioSet button").last.tap()
        joint = goals("joint")
        assert joint != expert and len(joint) == len(expert)
        tap("标准", "Standard")
        page.locator(".academyOptions .radioSet button").first.tap()
        for w, h in sizes:
            size(w, h)
            select(page.locator('[data-course="whiteout"]'), "data-course")
            inspect(f"snow-{w}x{h}")
            assert goals(f"steps-{w}x{h}") == solo
            tap("应急挑战", "Emergencies")
            select(page.locator('[data-incident="alert-union"]'), "data-incident")
            inspect(f"incident-{w}x{h}", w in [390, 1280])
            goals(f"incident-guide-{w}x{h}" if w == 390 else "")
            tap("席位任务", "Desk missions")
        size(390, 844)
        assert goals(keep=True) == solo
        page.locator("dialog.stageGuide .primary").tap()
        expect(page.locator(".missionMain h2")).to_have_text(copy_for_language("白障封关", "Whiteout"))
        tap("任务简报", "Briefing")
        expect(page.locator(".objectives li")).to_have_count(len(solo))
        assert (
            page.locator(".objectives li>span").evaluate_all("els=>els.map(e=>e.firstChild.textContent)")
            == solo
        )
        tap("关闭", "Close")
        tap("切换任务", "Change mission")
        for w, h in sizes:
            size(w, h)
            page.locator("[data-lesson=mirror]").tap()
            expect(page.locator(".taskBrief:visible")).to_have_attribute("data-preview", "mirror")
            inspect(f"quick-{w}x{h}", w in [390, 568])
            goals()
        assert not errors, errors[:3]
        print("OK all cards, pinned previews and launch targets on", len(sizes), "layouts", flush=True)
    except Exception:
        print(page.locator("body").inner_text()[-370:], errors[:2])
        page.screenshot(path=out / "error.png")
        raise
    finally:
        browser.close()
