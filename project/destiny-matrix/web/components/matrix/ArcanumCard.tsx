// Колода лежит готовыми webp 520×780 в public/img/arcana — оптимизатор next/image не нужен,
// иначе standalone потребовал бы sharp и рантайм-обработку на той же виртуалке.
import { forLocale as localizedArcana } from "@/lib/arcana";
import { D } from "@/lib/i18n";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";

const WIDTH = { big: 260, grid: 132, mini: 56 } as const;

export type CardSize = keyof typeof WIDTH;

export const forLocale = localized((L: Locale) => {
  const { arcanumTitle } = localizedArcana(L);

  // кадр обрезается снизу (см. .arccard в globals.css): подпись на самом изображении —
  // генеративный мусор, а имя аркана печатается рядом текстом
  const RATIO = 700 / 520;

  // half/ is 260px wide, medium/ 390px, the root 520px
  function arcanumImage(n: number, file: boolean | "half" | "medium" = false): string {
    const dir = file === true || file === "half" ? "half/" : file === "medium" ? "medium/" : "";
    return `/img/arcana/${dir}gen-${String(n).padStart(2, "0")}.webp`;
  }
  return { arcanumTitle, WIDTH, RATIO, arcanumImage };
});

export const { arcanumImage } = forLocale(defaultLocale);

export default function ArcanumCard({ locale: requestedLocale, ...localeProps }: ({
  n: number;
  size?: CardSize;
  /** печать в PDF: карта вкладывается в файл целиком, поэтому берём половинный файл */
  half?: boolean;
  /** первый экран страницы: карту грузим сразу, иначе она мигает пустым местом */
  eager?: boolean;
  /** карта дублирует соседний текст — тогда скринридеру она не нужна */
  decorative?: boolean;
  /** Hero carousel cards are drawn up to ~150px wide: medium/ covers a 2x screen. */
  medium?: boolean;
  /** Loads at once but after the scripts: React puts no preload for a low-priority image in <head>. */
  low?: boolean;
}) & { locale?: Locale }) {
  const L = requestedLocale ?? defaultLocale;
  const {
    n,
    size = "grid",
    eager = false,
    decorative = false,
    half = false,
    medium = false,
    low = false,
  } = localeProps;
  const { arcanumTitle, WIDTH, RATIO, arcanumImage } = forLocale(L);

  const width = WIDTH[size];
  return (
    <img
      className={`arccard ${size}`}
      // a mini card is at most 56px wide, so half/ is sharp even on a 3x screen
      src={arcanumImage(n, half || size === "mini" ? "half" : medium ? "medium" : false)}
      width={width}
      height={Math.round(width * RATIO)}
      alt={decorative ? "" : D.octagram.cardAlt[L](n, arcanumTitle(n))}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={low ? "low" : undefined}
      decoding="async"
    />
  );
}
