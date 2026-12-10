import { useEffect, useRef, useState } from 'react';
import { DeviceStorageError } from '../native/report';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { D } from '@/lib/i18n';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { useApp } from '../state/AppState';
import { isSession, type Session } from '../native/contracts';
import { ApiError, isRecord } from '../native/http';
import { safeAuthReturn } from '../native/authReturn';
import { Action, Body, Field, Page, fonts, styles } from '../components/ui';
import { lux } from '../components/lux/palette';
import { LuxCard } from '../components/lux';
import { AcceptNote } from '../components/AcceptNote';
import { useLetterWait } from '../native/useLetterWait';
import { useVkDate } from '../native/useVkDate';
import { trackAuth } from '../native/analytics';

const isSentOrSession = (v: unknown): v is Session | { verification_sent: true; email: string; wait?: string; new_account?: boolean } =>
  isSession(v) || (isRecord(v) && v.verification_sent === true && typeof v.email === 'string');

function Box({ testID, checked, disabled, label, radio = false, onPress }: {
  testID: string; checked: boolean; disabled?: boolean; label: string; radio?: boolean; onPress: () => void;
}) {
  return <Pressable testID={testID} accessibilityRole={radio ? 'radio' : 'checkbox'} accessibilityState={radio ? { selected: checked } : { checked, disabled }}
    disabled={disabled} onPress={onPress} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', opacity: disabled ? 0.5 : 1 }}>
    <View style={{ width: 22, height: 22, marginTop: 1, borderRadius: radio ? 11 : 5, borderWidth: 1.5, borderColor: checked ? lux.teal : lux.muted,
      backgroundColor: checked && !radio ? lux.teal : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {checked && (radio ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: lux.teal }} />
        : <Text style={{ color: '#fff', fontFamily: fonts.bold, fontSize: 14, lineHeight: 16 }}>✓</Text>)}
    </View>
    <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: lux.ink }}>{label}</Text>
  </Pressable>;
}

// A ticket means a new person: the email choice comes first; without one only the VK date is offered.
export default function VkData() {
  const { api, locale, authenticate } = useApp();
  const params = useLocalSearchParams<{ ticket?: string; email?: string; birth?: string; sex?: string; next?: string }>();
  const next = safeAuthReturn(params.next);
  const ticket = params.ticket || null;
  const vkEmail = params.email || null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.birth ?? '') && (params.sex === 'm' || params.sex === 'f')
    ? { birth: params.birth!, sex: params.sex as 'm' | 'f' } : null;
  const [useVk, setUseVk] = useState(true), [email, setEmail] = useState('');
  const [save, setSave] = useState(true), [create, setCreate] = useState(true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sentTo, setSentTo] = useState<string | null>(null);
  const [waitKey, setWaitKey] = useState<string | null>(null);
  // the date choice is applied where the link is opened, so this screen only goes on
  // the letter to a new address opens the account: the reply that sent it said so (api vk_id provide_email)
  const fresh = useRef(false);
  useLetterWait(waitKey, async reply => { await authenticate(reply); trackAuth('vk', reply, fresh.current); router.dismissTo((reply.deletion ? '/settings' : next) as Href); });
  const applyDate = useVkDate();
  const leave = () => router.dismissTo(next as Href);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!ticket && !date) leave(); }, []);
  const fail = (cause: unknown) => { setError(cause instanceof ApiError || cause instanceof DeviceStorageError ? cause.message : D.auth.vkErrFailed[locale]); setBusy(false); };
  const keep = () => { if (date && (save || create)) applyDate({ date, save, create, then: leave, fail }); else leave(); };
  if (!ticket && !date) return null;
  const chosen = ticket ? (vkEmail && useVk ? vkEmail : email.trim()) : '';
  const proceed = async () => {
    if (busy || (ticket && !chosen)) return;
    setBusy(true); setError('');
    try {
      if (!ticket) { keep(); return; }
      const reply = await api('/mobile/auth/vk/email', isSentOrSession, { method: 'POST', anonymous: true, body: { ticket, email: chosen,
        save_birth: !!date && save, create_matrix: !!date && create } });
      if ('verification_sent' in reply) { fresh.current = reply.new_account === true; setSentTo(reply.email); setWaitKey(typeof reply.wait === 'string' ? reply.wait : null); setBusy(false); return; }
      await authenticate(reply);
      trackAuth('vk', reply);
      if (reply.deletion) { router.dismissTo('/settings'); return; }
      keep();
    } catch (cause) {
      setError(cause instanceof ApiError || cause instanceof DeviceStorageError ? cause.message : D.auth.vkErrFailed[locale]);
      setBusy(false);
    }
  };
  const sex = date?.sex === 'f' ? D.auth.vkBirthWoman[locale] : D.auth.vkBirthMan[locale];
  return <Page newReading={false} title={D.auth.vkDataTitle[locale]}><LuxCard style={{ gap: 16 }}>
    {sentTo ? <Body>{D.auth.vkEmailSentLead[locale]} <Text style={{ fontFamily: fonts.bold }}>{sentTo}</Text>. {D.auth.vkEmailSentNote[locale]}</Body> : <>
      <Body>{D.auth.vkEmailConfirmed[locale]}{ticket ? `. ${vkEmail ? D.auth.vkEmailChoose[locale] : D.auth.vkEmailLead[locale]}` : ''}</Body>
      {ticket && vkEmail && <Box testID="vk-email-choice-vk" radio checked={useVk} label={`${vkEmail} — ${D.auth.vkEmailFromVk[locale]}`} onPress={() => setUseVk(true)} />}
      {ticket && vkEmail && <Box testID="vk-email-choice-other" radio checked={!useVk} label={D.auth.vkEmailOther[locale]} onPress={() => setUseVk(false)} />}
      {ticket && (!vkEmail || !useVk) && <Field label={D.auth.email[locale]} testID="vk-email-input" value={email}
        onChangeText={value => { setError(''); setEmail(value); }} editable={!busy} autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" autoComplete="email" maxLength={200} />}
      {date && <>
        <Body>{D.auth.vkBirthOffer[locale]} <Text style={{ fontFamily: fonts.bold }}>{matrixForLocale(locale).birthLabel(date.birth)} · {sex}</Text></Body>
        <Box testID="vk-data-save" checked={save} disabled={busy} label={D.auth.vkDataSave[locale]}
          onPress={() => setSave(!save)} />
        <Box testID="vk-data-create" checked={create} disabled={busy} label={D.auth.vkDataCreate[locale]}
          onPress={() => setCreate(!create)} />
      </>}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Action testID="vk-data-continue" title={D.auth.vkDataContinue[locale]} disabled={busy || (!!ticket && !chosen)} onPress={() => { void proceed(); }} />
      {ticket && <AcceptNote testID="vk-data-accept" locale={locale} />}
      {!ticket && <Action testID="vk-data-skip" secondary title={D.auth.vkDataSkip[locale]} disabled={busy} onPress={leave} />}
    </>}
  </LuxCard></Page>;
}
