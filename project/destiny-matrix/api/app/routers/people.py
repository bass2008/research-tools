from __future__ import annotations

import json

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .. import products
from ..db import get_db
from ..deps import current_user
from ..models import Reading, TodayChoice, TodayPerson, User
from ..schemas import PeopleIn

router = APIRouter(prefix="/people", tags=["people"])


def _first(db: Session, user: User, product: str) -> dict | None:
    row = db.scalar(select(Reading).where(Reading.user_id == user.id, Reading.product == product, Reading.removed_at.is_(None))
                    .order_by(Reading.id).limit(1))
    return json.loads(row.inputs) if row else None


# Nothing chosen yet: the first personal matrix and the first couple saved in the account are the choice, so a device
# never fills the account with whatever date it happened to keep
def _default_me(db: Session, user: User) -> dict | None:
    inputs = _first(db, user, products.PERSONAL)
    return {"birth": inputs["birth"], "sex": inputs.get("sex") or "f"} if inputs and inputs.get("birth") else None


def _default_pair(db: Session, user: User) -> dict | None:
    inputs = _first(db, user, products.PAIR)
    a, b = (inputs or {}).get("a") or {}, (inputs or {}).get("b") or {}
    if not (a.get("birth") and b.get("birth")):
        return None
    return {"a": a["birth"], "b": b["birth"], "a_name": a.get("name") or "", "b_name": b.get("name") or ""}


def listing(db: Session, user: User) -> dict:
    rows = db.scalars(select(TodayPerson).where(TodayPerson.user_id == user.id).order_by(TodayPerson.position, TodayPerson.id))
    choice = db.get(TodayChoice, user.id)
    me = choice.me() if choice else None
    pair = choice.pair() if choice else None
    return {"items": [row.public() for row in rows], "me": me or _default_me(db, user), "pair": pair or _default_pair(db, user)}


@router.get("")
def read(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return listing(db, user)


# The whole list at once: it is short, and the client that edited it last is right. «Моя дата» and the couple
# open on «Пара» travel with it, so the site and the app show the same choice.
@router.put("")
def replace(payload: PeopleIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    sent = payload.model_fields_set
    if "items" in sent and payload.items is not None:
        db.execute(delete(TodayPerson).where(TodayPerson.user_id == user.id))
        for position, person in enumerate(payload.items):
            db.add(TodayPerson(user_id=user.id, client_id=person.id, name=person.name, birth=person.birth, position=position))
    if "me" in sent or "pair" in sent:
        choice = db.get(TodayChoice, user.id) or TodayChoice(user_id=user.id)
        if "me" in sent:
            choice.me_birth, choice.me_sex = (payload.me.birth, payload.me.sex) if payload.me else (None, None)
        if "pair" in sent:
            p = payload.pair
            choice.pair_a, choice.pair_b = (p.a, p.b) if p else (None, None)
            choice.pair_a_name, choice.pair_b_name = (p.a_name, p.b_name) if p else ("", "")
        db.add(choice)
    db.commit()
    return listing(db, user)
