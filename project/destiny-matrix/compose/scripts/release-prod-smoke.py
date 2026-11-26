import argparse
import re
import urllib.error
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

# pages with the domain profile are rendered per request: no ETag, no-store; 304 applies only once an ETag is back
url = "https://arcana-sense.ru/encyclopedia/arcanum/7"
st, hd, _ = get(url)
etag = hd.get("ETag") or hd.get("etag")
cache = hd.get("Cache-Control") or hd.get("cache-control") or ""
if etag:
    own, stale = get(url, {"If-None-Match": etag})[0], get(url, {"If-None-Match": '"stale"'})[0]
    bad += (own != 304) + (stale != 200)
    print(f"ETag есть: свой отпечаток {own}, чужой {stale}")
else:
    bad += (st != 200) + ("no-store" not in cache)
    print(f"ETag нет: {st}, Cache-Control: {cache}")
# docs/user-country-ip.md: a public address always has a country, "unknown" here means the server lost the base
for origin in ("https://arcana-sense.ru", "https://arcana-sense.com"):
    headers = {k.lower(): v for k, v in get(origin + "/api/auth/google/config")[1].items()}
    country = headers.get("x-arcana-country") or ""
    bad += not re.fullmatch(r"[A-Z]{2}", country)
    print(f"{origin}: страна по IP {country or 'нет заголовка'}")
missing = get("https://arcana-sense.ru/encyclopedia/arcanum/99", {"If-None-Match": "*"})[0]
bad += missing != 404
print(f"нет страницы: {missing}")
print(f"\nдефектов: {bad}")
raise SystemExit(1 if bad else 0)
