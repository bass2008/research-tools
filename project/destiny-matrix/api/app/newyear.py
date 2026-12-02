"""New Year 2026–27: the design and the sale are two flags in the price table, switched without a release.

UPDATE prices SET value = 1 WHERE id = 'newyear_design';  -- design on (garland, hat, branches)
UPDATE prices SET value = 1 WHERE id = 'newyear_sale';    -- sale prices on
The sale can be switched off first and the design later. Both reach the site and the mobile app alike: the app
reads the flags from /newyear and pays the site's prices through T-Bank; Google Play has a product of its own for
every sale price (pricing.play_products), and the server picks it while the sale is on. It ends by itself when the
year turns, as the site promises. In January this module, its seed rows and its callers go away whole.
"""
from __future__ import annotations

import datetime as dt

from sqlalchemy.orm import Session

from . import prices
from .models import Offer

FLAG = "newyear_flag"
PRICE = "newyear"
DESIGN = "newyear_design"
SALE = "newyear_sale"
MSK = dt.timezone(dt.timedelta(hours=3))
# the site says "until 31 December"
SALE_ENDS = dt.datetime(2027, 1, 1, tzinfo=MSK)
SALE_LAST_DAY = "2026-12-31"

# the flag and price rows are seeded with the other prices: prices.NEWYEAR

def _now() -> dt.datetime:
    return dt.datetime.now(MSK)


def _flags(db: Session) -> dict[str, int]:
    return prices.of_type(db, FLAG)


def design(db: Session) -> bool:
    """The New Year look, on the site and in the app."""
    return bool(_flags(db).get(DESIGN))


def sale(db: Session) -> bool:
    """Sale prices apply now: switched on and not over yet."""
    return bool(_flags(db).get(SALE)) and _now() < SALE_ENDS


def _promo(db: Session) -> dict[str, int]:
    return prices.of_type(db, PRICE)


def sale_price(db: Session, offer: Offer) -> int:
    """The offer's sale price whether the sale is on or not (Google Play keeps its own product for it)."""
    value = _promo(db).get(f"newyear_{offer.id}")
    return value if value is not None and 0 < value < offer.price else offer.price


def offer_price(db: Session, offer: Offer) -> int:
    """What the buyer pays for this offer now. A sale price never above the regular one."""
    return sale_price(db, offer) if sale(db) else offer.price


def public(db: Session, offer: Offer, body: dict) -> dict:
    """The offer for the shop window: the sale price and, next to it, the one it replaces."""
    price = offer_price(db, offer)
    return body if price == offer.price else {**body, "price": price, "regular_price": offer.price}


def order_body(db: Session, offer: Offer) -> dict:
    body = offer.body()
    price = offer_price(db, offer)
    return body if price == offer.price else {**body, "price": price, "regular_price": offer.price, "sale": PRICE}


def ladder(db: Session, raw: dict[str, int]) -> dict[str, int]:
    """Individual reading prices (kopecks by price id) during the sale."""
    return sale_ladder(db, raw) if sale(db) else raw


def sale_ladder(db: Session, raw: dict[str, int]) -> dict[str, int]:
    promo = _promo(db)
    out = dict(raw)
    for pid, value in raw.items():
        cut = promo.get(f"newyear_{pid}")
        if cut is not None and 0 < cut < value:
            out[pid] = cut
    return out


def state(db: Session) -> dict:
    return {"design": design(db), "sale": sale(db), "sale_last_day": SALE_LAST_DAY}
