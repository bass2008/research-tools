import { isLang } from "@/lib/i18n/hosts";
import { requestLocale } from "@/lib/i18n/request";
import { pairData, pairTexts, todayData } from "@/lib/today/data";
import { UNIT_KEY } from "@/lib/today/pairUnits";

function keys(raw: string | null): Set<string> {
  return new Set((raw ?? "").split(",").filter((key) => UNIT_KEY.test(key)).slice(0, 200));
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const asked = query.get("lang");
  const locale = asked && isLang(asked) ? asked : await requestLocale(request);
  const part = query.get("part");
  const body = part === "pair" ? pairData(locale, keys(query.get("texts")))
    : part === "pair-texts" ? pairTexts(locale, keys(query.get("texts")))
      : todayData(locale);
  return Response.json(body, { headers: {
    "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400", "Content-Language": locale, "X-Robots-Tag": "noindex",
  } });
}
