"use client";

import { useSyncExternalStore } from "react";
import { D } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n/lang";
import { APP_UA } from "@/lib/inApp";
import { useSession } from "@/components/account/useSession";

const still = () => () => undefined;

/** Inside the app's window a guest signs in to the app first: a site session made here never reaches the app,
 * which then showed a paid reading as locked (mobile/src/components/WebPage.tsx). */
export function useInApp(): boolean {
  return useSyncExternalStore(still, () => navigator.userAgent.includes(APP_UA), () => false);
}

export function useAppGuest(): boolean {
  const inApp = useInApp();
  return useSession().status === "guest" && inApp;
}

export const appSignInHref = (L: Lang, back: string) => `/${L}/login?returnTo=${encodeURIComponent(back)}`;

// a full load, not <Link>: the app's window turns /login into its own sign-in screen and comes back to `back`
export default function AppSignIn({ locale: L, back, testId }: { locale: Lang; back: string; testId: string }) {
  return <div className="app-signin" data-testid={testId} style={{ marginTop: 16 }}>
    <p className="hint" style={{ textAlign: "left" }}>{D.payForm.appSignIn[L]}</p>
    <a className="btn wide" href={appSignInHref(L, back)} data-testid={`${testId}-action`}>{D.payForm.appSignInAction[L]}</a>
  </div>;
}
