from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db

router = APIRouter(tags=["service"])


@router.get("/health")
def health(response: Response, db: Session = Depends(get_db)) -> dict:
    try:
        db.execute(text("select 1"))
        alive = True
    except Exception as exc:
        alive = False
        # the database is dead, so the error log and the admin's letter are too: the log line and Hawk carry it
        from .. import signals
        signals.failure("server.database", signals.describe(exc))
        try:
            db.rollback()
        except Exception:  # quiet: the dead database is already reported above
            pass
    # the container's healthcheck reads the status code only: a dead database must not stay «healthy»
    if not alive:
        response.status_code = 503
    return {"ok": alive, "db": alive}


# the app's check of a stand: only that the server answers, without the database
@router.get("/health/ping")
def ping() -> dict:
    return {"ok": True}
