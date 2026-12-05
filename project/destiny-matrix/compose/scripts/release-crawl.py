import argparse, json, re, sys, collections, html
from concurrent.futures import ThreadPoolExecutor
import urllib.request, urllib.error
from protego import Protego
BASE = "http://127.0.0.1:3399"
HOSTS = {"arcana-sense.ru": "https://arcana-sense.ru", "arcana-sense.com": "https://arcana-sense.com"}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
OPENER = urllib.request.build_opener(NoRedirect)

def get(path, host, headers=None, method="GET"):
    req = urllib.request.Request(BASE + path, method=method, headers={"Host": host, "User-Agent": "release-check", **(headers or {})})
    try:
        with OPENER.open(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode("utf-8", "replace")

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--new", action="append", default=[], help="a new page of this release that must have internal links")
ARGS = ap.parse_args()
report = {"hosts": {}}
problems = collections.defaultdict(list)
all_pages = {}
for host, origin in HOSTS.items():
    _, _, sm = get("/sitemap.xml", host)
    urls = re.findall(r"<loc>([^<]+)</loc>", sm)
    _, _, robots_txt = get("/robots.txt", host)
    rp = Protego.parse(robots_txt)
    def check(u):
        path = u.replace(origin, "") or "/"
        st, hd, body = get(path, host)
        h1 = len(re.findall(r"<h1[\s>]", body))
        canon = re.search(r'<link rel="canonical" href="([^"]+)"', body)
        crumbs = "BreadcrumbList" in body
        return u, path, st, h1, canon.group(1) if canon else None, crumbs, body
    with ThreadPoolExecutor(8) as ex:
        rows = list(ex.map(check, urls))
    for u, path, st, h1, canon, crumbs, body in rows:
        all_pages[(host, path)] = body
        if st != 200: problems["status"].append((host, path, st))
        if h1 != 1: problems["h1"].append((host, path, h1))
        if (canon or '').rstrip('/') != u.rstrip('/'): problems["canonical"].append((host, path, canon))
        # no crumbs on the home page, nor on the compatibility calculator (docs/decisions.md, Decision 44)
        no_crumbs = path in ("/", "/en/", "/ru/", "/en", "/ru") or path.rstrip("/").endswith("/compatibility")
        if not no_crumbs and not crumbs: problems["crumbs"].append((host, path))
        if not rp.can_fetch(u, "*"): problems["robots_blocks_sitemap"].append((host, path))
    closed = [f"{origin}/ru/report?birth=1990-01-01", f"{origin}/report?birth=1990-01-01", f"{origin}/ru/matrix/individual/1", f"{origin}/ru/today", f"{origin}/en/today"]
    for c in closed:
        if rp.can_fetch(c, "*"): problems["robots_results_open"].append((host, c))
    for u in urls:
        if u.rstrip("/").endswith("/today"): problems["today_in_sitemap"].append((host, u))
    report["hosts"][host] = {"urls": len(urls)}

# conditional requests on a prerendered page with ETag
host = "arcana-sense.ru"; et = None; tested = None; caches = {}
for path in ("/ru/encyclopedia/arcanum/7", "/ru/encyclopedia/position/center", "/ru/"):
    st, hd, _ = get(path, host)
    et = hd.get("ETag") or hd.get("etag")
    caches[path] = (st, hd.get("Cache-Control") or hd.get("cache-control") or "")
    if et: tested = path; break
cond = {}
# the corpus renders once per site and language (app/[site]/[lang]): a page without an ETag is a regression
if not et: problems["no_etag"].append(caches)
if et:
    cond["own"] = get(tested, host, {"If-None-Match": et})[0]
    cond["stale"] = get(tested, host, {"If-None-Match": '"stale"'})[0]
    cond["both"] = get(tested, host, {"If-None-Match": et, "If-Modified-Since": "Tue, 01 Sep 2026 00:00:00 GMT"})[0]
cond["missing"] = get("/ru/encyclopedia/arcanum/99", host, {"If-None-Match": "*"})[0]
report["conditional"] = {"path": tested, "etag": bool(et), **cond}
if et and (cond["own"] != 304 or cond["stale"] != 200 or cond["both"] != 304): problems["conditional"].append(cond)
if cond["missing"] != 404: problems["conditional_404"].append(cond["missing"])

# prerendered pages carry distinct fingerprints
pre = {}
for path in ("/ru/encyclopedia/arcanum/7", "/ru/encyclopedia/arcanum/8", "/ru/encyclopedia/position/center", "/ru/encyclopedia/chakra/anahata"):
    st, hd, _ = get(path, host)
    pre[path] = (hd.get("x-nextjs-prerender"), hd.get("ETag") or hd.get("etag"))
report["prerender"] = pre
etags = [v[1] for v in pre.values() if v[0] == "1"]
if any(e is None for e in etags) or len(set(etags)) != len(etags): problems["prerender_etag"].append(pre)

# addresses outside registries
for path in ("/ru/encyclopedia/arcanum/99", "/ru/encyclopedia/nonexistent-hub", "/ru/encyclopedia/year/99", "/ru/encyclopedia/position/nope", "/ru/child-matrix", "/ru/nonexistent-root"):
    st = get(path, host)[0]
    if st != 404: problems["outside_404"].append((path, st))
# moved addresses: one 301 to the final address
for path, target in (("/ru/full-reading", "/ru/encyclopedia/full-reading"), ("/ru/year/7", "/ru/encyclopedia/year/7"), ("/full-reading", "/ru/encyclopedia/full-reading"), ("/energii", "/ru/encyclopedia/energies")):
    st, hd, _ = get(path, host)
    loc = (hd.get("location") or hd.get("Location") or "").replace("https://arcana-sense.ru", "")
    if st != 301 or loc != target: problems["redirect"].append((path, st, loc))
# new pages reachable by internal links (not only from the sitemap)
new_pages = ARGS.new
linked = collections.Counter()
for (h, p), body in all_pages.items():
    for n in new_pages:
        if f'href="{n}"' in body and p != n: linked[n] += 1
for n in new_pages:
    if not linked[n]: problems["unlinked_new_page"].append(n)
report["new_page_inlinks"] = dict(linked)
report["problems"] = {k: v[:20] for k, v in problems.items()}
report["problem_counts"] = {k: len(v) for k, v in problems.items()}
json.dump(report, open(ARGS.out, "w"), ensure_ascii=False, indent=1)
print(json.dumps({"hosts": report["hosts"], "problem_counts": report["problem_counts"], "conditional": report["conditional"], "new_page_inlinks": report["new_page_inlinks"]}, ensure_ascii=False, indent=1))
