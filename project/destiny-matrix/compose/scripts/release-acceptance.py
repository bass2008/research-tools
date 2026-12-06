import datetime
import json
import os
import re
import subprocess
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "e2e"))
os.environ["E2E_URL"] = "https://test.arcana-sense.ru"
import flows  # noqa: E402
from conftest import _credentials  # noqa: E402
from playwright.sync_api import expect, sync_playwright  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "reports" / f"release-{datetime.date.today()}")
SHOTS = OUT / "acceptance-shots"
SHOTS.mkdir(parents=True, exist_ok=True)
RU, COM = "https://test.arcana-sense.ru", "https://test.arcana-sense.com"
commit = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip()
email = f"accept-{uuid.uuid4().hex[:8]}@example.ru"
ADMIN_PASSWORD = subprocess.run(["ssh", "-o", "BatchMode=yes", "root@45.80.130.166",
                                 "grep '^ADMIN_PASSWORD=' /srv/arcana/.env.test | cut -d= -f2-"],
                                capture_output=True, text=True).stdout.strip().strip("'\"")
results = []


def check(name, fn):
    try:
        note = fn() or ""
        results.append({"check": name, "ok": True, "note": note})
        print("PASS", name, note, flush=True)
    except Exception as e:  # noqa: BLE001
        results.append({"check": name, "ok": False, "note": f"{type(e).__name__}: {str(e)[:300]}"})
        print("FAIL", name, type(e).__name__, str(e)[:300], flush=True)


def enter_today_date(page, base):
    page.goto(f"{base}/today", wait_until="domcontentloaded")
    page.locator("#today #fd").fill("31")
    page.locator("#today #fm").select_option("3")
    page.locator("#today #fy").fill("1993")
    page.locator("#today #dform button[type=submit]").click()
    page.locator("#today #cap h2").wait_for(timeout=30_000)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    cred = {**_credentials(), "send": "always"}

    def ctx(width=1360, locale="ru-RU"):
        c = browser.new_context(http_credentials=cred, viewport={"width": width, "height": 950}, locale=locale)
        c.set_default_timeout(25_000)
        return c

    def version():
        out = []
        for base in (RU, COM):
            p = ctx().new_page()
            p.goto(f"{base}/version/current.txt")
            text = p.inner_text("body")
            assert f"test-{commit}" in text, text
            out.append(base.split("//")[1])
            p.context.close()
        return ", ".join(out) + f" → test-{commit}"
    check("версия на обоих доменах", version)

    def today_personal():
        notes = []
        for base, width in ((RU, 1360), (RU, 390), (COM, 390)):
            c = ctx(width, "en-US" if base == COM else "ru-RU"); p = c.page if hasattr(c, "page") else c.new_page()
            enter_today_date(p, base)
            cap = p.locator("#today #cap")
            expect(cap.locator(".cap-step")).to_be_visible()
            expect(cap.locator(".cap-body")).to_be_hidden()
            cap.locator(".cap-step").click()
            expect(cap.locator(".cap-body")).to_be_visible()
            cap.locator("[data-toggle=day]").click()
            expect(cap.locator(".cap-body")).to_be_hidden()
            expect(p.locator("#today #dayCard")).to_have_count(0)
            expect(p.locator("#today #pointCard")).to_be_visible()
            month = p.locator("#today #monthCard")
            month.locator(".chev").click()
            expect(month.locator(".rc-body")).to_be_visible()
            p.screenshot(path=str(SHOTS / f"today-{base.split('.')[-1]}-{width}.png"))
            notes.append(f"{base.split('//')[1]} {width}")
            c.close()
        return "свёрнутая карточка дня, стрелки, точка, месяц: " + "; ".join(notes)
    check("«Сегодня»: личный режим", today_personal)

    def today_pair():
        c = ctx(390); p = c.new_page()
        enter_today_date(p, RU)
        p.locator("#today .modetabs a[data-mode=pair]").click()
        for i, name in enumerate(("Александра", "Константин", "Мама", "Папа", "Сестра"), 1):
            p.locator("#today [data-act=add-open]").first.click()
            form = p.locator("#today form[data-form=person]")
            form.locator("[name=name]").press_sequentially(name, delay=100)
            form.locator("[name=d]").press_sequentially(str(i), delay=100)
            form.locator("[name=m]").select_option("2")
            form.locator("[name=y]").press_sequentially(str(1980 + i), delay=100)
            people = p.locator("#today .person:not(.add):not(.slot)")
            before = people.count()
            form.locator("button[type=submit]").click()
            try:
                expect(people).to_have_count(before + 1)
            except AssertionError:
                p.screenshot(path=str(SHOTS / f"today-pair-fail-{i}.png"))
                raise AssertionError(f"после «{name}»: {p.locator('#today .person .pname').all_inner_texts()}")
        expect(p.locator("#today [data-act=add-open]")).to_have_count(0)
        widths = p.locator("#today .pname").evaluate_all("els => els.map(e => [e.textContent, e.scrollWidth <= e.clientWidth])")
        assert all(ok for _, ok in widths), widths
        p.screenshot(path=str(SHOTS / "today-pair-390.png"))
        c.close()
        return "5 близких, «+ Добавить» скрыт, длинные имена не обрезаны"
    check("«Сегодня»: совместимость и лимит 5", today_pair)

    def today_pick_pair():
        c = ctx(390); p = c.new_page()
        enter_today_date(p, RU)
        p.locator("#today .modetabs a[data-mode=pair]").click()
        text = p.inner_text("#today")
        assert "ваш день и дни близких" not in text and "и ваш день сегодня" not in text, "заголовок над датой вернулся"
        for i, name in enumerate(("Аня", "Борис"), 1):
            p.locator("#today [data-act=add-open]").first.click()
            form = p.locator("#today form[data-form=person]")
            form.locator("[name=name]").press_sequentially(name, delay=100)
            form.locator("[name=d]").press_sequentially(str(10 + i), delay=100)
            form.locator("[name=m]").select_option("4")
            form.locator("[name=y]").press_sequentially(str(1990 + i), delay=100)
            form.locator("button[type=submit]").click()
            expect(p.locator("#today .person", has_text=name)).to_be_visible()
            if i == 1:
                expect(p.locator("#today .person.is-sel")).to_have_count(0)
        expect(p.locator("#today .person.is-sel")).to_have_count(2)
        p.locator("#today .person", has_text="Аня").click()
        p.locator("#today .person", has_text="Борис").click()
        expect(p.locator("#today .person.is-sel")).to_have_count(2)
        expect(p.locator("#today .person.is-sel", has_text="Аня")).to_have_count(1)
        expect(p.locator("#today #pd-h")).to_have_text("Аня и Борис")
        p.screenshot(path=str(SHOTS / "today-pick-pair-390.png"), full_page=True)
        c.close()
        return "без заголовка; двое — без выделения, трое — выделены двое; пара «Аня и Борис» без «Я»"
    check("«Сегодня»: выбор пары", today_pick_pair)

    def encyclopedia_short_toc():
        out = []
        for base, path, short in ((RU, "/encyclopedia/chakra/sahasrara", "Что такое Сахасрара"), (COM, "/encyclopedia/arcanum/13", None)):
            p = ctx().new_page()
            p.goto(base + path, wait_until="domcontentloaded")
            heads = p.locator("h2[data-toc]").evaluate_all("els => els.map(e => [e.dataset.toc, e.textContent.trim()])")
            labelled = [(toc, h2) for toc, h2 in heads if toc]
            assert labelled, f"нет коротких имён на {path}"
            assert all(len(toc) <= 32 and len(toc) < len(h2) for toc, h2 in labelled), labelled[:3]
            if short:
                assert any(toc == short for toc, _ in labelled), labelled[:3]
                expect(p.locator(".enc-toc").first).to_contain_text(short)
            out.append(f"{base.split('.')[-1]}{path}: {len(labelled)} из {len(heads)}")
            p.context.close()
        return "; ".join(out)
    check("энциклопедия: короткие имена в оглавлении", encyclopedia_short_toc)

    def offer_and_register():
        p = ctx().new_page()
        p.goto(f"{RU}/terms", wait_until="domcontentloaded")
        assert "Индивидуальный разбор" in p.inner_text("main")
        p.goto(f"{RU}/register", wait_until="domcontentloaded")
        expect(p.get_by_test_id("register-forgot")).to_be_visible()
        p.context.close()
        return "оферта с индивидуальным разбором; ссылка «Восстановить» в регистрации"
    check("оферта и регистрация", offer_and_register)

    def app_return():
        import urllib.request
        user, password = cred["username"], cred["password"]
        class Keep(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k): return None
        auth = urllib.request.HTTPPasswordMgrWithDefaultRealm(); auth.add_password(None, RU, user, password)
        opener = urllib.request.build_opener(urllib.request.HTTPBasicAuthHandler(auth), Keep)
        try:
            opener.open(f"{RU}/api/payments/app-return?order=arcana-7-0123abcd&outcome=done")
            raise AssertionError("нет перенаправления")
        except urllib.error.HTTPError as e:
            assert e.code == 302 and e.headers["Location"] == "arcanasense://pay/done?order=arcana-7-0123abcd", (e.code, e.headers.get("Location"))
        return "302 → arcanasense://pay/done"
    check("возврат из банка в приложение", app_return)

    # the app's check of a stand: open without the test password, only «ok»
    def ping():
        import urllib.request
        out = []
        for base in (RU, COM):
            with urllib.request.urlopen(f"{base}/api/health/ping", timeout=20) as r:
                body = json.loads(r.read())
                assert r.status == 200 and body == {"ok": True}, (base, r.status, body)
            out.append(f"{base.split('//')[1]}: 200 ok без пароля")
        return "; ".join(out)
    check("health/ping на обоих доменах", ping)

    def letter_links(address, since):
        logs = subprocess.run(["ssh", "-o", "BatchMode=yes", "root@45.80.130.166", f"docker logs arcana-test-api-1 --since {since}"],
                              capture_output=True, text=True)
        lines = (logs.stdout + logs.stderr).splitlines()
        links, mine = [], False
        for line in lines:
            if "почта не настроена" in line:
                mine = f"→ {address}" in line
            elif mine:
                links += re.findall(r"https://test\.arcana-sense\.ru/\S+", line)
        return links

    def signup_and_letter_links():
        since = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        address = f"accept-signup-{uuid.uuid4().hex[:8]}@example.ru"
        g = ctx(390); gp = g.new_page()
        gp.goto(f"{RU}/register", wait_until="domcontentloaded")
        gp.get_by_test_id("auth-email").fill(address)
        gp.get_by_test_id("auth-password").fill("accept-123")
        expect(gp.get_by_test_id("auth-accept")).to_be_visible()
        gp.get_by_test_id("auth-submit").click()
        expect(gp.get_by_test_id("signup-sent")).to_contain_text(address)
        gp.screenshot(path=str(SHOTS / "signup-sent-390.png"))
        g.close()
        signup = next(l for l in letter_links(address, since) if "kind=signup" in l)
        notes = []
        for name, link in (("регистрация", signup), ("«Аккаунт создан»", None)):
            if link is None:
                link = next(l for l in letter_links(address, since) if "login=" in l)
            o = ctx(390); op = o.new_page()
            op.goto(link, wait_until="domcontentloaded")
            expect(op.locator(".cabinet-heading")).to_be_visible(timeout=30_000)
            expect(op.locator("main").get_by_test_id("account-email")).to_have_text(address)
            assert "login=" not in op.url and "token=" not in op.url, op.url
            op.screenshot(path=str(SHOTS / f"letter-{'signup' if name == 'регистрация' else 'login'}-390.png"))
            notes.append(f"{name} → {op.url.split('test.arcana-sense.ru')[1]}")
            o.close()
        return f"{address}: экран «Подтвердите почту»; " + "; ".join(notes) + " — вход в чистом браузере"
    check("регистрация по письму и вход по ссылке из письма", signup_and_letter_links)

    c = ctx(); page = c.new_page()

    def cabinet_unlimited():
        flows.register(page, email)
        ids = []
        for d, m, y in ((5, 5, 1985), (6, 6, 1986), (7, 7, 1987)):
            flows.calculate(page, d, m, y)
            flows.save_current(page)
        ids = flows.matrix_ids(page)
        assert len(ids) >= 3, ids
        return f"{email}: 3 матрицы без покупки сохранены, в кабинете {len(ids)}"
    check("вход, регистрация и кабинет без лимита", cabinet_unlimited)

    def pair_save_and_page():
        page.goto(f"{RU}/compatibility", wait_until="domcontentloaded")
        from test_pair import calc_pair
        calc_pair(page, a="1993-03-31", b="1990-10-10", an="Сергей", bn="Оля")
        page.get_by_test_id("pair-save").click()
        page.wait_for_timeout(2500)
        flows.account(page)
        card = page.locator("[data-testid=matrices-list] li", has_text="10 октября 1990").first
        expect(card).to_be_visible()
        card.get_by_role("link", name=re.compile(r"^Открыть")).click()
        page.wait_for_url(re.compile(r"/readings/\d+$"))
        expect(page.locator("h1")).to_be_visible()
        return page.url.split("test.arcana-sense.ru")[1]
    check("пара: сохранение и страница пары", pair_save_and_page)

    def pair_names_and_profile():
        flows.account(page)
        card = page.locator("[data-testid=matrices-list] li", has_text="10 октября 1990").first
        card.get_by_test_id("rename-pair").click()
        card.get_by_test_id("pair-name-a").fill("Серёжа")
        card.get_by_test_id("pair-name-b").fill("Ольга")
        card.get_by_test_id("pair-names-save").click()
        expect(card).to_contain_text("Серёжа")
        expect(card).to_contain_text("Ольга")
        page.goto(f"{RU}/account?tab=profile", wait_until="domcontentloaded")
        expect(page.get_by_test_id("profile-my-date")).to_be_visible()
        expect(page.get_by_test_id("profile-language")).to_be_visible()
        page.screenshot(path=str(SHOTS / "profile-1360.png"), full_page=True)
        return "имена партнёров изменены в кабинете; в профиле «Моя дата» и язык"
    check("кабинет: имена пары и профиль", pair_names_and_profile)

    def report_without_local_date():
        flows.account(page)
        page.evaluate("() => { localStorage.removeItem('destiny.birth'); sessionStorage.clear(); }")
        card = page.locator("[data-testid=matrices-list] li", has_text="5 мая 1985").first
        card.get_by_role("link", name=re.compile(r"^Открыть")).click()
        page.wait_for_url(re.compile(r"/(report|matrices/\d+)"))
        page.wait_for_timeout(1500)
        expect(page.locator("h1")).to_be_visible()
        assert "5 мая 1985" in page.inner_text("main") or "05.05.1985" in page.inner_text("main")
        return page.url.split("test.arcana-sense.ru")[1]
    check("отчёт из кабинета без даты в браузере", report_without_local_date)

    def examples():
        out = []
        for base, slug, h in ((RU, "personal", "Пример матрицы судьбы"), (COM, "child", "child"), (RU, "child", "детской")):
            p = ctx().new_page()
            p.goto(f"{base}/matrix/individual-example/{slug}", wait_until="domcontentloaded")
            title = p.title()
            assert h.lower() in title.lower(), title
            expect(p.locator("h1")).to_be_visible()
            out.append(f"{base.split('.')[-1]}/{slug}: «{title[:60]}»")
            p.context.close()
        p = ctx().new_page()
        p.goto(f"{RU}/matrix/example", wait_until="domcontentloaded")
        robots = p.locator('meta[name="robots"]').get_attribute("content") or ""
        assert "noindex" in robots, robots
        out.append("/matrix/example noindex")
        p.context.close()
        return "; ".join(out)
    check("примеры разборов", examples)

    def to_bank_form():
        g = ctx(); gp = g.new_page()
        flows.calculate(gp, 9, 9, 1999)
        flows.open_pay(gp)
        flows.pay_on_bank_form_start(gp, f"accept-bank-{uuid.uuid4().hex[:6]}@example.ru")
        gp.wait_for_url(re.compile(r"pay\.tbank|securepay"), timeout=60_000)
        url = gp.url.split("?")[0]
        g.close()
        return url
    check("покупка до формы банка", to_bank_form)

    # /pay: automatic cards and a strip to ?for=all, which adds the gold individual section (docs/payments.md)
    def pay_page():
        out = []
        p = ctx().new_page()
        sets = '[data-testid="iset-one"], [data-testid="iset-selfYear"], [data-testid="iset-couple"]'
        for base, lang in ((RU, "ru"), (COM, "en")):
            for q, want in (("", ["single", "pair", "month"]), ("?for=personal", ["single", "month"]),
                            ("?for=pair", ["pair", "month"]), ("?for=all", ["single", "pair", "month"])):
                p.goto(f"{base}/{lang}/pay{q}", wait_until="networkidle")
                got = p.locator('[data-testid^="plan-"]').evaluate_all("e => e.map(x => x.dataset.testid.slice(5))")
                assert got == want, (base, q, got)
                strip = p.get_by_test_id("pay-individual-strip").locator('a[href$="/pay?for=all#individual"]').count()
                if q == "?for=all":
                    assert strip == 0, (base, q)
                    html = p.request.get(f"{base}/{lang}/pay?for=all").text()
                    assert not re.search(r"(мой|my|Год|Year) 0\b", html), (base, "год 0 в HTML сервера")
                    expect(p.get_by_test_id("individual-offer")).to_be_visible()
                    expect(p.get_by_test_id("individual-compare")).to_be_visible()
                    assert p.get_by_test_id("individual-offer").locator(sets).count() == 3, (base, q)
                else:
                    assert strip == 1, (base, q)
                    assert p.locator("#order").count() == 0, (base, q)
            out.append(f"{base.split('//')[1]}/{lang}/pay: 3/2/2 карточки и строка; for=all — карточки, золотой раздел, сравнение")
        p.goto(f"{RU}/ru/individual", wait_until="networkidle")
        expect(p.get_by_test_id("buy-top")).to_have_attribute("href", re.compile(r"/pay\?for=all$"))
        expect(p.get_by_test_id("ihero-order")).to_be_visible()
        assert p.locator(sets).count() == 3
        out.append("лендинг: «Купить» → /pay?for=all, три набора")
        p.goto(f"{RU}/ru/pay?personal=1&year=1&y=2027#order", wait_until="networkidle")
        assert "/ru/individual?personal=1&year=1&y=2027" in p.url, p.url
        p.wait_for_selector('#order input[name="lp-set"][value="selfYear"]:checked')
        out.append("старая ссылка /pay?…#order → форма лендинга")
        p.context.close()
        return "; ".join(out)
    check("/pay: автоматические, строка на for=all; for=all — золотой раздел", pay_page)

    def arcana_titles():
        p = ctx().new_page()
        p.goto(f"{RU}/ru/encyclopedia/arcanum/7", wait_until="domcontentloaded")
        title = p.title()
        assert title.startswith("7 аркан в матрице судьбы"), title
        p.context.close()
        return title
    check("новые title статей арканов", arcana_titles)
    c.close()

    def admin():
        a = ctx(); p = a.new_page()
        flows.login(p, "snborodaenko@mail.ru", ADMIN_PASSWORD)
        p.goto(f"{RU}/admin", wait_until="domcontentloaded")
        expect(p.get_by_test_id("admin-users")).to_be_visible(timeout=30_000)
        row = p.locator("[data-testid=admin-user-row]", has_text=email).first
        expect(row).to_be_visible()
        # the headings are capitalised by CSS: read the markup's text, not the rendered one
        heads = p.get_by_test_id("admin-users").locator("thead").text_content()
        assert "На сайте" in heads and "В приложении" in heads, heads
        expect(row.get_by_test_id("user-seen-app")).to_be_visible()
        sources = p.get_by_test_id("audit-source").all_inner_texts()
        assert "сайт" in sources, sources[:5]
        actions = p.get_by_test_id("audit-action").all_inner_texts()
        raw = [a for a in actions if re.fullmatch(r"[a-z_]+", a)]
        assert actions and not raw, f"журнал показывает события кодом: {raw}"
        row.get_by_test_id("user-actions").click()
        p.get_by_test_id("action-details").click()
        expect(p.get_by_test_id("user-details-dialog")).to_contain_text("Индивидуальных оплачено", timeout=30_000)
        p.keyboard.press("Escape")
        expect(p.get_by_test_id("user-details-dialog")).to_have_count(0)
        row.get_by_test_id("user-actions").click()
        p.get_by_test_id("action-visits").click()
        visits = p.get_by_test_id("user-visits-dialog")
        # one table of site and app visits since 06.12.2026: loaded = its header or the empty-list line
        expect(visits).to_contain_text(re.compile("Где|Визитов пока нет"), timeout=30_000)
        visits.get_by_role("button", name="Закрыть", exact=True).click()
        expect(visits).to_have_count(0)
        # an unnamed reading's default title is «Матрица <дата>»: the label must not repeat the date after it
        p.goto(f"{RU}/admin?tab=payments", wait_until="domcontentloaded")
        # the admin loads every payment at once: 6–12 s on the test server, past 30 s while the acceptance loads it
        expect(p.get_by_test_id("payment-target").first).to_be_visible(timeout=90_000)
        targets = p.get_by_test_id("payment-target").all_inner_texts()
        twice = [t for t in targets if re.fullmatch(r"(.+?), \S+ · Матрица \1", t)]
        assert not twice, f"дата в подписи платежа дважды: {twice[:3]}"
        a.close()
        return (f"админка открывается, новый пользователь в списке, колонки «На сайте» и «В приложении», «Сведения» "
                f"закрываются по Escape, «Визиты» открываются и закрываются; журнал безопасности: источник и "
                f"подпись события у {len(sources)} строк; подписи {len(targets)} платежей без повтора даты")
    def vk_sign_in():
        # real VK refuses headless browsers and needs the owner's account: the release relies on the e2e stand-in
        # (docs/vk-id-sign-in.md); here only the buttons and the link to VK with its way back
        out = []
        for base, lang in ((RU, "ru"), (COM, "en")):
            c = ctx(390); p = c.new_page()
            for form in ("login", "register"):
                p.goto(f"{base}/{lang}/{form}", wait_until="domcontentloaded")
                expect(p.get_by_test_id("vk-signin-vk")).to_be_visible(timeout=30_000)
                expect(p.get_by_test_id("vk-signin-mail")).to_be_visible()
                expect(p.get_by_test_id("auth-accept")).to_be_visible()
            start = p.evaluate("""() => fetch('/api/auth/vk/start', {method: 'POST', headers: {'content-type': 'application/json'},
                body: JSON.stringify({back: '/account', deletion: '/account', from: '/login'})}).then(async r => [r.status, await r.json()])""")
            assert start[0] == 200 and start[1]["url"].startswith("https://id.vk.ru/authorize?"), start
            assert start[1]["params"]["client_id"] == "54915116", start[1]["params"]
            assert start[1]["params"]["redirect_uri"] == f"{base}/api/auth/vk/callback", start[1]["params"]
            p.screenshot(path=str(SHOTS / f"vk-{lang}-register-390.png"))
            head = p.request.get(f"{base}/{lang}/vk-data", max_redirects=0)
            assert "noindex" in (head.headers.get("x-robots-tag") or ""), head.headers
            out.append(f"{base.split('//')[1]}: кнопки VK и Mail.ru, строка согласия, start → {start[1]['params']['redirect_uri']}")
            c.close()
        return "; ".join(out)
    check("вход через VK ID: кнопки, start, /vk-data закрыт", vk_sign_in)

    def visitor_country():
        # docs/user-country-ip.md: the country is named where it decides, and nginx owns X-Real-IP
        out = []
        for base in (RU, COM):
            c = ctx(390); p = c.new_page()
            plain = p.request.get(f"{base}/api/auth/google/config")
            forged = p.request.get(f"{base}/api/auth/google/config", headers={"X-Real-IP": "8.8.8.8"})
            pulse = p.request.post(f"{base}/api/pulse", data={"visitor": "acceptance-country", "path": "/"})
            country = plain.headers.get("x-arcana-country")
            # a public address always has a country: "unknown" means the base is missing on the server
            assert plain.ok and re.fullmatch(r"[A-Z]{2}", country or ""), (plain.status, plain.headers)
            assert forged.headers.get("x-arcana-country") == country, "страну подменили заголовком X-Real-IP"
            assert pulse.ok and pulse.headers.get("x-arcana-country") == country, pulse.headers
            # /tariffs orders payment methods by country, so it names the country too
            assert p.request.get(f"{base}/api/tariffs").headers.get("x-arcana-country") == country
            if country == "RU":
                assert plain.json()["enabled"] is False, plain.json()
            out.append(f"{base.split('//')[1]}: {country}, Google enabled={plain.json()['enabled']}")
            c.close()
        return "; ".join(out)
    check("страна по IP: заголовок на config и pulse, X-Real-IP не подделать", visitor_country)

    check("админка", admin)

    def individual_address():
        # PDF here comes from the browser shared with prod, so its A4 sheets are checked on prod after release.
        a = ctx(); p = a.new_page()
        flows.login(p, "snborodaenko@mail.ru", ADMIN_PASSWORD)
        sample = json.load(open(ROOT / "web/content/individual-examples/personal.json"))
        same = {"Origin": RU}
        uid = p.request.get(f"{RU}/api/auth/me").json()["user"]["id"]
        made = p.request.post(f"{RU}/api/admin/individual-readings", headers=same, data={
            "userId": uid, "kind": "personal", "inputs": sample["inputs"], "locale": "ru",
            "comment": "приёмка релиза", "automatic_reading": {"matrix": sample["matrix"]}})
        assert made.ok, made.text()[:200]
        rid = made.json()["id"]
        assert p.request.post(f"{RU}/api/admin/individual-readings/{rid}/article", headers=same, data=sample["article"]).ok
        done = p.request.post(f"{RU}/api/admin/individual-readings/{rid}/approve", headers=same, data={}).json()
        guid = done["public_id"]
        p.goto(f"{RU}/admin?tab=individual", wait_until="domcontentloaded")
        expect(p.locator('[role="tab"]')).to_have_count(6)
        expect(p.get_by_role("tab", name="Мобильное")).to_be_visible()
        expect(p.locator(f'tr[data-individual-id="{rid}"]').get_by_test_id("individual-download-link")).to_have_text("Скопировать ссылку")
        a.close()
        g = ctx(); gp = g.new_page()
        gp.goto(f"{RU}/matrix/individual/{guid}", wait_until="domcontentloaded")
        expect(gp.get_by_test_id("save-pdf")).to_be_visible(timeout=30_000)
        short = gp.request.get(f"{RU}/pdf/{guid}", max_redirects=0, timeout=180_000)
        assert short.status == 302, short.status
        gp.goto(f"{RU}/matrix/individual/{rid}", wait_until="domcontentloaded")
        gp.wait_for_url(re.compile(r"/login"), timeout=30_000)
        g.close()
        return f"разбор {rid}: адрес открывается без входа с «Скачать PDF», /pdf/ → 302, номер без входа ведёт на вход; в админке 6 вкладок с «Мобильным» и «Скопировать ссылку»"
    check("индивидуальный разбор по адресу", individual_address)

    browser.close()

json.dump(results, open(OUT / "test-acceptance.json", "w"), ensure_ascii=False, indent=1)
print(f"\n{sum(r['ok'] for r in results)} из {len(results)}")
