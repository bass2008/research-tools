import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import AppSignIn from "./AppSignIn";
import { D } from "@/lib/i18n";

it.each(["ru", "en"] as const)("sends a guest in the app's window to the app's own sign-in and back (%s)", (locale) => {
  const html = renderToStaticMarkup(<AppSignIn locale={locale} back="/buy?for=all" testId="pay-app-signin" />);
  expect(html).toContain(D.payForm.appSignIn[locale]);
  expect(html).toContain(`href="/${locale}/login?returnTo=%2Fbuy%3Ffor%3Dall"`);
});
