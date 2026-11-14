import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { arcanumTitle } from '../daily/arcanumTitles';
import { useApp } from '../state/AppState';
import { dailyContent } from '../daily/content';
import { useDailySelection } from '../daily/DailyProvider';
import type { DailySelection } from '../daily/calendar';
import { ArcanumImage } from './ArcanumImage';
import { Action, Body, Card, Heading, fonts } from './ui';
import { Kicker } from './DesignElements';
import { ShareCard } from './ShareCard';
import { GoldText, LuxButton, LuxCard, NightSurface, Ornament, TarotCard, lux } from './lux';
import { c } from '../theme/scheme';
import { CARD } from './cardSize';
import { useCards } from './today/corpus';
import { todayUi } from '@/lib/today/ui';

export function DailyTheme({ showAction = true, children, luxury = false, compact = false, shared = false, selection, offset = 0 }: {
  showAction?: boolean; children?: ReactNode; luxury?: boolean; compact?: boolean; shared?: boolean;
  // another day than today: its theme and how far it is, «Для всех · 15 ноября»
  selection?: DailySelection; offset?: number;
}) {
  const { locale } = useApp();
  const current = useDailySelection();
  const day = selection ?? current;
  const content = dailyContent(locale, day.arcanum);
  const { cards } = useCards();
  const [y, m, d] = day.dateKey.split('-').map(Number);
  const card = cards.theme({ i: offset, date: new Date(y, m - 1, d, 12), n: day.arcanum, points: {}, lit: [] });
  // the same card as the site's: the theme is one for everyone, so it says so and offers the step
  if (compact) return <View testID="daily-theme"><LuxCard style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Kicker>{card.kick}</Kicker>
        <Text style={{ fontFamily: fonts.display, fontSize: 21, lineHeight: 26, color: lux.ink, fontVariant: ['lining-nums'] }}>{card.head}</Text>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontStyle: 'italic', fontSize: 19, lineHeight: 24, color: c('#0b6a65') }}>{card.title}</Text>
      </View>
      <View style={{ borderRadius: 6, boxShadow: c('0 10px 18px -8px #4a3a1a90, 0 0 0 1px #d6bb7e') }}>
        <ArcanumImage n={day.arcanum} width={CARD.m} decorative />
      </View>
    </View>
    <Text style={{ fontFamily: fonts.body, fontStyle: 'italic', fontSize: 15, lineHeight: 22, color: lux.ink }}>{card.question}</Text>
    <View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: c('#efe7d4') }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: lux.ink }}>
        <Text style={{ fontFamily: fonts.bold }}>{`${card.step.label} `}</Text>{card.step.text}
      </Text>
    </View>
    {showAction && <Pressable testID="open-daily-theme" accessibilityRole="link" onPress={() => router.push(selection ? { pathname: '/encyclopedia/today', params: { date: day.dateKey } } : '/encyclopedia/today')} hitSlop={6}
      style={({ pressed }) => [{ minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' }, pressed && { opacity: 0.6 }]}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 14, lineHeight: 21, color: lux.teal }}>{`${card.more.label}\u00A0→`}</Text>
    </Pressable>}
    {shared ? <View style={{ gap: 6, borderTopWidth: 1, borderColor: c('#d6bb7e66'), paddingTop: 10 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: lux.muted }}>{card.shareNote}</Text>
      <ShareCard content={{ kind: 'daily', arcanum: day.arcanum, dateKey: day.dateKey }} />
    </View> : <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: lux.muted }}>
      {card.forAll}</Text>}
    {children}
  </LuxCard></View>;
  if (luxury) return <View testID="daily-theme"><NightSurface>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 11, lineHeight: 18,
        letterSpacing: 2.3, textTransform: 'uppercase', color: lux.goldLight }}>{todayUi(locale).theme.kick}</Text>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, color: lux.goldLight }}>✧</Text>
    </View>
    <View style={{ alignItems: 'center', gap: 20, paddingTop: 12 }}>
      <TarotCard n={day.arcanum} dayKey={day.dateKey} width={168} />
      <GoldText light style={{ fontSize: 23, lineHeight: 29, textAlign: 'center' }}>
        {`${day.arcanum} · ${arcanumTitle(locale, day.arcanum)}`}
      </GoldText>
    </View>
    <Ornament light />
    <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 31,
      lineHeight: 35, color: lux.cream }}>{content.title}</Text>
    <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 24, color: c('#f1ecdc') }}>{content.question}</Text>
    {showAction && <LuxButton testID="open-daily-theme" title={todayUi(locale).theme.read}
      onPress={() => router.push(selection ? { pathname: '/encyclopedia/today', params: { date: day.dateKey } } : '/encyclopedia/today')} />}
    <ShareCard content={{ kind: 'daily', arcanum: day.arcanum, dateKey: day.dateKey }} light />
    {children}
  </NightSurface></View>;
  return <View testID="daily-theme">
    <Card style={{ gap: 18, padding: 22 }}>
      <Kicker>{todayUi(locale).theme.kick}</Kicker>
      <View style={{ alignItems: 'center', gap: 14 }}>
        <ArcanumImage n={day.arcanum} width={152} decorative />
        <Body muted>{`${day.arcanum} · ${arcanumTitle(locale, day.arcanum)}`}</Body>
      </View>
      <Heading>{content.title}</Heading>
      <Body>{content.question}</Body>
      {showAction && <Action testID="open-daily-theme" title={todayUi(locale).theme.read}
        onPress={() => router.push(selection ? { pathname: '/encyclopedia/today', params: { date: day.dateKey } } : '/encyclopedia/today')} />}
      <ShareCard content={{ kind: 'daily', arcanum: day.arcanum, dateKey: day.dateKey }} />
      {children}
    </Card>
  </View>;
}
