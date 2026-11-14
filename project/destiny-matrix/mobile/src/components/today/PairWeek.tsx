import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { initialOf, steadyPairs } from '@/lib/today/close';
import { addDays, chartPoints, dayOf, keyOf, noon, pairLit, type Day } from '@/lib/today/model';
import { useApp } from '../../state/AppState';
import { ArcanumImage } from '../ArcanumImage';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { PagerButton } from './parts';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../cardSize';
import { useCards } from './corpus';
import { todayPhrases } from '@/lib/today/phrases';

export interface WeekPerson { id: string; name: string; birth: string; me?: boolean }

const LIMIT = 8;
const soft = c('#dcefe9');

interface Row { person: WeekPerson; week: Day[] }

export function PairWeek({ people, dateKey, chosen }: { people: WeekPerson[]; dateKey: string; chosen?: string }) {
  const { locale } = useApp();
  const { pair } = useCards();
  const today = useMemo(() => { const [y, m, d] = dateKey.split('-').map(Number); return noon(y, m - 1, d); }, [dateKey]);
  const [offset, setOffset] = useState(0);
  const [cell, setCell] = useState<{ id: string; i: number } | null>(null);
  const points = useMemo(() => new Map(people.map(person => [person.id, chartPoints(person.birth)])), [people]);
  const start = addDays(today, offset * 7), end = addDays(start, 6);
  const rows = useMemo<Row[]>(() => people.map(person => ({
    person, week: Array.from({ length: 7 }, (_, i) => dayOf(person.birth, points.get(person.id) ?? {}, addDays(today, offset * 7 + i), pairLit)),
  })), [people, points, today, offset]);
  const steady = useMemo(() => {
    const pairs = steadyPairs(rows.map(row => row.week.map(day => day.n)));
    return {
      keys: new Set(pairs.map(([a, b]) => `${a}-${b}`)),
      names: pairs.map(([a, b]) => pair.week.pairName(rows[a].person.me ? pair.you : rows[a].person.name, rows[b].person.name)),
    };
  }, [rows, pair]);
  if (!rows.length) return null;
  const shown = cell ?? (offset === 0 ? { id: rows.find(row => row.person.id === chosen)?.person.id ?? rows[0].person.id, i: 0 } : null);
  const todayKey = keyOf(today);
  const page = (next: number) => { void Haptics.selectionAsync().catch(() => {}); setOffset(next); setCell(null); };
  const shared = (ri: number, i: number) => rows.some((other, oi) => oi !== ri && other.week[i].n === rows[ri].week[i].n
    && !steady.keys.has(`${Math.min(ri, oi)}-${Math.max(ri, oi)}`));
  return <View testID="pair-week"><LuxCard>
    <Text accessibilityRole="header" style={s.title}>{pair.week.head(offset)}</Text>
    <View style={s.pager}>
      <PagerButton testID="pair-week-prev" title={pair.week.back} disabled={offset <= -LIMIT} onPress={() => page(offset - 1)} />
      <Text style={s.range} numberOfLines={2}>{pair.week.range(start, end)}</Text>
      <PagerButton testID="pair-week-next" title={pair.week.next} disabled={offset >= LIMIT} onPress={() => page(offset + 1)} />
    </View>
    <View>
      <View style={s.row}>
        <View style={s.name} />
        {rows[0].week.map(day => {
          const isToday = day.key === todayKey, weekend = day.date.getDay() === 0 || day.date.getDay() === 6;
          return <View key={day.key} style={[s.col, s.headCell, isToday && s.todayHead]}>
            {/* uppercased here: Android measures textTransform text before the transform and clips it */}
            <Text numberOfLines={1} style={s.weekday}>{(isToday ? pair.week.today : todayPhrases(locale).weekdayShort(day.date.getDay())).toLocaleUpperCase(locale)}</Text>
            <Text style={[s.date, weekend && { color: c('#a1503a') }]}>{day.date.getDate()}</Text>
          </View>;
        })}
      </View>
      {rows.map((row, ri) => <View key={row.person.id} style={s.row}>
        <Text numberOfLines={2} ellipsizeMode="tail" style={s.name}>{row.person.name}</Text>
        {row.week.map((day, i) => {
          const isToday = day.key === todayKey, on = shown?.id === row.person.id && shown.i === i, co = shared(ri, i);
          return <View key={day.key} style={[s.col, isToday && { backgroundColor: soft }, isToday && ri === rows.length - 1 && s.todayFoot]}>
            <Pressable testID={`pair-week-${row.person.id}-${i}`} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${row.person.name}, ${todayPhrases(locale).dayMonth(day.date)}: ${day.n}`}
              onPress={() => setCell({ id: row.person.id, i })} style={[s.cell, on && s.cellOn]}>
              <Text style={s.number}>{day.n}</Text>
              {!!day.where.length && <View style={s.lit} />}
              {co && <Text style={s.co}>✧</Text>}
            </Pressable>
          </View>;
        })}
      </View>)}
    </View>
    <Detail row={shown ? rows.find(row => row.person.id === shown.id) : undefined} i={shown?.i} />
    <View style={s.legend}>
      <View style={s.legendItem}><View style={s.legendDot} /><Text style={s.legendText}>{pair.week.legendLit}</Text></View>
      {rows.length > 1 && <Text style={s.legendText}>{pair.week.legendShared}</Text>}
      {!!steady.names.length && <Text style={[s.legendText, s.legendStrong]}>{pair.week.steady(steady.names)}</Text>}
    </View>
  </LuxCard></View>;
}

function Detail({ row, i }: { row?: Row; i?: number }) {
  const { pair } = useCards();
  if (!row || i === undefined) return <View style={s.detail}>
    <Text style={s.detailText}>{pair.week.hint}</Text>
  </View>;
  const day = row.week[i], me = !!row.person.me;
  const card = pair.week.detail({ me, name: row.person.name, date: day.date, n: day.n, lit: day.where });
  return <View testID="pair-week-detail" accessibilityLiveRegion="polite" style={[s.detail, s.detailRow]}>
    <View style={{ flex: 1, gap: 3 }}>
      <View testID="pair-week-who" style={s.who}>
        <View style={s.whoInitial}><Text style={s.whoInitialText}>{me ? pair.me : initialOf(row.person.name)}</Text></View>
        <Text style={s.whoText}>{card.who}</Text>
      </View>
      <Text style={s.detailHead}>{card.head}</Text>
      <Text style={s.detailText}>{`${card.where}. ${card.short}`}</Text>
    </View>
    <ArcanumImage n={day.n} width={CARD.m} decorative />
  </View>;
}

const s = themed(() => StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 25, lineHeight: 30, color: lux.ink, fontVariant: ['lining-nums'] },
  pager: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  range: { flex: 1, textAlign: 'center', fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: lux.muted },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { width: 64, paddingRight: 4, fontFamily: fonts.bold, fontSize: 11.5, lineHeight: 15, color: lux.ink },
  col: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 2 },
  headCell: { paddingTop: 4, paddingBottom: 5 },
  todayHead: { backgroundColor: soft, borderTopLeftRadius: 10, borderTopRightRadius: 10 },
  todayFoot: { borderBottomLeftRadius: 10, borderBottomRightRadius: 10, paddingBottom: 4 },
  weekday: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, letterSpacing: 0.5, color: c('#9a8f7b') },
  date: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: lux.ink },
  cell: { width: '100%', maxWidth: 42, height: 42, borderRadius: 10, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  cellOn: { borderColor: lux.teal, backgroundColor: c('#ffffff'), boxShadow: c('0 6px 14px -10px #0e8f88cc') },
  number: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: lux.ink, fontVariant: ['lining-nums'] },
  lit: { position: 'absolute', bottom: 4, width: 5, height: 5, borderRadius: 3, backgroundColor: lux.teal, boxShadow: c('0 0 5px #19b3a9cc') },
  co: { position: 'absolute', top: 1, right: 3, fontFamily: fonts.bold, fontSize: 10, lineHeight: 12, color: lux.teal },
  detail: { minHeight: 48, borderRadius: 12, backgroundColor: c('#f1e7d4'), paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center' },
  detailRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  detailHead: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 20, color: lux.ink },
  who: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 3, paddingLeft: 3, paddingRight: 11,
    paddingVertical: 3, borderRadius: 999, backgroundColor: c('#d6ece7') },
  whoInitial: { width: 22, height: 22, borderRadius: 11, backgroundColor: lux.teal, alignItems: 'center', justifyContent: 'center' },
  whoInitialText: { fontFamily: fonts.display, fontSize: 13, lineHeight: 16, color: c('#ffffff') },
  whoText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12.5, lineHeight: 17, color: c('#0b6a65') },
  detailText: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: c('#4b4f55') },
  legend: { gap: 4, marginTop: -4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: lux.teal },
  legendText: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16, color: lux.muted },
  legendStrong: { fontFamily: fonts.bold, color: lux.teal },
}));
