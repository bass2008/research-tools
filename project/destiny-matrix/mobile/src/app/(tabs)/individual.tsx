import { useContext } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebPage } from '../../components/WebPage';
import { TabBarSlot } from '../../components/tabBarSlot';

// The «Для вас» tab is the site's /individual itself (decision of the owner, 15.11.2026): the same
// landing, builder and examples; ordering pays through the app (WebPage → T-Bank → /payment).
export default function Individual() {
  const params = useLocalSearchParams<Record<string, string>>();
  const topBar = useContext(TabBarSlot);
  // a link into the tab carries a set the way the site's address does (`personal=1&year=1&y=2027`)
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === 'string')).toString();
  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f1ebdf' }}>
    {topBar}
    <WebPage path={`/individual${query ? `?${query}` : ''}`} />
  </SafeAreaView>;
}
