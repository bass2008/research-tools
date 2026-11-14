import { StyleSheet, Text, View } from 'react-native';
import { dayNumber, dmy, parseBirth } from '@/lib/today/model';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { TextLink } from './parts';
import { useClose } from './close';
import { useCards } from './corpus';
import { c, themed } from '../../theme/scheme';

// The site's «Близкие сегодня» card on the personal tab: each close person's number of the day.
export function CloseToday({ me, date, onPair }: { me: string; date: Date; onPair: () => void }) {
  const { ready, list } = useClose(me);
  const { cards } = useCards();
  if (!ready || !parseBirth(me)) return null;
  const m = cards.closeToday({ people: list.map(item => ({ name: item.name || dmy(item.birth), n: dayNumber(item.birth, date) })), mine: dayNumber(me, date) });
  return <View testID="close-today"><LuxCard style={s.card}>
    <Text style={s.kick}>{m.kick.toUpperCase()}</Text>
    {m.empty ? <>
      <Text style={s.title}>{m.empty.title}</Text>
      <Text style={s.lede}>{m.empty.lede}</Text>
    </> : <>
      <View style={s.row}>{m.chips.map((chip, i) => <View key={list[i].id} testID={`close-today-${list[i].id}`} style={[s.chip, chip.same && s.same]}>
        <Text style={s.chipText}>{`${chip.name} · `}<Text style={{ fontFamily: fonts.bold }}>{chip.n}</Text>{chip.same ? ' ✧' : ''}</Text>
      </View>)}</View>
      {!!m.same && <Text style={s.lede}>{m.same}</Text>}
    </>}
    <TextLink testID="close-today-pair" title={m.link.label} onPress={onPair} />
  </LuxCard></View>;
}

const s = themed(() => StyleSheet.create({
  card: { gap: 10 },
  kick: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: lux.teal },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: lux.ink },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c('#c4d2d9'), justifyContent: 'center' },
  same: { borderColor: lux.teal, backgroundColor: c('#e4f2f0') },
  chipText: { fontFamily: fonts.body, fontSize: 14, color: lux.ink },
  lede: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: lux.muted },
}));
