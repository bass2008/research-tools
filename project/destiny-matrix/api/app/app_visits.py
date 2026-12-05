from __future__ import annotations

from typing import Literal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .models import AppUpdateClient, AppVisit, User, iso

USER_LAUNCHES = 200
# a group of launches: one set of device, language and source, its version the latest one it launched; its accounts,
# installs, AppMetrica ids (both new on a reinstall) and countries are listed; every version of every launch is in
# «Все визиты». A launch from before the app sent its device stands for its install
KEYS = ("locale", "source")


def _device(visits):
    return func.coalesce(visits.c.device_id, visits.c.install_id)


def groups(where=None):
    visits = select(AppVisit)
    if where is not None:
        visits = visits.where(where)
    # ordered by time, so a group's countries come in the order of their first launch
    v = visits.order_by(AppVisit.seen_at, AppVisit.id).subquery()
    keys = [_device(v), *(v.c[name] for name in KEYS)]
    listed = lambda column: func.group_concat(func.coalesce(column, ""), ",")
    return select(_device(v).label("device"), *keys[1:], func.max(v.c.device_id).label("device_id"),
                  listed(v.c.app_version).label("versions"), listed(v.c.install_id).label("installs"),
                  listed(v.c.appmetrica_id).label("appmetrica_ids"), listed(v.c.country).label("countries"),
                  func.min(v.c.seen_at).label("first_seen_at"), func.max(v.c.seen_at).label("last_seen_at"),
                  func.sum(v.c.duration_seconds).label("duration_seconds"),
                  func.max(v.c.id).label("newest")).group_by(*keys)


def _accounts(db: Session) -> dict[tuple, list[dict]]:
    # the accounts of each group, the longest time in the app first; a launch without one is not an account
    v = select(AppVisit).subquery()
    keys = [_device(v), *(v.c[name] for name in KEYS)]
    seconds = func.coalesce(func.sum(v.c.duration_seconds), 0)
    rows = db.execute(select(*keys, User.id, User.email).join(User, User.id == v.c.user_id)
                      .group_by(*keys, User.id, User.email).order_by(seconds.desc(), func.max(v.c.seen_at).desc())).all()
    accounts: dict[tuple, list[dict]] = {}
    for *key, user_id, email in rows:
        accounts.setdefault(tuple(key), []).append({"id": user_id, "email": email})
    return accounts


def _models(db: Session, installs: set[str]) -> dict[str, str]:
    # the phone's model comes with update checks (Expo-Extra-Params), not with visits: by install, the latest first
    rows = db.execute(select(AppUpdateClient.client_id, AppUpdateClient.model).where(
        AppUpdateClient.client_id.in_(installs), AppUpdateClient.model != "")).all() if installs else []
    return dict(rows)


def _with_models(db: Session, items: list[dict]) -> list[dict]:
    models = _models(db, {i for item in items for i in (item.get("install_ids") or [item.get("install_id")]) if i})
    for item in items:
        installs = item.get("install_ids") or [item.get("install_id")]
        item["model"] = next((models[i] for i in reversed(installs) if i in models), None)
    return items


def _listed(text: str | None) -> list[str]:
    return list(dict.fromkeys(item for item in (text or "").split(",") if item))


def _group(row) -> dict:
    return {"device": row.device, "device_id": row.device_id, "install_ids": _listed(row.installs),
            "app_version": (row.versions or "").split(",")[-1],
            "appmetrica_ids": _listed(row.appmetrica_ids), "country": ", ".join(_listed(row.countries)) or None, "locale": row.locale, "source": row.source,
            "first_seen_at": iso(row.first_seen_at), "last_seen_at": iso(row.last_seen_at),
            "duration_seconds": row.duration_seconds}


def of_user(db: Session, user_id: int) -> dict:
    mine = groups(AppVisit.user_id == user_id).subquery()
    apps = db.execute(select(mine).order_by(mine.c.last_seen_at.desc(), mine.c.newest.desc())).all()
    launches = db.scalars(select(AppVisit).where(AppVisit.user_id == user_id)
                          .order_by(AppVisit.seen_at.desc(), AppVisit.id.desc()).limit(USER_LAUNCHES)).all()
    total = int(db.scalar(select(func.count()).select_from(AppVisit).where(AppVisit.user_id == user_id)) or 0)
    return {"apps": _with_models(db, [_group(row) for row in apps]),
            "launches": _with_models(db, [row.item() for row in launches]), "launches_total": total}


def device_launches(db: Session, device: str | None, page: int, size: int) -> dict:
    # «Все визиты» — every launch of one device. The key of an open page may be an install that has got its device
    # since: its launches and its device's
    if device:
        bound = select(AppVisit.device_id).where(AppVisit.install_id == device, AppVisit.device_id.is_not(None))
        mine = or_(AppVisit.device_id == device, AppVisit.install_id == device, AppVisit.device_id.in_(bound))
    else:
        mine = True
    total = int(db.scalar(select(func.count()).select_from(AppVisit).where(mine)) or 0)
    launches = db.execute(select(AppVisit, User.email).outerjoin(User, User.id == AppVisit.user_id).where(mine)
                          .order_by(AppVisit.seen_at.desc(), AppVisit.id.desc())
                          .offset((page - 1) * size).limit(size)).all()
    return {"items": _with_models(db, [{**row.item(), "user": {"id": row.user_id, "email": email} if row.user_id else None}
                                       for row, email in launches]),
            "total": total, "page": page, "page_size": size}


def grouped(db: Session, page: int, size: int, sort: Literal["first", "last"]) -> dict:
    # the «Мобильное» tab: a row per device group, its accounts listed
    all_groups = groups().subquery()
    total = int(db.scalar(select(func.count()).select_from(all_groups)) or 0)
    # «Впервые замечен» by default, «Последний раз» on request; the newest launch breaks a tie
    seen = all_groups.c.first_seen_at if sort == "first" else all_groups.c.last_seen_at
    rows = db.execute(select(all_groups).order_by(seen.desc(), all_groups.c.newest.desc())
                      .offset((page - 1) * size).limit(size)).all()
    accounts = _accounts(db)
    return {"items": _with_models(db, [{**_group(row), "users": accounts.get((row.device, row.locale, row.source), [])}
                                       for row in rows]),
            "total": total, "page": page, "page_size": size}
