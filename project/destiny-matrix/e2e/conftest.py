"""Браузерные сценарии: ходим по сайту так, как ходит человек — кликами, без подмены состояния.

Стенд поднимается заранее (compose/scripts/run.sh) и должен работать на мок-оплате:
PAYMENT_PROVIDER=mock, иначе тесты уйдут на живую форму банка.
"""
from __future__ import annotations

import os
import pathlib
import shlex
import subprocess
import uuid

import pytest
from playwright.sync_api import Page, sync_playwright
from target import is_remote
from urllib.parse import urlsplit

BASE = os.environ.get("E2E_URL", "http://localhost:3000")
# the two profiles of one stand: Russian on localhost, international on 127.0.0.1; run-tests.sh gives the gate's own port
RU_URL = os.environ.get("E2E_RUSSIAN_URL", "http://localhost:3000")
EN_URL = os.environ.get("E2E_INTERNATIONAL_URL", "http://127.0.0.1:3000")
RU_HOST = urlsplit(RU_URL).netloc


def absolute(url: str) -> str:
    """Signed downloads come back site-relative (they must also work on emulator/LAN host aliases)."""
    import urllib.parse
    return urllib.parse.urljoin(BASE + "/", url)
REMOTE = is_remote(BASE)
ADMIN = (os.environ.get("E2E_ADMIN", "snborodaenko@mail.ru"), os.environ.get("E2E_ADMIN_PASSWORD", "123"))

# Тестовый контур закрыт паролем на уровне nginx: боты и посторонние получают 401 вместо страниц.
# Прогоны про пароль знать не должны — читаем его сами из того же файла, где живут ключи банка.
# На локальном стенде пароля нет, файла может не быть: тогда ходим без него.
CREDENTIALS_FILE = pathlib.Path.home() / ".config" / "arcana" / "test-auth.env"


def _gate() -> tuple[str, str] | None:
    user = os.environ.get("E2E_BASIC_USER")
    if user:
        return user, os.environ.get("E2E_BASIC_PASSWORD", "")
    if not REMOTE or not CREDENTIALS_FILE.exists():
        return None
    values: dict[str, str] = {}
    for line in CREDENTIALS_FILE.read_text().splitlines():
        name, _, value = line.partition("=")
        values[name.strip()] = value.strip().strip("'\"")
    if values.get("TEST_BASIC_USER"):
        return values["TEST_BASIC_USER"], values.get("TEST_BASIC_PASSWORD", "")
    return None


GATE = _gate()


def pytest_configure(config):
    import urllib.request
    try:
        # health открыт без пароля намеренно: снаружи должно быть видно, что контур жив
        urllib.request.urlopen(f"{BASE}/api/health", timeout=5)
    except OSError as exc:
        raise pytest.UsageError(f"стенд не отвечает на {BASE}: {exc}. Поднимите compose/scripts/run.sh")


# Счётчик Метрики в прогонах не должен срабатывать: иначе один цикл добавляет к статистике сайта
# восемь десятков «посетителей» с адреса машины, и отчёты перестают показывать живых людей.
# Глушим подменой адресов, а не перехватом запросов: перехват включает обработку всей сети в
# Playwright и под нагрузкой полного прогона регистрация не успевала за таймаут.
COUNTERS = ("MAP mc.yandex.ru 0.0.0.0, MAP mc.yandex.com 0.0.0.0, MAP mc.webvisor.org 0.0.0.0, "
            # VK ID: the stand talks to its stand-in; the tests answer id.vk.ru/authorize themselves
            "MAP id.vk.ru 0.0.0.0, MAP login.vk.ru 0.0.0.0, MAP oauth.vk.ru 0.0.0.0, MAP api.vk.ru 0.0.0.0, "
            "MAP stacks.vk-portal.net 0.0.0.0, MAP mytopf.com 0.0.0.0, "
            # Google: the tests replace accounts.google.com/gsi/client themselves (test_google_sign_in.py)
            "MAP accounts.google.com 0.0.0.0")


def _credentials() -> dict | None:
    return None if GATE is None else {"username": GATE[0], "password": GATE[1]}


@pytest.fixture(scope="session")
def playwright_engine():
    with sync_playwright() as pw:
        yield pw


@pytest.fixture(scope="session")
def browser(playwright_engine):
    instance = playwright_engine.chromium.launch(args=["--no-sandbox", f"--host-resolver-rules={COUNTERS}"])
    yield instance
    instance.close()


@pytest.fixture
def page(browser) -> Page:
    context = browser.new_context(viewport={"width": 1360, "height": 950}, locale="ru-RU",
                                  http_credentials=_credentials())
    page = context.new_page()
    page.set_default_timeout(15_000)
    yield page
    context.close()


@pytest.fixture
def mail() -> str:
    return f"e2e-{uuid.uuid4().hex[:10]}@example.ru"


# Тестовый контур живёт на боевой машине отдельным проектом compose: те же прогоны гоняются
# против него, и тогда логи и служебные команды берутся по ssh, а не у локального docker.
REMOTE_HOST = os.environ.get("E2E_SSH_HOST", "root@45.80.130.166")
REMOTE_API = os.environ.get("E2E_REMOTE_API", "arcana-test-api-1")


def _api_command(args: list[str]) -> subprocess.CompletedProcess:
    if REMOTE:
        return subprocess.run(["ssh", "-n", REMOTE_HOST, shlex.join(["docker", "exec", REMOTE_API, *args])],
                              capture_output=True, text=True)
    container = os.environ.get("E2E_API_CONTAINER", "arcana-api-1")
    return subprocess.run(["docker", "exec", container, *args], capture_output=True, text=True)


@pytest.fixture
def print_site() -> str:
    """Подпись общего PDF берётся из профиля внутреннего Host печати.

    Это не адрес скачивания: ссылка локального файла отдельно сохраняет origin запроса.
    Сам готовый PDF общий для аккаунта, матрицы и языка на обоих доменах.
    """
    script = """
import json
from urllib.parse import urlsplit
from app.config import settings
host = urlsplit(settings.web_internal_url).netloc
profiles = json.loads(settings.site_profiles)
print(next(p['origin'] for p in profiles
           if host in p.get('hosts', [urlsplit(p['origin']).netloc])))
"""
    result = _api_command(["python", "-c", script])
    assert result.returncode == 0, result.stderr
    return result.stdout.strip()


@pytest.fixture
def api_log():
    """Письма на стенде не уходят по SMTP, а пишутся в лог — оттуда берём ссылку на сброс."""

    # Читаем контейнер по имени, а не через compose: файл стенда требует SITE_LANG и имя
    # проекта, и без них команда возвращала пустоту — тест падал не потому, что письмо не ушло.
    container = os.environ.get("E2E_API_CONTAINER", "arcana-api-1")

    def read(pattern: str) -> str | None:
        host = [REMOTE_HOST] if REMOTE else []
        name = REMOTE_API if REMOTE else container
        cmd = (["ssh", "-n", *host] if REMOTE else []) + ["docker", "logs", "--tail", "3000", name]
        out = subprocess.run(cmd, capture_output=True, text=True)
        text = out.stdout + out.stderr      # uvicorn пишет в stderr
        found = [line for line in text.splitlines() if pattern in line]
        return found[-1] if found else None
    return read


@pytest.fixture
def api_notify():
    """Послать стенду подписанное уведомление — то, что банк не может доставить на 127.0.0.1."""

    def send(payment_id: str, status: str = "CONFIRMED") -> str:
        done = _api_command(["python", "-m", "app.selfnotify", str(payment_id), status])
        assert done.returncode == 0, done.stderr or done.stdout
        return done.stdout.strip()
    return send


@pytest.fixture
def multilingual_checkout(page):
    """Тесты формы применимы к профилю с подключённым провайдером (с Release 2 — и к COM)."""
    response = page.request.get(BASE + "/api/tariffs")
    assert response.ok, response.text()
    if not response.json()["payment_providers"]:
        pytest.skip("У этого профиля нет провайдеров: форма оплаты недоступна")
