# Every place that records a visit, a presence or an event asks one question — the site or the app — and answers it
# by api/app/client.py alone (docs/schema.md «Визиты сайта и приложения»). Each case sends the same request as the
# site, as the app's window (a site page in its WebView) and as the app itself.
from __future__ import annotations

import pytest
from sqlalchemy import select
from starlette.requests import Request

from app import presence
from app.client import client_kind
from app.models import MetrikaClient, SecurityAudit, SiteVisit, User

SITE = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36"}
WINDOW = {"User-Agent": "Mozilla/5.0 (Linux; Android 17; SM-A566E; wv) AppleWebKit/537.36 Chrome/158.0 Mobile Safari/537.36 "
                        "ArcanaSenseApp/1 ArcanaSenseTbank"}
APP = {"User-Agent": "okhttp/4.12.0", "X-Arcana-Client": "mobile"}
CLIENTS = [("site", SITE), ("app", WINDOW), ("app", APP)]


@pytest.fixture(autouse=True)
def forget_presence():
    presence.forget()
    yield
    presence.forget()


@pytest.mark.parametrize("kind,headers", CLIENTS)
def test_one_function_names_the_client(kind, headers):
    scope = {"type": "http", "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()]}
    assert client_kind(Request(scope)) == kind


@pytest.mark.parametrize("kind,headers", CLIENTS)
def test_pulse_counts_the_site_apart_from_the_app(client, kind, headers):
    assert client.post("/api/pulse", json={"visitor": "посетитель", "path": "/ru/pay"}, headers=headers).status_code == 200
    assert (presence.online(), presence.app()) == ((1, 0) if kind == "site" else (0, 1))
    assert presence.pages() == ([{"path": "/ru/pay", "people": 1, "tabs": 1}] if kind == "site" else [])


@pytest.mark.parametrize("kind,headers", CLIENTS)
def test_a_pulse_is_a_site_visit_only_on_the_site(client, auth, db, kind, headers):
    token = auth("seen@example.ru")
    assert client.post("/api/pulse", json={"visitor": "посетитель", "path": "/ru/account"},
                       headers={**token, **headers}).status_code == 200
    assert client.post("/api/pulse", json={"visitor": "гость-сайта", "path": "/ru"}, headers=headers).status_code == 200
    rows = db.scalars(select(SiteVisit).order_by(SiteVisit.id)).all()
    user = db.scalar(select(User).where(User.email == "seen@example.ru"))
    assert [(r.user_id, r.visitor, r.entry_path) for r in rows] == (
        [(user.id, "посетитель", "/ru/account"), (None, "гость-сайта", "/ru")] if kind == "site" else [])


@pytest.mark.parametrize("kind,headers", CLIENTS)
def test_a_metrika_browser_is_linked_only_from_the_site(client, auth, db, kind, headers):
    token = auth("visit@example.ru")
    client.post("/api/pulse", json={"visitor": "посетитель", "path": "/ru"}, headers={**token, **headers})
    answer = client.post("/api/auth/metrika-client", json={"counter_id": 111856670, "client_id": "1791351251663069918",
                                                           "visitor": "посетитель"},
                         headers={**token, **headers})
    assert answer.status_code == 200 and answer.json() == {"ok": True}
    user = db.scalar(select(User).where(User.email == "visit@example.ru"))
    links = db.scalars(select(MetrikaClient.client_id).where(MetrikaClient.user_id == user.id)).all()
    visits = db.scalars(select(SiteVisit.metrika_client_id).where(SiteVisit.user_id == user.id)).all()
    assert (links, visits) == ((["1791351251663069918"], ["1791351251663069918"]) if kind == "site" else ([], []))


@pytest.mark.parametrize("kind,headers", CLIENTS)
def test_the_security_log_names_the_client(client, auth, db, kind, headers):
    auth("audit@example.ru")
    assert client.post("/api/auth/login", json={"email": "audit@example.ru", "password": "wrong-password"},
                       headers=headers).status_code in (400, 401)
    row = db.scalars(select(SecurityAudit).where(SecurityAudit.action == "login").order_by(SecurityAudit.id.desc())).first()
    assert row is not None and row.source == ("site" if kind == "site" else "mobile")
