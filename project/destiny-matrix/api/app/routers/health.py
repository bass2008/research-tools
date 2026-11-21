from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db

router = APIRouter(tags=["service"])


@router.get("/health")
def health(db: Session = Depends(get_db)) -> dict:
    try:
        db.execute(text("select 1"))
        alive = True
    except Exception:
        alive = False
        try:
            db.rollback()
        except Exception:
            pass
    return {"ok": True, "db": alive}


# the app's check of a stand: only that the server answers, without the database
@router.get("/health/ping")
def ping() -> dict:
    return {"ok": True}
