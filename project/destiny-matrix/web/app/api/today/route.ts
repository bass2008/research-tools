import { createHash } from "node:crypto";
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
  const json = JSON.stringify(body);
  const etag = `"${createHash("sha256").update(json).digest("base64url").slice(0, 27)}"`;
  const headers = {
    "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400", "Content-Language": locale, "X-Robots-Tag": "noindex",
    ETag: etag,
  };
  // the corpus changes only with a release: after the hour a browser revalidates and gets an empty 304
  if (matches(request.headers.get("if-none-match"), etag)) return new Response(null, { status: 304, headers });
  return new Response(json, { headers: { ...headers, "Content-Type": "application/json" } });
}

// weak comparison (RFC 9110): nginx marks the tag W/ when it gzips the body
function matches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((tag) => {
    const t = tag.trim();
    return t === "*" || t.replace(/^W\//, "") === etag;
  });
}
