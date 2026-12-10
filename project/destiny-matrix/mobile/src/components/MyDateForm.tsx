import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import * as Router from 'expo-router';
import { router } from 'expo-router';
import type { Sex } from '@/lib/matrix';
import { D } from '@/lib/i18n';
import { useApp } from '../state/AppState';
import { useMe } from '../state/Me';
import { DateFields, birthCheck } from './DateFields';
import { Action, Body, Segments, styles } from './ui';
import { TextLink } from './today/parts';
import { todayUi } from '@/lib/today/ui';
import { LuxButton, lux } from './lux';
import { openTab } from '../native/tabs';

// screens rendered outside a navigator (tests) have none
const useStackNavigation: () => { setOptions: (options: object) => void } | null = Router.useNavigation ?? (() => null);

// `day`: the first screen of «Today» — as on the site, no sex field and the day opens right here.
export function MyDateForm({ editing = false, luxury = false, day = false }: { editing?: boolean; luxury?: boolean; day?: boolean }) {
  const { me, saveMe } = useMe();
  const { locale, t } = useApp();
  const [birth, setBirth] = useState(me?.birth ?? '');
  const [sex, setSex] = useState<Sex>(me?.sex ?? 'f');
  const [dateError, setDateError] = useState('');
  const Button = luxury ? LuxButton : Action;
  const navigation = useStackNavigation();
  return <View style={{ gap: 18 }}>
    <DateFields value={birth} onChange={value => { setBirth(value); setDateError(''); }} luxury={luxury} />
    {!!dateError && <Text accessibilityRole="alert" style={styles.error}>{dateError}</Text>}
    {day && !editing && <Body muted>{todayUi(locale).form.noSex}</Body>}
    {!day && <View style={{ gap: 8 }}>
      {luxury ? <Text style={[styles.label, { color: lux.goldDark }]}>{D.calc.sex[locale]}</Text>
        : <Body muted>{D.calc.sex[locale]}</Body>}
      <Segments value={sex} onChange={setSex} options={[
        { value: 'f', label: D.calc.female[locale], testID: 'sex-f' },
        { value: 'm', label: D.calc.male[locale], testID: 'sex-m' },
      ]} />
      <Body muted>{D.calc.sexHint[locale]}</Body>
    </View>}
    <Button testID="calculate" title={day ? todayUi(locale).form.submit : editing ? t('Сохранить', 'Save') : t('Построить мою матрицу', 'Build my matrix')}
      onPress={async () => {
        const check = birthCheck(birth, locale);
        if (!('iso' in check)) { setDateError(check.message); return; }
        const value = check.iso;
        await saveMe({ birth: value, sex });
        Keyboard.dismiss();
        if (editing && router.canGoBack()) {
          // the slide back showed this screen emptied and the tab coming in from the left, its chart off its place
          // for a third of a second: after a save the tab is simply there
          navigation?.setOptions({ animation: 'none' });
          requestAnimationFrame(() => router.back());
          return;
        }
        if (day) return;
        openTab({ pathname: '/matrix', params: { point: '', chapter: '', selection: String(Date.now()) } });
      }} />
    {day && editing && <TextLink testID="my-date-cancel" color={lux.muted} title={todayUi(locale).form.cancel}
      onPress={() => { if (router.canGoBack()) router.back(); else openTab('/'); }} />}
  </View>;
}
