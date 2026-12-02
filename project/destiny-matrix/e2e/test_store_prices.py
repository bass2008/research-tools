# Лендинг индивидуального в сборке магазина показывает цены магазина, а не рубли (docs/mobile-google.md «Товары»):
# приложение здесь — скрипт, который отвечает на запрос цен, как тестовый магазин.
from __future__ import annotations

import re

from conftest import BASE

APP = """
window.ReactNativeWebView = { postMessage(raw) {
  const m = JSON.parse(raw);
  if (m.type !== 'arcana-store-prices-request') return;
  const out = {};
  for (const sku of m.skus) {
    const eur = sku === 'single' ? 5 : sku === 'month' ? 8 : Math.round(Number(sku.split('_')[1]) / 78);
    out[sku] = { price: eur, currency: 'EUR', display: '€' + eur + '.00' };
  }
  setTimeout(() => { window.__arcanaStorePrices = Object.assign(window.__arcanaStorePrices || {}, out);
    window.dispatchEvent(new Event('arcana-store-prices')); }, 50);
} };
"""


def landing_text(browser, agent: str) -> str:
    context = browser.new_context(user_agent=agent)
    page = context.new_page()
    page.add_init_script(APP)
    page.goto(f"{BASE}/ru/individual", wait_until="networkidle")
    page.wait_for_timeout(1500)
    text = page.inner_text("main")
    context.close()
    return text


def test_a_store_window_shows_the_stores_prices_and_no_roubles(browser):
    text = landing_text(browser, "Mozilla/5.0 (Linux; Android 15) ArcanaSenseApp/1 ArcanaSenseGooglePlay")
    assert "₽" not in text and "…" not in text
    assert {"€26.00", "€38.00", "€46.00", "€8.00"} <= set(re.findall(r"€\d+\.\d\d", text))


def test_the_site_keeps_its_rouble_prices(browser):
    text = landing_text(browser, "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0")
    assert "1 990 ₽" in text and "€" not in text


def test_a_store_window_never_flashes_rouble_prices_while_the_terms_load(browser):
    import time
    context = browser.new_context(user_agent="Mozilla/5.0 (iPhone) ArcanaSenseApp/1 ArcanaSenseAppStore")
    # the terms answer late: the page knows the store from its window's mark and waits for the store's prices
    context.route("**/api/individual-orders/terms*", lambda route: (time.sleep(3), route.continue_()))
    page = context.new_page()
    page.goto(f"{BASE}/ru/individual", wait_until="domcontentloaded")
    page.wait_for_selector("main")
    page.wait_for_timeout(800)
    early = page.inner_text("main")
    context.close()
    assert "₽" not in early
