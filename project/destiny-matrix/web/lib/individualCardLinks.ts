import type { Lang as Locale } from "@/lib/i18n/lang";
import { pointLinksOf, type PointLinks } from "@/lib/pointLinks";
import { forLocale as localizedPositionArcanum } from "@/lib/positionArcanum";

/** «точка/аркан» → страница «аркан N в позиции» по реестру языка (правило — `lib/pointLinks.ts`). */
export function individualCardLinks(L: Locale): PointLinks {
  return pointLinksOf(localizedPositionArcanum(L).registryItems());
}
