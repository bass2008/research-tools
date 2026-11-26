"use client";

import { useEffect, useState } from "react";
import { forLocale, type MeResponse } from "@/lib/api";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import GoogleProfileLink from "./GoogleProfileLink";
import VkProfileLink from "./VkProfileLink";

interface Props {
  locale: Locale;
  me: MeResponse | null;
  onChange: () => Promise<unknown>;
}

// «Способы входа»: VK ID and Google. Google is offered only where the server allows it (not in Russia),
// a linked one is shown and can be unlinked anywhere.
export default function SignInMethods({ locale: L, me, onChange }: Props) {
  const { api } = forLocale(L);
  const [vk, setVk] = useState(false);
  const [google, setGoogle] = useState(false);
  const [vkReturn, setVkReturn] = useState(false);

  useEffect(() => {
    setVkReturn(new URL(window.location.href).searchParams.has("vkid"));
    let stopped = false;
    api.vkConfig().then((config) => { if (!stopped) setVk(config.enabled === true); }, () => {});
    api.googleConfig().then((config) => { if (!stopped) setGoogle(config.enabled === true && !!config.client_id); }, () => {});
    return () => { stopped = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!me) return null;
  const linked = !!me.vk || !!me.google_profile;
  if (!vk && !google && !linked && !vkReturn) return null;

  return (
    <div className="cabinet-profile-panel" data-testid="profile-sign-in-methods">
      <h2>{D.auth.signInMethodsTitle[L]}</h2>
      <VkProfileLink locale={L} me={me} enabled={vk} onChange={onChange} />
      <GoogleProfileLink locale={L} me={me} enabled={google} onChange={onChange} />
    </div>
  );
}
