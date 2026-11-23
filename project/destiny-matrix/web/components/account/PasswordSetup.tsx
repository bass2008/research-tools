"use client";

import { useState } from "react";
import { ApiError, forLocale, type MeResponse } from "@/lib/api";
import type { Lang } from "@/lib/i18n/lang";

export type SignInVia = "vk" | "google" | null;

export function passwordlessVia(me: MeResponse | null | undefined): SignInVia {
  return me?.vk ? "vk" : me?.google ? "google" : null;
}

// Accounts opened with VK ID or Google establish a password through the existing email reset flow.
export default function PasswordSetup({ email, locale, via }: { email: string; locale: Lang; via: SignInVia }) {
  const en = locale === "en", { api } = forLocale(locale);
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState("");
  async function send() {
    if (busy) return;
    setBusy(true); setError("");
    try { await api.resetRequest(email); setSent(true); }
    catch (cause) { setError(cause instanceof ApiError ? cause.messageFor(locale) : en ? "Please try again." : "Попробуйте ещё раз."); }
    finally { setBusy(false); }
  }
  return <div className="profile-setup" data-testid="password-setup">
    <p>{via === "vk"
      ? en ? "This account uses VK ID and has no password yet. Set a password by email before changing your email address or requesting account deletion. VK ID sign-in will remain available."
        : "В этом аккаунте используется вход через VK ID, пароль ещё не установлен. Создайте пароль по ссылке из письма, чтобы изменить почту или запросить удаление аккаунта. Вход через VK ID сохранится."
      : via === "google"
        ? en ? "This account uses Google and has no password yet. Set a password by email before changing your email address or requesting account deletion. Google sign-in will remain available."
          : "В этом аккаунте используется вход Google, пароль ещё не установлен. Создайте пароль по ссылке из письма, чтобы изменить почту или запросить удаление аккаунта. Вход Google сохранится."
        : en ? "This account has no password yet. Set a password by email to sign in, change your email address or request account deletion."
          : "У аккаунта пока нет пароля. Создайте пароль по ссылке из письма, чтобы входить, изменить почту или запросить удаление аккаунта."}</p>
    {sent ? <p role="status">{en ? `Check ${email} for a link to set your password, then return to your account.`
      : `Проверьте ${email}: в письме будет ссылка для установки пароля. После этого вернитесь в аккаунт.`}</p>
      : <button className="btn ghost" type="button" onClick={() => void send()} disabled={busy}>
        {busy ? "…" : en ? "Email a password setup link" : "Получить ссылку для установки пароля"}</button>}
    {error && <p className="err" role="alert">{error}</p>}
  </div>;
}
