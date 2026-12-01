import base64
import hashlib
import hmac
import json
import logging
from urllib.parse import parse_qsl, unquote, urlsplit

import pytest
from sqlalchemy import select

from app import geo, payments
from app.config import settings
from app.models import Entitlement, Payment
from app.payments.base import PaymentError, PaymentUrls

pytestmark = pytest.mark.skip(reason="Робокасса отключена 01.12.2026 (docs/robokassa.md): тесты вернуть вместе с ROBOKASSA_ENABLED=1")

ORIGIN = "http://testserver"
KASSA = payments.PROVIDERS["robokassa"]
URLS = PaymentUrls(success="https://arcana-sense.com/en/pay/done?order=arcana-7-0a1b2c3d",
                   fail="https://arcana-sense.com/en/pay/fail?order=arcana-7-0a1b2c3d",
                   notification="https://arcana-sense.com/api/payments/notify/robokassa")


@pytest.fixture
def kassa(monkeypatch):
    for key, value in {"robokassa_enabled": True, "robokassa_login": "arcana-demo", "robokassa_password1": "first-secret",
                       "robokassa_password2": "second-secret", "robokassa_password3": "third-secret",
                       "robokassa_hash": "sha256"}.items():
        monkeypatch.setattr(settings, key, value)
    monkeypatch.setattr(settings, "site_profiles", json.dumps([{
        "origin": ORIGIN, "defaultLocale": "en", "locales": ["en", "ru"],
        "payments": [{"id": name, "provider": name, "notificationUrl": f"{ORIGIN}/api/payments/notify/{name}"}
                     for name in ("tbank", "robokassa")]}]))
    monkeypatch.setattr(settings, "tbank_terminal_key", "1234DEMO")
    monkeypatch.setattr(settings, "tbank_password", "secret")
    calls = []
    monkeypatch.setattr(KASSA, "_call", lambda url, payload, method: calls.append((url, payload, method)))
    return calls


def query(url: str) -> dict:
    return dict(parse_qsl(urlsplit(url).query, keep_blank_values=True))


def sha(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def note(fields: dict, password: str = "second-secret") -> dict:
    shp = "".join(f":{k}={v}" for k, v in sorted(fields.items()) if k.startswith("Shp_"))
    return {**fields, "SignatureValue": sha(f"{fields['OutSum']}:{fields['InvId']}:{password}{shp}").upper()}


def buy(client):
    response = client.post("/api/payments/start", json={"tariff": "single", "email": "abroad@example.com",
                                                        "birth": "1990-01-01", "provider": "robokassa"})
    assert response.status_code == 200, response.text
    return response.json()


def test_pay_link_is_signed_by_the_documented_formula(kassa):
    started = KASSA.start("arcana-7-0a1b2c3d", 39_000, "Single", "abroad@example.com", urls=URLS)
    assert started.pay_url.startswith("https://auth.robokassa.ru/Merchant/Index.aspx?")
    fields = query(started.pay_url)
    assert fields["InvId"] == started.external_id and 7_000_000 <= int(started.external_id) < 8_000_000
    assert fields["OutSum"] == "390.00" and fields["Email"] == "abroad@example.com"
    assert fields["Shp_order"] == "arcana-7-0a1b2c3d" and "IsTest" not in fields
    assert len(fields["Description"]) <= 100
    expected = sha(f"arcana-demo:390.00:{started.external_id}:{fields['Receipt']}:{URLS.success}:GET:"
                   f"{URLS.fail}:GET:first-secret:Shp_order=arcana-7-0a1b2c3d")
    assert fields["SignatureValue"] == expected


def test_receipt_carries_the_same_fiscal_item_as_tbank(kassa):
    fields = query(KASSA.start("arcana-7-0a1b2c3d", 39_000, "Single", None, urls=URLS).pay_url)
    receipt = json.loads(unquote(fields["Receipt"]))
    assert receipt == {"sno": "patent", "items": [{
        "name": settings.tbank_item_name[:128], "quantity": 1, "sum": 390.0,
        "payment_method": settings.tbank_payment_method, "payment_object": settings.tbank_payment_object,
        "tax": settings.tbank_vat}]}
    assert "Email" not in fields


def test_test_mode_marks_the_payment(kassa, monkeypatch):
    monkeypatch.setattr(settings, "robokassa_test", True)
    assert query(KASSA.start("arcana-7-0a1b2c3d", 39_000, "Single", None, urls=URLS).pay_url)["IsTest"] == "1"


def test_disabled_without_keys(monkeypatch):
    monkeypatch.setattr(settings, "robokassa_login", "arcana-demo")
    monkeypatch.setattr(settings, "robokassa_password1", "first-secret")
    monkeypatch.setattr(settings, "robokassa_password2", "")
    assert not KASSA.enabled()


def test_notification_grants_access_and_answers_ok_with_invoice(client, db, kassa, caplog):
    body = buy(client)
    payment = db.scalars(select(Payment)).one()
    assert payment.provider == "robokassa" and payment.external_id == body["payment_id"]
    fields = note({"OutSum": "390.000000", "InvId": payment.external_id, "Fee": "15.21",
                   "EMail": "abroad@example.com", "Shp_order": payment.order_id})
    caplog.set_level(logging.INFO, logger="uvicorn.error.payment_webhook")
    for _ in range(2):
        response = client.post("/api/payments/notify/robokassa", data=fields)
        assert response.status_code == 200
        assert response.json()["reply"] == f"OK{payment.external_id}"
    db.refresh(payment)
    assert payment.status == "PAID" and payment.paid_at is not None
    assert db.scalars(select(Entitlement)).one().revoked_at is None
    logged = [json.loads(r.getMessage()) for r in caplog.records if r.name == "uvicorn.error.payment_webhook"]
    assert logged[0]["payload"]["SignatureValue"] == "[REDACTED]"
    assert [r["status_after"] for r in logged if r["event"] == "completed"] == ["PAID", "PAID"]


def test_forged_notification_is_refused(client, db, kassa):
    buy(client)
    payment = db.scalars(select(Payment)).one()
    forged = note({"OutSum": "390.000000", "InvId": payment.external_id, "Shp_order": payment.order_id},
                  password="first-secret")
    assert client.post("/api/payments/notify/robokassa", data=forged).status_code == 403
    tampered = {**note({"OutSum": "390.000000", "InvId": payment.external_id, "Shp_order": payment.order_id}),
                "Shp_order": "arcana-1-00000000"}
    assert client.post("/api/payments/notify/robokassa", data=tampered).status_code == 403
    db.refresh(payment)
    assert payment.status == "NEW" and db.scalars(select(Entitlement)).all() == []


def test_unreadable_notification_body_is_rejected(client, kassa):
    response = client.post("/api/payments/notify/robokassa", content=b"[1, 2]",
                           headers={"Content-Type": "application/json"})
    assert response.status_code == 422


STATE = """<?xml version="1.0" encoding="utf-8"?>
<OperationStateResponse xmlns="http://merchant.roboxchange.com/WebService/">
  <Result><Code>{result}</Code><Description>x</Description></Result>
  <State><Code>{state}</Code><RequestDate>2026-12-01T10:00:00</RequestDate></State>
  <Info><IncCurrLabel>BankCard</IncCurrLabel><IncSum>390.00</IncSum><OpKey>op-key-1</OpKey></Info>
  <UserFields><Field><Name>shp_order</Name><Value>arcana-7-0a1b2c3d</Value></Field></UserFields>
</OperationStateResponse>"""


@pytest.mark.parametrize("state,status,outcome", [("100", "PAID", payments.Outcome.PAID),
                                                  ("50", "RECEIVED", payments.Outcome.PAID),
                                                  ("5", "STARTED", payments.Outcome.PENDING),
                                                  ("20", "HOLD", payments.Outcome.PENDING),
                                                  ("10", "CANCELED", payments.Outcome.FAILED),
                                                  ("60", "REFUNDED", payments.Outcome.REFUNDED)])
def test_state_reads_op_state_ext(kassa, monkeypatch, state, status, outcome):
    asked = []
    monkeypatch.setattr(KASSA, "_call", lambda url, payload, method: asked.append(url) or
                        STATE.format(result=0, state=state))
    update = KASSA.state("7000123")
    assert (update.outcome, update.status, update.order_id) == (outcome, status, "arcana-7-0a1b2c3d")
    assert query(asked[0]) == {"MerchantLogin": "arcana-demo", "InvoiceID": "7000123",
                               "Signature": sha("arcana-demo:7000123:second-secret")}


def test_state_before_the_buyer_opened_the_page_is_pending(kassa, monkeypatch):
    monkeypatch.setattr(KASSA, "_call", lambda *a: STATE.format(result=3, state=""))
    update = KASSA.state("7000123")
    assert update.outcome == payments.Outcome.PENDING and KASSA.unsubmitted(update.status)


def test_state_error_is_reported(kassa, monkeypatch):
    monkeypatch.setattr(KASSA, "_call", lambda *a: STATE.format(result=1, state=""))
    with pytest.raises(PaymentError):
        KASSA.state("7000123")


def test_refund_sends_a_jwt_signed_with_password_three(kassa, monkeypatch):
    sent = []

    def call(url, payload, method):
        if method == "Refund":
            sent.append((url, payload))
            return json.dumps({"success": True, "message": None, "requestId": "r-1"})
        return STATE.format(result=0, state="100")

    monkeypatch.setattr(KASSA, "_call", call)
    update = KASSA.cancel("7000123")
    assert update.outcome == payments.Outcome.REFUNDED
    url, payload = sent[0]
    assert url == "https://services.robokassa.ru/RefundService/Refund/Create"
    head, body, mac = json.loads(payload).split(".")
    decode = lambda part: json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
    assert decode(head) == {"alg": "HS256", "typ": "JWT"} and decode(body) == {"OpKey": "op-key-1"}
    good = hmac.new(b"third-secret", f"{head}.{body}".encode(), hashlib.sha256).digest()
    assert base64.urlsafe_b64decode(mac + "=" * (-len(mac) % 4)) == good


def test_refund_without_password_three_is_refused(kassa, monkeypatch):
    monkeypatch.setattr(settings, "robokassa_password3", "")
    monkeypatch.setattr(KASSA, "_call", lambda *a: STATE.format(result=0, state="100"))
    with pytest.raises(PaymentError):
        KASSA.cancel("7000123")


def test_cancel_of_an_unpaid_invoice_needs_no_refund(kassa, monkeypatch):
    monkeypatch.setattr(KASSA, "_call", lambda *a: STATE.format(result=3, state=""))
    assert KASSA.cancel("7000123").outcome == payments.Outcome.CANCELED


@pytest.mark.parametrize("country,first", [("RU", "tbank"), ("DE", "robokassa"), (geo.UNKNOWN, "robokassa")])
def test_form_preselects_by_visitor_country(client, kassa, monkeypatch, country, first):
    monkeypatch.setattr(geo, "lookup", lambda ip: country)
    providers = client.get("/api/tariffs").json()["payment_providers"]
    assert [p["provider"] for p in providers][0] == first and len(providers) == 2


def test_tariffs_name_the_country_and_keep_the_app_on_tbank(client, kassa, monkeypatch):
    monkeypatch.setattr(geo, "lookup", lambda ip: "KZ")
    body = client.get("/api/tariffs").json()
    assert body["country"] == "KZ" and body["payment_providers"][0]["provider"] == "robokassa"
    app = client.get("/api/tariffs", headers={"X-Arcana-Client": "mobile"}).json()
    assert [p["provider"] for p in app["payment_providers"]] == ["tbank"]
    monkeypatch.setattr(geo, "lookup", lambda ip: geo.UNKNOWN)
    assert client.get("/api/tariffs").json()["country"] is None
