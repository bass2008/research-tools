import { headers } from "next/headers";
import { site as siteParam } from "next/root-params";
import { APP_UA } from "./inApp";
import { resolveSite, resolveSiteKey } from "./siteProfile.config";

/** A root param of app/[site]/[lang]; undefined where there is none: route handlers, actions, global 404. */
export async function routeParam(get: () => Promise<string | undefined>): Promise<string | undefined> {
  try {
    return await get();
  } catch {
    return undefined;
  }
}

export async function requestSite(request?: Request) {
  // a page knows its site from the path middleware rewrote it to: the markup stays the same for everyone,
  // so Next renders it once and answers repeats with a 304 by its ETag
  const routed = request ? null : resolveSiteKey(await routeParam(siteParam));
  if (routed) return routed;
  const source = request?.headers ?? await headers();
  // The reverse proxy must preserve Host. Never trust a visitor's X-Forwarded-Host.
  const site = resolveSite(source.get("host") ?? (request ? new URL(request.url).host : null));
  if (!site) throw new Error("Unknown site host");
  return site;
}

/** Only the configured origin crosses the BFF boundary, never a visitor-supplied header. */
export async function requestSiteHeaders(request?: Request): Promise<Record<string, string>> {
  const out: Record<string, string> = { "X-Arcana-Site-Origin": (await requestSite(request)).origin };
  // a page rendered for the app's window asks the api as the app: the app keeps its own prices
  const source = request?.headers ?? await headers();
  if (source.get("x-arcana-client")?.trim().toLowerCase() === "mobile" || (source.get("user-agent") ?? "").includes(APP_UA)) {
    out["X-Arcana-Client"] = "mobile";
  }
  return out;
}
