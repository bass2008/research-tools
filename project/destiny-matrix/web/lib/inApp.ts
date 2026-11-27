// Contract with the mobile app (mobile/app.config.ts: scheme; WebPage: applicationNameForUserAgent).
export const APP_UA = "ArcanaSenseApp";
// RuStore builds add it to their name: they pay by T-Bank wherever the stand lists another way first (docs/mobile-builds.md)
export const APP_PAYS_TBANK = "ArcanaSenseTbank";
export const APP_SCHEME = "arcanasense";

// Before the first paint, so the site's header and footer never flash inside the app's window.
export const IN_APP_SCRIPT = `if(navigator.userAgent.indexOf("${APP_UA}")>=0)document.documentElement.classList.add("in-app")`;

export const isAppRequest = (req: Request) => (req.headers.get("user-agent") ?? "").includes(APP_UA);

// Inside the app the bank opens in a browser tab that waits for the return (mobile/src/components/WebPage.tsx onMessage):
// the site hands over the payment link instead of leaving for it, whatever the bank's domain. An app without the
// bridge (no window.ReactNativeWebView) gets the plain navigation.
export const PAYMENT_MESSAGE = "arcana-payment";

export function goToPayment(url: string) {
  const bridge = (window as { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
  if (bridge && navigator.userAgent.includes(APP_UA)) bridge.postMessage(JSON.stringify({ type: PAYMENT_MESSAGE, url }));
  else window.location.href = url;
}
