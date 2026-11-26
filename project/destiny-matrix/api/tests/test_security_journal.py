"""Every account action leaves its line in the security journal, and the admin has a label for each line."""
import ast
import datetime as dt
import re
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app import account_deletion, mail
from app.config import settings
from app.models import SecurityAudit, User, utcnow
from conftest import signup

APP = Path(__file__).resolve().parents[1] / "app"
ADMIN = Path(__file__).resolve().parents[2] / "web/components/admin/AdminSecurityAudit.tsx"


@pytest.fixture
def letters(monkeypatch) -> list:
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append((to, body)) or True)
    return sent


@pytest.fixture
def journal(db):
    seen = [0]

    def new() -> list:
        db.expire_all()
        rows = db.scalars(select(SecurityAudit).where(SecurityAudit.id > seen[0]).order_by(SecurityAudit.id)).all()
        seen[0] = rows[-1].id if rows else seen[0]
        assert all(row.ip for row in rows), [(row.action, row.ip) for row in rows]
        return [(row.action, row.outcome, row.email) for row in rows]
    return new


def link(sent: list, to: str, pattern: str) -> str:
    return next(re.search(pattern, body).group(1) for address, body in reversed(sent)
                if address == to and re.search(pattern, body))


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_registration_by_letter(client, letters, journal):
    client.post("/api/auth/register", json={"email": "a@example.ru", "password": "secret123"})
    assert journal() == [("register", "pending", "a@example.ru")]
    token = link(letters, "a@example.ru", r"#token=([^&\s]+)&kind=signup")
    assert client.post("/api/auth/register/confirm", json={"token": token}).status_code == 200
    assert journal() == [("register", "success", "a@example.ru")]
    assert client.post("/api/auth/register/confirm", json={"token": token}).status_code == 200
    assert journal() == [("mail_login", "success", "a@example.ru")]
    assert client.post("/api/auth/register/confirm", json={"token": "x" * 40}).status_code == 400
    assert journal() == [("register", "failed", None)]
    client.post("/api/auth/register", json={"email": "a@example.ru", "password": "secret123"})
    assert journal() == [("register", "failed", "a@example.ru")]


def test_password_sign_in(client, letters, journal):
    signup(client, "a@example.ru")
    client.post("/api/auth/register", json={"email": "unpaid@example.ru", "password": "secret123", "purchase": True})
    journal()
    client.post("/api/auth/login", json={"email": "a@example.ru", "password": "secret123"})
    client.post("/api/auth/login", json={"email": "a@example.ru", "password": "wrong"})
    client.post("/api/auth/login", json={"email": "nobody@example.ru", "password": "wrong"})
    # an account waiting for its payment is refused outside the checkout: not a sign-in
    assert client.post("/api/auth/login", json={"email": "unpaid@example.ru", "password": "secret123"}).status_code == 403
    assert journal() == [("login", "success", "a@example.ru"), ("login", "failed", "a@example.ru"),
                         ("login", "failed", "nobody@example.ru"), ("login", "failed", "unpaid@example.ru")]


def test_password_reset(client, letters, journal):
    signup(client, "a@example.ru")
    journal()
    client.post("/api/auth/reset/request", json={"email": "a@example.ru"})
    client.post("/api/auth/reset/request", json={"email": "nobody@example.ru"})
    assert journal() == [("reset", "pending", "a@example.ru"), ("reset", "failed", "nobody@example.ru")]
    token = link(letters, "a@example.ru", r"reset\?token=([^\s&]+)")
    assert client.post("/api/auth/reset/apply", json={"token": token, "password": "secret456"}).status_code == 200
    assert client.post("/api/auth/reset/apply", json={"token": token, "password": "secret789"}).status_code == 400
    assert client.post("/api/auth/reset/apply", json={"token": "x" * 40, "password": "secret789"}).status_code == 400
    assert journal() == [("reset", "success", "a@example.ru"), ("reset", "failed", "a@example.ru"), ("reset", "failed", None)]


def test_password_change(client, letters, journal):
    token = signup(client, "a@example.ru").json()["token"]
    journal()
    wrong = client.post("/api/auth/password/change", headers=bearer(token), json={"current_password": "wrong", "new_password": "secret456"})
    done = client.post("/api/auth/password/change", headers=bearer(token), json={"current_password": "secret123", "new_password": "secret456"})
    assert (wrong.status_code, done.status_code) == (400, 200)
    assert journal() == [("password_change", "failed", "a@example.ru"), ("password_change", "success", "a@example.ru")]


def test_a_buyer_confirms_the_email_from_the_letter_of_the_purchase(client, letters, journal):
    paid = client.post("/api/payments/mock", json={"tariff": "single", "email": "buyer@example.ru", "birth": "1990-05-05"})
    assert paid.status_code == 200
    assert journal() == [("register", "success", "buyer@example.ru"), ("email_verify", "pending", "buyer@example.ru")]
    token = link(letters, "buyer@example.ru", r"#token=([^&\s]+)&kind=verify_email")
    assert client.post("/api/auth/email/verification/confirm", json={"token": token}).status_code == 200
    assert client.post("/api/auth/email/verification/confirm", json={"token": token}).status_code == 400
    assert journal() == [("email_verify", "success", "buyer@example.ru"), ("email_verify", "failed", "buyer@example.ru")]


def test_the_checkout_account_and_the_cabinet_request_a_confirmation_letter(client, letters, journal):
    client.post("/api/auth/register", json={"email": "c@example.ru", "password": "secret123", "purchase": True})
    assert journal() == [("register", "success", "c@example.ru"), ("email_verify", "pending", "c@example.ru")]
    token = signup(client, "d@example.ru").json()["token"]
    journal()
    client.post("/api/auth/email/verification/request", headers=bearer(token))
    assert journal() == [("email_verify", "pending", "d@example.ru")]
    assert client.post("/api/auth/email/verification/confirm", json={"token": "x" * 40}).status_code == 400
    assert journal() == [("email_verify", "failed", None)]


def test_email_change_waits_for_both_mailboxes(client, letters, journal):
    client.post("/api/auth/register", json={"email": "a@example.ru", "password": "secret123"})
    client.post("/api/auth/register/confirm", json={"token": link(letters, "a@example.ru", r"#token=([^&\s]+)&kind=signup")})
    token = client.post("/api/auth/login", json={"email": "a@example.ru", "password": "secret123"}).json()["token"]
    journal()
    client.post("/api/auth/email/change/request", headers=bearer(token), json={"new_email": "b@example.ru", "current_password": "wrong"})
    client.post("/api/auth/email/change/request", headers=bearer(token), json={"new_email": "b@example.ru", "current_password": "secret123"})
    assert journal() == [("email_change", "failed", "a@example.ru"), ("email_change", "pending", "a@example.ru")]
    pattern = r"#token=([^&\s]+)&kind=change_email"
    assert client.post("/api/auth/email/change/confirm", json={"token": link(letters, "b@example.ru", pattern)}).status_code == 200
    assert journal() == [("email_change", "pending", "a@example.ru")]
    assert client.post("/api/auth/email/change/confirm", json={"token": link(letters, "a@example.ru", pattern)}).status_code == 200
    assert journal() == [("email_change", "success", "b@example.ru")]


def test_account_deletion_restore_and_purge(client, db, letters, journal, monkeypatch):
    class NoFiles:
        def delete_account(self, *args): pass
    monkeypatch.setattr(account_deletion, "store", lambda: NoFiles())
    token = signup(client, "gone@example.ru").json()["token"]
    journal()
    assert client.post("/api/mobile/account/delete", headers=bearer(token), json={"current_password": "wrong"}).status_code == 400
    deleted = client.post("/api/mobile/account/delete", headers=bearer(token), json={"current_password": "secret123"})
    assert deleted.status_code == 200
    assert client.post("/api/mobile/account/restore", headers=bearer(deleted.json()["token"])).status_code == 200
    assert journal() == [("account_delete", "failed", "gone@example.ru"), ("account_delete", "success", "gone@example.ru"),
                         ("account_restore", "success", "gone@example.ru")]
    token = client.post("/api/auth/login", json={"email": "gone@example.ru", "password": "secret123"}).json()["token"]
    client.post("/api/mobile/account/delete", headers=bearer(token), json={"current_password": "secret123"})
    user = db.scalar(select(User).where(User.email == "gone@example.ru"))
    user.deletion_requested_at = utcnow() - dt.timedelta(days=account_deletion.RECOVERY_DAYS + 1)
    uid = user.id
    db.commit()
    assert account_deletion.purge(db, uid)
    db.expire_all()
    # the purge takes the address out of the journal; its own line names the account by its id
    rows = db.scalars(select(SecurityAudit).order_by(SecurityAudit.id)).all()
    assert (rows[-1].action, rows[-1].outcome, rows[-1].email) == ("account_purge", "success", f"deleted-{uid}@invalid")
    assert db.scalar(select(func.count()).select_from(SecurityAudit).where(SecurityAudit.email == "gone@example.ru")) == 0


def test_admin_entering_as_a_user(client, letters, journal):
    paid = client.post("/api/payments/mock", json={"tariff": "single", "email": "buyer@example.ru", "birth": "1990-05-05"})
    admin = signup(client, settings.admins[0]).json()["token"]
    journal()
    client.post(f"/api/admin/users/{paid.json()['user']['id']}/impersonate", headers=bearer(admin))
    assert journal() == [("impersonate", "success", "buyer@example.ru")]


def _events(function) -> tuple[set, set]:
    params = {a.arg for a in function.args.args + function.args.kwonlyargs}
    local: dict[str, list] = {}
    for node in ast.walk(function):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                pairs = (zip(target.elts, node.value.elts) if isinstance(target, ast.Tuple) and isinstance(node.value, ast.Tuple)
                         else [(target, node.value)])
                for name, value in pairs:
                    if isinstance(name, ast.Name):
                        local.setdefault(name.id, []).append(value)

    def written(node) -> set:
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return {node.value}
        if isinstance(node, ast.IfExp):
            return written(node.body) | written(node.orelse)
        if isinstance(node, ast.Name) and node.id in local:
            return {v for value in local[node.id] for v in written(value)}
        if isinstance(node, ast.Name) and node.id in params:
            return set()  # a helper: its callers name the event
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "get" \
                and isinstance(node.func.value, ast.Dict):
            return {v for value in node.func.value.values for v in written(value)} | {v for a in node.args[1:] for v in written(a)}
        raise AssertionError(f"событие журнала задано не строкой: {ast.unparse(node)}")

    actions, outcomes = set(), set()
    for node in ast.walk(function):
        if not isinstance(node, ast.Call):
            continue
        name = ast.unparse(node.func)
        if name == "audit.record":
            action, outcome = node.args[0], node.args[1]
        elif name == "_audit" and len(node.args) >= 3:
            action, outcome = node.args[1], node.args[2]
        elif name == "_failed":
            action, outcome = node.args[1], ast.Constant("failed")
        else:
            continue
        actions |= written(action)
        outcomes |= written(outcome)
    return actions, outcomes


def test_every_event_the_code_writes_has_a_label_in_the_admin():
    actions, outcomes = set(), set()
    for path in APP.rglob("*.py"):
        for function in ast.walk(ast.parse(path.read_text())):
            if isinstance(function, ast.FunctionDef):
                found, results = _events(function)
                actions |= found
                outcomes |= results
    source = ADMIN.read_text()
    labels = dict(re.findall(r'(\w+): "([^"]+)"', source.split("export const ACTION")[1].split("};")[0]))
    named = dict(re.findall(r'(\w+): "([^"]+)"', source.split("const OUTCOME")[1].split("};")[0]))
    assert actions == labels.keys(), (f"без подписи: {sorted(actions - labels.keys())}, "
                                      f"подпись без события: {sorted(labels.keys() - actions)}")
    assert outcomes <= named.keys(), f"исходы без подписи: {sorted(outcomes - named.keys())}"
