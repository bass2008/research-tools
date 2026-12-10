import { useEffect, useRef } from 'react';
import { ApiError } from '../native/http';
import { report, reportedByRequest } from '../native/report';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../state/AppState';
import { isSession } from '../native/contracts';
import { track } from '../native/analytics';
import { Body, Card, Page } from '../components/ui';

// ?login= of a letter's link (api/app/mail.py signed), like the site's middleware.ts: sign in with it, then open the page;
// a stale link opens the page as it is
export default function MailLogin() {
  const { token, next } = useLocalSearchParams<{ token?: string; next?: string }>();
  const { api, authenticate, t } = useApp();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const target = next?.startsWith('/') && !next.startsWith('//') ? next : '/';
    void (token ? api('/mobile/auth/mail-login', isSession, { method: 'POST', anonymous: true, body: { token } }).then(authenticate).then(() => track('sign_in', { method: 'mail_link' }))
      : Promise.resolve()).catch((error: unknown) => {
      // the letter's link did not sign in: the person lands signed out, which used to reach nobody
      if (!reportedByRequest(error)) report('MailLoginFailed', error instanceof ApiError ? `status_${error.status}` : 'device', 'mail_login');
    }).then(() => router.replace(target as never));
  }, [token, next, api, authenticate]);
  return <Page newReading={false} title={t('Вход', 'Sign in')}><Card>
    <Body>{t('Входим по ссылке из письма…', 'Signing in with the link from your email…')}</Body>
  </Card></Page>;
}
