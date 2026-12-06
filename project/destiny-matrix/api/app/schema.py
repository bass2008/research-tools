"""Схема базы и её миграции.

    python -m app.schema ensure   создать недостающее, применить миграции, наполнить справочник
    python -m app.schema reset    снести всё и создать заново (только для стенда: уносит платежи)

Пустая база создаётся сразу в последнем виде. Живая — проходит миграции по порядку; каждая
применяется один раз, в одной транзакции, и записывается в `schema_migrations`.
"""
from __future__ import annotations

import json
import sqlite3
import uuid
import sys
from collections.abc import Callable

from sqlalchemy import inspect
from sqlalchemy.schema import CreateIndex, CreateTable

from .config import settings
from .db import Base, SessionLocal, engine
from . import models  # noqa: F401  — модели должны быть импортированы до create_all
from . import errors, offers, prices
from .models import User
from .security import hash_password


def seed_admin() -> str | None:
    """Админ должен существовать всегда, в том числе на пустой базе после чистки.

    Пароль ставится только при создании: у живого аккаунта его не перетираем.
    """
    email = next(iter(settings.admins), None)
    if not email:
        return None
    with SessionLocal() as db:
        if db.query(User).filter(User.email == email).first() is None:
            db.add(User(email=email, password_hash=hash_password(settings.admin_password)))
            db.commit()
            return f"{email} (создан, пароль из ADMIN_PASSWORD)"
        return f"{email} (уже есть)"


# --- База до миграций -------------------------------------------------------------------------
# Старые базы доводились до текущего вида добавлением колонок. Эти шаги нужны только базе, которая
# ещё не прошла миграцию 001: она читает старые таблицы именно в этом виде.

def add_missing_columns() -> list[str]:
    from sqlalchemy import text
    wanted = {
        "users": {
            "last_seen_at": "TIMESTAMP WITH TIME ZONE",
        },
        "report_jobs": {
            "locale": "VARCHAR(16) NOT NULL DEFAULT '" + ("en" if settings.site_lang == "en" else "ru") + "'",
        },
        "payments": {
            "provider": "VARCHAR(16) NOT NULL DEFAULT 'mock'",
            "status": "VARCHAR(24) NOT NULL DEFAULT 'NEW'",
            "pay_url": "VARCHAR(300)",
            "order_id": "VARCHAR(64)",
        },
    }
    added: list[str] = []
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table, columns in wanted.items():
            if table not in inspector.get_table_names():
                continue
            have = {c["name"] for c in inspector.get_columns(table)}
            for name, definition in columns.items():
                if name in have:
                    continue
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {definition}"))
                added.append(f"{table}.{name}")
    return added


def drop_retired_tables() -> list[str]:
    """create_all не сносит лишнее: снятая таблица иначе осталась бы на всех живых базах."""
    from sqlalchemy import text
    retired = ["leads"]
    have = set(inspect(engine).get_table_names())
    dropped = [name for name in retired if name in have]
    if dropped:
        with engine.begin() as conn:
            for name in dropped:
                conn.execute(text(f"DROP TABLE {name}"))
    return dropped


def revoke_duplicate_rights() -> int:
    """Дубли, оставшиеся от гонки двух платежей: лишнее право не удаляем, а гасим — деньги за
    него уже прошли, и след покупки должен остаться в истории. Без этого уникальный индекс
    на старой базе не создастся."""
    from sqlalchemy import bindparam, text
    if "entitlements" not in inspect(engine).get_table_names():
        return 0
    with engine.begin() as conn:
        stale = conn.execute(text(
            "SELECT id FROM entitlements WHERE revoked_at IS NULL AND matrix_id IS NOT NULL "
            "AND id NOT IN (SELECT MIN(id) FROM entitlements WHERE revoked_at IS NULL "
            "AND matrix_id IS NOT NULL GROUP BY user_id, matrix_id)"
        )).scalars().all()
        if not stale:
            return 0
        conn.execute(text(
            "UPDATE entitlements SET revoked_at = CURRENT_TIMESTAMP, "
            "note = COALESCE(note, 'дубль оплаты') WHERE id IN :ids"
        ).bindparams(bindparam("ids", expanding=True)), {"ids": list(stale)})
    return len(stale)


# --- Миграции ---------------------------------------------------------------------------------

def _table_ddl(name: str, as_name: str | None = None) -> str:
    ddl = str(CreateTable(Base.metadata.tables[name]).compile(dialect=engine.dialect)).strip()
    return ddl.replace(f"CREATE TABLE {name} ", f"CREATE TABLE {as_name} ", 1) if as_name else ddl


def _index_ddl(name: str) -> list[str]:
    return [str(CreateIndex(index).compile(dialect=engine.dialect)).strip()
            for index in sorted(Base.metadata.tables[name].indexes, key=lambda i: i.name)]


def _create(cur: sqlite3.Cursor, name: str) -> None:
    cur.execute(_table_ddl(name))
    for ddl in _index_ddl(name):
        cur.execute(ddl)


def _tables(cur: sqlite3.Cursor) -> set[str]:
    return {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def _count(cur: sqlite3.Cursor, table: str) -> int:
    return cur.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


def _access_of(scope: list[str]) -> tuple[list[str], bool, bool]:
    """Прежний вид доступа → продукты, привязка к разбору, хранение без ограничения."""
    if "all" in scope:
        return ["*"], False, "matrix" in scope
    return ["personal"], True, "matrix" in scope


def migrate_products(cur: sqlite3.Cursor) -> dict:
    """001. Продукты: дата → разбор, тариф → предложение, платёж → заказ и попытка оплаты.

    Номера сохраняются: разбор получает номер матрицы, заказ — номер платежа. Поэтому старые
    адреса `/matrices/<id>` и `/report?m=<id>`, ссылки в письмах и ключи PDF в хранилище остаются
    верными, а права и задания печати переезжают простым переименованием колонки.
    """
    have = _tables(cur)
    before = {t: _count(cur, t) for t in ("tariffs", "matrices", "payments", "entitlements",
                                          "report_jobs") if t in have}

    _create(cur, "offers")
    if "tariffs" in have:
        for row in cur.execute("SELECT id, name, price, scope, period_days FROM tariffs").fetchall():
            products, per_reading, store = _access_of(json.loads(row[3]))
            cur.execute("INSERT INTO offers (id, name, price, currency, channel, products, per_reading, "
                        "store_unlimited, period_days, public, sort) VALUES (?, ?, ?, 'RUB', 'site', ?, ?, ?, ?, ?, ?)",
                        (row[0], row[1], row[2], json.dumps(products), per_reading, store, row[4],
                         row[0] in (offers.SINGLE_ID, offers.MONTH_ID),
                         {offers.SINGLE_ID: 10, offers.MONTH_ID: 30}.get(row[0], 50)))

    _create(cur, "readings")
    if "matrices" in have:
        for row in cur.execute("SELECT id, user_id, birth, sex, title, created_at FROM matrices").fetchall():
            birth = str(row[2])[:10]
            cur.execute("INSERT INTO readings (id, user_id, product, inputs, subject_key, title, created_at) "
                        "VALUES (?, ?, 'personal', ?, ?, ?, ?)",
                        (row[0], row[1], json.dumps({"birth": birth, "sex": row[3]}),
                         f"{birth}|{row[3]}", row[4], row[5]))

    _create(cur, "purchases")
    if "payments" in have:
        for row in cur.execute("SELECT id, user_id, tariff_body, amount, matrix_id, created_at, paid_at, "
                               "refunded_at FROM payments").fetchall():
            body = json.loads(row[2])
            products, per_reading, store = _access_of(body.get("scope", []))
            body |= {"products": products, "per_reading": per_reading, "store_unlimited": store,
                     "currency": "RUB", "channel": "site"}
            cur.execute("INSERT INTO purchases (id, user_id, offer_id, offer_body, reading_id, amount, "
                        "currency, channel, created_at, paid_at, refunded_at) "
                        "VALUES (?, ?, ?, ?, ?, ?, 'RUB', 'site', ?, ?, ?)",
                        (row[0], row[1], body.get("id", ""), json.dumps(body, ensure_ascii=False),
                         row[4], row[3], row[5], row[6], row[7]))
        cur.execute(_table_ddl("payments", "new_payments"))
        cur.execute("INSERT INTO new_payments (id, user_id, purchase_id, amount, created_at, paid_at, "
                    "refunded_at, external_id, provider, status, pay_url, order_id) "
                    "SELECT id, user_id, id, amount, created_at, paid_at, refunded_at, external_id, "
                    "provider, status, pay_url, order_id FROM payments")
        cur.execute("DROP TABLE payments")
        cur.execute("ALTER TABLE new_payments RENAME TO payments")
        for ddl in _index_ddl("payments"):
            cur.execute(ddl)
    else:
        _create(cur, "payments")

    if "entitlements" in have:
        cur.execute(_table_ddl("entitlements", "new_entitlements"))
        rows = cur.execute("SELECT id, user_id, payment_id, scope, matrix_id, starts_at, expires_at, "
                           "revoked_at, note FROM entitlements").fetchall()
        for row in rows:
            products, per_reading, store = _access_of(json.loads(row[3]))
            cur.execute("INSERT INTO new_entitlements (id, user_id, purchase_id, products, per_reading, "
                        "store_unlimited, reading_id, starts_at, expires_at, revoked_at, note) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (row[0], row[1], row[2], json.dumps(products), per_reading, store, row[4],
                         row[5], row[6], row[7], row[8]))
        cur.execute("DROP TABLE entitlements")
        cur.execute("ALTER TABLE new_entitlements RENAME TO entitlements")
        for ddl in _index_ddl("entitlements"):
            # Дубли старой базы нормализует миграция 007 перед созданием этого индекса.
            if "ux_entitlement_active_purchase" not in ddl:
                cur.execute(ddl)
    else:
        _create(cur, "entitlements")

    if "report_jobs" in have:
        cur.execute(_table_ddl("report_jobs", "new_report_jobs"))
        cur.execute("INSERT INTO new_report_jobs (id, user_id, reading_id, status, locale, object_key, "
                    "size_bytes, error, created_at, started_at, finished_at) "
                    "SELECT id, user_id, matrix_id, status, locale, object_key, size_bytes, error, "
                    "created_at, started_at, finished_at FROM report_jobs")
        cur.execute("DROP TABLE report_jobs")
        cur.execute("ALTER TABLE new_report_jobs RENAME TO report_jobs")
        for ddl in _index_ddl("report_jobs"):
            cur.execute(ddl)
    else:
        _create(cur, "report_jobs")

    for old in ("matrices", "tariffs"):
        if old in have:
            cur.execute(f"DROP TABLE {old}")

    after = {"tariffs": _count(cur, "offers"), "matrices": _count(cur, "readings"),
             "payments": _count(cur, "purchases"), "entitlements": _count(cur, "entitlements"),
             "report_jobs": _count(cur, "report_jobs")}
    lost = {t: (n, after[t]) for t, n in before.items() if after[t] != n}
    if lost or _count(cur, "payments") != after["payments"]:
        raise RuntimeError(f"миграция 001 потеряла строки: {lost}")
    return {"было": before, "стало": after}


def subscription_price(cur: sqlite3.Cursor) -> dict:
    """002. Подписка «Три месяца без ограничений» открывает все продукты: 490 ₽ (владелец, 09.10.2026).
    Снимки прошлых заказов не трогаются — история цен не переписывается."""
    cur.execute("UPDATE offers SET price = 49000 WHERE id = 'month'")
    return {"подписка": cur.rowcount}


def granted_beside_bought(cur: sqlite3.Cursor) -> dict:
    """003. На разбор — одно купленное и одно выданное право: выданное админом поверх покупки
    переживает её возврат. Прежний индекс допускал одно право на разбор вообще."""
    names = ("ux_entitlement_active_reading", "ux_entitlement_granted_reading")
    for name in names:
        cur.execute(f"DROP INDEX IF EXISTS {name}")
    for index in Base.metadata.tables["entitlements"].indexes:
        if index.name in names:
            cur.execute(str(CreateIndex(index).compile(dialect=engine.dialect)).strip())
    return {"индексы прав": len(names)}


def subscription_rename(cur: sqlite3.Cursor) -> dict:
    """004. Подписка называется «Подписка на 3 месяца» (владелец, 09.10.2026). Имя, которое владелец
    поменял сам, не трогается; снимки прошлых заказов — тоже."""
    cur.execute("UPDATE offers SET name = 'Подписка на 3 месяца' "
                "WHERE id = 'month' AND name = 'Три месяца без ограничений'")
    return {"подписка": cur.rowcount}


def subscription_price_390(cur: sqlite3.Cursor) -> dict:
    """005. Подписка 390 ₽ (владелец, 11.10.2026). Снимки прошлых заказов не трогаются."""
    cur.execute("UPDATE offers SET price = 39000 WHERE id = 'month'")
    return {"подписка": cur.rowcount}


def prices_390_590(cur: sqlite3.Cursor) -> dict:
    """006. Разборы по 390 ₽, подписка 590 ₽ за 3 месяца (24.10.2026).
    Меняется только витрина: суммы и снимки существующих заказов сохраняются.
    """
    cur.execute("UPDATE offers SET price = 39000 WHERE id IN ('single', 'pair')")
    readings = cur.rowcount
    cur.execute("UPDATE offers SET price = 59000 WHERE id = 'month'")
    return {"разборы": readings, "подписка": cur.rowcount}


def unique_purchase_right(cur: sqlite3.Cursor) -> dict:
    """007. Один активный доступ на заказ, включая подписки без reading_id.
    Старые дубли сохраняются в истории отозванными; срок оставшегося права не меняется.
    """
    cur.execute("UPDATE entitlements SET revoked_at = CURRENT_TIMESTAMP, "
                "note = COALESCE(note, 'дубль права по заказу') "
                "WHERE purchase_id IS NOT NULL AND revoked_at IS NULL AND id NOT IN "
                "(SELECT MIN(id) FROM entitlements WHERE purchase_id IS NOT NULL "
                "AND revoked_at IS NULL GROUP BY purchase_id)")
    duplicates = cur.rowcount
    cur.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_entitlement_active_purchase "
                "ON entitlements(purchase_id) WHERE purchase_id IS NOT NULL AND revoked_at IS NULL")
    return {"дубли прав отозваны": duplicates}


def static_pair_chakras(cur: sqlite3.Cursor) -> dict:
    """008. Чакры входят в корпус: очередь и ожидания старого механизма больше не нужны."""
    removed = 0
    if "work_tasks" in _tables(cur):
        cur.execute("DELETE FROM work_tasks WHERE kind = 'pair_chakras'")
        removed = cur.rowcount
    for table in ("pair_chakra_waits", "pair_chakra_texts"):
        cur.execute(f"DROP TABLE IF EXISTS {table}")
    return {"старые задачи чакр удалены": removed}


def account_notifications(cur: sqlite3.Cursor) -> dict:
    for table, columns in {
        "users": {"email_verified_at": "DATETIME", "auth_version": "INTEGER NOT NULL DEFAULT 0"},
        "readings": {"saved_via": "VARCHAR(24)", "removed_at": "DATETIME"},
    }.items():
        existing = {r[1] for r in cur.execute(f"PRAGMA table_info({table})")}
        for column, ddl in columns.items():
            if column not in existing:
                cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
    for table in ("account_operations", "notifications", "notification_deliveries"):
        cur.execute(_table_ddl(table).replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1))
        for ddl in _index_ddl(table):
            cur.execute(ddl.replace("CREATE UNIQUE INDEX ", "CREATE UNIQUE INDEX IF NOT EXISTS ", 1).replace("CREATE INDEX ", "CREATE INDEX IF NOT EXISTS ", 1))
    # Историческое происхождение выводим только там, где есть доказательство права.
    cur.execute("""UPDATE readings SET saved_via='subscription' WHERE saved_via IS NULL
        AND EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id=readings.user_id
          AND e.per_reading=0 AND e.starts_at<=readings.created_at
          AND (e.expires_at IS NULL OR e.expires_at>readings.created_at)
          AND (e.revoked_at IS NULL OR e.revoked_at>readings.created_at)
          AND (e.products LIKE '%"*"%' OR e.products LIKE '%"' || readings.product || '"%'))""")
    return {"notifications": "created", "account_operations": "created"}


def remove_task_queue(cur: sqlite3.Cursor) -> dict:
    """Индивидуальные разборы заменили очередь MCP; старые задачи больше не нужны."""
    cur.execute("DROP TABLE IF EXISTS work_tasks")
    return {"task_queue": "removed"}


def individual_orders(cur: sqlite3.Cursor) -> dict:
    """013. A paid order creates individual reading requests: each remembers its order."""
    if "individual_readings" not in _tables(cur):
        return {}
    existing = {r[1] for r in cur.execute("PRAGMA table_info(individual_readings)")}
    if "purchase_id" not in existing:
        cur.execute("ALTER TABLE individual_readings ADD COLUMN purchase_id INTEGER REFERENCES purchases(id) ON DELETE SET NULL")
    cur.execute("CREATE INDEX IF NOT EXISTS ix_individual_readings_purchase_id ON individual_readings(purchase_id)")
    return {"individual_readings.purchase_id": "есть"}


def mobile_accounts(cur: sqlite3.Cursor) -> dict:
    existing = {r[1] for r in cur.execute("PRAGMA table_info(users)")}
    for column, ddl in {"deletion_requested_at": "DATETIME", "deleted_at": "DATETIME",
                        "deletion_locale": "VARCHAR(2)", "deletion_origin": "VARCHAR(200)"}.items():
        if column not in existing:
            cur.execute(f"ALTER TABLE users ADD COLUMN {column} {ddl}")
    for table in ("store_orders", "store_purchases", "store_notifications"):
        if table not in _tables(cur):
            _create(cur, table)
    return {"mobile_accounts": "created"}


def google_sign_in(cur: sqlite3.Cursor) -> dict:
    existing = {r[1] for r in cur.execute("PRAGMA table_info(users)")}
    if "has_password" not in existing:
        cur.execute("ALTER TABLE users ADD COLUMN has_password BOOLEAN NOT NULL DEFAULT 1")
    for table in ("google_identities", "google_auth_challenges"):
        if table not in _tables(cur):
            _create(cur, table)
    return {"google_sign_in": "created"}


def today_hidden(cur: sqlite3.Cursor) -> dict:
    if "today_hidden" not in {r[1] for r in cur.execute("PRAGMA table_info(readings)")}:
        cur.execute("ALTER TABLE readings ADD COLUMN today_hidden BOOLEAN NOT NULL DEFAULT 0")
    return {"today_hidden": "added"}


def today_person(cur: sqlite3.Cursor) -> dict:
    if "today_person" not in _tables(cur):
        _create(cur, "today_person")
    return {"today_person": "created"}


def checkout_pending(cur: sqlite3.Cursor) -> dict:
    if "checkout_pending_at" not in {r[1] for r in cur.execute("PRAGMA table_info(users)")}:
        cur.execute("ALTER TABLE users ADD COLUMN checkout_pending_at DATETIME")
    return {"checkout_pending_at": "added"}


def audit_source(cur: sqlite3.Cursor) -> dict:
    if "source" not in {r[1] for r in cur.execute("PRAGMA table_info(security_audit)")}:
        cur.execute("ALTER TABLE security_audit ADD COLUMN source VARCHAR(8)")
    return {"source": "added"}


def individual_public_id(cur: sqlite3.Cursor) -> dict:
    if "individual_readings" not in _tables(cur):
        return {}
    if "public_id" not in {r[1] for r in cur.execute("PRAGMA table_info(individual_readings)")}:
        cur.execute("ALTER TABLE individual_readings ADD COLUMN public_id VARCHAR(36)")
    ids = [r[0] for r in cur.execute("SELECT id FROM individual_readings WHERE public_id IS NULL")]
    cur.executemany("UPDATE individual_readings SET public_id=? WHERE id=?", [(str(uuid.uuid4()), i) for i in ids])
    cur.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_individual_readings_public_id ON individual_readings(public_id)")
    return {"individual_readings.public_id": len(ids)}


def today_choice(cur: sqlite3.Cursor) -> dict:
    if "today_choice" not in _tables(cur):
        _create(cur, "today_choice")
    return {"today_choice": "created"}


def vk_id(cur: sqlite3.Cursor) -> dict:
    for table in ("vk_identities", "vk_auth_challenges"):
        if table not in _tables(cur):
            _create(cur, table)
    return {"vk_id": "created"}


def vk_profile(cur: sqlite3.Cursor) -> dict:
    added = {}
    for table, columns in {"vk_identities": {"name": "VARCHAR(120)", "avatar": "VARCHAR(500)"},
                           "vk_auth_challenges": {"link_user_id": "INTEGER REFERENCES users(id) ON DELETE CASCADE",
                                                  "link_version": "INTEGER"}}.items():
        existing = {r[1] for r in cur.execute(f"PRAGMA table_info({table})")}
        for column, ddl in columns.items():
            if column not in existing:
                cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
                added[f"{table}.{column}"] = "added"
    return added


def vk_birth(cur: sqlite3.Cursor) -> dict:
    existing = {r[1] for r in cur.execute("PRAGMA table_info(vk_identities)")}
    added = {}
    for column, ddl in {"birth": "VARCHAR(10)", "sex": "VARCHAR(1)"}.items():
        if column not in existing:
            cur.execute(f"ALTER TABLE vk_identities ADD COLUMN {column} {ddl}")
            added[f"vk_identities.{column}"] = "added"
    return added


def letter_wait(cur: sqlite3.Cursor) -> dict:
    if "letter_waits" not in _tables(cur):
        _create(cur, "letter_waits")
    return {"letter_waits": "created"}


def last_seen_country(cur: sqlite3.Cursor) -> dict:
    if "last_seen_country" in {r[1] for r in cur.execute("PRAGMA table_info(users)")}:
        return {}
    cur.execute("ALTER TABLE users ADD COLUMN last_seen_country VARCHAR(7)")
    return {"users.last_seen_country": "added"}


# metrika_clients as 027 left it, until 041: a base that still meets 027 is rebuilt into this shape, not the model's
_VISIT_KEYS = ("CREATE TABLE new_metrika_clients (id INTEGER NOT NULL, user_id INTEGER NOT NULL, counter_id INTEGER NOT NULL, "
               "client_id VARCHAR(64), country VARCHAR(7), site_origin VARCHAR(255) NOT NULL, first_seen_at DATETIME NOT NULL, "
               "last_seen_at DATETIME NOT NULL, PRIMARY KEY (id), FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE)")
_VISIT_KEYS_INDEX = ("CREATE UNIQUE INDEX ux_metrika_clients_visit ON metrika_clients "
                     "(user_id, counter_id, ifnull(client_id, ''), ifnull(country, ''))")


def visit_country(cur: sqlite3.Cursor) -> dict:
    # a base older than the table gets it from create_all, already in this shape
    if "metrika_clients" not in _tables(cur):
        return {}
    columns = {r[1] for r in cur.execute("PRAGMA table_info(metrika_clients)")}
    if "id" in columns:
        return {}
    before = _count(cur, "metrika_clients")
    country = "nullif(country, '')" if "country" in columns else "NULL"
    cur.execute(_VISIT_KEYS)
    cur.execute("INSERT INTO new_metrika_clients (user_id, counter_id, client_id, country, site_origin, "
                f"first_seen_at, last_seen_at) SELECT user_id, counter_id, nullif(client_id, ''), {country}, "
                "site_origin, first_seen_at, last_seen_at FROM metrika_clients")
    cur.execute("DROP TABLE metrika_clients")
    cur.execute("ALTER TABLE new_metrika_clients RENAME TO metrika_clients")
    cur.execute(_VISIT_KEYS_INDEX)
    after = _count(cur, "metrika_clients")
    if after != before:
        raise RuntimeError(f"metrika_clients: {before} строк до, {after} после")
    return {"metrika_clients": f"{after} строк, страна в ключе"}


def google_email(cur: sqlite3.Cursor) -> dict:
    if ("google_identities" not in _tables(cur)
            or "email" in {r[1] for r in cur.execute("PRAGMA table_info(google_identities)")}):
        return {}
    cur.execute("ALTER TABLE google_identities ADD COLUMN email VARCHAR(320)")
    return {"google_identities.email": "added"}


# the grouped table as 029 left it; 031 folds it into app_visits and drops it, so it has no model any more
APP_CLIENTS_029 = ("CREATE TABLE new_app_clients (id INTEGER NOT NULL, user_id INTEGER, install_id VARCHAR(64), "
                   "app_version VARCHAR(32) NOT NULL, appmetrica_id VARCHAR(64), firebase_id VARCHAR(128), "
                   "country VARCHAR(7), source VARCHAR(16) NOT NULL, first_seen_at DATETIME NOT NULL, "
                   "last_seen_at DATETIME NOT NULL, PRIMARY KEY (id), "
                   "FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE)")
APP_CLIENTS_029_INDEXES = (
    "CREATE INDEX ix_app_clients_install_id ON app_clients (install_id)",
    "CREATE INDEX ix_app_clients_user_id ON app_clients (user_id)",
    "CREATE UNIQUE INDEX ux_app_clients_visit ON app_clients (ifnull(user_id, 0), ifnull(install_id, ''), app_version, "
    "ifnull(appmetrica_id, ''), ifnull(firebase_id, ''), ifnull(country, ''))")


def app_install(cur: sqlite3.Cursor) -> dict:
    # a launch without an account is recorded too: user_id becomes optional and the install joins the key
    if "app_clients" not in _tables(cur):
        return {}
    if "install_id" in {r[1] for r in cur.execute("PRAGMA table_info(app_clients)")}:
        return {}
    before = _count(cur, "app_clients")
    cur.execute(APP_CLIENTS_029)
    columns = ("id, user_id, app_version, appmetrica_id, firebase_id, country, source, first_seen_at, last_seen_at")
    cur.execute(f"INSERT INTO new_app_clients ({columns}) SELECT {columns} FROM app_clients")
    cur.execute("DROP TABLE app_clients")
    cur.execute("ALTER TABLE new_app_clients RENAME TO app_clients")
    for ddl in APP_CLIENTS_029_INDEXES:
        cur.execute(ddl)
    after = _count(cur, "app_clients")
    if after != before:
        raise RuntimeError(f"app_clients: {before} строк до, {after} после")
    return {"app_clients": f"{after} строк, установка в ключе, аккаунт необязателен"}


def app_visits(cur: sqlite3.Cursor) -> dict:
    # every launch is a row now and the groups are counted from them: a group's first and last launch are real
    # launches, so they become its rows; a launch app_visits already holds (written beside the group) is not doubled
    if "app_clients" not in _tables(cur):
        return {}
    if "app_visits" not in _tables(cur):
        _create(cur, "app_visits")
    groups = _count(cur, "app_clients")
    before = _count(cur, "app_visits")
    # firebase_id is left behind: the app never sent one and 036 drops the column
    columns = "user_id, install_id, app_version, appmetrica_id, country, source"
    for stamp, only in (("first_seen_at", ""), ("last_seen_at", "AND c.last_seen_at != c.first_seen_at")):
        cur.execute(f"INSERT INTO app_visits ({columns}, seen_at) SELECT {columns}, c.{stamp} FROM app_clients c "
                    f"WHERE NOT EXISTS (SELECT 1 FROM app_visits v WHERE v.seen_at = c.{stamp} "
                    f"AND ifnull(v.install_id, '') = ifnull(c.install_id, '')) {only}")
    cur.execute("DROP TABLE app_clients")
    return {"app_visits": f"{_count(cur, 'app_visits') - before} запусков из {groups} групп", "app_clients": "снята"}


def visit_duration(cur: sqlite3.Cursor) -> dict:
    if ("app_visits" not in _tables(cur)
            or "duration_seconds" in {r[1] for r in cur.execute("PRAGMA table_info(app_visits)")}):
        return {}
    cur.execute("ALTER TABLE app_visits ADD COLUMN duration_seconds INTEGER")
    return {"app_visits.duration_seconds": "added"}


def app_build(cur: sqlite3.Cursor) -> dict:
    if ("app_update_clients" not in _tables(cur)
            or "build" in {r[1] for r in cur.execute("PRAGMA table_info(app_update_clients)")}):
        return {}
    cur.execute("ALTER TABLE app_update_clients ADD COLUMN build VARCHAR(24) NOT NULL DEFAULT ''")
    return {"app_update_clients.build": "added"}


def visit_locale(cur: sqlite3.Cursor) -> dict:
    if ("app_visits" not in _tables(cur)
            or "locale" in {r[1] for r in cur.execute("PRAGMA table_info(app_visits)")}):
        return {}
    cur.execute("ALTER TABLE app_visits ADD COLUMN locale VARCHAR(2)")
    return {"app_visits.locale": "added"}


def update_store(cur: sqlite3.Cursor) -> dict:
    # JS updates are per store from 13 on: everything published before was built for RuStore
    done = {}
    for table in ("app_updates", "app_update_bases"):
        if table in _tables(cur) and "store" not in {r[1] for r in cur.execute(f"PRAGMA table_info({table})")}:
            cur.execute(f"ALTER TABLE {table} ADD COLUMN store VARCHAR(16) NOT NULL DEFAULT 'rustore'")
            done[f"{table}.store"] = "added"
    return done


def app_version_label(cur: sqlite3.Cursor) -> dict:
    # versions are three numbers from 03.12.2026: the launches of older apps lose the store's build number
    if "app_visits" not in _tables(cur):
        return {}
    from .app_version import version_label
    changed = 0
    for row_id, raw in cur.execute("SELECT id, app_version FROM app_visits WHERE app_version LIKE '%(%' "
                                   "OR app_version LIKE '%+%'").fetchall():
        label = version_label(raw)
        if label != raw:
            cur.execute("UPDATE app_visits SET app_version = ? WHERE id = ?", (label, row_id))
            changed += 1
    return {"app_visits.app_version": f"{changed} строк без номера сборки"} if changed else {}


def drop_visit_firebase_id(cur: sqlite3.Cursor) -> dict:
    # the app never sent a Firebase id: the column stayed empty on every row
    if "app_visits" not in _tables(cur) or "firebase_id" not in {r[1] for r in cur.execute("PRAGMA table_info(app_visits)")}:
        return {}
    cur.execute("ALTER TABLE app_visits DROP COLUMN firebase_id")
    return {"app_visits.firebase_id": "снята"}


def update_client_first_seen(cur: sqlite3.Cursor) -> dict:
    # an install's date: its first update check from now on; an older install gets its earliest launch, else its last check
    if "app_update_clients" not in _tables(cur):
        return {}
    if "first_seen_at" in {r[1] for r in cur.execute("PRAGMA table_info(app_update_clients)")}:
        return {}
    cur.execute("ALTER TABLE app_update_clients ADD COLUMN first_seen_at DATETIME")
    visits = "(SELECT min(v.seen_at) FROM app_visits v WHERE v.install_id = app_update_clients.client_id)" \
        if "app_visits" in _tables(cur) else "NULL"
    cur.execute(f"UPDATE app_update_clients SET first_seen_at = min(coalesce({visits}, last_seen_at), last_seen_at)")
    return {"app_update_clients.first_seen_at": f"{_count(cur, 'app_update_clients')} установок"}


def device_ids(cur: sqlite3.Cursor) -> dict:
    done = {}
    for table in ("app_visits", "app_update_clients"):
        if table in _tables(cur) and "device_id" not in {r[1] for r in cur.execute(f"PRAGMA table_info({table})")}:
            cur.execute(f"ALTER TABLE {table} ADD COLUMN device_id VARCHAR(64)")
            done[f"{table}.device_id"] = "добавлена"
    return done


def drop_device_marks(cur: sqlite3.Cursor) -> dict:
    if "app_update_clients" not in _tables(cur):
        return {}
    columns = {r[1] for r in cur.execute("PRAGMA table_info(app_update_clients)")}
    done = {}
    for column in ("marked", "label"):
        if column in columns:
            cur.execute(f"ALTER TABLE app_update_clients DROP COLUMN {column}")
            done[f"app_update_clients.{column}"] = "снята"
    return done


def store_billing_tables(cur: sqlite3.Cursor) -> dict:
    # the App Store's purchases share these tables with Google Play's: they are the stores', not Play's
    have, done = _tables(cur), {}
    for old, new in (("play_orders", "store_orders"), ("play_purchases", "store_purchases"),
                     ("play_notifications", "store_notifications")):
        if old in have:
            cur.execute(f"ALTER TABLE {old} RENAME TO {new}")
            done[old] = new
    cur.execute("DROP INDEX IF EXISTS ix_play_orders_user_id")
    for ddl in _index_ddl("store_orders"):
        cur.execute(ddl.replace("CREATE INDEX ", "CREATE INDEX IF NOT EXISTS ", 1))
    return done or {"store_orders": "уже"}


def _columns(cur: sqlite3.Cursor, table: str) -> set[str]:
    return {r[1] for r in cur.execute(f"PRAGMA table_info({table})")}


def _site_seen(cur: sqlite3.Cursor, source: str) -> dict[int, str]:
    return dict(cur.execute(f"SELECT user_id, max(seen) FROM ({source}) GROUP BY user_id").fetchall())


def site_visits(cur: sqlite3.Cursor) -> dict:
    # visits of the site are rows of site_visits, written by the api from the pulse (docs/schema.md «Визиты»); a visit key
    # of metrika_clients becomes visits at its first and its last time, as 031 did for the app, and users.last_seen_at
    # later than them one more. metrika_clients keeps the account's Metrika browsers only
    have = _tables(cur)
    keys = _columns(cur, "metrika_clients") if "metrika_clients" in have else set()
    users = _columns(cur, "users")
    if "last_seen_at" not in keys and "last_seen_at" not in users:
        return {}
    # the old Metrika.tsx wrote the app's window too: a key stamped within five minutes of the same account's app launch
    # is the app's time, not a site visit
    app = ("AND NOT EXISTS (SELECT 1 FROM app_visits a WHERE a.user_id = {who} "
           "AND abs(julianday(a.seen_at) - julianday({stamp})) * 86400 <= 300)") if "app_visits" in have else ""
    # users.last_seen_at too: before 05.12.2026 a pulse of the app's window moved it
    seen_app = app.format(who="u.id", stamp="u.last_seen_at")
    stamps = [f"SELECT m.user_id, m.{stamp} AS seen FROM metrika_clients m WHERE 1 {app.format(who='m.user_id', stamp='m.' + stamp)}"
              for stamp in ("first_seen_at", "last_seen_at")] if "last_seen_at" in keys else []
    sources = [*stamps, *([f"SELECT u.id AS user_id, u.last_seen_at AS seen FROM users u WHERE u.last_seen_at IS NOT NULL {seen_app}"]
                          if "last_seen_at" in users else [])]
    before = _site_seen(cur, " UNION ALL ".join(sources)) if sources else {}
    # a key whose every stamp is the app's is a ClientID of the app's window: no link either
    site_key = (f"(1 {app.format(who='m.user_id', stamp='m.first_seen_at')} OR 1 {app.format(who='m.user_id', stamp='m.last_seen_at')})"
                if app and "last_seen_at" in keys else "1")
    browsers = (cur.execute("SELECT count(DISTINCT m.user_id || ':' || m.counter_id || ':' || m.client_id) FROM metrika_clients m "
                            f"WHERE ifnull(m.client_id, '') != '' AND {site_key}").fetchone()[0] if keys else 0)
    if "site_visits" not in have:
        _create(cur, "site_visits")
    if "last_seen_at" in keys:
        country = "m.country" if "country" in keys else "NULL"
        for stamp, only in (("first_seen_at", ""), ("last_seen_at", "AND m.last_seen_at != m.first_seen_at")):
            cur.execute("INSERT INTO site_visits (user_id, site_origin, country, metrika_client_id, started_at) "
                        f"SELECT m.user_id, m.site_origin, {country}, nullif(m.client_id, ''), m.{stamp} "
                        f"FROM metrika_clients m WHERE 1 {only} {app.format(who='m.user_id', stamp='m.' + stamp)}")
    if "last_seen_at" in users:
        country = "last_seen_country" if "last_seen_country" in users else "NULL"
        cur.execute(f"INSERT INTO site_visits (user_id, country, started_at) SELECT id, {country}, last_seen_at FROM users u "
                    f"WHERE last_seen_at IS NOT NULL {seen_app} AND NOT EXISTS "
                    "(SELECT 1 FROM site_visits v WHERE v.user_id = u.id AND v.started_at >= u.last_seen_at)")
    if "last_seen_at" in keys:
        cur.execute(_table_ddl("metrika_clients", "new_metrika_clients"))
        cur.execute("INSERT INTO new_metrika_clients (user_id, counter_id, client_id, first_seen_at) "
                    "SELECT m.user_id, m.counter_id, m.client_id, min(m.first_seen_at) FROM metrika_clients m "
                    f"WHERE ifnull(m.client_id, '') != '' AND {site_key} GROUP BY m.user_id, m.counter_id, m.client_id")
        cur.execute("DROP TABLE metrika_clients")
        cur.execute("ALTER TABLE new_metrika_clients RENAME TO metrika_clients")
        for ddl in _index_ddl("metrika_clients"):
            cur.execute(ddl)
    for column in ("last_seen_at", "last_seen_country"):
        if column in users:
            cur.execute(f"ALTER TABLE users DROP COLUMN {column}")
    after = _site_seen(cur, "SELECT user_id, started_at AS seen FROM site_visits WHERE user_id IS NOT NULL")
    if after != before:
        changed = sorted(uid for uid in set(before) | set(after) if before.get(uid) != after.get(uid))
        raise RuntimeError(f"site_visits: «последний раз на сайте» разошёлся у аккаунтов {changed[:10]}")
    # a base older than metrika_clients gets it from create_all, already as the link
    links = _count(cur, "metrika_clients") if "metrika_clients" in _tables(cur) else 0
    if links != browsers:
        raise RuntimeError(f"metrika_clients: {browsers} браузеров Метрики до, {links} после")
    return {"site_visits": f"{_count(cur, 'site_visits')} визитов у {len(after)} аккаунтов",
            "metrika_clients": f"{links} связок", "users": "сняты last_seen_at, last_seen_country"}


MIGRATIONS: list[tuple[str, Callable[[sqlite3.Cursor], dict]]] = [
    ("001_products", migrate_products),
    ("002_subscription_price", subscription_price),
    ("003_granted_beside_bought", granted_beside_bought),
    ("004_subscription_rename", subscription_rename),
    ("005_subscription_price_390", subscription_price_390),
    ("006_prices_390_590", prices_390_590),
    ("007_unique_purchase_right", unique_purchase_right),
    ("008_static_pair_chakras", static_pair_chakras),
    ("010_account_notifications", account_notifications),
    ("012_remove_task_queue", remove_task_queue),
    ("013_individual_orders", individual_orders),
    ("014_mobile_accounts", mobile_accounts),
    ("015_google_sign_in", google_sign_in),
    ("016_today_hidden", today_hidden),
    ("017_today_person", today_person),
    ("018_checkout_pending", checkout_pending),
    ("019_audit_source", audit_source),
    ("020_individual_public_id", individual_public_id),
    ("021_today_choice", today_choice),
    ("022_vk_id", vk_id),
    ("023_vk_profile", vk_profile),
    ("024_vk_birth", vk_birth),
    ("025_letter_wait", letter_wait),
    ("026_last_seen_country", last_seen_country),
    ("027_visit_country", visit_country),
    ("028_google_email", google_email),
    ("029_app_install", app_install),
    ("030_app_build", app_build),
    ("031_app_visits", app_visits),
    ("032_visit_duration", visit_duration),
    ("033_visit_locale", visit_locale),
    ("034_update_store", update_store),
    ("035_app_version_label", app_version_label),
    ("036_drop_visit_firebase_id", drop_visit_firebase_id),
    ("037_update_client_first_seen", update_client_first_seen),
    ("038_device_ids", device_ids),
    ("039_drop_device_marks", drop_device_marks),
    ("040_store_billing_tables", store_billing_tables),
    ("041_site_visits", site_visits),
]


def _applied(cur: sqlite3.Cursor) -> set[str]:
    cur.execute("CREATE TABLE IF NOT EXISTS schema_migrations "
                "(id VARCHAR(64) PRIMARY KEY, applied_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL)")
    return {r[0] for r in cur.execute("SELECT id FROM schema_migrations")}


def migrate() -> list[str]:
    """Применить недостающие миграции. Внешние ключи на время переноса выключены: таблицы
    пересобираются, и проверка идёт целиком в конце — `foreign_key_check` до COMMIT."""
    raw = engine.raw_connection()
    con: sqlite3.Connection = raw.driver_connection
    previous = con.isolation_level
    con.isolation_level = None
    done: list[str] = []
    try:
        cur = con.cursor()
        fresh = "users" not in _tables(cur)
        applied = _applied(cur)
        if fresh:
            for name, _ in MIGRATIONS:
                cur.execute("INSERT OR IGNORE INTO schema_migrations (id) VALUES (?)", (name,))
            return done
        pending = [(name, step) for name, step in MIGRATIONS if name not in applied]
        if not pending:
            return done
        cur.execute("PRAGMA foreign_keys=OFF")
        try:
            for name, step in pending:
                cur.execute("BEGIN IMMEDIATE")
                try:
                    report = step(cur)
                    broken = cur.execute("PRAGMA foreign_key_check").fetchall()
                    if broken:
                        raise RuntimeError(f"миграция {name}: нарушены внешние ключи {broken[:5]}")
                    cur.execute("INSERT INTO schema_migrations (id) VALUES (?)", (name,))
                    cur.execute("COMMIT")
                except Exception:
                    cur.execute("ROLLBACK")
                    raise
                done.append(f"{name}: {report}")
        finally:
            cur.execute("PRAGMA foreign_keys=ON")
    finally:
        con.isolation_level = previous
        raw.close()
    return done


def ensure() -> None:
    have = set(inspect(engine).get_table_names())
    if "users" in have and "matrices" in have:
        # база до миграции 001: довести старые таблицы до вида, который она читает
        revoked = revoke_duplicate_rights()
        if revoked:
            print(f"погашено дублей прав: {revoked}")
        new_columns = add_missing_columns()
        if new_columns:
            print("добавлены колонки: " + ", ".join(new_columns))
    retired = drop_retired_tables()
    if retired:
        print("снятые таблицы удалены: " + ", ".join(retired))
    for line in migrate():
        print(f"миграция {line}")
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        rows = offers.seed(db)
        prices.seed(db)
    admin = seed_admin()
    if admin:
        print(f"админ: {admin}")
    trimmed = errors.trim()
    if trimmed:
        print(f"удалено старых ошибок: {trimmed}")
    print(f"схема на месте, предложений: {len(rows)}")
    for o in rows:
        print(f"  {o.id:8s} {o.name:28s} {o.price / 100:8.2f} ₽  "
              f"{'бессрочно' if o.period_days is None else str(o.period_days) + ' дней'}  "
              f"{','.join(o.product_list())}{'' if o.public else '  скрыто'}")


def reset() -> None:
    Base.metadata.drop_all(engine)
    print("таблицы снесены")
    ensure()


if __name__ == "__main__":
    {"ensure": ensure, "reset": reset}[sys.argv[1] if len(sys.argv) > 1 else "ensure"]()
