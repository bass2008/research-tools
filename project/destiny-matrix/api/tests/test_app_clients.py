from sqlalchemy import select

from app import geo
from app.config import settings
from app.models import AppVisit, User
from test_geo import KZ, US, at

INSTALL = "a83e3d46-0433-4965-a4e4-5d1b7c2f9e10"


def test_an_app_visit_is_its_version_sdk_ids_and_country(client, auth, db):
    owner = auth("app-visit@example.ru")
    uid = db.scalar(select(User.id).where(User.email == "app-visit@example.ru"))

    def visit(ip, **fields):
        body = {"app_version": "0.2.0 (3)", "source": "rustore", **fields}
        answer = client.post("/api/mobile/visit", json=body, headers=at(ip, owner))
        assert answer.status_code == 200, answer.text
        return answer

    assert visit(US, appmetrica_id="1234567890").headers[geo.HEADER] == "US"
    visit(US, appmetrica_id="1234567890")                          # the same set — the same group
    visit(KZ, appmetrica_id="1234567890")                          # another country — the same group, a second country
    visit(KZ, appmetrica_id="1234567890", app_version="0.2.1 (4)")  # an update — the same group, now on 0.2.1
    visit(KZ)                                                      # no SDK answered; the latest launch, on 0.2.0
    visit(KZ, source="google")
    visit(KZ, source="apple", app_version="0.2.2 (5)")
    assert len(db.scalars(select(AppVisit).where(AppVisit.user_id == uid)).all()) == 7

    admin = auth(settings.admins[0])
    mine = client.get(f"/api/admin/users/{uid}/visits", headers=admin).json()
    apps = mine["apps"]
    # apps before 1.0.1 send the store's build number in brackets: it is not kept, versions are three numbers
    # neither a country, an AppMetrica id (new on a reinstall) nor a version is a group of its own: the group lists
    # them and shows the version of its latest launch
    assert sorted((a["app_version"], ",".join(a["appmetrica_ids"]), a["country"], a["source"]) for a in apps) == [
        ("0.2.0", "", "KZ", "google"), ("0.2.0", "1234567890", "US, KZ", "rustore"), ("0.2.2", "", "KZ", "apple")]
    assert all("firebase_id" not in a for a in apps)
    assert {a["source"] for a in apps} == {"rustore", "google", "apple"}
    assert [a["last_seen_at"] for a in apps] == sorted((a["last_seen_at"] for a in apps), reverse=True)
    us = next(a for a in apps if a["country"] == "US, KZ")
    assert us["first_seen_at"] < us["last_seen_at"]
    assert mine["launches_total"] == 7 and len(mine["launches"]) == 7
    details = client.get(f"/api/admin/users/{uid}/details", headers=admin).json()["visits"]
    assert details["app_versions"] == ["0.2.0", "0.2.1", "0.2.2"]


def test_an_app_visit_takes_plain_values_and_a_launch_without_an_account_needs_its_install(client, auth, db):
    assert client.post("/api/mobile/visit", json={"app_version": "0.2.0", "source": "rustore"}).status_code == 200
    assert db.scalars(select(AppVisit)).all() == []
    owner = auth("app-visit-bad@example.ru")
    for body in ({"app_version": "0.2.0", "source": "appstore"}, {"app_version": "", "source": "rustore"},
                 {"app_version": "0.2.0", "source": "rustore", "appmetrica_id": "<script>"},
                 {"app_version": "1" * 40, "source": "rustore"},
                 {"app_version": "0.2.0", "source": "rustore", "install_id": "not-an-install"}):
        assert client.post("/api/mobile/visit", json=body, headers=owner).status_code == 422, body


def test_every_launch_is_a_row_the_groups_are_counted_from_them_and_the_sign_in_takes_the_launches_before_it(
        client, auth, db):
    def visit(headers=None, **fields):
        body = {"app_version": "1.0.0 (1)", "source": "rustore", "install_id": INSTALL, **fields}
        assert client.post("/api/mobile/visit", json=body, headers=headers or at(KZ)).status_code == 200

    admin = auth(settings.admins[0])
    every = lambda: client.get("/api/admin/app-visits?grouped=false", headers=admin).json()
    groups = lambda: client.get("/api/admin/app-visits", headers=admin).json()
    visit()
    visit()
    visit(app_version="1.0.0+2 (1)")                         # an update before the sign-in: the same group, on 1.0.2
    assert every()["total"] == 3 and groups()["total"] == 1
    assert [(i["users"], i["install_ids"], i["app_version"]) for i in groups()["items"]] == [([], [INSTALL], "1.0.2")]

    owner = auth("app-install@example.ru")
    uid = db.scalar(select(User.id).where(User.email == "app-install@example.ru"))
    visit(at(KZ, owner), app_version="1.0.0+2 (1)")
    db.expire_all()
    assert [r.user_id for r in db.scalars(select(AppVisit)).all()] == [uid] * 4
    assert every()["total"] == 4 and [i["user"]["id"] for i in every()["items"]] == [uid] * 4
    assert [i["seen_at"] for i in every()["items"]] == sorted((i["seen_at"] for i in every()["items"]), reverse=True)
    grouped = groups()["items"]
    assert [([u["id"] for u in i["users"]], i["app_version"]) for i in grouped] == [([uid], "1.0.2")]
    assert all(i["first_seen_at"] < i["last_seen_at"] for i in grouped)
    mine = client.get(f"/api/admin/users/{uid}/visits", headers=admin).json()
    assert [a["install_ids"] for a in mine["apps"]] == [[INSTALL]] and mine["launches_total"] == 4

    visit()                                                  # signed out on the same phone, back on 1.0.0
    # the same group: a launch without an account is not listed among its accounts; the version is the latest launch's
    assert [([u["id"] for u in i["users"]], i["app_version"]) for i in groups()["items"]] == [([uid], "1.0.0")]


def test_the_mobile_tab_lists_app_visits_of_every_account_with_its_login(client, auth):
    first, second = auth("app-tab-one@example.ru"), auth("app-tab-two@example.ru")
    client.post("/api/mobile/visit", json={"app_version": "0.2.0 (3)", "source": "rustore"}, headers=at(US, first))
    client.post("/api/mobile/visit", json={"app_version": "0.2.0 (3)", "source": "google"}, headers=at(KZ, second))
    admin = auth(settings.admins[0])
    for grouped in ("true", "false"):
        login = (lambda i: i["users"][0]["email"]) if grouped == "true" else (lambda i: i["user"]["email"])
        page = client.get(f"/api/admin/app-visits?page=1&page_size=1&grouped={grouped}", headers=admin).json()
        assert page["total"] == 2 and len(page["items"]) == 1
        assert login(page["items"][0]) == "app-tab-two@example.ru" and page["items"][0]["source"] == "google"
        rest = client.get(f"/api/admin/app-visits?page=2&page_size=1&grouped={grouped}", headers=admin).json()["items"]
        assert [login(i) for i in rest] == ["app-tab-one@example.ru"]
    assert client.get("/api/admin/app-visits", headers=first).status_code == 404


def test_the_migrations_turn_every_group_into_its_first_and_last_launch_and_drop_the_groups(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from app import schema
    from app.db import Base
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'before.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.exec_driver_sql("INSERT INTO users(id,email,password_hash,created_at,auth_version,has_password) "
                                   "VALUES(3,'old@example.com','hash',CURRENT_TIMESTAMP,0,1)")
        # app_clients as it was before 029: no install, an account always
        connection.exec_driver_sql(
            "CREATE TABLE app_clients (id INTEGER NOT NULL PRIMARY KEY, "
            "user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, app_version VARCHAR(32) NOT NULL, "
            "appmetrica_id VARCHAR(64), firebase_id VARCHAR(128), country VARCHAR(7), source VARCHAR(16) NOT NULL, "
            "first_seen_at DATETIME NOT NULL, last_seen_at DATETIME NOT NULL)")
        connection.exec_driver_sql(
            "CREATE UNIQUE INDEX ux_app_clients_visit ON app_clients (user_id, app_version, ifnull(appmetrica_id, ''), "
            "ifnull(firebase_id, ''), ifnull(country, ''))")
        connection.exec_driver_sql("INSERT INTO app_clients VALUES (1, 3, '0.1.6 (1)', NULL, NULL, 'RU', 'local', "
                                   "'2026-11-26 17:28:18', '2026-11-26 18:40:57')")
        connection.exec_driver_sql("INSERT INTO app_clients VALUES (2, 3, '0.1.7 (1)', NULL, NULL, 'RU', 'local', "
                                   "'2026-11-27 10:00:00', '2026-11-27 10:00:00')")
        # a launch app_visits already has beside its group: not doubled
        connection.exec_driver_sql("INSERT INTO app_visits(user_id, app_version, country, source, seen_at) "
                                   "VALUES (3, '0.1.6 (1)', 'RU', 'local', '2026-11-26 18:40:57')")
        connection.exec_driver_sql("CREATE TABLE schema_migrations(id TEXT PRIMARY KEY)")
        for migration, _ in schema.MIGRATIONS:
            if migration not in {"029_app_install", "031_app_visits"}:
                connection.exec_driver_sql("INSERT INTO schema_migrations(id) VALUES(?)", (migration,))
    monkeypatch.setattr(schema, "engine", engine)
    assert len(schema.migrate()) == 2
    assert schema.migrate() == []
    with Session(engine) as session:
        rows = session.scalars(select(AppVisit).order_by(AppVisit.seen_at)).all()
        assert [(r.user_id, r.install_id, r.app_version, r.country, str(r.seen_at)) for r in rows] == [
            (3, None, "0.1.6 (1)", "RU", "2026-11-26 17:28:18"), (3, None, "0.1.6 (1)", "RU", "2026-11-26 18:40:57"),
            (3, None, "0.1.7 (1)", "RU", "2026-11-27 10:00:00")]
    with engine.connect() as connection:
        assert "app_clients" not in {r[0] for r in connection.exec_driver_sql(
            "SELECT name FROM sqlite_master WHERE type='table'")}
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    engine.dispose()


def test_a_visit_counts_its_time_on_screen_and_a_group_sums_it(client, auth, db):
    import datetime as dt
    other = "b83e3d46-0433-4965-a4e4-5d1b7c2f9e10"

    def visit():
        answer = client.post("/api/mobile/visit", json={"app_version": "1.0.0 (1)", "source": "rustore", "install_id": INSTALL},
                             headers=at(KZ))
        return answer.json()["visit_id"]

    def time(visit_id, seconds, install=INSTALL):
        return client.post(f"/api/mobile/visit/{visit_id}/time", json={"seconds": seconds, "install_id": install},
                           headers=at(KZ))

    first = visit()
    assert time(first, 600).json()["duration_seconds"] == 10      # no more than the time since the visit began
    row = db.get(AppVisit, first)
    row.seen_at = row.seen_at - dt.timedelta(minutes=5)
    db.commit()
    assert time(first, 120).json()["duration_seconds"] == 120
    assert time(first, 60).json()["duration_seconds"] == 120      # a late, smaller count changes nothing
    assert time(first, 125).status_code == 422                     # ten-second ticks only
    assert time(first, 130, install=other).status_code == 404      # another phone's visit
    second = visit()
    db.get(AppVisit, second).seen_at -= dt.timedelta(minutes=1)
    db.commit()
    time(second, 50)

    admin = auth(settings.admins[0])
    every = client.get("/api/admin/app-visits?grouped=false", headers=admin).json()["items"]
    assert sorted(i["duration_seconds"] for i in every) == [50, 120]
    group = client.get("/api/admin/app-visits", headers=admin).json()["items"]
    assert [g["duration_seconds"] for g in group] == [170]


def test_a_visit_keeps_the_language_of_the_app_and_the_admin_sees_it_beside_the_country(client, auth, db):
    owner = auth("app-visit-locale@example.ru")
    uid = db.scalar(select(User.id).where(User.email == "app-visit-locale@example.ru"))
    for language in ("en", "ru", "en-GB,en;q=0.9", None):
        headers = {**at(KZ, owner), **({"Accept-Language": language} if language else {})}
        assert client.post("/api/mobile/visit", json={"app_version": "1.0.0 (1)", "source": "google"}, headers=headers).status_code == 200
    rows = db.scalars(select(AppVisit).where(AppVisit.user_id == uid).order_by(AppVisit.id)).all()
    assert [r.locale for r in rows] == ["en", "ru", "en", "ru"]
    admin = auth(settings.admins[0])
    mine = client.get(f"/api/admin/users/{uid}/visits", headers=admin).json()
    assert sorted((a["country"], a["locale"]) for a in mine["apps"]) == [("KZ", "en"), ("KZ", "ru")]
    assert {launch["locale"] for launch in mine["launches"]} == {"en", "ru"}
    grouped = client.get("/api/admin/app-visits", headers=admin).json()["items"]
    assert {(item["locale"], user["id"]) for item in grouped for user in item["users"]} >= {("en", uid), ("ru", uid)}


def test_the_language_column_is_added_to_existing_visits_which_keep_none(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from app import schema
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'before.db'}")
    with engine.begin() as connection:
        # a base with users is a live one: migrations run on it (schema.migrate)
        connection.exec_driver_sql("CREATE TABLE users (id INTEGER NOT NULL PRIMARY KEY)")
        connection.exec_driver_sql(
            "CREATE TABLE app_visits (id INTEGER NOT NULL PRIMARY KEY, user_id INTEGER, install_id VARCHAR(64), "
            "app_version VARCHAR(32) NOT NULL, appmetrica_id VARCHAR(64), firebase_id VARCHAR(128), country VARCHAR(7), "
            "source VARCHAR(16) NOT NULL, seen_at DATETIME NOT NULL, duration_seconds INTEGER)")
        connection.exec_driver_sql("INSERT INTO app_visits(app_version, country, source, seen_at) VALUES ('1.0.0', 'RU', 'rustore', '2026-12-01')")
        connection.exec_driver_sql("CREATE TABLE schema_migrations(id TEXT PRIMARY KEY)")
        for migration, _ in schema.MIGRATIONS:
            if migration != "033_visit_locale":
                connection.exec_driver_sql("INSERT INTO schema_migrations(id) VALUES(?)", (migration,))
    monkeypatch.setattr(schema, "engine", engine)
    schema.migrate()
    with engine.connect() as connection:
        assert connection.exec_driver_sql("SELECT country, locale FROM app_visits").all() == [("RU", None)]
    engine.dispose()


def test_a_version_is_three_numbers_whatever_an_older_app_sends():
    from app.app_version import version_label
    assert version_label("1.0.0 (1)") == "1.0.0"
    assert version_label("1.0.0+7 (1)") == "1.0.7"
    assert version_label("1.2.0+3") == "1.2.3"
    assert version_label("1.0.1") == "1.0.1"
    assert version_label("dev (2)") == "dev"


def test_the_migration_takes_the_build_number_off_the_launches_already_written():
    import sqlite3
    from app import schema
    con = sqlite3.connect(":memory:")
    cur = con.cursor()
    cur.execute("CREATE TABLE app_visits (id INTEGER PRIMARY KEY, app_version VARCHAR(32) NOT NULL)")
    cur.executemany("INSERT INTO app_visits (app_version) VALUES (?)", [("1.0.0 (1)",), ("0.1.6 (1)",), ("1.0.0+2 (1)",), ("1.0.1",)])
    assert schema.app_version_label(cur) == {"app_visits.app_version": "3 строк без номера сборки"}
    assert [r[0] for r in cur.execute("SELECT app_version FROM app_visits ORDER BY id")] == ["1.0.0", "0.1.6", "1.0.2", "1.0.1"]
    assert schema.app_version_label(cur) == {}



def test_the_migration_drops_the_firebase_id_the_app_never_sent():
    import sqlite3
    from app import schema
    con = sqlite3.connect(":memory:")
    cur = con.cursor()
    cur.execute("CREATE TABLE app_visits (id INTEGER PRIMARY KEY, install_id VARCHAR(64), app_version VARCHAR(32) NOT NULL, "
                "appmetrica_id VARCHAR(64), firebase_id VARCHAR(128), country VARCHAR(7), source VARCHAR(16) NOT NULL)")
    cur.execute("CREATE INDEX ix_app_visits_install_id ON app_visits (install_id)")
    cur.execute("INSERT INTO app_visits (install_id, app_version, source) VALUES ('a', '1.0.1', 'google')")
    assert schema.drop_visit_firebase_id(cur) == {"app_visits.firebase_id": "снята"}
    assert "firebase_id" not in {r[1] for r in cur.execute("PRAGMA table_info(app_visits)")}
    assert cur.execute("SELECT install_id, app_version FROM app_visits").fetchall() == [("a", "1.0.1")]
    assert schema.drop_visit_firebase_id(cur) == {}, "a second run finds nothing to do"


def test_the_migration_dates_older_installs_by_their_earliest_launch():
    import sqlite3
    from app import schema
    con = sqlite3.connect(":memory:")
    cur = con.cursor()
    cur.execute("CREATE TABLE app_update_clients (client_id VARCHAR(64) PRIMARY KEY, last_seen_at DATETIME NOT NULL)")
    cur.execute("CREATE TABLE app_visits (id INTEGER PRIMARY KEY, install_id VARCHAR(64), seen_at DATETIME NOT NULL)")
    cur.executemany("INSERT INTO app_update_clients VALUES (?, ?)", [("a", "2026-12-04 10:00:00"), ("b", "2026-12-04 12:00:00")])
    cur.executemany("INSERT INTO app_visits (install_id, seen_at) VALUES (?, ?)",
                    [("a", "2026-12-01 09:00:00"), ("a", "2026-12-03 09:00:00")])
    assert schema.update_client_first_seen(cur) == {"app_update_clients.first_seen_at": "2 установок"}
    assert dict(cur.execute("SELECT client_id, first_seen_at FROM app_update_clients")) == {
        "a": "2026-12-01 09:00:00", "b": "2026-12-04 12:00:00"}
    assert schema.update_client_first_seen(cur) == {}



def test_the_groups_put_the_installs_of_one_phone_together(client, auth):
    def visit(install, **fields):
        body = {"app_version": "1.0.0", "source": "google", "install_id": install, **fields}
        assert client.post("/api/mobile/visit", json=body, headers=at(KZ)).status_code == 200

    first, second, alone = INSTALL, "b83e3d46-0433-4965-a4e4-5d1b7c2f9e10", "c83e3d46-0433-4965-a4e4-5d1b7c2f9e10"
    visit(first, appmetrica_id="aaaa1111")
    visit(first, appmetrica_id="aaaa1111", device_id="a1b2c3d4e5f60708")
    visit(second, appmetrica_id="bbbb2222", device_id="a1b2c3d4e5f60708")    # reinstalled: new install, new SDK id
    visit(alone)                                                              # an app from before it sent its device
    admin = auth(settings.admins[0])
    groups = client.get("/api/admin/app-visits", headers=admin).json()
    assert groups["total"] == 2
    assert sorted((g["device_id"] or "", g["install_ids"], g["appmetrica_ids"]) for g in groups["items"]) == [
        ("", [alone], []), ("a1b2c3d4e5f60708", [first, second], ["aaaa1111", "bbbb2222"])]
    assert client.post("/api/mobile/visit", json={"app_version": "1.0.0", "source": "google", "install_id": first,
                                                  "device_id": "<script>"}).status_code == 422


def test_a_device_row_lists_its_accounts_the_longest_in_the_app_first_and_its_launches_open_apart(client, auth, db):
    phone, other = "a1b2c3d4e5f60708", "0f0e0d0c0b0a0908"
    def launch(seconds, headers=None, device=phone, install=INSTALL):
        body = {"app_version": "1.0.0", "source": "google", "install_id": install, "device_id": device}
        visit = client.post("/api/mobile/visit", json=body, headers=headers or at(KZ)).json()["visit_id"]
        db.get(AppVisit, visit).duration_seconds = seconds
        db.commit()

    short, long_ = auth("short-stay@example.ru"), auth("long-stay@example.ru")
    launch(30, at(KZ, short))
    launch(600, at(KZ, long_))
    launch(60)                                                    # signed out: a launch without an account
    launch(10, device=other, install="b83e3d46-0433-4965-a4e4-5d1b7c2f9e10")
    admin = auth(settings.admins[0])
    rows = {g["device"]: g for g in client.get("/api/admin/app-visits", headers=admin).json()["items"]}
    assert [u["email"] for u in rows[phone]["users"]] == ["long-stay@example.ru", "short-stay@example.ru"]
    assert rows[other]["users"] == []
    launches = client.get(f"/api/admin/app-visits?grouped=false&device={phone}", headers=admin).json()
    assert launches["total"] == 3 and {i["device_id"] for i in launches["items"]} == {phone}


def test_all_visits_of_an_open_page_still_find_an_install_that_got_its_device_since(client, auth):
    admin = auth(settings.admins[0])
    visit = {"app_version": "1.0.0", "source": "google", "install_id": INSTALL}
    client.post("/api/mobile/visit", json=visit)
    key = client.get("/api/admin/app-visits", headers=admin).json()["items"][0]["device"]
    assert key == INSTALL
    client.post("/api/mobile/visit", json={**visit, "device_id": "1cafb202a3851e4a"})
    other = "d83e3d46-0433-4965-a4e4-5d1b7c2f9e10"                            # the same phone, reinstalled
    client.post("/api/mobile/visit", json={**visit, "install_id": other, "device_id": "1cafb202a3851e4a"})
    stale = client.get(f"/api/admin/app-visits?grouped=false&device={key}", headers=admin).json()
    fresh = client.get("/api/admin/app-visits?grouped=false&device=1cafb202a3851e4a", headers=admin).json()
    assert stale["total"] == fresh["total"] == 3
    page = client.get("/api/admin/app-visits?grouped=false&device=1cafb202a3851e4a&page=2&page_size=2", headers=admin).json()
    assert page["total"] == 3 and len(page["items"]) == 1


def test_device_rows_go_by_first_launch_or_by_the_latest_one(client, auth, db):
    import datetime as dt
    admin = auth(settings.admins[0])
    old, new = "f83e3d46-0433-4965-a4e4-5d1b7c2f9e10", "f93e3d46-0433-4965-a4e4-5d1b7c2f9e10"
    for install in (old, new):
        client.post("/api/mobile/visit", json={"app_version": "1.0.0", "source": "google", "install_id": install})
    first = db.scalars(select(AppVisit).where(AppVisit.install_id == old)).one()
    first.seen_at = first.seen_at - dt.timedelta(days=2)
    db.commit()
    client.post("/api/mobile/visit", json={"app_version": "1.0.0", "source": "google", "install_id": old})  # back today
    order = lambda sort: [i["install_ids"][0] for i in client.get(f"/api/admin/app-visits?sort={sort}", headers=admin).json()["items"]]
    assert order("first") == [new, old], "the phone first seen latest goes first"
    assert order("last") == [old, new], "the phone back most recently goes first"
