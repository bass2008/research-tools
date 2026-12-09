import json

import pytest
from sqlalchemy import select

from app import billing_alerts, notifications
from app.config import settings
from app.models import Notification, NotificationDelivery


@pytest.fixture(autouse=True)
def fresh():
    billing_alerts.forget()
    yield
    billing_alerts.forget()


def down(client, reason="server_off", country="NL"):
    return client.post("/api/mobile/billing/unavailable",
                       json={"store": "google", "reason": reason, "country": country, "app_version": "1.1.1"})


def letters(db):
    return db.scalars(select(Notification).where(Notification.type == billing_alerts.TYPE).order_by(Notification.id)).all()


def test_a_failed_google_payment_reaches_the_admin_at_once_then_at_most_hourly_with_a_count(client, db, auth, monkeypatch):
    auth(settings.admins[0])
    clock = [1_800_000_000.0]
    monkeypatch.setattr(billing_alerts, "_clock", lambda: clock[0])
    assert down(client).json() == {"ok": True, "emailed": True}
    first = letters(db)
    assert len(first) == 1 and json.loads(first[0].data)["first"] is True
    assert db.scalar(select(NotificationDelivery).where(NotificationDelivery.notification_id == first[0].id)) is not None
    clock[0] += 60
    assert down(client).json()["emailed"] is False
    assert down(client, country=None).json()["emailed"] is False
    assert len(letters(db)) == 1
    clock[0] += 3600
    assert down(client).json()["emailed"] is True
    later = json.loads(letters(db)[-1].data)
    assert (later["first"], later["count"]) == (False, 3)
    # another reason is another failure: told at once
    assert down(client, reason="no_products").json()["emailed"] is True
    assert len(letters(db)) == 3


def test_only_the_known_reasons_of_the_google_build_are_taken(client):
    assert down(client, reason="whatever").status_code == 422
    assert client.post("/api/mobile/billing/unavailable", json={"store": "rustore", "reason": "server_off"}).status_code == 422
    assert down(client, country="nl").status_code == 422


def test_the_letter_names_the_cause_and_says_t_bank_was_not_offered(db):
    note = Notification(type=billing_alerts.TYPE, event_key="x", data=json.dumps(
        {"store": "google", "reason": "server_off", "country": "NL", "app_version": "1.1.1", "count": 1, "first": True,
         "site_origin": "https://arcana-sense.com"}))
    ru = notifications.render(note, "ru", email=True)
    assert ru["title"] == "Оплата в приложении не работает"
    assert "на сервере выключен Google Play" in ru["text"] and "Т-Банк не предлагается" in ru["text"]
    assert "страна NL, приложение 1.1.1; первый сбой" in ru["text"]
    en = notifications.render(note, "en", email=True)
    assert "Google Play is off on the server" in en["text"]


def test_google_play_takes_its_key_as_json_from_the_environment(monkeypatch):
    from app.payments import google_play
    monkeypatch.setattr(settings, "google_play_enabled", True)
    monkeypatch.setattr(settings, "google_play_credentials", "")
    monkeypatch.setattr(settings, "google_play_service_account", "")
    assert google_play.enabled() is False
    monkeypatch.setattr(settings, "google_play_service_account", '{"type": "service_account"}')
    assert google_play.enabled() is True
