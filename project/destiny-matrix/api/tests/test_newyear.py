"""New Year 2026–27: two flags in the price table, the sale on the site only and until the year turns."""
from __future__ import annotations

import datetime as dt

from sqlalchemy import select

from app import newyear, pricing
from app.models import Price, Purchase
from test_individual_orders import ONE, SNAP, TWO, order

MOBILE = {"X-Arcana-Client": "mobile"}


def switch(db, design: int | None = None, sale: int | None = None) -> None:
    for pid, value in ((newyear.DESIGN, design), (newyear.SALE, sale)):
        if value is not None:
            db.merge(Price(id=pid, type=newyear.FLAG, value=value))
    db.commit()


def prices_of(client, headers=None, product="personal") -> dict:
    return {i["id"]: (i["price"], i.get("regular_price")) for i in client.get(f"/api/tariffs?product={product}", headers=headers or {}).json()["items"]}


def test_both_flags_are_off_until_the_owner_switches_them_on(client):
    assert client.get("/api/newyear").json() == {"design": False, "sale": False, "sale_last_day": "2026-12-31"}
    assert prices_of(client) == {"single": (39_000, None), "month": (59_000, None)}


def test_the_sale_shows_the_new_price_next_to_the_old_one(client, db):
    switch(db, design=1, sale=1)
    assert client.get("/api/newyear").json()["sale"] is True
    assert prices_of(client) == {"single": (25_000, 39_000), "month": (39_000, 59_000)}
    assert prices_of(client, product="pair") == {"pair": (25_000, 39_000), "month": (39_000, 59_000)}


def test_the_sale_goes_first_and_the_design_stays(client, db):
    switch(db, design=1, sale=1)
    switch(db, sale=0)
    assert client.get("/api/newyear").json() == {"design": True, "sale": False, "sale_last_day": "2026-12-31"}
    assert prices_of(client) == {"single": (39_000, None), "month": (59_000, None)}


def test_the_mobile_app_gets_the_sale_and_the_look_from_the_same_flags(client, db):
    switch(db, design=1, sale=1)
    assert prices_of(client, MOBILE) == {"single": (25_000, 39_000), "month": (39_000, 59_000)}
    assert client.get("/api/newyear", headers=MOBILE).json() == {"design": True, "sale": True, "sale_last_day": "2026-12-31"}
    assert client.get("/api/individual-orders/terms", headers=MOBILE).json()["prices"]["first"] == 1290
    switch(db, sale=0)
    assert prices_of(client, MOBILE) == {"single": (39_000, None), "month": (59_000, None)}
    assert client.get("/api/newyear", headers=MOBILE).json()["design"] is True


def test_the_app_pays_the_sale_price_through_the_site(client, db):
    switch(db, sale=1)
    paid = client.post("/api/payments/mock", headers=MOBILE, json={"tariff": "single", "email": "app@example.ru", "birth": "1990-01-02", "sex": "f"})
    assert paid.status_code == 200, paid.text
    assert db.scalars(select(Purchase).where(Purchase.offer_id == "single")).one().amount == 25_000


def test_the_sale_ends_by_itself_when_the_year_turns(client, db, monkeypatch):
    switch(db, sale=1)
    monkeypatch.setattr(newyear, "_now", lambda: dt.datetime(2026, 12, 31, 23, 59, tzinfo=newyear.MSK))
    assert prices_of(client)["single"] == (25_000, 39_000)
    monkeypatch.setattr(newyear, "_now", lambda: dt.datetime(2027, 1, 1, 0, 0, tzinfo=newyear.MSK))
    assert prices_of(client)["single"] == (39_000, None)


def test_a_sale_price_above_the_regular_one_is_ignored(client, db):
    switch(db, sale=1)
    db.merge(Price(id="newyear_single", type=newyear.PRICE, value=45_000))
    db.commit()
    assert prices_of(client)["single"] == (39_000, None)


def test_the_buyer_pays_the_sale_price(client, db):
    switch(db, sale=1)
    paid = client.post("/api/payments/mock", json={"tariff": "single", "email": "ny@example.ru", "birth": "1990-01-02", "sex": "f"})
    assert paid.status_code == 200, paid.text
    purchase = db.scalars(select(Purchase).where(Purchase.offer_id == "single")).one()
    assert purchase.amount == 25_000
    assert purchase.body()["price"] == 25_000 and purchase.body()["regular_price"] == 39_000


def test_individual_prices_take_the_sale_and_keep_the_regular_ones_for_the_form(client, db):
    switch(db, sale=1)
    terms = client.get("/api/individual-orders/terms").json()
    assert terms["prices"] == {"first": 1290, "second": 1890, "third": 2290, "next": 790, "after_three": 750}
    # a regular client pays less than a newcomer for any order size
    rows = terms["table"]["rows"][:5]
    assert [row["after_three"] for row in rows] == [750, 1500, 2250, 3000, 3750]
    assert [row["regular"] for row in rows] == [1290, 1890, 2290, 3080, 3870]
    assert terms["sale"]["prices"]["first"] == 1990 and terms["sale"]["table"]["rows"][1]["mine"] == 2990
    assert terms["table"]["rows"][1]["mine"] == 1890
    started = client.post("/api/individual-orders/mock", json=order(persons=TWO[:1], readings=ONE, snapshots={"personal_0": SNAP}))
    assert started.status_code == 200, started.text
    assert started.json()["amount"] == 129_000


def test_the_discount_for_a_bought_reading_stays_its_regular_price(client, db):
    switch(db, sale=1)
    assert pricing.discount_per(db) == {"personal": 390, "pair": 390}


def test_store_products_of_the_app_keep_the_regular_prices(db):
    switch(db, sale=1)
    skus = {p["sku"]: p["price"] for p in pricing.play_products(db)}
    assert skus["single"] == 390 and skus["month"] == 590 and skus["individual_1990"] == 1990


def test_a_price_changed_since_the_button_charges_nothing(client, db):
    switch(db, sale=1)
    body = {"tariff": "single", "email": "late@example.ru", "birth": "1990-01-02", "sex": "f", "expected_amount": 25_000}
    switch(db, sale=0)
    late = client.post("/api/payments/mock", json=body)
    assert late.status_code == 409 and late.json()["code"] == "price_changed", late.text
    assert db.scalars(select(Purchase)).first() is None
    assert client.post("/api/payments/mock", json={**body, "expected_amount": 39_000}).status_code == 200
