import { isLang, SITE_HOSTS, type Lang } from "./i18n/hosts";
import { parseLocales } from "./i18n/selection";
import { publicSettings } from "./settings/public";

/** Site identity is independent of the language selected in the application. */
export interface SiteProfile {
  origin: string;
  defaultLocale: Lang;
  locales: readonly Lang[];
  indexable: boolean;
  verification?: { google?: string; yandex?: string };
  metrikaId?: number;
  errorsDsn?: string;
  languageOrigins?: Partial<Record<Lang, string>>;
  /** The domain switch: this host only redirects to the given origin (docs: domain-migration.md). */
  movedTo?: string;
  /** The language whose home page is served at «/»; a host that took over a moved domain gets its home. */
  rootLocale?: Lang;
}

/** The language of the home page at «/»: Russian on a Russian host unless set otherwise. */
export const rootLocaleOf = (site?: SiteProfile): Lang | undefined =>
  site ? site.rootLocale ?? (site.defaultLocale === "ru" ? "ru" : undefined) : "ru";

// Compatibility for pure helpers and build-time route enumeration. HTTP requests use
// the explicit profile resolved from Host, never this build-time fallback.
const legacyLocale = publicSettings.get("siteLang") as Lang;
export const DEFAULT_SITE: SiteProfile = {
  origin: publicSettings.get("siteUrl"),
  defaultLocale: legacyLocale,
  locales: parseLocales(publicSettings.get("supportedLocales"), legacyLocale),
  indexable: publicSettings.get("siteUrl") === SITE_HOSTS[legacyLocale],
};

export interface HostedSite extends SiteProfile {
  hosts: readonly string[];
}

export function normalizeHost(value: string | null): string | null {
  const host = value?.trim().toLowerCase();
  if (!host || !/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/.test(host)) return null;
  return host.replace(/\.(?=:|$)/, "").replace(/:(80|443)$/, "");
}

const productionSites = (["ru", "en"] as const).map((locale): HostedSite => ({
  origin: SITE_HOSTS[locale],
  hosts: [new URL(SITE_HOSTS[locale]).host],
  defaultLocale: locale,
  locales: locale === "ru" ? ["ru", "en"] : ["en", "ru"],
  indexable: true,
  // the international domain opens in Russian at «/»; English is /en/ (owner's decision 05.12.2026)
  ...(locale === "en" ? { rootLocale: "ru" as const } : {}),
}));

function isDsn(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.username) && /^\/\d+$/.test(url.pathname);
  } catch {
    return false;
  }
}

/** Extra profiles are runtime configuration, e.g. local/test hosts. Unknown hosts fail closed. */
export function configuredSites(raw?: string): readonly HostedSite[] {
  const extra: unknown = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(extra)) throw new Error("SITE_PROFILES must be a JSON array");
  const profiles = new Map(productionSites.map((site) => [site.origin, site]));
  for (const value of extra) {
    if (!value || typeof value !== "object") throw new Error("Invalid site profile");
    const origin = new URL(value.origin);
    if (!["http:", "https:"].includes(origin.protocol) || origin.origin !== value.origin ||
        !isLang(value.defaultLocale) ||
        !Array.isArray(value.locales) || !value.locales.length || !value.locales.every(isLang) ||
        !value.locales.includes(value.defaultLocale)) throw new Error("Invalid site profile");
    const hosts: unknown = value.hosts ?? [origin.host];
    if (value.metrikaId !== undefined &&
        (!Number.isSafeInteger(value.metrikaId) || value.metrikaId < 0)) {
      throw new Error("Invalid Metrika counter");
    }
    if (value.errorsDsn !== undefined && value.errorsDsn !== "" && !isDsn(value.errorsDsn)) {
      throw new Error("Invalid errors DSN");
    }
    if (!Array.isArray(hosts) || !hosts.length || hosts.some((host) => typeof host !== "string" || !normalizeHost(host))) {
      throw new Error("Invalid site hosts");
    }
    profiles.set(origin.origin, {
      origin: origin.origin, hosts: hosts.map(normalizeHost) as string[],
      defaultLocale: value.defaultLocale, locales: [...new Set<Lang>(value.locales)],
      // Local/test origins cannot accidentally announce themselves for indexing.
      indexable: value.indexable !== false && origin.origin === SITE_HOSTS[value.defaultLocale as Lang],
      verification: value.verification,
      metrikaId: value.metrikaId,
      errorsDsn: value.errorsDsn || undefined,
      movedTo: value.movedTo || undefined,
      rootLocale: isLang(value.rootLocale) && value.locales.includes(value.rootLocale) ? value.rootLocale : undefined,
    });
  }
  for (const site of profiles.values()) {
    if (!site.movedTo) continue;
    const target = profiles.get(site.movedTo);
    if (!target || target === site || target.movedTo) throw new Error(`Invalid domain move: ${site.origin}`);
    // the target takes over the moved home page: «/» of the moved host is the target's «/»
    target.rootLocale = rootLocaleOf(site);
  }
  const seen = new Set<string>();
  for (const site of profiles.values()) for (const host of site.hosts) {
    if (seen.has(host)) throw new Error(`Duplicate site host: ${host}`);
    seen.add(host);
  }
  const result = [...profiles.values()];
  for (const site of result) {
    const production = Object.values(SITE_HOSTS).includes(site.origin);
    site.languageOrigins = Object.fromEntries(result
      .filter((other) => Object.values(SITE_HOSTS).includes(other.origin) === production)
      .map((other) => [other.defaultLocale, other.movedTo ?? other.origin]));
  }
  return result;
}

export function siteForHost(host: string | null, sites: readonly HostedSite[]): HostedSite | null {
  const normalized = normalizeHost(host);
  return normalized ? sites.find((site) => site.hosts.includes(normalized)) ?? null : null;
}

/** Public PDF links follow the document language within the current deployment.
 * Production defaults are always registered, including on test/local servers; they must
 * not be selected as counterparts of the explicitly configured non-production profiles. */
export function printLinkSite(site: SiteProfile, locale: Lang, sites: readonly HostedSite[]): SiteProfile {
  if (site.defaultLocale === locale) return site;
  const production = (profile: SiteProfile) => Object.values(SITE_HOSTS).includes(profile.origin);
  const candidates = sites.filter((profile) => profile.defaultLocale === locale &&
    production(profile) === production(site));
  if (candidates.length !== 1) throw new Error(`Ambiguous or missing public PDF profile: ${locale}`);
  const moved = candidates[0].movedTo;
  return (moved && sites.find((profile) => profile.origin === moved)) || candidates[0];
}

/** Metrika follows the language of the page, not the host: Russian pages of both domains count in
 * the Russian counter, so its goals and history continue through the domain move. */
export function metrikaFor(site: SiteProfile, locale: Lang, sites: readonly HostedSite[]): number | undefined {
  const production = (profile: SiteProfile) => Object.values(SITE_HOSTS).includes(profile.origin);
  const owner = sites.find((profile) => profile.defaultLocale === locale && production(profile) === production(site));
  return owner?.metrikaId ?? site.metrikaId;
}
