import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useApp } from '../../state/AppState';
import { useBilling } from '../../state/Billing';
import { useProductAccess } from '../../state/useProductAccess';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { Kick, TextLink } from './parts';
import { c, themed } from '../../theme/scheme';
import { coupleOpen } from '@/lib/today/close';
import { addDays, dayNumber, noon } from '@/lib/today/model';
import { openCouple, type Close } from './close';
import { useCards } from './corpus';
import { useJump, type JumpTarget } from './scroll';

export function PairOffer({ me, partner, people, dateKey }: { me: string; partner: Close; people: number; dateKey: string }) {
  const { session } = useApp();
  const { pair } = useCards();
  const billing = useBilling();
  const rights = useProductAccess('pair');
  const paid = coupleOpen(rights.unlimited, partner);
  const sell = billing.canPurchase && !session?.deletion && !rights.unlimited && !rights.loading;
  const total = people + 1, price = billing.price('month');
  const subscribe = () => router.push('/purchase?product=month' as Href);
  const [y, mo, d] = dateKey.split('-').map(Number), today = noon(y, mo - 1, d);
  const same30 = Array.from({ length: 30 }, (_, i) => addDays(today, i)).filter(day => dayNumber(me, day) === dayNumber(partner.birth, day)).length;
  const sameToday = dayNumber(me, today) === dayNumber(partner.birth, today) ? dayNumber(me, today) : null;
  const subRef: JumpTarget = useRef(null), jump = useJump();
  const offer = pair.offer({ name: partner.name, paid, saved: !!partner.readingId, sameToday, same30 });
  const sub = pair.subscription({ total, price, perDay: null, renews: null });
  return <View style={s.stack}>
    <View testID="pair-full"><LuxCard style={s.card}>
      <View style={{ gap: 4 }}>
        <Kick>{offer.kick}</Kick>
        <Text accessibilityRole="header" style={s.title}>{offer.title}</Text>
      </View>
      {!!offer.fact && <Text testID="pair-full-fact" style={s.fact}>{offer.fact}</Text>}
      {paid ? <TextLink testID="pair-full-open" title={offer.read?.label ?? ''} onPress={() => openCouple(me, partner)} /> : <>
        <View style={s.tier}>
          <Text style={s.free}>{offer.free.label}</Text>
          <Text style={s.body}>{offer.free.text}</Text>
          <TextLink testID="pair-full-free" title={offer.free.link.label} onPress={() => openCouple(me, partner)} />
        </View>
        {sell && <View style={s.tier}>
          <Text style={s.paid}>{offer.full.label}</Text>
          <Text style={s.body}>{offer.full.text}</Text>
          <TextLink testID="pair-full-sub" title={offer.full.link.label} onPress={() => jump(subRef)} />
        </View>}
      </>}
    </LuxCard></View>
    {sell && <View testID="pair-subscription" ref={subRef}><LuxCard style={s.card}>
      <Kick>{sub.kick}</Kick>
      <Text style={s.big}>{sub.big}</Text>
      <Text style={s.body}>{sub.text}</Text>
      {sub.facts.map(fact => <Text key={fact} style={s.price}>{fact}</Text>)}
      <TextLink testID="pair-subscribe" title={sub.link.label} onPress={subscribe} />
    </LuxCard></View>}
  </View>;
}

const s = themed(() => StyleSheet.create({
  stack: { gap: 14 },
  card: { gap: 10 },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: lux.ink },
  fact: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: lux.teal },
  big: { fontFamily: fonts.display, fontSize: 21, lineHeight: 26, color: lux.ink },
  tier: { gap: 4, borderTopWidth: 1, borderColor: c('#d6bb7e66'), paddingTop: 10 },
  free: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 1.6, textTransform: 'uppercase', color: lux.teal },
  paid: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 1.6, textTransform: 'uppercase', color: lux.goldDark },
  body: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: lux.ink },
  price: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: lux.muted },
}));
