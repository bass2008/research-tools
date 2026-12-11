from __future__ import annotations

import json
import logging
import socket
import urllib.request

import pytest
import requests
from sqlalchemy import select

from app import logs, mail, monitor, notifications, payments, reports, signals, store_billing, sweep
from app.config import settings
from app.models import ErrorLog, Notification
from app.payments import google_play as google
from test_individual_pdf import printer, reading  # noqa: F401

TOKEN = "AO-J1Oz" + "x" * 60


def rows(db):
    signals.drain()
    db.expire_all()
    return db.scalars(select(ErrorLog).order_by(ErrorLog.id)).all()


def alerts(db, kind=None):
    signals.drain()
    db.expire_all()
    found = [json.loads(n.data) for n in db.scalars(select(Notification).where(Notification.type == signals.TYPE))]
    return [a for a in found if kind is None or a["kind"] == kind]


@pytest.fixture
def admin(auth):
    return auth(settings.admins[0])


def native(monkeypatch):
    monkeypatch.setattr(settings, "google_play_mock", False)
    monkeypatch.setattr(settings, "google_play_enabled", True)
    monkeypatch.setattr(settings, "google_play_credentials", "not-opened-in-test.json")


def checkout(client, headers):
    answer = client.post("/api/mobile/billing/orders", headers=headers,
                         json={"product_id": "single", "inputs": {"birth": "1987-06-14", "sex": "f"}})
    assert answer.status_code == 200, answer.text
    return answer.json()


def test_a_failed_google_check_after_payment_keeps_the_reason_and_tells_the_admin(client, auth, admin, db, journal, monkeypatch):
    native(monkeypatch)
    headers = auth()
    order = checkout(client, headers)

    def down(*_a):
        raise google.PlayError("Google Play returned HTTP 401 (GET purchases/products/single): UNAUTHENTICATED", 0.4)
    monkeypatch.setattr(google, "verify", down)
    answer = client.post("/api/mobile/billing/verify", headers=headers,
                         json={"product_id": "single", "purchase_token": TOKEN, "order_id": order["order_id"]})
    assert answer.status_code == 502
    row = rows(db)[-1]
    assert row.status == 502 and "google_play.verify" in row.message and "HTTP 401" in row.message
    assert "ждали 0.4 с" in row.message and TOKEN not in row.message
    [alert] = alerts(db, "google_play.verify")
    assert "HTTP 401" in alert["reason"] and alert["first"] is True


def test_restore_names_each_failed_purchase_instead_of_a_silent_counter(client, auth, admin, db, journal, monkeypatch):
    native(monkeypatch)
    headers = auth()

    def broken(*_a, **_k):
        raise google.PlayError("Google Play could not be reached (GET purchases/products/single): ConnectTimeout", 20.1)
    monkeypatch.setattr(store_billing, "verify", broken)
    answer = client.post("/api/mobile/billing/restore", headers=headers,
                         json={"purchases": [{"product_id": "single", "purchase_token": TOKEN}]})
    assert answer.status_code == 200 and answer.json()["failed"] == 1
    row = rows(db)[-1]
    assert row.status == 200 and "google_play.restore" in row.message and "ConnectTimeout" in row.message
    assert "ждали 20.1 с" in row.message
    assert alerts(db, "google_play.restore")


def test_restore_of_another_accounts_purchase_is_written_but_raises_no_alarm(client, auth, admin, db, journal, monkeypatch):
    native(monkeypatch)
    headers = auth()
    monkeypatch.setattr(store_billing, "verify", lambda *_a, **_k: (_ for _ in ()).throw(
        store_billing.error(409, "Покупка связана с другим заказом.", "The purchase belongs to another order.")))
    client.post("/api/mobile/billing/restore", headers=headers,
                json={"purchases": [{"product_id": "single", "purchase_token": TOKEN}]})
    assert "HTTP 409" in rows(db)[-1].message
    assert not alerts(db)


def test_reconciliation_failures_reach_the_log_and_the_admin(client, auth, admin, db, journal, monkeypatch):
    native(monkeypatch)
    headers = auth()
    order = checkout(client, headers)
    monkeypatch.setattr(google, "verify", lambda *_a: google.State("purchased", order["obfuscated_account_id"],
                                                                   order["obfuscated_profile_id"]))
    monkeypatch.setattr(google, "finalize", lambda *_a: None)
    assert client.post("/api/mobile/billing/verify", headers=headers,
                       json={"product_id": "single", "purchase_token": TOKEN, "order_id": order["order_id"]}).status_code == 200

    monkeypatch.setattr(google, "verify", lambda *_a: (_ for _ in ()).throw(google.PlayError("Google Play returned HTTP 403", 0.2)))
    monkeypatch.setattr(google, "voided_tokens", lambda: (_ for _ in ()).throw(google.PlayError("Google Play returned HTTP 403", 0.1)))
    clock = [1_000_000.0]
    monkeypatch.setattr(signals, "_clock", lambda: clock[0])
    sweep.run(db)
    jobs = [r for r in rows(db) if r.method == "JOB"]
    assert {r.path for r in jobs} == {"google_play.reconcile"}
    assert any("возвраты" in r.message for r in jobs) and any("HTTP 403" in r.message for r in jobs)
    # the sweep asks again in 5 minutes: a blip is logged, not mailed (11.12.2026: two letters about 10-second outages)
    assert not alerts(db, "google_play.reconcile")
    for _ in range(5):
        clock[0] += 5 * 60
        sweep.run(db)
    assert not alerts(db, "google_play.reconcile")
    clock[0] += 5 * 60
    sweep.run(db)
    letters = alerts(db, "google_play.reconcile")
    assert len(letters) == 1 and letters[0]["reason"].startswith("не проходит 30 мин: ")
    # not «first failure»: the letter counts the hour's failures of the check
    assert letters[0]["first"] is False and letters[0]["count"] >= 6
    monkeypatch.setattr(google, "voided_tokens", lambda: [])
    monkeypatch.setattr(google, "verify", lambda *_a: google.State("purchased", order["obfuscated_account_id"],
                                                                   order["obfuscated_profile_id"], finalized=True))
    clock[0] += 5 * 60
    sweep.run(db)
    letters = alerts(db, "google_play.reconcile")
    recovered = [a for a in letters if a.get("recovered")]
    assert len(letters) == 2 and [a["reason"] for a in recovered] == ["снова проходит, не проходила 35 мин"]


def test_an_unacknowledged_google_purchase_tells_the_admin(client, auth, admin, db, journal, monkeypatch):
    native(monkeypatch)
    headers = auth()
    order = checkout(client, headers)
    monkeypatch.setattr(google, "verify", lambda *_a: google.State("purchased", order["obfuscated_account_id"],
                                                                   order["obfuscated_profile_id"]))
    monkeypatch.setattr(google, "finalize", lambda *_a: (_ for _ in ()).throw(google.PlayError("Google Play returned HTTP 500", 1.0)))
    answer = client.post("/api/mobile/billing/verify", headers=headers,
                         json={"product_id": "single", "purchase_token": TOKEN, "order_id": order["order_id"]})
    assert answer.status_code == 200 and answer.json()["access"]
    assert alerts(db, "google_play.finalize")


def test_a_store_purchase_sends_the_admin_the_payment_letter_marked_test(client, auth, admin, db, monkeypatch):
    native(monkeypatch)
    headers = auth()
    order = checkout(client, headers)
    monkeypatch.setattr(google, "verify", lambda *_a: google.State(
        "purchased", order["obfuscated_account_id"], order["obfuscated_profile_id"], order_id="GPA.1", test=True))
    monkeypatch.setattr(google, "paid", lambda _oid: (300, "EUR", 50))
    monkeypatch.setattr(google, "finalize", lambda *_a: None)
    assert client.post("/api/mobile/billing/verify", headers=headers,
                       json={"product_id": "single", "purchase_token": TOKEN, "order_id": order["order_id"]}).json()["access"]
    note = db.scalar(select(Notification).where(Notification.type == notifications.ADMIN_TYPE))
    assert note is not None and json.loads(note.data)["test"] is True
    text = notifications.render(note, "ru", email=True)
    assert "тестовая" in text["title"] and "деньги не списаны" in text["text"]
    # the admin's table: the store's currency and the test mark; totals count no test and add no euros to roubles
    table = client.get("/api/admin/payments", headers=admin).json()
    [row] = [item for item in table["items"] if item["provider"] == "google_play"]
    assert (row["amount"], row["currency"], row["test"]) == (300, "EUR", True)
    assert table["test_count"] == 1 and table["paid_foreign"] == [] and table["paid_amount"] == 0
    buyer = [u for u in client.get("/api/admin/users", headers=admin).json()["items"] if u["id"] == row["user_id"]][0]
    assert (buyer["payments"], buyer["spent"]) == (0, 0)


def test_a_paid_store_purchase_counts_in_its_own_currency(client, auth, admin, db, monkeypatch):
    native(monkeypatch)
    headers = auth()
    order = checkout(client, headers)
    monkeypatch.setattr(google, "verify", lambda *_a: google.State(
        "purchased", order["obfuscated_account_id"], order["obfuscated_profile_id"], order_id="GPA.2"))
    monkeypatch.setattr(google, "paid", lambda _oid: (300, "EUR", 50))
    monkeypatch.setattr(google, "finalize", lambda *_a: None)
    client.post("/api/mobile/billing/verify", headers=headers,
                json={"product_id": "single", "purchase_token": TOKEN, "order_id": order["order_id"]})
    table = client.get("/api/admin/payments", headers=admin).json()
    assert table["paid_foreign"] == [{"currency": "EUR", "amount": 300}] and table["paid_amount"] == 0
    buyer = [u for u in client.get("/api/admin/users", headers=admin).json()["items"] if u["email"] == "user@example.ru"][0]
    assert (buyer["payments"], buyer["spent"]) == (1, 0)


def test_google_play_reads_a_test_purchase(monkeypatch):
    monkeypatch.setattr(google, "request", lambda *_a: {"purchaseState": 0, "purchaseType": 0, "consumptionState": 0})
    assert google.verify("single", TOKEN).test is True
    monkeypatch.setattr(google, "request", lambda *_a: {"purchaseState": 0, "consumptionState": 0})
    assert google.verify("single", TOKEN).test is False


def test_a_stalled_google_connection_names_the_place_and_the_wait_but_not_the_token(monkeypatch):
    native(monkeypatch)

    class Credential:
        valid, token = True, "bearer"

    class Session:
        def request(self, *_a, **_k):
            raise requests.ConnectTimeout("HTTPSConnectionPool: connect timeout")
    monkeypatch.setattr(google, "_credentials", lambda _source: Credential())
    monkeypatch.setattr(google, "_session", lambda: Session())
    with pytest.raises(google.PlayError) as caught:
        google.request("GET", f"purchases/products/single/tokens/{TOKEN}")
    assert "ConnectTimeout" in str(caught.value) and "purchases/products/single" in str(caught.value)
    assert TOKEN not in str(caught.value) and caught.value.waited is not None


def test_google_play_retries_only_connections_that_never_opened():
    retry = google._session().get_adapter("https://androidpublisher.googleapis.com").max_retries
    assert retry.connect == google.TRIES - 1 and retry.read == 0 and retry.status == 0


def test_a_bank_refusal_is_written_with_the_banks_words(client, journal, db, admin, monkeypatch):
    monkeypatch.setattr(payments.tbank.settings, "tbank_terminal_key", "1234DEMO")
    monkeypatch.setattr(payments.tbank.settings, "tbank_password", "secret")
    monkeypatch.setattr(payments.PROVIDERS["mock"], "enabled", lambda: False)
    monkeypatch.setattr(payments.PROVIDERS["tbank"], "call", lambda _m, _p: (_ for _ in ()).throw(payments.PaymentError(
        "Init: Неверные параметры. Сумма не совпадает с чеком (код 309)", key="pay.gateway_rejected", code="309")))
    answer = client.post("/api/payments/start", json={"tariff": "single", "email": "buy@example.ru", "birth": "1990-01-01"})
    assert answer.status_code == 502
    row = rows(db)[-1]
    assert "tbank.start" in row.message and "Сумма не совпадает" in row.message and "buy@example.ru" not in row.message
    assert alerts(db, "tbank.start")


def test_a_bank_timeout_is_written(client, journal, db, monkeypatch):
    monkeypatch.setattr(payments.tbank.settings, "tbank_terminal_key", "1234DEMO")
    monkeypatch.setattr(payments.tbank.settings, "tbank_password", "secret")
    monkeypatch.setattr(payments.PROVIDERS["mock"], "enabled", lambda: False)
    monkeypatch.setattr(urllib.request, "urlopen", lambda *_a, **_k: (_ for _ in ()).throw(socket.timeout("timed out")))
    assert client.post("/api/payments/start", json={"tariff": "single", "email": "buy@example.ru",
                                                    "birth": "1990-01-01"}).status_code == 502
    assert "tbank.start" in rows(db)[-1].message and "timed out" in rows(db)[-1].message
    assert "ждали" in rows(db)[-1].message


def test_individual_pdf_failure_keeps_the_reason(client, reading, printer, db, journal, admin, monkeypatch):  # noqa: F811
    row, owner = reading
    monkeypatch.setattr(reports, "render", lambda _url, a4=False: (_ for _ in ()).throw(
        RuntimeError("browser: 503 Service Unavailable")))
    assert client.post(f"/api/individual-readings/{row.id}/pdf", headers=owner).status_code == 502
    assert "individual.pdf" in rows(db)[-1].message and "503 Service Unavailable" in rows(db)[-1].message
    assert alerts(db, "individual.pdf")


def test_a_failed_letter_alerts_the_admin_bell_without_a_letter(client, db, journal, admin, monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "enabled", lambda: True)
    monkeypatch.setattr(mail.smtplib, "SMTP", lambda *_a, **_k: (_ for _ in ()).throw(RuntimeError("smtp down")))
    monkeypatch.setattr(notifications, "deliver_emails", lambda _db, ids: sent.extend(ids) or 0)
    client.post("/api/auth/register", json={"email": "broken@example.ru", "password": "1234"})
    [alert] = alerts(db, "mail")
    assert "smtp down" in alert["reason"] and "broken@example.ru" not in alert["reason"]
    assert sent == []


def test_the_admin_hears_once_an_hour_with_the_count(db, journal, admin, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(signals, "_clock", lambda: now[0])
    for _ in range(3):
        signals.failure("tbank.state", "banks are down", alert=True)
    now[0] += signals.EVERY + 1
    signals.failure("tbank.state", "banks are down", alert=True)
    found = alerts(db, "tbank.state")
    assert [(a["first"], a["count"]) for a in found] == [(True, 1), (False, 3)]


def test_hawk_receives_the_servers_failure_without_personal_data(monkeypatch):
    sent = []
    monkeypatch.setattr(settings, "errors_dsn", "https://abc123@k1.hawk.so/0")
    monkeypatch.setattr(urllib.request, "urlopen", lambda request, timeout: sent.append(request) or _Answer())
    signals.failure("mail", "«Сброс пароля»: SMTPRecipientsRefused: who@example.ru refused")
    signals.drain()
    [request] = sent
    assert request.full_url == "https://k1.hawk.so/api/0/envelope/"
    assert "sentry_key=abc123" in request.get_header("X-sentry-auth")
    event = json.loads(request.data.decode().split("\n")[2])
    assert event["tags"] == {"app": "arcana-api", "kind": "mail"}
    assert event["exception"]["values"][0]["value"].startswith("mail: «Сброс пароля»")
    assert "who@example.ru" not in request.data.decode()


class _Answer:
    def __enter__(self):
        return self

    def __exit__(self, *_a):
        return False

    def read(self):
        return b""


def test_an_answered_5xx_keeps_its_cause(client, db, journal):
    from app.http_errors import error

    @client.app.get("/api/answered-down")
    def answered_down():
        try:
            raise ConnectionError("upstream refused")
        except ConnectionError as exc:
            raise error(503, "Сервис недоступен.", "Service unavailable.") from exc

    assert client.get("/api/answered-down").status_code == 503
    message = rows(db)[-1].message
    assert "Сервис недоступен" in message and "ConnectionError: upstream refused" in message


def test_a_slow_answer_is_written_with_its_time(client, journal, monkeypatch, caplog):
    from app import errors
    monkeypatch.setattr(errors, "SLOW", 0.0)
    with caplog.at_level(logging.WARNING, logger="errors"):
        client.get("/api/health/ping")
    assert any("медленный ответ GET /api/health/ping 200" in r.getMessage() for r in caplog.records)


def test_monitor_alarms_reach_the_admin(db, journal, admin, monkeypatch):
    monkeypatch.setattr(settings, "sweep_scheduled", True)
    values = {"http_5xx_10min": 7, "payments_stuck": 1, "payments_unresolved": 1, "print_failures_hour": 2}
    assert monitor.alarms(values) == ["server.errors", "server.stuck_payments", "server.print_failures"]
    assert {a["kind"] for a in alerts(db)} == {"server.errors", "server.stuck_payments", "server.print_failures"}
    assert monitor.alarms({"http_5xx_10min": 1, "payments_stuck": 1, "payments_unresolved": 0, "print_failures_hour": 0}) == []


def test_our_info_lines_print_with_time_level_and_name(capsys):
    root = logging.getLogger()
    before = list(root.handlers)
    root.handlers[:] = [h for h in before if not getattr(h, "arcana", False)]
    try:
        logs.setup()
        logging.getLogger("arcana.notifications").info("проверка окончаний подписок: %s", {"sent": 2})
        out = capsys.readouterr().out
    finally:
        root.handlers[:] = before
    assert "INFO arcana.notifications: проверка окончаний подписок" in out


def test_a_cron_run_waits_for_its_alert_before_it_exits(tmp_path):
    import subprocess
    import sys
    done = tmp_path / "alert.txt"
    script = (
        "import time\n"
        "from app import errors, signals\n"
        "errors.remember = lambda *a: None\n"
        f"signals._send_alert = lambda *a: (time.sleep(0.5), open({str(done)!r}, 'w').write(a[0]))\n"
        "signals.failure('google_play.reconcile', 'Google Play returned HTTP 403', alert=True)\n"
    )
    from pathlib import Path
    # the gate runs `pytest api` from the project root: the child needs the api directory to import app
    subprocess.run([sys.executable, "-c", script], check=True, timeout=60, cwd=Path(__file__).resolve().parents[1],
                   env={**__import__("os").environ, "ERRORS_DSN": ""})
    assert done.read_text() == "google_play.reconcile"


def test_each_cron_run_is_a_new_process_but_the_admin_still_hears_once_an_hour(db, journal, admin, monkeypatch):
    now = [5000.0]
    monkeypatch.setattr(signals, "_clock", lambda: now[0])
    signals.failure("google_play.reconcile", "Google Play returned HTTP 403", alert=True)
    signals.drain()
    signals.forget()
    now[0] += 300
    signals.failure("google_play.reconcile", "Google Play returned HTTP 403", alert=True)
    assert len(alerts(db, "google_play.reconcile")) == 1
    signals.forget()
    now[0] += signals.EVERY
    signals.failure("google_play.reconcile", "Google Play returned HTTP 403", alert=True)
    assert len(alerts(db, "google_play.reconcile")) == 2
