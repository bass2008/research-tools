# App Store: the app sends StoreKit 2's signed transaction (JWS); Apple's own library checks the chain up to Apple Root
# CA - G3. Apple has no server-side consume or acknowledge: the app finishes the transaction once this server answered.
from __future__ import annotations

import base64
import datetime as dt
import json
import uuid
from dataclasses import dataclass, replace
from functools import lru_cache
from pathlib import Path

from appstoreserverlibrary.models.Environment import Environment
from appstoreserverlibrary.models.JWSRenewalInfoDecodedPayload import JWSRenewalInfoDecodedPayload
from appstoreserverlibrary.models.JWSTransactionDecodedPayload import JWSTransactionDecodedPayload
from appstoreserverlibrary.models.ResponseBodyV2DecodedPayload import ResponseBodyV2DecodedPayload
from appstoreserverlibrary.models.Type import Type
from appstoreserverlibrary.signed_data_verifier import SignedDataVerifier, VerificationException, VerificationStatus

from ..config import settings
from ..models import utcnow

ROOT = Path(__file__).with_name("certs") / "AppleRootCA-G3.cer"


class StoreError(Exception):
    def __init__(self, message: str, retryable: bool = False):
        super().__init__(message)
        self.retryable = retryable


@dataclass(frozen=True)
class State:
    state: str
    expires_at: dt.datetime | None = None
    auto_renewing: bool = False
    finalized: bool = True
    linked_token: str | None = None
    # what the buyer paid, taxes included, in their own currency: minor units, currency, tax (Apple gives none)
    paid: tuple[int, str, int | None] | None = None

    @property
    def access(self) -> bool:
        return (self.state in {"purchased", "active", "grace"} or (self.state == "canceled" and self.expires_at is not None)) and (
            self.expires_at is None or self.expires_at > utcnow())


def enabled() -> bool:
    return settings.app_store_enabled


def xcode() -> bool:
    return settings.app_store_xcode and not settings.is_prod


def account_token(order_id: str) -> str:
    # StoreKit's appAccountToken is a UUID: the order's first 128 bits, so a transaction names the order it pays
    return str(uuid.UUID(hex=order_id[:32]))


def receipt_key(transaction: JWSTransactionDecodedPayload) -> str:
    # a subscription keeps its originalTransactionId across renewals; a consumable's equals its own id
    environment = transaction.rawEnvironment or "Production"
    if environment == "Production":
        return f"apple:{transaction.originalTransactionId}"
    # Xcode's StoreKit file counts transactions from 0 again after a reset: there an id is unique with its order only
    if environment == "Xcode":
        return f"apple:xcode:{transaction.appAccountToken}:{transaction.originalTransactionId}"
    return f"apple:{environment.lower()}:{transaction.originalTransactionId}"


def roots() -> list[bytes]:
    return [ROOT.read_bytes()]


@lru_cache(maxsize=4)
def _verifier(environment: Environment, bundle_id: str, app_apple_id: int | None, online: bool) -> SignedDataVerifier:
    return SignedDataVerifier(roots(), online, environment, bundle_id, app_apple_id)


def _environment(signed: str) -> Environment:
    # read unverified only to pick the verifier; the verifier itself then requires this same environment
    try:
        payload = json.loads(base64.urlsafe_b64decode(signed.split(".")[1] + "=="))
        raw = payload.get("environment") or (payload.get("data") or {}).get("environment")
        environment = Environment(raw)
    except Exception:
        raise StoreError("Not an App Store signed object") from None
    if environment == Environment.PRODUCTION and settings.app_store_app_apple_id is None:
        raise StoreError("Production App Store transactions need app_store_app_apple_id")
    if environment == Environment.XCODE and not xcode():
        raise StoreError("Xcode StoreKit transactions are not accepted here")
    if environment not in {Environment.PRODUCTION, Environment.SANDBOX, Environment.XCODE}:
        raise StoreError("Unsupported App Store environment")
    return environment


def _decode(signed: str, method: str):
    if not enabled():
        raise StoreError("App Store is not configured")
    verifier = _verifier(_environment(signed), settings.app_store_bundle_id, settings.app_store_app_apple_id,
                         settings.app_store_online_checks)
    try:
        return getattr(verifier, method)(signed)
    except VerificationException as exc:
        raise StoreError(f"App Store signature rejected: {exc.status.name}",
                         retryable=exc.status == VerificationStatus.RETRYABLE_VERIFICATION_FAILURE) from None
    except Exception:
        raise StoreError("Invalid App Store signed object") from None


def transaction(signed: str) -> JWSTransactionDecodedPayload:
    return _decode(signed, "verify_and_decode_signed_transaction")


def renewal(signed: str) -> JWSRenewalInfoDecodedPayload:
    return _decode(signed, "verify_and_decode_renewal_info")


def notification(signed: str) -> ResponseBodyV2DecodedPayload:
    return _decode(signed, "verify_and_decode_notification")


def _date(ms: int | None) -> dt.datetime | None:
    return dt.datetime.fromtimestamp(ms / 1000, tz=dt.timezone.utc) if ms else None


def subscription(tx: JWSTransactionDecodedPayload) -> bool:
    return tx.type == Type.AUTO_RENEWABLE_SUBSCRIPTION


def _paid(tx: JWSTransactionDecodedPayload) -> tuple[int, str, int | None] | None:
    # the transaction's price is in milliunits of its currency
    return (round(tx.price / 10), tx.currency, None) if tx.price is not None and tx.currency else None


def state(tx: JWSTransactionDecodedPayload, info: JWSRenewalInfoDecodedPayload | None = None,
          auto_renewing: bool | None = None) -> State:
    return replace(_state(tx, info, auto_renewing), paid=_paid(tx))


def _state(tx: JWSTransactionDecodedPayload, info: JWSRenewalInfoDecodedPayload | None = None,
           auto_renewing: bool | None = None) -> State:
    if tx.revocationDate:
        return State("refunded", _date(tx.expiresDate), False)
    if not subscription(tx):
        if tx.type != Type.CONSUMABLE or (tx.quantity or 1) != 1:
            raise StoreError("Only single consumables and the auto-renewable subscription are sold")
        return State("purchased")
    expires = _date(tx.expiresDate)
    if expires is None:
        raise StoreError("A subscription transaction without expiry")
    renewing = (info.autoRenewStatus == 1) if info and info.autoRenewStatus is not None else (
        auto_renewing if auto_renewing is not None else True)
    if expires > utcnow():
        return State("active" if renewing else "canceled", expires, renewing)
    grace = _date(info.gracePeriodExpiresDate) if info else None
    if grace and grace > utcnow():
        return State("grace", grace, renewing)
    if info and info.isInBillingRetryPeriod:
        return State("hold", expires, renewing)
    return State("expired", expires, False)
