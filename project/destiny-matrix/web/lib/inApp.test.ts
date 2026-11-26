import { afterEach, expect, it, vi } from "vitest";
import { APP_UA, PAYMENT_MESSAGE, goToPayment } from "./inApp";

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
