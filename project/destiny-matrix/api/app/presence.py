"""Кто сейчас на сайте: онлайн целиком живёт в памяти, пульсы приходят раз в 45 секунд.

Визиты сайта и «последний раз на сайте» — `site_visits` (`api/app/site_visits.py`); окно приложения здесь отдельное
число, сайт или приложение решает `api/app/client.py`.
"""
from __future__ import annotations

import re
import threading
import time

WINDOW = 90            # столько секунд отметка считается свежей: пульс раз в 45 с плюс запас
LIMIT = 5_000          # больше одновременных гостей не ждём; предел держит память конечной

ROBOT = re.compile(r"bot|crawler|spider|headless|phantom|curl|wget|python-requests|go-http|scan",
                   re.I)

_lock = threading.Lock()
# kind: site, app (the app's window, apart from the site's people) or robot
_seen: dict[tuple[str, str], tuple[float, str, str, str]] = {}


def touch(visitor: str, path: str, agent: str = "", now: float | None = None,
          tab: str | None = None, app: bool = False) -> None:
    stamp = time.time() if now is None else now
    # the app's window: time there is the app's (api/app/client.py decides it), its launches are in app_visits
    kind = "robot" if ROBOT.search(agent) else "app" if app else "site"
    # Старый клиент не присылает tab: его visitor раньше был уникален как раз для вкладки.
    key = (visitor, tab or visitor)
    with _lock:
        if len(_seen) >= LIMIT and key not in _seen:
            _drop_stale(stamp)
            if len(_seen) >= LIMIT:
                return
        _seen[key] = (stamp, path[:200], kind, visitor)


def _drop_stale(now: float) -> None:
    for key in [k for k, (seen, _, _, _) in _seen.items() if now - seen > WINDOW]:
        _seen.pop(key, None)


def _fresh(now: float | None = None) -> list[tuple[float, str, str, str]]:
    stamp = time.time() if now is None else now
    with _lock:
        _drop_stale(stamp)
        return list(_seen.values())


def online(now: float | None = None) -> int:
    return len({visitor for _, _, kind, visitor in _fresh(now) if kind == "site"})


def tabs(now: float | None = None) -> int:
    return sum(1 for _, _, kind, _ in _fresh(now) if kind == "site")


def robots(now: float | None = None) -> int:
    return len({visitor for _, _, kind, visitor in _fresh(now) if kind == "robot"})


def app(now: float | None = None) -> int:
    return len({visitor for _, _, kind, visitor in _fresh(now) if kind == "app"})


def pages(now: float | None = None, top: int = 5) -> list[dict]:
    counts: dict[str, tuple[set[str], int]] = {}
    for _, path, kind, visitor in _fresh(now):
        if kind == "site":
            people, opened = counts.setdefault(path, (set(), 0))
            people.add(visitor)
            counts[path] = (people, opened + 1)
    best = sorted(counts.items(), key=lambda kv: (-kv[1][1], kv[0]))[:top]
    return [
        {"path": path, "people": len(people), "tabs": opened}
        for path, (people, opened) in best
    ]


def forget() -> None:
    with _lock:
        _seen.clear()
