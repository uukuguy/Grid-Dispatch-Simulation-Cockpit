"""Measure cold/warm static transfers locally, with real Chromium caching and gzip responses.

The loopback server supplies only the files from the Vercel output. No proxy, API, route
interception, service worker or existing account is involved. Bytes exclude HTTP headers.
"""

import argparse
import gzip
import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import monotonic
from urllib.parse import urlsplit

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright
from transfer import SharedLink

parser = argparse.ArgumentParser()
parser.add_argument("--out", type=Path)
parser.add_argument(
    "--upgrade-from", type=Path, help="also replace an earlier trusted single-file HTML at the same origin"
)
parser.add_argument("--images", type=Path, default=Path("var/hosted"))
parser.add_argument(
    "--mbps", type=float, default=0, help="shared line rate, decimal Mbit/s; 0 for unlimited"
)
parser.add_argument("--latency-ms", type=float, default=0, help="added wait per request")
args = parser.parse_args()
if args.mbps < 0 or args.latency_ms < 0:
    parser.error("Speed and latency must be nonnegative")
line = SharedLink(args.mbps, args.latency_ms)
timings = {}
args.images.mkdir(parents=True, exist_ok=True)
config = json.loads(Path("vercel.json").read_text())
root = Path(config["outputDirectory"])
headers = {
    r["source"]: next(h["value"] for h in r["headers"] if h["key"].lower() == "cache-control")
    for r in config["headers"]
}
assert "immutable" in headers["/assets/(.*)"] and "must-revalidate" in headers["/"]
resources = {"/": root / "index.html", **{"/assets/" + f.name: f for f in (root / "assets").iterdir()}}
requests = []
errors = []
# Test an intermittent network failure against an uncached map after the normal measurements.
fail_once = set()


class Static(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        line.start()
        path = urlsplit(self.path).path
        file = resources.get(path)
        if file is None:
            errors.append(path)
            self.send_error(404)
            return
        if path in fail_once:
            fail_once.remove(path)
            self.send_error(503)
            return
        raw = file.read_bytes()
        use_gzip = file.suffix in {".html", ".css", ".js"} and "gzip" in self.headers.get(
            "Accept-Encoding", ""
        )
        body = gzip.compress(raw, compresslevel=6, mtime=0) if use_gzip else raw
        requests.append((file.name, len(raw), len(body)))
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(file.name)[0])
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", headers["/" if path == "/" else "/assets/(.*)"])
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        line.send(self.wfile, body)


measurements = {}


def measure(label):
    page.evaluate("async()=>{await document.fonts.ready}")
    page.wait_for_load_state("networkidle")
    page.evaluate("async()=>{for(let i=0;i<3;i++) await new Promise(requestAnimationFrame)}")
    page.screenshot(path=args.images / (label + ".png"))
    files = sorted(requests)
    requests.clear()
    result = {
        "requests": len(files),
        "uncompressedBytes": sum(f[1] for f in files),
        "transferBytes": sum(f[2] for f in files),
        "fullMaps": [n.split("-")[0] for n, size, _ in files if n.endswith(".webp") and size > 150000],
        "files": [n for n, _, _ in files],
    }
    measurements[label] = result
    print(label, json.dumps(result, ensure_ascii=False), flush=True)
    return result


def click(name):
    page.get_by_role("button", name=name, exact=True).click()


def loaded(name, width):
    img = page.locator(".mapArt." + name + ":not(.terrainPreview)")
    expect(img).to_have_js_property("naturalWidth", width)
    img.evaluate("el=>el.decode()")
    expect(page.locator(".terrainPreview")).to_have_count(0)
    expect(img).to_have_css("opacity", "1")


def visit():
    p = context.new_page()
    p.on("pageerror", lambda exc: errors.append(str(exc)))
    p.on("websocket", lambda ws: errors.append(ws.url))
    p.goto(url, wait_until="commit")
    if not measurements and 0 < args.mbps <= 2:
        expect(p.locator("#appBoot")).to_be_visible()
        expect(p.locator(".bootPulse")).to_have_css("animation-name", "powerIn")
        p.screenshot(path=args.images / "starting.png")
    # The earlier single-file deployment must finish downloading all embedded
    # maps before its JS can start. At 2 Mbps the response alone takes over 70 s.
    # Budget for that transfer only on the legacy navigation.
    transfer_ms = 0
    if args.mbps and resources["/"] == args.upgrade_from:
        transfer_ms = int(args.upgrade_from.stat().st_size * 8 / (args.mbps * 1000))
    expect(p.locator(".missionMain h2")).to_be_visible(timeout=60000 + transfer_ms)
    expect(p.locator("#appBoot")).to_have_count(0)
    return p


with ThreadingHTTPServer(("127.0.0.1", 0), Static) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    url = "http://127.0.0.1:" + str(server.server_port) + "/"
    expect.set_options(timeout=60000)
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        locale="zh-CN",
        reduced_motion="no-preference" if args.mbps else "reduce",
    )
    context.on(
        "request", lambda r: errors.append(r.url) if not r.url.startswith((url, "data:", "blob:")) else None
    )
    context.set_default_timeout(65000)
    try:
        page = visit()
        expect(page.locator(".missionMain h2")).to_have_text("跨区驰援")
        expect(page.locator(".province")).to_have_count(8)
        timings["firstPaint"] = page.evaluate(
            "()=>Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0)"
        )
        timings["nationalControls"] = page.evaluate("Math.round(performance.now())")
        loaded("atlas", 3120)
        timings["nationalHD"] = page.evaluate("Math.round(performance.now())")
        print("Navigation", timings, flush=True)
        first = measure("coldNational")
        assert first["fullMaps"] == ["atlas"] and first["transferBytes"] < 2_000_000
        assert any(name.startswith("local.worker-") for name in first["files"])
        click("演练中心")
        click("应急挑战")
        cards = page.locator(".crisisCards img")
        expect(cards).to_have_count(9)
        assert cards.evaluate_all(
            "async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.every(i=>i.naturalWidth===576)}"
        )
        assert not measure("nineChallenges")["fullMaps"]
        page.keyboard.press("Escape")
        expect(page.locator("dialog")).to_have_count(0)
        open_harbor(page)
        start = monotonic()
        click("单步 +5s")
        expect(page.locator(".simClock strong")).to_have_text("19:30:05")
        timings["provinceStep"] = round((monotonic() - start) * 1000)
        if 0 < args.mbps <= 2:
            expect(page.locator(".terrainPreview")).to_have_js_property("naturalWidth", 576)
            expect(page.locator(".terrainLoading")).to_have_css("opacity", "1")
            expect(page.locator(".terrainLoading .waitSpin")).to_have_css("animation-name", "waitTurn")
            assert page.locator(".terrainLoading").evaluate("""el=>{
                const r=el.getBoundingClientRect()
                const toast = document.querySelector('.toast')?.getBoundingClientRect()
                return !toast || r.left >= toast.right || r.right <= toast.left || r.bottom <= toast.top || r.top >= toast.bottom
            }""")
            page.screenshot(path=args.images / "duringDownload.png")
        loaded("harbor", 3900)
        timings["provinceHD"] = round((monotonic() - start) * 1000)
        print("Province", timings, flush=True)
        assert measure("enterHarbor")["fullMaps"] == ["harbor"]
        page.close()
        page = visit()
        expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
        expect(page.locator(".simClock strong")).to_have_text("19:30:05")
        loaded("harbor", 3900)
        warm = measure("revisitHarbor")
        assert warm["files"] == ["index.html"]
        # Opening a shared link takes the user to the nine cards, not a new shift.
        page.goto(url + "?view=emergency&v=smoke")
        expect(page.locator(".trainingCenter.emergency")).to_be_visible()
        expect(page.locator(".crisisCards button")).to_have_count(9)
        expect(page).to_have_url(url + "?v=smoke")
        page.keyboard.press("Escape")
        expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
        expect(page.locator(".simClock strong")).to_have_text("19:30:05")
        page.reload()
        expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
        expect(page.locator(".trainingCenter")).to_have_count(0)
        click("复盘档案")
        expect(page.locator(".archive button")).to_have_count(2)
        expect(page.locator(".localFiles")).to_contain_text("域名")
        page.keyboard.press("Escape")
        fail_once.add(
            next(
                path
                for path, f in resources.items()
                if f.name.startswith("ridge-") and f.stat().st_size > 150000
            )
        )
        click("演练中心")
        click("雪原区域调度席")
        page.locator("[data-course=mirror]").click()
        click("载入演练")
        expect(page.locator(".terrainRetry")).to_be_visible()
        expect(page.locator(".terrainPreview")).to_have_js_property("naturalWidth", 576)
        page.locator(".terrainRetry").click()
        loaded("ridge", 2730)
        assert not fail_once and not errors, errors
        page.wait_for_load_state("networkidle")
        # Purge the browser cache, keeping the actual IndexedDB records and current desk.
        # A failed worker fetch must surface even if it happens before the first RPC.
        page.context.new_cdp_session(page).send("Network.clearBrowserCache")
        fail_once.add(next(path for path, f in resources.items() if f.name.startswith("local.worker-")))
        page.reload()
        expect(page.get_by_role("alert")).to_contain_text("仿真引擎")
        expect(page.locator("#appBoot")).to_have_count(0)
        page.wait_for_load_state("networkidle")
        click("重新连接")
        expect(page.locator(".missionMain h2")).to_have_text("镜场覆雪")
        loaded("ridge", 2730)
        page.wait_for_load_state("networkidle")
        assert not [name for name, size, _ in requests if name.startswith("atlas-") and size > 150000]
        assert not fail_once and not errors, errors
        print("PASS • no backend, restored local time + history, HD and Worker retries")
        if args.upgrade_from:
            # Do not touch a user's live browser. Simulate a deployment at the same
            # URL, keeping the temporary profile and its localStorage and IndexedDB.
            context.close()
            context = browser.new_context(
                viewport={"width": 1440, "height": 900}, locale="zh-CN", reduced_motion="reduce"
            )
            context.set_default_timeout(65000)
            entry = resources["/"]
            resources["/"] = args.upgrade_from
            page = visit()
            expect(page.locator(".missionMain h2")).to_have_text("跨区驰援")
            click("单步 +5s")
            expect(page.locator(".simClock strong")).to_have_text("19:30:05")
            open_harbor(page)
            click("单步 +5s")
            click("单步 +5s")
            expect(page.locator(".simClock strong")).to_have_text("19:30:10")
            click("方案 B")
            page.locator(".mapNode[aria-label^=海湾电厂] .nodeBox").click()
            page.get_by_label("目标值", exact=True).fill("239")
            click("编入方案")
            expect(page.locator(".planCard")).to_contain_text("239")
            page.close()
            resources["/"] = entry
            page = visit()
            expect(page.locator(".missionMain h2")).to_have_text("海湾保供")
            expect(page.locator(".simClock strong")).to_have_text("19:30:10")
            expect(page.locator(".planCard")).to_contain_text("239")
            expect(page.get_by_role("button", name="方案 B", exact=True)).to_have_attribute(
                "aria-pressed", "true"
            )
            loaded("harbor", 3900)
            click("复盘档案")
            expect(page.locator(".archive button")).to_have_count(2)
            expect(page.locator(".localFiles")).to_contain_text("域名")
            with page.expect_download() as backup:
                click("导出备份")
            assert len(json.loads(backup.value.path().read_text())["record"]["shifts"]) == 2
            page.locator(".archive button").filter(has_text="跨区驰援").first.click()
            expect(page.locator(".missionMain h2")).to_have_text("跨区驰援")
            expect(page.locator(".simClock strong")).to_have_text("19:30:05")
            loaded("atlas", 3120)
            assert not errors, errors
            print(
                "PASS • HTML to static deployment at the same origin retained both shifts, clock and draft B; backup exported"
            )
        if args.out:
            args.out.parent.mkdir(exist_ok=True, parents=True)
            data = {
                "method": "loopback HTTP, gzip level 6 for HTML/CSS/JS, response bodies only, no CDN",
                "browser": "Chromium " + browser.version,
                "measurements": measurements,
                "link": {"mbps": args.mbps or None, "perRequestMs": args.latency_ms},
                "elapsedMs": timings,
                "checks": [
                    "nine previews",
                    "direct challenge link retains current shift and opens only once",
                    "local history and clock",
                    "map retry after HTTP 503",
                    "cold provincial restore after worker HTTP 503",
                    "no API or WebSocket",
                ],
            }
            if args.upgrade_from:
                data["checks"].append("same-origin single-file upgrade with 2 shifts, plan B and export")
            single = Path("release/index.html")
            if single.is_file():
                data["standaloneBytes"] = single.stat().st_size
                data["standaloneGzipBytes"] = len(
                    gzip.compress(single.read_bytes(), compresslevel=6, mtime=0)
                )
            args.out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    finally:
        if errors:
            print(errors)
        browser.close()
        server.shutdown()
