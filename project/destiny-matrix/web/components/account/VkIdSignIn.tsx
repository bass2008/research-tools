"use client";

import { useEffect, useState } from "react";
import { ApiError, forLocale } from "@/lib/api";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { useMessage } from "@/lib/i18n/useMessage";

// The callback (app/api/_lib/vkAuth.ts) returns to the form with ?vkid=<API error code>.
export const ERRORS: Record<string, keyof typeof D.auth> = {
  vk_taken: "vkErrTaken",
  vk_invalid: "vkErrInvalid", vk_unavailable: "vkErrUnavailable",
  vk_password_only: "vkErrPasswordOnly", vk_other_link: "vkErrOtherLink", vk_disabled: "vkErrDisabled",
};

// what the VK ID SDK adds to the same authorize link for its Mail.ru button
const MAIL = "&provider=mail_ru&prompt=login";

export function VkLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fillRule="evenodd" clipRule="evenodd" fill="#0077FF" d="M4.2653 4.2653C3 5.5306 3 7.56707 3 11.64V12.36C3 16.4329 3 18.4694 4.2653 19.7347C5.5306 21 7.56706 21 11.64 21H12.36C16.4329 21 18.4694 21 19.7347 19.7347C21 18.4694 21 16.4329 21 12.36V11.64C21 7.56707 21 5.5306 19.7347 4.2653C18.4694 3 16.4329 3 12.36 3H11.64C7.56706 3 5.5306 3 4.2653 4.2653Z" />
        <path fill="#FFF" d="M12.6095 16C8.55576 16 6.09636 13.1823 6 8.5H8.05309C8.1171 11.9395 9.67903 13.397 10.8764 13.6967V8.5H12.8439V11.4683C13.9988 11.3401 15.2076 9.98991 15.614 8.5H17.5505C17.2406 10.3321 15.9246 11.6823 14.9948 12.2392C15.9253 12.6895 17.4225 13.8682 18 16H15.8714C15.4219 14.5749 14.321 13.4712 12.8446 13.3213V16H12.6095Z" />
    </svg>
  );
}

function MailLogo() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path fill="#07F" d="M17.61 14a3.61 3.61 0 0 1-7.22 0A3.61 3.61 0 0 1 14 10.39a3.62 3.62 0 0 1 3.61 3.6Zm-3.6-12C7.37 2 2 7.38 2 14a12.01 12.01 0 0 0 18.77 9.91l.03-.02L19.2 22l-.03.01A9.54 9.54 0 0 1 14 23.53a9.55 9.55 0 0 1 0-19.07 9.55 9.55 0 0 1 9.31 11.59c-.3 1.24-1.16 1.62-1.82 1.56-.65-.05-1.42-.51-1.43-1.66V14A6.08 6.08 0 0 0 14 7.93 6.08 6.08 0 0 0 7.93 14 6.08 6.08 0 0 0 14 20.07c1.62 0 3.15-.64 4.3-1.8a3.9 3.9 0 0 0 3 1.8l.32.01a4.08 4.08 0 0 0 2.44-.82 4.5 4.5 0 0 0 1.55-2.28l.13-.5v-.02A12 12 0 0 0 14 2Z" />
    </svg>
  );
}

interface Props {
  locale: Locale;
  disabled?: boolean;
  destination: (deletion: boolean) => string;
}

export default function VkIdSignIn({ locale: L, disabled, destination }: Props) {
  const { api } = forLocale(L);
  const [enabled, setEnabled] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [error, setError] = useMessage(L);

  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("vkid");
    if (code !== null) {
      const key = ERRORS[code] ?? "vkErrFailed";
      setError((locale) => (D.auth[key] as Record<Locale, string>)[locale]);
      url.searchParams.delete("vkid");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    let stopped = false;
    api.vkConfig().then((config) => { if (!stopped) setEnabled(config.enabled === true); }, () => {});
    // «Back» from the VK page may restore this page as it was left, pressed
    const restored = (event: PageTransitionEvent) => { if (event.persisted) setPressing(false); };
    window.addEventListener("pageshow", restored);
    return () => { stopped = true; window.removeEventListener("pageshow", restored); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a flow is taken on the press: each start replaces the flow cookie, and VK keeps its code 10 minutes
  const press = async (extra: string) => {
    setPressing(true);
    setError(null);
    try {
      const flow = await api.vkStart(destination(false), destination(true), window.location.pathname + window.location.search);
      window.location.assign(flow.url + extra);
    } catch (err) {
      setError((locale) => err instanceof ApiError ? err.messageFor(locale) : D.auth.vkErrFailed[locale]);
      setPressing(false);
    }
  };

  if (!enabled && !error) return null;
  return (
    <div data-testid="vk-signin">
      {enabled && <div className="vkid-row">
        <button type="button" className="vkid-btn" data-testid="vk-signin-vk" aria-label={D.auth.vkSignIn[L]}
          disabled={disabled || pressing} onClick={() => void press("")}>
          <VkLogo />
          <span>VK ID</span>
        </button>
        <button type="button" className="vkid-btn" data-testid="vk-signin-mail" aria-label={D.auth.mailSignIn[L]}
          disabled={disabled || pressing} onClick={() => void press(MAIL)}>
          <MailLogo />
          <span>Mail</span>
        </button>
      </div>}
      {error && <div className="err" role="alert" aria-live="assertive" data-testid="vk-signin-error">{error}</div>}
      {enabled && <div className="or-divider">{D.auth.vkOr[L]}</div>}
    </div>
  );
}
