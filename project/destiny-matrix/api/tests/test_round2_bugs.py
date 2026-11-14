"""Регрессия на дефект второго прогона, который видно по ответу api."""
from __future__ import annotations

import pytest

pytestmark = pytest.mark.bug


def test_c5_second_date_is_saved_without_purchase(client):
    """C5. Отказ по лимиту больше не нужен: кабинет хранит любое число дат (Decision 36)."""
    registered = client.post("/api/auth/register",
                             json={"email": "c5@example.ru", "password": "1234"})
    assert registered.status_code == 200, registered.text
    headers = {"Authorization": f"Bearer {registered.json()['token']}"}

    first = client.post("/api/matrices", json={"birth": "1990-01-01", "sex": "f"}, headers=headers)
    second = client.post("/api/matrices", json={"birth": "1991-02-02", "sex": "m"}, headers=headers)
    assert first.status_code == 200 and second.status_code == 200, second.text
    assert second.json()["unlocked"] is False
