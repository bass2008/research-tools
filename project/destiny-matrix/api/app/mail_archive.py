# Every letter is kept whole (.eml) to see what exactly went out. Letters carry live sign-in and reset
# keys, so the archive is a separate private bucket that deletes its files after 90 days.
from __future__ import annotations

import datetime as dt
import logging
import re
import uuid
from email.message import EmailMessage
from pathlib import Path

from .config import settings

log = logging.getLogger("arcana.mail")


def key(msg: EmailMessage, status: str, now: dt.datetime | None = None) -> str:
    now = now or dt.datetime.now(dt.timezone.utc)
    to = re.sub(r"[^A-Za-z0-9@._+-]", "_", str(msg["To"] or ""))[:120]
    return f"{now:%Y/%m/%d/%H%M%S}-{status}-{to}-{uuid.uuid4().hex[:8]}.eml"


def save(msg: EmailMessage, status: str) -> None:
    try:
        name, data = key(msg, status), msg.as_bytes()
        if settings.reports_store == "local":
            path = Path(settings.mail_archive_dir) / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        elif settings.s3_mail_bucket:
            import boto3
            boto3.client("s3", endpoint_url=settings.s3_endpoint, region_name=settings.s3_region,
                         aws_access_key_id=settings.s3_access_key, aws_secret_access_key=settings.s3_secret_key,
                         ).put_object(Bucket=settings.s3_mail_bucket, Key=name, Body=data, ContentType="message/rfc822")
    except Exception as exc:                      # noqa: BLE001
        # the letter itself must not fail because of its copy
        log.warning("письмо не попало в архив (%s): %s", msg["Subject"], exc)
