import { StyleSheet, Text, View } from 'react-native';
import { useApp } from '../state/AppState';
import type { ProductId } from '../state/Billing';
import { fonts } from './ui';
import { LuxButton } from './lux/LuxButton';
import { LuxCard, NightSurface, Ornament } from './lux/Surfaces';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';
import { NyCap, NyCorners, NyCornersSpacer, useNyTree } from './NewYear';

export function OfferIntro() {
  const { t } = useApp();
  return <View testID="design-subscription" style={{ gap: 10, alignItems: 'center', paddingTop: 6 }}>
    <Text style={s.kicker}>{t('Вся история, раздел за разделом', 'Your whole story, section by section')}</Text>
    <Text accessibilityRole="header" style={s.intro}>{t('Читать глубже.', 'Read more deeply.')}</Text>
    <View style={{ width: 160 }}><Ornament /></View>
  </View>;
}

function Benefit({ text, light }: { text: string; light: boolean }) {
  return <View style={s.benefit}>
    <Text accessible={false} style={[s.star, { color: light ? lux.goldLight : lux.gold }]}>✦</Text>
    <Text style={[s.benefitText, { color: light ? lux.cream : lux.ink }]}>{text}</Text>
  </View>;
}

// regular: the store's base plan beside its sale offer — the first 3 months at `price`, every renewal at `regular`
export function PurchaseOffer({ sku, price, regular = null, busy, requiresSignIn = false, onPress }: { sku: ProductId; price: string; regular?: string | null; busy: boolean; requiresSignIn?: boolean; onPress: () => Promise<void> }) {
  const { t } = useApp(); const subscription = sku === 'month';
  const title = subscription ? t('Все разборы на 3 месяца', 'All readings for 3 months') : sku === 'pair' ? t('Полный разбор этой пары', 'Full reading for this couple') : t('Полный разбор этой даты', 'Full reading for this date');
  const label = t('Подписка · автоматические разборы', 'Subscription · automatic readings');
  const personal = t('Личные разборы', 'Personal readings'), couple = t('Разборы пары', 'Couple readings');
  const anyDates = t('Для любых дат', 'For any dates'), saved = t('Сохранение и PDF', 'Saved readings and PDF');
  const light = !subscription;
  const priceBlock = <View style={s.priceRow}>
    <Text style={[s.price, { color: light ? lux.goldLight : lux.goldDark }]}>{price}</Text>
    {regular ? <Text testID={`purchase-was-${sku}`} style={[s.per, s.was]}>{regular}</Text> : null}
    <Text style={[s.per, { color: light ? c('#c9d6cf') : lux.muted }]}>{subscription ? t('/ 3 месяца', '/ 3 months') : t('один раз', 'once')}</Text>
  </View>;
  const terms = <Text style={[s.terms, { color: light ? c('#c9d6cf') : lux.muted }]}>{subscription ? regular ? t(`${price} за первые 3 месяца, дальше ${regular} каждые 3 месяца с автопродлением. Отмена в Google Play; доступ до конца оплаченного срока.`, `${price} for the first 3 months, then renews automatically at ${regular} every 3 months. Cancel in Google Play; access lasts until the paid period ends.`) : t(`${price} каждые 3 месяца с автопродлением. Отмена в Google Play; доступ до конца оплаченного срока.`, `Renews automatically at ${price} every 3 months. Cancel in Google Play; access lasts until the paid period ends.`) : t('Разовая покупка, доступ без ограничения срока.', 'One-time purchase with lifetime access.')}</Text>;
  const actionLabel = requiresSignIn ? subscription ? t('Войти для подписки', 'Sign in to subscribe') : t('Войти для покупки', 'Sign in to purchase')
    : subscription ? t('Оформить подписку', 'Subscribe') : t('Купить разбор', 'Buy this reading');
  const nyTree = useNyTree();
  const action = <NyCap><LuxButton testID={`${requiresSignIn ? 'sign-in' : 'buy'}-${sku}`} tone={subscription ? 'teal' : 'gold'} title={`${actionLabel} · ${price}`} disabled={busy} onPress={onPress} lead={nyTree} /></NyCap>;

  if (!subscription) return <NightSurface>
    <NyCorners />
    <NyCornersSpacer />
    <Text style={s.nightKicker}>{t('Один разбор · навсегда', 'One reading · yours to keep')}</Text>
    <Text accessibilityRole="header" style={s.nightTitle}>{title}</Text>
    <View style={{ gap: 10 }}>
      <Benefit light text={t('Все разделы этого разбора', 'Every section of this reading')} />
      <Benefit light text={t('PDF и доступ в личном кабинете', 'PDF and access in your account')} />
    </View>
    <Ornament light />
    {priceBlock}{terms}{action}
  </NightSurface>;

  return <LuxCard style={{ marginTop: 20, gap: 16 }}>
    <Text style={s.kicker}>{label}</Text>
    <Text accessibilityRole="header" style={s.title}>{title}</Text>
    <View style={{ gap: 12 }}>
      {[personal, couple].map((text, index) => <View key={text} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <Text accessible={false} style={s.numeral}>{`0${index + 1}`}</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.itemTitle}>{text}</Text>
          <Text style={s.itemMuted}>{anyDates}</Text>
        </View>
      </View>)}
      <Benefit light={false} text={saved} />
    </View>
    <Ornament />
    {priceBlock}{terms}{action}
  </LuxCard>;
}

const s = themed(() => StyleSheet.create({
  kicker: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 2.2, color: lux.gold, textAlign: 'center', textTransform: 'uppercase' },
  intro: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 38, lineHeight: 44, color: lux.ink, textAlign: 'center' },
  nightKicker: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 2.4, color: c('#d8b766'), textTransform: 'uppercase' },
  nightTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 32, lineHeight: 37, color: lux.cream },
  title: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 32, lineHeight: 37, color: lux.ink },
  benefit: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  star: { fontSize: 13, lineHeight: 22 },
  benefitText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, rowGap: 2 },
  price: { fontFamily: fonts.display, fontSize: 44, lineHeight: 52, fontVariant: ['lining-nums', 'tabular-nums'] },
  per: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  was: { color: lux.muted, textDecorationLine: 'line-through' },
  terms: { fontFamily: fonts.body, fontSize: 12, lineHeight: 19 },
  numeral: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 28, lineHeight: 32, color: lux.gold, minWidth: 40 },
  itemTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 21, color: lux.ink },
  itemMuted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted },
}));
