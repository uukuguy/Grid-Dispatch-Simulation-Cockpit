"""Exercise synthetic small-signal views using only public controls."""

import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
out = Path(os.getenv("SHOTS", "var/swing"))
out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN", has_touch=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    expect.set_options(timeout=45000)
    page.set_default_timeout(60000)
    url = target
    if target == "offline":
        url = "http://127.0.0.1:4521/"
        page.route(
            url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8")
        )
        ctx.set_offline(True)

    def btn(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def grab(name):
        page.evaluate(
            "async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))}"
        )
        page.wait_for_timeout(200)
        page.screenshot(path=out / (name + ".png"))

    def seek(sample):
        tick = page.get_by_label("振荡回放时刻")
        tick.fill(str(sample))
        expect(tick).to_have_value(str(sample))
        expect(page.get_by_role("button", name="播放振荡回放")).to_be_visible()

    try:
        page.goto(url)
        open_harbor(page)
        expect(page.locator(".mapNode").first).to_be_visible()
        btn("振荡传播")
        expect(page.locator(".wavePin")).to_have_count(9)
        expect(page.get_by_role("button", name="持续激励")).to_have_attribute("aria-pressed", "true")
        expect(page.locator(".waveLegend")).to_contain_text("mHz")
        expect(page.locator(".waveLegend")).to_contain_text("MW")
        seek(0)
        expect(page.locator(".sourceCrest")).to_have_count(0)
        initial_edges = page.locator(".wavePower").evaluate_all("els=>els.map(e=>e.getAttribute('stroke'))")
        seek(215)
        expect(page.locator(".sourceCrest").first).to_be_visible()
        expect(page.locator(".wavefronts")).to_have_attribute("data-origin", "B2")
        assert (
            len(set(page.locator(".waveAmplitude").evaluate_all("els=>els.map(e=>e.getAttribute('fill'))")))
            > 2
        )
        assert initial_edges != page.locator(".wavePower").evaluate_all(
            "els=>els.map(e=>e.getAttribute('stroke'))"
        )

        def radius():
            return {
                int(x): float(r)
                for x, r in page.locator(".sourceCrest").evaluate_all(
                    """els=>els.map(e=>[e.dataset.tick,e.querySelector('.crestLine').getAttribute('r')])"""
                )
            }

        rings = radius()
        grab("source")
        assert radius() == rings
        seek(222)
        updated = radius()
        assert any(updated.get(t, 0) > r for t, r in rings.items())
        seek(215)
        assert rings == radius()
        btn("源站波纹")
        expect(page.locator(".wavefronts")).to_have_count(0)
        expect(page.locator(".wavePin")).to_have_count(9)
        btn("源站波纹")
        assert rings == radius()
        seek(900)
        expect(page.locator(".sourceCrest").first).to_be_visible()
        btn("8 秒切除")
        seek(760)
        grab("ringdown")
        btn("短时扰动")
        seek(33)
        btn("下一采样点")
        expect(page.get_by_label("振荡回放时刻")).to_have_value("34")
        btn("星湾城区频差曲线")
        expect(page.locator(".traceKey")).to_contain_text("星湾城区")
        grab("harbor")
        btn("湾枢线振荡功率")
        expect(page.locator(".traceKey")).to_contain_text("MW")
        grab("corridor")
        btn("关闭")
        expect(page.locator(".simClock strong")).to_have_text("19:30:00")
        btn("演练中心")
        page.locator(".nationalRoute").click()
        btn("载入演练")
        expect(page.locator(".province")).to_have_count(8)
        page.keyboard.press("o")
        expect(page.locator(".wavePin")).to_have_count(8)
        expect(page.locator(".waveEdge")).to_have_count(12)
        seek(169)
        grab("national")
        btn("持续激励")
        page.get_by_label("激励频率").select_option("0.625")
        page.get_by_label("振荡扰动源").select_option("U6")
        page.get_by_label("等值阻尼").select_option("weak")
        seek(114)
        expect(page.locator(".waveOrigin")).to_contain_text("雪原")
        expect(page.locator(".wavefronts")).to_have_attribute("data-origin", "U6")
        assert len(radius()) >= 2

        for w, h in [(1440, 900), (1280, 720), (390, 844), (320, 740)]:
            page.set_viewport_size({"width": w, "height": h})
            grab("drive" + str(w))
            for selector in [".waves", ".topbar"]:
                assert page.locator(selector).evaluate("e=>e.scrollWidth<=e.clientWidth+1"), (w, selector)
        page.set_viewport_size({"width": 1440, "height": 900})
        for i, n in enumerate([9, 10, 12, 14, 11, 13, 8, 15]):
            page.get_by_label("振荡观测范围").select_option("A" + str(i))
            expect(page.locator(".wavePin")).to_have_count(n)
            seek(192)
            expect(page.locator(".sourceCrest").first).to_be_visible()
            expect(page.locator(".wavefronts")).to_have_attribute(
                "data-origin", page.get_by_label("振荡扰动源").input_value()
            )
            expect(page.locator(".waveStations button")).to_have_count(n)
            if i in [1, 3, 5, 6, 7]:
                grab("region" + str(i))
            assert "NaN" not in page.locator(".waves").inner_text()
        btn("关闭")
        expect(page.locator(".simClock strong")).to_have_text("19:30:00")
        btn("查看雪原省网")
        btn("振荡传播")
        expect(page.get_by_label("振荡观测范围")).to_have_value("A6")
        btn("山口备用线振荡功率")
        expect(page.locator(".traceKey")).to_contain_text("未投入")
        assert not errors, errors
        print(
            "8 provincial station views, national, local, time scrub, signal selection and topology isolation passed.",
            flush=True,
        )
    except Exception:
        print("FAILED", errors, page.locator("body").inner_text()[-520:], flush=True)
        page.screenshot(path=out / "failed.png")
        raise
    finally:
        b.close()
