# Метрика и «Визиты» считают только посетителей сайта: в окне приложения счётчик не грузится, визит на сайте не
# пишется (docs/mobile-requirements.md «Сайт или приложение»). Наружу ничего не уходит: conftest глушит mc.yandex.ru.
from __future__ import annotations

import pytest

import flows
from conftest import BASE

APP = "Mozilla/5.0 (Linux; Android 17; SM-A566E Build/CP2A; wv) AppleWebKit/537.36 Chrome/158.0 Mobile Safari/537.36 ArcanaSenseApp/1"
SITE = "Mozilla/5.0 (Linux; Android 17; SM-A566E) AppleWebKit/537.36 Chrome/158.0 Mobile Safari/537.36"


def _visit(browser, agent: str, path: str) -> tuple[int, str, list[str]]:
    context = browser.new_context(user_agent=agent)
    page = context.new_page()
    counter: list[str] = []
    page.on("request", lambda request: counter.append(request.url) if "mc.yandex" in request.url else None)
    page.goto(f"{BASE}{path}", wait_until="networkidle")
    page.wait_for_timeout(1000)
    metrika = int(page.locator("html").get_attribute("data-metrika-id") or 0)
    ym = page.evaluate("typeof window.ym")
    context.close()
    return metrika, ym, counter


@pytest.mark.parametrize("path", ["/ru/individual", "/ru/pay", "/ru/encyclopedia/year/8"])
def test_the_apps_window_never_loads_metrika(browser, path):
    metrika, ym, counter = _visit(browser, SITE, path)
    if not metrika:
        pytest.skip("счётчик на стенде выключен")
    assert ym == "function" and counter, f"{path}: на сайте счётчик не загрузился"

    _, ym, counter = _visit(browser, APP, path)
    assert ym == "undefined", f"{path}: в окне приложения есть window.ym"
    assert not counter, f"{path}: окно приложения обратилось к Метрике: {counter}"


def test_the_apps_window_records_no_site_visit(browser, mail):
    """Вход в окне приложения — визит приложения: строки «на сайте» в «Визитах» он не пишет."""
    signup = browser.new_context()
    flows.confirmed(signup.new_page(), mail)
    state = signup.storage_state()
    signup.close()

    def visits(agent: str) -> list[str]:
        context = browser.new_context(user_agent=agent, storage_state=state)
        page = context.new_page()
        sent: list[str] = []
        page.on("request", lambda r: sent.append(r.post_data or "") if r.url.endswith("/api/auth/metrika-client") else None)
        page.goto(f"{BASE}/ru/individual", wait_until="networkidle")
        # with a counter on the stand the site waits up to 10 s for its ClientID before it records the visit
        for _ in range(60):
            if sent:
                break
            page.wait_for_timeout(200)
        context.close()
        return sent

    assert visits(SITE), "сайт не записал визит вошедшего"
    assert visits(APP) == [], "окно приложения записало визит на сайте"
