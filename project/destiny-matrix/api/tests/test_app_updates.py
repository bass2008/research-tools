import base64
import email
import hashlib
import json
import uuid

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from sqlalchemy import select

from app import app_updates
from app.config import settings
from app.models import AppUpdate, Notification, NotificationDelivery

RUNTIME = "1.0.0"


@pytest.fixture
def key(tmp_path, monkeypatch):
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    path = tmp_path / "private-key.pem"
    path.write_bytes(private.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                           serialization.NoEncryption()))
    monkeypatch.setattr(settings, "app_updates_key_file", str(path))
    monkeypatch.setattr(settings, "app_updates_dir", str(tmp_path / "files"))
    monkeypatch.setattr(settings, "app_updates_store", "local")
    app_updates._private_key.cache_clear()
    yield private.public_key()
    app_updates._private_key.cache_clear()


def dist(tmp_path, text: str):
    root = tmp_path / f"dist-{uuid.uuid4().hex[:6]}"
    (root / "_expo/static/js/android").mkdir(parents=True)
    (root / "assets").mkdir()
    (root / "_expo/static/js/android/index-1.hbc").write_text(text)
    (root / "assets/abc").write_bytes(b"\x89PNG fake")
    (root / "expoConfig.json").write_text(json.dumps({"version": "1.0.0"}))
    (root / "metadata.json").write_text(json.dumps({"version": 0, "bundler": "metro", "fileMetadata": {"android": {
        "bundle": "_expo/static/js/android/index-1.hbc", "assets": [{"path": "assets/abc", "ext": "png"}]}}}))
    return root


def ask(client, channel="test", current=None, embedded="11111111-1111-1111-1111-111111111111", device="device-1",
        failed=None, fatal=None, runtime=RUNTIME, extra=None):
    headers = {"expo-platform": "android", "expo-runtime-version": runtime, "expo-channel-name": channel,
               "eas-client-id": device, "expo-embedded-update-id": embedded}
    if current:
        headers["expo-current-update-id"] = current
    if failed:
        headers["expo-recent-failed-update-ids"] = ", ".join(f'"{i}"' for i in failed)
    if fatal:
        headers["expo-fatal-error"] = fatal
    if extra:
        headers["expo-extra-params"] = extra
    return client.get("/api/mobile/updates/manifest", headers=headers)


def part(response, public_key):
    message = email.message_from_bytes(
        f"Content-Type: {response.headers['content-type']}\r\n\r\n".encode() + response.content)
    parts = {p.get_param("name", header="content-disposition"): p for p in message.walk() if not p.is_multipart()}
    name = "manifest" if "manifest" in parts else "directive"
    body = parts[name].get_payload(decode=True)
    sig = parts[name]["expo-signature"].split('sig="')[1].split('"')[0]
    public_key.verify(base64.b64decode(sig), body, padding.PKCS1v15(), hashes.SHA256())
    return name, json.loads(body)


def test_an_update_goes_to_the_test_channel_signed_and_to_production_once_promoted(client, db, key, tmp_path):
    update = app_updates.publish(db, dist(tmp_path, "one"), RUNTIME, "test")
    assert ask(client, channel="production").status_code == 204
    answer = ask(client)
    assert answer.status_code == 200 and answer.headers["expo-protocol-version"] == "1"
    name, manifest = part(answer, key)
    assert name == "manifest" and manifest["id"] == update.id and manifest["runtimeVersion"] == RUNTIME
    assert manifest["extra"] == {"expoClient": {"version": "1.0.0"}, "number": 1, "critical": False, "channel": "test"}
    bundle = client.get(manifest["launchAsset"]["url"].replace("http://testserver", ""))
    assert bundle.content == b"one"
    assert manifest["launchAsset"]["hash"] == base64.urlsafe_b64encode(hashlib.sha256(b"one").digest()).rstrip(b"=").decode()
    assert [a["fileExtension"] for a in manifest["assets"]] == [".png"]
    assert ask(client, current=update.id).status_code == 204, "the app on this update is sent nothing"
    app_updates.promote(db, update)
    assert part(ask(client, channel="production"), key)[1]["id"] == update.id
    assert ask(client, channel="staging").status_code == 400


def test_a_rollback_brings_the_previous_update_back_under_a_new_id_or_the_apk_own_js(client, db, key, tmp_path):
    first = app_updates.publish(db, dist(tmp_path, "one"), RUNTIME, "production")
    second = app_updates.publish(db, dist(tmp_path, "two"), RUNTIME, "production")
    restored = app_updates.roll_back(db, second)
    assert restored.number == 3 and restored.restores == first.id and restored.note == "откат к +1"
    _, manifest = part(ask(client, channel="production", current=second.id), key)
    assert manifest["id"] == restored.id
    assert client.get(manifest["launchAsset"]["url"].replace("http://testserver", "")).content == b"one"
    only = app_updates.publish(db, dist(tmp_path, "solo"), "1.1.0", "production")
    assert app_updates.roll_back(db, only) is None
    name, directive = part(ask(client, channel="production", current=only.id, runtime="1.1.0"), key)
    assert name == "directive" and directive["type"] == "rollBackToEmbedded"
    assert ask(client, channel="production", runtime="1.1.0").status_code == 204, "an install on its own JS has nothing to roll back"


def test_failed_launches_are_counted_per_device_and_the_admins_are_told_once(client, db, auth, key, tmp_path):
    auth(settings.admins[0])
    update = app_updates.publish(db, dist(tmp_path, "broken"), RUNTIME, "production")
    for device in ("a", "b"):
        ask(client, channel="production", device=device, failed=[update.id], fatal="TypeError: x is undefined")
    ask(client, channel="production", device="a", failed=[update.id])
    assert app_updates.counts(db, update.id) == (0, 2)
    assert db.scalar(select(Notification).where(Notification.type == app_updates.ALERT_TYPE)) is None
    ask(client, channel="production", device="c", failed=[update.id, str(uuid.uuid4())])
    note = db.scalar(select(Notification).where(Notification.type == app_updates.ALERT_TYPE))
    assert note is not None and json.loads(note.data)["error"] == "TypeError: x is undefined"
    assert db.scalar(select(NotificationDelivery).where(NotificationDelivery.notification_id == note.id)) is not None
    ask(client, channel="production", device="d", failed=[update.id])
    assert len(db.scalars(select(Notification).where(Notification.type == app_updates.ALERT_TYPE)).all()) == 1


def test_devices_on_an_update_are_counted_from_their_checks(client, db, key, tmp_path):
    update = app_updates.publish(db, dist(tmp_path, "one"), RUNTIME, "production")
    ask(client, channel="production", device="x", current=update.id)
    ask(client, channel="production", device="y", current=update.id)
    ask(client, channel="production", device="z")
    assert app_updates.counts(db, update.id) == (2, 0)


def test_store_versions_are_set_by_an_admin_and_read_by_the_app(client, auth):
    admin = auth(settings.admins[0])
    assert client.get("/api/mobile/version?store=rustore").json() == {"min": "0.0.0", "latest": "0.0.0", "url": ""}
    body = {"min_version": "1.0.0", "latest_version": "1.2.0", "url": "https://www.rustore.ru/catalog/app/com.arcanasense.app"}
    assert client.put("/api/admin/app-versions/rustore", json=body, headers=admin).status_code == 200
    assert client.get("/api/mobile/version?store=rustore").json() == {"min": "1.0.0", "latest": "1.2.0", "url": body["url"]}
    assert client.put("/api/admin/app-versions/rustore", json={**body, "min_version": "2.0.0"}, headers=admin).status_code == 422
    assert client.put("/api/admin/app-versions/appstore", json=body, headers=admin).status_code == 422
    user = auth("app-versions-user@example.ru")
    assert client.put("/api/admin/app-versions/rustore", json=body, headers=user).status_code == 404


def test_the_admin_lists_updates_and_rolls_one_back(client, db, auth, key, tmp_path):
    admin = auth(settings.admins[0])
    first = app_updates.publish(db, dist(tmp_path, "one"), RUNTIME, "test")
    assert client.post(f"/api/admin/app-updates/{first.id}/promote", headers=admin).json() == {"ok": True, "restored": None}
    second = app_updates.publish(db, dist(tmp_path, "two"), RUNTIME, "production")
    answer = client.post(f"/api/admin/app-updates/{second.id}/rollback", headers=admin).json()
    assert answer == {"ok": True, "restored": 3}
    items = client.get("/api/admin/app-updates", headers=admin).json()["items"]
    assert [(i["number"], i["channel"], bool(i["rolled_back_at"]), i["restores"]) for i in items] == [
        (3, "production", False, 1), (2, "production", True, None), (1, "production", False, None)]
    db.expire_all()
    assert db.get(AppUpdate, first.id).channel == "production"


def test_the_update_time_is_utc_as_stored_whatever_the_server_zone(db, key, tmp_path, monkeypatch):
    monkeypatch.setenv("TZ", "Europe/Moscow")
    import time
    time.tzset()
    try:
        update = app_updates.publish(db, dist(tmp_path, "one"), RUNTIME, "test")
        db.expire_all()
        stored = db.get(AppUpdate, update.id)
        assert app_updates.manifest(stored)["createdAt"].startswith(stored.created_at.strftime("%Y-%m-%dT%H:%M"))
    finally:
        monkeypatch.delenv("TZ")
        time.tzset()


def test_a_device_is_not_offered_again_the_update_that_failed_on_it(client, db, key, tmp_path):
    good = app_updates.publish(db, dist(tmp_path, "good"), RUNTIME, "production")
    bad = app_updates.publish(db, dist(tmp_path, "bad"), RUNTIME, "production")
    assert part(ask(client, channel="production", device="p"), key)[1]["id"] == bad.id
    assert ask(client, channel="production", device="p", current=good.id, failed=[bad.id]).status_code == 204
    assert part(ask(client, channel="production", device="q"), key)[1]["id"] == bad.id, "other devices still get it"


def test_a_marked_device_gets_test_updates_on_a_production_build_and_admins_see_whose_it_is(client, db, auth, key, tmp_path):
    owner = auth("marked-owner@example.ru")
    owner_id = client.get("/api/auth/me", headers=owner).json()["user"]["id"]
    admin = auth(settings.admins[0])
    trial = app_updates.publish(db, dist(tmp_path, "trial"), RUNTIME, "test")
    extra = f'account="{owner_id}", model="Pixel 7"'
    assert ask(client, channel="production", device="phone", extra=extra).status_code == 204
    devices = client.get("/api/admin/app-devices", headers=admin).json()
    phone = next(d for d in devices["items"] if d["client_id"] == "phone")
    assert phone["account"] == {"id": owner_id, "email": "marked-owner@example.ru"} and phone["model"] == "Pixel 7"
    assert phone["marked"] is False and phone["channel"] == "production"
    assert client.post("/api/admin/app-devices/phone", json={"marked": True, "label": "телефон владельца"},
                       headers=admin).json() == {"ok": True}
    assert part(ask(client, channel="production", device="phone", extra=extra), key)[1]["id"] == trial.id
    assert ask(client, channel="production", device="other").status_code == 204, "an unmarked device waits for production"
    marked = client.get("/api/admin/app-devices?marked=true", headers=admin).json()["items"]
    assert [(d["client_id"], d["label"]) for d in marked] == [("phone", "телефон владельца")]
    client.post("/api/admin/app-devices/phone", json={"marked": False, "label": "x"}, headers=admin)
    assert ask(client, channel="production", device="phone").status_code == 204
    assert client.post("/api/admin/app-devices/nobody", json={"marked": True}, headers=admin).status_code == 404
    assert client.get("/api/admin/app-devices", headers=owner).status_code == 404


def test_every_install_shows_the_kind_of_build_it_says_it_is(client, auth):
    admin = auth(settings.admins[0])
    ask(client, channel="production", device="pre", extra='model="SM-S928B", build="rustore-prerelease"')
    ask(client, channel="production", device="rel", extra='build="rustore-release"')
    ask(client, channel="test", device="dev", extra='build="dev"')
    ask(client, channel="production", device="old")                        # a build from before it said
    ask(client, channel="production", device="odd", extra='build="<script>"')
    items = {d["client_id"]: d["build"] for d in client.get("/api/admin/app-devices", headers=admin).json()["items"]}
    assert items == {"pre": "rustore-prerelease", "rel": "rustore-release", "dev": "dev", "old": "", "odd": ""}


def test_extra_params_are_read_as_the_app_sends_them():
    assert app_updates.extra_params('account="33", model="SM-S928B"') == {"account": "33", "model": "SM-S928B"}
    assert app_updates.extra_params('model="Pixel \\"7\\""') == {"model": 'Pixel "7"'}
    assert app_updates.extra_params(None) == {}


def test_the_admin_log_shows_updates_applied_failed_and_back_to_embedded_per_device(client, db, auth, key, tmp_path):
    owner = auth("log-owner@example.ru")
    owner_id = client.get("/api/auth/me", headers=owner).json()["user"]["id"]
    admin = auth(settings.admins[0])
    first = app_updates.publish(db, dist(tmp_path, "one"), RUNTIME, "production")
    second = app_updates.publish(db, dist(tmp_path, "two"), RUNTIME, "production")
    extra = f'account="{owner_id}", model="SM-S928B"'
    ask(client, channel="production", device="s24", extra=extra)                      # a new install: no event
    ask(client, channel="production", device="s24", current=first.id, extra=extra)     # now runs +1
    ask(client, channel="production", device="s24", current=first.id, extra=extra)     # the same: no event
    ask(client, channel="production", device="s24", current=first.id, failed=[second.id],
        fatal="TypeError: boom", extra=extra)                                          # +2 failed to start
    ask(client, channel="production", device="s24", current=first.id, failed=[second.id], extra=extra)  # told again
    ask(client, channel="production", device="s24", extra=extra)                       # back on its own JS
    log = client.get("/api/admin/app-update-events", headers=admin).json()
    assert [(e["kind"], e["update"], e["previous"]) for e in log["items"]] == [
        ("embedded", None, 1), ("failed", 2, None), ("applied", 1, None)]
    assert log["items"][1]["error"] == "TypeError: boom"
    assert log["items"][2]["account"] == {"id": owner_id, "email": "log-owner@example.ru"} and log["items"][2]["model"] == "SM-S928B"
    failed = client.get("/api/admin/app-update-events?kind=failed", headers=admin).json()
    assert failed["total"] == 1 and failed["items"][0]["update"] == 2
    assert client.get("/api/admin/app-update-events?kind=other", headers=admin).status_code == 422
    assert client.get("/api/admin/app-update-events", headers=owner).status_code == 404


def test_an_update_from_uncommitted_code_stays_on_the_test_channel(client, db, auth, key, tmp_path):
    admin = auth(settings.admins[0])
    dirty = app_updates.publish(db, dist(tmp_path, "one"), RUNTIME, "test", note=f"commit 1a2b3c4 + {app_updates.UNCOMMITTED}")
    answer = client.post(f"/api/admin/app-updates/{dirty.id}/promote", headers=admin)
    assert answer.status_code == 409 and "незакоммиченного" in answer.json()["detail"]
    db.refresh(dirty)
    assert dirty.channel == "test"
    clean = app_updates.publish(db, dist(tmp_path, "two"), RUNTIME, "test", note="commit 1a2b3c4")
    assert client.post(f"/api/admin/app-updates/{clean.id}/promote", headers=admin).status_code == 200
