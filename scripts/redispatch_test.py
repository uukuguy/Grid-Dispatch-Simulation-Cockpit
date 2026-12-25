"""A map gesture drafts equal and opposite orders without changing the live target."""

import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.environ.get("SHOTS", "var/transfers"))
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN", has_touch=True)
    page = ctx.new_page()
    expect.set_options(timeout=18000)
    page.set_default_timeout(21000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if url == "offline":
        url = "http://127.0.0.1:4959/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)
    page.goto(url)
    open_harbor(page)

    def snap(name):
        page.wait_for_timeout(270)
        page.screenshot(path=out / (name + ".png"))

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def center(target):
        box = page.locator('[data-generator="' + target + '"] .nodeBox').bounding_box()
        return (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)

    try:
        expect(page.locator(".pairEntry")).to_be_visible()
        # Let first paint and the viewport's resize observer settle before reading centers.
        page.evaluate("async()=>{await document.fonts.ready}")
        page.locator('[data-generator="G2"] .nodeBox').click(trial=True)
        p, q = center("G2"), center("G3")
        page.mouse.move(*p)
        page.mouse.down()
        page.mouse.move(*q, steps=10)
        expect(page.locator(".powerRibbon")).to_be_visible()
        expect(page.locator(".raiseUnit")).to_have_attribute("data-generator", "G3")
        snap("drag")
        page.mouse.up()
        expect(page.locator(".redispatch")).to_be_visible()
        expect(page.get_by_label("调减机组")).to_have_value("G2")
        expect(page.get_by_label("调增机组")).to_have_value("G3")
        btn("返回调度方案")
        page.set_viewport_size({"width": 390, "height": 844})
        # Exercise actual touchscreen pointer capture, not just a synthetic click.
        panel = ctx.new_cdp_session(page)

        def touch(kind, points):
            panel.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

        page.locator('[data-generator="G2"] .nodeBox').click(trial=True)
        p, q = center("G2"), center("G3")
        touch("touchStart", [{"x": p[0], "y": p[1]}])
        for z in range(1, 9):
            fraction = z / 8
            touch(
                "touchMove", [{"x": p[0] + (q[0] - p[0]) * fraction, "y": p[1] + (q[1] - p[1]) * fraction}]
            )
        expect(page.locator(".raiseUnit")).to_have_attribute("data-generator", "G3")
        snap("touch")
        touch("touchEnd", [])
        expect(page.locator(".redispatch")).to_be_visible()
        expect(page.get_by_label("调增机组")).to_have_value("G3")
        page.set_viewport_size({"width": 1440, "height": 900})
        page.get_by_label("转移量", exact=True).fill("37")
        btn("调换执行顺序")
        snap("pair")
        for w, h in [(1280, 720), (1024, 768), (850, 395), (390, 844), (320, 690)]:
            page.set_viewport_size({"width": w, "height": h})
            snap("pair" + str(w))
            expect(page.locator(".pairGrid .primary")).to_be_in_viewport(ratio=1)
        btn("编入两令")
        expect(page.locator(".planCard")).to_have_count(2)
        expect(page.locator(".planCard").first).to_contain_text("231.0")
        expect(page.locator(".planCard").last).to_contain_text("141.0")
        expect(page.locator(".simClock strong")).to_have_text("19:30:00")
        btn("方案 B")
        btn("双机调配")
        page.get_by_label("调减机组").select_option("G2")
        page.get_by_label("调增机组").select_option("G3")
        page.get_by_label("转移量", exact=True).fill("37")
        btn("编入两令")
        page.set_viewport_size({"width": 1440, "height": 900})
        page.locator(".study").click()
        expect(page.locator(".simulated")).to_have_count(1)
        btn("方案 A")
        page.locator(".study").click()
        expect(page.locator(".simulated")).to_have_count(1)
        snap("impact")
        btn("对比方案")
        expect(page.locator(".forecast")).to_have_count(2)
        expect(page.locator(".reviewStep")).to_have_count(4)
        expect(page.locator(".studySeries")).to_have_count(2)
        page.get_by_label("推演过程指标").select_option(label="外部交换")
        cursor = page.get_by_label("推演过程时刻")
        expect(cursor).to_have_value("5")
        readings = page.locator(".readingAt b")
        early = [s.split()[1] for s in readings.all_inner_texts()]
        assert len(early) == 2 and early[0] != early[1], early
        cursor.fill("30")
        late = [s.split()[1] for s in readings.all_inner_texts()]
        assert late[0] == late[1], late
        cursor.fill("5")
        snap("orders")
        for w, h in [(1280, 720), (390, 844), (320, 690)]:
            page.set_viewport_size({"width": w, "height": h})
            page.locator(".studyTrace").scroll_into_view_if_needed()
            snap("orders" + str(w))
            assert page.locator(".planReview").evaluate("e=>e.scrollWidth<=e.clientWidth+1"), w
        assert not errors, errors
        print("Equal targets, opposite ordering, keyboard alternative, map drag, 6 sizes OK")
    except Exception:
        print(page.locator("body").inner_text()[-310:], errors)
        snap("failure")
        raise
    finally:
        browser.close()
