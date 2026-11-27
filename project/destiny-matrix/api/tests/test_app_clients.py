from sqlalchemy import select

from app import geo
from app.config import settings
from app.models import AppClient, User
from test_geo import KZ, US, at


def test_an_app_visit_is_its_version_sdk_ids_and_country(client, auth, db):
    owner = auth("app-visit@example.ru")
    uid = db.scalar(select(User.id).where(User.email == "app-visit@example.ru"))

    def visit(ip, **fields):
        body = {"app_version": "0.2.0 (3)", "source": "rustore", **fields}
        answer = client.post("/api/mobile/visit", json=body, headers=at(ip, owner))
        assert answer.status_code == 200, answer.text
        return answer

    assert visit(US, appmetrica_id="1234567890").headers[geo.HEADER] == "US"
    visit(US, appmetrica_id="1234567890")
    visit(KZ, appmetrica_id="1234567890")                          # another country — another row
    visit(KZ, appmetrica_id="1234567890", app_version="0.2.1 (4)")  # an update — another row
    visit(KZ)                                                      # no SDK answered
    visit(KZ, source="google", firebase_id="f00dfeed" * 4)

    rows = db.scalars(select(AppClient).where(AppClient.user_id == uid)).all()
    assert sorted((r.app_version, r.appmetrica_id or "", r.firebase_id or "", r.country) for r in rows) == [
        ("0.2.0 (3)", "", "", "KZ"), ("0.2.0 (3)", "", "f00dfeed" * 4, "KZ"), ("0.2.0 (3)", "1234567890", "", "KZ"),
        ("0.2.0 (3)", "1234567890", "", "US"), ("0.2.1 (4)", "1234567890", "", "KZ")]

    admin = auth(settings.admins[0])
    apps = client.get(f"/api/admin/users/{uid}/visits", headers=admin).json()["apps"]
    assert len(apps) == 5 and {a["source"] for a in apps} == {"rustore", "google"}
    assert [a["last_seen_at"] for a in apps] == sorted((a["last_seen_at"] for a in apps), reverse=True)
    details = client.get(f"/api/admin/users/{uid}/details", headers=admin).json()["visits"]
    assert details["app_versions"] == ["0.2.0 (3)", "0.2.1 (4)"]


def test_an_app_visit_takes_plain_values_and_a_launch_without_an_account_needs_its_install(client, auth, db):
    assert client.post("/api/mobile/visit", json={"app_version": "0.2.0", "source": "rustore"}).status_code == 200
    assert db.scalars(select(AppClient)).all() == []
    owner = auth("app-visit-bad@example.ru")
    for body in ({"app_version": "0.2.0", "source": "appstore"}, {"app_version": "", "source": "rustore"},
                 {"app_version": "0.2.0", "source": "rustore", "appmetrica_id": "<script>"},
                 {"app_version": "1" * 40, "source": "rustore"},
                 {"app_version": "0.2.0", "source": "rustore", "install_id": "not-an-install"}):
        assert client.post("/api/mobile/visit", json=body, headers=owner).status_code == 422, body


INSTALL = "a83e3d46-0433-4965-a4e4-5d1b7c2f9e10"


def test_every_launch_is_seen_and_the_sign_in_takes_the_launches_before_it(client, auth, db):
    def visit(headers=None, **fields):
        body = {"app_version": "1.0.0 (1)", "source": "rustore", "install_id": INSTALL, **fields}
        assert client.post("/api/mobile/visit", json=body, headers=headers or at(KZ)).status_code == 200

    visit()
    visit()                                                  # the same launch set — the same row
    visit(app_version="1.0.0+2 (1)")                         # an update before the sign-in
    rows = db.scalars(select(AppClient)).all()
    assert sorted((r.user_id, r.install_id, r.app_version) for r in rows) == [
        (None, INSTALL, "1.0.0 (1)"), (None, INSTALL, "1.0.0+2 (1)")]

    admin = auth(settings.admins[0])
    items = client.get("/api/admin/app-visits", headers=admin).json()["items"]
    assert [(i["user"], i["install_id"]) for i in items] == [(None, INSTALL), (None, INSTALL)]

    owner = auth("app-install@example.ru")
    uid = db.scalar(select(User.id).where(User.email == "app-install@example.ru"))
    visit(at(KZ, owner), app_version="1.0.0+2 (1)")          # the twin of a launch before — merged into it
    db.expire_all()
    rows = db.scalars(select(AppClient)).all()
    assert sorted((r.user_id, r.app_version) for r in rows) == [(uid, "1.0.0 (1)"), (uid, "1.0.0+2 (1)")]
    assert all(r.first_seen_at < r.last_seen_at for r in rows if r.app_version == "1.0.0+2 (1)")
    apps = client.get(f"/api/admin/users/{uid}/visits", headers=admin).json()["apps"]
    assert {a["install_id"] for a in apps} == {INSTALL}

    visit()                                                  # signed out on the same phone: a launch without an account again
    items = client.get("/api/admin/app-visits", headers=admin).json()["items"]
    assert sorted(bool(i["user"]) for i in items) == [False, True, True]


def test_the_mobile_tab_lists_app_visits_of_every_account_with_its_login(client, auth):
    first, second = auth("app-tab-one@example.ru"), auth("app-tab-two@example.ru")
    client.post("/api/mobile/visit", json={"app_version": "0.2.0 (3)", "source": "rustore"}, headers=at(US, first))
    client.post("/api/mobile/visit", json={"app_version": "0.2.0 (3)", "source": "google", "firebase_id": "abc"},
                headers=at(KZ, second))
    admin = auth(settings.admins[0])
    page = client.get("/api/admin/app-visits?page=1&page_size=1", headers=admin).json()
    assert page["total"] == 2 and len(page["items"]) == 1
    assert page["items"][0]["user"]["email"] == "app-tab-two@example.ru" and page["items"][0]["firebase_id"] == "abc"
    rest = client.get("/api/admin/app-visits?page=2&page_size=1", headers=admin).json()["items"]
    assert [i["user"]["email"] for i in rest] == ["app-tab-one@example.ru"]
    assert client.get("/api/admin/app-visits", headers=first).status_code == 404


def test_the_migration_keeps_every_app_visit_and_opens_the_table_to_launches_without_an_account(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from app import schema
    from app.db import Base
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'before.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.exec_driver_sql("INSERT INTO users(id,email,password_hash,created_at,auth_version,has_password) "
                                   "VALUES(3,'old@example.com','hash',CURRENT_TIMESTAMP,0,1)")
        connection.exec_driver_sql("DROP TABLE app_clients")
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
        connection.exec_driver_sql("CREATE TABLE schema_migrations(id TEXT PRIMARY KEY)")
        for migration, _ in schema.MIGRATIONS:
            if migration != "029_app_install":
                connection.exec_driver_sql("INSERT INTO schema_migrations(id) VALUES(?)", (migration,))
    monkeypatch.setattr(schema, "engine", engine)
    assert len(schema.migrate()) == 1
    assert schema.migrate() == []
    with Session(engine) as session:
        row = session.scalars(select(AppClient)).one()
        assert (row.id, row.user_id, row.install_id, row.app_version, row.country) == (1, 3, None, "0.1.6 (1)", "RU")
        session.add(AppClient(user_id=None, install_id=INSTALL, app_version="0.1.6 (1)", country="RU", source="local",
                              first_seen_at=row.first_seen_at, last_seen_at=row.last_seen_at))
        session.commit()
        assert len(session.scalars(select(AppClient)).all()) == 2
    with engine.connect() as connection:
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    engine.dispose()
