import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import { useApp } from '../../state/AppState';
import { canAddHand, groupArcs, initialOf, nextBirthday, sameDayGroups } from '@/lib/today/close';
import { addDays, chartPoints, dayOf, isEvening, keyOf, noon } from '@/lib/today/model';
import { todayPhrases } from '@/lib/today/phrases';
import { fonts } from '../ui';
import { lux } from '../lux/palette';
import { c, themed } from '../../theme/scheme';
import { useCards } from './corpus';
import { f1 } from './dialGeometry';
import type { Close } from './close';
import { MiniMatrix } from './MiniMatrix';
import { todayUi } from '@/lib/today/ui';
import { SwipeLock } from '../../native/SwipeLock';

const ITEM = 72, GAP = 6, SEAL = 56, PAD = 2;
const centre = (i: number) => PAD + i * (ITEM + GAP) + ITEM / 2;

export function PeopleRow({ me, close, couple, dateKey, adding, onChoose, onAdd, onRemove }: {
  me: string; close: Close[]; couple: string[]; dateKey: string; adding: boolean;
  onChoose: (id: string) => void; onAdd: () => void; onRemove: (person: Close) => void;
}) {
  const { pair } = useCards();
  const { locale } = useApp();
  const rows = useMemo(() => {
    const [y, m, d] = dateKey.split('-').map(Number), today = noon(y, m - 1, d);
    const evening = keyOf(new Date()) === dateKey && isEvening(new Date());
    const catalog = arcanaForLocale(locale), phrases = todayPhrases(locale);
    return [{ id: 'me', name: pair.me, birth: me } as Close, ...close].map((person, i) => {
      const points = chartPoints(person.birth);
      const day = dayOf(person.birth, points, today);
      const birthday = i === 0 ? null : nextBirthday(person.birth, today);
      const sub = phrases.personSub({ evening, tomorrow: dayOf(person.birth, points, addDays(today, 1)).n,
        birthdayIn: birthday ? birthday.days : null, title: day.n ? catalog.arcanumTitle(day.n) : '' });
      const initial = i === 0 ? pair.me : initialOf(person.name);
      return { person, n: day.n, lit: day.where, sub: sub.text, soon: sub.birthday, initial, me: i === 0 };
    });
  }, [me, close, dateKey, locale, pair.me]);
  const arcs = useMemo(() => groupArcs(sameDayGroups(rows.map(row => row.n))), [rows]);
  const count = rows.length + (adding ? 0 : 1), width = PAD * 2 + count * ITEM + (count - 1) * GAP;
  const top = arcs.length ? 30 : 14, y = top + 1;
  return <SwipeLock mode="row" style={s.scroll}><ScrollView horizontal showsHorizontalScrollIndicator={false}>
    <View testID="pair-people" style={{ width, paddingTop: top, paddingBottom: 6 }}>
      {count > 1 && <View style={[s.thread, { top: top + SEAL / 2, left: centre(0), width: centre(count - 1) - centre(0) }]} />}
      {arcs.length > 0 && <Svg pointerEvents="none" width={width} height={top + SEAL} style={StyleSheet.absoluteFill}>
        {arcs.map(([a, b], k) => {
          const x1 = centre(a), x2 = centre(b), h = Math.min(18 + 4 * k, top - 2), mid = (x1 + x2) / 2;
          return <Path key={`${a}-${b}`} d={`M${f1(x1)} ${y} Q ${f1(mid)} ${y - 2 * h} ${f1(x2)} ${y}`} fill="none" stroke={lux.teal}
            strokeWidth={1.2} strokeDasharray="3 3" />;
        })}
        {arcs.map(([a, b], k) => {
          const h = Math.min(18 + 4 * k, top - 2);
          return <SvgText key={`t${a}-${b}`} x={(centre(a) + centre(b)) / 2} y={y - h + 5} textAnchor="middle" fontFamily={fonts.bold}
            fontSize={14} fill={lux.teal}>✧</SvgText>;
        })}
      </Svg>}
      <View style={s.row}>
        {rows.map(row => {
          // with one close person the pair is obvious; from three people on, the chosen two are marked
          const inPair = couple.includes(row.person.id), active = rows.length >= 3 && inPair;
          const body = <>
            <View style={[s.seal, active && s.sealActive]}>
              <MiniMatrix lit={row.lit} style={s.oct} />
              <Text style={s.initial}>{row.initial}</Text>
              <View style={[s.badge, active && s.badgeActive]}><Text style={[s.badgeText, active && { color: c('#ffffff') }]}>{row.n}</Text></View>
            </View>
            <Text numberOfLines={2} style={s.name}>{row.person.name}{row.person.demo && <Text style={{ color: lux.muted }}>*</Text>}</Text>
            <Text numberOfLines={1} style={[s.sub, row.soon && s.subSoon]}>{row.sub}</Text>
          </>;
          return <View key={row.person.id} style={s.item}>
            <Pressable testID={row.me ? 'pair-person-me' : `pair-person-${row.person.id}`} accessibilityRole="button" accessibilityState={{ selected: active }}
              accessibilityLabel={`${row.person.name}: ${row.n}`} onPress={() => onChoose(row.person.id)}
              style={({ pressed }) => [s.press, pressed && { opacity: 0.7 }]}>{body}</Pressable>
            {inPair && !row.me && !row.person.demo && <Pressable testID={!row.person.saved ? 'pair-person-remove' : 'pair-person-hide'} accessibilityRole="button"
              accessibilityLabel={!row.person.saved ? todayUi(locale).people.editAria(row.person.name) : todayUi(locale).people.hideAria(row.person.name)}
              hitSlop={8} onPress={() => onRemove(row.person)} style={s.cross}>
              <Text style={s.crossText}>×</Text>
            </Pressable>}
          </View>;
        })}
        {!adding && canAddHand(close) && <Pressable testID="pair-add-open" accessibilityRole="button" accessibilityLabel={pair.add.aria}
          onPress={onAdd} style={({ pressed }) => [s.item, pressed && { opacity: 0.7 }]}>
          <View style={[s.seal, s.sealAdd]}><Text style={s.plus}>+</Text></View>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.name, { color: lux.teal }]}>{pair.add.label}</Text>
          <Text numberOfLines={1} style={s.sub}>{pair.add.sub}</Text>
        </Pressable>}
      </View>
    </View>
  </ScrollView></SwipeLock>;
}

// before the date, as the site's hero: «Я» with an unknown number and empty places for the people close
export function GhostPeopleRow() {
  const { locale } = useApp();
  const ui = todayUi(locale).people;
  return <View testID="pair-ghost-row" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.row}>
    <View style={s.item}>
      <View style={s.seal}><MiniMatrix lit={[]} style={s.oct} /><Text style={s.initial}>{ui.me}</Text>
        <View style={s.badge}><Text style={s.badgeText}>?</Text></View></View>
      <Text numberOfLines={1} style={s.name}>{ui.me}</Text>
      <Text numberOfLines={1} style={s.sub}>{ui.yourDay}</Text>
    </View>
    {ui.hints.map(hint => <View key={hint} style={s.item}>
      <View style={[s.seal, s.sealAdd]}><Text style={s.plus}>+</Text></View>
      <Text numberOfLines={1} style={s.name}>{hint}</Text>
      <Text numberOfLines={1} style={s.sub}>{ui.plusDate}</Text>
    </View>)}
  </View>;
}

const s = themed(() => StyleSheet.create({
  scroll: { marginHorizontal: -4 },
  row: { flexDirection: 'row', gap: GAP, paddingHorizontal: PAD },
  thread: { position: 'absolute', height: 1, backgroundColor: c('#d6c7a4') },
  item: { width: ITEM, alignItems: 'center' },
  press: { width: ITEM, alignItems: 'center' },
  seal: { width: SEAL, height: SEAL, borderRadius: SEAL / 2, borderWidth: 1, borderColor: c('#d6c7a4'), backgroundColor: c('#ffffff'),
    alignItems: 'center', justifyContent: 'center', boxShadow: c('0 8px 18px -12px #12283c80') },
  sealActive: { borderWidth: 2, borderColor: lux.teal, boxShadow: c('0 0 0 5px #0e8f8821') },
  sealAdd: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: lux.teal, backgroundColor: 'transparent', boxShadow: 'none' },
  oct: { position: 'absolute', left: 5, top: 5, width: SEAL - 10, height: SEAL - 10 },
  initial: { fontFamily: fonts.display, fontSize: 23, lineHeight: 28, color: lux.ink },
  badge: { position: 'absolute', bottom: -10, minWidth: 27, height: 22, paddingHorizontal: 7, borderRadius: 11, backgroundColor: lux.night,
    borderWidth: 2, borderColor: c('#fbf7ee'), alignItems: 'center', justifyContent: 'center' },
  badgeActive: { backgroundColor: lux.teal },
  badgeText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 15, color: c('#f3efe6'), fontVariant: ['lining-nums'] },
  name: { marginTop: 15, maxWidth: ITEM, fontFamily: fonts.bold, fontSize: 13, lineHeight: 17, color: lux.ink },
  sub: { maxWidth: ITEM + 2, fontFamily: fonts.body, fontSize: 11, lineHeight: 15, color: lux.muted },
  subSoon: { fontFamily: fonts.bold, color: lux.teal },
  plus: { fontFamily: fonts.body, fontSize: 30, lineHeight: 34, color: lux.teal },
  cross: { position: 'absolute', top: -6, right: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: c('#ffffff'),
    borderWidth: 1, borderColor: c('#d6c7a4'), alignItems: 'center', justifyContent: 'center', boxShadow: c('0 4px 10px -6px #12283c80') },
  crossText: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 18, color: lux.ink },
}));
