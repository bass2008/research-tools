PAIR = {"product": "pair", "inputs": {"a": {"birth": "1993-03-31"}, "b": {"birth": "1994-12-27"}}}


def pair_id(client, headers) -> int:
    created = client.post("/api/readings", json=PAIR, headers=headers)
    assert created.status_code == 200, created.text
    return created.json()["id"]


def flag(client, headers, reading_id):
    return next(r["today_hidden"] for r in client.get("/api/readings", headers=headers).json()["items"] if r["id"] == reading_id)


def test_a_saved_pair_shows_on_today_until_hidden(client, auth):
    headers = auth()
    rid = pair_id(client, headers)
    assert flag(client, headers, rid) is False
    hidden = client.post(f"/api/readings/{rid}/today", json={"shown": False}, headers=headers)
    assert hidden.status_code == 200 and hidden.json() == {"id": rid, "today_hidden": True}
    assert flag(client, headers, rid) is True
    client.post(f"/api/readings/{rid}/today", json={"shown": True}, headers=headers)
    assert flag(client, headers, rid) is False


def test_only_the_owner_hides(client, auth):
    owner = auth("a@example.ru")
    rid = pair_id(client, owner)
    assert client.post(f"/api/readings/{rid}/today", json={"shown": False}, headers=auth("b@example.ru")).status_code == 404
    assert client.post(f"/api/readings/{rid}/today", json={"shown": False}).status_code == 401
    assert client.post(f"/api/readings/{rid}/today", json={}, headers=owner).status_code == 422
