#!/usr/bin/env python3
# Response checks on a real phone over Wi-Fi debugging: docs/mobile-tech.md «Как мерить отклик», norms in
# docs/mobile-requirements.md «Отклик и плавность». The phone must run a local build for `renders` and `profile`.
#
#   perf.py [-s SERIAL] measure tabs|cabinet|screens|all [--renders] [--repeat N] [--strict]
#                                     --strict: exit 1 on a median over its norm or a needless re-render
#   perf.py textures                  texture cache overflow on swipes, GPU memory against the phone's budget
#   perf.py latency                   tap → animation start for tab → cabinet → tab (Perfetto)
#   perf.py renders on|off            the app's render log (logcat ReactNativeJS, lines «PERF …»)
#   perf.py profile start|stop        Hermes JS profile; stop pulls it and shows what ran
#   perf.py show FILE [FILE…]          baselines side by side (no device needed)
#
#   measure / textures / latency also take --save FILE (write the results with the device and build into a baseline,
#   mobile/perf/*.json) and --compare FILE (was / now against a baseline; a regression is a value over its norm or
#   worse than the baseline by half, and fails --strict).
import argparse
import bisect
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from collections import Counter

APP = "com.arcanasense.app"
HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE_MAP = os.path.join(HERE, "..", "android/app/build/generated/sourcemaps/react/release/index.android.bundle.map")
PROFILE = f"/sdcard/Android/data/{APP}/files/perf/js.cpuprofile"
ORDER = ["today", "matrix", "pair", "library", "individual"]
NAMES = {"today": "Сегодня", "matrix": "Матрица", "pair": "Пара", "library": "Знания", "individual": "Для вас"}
VSYNC = 1e9 / 120


def adb(*args: str) -> str:
    return subprocess.run(["adb", *args], capture_output=True, text=True, timeout=120).stdout


def sh(*args: str) -> str:
    return adb("shell", *args)


def command(cmd: str):
    sh("am", "broadcast", "-a", "com.arcanasense.PERF", "-p", APP, "--es", "cmd", cmd)


def dump() -> str:
    sh("uiautomator", "dump", "/sdcard/ui.xml")
    return sh("cat", "/sdcard/ui.xml")


def screen(xml: str | None = None) -> dict:
    found = {}
    for node in re.findall(r"<node [^>]*>", xml if xml is not None else dump()):
        rid = re.search(r'resource-id="([^"]*)"', node).group(1)
        b = list(map(int, re.findall(r"-?\d+", re.search(r'bounds="([^"]*)"', node).group(1))))
        if rid and rid not in found:
            found[rid] = ((b[0] + b[2]) // 2, (b[1] + b[3]) // 2)
    return found


def dp(value: float) -> int:
    densities = dict(re.findall(r"(Physical|Override) density: (\d+)", sh("wm", "density")))
    return round(value * int(densities.get("Override") or densities["Physical"]) / 160)


def size() -> tuple:
    sizes = dict(re.findall(r"(Physical|Override) size: (\d+x\d+)", sh("wm", "size")))
    w, h = (sizes.get("Override") or sizes["Physical"]).split("x")
    return int(w), int(h)


def tap(point):
    # the phone may be in someone's hands: a tap meant for the app must never land in another one
    focus = sh("dumpsys", "window").split("mCurrentFocus", 1)[-1].split("\n", 1)[0]
    if APP not in focus:
        sys.exit(f"На экране не приложение ({focus.strip()[:80]}) — остановился, чтобы не нажать в чужом")
    sh("input", "tap", str(point[0]), str(point[1]))


def frames() -> list:
    rows, head = [], None
    for line in sh("dumpsys", "gfxinfo", APP, "framestats").splitlines():
        line = line.strip()
        if line.startswith("Flags,"):
            head = line.split(",")
        elif head and line.startswith("---"):
            head = None
        elif head and line:
            f = line.split(",")
            if f[0] == "0":
                rows.append({k: int(v) for k, v in zip(head, f) if k and v.lstrip("-").isdigit()})
    return sorted(rows, key=lambda d: d["IntendedVsync"])


def summary(rows: list):
    # pause = the longest gap between finished frames while the transition runs; longer than 150 ms is idle after it
    ends = sorted(d["FrameCompleted"] for d in rows)
    window = [e for e in ends if e - ends[0] < 450e6]
    gaps = [(a, b) for a, b in zip(window, window[1:]) if b - a < 150e6]
    missed = sum(max(0, round((b - a) / VSYNC) - 1) for a, b in gaps)
    pause = max(((b - a) / 1e6 for a, b in gaps), default=0)
    worst = max(rows, key=lambda d: d["FrameCompleted"] - d["IntendedVsync"])
    phases = ((worst["FrameCompleted"] - worst["IntendedVsync"]) / 1e6, (worst["SyncQueued"] - worst["IntendedVsync"]) / 1e6,
              (worst["IssueDrawCommandsStart"] - worst["SyncStart"]) / 1e6)
    return missed, pause, phases


RESULTS: dict = {}
IDLE: list = []
# returning to a tab re-renders only the top bar; anything else is work for nothing (docs/mobile-requirements.md)
ALLOWED = re.compile(r"PERF (render TopBar |state remote /notifications)")


def step(name: str, action, norm: float, renders: bool, wait: float = 2.0, idle: bool = False):
    if renders:
        adb("logcat", "-c")
    sh("dumpsys", "gfxinfo", APP, "reset")
    action()
    time.sleep(wait)
    rows = frames()
    if not rows:
        print(f"  {name:38s} нет кадров — нажатие не сработало?")
        return
    missed, pause, (dur, ui, sync) = summary(rows)
    # a stall longer than 150 ms shows as one long frame, not as a gap: the larger of the two is what the eye gets
    hitch = max(pause, dur)
    ok = "✓" if hitch <= norm else "✗"
    print(f"  {name:38s} кадров {len(rows):3d}  пропущено {missed:3d}  рывок {hitch:4.0f} мс {ok} (норма {norm:.0f})  "
          f"пауза {pause:.0f}, худший кадр {dur:.0f}: поток {ui:.0f}, текстуры {sync:.0f}", flush=True)
    RESULTS.setdefault(name, ([], norm))[0].append(hitch)
    if renders:
        lines = re.findall(r"PERF (?:render|state) .*", adb("logcat", "-d", "-s", "ReactNativeJS:V"))
        for line, count in Counter(lines).most_common():
            extra = idle and not ALLOWED.match(line)
            print(f"      {count:3d}× {line[5:]}{'   ✗ лишняя перерисовка' if extra else ''}")
            if extra:
                IDLE.append(f"{name}: {line[5:]}")


def survey() -> dict:
    # what the screens show decides what a transition draws: «Пара» with the empty form and its two card pictures
    # takes ~40 ms back from the cabinet, with a saved couple's reading ~25 — another screen, not a regression
    ui = screen()
    if "tab-matrix" not in ui:
        return {}
    seen = {}
    for tab, label in (("today", lambda ids: "своя дата" if "today-dial" in ids else "без даты"),
                       ("matrix", lambda ids: "схема" if "matrix-chart" in ids else "форма даты"),
                       ("pair", lambda ids: "форма с картами" if "partner-a-day" in ids else "разбор пары")):
        tap(ui[f"tab-{tab}"]); time.sleep(2)
        seen[NAMES[tab]] = label(screen())
    if "top-account" in ui:
        tap(ui["top-account"]); time.sleep(2.5)
        ids = screen()
        cards = [word for key, word in (("matrix-card", "личный"), ("pair-card", "пара")) if key in ids]
        cards += ["индивидуальный"] if any(key.startswith("individual-mine-") for key in ids) else []
        seen["кабинет"] = "разборы на экране: " + (", ".join(cards) or "нет")
        if "top-bell" in ui:
            tap(ui["top-bell"]); time.sleep(2.5)
            empty = re.search(r'text="(Новых уведомлений нет|No notifications yet)"', dump())
            seen["уведомления"] = "пусто" if empty else "есть"
            sh("input", "keyevent", "4"); time.sleep(1.5)
        sh("input", "keyevent", "4"); time.sleep(2)
    return seen


def involved(name: str, seen: dict) -> dict:
    words = name.lower()
    keys = [key for key in seen if key.lower() in words]
    if "колокольчик" in words:
        keys += ["кабинет", "уведомления"]
    return {key: seen[key] for key in dict.fromkeys(keys) if key in seen}


def views_line(seen: dict) -> str:
    return " · ".join(f"{key} — {value}" for key, value in seen.items()) or "не записан"


def median(values: list) -> float:
    ordered = sorted(values)
    return ordered[len(ordered) // 2] if len(ordered) % 2 else (ordered[len(ordered) // 2 - 1] + ordered[len(ordered) // 2]) / 2


def measure(kind: str, renders: bool, repeat: int) -> tuple:
    global VSYNC
    rate = re.search(r"renderFrameRate ([\d.]+)", sh("dumpsys", "display"))
    VSYNC = 1e9 / (float(rate.group(1)) if rate else 120)
    if renders:
        adb("logcat", "-c")
        command("renders-on")
        time.sleep(1)
        if "PERF renders on" not in adb("logcat", "-d", "-s", "ReactNativeJS:V"):
            sys.exit("Журнал перерисовок не включился: на телефоне сборка не локальная (нужна ARCANA_MOBILE_LOCAL=1)")
    seen = survey()
    ui = screen()
    if "tab-matrix" not in ui:
        sys.exit("Нет нижней панели на экране: откройте вкладки приложения")
    print(f"Экраны: {views_line(seen)}")
    w, h = size()
    tabs = {name: ui[f"tab-{name}"] for name in ORDER}
    left = ("input", "swipe", str(int(w * .83)), str(int(h * .55)), str(int(w * .14)), str(int(h * .55)), "200")
    right = ("input", "swipe", str(int(w * .14)), str(int(h * .55)), str(int(w * .83)), str(int(h * .55)), "200")
    if kind in ("tabs", "all"):
        print("Вкладки")
        for _ in range(repeat):
            tap(tabs["today"]); time.sleep(2)
            for a, b in zip(ORDER, ORDER[1:]):
                step(f"свайп {NAMES[a]} → {NAMES[b]}", lambda: sh(*left), 60, renders, 1.6)
            for a, b in zip(ORDER[::-1], ORDER[-2::-1]):
                step(f"свайп {NAMES[a]} → {NAMES[b]}", lambda: sh(*right), 60, renders, 1.6)
            for a, b in (("today", "individual"), ("individual", "today"), ("today", "library"), ("library", "matrix")):
                step(f"панель {NAMES[a]} → {NAMES[b]}", lambda b=b: tap(tabs[b]), 90, renders)
    if kind in ("cabinet", "all"):
        print("Кабинет")
        for _ in range(repeat):
            for name in ORDER:
                tap(tabs[name]); time.sleep(2)
                ceiling = {"individual": 120}.get(name, 90)
                step(f"{NAMES[name]} → кабинет", lambda: tap(ui["top-account"]), ceiling, renders, 2.5)
                step(f"кабинет → {NAMES[name]}", lambda name=name: tap(tabs[name]), 80, renders, idle=True)
    for _ in range(repeat if kind in ("screens", "all") else 0):
        print("Экраны")
        tap(tabs["matrix"]); time.sleep(2)
        tap(ui["top-account"]); time.sleep(2.5)
        cabinet = screen()
        step("кабинет → настройки", lambda: tap(cabinet["open-settings"]), 80, renders)
        step("настройки → назад", lambda: sh("input", "keyevent", "4"), 80, renders)
        step("кабинет → «Купить»", lambda: tap(ui["top-buy"]), 80, renders, 2.5)
        step("«Купить» → назад", lambda: sh("input", "keyevent", "4"), 80, renders)
        card = cabinet.get("pair-card")
        if card:
            # one's own couple is what «Пара» shows: the cabinet only goes back to the tab. Right after a start it takes
            # ~40–60 ms; at the end of a long run «Пара»'s pictures have left GPU memory and come back (~135 ms)
            step("кабинет → своя пара", lambda: tap((card[0], card[1] + dp(35))), 150, renders, 2.5)
        else:
            sh("input", "keyevent", "4"); time.sleep(2)
        if "top-bell" in ui:
            step("колокольчик → уведомления", lambda: tap(ui["top-bell"]), 80, renders, 2.5)
            step("уведомления → назад", lambda: sh("input", "keyevent", "4"), 80, renders)
        tap(tabs["library"]); time.sleep(2)
        card = screen().get("library-arcanum-2")
        if card:
            step("знания → статья", lambda: tap(card), 100, renders, 3)
            step("статья → назад", lambda: sh("input", "keyevent", "4"), 80, renders)
        tap(tabs["matrix"]); time.sleep(2)
        chapter = None
        for _ in range(8):
            chapter = next((p for rid, p in screen().items() if rid.startswith("contents-")), None)
            if chapter:
                break
            sh("input", "swipe", str(w // 2), str(int(h * .75)), str(w // 2), str(int(h * .3)), "250"); time.sleep(.8)
        if chapter:
            step("матрица → глава", lambda: tap(chapter), 80, renders, 2.5)
            step("свайп главы", lambda: sh(*left), 80, renders, 1.5)
            step("глава → назад", lambda: sh("input", "keyevent", "4"), 80, renders)
        else:
            print("  оглавление «Матрицы» не найдено — главу не мерил")
    if renders:
        command("renders-off")
    # a single pass swings by half (background work, heat): the median of the passes is compared with the norm
    print("\nИтог: медиана рывка по проходам (все значения в скобках)")
    bad, results = 0, {}
    for name, (pauses, norm) in RESULTS.items():
        value = median(pauses)
        bad += value > norm
        results[name] = {"median_ms": round(value), "passes_ms": [round(p) for p in pauses], "norm_ms": norm,
                         **({"screens": involved(name, seen)} if involved(name, seen) else {})}
        print(f"  {name:38s} {value:4.0f} мс  норма {norm:.0f}  {'✓' if value <= norm else '✗'}  ({', '.join(f'{p:.0f}' for p in pauses)})")
    print(f"\nЭкраны: {views_line(seen)}")
    print(f"{'Хуже нормы: ' + str(bad) if bad else 'Все переходы в норме'}")
    if renders:
        print(f"Лишних перерисовок при возврате из кабинета: {len(IDLE)}" if IDLE else "Лишних перерисовок нет")
    return bad + len(IDLE), results


def counter(text: str, name: str) -> float:
    m = re.search(name + r":\s*([\d.]+)", text)
    return float(m.group(1)) if m else 0


def textures():
    # an overflowing cache shows itself on swipes between settled tabs: textures re-uploaded frame after frame.
    # Measured on a fresh start: layers left by earlier screens stay in GPU memory and the share depends on the history.
    sh("am", "force-stop", APP)
    sh("monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(10)
    seen = survey()
    ui = screen()
    w, h = size()
    left = ("input", "swipe", str(int(w * .83)), str(int(h * .55)), str(int(w * .14)), str(int(h * .55)), "200")
    right = ("input", "swipe", str(int(w * .14)), str(int(h * .55)), str(int(w * .83)), str(int(h * .55)), "200")
    tap(ui["tab-today"]); time.sleep(2)
    for warm in (True, False):
        if not warm:
            sh("dumpsys", "gfxinfo", APP, "reset")
        for swipe in [left] * 4 + [right] * 4:
            sh(*swipe); time.sleep(1.2)
    info = sh("dumpsys", "gfxinfo", APP)
    total, janky, uploads = counter(info, "Total frames rendered"), counter(info, "Janky frames"), counter(info, "Number Slow bitmap uploads")
    budget = counter(info, "Max resource usage")
    used = re.search(r"Total GPU memory usage:\s*\n\s*\d+ bytes, ([\d.]+) MB \(([\d.]+) (\w+) is purgeable\)", info)
    held = float(used.group(1)) - float(used.group(2)) / (1024 if used.group(3) == "KB" else 1 if used.group(3) == "MB" else 2 ** 20) if used else 0
    image = re.search(r"  Image:\s*\n\s*Texture: ([\d.]+) MB", info)
    share = 100 * janky / max(1, total)
    print(f"Тёплый круг свайпов по пяти вкладкам (8 свайпов), {w}×{h}")
    print(f"  рваных кадров       {share:4.1f} %   {'✓' if share <= 5 else '✗'} (норма ≤ 5 %)")
    print(f"  медленных загрузок  {uploads:4.0f}     {'✓' if uploads <= 20 else '✗'} (норма ≤ 20)")
    print(f"  видеопамять занята  {held:5.0f} МБ из {budget:.0f} ({100 * held / max(1, budget):.0f} %)  "
          f"{'✓' if held <= .75 * budget else '✗'} (норма ≤ 75 %)")
    print(f"  кэш картинок        {float(image.group(1)) if image else 0:5.0f} МБ")
    print(f"  экраны: {views_line(seen)}")
    return {"janky_pct": round(share, 1), "slow_uploads": int(uploads), "gpu_mb": round(held), "gpu_budget_mb": round(budget),
            "gpu_pct": round(100 * held / max(1, budget)), "image_cache_mb": round(float(image.group(1)) if image else 0),
            **({"screens": seen} if seen else {})}


def latency():
    try:
        from perfetto.trace_processor import TraceProcessor
    except ImportError:
        sys.exit("Нужен пакет perfetto: pip install perfetto")
    ui = screen()
    tap(ui["tab-matrix"]); time.sleep(1.5)
    path = "/data/misc/perfetto-traces/arcana-latency.pftrace"
    sh("perfetto", "--background", "-o", path, "-t", "7s", "-b", "64mb", "sched", "freq", "gfx", "view", "wm", "am",
       "dalvik", "res", "input", "--app", APP)
    time.sleep(1.2)
    tap(ui["top-account"]); time.sleep(2.5)
    tap(ui["tab-matrix"]); time.sleep(4)
    local = os.path.join(tempfile.mkdtemp(), "trace.pftrace")
    adb("pull", path, local)
    tp = TraceProcessor(trace=local)
    q = lambda s: list(tp.query(s))
    pid = q(f"select upid from process where name like '{APP}%' limit 1")[0].upid
    main = q(f"select utid from thread where upid={pid} and is_main_thread=1")[0].utid
    js = q(f"select utid from thread where upid={pid} and name like 'mqt%js%'")[0].utid
    slices = f"select s.ts, s.dur from slice s join thread_track t on s.track_id=t.id where t.utid={main}"
    ups = q(f"{slices} and s.name like 'dispatchInputEvent MotionEvent UP%' order by s.ts")
    if not ups:
        # older Android (the emulator) has no such slice: each tap is two messages on the app's channel, down and up
        ups = q(f"{slices} and s.name like 'receiveMessage(inputChannel=%{APP}%' order by s.ts")[1::2]
    results = {}
    for label, norm, up in zip(("вкладка → кабинет", "кабинет → вкладка"), (None, 120), ups):
        first = q(f"{slices} and s.ts>{up.ts} and s.name like '%topTransitionProgress%' order by s.ts limit 1")
        if not first:
            print(f"  {label}: анимации не было")
            continue
        start = (first[0].ts - up.ts) / 1e6
        busy = (q(f"select sum(dur) d from sched_slice where utid={js} and ts>={up.ts} and ts<{first[0].ts}")[0].d or 0) / 1e6
        long = [f"{(f.ts - up.ts) / 1e6:.0f}:{f.dur / 1e6:.0f}" for f in
                q(f"{slices} and s.name like 'Choreographer#doFrame %' and s.ts>={up.ts} and s.ts<{up.ts + 700e6} order by s.ts") if f.dur > 12e6]
        mark = "" if norm is None else f" {'✓' if start <= norm else '✗'} (норма {norm})"
        print(f"  {label}: до движения {start:.0f} мс{mark}, из них JS {busy:.0f} мс; кадры потока > 12 мс (когда:сколько) {long}")
        results[label] = {"to_motion_ms": round(start), "js_ms": round(busy), **({"norm_ms": norm} if norm else {})}
    return results


def device() -> dict:
    prop = lambda name: sh("getprop", name).strip()
    sizes = dict(re.findall(r"(Physical|Override) size: (\d+x\d+)", sh("wm", "size")))
    densities = dict(re.findall(r"(Physical|Override) density: (\d+)", sh("wm", "density")))
    rate = re.search(r"renderFrameRate ([\d.]+)", sh("dumpsys", "display"))
    apk = sh("pm", "path", APP).strip().split("\n")[0].replace("package:", "")
    version = re.search(r"versionName=(\S+)", sh("dumpsys", "package", APP))
    return {"model": prop("ro.product.model"), "android": prop("ro.build.version.release"),
            "screen": sizes.get("Override") or sizes.get("Physical"), "density": int(densities.get("Override") or densities.get("Physical") or 0),
            "refresh_hz": round(float(rate.group(1))) if rate else None, "app_version": version.group(1) if version else None,
            "apk_sha256": sh("sha256sum", apk).split()[0][:16] if apk else None}


def save(path: str, section: str, data: dict):
    baseline = json.load(open(path)) if os.path.exists(path) else {}
    # a partial run (only the cabinet, only the screens) replaces its own transitions and keeps the rest
    merged = {**baseline.get(section, {}), **data} if section == "transitions" else data
    baseline.update({"device": device(), "taken": datetime.date.today().isoformat(), section: merged})
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    json.dump(baseline, open(path, "w"), ensure_ascii=False, indent=2)
    print(f"\nЗаписано в {path} ({section})")


# a regression: over its norm, or worse than the baseline by half (and by more than 10, so that 14 → 22 ms is noise)
def worse(now: float, was: float, norm: float | None = None) -> bool:
    return (norm is not None and now > norm) or (now > was * 1.5 and now - was > 10)


def compare(path: str, section: str, data: dict) -> int:
    baseline = json.load(open(path))
    was_device, now_device = baseline.get("device", {}), device()
    print(f"\nСравнение с {path} от {baseline.get('taken')}: {was_device.get('model')} {was_device.get('screen')}")
    if (was_device.get("model"), was_device.get("screen")) != (now_device["model"], now_device["screen"]):
        print(f"  внимание: сейчас {now_device['model']} {now_device['screen']} — сравнение с другим телефоном или экраном не показательно")
    old, bad = baseline.get(section, {}), 0
    rows = []
    if section == "transitions":
        for name, now in data.items():
            if name in old:
                rows.append((name, old[name]["median_ms"], now["median_ms"], now.get("norm_ms"),
                             old[name].get("screens", {}), now.get("screens", {})))
    elif section == "textures":
        for key in ("janky_pct", "slow_uploads", "gpu_pct"):
            if key in old and key in data:
                rows.append((key, old[key], data[key], {"janky_pct": 5, "slow_uploads": 20, "gpu_pct": 75}[key],
                             old.get("screens", {}), data.get("screens", {})))
    else:
        for name, now in data.items():
            if name in old:
                rows.append((name, old[name]["to_motion_ms"], now["to_motion_ms"], now.get("norm_ms"), {}, {}))
    if rows and not any(was_seen for *_, was_seen, _ in rows):
        print("  в эталоне не записано, что было на экранах: другой экран здесь не отличить от регрессии")
    other = 0
    for name, was, now, norm, was_seen, now_seen in rows:
        # the same transition over another screen is another measurement: only the norm still applies
        changed = [f"{key}: {was_seen[key]} → {now_seen[key]}" for key in was_seen if key in now_seen and was_seen[key] != now_seen[key]]
        flag = (norm is not None and now > norm) if changed else worse(now, was, norm)
        bad += flag
        other += bool(changed)
        verdict = "✗ регрессия" if flag else "✓"
        if changed:
            verdict = ("✗ хуже нормы" if flag else "✓") + f", другой экран ({'; '.join(changed)}) — с эталоном не сравнимо"
        print(f"  {name:38s} было {was:6.1f}  стало {now:6.1f}  ×{now / max(was, 0.1):.2f}  {verdict}")
    print(f"  {'Регрессий: ' + str(bad) if bad else 'Регрессий нет'}" + (f"; на других экранах: {other}" if other else ""))
    return bad


B64 = {c: i for i, c in enumerate("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}


def source_lookup(path: str):
    # Hermes composes its map into one generated line: the column is the bytecode offset (funcVirtAddr + offset)
    m = json.load(open(path))
    cols, info, values = [], [], [0, 0, 0, 0]
    for segment in m["mappings"].split(";")[0].split(","):
        fields, v, shift = [], 0, 0
        for ch in segment:
            d = B64[ch]
            v += (d & 31) << shift
            if d & 32:
                shift += 5
            else:
                fields.append(-(v >> 1) if v & 1 else v >> 1)
                v = shift = 0
        values[0] += fields[0]
        if len(fields) >= 4:
            for i in range(1, 4):
                values[i] += fields[i]
            cols.append(values[0]); info.append((values[1], values[2]))
    sources = [s.split("node_modules/")[-1] if "node_modules/" in s else "src/" + s.split("src/", 1)[1] if s.lstrip("/").startswith("src/")
               or "/mobile/src/" in s else s.split("/destiny-matrix/")[-1].lstrip("/") for s in m["sources"]]

    def where(address: int) -> str:
        i = bisect.bisect_right(cols, address) - 1
        return f"{sources[info[i][0]]}:{info[i][1] + 1}" if i >= 0 else "?"
    return where


def profile(action: str, source_map: str):
    if action == "start":
        command("profile-start")
        print("Профиль пишется. Сделайте действие на телефоне и запустите: perf.py profile stop")
        return
    before = sh("stat", "-c", "%Y", PROFILE).strip()
    command("profile-stop")
    for _ in range(20):
        time.sleep(.5)
        if sh("stat", "-c", "%Y", PROFILE).strip() not in ("", before):
            break
    local = os.path.join(tempfile.mkdtemp(), "js.cpuprofile")
    adb("pull", PROFILE, local)
    print(f"Профиль: {local} (открывается в Chrome DevTools → Performance)")
    if not os.path.exists(source_map):
        sys.exit(f"Нет карты исходников {source_map}: соберите APK локально")
    where = source_lookup(source_map)
    data = json.load(open(local))
    frames_, samples = data["stackFrames"], sorted(data["samples"], key=lambda s: int(s["ts"]))
    ts = [int(s["ts"]) for s in samples]
    by_file, by_app, runs = Counter(), Counter(), []
    for k, sample in enumerate(samples):
        if sample["sf"] == 1:
            continue
        dt = min(ts[k + 1] - ts[k], 20000) if k + 1 < len(samples) else 0
        files, app, node = set(), set(), sample["sf"]
        while node and str(node) in frames_:
            fr = frames_[str(node)]
            if "funcVirtAddr" in fr:
                loc = where(int(fr["funcVirtAddr"]))
                files.add(loc.rsplit(":", 1)[0])
                if loc.startswith(("src/", "web/")):
                    app.add(f"{fr.get('name') or 'anon'} · {loc}")
            node = fr.get("parent")
        for f in files:
            by_file[f] += dt
        for a in app:
            by_app[a] += dt
        if runs and ts[k] - runs[-1][1] < 15000:
            runs[-1][1] = ts[k] + dt; runs[-1][2] += dt
        else:
            runs.append([ts[k], ts[k] + dt, dt])
    print("\nЗанятость JS (от начала профиля)")
    for a, b, busy in runs:
        print(f"  {(a - ts[0]) / 1000:6.0f}–{(b - ts[0]) / 1000:6.0f} мс  ~{busy / 1000:.0f} мс")
    print("\nФайлы (включая вложенные вызовы)")
    for f, v in by_file.most_common(15):
        print(f"  {v / 1000:6.0f} мс  {f}")
    print("\nКод приложения")
    for f, v in by_app.most_common(15):
        print(f"  {v / 1000:6.0f} мс  {f}")


def show(paths: list):
    bases = [json.load(open(p)) for p in paths]
    heads = [f"{b['device']['model'][:12]} {b['device']['screen']} {b['device'].get('refresh_hz')} Гц, {b.get('taken')}" for b in bases]
    print(f"{'':38s} " + " | ".join(f"{h[:40]:>40s}" for h in heads))
    names = list(dict.fromkeys(n for b in bases for n in b.get("transitions", {})))
    for name in names:
        cells = [b.get("transitions", {}).get(name) for b in bases]
        norm = next((c["norm_ms"] for c in cells if c), "")
        print(f"  {name:36s} " + " | ".join(f"{(str(c['median_ms']) + ' мс') if c else "—":>40s}" for c in cells) + f"   норма {norm}")
    seen = [{k: v for t in b.get("transitions", {}).values() for k, v in t.get("screens", {}).items()} | b.get("textures", {}).get("screens", {})
            for b in bases]
    for key in dict.fromkeys(k for s in seen for k in s):
        print(f"  {'экран: ' + key:36s} " + " | ".join(f"{s.get(key, 'не записан'):>40s}" for s in seen))
    for key, label in (("janky_pct", "рваных кадров, %"), ("slow_uploads", "медленных загрузок"), ("gpu_pct", "видеопамять, %"), ("image_cache_mb", "кэш картинок, МБ")):
        print(f"  {label:36s} " + " | ".join(f"{str(b.get('textures', {}).get(key, '—')):>40s}" for b in bases))
    for label in dict.fromkeys(n for b in bases for n in b.get("latency", {})):
        print(f"  {'до движения: ' + label:36s} " + " | ".join(f"{str(b.get('latency', {}).get(label, {}).get('to_motion_ms', '—')) + ' мс':>40s}" for b in bases))


def main():
    parser = argparse.ArgumentParser(description="Response checks of the app on a phone")
    parser.add_argument("-s", "--serial", help="adb device (otherwise ANDROID_SERIAL or the only one)")
    sub = parser.add_subparsers(dest="what", required=True)
    m = sub.add_parser("measure")
    m.add_argument("kind", choices=["tabs", "cabinet", "screens", "all"])
    m.add_argument("--renders", action="store_true", help="also list what re-rendered on each step")
    m.add_argument("--repeat", type=int, default=3)
    m.add_argument("--strict", action="store_true", help="exit 1 on a median over its norm, a needless re-render or a regression against --compare (turns on --renders)")
    t = sub.add_parser("textures")
    lat = sub.add_parser("latency")
    for each in (m, t, lat):
        each.add_argument("--save", metavar="FILE", help="write the results into a baseline (mobile/perf/*.json)")
        each.add_argument("--compare", metavar="FILE", help="compare the results with a baseline")
    r = sub.add_parser("renders")
    r.add_argument("state", choices=["on", "off"])
    p = sub.add_parser("profile")
    p.add_argument("action", choices=["start", "stop"])
    p.add_argument("--map", default=SOURCE_MAP)
    v = sub.add_parser("show")
    v.add_argument("files", nargs="+")
    args = parser.parse_args()
    if args.serial:
        os.environ["ANDROID_SERIAL"] = args.serial
    if args.what in ("measure", "textures", "latency"):
        if args.what == "measure":
            failures, data = measure(args.kind, args.renders or args.strict, args.repeat)
            section = "transitions"
        else:
            failures, data = 0, textures() if args.what == "textures" else latency()
            section = args.what
        if args.compare:
            failures += compare(args.compare, section, data)
        if args.save:
            save(args.save, section, data)
        if getattr(args, "strict", False) and failures:
            sys.exit(1)
    elif args.what == "show":
        show(args.files)
    elif args.what == "renders":
        command(f"renders-{args.state}")
    else:
        profile(args.action, args.map)


if __name__ == "__main__":
    main()
