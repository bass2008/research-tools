"use client";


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
import VkIdSignIn from "./VkIdSignIn";
import { AcceptNote } from "./AcceptNote";
import { useLetterWait } from "./useLetterWait";
import { afterSignIn } from "@/lib/afterSignIn";
import PasswordInput from "@/components/ui/PasswordInput";
import { holdPair, restoreHeldPair } from "@/lib/storage";

export const forLocale = localized((L: Locale) => {
  const { api } = localizedApi(L);
  const { emailError, normalizeEmail } = localizedEmail(L);
  const { refreshSession } = localizedUseSession(L);

  return { api, emailError, normalizeEmail, refreshSession };
});

export default function AuthForm({ locale: requestedLocale, ...localeProps }: ({ mode: "login" | "register" }) & { locale?: Locale }) {
  const activeLocale = useLocale();
  const L = requestedLocale ?? activeLocale;
  const { mode } = localeProps;
  const { api, emailError, normalizeEmail, refreshSession } = forLocale(L);

  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // where to go after signing in travels between the two forms
  const [back, setBack] = useState("");
  useEffect(() => setBack(window.location.search), []);
  const [error, setError] = useMessage(L);
  const emailInput = useRef<HTMLInputElement | null>(null);
  const passwordInput = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  // registration: the account waits for the link sent to this address; or the address is already taken
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentByGoogle, setSentByGoogle] = useState(false);
  const [taken, setTaken] = useState(false);
  const hydrated = useHydrated();

  const isRegister = mode === "register";
  // Сообщение о проверке поля гасим на первом же изменении: иначе форма продолжает требовать
  // то, что человек уже сделал.
  const clear = () => { setError(null); setTaken(false); };

  async function signedIn(result: AuthResponse) {
    await refreshSession();
    router.replace(afterSignIn(window.location.search, L, Boolean(result.deletion)));
  }

  // the registration letter opened anywhere signs this page in too, as its own link does (ConfirmOperation)
  useLetterWait(L, Boolean(sentTo), async (reply) => {
    await refreshSession();
    restoreHeldPair();
    router.replace(afterSignIn(window.location.search, L, Boolean(reply.deletion)));
  });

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
      <p className="hint" style={{ textAlign: "left" }}>{(sentByGoogle ? D.auth.googleSentNote : D.auth.signupSentNote)[L]}</p>
    </div>
  );

  return (
    <div className="form narrow">
      <h1 className="auth-title">{isRegister ? D.auth.registerTitle[L] : D.auth.loginTitle[L]}</h1>

      <GoogleSignIn key={`${L}-${mode}`} locale={L} mode={mode}
        disabled={busy || !hydrated} onBusy={setBusy} onAuthenticated={signedIn}
        onLetterSent={(address) => {
          // the letter's tab saves the couple, as after a registration letter (ConfirmOperation restores it)
          if (new URLSearchParams(window.location.search).get("return") === "pair") holdPair();
          setSentByGoogle(true); setSentTo(address);
        }} />

      <VkIdSignIn locale={L} disabled={busy || !hydrated}
        destination={(deletion) => afterSignIn(window.location.search, L, deletion)} />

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


      <button className="btn wide" data-testid="auth-submit" style={{ marginTop: 14 }} disabled={busy || !hydrated}>
        {!hydrated
          ? D.auth.preparing[L]
          : busy
            ? D.auth.sending[L]
            : isRegister
              ? D.auth.createAccount[L]
              : D.auth.signIn[L]}
      </button>
      <AcceptNote locale={L} testId="auth-accept" />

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

      <p className="hint auth-links">
        {isRegister ? (
          <>
            {D.auth.haveAccount[L]} <Link href={`/login${back}`}>{D.auth.signIn[L]}</Link><br />
            {D.auth.forgotQuestion[L]} <Link data-testid="register-forgot" href={`/forgot${email ? `?email=${encodeURIComponent(normalizeEmail(email))}` : ""}`}>{D.auth.restore[L]}</Link>
          </>
        ) : (
          <>
            {D.auth.noAccount[L]} <Link href={`/register${back}`}>{D.auth.register[L]}</Link><br />
            {D.auth.forgotQuestion[L]} <Link href="/forgot">{D.auth.restore[L]}</Link>
          </>
        )}
      </p>
    </div>
  );
}
