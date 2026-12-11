from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from starlette.concurrency import run_in_threadpool
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.db import Base, get_db  # noqa: E402
from app import app_launches, audit, presence, site_visits  # noqa: E402
from app.main import create_app  # noqa: E402
from app import offers  # noqa: E402


@pytest.fixture(autouse=True)
def mock_payments(monkeypatch):
    """Оплата в контрактных тестах — игрушечная. Боевой дефолт её выключает, иначе любой запрос
    к /api/payments/mock открывал бы платный разбор."""
    from app.config import settings

    monkeypatch.setattr(settings, "mock_payments", True)


@pytest.fixture(autouse=True)
def site_context(monkeypatch):
    from app.config import settings
    from app import sites
    origin = "http://testserver"
    monkeypatch.setattr(settings, "mail_site_origin", origin)
    monkeypatch.setattr(settings, "site_profiles", json.dumps([{
        "origin": origin, "defaultLocale": "ru", "locales": ["ru", "en"],
        "payments": [{"id": name, "provider": name,
                      "notificationUrl": f"{origin}/api/payments/notify/{name}"}
                     for name in ("tbank", "mock")],
    }]))
    with sites.using_site(sites.find(origin)):
        yield


@pytest.fixture
def journal(monkeypatch, db_engine):
    """Журнал ошибок и тревоги админу пишут через свой SessionLocal — направляем его в тестовую базу."""
    from sqlalchemy.orm import sessionmaker
    from app import errors

    monkeypatch.setattr(errors, "SessionLocal", sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False))
    return errors


_sandbox_engine = None


@pytest.fixture(autouse=True)
def signals_sandbox(monkeypatch):
    """Журнал ошибок и тревоги админу пишут своим SessionLocal: в тестах — в базу в памяти, а не в базу
    локального стенда. Фоновый поток тревоги тест дожидается, чтобы тот не пережил свой тест."""
    global _sandbox_engine
    from sqlalchemy.pool import StaticPool
    from app import errors, signals

    if _sandbox_engine is None:
        _sandbox_engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(_sandbox_engine)
    monkeypatch.setattr(errors, "SessionLocal", sessionmaker(bind=_sandbox_engine, autoflush=False, expire_on_commit=False))
    from app.models import JobHealth
    with errors.SessionLocal() as sandbox:
        # a failing check of one test must not count towards the next one's half hour
        sandbox.query(JobHealth).delete()
        sandbox.commit()
    signals.forget()
    yield
    signals.drain()
    signals.forget()


@pytest.fixture(autouse=True)
def no_warmup(monkeypatch):
    """Прогрев печати после оплаты в контрактных тестах выключен: браузера здесь нет, а фоновый
    поток переживал свой тест и мешал следующему. Тесты самого прогрева включают его сами."""
    from app import printing

    monkeypatch.setattr(printing.settings, "print_warmup", False)
    yield
    deadline = time.monotonic() + 30
    while printing.pending() and time.monotonic() < deadline:
        time.sleep(0.05)


@pytest.fixture()
def db_engine(tmp_path):
    # Файл, а не память: у каждого потока своё соединение, как на проде. Одно общее соединение
    # в памяти портило строки параллельных запросов (IndexError внутри SQLAlchemy).
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'api.db'}", future=True,
                           connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    # тарифы теперь в базе, а не в коде: без справочника оплата отвечает 404
    with sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)() as session:
        offers.seed(session)
    yield engine
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture()
def db(db_engine) -> Session:
    maker = sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False)
    with maker() as session:
        yield session


@pytest.fixture()
def client(db_engine, monkeypatch, request) -> TestClient:
    app = create_app()
    maker = sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False)
    # the visits' batch and the security log open their own sessions: into this test's database, never api/var/api.db
    monkeypatch.setattr(site_visits, "SessionLocal", maker)
    monkeypatch.setattr(app_launches, "SessionLocal", maker)
    monkeypatch.setattr(audit, "SessionLocal", maker)
    # open visits live in the module: a test never meets the visits of another test's database
    site_visits.forget()
    app_launches.forget()
    presence.forget()
    if request.node.get_closest_marker("batched") is None:
        # the half-hour batch after every request: tests of what a visit holds read it at once; `batched` tests the batch
        @app.middleware("http")
        async def visits_at_once(http_request, call_next):
            response = await call_next(http_request)
            await run_in_threadpool(site_visits.flush)
            await run_in_threadpool(app_launches.flush)
            return response

    def override():
        with maker() as session:
            yield session

    app.dependency_overrides[get_db] = override
    with TestClient(app, headers={"X-Arcana-Site-Origin": "http://testserver"}) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def auth(client):
    """Регистрация пользователя, возврат заголовка с токеном."""
    def make(email: str = "user@example.ru", password: str = "secret123") -> dict:
        response = signup(client, email, password)
        assert response.status_code == 200, response.text
        return {"Authorization": f"Bearer {response.json()['token']}"}
    return make


@pytest.fixture()
def paid(client):
    """Мок-оплата тарифа: возвращает заголовок с токеном купившего."""
    def make(tariff: str = "month", email: str = "buyer@example.ru",
             birth: str | None = None, sex: str = "m") -> dict:
        body = {"tariff": tariff, "email": email}
        # разовый тариф привязывается к матрице, поэтому дату передаём вместе с оплатой
        if birth:
            body |= {"birth": birth, "sex": sex}
        response = client.post("/api/payments/mock", json=body)
        assert response.status_code == 200, response.text
        return {"Authorization": f"Bearer {response.json()['token']}"}
    return make


def signup(client, email: str, password: str = "secret123"):
    """An active account with an unconfirmed email, as every account was before registration
    needed the email link: made by the checkout path, then neither pending nor holding its mail."""
    from sqlalchemy import delete, select, update
    from app.db import get_db
    from app.models import AccountOperation, User
    response = client.post("/api/auth/register", json={"email": email, "password": password, "purchase": True})
    if response.status_code == 200:
        sessions = client.app.dependency_overrides[get_db]()
        session = next(sessions)
        uid = session.scalar(select(User.id).where(User.email == email.strip().lower()))
        session.execute(update(User).where(User.id == uid).values(checkout_pending_at=None))
        session.execute(delete(AccountOperation).where(AccountOperation.user_id == uid))
        session.commit()
        sessions.close()
    return response
