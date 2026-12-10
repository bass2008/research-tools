"use client";

import { useEffect, useRef } from "react";
import { ApiError, forLocale, type AuthResponse } from "@/lib/api";
import type { Lang as Locale } from "@/lib/i18n/lang";

const WAIT_MS = 3000;

// A failed check: a spent or expired key (4xx) ends the wait, anything else — the network, 5xx, 429 — does not
// (audit 24.11 T1: one dropped request stopped the page for good).
export function waitGoesOn(cause: unknown): boolean {
  return !(cause instanceof ApiError) || cause.status === 0 || cause.status === 429 || cause.status >= 500;
}

// The page that sent a sign-in letter (VK ID, registration) asks whether the link was opened — in another tab,
// another browser or on the phone — and signs in by itself (api/app/letter_wait.py). The key is in a cookie.
export function useLetterWait(L: Locale, active: boolean, onSignedIn: (reply: AuthResponse) => void | Promise<void>): void {
  const done = useRef(onSignedIn);
  useEffect(() => { done.current = onSignedIn; });
  useEffect(() => {
    if (!active) return;
    const { api } = forLocale(L);
    let stopped = false, asking = false, timer: number | undefined;
    const ask = async () => {
      if (stopped || asking) return;
      asking = true;
      try {
        const reply = await api.letterWait();
        if ("authenticated" in reply && reply.authenticated) { stopped = true; await done.current(reply); return; }
      } catch (cause) {
        if (!waitGoesOn(cause)) {
          stopped = true;
          // the key is spent: another tab of this browser took the letter's session first, and it is ours too (T2)
          const me = await api.me().catch(() => /* quiet: the request reports itself (netwatch) */ null);
          if (me) await done.current({ authenticated: true, user: me.user });
          return;
        }
      } finally {
        asking = false;
      }
      if (!stopped) timer = window.setTimeout(ask, WAIT_MS);
    };
    const now = () => { if (!document.hidden) { window.clearTimeout(timer); void ask(); } };
    timer = window.setTimeout(ask, WAIT_MS);
    document.addEventListener("visibilitychange", now);
    return () => { stopped = true; window.clearTimeout(timer); document.removeEventListener("visibilitychange", now); };
  }, [L, active]);
}
