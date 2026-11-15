import { Pressable, StyleSheet, Text, View } from 'react-native';
import { D } from '@/lib/i18n';
import { INDIVIDUAL_PENDING_NOTE, individualAt, individualDates, individualHeading, individualKindLine } from '@/lib/individualReading';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { useApp } from '../state/AppState';
import type { IndividualItem } from '../native/contracts';
import { useNavigate } from './AppLink';
import { Icon } from './BrandArt';
import { fonts } from './ui';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';

// The cabinet card of the site (AccountView individualCard): a reading in progress has no link.
export function IndividualRow({ row }: { row: IndividualItem }) {
  const { locale: L, base } = useApp();
  const navigate = useNavigate();
  const ready = row.status === 'done';
  const dates = individualDates(row, matrixForLocale(L).birthLabel);
  const body = <>
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={s.kick}>{`${L === 'en' ? 'Individual reading' : 'Индивидуальный разбор'} · ${D.account.badgeBoughtReading[L]}${ready ? '' : ` · ${D.account.badgeInWork[L]}`}`}</Text>
      <Text style={s.title}>{individualHeading(row, L)}</Text>
      {!!dates && <Text style={s.muted}>{dates}</Text>}
      {!ready && <Text style={s.muted}>{INDIVIDUAL_PENDING_NOTE[L]}</Text>}
      <Text style={s.kind}>{individualKindLine(row, L)}</Text>
    </View>
    {ready && <Icon name="arrow" size={17} color={lux.goldDark} />}
  </>;
  return ready
    ? <Pressable testID={`individual-mine-${row.id}`} accessibilityRole="link" style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}
        onPress={() => { void navigate(/^https?:/.test(row.href) ? row.href : `${base}/${L}${row.href}`); }}>{body}</Pressable>
    : <View testID={`individual-mine-${row.id}`} style={s.row}>{body}</View>;
}

const s = themed(() => StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderColor: c('#d6bb7e55'), paddingVertical: 10 },
  kick: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: lux.goldDark },
  title: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: lux.ink },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted },
  kind: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.ink },
}));

// the order of the site cabinet
export const byCabinetOrder = (rows: IndividualItem[]) => [...rows].sort((a, b) => individualAt(b) - individualAt(a));
