# Decision 3: visits of the site and launches of the app stay in memory and reach the base together, in one batch every
# half hour and once more when the api stops.
from __future__ import annotations

import datetime as dt
import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.orm import sessionmaker

from app import app_launches, site_visits, visit_batch
from app.config import settings
from app.models import AppUpdateClient, AppVisit, SiteVisit, User

pytestmark = pytest.mark.batched

T0 = dt.datetime(2026, 12, 6, 10, 0, tzinfo=dt.timezone.utc).timestamp()
INSTALL = "a83e3d46-0433-4965-a4e4-5d1b7c2f9e10"
OTHER = "b83e3d46-0433-4965-a4e4-5d1b7c2f9e10"
DEVICE = "1cafb202a3851e4a"
WRITE = re.compile(r"^\s*(INSERT|UPDATE|DELETE|REPLACE)\b", re.I)


@pytest.fixture()
def clock(monkeypatch):
    now = [T0]
    monkeypatch.setattr(site_visits, "_clock", lambda: now[0])
    monkeypatch.setattr(app_launches, "_clock", lambda: now[0])
    return now


@pytest.fixture()
def maker(db_engine):
    return sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False)


def launch(client, install=INSTALL, headers=None, **extra) -> int:
    answer = client.post("/api/mobile/visit", json={"app_version": "1.1.0", "source": "google",
                                                    **({"install_id": install} if install else {}), **extra},
                         headers=headers or {})
    assert answer.status_code == 200, answer.text
    return answer.json()["visit_id"]


def on_screen(client, visit_id, seconds, install=INSTALL, headers=None):
    return client.post(f"/api/mobile/visit/{visit_id}/time", headers=headers or {},
                       json={"seconds": seconds, **({"install_id": install} if install else {})})


def pulse(client, visitor="посетитель", headers=None):
    assert client.post("/api/pulse", json={"visitor": visitor, "path": "/ru"}, headers=headers or {}).status_code == 200


def table(db, model):
    db.expire_all()
    return db.scalars(select(model).order_by(model.id)).all()


def test_pulses_launches_and_time_on_screen_never_write_the_base(client, auth, db_engine, clock):
    token = auth("quiet@example.ru")
    writes: list[str] = []
    listen = lambda conn, cursor, statement, *rest: writes.append(statement) if WRITE.match(statement) else None
    event.listen(db_engine, "before_cursor_execute", listen)
    try:
        for step in range(3):
            clock[0] = T0 + 45 * step
            pulse(client, headers=token)
            visit = launch(client, headers=token, device_id=DEVICE)
            assert on_screen(client, visit, 10).status_code == 200
    finally:
        event.remove(db_engine, "before_cursor_execute", listen)
    assert writes == [], "запрос записал базу до пакета"


def test_the_batch_writes_site_visits_and_app_launches_together(client, auth, db, maker, clock):
    token = auth("together@example.ru")
    pulse(client, headers=token)
    visit = launch(client, headers=token)
    clock[0] = T0 + 120
    pulse(client, headers=token)
    on_screen(client, visit, 120)
    assert table(db, SiteVisit) == [] and table(db, AppVisit) == []
    visit_batch.flush_all(maker)
    user = db.scalar(select(User).where(User.email == "together@example.ru"))
    assert [(v.user_id, v.duration_seconds) for v in table(db, SiteVisit)] == [(user.id, 120)]
    assert [(v.id, v.user_id, v.install_id, v.duration_seconds) for v in table(db, AppVisit)] == [(visit, user.id, INSTALL, 120)]
    # time after the batch waits for the next one
    clock[0] = T0 + 300
    assert on_screen(client, visit, 300).json()["duration_seconds"] == 300
    assert table(db, AppVisit)[0].duration_seconds == 120
    visit_batch.flush_all(maker)
    assert table(db, AppVisit)[0].duration_seconds == 300
    assert app_launches.flush(maker) == 0, "записанное время осталось в пакете"


def test_launch_ids_continue_after_the_largest_row_and_a_restart_continues_the_launch(client, db, maker, clock):
    db.add(AppVisit(id=41, install_id=OTHER, app_version="1.0.0", source="rustore",
                    seen_at=dt.datetime.fromtimestamp(T0 - 86400, dt.timezone.utc), duration_seconds=30))
    db.commit()
    first, second = launch(client), launch(client)
    assert (first, second) == (42, 43)
    clock[0] = T0 + 60
    on_screen(client, first, 60)
    app_launches.flush(maker)
    # a release: memory is gone, the app still holds its id
    app_launches.forget()
    clock[0] = T0 + 200
    assert on_screen(client, first, 600).json()["duration_seconds"] == 210, "время больше прошедшего с запуска"
    assert on_screen(client, first, 180, install=OTHER).status_code == 404
    app_launches.flush(maker)
    assert {v.id: v.duration_seconds for v in table(db, AppVisit)} == {41: 30, 42: 210, 43: 0}
    assert launch(client) == 44


def test_a_sign_in_and_a_device_id_reach_earlier_launches_of_the_install_in_the_batch(client, auth, db, maker, clock):
    db.add(AppUpdateClient(client_id=INSTALL, runtime_version="1.1.0", channel="production",
                           last_seen_at=dt.datetime.fromtimestamp(T0, dt.timezone.utc)))
    db.commit()
    before = launch(client)
    app_launches.flush(maker)
    token = auth("claimed@example.ru")
    launch(client, headers=token, device_id=DEVICE)
    assert table(db, AppVisit)[0].user_id is None
    app_launches.flush(maker)
    user = db.scalar(select(User).where(User.email == "claimed@example.ru"))
    assert [(v.id == before, v.user_id, v.device_id) for v in table(db, AppVisit)] == [(True, user.id, DEVICE),
                                                                                        (False, user.id, DEVICE)]
    db.expire_all()
    assert db.get(AppUpdateClient, INSTALL).device_id == DEVICE


def test_a_sign_in_takes_only_the_launches_before_it_even_when_another_follows(client, auth, db, maker, clock):
    first, second = auth("first@example.ru"), auth("second@example.ru")
    early = launch(client)
    app_launches.flush(maker)
    signed_first = launch(client, headers=first)
    between = launch(client)                     # signed out on the same phone
    signed_second = launch(client, headers=second)
    after = launch(client)                       # signed out again, before the batch
    app_launches.flush(maker)
    ids = {u.email: u.id for u in db.scalars(select(User))}
    a, b = ids["first@example.ru"], ids["second@example.ru"]
    assert {v.id: v.user_id for v in table(db, AppVisit)} == {early: a, signed_first: a, between: b, signed_second: b,
                                                              after: None}


def test_a_metrika_browser_before_the_first_pulse_after_a_restart_reaches_the_visit(client, auth, db, maker, clock):
    token = auth("restart@example.ru")
    pulse(client, "браузер-после-выкладки", token)
    site_visits.flush(maker)
    site_visits.forget()
    clock[0] = T0 + 120
    linked = client.post("/api/auth/metrika-client", headers=token,
                         json={"counter_id": 111856670, "client_id": "1791351251663069918", "visitor": "браузер-после-выкладки"})
    assert linked.status_code == 200, linked.text
    clock[0] = T0 + 130
    pulse(client, "браузер-после-выкладки", token)
    site_visits.flush(maker)
    assert [(v.duration_seconds, v.metrika_client_id) for v in table(db, SiteVisit)] == [(130, "1791351251663069918")]


def test_an_account_deleted_before_the_batch_gets_no_visits(client, auth, db, maker, clock):
    token = auth("gone@example.ru")
    pulse(client, headers=token)
    on_install = launch(client, headers=token)
    without_install = launch(client, install=None, headers=token)
    assert client.post("/api/mobile/account/delete", headers=token, json={"current_password": "secret123"}).status_code == 200
    visit_batch.flush_all(maker)
    assert [v.user_id for v in table(db, SiteVisit)] == [None]
    assert [(v.id, v.user_id) for v in table(db, AppVisit)] == [(on_install, None)]
    assert on_screen(client, without_install, 10, install=None, headers=token).status_code in (401, 403, 404)


def test_a_failed_batch_keeps_everything_for_the_next_one(client, auth, db, maker, clock):
    first, second = auth("first@example.ru"), auth("second@example.ru")
    pulse(client, "общий-браузер", first)
    clock[0] = T0 + 60
    pulse(client, "общий-браузер", second)
    launch(client)
    launch(client, headers=first)

    class Broken:
        def __init__(self):
            self.session = maker()

        def __enter__(self):
            self.session.commit = lambda: (_ for _ in ()).throw(RuntimeError("диск занят"))
            return self.session

        def __exit__(self, *exc):
            self.session.rollback()
            self.session.close()

    for flush in (site_visits.flush, app_launches.flush):
        with pytest.raises(RuntimeError):
            flush(Broken)
    assert table(db, SiteVisit) == [] and table(db, AppVisit) == []
    visit_batch.flush_all(maker)
    ids = {u.email: u.id for u in db.scalars(select(User))}
    assert [v.user_id for v in table(db, SiteVisit)] == [ids["first@example.ru"], ids["second@example.ru"]]
    assert [v.user_id for v in table(db, AppVisit)] == [ids["first@example.ru"], ids["first@example.ru"]]


def test_one_side_failing_does_not_hold_back_the_other(client, db, maker, clock, monkeypatch):
    pulse(client)
    launch(client)
    monkeypatch.setattr(site_visits, "_flush", lambda *a: (_ for _ in ()).throw(RuntimeError("сбой")))
    visit_batch.flush_all(maker)
    assert len(table(db, AppVisit)) == 1 and table(db, SiteVisit) == []


def test_the_api_writes_what_it_holds_when_it_stops(db_engine, db, maker, monkeypatch, clock):
    from app.db import get_db
    from app.main import create_app

    monkeypatch.setattr(site_visits, "SessionLocal", maker)
    monkeypatch.setattr(app_launches, "SessionLocal", maker)
    site_visits.forget()
    app_launches.forget()
    app = create_app()

    def override():
        with maker() as session:
            yield session

    app.dependency_overrides[get_db] = override
    with TestClient(app, headers={"X-Arcana-Site-Origin": "http://testserver"}) as running:
        pulse(running, "перед-выкладкой")
        visit = launch(running)
        clock[0] = T0 + 45
        pulse(running, "перед-выкладкой")
        on_screen(running, visit, 40)
        assert table(db, SiteVisit) == [] and table(db, AppVisit) == []
    assert [v.duration_seconds for v in table(db, SiteVisit)] == [45], "остановка api потеряла визит сайта"
    assert [v.duration_seconds for v in table(db, AppVisit)] == [40], "остановка api потеряла запуск приложения"


def test_the_batch_comes_every_half_hour_for_both_sides(monkeypatch):
    slept, flushed = [], []

    class Stop(Exception):
        pass

    def sleep(seconds):
        if len(slept) == 2:
            raise Stop
        slept.append(seconds)

    monkeypatch.setattr(visit_batch.time, "sleep", sleep)
    monkeypatch.setattr(site_visits, "flush", lambda *a: flushed.append("site"))
    monkeypatch.setattr(app_launches, "flush", lambda *a: flushed.append("app"))
    with pytest.raises(Stop):
        visit_batch._loop()
    assert slept == [settings.presence_flush_seconds] * 2 == [1800, 1800]
    assert flushed == ["site", "app", "site", "app"]
