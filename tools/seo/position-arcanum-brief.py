#!/usr/bin/env python3
# Briefs for the «N аркан в позиции» articles: what people search, how the number comes out, engine statistics,
# the product's corpus text. Webmaster queries are visitors' searches, so the briefs go to the git-ignored reports/.
from __future__ import annotations

import argparse
import collections
import datetime as dt
import glob
import importlib.util
import json
import re
import sqlite3
import sys
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "project/destiny-matrix"
CONTENT = SITE / "web/content/ru"
OUT = ROOT / "reports/position-briefs"
DB = ROOT / "semcore.db"
DAYS = ROOT / "reports/webmaster/days"
sys.path.insert(0, str(SITE))
sys.path.insert(0, str(ROOT / ".agents/skills/arcana-reports/scripts"))

from engine.matrix import calculate, fold  # noqa: E402
import arcana_groups as ag  # noqa: E402

spec = importlib.util.spec_from_file_location("bpa", ROOT / "tools/seo/build-position-arcanum.py")
bpa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bpa)

FIRST, LAST = dt.date(1900, 1, 1), dt.date(2025, 12, 31)

# What the page is about and how its number is counted (engine/matrix.py).
POSITIONS = {
    "day": ("визитка — аркан дня рождения, точка A", "A = день рождения; дни 23–31 сворачиваются по цифрам (29 → 2 + 9 = 11)", None),
    "center": ("центр карты, точка E", "E = A + B + C + D (визитка, месяц, год рождения и кармическая задача), со свёрткой", None),
    "love_middle": ("под сердцем — партнёрская точка R1 на линии отношений M–R1–R", "R1 = M + R: вход в отношения M плюс точка пересечения денег и отношений R", ("M", "R")),
    "relations": ("отношения — линия M–R1–R; в разборе раздела «Отношения» это точка R, где сходятся отношения и деньги", "R = M + L: вход в отношения M плюс вход денежной линии L", ("M", "L")),
    "money": ("деньги — денежная линия L–R2–R; в разборе раздела «Деньги» это точки R2 (денежное направление) и R", "R2 = L + R: вход денежной линии L плюс пересечение R", ("L", "R")),
    "profession": ("таланты — линия таланта B–P–K; в разборе раздела «Профессия» это средняя точка P", "P = B + K: месяц рождения B плюс внутренняя точка таланта K", ("B", "K")),
    "purpose_personal": ("личное предназначение", "личное = небо + земля; небо = B + D, земля = A + C", ("небо", "земля")),
    "purpose_social": ("социальное предназначение", "социальное = мужская линия рода (F + H) + женская линия рода (G + I)", ("мужская линия", "женская линия")),
    "harmony": ("духовное предназначение", "духовное = личное + социальное предназначение", ("личное", "социальное")),
    "planetary": ("планетарное предназначение", "планетарное = социальное + духовное предназначение", ("социальное", "духовное")),
}


# Points of a line section: symbol, how it is counted. The first one is where the section's reading puts the page.
LINE = {
    "relations": [("R", "R = M + L"), ("M", "M = D + E"), ("R1", "R1 = M + R"), ("K", "K = B + E")],
    "money": [("R2", "R2 = L + R"), ("R", "R = M + L"), ("L", "L = C + E"), ("C", "C = год рождения, свёрнутый по цифрам")],
    "profession": [("P", "P = B + K"), ("B", "B = месяц рождения"), ("K", "K = B + E")],
}
PAIR = {"love_middle": ("R1", "M", "R"), "relations": ("R", "M", "L"), "money": ("R2", "L", "R"), "profession": ("P", "B", "K"),
        "purpose_personal": ("personal", "небо", "земля"), "purpose_social": ("social", "мужская линия", "женская линия"),
        "harmony": ("harmony", "личное", "социальное"), "planetary": ("planetary", "социальное", "духовное")}


def points(m) -> dict[str, int]:
    M, R1, R = m.love
    L, R2, _ = m.money
    B, P, K = m.talent
    return {"A": m.day, "B": B, "C": m.year, "D": m.mission, "E": m.center, "M": M, "R1": R1, "R": R, "L": L, "R2": R2,
            "P": P, "K": K, "небо": m.sky.total, "земля": m.ground.total, "мужская линия": m.social_male.total,
            "женская линия": m.social_female.total, "personal": m.purpose_personal, "social": m.purpose_social,
            "личное": m.purpose_personal, "социальное": m.purpose_social, "harmony": m.harmony, "духовное": m.harmony,
            "planetary": m.planetary}


MAIN = {"day": "A", "center": "E", "love_middle": "R1", "relations": "R", "money": "R2", "profession": "P",
        "purpose_personal": "personal", "purpose_social": "social", "harmony": "harmony", "planetary": "planetary"}


def engine_stats():
    dist = collections.defaultdict(collections.Counter)     # point -> value -> dates
    pairs = collections.defaultdict(collections.Counter)    # (position, value) -> (a, b) -> dates
    anyline = collections.defaultdict(collections.Counter)  # section -> value -> dates with it anywhere on the line
    example: dict[tuple[str, int], tuple] = {}
    total = 0
    d = FIRST
    while d <= LAST:
        m = calculate(d)
        pt = points(m)
        total += 1
        for k, v in pt.items():
            dist[k][v] += 1
        for pos, (main, a, b) in PAIR.items():
            pairs[(pos, pt[main])][(pt[a], pt[b])] += 1
        for sec, line in LINE.items():
            for v in {pt[sym] for sym, _ in line}:
                anyline[sec][v] += 1
            for sym, _ in line:
                if (sec, sym, pt[sym]) not in example and d.year >= 1985:
                    example[(sec, sym, pt[sym])] = (d, m)
        for pos, sym in MAIN.items():
            if (pos, pt[sym]) not in example and d.year >= 1985:
                example[(pos, pt[sym])] = (d, m)
        d += dt.timedelta(days=1)
    return total, dist, pairs, anyline, example


def items(name: str) -> list[dict]:
    data = json.load(open(CONTENT / f"{name}.json", encoding="utf-8"))
    return data["items"] if isinstance(data, dict) and "items" in data else data


def webmaster_queries() -> dict[str, list]:
    by = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0, 0.0]))
    for f in sorted(glob.glob(str(DAYS / "*.json"))):
        for q, (imp, clk, pos, url) in json.load(open(f))["queries"].items():
            page = ag.canon(urllib.parse.unquote(url or "?"))
            a = by[page][q]
            a[0] += imp; a[1] += clk; a[2] += imp * pos
    return {p: sorted(([q, int(a[0]), int(a[1]), a[2] / a[0]] for q, a in qs.items() if a[0]), key=lambda r: -r[1])
            for p, qs in by.items()}


def wordstat(conn, position: str, n: int) -> list[tuple[str, int]]:
    rx = re.compile(bpa.VARIANTS.get(position) or "|".join(next(iter(bpa.WORDING[position].values())).split("|")))
    out = []
    for phrase, freq in conn.execute("select phrase, freq from node where phrase like '%матриц%' and freq > 0"):
        p = phrase.lower()
        nums = bpa.NUMBER.findall(p)
        if len(nums) == 1 and int(nums[0]) == n and rx.search(p) and not bpa.OTHER_INTENT.search(p):
            out.append((phrase, freq))
    return sorted(out, key=lambda r: -r[1])[:15]


def corpus_text(arc: dict, position: str) -> str:
    text = (arc.get("in_positions") or {}).get(position, "")
    return re.sub(r"^Аркан «[^»]+» · [^·]+ ·\s*", "", text)


def brief(position, n, row, arc, stats, wm, ws, siblings) -> str:
    total, dist, pairs, anyline, example = stats
    about, formula, _ = POSITIONS[position]
    main = MAIN[position]
    lines = [f"# Справка: {n} аркан · {arc['title']} · {about}", "",
             "Справка, а не план статьи: факты, из которых строится текст. Числа посчитаны движком продукта — их не менять.", "",
             "## Страница", "",
             f"- адрес: /encyclopedia/position/{position}/{n}",
             f"- главный запрос: {row['primary_query']}",
             f"- заголовок H1 строит шаблон («{n} аркан …»), он не меняется", "",
             "## Что ищут", "",
             "Вебмастер, 18.11–01.12.2026: показы / клики / среднее место — запросы, по которым Яндекс показывал эту страницу:", ""]
    lines += [f"- {q} — {i} / {c} / {p:.1f}" for q, i, c, p in wm[:15]] or ["- показов пока не было"]
    lines += ["", "Вордстат, широкое соответствие, в месяц (широкие фразы включают уточнения, не складывать):", ""]
    lines += [f"- {f} — {p}" for p, f in ws] or ["- формулировок не найдено"]
    lines += ["", "## Как получается число", "", f"- {formula}"]
    if position in LINE:
        lines.append("- точки раздела: " + "; ".join(f"{sym}: {how}" for sym, how in LINE[position]))
    ex = example.get((position, n))
    sym = main
    if not ex and position in LINE:
        for s2, _ in LINE[position]:
            if (position, s2, n) in example:
                ex, sym = example[(position, s2, n)], s2
                break
    if ex:
        d, m = ex
        pt = points(m)
        pair = PAIR.get(position)
        tail = f" ({pair[1]} {pt[pair[1]]}, {pair[2]} {pt[pair[2]]})" if pair and sym == main else ""
        lines.append(f"- пример: родившийся {d:%d.%m.%Y} — {n} в точке {sym}{tail}; проверено движком")
    if position == "day":
        days = [x for x in range(1, 32) if fold(x) == n]
        lines.append(f"- {n} в визитке у тех, кто родился {', '.join(f'{x}-го' for x in days)} числа любого месяца")
    lines += ["", "## Своя статистика (все даты рождения 1900–2025, движок продукта)", ""]
    ranked = [v for v, _ in dist[main].most_common()]
    if n in dist[main]:
        lines.append(f"- в точке {main}: {n} у {dist[main][n] / total:.1%} дат — {ranked.index(n) + 1}-е место из {len(ranked)} возможных чисел")
    else:
        lines.append(f"- в точке {main} {n} не бывает")
    lines.append(f"- чаще всего в {main}: " + ", ".join(f"{x} ({dist[main][x] / total:.1%})" for x in ranked[:3])
                 + "; реже всего: " + ", ".join(f"{x} ({dist[main][x] / total:.2%})" for x in ranked[-3:]))
    never = sorted(set(range(1, 23)) - set(dist[main]))
    lines.append(f"- в {main} не бывает никогда: {', '.join(map(str, never)) if never else 'таких чисел нет'}")
    if position in LINE:
        lines.append(f"- хоть где-то на линии ({', '.join(s for s, _ in LINE[position])}): {n} у {anyline[position][n] / total:.1%} дат")
        lines.append("- по точкам: " + "; ".join(f"{s}: {dist[s][n] / total:.1%}" for s, _ in LINE[position]))
    if position in PAIR and pairs[(position, n)]:
        _, a, b = PAIR[position]
        top = pairs[(position, n)].most_common(4)
        lines.append(f"- из каких пар получается {n} в {main}: " + "; ".join(
            f"{a} {x} + {b} {y} — {c / dist[main][n]:.0%}" for (x, y), c in top))
    lines += ["", f"## Что видит покупатель в разборе (корпус продукта, текст про {n} здесь)", "", corpus_text(arc, position) or "—", "",
              f"## Аркан {n} · {arc['title']} — общее", "", f"- кратко: {arc.get('short', '')}"]
    if arc.get("plus"):
        lines.append("- в плюсе: " + "; ".join(arc["plus"][:6]))
    if arc.get("minus"):
        lines.append("- в минусе: " + "; ".join(arc["minus"][:6]))
    lines += ["", "## Ссылки, которые уместны в статье", "", f"- статья аркана: /encyclopedia/arcanum/{n}",
              f"- обзор этой позиции: /encyclopedia/position/{position}"]
    lines += [f"- {n} в другой позиции: /encyclopedia/position/{s}/{n}" for s in siblings]
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", help="позиция или позиция/номер, например love_middle или love_middle/7")
    args = parser.parse_args()
    registry = items("position-arcanum")
    arcana = {a["n"]: a for a in items("arcana")}
    stats = engine_stats()
    wm = webmaster_queries()
    conn = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    by_n = collections.defaultdict(list)
    for r in registry:
        by_n[r["arcanum"]].append(r["position"])
    written = 0
    for r in registry:
        pos, n = r["position"], r["arcanum"]
        if args.only and args.only not in (pos, f"{pos}/{n}"):
            continue
        page = f"/ru/encyclopedia/position/{pos}/{n}"
        text = brief(pos, n, r, arcana[n], stats, wm.get(page, []), wordstat(conn, pos, n),
                     [s for s in by_n[n] if s != pos])
        target = OUT / pos / f"{n}.md"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
        written += 1
    print(f"справок: {written} → {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
