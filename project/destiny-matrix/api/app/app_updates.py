from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import mimetypes
import re
import uuid
from functools import lru_cache
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from . import notifications, sites
from .config import settings
from .models import AppUpdate, AppUpdateClient, AppUpdateEvent, AppUpdateFailure, as_utc, iso, utcnow

# expo-updates protocol v1 (node_modules/expo-updates/android/.../FileDownloader.kt)
VERSION = re.compile(r"^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$")
CHANNELS = ("test", "production")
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
    return {
        "id": update.id,
        "createdAt": _stamp(update.created_at),
        "runtimeVersion": update.runtime_version,
        "launchAsset": _asset(files["launchAsset"]),
        "assets": [_asset(entry) for entry in files["assets"]],
        "metadata": {},
        # expoClient is the app config of the update: Constants.expoConfig reads it while the app runs this update
        "extra": {"expoClient": files.get("expoClient", {}), "number": update.number, "critical": update.critical,
                  "channel": update.channel},
    }


def _channels(channel: str, marked: bool) -> tuple[str, ...]:
    return CHANNELS if channel == "test" or marked else ("production",)


def latest(db: Session, runtime: str, channel: str, failed: list[str] | None = None, marked: bool = False) -> AppUpdate | None:
    # an update the device itself reported as failed to launch is not offered to it again
    channels = _channels(channel, marked)
    query = select(AppUpdate).where(AppUpdate.runtime_version == runtime, AppUpdate.channel.in_(channels),
                                    AppUpdate.rolled_back_at.is_(None))
    if failed:
        query = query.where(AppUpdate.id.not_in(failed))
    return db.scalar(query.order_by(AppUpdate.created_at.desc()).limit(1))


def latest_rollback(db: Session, runtime: str, channel: str, marked: bool = False) -> AppUpdate | None:
    # the newest event of the runtime is a rollback with nothing left to fall back to: back to the APK's own JS
    channels = _channels(channel, marked)
    newest = db.scalar(select(AppUpdate).where(AppUpdate.runtime_version == runtime, AppUpdate.channel.in_(channels))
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


# what the app calls its build in Expo-Extra-Params (mobile/src/native/build.ts)
BUILDS = {"dev", "rustore-prerelease", "rustore-release", "google-prerelease", "google-release"}


def record_check(db: Session, client_id: str | None, runtime: str, channel: str, current: str | None,
                 embedded: str | None, failed: list[str], error: str, extra: dict[str, str] | None = None) -> bool:
    if not client_id or len(client_id) > 64:
        return False
    extra = extra or {}
    account = int(extra["account"]) if extra.get("account", "").isdigit() else None
    model = extra.get("model", "")[:64]
    build = extra.get("build", "") if extra.get("build", "") in BUILDS else ""
    stamp = utcnow()
    on_update = current if current and current != embedded else None
    before = db.get(AppUpdateClient, client_id)
    event = dict(client_id=client_id, account_id=account, model=model, runtime_version=runtime, created_at=stamp)
    # a new install on its own JS is not an event; a change of the update the device runs is
    if before is not None and before.update_id != on_update and (before.runtime_version == runtime or on_update):
        db.add(AppUpdateEvent(**event, kind="applied" if on_update else "embedded", update_id=on_update,
                              previous_id=before.update_id))
    row = insert(AppUpdateClient).values(client_id=client_id, runtime_version=runtime, channel=channel,
                                         update_id=on_update, last_seen_at=stamp, account_id=account, model=model,
                                         build=build)
    db.execute(row.on_conflict_do_update(index_elements=["client_id"], set_={
        "runtime_version": runtime, "channel": channel, "update_id": on_update, "last_seen_at": stamp,
        "account_id": account, "model": model, "build": build}))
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
    return bool(db.scalar(select(AppUpdateClient.marked).where(AppUpdateClient.client_id == client_id)))


def devices(db: Session, marked: bool | None, page: int, size: int) -> dict:
    from .models import User
    query = select(AppUpdateClient, User.email, AppUpdate.number).outerjoin(User, User.id == AppUpdateClient.account_id) \
        .outerjoin(AppUpdate, AppUpdate.id == AppUpdateClient.update_id)
    count = select(func.count()).select_from(AppUpdateClient)
    if marked is not None:
        query, count = query.where(AppUpdateClient.marked.is_(marked)), count.where(AppUpdateClient.marked.is_(marked))
    rows = db.execute(query.order_by(AppUpdateClient.last_seen_at.desc()).offset((page - 1) * size).limit(size)).all()
    return {"items": [{"client_id": row.client_id, "account": {"id": row.account_id, "email": email} if row.account_id else None,
                       "model": row.model, "runtime_version": row.runtime_version, "channel": row.channel,
                       "build": row.build, "update": number, "marked": row.marked, "label": row.label, "last_seen_at": iso(row.last_seen_at)}
                      for row, email, number in rows],
            "total": int(db.scalar(count) or 0), "page": page, "page_size": size}


def events(db: Session, kind: str | None, page: int, size: int) -> dict:
    from sqlalchemy.orm import aliased
    from .models import User
    update, previous = aliased(AppUpdate), aliased(AppUpdate)
    query = select(AppUpdateEvent, User.email, update.number, previous.number, AppUpdateClient.label) \
        .outerjoin(User, User.id == AppUpdateEvent.account_id).outerjoin(update, update.id == AppUpdateEvent.update_id) \
        .outerjoin(previous, previous.id == AppUpdateEvent.previous_id) \
        .outerjoin(AppUpdateClient, AppUpdateClient.client_id == AppUpdateEvent.client_id)
    count = select(func.count()).select_from(AppUpdateEvent)
    if kind:
        query, count = query.where(AppUpdateEvent.kind == kind), count.where(AppUpdateEvent.kind == kind)
    rows = db.execute(query.order_by(AppUpdateEvent.created_at.desc(), AppUpdateEvent.id.desc())
                      .offset((page - 1) * size).limit(size)).all()
    return {"items": [{"id": row.id, "kind": row.kind, "created_at": iso(row.created_at), "client_id": row.client_id,
                       "model": row.model, "label": label or "", "runtime_version": row.runtime_version,
                       "account": {"id": row.account_id, "email": email} if row.account_id else None,
                       "update": number, "previous": before, "error": row.error}
                      for row, email, number, before, label in rows],
            "total": int(db.scalar(count) or 0), "page": page, "page_size": size}


def mark(db: Session, client_id: str, marked: bool, label: str) -> bool:
    row = db.get(AppUpdateClient, client_id)
    if row is None:
        return False
    row.marked, row.label = marked, label[:100] if marked else ""
    db.commit()
    return True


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
            "channel": update.channel, "failed": failed, "adopted": adopted, "error": error[:300],
            **notifications.context()}
    ids = notifications.emit(db, ALERT_TYPE, f"app-update:{update.id}", data, notifications.admin_ids(db))
    db.commit()
    notifications.deliver_emails(db, ids)
    return True


def publish(db: Session, dist: Path, runtime: str, channel: str, critical: bool = False, note: str = "") -> AppUpdate:
    if not VERSION.match(runtime) or channel not in CHANNELS:
        raise ValueError("runtime is X.Y.Z, channel is test or production")
    meta = json.loads((dist / "metadata.json").read_text())["fileMetadata"]["android"]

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
    return _add(db, runtime, channel, files, critical=critical, note=note)


def _add(db: Session, runtime: str, channel: str, files: dict, *, critical: bool = False, note: str = "",
         restores: str | None = None) -> AppUpdate:
    number = (db.scalar(select(func.max(AppUpdate.number)).where(AppUpdate.runtime_version == runtime)) or 0) + 1
    update = AppUpdate(id=str(uuid.uuid4()), runtime_version=runtime, channel=channel, number=number,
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
        AppUpdate.rolled_back_at.is_(None), AppUpdate.created_at < update.created_at)
        .order_by(AppUpdate.created_at.desc()).limit(1))
    db.commit()
    if previous is None:
        return None
    return _add(db, update.runtime_version, update.channel, json.loads(previous.files),
                note=f"откат к +{previous.number}", restores=previous.id)


def item(db: Session, update: AppUpdate) -> dict:
    adopted, failed = counts(db, update.id)
    restored = db.get(AppUpdate, update.restores) if update.restores else None
    return {"id": update.id, "runtime_version": update.runtime_version, "channel": update.channel,
            "number": update.number, "critical": update.critical, "note": update.note,
            "restores": restored.number if restored else None,
            "created_at": iso(update.created_at), "rolled_back_at": iso(update.rolled_back_at),
            "alerted_at": iso(update.alerted_at),
            "adopted": adopted, "failed": failed}


def main() -> None:
    from .db import SessionLocal
    parser = argparse.ArgumentParser(prog="python -m app.app_updates")
    sub = parser.add_subparsers(dest="command", required=True)
    pub = sub.add_parser("publish", help="publish an `expo export --platform android` folder")
    pub.add_argument("dist", type=Path)
    pub.add_argument("--runtime", required=True)
    pub.add_argument("--channel", choices=CHANNELS, default="test")
    pub.add_argument("--critical", action="store_true")
    pub.add_argument("--note", default="")
    for name in ("promote", "rollback"):
        sub.add_parser(name).add_argument("number", type=int, help="+N of the update")
        sub.choices[name].add_argument("--runtime", required=True)
    sub.add_parser("list").add_argument("--runtime")
    args = parser.parse_args()
    with SessionLocal() as db:
        if args.command == "publish":
            update = publish(db, args.dist, args.runtime, args.channel, args.critical, args.note)
            print(f"опубликовано: {update.runtime_version}+{update.number} · {update.channel} · {update.id}")
            return
        if args.command == "list":
            query = select(AppUpdate).order_by(AppUpdate.created_at.desc())
            if args.runtime:
                query = query.where(AppUpdate.runtime_version == args.runtime)
            for update in db.scalars(query).all():
                row = item(db, update)
                state = "откачено" if row["rolled_back_at"] else "активно"
                print(f"{row['runtime_version']}+{row['number']}\t{row['channel']}\t{state}\tперешли {row['adopted']}"
                      f"\tоткатилось {row['failed']}\t{row['note']}")
            return
        update = db.scalar(select(AppUpdate).where(AppUpdate.runtime_version == args.runtime,
                                                   AppUpdate.number == args.number))
        if update is None:
            raise SystemExit(f"нет обновления {args.runtime}+{args.number}")
        if args.command == "promote":
            try:
                promote(db, update)
            except ValueError:
                raise SystemExit(f"{args.runtime}+{args.number} собрано из незакоммиченного кода: всем не выкладывается")
            print(f"{args.runtime}+{args.number} → production")
        else:
            restored = roll_back(db, update)
            print(f"{args.runtime}+{args.number} откачено; " + (f"активно +{restored.number} ({restored.note})"
                                                            if restored else "приложение вернётся к своему JS"))


if __name__ == "__main__":
    main()
