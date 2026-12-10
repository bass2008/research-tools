import { pickMatrix, readAccess, readMatrixUnlocked, readSavedMatrices, UpstreamDown } from "@/app/_lib/access";
import { jsonError } from "@/app/api/_lib/upstream";
import { D } from "@/lib/i18n";
import { ALL_FREE } from "@/lib/access";
import { forLocale as contentForLocale } from "@/lib/content";
import { requestLocale } from "@/lib/i18n/request";
import { forLocale as matrixForLocale, type Matrix } from "@/lib/matrix";
import { forLocale as sectionsForLocale } from "@/lib/sections";
import { NextResponse } from "next/server";
import { EXAMPLE_BIRTH, EXAMPLE_FIRST, EXAMPLE_SEX } from "@/lib/exampleReading";

export const dynamic = "force-dynamic";

// A slug's stored matrix carries a stand-in birth date; reading it would print a stranger's age in «Years».
const undated = (matrix: Matrix): Matrix => ({ ...matrix, birth: "" });

/**
 * Полный разбор карты для браузера: по слагу — на витрине без оплаты, по `m=<id>` — владельцу
 * оплаченной сохранённой матрицы.
 *
 * Ключом идёт слаг карты (`14-6-7`), а не дата рождения: слаг — три свёрнутых числа, по ним
 * дату не восстановить, и правило «дата не уходит с клиента» остаётся в силе. Пол не спрашиваем
 * — на числа карты он не влияет.
 *
 * Пока касса работает, по слагу маршрут отвечает только подписчику: иначе платные толкования
 * забирал бы кто угодно одним запросом.
 *
 * `preview=locked` отвечает всем: закрытые разделы без толкований — карты позиций и заглушка
 * вместо текста чакр.
 */
export async function GET(request: Request) {
  try {
    return await sections(request);
  } catch (error) {
    // the app keeps its copy of a paid reading on a 5xx and wipes it on a 404: an API outage must not read as «not yours»
    if (error instanceof UpstreamDown) return jsonError(D.bffErrors.upstreamDown, await requestLocale(request), 503);
    throw error;
  }
}

async function sections(request: Request) {
  const locale = await requestLocale(request);
  const { matrixItem } = contentForLocale(locale);
  const { build, withLockedPreview, withPositionArticles } = sectionsForLocale(locale);
  const params = new URL(request.url).searchParams;
  const only = params.get("section");
  const id = params.get("m");
  if (params.get("preview") === "locked" || params.get("preview") === "free") {
    const item = matrixItem(params.get("slug") ?? "");
    if (!item) return new NextResponse("Not found", { status: 404 });
    const matrix = undated(item.matrix);
    return NextResponse.json(
      { schemaVersion: 1, sections: withPositionArticles(matrix, withLockedPreview(matrix, build(matrix, false)))
        .filter((s) => params.get("preview") === "free" || s.locked) },
      { headers: { "Cache-Control": "private, no-store", "Content-Language": locale } },
    );
  }
  // The public sample reading (/matrix/example): the sections the page does not print itself.
  if (params.has("example")) {
    const matrix = matrixForLocale(locale).calculate(EXAMPLE_BIRTH, EXAMPLE_SEX);
    return NextResponse.json(
      { schemaVersion: 1, sections: withPositionArticles(matrix, build(matrix, true)).slice(EXAMPLE_FIRST) },
      { headers: { "Cache-Control": "private, no-store", "Content-Language": locale } },
    );
  }
  // A paid saved matrix: same owner list and upstream unlock check as the report page.
  if (id !== null) {
    const chosen = /^\d+$/.test(id) ? pickMatrix(await readSavedMatrices(), id) : null;
    if (!chosen || !(await readMatrixUnlocked(chosen.id))) {
      return new NextResponse("Not found", { status: 404 });
    }
    const matrix = matrixForLocale(locale).calculate(chosen.birth, chosen.sex);
    const sections = withPositionArticles(matrix, build(matrix, true)).filter((s) => !only || s.key === only);
    return NextResponse.json(
      { schemaVersion: 1, sections },
      { headers: { "Cache-Control": "private, no-store", "Content-Language": locale } },
    );
  }
  const access = ALL_FREE ? null : await readAccess();
  if (access?.offline) throw new UpstreamDown("/auth/me", 0);
  if (access && !access.unlimited) return new NextResponse("Not found", { status: 404 });
  const slug = params.get("slug") ?? "";
  const item = matrixItem(slug);
  if (!item) return new NextResponse("Not found", { status: 404 });
  const matrix = undated(item.matrix);
  return NextResponse.json(
    { schemaVersion: 1, sections: withPositionArticles(matrix, build(matrix, true)) },
    { headers: { "Cache-Control": "private, no-store", "Content-Language": locale } },
  );
}
