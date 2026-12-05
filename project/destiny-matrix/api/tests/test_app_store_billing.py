import base64
import datetime as dt
import time
import uuid

import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
from sqlalchemy import select

from app import mail
from app.config import settings
from app.models import Entitlement, Payment, StoreOrder, StorePurchase, Purchase
from app.payments import app_store

APP_ID = 1234567890
BUNDLE = "com.arcanasense.app"
LEAF_OID, INTERMEDIATE_OID = "1.2.840.113635.100.6.11.1", "1.2.840.113635.100.6.2.1"


def certificate(name, key, issuer_name, issuer_key, ca, oid=None):
    now = dt.datetime.now(dt.timezone.utc)
    builder = (x509.CertificateBuilder()
               .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)]))
               .issuer_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, issuer_name)]))
               .public_key(key.public_key()).serial_number(x509.random_serial_number())
               .not_valid_before(now - dt.timedelta(days=1)).not_valid_after(now + dt.timedelta(days=30))
               .add_extension(x509.BasicConstraints(ca=ca, path_length=None), critical=True)
               .add_extension(x509.KeyUsage(digital_signature=not ca, content_commitment=False, key_encipherment=False,
                                            data_encipherment=False, key_agreement=False, key_cert_sign=ca, crl_sign=ca,
                                            encipher_only=False, decipher_only=False), critical=True)
               .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
               .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(issuer_key.public_key()), critical=False))
    if oid:
        builder = builder.add_extension(x509.UnrecognizedExtension(x509.ObjectIdentifier(oid), b"\x05\x00"), critical=False)
    return builder.sign(issuer_key, hashes.SHA256())


class Signer:
    # a chain shaped as Apple's: root → intermediate → leaf with Apple's two certificate markers
    def __init__(self):
        root_key, middle_key, self.key = (ec.generate_private_key(ec.SECP256R1()) for _ in range(3))
        self.root = certificate("Test Root", root_key, "Test Root", root_key, True)
        middle = certificate("Test WWDR", middle_key, "Test Root", root_key, True, INTERMEDIATE_OID)
        leaf = certificate("Test StoreKit", self.key, "Test WWDR", middle_key, False, LEAF_OID)
        self.x5c = [base64.b64encode(c.public_bytes(serialization.Encoding.DER)).decode() for c in (leaf, middle, self.root)]

    def sign(self, payload):
        return jwt.encode(payload, self.key, algorithm="ES256", headers={"x5c": self.x5c})


@pytest.fixture
def apple(monkeypatch):
    signer = Signer()
    monkeypatch.setattr(settings, "google_play_mock", False)
    monkeypatch.setattr(settings, "google_play_enabled", False)
    monkeypatch.setattr(settings, "app_store_enabled", True)
    monkeypatch.setattr(settings, "app_store_app_apple_id", APP_ID)
    monkeypatch.setattr(settings, "app_store_online_checks", False)
    monkeypatch.setattr(settings, "app_store_xcode", False)
    monkeypatch.setattr(app_store, "roots", lambda: [signer.root.public_bytes(serialization.Encoding.DER)])
    app_store._verifier.cache_clear()
    yield signer
    app_store._verifier.cache_clear()


def now_ms(days=0):
    return int((time.time() + days * 86400) * 1000)


def transaction(token, product="single", environment="Production", original=None, **extra):
    tid = extra.pop("transactionId", str(uuid.uuid4().int)[:15])
    subscription = product == "month"
    return {"transactionId": tid, "originalTransactionId": original or tid, "bundleId": BUNDLE, "productId": product,
            "purchaseDate": now_ms(), "originalPurchaseDate": now_ms(), "quantity": 1, "inAppOwnershipType": "PURCHASED",
            "type": "Auto-Renewable Subscription" if subscription else "Consumable", "appAccountToken": token,
            "signedDate": now_ms(), "environment": environment, "transactionReason": "PURCHASE", "storefront": "RUS",
            "storefrontId": "143469", "price": 499000, "currency": "RUB",
            **({"expiresDate": now_ms(90), "subscriptionGroupIdentifier": "21000000"} if subscription else {}), **extra}


def order(client, headers, sku="single", birth="1987-06-14"):
    body = {"product_id": sku, "store": "apple"}
    if sku == "single":
        body["inputs"] = {"birth": birth, "sex": "f"}
    response = client.post("/api/mobile/billing/orders", headers=headers, json=body)
    assert response.status_code == 200, response.text
    return response.json()


def verify(client, headers, signed, sku="single", **extra):
    return client.post("/api/mobile/billing/verify", headers=headers,
                       json={"product_id": sku, "purchase_token": signed, "store": "apple", **extra})


def notice(signer, kind, signed_transaction, signed_renewal=None, notification_id=None):
    data = {"appAppleId": APP_ID, "bundleId": BUNDLE, "environment": "Production", "signedTransactionInfo": signed_transaction}
    if signed_renewal:
        data["signedRenewalInfo"] = signed_renewal
    return signer.sign({"notificationType": kind, "notificationUUID": notification_id or str(uuid.uuid4()),
                        "data": data, "version": "2.0", "signedDate": now_ms()})


def test_an_app_store_purchase_is_checked_by_apples_signature_and_bound_to_its_order(client, auth, db, apple):
    headers, stranger = auth(), auth("other@example.ru")
    assert client.get("/api/mobile/billing/status?store=apple", headers=headers).json()["provider"] == "app_store"
    assert client.get("/api/mobile/billing/status", headers=headers).json()["provider"] is None
    checkout = order(client, headers)
    assert checkout["provider"] == "app_store" and checkout["app_account_token"] == str(uuid.UUID(checkout["order_id"][:32]))
    signed = apple.sign(transaction(checkout["app_account_token"]))
    assert verify(client, stranger, signed).status_code == 409
    answer = verify(client, headers, signed)
    assert answer.status_code == 200, answer.text
    assert answer.json()["access"] is True and answer.json()["state"] == "purchased" and answer.json()["finalized"] is True
    assert verify(client, headers, signed).json()["order_id"] == checkout["order_id"]
    play_order = db.get(StoreOrder, checkout["order_id"])
    assert db.scalar(select(Payment.provider).where(Payment.purchase_id == play_order.purchase_id)) == "app_store"
    assert db.scalar(select(Entitlement.note).where(Entitlement.purchase_id == play_order.purchase_id)) == "App Store"
    assert db.get(Purchase, play_order.purchase_id).channel == "app_store"
    assert db.scalar(select(StorePurchase.token).where(StorePurchase.order_id == play_order.id)).startswith("apple:")

    other = order(client, headers, birth="1990-01-01")
    assert verify(client, headers, apple.sign(transaction(str(uuid.uuid4())))).status_code == 409
    assert verify(client, headers, apple.sign(transaction(other["app_account_token"], product="pair"))).status_code == 409
    assert verify(client, headers, apple.sign(transaction(other["app_account_token"], bundleId="com.other.app"))).status_code == 400
    head, body, tail = apple.sign(transaction(other["app_account_token"])).split(".")
    forged = apple.sign(transaction(other["app_account_token"], price=1)).split(".")[1]
    assert verify(client, headers, ".".join((head, forged, tail))).status_code == 400
    assert verify(client, headers, Signer().sign(transaction(other["app_account_token"]))).status_code == 400
    assert verify(client, headers, "not-a-jws").status_code == 400
    assert db.scalar(select(StorePurchase.id).where(StorePurchase.order_id == other["order_id"])) is None


def test_sandbox_is_accepted_xcode_only_on_a_stand_and_production_needs_the_app_id(client, auth, monkeypatch, apple):
    headers = auth()
    sandbox = order(client, headers)
    assert verify(client, headers, apple.sign(transaction(sandbox["app_account_token"], environment="Sandbox"))).json()["access"]
    local = order(client, headers, birth="1990-01-01")
    # Xcode's StoreKit file signs with its own key: no chain to verify, so it is a stand's switch alone
    def xcode(checkout):
        return jwt.encode(transaction(checkout["app_account_token"], environment="Xcode", transactionId="0"),
                          ec.generate_private_key(ec.SECP256R1()), algorithm="ES256")
    assert verify(client, headers, xcode(local)).status_code == 400
    monkeypatch.setattr(settings, "app_store_xcode", True)
    assert verify(client, headers, xcode(local)).json()["access"] is True
    # Xcode numbers its transactions from 0 again after a reset of its StoreKit file
    again = order(client, headers, birth="1992-03-03")
    assert verify(client, headers, xcode(again)).json()["access"] is True
    monkeypatch.setattr(settings, "app_env", "production")
    assert app_store.xcode() is False
    monkeypatch.setattr(settings, "app_env", "local")
    monkeypatch.setattr(settings, "app_store_app_apple_id", None)
    production = order(client, headers, birth="1991-02-02")
    assert verify(client, headers, apple.sign(transaction(production["app_account_token"]))).status_code == 400


def test_a_subscription_renews_stops_renewing_and_is_refunded_through_apples_notifications(client, auth, db, apple):
    headers = auth()
    checkout = order(client, headers, "month")
    first = transaction(checkout["app_account_token"], "month", transactionId="1000", expiresDate=now_ms(30))
    answer = verify(client, headers, apple.sign(first), "month").json()
    assert (answer["state"], answer["access"], answer["auto_renewing"]) == ("active", True, True)

    renewed = transaction(checkout["app_account_token"], "month", original="1000", transactionId="1001", expiresDate=now_ms(120))
    once = notice(apple, "DID_RENEW", apple.sign(renewed))
    assert client.post("/api/mobile/billing/app-store", json={"signedPayload": once}).json() == {"ok": True}
    assert client.post("/api/mobile/billing/app-store", json={"signedPayload": once}).json()["duplicate"] is True
    receipt = client.get("/api/mobile/billing/status?store=apple", headers=headers).json()["subscriptions"][0]
    assert receipt["expires_at"][:10] == dt.datetime.fromtimestamp(renewed["expiresDate"] / 1000, dt.timezone.utc).date().isoformat()

    # a restore that brings the older renewal does not shorten the period
    restored = client.post("/api/mobile/billing/restore", headers=headers, json={"store": "apple", "purchases": [
        {"product_id": "month", "purchase_token": apple.sign(first), "store": "apple"}]}).json()
    assert restored["failed"] == 0 and restored["items"][0]["expires_at"] == receipt["expires_at"]

    off = apple.sign({"originalTransactionId": "1000", "autoRenewProductId": "month", "productId": "month",
                      "autoRenewStatus": 0, "signedDate": now_ms(), "environment": "Production"})
    client.post("/api/mobile/billing/app-store", json={"signedPayload": notice(apple, "DID_CHANGE_RENEWAL_STATUS", apple.sign(renewed), off)})
    receipt = client.get("/api/mobile/billing/status?store=apple", headers=headers).json()["subscriptions"][0]
    assert (receipt["state"], receipt["access"], receipt["auto_renewing"]) == ("canceled", True, False)

    refunded = {**renewed, "revocationDate": now_ms(), "revocationReason": 0}
    client.post("/api/mobile/billing/app-store", json={"signedPayload": notice(apple, "REFUND", apple.sign(refunded))})
    receipt = client.get("/api/mobile/billing/status?store=apple", headers=headers).json()["subscriptions"][0]
    assert (receipt["state"], receipt["access"]) == ("refunded", False)
    right = db.scalar(select(Entitlement).where(Entitlement.purchase_id == db.get(StoreOrder, checkout["order_id"]).purchase_id))
    assert right.revoked_at is not None


def test_a_notification_must_be_apples_and_an_unknown_purchase_waits_for_the_app(client, auth, apple):
    headers = auth()
    checkout = order(client, headers, "month")
    signed = apple.sign(transaction(checkout["app_account_token"], "month"))
    forged = Signer()
    assert client.post("/api/mobile/billing/app-store", json={"signedPayload": notice(forged, "DID_RENEW", forged.sign(
        transaction(checkout["app_account_token"], "month")))}).status_code == 400
    assert client.post("/api/mobile/billing/app-store", json={"signedPayload": notice(apple, "SUBSCRIBED", signed)}).json() == {"ok": True}
    assert client.get("/api/mobile/billing/status?store=apple", headers=headers).json()["subscriptions"] == []
    assert verify(client, headers, signed, "month").json()["access"] is True


def test_deletion_tells_an_app_store_subscriber_to_turn_renewal_off_on_the_iphone(client, auth, db, monkeypatch, apple):
    sent = []
    monkeypatch.setattr(mail, "send", lambda to, subject, body: sent.append(body) or True)
    headers = auth()
    checkout = order(client, headers, "month")
    verify(client, headers, apple.sign(transaction(checkout["app_account_token"], "month")), "month")
    sent.clear()
    deleted = client.post("/api/mobile/account/delete", headers=headers, json={"current_password": "secret123"})
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["deletion"]["renewal_cancellation"] == "complete"
    assert "Подписку App Store отключите на iPhone" in sent[-1] and "Google Play" not in sent[-1]
    assert db.scalar(select(StorePurchase.cancellation_pending)) is False


def test_an_individual_order_is_paid_through_the_app_store_as_through_the_bank(client, auth, db, apple):
    from app.models import IndividualReading, Notification
    headers = auth("buyer@example.ru")
    terms = client.get("/api/individual-orders/terms?store=app_store", headers=headers).json()
    assert terms["payable"] is True and terms["store"] == "app_store" and terms["max_order"] == 5
    body = {"email": "buyer@example.ru", "persons": [{"birth": "1992-08-12", "sex": "f"}],
            "readings": [{"kind": "personal", "who": [0]}], "question": "",
            "snapshots": {"personal_0": {"matrix": {"day": 4}, "sections": []}}, "expected_total": 1990}
    started = client.post("/api/individual-orders/store?store=app_store", headers=headers, json=body)
    assert started.status_code == 200, started.text
    checkout = started.json()
    assert checkout["provider"] == "app_store" and checkout["product_id"] == "individual_1990"
    signed = apple.sign(transaction(checkout["app_account_token"], product="individual_1990", transactionId="2000000001",
                                    price=28990, currency="USD"))
    for _ in range(2):
        paid = verify(client, headers, signed, sku="individual_1990")
        assert paid.status_code == 200, paid.text
        assert paid.json()["access"] is True and paid.json()["reading_id"] is None
    order_row = db.get(StoreOrder, checkout["order_id"])
    purchase = db.get(Purchase, order_row.purchase_id)
    assert purchase.paid_at is not None and purchase.channel == "app_store"
    # what the buyer paid comes with Apple's transaction (milliunits): the order and the admin's letter carry it
    assert (purchase.amount, purchase.currency) == (2899, "USD")
    from app import notifications
    letter = db.scalar(select(Notification).where(Notification.type == notifications.ADMIN_TYPE))
    assert "28.99 USD · цена заказа 1990 ₽" in notifications.render(letter, "ru")["text"]
    assert db.scalar(select(Payment.external_id).where(Payment.purchase_id == purchase.id)).startswith("as-")
    assert len(db.scalars(select(IndividualReading).where(IndividualReading.purchase_id == purchase.id)).all()) == 1
    assert len(db.scalars(select(Notification).where(Notification.type == "individual_order_accepted")).all()) == 1
    # Apple refunds it: the order is marked refunded, the written request stays for the admin to decide
    refund = apple.sign(transaction(checkout["app_account_token"], product="individual_1990", transactionId="2000000001",
                                    revocationDate=now_ms(), revocationReason=0))
    assert client.post("/api/mobile/billing/app-store", json={"signedPayload": notice(apple, "REFUND", refund)}).status_code == 200
    db.expire_all()
    assert db.get(Purchase, purchase.id).refunded_at is not None
    assert len(db.scalars(select(IndividualReading).where(IndividualReading.purchase_id == purchase.id)).all()) == 1
