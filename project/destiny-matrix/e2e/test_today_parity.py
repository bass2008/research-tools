import datetime as dt
import json
import os
from pathlib import Path

from playwright.sync_api import Page, expect

from conftest import BASE

# The site's «Сегодня» card texts for one fixed day; mobile/src/components/__tests__/today-parity.test.tsx
# checks that the app shows the same lines. UPDATE_TODAY_PARITY=1 rewrites the file after a deliberate change.
FIXTURE = Path(__file__).resolve().parents[1] / "mobile/src/components/__tests__/fixtures/today-site.json"
BIRTH = ("31", "3", "1993")
PEOPLE = [("Аня", "5", "2", "1996"), ("", "14", "11", "1990")]
MOMENTS = {"day": dt.datetime(2026, 11, 13, 11, 0, 0), "evening": dt.datetime(2026, 11, 13, 20, 0, 0)}
PERSONAL = {"caption": "#cap", "point": "#pointCard", "tomorrow": "#tmrw"}
PAIR = {"close": "#day", "offer": "#pair", "week": "#week .wk-det", "birthdays": "#bdays"}

LINES = """el => {
  const out = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const s = n.textContent.replace(/\\s+/g, ' ').trim();
    if (s && n.parentElement.closest('[hidden],[aria-hidden=true],style,script') === null) out.push(s);
  }
  return out;
}"""


def lines(page: Page, selector: str) -> list[str]:
    box = page.locator(f"#today {selector}")
    return box.first.evaluate(LINES) if box.count() else []


def capture(browser, moment: dt.datetime) -> dict:
    context = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    page = context.new_page()
    page.clock.install(time=moment)
    page.goto(f"{BASE}/ru/today", wait_until="domcontentloaded")
    page.locator("#today #fd").fill(BIRTH[0])
    page.locator("#today #fm").select_option(BIRTH[1])
    page.locator("#today #fy").fill(BIRTH[2])
    page.locator("#today #dform button[type=submit]").click()
    page.locator("#today #cap h2").wait_for()
    out = {f"personal.{k}": lines(page, s) for k, s in PERSONAL.items()}
    page.locator("#today .modetabs a[data-mode=pair]").click()
    for name, d, m, y in PEOPLE:
        page.locator("#today [data-act=add-open]").first.click()
        form = page.locator("#today form[data-form=person]")
        form.locator("[name=name]").fill(name)
        form.locator("[name=d]").fill(d)
        form.locator("[name=m]").select_option(m)
        form.locator("[name=y]").fill(y)
        people = page.locator("#today .person:not(.add):not(.slot)")
        before = people.count()
        form.locator("button[type=submit]").click()
        expect(people).to_have_count(before + 1)
    out.update({f"pair.{k}": lines(page, s) for k, s in PAIR.items()})
    context.close()
    return out


def test_site_cards_match_the_parity_fixture(browser):
    found = {name: capture(browser, moment) for name, moment in MOMENTS.items()}
    if os.environ.get("UPDATE_TODAY_PARITY") == "1" or not FIXTURE.exists():
        FIXTURE.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE.write_text(json.dumps(found, ensure_ascii=False, indent=1) + "\n")
    assert found == json.loads(FIXTURE.read_text())
