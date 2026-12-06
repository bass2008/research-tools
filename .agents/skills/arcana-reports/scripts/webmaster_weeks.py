import argparse
import html
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

import arcana_groups as ag

ROOT = Path(__file__).resolve().parents[4]
API = "https://api.webmaster.yandex.net/v4"
TOKEN = Path.home() / ".config/arcana/webmaster.token"
HOST = "arcana-sense.ru"
STORE = ROOT / "reports/webmaster/days"
WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]
TOP_QUERIES = 30


def api(path, body=None):
    req = urllib.request.Request(
        API + path, data=json.dumps(body).encode() if body is not None else None,
        method="POST" if body is not None else "GET",
        headers={"Authorization": f"OAuth {TOKEN.read_text().strip()}",
                 "Content-Type": "application/json; charset=UTF-8"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        sys.exit(f"Вебмастер {e.code} на {path}: {e.read()[:300]!r}")


def host_base():
    uid = api("/user/")["user_id"]
    hid = next(h["host_id"] for h in api(f"/user/{uid}/hosts")["hosts"] if HOST in h["ascii_host_url"])
    return f"/user/{uid}/hosts/{hid}"


def fetch():
    base = host_base()
    days = defaultdict(lambda: {"urls": {}, "queries": {}})
    for kind, key in (("URL", "urls"), ("QUERY", "queries")):
        offset, count = 0, 1
        while offset < count:
            d = api(f"{base}/query-analytics/list", {"offset": offset, "limit": 500, "device_type_indicator": "ALL",
                                                       "text_indicator": kind})
            count = d["count"]
            offset += 500
            print(f"{kind}: {min(offset, count)} из {count}", file=sys.stderr)
            for r in d["text_indicator_to_statistics"]:
                text = r["text_indicator"]["value"]
                other = (r.get("popular_complementary_indicator") or {}).get("value")
                per = defaultdict(dict)
                for st in r["statistics"]:
                    per[st["date"]][st["field"]] = st["value"]
                for day, v in per.items():
                    if v.get("IMPRESSIONS"):
                        row = [v["IMPRESSIONS"], v.get("CLICKS", 0), v.get("POSITION", 0)]
                        days[day][key][text] = row + ([other] if kind == "QUERY" else [])
    STORE.mkdir(parents=True, exist_ok=True)
    for day, data in days.items():
        (STORE / f"{day}.json").write_text(json.dumps(data, ensure_ascii=False))
    return sorted(days)


def load():
    return {p.stem: json.loads(p.read_text()) for p in sorted(STORE.glob("*.json"))}


class Acc:
    def __init__(self):
        self.imp = defaultdict(float)
        self.pw = defaultdict(float)

    def add(self, week, imp, pos):
        self.imp[week] += imp
        self.pw[week] += imp * pos

    def total(self):
        return sum(self.imp.values())

    def pos(self, week=None):
        imp = self.imp[week] if week else self.total()
        pw = self.pw[week] if week else sum(self.pw.values())
        return pw / imp if imp else None


def build(days, n_weeks):
    monday = lambda d: d - timedelta(days=d.weekday())
    weeks = sorted({monday(date.fromisoformat(d)) for d in days})[-n_weeks:]
    have = defaultdict(list)
    for d in days:
        w = monday(date.fromisoformat(d))
        if w in weeks:
            have[w].append(date.fromisoformat(d))
    pages, queries, site = defaultdict(Acc), defaultdict(lambda: defaultdict(Acc)), Acc()
    for d, data in days.items():
        w = monday(date.fromisoformat(d))
        if w not in weeks:
            continue
        for url, (imp, _, pos) in data["urls"].items():
            p = ag.canon(urllib.parse.unquote(url))
            pages[p].add(w, imp, pos)
            site.add(w, imp, pos)
        for q, (imp, _, pos, url) in data["queries"].items():
            queries[ag.canon(urllib.parse.unquote(url or "?"))][q].add(w, imp, pos)

    e = html.escape
    peak = max(a.imp[w] for a in pages.values() for w in weeks)
    fmt_pos = lambda v: f"{v:.1f}".replace(".", ",") if v else "—"

    def head(w):
        got = sorted(have[w])
        end = w + timedelta(days=6)
        left = f"{w.day:02}" if w.month == end.month else f"{w.day:02}.{w.month:02}"
        note = "пн–вс" if len(got) == 7 else f"есть {got[0].day:02}.{got[0].month:02}–{got[-1].day:02}.{got[-1].month:02}, {len(got)} из 7 дн."
        return f'<th class="num{" part" if len(got) < 7 else ""}">{left}–{end.day:02}.{end.month:02}<br><span>{note}</span></th>'

    def cells(a):
        res = "".join(f'<td class="num" style="--h:{a.imp[w] / peak:.2f}">{int(a.imp[w])}</td>' if a.imp[w]
                      else '<td class="num z">·</td>' for w in weeks)
        return res + f'<td class="num tot">{fmt_pos(a.pos())}</td>'

    def pcell(p, i):
        return (f'<td class="pg"><div class="pc"><span>{e(p)}</span>'
                f'<a class="ql" href="#n{i}" title="запросы по неделям">[{i}]</a></div></td>')

    order = sorted(pages, key=lambda p: (-pages[p].total(), p))
    rank = {p: i for i, p in enumerate(order, 1)}
    rows = [f'<tr><td class="num i">{rank[p]}</td>{pcell(p, rank[p])}{cells(pages[p])}</tr>' for p in order]

    notes = []
    for p in order:
        qs = sorted(queries.get(p, {}).items(), key=lambda x: (-x[1].total(), x[0]))
        body = "".join(f'<tr><td class="q">{e(q)}</td>{cells(a)}</tr>' for q, a in qs[:TOP_QUERIES])
        rest = qs[TOP_QUERIES:]
        if rest:
            body += (f'<tr class="mute"><td class="q">ещё {len(rest)} запросов</td>'
                     + "".join(f'<td class="num">{int(sum(a.imp[w] for _, a in rest)) or "·"}</td>' for w in weeks)
                     + '<td class="num tot"></td></tr>')
        notes.append(f'<li id="n{rank[p]}"><div class="np"><a href="#tbl">↑</a> [{rank[p]}] {e(p)} '
                     f'<span>— {int(pages[p].total())} показов, позиция {fmt_pos(pages[p].pos())}, {len(qs)} запросов</span></div>'
                     + (f'<div class="tw"><table class="qt"><thead><tr><th>Запрос</th>{"".join(head(w) for w in weeks)}'
                        f'<th class="num">Поз.</th></tr></thead><tbody>{body}</tbody></table></div>' if qs else "")
                     + "</li>")

    visited = defaultdict(list)
    for p in order:
        visited[ag.group(p)].append(p)
    seen = set(pages)
    idle = defaultdict(list)
    for p in ag.sitemap(HOST):
        if p not in seen:
            idle[ag.group(p)].append(p)
    grows = []
    for name in ag.NAMES:
        if not visited[name] and not idle[name]:
            continue
        g = Acc()
        for p in visited[name]:
            for w in weeks:
                g.imp[w] += pages[p].imp[w]
                g.pw[w] += pages[p].pw[w]
        size = len(visited[name]) + len(idle[name])
        grows.append(f'<tr class="g"><td></td><td class="pg">{e(name)} <span class="k">{len(visited[name])} из {size} с показами</span></td>'
                     + "".join(f'<td class="num">{int(g.imp[w]) or "·"}</td>' for w in weeks)
                     + f'<td class="num tot">{fmt_pos(g.pos())}</td></tr>')
        grows += [f'<tr><td class="num i">{rank[p]}</td>{pcell(p, rank[p])}{cells(pages[p])}</tr>' for p in visited[name]]
        if idle[name]:
            chips = "".join(f"<span>{e(ag.short(p))}</span>" for p in sorted(idle[name], key=ag.natural))
            grows.append(f'<tr class="idle"><td></td><td colspan="{len(weeks) + 2}"><div class="ih">Без показов за период — '
                         f'{len(idle[name])}:</div><div class="chips">{chips}</div></td></tr>')

    foot = (f'<tr><td></td><td class="pg">Всего показов</td>'
            + "".join(f'<td class="num">{int(site.imp[w])}</td>' for w in weeks)
            + f'<td class="num tot">{fmt_pos(site.pos())}</td></tr>'
            + '<tr class="mute"><td></td><td class="pg">средняя позиция за неделю</td>'
            + "".join(f'<td class="num">{fmt_pos(site.pos(w))}</td>' for w in weeks) + '<td class="num tot"></td></tr>'
            + '<tr class="mute"><td></td><td class="pg">страниц с показами</td>'
            + "".join(f'<td class="num">{sum(1 for a in pages.values() if a.imp[w])}</td>' for w in weeks)
            + f'<td class="num tot">{len(pages)}</td></tr>')
    first, last = min(min(v) for v in have.values()), max(max(v) for v in have.values())
    full = sum(1 for w in weeks if len(have[w]) == 7)
    short = "" if len(weeks) == n_weeks and full == n_weeks else (
        f" Недель с данными: {len(weeks)}, полных — {full}. Вебмастер отдаёт разбивку по страницам только за последние 14 дней "
        f"с отставанием около 5 дней; каждый запуск сохраняет дни в <code>reports/webmaster/days/</code>, и колонки "
        f"дорастут до {n_weeks} полных недель.")
    style = (ROOT / ".agents/skills/arcana-reports/scripts/webmaster_weeks.css").read_text()
    return f"""<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Показы и позиция по неделям — Вебмастер</title><style>{style}</style></head><body>
<h1>Показы и средняя позиция по неделям</h1>
<p class="meta">{HOST} · Яндекс Вебмастер · {first.day:02}.{first.month:02}–{last.day:02}.{last.month:02}.{last.year} ·
{int(site.total())} показов. Колонки — недели с понедельника, в клетке показы за неделю; последняя колонка — средняя позиция
за весь период, взвешенная по показам. Это среднее по всем показам (регионы, устройства), а не место в одной выдаче.
Старые адреса склеены с новыми. Запросы в сносках отнесены к странице, которую Вебмастер называет главной для запроса.{short}</p>
<div class="view"><button data-v="count" aria-pressed="true">По показам</button><button data-v="groups" aria-pressed="false">По группам</button></div>
<div class="tw" id="tbl"><table>
<thead><tr><th>#</th><th class="pg">Страница <span>· [n] — запросы</span></th>{"".join(head(w) for w in weeks)}<th class="num">Ср. позиция</th></tr></thead>
<tbody data-v="count">{"".join(rows)}</tbody>
<tbody data-v="groups" hidden>{"".join(grows)}</tbody>
<tfoot>{foot}</tfoot>
</table></div>
<h2>Запросы по неделям <span class="k">(до {TOP_QUERIES} на страницу)</span></h2>
<ol class="notes">{"".join(notes)}</ol>
<script>
const bs=document.querySelectorAll(".view button");
bs.forEach(b=>b.addEventListener("click",()=>{{
  bs.forEach(x=>x.setAttribute("aria-pressed",x===b));
  document.querySelectorAll("tbody[data-v]").forEach(t=>t.hidden=t.dataset.v!==b.dataset.v);
}}));
</script></body></html>""", site, len(pages), weeks, have


def main():
    ap = argparse.ArgumentParser(description="Показы и средняя позиция страниц по неделям из Яндекс Вебмастера")
    ap.add_argument("--weeks", type=int, default=4)
    ap.add_argument("--cache", action="store_true", help="не ходить в Вебмастер, собрать из сохранённых дней")
    ap.add_argument("--out")
    a = ap.parse_args()
    if not a.cache:
        got = fetch()
        print(f"сохранено дней: {len(got)} ({got[0]} — {got[-1]})", file=sys.stderr)
    days = load()
    if not days:
        sys.exit(f"нет сохранённых дней в {STORE}")
    page, site, n, weeks, have = build(days, a.weeks)
    last = max(days)
    out = Path(a.out) if a.out else ROOT / "reports/webmaster" / f"weeks-{last}.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page)
    for w in weeks:
        print(f"{w}: {len(have[w])} дн., показов {int(site.imp[w])}, позиция {site.pos(w):.1f}")
    print(f"страниц {n}, показов {int(site.total())} → {out}")


if __name__ == "__main__":
    main()
