"""Check modal continuity and stationary scenes with regular motion enabled.

Use an isolated profile on the browser trial. Never run against a production
training service. 'file' uses Firefox, 'offline' uses disconnected Chromium.
Set DIALOG_HOLD_SECONDS=60 to also observe a phone-sized 50k-bus view for a minute.
"""

import os
import sys
from pathlib import Path
from time import monotonic

from play_trial import offline_url, open_harbor
from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
hold = int(os.getenv("DIALOG_HOLD_SECONDS", "0"))
out = Path(os.getenv("SHOTS", "var/dialogs"))
out.mkdir(exist_ok=True, parents=True)

# Observe every paint opportunity, including the period before an assertion
# sees the next dialog. A screenshot of the final state alone misses flashes.
observe = """() => {
  const atlas = document.querySelector('.networkCanvas')
  const s = window.dialogTrace = {frames:0, gap:0, translucent:0, redraws:0, offsets:[], moves:0}
  if (atlas) {
    s.watch = new MutationObserver(ms => s.redraws += ms.length)
    s.watch.observe(atlas,{attributes:true, attributeFilter:['data-buses']})
  }
  function frame() {
    s.frames++
    const d = [...document.querySelectorAll('dialog[open]')].at(-1)
    if (!d) s.gap++
    else {
      const css = getComputedStyle(d)
      if (css.opacity !== '1' || css.visibility !== 'visible' || !d.offsetWidth) s.translucent++
      const r = d.getBoundingClientRect()
      const box = [r.x,r.y,r.width,r.height].join(',')
      if (s.box && s.box !== box) s.moves++
      s.box = box
      const list = d.querySelector('.centerScroll')
      if (list && s.offsets.at(-1) !== list.scrollTop) s.offsets.push(list.scrollTop)
    }
    s.raf = requestAnimationFrame(frame)
  }
  frame()
}"""
finish = """() => {
  const s = window.dialogTrace
  cancelAnimationFrame(s.raf)
  s.watch?.disconnect()
  delete window.dialogTrace
  return {frames:s.frames, gap:s.gap, translucent:s.translucent, redraws:s.redraws,
          moves:s.moves, offsets:s.offsets}
}"""

with sync_playwright() as pw:
    direct = target == "file"
    browser = (
        pw.firefox.launch()
        if direct
        else pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    )
    page = browser.new_page(
        viewport={"width": 1440, "height": 900},
        locale="zh-CN",
        reduced_motion="no-preference",
        has_touch=hold > 0,
    )
    page.set_default_timeout(60000)
    expect.set_options(timeout=60000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    if direct:
        target = Path("release/index.html").resolve().as_uri()
        page.context.set_offline(True)
    elif target == "offline":
        target = offline_url(page, 4986)
    page.goto(target)

    def button(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def escape(remaining=0):
        page.keyboard.press("Escape")
        expect(page.locator("dialog[open]")).to_have_count(remaining)

    def check(name, continuous=False):
        page.evaluate("()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok())))")
        trace = page.evaluate(finish)
        assert trace["frames"] > 1 and trace["translucent"] == 0, (name, trace)
        if continuous:
            assert trace["gap"] == 0, (name, trace)
        print(name, trace, flush=True)
        return trace

    def stationary(name, seconds=0):
        page.mouse.move(4, 4)
        page.evaluate("""async () => {
            await document.fonts.ready
            await Promise.all([...document.images].filter(i=>i.offsetWidth).map(i=>i.decode()))
        }""")
        page.wait_for_timeout(500)
        # Both a selected station and the two ends of the tripped line are in the scene.
        assert page.evaluate("""()=>document.getAnimations()
            .filter(a=>['pulse','faultEcho','studyTrace','powerGesture'].includes(a.animationName))
            .every(a=>a.playState==='paused')"""), name
        page.evaluate(observe)
        first = page.screenshot(path=out / (name + ".png"))
        start = monotonic()
        # Sample across the 2.1 and 2.6 s animation cycles, then continue for
        # longer on request without retaining a video or a gallery of frames.
        delays = iter((420, 830, 1500))
        samples = 1
        while samples < 4 or monotonic() - start < seconds:
            page.wait_for_timeout(next(delays, 1230))
            current = page.screenshot()
            samples += 1
            if first != current:
                (out / (name + "-changed.png")).write_bytes(current)
                raise AssertionError(f"Idle pixels changed behind {name}")
        trace = check(name, continuous=True)
        assert trace["moves"] == trace["redraws"] == 0, (name, trace)
        print(name, samples, "identical samples in", round(monotonic() - start, 1), "s", flush=True)

    try:
        expect(page.locator(".province")).to_have_count(8)
        page.keyboard.press("g")
        expect(page.locator(".all:not(.syncing) .networkCanvas")).to_have_attribute("data-buses", "50000")
        page.wait_for_timeout(350)
        page.evaluate(observe)
        button("演练中心")
        expect(page.locator("dialog.trainingCenter")).to_be_visible()
        escape()
        assert check("atlas")["redraws"] == 0
        if hold > 0:
            page.set_viewport_size({"width": 390, "height": 844})
            button("演练中心")
            expect(page.locator("dialog.trainingCenter")).to_be_visible()
            stationary("phone-atlas", hold)
            button("应急挑战")
            stationary("phone-emergency")
            button("故障编排")
            stationary("phone-composer")
            escape()
            page.set_viewport_size({"width": 1440, "height": 900})
        page.keyboard.press("c")
        expect(page.locator("dialog.dispatch")).to_be_visible()
        page.evaluate(observe)
        button("查找下级设备")
        expect(page.locator("dialog .searchBox")).to_be_visible()
        check("search", continuous=True)
        escape()
        page.keyboard.press("g")
        expect(page.locator(".province")).to_have_count(8)

        page.set_viewport_size({"width": 360, "height": 670})
        page.evaluate(observe)
        button("演练中心")
        expect(page.locator(".centerScroll")).to_be_visible()
        page.wait_for_timeout(380)
        positions = check("phone")["offsets"]
        assert positions and min(positions) > 100 and max(positions) - min(positions) <= 2, positions
        escape()
        page.set_viewport_size({"width": 1440, "height": 900})
        open_harbor(page)
        page.locator(".skip").click()
        for _ in range(3):
            button("单步 +5s")
        expect(page.locator(".faultBeacon .echo")).to_have_count(2)
        expect(page.locator(".toast")).to_have_count(0)
        button("演练中心")
        expect(page.locator("dialog.trainingCenter")).to_be_visible()
        stationary("picker")
        page.locator(".briefStages:visible").click()
        expect(page.locator("dialog.stageGuide")).to_be_visible()
        stationary("objectives")
        escape(1)
        expect(page.locator("dialog.trainingCenter")).to_be_visible()
        escape()
        page.keyboard.press("c")
        expect(page.locator("dialog.dispatch")).to_be_visible()
        stationary("orders")
        escape()
        assert page.evaluate("""()=>document.getAnimations().some(
          a=>a.animationName==='faultEcho' && a.playState==='running')""")

        button("开始运行")
        expect(page.get_by_role("button", name="暂停", exact=True)).to_be_visible()
        page.keyboard.press("c")
        expect(page.locator("dialog.dispatch")).to_be_visible()
        clock = page.locator(".simClock strong")
        page.evaluate(observe)
        expect(clock).not_to_have_text(clock.inner_text())
        check("live", continuous=True)
        escape()
        button("暂停")
        button("结束演练")
        page.evaluate(observe)
        button("确认结束")
        expect(page.locator("dialog.report")).to_be_visible()
        check("report", continuous=True)
        escape()
        button("复盘档案")
        record = page.locator(".records [data-shift]").filter(has_text="海湾保供").first
        expect(record).to_be_visible()
        page.evaluate(observe)
        record.click()
        expect(page.locator("dialog.report")).to_be_visible()
        check("review", continuous=True)
        assert not errors, errors
        print("OK idle pixels, live updates, modal transitions, focus stack and topology")
    except Exception:
        page.screenshot(path=out / "failed.png")
        raise
    finally:
        browser.close()
