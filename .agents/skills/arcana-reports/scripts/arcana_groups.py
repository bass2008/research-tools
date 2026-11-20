import re
import sys
import urllib.request

GROUPS = [
    ("Кармические хвосты пары", r"^/[a-z]{2}/encyclopedia/compatibility/tails/\d"),
    ("Кармические хвосты", r"^/[a-z]{2}/encyclopedia/karmic-tail/\d"),
    ("Аркан года", r"^/[a-z]{2}/encyclopedia/year/\d"),
    ("Арканы", r"^/[a-z]{2}/encyclopedia/arcanum/\d"),
    ("Совместимость по аркану", r"^/[a-z]{2}/encyclopedia/compatibility/\d"),
    ("Аркан под сердцем", r"^/[a-z]{2}/encyclopedia/position/love_middle/\d"),
    ("Аркан в позиции", r"^/[a-z]{2}/encyclopedia/position/[a-z_0-9]+/\d"),
    ("Позиции схемы", r"^/[a-z]{2}/encyclopedia/position/[a-z_0-9]+$"),
    ("Чакры", r"^/[a-z]{2}/encyclopedia/chakra/"),
    ("Хабы и обзорные статьи", r"^/[a-z]{2}/encyclopedia(/|$)"),
    ("Примеры разборов", r"^/[a-z]{2}/matrix/"),
    ("Главная и сервисы", r"^(/|/[a-z]{2}|/[a-z]{2}/individual|/[a-z]{2}/compatibility)$"),
    ("Служебные", r"^/[a-z]{2}/(terms|privacy|refund|support|contacts)$"),
    ("Прочее", r"."),
]
NAMES = [n for n, _ in GROUPS]
SLUGS = dict(zip(NAMES, ["pair-tails", "karmic-tails", "year", "arcana", "compatibility", "love-middle",
                         "position-arcana", "positions", "chakras", "hubs", "examples", "main", "service", "other"]))
MOVED_HUBS = ("author|business-compatibility|by-birth-date|compatibility-center|decoding|energies|full-reading"
              "|how-to-read|karmic-matrix|meaning|method|programs")
SHORT = re.compile(r"^/[a-z]{2}/encyclopedia/(compatibility/tails/|karmic-tail/|year/|arcanum/|compatibility/|position/|chakra/)?")


def norm(path):
    return path.rstrip("/") or "/"


def canon(path, locale="ru"):
    path = norm(path)
    path = re.sub(r"^/(na-god|year)(?=/|$)", f"/{locale}/encyclopedia/year", path)
    path = re.sub(rf"^/{locale}/year(?=/|$)", f"/{locale}/encyclopedia/year", path)
    path = re.sub(r"^/encyclopedia(?=/|$)", f"/{locale}/encyclopedia", path)
    path = re.sub(rf"^/({locale}/)?({MOVED_HUBS})$", rf"/{locale}/encyclopedia/\2", path)
    return path


def find(name):
    for n, slug in SLUGS.items():
        if name in (n, slug):
            return n
    sys.exit(f"нет группы {name!r}; есть: " + ", ".join(SLUGS.values()))


def group(path):
    return next(n for n, rx in GROUPS if re.search(rx, path))


def short(path):
    return SHORT.sub("", path) or path


def natural(path):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", path)]


def sitemap(host):
    try:
        with urllib.request.urlopen(f"https://{host}/sitemap.xml", timeout=30) as r:
            xml = r.read().decode()
    except OSError as e:
        print(f"карта сайта {host} недоступна: {e}", file=sys.stderr)
        return []
    return sorted({norm(m) for m in re.findall(rf"<loc>https?://{re.escape(host)}([^<]*)</loc>", xml)})
