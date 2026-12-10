import json

import pytest
from sqlalchemy import select

from app import notifications, signals
from app.config import settings
from app.models import Notification, NotificationDelivery


def down(client, reason="server_off", country="NL"):
    return client.post("/api/mobile/billing/unavailable",
                       json={"store": "google", "reason": reason, "country": country, "app_version": "1.1.1"})


def letters(db):
    signals.drain()
    db.expire_all()
    return [n for n in db.scalars(select(Notification).where(Notification.type == signals.TYPE).order_by(Notification.id))
            if json.loads(n.data)["kind"].startswith("store.billing_unavailable.")]


def test_a_failed_google_payment_reaches_the_admin_at_once_then_at_most_hourly_with_a_count(client, db, journal, auth, monkeypatch):
    auth(settings.admins[0])
    clock = [1_800_000_000.0]
    monkeypatch.setattr(signals, "_clock", lambda: clock[0])
    assert down(client).json() == {"ok": True, "emailed": True}
    first = letters(db)
    assert len(first) == 1 and json.loads(first[0].data)["first"] is True
    assert db.scalar(select(NotificationDelivery).where(NotificationDelivery.notification_id == first[0].id)) is not None
    assert "на сервере выключен Google Play" in json.loads(first[0].data)["reason"]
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


def test_the_letter_names_the_cause_and_says_t_bank_was_not_offered(client, db, journal, auth):
    auth(settings.admins[0])
    down(client)
    [note] = letters(db)
    ru = notifications.render(note, "ru", email=True)
    assert ru["title"] == "Сбой: Оплата в приложении не работает"
    assert "на сервере выключен Google Play" in ru["text"] and "Т-Банк не предлагается" in ru["text"]
    assert "Страна NL, приложение 1.1.1" in ru["text"] and "первый сбой" in ru["text"]


def test_the_letters_of_the_old_type_still_read(db):
    note = Notification(type="admin_store_billing_unavailable", event_key="x", data=json.dumps(
        {"store": "google", "reason": "server_off", "country": "NL", "app_version": "1.1.1", "count": 1, "first": True,
         "site_origin": "https://arcana-sense.com"}))
    assert "на сервере выключен Google Play" in notifications.render(note, "ru", email=True)["text"]
    assert "Google Play is off on the server" in notifications.render(note, "en", email=True)["text"]


def test_google_play_takes_its_key_as_json_from_the_environment(monkeypatch):
    from app.payments import google_play
    monkeypatch.setattr(settings, "google_play_enabled", True)
    monkeypatch.setattr(settings, "google_play_credentials", "")
    monkeypatch.setattr(settings, "google_play_service_account", "")
    assert google_play.enabled() is False
    monkeypatch.setattr(settings, "google_play_service_account", '{"type": "service_account"}')
    assert google_play.enabled() is True
