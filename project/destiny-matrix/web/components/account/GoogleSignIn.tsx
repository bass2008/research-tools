"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { ApiError, forLocale, type AuthResponse } from "@/lib/api";
import { reportScriptFailure } from "@/lib/errors";
import type { Lang } from "@/lib/i18n/lang";
import { useGoogleButton } from "./useGoogleButton";

interface Props {
  locale: Lang;
  mode: "login" | "register";
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onAuthenticated: (result: AuthResponse) => Promise<void>;
  /** a third-party address: the sign-in continues from the letter sent to it */
  onLetterSent: (email: string) => void;
}

export default function GoogleSignIn(props: Props) {
  const { locale, mode, disabled } = props, en = locale === "en";
  const { api } = forLocale(locale);
  const [clientId, setClientId] = useState<string | null>(null);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const latest = useRef(props); latest.current = props;
  // Password entry remains available if Google is unavailable or unconfigured.
  const unavailable = en ? "Google sign-in is unavailable. You can use email and password." : "Вход Google недоступен. Можно войти по почте и паролю.";

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (inFlight.current) latest.current.onBusy(false);
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    api.googleConfig().then((config) => { if (!stopped) setClientId(config.enabled && config.client_id ? config.client_id : null); },
      () => { if (!stopped) setError(unavailable); });
    return () => { stopped = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const button = useGoogleButton({
    locale, mode, active: clientId !== null,
    issue: async () => {
      const next = await api.googleChallenge();
      if (!next.challenge || !next.nonce || next.client_id !== clientId) throw new Error("Invalid challenge");
      return next;
    },
    onCredential: (credential, challenge) => { void authenticate(credential, challenge); },
    onFailure: (reason) => {
      if (reason === "issue") { setError(unavailable); return; }
      // the script came, but the button could not be drawn: Hawk hears of it as of a script that never loaded
      reportScriptFailure(`google-identity-${reason}`);
      setScriptFailed(true); setError(en ? "Google sign-in could not load." : "Не удалось загрузить вход Google.");
    },
  });

  async function authenticate(credential: string, challengeValue: string) {
    if (inFlight.current || !mounted.current || latest.current.disabled) return;
    inFlight.current = true; setBusy(true); latest.current.onBusy(true); setError("");
    try {
      const result = await api.googleLogin(credential, challengeValue, window.location.search);
      if (!mounted.current) return;
      if ("verification_sent" in result) latest.current.onLetterSent(result.email);
      else await latest.current.onAuthenticated(result);
    } catch (cause) {
      if (!mounted.current) return;
      setError(cause instanceof ApiError ? cause.messageFor(locale)
        : en ? "Google sign-in could not be completed. Please try again." : "Не удалось завершить вход Google. Попробуйте ещё раз.");
      button.reset();
    } finally {
      inFlight.current = false;
      if (mounted.current) { setBusy(false); latest.current.onBusy(false); }
    }
  }

  function startAgain() {
    if (scriptFailed) { window.location.reload(); return; }
    setError(""); button.reset();
  }
  if (!clientId) return error ? <p className="hint" role="status">{error}</p> : null;
  return <section aria-label={en ? "Google sign-in" : "Вход Google"} style={{ margin: "0 0 12px" }}>
    <Script id="google-identity-services" src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
      onReady={button.ready} onError={() => { reportScriptFailure("google-identity-services"); setScriptFailed(true); setError(en ? "Google sign-in could not load. You can use email and password." : "Не удалось загрузить вход Google. Можно войти по почте и паролю."); }} />
    <div ref={button.element} data-testid="google-sign-in" aria-hidden={busy || disabled}
      style={{ display: busy || disabled ? "none" : "block" }} />
    {busy && <p role="status">{en ? "Signing in…" : "Выполняется вход…"}</p>}
    {error && <p className="err" role="alert">{error}</p>}
    {error && !busy && <button type="button" className="btn ghost sm" onClick={startAgain}>{scriptFailed
      ? (en ? "Reload page" : "Обновить страницу") : (en ? "Try Google again" : "Повторить вход Google")}</button>}
  </section>;
}
