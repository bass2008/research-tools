"""Досверка платежей: спросить провайдера о тех, что остались без исхода.

Уведомление может не дойти — сеть, перезапуск, закрытая вкладка. Опрос закрывает эту дыру:
запускается по расписанию, берёт незакрытые платежи за последние сутки и применяет их исход тем
же кодом, что и уведомление.

    python -m app.sweep            один прогон; пустой список задачу не создаёт
"""
from __future__ import annotations

import datetime as dt
import json
import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import payments
from .db import SessionLocal
from .config import settings
from .models import Payment, PaymentSweep, as_utc, utcnow

# исход уже известен: спрашивать нечего
SETTLED = ("REFUNDED", "PARTIAL_REFUNDED", "REVERSED", "REJECTED", "CANCELED",
           "DEADLINE_EXPIRED", "ATTEMPTS_EXPIRED", "AUTH_FAIL")
WINDOW_HOURS = 24

# Наш собственный статус, не банковский: человек ушёл с формы и не вернулся. Спрашивать про такой
# платёж больше нечего, но право он не закрывает — если оплата всё же случится, уведомление банка
# обработается как обычно и доступ откроется.
ABANDONED = "ABANDONED"


def pending(db: Session, now: dt.datetime | None = None) -> list[Payment]:
    now = now or utcnow()
    since = now - dt.timedelta(hours=WINDOW_HOURS)
    rows = db.scalars(select(Payment).where(Payment.paid_at.is_(None),
                                            Payment.refunded_at.is_(None),
                                            Payment.created_at >= since)
                      .order_by(Payment.id)).all()
    out = []
    for row in rows:
        if row.status in SETTLED or row.status == ABANDONED:
            continue
        provider = payments.for_payment(row)
        if provider is None or not provider.enabled():
            continue
        out.append(row)
    return out


def _abandoned(payment: Payment, provider) -> bool:
    """Счёт открыт дольше порога и всё ещё не оплачен — человек до формы не вернулся."""
    if payment.paid_at is not None or not provider.reusable(payment.status):
        return False
    age = (utcnow() - as_utc(payment.created_at)).total_seconds()
    return age >= settings.payment_abandon_seconds


def _bank_outcome(asked: set[str], failed: dict[str, str]) -> None:
    # asked every 5 minutes: a bank that did not answer once is asked again, the admin hears of half an hour of silence
    from . import signals
    for name, provider in payments.PROVIDERS.items():
        if provider.enabled():
            signals.job_outcome(f"{name}.state", failed.get(name), asked=name in asked)


def run(db: Session | None = None, report: dict | None = None) -> PaymentSweep | None:
    own = db is None
    session = db or SessionLocal()
    try:
        from . import store_billing, account_deletion
        google = store_billing.reconcile(session)
        if report is not None:
            report["google"] = google
        account_deletion.sweep(session)
        waiting = pending(session)
        if not waiting:
            _bank_outcome(set(), {})
            return None

        job = PaymentSweep(status="running", started_at=utcnow())
        session.add(job)
        session.commit()
        session.refresh(job)

        from .routers.payments import apply as apply_update

        entries: list[dict] = []
        changed = 0
        failed: dict[str, str] = {}
        asked: set[str] = set()
        for payment in waiting:
            provider = payments.for_payment(payment)
            was = payment.status
            record = {"payment": payment.id, "external_id": payment.external_id,
                      "email": payment.user.email, "was": was, "provider_kind": payments.kind(payment.provider)}
            started = time.monotonic()
            asked.add(payment.provider)
            try:
                update = provider.state(payment.external_id)
                apply_update(session, payment, update)
                record["now"] = payment.status
                record["outcome"] = str(update.outcome)
                record["paid"] = payment.paid_at is not None
                if payment.status != was:
                    changed += 1
                elif _abandoned(payment, provider):
                    payment.status = ABANDONED
                    record["now"] = ABANDONED
                    record["abandoned"] = True
                    changed += 1
            except payments.PaymentError as exc:
                record["error"] = str(exc)[:200]
                # a paid order whose notice was lost opens only from here: a bank silent for half an hour is heard
                from . import signals
                failed[payment.provider] = f"досверка платежа {payment.id}: {exc}"
                signals.failure(f"{payment.provider}.state", failed[payment.provider], waited=time.monotonic() - started)
            entries.append(record)

        job.checked = len(entries)
        job.changed = changed
        job.log = json.dumps(entries, ensure_ascii=False)
        job.status = "done"
        job.finished_at = utcnow()
        session.commit()
        session.refresh(job)
        _bank_outcome(asked, failed)
        return job
    finally:
        if own:
            session.close()


def _google_line(google: dict) -> str:
    if not google.get("enabled"):
        return ""
    voided = "не узнали" if google["voided"] is None else google["voided"]
    errors = f", с ошибкой {google['failed']}" if google["failed"] else ""
    return f"Google: возвратов {voided}, покупок проверено {google['checked']}{errors}; "


def main() -> None:
    # the cron log had no time on its lines: when a failure happened could not be told
    from . import logs
    logs.setup()
    stamp = lambda: dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")  # noqa: E731
    report: dict = {}
    try:
        job = run(report=report)
    except Exception as exc:
        from . import signals
        signals.failure("sweep", f"досверка упала: {signals.describe(exc)}", alert=True, exc=exc)
        raise
    store = _google_line(report.get("google") or {})
    if job is None:
        print(f"{stamp()} {store}досверять нечего: незакрытых платежей нет")
        return
    print(f"{stamp()} {store}прогон {job.id}: проверено {job.checked}, изменилось {job.changed}, "
          f"{job.seconds()} c")
    for entry in job.entries():
        line = f"  платёж {entry['payment']} ({entry['email']}): {entry['was']}"
        line += f" → {entry['now']}" if "now" in entry else f" — ошибка: {entry.get('error')}"
        print(line)


if __name__ == "__main__":
    main()
