// Contract with the mobile app (mobile/app.config.ts: scheme; WebPage: applicationNameForUserAgent).
export const APP_UA = "ArcanaSenseApp";
// RuStore builds add it to their name: they pay by T-Bank wherever the stand lists another way first (docs/mobile-builds.md)
export const APP_PAYS_TBANK = "ArcanaSenseTbank";
// Google Play builds outside Russia pay through Google Play only (docs/mobile-google.md «Оплата»): the terms of an individual
// order come for that store, and the form hands the order to the app instead of the bank
export const APP_PAYS_GOOGLE = "ArcanaSenseGooglePlay";
// the App Store build pays through the App Store only, everywhere (rule 3.1.1)
export const APP_PAYS_APPLE = "ArcanaSenseAppStore";
export const APP_SCHEME = "arcanasense";

// Before the first paint, so the site's header and footer never flash inside the app's window.
export const IN_APP_SCRIPT = `if(navigator.userAgent.indexOf("${APP_UA}")>=0)document.documentElement.classList.add("in-app")`;

// The one place the site decides whom it serves (docs/schema.md «Визиты сайта и приложения»): the app's own calls carry
// X-Arcana-Client: mobile, its window the mark in the user agent; the api decides the same way (api/app/client.py)
export type ClientKind = "site" | "app";
export function clientKindOf(headers: { get(name: string): string | null }): ClientKind {
  return headers.get("x-arcana-client")?.trim().toLowerCase() === "mobile" || (headers.get("user-agent") ?? "").includes(APP_UA)
    ? "app" : "site";
}
export const clientKind = (req: Request): ClientKind => clientKindOf(req.headers);
// a page of the site open in the app's window
export const inAppWindow = (): boolean => typeof navigator !== "undefined" && navigator.userAgent.includes(APP_UA);

// Inside the app the bank opens in a browser tab that waits for the return (mobile/src/components/WebPage.tsx onMessage):
// the site hands over the payment link instead of leaving for it, whatever the bank's domain. An app without the
// bridge (no window.ReactNativeWebView) gets the plain navigation.
export const PAYMENT_MESSAGE = "arcana-payment";
export const STORE_ORDER_MESSAGE = "arcana-store-order";

export type AppStoreName = "google_play" | "app_store";

/** The store an app window pays through, by the mark of its build; null — the site's own payment. */
export function appStoreOf(ua: string): AppStoreName | null {
  if (!ua.includes(APP_UA)) return null;
  return ua.includes(APP_PAYS_APPLE) ? "app_store" : ua.includes(APP_PAYS_GOOGLE) ? "google_play" : null;
}

/** The order the server made for the app's store (api /individual-orders/store): the app buys its product. */
export interface StoreOrder { order_id: string; product_id: string; obfuscated_account_id: string; obfuscated_profile_id: string; amount: number;
  /** StoreKit's appAccountToken, which ties the App Store transaction to this order */
  app_account_token?: string }

export function payInStore(order: StoreOrder): boolean {
  const bridge = (window as { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
  if (!bridge) return false;
  bridge.postMessage(JSON.stringify({ type: STORE_ORDER_MESSAGE, order }));
  return true;
}

export function goToPayment(url: string) {
  const bridge = (window as { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
  if (bridge && inAppWindow()) bridge.postMessage(JSON.stringify({ type: PAYMENT_MESSAGE, url }));
  else window.location.href = url;
}
