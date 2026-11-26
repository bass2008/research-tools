#!/usr/bin/env python3
# Refresh the IP → country base (DB-IP Country Lite) in api/geoip; docs/user-country-ip.md
import datetime as dt
import gzip
import re
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

import maxminddb

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "api" / "geoip"
DOC = ROOT / "docs" / "user-country-ip.md"
URL = "https://download.db-ip.com/free/dbip-country-lite-{month}.mmdb.gz"
CONTROL = {"77.88.8.8": "RU", "8.8.8.8": "US", "2a02:6b8::feed:0ff": "RU", "2.132.0.1": "KZ"}
MARK = re.compile(r"(<!-- geoip -->).*?(<!-- /geoip -->)", re.S)


def months(today: dt.date) -> list[str]:
    previous = today.replace(day=1) - dt.timedelta(days=1)
    return [today.strftime("%Y-%m"), previous.strftime("%Y-%m")]


def download(month: str, into: Path) -> bool:
    request = urllib.request.Request(URL.format(month=month), headers={"User-Agent": "geoip-update"})
    try:
        with urllib.request.urlopen(request, timeout=120) as answer:
            into.write_bytes(gzip.decompress(answer.read()))
        return True
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return False
        raise


def check(path: Path) -> str:
    with maxminddb.open_database(str(path)) as reader:
        meta = reader.metadata()
        if meta.database_type != "DBIP-Country-Lite":
            sys.exit(f"не та база: {meta.database_type}")
        for ip, expected in CONTROL.items():
            got = ((reader.get(ip) or {}).get("country") or {}).get("iso_code")
            if got != expected:
                sys.exit(f"контрольный адрес {ip}: ждали {expected}, база говорит {got}")
        return dt.datetime.fromtimestamp(meta.build_epoch, dt.timezone.utc).date().isoformat()


def main() -> None:
    today = dt.date.today()
    with tempfile.TemporaryDirectory() as tmp:
        fresh = Path(tmp) / "base.mmdb"
        month = next((m for m in months(today) if download(m, fresh)), None)
        if month is None:
            sys.exit("на db-ip.com нет выпуска ни за этот, ни за прошлый месяц")
        built = check(fresh)
        name = f"dbip-country-lite-{month}.mmdb"
        TARGET.mkdir(exist_ok=True)
        (TARGET / name).write_bytes(fresh.read_bytes())
    for old in TARGET.glob("dbip-country-lite-*.mmdb"):
        if old.name != name:
            old.unlink()
    line = (f"Выпуск **{month}** (собран DB-IP {built}), обновлена "
            f"{today.strftime('%d.%m.%Y')}: `api/geoip/{name}`.")
    text = DOC.read_text()
    if not MARK.search(text):
        sys.exit(f"в {DOC} нет пометки <!-- geoip --> … <!-- /geoip -->")
    DOC.write_text(MARK.sub(lambda m: f"{m[1]}{line}{m[2]}", text, count=1))
    print(f"{name}: {(TARGET / name).stat().st_size / 1048576:.1f} МБ, контрольные адреса верны")
    print("закоммитить вместе с docs/user-country-ip.md; на сервер база уходит с образом API при релизе")


if __name__ == "__main__":
    main()
