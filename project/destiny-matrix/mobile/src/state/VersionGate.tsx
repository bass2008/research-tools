import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useApp } from './AppState';
import { isRecord } from '../native/http';
import { nativeVersion, versionBelow } from '../native/updates';
import { fonts } from '../components/ui';
import { lux } from '../components/lux/palette';

type StoreVersion = { min: string; latest: string; url: string };
const isStoreVersion = (v: unknown): v is StoreVersion => isRecord(v) && typeof v.min === 'string' && typeof v.latest === 'string' && typeof v.url === 'string';
const KEY = 'arcana.update-banner';
const AGAIN_MS = 30 * 60 * 1000;

function dismissedOf(): string | null {
  try { return SecureStore.getItem(KEY); } catch { return null; }
}

// docs/mobile-requirements.md «Версии и обновления»: below the store's minimum the app stops at «Обновите приложение»,
// below its latest a banner offers the store until closed
export function VersionGate() {
  const { api, t } = useApp();
  const [known, setKnown] = useState<StoreVersion | null>(null);
  const [dismissed, setDismissed] = useState(dismissedOf);
  const last = useRef(0);
  useEffect(() => {
    const store = Constants.expoConfig?.extra?.store === 'rustore' ? 'rustore' : 'google';
    const check = () => {
      if (Date.now() - last.current < AGAIN_MS) return;
      last.current = Date.now();
      api(`/mobile/version?store=${store}`, isStoreVersion, { anonymous: true }).then(setKnown, () => { last.current = 0; });
    };
    check();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => sub.remove();
  }, [api]);
  if (!known) return null;
  const version = nativeVersion();
  const open = () => { if (known.url) void Linking.openURL(known.url); };
  if (versionBelow(version, known.min)) return <View testID="update-required" style={s.wall}>
    <Text accessibilityRole="header" style={s.title}>{t('Обновите приложение', 'Update the app')}</Text>
    <Text style={s.body}>{t(`Версия ${version} больше не поддерживается. Новая уже в магазине — после обновления всё сохранится.`,
      `Version ${version} is no longer supported. The new one is in the store; everything stays after the update.`)}</Text>
    {!!known.url && <Pressable testID="update-required-open" accessibilityRole="button" onPress={open} style={s.button}>
      <Text style={s.buttonText}>{t('Обновить', 'Update')}</Text></Pressable>}
  </View>;
  if (!versionBelow(version, known.latest) || dismissed === known.latest) return null;
  const close = () => { setDismissed(known.latest); try { SecureStore.setItem(KEY, known.latest); } catch { /* shown again next launch */ } };
  return <View testID="update-banner" style={s.banner}>
    <Text style={s.bannerText}>{t('Есть новая версия приложения', 'A new version of the app is out')}</Text>
    {!!known.url && <Pressable testID="update-banner-open" accessibilityRole="button" onPress={open} style={s.small}>
      <Text style={s.buttonText}>{t('Обновить', 'Update')}</Text></Pressable>}
    <Pressable testID="update-banner-close" accessibilityRole="button" accessibilityLabel={t('Закрыть', 'Close')} onPress={close} style={s.close}>
      <Text style={s.bannerText}>×</Text></Pressable>
  </View>;
}

const s = StyleSheet.create({
  wall: { ...StyleSheet.absoluteFill, zIndex: 100, elevation: 100, backgroundColor: '#0b3b3a', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 18 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, color: '#f3e7cd', textAlign: 'center' },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: '#d6e2dc', textAlign: 'center' },
  button: { minHeight: 52, paddingHorizontal: 32, borderRadius: 26, backgroundColor: lux.gold, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.bold, fontSize: 15, color: '#1b2536' },
  banner: { position: 'absolute', left: 12, right: 12, top: 52, zIndex: 90, elevation: 90, flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 12, borderRadius: 14, backgroundColor: '#0b3b3a' },
  bannerText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: '#f3e7cd' },
  small: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: lux.gold, alignItems: 'center', justifyContent: 'center' },
  close: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
});
