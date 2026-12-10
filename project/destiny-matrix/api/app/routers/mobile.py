from __future__ import annotations

import base64
import json
import re
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..app_version import version_label
from .. import account_deletion, account_operations, app_launches, app_updates, audit, geo, signals, store_billing
from ..db import begin_write, get_db
from ..deps import current_user, ghost_session, optional_user, writable_user
from ..http_errors import LocalizedHTTPException, error
from ..i18n import current_locale
from ..models import AppStoreVersion, StoreNotification, StoreOrder, StorePurchase, PushToken, User, utcnow
from ..payments import app_store as apple, google_play as google
from ..config import settings

router = APIRouter(prefix="/mobile", tags=["mobile"])


# the stores that sell through their own billing; RuStore builds pay by T-Bank on the site
BillingStore = Literal["google", "apple"]


class OrderIn(BaseModel):
    product_id: Literal["single", "pair", "month"]
    store: BillingStore = "google"
    reading_id: int | None = Field(default=None, gt=0)
    inputs: dict | None = None


class ReceiptIn(BaseModel):
    # the store's product: the site's own, the New Year sale's (`single_ny`) or an individual order's (`individual_1990`)
    product_id: str = Field(pattern=r"^(single|pair|month|single_ny|pair_ny|individual_[1-9][0-9]{0,5})$")
    # Google Play's purchase token, or the App Store's signed transaction
    purchase_token: str = Field(min_length=1, max_length=16384)
    order_id: str | None = Field(default=None, max_length=48)
    store: BillingStore = "google"


class RestoreIn(BaseModel):
    purchases: list[ReceiptIn] = Field(default_factory=list, max_length=100)
    store: BillingStore = "google"


class AppStoreNoticeIn(BaseModel):
    signedPayload: str = Field(min_length=1, max_length=65536)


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


def _store_failure(kind: str, exc: Exception, *, conflicts: bool = True) -> None:
    # a purchase the store charged for and we did not grant: the admin hears of it with the reason
    if isinstance(exc, google.PlayError):
        signals.failure(kind, str(exc), waited=exc.waited, alert=True)
    elif isinstance(exc, apple.StoreError):
        signals.failure(kind, str(exc), alert=exc.retryable)
    elif isinstance(exc, LocalizedHTTPException):
        signals.failure(kind, f"HTTP {exc.status_code}: {exc.detail}", alert=exc.status_code >= 500 or (conflicts and exc.status_code == 409))
    else:
        signals.failure(kind, signals.describe(exc), alert=True, exc=exc)


def rejected(exc: apple.StoreError):
    if exc.retryable:
        return error(502, "Не удалось проверить покупку в App Store. Повторите позже.",
                     "Unable to verify the App Store purchase. Please try again later.")
    return error(400, "Покупка App Store не прошла проверку.", "The App Store purchase failed verification.")


@router.get("/billing/status")
def billing_status(store: BillingStore = "google", user: User | None = Depends(optional_user),
                   db: Session = Depends(get_db)) -> dict:
    mode = store_billing.provider(store)
    receipts = db.scalars(select(StorePurchase).join(StoreOrder).where(
        StoreOrder.user_id == user.id, StoreOrder.product_id == "month")).all() if user else []
    # `sku` is what the store sells for it today, `offer` the subscription's sale offer (store_billing.selling_sku)
    return {"provider": mode, "products": [{"product_id": sku, "type": "subs" if sku == "month" else "in-app",
                                            "sku": store_billing.selling_sku(db, sku, store),
                                            **({"offer": offer} if (offer := store_billing.selling_offer(db, sku, store)) else {})}
            for sku in store_billing.PRODUCTS] if mode else [],
            "subscriptions": [store_billing.result(db, row) for row in receipts]}


class BillingDownIn(BaseModel):
    store: Literal["google"]
    reason: Literal["server_off", "billing_error", "no_country", "no_products"]
    country: str | None = Field(default=None, pattern=r"^[A-Z]{2,3}$")
    app_version: str | None = Field(default=None, max_length=32)


@router.post("/billing/unavailable")
def billing_unavailable(payload: BillingDownIn) -> dict:
    why = signals.BILLING_REASONS[payload.reason][1]
    text = (f"сборка {payload.store}: {why}. Покупатели видят «Оплата сломалась», Т-Банк не предлагается. "
            f"Страна {payload.country or '—'}, приложение {payload.app_version or '—'}")
    return {"ok": True, "emailed": signals.failure(f"store.billing_unavailable.{payload.reason}", text, alert=True)}


@router.post("/billing/orders", dependencies=[Depends(no_ghost)])
def order(payload: OrderIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return store_billing.create_order(db, user, payload.product_id, payload.reading_id, payload.inputs, payload.store)


@router.post("/billing/verify", dependencies=[Depends(no_ghost)])
def verify(payload: ReceiptIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    try:
        if payload.store == "apple":
            return store_billing.verify_apple(db, payload.purchase_token, payload.product_id, user.id, payload.order_id)
        return store_billing.verify(db, payload.purchase_token, payload.product_id, user.id, payload.order_id)
    except google.PlayError as exc:
        _store_failure("google_play.verify", exc)
        raise unavailable(exc) from exc
    except apple.StoreError as exc:
        _store_failure("app_store.verify", exc)
        raise rejected(exc) from exc
    except LocalizedHTTPException as exc:
        if exc.status_code >= 409:
            _store_failure("app_store.verify" if payload.store == "apple" else "google_play.verify", exc)
        raise


@router.post("/billing/mock", dependencies=[Depends(no_ghost)])
def mock(payload: MockIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return store_billing.simulate(db, user, payload.order_id, payload.state)


@router.post("/billing/restore", dependencies=[Depends(no_ghost)])
def restore_purchases(payload: RestoreIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    uid = user.id
    if payload.store == "apple":
        # only the iPhone holds Apple's signed transactions: what it sends is what can be checked
        results, failed = [], 0
        for item in payload.purchases:
            try:
                results.append(store_billing.verify_apple(db, item.purchase_token, item.product_id, uid))
            except Exception as exc:
                db.rollback()
                failed += 1
                _store_failure("app_store.verify", exc, conflicts=False)
        return {"items": results, "failed": failed}
    receipts = {row.token: row.order.product_id for row in db.scalars(select(StorePurchase).join(StoreOrder).where(
        StoreOrder.user_id == uid, StoreOrder.provider != "app_store"))}
    receipts.update({r.purchase_token: r.product_id for r in payload.purchases})
    results = []
    failed = 0
    for token, sku in receipts.items():
        try:
            results.append(store_billing.verify(db, token, sku, uid))
        except Exception as exc:
            db.rollback()
            failed += 1
            # the phone's store account may hold another Arcana account's purchase: that conflict is expected here
            _store_failure("google_play.restore", exc, conflicts=False)
    return {"items": results, "failed": failed}


@router.post("/billing/rtdn")
def rtdn(request: Request, payload: dict, db: Session = Depends(get_db)) -> dict:
    try:
        google.authenticate_push(request.headers.get("authorization"))
    except google.PlayError as exc:
        cause = f" ← {signals.describe(exc.__cause__)}" if exc.__cause__ else ""
        signals.failure("google_play.rtdn", f"{exc}{cause}")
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
    if db.get(StoreNotification, message_id):
        return {"ok": True, "duplicate": True}
    notice = body.get("subscriptionNotification") or body.get("oneTimeProductNotification") or body.get("voidedPurchaseNotification")
    if notice:
        token = notice.get("purchaseToken", "")
        receipt = db.scalar(select(StorePurchase).where(StorePurchase.token_hash == store_billing.token_hash(token)))
        sku = receipt.order.product_id if receipt else notice.get("sku") or notice.get("subscriptionId") or "month"
        try:
            store_billing.verify(db, token, sku)
            if body.get("voidedPurchaseNotification"):
                store_billing.reconcile_voided(db)
        except google.PlayError as exc:
            _store_failure("google_play.rtdn", exc)
            raise unavailable(exc) from exc
        except LocalizedHTTPException as exc:
            # our own refusal of Google's notice changes no rights: the admin hears of it as of the same refusal in verify
            _store_failure("google_play.rtdn", exc)
            raise
    elif not body.get("testNotification"):
        raise error(400, "Неизвестное уведомление.", "Unknown notification.")
    db.add(StoreNotification(message_id=message_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # The same message completed concurrently; entitlement processing is idempotent.
    return {"ok": True}


@router.post("/billing/app-store")
def app_store_notification(payload: AppStoreNoticeIn, db: Session = Depends(get_db)) -> dict:
    # Apple signs the notification itself: its chain is the only sender check
    try:
        return store_billing.notify_apple(db, payload.signedPayload)
    except apple.StoreError as exc:
        signals.failure("app_store.notification", str(exc), alert=exc.retryable)
        raise rejected(exc) from exc
    except LocalizedHTTPException as exc:
        _store_failure("app_store.notification", exc)
        raise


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
    device_id: str | None = Field(default=None, pattern=r"^[0-9A-Za-z-]{8,64}$")
    source: Literal[app_updates.Store, "local"]


@router.post("/visit")
def app_visit(payload: AppVisitIn, request: Request, user: User | None = Depends(optional_user),
              ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    # the app's twin of /auth/metrika-client, on every launch, signed in or not; an admin signed in as the person
    # is not counted, and a launch without an account is nothing without its install. Written in the half-hour batch
    country = geo.country(request)
    if ghost or (user is None and not payload.install_id):
        return {"ok": True}
    visit_id = app_launches.launch(db, user_id=user.id if user else None, install_id=payload.install_id,
                                   device_id=payload.device_id, app_version=version_label(payload.app_version),
                                   appmetrica_id=payload.appmetrica_id, country=country, locale=current_locale(),
                                   source=payload.source)
    return {"ok": True, "visit_id": visit_id}


class VisitTimeIn(BaseModel):
    seconds: int = Field(ge=0, le=86400)
    install_id: str | None = Field(default=None, pattern=INSTALL_ID)


@router.post("/visit/{visit_id}/time")
def app_visit_time(visit_id: int, payload: VisitTimeIn, user: User | None = Depends(optional_user),
                   ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
    # the visit's time on screen so far: the larger count wins, so a repeat or a late request changes nothing;
    # a visit is its install's, or its account's when it has no install
    seconds = None if ghost else app_launches.time_on_screen(db, visit_id, payload.seconds, install_id=payload.install_id,
                                                              user_id=user.id if user else None)
    if seconds is None:
        raise error(404, "Визит не найден.", "Visit not found.")
    return {"ok": True, "duration_seconds": seconds}


class PushTokenIn(BaseModel):
    provider: Literal["rustore", "fcm", "apns"]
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
def app_version(store: app_updates.Store = Query(...), db: Session = Depends(get_db)) -> dict:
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
                    extra: str | None = Header(None, alias="expo-extra-params"),
                    store_header: str | None = Header(None, alias="arcana-store")) -> Response:
    headers = {"expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0"}
    store = app_updates.client_store(store_header, platform)
    # a build gets the JS of its own platform only: an iPhone named Google is a broken build, not a Google one
    if app_updates.PLATFORMS[store] != platform or not app_updates.VERSION.match(runtime) or channel not in app_updates.CHANNELS:
        return Response(status_code=400, headers=headers)
    broken = _structured_list(failed)
    app_updates.record_check(db, client, runtime, channel, current, embedded, broken, fatal or "", app_updates.extra_params(extra))
    update = app_updates.latest(db, runtime, channel, [i.lower() for i in broken], store)
    if update is not None:
        if current and current.lower() == update.id:
            return Response(status_code=204, headers=headers)
        body, kind = app_updates.multipart("manifest", app_updates.manifest(update))
        return Response(content=body, media_type=kind, headers=headers)
    rolled = app_updates.latest_rollback(db, runtime, channel, store)
    if rolled is not None and current and current != embedded:
        body, kind = app_updates.multipart("directive", app_updates.rollback_directive(rolled))
        return Response(content=body, media_type=kind, headers=headers)
    return Response(status_code=204, headers=headers)


@router.get("/updates/files/{key}")
def update_file(key: str, db: Session = Depends(get_db), im: str | None = Header(None, alias="a-im"),
                current: str | None = Header(None, alias="expo-current-update-id"),
                requested: str | None = Header(None, alias="expo-requested-update-id")) -> Response:
    if not app_updates.KEY.match(key):
        return Response(status_code=404)
    # expo-updates asks for a bsdiff patch from the JS it runs (A-IM); 226 and the base's id tell it that this is one
    patch = app_updates.patch_for(db, key, current, requested) if "bsdiff" in (im or "").lower() else None
    data = app_updates.load_file(patch.key) if patch else None
    if patch and data is not None:
        return Response(content=data, status_code=226, media_type="application/octet-stream",
                        headers={"im": "bsdiff", "expo-base-update-id": patch.base_id, "cache-control": "private, no-store"})
    if settings.app_updates_store == "s3":
        return RedirectResponse(app_updates.file_url(key), status_code=302, headers={"cache-control": "private, no-store"})
    data = app_updates.read_file(key)
    if data is None:
        return Response(status_code=404)
    return Response(content=data, media_type="application/octet-stream",
                    headers={"cache-control": "public, max-age=31536000, immutable"})
