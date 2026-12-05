# Индивидуальный разбор в сборке Google вне России: заказ сайта, оплата Google Play, дальше — как после банка
# (tools/mobile/task-08.md, docs/mobile-google.md «Товары»).
import datetime as dt

import pytest
from sqlalchemy import func, select

from app import newyear, store_billing
from app.config import settings
from app.models import Entitlement, IndividualReading, Notification, Payment, Price, Purchase
from app.payments import google_play as google

SNAP = {"matrix": {"day": 4}, "sections": []}
ME = {"birth": "1992-08-12", "sex": "f"}


@pytest.fixture(autouse=True)
def mock_store(monkeypatch):
    monkeypatch.setattr(settings, "google_play_mock", True)
    monkeypatch.setattr(settings, "google_play_enabled", False)


def order(**over) -> dict:
    return {"email": "buyer@example.ru", "persons": [ME], "readings": [{"kind": "personal", "who": [0]}],
            "question": "", "snapshots": {"personal_0": SNAP}, **over}


def start(client, headers, **over) -> dict:
    response = client.post("/api/individual-orders/store", headers=headers, json=order(**over))
    assert response.status_code == 200, response.text
    return response.json()


def requests(db) -> int:
    return db.scalar(select(func.count(IndividualReading.id)))


def test_terms_offer_google_play_only_in_the_google_build(client, auth, monkeypatch):
    headers = auth("buyer@example.ru")
    site = client.get("/api/individual-orders/terms", headers=headers).json()
    assert "store" not in site
    app = client.get("/api/individual-orders/terms?store=google_play", headers=headers).json()
    assert app["payable"] is True and app["store"] == "google_play" and app["max_order"] == 5
    monkeypatch.setattr(settings, "google_play_mock", False)
    # no Google Play on this server: the Google build outside Russia cannot pay, the bank is not offered
    assert client.get("/api/individual-orders/terms?store=google_play", headers=headers).json()["payable"] is False


def test_the_order_is_paid_through_google_as_through_the_bank(client, auth, db):
    headers = auth("buyer@example.ru")
    checkout = start(client, headers, expected_total=1990)
    assert checkout["product_id"] == "individual_1990" and checkout["amount"] == 1990 and checkout["offer"] is None
    # a second tap on «Оплатить» for the same order returns to the same checkout
    assert start(client, headers)["order_id"] == checkout["order_id"]
    receipt = client.post("/api/mobile/billing/mock", headers=headers, json={"order_id": checkout["order_id"], "state": "purchased"}).json()
    assert receipt["access"] and receipt["finalized"] and receipt["reading_id"] is None
    purchase = db.scalar(select(Purchase).where(Purchase.offer_id == "individual"))
    assert purchase.paid_at is not None and purchase.body()["price"] == 199_000 and purchase.body()["store_product"] == "individual_1990"
    # the order's request and the gift of its date, as after T-Bank; no access right of its own
    assert requests(db) == 1 and db.scalar(select(IndividualReading.purchase_id)) == purchase.id
    assert db.scalar(select(func.count(Entitlement.id)).where(Entitlement.purchase_id == purchase.id)) == 0
    assert db.scalar(select(func.count(Notification.id)).where(Notification.type == "individual_order_accepted")) == 1
    assert db.scalar(select(Payment.provider).where(Payment.purchase_id == purchase.id)) == "google_play"
    # Google repeats the delivery: nothing is written twice
    for _ in range(2):
        again = client.post("/api/mobile/billing/verify", headers=headers,
                            json={"product_id": "individual_1990", "purchase_token": receipt["purchase_token"]})
        assert again.status_code == 200 and again.json()["access"]
    assert requests(db) == 1
    assert db.scalar(select(func.count(Notification.id)).where(Notification.type == "individual_order_accepted")) == 1
    # the app's payment screen reads it as it reads a bank payment
    sync = client.post("/api/payments/sync", headers=headers, json={"order_id": checkout["order_id"]}).json()
    assert sync["state"] == "paid" and sync["individual"] is True
    # it counts towards the price after three
    assert client.get("/api/individual-orders/terms", headers=headers).json()["bought"] == 1


def test_the_sum_and_the_product_come_from_the_server(client, auth, paid):
    owner = paid("single", email="owner@example.ru", birth=ME["birth"], sex="f")
    # the bought automatic reading of the date takes its price off, as on the site
    assert start(client, owner, email="owner@example.ru", expected_total=1600)["product_id"] == "individual_1600"
    late = client.post("/api/individual-orders/store", headers=owner, json=order(email="owner@example.ru", expected_total=1990))
    assert late.status_code == 409 and late.json()["code"] == "price_changed"
    six = order(email="owner@example.ru", persons=[{"birth": f"19{70 + i}-01-0{i + 1}", "sex": "f"} for i in range(6)],
                readings=[{"kind": "personal", "who": [i]} for i in range(6)], snapshots={f"personal_{i}": SNAP for i in range(6)})
    assert client.post("/api/individual-orders/store", headers=owner, json=six).status_code == 422
    assert client.post("/api/individual-orders/store", json=order()).status_code == 401


def test_the_new_year_sale_sells_its_own_products(client, auth, db, monkeypatch):
    headers = auth("buyer@example.ru")
    for flag in (newyear.SALE, newyear.DESIGN):
        db.merge(Price(id=flag, type=newyear.FLAG, value=1))
    db.commit()
    monkeypatch.setattr(newyear, "_now", lambda: dt.datetime(2026, 12, 20, tzinfo=newyear.MSK))
    assert start(client, headers, expected_total=1290)["product_id"] == "individual_1290"
    status = client.get("/api/mobile/billing/status", headers=headers).json()["products"]
    assert {p["product_id"]: (p["sku"], p.get("offer")) for p in status} == {
        "single": ("single_ny", None), "pair": ("pair_ny", None), "month": ("month", "newyear")}
    single = client.post("/api/mobile/billing/orders", headers=headers, json={"product_id": "single", "inputs": ME}).json()
    month = client.post("/api/mobile/billing/orders", headers=headers, json={"product_id": "month"}).json()
    assert (single["product_id"], month["product_id"], month["offer"]) == ("single_ny", "month", "newyear")
    receipt = client.post("/api/mobile/billing/mock", headers=headers, json={"order_id": single["order_id"], "state": "purchased"}).json()
    assert receipt["access"] and receipt["product_id"] == "single_ny"
    # the sale over: the regular products again
    monkeypatch.setattr(newyear, "_now", lambda: dt.datetime(2027, 1, 1, tzinfo=newyear.MSK))
    assert client.post("/api/mobile/billing/orders", headers=headers, json={"product_id": "pair", "inputs": {
        "a": {"birth": "1990-01-01"}, "b": {"birth": "1991-01-01"}}}).json()["product_id"] == "pair"


def test_the_app_closed_before_the_grant_gets_it_on_restore(client, auth, db, monkeypatch):
    headers = auth("buyer@example.ru")
    monkeypatch.setattr(settings, "google_play_mock", False)
    monkeypatch.setattr(settings, "google_play_enabled", True)
    monkeypatch.setattr(settings, "google_play_credentials", "not-opened-in-test.json")
    checkout = start(client, headers)
    # Google charged, the app closed before telling the server: nothing is written yet
    state = google.State("purchased", checkout["obfuscated_account_id"], checkout["obfuscated_profile_id"], order_id="GPA.3301")
    monkeypatch.setattr(google, "verify", lambda sku, token: state)
    asked = []
    monkeypatch.setattr(google, "paid", lambda order_id: asked.append(order_id) or (2899, "USD", 240))
    consumed = []
    monkeypatch.setattr(google, "finalize", lambda sku, token: consumed.append((sku, token, requests(db))))
    assert requests(db) == 0
    # the next launch hands the unconsumed purchase over
    restored = client.post("/api/mobile/billing/restore", headers=headers, json={"purchases": [
        {"product_id": "individual_1990", "purchase_token": "google-token"}]}).json()
    assert restored["failed"] == 0 and restored["items"][0]["access"]
    # consumed only after the requests were written: a crash in between leaves Google to deliver it again
    assert consumed == [("individual_1990", "google-token", 1)]
    # the purchase check has no amount: Google's order of it does, asked once; the admin's letter shows it with the tax
    purchase = db.scalar(select(Purchase).where(Purchase.offer_id == "individual"))
    assert (purchase.amount, purchase.currency, asked) == (2899, "USD", ["GPA.3301"])
    from app import notifications
    letter = db.scalar(select(Notification).where(Notification.type == notifications.ADMIN_TYPE))
    assert "28.99 USD (налог 2.40) · цена заказа 1990 ₽" in notifications.render(letter, "ru")["text"]
    client.post("/api/mobile/billing/verify", headers=headers, json={"product_id": "individual_1990", "purchase_token": "google-token"})
    assert asked == ["GPA.3301"]
    refund = google.State("refunded", checkout["obfuscated_account_id"], checkout["obfuscated_profile_id"], finalized=True)
    monkeypatch.setattr(google, "verify", lambda sku, token: refund)
    gone = client.post("/api/mobile/billing/verify", headers=headers, json={"product_id": "individual_1990", "purchase_token": "google-token"}).json()
    assert gone["state"] == "refunded" and not gone["access"]
    assert db.scalar(select(Purchase.refunded_at).where(Purchase.offer_id == "individual")) is not None
    # the written requests stay: what to do with them the admin decides, as after a bank refund
    assert requests(db) == 1
    assert store_billing.base("individual_1990") == "individual" and store_billing.base("individual_0199") is None


def test_googles_order_says_what_the_buyer_paid(monkeypatch):
    asked = []
    order = {"total": {"currencyCode": "USD", "units": "28", "nanos": 990000000}, "tax": {"currencyCode": "USD", "units": "2", "nanos": 400000000}}
    monkeypatch.setattr(google, "request", lambda method, path, body=None: asked.append((method, path)) or order)
    assert google.paid("GPA.3301-4") == (2899, "USD", 240) and asked == [("GET", "orders/GPA.3301-4")]
    monkeypatch.setattr(google, "request", lambda method, path, body=None: {})
    assert google.paid("GPA.1") is None
