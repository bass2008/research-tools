from __future__ import annotations

import datetime as dt
import secrets

from fastapi import Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete
from sqlalchemy.orm import Session

from . import audit
from .config import settings
from .db import begin_write
from .google_sign_in import digest, throttle
from .http_errors import error
from .models import LetterWait, User, as_utc, utcnow
from .security import create_token

TTL = dt.timedelta(hours=24)


# The form that sent a sign-in letter (VK ID, registration) waits for its link to be opened anywhere —
# another tab, another browser, the phone — and then signs in too. The key stays with the form,
# its hash goes into the letter. A second letter from the same browser keeps the unanswered key, so the page
# signs in whichever of the letters is opened.
def start(db: Session, kind: str, held: str | None = None) -> str:
    begin_write(db)
    db.execute(delete(LetterWait).where(LetterWait.created_at < utcnow() - TTL))
    row = db.get(LetterWait, digest(held)) if held else None
    if row and row.user_id is None:
        row.kind, row.created_at = kind, utcnow()
        db.commit()
        return held
    key = secrets.token_urlsafe(32)
    db.add(LetterWait(id=digest(key), kind=kind))
    db.commit()
    return key


def mark(db: Session, wait_hash: object, user: User, kind: str) -> None:
    row = db.get(LetterWait, wait_hash) if isinstance(wait_hash, str) else None
    if row and row.user_id is None:
        row.user_id, row.kind = user.id, kind


class WaitIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    wait: str = Field(min_length=20, max_length=100, strict=True)


def take(db: Session, request: Request, payload: WaitIn) -> dict:
    throttle(request, "letter-wait", cap=200, seconds=300)
    begin_write(db)
    row = db.get(LetterWait, digest(payload.wait))
    if row is None or as_utc(row.created_at) <= utcnow() - TTL:
        db.rollback()
        raise error(400, "Ожидание входа истекло. Откройте ссылку из письма.",
                    "Waiting for the sign-in has expired. Open the link in the letter.")
    if row.user_id is None:
        db.rollback()
        return {"waiting": True}
    user, kind = db.get(User, row.user_id), row.kind
    db.delete(row)
    db.commit()
    if not user or user.deleted_at or settings.is_admin(user.email):
        raise error(401, "Ссылка устарела или неверна.", "The link has expired or is invalid.")
    audit.record({"vk": "vk_login", "google": "google_login"}.get(kind, "login"), "success", email=user.email, ip=audit.client_ip(request))
    if user.deletion_requested_at:
        from .account_deletion import session_response
        return session_response(db, user)
    return {"token": create_token(user.id, user.password_hash, auth_version=user.auth_version), "user": user.public()}
