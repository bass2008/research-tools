from __future__ import annotations

from urllib.parse import quote

from .. import sites

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..i18n import say, current_locale
from .. import access, audit, account_operations as operations
from .. import geo, google_sign_in, letter_wait, signals, site_visits, vk_id
from ..google_sign_in import digest
from ..http_errors import LocalizedHTTPException, error
from ..client import client_kind
from ..config import settings
from ..db import get_db, begin_write
from ..deps import current_user, ghost_session, writable_user
from ..models import GoogleIdentity, Reading, User, MetrikaClient, as_utc, utcnow
from ..schemas import (Credentials, LoginIn, MailLogin, RegisterIn, SignupConfirm, ResetApply, ResetRequest, MetrikaClientIn,
                       PasswordChange, EmailChange, OperationConfirm)
from .. import mail
from ..security import (SIGNUP_TTL_HOURS, create_mail_login_token, create_reset_token, create_signup_token,
                        create_token, hash_password, password_fingerprint, read_mail_login_token,
                        read_operation_token, read_reset_token, read_signup_token, verify_password)

router = APIRouter(prefix="/auth", tags=["auth"])


def signed_in(db: Session, user: User) -> dict:
    if user.deletion_requested_at:
        from ..account_deletion import session_response
        return session_response(db, user)
    return {"token": create_token(user.id, user.password_hash, auth_version=user.auth_version), "user": user.public()}


@router.get("/google/config")
def google_config(request: Request) -> dict:
    google_sign_in.throttle(request, "config", cap=120, seconds=60)
    return google_sign_in.configuration(request)


@router.post("/google/challenge")
def google_challenge(request: Request, db: Session = Depends(get_db)) -> dict:
    return google_sign_in.challenge(db, request)


@router.post("/google/link/challenge")
def google_link_challenge(request: Request, user: User = Depends(current_user),
                          ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    if ghost:
        raise error(403, "Вход под пользователем не привязывает Google.", "An admin session cannot link Google.")
    return google_sign_in.challenge(db, request, link_user=user)


@router.post("/google/link")
def google_link(payload: google_sign_in.LinkIn, request: Request, user: User = Depends(current_user),
                ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    if ghost:
        raise error(403, "Вход под пользователем не привязывает Google.", "An admin session cannot link Google.")
    return google_sign_in.link(db, request, payload, user)


@router.delete("/google/link")
def google_unlink(request: Request, account: int | None = None, user: User = Depends(current_user),
                  db: Session = Depends(get_db)) -> dict:
    # the page names the account it shows: another tab may have signed in as someone else (audit 24.11 T4)
    if account is not None and account != user.id:
        raise LocalizedHTTPException(409, code="account_changed", detail=lambda: say("auth.account_changed"))
    return google_sign_in.unlink(db, request, user)


@router.post("/google")
def google_login(payload: google_sign_in.CredentialIn, request: Request, db: Session = Depends(get_db)):
    return google_sign_in.sign_in(db, request, payload)


@router.post("/google/link/confirm")
def google_link_confirm(payload: google_sign_in.ConfirmIn, request: Request, db: Session = Depends(get_db)) -> dict:
    return google_sign_in.confirm_link(db, request, payload)


@router.get("/vk/config")
def vk_config(request: Request, platform: vk_id.Platform = "web") -> dict:
    google_sign_in.throttle(request, "vk-config", cap=120, seconds=60)
    return vk_id.configuration(platform)


@router.post("/vk/challenge")
def vk_challenge(request: Request, payload: vk_id.ChallengeIn | None = None, db: Session = Depends(get_db)) -> dict:
    return vk_id.challenge(db, request, payload.platform if payload else "web")


@router.post("/vk")
def vk_login(payload: vk_id.CodeIn, request: Request, db: Session = Depends(get_db)):
    try:
        return vk_id.sign_in(db, request, payload)
    except vk_id.EmailRequired as exc:
        return JSONResponse({"detail": exc.detail, "messages": exc.messages, "code": exc.code, "ticket": exc.ticket,
                             "email": exc.email, "birth": exc.birth, "sex": exc.sex}, status_code=exc.status_code)


@router.post("/vk/link/challenge")
def vk_link_challenge(request: Request, payload: vk_id.ChallengeIn | None = None, user: User = Depends(current_user),
                      db: Session = Depends(get_db)) -> dict:
    return vk_id.challenge(db, request, payload.platform if payload else "web", link_user=user)


@router.delete("/vk/link")
def vk_unlink(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return vk_id.unlink(db, request, user)


@router.post("/vk/pending")
def vk_pending(payload: vk_id.TicketIn, request: Request) -> dict:
    google_sign_in.throttle(request, "vk-pending", cap=60, seconds=300)
    return vk_id.pending(payload)


@router.post("/vk/email")
def vk_email(payload: vk_id.EmailIn, request: Request, db: Session = Depends(get_db)) -> dict:
    return vk_id.provide_email(db, request, payload)


@router.post("/wait")
def letter_wait_sign_in(payload: letter_wait.WaitIn, request: Request, db: Session = Depends(get_db)) -> dict:
    return letter_wait.take(db, request, payload)


@router.post("/vk/link/confirm")
def vk_link_confirm(payload: vk_id.LinkIn, request: Request, db: Session = Depends(get_db)) -> dict:
    return vk_id.confirm_link(db, request, payload)


@router.post("/register")
def register(payload: RegisterIn, request: Request, db: Session = Depends(get_db)) -> dict:
    site = sites.current()  # Проверяем контекст до записи пользователя и отправки письма.
    ip = audit.client_ip(request)
    exists = db.scalar(select(User).where(User.email == payload.email))
    if exists:
        audit.record("register", "failed", email=payload.email, ip=ip)
        raise LocalizedHTTPException(status.HTTP_400_BAD_REQUEST, detail=lambda: say("auth.email_taken"))
    if not payload.purchase:
        # registration without a purchase ends with the email: the account appears from its link
        wait = letter_wait.start(db, "signup", payload.wait)
        token = create_signup_token(payload.email, hash_password(payload.password), digest(wait))
        link = f"{mail.link_origin(site.origin)}/{current_locale()}/account/confirm#token={token}&kind=signup"
        if payload.back:
            link += "&back=" + quote(payload.back, safe="")
        # a stand without mail reads the link from the log
        if not operations.service_mail(payload.email, "signup", link=link) and mail.enabled():
            audit.record("register", "failed", email=payload.email, ip=ip)
            raise error(503, "Не удалось отправить письмо. Попробуйте ещё раз через минуту.",
                    "The email could not be sent. Please try again in a minute.")
        audit.record("register", "pending", email=payload.email, ip=ip)
        return {"ok": True, "verification_sent": True, "email": payload.email, "wait": wait}
    user = User(email=payload.email, password_hash=hash_password(payload.password), checkout_pending_at=utcnow())
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        audit.record("register", "failed", email=payload.email, ip=ip)
        raise LocalizedHTTPException(status.HTTP_400_BAD_REQUEST,
                            detail=lambda: say("auth.email_taken")) from None
    db.refresh(user)
    # the checkout's account: the email is confirmed by choice, the purchase opens it anyway;
    # a mail outage must not stop the payment
    sent = True
    try:
        operations.request_email(db, user, None)
    except Exception as exc:                       # noqa: BLE001
        db.rollback()
        sent = False
        # its own refusals (the mailer down — signalled by mail itself, a cooldown) are no new failure
        if not isinstance(exc, LocalizedHTTPException):
            signals.failure("mail.confirmation", signals.describe(exc), alert=True, exc=exc)
    audit.record("register", "success", email=user.email, ip=ip)
    if sent:
        audit.record("email_verify", "pending", email=user.email, ip=ip)
    return {"token": create_token(user.id, user.password_hash, auth_version=user.auth_version), "user": user.public()}


@router.post("/register/confirm")
def register_confirm(payload: SignupConfirm, request: Request, db: Session = Depends(get_db)) -> dict:
    found = read_signup_token(payload.token)
    if found is None:
        audit.record("register", "failed")
        raise error(400, "Ссылка устарела или неверна. Зарегистрируйтесь ещё раз.",
                    "The link has expired or is invalid. Please sign up again.")
    email, password_hash, issued, wait_hash = found
    user, created = db.scalar(select(User).where(User.email == email)), False
    if user is None:
        user = User(email=email, password_hash=password_hash, email_verified_at=utcnow())
        db.add(user)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            user = db.scalar(select(User).where(User.email == email))
        else:
            db.refresh(user)
            mail.welcome(user.email, create_mail_login_token(user.id, user.password_hash, user.auth_version))
            created = True
    # Any letter sent to this mailbox before the account appeared signs in to it (a second registration,
    # or a purchase in between keeps its own password); a password or email changed since voids it.
    fresh = user is not None and user.auth_version == 0 and as_utc(user.created_at).timestamp() >= issued
    if user is None or user.deleted_at or (user.password_hash != password_hash and not fresh):
        audit.record("register", "failed", email=email)
        raise LocalizedHTTPException(status.HTTP_400_BAD_REQUEST, detail=lambda: say("auth.email_taken"))
    # VK ID or Google opened the account after this letter was sent: the password typed at sign-up becomes its password
    completed = fresh and not user.has_password
    if completed:
        user.password_hash, user.has_password = password_hash, True
    if not user.email_verified_at:
        user.email_verified_at = utcnow()
    letter_wait.mark(db, wait_hash, user, "signup")
    db.commit()
    if created or completed:
        audit.record("register", "success", email=user.email, ip=audit.client_ip(request))
    else:
        audit.record("mail_login", "success", email=user.email, ip=audit.client_ip(request))
    # `created`: this link opened the account, the app counts its sign-up by it (docs/mobile-requirements.md «Аналитика»)
    return {**signed_in(db, user), "created": True} if created else signed_in(db, user)


@router.post("/mail-login")
def mail_login(payload: MailLogin, request: Request, db: Session = Depends(get_db)) -> dict:
    found = read_mail_login_token(payload.token)
    user = db.get(User, found[0]) if found else None
    ok = (user is not None and not user.deleted_at and user.auth_version == found[2]
          and password_fingerprint(user.password_hash) == found[1])
    audit.record("mail_login", "success" if ok else "failed", email=user.email if user else None,
                 ip=audit.client_ip(request))
    if not ok:
        raise error(400, "Ссылка для входа устарела. Войдите по паролю.",
                    "The sign-in link has expired. Please sign in with your password.")
    return signed_in(db, user)


@router.post("/login")
def login(payload: LoginIn, request: Request, db: Session = Depends(get_db)) -> dict:
    user = db.scalar(select(User).where(User.email == payload.email))
    ok = user is not None and not user.deleted_at and user.has_password and verify_password(payload.password, user.password_hash)
    unpaid = ok and not payload.purchase and access.checkout_pending(db, user)
    audit.record("login", "success" if ok and not unpaid else "failed", email=payload.email,
                 ip=audit.client_ip(request))
    if unpaid:
        raise error(403, "Аккаунт ещё не активен: подтвердите почту по ссылке из письма или завершите покупку.",
                    "The account is not active yet: confirm the email with the link we sent or complete the purchase.")
    if not ok:
        if user is None and audit.signup_pending(payload.email, SIGNUP_TTL_HOURS):
            raise error(403, "Аккаунт не подтверждён. Перейдите по ссылке из письма, которое мы отправили на эту почту.",
                        "The account is not confirmed. Open the link from the email we sent to this address.")
        raise LocalizedHTTPException(status.HTTP_401_UNAUTHORIZED, detail=lambda: say("auth.bad_credentials"))
    return signed_in(db, user)


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Что открыто — решают права, а не поле в users: у разового тарифа право привязано к
    матрице, у месячного распространяется на все."""
    used = db.scalar(select(func.count(Reading.id)).where(Reading.user_id == user.id,
                                                          Reading.product == "personal", Reading.removed_at.is_(None))) or 0
    rights = access.summary(db, user)
    from ..models import StoreOrder, StorePurchase
    from ..store_billing import result as store_result
    subscriptions = db.scalars(select(StorePurchase).join(StoreOrder).where(
        StoreOrder.user_id == user.id, StoreOrder.product_id == "month")).all()
    return {
        "user": user.public(),
        "pending_email_change": operations.pending(db, user.id),
        "access": rights,
        "matrices_used": int(used),
        "matrices_limit": rights["matrices_limit"],
        # сколько дат куплено бессрочно — показывается рядом с подпиской, а не вместо неё
        "owned": rights["owned"],
        # признак админа: список почт в конфиге, поэтому колонки в users для этого нет
        "is_admin": settings.is_admin(user.email),
        "can_store": rights["can_store"],
        "unlimited": rights["unlimited_matrices"],
        "until": rights["until"],
        "google_play_subscriptions": [store_result(db, row) for row in subscriptions],
        "vk": vk_id.profile(db, user),
        # an account without a password names the sign-in it really has (VK ID, Google or none left)
        "google": db.scalar(select(GoogleIdentity.subject).where(GoogleIdentity.user_id == user.id)) is not None,
        "google_profile": google_sign_in.profile(db, user),
    }


@router.post("/reset/request")
def reset_request(payload: ResetRequest, request: Request, db: Session = Depends(get_db)) -> dict:
    """Просьба о сбросе. Ответ одинаков и для существующей почты, и для чужой: иначе форма
    превращается в проверку, зарегистрирован ли адрес."""
    sites.current()
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is not None:
        token = create_reset_token(user.id, user.password_hash, user.email, user.auth_version)
        mail.reset(user.email, f"{mail.link_origin()}/{current_locale()}/reset?token={token}", settings.reset_ttl_hours)
    # исход журналируется внутренне; наружу ответ по-прежнему одинаков (без утечки перечисления)
    audit.record("reset", "pending" if user is not None else "failed", email=payload.email,
                 ip=audit.client_ip(request))
    return {"ok": True, "sent": True}


@router.post("/reset/apply")
def reset_apply(payload: ResetApply, db: Session = Depends(get_db)) -> dict:
    read = read_reset_token(payload.token)
    if read is None:
        audit.record("reset", "failed")
        raise LocalizedHTTPException(status.HTTP_400_BAD_REQUEST,
                            detail=lambda: say("auth.link_invalid"))
    user_id, fingerprint, email, version = read
    begin_write(db)
    user = db.get(User, user_id)
    # отпечаток старого пароля в подписи: ссылкой нельзя воспользоваться дважды
    if user is None or user.deleted_at or password_fingerprint(user.password_hash) != fingerprint or user.email != email or user.auth_version != version:
        db.rollback()
        audit.record("reset", "failed", email=email)
        raise LocalizedHTTPException(status.HTTP_400_BAD_REQUEST,
                            detail=lambda: say("auth.link_used"))
    user.password_hash = hash_password(payload.password)
    user.has_password = True
    user.auth_version += 1
    user.email_verified_at = utcnow()
    operations.cancel_pending(db, user.id)
    db.commit()
    audit.record("reset", "success", email=user.email)
    operations.service_mail(user.email, "password")
    if user.deletion_requested_at:
        from ..account_deletion import session_response
        return session_response(db, user)
    return {"token": create_token(user.id, user.password_hash, auth_version=user.auth_version), "user": user.public()}


@router.post("/metrika-client")
def metrika_client(payload: MetrikaClientIn, request: Request, user: User = Depends(current_user),
                   ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    """Браузер Метрики аккаунта: связка «аккаунт ↔ ClientID», чтобы найти покупателя в Метрике, и ClientID его визита
    сайта. Сам визит пишет пульс (`site_visits`). Вход админа под пользователем и окно приложения не считаются."""
    geo.country(request)
    if ghost or client_kind(request) == "app" or not payload.client_id:
        return {"ok": True}
    from sqlalchemy.dialects.sqlite import insert
    db.execute(insert(MetrikaClient).values(user_id=user.id, counter_id=payload.counter_id, client_id=payload.client_id,
                                            first_seen_at=utcnow()).on_conflict_do_nothing())
    db.commit()
    if payload.visitor:
        site_visits.browser(payload.visitor, payload.client_id)
    return {"ok": True}


@router.post("/password/change")
def change_password(payload: PasswordChange, request: Request, user: User = Depends(current_user),
                    ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    uid, version = user.id, user.auth_version
    operations.throttle(request, uid, "password_change")
    begin_write(db)
    try:
        user = writable_user(db, uid, version, ghost)
        operations.change_password(db, user, payload.current_password, payload.new_password)
    except LocalizedHTTPException:
        db.rollback()
        audit.record("password_change", "failed", email=user.email)
        raise
    audit.record("password_change", "success", email=user.email, ip=audit.client_ip(request))
    return {"token": create_token(uid, user.password_hash, auth_version=user.auth_version), "user": user.public()}


@router.post("/email/verification/request")
def verification_request(request: Request, user: User = Depends(current_user),
                         ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    uid, version = user.id, user.auth_version
    operations.throttle(request, uid, "email_verify", sending=True)
    begin_write(db)
    user = writable_user(db, uid, version, ghost)
    result = operations.request_email(db, user, None)
    if not result.get("already_verified"):
        audit.record("email_verify", "pending", email=user.email, ip=audit.client_ip(request))
    return result


@router.post("/email/change/request")
def email_change_request(payload: EmailChange, request: Request, user: User = Depends(current_user),
                         ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    uid, version = user.id, user.auth_version
    operations.throttle(request, uid, "email_change", sending=True)
    begin_write(db)
    try:
        user = writable_user(db, uid, version, ghost)
        operations.check_password(user, payload.current_password)
    except LocalizedHTTPException:
        db.rollback()
        audit.record("email_change", "failed", email=user.email)
        raise
    result = operations.request_email(db, user, payload.new_email)
    audit.record("email_change", "pending", email=user.email, ip=audit.client_ip(request))
    return result


@router.post("/email/verification/confirm")
def verification_confirm(payload: OperationConfirm, db: Session = Depends(get_db),
                         ghost: bool = Depends(ghost_session)) -> dict:
    if ghost:
        raise error(403, "Подтверждение в чужом кабинете недоступно.", "Confirmation is unavailable while impersonating.")
    return _confirmed(db, payload.token, "verify_email")


@router.post("/email/change/confirm")
def email_change_confirm(payload: OperationConfirm, db: Session = Depends(get_db),
                         ghost: bool = Depends(ghost_session)) -> dict:
    if ghost:
        raise error(403, "Подтверждение в чужом кабинете недоступно.", "Confirmation is unavailable while impersonating.")
    return _confirmed(db, payload.token, "change_email")


def _confirmed(db: Session, token: str, kind: str) -> dict:
    action, read = "email_verify" if kind == "verify_email" else "email_change", read_operation_token(token)
    try:
        result = operations.confirm_email(db, token, kind)
    except LocalizedHTTPException:
        db.rollback()
        owner = db.get(User, read[1]) if read else None
        audit.record(action, "failed", email=owner.email if owner else None)
        raise
    user = db.get(User, read[1])
    db.refresh(user)
    # a change needs both mailboxes when the old address was confirmed: the first link only waits for the second
    audit.record(action, "pending" if kind == "change_email" and not result.get("changed") else "success", email=user.email)
    return result | signed_in(db, user)
