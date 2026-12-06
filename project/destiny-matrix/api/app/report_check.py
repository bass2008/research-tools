from __future__ import annotations

import sys
import urllib.error
import urllib.request
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import SessionLocal
from .models import ReportJob
from .printing import PDF_REVISION
from .store import S3Store


def done_jobs(db: Session) -> list[ReportJob]:
    return list(db.scalars(select(ReportJob).where(ReportJob.status == "done",
                                                   ReportJob.object_key.is_not(None))
                           .order_by(ReportJob.id)))


def head(key: str) -> bytes | None:
    # None is a file that is gone by design: local storage is wiped on API start, the bucket
    # drops PDFs after 30 days. Either way the owner's next click prints it again.
    if settings.reports_store == "local":
        path = Path(settings.reports_dir) / key
        if not path.is_file():
            return None
        with path.open("rb") as file:
            return file.read(8)
    # The same signed link the buyer gets; a Range request proves the download without pulling MBs.
    request = urllib.request.Request(S3Store().link(key), headers={"Range": "bytes=0-7"})
    try:
        with urllib.request.urlopen(request, timeout=30) as answer:
            return answer.read(8)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise


def main() -> int:
    # Older revisions are not checked: they are reprinted only when the owner asks.
    with SessionLocal() as db:
        jobs = [j for j in done_jobs(db) if j.object_key.startswith(f"{PDF_REVISION}/")]
    broken, gone = [], 0
    for job in jobs:
        try:
            start = head(job.object_key)
        except Exception as exc:                   # noqa: BLE001
            start = b""
            print(f"  задача {job.id}: {exc}")
        if start is None:
            gone += 1
        elif not start.startswith(b"%PDF"):
            broken.append(job)
    print(f"PDF ревизии {PDF_REVISION}: готовых {len(jobs)}, не скачиваются {len(broken)}"
          + (f", стёрты {gone}" if gone else ""))
    for job in broken:
        print(f"  не скачивается: задача {job.id}, разбор {job.reading_id}, {job.object_key}")
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main())
