"""Generate the two shareable Anlan power-balance sheets from the actual trial engine."""

import json
import os
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs"
PROOFS = ROOT / "art/renders/press"
PROOFS.mkdir(exist_ok=True, parents=True)

CASE = """
import {Episode} from './engine/episode'
import {CreateSchema} from './engine/scenario'
const ep = Episode.reset(CreateSchema.parse({model:'works',course:'alert-works',seed:20261224}))
const frames = {}
for (const tick of ['before','after']) {
  if(tick === 'after') ep.advance(30)
  const m = ep.current.m.summary
  if (!m.valid || m.unknown || m.unverified || m.exchangeExceeded || Math.abs(m.balance) > 1e-6)
    throw Error('Invalid AC case')
  frames[tick] = {
    generation: m.generation, demand: m.demand, unserved: m.unserved, served: m.demand-m.unserved,
    external: m.external, losses: m.losses, reserve:m.reserve, outputs:ep.current.m.units.map(u=>u.p)
  }
}
console.log(JSON.stringify(frames))
"""
frames = json.loads(subprocess.check_output([ROOT / "node_modules/.bin/tsx", "-e", CASE], cwd=ROOT))
# The captions refer to specific observations. Stop if either the data or the fault changes.
for tick, expected in {
    "before": (648, 0, 574, 78.446, 4.446, 648),
    "after": (650.592, 157.628, 574, -78.177, 2.859, 492.964),
}.items():
    keys = ["demand", "unserved", "generation", "external", "losses", "served"]
    assert tuple(round(frames[tick][k], 3) for k in keys) == expected, frames[tick]
assert frames["before"]["outputs"] == [152, 273, 149]
assert frames["before"]["reserve"] == 311

assets = {
    "art/anlan.html",
    "web/src/tide.svg",
    "web/src/art/cards/works.webp",
    "node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2",
}


def layout(route):
    p = urlsplit(route.request.url)
    asset = p.path.lstrip("/")
    if p.netloc == "localhost" and asset in assets:
        return route.fulfill(path=ROOT / asset)
    return route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"))
    for lang in ("zh", "en"):
        page = browser.new_page(viewport={"width": 900, "height": 1274}, offline=True)
        page.route("**/*", layout)
        page.goto("http://localhost/art/anlan.html")
        page.evaluate(
            """async ([lang,frames]) => {
              document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
              if(lang==='en'){
                document.title='Tidal Grid · Anlan power balance'
                for(const el of document.querySelectorAll('[data-en]')) el.textContent=el.dataset.en
              }
              for(const [id,s] of Object.entries(frames)) {
                for(const el of document.querySelectorAll('#'+id+' [data-value]'))
                  el.textContent=Math.abs(s[el.dataset.value]).toFixed(3)
              }
              document.querySelector('#site').href='https://grid-dispatch-simulation-cockpit.vercel.app/?lang='+lang
              document.querySelector('#math').href='https://github.com/uukuguy/Tidal-Grid/blob/main/tests/incidents.test.ts'
              const {generation,served}=frames.before
              document.querySelector('#share').style.width=(generation/served*100)+'%'
              await document.fonts.ready
              await Promise.all([...document.images].map(i=>i.decode()))
              const img=new Image()
              img.src='../web/src/art/cards/works.webp'
              await img.decode()
            }""",
            [lang, frames],
        )
        page.emulate_media(media="print")
        page.screenshot(path=PROOFS / f"anlan-{lang}.png")
        gap, width, overflow, heading_gap = page.evaluate(
            """() => {
              const r = q=>document.querySelector(q).getBoundingClientRect()
              return [r('footer').top-r('main').bottom,document.documentElement.scrollWidth,
                [...document.querySelectorAll('.balance,.line,.tip')].some(e=>e.scrollWidth>e.clientWidth+1),r('main').top-r('header p').bottom]
            }"""
        )
        print(lang, "bottom clearance", gap, "width", width, "overflow", overflow)
        assert gap >= 10 and width == 900 and not overflow and heading_gap >= 20
        page.pdf(
            path=OUTPUT / f"Anlan-{'zh-CN' if lang == 'zh' else 'en'}.pdf",
            print_background=True,
            prefer_css_page_size=True,
            tagged=True,
        )
        page.close()
    browser.close()
