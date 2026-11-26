"use client";

import Script from "next/script";
import { useState } from "react";
import { ApiError, forLocale, type MeResponse } from "@/lib/api";
import { useGoogleButton } from "./useGoogleButton";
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

// one row of «Способы входа» (SignInMethods.tsx): Google is linked from the open session with the official GIS button
export default function GoogleProfileLink({ locale: L, me, enabled, onChange }: Props) {
  const { api } = forLocale(L);
  const google = me?.google_profile ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useMessage(L);
  const fail = (err: unknown) => setError((locale) => err instanceof ApiError ? err.messageFor(locale) : D.auth.googleErrFailed[locale]);
  // the account may have changed meanwhile (another tab linked, unlinked or signed in as someone else): show it as it is
  const resync = () => { void refreshSession(L, true, true).then(() => onChange()); };

  const button = useGoogleButton({
    locale: L, mode: "link", active: enabled && !google,
    issue: () => api.googleLinkChallenge(),
    onCredential: (credential, challenge) => {
      setBusy(true);
      setError(null);
      api.googleLink(credential, challenge)
        .then(() => onChange())
        .catch((err) => { fail(err); button.reset(); resync(); })
        .finally(() => setBusy(false));
    },
    onFailure: () => fail(null),
  });

  if (!me || (!google && !enabled)) return null;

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
          : <>
              <Script id="google-identity-services" src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
                onReady={button.ready} onError={() => fail(null)} />
              <div ref={button.element} data-testid="profile-google-link" aria-busy={busy}
                style={busy ? { pointerEvents: "none", opacity: 0.6 } : undefined} />
            </>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
