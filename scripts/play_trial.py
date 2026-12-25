"""Start a provincial test through the same navigation players use."""

from playwright.sync_api import expect


def open_harbor(page):
    page.get_by_role("button", name="演练中心", exact=True).click()
    page.get_by_role("button", name="席位任务", exact=True).click()
    page.get_by_role("button", name="云港省调", exact=True).click()
    page.locator('[data-course="outage"]').click()
    page.get_by_role("button", name="载入演练", exact=True).click()
    expect(page.locator(".missionMain h2")).to_have_text("海湾保供", timeout=60000)
