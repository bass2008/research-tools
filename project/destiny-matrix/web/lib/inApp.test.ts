import { afterEach, expect, it, vi } from "vitest";
import { APP_PAYS_APPLE, APP_PAYS_GOOGLE, APP_UA, PAYMENT_MESSAGE, STORE_ORDER_MESSAGE, appStoreOf, goToPayment, payInStore } from "./inApp";

afterEach(() => vi.unstubAllGlobals());

const BANK = "https://pay.linksecurepayment.com/7WEI4nyz";

it("inside the app hands the payment link to the app, whatever the bank's domain", () => {
  const postMessage = vi.fn();
  const location = { href: "" };
  vi.stubGlobal("window", { ReactNativeWebView: { postMessage }, location });
  vi.stubGlobal("navigator", { userAgent: `Mozilla/5.0 ${APP_UA}/1` });
  goToPayment(BANK);
  expect(JSON.parse(postMessage.mock.calls[0][0])).toEqual({ type: PAYMENT_MESSAGE, url: BANK });
  expect(location.href).toBe("");
});

it("a browser, or an app build without the bridge, goes to the bank itself", () => {
  for (const [win, agent] of [[{}, `Mozilla/5.0 ${APP_UA}/1`], [{ ReactNativeWebView: { postMessage: vi.fn() } }, "Mozilla/5.0 Chrome"]] as const) {
    const location = { href: "" };
    vi.stubGlobal("window", { ...win, location });
    vi.stubGlobal("navigator", { userAgent: agent });
    goToPayment(BANK);
    expect(location.href).toBe(BANK);
  }
});

it("a store build hands the order to the app for its store: Google Play outside Russia, the App Store everywhere", () => {
  expect(appStoreOf(`Mozilla/5.0 ${APP_UA}/1 ${APP_PAYS_GOOGLE}`)).toBe("google_play");
  expect(appStoreOf(`Mozilla/5.0 (iPhone) ${APP_UA}/1 ${APP_PAYS_APPLE}`)).toBe("app_store");
  expect(appStoreOf(`Mozilla/5.0 ${APP_UA}/1`)).toBeNull();
  expect(appStoreOf(`Mozilla/5.0 Chrome ${APP_PAYS_GOOGLE}`)).toBeNull();
  const postMessage = vi.fn();
  vi.stubGlobal("window", { ReactNativeWebView: { postMessage } });
  const order = { order_id: "o1", product_id: "individual_1990", obfuscated_account_id: "a", obfuscated_profile_id: "o1", amount: 1990 };
  expect(payInStore(order)).toBe(true);
  expect(JSON.parse(postMessage.mock.calls[0][0])).toEqual({ type: STORE_ORDER_MESSAGE, order });
  vi.stubGlobal("window", {});
  expect(payInStore(order)).toBe(false);
});
