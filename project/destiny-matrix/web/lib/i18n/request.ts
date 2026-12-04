import { headers } from "next/headers";
import { lang as langParam } from "next/root-params";
import type { Lang } from "./hosts";
import { requestSite, routeParam } from "../siteProfile.server";
import { renderLocale, selectedLocale } from "./requestPolicy";
import { normalizeLocale } from "./selection";

/** Resolve independently for each request. Cookies never change the API or the storefront. */
export async function requestLocale(request?: Request): Promise<Lang> {
  const site = await requestSite(request);
  if (request) return selectedLocale(request.headers, site, true);
  const routed = normalizeLocale(await routeParam(langParam));
  if (routed && site.locales.includes(routed)) return routed;
  return renderLocale(await headers(), site);
}

export async function publicLocale(): Promise<Lang> {
  return requestLocale();
}
