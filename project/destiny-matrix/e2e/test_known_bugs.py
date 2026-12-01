"""Регрессии на дефекты первого круга (A1–A17), которые видно только в браузере.

A5, A12 и A16 живут в test_round2_bugs.py: там те же инварианты, но шире — все публичные страницы,
четыре ширины и три адреса 404. Держать по два теста на один инвариант значит гонять его дважды.
"""
from __future__ import annotations

import io

import json
import re
import urllib.request
import uuid

import pytest
from playwright.sync_api import expect

import pypdf

import flows
from conftest import ADMIN, BASE, absolute

pytestmark = pytest.mark.bug

DATE = r"\d{1,2} \w+ \d{4}"


def test_a1_payment_opens_the_card_shown_on_screen(page, mail):
    """A1. Сохранена женская карта на ту же дату — покупка мужской открывает женскую."""
    flows.register(page, mail)
    flows.calculate(page, 3, 3, 1993, "f")
    flows.save_current(page)

    flows.calculate(page, 3, 3, 1993, "m")
    page.goto(f"{BASE}/report", wait_until="networkidle")
    assert "мужская карта" in page.inner_text("main")

    flows.open_pay(page)
    flows.pay(page, mail)
    page.goto(f"{BASE}/report", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert "мужская карта" in page.inner_text("main"), \
        "оплатили мужскую карту, а открылась другая: " + page.inner_text("main")[:120]


def test_date_picked_before_hydration_is_the_one_that_gets_paid(page, mail):
    """Дата, выбранная до подключения React, не подменяется примером — и платёж идёт за неё.

    React монтируется со своим начальным состоянием и стирает то, что человек уже выбрал в полях.
    Пример карты на главной считается сам для «сегодня минус тридцать лет», поэтому подмена
    выглядела правдоподобно: на экране появлялась дата, которую никто не вводил, и платёж уходил
    за неё. Тот же класс, что A1: платим за то, что на экране.
    """
    flows.register(page, mail)
    flows.slow_scripts(page)
    page.goto(BASE, wait_until="commit")
    page.select_option("#d", "12")
    page.select_option("#m", "12")
    page.select_option("#y", "1992")
    page.get_by_test_id("sex-m").click()
    page.get_by_test_id("calc-submit").click()
    page.wait_for_timeout(1200)

    shown = page.locator("#result").inner_text()
    assert "12 декабря 1992" in shown, f"выбор до гидратации потерян, на экране: {shown[:120]}"

    flows.open_pay(page)
    assert "12 декабря 1992" in page.locator(".paybox").first.inner_text(), \
        "форма оплаты предлагает не ту дату, что на экране"
    flows.pay(page, mail)
    page.goto(f"{BASE}/report", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert "12 декабря 1992" in page.inner_text("main"), \
        "оплачена не та дата, которую выбрали: " + page.inner_text("main")[:160]


def test_forms_never_put_the_password_in_the_address(page, mail):
    """Пока React не подключился, обработчик отправки не привязан, и браузер отправляет форму сам:
    почта с паролем уходили в строку адреса, а оттуда в логи сервера и в историю браузера.

    Защита двойная, и проверяем обе половины на странице с отключённым кодом: поля недоступны,
    пока форма не готова, а сама форма объявлена методом POST — значит даже при нативной отправке
    значения уйдут в теле запроса, а не в адресе.
    """
    flows.no_scripts(page)
    for path in ("/register", "/login"):
        page.goto(f"{BASE}{path}", wait_until="domcontentloaded")
        page.wait_for_timeout(400)

        assert page.locator("#email").is_disabled(), f"{path}: поле почты открыто до готовности"
        assert page.locator("#password").is_disabled(), f"{path}: поле пароля открыто до готовности"
        assert page.locator("form").first.get_attribute("method") == "post", \
            f"{path}: форма отправляется методом GET — значения уйдут в адрес"

        page.keyboard.press("Enter")
        page.wait_for_timeout(800)
        assert "password=" not in page.url and "@" not in page.url, \
            f"после отправки без кода в адресе оказались данные: {page.url}"


def test_registration_on_a_slow_page_needs_no_consent_box(page, mail):
    """Галочек согласия нет (решение 22.11.2026): регистрация — акцепт оферты, под кнопкой строка
    условий. Форма на медленной странице всё так же доходит до письма о подтверждении."""
    flows.slow_scripts(page)
    page.goto(f"{BASE}/register", wait_until="commit")
    page.fill("#email", mail)
    page.fill("#password", "1234")
    expect(page.locator(".consent input")).to_have_count(0)
    expect(page.get_by_test_id("auth-accept")).to_contain_text(
        "Продолжая, вы принимаете оферту и политику обработки персональных данных.")
    page.get_by_test_id("auth-submit").click()
    expect(page.get_by_test_id("signup-sent")).to_be_visible(timeout=30_000)


def test_registration_page_signs_in_by_itself_when_the_letter_is_opened_elsewhere(page, mail, api_log):
    """Ссылку из письма часто открывают в почтовом приложении или на телефоне: страница «Подтвердите
    почту» тогда входит сама, а не висит (api/app/letter_wait.py)."""
    page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
    page.fill("#email", mail)
    page.fill("#password", "1234")
    page.get_by_test_id("auth-submit").click()
    expect(page.get_by_test_id("signup-sent")).to_be_visible(timeout=30_000)
    line = api_log("kind=signup")
    assert line, "письма о регистрации нет в логе"
    link = line[line.index("http"):].split()[0]
    elsewhere = page.context.browser.new_context()
    try:
        elsewhere.new_page().goto(BASE + link[link.index("/ru/"):], wait_until="domcontentloaded")
        page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    finally:
        elsewhere.close()
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email"] == mail


def test_the_first_of_two_registration_letters_signs_the_waiting_page_in(page, mail, api_log):
    """Аудит 23.11, N2: письмо отправили дважды и открыли первое — страница «Подтвердите почту» ждала вечно."""
    links = []
    for _ in range(2):
        page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
        page.fill("#email", mail)
        page.fill("#password", "1234")
        page.get_by_test_id("auth-submit").click()
        expect(page.get_by_test_id("signup-sent")).to_be_visible(timeout=30_000)
        line = api_log("kind=signup")
        assert line, "письма о регистрации нет в логе"
        links.append(line[line.index("http"):].split()[0])
    assert links[0] != links[1]
    elsewhere = page.context.browser.new_context()
    try:
        elsewhere.new_page().goto(BASE + links[0][links[0].index("/ru/"):], wait_until="domcontentloaded")
        page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    finally:
        elsewhere.close()
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email"] == mail


def test_long_address_on_the_letter_page_fits_a_narrow_phone(page):
    """Аудит 23.11, F8: длинный адрес без мест переноса выходил за карточку «Подтвердите почту» на 320 px."""
    page.set_viewport_size({"width": 320, "height": 800})
    mail = f"verylongaddresswithoutanybreakpoints{uuid.uuid4().hex[:12]}@example.ru"
    page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
    page.fill("#email", mail)
    page.fill("#password", "1234")
    page.get_by_test_id("auth-submit").click()
    expect(page.get_by_test_id("signup-sent")).to_be_visible(timeout=30_000)
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")


def test_a3_second_tab_forgets_the_previous_person(page, mail):
    """A3. Человек сменился в одной вкладке — вторая, оставленная открытой, показывает прежнего."""
    flows.buy(page, mail, 4, 4, 1994)
    second = page.context.new_page()
    second.goto(f"{BASE}/account", wait_until="networkidle")
    second.wait_for_timeout(800)
    # the header no longer shows the email: the buyer's purchase in the cabinet identifies the person
    assert "4 апреля 1994" in second.inner_text("body")

    flows.logout(page)
    other = f"other-{uuid.uuid4().hex[:8]}@example.ru"
    flows.register(page, other)

    second.bring_to_front()
    second.wait_for_timeout(2500)
    body = second.inner_text("body")
    assert mail not in body, f"вкладка показывает почту предыдущего человека: {body[:200]}"
    assert "4 апреля 1994" not in body, f"вкладка показывает покупку предыдущего человека: {body[:200]}"


def test_a4_target_list_button_and_request_agree(page, mail):
    """A4. Список «Платёж откроет», надпись на кнопке и уходящий запрос должны звать одну дату."""
    flows.register(page, mail)
    flows.calculate(page, 5, 5, 1985)
    flows.save_current(page)
    known = flows.matrix_ids(page)

    sent: dict = {}

    def catch(route):
        sent.update(json.loads(route.request.post_data or "{}"))
        route.abort()

    page.route("**/payments/start", catch)
    page.goto(f"{BASE}/pay/single?m={max(known) + 50}", wait_until="networkidle")
    page.wait_for_timeout(1500)

    chosen = page.evaluate("""() => {
      const s = document.querySelector('[data-testid=pay-target-note]');
      return s ? s.innerText : null;
    }""")
    button = page.get_by_test_id("pay-submit").inner_text()
    flows.fill_email(page, mail)
    if page.get_by_test_id("pay-password").count():
        page.get_by_test_id("pay-password").fill("1234")
    flows.agree(page)
    page.get_by_test_id("pay-submit").click(force=True)
    page.wait_for_timeout(1500)

    # Ссылка называет запись, которой у человека нет: подставлять вместо неё другую дату
    # нельзя — платёж уходил бы не за то, что обещано. Цель остаётся пустой.
    date = re.search(DATE, chosen or "")
    if date:
        assert date.group(0) in button, f"список зовёт «{chosen}», кнопка «{button}»"
    else:
        assert not sent, f"цель не выбрана, а запрос ушёл: {sent}"
    assert sent.get("matrix_id") in (None, *known), \
        f"кнопка обещает «{button}», а запрос уходит за {sent}"


def test_a6_button_names_the_date_in_the_fields(page, mail):
    """A6. Без даты платить нечем: поля формы всегда стоят на дате, и кнопка называет именно её."""
    page.goto(f"{BASE}/pay/single", wait_until="networkidle")
    page.evaluate("() => { sessionStorage.clear(); localStorage.clear(); }")
    page.reload()
    page.wait_for_selector("[data-testid=pay-submit]:not([disabled])")
    page.select_option("[data-testid=pay-d]", "7")
    page.select_option("[data-testid=pay-m]", "7")
    page.select_option("[data-testid=pay-y]", "1987")
    expect(page.get_by_test_id("pay-submit")).to_contain_text("7 июля 1987")


def test_a7_back_after_payment_shows_the_paid_report(page, mail):
    """A7. После оплаты «назад» доводит до страницы разбора — она не должна быть закрытой."""
    flows.calculate(page, 8, 8, 1988)
    page.goto(f"{BASE}/report", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert flows.locked_sections(page) == 20

    flows.open_pay(page)
    flows.pay(page, mail)
    page.get_by_role("link", name="Открыть полный разбор").click()
    page.wait_for_timeout(1800)
    assert flows.locked_sections(page) == 0

    for _ in range(3):
        page.go_back()
        page.wait_for_timeout(1500)
        if page.url.rstrip("/").endswith("/report"):
            break
    assert page.url.rstrip("/").endswith("/report"), f"до разбора не дошли: {page.url}"
    assert flows.locked_sections(page) == 0, \
        f"«назад» вернуло закрытый разбор: замков {flows.locked_sections(page)}"


def test_a8_no_account_is_created_without_a_target(page, mail):
    """A8. Отказ по причине «нет такой даты» не должен создавать аккаунт и сессию."""
    page.goto(f"{BASE}/pay/single", wait_until="networkidle")
    page.wait_for_selector("[data-testid=pay-submit]:not([disabled])")
    page.select_option("[data-testid=pay-d]", "31")
    page.select_option("[data-testid=pay-m]", "2")
    page.select_option("[data-testid=pay-y]", "1995")
    page.get_by_test_id("pay-email").fill(mail)
    if page.get_by_test_id("pay-password").count():
        page.get_by_test_id("pay-password").fill("1234")
    flows.agree(page)
    page.get_by_test_id("pay-submit").click(force=True)
    expect(page.locator(".err")).to_contain_text("28")

    answer = page.request.get(f"{BASE}/api/auth/me")
    assert answer.json()["user"] is None, "аккаунт создан и сессия выдана, хотя платёж не начинался"


def test_a9_buy_button_after_payment_opens_the_form(page, mail):
    """A9. «Купить» после оплаты должен открывать форму, а не прошлый чек."""
    flows.buy(page, mail, 9, 9, 1989)
    flows.open_pay(page)
    assert page.get_by_test_id("pay-submit").count() == 1, \
        "на /pay остался чек, формы оплаты нет"


def test_a11_pdf_keeps_the_footer(page, mail, print_site):
    """A11. Подпись внизу разбора должна попадать в файл: лист упирался в предел формата."""
    flows.buy(page, mail, 14, 3, 1990, sex="f")
    page.get_by_role("link", name="Открыть полный разбор").click()
    page.wait_for_timeout(1500)
    button = page.get_by_test_id("save-pdf")
    expect(button).to_be_enabled(timeout=20_000)

    with page.expect_response(
        lambda r: "/api/reports/pdf" in r.url and r.status == 200, timeout=180_000
    ) as caught:
        button.click()
    url = absolute(caught.value.json()["url"])
    from urllib.parse import urlsplit
    if urlsplit(url).path == "/api/reports/file":
        assert urlsplit(url).netloc == urlsplit(BASE).netloc, "скачивание ушло на другой домен"
    with urllib.request.urlopen(url, timeout=90) as file:
        pdf = file.read()

    # Извлекаем pypdf, а не pdftotext: на этих шрифтах у части листа ломается ToUnicode,
    # и pdftotext не находит подпись, которая в файле есть. Проверяем продукт, а не извлекатель.
    pages = pypdf.PdfReader(io.BytesIO(pdf)).pages
    words = "".join(page.extract_text() or "" for page in pages)
    from urllib.parse import urlsplit
    assert "Arcana Sense" in words and urlsplit(print_site).netloc in words, "подписи сервиса внизу PDF нет"


def test_a13_terms_links_open_in_a_new_tab(page, mail):
    """A13. Ссылки в строке условий не должны уводить со страницы оплаты вместе с введёнными полями."""
    page.set_viewport_size({"width": 390, "height": 844})
    flows.calculate(page, 10, 10, 1990)
    flows.open_pay(page)
    targets = page.locator("[data-testid=pay-terms] a").evaluate_all(
        "els => els.map(e => e.getAttribute('target'))")
    assert targets and all(t == "_blank" for t in targets), \
        f"ссылки в строке условий открываются в этой же вкладке: {targets}"


def test_sitemap_is_published_only_on_the_live_site(page):
    """A17 — состав карты сайта проверяет юнит (app/sitemap.test.ts), здесь важно другое: карта
    публикуется только на боевом адресе. Закрытый контур не должен сдавать поиску список своих
    страниц — он и так закрыт паролем и robots.txt."""
    body = page.request.get(f"{BASE}/sitemap.xml").text()

    if BASE.rstrip("/") == "https://arcana-sense.ru":
        assert "/contacts" in body, "в карте сайта нет /contacts"
    else:
        assert "<loc>" not in body, f"закрытый контур публикует свои адреса: {body[:200]}"

def test_a14_admin_summary_counts_paid_payments_only(page, mail):
    """A14. «Оплачено X ₽ за N платежей»: сумма считается по оплаченным, а N — по всем строкам."""
    flows.buy(page, mail, 12, 12, 1992)
    flows.logout(page)
    flows.login(page, *ADMIN)
    page.goto(f"{BASE}/admin", wait_until="domcontentloaded")
    page.wait_for_timeout(2500)

    # the table shows one page, the summary covers every payment: count them through the api
    numbers = page.evaluate("""async () => {
      const all = {items: [], total: 0};
      for (let page = 1; ; page++) {
        const chunk = await (await fetch(`/api/admin/payments?page=${page}&page_size=200`)).json();
        all.items.push(...chunk.items); all.total = chunk.total;
        if (!chunk.items.length || all.items.length >= chunk.total) break;
      }
      const paid = all.items.filter((p) => p.state === 'paid').length;
      const cap = document.querySelector('[data-testid=admin-users]')
        ?.closest('.panel')?.querySelector('.cap')?.innerText ?? '';
      return {paid, all: all.total, cap};
    }""")
    said = re.search(r"за (\d+) плат[её]ж", numbers["cap"])
    assert said, f"сводки нет: {numbers['cap']!r}"
    assert int(said.group(1)) == numbers["paid"], (
        f"в сводке «{numbers['cap'].strip()}», а оплаченных строк {numbers['paid']} "
        f"из {numbers['all']}")
