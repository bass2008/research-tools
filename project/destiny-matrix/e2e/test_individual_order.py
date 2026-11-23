"""Индивидуальный разбор заказывают на лендинге: набор, люди каждого разбора и оплата —
всё до оплаты (docs/individual-reading.md, раздел «Заказ»)."""
import re

from playwright.sync_api import expect

import flows
from conftest import BASE


def test_couple_set_is_ordered_from_the_landing(page, mail):
    """Своя дата из блока связей встаёт в форму, у пары свои люди, заказ оплачивается;
    после трёх разборов наборы стоят по личной цене, обычная зачёркнута."""
    page.goto(f"{BASE}/individual", wait_until="networkidle")
    page.locator("#lm-bd").fill("05031990")
    page.locator(".lm-dform button").click()
    expect(page.locator(".lm-map-cap")).to_contain_text("05.03.1990")

    page.get_by_test_id("iset-couple").locator("a.iset-btn").click()
    expect(page.locator("fieldset.lp-person")).to_have_count(3)
    expect(page.locator("#lp-p0-y")).to_have_value("1990")
    page.locator("#lp-p1-y").select_option("1988")
    expect(page.get_by_test_id("iorder-dates")).to_contain_text("1988")

    page.get_by_test_id("iorder-email").fill(mail)
    page.get_by_test_id("iorder-password").fill("1234")
    expect(page.get_by_test_id("iorder-terms")).to_contain_text("вы принимаете оферту")
    expect(page.get_by_test_id("iorder-submit")).to_contain_text("3 590")
    page.get_by_test_id("iorder-submit").click()
    expect(page.get_by_test_id("iorder-done")).to_be_visible()

    # each ordered reading waits in the cabinet as "in progress", with the cards of its own dates
    page.goto(f"{BASE}/account", wait_until="networkidle")
    cards = page.get_by_test_id("individual-card")
    expect(cards).to_have_count(3)
    for card in cards.all():
        expect(card).to_have_attribute("data-status", "in-progress")
        expect(card.get_by_test_id("work-badge")).to_have_text("В работе")
        expect(card.locator(".afan img")).to_have_count(3)

    page.goto(f"{BASE}/individual", wait_until="networkidle")
    expect(page.get_by_test_id("isale-perk")).to_be_visible()
    expect(page.get_by_test_id("iset-selfYear").locator(".iset-price")).to_have_text(re.compile(r"2\s380\s₽\s*2\s990\s₽"))
    expect(page.get_by_test_id("iset-selfYear").locator(".iset-price s")).to_have_text(re.compile(r"2\s990\s₽"))


def test_an_old_pay_link_with_a_set_opens_the_landing_form(page):
    """Ссылка прежнего Золотого раздела `/pay?…#order` ведёт в форму заказа лендинга с тем же
    набором: на /pay индивидуальный больше не продаётся (docs/payments.md)."""
    page.goto(f"{BASE}/pay?personal=1&year=1&y=2027#order", wait_until="networkidle")
    page.wait_for_url("**/individual?personal=1&year=1&y=2027*")
    expect(page.locator('input[name="lp-set"][value="selfYear"]')).to_be_checked()
    expect(page.locator("#order")).to_be_in_viewport()


def test_the_year_widget_orders_on_the_landing_with_its_date(page):
    """«Заказать» в виджете года ведёт в форму заказа лендинга: разбор выбранного года и введённая
    дата уже в форме."""
    page.goto(f"{BASE}/year/7", wait_until="networkidle")
    widget = page.get_by_test_id("year-individual-offer")
    widget.locator("#year-links-bd").fill("24.05.1981")
    widget.locator(".lm-dform button.lm-btn-gold").click()
    expect(widget.locator(".lm-map-cap")).to_contain_text("24.05.1981")
    year = widget.locator(".yb-years button[aria-pressed=true]").inner_text()
    widget.get_by_test_id("year-offer-order").first.click()
    page.wait_for_url(f"**/individual?year=1&y={year}*")
    expect(page.locator('input[name="lp-set"][value="one"]')).to_be_checked()
    expect(page.locator(".lp-summary-card h3")).to_contain_text("год")
    expect(page.locator("#lp-y0-y")).to_have_value("1981")


def test_the_year_widget_follows_the_picked_year(page):
    """Другой год в виджете — другая матрица года: подпись схемы, кнопка показа и заказ этого года."""
    page.goto(f"{BASE}/year", wait_until="networkidle")
    widget = page.get_by_test_id("year-individual-offer")
    widget.locator("#year-links-bd").fill("17.09.1986")
    widget.locator("#year-links-bd").press("Enter")
    expect(widget.locator(".lm-map-cap")).to_contain_text("17.09.1986")
    other = widget.locator(".yb-years button[aria-pressed=false]")
    year = other.inner_text()
    other.click()
    expect(widget.locator(".lm-map-cap")).to_contain_text(f"17.09.1986 → {year}")
    expect(widget.locator(".lm-dform button.lm-btn-gold")).to_contain_text(year)
    expect(widget.get_by_test_id("year-offer-order").first).to_contain_text(year)
    expect(widget.get_by_test_id("year-offer-order").first).to_have_attribute("href", re.compile(rf"y={year}"))


def test_a_guest_signing_in_at_payment_sees_the_lower_price_before_the_bank(page, browser, mail):
    """Гость вводит почту и пароль владельца купленной даты: форма входит в аккаунт, показывает цену
    со скидкой и в банк не уходит, пока человек не нажмёт «Оплатить» ещё раз (docs/pricing.md, «вошёл»)."""
    flows.buy(page, mail, 12, 8, 1992, sex="f")
    guest = browser.new_context(viewport={"width": 1360, "height": 950}, locale="ru-RU").new_page()
    guest.goto(f"{BASE}/", wait_until="domcontentloaded")
    guest.evaluate("""() => localStorage.setItem('destiny.birth', JSON.stringify({birth: '1992-08-12', sex: 'f'}))""")
    guest.goto(f"{BASE}/individual?personal=1#order", wait_until="networkidle")
    expect(guest.locator("#lp-p0-y")).to_have_value("1992")
    guest.get_by_test_id("iorder-email").fill(mail)
    guest.get_by_test_id("iorder-password").fill("1234")
    expect(guest.get_by_test_id("iorder-consent")).to_have_count(0)
    expect(guest.get_by_test_id("iorder-submit")).to_contain_text(re.compile(r"1\s990\s₽"))
    guest.get_by_test_id("iorder-submit").click()
    expect(guest.get_by_test_id("iorder-repriced")).to_be_visible()
    expect(guest.get_by_test_id("iorder-done")).to_have_count(0)
    expect(guest.get_by_test_id("iorder-submit")).to_contain_text(re.compile(r"1\s600\s₽"))
    expect(guest.get_by_test_id("iorder-discount")).to_be_visible()
    guest.get_by_test_id("iorder-submit").click()
    expect(guest.get_by_test_id("iorder-done")).to_be_visible()
    guest.context.close()


def test_a_bought_date_is_offered_at_the_end_of_its_reading_with_a_discount(page, mail):
    """Купивший автоматический разбор видит в его конце индивидуальный: 390 ₽ за купленную дату
    учтены и в блоке, и в форме, и в сумме заказа; на другой дате скидки нет (docs/individual-reading.md)."""
    flows.buy(page, mail, 12, 8, 1992, sex="f")
    matrix = flows.matrix_ids(page)[0]
    page.goto(f"{BASE}/matrices/{matrix}", wait_until="networkidle")
    offer = page.get_by_test_id("owned-offer-personal")
    expect(offer).to_contain_text("Вы прочитали разделы по отдельности")
    expect(offer.get_by_test_id("owned-offer-discount")).to_contain_text("390")
    expect(offer.get_by_test_id("owned-offer-order")).to_contain_text(re.compile(r"1\s600\s₽"))
    offer.get_by_test_id("owned-offer-order").click()
    page.wait_for_url("**/individual?personal=1*")
    expect(page.get_by_test_id("iorder-submit")).to_contain_text(re.compile(r"1\s600\s₽"))
    expect(page.get_by_test_id("iorder-discount")).to_be_visible()
    page.locator("#lp-p0-y").select_option("1993")
    expect(page.get_by_test_id("iorder-submit")).to_contain_text(re.compile(r"1\s990\s₽"))
    page.locator("#lp-p0-y").select_option("1992")
    expect(page.get_by_test_id("iorder-terms")).to_contain_text("вы принимаете оферту")
    page.get_by_test_id("iorder-submit").click()
    expect(page.get_by_test_id("iorder-done")).to_be_visible()
