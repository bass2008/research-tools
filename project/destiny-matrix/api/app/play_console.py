# Google Play products from the server's own list (docs/mobile-google.md «Товары в консоли»): one-time products, the
# 3-month subscription and its New Year offer, in Russian and English. Without --apply nothing is written: it reads the
# console and prints what would be created and changed. Products are never deleted: Google never gives a deleted id back.
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from decimal import Decimal
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request as UrlRequest, urlopen

from . import newyear, offers, prices, pricing

PACKAGE = "com.arcanasense.app"
OPTION = "buy"
BASE_PLAN = "quarterly"
SUBSCRIPTION = "month"
API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
BATCH = 20

TEXTS = {
    "single": ({"ru-RU": "Разбор одной даты", "en-US": "Reading of one date"},
               {"ru-RU": "Полный разбор матрицы судьбы по одной дате рождения, навсегда.",
                "en-US": "The full Destiny Matrix reading of one birth date, yours to keep."}),
    "pair": ({"ru-RU": "Совместимость пары", "en-US": "Couple compatibility"},
             {"ru-RU": "Полный разбор совместимости двух дат рождения, навсегда.",
              "en-US": "The full compatibility reading of two birth dates, yours to keep."}),
    "individual": ({"ru-RU": "Индивидуальный разбор", "en-US": "Individual reading"},
                   {"ru-RU": "Оплата заказа индивидуальных разборов: состав, даты и вопрос — в вашем заказе в приложении.",
                    "en-US": "Payment for your order of individual readings: its readings, dates and question are in your order in the app."}),
    "month": ({"ru-RU": "Подписка на 3 месяца", "en-US": "3-month subscription"},
              {"ru-RU": "Все автоматические разборы: личные, совместимость, год. Продлевается каждые 3 месяца.",
               "en-US": "All automatic readings: personal, compatibility, year. Renews every 3 months."}),
}
SALE_NOTE = {"ru-RU": " Новогодняя цена.", "en-US": " New Year price."}
BENEFITS = {"ru-RU": ["Все автоматические разборы", "Без лимита дат"], "en-US": ["All automatic readings", "Any number of dates"]}


class ConsoleError(Exception):
    pass


# Google answers a burst of price conversions with a passing 503 or 429 now and then: such a call is repeated
RETRY = (429, 500, 502, 503, 504)
WAITS = (2, 5, 10, 20)


class Console:
    def __init__(self, credentials: str | None, package: str = PACKAGE):
        self.credentials, self.package = credentials, package
        self._credential = None

    def _token(self) -> str:
        from google.auth.transport.requests import Request
        from .payments.google_play import _credentials
        if self._credential is None:
            self._credential = _credentials(self.credentials)
        if not self._credential.valid:
            self._credential.refresh(Request())
        return self._credential.token

    def call(self, method: str, path: str, body: dict | None = None, query: dict | None = None) -> dict | None:
        # None: the console has no such product yet
        if not self.credentials:
            raise ConsoleError("нет ключа сервисного аккаунта")
        url = API + quote(self.package, safe="") + "/" + path + (f"?{urlencode(query)}" if query else "")
        data = json.dumps(body).encode() if body is not None else None
        for wait in (*WAITS, None):
            request = UrlRequest(url, data=data, method=method, headers={
                "Authorization": f"Bearer {self._token()}", "Content-Type": "application/json"})
            try:
                with urlopen(request, timeout=60) as response:
                    content = response.read()
                return json.loads(content) if content else {}
            except HTTPError as exc:
                if exc.code == 404:
                    return None
                if exc.code in RETRY and wait is not None:
                    time.sleep(wait)
                    continue
                raise ConsoleError(f"{method} {path}: HTTP {exc.code} {exc.read()[:500].decode(errors='replace')}") from None
        return None


def catalog() -> list[dict]:
    # the approved list: pricing.play_products on the seed prices (docs/pricing.md «Цены в Google Play», which
    # api/tests/test_pricing.py holds equal to it), not the prices a stand's database happens to have
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from .models import Base
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        offers.seed(db)
        prices.seed(db)
        return pricing.play_products(db)


def money(currency: str, amount: Decimal) -> dict:
    units = int(amount)
    return {"currencyCode": currency, "units": str(units), "nanos": int(round((amount - units) * 10**9))}


def amount(value: dict) -> Decimal:
    return Decimal(value.get("units") or 0) + Decimal(value.get("nanos") or 0) / 10**9


@dataclass
class Prices:
    regions: dict[str, dict]
    other: dict
    version: str


@dataclass
class Converter:
    console: Console
    cache: dict[int, Prices] = field(default_factory=dict)

    def __call__(self, eur: int) -> Prices:
        # The owner's euros include tax (docs/pricing.md «Цены в Google Play»): in euro countries the price is the euros
        # themselves. Elsewhere Google converts a tax-exclusive price, adds the country's tax and rounds by the country's
        # pattern, and accepts only such rounded prices: the euros without each tax rate are converted once more, so the
        # buyer pays about these euros, tax included, at a price Google takes
        if eur not in self.cache:
            convert = lambda value: self.console.call("POST", "pricing:convertRegionPrices", {"price": money("EUR", value)}) or {}
            answer = convert(Decimal(eur))
            print(f"цены €{eur}", file=sys.stderr, flush=True)
            regions, taxed = {}, {}
            for code, row in (answer.get("convertedRegionPrices") or {}).items():
                price, tax = row["price"], amount(row.get("taxAmount") or {})
                if price["currencyCode"] == "EUR":
                    regions[code] = money("EUR", Decimal(eur))
                elif not tax:
                    regions[code] = price
                else:
                    taxed.setdefault(round(tax / amount(price), 4), []).append(code)
            nets = {rate: (Decimal(eur) / (1 + rate)).quantize(Decimal("0.01")) for rate in taxed}
            with ThreadPoolExecutor(max_workers=8) as pool:
                answers = dict(zip(nets, pool.map(convert, nets.values())))
            for rate, codes in taxed.items():
                again = answers[rate].get("convertedRegionPrices") or {}
                for code in codes:
                    regions[code] = again[code]["price"]
            other = answer.get("convertedOtherRegionsPrice") or {}
            self.cache[eur] = Prices(regions, other, (answer.get("regionVersion") or {}).get("version", ""))
        return self.cache[eur]


def kind(sku: str) -> str:
    return "individual" if sku.startswith("individual_") else sku.removesuffix("_ny")


def listings(sku: str, sale: bool) -> list[dict]:
    titles, texts = TEXTS[kind(sku)]
    return [{"languageCode": lang, "title": titles[lang], "description": texts[lang] + (SALE_NOTE[lang] if sale else "")}
            for lang in titles]


def one_time(sku: str, sale: bool, price: Prices) -> dict:
    return {"packageName": PACKAGE, "productId": sku, "listings": listings(sku, sale), "purchaseOptions": [{
        "purchaseOptionId": OPTION, "buyOption": {"legacyCompatible": True, "multiQuantityEnabled": False},
        "regionalPricingAndAvailabilityConfigs": [{"regionCode": code, "price": value, "availability": "AVAILABLE"}
                                                  for code, value in sorted(price.regions.items())],
        "newRegionsConfig": {**price.other, "availability": "AVAILABLE"}}]}


def subscription(price: Prices) -> dict:
    titles, texts = TEXTS[SUBSCRIPTION]
    return {"packageName": PACKAGE, "productId": SUBSCRIPTION,
            "listings": [{"languageCode": lang, "title": titles[lang], "description": texts[lang], "benefits": BENEFITS[lang]}
                         for lang in titles],
            "basePlans": [{"basePlanId": BASE_PLAN, "autoRenewingBasePlanType": {
                "billingPeriodDuration": "P3M", "resubscribeState": "RESUBSCRIBE_STATE_ACTIVE",
                "prorationMode": "SUBSCRIPTION_PRORATION_MODE_CHARGE_ON_NEXT_BILLING_DATE", "legacyCompatible": True},
                "regionalConfigs": [{"regionCode": code, "price": value, "newSubscriberAvailability": True}
                                    for code, value in sorted(price.regions.items())],
                "otherRegionsConfig": {**price.other, "newSubscriberAvailability": True}}]}


def sale_offer(price: Prices) -> dict:
    # the first 3 months for new subscribers at the sale price, then the base plan's
    return {"packageName": PACKAGE, "productId": SUBSCRIPTION, "basePlanId": BASE_PLAN, "offerId": pricing.PLAY_SALE_OFFER,
            "phases": [{"recurrenceCount": 1, "duration": "P3M",
                        "regionalConfigs": [{"regionCode": code, "price": value} for code, value in sorted(price.regions.items())],
                        "otherRegionsConfig": {"otherRegionsPrices": price.other}}],
            # Google takes only «this subscription» or «any subscription in app» here: the offer is month's own
            "targeting": {"acquisitionRule": {"scope": {"thisSubscription": {}}}},
            "regionalConfigs": [{"regionCode": code, "newSubscriberAvailability": True} for code in sorted(price.regions)],
            "otherRegionsConfig": {"otherRegionsNewSubscriberAvailability": True}}


def _eur_of(regions: list[dict], key: str = "price") -> int | None:
    # what the console holds in euros: the field the approved table names; other currencies follow the exchange rate
    for row in regions or []:
        if row.get(key, {}).get("currencyCode") == "EUR":
            return int(amount(row[key]))
    return None


def _texts(rows: list[dict]) -> list[tuple]:
    return sorted((r.get("languageCode"), r.get("title"), r.get("description"), tuple(r.get("benefits") or ())) for r in rows or [])


@dataclass
class Plan:
    create: list[str] = field(default_factory=list)
    change: list[str] = field(default_factory=list)
    same: list[str] = field(default_factory=list)
    activate: list[str] = field(default_factory=list)
    deactivate: list[str] = field(default_factory=list)

    def lines(self) -> list[str]:
        return [f"{name}: {', '.join(items) if items else '—'}" for name, items in (
            ("создать", self.create), ("изменить", self.change), ("без изменений", self.same),
            ("включить", self.activate), ("выключить", self.deactivate))]


def sale_on(now: dt.datetime | None = None) -> bool:
    # the sale products and the offer are switched on until the sale ends, then off; never deleted
    return (now or dt.datetime.now(newyear.MSK)) < newyear.SALE_ENDS


def one_time_products(console: Console) -> list[dict]:
    # Google gives the list in pages of 50
    items, token = [], None
    while True:
        page = console.call("GET", "oneTimeProducts", query={"pageSize": 100, **({"pageToken": token} if token else {})}) or {}
        items += page.get("oneTimeProducts", [])
        token = page.get("nextPageToken")
        if not token:
            return items


def sync(console: Console, apply: bool, now: dt.datetime | None = None, items: list[dict] | None = None) -> Plan:
    items = items if items is not None else catalog()
    convert, plan, active = Converter(console), Plan(), sale_on(now)
    existing = {p["productId"]: p for p in one_time_products(console)}
    updates, states = [], []
    for row in (i for i in items if i["sku"] != SUBSCRIPTION):
        sku, sale = row["sku"], bool(row.get("newyear"))
        before = existing.get(sku)
        option = next((o for o in (before or {}).get("purchaseOptions", []) if o.get("purchaseOptionId") == OPTION), None)
        if before is None:
            plan.create.append(f"{sku} €{row['eur']}")
        elif _eur_of((option or {}).get("regionalPricingAndAvailabilityConfigs")) != row["eur"] or \
                _texts(before.get("listings")) != _texts(listings(sku, sale)):
            plan.change.append(f"{sku} €{row['eur']}")
        else:
            plan.same.append(sku)
        if before is None or plan.change[-1:] == [f"{sku} €{row['eur']}"]:
            updates.append((sku, sale, row["eur"]))
        want = active or not sale
        state = (option or {}).get("state")
        if want and state != "ACTIVE":
            plan.activate.append(sku)
            states.append({"activatePurchaseOptionRequest": {"packageName": PACKAGE, "productId": sku, "purchaseOptionId": OPTION}})
        elif not want and state == "ACTIVE":
            plan.deactivate.append(sku)
            states.append({"deactivatePurchaseOptionRequest": {"packageName": PACKAGE, "productId": sku, "purchaseOptionId": OPTION}})
    month = next(i for i in items if i["sku"] == SUBSCRIPTION)
    current = console.call("GET", f"subscriptions/{SUBSCRIPTION}")
    plan_row = next((b for b in (current or {}).get("basePlans", []) if b.get("basePlanId") == BASE_PLAN), None)
    sub_changed = current is None or _eur_of((plan_row or {}).get("regionalConfigs")) != month["eur"] or \
        _texts(current.get("listings")) != _texts(subscription(Prices({}, {}, ""))["listings"])
    (plan.create if current is None else plan.change if sub_changed else plan.same).append(f"{SUBSCRIPTION} €{month['eur']} / 3 мес.")
    if (plan_row or {}).get("state") != "ACTIVE":
        plan.activate.append(f"{SUBSCRIPTION}/{BASE_PLAN}")
    sale_eur = pricing.euros(month["sale_offer"]["price"])
    offer = console.call("GET", f"subscriptions/{SUBSCRIPTION}/basePlans/{BASE_PLAN}/offers/{pricing.PLAY_SALE_OFFER}")
    offer_eur = _eur_of(((offer or {}).get("phases") or [{}])[0].get("regionalConfigs"))
    offer_changed = offer is None or offer_eur != sale_eur
    name = f"{SUBSCRIPTION}/{pricing.PLAY_SALE_OFFER} €{sale_eur} первые 3 мес."
    (plan.create if offer is None else plan.change if offer_changed else plan.same).append(name)
    offer_state = (offer or {}).get("state")
    if active and offer_state != "ACTIVE":
        plan.activate.append(f"{SUBSCRIPTION}/{pricing.PLAY_SALE_OFFER}")
    elif not active and offer_state == "ACTIVE":
        plan.deactivate.append(f"{SUBSCRIPTION}/{pricing.PLAY_SALE_OFFER}")
    if not apply:
        return plan
    requests = []
    for sku, sale, eur in updates:
        price = convert(eur)
        requests.append({"oneTimeProduct": one_time(sku, sale, price), "updateMask": "listings,purchaseOptions",
                         "regionsVersion": {"version": price.version}, "allowMissing": True})
    for start in range(0, len(requests), BATCH):
        console.call("POST", "oneTimeProducts:batchUpdate", {"requests": requests[start:start + BATCH]})
    for start in range(0, len(states), BATCH):
        console.call("POST", "oneTimeProducts/-/purchaseOptions:batchUpdateStates", {"requests": states[start:start + BATCH]})
    if sub_changed:
        price = convert(month["eur"])
        console.call("PATCH", f"subscriptions/{SUBSCRIPTION}", subscription(price), {
            "updateMask": "listings,basePlans", "regionsVersion.version": price.version, "allowMissing": "true"})
    if f"{SUBSCRIPTION}/{BASE_PLAN}" in plan.activate:
        console.call("POST", f"subscriptions/{SUBSCRIPTION}/basePlans/{BASE_PLAN}:activate", {})
    if offer_changed:
        price = convert(sale_eur)
        console.call("PATCH", f"subscriptions/{SUBSCRIPTION}/basePlans/{BASE_PLAN}/offers/{pricing.PLAY_SALE_OFFER}", sale_offer(price), {
            "updateMask": "phases,targeting,regionalConfigs,otherRegionsConfig", "regionsVersion.version": price.version,
            "allowMissing": "true"})
    path = f"subscriptions/{SUBSCRIPTION}/basePlans/{BASE_PLAN}/offers/{pricing.PLAY_SALE_OFFER}"
    if f"{SUBSCRIPTION}/{pricing.PLAY_SALE_OFFER}" in plan.activate:
        console.call("POST", f"{path}:activate", {})
    if f"{SUBSCRIPTION}/{pricing.PLAY_SALE_OFFER}" in plan.deactivate:
        console.call("POST", f"{path}:deactivate", {})
    return plan


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.play_console")
    parser.add_argument("--apply", action="store_true", help="write to the console; without it only show the plan")
    parser.add_argument("--credentials", default=str(Path.home() / ".config/arcana/google-play-service-account.json"))
    parser.add_argument("--package", default=PACKAGE)
    args = parser.parse_args()
    items = catalog()
    print(f"товаров: {len(items)} — разовых {len(items) - 1}, подписка 1")
    credentials = args.credentials if Path(args.credentials).is_file() else None
    if credentials is None:
        print(f"нет ключа {args.credentials}: консоль не прочитать, ниже — весь список к созданию")
        for row in items:
            extra = f", новогоднее предложение €{pricing.euros(row['sale_offer']['price'])}" if row.get("sale_offer") else ""
            print(f"  {row['sku']}\t€{row['eur']}{' · новогодний' if row.get('newyear') else ''}{extra}")
        if args.apply:
            sys.exit("--apply без ключа невозможен")
        return
    try:
        plan = sync(Console(credentials, args.package), args.apply, items=items)
    except ConsoleError as exc:
        sys.exit(str(exc))
    print(("записано в консоль" if args.apply else "без записи (--apply запишет)") + ":")
    for line in plan.lines():
        print("  " + line)


if __name__ == "__main__":
    main()
