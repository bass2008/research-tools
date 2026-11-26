"""Google sign-in through the page, the BFF and the API, with the stand's Google stand-in (google_mock.py).

The browser never reaches Google: conftest maps accounts.google.com to nowhere, the GIS script is
replaced here by one that draws a plain button and, on a click, asks for a credential signed with the
stand-in's key for the nonce of this very attempt. The API checks it against the stand-in's public key.
"""
from __future__ import annotations

import random
import time
import urllib.parse
import uuid

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from google.auth import crypt, jwt
from playwright.sync_api import Page, Route, expect

import flows
import google_mock
from conftest import ADMIN, BASE, REMOTE

pytestmark = pytest.mark.skipif(REMOTE, reason="the remote test contour talks to the real Google")

ABROAD, RUSSIA = "8.8.8.8", "77.88.8.8"
GIS = """window.google = { accounts: { id: {
  initialize(options) { this.options = options; },
  renderButton(element, settings) {
    const button = document.createElement("button");
    button.type = "button"; button.dataset.testid = "gis-button";
    button.textContent = settings.text === "signup_with" ? "Sign up with Google" : "Sign in with Google";
    button.onclick = async () => {
      const query = new URLSearchParams({ nonce: this.options.nonce, aud: this.options.client_id });
      const answer = await fetch("https://accounts.google.com/e2e/credential?" + query);
      this.options.callback({ credential: await answer.text() });
    };
    element.replaceChildren(button);
  },
} } };"""


def signer() -> crypt.Signer:
    key = ec.derive_private_key(google_mock.SEED, ec.SECP256R1())
    public = key.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    assert public.decode() == google_mock.PUBLIC, "ключ заглушки и ключ тестов разошлись"
    private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                serialization.NoEncryption())
    return crypt.ES256Signer.from_string(private, key_id=google_mock.KID)


def answer_as_google(page: Page, email: str, subject: str | None = None) -> None:
    sign, sub = signer(), subject or str(random.randint(10**20, 10**21))

    def token(audience: str, nonce: str) -> str:
        now = int(time.time())
        claims = {"iss": "https://accounts.google.com", "aud": audience, "sub": sub, "email": email,
                  "email_verified": True, "nonce": nonce, "iat": now, "exp": now + 3600}
        return jwt.encode(sign, claims).decode()

    def credential(route: Route) -> None:
        query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(route.request.url).query))
        route.fulfill(status=200, body=token(query["aud"], query["nonce"]),
                      headers={"Access-Control-Allow-Origin": "*", "Content-Type": "text/plain"})

    def account_choice(route: Route) -> None:
        # «Привязать» in the cabinet: Google's window posts the token back to the registered address (response_mode=form_post)
        query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(route.request.url).query))
        assert query["response_type"] == "id_token" and query["response_mode"] == "form_post"
        fields = {"id_token": token(query["client_id"], query["nonce"]), "state": query["state"]}
        inputs = "".join(f'<input type="hidden" name="{k}" value="{v}">' for k, v in fields.items())
        route.fulfill(status=200, content_type="text/html", body=f'<form method="post" action="{query["redirect_uri"]}">'
                      f'{inputs}</form><script>document.forms[0].submit()</script>')

    page.route("https://accounts.google.com/gsi/client",
               lambda route: route.fulfill(status=200, body=GIS, content_type="application/javascript"))
    page.route("https://accounts.google.com/e2e/credential*", credential)
    page.route("https://accounts.google.com/o/oauth2/v2/auth*", account_choice)


def from_(page: Page, ip: str) -> None:
    page.set_extra_http_headers({"X-Real-IP": ip})


def gmail() -> str:
    return f"e2e-{uuid.uuid4().hex[:10]}@gmail.com"


def test_abroad_a_new_person_signs_up_with_google_and_has_a_confirmed_account(page: Page):
    from_(page, ABROAD)
    email = gmail()
    answer_as_google(page, email)
    page.goto(f"{BASE}/en/register", wait_until="domcontentloaded")
    google = page.get_by_test_id("gis-button")
    expect(google).to_have_text("Sign up with Google", timeout=20_000)
    google_box, vk_box = google.bounding_box(), page.get_by_test_id("vk-signin").bounding_box()
    if vk_box:
        assert google_box["y"] < vk_box["y"], "Google не первым в группе входа"
    google.click()
    page.wait_for_url(lambda url: "/register" not in url, timeout=20_000)
    me = page.request.get(f"{BASE}/api/auth/me").json()["user"]
    assert me["email"] == email and me["email_verified_at"]


def test_the_security_log_tells_google_from_a_password(page: Page):
    """The admin sees a Google sign-up as Google, not as a password registration, as with VK ID."""
    from_(page, ABROAD)
    email = gmail()
    answer_as_google(page, email)
    page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
    google = page.get_by_test_id("gis-button")
    expect(google).to_be_visible(timeout=20_000)
    google.click()
    page.wait_for_url(lambda url: "/register" not in url, timeout=20_000)
    flows.logout(page)
    flows.login(page, *ADMIN)
    page.goto(f"{BASE}/admin", wait_until="domcontentloaded")
    row = page.get_by_test_id("audit-row").filter(has_text=email).first
    expect(row).to_contain_text("регистрация через Google", timeout=20_000)


def test_in_russia_there_is_no_google_on_the_forms(page: Page):
    from_(page, RUSSIA)
    answer_as_google(page, gmail())
    # page.request does not carry the page's extra headers: the address goes explicitly
    config = page.request.get(f"{BASE}/api/auth/google/config", headers={"X-Real-IP": RUSSIA})
    assert config.headers["x-arcana-country"] == "RU" and config.json() == {"enabled": False, "client_id": None}
    for form in ("login", "register"):
        page.goto(f"{BASE}/ru/{form}", wait_until="domcontentloaded")
        expect(page.get_by_test_id("auth-email")).to_be_visible()
        page.wait_for_timeout(1500)
        expect(page.get_by_test_id("google-sign-in")).to_have_count(0)
    refused = page.request.post(f"{BASE}/api/auth/google/challenge", data={},
                                headers={"Origin": BASE, "Content-Type": "application/json", "X-Real-IP": RUSSIA})
    assert refused.status == 403 and refused.json()["code"] == "google_region_unavailable"


def test_a_confirmed_gmail_account_is_the_same_account_after_google(page: Page):
    email = gmail()
    assert flows.confirmed(page, email, "1234").ok
    before = page.request.get(f"{BASE}/api/auth/me").json()["user"]["id"]
    page.context.clear_cookies()
    from_(page, ABROAD)
    answer_as_google(page, email)
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").click(timeout=20_000)
    page.wait_for_url(lambda url: "/login" not in url, timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["id"] == before


def test_sign_in_methods_unlink_and_link_google_again(page: Page):
    from_(page, ABROAD)
    email = gmail()
    answer_as_google(page, email)
    page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").click(timeout=20_000)
    page.wait_for_url(lambda url: "/register" not in url, timeout=20_000)

    page.goto(f"{BASE}/ru/account?tab=profile", wait_until="domcontentloaded")
    methods = page.get_by_test_id("profile-sign-in-methods")
    expect(methods.get_by_role("heading")).to_have_text("Способы входа", timeout=20_000)
    expect(page.get_by_test_id("profile-google-state")).to_have_text(f"Привязан к {email}")
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_test_id("profile-google-unlink").click()
    expect(page.get_by_test_id("profile-google-state")).to_have_text("Вход в один клик через Google", timeout=15_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["google_profile"] is None

    # «Привязать», as VK ID's: Google's window returns to the cabinet the link was started from
    expect(page.get_by_test_id("profile-google-link")).to_have_text("Привязать")
    page.get_by_test_id("profile-google-link").click()
    page.wait_for_url(f"{BASE}/ru/account?tab=profile", timeout=20_000)
    expect(page.get_by_test_id("profile-google-state")).to_have_text(f"Привязан к {email}", timeout=15_000)

    # in Russia a linked Google is shown and can be unlinked, but not linked again
    from_(page, RUSSIA)
    page.reload(wait_until="domcontentloaded")
    expect(page.get_by_test_id("profile-google-unlink")).to_be_visible(timeout=20_000)
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_test_id("profile-google-unlink").click()
    expect(page.get_by_test_id("profile-google")).to_have_count(0, timeout=15_000)


def test_a_third_party_address_signs_in_from_its_letter(page: Page, mail: str, api_log):
    # Google vouches only for its own mailboxes: example.ru gets a letter, and its link opens the account
    from_(page, ABROAD)
    answer_as_google(page, mail)
    page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").click(timeout=20_000)
    expect(page.get_by_test_id("signup-sent")).to_contain_text(mail, timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"] is None, "вошёл до письма"
    line = api_log("kind=google_link")
    assert line, "письма Google нет в логе"
    link = line[line.index("http"):].split()[0]
    page.goto(BASE + link[link.index("/ru/"):], wait_until="domcontentloaded")
    page.wait_for_url(lambda url: "/account/confirm" not in url, timeout=20_000)
    me = page.request.get(f"{BASE}/api/auth/me").json()
    assert me["user"]["email"] == mail and me["google_profile"]["email"] == mail


def test_the_couple_survives_the_google_letter(page: Page, mail: str, api_log):
    # audit 24.11 №1: the letter's tab showed an empty compatibility form; it must open the saved couple,
    # as after a registration letter
    from_(page, ABROAD)
    page.goto(f"{BASE}/ru/compatibility", wait_until="domcontentloaded")
    expect(page.get_by_test_id("pair-submit")).to_be_enabled()
    if page.get_by_test_id("pair-add-names").count():
        page.get_by_test_id("pair-add-names").click()
    for who, (year, month, day), name in (("a", (1993, 3, 31), "Сергей"), ("b", (1994, 12, 28), "Виктория")):
        page.locator(f"#pair-{who}-name").fill(name)
        page.get_by_test_id(f"pair-{who}-d").select_option(str(day))
        page.get_by_test_id(f"pair-{who}-m").select_option(str(month))
        page.get_by_test_id(f"pair-{who}-y").select_option(str(year))
    page.get_by_test_id("pair-submit").click()
    expect(page.get_by_role("heading", name="Сергей и Виктория")).to_be_visible()
    page.get_by_test_id("pair-save-login").click()
    page.wait_for_url(lambda url: "return=pair" in url)
    answer_as_google(page, mail)
    page.get_by_test_id("gis-button").click(timeout=20_000)
    page.get_by_test_id("signup-sent").wait_for(timeout=20_000)
    line = api_log("kind=google_link")
    assert line, "письма Google нет в логе"
    link = line[line.index("http"):].split()[0]
    tab = page.context.new_page()
    tab.goto(BASE + link[link.index("/ru/"):], wait_until="domcontentloaded")
    tab.wait_for_url(lambda url: "/readings/" in url, timeout=20_000)
    expect(tab.get_by_role("heading", name="Сергей и Виктория")).to_be_visible()


def test_a_sign_in_page_left_open_still_signs_in_with_google(page: Page):
    # audit 24.11 №2: the challenge lives 5 minutes; a page left open renews it, the first click works
    page.clock.install()
    from_(page, ABROAD)
    email = gmail()
    answer_as_google(page, email)
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").wait_for(timeout=20_000)
    with page.expect_request(lambda request: request.url.endswith("/api/auth/google/challenge"), timeout=20_000):
        page.clock.run_for("04:30")
    page.get_by_test_id("gis-button").click()
    page.wait_for_url(lambda url: "/login" not in url, timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email"] == email


BACKGROUND = """window.__hidden = false;
Object.defineProperty(document, "visibilityState", { get: () => (window.__hidden ? "hidden" : "visible") });
document.hasFocus = () => !window.__hidden;"""


def to_background(page: Page, hidden: bool) -> None:
    page.evaluate("h => { window.__hidden = h; document.dispatchEvent(new Event('visibilitychange')); }", hidden)


def test_a_sign_in_page_left_in_a_background_tab_still_signs_in(page: Page):
    # audit 24.11 R1: a tab left in the background renewed nothing, the first click after coming back failed
    page.add_init_script(BACKGROUND)
    page.clock.install()
    from_(page, ABROAD)
    email = gmail()
    answer_as_google(page, email)
    page.goto(f"{BASE}/en/login", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").wait_for(timeout=20_000)
    to_background(page, True)
    with page.expect_request(lambda request: request.url.endswith("/api/auth/google/challenge"), timeout=20_000):
        page.clock.run_for("04:00")
    to_background(page, False)
    page.get_by_test_id("gis-button").click()
    page.wait_for_url(lambda url: "/login" not in url, timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email"] == email


def test_sign_in_methods_left_open_still_link_google(page: Page):
    # audit 24.11 R3: «Способы входа» took the challenge once
    from_(page, ABROAD)
    answer_as_google(page, gmail())
    page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").click(timeout=20_000)
    page.wait_for_url(lambda url: "/register" not in url, timeout=20_000)
    page.once("dialog", lambda dialog: dialog.accept())
    page.goto(f"{BASE}/ru/account?tab=profile", wait_until="domcontentloaded")
    page.get_by_test_id("profile-google-unlink").click(timeout=20_000)
    page.get_by_test_id("profile-google-link").wait_for(timeout=15_000)
    # the challenge is asked for on the press, not when the page opened: a page left open for long still links
    page.clock.install()
    page.clock.run_for("10:00")
    page.get_by_test_id("profile-google-link").click()
    expect(page.get_by_test_id("profile-google-unlink")).to_be_visible(timeout=20_000)


def test_a_google_of_another_account_is_refused_in_the_cabinet(page: Page, mail: str):
    from_(page, ABROAD)
    answer_as_google(page, gmail(), str(random.randint(10**20, 10**21)))
    page.goto(f"{BASE}/ru/register", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").click(timeout=20_000)
    page.wait_for_url(lambda url: "/register" not in url, timeout=20_000)
    flows.logout(page)
    flows.confirmed(page, mail)
    page.goto(f"{BASE}/ru/account?tab=profile", wait_until="domcontentloaded")
    page.get_by_test_id("profile-google-link").click(timeout=20_000)
    page.wait_for_url(f"{BASE}/ru/account?tab=profile", timeout=20_000)
    expect(page.get_by_test_id("profile-google").get_by_role("alert")).to_have_text(
        "Этот аккаунт Google уже привязан к другому аккаунту.", timeout=15_000)
    expect(page.get_by_test_id("profile-google-link")).to_be_visible()


def test_a_sign_in_page_behind_another_window_still_signs_in(page: Page):
    # audit 24.11 R1: a visible page without focus (another app in front) renewed nothing
    page.add_init_script("document.hasFocus = () => false;")
    page.clock.install()
    from_(page, ABROAD)
    email = gmail()
    answer_as_google(page, email)
    page.goto(f"{BASE}/ru/login", wait_until="domcontentloaded")
    page.get_by_test_id("gis-button").wait_for(timeout=20_000)
    with page.expect_request(lambda request: request.url.endswith("/api/auth/google/challenge"), timeout=20_000):
        page.clock.run_for("04:00")
    page.get_by_test_id("gis-button").click()
    page.wait_for_url(lambda url: "/login" not in url, timeout=20_000)
    assert page.request.get(f"{BASE}/api/auth/me").json()["user"]["email"] == email
