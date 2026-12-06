import base64
import datetime as dt
import hashlib
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from sqlalchemy import func, select

from app import audit, google_sign_in, letter_wait, mail, vk_id
from app.config import settings
from app.models import LetterWait, User, VkAuthChallenge, VkIdentity, utcnow
from conftest import signup

CLIENT = "54321"


class FakeVk:
    def __init__(self):
        self.calls, self.challenges = [], {}
        self.user = {"user_id": "777", "email": "Person@Mail.ru"}
        self.token = None
        self.fail = None

    def __call__(self, url, data=None, timeout=None):
        self.calls.append((url, dict(data)))
        if self.fail == "network":
            raise httpx.ConnectError("secret-network-detail")
        if url == vk_id.TOKEN_URL:
            if self.fail:
                return httpx.Response(400 if self.fail != "server_error" else 500,
                                      json={"error": self.fail, "error_description": "secret-description"})
            verifier = data["code_verifier"]
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
            assert self.challenges[data["state"]] == challenge
            return httpx.Response(200, json=self.token or {
                "access_token": "vk-access", "refresh_token": "r", "id_token": "i", "token_type": "Bearer",
                "expires_in": 3600, "user_id": int(self.user["user_id"]), "state": data["state"], "scope": "email"})
        assert url == vk_id.USER_INFO_URL and data == {"client_id": self.calls[0][1]["client_id"], "access_token": "vk-access"}
        return httpx.Response(200, json={"user": self.user})


@pytest.fixture()
def vk(monkeypatch):
    fake = FakeVk()
    monkeypatch.setattr(settings, "vk_id_client_id", CLIENT)
    monkeypatch.setattr(settings, "vk_id_service_token", "")
    monkeypatch.setattr(vk_id.httpx, "post", fake)
    monkeypatch.setattr(audit, "record", lambda *args, **kwargs: None)
    monkeypatch.setattr(mail, "send", lambda *args, **kwargs: True)
    google_sign_in._rates.clear()
    return fake


def start(client, vk):
    response = client.post("/api/auth/vk/challenge", json={})
    assert response.status_code == 200, response.text
    body = response.json()
    query = {k: v[0] for k, v in parse_qs(urlparse(body["url"]).query).items()}
    vk.challenges[query["state"]] = query["code_challenge"]
    return body, query


def finish(client, body, query, choose=True, **changes):
    response = client.post("/api/auth/vk", json={"challenge": body["challenge"], "state": query["state"],
                                                 "code": "vk-code", "device_id": "device-1", **changes})
    data = response.json() if response.headers.get("content-type", "").startswith("application/json") else {}
    # a new person with a VK email picks the address first; by default the one VK gave
    if choose and response.status_code == 409 and data.get("code") == "vk_email_required" and data.get("email"):
        return client.post("/api/auth/vk/email", json={"ticket": data["ticket"], "email": data["email"]})
    return response


def test_disabled_vk_id_fails_closed(client, monkeypatch):
    for value in ("", "abc", "0123"):
        monkeypatch.setattr(settings, "vk_id_client_id", value)
        assert client.get("/api/auth/vk/config").json() == {"enabled": False}
        assert client.post("/api/auth/vk/challenge", json={}).status_code == 503
        response = client.post("/api/auth/vk", json={"challenge": "A" * 43, "state": "B" * 43, "code": "c", "device_id": "d"})
        assert response.status_code == 503 and response.json()["code"] == "vk_disabled"


def test_challenge_builds_pkce_link_and_keeps_secrets_server_side(client, db, vk):
    assert client.get("/api/auth/vk/config").json() == {"enabled": True}
    body, query = start(client, vk)
    assert body["url"].startswith("https://id.vk.ru/authorize?")
    assert query["client_id"] == CLIENT and query["response_type"] == "code"
    assert query["redirect_uri"] == "http://testserver/api/auth/vk/callback"
    assert query["code_challenge_method"] == "S256" and query["scope"] == "vkid.personal_info email"
    assert len(query["state"]) >= 32 and query["lang_id"] == "0"
    assert body["params"] == {"client_id": CLIENT, "redirect_uri": query["redirect_uri"], "state": query["state"],
                              "code_challenge": query["code_challenge"], "scope": query["scope"]}
    row = db.get(VkAuthChallenge, vk_id.digest(body["challenge"]))
    assert row.state_hash == vk_id.digest(query["state"]) and row.verifier not in body["url"]
    assert body["challenge"] not in repr(row.__dict__) and query["state"] not in repr(row.__dict__)
    english = client.post("/api/auth/vk/challenge", json={}, headers={"Accept-Language": "en"}).json()
    assert parse_qs(urlparse(english["url"]).query)["lang_id"] == ["3"]


def test_new_person_gets_open_account_without_letter(client, db, vk):
    body, query = start(client, vk)
    response = finish(client, body, query)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["user"]["email"] == "person@mail.ru" and data["user"]["has_password"] is False
    assert data["created"] is True, "приложение не узнает, что это регистрация"
    assert data["user"]["email_verified_at"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {data['token']}"}).status_code == 200
    assert db.get(VkIdentity, "777").user_id == data["user"]["id"]
    token_form = vk.calls[0][1]
    assert token_form["code"] == "vk-code" and token_form["device_id"] == "device-1"
    assert token_form["redirect_uri"] == "http://testserver/api/auth/vk/callback" and "service_token" not in token_form


def test_confidential_application_sends_service_token(client, vk, monkeypatch):
    monkeypatch.setattr(settings, "vk_id_service_token", "service-secret")
    body, query = start(client, vk)
    assert finish(client, body, query).status_code == 200
    assert vk.calls[0][1]["service_token"] == "service-secret"


def test_callback_is_single_use_and_bound_to_its_state(client, db, vk):
    body, query = start(client, vk)
    assert finish(client, body, query, state="x" * 43).status_code == 401
    assert vk.calls == []
    other, other_query = start(client, vk)
    assert finish(client, body, other_query).status_code == 401
    assert finish(client, other, other_query).status_code == 200
    replay = finish(client, other, other_query)
    assert replay.status_code == 401 and replay.json()["code"] == "vk_invalid"
    assert len([c for c in vk.calls if c[0] == vk_id.TOKEN_URL]) == 1


def test_existing_email_account_is_linked_at_once(client, db, vk):
    response = signup(client, "person@mail.ru")
    owner = response.json()["user"]["id"]
    assert db.get(User, owner).email_verified_at is None
    body, query = start(client, vk)
    result = finish(client, body, query)
    assert result.status_code == 200, result.text
    assert result.json()["user"]["id"] == owner and "created" not in result.json()
    db.expire_all()
    assert db.get(User, owner).email_verified_at is not None and db.get(User, owner).has_password is True
    assert db.get(VkIdentity, "777").user_id == owner


def test_linked_person_signs_in_by_vk_subject_after_email_change(client, db, vk):
    body, query = start(client, vk)
    first = finish(client, body, query).json()["user"]["id"]
    vk.user = {"user_id": "777", "email": "new@yandex.ru"}
    body, query = start(client, vk)
    assert finish(client, body, query).json()["user"]["id"] == first
    assert db.scalar(select(func.count()).select_from(User)) == 1


def test_account_linked_to_another_vk_id_is_refused(client, db, vk):
    body, query = start(client, vk)
    assert finish(client, body, query).status_code == 200
    vk.user = {"user_id": "888", "email": "person@mail.ru"}
    body, query = start(client, vk)
    response = finish(client, body, query)
    assert response.status_code == 409 and response.json()["code"] == "vk_other_link"
    assert db.get(VkIdentity, "888") is None


def no_email_ticket(client, vk):
    vk.user = {"user_id": "777", "email": ""}
    body, query = start(client, vk)
    response = finish(client, body, query)
    assert response.status_code == 409 and response.json()["code"] == "vk_email_required", response.text
    return response.json()["ticket"]


def test_vk_id_without_email_asks_for_one_and_creates_nothing_yet(client, db, vk):
    ticket = no_email_ticket(client, vk)
    assert ticket and "777" not in ticket.split(".")[0]
    assert db.scalar(select(func.count()).select_from(User)) == 0


def sent_reply(reply) -> str | None:
    # a letter went out: the reply names the address and gives the waiting form its key
    return reply["email"] if reply.get("ok") is True and reply.get("verification_sent") is True and reply.get("wait") else None


def letter_token(body: str) -> str:
    return body.split("#token=")[1].split("&")[0]


def test_new_typed_email_opens_the_account_only_from_its_letter(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append((to, subject, body)) or True)
    ticket = no_email_ticket(client, vk)
    response = client.post("/api/auth/vk/email", json={"ticket": ticket, "email": " New@Yandex.ru ", "back": "?order=arcana-1-0123abcd"})
    assert response.status_code == 200 and sent_reply(response.json()) == "new@yandex.ru"
    assert response.json()["new_account"] is True
    assert db.scalar(select(func.count()).select_from(User)) == 0 and db.get(VkIdentity, "777") is None
    to, subject, body = sent[0]
    assert to == "new@yandex.ru" and subject == "Подтвердите почту"
    assert "kind=vk_link" in body and "&back=%3Forder%3Darcana-1-0123abcd" in body
    made = client.post("/api/auth/vk/link/confirm", json={"token": letter_token(body)})
    assert made.status_code == 200, made.text
    user = made.json()["user"]
    assert user["email"] == "new@yandex.ru" and user["email_verified_at"] and made.json()["created"] is True
    assert db.get(VkIdentity, "777").user_id == user["id"]
    again = client.post("/api/auth/vk/link/confirm", json={"token": letter_token(body)}).json()
    assert again["user"]["id"] == user["id"] and "created" not in again
    vk.user = {"user_id": "777", "email": ""}
    body, query = start(client, vk)
    assert finish(client, body, query).json()["user"]["id"] == user["id"]


def test_letter_to_a_new_address_joins_the_account_opened_meanwhile(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "new@yandex.ru"})
    token = letter_token(sent[-1])
    owner = signup(client, "new@yandex.ru").json()["user"]["id"]
    confirmed = client.post("/api/auth/vk/link/confirm", json={"token": token})
    assert confirmed.status_code == 200 and confirmed.json()["user"]["id"] == owner
    assert db.get(VkIdentity, "777").user_id == owner


def test_typed_email_of_an_existing_account_links_only_from_its_letter(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append((to, subject, body)) or True)
    owner = signup(client, "owner@yandex.ru").json()["user"]["id"]
    sent.clear()
    ticket = no_email_ticket(client, vk)
    response = client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "owner@yandex.ru", "back": "?order=arcana-1-0123abcd"})
    assert response.status_code == 200 and sent_reply(response.json()) == "owner@yandex.ru"
    assert "token" not in response.json() and response.json()["new_account"] is False and db.get(VkIdentity, "777") is None
    to, subject, body = sent[0]
    assert to == "owner@yandex.ru" and subject == "Вход через VK ID" and "&back=%3Forder%3Darcana-1-0123abcd" in body
    token = body.split("#token=")[1].split("&")[0]
    confirmed = client.post("/api/auth/vk/link/confirm", json={"token": token})
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["user"]["id"] == owner and confirmed.json()["user"]["email_verified_at"]
    assert "created" not in confirmed.json()
    assert db.get(VkIdentity, "777").user_id == owner
    body, query = start(client, vk)
    assert finish(client, body, query).json()["user"]["id"] == owner


def test_link_letter_dies_when_the_account_changes(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    owner = signup(client, "owner@yandex.ru").json()["user"]["id"]
    sent.clear()
    client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "owner@yandex.ru"})
    token = sent[0].split("#token=")[1].split("&")[0]
    user = db.get(User, owner)
    user.auth_version += 1
    db.commit()
    assert client.post("/api/auth/vk/link/confirm", json={"token": token}).status_code == 400
    assert db.get(VkIdentity, "777") is None


def test_typed_email_refusals(client, db, vk):
    ticket = no_email_ticket(client, vk)
    assert client.post("/api/auth/vk/email", json={"ticket": "x" * 40, "email": "a@b.ru"}).status_code == 401
    assert client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "not-an-email"}).status_code == 422
    assert client.post("/api/auth/vk/email", json={"ticket": ticket, "email": settings.admins[0]}).json()["code"] == "vk_password_only"
    taken = signup(client, "taken@yandex.ru").json()["user"]["id"]
    db.add(VkIdentity(subject="999", user_id=taken))
    db.commit()
    assert client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "taken@yandex.ru"}).json()["code"] == "vk_other_link"
    assert client.post("/api/auth/vk/link/confirm", json={"token": "y" * 40}).status_code == 400


def test_admin_account_keeps_password_sign_in(client, db, vk):
    vk.user = {"user_id": "777", "email": settings.admins[0]}
    body, query = start(client, vk)
    response = finish(client, body, query)
    assert response.status_code == 403 and response.json()["code"] == "vk_password_only"
    assert db.scalar(select(func.count()).select_from(VkIdentity)) == 0


@pytest.mark.parametrize("fail, status, code", [
    ("invalid_grant", 401, "vk_invalid"), ("server_error", 503, "vk_unavailable"), ("network", 503, "vk_unavailable"),
])
def test_vk_failures_are_sanitized(client, db, vk, fail, status, code):
    vk.fail = fail
    body, query = start(client, vk)
    response = finish(client, body, query)
    assert response.status_code == status and response.json()["code"] == code
    assert "secret" not in response.text
    assert db.scalar(select(func.count()).select_from(User)) == 0


@pytest.mark.parametrize("token", [
    {"access_token": "vk-access", "user_id": 999},
    {"access_token": "", "user_id": 777},
    {"access_token": "vk-access", "user_id": 777, "state": "other"},
])
def test_token_answer_must_match_the_person(client, db, vk, token):
    vk.token = token
    body, query = start(client, vk)
    assert finish(client, body, query).status_code == 401
    assert db.scalar(select(func.count()).select_from(User)) == 0


def test_request_shape_is_bounded(client, vk):
    body, query = start(client, vk)
    for changes in ({"code": "x" * 2049}, {"device_id": "bad id"}, {"state": "short"}, {"unexpected": "private-value"}):
        response = finish(client, body, query, **changes)
        assert response.status_code == 422 and "private-value" not in response.text


def test_pending_deletion_returns_recovery_session(client, db, vk):
    body, query = start(client, vk)
    owner = finish(client, body, query).json()["user"]["id"]
    user = db.get(User, owner)
    user.deletion_requested_at = utcnow()
    db.commit()
    body, query = start(client, vk)
    response = finish(client, body, query)
    assert response.status_code == 200 and response.json().get("deletion")


ANDROID = "54321000"


def test_android_app_gets_its_own_application_and_redirect(client, db, vk, monkeypatch):
    assert client.get("/api/auth/vk/config", params={"platform": "android"}).json() == {"enabled": False}
    assert client.post("/api/auth/vk/challenge", json={"platform": "android"}).status_code == 503
    monkeypatch.setattr(settings, "vk_id_android_client_id", ANDROID)
    monkeypatch.setattr(settings, "vk_id_android_service_token", "android-service")
    assert client.get("/api/auth/vk/config", params={"platform": "android"}).json() == {"enabled": True}
    response = client.post("/api/auth/vk/challenge", json={"platform": "android"})
    body = response.json()
    query = {k: v[0] for k, v in parse_qs(urlparse(body["url"]).query).items()}
    assert query["client_id"] == ANDROID and query["redirect_uri"] == f"vk{ANDROID}://vk.ru/blank.html"
    assert body["params"]["redirect_uri"] == query["redirect_uri"]
    vk.challenges[query["state"]] = query["code_challenge"]
    result = finish(client, body, query)
    assert result.status_code == 200, result.text
    form = vk.calls[0][1]
    assert form["client_id"] == ANDROID and form["redirect_uri"] == f"vk{ANDROID}://vk.ru/blank.html"
    assert form["service_token"] == "android-service" and vk.calls[1][1]["client_id"] == ANDROID
    assert db.get(VkIdentity, "777").user_id == result.json()["user"]["id"]


def test_flow_of_a_removed_application_is_refused(client, vk, monkeypatch):
    monkeypatch.setattr(settings, "vk_id_android_client_id", ANDROID)
    body = client.post("/api/auth/vk/challenge", json={"platform": "android"}).json()
    query = {k: v[0] for k, v in parse_qs(urlparse(body["url"]).query).items()}
    monkeypatch.setattr(settings, "vk_id_android_client_id", "")
    assert finish(client, body, query).status_code == 401
    assert vk.calls == []
    assert client.post("/api/auth/vk/challenge", json={"platform": "ios"}).status_code == 422


def test_unopened_signup_letter_gives_its_password_to_the_vk_account(client, db, vk):
    from app.security import create_signup_token, hash_password
    assert client.post("/api/auth/register", json={"email": "person@mail.ru", "password": "letterpass1"}).status_code == 200
    token = create_signup_token("person@mail.ru", hash_password("letterpass1"))
    body, query = start(client, vk)
    owner = finish(client, body, query).json()["user"]["id"]
    confirmed = client.post("/api/auth/register/confirm", json={"token": token})
    assert confirmed.status_code == 200 and confirmed.json()["user"]["id"] == owner
    assert confirmed.json()["user"]["has_password"] is True
    login = client.post("/api/auth/login", json={"email": "person@mail.ru", "password": "letterpass1"})
    assert login.status_code == 200 and login.json()["user"]["id"] == owner
    body, query = start(client, vk)
    assert finish(client, body, query).json()["user"]["id"] == owner


def test_old_letter_never_replaces_a_password_the_account_already_has(client, db, vk):
    from app.security import create_signup_token, hash_password
    token = create_signup_token("person@mail.ru", hash_password("letterpass1"))
    body, query = start(client, vk)
    owner = finish(client, body, query).json()["user"]["id"]
    from app.models import User
    user = db.get(User, owner)
    user.password_hash, user.has_password = hash_password("chosen-later"), True
    db.commit()
    client.post("/api/auth/register/confirm", json={"token": token})
    assert client.post("/api/auth/login", json={"email": "person@mail.ru", "password": "letterpass1"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "person@mail.ru", "password": "chosen-later"}).status_code == 200


def test_profile_is_kept_and_refreshed_for_the_cabinet(client, db, vk):
    vk.user = {"user_id": "777", "email": "person@mail.ru", "first_name": "Сергей", "last_name": "Бородаенко",
               "avatar": "https://sun9.userapi.com/a.jpg"}
    body, query = start(client, vk)
    token = finish(client, body, query).json()["token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["vk"]["name"] == "Сергей Бородаенко" and me["vk"]["avatar"] == "https://sun9.userapi.com/a.jpg"
    assert me["vk"]["url"] == "https://vk.com/id777"
    vk.user = {**vk.user, "first_name": "Серж", "avatar": "http://insecure.example/a.jpg"}
    body, query = start(client, vk)
    finish(client, body, query)
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["vk"]["name"] == "Серж Бородаенко" and me["vk"]["avatar"] is None


def link_start(client, vk, token):
    response = client.post("/api/auth/vk/link/challenge", json={}, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200, response.text
    body = response.json()
    query = {k: v[0] for k, v in parse_qs(urlparse(body["url"]).query).items()}
    vk.challenges[query["state"]] = query["code_challenge"]
    return body, query


def test_cabinet_links_vk_to_the_signed_in_account_whatever_its_email(client, db, vk):
    owner = signup(client, "owner@yandex.ru")
    token, uid = owner.json()["token"], owner.json()["user"]["id"]
    assert client.post("/api/auth/vk/link/challenge", json={}).status_code == 401
    vk.user = {"user_id": "777", "email": "other@mail.ru", "first_name": "Сергей"}
    body, query = link_start(client, vk, token)
    result = finish(client, body, query)
    assert result.status_code == 200 and result.json()["user"]["id"] == uid
    assert db.get(VkIdentity, "777").user_id == uid
    assert db.get(User, uid).email == "owner@yandex.ru"
    assert db.scalar(select(func.count()).select_from(User)) == 1
    body, query = start(client, vk)
    assert finish(client, body, query).json()["user"]["id"] == uid


def test_cabinet_cannot_take_a_vk_id_of_another_account(client, db, vk):
    body, query = start(client, vk)
    assert finish(client, body, query).status_code == 200
    other = signup(client, "owner@yandex.ru").json()
    body, query = link_start(client, vk, other["token"])
    response = finish(client, body, query)
    assert response.status_code == 409 and response.json()["code"] == "vk_taken"
    assert db.get(VkIdentity, "777").user_id != other["user"]["id"]


def test_unlink_removes_the_link_and_vk_sign_in_no_longer_finds_the_account(client, db, vk):
    owner = signup(client, "owner@yandex.ru").json()
    vk.user = {"user_id": "777", "email": "", "first_name": "Сергей"}
    body, query = link_start(client, vk, owner["token"])
    assert finish(client, body, query).status_code == 200
    headers = {"Authorization": f"Bearer {owner['token']}"}
    assert client.delete("/api/auth/vk/link", headers=headers).json() == {"ok": True}
    assert client.get("/api/auth/me", headers=headers).json()["vk"] is None
    body, query = start(client, vk)
    assert finish(client, body, query).json()["code"] == "vk_email_required"


def test_refused_connections_are_retried_but_not_forever(client, db, vk, monkeypatch):
    monkeypatch.setattr(vk_id.time, "sleep", lambda seconds: None)
    real, refusals = vk.__call__, {"left": 3}

    def flaky(url, data=None, timeout=None):
        if refusals["left"]:
            refusals["left"] -= 1
            raise httpx.ConnectError("refused")
        return real(url, data, timeout)
    monkeypatch.setattr(vk_id.httpx, "post", flaky)
    body, query = start(client, vk)
    assert finish(client, body, query).status_code == 200
    refusals["left"] = 99
    body, query = start(client, vk)
    response = finish(client, body, query)
    assert response.status_code == 503 and response.json()["code"] == "vk_unavailable"


def test_vk_id_writes_its_own_security_events(client, db, vk, monkeypatch):
    events = []
    monkeypatch.setattr(vk_id.audit, "record", lambda action, outcome, email=None, ip=None: events.append((action, outcome, email)))
    body, query = start(client, vk)
    token = finish(client, body, query).json()["token"]
    body, query = start(client, vk)
    finish(client, body, query)
    vk.user = {"user_id": "888", "email": "person@mail.ru"}
    body, query = start(client, vk)
    finish(client, body, query)
    headers = {"Authorization": f"Bearer {token}"}
    client.delete("/api/auth/vk/link", headers=headers)
    body, query = link_start(client, vk, token)
    finish(client, body, query)
    assert events == [("vk_register", "success", "person@mail.ru"), ("vk_login", "success", "person@mail.ru"),
                      ("vk_login", "failed", "person@mail.ru"), ("vk_unlink", "success", "person@mail.ru"),
                      ("vk_link", "success", "person@mail.ru")]


def test_letter_link_events(client, db, vk, monkeypatch):
    events, sent = [], []
    monkeypatch.setattr(vk_id.audit, "record", lambda action, outcome, email=None, ip=None: events.append((action, outcome, email)))
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    signup(client, "owner@yandex.ru")
    events.clear()
    client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "owner@yandex.ru"})
    token = sent[-1].split("#token=")[1].split("&")[0]
    client.post("/api/auth/vk/link/confirm", json={"token": token})
    client.post("/api/auth/vk/link/confirm", json={"token": "z" * 40})
    assert events == [("vk_link", "pending", "owner@yandex.ru"), ("vk_link", "success", "owner@yandex.ru"),
                      ("vk_link", "failed", None)]


def test_one_address_can_open_many_sign_in_forms(client, vk):
    # regression 22.11: every render of a sign-in form prepares a flow; at 30 per address the form of
    # an office or a mobile carrier said «Too many requests» under the VK button
    for _ in range(60):
        assert client.post("/api/auth/vk/challenge", json={}).status_code == 200


@pytest.mark.parametrize("birthday, sex, birth, kept_sex", [
    ("31.03.1993", 1, "1993-03-31", "f"), ("1.2.1990", 2, "1990-02-01", "m"),
    ("31.03", 0, None, None), ("31.02.1993", 3, None, None), ("31.03.2999", 1, None, "f"), (None, None, None, None),
])
def test_birth_and_sex_from_vk_are_kept_for_my_date(client, db, vk, birthday, sex, birth, kept_sex):
    vk.user = {"user_id": "777", "email": "person@mail.ru", "birthday": birthday, "sex": sex}
    body, query = start(client, vk)
    token = finish(client, body, query).json()["token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert (me["vk"]["birth"], me["vk"]["sex"]) == (birth, kept_sex)


def test_birth_travels_through_the_letter_without_a_second_form(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    vk.user = {"user_id": "777", "email": "", "birthday": "31.03.1993", "sex": 1}
    body, query = start(client, vk)
    ticket = finish(client, body, query).json()["ticket"]
    client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "new@yandex.ru"})
    made = client.post("/api/auth/vk/link/confirm", json={"token": letter_token(sent[-1])}).json()
    assert "vk_birth" not in made
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {made['token']}"}).json()
    assert (me["vk"]["birth"], me["vk"]["sex"]) == ("1993-03-31", "f")


def test_sign_in_offers_the_vk_birth_date_only_while_my_date_is_empty(client, db, vk):
    vk.user = {"user_id": "777", "email": "person@mail.ru", "birthday": "31.03.1993", "sex": 2}
    body, query = start(client, vk)
    first = finish(client, body, query).json()
    assert first["vk_birth"] == {"birth": "1993-03-31", "sex": "m"}
    headers = {"Authorization": f"Bearer {first['token']}"}
    assert client.put("/api/people", json={"me": {"birth": "1990-01-01", "sex": "m"}}, headers=headers).status_code == 200
    body, query = start(client, vk)
    assert "vk_birth" not in finish(client, body, query).json()
    vk.user = {"user_id": "778", "email": "other@mail.ru", "birthday": "31.03"}
    body, query = start(client, vk)
    assert "vk_birth" not in finish(client, body, query).json()


def test_new_person_chooses_the_email_before_the_account_appears(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(to) or True)
    vk.user = {"user_id": "777", "email": "sergey@vk.com"}
    body, query = start(client, vk)
    asked = finish(client, body, query, choose=False)
    assert asked.status_code == 409 and asked.json()["email"] == "sergey@vk.com"
    assert db.scalar(select(func.count()).select_from(User)) == 0
    assert client.post("/api/auth/vk/pending", json={"ticket": asked.json()["ticket"]}).json() == {"pending": True, "email": "sergey@vk.com", "birth": None, "sex": None}
    made = client.post("/api/auth/vk/email", json={"ticket": asked.json()["ticket"], "email": "sergey@vk.com"}).json()
    assert made["user"]["email"] == "sergey@vk.com" and made["user"]["email_verified_at"] and sent == []


def test_another_address_than_vk_gives_waits_for_its_letter(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(to) or True)
    vk.user = {"user_id": "777", "email": "sergey@vk.com"}
    body, query = start(client, vk)
    ticket = finish(client, body, query, choose=False).json()["ticket"]
    reply = client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "zendor@mail.ru"}).json()
    assert sent_reply(reply) == "zendor@mail.ru"
    assert sent == ["zendor@mail.ru"]
    assert db.scalar(select(func.count()).select_from(User)) == 0 and db.get(VkIdentity, "777") is None


def test_vk_address_of_an_existing_account_signs_in_without_a_choice(client, db, vk):
    owner = signup(client, "sergey@vk.com").json()["user"]["id"]
    vk.user = {"user_id": "777", "email": "sergey@vk.com"}
    body, query = start(client, vk)
    response = finish(client, body, query, choose=False)
    assert response.status_code == 200 and response.json()["user"]["id"] == owner


def test_the_form_gets_birth_date_and_sex_with_the_choice(client, vk):
    vk.user = {"user_id": "777", "email": "sergey@vk.com", "birthday": "31.03.1993", "sex": 2}
    body, query = start(client, vk)
    asked = finish(client, body, query, choose=False).json()
    assert (asked["email"], asked["birth"], asked["sex"]) == ("sergey@vk.com", "1993-03-31", "m")
    assert client.post("/api/auth/vk/pending", json={"ticket": asked["ticket"]}).json() == {
        "pending": True, "email": "sergey@vk.com", "birth": "1993-03-31", "sex": "m"}


def test_second_letter_to_another_new_address_dies_once_vk_opened_an_account(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    ticket = no_email_ticket(client, vk)
    client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "first@yandex.ru"})
    client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "second@yandex.ru"})
    first, second = (letter_token(body) for body in sent)
    assert client.post("/api/auth/vk/link/confirm", json={"token": first}).status_code == 200
    assert client.post("/api/auth/vk/link/confirm", json={"token": second}).status_code == 400
    assert db.scalar(select(User).where(User.email == "second@yandex.ru")) is None


def birth_letter(client, vk, sent, **choice):
    vk.user = {"user_id": "777", "email": "", "birthday": "31.03.1993", "sex": 1}
    body, query = start(client, vk)
    ticket = finish(client, body, query).json()["ticket"]
    client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "new@yandex.ru", **choice})
    return letter_token(sent[-1])


@pytest.mark.parametrize("choice", [{"save_birth": True, "create_matrix": True}, {"save_birth": False, "create_matrix": True},
                                    {"save_birth": True, "create_matrix": False}])
def test_the_form_choice_travels_in_the_letter_and_the_link_applies_it(client, vk, monkeypatch, choice):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    made = client.post("/api/auth/vk/link/confirm", json={"token": birth_letter(client, vk, sent, **choice)}).json()
    assert "vk_birth" not in made
    assert made["vk_apply"] == {"birth": "1993-03-31", "sex": "f", "save": choice["save_birth"], "create": choice["create_matrix"]}


def test_nothing_ticked_on_the_form_means_no_date_after_the_link(client, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    made = client.post("/api/auth/vk/link/confirm", json={"token": birth_letter(client, vk, sent)}).json()
    assert "vk_birth" not in made and "vk_apply" not in made


def test_the_letter_never_touches_my_date_already_set(client, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    owner = signup(client, "new@yandex.ru").json()
    assert client.put("/api/people", json={"me": {"birth": "1990-01-01", "sex": "m"}},
                      headers={"Authorization": f"Bearer {owner['token']}"}).status_code == 200
    made = client.post("/api/auth/vk/link/confirm",
                       json={"token": birth_letter(client, vk, sent, save_birth=True, create_matrix=True)}).json()
    assert made["user"]["id"] == owner["user"]["id"] and "vk_apply" not in made and "vk_birth" not in made


def test_choice_flags_must_be_booleans(client, vk):
    ticket = no_email_ticket(client, vk)
    assert client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "a@b.ru", "save_birth": "yes"}).status_code == 422


def test_the_waiting_form_signs_in_once_the_letter_is_opened_anywhere(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    reply = client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "new@yandex.ru"}).json()
    key = reply["wait"]
    assert client.post("/api/auth/wait", json={"wait": key}).json() == {"waiting": True}
    made = client.post("/api/auth/vk/link/confirm", json={"token": letter_token(sent[-1])}).json()
    signed = client.post("/api/auth/wait", json={"wait": key})
    assert signed.status_code == 200 and signed.json()["user"]["id"] == made["user"]["id"] and signed.json()["token"]
    assert "vk_birth" not in signed.json() and "vk_apply" not in signed.json()
    assert client.post("/api/auth/wait", json={"wait": key}).status_code == 400


def test_a_repeated_letter_keeps_the_wait_so_the_first_letter_signs_the_form_in(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    ticket = no_email_ticket(client, vk)
    key = client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "new@yandex.ru"}).json()["wait"]
    assert client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "new@yandex.ru", "wait": key}).json()["wait"] == key
    made = client.post("/api/auth/vk/link/confirm", json={"token": letter_token(sent[0])}).json()
    assert client.post("/api/auth/wait", json={"wait": key}).json()["user"]["id"] == made["user"]["id"]


def test_an_answered_or_unknown_wait_key_gets_a_new_one(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    unknown = "u" * 40
    first = client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "new@yandex.ru", "wait": unknown}).json()["wait"]
    assert first != unknown and db.get(LetterWait, vk_id.digest(unknown)) is None
    client.post("/api/auth/vk/link/confirm", json={"token": letter_token(sent[-1])})
    vk.user = {"user_id": "778", "email": ""}
    body, query = start(client, vk)
    ticket = finish(client, body, query).json()["ticket"]
    assert client.post("/api/auth/vk/email", json={"ticket": ticket, "email": "other@yandex.ru", "wait": first}).json()["wait"] != first


def test_the_waiting_form_of_an_existing_account_letter_signs_in_too(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    owner = signup(client, "owner@yandex.ru").json()["user"]["id"]
    sent.clear()
    key = client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "owner@yandex.ru"}).json()["wait"]
    client.post("/api/auth/vk/link/confirm", json={"token": letter_token(sent[-1])})
    assert client.post("/api/auth/wait", json={"wait": key}).json()["user"]["id"] == owner


def test_a_wait_key_that_is_unknown_or_old_is_refused(client, db, vk, monkeypatch):
    monkeypatch.setattr(mail, "send", lambda to, subject, body: True)
    assert client.post("/api/auth/wait", json={"wait": "x" * 40}).status_code == 400
    key = client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "new@yandex.ru"}).json()["wait"]
    row = db.get(LetterWait, vk_id.digest(key))
    row.created_at = utcnow() - letter_wait.TTL - dt.timedelta(minutes=1)
    db.commit()
    assert client.post("/api/auth/wait", json={"wait": key}).status_code == 400


def test_a_deleted_account_ends_its_waits(client, db, vk, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    key = client.post("/api/auth/vk/email", json={"ticket": no_email_ticket(client, vk), "email": "new@yandex.ru"}).json()["wait"]
    made = client.post("/api/auth/vk/link/confirm", json={"token": letter_token(sent[-1])}).json()
    user = db.get(User, made["user"]["id"])
    user.deleted_at = utcnow()
    db.commit()
    assert client.post("/api/auth/wait", json={"wait": key}).status_code == 401


def test_an_account_without_money_leaves_nothing_after_the_purge(client, db, vk, monkeypatch):
    from app import account_deletion
    from app.db import Base

    class NoFiles:
        def delete_account(self, *args): pass
    monkeypatch.setattr(account_deletion, "store", lambda: NoFiles())
    token = signup(client, "owner@yandex.ru").json()["token"]
    link_start(client, vk, token)
    user = db.scalar(select(User).where(User.email == "owner@yandex.ru"))
    user.deletion_requested_at = utcnow() - dt.timedelta(days=account_deletion.RECOVERY_DAYS + 1)
    uid = user.id
    db.commit()
    assert account_deletion.purge(db, uid)
    db.expire_all()
    assert db.get(User, uid) is None
    left = {f"{table.name}.{column.name}": db.scalar(select(func.count()).select_from(table).where(column == uid))
            for table in Base.metadata.sorted_tables for column in table.columns
            if any(key.column.table.name == "users" for key in column.foreign_keys)}
    assert len(left) > 10 and not any(left.values()), left
