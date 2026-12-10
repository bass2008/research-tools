"use client";

import { useWasLabel } from "@/components/newyear/NewYear";
import { PAIR_NAME_MAX, pairNamesKey, type PairPartner } from "@/lib/pair/inputs";
import { publicPath } from "@/lib/publicRouting";

import { useSession } from "@/components/account/useSession";
import CalcHero from "@/components/matrix/CalcHero";
import { useOfferMode } from "@/components/pay/useOfferMode";
import { useLocale } from "@/components/ui/LocaleProvider";
import { track } from "@/lib/analytics";
import { ApiError, forLocale as localizedApi, type ReadingItem } from "@/lib/api";
import type { HeroSlide } from "@/lib/heroSlides";
import { useHydrated } from "@/lib/hydrated";
import { useMessage } from "@/lib/i18n/useMessage";
import { D } from "@/lib/i18n";
import { DP } from "@/lib/i18n/dict/pair";
import { forLocale as localizedMatrix, MatrixError } from "@/lib/matrix";
import { BUSINESS_FREE, businessMatrix, businessPoints, businessUnitKeys } from "@/lib/pair/business";
import { pairChakraKeys } from "@/lib/pair/chakraReading";
import { extraKeys, yearKeys } from "@/lib/pair/extras";
import { computePair, personalPoints, type PairResult } from "@/lib/pair/engine";
import { unitKeys, visible, type PairUnit } from "@/lib/pair/spheres";
import { pairTitle } from "@/lib/pair/title";
import { pairNames, type PairLabel } from "@/lib/pair/view";
import { savePair, type StoredPair } from "@/lib/storage";
import { forLocale as localizedTariffs, type Tariff } from "@/lib/tariffs";
import { browserDay, exampleDay } from "@/lib/today";
import { usePair } from "@/lib/usePair";
import { useBirth } from "@/lib/useBirth";
import { useTodayPeople } from "@/components/today/useToday";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import DateFields from "@/components/matrix/DateFields";
import SavePdfButton from "@/components/matrix/SavePdfButton";
import ShareButton from "@/components/ui/ShareButton";
import { pairDates } from "@/lib/sharedHeadline";
import { buyHref } from "@/lib/readingLinks";
import IndividualLinksOffer from "@/components/individual/IndividualLinksOffer";
import OwnedReadingOffer from "@/components/individual/OwnedReadingOffer";
import PairReport from "./PairReport";
import styles from "./Pair.module.css";

const PREVIEW = ["A", "B", "E", "M", "N", "D", "spiritual"] as const;

interface Fields { name: string; day: number; month: number; year: number }
type FormState = { a: Fields; b: Fields };

function fields(birth: string, name?: string): Fields {
  const [year, month, day] = birth.split("-").map(Number);
  return { name: name ?? "", day, month, year };
}

// Первый экран и форма — как на главной: карусель слева, форма справа, до первого расчёта в
// форме даты примера, а под ними сам пример с замками и без покупки. Тексты примера сервер
// кладёт в HTML страницы.
/** Своя пара из кабинета, выбранная сервером: открывается сразу, как «Мой разбор» открывает свою матрицу. */
export interface MinePair {
  id: number;
  pair: StoredPair;
  unlocked: boolean;
  units: Record<string, PairUnit | null>;
  label?: PairLabel;
}

const datesKey = (a?: string, b?: string) => [a, b].sort().join("|");

export default function PairCalculator({ example, mine = null, top, lead, sells = true }: {
  example: { a: string; b: string; units: Record<string, PairUnit | null> };
  /** в регионе есть способ оплаты: иначе кнопок покупки нет */
  sells?: boolean;
  mine?: MinePair | null;
  top?: ReactNode;
  lead?: string;
}) {
  const L = useLocale();
  const stored = usePair();
  const hydrated = useHydrated();
  const shown = stored ?? mine?.pair ?? null;
  const isExample = !shown;
  const pair: StoredPair = shown ?? {
    a: { birth: example.a, name: DP.partnerA[L] },
    b: { birth: example.b, name: DP.partnerB[L] },
  };
  const [draft, setDraft] = useState<FormState | null>(null);
  const own = useBirth();
  const { people: close, keeper } = useTodayPeople(own?.birth ?? null, L);
  // the visitor's own date fills the first partner after load; the HTML keeps the sample dates
  useEffect(() => {
    if (!own?.birth || !isExample) return;
    setDraft((d) => d ?? { a: fields(own.birth), b: fields(example.b) });
  }, [own?.birth, isExample, example.b]);
  const [namesShown, setNamesShown] = useState(false);
  const [error, setError] = useMessage(L);
  const [saveError, setSaveError] = useMessage(L);
  const [units, setUnits] = useState<Record<string, PairUnit | null>>({});
  const [price, setPrice] = useState<string | null>(null);
  const [pairOffer, setPairOffer] = useState<Tariff | null>(null);
  const priceWas = useWasLabel(pairOffer);
  const form: FormState = draft ?? {
    a: fields(shown?.a.birth ?? example.a, shown?.a.name),
    b: fields(shown?.b.birth ?? example.b, shown?.b.name),
  };
  const { daysInMonth, toIso } = localizedMatrix(L);
  // имена свёрнуты: в форме только даты, как на главной; у пары с именами поля открыты сразу
  const namesOpen = namesShown || Boolean(form.a.name || form.b.name);
  // верхний год в HTML — от даты корпуса, после гидратации — фактический, как на главной
  const maxYear = hydrated ? browserDay().year : exampleDay().year;
  const session = useSession();
  const signedIn = session.status === "user";
  const unlimited = useOfferMode("pair") !== "sell";
  const router = useRouter();
  const [owned, setOwned] = useState<ReadingItem[]>([]);
  // the account's pairs did not come: a bought pair would look unbought and offer a second payment
  const [ownedFailed, setOwnedFailed] = useState(false);
  // the subscriber's or the owner's full texts did not come: the free ones must not pass for theirs
  const [unitsFailed, setUnitsFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  // Купленную пару и подписку человек открывает отсюда же: иначе кнопка вела бы на оплату,
  // а там — отказ «уже открыт».
  useEffect(() => {
    if (!signedIn) {
      setOwned([]);
      return;
    }
    setOwnedFailed(false);
    localizedApi(L).api.readings("pair").then((res) => setOwned(res.items)).catch(() => { setOwned([]); setOwnedFailed(true); });
  }, [signedIn, L]);

  const result: PairResult | null = useMemo(() => {
    try {
      return computePair(pair.a.birth, pair.b.birth, L);
    } catch {
      return null;
    }
  }, [pair.a.birth, pair.b.birth, L]);

  // Подписчику полный разбор виден сразу, и у примера тоже: тексты приходят по ключам юнитов.
  const biz = useMemo(() => (result ? businessPoints(businessMatrix(pair.a.birth, pair.b.birth, L)) : null),
    [result, pair.a.birth, pair.b.birth, L]);
  const fullKeys = result && biz && unlimited
    ? [...new Set([
      ...visible(result.a, result.b).flatMap((s) => unitKeys(s, result.a, result.b, result.p)),
      ...businessUnitKeys(biz),
      ...pairChakraKeys(L, { a: pair.a.birth, b: pair.b.birth }),
      ...extraKeys(result.a, result.b, result.p),
      ...yearKeys({ a: pair.a.birth, b: pair.b.birth }),
    ])].join(",")
    : "";
  const [full, setFull] = useState<{ keys: string; units: Record<string, PairUnit | null> } | null>(null);
  useEffect(() => {
    if (!fullKeys) return;
    let alive = true;
    fetch(`/api/pair/units?keys=${encodeURIComponent(fullKeys)}`, { headers: { "Accept-Language": L } })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!alive) return;
        if (body?.units) { setFull({ keys: fullKeys, units: body.units as Record<string, PairUnit | null> }); setUnitsFailed(false); }
        else setUnitsFailed(true);
      })
      .catch(() => { if (alive) setUnitsFailed(true); });
    return () => {
      alive = false;
    };
  }, [fullKeys, L]);
  const fullUnits = fullKeys && full?.keys === fullKeys ? full.units : null;

  // Пара, которая уже есть в кабинете, открывается здесь же, а не кнопкой «Открыть разбор».
  const subject = datesKey(pair.a.birth, pair.b.birth);
  const mineHere = mine && datesKey(mine.pair.a.birth, mine.pair.b.birth) === subject ? mine : null;
  const ownedRow = owned.find((row) => datesKey((row.inputs.a as { birth?: string } | undefined)?.birth,
    (row.inputs.b as { birth?: string } | undefined)?.birth) === subject) ?? null;
  const openId = mineHere?.unlocked ? mineHere.id : ownedRow && ownedRow.access !== "locked" ? ownedRow.id : null;
  const savedId = mineHere?.id ?? ownedRow?.id ?? null;
  // A saved couple recalculated with corrected names: the record takes them, so its page, PDF and share link agree.
  const savedPair = (mineHere?.pair ?? ownedRow?.inputs) as { a?: PairPartner; b?: PairPartner } | undefined;
  const renamed = savedId && savedPair && pairNamesKey(savedPair.a, savedPair.b) !== pairNamesKey(pair.a, pair.b)
    ? `${savedId}:${pairNamesKey(pair.a, pair.b)}` : "";
  useEffect(() => {
    if (!renamed) return;
    localizedApi(L).api.saveReading("pair", pair)
      .then((row) => setOwned((rows) => rows.map((r) => (r.id === row.id ? { ...r, inputs: row.inputs } : r))))
      .catch(() => /* quiet: netwatch reports the request; the saved name stays as it was */ undefined);
  }, [renamed, L]);
  const serverUnits = mineHere?.unlocked && mineHere.id === openId ? mineHere.units : null;
  const [ownUnits, setOwnUnits] = useState<{ id: number; units: Record<string, PairUnit | null> } | null>(null);
  useEffect(() => {
    if (!openId || serverUnits) return;
    let alive = true;
    fetch(`/api/pair/reading-units?id=${openId}`, { headers: { "Accept-Language": L } })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!alive) return;
        if (body?.units) { setOwnUnits({ id: openId, units: body.units as Record<string, PairUnit | null> }); setUnitsFailed(false); }
        else setUnitsFailed(true);
      })
      .catch(() => { if (alive) setUnitsFailed(true); });
    return () => {
      alive = false;
    };
  }, [openId, serverUnits, L]);
  const openUnits = serverUnits ?? (openId && ownUnits?.id === openId ? ownUnits.units : null);

  const query = result && biz && !isExample
    ? [...PREVIEW.map((k) => `${k}=${result.p[k]}`), ...BUSINESS_FREE.map((id) => `${id}=${biz[id]}`)].join("&")
    : "";
  useEffect(() => {
    if (!query) return;
    let alive = true;
    fetch(`/api/pair/preview?${query}`, { headers: { "Accept-Language": L } })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (alive && body?.units) setUnits(body.units as Record<string, PairUnit | null>);
      })
      .catch(() => /* quiet: netwatch reports the request; the free preview is the fallback */ undefined);
    return () => {
      alive = false;
    };
  }, [query, L]);

  useEffect(() => {
    let alive = true;
    fetch("/api/tariffs?product=pair", { cache: "no-store", headers: { "Accept-Language": L } })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        const offer = (body?.items as Tariff[] | undefined)?.find((t) => t.id === "pair");
        if (alive && offer) { setPrice(localizedTariffs(L).priceLabel(offer)); setPairOffer(offer); }
      })
      .catch(() => /* quiet: netwatch reports the request; the price comes with the offer */ undefined);
    return () => {
      alive = false;
    };
  }, [L]);

  const field = (who: "a" | "b", key: keyof Fields, value: string | number) => {
    setError(null);
    setDraft({ ...form, [who]: { ...form[who], [key]: value } });
  };

  const submit = () => {
    const next = {} as StoredPair;
    for (const [who, label] of [["a", DP.first], ["b", DP.second]] as const) {
      const { name, day, month, year } = form[who];
      const maxDay = daysInMonth(year, month);
      if (day > maxDay) {
        setError((locale) => {
          const why = D.calc.tooManyDays[locale](maxDay);
          return DP.dateError[locale](label[locale], why[0].toLowerCase() + why.slice(1));
        });
        return;
      }
      const birth = toIso({ year, month, day });
      try {
        personalPoints(birth, L);
      } catch (err) {
        setError((locale) => DP.dateError[locale](label[locale], err instanceof MatrixError ? err.messageFor(locale) : String(err)));
        return;
      }
      next[who] = { birth, name: name.trim() || undefined };
    }
    savePair(next);
    setDraft(null);
    track("pair_calc");
  };

  const partner = (who: "a" | "b", title: string) => (
    <div className={styles.who}>
      <p className={styles.whoT}>{title}</p>
      {who === "b" && keeper && close.current.length ? (
        <div className={styles.close} data-testid="pair-b-close">
          {close.current.map((p) => (
            <button key={p.id} type="button" className={styles.closeBtn} disabled={!hydrated}
              aria-pressed={toIso(form.b) === p.birth}
              onClick={() => { setError(null); setDraft({ ...form, b: fields(p.birth, /^\d/.test(p.name) ? "" : p.name) }); }}>
              {p.name}
            </button>
          ))}
        </div>
      ) : null}
      {namesOpen ? (
        <div className={styles.whoName}>
          <label htmlFor={`pair-${who}-name`}>{DP.name[L]} <span className={styles.opt}>· {DP.optional[L]}</span></label>
          <input id={`pair-${who}-name`} name={`${who}-name`} type="text" autoComplete="off" maxLength={PAIR_NAME_MAX} value={form[who].name}
            onChange={(e) => field(who, "name", e.target.value)} disabled={!hydrated} />
        </div>
      ) : null}
      <DateFields locale={L} id={(part) => `pair-${who}-${part}`} testId={(part) => `pair-${who}-${part}`}
        value={form[who]} maxYear={maxYear} disabled={!hydrated} onChange={(part, value) => field(who, part, value)} />
    </div>
  );

  const calculator = (
    // not a <form>: Metrika would count its submit as an auto-goal next to pair_calc
    <div className="form" role="group" aria-label={DP.formTitle[L]} id="pair-form" data-testid="pair-form"
      onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && hydrated) { e.preventDefault(); submit(); } }}>
      <h2 className="fh2">{DP.formTitle[L]}</h2>
      {partner("a", DP.first[L])}
      {partner("b", DP.second[L])}
      {namesOpen ? null : (
        <button type="button" className={`linkbtn ${styles.addNames}`} disabled={!hydrated} data-testid="pair-add-names"
          onClick={() => {
            setNamesShown(true);
            requestAnimationFrame(() => document.getElementById("pair-a-name")?.focus());
          }}>
          + {DP.addNames[L]}
        </button>
      )}
      <button className={`btn wide ${styles.submit}`} type="button" onClick={submit} disabled={!hydrated} data-testid="pair-submit">
        {hydrated ? DP.submit[L] : D.calc.submitWaiting[L]}
      </button>
      {error ? <div className="err" role="alert" aria-live="assertive">{error}</div> : null}
    </div>
  );

  const slides: HeroSlide[] = DP.slides.map((s) => ({
    eyebrow: s.eyebrow[L],
    heading: s.heading[L],
    link: { label: s.link[L], href: s.href },
  }));
  // форма стоит рядом с кнопкой на компьютере и под каруселью на телефоне: кнопка ведёт к ней
  const toForm = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById("pair-form")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("pair-a-d")?.focus({ preventScroll: true });
  };
  const hero = (below?: ReactNode) => (
    <CalcHero locale={L} slides={slides} place="pair" top={top} lead={lead} below={below}
      action={<a className="btn gold" href="#pair-form" onClick={toForm}>{DP.submit[L]}</a>}>
      {calculator}
    </CalcHero>
  );

  if (!result) return hero();

  // a saved couple is called as in the account; one's own date is «Вы»
  const savedLabel = mineHere?.label ?? (ownedRow ? { title: ownedRow.title, renamed: ownedRow.renamed } : {});
  const label: PairLabel = isExample ? {} : { ...savedLabel, me: own?.birth };
  const names = pairNames(pair.a, pair.b, L, label);

  const openSaved = async () => {
    setOpening(true);
    setError(null);
    try {
      const row = await localizedApi(L).api.saveReading("pair", pair);
      router.push(publicPath(`/readings/${row.id}`, L));
    } catch {
      setOpening(false);
      setError(DP.openFailed);
    }
  };
  // Decision 31: any signed-in visitor saves the pair; without a subscription the buy offer stays
  const saveFree = async () => {
    setOpening(true);
    setSaveError(null);
    try {
      const row = await localizedApi(L).api.saveReading("pair", pair);
      router.push(publicPath(`/readings/${row.id}`, L));
    } catch (e) {
      setOpening(false);
      setSaveError(e instanceof ApiError ? (locale) => e.messageFor(locale) : DP.openFailed);
    }
  };
  // Decision 31: a guest is offered the sign-in; back from it, the couple is saved at once
  const autoSave = hydrated && signedIn && !isExample && !savedId && new URLSearchParams(window.location.search).get("save") === "1";
  const autoSaving = useRef(false);
  useEffect(() => {
    if (!autoSave) return;
    history.replaceState(history.state, "", window.location.pathname);
    autoSaving.current = true;
    void (unlimited ? openSaved() : saveFree());
  }, [autoSave]); // eslint-disable-line react-hooks/exhaustive-deps
  // a refusal after the sign-in is shown where the person is looking, not below the fold
  useEffect(() => {
    if (!autoSaving.current || !(saveError || error)) return;
    autoSaving.current = false;
    document.querySelector('[data-testid="pair-save"], [data-testid="pair-open"]')?.scrollIntoView({ block: "center" });
  }, [saveError, error]);
  const save = isExample || unlimited || savedId ? undefined : signedIn ? <>
    <button type="button" className="btn ghost sm" onClick={saveFree} disabled={opening} data-testid="pair-save">
      {opening ? DP.opening[L] : DP.saveToAccount[L]}</button>
    {saveError ? <span className="err" role="alert">{saveError}</span> : null}
  </> : session.status === "guest" ? <a className="btn ghost sm" href={publicPath("/login?return=pair", L)} data-testid="pair-save-login">{DP.signInToSave[L]}</a> : undefined;
  const open = !signedIn || isExample || openId ? undefined : unlimited ? (
    <button type="button" className={`${styles.btn} ${styles.btnGold}`} onClick={openSaved} disabled={opening}
      data-testid="pair-open">{opening ? DP.opening[L] : fullUnits ? DP.saveToAccount[L] : DP.openFull[L]}</button>
  ) : undefined;

  return hero(
    <div id="result">
      {unitsFailed ? (
        <p className="err" role="alert" data-testid="pair-units-failed">
          {L === "en" ? "The full couple reading did not load: reload the page." : "Полный разбор пары не загрузился: обновите страницу."}
        </p>
      ) : null}
      {ownedFailed ? (
        <p className="err" role="alert" data-testid="pair-owned-failed">
          {L === "en" ? "Your purchases could not be checked: reload the page before paying." : "Не удалось проверить ваши покупки: обновите страницу перед оплатой."}
        </p>
      ) : null}
      <PairReport
      locale={L}
      result={result}
      title={label.renamed && label.title ? label.title : pairTitle(L, pair.a, pair.b)}
      names={names}
      dates={{ a: pair.a.birth, b: pair.b.birth }}
      units={openUnits ?? fullUnits ?? (isExample ? example.units : mineHere ? mineHere.units : units)}
      mode={openUnits || fullUnits ? "full" : "free"}
      example={isExample}
      buyHref={isExample || !sells || ownedFailed ? undefined : buyHref("pair", savedId)}
      open={open}
      pdf={openId && openUnits ? <><SavePdfButton locale={L} readingId={openId} /><ShareButton kind="pair" id={openId} label={pairDates(L, pair.a.birth, pair.b.birth)} /></> : fullUnits ? open : save}
      price={price}
      priceWas={priceWas}
      offer={isExample ? null : <IndividualLinksOffer pair={{ a: pair.a.birth, b: pair.b.birth, names: pairNames(pair.a, pair.b, L, { title: label.title, renamed: label.renamed }) }} />}
      heading="h2"
      />
      {openUnits && !isExample ? <OwnedReadingOffer pair={{ a: pair.a.birth, b: pair.b.birth }} /> : null}
    </div>,
  );
}
