import { View } from 'react-native';
import { useApp } from '../../state/AppState';
import { useMe } from '../../state/Me';
import { useRemote } from '../../state/useRemote';
import { isReadingList } from '../../native/contracts';
import { Action } from '../ui';
import { Kicker } from '../DesignElements';
import { GoldText, LuxCard } from '../lux';
import { useCards } from './corpus';

// signed in on a new phone: the personal matrices of the account offer their dates instead of an empty form
export function AccountDates({ what = 'day' }: { what?: 'day' | 'matrix' }) {
  const { session } = useApp();
  const { cards } = useCards();
  const { saveMe } = useMe();
  const saved = useRemote(session && !session.deletion ? '/readings' : null, isReadingList, { private: true });
  const rows = (saved.data?.items ?? []).filter(row => row.product === 'personal' && typeof row.birth === 'string');
  const mine = cards.mine(rows.map(row => ({ birth: row.birth!, title: row.title, renamed: row.renamed })), what);
  if (!mine) return null;
  return <LuxCard><View testID={what === 'day' ? 'today-account-dates' : 'matrix-account-dates'} style={{ gap: 10 }}>
    <Kicker>{mine.kick}</Kicker>
    <GoldText style={{ fontSize: 28 }}>{mine.title}</GoldText>
    {mine.items.map(item => <Action key={item.birth} testID={`today-account-date-${item.birth}`} title={item.label}
      onPress={() => { void saveMe({ birth: item.birth, sex: rows.find(row => row.birth === item.birth)?.sex === 'm' ? 'm' : 'f' }); }} />)}
  </View></LuxCard>;
}
