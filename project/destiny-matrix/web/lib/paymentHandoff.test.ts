import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Inside the app the bank must open through the app (lib/inApp.ts goToPayment), or the app loses the order after
// paying: a form that leaves for the bank by itself brought that back with a new bank domain (25.11.2026)
it.each(["components/pay/PayForm.tsx", "components/individual/landing/OrderForm.tsx"])("%s leaves for the bank only through goToPayment", (file) => {
  const source = readFileSync(join(process.cwd(), file), "utf8");
  expect(source).toContain("goToPayment(res.payment_url)");
  expect(source).not.toMatch(/location\.(href|assign|replace)\s*[=(]\s*res\.payment_url/);
});
