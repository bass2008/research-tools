"""Регрессии, при которых обычное обновление страницы запускает цикл навигаций."""
from __future__ import annotations

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import CDPSession, Page, expect

import flows
from conftest import ADMIN, BASE


# По одному реальному адресу на каждый page.tsx/вариант layout. Динамические страницы кабинета
# ниже дополняются ссылками из текущей БД. Для тысяч однотипных SEO-страниц проверяем каждый тип,
# потому что цикл создаёт общий клиентский каркас, а не содержимое конкретного аркана.
REFRESH_ROUTES = [
    "/",
    "/encyclopedia/author",
    "/encyclopedia/energies",
    "/encyclopedia/karmic-matrix",
    "/encyclopedia/year",
    "/encyclopedia/year/1",
    "/encyclopedia/method",
    "/encyclopedia/programs",
    "/account",
    "/admin",
    "/admin/users/999999",
    "/contacts",
    "/encyclopedia",
    "/encyclopedia?sec=arc",
    "/encyclopedia/arcanum/1",
    "/encyclopedia/chakra/sahasrara",
    "/encyclopedia/combination/1-2",
    "/encyclopedia/karmic-tail",
    "/encyclopedia/karmic-tail/10-11-10",
    "/encyclopedia/position/character",
    "/forgot",
    "/login",
    "/matrices/999999",
    "/terms",
    "/pay",
    "/pay/single",
    "/pay/done",
    "/pay/fail",
    "/privacy",
    "/refund",
    "/register",
    "/report",
    "/reset?token=invalid",
    "/print/report?m=1&t=invalid",
    "/definitely-missing-page",
]


def _latency(cdp: CDPSession, milliseconds: int) -> None:
    cdp.send(
        "Network.emulateNetworkConditions",
        {
            "offline": False,
            "latency": milliseconds,
            "downloadThroughput": -1,
            "uploadThroughput": -1,
        },
    )


def _refresh_documents(page: Page, cdp: CDPSession) -> tuple[list[str], PlaywrightError | None]:
    """Обновить страницу как F5+возврат фокуса и вернуть все начатые document-навигации."""
    documents: list[str] = []

    def remember(request) -> None:
        if request.is_navigation_request() and request.resource_type == "document":
            documents.append(request.url)

    _latency(cdp, 800)
    page.on("request", remember)
    reload_error: PlaywrightError | None = None
    try:
        page.reload(wait_until="domcontentloaded", timeout=15_000)
    except PlaywrightError as exc:
        reload_error = exc
    try:
        # После обновления из панели браузера документ снова получает фокус. Playwright reload()
        # сам это оконное событие не воспроизводит, поэтому посылаем его явно.
        page.wait_for_timeout(150)
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        page.wait_for_timeout(1_400)
    except PlaywrightError as exc:
        reload_error = reload_error or exc
    finally:
        page.remove_listener("request", remember)
        _latency(cdp, 0)
    return documents, reload_error


def test_admin_hard_refresh_does_not_start_navigation_loop(page: Page) -> None:
    """После F5 должен быть ровно один новый запрос документа /admin."""
    flows.login(page, *ADMIN)
    page.goto(f"{BASE}/admin", wait_until="domcontentloaded")
    expect(page.get_by_test_id("admin-users")).to_be_visible(timeout=20_000)

    # На быстрой локальной сети /auth/me иногда успевает закончиться до pageshow и скрывает
    # гонку. На проде запрос идёт через nginx и BFF; небольшой сетевой лаг оставляет первичную
    # сессию в состоянии loading в момент pageshow — это и есть наблюдаемое пользователем окно.
    cdp = page.context.new_cdp_session(page)
    cdp.send("Network.enable")
    documents, reload_error = _refresh_documents(page, cdp)

    assert reload_error is None and len(documents) == 1, (
        "одно обновление /admin должно делать один document-запрос; "
        f"получено {len(documents)}: {documents}; ошибка reload: {reload_error}"
    )
    expect(page.get_by_test_id("admin-users")).to_be_visible()


def test_hard_refresh_is_stable_on_every_page_type(page: Page) -> None:
    """Общий каркас не должен повторно обновлять ни один тип страницы сайта."""
    flows.login(page, *ADMIN)

    # Реальные id зависят от содержимого БД, поэтому берём доступные ссылки, но сохраняем
    # статические запасные адреса выше: тест остаётся полным и на только что очищенной БД.
    page.goto(f"{BASE}/account", wait_until="domcontentloaded")
    saved = page.locator('a[href^="/ru/matrices/"]').evaluate_all(
        "links => links.map(link => link.getAttribute('href')).filter(Boolean)",
    )
    page.goto(f"{BASE}/admin", wait_until="domcontentloaded")
    users = page.locator('a[href^="/ru/admin/users/"]').evaluate_all(
        "links => links.map(link => link.getAttribute('href')).filter(Boolean)",
    )
    routes = list(dict.fromkeys([*REFRESH_ROUTES, *saved, *users]))

    cdp = page.context.new_cdp_session(page)
    cdp.send("Network.enable")
    failures: list[str] = []
    for path in routes:
        try:
            page.goto(f"{BASE}{path}", wait_until="domcontentloaded", timeout=20_000)
            page.wait_for_timeout(350)
            documents, reload_error = _refresh_documents(page, cdp)
        except PlaywrightError as exc:
            failures.append(f"{path}: не открылся ({exc})")
            _latency(cdp, 0)
            continue
        if reload_error is not None or len(documents) != 1:
            failures.append(
                f"{path}: document-запросов {len(documents)} {documents}, reload: {reload_error}"
            )

    assert not failures, "нестабильное обновление страниц:\n" + "\n".join(failures)


def _documents(tab: Page) -> list[str]:
    seen: list[str] = []
    tab.on("request", lambda r: seen.append(r.url)
           if r.is_navigation_request() and r.resource_type == "document" and r.frame == tab.main_frame else None)
    return seen


def _idle(tabs: list[Page], seconds: int) -> None:
    """Nobody touches the tabs, but each comes back into view every second: the session recheck runs then."""
    for _ in range(seconds):
        for tab in tabs:
            try:
                tab.evaluate("window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange'))")
            except PlaywrightError:
                pass  # mid-reload: the reload itself is what gets counted
        tabs[0].wait_for_timeout(1_000)


def _open(page: Page, paths: list[str]) -> list[Page]:
    tabs = [page, *(page.context.new_page() for _ in paths[1:])]
    for tab, path in zip(tabs, paths):
        tab.goto(f"{BASE}{path}", wait_until="networkidle", timeout=30_000)
    return tabs


def _quiet(tabs: list[Page], paths: list[str], seconds: int = 10) -> list[str]:
    counted = [_documents(tab) for tab in tabs]
    _idle(tabs, seconds)
    return [f"{path}: {len(seen)} {seen}" for path, seen in zip(paths, counted) if seen]


def test_open_tabs_of_a_guest_never_reload_themselves(page: Page) -> None:
    # 27.11.2026 open tabs reloaded every half second for ten minutes; all tabs of one browser share the
    # session and the cross-tab signal, so they are checked together, idle, as a person leaves them
    paths = ["/", "/pay/single", "/encyclopedia"]
    tabs = _open(page, paths)
    loops = _quiet(tabs, paths)
    assert not loops, "вкладки гостя перезагружались сами:\n" + "\n".join(loops)


def test_open_tabs_of_a_signed_in_person_never_reload_themselves(page: Page, mail: str) -> None:
    flows.register(page, mail)
    paths = ["/account", "/", "/pay/single", "/compatibility"]
    tabs = _open(page, paths)
    loops = _quiet(tabs, paths)
    assert not loops, "вкладки вошедшего перезагружались сами:\n" + "\n".join(loops)


def test_another_person_signing_in_reloads_other_tabs_once_and_they_settle(page: Page, mail: str) -> None:
    # useSession.ts reloads the other tabs of a shared computer when someone else signs in; once is the design,
    # twice in a row is a loop in the making
    flows.register(page, mail)
    other = _open(page, ["/account", "/"])[1]
    switch = _documents(other)
    flows.confirmed(page, f"e2e-{mail.split('-', 1)[1]}".replace("@", "-b@"))
    page.goto(f"{BASE}/account", wait_until="networkidle")
    _idle([page, other], 5)
    assert len(switch) <= 1, f"соседняя вкладка при смене человека перезагрузилась {len(switch)} раз: {switch}"
    loops = _quiet([page, other], ["/account", "/"])
    assert not loops, "после смены человека вкладки не успокоились:\n" + "\n".join(loops)


def test_back_after_article_contents_link_shows_previous_page(page):
    """Пункт оглавления добавлял запись истории без состояния роутера: «Назад» со следующей
    страницы менял адрес, но оставлял на экране её содержимое."""
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(f"{BASE}/encyclopedia/karmic-tail/18-9-9", wait_until="networkidle")
    page.locator(".enc-tabs [role=tab]").nth(1).click()
    page.locator(".enc-toc a").nth(4).click()
    page.locator(".enc-panes a[href='/ru/encyclopedia/arcanum/9']").first.click()
    page.wait_for_url("**/ru/encyclopedia/arcanum/9")
    page.go_back()
    expect(page.locator(".enc-panes h1")).to_contain_text("18-9-9")


def test_header_keeps_its_view_with_the_pointer_over_a_section(page: Page) -> None:
    # the pointer stays on the link just clicked; its hover tip once flipped the header between two views
    for width in (800, 900):
        page.set_viewport_size({"width": width, "height": 700})
        page.goto(f"{BASE}/ru/encyclopedia", wait_until="networkidle")
        page.locator(".hnav a[href='/ru/individual']").click()
        page.wait_for_url("**/ru/individual")
        page.wait_for_timeout(1500)
        page.evaluate("""() => { window.__flips = 0; const row = document.querySelector('.site-header .hrow');
          new MutationObserver(() => { if (!row.classList.contains('fitting')) window.__flips++; }).observe(row, { attributes: true, attributeFilter: ['class'] }); }""")
        page.wait_for_timeout(1500)
        assert page.evaluate("window.__flips") == 0, width
        assert page.evaluate("document.documentElement.hasAttribute('data-bnav')") is False, width
