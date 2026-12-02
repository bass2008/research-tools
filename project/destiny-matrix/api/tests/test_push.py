import json

import httpx
import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app import push
from app.config import settings
from app.models import PushToken

PROJECT = "projectAAAA1111"
FIREBASE = "arcana-sense"


def register(client, headers, token="tok-phone-1", provider="rustore", project=PROJECT, **extra):
    return client.post("/api/mobile/push-token", headers=headers,
                       json={"provider": provider, "project": project, "token": token, **extra})


def setup(monkeypatch, db_engine, answers=None):
    monkeypatch.setattr(settings, "rustore_push_projects", {PROJECT: "service-token"})
    monkeypatch.setattr(settings, "fcm_service_account", json.dumps({"type": "service_account", "project_id": FIREBASE}))
    monkeypatch.setattr(push, "SessionLocal", sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False))
    monkeypatch.setattr(push, "start", push.deliver)
    sent = []

    def rustore(project, key, token, title, text, link):
        sent.append(("rustore", project, key, token, title, link))
        return (answers or {}).get(token, push.SENT)

    def fcm(project, token, delivery_id, title, text, link):
        sent.append(("fcm", project, None, token, title, link))
        return (answers or {}).get(token, push.SENT)
    monkeypatch.setattr(push, "rustore", rustore)
    monkeypatch.setattr(push, "fcm", fcm)
    return sent


class Answer:
    def __init__(self, status=200):
        self.status = status
    def __enter__(self): return self
    def __exit__(self, *a): return False


def test_a_phone_belongs_to_the_last_account_signed_in_on_it_and_signing_out_takes_it_off(client, auth, db):
    first, second = auth(), auth("other@example.ru")
    assert register(client, first, locale="en", time_zone="Asia/Yekaterinburg").status_code == 200
    assert register(client, second).status_code == 200
    rows = db.scalars(select(PushToken)).all()
    assert [(r.user_id, r.locale, r.time_zone) for r in rows] == [(rows[0].user_id, "ru", "Europe/Moscow")]
    assert register(client, None).status_code == 401
    assert register(client, first, time_zone="Mars/Olympus").status_code == 200
    assert register(client, first, provider="huawei").status_code == 422
    db.expire_all()
    assert db.scalar(select(PushToken.time_zone)) == "Europe/Moscow"
    assert client.post("/api/mobile/push-token/delete", json={"token": "tok-phone-1"}).status_code == 200
    db.expire_all()
    assert db.scalars(select(PushToken)).all() == []


def test_every_bell_notification_goes_to_the_accounts_phones_in_their_language_and_opens_their_notifications(client, auth, db, db_engine, monkeypatch):
    sent = setup(monkeypatch, db_engine)
    own, other = auth(), auth("other@example.ru")
    register(client, own, token="tok-ru-phone")
    register(client, own, token="tok-en-phone", locale="en", provider="fcm", project=FIREBASE)
    register(client, other, token="tok-other-phone")
    assert client.post("/api/notifications/test", headers=own).status_code == 200
    assert sorted(sent) == [
        ("fcm", FIREBASE, None, "tok-en-phone", "Test notification", "arcanasense:///en/account?tab=notifications"),
        ("rustore", PROJECT, "service-token", "tok-ru-phone", "Тестовое уведомление", "arcanasense:///ru/account?tab=notifications")]


def test_a_dead_token_is_removed_and_a_project_without_a_key_sends_nothing(client, auth, db, db_engine, monkeypatch):
    sent = setup(monkeypatch, db_engine, answers={"tok-dead": push.GONE, "tok-fcm-dead": push.GONE, "tok-broken": push.FAILED})
    own = auth()
    for token in ("tok-dead", "tok-broken", "tok-alive"):
        register(client, own, token=token)
    register(client, own, token="tok-fcm-dead", provider="fcm", project=FIREBASE)
    client.post("/api/notifications/test", headers=own)
    db.expire_all()
    assert sorted(db.scalars(select(PushToken.token)).all()) == ["tok-alive", "tok-broken"]
    register(client, own, token="tok-fcm-other", provider="fcm", project="another-firebase")
    sent.clear()
    monkeypatch.setattr(settings, "rustore_push_projects", {"another1234": "x"})
    client.post("/api/notifications/test", headers=own)
    assert sent == []


def test_the_message_rustore_receives_opens_the_bells_link_in_the_app(monkeypatch):
    seen = {}

    def urlopen(req, timeout):
        seen.update(url=req.full_url, auth=req.headers["Authorization"], body=req.data.decode())
        return Answer()
    monkeypatch.setattr(push.urllib.request, "urlopen", urlopen)
    assert push.rustore(PROJECT, "service-token", "tok", "Разбор доступен", "Оплачен.", "arcanasense:///ru/matrices/7") == push.SENT
    assert seen["url"] == f"https://vkpns.rustore.ru/v1/projects/{PROJECT}/messages:send"
    assert seen["auth"] == "Bearer service-token"
    assert '"click_action": "arcanasense:///ru/matrices/7"' in seen["body"] and '"click_action_type": 1' in seen["body"]
    assert '"title": "Разбор доступен"' in seen["body"]


def test_fcm_gets_data_only_and_its_answers_tell_a_dead_token_from_a_failure(monkeypatch):
    seen, answer = {}, {"status": 200, "detail": ""}

    def urlopen(req, timeout):
        seen.update(url=req.full_url, auth=req.headers["Authorization"], body=json.loads(req.data))
        if answer["status"] != 200:
            raise push.urllib.error.HTTPError(req.full_url, answer["status"], "", {}, __import__("io").BytesIO(answer["detail"].encode()))
        return Answer()
    monkeypatch.setattr(push.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(push, "_fcm_bearer", lambda: "oauth-token")
    send = lambda: push.fcm(FIREBASE, "tok", 42, "Разбор доступен", "Оплачен.", "arcanasense:///ru/matrices/7")
    assert send() == push.SENT
    assert seen["url"] == f"https://fcm.googleapis.com/v1/projects/{FIREBASE}/messages:send"
    assert seen["auth"] == "Bearer oauth-token"
    assert seen["body"] == {"message": {"token": "tok", "android": {"priority": "high", "ttl": "86400s"}, "data": {
        "id": "42", "title": "Разбор доступен", "body": "Оплачен.", "link": "arcanasense:///ru/matrices/7"}}}
    fcm_error = lambda code: json.dumps({"error": {"details": [{"errorCode": code}]}})
    for status, detail, result in [
        (404, fcm_error("UNREGISTERED"), push.GONE),
        (403, fcm_error("SENDER_ID_MISMATCH"), push.GONE),
        (400, '{"error": {"message": "The registration token is not a valid FCM registration token"}}', push.GONE),
        (400, '{"error": {"message": "Invalid value at message.data"}}', push.FAILED),
        (503, fcm_error("UNAVAILABLE"), push.FAILED),
        (401, fcm_error("THIRD_PARTY_AUTH_ERROR"), push.FAILED),
    ]:
        answer.update(status=status, detail=detail)
        assert send() == result, (status, detail)
    monkeypatch.setattr(push, "_fcm_bearer", lambda: (_ for _ in ()).throw(ValueError("bad key")))
    assert send() == push.FAILED


def test_an_iphone_registers_its_apns_token_with_its_apns_environment(client, auth, db):
    assert register(client, auth(), token="a1" * 32, provider="apns", project="sandbox").status_code == 200
    assert db.scalar(select(PushToken.provider)) == "apns"


def test_an_iphone_gets_the_bell_through_apns_of_its_own_environment(client, auth, db, db_engine, monkeypatch):
    sent = setup(monkeypatch, db_engine)
    for name, value in (("apns_key", "pem"), ("apns_key_id", "ABC123DEFG"), ("apns_team_id", "TEAM123456")):
        monkeypatch.setattr(settings, name, value)

    def apns(environment, token, delivery_id, title, text, link):
        sent.append(("apns", environment, None, token, title, link))
        return push.SENT
    monkeypatch.setattr(push, "apns", apns)
    own = auth()
    register(client, own, token="ab" * 32, provider="apns", project="sandbox")
    assert client.post("/api/notifications/test", headers=own).status_code == 200
    assert sent == [("apns", "sandbox", None, "ab" * 32, "Тестовое уведомление", "arcanasense:///ru/account?tab=notifications")]
    monkeypatch.setattr(settings, "apns_key", "")
    sent.clear()
    client.post("/api/notifications/test", headers=own)
    assert sent == []


class FakeApns:
    calls, answer = [], (200, {})

    def __init__(self, http2, timeout):
        assert http2 is True

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def post(self, url, json, headers):
        FakeApns.calls.append((url, json, headers))
        status, body = FakeApns.answer
        return httpx.Response(status, json=body)


def test_apns_signs_with_the_key_reads_apples_answer_and_drops_dead_tokens(monkeypatch):
    key = ec.generate_private_key(ec.SECP256R1())
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    for name, value in (("apns_key", pem), ("apns_key_id", "ABC123DEFG"), ("apns_team_id", "TEAM123456")):
        monkeypatch.setattr(settings, name, value)
    monkeypatch.setattr(push, "_apns_bearer_cache", None)
    monkeypatch.setattr(push.httpx, "Client", FakeApns)
    FakeApns.calls.clear()
    FakeApns.answer = (200, {})
    assert push.apns("production", "cd" * 32, 7, "Title", "Text", "arcanasense:///ru/account") == push.SENT
    url, body, headers = FakeApns.calls[0]
    assert url == "https://api.push.apple.com/3/device/" + "cd" * 32
    assert body == {"aps": {"alert": {"title": "Title", "body": "Text"}, "sound": "default"}, "link": "arcanasense:///ru/account", "id": "7"}
    assert headers["apns-topic"] == "com.arcanasense.app" and headers["apns-push-type"] == "alert"
    bearer = headers["authorization"].removeprefix("bearer ")
    assert jwt.get_unverified_header(bearer)["kid"] == "ABC123DEFG"
    assert jwt.decode(bearer, key.public_key(), algorithms=["ES256"])["iss"] == "TEAM123456"
    assert push.apns("sandbox", "cd" * 32, 7, "T", "T", "l") == push.SENT and FakeApns.calls[-1][0].startswith("https://api.sandbox.push.apple.com/")
    for answer, result in (((410, {"reason": "Unregistered"}), push.GONE), ((400, {"reason": "BadDeviceToken"}), push.GONE),
                           ((500, {"reason": "InternalServerError"}), push.FAILED)):
        FakeApns.answer = answer
        assert push.apns("production", "cd" * 32, 7, "T", "T", "l") == result, answer
