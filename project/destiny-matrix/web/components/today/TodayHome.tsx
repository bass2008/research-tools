"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useSite } from "@/components/ui/LocaleProvider";
import { useIndividualTerms } from "@/components/pay/individualTerms";
import { rub } from "@/lib/individualMoney";
import { onePrice } from "@/lib/individualPricing";
import { navigationHref } from "@/lib/publicRouting";
import { alignBirth, clearBirth, savePair } from "@/lib/storage";
import dayTextsEn from "@/lib/today/day-texts.en.json";
import dayTextsRu from "@/lib/today/day-texts.ru.json";
import { shownPeople, type PeopleChange } from "@/lib/today/close";
import { changePeople, hideSavedPair, joinPeople } from "@/lib/today/people";
import { unitKey } from "@/lib/today/pairUnits";
import { pointsFor } from "@/lib/today/points";
import { useBirth } from "@/lib/useBirth";
import { todayEngine } from "./engine";
import type { TodayDeps } from "./types";
import { loadPairTexts, storeMode, storedMode, useTodayCorpus, useTodayPaid, useTodayPeople, type Mode } from "./useToday";
import { todayUi } from "@/lib/today/ui";

interface View { css: string; modebar: string; body: string; mount: (deps: TodayDeps) => () => void }

const SCROLL_KEY = "today.scroll";

// The widget is drawn after the page has loaded, too late for the browser to bring «Назад» back to
// the same place: the page keeps it and returns there itself.
function keepScroll(mode: Mode, pick: unknown) {
  try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ path: location.pathname, mode, y: window.scrollY, pick })); } catch { /* quiet: the place is lost, nothing else */ }
}

// «Назад» brings back the place and what was chosen there: the day, the person
function backTo(mode: Mode): { y: number; pick: unknown } | null {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type !== "back_forward") return null;
  try {
    const kept = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "null") as { path: string; mode: Mode; y: number; pick?: unknown } | null;
    return kept && kept.path === location.pathname && kept.mode === mode ? { y: kept.y, pick: kept.pick ?? null } : null;
  } catch {
    return null;
  }
}

// Only the code of the open tab in the page's language is fetched.
async function loadView(mode: Mode, lang: "ru" | "en"): Promise<View> {
  const ui = todayUi(lang), sk = await import("./skeleton");
  if (mode === "pair") {
    const [widget, styles] = await Promise.all([import("./pairWidget"), import("./pairStyles")]);
    return { css: styles.PAIR_CSS, modebar: sk.modebar(ui), body: '<main id="content"><div id="app"></div></main>', mount: widget.mountPair };
  }
  const [widget, styles] = await Promise.all([import("./widget"), import("./styles")]);
  return { css: styles.CSS, modebar: sk.modebar(ui), body: sk.skeleton(ui), mount: widget.mountToday };
}

// Rendered inside a shadow root so the site's global classes don't reach it.
export default function TodayHome({ prices: tariffs }: { prices: Omit<TodayDeps["prices"], "gift"> }) {
  const saved = useBirth();
  const L = useLocale();
  const site = useSite();
  // the gift is this buyer's price from the server table, as in the app
  const gift = rub(onePrice(useIndividualTerms().table), L);
  const prices = useMemo(() => ({ ...tariffs, gift }), [tariffs, gift]);
  const host = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>("personal");
  const [shown, setShown] = useState(false);
  const me = saved?.birth ?? null;
  const { people, keeper } = useTodayPeople(me, L);
  // the people as loaded; someone added on the page gets the text by a request of its own
  const couples = useMemo(() => keeper && { me, births: people.current.map((p) => p.birth) }, [keeper, me, people]);
  const corpus = useTodayCorpus(L, mode, couples);
  const { ready, paid, dates } = useTodayPaid(mode, me);
  const accountDates = useMemo(() => (me ? [] : dates.map((d) => ({ birth: d.birth, title: d.title, renamed: d.renamed }))), [me, dates]);

  const settled = useRef(false);
  const pickOf = useRef<() => unknown>(() => null);

  useEffect(() => setMode(storedMode()), []);

  useEffect(() => {
    const save = () => keepScroll(mode, pickOf.current());
    addEventListener("pagehide", save);
    return () => removeEventListener("pagehide", save);
  }, [mode]);

  useEffect(() => {
    const el = host.current;
    if (!el || !corpus.ready || !ready || !keeper) return;
    let live = true;
    let stop = () => {};
    const shadow = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    const header = document.querySelector<HTMLElement>(".site-header");
    const hold = () => el.style.setProperty("--hdr", `${header?.offsetHeight ?? 80}px`);
    hold();
    const watch = header ? new ResizeObserver(hold) : null;
    if (header) watch?.observe(header);
    const pick = (event: Event) => {
      const a = (event.target as Element).closest<HTMLElement>("[data-mode], [data-tomode]");
      if (!a) return;
      event.preventDefault();
      const next: Mode = (a.dataset.mode ?? a.dataset.tomode) === "pair" ? "pair" : "personal";
      storeMode(next);
      setMode(next);
      const bar = header?.getBoundingClientRect().height ?? 0;
      const top = el.getBoundingClientRect().top;
      if (top < bar) window.scrollTo({ top: window.scrollY + top - bar });
    };
    shadow.addEventListener("click", pick, true);
    const carry = (event: Event) => {
      const a = (event.target as Element).closest<HTMLElement>("a[data-pair-a]");
      if (!a?.dataset.pairA || !a.dataset.pairB) return;
      savePair({ a: { birth: a.dataset.pairA, name: a.dataset.pairAn }, b: { birth: a.dataset.pairB, name: a.dataset.pairBn } });
    };
    shadow.addEventListener("click", carry, true);
    // the widget writes site paths as /report; the locale's own prefix goes on top
    let links: MutationObserver | null = null;
    void loadView(mode, L).then((view) => {
      if (!live) return;
      shadow.innerHTML = `<style>${view.css}</style><div class="today">${view.modebar}${view.body}<div id="toast" role="status" aria-live="polite"></div></div>`;
      const root = shadow.querySelector<HTMLElement>(".today")!;
      for (const a of root.querySelectorAll<HTMLAnchorElement>(".modetabs a")) {
        a.href = "#";
        if (a.dataset.mode === mode) a.setAttribute("aria-current", "page");
      }
      const localize = () => {
        for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href^="/"]:not([data-local])')) {
          a.setAttribute("href", navigationHref(a.getAttribute("href")!, site, L));
          a.dataset.local = "";
        }
      };
      links = new MutationObserver(localize);
      links.observe(root, { childList: true, subtree: true });
      const back = settled.current ? null : backTo(mode);
      stop = view.mount({
        restore: back?.pick ?? null,
        keepPick: (get: () => unknown) => { pickOf.current = get; },
        root, shadow, birth: me, paid, engine: todayEngine, data: corpus.today, pair: corpus.pair,
        dayTexts: L === "ru" ? dayTextsRu : dayTextsEn,
        // the widget asks no sex; the calculator's default, and it changes neither numbers nor texts
        saveBirth: (iso: string) => alignBirth({ birth: iso, sex: saved?.sex ?? "f" }),
        forget: () => clearBirth(true),
        points: pointsFor(L),
        unitKey,
        loadPairTexts: (keys: string[]) => loadPairTexts(L, keys),
        account: keeper.account,
        people: people.current,
        accountDates,
        lang: L,
        prices,
        changePeople: async (change: PeopleChange) => {
          const hand = await changePeople(change, people.current, keeper.account, L);
          people.current = shownPeople(joinPeople(people.current.filter((p) => p.saved), hand), L);
          return people.current;
        },
        hidePerson: async (id: string) => {
          const gone = people.current.find((p) => p.id === id);
          people.current = people.current.filter((p) => p.id !== id);
          const ok = await hideSavedPair(id);
          if (ok && gone) await changePeople({ kind: "forget", birth: gone.birth }, people.current, keeper.account, L);
          return ok;
        },
      });
      localize();
      setShown(true);
      if (mode === storedMode()) settled.current = true;
      if (back) requestAnimationFrame(() => window.scrollTo({ top: back.y, behavior: "instant" }));
    });
    return () => {
      live = false;
      links?.disconnect(); watch?.disconnect(); shadow.removeEventListener("click", pick, true); shadow.removeEventListener("click", carry, true); stop(); shadow.innerHTML = "";
    };
  }, [me, saved?.sex, corpus.ready, corpus.today, corpus.pair, L, mode, ready, paid, keeper, people, site, accountDates, prices]);

  // The place is held from the first paint: the widget fills in later, and the browser's scroll
  // anchoring would otherwise carry a reloaded page down past it by its whole height.
  return <div ref={host} id="today" data-testid="today-home" data-mode={mode} style={shown ? undefined : { minHeight: "100vh" }} />;
}
