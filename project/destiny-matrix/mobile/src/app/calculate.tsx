import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import { forLocale as matrixForLocale, type Sex } from '@/lib/matrix';
import { D } from '@/lib/i18n';
import { useMe } from '../state/Me';
import { useApp } from '../state/AppState';
import { DateFields, isoDate } from '../components/DateFields';
import { Body, Heading, Page, Segments, fonts } from '../components/ui';
import { DeckFan, GoldText, LuxButton, LuxCard, Ornament, lux } from '../components/lux';
import { AppLink } from '../components/AppLink';
import { c } from '../theme/scheme';
import { openTab } from '../native/tabs';

export default function Calculator() {
  const { locale, t } = useApp();
  const { me, saveMe } = useMe();
  const [birth, setBirth] = useState(''); const [sex, setSex] = useState<Sex>('f');
  const date = <DateFields value={birth} onChange={setBirth} luxury />;
  const identity = <View style={{ gap: 9 }}><Body muted>{D.calc.sex[locale]}</Body>
    <Segments value={sex} onChange={setSex} options={[{ value: 'f', label: D.calc.female[locale], testID: 'sex-f' }, { value: 'm', label: D.calc.male[locale], testID: 'sex-m' }]} />
    <Body muted>{D.calc.sexHint[locale]}</Body></View>;
  const submit = <LuxButton testID="calculate" title={D.calc.submit[locale]} onPress={async () => {
    const value = isoDate(birth); matrixForLocale(locale).calculate(value, sex); Keyboard.dismiss();
    if (!me) {
      await saveMe({ birth: value, sex });
      openTab({ pathname: '/matrix', params: { point: '', chapter: '', selection: String(Date.now()) } });
      return;
    }
    openTab({ pathname: '/matrix', params: { birth: value, sex } });
  }} />;
  return <Page newReading={false} scene="date">
    <>
      <Text style={{ fontFamily: fonts.bold, fontSize: 10, lineHeight: 17, letterSpacing: 1.7, textTransform: 'uppercase', color: lux.goldDark }}>{t('Личная матрица · первая страница', 'Your personal chart · page one')}</Text>
      <GoldText>{t('Начните\nс вашей даты.', 'Begin with\nyour date.')}</GoldText>
      <DeckFan />
      <LuxCard style={{ padding: 24, gap: 22 }}>
        <Ornament />
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 14 }}><Text style={{ fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 33, color: c('#8c6c29') }}>I.</Text><View style={{ flex: 1 }}><Heading>{D.calc.formTitle[locale]}</Heading></View></View>
        {date}<View style={{ borderTopWidth: 1, borderColor: lux.line, paddingTop: 18 }}>{identity}</View>{submit}
      </LuxCard>
    </>

    <Body muted>{t('Схема рассчитывается на устройстве. При сохранении или покупке разбора дата передаётся в ваш аккаунт.', 'Your chart is calculated on your device. Saving or buying a reading sends the date to your account.')}</Body>
    <AppLink href="/encyclopedia/demo?view=reading" label={t('Сначала посмотреть пример', 'Explore a sample first')} />
  </Page>;
}
