import argparse
import re
import urllib.error
import time
import urllib.request

from protego import Protego

ap = argparse.ArgumentParser()
ap.add_argument("--ru", action="append", default=[], help="a path on arcana-sense.ru: 200, one h1, self canonical, in the sitemap")
ap.add_argument("--com", action="append", default=[], help="the same on arcana-sense.com")
args = ap.parse_args()


def get(url, headers=None):
    req = urllib.request.Request(url, headers={"User-Agent": "release-check", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, dict(r.headers), r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode("utf-8", "replace")


bad = 0
for origin, pages in (("https://arcana-sense.ru", args.ru), ("https://arcana-sense.com", args.com)):
    urls = re.findall(r"<loc>([^<]+)</loc>", get(origin + "/sitemap.xml")[2])
    rp = Protego.parse(get(origin + "/robots.txt")[2])
    today_listed = any(u.rstrip("/").endswith("/today") for u in urls)
    today_open = any(rp.can_fetch(f"{origin}/{lang}/today", "*") for lang in ("ru", "en"))
    bad += today_listed + today_open
    print(f"{origin}: карта {len(urls)}; /today в карте: {today_listed}; /today открыт роботам: {today_open}")
    for path in pages:
        st, _, body = get(origin + path)
        canon = re.search(r'<link rel="canonical" href="([^"]+)"', body)
        own = bool(canon) and canon.group(1).rstrip("/") == (origin + path).rstrip("/")
        listed = any(u.rstrip("/") == (origin + path).rstrip("/") for u in urls)
        h1 = len(re.findall(r"<h1[\s>]", body))
        bad += (st != 200) + (h1 != 1) + (not own) + (not listed)
        print(f"  {path}: {st}, h1={h1}, canonical на себя={own}, в карте={listed}")
    st, _, body = get(origin + "/")
    bad += (st != 200) + ("calc-submit" not in body) + ("buy-top" not in body)
    print(f"  главная: {st}, калькулятор={'calc-submit' in body}, «Купить»={'buy-top' in body}")

# the corpus renders once per site and language (app/[site]/[lang]): Next tags it and answers a repeat with 304
# right after a deploy the first answer may be a stale copy re-rendered in the background with a new tag: retry
url = "https://arcana-sense.ru/ru/encyclopedia/arcanum/7"
for _ in range(3):
    st, hd, _ = get(url)
    etag = hd.get("ETag") or hd.get("etag")
    own = get(url, {"If-None-Match": etag})[0] if etag else None
    if own == 304:
        break
    time.sleep(3)
stale = get(url, {"If-None-Match": '"stale"'})[0]
bad += (st != 200) + (not etag) + (own != 304) + (stale != 200)
print(f"статья корпуса: {st}, ETag {'есть' if etag else 'нет'}, свой отпечаток {own}, чужой {stale}")
# docs/user-country-ip.md: a public address always has a country, "unknown" here means the server lost the base
for origin in ("https://arcana-sense.ru", "https://arcana-sense.com"):
    headers = {k.lower(): v for k, v in get(origin + "/api/auth/google/config")[1].items()}
    country = headers.get("x-arcana-country") or ""
    bad += not re.fullmatch(r"[A-Z]{2}", country)
    print(f"{origin}: страна по IP {country or 'нет заголовка'}")
missing = get("https://arcana-sense.ru/encyclopedia/arcanum/99", {"If-None-Match": "*"})[0]
bad += missing != 404
print(f"нет страницы: {missing}")
img_cache = {k.lower(): v for k, v in get("https://arcana-sense.ru/img/arcana/gen-01.webp")[1].items()}.get("cache-control", "")
bad += img_cache != "public, max-age=86400"
print(f"картинка аркана: Cache-Control {img_cache}")


def reload_loops() -> int:
    """Open tabs of a guest, left alone, load once (27.11.2026: tabs reloaded every half second for ten minutes)."""
    from playwright.sync_api import Error, sync_playwright
    loops = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--host-resolver-rules=MAP mc.yandex.ru 0.0.0.0, MAP mc.yandex.com 0.0.0.0, "
                                           "MAP mc.webvisor.org 0.0.0.0"])
        for origin, paths in (("https://arcana-sense.ru", ["/", "/ru/pay/single"]),
                              ("https://arcana-sense.com", ["/en/", "/en/pay/single"])):
            context = browser.new_context(locale="ru-RU")
            # prod stays read-only: the page's own writes (pulse, visit) never leave the browser
            context.route("**/api/**", lambda route: route.abort() if route.request.method != "GET" else route.continue_())
            tabs, seen = [], []
            for path in paths:
                tab = context.new_page()
                tab.goto(origin + path, wait_until="networkidle", timeout=60_000)
                documents: list[str] = []
                tab.on("request", lambda r, d=documents, t=tab: d.append(r.url)
                       if r.is_navigation_request() and r.resource_type == "document" and r.frame == t.main_frame else None)
                tabs.append(tab)
                seen.append(documents)
            for _ in range(10):
                for tab in tabs:
                    try:
                        tab.evaluate("window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange'))")
                    except Error:
                        pass
                tabs[0].wait_for_timeout(1_000)
            for path, documents in zip(paths, seen):
                loops += bool(documents)
                print(f"  {origin}{path}: перезагрузок за 10 с без действий — {len(documents)}")
            context.close()
        browser.close()
    return loops


print("вкладки гостя сами не перезагружаются:")
bad += reload_loops()
print(f"\nдефектов: {bad}")
raise SystemExit(1 if bad else 0)
