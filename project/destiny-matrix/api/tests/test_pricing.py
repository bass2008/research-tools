"""Цены: все правила в app/pricing.py, сайт и приложение показывают то, что он считает (docs/pricing.md)."""
from __future__ import annotations

import re
from pathlib import Path

from sqlalchemy import func, select

from app import offers, pricing
from app.models import Purchase

ROOT = Path(__file__).resolve().parents[2]
PRICES = {"first": 1990, "second": 2990, "third": 3590, "next": 1190, "after_three": 1190}
PER = {"personal": 390, "pair": 390}
SNAP = {"matrix": {"day": 4}, "sections": []}


def rub(n: int) -> str:
    return f"{n:,}".replace(",", " ")


def test_the_table_is_every_amount_the_person_is_charged(db):
    table = pricing.table(db, None)
    assert table["after_three"] is False and table["discount"] == PER
    assert len(table["rows"]) == pricing.MAX_ORDER == 30
    assert table["rows"][0] == {"n": 1, "regular": 1990, "after_three": 1190, "mine": 1990, "separately": 1990, "per_reading": 1990}
    assert [r["mine"] for r in table["rows"][:5]] == [1990, 2990, 3590, 4780, 5970]
    late = pricing.table_of(PRICES, PER, 3)
    assert late["after_three"] is True and late["discount"] == PER
    assert [r["mine"] for r in late["rows"][:3]] == [1190, 2380, 3570]


def test_the_form_quote_is_the_payment_price(client, paid):
    owner = paid("single", email="quote@example.ru", birth="1992-08-12", sex="f")
    body = {"persons": [{"birth": "1992-08-12", "sex": "f"}, {"sex": "f"}],
            "readings": [{"kind": "personal", "who": [0]}, {"kind": "personal", "who": [1]}]}
    guest = client.post("/api/individual-orders/quote", json=body).json()
    assert guest == {"count": 2, "full": 2990, "discount": 0, "total": 2990, "separately": 3980, "owned_count": 0}
    mine = client.post("/api/individual-orders/quote", json=body, headers=owner).json()
    assert mine["discount"] == 390 and mine["total"] == 2600 and mine["owned_count"] == 1
    order = {"email": "quote@example.ru", "persons": body["persons"][:1], "readings": body["readings"][:1],
             "question": "", "snapshots": {"personal_0": SNAP}}
    paid_amount = client.post("/api/individual-orders/mock", json=order, headers=owner).json()["amount"]
    single = client.post("/api/individual-orders/quote", json={"persons": order["persons"], "readings": order["readings"]},
                         headers=owner).json()
    assert paid_amount == 160_000 and single["total"] == 1600


def test_the_bank_gets_the_sum_on_the_button_or_nothing(client, db, paid):
    owner = paid("single", email="shown@example.ru", birth="1992-08-12", sex="f")
    order = {"email": "shown@example.ru", "persons": [{"birth": "1992-08-12", "sex": "f"}],
             "readings": [{"kind": "personal", "who": [0]}], "question": "", "snapshots": {"personal_0": SNAP}}
    # a guest saw 1 990 and signed in as the owner of the date: the server counts 1 600 and refuses
    stale = client.post("/api/individual-orders/mock", json={**order, "expected_total": 1990}, headers=owner)
    assert stale.status_code == 409 and stale.json()["code"] == "price_changed"
    assert db.scalar(select(func.count()).select_from(Purchase).where(Purchase.offer_id == "individual")) == 0
    fresh = client.post("/api/individual-orders/mock", json={**order, "expected_total": 1600}, headers=owner)
    assert fresh.status_code == 200 and fresh.json()["amount"] == 160_000


def test_one_bought_automatic_reading_takes_its_price_off_once():
    # the same cases as «цена формы сразу» in web/lib/individualPricing.test.ts: the form counts it at once
    me, other = {"birth": "1992-08-12", "sex": "f"}, {"birth": "1990-01-01", "sex": "m"}
    keys = {"personal": [pricing.products.PRODUCTS[pricing.AUTOMATIC["personal"]].subject_key(p) for p in (me, other)],
            "pair": [pricing.products.PRODUCTS[pricing.AUTOMATIC["pair"]].subject_key({"a": me, "b": other})]}
    self_year = [{"kind": "personal", "who": [0]}, {"kind": "year", "who": [0], "year": 2027}]
    assert pricing.discount(self_year, [me], keys, PER) == (390, 1)
    two_dates = [{"kind": "personal", "who": [0]}, {"kind": "personal", "who": [1]}]
    assert pricing.discount(two_dates, [me, other], keys, PER) == (780, 2)
    assert pricing.discount([*two_dates, {"kind": "pair", "who": [1, 0]}], [me, other], keys, PER) == (1170, 3)
    assert pricing.discount(self_year, [{"sex": "f"}], keys, PER) == (0, 0)


def test_one_google_play_product_per_amount(db):
    products = pricing.play_products(db)
    assert [p["sku"] for p in products[:3]] == ["single", "pair", "month"]
    assert [p["price"] for p in products[:3]] == [390, 390, 590]
    regular = {p["sku"] for p in products if p["sku"].startswith("individual_") and not p.get("newyear")}
    sale = {p["sku"] for p in products if p["sku"].startswith("individual_") and p.get("newyear")}
    assert len(regular) == 33 and len(sale) == 38 and not regular & sale
    assert {"individual_1990", "individual_1600", "individual_1190", "individual_800"} <= regular
    assert {"individual_1290", "individual_750", "individual_360"} <= sale
    assert len(products) == len({p["sku"] for p in products}) == 3 + 33 + 2 + 38


def test_the_google_play_euros_of_the_doc_are_the_module(db):
    """«Цены в Google Play» в docs/pricing.md — список товаров и евро из pricing.play_products(), без второй таблицы."""
    doc = (ROOT / "docs" / "pricing.md").read_text()
    section = doc[doc.index("## Цены в Google Play"):]
    section = section[:section.index("\n## ", 5)] if "\n## " in section[5:] else section
    listed = {sku: int(eur) for sku, eur in re.findall(r"`([a-z_0-9]+)`\s*\|?\s*€(\d+)", section)}
    products = pricing.play_products(db)
    assert listed == {p["sku"]: p["eur"] for p in products}
    month = next(p for p in products if p["sku"] == "month")
    assert month["sale_offer"] == {"id": "newyear", "price": 390} and f"первые 3 месяца €{pricing.euros(390)}" in section


def test_the_pricing_doc_lists_every_amount_the_module_counts():
    """Каждая строка «Все цены» в docs/pricing.md — сумма из модуля и её товар Google; поменяли правило — строки разошлись."""
    doc = (ROOT / "docs" / "pricing.md").read_text()
    section = doc[doc.index("## Все цены"):doc.index("## Условия")]
    listed = [tuple(re.findall(r"`([a-z_0-9]+)`", line)[:1] + [line.split("|")[3].strip()])
              for line in section.splitlines() if line.startswith("| `")]
    p, per = pricing.seed_prices()
    off = per["personal"]
    month = next(o["price"] // 100 for o in offers.SEED if o["id"] == offers.MONTH_ID)
    expected = [("single", f"{rub(per['personal'])} ₽"), ("pair", f"{rub(per['pair'])} ₽"), ("month", f"{rub(month)} ₽")]
    for n in range(1, pricing.APP_MAX_ORDER + 1):
        prices = [full - k * off for full in (pricing.ladder(n, p), n * p["after_three"]) for k in range(n + 1)]
        expected += [(f"individual_{amount}", f"{rub(amount)} ₽") for amount in prices]
    assert listed == expected
    assert {int(sku.split("_")[1]) for sku, _ in listed[3:]} == set(
        pricing.individual_amounts(p, per, pricing.APP_MAX_ORDER))
    assert f"| {rub(p['third'])} + (n − 3) × {rub(p['next'])} − k × {off} ₽ |" in section
    assert f"| n × {rub(p['after_three'])} − k × {off} ₽ |" in section
    assert f"добавит {len(pricing.individual_amounts(p, per, pricing.APP_MAX_ORDER))} товаров" in doc


def test_the_site_defaults_are_generated_from_the_module():
    current = (ROOT / "web" / "lib" / "pricingDefaults.ts").read_text()
    assert current == pricing.web_defaults(), "python -m app.pricing > ../web/lib/pricingDefaults.ts"
