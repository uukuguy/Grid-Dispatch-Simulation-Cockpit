"""Repeatable headless acceptance on the API build, single file or isolated single document."""

import argparse
import json
import os
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument(
    "target", nargs="?", default="offline", help="offline (intercepted document), file, or service URL"
)
parser.add_argument("--size", default="1440x900")
parser.add_argument("--browser", default="chromium", choices=["chromium", "firefox"])
parser.add_argument("--images", type=Path, default=Path("var/shots"))
parser.add_argument("--extended", action="store_true")
args = parser.parse_args()
file = Path(__file__).resolve().parents[1] / "release/index.html"
args.images.mkdir(parents=True, exist_ok=True)
offline = args.target in ["offline", "file"]
width, height = map(int, args.size.split("x"))
with sync_playwright() as pw:
    if args.browser == "chromium":
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    else:
        browser = pw.firefox.launch()
    ctx = browser.new_context(
        viewport={"width": width, "height": height}, accept_downloads=True, locale="zh-CN"
    )
    page = ctx.new_page()
    page.set_default_timeout(45000)
    expect.set_options(timeout=30000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    requests = []
    page.on("request", lambda r: requests.append(r.url))

    def snap(name):
        page.wait_for_timeout(310)
        page.screenshot(path=args.images / (name + ".png"))

    def click(s):
        page.locator(s).first.click()

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def wait_free():
        page.locator(".loadingBar").wait_for(state="detached")

    def load(course):
        btn("演练中心")
        if course == "跨区驰援":
            click(".nationalRoute")
        if course == "双母线转供":
            click('[data-model="county"]')
        page.locator(".course").filter(has_text=course).click()
        btn("载入演练")
        expect(page.locator(".missionMain h2")).to_have_text(course, timeout=30000)

    try:
        if args.target == "offline":
            url = "http://127.0.0.1:4900/"
            page.route(url, lambda r: r.fulfill(path=file, content_type="text/html; charset=utf-8"))
        elif args.target == "file":
            url = file.as_uri()
        else:
            url = args.target
        if offline:
            ctx.set_offline(True)
        page.goto(url)
        open_harbor(page)
        expect(page.locator(".deviceHero h2")).to_have_text("海湾电厂")
        assert not errors, errors
        snap("01-cockpit")
        btn("演练中心")
        snap("02-courses")
        btn("载入演练")
        expect(page.locator("dialog")).to_have_count(0)
        btn("单令模式")
        click(".skip")
        for _ in range(3):
            btn("单步 +5s")
        expect(page.locator(".incident")).to_contain_text("湾枢线")
        snap("03-incident")
        click(".incident")
        expect(page.locator(".deviceHero h2")).to_have_text("湾枢线")
        click(".attention")
        wait_free()
        page.locator('[aria-label="港城备用线 线路详情"]').press("Enter")
        expect(page.locator(".deviceHero h2")).to_have_text("港城备用线")
        btn("合闸")
        page.get_by_placeholder("如 YG-001").fill("YG-001")
        page.get_by_placeholder("记录处置意图").fill("恢复备用通道")
        click(".preview button")
        expect(page.locator(".preview .metrics")).to_be_visible()
        snap("04-command")
        btn("确认下令")
        expect(page.locator(".simClock strong")).to_have_text("19:30:47")
        expect(page.locator(".breaker").last).to_contain_text("合位")
        page.locator(".mapNode[aria-label^=海湾电厂] .nodeBox").click()
        page.locator("input[aria-label=目标值]").fill("238")
        click(".send")
        btn("确认下令")
        expect(page.locator(".simClock strong")).to_have_text("19:30:50")
        expect(page.locator(".readingRow .metric").last).to_contain_text("238.0")
        btn("单步 +5s")
        expect(page.locator(".readingRow .metric").first).to_contain_text("258.0")
        snap("05-ramping")
        page.reload()
        expect(page.locator(".simClock strong")).to_have_text("19:30:55")
        btn("结束演练")
        btn("确认结束")
        expect(page.locator(".report")).to_be_visible()
        snap("06-results")
        btn("操作影响")
        expect(page.locator(".effects article")).to_have_count(3)
        expect(page.locator(".effects .followPower").last).to_contain_text("258.0 MW")
        snap("06-effects")
        btn("练习成果")
        expect(page.locator(".report .milestones")).to_be_visible()
        snap("06-stars")
        btn("规则证据")
        expect(page.locator(".findings")).to_contain_text("YG-001")
        with page.expect_download() as result:
            btn("导出 JSON")
        report = json.loads(result.value.path().read_text())
        assert report["elapsed"] == 55 and len(report["actions"]) == 3
        assert report["metrics"]["thermal"] >= 10
        assert report["coverage"] == 1 and report["scores"]["compliance"] == 100
        assert any(c["rule"]["id"] == "TR-02" and c["verdict"] == "符合" for c in report["conditions"])
        btn("首个事件")
        expect(page.locator(".simClock strong")).to_have_text("19:30:45")
        snap("07-replay")
        btn("从此练习")
        expect(page.locator(".simClock")).to_contain_text("分支练习")
        btn("开始运行")
        expect(page.locator(".simClock strong")).not_to_have_text("19:30:45")
        btn("暂停")
        wait_free()
        btn("单线图")
        snap("08-wiring")
        if args.extended:
            expect(page.locator(".agcLink").first).to_be_visible()
            click(".agcLink")
            expect(page.locator(".modal")).to_contain_text("简化 AGC")
            btn("投入 AGC")
            btn("确认下令")
            expect(page.locator(".agcLink").first).to_contain_text("已投入")
            click(".agcLink.more")
            expect(page.locator(".schematic")).to_be_visible()
            snap("09-region")
            btn("关闭")
            load("双母线转供")
            click(".skip")
            for _ in range(3):
                btn("单步 +5s")
            expect(page.locator(".blackout").first).to_be_attached()
            snap("10-dark")
            load("跨区驰援")
            expect(page.locator(".province")).to_have_count(8)
            btn("全网拓扑")
            expect(page.locator(".all:not(.syncing) .networkCanvas")).to_have_attribute(
                "data-buses", "50000"
            )
            expect(page.locator(".networkCanvas")).to_have_attribute("data-links", "59996")
            snap("11-whole-network")
            btn("经营区总览")
            expect(page.locator(".province")).to_have_count(8)
            snap("11-national")
            btn("查看岚川电网")
            expect(page.locator(".mapNode").first).to_be_visible()
            snap("12-area")
        assert not errors, errors
        if offline:
            unexpected = [u for u in requests if u != url and u.startswith(("http:", "https:", "file:"))]
            assert not unexpected, unexpected
        print(
            json.dumps(
                {
                    "status": "ok",
                    "browser": args.browser,
                    "target": args.target,
                    "duration": report["elapsed"],
                    "commands": len(report["actions"]),
                    "thermal": report["metrics"]["thermal"],
                    "scores": report["scores"],
                    "js_errors": errors,
                    "extended": args.extended,
                }
            )
        )
    except Exception:
        print("STEP FAILURE", page.locator("body").inner_text()[-650:], errors)
        snap("failed")
        raise
    finally:
        browser.close()
