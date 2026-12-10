import { useCallback, useMemo, useState } from 'react';
import { selectionHaptic } from '../native/haptics';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { SectionOut } from '@/lib/publicSpec';
import { useApp } from '../state/AppState';
import { addDays, dayOf, isEvening, keyOf, monthNumber, parseBirth, periodOf, yearOf } from '@/lib/today/model';
import { FREE_CHAPTERS } from '@/lib/today/points';
import { useDayJournal } from '../state/useDayJournal';
import { ArcanumImage } from './ArcanumImage';
import { Icon } from './BrandArt';
import { fonts } from './ui';
import { LuxCard } from './lux/Surfaces';
import { lux } from './lux/palette';
import { TodayDial } from './today/TodayDial';
import { NoPointCard, PointCard } from './today/PointCard';
import { useCards } from './today/corpus';
import { FoldArrow, Kick, LockNote, PagerButton, RingIcon, TextLink, capital } from './today/parts';
import { useNavigate } from './AppLink';
import { c, themed } from '../theme/scheme';
import { CARD } from './cardSize';
import { todayPhrases } from '@/lib/today/phrases';
import { todayUi } from '@/lib/today/ui';
import { openTab } from '../native/tabs';


interface MyDayProps {
  birth: string; points: Record<string, number>; dateKey: string;
  sections?: SectionOut[]; onChapter?: (key: string) => void; onSelect?: (index: number) => void; onRing?: (ring: 'month' | 'year') => void;
}
export function MyDay(props: MyDayProps) {
  return <MyDayContent key={`${props.birth}:${props.dateKey}`} {...props} />;
}

function MyDayContent({ birth, points, dateKey, sections = [], onChapter, onSelect, onRing }: MyDayProps) {
  const { locale } = useApp();
  const [selected, setSelected] = useState(0);
  const [dayOpen, setDayOpen] = useState(false);
  const navigate = useNavigate();
  const { journal } = useDayJournal(birth);
  const parsed = useMemo(() => parseBirth(birth), [birth]);
  const today = useMemo(() => { const [y, m, d] = dateKey.split('-').map(Number); return new Date(y, m - 1, d, 12); }, [dateKey]);
  const week = useMemo(() => parsed ? Array.from({ length: 7 }, (_, i) => dayOf(parsed, points, addDays(today, i))) : [], [parsed, points, today]);
  const weekdays = useMemo(() => week.map(day => todayPhrases(locale).weekdayShort(day.date.getDay()).toUpperCase()), [week, locale]);
  const base = parsed && { month: monthNumber(parsed, today.getFullYear(), today.getMonth() + 1),
    year: yearOf(parsed, today.getFullYear(), today.getMonth() + 1), period: periodOf(today.getMonth() + 1) };
  const todayArcanum = week[0]?.n;
  useFocusEffect(useCallback(() => {
    const visit = () => {
      if (todayArcanum && AppState.currentState === 'active') {
        void journal.visit(dateKey, todayArcanum).catch(() => { /* quiet: a note kept on the phone only */ });
      }
    };
    visit();
    const state = AppState.addEventListener('change', value => { if (value === 'active') visit(); });
    return () => state.remove();
  }, [journal, dateKey, todayArcanum]));
  const select = useCallback((index: number) => {
    selectionHaptic();
    const next = Math.max(0, Math.min(6, index));
    setSelected(next); onSelect?.(next);
  }, [onSelect]);
  const openPoint = useCallback((symbol: string) => {
    openTab({ pathname: '/matrix', params: { point: symbol, chapter: '', selection: String(Date.now()) } });
  }, []);
  const { cards } = useCards();
  const day = week[selected];
  if (!day || !parsed || !base) return null;
  const now = new Date(), evening = keyOf(now) === dateKey && isEvening(now);
  const dateLong = todayPhrases(locale).dateLong(day.date);
  // a section beyond the free ones is open: the reading is bought or there is a subscription
  const paid = sections.some(item => !item.locked && !FREE_CHAPTERS.has(item.key));
  const caption = cards.caption({ i: selected, date: day.date, birth, points, focus: null, paid });
  const energy = cards.energy({ i: selected, date: day.date, n: day.n });
  const fold = () => setDayOpen(open => !open);
  const monthName = capital(todayPhrases(locale).month(today.getMonth()));
  return <View style={s.stack}>
    <View style={s.dialWrap}>
      <TodayDial points={points} week={week} weekdays={weekdays} month={base.month} year={base.year} period={base.period}
        today={today} selected={selected} lit={day.where} evening={evening}
        onSelectDay={select} onPoint={openPoint} onRing={onRing}
        accessibilityLabel={todayUi(locale).dialMine} />
    </View>
    <View testID="today-plinth" style={s.plinth}>
      <View style={s.rail} accessibilityRole="tablist">
        {week.map((item, index) => {
          const active = index === selected;
          return <Pressable key={item.key} testID={`my-day-${index}`} accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${todayPhrases(locale).dateLong(item.date)}: ${item.n}`}
            onPress={() => select(index)}
            style={({ pressed }) => [s.railDay, active && s.railActive, pressed && { transform: [{ scale: 0.95 }] }]}>
            <Text style={[s.railWeekday, active && { color: lux.night }]}>
              {index === 0 ? todayUi(locale).rel.railToday : weekdays[index]}
            </Text>
            <Text style={[s.railNumber, active ? { color: lux.night } : index === 0 && { color: c('#9ff0e8') }]}>{item.n}</Text>
            <View style={[s.railDot, { opacity: item.where.length ? 1 : 0 }, active && { backgroundColor: lux.night }]} />
          </Pressable>;
        })}
      </View>
      {evening && selected === 0 && week[1] && (() => {
        const plate = cards.tomorrow({ birth, points, date: week[0].date });
        return <Pressable testID="my-day-evening" accessibilityRole="button" onPress={() => select(1)}
          style={({ pressed }) => [s.evening, pressed && { opacity: 0.7 }]}>
          <Text style={s.eveningTitle}>{plate.title}</Text>
          <Text style={s.eveningText}>{plate.light}</Text>
        </Pressable>;
      })()}
      <View style={s.nav}>
        <PagerButton night testID="my-day-prev" title={cards.ui.back} label={cards.ui.prevDay}
          disabled={selected === 0} onPress={() => select(selected - 1)} />
        <View style={s.navMid} accessibilityLiveRegion="polite">
          <Text style={s.navKick}>{cards.relative(selected)}</Text>
          <Text style={s.navDate} numberOfLines={2}>{dateLong}</Text>
        </View>
        <PagerButton night testID="my-day-next" title={cards.ui.next} label={cards.ui.nextDay}
          disabled={selected === 6} onPress={() => select(selected + 1)} />
      </View>
    </View>
    <View style={s.legend}>
      <View style={s.legendItem}><RingIcon ring="week" /><Text style={s.legendText}>{cards.ui.week}</Text></View>
      <View style={s.legendItem}><RingIcon ring="month" /><Text style={s.legendText}>{monthName}</Text></View>
      <View style={s.legendItem}><RingIcon ring="year" /><Text style={s.legendText}>{cards.ui.year(today.getFullYear())}</Text></View>
    </View>
    <View testID="my-day-card"><LuxCard style={s.caption}>
      {/* not accessible itself: its links stay separate for screen readers, the arrow is the control */}
      <Pressable testID="my-day-head" accessible={false} onPress={fold} style={({ pressed }) => [s.caption, pressed && { opacity: 0.75 }]}>
      <View style={s.captionRow}>
        <View style={s.captionCard}><ArcanumImage n={day.n} width={CARD.l} decorative /></View>
        <View style={{ flex: 1, gap: 8 }}>
          <Text testID="my-day-label" accessibilityRole="header" style={s.captionTitle}>{`${caption.lead}\u00A0· ${caption.n}\u00A0· ${caption.name}`}</Text>
          {!!caption.dayTitle && <Text style={s.captionDay}>{caption.dayTitle}</Text>}
          <Text testID="my-day-short" style={s.captionShort}>{caption.short}</Text>
        </View>
      </View>
      {caption.where ? <Pressable testID="my-day-point" accessibilityRole="button" onPress={() => openPoint(caption.where!.point)}
        style={({ pressed }) => [s.where, pressed && { opacity: 0.7 }]}>
        <Text style={s.whereText}>{caption.where.text}</Text>
        <Icon name="arrow" size={16} color={lux.teal} />
      </Pressable> : <Text testID="my-day-none" style={s.none}>{caption.none}</Text>}
      {caption.chapter && <View style={{ gap: 2 }}>
        <TextLink testID="my-day-chapter" title={caption.chapter.label}
          onPress={() => { const to = caption.chapter!.to; if (to.kind === 'section') onChapter?.(to.key); }} />
        {caption.chapter.locked && <LockNote>{cards.lockNote}</LockNote>}
      </View>}
      {!!caption.coincidence && <View style={s.together}>
        <Text testID="my-day-together" style={s.togetherText}>{`✧ ${caption.coincidence}`}</Text>
      </View>}
      {energy.day && <View style={s.step}><Text style={s.body}><Text style={{ fontFamily: fonts.bold }}>{`${energy.day.stepLabel} `}</Text>{energy.day.step}</Text></View>}
      </Pressable>
      {dayOpen && <View testID="my-day-more" style={s.caption}>
        {energy.day && <Text style={s.body}>{energy.day.text}</Text>}
        {energy.words.length > 0 && <View style={s.words}>{energy.words.map(word => <Text key={word} style={s.word}>{word}</Text>)}</View>}
        {energy.plus && <View style={{ gap: 4 }}>
          <Kick>{energy.plus.head}</Kick>
          {energy.plus.items.map(line => <Text key={line} style={s.item}>{`•  ${line}`}</Text>)}
        </View>}
        {energy.minus && <View style={{ gap: 4 }}>
          <Kick>{energy.minus.head}</Kick>
          {energy.minus.items.map(line => <Text key={line} style={s.item}>{`•  ${line}`}</Text>)}
        </View>}
        <TextLink testID="my-day-article" title={energy.link.label} onPress={() => { void navigate(`/encyclopedia/arcanum/${day.n}`); }} />
        <Text style={s.note}>{cards.honest}</Text>
        <Text style={[s.note, { paddingRight: 28 }]}>{`${energy.howCalc} `}
          <Text style={{ color: lux.teal, fontFamily: fonts.bold }} onPress={() => { void navigate('/encyclopedia/day'); }}>{energy.howLink.label}</Text>
        </Text>
      </View>}
      <FoldArrow testID="my-day-fold" open={dayOpen} onPress={fold} label={todayUi(locale).dayMore} />
    </LuxCard></View>
    {day.where.length ? <PointCard key={day.key} i={selected} date={day.date} lit={day.where} points={points} paid={paid}
      onChapter={key => onChapter?.(key)} onMatrix={openPoint} />
      : <NoPointCard i={selected} date={day.date} birth={birth} />}
  </View>;
}

const s = themed(() => StyleSheet.create({
  stack: { gap: 14 },
  dialWrap: { marginHorizontal: -10, marginBottom: -3 },
  plinth: { borderRadius: 24, padding: 10, gap: 10, backgroundColor: c('#0b3a3c'), borderWidth: 1, borderColor: c('#b69a5c80'),
    boxShadow: c('0 18px 30px -18px #05272fcc') },
  rail: { flexDirection: 'row', gap: 4 },
  railDay: { flex: 1, minWidth: 0, minHeight: 58, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 1,
    paddingTop: 6, paddingBottom: 8, backgroundColor: c('#ffffff0a') },
  railActive: { backgroundColor: lux.goldLight, boxShadow: c('0 6px 14px -6px #efd39acc') },
  railWeekday: { fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13, letterSpacing: 0.8, color: c('#d4dee4b8'), textTransform: 'uppercase' },
  railNumber: { fontFamily: fonts.display, fontSize: 23, lineHeight: 26, color: c('#efe6cf'), fontVariant: ['lining-nums'] },
  railDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: c('#5fd3c9') },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  evening: { borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c('#6fc9c0'), paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  eveningTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: c('#f3ecd9') },
  eveningText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: c('#9ff0e8') },
  navMid: { flex: 1, alignItems: 'center' },
  navKick: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 1.8, textTransform: 'uppercase', color: c('#9ff0e8') },
  navDate: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: c('#c9d6de'), textAlign: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 14, rowGap: 4, marginTop: -6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, color: lux.muted },
  legendHint: { textAlign: 'center', fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: c('#8c8270') },
  caption: { gap: 12 },
  captionRow: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  captionCard: { transform: [{ rotate: '-3deg' }], borderRadius: 7, boxShadow: c('0 12px 20px -10px #4a3a1a99') },
  captionTitle: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: lux.ink, fontVariant: ['lining-nums'] },
  captionDay: { fontFamily: fonts.display, fontStyle: 'italic', fontSize: 18, lineHeight: 23, color: c('#0b6a65') },
  captionShort: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c('#4b4f55') },
  where: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  whereText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, lineHeight: 21, color: lux.ink },
  none: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: lux.muted },
  together: { alignSelf: 'flex-start', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c('#d9efe9') },
  togetherText: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 19, color: c('#0b5f5a') },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.ink },
  step: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginRight: 28, backgroundColor: c('#efe7d4') },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  word: { paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, backgroundColor: c('#efe7d4'), fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: lux.ink },
  item: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: lux.ink },
  note: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: lux.muted },
}));
