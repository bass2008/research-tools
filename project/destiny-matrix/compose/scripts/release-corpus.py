import argparse
import html
import re
import urllib.request

ap = argparse.ArgumentParser()
ap.add_argument("new", help="the new page, e.g. /ru/encyclopedia/day")
ap.add_argument("others", nargs="+", help="pages of the same type to compare with")
ap.add_argument("--base", default="http://127.0.0.1:3399")
ap.add_argument("--host", default="arcana-sense.ru")
args = ap.parse_args()


def text(path):
    page = urllib.request.urlopen(urllib.request.Request(args.base + path, headers={"Host": args.host}), timeout=60).read().decode()
    m = re.search(r"<main[^>]*>(.*)</main>", page, re.S)
    body = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", m.group(1) if m else page, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", body))).strip()


def shingles(t, n=6):
    w = re.findall(r"\w+", t.lower())
    return {tuple(w[i:i + n]) for i in range(len(w) - n + 1)}


new = text(args.new)
print(f"{args.new}: слов {len(new.split())}")
mine, worst = shingles(new), 0.0
for path in args.others:
    other = shingles(text(path))
    share = len(mine & other) / max(1, min(len(mine), len(other)))
    worst = max(worst, share)
    print(f"  против {path}: {share:.1%}")
print(f"максимум {worst:.1%} (порог 40%)")
raise SystemExit(1 if worst > 0.4 else 0)
