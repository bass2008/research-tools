import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../../state/AppState';
import { ArcanumImage } from '../ArcanumImage';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { CARD } from '../cardSize';
import { useNavigate } from '../AppLink';
import { LockNote, TextLink } from './parts';
import { useCards } from './corpus';
import { c, themed } from '../../theme/scheme';
import { todayUi } from '@/lib/today/ui';

export function PointCard({ i, date, lit, points, paid, onChapter, onMatrix }: {
  i: number; date: Date; lit: string[]; points: Record<string, number>; paid: boolean;
  onChapter: (key: string) => void; onMatrix: (symbol: string) => void;
}) {
  const { locale } = useApp();
  const { cards } = useCards();
  const [pick, setPick] = useState<string | null>(null);
  const fk = pick && lit.includes(pick) ? pick : lit[0];
  if (!fk) return null;
  const m = cards.point({ i, date, lit, focus: fk, points, paid });
  const link = m.section.link.to;
  return <View testID="my-day-point-card"><LuxCard style={s.card}>
    <Text style={s.kick}>{m.kick}</Text>
    {m.tabs.length > 0 && <View style={s.tabs} accessibilityRole="tablist">
      {m.tabs.map(tab => <Pressable key={tab.key} testID={`point-tab-${tab.key}`} accessibilityRole="tab" accessibilityState={{ selected: tab.key === fk }}
        onPress={() => setPick(tab.key)} style={({ pressed }) => [s.tab, tab.key === fk && s.tabOn, pressed && { opacity: 0.7 }]}>
        <Text style={[s.tabText, tab.key === fk && s.tabTextOn]}>{tab.label}</Text>
      </Pressable>)}
    </View>}
    <View style={s.row}>
      <ArcanumImage n={m.n} width={CARD.m} decorative />
      <View style={{ flex: 1, gap: 6 }}>
        <Text testID="point-card-title" accessibilityRole="header" style={s.title}>{m.title}</Text>
        <Text style={s.hint}>{m.hint}</Text>
        <Text style={s.arc}>{`${m.here} `}<Text style={{ fontFamily: fonts.bold }}>{`${m.n} · ${m.name}`}</Text></Text>
      </View>
    </View>
    {m.text && <Text testID="point-card-text" style={s.text}>{m.text.text}</Text>}
    <View style={{ gap: 4 }}>
      <Text style={s.hint}>{m.section.lede}</Text>
      <TextLink testID="point-card-chapter" title={m.section.link.label} onPress={() => { if (link.kind === 'section') onChapter(link.key); }} />
      {m.section.locked && <LockNote>{cards.lockNote}</LockNote>}
      {m.centre && <>
        <Text style={s.hint}>{m.centre.text}</Text>
        <TextLink testID="point-card-reading" title={m.centre.link.label} onPress={() => router.navigate('/matrix')} />
      </>}
      <TextLink testID="point-card-matrix" title={todayUi(locale).showOnMatrix} onPress={() => onMatrix(fk)} />
      {m.back && <TextLink testID="point-card-back" title={m.back} onPress={() => setPick(null)} />}
    </View>
  </LuxCard></View>;
}

export function NoPointCard({ i, date, birth }: { i: number; date: Date; birth: string }) {
  const navigate = useNavigate();
  const { cards } = useCards();
  const m = cards.noPoint({ i, date, birth });
  return <View testID="my-day-no-point"><LuxCard style={s.card}>
    <Text style={s.kick}>{m.kick}</Text>
    <Text accessibilityRole="header" style={s.title}>{m.title}</Text>
    <Text style={s.text}>{m.lede}</Text>
    <TextLink testID="my-day-no-point-article" title={m.link.label} onPress={() => { void navigate(`/encyclopedia/arcanum/${m.n}`); }} />
    <Text style={s.hint}>{m.hint}</Text>
  </LuxCard></View>;
}

const s = themed(() => StyleSheet.create({
  card: { gap: 12 },
  kick: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: lux.teal, textTransform: 'uppercase' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tab: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c('#c4d2d9'), justifyContent: 'center' },
  tabOn: { backgroundColor: lux.teal, borderColor: lux.teal },
  tabText: { fontFamily: fonts.bold, fontSize: 13, color: lux.ink },
  tabTextOn: { color: c('#ffffff') },
  row: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  title: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 23, color: lux.ink },
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: lux.muted },
  arc: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: lux.ink },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.ink },
}));
