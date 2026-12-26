"""Shared browser setup and navigation for trial acceptance tests."""

from playwright.sync_api import expect


def offline_url(page, port):
    """Serve only the standalone artifact and keep every other request offline."""
    url = f"http://127.0.0.1:{port}/"
    # Playwright transports the entire inline bundle over its driver connection.
    # Allow time for that transfer without extending interaction or assertion timeouts.
    page.set_default_navigation_timeout(65000)
    page.route(url, lambda r: r.fulfill(path="release/index.html", content_type="text/html; charset=utf-8"))
    page.context.set_offline(True)
    return url


def open_harbor(page):
    page.get_by_role("button", name="演练中心", exact=True).click()
    page.get_by_role("button", name="席位任务", exact=True).click()
    page.get_by_role("button", name="云港省调", exact=True).click()
    # A province-to-province switch preserves the selected shared topic or
    # combined category. Older trial builds already show the local course.
    outage = page.locator('[data-course="outage"]')
    if not outage.count():
        page.locator('.subjectSwitch [data-kind="专属"]').click()
    outage.click()
    page.get_by_role("button", name="载入演练", exact=True).click()
    expect(page.locator(".missionMain h2")).to_have_text("海湾保供", timeout=60000)
