from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import mimetypes
import re
import uuid
import zipfile
from functools import lru_cache
from pathlib import Path
from typing import Literal, get_args

from sqlalchemy import func, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from . import notifications, sites
from .app_version import update_label
from .config import settings
from .models import (AppUpdate, AppUpdateBase, AppUpdateClient, AppUpdateEvent, AppUpdateFailure, AppUpdatePatch, as_utc, iso,
                     utcnow)

# expo-updates protocol v1 (node_modules/expo-updates/android/.../FileDownloader.kt)
VERSION = re.compile(r"^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$")
CHANNELS = ("test", "production")
# every store build gets the updates of its own store only: an update carries the store's settings (expoClient: store,
# Hawk, pushes), and a Google build running RuStore's would sell through T-Bank abroad
Store = Literal["rustore", "google", "apple"]
STORES: tuple[str, ...] = get_args(Store)
# the platform each store's build runs on: an update is the JS of that platform (expo export --platform)
PLATFORMS = {"rustore": "android", "google": "android", "apple": "ios"}
ALERT_TYPE = "admin_app_update_failing"
# a file is named by the MD5 of its content, as the APK names its own assets: those already inside are not downloaded
KEY = re.compile(r"^[0-9a-f]{32}$")


def version_tuple(value: str) -> tuple[int, ...]:
    return tuple(int(part) for part in value.split(".")) if VERSION.match(value or "") else (0, 0, 0)


@lru_cache(maxsize=1)
def _private_key(path: str):
    from cryptography.hazmat.primitives import serialization
    return serialization.load_pem_private_key(Path(path).read_bytes(), password=None)


def signature(body: bytes) -> str | None:
    if not settings.app_updates_key_file:
        return None
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding
    sig = _private_key(settings.app_updates_key_file).sign(body, padding.PKCS1v15(), hashes.SHA256())
    return f'sig="{base64.b64encode(sig).decode()}", keyid="main", alg="rsa-v1_5-sha256"'


def _s3():
    import boto3
    return boto3.client("s3", endpoint_url=settings.s3_endpoint, region_name=settings.s3_region,
                        aws_access_key_id=settings.s3_access_key, aws_secret_access_key=settings.s3_secret_key)


def store_file(key: str, data: bytes, content_type: str) -> None:
    if settings.app_updates_store == "s3":
        _s3().put_object(Bucket=settings.s3_updates_bucket, Key=key, Body=data, ContentType=content_type)
        return
    path = Path(settings.app_updates_dir) / key
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        path.write_bytes(data)


def read_file(key: str) -> bytes | None:
    path = Path(settings.app_updates_dir) / key
    return path.read_bytes() if KEY.match(key) and path.is_file() else None


def load_file(key: str) -> bytes | None:
    if settings.app_updates_store == "s3":
        try:
            return _s3().get_object(Bucket=settings.s3_updates_bucket, Key=key)["Body"].read()
        except Exception as exc:
            # «no such file» and «storage did not answer» both end the update on the phone: only the second is a failure
            if not _missing(exc):
                from . import signals
                signals.failure("app_updates.storage", f"{key}: {signals.describe(exc)}", alert=True)
            return None
    return read_file(key)


_SIZES: dict[str, int] = {}


def _missing(exc: Exception) -> bool:
    response = getattr(exc, "response", None) or {}
    return isinstance(exc, FileNotFoundError) or str(response.get("Error", {}).get("Code", "")) in ("404", "NoSuchKey", "NotFound")


# a file is named by its content, so its size never changes: one look per process; a failed look is not remembered
def file_size(key: str) -> int | None:
    if key not in _SIZES:
        try:
            if settings.app_updates_store == "s3":
                _SIZES[key] = int(_s3().head_object(Bucket=settings.s3_updates_bucket, Key=key)["ContentLength"])
            else:
                path = Path(settings.app_updates_dir) / key
                if not (KEY.match(key) and path.is_file()):
                    return None
                _SIZES[key] = path.stat().st_size
        except Exception as exc:
            if not _missing(exc):
                from . import signals
                signals.failure("app_updates.storage", f"{key}: {signals.describe(exc)}", alert=True)
            return None
    return _SIZES[key]


def file_url(key: str) -> str:
    if settings.app_updates_store == "s3":
        return _s3().generate_presigned_url("get_object", Params={"Bucket": settings.s3_updates_bucket, "Key": key},
                                            ExpiresIn=7 * 86_400)
    return f"{sites.current().origin}/api/mobile/updates/files/{key}"


# SQLite gives the stored UTC time back without a zone: read naively as local it moved the update hours into the past,
# older than the APK, and the app turned it down
def _stamp(value: dt.datetime) -> str:
    return as_utc(value).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _asset(entry: dict) -> dict:
    return {"key": entry["key"], "hash": entry["hash"], "contentType": entry["contentType"],
            "fileExtension": entry["fileExtension"], "url": file_url(entry["key"])}


def manifest(update: AppUpdate) -> dict:
    files = json.loads(update.files)
    # the launch JS always comes through the API, also on prod: only it can answer a phone with a patch (update_file)
    launch = {**_asset(files["launchAsset"]), "url": f"{sites.current().origin}/api/mobile/updates/files/{files['launchAsset']['key']}"}
    return {
        "id": update.id,
        "createdAt": _stamp(update.created_at),
        "runtimeVersion": update.runtime_version,
        "launchAsset": launch,
        "assets": [_asset(entry) for entry in files["assets"]],
        "metadata": {},
        # expoClient is the app config of the update: Constants.expoConfig reads it while the app runs this update
        "extra": {"expoClient": files.get("expoClient", {}), "number": update.number, "critical": update.critical,
                  "channel": update.channel},
    }


def _channels(channel: str) -> tuple[str, ...]:
    return CHANNELS if channel == "test" else ("production",)


def client_store(header: str | None, platform: str = "android") -> str:
    # the build names its store in a header written into it at build time (app.config.ts updates.requestHeaders):
    # the `build` of Expo-Extra-Params is set by the JS and misses the first check after an install. An Android build
    # without the header is RuStore's 1.0.0, the only store build before it; an iPhone is the App Store's
    if header in STORES:
        return header
    return "apple" if platform == "ios" else "rustore"


def latest(db: Session, runtime: str, channel: str, failed: list[str] | None = None,
           store: str = "rustore") -> AppUpdate | None:
    # an update the device itself reported as failed to launch is not offered to it again
    channels = _channels(channel)
    query = select(AppUpdate).where(AppUpdate.runtime_version == runtime, AppUpdate.channel.in_(channels),
                                    AppUpdate.store == store, AppUpdate.rolled_back_at.is_(None))
    if failed:
        query = query.where(AppUpdate.id.not_in(failed))
    return db.scalar(query.order_by(AppUpdate.created_at.desc()).limit(1))


def latest_rollback(db: Session, runtime: str, channel: str, store: str = "rustore") -> AppUpdate | None:
    # the newest event of the runtime is a rollback with nothing left to fall back to: back to the APK's own JS
    channels = _channels(channel)
    newest = db.scalar(select(AppUpdate).where(AppUpdate.runtime_version == runtime, AppUpdate.channel.in_(channels),
                                               AppUpdate.store == store)
                       .order_by(func.coalesce(AppUpdate.rolled_back_at, AppUpdate.created_at).desc()).limit(1))
    return newest if newest is not None and newest.rolled_back_at is not None else None


def _part(name: str, body: bytes) -> bytes:
    head = f'Content-Disposition: form-data; name="{name}"\r\nContent-Type: application/json; charset=utf-8\r\n'
    sig = signature(body)
    if sig:
        head += f"expo-signature: {sig}\r\n"
    return head.encode() + b"\r\n" + body


def multipart(name: str, payload: dict) -> tuple[bytes, str]:
    boundary = uuid.uuid4().hex
    body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    parts = [_part(name, body), _part("extensions", b'{"assetRequestHeaders":{}}')]
    data = b"".join(f"--{boundary}\r\n".encode() + part + b"\r\n" for part in parts) + f"--{boundary}--\r\n".encode()
    return data, f"multipart/mixed; boundary={boundary}"


def rollback_directive(update: AppUpdate) -> dict:
    return {"type": "rollBackToEmbedded", "parameters": {"commitTime": _stamp(update.rolled_back_at)}}


def extra_params(header: str | None) -> dict[str, str]:
    # Expo-Extra-Params is a structured-field dictionary of strings: account="33", model="Pixel 7"
    return {key: value.replace('\\"', '"') for key, value in re.findall(r'([a-z][a-z0-9_-]*)="((?:[^"\\]|\\.)*)"', header or "")}


DEVICE_ID = re.compile(r"^[0-9A-Za-z-]{8,64}$")


def bind_device(db: Session, install_id: str, device_id: str) -> None:
    # the id comes with the app version that sends it: the install's earlier launches and checks get it too
    from .models import AppVisit
    db.execute(update(AppVisit).where(AppVisit.install_id == install_id, AppVisit.device_id.is_(None)).values(device_id=device_id))
    db.execute(update(AppUpdateClient).where(AppUpdateClient.client_id == install_id, AppUpdateClient.device_id.is_(None))
               .values(device_id=device_id))


# what the app calls its build in Expo-Extra-Params (mobile/src/native/build.ts)
BUILDS = {"dev", *(f"{store}-{kind}" for store in STORES for kind in ("prerelease", "release"))}


def record_check(db: Session, client_id: str | None, runtime: str, channel: str, current: str | None,
                 embedded: str | None, failed: list[str], error: str, extra: dict[str, str] | None = None) -> None:
    if not client_id or len(client_id) > 64:
        return
    extra = extra or {}
    account = int(extra["account"]) if extra.get("account", "").isdigit() else None
    model = extra.get("model", "")[:64]
    build = extra.get("build", "") if extra.get("build", "") in BUILDS else ""
    device = extra.get("device") if DEVICE_ID.match(extra.get("device", "")) else None
    stamp = utcnow()
    on_update = current if current and current != embedded else None
    before = db.get(AppUpdateClient, client_id)
    event = dict(client_id=client_id, account_id=account, model=model, runtime_version=runtime, created_at=stamp)
    # a new install on its own JS is not an event; a change of the update the device runs is
    if before is not None and before.update_id != on_update and (before.runtime_version == runtime or on_update):
        db.add(AppUpdateEvent(**event, kind="applied" if on_update else "embedded", update_id=on_update,
                              previous_id=before.update_id))
    row = insert(AppUpdateClient).values(client_id=client_id, runtime_version=runtime, channel=channel,
                                         update_id=on_update, last_seen_at=stamp, first_seen_at=stamp, account_id=account,
                                         model=model, build=build, device_id=device)
    db.execute(row.on_conflict_do_update(index_elements=["client_id"], set_={
        "runtime_version": runtime, "channel": channel, "update_id": on_update, "last_seen_at": stamp,
        "account_id": account, "model": model, "build": build,
        "device_id": func.coalesce(row.excluded.device_id, AppUpdateClient.device_id)}))
    if device:
        bind_device(db, client_id, device)
    known = set(db.scalars(select(AppUpdate.id).where(AppUpdate.id.in_(failed)))) if failed else set()
    for update_id in known:
        added = db.execute(insert(AppUpdateFailure).values(update_id=update_id, client_id=client_id, error=error[:1024],
                                                           created_at=stamp)
                           .on_conflict_do_nothing(index_elements=["update_id", "client_id"])).rowcount
        if added:
            db.add(AppUpdateEvent(**event, kind="failed", update_id=update_id, error=error[:1024]))
    db.commit()
    for update_id in known:
        alert_if_broken(db, update_id)


def devices(db: Session, page: int, size: int) -> dict:
    from .models import AppVisit, User
    # the account rides in Expo-Extra-Params, which Expo sends only from the check after it was set: until then
    # the install's own launches (same EAS-Client-ID) already know who signed in
    visitor = select(AppVisit.user_id).where(AppVisit.install_id == AppUpdateClient.client_id, AppVisit.user_id.is_not(None)) \
        .order_by(AppVisit.seen_at.desc()).limit(1).correlate(AppUpdateClient).scalar_subquery()
    account = func.coalesce(AppUpdateClient.account_id, visitor)
    # a row per phone, its installs inside; an install from before the app sent its device stands alone
    key = func.coalesce(AppUpdateClient.device_id, AppUpdateClient.client_id)
    groups = select(key.label("key"), func.max(AppUpdateClient.last_seen_at).label("seen")).group_by(key).subquery()
    total = int(db.scalar(select(func.count()).select_from(groups)) or 0)
    keys = list(db.scalars(select(groups.c.key).order_by(groups.c.seen.desc()).offset((page - 1) * size).limit(size)))
    query = select(AppUpdateClient, account.label("account"), User.email, AppUpdate.number).select_from(AppUpdateClient) \
        .outerjoin(User, User.id == account) \
        .outerjoin(AppUpdate, AppUpdate.id == AppUpdateClient.update_id) \
        .where(key.in_(keys))
    installs: dict[str, list[dict]] = {k: [] for k in keys}
    for row, owner, email, number in db.execute(query.order_by(AppUpdateClient.last_seen_at.desc())).all():
        installs[row.device_id or row.client_id].append({
            "client_id": row.client_id, "device_id": row.device_id, "account": {"id": owner, "email": email} if owner else None,
            "model": row.model, "runtime_version": row.runtime_version, "channel": row.channel,
            "build": row.build, "update": number,
            "installed_at": iso(row.first_seen_at) if row.first_seen_at else None, "last_seen_at": iso(row.last_seen_at)})
    return {"items": [{"device_id": items[0]["device_id"], "installs": items} for items in installs.values() if items],
            "total": total, "page": page, "page_size": size}


def events(db: Session, kind: str | None, page: int, size: int) -> dict:
    from sqlalchemy.orm import aliased
    from .models import User
    update, previous = aliased(AppUpdate), aliased(AppUpdate)
    query = select(AppUpdateEvent, User.email, update.number, previous.number, func.coalesce(update.store, previous.store)) \
        .outerjoin(User, User.id == AppUpdateEvent.account_id).outerjoin(update, update.id == AppUpdateEvent.update_id) \
        .outerjoin(previous, previous.id == AppUpdateEvent.previous_id)
    count = select(func.count()).select_from(AppUpdateEvent)
    if kind:
        query, count = query.where(AppUpdateEvent.kind == kind), count.where(AppUpdateEvent.kind == kind)
    rows = db.execute(query.order_by(AppUpdateEvent.created_at.desc(), AppUpdateEvent.id.desc())
                      .offset((page - 1) * size).limit(size)).all()
    return {"items": [{"id": row.id, "kind": row.kind, "created_at": iso(row.created_at), "client_id": row.client_id,
                       "model": row.model, "runtime_version": row.runtime_version,
                       "account": {"id": row.account_id, "email": email} if row.account_id else None,
                       "update": number, "previous": before, "error": row.error,
                       # the channel is the store: updates are built per store (rustore, google, apple); a return to
                       # the JS built into the app has no update of its own and takes the store of the one it left
                       "store": store}
                      for row, email, number, before, store in rows],
            "total": int(db.scalar(count) or 0), "page": page, "page_size": size}


def counts(db: Session, update_id: str) -> tuple[int, int]:
    adopted = db.scalar(select(func.count()).select_from(AppUpdateClient).where(AppUpdateClient.update_id == update_id)) or 0
    failed = db.scalar(select(func.count()).select_from(AppUpdateFailure).where(AppUpdateFailure.update_id == update_id)) or 0
    return int(adopted), int(failed)


def alert_if_broken(db: Session, update_id: str) -> bool:
    update = db.get(AppUpdate, update_id)
    if update is None or update.alerted_at is not None or update.rolled_back_at is not None:
        return False
    adopted, failed = counts(db, update_id)
    if failed < settings.app_update_alert_devices or failed < settings.app_update_alert_share * (adopted + failed):
        return False
    update.alerted_at = utcnow()
    error = db.scalar(select(AppUpdateFailure.error).where(AppUpdateFailure.update_id == update_id, AppUpdateFailure.error != "")
                      .order_by(AppUpdateFailure.created_at.desc()).limit(1)) or ""
    data = {"update_id": update.id, "runtime_version": update.runtime_version, "number": update.number,
            "channel": update.channel, "store": update.store, "failed": failed, "adopted": adopted, "error": error[:300],
            **notifications.context()}
    ids = notifications.emit(db, ALERT_TYPE, f"app-update:{update.id}", data, notifications.admin_ids(db))
    db.commit()
    notifications.deliver_emails(db, ids)
    return True


def publish(db: Session, dist: Path, runtime: str, channel: str, critical: bool = False, note: str = "",
            store: str = "rustore", number: int | None = None) -> AppUpdate:
    if not VERSION.match(runtime) or channel not in CHANNELS or store not in STORES:
        raise ValueError("runtime is X.Y.Z, channel is test or production, store is rustore, google or apple")
    meta = json.loads((dist / "metadata.json").read_text())["fileMetadata"].get(PLATFORMS[store])
    if meta is None:
        raise ValueError(f"the export has no {PLATFORMS[store]} JS for {store}")

    def put(relative: str, extension: str, content_type: str) -> dict:
        data = (dist / relative).read_bytes()
        key = hashlib.md5(data).hexdigest()
        store_file(key, data, content_type)
        return {"key": key, "hash": base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode(),
                "contentType": content_type, "fileExtension": extension}

    config = dist / "expoConfig.json"
    files = {"expoClient": json.loads(config.read_text()) if config.exists() else {},
             "launchAsset": put(meta["bundle"], ".bundle", "application/javascript"),
             "assets": [put(item["path"], f".{item['ext']}", mimetypes.types_map.get(f".{item['ext']}",
                                                                                      "application/octet-stream"))
                        for item in meta.get("assets", [])]}
    update = _add(db, runtime, channel, files, critical=critical, note=note, store=store, number=number)
    make_patches(db, update)
    return update


# Patches (bsdiff, the format of expo-updates' bspatch): the phone asks for one from the JS it runs to the update's.
# Bases are the store builds' own JS and the updates phones run now: every pair is not needed, only to the latest.
# A patch that saves little is not kept: a full download is as good then, and it never fails to apply.
PATCH_SHARE = 0.7


def base_from_apk(apk: Path) -> tuple[str, bytes]:
    # an APK keeps them under assets/, an AAB (Google Play) under base/assets/, an IPA (App Store) in the .app
    # under Payload/ (main.jsbundle, EXUpdates.bundle/app.manifest)
    with zipfile.ZipFile(apk) as archive:
        names = archive.namelist()
        manifest = next(n for n in names if n.endswith("assets/app.manifest") or n.endswith("EXUpdates.bundle/app.manifest"))
        bundle = next(n for n in names if n.endswith("assets/index.android.bundle") or n.endswith(".app/main.jsbundle"))
        return json.loads(archive.read(manifest))["id"].lower(), archive.read(bundle)


def register_base(db: Session, embedded_id: str, bundle: bytes, runtime: str, label: str = "",
                  store: str = "rustore") -> AppUpdateBase:
    if not VERSION.match(runtime) or store not in STORES:
        raise ValueError("runtime is X.Y.Z, store is rustore, google or apple")
    key = hashlib.md5(bundle).hexdigest()
    store_file(key, bundle, "application/javascript")
    row = db.get(AppUpdateBase, embedded_id) or AppUpdateBase(id=embedded_id, created_at=utcnow())
    row.runtime_version, row.launch_key, row.label, row.store = runtime, key, label[:100], store
    db.add(row)
    db.commit()
    return row


def _launch_key(update: AppUpdate) -> str:
    return json.loads(update.files)["launchAsset"]["key"]


def make_patches(db: Session, update: AppUpdate) -> list[AppUpdatePatch]:
    import bsdiff4
    # only the store's own builds and updates can be on a phone that gets this update
    bases = {row.id: row.launch_key for row in db.scalars(select(AppUpdateBase).where(
        AppUpdateBase.runtime_version == update.runtime_version, AppUpdateBase.store == update.store))}
    running = db.scalars(select(AppUpdateClient.update_id).where(
        AppUpdateClient.runtime_version == update.runtime_version, AppUpdateClient.update_id.is_not(None)).distinct())
    for update_id in running:
        other = db.get(AppUpdate, update_id)
        if other is not None and other.id != update.id and other.store == update.store:
            bases[other.id] = _launch_key(other)
    target_key = _launch_key(update)
    target = load_file(target_key) if bases else None
    made = []
    for base_id, key in bases.items():
        if key == target_key or db.get(AppUpdatePatch, (base_id, update.id)):
            continue
        source = load_file(key)
        if target is None or source is None:
            continue
        patch = bsdiff4.diff(source, target)
        if len(patch) > PATCH_SHARE * len(target):
            continue
        patch_key = hashlib.md5(patch).hexdigest()
        store_file(patch_key, patch, "application/octet-stream")
        row = AppUpdatePatch(base_id=base_id, update_id=update.id, key=patch_key, size=len(patch), created_at=utcnow())
        db.add(row)
        made.append(row)
    db.commit()
    return made


def patch_for(db: Session, key: str, base_id: str | None, update_id: str | None) -> AppUpdatePatch | None:
    if not base_id or not update_id:
        return None
    row = db.get(AppUpdatePatch, (base_id.lower(), update_id.lower()))
    update = db.get(AppUpdate, update_id.lower()) if row else None
    # the file asked for must be the requested update's launch JS: a patch builds only that file
    return row if update is not None and _launch_key(update) == key else None


def _add(db: Session, runtime: str, channel: str, files: dict, *, critical: bool = False, note: str = "",
         restores: str | None = None, store: str = "rustore", number: int | None = None) -> AppUpdate:
    # one counter per runtime across stores, and one update is one number in every store: update 2 on build 1.0.0 is
    # «1.0.2» for RuStore and Google Play alike; the second store reuses the number the first one got
    if number is None:
        number = (db.scalar(select(func.max(AppUpdate.number)).where(AppUpdate.runtime_version == runtime)) or 0) + 1
    elif db.scalar(select(AppUpdate.id).where(AppUpdate.runtime_version == runtime, AppUpdate.number == number,
                                              AppUpdate.store == store)):
        raise ValueError(f"{store} already has {update_label(runtime, number)}")
    update = AppUpdate(id=str(uuid.uuid4()), runtime_version=runtime, channel=channel, store=store, number=number,
                       files=json.dumps(files), critical=critical, note=note[:200], restores=restores,
                       created_at=utcnow())
    db.add(update)
    db.commit()
    return update


# scripts/ota-publish.sh writes it into the note of an update built from uncommitted code
UNCOMMITTED = "незакоммиченные правки"


def promote(db: Session, update: AppUpdate) -> AppUpdate:
    # the next store release is built from git: an update from uncommitted code would be lost with it
    if UNCOMMITTED in (update.note or ""):
        raise ValueError(UNCOMMITTED)
    update.channel = "production"
    db.commit()
    return update


def roll_back(db: Session, update: AppUpdate) -> AppUpdate | None:
    # the previous good update comes back under a new id; with none left the app returns to the APK's own JS
    if update.rolled_back_at is None:
        update.rolled_back_at = utcnow()
    previous = db.scalar(select(AppUpdate).where(
        AppUpdate.runtime_version == update.runtime_version, AppUpdate.channel == update.channel,
        AppUpdate.store == update.store, AppUpdate.rolled_back_at.is_(None), AppUpdate.created_at < update.created_at)
        .order_by(AppUpdate.created_at.desc()).limit(1))
    db.commit()
    if previous is None:
        return None
    restored = _add(db, update.runtime_version, update.channel, json.loads(previous.files),
                    note=f"откат к {update_label(update.runtime_version, previous.number)}", restores=previous.id,
                    store=update.store)
    make_patches(db, restored)
    return restored


def item(db: Session, update: AppUpdate) -> dict:
    adopted, failed = counts(db, update.id)
    restored = db.get(AppUpdate, update.restores) if update.restores else None
    return {"id": update.id, "runtime_version": update.runtime_version, "channel": update.channel, "store": update.store,
            "number": update.number, "critical": update.critical, "note": update.note,
            "restores": restored.number if restored else None,
            "created_at": iso(update.created_at), "rolled_back_at": iso(update.rolled_back_at),
            "alerted_at": iso(update.alerted_at),
            "adopted": adopted, "failed": failed, "size": file_size(_launch_key(update)), "patches": patches(db, update)}


# the patches phones download instead of the update's full JS: from the store build's own JS (from None) or an update
def patches(db: Session, update: AppUpdate) -> list[dict]:
    rows = []
    for patch in db.scalars(select(AppUpdatePatch).where(AppUpdatePatch.update_id == update.id)):
        source = db.get(AppUpdate, patch.base_id)
        rows.append({"from": source.number if source else None, "size": patch.size})
    return sorted(rows, key=lambda row: -1 if row["from"] is None else row["from"])


def main() -> None:
    from .db import SessionLocal
    parser = argparse.ArgumentParser(prog="python -m app.app_updates")
    sub = parser.add_subparsers(dest="command", required=True)
    pub = sub.add_parser("publish", help="publish an `expo export --platform android` folder")
    pub.add_argument("dist", type=Path)
    pub.add_argument("--runtime", required=True)
    pub.add_argument("--channel", choices=CHANNELS, default="test")
    pub.add_argument("--store", choices=STORES, default="rustore")
    pub.add_argument("--critical", action="store_true")
    pub.add_argument("--note", default="")
    pub.add_argument("--number", type=int, help="the number the same update already got in another store")
    for name in ("promote", "rollback"):
        sub.add_parser(name).add_argument("number", type=int, help="the update's number: 2 for 1.0.2 on runtime 1.0.0")
        sub.choices[name].add_argument("--runtime", required=True)
    sub.add_parser("list").add_argument("--runtime")
    base = sub.add_parser("base", help="register the JS inside a store build's APK, the base of patches")
    base.add_argument("apk", type=Path)
    base.add_argument("--runtime", required=True)
    base.add_argument("--label", default="")
    base.add_argument("--store", choices=STORES, default="rustore")
    patches = sub.add_parser("patches", help="patches to the latest update of a runtime from every base")
    patches.add_argument("--runtime", required=True)
    patches.add_argument("--store", choices=STORES, default="rustore")
    args = parser.parse_args()
    with SessionLocal() as db:
        if args.command == "publish":
            update = publish(db, args.dist, args.runtime, args.channel, args.critical, args.note, args.store, args.number)
            print(f"опубликовано: {update_label(update.runtime_version, update.number)} · номер {update.number} · "
                  f"{update.channel} · {update.id} · {update.store}")
            return
        if args.command == "base":
            embedded, bundle = base_from_apk(args.apk)
            row = register_base(db, embedded, bundle, args.runtime, args.label, args.store)
            print(f"основа {row.id} · {row.runtime_version} · {row.store} · {len(bundle)} байт")
            return
        if args.command == "patches":
            update = db.scalar(select(AppUpdate).where(AppUpdate.runtime_version == args.runtime, AppUpdate.store == args.store,
                                                       AppUpdate.rolled_back_at.is_(None))
                               .order_by(AppUpdate.created_at.desc()).limit(1))
            if update is None:
                raise SystemExit(f"нет обновлений {args.runtime}")
            made = make_patches(db, update)
            print(f"{update_label(args.runtime, update.number)}: патчей {len(made)} · " + ", ".join(f"{p.base_id[:8]} {p.size} байт" for p in made))
            return
        if args.command == "list":
            query = select(AppUpdate).order_by(AppUpdate.created_at.desc())
            if args.runtime:
                query = query.where(AppUpdate.runtime_version == args.runtime)
            for update in db.scalars(query).all():
                row = item(db, update)
                state = "откачено" if row["rolled_back_at"] else "активно"
                print(f"{update_label(row['runtime_version'], row['number'])}\t{row['store']}\t{row['channel']}\t{state}\tперешли {row['adopted']}"
                      f"\tоткатилось {row['failed']}\t{row['note']}")
            return
        # one number is one update in every store: «Всем» and a rollback take all of them
        name = update_label(args.runtime, args.number)
        updates = db.scalars(select(AppUpdate).where(AppUpdate.runtime_version == args.runtime,
                                                     AppUpdate.number == args.number)).all()
        if not updates:
            raise SystemExit(f"нет обновления {name}")
        for update in updates:
            if args.command == "promote":
                try:
                    promote(db, update)
                except ValueError:
                    raise SystemExit(f"{name} собрано из незакоммиченного кода: всем не выкладывается")
                print(f"{name} {update.store} → production")
            else:
                restored = roll_back(db, update)
                print(f"{name} {update.store} откачено; " + (
                    f"активно {update_label(args.runtime, restored.number)} ({restored.note})" if restored
                    else "приложение вернётся к своему JS"))


if __name__ == "__main__":
    main()
