"use client";

import { useEffect, useMemo, useState } from "react";

import ArcanumCard from "@/components/matrix/ArcanumCard";
import DateFields, { type DatePart } from "@/components/matrix/DateFields";
import { forLocale as localizedArcana } from "@/lib/arcana";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { forLocale as localizedMatrix } from "@/lib/matrix";
import { DAY_ANCHOR } from "@/lib/readingTypes";
import { browserDay, exampleDay } from "@/lib/today";
import { useBirth } from "@/lib/useBirth";
import { useHydrated } from "@/lib/hydrated";
import { dayPoints, generalDay } from "@/lib/yearMatrix";

type Parts = Record<DatePart, number>;

function Result({ locale: L, n, kick }: { locale: Locale; n: number; kick: string }) {
  const { arcanumTitle, arcanumShort } = localizedArcana(L);
  return (
    <div className="dayres" data-testid="day-result">
      <ArcanumCard locale={L} n={n} size="mini" decorative />
      <div>
        <small>{kick}</small>
        <b>{n} · {arcanumTitle(n)}</b>
        <p>{arcanumShort(n)}</p>
        <a href={`#${DAY_ANCHOR}${n}`}>{D.encYear.dayCalcMeaning[L](n)}</a>
      </div>
    </div>
  );
}

export default function DayEnergy({ locale: L }: { locale: Locale }) {
  const { isRealDate, daysInMonth } = localizedMatrix(L);
  // the static HTML carries the corpus date; the visitor's own day replaces it after hydration
  const seed = useMemo(exampleDay, []);
  const [day, setDay] = useState<Parts>(seed);
  const [birth, setBirth] = useState<Parts>({ ...seed, year: seed.year - 30 });
  const [birthSet, setBirthSet] = useState(false);
  const [maxYear, setMaxYear] = useState(seed.year);
  const saved = useBirth();
  const ready = useHydrated();

  useEffect(() => {
    const now = browserDay();
    setDay(now);
    setMaxYear(now.year);
  }, []);

  useEffect(() => {
    if (!saved) return;
    const [year, month, d] = saved.birth.split("-").map(Number);
    if (!year || !month || !d) return;
    setBirth({ year, month, day: d });
    setBirthSet(true);
  }, [saved]);

  const general = isRealDate(day) ? generalDay({ y: day.year, m: day.month, d: day.day }) : null;
  const personal = birthSet && isRealDate(day) && isRealDate(birth)
    ? dayPoints({ y: birth.year, m: birth.month, d: birth.day }, { y: day.year, m: day.month, d: day.day }).E
    : null;
  // a date that does not exist gets the calculator's own message, not «choose a date of birth»
  const wrong = !isRealDate(day) ? day : birthSet && !isRealDate(birth) ? birth : null;

  return (
    <div className="form daycalc section-gap" id="day-calc">
      <div className="fh2">{D.encYear.dayCalcTitle[L]}</div>
      <div className="sub">{D.encYear.dayCalcLead[L]}</div>
      <div className="daycalc-in">
        <div>
          <div className="daycalc-k">{D.encYear.dayCalcDay[L]}</div>
          <DateFields locale={L} id={(p) => `dd${p}`} testId={(p) => `day-${p}`} value={day} maxYear={maxYear + 10}
            disabled={!ready} onChange={(part, v) => setDay((x) => ({ ...x, [part]: v }))} />
        </div>
        <div>
          <div className="daycalc-k">{D.encYear.dayCalcBirth[L]}</div>
          <DateFields locale={L} id={(p) => `db${p}`} testId={(p) => `birth-${p}`} value={birth} maxYear={maxYear}
            disabled={!ready} onChange={(part, v) => { setBirth((x) => ({ ...x, [part]: v })); setBirthSet(true); }} />
        </div>
      </div>
      <div className="daycalc-out" aria-live="polite">
        {wrong ? <p className="dayres dayres-none" role="alert" data-testid="day-wrong-date">
          {D.calc.tooManyDays[L](daysInMonth(wrong.year, wrong.month))}</p> : null}
        {general ? <Result locale={L} n={general} kick={D.encYear.dayCalcGeneral[L]} /> : null}
        {wrong ? null : personal
          ? <Result locale={L} n={personal} kick={D.encYear.dayCalcPersonal[L]} />
          : <p className="dayres dayres-none" data-testid="day-no-birth">{D.encYear.dayCalcNoBirth[L]}</p>}
      </div>
    </div>
  );
}
