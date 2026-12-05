from __future__ import annotations

import sys

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import access, newyear, offers, prices, products
from .models import IndividualReading, Reading, User

# Every rule of what a purchase costs lives here (docs/pricing.md). The amounts are data in the database:
# `offers` for the automatic readings, `prices` for the individual ladder. The site and the app show what
# this module returns and never count on their own, but for the order form's price at once (`localQuote`
# in web/lib/individualPricing.ts, the same cases in tests): the quote confirms it, the payment is checked here.

ROLES = {"individual_1": "first", "individual_2": "second", "individual_3": "third",
         "individual_next": "next", "individual_after_three": "after_three"}
KINDS = ("personal", "pair", "year")
MAX_PER_KIND = 10
MAX_ORDER = MAX_PER_KIND * len(KINDS)
AFTER_THREE = 3
# an individual reading brings the automatic one of its dates as a gift: owning it already takes its price off;
# the year reading brings the personal one of its date
AUTOMATIC = {"personal": products.PERSONAL, "pair": products.PAIR}
DISCOUNTED = {"personal": "personal", "year": "personal", "pair": "pair"}
APP_MAX_ORDER = 5
# Google Play: the New Year sale has products of its own for the automatic readings and an offer inside `month`
PLAY_SALE = {"single": "single_ny", "pair": "pair_ny"}
PLAY_SALE_OFFER = "newyear"
# docs/pricing.md «Цены в Google Play»: roubles of the site ÷ 78 (€5 = 390 ₽), a whole euro
RUB_PER_EUR = 78


def ladder_prices(db: Session, regular: bool = False, sale: bool = False) -> dict[str, int]:
    raw = prices.of_type(db, prices.INDIVIDUAL)
    if sale:
        raw = newyear.sale_ladder(db, raw)
    elif not regular:
        raw = newyear.ladder(db, raw)
    return {role: raw[key] // 100 for key, role in ROLES.items()}


def discount_per(db: Session) -> dict[str, int]:
    return {"personal": offers.get(db, offers.SINGLE_ID).price // 100, "pair": offers.get(db, offers.PAIR_ID).price // 100}


def ladder(n: int, p: dict[str, int]) -> int:
    if n <= 0:
        return 0
    if n == 1:
        return p["first"]
    if n == 2:
        return p["second"]
    return p["third"] + (n - 3) * p["next"]


def after_three(bought_count: int) -> bool:
    return bought_count >= AFTER_THREE


def order_sum(n: int, bought_count: int, p: dict[str, int]) -> int:
    return n * p["after_three"] if after_three(bought_count) else ladder(n, p)


def paid_by_status(db: Session, user_id: int | None) -> dict[str, int]:
    # the admin's free readings are not paid and do not count towards three
    if user_id is None:
        return {}
    rows = db.execute(select(IndividualReading.status, func.count())
                      .where(IndividualReading.user_id == user_id, IndividualReading.purchase_id.is_not(None))
                      .group_by(IndividualReading.status)).all()
    return {status: int(n) for status, n in rows}


def bought(db: Session, user_id: int | None) -> int:
    return sum(paid_by_status(db, user_id).values())


def owned(db: Session, user: User | None) -> dict[str, list[str]]:
    # bought forever only: a subscription expires and an admin's grant was not paid for
    keys: dict[str, set[str]] = {kind: set() for kind in AUTOMATIC}
    ids = [r.reading_id for r in access.active_rights(db, user)
           if r.purchase_id is not None and r.per_reading and r.expires_at is None and r.reading_id is not None]
    for row in db.scalars(select(Reading).where(Reading.id.in_(ids))).all() if ids else []:
        for kind, product in AUTOMATIC.items():
            if row.product == product:
                keys[kind].add(row.subject_key)
    return {kind: sorted(v) for kind, v in keys.items()}


def discount(readings: list[dict], persons: list[dict], keys: dict[str, list[str]], per: dict[str, int]) -> tuple[int, int]:
    # the amount and how many bought automatic readings it is for: each takes its price off once,
    # so a date and its year («Я и мой год») share one discount
    used: set[tuple[str, str]] = set()
    for r in readings:
        if r["kind"] not in DISCOUNTED:
            continue
        who = [persons[i] for i in r["who"]]
        if len(who) != (2 if r["kind"] == "pair" else 1) or not all(w.get("birth") for w in who):
            continue
        base = DISCOUNTED[r["kind"]]
        inputs = {"a": who[0], "b": who[1]} if base == "pair" else who[0]
        key = products.PRODUCTS[AUTOMATIC[base]].subject_key(inputs)
        if key in keys[base]:
            used.add((base, key))
    return sum(per[base] for base, _ in used), len(used)


def row(n: int, p: dict[str, int], bought_count: int) -> dict:
    mine = order_sum(n, bought_count, p)
    return {"n": n, "regular": ladder(n, p), "after_three": n * p["after_three"], "mine": mine,
            "separately": n * p["first"], "per_reading": round(mine / n)}


def table_of(p: dict[str, int], per: dict[str, int], bought_count: int) -> dict:
    return {"after_three": after_three(bought_count), "rows": [row(n, p, bought_count) for n in range(1, MAX_ORDER + 1)],
            "discount": dict(per)}


def table(db: Session, user: User | None, regular: bool = False) -> dict:
    return table_of(ladder_prices(db, regular), discount_per(db), bought(db, user.id if user else None))


# the buyer sets the price after three; only the signed-in owner gets the discount
def quote(db: Session, order: dict, buyer: User | None, owner: User | None) -> dict:
    p, count = ladder_prices(db), bought(db, buyer.id if buyer else None)
    n = len(order["readings"])
    full = order_sum(n, count, p)
    off, owned_count = discount(order["readings"], order["persons"], owned(db, owner), discount_per(db))
    return {"count": n, "full": full, "discount": off, "total": full - off, "separately": n * p["first"], "owned_count": owned_count}


def individual_amounts(p: dict[str, int], per: dict[str, int], max_order: int) -> list[int]:
    amounts: set[int] = set()
    for n in range(1, max_order + 1):
        for full in (ladder(n, p), n * p["after_three"]):
            for kp in range(n + 1):
                for kq in range(n - kp + 1):
                    amounts.add(full - kp * per["personal"] - kq * per["pair"])
    return sorted(amounts)


def euros(rub: int) -> int:
    return round(rub / RUB_PER_EUR)


def play_products(db: Session) -> list[dict]:
    # one Google Play product per amount the app can charge, regular and New Year ones alike; equal amounts share
    # a product. Which of them is sold now the server decides (store_billing.selling_sku)
    per = discount_per(db)
    single, pair, month = (offers.get(db, oid) for oid in (offers.SINGLE_ID, offers.PAIR_ID, offers.MONTH_ID))
    rows = [{"sku": "single", "price": single.price // 100}, {"sku": "pair", "price": pair.price // 100},
            {"sku": "month", "price": month.price // 100,
             "sale_offer": {"id": PLAY_SALE_OFFER, "price": newyear.sale_price(db, month) // 100}}]
    regular = individual_amounts(ladder_prices(db, regular=True), per, APP_MAX_ORDER)
    rows += [{"sku": f"individual_{amount}", "price": amount} for amount in regular]
    rows += [{"sku": PLAY_SALE[offer.id], "price": newyear.sale_price(db, offer) // 100, "newyear": True} for offer in (single, pair)]
    rows += [{"sku": f"individual_{amount}", "price": amount, "newyear": True}
             for amount in individual_amounts(ladder_prices(db, sale=True), per, APP_MAX_ORDER) if amount not in regular]
    return [{**row, "eur": euros(row["price"])} for row in rows]


def seed_prices() -> tuple[dict[str, int], dict[str, int]]:
    ladder_seed = {ROLES[pid]: value // 100 for pid, kind, value in prices.SEED if kind == prices.INDIVIDUAL}
    by_id = {row["id"]: row["price"] // 100 for row in offers.SEED}
    return ladder_seed, {"personal": by_id[offers.SINGLE_ID], "pair": by_id[offers.PAIR_ID]}


# web/lib/pricingDefaults.ts — what the site shows before the server answers:
# `python -m app.pricing > ../web/lib/pricingDefaults.ts` after changing a rule or a seed price
def web_defaults() -> str:
    import json
    p, per = seed_prices()
    return ("// Generated by `python -m app.pricing` from api/app/pricing.py; do not edit by hand.\n"
            "import type { PriceTable, Prices } from \"./individualPricing\";\n\n"
            f"export const DEFAULT_PRICES: Prices = {json.dumps(p)};\n"
            f"export const DEFAULT_TABLE: PriceTable = {json.dumps(table_of(p, per, 0))};\n")


if __name__ == "__main__":
    sys.stdout.write(web_defaults())
