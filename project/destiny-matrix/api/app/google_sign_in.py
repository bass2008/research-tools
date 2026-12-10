"""Google authenticates an identity; Arcana retains ownership of accounts and sessions.

Only public certificates are fetched. Credentials, nonces and passwords are never logged
or stored; anonymous challenges expire and are removed on the next challenge request.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import re
import secrets
import threading
import time
from collections import OrderedDict, deque
from dataclasses import dataclass

import jwt
from fastapi import Request
from pydantic import BaseModel, ConfigDict, EmailStr, Field, TypeAdapter
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import audit, geo, signals, sites
from .config import settings
from .db import begin_write
from .http_errors import LocalizedHTTPException, error
from .i18n import current_locale
from .models import GoogleAuthChallenge, GoogleIdentity, User, as_utc, utcnow
from .security import create_token, hash_password

CHALLENGE_SECONDS = 300
LINK_TTL = dt.timedelta(hours=24)
MAX_ATTEMPTS = 8
MAX_CHALLENGES = 2000
_rate_lock = threading.Lock()
_rates: OrderedDict[str, deque] = OrderedDict()
_email = TypeAdapter(EmailStr)


class LinkIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    credential: str = Field(min_length=20, max_length=8192, strict=True)
    challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$", strict=True)


class CredentialIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    credential: str = Field(min_length=20, max_length=8192, strict=True)
    challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$", strict=True)
    # the form's query for the letter's way back (the site checks it, web/lib/afterSignIn.ts) and its wait key
    back: str = Field("", max_length=300)
    wait: str | None = Field(default=None, min_length=20, max_length=100)


class ConfirmIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=20, max_length=4096)


class RegionUnavailable(LocalizedHTTPException):
    code = "google_region_unavailable"

    def __init__(self):
        super().__init__(403, detail=lambda: "Google sign-in is not available in Russia. Use email or VK ID."
                         if current_locale() == "en" else
                         "Вход через Google в России недоступен. Войдите по почте или через VK ID.")


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _ip_hash(request: Request) -> str:
    return hmac.new(settings.jwt_secret.encode(), (audit.client_ip(request) or "unknown").encode(),
                    hashlib.sha256).hexdigest()


def throttle(request: Request, action: str, *, cap: int = 30, seconds: int = 300) -> None:
    key, now = f"{action}:{_ip_hash(request)}", time.monotonic()
    with _rate_lock:
        stamps = _rates.setdefault(key, deque())
        while stamps and stamps[0] <= now - seconds:
            stamps.popleft()
        _rates.move_to_end(key)
        while len(_rates) > 4096:
            _rates.popitem(last=False)
        if len(stamps) >= cap:
            raise error(429, "Слишком много запросов. Попробуйте позже.", "Too many requests. Please try later.")
        stamps.append(now)


# with a request the answer is for its country: in Russia the button is not shown (406-FZ)
def configuration(request: Request | None = None) -> dict:
    audience = settings.google_sign_in_client_id.strip()
    enabled = bool(re.fullmatch(r"[A-Za-z0-9_-]+\.apps\.googleusercontent\.com", audience))
    if request is not None and geo.russian(geo.country(request)):
        enabled = False
    return {"enabled": enabled, "client_id": audience if enabled else None}


def _client_id(request: Request) -> str:
    russian = geo.russian(geo.country(request))
    config = configuration()
    if not config["enabled"]:
        raise error(503, "Вход через Google пока недоступен.", "Google Sign-In is not available yet.")
    if russian:
        raise RegionUnavailable()
    return config["client_id"]


# link_user: the challenge of «Способы входа» is bound to the open session and serves only /google/link
def challenge(db: Session, request: Request, link_user: User | None = None) -> dict:
    audience, origin = _client_id(request), sites.current().origin
    throttle(request, "challenge")
    now, ip = utcnow(), _ip_hash(request)
    begin_write(db)
    db.execute(delete(GoogleAuthChallenge).where(GoogleAuthChallenge.expires_at <= now))
    count = db.scalar(select(func.count()).select_from(GoogleAuthChallenge)) or 0
    personal = db.scalar(select(func.count()).select_from(GoogleAuthChallenge).where(
        GoogleAuthChallenge.ip_hash == ip)) or 0
    if count >= MAX_CHALLENGES or personal >= 30:
        db.rollback()
        raise error(429, "Слишком много запросов. Попробуйте позже.", "Too many requests. Please try later.")
    key, nonce = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    db.add(GoogleAuthChallenge(id=digest(key), nonce_hash=digest(nonce), client_id=audience,
        site_origin=origin, ip_hash=ip, expires_at=now + dt.timedelta(seconds=CHALLENGE_SECONDS),
        user_id=link_user.id if link_user else None, auth_version=link_user.auth_version if link_user else None))
    db.commit()
    return {"challenge": key, "nonce": nonce, "client_id": audience}


def _invalid():
    return error(401, "Не удалось подтвердить вход через Google. Начните вход заново.",
                 "Google Sign-In could not be verified. Please start again.")


def _challenge(db: Session, raw: str, audience: str, origin: str) -> GoogleAuthChallenge:
    # the session keeps loaded objects across commits (expire_on_commit=False): without a refresh the
    # second read under the write lock returns the stale row, and a parallel replay sees it unconsumed
    row = db.scalar(select(GoogleAuthChallenge).where(GoogleAuthChallenge.id == digest(raw))
                    .with_for_update().execution_options(populate_existing=True))
    if (not row or row.consumed_at or as_utc(row.expires_at) <= utcnow()
            or row.client_id != audience or row.site_origin != origin):
        raise _invalid()
    return row


@dataclass(frozen=True)
class Identity:
    subject: str
    email: str
    authoritative: bool


# Google's public keys for ID tokens: from the production server googleapis.com answered unreliably (8 of 20
# requests timed out, 09.12.2026), so the keys are held for Google's Cache-Control max-age, a download is tried
# CERTS_TRIES times, a token of a key not held refreshes them at most once a minute (Google rotates keys), and when
# Google does not answer the keys already held still verify: rotated keys overlap (docs/google-sign-in.md)
CERTS_TRIES = 3
CERTS_CONNECT = 3
CERTS_TIMEOUT = 5
CERTS_MIN_AGE, CERTS_DEFAULT_AGE, CERTS_MAX_AGE = 60, 3600, 86_400
_certs_lock = threading.Lock()
_certs: dict = {"keys": None, "until": 0.0, "forced": 0.0}
_clock = time.time


def _download_certs(url: str) -> tuple[dict, int]:
    import requests
    response = requests.get(url, timeout=(CERTS_CONNECT, CERTS_TIMEOUT))
    response.raise_for_status()
    keys = response.json()
    if not isinstance(keys, dict) or not keys:
        raise ValueError("Google returned no keys")
    found = re.search(r"max-age=(\d+)", response.headers.get("Cache-Control", ""))
    return keys, int(found.group(1)) if found else CERTS_DEFAULT_AGE


def google_certs(kid: str | None) -> dict:
    from google.auth.exceptions import TransportError
    now = _clock()
    with _certs_lock:
        held, until, forced = _certs["keys"], _certs["until"], _certs["forced"]
        fresh = held is not None and now < until
        if fresh and kid is not None and kid not in held:
            if now - forced < CERTS_MIN_AGE:
                return held
            _certs["forced"] = now
        elif fresh:
            return held
    started, problems = time.monotonic(), []
    for _ in range(CERTS_TRIES):
        try:
            keys, age = _download_certs(settings.google_certs_url)
        except Exception as exc:
            problems.append(signals.describe(exc))
            continue
        with _certs_lock:
            _certs.update(keys=keys, until=now + min(max(age, CERTS_MIN_AGE), CERTS_MAX_AGE))
        if problems:
            signals.failure("google_sign_in.certs", "; ".join(problems) + " — скачались со следующей попытки",
                            waited=time.monotonic() - started)
        return keys
    waited = time.monotonic() - started
    if held is not None:
        signals.failure("google_sign_in.certs", "; ".join(problems) + " — вход по прежним ключам", waited=waited, alert=True)
        return held
    signals.failure("google_sign_in.certs", "; ".join(problems), waited=waited, alert=True)
    raise TransportError("Google keys are unavailable")


def forget_certs() -> None:
    with _certs_lock:
        _certs.update(keys=None, until=0.0, forced=0.0)


def verify(credential: str, audience: str, nonce_hash: str) -> Identity:
    from google.auth import jwt as google_jwt
    from google.auth.exceptions import TransportError

    try:
        kid = google_jwt.decode_header(credential).get("kid")
    except Exception:
        raise _refused("заголовок токена не читается") from None
    try:
        certs = google_certs(kid if isinstance(kid, str) else None)
    except TransportError:
        raise error(503, "Google не отвечает. Попробуйте позже.", "Google is unavailable. Please try later.") from None
    try:
        claims = google_jwt.decode(credential, certs=certs, audience=audience)
    except Exception as exc:
        # Google/library exceptions may contain token claims: only a fixed name of the reason is written
        raise _refused(_why_refused(exc)) from None
    now = int(utcnow().timestamp())
    if (not isinstance(claims, dict) or claims.get("aud") != audience
            or claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com")
            or claims.get("email_verified") is not True
            or type(claims.get("exp")) is not int or claims["exp"] <= now
            or type(claims.get("iat")) is not int or claims["iat"] > now + 30
            or claims["exp"] <= claims["iat"]):
        raise _refused("поля токена не прошли проверку")
    nonce, subject, address, domain = (claims.get(k) for k in ("nonce", "sub", "email", "hd"))
    if (not isinstance(nonce, str) or len(nonce) > 255 or not hmac.compare_digest(digest(nonce), nonce_hash)
            or not isinstance(subject, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,255}", subject)
            or not isinstance(address, str) or len(address) > 320
            or domain is not None and (not isinstance(domain, str)
                or not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?", domain))):
        raise _refused("nonce, subject или почта не прошли проверку")
    try:
        address = str(_email.validate_python(address)).strip().lower()
    except ValueError:
        raise _refused("почта Google не прошла проверку") from None
    return Identity(subject, address, address.endswith("@gmail.com") or bool(domain))


def _why_refused(exc: Exception) -> str:
    text = str(exc).lower()
    for marker, reason in (("audience", "чужой aud: токен выписан другому клиенту Google"), ("expired", "срок токена истёк"),
                           ("too early", "токен выписан раньше часов сервера"), ("signature", "подпись не сошлась"),
                           ("certificate", "ключ токена не найден")):
        if marker in text:
            return reason
    return f"токен не прошёл проверку: {type(exc).__name__}"


def _refused(reason: str):
    # a wrong audience is our configuration and refuses everyone: the admin hears of it; the rest is written
    signals.failure("google_sign_in.verify", reason, alert=reason.startswith("чужой aud"))
    return _invalid()


# Security journal: own actions, so the admin sees Google apart from password sign-in (as VK ID)
def _audit(request: Request, action: str, outcome: str, email: str | None) -> None:
    audit.record(action, outcome, email=email, ip=audit.client_ip(request))


def _failed(request: Request, action: str, seen: dict) -> None:
    # Google switched off is not an attempt
    if configuration()["enabled"]:
        _audit(request, action, "failed", seen.get("email"))


def _allowed(user: User | None, address: str) -> None:
    if settings.is_admin(address) or user and settings.is_admin(user.email):
        raise error(403, "Для этого аккаунта используйте вход по паролю.", "Use password sign-in for this account.")
    if user and user.deleted_at:
        raise _invalid()


def sign_in(db: Session, request: Request, payload: CredentialIn) -> dict:
    seen: dict = {}
    try:
        return _sign_in(db, request, payload, seen)
    except LocalizedHTTPException:
        db.rollback()
        _failed(request, "google_login", seen)
        raise


def _sign_in(db: Session, request: Request, payload: CredentialIn, seen: dict) -> dict:
    audience, origin = _client_id(request), sites.current().origin
    throttle(request, "login")
    begin_write(db)
    row = _challenge(db, payload.challenge, audience, origin)
    if row.attempts >= MAX_ATTEMPTS:
        raise _invalid()
    row.attempts += 1
    nonce_hash = row.nonce_hash
    db.commit()  # Each attempt is bounded, including invalid signatures.
    identity = verify(payload.credential, audience, nonce_hash)
    seen["email"] = identity.email
    begin_write(db)  # Do not hold the account write lock during Google's certificate request.
    row = _challenge(db, payload.challenge, audience, origin)
    if row.subject_hash and not hmac.compare_digest(row.subject_hash, digest(identity.subject)):
        raise _invalid()
    linked = db.scalar(select(GoogleIdentity).where(GoogleIdentity.subject == identity.subject).with_for_update())
    by_email = db.scalar(select(User).where(User.email == identity.email).with_for_update())
    user = db.scalar(select(User).where(User.id == linked.user_id).with_for_update()) if linked else by_email
    _allowed(user, identity.email)
    # the link (Google `sub`) decides: another account holding the same address changes nothing (audit 24.11 R2)
    if (linked and not user
            or row.user_id is not None and (not user or row.user_id != user.id or row.auth_version != user.auth_version)):
        raise _invalid()
    new_user = user is None
    if not linked and user and db.scalar(select(GoogleIdentity).where(GoogleIdentity.user_id == user.id)):
        raise error(409, "Аккаунт уже связан с другим входом Google.", "This account is already linked to another Google identity.")
    if not linked and not (identity.authoritative and (new_user or user.email_verified_at)):
        # Google vouches only for its own mailboxes: a Google account keeps a third-party address it verified
        # years ago, after the mailbox went to someone else. Such an address signs in from a letter sent to it.
        return _send_letter(db, request, row, identity, user, payload)
    try:
        if new_user:
            user = User(email=identity.email, password_hash=hash_password(secrets.token_urlsafe(48)),
                        has_password=False, email_verified_at=utcnow() if identity.authoritative else None)
            db.add(user)
            db.flush()
        if not linked:
            db.add(GoogleIdentity(subject=identity.subject, user_id=user.id, email=identity.email))
        else:
            linked.email = identity.email
        if identity.authoritative and user.email == identity.email and not user.email_verified_at:
            user.email_verified_at = utcnow()
        # A pending deletion returns only its recovery capability, exactly like password login.
        if user.deletion_requested_at:
            from .account_deletion import session_response
            response = session_response(db, user)
        else:
            response = {"token": create_token(user.id, user.password_hash, auth_version=user.auth_version),
                        "user": user.public()}
        row.user_id, row.subject_hash = user.id, digest(identity.subject)
        row.auth_version, row.consumed_at = user.auth_version, utcnow()
        db.commit()
    except IntegrityError:
        db.rollback()
        raise error(409, "Не удалось связать аккаунт. Начните вход заново.",
                    "The account could not be linked. Please start sign-in again.") from None
    _audit(request, "google_register" if new_user else "google_login", "success", user.email)
    return {**response, "created": True} if new_user else response


def _taken() -> LocalizedHTTPException:
    return LocalizedHTTPException(409, code="google_taken", detail=lambda: "This Google account is already linked to another account."
                                  if current_locale() == "en" else "Этот аккаунт Google уже привязан к другому аккаунту.")


def _other_link() -> LocalizedHTTPException:
    return LocalizedHTTPException(409, code="google_other_link", detail=lambda: "This account is already linked to another Google account."
                                  if current_locale() == "en" else "Этот аккаунт уже привязан к другому аккаунту Google.")


def link(db: Session, request: Request, payload: LinkIn, user: User) -> dict:
    seen: dict = {}
    try:
        return _link(db, request, payload, user, seen)
    except LocalizedHTTPException:
        db.rollback()
        _failed(request, "google_link", seen)
        raise


def _link(db: Session, request: Request, payload: LinkIn, user: User, seen: dict) -> dict:
    audience, origin = _client_id(request), sites.current().origin
    throttle(request, "link")
    begin_write(db)
    row = _challenge(db, payload.challenge, audience, origin)
    if row.user_id != user.id or row.auth_version != user.auth_version or row.attempts >= MAX_ATTEMPTS:
        raise _invalid()
    row.attempts += 1
    nonce_hash = row.nonce_hash
    db.commit()
    identity = verify(payload.credential, audience, nonce_hash)
    seen["email"] = identity.email
    begin_write(db)
    row = _challenge(db, payload.challenge, audience, origin)
    owner = db.scalar(select(User).where(User.id == user.id).with_for_update())
    _allowed(owner, identity.email)
    if not owner or owner.deletion_requested_at or owner.auth_version != row.auth_version:
        raise _invalid()
    linked = db.scalar(select(GoogleIdentity).where(GoogleIdentity.subject == identity.subject).with_for_update())
    if linked and linked.user_id != owner.id:
        raise _taken()
    if not linked and db.scalar(select(GoogleIdentity).where(GoogleIdentity.user_id == owner.id)):
        raise _other_link()
    if linked:
        linked.email = identity.email
    else:
        db.add(GoogleIdentity(subject=identity.subject, user_id=owner.id, email=identity.email))
    row.subject_hash, row.consumed_at = digest(identity.subject), utcnow()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _taken() from None
    _audit(request, "google_link", "success", owner.email)
    return {"ok": True, "google": profile(db, owner)}


def unlink(db: Session, request: Request, user: User) -> dict:
    begin_write(db)
    removed = db.execute(delete(GoogleIdentity).where(GoogleIdentity.user_id == user.id)).rowcount
    db.commit()
    if removed:
        _audit(request, "google_unlink", "success", user.email)
    return {"ok": True}


def profile(db: Session, user: User) -> dict | None:
    row = db.scalar(select(GoogleIdentity).where(GoogleIdentity.user_id == user.id))
    return {"email": row.email, "linked_at": as_utc(row.created_at).isoformat()} if row else None


def _encode(claims: dict) -> str:
    return jwt.encode({**claims, "exp": int((utcnow() + LINK_TTL).timestamp())}, settings.jwt_secret,
                      algorithm=settings.jwt_algorithm)


def _decode(token: str) -> dict | None:
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return None
    return claims if claims.get("typ") == "google_link" and isinstance(claims.get("google"), str) else None


def _send_letter(db: Session, request: Request, row: GoogleAuthChallenge, identity: Identity,
                 user: User | None, payload: CredentialIn) -> dict:
    from urllib.parse import quote
    from . import letter_wait, mail
    from .account_operations import service_mail
    row.consumed_at, row.subject_hash = utcnow(), digest(identity.subject)
    db.commit()
    wait = letter_wait.start(db, "google", payload.wait)
    owner = {"sub": str(user.id), "ver": user.auth_version} if user else {"email": identity.email}
    token = _encode({"typ": "google_link", "google": identity.subject, "gemail": identity.email,
                     "wait": digest(wait), **owner})
    link = f"{mail.link_origin(sites.current().origin)}/{current_locale()}/account/confirm#token={token}&kind=google_link"
    if payload.back:
        link += "&back=" + quote(payload.back, safe="")
    if not service_mail(identity.email, "google_link" if user else "google_signup", link=link) and mail.enabled():
        raise error(503, "Не удалось отправить письмо. Попробуйте ещё раз через минуту.",
                    "The email could not be sent. Please try again in a minute.")
    _audit(request, "google_link" if user else "google_register", "pending", identity.email)
    return {"ok": True, "verification_sent": True, "email": identity.email, "wait": wait, "new_account": user is None}


def _session(db: Session, user: User) -> dict:
    if user.deletion_requested_at:
        from .account_deletion import session_response
        return session_response(db, user)
    return {"token": create_token(user.id, user.password_hash, auth_version=user.auth_version), "user": user.public()}


def confirm_link(db: Session, request: Request, payload: ConfirmIn) -> dict:
    seen: dict = {}
    try:
        return _confirm_link(db, request, payload, seen)
    except LocalizedHTTPException:
        db.rollback()
        _audit(request, "google_link", "failed", seen.get("email"))
        raise


def _confirm_link(db: Session, request: Request, payload: ConfirmIn, seen: dict) -> dict:
    from . import letter_wait
    claims = _decode(payload.token)
    expired = error(400, "Ссылка устарела или неверна. Войдите через Google ещё раз.",
                    "The link has expired or is invalid. Sign in with Google again.")
    if claims is None:
        raise expired
    subject, address = claims["google"], claims.get("gemail")
    begin_write(db)
    if "sub" in claims:
        user = db.scalar(select(User).where(User.id == int(claims["sub"])).with_for_update())
        if user and user.auth_version != claims.get("ver"):
            user = None
    else:
        seen["email"] = claims.get("email")
        user = db.scalar(select(User).where(User.email == claims.get("email")).with_for_update())
        if user is None:
            # a letter to a new address: the account appears only now, unless this Google was linked meanwhile
            if db.scalar(select(GoogleIdentity).where(GoogleIdentity.subject == subject)):
                db.rollback()
                raise _taken()
            try:
                user = User(email=claims["email"], password_hash=hash_password(secrets.token_urlsafe(48)),
                            has_password=False, email_verified_at=utcnow())
                db.add(user)
                db.flush()
                db.add(GoogleIdentity(subject=subject, user_id=user.id, email=address))
                response = _session(db, user)
                letter_wait.mark(db, claims.get("wait"), user, "google")
                db.commit()
            except IntegrityError:
                db.rollback()
                raise expired from None
            _audit(request, "google_register", "success", user.email)
            return {**response, "created": True}
    seen["email"] = user.email if user else None
    if not user or user.deleted_at:
        db.rollback()
        raise expired
    if settings.is_admin(user.email):
        db.rollback()
        raise error(403, "Для этого аккаунта используйте вход по паролю.", "Use password sign-in for this account.")
    linked = db.scalar(select(GoogleIdentity).where(GoogleIdentity.subject == subject).with_for_update())
    other = db.scalar(select(GoogleIdentity).where(GoogleIdentity.user_id == user.id, GoogleIdentity.subject != subject))
    if linked and linked.user_id != user.id:
        db.rollback()
        raise _taken()
    if other:
        db.rollback()
        raise _other_link()
    if not linked:
        db.add(GoogleIdentity(subject=subject, user_id=user.id, email=address))
    if not user.email_verified_at:
        # someone may have registered this address before its owner with a password of their own:
        # the letter proves the mailbox, so that password and its sessions end here
        user.email_verified_at = utcnow()
        if user.has_password:
            user.password_hash, user.has_password = hash_password(secrets.token_urlsafe(48)), False
            user.auth_version += 1
    try:
        response = _session(db, user)
        letter_wait.mark(db, claims.get("wait"), user, "google")
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _other_link() from None
    _audit(request, "google_link", "success", user.email)
    return response
