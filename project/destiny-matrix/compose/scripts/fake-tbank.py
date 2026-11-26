#!/usr/bin/env python3
# A T-Bank stand-in for the local stand (docs/t-bank-test-ac.md «Фальшивый банк»): Init, GetState and Cancel of the
# acquiring API, a payment page with «pay», «pay and stay» (the buyer closes the app at once) and «decline», and the
# signed notification the real bank sends. Its pages live on the home network, so a phone returns from them to the stand
# (the real bank's public page is refused that by Chrome).
#   TBANK_PASSWORD=… python3 compose/scripts/fake-tbank.py [--port 8021] [--public http://192.168.0.95:8021]
import argparse
import hashlib
import html
import itertools
import json
import os
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

PAYMENTS: dict[str, dict] = {}
NEXT = itertools.count(7_000_000)
LOCK = threading.Lock()


def text(value) -> str:
    return ("true" if value else "false") if isinstance(value, bool) else str(value)


# the same Token as api/app/payments/tbank.py: root fields, the password added, values joined in key order
def token(fields: dict, password: str) -> str:
    flat = {k: v for k, v in fields.items() if v is not None and not isinstance(v, (dict, list)) and k != "Token"}
    flat["Password"] = password
    return hashlib.sha256("".join(text(flat[k]) for k in sorted(flat)).encode()).hexdigest()


def notify(payment: dict, password: str) -> str:
    body = {"TerminalKey": payment["terminal"], "OrderId": payment["order"], "Success": payment["status"] == "CONFIRMED",
            "Status": payment["status"], "PaymentId": int(payment["id"]), "ErrorCode": "0" if payment["status"] == "CONFIRMED" else "1051",
            "Amount": payment["amount"], "CardId": 1, "Pan": "430000******0777", "ExpDate": "1230"}
    body["Token"] = token(body, password)
    request = urllib.request.Request(payment["notification"], data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=20) as answer:
            return f"{answer.status} {answer.read().decode()[:80]}"
    except Exception as exc:                                        # noqa: BLE001
        return f"не доставлено: {exc}"


def handler(password: str, public: str):
    class Bank(BaseHTTPRequestHandler):
        def reply(self, code: int, body: str, kind="application/json", headers=None):
            data = body.encode()
            self.send_response(code)
            self.send_header("Content-Type", f"{kind}; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            for key, value in (headers or {}).items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            if self.path.startswith("/v2/"):
                return self.api(self.path[4:], json.loads(raw or b"{}"))
            parts = self.path.strip("/").split("/")
            if len(parts) == 3 and parts[0] == "pay" and parts[1] in PAYMENTS:
                return self.choose(PAYMENTS[parts[1]], parts[2])
            self.reply(404, "{}")

        def api(self, method: str, body: dict):
            if token(body, password) != body.get("Token"):
                return self.reply(200, json.dumps({"Success": False, "ErrorCode": "204", "Message": "Неверный токен"}))
            if method == "Init":
                with LOCK:
                    pid = str(next(NEXT))
                    PAYMENTS[pid] = {"id": pid, "terminal": body["TerminalKey"], "order": body["OrderId"], "amount": body["Amount"],
                                     "status": "NEW", "notification": body.get("NotificationURL"),
                                     "success": body.get("SuccessURL"), "fail": body.get("FailURL")}
                print(f"Init {body['OrderId']} {body['Amount'] / 100:.0f} ₽ → {pid}", flush=True)
                return self.reply(200, json.dumps({"Success": True, "ErrorCode": "0", "TerminalKey": body["TerminalKey"],
                                                   "Status": "NEW", "PaymentId": pid, "OrderId": body["OrderId"],
                                                   "Amount": body["Amount"], "PaymentURL": f"{public}/pay/{pid}"}))
            payment = PAYMENTS.get(str(body.get("PaymentId")))
            if payment is None:
                return self.reply(200, json.dumps({"Success": False, "ErrorCode": "7", "Message": "Платёж не найден"}))
            if method == "Cancel":
                payment["status"] = "REFUNDED" if payment["status"] == "CONFIRMED" else "CANCELED"
            if method in ("GetState", "Cancel"):
                return self.reply(200, json.dumps({"Success": True, "ErrorCode": "0", "Status": payment["status"],
                                                   "PaymentId": payment["id"], "OrderId": payment["order"], "Amount": payment["amount"]}))
            self.reply(200, json.dumps({"Success": False, "ErrorCode": "9999", "Message": f"Метод {method} не поддержан"}))

        def choose(self, payment: dict, action: str):
            if payment["status"] in ("NEW", "FORM_SHOWED"):
                payment["status"] = "REJECTED" if action == "decline" else "CONFIRMED"
                print(f"{payment['order']}: {payment['status']}, уведомление {notify(payment, password)}", flush=True)
            if action == "stay":
                return self.reply(200, "<meta name=viewport content='width=device-width'><h2>Оплачено</h2>"
                                       "<p>Вкладку можно закрыть.</p>", "text/html")
            target = payment["fail"] if payment["status"] == "REJECTED" else payment["success"]
            self.reply(303, "", "text/html", {"Location": target})

        def do_GET(self):
            parts = self.path.strip("/").split("/")
            payment = PAYMENTS.get(parts[1]) if len(parts) == 2 and parts[0] == "pay" else None
            if payment is None:
                return self.reply(404, "<h2>Нет такого платежа</h2>", "text/html")
            if payment["status"] == "NEW":
                payment["status"] = "FORM_SHOWED"
            button = lambda action, label: (f"<form method=post action='/pay/{payment['id']}/{action}'>"
                                            f"<button style='font-size:20px;padding:14px;width:100%;margin:8px 0' "
                                            f"id={action}>{label}</button></form>")
            self.reply(200, "<meta name=viewport content='width=device-width'><title>Фальшивый банк</title>"
                            f"<h2>Фальшивый банк</h2><p>Заказ {html.escape(payment['order'])} · {payment['amount'] / 100:.0f} ₽</p>"
                            + button("pay", "Оплатить") + button("stay", "Оплатить и остаться")
                            + button("decline", "Отказ"), "text/html")

        def log_message(self, *_):
            pass
    return Bank


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--port", type=int, default=8021)
    args.add_argument("--public", default="http://192.168.0.95:8021")
    options = args.parse_args()
    password = os.environ.get("TBANK_PASSWORD", "")
    if not password:
        raise SystemExit("нужен TBANK_PASSWORD — тот же, что у API стенда")
    print(f"фальшивый банк: {options.public} (API {options.public}/v2)", flush=True)
    ThreadingHTTPServer(("0.0.0.0", options.port), handler(password, options.public.rstrip("/"))).serve_forever()
