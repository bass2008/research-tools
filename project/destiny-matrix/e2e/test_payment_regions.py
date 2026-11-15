"""Локальная приёмка разделения платёжных провайдеров по доменам."""
import os
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from playwright.sync_api import expect

from conftest import BASE, REMOTE
from test_runtime_localization import switch

COM = os.environ.get("E2E_INTERNATIONAL_URL", "http://127.0.0.1:3000")
RU = os.environ.get("E2E_RUSSIAN_URL", "http://localhost:3000")
EN_MESSAGE = "There are currently no payment methods available for your region"
RU_MESSAGE = "На данный момент нет доступной оплаты для вашего региона"
ARTIFACTS = Path(os.environ.get("PAYMENT_REGION_ARTIFACTS", "/tmp/arcana-payment-regions"))
pytestmark = pytest.mark.skipif(REMOTE, reason="Этот сценарий проверяет локальный mock, без живого банка")


@pytest.mark.parametrize("width", [1360, 390])
def test_com_pays_in_both_languages(page, width):
    # tools/seo/domain-migration.md, Release 2: .com shares the Russian connection, in every language
    page.set_viewport_size({"width": width, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(COM + "/pay/single")
    expect(page.get_by_test_id("pay-modal")).to_be_visible()
    expect(page.locator("main")).not_to_contain_text(EN_MESSAGE)
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(ARTIFACTS / f"com-en-{width}.png"), full_page=True)
    switch(page, "ru")
    expect(page.get_by_test_id("pay-modal")).to_be_visible()
    expect(page.locator("main")).not_to_contain_text(RU_MESSAGE)
    page.screenshot(path=str(ARTIFACTS / f"com-ru-{width}.png"), full_page=True)
    assert errors == []


def test_com_does_not_accept_spoofed_context_or_provider(page, mail):
    # .com pays with its own connections only: one it lacks is refused whatever the headers claim
    response = page.request.post(COM + "/api/payments/start",
        headers={"Accept-Language": "en", "X-Arcana-Site-Origin": RU, "X-Forwarded-Host": urlsplit(RU).netloc},
        data={"tariff": "single", "email": mail, "birth": "1993-03-31", "provider": "tbank"})
    assert response.status == 403, response.text()
    for language in ("en", "ru"):
        providers = page.request.get(COM + "/api/tariffs", headers={"Accept-Language": language}).json()["payment_providers"]
        assert [item["provider"] for item in providers] == ["mock"]


def test_ru_checkout_and_shared_purchase_on_com(page, mail):
    # Known password on COM; RU payment grants the same account's rights.
    assert page.request.post(COM + "/api/auth/register", data={"email": mail, "password": "123"}).ok
    page.goto(RU + "/pay/single")
    expect(page.get_by_test_id("pay-modal")).to_be_visible()
    expect(page.get_by_test_id("language-en")).to_have_count(1)
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(ARTIFACTS / "ru-checkout.png"), full_page=True)
    response = page.request.post(RU + "/api/payments/start", data={
        "tariff": "single", "email": mail, "birth": "1993-03-31", "sex": "f", "provider": "mock"})
    assert response.ok, response.text()
    bought = response.json()
    assert bought["paid"] and bought["provider"] == "mock"
    me = page.request.get(COM + "/api/auth/me").json()
    assert me["owned"] == 1
    page.goto(COM + f"/report?m={bought['matrix_id']}")
    expect(page.locator("html")).to_have_attribute("lang", "en")
    expect(page.locator("[data-locked=true]")).to_have_count(0)
    switch(page, "ru")
    expect(page.locator("[data-locked=true]")).to_have_count(0)


def test_terms_distinguish_free_calculator_from_account_readings(page):
    page.goto(COM + "/terms")
    # one seller: the English offer is the translation of the Russian one, with the same free part and details
    expect(page.locator("main")).to_contain_text("free of charge and without registration")
    expect(page.locator("main")).to_contain_text("Tax ID (INN)")
    switch(page, "ru")
    page.wait_for_url(COM + "/ru/terms")
    # Release 2: Russian pages of .com carry the Russian seller's offer
    expect(page.locator("main")).to_contain_text("Результат работ передаётся заказчику в электронной форме в личном кабинете")
    expect(page.locator("main")).to_contain_text("ИНН")
