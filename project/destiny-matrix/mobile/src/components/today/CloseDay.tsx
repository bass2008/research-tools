import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { initialOf } from '@/lib/today/close';
import { isEvening, keyOf, noon, parseBirth } from '@/lib/today/model';
import { useNavigate } from '../AppLink';
import { ArcanumImage } from '../ArcanumImage';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { Kick, TextLink } from './parts';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../cardSize';
import type { Close } from './close';
import { MiniMatrix } from './MiniMatrix';
import { useCards } from './corpus';

export function CloseDay({ person, dateKey }: { person: Close; dateKey: string }) {
  const navigate = useNavigate();
  const { cards, pair } = useCards();
  const [both, setBoth] = useState(false);
  const card = useMemo(() => {
    if (!parseBirth(person.birth)) return null;
    const [y, mo, d] = dateKey.split('-').map(Number), date = noon(y, mo - 1, d), now = new Date();
    return pair.closeDay({ name: person.name, birth: person.birth, date, evening: keyOf(now) === dateKey && isEvening(now) });
  }, [person.name, person.birth, dateKey, pair]);
  if (!card) return null;
  return <View testID="close-day"><LuxCard style={s.card}>
    <View style={s.head}>
      <View style={s.seal}><Text style={s.sealText}>{initialOf(person.name)}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={s.name} numberOfLines={1}>{card.name}{person.demo && <Text style={s.sample}>{`  ${cards.ui.demo.sample}`}</Text>}</Text>
        <Text style={s.small}>{person.demo ? `${cards.ui.demo.sampleDate}${card.date}` : card.date}</Text>
      </View>
    </View>
    <View style={s.row}>
      <View style={{ flex: 1, gap: 4 }}>
        <Kick>{card.kick}</Kick>
        <Text testID="close-day-title" accessibilityRole="header" style={s.title}>{`${card.n} · ${card.title}`}</Text>
        <Text style={s.small}>{card.roman}</Text>
        <Text style={s.short}>{card.short}</Text>
      </View>
      <ArcanumImage n={card.n} width={CARD.m} decorative />
    </View>
    {card.tomorrow && <View testID="close-day-tomorrow" style={s.tomorrow}>
      <Text style={s.tomorrowKick}>{card.tomorrow.kick}</Text>
      <Text style={s.tomorrowTitle}>{card.tomorrow.title}</Text>
      {!!card.tomorrow.where && <Text style={s.tomorrowWhere}>{card.tomorrow.where}</Text>}
    </View>}
    {!!card.coincidence && <View style={s.together}>
      <Text testID="close-day-together" style={s.togetherText}>{`✧ ${card.coincidence}`}</Text>
    </View>}
    <View style={[s.point, s.pointRow]}>
      {card.point.lit.length > 0 && <MiniMatrix lit={card.point.lit} points={card.points} style={s.mini} />}
      <View style={{ flex: 1, gap: 3 }}>
        <Kick style={{ color: lux.teal }}>{card.point.kick}</Kick>
        <Text style={s.pointText}>{card.point.head}</Text>
        {!!card.point.more && <Text style={s.small}>{card.point.more}</Text>}
      </View>
    </View>
    <TextLink testID="close-day-article" title={card.link.label} onPress={() => { void navigate(`/encyclopedia/arcanum/${card.n}`); }} />
    {card.both && <View style={{ gap: 6 }}>
      <TextLink testID="close-day-both" title={`${card.both.summary} ${both ? '↑' : '↓'}`} onPress={() => setBoth(!both)} />
      {both && <>
        {card.both.words.length > 0 && <Text style={s.small}>{card.both.words.join(' · ')}</Text>}
        <Kick>{card.both.plus.head}</Kick>
        {card.both.plus.items.map(line => <Text key={line} style={s.item}>{`•  ${line}`}</Text>)}
        <Kick>{card.both.minus.head}</Kick>
        {card.both.minus.items.map(line => <Text key={line} style={s.item}>{`•  ${line}`}</Text>)}
      </>}
    </View>}
    <Text style={s.honest}>{cards.honest}</Text>
  </LuxCard></View>;
}

const s = themed(() => StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  seal: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: lux.night,
    borderWidth: 1, borderColor: c('#c8ac70') },
  sealText: { fontFamily: fonts.bold, fontSize: 14, color: lux.goldLight },
  name: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: lux.ink },
  honest: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: lux.muted },
  sample: { fontFamily: fonts.bold, fontSize: 11, color: lux.goldDark },
  small: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: lux.muted },
  row: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: lux.ink, fontVariant: ['lining-nums'] },
  short: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c('#4b4f55') },
  together: { alignSelf: 'flex-start', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c('#d9efe9') },
  togetherText: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 19, color: c('#0b5f5a') },
  point: { gap: 3, borderTopWidth: 1, borderColor: c('#d6bb7e66'), paddingTop: 10 },
  item: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: lux.ink },
  pointText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 21, color: lux.ink },
  pointRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  mini: { width: 104, height: 104 },
  tomorrow: { alignSelf: 'stretch', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, gap: 2, backgroundColor: lux.night },
  tomorrowKick: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 1.8, textTransform: 'uppercase', color: c('#9ff0e8') },
  tomorrowTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: c('#f3ecd9') },
  tomorrowWhere: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: c('#c9d6de') },
}));
