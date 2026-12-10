from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from ..config import settings
from ..i18n import current_locale
from .base import Outcome, PaymentError, PaymentUrls, Started, Update

# InvId is an integer, so our order id travels as a custom field
ORDER_FIELD = "Shp_order"
# OpStateExt State.Code in the words models.Payment.state and sweep.SETTLED already know
STATES = {"5": "STARTED", "10": "CANCELED", "20": "HOLD", "50": "RECEIVED", "60": "REFUNDED",
          "80": "SUSPENDED", "100": "PAID"}
# NEW also covers OpStateExt Result.Code 3: the buyer has not opened the payment page yet
OPEN = ("NEW", "STARTED")
NAME_LIMIT = 128
# Robokassa: up to 100 chars, no special characters
DESCRIPTION = {"ru": "Матрица судьбы, персональный разбор по дате рождения",
               "en": "Destiny matrix, a personal reading by date of birth"}


def outcome_of(status: str) -> Outcome:
    if status in ("RECEIVED", "PAID"):
        return Outcome.PAID
    if status == "REFUNDED":
        return Outcome.REFUNDED
    if status == "CANCELED":
        return Outcome.FAILED
    return Outcome.PENDING


def money(kopecks: int) -> str:
    return f"{kopecks // 100}.{kopecks % 100:02d}"


def invoice_id(order_id: str) -> int:
    from . import payment_id_of
    # our payment id stays readable in Robokassa's cabinet; the tail keeps InvId unique after a test base is wiped
    head = payment_id_of(order_id) or 0
    return head * 1_000_000 + secrets.randbelow(1_000_000)


def receipt(kopecks: int) -> str:
    body = {"sno": settings.robokassa_sno, "items": [{
        "name": settings.tbank_item_name[:NAME_LIMIT],
        "quantity": 1,
        "sum": round(kopecks / 100, 2),
        "payment_method": settings.tbank_payment_method,
        "payment_object": settings.tbank_payment_object,
        "tax": settings.tbank_vat,
    }]}
    return urllib.parse.quote(json.dumps(body, ensure_ascii=False, separators=(",", ":")), safe="")


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _child(node: ET.Element | None, name: str) -> ET.Element | None:
    if node is None:
        return None
    return next((c for c in node if _local(c.tag) == name), None)


def _text(node: ET.Element | None, *path: str) -> str:
    for name in path:
        node = _child(node, name)
    return (node.text or "").strip() if node is not None else ""


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


class Robokassa:
    name = "robokassa"

    def enabled(self) -> bool:
        return bool(settings.robokassa_enabled and settings.robokassa_login
                    and settings.robokassa_password1 and settings.robokassa_password2)

    def sign(self, base: str) -> str:
        return hashlib.new(settings.robokassa_hash, base.encode()).hexdigest()

    def start(self, order_id: str, amount: int, title: str, email: str | None, *, urls: PaymentUrls) -> Started:
        login, out_sum, inv = settings.robokassa_login, money(amount), str(invoice_id(order_id))
        locale = "en" if current_locale() == "en" else "ru"
        fields = {"MerchantLogin": login, "OutSum": out_sum, "InvId": inv,
                  "Description": DESCRIPTION[locale], "Culture": locale}
        if email:
            fields["Email"] = email
        modifiers = []
        if settings.robokassa_receipt:
            fields["Receipt"] = receipt(amount)
            modifiers.append(fields["Receipt"])
        returns = {"SuccessUrl2": urls.success, "SuccessUrl2Method": "GET",
                   "FailUrl2": urls.fail, "FailUrl2Method": "GET"}
        fields.update(returns)
        modifiers += returns.values()
        if settings.robokassa_test:
            fields["IsTest"] = "1"
        fields[ORDER_FIELD] = order_id
        fields["SignatureValue"] = self.sign(":".join(
            [login, out_sum, inv, *modifiers, settings.robokassa_password1, f"{ORDER_FIELD}={order_id}"]))
        return Started(external_id=inv, pay_url=f"{settings.robokassa_pay_url}?{urllib.parse.urlencode(fields)}",
                       status="NEW")

    def reusable(self, status: str) -> bool:
        return status in OPEN

    def unsubmitted(self, status: str) -> bool:
        return status in OPEN

    def _operation(self, invoice: str) -> tuple[str, str, str]:
        # test operations are never returned here: in test mode only the notification confirms payment
        login = settings.robokassa_login
        query = urllib.parse.urlencode({"MerchantLogin": login, "InvoiceID": invoice,
                                        "Signature": self.sign(f"{login}:{invoice}:{settings.robokassa_password2}")})
        root = ET.fromstring(self._call(f"{settings.robokassa_state_url}?{query}", None, "OpStateExt"))
        code = _text(root, "Result", "Code")
        if code == "3":
            return "NEW", "", ""
        if code != "0":
            raise PaymentError(f"OpStateExt: код {code} {_text(root, 'Result', 'Description')}".strip(),
                               key="pay.gateway_rejected", code=code or "—")
        fields = _child(root, "UserFields")
        order = next((_text(f, "Value") for f in (fields if fields is not None else [])
                      if _text(f, "Name").lower() in (ORDER_FIELD.lower(), "order")), "")
        state = _text(root, "State", "Code")
        return STATES.get(state, f"STATE_{state}"), _text(root, "Info", "OpKey"), order

    def state(self, external_id: str) -> Update:
        status, _, order = self._operation(external_id)
        return Update(external_id=external_id, order_id=order or None, outcome=outcome_of(status), status=status)

    def cancel(self, external_id: str) -> Update:
        status, op_key, order = self._operation(external_id)
        if status in OPEN:
            # nothing was charged: there is no invoice to call off on Robokassa's side
            return Update(external_id=external_id, order_id=order or None, outcome=Outcome.CANCELED, status="CANCELED")
        if outcome_of(status) != Outcome.PAID or not op_key:
            raise PaymentError(f"Робокасса: возврат в состоянии {status} невозможен", key="admin.cancel_unavailable")
        if not settings.robokassa_password3:
            raise PaymentError("Робокасса: API возвратов не подключено (нет пароля №3)", key="admin.cancel_unavailable")
        head = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
        body = _b64(json.dumps({"OpKey": op_key}, separators=(",", ":")).encode())
        mac = hmac.new(settings.robokassa_password3.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest()
        raw = self._call(settings.robokassa_refund_url, json.dumps(f"{head}.{body}.{_b64(mac)}"), "Refund")
        try:
            answer = json.loads(raw)
        except ValueError:
            answer = None
        if not isinstance(answer, dict):
            raise PaymentError(f"Refund: Робокасса ответила не JSON ({str(raw)[:80]!r})", key="pay.gateway_unavailable")
        if not answer.get("success"):
            raise PaymentError(f"Refund: {answer.get('message')}", key="pay.gateway_rejected",
                               code=answer.get("message") or "—")
        return Update(external_id=external_id, order_id=order or None, outcome=Outcome.REFUNDED, status="REFUNDED")

    def read_notification(self, body: dict) -> Update:
        out_sum, invoice, given = (str(body.get(k) or "") for k in ("OutSum", "InvId", "SignatureValue"))
        shp = [f"{k}={body[k]}" for k in sorted(body) if k.lower().startswith("shp_")]
        expected = self.sign(":".join([out_sum, invoice, settings.robokassa_password2, *shp]))
        if not (out_sum and invoice and given) or not hmac.compare_digest(expected.lower(), given.lower()):
            raise PaymentError("подпись уведомления не совпала", key="pay.invalid_signature")
        # ResultURL is only called for a successful payment
        order = next((str(v) for k, v in body.items() if k.lower() == ORDER_FIELD.lower()), "")
        return Update(external_id=invoice, order_id=order or None,
                      outcome=Outcome.PAID, status="PAID")

    def notification_reply(self, update: Update) -> str | None:
        return f"OK{update.external_id}"

    def _call(self, url: str, payload: str | None, method: str) -> str:
        request = urllib.request.Request(url, data=payload.encode() if payload is not None else None,
                                         headers={"Content-Type": "application/json"} if payload is not None else {})
        try:
            with urllib.request.urlopen(request, timeout=settings.robokassa_timeout_seconds) as resp:
                return resp.read().decode()
        except urllib.error.HTTPError as exc:
            raise PaymentError(f"{method}: Робокасса ответила {exc.code}", key="pay.gateway_http", code=exc.code) from exc
        except OSError as exc:
            raise PaymentError(f"{method}: Робокасса недоступна ({exc})", key="pay.gateway_unavailable") from exc
