# Visits of the site: a row per visit, written by the api from the pulse (docs/schema.md «Визиты сайта и приложения»).
from __future__ import annotations

import datetime as dt

import pytest
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session, sessionmaker

from app import schema, site_visits
from app.config import settings
from app.db import Base
from app.models import MetrikaClient, SiteVisit, User, as_utc
from app.security import create_token

T0 = dt.datetime(2026, 12, 6, 10, 0, tzinfo=dt.timezone.utc).timestamp()
BROWSER = "1791351251663069918"
# visits reach the table only in the batch: every test here writes it itself
pytestmark = pytest.mark.batched


def beat(client, visitor: str, at: float, monkeypatch, headers: dict | None = None, path: str = "/ru/pay"):
    monkeypatch.setattr(site_visits, "_clock", lambda: at)
    answer = client.post("/api/pulse", json={"visitor": visitor, "path": path}, headers=headers or {})
    assert answer.status_code == 200, answer.text


def flush(db_engine, at: float) -> int:
    return site_visits.flush(sessionmaker(bind=db_engine), now=at)


def rows(db) -> list[SiteVisit]:
    db.expire_all()
    return db.scalars(select(SiteVisit).order_by(SiteVisit.id)).all()


def test_pulses_make_one_visit_until_ten_minutes_away(client, db, db_engine, monkeypatch):
    for offset in (0, 45, 90):
        beat(client, "посетитель-1", T0 + offset, monkeypatch)
    assert flush(db_engine, T0 + 100) == 1
    [visit] = rows(db)
    assert (visit.visitor, visit.entry_path, visit.locale, visit.duration_seconds) == ("посетитель-1", "/ru/pay", "ru", 90)
    assert visit.site_origin == "http://testserver" and as_utc(visit.started_at).timestamp() == T0
    beat(client, "посетитель-1", T0 + 90 + site_visits.GAP + 1, monkeypatch, path="/en")
    flush(db_engine, T0 + 90 + site_visits.GAP + 2)
    assert [(v.entry_path, v.locale) for v in rows(db)] == [("/ru/pay", "ru"), ("/en", "en")]


def test_signing_in_mid_visit_gives_the_visit_its_account(client, auth, db, db_engine, monkeypatch):
    beat(client, "посетитель-2", T0, monkeypatch)
    token = auth("mid@example.ru")
    beat(client, "посетитель-2", T0 + 45, monkeypatch, token)
    flush(db_engine, T0 + 50)
    user = db.scalar(select(User).where(User.email == "mid@example.ru"))
    assert [(v.user_id, v.duration_seconds) for v in rows(db)] == [(user.id, 45)]


def test_the_metrika_browser_reaches_its_own_visit_before_or_after_its_first_pulse(client, auth, db, db_engine, monkeypatch):
    token = auth("browser@example.ru")
    linked = lambda visitor, client_id: client.post("/api/auth/metrika-client", headers=token,
                                                    json={"counter_id": 111856670, "client_id": client_id, "visitor": visitor})
    monkeypatch.setattr(site_visits, "_clock", lambda: T0 - 5)
    assert linked("компьютер-3", BROWSER).json() == {"ok": True}
    beat(client, "компьютер-3", T0, monkeypatch, token)
    # the same account on a phone within ten minutes: the phone's visit gets the phone's ClientID, not the computer's
    beat(client, "телефон-3", T0 + 30, monkeypatch, token)
    linked("телефон-3", BROWSER + "7")
    flush(db_engine, T0 + 31)
    assert {v.visitor: v.metrika_client_id for v in rows(db)} == {"компьютер-3": BROWSER, "телефон-3": BROWSER + "7"}
    assert sorted(db.scalars(select(MetrikaClient.client_id)).all()) == [BROWSER, BROWSER + "7"]
    # the same browser again is the same link
    linked("компьютер-3", BROWSER)
    assert len(db.scalars(select(MetrikaClient)).all()) == 2


def test_another_account_in_the_same_browser_is_another_visit(client, auth, db, db_engine, monkeypatch):
    first, second = auth("first@example.ru"), auth("second@example.ru")
    beat(client, "общий-браузер", T0, monkeypatch, first)
    beat(client, "общий-браузер", T0 + 120, monkeypatch, first)
    beat(client, "общий-браузер", T0 + 180, monkeypatch, second)
    beat(client, "общий-браузер", T0 + 240, monkeypatch, second)
    flush(db_engine, T0 + 241)
    ids = {u.email: u.id for u in db.scalars(select(User))}
    assert [(v.user_id, v.duration_seconds) for v in rows(db)] == [(ids["first@example.ru"], 120), (ids["second@example.ru"], 60)]


def test_a_restart_mid_visit_continues_it(client, db, db_engine, monkeypatch):
    beat(client, "посетитель-4", T0, monkeypatch)
    beat(client, "посетитель-4", T0 + 60, monkeypatch)
    flush(db_engine, T0 + 61)
    site_visits.forget()
    beat(client, "посетитель-4", T0 + 300, monkeypatch)
    flush(db_engine, T0 + 301)
    assert [v.duration_seconds for v in rows(db)] == [300]


def test_no_visit_for_a_robot_or_an_admin_inside_someone_elses_session(client, auth, db, monkeypatch):
    beat(client, "робот-обходчик", T0, monkeypatch, {"User-Agent": "Mozilla/5.0 (compatible; YandexBot/3.0)"})
    auth("ghost@example.ru")
    user = db.scalar(select(User).where(User.email == "ghost@example.ru"))
    ghost = {"Authorization": f"Bearer {create_token(user.id, user.password_hash, ghost=True)}"}
    beat(client, "админ-внутри", T0, monkeypatch, ghost)
    assert site_visits.flush(now=T0 + 1) == 0
    assert rows(db) == []


def test_an_account_deleted_meanwhile_is_not_written_back(client, auth, db, db_engine, monkeypatch):
    beat(client, "посетитель-5", T0, monkeypatch)
    token = auth("gone@example.ru")
    beat(client, "посетитель-5", T0 + 45, monkeypatch, token)
    assert client.post("/api/mobile/account/delete", headers=token, json={"current_password": "secret123"}).status_code == 200
    flush(db_engine, T0 + 50)
    assert [v.user_id for v in rows(db)] == [None]


def test_last_seen_on_the_site_is_the_end_of_the_latest_visit(client, auth, db, db_engine, monkeypatch):
    token = auth("seen@example.ru")
    beat(client, "посетитель-6", T0, monkeypatch, token)
    beat(client, "посетитель-6", T0 + 120, monkeypatch, token)
    flush(db_engine, T0 + 121)
    admin = auth(settings.admins[0])
    user = db.scalar(select(User).where(User.email == "seen@example.ru"))
    card = client.get(f"/api/admin/users/{user.id}", headers=admin).json()["user"]
    assert card["last_seen_at"].startswith("2026-12-06T10:02:00")
    listed = client.get("/api/admin/users?sort=last_seen_at&order=desc", headers=admin).json()["items"]
    assert next(i for i in listed if i["email"] == "seen@example.ru")["last_seen_at"].startswith("2026-12-06T10:02:00")
    visits = client.get(f"/api/admin/users/{user.id}/visits", headers=admin).json()["items"]
    assert [(v["entry_path"], v["duration_seconds"]) for v in visits] == [("/ru/pay", 120)]


def _old_base(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'before.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as c:
        c.exec_driver_sql("DROP TABLE metrika_clients")
        c.exec_driver_sql("DROP TABLE site_visits")
        c.exec_driver_sql("ALTER TABLE users ADD COLUMN last_seen_at DATETIME")
        c.exec_driver_sql("ALTER TABLE users ADD COLUMN last_seen_country VARCHAR(7)")
        c.exec_driver_sql(schema._VISIT_KEYS.replace("new_metrika_clients", "metrika_clients"))
        c.exec_driver_sql(schema._VISIT_KEYS_INDEX)
        # user 4 was only in the app: its window's pulse moved last_seen_at a minute after a launch
        for uid, seen, country in ((1, "2026-11-25 10:00:00.000000", "RU"), (2, "2026-11-30 09:00:00.000000", "KZ"),
                                   (3, None, None), (4, "2026-12-04 22:45:32.000000", "RU")):
            c.exec_driver_sql("INSERT INTO users(id,email,password_hash,created_at,auth_version,has_password,last_seen_at,"
                              "last_seen_country) VALUES(?,?,'hash','2026-11-01 00:00:00',0,1,?,?)",
                              (uid, f"u{uid}@example.ru", seen, country))
        for row in ((1, 111856670, BROWSER, "RU", "https://arcana-sense.ru", "2026-11-01 10:00:00.000000",
                     "2026-11-20 10:00:00.000000"),
                    (1, 0, None, "RU", "https://arcana-sense.com", "2026-11-02 10:00:00.000000", "2026-11-02 10:00:00.000000"),
                    (2, 111856670, BROWSER + "1", "KZ", "https://arcana-sense.ru", "2026-11-03 10:00:00.000000",
                     "2026-12-01 10:00:00.000000")):
            c.exec_driver_sql("INSERT INTO metrika_clients (user_id, counter_id, client_id, country, site_origin, "
                              "first_seen_at, last_seen_at) VALUES (?,?,?,?,?,?,?)", row)
        # user 2 also had the app open: its window wrote a key minutes from a launch, which is the app's time
        c.exec_driver_sql("INSERT INTO metrika_clients (user_id, counter_id, client_id, country, site_origin, first_seen_at, "
                          "last_seen_at) VALUES (2, 111856670, '1791351251663069999', 'KZ', 'https://arcana-sense.com', "
                          "'2026-12-05 11:00:00.000000', '2026-12-05 11:20:00.000000')")
        for seen in ("2026-12-05 10:58:00.000000", "2026-12-05 11:19:00.000000"):
            c.exec_driver_sql("INSERT INTO app_visits (user_id, app_version, source, seen_at) VALUES (2, '1.0.0', 'google', ?)", (seen,))
        c.exec_driver_sql("INSERT INTO app_visits (user_id, app_version, source, seen_at) VALUES (4, '1.0.0', 'rustore', "
                          "'2026-12-04 22:41:07.000000')")
        c.exec_driver_sql("CREATE TABLE schema_migrations(id TEXT PRIMARY KEY)")
        for name, _ in schema.MIGRATIONS:
            if name != "041_site_visits":
                c.exec_driver_sql("INSERT INTO schema_migrations(id) VALUES(?)", (name,))
    monkeypatch.setattr(schema, "engine", engine)
    return engine


def test_migration_turns_visit_keys_into_visits_and_keeps_last_seen(tmp_path, monkeypatch):
    engine = _old_base(tmp_path, monkeypatch)
    assert len(schema.migrate()) == 1
    assert schema.migrate() == []
    with Session(engine) as db:
        visits = db.execute(text("SELECT user_id, site_origin, country, metrika_client_id, started_at FROM site_visits "
                                 "ORDER BY user_id, started_at")).all()
        assert [tuple(v) for v in visits] == [
            (1, "https://arcana-sense.ru", "RU", BROWSER, "2026-11-01 10:00:00.000000"),
            (1, "https://arcana-sense.com", "RU", None, "2026-11-02 10:00:00.000000"),
            (1, "https://arcana-sense.ru", "RU", BROWSER, "2026-11-20 10:00:00.000000"),
            # users.last_seen_at later than the visit keys is one more visit
            (1, None, "RU", None, "2026-11-25 10:00:00.000000"),
            (2, "https://arcana-sense.ru", "KZ", BROWSER + "1", "2026-11-03 10:00:00.000000"),
            (2, "https://arcana-sense.ru", "KZ", BROWSER + "1", "2026-12-01 10:00:00.000000")]
        assert db.execute(text("SELECT user_id, counter_id, client_id FROM metrika_clients ORDER BY user_id")).all() == [
            (1, 111856670, BROWSER), (2, 111856670, BROWSER + "1")]
        columns = {r[1] for r in db.execute(text("PRAGMA table_info(users)"))}
        assert not columns & {"last_seen_at", "last_seen_country"}
        assert site_visits.last_seen(db, 2) == (dt.datetime(2026, 12, 1, 10, tzinfo=dt.timezone.utc), "KZ")
        assert site_visits.last_seen(db, 3) == (None, None)
        assert site_visits.last_seen(db, 4) == (None, None), "время окна приложения стало визитом сайта"
    with engine.connect() as connection:
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    engine.dispose()


def test_the_users_list_sorts_by_the_end_of_the_latest_visit(client, auth, db, db_engine, monkeypatch):
    short, long = auth("short@example.ru"), auth("long@example.ru")
    beat(client, "короткий-визит", T0 + 1800, monkeypatch, short)
    beat(client, "долгий-визит", T0, monkeypatch, long)
    beat(client, "долгий-визит", T0 + 2400, monkeypatch, long)
    for at in (T0 + 1000, T0 + 2000, T0 + 2400):
        beat(client, "долгий-визит", at, monkeypatch, long)
    flush(db_engine, T0 + 2401)
    admin = auth(settings.admins[0])
    listed = [i["email"] for i in client.get("/api/admin/users?sort=last_seen_at&order=desc", headers=admin).json()["items"]
              if i["email"] in ("short@example.ru", "long@example.ru")]
    assert listed == ["long@example.ru", "short@example.ru"], "ушёл в 10:40, а стоит ниже ушедшего в 10:30"


def test_a_path_without_prefix_takes_the_root_language_of_its_site():
    from app.sites import Site
    com = Site("https://arcana-sense.com", "en", ("en", "ru"), (), root_locale="ru")
    ru = Site("https://arcana-sense.ru", "ru", ("ru", "en"), ())
    # the international domain opens in Russian at «/», English lives under /en/
    assert [com.path_locale(p) for p in ("/", "/individual", "/en/pay", "/ru/pay")] == ["ru", "ru", "en", "ru"]
    assert [ru.path_locale(p) for p in ("/", "/en", "/ru/pay")] == ["ru", "en", "ru"]
