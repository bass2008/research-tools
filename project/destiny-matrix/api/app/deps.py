from __future__ import annotations

from fastapi import Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .i18n import say
from .http_errors import LocalizedHTTPException, error
from .db import get_db
from .models import User
from .security import password_fingerprint, read_token

bearer = HTTPBearer(auto_error=False, description="JWT, срок 30 дней")


def _session_user(credentials: HTTPAuthorizationCredentials | None, db: Session, checkout: bool) -> User | None:
    if credentials is None or not credentials.credentials:
        return None
    read = read_token(credentials.credentials)
    if read is None:
        return None
    user_id, fingerprint, ghost, version = read
    user = db.get(User, user_id)
    if user is None or user.deletion_requested_at or user.deleted_at or password_fingerprint(user.password_hash) != fingerprint or user.auth_version != version:
        return None
    if not checkout and not ghost and user.checkout_pending_at is not None:
        from .access import checkout_pending
        if checkout_pending(db, user):
            return None
    return user


def optional_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                  db: Session = Depends(get_db)) -> User | None:
    return _session_user(credentials, db, checkout=False)


def checkout_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                  db: Session = Depends(get_db)) -> User:
    """The buyer's own payments: an account waiting for its first purchase may check how it went."""
    user = _session_user(credentials, db, checkout=True)
    if user is None:
        raise LocalizedHTTPException(status.HTTP_401_UNAUTHORIZED, detail=lambda: say("auth.token_required"))
    return user


def ghost_session(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> bool:
    """Пришёл ли запрос из сессии админа, вошедшего под чужим аккаунтом."""
    if credentials is None or not credentials.credentials:
        return False
    read = read_token(credentials.credentials)
    return bool(read and read[2])


def current_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise LocalizedHTTPException(status.HTTP_401_UNAUTHORIZED, detail=lambda: say("auth.token_required"))
    return user


def writable_user(db: Session, user_id: int, version: int, ghost: bool) -> User:
    if ghost:
        raise error(403, "Изменять реквизиты в чужом кабинете нельзя.", "Account changes are unavailable while impersonating.")
    user = db.get(User, user_id, populate_existing=True)
    if not user or user.deletion_requested_at or user.deleted_at or user.auth_version != version:
        raise error(401, "Войдите снова.", "Please sign in again.")
    return user
