import { StyleSheet, Text, View } from 'react-native';
import { useApp } from '../state/AppState';
import { PAYMENT_DOWN, useBilling } from '../state/Billing';
import { Page, fonts } from './ui';
import { LuxCard } from './lux/Surfaces';
import { LuxButton } from './lux/LuxButton';
import { lux } from './lux/palette';
import { themed } from '../theme/scheme';

// The Google build outside Russia when Google Play cannot sell (docs/mobile-requirements.md «Схема по регионам»):
// the whole screen says so, the admin already has the letter; T-Bank is never offered instead
export function PaymentDown() {
  const { t } = useApp();
  const billing = useBilling();
  return <Page newReading={false}>
    <LuxCard style={s.card}>
      <View testID="payment-down" accessibilityRole="alert" style={s.body}>
        <Text style={s.mark}>⚠</Text>
        <Text accessibilityRole="header" style={s.title}>{t('Оплата сломалась. Уже чиним', 'Payments are down. We are fixing it')}</Text>
        <Text style={s.text}>{t(PAYMENT_DOWN.ru, PAYMENT_DOWN.en)}</Text>
      </View>
      <LuxButton testID="payment-down-retry" title={t('Проверить снова', 'Check again')} onPress={billing.retry} />
    </LuxCard>
  </Page>;
}

const s = themed(() => StyleSheet.create({
  card: { gap: 18, paddingVertical: 28 },
  body: { gap: 12, alignItems: 'center' },
  mark: { fontSize: 44, lineHeight: 52, color: '#b3261e' },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: lux.ink, textAlign: 'center' },
  text: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: lux.ink, textAlign: 'center' },
}));
