import { mapPoint, sectionLineKeys } from "./matrixMap";

/** «точка/аркан» → страница «N аркан в позиции». */
export type PointLinks = Record<string, string>;

interface RegistryRow {
  position: string;
  arcanum: number;
}

export function positionArcanumPath(position: string, arcanum: number): string {
  return `/encyclopedia/position/${position}/${arcanum}`;
}

/** Decision 46: своя страница точки, иначе страница линии, если точка лежит только на одной линии
 *  с такими страницами (R — и деньги, и отношения: ей ссылки нет). Без чтения корпуса с диска —
 *  тем же правилом пользуются браузер и приложение. */
export function pointLinksOf(rows: readonly RegistryRow[]): PointLinks {
  const links: PointLinks = {};
  // a point of the chart, or a value without a circle of its own (the four purposes): the page is its own
  const own = (key: string) => Boolean(mapPoint(key)) || sectionLineKeys(key, []).length === 0;
  for (const row of rows) {
    if (own(row.position)) links[`${row.position}/${row.arcanum}`] = positionArcanumPath(row.position, row.arcanum);
  }
  const sections = [...new Set(rows.map((row) => row.position).filter((key) => !own(key)))];
  const lines = new Map(sections.map((key) => [key, sectionLineKeys(key, [])]));
  for (const row of rows) {
    for (const point of lines.get(row.position) ?? []) {
      if (sections.filter((key) => lines.get(key)!.includes(point)).length === 1) {
        links[`${point}/${row.arcanum}`] ??= positionArcanumPath(row.position, row.arcanum);
      }
    }
  }
  return links;
}

export function pointHref(links: PointLinks | undefined, point: string, arcanum: number): string {
  return links?.[`${point}/${arcanum}`] ?? `/encyclopedia/arcanum/${arcanum}`;
}
