from app.security import read_token
from conftest import signup


def test_register_returns_token_and_user(client):
    r = client.post("/api/auth/register", json={"email": "New@Example.RU", "password": "secret123", "purchase": True})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["user"]["email"] == "new@example.ru"
    assert read_token(body["token"])[0] == body["user"]["id"]
    assert "password" not in body["user"] and "password_hash" not in body["user"]


def test_register_twice_is_400(client):
    payload = {"email": "dup@example.ru", "password": "secret123", "purchase": True}
    assert client.post("/api/auth/register", json=payload).status_code == 200
    r = client.post("/api/auth/register", json=payload)
    assert r.status_code == 400
    assert "уже" in r.json()["detail"]


def test_login_ok_and_wrong_password(client):
    payload = {"email": "log@example.ru", "password": "secret123"}
    signup(client, payload["email"], payload["password"])
    ok = client.post("/api/auth/login", json=payload)
    assert ok.status_code == 200 and ok.json()["token"]
    bad = client.post("/api/auth/login", json={"email": "log@example.ru", "password": "nope123"})
    assert bad.status_code == 401
    missing = client.post("/api/auth/login", json={"email": "ghost@example.ru",
                                                  "password": "secret123"})
    assert missing.status_code == 401


def test_password_is_hashed_not_stored(client, db):
    from sqlalchemy import select

    from app.models import User
    client.post("/api/auth/register", json={"email": "hash@example.ru", "password": "secret123", "purchase": True})
    user = db.scalar(select(User).where(User.email == "hash@example.ru"))
    assert "secret123" not in user.password_hash
    assert user.password_hash.startswith("$bcrypt")


def test_me_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me",
                      headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_me_reports_access(client, auth):
    """Кабинет спрашивает, что открыто: список прав, а не код тарифа."""
    me = client.get("/api/auth/me", headers=auth("acc@example.ru")).json()
    assert me["access"]["scopes"] == [] and me["matrices_used"] == 0
    assert me["can_store"] is False and me["unlimited"] is False and me["until"] is None

def test_short_password_is_422(client):
    # три знака разрешены, два — нет
    assert client.post("/api/auth/register",
                       json={"email": "s@example.ru", "password": "abc"}).status_code == 200
    r = client.post("/api/auth/register", json={"email": "s2@example.ru", "password": "ab", "purchase": True})
    assert r.status_code == 422


def test_broken_email_is_422(client):
    r = client.post("/api/auth/register", json={"email": "not-an-email", "password": "secret123", "purchase": True})
    assert r.status_code == 422


def test_password_change_ends_open_sessions(client, db, monkeypatch):
    """Смена пароля по ссылке восстановления гасит все ранее выданные сессии."""
    from app import mail
    from app.models import User
    from sqlalchemy import select

    old = signup(client, "kick@example.ru", "first").json()["token"]
    headers = {"Authorization": f"Bearer {old}"}
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    links = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: links.append(body) or True)
    client.post("/api/auth/reset/request", json={"email": "kick@example.ru"})
    token = next(b for b in links if "token=" in b).split("token=")[1].split()[0]
    fresh = client.post("/api/auth/reset/apply",
                        json={"token": token, "password": "second"}).json()["token"]

    # старая сессия больше не работает, новая работает
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {fresh}"}).status_code == 200


def test_reset_link_is_not_a_session(client, db, monkeypatch):
    """Пропуск из письма открывает только смену пароля, а не кабинет."""
    from app import mail

    signup(client, "notsession@example.ru", "first")
    links = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: links.append(body) or True)
    client.post("/api/auth/reset/request", json={"email": "notsession@example.ru"})
    token = next(b for b in links if "token=" in b).split("token=")[1].split()[0]

    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    assert client.get("/api/readings?product=personal", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def _signup_link(client, monkeypatch, email, password="secret123"):
    from app.routers import auth as router
    links = []
    monkeypatch.setattr(router.operations, "service_mail", lambda to, kind, link="", **_: links.append((to, kind, link)) or True)
    r = client.post("/api/auth/register", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r, links


def test_register_without_purchase_waits_for_the_email(client, db, monkeypatch):
    """Регистрация без покупки заканчивается письмом: аккаунта и входа до ссылки нет."""
    from app.models import User
    from sqlalchemy import select
    r, links = _signup_link(client, monkeypatch, "Wait@Example.ru")
    assert {k: v for k, v in r.json().items() if k != "wait"} == {"ok": True, "verification_sent": True, "email": "wait@example.ru"}
    assert "token" not in r.json() and len(r.json()["wait"]) >= 40
    assert db.scalar(select(User).where(User.email == "wait@example.ru")) is None
    assert links and links[0][:2] == ("wait@example.ru", "signup") and "#token=" in links[0][2] and "kind=signup" in links[0][2]
    # signing in before the link says what to do instead of «wrong password»
    early = client.post("/api/auth/login", json={"email": "wait@example.ru", "password": "secret123"})
    assert early.status_code == 403 and "ссылке из письма" in early.json()["detail"]
    assert client.post("/api/auth/login", json={"email": "never@example.ru", "password": "secret123"}).status_code == 401


def test_the_registration_form_signs_in_once_its_letter_is_opened_anywhere(client, db, monkeypatch):
    r, links = _signup_link(client, monkeypatch, "far@example.ru")
    key = r.json()["wait"]
    assert client.post("/api/auth/wait", json={"wait": key}).json() == {"waiting": True}
    made = client.post("/api/auth/register/confirm", json={"token": links[0][2].split("#token=")[1].split("&")[0]}).json()
    signed = client.post("/api/auth/wait", json={"wait": key})
    assert signed.status_code == 200 and signed.json()["user"]["id"] == made["user"]["id"]
    assert read_token(signed.json()["token"])[0] == made["user"]["id"]
    assert client.post("/api/auth/wait", json={"wait": key}).status_code == 400


def test_a_repeated_registration_letter_keeps_the_wait(client, db, monkeypatch):
    r, links = _signup_link(client, monkeypatch, "twice@example.ru")
    key = r.json()["wait"]
    again = client.post("/api/auth/register", json={"email": "twice@example.ru", "password": "secret123", "wait": key})
    assert again.json()["wait"] == key and len(links) == 2
    made = client.post("/api/auth/register/confirm", json={"token": links[0][2].split("#token=")[1].split("&")[0]}).json()
    assert client.post("/api/auth/wait", json={"wait": key}).json()["user"]["id"] == made["user"]["id"]


def test_an_old_signup_letter_without_a_wait_key_still_opens_the_account(client, db):
    from app.security import create_signup_token, hash_password
    token = create_signup_token("old@example.ru", hash_password("secret123"))
    assert client.post("/api/auth/register/confirm", json={"token": token}).json()["user"]["email"] == "old@example.ru"


def test_signup_link_creates_a_confirmed_account_and_signs_in(client, db, monkeypatch):
    from app.models import User
    from sqlalchemy import select
    _, links = _signup_link(client, monkeypatch, "link@example.ru")
    token = links[0][2].split("#token=")[1].split("&")[0]
    first = client.post("/api/auth/register/confirm", json={"token": token})
    assert first.status_code == 200, first.text
    user = db.scalar(select(User).where(User.email == "link@example.ru"))
    assert user is not None and user.email_verified_at is not None
    assert read_token(first.json()["token"])[0] == user.id and first.json()["created"] is True
    # the same link again only signs in; the password typed at registration works
    again = client.post("/api/auth/register/confirm", json={"token": token}).json()
    assert again["user"]["id"] == user.id and "created" not in again
    assert client.post("/api/auth/login", json={"email": "link@example.ru", "password": "secret123"}).status_code == 200


def test_signup_link_refuses_a_broken_token_and_an_account_changed_since(client, monkeypatch):
    _, links = _signup_link(client, monkeypatch, "race@example.ru")
    token = links[0][2].split("#token=")[1].split("&")[0]
    assert client.post("/api/auth/register/confirm", json={"token": "x" * 40}).status_code == 400
    # the address became an account another way (a purchase) before the link was opened: the link
    # signs in to it and confirms the email, until its password changes
    made = client.post("/api/auth/register", json={"email": "race@example.ru", "password": "other123", "purchase": True})
    reply = client.post("/api/auth/register/confirm", json={"token": token})
    assert reply.status_code == 200 and reply.json()["user"]["email_verified_at"]
    headers = {"Authorization": f"Bearer {made.json()['token']}"}
    assert client.post("/api/auth/password/change", headers=headers,
                       json={"current_password": "other123", "new_password": "brand-new-1"}).status_code == 200
    assert client.post("/api/auth/register/confirm", json={"token": token}).status_code == 400


def test_both_letters_of_a_repeated_registration_sign_in(client, monkeypatch):
    from app.routers import auth as router
    sent = []
    monkeypatch.setattr(router.operations, "service_mail", lambda to, kind, link="", **_: sent.append(link) or True)
    for _ in range(2):
        client.post("/api/auth/register", json={"email": "twice@example.ru", "password": "secret123"})
    first, second = (link.split("#token=")[1].split("&")[0] for link in sent)
    ids = {client.post("/api/auth/register/confirm", json={"token": t}).json()["user"]["id"] for t in (second, first)}
    assert len(ids) == 1


def test_signup_link_keeps_where_the_person_was_going(client, monkeypatch):
    from urllib.parse import parse_qs
    from app.routers import auth as router
    sent = []
    monkeypatch.setattr(router.operations, "service_mail", lambda to, kind, link="", **_: sent.append(link) or True)
    client.post("/api/auth/register", json={"email": "pair@example.ru", "password": "secret123", "back": "?return=pair"})
    assert parse_qs(sent[0].split("#")[1])["back"] == ["?return=pair"]


def _checkout_account(client, monkeypatch, email):
    from app import account_operations
    sent = []
    monkeypatch.setattr(account_operations, "service_mail", lambda to, kind, link="", **_: sent.append((to, kind, link)) or True)
    r = client.post("/api/auth/register", json={"email": email, "password": "secret123", "purchase": True})
    assert r.status_code == 200 and r.json()["token"]
    return {"Authorization": f"Bearer {r.json()['token']}"}, sent


def test_abandoned_checkout_leaves_no_access(client, monkeypatch):
    """«Купить» создаёт аккаунт и шлёт письмо подтверждения, но без оплаты и подтверждения
    ни сессия, ни вход не работают; форма оплаты при этом может довести покупку."""
    headers, sent = _checkout_account(client, monkeypatch, "left@example.ru")
    assert sent and sent[0][:2] == ("left@example.ru", "verify") and "kind=verify_email" in sent[0][2]
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    plain = client.post("/api/auth/login", json={"email": "left@example.ru", "password": "secret123"})
    assert plain.status_code == 403 and "не активен" in plain.json()["detail"]
    assert client.post("/api/auth/login", json={"email": "left@example.ru", "password": "secret123", "purchase": True}).status_code == 200


def test_checkout_account_opens_after_payment(client, monkeypatch):
    headers, _ = _checkout_account(client, monkeypatch, "paid@example.ru")
    paid = client.post("/api/payments/mock", json={"tariff": "single", "email": "paid@example.ru", "birth": "1990-04-03", "sex": "f"})
    assert paid.status_code == 200, paid.text
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    assert client.post("/api/auth/login", json={"email": "paid@example.ru", "password": "secret123"}).status_code == 200


def test_checkout_account_opens_after_email_confirmation(client, monkeypatch):
    headers, sent = _checkout_account(client, monkeypatch, "mailed@example.ru")
    token = sent[0][2].split("#token=")[1].split("&")[0]
    assert client.post("/api/auth/email/verification/confirm", json={"token": token}).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 200


def test_every_new_account_is_confirmed_or_waits_for_its_purchase(client, db, monkeypatch):
    """Каждый новый аккаунт — либо с подтверждённой почтой, либо открыт оплатой; письмо
    подтверждения получает и покупатель, хотя подтверждать ему не обязательно."""
    from app import account_operations
    from app.models import User
    from app.routers import auth as router
    from sqlalchemy import select
    letters = []
    monkeypatch.setattr(account_operations, "service_mail", lambda to, kind, link="", **_: letters.append((to, kind)) or True)
    monkeypatch.setattr(router.operations, "service_mail", lambda to, kind, link="", **_: letters.append((to, kind)) or True)
    client.post("/api/auth/register", json={"email": "plain@example.ru", "password": "secret123"})
    client.post("/api/auth/register", json={"email": "form@example.ru", "password": "secret123", "purchase": True})
    paid = client.post("/api/payments/mock", json={"tariff": "single", "email": "direct@example.ru", "birth": "1990-04-03", "sex": "f"})
    assert paid.status_code == 200, paid.text
    assert ("plain@example.ru", "signup") in letters and ("form@example.ru", "verify") in letters and ("direct@example.ru", "verify") in letters
    from app.access import checkout_pending
    from app.models import Purchase
    users = {u.email: u for u in db.scalars(select(User)).all()}
    assert "plain@example.ru" not in users                       # waits for its link, no account yet
    for email, user in users.items():
        db.refresh(user)
        paid = db.scalar(select(Purchase.id).where(Purchase.user_id == user.id, Purchase.paid_at.is_not(None)).limit(1))
        # confirmed, paid, or locked until one of the two
        assert user.email_verified_at or paid or checkout_pending(db, user), email
    assert checkout_pending(db, users["form@example.ru"]) and not checkout_pending(db, users["direct@example.ru"])


def _links(body):
    import re
    return re.findall(r"https?://\S+", body)


def _mail_login(client, url):
    token = url.split("login=")[1].split("&")[0].split("#")[0]
    return client.post("/api/auth/mail-login", json={"token": token})


def test_every_link_of_a_letter_signs_its_reader_in(client, auth, monkeypatch):
    """По любой ссылке из письма человек входит в свой аккаунт, на любом устройстве."""
    from app import mail
    from app.config import settings
    letters = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: letters.append((to, subject, body)) or True)
    admin = auth(settings.admins[0])
    paid = client.post("/api/payments/mock", json={"tariff": "single", "email": "buyer@example.ru", "birth": "1990-04-03", "sex": "f"})
    assert paid.status_code == 200, paid.text
    (_, _, body), = [x for x in letters if x[0] == "buyer@example.ru" and "kind=verify_email" not in x[2]]
    links = _links(body)
    assert len(links) == 3 and all("login=" in url for url in links)   # reading, account, confirm hint
    for url in links:
        reply = _mail_login(client, url)
        assert reply.status_code == 200, reply.text
        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {reply.json()['token']}"})
        assert me.json()["user"]["email"] == "buyer@example.ru"
    # the administrator's payment letter never carries a sign-in
    assert admin and all("login=" not in x[2] for x in letters if x[0] == settings.admins[0])


def test_a_new_password_voids_the_links_of_old_letters(client, auth, monkeypatch):
    from app import mail
    letters = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: letters.append((to, subject, body)) or True)
    headers = auth("moved@example.ru")
    paid = client.post("/api/payments/mock", headers=headers,
                       json={"tariff": "single", "email": "moved@example.ru", "birth": "1990-04-03", "sex": "f"})
    assert paid.status_code == 200, paid.text
    body = next(x[2] for x in letters if x[0] == "moved@example.ru" and "login=" in x[2])
    assert _mail_login(client, _links(body)[0]).status_code == 200
    assert client.post("/api/auth/password/change", headers=headers,
                       json={"current_password": "secret123", "new_password": "brand-new-1"}).status_code == 200
    stale = _mail_login(client, _links(body)[0])
    assert stale.status_code == 400 and "устарела" in stale.json()["detail"]
    assert client.post("/api/auth/mail-login", json={"token": "x" * 40}).status_code == 400


def test_email_confirmation_link_signs_in_on_another_device(client, monkeypatch):
    _, sent = _checkout_account(client, monkeypatch, "phone@example.ru")
    token = sent[0][2].split("#token=")[1].split("&")[0]
    reply = client.post("/api/auth/email/verification/confirm", json={"token": token})
    assert reply.status_code == 200 and reply.json()["verified"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {reply.json()['token']}"})
    assert me.status_code == 200 and me.json()["user"]["email"] == "phone@example.ru"


def test_email_change_link_signs_in_with_the_new_address(client, auth, monkeypatch):
    from app import account_operations
    headers = auth("before@example.ru")
    sent = []
    monkeypatch.setattr(account_operations, "service_mail", lambda to, kind, link="", **_: sent.append((to, kind, link)) or True)
    asked = client.post("/api/auth/email/change/request", headers=headers,
                        json={"new_email": "after@example.ru", "current_password": "secret123"})
    assert asked.status_code == 200, asked.text
    link = next(x[2] for x in sent if x[1] == "new")
    reply = client.post("/api/auth/email/change/confirm", json={"token": link.split("#token=")[1].split("&")[0]})
    assert reply.status_code == 200 and reply.json()["changed"]
    assert client.get("/api/auth/me", headers=headers).status_code == 401           # old sessions end
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {reply.json()['token']}"})
    assert me.json()["user"]["email"] == "after@example.ru"


def test_me_says_whether_google_sign_in_is_linked(client, db):
    from app.models import GoogleIdentity
    token = signup(client, "google-flag@example.ru").json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    me = client.get("/api/auth/me", headers=headers).json()
    assert me["google"] is False and me["vk"] is None
    db.add(GoogleIdentity(subject="google-subject-1", user_id=me["user"]["id"]))
    db.commit()
    assert client.get("/api/auth/me", headers=headers).json()["google"] is True
