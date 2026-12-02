import json

from sqlalchemy import select

from app import individual_orders as orders, pricing
from app.models import Entitlement, IndividualReading, Notification, Purchase, Reading
from conftest import signup

PRICES = {"first": 1990, "second": 2990, "third": 3590, "next": 1190, "after_three": 1190}

SNAP = {"matrix": {"day": 4}, "sections": []}
PAIR_SNAP = {"matrix": {"p": {}}, "units": []}
TWO = [{"birth": "1992-08-12", "sex": "f"}, {"birth": "1990-09-05", "sex": "m"}]
ONE = [{"kind": "personal", "who": [0]}]
COUPLE = [{"kind": "personal", "who": [0]}, {"kind": "personal", "who": [1]},
          {"kind": "pair", "who": [0, 1], "relation": "Пара"}]


def order(**over) -> dict:
    body = {"email": "buyer@example.ru", "persons": TWO[:1], "readings": ONE, "question": "",
            "snapshots": {"personal_0": SNAP}}
    return {**body, **over}


def test_ladder_and_the_price_after_three(db):
    assert pricing.ladder_prices(db) == PRICES
    assert [pricing.ladder(n, PRICES) for n in range(6)] == [0, 1990, 2990, 3590, 4780, 5970]
    assert pricing.order_sum(3, 0, PRICES) == 3590
    assert pricing.order_sum(3, 3, PRICES) == 3 * 1190


def test_the_default_year_moves_to_the_next_one_in_july():
    import datetime as dt
    assert orders.default_year(dt.date(2027, 6, 30)) == 2027
    assert orders.default_year(dt.date(2027, 7, 1)) == 2028


def test_the_hidden_offer_is_neither_shown_nor_sold_as_an_ordinary_purchase(client):
    # through the generic payment it would have granted open access to every reading
    response = client.post("/api/payments/mock", json={"tariff": "individual", "email": "x@example.ru"})
    assert response.status_code == 404
    assert "individual" not in [t["id"] for t in client.get("/api/tariffs?product=all").json()["items"]]


def test_a_paid_set_writes_its_requests_once_and_gives_the_automatic_readings(client, db):
    body = order(persons=TWO, readings=COUPLE, question="Как договариваться о деньгах?",
                 snapshots={"personal_0": SNAP, "personal_1": SNAP, "pair_0_1": PAIR_SNAP})
    response = client.post("/api/individual-orders/mock", json=body)
    assert response.status_code == 200, response.text
    assert response.json()["paid"] and response.json()["amount"] == 359_000

    rows = db.scalars(select(IndividualReading).order_by(IndividualReading.id)).all()
    assert [(r.product, r.kind) for r in rows] == [("personal", "personal"), ("personal", "personal"), ("pair", "pair")]
    assert [json.loads(r.inputs).get("birth") for r in rows[:2]] == ["1992-08-12", "1990-09-05"]
    assert all(r.status == "pending" and "Вопрос: Как договариваться о деньгах?" in r.comment for r in rows)
    assert "Кто друг другу: Пара." in rows[2].comment and "Кто друг другу" not in rows[0].comment
    purchase = db.get(Purchase, rows[0].purchase_id)
    assert purchase.amount == 359_000

    # the bank repeats its notification: nothing new is written
    assert orders.fulfil(db, purchase.id) == 0
    assert len(db.scalars(select(IndividualReading)).all()) == 3
    gifts = db.scalars(select(Reading).where(Reading.user_id == purchase.user_id)).all()
    assert sorted(r.product for r in gifts) == ["pair", "personal", "personal"]
    # the order itself is not an access right; its automatic readings are bought, as its parts
    assert db.scalar(select(Entitlement).where(Entitlement.purchase_id == purchase.id)) is None
    parts = db.scalars(select(Purchase).where(Purchase.id != purchase.id)).all()
    assert len(parts) == 3 and all(p.body()["part_of"] == purchase.id and p.amount == 0 for p in parts)
    rights = db.scalars(select(Entitlement).where(Entitlement.purchase_id.in_([p.id for p in parts]))).all()
    assert sorted(r.reading_id for r in rights) == sorted(r.id for r in gifts)
    # one notice for the order; the cabinet history shows the order, not its parts
    assert db.scalar(select(Notification).where(Notification.type == "individual_order_accepted")) is not None
    token = response.json()["token"]
    history = client.get("/api/payments", headers={"Authorization": f"Bearer {token}"}).json()["items"]
    assert len(history) == 1


def test_every_reading_of_a_big_set_goes_to_its_own_people(client, db):
    persons = TWO + [{"birth": "1965-03-01", "sex": "f"}, {"birth": "1991-11-20", "sex": "m"}]
    readings = [{"kind": "personal", "who": [0]}, {"kind": "personal", "who": [1]}, {"kind": "personal", "who": [2]},
                {"kind": "year", "who": [0], "year": 2027}, {"kind": "year", "who": [0], "year": 2028},
                {"kind": "pair", "who": [0, 1]}, {"kind": "pair", "who": [0, 3], "relation": "Друзья"}]
    snaps = {"personal_0": SNAP, "personal_1": SNAP, "personal_2": SNAP, "pair_0_1": PAIR_SNAP, "pair_0_3": PAIR_SNAP}
    response = client.post("/api/individual-orders/mock", json=order(persons=persons, readings=readings, snapshots=snaps))
    assert response.status_code == 200, response.text
    assert response.json()["amount"] == (3590 + 4 * 1190) * 100
    rows = db.scalars(select(IndividualReading).order_by(IndividualReading.id)).all()
    assert [(json.loads(r.inputs).get("birth"), r.year) for r in rows if r.product == "personal"] == [
        ("1992-08-12", None), ("1990-09-05", None), ("1965-03-01", None), ("1992-08-12", 2027), ("1992-08-12", 2028)]
    assert [json.loads(r.inputs)["b"]["birth"] for r in rows if r.product == "pair"] == ["1990-09-05", "1991-11-20"]
    assert not any("Уточнить" in r.comment for r in rows)
    assert "Заказ: личный × 3, пара × 2, год 2027 × 1, год 2028 × 1." in rows[0].comment


def test_after_three_readings_any_next_one_costs_1190(client):
    three = order(persons=TWO + [{"birth": "1965-03-01", "sex": "f"}],
                  readings=[{"kind": "personal", "who": [i]} for i in range(3)],
                  snapshots={f"personal_{i}": SNAP for i in range(3)})
    token = client.post("/api/individual-orders/mock", json=three).json()["token"]
    terms = client.get("/api/individual-orders/terms", headers={"Authorization": f"Bearer {token}"}).json()
    assert terms["bought"] == 3 and terms["default_year"] == orders.default_year() and terms["prices"] == PRICES
    second = client.post("/api/individual-orders/mock", json=order(persons=TWO, readings=[{"kind": "pair", "who": [0, 1]}],
                                                                   snapshots={"pair_0_1": PAIR_SNAP}))
    assert second.status_code == 200, second.text
    assert second.json()["amount"] == 119_000


def test_the_order_is_checked_before_the_money_is_taken(client):
    pair = [{"kind": "pair", "who": [0, 1]}]
    bad = [
        order(readings=pair, snapshots={"pair_0_1": PAIR_SNAP}),           # one date for a couple
        order(persons=TWO, readings=[{"kind": "pair", "who": [0, 0]}], snapshots={"pair_0_0": PAIR_SNAP}),
        order(snapshots={}),                                                # no automatic reading built
        order(readings=[]),
        order(persons=TWO),                                                 # a person no reading is for
        order(readings=ONE * 2),                                            # the same reading twice
        order(readings=[{"kind": "personal", "who": [1]}]),
    ]
    for body in bad:
        assert client.post("/api/individual-orders/mock", json=body).status_code == 422, body


def test_readings_written_free_by_the_admin_do_not_count_towards_three(client, db):
    user = signup(client, "buyer@example.ru", "secret").json()
    for _ in range(3):
        db.add(IndividualReading(user_id=user["user"]["id"], product="personal", kind="personal",
                                 inputs="{}", automatic_reading="{}"))
    db.commit()
    response = client.post("/api/individual-orders/mock", json=order())
    assert response.status_code == 200, response.text
    assert response.json()["amount"] == 199_000


def test_the_chosen_year_goes_into_the_request(client, db):
    response = client.post("/api/individual-orders/mock", json=order(readings=[{"kind": "year", "who": [0], "year": 2031}]))
    assert response.status_code == 200, response.text
    assert db.scalar(select(IndividualReading.year)) == 2031


def test_a_childs_matrix_reaches_the_author_and_only_for_a_minor(client, db):
    kid = [{"birth": "2016-04-12", "sex": "f"}]
    response = client.post("/api/individual-orders/mock", json=order(persons=kid, readings=[{"kind": "personal", "who": [0], "child": True}]))
    assert response.status_code == 200, response.text
    row = db.scalars(select(IndividualReading)).one()
    assert json.loads(row.inputs) == {"birth": "2016-04-12", "sex": "f", "child": True}
    assert "Детская матрица" in row.comment
    assert json.loads(db.scalars(select(Reading)).one().inputs) == {"birth": "2016-04-12", "sex": "f"}
    for body in (order(readings=[{"kind": "personal", "who": [0], "child": True}]),
                 order(readings=[{"kind": "year", "who": [0], "year": 2031, "child": True}], persons=kid)):
        assert client.post("/api/individual-orders/mock", json=body).status_code == 422, body


def test_admin_counts_one_payment_for_an_individual_order(client, auth):
    # the order also writes free purchases for its automatic readings; they are not payments
    body = order(persons=TWO, readings=COUPLE, snapshots={"personal_0": SNAP, "personal_1": SNAP, "pair_0_1": PAIR_SNAP})
    assert client.post("/api/individual-orders/mock", json=body).status_code == 200
    from app.config import settings
    rows = client.get("/api/admin/users", headers=auth(settings.admins[0])).json()["items"]
    buyer = next(r for r in rows if r["email"] == "buyer@example.ru")
    assert (buyer["payments"], buyer["spent"]) == (1, 359_000)


def test_order_deadline_counts_from_the_moscow_day():
    import datetime as dt
    from app.individual_orders import order_day
    # 02:30 in Moscow on 10.11 is still 09.11 by the UTC clock of the container.
    assert order_day(dt.datetime(2026, 11, 9, 23, 30, tzinfo=dt.timezone.utc)) == dt.date(2026, 11, 10)
    assert order_day(dt.datetime(2026, 11, 9, 20, 59, tzinfo=dt.timezone.utc)) == dt.date(2026, 11, 9)



def _terms(client, headers) -> dict:
    return client.get("/api/individual-orders/terms", headers=headers).json()


def test_a_bought_date_is_discounted_for_its_signed_in_owner(client, db, paid):
    """The individual reading brings the automatic one of its dates as a gift: who already paid for
    it gets a discount of its price — only for those dates and only from their own session."""
    owner = paid("single", email="owner@example.ru", birth="1992-08-12", sex="f")
    terms = _terms(client, owner)
    assert terms["owned"] == {"personal": ["1992-08-12|f"], "pair": []}
    assert terms["table"]["discount"] == {"personal": 390, "pair": 390}

    mine = client.post("/api/individual-orders/mock", json=order(email="owner@example.ru"), headers=owner)
    assert mine.status_code == 200, mine.text
    assert mine.json()["amount"] == 160_000
    purchase = db.scalars(select(Purchase).where(Purchase.offer_id == "individual")).one()
    assert purchase.amount == 160_000 and purchase.body()["discount"] == 39_000

    other = order(email="owner@example.ru", persons=TWO[1:], snapshots={"personal_0": SNAP})
    assert client.post("/api/individual-orders/mock", json=other, headers=owner).json()["amount"] == 199_000
    # the same email from a browser without the owner's session pays the full price
    guest = order(email="owner@example.ru", question="ещё раз")
    assert client.post("/api/individual-orders/mock", json=guest).json()["amount"] == 199_000


def test_a_year_reading_is_discounted_when_its_personal_date_is_bought(client, paid):
    # the year reading brings the personal automatic reading of its date as a gift
    owner = paid("single", email="year@example.ru", birth="1992-08-12", sex="f")
    year = order(email="year@example.ru", readings=[{"kind": "year", "who": [0], "year": 2027}])
    assert client.post("/api/individual-orders/quote", json={"persons": year["persons"], "readings": year["readings"]},
                       headers=owner).json()["discount"] == 390
    self_year = {"persons": year["persons"], "readings": [{"kind": "personal", "who": [0]}, {"kind": "year", "who": [0], "year": 2027}]}
    # two readings of one bought date: one automatic reading takes its price off once
    assert {k: v for k, v in client.post("/api/individual-orders/quote", json=self_year, headers=owner).json().items()
            if k in ("discount", "total", "owned_count")} == {"discount": 390, "total": 2600, "owned_count": 1}
    assert client.post("/api/individual-orders/mock", json=year, headers=owner).json()["amount"] == 160_000
    other_sex = order(email="year@example.ru", question="другой пол", persons=[{"birth": "1992-08-12", "sex": "m"}],
                      readings=[{"kind": "year", "who": [0], "year": 2029}])
    assert client.post("/api/individual-orders/mock", json=other_sex, headers=owner).json()["amount"] == 199_000
    # two paid so far: the third and fourth readings still go by the ladder, with one discount for the one bought date
    both = order(email="year@example.ru", question="и год", readings=[{"kind": "personal", "who": [0]}, {"kind": "year", "who": [0], "year": 2028}])
    assert client.post("/api/individual-orders/mock", json=both, headers=owner).json()["amount"] == (2990 - 390) * 100


def test_a_bought_couple_is_discounted_on_its_pair_reading_only(client, paid):
    inputs = {"a": {"birth": TWO[0]["birth"]}, "b": {"birth": TWO[1]["birth"]}}
    bought = client.post("/api/payments/mock", json={"tariff": "pair", "email": "couple@example.ru", "inputs": inputs})
    owner = {"Authorization": f"Bearer {bought.json()['token']}"}
    assert _terms(client, owner)["owned"]["pair"] == ["1990-09-05|1992-08-12"]
    body = order(email="couple@example.ru", persons=TWO, readings=COUPLE,
                 snapshots={"personal_0": SNAP, "personal_1": SNAP, "pair_0_1": PAIR_SNAP})
    assert client.post("/api/individual-orders/mock", json=body, headers=owner).json()["amount"] == (3590 - 390) * 100


def test_a_subscription_and_an_admin_grant_get_no_discount(client, db, paid):
    subscriber = paid("month", email="sub@example.ru")
    assert _terms(client, subscriber)["owned"] == {"personal": [], "pair": []}
    assert client.post("/api/individual-orders/mock", json=order(email="sub@example.ru"),
                       headers=subscriber).json()["amount"] == 199_000

    from app.models import User
    user = db.scalars(select(User).where(User.email == "sub@example.ru")).one()
    reading = Reading(user_id=user.id, product="personal", inputs=json.dumps({"birth": "1980-01-01", "sex": "f"}),
                      subject_key="1980-01-01|f")
    db.add(reading)
    db.flush()
    db.add(Entitlement(user_id=user.id, purchase_id=None, reading_id=reading.id, products='["personal"]',
                       per_reading=True, note="промо"))
    db.commit()
    # the individual order above made its automatic reading a bought one; the granted date is not
    assert pricing.owned(db, user)["personal"] == ["1992-08-12|f"]


def test_the_discount_applies_at_the_price_after_three_too(client, paid):
    owner = paid("single", email="loyal@example.ru", birth="1992-08-12", sex="f")
    three = order(email="loyal@example.ru", persons=TWO[1:] + [{"birth": "1965-03-01", "sex": "f"}, {"birth": "1991-11-20", "sex": "m"}],
                  readings=[{"kind": "personal", "who": [i]} for i in range(3)],
                  snapshots={f"personal_{i}": SNAP for i in range(3)})
    assert client.post("/api/individual-orders/mock", json=three, headers=owner).status_code == 200
    terms = client.get("/api/individual-orders/terms", headers=owner).json()
    assert terms["table"]["after_three"] is True and terms["table"]["discount"] == {"personal": 390, "pair": 390}
    again = client.post("/api/individual-orders/mock", json=order(email="loyal@example.ru"), headers=owner)
    assert again.json()["amount"] == 80_000
