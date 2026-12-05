"""Админка: видит всех, но только админской почтой."""
from __future__ import annotations

import pytest

from app.config import settings
from app.models import IndividualReading


def test_admin_sees_users_and_payments(client, auth, db):
    # обычный аккаунт с покупкой — он должен попасть в список
    paid = client.post("/api/payments/mock",
                       json={"tariff": "single", "email": "buyer@example.ru", "birth": "1990-05-05"}).json()
    buyer = {"Authorization": f"Bearer {paid['token']}"}
    # матрицу создал сам платёж: разовый тариф покупают за конкретную дату
    assert paid["matrix"]["birth"] == "1990-05-05"

    admin = auth(settings.admins[0])
    rows = client.get("/api/admin/users", headers=admin).json()["items"]
    by_mail = {r["email"]: r for r in rows}
    assert by_mail[settings.admins[0]]["is_admin"] is True
    assert by_mail["buyer@example.ru"]["matrices"] == 1
    assert by_mail["buyer@example.ru"]["payments"] == 1
    assert by_mail["buyer@example.ru"]["spent"] == 39_000
    assert by_mail["buyer@example.ru"]["owned"] == 1
    assert by_mail["buyer@example.ru"]["last_seen_at"] is None
    assert by_mail["buyer@example.ru"]["app_seen_at"] is None

    payments = client.get("/api/admin/payments", headers=admin).json()["items"]
    assert [p["email"] for p in payments] == ["buyer@example.ru"]

    card = client.get(f"/api/admin/users/{by_mail['buyer@example.ru']['id']}",
                      headers=admin).json()
    assert [m["access"] for m in card["matrices"]] == ["forever"]
    assert len(card["payments"]) == 1 and card["user"]["email"] == "buyer@example.ru"


def test_app_launch_is_the_apps_last_seen_and_not_the_sites(client, auth):
    in_app = auth("in-app@example.ru")
    auth("site-only@example.ru")
    launch = client.post("/api/mobile/visit", json={"app_version": "1.0.0", "source": "rustore"}, headers=in_app)
    assert launch.status_code == 200, launch.text

    admin = auth(settings.admins[0])
    rows = client.get("/api/admin/users", params={"sort": "app_seen_at"}, headers=admin).json()["items"]
    assert rows[0]["email"] == "in-app@example.ru"
    assert rows[0]["app_seen_at"] and rows[0]["last_seen_at"] is None
    assert all(r["app_seen_at"] is None for r in rows[1:])
    card = client.get(f"/api/admin/users/{rows[0]['id']}", headers=admin).json()
    assert card["user"]["app_seen_at"] == rows[0]["app_seen_at"]


def test_admin_is_hidden_from_everyone_else(client, auth):
    stranger = auth("nobody@example.ru")
    for path in ("/api/admin/users", "/api/admin/payments", "/api/admin/settings",
                 "/api/admin/users/1"):
        assert client.get(path, headers=stranger).status_code == 404
        assert client.get(path).status_code == 401


def test_me_marks_admin(client, auth):
    admin = auth(settings.admins[0])
    assert client.get("/api/auth/me", headers=admin).json()["is_admin"] is True
    plain = auth("plain@example.ru")
    assert client.get("/api/auth/me", headers=plain).json()["is_admin"] is False


def test_admin_settings_contains_every_field_and_never_full_secrets(client, auth):
    admin = auth(settings.admins[0])
    response = client.get("/api/admin/settings", headers=admin)
    assert response.status_code == 200
    body = response.json()
    rows = {row["name"]: row for row in body["items"]}

    assert body["group"] == "backend"
    assert set(rows) == {name.upper() for name in settings._values}
    assert rows["APP_ENV"]["value"]
    assert rows["JWT_SECRET"]["sensitive"] is True
    assert rows["JWT_SECRET"]["value"] != settings.jwt_secret
    assert settings.jwt_secret not in response.text
    assert client.get("/api/admin/settings").status_code == 401


def test_admin_details_show_what_the_users_table_has_no_room_for(client, auth, db):
    """«Сведения»: подтверждена ли почта, как входит, что куплено и что ждёт — только админу."""
    paid = client.post("/api/payments/mock",
                       json={"tariff": "single", "email": "details@example.ru", "birth": "1990-05-05", "sex": "f"}).json()
    buyer = {"Authorization": f"Bearer {paid['token']}"}
    uid = client.get("/api/auth/me", headers=buyer).json()["user"]["id"]
    assert client.get(f"/api/admin/users/{uid}/details", headers=buyer).status_code == 404

    admin = auth(settings.admins[0])
    details = client.get(f"/api/admin/users/{uid}/details", headers=admin).json()
    assert details["account"]["email_verified_at"] is None
    assert details["account"]["has_password"] is True and details["account"]["google_linked_at"] is None
    assert details["account"]["checkout_pending_at"] is not None and details["account"]["checkout_pending"] is False
    assert details["content"]["readings"] == {"personal": 1, "pair": 0}
    assert details["money"]["paid"] == 1 and details["money"]["unpaid"] == 0 and details["money"]["refunded"] == 0
    assert details["money"]["first_paid_at"] == details["money"]["last_paid_at"] is not None
    assert details["money"]["discounted"] == {"personal": 1, "pair": 0}
    assert details["visits"] == {"clients": 0, "sites": [], "countries": [], "app_versions": []}
    assert client.get("/api/admin/users/999999/details", headers=admin).status_code == 404

    # three paid individual readings: the bought date and the three gifts of that order take the discount at the price after three
    three = {"email": "details@example.ru", "question": "",
             "persons": [{"birth": f"19{70 + i}-01-01", "sex": "f"} for i in range(3)],
             "readings": [{"kind": "personal", "who": [i]} for i in range(3)],
             "snapshots": {f"personal_{i}": {"matrix": {"day": 4}, "sections": []} for i in range(3)}}
    assert client.post("/api/individual-orders/mock", json=three, headers=buyer).status_code == 200
    late = client.get(f"/api/admin/users/{uid}/details", headers=admin).json()["money"]
    assert late["individual_paid"] == 3 and late["discounted"] == {"personal": 4, "pair": 0}

    # a reading the admin wrote for free is neither paid nor among the statuses of the paid ones
    db.add(IndividualReading(user_id=uid, product="personal", kind="personal", inputs="{}", automatic_reading="{}"))
    db.commit()
    free = client.get(f"/api/admin/users/{uid}/details", headers=admin).json()["money"]
    assert free["individual_paid"] == 3 and sum(free["individual_statuses"].values()) == 3


def test_admin_payments_come_in_pages_with_a_summary_of_all(client, auth, db, monkeypatch):
    from app.models import Payment
    for day in range(1, 13):
        client.post("/api/payments/mock", json={"tariff": "single", "email": f"page{day}@example.ru",
                                                "birth": f"1990-05-{day:02d}"})
    newest = db.query(Payment).order_by(Payment.id.desc()).first()
    newest.paid_at, newest.status = None, "NEW"
    db.commit()
    admin = auth(settings.admins[0])
    first = client.get("/api/admin/payments", headers=admin).json()
    assert len(first["items"]) == 10 and first["total"] == 12 and first["page_size"] == 10
    assert first["items"][0]["email"] == "page12@example.ru"
    paid = db.query(Payment).filter(Payment.paid_at.isnot(None)).all()
    assert first["paid_count"] == len(paid) == 11 and first["paid_amount"] == sum(p.amount for p in paid)
    second = client.get("/api/admin/payments?page=2&page_size=10", headers=admin).json()
    assert [p["email"] for p in second["items"]] == ["page2@example.ru", "page1@example.ru"]
    assert second["paid_count"] == 11
    assert {p["provider_kind"] for p in first["items"]} == {"mock"}


def test_payment_provider_kind_tells_test_keys_from_live(monkeypatch):
    from app import payments
    monkeypatch.setattr(settings, "tbank_terminal_key", "1234DEMO")
    assert [payments.kind(p) for p in ("mock", "tbank")] == ["mock", "tbank-test"]
    monkeypatch.setattr(settings, "tbank_terminal_key", "1234567")
    assert payments.kind("tbank") == "tbank"


@pytest.mark.skip(reason="Робокасса отключена 01.12.2026 (docs/robokassa.md)")
def test_robokassa_kind_tells_test_keys_from_live(monkeypatch):
    from app import payments
    monkeypatch.setattr(settings, "robokassa_test", True)
    assert payments.kind("robokassa") == "robokassa-test"
    monkeypatch.setattr(settings, "robokassa_test", False)
    assert payments.kind("robokassa") == "robokassa"


def test_admin_sweeps_come_in_pages(client, auth, db):
    from app.models import PaymentSweep, utcnow
    for _ in range(12):
        db.add(PaymentSweep(status="done", started_at=utcnow(), checked=0, changed=0, log="[]"))
    db.commit()
    admin = auth(settings.admins[0])
    first = client.get("/api/admin/sweeps", headers=admin).json()
    assert len(first["items"]) == 10 and first["total"] == 12
    second = client.get("/api/admin/sweeps?page=2&page_size=10", headers=admin).json()
    assert len(second["items"]) == 2 and second["items"][0]["id"] < first["items"][-1]["id"]
