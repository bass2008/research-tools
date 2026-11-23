import datetime as dt

import pytest
from sqlalchemy import select

from app import account_deletion, store
from app.config import settings
from app.models import TodayChoice, TodayPerson, User, utcnow

ANYA = {"id": "p1", "name": "Аня", "birth": "1990-07-14"}
OLEG = {"id": "pm2k9", "name": " Олег ", "birth": "1988-01-02"}


def test_empty_for_a_new_account(client, auth):
    assert client.get("/api/people", headers=auth()).json() == {"items": [], "me": None, "pair": None}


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
    client.put("/api/people", json={"items": [ANYA, OLEG], "me": {"birth": "1990-01-01", "sex": "f"}}, headers=auth("gone@example.ru"))
    user = db.scalar(select(User).where(User.email == "gone@example.ru"))
    user.deletion_requested_at = utcnow() - dt.timedelta(days=60)
    db.commit()
    assert account_deletion.purge(db, user.id)
    assert db.scalars(select(TodayPerson).where(TodayPerson.user_id == user.id)).all() == []
    assert db.get(TodayChoice, user.id) is None


def test_my_date_and_the_couple_follow_the_account(client, auth):
    headers = auth()
    assert client.get("/api/people", headers=headers).json() == {"items": [], "me": None, "pair": None}
    client.put("/api/people", json={"items": [ANYA]}, headers=headers)
    saved = client.put("/api/people", json={"me": {"birth": "1993-03-31", "sex": "m"}}, headers=headers).json()
    # a field left out stays: «Моя дата» alone does not wipe the list
    assert saved == {"items": [ANYA], "me": {"birth": "1993-03-31", "sex": "m"}, "pair": None}
    couple = {"a": "1993-03-31", "b": "1994-12-27", "a_name": "", "b_name": " Вика "}
    saved = client.put("/api/people", json={"pair": couple}, headers=headers).json()
    assert saved["pair"] == {**couple, "b_name": "Вика"} and saved["me"] == {"birth": "1993-03-31", "sex": "m"}
    assert client.get("/api/people", headers=headers).json()["pair"]["b"] == "1994-12-27"
    cleared = client.put("/api/people", json={"pair": None}, headers=headers).json()
    assert cleared["pair"] is None and cleared["me"] and cleared["items"] == [ANYA]


def test_choice_is_private_and_checked(client, auth):
    client.put("/api/people", json={"me": {"birth": "1993-03-31", "sex": "m"}}, headers=auth("a@example.ru"))
    assert client.get("/api/people", headers=auth("b@example.ru")).json()["me"] is None
    headers = auth()
    later = (dt.date.today() + dt.timedelta(days=3)).isoformat()
    for body in ({"me": {"birth": later, "sex": "m"}}, {"me": {"birth": "1990-01-01", "sex": "x"}},
                 {"pair": {"a": "1990-01-01", "b": "1800-01-01"}}, {"pair": {"a": "1990-01-01", "b": "1991-01-01", "b_name": "x" * 41}}):
        assert client.put("/api/people", json=body, headers=headers).status_code == 422, body


def test_nothing_chosen_falls_back_to_the_first_saved_matrix_and_couple(client, auth):
    headers = auth()
    client.post("/api/readings", json={"product": "personal", "inputs": {"birth": "1993-03-31", "sex": "m"}}, headers=headers)
    client.post("/api/readings", json={"product": "personal", "inputs": {"birth": "1990-01-01", "sex": "f"}}, headers=headers)
    client.post("/api/readings", json={"product": "pair", "inputs": {"a": {"birth": "1993-03-31"}, "b": {"birth": "1994-12-27", "name": "Вика"}}}, headers=headers)
    got = client.get("/api/people", headers=headers).json()
    assert got["me"] == {"birth": "1993-03-31", "sex": "m"}
    assert got["pair"] == {"a": "1993-03-31", "b": "1994-12-27", "a_name": "", "b_name": "Вика"}
    # a choice made by hand wins; clearing it brings the first saved matrix back
    client.put("/api/people", json={"me": {"birth": "1990-01-01", "sex": "f"}}, headers=headers)
    assert client.get("/api/people", headers=headers).json()["me"] == {"birth": "1990-01-01", "sex": "f"}
    client.put("/api/people", json={"me": None}, headers=headers)
    assert client.get("/api/people", headers=headers).json()["me"] == {"birth": "1993-03-31", "sex": "m"}
