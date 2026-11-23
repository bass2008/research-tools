import type { Lang as Locale } from "@/lib/i18n/lang";
import { publicPath } from "@/lib/publicRouting";
import { afterSignIn } from "./afterSignIn";

// The «Данные из VK ID» form keeps the language of the page the person was going to and then opens it;
// `from` is the sign-in form to go back to for «Войти другим способом».
export function vkDataStep(next: string, from?: string): string {
  const lang = /^\/(ru|en)(\/|$|\?)/.exec(next)?.[1];
  return `${lang ? `/${lang}` : ""}/vk-data?next=${encodeURIComponent(next)}${from ? `&from=${encodeURIComponent(from)}` : ""}`;
}

// The form carries the sign-in form's address (from), not a finished destination: the letter's link and a
// language switch then still lead where the person was going.
export function vkLoginQuery(from: string | null): string {
  const at = from?.indexOf("?") ?? -1;
  return from && at >= 0 ? from.slice(at) : "";
}

export function vkDestination(next: string, from: string | null, L: Locale, deletion = false): string {
  return from || deletion ? afterSignIn(vkLoginQuery(from), L, deletion) : publicPath(next, L);
}
