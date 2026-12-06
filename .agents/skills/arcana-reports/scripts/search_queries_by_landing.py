import argparse
import csv
import html
import io
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

import arcana_groups as ag

API = "https://api-metrika.yandex.net/management/v1/counter"
STAT = "https://api-metrika.yandex.net/stat/v1/data"
ENV = Path.home() / ".config/arcana/metrika.env"
ROOT = Path(__file__).resolve().parents[4]
FIELDS = "ym:s:visitID,ym:s:date,ym:s:startURL,ym:s:lastSearchPhrase,ym:s:lastTrafficSource,ym:s:lastSearchEngineRoot"
SITES = {"ru": ("METRIKA_COUNTER", "arcana-sense.ru"), "en": ("METRIKA_COUNTER_EN", "arcana-sense.com")}
MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа",
          "сентября", "октября", "ноября", "декабря"]
WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]


def env():
    return dict(line.split("=", 1) for line in ENV.read_text().split() if "=" in line)


def call(method, path, token, **params):
    url = f"{API}/{path}"
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, method=method, headers={"Authorization": f"OAuth {token}"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"Metrika {e.code}: {e.read().decode()[:500]}")


def fetch(counter, token, d1, d2):
    req = json.loads(call("POST", f"{counter}/logrequests", token,
                          date1=d1, date2=d2, fields=FIELDS, source="visits"))["log_request"]
    rid = req["request_id"]
    print(f"log request {rid} создан", file=sys.stderr)
    for _ in range(60):
        req = json.loads(call("GET", f"{counter}/logrequest/{rid}", token))["log_request"]
        if req["status"] == "processed":
            break
        if req["status"] not in ("created",):
            sys.exit(f"log request {rid}: {req['status']}")
        time.sleep(10)
    else:
        sys.exit(f"log request {rid} не готов за 10 минут")
    tsv = ""
    for p in req["parts"]:
        text = call("GET", f"{counter}/logrequest/{rid}/part/{p['part_number']}/download", token).decode()
        tsv += text if not tsv else text.split("\n", 1)[1]
    call("POST", f"{counter}/logrequest/{rid}/clean", token)
    return tsv


# Logs API serves finished days only; the report API has today, but never a query together with its page
def fetch_today(counter, token):
    def stat(dimensions):
        url = STAT + "?" + urllib.parse.urlencode(dict(
            ids=counter, date1="today", date2="today", metrics="ym:s:visits", dimensions=dimensions,
            filters="ym:s:lastTrafficSource=='organic'", accuracy="full", limit=10000))
        req = urllib.request.Request(url, headers={"Authorization": f"OAuth {token}"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())["data"]
        except urllib.error.HTTPError as e:
            sys.exit(f"Metrika {e.code}: {e.read().decode()[:500]}")
    pages = stat("ym:s:startURLPath,ym:s:lastSearchEngineRoot")
    phrases = stat("ym:s:lastSearchPhrase")
    return {"date": str(date.today()), "until": time.strftime("%H:%M"),
            "pages": [[r["dimensions"][0]["name"], r["dimensions"][1].get("id") or "?", int(r["metrics"][0])] for r in pages],
            "phrases": [[r["dimensions"][0]["name"], int(r["metrics"][0])] for r in phrases if r["dimensions"][0]["name"]]}


def build(tsv, host, site_pages, locale, only=None, today=None, span=1):
    page_day = defaultdict(Counter)
    query_day = defaultdict(lambda: defaultdict(Counter))
    day_total, day_known, engines = Counter(), Counter(), Counter()
    seen, all_days = set(), set()
    for r in csv.DictReader(io.StringIO(tsv), delimiter="\t"):
        all_days.add(r["ym:s:date"])
        if r["ym:s:lastTrafficSource"] != "organic" or r["ym:s:visitID"] in seen:
            continue
        seen.add(r["ym:s:visitID"])
        d = r["ym:s:date"]
        page = ag.canon(urllib.parse.unquote(urllib.parse.urlsplit(r["ym:s:startURL"]).path), locale)
        if only and ag.group(page) != only:
            continue
        ph = r["ym:s:lastSearchPhrase"].strip() or None
        page_day[page][d] += 1
        query_day[page][ph][d] += 1
        day_total[d] += 1
        day_known[d] += bool(ph)
        engines[r["ym:s:lastSearchEngineRoot"] or "?"] += 1
    t = today and today["date"]
    if today:
        all_days.add(t)
        for path, engine, n in today["pages"]:
            page = ag.canon(urllib.parse.unquote(path), locale)
            if only and ag.group(page) != only:
                continue
            page_day[page][t] += n
            day_total[t] += n
            engines[engine] += n
        day_known[t] = 0 if only else sum(n for _, n in today["phrases"])
    if not day_total:
        sys.exit("нет визитов из поиска за период")

    lo, hi = date.fromisoformat(min(all_days)), date.fromisoformat(max(all_days))
    end = hi - timedelta(days=1) if t else hi
    done = [lo + timedelta(days=i) for i in range((end - lo).days + 1)]
    # columns of `span` days counted back from the last finished day; today, without its queries yet, stays alone
    chunks = [done[max(0, j - span):j] for j in range(len(done), 0, -span)][::-1] + ([[hi]] if t else [])
    spans = {str(c[0]): (c[0], c[-1]) for c in chunks}
    column = {str(x): str(c[0]) for c in chunks for x in c}

    def fold(cnt):
        out = Counter()
        for d, n in cnt.items():
            out[column[d]] += n
        return out

    page_day = {p: fold(c) for p, c in page_day.items()}
    query_day = {p: {ph: fold(c) for ph, c in qs.items()} for p, qs in query_day.items()}
    day_total, day_known = fold(day_total), fold(day_known)
    days = list(spans)
    long = len(days) > 8
    if only:
        site_pages = [p for p in site_pages if ag.group(p) == only]
    peak = max(max(c.values()) for c in page_day.values())
    e = html.escape

    def dlabel(d):
        a, b = spans[d]
        if a == b:
            return f"{a.day:02}.{a.month:02}", WEEKDAYS[a.weekday()]
        left = f"{a.day:02}" if a.month == b.month else f"{a.day:02}.{a.month:02}"
        return f"{left}–{b.day:02}.{b.month:02}", f"{WEEKDAYS[a.weekday()]}–{WEEKDAYS[b.weekday()]}"

    def pcell(page, i):
        return (f'<td class="pg"><div class="pc"><span>{e(page)}</span>'
                f'<a class="ql" href="#n{i}" title="запросы по дням">[{i}]</a></div></td>')

    def cells(cnt):
        res = [f'<td class="num" style="--h:{cnt[d] / peak:.2f}">{cnt[d]}</td>' if cnt[d]
               else '<td class="num z">·</td>' for d in days]
        return "".join(res) + f'<td class="num tot">{sum(cnt.values())}</td>'

    rows, notes = [], []
    pages = sorted(page_day.items(), key=lambda x: (-sum(x[1].values()), x[0]))
    rank = {}
    for i, (page, cnt) in enumerate(pages, 1):
        qs = query_day.get(page, {})
        rank[page] = i
        rows.append(f'<tr><td class="num i">{i}</td>{pcell(page, i)}{cells(cnt)}</tr>')
        cols = []
        for d in days:
            if long and not cnt[d]:
                continue
            dd, wd = dlabel(d)
            q = sorted(((p, c[d]) for p, c in qs.items() if p and c[d]), key=lambda x: (-x[1], x[0]))
            none = qs[None][d] if None in qs else 0
            items = "".join(f'<li>{e(p)}{f" <b>×{n}</b>" if n > 1 else ""}</li>' for p, n in q)
            if none:
                items += f'<li class="none">без запроса{f" ×{none}" if none > 1 else ""}</li>'
            if d == t and cnt[d]:
                items = '<li class="none">запросы — завтра</li>'
            cols.append(f'<div class="day{"" if cnt[d] else " empty"}"><div class="dh">{dd} <span>{wd}</span>'
                        f'<em>{cnt[d] or ""}</em></div>{f"<ul>{items}</ul>" if items else ""}</div>')
        notes.append(f'<li id="n{i}"><div class="np"><a href="#tbl" title="к таблице">↑</a> [{i}] {e(page)} <span>— {sum(cnt.values())} визитов, '
                     f'{sum(1 for p in qs if p)} запросов</span></div>'
                     f'<div class="dw"><div class="days">{"".join(cols)}</div></div></li>')

    visited = defaultdict(list)
    for page, _ in pages:
        visited[ag.group(ag.norm(page))].append(page)
    idle = defaultdict(list)
    seen_norm = {ag.norm(p) for p in page_day}
    for p in site_pages:
        if p not in seen_norm:
            idle[ag.group(p)].append(p)
    grows = []
    for name in ag.NAMES:
        if not visited[name] and not idle[name]:
            continue
        total = Counter()
        for p in visited[name]:
            total.update(page_day[p])
        size = len(visited[name]) + len(idle[name])
        grows.append(
            f'<tr class="g"><td></td><td class="pg">{e(name)} <span class="k">{len(visited[name])} из {size} с визитами</span></td>'
            + "".join(f'<td class="num">{total[d] or "·"}</td>' for d in days)
            + f'<td class="num tot">{sum(total.values())}</td></tr>')
        for p in visited[name]:
            i = rank[p]
            grows.append(f'<tr><td class="num i">{i}</td>{pcell(p, i)}{cells(page_day[p])}</tr>')
        if idle[name]:
            chips = "".join(f"<span>{e(ag.short(p))}</span>" for p in sorted(idle[name], key=ag.natural))
            grows.append(f'<tr class="idle"><td></td><td colspan="{len(days) + 2}">'
                         f'<div class="ih">Без визитов за период — {len(idle[name])}:</div>'
                         f'<div class="chips">{chips}</div></td></tr>')

    week, known = sum(day_total.values()), sum(day_known.values())
    first, last = spans[days[0]][0], spans[days[-1]][1]
    per = "день" if span == 1 else f"{span} {'дня' if span < 5 else 'дней'}"
    period = f"{first.day} {MONTHS[first.month - 1]} — {last.day} {MONTHS[last.month - 1]} {last.year}"
    until = today["until"] if today else ""
    head = "".join(f"<th class=num>{dlabel(d)[0]}<br><span>{dlabel(d)[1]}{', до ' + until if d == t else ''}</span></th>"
                   for d in days)

    def foot_row(label, vals, total, cls=""):
        return (f'<tr class="{cls}"><td></td><td class="pg">{label}</td>{"".join(f"<td class=num>{v}</td>" for v in vals)}'
                f'<td class="num tot">{total}</td></tr>')

    foot = (foot_row("Всего визитов", [day_total[d] for d in days], week)
            + foot_row("с известным запросом", ["—" if only and d == t else day_known[d] for d in days], known, "mute")
            + foot_row("страниц входа", [sum(1 for c in page_day.values() if c[d]) for d in days],
                       len(page_day), "mute"))
    eng = ", ".join(f"{k} {v}" for k, v in engines.most_common())
    now = ""
    if today and not only:
        items = "".join(f'<li>{e(p)}{f" <b>×{n}</b>" if n > 1 else ""}</li>'
                        for p, n in sorted(today["phrases"], key=lambda x: (-x[1], x[0])))
        now = (f'<h2>Сегодня до {today["until"]}: запросы по всему сайту</h2>'
               f'<p class="meta">За незавершённый день Метрика не отдаёт запрос вместе со страницей; по страницам они появятся завтра.</p>'
               f'<ul class="now">{items}</ul>')

    return f"""<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Запросы по страницам входа{f" — {only}" if only else ""}</title>
<style>
:root{{--bg:#fff;--fg:#1a1a1a;--mute:#6b6b6b;--line:#e3e3e3;--acc:#2b5fd9;--heat:43,95,217;--sub:#f6f7f9}}
@media (prefers-color-scheme:dark){{:root:not([data-theme="light"]){{--bg:#161616;--fg:#e8e8e8;--mute:#9a9a9a;--line:#2e2e2e;--acc:#7fa6ff;--heat:127,166,255;--sub:#1d1e21}}}}
:root[data-theme="dark"]{{--bg:#161616;--fg:#e8e8e8;--mute:#9a9a9a;--line:#2e2e2e;--acc:#7fa6ff;--heat:127,166,255;--sub:#1d1e21}}
body{{background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,sans-serif;margin:0 auto;padding:24px 16px;max-width:1500px}}
h1{{font-size:22px;margin:0 0 4px}} h2{{font-size:18px;margin:36px 0 8px}} .meta{{color:var(--mute);margin:0 0 12px}}
a{{color:var(--acc);text-decoration:none}}
.tw{{overflow-x:auto;margin-top:12px}} table{{border-collapse:collapse;width:100%;font-size:14px}}
th,td{{padding:5px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}}
th{{color:var(--mute);font-weight:500}} th span{{font-size:12px}}
.num{{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;min-width:34px}}
td.num[style]{{background:rgba(var(--heat),calc(var(--h) * .55))}}
.z{{color:var(--line)}} .tot{{font-weight:600;border-left:1px solid var(--line)}} .i{{color:var(--mute)}}
.pg{{overflow-wrap:anywhere;min-width:270px;position:sticky;left:0;background:var(--bg);z-index:1}}
tr.g .pg{{background:var(--sub)}} .np a{{margin-right:4px}}
.pc{{display:flex;justify-content:space-between;gap:10px}} .ql{{white-space:nowrap}}
@media (max-width:600px){{.pg{{min-width:160px}}}}
tr.mute td{{color:var(--mute)}} tfoot td{{font-weight:600;border-top:2px solid var(--line)}} tfoot tr.mute td{{font-weight:400}}
.notes{{list-style:none;padding:0;margin:0}} .notes>li{{padding:14px 0;border-top:1px solid var(--line)}}
.np{{font-weight:600;overflow-wrap:anywhere;margin-bottom:8px}} .np span{{color:var(--mute);font-weight:400}}
.dw{{overflow-x:auto}} .days{{display:grid;grid-template-columns:{"repeat(auto-fill,minmax(170px,1fr))" if long else f"repeat({len(days)},minmax(150px,1fr))"};gap:6px;font-size:13px;line-height:1.35}}
.day{{background:var(--sub);border-radius:6px;padding:6px 8px}} .day.empty{{opacity:.45}}
.dh{{display:flex;gap:6px;align-items:baseline;color:var(--mute);margin-bottom:4px}}
.dh em{{margin-left:auto;font-style:normal;font-weight:600;color:var(--fg)}}
.day ul{{margin:0;padding:0;list-style:none}} .day li{{margin:0 0 4px}} .day b{{color:var(--acc);font-weight:600}}
.day li.none{{color:var(--mute)}}
.now{{columns:280px;margin:0;padding:0;list-style:none;font-size:13px}} .now li{{margin:0 0 4px;break-inside:avoid}} .now b{{color:var(--acc);font-weight:600}}
:target{{background:color-mix(in srgb,var(--acc) 8%,transparent)}}
.view{{display:flex;gap:6px;margin:4px 0 0}} .view button{{font:inherit;font-size:14px;padding:5px 12px;border:1px solid var(--line);border-radius:6px;background:none;color:var(--fg);cursor:pointer}}
.view button[aria-pressed="true"]{{background:var(--acc);border-color:var(--acc);color:var(--bg)}}
tr.g td{{font-weight:600;background:var(--sub);border-top:2px solid var(--line)}} tr.g .k{{color:var(--mute);font-weight:400;font-size:12px;margin-left:6px}}
tr.idle td{{font-size:13px;color:var(--mute)}} .ih{{margin-bottom:4px}}
.chips{{display:flex;flex-wrap:wrap;gap:4px}} .chips span{{border:1px solid var(--line);border-radius:4px;padding:0 6px;color:var(--fg)}}
[hidden]{{display:none!important}}
</style></head><body>
<h1>Поисковые запросы по страницам входа{f" — {e(only)}" if only else ""}</h1>
<p class="meta">{host} · органический поиск · {period} · {week} визитов ({eng}), запрос известен у {known}.
{"Клетка — визиты за день. Запросы каждой страницы по дням" if span == 1 else f"Клетка — визиты за {per}. Запросы каждой страницы по тем же колонкам"} — в сносках под таблицей{f" (только {'дни' if span == 1 else 'колонки'} с визитами)" if long else ""}.
{f"Сегодня ({dlabel(t)[0]}) — неполный день, до {until}: визиты по страницам есть, запросы по страницам появятся завтра. " if t else ""}Старые адреса страниц (до переездов 30.10 и 10.11) склеены с новыми.
«По группам» показывает и страницы карты сайта, на которые за период никто не пришёл.</p>
<div class="view"><button data-v="count" aria-pressed="true">По количеству</button><button data-v="groups" aria-pressed="false">По группам</button></div>
<div class="tw" id="tbl"><table>
<thead><tr><th>#</th><th class="pg">Страница входа <span>· [n] — запросы</span></th>{head}<th class=num>Итого</th></tr></thead>
<tbody data-v="count">{"".join(rows)}</tbody>
<tbody data-v="groups" hidden>{"".join(grows)}</tbody>
<tfoot>{foot}</tfoot>
</table></div>
{now}
<h2>Запросы по {'дням' if span == 1 else f'колонкам, по {per}'}</h2>
<ol class="notes">{"".join(notes)}</ol>
<script>
const bs=document.querySelectorAll(".view button");
bs.forEach(b=>b.addEventListener("click",()=>{{
  bs.forEach(x=>x.setAttribute("aria-pressed",x===b));
  document.querySelectorAll("tbody[data-v]").forEach(t=>t.hidden=t.dataset.v!==b.dataset.v);
}}));
</script>
</body></html>""", week, known, len(page_day)


def main():
    yesterday = date.today() - timedelta(days=1)
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7, help="сколько завершённых дней до вчера включительно")
    ap.add_argument("--date1")
    ap.add_argument("--date2", default=str(yesterday))
    ap.add_argument("--group", help="только одна группа: имя или slug из arcana_groups.SLUGS")
    ap.add_argument("--site", choices=SITES, default="ru")
    ap.add_argument("--tsv", help="готовая выгрузка Logs API вместо запроса к Метрике")
    ap.add_argument("--out")
    ap.add_argument("--no-today", action="store_true", help="без сегодняшнего неполного дня")
    ap.add_argument("--span", type=int, default=1, help="дней в колонке: 3 — месяц помещается по ширине")
    a = ap.parse_args()
    a.date1 = a.date1 or str(date.fromisoformat(a.date2) - timedelta(days=a.days - 1))
    only = ag.find(a.group) if a.group else None

    key, host = SITES[a.site]
    today = None
    if a.tsv:
        tsv = Path(a.tsv).read_text(encoding="utf-8")
        saved = Path(a.tsv).with_suffix(".today.json")
        if saved.exists() and not a.no_today:
            today = json.loads(saved.read_text(encoding="utf-8"))
    else:
        cfg = env()
        tsv = fetch(cfg[key], cfg["METRIKA_TOKEN"], a.date1, a.date2)
        if a.date2 == str(yesterday) and not a.no_today:
            today = fetch_today(cfg[key], cfg["METRIKA_TOKEN"])
    last = today["date"] if today else a.date2
    out = Path(a.out) if a.out else ROOT / "reports/metrika" / f"search-queries-{a.site}{'-' + ag.SLUGS[only] if only else ''}-{a.date1}_{last}{f'-by{a.span}' if a.span > 1 else ''}.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    if not a.tsv:
        out.with_suffix(".tsv").write_text(tsv, encoding="utf-8")
        if today:
            out.with_suffix(".today.json").write_text(json.dumps(today, ensure_ascii=False), encoding="utf-8")
    doc, week, known, pages = build(tsv, host, ag.sitemap(host), a.site, only, today, max(1, a.span))
    out.write_text(doc, encoding="utf-8")
    print(f"{out}\nвизитов {week}, с запросом {known}, страниц входа {pages}")


if __name__ == "__main__":
    main()
