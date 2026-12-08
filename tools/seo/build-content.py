#!/usr/bin/env python3
"""Сборка статей в источники данных сайта.

Авторы сдают по файлу на статью в `tools/seo/content/<lang>/<категория>/<ключ>.json`; сайт читает
по файлу на категорию в `web/content/<lang>/<категория>.json`. Этот скрипт переносит первое во
второе и проверяет то, что иначе выяснится молча: страница просто не появится, а причину
придётся искать глазами.

    python tools/seo/build-content.py                 # русский: проверить и собрать
    python tools/seo/build-content.py --lang en       # английский
    python tools/seo/build-content.py --check         # только проверить

Две категории не заводят новых страниц, а обогащают существующие (`arcana`, `positions`): их
статьи вливаются в готовый корпус пополю — приходят `meaning`, `seo`, `article_sections` и `faq`, всё остальное
(`short`, `keywords`, `plus`, `minus`, `in_positions`, `points`) остаётся на месте.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "project/destiny-matrix"))
from content.text_policy import blocked_match  # noqa: E402
SRC_ROOT = ROOT / "tools/seo/content"
DST_ROOT = ROOT / "project/destiny-matrix/web/content"
METHOD = ROOT / "project/destiny-matrix/spec/method.json"
DEFAULT_LANG = "ru"

BRAND = len(" — Arcana Sense")
TITLE_LIMIT = 70

# Минимумы повторяют загрузчик сайта (web/lib/content.ts): что не проходит здесь, не попадёт на
# страницу и там — только там об этом узнают после сборки.
ARTICLE = ("karmic-tails", "compatibility-karmic-tails", "year-arcana", "category-hubs", "hubs", "compatibility-arcana")
ENRICH = {"arcana": ("arcana.json", "n"), "positions": ("positions.json", "key"),
          "chakras": ("chakras.json", "key")}
CHAKRA_ARTICLE = ("title", "short", "seo", "intro", "sections", "faq")
KEY_FIELD = {"year-arcana": "n", "compatibility-arcana": "n"}
PAIR_ROLE_FIELDS = ("point", "caption", "essence", "strength", "risk", "action")
PAIR_SINGLE_FIELDS = ("title", "caption", "meaning", "text", "strength", "risk", "action")
# «Год пары» per year arcanum and «Как каждый приходит в союз» per personal tail: a file each, one corpus
PAIR_FLAT = {"pair-years": ("n", ("caption", "essence", "partner", "both", "risk", "action")),
             "pair-common-years": ("n", ("caption", "essence", "strength", "risk", "action")),
             "pair-own-tails": ("key", ("caption", "essence", "strength", "risk", "action", "both")),
             "pair-energies": ("n", ("caption", "essence", "repeat", "strength", "risk", "action"))}
# Personal position texts rewritten by position: they replace
# `in_positions` of arcana.json; the «Аркан «…» · A ·» marker the site strips stays as it was.
POSITION_MARK = re.compile(r"^(Аркан «[^»]+»|Arcanum “[^”]+”) · [^·]+ ·\s*")


# Article texts that send the reader to a section the site no longer has (Decision 40: combinations).
STALE_REFS = re.compile(
    r"во вкладке под статьёй|собраны под статьёй|страниц\w* сочетани|каталог\w* сочетаний|"
    r"в разбор\w* [А-ЯЁ][а-яё]+ и [А-ЯЁ]|tab below the article|collected below the article|combination pages?\b|"
    r"combinations catalogue|in the readings? (?:The )?[A-Z][a-z]+ and ")
REPEAT_STOP = {"тот", "того", "кого", "этот", "этого", "year", "the", "one", "with", "this", "that", "when", "who",
               "whose", "which", "their", "they", "them", "your", "yours", "второй", "второму", "второго", "other",
               "своё", "свой", "своей", "своего", "обоих", "both"}


def stale_refs(value: object, where: str, problems: list[str]) -> None:
    if isinstance(value, str):
        found = STALE_REFS.search(value)
        if found:
            fail(problems, where, f"отсылка к удалённому разделу: «{found.group(0)}»")
    elif isinstance(value, list):
        for item in value:
            stale_refs(item, where, problems)
    elif isinstance(value, dict):
        for item in value.values():
            stale_refs(item, where, problems)


def shingles(text: str, n: int = 4) -> set[str]:
    words = re.findall(r"[a-zа-яё’'-]+", text.lower())
    return {" ".join(words[i:i + n]) for i in range(len(words) - n + 1)
            if sum(1 for w in words[i:i + n] if len(w) >= 4 and w not in REPEAT_STOP) >= 2}


# Same example twice where one reading shows both: inside one block, and in «both» of two years.
def repeat_notes(src: Path) -> list[str]:
    notes = []
    for corpus in ("pair-energies", "pair-years", "pair-common-years", "pair-own-tails"):
        for path in sorted((src / corpus).glob("*.json")):
            item = json.loads(path.read_text())
            fields = {k: v for k, v in item.items() if isinstance(v, str) and k != "caption" and len(v) > 40}
            names = sorted(fields)
            for i, a in enumerate(names):
                for b in names[i + 1:]:
                    common = shingles(fields[a]) & shingles(fields[b])
                    if common:
                        notes.append(f"{corpus}/{path.name}: {a} и {b} — «{sorted(common)[0]}»")
    years = {p.name: json.loads(p.read_text()).get("both", "") for p in sorted((src / "pair-years").glob("*.json"))}
    names = sorted(years)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            common = shingles(years[a]) & shingles(years[b])
            if common:
                notes.append(f"pair-years: both {a} и {b} — «{sorted(common)[0]}»")
    return notes


# Generic «you» in a descriptive sentence of an English position text shown under a partner in the couple's
# reading (BRINGS in web/lib/pair/extras.ts): that text speaks of the person, not to the reader.
def you_notes(arcana: Path) -> list[str]:
    extras = (ROOT / "project/destiny-matrix/web/lib/pair/extras.ts").read_text()
    brings = set(re.findall(r'\w+: "(\w+)"', extras.split("export const BRINGS", 1)[1].split("};", 1)[0]))
    notes = []
    for item in json.loads(arcana.read_text())["items"]:
        for position, text in item.get("in_positions", {}).items():
            if position not in brings:
                continue
            body = POSITION_MARK.sub("", text)
            sentences = re.split(r"(?<=[.!?])\s+", body.strip())
            for i, sentence in enumerate(sentences):
                bare = re.sub(r"“[^”]*”|\"[^\"]*\"", "", sentence)
                action = i == len(sentences) - 1 and len(sentences) >= 4
                if not action and re.search(r"\b(you|your|yourself)\b", bare, re.I):
                    notes.append(f"{position}:{item['n']} — {sentence[:90]}")
    return notes


def hub_path(key: str) -> str:
    return f"/encyclopedia/{key}"


def fail(problems: list[str], where: str, text: str) -> None:
    problems.append(f"{where}: {text}")


# A long h2 crowds the contents and the app's reader: `toc` gives the section its short name there
# (references/content-format.md, «Короткое имя главы»). Missing it is a recommendation, not an error.
TOC_ADVISED_FROM = 32
long_without_toc: list[str] = []


def check_toc(section: dict, where: str, path: str, problems: list[str]) -> None:
    h2 = str(section["h2"]).strip()
    if "toc" not in section:
        if len(h2) > TOC_ADVISED_FROM:
            long_without_toc.append(f"{where}: {h2}")
        return
    toc = section["toc"]
    if not isinstance(toc, str) or not toc.strip():
        fail(problems, where, f"{path}.toc должен быть непустой строкой")
        return
    check_marks(toc, where, f"{path}.toc", problems, rich=False)
    if len(toc.strip()) >= len(h2):
        fail(problems, where, f"{path}.toc «{toc}» не короче самого h2")


def hygiene(value: object, where: str, path: str, warnings: list[str], lang: str) -> None:
    if isinstance(value, str):
        found = blocked_match(value, "content", lang)
        if found:
            warnings.append(f"{where}: {path} — «{found.matched}» ({found.category})")
    elif isinstance(value, list):
        for i, item in enumerate(value):
            hygiene(item, where, f"{path}[{i}]", warnings, lang)
    elif isinstance(value, dict):
        for key, item in value.items():
            hygiene(item, where, f"{path}.{key}" if path else key, warnings, lang)


# Searchers type the number as a digit plus «аркан» (95–98% of impressions, measured 21.11 and 06.12.2026);
# a spelled-out number or a missing «аркан» in title/H1 loses the query.
def check_arcanum_number(n: object, titles: dict[str, object], where: str, problems: list[str]) -> None:
    n = str(n or "").strip()
    if not n.isdigit() or not 1 <= int(n) <= 22:
        return
    for field, text in titles.items():
        if not str(text or "").startswith(f"{n} аркан "):
            fail(problems, where, f"{field} должен начинаться с «{n} аркан»: {text!r}")


def check_seo(seo: object, where: str, problems: list[str]) -> None:
    if not isinstance(seo, dict):
        return fail(problems, where, "нет объекта seo")
    title = str(seo.get("title") or "")
    description = str(seo.get("description") or "")
    if len(title) < 10:
        fail(problems, where, "seo.title короче 10 знаков")
    if len(title) > TITLE_LIMIT:
        fail(problems, where, f"seo.title {len(title)} знаков — предел {TITLE_LIMIT} (B1)")
    elif len(title) + BRAND > TITLE_LIMIT:
        # не ошибка: шаблон снимет бренд, но автору полезно знать, что так вышло
        print(f"  ~ {where}: seo.title {len(title)} — в выдаче будет без « — Arcana Sense»")
    if len(description) < 60:
        fail(problems, where, f"seo.description {len(description)} знаков, нужно от 60")



# Описание длиннее 165 знаков выдача обрезает сама, посреди фразы. Подрезаем по границе мысли:
# у девяти хвостов доходило до 267 знаков.
DESC_LIMIT = 165


def trim_description(item: dict, where: str) -> None:
    seo = item.get("seo")
    if not isinstance(seo, dict):
        return
    text = " ".join(str(seo.get("description") or "").split())
    if len(text) <= DESC_LIMIT:
        return
    head = text[: DESC_LIMIT + 1]
    cut = None
    for sep in (". ", "! ", "? "):
        # The site drops an article whose description is under 60 characters.
        if head.rfind(sep) + 1 >= 60:
            cut = head[: head.rfind(sep) + 1].strip()
            break
    if cut is None:
        for sep in (", ", "; ", " — "):
            idx = head.rfind(sep)
            if idx > DESC_LIMIT * 0.5:
                cut = head[:idx].rstrip(" ,;:—-") + "."
                break
    if cut is None:
        cut = head.rsplit(" ", 1)[0].rstrip(" ,;:—-") + "."
    seo["description"] = cut
    print(f"  ~ {where}: описание подрезано с {len(text)} до {len(cut)} знаков")

BLOCKS = ("h3", "ul", "ol", "table", "slot", "chakra_reading")
SLOTS = ("calc", "pair")
# chakra -> triples of the paid-report corpus (chakra-personal.json); filled in main()
CHAKRA_READINGS: dict[str, set[str]] = {}


LINK = re.compile(r"\[([^\]]+)\]\(([^)]*)\)")


def check_marks(text: str, where: str, path: str, problems: list[str], rich: bool) -> None:
    if not rich:
        if "*" in text:
            fail(problems, where, f"{path}: здесь выводится голый текст, звёздочки останутся на странице")
        if LINK.search(text):
            fail(problems, where, f"{path}: здесь выводится голый текст, ссылка останется разметкой")
        return
    # The site renders only `**bold**` and internal `[text](/path)`; any other asterisk is printed as is.
    if "*" in re.sub(r"\*\*[^*]+\*\*", "", LINK.sub(r"\1", text)):
        fail(problems, where, f"{path}: непарные ** или одиночная * — на странице останутся звёздочки")


def strings_ok(value: object, allow_empty: bool) -> bool:
    return (isinstance(value, list) and bool(value)
            and all(isinstance(x, str) and (allow_empty or x.strip()) for x in value))


def check_chakra_reading(value: object, where: str, at: str, problems: list[str]) -> None:
    chakra = value.get("chakra") if isinstance(value, dict) else None
    triple = value.get("triple") if isinstance(value, dict) else None
    if (not isinstance(chakra, str) or not isinstance(triple, str) or set(value) - {"chakra", "triple", "note"}
            or triple not in CHAKRA_READINGS.get(chakra, ())):
        fail(problems, where, f"{at}: chakra_reading — chakra и triple из корпуса чакр или раздела-тройки, плюс необязательный note")
        return
    note = value.get("note")
    if note is None:
        return
    if not isinstance(note, str) or not note.strip():
        fail(problems, where, f"{at}: chakra_reading.note — непустая строка")
    else:
        check_marks(note, where, f"{at}.note", problems, rich=True)


def check_reading_anchors(item: dict, where: str, problems: list[str]) -> None:
    paragraphs = [*(item.get("intro") or []), *(p for s in item.get("sections") or [] if isinstance(s, dict)
                                                for p in s.get("paragraphs") or [])]
    triples = [p["chakra_reading"].get("triple") for p in paragraphs
               if isinstance(p, dict) and isinstance(p.get("chakra_reading"), dict)]
    for triple in sorted({t for t in triples if triples.count(t) > 1}, key=str):
        fail(problems, where, f"chakra_reading {triple}: тройка повторяется — у блоков совпадут якоря")


def check_paragraphs(paragraphs: list, where: str, path: str, problems: list[str]) -> None:
    for i, p in enumerate(paragraphs):
        at = f"{path}[{i}]"
        if isinstance(p, str):
            if len(p.strip()) <= 20:
                fail(problems, where, f"{at}: абзац короче 21 знака — сайт упадёт на загрузке")
            check_marks(p, where, at, problems, rich=True)
            continue
        if not isinstance(p, dict) or len(p) != 1 or next(iter(p)) not in BLOCKS:
            fail(problems, where, f"{at}: блок — ровно один ключ из {', '.join(BLOCKS)}")
            continue
        kind, value = next(iter(p.items()))
        if kind == "slot":
            if value not in SLOTS:
                fail(problems, where, f"{at}: slot — одно из {', '.join(SLOTS)}")
        elif kind == "h3":
            if not isinstance(value, str) or not value.strip():
                fail(problems, where, f"{at}: пустой h3")
            else:
                check_marks(value, where, at, problems, rich=False)
        elif kind == "chakra_reading":
            check_chakra_reading(value, where, at, problems)
        elif kind in ("ul", "ol"):
            if not strings_ok(value, allow_empty=False):
                fail(problems, where, f"{at}: {kind} — непустой список непустых строк")
            else:
                for j, text in enumerate(value):
                    check_marks(text, where, f"{at}.{kind}[{j}]", problems, rich=True)
        else:
            head = value.get("head") if isinstance(value, dict) else None
            rows = value.get("rows") if isinstance(value, dict) else None
            if (not strings_ok(head, allow_empty=True) or not isinstance(rows, list) or not rows
                    or any(not strings_ok(row, allow_empty=True) or len(row) != len(head) for row in rows)):
                fail(problems, where, f"{at}: table — head и rows из строк одной ширины")
                continue
            for j, cell in enumerate(head):
                check_marks(cell, where, f"{at}.head[{j}]", problems, rich=False)
            for r, row in enumerate(rows):
                for c, cell in enumerate(row):
                    check_marks(cell, where, f"{at}.rows[{r}][{c}]", problems, rich=True)


def check_article(item: dict, where: str, problems: list[str]) -> None:
    if not str(item.get("title") or "").strip():
        fail(problems, where, "нет title")
    if len(str(item.get("short") or "")) < 60:
        fail(problems, where, "short короче 60 знаков — страница будет без первого экрана")
    for field in ("title", "short"):
        check_marks(str(item.get(field) or ""), where, field, problems, rich=False)
    seo = item.get("seo") if isinstance(item.get("seo"), dict) else {}
    for field in ("title", "description"):
        check_marks(str(seo.get(field) or ""), where, f"seo.{field}", problems, rich=False)
    check_body(item, where, problems)
    intro = item.get("intro")
    if intro is not None:
        if not isinstance(intro, list):
            fail(problems, where, "intro должен быть списком абзацев и блоков")
        else:
            check_paragraphs(intro, where, "intro", problems)
    check_reading_anchors(item, where, problems)
    check_seo(item.get("seo"), where, problems)


def check_body(item: dict, where: str, problems: list[str]) -> None:
    sections = item.get("sections")
    if not isinstance(sections, list) or not sections:
        fail(problems, where, "нет sections — статья отбрасывается целиком")
    else:
        for i, s in enumerate(sections):
            if not isinstance(s, dict) or not isinstance(s.get("h2"), str) or not s["h2"].strip() \
                    or not isinstance(s.get("paragraphs"), list) \
                    or not s["paragraphs"]:
                fail(problems, where, f"sections[{i}] без h2 или без paragraphs")
                continue
            check_marks(str(s["h2"]), where, f"sections[{i}].h2", problems, rich=False)
            check_toc(s, where, f"sections[{i}]", problems)
            check_paragraphs(s["paragraphs"], where, f"sections[{i}].paragraphs", problems)
    faq = item.get("faq")
    if faq is not None and not isinstance(faq, list):
        fail(problems, where, "faq должен быть массивом (или отсутствовать: он опционален)")
        faq = []
    for i, qa in enumerate(faq or []):
        if (not isinstance(qa, dict) or not isinstance(qa.get("q"), str)
                or not isinstance(qa.get("a"), str) or len(qa["q"].strip()) < 9
                or len(qa["a"].strip()) < 41):
            fail(problems, where, f"faq[{i}]: вопрос от 9 знаков, ответ от 41 — иначе сайт упадёт на загрузке")
            continue
        check_marks(str(qa["q"]), where, f"faq[{i}].q", problems, rich=False)
        check_marks(str(qa["a"]), where, f"faq[{i}].a", problems, rich=True)


def check_tail(item: dict, where: str, allowed: set[str], problems: list[str]) -> None:
    key = str(item.get("key") or "")
    report = item.get("report")
    if report is not None:
        if not isinstance(report, list) or not report:
            fail(problems, where, "report — непустой список абзацев")
        else:
            check_paragraphs(report, where, "report", problems)
            if any(isinstance(p, dict) and next(iter(p)) not in ("h3", "ul", "ol") for p in report):
                fail(problems, where, "report: только абзацы, h3 и списки")
    if key not in allowed:
        fail(problems, where, f"{key!r} не входит в ordered-реестр метода")
    expected = [int(part) for part in key.split("-")] if re.fullmatch(r"\d+-\d+-\d+", key) else []
    if item.get("arcana") != expected:
        fail(problems, where, f"arcana {item.get('arcana')!r} не совпадает с порядком ключа {expected}")
    if item.get("entity_type") != "karmic_tail":
        fail(problems, where, "entity_type должен быть karmic_tail")
    publication = item.get("publication")
    if not isinstance(publication, dict) or not isinstance(publication.get("index"), bool):
        fail(problems, where, "нет явного publication.index")
    elif publication["index"]:
        query = str(publication.get("primary_query") or "").strip().lower()
        if not query:
            fail(problems, where, "индексируемой странице нужен primary_query")
        elif query not in {str(q).strip().lower() for q in item.get("seo", {}).get("queries", [])}:
            fail(problems, where, "primary_query отсутствует в seo.queries")
    elif item.get("seo", {}).get("queries"):
        fail(problems, where, "noindex-хвост не должен публиковать SEO queries")


def pair_tail_keys() -> set[str]:
    units = json.loads((DST_ROOT / DEFAULT_LANG / "pair-units.json").read_text())["items"]
    return {u["unit"].split(":", 1)[1] for u in units if u["sphere"] == "tasks"}


UNIT_LIMITS = {"title": 32, "caption": 60, "meaning": 125}


def check_pair_tail(item: dict, where: str, allowed: set[str], problems: list[str]) -> None:
    key = str(item.get("key") or "")
    if key not in allowed:
        fail(problems, where, f"{key!r} не входит в хвосты пары движка")
    expected = [int(part) for part in key.split("-")] if re.fullmatch(r"\d+-\d+-\d+", key) else []
    if item.get("arcana") != expected:
        fail(problems, where, f"arcana {item.get('arcana')!r} не совпадает с порядком ключа {expected}")
    if item.get("entity_type") != "pair_karmic_tail":
        fail(problems, where, "entity_type должен быть pair_karmic_tail")
    report = item.get("report")
    if not isinstance(report, list) or not report:
        fail(problems, where, "нет report — короткой версии для разбора пары")
    else:
        check_paragraphs(report, where, "report", problems)
        if any(isinstance(p, dict) and next(iter(p)) not in ("h3", "ul", "ol") for p in report):
            fail(problems, where, "report: только абзацы, h3 и списки")
    unit = item.get("unit")
    captions = unit.get("captions") if isinstance(unit, dict) else None
    if not isinstance(unit, dict) or not isinstance(captions, dict) or set(captions) != {"M", "N", "D"}:
        fail(problems, where, "unit: нужны title, captions M/N/D и meaning")
    else:
        for field, limit in (("title", UNIT_LIMITS["title"]), ("meaning", UNIT_LIMITS["meaning"])):
            value = str(unit.get(field) or "").strip()
            if not value or len(value) > limit:
                fail(problems, where, f"unit.{field}: от 1 до {limit} знаков, сейчас {len(value)}")
        for point, value in captions.items():
            if not str(value).strip() or len(str(value)) > UNIT_LIMITS["caption"]:
                fail(problems, where, f"unit.captions.{point}: от 1 до {UNIT_LIMITS['caption']} знаков")
    publication = item.get("publication")
    if not isinstance(publication, dict) or not isinstance(publication.get("index"), bool):
        fail(problems, where, "нет явного publication.index")
    elif publication["index"]:
        query = str(publication.get("primary_query") or "").strip().lower()
        if not query:
            fail(problems, where, "индексируемой странице нужен primary_query")
        elif query not in {str(q).strip().lower() for q in item.get("seo", {}).get("queries", [])}:
            fail(problems, where, "primary_query отсутствует в seo.queries")


def check_enrichment(item: dict, where: str, base_keys: set, key: str, problems: list[str]) -> None:
    if key not in base_keys:
        fail(problems, where, f"ключа {key!r} нет в корпусе — обогащать нечего")
    meaning = item.get("meaning")
    least = 3 if where.startswith("arcana") else 2
    if not isinstance(meaning, list) or len([p for p in meaning if isinstance(p, str) and len(p) > 20]) < least:
        fail(problems, where, f"meaning: нужно минимум {least} абзаца длиннее 20 знаков")
    if "article_sections" in item:
        sections = item["article_sections"]
        if not isinstance(sections, list) or not sections:
            fail(problems, where, "article_sections должен быть непустым списком")
        elif any(
            not isinstance(section, dict)
            or not isinstance(section.get("h2"), str)
            or len(section["h2"].strip()) < 10
            or not isinstance(section.get("paragraphs"), list)
            or not section["paragraphs"]
            for section in sections
        ):
            fail(problems, where, "article_sections: у каждой главы нужны h2 и абзацы")
        elif where.startswith("arcana") and any(not isinstance(p, str) for section in sections
                                                for p in section["paragraphs"]):
            fail(problems, where, "article_sections: у арканов блоки h3/ul/ol/table не поддерживаются")
        else:
            for i, section in enumerate(sections):
                check_marks(section["h2"], where, f"article_sections[{i}].h2", problems, rich=False)
                check_toc(section, where, f"article_sections[{i}]", problems)
                check_paragraphs(section["paragraphs"], where, f"article_sections[{i}].paragraphs", problems)
    if "faq" in item:
        faq = item["faq"]
        if not isinstance(faq, list) or not faq:
            fail(problems, where, "faq должен быть непустым списком")
        elif any(
            not isinstance(entry, dict)
            or not isinstance(entry.get("q"), str)
            or not isinstance(entry.get("a"), str)
            or len(entry["q"].strip()) < 9
            or len(entry["a"].strip()) < 41
            for entry in faq
        ):
            fail(problems, where, "faq: у каждого пункта нужны содержательные q и a")
    if "h1" in item:
        if not isinstance(item["h1"], str) or len(item["h1"].strip()) < 10:
            fail(problems, where, "h1: строка от 10 знаков")
        else:
            check_marks(item["h1"], where, "h1", problems, rich=False)
    check_seo(item.get("seo"), where, problems)


def check_chakra_article(item: dict, where: str, base_keys: set, key: str, problems: list[str]) -> None:
    if key not in base_keys:
        fail(problems, where, f"чакры {key!r} нет в корпусе — обогащать нечего")
    check_article(item, where, problems)


def known_paths(lang: str) -> set[str]:
    dst = DST_ROOT / lang
    paths = {"/encyclopedia", "/encyclopedia/arcanum", "/encyclopedia/karmic-tail",
             "/encyclopedia/position", "/encyclopedia/chakra", "/encyclopedia/chakra/energy-field", "/encyclopedia/month", "/encyclopedia/day", "/encyclopedia/year",
             "/encyclopedia/compatibility", "/compatibility"}
    paths |= {f"/encyclopedia/compatibility/{x['n']}" for x in base_items(dst, "compatibility-arcana.json")}
    paths |= {f"/encyclopedia/arcanum/{x['n']}" for x in base_items(dst, "arcana.json")}
    paths |= {f"/encyclopedia/year/{x['n']}" for x in base_items(dst, "year-arcana.json")}
    paths |= {f"/encyclopedia/karmic-tail/{x['key']}" for x in base_items(dst, "karmic-tails.json")}
    paths |= {f"/encyclopedia/position/{x['key']}" for x in base_items(dst, "positions.json")}
    paths |= {f"/encyclopedia/position/{x['position']}/{x['arcanum']}" for x in base_items(dst, "position-arcanum.json")}
    paths |= {f"/encyclopedia/chakra/{x['key']}" for x in base_items(dst, "chakras.json")}
    paths |= {hub_path(x['key']) for x in base_items(dst, "hubs.json")}
    return paths


def check_links(value: object, where: str, problems: list[str], paths: set[str]) -> None:
    if isinstance(value, str):
        for text, href in LINK.findall(value):
            if href.split("#")[0] not in paths:
                fail(problems, where, f"ссылка «{text}» ведёт на {href!r} — такой страницы на сайте нет")
    elif isinstance(value, list):
        for item in value:
            check_links(item, where, problems, paths)
    elif isinstance(value, dict):
        for item in value.values():
            check_links(item, where, problems, paths)


def load(path: Path, problems: list[str]) -> dict | None:
    try:
        return json.loads(path.read_text())
    except Exception as exc:
        fail(problems, path.name, f"не разбирается как JSON — {exc}")
        return None


def base_items(dst: Path, name: str) -> list[dict]:
    raw = json.loads((dst / name).read_text())
    return raw.get("items", raw) if isinstance(raw, dict) else raw


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="только проверить, ничего не писать")
    parser.add_argument("--lang", default=DEFAULT_LANG, help="язык корпуса (ru, en)")
    args = parser.parse_args()

    src = SRC_ROOT / args.lang
    dst = DST_ROOT / args.lang
    corpus = json.loads((dst / "chakra-personal.json").read_text())
    CHAKRA_READINGS.update({key: set(chakra["readings"]) for key, chakra in corpus["chakras"].items()})
    CHAKRA_READINGS["energy_field"] = set(corpus.get("energy_field", {}).get("readings", {}))
    # Связные толкования разделов-троек вставляются в статьи тем же блоком, что и чакры.
    for key in ("material_karma", "parent_child_line"):
        corpus_file = dst / f"{key.replace('_', '-')}.json"
        CHAKRA_READINGS[key] = set(json.loads(corpus_file.read_text())["readings"]) if corpus_file.exists() else set()

    problems: list[str] = []
    warnings: list[str] = []
    written: list[str] = []
    method = json.loads(METHOD.read_text())
    allowed_tails = {item["triple"] for item in method["reachable_karmic_tails"]}
    allowed_pair_tails = pair_tail_keys()
    tail_primary: dict[str, str] = {}

    for category in ARTICLE:
        folder = src / category
        files = sorted(folder.glob("*.json")) if folder.exists() else []
        key_field = KEY_FIELD.get(category, "key")
        items, seen = [], {}
        for path in files:
            item = load(path, problems)
            if item is None:
                continue
            where = f"{category}/{path.name}"
            key = item.get(key_field, item.get("key", item.get("n")))
            key = str(key).strip() if key is not None else ""
            if not key:
                fail(problems, where, f"нет ключа ({key_field})")
            elif key in seen:
                # ключ равен адресу страницы: второй файл молча затирал бы первый
                fail(problems, where, f"ключ {key!r} уже занят файлом {seen[key]}")
            else:
                seen[key] = path.name
            if path.stem != key and category != "karmic-tails":
                print(f"  ~ {where}: имя файла не совпадает с ключом {key!r}")
            check_article(item, where, problems)
            if args.lang == "ru" and category in ("year-arcana", "compatibility-arcana"):
                check_arcanum_number(key, {"seo.title": (item.get("seo") or {}).get("title"),
                                           "title": item.get("title")}, where, problems)
            if category == "compatibility-karmic-tails":
                check_pair_tail(item, where, allowed_pair_tails, problems)
            if category in ("karmic-tails", "compatibility-karmic-tails"):
                if category == "karmic-tails":
                    check_tail(item, where, allowed_tails, problems)
                publication = item.get("publication") or {}
                primary = str(publication.get("primary_query") or "").strip().lower()
                if primary:
                    if primary in tail_primary:
                        fail(problems, where,
                             f"primary_query уже занят {tail_primary[primary]}")
                    tail_primary[primary] = where
            hygiene(item, where, "", warnings, args.lang)
            trim_description(item, where)
            items.append(item)
        target = dst / f"{category}.json"
        expected_payload = {"items": items}
        if args.check:
            if not target.exists() or load(target, problems) != expected_payload:
                fail(problems, target.name,
                     "собранный артефакт устарел — выполните tools/seo/build-content.py")
        else:
            target.write_text(json.dumps(expected_payload, ensure_ascii=False, indent=1) + "\n")
        written.append(f"{target.name}: {len(items)}")

        if category == "karmic-tails" and set(seen) != allowed_tails:
            fail(problems, category,
                 f"набор хвостов не равен реестру: нет {sorted(allowed_tails - set(seen))}, "
                 f"лишние {sorted(set(seen) - allowed_tails)}")

    # One-card spheres of a pair: the sphere text and its card block merged into one, a file per energy,
    # keyed «sphere:energy» like the sphere units they replace.
    single: dict[str, dict] = {}
    for path in sorted((src / "pair-single").glob("*.json")):
        item = load(path, problems)
        if item is None:
            continue
        for row in item.get("items", []):
            where = f"pair-single/{path.name}"
            missing = [f for f in PAIR_SINGLE_FIELDS if not row.get(f)]
            if missing or not isinstance(row.get("text"), list):
                fail(problems, where, f"{row.get('sphere')}: нет {missing or 'text'}")
                continue
            hygiene(row, where, row["sphere"], warnings, args.lang)
            single[f"{row['sphere']}:{item['n']}"] = {f: row[f] for f in PAIR_SINGLE_FIELDS}
    if single:
        target = dst / "pair-single.json"
        payload = {"items": dict(sorted(single.items()))}
        if args.check:
            if not target.exists() or load(target, problems) != payload:
                fail(problems, target.name, "собранный артефакт устарел — выполните tools/seo/build-content.py")
        else:
            target.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
        written.append(f"{target.name}: {len(single)}")

    # Pair card blocks: a file per energy
    # become one corpus keyed «sphere.role:energy», read by web/lib/pair/corpus.ts on the server.
    blocks: dict[str, dict] = {}
    for path in sorted((src / "pair-roles").glob("*.json")):
        item = load(path, problems)
        if item is None:
            continue
        for block in item.get("roles", []):
            where = f"pair-roles/{path.name}"
            missing = [f for f in PAIR_ROLE_FIELDS if not str(block.get(f) or "").strip()]
            if missing or not block.get("role"):
                fail(problems, where, f"{block.get('role')}: нет {missing}")
                continue
            hygiene(block, where, block["role"], warnings, args.lang)
            blocks[f"{block['role']}:{item['n']}"] = {f: block[f] for f in PAIR_ROLE_FIELDS}
    if blocks:
        target = dst / "pair-roles.json"
        payload = {"items": dict(sorted(blocks.items()))}
        if args.check:
            if not target.exists() or load(target, problems) != payload:
                fail(problems, target.name, "собранный артефакт устарел — выполните tools/seo/build-content.py")
        else:
            target.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
        written.append(f"{target.name}: {len(blocks)}")

    for folder_name, (key_field, fields) in PAIR_FLAT.items():
        flat: dict[str, dict] = {}
        for path in sorted((src / folder_name).glob("*.json")):
            item = load(path, problems)
            if item is None:
                continue
            where = f"{folder_name}/{path.name}"
            missing = [f for f in fields if not str(item.get(f) or "").strip()]
            if missing or not item.get(key_field):
                fail(problems, where, f"нет {missing or key_field}")
                continue
            hygiene(item, where, str(item[key_field]), warnings, args.lang)
            flat[str(item[key_field])] = {f: item[f] for f in fields}
        if flat:
            target = dst / f"{folder_name}.json"
            payload = {"items": dict(sorted(flat.items()))}
            if args.check:
                if not target.exists() or load(target, problems) != payload:
                    fail(problems, target.name, "собранный артефакт устарел — выполните tools/seo/build-content.py")
            else:
                target.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
            written.append(f"{target.name}: {len(flat)}")

    # Work compatibility goes on in scenes: a file per point, one corpus keyed «family:energy».
    work: dict[str, dict] = {}
    for path in sorted((src / "pair-business").glob("*.json")):
        item = load(path, problems)
        if item is None:
            continue
        for part in item.get("items", []):
            where = f"pair-business/{path.name}"
            missing = [f for f in ("strength", "risk", "action") if not str(part.get(f) or "").strip()]
            if missing or not part.get("n"):
                fail(problems, where, f"{part.get('n')}: нет {missing}")
                continue
            hygiene(part, where, str(part["n"]), warnings, args.lang)
            work[f"{item['family']}:{part['n']}"] = {f: part[f] for f in ("strength", "risk", "action")}
    if work:
        target = dst / "pair-business.json"
        payload = {"items": dict(sorted(work.items()))}
        if args.check:
            if not target.exists() or load(target, problems) != payload:
                fail(problems, target.name, "собранный артефакт устарел — выполните tools/seo/build-content.py")
        else:
            target.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
        written.append(f"{target.name}: {len(work)}")

    # «N аркан в позиции»: a hand-written article replaces the page text generated from the corpus;
    # title, H1 and queries stay with the registry.
    registry = {(x["position"], x["arcanum"]) for x in base_items(dst, "position-arcanum.json")}
    position_articles, paths = [], known_paths(args.lang)
    for path in sorted((src / "position-arcanum").glob("*/*.json")):
        item = load(path, problems)
        if item is None:
            continue
        where = f"position-arcanum/{path.parent.name}/{path.name}"
        key = (item.get("position"), item.get("n"))
        if key != (path.parent.name, int(path.stem) if path.stem.isdigit() else path.stem):
            fail(problems, where, f"position/n {key} не совпадают с путём файла")
        elif key not in registry:
            fail(problems, where, f"{key} нет в реестре position-arcanum.json — страницы нет")
        short = str(item.get("short") or "")
        if len(short) < 60:
            fail(problems, where, "short короче 60 знаков")
        check_marks(short, where, "short", problems, rich=False)
        seo = item.get("seo") if isinstance(item.get("seo"), dict) else {}
        check_marks(str(seo.get("description") or ""), where, "seo.description", problems, rich=False)
        if len(str(seo.get("description") or "")) < 60:
            fail(problems, where, "seo.description короче 60 знаков")
        check_body(item, where, problems)
        check_links(item, where, problems, paths)
        hygiene(item, where, "", warnings, args.lang)
        trim_description(item, where)
        position_articles.append({f: item[f] for f in ("position", "n", "short", "seo", "sections", "faq") if f in item})
    target = dst / "position-arcanum-articles.json"
    payload = {"count": len(position_articles), "items": position_articles}
    if args.check:
        if not target.exists() or load(target, problems) != payload:
            fail(problems, target.name, "собранный артефакт устарел — выполните tools/seo/build-content.py")
    else:
        target.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
    written.append(f"{target.name}: {len(position_articles)}")

    for category, (base_name, key_field) in ENRICH.items():
        folder = src / category
        files = sorted(folder.glob("*.json")) if folder.exists() else []
        if not files:
            written.append(f"{base_name}: без изменений")
            continue
        base = base_items(dst, base_name)
        index = {str(x.get(key_field)): x for x in base}
        touched, seen = 0, {}
        for path in files:
            item = load(path, problems)
            if item is None:
                continue
            where = f"{category}/{path.name}"
            key = str(item.get(key_field, "")).strip()
            if key in seen:
                fail(problems, where, f"ключ {key!r} уже занят файлом {seen[key]}")
                continue
            seen[key] = path.name
            if category == "chakras":
                check_chakra_article(item, where, set(index), key, problems)
            else:
                check_enrichment(item, where, set(index), key, problems)
            if category == "arcana" and "article" in item:
                trim_description(item["article"], where)
                check_article(item["article"], where, problems)
                check_links(item["article"], where, problems, known_paths(args.lang))
                if args.lang == "ru":
                    check_arcanum_number(key, {"article.seo.title": (item["article"].get("seo") or {}).get("title"),
                                               "article.title": item["article"].get("title")}, where, problems)
            hygiene(item, where, "", warnings, args.lang)
            entry = index.get(key)
            if entry is None:
                continue
            if category == "chakras":
                trim_description(item, where)
                entry["article"] = {field: item[field] for field in CHAKRA_ARTICLE if field in item}
                touched += 1
                continue
            entry["meaning"] = item["meaning"]
            if isinstance(item.get("seo"), dict):
                entry["seo"] = {**entry.get("seo", {}), **item["seo"]}
            for field in ("article_sections", "faq", "h1", "article"):
                if field in item:
                    entry[field] = item[field]
            touched += 1
        if category == "arcana":
            for path in sorted((src / "arcana-positions").glob("*.json")):
                item = load(path, problems)
                if item is None:
                    continue
                pos = item.get("position")
                for row in item.get("items", []):
                    entry = index.get(str(row.get("n")))
                    old_text = (entry or {}).get("in_positions", {}).get(pos)
                    if old_text is None or not str(row.get("text") or "").strip():
                        fail(problems, f"arcana-positions/{path.name}", f"нет позиции {pos} у аркана {row.get('n')}")
                        continue
                    mark = POSITION_MARK.match(old_text)
                    entry["in_positions"][pos] = (mark.group(0) if mark else "") + row["text"].strip()
                written.append(f"{base_name}: позиция {pos} — {len(item.get('items', []))}")
        expected_payload = {"count": len(base), "items": base}
        if args.check:
            if not (dst / base_name).exists() or load(dst / base_name, problems) != expected_payload:
                fail(problems, base_name,
                     "собранный артефакт устарел — выполните tools/seo/build-content.py")
        else:
            (dst / base_name).write_text(
                json.dumps(expected_payload, ensure_ascii=False, indent=1) + "\n"
            )
        written.append(f"{base_name}: обогащено {touched} из {len(base)}")

    for path in sorted(src.rglob("*.json")):
        stale_refs(json.loads(path.read_text()), str(path.relative_to(src)), problems)
    notes = repeat_notes(src) + (you_notes(dst / "arcana.json") if args.lang == "en" else [])

    if problems:
        print(f"\nне сходится, {len(problems)} проблем — ничего не записано:" if args.check
              else f"\nне сходится, {len(problems)} проблем:")
        for p in problems:
            print(f"  ✗ {p}")
        return 1

    if long_without_toc:
        print(f"\nдлинные главы без короткого имени toc ({len(long_without_toc)}): в оглавлении и в приложении "
              f"они займут несколько строк, первые:")
        for line in long_without_toc[:10]:
            print(f"  · {line}")

    if warnings:
        print(f"\nслова из text-policy.json ({len(warnings)}): сайт выведет их как есть, проверьте смысл:")
        for line in warnings:
            print(f"  ! {line}")

    if notes:
        print(f"\nповторы и обращение на «you» ({len(notes)}): читатель увидит их как есть, проверьте:")
        for line in notes:
            print(f"  ! {line}")

    print("\nсобрано:" if not args.check else "\nпроверка прошла, к записи готово:")
    for line in written:
        print(f"  {line}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
