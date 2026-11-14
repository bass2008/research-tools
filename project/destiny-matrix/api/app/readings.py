"""Сохранение и чтение разборов — одинаково для любого продукта."""
from __future__ import annotations

import json

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import access, products
from .config import settings
from .http_errors import LocalizedHTTPException
from .i18n import say, say_for, validation_message
from .models import Entitlement, Purchase, Reading, ReportJob, TodayPerson, User


def product_or_404(code: str | None) -> products.Product:
    product = products.get(code)
    if product is None:
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say("reading.no_product"))
    return product


def normalized(product: products.Product, raw: dict) -> dict:
    try:
        return product.normalize(raw)
    except ValueError as exc:
        raise LocalizedHTTPException(status.HTTP_400_BAD_REQUEST,
                                     detail=lambda: validation_message(exc)) from exc


def find(db: Session, user: User, product: products.Product, inputs: dict) -> Reading | None:
    """Тот же ввод второй раз — тот же разбор: повторное сохранение не тратит место."""
    return db.scalars(select(Reading).where(Reading.user_id == user.id,
                                            Reading.product == product.code,
                                            Reading.subject_key == product.subject_key(inputs))
                      .order_by(Reading.id)).first()


def _keep_names(db: Session, row: Reading, inputs: dict) -> None:
    # The same subject typed again with corrected names (a couple is found by its dates): the record takes
    # the new names, and its printed PDF, which carries the old ones, is printed again on the next request.
    if json.loads(row.inputs) == inputs:
        return
    row.inputs = json.dumps(inputs, ensure_ascii=False)
    for job in db.scalars(select(ReportJob).where(ReportJob.reading_id == row.id, ReportJob.status == "done")):
        job.status, job.object_key = "expired", None
    db.flush()


# «Сегодня» shows at most this many close people: saved pairs and dates added by hand together
TODAY_CLOSE = 5


def today_full(db: Session, user: User, inputs: dict, skip: int | None = None) -> bool:
    """Would this pair be a sixth close person on «Сегодня»? Checked for either date as the one entered there."""
    hand = [p.birth.isoformat() for p in db.scalars(select(TodayPerson).where(TodayPerson.user_id == user.id))]
    pairs = [json.loads(r.inputs) for r in db.scalars(select(Reading).where(
        Reading.user_id == user.id, Reading.product == products.PAIR, Reading.removed_at.is_(None),
        Reading.today_hidden.is_(False), Reading.id != (skip or 0)))]
    a, b = inputs["a"]["birth"], inputs["b"]["birth"]
    for me, other in ((a, b), (b, a)):
        shown = {p["b"]["birth"] if p["a"]["birth"] == me else p["a"]["birth"]
                 for p in pairs if me in (p["a"]["birth"], p["b"]["birth"])}
        if other in shown or other in hand:
            continue
        if len(shown) + sum(1 for birth in hand if birth not in shown) >= TODAY_CLOSE:
            return True
    return False


def create(db: Session, user: User, product: products.Product, raw: dict,
           title: str | None = None, *, limited: bool = True, rename: bool = False) -> Reading:
    """Сохранить разбор или вернуть уже сохранённый с тем же вводом.

    Кабинет хранит сколько угодно разборов (Decision 36). Пара, которой нет места в «Сегодня»,
    сохраняется скрытой там. `limited=False` — сохранение ради оплаты или выдачи админом.
    """
    inputs = normalized(product, raw)
    row = find(db, user, product, inputs)
    # only the person's own save renames: orders and grants carry no names and must not wipe them
    if rename and row is not None and product.code == products.PAIR:
        _keep_names(db, row, inputs)
    if row is not None and row.removed_at is None:
        return row
    used = access.saved_count(db, user)
    if used >= settings.matrices_hard_cap:
        raise LocalizedHTTPException(status.HTTP_402_PAYMENT_REQUIRED,
                                     detail=lambda: say("matrix.hard_cap", cap=settings.matrices_hard_cap))
    via = "subscription" if limited and any(not r.per_reading and r.covers(product.code)
        for r in access.active_rights(db, user)) else None
    hidden = product.code == products.PAIR and today_full(db, user, inputs, skip=row.id if row else None)
    if row is not None:
        row.removed_at = None
        row.saved_via = row.saved_via or via
        row.today_hidden = hidden
        db.flush()
        return row
    row = Reading(user_id=user.id, saved_via=via, product=product.code,
                  inputs=json.dumps(inputs, ensure_ascii=False),
                  subject_key=product.subject_key(inputs), title=(title or None), today_hidden=hidden)
    db.add(row)
    db.flush()
    return row


def own(db: Session, user: User, reading_id: int, product: str | None = None) -> Reading:
    row = db.get(Reading, reading_id)
    # чужой разбор отдаёт 404, а не 403: существование чужих записей знать незачем
    if row is None or row.user_id != user.id or (product and row.product != product):
        named = product or (row.product if row is not None and row.user_id == user.id else "pair")
        raise LocalizedHTTPException(status.HTTP_404_NOT_FOUND, detail=lambda: say_for("matrix.not_found", named))
    return row


def card(db: Session, user: User, row: Reading) -> dict:
    """Карточка разбора: ввод, подпись и права. Толкований здесь нет — разбор считает фронт."""
    rights = access.active_rights(db, user)
    return {**row.item(), "can_delete": can_delete(db, row), **access.reading_state(rights, row),
            "unlocked": access.can_open(db, user, row, rights=rights),
            "plan": access.plan_label(db, rights, row)}


def can_delete(db: Session, row: Reading) -> bool:
    # A refunded individual purchase still belongs in the payment history and cannot be removed.
    purchases = db.scalars(select(Purchase).where(Purchase.reading_id == row.id,
        Purchase.paid_at.is_not(None)))
    # Legacy subscriptions can also reference the reading used at checkout.
    if any(purchase.body().get("per_reading", True) for purchase in purchases):
        return False
    if row.saved_via in {"admin", "subscription"}:
        return True
    rights = db.scalars(select(Entitlement.purchase_id).where(Entitlement.reading_id == row.id,
        Entitlement.per_reading.is_(True))).all()
    if any(purchase is None for purchase in rights):
        return True
    # A reading saved without any purchase holds nothing paid (Decision 32).
    return not rights
