from __future__ import annotations

import threading
import time

from sqlalchemy.orm import Session

from . import notifications

# The Google build outside Russia could not sell (mobile/src/state/Billing.tsx «broken»): a letter to the admin at
# the first failure of a reason, then at most once an hour with the number of failures since the last letter
TYPE = "admin_store_billing_unavailable"
REASONS = ("server_off", "billing_error", "no_country", "no_products")
EVERY = 3600

_lock = threading.Lock()
_state: dict[tuple[str, str], dict] = {}
_clock = time.time


def report(db: Session, store: str, reason: str, country: str | None, app_version: str | None) -> bool:
    now = _clock()
    with _lock:
        row = _state.setdefault((store, reason), {"sent": None, "count": 0})
        row["count"] += 1
        if row["sent"] is not None and now - row["sent"] < EVERY:
            return False
        count, first = row["count"], row["sent"] is None
        row["sent"], row["count"] = now, 0
    data = {"store": store, "reason": reason, "country": country, "app_version": app_version, "count": count,
            "first": first, **notifications.context()}
    ids = notifications.emit(db, TYPE, f"{store}:{reason}:{int(now)}", data, notifications.admin_ids(db))
    db.commit()
    notifications.deliver_emails(db, ids)
    return True


def forget() -> None:
    with _lock:
        _state.clear()
