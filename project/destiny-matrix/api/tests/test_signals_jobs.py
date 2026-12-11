from __future__ import annotations

import base64
import datetime as dt
import http.client
import json
import logging
import urllib.request

import pytest
from sqlalchemy import select

from app import account_deletion, account_operations, monitor, notifications, payments, push, signals, sweep
from app.config import settings
from app.models import ErrorLog, Notification, User, utcnow


def rows(db):
    signals.drain()
    db.expire_all()
    return db.scalars(select(ErrorLog).order_by(ErrorLog.id)).all()


def alerts(db, kind):
    signals.drain()
    db.expire_all()
    return [json.loads(n.data) for n in db.scalars(select(Notification).where(Notification.type == signals.TYPE))
            if json.loads(n.data)["kind"] == kind]


@pytest.fixture
def admin(auth):
    return auth(settings.admins[0])


@pytest.fixture
def bank(monkeypatch):
    monkeypatch.setattr(payments.tbank.settings, "tbank_terminal_key", "1234DEMO")
    monkeypatch.setattr(payments.tbank.settings, "tbank_password", "secret")
    monkeypatch.setattr(payments.PROVIDERS["mock"], "enabled", lambda: False)


class _Page:
    def __init__(self, body: bytes):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *_a):
        return False

    def read(self):
        return self.body


def test_a_bank_page_instead_of_json_is_a_bank_failure_not_a_quiet_400(client, bank, db, journal, admin, monkeypatch):
    monkeypatch.setattr(urllib.request, "urlopen", lambda *_a, **_k: _Page(b"<html>502 Bad Gateway</html>"))
    answer = client.post("/api/payments/start", json={"tariff": "single", "email": "buy@example.ru", "birth": "1990-01-01"})
    assert answer.status_code == 502 and "Expecting value" not in answer.text
    assert "tbank.start" in rows(db)[-1].message and "не JSON" in rows(db)[-1].message
    assert alerts(db, "tbank.start")


def test_an_unexpected_value_error_is_written_and_still_answers_400(client, db, journal):
    @client.app.get("/api/value-bug")
    def value_bug():
        raise ValueError("Payment site is not configured")

    assert client.get("/api/value-bug").status_code == 400
    assert "server.value_error" in rows(db)[-1].message and "Payment site is not configured" in rows(db)[-1].message


def test_a_date_mistake_stays_a_quiet_400(client, db, journal):
    from app.i18n import PHRASES

    @client.app.get("/api/date-mistake")
    def date_mistake():
        raise ValueError(PHRASES["matrix.future_birth"]["ru"])

    assert client.get("/api/date-mistake").status_code == 400
    assert rows(db) == []


def test_a_refused_google_notification_keeps_its_cause(client, db, journal, monkeypatch):
    monkeypatch.setattr(settings, "google_play_mock", False)
    monkeypatch.setattr(settings, "google_play_enabled", True)
    monkeypatch.setattr(settings, "google_play_credentials", "not-opened-in-test.json")
    monkeypatch.setattr(settings, "google_play_rtdn_audience", "https://arcana-sense.ru/api/mobile/billing/rtdn")
    monkeypatch.setattr(settings, "google_play_rtdn_email", "rtdn@project.iam.gserviceaccount.com")
    from google.auth.exceptions import TransportError
    from google.oauth2 import id_token
    monkeypatch.setattr(id_token, "verify_oauth2_token", lambda *_a, **_k: (_ for _ in ()).throw(TransportError("Read timed out")))
    data = {"packageName": settings.google_play_package, "voidedPurchaseNotification": {"purchaseToken": "t"}}
    payload = {"message": {"messageId": "m1", "data": base64.b64encode(json.dumps(data).encode()).decode()}}
    assert client.post("/api/mobile/billing/rtdn", json=payload, headers={"Authorization": "Bearer eyJhbGciOi.x.y"}).status_code == 401
    message = rows(db)[-1].message
    assert "google_play.rtdn" in message and "TransportError" in message


def test_a_failed_account_erase_names_the_reason_and_tells_the_admin(db, journal, admin):
    db.add(User(email="gone@example.ru", password_hash="x", deletion_requested_at=utcnow()))
    db.commit()
    original = account_deletion.purge
    account_deletion.purge = lambda _db, _uid: (_ for _ in ()).throw(RuntimeError("Account PDF cleanup did not finish"))
    try:
        assert account_deletion.sweep(db)["failed"] == 1
    finally:
        account_deletion.purge = original
    assert any("did not finish" in r.message for r in rows(db) if r.path == "account_deletion.purge")
    assert alerts(db, "account_deletion.purge")


@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_a_failed_subscription_check_tells_the_admin(db, journal, admin, monkeypatch):
    monkeypatch.setattr(notifications, "seconds_to_next_check", lambda: 0)
    monkeypatch.setattr(notifications, "check_expirations", lambda _db: (_ for _ in ()).throw(RuntimeError("boom")))
    naps = []

    def nap(_seconds):
        naps.append(1)
        if len(naps) > 1:
            raise SystemExit  # ends the loop's thread after one check

    monkeypatch.setattr(notifications.time, "sleep", nap)
    notifications.start().join(10)
    assert alerts(db, "notifications.expirations")


def test_a_dropped_push_connection_costs_only_that_phone(monkeypatch):
    def dropped(*_a, **_k):
        raise http.client.RemoteDisconnected("Remote end closed connection without response")
    monkeypatch.setattr(urllib.request, "urlopen", dropped)
    status, detail = push._post("https://push.example/send", "key", {"token": "t"})
    assert status == 0 and "RemoteDisconnected" in detail


def test_a_swallowed_confirmation_letter_is_written(client, db, journal, admin, monkeypatch):
    monkeypatch.setattr(account_operations, "request_email", lambda *_a, **_k: (_ for _ in ()).throw(RuntimeError("database is locked")))
    answer = client.post("/api/payments/mock", json={"tariff": "single", "email": "new@example.ru", "birth": "1990-01-01"})
    assert answer.status_code == 200
    assert any("mail.confirmation" in r.message or r.path == "mail.confirmation" for r in rows(db))
    assert alerts(db, "mail.confirmation")


def test_a_dead_database_reaches_the_log_and_hawk(client, db_engine, monkeypatch):
    seen = []
    monkeypatch.setattr(signals, "_hawk", lambda kind, text, waited: seen.append((kind, text)))
    from sqlalchemy import event
    db_engine.dispose()

    @event.listens_for(db_engine, "connect")
    def boom(*_a, **_kw):
        raise RuntimeError("БД недоступна")

    answer = client.get("/api/health")
    event.remove(db_engine, "connect", boom)
    assert answer.status_code == 503
    assert ("server.database", "RuntimeError: БД недоступна") in seen


def test_a_5xx_without_a_named_reason_goes_to_hawk(client, monkeypatch):
    from fastapi.responses import JSONResponse
    seen = []
    monkeypatch.setattr(signals, "_hawk", lambda kind, text, waited: seen.append(kind))

    @client.app.get("/api/quiet-down")
    def quiet_down():
        return JSONResponse({"detail": "down"}, status_code=503)

    assert client.get("/api/quiet-down").status_code == 503
    assert "http.503" in seen


def test_nginx_gateway_errors_are_minutes_it_could_not_reach_upstream_on_live_domains(tmp_path):
    now = dt.datetime.now(dt.timezone.utc)
    fmt = "%Y/%m/%d %H:%M:%S"
    def line(at, server, text="connect() failed (111: Connection refused) while connecting to upstream"):
        return f'{at.strftime(fmt)} [error] 1#1: *2 {text}, client: 1.2.3.4, server: {server}, request: "GET / HTTP/2.0"'
    lines = [line(now, "arcana-sense.ru"), line(now, "arcana-sense.com", "upstream timed out (110) while reading response header from upstream"),
             line(now - dt.timedelta(minutes=3), "arcana-sense.ru"), line(now, "test.arcana-sense.ru"),
             line(now - dt.timedelta(minutes=30), "arcana-sense.ru"),
             f'{now.strftime(fmt)} [warn] 1#1: *3 an upstream response is buffered, server: arcana-sense.ru']
    log = tmp_path / "error.log"
    log.write_text("first line cut\n" + "\n".join(lines) + "\n")
    # the api's own 503 never reaches this log; two refusals in one minute count once, three minutes ago adds a second
    assert monitor.gateway_errors(10, str(log)) == 2


def test_a_gateway_alarm_reaches_the_admin(db, journal, admin):
    assert monitor.alarms({"gateway_5xx_minutes_10min": 2, "http_5xx_10min": 0, "payments_stuck": 0, "print_failures_hour": 0}) == []
    raised = monitor.alarms({"gateway_5xx_minutes_10min": 3, "http_5xx_10min": 0, "payments_stuck": 0, "print_failures_hour": 0})
    assert raised == ["server.gateway"] and alerts(db, "server.gateway")


def test_the_cron_sweep_prints_its_time(capsys, monkeypatch):
    def run(report):
        report["google"] = {"enabled": True, "voided": 0, "checked": 1, "failed": 0}
    monkeypatch.setattr(sweep, "run", run)
    sweep.main()
    line = capsys.readouterr().out.strip()
    assert dt.datetime.strptime(line[:19], "%Y-%m-%d %H:%M:%S") and line.endswith("досверять нечего: незакрытых платежей нет")
    # the Google part runs every time: «nothing to check» is about the banks only
    assert "Google: возвратов 0, покупок проверено 1; досверять нечего" in line


def test_vk_id_down_tells_the_admin_with_the_wait(db, journal, admin, monkeypatch):
    import httpx
    from app import vk_id
    monkeypatch.setattr(httpx, "post", lambda *_a, **_k: (_ for _ in ()).throw(httpx.ConnectError("refused")))
    monkeypatch.setattr(vk_id.time, "sleep", lambda _s: None)
    with pytest.raises(Exception):
        vk_id._post("https://id.vk.com/oauth2/auth", {})
    [alert] = alerts(db, "vk_id")
    assert "ConnectError" in alert["reason"] and alert["waited"] is not None


def test_vk_json_error_tells_the_admin_too(db, journal, admin, monkeypatch):
    import httpx
    from app import vk_id

    class Answer:
        status_code = 200
        def json(self):
            return {"error": "temporarily_unavailable"}

    monkeypatch.setattr(httpx, "post", lambda *_a, **_k: Answer())
    with pytest.raises(Exception):
        vk_id._post("https://id.vk.com/oauth2/auth", {})
    [alert] = alerts(db, "vk_id")
    assert "temporarily_unavailable" in alert["reason"]


def test_a_left_checkout_raises_no_alarm_but_one_the_sweep_did_not_close_does(db, journal, admin, monkeypatch):
    monkeypatch.setattr(settings, "sweep_scheduled", True)
    calm = {"http_5xx_10min": 0, "payments_stuck": 1, "payments_unresolved": 0, "print_failures_hour": 0}
    assert monitor.alarms(calm) == []
    assert monitor.alarms({**calm, "payments_unresolved": 1}) == ["server.stuck_payments"]


def test_stuck_payments_ring_only_where_the_sweep_runs(db, journal, admin, monkeypatch):
    # the test contour has no cron: its old test payments stay open, and the alarm rang on every release
    monkeypatch.setattr(settings, "sweep_scheduled", False)
    assert monitor.alarms({"http_5xx_10min": 0, "payments_stuck": 66, "payments_unresolved": 66, "print_failures_hour": 0}) == []


def test_a_push_service_refusal_goes_to_hawk(monkeypatch):
    seen = []
    monkeypatch.setattr(signals, "_hawk", lambda kind, text, waited: seen.append((kind, text)))
    monkeypatch.setattr(push, "_post", lambda *_a: (500, "internal"))
    assert push.rustore("project", "key", "token", "t", "x", "link") != push.SENT
    assert ("push", "rustore: 500: internal") in seen


def test_a_refused_store_notice_tells_the_admin(client, db, journal, admin, monkeypatch):
    monkeypatch.setattr(settings, "google_play_mock", False)
    monkeypatch.setattr(settings, "google_play_enabled", True)
    monkeypatch.setattr(settings, "google_play_credentials", "not-opened-in-test.json")
    from app import store_billing
    from app.payments import google_play
    monkeypatch.setattr(google_play, "authenticate_push", lambda _a: None)
    monkeypatch.setattr(store_billing, "verify", lambda *_a, **_k: (_ for _ in ()).throw(
        store_billing.error(409, "Заказ покупки не найден.", "The purchase order was not found.")))
    data = {"packageName": settings.google_play_package, "oneTimeProductNotification": {"purchaseToken": "t", "sku": "single"}}
    payload = {"message": {"messageId": "m2", "data": base64.b64encode(json.dumps(data).encode()).decode()}}
    assert client.post("/api/mobile/billing/rtdn", json=payload, headers={"Authorization": "Bearer x"}).status_code == 409
    assert alerts(db, "google_play.rtdn")


def test_an_unreadable_bank_notice_is_heard(client, db, journal, admin):
    assert client.post("/api/payments/notify/tbank", content=b"<html>oops</html>",
                       headers={"Content-Type": "application/json"}).status_code == 422
    assert alerts(db, "payments.notification")


def test_a_full_disk_and_exhausted_memory_raise_alarms(db, journal, admin):
    calm = {"http_5xx_10min": 0, "payments_stuck": 0, "print_failures_hour": 0, "disk_percent": 56, "data_disk_percent": 56, "memory_percent": 60}
    assert monitor.alarms(calm) == []
    assert monitor.alarms({**calm, "data_disk_percent": 93, "memory_percent": 97}) == ["server.disk", "server.memory"]


def test_a_refused_google_key_is_named_so_not_unreachable(monkeypatch):
    from app.payments import google_play as google
    monkeypatch.setattr(settings, "google_play_enabled", True)
    monkeypatch.setattr(settings, "google_play_credentials", "not-opened-in-test.json")

    class Credential:
        valid = False
        def refresh(self, _request):
            from google.auth.exceptions import RefreshError
            raise RefreshError("invalid_grant: Invalid JWT Signature.")
    monkeypatch.setattr(google, "_credentials", lambda _s: Credential())
    with pytest.raises(google.PlayError) as caught:
        google.request("GET", "purchases/products/single/tokens/x")
    assert str(caught.value).startswith("Google Play key refused: RefreshError: invalid_grant")


def test_a_cron_letter_counts_the_failures_of_runs_before_it(db, journal, admin, monkeypatch):
    now = [9000.0]
    monkeypatch.setattr(signals, "_clock", lambda: now[0])
    signals.failure("google_play.reconcile", "HTTP 403", alert=True)
    signals.drain()
    for _ in range(12):
        signals.forget()
        now[0] += 300
        signals.failure("google_play.reconcile", "HTTP 403", alert=True)
        signals.drain()
    letters = alerts(db, "google_play.reconcile")
    assert sorted((a["first"], a["count"] >= 11) for a in letters) == [(False, True), (True, False)]


def test_an_answered_5xx_says_how_long_it_waited(client, db, journal):
    from app.http_errors import error

    @client.app.get("/api/slow-down")
    def slow_down():
        raise error(503, "Печать PDF занята.", "Busy.")

    assert client.get("/api/slow-down").status_code == 503
    assert "ждали" in rows(db)[-1].message


def test_a_crash_keeps_the_reasons_named_before_it_and_the_log_has_no_email(client, db, journal, caplog):
    @client.app.get("/api/crash-after")
    def crash_after():
        signals.failure("tbank.state", "банк не ответил")
        raise RuntimeError("UPDATE users SET email='buyer@example.ru' failed")

    with caplog.at_level(logging.ERROR, logger="errors"):
        assert client.get("/api/crash-after").status_code == 500
    message = rows(db)[-1].message
    assert "tbank.state: банк не ответил" in message and "buyer@example.ru" not in message
    assert not any("buyer@example.ru" in r.getMessage() for r in caplog.records)


def test_a_refused_rustore_key_tells_the_admin(db, journal, admin, monkeypatch):
    monkeypatch.setattr(push, "_post", lambda *_a: (401, "unauthorized"))
    push.rustore("project", "key", "token", "t", "x", "link")
    assert alerts(db, "push")


def test_the_sweep_asks_google_only_about_purchases_that_can_still_change(db, monkeypatch):
    from app.models import Purchase, StoreOrder, StorePurchase, User
    from app.payments import google_play as google
    from app import store_billing
    user = User(email="reconcile-buyer@example.ru", password_hash="x")
    db.add(user)
    db.flush()
    made = []
    for n, (sku, state, finalized) in enumerate([("single", "purchased", True), ("single", "pending", False),
                                                 ("month", "active", True), ("month", "expired", True),
                                                 ("pair", "refunded", False)]):
        purchase = Purchase(user_id=user.id, offer_id="single", offer_body="{}", amount=39000)
        db.add(purchase)
        db.flush()
        order = StoreOrder(id=f"order-{n}", user_id=user.id, purchase_id=purchase.id, product_id=sku,
                           account_id="a", provider="google_play")
        db.add(order)
        db.flush()
        db.add(StorePurchase(order_id=order.id, token=f"token-{n}", token_hash=f"hash-{n}", state=state, finalized=finalized))
        made.append(f"token-{n}")
    db.commit()
    asked = []
    monkeypatch.setattr(google, "enabled", lambda: True)
    monkeypatch.setattr(google, "voided_tokens", lambda: [])
    monkeypatch.setattr(store_billing, "verify", lambda _db, token, sku, *a, **k: asked.append(token))
    summary = store_billing.reconcile(db)
    # a confirmed one-time purchase changes only by a refund, which the voided list catches; a settled one never
    assert sorted(asked) == ["token-1", "token-2"]
    assert summary == {"enabled": True, "voided": 0, "checked": 2, "failed": 0}


def test_a_check_that_mends_within_half_an_hour_sends_no_letter(db, journal, admin, monkeypatch):
    clock = [1_000_000.0]
    monkeypatch.setattr(signals, "_clock", lambda: clock[0])
    for _ in range(5):
        assert signals.job_outcome("google_play.reconcile", "Google Play could not be reached") is False
        clock[0] += 5 * 60
    signals.job_outcome("google_play.reconcile", None)
    assert alerts(db, "google_play.reconcile") == []
    # the next outage counts its half hour from its own start
    signals.job_outcome("google_play.reconcile", "Google Play could not be reached")
    clock[0] += 29 * 60
    assert signals.job_outcome("google_play.reconcile", "Google Play could not be reached") is False


def test_nothing_left_to_ask_is_no_recovery_and_no_old_outage(db, journal, admin, monkeypatch):
    clock = [1_000_000.0]
    monkeypatch.setattr(signals, "_clock", lambda: clock[0])
    for _ in range(7):
        signals.job_outcome("tbank.state", "досверка платежа 5: банк не ответил")
        clock[0] += 5 * 60
    assert len(alerts(db, "tbank.state")) == 1
    # the payment left the sweep's window unanswered: the bank was not asked, so it did not «recover»
    signals.job_outcome("tbank.state", None, asked=False)
    assert not [a for a in alerts(db, "tbank.state") if a.get("recovered")]
    # a single blip a week later is a new outage, not a week-long one
    clock[0] += 7 * 24 * 3600
    assert signals.job_outcome("tbank.state", "досверка платежа 9: банк не ответил") is False


def test_test_store_purchases_are_reconciled_without_google(db, monkeypatch):
    from app.payments import google_play as google
    from app import store_billing
    from app.models import Purchase, StoreOrder, StorePurchase
    user = User(email="mock-buyer@example.ru", password_hash="x")
    db.add(user)
    db.flush()
    purchase = Purchase(user_id=user.id, offer_id="single", offer_body="{}", amount=39000)
    db.add(purchase)
    db.flush()
    db.add(StoreOrder(id="mock-order", user_id=user.id, purchase_id=purchase.id, product_id="single", account_id="a",
                      provider="mock"))
    db.add(StorePurchase(order_id="mock-order", token="mock-token", token_hash="mock-hash", state="pending", finalized=False))
    db.commit()
    asked = []
    monkeypatch.setattr(google, "enabled", lambda: False)
    monkeypatch.setattr(store_billing, "verify", lambda _db, token, sku, *a, **k: asked.append(token))
    assert store_billing.reconcile(db) == {"enabled": False, "voided": None, "checked": 1, "failed": 0}
    assert asked == ["mock-token"]


def test_failures_in_the_last_hour_count_the_last_hour(db, journal, admin, monkeypatch):
    import datetime as _dt
    import json as _json
    from app import errors
    from app.models import ErrorLog
    now = utcnow().timestamp()
    at = lambda seconds_ago: _dt.datetime.fromtimestamp(now - seconds_ago, _dt.timezone.utc)  # noqa: E731
    with errors.SessionLocal() as sandbox:
        # yesterday's letter, then a day of failures that are all older than the hour
        sandbox.add(Notification(type=signals.TYPE, event_key=f"vk_id:{int(now - 20 * 3600)}", created_at=at(20 * 3600),
                                 data=_json.dumps({"kind": "vk_id", "reason": "old", "count": 1, "first": True})))
        for hours in range(2, 20):
            sandbox.add(ErrorLog(method="JOB", path="vk_id", status=0, message="old", at=at(hours * 3600)))
        sandbox.commit()
    monkeypatch.setattr(signals, "_clock", lambda: now)
    signals.failure("vk_id", "token: VK ответил 502", alert=True)
    fresh = [a for a in alerts(db, "vk_id") if a["reason"] != "old"]
    assert len(fresh) == 1 and fresh[0]["count"] == 1 and fresh[0]["first"] is False


def test_the_recovery_letter_says_the_named_failure_is_over():
    import json as _json
    letter = lambda **extra: Notification(type=signals.TYPE, event_key="k", data=_json.dumps(  # noqa: E731
        {"kind": "google_play.reconcile", "reason": "x", "count": 1, "first": False, **extra}))
    assert notifications.render(letter(recovered=True), "ru")["title"] == "Сбой прошёл: «Сверка покупок магазина не прошла»"
    assert notifications.render(letter(), "ru")["title"] == "Сбой: Сверка покупок магазина не прошла"
