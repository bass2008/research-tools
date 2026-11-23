"use client";

import { useEffect, useState } from "react";
import { ApiError, forLocale, type MeResponse } from "@/lib/api";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { useMessage } from "@/lib/i18n/useMessage";
import { ERRORS, VkLogo } from "./VkIdSignIn";

interface Props {
  locale: Locale;
  me: MeResponse | null;
  hasPassword: boolean;
  onChange: () => Promise<unknown>;
}

export default function VkProfileLink({ locale: L, me, hasPassword, onChange }: Props) {
  const { api } = forLocale(L);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useMessage(L);

  useEffect(() => {
    // a failed link from VK returns here with ?vkid=<API error code>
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

  const vk = me?.vk ?? null;
  if (!me || (!enabled && !vk && !error)) return null;

  const fail = (err: unknown) => setError((locale) => err instanceof ApiError ? err.messageFor(locale) : D.auth.vkErrFailed[locale]);
  const link = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { url } = await api.vkLinkStart(window.location.pathname + window.location.search);
      window.location.assign(url);
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  };
  const unlink = async () => {
    if (busy || !window.confirm(D.auth.vkUnlinkConfirm[L])) return;
    setBusy(true);
    setError(null);
    try {
      await api.vkUnlink();
      await onChange();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cabinet-profile-panel" data-testid="profile-vk">
      <h2>{D.auth.vkSocialTitle[L]}</h2>
      <div className="profile-row">
        <div className="vk-profile">
          {vk?.avatar
            ? <img className="vk-avatar" src={vk.avatar} alt="" width={36} height={36} referrerPolicy="no-referrer" />
            : <VkLogo />}
          <div>
            <strong>VK ID</strong>
            <p className="small" data-testid="profile-vk-state">
              {!vk ? D.auth.vkNotLinked[L] : vk.url
                ? <>{D.auth.vkLinkedAs[L]}{" "}<a href={vk.url} target="_blank" rel="noopener noreferrer" data-testid="profile-vk-page">
                    {vk.name ?? vk.url.replace("https://", "")}</a></>
                : vk.name ? <>{D.auth.vkLinkedAs[L]} {vk.name}</> : D.auth.vkLinked[L]}
            </p>
          </div>
        </div>
        {vk
          ? <button className="btn ghost sm" disabled={busy} onClick={() => void unlink()} data-testid="profile-vk-unlink">{D.auth.vkUnlinkAction[L]}</button>
          : enabled && <button className="btn ghost sm" disabled={busy} onClick={() => void link()} data-testid="profile-vk-link">{D.auth.vkLinkAction[L]}</button>}
      </div>
      {vk && !hasPassword && <p className="small profile-note">{D.auth.vkUnlinkNoPassword[L]}</p>}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
