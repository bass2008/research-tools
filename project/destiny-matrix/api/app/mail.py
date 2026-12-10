"""Отправка писем через Postbox: по API на 443, а если его ключей нет — по SMTP. Без тех и
других ключей письмо просто пишется в лог — локальная разработка и тесты не должны требовать
доступа к почте.

Письмо никогда не содержит дату рождения: она специальная категория персональных данных, и в
переписке ей делать нечего. В письма уходят только почта, тариф и номер платежа.
"""
from __future__ import annotations

import logging
import smtplib
import time
from email.message import EmailMessage

import boto3
from botocore.config import Config

from . import mail_archive, signals
from .i18n import say, current_locale
from .config import settings

log = logging.getLogger("arcana.mail")


def enabled() -> bool:
    if settings.mail_to_log:
        return False
    return bool((settings.postbox_key_id and settings.postbox_secret)
                or (settings.smtp_user and settings.smtp_password))


def _by_api(msg: EmailMessage) -> None:
    ses = boto3.client("sesv2", endpoint_url=settings.postbox_endpoint,
                       region_name=settings.postbox_region,
                       config=Config(connect_timeout=5, read_timeout=10, retries={"max_attempts": 0}),
                       aws_access_key_id=settings.postbox_key_id,
                       aws_secret_access_key=settings.postbox_secret)
    # Raw, а не Simple: только так до получателя доходит Reply-To.
    ses.send_email(Content={"Raw": {"Data": msg.as_bytes()}})


def _by_smtp(msg: EmailMessage) -> None:
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        smtp.starttls()
        smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(msg)


def send(to: str, subject: str, body: str) -> bool:
    msg = EmailMessage()
    msg["From"] = f"{settings.mail_from_name} <{settings.mail_from}>"
    msg["To"] = to
    # ответы должны попадать человеку, а не в noreply
    msg["Reply-To"] = settings.mail_reply_to
    msg["Subject"] = subject
    msg.set_content(body)
    if not enabled():
        log.warning("письмо не отправлено (почта не настроена): %s → %s", subject, to)
        if settings.mock_payments or settings.mail_to_log:   # на стенде письма читают из лога
            log.warning("%s", body)
        else:
            signals.failure("mail", f"почта не настроена: «{subject}» не ушло", alert=True)
        mail_archive.save(msg, "unsent")
        return False
    started = time.monotonic()
    try:
        if settings.postbox_key_id and settings.postbox_secret:
            _by_api(msg)
        else:
            _by_smtp(msg)
        ok = True
    except Exception as exc:                      # noqa: BLE001
        # платёж и регистрация не должны падать из-за почты
        signals.failure("mail", f"«{subject}»: {signals.describe(exc)}", waited=time.monotonic() - started, alert=True)
        ok = False
    mail_archive.save(msg, "sent" if ok else "failed")
    return ok


def purchase(to: str, tariff_name: str, payment_id: str, password: str | None = None,
             reading=None, subscription: bool = False, verify_email: bool = False,
             origin: str | None = None, login: str | None = None) -> bool:
    # Без номера разбора ссылка вела на «последний сохранённый», а купить могли не его:
    # человек шёл по письму и попадал в чужой по смыслу разбор. Подписка разбора не имеет —
    # она ведёт на личный разбор, как и раньше.
    if subscription:
        return _subscription(to, tariff_name, payment_id, password, verify_email, origin, login)
    from . import products
    product = products.get(reading.product) if reading is not None else None
    page = product.page(reading.id) if product else "/report"
    site = link_origin(origin)
    report = f"{site}/{current_locale()}{page}"
    lines = [
        say("mail.purchase.ready", tariff=tariff_name),
        say("mail.purchase.payment", id=payment_id),
        "",
        say("mail.purchase.open", url=signed(report, login)),
        say("mail.account", url=signed(f"{site}/{current_locale()}/account", login)),
    ]
    if password:
        lines += ["", say("mail.purchase.login", email=to), say("mail.purchase.password", password=password)]
    if verify_email:
        lines += ["", _verify_hint(site, login)]
    lines += ["", say("mail.purchase.help")]
    return send(to, say("mail.purchase.subject"), "\n".join(lines))


def _subscription(to: str, tariff_name: str, payment_id: str, password: str | None, verify_email: bool = False,
                  origin: str | None = None, login: str | None = None) -> bool:
    # У подписки нет одного разбора: «ваш разбор готов» и ссылка на личный уводили на главную.
    site = link_origin(origin)
    account = signed(f"{site}/{current_locale()}/account", login)
    lines = [say("mail.subscription.ready", tariff=tariff_name), say("mail.purchase.payment", id=payment_id),
             "", say("mail.subscription.open", url=account)]
    if password:
        lines += ["", say("mail.purchase.login", email=to), say("mail.purchase.password", password=password)]
    if verify_email:
        lines += ["", _verify_hint(site, login)]
    lines += ["", say("mail.subscription.help")]
    return send(to, say("mail.subscription.subject"), "\n".join(lines))


def welcome(to: str, login: str | None = None) -> bool:
    # На витрине без оплаты обещать «после оплаты» нельзя: платить там негде и незачем.
    access_line = ("mail.welcome.open" if settings.all_free_without_payment
                   else "mail.welcome.afterPayment")
    body = "\n".join([
        say("mail.welcome.created", email=to),
        "",
        say("mail.account", url=signed(f"{link_origin()}/{current_locale()}/account", login)),
        say(access_line),
        "",
        say("mail.welcome.help"),
    ])
    return send(to, say("mail.welcome.subject"), body)


def refund(to: str, tariff_name: str, payment_id: str, outcome: str) -> bool:
    # Что стало с доступом, считает `access.refund_outcome`: разбор, выданный или открытый
    # подпиской, остаётся открытым. Саму дату не называем: дата рождения в письмах не участвует.
    body = "\n".join([
        say("mail.refund.done", tariff=tariff_name),
        say("mail.purchase.payment", id=payment_id),
        "",
        outcome,
        say("mail.refund.saved"),
        say("mail.refund.money"),
        "",
        say("mail.refund.help"),
    ])
    return send(to, say("mail.refund.subject"), body)


def reset(to: str, link: str, hours: int) -> bool:
    body = "\n".join([
        say("mail.reset.lead"),
        "",
        say("mail.reset.link", link=link),
        say("mail.reset.expires", hours=hours),
    ])
    return send(to, say("mail.reset.subject"), body)


def _verify_hint(site: str, login: str | None = None) -> str:
    label = "Confirm your email in your profile: " if current_locale() == "en" else "Подтвердить почту в профиле: "
    return label + signed(f"{site}/{current_locale()}/account?tab=profile", login)


def signed(url: str, login: str | None) -> str:
    # web/middleware.ts trades ?login= for the session cookie and drops it from the address
    if not login:
        return url
    page, mark, fragment = url.partition("#")
    return f"{page}{'&' if '?' in page else '?'}login={login}{mark}{fragment}"


def link_origin(origin: str | None = None) -> str:
    # Stored origin of the operation, else the request domain; a retired domain falls back.
    from urllib.parse import urlsplit
    from . import sites
    request = sites.optional_current()
    for candidate in (origin, request.origin if request else None):
        if candidate and sites.find(candidate):
            return sites.public_origin(candidate)
    value = settings.mail_site_origin.rstrip("/")
    url = urlsplit(value)
    if url.scheme not in ("http", "https") or not url.netloc or url.username or url.password or url.path or url.query or url.fragment:
        raise ValueError("MAIL_SITE_ORIGIN must be an HTTP(S) origin")
    return value
