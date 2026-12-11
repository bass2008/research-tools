from __future__ import annotations

import atexit
import datetime as dt
import json
import logging
import re
import threading
import time
import urllib.parse
import urllib.request
import uuid
from contextvars import ContextVar, copy_context

from .config import settings

log = logging.getLogger("arcana.signals")

TYPE = "admin_service_failure"
EVERY = 3600
HAWK_REPEAT = 60
JOB_PATIENCE = 30 * 60

# what the admin reads in the letter: the kind names the place, the reason says what happened
KINDS = {
    "google_play.verify": ("Google Play did not confirm a purchase", "Google Play не подтвердил покупку"),
    "google_play.restore": ("Purchases could not be checked with Google Play", "Покупки не удалось проверить в Google Play"),
    "google_play.reconcile": ("Store purchases reconciliation failed", "Сверка покупок магазина не прошла"),
    "google_play.finalize": ("Google Play purchase was not acknowledged", "Покупка Google Play не подтверждена в Google"),
    "google_play.amount": ("Google Play did not report the paid amount", "Google Play не сообщил сумму оплаты"),
    "google_play.cancel": ("Google Play renewal was not turned off", "Автопродление Google Play не отключилось"),
    "app_store.verify": ("App Store did not confirm a purchase", "App Store не подтвердил покупку"),
    "tbank.start": ("The bank did not open a payment", "Банк не открыл оплату"),
    "tbank.state": ("The bank did not report a payment status", "Банк не сообщил статус оплаты"),
    "robokassa.start": ("Robokassa did not open a payment", "Робокасса не открыла оплату"),
    "robokassa.state": ("Robokassa did not report a payment status", "Робокасса не сообщила статус оплаты"),
    "google_sign_in.certs": ("Google sign-in keys are unavailable", "Ключи входа Google недоступны"),
    "mail": ("Email is not sent", "Письмо не ушло"),
    "individual.pdf": ("Individual reading PDF was not printed", "PDF индивидуального разбора не напечатан"),
    "server.errors": ("Server errors", "Ошибки сервера"),
    "server.stuck_payments": ("Payments stuck without an answer", "Платежи зависли без ответа"),
    "server.print_failures": ("Report printing fails", "Печать отчётов падает"),
    "server.gateway": ("nginx answers 502–504: the api or web is down", "nginx отвечает 502–504: api или web не отвечают"),
    "server.database": ("The database does not answer", "База данных не отвечает"),
    "vk_id": ("VK ID does not answer", "VK ID не отвечает"),
    "google_sign_in.verify": ("Google sign-in tokens are refused", "Токены входа Google отклоняются"),
    "account_deletion.purge": ("Account data was not erased", "Данные аккаунта не стёрлись"),
    "notifications.expirations": ("Subscription end check failed", "Проверка окончаний подписок упала"),
    "notifications.email": ("A notification letter failed before the mailer", "Письмо-уведомление упало до отправки"),
    "mail.confirmation": ("The email confirmation letter failed", "Письмо «подтвердите почту» упало"),
    "app_store.notification": ("An App Store notification was refused", "Уведомление App Store отклонено"),
    "google_play.rtdn": ("A Google Play notification was refused", "Уведомление Google Play отклонено"),
    "payments.notification": ("A bank notification is unreadable", "Уведомление банка не разобрано"),
    "push": ("Push is not delivered", "Push не доставлен"),
    "sweep": ("The payment sweep crashed", "Досверка платежей упала"),
    "server.disk": ("The disk is nearly full", "Диск почти заполнен"),
    "server.memory": ("Memory is nearly exhausted", "Память почти кончилась"),
    "app_updates.storage": ("App update files are unavailable", "Файлы обновлений приложения недоступны"),
    "reports.storage": ("Report storage does not answer", "Хранилище отчётов не отвечает"),
    "store.billing_unavailable.server_off": ("In-app payments are down", "Оплата в приложении не работает"),
    "store.billing_unavailable.billing_error": ("In-app payments are down", "Оплата в приложении не работает"),
    "store.billing_unavailable.no_country": ("In-app payments are down", "Оплата в приложении не работает"),
    "store.billing_unavailable.no_products": ("In-app payments are down", "Оплата в приложении не работает"),
}

# why the Google build could not sell (mobile/src/state/Billing.tsx «broken»)
BILLING_REASONS = {
    "server_off": ("Google Play is off on the server", "на сервере выключен Google Play"),
    "billing_error": ("Google Play on the phone did not answer", "Google Play на телефоне не ответил"),
    "no_country": ("Google Play did not name the country", "Google Play не назвал страну"),
    "no_products": ("Google Play returned no products", "Google Play не отдал товары"),
}

_EMAIL = re.compile(r"[^\s@\"'<>()]+@[^\s@\"'<>()]+\.\w{2,}")
_TOKEN = re.compile(r"\b(?:eyJ[\w.-]+|[A-Za-z0-9_-]{32,})\b")
_URL = re.compile(r"https?://[^\s)]+")

_request: ContextVar[dict | None] = ContextVar("signals_request", default=None)
_lock = threading.Lock()
_alerts: dict[str, dict] = {}
_hawk_sent: dict[str, float] = {}
_threads: list[threading.Thread] = []
_clock = time.time


def _spawn(target, *args) -> None:
    # off the request: the alert waits for the request's write lock in SQLite and for the mailer
    # the copy carries the request's site and locale: the letter needs them, a bare thread has neither
    thread = threading.Thread(target=copy_context().run, args=(target, *args), daemon=True)
    with _lock:
        _threads[:] = [t for t in _threads if t.is_alive()] + [thread]
    thread.start()


def drain(timeout: float = 15.0) -> None:
    with _lock:
        pending = list(_threads)
    for thread in pending:
        thread.join(timeout)


# cron jobs (python -m app.sweep) end right after a failure: their alert threads must get out first
atexit.register(drain)


def scrub(text: object) -> str:
    value = _URL.sub(lambda m: m.group(0).split("?", 1)[0], str(text))
    return _TOKEN.sub("[token]", _EMAIL.sub("[email]", value)).replace("\n", " ")[:300]


def trace(exc: BaseException) -> str:
    # a traceback carries SQL parameters and messages verbatim: emails and tokens go before it reaches the log
    import traceback
    text = "".join(traceback.format_exception(exc))
    return _TOKEN.sub("[token]", _EMAIL.sub("[email]", text))


def describe(exc: BaseException) -> str:
    text = scrub(exc)
    return f"{type(exc).__name__}: {text}" if text else type(exc).__name__


def track_request(method: str, path: str) -> object:
    return _request.set({"method": method, "path": path, "reasons": [], "started": time.monotonic()})


def request_reasons(token: object) -> list[str]:
    holder = _request.get()
    _request.reset(token)
    return holder["reasons"] if holder else []


def failure(kind: str, reason: str, *, waited: float | None = None, alert: bool = False,
            exc: BaseException | None = None) -> bool:
    text = scrub(reason)
    timing = f" (ждали {waited:.1f} с)" if waited is not None else ""
    log.warning("%s: %s%s%s", kind, text, timing, f"\n{trace(exc)}" if exc is not None else "")
    holder = _request.get()
    if holder is not None:
        holder["reasons"].append(f"{kind}: {text}{timing}")
    else:
        from . import errors
        errors.remember("JOB", kind, 0, f"{text}{timing}", None)
    _hawk(kind, text, waited)
    return _alert(kind, text, waited) if alert else False


def job_outcome(kind: str, failed: str | None, *, asked: bool = True) -> bool:
    # a check the sweep repeats every 5 minutes mends itself after a network blip: the admin hears of it once it has
    # failed for JOB_PATIENCE, and once more when it passes again. Each failure is already logged (failure, no alert).
    # asked=False: there was nothing to ask (no open payment left), so no recovery either: the state is just dropped,
    # or a blip a week later would read as a week-long outage
    try:
        since, alerted = _job_mark(kind, failed is not None)
    except Exception as exc:                       # noqa: BLE001 — quiet: the failures themselves are logged and in Hawk
        log.warning("состояние проверки %s не записано: %s", kind, describe(exc))
        return False
    if failed is None:
        if alerted and asked:
            _spawn(_send_alert, kind, f"снова проходит, не проходила {int((_clock() - since) // 60)} мин", None, 0, False,
                   int(_clock()), True)
        return False
    if _clock() - since < JOB_PATIENCE:
        return False
    return _alert(kind, f"не проходит {int((_clock() - since) // 60)} мин: {scrub(failed)}", None)


def _job_mark(kind: str, failed: bool) -> tuple[float, bool]:
    from . import errors
    from .models import JobHealth, as_utc
    now = _clock()
    with errors.SessionLocal() as db:
        row = db.get(JobHealth, kind)
        if not failed:
            if row is None:
                return now, False
            since, alerted = as_utc(row.failing_since).timestamp(), row.alerted
            db.delete(row)
            db.commit()
            return since, alerted
        if row is None:
            row = JobHealth(kind=kind, failing_since=dt.datetime.fromtimestamp(now, dt.timezone.utc), alerted=False)
            db.add(row)
        since = as_utc(row.failing_since).timestamp()
        if now - since >= JOB_PATIENCE:
            row.alerted = True
        db.commit()
        return since, row.alerted


def report_unhandled(text: str) -> None:
    _hawk("server.unhandled", scrub(text), None)


def answered(status: int, detail: object, cause: BaseException | None) -> None:
    # a 5xx the code chose to answer: when nothing named the reason before, the answer and its cause do
    holder = _request.get()
    if status < 500 or holder is None or holder["reasons"]:
        return
    reason = scrub(detail if isinstance(detail, str) else "ответ сервера")
    if cause is not None:
        reason += f" ← {describe(cause)}"
    failure(f"http.{status}", f"{holder['method']} {holder['path']}: {reason}", waited=time.monotonic() - holder["started"])


def _hawk(kind: str, text: str, waited: float | None) -> None:
    dsn = urllib.parse.urlsplit(settings.errors_dsn) if settings.errors_dsn else None
    if not dsn or not dsn.username or not dsn.hostname:
        return
    now = _clock()
    key = f"{kind}:{text}"
    with _lock:
        if now - _hawk_sent.get(key, 0) < HAWK_REPEAT:
            return
        _hawk_sent[key] = now
    event_id = uuid.uuid4().hex
    event = {"event_id": event_id, "timestamp": now, "platform": "python", "level": "error",
             "release": settings.build_commit, "environment": settings.errors_environment,
             "tags": {"app": "arcana-api", "kind": kind},
             "extra": {"waited": round(waited, 1)} if waited is not None else {},
             "exception": {"values": [{"type": "ArcanaServerFailure", "value": f"{kind}: {text}"}]}}
    project = dsn.path.strip("/") or "0"
    url = f"{dsn.scheme}://{dsn.hostname}{f':{dsn.port}' if dsn.port else ''}/api/{project}/envelope/"
    header = {"event_id": event_id, "sent_at": dt.datetime.now(dt.timezone.utc).isoformat(), "dsn": settings.errors_dsn}
    body = "\n".join(json.dumps(part) for part in (header, {"type": "event"}, event)).encode()
    request = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": f"Sentry sentry_version=7, sentry_key={dsn.username}, sentry_client=arcana-api/1.0"})
    _spawn(_post, request)


def _post(request: urllib.request.Request) -> None:
    try:
        with urllib.request.urlopen(request, timeout=10) as answer:
            answer.read()
    except Exception as exc:                       # noqa: BLE001 — a lost report must not touch the request
        log.warning("Hawk не принял событие: %s", describe(exc))


def _alert(kind: str, text: str, waited: float | None) -> bool:
    now = _clock()
    with _lock:
        row = _alerts.setdefault(kind, {"sent": None, "count": 0})
        row["count"] += 1
        if row["sent"] is not None and now - row["sent"] < EVERY:
            return False
        count, first = row["count"], row["sent"] is None
        row["sent"], row["count"] = now, 0
    _spawn(_send_alert, kind, text, waited, count, first, int(now))
    return True


def _send_alert(kind: str, text: str, waited: float | None, count: int, first: bool, stamp: int,
                recovered: bool = False) -> None:
    from . import errors, notifications
    try:
        try:
            where = notifications.context()
        except Exception:                          # noqa: BLE001 — quiet: a background job has no site of its own
            where = {"locale": "ru"}
        with errors.SessionLocal() as db:
            if not recovered:
                if _alerted_lately(db, kind, stamp):
                    return
                # each cron run is a new process: the failures of the last hour are counted in the error log, so the
                # letter after half an hour of a failing check says six, not «first failure»
                previous = _last_alert(db, kind)
                hour_ago = dt.datetime.fromtimestamp(stamp - EVERY, dt.timezone.utc)
                recent = _failures_since(db, kind, hour_ago if previous is None else max(_as_utc(previous), hour_ago))
                first, count = first and previous is None and recent <= 1, max(count, recent)
            data = {"kind": kind, "reason": text, "waited": round(waited, 1) if waited is not None else None,
                    "count": count, "first": first, "recovered": recovered, **where}
            # the recovery letter has its own key: the hour between failure letters must not swallow it
            key = f"{kind}.recovered:{stamp}" if recovered else f"{kind}:{stamp}"
            ids = notifications.emit(db, TYPE, key, data, notifications.admin_ids(db))
            db.commit()
            # a broken mailer cannot report itself by mail: the admin bell and Hawk carry it
            if kind != "mail":
                notifications.deliver_emails(db, ids)
    except Exception as exc:                       # noqa: BLE001
        log.error("тревога админу не записана (%s): %s", kind, describe(exc))


def _as_utc(value: dt.datetime) -> dt.datetime:
    return value.replace(tzinfo=dt.timezone.utc) if value.tzinfo is None else value


def _last_alert(db, kind: str):
    from sqlalchemy import select
    from .models import Notification
    rows = db.execute(select(Notification.event_key, Notification.created_at).where(
        Notification.type == TYPE, Notification.event_key.like(f"{kind}:%")).order_by(Notification.id.desc()).limit(5)).all()
    return next((at for key, at in rows if key.rpartition(":")[0] == kind), None)


def _failures_since(db, kind: str, since) -> int:
    from sqlalchemy import func, or_, select
    from .models import ErrorLog
    return db.scalar(select(func.count(ErrorLog.id)).where(ErrorLog.at >= since, or_(
        (ErrorLog.method == "JOB") & (ErrorLog.path == kind), ErrorLog.message.like(f"%{kind}: %")))) or 0


def _alerted_lately(db, kind: str, stamp: int) -> bool:
    # each cron run is a new process with an empty memory: the hour between letters is kept in the database
    from sqlalchemy import select
    from .models import Notification
    keys = db.scalars(select(Notification.event_key).where(Notification.type == TYPE, Notification.event_key.like(f"{kind}:%"))
                      .order_by(Notification.id.desc()).limit(5)).all()
    for key in keys:
        name, _, sent = key.rpartition(":")
        if name == kind and sent.isdigit() and 0 <= stamp - int(sent) < EVERY:
            return True
    return False


def label(kind: str, en: bool) -> str:
    pair = KINDS.get(kind)
    return pair[0 if en else 1] if pair else kind


def forget() -> None:
    with _lock:
        _alerts.clear()
        _hawk_sent.clear()
