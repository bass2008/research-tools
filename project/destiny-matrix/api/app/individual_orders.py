"""Paid orders of individual readings (docs/individual-reading.md).

The browser sends what is in the order; the price is counted by `pricing.py`. A paid
order turns into individual reading requests — the same rows the admin form creates — plus the
automatic readings of the same dates: they are part of the order (automatic + individual), so they
open as bought, not as granted.
"""
from __future__ import annotations

import datetime as dt
import json
from collections import Counter
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import access, newyear, notifications, offers, payments, pricing, products, readings
from .db import begin_write
from .http_errors import error
from .models import IndividualReading, Purchase, User, utcnow

OFFER_ID = "individual"
MOSCOW = ZoneInfo("Europe/Moscow")
TYPICAL_DAYS = 1
MAX_DAYS = 3


def default_year(today: dt.date | None = None) -> int:
    """In the first half of the year — this year, from July on — the next one."""
    today = today or dt.date.today()
    return today.year if today.month <= 6 else today.year + 1


KINDS, MAX_PER_KIND = pricing.KINDS, pricing.MAX_PER_KIND
ADULT_AGE = 18


def terms(db: Session, user: User | None, store: str | None = None) -> dict:
    # payable: this site has a way to take the money; `table` is every amount this person is charged. In the app's
    # Google build outside Russia the only way is Google Play, in the App Store build the App Store (3.1.1), for orders
    # up to pricing.APP_MAX_ORDER readings
    from . import store_billing
    stores = {"google_play": "google", "app_store": "apple"}
    payable = store_billing.provider(stores[store]) is not None if store in stores else bool(payments.available())
    body = {"bought": pricing.bought(db, user.id if user else None), "default_year": default_year(),
            "prices": pricing.ladder_prices(db), "typical_days": TYPICAL_DAYS, "max_days": MAX_DAYS,
            "payable": payable, "table": pricing.table(db, user), "owned": pricing.owned(db, user),
            **({"store": store, "max_order": pricing.APP_MAX_ORDER} if store else {})}
    if newyear.sale(db):
        # the form crosses out what the order would cost without the New Year sale
        body["sale"] = {"last_day": newyear.SALE_LAST_DAY, "prices": pricing.ladder_prices(db, regular=True),
                        "table": pricing.table(db, user, regular=True)}
    return body


class Person(BaseModel):
    birth: dt.date
    sex: Literal["f", "m"] = "f"


class ReadingIn(BaseModel):
    kind: Literal["personal", "pair", "year"]
    # indexes in `persons`: one person, two for a couple
    who: list[int] = Field(min_length=1, max_length=2)
    year: int | None = Field(default=None, ge=1900, le=2200)
    relation: str = Field(default="", max_length=200)
    # "child's matrix": the author writes the child skeleton for the parent (individual-reading-prompt.md)
    child: bool = False


class QuotePerson(BaseModel):
    birth: dt.date | None = None
    sex: Literal["f", "m"] = "f"


class QuoteIn(BaseModel):
    # the order form while it is being filled: dates may still be missing
    persons: list[QuotePerson] = Field(default_factory=list, max_length=2 * MAX_PER_KIND * len(KINDS))
    readings: list[ReadingIn] = Field(default_factory=list, max_length=MAX_PER_KIND * len(KINDS))


def shape_of(payload: QuoteIn) -> dict:
    persons = [{"birth": p.birth.isoformat() if p.birth else None, "sex": p.sex} for p in payload.persons]
    return {"persons": persons, "readings": [{"kind": r.kind, "who": list(r.who)} for r in payload.readings
                                             if all(0 <= i < len(persons) for i in r.who)]}


class OrderIn(BaseModel):
    provider: str | None = Field(default=None, pattern=r"^[a-z][a-z0-9_-]{0,31}$")
    email: EmailStr
    persons: list[Person] = Field(default_factory=list, max_length=2 * MAX_PER_KIND * len(KINDS))
    readings: list[ReadingIn] = Field(default_factory=list, max_length=MAX_PER_KIND * len(KINDS))
    question: str = Field(default="", max_length=5000)
    # automatic readings of the order's dates, built by the site: `personal_<i>`, `pair_<i>_<j>`
    snapshots: dict = Field(default_factory=dict)
    app: bool = False
    # the sum on the pay button, in roubles: the bank gets it or nothing
    expected_total: int | None = Field(default=None, ge=0)

    @field_validator("email")
    @classmethod
    def _normalize(cls, v: str) -> str:
        return v.strip().lower()


def _refuse(ru: str, en: str):
    raise error(422, ru, en)


def age(birth: str, today: dt.date | None = None) -> int:
    born, today = dt.date.fromisoformat(birth), today or dt.date.today()
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def snapshot_key(kind: str, who: list[int]) -> str:
    return f"pair_{who[0]}_{who[1]}" if kind == "pair" else f"personal_{who[0]}"


def order_of(payload: OrderIn) -> dict:
    """What the paid order will create, checked before the money is taken: every reading has its
    own people, nothing is left to sort out after the payment."""
    if not payload.readings:
        _refuse("Добавьте хотя бы один разбор.", "Add at least one reading.")
    cart = {k: sum(r.kind == k for r in payload.readings) for k in KINDS}
    if max(cart.values()) > MAX_PER_KIND:
        _refuse("Слишком много разборов в одном заказе.", "Too many readings in one order.")
    persons = [{"birth": p.birth.isoformat(), "sex": p.sex} for p in payload.persons]
    for p in persons:
        try:
            products.PRODUCTS[products.PERSONAL].normalize(p)
        except ValueError:
            _refuse("Проверьте даты рождения.", "Check the birth dates.")
    rows = []
    for r in payload.readings:
        n = 2 if r.kind == "pair" else 1
        if len(r.who) != n or len(set(r.who)) != n or not all(0 <= i < len(persons) for i in r.who):
            _refuse("Проверьте, для кого каждый разбор.", "Check who each reading is for.")
        if r.child and (r.kind != "personal" or age(persons[r.who[0]]["birth"]) >= ADULT_AGE):
            _refuse("Детская матрица — личный разбор по дате моложе 18 лет.",
                    "A child's matrix is a personal reading for a date under 18.")
        rows.append({"kind": r.kind, "who": list(r.who),
                     "year": (r.year or default_year()) if r.kind == "year" else None,
                     "relation": r.relation.strip() if r.kind == "pair" else "",
                     **({"child": True} if r.child else {})})
    if {i for r in rows for i in r["who"]} != set(range(len(persons))):
        _refuse("Проверьте, для кого каждый разбор.", "Check who each reading is for.")
    same = {(r["kind"], tuple(sorted(r["who"])), r["year"]) for r in rows}
    if len(same) < len(rows):
        _refuse("В заказе два одинаковых разбора.", "The order has the same reading twice.")
    need = {snapshot_key(r["kind"], r["who"]) for r in rows}
    missing = need - {k for k, v in payload.snapshots.items() if isinstance(v, dict)}
    if missing:
        _refuse("Не удалось подготовить расчёт по датам.", "Could not prepare the reading for these dates.")
    return {"cart": cart, "persons": persons, "readings": rows, "question": payload.question.strip(),
            "snapshots": {k: payload.snapshots[k] for k in sorted(need)}}


def fingerprint(order: dict) -> str:
    """The same order a second time: two tabs or a second click must not become two orders."""
    return json.dumps({k: order[k] for k in ("cart", "persons", "readings", "question")},
                      sort_keys=True, ensure_ascii=False)


def title(cart: dict, locale: str) -> str:
    """Name of the order on the bank page and in the receipt."""
    n = sum(cart.values())
    if locale == "en":
        return "Individual reading" if n == 1 else f"Individual readings × {n}"
    return "Индивидуальный разбор" if n == 1 else f"Индивидуальные разборы × {n}"


def _parts(order: dict, en: bool) -> str:
    def name(kind: str, year: int | None) -> str:
        if kind == "year":
            return f"year {year}" if en else f"год {year}"
        return {"personal": "personal", "pair": "couple"}[kind] if en else {"personal": "личный", "pair": "пара"}[kind]
    counts = Counter((r["kind"], r["year"]) for r in order["readings"])
    keys = sorted(counts, key=lambda k: (KINDS.index(k[0]), k[1] or 0))
    return ", ".join(f"{name(*k)} × {counts[k]}" for k in keys)


def _plan(order: dict) -> list[dict]:
    """One request per reading, each with its own people and the automatic reading of their dates."""
    persons, snaps = order["persons"], order["snapshots"]
    summary = f"Заказ: {_parts(order, False)}." + (f"\nВопрос: {order['question']}" if order["question"] else "")
    rows: list[dict] = []
    for r in order["readings"]:
        who = r["who"]
        if r["kind"] == "pair":
            a, b = (persons[i] for i in who)
            product, inputs = "pair", {"a": {"birth": a["birth"]}, "b": {"birth": b["birth"]}}
        else:
            product, inputs = "personal", persons[who[0]]
        relation = f"\nКто друг другу: {r['relation']}." if r["relation"] else ""
        child = "\nДетская матрица: отчёт для родителя." if r.get("child") else ""
        rows.append({"product": product, "kind": product, "year": r["year"], "inputs": inputs, "child": bool(r.get("child")),
                     "snapshot": snaps[snapshot_key(r["kind"], who)], "comment": summary + relation + child})
    return rows


def order_day(now: dt.datetime | None = None) -> dt.date:
    # Deadlines count working days in Moscow, as the order form does; the container clock is UTC.
    return (now or dt.datetime.now(dt.timezone.utc)).astimezone(MOSCOW).date()


def _workdays(start: dt.date, days: int) -> dt.date:
    d, left = start, days
    while left > 0:
        d += dt.timedelta(days=1)
        if d.weekday() < 5:
            left -= 1
    return d


def _open_automatic(db: Session, purchase: Purchase, product: str, raw: dict) -> list[int]:
    """The automatic reading of the order's dates opens as bought: a part of the paid order, under
    its own zero-priced line so that every reading keeps one right per order."""
    user = db.get(User, purchase.user_id)
    spec = products.PRODUCTS[product]
    row = readings.create(db, user, spec, raw, limited=False)
    row.saved_via = row.saved_via or "purchase"
    row.removed_at = None
    body = {"products": [product], "per_reading": True}
    if access.covering(access.active_rights(db, user), body, row, forever=True):
        return []
    offer = offers.get(db, offers.PAIR_ID if product == products.PAIR else offers.SINGLE_ID)
    main = purchase.body()
    line = Purchase(user_id=user.id, offer_id=offer.id, reading_id=row.id, amount=0, currency=offer.currency,
                    channel=offer.channel, paid_at=purchase.paid_at or utcnow(),
                    offer_body=json.dumps({**offer.body(), "display_name": offer.public_body()["name"],
                                           "part_of": purchase.id, "locale": main.get("locale", "ru"),
                                           "site_origin": main.get("site_origin"),
                                           "connection_id": main.get("connection_id")}, ensure_ascii=False))
    db.add(line)
    db.flush()
    right = access.grant(db, user, line.body(), purchase=line, reading_id=row.id, now=line.paid_at)
    return notifications.grant_event(db, user, right, row, paid=False,
                                     extra={"source": "purchase", "offer_name": main.get("display_name", "")})


def fulfil(db: Session, purchase_id: int) -> int:
    """Create the paid order's requests once: the bank repeats its notifications."""
    begin_write(db)
    purchase = db.get(Purchase, purchase_id)
    body = purchase.body() if purchase else {}
    if purchase is None or body.get("kind") != OFFER_ID or purchase.paid_at is None:
        db.commit()
        return 0
    done = db.scalar(select(func.count()).select_from(IndividualReading)
                     .where(IndividualReading.purchase_id == purchase.id)) or 0
    if done:
        db.commit()
        return 0
    order = body["order"]
    rows = _plan(order)
    locale = body.get("locale", "ru")
    for r in rows:
        inputs = products.PRODUCTS[r["product"]].normalize(r["inputs"]) | ({"child": True} if r["child"] else {})
        db.add(IndividualReading(user_id=purchase.user_id, product=r["product"], kind=r["kind"], year=r["year"],
                                 inputs=json.dumps(inputs), locale=locale, comment=r["comment"],
                                 automatic_reading=json.dumps(r["snapshot"], ensure_ascii=False),
                                 purchase_id=purchase.id))
    # the automatic readings are announced in the account; the email is one — "order accepted"
    automatic = {(r["product"], json.dumps(products.PRODUCTS[r["product"]].normalize(r["inputs"]), sort_keys=True))
                 for r in rows}
    for product, raw in sorted(automatic):
        _open_automatic(db, purchase, product, json.loads(raw))
    today = order_day()
    ids = notifications.emit(db, "individual_order_accepted", f"individual-order:{purchase.id}",
        {"locale": locale, "site_origin": body.get("site_origin"),
         "parts": {"ru": _parts(order, False), "en": _parts(order, True)},
         "typical": _workdays(today, TYPICAL_DAYS).isoformat(), "latest": _workdays(today, MAX_DAYS).isoformat()},
        [purchase.user_id])
    db.commit()
    notifications.deliver_emails(db, ids)
    return len(rows)
