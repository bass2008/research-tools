import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../state/AppState';
import { isSession, type Session } from '../native/contracts';
import { authHref, safeAuthReturn } from '../native/authReturn';
import { isRecord } from '../native/http';

// registration without a purchase answers with the letter it sent, not with a session
const isSignup = (v: unknown): v is Session | { verification_sent: true; email: string } =>
  isSession(v) || (isRecord(v) && v.verification_sent === true && typeof v.email === 'string');
import { Action, Body, Field, Page , fonts, styles } from './ui';
import { AppLink, useNavigate } from './AppLink';
import { D } from '@/lib/i18n';
import { lux } from './lux/palette';
import { DeckFan, GoldText, LuxCard, NightSurface, Ornament, Reveal } from './lux';
import { GoogleSignIn } from './GoogleSignIn';

export function AuthForm({ mode }: { mode: 'login' | 'register' | 'forgot' | 'reset' }) {
  const { t, api, authenticate, locale } = useApp();
  const navigate = useNavigate();
  const params = useLocalSearchParams<{ token?: string; returnTo?: string }>();
  const returnTo = safeAuthReturn(params.returnTo);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState('');
  const submitting = useRef(false);
  const run = async (operation: () => Promise<void>) => {
    if (submitting.current) return;
    submitting.current = true; setBusy(true);
    try { await operation(); } finally { submitting.current = false; setBusy(false); }
  };
  const signedIn = async (session: Session) => {
    await authenticate(session);
    setPassword('');
    router.dismissTo(session.deletion ? '/settings' : returnTo);
  };
  const title = mode === 'login' ? D.auth.signIn[locale] : mode === 'register' ? D.auth.createAccount[locale] : D.auth.forgotTitle[locale];
  return <Page reveal>
    <NightSurface>
      <DeckFan />
      <GoldText light style={{ fontSize: 36, lineHeight: 42, textAlign: 'center' }}>{title}</GoldText>
      <Ornament light />
    </NightSurface>
    <Reveal><LuxCard style={{ gap: 18 }}>
    {sentTo ? <View testID="signup-sent" style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: lux.ink }}>{D.auth.signupSentTitle[locale]}</Text>
      <Body>{D.auth.signupSentLead[locale]} <Text style={{ fontFamily: fonts.bold }}>{sentTo}</Text>.</Body>
      <Body muted>{D.auth.signupSentNote[locale]}</Body>
    </View> : done ? <Body>{t('Если адрес зарегистрирован, письмо со ссылкой отправлено. Проверьте также папку «Спам».', 'If the address is registered, a reset link has been sent. Check your spam folder too.')}</Body> : <>
      {mode !== 'reset' && <Field label={D.auth.email[locale]} testID="auth-email" value={email} onChangeText={setEmail} editable={!busy} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />}
      {mode !== 'forgot' && <Field label={D.auth.password[locale]} testID="auth-password" value={password} onChangeText={setPassword} editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
      {mode === 'register' && <Pressable testID="auth-consent" accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} disabled={busy}
        onPress={() => { setAgreed(!agreed); setProblem(''); }} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View testID="auth-consent-box" style={{ width: 22, height: 22, marginTop: 1, borderRadius: 5, borderWidth: 1.5, borderColor: agreed ? lux.teal : lux.muted,
          backgroundColor: agreed ? lux.teal : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {agreed && <Text style={{ color: '#fff', fontFamily: fonts.bold, fontSize: 14, lineHeight: 16 }}>✓</Text>}
        </View>
        <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: lux.ink }}>
          {D.auth.consentHead[locale]}{' '}
          <Text style={{ color: lux.teal, fontFamily: fonts.bold }} onPress={() => { void navigate('/privacy'); }}>{D.auth.consentPolicy[locale]}</Text>{' '}
          {D.auth.consentAnd[locale]}{' '}
          <Text style={{ color: lux.teal, fontFamily: fonts.bold }} onPress={() => { void navigate('/terms'); }}>{D.auth.consentTerms[locale]}</Text>.
        </Text>
      </Pressable>}
      {!!problem && <Text accessibilityRole="alert" style={styles.error}>{problem}</Text>}
      {mode === 'reset' && !params.token ? <Body>{t('Откройте ссылку из письма для восстановления пароля.', 'Open the password reset link from your email.')}</Body> :
        <Action testID="auth-submit" disabled={busy} title={mode === 'forgot' ? t('Отправить письмо', 'Send email') : title} onPress={() => run(async () => {
          if (mode === 'forgot') { await api('/auth/reset/request', isRecord, { method: 'POST', anonymous: true, body: { email } }); setDone(true); return; }
          if (mode === 'register' && !agreed) { setProblem(D.auth.consentRequired[locale]); return; }
          const reply = await api(mode === 'reset' ? '/mobile/auth/reset/apply' : `/mobile/auth/${mode}`, isSignup,
            { method: 'POST', anonymous: true, body: mode === 'reset' ? { token: params.token, password } : { email, password } });
          if ('verification_sent' in reply) { setPassword(''); setSentTo(reply.email); return; }
          await signedIn(reply);
        })} />}
    </>}
    {(mode === 'login' || mode === 'register') && !done && !sentTo && <>
      <Body muted>{t('Или через Google', 'Or with Google')}</Body>
      <GoogleSignIn disabled={busy} run={run} onAuthenticated={signedIn} forgotHref={authHref('forgot', returnTo)} />
      <Body muted>{t('Продолжая с Google, вы принимаете условия сервиса и политику конфиденциальности.', 'By continuing with Google, you accept the terms and privacy policy.')}</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}><AppLink href="/terms" label={t('Условия', 'Terms')} /><AppLink href="/privacy" label={t('Конфиденциальность', 'Privacy')} /></View>
    </>}
    {mode === 'login' ? <><AppLink href={authHref('register', returnTo)} label={D.auth.createAccount[locale]} /><AppLink href={authHref('forgot', returnTo)} label={t('Забыли пароль?', 'Forgot password?')} /></>
      : <><AppLink href={authHref('login', returnTo)} label={D.auth.signIn[locale]} />{mode === 'register' && <AppLink href={authHref('forgot', returnTo)} label={t('Забыли пароль?', 'Forgot password?')} />}</>}
  </LuxCard></Reveal></Page>;
}
