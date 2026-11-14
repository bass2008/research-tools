import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../../state/AppState';
import { addDays, cellLit, dayNumber, dayOf, keyOf, monthNumber, noon, parseBirth, periodOf, themeOfDay, yearOf, type Birth, type Day } from '@/lib/today/model';
import { energyColor, energyInk } from '../../daily/todayModel';
import { useNavigate } from '../AppLink';
import { ArcanumImage } from '../ArcanumImage';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { Kick, PagerButton, TextLink, capital } from './parts';
import { useCards } from './corpus';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../cardSize';
import { todayPhrases } from '@/lib/today/phrases';
import { todayUi } from '@/lib/today/ui';

interface Marks { today: string }
// lived days in full colour, the days ahead faded
const alphaOf = (key: string, marks: Marks) => key > marks.today ? 0.2 : 1;

export function TodayCells({ birth, points, dateKey }: { birth: string; points: Record<string, number>; dateKey: string }) {
  const parsed = useMemo(() => parseBirth(birth), [birth]);
  const marks = useMemo<Marks>(() => ({ today: dateKey }), [dateKey]);
  const today = useMemo(() => { const [y, m, d] = dateKey.split('-').map(Number); return noon(y, m - 1, d); }, [dateKey]);
  if (!parsed) return null;
  return <View style={{ gap: 22 }}>
    <WeekCells parsed={parsed} points={points} today={today} marks={marks} />
    <MonthCells parsed={parsed} points={points} today={today} marks={marks} />
    <YearCells parsed={parsed} points={points} today={today} marks={marks} />
  </View>;
}

interface CellsProps { parsed: Birth; points: Record<string, number>; today: Date; marks: Marks }

const openPoint = (symbol: string) => router.navigate({ pathname: '/matrix', params: { point: symbol, chapter: '', selection: String(Date.now()) } });

function DayDetail({ day, today }: { day: Day; today: Date }) {
  const navigate = useNavigate();
  const { cards } = useCards();
  const m = cards.cellDay({ date: day.date, today, n: day.n, lit: day.where, theme: themeOfDay(day.date) });
  const point = m.where?.point;
  return <View testID={`cells-detail-${day.key}`} style={s.detail}>
    <View style={[s.detailTile, { backgroundColor: energyColor(day.n) }]}>
      <Text style={[s.detailTileText, { color: energyInk(day.n) }]}>{day.n}</Text>
    </View>
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={s.detailDate}>{m.date}</Text>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.detailTitle}>{`${m.n} · ${m.name}`}</Text>
          {!!m.short && <Text style={s.detailText}>{m.short}</Text>}
        </View>
        <ArcanumImage n={day.n} width={CARD.m} decorative />
      </View>
      <Pressable accessibilityRole="button" disabled={!point} hitSlop={4} onPress={() => { if (point) openPoint(point); }}>
        <Text style={s.detailMeta}>{m.where ? m.where.text : m.none}</Text>
      </Pressable>
      <Text style={s.detailMeta}>{m.forAll}</Text>
      <TextLink title={m.link.label} onPress={() => { void navigate(`/encyclopedia/arcanum/${day.n}`); }} />
    </View>
  </View>;
}

function WeekCells({ parsed, points, today, marks }: CellsProps) {
  const { locale } = useApp();
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState(() => keyOf(addDays(today, 1)));
  const [rowWidth, setRowWidth] = useState(0);
  const card = rowWidth ? Math.min(CARD.s, Math.floor((rowWidth - 4 * 6) / 7) - 6) : 0;
  const start = addDays(today, offset * 7), end = addDays(start, 6);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => dayOf(parsed, points, addDays(today, offset * 7 + i), cellLit)), [parsed, points, today, offset]);
  const selected = week.find(day => day.key === picked) ?? week[0];
  const { cards } = useCards();
  const head = cards.weekHead(offset);
  const range = todayPhrases(locale).range(start, end);
  return <View testID="cells-week"><LuxCard>
    <View style={{ gap: 4 }}>
      <Kick>{cards.ui.weekCells}</Kick>
      <Text accessibilityRole="header" style={s.title}>{head}</Text>
    </View>
    <View style={s.pager}>
      <PagerButton testID="cells-week-prev" title={cards.ui.back} onPress={() => { setOffset(offset - 1); setPicked(keyOf(addDays(start, -7))); }} />
      <Text style={s.pagerText} numberOfLines={2}>{range}</Text>
      <PagerButton testID="cells-week-next" title={cards.ui.next} onPress={() => { setOffset(offset + 1); setPicked(keyOf(addDays(start, 7))); }} />
    </View>
    <View style={s.weekRow} onLayout={event => setRowWidth(event.nativeEvent.layout.width)}>
      {week.map(day => {
        const active = day.key === selected.key;
        return <Pressable key={day.key} testID={`cells-week-${day.key}`} accessibilityRole="button" accessibilityState={{ selected: active }}
          accessibilityLabel={`${todayPhrases(locale).dateLong(day.date)}: ${day.n}`}
          onPress={() => setPicked(day.key)}
          style={[s.weekTile, { backgroundColor: energyColor(day.n) }, active && s.weekActive]}>
          <Text style={[s.weekDay, { color: energyInk(day.n) }]}>{todayPhrases(locale).weekdayShort(day.date.getDay())}</Text>
          {card > 0 && <View style={s.weekCard}><ArcanumImage n={day.n} width={card} decorative /></View>}
          <Text style={[s.weekNumber, { color: energyInk(day.n) }]}>{day.n}</Text>
          <Text style={[s.weekDate, { color: energyInk(day.n) }]}>{day.date.getDate()}</Text>
        </Pressable>;
      })}
    </View>
    <View style={s.weekTags}>
      {week.map(day => {
        const shift = Math.round((day.date.getTime() - today.getTime()) / 864e5);
        return <Text key={day.key} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={s.weekTag}>{shift === 0 ? todayUi(locale).rel.today : shift === 1 ? todayUi(locale).rel.tomorrowShort : ''}</Text>;
      })}
    </View>
    <DayDetail day={selected} today={today} />
  </LuxCard></View>;
}

function MonthCells({ parsed, points, today, marks }: CellsProps) {
  const { locale } = useApp();
  const navigate = useNavigate();
  const { cards } = useCards();
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const base = noon(today.getFullYear(), today.getMonth() + offset, 1);
  const y = base.getFullYear(), m = base.getMonth();
  const n = monthNumber(parsed, y, m + 1);
  const mh = cards.monthCells({ date: base, n });
  const length = new Date(y, m + 1, 0).getDate(), lead = (base.getDay() + 6) % 7;
  const days = Array.from({ length }, (_, i) => dayOf(parsed, points, noon(y, m, i + 1), cellLit));
  const selected = days.find(day => day.key === picked);
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map(day => todayPhrases(locale).weekdayShort(day));
  const [open, setOpen] = useState(false);
  const ui = todayUi(locale);
  const monthName = todayPhrases(locale).month(base.getMonth());
  const cells = [...Array.from({ length: lead }, () => null), ...days];
  return <View testID="cells-month"><LuxCard>
    <View style={s.head}>
      <ArcanumImage n={n} width={CARD.m} decorative />
      <View style={{ flex: 1, gap: 4 }}>
        <Kick>{mh.kick}</Kick>
        <Text accessibilityRole="header" style={s.title}>{mh.title}</Text>
        <Text style={s.headText}>{mh.desc}</Text>
        <TextLink testID="cells-month-about" title={mh.link.label} onPress={() => { void navigate('/encyclopedia/month'); }} />
      </View>
    </View>
    {!open && <View testID="cells-month-strip" style={s.strip} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {days.map(day => <View key={day.key} style={[s.stripDay, { backgroundColor: energyColor(day.n, alphaOf(day.key, marks)) },
        day.key === marks.today && s.stripToday]} />)}
    </View>}
    {open && <><View style={s.pager}>
      <PagerButton testID="cells-month-prev" title={cards.ui.back} onPress={() => { setOffset(offset - 1); setPicked(null); }} />
      <Text style={s.pagerText}>{`${capital(monthName)} ${y}`}</Text>
      <PagerButton testID="cells-month-next" title={cards.ui.next} onPress={() => { setOffset(offset + 1); setPicked(null); }} />
    </View>
    <View style={s.grid}>
      {weekdays.map(day => <Text key={day} style={s.gridHead}>{day}</Text>)}
      {cells.map((day, index) => {
        if (!day) return <View key={`x${index}`} style={s.gridCell} />;
        const alpha = alphaOf(day.key, marks), active = day.key === picked;
        return <View key={day.key} style={s.gridCell}>
          <Pressable testID={`cells-month-${day.key}`} accessibilityRole="button" accessibilityState={{ selected: active }}
            accessibilityLabel={`${todayPhrases(locale).dayMonth(day.date)}: ${day.n}`}
            onPress={() => setPicked(active ? null : day.key)}
            style={[s.gridDay, { backgroundColor: energyColor(day.n, alpha) },
              day.key === marks.today && s.gridToday, active && s.gridActive]}>
            <Text style={[s.gridDate, { color: energyInk(day.n, alpha) }]}>{day.date.getDate()}</Text>
            <Text style={[s.gridNumber, { color: energyInk(day.n, alpha) }]}>{day.n}</Text>
          </Pressable>
        </View>;
      })}
    </View>
    {selected && <DayDetail day={selected} today={today} />}</>}
    <TextLink testID="cells-month-toggle" title={open ? ui.calendar.fold : ui.calendar.open} onPress={() => setOpen(!open)} />
  </LuxCard></View>;
}

const LABEL = 28, GAP = 1.5;

const Fabric = memo(function Fabric({ parsed, year, marks, locale, width, onPick }: {
  parsed: Birth; year: number; marks: Marks; locale: 'ru' | 'en'; width: number; onPick: (date: Date) => void;
}) {
  const cell = Math.max(4, (width - LABEL - GAP * 30) / 31);
  const names = Array.from({ length: 12 }, (_, i) => todayPhrases(locale).monthShort(i));
  const current = year === Number(marks.today.slice(0, 4)) ? periodOf(Number(marks.today.slice(5, 7))) : -1;
  const press = (band: number) => (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    const column = Math.floor((locationX - LABEL) / (cell + GAP)), row = Math.floor(locationY / (cell + GAP));
    const month = band * 4 + Math.max(0, Math.min(3, row));
    if (column < 0 || column > 30 || column + 1 > new Date(year, month + 1, 0).getDate()) return;
    onPick(noon(year, month, column + 1));
  };
  return <View style={{ gap: 6 }}>
    {[0, 1, 2].map(band => <Pressable key={band} testID={`cells-year-band-${band}`} accessibilityRole="button"
      accessibilityLabel={`${names[band * 4]} – ${names[band * 4 + 3]}`} onPress={press(band)}>
      <View pointerEvents="none" style={{ gap: GAP }}>{[0, 1, 2, 3].map(row => {
        const month = band * 4 + row, length = new Date(year, month + 1, 0).getDate();
        return <View key={month} style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>
          <Text style={[s.fabricLabel, band === current && { color: lux.ink, fontFamily: fonts.bold }]}>{names[month]}</Text>
          {Array.from({ length: 31 }, (_, i) => {
            if (i >= length) return <View key={i} style={{ width: cell, height: cell }} />;
            const date = noon(year, month, i + 1), key = keyOf(date), n = dayNumber(parsed, date);
            return <View key={i} style={{ width: cell, height: cell, borderRadius: 2, backgroundColor: energyColor(n, alphaOf(key, marks)),
              borderWidth: key === marks.today ? 1.5 : 0, borderColor: lux.ink }} />;
          })}
        </View>;
      })}</View>
    </Pressable>)}
  </View>;
});

function YearCells({ parsed, points, today, marks }: CellsProps) {
  const { locale } = useApp();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<Date | null>(null);
  const y = today.getFullYear();
  const year = yearOf(parsed, y), period = periodOf(today.getMonth() + 1);
  const { cards } = useCards();
  const yh = cards.yearCells({ year: y, n: year.n, periods: year.periods, current: period });
  const selected = picked ? dayOf(parsed, points, picked, cellLit) : null;
  return <View testID="cells-year"><LuxCard>
    <View style={s.head}>
      <ArcanumImage n={year.n} width={CARD.m} decorative />
      <View style={{ flex: 1, gap: 4 }}>
        <Kick>{yh.kick}</Kick>
        <Text accessibilityRole="header" style={s.title}>{yh.title}</Text>
        <Text style={s.headText}>{yh.sub}</Text>
      </View>
    </View>
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <Fabric parsed={parsed} year={y} marks={marks} locale={locale} width={width} onPick={setPicked} />}
    </View>
    <View style={s.legend}>
      <Text style={s.legendText}>{yh.legend.light}</Text>
      <View style={s.ramp}>{[3, 6, 9, 12, 14].map(n => <View key={n} style={{ flex: 1, backgroundColor: energyColor(n) }} />)}</View>
      <Text style={s.legendText}>{yh.legend.dark}</Text>
    </View>
    {selected ? <DayDetail day={selected} today={today} />
      : <Text style={s.hint}>{todayUi(locale).tapCell}</Text>}
  </LuxCard></View>;
}

const s = themed(() => StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 25, lineHeight: 30, color: lux.ink, fontVariant: ['lining-nums'] },
  head: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  headText: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: c('#4b4f55') },
  pager: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pagerText: { flex: 1, textAlign: 'center', fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: lux.muted },
  weekRow: { flexDirection: 'row', gap: 4 },
  weekTile: { flex: 1, minWidth: 0, minHeight: 74, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  weekActive: { borderWidth: 2, borderColor: lux.goldDark, boxShadow: c('0 0 0 2px #fffaf0, 0 6px 12px -6px #4a3a1a99') },
  weekDay: { fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13, textTransform: 'uppercase', opacity: 0.85 },
  weekCard: { marginTop: 4, borderRadius: 5, boxShadow: c('0 4px 8px -4px #0a192890') },
  weekNumber: { fontFamily: fonts.display, fontSize: 25, lineHeight: 29, fontVariant: ['lining-nums'] },
  weekDate: { fontFamily: fonts.body, fontSize: 10, lineHeight: 13, opacity: 0.85 },
  weekTags: { flexDirection: 'row', gap: 4, marginTop: -10 },
  weekTag: { flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13, color: lux.teal },
  detail: { flexDirection: 'row', gap: 12, borderTopWidth: 1, borderTopColor: c('#d6bb7e80'), paddingTop: 14 },
  detailTile: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  detailTileText: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, fontVariant: ['lining-nums'] },
  detailDate: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 19, color: lux.ink },
  detailTitle: { fontFamily: fonts.display, fontSize: 21, lineHeight: 25, color: lux.ink, fontVariant: ['lining-nums'] },
  detailText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c('#4b4f55') },
  detailMeta: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 19, color: lux.muted },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  strip: { flexDirection: 'row', gap: 2, marginVertical: 4 },
  stripDay: { flex: 1, aspectRatio: 0.62, borderRadius: 3 },
  stripToday: { borderWidth: 1.5, borderColor: lux.ink },
  gridHead: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.bold, fontSize: 10, lineHeight: 18, color: lux.muted },
  gridCell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2 },
  gridDay: { flex: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  gridToday: { borderWidth: 2, borderColor: lux.ink },
  gridActive: { borderWidth: 2, borderColor: lux.goldDark },
  gridDate: { position: 'absolute', top: 2, left: 4, fontFamily: fonts.body, fontSize: 9, lineHeight: 11, opacity: 0.8 },
  gridNumber: { fontFamily: fonts.display, fontSize: 19, lineHeight: 22, marginTop: 4, fontVariant: ['lining-nums'] },
  fabricLabel: { width: LABEL - GAP, fontFamily: fonts.body, fontSize: 8.5, lineHeight: 10, color: lux.muted, textTransform: 'uppercase' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 6 },
  legendText: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16, color: lux.muted },
  ramp: { width: 54, height: 9, borderRadius: 3, overflow: 'hidden', flexDirection: 'row' },
  hint: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: lux.muted, textAlign: 'center' },
}));
