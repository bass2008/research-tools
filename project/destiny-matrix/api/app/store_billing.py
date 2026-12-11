"""Native purchase ledger, shared by verification, restore, RTDN and reconciliation."""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import json
import secrets
from dataclasses import replace

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import access, individual_orders, newyear, offers, pricing, products, readings, notifications, signals, sites
from .i18n import current_locale, using_locale
from .config import settings
from .db import begin_write
from .http_errors import LocalizedHTTPException, error
from .models import Entitlement, Payment, StoreNotification, StoreOrder, StorePurchase, Purchase, User, as_utc, iso, utcnow
from .payments import Outcome, Update, app_store as apple, google_play as google

PRODUCTS = {"single": "personal", "pair": "pair", "month": "*"}
INDIVIDUAL = "individual"


# the site's product a Play product sells: `single_ny` is `single`, `individual_1990` an individual order
def base(sku: str) -> str | None:
    if sku in PRODUCTS:
        return sku
    sale = {v: k for k, v in pricing.PLAY_SALE.items()}
    if sku in sale:
        return sale[sku]
    amount = sku.removeprefix(f"{INDIVIDUAL}_")
    return INDIVIDUAL if amount != sku and amount.isdigit() and not amount.startswith("0") else None


def individual(order: StoreOrder) -> bool:
    return base(order.product_id) == INDIVIDUAL


def selling_sku(db: Session, sku: str, store: str = "google") -> str:
    # the App Store has no sale products; Google Play sells the sale's own while it lasts
    return pricing.PLAY_SALE.get(sku, sku) if store != "apple" and newyear.sale(db) else sku


def selling_offer(db: Session, sku: str, store: str = "google") -> str | None:
    return pricing.PLAY_SALE_OFFER if sku == "month" and store != "apple" and newyear.sale(db) else None


def provider(store: str = "google") -> str | None:
    # a stand with the App Store on checks StoreKit's own test purchases; without it the iPhone gets the mock too
    if store == "apple" and apple.enabled():
        return "app_store"
    if google.mock_enabled():
        return "mock"
    if store == "apple":
        return None
    return "google_play" if google.enabled() else None


# where the purchase was made, for the ledger, the admin and the letters
STORES = {"google_play": ("google_play", "Google Play"), "app_store": ("app_store", "App Store"), "mock": ("google_play", "Google Play")}


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def order_body(order: StoreOrder) -> dict:
    return {"order_id": order.id, "product_id": order.product_id, "offer": order.purchase.body().get("offer"),
            "provider": order.provider, "obfuscated_account_id": order.account_id, "obfuscated_profile_id": order.id,
            "app_account_token": apple.account_token(order.id), "reading_id": order.purchase.reading_id}


def _account(uid: int) -> str:
    return hmac.new(settings.jwt_secret.encode(), f"google:{uid}".encode(), hashlib.sha256).hexdigest()


def _unavailable():
    return error(503, "Покупки в магазине приложений пока недоступны.", "In-app purchases are not available yet.")


def create_order(db: Session, user: User, sku: str, reading_id: int | None, inputs: dict | None,
                 store: str = "google") -> dict:
    mode = provider(store)
    if mode is None:
        raise _unavailable()
    channel = "app_store" if store == "apple" else "google_play"
    if sku not in PRODUCTS:
        raise error(400, "Неизвестный товар.", "Unknown product.")
    store_sku, offer = selling_sku(db, sku, store), selling_offer(db, sku, store)
    uid = user.id
    begin_write(db)
    user = db.get(User, uid, populate_existing=True)
    if user.deletion_requested_at or user.deleted_at:
        raise error(403, "Аккаунт ожидает удаления.", "The account is scheduled for deletion.")
    row = None
    if sku != "month":
        product = products.get(PRODUCTS[sku])
        row = readings.own(db, user, reading_id, product.code) if reading_id else readings.create(
            db, user, product, inputs or {}, limited=False)
    elif reading_id is not None or inputs:
        raise error(400, "Подписка не привязана к одной дате.", "A subscription is not tied to one date.")
    body = {"id": sku, "name": sku, "products": [PRODUCTS[sku]], "per_reading": sku != "month",
            "store_unlimited": sku == "month", "channel": channel, "currency": "EUR",
            "period_days": None, "auto_renewing": sku == "month", "amount_confirmed": mode == "mock",
            "site_origin": sites.current().origin, "locale": current_locale(),
            **({"store_product": store_sku} if store_sku != sku else {}), **({"offer": offer} if offer else {})}
    if access.covering(access.active_rights(db, user), body, row):
        raise error(409, "Этот доступ уже открыт.", "This access is already available.")
    # Retry of the same checkout reuses its immutable subject; two different dates get distinct profiles.
    existing = db.scalars(select(StoreOrder).join(Purchase).where(StoreOrder.user_id == uid,
        StoreOrder.product_id == store_sku, StoreOrder.provider == mode, Purchase.paid_at.is_(None),
        Purchase.reading_id == (row.id if row else None)).order_by(StoreOrder.created_at.desc())).first()
    if existing:
        receipt = db.scalar(select(StorePurchase).where(StorePurchase.order_id == existing.id))
        if (receipt is None or receipt.state == "pending") and existing.purchase.body().get("offer") == body.get("offer"):
            db.commit()
            return order_body(existing)
    # Real prices come from Play; zero here means unconfirmed, never a fabricated RUB conversion.
    amount = _mock_amount(db, store_sku, offer) if mode == "mock" else 0
    purchase = Purchase(user_id=uid, offer_id=sku, offer_body=json.dumps(body),
                        reading_id=row.id if row else None, amount=amount, currency="EUR", channel=channel)
    db.add(purchase); db.flush()
    order = StoreOrder(id=secrets.token_hex(24), user_id=uid, purchase_id=purchase.id,
                      product_id=store_sku, provider=mode, account_id=_account(uid))
    db.add(order); db.commit()
    return order_body(order)


def _mock_amount(db: Session, store_sku: str, offer: str | None = None) -> int:
    # the test store charges what the real one would: the product's euros (pricing.play_products)
    row = next(p for p in pricing.play_products(db) if p["sku"] == store_sku)
    return 100 * (pricing.euros(row["sale_offer"]["price"]) if offer else row["eur"])


# an individual order paid through the app's store (Google Play, the App Store): counted as the site counts it, the
# product is the one of its total (`individual_<sum>`); once the store confirms it, the order is paid as after the bank
# (settle)
def create_individual_order(db: Session, user: User, payload: "individual_orders.OrderIn", store: str = "google") -> dict:
    mode = provider(store)
    if mode is None:
        raise _unavailable()
    channel = "app_store" if store == "apple" else "google_play"
    order = individual_orders.order_of(payload)
    if len(order["readings"]) > pricing.APP_MAX_ORDER:
        raise error(422, f"В приложении в заказе не больше {pricing.APP_MAX_ORDER} разборов.",
                    f"An order in the app has at most {pricing.APP_MAX_ORDER} readings.")
    uid = user.id
    begin_write(db)
    user = db.get(User, uid, populate_existing=True)
    if user.deletion_requested_at or user.deleted_at:
        raise error(403, "Аккаунт ожидает удаления.", "The account is scheduled for deletion.")
    quote = pricing.quote(db, order, user, user)
    if payload.expected_total is not None and payload.expected_total != quote["total"]:
        db.rollback()
        raise LocalizedHTTPException(409, code="price_changed", detail=lambda: (
            "The price has changed. Check the amount and press Pay again." if current_locale() == "en"
            else "Цена изменилась. Проверьте сумму и нажмите «Оплатить» ещё раз."))
    sku = f"{INDIVIDUAL}_{quote['total']}"
    if sku not in {p["sku"] for p in pricing.play_products(db)}:
        raise error(409, "Такой заказ в приложении пока не оплатить.", "This order cannot be paid in the app yet.")
    fingerprint = individual_orders.fingerprint(order)
    existing = db.scalars(select(StoreOrder).join(Purchase).where(StoreOrder.user_id == uid, StoreOrder.product_id == sku,
        StoreOrder.provider == mode, Purchase.paid_at.is_(None)).order_by(StoreOrder.created_at.desc())).all()
    for row in existing:
        receipt = db.scalar(select(StorePurchase).where(StorePurchase.order_id == row.id))
        if row.purchase.body().get("fingerprint") == fingerprint and (receipt is None or receipt.state == "pending"):
            db.commit()
            return order_body(row)
    offer = offers.get(db, individual_orders.OFFER_ID)
    locale = current_locale()
    name = individual_orders.title(order["cart"], locale)
    body = {**offer.body(), "kind": individual_orders.OFFER_ID, "name": name, "display_name": name, "per_reading": False,
            "price": quote["total"] * 100, "discount": quote["discount"] * 100, "order": order, "fingerprint": fingerprint,
            "locale": locale, "site_origin": sites.current().origin, "channel": channel, "store_product": sku,
            "currency": "EUR", "amount_confirmed": mode == "mock"}
    purchase = Purchase(user_id=uid, offer_id=offer.id, offer_body=json.dumps(body, ensure_ascii=False), reading_id=None,
                        amount=_mock_amount(db, sku) if mode == "mock" else 0, currency="EUR", channel=channel)
    db.add(purchase); db.flush()
    play = StoreOrder(id=secrets.token_hex(24), user_id=uid, purchase_id=purchase.id, product_id=sku, provider=mode,
                     account_id=_account(uid))
    db.add(play); db.commit()
    return {**order_body(play), "amount": quote["total"]}


def mock_state(receipt: StorePurchase) -> google.State:
    data = json.loads(receipt.mock_snapshot or "{}")
    expiry = dt.datetime.fromisoformat(data["expires_at"]) if data.get("expires_at") else None
    return google.State(data.get("state", "pending"), receipt.order.account_id, receipt.order.id,
                        expires_at=as_utc(expiry) if expiry else None,
                        auto_renewing=bool(data.get("auto_renewing")), finalized=receipt.finalized)


def result(db: Session, receipt: StorePurchase) -> dict:
    order = receipt.order
    right = db.scalar(select(Entitlement).where(Entitlement.purchase_id == order.purchase_id))
    user = db.get(User, order.user_id)
    # an individual order opens no right: it is paid, and its readings are being written
    opened = (order.purchase.paid_at is not None and order.purchase.refunded_at is None) if individual(order) else bool(
        right and right.active())
    return {"order_id": order.id, "reading_id": order.purchase.reading_id, "product_id": order.product_id,
            "state": receipt.state, "access": opened and not user.deletion_requested_at and not user.deleted_at,
            "expires_at": iso(receipt.expires_at), "auto_renewing": receipt.auto_renewing,
            "finalized": receipt.finalized}


def _record_paid(db: Session, order: StoreOrder, state: google.State | apple.State) -> None:
    # what the buyer really paid, once the store says it: the order and its payment keep it instead of the zero
    # «not confirmed» (the admin's letter and table show it)
    purchase, body = order.purchase, order.purchase.body()
    if not state.paid or body.get("amount_confirmed"):
        return
    purchase.amount, purchase.currency = state.paid[0], state.paid[1]
    purchase.offer_body = json.dumps({**body, "amount_confirmed": True, "tax": state.paid[2]}, ensure_ascii=False)
    payment = db.scalar(select(Payment).where(Payment.purchase_id == purchase.id))
    if payment is not None:
        payment.amount = purchase.amount


def _mark_test(order: StoreOrder, state: google.State | apple.State) -> None:
    # Google names a license tester's purchase (purchaseType 0): the admin's table and totals must not count it as money
    body = order.purchase.body()
    if getattr(state, "test", False) and not body.get("test"):
        order.purchase.offer_body = json.dumps({**body, "test": True}, ensure_ascii=False)


def _google_paid(state: google.State, order: StoreOrder) -> google.State:
    # Google's purchase check carries no amount: the order it names does, asked once per purchase
    if order.provider != "google_play" or not state.access or not state.order_id or order.purchase.body().get("amount_confirmed"):
        return state
    try:
        return replace(state, paid=google.paid(state.order_id))
    except google.PlayError as exc:
        signals.failure("google_play.amount", str(exc), waited=exc.waited)
        return state


def _individual_state(db: Session, receipt: StorePurchase, state: google.State) -> None:
    order = receipt.order
    _record_paid(db, order, state)
    _mark_test(order, state)
    receipt.state = "refunded" if order.purchase.refunded_at or state.state == "refunded" else state.state
    receipt.expires_at, receipt.auto_renewing, receipt.checked_at = None, False, utcnow()
    receipt.finalized = receipt.finalized or state.finalized
    payment = db.scalar(select(Payment).where(Payment.purchase_id == order.purchase_id))
    if payment is None:
        ledger = STORES[order.provider][0]
        payment = Payment(user_id=order.user_id, purchase_id=order.purchase_id, amount=order.purchase.amount, provider=ledger,
                          external_id=("as-" if ledger == "app_store" else "gp-") + receipt.token_hash[:60], order_id=order.id,
                          status=receipt.state.upper())
        db.add(payment)
    elif payment.paid_at is None:
        payment.status = receipt.state.upper()
    db.flush()


# a paid individual order goes the bank's way (routers.payments.apply): its requests are written once, the admin hears
# of it, a refund marks the order. Called after the receipt is committed, before Google consumes it
def settle(db: Session, receipt: StorePurchase) -> None:
    if not individual(receipt.order):
        return
    from .routers import payments as pay
    payment = db.scalar(select(Payment).where(Payment.purchase_id == receipt.order.purchase_id))
    outcome = {"purchased": Outcome.PAID, "refunded": Outcome.REFUNDED}.get(receipt.state)
    if payment is not None and outcome is not None:
        pay.apply(db, payment, Update(payment.external_id, receipt.order.id, outcome, receipt.state.upper()))


def apply_state(db: Session, receipt: StorePurchase, state: google.State | apple.State) -> list[int]:
    if individual(receipt.order):
        _individual_state(db, receipt, state)
        return []
    _record_paid(db, receipt.order, state)
    _mark_test(receipt.order, state)
    order, now = receipt.order, utcnow()
    ledger, store = STORES[order.provider]
    user = db.get(User, order.user_id)
    right = db.scalar(select(Entitlement).where(Entitlement.purchase_id == order.purchase_id))
    first_grant = right is None
    entitled = state.access and not user.deleted_at and not order.purchase.refunded_at
    if entitled:
        if right is None:
            right = Entitlement(user_id=order.user_id, purchase_id=order.purchase_id,
                products=json.dumps([PRODUCTS[base(order.product_id)]]), per_reading=order.product_id != "month",
                store_unlimited=order.product_id == "month", reading_id=order.purchase.reading_id,
                starts_at=now, expires_at=state.expires_at, note=store)
            db.add(right)
        else:
            right.revoked_at, right.expires_at = None, state.expires_at
        order.purchase.paid_at = order.purchase.paid_at or now
    elif right is not None:
        right.revoked_at = right.revoked_at or now
    if state.state == "refunded":
        order.purchase.refunded_at = order.purchase.refunded_at or now
    receipt.state, receipt.expires_at = ("refunded" if order.purchase.refunded_at else state.state), state.expires_at
    receipt.auto_renewing, receipt.checked_at = state.auto_renewing, now
    receipt.finalized = receipt.finalized or state.finalized
    payment = db.scalar(select(Payment).where(Payment.purchase_id == order.purchase_id))
    if payment is None:
        payment = Payment(user_id=order.user_id, purchase_id=order.purchase_id, amount=order.purchase.amount,
                          provider=ledger, external_id=("as-" if ledger == "app_store" else "gp-") + receipt.token_hash[:60],
                          order_id=order.id)
        db.add(payment)
    payment.status = state.state.upper()
    payment.paid_at, payment.refunded_at = order.purchase.paid_at, order.purchase.refunded_at
    # A replacement token may only retire the same Arcana account's previous subscription.
    if state.linked_token:
        old = db.scalar(select(StorePurchase).where(StorePurchase.token_hash == token_hash(state.linked_token)))
        if old and old.id != receipt.id:
            if old.order.user_id != order.user_id:
                raise error(409, "Покупка связана с другим аккаунтом.", "The purchase belongs to another account.")
            previous = db.scalar(select(Entitlement).where(Entitlement.purchase_id == old.order.purchase_id))
            if previous:
                previous.revoked_at = now
            old.state, old.auto_renewing = "replaced", False
    # Apple lets no server stop a renewal: the deletion letter tells the person how to do it on the iPhone
    if user.deletion_requested_at and order.product_id == "month" and state.auto_renewing and order.provider != "app_store":
        receipt.cancellation_pending = True
    db.flush()
    ids: list[int] = []
    if entitled and first_grant:
        # the admin hears of every paid purchase, as of the bank's (routers/payments.py _admin_paid)
        from .routers import payments as pay
        ids += pay._admin_paid(db, payment, order.purchase, test=getattr(state, "test", False))
    if entitled and first_grant and not user.deletion_requested_at:
        body = order.purchase.body()
        site = sites.find(body.get("site_origin"))
        if site:
            with sites.using_site(site), using_locale(body.get("locale", "ru")):
                ids += notifications.grant_event(db, user, right, order.purchase.reading, paid=True, payment_id=payment.id,
                    extra={"app_store" if ledger == "app_store" else "google_play": True, "auto_renewing": state.auto_renewing})
    return ids


def verify(db: Session, token: str, sku: str, user_id: int | None = None, order_id: str | None = None) -> dict:
    if base(sku) is None or not 1 <= len(token) <= 4096:
        raise error(400, "Некорректная покупка.", "Invalid purchase.")
    # Serialize query + apply, so two workers cannot apply an older query after a newer one.
    begin_write(db)
    receipt = db.scalar(select(StorePurchase).where(StorePurchase.token_hash == token_hash(token)))
    if receipt:
        order = receipt.order
        if (user_id is not None and order.user_id != user_id) or (order_id and order.id != order_id) or order.product_id != sku:
            raise error(409, "Покупка связана с другим заказом.", "The purchase belongs to another order.")
        if order.provider == "app_store":
            raise error(400, "Покупка App Store проверяется по подписанной транзакции.", "An App Store purchase is checked by its signed transaction.")
        if order.provider == "mock":
            if not google.mock_enabled():
                raise error(503, "Тестовая оплата выключена.", "Test billing is disabled.")
            state = mock_state(receipt)
        else:
            state = google.verify(sku, token)
    else:
        state = google.verify(sku, token)
        order = db.get(StoreOrder, order_id or state.profile_id)
        if not order or order.provider != "google_play" or order.product_id != sku or (user_id is not None and order.user_id != user_id):
            raise error(409, "Заказ покупки не найден.", "The purchase order was not found.")
        if db.scalar(select(StorePurchase.id).where(StorePurchase.order_id == order.id)):
            raise error(409, "Заказ уже связан с покупкой.", "The order already has a purchase.")
        receipt = StorePurchase(order=order, order_id=order.id, token_hash=token_hash(token), token=token)
        db.add(receipt)
    if not state.account_id or state.account_id != order.account_id or state.profile_id != order.id:
        raise error(409, "Покупка не соответствует аккаунту и заказу.", "Purchase account or order does not match.")
    state = _google_paid(state, order)
    mail_ids = apply_state(db, receipt, state)
    db.commit()  # Rights MUST be durable before consumption/acknowledgment.
    settle(db, receipt)
    if state.access and not receipt.finalized:
        try:
            if order.provider == "google_play":
                google.finalize(sku, token)
            receipt.finalized = True
            db.commit()
        except google.PlayError as exc:
            # Reconciliation and restore retry; access remains the already committed result.
            # Google refunds a purchase left unacknowledged for three days: the admin must know
            db.rollback()
            signals.failure("google_play.finalize", str(exc), waited=exc.waited, alert=True)
    if receipt.cancellation_pending:
        cancel(db, receipt)
    if mail_ids:
        notifications.deliver_emails(db, mail_ids)
    return result(db, receipt)


def simulate(db: Session, user: User, order_id: str, state: str) -> dict:
    if not google.mock_enabled():
        raise error(404, "Не найдено.", "Not found.")
    uid = user.id
    begin_write(db)
    order = db.get(StoreOrder, order_id)
    if not order or order.user_id != uid or order.provider != "mock":
        raise error(404, "Заказ не найден.", "Order not found.")
    if state not in {"purchased", "pending", "canceled", "refunded", "renewed", "grace", "hold", "expired"}:
        raise error(400, "Неизвестное состояние.", "Unknown state.")
    if order.product_id != "month" and state in {"renewed", "grace", "hold", "expired"}:
        raise error(400, "Это не подписка.", "This is not a subscription.")
    receipt = db.scalar(select(StorePurchase).where(StorePurchase.order_id == order.id))
    if receipt is None:
        token = "mock-" + secrets.token_urlsafe(48)
        receipt = StorePurchase(order_id=order.id, token=token, token_hash=token_hash(token), finalized=False)
        db.add(receipt)
    subscription = order.product_id == "month"
    expiry = as_utc(receipt.expires_at) if receipt.expires_at else utcnow() + dt.timedelta(days=90)
    if state == "renewed":
        expiry = max(expiry, utcnow()) + dt.timedelta(days=90)
    if state == "expired":
        expiry = utcnow() - dt.timedelta(seconds=1)
    normalized = "active" if subscription and state in {"purchased", "renewed"} else state
    receipt.mock_snapshot = json.dumps({"state": normalized, "expires_at": iso(expiry) if subscription else None,
        "auto_renewing": subscription and state not in {"canceled", "refunded", "expired"}})
    db.commit()
    token, sku = receipt.token, order.product_id
    return {**verify(db, token, sku, uid, order_id), "purchase_token": token}


def cancel(db: Session, receipt: StorePurchase) -> bool:
    """Durable flag survives outages. A successful cancellation never re-enables renewal."""
    try:
        if receipt.order.provider == "google_play":
            current = google.verify(receipt.order.product_id, receipt.token)
            if current.auto_renewing:
                google.cancel_renewal(receipt.token)
                current = google.verify(receipt.order.product_id, receipt.token)
            if current.auto_renewing:
                signals.failure("google_play.cancel", "Google оставил автопродление включённым", alert=True)
                return False
            receipt.auto_renewing = False
        else:
            if not google.mock_enabled():
                return False
            data = json.loads(receipt.mock_snapshot or "{}")
            data["auto_renewing"] = False
            if data.get("state") in {"active", "grace"}:
                data["state"] = "canceled"
            receipt.mock_snapshot = json.dumps(data)
            receipt.auto_renewing = False
        receipt.cancellation_pending = False
        receipt.cancellation_completed_at = utcnow()
        db.commit()
        return True
    except google.PlayError as exc:
        db.rollback()
        signals.failure("google_play.cancel", str(exc), waited=exc.waited, alert=True)
        return False


# a purchase in these states changes no more: Google is not asked about it again
SETTLED_STATES = ("refunded", "expired")


def reconcile(db: Session) -> dict:
    # every 5 minutes (app.sweep): a blip in the network to Google mends by the next run, so a failure is logged here and
    # the admin hears of it only after half an hour of failing (signals.job_outcome)
    enabled, voided, failed_reason = google.enabled(), None, None
    if enabled:
        try:
            voided = reconcile_voided(db)
        except google.PlayError as exc:
            db.rollback()
            failed_reason = f"возвраты: {exc}"
            signals.failure("google_play.reconcile", failed_reason, waited=exc.waited)
    # a confirmed one-time purchase changes only by a refund, and the voided list above catches that
    rows = [(r.token, r.order.product_id) for r in db.scalars(
        select(StorePurchase).join(StoreOrder).where(
            StoreOrder.provider != "app_store", StorePurchase.state.not_in(SETTLED_STATES),
            or_(StorePurchase.finalized.is_(False), StoreOrder.product_id == "month")))]
    checked = failed = 0
    for token, sku in rows:
        try:
            verify(db, token, sku)
            checked += 1
        except google.PlayError as exc:
            db.rollback()
            failed += 1
            failed_reason = str(exc)
            signals.failure("google_play.reconcile", failed_reason, waited=exc.waited)
        except LocalizedHTTPException as exc:
            db.rollback()
            failed += 1
            if exc.status_code >= 500:
                failed_reason = f"HTTP {exc.status_code}: {exc.detail}"
            signals.failure("google_play.reconcile", f"HTTP {exc.status_code}: {exc.detail}")
        except Exception as exc:
            db.rollback()
            failed += 1
            # our own code failing, not the network: it repeats every run, so the admin hears of it at once
            signals.failure("google_play.reconcile", signals.describe(exc), alert=True, exc=exc)
    signals.job_outcome("google_play.reconcile", failed_reason, asked=enabled or bool(rows))
    return {"enabled": enabled, "voided": voided, "checked": checked, "failed": failed}


def reconcile_voided(db: Session) -> int:
    hashes = {token_hash(token) for token in google.voided_tokens()}
    if not hashes:
        return 0
    begin_write(db)
    rows = db.scalars(select(StorePurchase).where(StorePurchase.token_hash.in_(hashes))).all()
    for row in rows:
        # A subscription token spans renewal orders: a voided historical charge must not
        # revoke a later paid period. subscriptionsv2 remains authoritative for subscriptions.
        if row.order.provider == "google_play" and row.order.product_id != "month":
            apply_state(db, row, google.State("refunded", row.order.account_id, row.order.id,
                                               expires_at=row.expires_at, finalized=row.finalized))
    db.commit()
    for row in rows:
        settle(db, row)
    return len(rows)


def _apple_order(db: Session, tx, order_id: str | None) -> StoreOrder | None:
    if order_id:
        return db.get(StoreOrder, order_id)
    token = (tx.appAccountToken or "").replace("-", "").lower()
    if len(token) != 32:
        return None
    return db.scalar(select(StoreOrder).where(StoreOrder.id.startswith(token), StoreOrder.provider == "app_store"))


def verify_apple(db: Session, signed: str, sku: str, user_id: int | None = None, order_id: str | None = None) -> dict:
    if base(sku) is None or not 1 <= len(signed) <= 16384:
        raise error(400, "Некорректная покупка.", "Invalid purchase.")
    tx = apple.transaction(signed)
    if tx.productId != sku or apple.subscription(tx) != (sku == "month"):
        raise error(409, "Покупка не соответствует товару.", "The purchase does not match the product.")
    key = apple.receipt_key(tx)
    begin_write(db)
    receipt = db.scalar(select(StorePurchase).where(StorePurchase.token_hash == token_hash(key)))
    order = receipt.order if receipt else _apple_order(db, tx, order_id)
    if (not order or order.provider != "app_store" or order.product_id != sku
            or (user_id is not None and order.user_id != user_id) or (receipt is None and order_id and order.id != order_id)):
        raise error(409, "Заказ покупки не найден.", "The purchase order was not found.")
    if tx.appAccountToken != apple.account_token(order.id):
        raise error(409, "Покупка не соответствует аккаунту и заказу.", "Purchase account or order does not match.")
    if receipt is None:
        if db.scalar(select(StorePurchase.id).where(StorePurchase.order_id == order.id)):
            raise error(409, "Заказ уже связан с покупкой.", "The order already has a purchase.")
        receipt = StorePurchase(order=order, order_id=order.id, token_hash=token_hash(key), token=key)
        db.add(receipt)
    elif apple.subscription(tx) and not tx.revocationDate and receipt.expires_at and apple.state(tx).expires_at < as_utc(receipt.expires_at):
        # a restore may bring an older renewal of the same subscription: it never shortens a known period
        db.commit()
        return result(db, receipt)
    mail_ids = apply_state(db, receipt, apple.state(tx, auto_renewing=receipt.auto_renewing if receipt.checked_at else None))
    db.commit()
    settle(db, receipt)
    if mail_ids:
        notifications.deliver_emails(db, mail_ids)
    return result(db, receipt)


# App Store Server Notifications v2: what changed is in the signed transaction and renewal info they carry
APPLE_IGNORED = {"TEST", "CONSUMPTION_REQUEST", "REFUND_DECLINED", "PRICE_INCREASE", "OFFER_REDEEMED", "RENEWAL_EXTENSION",
                 "METADATA_UPDATE", "EXTERNAL_PURCHASE_TOKEN", "RESCIND_CONSENT", "MIGRATION", "PRICE_CHANGE"}


def notify_apple(db: Session, signed_payload: str) -> dict:
    body = apple.notification(signed_payload)
    kind = body.rawNotificationType or ""
    message_id = f"as-{body.notificationUUID}"
    if not body.notificationUUID or db.get(StoreNotification, message_id):
        return {"ok": True, "duplicate": bool(body.notificationUUID)}
    data = body.data
    if kind not in APPLE_IGNORED and data and data.signedTransactionInfo:
        tx = apple.transaction(data.signedTransactionInfo)
        info = apple.renewal(data.signedRenewalInfo) if data.signedRenewalInfo else None
        begin_write(db)
        receipt = db.scalar(select(StorePurchase).where(StorePurchase.token_hash == token_hash(apple.receipt_key(tx))))
        # a purchase the app has not reported yet: its own verification will record it
        if receipt is not None and receipt.order.product_id == tx.productId:
            mail_ids = apply_state(db, receipt, apple.state(tx, info, receipt.auto_renewing))
            db.add(StoreNotification(message_id=message_id))
            db.commit()
            settle(db, receipt)
            if mail_ids:
                notifications.deliver_emails(db, mail_ids)
            return {"ok": True}
    db.add(StoreNotification(message_id=message_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    return {"ok": True}
