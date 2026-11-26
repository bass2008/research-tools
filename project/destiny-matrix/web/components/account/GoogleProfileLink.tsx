"use client";

import { useEffect, useState } from "react";
import { ApiError, forLocale, type MeResponse } from "@/lib/api";
import { refreshSession } from "./useSession";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { useMessage } from "@/lib/i18n/useMessage";

interface Props {
  locale: Locale;
  me: MeResponse | null;
  enabled: boolean;
  onChange: () => Promise<unknown>;
}

export function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M21.6 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.4a4.62 4.62 0 0 1-2 3.03v2.5h3.24c1.9-1.75 2.96-4.33 2.96-7.34Z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.98-.9 6.64-2.43l-3.24-2.5c-.9.6-2.05.95-3.4.95-2.6 0-4.81-1.76-5.6-4.12H3.06v2.58A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.52H3.06a10 10 0 0 0 0 8.96L6.4 13.9Z" />
      <path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.94 5.52L6.4 10.1C7.19 7.74 9.4 5.98 12 5.98Z" />
    </svg>
  );
}

const ERRORS: Record<string, keyof typeof D.auth> = {
  google_taken: "googleErrTaken", google_other_link: "googleErrOtherLink", google_region_unavailable: "googleErrRegion",
};

// one row of «Способы входа» (SignInMethods.tsx): «Привязать» as VK ID's, Google's account choice opens in its window
// and returns to /api/auth/google/callback (app/api/_lib/googleAuth.ts)
export default function GoogleProfileLink({ locale: L, me, enabled, onChange }: Props) {
  const { api } = forLocale(L);
  const google = me?.google_profile ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useMessage(L);
  const fail = (err: unknown) => setError((locale) => err instanceof ApiError ? err.messageFor(locale) : D.auth.googleErrFailed[locale]);
  // the account may have changed meanwhile (another tab linked, unlinked or signed in as someone else): show it as it is
  const resync = () => { void refreshSession(L, true, true).then(() => onChange()); };

  useEffect(() => {
    // a failed link from Google returns here with ?google=<API error code>
    const url = new URL(window.location.href);
    const code = url.searchParams.get("google");
    if (code !== null) {
      const key = ERRORS[code] ?? "googleErrFailed";
      setError((locale) => (D.auth[key] as Record<Locale, string>)[locale]);
      url.searchParams.delete("google");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!me || (!google && !enabled && !error)) return null;

  const link = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { url } = await api.googleLinkStart(window.location.pathname + window.location.search);
      window.location.assign(url);
    } catch (err) {
      fail(err);
      resync();
      setBusy(false);
    }
  };

  const unlink = async () => {
    if (busy || !window.confirm(D.auth.googleUnlinkConfirm[L])) return;
    setBusy(true);
    setError(null);
    try {
      // the server unlinks only the account this page shows (audit 24.11 T4)
      await api.googleUnlink(me.user.id);
      await onChange();
    } catch (err) {
      fail(err);
      resync();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sign-in-method" data-testid="profile-google">
      <div className="profile-row">
        <div className="vk-profile">
          <GoogleLogo />
          <div>
            <strong>Google</strong>
            <p className="small" data-testid="profile-google-state">
              {!google ? D.auth.googleNotLinked[L]
                : google.email ? <>{D.auth.googleLinkedAs[L]} {google.email}</> : D.auth.googleLinked[L]}
            </p>
          </div>
        </div>
        {google
          ? <button className="btn ghost sm" disabled={busy} onClick={() => void unlink()} data-testid="profile-google-unlink">{D.auth.vkUnlinkAction[L]}</button>
          : enabled && <button className="btn ghost sm" disabled={busy} onClick={() => void link()} data-testid="profile-google-link">{D.auth.vkLinkAction[L]}</button>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
