import datetime as dt

import pytest
from sqlalchemy import select

from app import account_deletion, store
from app.config import settings
from app.models import TodayPerson, User, utcnow

ANYA = {"id": "p1", "name": "Аня", "birth": "1990-07-14"}
OLEG = {"id": "pm2k9", "name": " Олег ", "birth": "1988-01-02"}


def test_empty_for_a_new_account(client, auth):
    assert client.get("/api/people", headers=auth()).json() == {"items": []}


def test_replace_keeps_order_and_trims_names(client, auth):
    headers = auth()
    saved = client.put("/api/people", json={"items": [OLEG, ANYA]}, headers=headers)
    assert saved.status_code == 200, saved.text
    expected = [{"id": "pm2k9", "name": "Олег", "birth": "1988-01-02"}, ANYA]
    assert saved.json()["items"] == expected
    assert client.get("/api/people", headers=headers).json()["items"] == expected
    client.put("/api/people", json={"items": [ANYA]}, headers=headers)
    assert client.get("/api/people", headers=headers).json()["items"] == [ANYA]


def test_list_is_private(client, auth):
    client.put("/api/people", json={"items": [ANYA]}, headers=auth("a@example.ru"))
    assert client.get("/api/people", headers=auth("b@example.ru")).json()["items"] == []
    assert client.get("/api/people").status_code == 401
    assert client.put("/api/people", json={"items": [ANYA]}).status_code == 401


def test_rejects_bad_input(client, auth):
    headers = auth()
    later = (dt.date.today() + dt.timedelta(days=3)).isoformat()
    for items in ([{**ANYA, "birth": later}], [{**ANYA, "birth": "1800-01-01"}], [{**ANYA, "birth": "1990-02-31"}],
                  [ANYA, {**OLEG, "id": "p1"}], [{**ANYA, "id": "a b"}], [{**ANYA, "name": "x" * 41}],
                  [{**ANYA, "id": f"p{i}"} for i in range(51)]):
        assert client.put("/api/people", json={"items": items}, headers=headers).status_code == 422, items
    assert client.get("/api/people", headers=headers).json()["items"] == []


@pytest.fixture()
def local_store(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "reports_store", "local")
    monkeypatch.setattr(settings, "reports_dir", str(tmp_path / "pdfs"))
    store.reset()
    yield
    store.reset()


def test_account_deletion_removes_the_list(client, auth, db, local_store):
    client.put("/api/people", json={"items": [ANYA, OLEG]}, headers=auth("gone@example.ru"))
    user = db.scalar(select(User).where(User.email == "gone@example.ru"))
    user.deletion_requested_at = utcnow() - dt.timedelta(days=60)
    db.commit()
    assert account_deletion.purge(db, user.id)
    assert db.scalars(select(TodayPerson).where(TodayPerson.user_id == user.id)).all() == []
