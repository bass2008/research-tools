import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../state/AppState';
import { useDesign } from '../state/Design';
import { AfterArrival } from './AfterArrival';
import { isSession, vkBirthOf, type Session } from '../native/contracts';
import { authHref, safeAuthReturn } from '../native/authReturn';
import { isRecord } from '../native/http';
import { trackAuth } from '../native/analytics';
import { rememberSignupReturn } from '../native/signupReturn';

// registration without a purchase answers with the letter it sent, not with a session
const isSignup = (v: unknown): v is Session | { verification_sent: true; email: string; wait?: string } =>
  isSession(v) || (isRecord(v) && v.verification_sent === true && typeof v.email === 'string');
import { Action, Body, Field, Page , fonts } from './ui';
import { AppLink } from './AppLink';
import { D } from '@/lib/i18n';
import { lux } from './lux/palette';
import { DeckFan, GoldText, LuxCard, NightSurface, Ornament, Reveal } from './lux';
import { GoogleSignIn } from './GoogleSignIn';
import { VkIdSignIn } from './VkIdSignIn';
import { AcceptNote } from './AcceptNote';
import { useLetterWait } from '../native/useLetterWait';
import { useGoogleAvailable } from '../native/useGoogleAvailable';

export function AuthForm({ mode }: { mode: 'login' | 'register' | 'forgot' | 'reset' }) {
  const { t, api, authenticate, locale, expired } = useApp();
  const { design } = useDesign();
  const google = useGoogleAvailable(mode === 'login' || mode === 'register');
  const params = useLocalSearchParams<{ token?: string; returnTo?: string }>();
  const returnTo = safeAuthReturn(params.returnTo);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null), [waitKey, setWaitKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const run = async (operation: () => Promise<void>) => {
    if (submitting.current) return;
    submitting.current = true; setBusy(true);
    try { await operation(); } finally { submitting.current = false; setBusy(false); }
  };
  // what the letter now awaited will be: a registration's or a Google letter to a new address opens an account
  const letter = useRef({ method: 'email', signUp: false });
  const signedIn = async (session: Session, method = 'email', signUp = session.created === true || (mode === 'register' && method === 'email')) => {
    await authenticate(session);
    trackAuth(method, session, signUp);
    setPassword('');
    const offer = !session.deletion && vkBirthOf(session);
    if (offer) { router.replace({ pathname: '/vk-data', params: { ...offer, next: returnTo } } as never); return; }
    router.dismissTo(session.deletion ? '/settings' : returnTo);
  };
  // the registration letter opened in the browser or on another device signs this screen in too
  useLetterWait(waitKey, session => signedIn(session, letter.current.method, letter.current.signUp));
  const title = mode === 'login' ? D.auth.signIn[locale] : mode === 'register' ? D.auth.createAccount[locale] : D.auth.forgotTitle[locale];
  // the deck fan, the gold title and the form drew during the slide in and made it jerk (docs/mobile-tech.md «Плавность»):
  // they come once the screen has arrived, as the cabinet's body does
  return <Page newReading={false} reveal><AfterArrival style={{ gap: design.spacing }}>
    <NightSurface>
      <DeckFan />
      <GoldText light style={{ fontSize: 36, lineHeight: 42, textAlign: 'center' }}>{title}</GoldText>
      <Ornament light />
    </NightSurface>
    <Reveal><LuxCard style={{ gap: 18 }}>
    {expired && mode === 'login' && !sentTo && <View testID="session-expired"><Body>{t('Вход истёк — войдите снова. Покупки на месте.', 'Your sign-in expired — please sign in again. Your purchases are kept.')}</Body></View>}
    {sentTo ? <View testID="signup-sent" style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: lux.ink }}>{D.auth.signupSentTitle[locale]}</Text>
      <Body>{D.auth.signupSentLead[locale]} <Text style={{ fontFamily: fonts.bold }}>{sentTo}</Text>.</Body>
      <Body muted>{D.auth.signupSentNote[locale]}</Body>
    </View> : done ? <Body>{t('Если адрес зарегистрирован, письмо со ссылкой отправлено. Проверьте также папку «Спам».', 'If the address is registered, a reset link has been sent. Check your spam folder too.')}</Body> : <>
      {google && <GoogleSignIn disabled={busy} run={run} onAuthenticated={session => signedIn(session, 'google')} forgotHref={authHref('forgot', returnTo)}
        onLetterSent={(email, wait, newAccount) => { letter.current = { method: 'google_letter', signUp: newAccount }; void rememberSignupReturn(returnTo); setSentTo(email); setWaitKey(wait); }} />}
      {(mode === 'login' || mode === 'register') && <VkIdSignIn disabled={busy} run={run} onAuthenticated={session => signedIn(session, 'vk')} next={returnTo} />}
      {mode !== 'reset' && <Field label={D.auth.email[locale]} testID="auth-email" value={email} onChangeText={setEmail} editable={!busy} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />}
      {mode !== 'forgot' && <Field label={D.auth.password[locale]} testID="auth-password" value={password} onChangeText={setPassword} editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
      {mode === 'reset' && !params.token ? <Body>{t('Откройте ссылку из письма для восстановления пароля.', 'Open the password reset link from your email.')}</Body> :
        <Action testID="auth-submit" disabled={busy} title={mode === 'forgot' ? t('Отправить письмо', 'Send email') : title} onPress={() => run(async () => {
          if (mode === 'forgot') { await api('/auth/reset/request', isRecord, { method: 'POST', anonymous: true, body: { email } }); setDone(true); return; }
          const reply = await api(mode === 'reset' ? '/mobile/auth/reset/apply' : `/mobile/auth/${mode}`, isSignup,
            { method: 'POST', anonymous: true, body: mode === 'reset' ? { token: params.token, password } : { email, password } });
          if ('verification_sent' in reply) { letter.current = { method: 'email', signUp: mode === 'register' }; void rememberSignupReturn(returnTo); setPassword(''); setSentTo(reply.email); setWaitKey(typeof reply.wait === 'string' ? reply.wait : null); return; }
          await signedIn(reply);
        })} />}
      {(mode === 'login' || mode === 'register') && <AcceptNote testID="auth-accept" locale={locale} />}
    </>}
    {mode === 'login' ? <><AppLink href={authHref('register', returnTo)} label={D.auth.createAccount[locale]} /><AppLink href={authHref('forgot', returnTo)} label={t('Забыли пароль?', 'Forgot password?')} /></>
      : <><AppLink href={authHref('login', returnTo)} label={D.auth.signIn[locale]} />{mode === 'register' && <AppLink href={authHref('forgot', returnTo)} label={t('Забыли пароль?', 'Forgot password?')} />}</>}
  </LuxCard></Reveal></AfterArrival></Page>;
}
