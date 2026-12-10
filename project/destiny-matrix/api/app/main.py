from __future__ import annotations

from contextlib import asynccontextmanager

from sqlalchemy.orm import Session

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import audit, errors, geo, logs, newyear, offers, payments, presence, products, signals, site_visits, sites, store, visit_batch
from .client import client_kind
from .config import settings
from .db import get_db
from .deps import ghost_session, optional_user
from .models import User
from .http_errors import LocalizedHTTPException, message_translations
from .routers import ROUTERS
from .schemas import PulseIn
from .startup import startup
from .i18n import current_locale, is_validation, negotiate_locale, using_locale, validation_message, say


def create_app() -> FastAPI:
    logs.setup()
    settings.check()
    sites.profiles()
    # Локальное хранилище чистится ровно здесь, при поднятии приложения: ленивая чистка при первой
    # печати снесла бы файлы, ссылки на которые уже выданы.
    store.prepare()
    @asynccontextmanager
    async def lifespan(_: FastAPI):
        startup()
        yield
        # a release restarts the api: what the half-hour batch has not written yet would be lost
        visit_batch.flush_all()

    app = FastAPI(title=settings.app_name, version="0.1.0",
                  docs_url="/api/docs", openapi_url="/api/openapi.json", lifespan=lifespan)
    if settings.origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "Accept-Language"],
        )
    for router in ROUTERS:
        app.include_router(router, prefix=settings.api_prefix)

    @app.get(f"{settings.api_prefix}/tariffs", tags=["service"])
    def tariff_list(request: Request, product: str | None = None, db: Session = Depends(get_db)) -> dict:
        # справочник читается из базы: цену меняем часто, пересборка для этого не нужна.
        # test_payments говорит витрине, чем принимаются деньги: предупреждение «оплата тестовая»
        # было вшито в страницу и показывалось на боевом терминале после списания 250 рублей.
        country = geo.country(request)
        connections = payments.for_visitor(payments.available(), country, app=client_kind(request) == "app")
        # без продукта — витрина личного разбора: так её запрашивал фронт до появления продуктов
        return {"items": [newyear.public(db, o, o.public_body()) for o in offers.storefront(db, product or products.PERSONAL)],
                "free_sections": 2,
                "products": sorted(products.PRODUCTS),
                "payment_providers": [{"id": c.id, "provider": c.provider} for c in connections],
                "country": None if country == geo.UNKNOWN else country,
                "test_payments": bool(connections) and all(c.provider == "mock" for c in connections)}

    @app.get(f"{settings.api_prefix}/newyear", tags=["service"])
    def newyear_state(db: Session = Depends(get_db)) -> dict:
        # the site's New Year layer: the design and the sale flags, read on every page
        return newyear.state(db)

    @app.middleware("http")
    async def watch_failures(request: Request, call_next):
        return await errors.watch(request, call_next)

    @app.middleware("http")
    async def localize_request(request: Request, call_next):
        origin = request.headers.get(sites.HEADER)
        site = sites.find(origin) if origin else None
        locale = negotiate_locale(request.headers.get("accept-language"),
                                  default=site.default_locale if site else None)
        if origin and site is None:
            with using_locale(locale):
                messages = message_translations(lambda: say("site.invalid"))
                return JSONResponse({"detail": messages[locale], "messages": messages}, status_code=400)
        if site and (not request.headers.get("accept-language") or locale not in site.locales):
            locale = site.default_locale
        marked, located = audit.client.set(audit.client_of(request)), audit.address.set(audit.client_ip(request))
        try:
            with using_locale(locale), sites.using_site(site):
                response = await call_next(request)
        finally:
            audit.client.reset(marked)
            audit.address.reset(located)
        response.headers["Content-Language"] = locale
        country = getattr(request.state, "country", None)
        if country:
            response.headers[geo.HEADER] = country
        return response

    @app.post(f"{settings.api_prefix}/pulse", tags=["service"])
    def pulse(body: PulseIn, request: Request,
              user: User | None = Depends(optional_user),
              ghost: bool = Depends(ghost_session), db: Session = Depends(get_db)) -> dict:
        """Отметка «я здесь» раз в 45 секунд: онлайн в памяти и визит сайта (`site_visits`).

        Визитом сайта не считаются окно приложения (это время в приложении), роботы и админ, вошедший под
        чужим аккаунтом: иначе «последний раз на сайте» показывал бы визит админа вместо визита покупателя.
        """
        country = geo.country(request)
        agent = request.headers.get("user-agent", "")
        kind = client_kind(request)
        presence.touch(body.visitor, body.path, agent, tab=body.tab, app=kind == "app")
        if kind == "site" and not ghost and not presence.ROBOT.search(agent):
            site = sites.current_or_none()
            account = user.id if user is not None and user.deletion_requested_at is None and user.deleted_at is None else None
            site_visits.pulse(db, body.visitor, user_id=account, origin=site.origin if site else None, path=body.path,
                              country=country, locale=site.path_locale(body.path) if site else None)
        return {"ok": True}

    @app.exception_handler(LocalizedHTTPException)
    def localized_error(_request: Request, exc: LocalizedHTTPException) -> JSONResponse:
        signals.answered(exc.status_code, exc.detail, exc.__cause__)
        return JSONResponse({"detail": exc.detail, "messages": exc.messages, **({"code": exc.code} if exc.code else {})},
                            status_code=exc.status_code, headers=exc.headers)

    @app.exception_handler(ValueError)
    def value_error(request: Request, exc: ValueError) -> JSONResponse:
        # движок валидирует дату сам: будущее и до 1900 года — это 400, а не 500
        if not is_validation(exc):
            # any other ValueError is our code failing, not the visitor's date: it must not pass as a quiet 400
            signals.failure("server.value_error", f"{request.method} {request.url.path}: {signals.describe(exc)}", exc=exc)
        messages = message_translations(lambda: validation_message(exc))
        return JSONResponse({"detail": messages[current_locale()], "messages": messages}, status_code=400)

    # Имена полей приходят из схем и печатались покупателю как есть: «Проверьте поля: password»
    # не говорит ни что не так, ни что делать.
    # После «проверьте» нужен винительный падеж. Именительный давал покупателю фразы вроде
    # «Проверьте почта» ровно в момент отказа формы.
    FIELD_NAMES = {"email": "почту", "password": "пароль", "title": "название",
                   "birth": "дату рождения", "sex": "пол", "token": "ссылку",
                   "tariff": "тариф", "matrix_id": "дату", "reading_id": "разбор",
                   "inputs": "данные", "product": "продукт", "source": "источник"}
    FIELD_LIMITS = {"password": "пароль — от 3 до 200 знаков",
                    "email": "почта — в виде you@mail.ru, не длиннее 200 знаков",
                    "title": "название — не длиннее 200 знаков"}

    @app.exception_handler(RequestValidationError)
    def schema_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        # по контракту detail всегда строка; список ошибок уезжает отдельным полем
        fields = [str(part) for err in exc.errors() for part in err["loc"][1:]] or ["тело запроса"]
        unique = list(dict.fromkeys(fields))
        def render() -> str:
            english = current_locale() == "en"
            names = ({"email": "email", "password": "password", "title": "title", "birth": "birth date",
                      "sex": "sex", "token": "link", "tariff": "plan", "matrix_id": "date",
                      "reading_id": "reading", "inputs": "input", "product": "product", "source": "source"}
                     if english else FIELD_NAMES)
            rules = ({"password": "password must contain 3–200 characters",
                      "email": "use an email such as you@example.com, up to 200 characters",
                      "title": "title must not exceed 200 characters"} if english else FIELD_LIMITS)
            named = [names.get(f, "request body" if english and f == "тело запроса" else f) for f in unique]
            limits = [rules[f] for f in unique if f in rules]
            detail = ("Check " if english else "Проверьте ") + ", ".join(named) + "."
            if limits:
                detail += " " + "; ".join(limits) + "."
            return detail

        messages = message_translations(render)
        return JSONResponse(
            {"detail": messages[current_locale()], "messages": messages,
             "errors": [{"loc": list(e["loc"]), "type": e["type"]} for e in exc.errors()]},
            status_code=422,
        )

    return app


app = create_app()
