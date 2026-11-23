"""VK ID sign-in through the page, the BFF and the API, with the stand's VK stand-in (vk_mock.py).

The browser never reaches the real VK: conftest maps its hosts to nowhere, and id.vk.ru/authorize is
answered here — as VK does after «Разрешить» — with a code that carries the person and the PKCE
challenge of this very attempt. The stand-in then checks the verifier the API sends against it.
"""
from __future__ import annotations

import base64
import json
import random
import re
import urllib.parse
import urllib.request

import pytest
from playwright.sync_api import Page, Route

import flows
from conftest import BASE, REMOTE

pytestmark = pytest.mark.skipif(REMOTE, reason="the remote test contour talks to the real VK ID")


@pytest.fixture(autouse=True)
def own_address(request) -> None:
    # the API lets one address through the VK email step 10 times in 5 minutes; each test is a visitor of its own
    if "page" in request.fixturenames:
        request.getfixturevalue("page").set_extra_http_headers(
            {"X-Real-IP": f"10.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"})


def person(email: str = "", **extra) -> dict:
    return {"user_id": str(random.randint(10**8, 10**9)), "first_name": "Тест", "last_name": "Вконтактов",
            "email": email, "avatar": "", **extra}


def answer_as_vk(page: Page, who: dict) -> None:
    def authorize(route: Route) -> None:
        query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(route.request.url).query))
        code = "e2e." + base64.urlsafe_b64encode(json.dumps(
            {"challenge": query["code_challenge"], "person": who}).encode()).decode().rstrip("=")
        back = query["redirect_uri"] + "?" + urllib.parse.urlencode(
            {"code": code, "state": query["state"], "device_id": "e2e-device", "type": "code_v2"})
        route.fulfill(status=302, headers={"Location": back})
    page.route("https://id.vk.ru/authorize**", authorize)


def press_vk(page: Page) -> None:
    # without the real VK the frame with a VK session never loads; after its 5-second wait the SDK
    # draws its own «Войти с VK ID»
    page.locator("[data-testid=vk-signin-sdk] [data-test-id=oneTap][data-state=not_loaded]").wait_for(timeout=15_000)
    page.get_by_test_id("vk-signin-sdk").get_by_text("Войти с VK ID").click()


def on_vk_data(page: Page) -> None:
    page.wait_for_url("**/ru/vk-data?next=**", timeout=20_000)
    page.get_by_test_id("vk-data").wait_for()


def take_vk_email(page: Page, mail: str) -> None:
    # a new person picks the address on «Данные из VK ID»; VK's own is chosen by default
    on_vk_data(page)
    assert mail in page.get_by_test_id("vk-email-choice-vk").inner_text()
    assert "Продолжая, вы принимаете оферту" in page.get_by_test_id("vk-data-accept").inner_text()
    page.get_by_test_id("vk-data-continue").click()


def test_new_person_signs_in_with_vk_and_sees_the_page_in_the_cabinet(page: Page, mail: str):
    answer_as_vk(page, person(mail))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    take_vk_email(page, mail)
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email_verified_at"]
    page.goto(f"{BASE}/ru/account?tab=profile", wait_until="domcontentloaded")
    state = page.get_by_test_id("profile-vk-state")
    state.wait_for()
    assert "Тест Вконтактов" in state.inner_text()
    assert page.get_by_test_id("profile-vk-page").get_attribute("href").startswith("https://vk.com/id")


def open_letter(page: Page, api_log) -> None:
    line = api_log("kind=vk_link")
    assert line, "письма VK ID нет в логе"
    link = line[line.index("http"):].split()[0]
    page.goto(BASE + link[re.search(r"/(ru|en)/", link).start():], wait_until="domcontentloaded")


def test_vk_without_email_asks_for_one_and_a_new_address_opens_the_account_from_its_letter(page: Page, mail: str, api_log):
    answer_as_vk(page, person())
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    assert page.locator("h1").inner_text() == "Данные из VK ID"
    assert page.get_by_test_id("vk-email-choice-vk").count() == 0
    page.get_by_test_id("vk-email-input").fill(mail)
    page.get_by_test_id("vk-data-continue").click()
    assert mail in page.get_by_test_id("vk-email-sent").inner_text()
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"] is None
    # the letter is opened in another browser (a phone, a mail app): the waiting page signs in by itself
    elsewhere = page.context.browser.new_context()
    try:
        open_letter(elsewhere.new_page(), api_log)
        page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    finally:
        elsewhere.close()
    me = page.request.get(f"{BASE}/api/auth/me").json()
    assert me["user"]["email"] == mail and me["user"]["email_verified_at"]
    assert me["vk"]["name"] == "Тест Вконтактов"


def test_leaving_the_email_step_brings_back_the_vk_buttons_and_the_password_form(page: Page):
    # regression 22.11: after «Войти другим способом» the form showed only «или» without any VK button
    answer_as_vk(page, person())
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-email-cancel").click()
    page.wait_for_url(f"{BASE}/ru/login**", timeout=20_000)
    page.locator("[data-testid=vk-signin-sdk] [data-test-id=oneTap]").wait_for(timeout=15_000)
    page.locator("[data-testid=vk-signin-mail] .VkIdSdk_oauth_item").wait_for(timeout=15_000)
    assert page.get_by_test_id("auth-password").count() == 1
    assert page.locator("h1").inner_text() == "Вход"
    press_vk(page)
    on_vk_data(page)


def test_typed_email_of_an_existing_account_links_vk_from_the_letter(page: Page, mail: str, api_log):
    flows.confirmed(page, mail)
    page.context.clear_cookies()
    who = person()
    answer_as_vk(page, who)
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-email-input").fill(mail)
    page.get_by_test_id("vk-data-continue").click()
    sent = page.get_by_test_id("vk-email-sent")
    sent.wait_for(timeout=15_000)
    assert mail in sent.inner_text()
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"] is None
    open_letter(page, api_log)
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    me = page.request.get(f"{BASE}/api/auth/me").json()
    assert me["user"]["email"] == mail and me["vk"]["name"] == "Тест Вконтактов"
    # the next VK sign-in finds the account by the VK page, the email is not asked again
    page.context.clear_cookies()
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email"] == mail


def test_cabinet_links_and_unlinks_vk(page: Page, mail: str):
    flows.register(page, mail)
    answer_as_vk(page, person("other-" + mail))
    page.goto(f"{BASE}/ru/account?tab=profile", wait_until="domcontentloaded")
    # the page leaves for VK and comes back to the same address: wait for the linked state itself
    with page.expect_response(lambda response: "/api/auth/vk/callback" in response.url, timeout=20_000):
        page.get_by_test_id("profile-vk-link").click()
    page.get_by_test_id("profile-vk-state").filter(has_text="Тест Вконтактов").wait_for(timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email"] == mail
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_test_id("profile-vk-unlink").click()
    page.get_by_test_id("profile-vk-link").wait_for(timeout=15_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["vk"] is None


def test_after_vk_sign_in_the_purchase_continues(page: Page, mail: str):
    answer_as_vk(page, person(mail))
    order = "arcana-1-0123abcd"
    page.goto(f"{BASE}/ru/login?order={order}", wait_until="domcontentloaded")
    press_vk(page)
    take_vk_email(page, mail)
    page.wait_for_url(f"**/ru/pay/done?order={order}", timeout=20_000)


def test_another_address_than_vk_gives_lets_in_only_from_its_letter(page: Page, mail: str, api_log):
    answer_as_vk(page, person("vk-" + mail, birthday="31.03.1993", sex=1))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-email-choice-other").click()
    # the date boxes stay: the choice travels in the letter and its link applies it, no second form
    page.get_by_test_id("vk-data-save").uncheck()
    assert page.get_by_test_id("vk-data-create").is_checked() and page.get_by_test_id("vk-data-create").is_enabled()
    page.get_by_test_id("vk-email-input").fill(mail)
    page.get_by_test_id("vk-data-continue").click()
    assert mail in page.get_by_test_id("vk-email-sent").inner_text()
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"] is None
    open_letter(page, api_log)
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    me = page.request.get(f"{BASE}/api/auth/me").json()
    assert me["user"]["email"] == mail and me["user"]["email_verified_at"]
    # «Моя дата» left unset still shows the first personal chart (api/app/routers/people.py _default_me)
    assert len(page.request.get(f"{BASE}/api/readings?product=personal").json()["items"]) == 1


def test_vk_data_step_saves_my_date_and_creates_the_chart(page: Page, mail: str):
    # the email choice and the VK date are one form: a new person answers both with one «Продолжить»
    answer_as_vk(page, person(mail, birthday="31.03.1993", sex=1))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    step = page.get_by_test_id("vk-data")
    assert mail in page.get_by_test_id("vk-email-choice-vk").inner_text()
    assert "31 марта 1993 · женщина" in step.inner_text()
    # the chart box does not depend on the date box: the date is known either way
    page.get_by_test_id("vk-data-save").uncheck()
    assert page.get_by_test_id("vk-data-create").is_enabled() and page.get_by_test_id("vk-data-create").is_checked()
    page.get_by_test_id("vk-data-save").check()
    page.get_by_test_id("vk-data-continue").click()
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    assert page.request.get(f"{BASE}/api/people").json()["me"] == {"birth": "1993-03-31", "sex": "f"}
    assert len(page.request.get(f"{BASE}/api/readings?product=personal").json()["items"]) == 1
    # «Моя дата» is set now: the next VK sign-in goes straight to the destination
    page.context.clear_cookies()
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)


def test_my_date_alone_reaches_the_account(page: Page, mail: str):
    # audit 23.11 N1: «Сохранить» without «Создать» left the date in this browser only
    answer_as_vk(page, person(mail, birthday="31.03.1993", sex=1))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-data-create").uncheck()
    page.get_by_test_id("vk-data-continue").click()
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    assert page.request.get(f"{BASE}/api/people").json()["me"] == {"birth": "1993-03-31", "sex": "f"}


def test_long_vk_address_fits_a_narrow_phone(page: Page):
    # audit 23.11 N3: VK's own address on the email choice ran past the card at 320 px
    page.set_viewport_size({"width": 320, "height": 800})
    answer_as_vk(page, person(f"verylongaddresswithoutanybreakpoints{random.randint(10**5, 10**6)}@vk.com"))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")


def test_long_address_stays_inside_the_account_and_payment_cards(page: Page):
    # audit 23.11 P1: the address ran past the card in the password block, on /pay, /report and the paid screen
    page.set_viewport_size({"width": 320, "height": 800})
    fits = "document.documentElement.scrollWidth <= document.documentElement.clientWidth"
    answer_as_vk(page, person(f"verylongaddresswithoutanybreakpoints{random.randint(10**5, 10**6)}@vk.com",
                              birthday="31.03.1993", sex=1))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-data-continue").click()
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    page.goto(f"{BASE}/ru/account?tab=profile", wait_until="domcontentloaded")
    page.get_by_role("button", name="Создать пароль").click()
    page.get_by_test_id("password-setup").get_by_role("button").click()
    page.get_by_test_id("password-setup").get_by_role("status").wait_for()
    assert page.evaluate(fits)
    page.goto(f"{BASE}/ru/report", wait_until="domcontentloaded")
    page.get_by_text("Вы вошли как").wait_for()
    assert page.evaluate(fits)
    page.goto(f"{BASE}/ru/pay/single", wait_until="domcontentloaded")
    page.get_by_test_id("pay-account").wait_for()
    assert page.evaluate(fits)
    page.get_by_test_id("pay-submit").click()
    page.get_by_test_id("account-email").wait_for(timeout=60_000)
    assert page.evaluate(fits)


def fail_once(page: Page, path: str, method: str) -> None:
    failed: list[bool] = []
    def answer(route: Route) -> None:
        if route.request.method == method and not failed:
            failed.append(True)
            route.fulfill(status=500, body="Internal Server Error")
        else:
            route.continue_()
    page.route(f"**{path}", answer)


def test_after_a_failed_date_write_continue_again_saves_it(page: Page, mail: str):
    # audit 23.11 P2: the retry went to the spent VK ticket and answered «Не удалось подтвердить вход»
    answer_as_vk(page, person(mail, birthday="31.03.1993", sex=1))
    fail_once(page, "/api/people", "PUT")
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-data-continue").click()
    page.get_by_test_id("vk-data").get_by_role("alert").wait_for()
    # the failed date does not cancel the chart
    assert len(page.request.get(f"{BASE}/api/readings?product=personal").json()["items"]) == 1
    page.get_by_test_id("vk-data-continue").click()
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    assert page.request.get(f"{BASE}/api/people").json()["me"] == {"birth": "1993-03-31", "sex": "f"}
    assert len(page.request.get(f"{BASE}/api/readings?product=personal").json()["items"]) == 1


def test_a_failed_date_write_from_the_letter_opens_the_date_form(page: Page, mail: str, api_log):
    # audit 23.11 P2: on the letter path the failure was swallowed and the person landed without the date
    answer_as_vk(page, person(birthday="31.03.1993", sex=1))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-email-input").fill(mail)
    page.get_by_test_id("vk-data-continue").click()
    page.get_by_test_id("vk-email-sent").wait_for(timeout=15_000)
    elsewhere = page.context.browser.new_context()
    try:
        landing = elsewhere.new_page()
        fail_once(landing, "/api/people", "PUT")
        open_letter(landing, api_log)
        on_vk_data(landing)
        landing.get_by_test_id("vk-data-continue").click()
        landing.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
        assert landing.request.get(f"{BASE}/api/people").json()["me"] == {"birth": "1993-03-31", "sex": "f"}
        assert len(landing.request.get(f"{BASE}/api/readings?product=personal").json()["items"]) == 1
    finally:
        elsewhere.close()


def test_existing_account_without_my_date_is_offered_the_vk_date_and_can_skip_it(page: Page, mail: str):
    flows.confirmed(page, mail)
    page.context.clear_cookies()
    answer_as_vk(page, person(mail, birthday="31.03.1993", sex=2))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    assert page.get_by_test_id("vk-email-choice-vk").count() == 0
    assert "31 марта 1993 · мужчина" in page.get_by_test_id("vk-data").inner_text()
    page.get_by_test_id("vk-data-skip").click()
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    assert page.request.get(f"{BASE}/api/people").json()["me"] is None


def test_letter_opened_elsewhere_keeps_where_the_person_was_going(page: Page, mail: str, api_log):
    # audit 23.11 F2: the letter's link led to the cabinet instead of saving the couple
    answer_as_vk(page, person())
    page.goto(f"{BASE}/ru/login?return=pair", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.get_by_test_id("vk-email-input").fill(mail)
    page.get_by_test_id("vk-data-continue").click()
    page.get_by_test_id("vk-email-sent").wait_for(timeout=15_000)
    elsewhere = page.context.browser.new_context()
    try:
        landing = elsewhere.new_page()
        open_letter(landing, api_log)
        landing.wait_for_url(f"{BASE}/ru/compatibility?save=1", timeout=20_000)
    finally:
        elsewhere.close()


def test_vk_form_switched_to_english_leads_to_the_english_cabinet(page: Page, mail: str, api_log):
    # audit 23.11 F6: after «English version» the waiting page went to the Russian cabinet
    answer_as_vk(page, person())
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    on_vk_data(page)
    page.goto(page.url.replace("/ru/vk-data", "/en/vk-data"), wait_until="domcontentloaded")
    assert "/en/login" in page.get_by_test_id("vk-email-cancel").get_attribute("href")
    page.get_by_test_id("vk-email-input").fill(mail)
    page.get_by_test_id("vk-data-continue").click()
    page.get_by_test_id("vk-email-sent").wait_for(timeout=15_000)
    elsewhere = page.context.browser.new_context()
    try:
        open_letter(elsewhere.new_page(), api_log)
        page.wait_for_url(f"{BASE}/en/account", timeout=20_000)
    finally:
        elsewhere.close()


def test_after_unlinking_vk_the_passwordless_account_names_no_google(page: Page, mail: str):
    # audit 23.11 F3: with VK unlinked the password block said «Google» to an account that never had it
    answer_as_vk(page, person(mail))
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    press_vk(page)
    take_vk_email(page, mail)
    page.wait_for_url(f"{BASE}/ru/account", timeout=20_000)
    page.goto(f"{BASE}/ru/account?tab=profile", wait_until="domcontentloaded")
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_test_id("profile-vk-unlink").click()
    page.get_by_test_id("profile-vk-link").wait_for(timeout=15_000)
    page.get_by_role("button", name="Создать пароль").click()
    setup = page.get_by_test_id("password-setup")
    setup.wait_for()
    assert "Google" not in setup.inner_text() and "VK ID" not in setup.inner_text()


@pytest.mark.vk_live
def test_stand_in_errors_have_the_shape_of_real_vk_errors():
    """Run by hand (-m vk_live): the same broken exchange to id.vk.ru and to the stand-in."""
    form = urllib.parse.urlencode({"grant_type": "authorization_code", "code": "broken", "code_verifier": "a" * 64,
                                   "client_id": "54915116", "device_id": "", "redirect_uri": "https://arcana-sense.com/api/auth/vk/callback",
                                   "state": "s" * 40}).encode()
    real = json.load(urllib.request.urlopen(urllib.request.Request("https://id.vk.ru/oauth2/auth", data=form), timeout=15))
    import vk_mock
    fake = vk_mock.token(dict(urllib.parse.parse_qsl(form.decode())))
    assert set(real) >= {"error", "error_description", "state"} and set(fake) >= {"error", "error_description", "state"}
    assert real["state"] == fake["state"] == "s" * 40
