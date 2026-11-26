import { useEffect, useRef, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { D } from '@/lib/i18n';
import { useApp } from '../state/AppState';
import { usePalette } from '../state/Design';
import { ApiError, isRecord } from '../native/http';
import { isSession } from '../native/contracts';
import { isVkChallenge, isVkConfig, requestVkCode } from '../native/vkSignIn';
import { isGoogleChallenge, NativeGoogleError, requestGoogleCredential } from '../native/googleSignIn';
import { useGoogleAvailable } from '../native/useGoogleAvailable';
import { VkLogo } from './VkIdSignIn';
import { GoogleLogo } from './GoogleLogo';
import { Action, fonts, styles } from './ui';
import { GoldText, LuxCard, Reveal } from './lux';
import { lux } from './lux/palette';

export interface VkProfile { name: string | null; url: string | null; avatar: string | null }

const text = (value: unknown) => typeof value === 'string' && value ? value : null;
export const vkProfileOf = (value: unknown): VkProfile | null =>
  isRecord(value) ? { name: text(value.name), url: text(value.url), avatar: text(value.avatar) } : null;
export interface GoogleProfile { email: string | null }
export const googleProfileOf = (value: unknown): GoogleProfile | null =>
  isRecord(value) && typeof value.linked_at === 'string' ? { email: text(value.email) } : null;

// «Способы входа» of the site's profile (web/components/account/VkProfileLink.tsx): VK ID is attached to the open
// account through the same VK window as the sign-in, the challenge carrying the account (api vk_id._link_from_cabinet)
// Google is linked from the open session too (api/app/google_sign_in.py link); it is offered only where the server
// allows it, not in Russia, while a linked one is shown and can be unlinked anywhere
export function VkProfileLink({ vk, google = null, onChange }: { vk: VkProfile | null; google?: GoogleProfile | null; hasPassword?: boolean; onChange: () => void }) {
  const { api, locale: L, t } = useApp(); const palette = usePalette();
  const [enabled, setEnabled] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const googleOn = useGoogleAvailable(true);
  const [googleBusy, setGoogleBusy] = useState(false), [googleError, setGoogleError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    api('/mobile/auth/vk/config', isVkConfig, { anonymous: true }).then(config => { if (mounted.current) setEnabled(config.enabled); }, () => {});
    return () => { mounted.current = false; };
  }, [api]);
  const showVk = enabled || !!vk || !!error, showGoogle = googleOn || !!google || !!googleError;
  if (!showVk && !showGoogle) return null;
  const googleFail = (cause: unknown) => {
    if (mounted.current) setGoogleError(cause instanceof ApiError ? cause.message : cause instanceof NativeGoogleError && cause.reason === 'unavailable'
      ? t('Для входа Google нужны сервисы Google Play.', 'Google Sign-In needs Google Play services.') : D.auth.googleErrFailed[L]);
  };
  const linkGoogle = async () => {
    if (googleBusy) return;
    setGoogleBusy(true); setGoogleError('');
    try {
      const challenge = await api('/mobile/auth/google/link/challenge', isGoogleChallenge, { method: 'POST', body: {} });
      const credential = await requestGoogleCredential(challenge);
      if (credential) {
        await api('/mobile/auth/google/link', isRecord, { method: 'POST', body: { credential, challenge: challenge.challenge } });
        onChange();
      }
    // the account may have changed meanwhile (a link from the site): show it as it is (audit 24.11 T6)
    } catch (cause) { googleFail(cause); onChange(); } finally { if (mounted.current) setGoogleBusy(false); }
  };
  const unlinkGoogle = () => Alert.alert(D.auth.googleUnlinkConfirm[L], undefined, [
    { text: t('Отмена', 'Cancel'), style: 'cancel' },
    { text: D.auth.vkUnlinkAction[L], style: 'destructive', onPress: async () => {
      setGoogleBusy(true); setGoogleError('');
      try { await api('/mobile/auth/google/link', isRecord, { method: 'DELETE' }); onChange(); }
      catch (cause) { googleFail(cause); } finally { if (mounted.current) setGoogleBusy(false); }
    } },
  ]);
  const fail = (cause: unknown) => { if (mounted.current) setError(cause instanceof ApiError ? cause.message : D.auth.vkErrFailed[L]); };
  const link = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const challenge = await api('/mobile/auth/vk/link', isVkChallenge, { method: 'POST', body: {} });
      const code = await requestVkCode(challenge);
      if (code) {
        await api('/mobile/auth/vk', isSession, { method: 'POST', anonymous: true, body: { challenge: challenge.challenge, ...code } });
        onChange();
      }
    } catch (cause) { fail(cause); } finally { if (mounted.current) setBusy(false); }
  };
  const unlink = () => Alert.alert(D.auth.vkUnlinkConfirm[L], undefined, [
    { text: t('Отмена', 'Cancel'), style: 'cancel' },
    { text: D.auth.vkUnlinkAction[L], style: 'destructive', onPress: async () => {
      setBusy(true); setError('');
      try { await api('/mobile/auth/vk/link', isRecord, { method: 'DELETE' }); onChange(); }
      catch (cause) { fail(cause); } finally { if (mounted.current) setBusy(false); }
    } },
  ]);
  const page = vk?.url;
  return <Reveal><LuxCard>
    <GoldText style={s.heading}>{D.auth.signInMethodsTitle[L]}</GoldText>
    {showVk && <>
    <View testID="profile-vk" style={s.row}>
      {vk?.avatar ? <Image source={{ uri: vk.avatar }} style={s.avatar} /> : <VkLogo size={36} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.name}>VK ID</Text>
        <Text testID="profile-vk-state" style={s.state}>
          {!vk ? D.auth.vkNotLinked[L] : page
            ? <>{`${D.auth.vkLinkedAs[L]} `}<Text testID="profile-vk-page" accessibilityRole="link" style={{ color: palette.accent }}
                onPress={() => { void WebBrowser.openBrowserAsync(page); }}>{vk.name ?? page.replace('https://', '')}</Text></>
            : vk.name ? `${D.auth.vkLinkedAs[L]} ${vk.name}` : D.auth.vkLinked[L]}
        </Text>
      </View>
    </View>
    {vk ? <Action secondary testID="profile-vk-unlink" disabled={busy} title={D.auth.vkUnlinkAction[L]} onPress={unlink} />
      : enabled && <Action secondary testID="profile-vk-link" disabled={busy} title={D.auth.vkLinkAction[L]} onPress={link} />}
    {!!error && <Text testID="profile-vk-error" accessibilityRole="alert" style={[styles.error, { color: palette.error }]}>{error}</Text>}
    </>}
    {showGoogle && <>
      <View testID="profile-google" style={[s.row, showVk && s.next]}>
        <GoogleLogo size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.name}>Google</Text>
          <Text testID="profile-google-state" style={s.state}>
            {!google ? D.auth.googleNotLinked[L] : google.email ? `${D.auth.googleLinkedAs[L]} ${google.email}` : D.auth.googleLinked[L]}
          </Text>
        </View>
      </View>
      {google ? <Action secondary testID="profile-google-unlink" disabled={googleBusy} title={D.auth.vkUnlinkAction[L]} onPress={unlinkGoogle} />
        : googleOn && <Action secondary testID="profile-google-link" disabled={googleBusy} title={D.auth.vkLinkAction[L]} onPress={() => { void linkGoogle(); }} />}
      {!!googleError && <Text testID="profile-google-error" accessibilityRole="alert" style={[styles.error, { color: palette.error }]}>{googleError}</Text>}
    </>}
  </LuxCard></Reveal>;
}

const s = StyleSheet.create({
  heading: { fontSize: 27, lineHeight: 33 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  next: { marginTop: 6, paddingTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(0,0,0,0.14)' },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: lux.ink },
  state: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: lux.muted },
});
