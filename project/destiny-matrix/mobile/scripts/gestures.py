#!/usr/bin/env python3
# Gesture and smoothness checks on a running emulator or phone: docs/mobile-tech.md, «Как проверять».
import argparse
import re
import subprocess
import sys
import time

APP = "com.arcanasense.app"
TABS = ["today", "matrix", "pair", "library", "individual"]


def sh(command: str) -> str:
    return subprocess.run(["adb", "shell", command], capture_output=True, text=True).stdout


def dump() -> str:
    sh("uiautomator dump /sdcard/ui.xml")
    return sh("cat /sdcard/ui.xml")


def bounds(xml: str, rid: str):
    m = re.search(r'resource-id="' + re.escape(rid) + r'"[^>]*bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"', xml)
    return tuple(map(int, m.groups())) if m else None


def tab(xml: str) -> str:
    m = re.search(r'resource-id="tab-([a-z]+)"[^>]*selected="true"', xml)
    return m.group(1) if m else "?"


def tab_point(xml: str, name: str):
    b = bounds(xml, f"tab-{name}")
    return ((b[0] + b[2]) // 2, (b[1] + b[3]) // 2) if b else None


def open_tab(name: str, wait: float = 1.5):
    x, y = tab_point(dump(), name)
    sh(f"input tap {x} {y}")
    time.sleep(wait)


def to_top():
    for _ in range(6):
        sh(f"input swipe {W // 2} {H * 3 // 10} {W // 2} {H * 8 // 10} 90")
    time.sleep(1.2)


def header_x(xml: str):
    b = bounds(xml, "top-home")
    return b[0] if b else None


def texts(xml: str):
    out = {}
    for m in re.finditer(r'<node [^>]*text="([^"]{4,})"[^>]*bounds="\[(\d+),(\d+)\]', xml):
        y = int(m.group(3))
        if H * 0.14 < y < H * 0.88:
            out.setdefault(m.group(1), y)
    return out


def scrolled(before: str, after: str):
    a, b = texts(before), texts(after)
    common = [t for t in b if t in a]
    return max((a[t] - b[t] for t in common), key=abs) if common else None


def gesture(points, x0: int, y0: int, release=True):
    parts = [f"input motionevent DOWN {x0} {y0}"] + [f"input motionevent MOVE {x0 + dx} {y0 + dy}" for dx, dy in points]
    if release:
        dx, dy = points[-1]
        parts.append(f"input motionevent UP {x0 + dx} {y0 + dy}")
    return "; ".join(parts)


def scroll_down(x0=None, y0=None):
    x0, y0 = x0 or W // 2, y0 or H * 62 // 100
    return gesture([(3, -10), (6, -40), (10, -150), (12, -300)], x0, y0)


def drift():
    failures = 0
    for name in ["matrix", "library", "individual"]:
        for dp in (6, 10, 14):
            for up in (False, True):
                open_tab(name)
                if up:
                    sh(f"input swipe {W // 2} {H * 7 // 10} {W // 2} {H * 4 // 10} 250; input swipe {W // 2} {H * 7 // 10} {W // 2} {H * 4 // 10} 250")
                    time.sleep(0.8)
                base = header_x(dump())
                d, s = int(dp * DP), (1 if up else -1)
                y0 = H * 42 // 100 if up else H * 75 // 100
                path = [(d // 3, s), (2 * d // 3, 2 * s), (d, 4 * s), (d + 2, 30 * s), (d + 4, 90 * s), (d + 6, 200 * s)]
                sh(gesture(path, W // 2, y0, release=False))
                mid = header_x(dump())
                sh(f"input motionevent MOVE {W // 2 + d + 8} {y0 + s * 500}; input motionevent UP {W // 2 + d + 8} {y0 + s * 500}")
                time.sleep(1.2)
                bad = mid != base
                failures += bad
                print(f"{name:10} смещение {dp:2}dp {'вверх' if up else 'вниз '}: шапка {base} → {mid}{'  <-- вкладка поехала' if bad else ''}", flush=True)
    return failures


def burst():
    three = "; ".join([scroll_down()] * 3)
    cases = [("рывок у края «Сегодня»", "today", gesture([(40, 2), (120, 4), (280, 6)], W // 5, H // 2)),
             ("брошенный свайп с «Матрицы»", "matrix", gesture([(-40, 2), (-120, 4), (-250, 6)], W * 85 // 100, H // 2))]
    failures = 0
    for label, home, first in cases:
        open_tab(home)
        sh(first)
        time.sleep(1.5)
        landed = tab(dump())
        for _ in range(2):
            open_tab(landed)
            to_top()
            start = dump()
            open_tab(home)
            sh(first + "; " + three)
            time.sleep(1.5)
            after = dump()
            moved = scrolled(start, after) if tab(after) == landed else "?"
            bad = moved == 0
            failures += bad
            print(f"{label}, сразу три прокрутки: вкладка {tab(after)}, страница проехала "
                  f"{'больше экрана' if moved is None else moved}{'  <-- прокрутка съедена' if bad else ''}", flush=True)
    return failures


# on the page title: a swipe over a horizontal row turns the row, not the tab
def swipes():
    failures = 0
    for name in ["matrix", "library"]:
        for drop in (0, 40):
            for direction in (-1, 1):
                open_tab(name)
                before = tab(dump())
                x0 = W * 88 // 100 if direction < 0 else W * 12 // 100
                sh(gesture([(direction * 20, 2), (direction * 60, drop // 4), (direction * 150, drop // 2),
                            (direction * 300, drop * 3 // 4), (direction * W * 55 // 100, drop)], x0, H * 22 // 100))
                time.sleep(1.3)
                after = tab(dump())
                bad = after == before
                failures += bad
                print(f"свайп {'влево ' if direction < 0 else 'вправо'} с уводом {drop:2}px: {before} → {after}{'  <-- не перелистнулось' if bad else ''}", flush=True)
    return failures


def frames() -> str:
    t = sh(f"dumpsys gfxinfo {APP}")
    g = lambda p: (re.search(p, t) or [None, "?"])[1]
    return f"кадров с опозданием {g(r'Janky frames: (\d+)')}/{g(r'Total frames rendered: (\d+)')}, p90 {g(r'90th percentile: (\d+ms)')}, p99 {g(r'99th percentile: (\d+ms)')}"


def cold():
    sh(f"am force-stop {APP}; monkey -p {APP} -c android.intent.category.LAUNCHER 1")
    time.sleep(10)
    open_tab("today", 2)
    for name in TABS[1:]:
        sh(f"dumpsys gfxinfo {APP} reset")
        sh(f"input swipe {W * 85 // 100} {H // 2} {W * 15 // 100} {H // 2} 180")
        time.sleep(2)
        print(f"первый свайп на {name}: {frames()}", flush=True)
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="source ~/Android/env.sh; one device or emulator attached")
    parser.add_argument("check", choices=["drift", "burst", "swipes", "cold"], help=(
        "drift: a scroll whose finger drifts sideways as it lands, the tab must not move; "
        "burst: three scrolls right after an edge pull or a dropped swipe, the page must scroll; "
        "swipes: tab swipes with a vertical drift, the tab must turn; "
        "cold: frame times of the first swipe to each tab after a cold start"))
    check = parser.parse_args().check
    size = re.search(r"(\d+)x(\d+)", sh("wm size").splitlines()[-1])
    W, H = int(size.group(1)), int(size.group(2))
    DP = int(re.search(r"(\d+)", sh("wm density").splitlines()[-1]).group(1)) / 160
    sys.exit(1 if globals()[check]() else 0)
