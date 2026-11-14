import { useLocalSearchParams } from 'expo-router';
import { PersonalReport } from '../../components/PersonalReport';
import { useMyReading } from '../../state/useMyReading';
import { useApp } from '../../state/AppState';
import { LuxPage, LuxCard } from '../../components/lux';
import { MyDateForm } from '../../components/MyDateForm';
import { TabHeading } from '../../components/TabHeading';
import { AccountDates } from '../../components/today/AccountDates';

export default function MyMatrix() {
  const { t } = useApp();
  const { me, params } = useMyReading();
  const { point, chapter, selection } = useLocalSearchParams<{ point?: string; chapter?: string; selection?: string }>();
  if (!me) return <LuxPage>
    <TabHeading title={t('Матрица', 'Matrix')} luxury />
    <AccountDates what="matrix" />
    <LuxCard><MyDateForm luxury /></LuxCard>
  </LuxPage>;
  return <PersonalReport key={JSON.stringify([params, chapter, point, selection])}
    tab params={{ ...params, point, chapter: point ? undefined : chapter, selection }} />;
}
