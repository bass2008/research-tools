from app import account_deletion
from app.db import Base
from app.models import User


def test_every_table_naming_an_account_is_decided_for_deletion():
    decided = {*account_deletion.PURGED, *account_deletion.CLEARED, *account_deletion.KEPT, *account_deletion.TRANSIENT}
    undecided = []
    for mapper in Base.registry.mappers:
        model = mapper.class_
        if model is User:
            continue
        names_account = any(
            column.name in {"user_id", "account_id"} or any(fk.column.table.name == "users" for fk in column.foreign_keys)
            for column in mapper.columns)
        if names_account and model not in decided:
            undecided.append(model.__name__)
    assert not undecided, f"таблицы с аккаунтом без решения в account_deletion: {undecided}"
