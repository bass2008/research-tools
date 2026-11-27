"""New Year 2026–27 layer: the design and the sale switch independently, nothing shows when both are off."""
import pytest
from playwright.sync_api import expect

from conftest import BASE, REMOTE, _api_command


def flags(design: int, sale: int) -> None:
    done = _api_command(["python", "-c",
                         "from app.db import SessionLocal; from app.models import Price\n"
                         "with SessionLocal() as db:\n"
                         f"    db.merge(Price(id='newyear_design', type='newyear_flag', value={design}))\n"
                         f"    db.merge(Price(id='newyear_sale', type='newyear_flag', value={sale}))\n"
                         "    db.commit()"])
    assert done.returncode == 0, done.stderr


@pytest.fixture
def switched():
    yield flags
    flags(0, 0)


@pytest.mark.skipif(REMOTE, reason="Switches the flags in the local stand's database")
def test_sale_and_design_switch_independently(page, switched):
    switched(1, 1)
    page.goto(BASE + "/ru/pay")
    expect(page.locator("[data-testid=ny-sale-line]")).to_be_visible()
    # the crossed price stands both in the plan card and in the form's price: the card's is the promise here
    expect(page.locator("[data-testid=plan-single] [data-testid=ny-was-single]")).to_have_text("390 ₽")
    expect(page.locator("[data-testid=plan-single]")).to_contain_text("250")
    expect(page.locator("html")).to_have_attribute("data-ny-design", "")

    switched(1, 0)
    page.goto(BASE + "/ru/pay")
    expect(page.locator("html")).to_have_attribute("data-ny-design", "")
    expect(page.locator("[data-testid=plan-single]")).to_contain_text("390")
    expect(page.locator("[data-testid=ny-sale-line]")).to_have_count(0)

    switched(0, 0)
    page.goto(BASE + "/ru/pay")
    expect(page.locator("[data-testid=plan-single]")).to_contain_text("390")
    assert page.evaluate("document.documentElement.hasAttribute('data-ny-design')") is False
