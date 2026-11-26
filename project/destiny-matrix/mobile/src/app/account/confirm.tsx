import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../../state/AppState';
import { isRecord } from '../../native/http';
import { isSession, vkApplyOf, vkBirthOf } from '../../native/contracts';
import { useVkDate } from '../../native/useVkDate';
import { Action, Body, Card, Page } from '../../components/ui';
import { AppLink } from '../../components/AppLink';
import { track } from '../../native/analytics';
import { takeSignupReturn } from '../../native/signupReturn';
export default function Confirm() {
  const { token, kind } = useLocalSearchParams<{ token?: string; kind?: string }>();
  return <ConfirmLink key={JSON.stringify([kind, token])} token={token} kind={kind} />;
}

function ConfirmLink({ token, kind }: { token?: string; kind?: string }) {
  const { api, logout, authenticate, t } = useApp();
  const applyDate = useVkDate();
  const [done, setDone] = useState('');
  return <Page newReading={false} title={t('Подтверждение почты', 'Email confirmation')}><Card>
    {done ? <Body>{done}</Body> : token && kind === 'vk_link' ?
      <Action title={t('Войти через VK ID', 'Sign in with VK ID')} onPress={async () => {
        // the letter proves the mailbox: VK ID is linked to that account (api/app/vk_id.py confirm_link)
        const reply = await api('/mobile/auth/vk/link/confirm', isSession, { method: 'POST', anonymous: true, body: { token } });
        await authenticate(reply);
        const apply = !reply.deletion && vkApplyOf(reply);
        if (apply) {
          applyDate({ date: { birth: apply.birth, sex: apply.sex }, save: apply.save, create: apply.create,
            then: () => router.dismissTo('/account') });
          return;
        }
        const offer = !reply.deletion && vkBirthOf(reply);
        if (offer) router.replace({ pathname: '/vk-data', params: { ...offer, next: '/account' } } as never);
        else router.dismissTo(reply.deletion ? '/settings' : '/account');
      }} /> : token && (kind === 'signup' || kind === 'google_link') ?
      <Action title={kind === 'signup' ? t('Завершить регистрацию', 'Finish signing up') : t('Войти через Google', 'Sign in with Google')} onPress={async () => {
        // the letter proves the mailbox: the account opens (api/app/routers/auth.py register_confirm, google_sign_in.py confirm_link)
        const reply = await api('/mobile/auth/confirm', isSession, { method: 'POST', anonymous: true, body: { token, kind } });
        await authenticate(reply);
        track(kind === 'signup' ? 'sign_up' : 'sign_in', { method: kind === 'signup' ? 'email' : 'google_letter' });
        const next = await takeSignupReturn();
        router.dismissTo((reply.deletion ? '/settings' : next) as never);
      }} /> : !token || !['verify_email', 'change_email'].includes(kind ?? '') ?
      <Body>{t('Ссылка неполная. Откройте её из письма.', 'The link is incomplete. Open it from your email.')}</Body> :
      <Action title={t('Подтвердить адрес', 'Confirm address')} onPress={async () => {
        const result = await api('/mobile/auth/confirm', isRecord, { method: 'POST', anonymous: true, body: { token, kind } });
        if (result.changed) await logout();
        setDone(result.changed ? t('Почта изменена. Войдите с новым адресом.', 'Email changed. Sign in with the new address.') : result.verified ? t('Почта подтверждена.', 'Email verified.') : t('Адрес подтверждён. Осталось подтверждение второго адреса.', 'Address confirmed. Confirmation of the other address is still required.'));
      }} />}
    <AppLink href="/account" label={t('В кабинет', 'Account')} />
  </Card></Page>;
}
