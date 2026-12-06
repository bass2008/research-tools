from __future__ import annotations

import datetime as dt
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

Sex = Literal["m", "f"]
# идентификаторы тарифов лежат в базе, поэтому здесь свободная строка:
# существование проверяет роутер и отвечает 404, а не 422
TariffId = str


class BirthIn(BaseModel):
    birth: dt.date
    sex: Sex = "f"


class MatrixIn(BirthIn):
    title: str | None = Field(default=None, max_length=200)


class PairNamesIn(BaseModel):
    a: str = Field(default="", max_length=200)
    b: str = Field(default="", max_length=200)


class MatrixTitleIn(BaseModel):
    # пустая строка — сброс подписи: в кабинете тогда снова показывается дата
    title: str | None = Field(default=None, max_length=200)
    # a pair is named by its partners, not by a title of its own
    names: PairNamesIn | None = None


class PersonIn(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,40}$")
    name: str = Field(default="", max_length=40)
    birth: dt.date

    @field_validator("name")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()

    @field_validator("birth")
    @classmethod
    def _past(cls, v: dt.date) -> dt.date:
        # a day of slack: «today» on a phone east of the server is still tomorrow here
        if v.year < 1900 or v > dt.date.today() + dt.timedelta(days=1):
            raise ValueError("birth out of range")
        return v


def _birth_in_range(v: dt.date) -> dt.date:
    # a day of slack: «today» on a phone east of the server is still tomorrow here
    if v.year < 1900 or v > dt.date.today() + dt.timedelta(days=1):
        raise ValueError("birth out of range")
    return v


class MeIn(BaseModel):
    birth: dt.date
    sex: Sex

    @field_validator("birth")
    @classmethod
    def _range(cls, v: dt.date) -> dt.date:
        return _birth_in_range(v)


class ChosenPairIn(BaseModel):
    a: dt.date
    b: dt.date
    a_name: str = Field(default="", max_length=40)
    b_name: str = Field(default="", max_length=40)

    @field_validator("a", "b")
    @classmethod
    def _range(cls, v: dt.date) -> dt.date:
        return _birth_in_range(v)

    @field_validator("a_name", "b_name")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()


class PeopleIn(BaseModel):
    # a field left out stays as it is: a client that only changes «Моя дата» does not resend the list;
    # null clears «Моя дата» or the couple
    items: list[PersonIn] | None = Field(default=None, max_length=50)
    me: MeIn | None = None
    pair: ChosenPairIn | None = None

    @field_validator("items")
    @classmethod
    def _unique(cls, v: list[PersonIn] | None) -> list[PersonIn] | None:
        if v is not None and len({p.id for p in v}) != len(v):
            raise ValueError("duplicate id")
        return v


class TodayIn(BaseModel):
    shown: bool


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=3, max_length=200)

    @field_validator("email")
    @classmethod
    def _normalize(cls, v: str) -> str:
        return v.strip().lower()


class RegisterIn(Credentials):
    # the checkout forms create the account right before paying: the payment is the proof of intent
    purchase: bool = False
    # where the person was going (the query of /register), carried through the email link
    back: str = Field("", max_length=300)
    # the browser's unanswered wait key: a repeated letter shares it (app/letter_wait.py)
    wait: str | None = Field(None, min_length=20, max_length=100)


class LoginIn(Credentials):
    # the checkout forms sign in to pay: an account waiting for its first purchase may do that
    purchase: bool = False


class SignupConfirm(BaseModel):
    token: str = Field(min_length=16, max_length=4000)


class MailLogin(BaseModel):
    token: str = Field(min_length=16, max_length=4000)


class ResetRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def _normalize(cls, v: str) -> str:
        return v.strip().lower()


class ResetApply(BaseModel):
    token: str = Field(min_length=20, max_length=2000)
    password: str = Field(min_length=3, max_length=200)


class ReadingIn(BaseModel):
    product: str = Field(min_length=1, max_length=32)
    # ввод продукта; проверяет и приводит к хранимому виду сам продукт (`products.py`)
    inputs: dict
    title: str | None = Field(default=None, max_length=200)


class PaymentIn(BaseModel):
    provider: str | None = Field(default=None, pattern=r"^[a-z][a-z0-9_-]{0,31}$")
    # код предложения; поле зовётся по-старому, потому что так его шлёт фронт
    tariff: TariffId
    email: EmailStr
    # разовое предложение привязывается к разбору: либо он уже сохранён, либо сервер создаст его
    # из ввода. matrix_id и birth/sex — прежняя форма для личного разбора
    reading_id: int | None = None
    inputs: dict | None = None
    matrix_id: int | None = None
    birth: dt.date | None = None
    sex: Sex | None = None
    # bought inside the mobile app: the bank returns the buyer to the app, not to the site
    app: bool = False
    # kopecks on the pay button: if the price changed meanwhile (the New Year sale), nothing is charged
    expected_amount: int | None = Field(default=None, ge=0)
    @field_validator("email")
    @classmethod
    def _normalize(cls, v: str) -> str:
        return v.strip().lower()


class ReportRequest(BaseModel):
    reading_id: int | None = None
    # прежнее имя поля для личного разбора
    matrix_id: int | None = None
    # печать заново поверх готового файла: нужна, когда в отчёте оказалось не то
    fresh: bool = False


class PaymentRef(BaseModel):
    order_id: str


class PulseIn(BaseModel):
    """Отметка присутствия: идентификаторы анонимны, аккаунт определяется только по JWT."""
    visitor: str = Field(min_length=6, max_length=64)
    # Необязателен на время обновления: уже открытые страницы старой версии ещё 45 секунд
    # присылают только visitor. Для них visitor одновременно служит ключом вкладки.
    tab: str | None = Field(default=None, min_length=6, max_length=64)
    path: str = Field(default="/", max_length=200)


class MetrikaClientIn(BaseModel):
    # client_id null: Metrika did not answer, the visit is recorded without it
    counter_id: int = Field(ge=0, le=9007199254740991)
    client_id: str | None = Field(pattern=r"^[0-9]{1,64}$")
    # the pulse's visitor of this browser: the ClientID goes onto its own site visit (api/app/site_visits.py)
    visitor: str | None = Field(default=None, min_length=6, max_length=64)

    @model_validator(mode="after")
    def client_needs_counter(self):
        if self.client_id is not None and self.counter_id == 0:
            raise ValueError("ClientID без счётчика")
        return self


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=3, max_length=200)


class EmailChange(BaseModel):
    new_email: EmailStr
    current_password: str = Field(min_length=1, max_length=200)

    @field_validator("new_email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class OperationConfirm(BaseModel):
    token: str = Field(min_length=20, max_length=2000)


class ReadAllNotifications(BaseModel):
    through_id: int = Field(ge=0)
