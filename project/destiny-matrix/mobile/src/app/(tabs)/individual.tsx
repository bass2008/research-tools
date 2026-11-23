import { useContext } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { individualAt } from '@/lib/individualReading';
import { WebPage } from '../../components/WebPage';
import { TabBarSlot } from '../../components/tabBarSlot';
import { TabHeading } from '../../components/TabHeading';
import { IndividualCard } from '../../components/CabinetCard';
import { Page, RemoteStatus } from '../../components/ui';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isIndividualPage } from '../../native/contracts';

// «Для вас»: the readings this person ordered; the page's «+» offers a new one, the individual one on the landing.
// A guest, someone who has not ordered yet and a link with a set (`personal=1&year=1&y=2027`) get the landing itself
// (decision of the owner, 15.11.2026: the same landing, builder and examples; ordering pays through the app).
export default function Individual() {
  const params = useLocalSearchParams<Record<string, string>>();
  const topBar = useContext(TabBarSlot);
  const { session, t } = useApp();
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === 'string')).toString();
  const signedIn = !!session && !session.deletion;
  const mine = useRemote(signedIn && !query ? '/individual-readings?page=1&page_size=20' : null, isIndividualPage, { private: true });
  const rows = [...(mine.data?.items ?? [])].sort((a, b) => individualAt(b) - individualAt(a));
  if (query || !signedIn || (mine.data && !rows.length)) return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f1ebdf' }}>
    {topBar}
    <WebPage path={`/individual${query ? `?${query}` : ''}`} />
  </SafeAreaView>;
  return <Page tab>
    <TabHeading luxury title={t('Ваши разборы', 'Your readings')} eyebrow={t('Индивидуальные разборы', 'Individual readings')} />
    <RemoteStatus {...mine} />
    {rows.map(row => <IndividualCard key={row.id} row={row} />)}
  </Page>;
}

