"""Capture matching Chinese and English trial screens and silent, frame-accurate wave replays.

From the repository root run python art/capture.py URL, adding --clip to record
both videos and animated previews instead of stills. Requires Playwright with
Chromium and (for video only) FFmpeg. No contact with GitHub or player data.
"""

import argparse
import base64
import os
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

DESKTOP = {"width": 1600, "height": 1000}
PHONE = {"width": 390, "height": 844}
VIDEO = {"width": 1504, "height": 1080}


def capture(browser, args):
    context = browser.new_context(
        locale="zh-CN",
        viewport=VIDEO if args.clip else DESKTOP,
        device_scale_factor=1,
        reduced_motion="reduce",
    )
    page = context.new_page()
    page.set_default_timeout(55000)
    expect.set_options(timeout=55000)
    cdp = context.new_cdp_session(page)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    locate = page.locator

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def settle():
        page.mouse.move(1, 1)
        page.evaluate("""async () => {
          await document.fonts.ready
          await Promise.all([...document.images].filter(i=>i.loading !== "lazy").map(i=>i.decode()))
          for(let i=0;i<3;i++) await new Promise(requestAnimationFrame)
        }""")
        page.wait_for_timeout(270)
        assert not errors, errors

    def switch(lang):
        modal = locate("dialog[open] .languageSwitch")
        (modal.last if modal.count() else locate(".topbar .languageSwitch")).click()
        expect(locate("html")).to_have_attribute("lang", lang)

    def paired(name, anchor=None):
        if args.only and name not in args.only:
            return
        for suffix in ("", "-en"):
            if suffix:
                switch("en")
            if anchor:
                locate(anchor).evaluate("e => e.scrollIntoView({block:'start',behavior:'instant'})")
            settle()
            data = cdp.send("Page.captureScreenshot", {"format": "webp", "quality": 93})
            path = args.out / (name + suffix + ".webp")
            path.write_bytes(base64.b64decode(data["data"]))
            print(path, flush=True)
        switch("zh-CN")

    def waves():
        btn("振荡传播")
        expect(locate(".wavePin")).to_have_count(8)
        page.get_by_label("振荡扰动源").select_option("U6")
        page.get_by_label("激励频率").select_option("0.625")

    def clip(suffix):
        name = args.out / ("oscillations" + suffix)
        render = [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "image2pipe",
            "-framerate",
            "25",
            "-vcodec",
            "mjpeg",
            "-i",
            "-",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-threads",
            "2",
            "-movflags",
            "+faststart",
            "-an",
            str(name.with_suffix(".mp4")),
        ]
        with subprocess.Popen(render, stdin=subprocess.PIPE) as proc:
            for scene in ("national", "province"):
                if scene == "province":
                    page.get_by_label("Observation area" if suffix else "振荡观测范围").select_option("A6")
                    expect(locate(".wavePin")).to_have_count(8)
                    page.get_by_label("Frequency" if suffix else "激励频率", exact=True).select_option(
                        "0.75"
                    )
                slider = page.get_by_label("Wave replay time" if suffix else "振荡回放时刻", exact=True)
                settle()
                box = locate(".waves").bounding_box()
                assert box["x"] >= 112 and box["y"] >= 30, box
                print(name, scene, flush=True)
                for j in range(200):
                    slider.fill(str(2 * j))
                    proc.stdin.write(
                        page.screenshot(
                            type="jpeg", quality=95, clip={"x": 112, "y": 30, "width": 1280, "height": 1020}
                        )
                    )
                assert not errors, errors
            proc.stdin.close()
            assert proc.wait() == 0
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(name.with_suffix(".mp4")),
                "-t",
                "5",
                "-vf",
                "fps=10,scale=800:-2:flags=lanczos",
                "-c:v",
                "libwebp_anim",
                "-loop",
                "0",
                "-quality",
                "73",
                "-an",
                str(name.with_suffix(".webp")),
            ],
            check=True,
        )

    def harbor(single=False):
        btn("演练中心")
        btn("席位任务")
        btn("云港区域调度席")
        if not locate('[data-course="outage"]').count():
            locate('.subjectSwitch [data-kind="专属"]').click()
        locate('[data-course="outage"]').click()
        btn("载入演练")
        expect(locate(".missionMain h2")).to_have_text("海湾保供")
        if single:
            btn("单令模式")
        locate(".skip").click()
        for _ in range(3):
            btn("单步 +5s")
        expect(locate(".incident")).to_contain_text("湾枢线")
        if not single:
            paired("harbor")
        locate(".incident").click()
        btn("确认告警")
        locate(".loadingBar").wait_for(state="detached")
        locate('[data-link="L58"]').click()
        btn("合闸")

    def target(mw):
        locate('[data-generator="G2"] .nodeBox').click()
        page.get_by_label("目标值", exact=True).fill(str(mw))

    page.goto(args.url)
    expect(locate(".province")).to_have_count(8)
    if args.clip:
        for suffix in ("", "-en"):
            waves()
            if suffix:
                switch("en")
            clip(suffix)
            page.keyboard.press("Escape")
        return

    def balance():
        btn("演练中心")
        btn("应急挑战")
        locate('[data-incident="alert-works"]').click()
        page.get_by_label("挑战局号").fill("20261224")
        btn("接管现场")
        expect(locate(".missionMain h2")).to_have_text("铁水未冷")
        expect(locate(".simClock strong")).to_have_text("19:30:30")
        expect(locate(".stats")).to_contain_text("157.6")
        expect(locate(".toast")).to_have_count(0)
        paired("transfer")
        btn("结束演练")
        btn("确认结束")
        btn("整场回放")
        expect(locate(".simClock strong")).to_have_text("19:30:00")
        btn("从此练习")
        expect(locate(".simClock")).to_contain_text("分支练习")
        expect(locate(".stats")).to_contain_text("648.0")
        expect(locate(".toast")).to_have_count(0)
        expect(locate(".stats")).to_contain_text("574.0")
        paired("balance")
        locate(".liveState").click()
        expect(locate("dialog[open]").last).to_contain_text("外部交换 78.4 MW")
        paired("boundary")
        page.keyboard.press("Escape")

    if args.only and set(args.only) <= {"balance", "boundary", "transfer"}:
        balance()
        context.close()
        return

    paired("national")
    btn("全网拓扑")
    expect(locate(".networkCanvas")).to_have_attribute("data-buses", "50000")
    paired("grid")
    btn("经营区总览")
    waves()
    page.get_by_label("振荡回放时刻").fill("215")
    paired("wave-still")
    page.keyboard.press("Escape")
    btn("演练中心")
    paired("challenge-entry")
    btn("应急挑战")
    locate('[data-incident="alert-ridge"]').click()
    expect(locate(".crisisCards button")).to_have_count(9)
    paired("challenges")
    btn("席位任务")
    locate('[data-model="ridge"]').click()
    locate(".subjectSwitch button").last.click()
    locate('[data-course="whiteout"]').click()
    locate(".briefStages:visible").click()
    expect(locate(".guideSteps li")).to_have_count(11)
    paired("stages")
    page.keyboard.press("Escape")
    page.set_viewport_size(PHONE)
    paired("task-phone", ".subjectSwitch")
    page.set_viewport_size(DESKTOP)
    btn("载入演练")
    expect(locate(".missionMain h2")).to_have_text("白障封关")
    paired("snow")
    harbor()
    for label, output in (("A", 244), ("B", 238)):
        if label == "B":
            btn("方案 B")
        target(output)
        btn("编入方案")
        locate(".study").click()
        expect(locate(".simulated")).to_contain_text("推演 " + label)
    btn("对比方案")
    expect(locate(".forecast")).to_have_count(2)
    page.get_by_label("推演过程时刻").fill("14")
    paired("plans")
    page.keyboard.press("Escape")
    harbor(single=True)
    page.get_by_placeholder("如 YG-001").fill("YG-001")
    page.get_by_placeholder("记录处置意图").fill("L58 → L24")
    locate(".preview button").click()
    expect(locate(".preview .metrics")).to_be_visible()
    btn("确认下令")
    expect(locate(".simClock strong")).to_have_text("19:30:47")
    target(238)
    locate(".send").click()
    btn("确认下令")
    expect(locate(".simClock strong")).to_have_text("19:30:50")
    btn("单步 +5s")
    expect(locate(".readingRow .metric").first).to_contain_text("258.0")
    btn("结束演练")
    btn("确认结束")
    btn("操作影响")
    expect(locate(".effects article")).to_have_count(3)
    paired("evidence")
    page.keyboard.press("Escape")
    btn("演练中心")
    btn("南屿区域调度席")
    locate('[data-course="island"]').click()
    btn("载入演练")
    expect(locate(".missionMain h2")).to_have_text("孤岛灯塔")
    page.set_viewport_size(PHONE)
    btn("全网拓扑")
    canvas = locate(".all:not(.syncing) .networkCanvas")
    expect(canvas).to_have_attribute("data-buses", "2816")
    page.keyboard.press("/")
    search = locate(".searchBox input")
    search.fill("B5D003.6")
    search.press("Enter")
    expect(canvas).to_have_attribute("data-trace", "TB5D003")
    btn("查看进线")
    paired("inlet-phone")
    page.set_viewport_size(DESKTOP)
    if not args.only or {"balance", "boundary", "transfer"}.intersection(args.only):
        balance()
    context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="local Vercel build, e.g. http://127.0.0.1:4173/")
    parser.add_argument("--clip", action="store_true")
    parser.add_argument("--out", type=Path, default=Path("docs/images"))
    parser.add_argument("--only", nargs="+", help="only save the specified pairs of stills")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
        try:
            capture(browser, args)
        finally:
            browser.close()
