"""Запись в журнал безопасности. Отдельная сессия, чтобы отметка ставилась и на отказе
(неуспешный вход коммита не делает) и не роняла ответ при сбое записи."""
from __future__ import annotations

import ipaddress
import logging
from contextvars import ContextVar

from fastapi import Request

from .client import client_kind
from .db import SessionLocal
from .models import SecurityAudit

log = logging.getLogger("audit")

# Where the attempt came from: the BFF marks the mobile app's requests, everything else is the site.
client: ContextVar[str] = ContextVar("audit_client", default="site")
# The request's address, for events written deep inside an operation that never sees the request.
address: ContextVar[str | None] = ContextVar("audit_address", default=None)


def client_of(request: Request) -> str:
    # the log keeps its stored names: `mobile` for the app
    return "mobile" if client_kind(request) == "app" else "site"


def client_ip(request: Request) -> str | None:
    # FastAPI снаружи недоступен: X-Real-IP сюда может поставить только наш BFF, а ему значение
    # перед этим задаёт nginx через $remote_addr. X-Forwarded-For не читаем намеренно — его
    # первый элемент может прислать сам клиент.
    real = request.headers.get("x-real-ip")
    if real:
        try:
            return str(ipaddress.ip_address(real.strip()))
        except ValueError:
            pass
    return request.client.host if request.client else None


def signup_pending(email: str, hours: int) -> bool:
    """A registration waiting for its email link: the account does not exist yet, the journal knows."""
    import datetime as dt
    from sqlalchemy import select
    from .models import utcnow
    try:
        with SessionLocal() as db:
            return db.scalar(select(SecurityAudit.id).where(
                SecurityAudit.action.in_(("register", "google_register")), SecurityAudit.outcome == "pending",
                SecurityAudit.email == email,
                SecurityAudit.at >= utcnow() - dt.timedelta(hours=hours)).limit(1)) is not None
    except Exception as exc:                       # noqa: BLE001
        log.warning("аудит не прочитан: %s", exc)
        return False


def record(action: str, outcome: str, email: str | None = None, ip: str | None = None) -> None:
    try:
        with SessionLocal() as db:
            db.add(SecurityAudit(action=action, outcome=outcome,
                                 email=email[:320] if email else None, ip=ip or address.get(), source=client.get()))
            db.commit()
    except Exception as exc:                       # noqa: BLE001 — журнал не имеет права ломать ответ
        log.warning("аудит не записан: %s", exc)
