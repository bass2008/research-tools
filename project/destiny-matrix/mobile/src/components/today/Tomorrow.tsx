import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import { useApp } from '../../state/AppState';
import { noon, parseBirth } from '@/lib/today/model';
import dayTextsRu from '@/lib/today/day-texts.ru.json';
import dayTextsEn from '@/lib/today/day-texts.en.json';
import { ArcanumImage } from '../ArcanumImage';
import { ReminderSetting } from '../ReminderSetting';
import { fonts } from '../ui';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { Kick, capital } from './parts';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../cardSize';
import { useCards } from './corpus';
import { todayPhrases } from '@/lib/today/phrases';
import { todayUi } from '@/lib/today/ui';
import { cap } from '@/lib/today/text';

export function Tomorrow({ birth, points, dateKey }: { birth: string; points: Record<string, number>; dateKey: string }) {
  const { locale } = useApp();
  const { cards } = useCards();
  const day = useMemo(() => {
    if (!parseBirth(birth)) return null;
    const [y, m, d] = dateKey.split('-').map(Number);
    return cards.tomorrow({ birth, points, date: noon(y, m - 1, d) });
  }, [birth, points, dateKey, cards]);
  if (!day) return <ReminderSetting />;
  const arcanum = arcanaForLocale(locale).arcanum(day.n);
  const texts = (locale === 'ru' ? dayTextsRu : dayTextsEn) as Record<string, { title?: string } | undefined>;
  const title = texts[String(day.n)]?.title;
  const date = todayPhrases(locale).dateLong(day.date);
  return <View testID="today-tomorrow"><LuxCard style={s.card}>
    <View style={s.row}>
      <ArcanumImage n={day.n} width={CARD.m} decorative />
      <View style={{ flex: 1, gap: 3 }}>
        <Kick style={{ color: lux.teal }}>{`${cap(todayUi(locale).rel.tomorrow)} · ${date}`}</Kick>
        <Text testID="today-tomorrow-title" style={s.title}>{`${arcanum.n} · ${arcanum.title}`}</Text>
        {!!title && <Text style={s.hook}>{todayPhrases(locale).quote(capital(title))}</Text>}
        <Text style={s.text}>{day.where ?? capital(arcanum.short)}</Text>
      </View>
    </View>
    <View style={s.line} />
    <ReminderSetting />
  </LuxCard></View>;
}

const s = themed(() => StyleSheet.create({
  card: { gap: 12, paddingVertical: 16 },
  row: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: lux.ink, fontVariant: ['lining-nums'] },
  hook: { fontFamily: fonts.display, fontSize: 19, lineHeight: 23, color: lux.teal, fontStyle: 'italic' },
  text: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted },
  line: { height: 1, backgroundColor: c('#d6bb7e66') },
}));
