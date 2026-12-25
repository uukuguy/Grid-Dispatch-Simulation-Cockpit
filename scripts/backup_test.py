"""Move real local practice data across clean, disconnected browser profiles."""

import json
import os
import sys
from pathlib import Path

from play_trial import open_harbor
from playwright.sync_api import expect, sync_playwright

out = Path(os.getenv("SHOTS", "var/backup"))
out.mkdir(exist_ok=True, parents=True)
file = Path("release/index.html").resolve()
direct = len(sys.argv) > 1 and sys.argv[1] == "file"
with sync_playwright() as pw:
    browser = (
        pw.firefox.launch()
        if direct
        else pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
    )
    errors = []
    expect.set_options(timeout=60000)

    def start():
        ctx = browser.new_context(
            viewport={"width": 1280, "height": 720},
            locale="zh-CN",
            accept_downloads=True,
            reduced_motion="reduce",
        )
        page = ctx.new_page()
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.set_default_timeout(65000)
        url = file.as_uri() if direct else "http://127.0.0.1:4982/"
        if not direct:
            page.route(url, lambda r: r.fulfill(path=file, content_type="text/html; charset=utf-8"))
        ctx.set_offline(True)
        page.goto(url)
        expect(page.locator(".province")).to_have_count(8)
        return page

    def btn(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def snap(name):
        page.wait_for_timeout(260)
        page.screenshot(path=out / (name + ".png"))

    page = start()
    try:
        btn("单步 +5s")
        expect(page.locator(".simClock strong")).to_have_text("19:30:05")
        open_harbor(page)
        page.locator(".skip").click()
        for _ in range(3):
            btn("单步 +5s")
        page.locator(".incident").click()
        btn("确认告警")
        page.locator(".loadingBar").wait_for(state="detached")
        btn("结束演练")
        btn("确认结束")
        expect(page.locator(".report")).to_be_visible()
        btn("首个事件")
        btn("从此练习")
        expect(page.locator(".simClock")).to_contain_text("分支练习")
        btn("单步 +5s")
        expect(page.locator(".simClock strong")).to_have_text("19:30:50")
        page.locator(".mapNode[aria-label^=海湾电厂] .nodeBox").click()
        page.get_by_label("目标值", exact=True).fill("239")
        btn("编入方案")
        btn("复盘档案")
        expect(page.locator(".archive button")).to_have_count(3)
        expect(page.locator(".localFiles")).to_contain_text("本机自动保存")
        snap("history")
        with page.expect_download() as download:
            btn("导出备份")
        data = download.value.path().read_bytes()
        record = json.loads(data)["record"]
        assert len(record["shifts"]) == 3
        assert "frames" not in str(record)
        print("Backup created", len(data), "bytes", flush=True)
        page.context.close()
        page = start()
        btn("复盘档案")
        expect(page.locator(".archive button")).to_have_count(1)
        upload = page.locator(".localFiles input[type=file]")
        status = page.locator(".localFiles [role=status]")
        upload.set_input_files(
            {"name": "bad.json", "mimeType": "application/json", "buffer": b'{"bad":true}'}
        )
        expect(status).to_contain_text("请选择本地备份")
        backup = {"name": "test.json", "mimeType": "application/json", "buffer": data}
        upload.set_input_files(backup)
        expect(status).to_contain_text("已恢复 3 班")
        expect(page.locator(".archive button")).to_have_count(4)
        snap("import")
        upload.set_input_files(backup)
        expect(status).to_contain_text("跳过已有 3 班")
        expect(page.locator(".archive button")).to_have_count(4)
        page.set_viewport_size({"width": 390, "height": 844})
        snap("history390")
        assert page.locator("dialog").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        btn("已交班")
        expect(page.locator(".archive button")).to_have_count(1)
        page.locator(".archive button").click()
        expect(page.locator(".report")).to_be_visible()
        btn("操作影响")
        expect(page.locator(".effects article")).to_have_count(1)
        btn("关闭")
        page.set_viewport_size({"width": 1280, "height": 720})
        btn("复盘档案")
        btn("未交班")
        page.get_by_label("查找班次").fill("海湾")
        expect(page.locator(".archive button")).to_have_count(1)
        page.locator(".archive button").click()
        expect(page.locator(".simClock")).to_contain_text("分支练习")
        expect(page.locator(".simClock strong")).to_have_text("19:30:50")
        expect(page.locator(".planCard")).to_contain_text("239")
        snap("resumed")
        page.reload()
        expect(page.locator(".planCard")).to_contain_text("239")
        expect(page.locator(".simClock strong")).to_have_text("19:30:50")
        assert not errors, errors
        print("OK offline export / import, bad file, duplicate, restored report, branch, clock and draft")
    except Exception:
        print(errors, page.locator("body").inner_text()[-500:], flush=True)
        snap("failed")
        raise
    finally:
        browser.close()
