import type { Lang as Locale } from "@/lib/i18n/lang";
import { publicPath } from "@/lib/publicRouting";

const ORDER = /^arcana-\d+-[0-9a-f]{8}$/;

// The sign-in form's own query (return, order, reading) says where a sign-in leads. Every way in reads it
// the same way: the password form, VK ID, a letter's link and a page waiting for the letter.
export function authDestination(search: string, deletion = false): string {
  const params = new URLSearchParams(search);
  if (deletion || params.get("return") === "account-delete") return "/account/delete";
  if (params.get("return") === "pair") return "/compatibility?save=1";
  const order = params.get("order") ?? "", reading = params.get("reading") ?? "";
  return ORDER.test(order) ? `/pay/done?order=${order}`
    : /^[1-9]\d*$/.test(reading) ? `/matrix/individual/${reading}` : "/account";
}

export function afterSignIn(search: string, L: Locale, deletion = false): string {
  return publicPath(authDestination(search, deletion), L);
}
