from __future__ import annotations

from . import monitor, notifications, visit_batch


def startup() -> None:
    monitor.start()
    visit_batch.start()
    notifications.start()
