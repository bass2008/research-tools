from __future__ import annotations

import datetime as dt
import threading
import time
from dataclasses import dataclass

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from . import app_updates
from .db import SessionLocal
from .models import AppVisit, User, as_utc

# Launches of the app (POST /mobile/visit) and their time on screen (sent each minute) live in memory and reach
# app_visits in the site visits' batch (api/app/visit_batch.py, Decision 3). The app keeps the id it was given, so
# ids are handed out here, after the table's largest one: the api is one process.
IDLE = 600


@dataclass
class _Launch:
    seen: float
    user_id: int | None
    install_id: str | None
    device_id: str | None
    app_version: str
    appmetrica_id: str | None
    country: str | None
    locale: str | None
    source: str
    duration: int = 0
    # the duration in the table; None while the row is not there yet
    written: int | None = None
    touched: float = 0.0


_lock = threading.Lock()
# the half-hourly batch and the one on stopping never write the same rows twice
_flushing = threading.Lock()
_launches: dict[int, _Launch] = {}
# signed in on an install: its launches without an account before this one become the account's, in this order
_claims: list[tuple[str, int, int]] = []
_binds: dict[str, str] = {}
_last_id = 0


def _clock() -> float:
    return time.time()


def _dirty(launch: _Launch) -> bool:
    return launch.written is None or launch.duration > launch.written


def launch(db: Session, *, user_id: int | None, install_id: str | None, device_id: str | None, app_version: str,
           appmetrica_id: str | None, country: str | None, locale: str | None, source: str,
           now: float | None = None) -> int:
    global _last_id
    stamp = _clock() if now is None else now
    top = int(db.scalar(select(func.max(AppVisit.id))) or 0)
    with _lock:
        _last_id = max(_last_id, top) + 1
        if user_id is not None and install_id:
            _claims.append((install_id, user_id, _last_id))
            for other in _launches.values():
                if other.install_id == install_id and other.user_id is None:
                    other.user_id = user_id
        if install_id and device_id:
            _binds[install_id] = device_id
            for other in _launches.values():
                if other.install_id == install_id and other.device_id is None:
                    other.device_id = device_id
        _launches[_last_id] = _Launch(stamp, user_id, install_id, device_id, app_version, appmetrica_id, country,
                                      locale, source, touched=stamp)
        return _last_id


def _stored(db: Session, visit_id: int) -> _Launch | None:
    # a launch of an earlier batch let go from memory, or of the api before its restart
    row = db.get(AppVisit, visit_id)
    if row is None:
        return None
    duration = row.duration_seconds or 0
    return _Launch(as_utc(row.seen_at).timestamp(), row.user_id, row.install_id, row.device_id, row.app_version,
                   row.appmetrica_id, row.country, row.locale, row.source, duration, duration)


def time_on_screen(db: Session, visit_id: int, seconds: int, *, install_id: str | None, user_id: int | None,
                   now: float | None = None) -> int | None:
    """The launch's time so far, the larger count winning; None when it is not this install's or this account's."""
    stamp = _clock() if now is None else now
    with _lock:
        known = visit_id in _launches
    stored = None if known else _stored(db, visit_id)
    with _lock:
        visit = _launches.get(visit_id)
        if visit is None and stored is not None:
            visit = _launches.setdefault(visit_id, stored)
        if visit is None or not (visit.install_id and visit.install_id == install_id
                                 or not visit.install_id and user_id is not None and visit.user_id == user_id):
            return None
        # no more than the time since the launch, plus a five-second tick: the app starts counting before the launch arrives
        elapsed = int(stamp - visit.seen) + 5
        visit.duration = max(visit.duration, min(seconds, elapsed))
        visit.touched = max(visit.touched, stamp)
        return visit.duration


def flush(session_factory=None, now: float | None = None) -> int:
    """Write the launches, their time, sign-ins and device ids gathered since the last batch in one transaction."""
    with _flushing:
        return _flush(session_factory, _clock() if now is None else now)


def _flush(session_factory, stamp: float) -> int:
    with _lock:
        snapshot = [(visit_id, visit, visit.written, visit.duration, visit.user_id, visit.device_id)
                    for visit_id, visit in _launches.items() if _dirty(visit)]
        claims, binds = list(_claims), dict(_binds)
        _claims.clear()
        _binds.clear()
    written: list[tuple[_Launch, int]] = []
    dropped: list[int] = []
    if snapshot or claims or binds:
        try:
            with (session_factory or SessionLocal)() as db:
                accounts = {user for *_, user, _ in snapshot if user is not None} | {user for _, user, _ in claims}
                # an account deleted meanwhile gets nothing: its launch stays its install's, or is nothing without one
                active = set(db.scalars(select(User.id).where(User.id.in_(accounts), User.deletion_requested_at.is_(None),
                                                              User.deleted_at.is_(None))).all()) if accounts else set()
                for visit_id, visit, stored, duration, user, device in snapshot:
                    if stored is None:
                        owner = user if user in active else None
                        if owner is None and not visit.install_id:
                            dropped.append(visit_id)
                            continue
                        db.add(AppVisit(id=visit_id, user_id=owner, install_id=visit.install_id, device_id=device,
                                        app_version=visit.app_version, appmetrica_id=visit.appmetrica_id,
                                        country=visit.country, locale=visit.locale, source=visit.source,
                                        seen_at=dt.datetime.fromtimestamp(visit.seen, dt.timezone.utc),
                                        duration_seconds=duration))
                    else:
                        db.execute(update(AppVisit).where(AppVisit.id == visit_id).values(
                            duration_seconds=func.max(func.coalesce(AppVisit.duration_seconds, 0), duration)))
                    written.append((visit, duration))
                db.flush()
                for install, user, upto in claims:
                    if user in active:
                        db.execute(update(AppVisit).where(AppVisit.user_id.is_(None), AppVisit.install_id == install,
                                                          AppVisit.id < upto).values(user_id=user))
                for install, device in binds.items():
                    app_updates.bind_device(db, install, device)
                db.commit()
        except Exception:
            with _lock:
                _claims[:0] = claims
                for install, device in binds.items():
                    _binds.setdefault(install, device)
            raise
    with _lock:
        for visit, duration in written:
            visit.written = duration if visit.written is None else max(visit.written, duration)
        for visit_id in dropped:
            _launches.pop(visit_id, None)
        for visit_id in [i for i, visit in _launches.items() if not _dirty(visit) and stamp - visit.touched > IDLE]:
            _launches.pop(visit_id, None)
    return len(written)


def forget() -> None:
    global _last_id
    with _lock:
        _launches.clear()
        _claims.clear()
        _binds.clear()
        _last_id = 0
