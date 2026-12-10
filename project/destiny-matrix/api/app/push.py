from __future__ import annotations

import http.client
import json
import logging
import threading
import time
import urllib.error
import urllib.request

import httpx
import jwt

from sqlalchemy import event, select
from sqlalchemy.orm import Session

from .config import settings
from .db import SessionLocal
from .models import NotificationDelivery, PushToken

log = logging.getLogger("arcana.push")
RUSTORE_URL = "https://vkpns.rustore.ru/v1/projects/{project}/messages:send"
FCM_URL = "https://fcm.googleapis.com/v1/projects/{project}/messages:send"
FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
APNS_URL = {"production": "https://api.push.apple.com", "sandbox": "https://api.sandbox.push.apple.com"}
KEY = "arcana_push"
SENT, GONE, FAILED = "sent", "gone", "failed"


def apns_configured() -> bool:
    return bool(settings.apns_key and settings.apns_key_id and settings.apns_team_id)


def configured() -> bool:
    return bool(settings.rustore_push_projects or settings.fcm_service_account or apns_configured())


# notifications.emit calls it inside the event's transaction: the pushes leave after its commit
def queue(db: Session, ids: list[int]) -> None:
    if ids and configured():
        db.info.setdefault(KEY, []).extend(ids)


@event.listens_for(Session, "after_commit")
def _committed(db: Session) -> None:
    ids = db.info.pop(KEY, None)
    if ids:
        start(ids)


@event.listens_for(Session, "after_rollback")
def _rolled_back(db: Session) -> None:
    db.info.pop(KEY, None)


def _refused(service: str, reason: str, *, alert: bool = False) -> None:
    # a push that did not go: a broken key refuses every phone and goes to the admin, a single refusal to Hawk
    from . import signals
    signals.failure("push", f"{service}: {reason}", alert=alert)


def start(ids: list[int]) -> None:
    threading.Thread(target=deliver, args=(ids,), daemon=True, name="push").start()


def _post(url: str, bearer: str, message: dict) -> tuple[int, str]:
    started = time.monotonic()
    body = json.dumps({"message": message}, ensure_ascii=False).encode()
    req = urllib.request.Request(url, data=body, method="POST",
                                 headers={"Authorization": f"Bearer {bearer}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            return res.status, ""
    except urllib.error.HTTPError as e:
        return e.code, e.read()[:1000].decode(errors="replace")
    except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException) as e:
        # a dropped connection (RemoteDisconnected) is no reason to lose the rest of the batch
        return 0, f"{type(e).__name__}: {e} (ждали {time.monotonic() - started:.1f} с)"


def rustore(project: str, key: str, token: str, title: str, text: str, link: str) -> str:
    notification = {"title": title, "body": text}
    android = {**notification, "click_action": link, "click_action_type": 1}
    status, detail = _post(RUSTORE_URL.format(project=project), key,
                           {"token": token, "notification": notification, "android": {"notification": android}})
    if status == 200:
        return SENT
    # NOT_FOUND: the token expired or was deleted on the phone; INVALID_ARGUMENT about the token: never valid
    if status == 404 or status == 400 and "token" in detail.lower():
        return GONE
    # 401/403: the project's key is refused, so every phone of it is: the admin must hear
    _refused("rustore", f"{status}: {detail[:300]}", alert=status in (401, 403))
    return FAILED


_fcm_lock = threading.Lock()
_fcm_credentials = None


def fcm_project() -> str:
    try:
        return json.loads(settings.fcm_service_account).get("project_id", "") if settings.fcm_service_account else ""
    except (ValueError, AttributeError):
        return ""


def _fcm_bearer() -> str:
    global _fcm_credentials
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account
    with _fcm_lock:
        if _fcm_credentials is None:
            _fcm_credentials = service_account.Credentials.from_service_account_info(
                json.loads(settings.fcm_service_account), scopes=[FCM_SCOPE])
        if not _fcm_credentials.valid:
            _fcm_credentials.refresh(Request())
        return _fcm_credentials.token


def fcm(project: str, token: str, delivery_id: int, title: str, text: str, link: str) -> str:
    try:
        bearer = _fcm_bearer()
    except Exception as e:
        _refused("fcm", f"нет доступа по сервисному аккаунту: {e}", alert=True)
        return FAILED
    # data only: the app draws the notification and its tap (modules/arcana-push, src/fcm/.../ArcanaPushService.kt)
    status, detail = _post(FCM_URL.format(project=project), bearer, {
        "token": token, "data": {"id": str(delivery_id), "title": title, "body": text, "link": link},
        "android": {"priority": "high", "ttl": "86400s"}})
    if status == 200:
        return SENT
    # UNREGISTERED: the app was removed or the token deleted; SENDER_ID_MISMATCH: another project's token;
    # INVALID_ARGUMENT about the token: never valid
    if ("UNREGISTERED" in detail or "SENDER_ID_MISMATCH" in detail
            or status == 400 and "registration token" in detail.lower()):
        return GONE
    _refused("fcm", f"{status}: {detail[:300]}")
    return FAILED


_apns_lock = threading.Lock()
_apns_bearer_cache: tuple[str, float] | None = None


def _apns_bearer() -> str:
    # Apple takes a token for an hour and refuses one renewed more often than every 20 minutes
    global _apns_bearer_cache
    with _apns_lock:
        if _apns_bearer_cache is None or time.time() - _apns_bearer_cache[1] > 40 * 60:
            now = time.time()
            token = jwt.encode({"iss": settings.apns_team_id, "iat": int(now)}, settings.apns_key, algorithm="ES256",
                               headers={"kid": settings.apns_key_id})
            _apns_bearer_cache = (token, now)
        return _apns_bearer_cache[0]


def apns(environment: str, token: str, delivery_id: int, title: str, text: str, link: str) -> str:
    try:
        bearer = _apns_bearer()
    except Exception as e:
        _refused("apns", f"ключ не читается: {e}", alert=True)
        return FAILED
    # modules/arcana-push/ios: iOS draws the alert itself, the tap opens the link
    body = {"aps": {"alert": {"title": title, "body": text}, "sound": "default"}, "link": link, "id": str(delivery_id)}
    headers = {"authorization": f"bearer {bearer}", "apns-topic": settings.app_store_bundle_id, "apns-push-type": "alert",
               "apns-priority": "10", "apns-expiration": str(int(time.time()) + 86400)}
    try:
        with httpx.Client(http2=True, timeout=10) as client:
            res = client.post(f"{APNS_URL[environment]}/3/device/{token}", json=body, headers=headers)
    except httpx.HTTPError as e:
        _refused("apns", str(e))
        return FAILED
    if res.status_code == 200:
        return SENT
    try:
        reason = res.json().get("reason", "")
    except ValueError:
        reason = ""
    # Unregistered: the app was removed; BadDeviceToken: never valid or of the other environment
    if res.status_code == 410 or reason in {"BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic"}:
        return GONE
    _refused("apns", f"{res.status_code}: {reason}")
    return FAILED


def deliver(ids: list[int]) -> int:
    from .notifications import ADMIN_TYPE, render
    sent = 0
    with SessionLocal() as db:
        rows = db.execute(select(NotificationDelivery, PushToken)
                          .join(PushToken, PushToken.user_id == NotificationDelivery.user_id)
                          .where(NotificationDelivery.id.in_(ids))).all()
        for delivery, token in rows:
            key = settings.rustore_push_projects.get(token.project) if token.provider == "rustore" else None
            ours = (key or token.provider == "fcm" and token.project == fcm_project()
                    or token.provider == "apns" and token.project in APNS_URL and apns_configured())
            # the bell never shows the admin's payment note (routers/notifications.allowed): neither does the phone
            if not ours or delivery.notification.type == ADMIN_TYPE:
                continue
            shown = render(delivery.notification, token.locale, user_id=delivery.user_id, time_zone=token.time_zone)
            title, text = shown["title"], shown["text"][:1000]
            # the tap opens the cabinet's notifications, as the bell does (mobile/src/app/+native-intent.tsx)
            link = f"arcanasense:///{token.locale}/account?tab=notifications"
            try:
                result = (rustore(token.project, key, token.token, title, text, link) if key
                          else apns(token.project, token.token, delivery.id, title, text, link) if token.provider == "apns"
                          else fcm(token.project, token.token, delivery.id, title, text, link))
            except Exception as exc:                # noqa: BLE001 — one phone must not cost the others their push
                from . import signals
                signals.failure("push", f"{token.provider}: {signals.describe(exc)}", exc=exc)
                continue
            if result == SENT:
                sent += 1
            elif result == GONE:
                db.delete(token)
        db.commit()
    return sent
