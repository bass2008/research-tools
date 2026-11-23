import { forLocale } from "@/lib/api";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { alignBirth } from "@/lib/storage";

// The «Данные из VK ID» choice right after sign-in; the two are independent, so a failed date still saves
// the chart. «Моя дата» is written to the account and awaited: the page leaves next, and the session flag
// that shares a choice may not be set yet.
export async function applyVkDate(L: Locale, date: { birth: string; sex: "m" | "f" },
  choice: { save: boolean; create: boolean }): Promise<void> {
  const { api } = forLocale(L);
  const failures: unknown[] = [];
  if (choice.save) await api.saveMyBirth(date.birth, date.sex).then(() => alignBirth(date, false), (e) => { failures.push(e); });
  if (choice.create) await api.saveMatrix(date.birth, date.sex).catch((e) => { failures.push(e); });
  if (failures.length) throw failures[0];
}
