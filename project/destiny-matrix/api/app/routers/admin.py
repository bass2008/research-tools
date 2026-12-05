"""Админка: кто зарегистрирован, когда заходил, что купил и какие даты сохранил."""
from __future__ import annotations

import logging
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select, or_
from sqlalchemy.orm import Session

from .. import access, app_updates, audit, grants, monitor, notifications, offers, printing, products, readings
from .. import reports as report_store
from .. import payments as gateway
from ..routers.payments import apply as apply_payment
from ..config import settings
from ..db import begin_write, get_db
from ..deps import current_user
from ..i18n import current_locale, using_locale, say
from ..http_errors import LocalizedHTTPException
from ..models import (Payment, PaymentSweep, Purchase, Reading, ReportJob, SecurityAudit,
                      User, MetrikaClient, AppStoreVersion, AppUpdate, AppUpdateClient, AppVisit, iso, utcnow)
from ..schemas import BirthIn, ReadingIn
from ..security import create_token

router = APIRouter(prefix="/admin", tags=["admin"])
log = logging.getLogger("admin")


def admin_user(user: User = Depends(current_user)) -> User:
    if not settings.is_admin(user.email):
        # 404, а не 403: существование админских адресов посторонним знать незачем
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("admin.not_found"))
    return user


@router.get("/readings/{reading_id}")
def reading_preview(reading_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    row = db.get(Reading, reading_id)
    if row is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("admin.not_found"))
    return {**row.item(), "unlocked": True, "owner": {"id": row.user_id, "email": row.user.email}}


def _row(db: Session, user: User) -> dict:
    rights = access.active_rights(db, user)
    # Payments, not purchases: an individual order adds free purchases for its automatic readings.
    paid = db.execute(
        select(func.count(Payment.id), func.coalesce(func.sum(Payment.amount), 0))
        .where(Payment.user_id == user.id, Payment.paid_at.is_not(None),
               Payment.refunded_at.is_(None))
    ).one()
    summary = access.summary(db, user)
    return {
        "id": user.id,
        "email": user.email,
        "created_at": iso(user.created_at),
        "last_seen_at": iso(user.last_seen_at),
        "last_seen_country": user.last_seen_country,
        "is_admin": settings.is_admin(user.email),
        "matrices": access.saved_count(db, user),
        "payments": int(paid[0]),
        "spent": int(paid[1]),
        "scopes": summary["scopes"],
        "owned": summary["owned"],
        "granted": summary["granted"],
        "until": summary["until"],
        "rights": len(rights),
        "products": summary["products"],
        "holdings": summary["holdings"],
    }


# last_seen_at reaches the DB with the hourly presence flush; until then registration is the
# latest appearance, otherwise a fresh buyer sinks to the bottom of the list.
USER_COLUMNS = {"id": User.id, "email": User.email,
                "last_seen_at": func.coalesce(User.last_seen_at, User.created_at),
                "created_at": User.created_at}
# Counted per row, so these sort the computed rows rather than SQL.
USER_COMPUTED = {"matrices": lambda r: r["matrices"], "payments": lambda r: r["payments"],
                 "spent": lambda r: r["spent"],
                 "access": lambda r: (r["rights"], len(r["holdings"]))}


@router.get("/users")
def users(page: int = 1, page_size: int = 10, search: str = "",
          sort: Literal["id", "email", "matrices", "payments", "spent", "access",
                        "last_seen_at", "created_at"] = "last_seen_at",
          order: Literal["asc", "desc"] = "desc",
          _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    page = max(1, page)
    page_size = min(max(page_size, 1), 200)
    query = select(User)
    term = search.strip().lower()
    if term:
        match = func.lower(User.email).contains(term, autoescape=True)
        if term.isdecimal() and len(term) <= 18:
            match = or_(match, User.id == int(term))
        query = query.where(match)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    start = (page - 1) * page_size
    if sort in USER_COMPUTED:
        rows = [_row(db, u) for u in db.scalars(query.order_by(User.id.desc())).all()]
        rows.sort(key=USER_COMPUTED[sort], reverse=order == "desc")
        items = rows[start:start + page_size]
    else:
        column = USER_COLUMNS[sort]
        direction = column.desc() if order == "desc" else column.asc()
        found = db.scalars(query.order_by(direction.nulls_last(), User.id.desc())
                           .offset(start).limit(page_size)).all()
        items = [_row(db, u) for u in found]
    return {"items": items, "total": int(total), "page": page, "page_size": page_size,
            "sort": sort, "order": order}


@router.get("/payments")
def payments(page: int = 1, page_size: int = 10,
             _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Все платежи с почтой плательщика: в кабинете видны только свои."""
    page = max(1, page)
    page_size = min(max(page_size, 1), 200)
    rows = db.execute(
        select(Payment, User.email).join(User, User.id == Payment.user_id)
        .order_by(Payment.id.desc())
    ).all()
    # the summary covers every payment, the rows only the page
    paid = [payment for payment, _email in rows if payment.state() == "paid"]
    shown = rows[(page - 1) * page_size:page * page_size]
    ids = {payment.reading_id for payment, _email in shown if payment.reading_id}
    found = {r.id: r.item() for r in db.scalars(select(Reading).where(Reading.id.in_(ids)))} if ids else {}
    return {"items": [{**payment.item(), "user_id": payment.user_id, "email": email,
                       "reading": found.get(payment.reading_id),
                       "matrix": found.get(payment.reading_id)}
                      for payment, email in shown],
            "total": len(rows), "page": page, "page_size": page_size,
            "paid_count": len(paid), "paid_amount": sum(payment.amount for payment in paid)}


@router.get("/payments/{payment_id}/refund-preview")
def refund_preview(payment_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Что станет с доступом после возврата — текст для окна подтверждения."""
    payment = db.get(Payment, payment_id)
    if payment is None or payment.purchase is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("pay.not_found"))
    return {"outcome": access.refund_outcome(db, payment.purchase)}


@router.post("/payments/{payment_id}/refund")
def refund(payment_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Отмена платежа: до списания это отмена, после — возврат. Права снимаются по уведомлению
    банка, но статус применяем сразу, чтобы доступ не оставался открытым до его прихода."""
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("pay.not_found"))
    # Возврат идемпотентен: повторное нажатие отдаёт текущее состояние, а не ошибку. Иначе
    # устаревшая вкладка получала отказ банка «уже возвращён», а строка оставалась «оплачен» с
    # живой кнопкой — интерфейс уверял, что деньги на месте, хотя они уже вернулись.
    if payment.refunded_at is not None:
        return {"ok": True, "status": payment.status, "refunded_at": iso(payment.refunded_at),
                "already": True}
    provider = gateway.for_payment(payment)
    if provider is None or not provider.enabled():
        raise LocalizedHTTPException(status.HTTP_400_BAD_REQUEST, detail=lambda: say("admin.cancel_unavailable"))
    try:
        update = provider.cancel(payment.external_id)
    except gateway.PaymentError as exc:
        raise LocalizedHTTPException(status.HTTP_502_BAD_GATEWAY, detail=exc.public_message) from exc
    apply_payment(db, payment, update)
    return {"ok": True, "status": payment.status, "refunded_at": iso(payment.refunded_at)}


@router.get("/reports")
def reports(page: int = 1, page_size: int = 10,
            _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Очередь печати: что печатали, сколько это заняло и что упало. Клиенту она не видна —
    для него запрос синхронный.

    Строки отдаются страницей, а сводка считается по всей очереди: «сколько упало» про очередь
    целиком, а не про десять последних записей."""
    printing.expire_stale(db)
    page = max(1, page)
    page_size = min(max(page_size, 1), 200)
    rows = db.execute(
        select(ReportJob, User.email).join(User, User.id == ReportJob.user_id)
        .order_by(ReportJob.id.desc())
    ).all()
    running = sum(1 for job, _e in rows if job.status == "running")
    done = [job.seconds() for job, _e in rows if job.status == "done" and job.seconds()]
    page_rows = rows[(page - 1) * page_size:(page - 1) * page_size + page_size]
    # Check only the visible page, not every object in the report history.
    for job, _email in page_rows:
        printing.available(db, job)
    return {
        "items": [{**job.item(), "user_id": job.user_id, "email": email}
                  for job, email in page_rows],
        "total": len(rows),
        "page": page,
        "page_size": page_size,
        "running": running,
        "failed": sum(1 for job, _e in rows if job.status == "failed"),
        # среднее время печати: по нему видно, хватает ли машине процессора
        "avg_seconds": round(sum(done) / len(done), 1) if done else None,
        # сколько печатей идёт прямо сейчас и сколько мест всего: печать ограничена по памяти
        "printing_now": printing.active(),
        "print_slots": settings.print_slots,
        "warming": printing.pending(),
    }


@router.get("/sweeps")
def sweeps(page: int = 1, page_size: int = 10,
           _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Прогоны досверки платежей: когда, сколько заявок опрошено и что изменилось."""
    page = max(1, page)
    page_size = min(max(page_size, 1), 200)
    total = db.scalar(select(func.count()).select_from(PaymentSweep)) or 0
    rows = db.scalars(select(PaymentSweep).order_by(PaymentSweep.id.desc())
                      .offset((page - 1) * page_size).limit(page_size)).all()
    return {"items": [row.item() for row in rows], "total": int(total), "page": page, "page_size": page_size}


@router.get("/users/{user_id}")
def one(user_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Карточка пользователя: его разборы и его платежи."""
    user = db.get(User, user_id)
    if user is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("admin.no_user"))
    rights = access.active_rights(db, user)
    rows = db.scalars(
        select(Reading).where(Reading.user_id == user.id).order_by(Reading.id.desc())
    ).all()
    payment_rows = db.scalars(
        select(Payment).where(Payment.user_id == user.id).order_by(Payment.id.desc())
    ).all()
    items = {r.id: {**r.item(), **access.reading_state(rights, r)} for r in rows}
    return {
        "user": _row(db, user),
        "readings": list(items.values()),
        # прежний список личных дат
        "matrices": [item for item in items.values() if item["product"] == products.PERSONAL],
        "payments": [{**p.item(), "reading": items.get(p.reading_id), "matrix": items.get(p.reading_id)}
                     for p in payment_rows],
        "rights": [r.item() for r in rights],
        "reports": [job.item() for job in db.scalars(
            select(ReportJob).where(ReportJob.user_id == user.id)
            .order_by(ReportJob.id.desc())).all()],
    }


@router.post("/users/{user_id}/impersonate")
def impersonate(user_id: int, request: Request, admin: User = Depends(admin_user),
                db: Session = Depends(get_db)) -> dict:
    """Войти под пользователем, чтобы увидеть сайт его глазами.

    Права у сессии те же, что у самого человека, поэтому дальше админ — обычный посетитель с его
    корзиной прав; вернуться к себе можно только повторным входом. Токен помечен как чужой:
    присутствие такой сессии не записывается покупателю. Запись в журнале безопасности
    обязательна: вход под чужим аккаунтом обязан быть виден, и в списке он должен отличаться от
    настоящего входа этого человека.
    """
    target = db.get(User, user_id)
    if target is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("admin.no_user"))
    audit.record("impersonate", "success", email=target.email, ip=audit.client_ip(request))
    log.info("админ %s вошёл под %s", admin.email, target.email)
    # Сессия помечена как чужая: она не двигает «последнее появление» покупателя (см. pulse).
    return {"token": create_token(target.id, target.password_hash, ghost=True, auth_version=target.auth_version),
            "user": target.public()}


def _grant(db: Session, user: User, product: products.Product, raw: dict) -> dict:
    return grants.grant_reading(db, user, product, raw)


def _user_or_404(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("admin.no_user"))
    return user


@router.post("/users/{user_id}/matrices")
def add_matrix(user_id: int, payload: BirthIn, _: User = Depends(admin_user),
               db: Session = Depends(get_db)) -> dict:
    """Выдать личный разбор без оплаты — прежний адрес."""
    return _grant(db, _user_or_404(db, user_id), products.PRODUCTS[products.PERSONAL],
                  {"birth": payload.birth, "sex": payload.sex})


@router.post("/users/{user_id}/readings")
def add_reading(user_id: int, payload: ReadingIn, _: User = Depends(admin_user),
                db: Session = Depends(get_db)) -> dict:
    """Выдать разбор любого включённого продукта без оплаты: так принимают продукт на тестовом
    контуре, где мок-оплаты нет."""
    return _grant(db, _user_or_404(db, user_id), readings.product_or_404(payload.product),
                  payload.inputs)


@router.post("/users/{user_id}/subscription")
def add_subscription(user_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Выдать подписку без оплаты: те же продукты, хранение и срок, что у предложения `month`.
    Пока действует такая же выданная подписка, вторая не выдаётся — повторное нажатие ничего не
    меняет. Оплаченная не в счёт: выданная переживает её возврат."""
    begin_write(db)
    user = _user_or_404(db, user_id)
    offer = offers.get(db, offers.MONTH_ID)
    if offer is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("pay.no_tariff"))
    body = offer.body()
    current = access.covering(access.granted(access.active_rights(db, user)), body)
    if not current:
        right = access.grant(db, user, body, note="выдана админом")
        ids = notifications.grant_event(db, user, right)
        db.commit()
        notifications.deliver_emails(db, ids)
    summary = access.summary(db, user)
    return {"ok": True, "already": bool(current), "until": summary["until"],
            "products": summary["products"]}


@router.get("/reports/{job_id}/link")
def report_link(job_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Ссылка на готовый PDF любого пользователя: проверить, что человек получил именно то, за
    что заплатил. Ссылка подписана на час — та же, что получает покупатель."""
    job = db.get(ReportJob, job_id)
    if job is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("admin.no_job"))
    if job.status == "expired" or (job.status == "done" and not printing.available(db, job)):
        raise LocalizedHTTPException(status.HTTP_410_GONE, detail=lambda: say("admin.file_expired"))
    if job.status != "done" or not job.object_key:
        raise LocalizedHTTPException(status.HTTP_409_CONFLICT, detail=lambda: say("admin.no_file"))
    row = db.get(Reading, job.reading_id)
    with using_locale(job.locale):
        name = (f"{products.PRODUCTS[row.product].default_title(row.data())}.pdf".replace("/", "-")
                if row else None)
    return {"url": report_store.link(job.object_key, name)}


@router.post("/reports/{job_id}/rebuild")
def report_rebuild(job_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Напечатать разбор заново. Готовый файл отдаётся из хранилища и сам не обновляется: если в
    нём оказалось не то — печать шла не с того контура, разбор с тех пор поправили, — заменить его
    было нечем, кроме как руками на машине."""
    job = db.get(ReportJob, job_id)
    if job is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("admin.no_job"))
    try:
        with using_locale(job.locale), printing.exclusive(job.user_id, job.reading_id):
            fresh = printing.run(db, job.user_id, job.reading_id)
    except printing.Busy as exc:
        raise LocalizedHTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=lambda: say("admin.print_busy")) from exc
    except Exception as exc:                       # noqa: BLE001
        log.exception("Report rebuild failed")
        raise LocalizedHTTPException(status.HTTP_502_BAD_GATEWAY,
                                     detail=lambda: say("admin.print_failed")) from exc
    return {"job_id": fresh.id, "status": fresh.status, "size_bytes": fresh.size_bytes,
            "seconds": fresh.seconds()}


@router.get("/pulse")
def pulse(_: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Состояние машины и продукта сейчас. Нужна отдельно от облачного мониторинга: когда до
    консоли не добраться, это единственное место, где видно, что происходит."""
    return monitor.snapshot(db)


@router.get("/errors")
def errors(_: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    return {"items": monitor.last_errors(db), "hour": monitor.errors(db, 60)}


@router.get("/settings")
def application_settings(_: User = Depends(admin_user)) -> dict:
    """Эффективный startup-снимок backend-конфигурации; секреты уже обезличены manager-ом."""
    items = settings.snapshot()
    warnings: list[str] = []
    try:
        items.extend(report_store.browser_settings())
    except report_store.RenderError as exc:
        warnings.append(str(exc))
    return {"group": "backend", "items": items, "warnings": warnings}


AUDIT_CATEGORIES = ("success", "failed", "throttled")


@router.get("/security-audit")
def security_audit(category: str = "all", page: int = 1, page_size: int = 10,
                   _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Журнал безопасности с фильтром по исходу и постраничной выдачей: таблица растёт на каждую
    попытку входа, поэтому целиком её не отдаём. `category` вне трёх известных = «все»."""
    page = max(1, page)
    page_size = min(max(page_size, 1), 200)
    where = [SecurityAudit.outcome == category] if category in AUDIT_CATEGORIES else []
    total = db.scalar(select(func.count(SecurityAudit.id)).where(*where)) or 0
    rows = db.scalars(
        select(SecurityAudit).where(*where).order_by(SecurityAudit.id.desc())
        .offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {"items": [r.item() for r in rows], "total": int(total),
            "page": page, "page_size": page_size}


@router.delete("/security-audit")
def clear_security_audit(_: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    """Очистить журнал целиком: он растёт на каждую попытку входа, и разбор старых перебора
    заканчивается вместе с самим перебором."""
    removed = db.query(SecurityAudit).delete()
    db.commit()
    return {"removed": int(removed)}


@router.get("/users/{user_id}/details")
def user_details(user_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    from .. import pricing
    from ..models import AccountOperation, GoogleIdentity, IndividualReading, NotificationDelivery, TodayPerson, utcnow
    user = db.get(User, user_id)
    if user is None:
        raise LocalizedHTTPException(404, detail=lambda: say("admin.not_found"))
    count = lambda q: int(db.scalar(select(func.count()).select_from(q.subquery())) or 0)
    purchases = db.scalars(select(Purchase).where(Purchase.user_id == user.id, Purchase.amount > 0)).all()
    paid = sorted(p.paid_at for p in purchases if p.paid_at is not None and p.refunded_at is None)
    readings_by = dict(db.execute(select(Reading.product, func.count()).where(
        Reading.user_id == user.id, Reading.removed_at.is_(None)).group_by(Reading.product)).all())
    statuses = pricing.paid_by_status(db, user.id)
    pending = db.scalars(select(AccountOperation.type).where(
        AccountOperation.user_id == user.id, AccountOperation.completed_at.is_(None),
        AccountOperation.canceled_at.is_(None), AccountOperation.expires_at > utcnow())).all()
    clients = db.scalars(select(MetrikaClient).where(MetrikaClient.user_id == user.id)).all()
    apps = db.execute(select(AppVisit.app_version, AppVisit.country).where(AppVisit.user_id == user.id).distinct()).all()
    return {
        "account": {
            "email_verified_at": iso(user.email_verified_at), "has_password": user.has_password,
            "google_linked_at": iso(db.scalar(select(GoogleIdentity.created_at).where(GoogleIdentity.user_id == user.id))),
            "checkout_pending_at": iso(user.checkout_pending_at), "checkout_pending": access.checkout_pending(db, user),
            "auth_version": user.auth_version,
            "deletion_requested_at": iso(user.deletion_requested_at), "deleted_at": iso(user.deleted_at),
            "deletion_locale": user.deletion_locale, "deletion_origin": user.deletion_origin,
        },
        "content": {
            "readings": {product: int(readings_by.get(product, 0)) for product in products.PRODUCTS},
            "today_people": count(select(TodayPerson.id).where(TodayPerson.user_id == user.id)),
            "unread_notifications": count(select(NotificationDelivery.id).where(
                NotificationDelivery.user_id == user.id, NotificationDelivery.read_at.is_(None))),
            "pending_operations": sorted(set(pending)),
        },
        "money": {
            "paid": len(paid), "first_paid_at": iso(paid[0]) if paid else None, "last_paid_at": iso(paid[-1]) if paid else None,
            "unpaid": sum(p.paid_at is None and p.refunded_at is None for p in purchases),
            "refunded": sum(p.refunded_at is not None for p in purchases),
            "individual_paid": sum(statuses.values()),
            "individual_statuses": dict(sorted(statuses.items())),
            "discounted": {kind: len(keys) for kind, keys in pricing.owned(db, user).items()},
        },
        "visits": {"clients": len({(c.counter_id, c.client_id) for c in clients if c.client_id}),
                   "sites": sorted({c.site_origin for c in clients}),
                   "countries": sorted({c.country for c in clients if c.country} | {a.country for a in apps if a.country}),
                   "app_versions": sorted({a.app_version for a in apps})},
    }


USER_LAUNCHES = 200
# a group of launches: one set of device, language and source, its version the latest one it launched; its accounts,
# installs, AppMetrica ids (both new on a reinstall) and countries are listed; every version of every launch is in
# «Все визиты». A launch from before the app sent its device stands for its install
APP_VISIT_KEYS = ("locale", "source")


def app_visit_device(visits):
    return func.coalesce(visits.c.device_id, visits.c.install_id)


def app_visit_groups(where=None):
    visits = select(AppVisit)
    if where is not None:
        visits = visits.where(where)
    # ordered by time, so a group's countries come in the order of their first launch
    v = visits.order_by(AppVisit.seen_at, AppVisit.id).subquery()
    keys = [app_visit_device(v), *(v.c[name] for name in APP_VISIT_KEYS)]
    listed = lambda column: func.group_concat(func.coalesce(column, ""), ",")
    return select(app_visit_device(v).label("device"), *keys[1:], func.max(v.c.device_id).label("device_id"),
                  listed(v.c.app_version).label("versions"), listed(v.c.install_id).label("installs"),
                  listed(v.c.appmetrica_id).label("appmetrica_ids"), listed(v.c.country).label("countries"),
                  func.min(v.c.seen_at).label("first_seen_at"), func.max(v.c.seen_at).label("last_seen_at"),
                  func.sum(v.c.duration_seconds).label("duration_seconds"),
                  func.max(v.c.id).label("newest")).group_by(*keys)


def app_visit_accounts(db: Session) -> dict[tuple, list[dict]]:
    # the accounts of each group, the longest time in the app first; a launch without one is not an account
    v = select(AppVisit).subquery()
    keys = [app_visit_device(v), *(v.c[name] for name in APP_VISIT_KEYS)]
    seconds = func.coalesce(func.sum(v.c.duration_seconds), 0)
    rows = db.execute(select(*keys, User.id, User.email).join(User, User.id == v.c.user_id)
                      .group_by(*keys, User.id, User.email).order_by(seconds.desc(), func.max(v.c.seen_at).desc())).all()
    accounts: dict[tuple, list[dict]] = {}
    for *key, user_id, email in rows:
        accounts.setdefault(tuple(key), []).append({"id": user_id, "email": email})
    return accounts


def app_visit_models(db: Session, installs: set[str]) -> dict[str, str]:
    # the phone's model comes with update checks (Expo-Extra-Params), not with visits: by install, the latest first
    rows = db.execute(select(AppUpdateClient.client_id, AppUpdateClient.model).where(
        AppUpdateClient.client_id.in_(installs), AppUpdateClient.model != "")).all() if installs else []
    return dict(rows)


def with_models(db: Session, items: list[dict]) -> list[dict]:
    models = app_visit_models(db, {i for item in items for i in (item.get("install_ids") or [item.get("install_id")]) if i})
    for item in items:
        installs = item.get("install_ids") or [item.get("install_id")]
        item["model"] = next((models[i] for i in reversed(installs) if i in models), None)
    return items


def _listed(text: str | None) -> list[str]:
    return list(dict.fromkeys(item for item in (text or "").split(",") if item))


def app_visit_group(row) -> dict:
    return {"device": row.device, "device_id": row.device_id, "install_ids": _listed(row.installs),
            "app_version": (row.versions or "").split(",")[-1],
            "appmetrica_ids": _listed(row.appmetrica_ids), "country": ", ".join(_listed(row.countries)) or None, "locale": row.locale, "source": row.source,
            "first_seen_at": iso(row.first_seen_at), "last_seen_at": iso(row.last_seen_at),
            "duration_seconds": row.duration_seconds}


@router.get("/users/{user_id}/visits")
def user_visits(user_id: int, _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    if db.get(User, user_id) is None:
        raise LocalizedHTTPException(404, detail=lambda: say("admin.not_found"))
    rows = db.scalars(select(MetrikaClient).where(MetrikaClient.user_id == user_id)
                      .order_by(MetrikaClient.last_seen_at.desc(), MetrikaClient.client_id)).all()
    groups = app_visit_groups(AppVisit.user_id == user_id).subquery()
    apps = db.execute(select(groups).order_by(groups.c.last_seen_at.desc(), groups.c.newest.desc())).all()
    launches = db.scalars(select(AppVisit).where(AppVisit.user_id == user_id)
                          .order_by(AppVisit.seen_at.desc(), AppVisit.id.desc()).limit(USER_LAUNCHES)).all()
    launches_total = int(db.scalar(select(func.count()).select_from(AppVisit).where(AppVisit.user_id == user_id)) or 0)
    return {"items": [row.item() for row in rows], "apps": with_models(db, [app_visit_group(row) for row in apps]),
            "launches": with_models(db, [row.item() for row in launches]), "launches_total": launches_total}


@router.get("/app-visits")
def app_visits(page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200), grouped: bool = True,
               device: str | None = Query(None, max_length=64),
               _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    # the «Мобильное» tab: a row per device group, its accounts listed; «Все визиты» — every launch of one device
    if not grouped:
        mine = func.coalesce(AppVisit.device_id, AppVisit.install_id) == device if device else True
        total = int(db.scalar(select(func.count()).select_from(AppVisit).where(mine)) or 0)
        launches = db.execute(select(AppVisit, User.email).outerjoin(User, User.id == AppVisit.user_id).where(mine)
                              .order_by(AppVisit.seen_at.desc(), AppVisit.id.desc())
                              .offset((page - 1) * page_size).limit(page_size)).all()
        return {"items": with_models(db, [{**row.item(), "user": {"id": row.user_id, "email": email} if row.user_id else None}
                                          for row, email in launches]),
                "total": total, "page": page, "page_size": page_size}
    groups = app_visit_groups().subquery()
    total = int(db.scalar(select(func.count()).select_from(groups)) or 0)
    rows = db.execute(select(groups).order_by(groups.c.last_seen_at.desc(), groups.c.newest.desc())
                      .offset((page - 1) * page_size).limit(page_size)).all()
    accounts = app_visit_accounts(db)
    return {"items": with_models(db, [{**app_visit_group(row), "users": accounts.get((row.device, row.locale, row.source), [])}
                                      for row in rows]),
            "total": total, "page": page, "page_size": page_size}


class AppStoreVersionIn(BaseModel):
    min_version: str = Field(pattern=r"^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$")
    latest_version: str = Field(pattern=r"^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$")
    url: str = Field(default="", max_length=300, pattern=r"^(https://\S+)?$")


@router.get("/app-versions")
def app_store_versions(_: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    rows = {row.store: row for row in db.scalars(select(AppStoreVersion)).all()}
    return {"items": [{"store": store, "min_version": rows[store].min_version if store in rows else "0.0.0",
                       "latest_version": rows[store].latest_version if store in rows else "0.0.0",
                       "url": rows[store].url if store in rows else "",
                       "updated_at": iso(rows[store].updated_at) if store in rows else None}
                      for store in ("rustore", "google", "apple")]}


@router.put("/app-versions/{store}")
def set_app_store_version(store: Literal["rustore", "google", "apple"], payload: AppStoreVersionIn,
                          _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    if app_updates.version_tuple(payload.min_version) > app_updates.version_tuple(payload.latest_version):
        raise LocalizedHTTPException(422, detail=lambda: "Минимальная версия выше последней" if current_locale() == "ru"
                                     else "The minimum version is above the latest one")
    row = db.get(AppStoreVersion, store) or AppStoreVersion(store=store)
    row.min_version, row.latest_version, row.url, row.updated_at = (payload.min_version, payload.latest_version,
                                                                    payload.url, utcnow())
    db.add(row)
    db.commit()
    return {"ok": True}


@router.get("/app-updates")
def app_update_list(_: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    rows = db.scalars(select(AppUpdate).order_by(AppUpdate.created_at.desc()).limit(100)).all()
    return {"items": [app_updates.item(db, row) for row in rows]}


@router.get("/app-devices")
def app_devices(page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200),
                _: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    return app_updates.devices(db, page, page_size)


@router.get("/app-update-events")
def app_update_events(kind: Literal["applied", "failed", "embedded"] | None = None, page: int = Query(1, ge=1),
                      page_size: int = Query(50, ge=1, le=200), _: User = Depends(admin_user),
                      db: Session = Depends(get_db)) -> dict:
    return app_updates.events(db, kind, page, page_size)


@router.post("/app-updates/{update_id}/{action}")
def app_update_action(update_id: str, action: Literal["promote", "rollback"], _: User = Depends(admin_user),
                      db: Session = Depends(get_db)) -> dict:
    update = db.get(AppUpdate, update_id)
    if update is None:
        raise LocalizedHTTPException(404, detail=lambda: say("admin.not_found"))
    if action == "promote":
        try:
            app_updates.promote(db, update)
        except ValueError:
            raise LocalizedHTTPException(409, detail=lambda: say("admin.update_uncommitted"))
        return {"ok": True, "restored": None}
    restored = app_updates.roll_back(db, update)
    return {"ok": True, "restored": restored.number if restored else None}
