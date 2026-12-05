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
        failed=None, fatal=None, runtime=RUNTIME, extra=None, platform="android"):
    headers = {"expo-platform": platform, "expo-runtime-version": runtime, "expo-channel-name": channel,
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
    assert restored.number == 3 and restored.restores == first.id and restored.note == "откат к 1.0.1"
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
    above = client.put("/api/admin/app-versions/rustore", json={**body, "min_version": "2.0.0"}, headers=admin)
    assert above.status_code == 422 and above.json()["detail"] == "Минимальная версия выше последней"
    above = client.put("/api/admin/app-versions/rustore", json={**body, "min_version": "2.0.0"},
                       headers={**admin, "Accept-Language": "en"})
    assert above.json()["detail"] == "The minimum version is above the latest one"
    assert client.put("/api/admin/app-versions/appstore", json=body, headers=admin).status_code == 422
    assert client.get("/api/mobile/version?store=apple").json() == {"min": "0.0.0", "latest": "0.0.0", "url": ""}
    assert client.put("/api/admin/app-versions/apple", json=body, headers=admin).status_code == 200
    assert client.get("/api/mobile/version?store=apple").json()["latest"] == "1.2.0"
    assert [row["store"] for row in client.get("/api/admin/app-versions", headers=admin).json()["items"]] == [
        "rustore", "google", "apple"]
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


def installs(response) -> list[dict]:
    return [install for device in response.json()["items"] for install in device["installs"]]


def test_installs_of_one_phone_are_one_row_with_its_installs_inside(client, auth):
    admin = auth(settings.admins[0])
    phone = 'device="a1b2c3d4e5f60708", model="SM-S928B"'
    ask(client, channel="production", device="first", extra=phone)
    ask(client, channel="production", device="other", extra='device="0f0e0d0c0b0a0908"')
    ask(client, channel="production", device="second", extra=phone)
    ask(client, channel="production", device="old")                           # an app from before it sent its device
    ask(client, channel="production", device="first", extra='device="<script>"')  # a bad id keeps the known one
    page = client.get("/api/admin/app-devices", headers=admin).json()
    assert page["total"] == 3
    assert [(d["device_id"], [i["client_id"] for i in d["installs"]]) for d in page["items"]] == [
        ("a1b2c3d4e5f60708", ["first", "second"]), (None, ["old"]), ("0f0e0d0c0b0a0908", ["other"])]
    one = client.get("/api/admin/app-devices?page=2&page_size=1", headers=admin).json()
    assert one["total"] == 3 and [d["device_id"] for d in one["items"]] == [None]


def test_the_first_visit_with_the_device_names_the_install_for_its_earlier_launches_and_checks(client, auth):
    admin = auth(settings.admins[0])
    install = "5a5a5a5a-0000-4000-8000-000000000001"
    ask(client, channel="production", device=install)
    visit = {"app_version": "1.0.0", "source": "google", "install_id": install}
    client.post("/api/mobile/visit", json=visit)
    client.post("/api/mobile/visit", json={**visit, "device_id": "a1b2c3d4e5f60708"})
    assert [(d["device_id"], [i["client_id"] for i in d["installs"]])
            for d in client.get("/api/admin/app-devices", headers=admin).json()["items"]] == [("a1b2c3d4e5f60708", [install])]
    launches = client.get("/api/admin/app-visits?grouped=false", headers=admin).json()["items"]
    assert [v["device_id"] for v in launches] == ["a1b2c3d4e5f60708"] * 2


def test_an_install_shows_who_signed_in_before_its_checks_carry_the_account(client, auth):
    # Expo sends extra params only from the check after they were set: the install's launches know the account first
    install = "ee6599ad-0b97-40cd-917b-96c0b640ec8d"
    person = auth("signed-in-install@example.ru")
    admin = auth(settings.admins[0])
    assert ask(client, channel="production", device=install).status_code == 204
    shown = lambda: next(d for d in installs(client.get("/api/admin/app-devices", headers=admin)) if d["client_id"] == install)
    assert shown()["account"] is None, "no launch with an account yet"
    assert client.post("/api/mobile/visit", json={"app_version": "1.0.1", "source": "rustore", "install_id": install},
                       headers=person).status_code in (200, 201)
    me = client.get("/api/auth/me", headers=person).json()["user"]["id"]
    assert shown()["account"] == {"id": me, "email": "signed-in-install@example.ru"}


def test_an_install_keeps_the_date_of_its_first_check(client, auth):
    install = "1d2c3b4a-0000-4000-8000-000000000001"
    admin = auth(settings.admins[0])
    shown = lambda: next(d for d in installs(client.get("/api/admin/app-devices", headers=admin)) if d["client_id"] == install)
    ask(client, channel="production", device=install)
    first = shown()
    assert first["installed_at"] and first["installed_at"] == first["last_seen_at"]
    ask(client, channel="production", device=install)
    again = shown()
    assert again["installed_at"] == first["installed_at"] and again["last_seen_at"] >= first["last_seen_at"]


def test_the_update_log_tells_the_store_channel_the_update_came_through(client, db, auth, tmp_path):
    admin = auth(settings.admins[0])
    rustore = app_updates.publish(db, dist(tmp_path, "rustore"), RUNTIME, "production")
    google = app_updates.publish(db, dist(tmp_path, "google"), RUNTIME, "production", store="google")
    ask(client, channel="production", device="rustore-phone")
    ask(client, channel="production", device="rustore-phone", current=rustore.id)
    ask(client, channel="production", device="google-phone")
    ask(client, channel="production", device="google-phone", current=google.id)
    ask(client, channel="production", device="google-phone")
    log = client.get("/api/admin/app-update-events", headers=admin).json()["items"]
    assert {(e["client_id"], e["kind"], e["store"]) for e in log} == {
        ("rustore-phone", "applied", "rustore"), ("google-phone", "applied", "google"), ("google-phone", "embedded", "google")}


def test_a_device_is_not_offered_again_the_update_that_failed_on_it(client, db, key, tmp_path):
    good = app_updates.publish(db, dist(tmp_path, "good"), RUNTIME, "production")
    bad = app_updates.publish(db, dist(tmp_path, "bad"), RUNTIME, "production")
    assert part(ask(client, channel="production", device="p"), key)[1]["id"] == bad.id
    assert ask(client, channel="production", device="p", current=good.id, failed=[bad.id]).status_code == 204
    assert part(ask(client, channel="production", device="q"), key)[1]["id"] == bad.id, "other devices still get it"


def test_a_store_build_waits_for_production_and_admins_see_whose_phone_it_is(client, db, auth, key, tmp_path):
    owner = auth("phone-owner@example.ru")
    owner_id = client.get("/api/auth/me", headers=owner).json()["user"]["id"]
    admin = auth(settings.admins[0])
    trial = app_updates.publish(db, dist(tmp_path, "trial"), RUNTIME, "test")
    extra = f'account="{owner_id}", model="Pixel 7"'
    assert ask(client, channel="production", device="phone", extra=extra).status_code == 204, "the test channel is not a store build's"
    assert part(ask(client, channel="test", device="dev-phone"), key)[1]["id"] == trial.id
    phone = next(d for d in installs(client.get("/api/admin/app-devices", headers=admin)) if d["client_id"] == "phone")
    assert phone["account"] == {"id": owner_id, "email": "phone-owner@example.ru"} and phone["model"] == "Pixel 7"
    assert "marked" not in phone and "label" not in phone
    assert client.post("/api/admin/app-devices/phone", json={"marked": True}, headers=admin).status_code in (404, 405)
    assert client.get("/api/admin/app-devices", headers=owner).status_code == 404


def test_every_install_shows_the_kind_of_build_it_says_it_is(client, auth):
    admin = auth(settings.admins[0])
    ask(client, channel="production", device="pre", extra='model="SM-S928B", build="rustore-prerelease"')
    ask(client, channel="production", device="rel", extra='build="rustore-release"')
    ask(client, channel="test", device="dev", extra='build="dev"')
    ask(client, channel="production", device="play", extra='build="google-release"')
    ask(client, channel="production", device="iphone", extra='build="apple-release"', platform="ios")
    ask(client, channel="production", device="iphone-pre", extra='build="apple-prerelease"', platform="ios")
    ask(client, channel="production", device="old")                        # a build from before it said
    ask(client, channel="production", device="odd", extra='build="<script>"')
    items = {d["client_id"]: d["build"] for d in installs(client.get("/api/admin/app-devices", headers=admin))}
    assert items == {"pre": "rustore-prerelease", "rel": "rustore-release", "dev": "dev", "play": "google-release",
                     "iphone": "apple-release", "iphone-pre": "apple-prerelease", "old": "", "odd": ""}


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
    ask(client, channel="production", device="s24", current=first.id, extra=extra)     # now runs 1.0.1
    ask(client, channel="production", device="s24", current=first.id, extra=extra)     # the same: no event
    ask(client, channel="production", device="s24", current=first.id, failed=[second.id],
        fatal="TypeError: boom", extra=extra)                                          # 1.0.2 failed to start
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


def big(text: str, seed: int = 0) -> str:
    # a bundle large enough for bsdiff to beat a full download, with a small edit marked by text
    body = "".join(f"function f{i}(){{return {i * 7 + seed};}}\n" for i in range(4000))
    return body + text


def launch(client, key, update_id, current, im="bsdiff", requested=None):
    name, manifest = part(ask(client, current=current), key)
    headers = {"expo-current-update-id": current, "expo-requested-update-id": requested or update_id}
    if im:
        headers["a-im"] = im
    return manifest, client.get(manifest["launchAsset"]["url"].replace("http://testserver", ""), headers=headers)


def test_a_phone_gets_a_patch_from_the_store_build_or_the_update_it_runs_and_a_full_file_otherwise(client, db, key, tmp_path):
    import bsdiff4
    from app.models import AppUpdateClient, AppUpdatePatch
    embedded = "6bf7a4dd-834c-4588-a710-4caca003ee8f"
    store_js = big("store").encode()
    app_updates.register_base(db, embedded, store_js, RUNTIME, "rustore 1.0.0")
    first = app_updates.publish(db, dist(tmp_path, big("first")), RUNTIME, "test")
    assert {(p.base_id, p.update_id) for p in db.scalars(select(AppUpdatePatch))} == {(embedded, first.id)}

    manifest, answer = launch(client, key, first.id, embedded)
    assert manifest["launchAsset"]["url"].startswith("http://testserver/api/mobile/updates/files/")
    assert answer.status_code == 226 and answer.headers["im"] == "bsdiff"
    assert answer.headers["expo-base-update-id"] == embedded
    assert len(answer.content) < len(big("first")) / 10
    built = bsdiff4.patch(store_js, answer.content)
    assert base64.urlsafe_b64encode(hashlib.sha256(built).digest()).rstrip(b"=").decode() == manifest["launchAsset"]["hash"]

    assert launch(client, key, first.id, embedded, im=None)[1].content == big("first").encode(), "no A-IM: the full file"
    unknown = launch(client, key, first.id, "22222222-2222-2222-2222-222222222222")[1]
    assert unknown.status_code == 200 and unknown.content == big("first").encode(), "an unknown base: the full file"
    stale = launch(client, key, first.id, embedded, requested="33333333-3333-3333-3333-333333333333")[1]
    assert stale.status_code == 200, "a patch builds only the requested update's own file"

    # the next update patches from what phones run now: the store build and the first update
    ask(client, current=first.id, device="device-2")
    assert db.scalar(select(AppUpdateClient.update_id).where(AppUpdateClient.client_id == "device-2")) == first.id
    second = app_updates.publish(db, dist(tmp_path, big("second")), RUNTIME, "test")
    assert {p.base_id for p in db.scalars(select(AppUpdatePatch).where(AppUpdatePatch.update_id == second.id))} == {embedded, first.id}
    answer = launch(client, key, second.id, first.id)[1]
    assert answer.status_code == 226 and bsdiff4.patch(big("first").encode(), answer.content) == big("second").encode()


def test_a_patch_that_saves_little_is_not_kept_and_prod_sends_the_full_file_to_the_bucket(client, db, key, tmp_path, monkeypatch):
    from app.models import AppUpdatePatch
    app_updates.register_base(db, "6bf7a4dd-834c-4588-a710-4caca003ee8f", b"unrelated", RUNTIME)
    update = app_updates.publish(db, dist(tmp_path, "tiny"), RUNTIME, "test")
    assert db.scalars(select(AppUpdatePatch)).all() == []
    monkeypatch.setattr(settings, "app_updates_store", "s3")
    monkeypatch.setattr(app_updates, "file_url", lambda key: f"https://bucket.example/{key}")
    monkeypatch.setattr(app_updates, "load_file", lambda key: None)
    launch_key = json.loads(update.files)["launchAsset"]["key"]
    answer = client.get(f"/api/mobile/updates/files/{launch_key}", headers={"a-im": "bsdiff"}, follow_redirects=False)
    assert answer.status_code == 302 and answer.headers["location"] == f"https://bucket.example/{launch_key}"
    assert client.get("/api/mobile/updates/files/not-a-key").status_code == 404


def test_the_base_of_a_store_build_comes_from_its_apk(tmp_path):
    import zipfile
    apk = tmp_path / "app.apk"
    with zipfile.ZipFile(apk, "w") as archive:
        archive.writestr("assets/app.manifest", json.dumps({"id": "6BF7A4DD-834C-4588-A710-4CACA003EE8F", "assets": []}))
        archive.writestr("assets/index.android.bundle", b"hermes")
    assert app_updates.base_from_apk(apk) == ("6bf7a4dd-834c-4588-a710-4caca003ee8f", b"hermes")


def test_every_store_build_gets_the_updates_of_its_own_store_only(client, db, auth, key, tmp_path):
    rustore = app_updates.publish(db, dist(tmp_path, "rustore"), RUNTIME, "production")
    google = app_updates.publish(db, dist(tmp_path, "google"), RUNTIME, "production", store="google")
    assert (rustore.store, google.store, google.number) == ("rustore", "google", 2)

    def offered(**headers):
        answer = client.get("/api/mobile/updates/manifest", headers={"expo-platform": "android", "expo-runtime-version": RUNTIME,
                                                                     "expo-channel-name": "production", "eas-client-id": "d", **headers})
        return part(answer, key)[1]["id"] if answer.status_code == 200 else None

    # the Google build names its store from the first check after the install, before its JS ever ran
    assert offered(**{"arcana-store": "google"}) == google.id
    assert offered(**{"arcana-store": "rustore"}) == rustore.id
    # RuStore's 1.0.0 has no such header: it stays on RuStore's updates, whatever its JS says later
    assert offered() == rustore.id
    assert offered(**{"arcana-store": "elsewhere"}) == rustore.id

    # a rollback stays in its store: Google's falls back to the build's own JS, RuStore's keeps its update
    assert app_updates.roll_back(db, google) is None
    assert offered(**{"arcana-store": "google"}) is None and offered() == rustore.id
    with pytest.raises(ValueError):
        app_updates.publish(db, dist(tmp_path, "x"), RUNTIME, "test", store="apple")
    admin = auth(settings.admins[0])
    items = client.get("/api/admin/app-updates", headers=admin).json()["items"]
    assert {row["number"]: row["store"] for row in items} == {1: "rustore", 2: "google"}


def test_patches_come_only_from_the_same_store(db, key, tmp_path):
    from app.models import AppUpdatePatch
    app_updates.register_base(db, "6bf7a4dd-834c-4588-a710-4caca003ee8f", big("store").encode(), RUNTIME, "rustore 1.0.0")
    app_updates.register_base(db, "7cf7a4dd-834c-4588-a710-4caca003ee8f", big("store").encode(), RUNTIME, "google 1.0.0",
                              store="google")
    update = app_updates.publish(db, dist(tmp_path, big("next")), RUNTIME, "test", store="google")
    assert {p.base_id for p in db.scalars(select(AppUpdatePatch).where(AppUpdatePatch.update_id == update.id))} == {
        "7cf7a4dd-834c-4588-a710-4caca003ee8f"}


def test_the_base_of_a_google_build_comes_from_its_bundle(tmp_path):
    import zipfile
    aab = tmp_path / "app.aab"
    with zipfile.ZipFile(aab, "w") as archive:
        archive.writestr("base/assets/app.manifest", json.dumps({"id": "7CF7A4DD-834C-4588-A710-4CACA003EE8F", "assets": []}))
        archive.writestr("base/assets/index.android.bundle", b"hermes")
    assert app_updates.base_from_apk(aab) == ("7cf7a4dd-834c-4588-a710-4caca003ee8f", b"hermes")


def test_updates_published_before_stores_were_told_apart_are_rustore_ones():
    import sqlite3
    from app import schema
    cur = sqlite3.connect(":memory:").cursor()
    cur.execute("CREATE TABLE app_updates (id TEXT PRIMARY KEY)")
    cur.execute("INSERT INTO app_updates (id) VALUES ('a')")
    assert schema.update_store(cur) == {"app_updates.store": "added"}
    assert cur.execute("SELECT store FROM app_updates").fetchone() == ("rustore",)
    assert schema.update_store(cur) == {}


def test_the_app_store_build_gets_its_own_ios_updates(client, db, key, tmp_path):
    android = app_updates.publish(db, dist(tmp_path, "android"), RUNTIME, "production")
    ios_dist = dist(tmp_path, "ios")
    meta = json.loads((ios_dist / "metadata.json").read_text())
    meta["fileMetadata"] = {"ios": meta["fileMetadata"]["android"]}
    (ios_dist / "metadata.json").write_text(json.dumps(meta))
    with pytest.raises(ValueError):
        app_updates.publish(db, ios_dist, RUNTIME, "production", store="google")
    apple = app_updates.publish(db, ios_dist, RUNTIME, "production", store="apple")

    def ask_as(platform, store=None):
        headers = {"expo-platform": platform, "expo-runtime-version": RUNTIME, "expo-channel-name": "production",
                   "eas-client-id": f"{platform}-{store}", **({"arcana-store": store} if store else {})}
        return client.get("/api/mobile/updates/manifest", headers=headers)

    assert part(ask_as("ios", "apple"), key)[1]["id"] == apple.id
    assert part(ask_as("ios"), key)[1]["id"] == apple.id, "an iPhone is the App Store's even without the header"
    assert part(ask_as("android"), key)[1]["id"] == android.id
    # a store and a platform that do not go together: no update at all, never another platform's JS
    assert ask_as("ios", "google").status_code == 400 and ask_as("android", "apple").status_code == 400
    assert ask_as("web").status_code == 400


def test_the_base_of_an_app_store_build_comes_from_its_ipa(tmp_path):
    import zipfile
    ipa = tmp_path / "app.ipa"
    with zipfile.ZipFile(ipa, "w") as archive:
        archive.writestr("Payload/ArcanaSense.app/EXUpdates.bundle/app.manifest",
                         json.dumps({"id": "8DF7A4DD-834C-4588-A710-4CACA003EE8F", "assets": []}))
        archive.writestr("Payload/ArcanaSense.app/main.jsbundle", b"hermes-ios")
    assert app_updates.base_from_apk(ipa) == ("8df7a4dd-834c-4588-a710-4caca003ee8f", b"hermes-ios")


def test_the_admin_sees_the_full_size_and_the_patches_phones_download(client, db, auth, key, tmp_path):
    embedded = "6bf7a4dd-834c-4588-a710-4caca003ee8f"
    app_updates.register_base(db, embedded, big("store").encode(), RUNTIME, "rustore 1.0.0")
    first = app_updates.publish(db, dist(tmp_path, big("first")), RUNTIME, "test")
    ask(client, current=first.id, device="device-2")
    app_updates.publish(db, dist(tmp_path, big("second")), RUNTIME, "test")
    items = client.get("/api/admin/app-updates", headers=auth(settings.admins[0])).json()["items"]
    second, older = items[0], items[1]
    assert second["size"] == len(big("second")) and older["size"] == len(big("first"))
    # from the store build's own JS and from the update a phone runs, smaller than the full file
    assert [p["from"] for p in second["patches"]] == [None, first.number]
    assert all(0 < p["size"] < second["size"] / 10 for p in second["patches"])
    assert [p["from"] for p in older["patches"]] == [None]



def test_one_update_is_one_version_in_every_store(db, tmp_path):
    google = app_updates.publish(db, dist(tmp_path, "google"), RUNTIME, "test", store="google")
    rustore = app_updates.publish(db, dist(tmp_path, "rustore"), RUNTIME, "test", store="rustore", number=google.number)
    assert google.number == rustore.number
    assert app_updates.update_label(RUNTIME, google.number) == app_updates.update_label(RUNTIME, rustore.number)
    with pytest.raises(ValueError):
        app_updates.publish(db, dist(tmp_path, "again"), RUNTIME, "test", store="rustore", number=google.number)
    assert app_updates.publish(db, dist(tmp_path, "next"), RUNTIME, "test", store="google").number == google.number + 1


def test_versions_are_three_numbers_without_a_plus():
    from app.app_version import update_label
    assert update_label("1.0.0", 2) == "1.0.2" and update_label("1.2.0", 7) == "1.2.7" and update_label("1.0.0", None) == "1.0.0"


def test_a_visit_shows_the_phone_model_its_install_reported_in_update_checks(client, auth):
    admin = auth(settings.admins[0])
    install = "6b6b6b6b-0000-4000-8000-000000000001"
    ask(client, channel="production", device=install, extra='model="SM-S928B"')
    client.post("/api/mobile/visit", json={"app_version": "1.0.0", "source": "google", "install_id": install})
    group = client.get("/api/admin/app-visits", headers=admin).json()["items"][0]
    launch = client.get("/api/admin/app-visits?grouped=false", headers=admin).json()["items"][0]
    assert group["model"] == launch["model"] == "SM-S928B"


def test_the_migration_drops_device_marks_and_labels():
    import sqlite3
    from app import schema
    cur = sqlite3.connect(":memory:").cursor()
    cur.execute("CREATE TABLE app_update_clients (client_id TEXT PRIMARY KEY, model TEXT, marked BOOLEAN NOT NULL DEFAULT 0, "
                "label VARCHAR(100) NOT NULL DEFAULT '')")
    cur.execute("INSERT INTO app_update_clients VALUES ('phone', 'Pixel 7', 1, 'owner')")
    assert schema.drop_device_marks(cur) == {"app_update_clients.marked": "снята", "app_update_clients.label": "снята"}
    assert [r[1] for r in cur.execute("PRAGMA table_info(app_update_clients)")] == ["client_id", "model"]
    assert cur.execute("SELECT * FROM app_update_clients").fetchall() == [("phone", "Pixel 7")]
    assert schema.drop_device_marks(cur) == {}
