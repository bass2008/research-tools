from __future__ import annotations

import logging
import sys

OURS = ("arcana", "app", "errors", "monitor", "admin", "audit", "geo", "visits")


def setup() -> None:
    # uvicorn configures only its own loggers: ours fell to Python's last-resort handler, which drops INFO
    # and prints WARNING without time, level or name
    root = logging.getLogger()
    if any(getattr(h, "arcana", False) for h in root.handlers):
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.arcana = True
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root.addHandler(handler)
    root.setLevel(logging.WARNING)
    for name in OURS:
        logging.getLogger(name).setLevel(logging.INFO)
    # its retry warnings print the request path, and Google Play's paths carry purchase tokens
    logging.getLogger("urllib3").setLevel(logging.ERROR)
