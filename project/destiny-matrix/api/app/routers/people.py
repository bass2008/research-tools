from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import current_user
from ..models import TodayPerson, User
from ..schemas import PeopleIn

router = APIRouter(prefix="/people", tags=["people"])


def listing(db: Session, user: User) -> dict:
    rows = db.scalars(select(TodayPerson).where(TodayPerson.user_id == user.id).order_by(TodayPerson.position, TodayPerson.id))
    return {"items": [row.public() for row in rows]}


@router.get("")
def read(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return listing(db, user)


# The whole list at once: it is short, and the client that edited it last is right.
@router.put("")
def replace(payload: PeopleIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    db.execute(delete(TodayPerson).where(TodayPerson.user_id == user.id))
    for position, person in enumerate(payload.items):
        db.add(TodayPerson(user_id=user.id, client_id=person.id, name=person.name, birth=person.birth, position=position))
    db.commit()
    return listing(db, user)
