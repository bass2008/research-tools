"use client";

import { useEffect, useState } from "react";
import { ApiError, forLocale } from "@/lib/api";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { useMessage } from "@/lib/i18n/useMessage";
import { forLocale as matrixForLocale } from "@/lib/matrix";
import { VkLogo } from "./VkIdSignIn";
import { useLetterWait } from "./useLetterWait";
import { vkDestination, vkLoginQuery } from "@/lib/vkStep";
import { publicPath } from "@/lib/publicRouting";
import { applyVkDate } from "./applyVkDate";
import { AcceptNote } from "./AcceptNote";

function internal(value: string | null): string | null {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : null;
}

interface Offer { email: string | null; birth: string | null; sex: "m" | "f" | null }

// A new person picks the email here; a signed-in one without «Моя дата» sees the VK date alone.
export default function VkDataStep({ locale: L }: { locale: Locale }) {
  const { api } = forLocale(L);
  const [pending, setPending] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [useVk, setUseVk] = useState(true);
  const [email, setEmail] = useState("");
  const [save, setSave] = useState(true);
  const [create, setCreate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useMessage(L);
  const [next, setNext] = useState("/");
  const [from, setFrom] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const target = internal(params.get("next")) ?? "/", origin = internal(params.get("from"));
    setNext(target);
    setFrom(origin);
    (async () => {
      const parked = await api.vkPending().catch(() => /* quiet: the request reports itself (netwatch) */ null);
      if (parked?.pending) {
        setPending(true);
        setOffer({ email: parked.email, birth: parked.birth, sex: parked.sex });
        return;
      }
      const me = await api.me().catch(() => /* quiet: the request reports itself (netwatch) */ null);
      if (me?.vk?.birth && me.vk.sex) setOffer({ email: null, birth: me.vk.birth, sex: me.vk.sex });
      else window.location.replace(vkDestination(target, origin, L));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the date choice is applied where the link is opened, so this page only goes on
  useLetterWait(L, Boolean(sentTo), (reply) => window.location.assign(vkDestination(next, from, L, Boolean(reply.deletion))));

  const date = offer?.birth && offer.sex ? { birth: offer.birth, sex: offer.sex } : null;
  const chosen = pending ? (offer?.email && useVk ? offer.email : email.trim()) : "";

  const proceed = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || (pending && !chosen)) return;
    setBusy(true);
    setError(null);
    try {
      if (pending) {
        const result = await api.vkEmail(chosen, vkLoginQuery(from),
          { save_birth: Boolean(date && save), create_matrix: Boolean(date && create) });
        if ("verification_sent" in result) { setSentTo(result.email); setBusy(false); return; }
        if (result.deletion) { window.location.assign(vkDestination(next, from, L, true)); return; }
        // the ticket is spent and the session is open: a retry after a failed write only writes the date
        setPending(false);
      }
      if (date) await applyVkDate(L, date, { save, create });
      window.location.assign(vkDestination(next, from, L));
    } catch (err) {
      setError((locale) => err instanceof ApiError ? err.messageFor(locale) : D.auth.vkErrFailed[locale]);
      setBusy(false);
    }
  };

  if (!offer) return null;
  if (sentTo) return (
    <div className="form narrow" data-testid="vk-data">
      <h1>{D.auth.vkDataTitle[L]}</h1>
      <p data-testid="vk-email-sent">{D.auth.vkEmailSentLead[L]} <b>{sentTo}</b>. {D.auth.vkEmailSentNote[L]}</p>
    </div>
  );
  const sex = date?.sex === "f" ? D.auth.vkBirthWoman[L] : D.auth.vkBirthMan[L];
  return (
    <form className="form narrow" data-testid="vk-data" onSubmit={proceed} noValidate>
      <h1>{D.auth.vkDataTitle[L]}</h1>
      <div className="vk-email-note">
        <VkLogo />
        <div><b>{D.auth.vkEmailConfirmed[L]}</b>{pending && <><br />{offer.email ? D.auth.vkEmailChoose[L] : D.auth.vkEmailLead[L]}</>}</div>
      </div>
      {pending && offer.email && <label className="consent" data-testid="vk-email-choice-vk">
        <input type="radio" name="vk-email-choice" checked={useVk} onChange={() => { setError(null); setUseVk(true); }} />
        <span><b>{offer.email}</b> — {D.auth.vkEmailFromVk[L]}</span>
      </label>}
      {pending && offer.email && <label className="consent" data-testid="vk-email-choice-other">
        <input type="radio" name="vk-email-choice" checked={!useVk} onChange={() => { setError(null); setUseVk(false); }} />
        <span>{D.auth.vkEmailOther[L]}</span>
      </label>}
      {pending && (!offer.email || !useVk) && <>
        <label htmlFor="vk-email">{D.auth.email[L]}</label>
        <input id="vk-email" data-testid="vk-email-input" type="email" autoComplete="email" maxLength={200}
          value={email} onChange={(e) => { setError(null); setEmail(e.target.value); }} placeholder="you@mail.ru" />
      </>}
      {date && <>
        <p className="vk-data-lead">{D.auth.vkBirthOffer[L]} <b>{matrixForLocale(L).birthLabel(date.birth)} · {sex}</b></p>
        <label className="consent">
          <input type="checkbox" data-testid="vk-data-save" checked={save} disabled={busy}
            onChange={(e) => setSave(e.target.checked)} />
          <span>{D.auth.vkDataSave[L]}</span>
        </label>
        <label className="consent">
          <input type="checkbox" data-testid="vk-data-create" checked={create} disabled={busy}
            onChange={(e) => setCreate(e.target.checked)} />
          <span>{D.auth.vkDataCreate[L]}</span>
        </label>
      </>}
      <button className="btn wide" data-testid="vk-data-continue" style={{ marginTop: 16 }} disabled={busy || (pending && !chosen)}>
        {busy ? D.auth.sending[L] : D.auth.vkDataContinue[L]}
      </button>
      {pending && <AcceptNote locale={L} testId="vk-data-accept" />}
      {error && <div className="err" role="alert">{error}</div>}
      <p className="hint auth-links">
        {pending
          ? <a href={publicPath(from ?? "/login", L)} data-testid="vk-email-cancel">{D.auth.vkOtherWay[L]}</a>
          : <a href={vkDestination(next, from, L)} data-testid="vk-data-skip">{D.auth.vkDataSkip[L]}</a>}
      </p>
    </form>
  );
}
