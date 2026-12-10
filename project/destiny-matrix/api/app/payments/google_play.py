"""Google owns purchase state; client callbacks and RTDN only trigger a fresh query.

This adapter deliberately does not implement the bank's start/pay-url interface.
No API response or error log contains a purchase token or credential document.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import time
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import quote

from ..config import settings
from ..models import as_utc, utcnow


log = logging.getLogger("arcana.google_play")

# From the server 1 TCP connect to Google in 20 stalled for 12+ s (10.12.2026): a short connect wait and a fresh
# connection answer in a fraction of a second, waiting it out overran the app's 20 s
CONNECT = 3
READ = 15
TRIES = 3
SLOW = 5.0


class PlayError(Exception):
    def __init__(self, message: str, waited: float | None = None):
        super().__init__(message)
        self.waited = waited


@dataclass(frozen=True)
class State:
    state: str
    account_id: str
    profile_id: str
    expires_at: dt.datetime | None = None
    auto_renewing: bool = False
    finalized: bool = False
    linked_token: str | None = None
    # a license tester's purchase: Google charges nothing
    test: bool = False
    # Google's order of this purchase (Orders API) and what the buyer paid in it: minor units, currency, tax
    order_id: str | None = None
    paid: tuple[int, str, int | None] | None = None

    @property
    def access(self) -> bool:
        return (self.state in {"purchased", "active", "grace"} or (self.state == "canceled" and self.expires_at is not None)) and (
            self.expires_at is None or self.expires_at > utcnow())


def enabled() -> bool:
    return bool(settings.google_play_enabled and (settings.google_play_service_account or settings.google_play_credentials))


def mock_enabled() -> bool:
    return settings.google_play_mock and settings.mock_payments and not settings.is_prod


@lru_cache(maxsize=2)
def _credentials(source: str):
    # a path (the developer's machine, play_console) or the key's JSON itself (a server's .env)
    from google.oauth2 import service_account
    scopes = ["https://www.googleapis.com/auth/androidpublisher"]
    if source.lstrip().startswith("{"):
        return service_account.Credentials.from_service_account_info(json.loads(source), scopes=scopes)
    return service_account.Credentials.from_service_account_file(source, scopes=scopes)


@lru_cache(maxsize=1)
def _session():
    import requests
    from requests.adapters import HTTPAdapter
    from urllib3.util.retry import Retry
    session = requests.Session()
    # only a connection that never opened is retried: a request Google has received is never sent twice
    session.mount("https://", HTTPAdapter(max_retries=Retry(total=TRIES - 1, connect=TRIES - 1, read=0, status=0,
                                                            other=0, redirect=0, backoff_factor=0, raise_on_status=False)))
    return session


def _auth_request():
    from google.auth.transport.requests import Request

    class Bounded(Request):
        def __call__(self, url, method="GET", body=None, headers=None, timeout=None, **kwargs):
            return super().__call__(url, method=method, body=body, headers=headers, timeout=(CONNECT, READ), **kwargs)
    return Bounded(_session())


def request(method: str, path: str, body: dict | None = None) -> dict:
    if not enabled():
        raise PlayError("Google Play is not configured")
    started = time.monotonic()
    # the purchase token is in the path: what is logged stops before it
    place = f"{method} {path.split('/tokens/', 1)[0].split('?', 1)[0]}"
    try:
        credential = _credentials(settings.google_play_service_account or settings.google_play_credentials)
        if not credential.valid:
            credential.refresh(_auth_request())
    except Exception as exc:
        # a revoked or broken service-account key: a retry never helps, so it must not read as «could not be reached»
        from ..signals import describe
        raise PlayError(f"Google Play key refused: {describe(exc)}", time.monotonic() - started) from exc
    try:
        url = ("https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
               + quote(settings.google_play_package, safe="") + "/" + path)
        response = _session().request(method, url, json=body, timeout=(CONNECT, READ),
                                      headers={"Authorization": f"Bearer {credential.token}"})
    except Exception as exc:
        waited = time.monotonic() - started
        raise PlayError(f"Google Play could not be reached ({place}): {type(exc).__name__}", waited) from exc
    waited = time.monotonic() - started
    if waited >= SLOW:
        log.warning("Google Play ответил за %.1f с: %s %s", waited, place, response.status_code)
    if response.status_code >= 400:
        try:
            problem = response.json().get("error", {})
            detail = f"{problem.get('status', '')} {str(problem.get('message', ''))[:160]}".strip()
        except Exception:  # quiet: the status is the failure; a body that is not JSON only loses the detail
            detail = ""
        raise PlayError(f"Google Play returned HTTP {response.status_code} ({place}){': ' + detail if detail else ''}", waited)
    try:
        return response.json() if response.content else {}
    except ValueError as exc:
        raise PlayError(f"Google Play returned an invalid response ({place})", waited) from exc


def _date(value: str | None) -> dt.datetime | None:
    return as_utc(dt.datetime.fromisoformat(value.replace("Z", "+00:00"))) if value else None


def verify(product_id: str, token: str) -> State:
    safe_token, sku = quote(token, safe=""), quote(product_id, safe="")
    try:
        if product_id != "month":
            data = request("GET", f"purchases/products/{sku}/tokens/{safe_token}")
            if data.get("quantity", 1) != 1:
                raise PlayError("Only single-quantity purchases are supported")
            state = {0: "purchased", 1: "refunded", 2: "pending"}.get(data.get("purchaseState"))
            if state is None:
                raise PlayError("Unrecognized purchase state")
            return State(state, data.get("obfuscatedExternalAccountId", ""),
                         data.get("obfuscatedExternalProfileId", ""),
                         finalized=data.get("consumptionState") == 1, order_id=data.get("orderId"),
                         test=data.get("purchaseType") == 0)
        data = request("GET", f"purchases/subscriptionsv2/tokens/{safe_token}")
        lines = [line for line in data.get("lineItems", []) if line.get("productId") == product_id]
        if len(lines) != 1:
            raise PlayError("Subscription product does not match")
        line = lines[0]
        states = {"SUBSCRIPTION_STATE_ACTIVE": "active", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD": "grace",
                  "SUBSCRIPTION_STATE_ON_HOLD": "hold", "SUBSCRIPTION_STATE_PAUSED": "paused",
                  "SUBSCRIPTION_STATE_CANCELED": "canceled", "SUBSCRIPTION_STATE_EXPIRED": "expired",
                  "SUBSCRIPTION_STATE_PENDING": "pending", "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED": "refunded"}
        state = states.get(data.get("subscriptionState"))
        expiry = _date(line.get("expiryTime"))
        if state is None or (state in {"active", "grace", "canceled"} and expiry is None):
            raise PlayError("Invalid subscription state or expiry")
        ids = data.get("externalAccountIdentifiers", {})
        return State(state, ids.get("obfuscatedExternalAccountId", ""),
                     ids.get("obfuscatedExternalProfileId", ""), expires_at=expiry,
                     auto_renewing=bool(line.get("autoRenewingPlan", {}).get("autoRenewEnabled")),
                     finalized=data.get("acknowledgementState") == "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
                     linked_token=data.get("linkedPurchaseToken"), order_id=data.get("latestOrderId"),
                     test="testPurchase" in data)
    except (KeyError, ValueError, TypeError) as exc:
        raise PlayError("Invalid Google Play response") from exc


def _minor(money: dict | None) -> int | None:
    if not money:
        return None
    return int(money.get("units") or 0) * 100 + round(int(money.get("nanos") or 0) / 10_000_000)


def paid(order_id: str) -> tuple[int, str, int | None] | None:
    # what the buyer paid, taxes included, in their own currency (Orders API; the service account needs the
    # «View financial data» permission). The purchase check itself carries no amount
    data = request("GET", f"orders/{quote(order_id, safe='')}")
    total = data.get("total") or {}
    if not total.get("currencyCode"):
        return None
    return _minor(total), total["currencyCode"], _minor(data.get("tax"))


def finalize(product_id: str, token: str) -> None:
    sku, safe_token = quote(product_id, safe=""), quote(token, safe="")
    if product_id == "month":
        request("POST", f"purchases/subscriptions/{sku}/tokens/{safe_token}:acknowledge", {})
    else:
        request("POST", f"purchases/products/{sku}/tokens/{safe_token}:consume")


def cancel_renewal(token: str) -> None:
    request("POST", f"purchases/subscriptionsv2/tokens/{quote(token, safe='')}:cancel", {
        "cancellationContext": {"cancellationType": "USER_REQUESTED_STOP_RENEWALS"}})


def voided_tokens() -> set[str]:
    tokens: set[str] = set()
    page = ""
    while True:
        data = request("GET", "purchases/voidedpurchases?type=1&maxResults=1000" +
                       ("&token=" + quote(page, safe="") if page else ""))
        tokens.update(row["purchaseToken"] for row in data.get("voidedPurchases", []) if row.get("purchaseToken"))
        page = data.get("tokenPagination", {}).get("nextPageToken", "")
        if not page:
            return tokens


def authenticate_push(authorization: str | None) -> None:
    if not enabled() or not settings.google_play_rtdn_audience or not settings.google_play_rtdn_email:
        raise PlayError("Google Play notifications are not configured")
    if not authorization or not authorization.startswith("Bearer "):
        raise PlayError("Missing push identity")
    try:
        from google.oauth2 import id_token
        claims = id_token.verify_oauth2_token(authorization[7:], _auth_request(), settings.google_play_rtdn_audience)
        if claims.get("email") != settings.google_play_rtdn_email or claims.get("email_verified") is not True:
            raise ValueError("Wrong push identity")
    except Exception as exc:
        raise PlayError("Invalid push identity") from exc
