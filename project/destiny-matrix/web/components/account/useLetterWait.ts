"use client";

import { useEffect, useRef } from "react";
import { forLocale, type AuthResponse } from "@/lib/api";
import type { Lang as Locale } from "@/lib/i18n/lang";

const WAIT_MS = 3000;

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
      } catch {
        stopped = true;
        return;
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
