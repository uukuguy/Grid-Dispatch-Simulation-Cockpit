"""Exercise the nine emergency openings and play the southern islands through verified supply."""

import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.environ.get("SHOTS", "var/crises"))
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN")
    page = ctx.new_page()
    page.set_default_timeout(45000)
    expect.set_options(timeout=35000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if url == "offline":
        url = "http://127.0.0.1:4987/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)
    page.goto(url)

    def btn(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def shot(label):
        page.evaluate("async()=>{await document.fonts.ready}")
        page.wait_for_timeout(450)
        page.screenshot(path=out / (label + ".png"))

    def resize(w, h):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(240)

    def done():
        page.locator(".loadingBar").wait_for(state="detached")

    try:
        expect(page.locator(".planning")).to_be_visible()
        btn("演练中心")
        btn("云港区域调度席")
        expect(page.locator(".course")).to_have_count(3)
        shot("academy")
        page.locator('[data-kind="共训"]').click()
        expect(page.locator(".course")).to_have_count(5)
        page.locator('[data-topic="备用接力"]').click()
        page.locator('[data-model="ridge"]').click()
        expect(page.locator(".course.pick")).to_have_attribute("data-course", "support-ridge")
        resize(1280, 720)
        shot("shared")
        btn("应急挑战")
        expect(page.locator(".crisisCards button")).to_have_count(9)
        images = page.locator(".crisisCards button > img")
        expect(images).to_have_count(9)
        # Checking only the bundle contents misses CSS data-URL length failures in the standalone build.
        assert images.evaluate_all("""async images => {
          await Promise.all(images.map(i => i.decode()))
          return new Set(images.map(i => i.currentSrc)).size === 9 &&
            images.every(i => i.naturalWidth === 576 && i.naturalHeight === 384 && i.offsetWidth > 0 && i.offsetHeight > 0 &&
              getComputedStyle(i).visibility === 'visible' && i.offsetWidth >= i.parentElement.clientWidth - 1)
        }""")
        shot("gallery1280")
        resize(390, 844)
        shot("gallery390")
        resize(1440, 900)
        shot("gallery")
        cards = json.loads(Path("data/incidents.json").read_text())
        for n, card in enumerate(cards):
            if n:
                btn("演练中心")
            page.locator('[data-incident="' + card["id"] + '"]').click()
            page.get_by_label("挑战局号").fill("20261224")
            btn("接管现场")
            expect(page.locator("dialog")).to_have_count(0)
            expect(page.locator(".missionMain h2")).to_have_text(card["title"])
            expect(page.locator(".riskClock")).to_contain_text("0/" + str(card["orders"]))
            expect(page.locator(".simClock strong")).to_have_text(f"19:30:{card['events'][0]['at']:02d}")
            expect(page.locator(".planCard")).to_have_count(0)
            expect(page.get_by_role("button", name="开始运行", exact=True)).to_be_visible()
            assert not errors, errors
            if card["model"] == "union":
                expect(page.locator(".province")).to_have_count(8)
            shot(card["model"])
            print(card["id"], page.locator(".taskPrompt").inner_text(), flush=True)
            if card["model"] != "isles":
                continue
            # Three islands plus their de-energized common hub.
            expect(page.locator(".blackout")).to_have_count(4)
            resize(390, 844)
            shot("isles390")
            resize(1440, 900)
            page.locator('[data-link="L107"]').click()
            btn("确认告警")
            done()
            expect(page.locator(".riskClock")).to_contain_text("0/4")
            page.locator('[data-link="L57"]').click()
            btn("合闸")
            page.locator(".study").click()
            expect(page.locator(".simulated")).to_be_visible()
            expect(page.locator(".mapNode .ghostLabel").first).to_contain_text("拟复电")
            shot("projected")
            btn("复核")
            btn("核对首令")
            page.get_by_placeholder("如 YG-001").fill("ISL-02")
            page.get_by_placeholder("记录处置意图").fill("核实离岛医院、城区与观测站供电")
            btn("确认下令")
            expect(page.locator(".simClock strong")).to_have_text("19:30:42")
            expect(page.locator(".blackout")).to_have_count(0)
            expect(page.locator(".riskClock")).to_contain_text("1/4")
            expect(page.locator(".riskClock")).to_contain_text("2/24")
            page.locator(".skip").click()
            expect(page.locator(".simClock strong")).to_have_text("19:31:12")
            expect(page.locator(".missionMain .stageCount")).to_have_text("6/7")
            shot("lit")
            btn("值守")
            expect(page.locator(".simClock strong")).to_have_text("19:31:20")
            expect(page.locator(".study")).to_be_disabled()
            expect(page.locator(".missionMain .stageCount")).to_have_text("6/7")
            expect(page.locator(".missionMain .stageCount.slipped")).to_be_visible()
            btn("任务简报")
            page.locator(".objectives").scroll_into_view_if_needed()
            expect(page.locator(".objectives ol li")).to_have_count(7)
            shot("recheck")
            btn("关闭")
            shot("telemetry")
            for _ in range(9):
                if page.get_by_role("button", name="演练报告", exact=True).count():
                    break
                btn("值守")
                done()
            expect(page.locator(".mission .lit")).to_have_count(3)
            btn("演练报告")
            btn("练习成果")
            expect(page.locator(".milestones.mastered")).to_be_visible()
            expect(page.locator(".objectives li[data-state=live]")).to_have_count(7)
            expect(page.get_by_title("回放首次达成 · 连续复稳 30 秒")).to_contain_text("01:12")
            shot("mastered")
            btn("关闭")
        print("OK", len(cards), "crises, 3-star recovery", errors)
    except Exception:
        print(page.locator("body").inner_text()[-480:], errors)
        shot("failure")
        raise
    finally:
        browser.close()
