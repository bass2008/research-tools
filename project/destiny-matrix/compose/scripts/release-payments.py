import datetime
import json
import os
import re
import subprocess
import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "e2e"))
os.environ.setdefault("E2E_URL", "https://test.arcana-sense.ru")

import flows  # noqa: E402
from conftest import ADMIN, BASE, _credentials  # noqa: E402
from playwright.sync_api import expect, sync_playwright  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "reports" / f"release-{datetime.date.today()}")
SHOT = OUT / "pay-shots"
SHOT.mkdir(parents=True, exist_ok=True)
HOST, API = "root@45.80.130.166", "arcana-test-api-1"
COM = BASE.replace(".ru", ".com")
PWD = "release-123"
AUTH = {**_credentials(), "send": "always"}
tag = uuid.uuid4().hex[:5]
started = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
results, buyers = [], {}


def ssh(cmd: str) -> str:
    return subprocess.run(["ssh", "-o", "BatchMode=yes", HOST, cmd], capture_output=True, text=True).stdout


def mail_for(name: str) -> str:
    buyers[name] = f"pay-{tag}-{name}@example.com"
    return buyers[name]


def record(name, amount, ok, note=""):
    results.append({"combo": name, "amount": amount, "ok": ok, "note": note})
    print(("ok   " if ok else "FAIL ") + f"{name} · {amount} — {note}", flush=True)


def paybox(page) -> str:
    page.wait_for_selector(".paybox", timeout=60_000)
    page.wait_for_timeout(2500)
    return page.locator(".paybox").first.inner_text().replace("\n", " ")[:160]


def bank(page, card=flows.GOOD_CARD):
    flows.pay_on_bank_form(page, card)
    return page.url


def order_on_landing(page, email, set_key, kind=None, second_year=None, signed_in=False):
    page.goto(f"{BASE}/ru/individual#order", wait_until="networkidle")
    page.wait_for_selector("#order input[name=lp-set]", timeout=30_000)
    page.wait_for_timeout(1500)
    page.locator(f'#order input[name="lp-set"][value="{set_key}"]').check(force=True)
    page.wait_for_timeout(500)
    if kind is not None:
        page.locator("#order .iset-kinds button").nth(kind).click()
        page.wait_for_timeout(400)
    if second_year:
        page.locator("#lp-p1-y").select_option(second_year)
    if not signed_in:
        page.get_by_test_id("iorder-email").fill(email)
        page.get_by_test_id("iorder-password").fill(PWD)
    expect(page.get_by_test_id("iorder-terms")).to_be_visible()
    total = page.get_by_test_id("iorder-submit").inner_text().replace("\n", " ")
    page.get_by_test_id("iorder-submit").click()
    return total


def submit_form(page, email):
    page.wait_for_selector("#order input[name=lp-set]", timeout=30_000)
    page.wait_for_timeout(1200)
    page.get_by_test_id("iorder-email").fill(email)
    page.get_by_test_id("iorder-password").fill(PWD)
    expect(page.get_by_test_id("iorder-terms")).to_be_visible()
    total = page.get_by_test_id("iorder-submit").inner_text().replace("\n", " ")
    page.get_by_test_id("iorder-submit").click()
    return total


def can_login(b, email) -> bool:
    c = b.new_context(http_credentials=AUTH)
    pg = c.new_page()
    pg.goto(f"{BASE}/ru/login")
    pg.get_by_test_id("auth-email").fill(email)
    pg.get_by_test_id("auth-password").fill(PWD)
    pg.get_by_test_id("auth-submit").click()
    try:
        pg.wait_for_selector(".cabinet-heading", timeout=30_000)
        return True
    except Exception:
        return False
    finally:
        c.close()


# every payment is a request to the bank and a row in its cabinet: by default only the bank's own part
# (docs/release-process.md, «Оплаты на тестовом контуре»); COMBOS=all runs every combination
COMBOS = os.environ.get("COMBOS", "8,13")
ONLY = set() if COMBOS == "all" else {int(x) for x in COMBOS.split(",") if x}
step = [0]


def run(name, amount, fn, b):
    step[0] += 1
    if ONLY and step[0] not in ONLY:
        return
    c = b.new_context(http_credentials=AUTH, viewport={"width": 1360, "height": 900})
    c.route("**/*", lambda r: r.abort() if any(x in r.request.url for x in ("mc.yandex", "google-analytics", "googletagmanager")) else r.continue_())
    page = c.new_page()
    try:
        ok, note = fn(page)
        record(name, amount, ok, note)
    except Exception as e:  # one broken combination must not hide the others
        record(name, amount, False, f"{type(e).__name__} на {page.url}: {str(e)[:160]}")
    finally:
        try:
            page.screenshot(path=str(SHOT / f"{len(results):02d}.png"), full_page=False)
        except Exception:
            pass
        c.close()


notify_before = ssh("grep -c 'test.arcana-sense.ru.*POST /api/payments/notify' /var/log/nginx/access.log").strip()

with sync_playwright() as p:
    b = p.chromium.launch()

    def single(page):
        email = mail_for("single")
        flows.calculate(page, 3, 3, 1991)
        flows.open_pay(page)
        flows.pay_on_bank_form_start(page, email, PWD)
        url = bank(page)
        text = paybox(page)
        page.get_by_role("link", name="Открыть полный разбор").click()
        page.wait_for_timeout(2500)
        locked = flows.locked_sections(page)
        return "/pay/done" in url and "Доступ открыт" in text and locked == 0 and can_login(b, email), f"{url.split('?')[0]} · закрытых разделов {locked} · {text[:70]}"

    def pair(page):
        email = mail_for("pair")
        page.goto(f"{BASE}/ru/compatibility", wait_until="domcontentloaded")
        for who, (d, m, y) in (("a", (5, 9, 1990)), ("b", (21, 2, 1987))):
            page.get_by_test_id(f"pair-{who}-d").select_option(str(d))
            page.get_by_test_id(f"pair-{who}-m").select_option(str(m))
            page.get_by_test_id(f"pair-{who}-y").select_option(str(y))
        page.get_by_test_id("pair-submit").click()
        page.wait_for_timeout(1500)
        flows.open_pair_pay(page)
        flows.pay_on_bank_form_start(page, email, PWD)
        url = bank(page)
        text = paybox(page)
        return "/pay/done" in url and "Доступ открыт" in text and can_login(b, email), f"{url.split('?')[0]} · {text[:90]}"

    def month(page):
        email = mail_for("month")
        flows.calculate(page, 14, 6, 1985)
        flows.open_pay(page, "month")
        flows.pay_on_bank_form_start(page, email, PWD)
        url = bank(page)
        text = paybox(page)
        return "/pay/done" in url and ("Доступ открыт" in text or "одписк" in text) and can_login(b, email), f"{url.split('?')[0]} · {text[:90]}"

    def individual(set_key, kind=None, second_year=None, name="ind"):
        def go(page):
            email = mail_for(name)
            total = order_on_landing(page, email, set_key, kind, second_year)
            url = bank(page)
            text = paybox(page)
            return "/pay/done" in url and "Заказ принят" in text and can_login(b, email), f"кнопка «{total}» · {text[:80]}"
        return go

    # /pay sells automatic readings only; a set in an old /pay link is ordered on the landing
    def from_old_pay_link(page):
        email = mail_for("ind-pay")
        page.goto(f"{BASE}/ru/pay?personal=1&year=1&y=2027#order", wait_until="networkidle")
        landed = "/ru/individual?personal=1&year=1&y=2027" in page.url
        total = submit_form(page, email)
        url = bank(page)
        text = paybox(page)
        return landed and "/pay/done" in url and "Заказ принят" in text and can_login(b, email), f"старая ссылка → лендинг: {landed} · кнопка «{total}» · {text[:70]}"

    def decline_then_pay(page):
        email = mail_for("decline")
        flows.calculate(page, 9, 11, 1979)
        flows.open_pay(page)
        flows.pay_on_bank_form_start(page, email, PWD)
        first = bank(page, flows.BAD_CARD)
        flows.calculate(page, 9, 11, 1979)
        flows.open_pay(page)
        flows.pay_on_bank_form_start(page, email, PWD)
        second = bank(page)
        text = paybox(page)
        return "/pay/fail" in first and "/pay/done" in second and "Доступ открыт" in text, f"отказ → {first.split('?')[0]}, повтор → {second.split('?')[0]} · {text[:60]}"

    def registered_first(page):
        email = mail_for("registered")
        flows.register(page, email, PWD)
        if page.get_by_test_id("auth-submit").count():
            page.get_by_test_id("auth-submit").click()
        page.wait_for_selector(".cabinet-heading", timeout=30_000)
        flows.calculate(page, 27, 1, 1996)
        flows.open_pay(page)
        flows.pay_on_bank_form_start(page, email, PWD)
        url = bank(page)
        text = paybox(page)
        return "/pay/done" in url and "Доступ открыт" in text, f"{url.split('?')[0]} · {text[:90]}"

    def second_payment(page):
        email = buyers.get("ind-one") or os.environ["SECOND_BUYER"]
        page.goto(f"{BASE}/ru/login")
        page.get_by_test_id("auth-email").fill(email)
        page.get_by_test_id("auth-password").fill(PWD)
        page.get_by_test_id("auth-submit").click()
        page.wait_for_selector(".cabinet-heading", timeout=30_000)
        terms0 = page.request.get(f"{BASE}/api/individual-orders/terms").json()
        total = order_on_landing(page, email, "one", kind=2, signed_in=True)
        url = bank(page)
        text = paybox(page)
        page.wait_for_timeout(3000)
        terms1 = page.request.get(f"{BASE}/api/individual-orders/terms").json()
        return "/pay/done" in url and "Заказ принят" in text and terms1.get("bought") == terms0.get("bought", 0) + 1, f"кнопка «{total}» · куплено было {terms0.get('bought')}, стало {terms1.get('bought')}"

    # one bought automatic reading takes its price off once: the personal and the year of the date share it
    def third_payment(page):
        email = buyers.get("ind-one") or os.environ["SECOND_BUYER"]
        page.goto(f"{BASE}/ru/login")
        page.get_by_test_id("auth-email").fill(email)
        page.get_by_test_id("auth-password").fill(PWD)
        page.get_by_test_id("auth-submit").click()
        page.wait_for_selector(".cabinet-heading", timeout=30_000)
        total = order_on_landing(page, email, "selfYear", signed_in=True)
        url = bank(page)
        text = paybox(page)
        return "/pay/done" in url and "Заказ принят" in text and "2 600" in total.replace("\xa0", " "), f"кнопка «{total}»"

    # .com pays through the .ru connection in both languages (tools/seo/domain-migration.md, Release 2)
    def admin_session():
        c = b.new_context(http_credentials=AUTH)
        password = ssh("grep '^ADMIN_PASSWORD=' /srv/arcana/.env.test | cut -d= -f2-").strip()
        assert c.request.post(f"{COM}/api/auth/login", data={"email": ADMIN[0], "password": password}).ok
        return c

    def payments_of(admin, email):
        return [row for row in admin.request.get(f"{COM}/api/admin/payments").json()["items"] if row["email"] == email]

    def owned_of(email) -> int:
        c = b.new_context(http_credentials=AUTH)
        try:
            c.request.post(f"{COM}/api/auth/login", data={"email": email, "password": PWD})
            return c.request.get(f"{COM}/api/auth/me").json().get("owned", -1)
        finally:
            c.close()

    def com_form(page, lang, email):
        page.goto(f"{COM}/{lang}/pay/single", wait_until="networkidle")
        for part, value in (("d", "12"), ("m", "4"), ("y", "1990")):
            page.get_by_test_id(f"pay-{part}").select_option(value)
        flows.pay_on_bank_form_start(page, email, PWD)

    def com_pays(lang):
        def go(page):
            email = mail_for(f"com-{lang}")
            com_form(page, lang, email)
            url = bank(page)
            text = paybox(page)
            opened = "Доступ открыт" if lang == "ru" else "Access is open"
            return url.startswith(f"{COM}/{lang}/pay/done") and opened in text and can_login(b, email), f"{url.split('?')[0]} · {text[:80]}"
        return go

    def com_cancel(page):
        email = mail_for("com-cancel")
        com_form(page, "ru", email)
        page.wait_for_url(re.compile(r"pay\.tbank|securepay"), timeout=60_000)
        page.go_back(wait_until="domcontentloaded")
        page.wait_for_timeout(3000)
        admin = admin_session()
        rows = payments_of(admin, email)
        admin.close()
        unpaid = bool(rows) and all(row["paid_at"] is None for row in rows)
        return page.url.startswith(COM) and unpaid, f"вернулись на {page.url.split('?')[0]} · платежей {len(rows)}, состояние {[row['state'] for row in rows]}"

    # Release 2 exception to «Возвраты не делать»: a .com purchase is refunded through the shared connection
    def com_refund(page):
        email = mail_for("com-refund")
        com_form(page, "ru", email)
        url = bank(page, flows.REFUND_CARD)
        before = owned_of(email)
        admin = admin_session()
        row = next((row for row in payments_of(admin, email) if row["paid_at"]), None)
        if row is None:
            admin.close()
            return False, f"оплата не прошла: {url.split('?')[0]}"
        answer = admin.request.post(f"{COM}/api/admin/payments/{row['id']}/refund")
        time.sleep(15)
        after = next(item for item in payments_of(admin, email) if item["id"] == row["id"])
        admin.close()
        left = owned_of(email)
        ok = answer.ok and after["state"] == "refunded" and before >= 1 and left == 0
        return ok, f"возврат {answer.status} · состояние {after['state']} · куплено до {before}, после {left}"

    run("гость · разбор одной даты", "390 ₽", single, b)
    run("гость · совместимость пары", "390 ₽", pair, b)
    run("гость · подписка", "590 ₽", month, b)
    run("гость · индивидуальный, один разбор", "1 990 ₽", individual("one", kind=0, name="ind-one"), b)
    run("гость · «Я и мой год»", "2 990 ₽", individual("selfYear", name="ind-self"), b)
    run("гость · «Двое и пара»", "3 590 ₽", individual("couple", second_year="1988", name="ind-couple"), b)
    run("гость · старая ссылка /pay?…#order → «Я и мой год» на лендинге", "2 990 ₽", from_old_pay_link, b)
    run("гость · отказ картой, затем оплата", "390 ₽", decline_then_pay, b)
    run("зарегистрирован без покупок · первая оплата", "390 ₽", registered_first, b)
    run("вторая оплата того же покупателя · разбор года той же даты, скидка 390 ₽", "1 600 ₽", second_payment, b)
    run("третья оплата того же покупателя · «Я и мой год» той же даты, скидка один раз", "2 600 ₽", third_payment, b)
    run(".com/ru · разбор одной даты", "390 ₽", com_pays("ru"), b)
    run(".com/en · разбор одной даты", "390 ₽", com_pays("en"), b)
    run(".com/ru · отмена на форме банка", "—", com_cancel, b)
    if os.environ.get("REFUND") == "1":
        run(".com/ru · возврат через общее подключение", "390 ₽", com_refund, b)
    b.close()

time.sleep(20)
logs = subprocess.run(["ssh", "-o", "BatchMode=yes", HOST, f"docker logs {API} --since {started}"], capture_output=True, text=True)
lines = (logs.stdout + logs.stderr).splitlines()
mails = {name: [l.split("(почта не настроена): ", 1)[1].split(" → ")[0] for l in lines if f"→ {email}" in l and "почта не настроена" in l]
         for name, email in buyers.items()}
admin_paid = sum("Новая успешная оплата → " in l for l in lines)
notify_after = ssh("grep -c 'test.arcana-sense.ru.*POST /api/payments/notify' /var/log/nginx/access.log").strip()
notify_codes = ssh("grep 'test.arcana-sense.ru.*POST /api/payments/notify' /var/log/nginx/access.log | tail -40 | awk '{print $9}' | sort | uniq -c").strip()
summary = {"started": started, "results": results, "mails": mails, "admin_paid_mails": admin_paid,
           "notify_before": notify_before, "notify_after": notify_after, "notify_codes": notify_codes, "buyers": buyers}
(OUT / "payments.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2))
print(json.dumps({k: v for k, v in summary.items() if k != "results"}, ensure_ascii=False, indent=1))
print("PAYMENTS DONE", sum(r["ok"] for r in results), "из", len(results), flush=True)
