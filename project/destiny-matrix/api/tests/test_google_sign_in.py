import datetime as dt
import re
import time
from concurrent.futures import ThreadPoolExecutor

import requests
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from google.auth import crypt, jwt
from sqlalchemy import func, select

from app import account_deletion, audit, geo, google_sign_in as google, mail
from app.config import settings
from app.models import GoogleAuthChallenge, GoogleIdentity, SecurityAudit, User, utcnow
from app.security import create_reset_token
from conftest import signup

AUDIENCE = "123-arcana.apps.googleusercontent.com"
RECORD = audit.record
REAL_DOWNLOAD = google._download_certs


@pytest.fixture(scope="module")
def keys():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                serialization.NoEncryption())
    public = key.public_key().public_bytes(serialization.Encoding.PEM,
                                           serialization.PublicFormat.SubjectPublicKeyInfo)
    return crypt.RSASigner.from_string(private, key_id="test-key"), public.decode()


@pytest.fixture(autouse=True)
def isolated_google(monkeypatch, keys):
    monkeypatch.setattr(settings, "google_sign_in_client_id", AUDIENCE)
    # outside Russia: the region rule has its own tests (test_geo.py)
    monkeypatch.setattr(geo, "lookup", lambda ip: "DE")
    monkeypatch.setattr("app.main.startup", lambda: None)
    monkeypatch.setattr(audit, "record", lambda *args, **kwargs: None)
    monkeypatch.setattr(mail, "send", lambda *args, **kwargs: True)
    # Exercise Google's real signature/audience/expiry verifier; only the public-key
    # download is replaced, so these tests make no network calls or console changes.
    monkeypatch.setattr(google, "_download_certs", lambda url: ({"test-key": keys[1]}, 3600))
    google._rates.clear()
    google.forget_certs()
    yield
    google._rates.clear()
    google.forget_certs()


def issued(client):
    response = client.post("/api/auth/google/challenge", json={})
    assert response.status_code == 200, response.text
    return response.json()


def signed(keys, challenge, **overrides):
    now = int(utcnow().timestamp())
    claims = {"iss": "https://accounts.google.com", "aud": AUDIENCE, "iat": now,
              "exp": now + 3600, "sub": "google-subject-1", "email": "owner@gmail.com",
              "email_verified": True, "nonce": challenge["nonce"], **overrides}
    return jwt.encode(keys[0], claims).decode()


def payload(keys, challenge, **claims):
    return {"challenge": challenge["challenge"], "credential": signed(keys, challenge, **claims)}


def password_user(client, db, email="owner@gmail.com", verified=False):
    response = signup(client, email, "secret123")
    assert response.status_code == 200
    user = db.get(User, response.json()["user"]["id"])
    if verified:
        user.email_verified_at = utcnow()
        db.commit()
    return user, response.json()["token"]


def test_disabled_and_misconfigured_google_fail_closed(client, monkeypatch, keys):
    for value in ("", "wrong-client-id"):
        monkeypatch.setattr(settings, "google_sign_in_client_id", value)
        assert client.get("/api/auth/google/config").json() == {"enabled": False, "client_id": None}
        assert client.post("/api/auth/google/challenge", json={}).status_code == 503
        assert client.post("/api/auth/google", json={"challenge": "A" * 43, "credential": "x" * 20}).status_code == 503


def test_challenge_is_bounded_and_stores_only_hashes(client, db):
    assert client.get("/api/auth/google/config").json() == {"enabled": True, "client_id": AUDIENCE}
    issued_at = utcnow()
    item = issued(client)
    row = db.get(GoogleAuthChallenge, google.digest(item["challenge"]))
    assert row.nonce_hash == google.digest(item["nonce"])
    assert row.site_origin == "http://testserver" and row.attempts == 0
    from app.models import as_utc
    assert 299 <= (as_utc(row.expires_at) - issued_at).total_seconds() <= 301
    assert item["challenge"] not in repr(row.__dict__) and item["nonce"] not in repr(row.__dict__)


@pytest.mark.parametrize("claim", [
    {"aud": "attacker.apps.googleusercontent.com"}, {"iss": "https://evil.example"},
    {"exp": 1}, {"exp": None}, {"iat": 4102444800}, {"nonce": "wrong"},
    {"nonce": None}, {"email_verified": False}, {"email_verified": "true"},
    {"sub": ""}, {"sub": "x" * 256}, {"sub": ["google-subject-1"]},
    {"email": "not-an-email"}, {"email": "a" * 321}, {"hd": ["example.com"]},
])
def test_rejects_invalid_signed_claims_without_creating_account(client, db, keys, claim):
    item = issued(client)
    response = client.post("/api/auth/google", json=payload(keys, item, **claim))
    assert response.status_code == 401, response.text
    assert db.scalar(select(func.count()).select_from(User)) == 0
    assert db.scalar(select(func.count()).select_from(GoogleIdentity)) == 0
    assert "credential" not in response.text and item["nonce"] not in response.text


def test_rejects_bad_signature_and_unbounded_request(client, keys):
    item = issued(client)
    data = payload(keys, item)
    head, body, signature = data["credential"].split(".")
    data["credential"] = ".".join([head, body, ("B" if signature[0] != "B" else "C") + signature[1:]])
    assert client.post("/api/auth/google", json=data).status_code == 401
    for changes in ({"credential": "x" * 8193}, {"current_password": "x" * 201},
                    {"credential": [data["credential"]]}, {"unexpected": "private-value"}):
        response = client.post("/api/auth/google", json={**data, **changes})
        assert response.status_code == 422 and "private-value" not in response.text


def test_google_transport_failure_is_sanitized_and_retryable(client, keys, monkeypatch):
    import requests
    item = issued(client)
    calls = []
    def unavailable(url):
        calls.append(url)
        raise requests.ReadTimeout("secret-provider-credential")
    monkeypatch.setattr(google, "_download_certs", unavailable)
    response = client.post("/api/auth/google", json=payload(keys, item))
    assert response.status_code == 503 and "secret-provider" not in response.text
    assert len(calls) == google.CERTS_TRIES
    monkeypatch.setattr(google, "_download_certs", lambda url: ({"test-key": keys[1]}, 3600))
    assert client.post("/api/auth/google", json=payload(keys, item)).status_code == 200


def test_new_google_account_has_shared_session_without_password(client, db, keys):
    item = issued(client)
    result = client.post("/api/auth/google", json=payload(keys, item, email="OWNER@GMAIL.COM"))
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["user"]["email"] == "owner@gmail.com" and body["user"]["has_password"] is False
    assert body["created"] is True
    assert body["user"]["email_verified_at"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['token']}"}).status_code == 200
    assert db.get(GoogleIdentity, "google-subject-1").user_id == body["user"]["id"]
    assert set(body["user"]) == {"id", "email", "created_at", "email_verified_at", "has_password"}
    assert client.post("/api/auth/google", json=payload(keys, item)).status_code == 401


@pytest.mark.parametrize("email,claims", [("owner@gmail.com", {}), ("owner@example.com", {"hd": "example.com"})])
def test_verified_authoritative_email_links_existing_account_and_preserves_password(client, db, keys, email, claims):
    user, old_token = password_user(client, db, email, verified=True)
    item = issued(client)
    result = client.post("/api/auth/google", json=payload(keys, item, email=email.upper(), **claims))
    assert result.status_code == 200, result.text
    assert result.json()["user"]["id"] == user.id and result.json()["user"]["has_password"] is True
    assert db.scalar(select(func.count()).select_from(User)) == 1
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": email, "password": "secret123"}).status_code == 200


def test_reset_establishes_google_password_and_invalidates_old_session(client, db, keys):
    result = client.post("/api/auth/google", json=payload(keys, issued(client))).json()
    user = db.get(User, result["user"]["id"])
    headers = {"Authorization": f"Bearer {result['token']}"}
    assert client.post("/api/mobile/account/delete", headers=headers, json={"current_password": "anything"}).status_code == 400
    reset = create_reset_token(user.id, user.password_hash, user.email, user.auth_version)
    changed = client.post("/api/auth/reset/apply", json={"token": reset, "password": "new-secret"})
    assert changed.status_code == 200 and changed.json()["user"]["has_password"] is True
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.post("/api/auth/login", json={"email": user.email, "password": "new-secret"}).status_code == 200
    assert client.post("/api/mobile/account/delete", headers={"Authorization": f"Bearer {changed.json()['token']}"},
                       json={"current_password": "new-secret"}).status_code == 200


def test_google_email_changes_never_move_a_link_to_another_account(client, db, keys):
    first = client.post("/api/auth/google", json=payload(keys, issued(client))).json()
    changed = client.post("/api/auth/google", json=payload(keys, issued(client), email="renamed@gmail.com"))
    assert changed.status_code == 200 and changed.json()["user"]["id"] == first["user"]["id"]
    assert changed.json()["user"]["email"] == "owner@gmail.com"
    # another account with the Google address neither takes the link nor breaks it (audit 24.11 R2)
    other, _ = password_user(client, db, "other@gmail.com", verified=True)
    moved = client.post("/api/auth/google", json=payload(keys, issued(client), email="other@gmail.com"))
    assert moved.status_code == 200 and moved.json()["user"]["id"] == first["user"]["id"] != other.id


def test_an_unpaid_account_on_my_gmail_does_not_break_my_google_sign_in(client, db, keys):
    first = client.post("/api/auth/google", json=payload(keys, issued(client), email="victim@gmail.com")).json()
    db.query(User).filter(User.id == first["user"]["id"]).update({User.email: "victim@example.ru"})
    db.commit()
    registered = client.post("/api/auth/register", json={"email": "victim@gmail.com", "password": "secret123", "purchase": True})
    assert registered.status_code == 200, registered.text
    again = client.post("/api/auth/google", json=payload(keys, issued(client), email="victim@gmail.com"))
    assert again.status_code == 200 and again.json()["user"]["id"] == first["user"]["id"]


def test_gmail_aliases_are_not_collapsed(client, db, keys):
    user, _ = password_user(client, db, "first.last@gmail.com", verified=True)
    result = client.post("/api/auth/google", json=payload(keys, issued(client), email="firstlast@gmail.com"))
    assert result.status_code == 200 and result.json()["user"]["id"] != user.id


@pytest.mark.parametrize("existing", [False, True])
def test_admin_google_sign_in_is_disabled_without_changing_password_login(client, db, keys, monkeypatch, existing):
    monkeypatch.setattr(settings, "admin_emails", "admin@gmail.com")
    if existing:
        password_user(client, db, "admin@gmail.com", verified=True)
    response = client.post("/api/auth/google", json=payload(keys, issued(client), email="admin@gmail.com"))
    assert response.status_code == 403
    assert db.scalar(select(func.count()).select_from(GoogleIdentity)) == 0
    if existing:
        assert client.post("/api/auth/login", json={"email": "admin@gmail.com", "password": "secret123"}).status_code == 200


def test_pending_deletion_returns_only_restore_session_and_expired_or_deleted_account_fails(client, db, keys):
    body = client.post("/api/auth/google", json=payload(keys, issued(client))).json()
    user = db.get(User, body["user"]["id"])
    user.deletion_requested_at = utcnow(); user.auth_version += 1; db.commit()
    result = client.post("/api/auth/google", json=payload(keys, issued(client)))
    assert result.status_code == 200 and result.json()["deletion"]["delete_at"]
    headers = {"Authorization": f"Bearer {result.json()['token']}"}
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.get("/api/mobile/account/deletion", headers=headers).status_code == 200
    assert client.post("/api/mobile/account/restore", headers=headers).status_code == 200
    db.refresh(user); user.deletion_requested_at = utcnow() - dt.timedelta(days=31); db.commit()
    assert client.post("/api/auth/google", json=payload(keys, issued(client))).status_code == 403
    user.deleted_at = utcnow(); db.commit()
    assert client.post("/api/auth/google", json=payload(keys, issued(client))).status_code == 401


def test_final_deletion_removes_google_identity_and_bound_challenges(client, db, keys, monkeypatch):
    body = client.post("/api/auth/google", json=payload(keys, issued(client))).json()
    user = db.get(User, body["user"]["id"])
    user.deletion_requested_at = utcnow() - dt.timedelta(days=31); db.commit()
    class NoFiles:
        def delete_account(self, *args): pass
    monkeypatch.setattr(account_deletion, "store", lambda: NoFiles())
    uid = user.id
    assert account_deletion.purge(db, uid)
    db.expire_all()
    assert db.get(GoogleIdentity, "google-subject-1") is None
    assert db.scalar(select(func.count()).select_from(GoogleAuthChallenge).where(GoogleAuthChallenge.user_id == uid)) == 0
    assert db.get(User, uid) is None, "аккаунт без покупок остался строкой"


@pytest.mark.parametrize("change", ["expiry", "origin", "audience"])
def test_challenge_cannot_outlive_expiry_site_or_client_configuration(client, db, keys, monkeypatch, change):
    item = issued(client)
    row = db.get(GoogleAuthChallenge, google.digest(item["challenge"]))
    if change == "expiry": row.expires_at = utcnow() - dt.timedelta(seconds=1)
    elif change == "origin": row.site_origin = "https://other.example"
    else: monkeypatch.setattr(settings, "google_sign_in_client_id", "rotated.apps.googleusercontent.com")
    db.commit()
    assert client.post("/api/auth/google", json=payload(keys, item)).status_code == 401


def test_challenge_storage_cap_and_expired_cleanup(client, db, monkeypatch):
    monkeypatch.setattr(google, "MAX_CHALLENGES", 2)
    first, second = issued(client), issued(client)
    assert client.post("/api/auth/google/challenge", json={}).status_code == 429
    row = db.get(GoogleAuthChallenge, google.digest(first["challenge"]))
    row.expires_at = utcnow() - dt.timedelta(seconds=1); db.commit()
    issued(client)
    db.expire_all()
    assert db.get(GoogleAuthChallenge, google.digest(first["challenge"])) is None


def test_new_auth_routes_have_ip_rate_limits(client):
    for _ in range(120): assert client.get("/api/auth/google/config").status_code == 200
    assert client.get("/api/auth/google/config").status_code == 429
    for _ in range(30):
        assert client.post("/api/auth/google", json={"challenge": "A" * 43, "credential": "x" * 20}).status_code == 401
    assert client.post("/api/auth/google", json={"challenge": "A" * 43, "credential": "x" * 20}).status_code == 429


def test_concurrent_replay_succeeds_only_once(client, db, keys):
    data = payload(keys, issued(client))
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: client.post("/api/auth/google", json=data), range(2)))
    assert sorted(r.status_code for r in responses) == [200, 401]
    assert db.scalar(select(func.count()).select_from(User)) == 1


def test_two_different_subjects_cannot_race_to_link_one_existing_account(client, db, keys):
    user, _ = password_user(client, db, verified=True)
    data = [payload(keys, issued(client), sub=f"subject-{i}") for i in range(2)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda item: client.post("/api/auth/google", json=item), data))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert db.scalar(select(func.count()).select_from(GoogleIdentity).where(GoogleIdentity.user_id == user.id)) == 1
    assert db.scalar(select(func.count()).select_from(User)) == 1


def test_new_account_race_for_same_google_subject_keeps_one_user(client, db, keys):
    data = [payload(keys, issued(client)) for _ in range(2)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda item: client.post("/api/auth/google", json=item), data))
    assert [r.status_code for r in responses] == [200, 200]
    assert len({r.json()["user"]["id"] for r in responses}) == 1
    assert db.scalar(select(func.count()).select_from(User)) == 1
    assert db.scalar(select(func.count()).select_from(GoogleIdentity)) == 1


def test_verifier_uses_rotated_google_keys_without_accepting_retired_key(client, keys, monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                serialization.NoEncryption())
    public = key.public_key().public_bytes(serialization.Encoding.PEM,
                                           serialization.PublicFormat.SubjectPublicKeyInfo).decode()
    rotated = crypt.RSASigner.from_string(private, key_id="rotated-key"), public
    item = issued(client)
    data = payload(rotated, item)
    assert client.post("/api/auth/google", json=data).status_code == 401
    monkeypatch.setattr(google, "_download_certs", lambda url: ({"rotated-key": public}, 3600))
    assert client.post("/api/auth/google", json=data).status_code == 200
    assert client.post("/api/auth/google", json=payload(keys, issued(client))).status_code == 401


def linking(client, token):
    return {"Authorization": f"Bearer {token}"}


def link_challenge(client, token):
    response = client.post("/api/auth/google/link/challenge", json={}, headers=linking(client, token))
    assert response.status_code == 200, response.text
    return response.json()


def test_sign_in_methods_link_google_from_the_session_and_unlink_it(client, db, keys):
    user, token = password_user(client, db, email="cabinet@example.ru")
    assert client.get("/api/auth/me", headers=linking(client, token)).json()["google_profile"] is None
    item = link_challenge(client, token)
    linked = client.post("/api/auth/google/link", headers=linking(client, token),
                         json=payload(keys, item, sub="cabinet-subject", email="someone.else@gmail.com"))
    assert linked.status_code == 200, linked.text
    assert linked.json()["google"]["email"] == "someone.else@gmail.com"
    me = client.get("/api/auth/me", headers=linking(client, token)).json()
    assert me["google"] is True and me["google_profile"]["email"] == "someone.else@gmail.com"

    # the linked Google now opens this very account, whatever its own address
    signed_in = client.post("/api/auth/google", json=payload(keys, issued(client), sub="cabinet-subject",
                                                              email="someone.else@gmail.com"))
    assert signed_in.status_code == 200 and signed_in.json()["user"]["id"] == user.id

    assert client.request("DELETE", "/api/auth/google/link", headers=linking(client, token)).json() == {"ok": True}
    me = client.get("/api/auth/me", headers=linking(client, token)).json()
    assert me["google"] is False and me["google_profile"] is None
    assert db.scalar(select(func.count()).select_from(GoogleIdentity)) == 0


def test_a_google_account_of_someone_else_and_a_second_google_are_refused(client, db, keys):
    _, first = password_user(client, db, email="first@example.ru")
    _, second = password_user(client, db, email="second@example.ru")
    assert client.post("/api/auth/google/link", headers=linking(client, first),
                       json=payload(keys, link_challenge(client, first), sub="shared-subject")).status_code == 200
    taken = client.post("/api/auth/google/link", headers=linking(client, second),
                        json=payload(keys, link_challenge(client, second), sub="shared-subject"))
    assert taken.status_code == 409 and taken.json()["code"] == "google_taken"
    other = client.post("/api/auth/google/link", headers=linking(client, first),
                        json=payload(keys, link_challenge(client, first), sub="another-subject"))
    assert other.status_code == 409 and other.json()["code"] == "google_other_link"


def test_a_link_needs_its_own_session_challenge(client, db, keys):
    _, first = password_user(client, db, email="mine@example.ru")
    _, second = password_user(client, db, email="theirs@example.ru")
    foreign = client.post("/api/auth/google/link", headers=linking(client, second),
                          json=payload(keys, link_challenge(client, first), sub="stolen-subject"))
    assert foreign.status_code == 401
    sign_in_challenge = client.post("/api/auth/google/link", headers=linking(client, first),
                                    json=payload(keys, issued(client), sub="stolen-subject"))
    assert sign_in_challenge.status_code == 401
    assert client.post("/api/auth/google/link/challenge", json={}).status_code == 401
    assert db.scalar(select(func.count()).select_from(GoogleIdentity)) == 0


def test_no_link_from_russia_or_from_an_admin_inside_the_account(client, db, keys, monkeypatch):
    user, token = password_user(client, db, email="russia@example.ru")
    monkeypatch.setattr(google.geo, "lookup", lambda ip: "RU")
    refused = client.post("/api/auth/google/link/challenge", json={}, headers=linking(client, token))
    assert refused.status_code == 403 and refused.json()["code"] == "google_region_unavailable"
    monkeypatch.setattr(google.geo, "lookup", lambda ip: "DE")
    from app.security import create_token
    ghost = {"Authorization": f"Bearer {create_token(user.id, user.password_hash, ghost=True)}"}
    assert client.post("/api/auth/google/link/challenge", json={}, headers=ghost).status_code == 403


def test_google_sign_in_keeps_the_google_address_for_sign_in_methods(client, db, keys):
    first = client.post("/api/auth/google", json=payload(keys, issued(client), sub="address-subject", email="new.person@gmail.com"))
    assert first.status_code == 200, first.text
    assert db.scalar(select(GoogleIdentity.email)) == "new.person@gmail.com"


def letters(monkeypatch) -> list:
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append((to, body)) or True)
    return sent


def token_of(body: str) -> str:
    return re.search(r"#token=([^&\s]+)&kind=google_link", body).group(1)


@pytest.mark.parametrize("email,verified", [("owner@gmail.com", False), ("owner@example.com", True)])
def test_an_unverified_or_third_party_address_signs_in_from_a_letter(client, db, keys, monkeypatch, email, verified):
    user, old_token = password_user(client, db, email, verified)
    sent = letters(monkeypatch)
    first = client.post("/api/auth/google", json={**payload(keys, issued(client), email=email), "back": "?return=pair"})
    assert first.status_code == 200 and first.json()["verification_sent"] is True and first.json()["email"] == email
    assert "token" not in first.json() and db.get(GoogleIdentity, "google-subject-1") is None
    assert [to for to, _ in sent] == [email] and "back=%3Freturn%3Dpair" in sent[0][1]
    opened = client.post("/api/auth/google/link/confirm", json={"token": token_of(sent[0][1])})
    assert opened.status_code == 200 and opened.json()["user"]["id"] == user.id
    assert db.get(GoogleIdentity, "google-subject-1").user_id == user.id
    db.refresh(user)
    assert user.email_verified_at is not None
    # an address nobody had confirmed may carry a password set by someone else: it ends with the letter
    assert (client.get("/api/auth/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 200) is verified
    assert (client.post("/api/auth/login", json={"email": email, "password": "secret123"}).status_code == 200) is verified


def test_a_new_third_party_address_opens_its_account_only_from_the_letter(client, db, keys, monkeypatch):
    sent = letters(monkeypatch)
    result = client.post("/api/auth/google", json=payload(keys, issued(client), email="new@example.com"))
    assert result.status_code == 200 and result.json()["verification_sent"] is True
    assert db.scalar(select(func.count()).select_from(User)) == 0
    opened = client.post("/api/auth/google/link/confirm", json={"token": token_of(sent[0][1])})
    assert opened.status_code == 200, opened.text
    user = db.get(User, opened.json()["user"]["id"])
    assert user.email == "new@example.com" and user.email_verified_at and user.has_password is False
    assert opened.json()["created"] is True
    assert db.get(GoogleIdentity, "google-subject-1").email == "new@example.com"
    again = client.post("/api/auth/google", json=payload(keys, issued(client), email="new@example.com"))
    assert again.status_code == 200 and again.json()["user"]["id"] == user.id, "привязанный Google снова просит письмо"
    assert "created" not in again.json()


def test_the_letter_waits_on_the_form_and_signs_it_in(client, db, keys, monkeypatch):
    sent = letters(monkeypatch)
    wait = client.post("/api/auth/google", json=payload(keys, issued(client), email="waiting@example.com")).json()["wait"]
    assert client.post("/api/auth/wait", json={"wait": wait}).json() == {"waiting": True}
    assert client.post("/api/auth/google/link/confirm", json={"token": token_of(sent[0][1])}).status_code == 200
    signed = client.post("/api/auth/wait", json={"wait": wait})
    assert signed.status_code == 200 and signed.json()["user"]["email"] == "waiting@example.com"


def test_a_letter_after_a_password_reset_or_a_forged_one_is_refused(client, db, keys, monkeypatch):
    user, _ = password_user(client, db, "reset@example.com", verified=True)
    sent = letters(monkeypatch)
    client.post("/api/auth/google", json=payload(keys, issued(client), email=user.email))
    reset = create_reset_token(user.id, user.password_hash, user.email, user.auth_version)
    assert client.post("/api/auth/reset/apply", json={"token": reset, "password": "new-secret"}).status_code == 200
    assert client.post("/api/auth/google/link/confirm", json={"token": token_of(sent[0][1])}).status_code == 400
    head, body, signature = token_of(sent[0][1]).split(".")
    forged = ".".join([head, body, ("B" if signature[0] != "B" else "C") + signature[1:]])
    assert client.post("/api/auth/google/link/confirm", json={"token": forged}).status_code == 400
    assert db.get(GoogleIdentity, "google-subject-1") is None


def test_a_challenge_spent_on_a_letter_cannot_be_replayed(client, db, keys, monkeypatch):
    letters(monkeypatch)
    password_user(client, db, "replay@example.com", verified=True)
    data = payload(keys, issued(client), email="replay@example.com")
    assert client.post("/api/auth/google", json=data).json()["verification_sent"] is True
    assert client.post("/api/auth/google", json=data).status_code == 401


@pytest.mark.parametrize("existing", [False, True])
def test_a_letter_for_a_google_taken_meanwhile_names_the_google_account(client, db, keys, monkeypatch, existing):
    if existing:
        password_user(client, db, email="u@example.ru", verified=True)
    sent = letters(monkeypatch)
    client.post("/api/auth/google", json=payload(keys, issued(client), sub="shared-later", email="u@example.ru"))
    _, other = password_user(client, db, email="v@example.ru")
    assert client.post("/api/auth/google/link", headers=linking(client, other),
                       json=payload(keys, link_challenge(client, other), sub="shared-later")).status_code == 200
    opened = client.post("/api/auth/google/link/confirm", json={"token": token_of(sent[0][1])})
    assert opened.status_code == 409 and opened.json()["code"] == "google_taken"


def test_unlink_from_a_page_of_another_account_is_refused(client, db, keys):
    first, token = password_user(client, db, email="shown@example.ru")
    assert client.post("/api/auth/google/link", headers=linking(client, token),
                       json=payload(keys, link_challenge(client, token), sub="kept-subject")).status_code == 200
    refused = client.request("DELETE", f"/api/auth/google/link?account={first.id + 1000}", headers=linking(client, token))
    assert refused.status_code == 409 and refused.json()["code"] == "account_changed"
    assert db.scalar(select(func.count()).select_from(GoogleIdentity)) == 1
    assert client.request("DELETE", f"/api/auth/google/link?account={first.id}", headers=linking(client, token)).json() == {"ok": True}
    assert db.scalar(select(func.count()).select_from(GoogleIdentity)) == 0


def journal(monkeypatch) -> list:
    events = []
    monkeypatch.setattr(audit, "record", lambda action, outcome, email=None, ip=None: events.append((action, outcome, email)))
    return events


def test_google_writes_its_own_security_events(client, db, keys, monkeypatch):
    events = journal(monkeypatch)
    token = client.post("/api/auth/google", json=payload(keys, issued(client))).json()["token"]
    client.post("/api/auth/google", json=payload(keys, issued(client)))
    client.post("/api/auth/google", json=payload(keys, issued(client), sub="second-google"))
    client.post("/api/auth/google", json=payload(keys, issued(client), nonce="wrong"))
    client.request("DELETE", "/api/auth/google/link", headers=linking(client, token))
    client.post("/api/auth/google/link", headers=linking(client, token), json=payload(keys, link_challenge(client, token)))
    _, other = password_user(client, db, email="other@example.ru")
    client.post("/api/auth/google/link", headers=linking(client, other), json=payload(keys, link_challenge(client, other)))
    assert events == [("google_register", "success", "owner@gmail.com"), ("google_login", "success", "owner@gmail.com"),
                      ("google_login", "failed", "owner@gmail.com"), ("google_login", "failed", None),
                      ("google_unlink", "success", "owner@gmail.com"), ("google_link", "success", "owner@gmail.com"),
                      ("register", "success", "other@example.ru"), ("email_verify", "pending", "other@example.ru"),
                      ("google_link", "failed", "owner@gmail.com")]


def test_google_letter_events(client, db, keys, monkeypatch):
    sent = letters(monkeypatch)
    password_user(client, db, "owner@example.com", verified=True)
    events = journal(monkeypatch)
    client.post("/api/auth/google", json=payload(keys, issued(client), email="owner@example.com"))
    client.post("/api/auth/google/link/confirm", json={"token": token_of(sent[-1][1])})
    client.post("/api/auth/google/link/confirm", json={"token": "z" * 40})
    client.post("/api/auth/google", json=payload(keys, issued(client), sub="new-subject", email="new@example.com"))
    client.post("/api/auth/google/link/confirm", json={"token": token_of(sent[-1][1])})
    assert events == [("google_link", "pending", "owner@example.com"), ("google_link", "success", "owner@example.com"),
                      ("google_link", "failed", None),
                      ("google_register", "pending", "new@example.com"), ("google_register", "success", "new@example.com")]


def test_switched_off_google_writes_nothing(client, monkeypatch, keys):
    events = journal(monkeypatch)
    monkeypatch.setattr(settings, "google_sign_in_client_id", "")
    assert client.post("/api/auth/google", json={"challenge": "A" * 43, "credential": "x" * 20}).status_code == 503
    assert events == []


def test_password_sign_in_still_points_to_the_google_letter(client, keys, monkeypatch, db_engine):
    from sqlalchemy.orm import sessionmaker
    monkeypatch.setattr(audit, "record", RECORD)
    monkeypatch.setattr(audit, "SessionLocal", sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False))
    client.post("/api/auth/google", json=payload(keys, issued(client), email="waits@example.com"))
    response = client.post("/api/auth/login", json={"email": "waits@example.com", "password": "secret123"})
    assert response.status_code == 403 and "ссылке из письма" in response.json()["detail"]


def test_a_refusal_inside_the_write_reaches_the_journal_at_once(client, db, keys, monkeypatch):
    # the journal writes from its own connection: SQLite would wait for the refused attempt's write lock and drop the line
    monkeypatch.setattr(audit, "record", RECORD)
    client.post("/api/auth/google", json=payload(keys, issued(client)))
    started = time.monotonic()
    refused = client.post("/api/auth/google", json=payload(keys, issued(client), sub="second-google"))
    assert refused.status_code == 409 and time.monotonic() - started < 2
    row = db.scalars(select(SecurityAudit).order_by(SecurityAudit.id.desc())).first()
    assert (row.action, row.outcome, row.email) == ("google_login", "failed", "owner@gmail.com")


def other_signer(kid):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                serialization.NoEncryption())
    public = key.public_key().public_bytes(serialization.Encoding.PEM,
                                           serialization.PublicFormat.SubjectPublicKeyInfo).decode()
    return crypt.RSASigner.from_string(private, key_id=kid), public


def downloads(monkeypatch, keys, answers):
    """Each download takes the next answer: an exception is raised, a pair is (keys, max-age); then Google's keys."""
    calls = []
    def download(url):
        calls.append(url)
        answer = answers.pop(0) if answers else ({"test-key": keys[1]}, 3600)
        if isinstance(answer, Exception):
            raise answer
        return answer
    monkeypatch.setattr(google, "_download_certs", download)
    return calls


def frozen(monkeypatch, start=1_800_000_000.0):
    clock = [start]
    monkeypatch.setattr(google, "_clock", lambda: clock[0])
    return clock


def sign_in(client, signer):
    return client.post("/api/auth/google", json=payload(signer, issued(client))).status_code


def test_google_keys_are_downloaded_once_and_held_for_googles_max_age(client, keys, monkeypatch):
    clock = frozen(monkeypatch)
    calls = downloads(monkeypatch, keys, [({"test-key": keys[1]}, 600)])
    assert [sign_in(client, keys) for _ in range(3)] == [200, 200, 200]
    assert len(calls) == 1
    clock[0] += 599
    assert sign_in(client, keys) == 200 and len(calls) == 1
    clock[0] += 2
    assert sign_in(client, keys) == 200 and len(calls) == 2


def test_a_flaky_google_is_asked_again_before_a_sign_in_fails(client, keys, monkeypatch):
    import requests
    calls = downloads(monkeypatch, keys, [requests.ReadTimeout("x"), requests.ConnectionError("y")])
    assert sign_in(client, keys) == 200
    assert len(calls) == google.CERTS_TRIES


def test_when_google_stops_answering_the_keys_already_held_still_sign_in(client, keys, monkeypatch):
    import requests
    clock = frozen(monkeypatch)
    calls = downloads(monkeypatch, keys, [({"test-key": keys[1]}, 60)] + [requests.ReadTimeout("x")] * google.CERTS_TRIES)
    assert sign_in(client, keys) == 200
    clock[0] += 3600
    assert sign_in(client, keys) == 200
    assert len(calls) == 1 + google.CERTS_TRIES


def test_a_token_of_an_unknown_key_refreshes_the_keys_at_most_once_a_minute(client, keys, monkeypatch):
    clock = frozen(monkeypatch)
    calls = downloads(monkeypatch, keys, [])
    assert sign_in(client, keys) == 200 and len(calls) == 1
    stranger = other_signer("unknown-key")
    assert [sign_in(client, stranger) for _ in range(5)] == [401] * 5
    assert len(calls) == 2
    clock[0] += google.CERTS_MIN_AGE + 1
    assert sign_in(client, stranger) == 401 and len(calls) == 3
    # the keys held are still good for their own tokens
    assert sign_in(client, keys) == 200 and len(calls) == 3


def test_a_key_google_adds_is_picked_up_within_the_max_age(client, keys, monkeypatch):
    frozen(monkeypatch)
    added = other_signer("added-key")
    calls = downloads(monkeypatch, keys, [({"test-key": keys[1]}, 3600), ({"test-key": keys[1], "added-key": added[1]}, 3600)])
    assert sign_in(client, keys) == 200
    assert sign_in(client, added) == 200
    assert sign_in(client, keys) == 200
    assert len(calls) == 2


@pytest.mark.parametrize("age, held", [(5, google.CERTS_MIN_AGE), (3600, 3600), (10 ** 7, google.CERTS_MAX_AGE)])
def test_googles_max_age_is_kept_within_bounds(keys, monkeypatch, age, held):
    frozen(monkeypatch, 1000.0)
    monkeypatch.setattr(google, "_download_certs", lambda url: ({"test-key": keys[1]}, age))
    assert google.google_certs(None) == {"test-key": keys[1]}
    assert google._certs["until"] == 1000.0 + held


def test_the_download_reads_googles_cache_header_and_refuses_an_empty_answer(monkeypatch):
    import requests

    class Answer:
        def __init__(self, body, headers):
            self.body, self.headers = body, headers
        def raise_for_status(self):
            pass
        def json(self):
            return self.body

    seen = {}
    def get(url, timeout):
        seen.update(url=url, timeout=timeout)
        return Answer({"k": "pem"}, {"Cache-Control": "public, max-age=19914, must-revalidate, no-transform"})
    monkeypatch.setattr(requests, "get", get)
    assert REAL_DOWNLOAD("https://example.test/certs") == ({"k": "pem"}, 19914)
    assert seen == {"url": "https://example.test/certs", "timeout": (google.CERTS_CONNECT, google.CERTS_TIMEOUT)}
    monkeypatch.setattr(requests, "get", lambda url, timeout: Answer({"k": "pem"}, {}))
    assert REAL_DOWNLOAD("u") == ({"k": "pem"}, google.CERTS_DEFAULT_AGE)
    monkeypatch.setattr(requests, "get", lambda url, timeout: Answer({}, {}))
    with pytest.raises(ValueError):
        REAL_DOWNLOAD("u")


def test_a_malformed_credential_is_refused_before_google_is_asked(client, keys, monkeypatch):
    calls = downloads(monkeypatch, keys, [])
    item = issued(client)
    assert client.post("/api/auth/google", json={"challenge": item["challenge"], "credential": "AAAAAAAA.BBBBBBBB.CCCCCCCC"}).status_code == 401
    assert calls == []


def test_google_sign_in_keys_failure_keeps_the_reason_and_the_wait(client, keys, auth, db, journal, monkeypatch):
    from test_signals import alerts, rows
    auth(settings.admins[0])
    item = issued(client)
    monkeypatch.setattr(google, "_download_certs", lambda _url: (_ for _ in ()).throw(
        requests.ConnectTimeout("connect timeout=3")))
    assert client.post("/api/auth/google", json=payload(keys, item)).status_code == 503
    message = rows(db)[-1].message
    assert "google_sign_in.certs" in message and message.count("ConnectTimeout") == google.CERTS_TRIES
    assert "ждали" in message
    assert alerts(db, "google_sign_in.certs")


def test_a_token_for_another_google_client_is_written_and_the_admin_hears(client, keys, auth, db, journal):
    from test_signals import alerts, rows
    auth(settings.admins[0])
    item = issued(client)
    assert client.post("/api/auth/google", json=payload(keys, item, aud="999-android.apps.googleusercontent.com")).status_code == 401
    assert "google_sign_in.verify: чужой aud" in rows(db)[-1].message
    assert alerts(db, "google_sign_in.verify")


def test_an_expired_token_is_written_without_an_alarm(client, keys, auth, db, journal):
    from test_signals import alerts, rows
    auth(settings.admins[0])
    item = issued(client)
    old = int(utcnow().timestamp()) - 7200
    assert client.post("/api/auth/google", json=payload(keys, item, iat=old, exp=old + 60)).status_code == 401
    assert "google_sign_in.verify" in rows(db)[-1].message
    assert not alerts(db, "google_sign_in.verify")
