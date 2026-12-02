# Условия покупок в магазинах приложений (tools/mobile/task-14.md): открытая страница без входа на обоих доменах и
# языках, на неё ведут оферта ИП и политика — этого требуют карточки Google Play и App Store.
from __future__ import annotations

import re

import pytest
import requests

from conftest import BASE, GATE

LOCAL = re.match(r"^http://(localhost|127\.0\.0\.1):\d+$", BASE)
# the local stand serves .ru as localhost and .com as 127.0.0.1; a deployed stand has one host
ORIGINS = [BASE.replace("127.0.0.1", "localhost"), BASE.replace("localhost", "127.0.0.1")] if LOCAL else [BASE]
TITLES = {"ru": "Условия покупок в магазинах приложений", "en": "App store purchase terms"}


@pytest.mark.parametrize("origin", ORIGINS)
@pytest.mark.parametrize("lang", ["ru", "en"])
def test_the_app_store_terms_open_without_signing_in(origin, lang):
    page = requests.get(f"{origin}/{lang}/app-purchase-terms", timeout=30, auth=GATE)
    assert page.status_code == 200
    assert TITLES[lang] in page.text and "€26" not in page.text and "€77" in page.text and "App Store" in page.text
    for path in ("/terms", "/privacy"):
        assert f'href="/{lang}/app-purchase-terms"' in requests.get(f"{origin}/{lang}{path}", timeout=30, auth=GATE).text, path
