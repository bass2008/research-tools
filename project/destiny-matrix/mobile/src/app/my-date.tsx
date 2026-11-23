import { useLocalSearchParams } from 'expo-router';
import { useApp } from '../state/AppState';
import { todayUi } from '@/lib/today/ui';
import { Page } from '../components/ui';
import { MyDateForm } from '../components/MyDateForm';
import { DeckFan, GoldText, LuxCard, Ornament } from '../components/lux';

export default function MyDateScreen() {
  const { t, locale } = useApp();
  // from «Сегодня»: the date only, no sex field — the day does not use it
  const { day } = useLocalSearchParams<{ day?: string }>();
  return <Page newReading={false}>
    <GoldText>{day === '1' ? todayUi(locale).form.titleChange : t('Моя дата', 'My birth date')}</GoldText>
    <DeckFan />
    <LuxCard style={{ padding: 24, gap: 22 }}>
      <Ornament />
      <MyDateForm editing luxury day={day === '1'} />
    </LuxCard>
  </Page>;
}
