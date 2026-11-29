from __future__ import annotations

import base64
import json
import re
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import account_deletion, account_operations, app_updates, audit, geo, play_billing
from ..db import begin_write, get_db
from ..deps import current_user, ghost_session, optional_user, writable_user
from ..http_errors import LocalizedHTTPException, error
from ..models import AppStoreVersion, AppVisit, as_utc, PlayNotification, PlayOrder, PlayPurchase, PushToken, User, utcnow
from ..payments import google_play as google
from ..config import settings

router = APIRouter(prefix="/mobile", tags=["mobile"])


class OrderIn(BaseModel):
    product_id: Literal["single", "pair", "month"]
    reading_id: int | None = Field(default=None, gt=0)
    inputs: dict | None = None


class ReceiptIn(BaseModel):
    product_id: Literal["single", "pair", "month"]
    purchase_token: str = Field(min_length=1, max_length=4096)
    order_id: str | None = Field(default=None, max_length=48)


class RestoreIn(BaseModel):
    purchases: list[ReceiptIn] = Field(default_factory=list, max_length=100)


class MockIn(BaseModel):
    order_id: str = Field(min_length=1, max_length=48)
    state: Literal["purchased", "pending", "canceled", "refunded", "renewed", "grace", "hold", "expired"]


class DeleteIn(BaseModel):
    current_password: str = Field(min_length=3, max_length=200)


def no_ghost(ghost: bool = Depends(ghost_session)) -> None:
    if ghost:
        raise error(403, "Оплата и удаление в чужом кабинете недоступны.", "Billing and deletion are unavailable while impersonating.")


def unavailable(exc: google.PlayError):
    # Provider errors are intentionally generic; upstream URLs include credentials.
    return error(502, "Не удалось проверить покупку в Google Play. Повторите позже.",
                 "Unable to verify the Google Play purchase. Please try again later.")


@router.get("/billing/status")
def billing_status(user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> dict:
    mode = play_billing.provider()
    receipts = db.scalars(select(PlayPurchase).join(PlayOrder).where(
        PlayOrder.user_id == user.id, PlayOrder.product_id == "month")).all() if user else []
    return {"provider": mode, "products": [{"product_id": sku, "type": "subs" if sku == "month" else "in-app"}
            for sku in play_billing.PRODUCTS] if mode else [],
            "subscriptions": [play_billing.result(db, row) for row in receipts]}


@router.post("/billing/orders", dependencies=[Depends(no_ghost)])
def order(payload: OrderIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return play_billing.create_order(db, user, payload.product_id, payload.reading_id, payload.inputs)


@router.post("/billing/verify", dependencies=[Depends(no_ghost)])
def verify(payload: ReceiptIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    try:
        return play_billing.verify(db, payload.purchase_token, payload.product_id, user.id, payload.order_id)
    except google.PlayError as exc:
        raise unavailable(exc) from exc


@router.post("/billing/mock", dependencies=[Depends(no_ghost)])
def mock(payload: MockIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return play_billing.simulate(db, user, payload.order_id, payload.state)


@router.post("/billing/restore", dependencies=[Depends(no_ghost)])
def restore_purchases(payload: RestoreIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    uid = user.id
    receipts = {row.token: row.order.product_id for row in db.scalars(select(PlayPurchase).join(PlayOrder).where(PlayOrder.user_id == uid))}
    receipts.update({r.purchase_token: r.product_id for r in payload.purchases})
    results = []
    failed = 0
    for token, sku in receipts.items():
        try:
            results.append(play_billing.verify(db, token, sku, uid))
        except Exception:
            db.rollback()
            failed += 1
    return {"items": results, "failed": failed}


@router.post("/billing/rtdn")
def rtdn(request: Request, payload: dict, db: Session = Depends(get_db)) -> dict:
    try:
        google.authenticate_push(request.headers.get("authorization"))
    except google.PlayError as exc:
        raise error(401, "Недействительный отправитель.", "Invalid sender.") from exc
    try:
        message = payload["message"]
        message_id = str(message["messageId"])
        if not 1 <= len(message_id) <= 200 or len(message["data"]) > 65536:
            raise ValueError("Invalid envelope")
        body = json.loads(base64.b64decode(message["data"], validate=True))
        if body.get("packageName") != settings.google_play_package:
            raise ValueError("Wrong package")
    except (ValueError, KeyError, TypeError) as exc:
        raise error(400, "Некорректное уведомление.", "Invalid notification.") from exc
    if db.get(PlayNotification, message_id):
        return {"ok": True, "duplicate": True}
    notice = body.get("subscriptionNotification") or body.get("oneTimeProductNotification") or body.get("voidedPurchaseNotification")
    if notice:
        token = notice.get("purchaseToken", "")
        receipt = db.scalar(select(PlayPurchase).where(PlayPurchase.token_hash == play_billing.token_hash(token)))
        sku = receipt.order.product_id if receipt else notice.get("sku") or notice.get("subscriptionId") or "month"
        try:
            play_billing.verify(db, token, sku)
            if body.get("voidedPurchaseNotification"):
                play_billing.reconcile_voided(db)
        except google.PlayError as exc:
            raise unavailable(exc) from exc
    elif not body.get("testNotification"):
        raise error(400, "Неизвестное уведомление.", "Unknown notification.")
    db.add(PlayNotification(message_id=message_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # The same message completed concurrently; entitlement processing is idempotent.
    return {"ok": True}


@router.post("/account/delete", dependencies=[Depends(no_ghost)])
def delete_account(payload: DeleteIn, request: Request, user: User = Depends(current_user),
                   ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    uid, version = user.id, user.auth_version
    account_operations.throttle(request, uid, "account_delete")
    begin_write(db)
    email, requested = user.email, user.deletion_requested_at
    try:
        user = writable_user(db, uid, version, ghost)
        reply = account_deletion.request_deletion(db, user, payload.current_password)
    except LocalizedHTTPException:
        db.rollback()
        audit.record("account_delete", "failed", email=email)
        raise
    if not requested:
        audit.record("account_delete", "success", email=email)
    return reply


@router.get("/account/deletion")
def deletion_status(user: User = Depends(account_deletion.restoring_user), db: Session = Depends(get_db)) -> dict:
    return {"user": user.public(), "deletion": account_deletion.status(db, user)}


@router.post("/account/restore")
def restore_account(user: User = Depends(account_deletion.restoring_user), db: Session = Depends(get_db)) -> dict:
    email = user.email
    try:
        reply = account_deletion.restore(db, user)
    except LocalizedHTTPException:
        db.rollback()
        audit.record("account_restore", "failed", email=email)
        raise
    audit.record("account_restore", "success", email=email)
    return reply


INSTALL_ID = r"^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$"


class AppVisitIn(BaseModel):
    app_version: str = Field(min_length=1, max_length=32, pattern=r"^[0-9A-Za-z.+_-]+(?: \([0-9]{1,10}\))?$")
    # EAS-Client-ID of the install (expo-eas-client), the same id its update checks send
    install_id: str | None = Field(default=None, pattern=INSTALL_ID)
    appmetrica_id: str | None = Field(default=None, pattern=r"^[0-9A-Za-z-]{1,64}$")
    firebase_id: str | None = Field(default=None, pattern=r"^[0-9A-Za-z_-]{1,128}$")
    source: Literal["rustore", "google", "local"]


def _claim(db: Session, user_id: int, install_id: str) -> None:
    # signed in on this install: its launches before the sign-in become the account's
    db.execute(update(AppVisit).where(AppVisit.user_id.is_(None), AppVisit.install_id == install_id).values(user_id=user_id))


@router.post("/visit")
def app_visit(payload: AppVisitIn, request: Request, user: User | None = Depends(optional_user),
              ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    # the app's twin of /auth/metrika-client, on every launch, signed in or not; an admin signed in as the person
    # is not counted, and a launch without an account is nothing without its install
    country = geo.country(request)
    if ghost or (user is None and not payload.install_id):
        return {"ok": True}
    if user is not None and payload.install_id:
        _claim(db, user.id, payload.install_id)
    visit = AppVisit(user_id=user.id if user else None, install_id=payload.install_id, app_version=payload.app_version,
                     appmetrica_id=payload.appmetrica_id, firebase_id=payload.firebase_id, country=country,
                     source=payload.source, seen_at=utcnow(), duration_seconds=0)
    db.add(visit)
    db.commit()
    return {"ok": True, "visit_id": visit.id}


class VisitTimeIn(BaseModel):
    seconds: int = Field(ge=0, le=86400, multiple_of=10)
    install_id: str | None = Field(default=None, pattern=INSTALL_ID)


@router.post("/visit/{visit_id}/time")
def app_visit_time(visit_id: int, payload: VisitTimeIn, user: User | None = Depends(optional_user),
                   ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    # the visit's time on screen so far: the larger count wins, so a repeat or a late request changes nothing;
    # a visit is its install's, or its account's when it has no install
    visit = None if ghost else db.get(AppVisit, visit_id)
    if visit is None or not (visit.install_id and visit.install_id == payload.install_id
                             or not visit.install_id and user is not None and visit.user_id == user.id):
        raise error(404, "Визит не найден.", "Visit not found.")
    # no more than the time since the visit began, a tick of slack for the clocks
    elapsed = int((utcnow() - as_utc(visit.seen_at)).total_seconds()) // 10 * 10 + 10
    visit.duration_seconds = max(visit.duration_seconds or 0, min(payload.seconds, elapsed))
    db.commit()
    return {"ok": True, "duration_seconds": visit.duration_seconds}


class PushTokenIn(BaseModel):
    provider: Literal["rustore", "fcm"]
    project: str = Field(pattern=r"^[A-Za-z0-9_-]{6,64}$")
    token: str = Field(min_length=8, max_length=512, pattern=r"^\S+$")
    locale: Literal["ru", "en"] = "ru"
    time_zone: str = Field(default="Europe/Moscow", max_length=64)


class PushTokenDrop(BaseModel):
    token: str = Field(min_length=8, max_length=512)


def _zone(name: str) -> str:
    try:
        ZoneInfo(name)
        return name
    except (ZoneInfoNotFoundError, ValueError):
        return "Europe/Moscow"


# the phone's token goes to whoever signs in on it: one phone, one account at a time
@router.post("/push-token", dependencies=[Depends(no_ghost)])
def push_token(payload: PushTokenIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.scalar(select(PushToken).where(PushToken.token == payload.token))
    if row is None:
        row = PushToken(token=payload.token)
        db.add(row)
    row.user_id, row.provider, row.project = user.id, payload.provider, payload.project
    row.locale, row.time_zone, row.updated_at = payload.locale, _zone(payload.time_zone), utcnow()
    db.commit()
    return {"ok": True}


# signing out: the session may already be gone, the token itself is the proof of the phone
@router.post("/push-token/delete")
def push_token_delete(payload: PushTokenDrop, db: Session = Depends(get_db)):
    db.execute(delete(PushToken).where(PushToken.token == payload.token))
    db.commit()
    return {"ok": True}


@router.get("/version")
def app_version(store: Literal["rustore", "google"] = Query(...), db: Session = Depends(get_db)) -> dict:
    row = db.get(AppStoreVersion, store)
    return {"min": row.min_version if row else "0.0.0", "latest": row.latest_version if row else "0.0.0",
            "url": row.url if row else ""}


def _structured_list(value: str | None) -> list[str]:
    # Expo-Recent-Failed-Update-IDs is a structured-field list of strings: "id1", "id2"
    return re.findall(r'"([0-9a-fA-F-]{36})"', value or "")


@router.get("/updates/manifest")
def update_manifest(request: Request, db: Session = Depends(get_db),
                    runtime: str = Header("", alias="expo-runtime-version"),
                    channel: str = Header("production", alias="expo-channel-name"),
                    platform: str = Header("", alias="expo-platform"),
                    current: str | None = Header(None, alias="expo-current-update-id"),
                    embedded: str | None = Header(None, alias="expo-embedded-update-id"),
                    client: str | None = Header(None, alias="eas-client-id"),
                    failed: str | None = Header(None, alias="expo-recent-failed-update-ids"),
                    fatal: str | None = Header(None, alias="expo-fatal-error"),
                    extra: str | None = Header(None, alias="expo-extra-params")) -> Response:
    headers = {"expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0"}
    if platform != "android" or not app_updates.VERSION.match(runtime) or channel not in app_updates.CHANNELS:
        return Response(status_code=400, headers=headers)
    broken = _structured_list(failed)
    marked = app_updates.record_check(db, client, runtime, channel, current, embedded, broken, fatal or "",
                                      app_updates.extra_params(extra))
    update = app_updates.latest(db, runtime, channel, [i.lower() for i in broken], marked)
    if update is not None:
        if current and current.lower() == update.id:
            return Response(status_code=204, headers=headers)
        body, kind = app_updates.multipart("manifest", app_updates.manifest(update))
        return Response(content=body, media_type=kind, headers=headers)
    rolled = app_updates.latest_rollback(db, runtime, channel, marked)
    if rolled is not None and current and current != embedded:
        body, kind = app_updates.multipart("directive", app_updates.rollback_directive(rolled))
        return Response(content=body, media_type=kind, headers=headers)
    return Response(status_code=204, headers=headers)


@router.get("/updates/files/{key}")
def update_file(key: str) -> Response:
    # stands only: on prod the manifest points straight at the bucket
    data = app_updates.read_file(key)
    if data is None:
        return Response(status_code=404)
    return Response(content=data, media_type="application/octet-stream",
                    headers={"cache-control": "public, max-age=31536000, immutable"})
