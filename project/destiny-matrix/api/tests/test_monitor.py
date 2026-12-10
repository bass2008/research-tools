"""Мониторинг: что видит админка и что уезжает в облако.

Сеть здесь не трогаем — отправка метрик проверяется отдельно и без неё: сборщик обязан работать
на стенде без облака, иначе локальная разработка зависела бы от чужого сервиса.
"""
from __future__ import annotations

import datetime as dt
import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock

import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import sessionmaker

from app import errors, monitor, presence, site_visits
from app.config import settings
from app.models import ErrorLog, Payment, SiteVisit, User


@pytest.fixture(autouse=True)
def empty_presence():
    presence.forget()
    site_visits.forget()
    yield
    presence.forget()
    site_visits.forget()


@pytest.fixture
def journal(monkeypatch, db_engine):
    """Журнал ошибок пишет через свой SessionLocal — направляем его в тестовую базу."""
    from app import errors

    monkeypatch.setattr(errors, "SessionLocal",
                        sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False))
    return errors


def test_data_dir_follows_the_database(monkeypatch, tmp_path):
    """Том с базой считается отдельно от корня: у него свой диск, и кончиться он может раньше.
    В строке подключения есть имя драйвера (sqlite+pysqlite), и разбор по префиксу его терял."""
    monkeypatch.setattr(monitor.settings, "database_url", f"sqlite+pysqlite:///{tmp_path}/api.db")
    assert monitor._data_dir() == str(tmp_path)

    monkeypatch.setattr(monitor.settings, "database_url", "sqlite+pysqlite:////нет/такого/api.db")
    assert monitor._data_dir() == "/"


def test_machine_numbers_look_sane():
    """Память гостя облако не видит, поэтому читаем сами — и значения обязаны быть осмысленными."""
    ram, load, space = monitor.memory(), monitor.cpu(), monitor.disk("/")

    assert ram["total_mb"] > 100 and 0 <= ram["percent"] <= 100
    assert ram["used_mb"] <= ram["total_mb"]
    assert load["cores"] >= 1 and load["load1"] >= 0
    assert space["total_gb"] > 0 and 0 <= space["percent"] <= 100


def test_container_metadata_reads_compose_project_and_tolerates_missing_labels(monkeypatch, tmp_path):
    monkeypatch.setattr(monitor, "HOST_CONTAINERS", str(tmp_path))
    for cid, config in {
        "main": {"Name": "/arcana-api-1", "Config": {"Labels": {"com.docker.compose.project": "arcana"}}},
        "test": {"Name": "/arcana-test-web-1", "Config": {"Labels": {"com.docker.compose.project": "arcana-test"}}},
        "other": {"Name": "/external", "Config": {"Labels": None}},
    }.items():
        folder = tmp_path / cid
        folder.mkdir()
        (folder / "config.v2.json").write_text(json.dumps(config))
    (tmp_path / "disappeared").mkdir()
    assert monitor._container_metadata() == {
        "main": {"name": "arcana-api-1", "project": "arcana"},
        "test": {"name": "arcana-test-web-1", "project": "arcana-test"},
        "other": {"name": "external", "project": ""},
    }


def test_contours_follow_compose_project_not_language_or_container_name():
    rows = [
        {"name": "arcana-api-1", "project": "arcana", "percent": 4.2, "memory_mb": 80},
        {"name": "arcana-ru-web-1", "project": "arcana", "percent": 1.1, "memory_mb": 120},
        {"name": "arcana-test-web-1", "project": "arcana-test", "percent": 2.0, "memory_mb": 90},
        {"name": "renamed-api", "project": "arcana-test", "percent": 3.0, "memory_mb": 50},
        {"name": "arcana-test-unrelated-1", "project": "another-project", "percent": 1.0, "memory_mb": 20},
        {"name": "external", "percent": 0.0, "memory_mb": 5},
    ]
    groups = monitor.contours(rows)
    assert [(g["title"], g["percent"], g["memory_mb"]) for g in groups] == [
        ("Основной сайт", 5.3, 200), ("Тестовый сайт", 5.0, 140), ("Прочее", 1.0, 25),
    ]
    assert groups[0]["items"] == rows[:2]
    assert groups[1]["items"] == rows[2:4]
    assert groups[2]["items"] == rows[4:]


def test_pulse_counts_people_apart_from_robots(client):
    client.post("/api/pulse", json={"visitor": "человек-один", "path": "/"})
    client.post("/api/pulse", json={"visitor": "человек-два", "path": "/report"})
    client.post("/api/pulse", json={"visitor": "робот-краулер", "path": "/"},
                headers={"User-Agent": "Mozilla/5.0 (compatible; GPTBot/1.0)"})

    assert presence.online() == 2, "робот попал в число людей"
    assert presence.robots() == 1
    assert {"path": "/", "people": 1, "tabs": 1} in presence.pages(), presence.pages()


def test_site_page_inside_the_app_counts_as_the_app(client):
    """Окно приложения в «Пульсе» — приложение: в людях сайта и в «Смотрят» его нет."""
    client.post("/api/pulse", json={"visitor": "браузер", "path": "/"})
    client.post("/api/pulse", json={"visitor": "окно-приложения", "path": "/ru/individual"},
                headers={"User-Agent": "Mozilla/5.0 (Linux; Android 17; wv) ArcanaSenseApp/1"})

    assert presence.online() == 1, "окно приложения посчитано посетителем сайта"
    assert presence.tabs() == 1
    assert presence.app() == 1
    assert presence.pages() == [{"path": "/", "people": 1, "tabs": 1}]


def test_five_tabs_of_one_browser_are_one_person(client):
    """Один браузер может смотреть несколько страниц: это один человек, но пять вкладок."""
    for index, path in enumerate(["/", "/", "/", "/account", "/admin"], start=1):
        answer = client.post(
            "/api/pulse",
            json={"visitor": "один-браузер", "tab": f"вкладка-{index}", "path": path},
        )
        assert answer.status_code == 200

    assert presence.online() == 1
    assert presence.tabs() == 5
    assert presence.pages() == [
        {"path": "/", "people": 1, "tabs": 3},
        {"path": "/account", "people": 1, "tabs": 1},
        {"path": "/admin", "people": 1, "tabs": 1},
    ]


@pytest.mark.batched
def test_pulses_reach_the_base_only_in_the_half_hour_batch(client, auth, db, db_engine, monkeypatch):
    """Decision 3: the 45-second pulses stay in memory; the visit and its duration reach the base with the batch."""
    headers = auth("seen@example.ru")
    user = db.scalar(select(User).where(User.email == "seen@example.ru"))
    start = time.time()

    def pulse(at):
        monkeypatch.setattr(site_visits, "_clock", lambda: at)
        client.post("/api/pulse", json={"visitor": "видел-пользователя", "path": "/account"}, headers=headers)

    for offset in (0, 45, 90):
        pulse(start + offset)
    assert db.scalars(select(SiteVisit)).all() == [], "пульс записал визит сразу, а не пакетом"
    maker = sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False)
    assert site_visits.flush(maker, now=start + 91) == 1
    visit = db.scalars(select(SiteVisit)).one()
    assert (visit.user_id, visit.duration_seconds) == (user.id, 90)
    pulse(start + 135)
    db.refresh(visit)
    assert visit.duration_seconds == 90, "длительность ушла в базу до пакета"
    assert site_visits.flush(maker, now=start + 136) == 1
    db.refresh(visit)
    assert visit.duration_seconds == 135
    assert site_visits.flush(maker, now=start + 137) == 0, "записанная длительность осталась в пакете"


def test_visit_durations_are_written_when_the_api_stops(auth, db, db_engine, monkeypatch):
    """A release restarts the api: the durations gathered since the last batch must not be lost."""
    from fastapi.testclient import TestClient
    from app.main import create_app

    maker = sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False)
    monkeypatch.setattr(site_visits, "SessionLocal", maker)
    start = time.time()
    with maker() as session:
        site_visits.pulse(session, "перед-выкладкой", user_id=None, origin=None, path="/", country=None, locale=None, now=start)
    site_visits.pulse(db, "перед-выкладкой", user_id=None, origin=None, path="/", country=None, locale=None, now=start + 45)
    with TestClient(create_app()):
        pass
    assert db.scalars(select(SiteVisit.duration_seconds)).one() == 45, "остановка api потеряла длительность визита"


def test_a_batch_never_shortens_a_written_visit(db, db_engine):
    """The longer duration wins: an older batch does not roll back what is written already."""
    start = time.time()
    site_visits.pulse(db, "длинный-визит", user_id=None, origin=None, path="/", country=None, locale=None, now=start)
    site_visits.flush(sessionmaker(bind=db_engine), now=start + 1)
    db.execute(update(SiteVisit).values(duration_seconds=300))
    db.commit()
    site_visits.pulse(db, "длинный-визит", user_id=None, origin=None, path="/", country=None, locale=None, now=start + 100)
    site_visits.flush(sessionmaker(bind=db_engine), now=start + 101)
    db.expire_all()
    assert db.scalars(select(SiteVisit.duration_seconds)).one() == 300


def test_an_anonymous_pulse_is_a_guest_visit(client, db):
    assert client.post("/api/pulse", json={"visitor": "гость-без-сессии", "path": "/"}).status_code == 200
    visit = db.scalars(select(SiteVisit)).one()
    assert visit.user_id is None and visit.visitor == "гость-без-сессии"


def test_presence_forgets_those_who_left():
    """Отметка живёт 90 секунд: ушедший из вкладки перестаёт считаться сам."""
    long_ago = time.time() - presence.WINDOW - 5
    presence.touch("ушёл", "/", "", now=long_ago)
    presence.touch("остался", "/", "")

    assert presence.online() == 1


def test_stuck_payment_is_visible(client, db):
    """Человек ушёл с формы банка — деньги не дошли, и это видно без похода в банк."""
    from app import payments as gateway

    client.post("/api/payments/start",
                json={"tariff": "single", "email": "stuck@example.ru", "birth": "1990-01-01"})
    payment = db.scalars(select(Payment)).one()
    assert monitor.stuck_payments(db) == 0, "свежий платёж застрявшим не считается"

    payment.paid_at = None
    payment.status = "NEW"
    payment.created_at = payment.created_at - dt.timedelta(hours=2)
    db.commit()

    provider = gateway.for_payment(payment)
    expected = 1 if provider is not None and provider.reusable("NEW") else 0
    assert monitor.stuck_payments(db) == expected


def test_failures_are_written_without_personal_data(client, db, journal):
    """Пятисотка попадает в журнал: путь и текст ошибки есть, тела запроса и почты — нет."""
    app = client.app

    @app.get("/api/boom")
    def boom():
        raise RuntimeError("сломалось внутри")

    answer = client.get("/api/boom")
    assert answer.status_code == 500

    row = db.scalars(select(ErrorLog)).one()
    assert row.status == 500 and row.path == "/api/boom" and row.method == "GET"
    assert "сломалось внутри" in row.message
    # the tail keeps the failing line of our code, not only the framework's middleware
    assert row.trace and len(row.trace) <= errors.TRACE_TAIL and "in boom" in row.trace
    assert monitor.errors(db, 10) == 1


def test_snapshot_shows_everything_the_admin_needs(client, db, auth):
    admin = auth(settings.admins[0])
    body = client.get("/api/admin/pulse", headers=admin).json()

    for key in ("memory", "cpu", "disk", "data_disk", "online", "print", "payments", "errors"):
        assert key in body, f"в сводке нет раздела {key}"
    assert body["online"]["people"] >= 0 and body["online"]["tabs"] >= body["online"]["people"]
    assert body["print"]["active"] >= 0
    assert client.get("/api/admin/pulse", headers=auth("stranger@example.ru")).status_code == 404


def test_only_numbers_leave_the_machine(client, db):
    """В облако уезжают числа, а не пути, адреса и имена страниц."""
    state = monitor.snapshot(db, with_crawlers=False)
    values = monitor.numbers(state)

    assert values and all(isinstance(v, (int, float)) for v in values.values())
    assert "memory_percent" in values and "payments_stuck" in values
    text = " ".join(map(str, values.values()))
    assert "/" not in text and "@" not in text


def test_nothing_is_sent_without_a_folder(monkeypatch):
    """Без настройки облака сборщик молчит и в сеть не ходит: так работает локальный стенд."""
    monkeypatch.setattr(monitor.settings, "monitoring_folder", "")
    monkeypatch.setattr(monitor, "iam_token", lambda: pytest.fail("сборщик полез за токеном"))

    assert monitor.push({"memory_percent": 42.0}) is False
    assert monitor.start() is None


def test_crawlers_are_counted_from_the_nginx_log(tmp_path):
    """Краулеры ходят по страницам, до api не доходят — считаем их по логу nginx."""
    now = dt.datetime.now(dt.timezone.utc).strftime("%d/%b/%Y:%H:%M:%S %z")
    old = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=5)).strftime("%d/%b/%Y:%H:%M:%S %z")
    log = tmp_path / "access.log"
    log.write_text("\n".join([
        f'1.1.1.1 - - [{now}] "GET / HTTP/1.1" 200 5000 "-" "Mozilla/5.0 (compatible; GPTBot/1.1)"',
        f'1.1.1.1 - - [{now}] "GET /a HTTP/1.1" 200 1000 "-" "Mozilla/5.0 (compatible; GPTBot/1.1)"',
        f'2.2.2.2 - - [{now}] "GET / HTTP/1.1" 200 2000 "-" "Mozilla/5.0 (compatible; AhrefsBot/7)"',
        f'3.3.3.3 - - [{now}] "GET / HTTP/1.1" 200 3000 "-" "Mozilla/5.0 (Macintosh) Safari/605"',
        f'4.4.4.4 - - [{old}] "GET / HTTP/1.1" 200 9000 "-" "Mozilla/5.0 (compatible; GPTBot/1.1)"',
    ]) + "\n")

    found = monitor.crawlers(hours=1, path=str(log))
    assert found is not None
    counts = {row["bot"]: row["requests"] for row in found}
    assert counts.get("GPTBot") == 2, f"старая строка попала в час или свежие потерялись: {found}"
    assert counts.get("AhrefsBot") == 1
    assert "прочие роботы" not in counts, "человек посчитан роботом"


def test_no_nginx_log_is_not_an_error():
    assert monitor.crawlers(path="/нет/такого/файла") is None


def test_crawlers_reuse_summary_for_ten_minutes(monkeypatch, tmp_path):
    now = dt.datetime.now(dt.timezone.utc).strftime("%d/%b/%Y:%H:%M:%S %z")
    line = f'1.1.1.1 - - [{now}] "GET / HTTP/1.1" 200 5000 "-" "Googlebot"\n'
    log = tmp_path / "access.log"
    log.write_text(line)
    clock = [100.0]
    monkeypatch.setattr(monitor.time, "monotonic", lambda: clock[0])
    read = Mock(wraps=monitor._read_crawlers)
    monkeypatch.setattr(monitor, "_read_crawlers", read)

    first = monitor.crawlers(path=str(log))
    assert first[0]["requests"] == 1
    log.write_text(line * 2)
    for elapsed in range(10, 600, 10):
        clock[0] = 100.0 + elapsed
        assert monitor.crawlers(path=str(log)) == first
    assert read.call_count == 1, "опросы админки повторно читали журнал"

    clock[0] = 700.0
    assert monitor.crawlers(path=str(log))[0]["requests"] == 2
    assert read.call_count == 2


@pytest.mark.parametrize("available", [False, True])
def test_crawlers_cache_missing_and_empty_log(monkeypatch, tmp_path, available):
    log = tmp_path / "access.log"
    if available:
        log.write_text("")
    clock = [100.0]
    monkeypatch.setattr(monitor.time, "monotonic", lambda: clock[0])
    read = Mock(wraps=monitor._read_crawlers)
    monkeypatch.setattr(monitor, "_read_crawlers", read)
    expected = [] if available else None
    assert monitor.crawlers(path=str(log)) == expected

    now = dt.datetime.now(dt.timezone.utc).strftime("%d/%b/%Y:%H:%M:%S %z")
    log.write_text(f'1.1.1.1 - - [{now}] "GET / HTTP/1.1" 200 5000 "-" "Googlebot"\n')
    clock[0] = 699.0
    assert monitor.crawlers(path=str(log)) == expected
    assert read.call_count == 1
    clock[0] = 700.0
    assert monitor.crawlers(path=str(log))[0]["requests"] == 1
    assert read.call_count == 2


def test_crawlers_do_not_share_different_logs_or_time_ranges(tmp_path):
    old = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=2)).strftime("%d/%b/%Y:%H:%M:%S %z")
    log = tmp_path / "access.log"
    other = tmp_path / "other.log"
    log.write_text(f'1.1.1.1 - - [{old}] "GET / HTTP/1.1" 200 5000 "-" "Googlebot"\n')
    other.write_text("")

    assert monitor.crawlers(hours=1, path=str(log)) == []
    result = monitor.crawlers(hours=3, path=str(log))
    assert result[0]["requests"] == 1
    result[0]["requests"] = 999
    assert monitor.crawlers(hours=3, path=str(log))[0]["requests"] == 1
    assert monitor.crawlers(hours=3, path=str(other)) == []


@pytest.mark.parametrize("expired", [False, True])
def test_concurrent_admin_polls_read_crawlers_once(monkeypatch, tmp_path, expired):
    path = str(tmp_path / "access.log")
    monkeypatch.setattr(monitor, "_crawlers_cache",
                        ((1, path), 0.0, []) if expired else None)
    reading = threading.Event()
    release = threading.Event()
    start = threading.Barrier(4)

    def read(hours, path):
        reading.set()
        assert release.wait(timeout=5)
        return [{"bot": "Googlebot", "requests": 7, "mb": 0.1}]

    reader = Mock(side_effect=read)
    monkeypatch.setattr(monitor, "_read_crawlers", reader)

    def poll():
        start.wait(timeout=5)
        return monitor.crawlers(path=path)

    with ThreadPoolExecutor(max_workers=4) as pool:
        polls = [pool.submit(poll) for _ in range(4)]
        try:
            assert reading.wait(timeout=5)
        finally:
            release.set()
        results = [p.result(timeout=5) for p in polls]
    assert all(result[0]["requests"] == 7 for result in results)
    assert reader.call_count == 1
