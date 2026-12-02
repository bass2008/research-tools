# Товары Google Play скриптом (tools/mobile/task-12.md): список и евро — из кода сервера, консоль — заглушка API.
import copy
import datetime as dt
from decimal import Decimal

from app import newyear, play_console, pricing

DECEMBER = dt.datetime(2026, 12, 10, tzinfo=newyear.MSK)
JANUARY = dt.datetime(2027, 1, 2, tzinfo=newyear.MSK)


def money(currency, value):
    return play_console.money(currency, Decimal(value))


# what the Play Developer API keeps: products, their purchase option states, the subscription and its offer
class FakeConsole:

    def __init__(self):
        self.products, self.subscription, self.offer, self.calls = {}, None, None, []

    def call(self, method, path, body=None, query=None):
        self.calls.append((method, path))
        if path == "pricing:convertRegionPrices":
            eur = play_console.amount(body["price"])
            # Germany adds 19 % VAT on top, the US shows its price before tax, Britain adds 20 %
            return {"convertedRegionPrices": {
                "DE": {"regionCode": "DE", "price": money("EUR", eur * Decimal("1.19")), "taxAmount": money("EUR", eur * Decimal("0.19"))},
                "US": {"regionCode": "US", "price": money("USD", eur * Decimal("1.1")), "taxAmount": money("USD", 0)},
                "GB": {"regionCode": "GB", "price": money("GBP", eur * Decimal("1.02")), "taxAmount": money("GBP", eur * Decimal("0.17"))}},
                "convertedOtherRegionsPrice": {"usdPrice": money("USD", eur * Decimal("1.1")), "eurPrice": money("EUR", eur)},
                "regionVersion": {"version": "2025/03"}}
        if path == "oneTimeProducts" and method == "GET":
            return {"oneTimeProducts": list(copy.deepcopy(self.products).values())}
        if path == "oneTimeProducts:batchUpdate":
            assert len(body["requests"]) <= play_console.BATCH
            for request in body["requests"]:
                assert request["allowMissing"] and request["regionsVersion"]["version"] == "2025/03"
                product = copy.deepcopy(request["oneTimeProduct"])
                state = (self.products.get(product["productId"]) or {}).get("purchaseOptions", [{}])[0].get("state", "DRAFT")
                product["purchaseOptions"][0]["state"] = state
                self.products[product["productId"]] = product
            return {}
        if path.endswith("purchaseOptions:batchUpdateStates"):
            for request in body["requests"]:
                (kind, target), = request.items()
                self.products[target["productId"]]["purchaseOptions"][0]["state"] = "ACTIVE" if kind.startswith("activate") else "INACTIVE"
            return {}
        if path == "subscriptions/month":
            if method == "PATCH":
                assert query["allowMissing"] == "true"
                self.subscription = {**copy.deepcopy(body), "basePlans": [{**body["basePlans"][0], "state": "DRAFT"}]}
            return copy.deepcopy(self.subscription)
        if path == "subscriptions/month/basePlans/quarterly:activate":
            self.subscription["basePlans"][0]["state"] = "ACTIVE"
            return {}
        if path == "subscriptions/month/basePlans/quarterly/offers/newyear":
            if method == "PATCH":
                self.offer = {**copy.deepcopy(body), "state": "DRAFT"}
            return copy.deepcopy(self.offer)
        if path.startswith("subscriptions/month/basePlans/quarterly/offers/newyear:"):
            self.offer["state"] = "ACTIVE" if path.endswith(":activate") else "INACTIVE"
            return {}
        raise AssertionError(f"unexpected {method} {path}")

    def writes(self):
        return [call for call in self.calls if call[0] != "GET" and call[1] != "pricing:convertRegionPrices"]


def test_the_list_is_the_servers_own_and_matches_the_approved_table():
    items = play_console.catalog()
    assert len(items) == 76 and len({i["sku"] for i in items}) == 76
    month = next(i for i in items if i["sku"] == "month")
    assert month["eur"] == 8 and pricing.euros(month["sale_offer"]["price"]) == 5
    assert {i["sku"]: i["eur"] for i in items}["individual_1990"] == 26


def test_a_dry_run_writes_nothing_and_shows_what_would_be_created():
    console = FakeConsole()
    plan = play_console.sync(console, apply=False, now=DECEMBER)
    assert console.writes() == [] and ("POST", "pricing:convertRegionPrices") not in console.calls
    assert len(plan.create) == 77 and "single_ny €3" in plan.create and "month €8 / 3 мес." in plan.create
    assert "month/newyear €5 первые 3 мес." in plan.create and not plan.change


def test_apply_creates_every_product_with_tax_inside_the_euro_price_and_switches_them_on():
    console = FakeConsole()
    play_console.sync(console, apply=True, now=DECEMBER)
    assert len(console.products) == 75
    single = console.products["individual_1990"]
    assert [l["languageCode"] for l in single["listings"]] == ["ru-RU", "en-US"]
    option = single["purchaseOptions"][0]
    assert option["state"] == "ACTIVE" and option["buyOption"] == {"legacyCompatible": True, "multiQuantityEnabled": False}
    regions = {r["regionCode"]: play_console.amount(r["price"]) for r in option["regionalPricingAndAvailabilityConfigs"]}
    # in euro countries the approved euros include VAT; elsewhere Google's conversion without its tax on top
    assert regions == {"DE": 26, "US": Decimal("28.6"), "GB": Decimal("22.10")}
    assert "Новогодняя цена" in console.products["single_ny"]["listings"][0]["description"]
    base = console.subscription["basePlans"][0]
    assert base["state"] == "ACTIVE" and base["autoRenewingBasePlanType"]["billingPeriodDuration"] == "P3M"
    assert {r["regionCode"]: play_console.amount(r["price"]) for r in base["regionalConfigs"]}["DE"] == 8
    assert console.offer["state"] == "ACTIVE" and console.offer["phases"][0]["duration"] == "P3M"
    assert play_console.amount(console.offer["phases"][0]["regionalConfigs"][0]["price"]) == 5
    assert all(len(item["title"]) <= 55 and len(item["description"]) <= 200 for p in console.products.values() for item in p["listings"])


def test_a_second_run_changes_nothing_and_a_new_price_updates_only_its_product():
    console = FakeConsole()
    play_console.sync(console, apply=True, now=DECEMBER)
    console.calls.clear()
    again = play_console.sync(console, apply=True, now=DECEMBER)
    assert console.writes() == [] and not again.create and not again.change and len(again.same) == 77
    items = play_console.catalog()
    next(i for i in items if i["sku"] == "single")["eur"] = 6
    changed = play_console.sync(console, apply=True, now=DECEMBER, items=items)
    assert changed.change == ["single €6"]
    assert play_console.amount(console.products["single"]["purchaseOptions"][0]["regionalPricingAndAvailabilityConfigs"][0]["price"]) == 6


def test_after_the_sale_its_products_and_offer_are_switched_off_never_deleted():
    console = FakeConsole()
    play_console.sync(console, apply=True, now=DECEMBER)
    plan = play_console.sync(console, apply=True, now=JANUARY)
    assert "single_ny" in plan.deactivate and "month/newyear" in plan.deactivate and "single" not in plan.deactivate
    assert console.products["single_ny"]["purchaseOptions"][0]["state"] == "INACTIVE"
    assert console.products["single"]["purchaseOptions"][0]["state"] == "ACTIVE"
    assert console.offer["state"] == "INACTIVE" and len(console.products) == 75
    assert not any(method == "DELETE" or "Delete" in path for method, path in console.calls)
