"""Меню пользователя → визиты: реальные записи API в popup, desktop и mobile."""
import pytest
from playwright.sync_api import expect

from conftest import ADMIN, BASE
from test_admin_actions import open_actions
import flows

HUMAN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36"


@pytest.mark.parametrize("width", [1360, 390])
def test_admin_visits_popup(page, mail, width):
    page.set_viewport_size({"width": width, "height": 950})
    response = flows.confirmed(page, mail, "1234", BASE)
    assert response.ok
    # a site visit is written by the api from the pulse (docs/schema.md «Визиты»); the headless agent counts as a robot
    browser = {"User-Agent": HUMAN}
    assert page.request.post(f"{BASE}/api/pulse", data={"visitor": f"e2e-{width}-visitor", "path": "/ru/pay"}, headers=browser).ok
    client_id = "1791351251663069918"
    assert page.request.post(f"{BASE}/api/auth/metrika-client", data={"counter_id": 111856670, "client_id": client_id,
                                                                      "visitor": f"e2e-{width}-visitor"},
                             headers=browser).ok
    assert page.request.post(f"{BASE}/api/auth/login", data={"email": ADMIN[0], "password": ADMIN[1]}).ok
    # the visit reaches the base with the next batch (Decision 3; every 5 s on the gate stand)
    user = page.request.get(f"{BASE}/api/admin/users", params={"search": mail}).json()["items"][0]["id"]
    for _ in range(40):
        if page.request.get(f"{BASE}/api/admin/users/{user}/visits").json()["items"]:
            break
        page.wait_for_timeout(500)
    open_actions(page, mail)
    page.get_by_test_id("action-visits").click()
    dialog = page.get_by_test_id("user-visits-dialog")
    expect(dialog).to_be_visible()
    site = dialog.get_by_test_id("visit-site")
    expect(site).to_have_count(1)
    expect(site).to_contain_text("/ru/pay")
    expect(site.locator("code", has_text=client_id)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    page.get_by_test_id("admin-user-row").filter(has_text=mail).get_by_test_id("user-actions").click()
    page.get_by_test_id("action-visits").click()
    expect(dialog.get_by_test_id("visit-site")).to_have_count(1)
    dialog.get_by_role("button", name="Закрыть", exact=True).click()
    expect(dialog).to_have_count(0)
