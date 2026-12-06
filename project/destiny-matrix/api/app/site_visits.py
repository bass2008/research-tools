from __future__ import annotations

import datetime as dt
import threading
import time
from dataclasses import dataclass

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from .db import SessionLocal
from .models import SiteVisit, User, as_utc, iso

# A visit of the site, gathered from the pulse (docs/schema.md «Визиты сайта и приложения»): the pulse comes every 45 s
# from a visible tab after the person acted, and one after ten minutes away starts a new visit, as a return to the app
# does. Visits live in memory and reach the table in one batch every half hour (api/app/visit_batch.py) and when the api
# stops: the pulse itself never writes the disk (Decision 3).
GAP = 600


@dataclass
class _Open:
    started: float
    last: float
    user_id: int | None
    origin: str | None
    path: str
    country: str | None
    locale: str | None
    client: str | None = None
    id: int | None = None
    written: int = 0
    attach: int | None = None
    client_written: bool = False


_lock = threading.Lock()
# the half-hourly batch and the one on stopping never write the same rows twice
_flushing = threading.Lock()
_open: dict[str, _Open] = {}
# a visit ended by another account's pulse or by a long pause, not written yet
_retired: list[tuple[str, _Open]] = []
# the Metrika ClientID of a browser (the pulse's visitor) that came before its visit's first pulse
_browsers: dict[str, tuple[str, float]] = {}


def _clock() -> float:
    return time.time()


def _browser(visitor: str, stamp: float) -> str | None:
    kept = _browsers.get(visitor)
    return kept[0] if kept and stamp - kept[1] <= GAP else None


def _switched(visit: _Open, user_id: int | None) -> bool:
    # another account signed in in the same browser: its time is its own visit
    return user_id is not None and visit.user_id is not None and visit.user_id != user_id


def _dirty(visit: _Open) -> bool:
    return (visit.id is None or int(visit.last - visit.started) > visit.written or visit.attach is not None
            or (visit.client is not None and not visit.client_written))


def _resume(db: Session, visitor: str, stamp: float, origin: str | None) -> _Open | None:
    # the api restarted mid-visit (a release): the visitor's last written visit goes on if it ended less than GAP ago
    row = db.scalars(select(SiteVisit).where(SiteVisit.visitor == visitor).order_by(SiteVisit.started_at.desc())).first()
    if row is None:
        return None
    started = as_utc(row.started_at).timestamp()
    written = row.duration_seconds or 0
    if stamp - (started + written) > GAP:
        return None
    return _Open(started, stamp, row.user_id, row.site_origin or origin, row.entry_path or "/", row.country, row.locale,
                 row.metrika_client_id or _browser(visitor, stamp), row.id, written, None, row.metrika_client_id is not None)


def pulse(db: Session, visitor: str, *, user_id: int | None, origin: str | None, path: str, country: str | None,
          locale: str | None, now: float | None = None) -> None:
    """Count this pulse into its visit; a new one when the visitor was away longer than GAP or another account came."""
    stamp = _clock() if now is None else now
    with _lock:
        visit = _open.get(visitor)
        if visit is not None and (_switched(visit, user_id) or stamp - visit.last > GAP):
            if _dirty(visit):
                _retired.append((visitor, visit))
            visit = None
        elif visit is None:
            visit = _resume(db, visitor, stamp, origin)
            if visit is not None and _switched(visit, user_id):
                visit = None
        if visit is None:
            visit = _Open(stamp, stamp, user_id, origin, path[:200], country, locale, _browser(visitor, stamp))
        visit.last = max(visit.last, stamp)
        if user_id is not None and visit.user_id is None:
            visit.user_id = visit.attach = user_id
        _open[visitor] = visit


def browser(visitor: str, client_id: str, now: float | None = None) -> None:
    """The Metrika ClientID of this browser: its open visit takes it, or its next one when it opens."""
    stamp = _clock() if now is None else now
    with _lock:
        _browsers[visitor] = (client_id, stamp)
        visit = _open.get(visitor)
        if visit is not None and stamp - visit.last <= GAP and visit.client is None:
            visit.client = client_id


def flush(session_factory=None, now: float | None = None) -> int:
    """Write the visits gathered since the last batch in one transaction; a visit idle longer than GAP is let go."""
    with _flushing:
        return _flush(session_factory, _clock() if now is None else now)


def _flush(session_factory, stamp: float) -> int:
    with _lock:
        # in the order they began, so the ids of new rows follow time
        snapshot = sorted(((visitor, visit, visit.id, int(visit.last - visit.started), visit.attach, visit.client)
                           for visitor, visit in [*_open.items(), *_retired] if _dirty(visit)), key=lambda item: item[1].started)
        retired, _retired[:] = list(_retired), []
        for visitor in [b for b, (_, seen) in _browsers.items() if stamp - seen > GAP]:
            _browsers.pop(visitor, None)
    written: list[tuple[_Open, int, int, int | None, str | None]] = []
    if snapshot:
        try:
            with (session_factory or SessionLocal)() as db:
                accounts = {visit.user_id for _, visit, _, _, _, _ in snapshot if visit.user_id is not None}
                # an account deleted meanwhile is not written onto a visit: the visit stays a guest's
                active = set(db.scalars(select(User.id).where(User.id.in_(accounts), User.deletion_requested_at.is_(None),
                                                              User.deleted_at.is_(None))).all()) if accounts else set()
                for visitor, visit, row_id, duration, attach, client in snapshot:
                    if row_id is None:
                        row = SiteVisit(user_id=visit.user_id if visit.user_id in active else None, visitor=visitor,
                                        site_origin=visit.origin, entry_path=visit.path, country=visit.country,
                                        locale=visit.locale, metrika_client_id=client,
                                        started_at=dt.datetime.fromtimestamp(visit.started, dt.timezone.utc),
                                        duration_seconds=duration)
                        db.add(row)
                        db.flush()
                        row_id = row.id
                    else:
                        db.execute(update(SiteVisit).where(SiteVisit.id == row_id).values(
                            duration_seconds=func.max(func.coalesce(SiteVisit.duration_seconds, 0), duration)))
                        if attach is not None and attach in active:
                            db.execute(update(SiteVisit).where(SiteVisit.id == row_id, SiteVisit.user_id.is_(None))
                                       .values(user_id=attach))
                        if client is not None:
                            db.execute(update(SiteVisit).where(SiteVisit.id == row_id, SiteVisit.metrika_client_id.is_(None))
                                       .values(metrika_client_id=client))
                    written.append((visit, row_id, duration, attach, client))
                db.commit()
        except Exception:
            with _lock:
                _retired.extend(retired)
            raise
    with _lock:
        for visit, row_id, duration, attach, client in written:
            visit.id = row_id
            visit.written = max(visit.written, duration)
            if visit.attach == attach:
                visit.attach = None
            if client is not None and visit.client == client:
                visit.client_written = True
        for visitor in [v for v, visit in _open.items() if stamp - visit.last > GAP and not _dirty(visit)]:
            _open.pop(visitor, None)
    return len(written)


USER_VISITS = 200


def item(row: SiteVisit) -> dict:
    return {"id": row.id, "started_at": iso(row.started_at), "duration_seconds": row.duration_seconds,
            "country": row.country, "locale": row.locale, "site_origin": row.site_origin, "entry_path": row.entry_path,
            "metrika_client_id": row.metrika_client_id}


def of_user(db: Session, user_id: int) -> list[dict]:
    rows = db.scalars(select(SiteVisit).where(SiteVisit.user_id == user_id)
                      .order_by(SiteVisit.started_at.desc(), SiteVisit.id.desc()).limit(USER_VISITS)).all()
    return [item(row) for row in rows]


def last_seen(db: Session, user_id: int) -> tuple[dt.datetime | None, str | None]:
    """«Последний раз на сайте»: the end of the account's latest written visit, and that visit's country."""
    row = db.scalars(select(SiteVisit).where(SiteVisit.user_id == user_id)
                     .order_by(SiteVisit.started_at.desc(), SiteVisit.id.desc())).first()
    if row is None:
        return None, None
    return as_utc(row.started_at) + dt.timedelta(seconds=row.duration_seconds or 0), row.country


def forget() -> None:
    with _lock:
        _open.clear()
        _retired.clear()
        _browsers.clear()
