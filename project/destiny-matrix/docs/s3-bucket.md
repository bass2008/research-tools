# Бакеты: что где лежит

Все бакеты — в Cloudflare R2, на одном аккаунте. Состояние на 06.12.2026.

- Ключи S3 — `~/.config/arcana/r2.env`: `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`.
- Создание бакетов, публичный доступ и правила хранения — API Cloudflare
  (`https://api.cloudflare.com/client/v4/accounts/<CF_ACCOUNT_ID>/r2/buckets/…`), токен — в
  `~/.config/arcana/cloudflare.env`.
- В API прода бакеты задают переменные `S3_REPORTS_BUCKET`, `S3_MAIL_BUCKET`, `S3_UPDATES_BUCKET`
  вместе с `S3_ENDPOINT`, `S3_REGION=auto` и ключами `S3_ACCESS_KEY`/`S3_SECRET_KEY` (`api/app/config.py`).
  На стендах вместо бакетов локальные каталоги, см. [environments.md](environments.md).

| Бакет | Что лежит | Кто пишет | Доступ | Срок хранения | Объём |
|---|---|---|---|---|---|
| `arcana-backups` | `destiny-matrix/api-ГГГГММДД-ЧЧММ.db.gz` — копии боевой базы; `tfstate/matritsa/<стек>/terraform.tfstate` — состояние terraform (`landing`, `selectel`, `server`); `archive/` — выгрузка DNS Cloudflare и снимок машины Яндекса от 19.09; `apk/` — дев-сборка приложения | `compose/scripts/backup.sh` при релизе (через `r2-put.py`), terraform (`infra/terraform/selectel/backend.tf`) | закрыт | копии базы — 10 последних, старше удаляет `compose/scripts/r2-prune.py` в `backup.sh`; остальное бессрочно | 98 МБ |
| `arcana-reports` | PDF разборов, ключи `vN/…/<язык>/….pdf`; индивидуальные разборы и их примеры — `individual/vN/…` и `individual-example/vN/…` | API прода, `api/app/store.py` | закрыт; посетитель получает подписанную ссылку на `REPORT_LINK_TTL_SECONDS` (по умолчанию 3600 с) | 30 дней, правило `delete-after-30-days` (с 06.12.2026) | 773 МБ |
| `arcana-updates` | обновления приложения по воздуху, ключ — хэш файла | `compose/scripts/sync-app-updates.sh` | закрыт; подписанные ссылки из `api/app/app_updates.py` | бессрочно | 45 МБ |
| `arcana-mail` | архив отправленных писем, `ГГГГ/ММ/ДД/….eml` | API прода | закрыт: в письмах действующие ключи входа и сброса пароля | 30 дней, правило `delete-after-30-days` ставит `compose/scripts/r2-mail-retention.py` | < 1 МБ |
| `arcana-files` | файлы для раздачи по ссылке | вручную | **публичный** | бессрочно | 108 МБ |

## Срок хранения PDF

Стёртый PDF печатается заново, когда человек снова его попросит: обычный разбор проверяет файл перед
выдачей и переводит запись в `expired` (`api/app/printing.py`, `available`/`ready`), индивидуальный
допечатывает отсутствующий файл (`api/app/individual_readings.py`, `_print_once`). Цена — повторная
печать, около полуминуты.

Правило ставится через API Cloudflare. `PUT …/lifecycle` заменяет **все** правила бакета, поэтому
текущие сначала читаются, новое добавляется к ним, иначе пропадёт `Default Multipart Abort Rule`:

```bash
set -a; . ~/.config/arcana/cloudflare.env; set +a
python3 - arcana-reports 30 <<'EOF'
import json, os, sys, urllib.request
bucket, days = sys.argv[1], int(sys.argv[2])
url = f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CF_ACCOUNT_ID']}/r2/buckets/{bucket}/lifecycle"
headers = {"Authorization": f"Bearer {os.environ['CF_API_TOKEN']}", "Content-Type": "application/json"}
def call(method, body=None):
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers, method=method)) as r:
        return json.load(r)["result"]
rule_id = f"delete-after-{days}-days"
rules = [r for r in call("GET")["rules"] if not r["id"].startswith("delete-after-")]
rules.append({"id": rule_id, "enabled": True, "conditions": {"prefix": ""},
              "deleteObjectsTransition": {"condition": {"type": "Age", "maxAge": days * 86400}}})
call("PUT", {"rules": rules})
print([r["id"] for r in call("GET")["rules"]])
EOF
```

Для `arcana-mail` то же правило ставит `compose/scripts/r2-mail-retention.py`.

Вне R2 остался `db-backups-hjb4rfs` в хранилище Яндекса. `backup.sh` кладёт туда вторую копию базы,
пока жив аккаунт Яндекса; если копия туда не легла, релиз не останавливается
([compose/README.md](../compose/README.md)).

## Бесплатный объём

На аккаунт, в месяц ([цены R2](https://developers.cloudflare.com/r2/pricing/)):

| Что | Бесплатно | Сверх |
|---|---|---|
| хранение (класс Standard) | 10 ГБ-месяц | $0,015 за ГБ-месяц |
| операции класса A: запись, листинг | 1 млн | $4,50 за млн |
| операции класса B: чтение | 10 млн | $0,36 за млн |
| исходящий трафик | без ограничений | бесплатно |

ГБ-месяц — средний за 30 дней дневной пик объёма. На 06.12.2026 занято около 1,02 ГБ из 10.

## Публичный бакет `arcana-files`

Создан 06.12.2026. Публичный доступ — через управляемый домен r2.dev
(`PUT …/r2/buckets/arcana-files/domains/managed` с `{"enabled": true}`).

Адрес файла: `https://pub-7e866b2543d3440289e59b0f940173c3.r2.dev/<ключ>`.

Всё, что лежит в бакете, доступно любому, у кого есть адрес. Личные данные и ключи сюда не класть.

### Положить файл

```bash
set -a; . ~/.config/arcana/r2.env; set +a
python3 - /путь/к/файлу application/vnd.android.package-archive <<'EOF'
import os, sys, boto3
path, ctype = sys.argv[1], sys.argv[2]
key = os.path.basename(path)
s3 = boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], region_name="auto",
                  aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                  aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"])
s3.upload_file(path, "arcana-files", key, ExtraArgs={
    "ContentType": ctype, "ContentDisposition": f'attachment; filename="{key}"'})
print(f"https://pub-7e866b2543d3440289e59b0f940173c3.r2.dev/{key}")
EOF
```

`upload_file`, а не `r2-put.py`: тот читает файл в память целиком, кладёт только в
`arcana-backups` и не ставит `Content-Type`. Большой файл `upload_file` сам режет на части.

### Короткая ссылка

```bash
curl -sG "https://clck.ru/--" --data-urlencode "url=<адрес файла>"
```

`clck.ru` — сокращатель Яндекса, работает без аккаунта. Переход идёт через проверку
`sba.yandex.ru`, затем на файл. Ссылку нельзя удалить или перенаправить.

### Ограничение r2.dev

Cloudflare ограничивает домен r2.dev по частоте запросов и не советует его для постоянной раздачи.
Для постоянной раздачи на бакет вешается свой домен, например `files.arcana-sense.ru`
(`POST …/r2/buckets/arcana-files/domains/custom`); DNS зоны уже в Cloudflare.

### Что лежит

| Файл | Объём | Короткая ссылка | Положен |
|---|---|---|---|
| `tailscale-android-universal-1.106.4.apk` | 108 МБ | https://clck.ru/3XUThd | 06.12.2026 |
