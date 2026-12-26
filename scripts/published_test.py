"""Anonymous release smoke test for a deployed static build, or npm run preview:vercel.

Checks only public routes with fresh Chromium contexts. No cookies, login,
requests to a simulator service, or changes to a player's persistent storage.
"""

import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("url", help="Root of a published static trial or its loopback preview.")
parser.add_argument("--out", default=Path("var/published"), type=Path)
parser.add_argument("--match", type=Path, help="Check each deployed file against a local static build.")
parser.add_argument("--files-only", action="store_true", help="Compare assets without opening Chromium.")
args = parser.parse_args()
if args.files_only and not args.match:
    parser.error("--files-only requires --match")
url = args.url.rstrip("/") + "/"
parts = urlsplit(url)
if (
    parts.scheme not in ("https", "http")
    or not parts.hostname
    or parts.username
    or parts.password
    or parts.query
    or parts.fragment
):
    parser.error("Expected a public HTTP(S) root without credentials, query or fragment.")
args.out.mkdir(parents=True, exist_ok=True)
errors = []
report = {}


def check_release(dist):
    assert (dist / "index.html").is_file()
    results = []
    for file in sorted(dist.rglob("*")):
        if not file.is_file():
            continue
        data = file.read_bytes()
        name = file.relative_to(dist).as_posix()
        routes = [name] if name != "index.html" else ["", "index.html", "?view=emergency"]
        for route in routes:
            # Honor the host's HTTPS proxy and CA configuration. Playwright's
            # separate API request client does not inherit Chromium networking.
            with urlopen(url + route, timeout=60) as res:
                assert res.status == 200 and res.url == url + route, (route, res.status)
                assert res.read(len(data) + 1) == data, f"Deployment mismatch at {route or '/'}"
        results.append({"path": name, "bytes": len(data)})
    return results


def boot(context, path=""):
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("websocket", lambda socket: errors.append(urlsplit(socket.url).path))
    response = page.goto(url + path, wait_until="commit")
    assert response.ok
    return page


def button(page, label):
    return page.get_by_role("button", name=label, exact=True)


def terrain(page, name, pixels):
    img = page.locator(f"img.mapArt.{name}:not(.terrainPreview)")
    img.evaluate("el=>el.decode()")
    expect(img).to_have_js_property("naturalWidth", pixels)
    expect(page.locator(".terrainPreview")).to_have_count(0)
    page.evaluate("""async()=>{await document.fonts.ready;
        for(let t=0;t<2;t++) await new Promise(requestAnimationFrame)}""")
    return page.evaluate("Math.round(performance.now())")


def home(context, phase):
    page = boot(context)
    page.wait_for_function("""()=>document.querySelectorAll('.province').length===8 &&
        document.querySelector('.stepBtn:enabled')""")
    controls = page.evaluate("Math.round(performance.now())")
    expect(page.locator(".missionMain h2")).to_have_text("跨区驰援")
    hd = terrain(page, "atlas", 3120)
    assert any(w.url.startswith(url + "assets/local.worker-") for w in page.workers)
    page.wait_for_load_state("networkidle")
    timings = page.evaluate("""()=>{const nav=performance.getEntriesByType('navigation')[0]
        return {htmlEndMs:Math.round(nav.responseEnd),ttfbMs:Math.round(nav.responseStart),
          firstPaintMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0].startTime),
          files:[nav,...performance.getEntriesByType('resource')]
            .filter(e=>e.name.startsWith(location.origin+'/')).map(e=>({
              path:new URL(e.name).pathname,body:e.encodedBodySize,wire:e.transferSize,decoded:e.decodedBodySize
            }))}}""")
    timings.update(controlsMs=controls, hdMs=hd)
    report[phase] = timings
    page.screenshot(path=args.out / (phase + ".png"))
    print(phase, controls, hd, flush=True)
    return page


def stages(page):
    page.locator(".briefStages:visible").click()
    sheet = page.locator("dialog.stageGuide")
    expect(sheet).to_be_visible()
    expect(sheet.locator(".guideStar")).to_have_count(3)
    titles = sheet.locator(".guideSteps li span").all_inner_texts()
    assert titles and titles[-1] == "满足全部条件交班"
    expect(sheet.locator(".primary")).to_be_in_viewport()
    return titles


def incident_cards(page):
    cards = page.locator(".crisisCards img")
    expect(cards).to_have_count(9)
    assert cards.evaluate_all("""async a=>{await Promise.all(a.map(i=>i.decode()));
        return new Set(a.map(i=>i.currentSrc)).size===9 &&
          a.every(i=>i.naturalWidth===576 && i.naturalHeight===384)}""")


if args.files_only:
    files = check_release(args.match)
    (args.out / "assets.json").write_text(json.dumps(files, indent=2) + "\n")
    print("PASS", len(files), "matched files")
    raise SystemExit(0)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    report.update(browser="Chromium " + browser.version, root=url)
    expect.set_options(timeout=75000)

    def fresh(width, height):
        ctx = browser.new_context(
            viewport={"width": width, "height": height},
            locale="zh-CN",
            accept_downloads=True,
            has_touch=width < 600,
        )
        ctx.set_default_timeout(90000)
        ctx.on(
            "request",
            lambda r: (
                errors.append(urlsplit(r.url).path)
                if "/api/" in r.url or not r.url.startswith((url, "data:", "blob:"))
                else None
            ),
        )
        return ctx

    p = None
    try:
        desktop = fresh(1440, 900)
        p = home(desktop, "cold")
        expect(p.locator(".gridIdentity")).to_contain_text("总调度席")
        expect(p.locator(".missionRibbon")).to_contain_text("三星")
        p.locator(".missionRibbon").click()
        expect(p.locator(".winRule")).to_contain_text("集齐三星才通关")
        p.keyboard.press("Escape")
        button(p, "单步 +5s").click()
        expect(p.locator(".simClock strong")).to_have_text("19:30:05")
        p.close()
        p = home(desktop, "return")
        expect(p.locator(".simClock strong")).to_have_text("19:30:05")
        button(p, "全网拓扑").click()
        expect(p.locator(".all:not(.syncing) .networkCanvas")).to_have_attribute("data-buses", "50000")
        expect(p.locator(".networkCanvas")).to_have_attribute("data-links", "59996")
        button(p, "经营区总览").click()
        button(p, "演练中心").click()
        button(p, "应急挑战").click()
        incident_cards(p)
        button(p, "席位任务").click()
        expect(p.locator(".deskCaption")).to_contain_text("区域调度席")
        expect(p.locator('[data-model="county"]')).to_contain_text("临海片区调度席")
        button(p, "云港区域调度席").click()
        p.locator('[data-course="outage"]').click()
        goals = stages(p)
        p.locator("dialog.stageGuide .primary").click()
        expect(p.locator(".missionMain h2")).to_have_text("海湾保供")
        terrain(p, "harbor", 3900)
        button(p, "任务简报").click()
        expect(p.locator(".objectives li")).to_have_count(len(goals))
        assert (
            p.locator(".objectives li>span").evaluate_all("els=>els.map(e=>e.firstChild.textContent)")
            == goals
        )
        p.keyboard.press("Escape")
        button(p, "单步 +5s").click()
        expect(p.locator(".simClock strong")).to_have_text("19:30:05")
        p.goto(url + "?view=emergency", wait_until="commit")
        expect(p.locator(".trainingCenter.emergency")).to_be_visible()
        incident_cards(p)
        expect(p).to_have_url(url)
        p.keyboard.press("Escape")
        expect(p.locator(".missionMain h2")).to_have_text("海湾保供")
        expect(p.locator(".simClock strong")).to_have_text("19:30:05")
        button(p, "复盘档案").click()
        expect(p.locator(".archive button")).to_have_count(2)
        with p.expect_download() as download:
            button(p, "导出备份").click()
        assert len(json.loads(download.value.path().read_text())["record"]["shifts"]) == 2
        desktop.close()
        print("Passed saved shift, interconnected topology, goals and challenge link.", flush=True)

        for width, height in [(390, 844), (1280, 720)]:
            ctx = fresh(width, height)
            p = boot(ctx, "?view=emergency" if width == 390 else "")
            if width != 390:
                button(p, "演练中心").click()
                button(p, "应急挑战").click()
            incident_cards(p)
            p.locator("[data-incident=alert-ridge]").click()
            p.screenshot(path=args.out / f"snow-{width}.png")
            titles = stages(p)
            p.screenshot(path=args.out / f"goals-{width}.png")
            p.locator("dialog.stageGuide .primary").click()
            expect(p.locator(".missionMain h2")).to_have_text("极夜山口")
            terrain(p, "ridge", 2730)
            ctx.close()
            print("Passed snow incident", width, len(titles), flush=True)

        assert not errors, errors
        report["checks"] = [
            "50,000 buses and 59,996 links",
            "saved clock and two-shift backup",
            "identical preview and mission objectives",
            "challenge link preserves the current shift",
            "nine unique previews",
            "snow incident at 390 and 1280 px",
            "system and regional HD maps",
            "three dispatch levels and visible three-star rules",
            "no JavaScript errors, API, WebSocket or third-party requests",
        ]
        if args.match:
            report["matched"] = check_release(args.match)
        (args.out / "browser.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
        print("PASS", len(report.get("matched", [])), "matched files")
    except Exception:
        if p is not None and not p.is_closed():
            p.screenshot(path=args.out / "failed.png")
        raise
    finally:
        browser.close()
