import { useEffect, useRef, useState } from 'react';
import { DeviceStorageError } from '../native/report';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { D } from '@/lib/i18n';
import { useApp } from '../state/AppState';
import { usePalette } from '../state/Design';
import { ApiError, isRecord } from '../native/http';
import { isSession, type Session } from '../native/contracts';
import { isVkChallenge, isVkConfig, requestVkCode } from '../native/vkSignIn';
import { fonts, styles } from './ui';
import { lux } from './lux/palette';

export interface VkIdSignInProps {
  next: string;
  disabled: boolean;
  run: (operation: () => Promise<void>) => Promise<void>;
  onAuthenticated: (session: Session) => Promise<void>;
}

export function VkLogo({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path fillRule="evenodd" clipRule="evenodd" fill="#0077FF" d="M4.2653 4.2653C3 5.5306 3 7.56707 3 11.64V12.36C3 16.4329 3 18.4694 4.2653 19.7347C5.5306 21 7.56706 21 11.64 21H12.36C16.4329 21 18.4694 21 19.7347 19.7347C21 18.4694 21 16.4329 21 12.36V11.64C21 7.56707 21 5.5306 19.7347 4.2653C18.4694 3 16.4329 3 12.36 3H11.64C7.56706 3 5.5306 3 4.2653 4.2653Z" />
    <Path fill="#FFFFFF" d="M12.6095 16C8.55576 16 6.09636 13.1823 6 8.5H8.05309C8.1171 11.9395 9.67903 13.397 10.8764 13.6967V8.5H12.8439V11.4683C13.9988 11.3401 15.2076 9.98991 15.614 8.5H17.5505C17.2406 10.3321 15.9246 11.6823 14.9948 12.2392C15.9253 12.6895 17.4225 13.8682 18 16H15.8714C15.4219 14.5749 14.321 13.4712 12.8446 13.3213V16H12.6095Z" />
  </Svg>;
}

// VK brand rules allow only #0077FF or white with this outline; the logo sits inside the button.
export function VkIdSignIn({ disabled, run, onAuthenticated, next }: VkIdSignInProps) {
  const { api, t, locale } = useApp(); const palette = usePalette();
  const [enabled, setEnabled] = useState(false), [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    api('/mobile/auth/vk/config', isVkConfig, { anonymous: true })
      .then(config => { if (mounted.current) setEnabled(config.enabled); }, () => {});
    return () => { mounted.current = false; };
  }, [api]);
  const flow = async (): Promise<void> => {
    setError('');
    try {
      const challenge = await api('/mobile/auth/vk/challenge', isVkChallenge, { method: 'POST', anonymous: true, body: {} });
      const code = await requestVkCode(challenge);
      if (!code || !mounted.current) return;
      const session = await api('/mobile/auth/vk', isSession, { method: 'POST', anonymous: true,
        body: { challenge: challenge.challenge, ...code } });
      await onAuthenticated(session);
    } catch (cause) {
      if (!mounted.current) return;
      // a new person or VK without email: the «Данные из VK ID» screen picks the address and the birth date
      if (cause instanceof ApiError && cause.status === 409 && isRecord(cause.data) && cause.data.code === 'vk_email_required'
        && typeof cause.data.ticket === 'string') {
        const text = (value: unknown) => typeof value === 'string' ? value : '';
        router.push({ pathname: '/vk-data', params: { ticket: cause.data.ticket, email: text(cause.data.email),
          birth: text(cause.data.birth), sex: text(cause.data.sex), next } } as never);
        return;
      }
      setError(cause instanceof ApiError || cause instanceof DeviceStorageError ? cause.message
        : t('Не получилось войти через VK ID. Попробуйте ещё раз.', 'VK ID sign-in did not work. Please try again.'));
    }
  };
  const start = () => run(flow);
  if (!enabled) return null;
  return <View style={{ gap: 10 }}>
    <Pressable testID="vk-sign-in" accessibilityRole="button" accessibilityLabel={D.auth.vkSignIn[locale]}
      accessibilityState={{ disabled }} disabled={disabled} onPress={() => { void start(); }}
      style={({ pressed }) => ({ height: 48, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)',
        backgroundColor: pressed ? '#ebecef' : '#ffffff', opacity: disabled ? 0.6 : 1,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 })}>
      <VkLogo size={28} />
      <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: '#000000' }}>{D.auth.vkSignIn[locale]}</Text>
    </Pressable>
    {!!error && <Text testID="vk-sign-in-error" accessibilityRole="alert" style={[styles.error, { color: palette.error }]}>{error}</Text>}
    <Text style={{ fontFamily: fonts.body, fontSize: 13, color: lux.muted, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 1 }}>
      {D.auth.vkOr[locale]}
    </Text>
  </View>;
}
