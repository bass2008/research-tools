import { useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { D } from '@/lib/i18n';
import { forLocale as plansForLocale } from '@/lib/payPlans';
import type { Tariff } from '@/lib/tariffs';
import { defaultYearFor, onePrice, oneRegular, tableOf } from '@/lib/individualPricing';
import { rub } from '@/lib/individualMoney';
import { moscowDay } from '@/lib/today';
import { useApp } from '../state/AppState';
import { useBilling, type ProductId } from '../state/Billing';
import { useMe } from '../state/Me';
import { useRemote } from '../state/useRemote';
import { useProductAccess } from '../state/useProductAccess';
import { forLocale as formats } from '@/lib/i18n/format';
import { isIndividualTerms, isTariffs, type TariffItem } from '../native/contracts';
import { Page, RemoteStatus, fonts } from '../components/ui';
import { LuxCard } from '../components/lux/Surfaces';
import { LuxButton } from '../components/lux/LuxButton';
import { PaymentDown } from '../components/PaymentDown';
import { lux } from '../components/lux/palette';
import { Kick } from '../components/today/parts';
import { themed } from '../theme/scheme';
import { WebPage } from '../components/WebPage';
import { openTab } from '../native/tabs';
import { track } from '../native/analytics';

// the gold section is gold in both schemes, as on the site: these colours bypass c()
const GOLD_INK = '#8a6a1f';

// «Купить» of the top bar: the site's /pay — the automatic readings, then the gold section of the individual ones;
// from the «Для вас» tab the site's /pay?for=all, as «Купить» of its landing (web/components/ui/BuyButton.tsx).
// Google Play buys in the app where it is available; elsewhere the same page of the site opens in the browser.
export default function Buy() {
  const { t, locale: L, base } = useApp();
  const everything = useLocalSearchParams<{ for?: string }>().for === 'all';
  const billing = useBilling();
  useEffect(() => { track('buy_opened', { for: everything ? 'all' : 'default' }); }, [everything]);
  const { me } = useMe();
  const personal = useRemote('/tariffs', isTariffs);
  const pair = useRemote('/tariffs?product=pair', isTariffs);
  const terms = useRemote('/individual-orders/terms', isIndividualTerms);
  const { title, features, priceLabel, periodLabel, capLabel } = plansForLocale(L);
  const access = useProductAccess('personal');
  const T = D.individualSale;
  const items: TariffItem[] = [
    ...(personal.data?.items.filter(x => x.period_days === null) ?? []),
    ...(pair.data?.items.filter(x => x.period_days === null && x.products?.[0] === 'pair') ?? []),
    ...(personal.data?.items.filter(x => x.period_days !== null) ?? []),
  ];
  const site = (path: string) => { void WebBrowser.openBrowserAsync(`${base}/${L}${path}`); };
  const choose = (item: TariffItem) => {
    if (item.products?.[0] === 'pair') return openTab('/compatibility' as Href);
    if (!billing.canPurchase) return site(`/pay/${item.id}`);
    if (item.period_days !== null) return router.push('/purchase?product=month' as Href);
    if (!me) return openTab('/matrix' as Href);
    router.push(`/purchase?product=single&birth=${me.birth}&sex=${me.sex}` as Href);
  };
  const price = (item: TariffItem) => (billing.canPurchase && billing.price(item.id as ProductId)) || priceLabel(item as Tariff);
  // the store's subscription during the sale: its offer's price, the base plan's crossed beside it
  const was = (item: TariffItem) => (billing.canPurchase && billing.regular?.(item.id as ProductId)) || null;
  // a store's subscription renews by itself: the site's «open for 3 months, no automatic charges» is not its term
  const store = billing.channel === 'apple' ? 'App Store' : 'Google Play';
  const lines = (item: TariffItem) => {
    const all = features(item as Tariff);
    if (!billing.canPurchase || item.period_days === null) return all;
    const site = new Set([D.pay.openedFor[L](periodLabel(item as Tariff)), D.pay.noAutomaticCharges[L]]);
    const renewal = was(item) || price(item);
    return [...all.filter(line => !site.has(line)), t(`Продлевается автоматически: ${renewal} каждые 3 месяца`, `Renews automatically: ${renewal} every 3 months`),
      t(`Отмена в ${store} в любой момент`, `Cancel anytime in ${store}`)];
  };
  // the site's PayChoice/Plans: a subscriber has everything automatic open, and a region without payment gets one line
  const subscribed = access.unlimited;
  const unpayable = !billing.canPurchase && personal.data?.payment_providers?.length === 0;
  const premium = items.reduce<TariffItem | undefined>((a, b) => (!a || b.price > a.price ? b : a), undefined);
  const one = terms.data ? onePrice(tableOf(terms.data)) : null;
  // after three paid readings the regular price is crossed beside it, as everywhere on the site (docs/pricing.md)
  const regular = terms.data ? oneRegular(tableOf(terms.data)) : null;
  const year = terms.data?.default_year || defaultYearFor(moscowDay());
  // T-Bank: the site's /pay itself, one to one; its «Купить» goes through the app's payment. A guest sees the prices too:
  // the site's form inside the window asks a guest to sign in to the app instead of taking mail and password (PayForm)
  if (billing.channel === 'pending') return <Page newReading={false}><RemoteStatus loading reload={billing.retry} /></Page>;
  if (billing.channel === 'broken') return <PaymentDown />;
  if (billing.channel === 'offline') return <Page newReading={false}><RemoteStatus loading={false} error={billing.error} reload={billing.retry} /></Page>;
  if (billing.channel === 'tbank') return <WebPage path={everything ? '/pay?for=all' : '/pay'} />;
  if (billing.channel === 'none') return <Page newReading={false}><LuxCard style={s.card}><Text testID="buy-unavailable" style={s.feature}>
    {t('Покупки в этой версии приложения недоступны.', 'Purchases are not available in this version of the app.')}</Text></LuxCard></Page>;
  return <Page newReading={false}>
    <RemoteStatus {...personal} />
    <Text style={s.lead}>{subscribed ? T.leadSubscribed[L] : T.lead[L]}</Text>
    {subscribed ? <LuxCard style={s.card}><Text testID="buy-subscribed" style={s.feature}>
      {T.subscribedLine[L](access.until ? formats(L).dateLabel(access.until.slice(0, 10), L) : '')}</Text></LuxCard> : <>
    <Text style={s.divider}>{T.autoDivider[L]}</Text>
    {unpayable ? <LuxCard style={s.card}><Text testID="buy-unavailable" style={s.feature}>{D.pay.regionUnavailable[L]}</Text></LuxCard>
    : items.map(item => <LuxCard key={item.id} style={s.card}>
      {items.length > 1 && <Kick>{`${capLabel(item as Tariff)}${item.id === premium?.id ? ` · ${D.pay.betterValue[L]}` : ''}`}</Kick>}
      <Text accessibilityRole="header" style={s.title}>{title(item as Tariff)}</Text>
      <Text style={s.price}>{price(item)} {was(item) ? <Text testID={`buy-was-${item.id}`} style={s.was}>{was(item)} </Text> : null}<Text style={s.period}>{periodLabel(item as Tariff)}</Text></Text>
      {lines(item).map(line => <Text key={line} style={s.feature}>{`✓  ${line}`}</Text>)}
      <LuxButton testID={`buy-${item.id}`} title={D.pay.buyFor[L](price(item))} onPress={() => choose(item)} />
    </LuxCard>)}
    </>}
    <Text style={[s.divider, { color: GOLD_INK }]}>{T.goldDivider[L]}</Text>
    <Pressable testID="buy-individual" accessibilityRole="link" onPress={() => openTab('/individual' as Href)}>
      <LuxCard style={[s.card, s.gold]}>
        <Kick style={{ color: GOLD_INK }}>{`${T.goldCapLeft[L]} · ${T.goldCapRight[L]}`}</Kick>
        <Text style={s.title}>{T.heading[L]}</Text>
        {/* through a store the order is paid in its currency, which the landing shows: no rouble price here */}
        {one !== null && !billing.canPurchase && <Text style={s.price}>{`${t('от', 'from')} ${rub(one, L)}`}{regular !== null && regular > one &&
          <Text testID="buy-individual-was" style={s.was}>{`  ${rub(regular, L)}`}</Text>}</Text>}
        <Text style={s.feature}>{`${T.setOne[L]} · ${T.setSelfYear[L](year)} · ${T.setCouple[L]}`}</Text>
        {terms.data?.payable === false && <Text testID="buy-individual-region" style={s.note}>{D.pay.regionUnavailable[L]}</Text>}
      </LuxCard>
    </Pressable>
  </Page>;
}

const s = themed(() => StyleSheet.create({
  lead: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: lux.ink },
  divider: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, letterSpacing: 1, textTransform: 'uppercase', color: lux.muted },
  card: { gap: 8 },
  gold: { borderWidth: 1.5, borderColor: '#c9a24f' },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 29, color: lux.ink },
  price: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, color: lux.ink },
  period: { fontFamily: fonts.body, fontSize: 14, color: lux.muted },
  was: { fontFamily: fonts.body, fontSize: 16, color: lux.muted, textDecorationLine: 'line-through' },
  feature: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: lux.ink },
  note: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted },
}));
