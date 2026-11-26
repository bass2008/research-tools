import { useEffect, useRef } from 'react';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { PersonalReport } from '../../components/PersonalReport';
import { useMyReading } from '../../state/useMyReading';
import { useApp } from '../../state/AppState';
import { LuxPage, LuxCard } from '../../components/lux';
import { MyDateForm } from '../../components/MyDateForm';
import { TabHeading } from '../../components/TabHeading';
import { AccountDates } from '../../components/today/AccountDates';
import { matrixShown, useShownOnTab } from '../../state/shownOnTab';

export default function MyMatrix() {
  const { t, session } = useApp();
  const { me, params } = useMyReading();
  const { point, chapter, selection, id, birth, sex } = useLocalSearchParams<{ point?: string; chapter?: string; selection?: string; id?: string; birth?: string; sex?: string }>();
  // another date or a saved reading opened from the account, a link or a payment; otherwise my own matrix
  const other = id ? { id } : birth ? { birth, sex } : null;
  // a reading opened under one account stays on the tab after a switch to another (a letter's link): that account
  // has no such reading. Dropped unless the switch itself opened this tab (the letter of a bought reading)
  // the focus is read at the switch, not subscribed to: a subscription re-renders the whole report on every tab change
  const navigation = useNavigation();
  const user = session?.user.id;
  const signedAs = useRef(user);
  useEffect(() => {
    if (signedAs.current === user) return;
    signedAs.current = user;
    if (id && !navigation.isFocused()) navigation.setParams({ id: undefined } as never);
  }, [user, id, navigation]);
  // the saved reading on screen: by its number, or my own matrix when it is a saved one; the cabinet opens it by going
  // back here (my own view keeps its «Изменить»)
  const onScreen = other ? (id && !point && !chapter ? id : null) : params.id ?? null;
  useShownOnTab('matrix', onScreen ? matrixShown(onScreen) : null);
  if (!me && !other) return <LuxPage>
    <TabHeading title={t('Матрица', 'Matrix')} luxury />
    <AccountDates what="matrix" />
    <LuxCard><MyDateForm luxury /></LuxCard>
  </LuxPage>;
  const shown = other ?? params;
  return <PersonalReport key={JSON.stringify([shown, chapter, point, selection])} other={!!other}
    tab params={{ ...shown, point, chapter: point ? undefined : chapter, selection }} />;
}
