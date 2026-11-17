"use client";

import { publicPath } from "@/lib/publicRouting";

import { forLocale as localizedUseSession } from "@/components/account/useSession";
import { useLocale } from "@/components/ui/LocaleProvider";
import { ApiError, forLocale as localizedApi, type AuthResponse } from "@/lib/api";
import { emailProblem, forLocale as localizedEmail } from "@/lib/email";
import { reportFormCheck } from "@/lib/errors";
import { useHydrated } from "@/lib/hydrated";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { useMessage } from "@/lib/i18n/useMessage";
import Link from "@/components/ui/LocalizedLink";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import GoogleSignIn from "./GoogleSignIn";
import PasswordInput from "@/components/ui/PasswordInput";
import { holdPair } from "@/lib/storage";

export const forLocale = localized((L: Locale) => {
  const { api } = localizedApi(L);
  const { emailError, normalizeEmail } = localizedEmail(L);
  const { refreshSession } = localizedUseSession(L);

  return { api, emailError, normalizeEmail, refreshSession };
});

const ORDER = /^arcana-\d+-[0-9a-f]{8}$/;

export function authDestination(search: string, deletion = false): string {
  const params = new URLSearchParams(search);
  if (deletion || params.get("return") === "account-delete") return "/account/delete";
  if (params.get("return") === "pair") return "/compatibility?save=1";
  const order = params.get("order") ?? "", reading = params.get("reading") ?? "";
  return ORDER.test(order) ? `/pay/done?order=${order}`
    : /^[1-9]\d*$/.test(reading) ? `/matrix/individual/${reading}` : "/account";
}

export default function AuthForm({ locale: requestedLocale, ...localeProps }: ({ mode: "login" | "register" }) & { locale?: Locale }) {
  const activeLocale = useLocale();
  const L = requestedLocale ?? activeLocale;
  const { mode } = localeProps;
  const { api, emailError, normalizeEmail, refreshSession } = forLocale(L);

  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  // where to go after signing in travels between the two forms
  const [back, setBack] = useState("");
  useEffect(() => setBack(window.location.search), []);
  const [error, setError] = useMessage(L);
  const emailInput = useRef<HTMLInputElement | null>(null);
  const passwordInput = useRef<HTMLInputElement | null>(null);
  const consentInput = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  // registration: the account waits for the link sent to this address; or the address is already taken
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);
  const hydrated = useHydrated();

  const isRegister = mode === "register";
  // Сообщение о проверке поля гасим на первом же изменении: иначе форма продолжает требовать
  // то, что человек уже сделал, — «нужно согласие» висит с поставленной галочкой.
  const clear = () => { setError(null); setTaken(false); };

  async function signedIn(result: AuthResponse) {
    await refreshSession();
    router.replace(publicPath(authDestination(window.location.search, Boolean(result.deletion)), L));
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const mail = normalizeEmail(email);
    const wrong = emailError(email);
    if (wrong) {
      reportFormCheck(mode, `email:${emailProblem(mail)}`);
      setError((locale) => localizedEmail(locale).emailError(email));
      emailInput.current?.focus();
      return;
    }
    if (password.length < 3) {
      reportFormCheck(mode, "password:short");
      setError((locale) => D.auth.shortPassword[locale]);
      passwordInput.current?.focus();
      return;
    }
    if (isRegister && !agreed) {
      reportFormCheck(mode, "consent");
      setError((locale) => D.auth.consentRequired[locale]);
      consentInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      // Токен ставит BFF в httpOnly-куку; в ответе его нет, и в localStorage он не попадает.
      const result = isRegister ? await api.register(mail, password, false, window.location.search) : await api.login(mail, password);
      if ("verification_sent" in result) {
        if (new URLSearchParams(window.location.search).get("return") === "pair") holdPair();
        setSentTo(result.email);
      }
      else await signedIn(result);
    } catch (err) {
      setError((locale) => err instanceof ApiError ? err.messageFor(locale) : D.auth.generic[locale]);
      setTaken(isRegister && err instanceof ApiError && err.status === 400);
      // Ошибка остаётся объявленной через role=alert, но набор продолжается в поле, которое
      // человек может исправить, а не в нефокусируемом тексте сообщения.
      (isRegister ? emailInput.current : passwordInput.current)?.focus();
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) return (
    <div className="form narrow" data-testid="signup-sent">
      <h1>{D.auth.signupSentTitle[L]}</h1>
      <p>{D.auth.signupSentLead[L]} <b>{sentTo}</b>.</p>
      <p className="hint" style={{ textAlign: "left" }}>{D.auth.signupSentNote[L]}</p>
    </div>
  );

  return (
    <div className="form narrow">
      <h1>{isRegister ? D.auth.registerTitle[L] : D.auth.loginTitle[L]}</h1>
      <div className="sub">
        {isRegister ? D.auth.registerLead[L] : D.auth.loginLead[L]}
      </div>

      <form method="post" onSubmit={submit} noValidate>

      <label htmlFor="email">{D.auth.email[L]}</label>
      <input
        ref={emailInput}
        disabled={!hydrated}
        id="email"
        data-testid="auth-email"
        maxLength={200}
        name="email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => {
          clear();
          setEmail(e.target.value);
        }}
        placeholder="you@mail.ru"
      />

      <label htmlFor="password" style={{ marginTop: 12 }}>
        {D.auth.password[L]}
      </label>
      <PasswordInput
        ref={passwordInput}
        disabled={!hydrated}
        id="password"
        data-testid="auth-password"
        maxLength={200}
        name="password"
        autoComplete={isRegister ? "new-password" : "current-password"}
        value={password}
        onChange={(e) => {
          clear();
          setPassword(e.target.value);
        }}
        placeholder={D.auth.passwordPlaceholder[L]}
      />

      {isRegister && <label className="consent">
        <input ref={consentInput} type="checkbox" disabled={!hydrated || busy} checked={agreed}
          onChange={event => { clear(); setAgreed(event.target.checked); }} />
        <span>{D.auth.consentHead[L]}{" "}<Link href="/privacy" target="_blank" rel="noopener">{D.auth.consentPolicy[L]}</Link>{" "}
          {D.auth.consentAnd[L]}{" "}<Link href="/terms" target="_blank" rel="noopener">{D.auth.consentTerms[L]}</Link>.</span>
      </label>}

      <button className="btn wide" data-testid="auth-submit" style={{ marginTop: 14 }} disabled={busy || !hydrated}>
        {!hydrated
          ? D.auth.preparing[L]
          : busy
            ? D.auth.sending[L]
            : isRegister
              ? D.auth.createAccount[L]
              : D.auth.signIn[L]}
      </button>

      {error ? (
        <div className="err" role="alert" aria-live="assertive">
          {error}
        </div>
      ) : null}
      {taken && <p className="hint" style={{ textAlign: "left" }} data-testid="auth-taken">
        {D.auth.takenOffer[L]}{" "}
        <Link data-testid="auth-forgot" href={`/forgot?email=${encodeURIComponent(normalizeEmail(email))}`}>{D.auth.resetPassword[L]}</Link>
      </p>}
      </form>

      <GoogleSignIn key={`${L}-${mode}`} locale={L} mode={mode} consent={!isRegister || agreed}
        disabled={busy || !hydrated} onBusy={setBusy} onAuthenticated={signedIn} />

      <p className="hint">
        {isRegister ? (
          <>
            {D.auth.haveAccount[L]} <Link href={`/login${back}`}>{D.auth.signIn[L]}</Link>{" "}
            {D.auth.forgotQuestion[L]} <Link data-testid="register-forgot" href={`/forgot${email ? `?email=${encodeURIComponent(normalizeEmail(email))}` : ""}`}>{D.auth.restore[L]}</Link>
          </>
        ) : (
          <>
            {D.auth.noAccount[L]} <Link href={`/register${back}`}>{D.auth.register[L]}</Link>{" "}
            {D.auth.forgotQuestion[L]} <Link href="/forgot">{D.auth.restore[L]}</Link>
          </>
        )}
      </p>
    </div>
  );
}
