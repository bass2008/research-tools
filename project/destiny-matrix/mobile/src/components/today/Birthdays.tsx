import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../../state/AppState';
import { useBilling } from '../../state/Billing';
import { useRemote } from '../../state/useRemote';
import { record } from '../../native/http';
import { BIRTHDAY_SOON, initialOf, nextBirthday } from '@/lib/today/close';
import { noon } from '@/lib/today/model';
import { useNavigate } from '../AppLink';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { Kick } from './parts';
import { c, themed } from '../../theme/scheme';
import { useCards } from './corpus';

export interface BirthdayPerson { id: string; name: string; birth: string; demo?: boolean }

interface Terms { prices: { first: number }; max_days: number }
const isTerms = (v: unknown): v is Terms => record(v) && record(v.prices) && typeof v.prices.first === 'number' && typeof v.max_days === 'number';

export function Birthdays({ people, dateKey }: { people: BirthdayPerson[]; dateKey: string }) {
  const { locale, base } = useApp();
  const { cards, pair } = useCards();
  const billing = useBilling();
  const navigate = useNavigate();
  const today = useMemo(() => { const [y, m, d] = dateKey.split('-').map(Number); return noon(y, m - 1, d); }, [dateKey]);
  const list = useMemo(() => people.flatMap(person => {
    const next = nextBirthday(person.birth, today);
    return next ? [{ person, ...next }] : [];
  }).sort((a, b) => a.days - b.days), [people, today]);
  const gift = billing.canPurchase ? list.find(item => item.days <= BIRTHDAY_SOON) : undefined;
  const terms = useRemote(gift ? '/individual-orders/terms' : null, isTerms);
  if (!list.length) return null;
  const tag = locale === 'ru' ? 'ru-RU' : 'en-GB';
  const ready = terms.data?.max_days ?? 3;
  const price = terms.data ? `${new Intl.NumberFormat(tag).format(terms.data.prices.first)} ₽` : null;
  const bd = pair.birthdays;
  return <View testID="pair-birthdays"><LuxCard>
    <View style={{ gap: 4 }}>
      <Kick style={{ color: lux.teal }}>{bd.kick}</Kick>
      <Text accessibilityRole="header" style={s.title}>{bd.title}</Text>
    </View>
    <View>
      {list.map((item, index) => {
        const soon = item.days <= BIRTHDAY_SOON;
        const line = bd.item(item);
        const offer = gift === item ? bd.gift({ date: item.date, days: item.days, ready, price }) : null;
        return <View key={item.person.id} testID={`birthday-${item.person.id}`} style={[s.item, index > 0 && s.divider]}>
          <View style={s.row}>
            <View style={s.initial}><Text style={s.initialText}>{initialOf(item.person.name)}</Text></View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text numberOfLines={1} style={s.name}>{item.person.name}{item.person.demo && <Text style={s.sample}>{`  ${cards.ui.demo.sample}`}</Text>}</Text>
              <Text style={s.meta}>{line.meta}</Text>
            </View>
            <View style={s.count}>
              {line.word ? <Text style={[s.word, soon && { color: lux.teal }]}>{line.word}</Text> : line.days && <>
                <Text style={[s.days, soon && { color: lux.teal }]}>{line.days.n}</Text>
                <Text style={[s.unit, soon && { color: lux.teal }]}>{line.days.unit}</Text>
              </>}
            </View>
          </View>
          {offer && <View testID="birthday-gift" style={s.gift}>
            <Text style={s.giftText}>
              <Text style={s.giftStrong}>{offer.title}</Text>
              {offer.text}
            </Text>
            <Pressable testID="birthday-gift-open" accessibilityRole="link" hitSlop={6} onPress={() => { void navigate(`${base}/${locale}/individual`); }}
              style={({ pressed }) => [s.giftLink, pressed && { opacity: 0.6 }]}>
              <Text style={s.giftLinkText}>{offer.link.label}</Text>
            </Pressable>
          </View>}
        </View>;
      })}
    </View>
  </LuxCard></View>;
}

const s = themed(() => StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 25, lineHeight: 30, color: lux.ink, fontVariant: ['lining-nums'] },
  item: { paddingVertical: 11, gap: 10 },
  divider: { borderTopWidth: 1, borderTopColor: c('#d6bb7e66') },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  initial: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: lux.ink, backgroundColor: c('#ffffff'), alignItems: 'center', justifyContent: 'center' },
  initialText: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, color: lux.ink },
  sample: { fontFamily: fonts.bold, fontSize: 11, color: lux.goldDark },
  name: { fontFamily: fonts.bold, fontSize: 14.5, lineHeight: 20, color: lux.ink },
  meta: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: lux.muted },
  count: { alignItems: 'flex-end', minWidth: 48 },
  days: { fontFamily: fonts.display, fontSize: 30, lineHeight: 32, color: lux.ink, fontVariant: ['lining-nums'] },
  unit: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: lux.muted },
  word: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: lux.ink },
  gift: { borderRadius: 14, borderWidth: 1, borderColor: c('#b8902a47'), backgroundColor: c('#f8ecc9'), paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  giftText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c('#5d4a17') },
  giftStrong: { fontFamily: fonts.bold, color: lux.goldDark },
  giftLink: { minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  giftLinkText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 21, color: lux.goldDark, textDecorationLine: 'underline', textDecorationColor: c('#94721c66') },
}));
