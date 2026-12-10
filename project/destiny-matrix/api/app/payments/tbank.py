"""Т-Банк, сценарий nonPCI: карту принимает форма банка.

Подпись считается по корневым полям запроса: значения сортируются по ключам, склеиваются и
хешируются SHA-256. Вложенные объекты (DATA, Receipt) в подпись не входят.
"""
from __future__ import annotations

import hashlib
import json
import urllib.error
import urllib.request

from ..config import settings
from .base import PaymentUrls, Outcome, PaymentError, Started, Update

PAID = ("AUTHORIZED", "CONFIRMED")
# ссылка на оплату ещё жива: человек либо не открывал форму, либо открыл и не доплатил
OPEN = ("NEW", "FORM_SHOWED", "AUTHORIZING", "3DS_CHECKING", "3DS_CHECKED")
# the bank's form is open or was closed: the buyer has submitted nothing yet
UNSUBMITTED = ("NEW", "FORM_SHOWED")
GIVEN_BACK = ("REFUNDED", "PARTIAL_REFUNDED", "REVERSED")
LOST = ("REJECTED", "DEADLINE_EXPIRED", "ATTEMPTS_EXPIRED", "AUTH_FAIL")

NAME_LIMIT = 128        # предел банка на название позиции в чеке


def receipt(amount: int, email: str) -> dict:
    """Состав чека одной покупки. Сумма позиций обязана совпасть с суммой платежа, поэтому позиция
    ровно одна: цена, количество 1 и итог — одно и то же число копеек. Наименование берём из
    настроек, а не из тарифа: в чек уходит предмет договора, а не название с витрины."""
    return {
        "Email": email,
        "Taxation": settings.tbank_taxation,
        "Items": [{
            "Name": settings.tbank_item_name[:NAME_LIMIT],
            "Price": amount,
            "Quantity": 1,
            "Amount": amount,
            "Tax": settings.tbank_vat,
            "PaymentObject": settings.tbank_payment_object,
            "PaymentMethod": settings.tbank_payment_method,
        }],
    }


def outcome_of(status: str) -> Outcome:
    if status in PAID:
        return Outcome.PAID
    if status in GIVEN_BACK:
        return Outcome.REFUNDED
    if status in LOST:
        return Outcome.FAILED
    if status == "CANCELED":
        return Outcome.CANCELED
    return Outcome.PENDING


class Tbank:
    name = "tbank"

    def enabled(self) -> bool:
        return bool(settings.tbank_terminal_key and settings.tbank_password)

    def token(self, fields: dict, password: str | None = None) -> str:
        flat = {k: v for k, v in fields.items()
                if v is not None and not isinstance(v, (dict, list)) and k != "Token"}
        flat["Password"] = password or settings.tbank_password
        return hashlib.sha256("".join(_text(flat[key]) for key in sorted(flat)).encode()).hexdigest()

    def call(self, method: str, payload: dict) -> dict:
        body = {"TerminalKey": settings.tbank_terminal_key, **payload}
        body["Token"] = self.token(body)
        request = urllib.request.Request(f"{settings.tbank_api_url}/{method}",
                                         data=json.dumps(body, ensure_ascii=False).encode(),
                                         headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=settings.tbank_timeout_seconds) as resp:
                raw = resp.read()
        except urllib.error.HTTPError as exc:
            raise PaymentError(f"{method}: банк ответил {exc.code}", key="pay.gateway_http", code=exc.code) from exc
        except OSError as exc:
            raise PaymentError(f"{method}: банк недоступен ({exc})", key="pay.gateway_unavailable") from exc
        # a proxy page or a broken answer is the bank failing, not a buyer's mistake: it must not fall to the 400 handler
        try:
            answer = json.loads(raw)
        except ValueError:
            answer = None
        if not isinstance(answer, dict):
            raise PaymentError(f"{method}: банк ответил не JSON ({raw[:80]!r})", key="pay.gateway_unavailable")
        if not answer.get("Success"):
            raise PaymentError(f"{method}: {answer.get('Message') or ''} "
                               f"{answer.get('Details') or ''} "
                               f"(код {answer.get('ErrorCode')})".strip(),
                               key="pay.gateway_rejected", code=answer.get("ErrorCode") or "—")
        return answer

    def start(self, order_id: str, amount: int, title: str, email: str | None, *, urls: PaymentUrls) -> Started:
        if not email:
            raise PaymentError("Init: чек не составить без адреса покупателя", key="pay.receipt_email")
        payload = {
            "Amount": amount,
            "OrderId": order_id,
            "Description": settings.tbank_order_description[:250],
            "SuccessURL": urls.success,
            "FailURL": urls.fail,
            "NotificationURL": urls.notification,
        }
        payload["DATA"] = {"Email": email}
        payload["Receipt"] = receipt(amount, email)
        answer = self.call("Init", payload)
        status = str(answer.get("Status") or "NEW")
        return Started(external_id=str(answer["PaymentId"]), pay_url=answer.get("PaymentURL"),
                       status=status, outcome=outcome_of(status))

    def reusable(self, status: str) -> bool:
        return status in OPEN

    def unsubmitted(self, status: str) -> bool:
        return status in UNSUBMITTED

    def state(self, external_id: str) -> Update:
        answer = self.call("GetState", {"PaymentId": external_id})
        return self._update(answer)

    def cancel(self, external_id: str) -> Update:
        answer = self.call("Cancel", {"PaymentId": external_id})
        return self._update(answer, fallback="REVERSED")

    def read_notification(self, body: dict) -> Update:
        given = str(body.get("Token") or "")
        fields = {k: v for k, v in body.items() if k != "Token"}
        if not given or self.token(fields) != given:
            raise PaymentError("подпись уведомления не совпала", key="pay.invalid_signature")
        return self._update(body)

    def _update(self, answer: dict, fallback: str = "") -> Update:
        status = str(answer.get("Status") or fallback)
        return Update(external_id=str(answer.get("PaymentId") or "") or None,
                      order_id=str(answer.get("OrderId") or "") or None,
                      outcome=outcome_of(status), status=status)


def _text(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)
