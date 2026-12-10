"""Журнал пятисоток.

Раньше их не было видно нигде, кроме вывода контейнера: ни счётчика для тревоги, ни истории.
Персональных данных здесь нет намеренно — только метод, путь, причина и хвост трассировки; тела
запросов и адреса почты не записываются.
"""
from __future__ import annotations

import datetime as dt
import logging
import time
import traceback

from fastapi import Request
from fastapi.responses import JSONResponse
from sqlalchemy import delete, select

from . import signals
from .i18n import say
from .db import SessionLocal
from .models import ErrorLog, utcnow

log = logging.getLogger("errors")

TRACE_TAIL = 2000      # the tail holds the failing line of our code; the head is only the framework's middleware
SLOW = 5.0
KEEP_DAYS = 7
KEEP_ROWS = 500


def remember(method: str, path: str, status: int, message: str, trace: str | None) -> None:
    try:
        with SessionLocal() as db:
            db.add(ErrorLog(method=method[:8], path=path[:200], status=status,
                            message=(message or "")[:300],
                            trace=trace[-TRACE_TAIL:] if trace else None))
            _trim(db)
            db.commit()
    except Exception as exc:                       # noqa: BLE001 — журнал не имеет права ломать ответ
        log.warning("ошибка не записана: %s", exc)


def _trim(db) -> int:
    removed = db.execute(delete(ErrorLog).where(ErrorLog.at < utcnow() - dt.timedelta(days=KEEP_DAYS))).rowcount
    keep = db.scalars(select(ErrorLog.id).order_by(ErrorLog.id.desc()).limit(KEEP_ROWS)).all()
    if len(keep) == KEEP_ROWS:
        removed += db.execute(delete(ErrorLog).where(ErrorLog.id < min(keep))).rowcount
    return removed


def trim() -> int:
    # Without new errors the write path never trims, so old rows would stay in the admin forever.
    with SessionLocal() as db:
        removed = _trim(db)
        db.commit()
    return removed


async def watch(request: Request, call_next):
    """Ловим и необработанные исключения, и честно возвращённые 5xx."""
    method, path = request.method, request.url.path
    token = signals.track_request(method, path)
    started = time.monotonic()
    try:
        answer = await call_next(request)
    except Exception as exc:                       # noqa: BLE001 — записываем и отдаём 500
        earlier = signals.request_reasons(token)
        log.error("необработанная ошибка %s %s\n%s", method, path, signals.trace(exc))
        reason = signals.describe(exc)
        remember(method, path, 500, "; ".join([*earlier, reason]), signals.trace(exc))
        signals.report_unhandled(f"{method} {path}: {reason}")
        return JSONResponse({"detail": say("error.internal")}, status_code=500)
    reasons = signals.request_reasons(token)
    waited = time.monotonic() - started
    if reasons:
        remember(method, path, answer.status_code, "; ".join(reasons), None)
    elif answer.status_code >= 500:
        signals.failure(f"http.{answer.status_code}", f"{method} {path}: ответ без названной причины")
        remember(method, path, answer.status_code, "ответ сервера без причины", None)
    if waited >= SLOW:
        log.warning("медленный ответ %s %s %s: %.1f с", method, path, answer.status_code, waited)
    return answer
