import type { Lang } from "./i18n/hosts";
import { SITE_HOSTS } from "./i18n/hosts";
import { rootLocaleOf, type SiteProfile } from "./siteProfile";

// Release 1: RU home stays at /; EN home moves to /en/. All user pages are localized; API and assets stay put.
const PUBLIC_ROOTS = new Set([
  "compatibility", "contacts", "support", "terms", "privacy", "refund", "app-purchase-terms", "encyclopedia", "individual",
]);

// Sections in app/[site]/[lang]: content without forms, rendered once per site and language and tagged by Next.
// Everything else lives in app/(live) and keeps per-request rendering and form state across a language switch.
const RENDERED_ONCE_ROOTS = new Set(["encyclopedia", "contacts", "privacy", "terms", "refund", "app-purchase-terms", "support"]);

export function isRenderedOncePath(path: string): boolean {
  return RENDERED_ONCE_ROOTS.has(path.split("/")[1] ?? "");
}

export function splitPublicPath(path: string): { locale?: Lang; path: string } {
  const match = /^\/(ru|en)(?=\/|$)/.exec(path);
  return match ? { locale: match[1] as Lang, path: path.slice(match[0].length) || "/" } : { path };
}

export function isPublicPath(path: string): boolean {
  if (path === "/") return true;
  const parts = path.split("/").filter(Boolean);
  // Readings under /matrix are private; only the sample readings are public pages.
  if (parts[0] === "matrix") return (parts[1] === "individual-example" && parts.length === 3) || (parts[1] === "example" && parts.length === 2);
  return PUBLIC_ROOTS.has(parts[0]) && (parts.length === 1 || parts[0] === "encyclopedia");
}

/** Application pages keep their session/payment host while their language lives in the URL. */
export function isUserPath(path: string): boolean {
  return isPublicPath(path) || /^\/(account|admin|report|today|matrices|matrix\/individual|matrix\/individual-example|matrix\/example|individual|readings|pay|login|vk-data|register|forgot|reset|print|s)(\/|$)/.test(path);
}

/** Idempotent mapping of user-facing paths; API, assets and external URLs are untouched. */
export function publicPath(href: string, locale: Lang, site?: SiteProfile): string {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  const end = href.search(/[?#]/);
  const path = end < 0 ? href : href.slice(0, end);
  const tail = end < 0 ? "" : href.slice(end);
  const parsed = splitPublicPath(path);
  if (!isUserPath(parsed.path)) return href;
  if (parsed.path === "/") return (rootLocaleOf(site) === locale ? "/" : `/${locale}/`) + tail;
  return `/${locale}${parsed.path.replace(/\/$/, "")}${tail}`;
}

export function languageOrigin(site: SiteProfile, locale: Lang): string {
  return locale === site.defaultLocale ? site.origin : site.languageOrigins?.[locale] ?? SITE_HOSTS[locale];
}

export function publicUrl(href: string, site: SiteProfile, locale = site.defaultLocale): string {
  const path = splitPublicPath(href.split(/[?#]/)[0]).path;
  return new URL(publicPath(href, locale), isPublicPath(path) ? languageOrigin(site, locale) : site.origin).toString();
}

/** Language navigation always stays on the current host, including public articles. */
export function navigationHref(href: string, site: SiteProfile, locale: Lang): string {
  return publicPath(href, locale, site);
}

// The domain switch (docs: tools/seo/domain-migration.md, Release 3): the moved host changes the domain only,
// keeping the path; unprefixed addresses first get their /ru/ path on the old host (two steps, as Yandex
// asks when both the domain and the path change). API (bank notifications), assets, /version and
// /health stay on the old host.
export function domainMoveTarget(path: string, target: string): string | null {
  if (path === "/" || path === "/ru" || path === "/ru/") return `${target}/`;
  if (path === "/robots.txt" || path === "/sitemap.xml") return target + path;
  if (/^\/(ru|en)\//.test(path) || path === "/en") return target + (path === "/en" ? "/en/" : path);
  return null;
}
