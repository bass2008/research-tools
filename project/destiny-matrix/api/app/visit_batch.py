from __future__ import annotations

import logging
import threading
import time

from . import app_launches, site_visits
from .config import settings

log = logging.getLogger("visits")
_thread_lock = threading.Lock()
_thread: threading.Thread | None = None


def flush_all(session_factory=None) -> None:
    """Site visits and app launches together: one batch every half hour and one when the api stops."""
    for name, flush in (("визиты сайта", site_visits.flush), ("запуски приложения", app_launches.flush)):
        try:
            flush(session_factory)
        except Exception:  # noqa: BLE001 — one side failing must not keep the other in memory
            log.exception("%s не записаны; повторим со следующим пакетом", name)


def _loop() -> None:
    while True:
        time.sleep(settings.presence_flush_seconds)
        flush_all()


def start() -> threading.Thread:
    global _thread
    with _thread_lock:
        if _thread is None or not _thread.is_alive():
            _thread = threading.Thread(target=_loop, name="visit-batch", daemon=True)
            _thread.start()
            log.info("визиты сайта и запуски приложения пишутся в базу каждые %s с", settings.presence_flush_seconds)
        return _thread
