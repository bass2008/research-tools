"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, forLocale, type VkStart } from "@/lib/api";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { useMessage } from "@/lib/i18n/useMessage";

// The callback (app/api/_lib/vkAuth.ts) returns to the form with ?vkid=<API error code>.
export const ERRORS: Record<string, keyof typeof D.auth> = {
  vk_taken: "vkErrTaken",
  vk_invalid: "vkErrInvalid", vk_unavailable: "vkErrUnavailable",
  vk_password_only: "vkErrPasswordOnly", vk_other_link: "vkErrOtherLink", vk_disabled: "vkErrDisabled",
};

// The SDK posts its own statistics to VK and does not handle a refusal: CORS on localhost, an ad
// blocker in production. A failed statistics request answers empty instead of an error in the console.
const VK_STATS = /^https:\/\/(id|api)\.vk\.ru\/(stat_events_vkid_sdk|vkid_sdk_get_config|method\/statEvents\.addVKID)\b/;
let quiet = false;

export function quietVkStats(): void {
  if (quiet || typeof window === "undefined") return;
  quiet = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!VK_STATS.test(url)) return original(input, init);
    try {
      return await original(input, init);
    } catch {
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    }
  };
}

// The API keeps a flow for 10 minutes; the button gets a fresh one before that.
const REFRESH_MS = 9 * 60 * 1000;

// Each start replaces the flow cookie, so the page keeps one flow: StrictMode mounts the button twice.
let shared: { key: string; at: number; flow: Promise<VkStart> } | null = null;

function flowFor(start: () => Promise<VkStart>, key: string, fresh = false): Promise<VkStart> {
  if (fresh || !shared || shared.key !== key || Date.now() - shared.at > REFRESH_MS) {
    const flow = start();
    shared = { key, at: Date.now(), flow };
    flow.catch(() => { if (shared?.flow === flow) shared = null; });
  }
  return shared.flow;
}

export function VkLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fillRule="evenodd" clipRule="evenodd" fill="#0077FF" d="M4.2653 4.2653C3 5.5306 3 7.56707 3 11.64V12.36C3 16.4329 3 18.4694 4.2653 19.7347C5.5306 21 7.56706 21 11.64 21H12.36C16.4329 21 18.4694 21 19.7347 19.7347C21 18.4694 21 16.4329 21 12.36V11.64C21 7.56707 21 5.5306 19.7347 4.2653C18.4694 3 16.4329 3 12.36 3H11.64C7.56706 3 5.5306 3 4.2653 4.2653Z" />
        <path fill="#FFF" d="M12.6095 16C8.55576 16 6.09636 13.1823 6 8.5H8.05309C8.1171 11.9395 9.67903 13.397 10.8764 13.6967V8.5H12.8439V11.4683C13.9988 11.3401 15.2076 9.98991 15.614 8.5H17.5505C17.2406 10.3321 15.9246 11.6823 14.9948 12.2392C15.9253 12.6895 17.4225 13.8682 18 16H15.8714C15.4219 14.5749 14.321 13.4712 12.8446 13.3213V16H12.6095Z" />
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
  // the plain link to VK when the SDK itself could not load
  const [fallback, setFallback] = useState<string | null>(null);
  const [error, setError] = useMessage(L);
  const box = useRef<HTMLDivElement>(null);
  const mailBox = useRef<HTMLDivElement>(null);
  const target = useRef(destination); target.current = destination;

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
    return () => { stopped = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const container = box.current, mailContainer = mailBox.current;
    if (!enabled || !container || !mailContainer) return;
    let stopped = false, timer = 0;
    let widget: { close: () => void } | null = null, mail: { close: () => void } | null = null;
    const from = window.location.pathname + window.location.search;
    const back = target.current(false), deletion = target.current(true);
    const begin = async (fresh: boolean) => {
      const flow = await flowFor(() => api.vkStart(back, deletion, from), `${L}|${back}|${deletion}|${from}`, fresh);
      if (stopped) return;
      setFallback((shown) => shown === null ? null : flow.url);
      timer = window.setTimeout(() => void begin(true).catch(() => {}), REFRESH_MS);
      let VKID: typeof import("@vkid/sdk");
      try {
        VKID = await import("@vkid/sdk");
      } catch {
        if (!stopped) setFallback(flow.url);
        return;
      }
      if (stopped) return;
      const { params } = flow;
      const config = { app: Number(params.client_id), redirectUrl: params.redirect_uri, state: params.state,
        codeChallenge: params.code_challenge, scope: params.scope,
        mode: VKID.ConfigAuthMode.Redirect, responseMode: VKID.ConfigResponseMode.Redirect };
      if (widget) {
        VKID.Config.update(config);
        return;
      }
      quietVkStats();
      VKID.Config.init(config);
      const look = { scheme: VKID.Scheme.LIGHT, lang: L === "en" ? VKID.Languages.ENG : VKID.Languages.RUS };
      // Mail.ru is a separate widget on the page: inside the One Tap frame (a signed-in VK user) it comes
      // with a caption our styles cannot reach
      widget = new VKID.OneTap().render({ container, ...look, skin: VKID.OneTapSkin.Secondary,
        styles: { height: 48, borderRadius: 12 }, showAlternativeLogin: false, oauthList: [] });
      mail = new VKID.OAuthList().render({ container: mailContainer, ...look, styles: { height: 48, borderRadius: 12 },
        oauthList: [VKID.OAuthName.MAIL] });
    };
    // preparing on render is not the person's action: a refusal here only swaps the widget for the
    // plain button, which prepares the flow again when pressed and reports errors then
    begin(false).catch(() => { if (!stopped) setFallback(""); });
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      widget?.close();
      mail?.close();
      container.replaceChildren();
      mailContainer.replaceChildren();
    };
  }, [enabled, L, api, setError]);

  const [pressing, setPressing] = useState(false);
  const pressFallback = async () => {
    if (fallback) { window.location.assign(fallback); return; }
    setPressing(true);
    setError(null);
    try {
      const flow = await api.vkStart(target.current(false), target.current(true), window.location.pathname + window.location.search);
      window.location.assign(flow.url);
    } catch (err) {
      setError((locale) => err instanceof ApiError ? err.messageFor(locale) : D.auth.vkErrFailed[locale]);
      setPressing(false);
    }
  };

  if (!enabled && !error) return null;
  return (
    <div data-testid="vk-signin">
      {enabled && fallback === null && <div className="vkid-stack" style={disabled ? { pointerEvents: "none", opacity: 0.6 } : undefined}>
        <div ref={box} data-testid="vk-signin-sdk" className="vkid-sdk" />
        <div ref={mailBox} data-testid="vk-signin-mail" className="vkid-sdk" />
      </div>}
      {enabled && fallback !== null && <button type="button" className="vkid-btn" data-testid="vk-signin-button"
        disabled={disabled || pressing} onClick={() => void pressFallback()}>
        <VkLogo />
        <span>{D.auth.vkSignIn[L]}</span>
      </button>}
      {error && <div className="err" role="alert" aria-live="assertive" data-testid="vk-signin-error">{error}</div>}
      {enabled && <div className="or-divider">{D.auth.vkOr[L]}</div>}
    </div>
  );
}
