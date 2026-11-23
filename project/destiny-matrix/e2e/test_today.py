"""«Сегодня»: дата, точки дня и стрелка, близкие на сайте и в аккаунте, английская версия,
нижняя панель на узком экране и «Поделиться темой» без системного окна."""
import datetime as dt
import re

from playwright.sync_api import Page, expect

from conftest import BASE
from flows import login, open_pair_pay, pay, register
from test_pair import calc_pair

TODAY = dt.datetime(2026, 11, 12, 11, 0, 0)


def open_today(page: Page, lang: str = "ru") -> None:
    page.clock.set_fixed_time(TODAY)
    page.goto(f"{BASE}/{lang}/today", wait_until="domcontentloaded")


def enter_date(page: Page, day: str = "31", month: str = "3", year: str = "1993") -> None:
    page.locator("#today #fd").fill(day)
    page.locator("#today #fm").select_option(month)
    page.locator("#today #fy").fill(year)
    page.locator("#today #dform button[type=submit]").click()


def test_date_lights_every_point_of_the_day_and_the_hand_follows_the_tab(page: Page):
    open_today(page)
    enter_date(page)
    # 12.11.2026 for 31.03.1993: energy 7 stands in three points
    tabs = page.locator("#today .ptab")
    expect(tabs).to_have_count(3)
    expect(page.locator("#today .ptab.on")).to_have_text("Духовная мужская линия рода")
    for key, angle in (("G", "-45.0"), ("K", "-90.0"), ("F", "-135.0")):
        page.locator(f"#today .ptab[data-k={key}]").click()
        expect(page.locator("#today #hand")).to_have_attribute("transform", f"rotate({angle} 200 200)")
    page.reload()
    expect(page.locator("#today .ptab")).to_have_count(3)  # the date is remembered without a checkbox


def test_second_close_person_keeps_the_name_typed_right_after_the_first(page: Page):
    # a live clock: under a frozen one both people get the same id (newPersonId is Date.now)
    page.goto(f"{BASE}/ru/today", wait_until="domcontentloaded")
    enter_date(page)
    page.locator("#today .modetabs a[data-mode=pair]").click()
    for i, name in enumerate(("Аня", "Борис"), 1):
        page.locator("#today [data-act=add-open]").first.click()
        form = page.locator("#today form[data-form=person]")
        form.locator("[name=name]").press_sequentially(name[:2], delay=50)
        # a late render mid-typing, as when the pair texts arrive over a slow network
        page.set_viewport_size({"width": 900 if i == 1 else 1360, "height": 950})
        page.keyboard.type(name[2:], delay=50)
        form.locator("[name=d]").fill(str(10 + i))
        form.locator("[name=m]").select_option("4")
        form.locator("[name=y]").fill(str(1990 + i))
        form.locator("button[type=submit]").click()
        expect(page.locator("#today .person", has_text=name)).to_be_visible()


def test_close_person_is_added_and_removed_with_the_cross(page: Page):
    open_today(page)
    enter_date(page)
    page.locator("#today .modetabs a[data-mode=pair]").click()
    page.locator("#today [data-act=add-open]").first.click()
    form = page.locator("#today form[data-form=person]")
    form.locator("[name=name]").fill("Аня")
    form.locator("[name=d]").fill("14")
    form.locator("[name=m]").select_option("7")
    form.locator("[name=y]").fill("1990")
    form.locator("button[type=submit]").click()
    person = page.locator("#today .person", has_text="Аня")
    expect(person).to_be_visible()
    person.click()
    page.locator("#today .pdel").click()
    expect(page.locator("#today .person", has_text="Аня")).to_have_count(0)


def test_dates_added_by_hand_follow_the_account_to_another_browser(page: Page, browser, mail):
    register(page, mail)
    open_today(page)
    enter_date(page)
    page.locator("#today .modetabs a[data-mode=pair]").click()
    page.locator("#today [data-act=add-open]").first.click()
    form = page.locator("#today form[data-form=person]")
    form.locator("[name=name]").fill("Олег")
    form.locator("[name=d]").fill("2")
    form.locator("[name=m]").select_option("1")
    form.locator("[name=y]").fill("1988")
    form.locator("button[type=submit]").click()
    expect(page.locator("#today .person", has_text="Олег")).to_be_visible()

    other = browser.new_context(viewport={"width": 1360, "height": 950}, locale="ru-RU").new_page()
    try:
        login(other, mail)
        open_today(other)
        # «Моя дата» follows the account too (today_choice, owner's decision 22.11.2026): no date form here
        expect(other.locator("#today #cap h2")).to_be_visible(timeout=30_000)
        other.locator("#today .modetabs a[data-mode=pair]").click()
        expect(other.locator("#today .person", has_text="Олег")).to_be_visible()
    finally:
        other.context.close()


def test_english_page_has_no_russian_and_english_links(page: Page):
    open_today(page, "en")
    enter_date(page)
    widget = page.locator("#today div.today").first
    expect(widget).to_contain_text("My day")
    assert not re.search(r"[А-Яа-яЁё]", widget.inner_text())
    hrefs = page.locator("#today a[href^='/']").evaluate_all("els => els.map(a => a.getAttribute('href'))")
    assert hrefs and all(h.startswith("/en/") for h in hrefs), hrefs
    expect(page.locator(".site-header .hnav a[href='/en/today']")).to_be_visible()


def test_narrow_window_moves_sections_to_the_bottom_bar_without_hydration_errors(page: Page):
    errors: list[str] = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.set_viewport_size({"width": 390, "height": 800})
    open_today(page)
    expect(page.locator("[data-testid=bottom-nav]")).to_be_visible()
    expect(page.locator("[data-testid=bottom-nav] a.on")).to_contain_text("Сегодня")
    expect(page.locator(".site-header .hnav")).to_be_hidden()
    page.set_viewport_size({"width": 1360, "height": 800})
    expect(page.locator("[data-testid=bottom-nav]")).to_be_hidden()
    expect(page.locator(".site-header .hnav")).to_be_visible()
    assert not [e for e in errors if "hydrat" in e.lower() or "didn't match" in e], errors


def test_theme_of_the_day_has_nothing_to_share(page: Page):
    # owner 15.11.2026: only a bought matrix, pair or individual reading is shared, never the theme of the day
    open_today(page)
    enter_date(page)
    page.locator("#today .modetabs a[data-mode=pair]").click()
    expect(page.locator("#today #theme")).to_be_visible()
    expect(page.locator("#today [data-act=share]")).to_have_count(0)


def test_bought_pair_opens_its_spheres_without_a_subscription(page: Page, mail):
    calc_pair(page)
    open_pair_pay(page)
    assert pay(page, mail) == ""
    open_today(page)
    enter_date(page)
    page.locator("#today .modetabs a[data-mode=pair]").click()
    page.locator("#today .person", has_text="Виктория").click()
    page.locator("#today [data-act=sph-next]").first.click()
    page.locator("#today [data-act=sph-next]").first.click()
    lock = page.locator("#today .pd-lock")
    expect(lock).to_contain_text("в полном разборе пары")
    expect(lock.locator(".lk svg")).to_have_count(0)
    expect(lock).not_to_contain_text("Входит в подписку")
    expect(lock.get_by_role("link", name="Открыть разбор пары")).to_have_attribute("href", re.compile(r"^/ru/readings/\d+$"))
