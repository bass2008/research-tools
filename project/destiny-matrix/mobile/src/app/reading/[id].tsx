import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useApp } from '../../state/AppState';
import { useMe } from '../../state/Me';
import { useRemote } from '../../state/useRemote';
import { isReading } from '../../native/contracts';
import { pairView } from '@/lib/pair/view';
import { authHref } from '../../native/authReturn';
import { PairReading } from '../../components/PairReading';
import { AppLink } from '../../components/AppLink';
import { Body, RemoteStatus } from '../../components/ui';
import { ReaderPage } from '../../components/ReaderNavigation';
export default function Reading() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { session, t, locale, invalidateAccess } = useApp();
  const { me } = useMe();
  const row = useRemote(id ? `/readings/${id}` : null, isReading, { private: true });
  const data = row.data;
  const savedId = data?.id, savedOpen = data?.unlocked;
  const revoked = useRef<number | null>(null);
  useEffect(() => {
    if (savedId && savedOpen === false && revoked.current !== savedId) { revoked.current = savedId; invalidateAccess(savedId); }
    else if (savedId && savedOpen) revoked.current = null;
  }, [savedId, savedOpen, invalidateAccess]);
  if (data?.product === 'personal') return <Redirect href={{ pathname: '/report', params: { id } }} />;
  // the same reading of the saved inputs as the site's page: dates and the partners' names
  const view = data?.product === 'pair' ? pairView(data.inputs, locale, { title: data.title, renamed: data.renamed, me: me?.birth }) : null;
  return <ReaderPage reveal contentsTitle={t('Разбор пары', 'Couple reading')} readerKey={`saved-pair:${id}:${session?.user.id ?? 'guest'}`} title={view?.title ?? data?.title ?? t('Разбор пары', 'Couple reading')}>
    {!session ? <AppLink testID="reading-auth" href={authHref('login', `/reading/${id}`)} label={t('Войти', 'Sign in')} /> : <><RemoteStatus {...row} />
      {data && view ?
        <PairReading dates={view.dates} firstName={view.names.a} partnerName={view.names.b} id={data.id} unlocked={!!data.unlocked} until={data.access_until} /> : data && <Body>{t('Этот вид разбора пока открывается на сайте.', 'This reading type is currently available on the website.')}</Body>}
    </>}
  </ReaderPage>;
}
