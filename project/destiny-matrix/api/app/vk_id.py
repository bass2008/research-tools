from __future__ import annotations

import base64
import datetime as dt
import hashlib
import hmac
import logging
import re
import secrets
import time
from dataclasses import dataclass
from typing import Literal
from urllib.parse import quote, urlencode

import httpx
import jwt
from fastapi import Request
from pydantic import BaseModel, ConfigDict, EmailStr, Field, TypeAdapter
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import audit, letter_wait, mail, signals, sites
from .config import settings
from .db import begin_write
from .google_sign_in import _ip_hash, digest, throttle
from .http_errors import LocalizedHTTPException, error
from .i18n import current_locale
from .models import User, VkAuthChallenge, VkIdentity, as_utc, iso, utcnow
from .security import create_token, hash_password

AUTHORIZE_URL = "https://id.vk.ru/authorize"
TOKEN_URL = "https://id.vk.ru/oauth2/auth"
USER_INFO_URL = "https://id.vk.ru/oauth2/user_info"
CALLBACK_PATH = "/api/auth/vk/callback"
SCOPE = "vkid.personal_info email"
# VK ID keeps an authorization code for 10 minutes
CHALLENGE_SECONDS = 600
CONNECT_ATTEMPTS = 5
# the button prepares a flow on every render of a sign-in form, so one address (an office, a mobile
# carrier) opens many: a flow is a cheap row that lives 10 minutes
MAX_CHALLENGES = 20000
CHALLENGES_PER_ADDRESS = 300
_email = TypeAdapter(EmailStr)
log = logging.getLogger("arcana.vk_id")
_TOKEN = r"^[\x21-\x7e]+$"


Platform = Literal["web", "android"]


class ChallengeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    platform: Platform = "web"


class EmailIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ticket: str = Field(min_length=20, max_length=2048, strict=True)
    email: str = Field(min_length=3, max_length=200, strict=True)
    back: str = Field("", max_length=300)
    save_birth: bool = Field(False, strict=True)
    create_matrix: bool = Field(False, strict=True)
    wait: str | None = Field(None, min_length=20, max_length=100, strict=True)


class LinkIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=20, max_length=2048, strict=True)


# VK ID gave no email: the page asks for one and hands the ticket back
class EmailRequired(LocalizedHTTPException):
    code = "vk_email_required"

    def __init__(self, ticket: str, identity: "Identity"):
        # what the «Данные из VK ID» form offers before the account is created: VK's address, birth date, sex
        self.ticket, self.email = ticket, identity.email
        self.birth, self.sex = identity.birth, identity.sex
        super().__init__(409, detail=lambda: "Choose the email for receipts and letters."
                         if current_locale() == "en" else
                         "Выберите почту для чеков и писем.")


class CodeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$", strict=True)
    state: str = Field(pattern=r"^[A-Za-z0-9_-]{32,128}$", strict=True)
    code: str = Field(min_length=1, max_length=2048, pattern=_TOKEN, strict=True)
    device_id: str = Field(min_length=1, max_length=512, pattern=_TOKEN, strict=True)


def _fail(status: int, code: str, ru: str, en: str) -> LocalizedHTTPException:
    return LocalizedHTTPException(status, detail=lambda: en if current_locale() == "en" else ru, code=code)


def _invalid() -> LocalizedHTTPException:
    return _fail(401, "vk_invalid", "Не удалось подтвердить вход через VK ID. Начните вход заново.",
                 "VK ID sign-in could not be verified. Please start again.")


def _unavailable() -> LocalizedHTTPException:
    return _fail(503, "vk_unavailable", "VK ID не отвечает. Попробуйте позже.", "VK ID is unavailable. Please try later.")


def _app(platform: Platform) -> tuple[str, str]:
    if platform == "android":
        return settings.vk_id_android_client_id.strip(), settings.vk_id_android_service_token.strip()
    return settings.vk_id_client_id.strip(), settings.vk_id_service_token.strip()


def configuration(platform: Platform = "web") -> dict:
    return {"enabled": bool(re.fullmatch(r"[1-9]\d{0,19}", _app(platform)[0]))}


def _disabled() -> LocalizedHTTPException:
    return _fail(503, "vk_disabled", "Вход через VK ID пока недоступен.", "VK ID sign-in is not available yet.")


def _client_id(platform: Platform) -> str:
    if not configuration(platform)["enabled"]:
        raise _disabled()
    return _app(platform)[0]


def _service_token(client: str) -> str | None:
    # None: the flow belongs to an application that is no longer configured
    for platform in ("web", "android"):
        if configuration(platform)["enabled"] and _app(platform)[0] == client:
            return _app(platform)[1]
    return None


def challenge(db: Session, request: Request, platform: Platform = "web", link_user: User | None = None) -> dict:
    client, origin = _client_id(platform), sites.current().origin
    throttle(request, "vk-challenge", cap=CHALLENGES_PER_ADDRESS)
    now, ip = utcnow(), _ip_hash(request)
    begin_write(db)
    db.execute(delete(VkAuthChallenge).where(VkAuthChallenge.expires_at <= now))
    count = db.scalar(select(func.count()).select_from(VkAuthChallenge)) or 0
    personal = db.scalar(select(func.count()).select_from(VkAuthChallenge).where(VkAuthChallenge.ip_hash == ip)) or 0
    if count >= MAX_CHALLENGES or personal >= CHALLENGES_PER_ADDRESS:
        db.rollback()
        raise error(429, "Слишком много запросов. Попробуйте позже.", "Too many requests. Please try later.")
    key, state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    # the Android app catches its own scheme; VK accepts only vk<application id>://vk.ru/blank.html there
    redirect_uri = f"vk{client}://vk.ru/blank.html" if platform == "android" else origin + CALLBACK_PATH
    db.add(VkAuthChallenge(id=digest(key), state_hash=digest(state), verifier=verifier, client_id=client,
        redirect_uri=redirect_uri, site_origin=origin, ip_hash=ip, expires_at=now + dt.timedelta(seconds=CHALLENGE_SECONDS),
        link_user_id=link_user.id if link_user else None, link_version=link_user.auth_version if link_user else None))
    db.commit()
    code_challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    params = {"client_id": client, "redirect_uri": redirect_uri, "state": state, "code_challenge": code_challenge,
              "scope": SCOPE}
    query = urlencode({"response_type": "code", **params, "code_challenge_method": "S256",
                       "lang_id": 3 if current_locale() == "en" else 0})
    # the page hands `params` to the VK ID SDK button; `url` is the same flow without the SDK
    return {"challenge": key, "url": f"{AUTHORIZE_URL}?{query}", "params": params}


PENDING_TTL = dt.timedelta(minutes=30)
LINK_TTL = dt.timedelta(hours=24)


def _encode(claims: dict, ttl: dt.timedelta) -> str:
    return jwt.encode({**claims, "exp": int((utcnow() + ttl).timestamp())}, settings.jwt_secret,
                      algorithm=settings.jwt_algorithm)


def _decode(token: str, typ: str) -> dict | None:
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return None
    if claims.get("typ") != typ or not re.fullmatch(r"[1-9]\d{0,19}", str(claims.get("vk", ""))):
        return None
    return claims


def _claimed(claims: dict) -> dict:
    # the ticket and the letter carry the profile VK gave; signed, still checked like VK's own answer
    out = {}
    for key, limit in (("name", 120), ("avatar", 500)):
        if isinstance(claims.get(key), str) and claims[key]:
            out[key] = claims[key][:limit]
    if isinstance(claims.get("birth"), str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", claims["birth"]):
        out["birth"] = claims["birth"]
    if claims.get("sex") in ("m", "f"):
        out["sex"] = claims["sex"]
    return out


def _session(db: Session, user: User, profile: dict | None = None) -> dict:
    if user.deletion_requested_at:
        from .account_deletion import session_response
        return session_response(db, user)
    response = {"token": create_token(user.id, user.password_hash, auth_version=user.auth_version), "user": user.public()}
    offer = _birth_offer(db, user, profile or {})
    return {**response, "vk_birth": offer} if offer else response


def _birth_offer(db: Session, user: User, profile: dict) -> dict | None:
    # the step after sign-in («Данные из VK») appears only while «Моя дата» of the account is empty
    if not profile.get("birth") or profile.get("sex") not in ("m", "f"):
        return None
    from .routers.people import listing
    return None if listing(db, user)["me"] else {"birth": profile["birth"], "sex": profile["sex"]}


# Security journal: own actions, so the admin sees VK ID apart from password sign-in
def _audit(request: Request, action: str, outcome: str, email: str | None) -> None:
    audit.record(action, outcome, email=email, ip=audit.client_ip(request))


def _profile_claims(identity: Identity) -> dict:
    return {key: value for key, value in (("name", identity.name), ("avatar", identity.avatar),
                                          ("birth", identity.birth), ("sex", identity.sex)) if value}


def _keep_profile(row: VkIdentity, profile: dict) -> None:
    row.name, row.avatar = profile.get("name"), profile.get("avatar")
    row.birth, row.sex = profile.get("birth"), profile.get("sex")


def _taken() -> LocalizedHTTPException:
    return _fail(409, "vk_taken", "Этот VK ID уже привязан к другому аккаунту.",
                 "This VK ID is already linked to another account.")


def _link_from_cabinet(db: Session, request: Request, identity: Identity, user_id: int, version: int | None) -> dict:
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if not user or user.deleted_at or user.deletion_requested_at or user.auth_version != version:
        db.rollback()
        raise _invalid()
    linked = db.scalar(select(VkIdentity).where(VkIdentity.subject == identity.subject).with_for_update())
    if linked and linked.user_id != user.id:
        db.rollback()
        raise _taken()
    if not linked and db.scalar(select(VkIdentity).where(VkIdentity.user_id == user.id)):
        db.rollback()
        raise _other_link()
    if not linked:
        linked = VkIdentity(subject=identity.subject, user_id=user.id)
        db.add(linked)
    _keep_profile(linked, _profile_claims(identity))
    response = _session(db, user)
    db.commit()
    _audit(request, "vk_link", "success", user.email)
    return response


def unlink(db: Session, request: Request, user: User) -> dict:
    begin_write(db)
    removed = db.execute(delete(VkIdentity).where(VkIdentity.user_id == user.id)).rowcount
    db.commit()
    if removed:
        _audit(request, "vk_unlink", "success", user.email)
    return {"ok": True}


def profile(db: Session, user: User) -> dict | None:
    row = db.scalar(select(VkIdentity).where(VkIdentity.user_id == user.id))
    # the subject is the VK page id: the cabinet links to that page even before a name is known
    return {"name": row.name, "avatar": row.avatar, "linked_at": iso(row.created_at),
            "url": f"https://vk.com/id{row.subject}", "birth": row.birth, "sex": row.sex} if row else None


def _password_only() -> LocalizedHTTPException:
    return _fail(403, "vk_password_only", "Для этого аккаунта используйте вход по паролю.",
                 "Use password sign-in for this account.")


def _other_link() -> LocalizedHTTPException:
    return _fail(409, "vk_other_link", "Этот аккаунт уже связан с другим VK ID.",
                 "This account is already linked to another VK ID.")


def _endpoint(url: str) -> str:
    return settings.vk_id_api_base.rstrip("/") + url.removeprefix("https://id.vk.ru")


def _birth(value: object) -> str | None:
    # VK sends DD.MM.YYYY, or DD.MM when the year is hidden: without the year there is no chart
    match = re.fullmatch(r"(\d{1,2})\.(\d{1,2})\.(\d{4})", value.strip()) if isinstance(value, str) else None
    if not match:
        return None
    try:
        day = dt.date(int(match[3]), int(match[2]), int(match[1]))
    except ValueError:
        return None
    return day.isoformat() if 1900 <= day.year and day <= dt.date.today() else None


def _post(url: str, form: dict) -> dict:
    step = url.rsplit("/", 1)[-1]
    started = time.monotonic()
    # VK's front refuses a share of connections at times; a refused connection never reached VK,
    # so it is retried. A timeout after sending is not: the one-time code may already be spent.
    for attempt in range(CONNECT_ATTEMPTS):
        try:
            response = httpx.post(url, data=form, timeout=10)
            break
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            log.warning("vk_id %s: %s, attempt %s", step, type(exc).__name__, attempt + 1)
            if attempt + 1 == CONNECT_ATTEMPTS:
                signals.failure("vk_id", f"{step}: {type(exc).__name__} после {CONNECT_ATTEMPTS} попыток",
                                waited=time.monotonic() - started, alert=True)
                raise _unavailable() from None
            time.sleep(0.3 * (attempt + 1))
        except httpx.HTTPError as exc:
            signals.failure("vk_id", f"{step}: {type(exc).__name__}", waited=time.monotonic() - started, alert=True)
            raise _unavailable() from None
    try:
        body = response.json()
    except ValueError:
        body = None
    if not isinstance(body, dict) or body.get("error") or response.status_code != 200:
        # error codes only: VK descriptions may echo request data, and the page never sees either
        log.warning("vk_id %s: status=%s error=%s", step, response.status_code,
                    body.get("error") if isinstance(body, dict) else "not-json")
    if not isinstance(body, dict):
        if response.status_code >= 500:
            signals.failure("vk_id", f"{step}: VK ответил {response.status_code}", waited=time.monotonic() - started, alert=True)
            raise _unavailable()
        raise _invalid()
    if body.get("error"):
        if body["error"] in ("server_error", "temporarily_unavailable", "slow_down"):
            signals.failure("vk_id", f"{step}: VK ответил {body['error']}", waited=time.monotonic() - started, alert=True)
            raise _unavailable()
        raise _invalid()
    if response.status_code != 200:
        raise _invalid()
    return body


@dataclass(frozen=True)
class Identity:
    subject: str
    email: str | None
    name: str | None = None
    avatar: str | None = None
    birth: str | None = None
    sex: str | None = None


def exchange(client: str, payload: CodeIn, verifier: str, redirect_uri: str, service_token: str = "") -> Identity:
    form = {"grant_type": "authorization_code", "code": payload.code, "code_verifier": verifier, "client_id": client,
            "device_id": payload.device_id, "redirect_uri": redirect_uri, "state": payload.state}
    if service_token:
        form["service_token"] = service_token
    tokens = _post(_endpoint(TOKEN_URL), form)
    access, owner = tokens.get("access_token"), tokens.get("user_id")
    if (not isinstance(access, str) or not access or type(owner) not in (int, str)
            or "state" in tokens and tokens["state"] != payload.state):
        raise _invalid()
    person = _post(_endpoint(USER_INFO_URL), {"client_id": client, "access_token": access}).get("user")
    subject = str(person.get("user_id")) if isinstance(person, dict) else ""
    if not re.fullmatch(r"[1-9]\d{0,19}", subject) or subject != str(owner):
        raise _invalid()
    name = " ".join(part.strip() for part in (person.get("first_name"), person.get("last_name"))
                    if isinstance(part, str) and part.strip())[:120] or None
    avatar = person.get("avatar") if isinstance(person.get("avatar"), str) else None
    avatar = avatar if avatar and avatar.startswith("https://") and len(avatar) <= 500 else None
    birth, sex = _birth(person.get("birthday")), {1: "f", 2: "m"}.get(person.get("sex"))
    address = person.get("email")
    if not isinstance(address, str) or not address.strip():
        # what VK granted and sent: the reason an email is missing shows here, without the address itself
        log.warning("vk_id user_info without email: user_id=%s, scope=%s, keys=%s", subject, tokens.get("scope"), sorted(person))
        return Identity(subject, None, name, avatar, birth, sex)
    try:
        address = str(_email.validate_python(address.strip())).lower()
    except ValueError:
        raise _invalid() from None
    return Identity(subject, address, name, avatar, birth, sex)


def sign_in(db: Session, request: Request, payload: CodeIn) -> dict:
    seen: dict = {}
    try:
        return _sign_in(db, request, payload, seen)
    except EmailRequired:
        raise
    except LocalizedHTTPException as exc:
        if exc.code != "vk_disabled":
            _audit(request, "vk_link" if seen.get("cabinet") else "vk_login", "failed", seen.get("email"))
        raise


def _sign_in(db: Session, request: Request, payload: CodeIn, seen: dict) -> dict:
    if not (configuration("web")["enabled"] or configuration("android")["enabled"]):
        raise _disabled()
    origin = sites.current().origin
    throttle(request, "vk-login")
    begin_write(db)
    row = db.scalar(select(VkAuthChallenge).where(VkAuthChallenge.id == digest(payload.challenge))
                    .with_for_update().execution_options(populate_existing=True))
    service_token = _service_token(row.client_id) if row else None
    if (not row or service_token is None or row.consumed_at or as_utc(row.expires_at) <= utcnow()
            or row.site_origin != origin or not hmac.compare_digest(row.state_hash, digest(payload.state))):
        db.rollback()
        raise _invalid()
    # consumed before the network call: a replayed callback fails even while the first one is in flight
    row.consumed_at = utcnow()
    client, verifier, redirect_uri = row.client_id, row.verifier, row.redirect_uri
    link_user_id, link_version = row.link_user_id, row.link_version
    seen["cabinet"] = link_user_id is not None
    db.commit()
    identity = exchange(client, payload, verifier, redirect_uri, service_token)
    seen["email"] = identity.email
    begin_write(db)
    if link_user_id is not None:
        return _link_from_cabinet(db, request, identity, link_user_id, link_version)
    linked = db.scalar(select(VkIdentity).where(VkIdentity.subject == identity.subject).with_for_update())
    if not linked and identity.email is None:
        db.rollback()
        raise EmailRequired(_encode({"typ": "vk_pending", "vk": identity.subject, **_profile_claims(identity)}, PENDING_TTL), identity)
    user = (db.scalar(select(User).where(User.id == linked.user_id).with_for_update()) if linked
            else db.scalar(select(User).where(User.email == identity.email).with_for_update()))
    if not linked and user is None and not settings.is_admin(identity.email):
        # a new person picks the address: VK's own (often a vk.com box nobody reads) or another one
        db.rollback()
        raise EmailRequired(_encode({"typ": "vk_pending", "vk": identity.subject, "email": identity.email,
                                     **_profile_claims(identity)}, PENDING_TTL), identity)
    if identity.email and settings.is_admin(identity.email) or user and settings.is_admin(user.email):
        db.rollback()
        raise _password_only()
    if linked and not user or user and user.deleted_at:
        db.rollback()
        raise _invalid()
    if not linked and user and db.scalar(select(VkIdentity).where(VkIdentity.user_id == user.id)):
        db.rollback()
        raise _other_link()
    new_user = user is None
    try:
        if new_user:
            # VK ID confirmed the address with a code, so the account opens without a letter
            user = User(email=identity.email, password_hash=hash_password(secrets.token_urlsafe(48)),
                        has_password=False, email_verified_at=utcnow())
            db.add(user)
            db.flush()
        if not linked:
            linked = VkIdentity(subject=identity.subject, user_id=user.id)
            db.add(linked)
        _keep_profile(linked, _profile_claims(identity))
        if identity.email and user.email == identity.email and not user.email_verified_at:
            user.email_verified_at = utcnow()
        response = _session(db, user, _profile_claims(identity))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _fail(409, "vk_invalid", "Не удалось связать аккаунт. Начните вход заново.",
                    "The account could not be linked. Please start sign-in again.") from None
    _audit(request, "vk_register" if new_user else "vk_login", "success", user.email)
    return {**response, "created": True} if new_user else response


# Only VK's own address skips confirmation: a typed one, new or taken, signs in only from a letter sent to it.
def provide_email(db: Session, request: Request, payload: EmailIn) -> dict:
    seen: dict = {}
    try:
        return _provide_email(db, request, payload, seen)
    except LocalizedHTTPException as exc:
        if exc.status_code != 422:
            _audit(request, "vk_login", "failed", seen.get("email"))
        raise


def _provide_email(db: Session, request: Request, payload: EmailIn, seen: dict) -> dict:
    claims = _decode(payload.ticket, "vk_pending")
    if claims is None:
        raise _invalid()
    throttle(request, "vk-email", cap=10, seconds=300)
    try:
        address = str(_email.validate_python(payload.email.strip())).lower()
    except ValueError:
        raise error(422, "Проверьте адрес почты.", "Check the email address.") from None
    seen["email"] = address
    if settings.is_admin(address):
        raise _password_only()
    subject = str(claims["vk"])
    begin_write(db)
    linked = db.scalar(select(VkIdentity).where(VkIdentity.subject == subject).with_for_update())
    if linked:
        # the same VK ID was linked meanwhile (a second tab, an earlier letter): it simply signs in
        user = db.get(User, linked.user_id)
        if not user or user.deleted_at:
            db.rollback()
            raise _invalid()
        response = _session(db, user)
        db.commit()
        return response
    vk_address = claims.get("email") if isinstance(claims.get("email"), str) else None
    from_vk = vk_address is not None and address == vk_address.strip().lower()
    user = db.scalar(select(User).where(User.email == address).with_for_update())
    if user and from_vk:
        # VK confirmed this address: the account with it is linked at once, as on a direct VK sign-in
        if user.deleted_at:
            db.rollback()
            raise _invalid()
        if db.scalar(select(VkIdentity).where(VkIdentity.user_id == user.id)):
            db.rollback()
            raise _other_link()
        row = VkIdentity(subject=subject, user_id=user.id)
        _keep_profile(row, _claimed(claims))
        db.add(row)
        if not user.email_verified_at:
            user.email_verified_at = utcnow()
        response = _session(db, user, _claimed(claims))
        db.commit()
        _audit(request, "vk_login", "success", user.email)
        return response
    if user and not from_vk:
        if user.deleted_at:
            db.rollback()
            raise _invalid()
        if db.scalar(select(VkIdentity).where(VkIdentity.user_id == user.id)):
            db.rollback()
            raise _other_link()
    if not from_vk:
        db.rollback()
        owner = {"sub": str(user.id), "ver": user.auth_version} if user else {"email": address}
        wait = letter_wait.start(db, "vk", payload.wait)
        token = _encode({"typ": "vk_link", "vk": subject, **owner, "form": True, "wait": digest(wait),
                         "save": payload.save_birth, "create": payload.create_matrix,
                         **{k: claims[k] for k in ("name", "avatar", "birth", "sex") if isinstance(claims.get(k), str)}}, LINK_TTL)
        link = f"{mail.link_origin(sites.current().origin)}/{current_locale()}/account/confirm#token={token}&kind=vk_link"
        if payload.back:
            link += "&back=" + quote(payload.back, safe="")
        from .account_operations import service_mail
        if not service_mail(address, "vk_link" if user else "vk_signup", link=link) and mail.enabled():
            raise error(503, "Не удалось отправить письмо. Попробуйте ещё раз через минуту.",
                    "The email could not be sent. Please try again in a minute.")
        _audit(request, "vk_link" if user else "vk_register", "pending", address)
        return {"ok": True, "verification_sent": True, "email": address, "wait": wait, "new_account": user is None}
    user, response = _open_account(db, address, subject, claims)
    db.commit()
    _audit(request, "vk_register", "success", user.email)
    return {**response, "created": True}


def _open_account(db: Session, address: str, subject: str, claims: dict) -> tuple[User, dict]:
    try:
        user = User(email=address, password_hash=hash_password(secrets.token_urlsafe(48)), has_password=False,
                    email_verified_at=utcnow())
        db.add(user)
        db.flush()
        row = VkIdentity(subject=subject, user_id=user.id)
        _keep_profile(row, _claimed(claims))
        db.add(row)
        db.flush()
    except IntegrityError:
        db.rollback()
        raise _fail(409, "vk_invalid", "Не удалось создать аккаунт. Начните вход заново.",
                    "The account could not be created. Please start sign-in again.") from None
    return user, _session(db, user, _claimed(claims))


def confirm_link(db: Session, request: Request, payload: LinkIn) -> dict:
    seen: dict = {}
    try:
        return _confirm_link(db, request, payload, seen)
    except LocalizedHTTPException:
        _audit(request, "vk_link", "failed", seen.get("email"))
        raise


def _confirm_link(db: Session, request: Request, payload: LinkIn, seen: dict) -> dict:
    claims = _decode(payload.token, "vk_link")
    expired = error(400, "Ссылка устарела или неверна. Войдите через VK ID ещё раз.",
                    "The link has expired or is invalid. Sign in with VK ID again.")
    if claims is None:
        raise expired
    begin_write(db)
    subject = str(claims["vk"])
    if "sub" in claims:
        user = db.scalar(select(User).where(User.id == int(claims["sub"])).with_for_update())
        if user and user.auth_version != claims.get("ver"):
            user = None
    else:
        # a letter to a new address: the account appears only now, unless one with it was opened meanwhile
        seen["email"] = claims["email"]
        user = db.scalar(select(User).where(User.email == claims["email"]).with_for_update())
        if user is None:
            if db.scalar(select(VkIdentity).where(VkIdentity.subject == subject)):
                db.rollback()
                raise expired
            user, response = _open_account(db, claims["email"], subject, claims)
            letter_wait.mark(db, claims.get("wait"), user, "vk")
            db.commit()
            _audit(request, "vk_register", "success", user.email)
            return {**_letter_choice(response, claims), "created": True}
    seen["email"] = user.email if user else None
    if not user or user.deleted_at:
        db.rollback()
        raise expired
    if settings.is_admin(user.email):
        db.rollback()
        raise _password_only()
    linked = db.scalar(select(VkIdentity).where(VkIdentity.subject == subject).with_for_update())
    other = db.scalar(select(VkIdentity).where(VkIdentity.user_id == user.id, VkIdentity.subject != subject))
    if linked and linked.user_id != user.id or other:
        db.rollback()
        raise _other_link()
    if not linked:
        row = VkIdentity(subject=subject, user_id=user.id)
        _keep_profile(row, _claimed(claims))
        db.add(row)
    # opening the letter proves the mailbox: the same proof a password reset relies on
    if not user.email_verified_at:
        user.email_verified_at = utcnow()
    try:
        response = _session(db, user, _claimed(claims))
        letter_wait.mark(db, claims.get("wait"), user, "vk")
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _other_link() from None
    _audit(request, "vk_link", "success", user.email)
    return _letter_choice(response, claims)


def _letter_choice(response: dict, claims: dict) -> dict:
    # the date was answered on the form before the letter: the link applies it, no second form
    if not claims.get("form"):
        return response
    offer = response.pop("vk_birth", None)
    if offer and (claims.get("save") or claims.get("create")):
        response["vk_apply"] = {**offer, "save": bool(claims.get("save")), "create": bool(claims.get("create"))}
    return response


class TicketIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ticket: str = Field(min_length=20, max_length=2048, strict=True)


def pending(payload: TicketIn) -> dict:
    # what the email step shows next to «другая почта»: VK's own address, if VK gave one
    claims = _decode(payload.ticket, "vk_pending")
    if claims is None:
        raise _invalid()
    profile = _claimed(claims)
    return {"pending": True, "email": claims.get("email") if isinstance(claims.get("email"), str) else None,
            "birth": profile.get("birth"), "sex": profile.get("sex")}
