import json
import re
import urllib.parse
import urllib.request

import pytest
from bs4 import BeautifulSoup, NavigableString

from conftest import BASE

# the stand serves the English profile on its second host; prod has a domain per language
EN_BASE = BASE.replace("localhost", "127.0.0.1")
HOSTS = {"ru": BASE, "en": EN_BASE}

# «Знания» in the app repeat the site's encyclopedia (project/destiny-matrix/AGENTS.md): every heading and
# every sentence of a site page's article must be in /api/content, which the app renders. Site-only parts are
# cut out first: the calculator promo and offers, navigation, crumbs, forms and the drawn chart.
SITE_ONLY = ("script, style, nav, form, .daycalc, .allbox, .promo, .crumbs, .enc-crumbs, .enc-nav, .arc-nb, figure.posmap, .yb-hero, .enc-title, "
             "[data-testid=chakra-atlas], [data-testid=tail-search], label[for=tail-search], .arc-eyebrow, figcaption.arc-cap, .enc-pairs")
# the app draws these itself from the same dictionary: the caption of the Waite card under its heading
APP_DRAWS = "figure.arc-waite figcaption"
# a chapter's place in the reading: the app shows the free one, the price of a paid one is the site's offer
OFFER = ".panel p.small:has(a[href$='/report'])"
# a chakra row on the site is a small table of its three columns; the app's list shows the chakra's hint
CHAKRA_COLUMNS = ".chrow .chc"
# the site shows both position groups on one page; the app asks for each group by itself
GROUPS = {"tochki": "razdely", "razdely": "tochki"}
HUB_CHILDREN = 2
# shorter strings are labels the app words its own way (buttons, counters); captions and hints are longer
MIN_TEXT = 15


def norm(text: str) -> str:
    text = re.sub(r"[\s  ]+", " ", text)
    return text.translate(str.maketrans({"«": '"', "»": '"', "“": '"', "”": '"'})).strip()


def fetch(path: str, lang: str = "ru") -> bytes:
    return urllib.request.urlopen(HOSTS[lang] + path, timeout=120).read()


def api(path: str, lang: str = "ru") -> dict:
    return json.loads(fetch("/api/content?path=" + urllib.parse.quote(path), lang))


def app_text(path: str, lang: str) -> str:
    d = api(path, lang)
    out = [d["title"], d["lead"]]
    for b in d["blocks"]:
        kind = b["type"]
        if kind in ("paragraph", "heading"):
            out.append(b["text"])
        elif kind == "list":
            out += b["items"]
        elif kind == "link":
            out += [b["label"], b.get("caption", "")]
        elif kind == "cards":
            out += [t for c in b["cards"] for t in (c["label"], c.get("caption", ""))]
        elif kind == "table":
            out += b["head"] + [c for row in b["rows"] for c in row]
    return norm(" ¶ ".join(out))


def site_lines(path: str, lang: str) -> list[str]:
    page = BeautifulSoup(fetch(f"/{lang}" + path.split("?")[0], lang).decode(), "html.parser")
    root = page.select_one("main .enc-panes") or page.find("main")
    group = urllib.parse.parse_qs(urllib.parse.urlparse(path).query).get("group", [None])[0]
    cut = ", ".join([SITE_ONLY, APP_DRAWS, OFFER, CHAKRA_COLUMNS]) + (f", #{GROUPS[group]}, h1" if group in GROUPS else "")
    for part in root.select(cut):
        part.decompose()
    heads = [norm(h.get_text(" ", strip=True)) for h in root.find_all(["h1", "h2", "h3"])]
    texts = [norm(s) for s in root.find_all(string=True)
             if isinstance(s, NavigableString) and len(norm(s)) >= MIN_TEXT and s.parent.name not in ("h1", "h2", "h3")]
    return [line for line in dict.fromkeys(heads + texts) if line]


def pages() -> list[str]:
    out: list[str] = []
    for hub in [b["href"] for b in api("/encyclopedia")["blocks"] if b["type"] == "link"]:
        if hub in out:
            continue
        out.append(hub)
        kids = [b["href"] for b in api(hub)["blocks"] if b["type"] == "link" and b["href"].startswith(hub.split("?")[0] + "/")]
        out += [k for k in kids[:HUB_CHILDREN] if k not in out]
    return out


@pytest.mark.parametrize("lang", HOSTS)
@pytest.mark.parametrize("path", pages())
def test_app_shows_what_the_site_page_shows(path: str, lang: str):
    shown = app_text(path, lang)
    assert [line for line in site_lines(path, lang) if line not in shown] == []
