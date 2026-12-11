from __future__ import annotations

import datetime as dt
import json
import uuid

from sqlalchemy import (Boolean, Date, DateTime, ForeignKey, Index, Integer, String, Text, event,
                        UniqueConstraint, func, text)
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base
from .i18n import say, current_locale


def utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def as_utc(value: dt.datetime) -> dt.datetime:
    """sqlite отдаёт время без зоны — дописываем UTC, иначе сравнение с now() падает."""
    return value if value.tzinfo is not None else value.replace(tzinfo=dt.timezone.utc)


def iso(value: dt.datetime | None) -> str | None:
    return None if value is None else as_utc(value).isoformat()


@event.listens_for(Engine, "connect")
def _sqlite_pragmas(dbapi_connection, _record) -> None:
    """Внешние ключи в sqlite по умолчанию ВЫКЛЮЧЕНЫ, а без WAL читатель блокирует писателя.

    Без первой строки объявленный ниже ON DELETE CASCADE не работает вовсе — проверено:
    удаление пользователя оставляло его матрицы сиротами.
    """
    if type(dbapi_connection).__module__.startswith("sqlite3"):
        cur = dbapi_connection.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA busy_timeout=5000")
        cur.close()


class Offer(Base):
    """Цена продукта в канале продаж. Цену меняем часто, поэтому она живёт здесь, а не в коде.

    Один продукт может продаваться в разных каналах по разной цене: на сайте, на лендинге, позже в
    приложении. Канал определяет сервер, а не браузер (`offers.for_channel`).
    """

    __tablename__ = "offers"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)          # 'single' | 'month' | 'pair'
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    price: Mapped[int] = mapped_column(Integer, nullable=False)            # копейки
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="RUB",
                                          server_default="RUB")
    channel: Mapped[str] = mapped_column(String(32), nullable=False, default="site",
                                         server_default="site")
    # JSON-массив кодов продуктов; "*" — все продукты, включая будущие
    products: Mapped[str] = mapped_column(Text, nullable=False)
    # право привязано к одному разбору; иначе открывает любые разборы этих продуктов
    per_reading: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True,
                                              server_default=text("1"))
    store_unlimited: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False,
                                                  server_default=text("0"))
    period_days: Mapped[int | None] = mapped_column(Integer)               # NULL — бессрочно
    # на витрине; скрытое предложение можно купить только по прямой ссылке
    public: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True,
                                         server_default=text("1"))
    sort: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    def product_list(self) -> list[str]:
        return json.loads(self.products)

    def scopes(self) -> list[str]:
        return legacy_scope(self.per_reading, self.store_unlimited)

    def body(self) -> dict:
        """Снимок для заказа: всё, что нужно, чтобы объяснить покупку без справочника."""
        return {"id": self.id, "name": self.name, "price": self.price, "currency": self.currency,
                "channel": self.channel, "products": self.product_list(),
                "per_reading": self.per_reading, "store_unlimited": self.store_unlimited,
                "period_days": self.period_days, "scope": self.scopes()}

    def public_body(self) -> dict:
        from .offers import display_name
        return {**self.body(), "name": display_name(self.id, self.name)}


def legacy_scope(per_reading: bool, store_unlimited: bool) -> list[str]:
    """Прежние виды доступа (`single`, `matrix`, `all`) для фронта, который ещё читает их."""
    if per_reading:
        return ["single"]
    return ["single", "matrix", "all"] if store_unlimited else ["single", "all"]


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    has_password: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True,
                                               server_default=text("1"))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                    default=utcnow, server_default=func.now())
    email_verified_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # created by «Купить»: the account opens after a paid purchase or a confirmed email (access.checkout_pending)
    checkout_pending_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    auth_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    deletion_requested_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    deletion_locale: Mapped[str | None] = mapped_column(String(2))
    deletion_origin: Mapped[str | None] = mapped_column(String(200))

    readings: Mapped[list["Reading"]] = relationship(back_populates="user",
                                                     cascade="all, delete-orphan")
    purchases: Mapped[list["Purchase"]] = relationship(back_populates="user",
                                                       cascade="all, delete-orphan")
    payments: Mapped[list["Payment"]] = relationship(back_populates="user",
                                                     cascade="all, delete-orphan")
    entitlements: Mapped[list["Entitlement"]] = relationship(back_populates="user",
                                                             cascade="all, delete-orphan")

    def public(self) -> dict:
        return {"id": self.id, "email": self.email, "created_at": iso(self.created_at),
                "email_verified_at": iso(self.email_verified_at), "has_password": self.has_password}


class GoogleIdentity(Base):
    """A verified Google subject identifies one existing shared account, never its email."""
    __tablename__ = "google_identities"
    subject: Mapped[str] = mapped_column(String(255), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"),
                                         nullable=False, unique=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    # the Google address of the last sign-in, shown in «Способы входа»; never used to find the account
    email: Mapped[str | None] = mapped_column(String(320))


class GoogleAuthChallenge(Base):
    __tablename__ = "google_auth_challenges"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # SHA-256, not the bearer challenge
    nonce_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    client_id: Mapped[str] = mapped_column(String(255), nullable=False)
    site_origin: Mapped[str] = mapped_column(String(200), nullable=False)
    ip_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    consumed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # A password retry cannot switch identities/accounts after the initial 409.
    subject_hash: Mapped[str | None] = mapped_column(String(64))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    auth_version: Mapped[int | None] = mapped_column(Integer)


class VkIdentity(Base):
    __tablename__ = "vk_identities"
    subject: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"),
                                         nullable=False, unique=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    # shown in the cabinet as «signed in as»; refreshed on every VK sign-in
    name: Mapped[str | None] = mapped_column(String(120))
    avatar: Mapped[str | None] = mapped_column(String(500))
    # offered once as «Моя дата» (YYYY-MM-DD, m/f); only a full date with a year is kept
    birth: Mapped[str | None] = mapped_column(String(10))
    sex: Mapped[str | None] = mapped_column(String(1))


class LetterWait(Base):
    # the form that sent a sign-in letter waits here; opening the letter's link fills user_id and the form signs in
    __tablename__ = "letter_waits"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # SHA-256 of the key the form keeps
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # vk | signup | google
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))


class VkAuthChallenge(Base):
    __tablename__ = "vk_auth_challenges"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # SHA-256 of the browser-held key
    state_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    # PKCE verifier stays server-side: the browser only ever carries the code
    verifier: Mapped[str] = mapped_column(String(128), nullable=False)
    client_id: Mapped[str] = mapped_column(String(20), nullable=False)
    redirect_uri: Mapped[str] = mapped_column(String(300), nullable=False)
    site_origin: Mapped[str] = mapped_column(String(200), nullable=False)
    ip_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    consumed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # set when a signed-in person links VK ID from the cabinet: the code is attached to this account
    link_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    link_version: Mapped[int | None] = mapped_column(Integer)


# the account's Metrika browsers: finds a buyer in Metrika; its visits are site_visits (docs/schema.md «Визиты»)
class MetrikaClient(Base):
    __tablename__ = "metrika_clients"
    __table_args__ = (UniqueConstraint("user_id", "counter_id", "client_id", name="ux_metrika_clients_link"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    counter_id: Mapped[int] = mapped_column(Integer, nullable=False)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False)
    first_seen_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)


# a visit of the site, written by the api from the pulse (api/app/site_visits.py), never by the browser; the app's
# window is the app's and is not here. A row before 041 came from the old visit keys: no visitor, page or duration
class SiteVisit(Base):
    __tablename__ = "site_visits"
    __table_args__ = (Index("ix_site_visits_user_started", "user_id", "started_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # the anonymous visitor of the pulse (web/components/ui/PulseBeacon.tsx, localStorage)
    visitor: Mapped[str | None] = mapped_column(String(64), index=True)
    site_origin: Mapped[str | None] = mapped_column(String(255))
    entry_path: Mapped[str | None] = mapped_column(String(200))
    # by IP of the visit's first pulse (docs/user-country-ip.md): ISO code or "unknown"
    country: Mapped[str | None] = mapped_column(String(7))
    locale: Mapped[str | None] = mapped_column(String(2))
    metrika_client_id: Mapped[str | None] = mapped_column(String(64))
    started_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer)


class PushToken(Base):
    # a phone's RuStore Push token, given to the account signed in on it; rendered in its language and time zone
    __tablename__ = "push_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False)
    project: Mapped[str] = mapped_column(String(64), nullable=False)
    token: Mapped[str] = mapped_column(String(512), unique=True, nullable=False)
    locale: Mapped[str] = mapped_column(String(2), nullable=False, default="ru")
    time_zone: Mapped[str] = mapped_column(String(64), nullable=False, default="Europe/Moscow")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


# the twin of site_visits for the mobile app: every launch it reports (POST /mobile/visit, at most every ten minutes) with the
# install, device, account, app version, AppMetrica id and country by IP. A launch without an account
# is a row too (user_id NULL): the admin sees every install; its «По группам» groups these rows on the fly.
class AppVisit(Base):
    __tablename__ = "app_visits"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    install_id: Mapped[str | None] = mapped_column(String(64), index=True)
    # the phone, unlike install_id it outlives a reinstall (mobile/src/native/install.ts); NULL — an app from before 038
    device_id: Mapped[str | None] = mapped_column(String(64))
    app_version: Mapped[str] = mapped_column(String(32), nullable=False)
    appmetrica_id: Mapped[str | None] = mapped_column(String(64))
    country: Mapped[str | None] = mapped_column(String(7))
    # the app's language, from the Accept-Language of the visit; visits before 033 have none
    locale: Mapped[str | None] = mapped_column(String(2))
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    seen_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    # time on screen, by the app's ten-second ticks (POST /mobile/visit/{id}/time); NULL — a launch from before it
    duration_seconds: Mapped[int | None] = mapped_column(Integer)

    def item(self) -> dict:
        return {"id": self.id, "install_id": self.install_id, "device_id": self.device_id,
                "app_version": self.app_version, "appmetrica_id": self.appmetrica_id,
                "country": self.country, "locale": self.locale, "source": self.source, "seen_at": iso(self.seen_at),
                "duration_seconds": self.duration_seconds}


def default_title(birth: dt.date) -> str:
    """Подпись сохранённой матрицы на языке контура.

    Заголовок видит человек — в кабинете и в имени скачанного PDF, — поэтому он идёт через
    словарь. Русский заголовок на английском сайте держался здесь дольше всего именно потому,
    что строка выглядела служебной.
    """
    months = say("matrix.months").split()
    return say("matrix.default_title", day=birth.day, month=months[birth.month - 1],
               year=birth.year)


class AppStoreVersion(Base):
    __tablename__ = "app_store_versions"

    # rustore | google | apple: below min the app shows «Обновите приложение», below latest a banner
    store: Mapped[str] = mapped_column(String(16), primary_key=True)
    min_version: Mapped[str] = mapped_column(String(32), nullable=False, default="0.0.0")
    latest_version: Mapped[str] = mapped_column(String(32), nullable=False, default="0.0.0")
    url: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    updated_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class AppUpdate(Base):
    __tablename__ = "app_updates"

    # the id the app sees; a rollback republishes an earlier update under a new id (`restores`),
    # since the app only ever takes an update newer than its own
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    runtime_version: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    # test sees test and production updates, production only its own
    channel: Mapped[str] = mapped_column(String(16), nullable=False)
    # the store whose build it is built for and the only one that gets it (app_updates.STORES)
    store: Mapped[str] = mapped_column(String(16), nullable=False, default="rustore", server_default="rustore")
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    files: Mapped[str] = mapped_column(Text, nullable=False)
    critical: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    note: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    restores: Mapped[str | None] = mapped_column(String(36))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    rolled_back_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    alerted_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class AppUpdateClient(Base):
    __tablename__ = "app_update_clients"

    # EAS-Client-ID: one install, signed in or not; update_id NULL — runs the JS built into the APK
    client_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    device_id: Mapped[str | None] = mapped_column(String(64))
    runtime_version: Mapped[str] = mapped_column(String(32), nullable=False)
    channel: Mapped[str] = mapped_column(String(16), nullable=False)
    update_id: Mapped[str | None] = mapped_column(String(36), index=True)
    last_seen_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # the install's first update check, i.e. its first launch; set once, never moved (037 filled the older installs)
    first_seen_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # what the app itself says in Expo-Extra-Params: the signed-in account and the phone model, to recognise a device
    account_id: Mapped[int | None] = mapped_column(Integer, index=True)
    model: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    # dev, rustore-prerelease, rustore-release (docs/mobile-builds.md); "" — a build from before the app said it
    build: Mapped[str] = mapped_column(String(24), nullable=False, default="")


class AppUpdateBase(Base):
    __tablename__ = "app_update_bases"

    # the JS inside a store build (its embedded update): what a phone runs before its first update, the base of patches
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    runtime_version: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    launch_key: Mapped[str] = mapped_column(String(32), nullable=False)
    store: Mapped[str] = mapped_column(String(16), nullable=False, default="rustore", server_default="rustore")
    label: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AppUpdatePatch(Base):
    __tablename__ = "app_update_patches"

    # bsdiff from the launch JS of base_id (an update or a store build) to that of update_id; key names the patch file
    base_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    update_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    key: Mapped[str] = mapped_column(String(32), nullable=False)
    size: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AppUpdateFailure(Base):
    __tablename__ = "app_update_failures"
    __table_args__ = (Index("ux_app_update_failures", "update_id", "client_id", unique=True),)

    # an update that failed to launch on a device: expo-updates fell back and says so on its next check
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    update_id: Mapped[str] = mapped_column(String(36), nullable=False)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False)
    error: Mapped[str] = mapped_column(String(1024), nullable=False, default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AppUpdateEvent(Base):
    __tablename__ = "app_update_events"

    # the admin's «Журнал обновлений», written from the update checks: applied — the device runs a new update,
    # failed — it reported one as failed to launch, embedded — back on the JS built into the APK
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    account_id: Mapped[int | None] = mapped_column(Integer, index=True)
    model: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    runtime_version: Mapped[str] = mapped_column(String(32), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    update_id: Mapped[str | None] = mapped_column(String(36))
    previous_id: Mapped[str | None] = mapped_column(String(36))
    error: Mapped[str] = mapped_column(String(1024), nullable=False, default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)


class Reading(Base):
    """Разбор: продукт и введённые данные. Его хранят в кабинете, покупают и печатают.

    Номера личных разборов совпадают с номерами прежней таблицы `matrices`, поэтому старые адреса
    `/matrices/<id>` и `/report?m=<id>` и ссылки в письмах ведут туда же.
    """

    __tablename__ = "readings"
    __table_args__ = (Index("ix_readings_subject", "user_id", "product", "subject_key"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"),
                                         index=True, nullable=False)
    product: Mapped[str] = mapped_column(String(32), nullable=False)
    inputs: Mapped[str] = mapped_column(Text, nullable=False)              # JSON
    subject_key: Mapped[str] = mapped_column(String(200), nullable=False)
    title: Mapped[str | None] = mapped_column(String(200))
    saved_via: Mapped[str | None] = mapped_column(String(24))
    removed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # a saved pair shows its other person on «Сегодня» unless the owner hid it there
    today_hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("0"))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                    default=utcnow, server_default=func.now())

    user: Mapped[User] = relationship(back_populates="readings")

    def data(self) -> dict:
        return json.loads(self.inputs)

    @property
    def birth(self) -> dt.date | None:
        value = self.data().get("birth")
        return dt.date.fromisoformat(value) if value else None

    @property
    def sex(self) -> str | None:
        return self.data().get("sex")

    def label(self) -> str:
        from . import products
        product = products.get(self.product)
        return self.title or (product.default_title(self.data()) if product else str(self.id))

    def renamed(self) -> bool:
        # early versions stored the default title explicitly, in the language of that request
        from . import products
        from .i18n import SUPPORTED_LOCALES, using_locale
        product = products.get(self.product)
        if self.title is None or product is None:
            return self.title is not None
        defaults = set()
        for locale in SUPPORTED_LOCALES:
            with using_locale(locale):
                defaults.add(product.default_title(self.data()))
        return self.title not in defaults

    def item(self) -> dict:
        out = {"id": self.id, "product": self.product, "inputs": self.data(),
               "title": self.label(), "renamed": self.renamed(), "created_at": iso(self.created_at),
               "today_hidden": bool(self.today_hidden)}
        if self.product == "personal":
            out |= {"birth": self.data()["birth"], "sex": self.data()["sex"]}
        return out


class Price(Base):
    """Prices that are not one offer each. Individual readings are priced by the whole order:
    the ladder and the price after three. Kopecks, like offers."""

    __tablename__ = "prices"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    value: Mapped[int] = mapped_column(Integer, nullable=False)


class Purchase(Base):
    """Заказ: что купили, за сколько и где. Платёж — попытка его оплатить: карту отклонили —
    у того же заказа появляется новая попытка, а не второй заказ.

    Снимок предложения обязателен: цену меняем часто, история переписываться не должна. В снимке
    же язык, сайт и подключение оплаты — по ним письмо и досверка работают без запроса.
    """

    __tablename__ = "purchases"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"),
                                         index=True, nullable=False)
    offer_id: Mapped[str] = mapped_column(String(32), nullable=False)
    offer_body: Mapped[str] = mapped_column(Text, nullable=False)          # JSON на момент покупки
    reading_id: Mapped[int | None] = mapped_column(ForeignKey("readings.id", ondelete="SET NULL"),
                                                   index=True)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)           # копейки
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="RUB",
                                          server_default="RUB")
    channel: Mapped[str] = mapped_column(String(32), nullable=False, default="site",
                                         server_default="site")
    # Оплата и возврат — факты заказа. Остальные состояния (новый, не прошёл, брошен) берутся
    # у последней попытки: отдельная колонка здесь разошлась бы с досверкой, которая ставит
    # попытке «брошен».
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                    default=utcnow, server_default=func.now())
    paid_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    refunded_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship(back_populates="purchases")
    reading: Mapped["Reading | None"] = relationship()
    payments: Mapped[list["Payment"]] = relationship(back_populates="purchase",
                                                     cascade="all, delete-orphan",
                                                     order_by="Payment.id")

    def body(self) -> dict:
        return json.loads(self.offer_body)

    def state(self) -> str:
        if self.refunded_at is not None:
            return "refunded"
        if self.paid_at is not None:
            return "paid"
        attempt = self.last_payment()
        return attempt.state() if attempt else "new"

    def last_payment(self) -> "Payment | None":
        paid = [p for p in self.payments if p.paid_at is not None]
        return (paid or self.payments or [None])[-1]

    def item(self) -> dict:
        """Строка истории покупок. Поля платежа — от попытки, которая прошла, иначе от последней."""
        from .offers import display_name
        offer = self.body()
        if isinstance(offer.get("name"), str):
            offer["display_name"] = display_name(offer.get("id", ""), offer["name"])
        attempt = self.last_payment()
        return {"id": self.id, "amount": self.amount, "currency": self.currency, "tariff": offer,
                "reading_id": self.reading_id, "matrix_id": self.reading_id,
                "reading": self.reading.item() if self.reading else None,
                "product": (offer.get("products") or [None])[0] if offer.get("per_reading") else None,
                "external_id": attempt.external_id if attempt else None,
                "order_id": attempt.order_id if attempt else None,
                "provider": attempt.provider if attempt else None,
                "status": attempt.status if attempt else "NEW", "state": self.state(),
                "created_at": iso(self.created_at), "paid_at": iso(self.paid_at),
                "refunded_at": iso(self.refunded_at)}


class Payment(Base):
    """Попытка оплатить заказ у провайдера: номер у банка, ссылка на форму, банковский статус."""

    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"),
                                         index=True, nullable=False)
    purchase_id: Mapped[int] = mapped_column(ForeignKey("purchases.id", ondelete="CASCADE"),
                                             index=True, nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)            # копейки
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                    default=utcnow, server_default=func.now())
    paid_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    refunded_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    external_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False, default="mock",
                                          server_default="mock")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="NEW",
                                        server_default="NEW")
    pay_url: Mapped[str | None] = mapped_column(String(300))
    # номер заказа у провайдера: нужен, чтобы вернуть человека к уже начатому платежу, а не
    # выставлять второй счёт за ту же дату
    order_id: Mapped[str | None] = mapped_column(String(64), index=True)
    user: Mapped[User] = relationship(back_populates="payments")
    purchase: Mapped[Purchase] = relationship(back_populates="payments")

    def body(self) -> dict:
        return self.purchase.body()

    @property
    def reading_id(self) -> int | None:
        return self.purchase.reading_id

    def state(self) -> str:
        """Одно состояние вместо трёх отметок. Раньше каждый экран собирал исход сам, и порядок
        проверок решал результат: страница возврата смотрела на «оплачено» раньше, чем на «возврат»,
        и поздравляла с покупкой уже возвращённого платежа. Отметка об оплате — факт истории, она
        остаётся навсегда, поэтому первым проверяется возврат."""
        if self.refunded_at is not None or self.status in ("REFUNDED", "PARTIAL_REFUNDED"):
            return "refunded"
        if self.paid_at is not None:
            return "paid"
        if self.status == "ABANDONED":
            return "abandoned"
        if self.status in ("REJECTED", "DEADLINE_EXPIRED", "ATTEMPTS_EXPIRED", "AUTH_FAIL",
                           "REVERSED", "CANCELED"):
            return "failed"
        return "new"

    def item(self) -> dict:
        from .offers import display_name
        from .payments import kind
        tariff = self.body()
        if isinstance(tariff.get("name"), str):
            tariff["display_name"] = display_name(tariff.get("id", ""), tariff["name"])
        return {"id": self.id, "amount": self.amount, "tariff": tariff,
                # a store charges in the buyer's currency; a license tester's purchase charges nothing
                "currency": (self.purchase.currency if self.purchase else None) or "RUB", "test": bool(tariff.get("test")),
                "purchase_id": self.purchase_id,
                "reading_id": self.reading_id, "matrix_id": self.reading_id,
                "external_id": self.external_id,
                "provider": self.provider, "provider_kind": kind(self.provider),
                "status": self.status, "state": self.state(),
                "created_at": iso(self.created_at), "paid_at": iso(self.paid_at),
                "refunded_at": iso(self.refunded_at)}


PAYMENT_STATES = ("new", "paid", "refunded", "failed", "abandoned")


class StoreOrder(Base):
    """The profile ID passed to Billing binds one purchase to one server-side subject."""
    __tablename__ = "store_orders"
    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    purchase_id: Mapped[int] = mapped_column(ForeignKey("purchases.id"), nullable=False, unique=True)
    product_id: Mapped[str] = mapped_column(String(32), nullable=False)
    account_id: Mapped[str] = mapped_column(String(64), nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    purchase: Mapped[Purchase] = relationship()


class StorePurchase(Base):
    """Tokens are private provider credentials: never included in history/status responses."""
    __tablename__ = "store_purchases"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("store_orders.id"), nullable=False, unique=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    token: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="pending")
    expires_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    auto_renewing: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    finalized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    cancellation_pending: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    cancellation_completed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    checked_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # Only the isolated mock provider writes these normalized, non-personal fields.
    mock_snapshot: Mapped[str | None] = mapped_column(Text)
    order: Mapped[StoreOrder] = relationship()


class StoreNotification(Base):
    __tablename__ = "store_notifications"
    message_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    processed_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Entitlement(Base):
    """Право доступа. Отдельно от заказа: доступ бывает без денег (промо, компенсация),
    а заказ бывает без доступа (возврат, неоплаченная попытка)."""

    __tablename__ = "entitlements"
    # Два одновременных платежа за один разбор читали «доступа ещё нет» оба и оба его выдавали:
    # списывалось вдвое. Проверка перед записью гонку не ловит — ловит индекс. Купленное и
    # выданное — разные факты: выданное поверх покупки обязано пережить её возврат, поэтому на
    # разбор допускается одно купленное и одно выданное право.
    __table_args__ = (
        Index("ux_entitlement_active_purchase", "purchase_id", unique=True,
              sqlite_where=text("purchase_id IS NOT NULL AND revoked_at IS NULL")),
        Index("ux_entitlement_active_reading", "user_id", "reading_id", unique=True,
              sqlite_where=text("reading_id IS NOT NULL AND revoked_at IS NULL AND purchase_id IS NOT NULL")),
        Index("ux_entitlement_granted_reading", "user_id", "reading_id", unique=True,
              sqlite_where=text("reading_id IS NOT NULL AND revoked_at IS NULL AND purchase_id IS NULL")),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"),
                                         index=True, nullable=False)
    purchase_id: Mapped[int | None] = mapped_column(ForeignKey("purchases.id", ondelete="SET NULL"),
                                                    index=True)
    products: Mapped[str] = mapped_column(Text, nullable=False)              # JSON, снимок предложения
    per_reading: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True,
                                              server_default=text("1"))
    store_unlimited: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False,
                                                  server_default=text("0"))
    reading_id: Mapped[int | None] = mapped_column(ForeignKey("readings.id", ondelete="CASCADE"))
    starts_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                   default=utcnow, server_default=func.now())
    expires_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    note: Mapped[str | None] = mapped_column(String(120))                   # «промо», «компенсация»

    user: Mapped[User] = relationship(back_populates="entitlements")

    def product_list(self) -> list[str]:
        return json.loads(self.products)

    def covers(self, product: str) -> bool:
        from .products import covers
        return covers(self.product_list(), product)

    def scopes(self) -> list[str]:
        return legacy_scope(self.per_reading, self.store_unlimited)

    def active(self, now: dt.datetime | None = None) -> bool:
        now = now or utcnow()
        if self.revoked_at is not None:
            return False
        if as_utc(self.starts_at) > now:
            return False
        return self.expires_at is None or as_utc(self.expires_at) > now

    def item(self) -> dict:
        return {"id": self.id, "products": self.product_list(), "per_reading": self.per_reading,
                "store_unlimited": self.store_unlimited, "scope": self.scopes(),
                "reading_id": self.reading_id, "matrix_id": self.reading_id,
                "purchase_id": self.purchase_id,
                "starts_at": iso(self.starts_at), "expires_at": iso(self.expires_at),
                "revoked_at": iso(self.revoked_at), "note": self.note}


class ReportJob(Base):
    """Задача на печать PDF. Пользователь её не видит: для него запрос синхронный, а таблица
    нужна админу, чтобы видеть, сколько разборов печатали и сколько это заняло."""
    __tablename__ = "report_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"),
                                        index=True, nullable=False)
    reading_id: Mapped[int] = mapped_column(ForeignKey("readings.id", ondelete="CASCADE"),
                                            index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="running")
    locale: Mapped[str] = mapped_column(String(16), nullable=False, default=current_locale)
    object_key: Mapped[str | None] = mapped_column(String(300))
    size_bytes: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                    default=utcnow, server_default=func.now())
    started_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship()
    reading: Mapped[Reading] = relationship()

    def seconds(self) -> float | None:
        if self.started_at is None or self.finished_at is None:
            return None
        return round((as_utc(self.finished_at) - as_utc(self.started_at)).total_seconds(), 1)

    def item(self) -> dict:
        return {"id": self.id, "reading_id": self.reading_id, "matrix_id": self.reading_id,
                "status": self.status, "locale": self.locale,
                "created_at": iso(self.created_at), "started_at": iso(self.started_at),
                "finished_at": iso(self.finished_at), "seconds": self.seconds(),
                "size_bytes": self.size_bytes, "error": self.error}


class PaymentSweep(Base):
    """Прогон досверки платежей. Задача создаётся только когда есть что опрашивать: пустые
    прогоны раз в пять минут засорили бы очередь."""
    __tablename__ = "payment_sweeps"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="running")
    started_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                    default=utcnow, server_default=func.now())
    finished_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    checked: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    changed: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    log: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    error: Mapped[str | None] = mapped_column(String(300))

    def entries(self) -> list[dict]:
        return json.loads(self.log)

    def seconds(self) -> float | None:
        if self.finished_at is None:
            return None
        return round((as_utc(self.finished_at) - as_utc(self.started_at)).total_seconds(), 1)

    def item(self) -> dict:
        return {"id": self.id, "status": self.status, "checked": self.checked,
                "changed": self.changed, "seconds": self.seconds(),
                "started_at": iso(self.started_at), "finished_at": iso(self.finished_at),
                "error": self.error, "log": self.entries()}


class JobHealth(Base):
    # a background check that repeats (the sweep): a row only while it fails, so the admin hears of it once it has failed
    # for half an hour and once more when it passes again (signals.job_outcome)
    __tablename__ = "job_health"

    kind: Mapped[str] = mapped_column(String(60), primary_key=True)
    failing_since: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    alerted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class ErrorLog(Base):
    """Пятисотки: по ним считается тревога и видно, что именно сломалось. Тела запросов и
    персональных данных здесь нет намеренно — только метод, путь и голова трассировки."""
    __tablename__ = "error_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                            default=utcnow, server_default=func.now(), index=True)
    method: Mapped[str] = mapped_column(String(8), nullable=False)
    path: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[int] = mapped_column(Integer, nullable=False)
    message: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    trace: Mapped[str | None] = mapped_column(Text)

    def item(self) -> dict:
        return {"id": self.id, "at": iso(self.at), "method": self.method, "path": self.path,
                "status": self.status, "message": self.message, "trace": self.trace}


class SecurityAudit(Base):
    """Журнал попыток входа, регистрации и сброса пароля: успех, отказ или отсечение лимитом.
    Виден только админу. Почта тут хранится намеренно (в отличие от error_log): смысл журнала —
    видеть, какой аккаунт и с какого адреса перебирают."""
    __tablename__ = "security_audit"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                            default=utcnow, server_default=func.now(), index=True)
    action: Mapped[str] = mapped_column(String(16), nullable=False)          # login | register | reset
    outcome: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # success | failed | throttled
    email: Mapped[str | None] = mapped_column(String(320), index=True)
    ip: Mapped[str | None] = mapped_column(String(64))
    source: Mapped[str | None] = mapped_column(String(8))                    # site | mobile

    def item(self) -> dict:
        return {"id": self.id, "at": iso(self.at), "action": self.action,
                "outcome": self.outcome, "email": self.email, "ip": self.ip, "source": self.source}


AUDIT_ACTIONS = ("login", "mail_login", "register", "reset", "impersonate", "password_change", "email_verify", "email_change")
AUDIT_OUTCOMES = ("success", "failed", "throttled", "pending")


class AccountOperation(Base):
    __tablename__ = "account_operations"
    __table_args__ = (
        Index("ux_account_operation_pending", "user_id", unique=True,
              sqlite_where=text("completed_at IS NULL AND canceled_at IS NULL")),
        {"sqlite_autoincrement": True},
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    data: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    canceled_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (Index("ux_notification_event", "type", "event_key", unique=True),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    type: Mapped[str] = mapped_column(String(40), nullable=False)
    event_key: Mapped[str] = mapped_column(String(200), nullable=False)
    data: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class NotificationDelivery(Base):
    __tablename__ = "notification_deliveries"
    __table_args__ = (
        Index("ux_notification_recipient", "notification_id", "user_id", unique=True),
        Index("ix_notification_inbox", "user_id", "id"),
        {"sqlite_autoincrement": True},
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    notification_id: Mapped[int] = mapped_column(ForeignKey("notifications.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    delivered_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    read_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    email_status: Mapped[str | None] = mapped_column(String(8))
    notification: Mapped[Notification] = relationship()
    user: Mapped[User] = relationship()


class IndividualReading(Base):
    __tablename__ = "individual_readings"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    product: Mapped[str] = mapped_column(String(16))
    kind: Mapped[str] = mapped_column(String(24), default="personal", server_default="personal")
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    inputs: Mapped[str] = mapped_column(Text)
    locale: Mapped[str] = mapped_column(String(2), default="ru")
    comment: Mapped[str] = mapped_column(Text, default="")
    automatic_reading: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    article: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    approved_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # the paid order that created the request; admin requests have none
    purchase_id: Mapped[int | None] = mapped_column(ForeignKey("purchases.id", ondelete="SET NULL"), nullable=True, index=True)
    # the reading's address: whoever has it can read the published article
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=lambda: str(uuid.uuid4()))
    user: Mapped[User] = relationship()


class TodayPerson(Base):
    # a date added by hand on «Сегодня»; the same list on the site and in the app. The id is the client's own
    __tablename__ = "today_person"
    __table_args__ = (Index("ux_today_person_client", "user_id", "client_id", unique=True),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    client_id: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(40), nullable=False, default="", server_default="")
    birth: Mapped[dt.date] = mapped_column(Date, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    def public(self) -> dict:
        return {"id": self.client_id, "name": self.name, "birth": self.birth.isoformat()}


class TodayChoice(Base):
    # «Моя дата» and the couple open on «Пара»: one choice for the account, on the site and in the app
    __tablename__ = "today_choice"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    me_birth: Mapped[dt.date | None] = mapped_column(Date)
    me_sex: Mapped[str | None] = mapped_column(String(1))
    pair_a: Mapped[dt.date | None] = mapped_column(Date)
    pair_b: Mapped[dt.date | None] = mapped_column(Date)
    pair_a_name: Mapped[str] = mapped_column(String(40), nullable=False, default="", server_default="")
    pair_b_name: Mapped[str] = mapped_column(String(40), nullable=False, default="", server_default="")
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    def me(self) -> dict | None:
        return {"birth": self.me_birth.isoformat(), "sex": self.me_sex or "f"} if self.me_birth else None

    def pair(self) -> dict | None:
        if not (self.pair_a and self.pair_b):
            return None
        return {"a": self.pair_a.isoformat(), "b": self.pair_b.isoformat(), "a_name": self.pair_a_name, "b_name": self.pair_b_name}
