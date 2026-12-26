"""Verify the real canvas, scope-specific dispatch controls and full-grid navigation."""

import json
import os
import sys
from pathlib import Path

from play_trial import offline_url, open_harbor
from playwright.sync_api import expect, sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "offline"
folder = Path(os.environ.get("SHOTS", "var/network"))
folder.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    c = b.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN")
    page = c.new_page()
    errors = []
    requests = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.set_default_timeout(45000)
    expect.set_options(timeout=40000)
    url = target
    if target == "offline":
        url = offline_url(page, 4981)
    page.goto(url)
    open_harbor(page)

    def btn(t):
        page.get_by_role("button", name=t, exact=True).first.click()

    def click(selector):
        page.locator(selector).first.click()

    def snap(name):
        page.wait_for_timeout(290)
        page.screenshot(path=folder / (name + ".png"))

    def load():
        btn("载入演练")
        expect(page.locator("dialog")).to_have_count(0)

    def search(asset):
        page.keyboard.press("/")
        page.get_by_placeholder("站点名称、设备编号或馈线编号").fill(asset)
        # Press immediately to also exercise the asynchronous search race.
        page.keyboard.press("Enter")

    canvas = page.locator(".all:not(.syncing) .networkCanvas")
    try:
        expect(page.locator(".topbar .trialMark")).to_have_text("试玩版")
        btn("单令模式")
        btn("区域位置")
        expect(page.locator(".territory .landmark")).to_have_count(8)
        expect(page.locator(".territory .routeRows button")).to_have_count(0)
        btn("定位雪原")
        expect(page.locator(".territory")).to_contain_text("西部高原")
        expect(page.locator(".routeRows > div")).to_have_count(2)
        btn("返回")
        page.keyboard.press("c")
        expect(page.locator(".orderList button")).to_have_count(3)
        snap("dispatch")
        click('[data-order="line"]')
        expect(page.locator(".orderList button")).to_have_count(10)
        expect(page.locator(".orderAction .breaker")).to_have_count(2)
        click('[data-order="coupler"]')
        expect(page.locator(".orderList button")).to_have_count(1)
        expect(page.locator(".orderAction .breaker")).to_have_count(1)
        btn("关闭")
        btn("全网拓扑")
        expect(canvas).to_have_attribute("data-buses", "2304")
        snap("harbor-full")
        search("FB1D001.1.2")
        expect(page.locator(".deviceId")).to_contain_text("FB1D001.1.2")
        expect(page.locator(".breaker")).to_have_count(2)
        page.locator(".breaker").first.get_by_role("button").click()
        page.get_by_placeholder("如 YG-001").fill("FEEDER-1")
        page.get_by_placeholder("记录处置意图").fill("核对环网转供")
        btn("确认下令")
        expect(page.locator(".breaker").first).to_contain_text("分位")
        expect(canvas).not_to_have_attribute("data-meter", "0")
        snap("feeder")
        btn("演练中心")
        snap("academy")
        expect(page.locator(".desk")).to_have_count(8)
        desks = page.locator(".desk").all()
        provinces = {desk.get_attribute("data-model") for desk in desks}
        assert len(provinces) == 8 and all(provinces)
        specialties = set()
        common = set()
        combined = set()
        for i, desk in enumerate(desks):
            desk.click()
            tasks = page.locator(".course")
            if i:
                expect(page.locator(".course.pick")).to_have_attribute("data-topic", "检修转供")
            click('[data-kind="专属"]')
            expect(tasks).to_have_count(3)
            specialties.update(t.get_attribute("data-course") for t in tasks.all())
            click('[data-kind="进阶"]')
            expect(tasks).to_have_count(3)
            combined.update(t.get_attribute("data-course") for t in tasks.all())
            click('[data-kind="共训"]')
            expect(tasks).to_have_count(5)
            assert {t.get_attribute("data-topic") for t in tasks.all()} == {
                "晚峰平衡",
                "备用接力",
                "双端复电",
                "检修转供",
                "AGC 联调",
            }
            common.update(t.get_attribute("data-course") for t in tasks.all())
            click('[data-topic="检修转供"]')
            expect(page.locator(".dutyPath")).to_contain_text("检修转供")
            if i == 5:
                snap("common")
        assert (len(specialties), len(common), len(combined)) == (24, 40, 24)
        provincial_tasks = specialties | common | combined
        assert len(provincial_tasks) == 88 and all(provincial_tasks)
        click(".nationalRoute")
        expect(page.locator(".course")).to_have_count(3)
        snap("national-tasks")
        load()
        expect(page.locator(".province")).to_have_count(8)

        def corridors(expected):
            for key in [".wireHit", "[data-corridor]"]:
                expect(page.locator(".national " + key)).to_have_count(14)
            expect(page.locator(".national .wireTag")).to_have_count(expected)
            expect(page.locator("[data-emphasis=context]")).to_have_count(14 - expected)
            expect(page.locator(".nationalDensity button.selected b")).to_have_text(str(expected))

        corridors(5)
        assert {
            el.get_attribute("data-corridor") for el in page.locator("[data-emphasis=focus]").all()
        } == {
            "X30",
            "X40",
            "X05",
            "D10",
            "D23",
        }
        snap("national-overview")
        btn("通道显示说明")
        expect(page.locator(".channelGuide")).to_contain_text("3 条交流 + 2 条直流")
        snap("national-guide")
        btn("全部潮流")
        expect(page.locator(".channelGuide")).to_have_count(0)
        corridors(14)
        snap("national-all")
        btn("重点潮流")
        corridors(5)
        page.locator("[data-corridor=X62] .wireHit").press("Enter")
        corridors(6)
        expect(page.locator("[data-corridor=X62]")).to_have_attribute("data-emphasis", "focus")
        btn("岚川交换详情")
        corridors(8)
        btn("全网拓扑")
        expect(canvas).to_have_attribute("data-buses", "50000")
        expect(canvas).to_have_attribute("data-links", "59996")
        snap("national-grid")
        btn("仅骨干")
        expect(canvas).to_have_attribute("data-buses", "100")
        assert int(canvas.get_attribute("data-links")) < 200
        snap("national-core")
        chooser = page.get_by_label("按区聚焦")
        expect(chooser.locator("option")).to_have_count(9)
        for option in chooser.locator("option").all()[1:]:
            region = option.get_attribute("value")
            total = option.inner_text().split(" · ")[1].split()[0].replace(",", "")
            chooser.select_option(region)
            expect(canvas).to_have_attribute("data-buses", total)
            if region == "岚川":
                snap("national-lens")
        btn("复位视角")
        expect(canvas).to_have_attribute("data-buses", "50000")
        click(".voltageKey button")
        expect(canvas).to_have_attribute("data-buses", "8")
        btn("复位视角")
        expect(canvas).to_have_attribute("data-buses", "50000")
        btn("放大")
        expect(canvas).not_to_have_attribute("data-buses", "50000")
        assert 0 < int(canvas.get_attribute("data-buses")) < 50000
        snap("zoom")
        btn("经营区总览")
        expect(page.locator(".province")).to_have_count(8)
        btn("查看岚川电网")
        expect(page.locator(".mapNode")).to_have_count(10)
        expect(page.locator(".send")).to_contain_text("调度范围")
        snap("downstream")
        btn("区域位置")
        expect(page.locator(".territory")).to_contain_text("西南峡谷")
        expect(page.locator(".territory .routeRows button")).to_have_count(4)
        expect(page.locator(".routeRows")).to_contain_text("送出 480.0 MW")
        btn("定位云港")
        expect(page.locator(".routeRows")).to_contain_text("受入 468.5 MW")
        snap("territory")
        btn("返回")
        btn("全网拓扑")
        expect(canvas).to_have_attribute("data-buses", "50000")
        search("FA1-B1D001.1.2")
        expect(page.locator(".deviceId")).to_contain_text("FA1-B1D001.1.2")
        expect(page.locator(".breaker").first.get_by_role("button")).to_be_disabled()
        expect(canvas).not_to_have_attribute("data-buses", "50000")
        snap("national-detail")
        page.keyboard.press("c")
        click('[data-order="dc"]')
        expect(page.locator(".orderList button")).to_have_count(2)
        page.locator('.orderAction input[aria-label="目标值"]').fill("496")
        click(".orderAction .primary")
        btn("确认下令")
        expect(page.locator(".simClock strong")).to_have_text("19:30:03")
        btn("经营区总览")
        btn("演练中心")
        btn("南屿区域调度席")
        snap("specialty")
        load()
        expect(page.locator(".missionMain h2")).to_have_text("孤岛灯塔")
        click(".skip")
        btn("单步 +5s")
        btn("单步 +5s")
        expect(page.locator(".blackout").first).to_be_visible()
        snap("island")
        assert not errors, errors
        if target == "offline":
            assert not [u for u in requests if u != url and u.startswith(("http:", "https:", "file:"))]
        print(
            json.dumps(
                {
                    "buses": 50000,
                    "branches": 59996,
                    "provinces": len(provinces),
                    "specialties": len(specialties),
                    "shared": len(common),
                    "combined": len(combined),
                    "errors": errors,
                }
            )
        )
    except Exception:
        print(errors, page.locator("body").inner_text()[-530:])
        snap("failure")
        raise
    finally:
        b.close()
