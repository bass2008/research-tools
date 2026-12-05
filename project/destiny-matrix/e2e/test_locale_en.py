"""English profile of the shared application (127.0.0.1 on the stand's port).

The domain selects the initial public language; the same frontend and API serve Russian.
"""
from __future__ import annotations

import re
import pytest
import requests
from playwright.sync_api import Page

from conftest import BASE, GATE

CYRILLIC = re.compile(r"[а-яёА-ЯЁ]")

# Страницы, на которых кириллица означает непереведённую строку. Разбор матрицы сюда не входит
# намеренно: его тексты приходят из корпуса, и их проверяет `content.validate`.
PAGES = (
    "/en/",
    "/encyclopedia/method",
    "/encyclopedia/author",
    "/contacts",
    "/terms",
    "/privacy",
    "/refund",
    "/app-purchase-terms",
    "/encyclopedia",
    "/encyclopedia/arcanum/7",
    "/encyclopedia/position/money",
    "/encyclopedia/chakra/anahata",
    "/encyclopedia/karmic-tail/18-9-9",
    "/encyclopedia/year",
    "/encyclopedia/year/7",
    "/login",
    "/account",
)


# Тестовый домен закрыт Basic Auth на уровне nginx; локальный стенд — нет. Реквизиты берёт
# conftest из того же файла, что и остальные прогоны.
AUTH = None if GATE is None else GATE


def _get(path: str):
    return requests.get(f"{BASE}{path}", timeout=30, auth=AUTH)


def _html(path: str) -> str:
    response = _get(path)
    response.raise_for_status()
    return response.text


@pytest.fixture(scope="module", autouse=True)
def only_english():
    # the root of the English domain is Russian (rootLocale): the profile shows in pages without a language prefix
    if '<html lang="en"' not in _get("/encyclopedia").text:
        pytest.skip("нужен английский профиль: E2E_URL=http://127.0.0.1:<порт стенда>")


# Подпись переключателя языка читается на языке той версии, куда он ведёт: «Русская версия»
# на английском сайте — это не забытая строка, а указатель.
SWITCH_LABEL = "Русская версия"


@pytest.mark.parametrize("path", PAGES)
def test_page_has_no_russian_left(path):
    html = _html(path).replace(SWITCH_LABEL, " ")
    # <script> с данными страницы исключён: в него попадают ключи корпуса, а не видимый текст
    body = re.sub(r"<script.*?</script>", " ", html, flags=re.S)
    text = re.sub(r"<[^>]+>", " ", body)
    found = sorted(set(CYRILLIC.findall(text)))
    assert not found, f"{path}: на странице осталась кириллица ({''.join(found)[:40]})"


@pytest.mark.parametrize("path", ("/en/", "/encyclopedia"))
def test_html_lang_and_locale(path):
    html = _html(path)
    assert '<html lang="en"' in html, f"{path}: язык страницы не английский"
    assert 'property="og:locale" content="en_US"' in html or '"og:locale"' not in html


def test_other_language_version_is_linked():
    """hreflang links the canonical language origins, including local stand profiles."""
    # Next печатает атрибут как `hrefLang`; в HTML регистр имени атрибута значения не имеет.
    html = _html("/en/").lower()
    links = dict(re.findall(r'<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"', html))
    local = BASE.startswith("http://127.0.0.1:")
    ru_origin = BASE.replace("127.0.0.1", "localhost") if local else "https://arcana-sense.ru"
    en_origin = BASE if local else "https://arcana-sense.com"
    assert links["ru"].rstrip("/") == ru_origin.rstrip("/")
    assert links["en"] == en_origin.rstrip("/") + "/en/"
    assert links["x-default"] == links["en"]


def test_payment_pages_take_payment_as_russian_pages_do():
    """English pages pay through the same connection as Russian ones (domain-migration.md, Release 2)."""
    for path in ("/pay", "/pay/single"):
        response = _get(path)
        assert "There are currently no payment methods available for your region" not in response.text
        status = response.status_code
        assert status == 200, f"{path}: ожидался 200, получен {status}"


def test_reading_keeps_paid_access_after_switching_language(page: Page):
    """Choosing English does not unlock paid content or change account rights."""
    page.goto(f"{BASE}/encyclopedia/position/money")
    page.wait_for_selector("h1")
    from playwright.sync_api import expect
    expect(page.locator('a[href^="/en/pay"]').first).to_be_visible()
    page.get_by_test_id("language-ru").click()
    expect(page.locator("html")).to_have_attribute("lang", "ru")
    expect(page.locator('a[href^="/ru/pay"]').first).to_be_visible()


def test_legal_pages_name_the_seller():
    """Оплата на .com идёт через то же подключение ИП, поэтому английские документы называют его."""
    # the Google Play seller's data come from the owner: until then ⟨…⟩ stands in their place and stops a release
    for path in ("/terms", "/privacy", "/refund", "/app-purchase-terms"):
        html = _html(path)
        assert "Borodaenko" in html, f"{path}: продавец не назван"
        assert "⟨" not in html, f"{path}: осталась заглушка реквизитов"
