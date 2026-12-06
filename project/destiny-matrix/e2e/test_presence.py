"""Счётчик присутствия различает браузер человека и открытые в нём вкладки."""
from __future__ import annotations

import json

from playwright.sync_api import Browser, Page, expect

import flows
from conftest import ADMIN, BASE, _credentials


APP_AGENT = ("Mozilla/5.0 (Linux; Android 17; SM-A566E Build/CP2A; wv) AppleWebKit/537.36 "
             "(KHTML, like Gecko) Chrome/158.0 Mobile Safari/537.36 ArcanaSenseApp/1")
HUMAN_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36"
)


def test_five_tabs_send_one_visitor_and_five_tab_ids(browser: Browser) -> None:
    context = browser.new_context(
        locale="ru-RU", http_credentials=_credentials(), user_agent=HUMAN_AGENT,
    )
    beats: list[dict] = []

    def remember(request) -> None:
        if request.url.split("?", 1)[0] == f"{BASE}/api/pulse" and request.post_data:
            beats.append(json.loads(request.post_data))

    context.on("request", remember)
    pages = []
    for path in ["/", "/", "/", "/account", "/admin"]:
        tab = context.new_page()
        pages.append(tab)
        tab.goto(f"{BASE}{path}", wait_until="networkidle")
        tab.mouse.move(120, 160)

    for _ in range(30):
        if len(beats) >= 5:
            break
        pages[-1].wait_for_timeout(100)
    context.close()

    assert len(beats) >= 5, f"пульс пришёл не из всех вкладок: {beats}"
    first_beats = beats[:5]
    assert len({beat.get("visitor") for beat in first_beats}) == 1, first_beats
    assert len({beat.get("tab") for beat in first_beats}) == 5, first_beats


def test_admin_names_people_and_tabs_separately(page: Page) -> None:
    pulse = {
        "at": "2026-08-29T20:00:00Z",
        "memory": {"total_mb": 1967, "used_mb": 833, "percent": 42.4,
                   "swap_total_mb": 0, "swap_used_mb": 0, "swap_percent": 0},
        "cpu": {"load1": 0.2, "load5": 0.2, "load15": 0.2, "cores": 2, "percent": 10,
                "window_seconds": 10},
        "contours": [],
        "disk": {"path": "/", "total_gb": 20, "free_gb": 12, "used_gb": 8, "percent": 40},
        "data_disk": {
            "path": "/srv/api/var", "total_gb": 20, "free_gb": 12,
            "used_gb": 8, "percent": 40,
        },
        "online": {
            "people": 1,
            "tabs": 5,
            "robots": 0,
            "app": 2,
            "pages": [
                {"path": "/", "people": 1, "tabs": 3},
                {"path": "/account", "people": 1, "tabs": 1},
                {"path": "/admin", "people": 1, "tabs": 1},
            ],
        },
        "print": {"active": 0, "waiting": 0, "failures_hour": 0},
        "payments": {"stuck": 0},
        "errors": {"last10min": 0, "hour": 0},
        "crawlers": None,
        "version": "test",
    }
    page.route("**/api/admin/pulse", lambda route: route.fulfill(json=pulse))
    flows.login(page, *ADMIN)
    page.goto(f"{BASE}/admin", wait_until="domcontentloaded")

    online = page.get_by_test_id("pulse-online")
    expect(online).to_have_text("1 человек · 5 вкладок сейчас")
    expect(page.get_by_test_id("pulse-app")).to_have_text("2 в приложении на страницах сайта")
    panel = page.get_by_test_id("admin-pulse")
    expect(panel).to_contain_text("Смотрят: / (1 человек · 3 вкладки)")


def test_the_apps_window_counts_as_the_app(browser: Browser, page: Page) -> None:
    """Страница сайта в окне приложения — приложение: в людях сайта и в «Смотрят» её нет."""
    context = browser.new_context(locale="ru-RU", http_credentials=_credentials(), user_agent=APP_AGENT)
    beats: list[str] = []
    context.on("request", lambda r: beats.append(r.url) if r.url.split("?", 1)[0] == f"{BASE}/api/pulse" else None)
    window = context.new_page()
    window.goto(f"{BASE}/ru/individual", wait_until="networkidle")
    window.mouse.move(200, 200)
    for _ in range(100):
        if beats:
            break
        window.wait_for_timeout(100)
    assert beats, "окно приложения не прислало пульс"

    flows.login(page, *ADMIN)
    online = page.request.get(f"{BASE}/api/admin/pulse").json()["online"]
    context.close()
    assert online["app"] >= 1, online
    assert all(not item["path"].endswith("/individual") for item in online["pages"]), online


def test_a_tab_without_any_action_is_not_counted(browser: Browser) -> None:
    """Headless crawlers open pages and run scripts but never move, scroll or type."""
    context = browser.new_context(locale="ru-RU", http_credentials=_credentials(), user_agent=HUMAN_AGENT)
    beats: list[str] = []
    context.on("request", lambda r: beats.append(r.url) if r.url.split("?", 1)[0] == f"{BASE}/api/pulse" else None)
    tab = context.new_page()
    tab.goto(f"{BASE}/", wait_until="networkidle")
    tab.wait_for_timeout(1500)
    assert beats == [], f"вкладка без действий посчитана: {beats}"
    tab.mouse.move(200, 200)
    for _ in range(30):
        if beats:
            break
        tab.wait_for_timeout(100)
    context.close()
    assert beats, "после движения мыши пульс не ушёл"
