import { Redirect, useLocalSearchParams } from 'expo-router';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isReading } from '../../native/contracts';
import { authHref } from '../../native/authReturn';
import { AppLink } from '../../components/AppLink';
import { Body, Page, RemoteStatus } from '../../components/ui';

// A saved reading opens on its tab — the matrix on «Матрица», a couple on «Пара» — with the bottom panel
export default function Reading() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { session, t } = useApp();
  const row = useRemote(id ? `/readings/${id}` : null, isReading, { private: true });
  const data = row.data;
  if (data?.product === 'personal') return <Redirect href={{ pathname: '/matrix', params: { id } }} />;
  if (data?.product === 'pair') return <Redirect href={{ pathname: '/compatibility', params: { id } }} />;
  return <Page title={t('Разбор', 'Reading')}>
    {!session ? <AppLink testID="reading-auth" href={authHref('login', `/reading/${id}`)} label={t('Войти', 'Sign in')} /> : <><RemoteStatus {...row} />
      {data && <Body>{t('Этот вид разбора пока открывается на сайте.', 'This reading type is currently available on the website.')}</Body>}
    </>}
  </Page>;
}
