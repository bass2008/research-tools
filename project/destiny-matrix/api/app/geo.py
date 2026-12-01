from __future__ import annotations

import ipaddress
import logging
import threading
from pathlib import Path

from fastapi import Request

from . import audit
from .config import settings

HEADER = "X-Arcana-Country"
UNKNOWN = "unknown"
DIRECTORY = Path(__file__).resolve().parent.parent / "geoip"
PATTERN = "dbip-country-lite-*.mmdb"

log = logging.getLogger("geo")
_lock = threading.Lock()
_reader = None
_opened = False


def database() -> Path | None:
    files = sorted(DIRECTORY.glob(PATTERN))
    return files[-1] if files else None


def _open():
    global _reader, _opened
    with _lock:
        if not _opened:
            path = database()
            if path is None:
                log.error("геобазы нет в %s: страна любого адреса — %s", DIRECTORY, UNKNOWN)
            else:
                import maxminddb
                # mmap: the file is mapped once and shared by API processes, lookups never read the disk
                _reader = maxminddb.open_database(str(path))
            _opened = True
    return _reader


_machine: list[str | None] = []


# local stand only: behind Docker every visitor is a private address, the machine's own one is the real location
def machine_address() -> str | None:
    with _lock:
        if not _machine:
            import urllib.request
            try:
                with urllib.request.urlopen(settings.geo_public_ip_url, timeout=3) as resp:
                    found = resp.read().decode().strip()
                _machine.append(found if ipaddress.ip_address(found).is_global else None)
            except (OSError, ValueError) as exc:
                log.warning("внешний адрес машины не узнан: %s", exc)
                _machine.append(None)
    return _machine[0]


def lookup(ip: str | None) -> str:
    try:
        address = ipaddress.ip_address(ip or "")
    except ValueError:
        return UNKNOWN
    if not address.is_global:
        if settings.geo_local_country:
            return settings.geo_local_country
        public = machine_address() if settings.geo_local_public else None
        return lookup(public) if public else UNKNOWN
    reader = _reader if _opened else _open()
    if reader is None:
        return UNKNOWN
    try:
        record = reader.get(str(address))
    except ValueError:
        return UNKNOWN
    code = ((record or {}).get("country") or {}).get("iso_code")
    return code if isinstance(code, str) and len(code) == 2 else UNKNOWN


# also marks the response: localize_request copies request.state.country into X-Arcana-Country
def country(request: Request) -> str:
    code = lookup(audit.client_ip(request))
    request.state.country = code
    return code


def russian(code: str) -> bool:
    # unknown is not Russia (owner decision 23.11.2026): every real visitor's address is in the base
    return code == "RU"
