"""Exercise a trusted prior Vercel build and the current one on the same local origin.

Pass an earlier dist-vercel directory. No personal profile or website is accessed.
"""

import argparse
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("previous", type=Path)
parser.add_argument("--current-rules", action="store_true", help="Expect practice-tier-2 on both sides.")
args = parser.parse_args()
previous = args.previous.resolve()
current = Path("dist-vercel").resolve()
assert previous != current and all((p / "index.html").is_file() for p in (previous, current))
root = previous
out = Path(os.getenv("SHOTS", "var/upgrade"))
out.mkdir(exist_ok=True, parents=True)


class Trial(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


server = ThreadingHTTPServer(("127.0.0.1", 0), Trial)
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    expect.set_options(timeout=45000)

    def start():
        ctx = browser.new_context(
            viewport={"width": 1440, "height": 900},
            locale="zh-CN",
            reduced_motion="reduce",
            accept_downloads=True,
        )
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(45000)
        page.goto(url)
        expect(page.locator(".province")).to_have_count(8)
        return page

    def btn(name):
        page.get_by_role("button", name=name, exact=True).first.click()
        page.locator(".loadingBar").wait_for(state="detached")

    def export():
        with page.expect_download() as dl:
            btn("导出备份")
        return dl.value.path().read_bytes()

    def check_history(count):
        expect(page.locator(".archive button")).to_have_count(count)
        expect(page.locator(".localFiles")).to_contain_text("三星 1 项")
        page.locator(".archive button").filter(has_text="灯塔熄灭").first.click()
        btn("练习成果")
        expect(page.locator(".milestones.mastered")).to_be_visible()
        expect(page.locator(".resultBanner")).to_have_attribute("data-state", "cleared")
        btn("操作影响")
        expect(page.locator(".effects article")).to_have_count(2)
        btn("关闭")

    def check_branch():
        expect(page.locator(".simClock")).to_contain_text("分支练习")
        expect(page.locator(".simClock strong")).to_have_text("19:30:50")
        expect(page.locator(".planCard")).to_contain_text("239")
        expect(page.get_by_role("button", name="方案 B", exact=True)).to_have_attribute(
            "aria-pressed", "true"
        )
        btn("任务简报")
        expect(page.locator(".milestones")).to_be_visible()
        if args.current_rules:
            expect(page.locator(".milestones")).to_contain_text("整班风险")
        else:
            expect(page.locator(".milestones")).not_to_contain_text("整班风险")
        btn("关闭")

    page = start()
    try:
        btn("单步 +5s")
        btn("演练中心")
        btn("应急挑战")
        page.locator("[data-incident=alert-isles]").click()
        page.get_by_label("挑战局号").fill("20261224")
        btn("接管现场")
        expect(page.locator(".missionMain h2")).to_have_text("灯塔熄灭")
        page.locator("[data-link=L107]").click()
        btn("确认告警")
        page.locator("[data-link=L57]").click()
        btn("合闸")
        btn("复核")
        btn("核对首令")
        page.get_by_placeholder("如 YG-001").fill("OLD-001")
        page.get_by_placeholder("记录处置意图").fill("恢复离岛供电")
        btn("确认下令")
        for _ in range(14):
            if page.get_by_role("button", name="演练报告", exact=True).count():
                break
            btn("值守")
        expect(page.locator(".mission .lit")).to_have_count(3)
        print("Previous version earned 3 stars", flush=True)
        open_harbor(page)
        page.locator(".skip").click()
        for _ in range(3):
            btn("单步 +5s")
        page.locator(".incident").click()
        btn("确认告警")
        btn("结束演练")
        btn("确认结束")
        btn("首个事件")
        btn("从此练习")
        btn("单步 +5s")
        btn("方案 B")
        page.locator(".mapNode[aria-label^=海湾电厂] .nodeBox").click()
        page.get_by_label("目标值", exact=True).fill("239")
        btn("编入方案")
        expect(page.locator(".planCard")).to_contain_text("239")
        btn("复盘档案")
        expect(page.locator(".archive button")).to_have_count(4)
        original = export()
        before = json.loads(original)
        expected = "practice-tier-2" if args.current_rules else None
        assert all(x.get("trainingVersion") == expected for x in before["record"]["shifts"])
        root = current
        page.goto(url + "?view=emergency")
        expect(page.locator("dialog.emergency")).to_be_visible()
        expect(page.locator(".gridIdentity")).to_contain_text("云港区域调度席")
        expect(page.locator(".missionRibbon")).to_have_count(1)
        expect(page.locator("[data-incident=alert-isles] .lit")).to_have_count(3)
        page.keyboard.press("Escape")
        check_branch()
        btn("复盘档案")
        after = json.loads(export())
        assert sorted(after["record"]["shifts"], key=lambda s: s["id"]) == sorted(
            before["record"]["shifts"], key=lambda s: s["id"]
        )
        assert before["record"]["last"] == after["record"]["last"]
        assert before["desks"] == after["desks"]
        print("Prior saved tapes, last shift, camera and drafts unchanged on upgrade", flush=True)
        check_history(4)
        btn("复盘档案")
        btn("未交班")
        page.locator(".archive button").filter(has_text="海湾保供").click()
        check_branch()
        btn("单步 +5s")
        page.reload()
        expect(page.locator(".simClock strong")).to_have_text("19:30:55")
        print("Old shift replay, stars and continuation OK", flush=True)
        page.context.close()
        page = start()
        btn("复盘档案")
        upload = page.locator(".localFiles input[type=file]")
        old = {"name": "earlier.json", "mimeType": "application/json", "buffer": original}
        upload.set_input_files(old)
        expect(page.locator(".localFiles [role=status]")).to_contain_text("已恢复 4 班")
        upload.set_input_files(old)
        expect(page.locator(".localFiles [role=status]")).to_contain_text("跳过已有 4 班")
        check_history(5)
        btn("复盘档案")
        btn("未交班")
        page.locator(".archive button").filter(has_text="海湾保供").click()
        check_branch()
        open_harbor(page)
        btn("任务简报")
        expect(page.locator(".milestones")).to_contain_text("整班风险")
        btn("关闭")
        btn("复盘档案")
        mixed = json.loads(export())["record"]["shifts"]
        assert len(mixed) == 6
        assert sum(x.get("trainingVersion") == "practice-tier-2" for x in mixed) == (
            6 if args.current_rules else 2
        )
        assert not errors, errors
        print("OK prior backup, duplicate import, stars, history, branch and six-shift export", flush=True)
    except Exception:
        print(page.locator("body").inner_text()[-540:], errors)
        page.screenshot(path=out / "failure.png")
        raise
    finally:
        browser.close()
        server.shutdown()
        server.server_close()
