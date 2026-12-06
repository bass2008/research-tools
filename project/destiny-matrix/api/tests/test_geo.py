import datetime as dt

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app import geo, google_sign_in as google, presence, schema
from app.config import settings
from app.db import Base
from app.models import MetrikaClient, SiteVisit, User
from app.security import create_token

AUDIENCE = "123-arcana.apps.googleusercontent.com"
RU, US, KZ = "77.88.8.8", "8.8.8.8", "2.132.0.1"
COUNTER = 111856670


@pytest.fixture(autouse=True)
def clean():
    google._rates.clear()
    presence.forget()
    yield
    google._rates.clear()
    presence.forget()


@pytest.fixture()
def configured(monkeypatch):
    monkeypatch.setattr(settings, "google_sign_in_client_id", AUDIENCE)


def at(ip: str, headers: dict | None = None) -> dict:
    return {**(headers or {}), "X-Real-IP": ip}


def test_the_base_in_the_repository_answers_countries():
    assert geo.database() is not None, "в api/geoip нет базы: python compose/scripts/update-geoip.py"
    assert geo.lookup(RU) == "RU"
    assert geo.lookup("2a02:6b8::feed:0ff") == "RU"
    assert geo.lookup(US) == "US"
    assert geo.lookup(KZ) == "KZ"
    for wrong in (None, "", "testclient", "300.1.1.1"):
        assert geo.lookup(wrong) == geo.UNKNOWN


def test_the_base_goes_into_the_api_image():
    root = geo.DIRECTORY.parents[1]
    dockerfile = (root / "compose" / "api.Dockerfile").read_text()
    assert "COPY api/geoip ./api/geoip" in dockerfile, "образ API собирается без геобазы"
    ignored = (root / ".dockerignore").read_text().split()
    assert not any(rule.strip("/") in ("api/geoip", "api", "*.mmdb", "**/*.mmdb") for rule in ignored), ignored
    assert (geo.DIRECTORY / geo.database().name).stat().st_size > 1_000_000, "геобаза пустая или обрезана"


def test_private_addresses_take_the_local_country(monkeypatch):
    assert geo.lookup("127.0.0.1") == geo.lookup("10.0.0.7") == geo.UNKNOWN
    monkeypatch.setattr(settings, "geo_local_country", "DE")
    assert geo.lookup("172.18.0.3") == "DE"
    assert geo.lookup(US) == "US", "публичный адрес подменён локальной страной"


def test_without_the_base_every_country_is_unknown(monkeypatch, tmp_path):
    monkeypatch.setattr(geo, "DIRECTORY", tmp_path)
    monkeypatch.setattr(geo, "_opened", False)
    monkeypatch.setattr(geo, "_reader", None)
    assert geo.lookup(US) == geo.UNKNOWN


@pytest.mark.parametrize("ip, country, enabled", [(RU, "RU", False), ("127.0.0.1", "unknown", True),
                                                    (US, "US", True), (KZ, "KZ", True)])
def test_google_button_is_hidden_only_in_russia(client, configured, ip, country, enabled):
    answer = client.get("/api/auth/google/config", headers=at(ip))
    assert answer.status_code == 200
    assert answer.headers[geo.HEADER] == country
    assert answer.json() == {"enabled": enabled, "client_id": AUDIENCE if enabled else None}


def test_google_sign_in_is_refused_in_russia_past_the_button(client, configured):
    refused = client.post("/api/auth/google/challenge", json={}, headers=at(RU))
    assert refused.status_code == 403
    assert refused.headers[geo.HEADER] == "RU"
    assert refused.json()["code"] == "google_region_unavailable"
    assert set(refused.json()["messages"]) == {"ru", "en"}

    issued = client.post("/api/auth/google/challenge", json={}, headers=at(US))
    assert issued.status_code == 200 and issued.headers[geo.HEADER] == "US"
    login = client.post("/api/auth/google", headers=at(RU),
                        json={"credential": "x" * 40, "challenge": issued.json()["challenge"]})
    assert login.status_code == 403 and login.json()["code"] == "google_region_unavailable"
    assert login.headers[geo.HEADER] == "RU"


def test_unconfigured_google_keeps_its_answer_and_still_names_the_country(client):
    assert client.get("/api/auth/google/config", headers=at(US)).json() == {"enabled": False, "client_id": None}
    answer = client.post("/api/auth/google/challenge", json={}, headers=at(US))
    assert answer.status_code == 503 and answer.headers[geo.HEADER] == "US"


def test_only_country_dependent_answers_carry_the_header(client):
    assert client.get("/api/tariffs", headers=at(US)).headers[geo.HEADER] == "US"
    assert geo.HEADER not in client.get("/api/auth/me", headers=at(US)).headers


def test_pulse_names_the_country_and_keeps_it_as_the_last_visit(client, auth, db):
    guest = client.post("/api/pulse", json={"visitor": "гость-страны", "path": "/"}, headers=at(KZ))
    assert guest.status_code == 200 and guest.headers[geo.HEADER] == "KZ"

    headers = auth("country@example.ru")
    user = db.scalar(select(User).where(User.email == "country@example.ru"))
    # a visit keeps the country of its first pulse; «last seen» is the latest visit's
    client.post("/api/pulse", json={"visitor": "браузер-сша", "path": "/"}, headers=at(US, headers))
    client.post("/api/pulse", json={"visitor": "браузер-сша", "path": "/"}, headers=at(KZ, headers))
    admin = auth(settings.admins[0])
    card = lambda: client.get(f"/api/admin/users/{user.id}", headers=admin).json()["user"]["last_seen_country"]
    assert card() == "US"
    client.post("/api/pulse", json={"visitor": "браузер-казахстан", "path": "/"}, headers=at(KZ, headers))
    assert card() == "KZ"


def test_an_admin_inside_someone_elses_session_leaves_no_country(client, auth, db):
    auth("ghost-country@example.ru")
    user = db.scalar(select(User).where(User.email == "ghost-country@example.ru"))
    ghost = {"Authorization": f"Bearer {create_token(user.id, user.password_hash, ghost=True)}"}
    assert client.post("/api/pulse", json={"visitor": "админ-внутри", "path": "/"}, headers=at(US, ghost)).status_code == 200
    admin = auth(settings.admins[0])
    assert client.get(f"/api/admin/users/{user.id}", headers=admin).json()["user"]["last_seen_country"] is None


def test_a_visit_is_a_browser_and_a_country_even_without_metrika(client, auth, db):
    owner = auth("visit-country@example.ru")
    uid = db.scalar(select(User.id).where(User.email == "visit-country@example.ru"))
    first, second = "1791351251663069918", "1791351251663069919"
    # two browsers: the US one gives Metrika's ClientID, the Kazakh one does not answer
    client.post("/api/pulse", json={"visitor": "браузер-первый", "path": "/ru"}, headers=at(US, owner))
    assert client.post("/api/auth/metrika-client", json={"counter_id": COUNTER, "client_id": first, "visitor": "браузер-первый"},
                       headers=at(US, owner)).headers[geo.HEADER] == "US"
    client.post("/api/pulse", json={"visitor": "браузер-второй", "path": "/ru/pay"}, headers=at(KZ, owner))
    client.post("/api/auth/metrika-client", json={"counter_id": COUNTER, "client_id": None}, headers=at(KZ, owner))
    client.post("/api/auth/metrika-client", json={"counter_id": COUNTER, "client_id": second, "visitor": "браузер-второй"},
                headers=at(KZ, owner))

    visits = db.scalars(select(SiteVisit).where(SiteVisit.user_id == uid).order_by(SiteVisit.id)).all()
    assert [(v.country, v.entry_path) for v in visits] == [("US", "/ru"), ("KZ", "/ru/pay")]
    admin = auth(settings.admins[0])
    items = client.get(f"/api/admin/users/{uid}/visits", headers=admin).json()["items"]
    assert {(i["country"], i["entry_path"]) for i in items} == {("US", "/ru"), ("KZ", "/ru/pay")}
    summary = client.get(f"/api/admin/users/{uid}/details", headers=admin)
    assert summary.status_code == 200
    assert summary.json()["visits"]["clients"] == 2
    assert summary.json()["visits"]["countries"] == ["KZ", "US"]
    # the app's visits count too (audit 24.11 T5)
    from app.models import AppVisit
    db.add(AppVisit(user_id=uid, app_version="1.0.0 (1)", country="DE", source="local",
                    seen_at=dt.datetime.now(dt.timezone.utc)))
    db.commit()
    assert client.get(f"/api/admin/users/{uid}/details", headers=admin).json()["visits"]["countries"] == ["DE", "KZ", "US"]


def test_a_client_id_still_needs_its_counter(client, auth):
    owner = auth("visit-counter@example.ru")
    bad = client.post("/api/auth/metrika-client", json={"counter_id": 0, "client_id": "1791351251663069918"}, headers=owner)
    assert bad.status_code == 422
    assert client.post("/api/auth/metrika-client", json={"counter_id": COUNTER}, headers=owner).status_code == 422


def _before(tmp_path, monkeypatch, name: str):
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'before.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.exec_driver_sql("INSERT INTO users(id,email,password_hash,created_at,auth_version,has_password) "
                                   "VALUES(1,'old@example.com','hash',CURRENT_TIMESTAMP,0,1)")
        connection.exec_driver_sql("DROP TABLE metrika_clients")
        connection.exec_driver_sql(
            "CREATE TABLE metrika_clients (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
            "counter_id INTEGER NOT NULL, client_id VARCHAR(64) NOT NULL, site_origin VARCHAR(255) NOT NULL, "
            "first_seen_at DATETIME NOT NULL, last_seen_at DATETIME NOT NULL, "
            "PRIMARY KEY (user_id, counter_id, client_id))")
        connection.exec_driver_sql(
            "INSERT INTO metrika_clients VALUES (1, 111856670, '1791351251663069918', 'https://arcana-sense.ru', "
            "'2026-11-01 10:00:00', '2026-11-20 10:00:00')")
        connection.exec_driver_sql("CREATE TABLE schema_migrations(id TEXT PRIMARY KEY)")
        for migration, _ in schema.MIGRATIONS:
            if migration not in name:
                connection.exec_driver_sql("INSERT INTO schema_migrations(id) VALUES(?)", (migration,))
    monkeypatch.setattr(schema, "engine", engine)
    return engine


def test_migrations_add_the_country_and_keep_every_visit(tmp_path, monkeypatch):
    engine = _before(tmp_path, monkeypatch, "026_last_seen_country 027_visit_country 041_site_visits")
    assert len(schema.migrate()) == 3
    assert schema.migrate() == []
    with Session(engine) as db:
        visits = db.scalars(select(SiteVisit).order_by(SiteVisit.started_at)).all()
        assert [(v.user_id, v.metrika_client_id, v.country, v.site_origin) for v in visits] == [
            (1, "1791351251663069918", None, "https://arcana-sense.ru")] * 2
        assert [(r.user_id, r.counter_id, r.client_id) for r in db.scalars(select(MetrikaClient))] == [
            (1, 111856670, "1791351251663069918")]
    with engine.connect() as connection:
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    engine.dispose()


def test_local_stand_takes_the_country_of_the_machine(monkeypatch):
    from app import geo
    from app.config import settings
    monkeypatch.setattr(settings, "geo_local_country", "")
    monkeypatch.setattr(settings, "geo_local_public", True)
    monkeypatch.setattr(geo, "_machine", ["8.8.8.8"])
    looked = []
    real = geo.lookup
    monkeypatch.setattr(geo, "lookup", lambda ip: looked.append(ip) or real(ip))
    geo.lookup("172.18.0.5")
    assert looked == ["172.18.0.5", "8.8.8.8"]
    monkeypatch.setattr(settings, "geo_local_public", False)
    assert real("172.18.0.5") == geo.UNKNOWN
