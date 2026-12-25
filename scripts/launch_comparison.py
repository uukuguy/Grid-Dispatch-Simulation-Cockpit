"""Cold Chromium A/B using one simulated shared link and two isolated caches.

Input is a trusted earlier single-file build, optionally accompanied by the
identical Brotli stream captured from the CDN. Does not contact the deployment.
"""

import argparse
import json
import mimetypes
import os
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright
from transfer import SharedLink

parser = argparse.ArgumentParser()
parser.add_argument("baseline", type=Path)
parser.add_argument("--wire", type=Path, help="exact Brotli response body of baseline, if available")
parser.add_argument("--out", type=Path, default=Path("var/launch.json"))
parser.add_argument("--mbps", nargs="+", type=float, default=[10, 50, 2])
parser.add_argument("--latency-ms", type=float, default=80)
parser.add_argument("--repeat", type=int, default=1)
args = parser.parse_args()
if args.repeat < 1 or min(args.mbps) <= 0 or args.latency_ms < 0:
    parser.error("Use positive rates and repeat counts, and nonnegative latency")
root = Path("dist-vercel")

# Compress before starting any timing. A real Vercel response can have a different quality.
prepare = """
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { brotliCompressSync as br, brotliDecompressSync as expand, constants } from 'node:zlib'
import assert from 'node:assert/strict'
const [tmp, baseline, wire, ...files] = process.argv.slice(1)
const pack = bytes => br(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
const html = read(baseline)
const before = wire ? read(wire) : pack(html)
assert.ok(expand(before).equals(html), 'Captured bytes do not match the baseline build')
write(tmp+'/before', before)
for (const file of files) write(tmp+'/'+file.split('/').pop(),pack(read(file)))
"""
errors = []
transfers = []


class Static(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        link.start()
        if self.path not in payload:
            errors.append(self.path)
            self.send_error(404)
            return
        content_type, encoded, data = payload[self.path]
        transfers.append(len(data))
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        if encoded:
            self.send_header("Content-Encoding", "br")
        self.end_headers()
        link.send(self.wfile, data)


def observe(name, path):
    transfers.clear()
    context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="zh-CN")
    page = context.new_page()
    page.set_default_timeout(90_000 + int(200_000 / link.mbps))
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request",
        lambda r: errors.append(r.url) if not r.url.startswith((base, "data:", "blob:")) else None,
    )
    page.goto(base + path, wait_until="commit")
    page.wait_for_function("""()=>document.querySelectorAll('.province').length===8 &&
        document.querySelector('.stepBtn:enabled') && document.querySelector('.missionMain h2')?.textContent==='跨区驰援'""")
    controls = page.evaluate("Math.round(performance.now())")
    hd = page.locator(".mapArt.atlas:not(.terrainPreview)")
    hd.evaluate("img=>img.decode()")
    page.locator(".terrainPreview").wait_for(state="detached")
    result = page.evaluate("""async()=>{
        await document.fonts.ready
        for(let t=0;t<2;t++) await new Promise(requestAnimationFrame)
        const nav=performance.getEntriesByType('navigation')[0]
        return {htmlEndMs:Math.round(nav.responseEnd),firstPaintMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0].startTime),
            hdMs:Math.round(performance.now()),width:document.querySelector('.mapArt.atlas').naturalWidth}
    }""")
    page.wait_for_load_state("networkidle")
    result.update(controlsMs=controls, transferBytes=sum(transfers), requests=len(transfers))
    assert not errors, errors
    assert result["width"] == 3120
    print(link.mbps, name, result, flush=True)
    context.close()
    return result


with (
    TemporaryDirectory(prefix="trial-launch-") as temp,
    ThreadingHTTPServer(("127.0.0.1", 0), Static) as server,
    sync_playwright() as pw,
):
    paths = [root / "index.html", *(root / "assets").iterdir()]
    text = [f for f in paths if f.suffix in (".html", ".js", ".css")]
    subprocess.run(
        ["node", "--input-type=module", "-e", prepare, temp, args.baseline, args.wire or "", *text],
        check=True,
    )
    payload = {"/before": ("text/html", True, (Path(temp) / "before").read_bytes())}
    for f in paths:
        asset = (Path(temp) / f.name) if f in text else f
        path = "/" if f.name == "index.html" else "/assets/" + f.name
        payload[path] = (mimetypes.guess_type(f.name)[0], f in text, asset.read_bytes())
    base = "http://127.0.0.1:" + str(server.server_port)
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    report = {
        "browser": browser.version,
        "transport": "local HTTP, shared body budget, fresh browser context per sample",
        "latencyMs": args.latency_ms,
        "before": "captured Brotli" if args.wire else "Brotli q5",
        "after": "Brotli q5 (HTML/JS/CSS), original images and fonts",
        "samples": [],
    }
    try:
        for rate in args.mbps * args.repeat:
            link = SharedLink(rate, args.latency_ms)
            # Alternate the order of the builds across runs.
            variants = [("single", "/before"), ("static", "/")]
            if len(report["samples"]) % 2:
                variants.reverse()
            sample = {"mbps": rate}
            for name, path in variants:
                sample[name] = observe(name, path)
            report["samples"].append(sample)
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    finally:
        browser.close()
        server.shutdown()
