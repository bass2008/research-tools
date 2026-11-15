import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { D } from '@/lib/i18n';
import { forLocale as formats } from '@/lib/i18n/format';
import { COUPLE_CARDS, DEFAULT_PRICES, EMPTY_CART, KIND_CARDS, SELF_YEAR_CARDS, SETS, cartFromQuery, cartQuery, defaultYearFor, quote, setOf, workdaysFrom,
  type Cart, type SetKey } from '@/lib/individualPricing';
import { priceWords, rub as rubIn } from '@/lib/individualMoney';
import { moscowDay } from '@/lib/today';
import { EXAMPLE_SLUGS } from '@/lib/individualExampleSlugs';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isIndividualPage, isIndividualTerms } from '../../native/contracts';
import { IndividualRow, byCabinetOrder } from '../../components/IndividualRow';
import { Page, fonts } from '../../components/ui';
import { LuxCard } from '../../components/lux/Surfaces';
import { LuxButton } from '../../components/lux/LuxButton';
import { lux } from '../../components/lux/palette';
import { ArcanumImage } from '../../components/ArcanumImage';
import { Kick, TextLink } from '../../components/today/parts';
import { useNavigate } from '../../components/AppLink';
import { CARD } from '../../components/cardSize';
import { c, themed } from '../../theme/scheme';

// the site's landing keeps its own gold (.ilp --gold, --gold2) in the light design too
const GOLD = '#b8902a', GOLD2 = '#94721c';
type OneKind = 'personal' | 'pair' | 'year' | 'child';
const ONE_KINDS: readonly OneKind[] = ['personal', 'pair', 'year', 'child'];

// **bold** inside the shared landing texts
function Rich({ text, style }: { text: string; style: object }) {
  return <Text style={style}>{text.split('**').map((part, i) => i % 2 ? <Text key={i} style={{ fontFamily: fonts.bold }}>{part}</Text> : part)}</Text>;
}

// The «Для вас» tab: the site's Individual landing (/individual) in the order of its sections, on the same
// texts (D.individualLanding, D.individualSale) and prices (quote()). Ordering happens on the site.
export default function Individual() {
  const { t, locale: L, base, session } = useApp();
  const navigate = useNavigate();
  const TL = D.individualLanding, T = D.individualSale;
  const params = useLocalSearchParams<Record<string, string>>();
  const terms = useRemote('/individual-orders/terms', isIndividualTerms);
  const mine = useRemote(session && !session.deletion ? '/individual-readings?page=1&page_size=20' : null, isIndividualPage, { private: true });
  const prices = terms.data?.prices ?? DEFAULT_PRICES;
  const bought = terms.data?.bought ?? 0;
  const after = bought >= 3;
  const rub = (n: number) => rubIn(n, L);
  const PW = priceWords(prices, L);
  const today = moscowDay();
  const latest = formats(L).dateLabel(workdaysFrom(today, 3), L);
  // a link into the tab carries a set the way the site's address does (`personal=1&year=1&y=2027`)
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === 'string')).toString();
  const asked = cartFromQuery(key => new URLSearchParams(query).get(key) ?? '');
  const year = asked.year ?? defaultYearFor(today);
  const pick = (): { set: SetKey | null; kind: OneKind } => {
    const found = asked.cart ? setOf(asked.cart) : null;
    const kind = found?.kind === 'personal' && asked.preset.childFirst ? 'child' : found?.kind ?? 'personal';
    return { set: found && found.set !== 'custom' ? found.set : null, kind };
  };
  const [oneKind, setOneKind] = useState<OneKind>(() => pick().kind);
  const [marked, setMarked] = useState<SetKey | null>(() => pick().set);
  // the tab stays mounted: a new link into it re-reads its set
  const [seen, setSeen] = useState(query);
  if (seen !== query) { const p = pick(); setSeen(query); setOneKind(p.kind); setMarked(p.set); }
  const oneCart: Cart = { ...EMPTY_CART, [oneKind === 'child' ? 'personal' : oneKind]: 1 };
  const carts: Record<SetKey, Cart> = { one: oneCart, selfYear: SETS.selfYear('personal'), couple: SETS.couple('personal') };
  const order = (key: SetKey) => {
    const preset = key === 'one' && oneKind === 'child' ? { childFirst: true } : key === 'one' ? {} : asked.preset;
    // the order form, its checks and the payment live on the site: the same account opens it in the browser
    void WebBrowser.openBrowserAsync(`${base}/${L}/individual?${cartQuery(carts[key], year, preset)}#order`);
  };
  const was = (cart: Cart) => {
    const regular = quote(cart, 0, prices).total;
    return after && regular > quote(cart, bought, prices).total ? rub(regular) : null;
  };
  const example = (slug: string) => { void navigate(`${base}/${L}/matrix/individual-example/${slug}`); };
  const exampleLabel = (slug: keyof typeof T.exampleSeo) => {
    const seo = T.exampleSeo[slug];
    return seo.title?.[L] ?? (L === 'ru' ? `Пример ${seo.about.ru}` : `Example of ${seo.about.en}`);
  };
  const kindName: Record<OneKind, string> = { personal: T.kindPersonal[L], pair: T.kindPair[L], year: T.kindAnyYear[L], child: T.childTag[L] };
  const plan = (key: SetKey) => key === 'one' ? {
    title: T.setOne[L], tagline: TL.oneTagline[L], desc: TL.kindDesc[L][oneKind](oneKind === 'personal' ? TL.yourDate[L] : String(year)),
    sub: after ? T.afterThreeSub[L](PW) : T.setOneSub[L], example: oneKind, exampleLabel: TL.exLabel[L][oneKind],
    cards: KIND_CARDS[oneKind === 'child' ? 'personal' : oneKind],
  } : key === 'selfYear' ? {
    title: T.setSelfYear[L](year), tagline: TL.selfYearTagline[L](year), desc: TL.selfYearDesc[L](year),
    sub: after ? T.afterThreeSub[L](PW) : T.separately[L](rub(prices.first * 2)), example: 'year', exampleLabel: TL.exLabel[L].year, cards: SELF_YEAR_CARDS,
  } : {
    title: T.setCouple[L], tagline: TL.coupleTagline[L], desc: TL.coupleDesc[L],
    sub: after ? T.afterThreeSub[L](PW) : `${T.separately[L](rub(prices.first * 3))} · ${T.coupleExtra[L](PW)}`,
    example: 'pair', exampleLabel: TL.exLabel[L].pair, cards: COUPLE_CARDS,
  };

  return <Page tab>
    <View testID="individual-hero" style={s.hero}>
      <Kick style={{ color: GOLD2 }}>{TL.kicker[L]}</Kick>
      <Text accessibilityRole="header" style={s.h1}>{TL.h1[L]}</Text>
      <View style={s.fan} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {KIND_CARDS.personal.map((n, i) => <View key={n} style={[s.fanCard, { transform: [{ rotate: `${(i - 1) * 7}deg` }] }]}><ArcanumImage n={n} width={CARD.s} decorative /></View>)}
      </View>
      <Rich style={s.meta} text={TL.meta[L](rub(quote(SETS.one('personal'), bought, prices).total))} />
      <LuxButton testID="individual-order" tone="siteGold" title={T.reportOfferOrder[L](rub(quote(SETS.one('personal'), bought, prices).total))}
        onPress={() => { void WebBrowser.openBrowserAsync(`${base}/${L}/individual?${cartQuery(SETS.one('personal'))}#order`); }} />
      <TextLink color={GOLD2} testID="individual-example" title={TL.readExample[L]} onPress={() => example('personal')} />
      <Text style={s.muted}>{TL.aiLine[L]}</Text>
    </View>

    {!!mine.data?.items.length && <LuxCard style={s.card}>
      <Kick style={{ color: GOLD2 }}>{t('Ваши индивидуальные разборы', 'Your individual readings')}</Kick>
      {byCabinetOrder(mine.data.items).map(row => <IndividualRow key={row.id} row={row} />)}
    </LuxCard>}

    <LuxCard style={s.card}>
      <Text accessibilityRole="header" style={s.h2}>{TL.whoTitle[L]}</Text>
      <Text style={s.body}>{TL.whoLead[L]}</Text>
      {TL.proc[L].map(([h, text], i) => <Text key={h} style={s.body}><Text style={{ fontFamily: fonts.bold }}>{`${i + 1}. ${h} `}</Text>{text}</Text>)}
    </LuxCard>

    {/* the site's .lp-cmp: three columns, the individual one in the middle, each row's label across the table */}
    <View testID="individual-compare" accessibilityLabel={TL.cmpLabel[L]} style={s.cmp}>
      <View style={s.cmpLine}>{TL.cmpHead[L].map(([h, price], i) => <View key={h} style={[s.cmpCell, i === 1 && s.cmpMid]}>
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.cmpHead, i === 1 && { color: GOLD2 }]}>{h}</Text>
        <Text style={s.cmpPrice}>{i === 1 ? rub(quote(SETS.one('personal'), bought, prices).total) : price}</Text>
      </View>)}</View>
      {TL.cmpRows[L].map(([label, ...cells]) => <View key={label} style={s.cmpBlock}>
        <Text style={s.cmpLabel}>{label}</Text>
        <View style={s.cmpLine}>{cells.map((value, i) => <View key={i} style={[s.cmpCell, i === 1 && s.cmpMid]}>
          <Text style={[s.cmpValue, i === 1 && { fontFamily: fonts.bold }]}>{value}</Text>
        </View>)}</View>
      </View>)}
    </View>

    <View testID="individual-prices" style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={s.h2}>{T.heading[L]}</Text>
      <Text style={s.body}>{T.sub[L]}</Text>
      {after && <Text style={s.body}><Text style={{ fontFamily: fonts.bold }}>{`${T.perkThreeStrong[L](bought)} `}</Text>{T.perkThree[L](PW)}</Text>}
      {(['one', 'selfYear', 'couple'] as const).map(key => {
        const info = plan(key), cart = carts[key], old = was(cart);
        return <View key={key} testID={`individual-set-${key}`}><LuxCard style={[s.card, (marked === key || (!marked && key === 'selfYear')) && s.setOn]}>
          {key === 'selfYear' && <Text style={s.ribbon}>{TL.ribbon[L]}</Text>}
          <View style={s.planHead}>
            <View style={{ flex: 1, gap: 4 }}><Text style={s.setTitle}>{info.title}</Text><Text style={s.tagline}>{info.tagline}</Text></View>
            <View style={s.cardRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {info.cards.map(n => <ArcanumImage key={n} n={n} width={30} decorative />)}</View>
          </View>
          {key === 'one' && <View style={s.kinds} accessibilityRole="radiogroup">
            {ONE_KINDS.map(kind => <Pressable key={kind} testID={`individual-kind-${kind}`} accessibilityRole="radio" accessibilityLabel={kindName[kind]}
              accessibilityState={{ selected: oneKind === kind }} onPress={() => setOneKind(kind)} style={[s.kind, oneKind === kind && s.kindOn]}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[s.kindText, oneKind === kind && s.kindTextOn]}>
                {kind === 'child' ? kindName.child.split(' ')[0] : kindName[kind]}</Text>
            </Pressable>)}
          </View>}
          <Rich style={s.body} text={info.desc} />
          <View style={s.priceRow}><Text style={s.setPrice}>{rub(quote(cart, bought, prices).total)}</Text>{old && <Text style={s.was}>{old}</Text>}</View>
          <Text style={s.muted}>{info.sub}</Text>
          {key === 'selfYear' ? <LuxButton testID={`individual-choose-${key}`} tone="siteGold" title={T.choose[L]} onPress={() => order(key)} />
            : <Pressable testID={`individual-choose-${key}`} accessibilityRole="button" onPress={() => order(key)}
                style={({ pressed }) => [s.ghost, pressed && { opacity: 0.7 }]}><Text style={s.ghostText}>{T.choose[L]}</Text></Pressable>}
          <TextLink color={GOLD2} testID={`individual-set-example-${key}`} title={`${info.exampleLabel} →`} onPress={() => example(info.example)} />
        </LuxCard></View>;
      })}
      <View style={s.noSub}><Rich style={s.body} text={TL.noSub[L]} /></View>
      {terms.data?.payable === false
        ? <Text testID="individual-region" style={s.body}>{D.pay.regionUnavailable[L]}</Text>
        : <Text style={s.muted}>{t('Заказ оформляется на сайте — тем же аккаунтом.', 'The order is placed on the website, with the same account.')}</Text>}
    </View>

    <LuxCard style={s.card}>
      <Text accessibilityRole="header" style={s.h2}>{TL.howTitle[L]}</Text>
      {TL.howSteps[L](latest).map(([h, text]) => <Text key={h} style={s.body}><Text style={{ fontFamily: fonts.bold }}>{`${h} `}</Text>{text}</Text>)}
      <Text style={s.h3}>{TL.guarTitle[L]}</Text>
      {TL.guar[L](latest).map(g => <Text key={g} style={s.body}>{`·  ${g}`}</Text>)}
    </LuxCard>

    <LuxCard style={s.card}>
      <Kick style={{ color: GOLD2 }}>{t('Примеры разборов', 'Sample readings')}</Kick>
      {EXAMPLE_SLUGS.map(slug => <TextLink color={GOLD2} key={slug} testID={`individual-example-${slug}`} title={`${exampleLabel(slug)} →`} onPress={() => example(slug)} />)}
    </LuxCard>

    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={s.h2}>{TL.faqTitle[L]}</Text>
      {T.faq[L].map(([q, a]) => <Faq key={q} q={q} a={a} />)}
    </View>
  </Page>;
}

function Faq({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return <LuxCard style={s.card}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
    <Text style={s.faqQ}>{q}</Text>
  </Pressable>{open && <Text style={s.body}>{a}</Text>}</LuxCard>;
}

const s = themed(() => StyleSheet.create({
  hero: { gap: 12, paddingTop: 4 },
  h1: { fontFamily: fonts.display, fontSize: 32, lineHeight: 37, color: lux.ink },
  h2: { fontFamily: fonts.display, fontSize: 25, lineHeight: 30, color: lux.ink },
  h3: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 22, color: lux.ink, marginTop: 6 },
  fan: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 8 },
  fanCard: { borderRadius: 6, boxShadow: c('0 10px 18px -10px #4a3a1a99') },
  meta: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 22, color: lux.muted },
  card: { gap: 10 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.ink },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted },
  cmp: { borderWidth: 1, borderColor: c('#e2d6bd'), borderRadius: 14, overflow: 'hidden', backgroundColor: c('#fffdf8') },
  cmpLine: { flexDirection: 'row' },
  cmpBlock: { borderTopWidth: 1, borderColor: c('#e8dfcb'), backgroundColor: c('#faf6ec') },
  cmpCell: { flex: 1, paddingHorizontal: 8, paddingVertical: 9 },
  cmpMid: { backgroundColor: '#f4e9cb' },
  cmpHead: { fontFamily: fonts.bold, fontSize: 11.5, lineHeight: 14, color: lux.ink },
  cmpPrice: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 19, color: lux.ink, marginTop: 3 },
  cmpLabel: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, letterSpacing: 1, textTransform: 'uppercase', color: lux.muted, paddingHorizontal: 8, paddingTop: 8 },
  cmpValue: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: lux.ink },
  kinds: { flexDirection: 'row', gap: 3, padding: 3, borderRadius: 999, backgroundColor: '#f1ebdf' },
  kind: { flex: 1, minHeight: 36, paddingHorizontal: 4, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  kindOn: { backgroundColor: '#fffdf8', boxShadow: '0 2px 6px -3px #281e0a59' },
  kindText: { fontFamily: fonts.bold, fontSize: 12.5, color: '#6c6d72' },
  kindTextOn: { color: '#1b2536' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 },
  ghost: { minHeight: 46, borderRadius: 999, borderWidth: 1.5, borderColor: '#1b2536', alignItems: 'center', justifyContent: 'center' },
  ghostText: { fontFamily: fonts.bold, fontSize: 15, color: '#1b2536' },
  setOn: { borderWidth: 2, borderColor: GOLD },
  planHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardRow: { flexDirection: 'row', gap: 3 },
  tagline: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: GOLD2 },
  noSub: { padding: 12, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#d6c8aa' },
  ribbon: { alignSelf: 'flex-start', fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: GOLD2 },
  was: { fontFamily: fonts.body, fontSize: 15, color: lux.muted, textDecorationLine: 'line-through' },
  setTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 27, color: lux.ink },
  setPrice: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: GOLD2 },
  faqQ: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 22, color: lux.ink },
}));
